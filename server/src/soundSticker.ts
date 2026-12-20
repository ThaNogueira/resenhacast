import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const exec = promisify(execFile);
const options = { windowsHide: true, timeout: 25000, maxBuffer: 65536, killSignal: 'SIGKILL' as const };
let active = 0;

export async function soundSticker(bytes: Buffer, webm: boolean, fail: (status: number, message: string) => never) {
  if (active >= 2) return fail(429, 'Outras figurinhas em processamento. Tente novamente em alguns segundos.');
  active++;
  let dir: string | undefined;
  try {
    dir = await mkdtemp(join(tmpdir(), 'rc-sticker-'));
    const input = join(dir, 'clip');
    const output = join(dir, 'sticker.mp4');
    await writeFile(input, bytes, { mode: 0o600 });
    const source = ['-protocol_whitelist', 'file', '-f', webm ? 'matroska' : 'mov', '-threads', '1', '-i', input];
    const { stdout } = await exec(process.env.FFPROBE_PATH || 'ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height,duration', '-of', 'json', ...source,
    ], options);
    const info = JSON.parse(stdout);
    const video = info.streams.find((s: any) => s.codec_type === 'video');
    const audio = info.streams.find((s: any) => s.codec_type === 'audio');
    if (!video || !audio || !(video.width * video.height <= 4096 * 2160)) throw Error();
    const duration = Number(info.format.duration);
    if (!(duration > 0 && duration <= 8) || +video.duration > 8 || +audio.duration > 8) throw Error();
    await exec(process.env.FFMPEG_PATH || 'ffmpeg', [
      '-nostdin', '-v', 'error', '-filter_threads', '1', ...source, '-map', '0:v:0', '-map', '0:a:0',
      '-map_metadata', '-1', '-map_chapters', '-1', '-t', '8',
      '-vf', "fps=24,scale='if(gte(iw,ih),320,-2)':'if(gte(iw,ih),-2,320)',setsar=1,format=yuv420p",
      '-c:v', 'libx264', '-threads', '1', '-preset', 'veryfast', '-crf', '23', '-maxrate', '800k', '-bufsize', '1200k',
      '-c:a', 'aac', '-ac', '1', '-ar', '48000', '-b:a', '96k', '-movflags', '+faststart', output,
    ], options);
    const checked = await exec(process.env.FFPROBE_PATH || 'ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,nb_frames', '-of', 'json', output,
    ], options);
    const encoded = JSON.parse(checked.stdout);
    if (!(Number(encoded.format.duration) <= 8) ||
        !['video', 'audio'].every(kind => encoded.streams.some((s: any) => s.codec_type === kind && +s.nb_frames > 0)))
      throw Error();
    const result = await readFile(output);
    if (!result.length || result.length > 4 * 1024 ** 2) throw Error();
    return result;
  } catch (err: any) {
    if (err.code === 'ENOENT') return fail(503, 'Conversor de figurinhas indisponível.');
    return fail(400, 'Envie um vídeo válido com áudio de até 8 segundos.');
  } finally {
    active--;
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
