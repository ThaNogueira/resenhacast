// Only the main process holds native handles. The renderer receives VideoFrames.
const path = require('node:path');
const { app, sharedTexture } = require('electron');

module.exports = function windowCapture(isTrusted, log) {
  let native;
  let active;

  function stop(session = active, notify = false) {
    if (!session || session !== active) return;
    active = undefined;
    session.done(false);
    if (notify) log('INFO', 'Captura nativa encerrada pela fonte.');
    native.stop();
  }

  function start(frame, id, hwnd, options = { fps: 60, width: 1920, height: 1080 }) {
    if (active || !sharedTexture?.importSharedTexture || !isTrusted(frame)) return false;
    const { fps, width, height, display } = options;
    if ((!hwnd) !== Boolean(display)) return false;
    const session = { frame, id, failures: 0, display, sending: false };
    // IPC stays open until stop, so the renderer cannot miss the end event.
    const lifetime = new Promise(done => { session.done = done; });
    try {
      native ??= require(path.join(app.isPackaged ? process.resourcesPath : __dirname, 'resenha-window.node'));
      active = session;
      native.start(hwnd, (ntHandle, width, height, timestamp, slot) => {
        if (!ntHandle) {
          if (active === session && Number.isInteger(width) && width)
            log('WARN', (display ? 'DXGI' : 'WGC') + ' HRESULT=0x' + (width >>> 0).toString(16));
          return stop(session, true);
        }
        if (active !== session || !isTrusted(frame)) {
          native.free(slot);
          return stop(session);
        }
        // A busy renderer should never accumulate a queue of old GPU frames.
        if (session.sending) { native.free(slot); return; }
        let texture;
        const failed = () => {
          if (++session.failures >= 3) stop(session, true);
        };
        try {
          texture = sharedTexture.importSharedTexture({
            textureInfo: { handle: { ntHandle }, pixelFormat: 'bgra', codedSize: { width, height }, timestamp },
            allReferencesReleased: () => native.free(slot),
          });
          session.sending = true;
          sharedTexture.sendSharedTexture({ frame, importedSharedTexture: texture }, id)
            .then(() => {
              session.failures = 0;
              if (!session.ready) {
                session.ready = true;
                log('INFO', 'Captura ' + (display ? 'DXGI' : 'WGC') + ' ' + width + 'x' + height + ' @ ' + fps);
              }
            }, failed)
            .finally(() => { session.sending = false; texture.release(); });
        } catch {
          session.sending = false;
          if (texture) texture.release();
          else native.free(slot);
          failed();
        }
      }, fps, width, height, ...(display ? [display.x, display.y] : []));
      return lifetime;
    } catch {
      active = undefined;
      log('WARN', display ? 'DXGI indisponível.' : 'Captura de janela indisponível. Usando captura padrão.');
      return false;
    }
  }

  return {
    start,
    displayChanged() {
      if (active?.display) stop(active, true);
    },
    reset: () => stop(),
    cancel(frame, id) {
      if (active?.frame === frame && active?.id === id) stop();
    },
  };
};

// Resolve in the main process only. A renderer supplies neither a monitor
// index nor a crop rectangle. Fail closed on mirroring or ambiguous mapping.
module.exports.displayFor = (screen, source) => {
  if (!source?.id?.startsWith('screen:') || !source.display_id || typeof screen?.dipToScreenRect !== 'function') return;
  const displays = screen.getAllDisplays();
  const found = displays.filter(d => String(d.id) === source.display_id);
  if (found.length !== 1 || found[0].rotation !== 0) return;
  const d = found[0];
  let rect;
  try { rect = screen.dipToScreenRect(null, d.bounds); }
  catch { return; }
  if (!rect) return;
  const { x, y, width, height } = rect;
  if (![x, y, width, height].every(Number.isSafeInteger) ||
      !((width === 1920 && height === 1080) || (width === 1280 && height === 720))) return;
  if (displays.some(a => a !== d && a.bounds.x === d.bounds.x && a.bounds.y === d.bounds.y)) return;
  return { x, y, width, height, id: d.id };
};
