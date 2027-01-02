import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts, loadImage, type Image, type SKRSContext2D } from '@napi-rs/canvas';
import type { CartinhaCardItem, CartinhaPublicProfile, CartinhaRarityItem } from './cartinha.js';
import type { DiscordParticipantLive } from './community.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Official ResenhaCast design tokens
export const RC_COLORS = {
  bg: '#121215',
  rail: '#141418',
  panel: '#19191F',
  panel2: '#22222A',
  border: 'rgba(255, 255, 255, 0.09)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',
  text: '#FFFFFF',
  textDim: 'rgba(255, 255, 255, 0.68)',
  textMute: 'rgba(255, 255, 255, 0.46)',
  cyan: '#39B9EB',
  cyanHover: '#5DC7F0',
  cyanSoft: 'rgba(57, 185, 235, 0.16)',
  cyanBorder: 'rgba(57, 185, 235, 0.42)',
  online: '#39D89B',
  onlineSoft: 'rgba(57, 216, 155, 0.16)',
  live: '#F43F5E',
  liveSoft: 'rgba(244, 63, 94, 0.22)',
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
    ['#39B9EB', '#1D4ED8'],
    ['#39D89B', '#0F766E'],
    ['#A855F7', '#5B21B6'],
    ['#F43F5E', '#9F1239'],
    ['#F59E0B', '#B45309'],
    ['#06B6D4', '#1E3A8A'],
  ];
  return palettes[h % palettes.length];
}

function drawCircleAvatar(
  ctx: SKRSContext2D,
  img: Image | null,
  name: string,
  cx: number,
  cy: number,
  radius: number,
  ringColor?: string,
  ringWidth = 2.5,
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
    ctx.font = font(700, Math.round(radius * 0.82));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initialsOf(name), cx, cy + 1);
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

function drawServerIcon(ctx: SKRSContext2D, img: Image | null, fallbackBrand: Image | null, serverName: string, x: number, y: number, size: number) {
  const radius = Math.round(size * 0.28);
  if (img) {
    drawCoverImage(ctx, img, x, y, size, size, radius);
  } else if (fallbackBrand) {
    drawCoverImage(ctx, fallbackBrand, x, y, size, size, radius);
  } else {
    const [c1, c2] = colorHash(serverName);
    const g = ctx.createLinearGradient(x, y, x + size, y + size);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    fillRoundRect(ctx, x, y, size, size, radius, g);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = font(700, Math.round(size * 0.42));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initialsOf(serverName), x + size / 2, y + size / 2 + 1);
  }
  strokeRoundRect(ctx, x, y, size, size, radius, 'rgba(57, 185, 235, 0.45)', 1.5);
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
    alignRight?: boolean;
  },
): number {
  const fs = opts.fontSize ?? 13;
  const fw = opts.fontWeight ?? 700;
  const px = opts.px ?? 13;
  const h = opts.height ?? 30;
  ctx.font = font(fw, fs);
  const textW = ctx.measureText(text).width;
  const dotW = opts.dotColor ? 14 : 0;
  const w = Math.ceil(textW + px * 2 + dotW);
  const drawX = opts.alignRight ? x - w : x;

  fillRoundRect(ctx, drawX, y, w, h, h / 2, opts.bg);
  if (opts.border) strokeRoundRect(ctx, drawX, y, w, h, h / 2, opts.border, 1.2);

  let tx = drawX + px;
  if (opts.dotColor) {
    ctx.beginPath();
    ctx.arc(tx + 4, y + h / 2, 4, 0, Math.PI * 2);
    ctx.fillStyle = opts.dotColor;
    ctx.fill();
    tx += 14;
  }
  ctx.fillStyle = opts.color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, tx, y + h / 2 + 0.5);
  return w;
}

function drawBaseCardBackdrop(ctx: SKRSContext2D, w: number, h: number, accentLeft: string = RC_COLORS.cyan, accentRight: string = RC_COLORS.online) {
  fillRoundRect(ctx, 0, 0, w, h, 24, RC_COLORS.bg);

  // Subtle ambient glow top-left
  ctx.save();
  roundRectPath(ctx, 0, 0, w, h, 24);
  ctx.clip();

  const g1 = ctx.createRadialGradient(w * 0.12, h * 0.08, 10, w * 0.12, h * 0.08, w * 0.55);
  g1.addColorStop(0, hexAlpha(accentLeft, 0.22));
  g1.addColorStop(1, 'rgba(18, 18, 21, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const g2 = ctx.createRadialGradient(w * 0.9, h * 0.12, 10, w * 0.9, h * 0.12, w * 0.45);
  g2.addColorStop(0, hexAlpha(accentRight, 0.16));
  g2.addColorStop(1, 'rgba(18, 18, 21, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);

  // Subtle top highlight line
  const topBar = ctx.createLinearGradient(0, 0, w, 0);
  topBar.addColorStop(0, hexAlpha(accentLeft, 0.85));
  topBar.addColorStop(0.55, hexAlpha(accentLeft, 0.25));
  topBar.addColorStop(1, hexAlpha(accentRight, 0.75));
  ctx.fillStyle = topBar;
  ctx.fillRect(0, 0, w, 3);
  ctx.restore();

  strokeRoundRect(ctx, 0.75, 0.75, w - 1.5, h - 1.5, 24, 'rgba(255, 255, 255, 0.11)', 1.5);
}

function hexAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(57, 185, 235, ${alpha})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function drawFooter(ctx: SKRSContext2D, w: number, h: number, brandIcon: Image | null, rightText: string) {
  const y = h - 46;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(28, y);
  ctx.lineTo(w - 28, y);
  ctx.stroke();

  let lx = 28;
  if (brandIcon) {
    drawContainImage(ctx, brandIcon, lx, y + 11, 22, 22);
    lx += 30;
  }
  ctx.font = font(700, 13);
  ctx.fillStyle = RC_COLORS.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('RESENHA CAST', lx, y + 22);
  const wTitle = ctx.measureText('RESENHA CAST').width;

  ctx.font = font(500, 13);
  ctx.fillStyle = RC_COLORS.cyan;
  ctx.fillText(' · ResenhaX', lx + wTitle + 2, y + 22);

  ctx.font = font(500, 12);
  ctx.fillStyle = RC_COLORS.textMute;
  ctx.textAlign = 'right';
  ctx.fillText(rightText, w - 28, y + 22);
}

function formatDurationPt(ms: number): string {
  const mins = Math.max(0, Math.floor(ms / 60_000));
  if (mins < 1) return 'agora';
  if (mins < 60) return `há ${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `há ${hrs}h ${rem}m` : `há ${hrs}h`;
}

function formatClockBr(ts = Date.now()): string {
  try {
    return new Date(ts).toLocaleTimeString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
}

function drawSpeakerIcon(ctx: SKRSContext2D, x: number, y: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + 4);
  ctx.lineTo(x + 3.5, y + 4);
  ctx.lineTo(x + 7.5, y + 0.5);
  ctx.lineTo(x + 7.5, y + 11.5);
  ctx.lineTo(x + 3.5, y + 8);
  ctx.lineTo(x, y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 8.5, y + 6, 3.2, -0.7, 0.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + 8.5, y + 6, 5.8, -0.7, 0.7);
  ctx.stroke();
  ctx.restore();
}

function drawMicIcon(ctx: SKRSContext2D, x: number, y: number, muted: boolean) {
  ctx.save();
  const color = muted ? RC_COLORS.live : RC_COLORS.online;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  roundRectPath(ctx, x + 3.5, y + 1, 5, 7.5, 2.5);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 6, y + 7.5, 4.5, 0.15, Math.PI - 0.15);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 6, y + 12);
  ctx.lineTo(x + 6, y + 14.2);
  ctx.stroke();
  if (muted) {
    ctx.strokeStyle = RC_COLORS.live;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(x + 1, y + 13);
    ctx.lineTo(x + 11.5, y + 1.5);
    ctx.stroke();
  }
  ctx.restore();
}

// ============================================================================
// 1. /share WIDGET (Waiting -> Live with Preview -> Ended)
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
  const isLive = input.status === 'live';
  const w = 960;
  const h = isLive ? 540 : 418;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const accentRight = isLive ? RC_COLORS.live : input.status === 'ended' ? '#64748B' : RC_COLORS.cyan;
  drawBaseCardBackdrop(ctx, w, h, RC_COLORS.cyan, accentRight);

  const [brandIcon, mascotImg, serverImg, hostImg, thumbImg, gameIconImg] = await Promise.all([
    loadBrandImage('02-app-icons/app-icon-rounded-dark.png'),
    loadBrandImage('01-mascote/mascote-principal-transparent.png'),
    safeLoadImage(input.serverIconBuffer),
    safeLoadImage(input.hostAvatarSource),
    safeLoadImage(input.thumbBuffer),
    safeLoadImage(input.gameIconBuffer),
  ]);

  const participantImgs = await Promise.all(
    input.participants.slice(0, 6).map(p => safeLoadImage(p.avatarSource)),
  );

  // Header
  drawServerIcon(ctx, serverImg, brandIcon, input.serverName, 28, 24, 52);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(700, 22);
  ctx.fillStyle = RC_COLORS.text;
  ctx.fillText(truncateText(ctx, input.serverName, 490), 94, 24);

  drawSpeakerIcon(ctx, 94, 56, RC_COLORS.cyan);
  ctx.font = font(600, 15);
  ctx.fillStyle = RC_COLORS.cyan;
  ctx.fillText(truncateText(ctx, input.channelName, 460), 114, 53);

  // Top-right Status Pill
  if (isLive) {
    const liveW = drawPill(ctx, w - 28, 30, 'AO VIVO', {
      bg: RC_COLORS.liveSoft,
      border: 'rgba(244, 63, 94, 0.55)',
      color: '#FFE4E8',
      dotColor: RC_COLORS.live,
      fontSize: 13,
      fontWeight: 800,
      height: 32,
      alignRight: true,
    });
    const elapsed = formatDurationPt(Date.now() - input.startedAt);
    ctx.font = font(500, 12);
    ctx.fillStyle = RC_COLORS.textDim;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(elapsed, w - 28 - liveW - 12, 39);
  } else if (input.status === 'waiting') {
    drawPill(ctx, w - 28, 30, 'INICIANDO TRANSMISSÃO', {
      bg: RC_COLORS.cyanSoft,
      border: RC_COLORS.cyanBorder,
      color: '#D9F4FF',
      dotColor: RC_COLORS.cyan,
      fontSize: 12,
      fontWeight: 700,
      height: 32,
      alignRight: true,
    });
  } else {
    drawPill(ctx, w - 28, 30, 'ENCERRADA', {
      bg: 'rgba(148, 163, 184, 0.14)',
      border: 'rgba(148, 163, 184, 0.3)',
      color: '#CBD5E1',
      fontSize: 12,
      fontWeight: 700,
      height: 32,
      alignRight: true,
    });
  }

  // Body
  if (isLive) {
    const stageX = 28;
    const stageY = 100;
    const stageW = 564;
    const stageH = 318; // 16:9

    // Preview container
    fillRoundRect(ctx, stageX, stageY, stageW, stageH, 16, '#0B0B0E');
    if (thumbImg) {
      drawCoverImage(ctx, thumbImg, stageX, stageY, stageW, stageH, 16);
      // Bottom legibility scrim
      ctx.save();
      roundRectPath(ctx, stageX, stageY, stageW, stageH, 16);
      ctx.clip();
      const scrim = ctx.createLinearGradient(0, stageY + stageH - 110, 0, stageY + stageH);
      scrim.addColorStop(0, 'rgba(12, 12, 16, 0)');
      scrim.addColorStop(1, 'rgba(12, 12, 16, 0.90)');
      ctx.fillStyle = scrim;
      ctx.fillRect(stageX, stageY + stageH - 110, stageW, 110);
      ctx.restore();
    } else {
      // Waiting for first captured frame
      ctx.save();
      roundRectPath(ctx, stageX, stageY, stageW, stageH, 16);
      ctx.clip();
      const bg = ctx.createLinearGradient(stageX, stageY, stageX + stageW, stageY + stageH);
      bg.addColorStop(0, '#161A24');
      bg.addColorStop(1, '#121215');
      ctx.fillStyle = bg;
      ctx.fillRect(stageX, stageY, stageW, stageH);
      if (mascotImg) {
        ctx.globalAlpha = 0.85;
        drawContainImage(ctx, mascotImg, stageX + stageW / 2 - 48, stageY + 72, 96, 96);
        ctx.globalAlpha = 1;
      }
      ctx.font = font(600, 16);
      ctx.fillStyle = RC_COLORS.textDim;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('Transmissão ativa — atualizando prévia…', stageX + stageW / 2, stageY + 184);
      ctx.restore();
    }
    strokeRoundRect(ctx, stageX, stageY, stageW, stageH, 16, 'rgba(57, 185, 235, 0.38)', 1.5);

    // Overlay badges inside preview
    drawPill(ctx, stageX + 14, stageY + 14, 'LIVE · 1080p', {
      bg: 'rgba(18, 18, 21, 0.78)',
      border: 'rgba(244, 63, 94, 0.55)',
      color: '#FFFFFF',
      dotColor: RC_COLORS.live,
      fontSize: 11,
      fontWeight: 700,
      height: 26,
      px: 10,
    });

    const viewerLabel = input.viewerCount === 1 ? '1 assistindo' : `${input.viewerCount} assistindo`;
    drawPill(ctx, stageX + stageW - 14, stageY + 14, viewerLabel, {
      bg: 'rgba(18, 18, 21, 0.78)',
      border: 'rgba(255, 255, 255, 0.16)',
      color: '#E2E8F0',
      dotColor: RC_COLORS.cyan,
      fontSize: 11,
      fontWeight: 600,
      height: 26,
      px: 10,
      alignRight: true,
    });

    // Game/stream bar at bottom of preview
    let labelX = stageX + 16;
    const labelBaseY = stageY + stageH - 46;
    if (gameIconImg) {
      drawCoverImage(ctx, gameIconImg, labelX, labelBaseY + 2, 30, 30, 7);
      strokeRoundRect(ctx, labelX, labelBaseY + 2, 30, 30, 7, 'rgba(255,255,255,0.2)', 1);
      labelX += 40;
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(700, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(truncateText(ctx, input.streamTitle || 'Compartilhando tela', stageW - (labelX - stageX) - 18), labelX, labelBaseY + 1);
    ctx.font = font(500, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillText(`Clique em Assistir para abrir no ResenhaCast`, labelX, labelBaseY + 21);

    // Right sidebar (Streamer + Call participants)
    const sideX = stageX + stageW + 20;
    const sideW = w - sideX - 28;
    const sideY = stageY;

    // Streamer card
    fillRoundRect(ctx, sideX, sideY, sideW, 108, 16, RC_COLORS.panel);
    strokeRoundRect(ctx, sideX, sideY, sideW, 108, 16, RC_COLORS.border, 1.2);
    drawCircleAvatar(ctx, hostImg, input.hostName, sideX + 40, sideY + 54, 24, RC_COLORS.live, 2.5);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(700, 17);
    ctx.fillStyle = RC_COLORS.text;
    ctx.fillText(truncateText(ctx, input.hostName, sideW - 92), sideX + 78, sideY + 20);

    ctx.font = font(500, 13);
    ctx.fillStyle = RC_COLORS.textDim;
    ctx.fillText('está compartilhando', sideX + 78, sideY + 43);

    ctx.font = font(700, 14);
    ctx.fillStyle = RC_COLORS.cyan;
    ctx.fillText(truncateText(ctx, input.streamTitle || 'Tela ao vivo', sideW - 92), sideX + 78, sideY + 66);

    // Participants card
    const listY = sideY + 122;
    const listH = stageH - 122;
    fillRoundRect(ctx, sideX, listY, sideW, listH, 16, RC_COLORS.panel);
    strokeRoundRect(ctx, sideX, listY, sideW, listH, 16, RC_COLORS.border, 1.2);

    ctx.font = font(700, 12);
    ctx.fillStyle = RC_COLORS.textMute;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const countTxt = input.participants.length === 1 ? '1 NA CALL' : `${input.participants.length} NA CALL`;
    ctx.fillText(`NA CALL AGORA · ${countTxt}`, sideX + 16, listY + 14);

    if (input.participants.length === 0) {
      ctx.font = font(500, 13);
      ctx.fillStyle = RC_COLORS.textDim;
      ctx.fillText('Entre para acompanhar!', sideX + 16, listY + 44);
    } else {
      const hasOverflow = input.participants.length > 4;
      const visible = input.participants.slice(0, hasOverflow ? 3 : 4);
      visible.forEach((p, idx) => {
        const py = listY + 40 + idx * 36;
        const ring = p.screen ? RC_COLORS.live : p.speaking ? RC_COLORS.online : undefined;
        drawCircleAvatar(ctx, participantImgs[idx], p.displayName, sideX + 29, py + 13, 13, ring, 2);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = font(600, 14);
        ctx.fillStyle = RC_COLORS.text;
        ctx.fillText(truncateText(ctx, p.displayName, sideW - 115), sideX + 52, py + 13);
        if (p.screen) {
          drawPill(ctx, sideX + sideW - 14, py + 3, 'LIVE', {
            bg: RC_COLORS.liveSoft,
            border: 'rgba(244,63,94,0.45)',
            color: '#FFE4E8',
            fontSize: 10,
            fontWeight: 800,
            height: 20,
            px: 8,
            alignRight: true,
          });
        } else {
          drawMicIcon(ctx, sideX + sideW - 28, py + 5, !p.mic || p.deafened);
        }
      });
      if (hasOverflow) {
        const extra = input.participants.length - visible.length;
        ctx.font = font(600, 12.5);
        ctx.fillStyle = RC_COLORS.cyan;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`+ ${extra} ${extra === 1 ? 'pessoa conectada' : 'pessoas conectadas'}`, sideX + 16, listY + listH - 28);
      }
    }
  } else {
    // Waiting or Ended state layout
    const bodyY = 104;
    const bodyH = 248;
    const leftW = 556;

    fillRoundRect(ctx, 28, bodyY, leftW, bodyH, 18, RC_COLORS.panel);
    strokeRoundRect(ctx, 28, bodyY, leftW, bodyH, 18, input.status === 'waiting' ? RC_COLORS.cyanBorder : RC_COLORS.border, 1.3);

    const ringCol = input.status === 'waiting' ? RC_COLORS.cyan : '#64748B';
    drawCircleAvatar(ctx, hostImg, input.hostName, 84, bodyY + 62, 34, ringCol, 3);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(700, 22);
    ctx.fillStyle = RC_COLORS.text;
    const headline = input.status === 'waiting'
      ? `${input.hostName} iniciou o compartilhamento`
      : `${input.hostName} encerrou a transmissão`;
    const headLines = wrapLines(ctx, headline, leftW - 150, 2);
    headLines.forEach((ln, i) => ctx.fillText(ln, 134, bodyY + 30 + i * 28));

    ctx.font = font(500, 14);
    ctx.fillStyle = RC_COLORS.cyan;
    const sub = input.status === 'waiting'
      ? `no servidor ${input.serverName} · canal ${input.channelName}`
      : `${input.streamTitle || 'Transmissão de tela'} · duração ${formatDurationPt((input.endedAt || Date.now()) - input.startedAt).replace(/^há /, '')}`;
    ctx.fillText(truncateText(ctx, sub, leftW - 150), 134, bodyY + 30 + headLines.length * 28 + 6);

    // Callout box inside left panel
    const boxY = bodyY + 132;
    fillRoundRect(ctx, 48, boxY, leftW - 40, 92, 12, RC_COLORS.panel2);
    strokeRoundRect(ctx, 48, boxY, leftW - 40, 92, 12, RC_COLORS.border, 1);

    ctx.font = font(600, 14);
    ctx.fillStyle = RC_COLORS.text;
    if (input.status === 'waiting') {
      ctx.fillText('Aguardando o início da captura no ResenhaCast Desktop…', 66, boxY + 18);
      ctx.font = font(400, 13);
      ctx.fillStyle = RC_COLORS.textDim;
      const hintLines = wrapLines(
        ctx,
        'Assim que a tela começar a ser transmitida, a prévia do jogo e os espectadores aparecerão aqui automaticamente.',
        leftW - 76,
        2,
      );
      hintLines.forEach((ln, i) => ctx.fillText(ln, 66, boxY + 44 + i * 19));
    } else {
      ctx.fillText('A live foi finalizada no ResenhaCast.', 66, boxY + 20);
      ctx.font = font(400, 13);
      ctx.fillStyle = RC_COLORS.textDim;
      ctx.fillText('Use /share novamente quando quiser iniciar uma nova transmissão.', 66, boxY + 48);
    }

    // Right panel: Who is in call right now
    const rightX = 28 + leftW + 20;
    const rightW = w - rightX - 28;
    fillRoundRect(ctx, rightX, bodyY, rightW, bodyH, 18, RC_COLORS.panel);
    strokeRoundRect(ctx, rightX, bodyY, rightW, bodyH, 18, RC_COLORS.border, 1.2);

    ctx.font = font(700, 12);
    ctx.fillStyle = RC_COLORS.textMute;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`NA CALL (${input.participants.length})`, rightX + 18, bodyY + 16);

    if (input.participants.length === 0) {
      if (mascotImg) {
        drawContainImage(ctx, mascotImg, rightX + rightW / 2 - 42, bodyY + 56, 84, 84);
      }
      ctx.font = font(600, 14);
      ctx.fillStyle = RC_COLORS.text;
      ctx.textAlign = 'center';
      ctx.fillText('Sala pronta pra resenha', rightX + rightW / 2, bodyY + 154);
      ctx.font = font(400, 12);
      ctx.fillStyle = RC_COLORS.textDim;
      ctx.fillText('Clique nos botões abaixo para abrir o app', rightX + rightW / 2, bodyY + 178);
    } else {
      input.participants.slice(0, 5).forEach((p, idx) => {
        const py = bodyY + 46 + idx * 36;
        drawCircleAvatar(ctx, participantImgs[idx], p.displayName, rightX + 32, py + 13, 13, p.speaking ? RC_COLORS.online : undefined, 2);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = font(600, 14);
        ctx.fillStyle = RC_COLORS.text;
        ctx.fillText(truncateText(ctx, p.displayName, rightW - 92), rightX + 54, py + 13);
        drawMicIcon(ctx, rightX + rightW - 30, py + 5, !p.mic || p.deafened);
      });
      if (input.participants.length > 5) {
        ctx.font = font(600, 12);
        ctx.fillStyle = RC_COLORS.cyan;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`+ ${input.participants.length - 5} conectados`, rightX + 18, bodyY + bodyH - 22);
      }
    }
  }

  drawFooter(ctx, w, h, brandIcon, `Atualizado às ${formatClockBr()} · app.resenhacast.online`);
  return canvas.toBuffer('image/png');
}

// ============================================================================
// 2. /call WIDGET (Voice Channel Invite + Live Participants)
// ============================================================================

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
  ensureFontsRegistered();
  const visible = input.participants.slice(0, 6);
  const rows = Math.max(1, Math.ceil(visible.length / 2));
  const w = 960;
  const h = visible.length === 0 ? 404 : 246 + rows * 78 + 64;

  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const hasPeople = input.participants.length > 0;
  drawBaseCardBackdrop(ctx, w, h, RC_COLORS.cyan, hasPeople ? RC_COLORS.online : RC_COLORS.cyan);

  const [brandIcon, voiceMascot, serverImg, inviterImg] = await Promise.all([
    loadBrandImage('02-app-icons/app-icon-rounded-dark.png'),
    loadBrandImage('06-icones-interface/mascote-voz.png'),
    safeLoadImage(input.serverIconBuffer),
    safeLoadImage(input.inviterAvatarSource),
  ]);
  const memberImgs = await Promise.all(visible.map(p => safeLoadImage(p.avatarSource)));

  // Header
  drawServerIcon(ctx, serverImg, brandIcon, input.serverName, 28, 24, 56);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(700, 23);
  ctx.fillStyle = RC_COLORS.text;
  ctx.fillText(truncateText(ctx, input.serverName, 500), 98, 24);

  drawSpeakerIcon(ctx, 98, 59, RC_COLORS.cyan);
  ctx.font = font(600, 16);
  ctx.fillStyle = RC_COLORS.cyan;
  ctx.fillText(truncateText(ctx, input.channelName, 460), 118, 55);

  // Top-right count badge
  const badgeText = hasPeople
    ? `${input.participants.length} ${input.participants.length === 1 ? 'CONECTADO' : 'CONECTADOS'}`
    : 'CONVITE DE CALL';
  drawPill(ctx, w - 28, 32, badgeText, {
    bg: hasPeople ? RC_COLORS.onlineSoft : RC_COLORS.cyanSoft,
    border: hasPeople ? 'rgba(57, 216, 155, 0.45)' : RC_COLORS.cyanBorder,
    color: hasPeople ? '#D1FAE5' : '#D9F4FF',
    dotColor: hasPeople ? RC_COLORS.online : RC_COLORS.cyan,
    fontSize: 13,
    fontWeight: 800,
    height: 32,
    alignRight: true,
  });

  // Invite bar
  const invY = 104;
  fillRoundRect(ctx, 28, invY, w - 56, 68, 16, RC_COLORS.panel);
  strokeRoundRect(ctx, 28, invY, w - 56, 68, 16, RC_COLORS.border, 1.2);
  drawCircleAvatar(ctx, inviterImg, input.inviterName, 64, invY + 34, 20, RC_COLORS.cyan, 2);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = font(700, 17);
  ctx.fillStyle = RC_COLORS.text;
  const inviteMsg = `${input.inviterName} está te convidando para uma call no ResenhaCast!`;
  ctx.fillText(truncateText(ctx, inviteMsg, w - 160), 98, invY + 25);

  // Extra pills (Cinema / Radio / Lives)
  const extras: string[] = [];
  const liveCount = input.participants.filter(p => p.screen).length;
  if (liveCount > 0) extras.push(`${liveCount} ${liveCount === 1 ? 'transmissão ao vivo' : 'transmissões ao vivo'}`);
  if (input.cinemaTitle) extras.push(`Cineminha: ${input.cinemaTitle}`);
  if (input.radioStation) extras.push(`Radinho: ${input.radioStation}`);
  ctx.font = font(500, 13);
  ctx.fillStyle = extras.length ? RC_COLORS.online : RC_COLORS.textDim;
  ctx.fillText(
    truncateText(ctx, extras.length ? extras.join(' · ') : 'Voz em baixa latência com RNNoise · Clique abaixo para entrar', w - 160),
    98,
    invY + 47,
  );

  // Participants Section
  const secY = invY + 86;
  ctx.font = font(700, 12);
  ctx.fillStyle = RC_COLORS.textMute;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(hasPeople ? 'QUEM ESTÁ NA CALL' : 'SALA DE VOZ', 30, secY);

  if (!hasPeople) {
    const emptyY = secY + 24;
    fillRoundRect(ctx, 28, emptyY, w - 56, 128, 16, RC_COLORS.panel);
    strokeRoundRect(ctx, 28, emptyY, w - 56, 128, 16, RC_COLORS.border, 1.2);
    if (voiceMascot) {
      drawContainImage(ctx, voiceMascot, 56, emptyY + 24, 80, 80);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(700, 19);
    ctx.fillStyle = RC_COLORS.text;
    ctx.fillText('Ninguém conectado ainda — seja o primeiro!', 156, emptyY + 34);
    ctx.font = font(400, 14);
    ctx.fillStyle = RC_COLORS.textDim;
    ctx.fillText('Clique em "Entrar na call" para abrir o ResenhaCast Desktop direto neste canal.', 156, emptyY + 66);
  } else {
    const gridY = secY + 24;
    const colGap = 16;
    const rowGap = 12;
    const cardW = (w - 56 - colGap) / 2;
    const cardH = 66;

    visible.forEach((p, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = 28 + col * (cardW + colGap);
      const cy = gridY + row * (cardH + rowGap);

      fillRoundRect(ctx, cx, cy, cardW, cardH, 14, RC_COLORS.panel);
      strokeRoundRect(ctx, cx, cy, cardW, cardH, 14, p.screen ? 'rgba(244, 63, 94, 0.45)' : RC_COLORS.border, 1.2);

      const ring = p.screen ? RC_COLORS.live : p.speaking ? RC_COLORS.online : 'rgba(57, 185, 235, 0.45)';
      drawCircleAvatar(ctx, memberImgs[idx], p.displayName, cx + 34, cy + 33, 20, ring, 2.2);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = font(700, 16);
      ctx.fillStyle = RC_COLORS.text;
      ctx.fillText(truncateText(ctx, p.displayName, cardW - 156), cx + 66, cy + 14);

      const subText = p.screen
        ? (p.gameName ? `Transmitindo · ${p.gameName}` : 'Transmitindo tela')
        : p.gameName
          ? `Jogando ${p.gameName}`
          : p.deafened
            ? 'Ensurdecido'
            : !p.mic
              ? 'Microfone mutado'
              : 'Na chamada';
      ctx.font = font(500, 12.5);
      ctx.fillStyle = p.screen ? '#FDA4AF' : p.gameName ? RC_COLORS.cyan : RC_COLORS.textDim;
      ctx.fillText(truncateText(ctx, subText, cardW - 156), cx + 66, cy + 37);

      if (p.screen) {
        drawPill(ctx, cx + cardW - 14, cy + 21, 'AO VIVO', {
          bg: RC_COLORS.liveSoft,
          border: 'rgba(244, 63, 94, 0.5)',
          color: '#FFE4E8',
          dotColor: RC_COLORS.live,
          fontSize: 10.5,
          fontWeight: 800,
          height: 24,
          px: 9,
          alignRight: true,
        });
      } else {
        drawMicIcon(ctx, cx + cardW - 30, cy + 25, !p.mic || p.deafened);
      }
    });

    if (input.participants.length > visible.length) {
      ctx.font = font(600, 13);
      ctx.fillStyle = RC_COLORS.cyan;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        `+ ${input.participants.length - visible.length} pessoas também estão nessa call`,
        30,
        gridY + rows * (cardH + rowGap) + 2,
      );
    }
  }

  drawFooter(ctx, w, h, brandIcon, `Atualizado às ${formatClockBr()} · app.resenhacast.online`);
  return canvas.toBuffer('image/png');
}

// ============================================================================
// 3. /cartinha WIDGET (Authentic Cartinha Profile + Porta-Chaveiro)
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

  const w = hasKeychain ? 1020 : 560;
  const h = 548;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const accentFrom = profile.profileColor?.from || '#7A5CFF';
  const accentTo = profile.profileColor?.to || '#FF5C8A';
  drawBaseCardBackdrop(ctx, w, h, accentFrom, accentTo);

  const fetchAssetImg = async (url?: string): Promise<Image | null> => {
    const hash = assetHashOf(url);
    if (!hash) return null;
    const buf = await getAsset(hash);
    return safeLoadImage(buf);
  };

  const firstWork = profile.completedWorks?.[0];
  const firstMedal = profile.collectorMedals?.[0];

  const [
    brandIcon,
    coverImg,
    avatarImg,
    frameImg,
    borderBgImg,
    borderMidImg,
    borderFrontImg,
    workLogoImg,
    medalLogoImg,
    ...cardImgs
  ] = await Promise.all([
    loadBrandImage('02-app-icons/app-icon-rounded-dark.png'),
    fetchAssetImg(profile.coverUrl),
    fetchAssetImg(profile.avatarUrl),
    fetchAssetImg(profile.avatarFrameUrl),
    fetchAssetImg(border?.backgroundUrl),
    fetchAssetImg(border?.imageUrl),
    fetchAssetImg(border?.overlayUrl),
    fetchAssetImg(firstWork?.logoUrl),
    fetchAssetImg(firstMedal?.logoUrl),
    ...cards.map(c => fetchAssetImg(c.thumbUrl || c.imageUrl)),
  ]);

  // ---- LEFT COLUMN: Profile info ----
  const infoX = 22;
  const infoY = 22;
  const infoW = hasKeychain ? 512 : w - 44;
  const infoH = h - 76;

  fillRoundRect(ctx, infoX, infoY, infoW, infoH, 18, RC_COLORS.panel);
  strokeRoundRect(ctx, infoX, infoY, infoW, infoH, 18, hexAlpha(accentFrom, 0.38), 1.3);

  // Banner inside left panel
  const bannerH = 114;
  ctx.save();
  roundRectPath(ctx, infoX, infoY, infoW, infoH, 18);
  ctx.clip();
  if (coverImg) {
    drawCoverImage(ctx, coverImg, infoX, infoY, infoW, bannerH, 0);
  } else {
    const bgGrad = ctx.createLinearGradient(infoX, infoY, infoX + infoW, infoY + bannerH);
    bgGrad.addColorStop(0, accentFrom);
    bgGrad.addColorStop(1, accentTo);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(infoX, infoY, infoW, bannerH);
  }
  const bScrim = ctx.createLinearGradient(0, infoY, 0, infoY + bannerH);
  bScrim.addColorStop(0, 'rgba(18, 18, 24, 0.25)');
  bScrim.addColorStop(1, 'rgba(25, 25, 31, 0.96)');
  ctx.fillStyle = bScrim;
  ctx.fillRect(infoX, infoY, infoW, bannerH);
  ctx.restore();

  // Banner pills: cartinha + likes
  drawPill(ctx, infoX + 14, infoY + 12, 'cartinha', {
    bg: 'rgba(18, 18, 26, 0.78)',
    border: 'rgba(255, 255, 255, 0.16)',
    color: '#FFFFFF',
    dotColor: accentFrom,
    fontSize: 12,
    fontWeight: 800,
    height: 26,
    px: 10,
  });

  if (profile.tradeLikes > 0) {
    drawPill(ctx, infoX + infoW - 14, infoY + 12, `♥ ${profile.tradeLikes} trocas`, {
      bg: 'rgba(122, 92, 255, 0.34)',
      border: 'rgba(167, 139, 250, 0.55)',
      color: '#F3EEFF',
      fontSize: 11.5,
      fontWeight: 700,
      height: 26,
      px: 10,
      alignRight: true,
    });
  }

  // Avatar + Cartinha Frame (exact 1.3x frame geometry)
  const avR = 34;
  const avCx = infoX + 54;
  const avCy = infoY + 106;
  drawCircleAvatar(ctx, avatarImg, profile.displayName, avCx, avCy, avR, '#19191F', 4);
  if (frameImg) {
    const fSize = avR * 2 * 1.3;
    ctx.drawImage(frameImg, avCx - fSize / 2, avCy - fSize / 2, fSize, fSize);
  }

  // Display name + Plus badge + @nickname
  const nameX = infoX + 104;
  const nameY = infoY + 84;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(800, 22);
  const nameText = truncateText(ctx, profile.displayName, infoW - (profile.plus ? 205 : 122));
  if (profile.nameEffect === 'aurora') {
    const ng = ctx.createLinearGradient(nameX, nameY, nameX + 200, nameY);
    ng.addColorStop(0, '#63F5FF');
    ng.addColorStop(0.5, '#8E8BFF');
    ng.addColorStop(1, '#FF82D6');
    ctx.fillStyle = ng;
  } else if (profile.nameEffect === 'gold' || profile.nameEffect === 'plus') {
    const ng = ctx.createLinearGradient(nameX, nameY, nameX + 200, nameY);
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
    const pg = ctx.createLinearGradient(nameX + nameW + 10, nameY + 3, nameX + nameW + 88, nameY + 25);
    pg.addColorStop(0, '#7A5CFF');
    pg.addColorStop(1, '#FF5C8A');
    fillRoundRect(ctx, nameX + nameW + 10, nameY + 3, 72, 22, 11, pg);
    ctx.font = font(800, 11);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('cartinha+', nameX + nameW + 46, nameY + 14.5);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(500, 13.5);
  ctx.fillStyle = RC_COLORS.textDim;
  const handleLine = `@${profile.nickname}${profile.pronouns ? ` · ${profile.pronouns}` : ''}`;
  ctx.fillText(truncateText(ctx, handleLine, infoW - 122), nameX, nameY + 28);

  const joinedTs = Date.parse(profile.joinedAt || '');
  if (Number.isFinite(joinedTs)) {
    ctx.font = font(500, 11.5);
    ctx.fillStyle = RC_COLORS.textMute;
    ctx.fillText(`Desde ${new Date(joinedTs).toLocaleDateString('pt-BR')}`, nameX, nameY + 47);
  }

  // Tags row
  let curY = infoY + 158;
  const allTags = [
    ...(profile.mainTags || []).filter(t => !/cartinha\+|plus/i.test(t.label)),
    ...(profile.collectorTags || []),
  ].slice(0, 3);
  if (allTags.length) {
    let tx = infoX + 18;
    for (const tag of allTags) {
      ctx.font = font(700, 11.5);
      const label = truncateText(ctx, tag.label, 140);
      const tw = Math.ceil(ctx.measureText(label).width + 18);
      if (tx + tw > infoX + infoW - 18) break;
      const g = ctx.createLinearGradient(tx, curY, tx + tw, curY);
      g.addColorStop(0, tag.bgFrom || '#6800FF');
      g.addColorStop(1, tag.bgTo || tag.bgFrom || '#9333EA');
      fillRoundRect(ctx, tx, curY, tw, 22, 11, g);
      ctx.fillStyle = tag.color || '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, tx + tw / 2, curY + 11.5);
      tx += tw + 7;
    }
    curY += 30;
  }

  // Bio
  if (profile.bio) {
    ctx.font = font(400, 13.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const bioLines = wrapLines(ctx, profile.bio, infoW - 36, 2);
    bioLines.forEach((ln, i) => ctx.fillText(ln, infoX + 18, curY + i * 18));
    curY += bioLines.length * 18 + 10;
  }

  // KPIs
  const kpis: Array<{ val: string; label: string }> = [
    { val: String(profile.stats.totalCards), label: 'cartas' },
    { val: String(profile.stats.totalCharacters), label: 'personagens' },
  ];
  if (profile.stats.friendsCount !== null) {
    kpis.push({ val: String(profile.stats.friendsCount), label: 'amigos' });
  }
  const kpiGap = 10;
  const kpiW = (infoW - 36 - kpiGap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((k, i) => {
    const kx = infoX + 18 + i * (kpiW + kpiGap);
    fillRoundRect(ctx, kx, curY, kpiW, 56, 12, RC_COLORS.panel2);
    strokeRoundRect(ctx, kx, curY, kpiW, 56, 12, RC_COLORS.border, 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = font(800, 21);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(k.val, kx + kpiW / 2, curY + 8);
    ctx.font = font(500, 11.5);
    ctx.fillStyle = RC_COLORS.textDim;
    ctx.fillText(k.label, kx + kpiW / 2, curY + 34);
  });
  curY += 68;

  // Rarities pills (up to 2 rows)
  const rarities: CartinhaRarityItem[] = profile.stats.rarities || [];
  if (rarities.length) {
    let rx = infoX + 18;
    let ry = curY;
    let rowCount = 1;
    for (const r of rarities) {
      const txt = `${r.label}  ${r.count}`;
      ctx.font = font(600, 11.5);
      const pw = Math.ceil(ctx.measureText(txt).width + 26);
      if (rx + pw > infoX + infoW - 18) {
        rowCount++;
        if (rowCount > 2) break;
        rx = infoX + 18;
        ry += 28;
      }
      const dot = RARITY_TONE_COLORS[r.tone] || '#94A3B8';
      fillRoundRect(ctx, rx, ry, pw, 22, 11, 'rgba(255, 255, 255, 0.055)');
      strokeRoundRect(ctx, rx, ry, pw, 22, 11, hexAlpha(dot, 0.38), 1);
      ctx.beginPath();
      ctx.arc(rx + 10, ry + 11, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = dot;
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillText(txt, rx + 18, ry + 11.5);
      rx += pw + 6;
    }
    curY = ry + 32;
  }

  // Completed work hex + collector medal (if room remains)
  if ((firstWork || firstMedal) && curY < infoY + infoH - 70) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(700, 11);
    ctx.fillStyle = RC_COLORS.textMute;
    const secLabel = firstWork
      ? `OBRAS COMPLETAS · ${profile.completedWorks.length}`
      : 'DESTAQUE COLECIONADOR';
    ctx.fillText(secLabel, infoX + 18, curY);
    curY += 18;

    let ax = infoX + 18;
    const aw = firstWork && firstMedal ? (infoW - 44) / 2 : infoW - 36;
    if (firstWork) {
      fillRoundRect(ctx, ax, curY, aw, 46, 12, RC_COLORS.panel2);
      strokeRoundRect(ctx, ax, curY, aw, 46, 12, RC_COLORS.border, 1);
      const [cFrom, cTo] = profile.collectorBadgeColor && /^#[0-9a-f]{6}$/i.test(profile.collectorBadgeColor)
        ? [profile.collectorBadgeColor, '#171522']
        : (CARTINHA_FORMAT_PALETTES[firstWork.formatSlug || ''] || ['#F3CF6B', '#7A5410']);
      const hx = ax + 24;
      const hy = curY + 23;
      const hg = ctx.createLinearGradient(hx - 15, hy - 15, hx + 15, hy + 15);
      hg.addColorStop(0, cFrom);
      hg.addColorStop(1, cTo);
      drawHexagon(ctx, hx, hy, 16);
      ctx.fillStyle = hg;
      ctx.fill();
      drawHexagon(ctx, hx, hy, 13);
      ctx.fillStyle = '#181820';
      ctx.fill();
      if (workLogoImg) {
        drawContainImage(ctx, workLogoImg, hx - 9, hy - 9, 18, 18);
      } else {
        ctx.font = font(800, 10);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initialsOf(firstWork.name), hx, hy + 0.5);
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = font(700, 13);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(truncateText(ctx, firstWork.name, aw - 56), ax + 46, curY + 8);
      ctx.font = font(500, 11);
      ctx.fillStyle = RC_COLORS.textDim;
      const cntTxt = firstWork.characterCount === 1
        ? '1 personagem'
        : firstWork.characterCount > 1
          ? `${firstWork.characterCount} personagens`
          : 'Completa';
      ctx.fillText(cntTxt, ax + 46, curY + 25);
      ax += aw + 8;
    }
    if (firstMedal) {
      fillRoundRect(ctx, ax, curY, aw, 46, 12, RC_COLORS.panel2);
      strokeRoundRect(ctx, ax, curY, aw, 46, 12, 'rgba(251, 191, 36, 0.35)', 1);
      drawCircleAvatar(ctx, medalLogoImg, `#${firstMedal.position}`, ax + 24, curY + 23, 14, '#FBBF24', 1.8);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = font(700, 11);
      ctx.fillStyle = '#FDE68A';
      ctx.fillText(`#${firstMedal.position} no ranking`, ax + 45, curY + 8);
      ctx.font = font(600, 12.5);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(truncateText(ctx, firstMedal.workName, aw - 54), ax + 45, curY + 23);
    }
  }

  // Music strip at bottom of left panel
  if (profile.listening?.track || profile.profileMusic) {
    const my = infoY + infoH - 36;
    fillRoundRect(ctx, infoX + 14, my, infoW - 28, 26, 8, 'rgba(30, 215, 96, 0.12)');
    strokeRoundRect(ctx, infoX + 14, my, infoW - 28, 26, 8, 'rgba(30, 215, 96, 0.32)', 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = font(600, 11.5);
    ctx.fillStyle = '#86EFAC';
    const musicText = profile.listening?.track
      ? `♫ ${profile.listening.nowPlaying ? 'Ouvindo agora: ' : ''}${profile.listening.track}${profile.listening.artist ? ` — ${profile.listening.artist}` : ''}`
      : '♫ Música de perfil configurada no Spotify';
    ctx.fillText(truncateText(ctx, musicText, infoW - 50), infoX + 24, my + 13.5);
  }

  // ---- RIGHT COLUMN: Chaveiro / Porta-Chaveiro ----
  if (hasKeychain) {
    const kcX = infoX + infoW + 18;
    const kcY = 22;
    const kcW = w - kcX - 22;
    const kcH = infoH;

    fillRoundRect(ctx, kcX, kcY, kcW, kcH, 18, RC_COLORS.panel);
    strokeRoundRect(ctx, kcX, kcY, kcW, kcH, 18, RC_COLORS.border, 1.2);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(700, 12);
    ctx.fillStyle = RC_COLORS.textMute;
    const kcTitle = pages.length > 1 ? `CHAVEIRO · PÁG ${safePageIdx + 1}/${pages.length}` : 'CHAVEIRO';
    ctx.fillText(kcTitle, kcX + 18, kcY + 14);

    ctx.textAlign = 'right';
    ctx.fillStyle = RC_COLORS.textDim;
    const kcCount = hasBorderArt ? `${cards.length} de 6` : `${cards.length} ${cards.length === 1 ? 'carta' : 'cartas'}`;
    ctx.fillText(kcCount, kcX + kcW - 18, kcY + 14);

    const drawCardTile = (card: CartinhaCardItem, img: Image | null, x: number, y: number, cw: number, ch: number) => {
      fillRoundRect(ctx, x, y, cw, ch, 10, '#101016');
      if (img) {
        drawCoverImage(ctx, img, x, y, cw, ch, 10);
      }
      // Bottom scrim
      ctx.save();
      roundRectPath(ctx, x, y, cw, ch, 10);
      ctx.clip();
      const sc = ctx.createLinearGradient(0, y + ch * 0.52, 0, y + ch);
      sc.addColorStop(0, 'rgba(10, 10, 15, 0)');
      sc.addColorStop(1, 'rgba(10, 10, 15, 0.92)');
      ctx.fillStyle = sc;
      ctx.fillRect(x, y + ch * 0.52, cw, ch * 0.48);
      ctx.restore();

      // Foil / variant border
      const isSpecial = card.foil || (card.variant && card.variant !== 'standard');
      if (isSpecial) {
        const fg = ctx.createLinearGradient(x, y, x + cw, y + ch);
        fg.addColorStop(0, '#63F5FF');
        fg.addColorStop(0.5, '#C084FC');
        fg.addColorStop(1, '#FBBF24');
        strokeRoundRect(ctx, x, y, cw, ch, 10, fg, 2);
      } else {
        strokeRoundRect(ctx, x, y, cw, ch, 10, 'rgba(255, 255, 255, 0.16)', 1);
      }

      // Level pill
      const lvl = `LVL ${romanLvl(card.level)}`;
      ctx.font = font(800, 9.5);
      const lw = Math.ceil(ctx.measureText(lvl).width + 10);
      fillRoundRect(ctx, x + 6, y + 6, lw, 16, 5, 'rgba(12, 12, 18, 0.82)');
      ctx.fillStyle = isSpecial ? '#FDE68A' : '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lvl, x + 6 + lw / 2, y + 14.5);

      // Card name & work
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.font = font(700, 11.5);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(truncateText(ctx, card.name, cw - 12), x + 6, y + ch - (card.workName ? 17 : 7));
      if (card.workName) {
        ctx.font = font(500, 9.5);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.fillText(truncateText(ctx, card.workName, cw - 12), x + 6, y + ch - 6);
      }
    };

    const innerX = kcX + 16;
    const innerY = kcY + 38;
    const innerW = kcW - 32;
    const innerH = kcH - 54;

    if (hasBorderArt) {
      // Exact 902x912 Porta-Chaveiro geometry centered inside right panel
      const pcSize = Math.min(innerW, innerH);
      const pcW = Math.round(pcSize * (902 / 912));
      const pcH = Math.round(pcSize);
      const pcX = Math.round(innerX + (innerW - pcW) / 2);
      const pcY = Math.round(innerY + (innerH - pcH) / 2);

      fillRoundRect(ctx, pcX, pcY, pcW, pcH, 14, '#111118');
      if (borderBgImg) drawCoverImage(ctx, borderBgImg, pcX, pcY, pcW, pcH, 14);
      if (borderMidImg) drawCoverImage(ctx, borderMidImg, pcX, pcY, pcW, pcH, 14);

      // Inner 3x2 grid with authentic Cartinha padding (~9% sides, ~10% top/bot)
      const padX = Math.round(pcW * 0.085);
      const padY = Math.round(pcH * 0.095);
      const gap = 8;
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
        roundRectPath(ctx, pcX, pcY, pcW, pcH, 14);
        ctx.clip();
        ctx.drawImage(borderFrontImg, pcX, pcY, pcW, pcH);
        ctx.restore();
      }
    } else {
      // Borderless compact grid
      const cols = cards.length === 1 ? 1 : cards.length === 2 ? 2 : 3;
      const rowsCnt = Math.ceil(cards.length / cols);
      const gap = 10;
      const cellW = Math.min(180, (innerW - gap * (cols - 1)) / cols);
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

  drawFooter(ctx, w, h, brandIcon, `cartinha.net/jogadores/${profile.nickname} · ResenhaX`);
  return canvas.toBuffer('image/png');
}

// ============================================================================
// 4. /resenha PROMO HERO WIDGET (Official ResenhaCast Branding)
// ============================================================================

export async function renderResenhaPromoWidget(): Promise<Buffer> {
  ensureFontsRegistered();
  const w = 960;
  const h = 480;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  drawBaseCardBackdrop(ctx, w, h, RC_COLORS.cyan, RC_COLORS.online);

  const [brandIcon, mascotImg, wordmarkImg] = await Promise.all([
    loadBrandImage('02-app-icons/app-icon-rounded-dark.png'),
    loadBrandImage('01-mascote/mascote-principal-transparent.png'),
    loadBrandImage('05-wordmarks/wordmark-horizontal-transparent.png'),
  ]);

  // Subtle decorative cyan grid on right side
  ctx.save();
  roundRectPath(ctx, 0, 0, w, h, 24);
  ctx.clip();
  ctx.strokeStyle = 'rgba(57, 185, 235, 0.06)';
  ctx.lineWidth = 1;
  for (let gx = 560; gx < w; gx += 36) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 0; gy < h; gy += 36) {
    ctx.beginPath();
    ctx.moveTo(560, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }
  // Mascot spotlight glow
  const spot = ctx.createRadialGradient(w - 175, 210, 12, w - 175, 210, 190);
  spot.addColorStop(0, 'rgba(57, 185, 235, 0.34)');
  spot.addColorStop(0.6, 'rgba(57, 216, 155, 0.10)');
  spot.addColorStop(1, 'rgba(18, 18, 21, 0)');
  ctx.fillStyle = spot;
  ctx.fillRect(540, 0, 420, h);
  ctx.restore();

  // Official Wordmark / Pill (left-aligned with headline at x = 34)
  let pillX = 240;
  if (wordmarkImg) {
    const targetH = 34;
    const scale = targetH / (wordmarkImg.height || targetH);
    const drawW = Math.round((wordmarkImg.width || 180) * scale);
    ctx.drawImage(wordmarkImg, 34, 32, drawW, targetH);
    pillX = 34 + drawW + 18;
  } else {
    ctx.font = font(800, 24);
    ctx.fillStyle = RC_COLORS.cyan;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('RESENHA CAST', 34, 34);
  }

  drawPill(ctx, pillX, 36, 'COMUNIDADES PRIVADAS', {
    bg: RC_COLORS.onlineSoft,
    border: 'rgba(57, 216, 155, 0.45)',
    color: '#D1FAE5',
    dotColor: RC_COLORS.online,
    fontSize: 11.5,
    fontWeight: 700,
    height: 26,
    px: 10,
  });

  // Main Headline
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(800, 38);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Venha fazer parte do', 34, 86);
  ctx.fillStyle = RC_COLORS.cyan;
  ctx.fillText('ResenhaCast!', 34, 130);

  // Description
  ctx.font = font(400, 15.5);
  ctx.fillStyle = RC_COLORS.textDim;
  const descLines = wrapLines(
    ctx,
    'Voz em baixa latência, lives em 1080p60 com áudio limpo, Cineminha sincronizado, Radinho 24h e integração nativa com o Cartinha — feito pro seu squad.',
    540,
    3,
  );
  descLines.forEach((ln, i) => ctx.fillText(ln, 34, 184 + i * 22));

  // 4 Feature Cards (2x2 grid)
  const features = [
    { title: 'Voz Cristalina', sub: 'Baixa latência + RNNoise grátis', color: RC_COLORS.online },
    { title: 'Lives 1080p60', sub: 'Captura nativa sem lag no jogo', color: RC_COLORS.live },
    { title: 'Cineminha & Radinho', sub: 'Filmes e rádio sincronizados', color: RC_COLORS.cyan },
    { title: 'PC, Web & iOS', sub: 'Abre direto no aplicativo Windows', color: RC_COLORS.warn },
  ];
  const fStartY = 266;
  const fGap = 12;
  const fW = 264;
  const fH = 68;
  features.forEach((f, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const fx = 34 + col * (fW + fGap);
    const fy = fStartY + row * (fH + fGap);
    fillRoundRect(ctx, fx, fy, fW, fH, 14, RC_COLORS.panel);
    strokeRoundRect(ctx, fx, fy, fW, fH, 14, RC_COLORS.border, 1.2);
    fillRoundRect(ctx, fx + 12, fy + 18, 4, 32, 2, f.color);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(700, 15);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(f.title, fx + 26, fy + 15);
    ctx.font = font(400, 12.5);
    ctx.fillStyle = RC_COLORS.textDim;
    ctx.fillText(f.sub, fx + 26, fy + 38);
  });

  // Right Mascot Showcase Card
  const mBoxX = 610;
  const mBoxY = 54;
  const mBoxW = 316;
  const mBoxH = 354;
  fillRoundRect(ctx, mBoxX, mBoxY, mBoxW, mBoxH, 20, 'rgba(25, 25, 31, 0.86)');
  strokeRoundRect(ctx, mBoxX, mBoxY, mBoxW, mBoxH, 20, RC_COLORS.cyanBorder, 1.5);

  if (mascotImg) {
    drawContainImage(ctx, mascotImg, mBoxX + 48, mBoxY + 28, 220, 220);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = font(700, 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Compartilha e resenha.', mBoxX + mBoxW / 2, mBoxY + 266);

  fillRoundRect(ctx, mBoxX + 28, mBoxY + 302, mBoxW - 56, 32, 16, RC_COLORS.cyanSoft);
  strokeRoundRect(ctx, mBoxX + 28, mBoxY + 302, mBoxW - 56, 32, 16, RC_COLORS.cyanBorder, 1);
  ctx.font = font(600, 13);
  ctx.fillStyle = '#D9F4FF';
  ctx.textBaseline = 'middle';
  ctx.fillText('app.resenhacast.online', mBoxX + mBoxW / 2, mBoxY + 318.5);

  drawFooter(ctx, w, h, brandIcon, 'Clique abaixo para abrir no App, criar conta ou baixar para Windows');
  return canvas.toBuffer('image/png');
}

// Helper for callers to normalize participants from DiscordChannelLiveState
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
