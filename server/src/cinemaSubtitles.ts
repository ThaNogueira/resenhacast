// Conversão segura de legendas (.srt / .ass / .vtt) para WebVTT UTF-8 e gerenciamento de trilhas enviadas por sala.
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type SubtitleTrackMeta = {
  id: string;
  label: string;
  language: string;
  source: 'embedded' | 'torrent' | 'uploaded';
  url: string;
};

/** Decodifica Buffer priorizando UTF-8 válido e recorrendo a Latin-1 (comum em SRT antigos em PT-BR). */
export function decodeSubtitleBuffer(buf: Buffer): string {
  // Strip UTF-8 BOM if present
  const clean = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? buf.subarray(3) : buf;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(clean);
  } catch {
    return clean.toString('latin1');
  }
}

function assTimeToVtt(raw: string): string {
  const m = /^(\d+):(\d{2}):(\d{2})\.(\d{2,3})$/.exec(raw.trim());
  if (!m) return '00:00:00.000';
  const hh = m[1].padStart(2, '0');
  const ms = m[4].length === 2 ? m[4] + '0' : m[4].slice(0, 3);
  return `${hh}:${m[2]}:${m[3]}.${ms}`;
}

/** Converte conteúdo .srt, .vtt ou .ass/.ssa em WebVTT limpo. */
export function toWebVtt(rawText: string): string {
  const normalized = rawText.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return 'WEBVTT\n\n';
  if (/^WEBVTT(?:\s|$)/i.test(normalized)) {
    return normalized + '\n';
  }

  // ASS / SSA dialogue extraction fallback
  if (/^\[Script Info\]/im.test(normalized) || /^Dialogue:\s/im.test(normalized)) {
    const cues: string[] = ['WEBVTT', ''];
    for (const line of normalized.split('\n')) {
      if (!line.startsWith('Dialogue:')) continue;
      const parts = line.slice(9).split(',');
      if (parts.length < 10) continue;
      const start = assTimeToVtt(parts[1]);
      const end = assTimeToVtt(parts[2]);
      const body = parts
        .slice(9)
        .join(',')
        .replace(/\{[^}]*\}/g, '')
        .replace(/\\N/gi, '\n')
        .replace(/\\n/g, '\n')
        .replace(/\\h/g, ' ')
        .trim();
      if (!body) continue;
      cues.push(`${start} --> ${end}`, body, '');
    }
    return cues.join('\n');
  }

  // SRT -> WebVTT: convert comma millisecond separator on timestamp lines and strip numeric sequence indices if malformed
  const lines = normalized.split('\n');
  const out: string[] = ['WEBVTT', ''];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\d{1,2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{3}/.test(line)) {
      out.push(line.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2'));
    } else if (/^\d{1,2}:\d{2}[,.]\d{3}\s*-->\s*\d{1,2}:\d{2}[,.]\d{3}/.test(line)) {
      out.push(
        line.replace(/(\b\d{1,2}:\d{2}),(\d{3})/g, (_m, mmss, ms) => `00:${mmss.padStart(5, '0')}.${ms}`),
      );
    } else {
      out.push(line.replace(/<font[^>]*>|<\/font>/gi, ''));
    }
  }
  return out.join('\n') + '\n';
}

export class UploadedSubtitleStore {
  private readonly tracksByChannel = new Map<string, Array<{ id: string; label: string; language: string; filePath: string }>>();

  constructor(private readonly baseDir: string) {}

  async add(channelId: string, label: string, rawBuf: Buffer, language = 'por'): Promise<SubtitleTrackMeta> {
    if (!rawBuf.length || rawBuf.length > 2 * 1024 * 1024) {
      throw new Error('Arquivo de legenda inválido ou maior que 2 MiB.');
    }
    const vtt = toWebVtt(decodeSubtitleBuffer(rawBuf));
    if (!vtt.includes('-->')) {
      throw new Error('Nenhuma legenda válida encontrada (.srt, .vtt ou .ass).');
    }
    const dir = path.join(this.baseDir, channelId);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const id = 'up-' + randomUUID().slice(0, 8);
    const filePath = path.join(dir, `${id}.vtt`);
    await writeFile(filePath, vtt, 'utf8');
    const cleanLabel = label.replace(/\.[^.]+$/, '').replace(/[\r\n\x00-\x1f]/g, ' ').trim().slice(0, 64) || 'Legenda enviada';
    const list = this.tracksByChannel.get(channelId) ?? [];
    list.push({ id, label: `${cleanLabel} (Enviada)`, language, filePath });
    this.tracksByChannel.set(channelId, list.slice(-12));
    return {
      id,
      label: `${cleanLabel} (Enviada)`,
      language,
      source: 'uploaded',
      url: `/api/cinema/${channelId}/subtitles/${id}.vtt`,
    };
  }

  list(channelId: string): SubtitleTrackMeta[] {
    return (this.tracksByChannel.get(channelId) ?? []).map((t) => ({
      id: t.id,
      label: t.label,
      language: t.language,
      source: 'uploaded',
      url: `/api/cinema/${channelId}/subtitles/${t.id}.vtt`,
    }));
  }

  resolvePath(channelId: string, subId: string): string | null {
    const clean = subId.replace(/\.vtt$/i, '');
    return (this.tracksByChannel.get(channelId) ?? []).find((t) => t.id === clean)?.filePath ?? null;
  }

  clear(channelId: string) {
    this.tracksByChannel.delete(channelId);
    void rm(path.join(this.baseDir, channelId), { recursive: true, force: true }).catch(() => {});
  }
}
