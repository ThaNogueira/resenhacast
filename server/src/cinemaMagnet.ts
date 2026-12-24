// Reprodução progressiva de Magnet Links (BitTorrent) no Cineminha.
// Usa `webtorrent` no backend para baixar sequencialmente apenas o arquivo escolhido
// e servir via HTTP Range (206) ou remux FFmpeg para todos os espectadores da chamada.

import { execFile, spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { promisify } from 'node:util';
import type { Request, Response } from 'express';

const exec = promisify(execFile);
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';

export type MagnetStatus =
  | 'idle'
  | 'metadata'
  | 'searching_peers'
  | 'preparing'
  | 'buffering'
  | 'ready'
  | 'low_buffer'
  | 'unavailable'
  | 'incompatible_format'
  | 'error';

export type MagnetFileInfo = {
  index: number;
  name: string;
  size: number;
  compatible: boolean;
  remuxable: boolean;
  mime: string;
};

export type MagnetSessionSnapshot = {
  status: MagnetStatus;
  infoHash: string;
  name: string;
  message: string;
  engineAvailable: boolean;
  peers: number;
  downloadSpeed: number; // bytes/s
  progress: number; // 0..1
  downloaded: number;
  totalSize: number;
  duration: number;
  files: MagnetFileInfo[];
  selectedFileIndex: number | null;
  starterId: string;
  updatedAt: number;
};

const SUPPORTED_EXT = new Map<string, string>([
  ['.mp4', 'video/mp4'],
  ['.m4v', 'video/mp4'],
  ['.webm', 'video/webm'],
  ['.mov', 'video/quicktime'],
  ['.mkv', 'video/x-matroska'],
  ['.avi', 'video/x-msvideo'],
]);

const BROWSER_DIRECT_EXT = new Set(['.mp4', '.m4v', '.webm']);
const REMUX_EXT = new Set(['.mkv', '.mov', '.avi']);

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
  const trackers = params
    .getAll('tr')
    .filter((tr) => /^(?:udp|https?|wss?):\/\/\S+$/i.test(tr.trim()))
    .slice(0, 16);
  return { uri: trimmed, infoHash, displayName: dn, trackers };
}

function classifyFile(name: string): { compatible: boolean; remuxable: boolean; mime: string } | null {
  const lower = name.toLowerCase();
  for (const [ext, mime] of SUPPORTED_EXT) {
    if (lower.endsWith(ext)) {
      return {
        compatible: BROWSER_DIRECT_EXT.has(ext),
        remuxable: REMUX_EXT.has(ext),
        mime,
      };
    }
  }
  return null;
}

type WebTorrentLikeFile = {
  name: string;
  path?: string;
  length: number;
  downloaded?: number;
  select: (priority?: number) => void;
  deselect: () => void;
  createReadStream: (range?: { start: number; end: number }) => NodeJS.ReadableStream;
};

type WebTorrentLikeTorrent = {
  infoHash: string;
  name?: string;
  path?: string;
  numPeers?: number;
  downloadSpeed?: number;
  progress?: number;
  downloaded?: number;
  length?: number;
  files: WebTorrentLikeFile[];
  destroy: (opts?: { destroyStore?: boolean }, cb?: () => void) => void;
  on: (event: string, cb: (...args: any[]) => void) => void;
};

type WebTorrentClientLike = {
  add: (uri: string, opts: Record<string, unknown>, cb?: (torrent: WebTorrentLikeTorrent) => void) => WebTorrentLikeTorrent;
  destroy: (cb?: () => void) => void;
  on: (event: string, cb: (...args: any[]) => void) => void;
};

type ActiveMagnet = {
  snapshot: MagnetSessionSnapshot;
  torrent?: WebTorrentLikeTorrent;
  rawFiles: WebTorrentLikeFile[];
  starterId: string;
  probedDuration?: boolean;
  timer?: NodeJS.Timeout;
};

export class MagnetManager {
  private readonly sessions = new Map<string, ActiveMagnet>();
  private client: WebTorrentClientLike | null = null;
  private engineChecked = false;
  private engineAvailable = false;

  constructor(
    private readonly onUpdate: (channelId: string, snap: MagnetSessionSnapshot | null) => void,
    private readonly tempRoot: string,
  ) {}

  private async ensureClient(): Promise<WebTorrentClientLike | null> {
    if (this.client) return this.client;
    if (this.engineChecked && !this.engineAvailable) return null;
    this.engineChecked = true;
    try {
      const mod = await import('webtorrent');
      const WebTorrent = (mod.default || mod) as new (opts?: Record<string, unknown>) => WebTorrentClientLike;
      const client = new WebTorrent({ dht: true, lsd: false });
      client.on('error', () => { /* handled per torrent */ });
      this.client = client;
      this.engineAvailable = true;
      return client;
    } catch {
      this.engineAvailable = false;
      return null;
    }
  }

  getSnapshot(channelId: string): MagnetSessionSnapshot | null {
    return this.sessions.get(channelId)?.snapshot || null;
  }

  async isEngineAvailable(): Promise<boolean> {
    return Boolean(await this.ensureClient());
  }

  private selectInternal(entry: ActiveMagnet, fileIndex: number) {
    entry.rawFiles.forEach((f, idx) => {
      try {
        if (idx === fileIndex) f.select(1);
        else f.deselect();
      } catch { /* ignore */ }
    });
    const meta = entry.snapshot.files.find((f) => f.index === fileIndex);
    if (!meta) return;
    entry.probedDuration = false;
    entry.snapshot = {
      ...entry.snapshot,
      selectedFileIndex: fileIndex,
      status: meta.compatible || meta.remuxable ? 'buffering' : 'incompatible_format',
      message: meta.compatible
        ? 'Carregando buffer inicial para reprodução direta…'
        : meta.remuxable
          ? 'Carregando buffer (contêiner será adaptado em tempo real para o navegador)…'
          : 'Formato incompatível com navegadores.',
      updatedAt: Date.now(),
    };
  }

  private async tryProbeDuration(channelId: string, entry: ActiveMagnet) {
    if (entry.probedDuration || entry.snapshot.selectedFileIndex === null) return;
    const file = entry.rawFiles[entry.snapshot.selectedFileIndex];
    if (!file?.path || (file.downloaded || 0) < 512 * 1024) return;
    entry.probedDuration = true;
    try {
      const fullPath = entry.torrent?.path ? `${entry.torrent.path}/${file.path}` : file.path;
      const { stdout } = await exec(ffprobe, [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1',
        fullPath,
      ], { timeout: 5000, windowsHide: true });
      const dur = Number(stdout.trim());
      if (this.sessions.get(channelId) === entry && Number.isFinite(dur) && dur > 0) {
        entry.snapshot = { ...entry.snapshot, duration: dur, updatedAt: Date.now() };
        this.onUpdate(channelId, entry.snapshot);
      }
    } catch {
      entry.probedDuration = false;
    }
  }

  async start(channelId: string, starterId: string, rawUri: string): Promise<MagnetSessionSnapshot> {
    const parsed = validateMagnetUri(rawUri);
    if (!parsed) throw new Error('Magnet Link inválido. Use um link contendo xt=urn:btih:...');

    this.stop(channelId);
    const client = await this.ensureClient();
    const now = Date.now();
    if (!client) {
      const snap: MagnetSessionSnapshot = {
        status: 'unavailable',
        infoHash: parsed.infoHash,
        name: parsed.displayName || parsed.infoHash.slice(0, 12),
        message: 'Motor BitTorrent (webtorrent) indisponível neste servidor.',
        engineAvailable: false,
        peers: 0,
        downloadSpeed: 0,
        progress: 0,
        downloaded: 0,
        totalSize: 0,
        duration: 0,
        files: [],
        selectedFileIndex: null,
        starterId,
        updatedAt: now,
      };
      this.sessions.set(channelId, { snapshot: snap, rawFiles: [], starterId });
      this.onUpdate(channelId, snap);
      return snap;
    }

    const snap: MagnetSessionSnapshot = {
      status: 'metadata',
      infoHash: parsed.infoHash,
      name: parsed.displayName || 'Obtendo metadados…',
      message: 'Conectando a peers/DHT para obter os metadados do torrent…',
      engineAvailable: true,
      peers: 0,
      downloadSpeed: 0,
      progress: 0,
      downloaded: 0,
      totalSize: 0,
      duration: 0,
      files: [],
      selectedFileIndex: null,
      starterId,
      updatedAt: now,
    };
    const entry: ActiveMagnet = { snapshot: snap, rawFiles: [], starterId };
    this.sessions.set(channelId, entry);
    this.onUpdate(channelId, snap);

    const torrent = client.add(parsed.uri, {
      path: `${this.tempRoot}/${channelId}-${parsed.infoHash}`,
      announce: parsed.trackers.length ? parsed.trackers : undefined,
    });

    const onReady = () => {
      if (this.sessions.get(channelId) !== entry) {
        torrent.destroy({ destroyStore: true });
        return;
      }
      // Deselect everything first so only the chosen video downloads sequentially
      torrent.files.forEach((f) => {
        try { f.deselect(); } catch { /* ignore */ }
      });
      const files: MagnetFileInfo[] = [];
      torrent.files.forEach((f, index) => {
        const info = classifyFile(f.name);
        if (info) files.push({ index, name: f.name, size: f.length, ...info });
      });
      entry.rawFiles = torrent.files;
      entry.snapshot = {
        ...entry.snapshot,
        name: torrent.name || entry.snapshot.name,
        totalSize: torrent.length || 0,
        files,
        updatedAt: Date.now(),
      };
      if (!files.length) {
        entry.snapshot.status = 'incompatible_format';
        entry.snapshot.message = 'Nenhum arquivo de vídeo suportado (.mp4, .webm, .mkv, .mov) encontrado.';
      } else if (files.length === 1) {
        this.selectInternal(entry, files[0].index);
      } else {
        entry.snapshot.status = 'preparing';
        entry.snapshot.message = 'Selecione qual arquivo de vídeo deseja reproduzir.';
      }
      this.onUpdate(channelId, entry.snapshot);
    };

    torrent.on('metadata', onReady);
    torrent.on('ready', () => {
      if (!entry.rawFiles.length) onReady();
    });

    entry.torrent = torrent;
    entry.timer = setInterval(() => {
      if (this.sessions.get(channelId) !== entry || !entry.torrent) return;
      const t = entry.torrent;
      const peers = t.numPeers || 0;
      const downloadSpeed = t.downloadSpeed || 0;
      const selIdx = entry.snapshot.selectedFileIndex;
      const selFile = selIdx !== null ? entry.rawFiles[selIdx] : null;
      const totalSize = selFile ? selFile.length : (t.length || 0);
      const downloaded = selFile ? (selFile.downloaded ?? t.downloaded ?? 0) : (t.downloaded || 0);
      const progress = totalSize > 0 ? Math.min(1, downloaded / totalSize) : (t.progress || 0);
      let status = entry.snapshot.status;
      let message = entry.snapshot.message;

      if ((status === 'metadata' || status === 'searching_peers') && !entry.rawFiles.length) {
        status = peers > 0 ? 'searching_peers' : 'metadata';
        message = peers > 0
          ? `Recebendo metadados (${peers} ${peers === 1 ? 'peer' : 'peers'})…`
          : 'Procurando peers via DHT e trackers…';
      } else if (status === 'buffering' && selFile) {
        const minBuffer = Math.min(2 * 1024 * 1024, Math.max(256 * 1024, totalSize * 0.015));
        if (downloaded >= minBuffer || progress >= 0.02) {
          status = 'ready';
          message = 'Pronto para reprodução.';
        }
      } else if (status === 'ready' && peers === 0 && progress < 1 && downloadSpeed === 0) {
        status = 'low_buffer';
        message = 'Sem peers no momento — buffer limitado.';
      } else if (status === 'low_buffer' && (peers > 0 || progress >= 1)) {
        status = 'ready';
        message = 'Pronto para reprodução.';
      }

      if (selFile && !entry.probedDuration) {
        void this.tryProbeDuration(channelId, entry);
      }

      entry.snapshot = {
        ...entry.snapshot,
        peers,
        downloadSpeed,
        progress,
        downloaded,
        totalSize,
        status,
        message,
        updatedAt: Date.now(),
      };
      this.onUpdate(channelId, entry.snapshot);
    }, 1500);
    entry.timer.unref?.();

    torrent.on('error', (err: unknown) => {
      if (this.sessions.get(channelId) !== entry) return;
      entry.snapshot = {
        ...entry.snapshot,
        status: 'error',
        message: err instanceof Error ? err.message : 'Erro ao processar o Magnet Link.',
        updatedAt: Date.now(),
      };
      this.onUpdate(channelId, entry.snapshot);
    });

    return snap;
  }

  selectFile(channelId: string, fileIndex: number): MagnetSessionSnapshot | null {
    const entry = this.sessions.get(channelId);
    if (!entry) return null;
    const file = entry.snapshot.files.find((f) => f.index === fileIndex);
    if (!file) return null;
    this.selectInternal(entry, fileIndex);
    this.onUpdate(channelId, entry.snapshot);
    return entry.snapshot;
  }

  setDuration(channelId: string, duration: number) {
    const entry = this.sessions.get(channelId);
    if (!entry || !Number.isFinite(duration) || duration <= 0) return;
    if (Math.abs(entry.snapshot.duration - duration) > 1) {
      entry.snapshot = { ...entry.snapshot, duration, updatedAt: Date.now() };
      this.onUpdate(channelId, entry.snapshot);
    }
  }

  streamSelected(channelId: string, req: Request, res: Response): boolean {
    const entry = this.sessions.get(channelId);
    if (!entry || entry.snapshot.selectedFileIndex === null) return false;
    const idx = entry.snapshot.selectedFileIndex;
    const meta = entry.snapshot.files.find((f) => f.index === idx);
    const file = entry.rawFiles[idx];
    if (!meta || !file) return false;

    // For containers browsers can't play natively (e.g. MKV/AVI), remux on-the-fly to fragmented MP4 via FFmpeg
    if (!meta.compatible && meta.remuxable) {
      res.set({
        'Content-Type': 'video/mp4',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      const input = file.createReadStream();
      const proc = spawn(ffmpeg, [
        '-nostdin', '-v', 'error',
        '-i', 'pipe:0',
        '-map', '0:v:0', '-map', '0:a:0?',
        '-c:v', 'copy',
        '-c:a', 'aac', '-ac', '2', '-b:a', '128k',
        '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
        '-f', 'mp4',
        'pipe:1',
      ], { windowsHide: true });
      input.on('error', () => { try { proc.kill('SIGKILL'); } catch {} });
      input.pipe(proc.stdin);
      proc.stdout.pipe(res);
      req.on('close', () => {
        if ('destroy' in input && typeof input.destroy === 'function') input.destroy();
        try { proc.kill('SIGKILL'); } catch {}
      });
      return true;
    }

    const total = file.length;
    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
      if (!m) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return true;
      }
      const start = m[1] ? Number(m[1]) : 0;
      const end = m[2] ? Math.min(total - 1, Number(m[2])) : Math.min(total - 1, start + 4 * 1024 * 1024 - 1);
      if (start >= total || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return true;
      }
      res.status(206).set({
        'Content-Type': meta.mime,
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': String(end - start + 1),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      const stream = file.createReadStream({ start, end });
      req.on('close', () => {
        if ('destroy' in stream && typeof stream.destroy === 'function') stream.destroy();
      });
      stream.pipe(res);
      return true;
    }

    res.set({
      'Content-Type': meta.mime,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(total),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    const stream = file.createReadStream();
    req.on('close', () => {
      if ('destroy' in stream && typeof stream.destroy === 'function') stream.destroy();
    });
    stream.pipe(res);
    return true;
  }

  stop(channelId: string) {
    const entry = this.sessions.get(channelId);
    if (!entry) return;
    this.sessions.delete(channelId);
    if (entry.timer) clearInterval(entry.timer);
    const dir = entry.torrent?.path;
    if (entry.torrent) {
      try { entry.torrent.destroy({ destroyStore: true }); } catch { /* ignore */ }
    }
    if (dir) void rm(dir, { recursive: true, force: true }).catch(() => {});
    this.onUpdate(channelId, null);
    if (this.sessions.size === 0 && this.client) {
      const c = this.client;
      this.client = null;
      try { c.destroy(); } catch { /* ignore */ }
    }
  }

  destroy() {
    for (const channelId of [...this.sessions.keys()]) this.stop(channelId);
    if (this.client) {
      const c = this.client;
      this.client = null;
      try { c.destroy(); } catch { /* ignore */ }
    }
  }
}
