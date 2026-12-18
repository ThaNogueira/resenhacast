#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif

#include <windows.h>
#include <initguid.h>
#include <objidlbase.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <mmreg.h>
#include <ks.h>
#include <ksmedia.h>
#include <io.h>
#include <fcntl.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdint>
#include <atomic>
#include <vector>

// Official Windows SDK definitions for WASAPI Process Loopback (Win10 20348+ / Win11)
#ifndef VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK
#define VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK L"VAD\\Process_Loopback"
#endif

typedef enum {
    RC_PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE = 0,
    RC_PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE = 1
} RC_PROCESS_LOOPBACK_MODE;

typedef enum {
    RC_AUDIOCLIENT_ACTIVATION_TYPE_DEFAULT = 0,
    RC_AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK = 1
} RC_AUDIOCLIENT_ACTIVATION_TYPE;

typedef struct {
    DWORD TargetProcessId;
    RC_PROCESS_LOOPBACK_MODE ProcessLoopbackMode;
} RC_AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS;

typedef struct {
    RC_AUDIOCLIENT_ACTIVATION_TYPE ActivationType;
    union {
        RC_AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS ProcessLoopbackParams;
    };
} RC_AUDIOCLIENT_ACTIVATION_PARAMS;

#ifndef AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM
#define AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM 0x80000000
#endif
#ifndef AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY
#define AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY 0x08000000
#endif

static std::atomic<bool> g_running{true};

// Completion handler MUST support IAgileObject so ActivateAudioInterfaceAsync
// can invoke ActivateCompleted safely from an MTA worker thread without failing
// with E_ILLEGAL_METHOD_CALL or stalling.
class CompletionHandler : public IActivateAudioInterfaceCompletionHandler {
    LONG refCount_ = 1;
    HANDLE event_;
public:
    HRESULT activateResult = E_FAIL;
    IAudioClient* audioClient = nullptr;

    explicit CompletionHandler(HANDLE ev) : event_(ev) {}
    virtual ~CompletionHandler() = default;

    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&refCount_); }
    ULONG STDMETHODCALLTYPE Release() override {
        ULONG r = InterlockedDecrement(&refCount_);
        if (r == 0) delete this;
        return r;
    }
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown
            || riid == IID_IActivateAudioInterfaceCompletionHandler
            || riid == IID_IAgileObject) {
            *ppv = static_cast<IActivateAudioInterfaceCompletionHandler*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }
    HRESULT STDMETHODCALLTYPE ActivateCompleted(IActivateAudioInterfaceAsyncOperation* op) override {
        IUnknown* punk = nullptr;
        HRESULT hrActivate = E_FAIL;
        HRESULT hr = op->GetActivateResult(&hrActivate, &punk);
        if (SUCCEEDED(hr) && SUCCEEDED(hrActivate) && punk) {
            punk->QueryInterface(__uuidof(IAudioClient), reinterpret_cast<void**>(&audioClient));
            punk->Release();
            activateResult = audioClient ? S_OK : E_NOINTERFACE;
        } else {
            activateResult = FAILED(hr) ? hr : hrActivate;
        }
        SetEvent(event_);
        return S_OK;
    }
};

struct EnumChildCtx {
    DWORD outerPid;
    DWORD foundPid;
};

static BOOL CALLBACK FindChildRealPid(HWND hwnd, LPARAM lParam) {
    auto* ctx = reinterpret_cast<EnumChildCtx*>(lParam);
    DWORD pid = 0;
    GetWindowThreadProcessId(hwnd, &pid);
    if (pid != 0 && pid != ctx->outerPid) {
        ctx->foundPid = pid;
        return FALSE;
    }
    return TRUE;
}

static DWORD resolvePidFromHwnd(uintptr_t hwndVal) {
    HWND hwnd = reinterpret_cast<HWND>(hwndVal);
    if (!hwnd || !IsWindow(hwnd)) return 0;
    DWORD pid = 0;
    GetWindowThreadProcessId(hwnd, &pid);
    if (!pid) return 0;
    wchar_t cls[128] = {};
    if (GetClassNameW(hwnd, cls, 128) && wcscmp(cls, L"ApplicationFrameWindow") == 0) {
        EnumChildCtx ctx{ pid, 0 };
        EnumChildWindows(hwnd, FindChildRealPid, reinterpret_cast<LPARAM>(&ctx));
        if (ctx.foundPid) return ctx.foundPid;
    }
    return pid;
}

static HRESULT activateProcessLoopbackClient(DWORD targetPid, RC_PROCESS_LOOPBACK_MODE mode, IAudioClient** outClient) {
    *outClient = nullptr;
    HANDLE evReady = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    if (!evReady) return HRESULT_FROM_WIN32(GetLastError());

    RC_AUDIOCLIENT_ACTIVATION_PARAMS params = {};
    params.ActivationType = RC_AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK;
    params.ProcessLoopbackParams.TargetProcessId = targetPid;
    params.ProcessLoopbackParams.ProcessLoopbackMode = mode;

    PROPVARIANT activateParams = {};
    activateParams.vt = VT_BLOB;
    activateParams.blob.cbSize = sizeof(params);
    activateParams.blob.pBlobData = reinterpret_cast<BYTE*>(&params);

    auto* handler = new CompletionHandler(evReady);
    IActivateAudioInterfaceAsyncOperation* asyncOp = nullptr;
    HRESULT hr = ActivateAudioInterfaceAsync(
        VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,
        __uuidof(IAudioClient),
        &activateParams,
        handler,
        &asyncOp
    );
    if (FAILED(hr)) {
        handler->Release();
        CloseHandle(evReady);
        return hr;
    }

    DWORD waitRes = WaitForSingleObject(evReady, 5000);
    if (asyncOp) asyncOp->Release();

    IAudioClient* client = handler->audioClient;
    HRESULT actHr = handler->activateResult;
    handler->Release();
    CloseHandle(evReady);

    if (waitRes != WAIT_OBJECT_0) {
        if (client) client->Release();
        return HRESULT_FROM_WIN32(WAIT_TIMEOUT);
    }
    if (FAILED(actHr) || !client) {
        if (client) client->Release();
        return FAILED(actHr) ? actHr : E_FAIL;
    }
    *outClient = client;
    return S_OK;
}

struct FormatSpec {
    WORD formatTag;
    DWORD sampleRate;
    WORD channels;
    WORD bitsPerSample;
    DWORD flags;
    REFERENCE_TIME duration;
    const char* label;
};

static bool tryInitProcessLoopback(
    DWORD targetPid,
    RC_PROCESS_LOOPBACK_MODE mode,
    IAudioClient** outClient,
    WAVEFORMATEX* outFmt,
    const char** outLabel,
    HRESULT* outLastHr
) {
    // Per Microsoft Windows-classic-samples PR #330 and NAudio/win-capture-audio findings:
    // - hnsBufferDuration MUST be 0 on VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK
    // - Some Windows builds accept IEEE float 48k, while Microsoft's sample & others use 16-bit PCM 48k/44.1k
    static const FormatSpec specs[] = {
        { WAVE_FORMAT_IEEE_FLOAT, 48000, 2, 32, AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, 0, "f32-48k-srcq" },
        { WAVE_FORMAT_IEEE_FLOAT, 48000, 2, 32, AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM, 0, "f32-48k-auto" },
        { WAVE_FORMAT_PCM,        48000, 2, 16, AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM, 0, "s16-48k-auto" },
        { WAVE_FORMAT_PCM,        44100, 2, 16, AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM, 0, "s16-44k-auto" },
        { WAVE_FORMAT_PCM,        48000, 2, 16, AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK, 0, "s16-48k-raw" },
    };

    IAudioClient* client = nullptr;
    HRESULT lastHr = E_FAIL;

    for (const auto& s : specs) {
        if (!client) {
            HRESULT actHr = activateProcessLoopbackClient(targetPid, mode, &client);
            if (FAILED(actHr) || !client) {
                *outLastHr = actHr;
                return false;
            }
        }
        WAVEFORMATEX wfx = {};
        wfx.wFormatTag = s.formatTag;
        wfx.nChannels = s.channels;
        wfx.nSamplesPerSec = s.sampleRate;
        wfx.wBitsPerSample = s.bitsPerSample;
        wfx.nBlockAlign = (wfx.nChannels * wfx.wBitsPerSample) / 8;
        wfx.nAvgBytesPerSec = wfx.nSamplesPerSec * wfx.nBlockAlign;

        HRESULT hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED, s.flags, s.duration, 0, &wfx, nullptr);
        if (SUCCEEDED(hr)) {
            *outClient = client;
            *outFmt = wfx;
            *outLabel = s.label;
            *outLastHr = S_OK;
            return true;
        }
        lastHr = hr;
        if (hr == AUDCLNT_E_ALREADY_INITIALIZED) {
            client->Release();
            client = nullptr;
        }
    }

    if (client) client->Release();
    *outLastHr = lastHr;
    return false;
}

static bool tryInitEndpointFallback(
    IAudioClient** outClient,
    WAVEFORMATEX* outFmt,
    bool* outIsFloat,
    HRESULT* outLastHr
) {
    IMMDeviceEnumerator* enumerator = nullptr;
    IMMDevice* endpoint = nullptr;
    IAudioClient* client = nullptr;
    HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&enumerator));
    if (FAILED(hr) || !enumerator) { *outLastHr = hr; return false; }

    hr = enumerator->GetDefaultAudioEndpoint(eRender, eConsole, &endpoint);
    enumerator->Release();
    if (FAILED(hr) || !endpoint) { *outLastHr = hr; return false; }

    hr = endpoint->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void**>(&client));
    endpoint->Release();
    if (FAILED(hr) || !client) { *outLastHr = hr; return false; }

    WAVEFORMATEX* mixFmt = nullptr;
    hr = client->GetMixFormat(&mixFmt);
    if (FAILED(hr) || !mixFmt) {
        client->Release();
        *outLastHr = hr;
        return false;
    }

    hr = client->Initialize(
        AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
        0,
        0,
        mixFmt,
        nullptr
    );
    if (FAILED(hr)) {
        CoTaskMemFree(mixFmt);
        client->Release();
        *outLastHr = hr;
        return false;
    }

    bool isFloat = false;
    if (mixFmt->wFormatTag == WAVE_FORMAT_IEEE_FLOAT) {
        isFloat = true;
    } else if (mixFmt->wFormatTag == WAVE_FORMAT_EXTENSIBLE && mixFmt->cbSize >= 22) {
        const auto* ext = reinterpret_cast<const WAVEFORMATEXTENSIBLE*>(mixFmt);
        if (IsEqualGUID(ext->SubFormat, KSDATAFORMAT_SUBTYPE_IEEE_FLOAT)) {
            isFloat = true;
        }
    }

    *outFmt = *mixFmt;
    outFmt->cbSize = 0;
    CoTaskMemFree(mixFmt);
    *outClient = client;
    *outIsFloat = isFloat;
    *outLastHr = S_OK;
    return true;
}

class PcmNormalizer {
    DWORD inRate_;
    WORD inChannels_;
    WORD inBits_;
    bool inFloat_;
    double pos_ = 0.0;
    bool hasPrev_ = false;
    float prevL_ = 0.0f;
    float prevR_ = 0.0f;
    std::vector<float> tmp_;
    std::vector<float> out_;

    void decodeFrame(const BYTE* frame, float& l, float& r) const {
        if (inFloat_ && inBits_ == 32) {
            const float* f = reinterpret_cast<const float*>(frame);
            l = f[0];
            r = inChannels_ >= 2 ? f[1] : f[0];
        } else if (!inFloat_ && inBits_ == 16) {
            const int16_t* s = reinterpret_cast<const int16_t*>(frame);
            l = static_cast<float>(s[0]) / 32768.0f;
            r = inChannels_ >= 2 ? static_cast<float>(s[1]) / 32768.0f : l;
        } else if (!inFloat_ && inBits_ == 32) {
            const int32_t* s = reinterpret_cast<const int32_t*>(frame);
            l = static_cast<float>(s[0]) / 2147483648.0f;
            r = inChannels_ >= 2 ? static_cast<float>(s[1]) / 2147483648.0f : l;
        } else {
            l = 0.0f;
            r = 0.0f;
        }
    }

public:
    PcmNormalizer(DWORD rate, WORD channels, WORD bits, bool isFloat)
        : inRate_(rate), inChannels_(channels), inBits_(bits), inFloat_(isFloat) {}

    bool writeFrames(const BYTE* data, UINT32 frames, UINT32 blockAlign) {
        if (frames == 0) return true;
        if (inRate_ == 48000 && inChannels_ == 2 && inFloat_ && inBits_ == 32) {
            return fwrite(data, 8, frames, stdout) == frames;
        }

        tmp_.resize(frames * 2);
        for (UINT32 i = 0; i < frames; i++) {
            decodeFrame(data + i * blockAlign, tmp_[i * 2], tmp_[i * 2 + 1]);
        }

        if (inRate_ == 48000) {
            return fwrite(tmp_.data(), 8, frames, stdout) == frames;
        }

        // Linear resample inRate_ -> 48000 Hz
        const double step = static_cast<double>(inRate_) / 48000.0;
        out_.clear();
        if (!hasPrev_) {
            prevL_ = tmp_[0];
            prevR_ = tmp_[1];
            hasPrev_ = true;
        }

        while (pos_ < static_cast<double>(frames)) {
            int idx0 = static_cast<int>(pos_);
            double frac = pos_ - static_cast<double>(idx0);
            float l0 = idx0 <= 0 ? prevL_ : tmp_[(idx0 - 1) * 2];
            float r0 = idx0 <= 0 ? prevR_ : tmp_[(idx0 - 1) * 2 + 1];
            int idx1 = idx0;
            if (idx1 >= static_cast<int>(frames)) idx1 = static_cast<int>(frames) - 1;
            float l1 = tmp_[idx1 * 2];
            float r1 = tmp_[idx1 * 2 + 1];
            out_.push_back(static_cast<float>(l0 + (l1 - l0) * frac));
            out_.push_back(static_cast<float>(r0 + (r1 - r0) * frac));
            pos_ += step;
        }
        pos_ -= static_cast<double>(frames);
        prevL_ = tmp_[(frames - 1) * 2];
        prevR_ = tmp_[(frames - 1) * 2 + 1];

        if (out_.empty()) return true;
        size_t outFrames = out_.size() / 2;
        return fwrite(out_.data(), 8, outFrames, stdout) == outFrames;
    }
};

int main(int argc, char** argv) {
    DWORD targetPid = 0;
    RC_PROCESS_LOOPBACK_MODE mode = RC_PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE;
    uintptr_t hwndVal = 0;

    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--include-pid") == 0 && i + 1 < argc) {
            targetPid = static_cast<DWORD>(strtoul(argv[++i], nullptr, 10));
            mode = RC_PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE;
        } else if (strcmp(argv[i], "--exclude-pid") == 0 && i + 1 < argc) {
            targetPid = static_cast<DWORD>(strtoul(argv[++i], nullptr, 10));
            mode = RC_PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE;
        } else if (strcmp(argv[i], "--include-hwnd") == 0 && i + 1 < argc) {
            hwndVal = static_cast<uintptr_t>(strtoull(argv[++i], nullptr, 10));
            mode = RC_PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE;
        }
    }

    if (!targetPid && hwndVal) {
        targetPid = resolvePidFromHwnd(hwndVal);
    }
    if (!targetPid) {
        fprintf(stderr, "missing valid target pid/hwnd\n");
        return 2;
    }

    _setmode(_fileno(stdout), _O_BINARY);
    setvbuf(stdout, nullptr, _IONBF, 0);

    HRESULT hrCo = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    if (FAILED(hrCo)) {
        fprintf(stderr, "CoInitializeEx failed: 0x%08lx\n", static_cast<unsigned long>(hrCo));
        return 3;
    }

    HANDLE evSamples = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    if (!evSamples) {
        CoUninitialize();
        return 4;
    }

    IAudioClient* client = nullptr;
    WAVEFORMATEX wfx = {};
    const char* fmtLabel = "unknown";
    HRESULT lastHr = E_FAIL;
    bool isFloat = true;
    bool usedFallback = false;

    if (tryInitProcessLoopback(targetPid, mode, &client, &wfx, &fmtLabel, &lastHr)) {
        isFloat = (wfx.wFormatTag == WAVE_FORMAT_IEEE_FLOAT);
    } else if (mode == RC_PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE
               && tryInitEndpointFallback(&client, &wfx, &isFloat, &lastHr)) {
        usedFallback = true;
        fmtLabel = "endpoint-fallback";
    } else {
        fprintf(stderr, "Process loopback failed: 0x%08lx\n", static_cast<unsigned long>(lastHr));
        CloseHandle(evSamples);
        CoUninitialize();
        return 7;
    }

    HRESULT hr = client->SetEventHandle(evSamples);
    IAudioCaptureClient* capture = nullptr;
    if (SUCCEEDED(hr)) {
        hr = client->GetService(__uuidof(IAudioCaptureClient), reinterpret_cast<void**>(&capture));
    }
    if (FAILED(hr) || !capture) {
        fprintf(stderr, "GetService IAudioCaptureClient failed: 0x%08lx\n", static_cast<unsigned long>(hr));
        client->Release();
        CloseHandle(evSamples);
        CoUninitialize();
        return 8;
    }

    hr = client->Start();
    if (FAILED(hr)) {
        fprintf(stderr, "IAudioClient::Start failed: 0x%08lx\n", static_cast<unsigned long>(hr));
        capture->Release();
        client->Release();
        CloseHandle(evSamples);
        CoUninitialize();
        return 9;
    }

    fprintf(
        stderr,
        "READY pid=%lu mode=%d fmt=%s rate=%lu ch=%u bits=%u fallback=%d\n",
        static_cast<unsigned long>(targetPid),
        static_cast<int>(mode),
        fmtLabel,
        static_cast<unsigned long>(wfx.nSamplesPerSec),
        static_cast<unsigned>(wfx.nChannels),
        static_cast<unsigned>(wfx.wBitsPerSample),
        usedFallback ? 1 : 0
    );
    fflush(stderr);

    PcmNormalizer normalizer(wfx.nSamplesPerSec, wfx.nChannels, wfx.wBitsPerSample, isFloat);
    const UINT32 blockAlign = wfx.nBlockAlign > 0 ? wfx.nBlockAlign : 8;
    BYTE silence[480 * 8] = {};

    while (g_running.load()) {
        DWORD waitRes = WaitForSingleObject(evSamples, 40);
        if (waitRes == WAIT_OBJECT_0 || waitRes == WAIT_TIMEOUT) {
            UINT32 packetFrames = 0;
            while (SUCCEEDED(capture->GetNextPacketSize(&packetFrames)) && packetFrames > 0) {
                BYTE* data = nullptr;
                UINT32 framesAvail = 0;
                DWORD bufFlags = 0;
                if (FAILED(capture->GetBuffer(&data, &framesAvail, &bufFlags, nullptr, nullptr))) break;
                if (framesAvail > 0) {
                    if (bufFlags & AUDCLNT_BUFFERFLAGS_SILENT) {
                        UINT32 left = framesAvail;
                        while (left > 0) {
                            UINT32 chunk = left > 480 ? 480 : left;
                            if (fwrite(silence, 8, chunk, stdout) != chunk) {
                                g_running = false;
                                break;
                            }
                            left -= chunk;
                        }
                    } else if (data) {
                        if (!normalizer.writeFrames(data, framesAvail, blockAlign)) {
                            g_running = false;
                        }
                    }
                }
                capture->ReleaseBuffer(framesAvail);
                if (!g_running.load()) break;
            }
        } else {
            break;
        }
    }

    client->Stop();
    capture->Release();
    client->Release();
    CloseHandle(evSamples);
    CoUninitialize();
    return 0;
}
