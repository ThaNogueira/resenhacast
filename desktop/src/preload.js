const { contextBridge, ipcRenderer, sharedTexture } = require('electron');

ipcRenderer.on('desktop:pcm-port', event => {
  window.postMessage('resenhacast:pcm-port', window.location.origin, event.ports);
});

let videoSession;
if (process.platform === 'win32' && sharedTexture?.setSharedTextureReceiver) {
  sharedTexture.setSharedTextureReceiver(async ({ importedSharedTexture: texture }, id) => {
    let frame;
    try {
      if (id !== videoSession) return;
      frame = texture.getVideoFrame();
      window.postMessage({ type: 'rc:window-frame', id, frame }, window.location.origin, [frame]);
    } catch {
      frame?.close();
      window.postMessage({ type: 'rc:window-ended', id }, window.location.origin);
    } finally { texture.release(); }
  });
}

contextBridge.exposeInMainWorld('resenhaDesktop', {
  isDesktop: true,
  windowVideo: process.platform === 'win32' && sharedTexture?.setSharedTextureReceiver ? {
    direct: true,
    start: async (sourceId, id, options) => {
      videoSession = id;
      // The invocation completes when the capture ends, including startup failure.
      void ipcRenderer.invoke('desktop:video-start', sourceId, id, options).catch(() => false).then(() => {
        if (videoSession === id) window.postMessage({ type: 'rc:window-ended', id }, window.location.origin);
      });
      return true;
    },
    stop: id => {
      if (videoSession === id) videoSession = undefined;
      ipcRenderer.send('desktop:video-stop', id);
    },
  } : undefined,
  reportScreenStats: (encoded, sent, queueMs, level, reason, codec, cpu, gpu, metrics) =>
    ipcRenderer.send('desktop:screen-stats', encoded, sent, queueMs, level, reason, codec, cpu, gpu, metrics),
  reportVoiceClock: (path, percent, reason) => ipcRenderer.send('desktop:voice-clock', path, percent, reason),
  reportVoiceTransport: (upstream,lost,concealed,jitter) => ipcRenderer.send('desktop:voice-transport',upstream,lost,concealed,jitter),
  monitorGame: callback => {
    const handler = (_event, cpu, gpu) => callback(cpu, gpu);
    ipcRenderer.on('desktop:game-load', handler);
    ipcRenderer.send('desktop:monitor-game', true);
    return () => {
      ipcRenderer.removeListener('desktop:game-load', handler);
      ipcRenderer.send('desktop:monitor-game', false);
    };
  },
  setDiscordCall: call => ipcRenderer.send('desktop:discord-call', call),
  games: {
    getState: () => ipcRenderer.invoke('desktop:games:get-state'),
    scanNow: () => ipcRenderer.invoke('desktop:games:scan'),
    setEnabled: (enabled) => ipcRenderer.invoke('desktop:games:set-enabled', Boolean(enabled)),
    addCustom: (exe, name) => ipcRenderer.invoke('desktop:games:add-custom', { exe, name }),
    removeCustom: (exe) => ipcRenderer.invoke('desktop:games:remove-custom', exe),
    toggleDisabled: (id, disabled) => ipcRenderer.invoke('desktop:games:toggle-disabled', { id, disabled: Boolean(disabled) }),
    onActivity: (cb) => {
      const handler = (_ev, activity) => cb(activity || null);
      ipcRenderer.on('desktop:game-activity', handler);
      return () => ipcRenderer.removeListener('desktop:game-activity', handler);
    },
  },
  platform: process.platform,
  deepLink: {
    consume: () => ipcRenderer.invoke('desktop:consume-deep-link'),
    onOpen: (cb) => {
      const handler = (_ev, url) => cb(String(url || ''));
      ipcRenderer.on('desktop:deep-link', handler);
      return () => ipcRenderer.removeListener('desktop:deep-link', handler);
    },
  },
  getVersion: () => ipcRenderer.invoke('desktop:version'),
  openExternal: (url) => ipcRenderer.invoke('desktop:open-external', url),
  focusWindow: () => ipcRenderer.send('window:focus'),
  clearCache: () => ipcRenderer.invoke('desktop:clear-cache'),
  setBadge: (count, dataUrl) => ipcRenderer.send('desktop:unread-badge', { count, dataUrl }),
  getScreenSources: () => ipcRenderer.invoke('desktop:get-sources'),
  selectScreenSource: (sourceId, withAudio) =>
    ipcRenderer.invoke('desktop:select-source', { sourceId, withAudio }),
  loopback: {
    start: (sourceId, opts) => {
      // Open the port from the renderer before the helper starts. Shared
      // texture delivery can stall main-to-renderer IPC during native video.
      if (opts?.directPCM && videoSession) {
        const { port1, port2 } = new MessageChannel();
        ipcRenderer.postMessage('desktop:pcm-connect', null, [port1]);
        window.postMessage('resenhacast:pcm-port', window.location.origin, [port2]);
      }
      return ipcRenderer.invoke('desktop:start-loopback', {
        sourceId,
        audioMode: opts?.audioMode,
        audioTargetSourceId: opts?.audioTargetSourceId,
        directPCM: opts?.directPCM === true,
      });
    },
    stop: () => ipcRenderer.invoke('desktop:stop-loopback'),
    onData: (cb) => {
      const handler = (_ev, chunk) => cb(chunk);
      ipcRenderer.on('desktop:loopback-pcm', handler);
      return () => ipcRenderer.removeListener('desktop:loopback-pcm', handler);
    },
  },
  windowControls: {
    minimize: () => ipcRenderer.send('window:minimize'),
    maximize: () => ipcRenderer.send('window:maximize'),
    close: () => ipcRenderer.send('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    onMaximizeChange: (cb) => {
      const handler = (_ev, val) => cb(Boolean(val));
      ipcRenderer.on('window:maximized', handler);
      return () => ipcRenderer.removeListener('window:maximized', handler);
    },
    getVisibility: () => ipcRenderer.invoke('window:get-visibility'),
    onVisibilityChange: (cb) => {
      const handler = (_ev, payload) => cb({
        occluded: Boolean(payload?.occluded),
        focused: Boolean(payload?.focused),
      });
      ipcRenderer.on('window:visibility', handler);
      return () => ipcRenderer.removeListener('window:visibility', handler);
    },
  },
  updater: {
    getState: () => ipcRenderer.invoke('updater:state'),
    checkNow: () => ipcRenderer.invoke('updater:check'),
    installNow: () => ipcRenderer.invoke('updater:install'),
    onStatus: (cb) => {
      const handler = (_ev, payload) => cb(payload);
      ipcRenderer.on('updater:status', handler);
      return () => ipcRenderer.removeListener('updater:status', handler);
    },
  },
});
