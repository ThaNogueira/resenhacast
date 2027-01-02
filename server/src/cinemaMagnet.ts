// Gerenciador de sessões Magnet Link no servidor principal.
// Delega WebTorrent e transcodificação/remux HLS a `cinemaMagnetWorker.js` em processo filho isolado.
// Suporta cópia local temporária (TTL 6h) e promoção automática para cópia permanente no Cineminha.

import { fork, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Request, Response } from 'express';
import { matchSubtitleToVideo, type SubtitleTrackMeta } from './cinemaSubtitles.js';

export type MagnetStatus =
  | 'idle'
  | 'metadata'
  | 'searching_peers'
  | 'preparing'
  | 'buffering'
  | 'downloading'
  | 'importing'
  | 'completed'
  | 'ready'
  | 'low_buffer'
  | 'unavailable'
  | 'incompatible_format'
  | 'error';

export type MagnetStorageMode = 'temp' | 'permanent';
export type MagnetQuality = '480' | '720' | '1080';

export type MagnetFileInfo = {
  index: number;
  name: string;
  relativePath: string;
  size: number;
  ext: string;
  compatible: boolean;
  remuxable: boolean;
  mime: string;
  buffered?: boolean;
};

export type CachedTorrentSummary = {
  infoHash: string;
  uri: string;
  name: string;
  selectedFileName: string;
  selectedFileIndex: number | null;
  progress: number;
  downloaded: number;
  totalSize: number;
  storageMode: MagnetStorageMode;
  active: boolean;
  updatedAt: number;
  expiresAt: number;
};

export type MagnetSubFileInfo = {
  index: number;
  name: string;
  relativePath: string;
  size: number;
};

export type MagnetAudioTrack = {
  index: number;
  streamIndex: number;
  language: string;
  title: string;
  codec: string;
};

export type MagnetEmbeddedSub = {
  index: number;
  streamIndex: number;
  language: string;
  title: string;
  codec: string;
};

export type MagnetSessionSnapshot = {
  status: MagnetStatus;
  infoHash: string;
  name: string;
  message: string;
  engineAvailable: boolean;
  storageMode: MagnetStorageMode;
  quality: MagnetQuality;
  peers: number;
  downloadSpeed: number;
  progress: number;
  downloaded: number;
  totalSize: number;
  duration: number;
  playbackMode: 'direct' | 'hls';
  seekSeq?: number;
  hlsRevision: number;
  hlsTag?: string;
  hlsBaseOffset: number;
  hlsFinished?: boolean;
  readySeconds: number;
  readyForRoom: boolean;
  selectedAudioIndex: number;
  audioTracks: MagnetAudioTrack[];
  embeddedSubs: MagnetEmbeddedSub[];
  torrentSubs: MagnetSubFileInfo[];
  files: MagnetFileInfo[];
  selectedFileIndex: number | null;
  selectedFilePath?: string;
  downloadComplete: boolean;
  permanentVideoId?: string | null;
  permanentSaving?: boolean;
  targetFolderId?: string | null;
  starterId: string;
  updatedAt: number;
};

const DEFAULT_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce',
  'wss://tracker.openwebtorrent.com',
];

const TEMP_TTL_MS = 6 * 3600 * 1000; // 6 hours local temp retention

export function validateMagnetUri(raw: unknown): {
  uri: string;
  infoHash: string;
  displayName: string;
  trackers: string[];
} | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.toLowerCase().startsWith('magnet:?') || trimmed.length > 4096) return null;
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(trimmed.slice('magnet:?'.length));
  } catch {
    return null;
  }
  const xtValues = params.getAll('xt');
  let infoHash = '';
  for (const xt of xtValues) {
    const m = /^urn:btih:([a-fA-F0-9]{40}|[A-Za-z2-7]{32})$/.exec(xt.trim());
    if (m) {
      infoHash = m[1].toLowerCase();
      break;
    }
  }
  if (!infoHash) return null;
  const dn = (params.get('dn') || '').replace(/[\r\n\x00-\x1f\x7f]/g, ' ').trim().slice(0, 180);
  const provided = params
    .getAll('tr')
    .filter((tr) => /^(?:udp|https?|wss?):\/\/\S+$/i.test(tr.trim()))
    .slice(0, 12);
  const trackers = [...new Set([...provided, ...DEFAULT_TRACKERS])].slice(0, 16);
  return { uri: trimmed, infoHash, displayName: dn, trackers };
}

type ActiveMagnet = {
  snapshot: MagnetSessionSnapshot;
  uri: string;
  worker: ChildProcess;
  port: number;
  cacheDir: string;
  seekSeq: number;
  stopping?: boolean;
  permanentTriggered?: boolean;
};

const workerFile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cinemaMagnetWorker.js');

export class MagnetManager {
  private readonly sessions = new Map<string, ActiveMagnet>();
  private readonly metaQueues = new Map<string, Promise<void>>();
  private readonly sweepTimer: NodeJS.Timeout;

  constructor(
    private readonly onUpdate: (channelId: string, snap: MagnetSessionSnapshot | null) => void,
    private readonly cacheRoot: string,
    private readonly onPromotePermanent?: (channelId: string, snap: MagnetSessionSnapshot, localFilePath: string) => Promise<string | null>,
  ) {
    mkdirSync(this.cacheRoot, { recursive: true, mode: 0o700 });
    this.sweepTimer = setInterval(() => void this.cleanExpiredCache(), 30 * 60 * 1000);
    this.sweepTimer.unref?.();
    setImmediate(() => void this.cleanExpiredCache());
  }

  getSnapshot(channelId: string): MagnetSessionSnapshot | null {
    return this.sessions.get(channelId)?.snapshot || null;
  }

  getUri(channelId: string): string | null {
    return this.sessions.get(channelId)?.uri || null;
  }

  listAvailableSubtitles(channelId: string): SubtitleTrackMeta[] {
    const snap = this.sessions.get(channelId)?.snapshot;
    if (!snap) return [];
    const out: SubtitleTrackMeta[] = [];
    for (const s of snap.embeddedSubs) {
      out.push({
        id: `emb_${s.index}`,
        label: s.title || s.language || `Legenda ${s.index + 1}`,
        language: s.language || '',
        source: 'embedded',
        url: `/api/cinema/${channelId}/magnet/sub/emb_${s.index}.vtt`,
      });
    }
    const selFile = snap.files.find((f) => f.index === snap.selectedFileIndex);
    const selPath = selFile ? (selFile.relativePath || selFile.name) : '';
    for (const s of snap.torrentSubs) {
      if (selPath && !matchSubtitleToVideo(selPath, s.relativePath || s.name, snap.files.length)) {
        continue;
      }
      out.push({
        id: `tor_${s.index}`,
        label: `${path.basename(s.name)} (Torrent)`,
        language: '',
        source: 'torrent',
        url: `/api/cinema/${channelId}/magnet/sub/tor_${s.index}.vtt`,
      });
    }
    return out;
  }

  async isEngineAvailable(): Promise<boolean> {
    try {
      await import('webtorrent');
      return true;
    } catch {
      return false;
    }
  }

  private touchMeta(
    cacheDir: string,
    info: {
      infoHash?: string;
      uri?: string;
      name?: string;
      selectedFileName?: string;
      selectedFileIndex?: number | null;
      progress?: number;
      downloaded?: number;
      totalSize?: number;
      storageMode: MagnetStorageMode;
    },
  ): Promise<void> {
    const prevChain = this.metaQueues.get(cacheDir) || Promise.resolve();
    const next = prevChain.then(async () => {
      try {
        await mkdir(cacheDir, { recursive: true, mode: 0o700 });
        let prev: Record<string, any> = {};
        try {
          prev = JSON.parse(await readFile(path.join(cacheDir, '.rc-cache.json'), 'utf8'));
        } catch {}
        const merged = {
          ...prev,
          ...info,
          uri: info.uri || prev.uri || '',
          updatedAt: Date.now(),
          expiresAt: Date.now() + TEMP_TTL_MS,
        };
        const tmpFile = path.join(cacheDir, `.rc-cache.${process.pid}.${Date.now()}.tmp`);
        await writeFile(tmpFile, JSON.stringify(merged), 'utf8');
        const { rename } = await import('node:fs/promises');
        await rename(tmpFile, path.join(cacheDir, '.rc-cache.json')).catch(async () => {
          await writeFile(path.join(cacheDir, '.rc-cache.json'), JSON.stringify(merged), 'utf8');
          await rm(tmpFile, { force: true }).catch(() => {});
        });
      } catch { /* ignore */ }
    });
    this.metaQueues.set(cacheDir, next);
    return next;
  }

  async listCachedTorrents(channelId?: string): Promise<CachedTorrentSummary[]> {
    const out: CachedTorrentSummary[] = [];
    const activeEntry = channelId ? this.sessions.get(channelId) : undefined;
    const activeHash = activeEntry?.snapshot.storageMode === 'temp' ? activeEntry.snapshot.infoHash : undefined;
    try {
      const entries = await readdir(this.cacheRoot, { withFileTypes: true });
      const now = Date.now();
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const dir = path.join(this.cacheRoot, ent.name);
        try {
          const parsed = JSON.parse(await readFile(path.join(dir, '.rc-cache.json'), 'utf8'));
          if (parsed.storageMode === 'permanent') continue;
          if (typeof parsed.expiresAt === 'number' && parsed.expiresAt <= now && ent.name !== activeHash) continue;
          if (!parsed.uri) continue;
          out.push({
            infoHash: parsed.infoHash || ent.name,
            uri: parsed.uri,
            name: parsed.name || ent.name.slice(0, 12),
            selectedFileName: parsed.selectedFileName || '',
            selectedFileIndex: typeof parsed.selectedFileIndex === 'number' ? parsed.selectedFileIndex : null,
            progress: Number(parsed.progress) || 0,
            downloaded: Number(parsed.downloaded) || 0,
            totalSize: Number(parsed.totalSize) || 0,
            storageMode: 'temp',
            active: ent.name === activeHash,
            updatedAt: Number(parsed.updatedAt) || 0,
            expiresAt: Number(parsed.expiresAt) || 0,
          });
        } catch { /* ignore invalid cache dirs */ }
      }
    } catch { /* ignore */ }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async deleteCachedTorrent(channelId: string, infoHash: string) {
    const clean = infoHash.toLowerCase().replace(/[^a-f0-9a-z]/g, '');
    if (!clean) return;
    const active = this.sessions.get(channelId);
    if (active && active.snapshot.infoHash === clean) {
      this.stop(channelId, false);
    }
    await rm(path.join(this.cacheRoot, clean), { recursive: true, force: true }).catch(() => {});
  }

  async wipeAllCache() {
    const activePermanentDirs = new Set<string>();
    for (const [ch, entry] of [...this.sessions.entries()]) {
      if (entry.snapshot.storageMode === 'permanent') {
        activePermanentDirs.add(path.resolve(entry.cacheDir));
      } else {
        this.stop(ch, false, true);
      }
    }
    try {
      const entries = await readdir(this.cacheRoot, { withFileTypes: true });
      for (const ent of entries) {
        const full = path.resolve(this.cacheRoot, ent.name);
        if (activePermanentDirs.has(full)) continue;
        await rm(full, { recursive: true, force: true }).catch(() => {});
      }
    } catch { /* ignore */ }
  }

  async cleanExpiredCache() {
    try {
      const entries = await readdir(this.cacheRoot, { withFileTypes: true });
      const activeDirs = new Set([...this.sessions.values()].map((s) => path.resolve(s.cacheDir)));
      const now = Date.now();
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const dir = path.resolve(this.cacheRoot, ent.name);
        if (activeDirs.has(dir)) continue;
        try {
          const raw = await readFile(path.join(dir, '.rc-cache.json'), 'utf8');
          const parsed = JSON.parse(raw);
          if (typeof parsed.expiresAt === 'number' && parsed.expiresAt > now) continue;
        } catch { /* no valid metadata -> expire old folders > 6h */ }
        await rm(dir, { recursive: true, force: true }).catch(() => {});
      }
    } catch { /* ignore */ }
  }

  async start(
    channelId: string,
    starterId: string,
    rawUri: string,
    options?: { storageMode?: MagnetStorageMode; quality?: MagnetQuality; targetFolderId?: string | null },
  ): Promise<MagnetSessionSnapshot> {
    const parsed = validateMagnetUri(rawUri);
    if (!parsed) throw new Error('Magnet Link inválido. Use um link contendo xt=urn:btih:...');

    const storageMode: MagnetStorageMode = options?.storageMode === 'permanent' ? 'permanent' : 'temp';
    const quality: MagnetQuality = options?.quality === '480' || options?.quality === '1080' ? options.quality : '720';
    const targetFolderId = typeof options?.targetFolderId === 'string' && options.targetFolderId.trim() ? options.targetFolderId.trim() : null;

    this.stop(channelId, true, true);
    const now = Date.now();
    const available = await this.isEngineAvailable();
    if (!available) {
      const snap: MagnetSessionSnapshot = {
        status: 'unavailable',
        infoHash: parsed.infoHash,
        name: parsed.displayName || parsed.infoHash.slice(0, 12),
        message: 'Motor BitTorrent (webtorrent) indisponível neste servidor.',
        engineAvailable: false,
        storageMode,
        quality,
        peers: 0,
        downloadSpeed: 0,
        progress: 0,
        downloaded: 0,
        totalSize: 0,
        duration: 0,
        playbackMode: 'hls',
        hlsRevision: 0,
        hlsBaseOffset: 0,
        readySeconds: 0,
        readyForRoom: false,
        selectedAudioIndex: 0,
        audioTracks: [],
        embeddedSubs: [],
        torrentSubs: [],
        files: [],
        selectedFileIndex: null,
        downloadComplete: false,
        targetFolderId,
        starterId,
        updatedAt: now,
      };
      this.onUpdate(channelId, snap);
      return snap;
    }

    const cacheDir = storageMode === 'permanent'
      ? path.join(this.cacheRoot, `_dl_${parsed.infoHash}_${now.toString(36)}`)
      : path.join(this.cacheRoot, parsed.infoHash);
    if (storageMode === 'temp') {
      await this.touchMeta(cacheDir, {
        infoHash: parsed.infoHash,
        uri: parsed.uri,
        name: parsed.displayName || parsed.infoHash.slice(0, 12),
        storageMode,
      });
    } else {
      await mkdir(cacheDir, { recursive: true, mode: 0o700 });
    }

    const initialSnap: MagnetSessionSnapshot = {
      status: 'metadata',
      infoHash: parsed.infoHash,
      name: parsed.displayName || 'Obtendo metadados…',
      message: storageMode === 'permanent'
        ? 'Conectando ao torrent para preparar download no servidor…'
        : 'Conectando ao torrent e obtendo lista de pastas…',
      engineAvailable: true,
      storageMode,
      quality,
      peers: 0,
      downloadSpeed: 0,
      progress: 0,
      downloaded: 0,
      totalSize: 0,
      duration: 0,
      playbackMode: 'hls',
      hlsRevision: 0,
      hlsTag: '',
      hlsBaseOffset: 0,
      readySeconds: 0,
      readyForRoom: false,
      selectedAudioIndex: 0,
      audioTracks: [],
      embeddedSubs: [],
      torrentSubs: [],
      files: [],
      selectedFileIndex: null,
      downloadComplete: false,
      targetFolderId,
      starterId,
      updatedAt: now,
    };

    const worker = fork(
      workerFile,
      [
        channelId,
        parsed.infoHash,
        cacheDir,
        starterId,
        encodeURIComponent(parsed.uri),
        encodeURIComponent(JSON.stringify(parsed.trackers)),
        storageMode,
        quality,
      ],
      { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] },
    );

    const entry: ActiveMagnet = { snapshot: initialSnap, uri: parsed.uri, worker, port: 0, cacheDir, seekSeq: 0 };
    this.sessions.set(channelId, entry);
    this.onUpdate(channelId, initialSnap);

    worker.stderr?.on('data', (chunk) => {
      const msg = String(chunk || '').trim();
      if (msg) console.warn('[cinema-magnet-worker]', msg.slice(-800));
    });

    worker.on('message', (msg: any) => {
      if (this.sessions.get(channelId) !== entry) return;
      if (msg?.type === 'state' && msg.snapshot) {
        if (typeof msg.port === 'number' && msg.port > 0) entry.port = msg.port;
        if ((msg.snapshot.seekSeq || 0) < entry.seekSeq) return; // Drop pre-seek stale tick
        const prev = entry.snapshot;
        const duration = prev.duration > 0 && !(msg.snapshot.duration > 0) ? prev.duration : (msg.snapshot.duration || 0);
        entry.snapshot = {
          ...msg.snapshot,
          duration,
          targetFolderId: prev.targetFolderId ?? null,
          permanentVideoId: prev.permanentVideoId ?? null,
          permanentSaving: prev.permanentSaving ?? false,
          status: prev.permanentVideoId ? 'completed' : prev.permanentSaving ? 'importing' : msg.snapshot.status,
          name: prev.name !== 'Obtendo metadados…' && !msg.snapshot.name ? prev.name : (msg.snapshot.name || parsed.displayName || 'Obtendo metadados…'),
        };

        // Trigger permanent import into Cineminha library as soon as download completes
        if (
          entry.snapshot.storageMode === 'permanent' &&
          entry.snapshot.downloadComplete &&
          entry.snapshot.selectedFilePath &&
          !entry.permanentTriggered &&
          this.onPromotePermanent
        ) {
          entry.permanentTriggered = true;
          entry.snapshot.permanentSaving = true;
          entry.snapshot.status = 'importing';
          entry.snapshot.message = 'Download concluído! Salvando na biblioteca do servidor…';
          const filePath = entry.snapshot.selectedFilePath;
          const snapCopy = entry.snapshot;
          void this.onPromotePermanent(channelId, snapCopy, filePath)
            .then((videoId) => {
              if (this.sessions.get(channelId) === entry) {
                entry.snapshot = {
                  ...entry.snapshot,
                  permanentSaving: false,
                  permanentVideoId: videoId,
                  status: videoId ? 'completed' : 'error',
                  message: videoId
                    ? 'Filme baixado e adicionado à biblioteca do servidor!'
                    : 'Download concluído, mas não havia espaço suficiente na biblioteca do servidor.',
                };
                this.onUpdate(channelId, entry.snapshot);
                // Clean up temporary download folder once safely linked/copied into library
                if (videoId && entry.cacheDir.includes('_dl_')) {
                  entry.stopping = true;
                  try { entry.worker.send({ type: 'stop', preserveCache: false }); } catch {}
                  setTimeout(() => {
                    try { if (!entry.worker.killed) entry.worker.kill('SIGKILL'); } catch {}
                    void rm(entry.cacheDir, { recursive: true, force: true }).catch(() => {});
                  }, 1200).unref?.();
                }
              }
            })
            .catch(() => {
              if (this.sessions.get(channelId) === entry) {
                entry.snapshot = {
                  ...entry.snapshot,
                  permanentSaving: false,
                  status: 'error',
                  message: 'Falha ao importar o arquivo baixado para a biblioteca.',
                };
                this.onUpdate(channelId, entry.snapshot);
              }
            });
        }

        this.onUpdate(channelId, entry.snapshot);
        if (entry.snapshot.storageMode === 'temp' && entry.snapshot.name && (Math.random() < 0.25 || entry.snapshot.downloadComplete)) {
          const sf = entry.snapshot.files.find((f) => f.index === entry.snapshot.selectedFileIndex);
          void this.touchMeta(entry.cacheDir, {
            infoHash: entry.snapshot.infoHash,
            uri: entry.uri,
            name: entry.snapshot.name,
            selectedFileName: sf?.name || '',
            selectedFileIndex: entry.snapshot.selectedFileIndex,
            progress: entry.snapshot.progress,
            downloaded: entry.snapshot.downloaded,
            totalSize: entry.snapshot.totalSize,
            storageMode: 'temp',
          });
        }
      }
    });

    worker.on('exit', (code, signal) => {
      if (this.sessions.get(channelId) !== entry) return;
      if (entry.stopping) return;
      entry.snapshot = {
        ...entry.snapshot,
        status: 'error',
        message: `Leitor torrent encerrado (${signal || code || 'erro'}). Tente outro link.`,
        updatedAt: Date.now(),
      };
      this.onUpdate(channelId, entry.snapshot);
    });

    return initialSnap;
  }

  selectFile(channelId: string, fileIndex: number): MagnetSessionSnapshot | null {
    const entry = this.sessions.get(channelId);
    if (!entry) return null;
    const file = entry.snapshot.files.find((f) => f.index === fileIndex);
    if (!file) return null;
    entry.permanentTriggered = false;
    entry.snapshot = {
      ...entry.snapshot,
      selectedFileIndex: fileIndex,
      seekSeq: ++entry.seekSeq,
      hlsTag: '',
      hlsBaseOffset: 0,
      hlsFinished: false,
      readyForRoom: false,
      readySeconds: 0,
      permanentVideoId: null,
      permanentSaving: false,
      status: file.compatible || file.remuxable
        ? (entry.snapshot.storageMode === 'permanent' ? 'downloading' : 'buffering')
        : 'incompatible_format',
      updatedAt: Date.now(),
    };
    if (entry.snapshot.storageMode === 'temp') {
      void this.touchMeta(entry.cacheDir, {
        infoHash: entry.snapshot.infoHash,
        uri: entry.uri,
        name: entry.snapshot.name,
        selectedFileName: file.name,
        selectedFileIndex: fileIndex,
        storageMode: 'temp',
      });
    }
    try { entry.worker.send({ type: 'select', index: fileIndex, seekSeq: entry.seekSeq }); } catch {}
    this.onUpdate(channelId, entry.snapshot);
    return entry.snapshot;
  }

  updateMode(
    channelId: string,
    patch: { storageMode?: MagnetStorageMode; quality?: MagnetQuality; audioIndex?: number; resumeAt?: number; targetFolderId?: string | null },
  ): MagnetSessionSnapshot | null {
    const entry = this.sessions.get(channelId);
    if (!entry) return null;
    const prevMode = entry.snapshot.storageMode;
    if (patch.storageMode) entry.snapshot = { ...entry.snapshot, storageMode: patch.storageMode };
    if (patch.quality) entry.snapshot = { ...entry.snapshot, quality: patch.quality };
    if (patch.targetFolderId !== undefined) {
      entry.snapshot = { ...entry.snapshot, targetFolderId: patch.targetFolderId || null };
    }
    if (typeof patch.audioIndex === 'number') entry.snapshot = { ...entry.snapshot, selectedAudioIndex: patch.audioIndex };
    if (entry.snapshot.storageMode === 'temp') {
      void this.touchMeta(entry.cacheDir, { storageMode: 'temp' });
    }
    try { entry.worker.send({ type: 'mode', ...patch }); } catch {}

    // If user switched to permanent AFTER file already finished downloading, promote right away!
    if (
      prevMode !== 'permanent' &&
      entry.snapshot.storageMode === 'permanent' &&
      entry.snapshot.downloadComplete &&
      entry.snapshot.selectedFilePath &&
      !entry.permanentTriggered &&
      this.onPromotePermanent
    ) {
      entry.permanentTriggered = true;
      entry.snapshot.permanentSaving = true;
      const fp = entry.snapshot.selectedFilePath;
      const sc = entry.snapshot;
      void this.onPromotePermanent(channelId, sc, fp).then((vid) => {
        if (this.sessions.get(channelId) === entry) {
          entry.snapshot = { ...entry.snapshot, permanentSaving: false, permanentVideoId: vid };
          this.onUpdate(channelId, entry.snapshot);
        }
      });
    }

    this.onUpdate(channelId, entry.snapshot);
    return entry.snapshot;
  }

  /**
   * Garante seek em HLS/remux: se a posição solicitada ainda não foi codificada no cache HLS,
   * reinicia o pipeline em `targetSec` e retorna `true` para que o relógio aguarde o novo buffer.
   */
  requestSeek(channelId: string, targetSec: number): boolean {
    const entry = this.sessions.get(channelId);
    if (!entry || entry.snapshot.playbackMode !== 'hls') return false;
    const { hlsBaseOffset, readySeconds, hlsFinished } = entry.snapshot;
    const maxEncoded = hlsBaseOffset + readySeconds;
    if (targetSec >= hlsBaseOffset && (hlsFinished || targetSec <= maxEncoded - 2)) {
      return false; // Already encoded on disk -> instant seek
    }
    const nextSeq = ++entry.seekSeq;
    entry.snapshot = {
      ...entry.snapshot,
      seekSeq: nextSeq,
      readyForRoom: false,
      readySeconds: 0,
      hlsTag: '',
      hlsBaseOffset: Math.max(0, Math.floor(targetSec)),
      hlsFinished: false,
      status: 'buffering',
      updatedAt: Date.now(),
    };
    try { entry.worker.send({ type: 'seek', seconds: targetSec, seekSeq: nextSeq }); } catch {}
    return true;
  }

  setDuration(channelId: string, duration: number) {
    const entry = this.sessions.get(channelId);
    if (!entry || !Number.isFinite(duration) || duration <= 0) return;
    if (Math.abs(entry.snapshot.duration - duration) > 1) {
      entry.snapshot = { ...entry.snapshot, duration, updatedAt: Date.now() };
      this.onUpdate(channelId, entry.snapshot);
    }
  }

  private proxyWorker(entry: ActiveMagnet, upstreamPath: string, req: Request, res: Response): boolean {
    if (!entry.port) return false;
    const headers: Record<string, string> = {};
    if (typeof req.headers.range === 'string') headers.range = req.headers.range;
    const proxyReq = http.request(
      { host: '127.0.0.1', port: entry.port, path: upstreamPath, method: 'GET', headers },
      (upstream) => {
        res.status(upstream.statusCode || 200);
        for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control', 'x-content-type-options']) {
          const val = upstream.headers[h];
          if (val) res.setHeader(h, val);
        }
        upstream.pipe(res);
      },
    );
    proxyReq.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.destroy();
    });
    req.on('close', () => proxyReq.destroy());
    proxyReq.end();
    return true;
  }

  streamSelected(channelId: string, req: Request, res: Response): boolean {
    const entry = this.sessions.get(channelId);
    if (!entry || !entry.port || entry.snapshot.selectedFileIndex === null) return false;
    return this.proxyWorker(entry, '/stream', req, res);
  }

  proxyHls(channelId: string, fileName: string, req: Request, res: Response, tag?: string): boolean {
    const entry = this.sessions.get(channelId);
    if (!entry || !entry.port) return false;
    if (tag && entry.snapshot.hlsTag && tag !== entry.snapshot.hlsTag) return false;
    return this.proxyWorker(entry, `/hls/${encodeURIComponent(fileName)}`, req, res);
  }

  proxySubtitle(channelId: string, subKey: string, req: Request, res: Response): boolean {
    const entry = this.sessions.get(channelId);
    if (!entry || !entry.port) return false;
    return this.proxyWorker(entry, `/sub/${encodeURIComponent(subKey)}`, req, res);
  }

  stop(channelId: string, preserveTemp = true, includePermanent = true) {
    const entry = this.sessions.get(channelId);
    if (!entry) return;
    if (!includePermanent && entry.snapshot.storageMode === 'permanent') return;
    entry.stopping = true;
    this.sessions.delete(channelId);
    const preserve = preserveTemp && entry.snapshot.storageMode === 'temp';
    if (preserve) {
      const sf = entry.snapshot.files.find((f) => f.index === entry.snapshot.selectedFileIndex);
      void this.touchMeta(entry.cacheDir, {
        infoHash: entry.snapshot.infoHash,
        uri: entry.uri,
        name: entry.snapshot.name,
        selectedFileName: sf?.name || '',
        selectedFileIndex: entry.snapshot.selectedFileIndex,
        progress: entry.snapshot.progress,
        downloaded: entry.snapshot.downloaded,
        totalSize: entry.snapshot.totalSize,
        storageMode: 'temp',
      });
    }
    try { entry.worker.send({ type: 'stop', preserveCache: preserve }); } catch {}
    setTimeout(() => {
      try { if (!entry.worker.killed) entry.worker.kill('SIGKILL'); } catch {}
    }, 1200).unref?.();
    if (!preserve) {
      void rm(entry.cacheDir, { recursive: true, force: true }).catch(() => {});
    }
    this.onUpdate(channelId, null);
  }

  destroy() {
    clearInterval(this.sweepTimer);
    for (const channelId of [...this.sessions.keys()]) this.stop(channelId, true, true);
  }
}
