const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const {
  app,
  BrowserWindow,
  Menu,
  MessageChannelMain,
  Tray,
  desktopCapturer,
  ipcMain,
  nativeImage,
  session,
  shell,
  webFrameMain,
} = require('electron');
const { autoUpdater } = require('electron-updater');
let ElectronBlocker = null;
try {
  ({ ElectronBlocker } = require('@ghostery/adblocker-electron'));
} catch {}

const APP_URL = process.env.RESENHACAST_URL || 'https://app.resenhacast.online';
const presence = require('./discord-presence').createPresence();
const presenceDisabled = path.join(app.getPath('userData'), 'discord-presence-disabled');
const { createGameDetector } = require('./game-detector');
const ICON_PATH = path.join(__dirname, 'app-icon.png');
const TRAY_ICON_PATH = path.join(__dirname, 'tray-icon.png');

app.setAppUserModelId('online.resenhacast.desktop');
app.commandLine.appendSwitch('enable-gpu-rasterization');
// Keep frames GPU-backed between D3D11 and the hardware encoder.
if (process.platform === 'win32') app.commandLine.appendSwitch('enable-video-capture-use-gpu-memory-buffer');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

const isUpdatedRelaunch = process.argv.includes('--updated');
if (!isUpdatedRelaunch && !app.requestSingleInstanceLock()) {
  app.exit(0);
  process.exit(0);
}

let splashWindow = null;
let mainWindow = null;
let tray = null;
let isQuitting = false;
let installingUpdate = false;
let pendingScreenSelection = { sourceId: '', withAudio: false };
let audioCaptureProc = null;
let pendingDeepLink = '';

function extractDeepLink(argv) {
  if (!Array.isArray(argv)) return '';
  for (const arg of argv) {
    if (typeof arg === 'string' && /^resenhacast:\/\//i.test(arg.trim())) {
      return arg.trim();
    }
  }
  return '';
}

function deliverDeepLink(rawUrl) {
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!/^resenhacast:\/\//i.test(url)) return;
  pendingDeepLink = url;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    if (!mainWindow.webContents.isLoadingMainFrame()) {
      mainWindow.webContents.send('desktop:deep-link', url);
    }
  }
}

pendingDeepLink = extractDeepLink(process.argv);
const gameLoad = require('./game-load')(
  path.join(app.isPackaged ? process.resourcesPath : __dirname, 'resenha-game-load.exe'),
  (cpu, gpu) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('desktop:game-load', cpu, gpu);
  },
);
const gameDetector = createGameDetector({
  app,
  nativeImage,
  userDataDir: app.getPath('userData'),
  log: appendUpdaterLog,
  onChange: (activity) => {
    if (mainWindow && !mainWindow.isDestroyed() && trustedCaptureFrame(mainWindow.webContents.mainFrame)) {
      mainWindow.webContents.send('desktop:game-activity', activity);
    }
  },
});

function trustedCaptureFrame(frame) {
  return Boolean(frame && mainWindow && !mainWindow.isDestroyed() &&
    frame === mainWindow.webContents.mainFrame && frame.url.startsWith(new URL(APP_URL).origin + '/'));
}
const windowVideo = require('./window-capture')(trustedCaptureFrame, appendUpdaterLog);
const { displayFor } = require('./window-capture');
const pickerDisplays = new Map();

function resetStream() {
  pickerDisplays.clear();
  windowVideo.reset();
  pendingScreenSelection = { sourceId: '', withAudio: false };
  gameLoad.stop();
  stopAudioCaptureProc();
}

function appendUpdaterLog(level, message) {
  try {
    const logPath = path.join(app.getPath('userData'), 'updater.log');
    try {
      const st = fs.statSync(logPath);
      if (st.size > 262144) fs.truncateSync(logPath, 0);
    } catch {}
    const line = `[${new Date().toISOString()}] [${level}] ${String(message || '')}\n`;
    fs.appendFileSync(logPath, line);
  } catch {}
}

function stopAudioCaptureProc() {
  if (audioCaptureProc) {
    try { audioCaptureProc.kill(); } catch {}
    audioCaptureProc = null;
  }
}
let updaterState = { state: 'idle', version: app.getVersion(), availableVersion: '', percent: 0 };

function sendUpdaterState(patch) {
  updaterState = { ...updaterState, ...patch };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:status', updaterState);
  }
}

function sendSplashState(data) {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.webContents.send('splash:state', { version: app.getVersion(), ...data });
  }
}

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 340,
    height: 390,
    frame: false,
    transparent: true,
    resizable: false,
    center: true,
    show: true,
    icon: ICON_PATH,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });
  splashWindow.loadFile(path.join(__dirname, 'splash.html'));
}

function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    return;
  }

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 920,
    minHeight: 580,
    frame: false,
    show: false,
    backgroundColor: '#121215',
    icon: ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  const sendWindowVisibility = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const occluded = mainWindow.isMinimized() || !mainWindow.isVisible();
    const focused = !occluded && mainWindow.isFocused();
    mainWindow.webContents.send('window:visibility', { occluded, focused });
  };

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximized', true));
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximized', false));
  mainWindow.on('minimize', sendWindowVisibility);
  mainWindow.on('restore', sendWindowVisibility);
  mainWindow.on('hide', sendWindowVisibility);
  mainWindow.on('show', sendWindowVisibility);
  mainWindow.on('focus', sendWindowVisibility);
  mainWindow.on('blur', sendWindowVisibility);

  mainWindow.on('close', (e) => {
    if (!isQuitting && tray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-finish-load', () => {
    sendUpdaterState({});
    sendWindowVisibility();
  });

  mainWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
    mainWindow.show();
    mainWindow.focus();
    sendUpdaterState({});
  });

  mainWindow.webContents.on('did-frame-finish-load', (_event, isMainFrame, frameProcessId, frameRoutingId) => {
    if (isMainFrame) return;
    try {
      const frame = webFrameMain.fromId(frameProcessId, frameRoutingId);
      if (!frame || frame.isDestroyed()) return;
      if (!/^https:\/\/(?:www\.)?(?:youtube|youtube-nocookie)\.com\/embed\//i.test(frame.url || '')) return;
      void frame.executeJavaScript(`(() => {
        if (window.__rcYtAdGuard) return;
        window.__rcYtAdGuard = true;
        const st = document.createElement('style');
        st.textContent = '.ytp-ad-overlay-container,.ytp-ad-message-container,.ytp-pause-overlay,.ytp-watermark,.ytp-cards-teaser,.ytp-bezel,.ytp-large-play-button,.ytp-cued-thumbnail-overlay,.ytp-chrome-top,.ytp-chrome-bottom,.ytp-gradient-top,.ytp-gradient-bottom{display:none!important;opacity:0!important;pointer-events:none!important}';
        (document.head || document.documentElement).appendChild(st);
        const getMp = () => document.getElementById('movie_player') || document.querySelector('.html5-video-player');
        const readTracks = (mp) => {
          const out = [];
          const seen = new Set();
          try {
            const resp = mp && mp.getPlayerResponse && mp.getPlayerResponse();
            const rawResp = resp && resp.captions && resp.captions.playerCaptionsTracklistRenderer && resp.captions.playerCaptionsTracklistRenderer.captionTracks;
            if (Array.isArray(rawResp)) {
              for (const t of rawResp) {
                const code = String(t && t.languageCode || '').trim();
                const vss = String(t && t.vssId || '').trim();
                const kind = String(t && t.kind || '').trim();
                const key = code + '|' + vss + '|' + kind;
                if (!code || seen.has(key)) continue;
                seen.add(key);
                const nameRuns = t && t.name && Array.isArray(t.name.runs) ? t.name.runs.map(r => r && r.text || '').join('').trim() : '';
                const label = String(nameRuns || (t && t.name && t.name.simpleText) || code).trim();
                out.push({ languageCode: code, languageName: label, vssId: vss, kind });
              }
            }
          } catch {}
          try {
            const tl = mp && mp.getOption && mp.getOption('captions', 'tracklist');
            if (Array.isArray(tl)) {
              for (const t of tl) {
                const code = String(t && t.languageCode || '').trim();
                const vss = String(t && (t.vss_id || t.vssId) || '').trim();
                const kind = String(t && t.kind || '').trim();
                const key = code + '|' + vss + '|' + kind;
                if (!code || seen.has(key)) continue;
                seen.add(key);
                out.push({ languageCode: code, languageName: String(t.languageName || t.displayName || code).trim(), vssId: vss, kind });
              }
            }
          } catch {}
          return out;
        };
        const postBridge = () => {
          try {
            const mp = getMp();
            if (!mp) return;
            const v = document.querySelector('video');
            window.parent.postMessage({
              rcYtBridge: {
                playbackQuality: mp.getPlaybackQuality ? mp.getPlaybackQuality() : '',
                availableQualities: mp.getAvailableQualityLevels ? mp.getAvailableQualityLevels() : [],
                videoWidth: v ? v.videoWidth : 0,
                videoHeight: v ? v.videoHeight : 0,
                captions: readTracks(mp),
              }
            }, '*');
          } catch {}
        };
        let capTimer = 0;
        window.addEventListener('message', (ev) => {
          const d = ev && ev.data;
          if (!d || typeof d !== 'object' || !d.rcYtCmd) return;
          const mp = getMp();
          if (!mp) return;
          if (d.rcYtCmd === 'setQuality') {
            const q = String(d.quality || 'auto');
            try {
              if (q === 'auto' || q === 'default') {
                if (mp.setPlaybackQualityRange) mp.setPlaybackQualityRange('tiny', 'hd2160');
                if (mp.setPlaybackQuality) mp.setPlaybackQuality('auto');
              } else {
                if (mp.setPlaybackQualityRange) mp.setPlaybackQualityRange(q, q);
                if (mp.setPlaybackQuality) mp.setPlaybackQuality(q);
              }
            } catch {}
            setTimeout(postBridge, 350);
            setTimeout(postBridge, 1400);
          } else if (d.rcYtCmd === 'setCaption') {
            clearTimeout(capTimer);
            const tr = d.track;
            if (!tr) {
              try { if (mp.setOption) mp.setOption('captions', 'track', {}); } catch {}
              setTimeout(postBridge, 150);
              return;
            }
            const applyTrack = () => {
              try {
                if (mp.loadModule) mp.loadModule('captions');
                const payload = {
                  languageCode: tr.languageCode,
                  ...(tr.vssId ? { vss_id: tr.vssId, vssId: tr.vssId } : {}),
                  ...(tr.kind ? { kind: tr.kind } : {}),
                };
                if (mp.setOption) mp.setOption('captions', 'track', payload);
              } catch {}
            };
            applyTrack();
            capTimer = setTimeout(() => { applyTrack(); postBridge(); }, 250);
          } else if (d.rcYtCmd === 'syncState') {
            postBridge();
          }
        });
        const sweep = () => {
          try {
            document.querySelectorAll('.ytp-ad-skip-button,.ytp-skip-ad-button,.ytp-ad-skip-button-modern,.ytp-ad-overlay-close-button').forEach(b => b && b.click && b.click());
            const player = getMp();
            const vid = document.querySelector('video');
            if (player && player.classList.contains('ad-showing') && vid) {
              vid.muted = true;
              if (Number.isFinite(vid.duration) && vid.duration > 0 && vid.currentTime < vid.duration - 0.1) {
                vid.currentTime = vid.duration;
              }
            }
          } catch {}
        };
        sweep();
        setTimeout(postBridge, 400);
        setTimeout(postBridge, 1600);
        setInterval(postBridge, 1500);
        new MutationObserver(sweep).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      })()`, true).catch(() => {});
    } catch {}
  });
  mainWindow.webContents.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) { resetStream(); presence.update(null); }
  });
  mainWindow.webContents.on('render-process-gone', () => { resetStream(); presence.update(null); });
  mainWindow.on('closed', () => { resetStream(); presence.update(null); });
  mainWindow.loadURL(APP_URL);
}

function createTrayMenuRefresh() {
  if (!tray) return;
  try {
    const menu = Menu.buildFromTemplate([
      {
        label: 'Abrir ResenhaCast',
        click: () => {
          if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
          }
        },
      },
      {
        label: 'Mostrar jogo atual no perfil do ResenhaCast',
        type: 'checkbox',
        checked: gameDetector.getState().enabled,
        click: (item) => {
          void gameDetector.setEnabled(item.checked);
        },
      },
      {
        label: 'Mostrar atividade e nomes da chamada no Discord',
        type: 'checkbox',
        checked: !fs.existsSync(presenceDisabled),
        click: item => {
          presence.enable(item.checked);
          try {
            if (item.checked) fs.rmSync(presenceDisabled, { force: true });
            else fs.writeFileSync(presenceDisabled, '1');
          } catch { console.warn('[Discord] Falha ao salvar preferência de atividade'); }
        },
      },
      {
        label: 'Verificar atualizações',
        click: () => {
          autoUpdater.checkForUpdates().catch(() => {});
        },
      },
      { type: 'separator' },
      {
        label: 'Sair do ResenhaCast',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
  } catch {}
}

function createTray() {
  try {
    const img = nativeImage.createFromPath(TRAY_ICON_PATH).resize({ width: 16, height: 16 });
    tray = new Tray(img);
    tray.setToolTip('ResenhaCast');
    createTrayMenuRefresh();
    tray.on('click', () => {
      if (mainWindow) {
        if (mainWindow.isVisible()) mainWindow.focus();
        else {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    });
  } catch {
    tray = null;
  }
}

function setupPermissionsAndScreenCapture() {
  const ses = session.defaultSession;
  const appOrigin = new URL(APP_URL).origin;
  const ytAdPattern = /(^|\.)(doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google\.com)$|youtube(?:-nocookie)?\.com\/(pagead|ptracking|api\/stats\/ads|get_midroll_info|pcs\/activeview)/i;
  let blockerEnabled = false;
  ses.webRequest.onBeforeRequest((details, callback) => {
    if (!blockerEnabled && ytAdPattern.test(details.url || '')) {
      callback({ cancel: true });
      return;
    }
    callback({ cancel: false });
  });
  ses.webRequest.onBeforeSendHeaders({ urls: ['https://*.youtube.com/*', 'https://*.youtube-nocookie.com/*'] }, (details, callback) => {
    // Only ensure a valid HTTPS Referer on initial embed sub_frame loads; never overwrite Origin/Referer on internal /youtubei/ XHRs (causes HTTP 403).
    if (details.resourceType === 'subFrame' && /youtube(?:-nocookie)?\.com\/embed\//i.test(details.url || '')) {
      const ref = details.requestHeaders.Referer || details.requestHeaders.referer || '';
      if (!/^https?:\/\//i.test(ref)) {
        details.requestHeaders.Referer = appOrigin + '/';
      }
    }
    callback({ requestHeaders: details.requestHeaders });
  });
  if (ElectronBlocker && typeof fetch === 'function') {
    const cachePath = path.join(app.getPath('userData'), 'rc-adblocker.bin');
    ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
      path: cachePath,
      read: fs.promises.readFile,
      write: fs.promises.writeFile,
    })
      .then((blocker) => {
        blockerEnabled = true;
        blocker.enableBlockingInSession(ses);
        appendUpdaterLog('INFO', 'YouTube/Web AdBlocker habilitado na sessão desktop.');
      })
      .catch((err) => {
        appendUpdaterLog('WARN', 'AdBlocker fallback ativo (' + (err && err.message ? err.message : 'offline') + ').');
      });
  }
  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    const allowed = new Set([
      'media',
      'display-capture',
      'notifications',
      'fullscreen',
      'clipboard-sanitized-write',
    ]);
    callback(allowed.has(permission));
  });

  ses.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const targetId = pendingScreenSelection.sourceId || '';
      // The picker already has thumbnails. Enumerate only the selected source type here.
      const sources = await desktopCapturer.getSources({
        types: [targetId.startsWith('window:') ? 'window' : 'screen'],
        thumbnailSize: { width: 0, height: 0 },
      });
      const targetHwnd = targetId.startsWith('window:') ? targetId.split(':')[1] : '';
      const chosen =
        sources.find((s) => s.id === targetId) ||
        (targetHwnd ? sources.find((s) => s.id.startsWith(`window:${targetHwnd}:`)) : null) ||
        (!targetId ? sources[0] : undefined);
      if (!chosen) return callback({});
      // Audio is handled exclusively via isolated WASAPI process loopback helper
      callback({
        video: chosen,
        audio: undefined,
      });
    } catch {
      callback({});
    }
  });
}

function setupIpc() {
  let lastScreenLog = -Infinity;
  ipcMain.on('desktop:screen-stats', (event, encoded, sent, queueMs, level, reason, codec, cpu, gpu, metrics) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents ||
        !event.senderFrame || event.senderFrame !== event.sender.mainFrame ||
        !event.senderFrame.url.startsWith(new URL(APP_URL).origin + '/') ||
        ![encoded, sent, queueMs, level].every(Number.isInteger) ||
        encoded < 0 || encoded > 500 || sent < -1 || sent > 500 || queueMs < 0 || queueMs > 60000 ||
        level < 0 || level > 2 || !['none', 'cpu', 'bandwidth', 'other'].includes(reason) ||
        Date.now() - lastScreenLog < 10000) return;
    lastScreenLog = Date.now();
    // Whitelist numeric counters only. No window, track, participant or device identifiers.
    const fields = ['input', 'width', 'height', 'encodeMs', 'hw', 'kbps', 'budget', 'game'];
    const detail = fields.every(key => Number.isSafeInteger(metrics?.[key]) && metrics[key] >= -1 && metrics[key] <= 1000000)
      ? fields.map(key => ' ' + key + '=' + metrics[key]).join('') : '';
    const codecName = ['H264', 'VP8', 'VP9', 'AV1'].includes(codec) ? codec : 'unknown';
    const load = [cpu, gpu].every(n => Number.isInteger(n) && n >= -1 && n <= 100)
      ? ' cpu=' + cpu + ' gpu=' + gpu : '';
    appendUpdaterLog('INFO', 'Screen RTP encoded=' + encoded + 'fps sent=' + sent +
      'fps queue=' + queueMs + 'ms level=' + level + ' reason=' + reason + ' codec=' + codecName + load + detail);
  });
  let lastVoiceLog = -Infinity;
  let lastTransportLog = -Infinity;
  ipcMain.on('desktop:voice-transport', (event, upstream, lost, concealed, jitter) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents ||
        !event.senderFrame || event.senderFrame !== event.sender.mainFrame ||
        !event.senderFrame.url.startsWith(new URL(APP_URL).origin + '/') ||
        ![upstream, lost, concealed, jitter].every(n => Number.isInteger(n) && n >= 0 && n <= 100000) ||
        upstream > 100 || concealed > 100 || Date.now() - lastTransportLog < 15000) return;
    lastTransportLog = Date.now();
    appendUpdaterLog('INFO', `Voice RTP txLoss=${upstream}% rxLost=${lost} concealed=${concealed}% jitter=${jitter}ms`);
  });
  ipcMain.on('desktop:voice-clock', (event, mode, percent, reason) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents ||
        !event.senderFrame || event.senderFrame !== event.sender.mainFrame ||
        !event.senderFrame.url.startsWith(new URL(APP_URL).origin + '/') ||
        !['frames', 'context', 'direct'].includes(mode) ||
        !['start', 'slow', 'failure', 'recovered'].includes(reason) ||
        !Number.isInteger(percent) || percent < 0 || percent > 200) return;
    const now = Date.now();
    if (now - lastVoiceLog < 500) return;
    lastVoiceLog = now;
    const state = mainWindow.isMinimized() ? 'minimized' : !mainWindow.isVisible() ? 'hidden' :
      mainWindow.isFocused() ? 'focused' : 'background';
    appendUpdaterLog('INFO', 'Voice clock ' + [mode, reason, percent + '%', state].join(' '));
  });
  ipcMain.on('desktop:monitor-game', (event, active) => {
    if (process.platform !== 'win32' || !mainWindow || mainWindow.isDestroyed() ||
        event.sender !== mainWindow.webContents || !event.senderFrame ||
        event.senderFrame !== event.sender.mainFrame ||
        !event.senderFrame.url.startsWith(new URL(APP_URL).origin + '/')) return;
    if (active === true) gameLoad.start();
    else gameLoad.stop();
  });
  ipcMain.on('desktop:discord-call', (event, call) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents ||
        !event.senderFrame || event.senderFrame !== event.sender.mainFrame ||
        !event.senderFrame.url.startsWith(new URL(APP_URL).origin + '/')) return;
    presence.update(call);
  });
  function requireGameSender(event) {
    if (!trustedCaptureFrame(event.senderFrame)) throw new Error('Origem inválida.');
  }
  ipcMain.handle('desktop:games:get-state', (event) => {
    requireGameSender(event);
    return gameDetector.getState();
  });
  ipcMain.handle('desktop:games:scan', (event) => {
    requireGameSender(event);
    return gameDetector.scanNow();
  });
  ipcMain.handle('desktop:games:set-enabled', async (event, enabled) => {
    requireGameSender(event);
    const state = await gameDetector.setEnabled(Boolean(enabled));
    createTrayMenuRefresh();
    return state;
  });
  ipcMain.handle('desktop:games:add-custom', (event, payload) => {
    requireGameSender(event);
    return gameDetector.addCustomGame(payload?.exe, payload?.name);
  });
  ipcMain.handle('desktop:games:remove-custom', (event, exe) => {
    requireGameSender(event);
    return gameDetector.removeCustomGame(exe);
  });
  ipcMain.handle('desktop:games:toggle-disabled', (event, payload) => {
    requireGameSender(event);
    return gameDetector.toggleGameDisabled(payload?.id, Boolean(payload?.disabled));
  });
  ipcMain.handle('desktop:version', () => app.getVersion());
  ipcMain.handle('desktop:open-external', async (_ev, url) => {
    const raw = String(url || '');
    if (/^https?:\/\//i.test(raw)) {
      await shell.openExternal(raw);
      return true;
    }
    return false;
  });
  ipcMain.on('window:focus', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  ipcMain.handle('desktop:clear-cache', async () => {
    try {
      await session.defaultSession.clearCache();
      return true;
    } catch {
      return false;
    }
  });

  const screen = require('electron').screen;
  function invalidateMonitors() {
    pickerDisplays.clear();
    windowVideo.displayChanged();
  }
  if (process.platform === 'win32') {
    for (const event of ['display-added', 'display-removed', 'display-metrics-changed'])
      screen.on(event, invalidateMonitors);
  }
  ipcMain.handle('desktop:get-sources', async event => {
    if (!trustedCaptureFrame(event.senderFrame)) return [];
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: true,
    });
    let selfMediaId = '';
    try {
      if (mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.getMediaSourceId === 'function') {
        selfMediaId = mainWindow.getMediaSourceId() || '';
      }
    } catch {}
    const skipTitles = new Set(['Program Manager', 'MSCTFIME UI', 'Default IME', 'Windows Input Experience']);
    pickerDisplays.clear();
    if (process.platform === 'win32' && trustedCaptureFrame(event.senderFrame)) {
      for (const s of sources) {
        const display = displayFor(screen, s);
        if (display) pickerDisplays.set(s.id, display);
      }
    }
    return sources
      .filter((s) => {
        if (s.id === selfMediaId) return false;
        if (s.id.startsWith('window:') && skipTitles.has(String(s.name || '').trim())) return false;
        return true;
      })
      .map((s) => ({
        id: s.id,
        name: s.name,
        kind: s.id.startsWith('screen:') ? 'screen' : 'window',
        directHeight: pickerDisplays.get(s.id)?.height,
        thumbnail: s.thumbnail.toDataURL(),
        appIcon: s.appIcon ? s.appIcon.toDataURL() : '',
      }));
  });

  ipcMain.handle('desktop:select-source', (_ev, { sourceId, withAudio }) => {
    if (!trustedCaptureFrame(_ev.senderFrame)) return false;
    pendingScreenSelection = {
      sourceId: String(sourceId || ''),
      withAudio: Boolean(withAudio),
    };
    return true;
  });

  let enumerating;
  ipcMain.handle('desktop:video-start', async (event, sourceId, id, options) => {
    const frame = event.senderFrame;
    const monitor = options?.mode === 'dxgi';
    const { width = 1920, height = 1080, fps = 60 } = options ?? {};
    if (process.platform !== 'win32' || !trustedCaptureFrame(frame) ||
        typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) ||
        typeof sourceId !== 'string' || (monitor ? !pickerDisplays.has(sourceId) : !/^window:\d{1,10}:\d+$/.test(sourceId)) ||
        ![30, 60].includes(fps) || !((width === 1920 && height === 1080) || (width === 1280 && height === 720)) ||
        pendingScreenSelection.sourceId !== sourceId) return false;
    const hwnd = monitor ? 0 : Number(sourceId.split(':')[1]);
    if (!monitor && (!hwnd || hwnd > 0xffffffff || sourceId === mainWindow.getMediaSourceId())) return false;
    const selected = pickerDisplays.get(sourceId);
    const request = enumerating = { frame, id };
    const sources = await desktopCapturer.getSources({
      types: [monitor ? 'screen' : 'window'], thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false,
    });
    if (request !== enumerating) return false;
    enumerating = undefined;
    if (!trustedCaptureFrame(frame) || pendingScreenSelection.sourceId !== sourceId ||
        !sources.some(s => s.id === sourceId)) return false;
    if (monitor) {
      const display = displayFor(screen, sources.find(s => s.id === sourceId));
      if (!display || !selected || pickerDisplays.get(sourceId) !== selected ||
          display.width !== width || display.height !== height ||
          Object.keys(display).some(k => display[k] !== selected[k])) return false;
      return windowVideo.start(frame, id, 0, { width, height, fps, display });
    }
    return windowVideo.start(frame, id, hwnd, { width, height, fps });
  });

  ipcMain.on('desktop:video-stop', (event, id) => {
    if (enumerating?.frame === event.senderFrame && enumerating?.id === id) enumerating = undefined;
    windowVideo.cancel(event.senderFrame, id);
  });

  let pcmConnection;
  ipcMain.on('desktop:pcm-connect', event => {
    const [port] = event.ports;
    if (!port) return;
    if (!trustedCaptureFrame(event.senderFrame)) return port.close();
    pcmConnection?.port.close();
    pcmConnection = { frame: event.senderFrame, port };
  });
  ipcMain.handle('desktop:stop-loopback', () => {
    pcmConnection?.port.close();
    pcmConnection = undefined;
    stopAudioCaptureProc();
    return true;
  });

  ipcMain.handle('desktop:start-loopback', (_ev, payload) => {
    if (!trustedCaptureFrame(_ev.senderFrame)) return { ok: false };
    const connection = pcmConnection;
    pcmConnection = undefined;
    const incoming = connection?.frame === _ev.senderFrame && payload?.directPCM ? connection.port : null;
    if (!incoming) connection?.port.close();
    stopAudioCaptureProc();
    if (process.platform !== 'win32') {
      return { ok: false, reason: 'Captura isolada disponível apenas no Windows.' };
    }
    const exePath = app.isPackaged
      ? path.join(process.resourcesPath, 'resenha-audio-capture.exe')
      : path.join(__dirname, 'resenha-audio-capture.exe');
    if (!fs.existsSync(exePath)) {
      return { ok: false, reason: 'Utilitário de captura de áudio não encontrado.' };
    }
    const sourceId = typeof payload === 'string' ? payload : String(payload?.sourceId || '');
    const audioMode = typeof payload === 'object' && payload?.audioMode ? String(payload.audioMode) : 'no-comms';
    const audioTargetSourceId = typeof payload === 'object' && payload?.audioTargetSourceId ? String(payload.audioTargetSourceId) : '';

    let selfMediaId = '';
    try {
      if (mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.getMediaSourceId === 'function') {
        selfMediaId = mainWindow.getMediaSourceId() || '';
      }
    } catch {}

    const args = [];
    if (sourceId.startsWith('window:')) {
      if (selfMediaId && sourceId === selfMediaId) {
        return { ok: false, reason: 'O áudio do próprio Resenha Cast é bloqueado para evitar eco.' };
      }
      const hwnd = sourceId.split(':')[1] || '';
      if (!/^\d+$/.test(hwnd)) {
        return { ok: false, reason: 'Janela selecionada inválida para áudio isolado.' };
      }
      args.push('--self-pid', String(process.pid), '--include-hwnd', hwnd);
    } else if (audioMode === 'app' && audioTargetSourceId.startsWith('window:')) {
      if (selfMediaId && audioTargetSourceId === selfMediaId) {
        return { ok: false, reason: 'O áudio do próprio Resenha Cast é bloqueado para evitar eco.' };
      }
      const targetHwnd = audioTargetSourceId.split(':')[1] || '';
      if (!/^\d+$/.test(targetHwnd)) {
        return { ok: false, reason: 'Aplicativo de áudio selecionado inválido.' };
      }
      args.push('--self-pid', String(process.pid), '--include-hwnd', targetHwnd);
    } else if (audioMode === 'system') {
      args.push('--exclude-pid', String(process.pid));
    } else {
      args.push('--exclude-apps', String(process.pid), 'discord.exe,discordptb.exe,discordcanary.exe');
    }

    return new Promise((resolve) => {
      let settled = false;
      let leftover = null;
      let errMsg = '';
      const proc = spawn(exePath, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      audioCaptureProc = proc;
      // Transfer the receiving port once. The AudioWorklet can then consume
      // PCM while the renderer is busy painting a frame or handling input.
      let direct = false;
      let port;
      let previousBlock = 0;
      let maxGapMs = 0;
      let lastReport = 0;
      let counters;
      if (payload?.directPCM === true && mainWindow && !mainWindow.isDestroyed()) {
        const channel = incoming ? null : new MessageChannelMain();
        port = incoming || channel.port1;
        port.on('message', ({ data }) => {
          if (data === 'ready') { direct = true; return; }
          if (!direct || !data || performance.now() - lastReport < 10000) return;
          const { underruns, trims, refillMs } = data;
          if (![underruns, trims, refillMs].every(Number.isSafeInteger)) return;
          lastReport = performance.now();
          counters = { underruns, trims, refillMs };
        });
        port.on('close', () => { direct = false; });
        port.start();
        if (channel) mainWindow.webContents.postMessage('desktop:pcm-port', null, [channel.port2]);
        proc.once('close', () => {
          port.close();
          appendUpdaterLog('INFO', 'Screen PCM ' + JSON.stringify({ maxGapMs, ...counters }));
        });
      }

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { proc.kill(); } catch {}
          if (audioCaptureProc === proc) audioCaptureProc = null;
          appendUpdaterLog('WARN', `Audio loopback timeout: ${errMsg.trim()}`);
          resolve({
            ok: false,
            reason: `Tempo esgotado ao iniciar captura de áudio isolado (${errMsg.trim() || 'sem resposta'}).`,
          });
        }
      }, 6500);

      proc.stderr.on('data', (d) => {
        const txt = d.toString();
        if (!settled) errMsg += txt;
        if (!settled && errMsg.includes('READY')) {
          settled = true;
          clearTimeout(timer);
          appendUpdaterLog('INFO', `Audio loopback ${txt.trim()}`);
          resolve({
            ok: true,
            fallback: errMsg.includes('fallback=1'),
          });
        }
      });

      proc.stdout.on('data', (chunk) => {
        if (audioCaptureProc !== proc) return;
        const now = performance.now();
        if (previousBlock) maxGapMs = Math.max(maxGapMs, Math.round(now - previousBlock));
        previousBlock = now;
        const merged = leftover ? Buffer.concat([leftover, chunk]) : chunk;
        const aligned = merged.length - (merged.length % 8);
        if (aligned > 0 && mainWindow && !mainWindow.isDestroyed()) {
          const pcm = aligned === merged.length ? merged : merged.subarray(0, aligned);
          // Detach from Node's shared 8 KiB slab pool when byteOffset != 0 so
          // structured clone / IPC always receives a tight 4-byte-aligned Uint8Array.
          const clean = pcm.byteOffset === 0 && pcm.byteLength === pcm.buffer.byteLength
            ? new Uint8Array(pcm.buffer, 0, pcm.byteLength)
            : Uint8Array.prototype.slice.call(pcm, 0, pcm.byteLength);
          if (direct) {
            try { port.postMessage(clean); } catch { direct = false; }
          }
          if (!direct) mainWindow.webContents.send('desktop:loopback-pcm', clean);
        }
        leftover = aligned < merged.length ? Buffer.from(merged.subarray(aligned)) : null;
      });

      proc.on('exit', (code) => {
        if (audioCaptureProc === proc) audioCaptureProc = null;
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          appendUpdaterLog('WARN', `Audio loopback exit(${code}): ${errMsg.trim()}`);
          resolve({
            ok: false,
            reason: `Áudio isolado indisponível (${errMsg.trim() || 'código ' + code}). Requer Windows 10 21H2+ ou Windows 11.`,
          });
        }
      });

      proc.on('error', (err) => {
        if (audioCaptureProc === proc) audioCaptureProc = null;
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ ok: false, reason: err.message });
        }
      });
    });
  });

  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:close', () => mainWindow?.close());
  let lastBadgeCount = -1;
  ipcMain.on('desktop:unread-badge', (_ev, payload) => {
    const count = Math.max(0, Number(payload?.count || 0));
    if (count === lastBadgeCount) return;
    lastBadgeCount = count;
    const dataUrl = typeof payload?.dataUrl === 'string' ? payload.dataUrl : '';
    try { app.setBadgeCount(count); } catch {}
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        if (count > 0 && dataUrl) {
          const badgeImg = nativeImage.createFromDataURL(dataUrl);
          mainWindow.setOverlayIcon(badgeImg, `${count} mensagens não lidas`);
        } else {
          mainWindow.setOverlayIcon(null, '');
        }
      } catch {}
    }
    if (tray) {
      tray.setToolTip(count > 0 ? `Resenha Cast — ${count} não ${count === 1 ? 'lida' : 'lidas'}` : 'Resenha Cast');
    }
  });
  ipcMain.handle('window:is-maximized', () => Boolean(mainWindow?.isMaximized()));
  ipcMain.handle('window:get-visibility', () => ({
    occluded: Boolean(mainWindow && !mainWindow.isDestroyed() && (mainWindow.isMinimized() || !mainWindow.isVisible())),
    focused: Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized() && mainWindow.isFocused()),
  }));

  ipcMain.handle('desktop:consume-deep-link', () => {
    const url = pendingDeepLink;
    pendingDeepLink = '';
    return url;
  });

  ipcMain.handle('updater:state', () => updaterState);
  ipcMain.handle('updater:check', async () => {
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      appendUpdaterLog('WARN', `Manual check failed: ${err?.message || err}`);
    }
    return updaterState;
  });
  ipcMain.handle('updater:install', () => {
    if (installingUpdate) return true;
    if (updaterState.state !== 'ready') {
      void autoUpdater.checkForUpdates().catch(() => {});
      return false;
    }
    triggerQuitAndInstall('user-click');
    return true;
  });
}

function triggerQuitAndInstall(contextLabel) {
  if (installingUpdate) return;
  installingUpdate = true;
  isQuitting = true;
  appendUpdaterLog('INFO', `Triggering quitAndInstall (${contextLabel})`);
  sendUpdaterState({ state: 'installing' });

  setTimeout(() => {
    stopAudioCaptureProc();
    if (tray) {
      try { tray.destroy(); } catch {}
      tray = null;
    }
    if (splashWindow && !splashWindow.isDestroyed()) {
      try { splashWindow.destroy(); } catch {}
      splashWindow = null;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.removeAllListeners('close');
        mainWindow.hide();
      } catch {}
    }
    try {
      autoUpdater.quitAndInstall(true, true);
    } catch (err) {
      installingUpdate = false;
      isQuitting = false;
      appendUpdaterLog('ERROR', `quitAndInstall failed: ${err?.message || err}`);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
      }
      sendUpdaterState({ state: 'ready' });
      return;
    }
    setTimeout(() => {
      for (const win of BrowserWindow.getAllWindows()) {
        try { win.destroy(); } catch {}
      }
      app.exit(0);
    }, 700);
  }, 160);
}

async function runStartupUpdaterThenLaunch() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.logger = {
    info: (m) => appendUpdaterLog('INFO', m),
    warn: (m) => appendUpdaterLog('WARN', m),
    error: (m) => appendUpdaterLog('ERROR', m),
    debug: () => {},
  };

  let launched = false;
  const launch = () => {
    if (launched) return;
    launched = true;
    sendSplashState({ text: 'Iniciando ResenhaCast…', percent: 100 });
    createMainWindow();
  };

  autoUpdater.on('checking-for-update', () => {
    if (updaterState.state !== 'ready' && updaterState.state !== 'installing') {
      sendUpdaterState({ state: 'checking' });
    }
    sendSplashState({ text: 'Verificando atualizações…' });
  });

  autoUpdater.on('update-available', (info) => {
    appendUpdaterLog('INFO', `Update available: v${info.version}`);
    sendUpdaterState({ state: 'downloading', availableVersion: info.version, percent: 0 });
    sendSplashState({ text: `Baixando atualização v${info.version}…`, percent: 4 });
  });

  autoUpdater.on('download-progress', (p) => {
    const pct = Math.round(p.percent || 0);
    sendUpdaterState({ state: 'downloading', percent: pct });
    sendSplashState({ text: `Baixando atualização (${pct}%)…`, percent: pct });
  });

  autoUpdater.on('update-downloaded', (info) => {
    appendUpdaterLog('INFO', `Update downloaded: v${info.version}`);
    sendUpdaterState({ state: 'ready', availableVersion: info.version, percent: 100 });
    if (!launched) {
      sendSplashState({
        text: `Instalando atualização v${info.version}…`,
        percent: 100,
        installing: true,
      });
      setTimeout(() => triggerQuitAndInstall('startup'), 500);
    }
  });

  autoUpdater.on('update-not-available', () => {
    if (updaterState.state !== 'ready' && updaterState.state !== 'installing') {
      sendUpdaterState({ state: 'idle', percent: 0 });
    }
    launch();
  });

  autoUpdater.on('error', (err) => {
    appendUpdaterLog('ERROR', `autoUpdater error: ${err?.message || err}`);
    if (updaterState.state !== 'ready' && updaterState.state !== 'installing') {
      sendUpdaterState({ state: 'idle', percent: 0 });
    }
    launch();
  });

  if (!app.isPackaged) {
    setTimeout(launch, 120);
    return;
  }

  // Start loading the main window in parallel with background update check
  launch();
  autoUpdater.checkForUpdates().catch((err) => {
    appendUpdaterLog('WARN', `Startup check failed: ${err?.message || err}`);
    if (updaterState.state !== 'ready' && updaterState.state !== 'installing') {
      sendUpdaterState({ state: 'idle', percent: 0 });
    }
  });
}

async function acquireUpdatedInstanceLock() {
  if (!isUpdatedRelaunch) return true;
  for (let i = 0; i < 12; i++) {
    if (app.requestSingleInstanceLock()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

app.on('second-instance', (_event, argv) => {
  if (installingUpdate || isQuitting) return;
  const link = extractDeepLink(argv);
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
  if (link) deliverDeepLink(link);
});

app.on('open-url', (event, url) => {
  event.preventDefault();
  deliverDeepLink(url);
});

app.on('window-all-closed', () => {
  if (isQuitting || process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  resetStream();
  gameDetector.stop();
  presence.enable(false);
  isQuitting = true;
  if (tray) {
    try { tray.destroy(); } catch {}
    tray = null;
  }
  for (const win of BrowserWindow.getAllWindows()) {
    try { win.removeAllListeners('close'); } catch {}
  }
});

app.whenReady().then(async () => {
  const locked = await acquireUpdatedInstanceLock();
  if (!locked) {
    app.exit(0);
    process.exit(0);
  }
  try {
    if (process.defaultApp && process.argv.length >= 2) {
      app.setAsDefaultProtocolClient('resenhacast', process.execPath, [path.resolve(process.argv[1])]);
    } else {
      app.setAsDefaultProtocolClient('resenhacast');
    }
  } catch {}
  setupPermissionsAndScreenCapture();
  setupIpc();
  if (process.platform === 'win32') {
    presence.enable(!fs.existsSync(presenceDisabled));
    gameDetector.start();
  }
  createSplashWindow();
  createTray();
  void runStartupUpdaterThenLaunch();

  setInterval(() => {
    if (app.isPackaged && !installingUpdate && updaterState.state === 'idle') {
      autoUpdater.checkForUpdates().catch(() => {});
    }
  }, 5 * 60 * 1000);
});
