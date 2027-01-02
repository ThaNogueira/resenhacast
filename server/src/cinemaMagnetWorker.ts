// Processo filho isolado para download progressivo BitTorrent (WebTorrent) + cache local/permanente + HLS H.264/MP4 + legendas.
// Isola completamente peers/DHT/codecs nativos do servidor principal HTTP/WS.

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import WebTorrent from 'webtorrent';
import { toWebVtt } from './cinemaSubtitles.js';

const exec = promisify(execFile);
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';

const VIDEO_EXT = new Map<string, string>([
  ['.mp4', 'video/mp4'],
  ['.m4v', 'video/mp4'],
  ['.webm', 'video/webm'],
  ['.mov', 'video/quicktime'],
  ['.mkv', 'video/x-matroska'],
  ['.avi', 'video/x-msvideo'],
]);
const SUB_EXT = new Set(['.srt', '.vtt', '.ass', '.ssa']);
const DIRECT_CONTAINER_EXT = new Set(['.mp4', '.m4v', '.webm']);

function classifyVideo(name: string) {
  const lower = name.toLowerCase();
  for (const [ext, mime] of VIDEO_EXT) {
    if (lower.endsWith(ext)) {
      return { ext, mime, directContainer: DIRECT_CONTAINER_EXT.has(ext) };
    }
  }
  return null;
}

function isSubtitleFile(name: string) {
  const lower = name.toLowerCase();
  for (const ext of SUB_EXT) if (lower.endsWith(ext)) return true;
  return false;
}

export type WorkerVideoFile = {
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

export type WorkerSubFile = {
  index: number;
  name: string;
  relativePath: string;
  size: number;
};

export type AudioTrackInfo = {
  index: number;
  streamIndex: number;
  language: string;
  title: string;
  codec: string;
};

export type EmbeddedSubInfo = {
  index: number;
  streamIndex: number;
  language: string;
  title: string;
  codec: string;
};

const [, , channelId, infoHash, cacheRoot, starterId, encodedUri, encodedTrackers, initMode, initQuality] = process.argv;
const magnetUri = decodeURIComponent(encodedUri || '');
const trackers: string[] = JSON.parse(decodeURIComponent(encodedTrackers || '[]'));

let storageMode: 'temp' | 'permanent' = initMode === 'permanent' ? 'permanent' : 'temp';
let qualityPref: '480' | '720' | '1080' = initQuality === '480' || initQuality === '1080' ? initQuality : '720';
let selectedAudioIndex = 0;

// uTP disabled to prevent glibc/musl utp-native segfault on Alpine containers.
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
  message: 'Conectando a peers/DHT para ler arquivos do torrent…',
  engineAvailable: true,
  storageMode,
  quality: qualityPref,
  peers: 0,
  downloadSpeed: 0,
  progress: 0,
  downloaded: 0,
  totalSize: 0,
  duration: 0,
  playbackMode: 'hls' as 'direct' | 'hls',
  seekSeq: 0,
  hlsRevision: 0,
  hlsTag: '',
  hlsBaseOffset: 0,
  hlsFinished: false,
  readySeconds: 0,
  readyForRoom: false,
  selectedAudioIndex: 0,
  audioTracks: [] as AudioTrackInfo[],
  embeddedSubs: [] as EmbeddedSubInfo[],
  torrentSubs: [] as WorkerSubFile[],
  files: [] as WorkerVideoFile[],
  selectedFileIndex: null as number | null,
  selectedFilePath: '' as string,
  downloadComplete: false,
  starterId,
  updatedAt: Date.now(),
};

let torrent: any = null;
let rawFiles: any[] = [];
let httpPort = 0;
let probed = false;
let probing = false;
let probeVideoCodec = '';
let probePixFmt = '';
let probeHeight = 0;
let downloadComplete = false;
let hlsProc: ChildProcess | null = null;
let hlsDir = '';
let hlsRunId = 0;
let seekSeq = 0;
let hlsBaseOffset = 0;
let hlsTag = '';
let hlsFinished = false;
let subExtractTimer = 0;
let lastSubExtractProgress = -1;
const subsDir = path.join(cacheRoot, 'subs');

function sendState(patch?: Partial<typeof state>) {
  if (patch) state = { ...state, ...patch, updatedAt: Date.now() };
  try {
    process.send?.({ type: 'state', port: httpPort, snapshot: state });
  } catch { /* parent closed */ }
}

function getSelectedRawFile(): any | null {
  if (state.selectedFileIndex === null) return null;
  return rawFiles[state.selectedFileIndex] || null;
}

function resolveDiskPath(file: any): string {
  const base = torrent?.path || cacheRoot;
  return path.join(base, file.path || file.name);
}

function stopHlsProcess() {
  if (hlsProc) {
    try { hlsProc.kill('SIGKILL'); } catch {}
    hlsProc = null;
  }
}

async function countHlsReadySeconds(dir: string): Promise<number> {
  try {
    const entries = await readdir(dir);
    const prefix = hlsTag ? `seg_${hlsTag}_` : 'seg_';
    const segs = entries.filter((n) => n.startsWith(prefix) && n.endsWith('.ts'));
    // Each segment is 4s; subtract 1 partial segment unless finished writing.
    if (segs.length === 0) return 0;
    return hlsFinished ? Math.max(segs.length * 4, 4) : Math.max(0, (segs.length - 1) * 4);
  } catch {
    return 0;
  }
}

function resolveSafeInput(file: any): { input: string; useLocal: boolean } {
  const diskPath = resolveDiskPath(file);
  const rawUrl = `http://127.0.0.1:${httpPort}/raw`;
  const tooLongWin = process.platform === 'win32' && diskPath.length >= 240;
  const useLocal = !tooLongWin && downloadComplete && existsSync(diskPath);
  return { input: useLocal ? diskPath : rawUrl, useLocal };
}

async function extractEmbeddedSubtitles(subTracks: EmbeddedSubInfo[]) {
  const file = getSelectedRawFile();
  if (!file || !subTracks.length || !httpPort) return;
  if (!downloadComplete) return;
  const { input } = resolveSafeInput(file);
  await mkdir(subsDir, { recursive: true, mode: 0o700 });

  const outputs: Array<{ tr: EmbeddedSubInfo; outVtt: string; tmpVtt: string }> = [];
  const mapArgs: string[] = [];
  for (const tr of subTracks) {
    const outVtt = path.join(subsDir, `emb_${tr.index}.vtt`);
    const tmpVtt = outVtt + '.tmp.vtt';
    outputs.push({ tr, outVtt, tmpVtt });
    mapArgs.push('-map', `0:s:${tr.index}`, '-f', 'webvtt', tmpVtt);
  }
  try {
    await exec(
      ffmpeg,
      ['-nostdin', '-v', 'error', '-y', '-i', input, ...mapArgs],
      { timeout: 30000, windowsHide: true },
    );
    for (const o of outputs) {
      try {
        const body = await readFile(o.tmpVtt, 'utf8');
        if (body.includes('-->')) await writeFile(o.outVtt, body, 'utf8');
      } catch { /* ignore individual empty sub */ }
      await rm(o.tmpVtt, { force: true }).catch(() => {});
    }
  } catch {
    for (const o of outputs) await rm(o.tmpVtt, { force: true }).catch(() => {});
  }
}

async function startHlsPipeline(startSec: number, forceRaw = false) {
  const file = getSelectedRawFile();
  if (!file || !httpPort) return;
  stopHlsProcess();
  hlsFinished = false;
  hlsRunId++;
  hlsBaseOffset = Math.max(0, Math.floor(startSec));
  const tag = `${infoHash.slice(0, 8)}_${state.selectedFileIndex ?? 0}_${hlsRunId}_${Date.now().toString(36)}`;
  hlsTag = tag;
  const runDir = path.join(cacheRoot, 'hls', `r_${tag}`);
  hlsDir = runDir;
  await mkdir(runDir, { recursive: true, mode: 0o700 });

  // Clean older HLS runs to save disk
  try {
    const allRuns = await readdir(path.join(cacheRoot, 'hls'));
    for (const old of allRuns) {
      if (old !== `r_${tag}`) {
        await rm(path.join(cacheRoot, 'hls', old), { recursive: true, force: true }).catch(() => {});
      }
    }
  } catch { /* ignore */ }

  const resolved = forceRaw
    ? { input: `http://127.0.0.1:${httpPort}/raw`, useLocal: false }
    : resolveSafeInput(file);
  const { input: inputSource, useLocal } = resolved;

  const maxW = qualityPref === '480' ? 854 : qualityPref === '1080' ? 1920 : 1280;
  const canCopyH264 =
    probeVideoCodec === 'h264' &&
    (!probePixFmt || probePixFmt === 'yuv420p') &&
    (qualityPref === '1080' || (probeHeight > 0 && probeHeight <= (qualityPref === '720' ? 720 : 480)));

  const videoArgs = canCopyH264
    ? ['-c:v', 'copy']
    : [
        '-vf', `scale='min(${maxW},iw)':-2,format=yuv420p`,
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', '23',
        '-profile:v', 'main',
        '-level:v', '4.1',
        '-g', '48',
        '-keyint_min', '48',
        '-sc_threshold', '0',
      ];

  const audioMap = state.audioTracks.some((a) => a.index === selectedAudioIndex)
    ? `0:a:${selectedAudioIndex}?`
    : '0:a:0?';

  const args = [
    '-nostdin',
    '-v', 'error',
    ...(useLocal ? [] : ['-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '2']),
    ...(hlsBaseOffset > 0 ? ['-ss', String(hlsBaseOffset)] : []),
    '-i', inputSource,
    '-map', '0:v:0',
    '-map', audioMap,
    '-sn',
    ...videoArgs,
    '-c:a', 'aac',
    '-ac', '2',
    '-ar', '48000',
    '-b:a', '128k',
    '-avoid_negative_ts', 'make_zero',
    '-f', 'hls',
    '-hls_time', '4',
    '-hls_list_size', '0',
    '-hls_playlist_type', 'event',
    '-hls_flags', 'independent_segments',
    '-hls_segment_filename', path.join(runDir, `seg_${tag}_%04d.ts`),
    path.join(runDir, 'playlist.m3u8'),
  ];

  const thisRun = hlsRunId;
  const proc = spawn(ffmpeg, args, { windowsHide: true });
  hlsProc = proc;
    let stderrTail = '';
    proc.stderr?.on('data', (d) => {
      stderrTail = (stderrTail + String(d)).slice(-800);
    });
    proc.on('exit', async (code) => {
      if (hlsRunId !== thisRun) return;
      hlsProc = null;
      if (code === 0) {
        const readyNow = await countHlsReadySeconds(runDir);
        const reachedEof = state.duration <= 0 || hlsBaseOffset + readyNow >= state.duration - 16;
        if (!reachedEof) {
          // Early HTTP EOF before full download completed: continue encoding cleanly from current point
          void startHlsPipeline(hlsBaseOffset + readyNow);
          return;
        }
        hlsFinished = true;
        // Ensure playlist ends cleanly with ENDLIST so browsers stop polling
        const m3u8Path = path.join(runDir, 'playlist.m3u8');
        try {
          const cur = await readFile(m3u8Path, 'utf8');
          if (!cur.includes('#EXT-X-ENDLIST')) {
            await writeFile(m3u8Path, cur.trimEnd() + '\n#EXT-X-ENDLIST\n', 'utf8');
          }
        } catch { /* ignore */ }
        const readySeconds = await countHlsReadySeconds(runDir);
        sendState({
          readySeconds,
          hlsFinished: true,
          readyForRoom: readySeconds > 0,
          hlsRevision: thisRun,
          hlsTag: tag,
          hlsBaseOffset,
          status: 'ready',
          message: 'Episódio pronto na cópia local.',
        });
      } else {
        console.warn('[cinema-magnet-worker] hls exit', code, 'useLocal=', useLocal, 'src=', inputSource, stderrTail);
        if (useLocal && !forceRaw) {
          void startHlsPipeline(hlsBaseOffset, true);
          return;
        }
        sendState({
          status: 'error',
          message: 'Falha ao preparar vídeo (' + (stderrTail.split('\n').pop() || 'ffmpeg ' + code) + ')',
        });
      }
    });

  sendState({
    playbackMode: 'hls',
    seekSeq,
    hlsRevision: thisRun,
    hlsTag: tag,
    hlsBaseOffset,
    hlsFinished: false,
    readySeconds: 0,
    readyForRoom: false,
    status: 'buffering',
    message: hlsBaseOffset > 0
      ? `Saltando para ${Math.floor(hlsBaseOffset / 60)}:${String(hlsBaseOffset % 60).padStart(2, '0')}…`
      : 'Preparando buffer sincronizado (720p H.264) para a sala…',
  });
}

async function tryProbeAndBootPipeline() {
  if (probed || probing || state.selectedFileIndex === null) return;
  const file = getSelectedRawFile();
  if (!file || !httpPort) return;
  const downloaded = file.downloaded || 0;
  // Require header piece + tail Cues piece (or full download) so ffprobe never stalls reading missing pieces
  if (downloaded < Math.min(file.length, 2 * 1024 * 1024)) return;
  if (!downloadComplete && torrent?.pieceLength > 0 && torrent?.bitfield && typeof file.offset === 'number' && file.length > 0) {
    const pLen = torrent.pieceLength;
    const startPiece = Math.floor(file.offset / pLen);
    const endPiece = Math.floor((file.offset + file.length - 1) / pLen);
    if (!torrent.bitfield.get(startPiece) || (endPiece > startPiece && !torrent.bitfield.get(endPiece))) {
      return;
    }
  }

  probing = true;
  try {
    const { input: probeTarget, useLocal } = resolveSafeInput(file);
    const { stdout } = await exec(
      ffprobe,
      [
        '-v', 'error',
        ...(useLocal ? [] : ['-analyzeduration', '6000000', '-probesize', '8000000']),
        '-show_entries', 'format=duration:stream=index,codec_type,codec_name,pix_fmt,height:stream_tags=language,title',
        '-of', 'json',
        probeTarget,
      ],
      { timeout: 22000, windowsHide: true },
    );

    const parsed = JSON.parse(stdout || '{}');
    const streams: any[] = Array.isArray(parsed.streams) ? parsed.streams : [];
    const vStream = streams.find((s) => s.codec_type === 'video');
    probeVideoCodec = String(vStream?.codec_name || '').toLowerCase();
    probePixFmt = String(vStream?.pix_fmt || '').toLowerCase();
    probeHeight = Number(vStream?.height) || 0;

    let aIdx = 0;
    const audioTracks: AudioTrackInfo[] = [];
    let sIdx = 0;
    const embeddedSubs: EmbeddedSubInfo[] = [];
    const textSubCodecs = new Set(['subrip', 'srt', 'ass', 'ssa', 'webvtt', 'mov_text', 'text']);

    for (const s of streams) {
      if (s.codec_type === 'audio') {
        const lang = String(s.tags?.language || '').trim();
        const title = String(s.tags?.title || '').trim();
        audioTracks.push({
          index: aIdx++,
          streamIndex: s.index,
          language: lang,
          title: title || (lang ? lang.toUpperCase() : `Áudio ${aIdx}`),
          codec: String(s.codec_name || ''),
        });
      } else if (s.codec_type === 'subtitle') {
        const codec = String(s.codec_name || '').toLowerCase();
        const idx = sIdx++;
        if (textSubCodecs.has(codec)) {
          const lang = String(s.tags?.language || '').trim();
          const title = String(s.tags?.title || '').trim();
          embeddedSubs.push({
            index: idx,
            streamIndex: s.index,
            language: lang,
            title: title || (lang ? lang.toUpperCase() : `Legenda ${idx + 1}`),
            codec,
          });
        }
      }
    }

    const dur = Number(parsed.format?.duration);
    probed = true;

    const meta = state.files.find((f) => f.index === state.selectedFileIndex);
    const nativeDirect =
      !!meta?.compatible &&
      probeVideoCodec === 'h264' &&
      (!probePixFmt || probePixFmt === 'yuv420p') &&
      audioTracks.length <= 1 &&
      (qualityPref === '1080' || (probeHeight > 0 && probeHeight <= 720));

    sendState({
      duration: Number.isFinite(dur) && dur > 0 ? dur : state.duration,
      audioTracks,
      embeddedSubs,
      playbackMode: nativeDirect ? 'direct' : 'hls',
    });

    if (embeddedSubs.length > 0) {
      void extractEmbeddedSubtitles(embeddedSubs);
    }

    if (!nativeDirect) {
      await startHlsPipeline(0);
    }
  } catch {
    probing = false;
  } finally {
    probing = false;
  }
}

let activeRanges: Array<[number, number]> = [];

function clearVideoSelections() {
  if (!torrent) return;
  for (const [from, to] of activeRanges) {
    try { torrent.deselect(from, to); } catch {}
  }
  activeRanges = [];
  rawFiles.forEach((f) => {
    try {
      if (!isSubtitleFile(f.name || '')) f.deselect();
    } catch { /* ignore */ }
  });
}

function selectInternal(fileIndex: number) {
  stopHlsProcess();
  hlsDir = '';
  hlsBaseOffset = 0;
  hlsFinished = false;
  probed = false;
  probing = false;
  downloadComplete = false;
  lastSubExtractProgress = -1;
  selectedAudioIndex = 0;

  clearVideoSelections();

  rawFiles.forEach((f, idx) => {
    try {
      const isSub = isSubtitleFile(f.name || '');
      if (idx === fileIndex) f.select(1);
      else if (isSub && (f.length || 0) <= 2 * 1024 * 1024) f.select(0);
    } catch { /* ignore */ }
  });

  const meta = state.files.find((f) => f.index === fileIndex);
  const raw = rawFiles[fileIndex];
  if (!meta || !raw) return;

  // Prioritize header + first ~12 pieces + tail Cues piece critically for instant playback and mid-episode seeking
  if (torrent?.pieceLength > 0 && typeof raw.offset === 'number' && raw.length > 0) {
    try {
      const pLen = torrent.pieceLength;
      const startPiece = Math.floor(raw.offset / pLen);
      const endPiece = Math.floor((raw.offset + raw.length - 1) / pLen);
      const headEnd = Math.min(endPiece, startPiece + 12);
      torrent.select(startPiece, headEnd, 5);
      activeRanges.push([startPiece, headEnd]);
      torrent.critical(startPiece, Math.min(endPiece, startPiece + 2));
      if (endPiece > startPiece) {
        torrent.select(endPiece, endPiece, 4);
        activeRanges.push([endPiece, endPiece]);
        torrent.critical(endPiece, endPiece);
      }
    } catch { /* ignore */ }
  }

  const diskPath = resolveDiskPath(raw);
  const alreadyFull = (raw.downloaded || 0) >= (raw.length || 1) && raw.length > 0;
  downloadComplete = alreadyFull;

  sendState({
    seekSeq,
    selectedFileIndex: fileIndex,
    selectedFilePath: diskPath,
    selectedAudioIndex: 0,
    audioTracks: [],
    embeddedSubs: [],
    readySeconds: 0,
    readyForRoom: false,
    hlsTag: '',
    hlsBaseOffset: 0,
    hlsFinished: false,
    downloadComplete,
    status: !(meta.compatible || meta.remuxable)
      ? 'incompatible_format'
      : storageMode === 'permanent'
        ? (alreadyFull ? 'importing' : 'downloading')
        : 'buffering',
    message: storageMode === 'permanent'
      ? (alreadyFull ? 'Download concluído — salvando na biblioteca…' : 'Baixando arquivo completo para o servidor…')
      : (alreadyFull
          ? 'Cópia local encontrada — preparando reprodução sincronizada…'
          : 'Baixando cópia local e preparando buffer sincronizado…'),
  });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
  const pathname = urlObj.pathname;

  if (pathname.startsWith('/hls/')) {
    const fileName = path.basename(pathname);
    if (!hlsDir || !/^(?:playlist\.m3u8|seg_[a-z0-9_]+_\d+\.ts)$/i.test(fileName)) {
      res.writeHead(404).end();
      return;
    }
    const target = path.join(hlsDir, fileName);
    try {
      const st = await stat(target);
      const isManifest = fileName.endsWith('.m3u8');
      res.writeHead(200, {
        'Content-Type': isManifest ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
        'Content-Length': String(st.size),
        'Cache-Control': 'private, no-store, no-cache, must-revalidate',
        'Pragma': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(await readFile(target));
    } catch {
      res.writeHead(404).end();
    }
    return;
  }

  if (pathname.startsWith('/sub/')) {
    const subKey = path.basename(pathname, '.vtt');
    if (subKey.startsWith('emb_')) {
      const idx = Number(subKey.slice(4));
      const vttPath = path.join(subsDir, `emb_${idx}.vtt`);
      try {
        const body = await readFile(vttPath, 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'private, no-store' });
        res.end(body);
      } catch {
        res.writeHead(404).end();
      }
      return;
    }
    if (subKey.startsWith('tor_')) {
      const fileIdx = Number(subKey.slice(4));
      const subFile = rawFiles[fileIdx];
      if (!subFile || !isSubtitleFile(subFile.name || '')) {
        res.writeHead(404).end();
        return;
      }
      try {
        const diskPath = resolveDiskPath(subFile);
        let buf: Buffer;
        if (existsSync(diskPath) && (subFile.downloaded || 0) >= (subFile.length || 0)) {
          buf = await readFile(diskPath);
        } else {
          subFile.select(1);
          buf = await new Promise<Buffer>((resolve, reject) => {
            const chunks: Buffer[] = [];
            const rs = subFile.createReadStream();
            const timer = setTimeout(() => { rs.destroy?.(); reject(new Error('timeout')); }, 15000);
            rs.on('data', (c: Buffer) => chunks.push(c));
            rs.on('end', () => { clearTimeout(timer); resolve(Buffer.concat(chunks)); });
            rs.on('error', (e: Error) => { clearTimeout(timer); reject(e); });
          });
        }
        const vtt = toWebVtt(buf.toString('utf8'));
        res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'private, max-age=300' });
        res.end(vtt);
      } catch {
        res.writeHead(404).end();
      }
      return;
    }
    res.writeHead(404).end();
    return;
  }

  // Raw range server (/raw for internal ffmpeg/ffprobe OR /stream for native direct MP4/WebM)
  const file = getSelectedRawFile();
  const meta = state.files.find((f) => f.index === state.selectedFileIndex);
  if (!file || !meta) {
    res.writeHead(404).end('No file selected');
    return;
  }

  const total = file.length;
  const contentType = pathname === '/raw' ? meta.mime : meta.mime;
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
      'Content-Type': contentType,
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
    'Content-Type': contentType,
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

  mkdirSync(cacheRoot, { recursive: true, mode: 0o700 });
  torrent = client.add(magnetUri, {
    path: cacheRoot,
    deselect: true,
    announce: trackers.length ? trackers : undefined,
  } as any);

  const onReady = () => {
    try {
      if (torrent.pieces?.length > 0) torrent.deselect(0, torrent.pieces.length - 1);
    } catch { /* ignore */ }
    torrent.files.forEach((f: any) => { try { f.deselect(); } catch {} });
    const files: WorkerVideoFile[] = [];
    const torrentSubs: WorkerSubFile[] = [];
    torrent.files.forEach((f: any, index: number) => {
      const rel = String(f.path || f.name || '').replace(/\\/g, '/');
      const vInfo = classifyVideo(f.name);
      if (vInfo) {
        files.push({
          index,
          name: f.name,
          relativePath: rel,
          size: f.length,
          ext: vInfo.ext,
          compatible: vInfo.directContainer,
          remuxable: !vInfo.directContainer,
          mime: vInfo.mime,
        });
      } else if (isSubtitleFile(f.name)) {
        torrentSubs.push({ index, name: f.name, relativePath: rel, size: f.length });
        if ((f.length || 0) <= 2 * 1024 * 1024) {
          try { f.select(0); } catch {}
        }
      }
    });
    files.sort((a, b) => a.relativePath.localeCompare(b.relativePath, 'pt-BR', { numeric: true, sensitivity: 'base' }));
    torrentSubs.sort((a, b) => a.relativePath.localeCompare(b.relativePath, 'pt-BR', { numeric: true, sensitivity: 'base' }));
    rawFiles = torrent.files;
    sendState({
      name: torrent.name || state.name,
      totalSize: torrent.length || 0,
      files,
      torrentSubs,
    });
    if (!files.length) {
      sendState({
        status: 'incompatible_format',
        message: 'Nenhum arquivo de vídeo suportado (.mp4, .webm, .mkv, .mov, .avi) encontrado.',
      });
    } else if (files.length === 1) {
      selectInternal(files[0].index);
    } else {
      sendState({
        status: 'preparing',
        message: 'Navegue pelas pastas abaixo e clique no vídeo para assistir.',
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

  const timer = setInterval(async () => {
    if (!torrent) return;
    const peers = torrent.numPeers || 0;
    const downloadSpeed = torrent.downloadSpeed || 0;
    const selIdx = state.selectedFileIndex;
    const selFile = selIdx !== null ? rawFiles[selIdx] : null;
    const totalSize = selFile ? selFile.length : (torrent.length || 0);
    const downloaded = selFile ? (selFile.downloaded ?? torrent.downloaded ?? 0) : (torrent.downloaded || 0);
    const progress = totalSize > 0 ? Math.min(1, downloaded / totalSize) : (torrent.progress || 0);
    const isFull = !!selFile && totalSize > 0 && downloaded >= totalSize;
    if (isFull && !downloadComplete) {
      downloadComplete = true;
      if (state.embeddedSubs.length > 0) void extractEmbeddedSubtitles(state.embeddedSubs);
    } else if (state.embeddedSubs.length > 0 && progress - lastSubExtractProgress >= 0.25 && ++subExtractTimer % 4 === 0) {
      lastSubExtractProgress = progress;
      void extractEmbeddedSubtitles(state.embeddedSubs);
    }

    if (selFile && storageMode === 'temp' && !probed) void tryProbeAndBootPipeline();

    let status = state.status;
    let message = state.message;
    let readySeconds = state.readySeconds;
    let readyForRoom = state.readyForRoom;

    if ((status === 'metadata' || status === 'searching_peers') && !rawFiles.length) {
      status = peers > 0 ? 'searching_peers' : 'metadata';
      message = peers > 0
        ? `Recebendo metadados (${peers} ${peers === 1 ? 'peer' : 'peers'})…`
        : 'Procurando peers via DHT e trackers…';
    } else if (selFile && storageMode === 'permanent') {
      readySeconds = 0;
      readyForRoom = false;
      if (downloadComplete) {
        status = 'importing';
        message = 'Download 100% concluído — salvando na biblioteca do servidor…';
      } else {
        status = 'downloading';
        const pct = Math.min(99, Math.round(progress * 100));
        const speedKib = Math.round(downloadSpeed / 1024);
        message = peers > 0
          ? `Baixando para o servidor (${pct}% · ${speedKib >= 1024 ? (speedKib / 1024).toFixed(1) + ' MiB/s' : speedKib + ' KiB/s'})…`
          : `Conectando a peers para iniciar download (${pct}%)…`;
      }
    } else if (selFile) {
      if (state.playbackMode === 'hls' && hlsDir) {
        readySeconds = await countHlsReadySeconds(hlsDir);
        const targetBuf = hlsBaseOffset > 0 ? 8 : 12;
        readyForRoom = readySeconds >= targetBuf || (hlsFinished && readySeconds > 0);
        if (readyForRoom) {
          status = 'ready';
          message = downloadComplete
            ? 'Cópia local 100% pronta.'
            : `Reprodução sincronizada pronta (${readySeconds}s em buffer local).`;
        } else if (hlsProc || hlsFinished) {
          status = 'buffering';
          const pct = Math.min(99, Math.round((readySeconds / targetBuf) * 100));
          message = hlsBaseOffset > 0
            ? `Preparando trecho solicitado (${pct}%)…`
            : `Baixando buffer sincronizado (${pct}% · ${Math.round(downloadSpeed / 1024)} KiB/s)…`;
        }
      } else if (state.playbackMode === 'direct') {
        const piece = torrent.pieceLength || 4 * 1024 * 1024;
        const minBuf = Math.min(totalSize, Math.max(piece, 6 * 1024 * 1024));
        readyForRoom = probed && (downloaded >= minBuf || progress >= 0.04);
        if (readyForRoom) {
          status = 'ready';
          message = downloadComplete ? 'Cópia local 100% pronta.' : 'Pronto para reprodução direta.';
        } else if (peers === 0 && progress < 1 && downloadSpeed === 0 && status === 'ready') {
          status = 'low_buffer';
          message = 'Sem peers no momento — aguardando dados.';
        }
      }
    }

    const updatedFiles = state.files.map((f) => {
      const rf = rawFiles[f.index];
      const fDl = rf?.downloaded || 0;
      const buffered = fDl >= Math.min(f.size || 1, 2 * 1024 * 1024) || (f.index === selIdx && readyForRoom);
      return f.buffered === buffered ? f : { ...f, buffered };
    });

    sendState({
      seekSeq,
      files: updatedFiles,
      peers,
      downloadSpeed,
      progress,
      downloaded,
      totalSize,
      readySeconds,
      readyForRoom,
      downloadComplete,
      selectedFilePath: selFile ? resolveDiskPath(selFile) : state.selectedFilePath,
      status,
      message,
    });
  }, 1200);
  timer.unref?.();
});

async function shutdown(preserveCache: boolean) {
  stopHlsProcess();
  try { server.close(); } catch {}
  try { if (torrent) torrent.destroy({ destroyStore: !preserveCache }); } catch {}
  try { client.destroy(); } catch {}
  if (!preserveCache && cacheRoot) {
    await rm(cacheRoot, { recursive: true, force: true }).catch(() => {});
  }
  process.exit(0);
}

process.on('message', (msg: any) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'select' && typeof msg.index === 'number') {
    if (typeof msg.seekSeq === 'number') seekSeq = msg.seekSeq;
    selectInternal(msg.index);
  } else if (msg.type === 'seek' && typeof msg.seconds === 'number') {
    if (typeof msg.seekSeq === 'number') seekSeq = msg.seekSeq;
    // Prioritize pieces near target offset critically while ffmpeg seeks over Cues/HTTP
    const raw = getSelectedRawFile();
    if (raw && state.duration > 0 && torrent?.pieceLength > 0 && raw.length > 0) {
      try {
        const frac = Math.max(0, Math.min(0.98, msg.seconds / state.duration));
        const approxByte = raw.offset + Math.floor(frac * raw.length);
        const approxPiece = Math.floor(approxByte / torrent.pieceLength);
        const endPiece = Math.floor((raw.offset + raw.length - 1) / torrent.pieceLength);
        const hiEnd = Math.min(endPiece, approxPiece + 16);
        torrent.select(approxPiece, hiEnd, 6);
        activeRanges.push([approxPiece, hiEnd]);
        torrent.critical(approxPiece, Math.min(endPiece, approxPiece + 3));
      } catch { /* ignore */ }
    }
    if (probed && state.playbackMode === 'hls') {
      void startHlsPipeline(msg.seconds);
    }
  } else if (msg.type === 'mode') {
    if (msg.storageMode === 'temp' || msg.storageMode === 'permanent') {
      storageMode = msg.storageMode;
      if (storageMode === 'permanent') {
        stopHlsProcess();
        hlsDir = '';
      }
    }
    const needRestart =
      (msg.quality && msg.quality !== qualityPref) ||
      (typeof msg.audioIndex === 'number' && msg.audioIndex !== selectedAudioIndex);
    if (msg.quality === '480' || msg.quality === '720' || msg.quality === '1080') {
      qualityPref = msg.quality;
    }
    if (typeof msg.audioIndex === 'number' && msg.audioIndex >= 0) {
      selectedAudioIndex = msg.audioIndex;
    }
    sendState({ storageMode, quality: qualityPref, selectedAudioIndex });
    if (needRestart && probed && state.playbackMode === 'hls') {
      void startHlsPipeline(typeof msg.resumeAt === 'number' ? msg.resumeAt : hlsBaseOffset);
    }
  } else if (msg.type === 'stop') {
    void shutdown(Boolean(msg.preserveCache));
  }
});

process.on('SIGTERM', () => void shutdown(storageMode === 'temp'));
process.on('SIGINT', () => void shutdown(storageMode === 'temp'));
process.on('uncaughtException', (err) => {
  sendState({ status: 'error', message: err.message || 'Falha interna no leitor torrent.' });
});
process.on('unhandledRejection', (err) => {
  sendState({ status: 'error', message: err instanceof Error ? err.message : 'Falha assíncrona no leitor torrent.' });
});
