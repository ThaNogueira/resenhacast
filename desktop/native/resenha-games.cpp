// Windows x64 Node-API module for zero-overhead game process detection and crisp 32-bit icon extraction.
// Uses strictly PROCESS_QUERY_LIMITED_INFORMATION (anti-cheat friendly, no VM read, no hooks, no GPU/WDDM calls).
#define NAPI_VERSION 8
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif

#include <Windows.h>
#include <ShlObj.h>
#include <TlHelp32.h>
#include <delayimp.h>
#include <node_api.h>

#include <cwctype>
#include <cstring>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

extern "C" const PfnDliHook __pfnDliNotifyHook2 =
    [](unsigned n, PDelayLoadInfo info) -> FARPROC {
  if (n == dliNotePreLoadLibrary && !_stricmp(info->szDll, "node.exe"))
    return (FARPROC)GetModuleHandle(nullptr);
  return nullptr;
};

namespace {

std::string wideToUtf8(const wchar_t* w, int len = -1) {
  if (!w || !*w) return {};
  int srcLen = len < 0 ? static_cast<int>(wcslen(w)) : len;
  if (srcLen <= 0) return {};
  int needed = WideCharToMultiByte(CP_UTF8, 0, w, srcLen, nullptr, 0, nullptr, nullptr);
  if (needed <= 0) return {};
  std::string out(static_cast<size_t>(needed), '\0');
  WideCharToMultiByte(CP_UTF8, 0, w, srcLen, out.data(), needed, nullptr, nullptr);
  return out;
}

std::wstring utf8ToWide(const std::string& s) {
  if (s.empty()) return {};
  int needed = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
  if (needed <= 0) return {};
  std::wstring out(static_cast<size_t>(needed), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), out.data(), needed);
  return out;
}

std::wstring toLowerW(const wchar_t* s) {
  if (!s) return {};
  std::wstring out(s);
  for (auto& ch : out) ch = static_cast<wchar_t>(towlower(ch));
  return out;
}

const std::unordered_set<std::wstring>& ignoredSystemExes() {
  static const std::unordered_set<std::wstring> kIgnored = {
      L"svchost.exe", L"conhost.exe", L"dllhost.exe", L"rundll32.exe",
      L"runtimebroker.exe", L"backgroundtaskhost.exe", L"sihost.exe",
      L"taskhostw.exe", L"dwm.exe", L"csrss.exe", L"lsass.exe",
      L"services.exe", L"wininit.exe", L"winlogon.exe", L"smss.exe",
      L"fontdrvhost.exe", L"wudfhost.exe", L"searchhost.exe",
      L"searchindexer.exe", L"startmenuexperiencehost.exe",
      L"shellexperiencehost.exe", L"textinputhost.exe", L"ctfmon.exe",
      L"spoolsv.exe", L"audiodg.exe", L"dashost.exe", L"wmiprvse.exe",
      L"securityhealthservice.exe", L"msmpeng.exe", L"nissrv.exe",
      L"explorer.exe", L"applicationframehost.exe", L"systemsettings.exe",
      L"smartscreen.exe", L"widgetservice.exe", L"widgets.exe",
  };
  return kIgnored;
}

struct WinInfo {
  std::wstring title;
  bool foreground = false;
};

struct EnumCtx {
  HWND fg = nullptr;
  std::unordered_map<DWORD, WinInfo> byPid;
};

BOOL CALLBACK enumWindowsProc(HWND hwnd, LPARAM lParam) {
  auto* ctx = reinterpret_cast<EnumCtx*>(lParam);
  if (!IsWindowVisible(hwnd)) return TRUE;
  LONG_PTR exStyle = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
  if ((exStyle & WS_EX_TOOLWINDOW) && hwnd != ctx->fg) return TRUE;

  DWORD pid = 0;
  GetWindowThreadProcessId(hwnd, &pid);
  if (!pid) return TRUE;

  wchar_t buf[192] = {};
  int n = GetWindowTextW(hwnd, buf, 190);
  bool isFg = (hwnd == ctx->fg);
  if (n <= 0 && !isFg) return TRUE;

  std::wstring title(buf, n > 0 ? n : 0);
  if (title == L"Program Manager" || title == L"Default IME" || title == L"MSCTFIME UI") {
    return TRUE;
  }

  auto it = ctx->byPid.find(pid);
  if (it == ctx->byPid.end()) {
    ctx->byPid.emplace(pid, WinInfo{std::move(title), isFg});
  } else {
    if (isFg) {
      it->second.foreground = true;
      if (!title.empty()) it->second.title = std::move(title);
    } else if (it->second.title.empty() && !title.empty()) {
      it->second.title = std::move(title);
    }
  }
  return TRUE;
}

bool isCoreWindowsSystemPath(const std::wstring& lowerPath, const std::wstring& lowerExe) {
  if (lowerExe == L"javaw.exe" || lowerExe == L"java.exe") return false;
  if (lowerPath.size() >= 11 && lowerPath.compare(1, 10, L":\\windows\\") == 0) {
    return true;
  }
  return false;
}

napi_value snapshot(napi_env env, napi_callback_info) {
  napi_value result;
  napi_create_array(env, &result);

  EnumCtx winCtx;
  winCtx.fg = GetForegroundWindow();
  DWORD fgPid = 0;
  if (winCtx.fg) GetWindowThreadProcessId(winCtx.fg, &fgPid);
  EnumWindows(enumWindowsProc, reinterpret_cast<LPARAM>(&winCtx));

  HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  if (snap == INVALID_HANDLE_VALUE) return result;

  const DWORD selfPid = GetCurrentProcessId();
  const auto& skipSet = ignoredSystemExes();
  PROCESSENTRY32W pe{};
  pe.dwSize = sizeof(pe);

  uint32_t outIdx = 0;
  if (Process32FirstW(snap, &pe)) {
    do {
      const DWORD pid = pe.th32ProcessID;
      if (pid <= 4 || pid == selfPid) continue;

      std::wstring lowerExe = toLowerW(pe.szExeFile);
      if (lowerExe.empty() || skipSet.find(lowerExe) != skipSet.end()) continue;

      std::wstring fullPath;
      HANDLE hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
      if (hProc) {
        wchar_t pathBuf[1024] = {};
        DWORD pathLen = 1023;
        if (QueryFullProcessImageNameW(hProc, 0, pathBuf, &pathLen) && pathLen > 0) {
          fullPath.assign(pathBuf, pathLen);
        }
        CloseHandle(hProc);
      }

      std::wstring lowerPath = toLowerW(fullPath.c_str());
      if (!lowerPath.empty() && isCoreWindowsSystemPath(lowerPath, lowerExe)) {
        continue;
      }

      auto winIt = winCtx.byPid.find(pid);
      const bool hasWin = (winIt != winCtx.byPid.end());
      const bool isFg = (pid == fgPid) || (hasWin && winIt->second.foreground);

      if (fullPath.empty() && !hasWin) continue;

      napi_value item, vPid, vExe, vPath, vTitle, vFg, vWindowed;
      napi_create_object(env, &item);
      napi_create_uint32(env, pid, &vPid);

      std::string exeUtf8 = wideToUtf8(lowerExe.c_str(), static_cast<int>(lowerExe.size()));
      std::string pathUtf8 = wideToUtf8(fullPath.c_str(), static_cast<int>(fullPath.size()));
      std::string titleUtf8 = hasWin
          ? wideToUtf8(winIt->second.title.c_str(), static_cast<int>(winIt->second.title.size()))
          : std::string();

      napi_create_string_utf8(env, exeUtf8.c_str(), exeUtf8.size(), &vExe);
      napi_create_string_utf8(env, pathUtf8.c_str(), pathUtf8.size(), &vPath);
      napi_create_string_utf8(env, titleUtf8.c_str(), titleUtf8.size(), &vTitle);
      napi_get_boolean(env, isFg, &vFg);
      napi_get_boolean(env, hasWin, &vWindowed);

      napi_set_named_property(env, item, "pid", vPid);
      napi_set_named_property(env, item, "exe", vExe);
      napi_set_named_property(env, item, "path", vPath);
      napi_set_named_property(env, item, "title", vTitle);
      napi_set_named_property(env, item, "foreground", vFg);
      napi_set_named_property(env, item, "windowed", vWindowed);

      napi_set_element(env, result, outIdx++, item);
    } while (Process32NextW(snap, &pe));
  }

  CloseHandle(snap);
  return result;
}

napi_value extractIcon(napi_env env, napi_callback_info info) {
  napi_value args[2];
  size_t argc = 2;
  napi_value nullVal;
  napi_get_null(env, &nullVal);

  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc < 1) {
    return nullVal;
  }

  size_t strLen = 0;
  if (napi_get_value_string_utf8(env, args[0], nullptr, 0, &strLen) != napi_ok || strLen == 0 || strLen > 2048) {
    return nullVal;
  }
  std::string pathUtf8(strLen, '\0');
  napi_get_value_string_utf8(env, args[0], pathUtf8.data(), strLen + 1, &strLen);

  int32_t targetSize = 96;
  if (argc >= 2) {
    int32_t reqSize = 96;
    if (napi_get_value_int32(env, args[1], &reqSize) == napi_ok && reqSize >= 32 && reqSize <= 256) {
      targetSize = reqSize;
    }
  }

  std::wstring wPath = utf8ToWide(pathUtf8);
  if (wPath.empty()) return nullVal;

  HICON hIcon = nullptr;
  HRESULT hr = SHDefExtractIconW(wPath.c_str(), 0, 0, &hIcon, nullptr, static_cast<UINT>(targetSize));
  if (FAILED(hr) || !hIcon) {
    return nullVal;
  }

  ICONINFO ii{};
  if (!GetIconInfo(hIcon, &ii)) {
    DestroyIcon(hIcon);
    return nullVal;
  }

  int w = targetSize;
  int h = targetSize;
  BITMAP bm{};
  if (ii.hbmColor && GetObjectW(ii.hbmColor, sizeof(bm), &bm) && bm.bmWidth > 0 && bm.bmHeight > 0) {
    w = bm.bmWidth;
    h = bm.bmHeight;
  }

  std::vector<uint8_t> pixels(static_cast<size_t>(w) * static_cast<size_t>(h) * 4, 0);
  bool extracted = false;

  HDC screenDC = GetDC(nullptr);
  if (screenDC) {
    BITMAPINFO bmi{};
    bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    bmi.bmiHeader.biWidth = w;
    bmi.bmiHeader.biHeight = -h; // top-down
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB;

    if (ii.hbmColor && bm.bmBitsPixel == 32) {
      if (GetDIBits(screenDC, ii.hbmColor, 0, static_cast<UINT>(h), pixels.data(), &bmi, DIB_RGB_COLORS) == h) {
        bool anyAlpha = false;
        for (size_t i = 3; i < pixels.size(); i += 4) {
          if (pixels[i] != 0) { anyAlpha = true; break; }
        }
        if (anyAlpha) {
          extracted = true;
        } else if (ii.hbmMask) {
          std::vector<uint8_t> mask(static_cast<size_t>(w) * static_cast<size_t>(h) * 4, 0);
          if (GetDIBits(screenDC, ii.hbmMask, 0, static_cast<UINT>(h), mask.data(), &bmi, DIB_RGB_COLORS) == h) {
            for (size_t i = 0; i < pixels.size(); i += 4) {
              pixels[i + 3] = (mask[i] == 0) ? 255 : 0;
            }
            extracted = true;
          }
        }
      }
    }

    if (!extracted) {
      void* dibBits = nullptr;
      HDC memDC = CreateCompatibleDC(screenDC);
      HBITMAP hDib = CreateDIBSection(screenDC, &bmi, DIB_RGB_COLORS, &dibBits, nullptr, 0);
      if (memDC && hDib && dibBits) {
        HGDIOBJ old = SelectObject(memDC, hDib);
        std::memset(dibBits, 0, pixels.size());
        if (DrawIconEx(memDC, 0, 0, hIcon, w, h, 0, nullptr, DI_NORMAL)) {
          std::memcpy(pixels.data(), dibBits, pixels.size());
          bool anyAlpha = false;
          for (size_t i = 3; i < pixels.size(); i += 4) {
            if (pixels[i] != 0) { anyAlpha = true; break; }
          }
          if (!anyAlpha) {
            for (size_t i = 0; i < pixels.size(); i += 4) {
              if (pixels[i] || pixels[i + 1] || pixels[i + 2]) pixels[i + 3] = 255;
            }
          }
          extracted = true;
        }
        SelectObject(memDC, old);
      }
      if (hDib) DeleteObject(hDib);
      if (memDC) DeleteDC(memDC);
    }

    ReleaseDC(nullptr, screenDC);
  }

  if (ii.hbmColor) DeleteObject(ii.hbmColor);
  if (ii.hbmMask) DeleteObject(ii.hbmMask);
  DestroyIcon(hIcon);

  if (!extracted) return nullVal;

  napi_value out, vW, vH, vBuf;
  napi_create_object(env, &out);
  napi_create_int32(env, w, &vW);
  napi_create_int32(env, h, &vH);
  napi_create_buffer_copy(env, pixels.size(), pixels.data(), nullptr, &vBuf);
  napi_set_named_property(env, out, "width", vW);
  napi_set_named_property(env, out, "height", vH);
  napi_set_named_property(env, out, "bgra", vBuf);
  return out;
}

} // namespace

NAPI_MODULE_INIT() {
  napi_property_descriptor props[] = {
      {"snapshot", nullptr, snapshot, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"extractIcon", nullptr, extractIcon, nullptr, nullptr, nullptr, napi_default, nullptr},
  };
  napi_define_properties(env, exports, 2, props);
  return exports;
}
