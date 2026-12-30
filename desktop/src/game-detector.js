'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const {
  NON_GAME_EXES,
  HELPER_EXE_PATTERNS,
  NON_GAME_STEAM_APP_IDS,
  GAMES_BY_EXE,
} = require('./game-catalog');

// Crisp 96x96 procedural PNG-via-BMP/BGRA Minecraft Grass Block icon so Minecraft Java (javaw.exe)
// displays an iconic blocky game badge instead of Oracle's generic Java coffee cup.
function createMinecraftBgra(size = 96) {
  const buf = Buffer.alloc(size * size * 4);
  const grid = 16;
  // Deterministic 16x16 pixel-art grass block texture
  for (let y = 0; y < size; y++) {
    const gy = Math.floor((y / size) * grid);
    for (let x = 0; x < size; x++) {
      const gx = Math.floor((x / size) * grid);
      const hash = ((gx * 73 + gy * 151 + gx * gy * 19) & 0xff) / 255;
      // Jagged grass fringe between rows 4..6
      const grassDepth = 4 + ((gx * 37 + 11) % 3);
      let r, g, b;
      if (gy === 0) {
        // Top highlight grass rim
        r = 110 + Math.round(hash * 22);
        g = 196 + Math.round(hash * 28);
        b = 72 + Math.round(hash * 16);
      } else if (gy < grassDepth) {
        // Lush green top/fringe
        r = 84 + Math.round(hash * 26);
        g = 168 + Math.round(hash * 32);
        b = 54 + Math.round(hash * 18);
      } else if (gy === grassDepth) {
        // Subtle shadow right under grass overhang
        r = 96 + Math.round(hash * 18);
        g = 67 + Math.round(hash * 14);
        b = 44 + Math.round(hash * 10);
      } else {
        // Rich pixel-art dirt body
        const pebble = hash > 0.84 ? 22 : hash < 0.16 ? -18 : 0;
        r = Math.max(50, Math.min(200, 128 + pebble + Math.round((hash - 0.5) * 18)));
        g = Math.max(36, Math.min(165, 90 + Math.round(pebble * 0.7) + Math.round((hash - 0.5) * 14)));
        b = Math.max(24, Math.min(130, 58 + Math.round(pebble * 0.5) + Math.round((hash - 0.5) * 10)));
      }
      // Rounded 10px corners
      const rad = Math.round(size * 0.14);
      let alpha = 255;
      const cx = x < rad ? rad - x : x >= size - rad ? x - (size - rad - 1) : 0;
      const cy = y < rad ? rad - y : y >= size - rad ? y - (size - rad - 1) : 0;
      if (cx > 0 && cy > 0) {
        const dist = Math.hypot(cx, cy);
        if (dist > rad + 0.5) alpha = 0;
        else if (dist > rad - 0.5) alpha = Math.round((rad + 0.5 - dist) * 255);
      }
      const off = (y * size + x) * 4;
      buf[off] = b;
      buf[off + 1] = g;
      buf[off + 2] = r;
      buf[off + 3] = alpha;
    }
  }
  return { width: size, height: size, bgra: buf };
}

function normalizeSlashes(p) {
  return String(p || '').replace(/\\/g, '/').toLowerCase();
}

function isHelperBinary(exeLower, normPath) {
  if (NON_GAME_EXES.has(exeLower)) return true;
  for (const re of HELPER_EXE_PATTERNS) {
    if (re.test(exeLower)) return true;
  }
  if (
    normPath.includes('/easyanticheat/') ||
    normPath.includes('/battleye/') ||
    normPath.includes('/crashreporter/') ||
    normPath.includes('/steamworks shared/') ||
    normPath.includes('/_commonredist/') ||
    normPath.includes('/directx/') ||
    normPath.includes('/vcredist/')
  ) {
    return true;
  }
  return false;
}

// Parse Steam's appmanifest_*.acf in a given <SteamLib>/steamapps directory (cached per folder)
const steamAppsCache = new Map();
function lookupSteamInstallDir(steamappsDir, installFolderLower) {
  const key = steamappsDir.toLowerCase();
  const now = Date.now();
  let cached = steamAppsCache.get(key);
  if (!cached || now - cached.loadedAt > 5 * 60_000) {
    const byDir = new Map();
    try {
      const entries = fs.readdirSync(steamappsDir);
      for (const fname of entries) {
        if (!/^appmanifest_\d+\.acf$/i.test(fname)) continue;
        try {
          const content = fs.readFileSync(path.join(steamappsDir, fname), 'utf8');
          const appId = content.match(/"appid"\s+"(\d+)"/i)?.[1] || '';
          const name = content.match(/"name"\s+"([^"]+)"/i)?.[1] || '';
          const installdir = content.match(/"installdir"\s+"([^"]+)"/i)?.[1] || '';
          if (appId && name && installdir) {
            byDir.set(installdir.toLowerCase(), { appId, name: name.trim(), steamappsDir });
          }
        } catch {}
      }
    } catch {}
    cached = { loadedAt: now, byDir };
    steamAppsCache.set(key, cached);
  }
  return cached.byDir.get(installFolderLower) || null;
}

// Check if a process inside Steam, Epic, GOG, XboxGames, EA Games, or Ubisoft folder is a game
function detectLibraryFolderGame(proc, exeLower, normPath) {
  if (isHelperBinary(exeLower, normPath)) return null;

  // 1. Steam: <root>/steamapps/common/<InstallFolder>/...
  const steamMarker = '/steamapps/common/';
  const sIdx = normPath.indexOf(steamMarker);
  if (sIdx !== -1) {
    const rawStr = String(proc.path || '').replace(/\\/g, '/');
    const steamappsDir = rawStr.slice(0, sIdx + '/steamapps'.length);
    const after = rawStr.slice(sIdx + steamMarker.length);
    const installFolder = after.split('/')[0] || '';
    const folderLower = installFolder.toLowerCase();
    if (!folderLower || folderLower.startsWith('proton') || folderLower.startsWith('steam linux runtime') || folderLower === 'steamworks shared' || folderLower === 'steamvr') {
      return null;
    }
    const manifest = lookupSteamInstallDir(steamappsDir, folderLower);
    if (manifest) {
      if (NON_GAME_STEAM_APP_IDS.has(manifest.appId)) return null;
      return {
        id: `steam:${manifest.appId}`,
        name: manifest.name,
        steamAppId: manifest.appId,
        steamRoot: path.dirname(steamappsDir),
        priority: proc.windowed ? 95 : 85,
      };
    }
    // Even if appmanifest wasn't found (e.g. moved folder), if windowed, use clean folder name
    if (proc.windowed) {
      return {
        id: `steamdir:${folderLower}`,
        name: installFolder,
        priority: 82,
      };
    }
  }

  // 2. Other major PC game library roots (require windowed process to avoid background service false positives)
  if (!proc.windowed) return null;
  const libraryMarkers = [
    '/epic games/',
    '/gog galaxy/games/',
    '/xboxgames/',
    '/ea games/',
    '/origin games/',
    '/ubisoft game launcher/games/',
    '/riot games/',
  ];
  for (const marker of libraryMarkers) {
    const idx = normPath.indexOf(marker);
    if (idx === -1) continue;
    const rawStr = String(proc.path || '').replace(/\\/g, '/');
    const folder = (rawStr.slice(idx + marker.length).split('/')[0] || '').trim();
    if (!folder) continue;
    const folderLower = folder.toLowerCase();
    if (folderLower === 'launcher' || folderLower === 'riot client' || folderLower === 'directx') continue;
    const pretty = folder
      .replace(/[_]+/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .trim();
    return {
      id: `lib:${folderLower}`,
      name: pretty,
      priority: 84,
    };
  }
  return null;
}

// Detect Minecraft running on Java (javaw.exe / java.exe)
function detectMinecraftJava(proc, exeLower, normPath) {
  if (exeLower !== 'javaw.exe' && exeLower !== 'java.exe') return null;
  const title = String(proc.title || '');
  const titleMatch = /\b(Minecraft|Lunar Client|Badlion Minecraft|Feather Client)\b/i.test(title);
  const pathMatch =
    normPath.includes('/.minecraft/') ||
    normPath.includes('/prismlauncher/') ||
    normPath.includes('/multimc/') ||
    normPath.includes('/curseforge/minecraft/') ||
    normPath.includes('/modrinthapp/') ||
    normPath.includes('/lunarclient/') ||
    normPath.includes('/badlion') ||
    normPath.includes('/tlauncher/');
  if (!titleMatch && !pathMatch) return null;
  if (!proc.windowed && !titleMatch) return null;
  return {
    id: 'minecraft',
    name: 'Minecraft',
    builtinIcon: 'minecraft',
    priority: 108,
  };
}

// Look for a better main game executable in the same folder if the matched process is an anti-cheat wrapper
function findBestIconExeInFolder(exePath) {
  if (!exePath) return '';
  const base = path.basename(exePath).toLowerCase();
  if (!base.includes('start_protected_game') && !base.includes('launcher')) return exePath;
  try {
    const dir = path.dirname(exePath);
    const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.exe'));
    let best = '';
    let bestSize = 0;
    for (const f of files) {
      const fl = f.toLowerCase();
      if (isHelperBinary(fl, '')) continue;
      const full = path.join(dir, f);
      const st = fs.statSync(full);
      if (st.size > bestSize) {
        bestSize = st.size;
        best = full;
      }
    }
    return best || exePath;
  } catch {
    return exePath;
  }
}

// Look for high-res square Steam icon inside local Steam appcache/librarycache/<appId>
function findLocalSteamIconPath(steamRoot, steamAppId) {
  if (!steamAppId) return '';
  const roots = [];
  if (steamRoot) roots.push(steamRoot);
  roots.push('C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam');
  for (const r of roots) {
    try {
      const cacheDir = path.join(r, 'appcache', 'librarycache');
      const direct = path.join(cacheDir, `${steamAppId}_icon.jpg`);
      if (fs.existsSync(direct)) return direct;
      const subDir = path.join(cacheDir, String(steamAppId));
      if (fs.existsSync(subDir) && fs.statSync(subDir).isDirectory()) {
        const files = fs.readdirSync(subDir);
        const iconFile = files.find((f) => /^[0-9a-f]{32,40}\.jpg$/i.test(f)) || files.find((f) => /icon.*\.(jpg|png)$/i.test(f));
        if (iconFile) return path.join(subDir, iconFile);
      }
    } catch {}
  }
  return '';
}

function loadSettingsFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return { enabled: true, customGames: {}, disabledIds: [] };
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return {
      enabled: parsed?.enabled !== false,
      customGames: parsed?.customGames && typeof parsed.customGames === 'object' ? parsed.customGames : {},
      disabledIds: Array.isArray(parsed?.disabledIds) ? parsed.disabledIds.filter((x) => typeof x === 'string') : [],
    };
  } catch {
    return { enabled: true, customGames: {}, disabledIds: [] };
  }
}

function createGameDetector({ app, nativeImage, userDataDir, onChange, log, snapshot }) {
  const settingsPath = path.join(userDataDir, 'game-presence.json');
  let prefs = loadSettingsFile(settingsPath);
  let nativeMod = null;
  let nativeTried = false;

  // Map<gameId, number> preserving startedAt while each detected game stays alive
  const activeStartTimes = new Map();
  // Map<iconCacheKey, string> -> data:image/png;base64,...
  const iconCache = new Map();

  let timer = null;
  let scanning = null;
  let revision = 0;
  let currentActivity = null;
  let lastSnapshotCandidates = [];
  let lastPublishedKey = '';

  function savePrefs() {
    try {
      fs.writeFileSync(settingsPath, JSON.stringify(prefs, null, 2), 'utf8');
    } catch (err) {
      if (log) log('WARN', 'Falha ao salvar preferências de jogos: ' + (err?.message || err));
    }
  }

  function getNative() {
    if (nativeTried) return nativeMod;
    nativeTried = true;
    if (process.platform !== 'win32') return null;
    const candidates = [
      app?.isPackaged ? path.join(process.resourcesPath, 'resenha-games.node') : '',
      path.join(__dirname, 'resenha-games.node'),
    ].filter(Boolean);
    for (const p of candidates) {
      try {
        if (fs.existsSync(p)) {
          nativeMod = require(p);
          return nativeMod;
        }
      } catch (err) {
        if (log) log('WARN', 'resenha-games.node indisponível: ' + (err?.message || err));
      }
    }
    return null;
  }

  function fallbackTasklistSnapshot() {
    return new Promise((resolve) => {
      if (process.platform !== 'win32') return resolve([]);
      execFile('tasklist.exe', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 3500 }, (err, stdout) => {
        if (err || !stdout) return resolve([]);
        const out = [];
        for (const line of stdout.split(/\r?\n/)) {
          const m = /^"([^"]+)","(\d+)"/.exec(line.trim());
          if (!m) continue;
          const exe = m[1].toLowerCase();
          const pid = Number(m[2]);
          if (!exe || pid <= 4) continue;
          out.push({ pid, exe, path: '', title: '', foreground: false, windowed: false });
        }
        resolve(out);
      });
    });
  }

  async function resolveIconDataUrl(match, proc) {
    const cacheKey = match.builtinIcon
      ? `builtin:${match.builtinIcon}`
      : `icon:${match.steamAppId || ''}:${(proc.path || proc.exe || '').toLowerCase()}`;
    if (iconCache.has(cacheKey)) return iconCache.get(cacheKey);
    if (iconCache.size > 80) iconCache.clear();

    let dataUrl = '';
    try {
      if (match.builtinIcon === 'minecraft' && nativeImage) {
        const mc = createMinecraftBgra(96);
        const img = nativeImage.createFromBitmap(mc.bgra, { width: mc.width, height: mc.height });
        if (!img.isEmpty()) dataUrl = 'data:image/png;base64,' + img.toPNG().toString('base64');
      }

      // 1. Prefer high-res 96x96 32-bit icon extracted straight from the game executable
      const nat = getNative();
      const targetExe = findBestIconExeInFolder(proc.path);
      if (!dataUrl && nat && targetExe && nativeImage) {
        const raw = nat.extractIcon(targetExe, 96);
        if (raw && raw.bgra && raw.width > 0 && raw.height > 0) {
          let img = nativeImage.createFromBitmap(raw.bgra, { width: raw.width, height: raw.height });
          if (!img.isEmpty()) {
            if (raw.width > 96 || raw.height > 96) {
              img = img.resize({ width: 96, height: 96, quality: 'best' });
            }
            let png = img.toPNG();
            if (png.length > 34_000) {
              png = img.resize({ width: 72, height: 72, quality: 'best' }).toPNG();
            }
            if (png.length <= 38_000) {
              dataUrl = 'data:image/png;base64,' + png.toString('base64');
            }
          }
        }
      }

      // 2. Try local Steam librarycache icon if executable icon was missing
      if (!dataUrl && match.steamAppId && nativeImage) {
        const steamIconPath = findLocalSteamIconPath(match.steamRoot, match.steamAppId);
        if (steamIconPath) {
          let img = nativeImage.createFromPath(steamIconPath);
          if (!img.isEmpty()) {
            const sz = img.getSize();
            if (sz.width > 96 || sz.height > 96) {
              img = img.resize({ width: 96, height: 96, quality: 'best' });
            }
            const jpg = img.toJPEG(88);
            if (jpg.length <= 36_000) {
              dataUrl = 'data:image/jpeg;base64,' + jpg.toString('base64');
            }
          }
        }
      }

      // 3. Fallback to Electron app.getFileIcon
      if (!dataUrl && targetExe && app?.getFileIcon) {
        const img = await app.getFileIcon(targetExe, { size: 'large' });
        if (img && !img.isEmpty()) {
          const png = img.toPNG();
          if (png.length <= 36_000) {
            dataUrl = 'data:image/png;base64,' + png.toString('base64');
          }
        }
      }
    } catch {}

    iconCache.set(cacheKey, dataUrl);
    return dataUrl;
  }

  function matchProcessToGame(proc) {
    const exeLower = String(proc.exe || '').toLowerCase();
    if (!exeLower) return null;
    const normPath = normalizeSlashes(proc.path);

    if (NON_GAME_EXES.has(exeLower)) return null;
    // 1. User custom registered games (highest priority so user overrides always win!)
    const customEntry = prefs.customGames?.[exeLower];
    if (customEntry && customEntry.name) {
      return {
        id: `custom:${exeLower}`,
        name: String(customEntry.name).slice(0, 80),
        exe: exeLower,
        priority: 150,
        isCustom: true,
      };
    }

    // 2. Minecraft on Java
    const mc = detectMinecraftJava(proc, exeLower, normPath);
    if (mc) return { ...mc, exe: exeLower };

    // 3. Curated detectable games catalog
    const catalogMatches = GAMES_BY_EXE.get(exeLower);
    if (catalogMatches) {
      for (const entry of catalogMatches) {
        if (entry.pathIncludes && (!normPath || !normPath.includes(entry.pathIncludes))) {
          continue;
        }
        return {
          id: entry.id,
          name: entry.name,
          details: entry.details || '',
          steamAppId: entry.steamAppId || '',
          builtinIcon: entry.builtinIcon || '',
          exe: exeLower,
          priority: entry.priority || 100,
        };
      }
    }

    // 4. Steam appmanifest_*.acf & PC Game Library Folders
    if (normPath) {
      const libMatch = detectLibraryFolderGame(proc, exeLower, normPath);
      if (libMatch) return { ...libMatch, exe: exeLower };
    }

    return null;
  }

  function scanNow() {
    if (!prefs.enabled) return Promise.resolve();
    if (!scanning) {
      scanning = runScan().finally(() => { scanning = null; });
    }
    return scanning;
  }

  async function updatePrefs() {
    savePrefs();
    revision++;
    if (!prefs.enabled) {
      activeStartTimes.clear();
      currentActivity = null;
      lastPublishedKey = '';
      lastSnapshotCandidates = [];
      onChange?.(null);
      return;
    }
    if (scanning) await scanning;
    await scanNow();
    if (!currentActivity) onChange?.(null);
  }

  async function runScan() {
    const version = revision;
    try {
      const nat = snapshot ? null : getNative();
      const procs = snapshot ? snapshot() : nat ? nat.snapshot() : await fallbackTasklistSnapshot();
      if (version !== revision) return;
      // Window titles and paths remain in the main process.
      const candidates = new Set();
      for (const p of procs) {
        if (p.windowed && p.exe && !isHelperBinary(p.exe, normalizeSlashes(p.path))) candidates.add(p.exe);
      }
      lastSnapshotCandidates = [...candidates].slice(0, 40).map(exe => ({ exe }));

      // Match all running games
      const disabledSet = new Set(prefs.disabledIds || []);
      const detectedById = new Map();

      for (const p of procs) {
        const m = matchProcessToGame(p);
        if (!m) continue;
        if (disabledSet.has(m.id) || disabledSet.has(m.exe)) continue;
        const score = (m.priority || 100) + (p.foreground ? 35 : 0) + (p.windowed ? 8 : 0);
        const prev = detectedById.get(m.id);
        if (!prev || score > prev.score) {
          detectedById.set(m.id, { match: m, proc: p, score });
        }
      }

      const now = Date.now();
      // Prune start times for games that are no longer running
      for (const oldId of [...activeStartTimes.keys()]) {
        if (!detectedById.has(oldId)) activeStartTimes.delete(oldId);
      }
      for (const id of detectedById.keys()) {
        if (!activeStartTimes.has(id)) activeStartTimes.set(id, now);
      }

      if (!prefs.enabled || detectedById.size === 0) {
        currentActivity = null;
      } else {
        const sorted = [...detectedById.values()].sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return (activeStartTimes.get(b.match.id) || 0) - (activeStartTimes.get(a.match.id) || 0);
        });
        const best = sorted[0];
        const startedAt = activeStartTimes.get(best.match.id) || now;
        const iconDataUrl = await resolveIconDataUrl(best.match, best.proc);
        if (version !== revision) return;
        const extraCount = Math.max(0, sorted.length - 1);

        currentActivity = {
          id: best.match.id,
          exe: best.match.exe,
          name: best.match.name.slice(0, 80),
          details: best.match.details || '',
          startedAt,
          steamAppId: best.match.steamAppId || '',
          extraCount,
          iconDataUrl: iconDataUrl || '',
        };
      }

      const nextKey = currentActivity
        ? `${currentActivity.id}|${currentActivity.name}|${currentActivity.details}|${currentActivity.startedAt}|${currentActivity.extraCount}|${currentActivity.iconDataUrl.length}`
        : '';
      if (nextKey !== lastPublishedKey) {
        lastPublishedKey = nextKey;
        if (onChange) onChange(currentActivity);
      }
    } catch (err) {
      if (log) log('WARN', 'Falha na varredura de jogos: ' + (err?.message || err));
    }
  }

  function start() {
    if (timer || process.platform !== 'win32') return;
    void scanNow();
    timer = setInterval(() => { void scanNow(); }, 5000);
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function getFullState() {
    const customList = Object.entries(prefs.customGames || {}).map(([exe, val]) => ({
      id: `custom:${exe}`,
      exe,
      name: val.name,
      addedAt: val.addedAt || 0,
      disabled: (prefs.disabledIds || []).includes(`custom:${exe}`) || (prefs.disabledIds || []).includes(exe),
    }));
    return {
      enabled: prefs.enabled !== false,
      current: currentActivity,
      candidates: lastSnapshotCandidates,
      customGames: customList,
      disabledIds: prefs.disabledIds || [],
    };
  }

  return {
    start,
    stop,
    scanNow: async () => {
      await scanNow();
      return getFullState();
    },
    getCurrent: () => currentActivity,
    getState: getFullState,
    setEnabled: async (enabled) => {
      prefs.enabled = Boolean(enabled);
      await updatePrefs();
      return getFullState();
    },
    addCustomGame: async (exe, customName) => {
      const cleanExe = String(exe || '').trim().toLowerCase();
      if (!/^[^\\/:*?"<>|]+\.exe$/.test(cleanExe) || cleanExe.length > 120 || isHelperBinary(cleanExe, '')) return getFullState();
      const cleanName = String(customName || cleanExe.replace(/\.exe$/i, '')).trim().slice(0, 80);
      if (!cleanName) return getFullState();
      prefs.customGames = { ...(prefs.customGames || {}), [cleanExe]: { name: cleanName, addedAt: Date.now() } };
      prefs.disabledIds = (prefs.disabledIds || []).filter((x) => x !== cleanExe && x !== `custom:${cleanExe}`);
      await updatePrefs();
      return getFullState();
    },
    removeCustomGame: async (exe) => {
      const cleanExe = String(exe || '').trim().toLowerCase();
      if (prefs.customGames && prefs.customGames[cleanExe]) {
        delete prefs.customGames[cleanExe];
        await updatePrefs();
      }
      return getFullState();
    },
    toggleGameDisabled: async (idOrExe, disabled) => {
      const target = String(idOrExe || '').trim();
      if (!target) return getFullState();
      const set = new Set(prefs.disabledIds || []);
      if (disabled) set.add(target);
      else set.delete(target);
      prefs.disabledIds = [...set];
      await updatePrefs();
      return getFullState();
    },
  };
}

module.exports = { createGameDetector };
