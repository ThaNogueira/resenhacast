// Suporte a reprodução progressiva de Magnet Links (BitTorrent) no Cineminha.
// Usa carregamento dinâmico de `webtorrent` quando instalado no ambiente de produção
// e expõe claramente a indisponibilidade do motor quando ausente — sem mocks nem downloads falsos.

import type { Request, Response } from 'express';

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
  files: MagnetFileInfo[];
  selectedFileIndex: number | null;
  updatedAt: number;
};

const SUPPORTED_EXT = new Map<string, string>([
  ['.mp4', 'video/mp4'],
  ['.m4v', 'video/mp4'],
  ['.webm', 'video/webm'],
  ['.mov', 'video/quicktime'],
  ['.mkv', 'video/x-matroska'],
]);

const BROWSER_DIRECT_EXT = new Set(['.mp4', '.m4v', '.webm']);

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

function classifyFile(name: string): { compatible: boolean; mime: string } | null {
  const lower = name.toLowerCase();
  for (const [ext, mime] of SUPPORTED_EXT) {
    if (lower.endsWith(ext)) {
      return { compatible: BROWSER_DIRECT_EXT.has(ext), mime };
    }
  }
  return null;
}

type WebTorrentLikeFile = {
  name: string;
  length: number;
  downloaded?: number;
  createReadStream: (range?: { start: number; end: number }) => NodeJS.ReadableStream;
};

type WebTorrentLikeTorrent = {
  infoHash: string;
  name?: string;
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
  add: (uri: string, opts: Record<string, unknown>, cb: (torrent: WebTorrentLikeTorrent) => void) => WebTorrentLikeTorrent;
  destroy: (cb?: () => void) => void;
  on: (event: string, cb: (...args: any[]) => void) => void;
};

type ActiveMagnet = {
  snapshot: MagnetSessionSnapshot;
  torrent?: WebTorrentLikeTorrent;
  rawFiles: WebTorrentLikeFile[];
  starterId: string;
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
      // Dynamic import keeps `webtorrent` strictly optional so the server builds and runs cleanly without it.
      const mod = await import(/* @vite-ignore */ 'webtorrent' as string);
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
        message: 'Motor BitTorrent (pacote opcional webtorrent) não instalado neste servidor. Consulte docs/MAGNET-LINKS.md para habilitar reprodução progressiva.',
        engineAvailable: false,
        peers: 0,
        downloadSpeed: 0,
        progress: 0,
        downloaded: 0,
        totalSize: 0,
        files: [],
        selectedFileIndex: null,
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
      message: 'Conectando a peers para obter os metadados do torrent…',
      engineAvailable: true,
      peers: 0,
      downloadSpeed: 0,
      progress: 0,
      downloaded: 0,
      totalSize: 0,
      files: [],
      selectedFileIndex: null,
      updatedAt: now,
    };
    const entry: ActiveMagnet = { snapshot: snap, rawFiles: [], starterId };
    this.sessions.set(channelId, entry);
    this.onUpdate(channelId, snap);

    const torrent = client.add(parsed.uri, { path: this.tempRoot }, (readyTorrent) => {
      if (this.sessions.get(channelId) !== entry) {
        readyTorrent.destroy({ destroyStore: true });
        return;
      }
      const files: MagnetFileInfo[] = [];
      readyTorrent.files.forEach((f, index) => {
        const info = classifyFile(f.name);
        if (info) files.push({ index, name: f.name, size: f.length, ...info });
      });
      entry.rawFiles = readyTorrent.files;
      entry.snapshot = {
        ...entry.snapshot,
        name: readyTorrent.name || entry.snapshot.name,
        totalSize: readyTorrent.length || 0,
        files,
        selectedFileIndex: files.length === 1 ? files[0].index : null,
        status: !files.length
          ? 'incompatible_format'
          : files.length === 1
            ? (files[0].compatible ? 'buffering' : 'incompatible_format')
            : 'preparing',
        message: !files.length
          ? 'Nenhum arquivo de vídeo encontrado neste torrent.'
          : files.length === 1
            ? (files[0].compatible ? 'Carregando buffer inicial…' : 'Formato requer remux/transcodificação (ex.: MKV). Prefira MP4 (H.264/AAC) ou WebM.')
            : 'Selecione qual arquivo de vídeo deseja reproduzir.',
        updatedAt: Date.now(),
      };
      this.onUpdate(channelId, entry.snapshot);
    });

    entry.torrent = torrent;
    entry.timer = setInterval(() => {
      if (this.sessions.get(channelId) !== entry || !entry.torrent) return;
      const t = entry.torrent;
      const peers = t.numPeers || 0;
      const downloadSpeed = t.downloadSpeed || 0;
      const progress = t.progress || 0;
      const downloaded = t.downloaded || 0;
      let status = entry.snapshot.status;
      let message = entry.snapshot.message;

      if (status === 'metadata' && peers > 0) {
        status = 'searching_peers';
        message = 'Obtendo metadados dos peers…';
      } else if (status === 'buffering' && progress >= 0.02) {
        status = 'ready';
        message = 'Pronto para reprodução.';
      } else if (status === 'ready' && peers === 0 && progress < 1) {
        status = 'low_buffer';
        message = 'Sem peers no momento — buffer limitado.';
      }

      entry.snapshot = {
        ...entry.snapshot,
        peers,
        downloadSpeed,
        progress,
        downloaded,
        status,
        message,
        updatedAt: Date.now(),
      };
      this.onUpdate(channelId, entry.snapshot);
    }, 2000);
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
    entry.snapshot = {
      ...entry.snapshot,
      selectedFileIndex: fileIndex,
      status: file.compatible ? 'buffering' : 'incompatible_format',
      message: file.compatible
        ? 'Carregando buffer inicial…'
        : 'Formato requer remux/transcodificação (ex.: MKV). Prefira MP4 (H.264/AAC) ou WebM.',
      updatedAt: Date.now(),
    };
    this.onUpdate(channelId, entry.snapshot);
    return entry.snapshot;
  }

  streamSelected(channelId: string, req: Request, res: Response): boolean {
    const entry = this.sessions.get(channelId);
    if (!entry || entry.snapshot.selectedFileIndex === null) return false;
    const idx = entry.snapshot.selectedFileIndex;
    const meta = entry.snapshot.files.find((f) => f.index === idx);
    const file = entry.rawFiles[idx];
    if (!meta || !file) return false;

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
    if (entry.torrent) {
      try { entry.torrent.destroy({ destroyStore: true }); } catch { /* ignore */ }
    }
    this.onUpdate(channelId, null);
  }
}
