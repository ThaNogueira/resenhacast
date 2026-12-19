#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif

#include <windows.h>
#include <avrt.h>
#include <future>
#include <initguid.h>
#include <objidlbase.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audiopolicy.h>
#include <tlhelp32.h>
#include <psapi.h>
#include <mmreg.h>
#include <ks.h>
#include <ksmedia.h>
#include <io.h>
#include <fcntl.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cstdint>
#include <cwctype>
#include <string>
#include <vector>
#include <set>
#include <map>
#include <algorithm>
#include <cmath>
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
#ifndef AUDCLNT_E_DEVICE_INVALIDATED
#define AUDCLNT_E_DEVICE_INVALIDATED ((HRESULT)0x88890004L)
#endif

static std::atomic<bool> g_running{true};

static std::wstring toLowerW(const std::wstring& s) {
    std::wstring out = s;
    for (auto& c : out) c = static_cast<wchar_t>(towlower(c));
    return out;
}

static std::wstring utf8ToWide(const char* s) {
    if (!s || !*s) return L"";
    int needed = MultiByteToWideChar(CP_UTF8, 0, s, -1, nullptr, 0);
    if (needed <= 1) return L"";
    std::wstring out(needed - 1, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s, -1, &out[0], needed);
    return out;
}

// Completion handler MUST support IAgileObject so ActivateAudioInterfaceAsync
// can invoke ActivateCompleted safely from an MTA worker thread.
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
            || riid == __uuidof(IActivateAudioInterfaceCompletionHandler)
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

struct ProcEntry {
    DWORD pid = 0;
    DWORD parentPid = 0;
    std::wstring exeName; // lowercase basename (e.g. chrome.exe)
    mutable std::wstring exeDir;
    mutable bool checkedDir = false;
    const std::wstring& directory() const;
};

struct ProcSnapshot {
    std::map<DWORD, ProcEntry> byPid;
};

static std::wstring queryProcessFullPath(DWORD pid) {
    HANDLE h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (!h) return L"";
    wchar_t buf[MAX_PATH * 2] = {};
    DWORD size = static_cast<DWORD>(sizeof(buf) / sizeof(buf[0]));
    std::wstring res;
    if (QueryFullProcessImageNameW(h, 0, buf, &size) && size > 0) {
        res.assign(buf, size);
    }
    CloseHandle(h);
    return res;
}

// Only look up paths for window candidates, their parents and active audio sessions.
// A new snapshot invalidates all path data, including recycled process IDs.
const std::wstring& ProcEntry::directory() const {
    if (!checkedDir) {
        checkedDir = true;
        const auto full = queryProcessFullPath(pid);
        const size_t slash = full.find_last_of(L"\\/");
        if (slash != std::wstring::npos) exeDir = toLowerW(full.substr(0, slash));
    }
    return exeDir;
}

static ProcSnapshot takeProcessSnapshot() {
    ProcSnapshot snap;
    HANDLE hSnap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (hSnap == INVALID_HANDLE_VALUE) return snap;

    PROCESSENTRY32W pe = {};
    pe.dwSize = sizeof(pe);
    if (Process32FirstW(hSnap, &pe)) {
        do {
            ProcEntry e;
            e.pid = pe.th32ProcessID;
            e.parentPid = pe.th32ParentProcessID;
            e.exeName = toLowerW(pe.szExeFile);
            snap.byPid[e.pid] = std::move(e);
        } while (Process32NextW(hSnap, &pe));
    }
    CloseHandle(hSnap);
    return snap;
}

static bool isGenericSystemOrLauncherExe(const std::wstring& exeLower) {
    static const wchar_t* kGeneric[] = {
        L"explorer.exe", L"svchost.exe", L"services.exe", L"wininit.exe",
        L"csrss.exe", L"smss.exe", L"dwm.exe", L"cmd.exe", L"powershell.exe",
        L"pwsh.exe", L"conhost.exe", L"taskmgr.exe", L"applicationframehost.exe",
        L"runtimebroker.exe", L"sihost.exe", L"backgroundtaskhost.exe",
        L"steam.exe", L"steamwebhelper.exe", L"epicgameslauncher.exe",
        L"battle.net.exe", L"riotclientservices.exe", L"riotclientux.exe",
        L"eadesktop.exe", L"upc.exe", L"xboxapp.exe", L"gamingservices.exe",
        L"audiodg.exe", L"system", L"[system process]"
    };
    for (const auto* g : kGeneric) {
        if (exeLower == g) return true;
    }
    return false;
}

static bool isGenericSystemDir(const std::wstring& dirLower) {
    if (dirLower.empty()) return true;
    if (dirLower.find(L"\\windows\\system32") != std::wstring::npos) return true;
    if (dirLower.find(L"\\windows\\syswow64") != std::wstring::npos) return true;
    if (dirLower.find(L"\\windows\\immersivecontrolpanel") != std::wstring::npos) return true;
    return false;
}

static bool isDescendantOf(const ProcSnapshot& snap, DWORD pid, DWORD ancestorPid) {
    if (!pid || !ancestorPid) return false;
    if (pid == ancestorPid) return true;
    DWORD cur = pid;
    for (int depth = 0; depth < 32; depth++) {
        auto it = snap.byPid.find(cur);
        if (it == snap.byPid.end()) break;
        DWORD parent = it->second.parentPid;
        if (!parent || parent == cur) break;
        if (parent == ancestorPid) return true;
        cur = parent;
    }
    return false;
}

// Climb parents while the parent belongs to the same executable (or same non-generic game folder).
static DWORD findAppRootPid(const ProcSnapshot& snap, DWORD pid) {
    auto itStart = snap.byPid.find(pid);
    if (itStart == snap.byPid.end()) return pid;
    const std::wstring baseExe = itStart->second.exeName;
    const std::wstring baseDir = itStart->second.directory();

    DWORD cur = pid;
    for (int depth = 0; depth < 16; depth++) {
        auto it = snap.byPid.find(cur);
        if (it == snap.byPid.end()) break;
        DWORD parent = it->second.parentPid;
        if (!parent || parent == cur) break;
        auto itP = snap.byPid.find(parent);
        if (itP == snap.byPid.end()) break;
        const std::wstring& pExe = itP->second.exeName;
        if (isGenericSystemOrLauncherExe(pExe)) break;
        bool sameExe = !baseExe.empty() && (pExe == baseExe);
        bool sameAppDir = !baseDir.empty() && !isGenericSystemDir(baseDir) && (itP->second.directory() == baseDir);
        if (!sameExe && !sameAppDir) break;
        cur = parent;
    }
    return cur;
}

struct EnumHwndPidsCtx {
    DWORD outerPid = 0;
    std::vector<DWORD> childPids;
};

static BOOL CALLBACK EnumChildWindowPids(HWND hwnd, LPARAM lParam) {
    auto* ctx = reinterpret_cast<EnumHwndPidsCtx*>(lParam);
    DWORD pid = 0;
    GetWindowThreadProcessId(hwnd, &pid);
    if (pid != 0 && pid != ctx->outerPid) {
        if (std::find(ctx->childPids.begin(), ctx->childPids.end(), pid) == ctx->childPids.end()) {
            ctx->childPids.push_back(pid);
        }
    }
    return TRUE;
}

static void getWindowCandidatePids(uintptr_t hwndVal, const ProcSnapshot& snap, std::vector<DWORD>& outPids) {
    HWND hwnd = reinterpret_cast<HWND>(hwndVal);
    if (!hwnd || !IsWindow(hwnd)) return;
    DWORD pid = 0;
    GetWindowThreadProcessId(hwnd, &pid);
    if (!pid) return;

    wchar_t cls[128] = {};
    bool isUwpFrame = (GetClassNameW(hwnd, cls, 128) && wcscmp(cls, L"ApplicationFrameWindow") == 0);

    EnumHwndPidsCtx ctx;
    ctx.outerPid = pid;
    EnumChildWindows(hwnd, EnumChildWindowPids, reinterpret_cast<LPARAM>(&ctx));

    for (DWORD cp : ctx.childPids) {
        auto it = snap.byPid.find(cp);
        if (it != snap.byPid.end() && isGenericSystemOrLauncherExe(it->second.exeName)) continue;
        if (std::find(outPids.begin(), outPids.end(), cp) == outPids.end()) {
            outPids.push_back(cp);
        }
    }
    if (!isUwpFrame || outPids.empty()) {
        auto it = snap.byPid.find(pid);
        if (it == snap.byPid.end() || it->second.exeName != L"applicationframehost.exe") {
            if (std::find(outPids.begin(), outPids.end(), pid) == outPids.end()) {
                outPids.push_back(pid);
            }
        }
    }
}

struct AudioSessionPidInfo {
    DWORD pid = 0;
    bool isActive = false;
};

static void queryActiveAudioSessionPids(std::vector<AudioSessionPidInfo>& out) {
    out.clear();
    IMMDeviceEnumerator* enumerator = nullptr;
    HRESULT hr = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&enumerator));
    if (FAILED(hr) || !enumerator) return;

    const ERole roles[] = { eConsole, eMultimedia };
    std::set<std::wstring> seenDeviceIds;

    for (ERole role : roles) {
        IMMDevice* device = nullptr;
        if (FAILED(enumerator->GetDefaultAudioEndpoint(eRender, role, &device)) || !device) continue;

        LPWSTR devId = nullptr;
        std::wstring devIdStr;
        if (SUCCEEDED(device->GetId(&devId)) && devId) {
            devIdStr = devId;
            CoTaskMemFree(devId);
        }
        if (!devIdStr.empty() && !seenDeviceIds.insert(devIdStr).second) {
            device->Release();
            continue;
        }

        IAudioSessionManager2* mgr = nullptr;
        if (SUCCEEDED(device->Activate(__uuidof(IAudioSessionManager2), CLSCTX_ALL, nullptr, reinterpret_cast<void**>(&mgr))) && mgr) {
            IAudioSessionEnumerator* sessEnum = nullptr;
            if (SUCCEEDED(mgr->GetSessionEnumerator(&sessEnum)) && sessEnum) {
                int count = 0;
                if (SUCCEEDED(sessEnum->GetCount(&count))) {
                    for (int i = 0; i < count; i++) {
                        IAudioSessionControl* ctrl = nullptr;
                        if (FAILED(sessEnum->GetSession(i, &ctrl)) || !ctrl) continue;
                        IAudioSessionControl2* ctrl2 = nullptr;
                        if (SUCCEEDED(ctrl->QueryInterface(__uuidof(IAudioSessionControl2), reinterpret_cast<void**>(&ctrl2))) && ctrl2) {
                            DWORD spid = 0;
                            if (SUCCEEDED(ctrl2->GetProcessId(&spid)) && spid != 0) {
                                AudioSessionState state = AudioSessionStateInactive;
                                ctrl->GetState(&state);
                                if (state == AudioSessionStateActive || state == AudioSessionStateInactive) {
                                    bool active = (state == AudioSessionStateActive);
                                    bool found = false;
                                    for (auto& existing : out) {
                                        if (existing.pid == spid) {
                                            existing.isActive = existing.isActive || active;
                                            found = true;
                                            break;
                                        }
                                    }
                                    if (!found) out.push_back({ spid, active });
                                }
                            }
                            ctrl2->Release();
                        }
                        ctrl->Release();
                    }
                }
                sessEnum->Release();
            }
            mgr->Release();
        }
        device->Release();
    }
    enumerator->Release();
}

static void addDisjointRootPid(const ProcSnapshot& snap, DWORD candidatePid, DWORD selfPid, std::vector<DWORD>& roots) {
    if (!candidatePid) return;
    if (selfPid && isDescendantOf(snap, candidatePid, selfPid)) return;
    DWORD root = findAppRootPid(snap, candidatePid);
    if (!root) return;
    if (selfPid && isDescendantOf(snap, root, selfPid)) return;
    for (DWORD existing : roots) {
        if (existing == root) return;
        if (isDescendantOf(snap, root, existing)) return;
    }
    // If new root is an ancestor of an existing root, replace existing
    for (size_t i = 0; i < roots.size();) {
        if (isDescendantOf(snap, roots[i], root)) {
            roots.erase(roots.begin() + i);
        } else {
            i++;
        }
    }
    roots.push_back(root);
}

static std::vector<DWORD> resolveIncludeRootsForHwnd(
    uintptr_t hwndVal,
    DWORD explicitPid,
    DWORD selfPid,
    const ProcSnapshot& snap,
    const std::vector<AudioSessionPidInfo>& sessions
) {
    std::vector<DWORD> seeds;
    if (explicitPid) seeds.push_back(explicitPid);
    if (hwndVal) getWindowCandidatePids(hwndVal, snap, seeds);

    std::vector<DWORD> roots;
    std::set<std::wstring> targetExeNames;
    std::set<std::wstring> targetDirs;

    for (DWORD sp : seeds) {
        if (selfPid && isDescendantOf(snap, sp, selfPid)) {
            continue;
        }
        addDisjointRootPid(snap, sp, selfPid, roots);
        auto it = snap.byPid.find(sp);
        if (it != snap.byPid.end()) {
            if (!it->second.exeName.empty() && !isGenericSystemOrLauncherExe(it->second.exeName)) {
                targetExeNames.insert(it->second.exeName);
            }
            if (!it->second.directory().empty() && !isGenericSystemDir(it->second.directory())) {
                targetDirs.insert(it->second.directory());
            }
        }
    }

    // Add sibling processes with active audio sessions matching the same exeName or non-generic app folder
    for (const auto& s : sessions) {
        if (roots.size() >= 6) break;
        auto it = snap.byPid.find(s.pid);
        if (it == snap.byPid.end()) continue;
        if (selfPid && isDescendantOf(snap, s.pid, selfPid)) continue;
        bool matchExe = targetExeNames.count(it->second.exeName) > 0;
        bool matchDir = !it->second.directory().empty() && targetDirs.count(it->second.directory()) > 0;
        if (matchExe || matchDir) {
            addDisjointRootPid(snap, s.pid, selfPid, roots);
        }
    }

    // Also capture any sibling process of the exact same exeName (e.g., Chrome/Edge/Discord audio utility siblings)
    // even if its audio session hasn't started playing yet.
    for (const auto& kv : snap.byPid) {
        if (roots.size() >= 6) break;
        const ProcEntry& pe = kv.second;
        if (selfPid && isDescendantOf(snap, pe.pid, selfPid)) continue;
        if (targetExeNames.count(pe.exeName) > 0) {
            addDisjointRootPid(snap, pe.pid, selfPid, roots);
        }
    }

    return roots;
}

static std::vector<DWORD> resolveExcludedAppsIncludeRoots(
    DWORD selfPid,
    const std::set<std::wstring>& excludedExeNames,
    const ProcSnapshot& snap,
    const std::vector<AudioSessionPidInfo>& sessions
) {
    std::vector<DWORD> roots;
    for (const auto& s : sessions) {
        if (roots.size() >= 12) break;
        if (!s.pid) continue;
        if (selfPid && isDescendantOf(snap, s.pid, selfPid)) continue;
        auto it = snap.byPid.find(s.pid);
        if (it != snap.byPid.end()) {
            if (excludedExeNames.count(it->second.exeName) > 0) continue;
            DWORD root = findAppRootPid(snap, s.pid);
            auto itRoot = snap.byPid.find(root);
            if (itRoot != snap.byPid.end() && excludedExeNames.count(itRoot->second.exeName) > 0) continue;
        }
        addDisjointRootPid(snap, s.pid, selfPid, roots);
    }
    return roots;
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
    bool useEvent;
    const char* label;
};

static bool tryInitProcessLoopback(
    DWORD targetPid,
    RC_PROCESS_LOOPBACK_MODE mode,
    IAudioClient** outClient,
    WAVEFORMATEX* outFmt,
    bool* outUseEvent,
    const char** outLabel,
    HRESULT* outLastHr
) {
    // Official Microsoft ApplicationLoopback sample uses WAVE_FORMAT_PCM 16-bit
    // with LOOPBACK | EVENTCALLBACK and hnsBufferDuration = 0 (no AUTOCONVERTPCM).
    // Some Windows 11 builds / Spatial Audio drivers drop audio or fail when
    // AUTOCONVERTPCM + SRC_DEFAULT_QUALITY are passed first, so keep plain PCM first.
    static const FormatSpec specs[] = {
        { WAVE_FORMAT_PCM,        48000, 2, 16, AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK, true,  "s16-48k-evt" },
        { WAVE_FORMAT_PCM,        44100, 2, 16, AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK, true,  "s16-44k-evt" },
        { WAVE_FORMAT_IEEE_FLOAT, 48000, 2, 32, AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK, true,  "f32-48k-evt" },
        { WAVE_FORMAT_PCM,        48000, 2, 16, AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM, true, "s16-48k-auto" },
        { WAVE_FORMAT_IEEE_FLOAT, 48000, 2, 32, AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM, true, "f32-48k-auto" },
        { WAVE_FORMAT_PCM,        48000, 2, 16, AUDCLNT_STREAMFLAGS_LOOPBACK, false, "s16-48k-poll" },
        { WAVE_FORMAT_IEEE_FLOAT, 48000, 2, 32, AUDCLNT_STREAMFLAGS_LOOPBACK, false, "f32-48k-poll" },
    };

    HRESULT lastHr = E_FAIL;

    for (const auto& s : specs) {
        IAudioClient* client = nullptr;
        HRESULT actHr = activateProcessLoopbackClient(targetPid, mode, &client);
        if (FAILED(actHr) || !client) {
            *outLastHr = actHr;
            return false;
        }

        WAVEFORMATEX wfx = {};
        wfx.wFormatTag = s.formatTag;
        wfx.nChannels = s.channels;
        wfx.nSamplesPerSec = s.sampleRate;
        wfx.wBitsPerSample = s.bitsPerSample;
        wfx.nBlockAlign = (wfx.nChannels * wfx.wBitsPerSample) / 8;
        wfx.nAvgBytesPerSec = wfx.nSamplesPerSec * wfx.nBlockAlign;

        HRESULT hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED, s.flags, 0, 0, &wfx, nullptr);
        if (SUCCEEDED(hr)) {
            *outClient = client;
            *outFmt = wfx;
            *outUseEvent = s.useEvent;
            *outLabel = s.label;
            *outLastHr = S_OK;
            return true;
        }
        lastHr = hr;
        client->Release();
    }

    *outLastHr = lastHr;
    return false;
}

static bool tryInitEndpointFallback(
    IAudioClient** outClient,
    WAVEFORMATEX* outFmt,
    bool* outIsFloat,
    bool* outUseEvent,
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
    bool useEvent = true;
    if (FAILED(hr)) {
        // Retry endpoint loopback in polling mode
        client->Release();
        client = nullptr;
        useEvent = false;
        HRESULT hrEnum = CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, IID_PPV_ARGS(&enumerator));
        if (SUCCEEDED(hrEnum) && enumerator) {
            if (SUCCEEDED(enumerator->GetDefaultAudioEndpoint(eRender, eConsole, &endpoint)) && endpoint) {
                if (SUCCEEDED(endpoint->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void**>(&client))) && client) {
                    hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, 0, 0, mixFmt, nullptr);
                }
                endpoint->Release();
            }
            enumerator->Release();
        }
    }
    if (FAILED(hr) || !client) {
        CoTaskMemFree(mixFmt);
        if (client) client->Release();
        *outLastHr = hr;
        return false;
    }

    bool isFloat = false;
    if (mixFmt->wFormatTag == WAVE_FORMAT_IEEE_FLOAT) {
        isFloat = true;
    } else if (mixFmt->wFormatTag == WAVE_FORMAT_EXTENSIBLE && mixFmt->cbSize >= 22) {
        static const GUID kIeeeFloatSub = { 0x00000003, 0x0000, 0x0010, { 0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71 } };
        const auto* ext = reinterpret_cast<const WAVEFORMATEXTENSIBLE*>(mixFmt);
        if (IsEqualGUID(ext->SubFormat, kIeeeFloatSub)) {
            isFloat = true;
        }
    }

    *outFmt = *mixFmt;
    outFmt->cbSize = 0;
    CoTaskMemFree(mixFmt);
    *outClient = client;
    *outIsFloat = isFloat;
    *outUseEvent = useEvent;
    *outLastHr = S_OK;
    return true;
}

// Resamples/converts an arbitrary WASAPI buffer into 48kHz stereo float32 and stores up to ~160ms in a ring queue.
class SlotPcmQueue {
    DWORD inRate_ = 48000;
    WORD inChannels_ = 2;
    WORD inBits_ = 16;
    bool inFloat_ = false;
    double pos_ = 0.0;
    bool hasPrev_ = false;
    float prevL_ = 0.0f;
    float prevR_ = 0.0f;

    std::vector<float> tmp_;
    std::vector<float> resampled_;

    static constexpr size_t kCapFrames = 9600; // 200ms at 48kHz
    std::vector<float> ring_; // kCapFrames * 2
    size_t readIdx_ = 0;
    size_t writeIdx_ = 0;
    size_t count_ = 0;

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

    void pushRing(const float* lr, size_t frames) {
        for (size_t i = 0; i < frames; i++) {
            if (count_ >= kCapFrames) {
                readIdx_ = (readIdx_ + 1) % kCapFrames;
                count_--;
            }
            ring_[writeIdx_ * 2] = lr[i * 2];
            ring_[writeIdx_ * 2 + 1] = lr[i * 2 + 1];
            writeIdx_ = (writeIdx_ + 1) % kCapFrames;
            count_++;
        }
    }

public:
    SlotPcmQueue() : ring_(kCapFrames * 2, 0.0f) {}

    void configure(DWORD rate, WORD channels, WORD bits, bool isFloat) {
        inRate_ = rate > 0 ? rate : 48000;
        inChannels_ = channels > 0 ? channels : 2;
        inBits_ = bits > 0 ? bits : 16;
        inFloat_ = isFloat;
        pos_ = 0.0;
        hasPrev_ = false;
        readIdx_ = writeIdx_ = count_ = 0;
    }

    void pushSilence(size_t inFrames) {
        if (inFrames == 0) return;
        size_t outFrames = (inRate_ == 48000)
            ? inFrames
            : static_cast<size_t>((static_cast<double>(inFrames) * 48000.0) / static_cast<double>(inRate_) + 0.5);
        if (outFrames > kCapFrames) outFrames = kCapFrames;
        tmp_.assign(outFrames * 2, 0.0f);
        pushRing(tmp_.data(), outFrames);
        hasPrev_ = false;
        pos_ = 0.0;
    }

    void pushRaw(const BYTE* data, UINT32 frames, UINT32 blockAlign) {
        if (!data || frames == 0) return;
        if (inRate_ == 48000 && inChannels_ == 2 && inFloat_ && inBits_ == 32) {
            pushRing(reinterpret_cast<const float*>(data), frames);
            return;
        }
        tmp_.resize(frames * 2);
        for (UINT32 i = 0; i < frames; i++) {
            decodeFrame(data + i * blockAlign, tmp_[i * 2], tmp_[i * 2 + 1]);
        }
        if (inRate_ == 48000) {
            pushRing(tmp_.data(), frames);
            return;
        }
        const double step = static_cast<double>(inRate_) / 48000.0;
        resampled_.clear();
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
            resampled_.push_back(static_cast<float>(l0 + (l1 - l0) * frac));
            resampled_.push_back(static_cast<float>(r0 + (r1 - r0) * frac));
            pos_ += step;
        }
        pos_ -= static_cast<double>(frames);
        prevL_ = tmp_[(frames - 1) * 2];
        prevR_ = tmp_[(frames - 1) * 2 + 1];
        if (!resampled_.empty()) {
            pushRing(resampled_.data(), resampled_.size() / 2);
        }
    }

    size_t availableFrames() const { return count_; }

    void mixAdd(float* outInterleaved, size_t maxFrames) {
        size_t n = (count_ < maxFrames) ? count_ : maxFrames;
        for (size_t i = 0; i < n; i++) {
            outInterleaved[i * 2] += ring_[readIdx_ * 2];
            outInterleaved[i * 2 + 1] += ring_[readIdx_ * 2 + 1];
            readIdx_ = (readIdx_ + 1) % kCapFrames;
            count_--;
        }
    }
};

struct CaptureSlot {
    DWORD targetPid = 0;
    RC_PROCESS_LOOPBACK_MODE mode = RC_PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE;
    IAudioClient* client = nullptr;
    IAudioCaptureClient* capture = nullptr;
    HANDLE evSamples = nullptr;
    WAVEFORMATEX wfx = {};
    bool useEvent = true;
    bool isEndpointFallback = false;
    std::string fmtLabel;
    SlotPcmQueue queue;
    bool active = false;
    bool invalidated = false;

    void close() {
        active = false;
        if (client) {
            client->Stop();
        }
        if (capture) {
            capture->Release();
            capture = nullptr;
        }
        if (client) {
            client->Release();
            client = nullptr;
        }
        if (evSamples) {
            CloseHandle(evSamples);
            evSamples = nullptr;
        }
    }

    bool openProcess(DWORD pid, RC_PROCESS_LOOPBACK_MODE m, HRESULT* outHr) {
        close();
        targetPid = pid;
        mode = m;
        invalidated = false;

        const char* label = "unknown";
        if (!tryInitProcessLoopback(pid, m, &client, &wfx, &useEvent, &label, outHr)) {
            return false;
        }
        fmtLabel = label;

        if (useEvent) {
            evSamples = CreateEventW(nullptr, FALSE, FALSE, nullptr);
            if (!evSamples || FAILED(*outHr = client->SetEventHandle(evSamples))) {
                close();
                return false;
            }
        }
        if (FAILED(*outHr = client->GetService(__uuidof(IAudioCaptureClient), reinterpret_cast<void**>(&capture))) || !capture) {
            close();
            return false;
        }
        if (FAILED(*outHr = client->Start())) {
            close();
            return false;
        }
        bool isFloat = (wfx.wFormatTag == WAVE_FORMAT_IEEE_FLOAT);
        queue.configure(wfx.nSamplesPerSec, wfx.nChannels, wfx.wBitsPerSample, isFloat);
        active = true;
        return true;
    }

    bool openEndpointFallback(HRESULT* outHr) {
        close();
        targetPid = 0;
        isEndpointFallback = true;
        invalidated = false;
        bool isFloat = true;
        if (!tryInitEndpointFallback(&client, &wfx, &isFloat, &useEvent, outHr)) {
            return false;
        }
        fmtLabel = "endpoint-fallback";
        if (useEvent) {
            evSamples = CreateEventW(nullptr, FALSE, FALSE, nullptr);
            if (!evSamples || FAILED(*outHr = client->SetEventHandle(evSamples))) {
                close();
                return false;
            }
        }
        if (FAILED(*outHr = client->GetService(__uuidof(IAudioCaptureClient), reinterpret_cast<void**>(&capture))) || !capture) {
            close();
            return false;
        }
        if (FAILED(*outHr = client->Start())) {
            close();
            return false;
        }
        queue.configure(wfx.nSamplesPerSec, wfx.nChannels, wfx.wBitsPerSample, isFloat);
        active = true;
        return true;
    }

    void drainPackets() {
        if (!active || !capture) return;
        const UINT32 blockAlign = wfx.nBlockAlign > 0 ? wfx.nBlockAlign : 4;
        for (int iter = 0; iter < 32; iter++) {
            UINT32 packetFrames = 0;
            HRESULT hr = capture->GetNextPacketSize(&packetFrames);
            if (hr == AUDCLNT_E_DEVICE_INVALIDATED) {
                invalidated = true;
                break;
            }
            if (FAILED(hr) || packetFrames == 0) break;

            BYTE* data = nullptr;
            UINT32 framesAvail = 0;
            DWORD bufFlags = 0;
            hr = capture->GetBuffer(&data, &framesAvail, &bufFlags, nullptr, nullptr);
            if (hr == AUDCLNT_E_DEVICE_INVALIDATED) {
                invalidated = true;
                break;
            }
            if (FAILED(hr)) break;
            if (framesAvail > 0) {
                if (bufFlags & AUDCLNT_BUFFERFLAGS_SILENT) {
                    queue.pushSilence(framesAvail);
                } else if (data) {
                    queue.pushRaw(data, framesAvail, blockAlign);
                }
            }
            capture->ReleaseBuffer(framesAvail);
        }
    }
};

enum class CaptureStrategy {
    IncludeHwnd,
    ExcludePid,
    ExcludeApps
};

int main(int argc, char** argv) {
    DWORD explicitPid = 0;
    DWORD selfPid = 0;
    uintptr_t hwndVal = 0;
    CaptureStrategy strategy = CaptureStrategy::IncludeHwnd;
    std::set<std::wstring> excludedExeNames;

    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--include-pid") == 0 && i + 1 < argc) {
            explicitPid = static_cast<DWORD>(strtoul(argv[++i], nullptr, 10));
            strategy = CaptureStrategy::IncludeHwnd;
        } else if (strcmp(argv[i], "--include-hwnd") == 0 && i + 1 < argc) {
            hwndVal = static_cast<uintptr_t>(strtoull(argv[++i], nullptr, 10));
            strategy = CaptureStrategy::IncludeHwnd;
        } else if (strcmp(argv[i], "--exclude-pid") == 0 && i + 1 < argc) {
            selfPid = static_cast<DWORD>(strtoul(argv[++i], nullptr, 10));
            strategy = CaptureStrategy::ExcludePid;
        } else if (strcmp(argv[i], "--exclude-apps") == 0 && i + 2 < argc) {
            selfPid = static_cast<DWORD>(strtoul(argv[++i], nullptr, 10));
            std::wstring raw = toLowerW(utf8ToWide(argv[++i]));
            size_t start = 0;
            while (start < raw.size()) {
                size_t comma = raw.find(L',', start);
                std::wstring tok = (comma == std::wstring::npos) ? raw.substr(start) : raw.substr(start, comma - start);
                if (!tok.empty()) excludedExeNames.insert(tok);
                if (comma == std::wstring::npos) break;
                start = comma + 1;
            }
            strategy = CaptureStrategy::ExcludeApps;
        } else if (strcmp(argv[i], "--self-pid") == 0 && i + 1 < argc) {
            selfPid = static_cast<DWORD>(strtoul(argv[++i], nullptr, 10));
        }
    }

    _setmode(_fileno(stdout), _O_BINARY);
    setvbuf(stdout, nullptr, _IONBF, 0);

    HRESULT hrCo = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    if (FAILED(hrCo)) {
        fprintf(stderr, "CoInitializeEx failed: 0x%08lx\n", static_cast<unsigned long>(hrCo));
        return 3;
    }

    ProcSnapshot snap = takeProcessSnapshot();
    std::vector<AudioSessionPidInfo> sessions;
    queryActiveAudioSessionPids(sessions);

    std::vector<CaptureSlot*> slots;
    bool usedFallback = false;
    HRESULT lastHr = E_FAIL;

    if (strategy == CaptureStrategy::IncludeHwnd) {
        std::vector<DWORD> roots = resolveIncludeRootsForHwnd(hwndVal, explicitPid, selfPid, snap, sessions);
        if (roots.empty()) {
            fprintf(stderr, "missing valid target pid/hwnd (or self window blocked)\n");
            CoUninitialize();
            return 2;
        }
        for (DWORD rpid : roots) {
            auto* slot = new CaptureSlot();
            HRESULT hr = E_FAIL;
            if (slot->openProcess(rpid, RC_PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE, &hr)) {
                slots.push_back(slot);
            } else {
                lastHr = hr;
                delete slot;
            }
        }
        if (slots.empty()) {
            fprintf(stderr, "Process loopback failed: 0x%08lx\n", static_cast<unsigned long>(lastHr));
            CoUninitialize();
            return 7;
        }
    } else if (strategy == CaptureStrategy::ExcludePid) {
        if (!selfPid) {
            fprintf(stderr, "missing selfPid for exclude mode\n");
            CoUninitialize();
            return 2;
        }
        auto* slot = new CaptureSlot();
        HRESULT hr = E_FAIL;
        if (slot->openProcess(selfPid, RC_PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE, &hr)) {
            slots.push_back(slot);
        } else if (slot->openEndpointFallback(&hr)) {
            usedFallback = true;
            slots.push_back(slot);
        } else {
            delete slot;
            fprintf(stderr, "Process loopback failed: 0x%08lx\n", static_cast<unsigned long>(hr));
            CoUninitialize();
            return 7;
        }
    } else {
        // ExcludeApps: dynamically capture all active audio app roots except selfPid and excludedExeNames (e.g. Discord)
        std::vector<DWORD> roots = resolveExcludedAppsIncludeRoots(selfPid, excludedExeNames, snap, sessions);
        for (DWORD rpid : roots) {
            auto* slot = new CaptureSlot();
            HRESULT hr = E_FAIL;
            if (slot->openProcess(rpid, RC_PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE, &hr)) {
                slots.push_back(slot);
            } else {
                lastHr = hr;
                delete slot;
            }
        }
        // Probe Process_Loopback readiness even if zero non-Discord apps are currently playing audio
        if (slots.empty()) {
            DWORD probePid = GetCurrentProcessId();
            IAudioClient* probeClient = nullptr;
            WAVEFORMATEX probeFmt = {};
            bool probeEvt = true;
            const char* probeLbl = "";
            HRESULT probeHr = E_FAIL;
            if (tryInitProcessLoopback(probePid, RC_PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE, &probeClient, &probeFmt, &probeEvt, &probeLbl, &probeHr)) {
                if (probeClient) probeClient->Release();
            } else {
                // Process loopback unsupported on this OS -> fallback to exclude-pid or endpoint
                auto* slot = new CaptureSlot();
                HRESULT hr = E_FAIL;
                if (selfPid && slot->openProcess(selfPid, RC_PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE, &hr)) {
                    slots.push_back(slot);
                    strategy = CaptureStrategy::ExcludePid;
                } else if (slot->openEndpointFallback(&hr)) {
                    usedFallback = true;
                    slots.push_back(slot);
                    strategy = CaptureStrategy::ExcludePid;
                } else {
                    delete slot;
                    fprintf(stderr, "Process loopback failed: 0x%08lx\n", static_cast<unsigned long>(probeHr));
                    CoUninitialize();
                    return 7;
                }
            }
        }
    }

    std::string pidList;
    for (size_t i = 0; i < slots.size(); i++) {
        if (i > 0) pidList += ",";
        pidList += std::to_string(slots[i]->targetPid);
    }
    const char* firstFmt = slots.empty() ? "dynamic-idle" : slots[0]->fmtLabel.c_str();
    fprintf(
        stderr,
        "READY strategy=%d slots=%zu pids=[%s] fmt=%s fallback=%d\n",
        static_cast<int>(strategy),
        slots.size(),
        pidList.c_str(),
        firstFmt,
        usedFallback ? 1 : 0
    );
    fflush(stderr);

    // Paced 10ms / 480-frame 48kHz stereo float32 streaming loop
    constexpr size_t kTickFrames = 480;
    std::vector<float> mixBuf(kTickFrames * 2, 0.0f);

    // A one-shot timer follows the QPC schedule without spinning or changing global timer resolution.
    HANDLE tickTimer = CreateWaitableTimerExW(nullptr, nullptr, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION,
                                              TIMER_MODIFY_STATE | SYNCHRONIZE);
    if (!tickTimer) tickTimer = CreateWaitableTimerW(nullptr, FALSE, nullptr);
    LARGE_INTEGER freq = {};
    QueryPerformanceFrequency(&freq);
    LARGE_INTEGER nextTick = {};
    QueryPerformanceCounter(&nextTick);
    const LONGLONG tickCounts = (freq.QuadPart / 100); // 10ms

    // Keep process enumeration and COM session queries off the 10 ms mixer.
    // Each scan owns its snapshot. Only the mixer touches WASAPI capture slots.
    struct Scan {
        ProcSnapshot snapshot;
        std::vector<DWORD> roots;
    };
    std::future<Scan> scan;
    ULONGLONG lastRescanMs = GetTickCount64();
    DWORD taskIndex = 0;
    HANDLE audioTask = AvSetMmThreadCharacteristicsW(L"Audio", &taskIndex);
    if (!audioTask) SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_ABOVE_NORMAL);

    while (g_running.load()) {
        // 1. Drain all active slots
        for (auto* slot : slots) {
            slot->drainPackets();
            if (slot->invalidated) {
                HRESULT hrRe = E_FAIL;
                if (slot->isEndpointFallback) {
                    slot->openEndpointFallback(&hrRe);
                } else {
                    slot->openProcess(slot->targetPid, slot->mode, &hrRe);
                }
            }
        }

        // 2. Periodically refresh dynamic targets (new audio subprocesses / new apps in ExcludeApps)
        ULONGLONG nowMs = GetTickCount64();
        if (strategy != CaptureStrategy::ExcludePid && !scan.valid() && nowMs - lastRescanMs >= 1200) {
            lastRescanMs = nowMs;
            try {
                scan = std::async(std::launch::async, [=]() {
                    Scan result;
                    result.snapshot = takeProcessSnapshot();
                    std::vector<AudioSessionPidInfo> active;
                    if (SUCCEEDED(CoInitializeEx(nullptr, COINIT_MULTITHREADED))) {
                        queryActiveAudioSessionPids(active);
                        CoUninitialize();
                    }
                    result.roots = strategy == CaptureStrategy::IncludeHwnd
                        ? resolveIncludeRootsForHwnd(hwndVal, explicitPid, selfPid, result.snapshot, active)
                        : resolveExcludedAppsIncludeRoots(selfPid, excludedExeNames, result.snapshot, active);
                    return result;
                });
            } catch (const std::exception&) { /* Retry next scan, keep playing. */ }
        }
        if (scan.valid() && scan.wait_for(std::chrono::seconds(0)) == std::future_status::ready) {
            Scan result;
            try { result = scan.get(); } catch (const std::exception&) { /* Keep existing sources. */ }
            auto& curSnap = result.snapshot;
            auto& desiredRoots = result.roots;
            if (!curSnap.byPid.empty()) {
                // Remove dead/finished slots
                for (size_t i = 0; i < slots.size();) {
                    DWORD sp = slots[i]->targetPid;
                    bool keep = curSnap.byPid.count(sp) > 0;
                    if (!keep) {
                        slots[i]->close();
                        delete slots[i];
                        slots.erase(slots.begin() + i);
                    } else {
                        i++;
                    }
                }

                // Add newly spawned roots (never duplicate an already covered tree)
                for (DWORD rpid : desiredRoots) {
                    if (slots.size() >= (strategy == CaptureStrategy::IncludeHwnd ? 6 : 12)) break;
                    bool covered = false;
                    for (auto* s : slots) {
                        if (s->targetPid == rpid || isDescendantOf(curSnap, rpid, s->targetPid)) {
                            covered = true;
                            break;
                        }
                    }
                    if (!covered) {
                        auto* newSlot = new CaptureSlot();
                        HRESULT hrNew = E_FAIL;
                        if (newSlot->openProcess(rpid, RC_PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE, &hrNew)) {
                            slots.push_back(newSlot);
                            fprintf(stderr, "INFO added_slot pid=%lu fmt=%s\n", static_cast<unsigned long>(rpid), newSlot->fmtLabel.c_str());
                            fflush(stderr);
                        } else {
                            delete newSlot;
                        }
                    }
                }
            }
        }

        // 3. Mix 480 frames (10ms at 48kHz stereo float32) and soft-clip
        std::fill(mixBuf.begin(), mixBuf.end(), 0.0f);
        for (auto* slot : slots) {
            slot->queue.mixAdd(mixBuf.data(), kTickFrames);
        }
        for (size_t i = 0; i < mixBuf.size(); i++) {
            float v = mixBuf[i];
            if (v > 1.0f) v = 1.0f;
            else if (v < -1.0f) v = -1.0f;
            mixBuf[i] = v;
        }

        if (fwrite(mixBuf.data(), 8, kTickFrames, stdout) != kTickFrames) {
            g_running = false;
            break;
        }

        // 4. Pace to next 10ms boundary
        nextTick.QuadPart += tickCounts;
        LARGE_INTEGER nowQpc = {};
        QueryPerformanceCounter(&nowQpc);
        LONGLONG remaining = nextTick.QuadPart - nowQpc.QuadPart;
        if (remaining > 0) {
            LARGE_INTEGER due = {};
            due.QuadPart = -std::max<LONGLONG>(1, remaining * 10000000LL / freq.QuadPart);
            if (!tickTimer || !SetWaitableTimer(tickTimer, &due, 0, nullptr, nullptr, FALSE)
                || WaitForSingleObject(tickTimer, 30) == WAIT_FAILED) {
                Sleep(static_cast<DWORD>((remaining * 1000 + freq.QuadPart - 1) / freq.QuadPart));
            }
        } else if (remaining < -(tickCounts * 6)) {
            // Re-sync if thread slept unexpectedly long
            nextTick.QuadPart = nowQpc.QuadPart;
        }
    }

    if (audioTask) AvRevertMmThreadCharacteristics(audioTask);
    if (tickTimer) CloseHandle(tickTimer);
    for (auto* slot : slots) {
        slot->close();
        delete slot;
    }
    CoUninitialize();
    return 0;
}
