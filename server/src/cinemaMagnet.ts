// Gerenciador de sessões Magnet Link no servidor principal.
// Delega todo o motor BitTorrent a `cinemaMagnetWorker.js` em processo filho isolado,
// garantindo que falhas ou exceções de torrent jamais derrubem o servidor de chamadas/chat.

import { fork, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
  downloadSpeed: number;
  progress: number;
  downloaded: number;
  totalSize: number;
  duration: number;
  files: MagnetFileInfo[];
  selectedFileIndex: number | null;
  starterId: string;
  updatedAt: number;
};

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

type ActiveMagnet = {
  snapshot: MagnetSessionSnapshot;
  worker: ChildProcess;
  port: number;
  tempDir: string;
  stopping?: boolean;
};

const workerFile = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cinemaMagnetWorker.js');

export class MagnetManager {
  private readonly sessions = new Map<string, ActiveMagnet>();

  constructor(
    private readonly onUpdate: (channelId: string, snap: MagnetSessionSnapshot | null) => void,
    private readonly tempRoot: string,
  ) {}

  getSnapshot(channelId: string): MagnetSessionSnapshot | null {
    return this.sessions.get(channelId)?.snapshot || null;
  }

  async isEngineAvailable(): Promise<boolean> {
    try {
      await import('webtorrent');
      return true;
    } catch {
      return false;
    }
  }

  async start(channelId: string, starterId: string, rawUri: string): Promise<MagnetSessionSnapshot> {
    const parsed = validateMagnetUri(rawUri);
    if (!parsed) throw new Error('Magnet Link inválido. Use um link contendo xt=urn:btih:...');

    this.stop(channelId);
    const now = Date.now();
    const available = await this.isEngineAvailable();
    if (!available) {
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
      this.onUpdate(channelId, snap);
      return snap;
    }

    mkdirSync(this.tempRoot, { recursive: true, mode: 0o700 });
    const tempDir = path.join(this.tempRoot, `${channelId}-${parsed.infoHash}`);
    const initialSnap: MagnetSessionSnapshot = {
      status: 'metadata',
      infoHash: parsed.infoHash,
      name: parsed.displayName || 'Obtendo metadados…',
      message: 'Iniciando processo isolado do torrent…',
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

    const worker = fork(
      workerFile,
      [
        channelId,
        parsed.infoHash,
        tempDir,
        starterId,
        encodeURIComponent(parsed.uri),
        encodeURIComponent(JSON.stringify(parsed.trackers)),
      ],
      { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] },
    );

    const entry: ActiveMagnet = { snapshot: initialSnap, worker, port: 0, tempDir };
    this.sessions.set(channelId, entry);
    this.onUpdate(channelId, initialSnap);

    worker.stderr?.on('data', (chunk) => {
      const msg = String(chunk || '').trim();
      if (msg) console.warn('[cinema-magnet-worker]', msg.slice(0, 240));
    });

    worker.on('message', (msg: any) => {
      if (this.sessions.get(channelId) !== entry) return;
      if (msg?.type === 'state' && msg.snapshot) {
        if (typeof msg.port === 'number' && msg.port > 0) entry.port = msg.port;
        const duration = entry.snapshot.duration > 0 ? entry.snapshot.duration : (msg.snapshot.duration || 0);
        entry.snapshot = { ...msg.snapshot, duration, name: entry.snapshot.name === 'Obtendo metadados…' ? (msg.snapshot.name || parsed.displayName || 'Obtendo metadados…') : msg.snapshot.name };
        this.onUpdate(channelId, entry.snapshot);
      }
    });

    worker.on('exit', (code, signal) => {
      if (this.sessions.get(channelId) !== entry) return;
      void rm(tempDir, { recursive: true, force: true }).catch(() => {});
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
    entry.snapshot = {
      ...entry.snapshot,
      selectedFileIndex: fileIndex,
      status: file.compatible || file.remuxable ? 'buffering' : 'incompatible_format',
      updatedAt: Date.now(),
    };
    try { entry.worker.send({ type: 'select', index: fileIndex }); } catch {}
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
    if (!entry || !entry.port || entry.snapshot.selectedFileIndex === null) return false;
    const headers: Record<string, string> = {};
    if (typeof req.headers.range === 'string') headers.range = req.headers.range;
    const proxyReq = http.request(
      { host: '127.0.0.1', port: entry.port, path: '/stream', method: 'GET', headers },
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

  stop(channelId: string) {
    const entry = this.sessions.get(channelId);
    if (!entry) return;
    entry.stopping = true;
    this.sessions.delete(channelId);
    try { entry.worker.send({ type: 'stop' }); } catch {}
    setTimeout(() => {
      try { if (!entry.worker.killed) entry.worker.kill('SIGKILL'); } catch {}
    }, 1200).unref?.();
    void rm(entry.tempDir, { recursive: true, force: true }).catch(() => {});
    this.onUpdate(channelId, null);
  }

  destroy() {
    for (const channelId of [...this.sessions.keys()]) this.stop(channelId);
  }
}
