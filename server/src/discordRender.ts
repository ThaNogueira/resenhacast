import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts, loadImage, type Image, type SKRSContext2D } from '@napi-rs/canvas';
import type { CartinhaCardItem, CartinhaPublicProfile, CartinhaRarityItem } from './cartinha.js';
import type { DiscordParticipantLive } from './community.js';
import { pickRandomCartinhaCharacter, type LoadedCartinhaCharacter } from './cartinhaCharacters.js';
import { encodeAnimatedGif, type GifFrameInput } from './gifEncoder.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Official ResenhaCast palette — restrained, editorial dark mode (zero neon slop)
export const RC_COLORS = {
  bg: '#101216',
  surface: '#171A21',
  surface2: '#1F232D',
  hairline: 'rgba(255, 255, 255, 0.09)',
  hairlineStrong: 'rgba(255, 255, 255, 0.16)',
  text: '#F5F7FA',
  textDim: '#A1A8B8',
  textMute: '#6C7486',
  cyan: '#39B9EB',
  online: '#39D89B',
  live: '#F43F5E',
  warn: '#FBBF24',
} as const;

const FONT_FAMILY = 'Jost, "Segoe UI", "DejaVu Sans", sans-serif';
let fontsRegistered = false;

export function ensureFontsRegistered() {
  if (fontsRegistered) return;
  fontsRegistered = true;
  const fontBase = path.resolve(__dirname, '..', 'node_modules', '@fontsource', 'jost', 'files');
  const weights = [400, 500, 600, 700, 800];
  for (const w of weights) {
    for (const subset of ['latin-ext', 'latin']) {
      const fp = path.join(fontBase, `jost-${subset}-${w}-normal.woff2`);
      if (fs.existsSync(fp)) {
        try {
          GlobalFonts.registerFromPath(fp, 'Jost');
        } catch {}
      }
    }
  }
}

function resolveBrandFile(relPath: string): string | null {
  const candidates = [
    path.resolve(__dirname, '..', 'public', 'assets', 'resenhacast', relPath),
    path.resolve(__dirname, '..', '..', 'client', 'public', 'assets', 'resenhacast', relPath),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const brandImageCache = new Map<string, Image | null>();
async function loadBrandImage(relPath: string): Promise<Image | null> {
  if (brandImageCache.has(relPath)) return brandImageCache.get(relPath) ?? null;
  const full = resolveBrandFile(relPath);
  if (!full) {
    brandImageCache.set(relPath, null);
    return null;
  }
  try {
    const img = await loadImage(fs.readFileSync(full));
    brandImageCache.set(relPath, img);
    return img;
  } catch {
    brandImageCache.set(relPath, null);
    return null;
  }
}

async function safeLoadImage(source: Buffer | string | null | undefined): Promise<Image | null> {
  if (!source) return null;
  try {
    if (Buffer.isBuffer(source)) {
      if (!source.length) return null;
      return await loadImage(source);
    }
    if (typeof source === 'string' && /^https?:\/\//i.test(source)) {
      const res = await fetch(source, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > 8 * 1024 * 1024) return null;
      return await loadImage(buf);
    }
    return null;
  } catch {
    return null;
  }
}

function font(weight: number, size: number): string {
  return `${weight} ${size}px ${FONT_FAMILY}`;
}

function roundRectPath(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fillRoundRect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRoundRect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number, stroke: string | CanvasGradient, lineWidth = 1.5) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawCoverImage(ctx: SKRSContext2D, img: Image, x: number, y: number, w: number, h: number, radius = 0) {
  ctx.save();
  if (radius > 0) {
    roundRectPath(ctx, x, y, w, h, radius);
    ctx.clip();
  } else {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
  }
  const iw = img.width || 1;
  const ih = img.height || 1;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

function drawContainImage(ctx: SKRSContext2D, img: Image, x: number, y: number, w: number, h: number) {
  const iw = img.width || 1;
  const ih = img.height || 1;
  const scale = Math.min(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function truncateText(ctx: SKRSContext2D, text: string, maxWidth: number): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let lo = 0;
  let hi = clean.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(clean.slice(0, mid) + '…').width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return clean.slice(0, Math.max(1, lo)) + '…';
}

function wrapLines(ctx: SKRSContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let cur = '';
  for (let i = 0; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= maxWidth) {
      cur = next;
    } else {
      if (lines.length === maxLines - 1) {
        const rest = [cur, ...words.slice(i)].filter(Boolean).join(' ');
        lines.push(truncateText(ctx, rest, maxWidth));
        return lines;
      }
      if (cur) lines.push(cur);
      cur = words[i];
    }
  }
  if (cur) lines.push(truncateText(ctx, cur, maxWidth));
  return lines.slice(0, maxLines);
}

function initialsOf(name: string): string {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name || '?').trim().slice(0, 2).toUpperCase() || '?';
}

function colorHash(str: string): [string, string] {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  const palettes: [string, string][] = [
    ['#2686B0', '#163B54'],
    ['#238E6B', '#123D32'],
    ['#6B4BBF', '#2F1F5C'],
    ['#B93855', '#4E1726'],
    ['#B67822', '#4D320E'],
    ['#2D6FA8', '#152F4D'],
  ];
  return palettes[h % palettes.length];
}

function hexAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(57, 185, 235, ${alpha})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function drawCircleAvatar(
  ctx: SKRSContext2D,
  img: Image | null,
  name: string,
  cx: number,
  cy: number,
  radius: number,
  ringColor?: string,
  ringWidth = 3,
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) {
    const size = radius * 2;
    const iw = img.width || 1;
    const ih = img.height || 1;
    const scale = Math.max(size / iw, size / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    const [c1, c2] = colorHash(name);
    const g = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = font(700, Math.round(radius * 0.78));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initialsOf(name), cx, cy + 2);
  }
  ctx.restore();

  if (ringColor) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius + ringWidth / 2, 0, Math.PI * 2);
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = ringWidth;
    ctx.stroke();
  }
}

function drawPill(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  text: string,
  opts: {
    bg: string;
    border?: string;
    color: string;
    dotColor?: string;
    fontSize?: number;
    fontWeight?: number;
    px?: number;
    height?: number;
    radius?: number;
    alignRight?: boolean;
  },
): number {
  const fs = opts.fontSize ?? 18;
  const fw = opts.fontWeight ?? 700;
  const px = opts.px ?? 18;
  const h = opts.height ?? 42;
  const rad = opts.radius ?? h / 2;
  ctx.font = font(fw, fs);
  const textW = ctx.measureText(text).width;
  const dotW = opts.dotColor ? 20 : 0;
  const w = Math.ceil(textW + px * 2 + dotW);
  const drawX = opts.alignRight ? x - w : x;

  fillRoundRect(ctx, drawX, y, w, h, rad, opts.bg);
  if (opts.border) strokeRoundRect(ctx, drawX, y, w, h, rad, opts.border, 1.5);

  let tx = drawX + px;
  if (opts.dotColor) {
    ctx.beginPath();
    ctx.arc(tx + 5, y + h / 2, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = opts.dotColor;
    ctx.fill();
    tx += 20;
  }
  ctx.fillStyle = opts.color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, tx, y + h / 2 + 1);
  return w;
}

// ============================================================================
// 0. NATIVE DISCORD THUMBNAIL (Server Icon for Components V2 SectionBuilder)
// ============================================================================

export async function renderServerThumb(serverIconBuffer: Buffer | null, serverName: string): Promise<Buffer> {
  ensureFontsRegistered();
  const size = 160;
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  const [serverImg, brandIcon] = await Promise.all([
    safeLoadImage(serverIconBuffer),
    loadBrandImage('02-app-icons/app-icon-rounded-dark.png'),
  ]);

  if (serverImg) {
    drawCoverImage(ctx, serverImg, 0, 0, size, size, 32);
  } else if (brandIcon) {
    drawCoverImage(ctx, brandIcon, 0, 0, size, size, 32);
  } else {
    const [c1, c2] = colorHash(serverName);
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    fillRoundRect(ctx, 0, 0, size, size, 32, g);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = font(800, 62);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initialsOf(serverName), size / 2, size / 2 + 3);
  }
  strokeRoundRect(ctx, 1, 1, size - 2, size - 2, 32, 'rgba(255,255,255,0.14)', 2);
  return c.toBuffer('image/png');
}

// ============================================================================
// 1. /share FULL-BLEED STREAM STAGE (1280x720 Live | 1200x380 Waiting)
// ============================================================================

export interface ShareWidgetInput {
  status: 'waiting' | 'live' | 'ended';
  serverName: string;
  serverIconBuffer: Buffer | null;
  channelName: string;
  hostName: string;
  hostAvatarSource: Buffer | string | null;
  streamTitle: string;
  gameIconBuffer?: Buffer | null;
  thumbBuffer?: Buffer | null;
  startedAt: number;
  endedAt?: number;
  viewerCount: number;
  participants: Array<{
    displayName: string;
    avatarSource: Buffer | string | null;
    mic: boolean;
    deafened: boolean;
    screen: boolean;
    speaking: boolean;
  }>;
}

export async function renderShareWidget(input: ShareWidgetInput): Promise<Buffer> {
  ensureFontsRegistered();

  if (input.status === 'live') {
    // 100% FULL-BLEED 16:9 CINEMATIC STREAM PREVIEW (1280x720)
    // All metadata/participants live natively in Discord Components V2 around this stage!
    const w = 1280;
    const h = 720;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');

    const [thumbImg, gameIconImg, wordmarkImg, hostImg] = await Promise.all([
      safeLoadImage(input.thumbBuffer),
      safeLoadImage(input.gameIconBuffer),
      loadBrandImage('05-wordmarks/wordmark-horizontal-transparent.png'),
      safeLoadImage(input.hostAvatarSource),
    ]);

    ctx.fillStyle = '#0C0E12';
    ctx.fillRect(0, 0, w, h);

    if (thumbImg) {
      drawCoverImage(ctx, thumbImg, 0, 0, w, h, 0);
    } else {
      // Minimal architectural slate while waiting 1.5s for first frame (zero neon slop)
      ctx.fillStyle = RC_COLORS.bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w / 2, 120);
      ctx.lineTo(w / 2, h - 180);
      ctx.moveTo(220, h / 2 - 20);
      ctx.lineTo(w - 220, h / 2 - 20);
      ctx.stroke();

      drawCircleAvatar(ctx, hostImg, input.hostName, w / 2, h / 2 - 64, 58, RC_COLORS.live, 4);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = font(700, 42);
      ctx.fillStyle = RC_COLORS.text;
      ctx.fillText(truncateText(ctx, input.streamTitle || 'Transmissão ao vivo', 960), w / 2, h / 2 + 16);
      ctx.font = font(500, 24);
      ctx.fillStyle = RC_COLORS.textDim;
      ctx.fillText('Carregando prévia da tela em alta resolução…', w / 2, h / 2 + 72);
    }

    // Subtle top vignette for crisp HUD readability
    const topScrim = ctx.createLinearGradient(0, 0, 0, 124);
    topScrim.addColorStop(0, 'rgba(10, 12, 16, 0.72)');
    topScrim.addColorStop(1, 'rgba(10, 12, 16, 0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, w, 124);

    // Subtle bottom cinema vignette for large title legibility
    const botScrim = ctx.createLinearGradient(0, h - 220, 0, h);
    botScrim.addColorStop(0, 'rgba(10, 12, 16, 0)');
    botScrim.addColorStop(0.55, 'rgba(10, 12, 16, 0.68)');
    botScrim.addColorStop(1, 'rgba(10, 12, 16, 0.94)');
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, h - 220, w, 220);

    // Top-left solid high-contrast AO VIVO badge
    drawPill(ctx, 32, 28, 'AO VIVO', {
      bg: RC_COLORS.live,
      color: '#FFFFFF',
      dotColor: '#FFFFFF',
      fontSize: 22,
      fontWeight: 800,
      height: 46,
      px: 20,
      radius: 10,
    });

    // Top-right frosted viewer count badge
    const viewerTxt = input.viewerCount === 1
      ? '1 assistindo'
      : input.viewerCount > 1
        ? `${input.viewerCount} assistindo`
        : 'ResenhaCast Live';
    drawPill(ctx, w - 32, 28, viewerTxt, {
      bg: 'rgba(14, 16, 22, 0.82)',
      border: 'rgba(255, 255, 255, 0.16)',
      color: '#F5F7FA',
      dotColor: RC_COLORS.cyan,
      fontSize: 20,
      fontWeight: 600,
      height: 46,
      px: 20,
      radius: 10,
      alignRight: true,
    });

    // Bottom-left BIG game/stream title + host/channel line
    let lx = 36;
    const baseY = h - 108;
    if (gameIconImg) {
      drawCoverImage(ctx, gameIconImg, lx, baseY + 6, 66, 66, 14);
      strokeRoundRect(ctx, lx, baseY + 6, 66, 66, 14, 'rgba(255, 255, 255, 0.22)', 1.5);
      lx += 84;
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(800, 40);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(truncateText(ctx, input.streamTitle || 'Compartilhamento de tela', w - lx - 280), lx, baseY - 2);

    ctx.font = font(500, 23);
    ctx.fillStyle = 'rgba(245, 247, 250, 0.78)';
    ctx.fillText(
      truncateText(ctx, `${input.hostName}  ·  ${input.serverName} / ${input.channelName}`, w - lx - 280),
      lx,
      baseY + 46,
    );

    // Bottom-right clean official wordmark
    if (wordmarkImg) {
      const targetH = 28;
      const scale = targetH / (wordmarkImg.height || targetH);
      const drawW = Math.round((wordmarkImg.width || 160) * scale);
      ctx.globalAlpha = 0.9;
      ctx.drawImage(wordmarkImg, w - 36 - drawW, h - 54, drawW, targetH);
      ctx.globalAlpha = 1;
    }

    return canvas.toBuffer('image/png');
  }

  // WAITING / STANDBY EDITORIAL BANNER (1200x360) — bold, large, zero clutter
  const w = 1200;
  const h = 360;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const [hostImg, mascotImg, wordmarkImg] = await Promise.all([
    safeLoadImage(input.hostAvatarSource),
    loadBrandImage('01-mascote/mascote-principal-transparent.png'),
    loadBrandImage('05-wordmarks/wordmark-horizontal-transparent.png'),
  ]);

  ctx.fillStyle = RC_COLORS.bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural left bar
  ctx.fillStyle = input.status === 'waiting' ? RC_COLORS.cyan : '#52525B';
  ctx.fillRect(0, 0, 8, h);

  // Subtle hairline frame
  ctx.strokeStyle = RC_COLORS.hairline;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);

  // Subtle mascot resting quietly on far right (editorial negative space)
  if (mascotImg) {
    ctx.save();
    ctx.globalAlpha = 0.16;
    drawContainImage(ctx, mascotImg, w - 300, 42, 260, 260);
    ctx.restore();
  }

  const ringCol = input.status === 'waiting' ? RC_COLORS.cyan : '#64748B';
  drawCircleAvatar(ctx, hostImg, input.hostName, 114, 152, 62, ringCol, 4);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // Uppercase tracked eyebrow
  ctx.font = font(700, 18);
  ctx.fillStyle = input.status === 'waiting' ? RC_COLORS.cyan : RC_COLORS.textMute;
  ctx.fillText(
    input.status === 'waiting' ? 'AGUARDANDO CAPTURA NO DESKTOP' : 'TRANSMISSÃO ENCERRADA',
    210,
    72,
  );

  // Huge crisp headline
  ctx.font = font(800, 44);
  ctx.fillStyle = RC_COLORS.text;
  const headline = input.status === 'waiting'
    ? `${input.hostName} iniciou uma live`
    : `${input.hostName} encerrou a live`;
  ctx.fillText(truncateText(ctx, headline, 760), 210, 106);

  // Big clear channel & hint (kept cleanly left of mascot negative space)
  ctx.font = font(500, 24);
  ctx.fillStyle = RC_COLORS.textDim;
  const subText = input.status === 'waiting'
    ? `${input.serverName} / ${input.channelName} · A prévia aparecerá aqui automaticamente`
    : `${input.streamTitle || 'Compartilhamento de tela'} · ${input.serverName} / ${input.channelName}`;
  const subLines = wrapLines(ctx, subText, 650, 2);
  subLines.forEach((ln, idx) => ctx.fillText(ln, 210, 166 + idx * 32));

  // Bottom minimal rule + wordmark
  ctx.strokeStyle = RC_COLORS.hairline;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(52, h - 76);
  ctx.lineTo(w - 52, h - 76);
  ctx.stroke();

  if (wordmarkImg) {
    const targetH = 26;
    const scale = targetH / (wordmarkImg.height || targetH);
    const drawW = Math.round((wordmarkImg.width || 160) * scale);
    ctx.drawImage(wordmarkImg, 52, h - 52, drawW, targetH);
  }
  ctx.font = font(500, 19);
  ctx.fillStyle = RC_COLORS.textMute;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('RESENHAX  ·  APP.RESENHACAST.ONLINE', w - 52, h - 38);

  return canvas.toBuffer('image/png');
}

// ============================================================================
// 2. /cartinha HIGH-SCALE VITRINE + PORTA-CHAVEIRO (1120x620)
// ============================================================================

const CARTINHA_FORMAT_PALETTES: Record<string, [string, string]> = {
  'analog-horror': ['#b5c27a', '#1c1f0f'],
  animal: ['#2dd4bf', '#134e4a'],
  anime: ['#ff5fa2', '#5b1fd1'],
  desenho: ['#ffd23f', '#e4572e'],
  donghua: ['#f7b500', '#b91c1c'],
  esportes: ['#3fd16b', '#0b5a2a'],
  futebol: ['#3fd16b', '#0b5a2a'],
  filmes: ['#d9b26a', '#2a1d0e'],
  games: ['#3d8bff', '#0a1a45'],
  livro: ['#c58b5a', '#3b2414'],
  manga: ['#8a8a8a', '#000000'],
  manhwa: ['#a78bfa', '#2e1065'],
  music: ['#1ed760', '#050805'],
  novela: ['#e11d48', '#4c0519'],
  outros: ['#e879f9', '#701a75'],
  pessoas: ['#fbbf77', '#9a3412'],
  pokemon: ['#ffcb05', '#2a75bb'],
  comics: ['#ff3b30', '#1d4ed8'],
  sanrio: ['#ffb3d1', '#e0457b'],
  serie: ['#22d3ee', '#0e3a5c'],
  tokusatsu: ['#ff6b1a', '#3a0a5c'],
  'visual-novels': ['#c4b5fd', '#1e3a8a'],
};

const RARITY_TONE_COLORS: Record<string, string> = {
  'lvl-1': '#94A3B8',
  'lvl-2': '#60A5FA',
  'lvl-3': '#34D399',
  'lvl-4': '#A78BFA',
  'lvl-5': '#FBBF24',
  'lvl-6': '#FB7185',
  'lvl-7': '#F472B6',
  'lvl-8': '#22D3EE',
  'lvl-9': '#FB923C',
  'lvl-10': '#FDE047',
  holo: '#C084FC',
  lent: '#38BDF8',
  shard: '#F43F5E',
  pix: '#4ADE80',
  inv: '#E2E8F0',
  prism: '#F472B6',
  sent: '#FDA4AF',
  christmas: '#EF4444',
  halloween: '#F97316',
  event: '#FBBF24',
};

function romanLvl(level: number): string {
  const map = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  return map[level] || String(level);
}

function assetHashOf(url: string | undefined): string | null {
  if (!url) return null;
  const clean = url.split('?')[0];
  const last = clean.split('/').pop() || '';
  return /^[0-9a-f]{24}\.(webp|png|jpg|jpeg|gif|svg)$/.test(last) ? last : null;
}

function drawHexagon(ctx: SKRSContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export async function renderCartinhaWidget(
  profile: CartinhaPublicProfile,
  getAsset: (assetHash: string) => Promise<Buffer | null>,
  pageIndex = 0,
): Promise<Buffer> {
  ensureFontsRegistered();

  const pages = profile.keychainPages || [];
  const safePageIdx = pages.length ? ((pageIndex % pages.length) + pages.length) % pages.length : 0;
  const kc = pages[safePageIdx] || { index: 0, border: null, cards: [] };
  const border = kc.border;
  const hasBorderArt = Boolean(border && (border.overlayUrl || border.imageUrl || border.backgroundUrl));
  const cards = (kc.cards || []).slice(0, 6);
  const hasKeychain = hasBorderArt || cards.length > 0;

  // High-scale, big typography so every card & stat is crystal-clear inside Discord!
  const w = hasKeychain ? 1160 : 600;
  const h = 640;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const accentFrom = profile.profileColor?.from || RC_COLORS.cyan;
  const accentTo = profile.profileColor?.to || '#7A5CFF';

  ctx.fillStyle = RC_COLORS.bg;
  ctx.fillRect(0, 0, w, h);

  const fetchAssetImg = async (url?: string): Promise<Image | null> => {
    const hash = assetHashOf(url);
    if (!hash) return null;
    const buf = await getAsset(hash);
    return safeLoadImage(buf);
  };

  const firstWork = profile.completedWorks?.[0];

  const [
    coverImg,
    avatarImg,
    frameImg,
    borderBgImg,
    borderMidImg,
    borderFrontImg,
    workLogoImg,
    ...cardImgs
  ] = await Promise.all([
    fetchAssetImg(profile.coverUrl),
    fetchAssetImg(profile.avatarUrl),
    fetchAssetImg(profile.avatarFrameUrl),
    fetchAssetImg(border?.backgroundUrl),
    fetchAssetImg(border?.imageUrl),
    fetchAssetImg(border?.overlayUrl),
    fetchAssetImg(firstWork?.logoUrl),
    ...cards.map(c => fetchAssetImg(c.thumbUrl || c.imageUrl)),
  ]);

  // ---- LEFT COLUMN: High-contrast Profile Block ----
  const leftW = hasKeychain ? 516 : w;
  ctx.fillStyle = RC_COLORS.surface;
  ctx.fillRect(0, 0, leftW, h);

  // Full-bleed banner on left column
  const bannerH = 166;
  if (coverImg) {
    drawCoverImage(ctx, coverImg, 0, 0, leftW, bannerH, 0);
  } else {
    const bgGrad = ctx.createLinearGradient(0, 0, leftW, bannerH);
    bgGrad.addColorStop(0, accentFrom);
    bgGrad.addColorStop(1, accentTo);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, leftW, bannerH);
  }
  const bScrim = ctx.createLinearGradient(0, 0, 0, bannerH);
  bScrim.addColorStop(0, 'rgba(16, 18, 22, 0.25)');
  bScrim.addColorStop(1, RC_COLORS.surface);
  ctx.fillStyle = bScrim;
  ctx.fillRect(0, 0, leftW, bannerH);

  // Top tags inside banner (big & legible)
  drawPill(ctx, 26, 22, 'CARTINHA', {
    bg: 'rgba(16, 18, 22, 0.78)',
    border: 'rgba(255,255,255,0.16)',
    color: '#FFFFFF',
    dotColor: accentFrom,
    fontSize: 15,
    fontWeight: 800,
    height: 34,
    px: 14,
    radius: 8,
  });

  if (profile.tradeLikes > 0) {
    drawPill(ctx, leftW - 26, 22, `${profile.tradeLikes} trocas`, {
      bg: 'rgba(16, 18, 22, 0.78)',
      border: hexAlpha(accentFrom, 0.45),
      color: '#F5F7FA',
      fontSize: 15,
      fontWeight: 700,
      height: 34,
      px: 14,
      radius: 8,
      alignRight: true,
    });
  }

  // Big Avatar + 1.3x Cartinha Frame
  const avR = 46;
  const avCx = 74;
  const avCy = 152;
  drawCircleAvatar(ctx, avatarImg, profile.displayName, avCx, avCy, avR, RC_COLORS.surface, 5);
  if (frameImg) {
    const fSize = avR * 2 * 1.3;
    ctx.drawImage(frameImg, avCx - fSize / 2, avCy - fSize / 2, fSize, fSize);
  }

  // Display name + Plus + Handle (BIG typography!)
  const nameX = 142;
  const nameY = 120;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(800, 32);
  const nameText = truncateText(ctx, profile.displayName, leftW - (profile.plus ? 255 : 166));
  if (profile.nameEffect === 'aurora') {
    const ng = ctx.createLinearGradient(nameX, nameY, nameX + 240, nameY);
    ng.addColorStop(0, '#63F5FF');
    ng.addColorStop(0.5, '#8E8BFF');
    ng.addColorStop(1, '#FF82D6');
    ctx.fillStyle = ng;
  } else if (profile.nameEffect === 'gold' || profile.nameEffect === 'plus') {
    const ng = ctx.createLinearGradient(nameX, nameY, nameX + 240, nameY);
    ng.addColorStop(0, '#FFE29A');
    ng.addColorStop(0.5, '#F5B952');
    ng.addColorStop(1, '#FFF0C2');
    ctx.fillStyle = ng;
  } else {
    ctx.fillStyle = '#FFFFFF';
  }
  ctx.fillText(nameText, nameX, nameY);
  const nameW = ctx.measureText(nameText).width;

  if (profile.plus) {
    const pg = ctx.createLinearGradient(nameX + nameW + 12, nameY + 6, nameX + nameW + 98, nameY + 34);
    pg.addColorStop(0, '#7A5CFF');
    pg.addColorStop(1, '#FF5C8A');
    fillRoundRect(ctx, nameX + nameW + 12, nameY + 6, 84, 28, 8, pg);
    ctx.font = font(800, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PLUS', nameX + nameW + 54, nameY + 20.5);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(500, 19);
  ctx.fillStyle = RC_COLORS.textDim;
  const handleLine = `@${profile.nickname}${profile.pronouns ? ` · ${profile.pronouns}` : ''}`;
  ctx.fillText(truncateText(ctx, handleLine, leftW - 166), nameX, nameY + 40);

  // Clean KPI strip (tonal surface blocks, BIG 34px numbers!)
  let curY = 224;
  const kpis: Array<{ val: string; label: string }> = [
    { val: String(profile.stats.totalCards), label: 'CARTAS' },
    { val: String(profile.stats.totalCharacters), label: 'PERSONAGENS' },
  ];
  if (profile.stats.friendsCount !== null) {
    kpis.push({ val: String(profile.stats.friendsCount), label: 'AMIGOS' });
  }
  const kpiGap = 12;
  const kpiW = (leftW - 52 - kpiGap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((k, i) => {
    const kx = 26 + i * (kpiW + kpiGap);
    fillRoundRect(ctx, kx, curY, kpiW, 84, 12, RC_COLORS.surface2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = font(800, 34);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(k.val, kx + kpiW / 2, curY + 12);
    ctx.font = font(700, 12.5);
    ctx.fillStyle = RC_COLORS.textMute;
    ctx.fillText(k.label, kx + kpiW / 2, curY + 56);
  });
  curY += 104;

  // Bio (big readable 18px)
  if (profile.bio) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(400, 18);
    ctx.fillStyle = 'rgba(245, 247, 250, 0.85)';
    const bioLines = wrapLines(ctx, profile.bio, leftW - 52, 2);
    bioLines.forEach((ln, i) => ctx.fillText(ln, 26, curY + i * 24));
    curY += bioLines.length * 24 + 18;
  }

  // Rarities (large 15px crisp pills, up to 2 rows)
  const rarities: CartinhaRarityItem[] = profile.stats.rarities || [];
  if (rarities.length) {
    let rx = 26;
    let ry = curY;
    let rowCount = 1;
    for (const r of rarities) {
      const txt = `${r.label}  ${r.count}`;
      ctx.font = font(600, 15);
      const pw = Math.ceil(ctx.measureText(txt).width + 32);
      if (rx + pw > leftW - 26) {
        rowCount++;
        if (rowCount > 2) break;
        rx = 26;
        ry += 38;
      }
      const dot = RARITY_TONE_COLORS[r.tone] || '#94A3B8';
      fillRoundRect(ctx, rx, ry, pw, 30, 8, RC_COLORS.surface2);
      ctx.beginPath();
      ctx.arc(rx + 12, ry + 15, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = dot;
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = RC_COLORS.text;
      ctx.fillText(txt, rx + 23, ry + 15.5);
      rx += pw + 8;
    }
    curY = ry + 48;
  }

  // Completed work hexagonal highlight
  if (firstWork && curY < h - 90) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(700, 13);
    ctx.fillStyle = RC_COLORS.textMute;
    ctx.fillText(`OBRAS COMPLETAS  ·  ${profile.completedWorks.length}`, 26, curY);
    curY += 24;

    fillRoundRect(ctx, 26, curY, leftW - 52, 68, 12, RC_COLORS.surface2);
    const [cFrom, cTo] = profile.collectorBadgeColor && /^#[0-9a-f]{6}$/i.test(profile.collectorBadgeColor)
      ? [profile.collectorBadgeColor, '#171522']
      : (CARTINHA_FORMAT_PALETTES[firstWork.formatSlug || ''] || ['#F3CF6B', '#7A5410']);
    const hx = 62;
    const hy = curY + 34;
    const hg = ctx.createLinearGradient(hx - 22, hy - 22, hx + 22, hy + 22);
    hg.addColorStop(0, cFrom);
    hg.addColorStop(1, cTo);
    drawHexagon(ctx, hx, hy, 23);
    ctx.fillStyle = hg;
    ctx.fill();
    drawHexagon(ctx, hx, hy, 19);
    ctx.fillStyle = '#15171D';
    ctx.fill();
    if (workLogoImg) {
      drawContainImage(ctx, workLogoImg, hx - 12, hy - 12, 24, 24);
    } else {
      ctx.font = font(800, 13);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initialsOf(firstWork.name), hx, hy + 1);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(700, 19);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(truncateText(ctx, firstWork.name, leftW - 140), 98, curY + 12);
    ctx.font = font(500, 15);
    ctx.fillStyle = RC_COLORS.textDim;
    const cntTxt = firstWork.characterCount === 1
      ? '1 personagem'
      : firstWork.characterCount > 1
        ? `${firstWork.characterCount} personagens`
        : 'Obra completa';
    ctx.fillText(cntTxt, 98, curY + 38);
  }

  // ---- RIGHT COLUMN: HUGE CRYSTAL-CLEAR CHAVEIRO / PORTA-CHAVEIRO ----
  if (hasKeychain) {
    // Crisp structural divider
    ctx.fillStyle = RC_COLORS.hairline;
    ctx.fillRect(leftW, 0, 1.5, h);

    const kcX = leftW + 2;
    const kcW = w - kcX;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(700, 15);
    ctx.fillStyle = RC_COLORS.textMute;
    const kcTitle = pages.length > 1 ? `CHAVEIRO  ·  PÁGINA ${safePageIdx + 1} DE ${pages.length}` : 'CHAVEIRO';
    ctx.fillText(kcTitle, kcX + 26, 20);

    ctx.textAlign = 'right';
    ctx.fillStyle = RC_COLORS.textDim;
    const kcCount = hasBorderArt ? `${cards.length} de 6` : `${cards.length} ${cards.length === 1 ? 'carta' : 'cartas'}`;
    ctx.fillText(kcCount, w - 26, 20);

    const drawCardTile = (card: CartinhaCardItem, img: Image | null, x: number, y: number, cw: number, ch: number) => {
      fillRoundRect(ctx, x, y, cw, ch, 12, '#0C0D12');
      if (img) drawCoverImage(ctx, img, x, y, cw, ch, 12);

      ctx.save();
      roundRectPath(ctx, x, y, cw, ch, 12);
      ctx.clip();
      const sc = ctx.createLinearGradient(0, y + ch * 0.56, 0, y + ch);
      sc.addColorStop(0, 'rgba(10, 11, 15, 0)');
      sc.addColorStop(1, 'rgba(10, 11, 15, 0.94)');
      ctx.fillStyle = sc;
      ctx.fillRect(x, y + ch * 0.56, cw, ch * 0.44);
      ctx.restore();

      const isSpecial = card.foil || (card.variant && card.variant !== 'standard');
      if (isSpecial) {
        const fg = ctx.createLinearGradient(x, y, x + cw, y + ch);
        fg.addColorStop(0, '#63F5FF');
        fg.addColorStop(0.5, '#C084FC');
        fg.addColorStop(1, '#FBBF24');
        strokeRoundRect(ctx, x, y, cw, ch, 12, fg, 2.5);
      } else {
        strokeRoundRect(ctx, x, y, cw, ch, 12, 'rgba(255, 255, 255, 0.16)', 1.2);
      }

      const lvl = `LVL ${romanLvl(card.level)}`;
      ctx.font = font(800, 13);
      const lw = Math.ceil(ctx.measureText(lvl).width + 14);
      fillRoundRect(ctx, x + 8, y + 8, lw, 22, 6, 'rgba(12, 13, 18, 0.86)');
      ctx.fillStyle = isSpecial ? '#FDE68A' : '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lvl, x + 8 + lw / 2, y + 19.5);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.font = font(700, 17);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(truncateText(ctx, card.name, cw - 16), x + 9, y + ch - (card.workName ? 24 : 9));
      if (card.workName) {
        ctx.font = font(500, 13);
        ctx.fillStyle = 'rgba(245, 247, 250, 0.78)';
        ctx.fillText(truncateText(ctx, card.workName, cw - 16), x + 9, y + ch - 8);
      }
    };

    const innerX = kcX + 24;
    const innerY = 50;
    const innerW = kcW - 48;
    const innerH = h - 72;

    if (hasBorderArt) {
      const pcSize = Math.min(innerW, innerH);
      const pcW = Math.round(pcSize * (902 / 912));
      const pcH = Math.round(pcSize);
      const pcX = Math.round(innerX + (innerW - pcW) / 2);
      const pcY = Math.round(innerY + (innerH - pcH) / 2);

      fillRoundRect(ctx, pcX, pcY, pcW, pcH, 16, '#12131A');
      if (borderBgImg) drawCoverImage(ctx, borderBgImg, pcX, pcY, pcW, pcH, 16);
      if (borderMidImg) drawCoverImage(ctx, borderMidImg, pcX, pcY, pcW, pcH, 16);

      const padX = Math.round(pcW * 0.085);
      const padY = Math.round(pcH * 0.095);
      const gap = 10;
      const cellW = (pcW - padX * 2 - gap * 2) / 3;
      const cellH = (pcH - padY * 2 - gap) / 2;

      for (let slotIdx = 0; slotIdx < 6; slotIdx++) {
        const col = slotIdx % 3;
        const row = Math.floor(slotIdx / 3);
        const sx = pcX + padX + col * (cellW + gap);
        const sy = pcY + padY + row * (cellH + gap);
        const idxInCards = cards.findIndex((c, i) => (c.slot ?? i) === slotIdx);
        if (idxInCards >= 0) {
          drawCardTile(cards[idxInCards], cardImgs[idxInCards], sx, sy, cellW, cellH);
        } else {
          fillRoundRect(ctx, sx, sy, cellW, cellH, 10, 'rgba(255,255,255,0.03)');
          strokeRoundRect(ctx, sx, sy, cellW, cellH, 10, 'rgba(255,255,255,0.08)', 1);
        }
      }

      if (borderFrontImg) {
        ctx.save();
        roundRectPath(ctx, pcX, pcY, pcW, pcH, 16);
        ctx.clip();
        ctx.drawImage(borderFrontImg, pcX, pcY, pcW, pcH);
        ctx.restore();
      }
    } else {
      const cols = cards.length === 1 ? 1 : cards.length === 2 ? 2 : 3;
      const rowsCnt = Math.ceil(cards.length / cols);
      const gap = 14;
      const cellW = Math.min(210, (innerW - gap * (cols - 1)) / cols);
      const cellH = Math.min(Math.round(cellW * 1.42), (innerH - gap * (rowsCnt - 1)) / rowsCnt);
      const totalW = cols * cellW + (cols - 1) * gap;
      const totalH = rowsCnt * cellH + (rowsCnt - 1) * gap;
      const startX = innerX + (innerW - totalW) / 2;
      const startY = innerY + (innerH - totalH) / 2;

      cards.forEach((card, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        drawCardTile(card, cardImgs[idx], startX + col * (cellW + gap), startY + row * (cellH + gap), cellW, cellH);
      });
    }
  }

  return canvas.toBuffer('image/png');
}

// ============================================================================
// 3. /resenha EDITORIAL HERO BANNER (1200x460 — 100% ANTI-AI-SLOP!)
// ============================================================================

export async function renderResenhaPromoWidget(): Promise<Buffer> {
  ensureFontsRegistered();
  const w = 1200;
  const h = 460;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const [mascotImg, wordmarkImg] = await Promise.all([
    loadBrandImage('01-mascote/mascote-principal-transparent.png'),
    loadBrandImage('05-wordmarks/wordmark-horizontal-transparent.png'),
  ]);

  // Flat deep charcoal canvas — zero radial blobs, zero generic gridlines, zero 4-card slop!
  ctx.fillStyle = RC_COLORS.bg;
  ctx.fillRect(0, 0, w, h);

  // Clean structural right tonal band
  ctx.fillStyle = RC_COLORS.surface;
  ctx.fillRect(760, 0, w - 760, h);
  ctx.fillStyle = RC_COLORS.hairline;
  ctx.fillRect(760, 0, 1.5, h);

  // Left razor-sharp official cyan accent edge
  ctx.fillStyle = RC_COLORS.cyan;
  ctx.fillRect(0, 0, 8, h);

  // Left Editorial Typography Stack
  const lx = 64;
  if (wordmarkImg) {
    const targetH = 36;
    const scale = targetH / (wordmarkImg.height || targetH);
    const drawW = Math.round((wordmarkImg.width || 180) * scale);
    ctx.drawImage(wordmarkImg, lx, 52, drawW, targetH);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(800, 68);
  ctx.fillStyle = RC_COLORS.text;
  ctx.fillText('Compartilha', lx, 122);
  ctx.fillStyle = RC_COLORS.cyan;
  ctx.fillText('e resenha.', lx, 196);

  ctx.font = font(500, 23);
  ctx.fillStyle = RC_COLORS.textDim;
  ctx.fillText('Voz cristalina  ·  Lives 1080p60  ·  Cineminha  ·  Radinho', lx, 294);

  // Minimal Swiss rule + metadata line
  ctx.fillStyle = RC_COLORS.cyan;
  ctx.fillRect(lx, 356, 56, 3);
  ctx.fillStyle = RC_COLORS.hairline;
  ctx.fillRect(lx + 66, 357, 560, 1);

  ctx.font = font(700, 17);
  ctx.fillStyle = RC_COLORS.textMute;
  ctx.fillText('APP.RESENHACAST.ONLINE   —   WINDOWS  ·  WEB  ·  IOS', lx, 382);

  // Right Showcase: Huge clean Mascot resting in generous negative space
  if (mascotImg) {
    drawContainImage(ctx, mascotImg, 815, 76, 330, 308);
  }

  return canvas.toBuffer('image/png');
}

// ============================================================================
// 4. CARTINHA RESET WINDOW ALERT BANNER & ANIMATED /JANELA GIF
// ============================================================================

export const CARTINHA_RESET_HOURS = [0, 8, 14, 20] as const;

export interface CartinhaWindowStatus {
  dateKey: string;
  hour: number;
  minute: number;
  second: number;
  nowTimeStr: string;
  prevHour: number;
  nextHour: number;
  nextHourLabel: string;
  prevHourLabel: string;
  nextUnix: number;
  remainingMs: number;
  remainingClock: string;
  remainingHuman: string;
  segmentIndex: number; // 0: 00->08, 1: 08->14, 2: 14->20, 3: 20->00
  segmentProgress: number; // 0..1 within current window segment
  timelineFraction: number; // 0..1 across 5 evenly-spaced nodes [00, 08, 14, 20, 00]
  percentInSegment: number; // 0..100 integer
  proximityLabel: string;
}

export function computeCartinhaWindowStatus(now = new Date()): CartinhaWindowStatus {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find(p => p.type === t)?.value || '00';
  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  const rawHour = Number(get('hour'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(get('minute'));
  const second = Number(get('second'));
  const dateKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const secOfDay = hour * 3600 + minute * 60 + second;
  const boundaries = [0, 8, 14, 20, 24];
  let segIdx = 0;
  for (let i = 0; i < 4; i++) {
    if (secOfDay >= boundaries[i] * 3600 && secOfDay < boundaries[i + 1] * 3600) {
      segIdx = i;
      break;
    }
  }

  const prevHour = boundaries[segIdx];
  const nextBoundary = boundaries[segIdx + 1];
  const nextHour = nextBoundary === 24 ? 0 : nextBoundary;
  const segStartSec = prevHour * 3600;
  const segEndSec = nextBoundary * 3600;
  const segDurationSec = segEndSec - segStartSec;
  const elapsedSec = Math.max(0, secOfDay - segStartSec);
  const remainingSec = Math.max(1, segEndSec - secOfDay);
  const segmentProgress = Math.max(0, Math.min(1, elapsedSec / segDurationSec));
  const timelineFraction = (segIdx + segmentProgress) / 4;

  let nextIso: string;
  if (nextBoundary < 24) {
    nextIso = `${dateKey}T${String(nextBoundary).padStart(2, '0')}:00:00-03:00`;
  } else {
    const tomorrow = new Date(Date.parse(`${dateKey}T12:00:00-03:00`) + 86_400_000);
    const tParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(tomorrow);
    const tg = (t: string) => tParts.find(p => p.type === t)?.value || '00';
    const nextDateKey = `${tg('year')}-${tg('month')}-${tg('day')}`;
    nextIso = `${nextDateKey}T00:00:00-03:00`;
  }
  const nextUnix = Math.floor(Date.parse(nextIso) / 1000);
  const remainingMs = remainingSec * 1000;

  const rh = Math.floor(remainingSec / 3600);
  const rm = Math.floor((remainingSec % 3600) / 60);
  const rs = remainingSec % 60;
  const remainingClock = `${String(rh).padStart(2, '0')}:${String(rm).padStart(2, '0')}:${String(rs).padStart(2, '0')}`;
  const remainingHuman = rh > 0
    ? `${rh}h ${String(rm).padStart(2, '0')}m ${String(rs).padStart(2, '0')}s`
    : rm > 0
      ? `${rm}m ${String(rs).padStart(2, '0')}s`
      : `${rs}s`;

  const percentInSegment = Math.round(segmentProgress * 100);
  let proximityLabel: string;
  if (remainingSec <= 15 * 60) proximityLabel = 'Quase virando! Fique pronto';
  else if (remainingSec <= 45 * 60) proximityLabel = 'Reta final para o reset';
  else if (segmentProgress >= 0.72) proximityLabel = 'Chegando perto da próxima janela';
  else if (segmentProgress >= 0.35) proximityLabel = 'No meio do caminho entre janelas';
  else proximityLabel = 'Janela recém-iniciada';

  return {
    dateKey,
    hour,
    minute,
    second,
    nowTimeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    prevHour,
    nextHour,
    prevHourLabel: `${String(prevHour).padStart(2, '0')}:00`,
    nextHourLabel: `${String(nextHour).padStart(2, '0')}:00`,
    nextUnix,
    remainingMs,
    remainingClock,
    remainingHuman,
    segmentIndex: segIdx,
    segmentProgress,
    timelineFraction,
    percentInSegment,
    proximityLabel,
  };
}

let cachedFrierenImg: Image | null | undefined;
async function loadFallbackFrierenImage(): Promise<Image | null> {
  if (cachedFrierenImg !== undefined) return cachedFrierenImg;
  const candidates = [
    path.resolve(__dirname, '..', 'assets', 'cartinha-frieren.jpg'),
    path.resolve(__dirname, '..', '..', 'server', 'assets', 'cartinha-frieren.jpg'),
  ];
  for (const fp of candidates) {
    if (fs.existsSync(fp)) {
      try {
        cachedFrierenImg = await loadImage(fs.readFileSync(fp));
        return cachedFrierenImg;
      } catch {}
    }
  }
  cachedFrierenImg = null;
  return null;
}

function drawCartinhaBadgePill(ctx: SKRSContext2D, x: number, y: number, accentColor: string) {
  fillRoundRect(ctx, x, y, 174, 42, 10, 'rgba(255, 255, 255, 0.06)');
  strokeRoundRect(ctx, x, y, 174, 42, 10, hexAlpha(accentColor, 0.42), 1.5);

  ctx.save();
  ctx.translate(x + 15, y + 8);
  ctx.save();
  ctx.translate(8, 2);
  ctx.rotate((7 * Math.PI) / 180);
  strokeRoundRect(ctx, 0, 0, 14, 19, 3, hexAlpha(accentColor, 0.72), 1.8);
  ctx.restore();
  fillRoundRect(ctx, 2, 4, 14, 19, 3, '#171625');
  strokeRoundRect(ctx, 2, 4, 14, 19, 3, RC_COLORS.cyan, 2);
  ctx.beginPath();
  ctx.arc(9.5, 13.5, 3.2, 0.55, Math.PI * 2 - 0.55);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = font(800, 17);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('CARTINHA', x + 46, y + 22);
}

function drawCharacterRightBackdrop(
  ctx: SKRSContext2D,
  w: number,
  h: number,
  charImg: Image | null,
  accent: string,
) {
  ctx.fillStyle = RC_COLORS.bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient glow behind character
  const glow = ctx.createRadialGradient(w * 0.8, h * 0.46, 20, w * 0.8, h * 0.48, h * 0.78);
  glow.addColorStop(0, hexAlpha(accent, 0.24));
  glow.addColorStop(1, 'rgba(16, 18, 22, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(w * 0.35, 0, w * 0.65, h);

  if (charImg) {
    const iw = charImg.width || 1;
    const ih = charImg.height || 1;
    // Place square character portrait cleanly on right 46% of banner
    const slotSize = Math.round(h * 1.04);
    const scale = Math.max(slotSize / iw, slotSize / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = w - dw + 14;
    const dy = (h - dh) * 0.24;
    ctx.drawImage(charImg, dx, dy, dw, dh);
  }

  // Smooth editorial left scrim for razor-sharp typography
  const fade = ctx.createLinearGradient(0, 0, w * 0.68, 0);
  fade.addColorStop(0, '#101216');
  fade.addColorStop(0.68, 'rgba(16, 18, 22, 0.96)');
  fade.addColorStop(0.84, 'rgba(16, 18, 22, 0.55)');
  fade.addColorStop(1, 'rgba(16, 18, 22, 0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, w * 0.7, h);

  // Bottom subtle gradient for crisp right-corner credit tag
  const bFade = ctx.createLinearGradient(0, h - 72, 0, h);
  bFade.addColorStop(0, 'rgba(16, 18, 22, 0)');
  bFade.addColorStop(1, 'rgba(16, 18, 22, 0.82)');
  ctx.fillStyle = bFade;
  ctx.fillRect(w * 0.52, h - 72, w * 0.48, 72);

  // Left accent bar
  const barG = ctx.createLinearGradient(0, 0, 0, h);
  barG.addColorStop(0, RC_COLORS.cyan);
  barG.addColorStop(1, accent);
  ctx.fillStyle = barG;
  ctx.fillRect(0, 0, 8, h);
}

export interface RenderedCartinhaAsset {
  buffer: Buffer;
  character: { id: string; name: string; work: string; accent: string } | null;
}

export async function renderCartinhaResetBannerWithMeta(
  windowHour?: number | null,
  preferCharId?: string,
): Promise<RenderedCartinhaAsset> {
  ensureFontsRegistered();
  const w = 1200;
  const h = 520;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const picked: LoadedCartinhaCharacter | null = await pickRandomCartinhaCharacter(preferCharId);
  const charImg = picked?.image || await loadFallbackFrierenImage();
  const accent = picked?.accent || '#8E8BFF';

  drawCharacterRightBackdrop(ctx, w, h, charImg, accent);

  const lx = 62;
  const pillY = 48;

  drawCartinhaBadgePill(ctx, lx, pillY, accent);

  // Dynamic Window Pill (e.g. JANELA 08:00)
  const winTxt = typeof windowHour === 'number' && Number.isInteger(windowHour)
    ? `JANELA ${String(windowHour).padStart(2, '0')}:00`
    : 'JANELA LIBERADA';
  drawPill(ctx, lx + 186, pillY, winTxt, {
    bg: 'rgba(57, 185, 235, 0.14)',
    border: 'rgba(57, 185, 235, 0.42)',
    color: '#D9F4FF',
    dotColor: RC_COLORS.online,
    fontSize: 16,
    fontWeight: 700,
    height: 42,
    px: 16,
    radius: 10,
  });

  // Huge headline
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(800, 84);
  const hGrad = ctx.createLinearGradient(lx, 120, lx + 440, 120);
  hGrad.addColorStop(0, '#FFFFFF');
  hGrad.addColorStop(0.65, '#E2F5FF');
  hGrad.addColorStop(1, accent);
  ctx.fillStyle = hGrad;
  ctx.fillText('Resetou!', lx, 114);

  // Main copy
  ctx.font = font(600, 32);
  ctx.fillStyle = '#F1F5F9';
  ctx.fillText('Vá resgatar os seus pacotes', lx, 224);
  ctx.fillStyle = RC_COLORS.cyan;
  ctx.fillText('e os seus selinhos.', lx, 266);

  ctx.font = font(400, 19);
  ctx.fillStyle = RC_COLORS.textDim;
  ctx.fillText('Os cooldowns da janela acabaram de virar.', lx, 322);

  // Official 4-window timeline (00:00 · 08:00 · 14:00 · 20:00)
  const lineY = 408;
  const lineStart = lx + 10;
  const lineEnd = lx + 470;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(lineStart, lineY);
  ctx.lineTo(lineEnd, lineY);
  ctx.stroke();

  CARTINHA_RESET_HOURS.forEach((hr, idx) => {
    const px = lineStart + ((lineEnd - lineStart) * idx) / (CARTINHA_RESET_HOURS.length - 1);
    const active = windowHour === hr;
    if (active) {
      ctx.beginPath();
      ctx.arc(px, lineY, 13, 0, Math.PI * 2);
      ctx.fillStyle = hexAlpha(accent, 0.3);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(px, lineY, active ? 7.5 : 5.5, 0, Math.PI * 2);
    ctx.fillStyle = active ? accent : '#2C3140';
    ctx.fill();
    ctx.strokeStyle = active ? '#FFFFFF' : 'rgba(255,255,255,0.28)';
    ctx.lineWidth = active ? 2 : 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.font = font(active ? 800 : 600, 15);
    ctx.fillStyle = active ? '#FFFFFF' : RC_COLORS.textMute;
    ctx.fillText(`${String(hr).padStart(2, '0')}:00`, px, lineY - 14);
  });

  // Footer meta
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(700, 15);
  ctx.fillStyle = RC_COLORS.textMute;
  ctx.fillText('CARTINHA.NET   ·   HORÁRIO DE BRASÍLIA   ·   RESENHAX', lx, 450);

  if (picked) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.font = font(700, 14);
    ctx.fillStyle = 'rgba(245, 247, 250, 0.78)';
    ctx.fillText(`${picked.name.toUpperCase()}  ·  ${picked.work.toUpperCase()}`, w - 24, h - 18);
  }

  return {
    buffer: canvas.toBuffer('image/png'),
    character: picked ? { id: picked.id, name: picked.name, work: picked.work, accent: picked.accent } : null,
  };
}

export async function renderCartinhaResetBanner(windowHour?: number | null): Promise<Buffer> {
  const { buffer } = await renderCartinhaResetBannerWithMeta(windowHour);
  return buffer;
}

// ============================================================================
// 5. ANIMATED /JANELA REAL-TIME 60-SECOND COUNTDOWN & TIMELINE GIF (960x440)
// ============================================================================

export interface RenderedCartinhaWindowGif extends RenderedCartinhaAsset {
  status: CartinhaWindowStatus;
  durationSec: number;
}

function formatClockFromSec(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export async function renderCartinhaWindowGif(opts?: {
  now?: Date;
  preferCharId?: string;
  durationSec?: number;
}): Promise<RenderedCartinhaWindowGif> {
  ensureFontsRegistered();
  const w = 960;
  const h = 440;
  const now = opts?.now || new Date();
  const durationSec = Math.max(10, Math.min(60, opts?.durationSec ?? 60));
  const status = computeCartinhaWindowStatus(now);
  const picked: LoadedCartinhaCharacter | null = await pickRandomCartinhaCharacter(opts?.preferCharId);
  const charImg = picked?.image || await loadFallbackFrierenImage();
  const accent = picked?.accent || '#8E8BFF';

  // Render static base layer ONCE — untouched pixels compress to ~0 bytes via GIF index-255 delta transparency!
  const baseCanvas = createCanvas(w, h);
  const bctx = baseCanvas.getContext('2d');
  drawCharacterRightBackdrop(bctx, w, h, charImg, accent);

  const lx = 44;
  const topY = 32;
  drawCartinhaBadgePill(bctx, lx, topY, accent);

  drawPill(bctx, lx + 186, topY, `PRÓXIMA · ${status.nextHourLabel}`, {
    bg: hexAlpha(accent, 0.18),
    border: hexAlpha(accent, 0.5),
    color: '#FFFFFF',
    dotColor: accent,
    fontSize: 15,
    fontWeight: 700,
    height: 42,
    px: 15,
    radius: 10,
  });

  // Eyebrow label
  bctx.textAlign = 'left';
  bctx.textBaseline = 'top';
  bctx.font = font(700, 14);
  bctx.fillStyle = RC_COLORS.textMute;
  bctx.fillText('PRÓXIMA JANELA DO CARTINHA EM', lx, 98);

  // Proximity & cycle info below timer
  bctx.font = font(600, 20);
  bctx.fillStyle = '#E6ECF5';
  bctx.fillText(status.proximityLabel, lx, 214);

  bctx.font = font(500, 15.5);
  bctx.fillStyle = RC_COLORS.textDim;
  bctx.fillText(
    `Ciclo ${status.prevHourLabel} → ${status.nextHourLabel}  ·  ${status.percentInSegment}% concluído  ·  Agora ${status.nowTimeStr} BRT`,
    lx,
    244,
  );

  // Static part of timeline (5 nodes: 00:00, 08:00, 14:00, 20:00, 00:00)
  const lineStart = lx + 16;
  const lineEnd = lx + 492;
  const lineLen = lineEnd - lineStart;
  const lineY = 342;
  const nodes = ['00:00', '08:00', '14:00', '20:00', '00:00'];
  const dotX = lineStart + lineLen * status.timelineFraction;
  const targetNodeIdx = status.segmentIndex + 1;

  fillRoundRect(bctx, lineStart, lineY - 3, lineLen, 6, 3, 'rgba(255, 255, 255, 0.12)');
  const fillW = Math.max(6, dotX - lineStart);
  const fillG = bctx.createLinearGradient(lineStart, lineY, dotX, lineY);
  fillG.addColorStop(0, RC_COLORS.cyan);
  fillG.addColorStop(1, accent);
  fillRoundRect(bctx, lineStart, lineY - 3, fillW, 6, 3, fillG);

  nodes.forEach((label, idx) => {
    const nx = lineStart + (lineLen * idx) / 4;
    const isPassed = idx <= status.segmentIndex;
    const isTarget = idx === targetNodeIdx;

    if (isTarget) {
      bctx.beginPath();
      bctx.arc(nx, lineY, 13, 0, Math.PI * 2);
      bctx.fillStyle = hexAlpha(accent, 0.25);
      bctx.fill();
    }

    bctx.beginPath();
    bctx.arc(nx, lineY, isTarget ? 7.5 : 5.5, 0, Math.PI * 2);
    bctx.fillStyle = isTarget ? accent : isPassed ? RC_COLORS.cyan : '#272B38';
    bctx.fill();
    bctx.strokeStyle = isTarget || isPassed ? '#FFFFFF' : 'rgba(255,255,255,0.28)';
    bctx.lineWidth = isTarget ? 2.2 : 1.5;
    bctx.stroke();

    bctx.textAlign = 'center';
    bctx.textBaseline = 'top';
    bctx.font = font(isTarget ? 800 : 600, isTarget ? 14.5 : 13.5);
    bctx.fillStyle = isTarget ? '#FFFFFF' : isPassed ? RC_COLORS.textDim : RC_COLORS.textMute;
    bctx.fillText(label, nx, lineY + 13);
  });

  // Floating current-time capsule right above the live marker dot
  const capW = 64;
  const capH = 26;
  const capX = Math.max(lx, Math.min(lineEnd - capW + 18, Math.round(dotX - capW / 2)));
  const capY = lineY - 40;
  fillRoundRect(bctx, capX, capY, capW, capH, 7, '#1B1F2A');
  strokeRoundRect(bctx, capX, capY, capW, capH, 7, hexAlpha(accent, 0.72), 1.5);
  bctx.textAlign = 'center';
  bctx.textBaseline = 'middle';
  bctx.font = font(800, 13.5);
  bctx.fillStyle = '#FFFFFF';
  bctx.fillText(status.nowTimeStr, capX + capW / 2, capY + capH / 2 + 0.5);

  // Footer
  bctx.textAlign = 'left';
  bctx.textBaseline = 'top';
  bctx.font = font(700, 13.5);
  bctx.fillStyle = RC_COLORS.textMute;
  bctx.fillText('CARTINHA.NET  ·  00:00 · 08:00 · 14:00 · 20:00  ·  RESENHAX', lx, 398);

  if (picked) {
    bctx.textAlign = 'right';
    bctx.textBaseline = 'bottom';
    bctx.font = font(700, 13);
    bctx.fillStyle = 'rgba(245, 247, 250, 0.8)';
    bctx.fillText(`${picked.name.toUpperCase()}  ·  ${picked.work.toUpperCase()}`, w - 20, h - 14);
  }

  // Render real-time second-by-second countdown frames!
  // 2 FPS (500ms/frame) -> 120 frames = 60.0 real seconds with exact 1s decrement + half-second heartbeat pulse
  const FPS = 2;
  const FRAME_DELAY_MS = 500;
  const TOTAL_FRAMES = durationSec * FPS;
  const baseRemSec = Math.max(0, Math.round(status.remainingMs / 1000));

  const frameCanvas = createCanvas(w, h);
  const ctx = frameCanvas.getContext('2d');
  const frames: GifFrameInput[] = [];

  // Pre-measure tabular slot width so digits NEVER jitter horizontally while ticking!
  ctx.font = font(800, 74);
  const digitW = Math.ceil(ctx.measureText('8').width);
  const colonW = Math.ceil(ctx.measureText(':').width) + 4;

  const numGrad = ctx.createLinearGradient(lx, 120, lx + digitW * 6 + colonW * 2, 120);
  numGrad.addColorStop(0, '#FFFFFF');
  numGrad.addColorStop(0.65, '#E4F7FF');
  numGrad.addColorStop(1, RC_COLORS.cyan);

  const drawClockAt = (secLeft: number, halfBeat: boolean) => {
    const ty = 120;
    ctx.textBaseline = 'top';
    ctx.font = font(800, 74);

    if (secLeft <= 0) {
      ctx.textAlign = 'left';
      ctx.fillStyle = RC_COLORS.online;
      ctx.fillText('RESETOU!', lx, ty);
      return lx + ctx.measureText('RESETOU!').width;
    }

    const clockStr = formatClockFromSec(secLeft);
    let cx = lx;
    for (let i = 0; i < clockStr.length; i++) {
      const ch = clockStr[i];
      if (ch === ':') {
        ctx.textAlign = 'center';
        ctx.fillStyle = halfBeat ? hexAlpha(accent, 0.35) : accent;
        ctx.fillText(':', cx + colonW / 2, ty - 2);
        cx += colonW;
      } else {
        ctx.textAlign = 'center';
        ctx.fillStyle = numGrad;
        ctx.fillText(ch, cx + digitW / 2, ty);
        cx += digitW;
      }
    }
    return cx;
  };

  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const elapsedSec = Math.floor(f / FPS);
    const halfBeat = (f % FPS) === 1;
    const secLeft = Math.max(0, baseRemSec - elapsedSec);

    ctx.drawImage(baseCanvas, 0, 0);

    // 1. Real ticking HH:MM:SS clock (fixed tabular digit slots -> zero jitter!)
    const endX = drawClockAt(secLeft, halfBeat);

    // 2. Heartbeat live dot next to the clock
    const liveX = endX + 22;
    const liveY = 158;
    const liveR = halfBeat ? 4.2 : 5.6;
    ctx.beginPath();
    ctx.arc(liveX, liveY, halfBeat ? 8.5 : 12, 0, Math.PI * 2);
    ctx.fillStyle = hexAlpha(RC_COLORS.online, halfBeat ? 0.14 : 0.28);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(liveX, liveY, liveR, 0, Math.PI * 2);
    ctx.fillStyle = RC_COLORS.online;
    ctx.fill();

    // 3. Breathing radar ring on the exact timeline marker dot
    const pulsePhase = (f % 4) / 4; // smooth 2-second radar wave
    const pulseR = 9 + pulsePhase * 12;
    const pulseAlpha = Math.max(0, (1 - pulsePhase) * 0.62);
    ctx.beginPath();
    ctx.arc(dotX, lineY, pulseR, 0, Math.PI * 2);
    ctx.strokeStyle = hexAlpha('#FFFFFF', pulseAlpha);
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(dotX, lineY, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(dotX, lineY, 4.8, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();

    const imgData = ctx.getImageData(0, 0, w, h);
    frames.push({ rgba: imgData.data, delayMs: FRAME_DELAY_MS });
  }

  // loop: false so after the 60 real seconds finish, it never jumps +60s backwards on old messages!
  const gifBuffer = encodeAnimatedGif(w, h, frames, { loop: false });
  return {
    buffer: gifBuffer,
    status,
    durationSec,
    character: picked ? { id: picked.id, name: picked.name, work: picked.work, accent: picked.accent } : null,
  };
}

// Keep CallWidget export for backward compatibility in tests while /call now renders natively in Components V2!
export interface CallWidgetInput {
  serverName: string;
  serverIconBuffer: Buffer | null;
  channelName: string;
  inviterName: string;
  inviterAvatarSource: Buffer | string | null;
  participants: Array<{
    displayName: string;
    avatarSource: Buffer | string | null;
    mic: boolean;
    cam: boolean;
    screen: boolean;
    deafened: boolean;
    speaking: boolean;
    gameName?: string;
  }>;
  cinemaTitle?: string;
  radioStation?: string;
}

export async function renderCallWidget(input: CallWidgetInput): Promise<Buffer> {
  return renderServerThumb(input.serverIconBuffer, input.serverName);
}

export function mapParticipantsForWidget(
  participants: DiscordParticipantLive[],
  resolveMedia: (value: string) => Buffer | null,
) {
  return participants.map(p => ({
    displayName: p.displayName,
    avatarSource: resolveMedia(p.avatar),
    mic: p.mic,
    cam: p.cam,
    screen: p.screen,
    deafened: p.deafened,
    speaking: p.speaking,
    gameName: p.gameActivity?.name || '',
  }));
}
