// Windows x64 Node-API module. No CPU readbacks or access to audio.
// Invoke only from the Electron main process after validating the selected
// HWND or the explicitly selected full display. Never crop a monitor to
// simulate window capture.
#define NAPI_VERSION 8
#include <Windows.Graphics.Capture.Interop.h>
#include <Windows.h>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <d3d11.h>
#include <delayimp.h>
#include <dxgi1_2.h>
#include <memory>
#include <node_api.h>
#include <thread>
#include <windows.graphics.directx.direct3d11.interop.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Graphics.Capture.h>
#include <winrt/Windows.Graphics.DirectX.Direct3D11.h>

#include <cstring>
extern "C" const PfnDliHook __pfnDliNotifyHook2 =
    [](unsigned n, PDelayLoadInfo info) -> FARPROC {
  if (n == dliNotePreLoadLibrary && !_stricmp(info->szDll, "node.exe"))
    return (FARPROC)GetModuleHandle(nullptr);
  return nullptr;
};
using namespace winrt;
using namespace winrt::Windows::Graphics::Capture;
using namespace winrt::Windows::Graphics::DirectX;
using namespace winrt::Windows::Graphics::DirectX::Direct3D11;
// Chromium can retain a texture after the JS VideoFrame closes. Only
// allReferencesReleased (or finalization) returns a slot to the producer.
struct Surface {
  com_ptr<ID3D11Texture2D> tex;
  winrt::handle shared;
  std::atomic_bool used{false};
};
struct Event {
  std::shared_ptr<Surface> slot;
  int w, h;
  int64_t ts;
  int32_t status = 0;
};
struct Session {
  napi_threadsafe_function fn{};
  winrt::handle wake{CreateEvent(nullptr, FALSE, FALSE, nullptr)};
  std::atomic_bool done{false};
  void stop() {
    done = true;
    SetEvent(wake.get());
  }
  void post(Event ev) {
    auto data = new Event(ev);
    if (napi_call_threadsafe_function(fn, data, napi_tsfn_nonblocking) !=
        napi_ok) {
      if (ev.slot)
        ev.slot->used = false;
      delete data;
    }
  }
  std::shared_ptr<Surface> slots[6];
  int64_t last = 0;
  int fps = 60;
  void prepare(ID3D11Device *dev, int w, int h) {
    for (auto &s : slots) {
      s = std::make_shared<Surface>();
      D3D11_TEXTURE2D_DESC desc{};
      desc.Width = w;
      desc.Height = h;
      desc.MipLevels = 1;
      desc.ArraySize = 1;
      desc.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
      desc.SampleDesc.Count = 1;
      desc.BindFlags = D3D11_BIND_SHADER_RESOURCE | D3D11_BIND_RENDER_TARGET;
      desc.MiscFlags =
          D3D11_RESOURCE_MISC_SHARED_NTHANDLE | D3D11_RESOURCE_MISC_SHARED;
      check_hresult(dev->CreateTexture2D(&desc, nullptr, s->tex.put()));
      check_hresult(s->tex.as<IDXGIResource1>()->CreateSharedHandle(
          nullptr, DXGI_SHARED_RESOURCE_READ | DXGI_SHARED_RESOURCE_WRITE,
          nullptr, s->shared.put()));
    }
  }
  void copy(ID3D11DeviceContext *ctx, ID3D11Texture2D *src, int w, int h, int64_t now) {
    const auto interval = 1000000 / fps;
    if (now - last < interval - 8500) return;
    D3D11_TEXTURE2D_DESC desc{};
    src->GetDesc(&desc);
    if (desc.Width != w || desc.Height != h || desc.Format != DXGI_FORMAT_B8G8R8A8_UNORM)
      throw hresult_invalid_argument();
    for (auto &s : slots) {
      if (s->used.exchange(true)) continue;
      ctx->CopyResource(s->tex.get(), src);
      ctx->Flush();
      last = std::clamp<int64_t>(last + interval, now - 6500, now + 6500);
      post({s, w, h, now});
      break;
    }
  }

  // Only full-screen shares can use Desktop Duplication. The main process
  // resolves the exact physical rectangle from Electron's selected display.
  void display(RECT bounds) {
    const int w = bounds.right - bounds.left, h = bounds.bottom - bounds.top;
    com_ptr<IDXGIFactory1> factory;
    check_hresult(CreateDXGIFactory1(__uuidof(IDXGIFactory1), factory.put_void()));
    com_ptr<IDXGIAdapter1> selected;
    com_ptr<IDXGIOutput1> output;
    for (UINT a = 0;; ++a) {
      com_ptr<IDXGIAdapter1> adapter;
      auto hr = factory->EnumAdapters1(a, adapter.put());
      if (hr == DXGI_ERROR_NOT_FOUND) break;
      check_hresult(hr);
      for (UINT i = 0;; ++i) {
        com_ptr<IDXGIOutput> candidate;
        hr = adapter->EnumOutputs(i, candidate.put());
        if (hr == DXGI_ERROR_NOT_FOUND) break;
        check_hresult(hr);
        DXGI_OUTPUT_DESC desc{};
        check_hresult(candidate->GetDesc(&desc));
        if (!desc.AttachedToDesktop || !EqualRect(&desc.DesktopCoordinates, &bounds)) continue;
        if (output || desc.Rotation != DXGI_MODE_ROTATION_IDENTITY) throw hresult_invalid_argument();
        selected = adapter;
        output = candidate.as<IDXGIOutput1>();
      }
    }
    if (!output || !factory->IsCurrent()) throw hresult_invalid_argument();
    com_ptr<ID3D11Device> dev;
    com_ptr<ID3D11DeviceContext> ctx;
    check_hresult(D3D11CreateDevice(selected.get(), D3D_DRIVER_TYPE_UNKNOWN, nullptr,
        D3D11_CREATE_DEVICE_BGRA_SUPPORT, nullptr, 0, D3D11_SDK_VERSION, dev.put(), nullptr, ctx.put()));
    com_ptr<IDXGIOutputDuplication> dup;
    check_hresult(output->DuplicateOutput(dev.get(), dup.put()));
    prepare(dev.get(), w, h);
    LARGE_INTEGER frequency{};
    QueryPerformanceFrequency(&frequency);
    while (!done) {
      DXGI_OUTDUPL_FRAME_INFO info{};
      com_ptr<IDXGIResource> image;
      auto hr = dup->AcquireNextFrame(24, &info, image.put());
      if (hr == DXGI_ERROR_WAIT_TIMEOUT) continue;
      check_hresult(hr);
      struct Release {
        IDXGIOutputDuplication *dup;
        ~Release() { dup->ReleaseFrame(); }
      } frame{dup.get()};
      if (done || !factory->IsCurrent()) break;
      // The hardware cursor can move without the desktop changing. Skip
      // these updates instead of copying the whole monitor per mouse event.
      if (!info.LastPresentTime.QuadPart && last) continue;
      LARGE_INTEGER stamp = info.LastPresentTime;
      if (!stamp.QuadPart) QueryPerformanceCounter(&stamp);
      const auto now = static_cast<int64_t>(stamp.QuadPart * (1e6 / frequency.QuadPart));
      copy(ctx.get(), image.as<ID3D11Texture2D>().get(), w, h, now);
      // Hold the acquired frame until just before the next request, so
      // DXGI coalesces intervening changes without spinning on mouse events.
      WaitForSingleObject(wake.get(), fps == 60 ? 11 : 26);
    }
  }
  void run(HWND hwnd, int targetWidth, int targetHeight) {
    init_apartment(apartment_type::multi_threaded);
    struct Apartment {
      ~Apartment() { uninit_apartment(); }
    } apartment;
    if (!IsWindow(hwnd) || !GraphicsCaptureSession::IsSupported())
      throw hresult_invalid_argument();
    auto api = get_activation_factory<GraphicsCaptureItem,
                                      IGraphicsCaptureItemInterop>();
    GraphicsCaptureItem item{nullptr};
    check_hresult(api->CreateForWindow(hwnd, guid_of<GraphicsCaptureItem>(),
                                       put_abi(item)));
    auto size = item.Size();
    int w = size.Width, h = size.Height;
    // Other sizes take the standard path, including its built-in scaler.
    if (w != targetWidth || h != targetHeight)
      throw hresult_invalid_argument();
    com_ptr<ID3D11Device> dev;
    com_ptr<ID3D11DeviceContext> ctx;
    check_hresult(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr,
                                    D3D11_CREATE_DEVICE_BGRA_SUPPORT, nullptr,
                                    0, D3D11_SDK_VERSION, dev.put(), nullptr,
                                    ctx.put()));
    com_ptr<IInspectable> inspect;
    check_hresult(CreateDirect3D11DeviceFromDXGIDevice(
        dev.as<IDXGIDevice>().get(), inspect.put()));
    auto rt = inspect.as<IDirect3DDevice>();
    auto pool = Direct3D11CaptureFramePool::CreateFreeThreaded(
        rt, DirectXPixelFormat::B8G8R8A8UIntNormalized, 2, size);
    auto cap = pool.CreateCaptureSession(item);
    auto signal = std::make_shared<winrt::handle>(
        CreateEvent(nullptr, FALSE, FALSE, nullptr));
    auto closed = std::make_shared<std::atomic_bool>(false);
    auto end = item.Closed(auto_revoke, [signal, closed](auto &&, auto &&) {
      *closed = true;
      SetEvent(signal->get());
    });
    auto arrival = pool.FrameArrived(
        auto_revoke, [signal](auto &&, auto &&) { SetEvent(signal->get()); });
    prepare(dev.get(), w, h);
    HANDLE waits[] = {wake.get(), signal->get()};
    // WGC's default minimum interval can skip an update on a 60 Hz display.
    // Keep the OS capture indicator enabled. The loop below limits GPU copies.
    if (auto rate = cap.try_as<IGraphicsCaptureSession5>())
      rate.MinUpdateInterval(std::chrono::milliseconds(fps == 60 ? 10 : 24));
    cap.StartCapture();
    while (!done) {
      const auto status = WaitForMultipleObjects(2, waits, FALSE, 500);
      if (status == WAIT_OBJECT_0 || status == WAIT_FAILED || *closed ||
          !IsWindow(hwnd))
        break;
      if (status != WAIT_OBJECT_0 + 1)
        continue;
      auto frame = pool.TryGetNextFrame();
      if (!frame)
        continue;
      if (auto latest = pool.TryGetNextFrame()) frame = std::move(latest);
      auto now = frame.SystemRelativeTime().count() / 10;
      if (frame.ContentSize().Width != w || frame.ContentSize().Height != h)
        break;
      // WGC timestamps on mixed 144/60 Hz desktops can be 13.9 and 20.8 ms
      // apart even for steady 60 Hz content. Use a phase accumulator, with
      // less than one frame of tolerance and no catch-up after an idle gap.
      com_ptr<ID3D11Texture2D> src;
      check_hresult(frame.Surface().as<::Windows::Graphics::DirectX::Direct3D11::
          IDirect3DDxgiInterfaceAccess>()->GetInterface(IID_PPV_ARGS(src.put())));
      copy(ctx.get(), src.get(), w, h, now);
    }
    arrival.revoke();
    end.revoke();
    cap.Close();
    pool.Close();
  }
};
static std::shared_ptr<Session> current;
static std::thread worker;
static void finish(void *) {
  if (current)
    current->stop();
  if (worker.joinable())
    worker.join();
  current.reset();
}
static void release(napi_env, void *data, void *) {
  auto s = (std::shared_ptr<Surface> *)data;
  if (*s)
    (*s)->used = false;
  delete s;
}
static void deliver(napi_env env, napi_value cb, void *, void *raw) {
  std::unique_ptr<Event> e((Event *)raw);
  if (!env || !cb)
    return;
  napi_value undef, args[5];
  napi_get_undefined(env, &undef);
  if (!e->slot) {
    napi_create_int32(env, e->status, &args[1]);
    args[0] = undef;
    napi_call_function(env, undef, cb, 2, args, nullptr);
    return;
  }
  auto handle = e->slot->shared.get();
  napi_create_buffer_copy(env, sizeof(handle), &handle, nullptr, &args[0]);
  napi_create_int32(env, e->w, &args[1]);
  napi_create_int32(env, e->h, &args[2]);
  napi_create_int64(env, e->ts, &args[3]);
  napi_create_external(env, new std::shared_ptr<Surface>(e->slot), release,
                       nullptr, &args[4]);
  napi_call_function(env, undef, cb, 5, args, nullptr);
}
static napi_value start(napi_env env, napi_callback_info info) {
  finish(nullptr);
  napi_value args[7], label;
  size_t n = 7;
  int32_t fps = 60, w = 1920, h = 1080, x = 0, y = 0;
  uint32_t id = 0;
  if (napi_get_cb_info(env, info, &n, args, nullptr, nullptr) != napi_ok || n < 2 ||
      napi_get_value_uint32(env, args[0], &id) != napi_ok ||
      (id ? (n != 2 && n != 5) : n != 7) ||
      (n >= 5 && (napi_get_value_int32(env, args[2], &fps) != napi_ok ||
                  napi_get_value_int32(env, args[3], &w) != napi_ok ||
                  napi_get_value_int32(env, args[4], &h) != napi_ok)) ||
      (!id && (napi_get_value_int32(env, args[5], &x) != napi_ok ||
               napi_get_value_int32(env, args[6], &y) != napi_ok)) ||
      (fps != 30 && fps != 60) || !((w == 1920 && h == 1080) || (w == 1280 && h == 720)) ||
      x < -100000 || x > 100000 || y < -100000 || y > 100000) {
    napi_throw_type_error(env, nullptr, "Invalid window");
    return nullptr;
  }
  napi_create_string_utf8(env, "ResenhaVideo", NAPI_AUTO_LENGTH, &label);
  try {
    auto s = current = std::make_shared<Session>();
    // Six outstanding surfaces plus a guaranteed final notification.
    if (!s->wake || napi_create_threadsafe_function(
                        env, args[1], nullptr, label, 7, 1, nullptr, nullptr,
                        nullptr, deliver, &s->fn) != napi_ok) {
      napi_throw_error(env, nullptr, "Cannot create capture queue");
      return nullptr;
    }
    s->fps = fps;
    worker = std::thread([s, id, w, h, x, y] {
      Event end{};
      try {
        if (id) s->run((HWND)(uintptr_t)id, w, h);
        else s->display({x, y, x + w, y + h});
      } catch (const winrt::hresult_error &error) {
        end.status = error.code().value;
      } catch (...) {
        end.status = E_FAIL;
      }
      s->post(end);
      napi_release_threadsafe_function(s->fn, napi_tsfn_release);
    });
  } catch (...) {
    if (current && current->fn)
      napi_release_threadsafe_function(current->fn, napi_tsfn_abort);
    current.reset();
    napi_throw_error(env, nullptr, "Cannot start capture");
  }
  return nullptr;
}
static napi_value stop(napi_env env, napi_callback_info info) {
  finish(nullptr);
  return nullptr;
}
static napi_value freeSlot(napi_env env, napi_callback_info info) {
  napi_value arg;
  size_t n = 1;
  void *p = nullptr;
  napi_get_cb_info(env, info, &n, &arg, nullptr, nullptr);
  if (napi_get_value_external(env, arg, &p) == napi_ok && p) {
    auto &s = *(std::shared_ptr<Surface> *)p;
    if (s) {
      s->used = false;
      s.reset();
    }
  }
  return nullptr;
}
NAPI_MODULE_INIT() {
  napi_add_env_cleanup_hook(env, finish, nullptr);
  napi_property_descriptor props[] = {
      {"start", 0, start}, {"stop", 0, stop}, {"free", 0, freeSlot}};
  napi_define_properties(env, exports, 3, props);
  return exports;
}
