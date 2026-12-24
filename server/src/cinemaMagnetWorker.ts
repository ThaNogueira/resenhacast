// Processo filho isolado para download progressivo BitTorrent (WebTorrent) + HTTP Range / FFmpeg remux.
// Isola completamente erros de peers/DHT/addons do servidor principal HTTP/WebSocket.

import { execFile, spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import http from 'node:http';
import { promisify } from 'node:util';
import WebTorrent from 'webtorrent';

const exec = promisify(execFile);
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';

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

type FileMeta = { index: number; name: string; size: number; compatible: boolean; remuxable: boolean; mime: string };

const [, , channelId, infoHash, tempPath, starterId, encodedUri, encodedTrackers] = process.argv;
const magnetUri = decodeURIComponent(encodedUri || '');
const trackers: string[] = JSON.parse(decodeURIComponent(encodedTrackers || '[]'));

// uTP is disabled to avoid glibc/musl native prebuild segfaults in Alpine containers.
const client = new (WebTorrent as unknown as new (opts: Record<string, unknown>) => any)({
  dht: true,
  lsd: false,
  utp: false,
  webSeeds: true,
});

client.on('error', (err: unknown) => {
  sendState({
    status: 'error',
    message: err instanceof Error ? err.message : 'Erro no cliente BitTorrent.',
  });
});

let state = {
  status: 'metadata',
  infoHash,
  name: 'Obtendo metadados…',
  message: 'Conectando a peers/DHT para obter os metadados do torrent…',
  engineAvailable: true,
  peers: 0,
  downloadSpeed: 0,
  progress: 0,
  downloaded: 0,
  totalSize: 0,
  duration: 0,
  files: [] as FileMeta[],
  selectedFileIndex: null as number | null,
  starterId,
  updatedAt: Date.now(),
};

let torrent: any = null;
let rawFiles: any[] = [];
let probedDuration = false;
let httpPort = 0;

function sendState(patch?: Partial<typeof state>) {
  if (patch) state = { ...state, ...patch, updatedAt: Date.now() };
  try {
    process.send?.({ type: 'state', port: httpPort, snapshot: state });
  } catch { /* parent closed */ }
}

function selectInternal(fileIndex: number) {
  rawFiles.forEach((f, idx) => {
    try {
      if (idx === fileIndex) f.select(1);
      else f.deselect();
    } catch { /* ignore */ }
  });
  const meta = state.files.find((f) => f.index === fileIndex);
  if (!meta) return;
  probedDuration = false;
  sendState({
    selectedFileIndex: fileIndex,
    status: meta.compatible || meta.remuxable ? 'buffering' : 'incompatible_format',
    message: meta.compatible
      ? 'Carregando buffer inicial para reprodução direta…'
      : meta.remuxable
        ? 'Carregando buffer (contêiner será adaptado em tempo real para o navegador)…'
        : 'Formato incompatível com navegadores.',
  });
}

async function tryProbeDuration() {
  if (probedDuration || state.selectedFileIndex === null) return;
  const file = rawFiles[state.selectedFileIndex];
  if (!file?.path || (file.downloaded || 0) < 512 * 1024) return;
  probedDuration = true;
  try {
    const fullPath = torrent?.path ? `${torrent.path}/${file.path}` : file.path;
    const { stdout } = await exec(ffprobe, [
      '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', fullPath,
    ], { timeout: 5000, windowsHide: true });
    const dur = Number(stdout.trim());
    if (Number.isFinite(dur) && dur > 0) sendState({ duration: dur });
  } catch {
    probedDuration = false;
  }
}

const server = http.createServer((req, res) => {
  if (state.selectedFileIndex === null) {
    res.writeHead(404).end('No file selected');
    return;
  }
  const idx = state.selectedFileIndex;
  const meta = state.files.find((f) => f.index === idx);
  const file = rawFiles[idx];
  if (!meta || !file) {
    res.writeHead(404).end('File not found');
    return;
  }

  if (!meta.compatible && meta.remuxable) {
    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    const input = file.createReadStream();
    const proc = spawn(ffmpeg, [
      '-nostdin', '-v', 'error', '-i', 'pipe:0',
      '-map', '0:v:0', '-map', '0:a:0?',
      '-c:v', 'copy', '-c:a', 'aac', '-ac', '2', '-b:a', '128k',
      '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
      '-f', 'mp4', 'pipe:1',
    ], { windowsHide: true });
    input.on('error', () => { try { proc.kill('SIGKILL'); } catch {} });
    input.pipe(proc.stdin);
    proc.stdout.pipe(res);
    req.on('close', () => {
      if (typeof input.destroy === 'function') input.destroy();
      try { proc.kill('SIGKILL'); } catch {}
    });
    return;
  }

  const total = file.length;
  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (!m) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` }).end();
      return;
    }
    const start = m[1] ? Number(m[1]) : 0;
    const end = m[2] ? Math.min(total - 1, Number(m[2])) : Math.min(total - 1, start + 4 * 1024 * 1024 - 1);
    if (start >= total || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` }).end();
      return;
    }
    res.writeHead(206, {
      'Content-Type': meta.mime,
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': String(end - start + 1),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    const stream = file.createReadStream({ start, end });
    req.on('close', () => { if (typeof stream.destroy === 'function') stream.destroy(); });
    stream.pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': meta.mime,
    'Accept-Ranges': 'bytes',
    'Content-Length': String(total),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  const stream = file.createReadStream();
  req.on('close', () => { if (typeof stream.destroy === 'function') stream.destroy(); });
  stream.pipe(res);
});

server.listen(0, '127.0.0.1', () => {
  const addr = server.address();
  httpPort = typeof addr === 'object' && addr ? addr.port : 0;
  sendState();

  torrent = client.add(magnetUri, {
    path: tempPath,
    announce: trackers.length ? trackers : undefined,
  });

  const onReady = () => {
    torrent.files.forEach((f: any) => { try { f.deselect(); } catch {} });
    const files: FileMeta[] = [];
    torrent.files.forEach((f: any, index: number) => {
      const info = classifyFile(f.name);
      if (info) files.push({ index, name: f.name, size: f.length, ...info });
    });
    rawFiles = torrent.files;
    sendState({
      name: torrent.name || state.name,
      totalSize: torrent.length || 0,
      files,
    });
    if (!files.length) {
      sendState({
        status: 'incompatible_format',
        message: 'Nenhum arquivo de vídeo suportado (.mp4, .webm, .mkv, .mov) encontrado.',
      });
    } else if (files.length === 1) {
      selectInternal(files[0].index);
    } else {
      sendState({
        status: 'preparing',
        message: 'Selecione qual arquivo de vídeo deseja reproduzir.',
      });
    }
  };

  torrent.on('metadata', onReady);
  torrent.on('ready', () => { if (!rawFiles.length) onReady(); });
  torrent.on('error', (err: unknown) => {
    sendState({
      status: 'error',
      message: err instanceof Error ? err.message : 'Erro ao processar o Magnet Link.',
    });
  });

  const timer = setInterval(() => {
    if (!torrent) return;
    const peers = torrent.numPeers || 0;
    const downloadSpeed = torrent.downloadSpeed || 0;
    const selIdx = state.selectedFileIndex;
    const selFile = selIdx !== null ? rawFiles[selIdx] : null;
    const totalSize = selFile ? selFile.length : (torrent.length || 0);
    const downloaded = selFile ? (selFile.downloaded ?? torrent.downloaded ?? 0) : (torrent.downloaded || 0);
    const progress = totalSize > 0 ? Math.min(1, downloaded / totalSize) : (torrent.progress || 0);
    let status = state.status;
    let message = state.message;

    if ((status === 'metadata' || status === 'searching_peers') && !rawFiles.length) {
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

    if (selFile && !probedDuration) void tryProbeDuration();
    sendState({ peers, downloadSpeed, progress, downloaded, totalSize, status, message });
  }, 1500);
  timer.unref?.();
});

async function shutdown() {
  try { server.close(); } catch {}
  try { if (torrent) torrent.destroy({ destroyStore: true }); } catch {}
  try { client.destroy(); } catch {}
  if (tempPath) await rm(tempPath, { recursive: true, force: true }).catch(() => {});
  process.exit(0);
}

process.on('message', (msg: any) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'select' && typeof msg.index === 'number') {
    selectInternal(msg.index);
  } else if (msg.type === 'stop') {
    void shutdown();
  }
});
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
process.on('uncaughtException', (err) => {
  sendState({ status: 'error', message: err.message || 'Falha interna no leitor torrent.' });
});
process.on('unhandledRejection', (err) => {
  sendState({ status: 'error', message: err instanceof Error ? err.message : 'Falha assíncrona no leitor torrent.' });
});
