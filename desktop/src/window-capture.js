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

  function start(frame, id, hwnd) {
    if (active || !sharedTexture?.importSharedTexture || !isTrusted(frame)) return false;
    const session = { frame, id, failures: 0 };
    // IPC stays open until stop, so the renderer cannot miss the end event.
    const lifetime = new Promise(done => { session.done = done; });
    try {
      native ??= require(path.join(app.isPackaged ? process.resourcesPath : __dirname, 'resenha-window.node'));
      active = session;
      native.start(hwnd, (ntHandle, width, height, timestamp, slot) => {
        if (!ntHandle) return stop(session, true);
        if (active !== session || !isTrusted(frame)) {
          native.free(slot);
          return stop(session);
        }
        let texture;
        const failed = () => {
          if (++session.failures >= 3) stop(session, true);
        };
        try {
          texture = sharedTexture.importSharedTexture({
            textureInfo: { handle: { ntHandle }, pixelFormat: 'bgra', codedSize: { width, height }, timestamp },
            allReferencesReleased: () => native.free(slot),
          });
          sharedTexture.sendSharedTexture({ frame, importedSharedTexture: texture }, id)
            .then(() => { session.failures = 0; }, failed)
            .finally(() => texture.release());
        } catch {
          if (texture) texture.release();
          else native.free(slot);
          failed();
        }
      });
      return lifetime;
    } catch {
      active = undefined;
      log('WARN', 'Captura nativa indisponível. Usando captura padrão.');
      return false;
    }
  }

  return {
    start,
    reset: () => stop(),
    cancel(frame, id) {
      if (active?.frame === frame && active?.id === id) stop();
    },
  };
};
