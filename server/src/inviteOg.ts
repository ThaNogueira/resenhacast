import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

export interface InviteOgPreview {
  name: string;
  icon: string;
  memberCount: number;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

let cachedDefaultPng: Buffer | null = null;

/** Generates a 256x256 ResenhaCast PNG icon for Open Graph cards when a server has no custom icon. */
export function defaultInviteIconPng(): Buffer {
  if (cachedDefaultPng) return cachedDefaultPng;
  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const officialPath = path.join(dir, '..', 'public', 'assets', 'resenhacast', '07-web', 'icon-256x256.png');
    if (fs.existsSync(officialPath)) {
      cachedDefaultPng = fs.readFileSync(officialPath);
      return cachedDefaultPng;
    }
  } catch { /* fallback below */ }
  const size = 256;
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);

  const setPx = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = y * stride + 1 + x * 4;
    raw[idx] = r;
    raw[idx + 1] = g;
    raw[idx + 2] = b;
    raw[idx + 3] = a;
  };

  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < size; x++) {
      // Base slate background (#141820)
      let r = 20, g = 24, b = 32;
      const dx = x - 128;
      const dy = y - 128;
      const dist = Math.hypot(dx, dy);

      // Subtle radial glow
      if (dist < 110) {
        const glow = (1 - dist / 110) * 0.25;
        r = Math.round(r + 75 * glow);
        g = Math.round(g + 158 * glow);
        b = Math.round(b + 255 * glow);
      }

      // Outer accent ring (#4b9eff)
      if (dist >= 92 && dist <= 100) {
        r = 75; g = 158; b = 255;
      }

      // Mascot head / cap silhouette
      const inCap = y >= 54 && y <= 100 && Math.abs(dx) <= 62 && (dx * dx) / (62 * 62) + ((y - 100) * (y - 100)) / (48 * 48) <= 1;
      const inBrim = y >= 96 && y <= 108 && dx >= -70 && dx <= 76;
      const inFace = y >= 108 && y <= 194 && Math.abs(dx) <= 58 && (dx * dx) / (58 * 58) + ((y - 108) * (y - 108)) / (86 * 86) <= 1;

      if (inFace) { r = 31; g = 37; b = 49; }
      if (inCap) { r = 75; g = 158; b = 255; }
      if (inBrim) { r = 241; g = 245; b = 249; }

      // Eyes
      const leftEye = Math.abs(x - 102) <= 7 && Math.abs(y - 134) <= 11;
      const rightEye = Math.abs(x - 154) <= 7 && Math.abs(y - 134) <= 11;
      if (leftEye || rightEye) { r = 241; g = 245; b = 249; }

      // Smile
      const smileDist = Math.hypot(dx, y - 156);
      if (y >= 158 && y <= 178 && smileDist >= 20 && smileDist <= 28 && Math.abs(dx) <= 28) {
        r = 241; g = 245; b = 249;
      }

      setPx(x, y, r, g, b);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 6 });
  cachedDefaultPng = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return cachedDefaultPng;
}

export function decodeServerIcon(icon: string): { mime: string; buffer: Buffer } | null {
  const match = icon.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length) return null;
  return { mime: match[1], buffer };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function injectInviteMeta(
  html: string,
  options: { origin: string; code: string; preview: InviteOgPreview | null },
): string {
  const { origin, code, preview } = options;
  const safeUrl = `${origin}/invite/${encodeURIComponent(code)}`;
  const imageUrl = `${safeUrl}/image`;

  const title = preview ? `${preview.name} · ResenhaCast` : 'Convite inválido · ResenhaCast';
  const ogSiteName = preview ? 'ResenhaCast · Convite para servidor' : 'ResenhaCast';
  const ogTitle = preview ? preview.name : 'Convite inválido ou expirado';
  const memberLabel = preview
    ? `${preview.memberCount} ${preview.memberCount === 1 ? 'membro' : 'membros'}`
    : '';
  const ogDescription = preview
    ? `Você foi convidado para entrar em ${preview.name} (${memberLabel}). Clique para aceitar o convite no ResenhaCast.`
    : 'Este link de convite não é mais válido. Peça um novo convite no ResenhaCast.';
  const themeColor = preview ? '#39B9EB' : '#ef4444';

  const metaTags = [
    `<meta name="theme-color" content="${themeColor}" />`,
    `<meta name="description" content="${escapeHtml(ogDescription)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${escapeHtml(ogSiteName)}" />`,
    `<meta property="og:title" content="${escapeHtml(ogTitle)}" />`,
    `<meta property="og:description" content="${escapeHtml(ogDescription)}" />`,
    `<meta property="og:url" content="${escapeHtml(safeUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(imageUrl)}" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${escapeHtml(ogTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(ogDescription)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(imageUrl)}" />`,
  ].join('\n    ');

  let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`).replace(/<meta\s+name="theme-color"[^>]*>\s*/gi, '');
  if (out.includes('</head>')) {
    out = out.replace('</head>', `    ${metaTags}\n  </head>`);
  } else {
    out = `<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8" /><title>${escapeHtml(title)}</title>${metaTags}</head><body></body></html>`;
  }
  return out;
}
