import { execFile } from 'node:child_process';
import { setPriority, constants } from 'node:os';
import { promisify } from 'node:util';
import { mkdirSync, statfsSync } from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { one, run, databasePath } from './database.js';

const exec = promisify(execFile);
export const cinemaRoot = path.resolve(process.env.CINEMA_DIR || path.join(path.dirname(databasePath), 'cinema'));
export const videoPath = (id: string) => path.join(cinemaRoot, id);
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';
const reserve = Math.max(2, Number(process.env.CINEMA_RESERVE_GIB) || 5) * 1024 ** 3;
export function space() {
  mkdirSync(cinemaRoot, { recursive: true, mode: 0o700 });
  const disk = statfsSync(cinemaRoot);
  return Math.max(0, disk.bavail * disk.bsize - reserve);
}

export const tmdb = !!process.env.TMDB_READ_TOKEN;
async function lookup(endpoint: string, params: Record<string, string>) {
  const url = new URL('https://api.themoviedb.org/3/' + endpoint);
  url.search = new URLSearchParams({ language: 'pt-BR', ...params }).toString();
  const res = await fetch(url, {
    headers: { Authorization: 'Bearer ' + process.env.TMDB_READ_TOKEN },
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
  });
  if (!res.ok) throw Error('TMDB unavailable');
  return (await res.json()) as any;
}
export async function metadata(title: string) {
  title = title.replace(/[._]/g, ' ');
  const episode = /\bS\d{1,2}E\d{1,3}\b/i.test(title);
  const query =
    title
      .split(/\b(?:S\d+E\d+|(?:19|20)\d\d|\d{3,4}p|4K|BluRay|WEB-DL)\b/i)[0]
      .replace(/[ (\[-]+$/, '')
      .trim() || title;
  const year = title.match(/\b(?:19|20)\d{2}\b/)?.[0];
  const hits = (await lookup('search/multi', { query, include_adult: 'false' })).results.filter(
    (r: any) => (r.media_type === 'tv' || (!episode && r.media_type === 'movie')) && Number.isSafeInteger(r.id),
  );
  const hit =
    hits.find((r: any) => year && (r.release_date || r.first_air_date || '').startsWith(year)) || hits[0];
  if (!hit) return null;
  const kind = hit.media_type;
  const item = await lookup(kind + '/' + hit.id, { append_to_response: 'credits' });
  return {
    name: item.title || item.name,
    kind,
    year: (item.release_date || item.first_air_date || '').slice(0, 4),
    rating: Number(item.vote_average || 0).toFixed(1),
    overview: String(item.overview || '').slice(0, 2500),
    cast: (item.credits?.cast || []).slice(0, 6).map((r: any) => r.name),
    poster: /^\/[\w-]+\.jpg$/.test(item.poster_path) ? 'https://image.tmdb.org/t/p/w500' + item.poster_path : null,
  };
}

async function source(id: string) {
  const file = path.join(videoPath(id), 'source');
  const handle = await open(file, 'r');
  const bytes = Buffer.alloc(16);
  try {
    await handle.read(bytes, 0, 16, 0);
  } finally {
    await handle.close();
  }
  // Force a supported container. Do not autodetect playlists or remote URLs.
  const mov = bytes.toString('ascii', 4, 8) === 'ftyp';
  if (!mov && bytes.readUInt32BE(0) !== 0x1a45dfa3) throw Error('container');
  return {
    mov,
    file,
    args: ['-protocol_whitelist', 'file', '-f', mov ? 'mov' : 'matroska', '-threads', '1', '-i', file],
  };
}
const opts = {
  windowsHide: true,
  maxBuffer: 256 * 1024,
  killSignal: 'SIGKILL' as const,
  env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
};
function encode(args: string[], timeout: number, signal: AbortSignal) {
  const task = exec(ffmpeg, ['-nostdin', '-v', 'error', '-y', '-filter_threads', '1', ...args], {
    ...opts,
    timeout,
    signal,
  });
  if (task.child.pid)
    try {
      setPriority(task.child.pid, constants.priority.PRIORITY_LOW);
    } catch {
      /* best effort */
    }
  return task;
}

export function createProcessor(notify: (channel: string) => void) {
  // A feature-length conversion must not delay inspection of new originals.
  const jobs = new Map<string, AbortController>();
  const running = new Set<'inspect' | 'convert'>();
  run("UPDATE cinema_videos SET status='queued' WHERE status='probing'");
  run("UPDATE cinema_variants SET status='queued' WHERE status='encoding'");
  async function inspect(id: string, signal: AbortSignal) {
    const { mov, args } = await source(id);
    const result = await exec(
      ffprobe,
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration:stream=codec_type,codec_name,width,height,pix_fmt',
        '-of',
        'json',
        ...args,
      ],
      { ...opts, timeout: 30000, signal },
    );
    const probe = JSON.parse(result.stdout);
    const v = probe.streams.find((s: any) => s.codec_type === 'video');
    const audio = probe.streams.find((s: any) => s.codec_type === 'audio');
    const duration = Number(probe.format.duration);
    if (!v?.width || !v.height || v.width * v.height > 8192 * 4320 || !Number.isFinite(duration) || duration <= 0)
      throw Error('video');
    const original =
      mov &&
      v.codec_name === 'h264' &&
      ['yuv420p', 'yuvj420p'].includes(v.pix_fmt) &&
      (!audio || audio.codec_name === 'aac')
        ? 'video/mp4'
        : !mov &&
            ['vp8', 'vp9', 'av1'].includes(v.codec_name) &&
            (!audio || ['opus', 'vorbis'].includes(audio.codec_name))
          ? 'video/webm'
          : null;
    let thumb = 0;
    try {
      await encode(
        [
          '-ss',
          String(Math.min(duration / 4, 30)),
          ...args,
          '-map',
          '0:v:0',
          '-frames:v',
          '1',
          '-vf',
          'scale=480:-2',
          '-threads',
          '1',
          path.join(videoPath(id), 'cover.jpg'),
        ],
        30000,
        signal,
      );
      thumb = 1;
    } catch {
      /* Optional preview. */
    }
    if (signal.aborted) return;
    run(
      "UPDATE cinema_videos SET status='ready',duration=?,width=?,height=?,original=?,thumb=? WHERE id=?",
      duration,
      v.width,
      v.height,
      original,
      thumb,
      id,
    );
    if (!original || v.height > 720)
      run('INSERT OR IGNORE INTO cinema_variants(video,height) VALUES(?,?)', id, Math.min(720, v.height));
    if (v.height > 360)
      run('INSERT OR IGNORE INTO cinema_variants(video,height) VALUES(?,360)', id);
  }
  async function transcode(id: string, height: number, duration: number, controller: AbortController) {
    const { args } = await source(id);
    const target = path.join(videoPath(id), height + '.mp4');
    const temp = target + '.tmp.mp4';
    const rate = height <= 360 ? 650 : height <= 480 ? 1100 : height <= 720 ? 2200 : height <= 1080 ? 4200 : 9000;
    const limit = space();
    if (limit < (rate + 160) * duration * 150) throw Error('space');
    const timer = setInterval(() => {
      try {
        if (space() < 64 * 1024 ** 2) controller.abort();
      } catch {
        controller.abort();
      }
    }, 3000);
    try {
      await encode(
        [
          ...args,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-sn',
          '-dn',
          '-map_metadata',
          '-1',
          '-vf',
          'scale=-2:' + Math.max(2, Math.floor(height / 2) * 2) + ',format=yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-force_key_frames',
          'expr:gte(t,n_forced*2)',
          '-threads',
          '1',
          '-crf',
          '22',
          '-maxrate',
          rate + 'k',
          '-bufsize',
          rate * 2 + 'k',
          '-c:a',
          'aac',
          '-ac',
          '2',
          '-b:a',
          '128k',
          '-movflags',
          '+faststart',
          temp,
        ],
        Math.min(2 ** 31 - 1, Math.max(600000, Math.ceil(duration * 12000))),
        controller.signal,
      );
      await rename(temp, target);
      run("UPDATE cinema_variants SET status='ready' WHERE video=? AND height=?", id, height);
    } finally {
      clearInterval(timer);
      await rm(temp, { force: true }).catch(() => {});
    }
  }
  async function pump(queue: 'inspect' | 'convert') {
    if (running.has(queue)) return;
    running.add(queue);
    try {
      while (true) {
        const row =
          queue === 'inspect'
            ? one("SELECT id,channel_id FROM cinema_videos WHERE status='queued' ORDER BY updated LIMIT 1")
            : one(
                "SELECT v.id,v.channel_id,v.duration,q.height FROM cinema_variants q JOIN cinema_videos v ON v.id=q.video WHERE q.status='queued' AND v.status='ready' ORDER BY q.rowid LIMIT 1",
              );
        if (!row) break;
        const { id, channel_id, height } = row;
        const controller = new AbortController();
        jobs.set(id, controller);
        try {
          if (height) {
            run("UPDATE cinema_variants SET status='encoding' WHERE video=? AND height=?", id, height);
            try {
              await transcode(id, height, row.duration, controller);
            } catch (err: any) {
              if (controller.signal.aborted || err.message === 'space' || err.code === 'ENOENT') throw err;
              // Only retry short jobs automatically. Never repeat a multi-hour encode.
              if (row.duration > 300) throw err;
              await new Promise((resolve) => setTimeout(resolve, 1500));
              if (controller.signal.aborted) throw err;
              await transcode(id, height, row.duration, controller);
            }
          } else {
            run("UPDATE cinema_videos SET status='probing' WHERE id=?", id);
            await inspect(id, controller.signal);
          }
        } catch (err: any) {
          if (controller.signal.aborted && !one("SELECT 1 FROM cinema_videos WHERE id=? AND status!='deleting'", id)) continue;
          if (height) {
            const reason = err.message === 'space' ? 'space' : err.signal || err.code || 'unknown';
            console.warn('[cinema] conversion failed', { height, reason });
            run("UPDATE cinema_variants SET status='failed' WHERE video=? AND height=?", id, height);
          }
          else
            run(
              "UPDATE cinema_videos SET status='failed',error=? WHERE id=?",
              err.code === 'ENOENT' ? 'FFmpeg indisponível.' : 'Vídeo inválido ou formato incompatível.',
              id,
            );
        } finally {
          jobs.delete(id);
          notify(channel_id);
          if (!height) wake();
        }
      }
    } finally {
      running.delete(queue);
    }
  }
  function wake() {
    void Promise.all([pump('inspect'), pump('convert')]).catch(() =>
      console.error('[cinema] Falha na fila de mídia'),
    );
  }
  setImmediate(wake);
  return {
    wake,
    async remove(id: string) {
      jobs.get(id)?.abort();
      try {
        await rm(videoPath(id), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
        run("DELETE FROM cinema_videos WHERE id=? AND status='deleting'", id);
        return true;
      } catch (err: any) {
        console.warn('[cinema] Falha ao remover mídia', { id, code: err.code });
        return false;
      }
    },
  };
}
