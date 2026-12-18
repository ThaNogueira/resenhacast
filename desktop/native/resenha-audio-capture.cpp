#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif

#include <windows.h>
#include <initguid.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <io.h>
#include <fcntl.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdint>
#include <atomic>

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
        if (riid == IID_IUnknown || riid == IID_IActivateAudioInterfaceCompletionHandler) {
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

    HANDLE evReady = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    HANDLE evSamples = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    if (!evReady || !evSamples) {
        CoUninitialize();
        return 4;
    }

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
        fprintf(stderr, "ActivateAudioInterfaceAsync failed: 0x%08lx\n", static_cast<unsigned long>(hr));
        handler->Release();
        CloseHandle(evReady);
        CloseHandle(evSamples);
        CoUninitialize();
        return 5;
    }

    WaitForSingleObject(evReady, 5000);
    if (asyncOp) asyncOp->Release();

    IAudioClient* client = handler->audioClient;
    HRESULT actHr = handler->activateResult;
    handler->Release();

    if (FAILED(actHr) || !client) {
        fprintf(stderr, "ActivateCompleted failed: 0x%08lx\n", static_cast<unsigned long>(actHr));
        CloseHandle(evReady);
        CloseHandle(evSamples);
        CoUninitialize();
        return 6;
    }

    WAVEFORMATEX wfx = {};
    wfx.wFormatTag = WAVE_FORMAT_IEEE_FLOAT;
    wfx.nChannels = 2;
    wfx.nSamplesPerSec = 48000;
    wfx.wBitsPerSample = 32;
    wfx.nBlockAlign = (wfx.nChannels * wfx.wBitsPerSample) / 8;
    wfx.nAvgBytesPerSec = wfx.nSamplesPerSec * wfx.nBlockAlign;

    DWORD flags = AUDCLNT_STREAMFLAGS_LOOPBACK
                | AUDCLNT_STREAMFLAGS_EVENTCALLBACK
                | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM
                | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;

    hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED, flags, 200000, 0, &wfx, nullptr);
    if (FAILED(hr)) {
        fprintf(stderr, "IAudioClient::Initialize failed: 0x%08lx\n", static_cast<unsigned long>(hr));
        client->Release();
        CloseHandle(evReady);
        CloseHandle(evSamples);
        CoUninitialize();
        return 7;
    }

    hr = client->SetEventHandle(evSamples);
    IAudioCaptureClient* capture = nullptr;
    if (SUCCEEDED(hr)) {
        hr = client->GetService(__uuidof(IAudioCaptureClient), reinterpret_cast<void**>(&capture));
    }
    if (FAILED(hr) || !capture) {
        fprintf(stderr, "GetService IAudioCaptureClient failed: 0x%08lx\n", static_cast<unsigned long>(hr));
        client->Release();
        CloseHandle(evReady);
        CloseHandle(evSamples);
        CoUninitialize();
        return 8;
    }

    hr = client->Start();
    if (FAILED(hr)) {
        fprintf(stderr, "IAudioClient::Start failed: 0x%08lx\n", static_cast<unsigned long>(hr));
        capture->Release();
        client->Release();
        CloseHandle(evReady);
        CloseHandle(evSamples);
        CoUninitialize();
        return 9;
    }

    // Emit ready signal on stderr
    fprintf(stderr, "READY pid=%lu mode=%d\n", static_cast<unsigned long>(targetPid), static_cast<int>(mode));
    fflush(stderr);

    const UINT32 frameBytes = wfx.nBlockAlign; // 8 bytes per stereo f32 frame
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
                            if (fwrite(silence, frameBytes, chunk, stdout) != chunk) {
                                g_running = false;
                                break;
                            }
                            left -= chunk;
                        }
                    } else if (data) {
                        if (fwrite(data, frameBytes, framesAvail, stdout) != framesAvail) {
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
    CloseHandle(evReady);
    CloseHandle(evSamples);
    CoUninitialize();
    return 0;
}
