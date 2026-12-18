const path = require('node:path');
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  desktopCapturer,
  ipcMain,
  nativeImage,
  session,
  shell,
} = require('electron');
const { autoUpdater } = require('electron-updater');

const APP_URL = process.env.RESENHACAST_URL || 'https://app.resenhacast.online';
const ICON_PATH = path.join(__dirname, 'app-icon.png');
const TRAY_ICON_PATH = path.join(__dirname, 'tray-icon.png');

app.setAppUserModelId('online.resenhacast.desktop');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let splashWindow = null;
let mainWindow = null;
let tray = null;
let isQuitting = false;
let pendingScreenSelection = { sourceId: '', withAudio: true };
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

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximized', true));
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximized', false));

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

  mainWindow.webContents.on('did-finish-load', () => sendUpdaterState({}));

  mainWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
    mainWindow.show();
    mainWindow.focus();
    sendUpdaterState({});
  });

  mainWindow.loadURL(APP_URL);
}

function createTray() {
  try {
    const img = nativeImage.createFromPath(TRAY_ICON_PATH).resize({ width: 16, height: 16 });
    tray = new Tray(img);
    tray.setToolTip('ResenhaCast');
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
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      const chosen =
        sources.find((s) => s.id === pendingScreenSelection.sourceId) ||
        sources.find((s) => s.id.startsWith('screen:')) ||
        sources[0];
      if (!chosen) return callback({});
      callback({
        video: chosen,
        audio: pendingScreenSelection.withAudio ? 'loopback' : undefined,
      });
    } catch {
      callback({});
    }
  });
}

function setupIpc() {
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

  ipcMain.handle('desktop:get-sources', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: true,
    });
    return sources.map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.id.startsWith('screen:') ? 'screen' : 'window',
      thumbnail: s.thumbnail.toDataURL(),
      appIcon: s.appIcon ? s.appIcon.toDataURL() : '',
    }));
  });

  ipcMain.handle('desktop:select-source', (_ev, { sourceId, withAudio }) => {
    pendingScreenSelection = {
      sourceId: String(sourceId || ''),
      withAudio: Boolean(withAudio),
    };
    return true;
  });

  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:close', () => mainWindow?.close());
  ipcMain.on('desktop:unread-badge', (_ev, payload) => {
    const count = Math.max(0, Number(payload?.count || 0));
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

  ipcMain.handle('updater:state', () => updaterState);
  ipcMain.handle('updater:check', async () => {
    try {
      await autoUpdater.checkForUpdates();
    } catch {}
    return updaterState;
  });
  ipcMain.handle('updater:install', () => {
    if (!splashWindow || splashWindow.isDestroyed()) createSplashWindow();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
    const verLabel = updaterState.availableVersion ? ` v${updaterState.availableVersion}` : '';
    sendSplashState({
      text: `Instalando atualização${verLabel}… Reiniciando Resenha Cast`,
      percent: 100,
      installing: true,
    });
    splashWindow?.webContents.once('did-finish-load', () => {
      sendSplashState({
        text: `Instalando atualização${verLabel}… Reiniciando Resenha Cast`,
        percent: 100,
        installing: true,
      });
    });
    setTimeout(() => {
      isQuitting = true;
      autoUpdater.quitAndInstall(true, true);
    }, 1100);
  });
}

async function runStartupUpdaterThenLaunch() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  let launched = false;
  const launch = () => {
    if (launched) return;
    launched = true;
    sendSplashState({ text: 'Iniciando ResenhaCast…', percent: 100 });
    createMainWindow();
  };

  autoUpdater.on('checking-for-update', () => {
    sendUpdaterState({ state: 'checking' });
    sendSplashState({ text: 'Verificando atualizações…' });
  });

  autoUpdater.on('update-available', (info) => {
    sendUpdaterState({ state: 'downloading', availableVersion: info.version, percent: 0 });
    sendSplashState({ text: `Baixando atualização v${info.version}…`, percent: 4 });
  });

  autoUpdater.on('download-progress', (p) => {
    const pct = Math.round(p.percent || 0);
    sendUpdaterState({ state: 'downloading', percent: pct });
    sendSplashState({ text: `Baixando atualização (${pct}%)…`, percent: pct });
  });

  autoUpdater.on('update-downloaded', (info) => {
    sendUpdaterState({ state: 'ready', availableVersion: info.version, percent: 100 });
    if (!launched) {
      sendSplashState({
        text: `Instalando atualização v${info.version}…`,
        percent: 100,
        installing: true,
      });
      setTimeout(() => {
        isQuitting = true;
        autoUpdater.quitAndInstall(true, true);
      }, 1100);
    }
  });

  autoUpdater.on('update-not-available', () => {
    sendUpdaterState({ state: 'idle', percent: 0 });
    launch();
  });

  autoUpdater.on('error', () => {
    sendUpdaterState({ state: 'idle' });
    launch();
  });

  if (!app.isPackaged) {
    setTimeout(launch, 450);
    return;
  }

  const safetyTimer = setTimeout(() => {
    if (!launched && updaterState.state !== 'downloading') launch();
  }, 5500);

  try {
    await autoUpdater.checkForUpdates();
  } catch {
    launch();
  } finally {
    clearTimeout(safetyTimer);
  }
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.whenReady().then(() => {
  setupPermissionsAndScreenCapture();
  setupIpc();
  createSplashWindow();
  createTray();
  void runStartupUpdaterThenLaunch();

  setInterval(() => {
    if (app.isPackaged) autoUpdater.checkForUpdates().catch(() => {});
  }, 5 * 60 * 1000);
});
