import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage, type SKRSContext2D } from '@napi-rs/canvas';
import type { Client, ComponentEmojiResolvable } from 'discord.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type IconName =
  | 'rc_brand'
  | 'rc_live'
  | 'rc_play'
  | 'rc_screen'
  | 'rc_voice'
  | 'rc_headphones'
  | 'rc_users'
  | 'rc_eye'
  | 'rc_mic'
  | 'rc_micoff'
  | 'rc_refresh'
  | 'rc_settings'
  | 'rc_link'
  | 'rc_download'
  | 'rc_cards'
  | 'rc_prev'
  | 'rc_next'
  | 'rc_external'
  | 'rc_clock'
  | 'rc_sparkle';

const STROKE_LIGHT = '#E6EAF2';
const STROKE_CYAN = '#39B9EB';
const STROKE_LIVE = '#F43F5E';
const STROKE_OK = '#39D89B';

function setupStroke(ctx: SKRSContext2D, color = STROKE_LIGHT, width = 10) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function roundRect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function renderBrandIcon(): Promise<Buffer> {
  const c = createCanvas(128, 128);
  const ctx = c.getContext('2d');
  const candidates = [
    path.resolve(__dirname, '..', 'public', 'assets', 'resenhacast', '01-mascote', 'mascote-recorte-justo.png'),
    path.resolve(__dirname, '..', '..', 'client', 'public', 'assets', 'resenhacast', '01-mascote', 'mascote-recorte-justo.png'),
  ];
  for (const fp of candidates) {
    if (fs.existsSync(fp)) {
      const img = await loadImage(fs.readFileSync(fp));
      const pad = 8;
      const max = 128 - pad * 2;
      const scale = Math.min(max / (img.width || 1), max / (img.height || 1));
      const dw = (img.width || 1) * scale;
      const dh = (img.height || 1) * scale;
      ctx.drawImage(img, (128 - dw) / 2, (128 - dh) / 2, dw, dh);
      return c.toBuffer('image/png');
    }
  }
  // Minimal geometric fallback
  setupStroke(ctx, STROKE_CYAN, 11);
  ctx.beginPath();
  ctx.arc(64, 64, 42, 0, Math.PI * 2);
  ctx.stroke();
  return c.toBuffer('image/png');
}

export async function renderMinimalIcon(name: IconName): Promise<Buffer> {
  if (name === 'rc_brand') return renderBrandIcon();

  const c = createCanvas(128, 128);
  const ctx = c.getContext('2d');

  switch (name) {
    case 'rc_live': {
      ctx.beginPath();
      ctx.arc(64, 64, 44, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.24)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(64, 64, 24, 0, Math.PI * 2);
      ctx.fillStyle = STROKE_LIVE;
      ctx.fill();
      break;
    }
    case 'rc_play': {
      setupStroke(ctx, STROKE_LIGHT, 8);
      ctx.beginPath();
      ctx.moveTo(42, 28);
      ctx.lineTo(98, 64);
      ctx.lineTo(42, 100);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'rc_screen': {
      setupStroke(ctx, STROKE_LIGHT, 10);
      roundRect(ctx, 18, 24, 92, 62, 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(44, 106);
      ctx.lineTo(84, 106);
      ctx.moveTo(64, 86);
      ctx.lineTo(64, 106);
      ctx.stroke();
      break;
    }
    case 'rc_voice': {
      setupStroke(ctx, STROKE_CYAN, 10);
      ctx.beginPath();
      ctx.moveTo(22, 48);
      ctx.lineTo(42, 48);
      ctx.lineTo(68, 26);
      ctx.lineTo(68, 102);
      ctx.lineTo(42, 80);
      ctx.lineTo(22, 80);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(74, 64, 18, -0.78, 0.78);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(74, 64, 34, -0.82, 0.82);
      ctx.stroke();
      break;
    }
    case 'rc_headphones': {
      setupStroke(ctx, STROKE_LIGHT, 10);
      ctx.beginPath();
      ctx.arc(64, 68, 40, Math.PI, 0, false);
      ctx.stroke();
      roundRect(ctx, 18, 68, 22, 34, 9);
      ctx.stroke();
      roundRect(ctx, 88, 68, 22, 34, 9);
      ctx.stroke();
      break;
    }
    case 'rc_users': {
      setupStroke(ctx, STROKE_LIGHT, 9.5);
      ctx.beginPath();
      ctx.arc(48, 44, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(48, 104, 30, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(86, 48, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(88, 100, 22, Math.PI * 1.25, Math.PI * 1.85);
      ctx.stroke();
      break;
    }
    case 'rc_eye': {
      setupStroke(ctx, STROKE_CYAN, 9.5);
      ctx.beginPath();
      ctx.moveTo(16, 64);
      ctx.quadraticCurveTo(64, 20, 112, 64);
      ctx.quadraticCurveTo(64, 108, 16, 64);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(64, 64, 14, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'rc_mic': {
      setupStroke(ctx, STROKE_OK, 10);
      roundRect(ctx, 48, 20, 32, 52, 16);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(64, 66, 30, 0.15, Math.PI - 0.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(64, 96);
      ctx.lineTo(64, 110);
      ctx.moveTo(46, 110);
      ctx.lineTo(82, 110);
      ctx.stroke();
      break;
    }
    case 'rc_micoff': {
      setupStroke(ctx, STROKE_LIVE, 10);
      roundRect(ctx, 48, 22, 32, 50, 16);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(64, 66, 30, 0.3, Math.PI - 0.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(64, 96);
      ctx.lineTo(64, 110);
      ctx.stroke();
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(22, 106);
      ctx.lineTo(106, 22);
      ctx.stroke();
      break;
    }
    case 'rc_refresh': {
      setupStroke(ctx, STROKE_LIGHT, 10.5);
      ctx.beginPath();
      ctx.arc(64, 64, 36, 0.35, Math.PI * 1.82);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(80, 24);
      ctx.lineTo(100, 38);
      ctx.lineTo(84, 54);
      ctx.stroke();
      break;
    }
    case 'rc_settings': {
      setupStroke(ctx, STROKE_CYAN, 10);
      ctx.beginPath();
      ctx.moveTo(20, 38); ctx.lineTo(108, 38);
      ctx.moveTo(20, 64); ctx.lineTo(108, 64);
      ctx.moveTo(20, 90); ctx.lineTo(108, 90);
      ctx.stroke();
      for (const [cx, cy] of [[44, 38], [84, 64], [54, 90]]) {
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        ctx.fillStyle = '#19191F';
        ctx.fill();
        ctx.strokeStyle = STROKE_CYAN;
        ctx.stroke();
      }
      break;
    }
    case 'rc_link': {
      setupStroke(ctx, STROKE_LIGHT, 10.5);
      ctx.save();
      ctx.translate(64, 64);
      ctx.rotate(-Math.PI / 4);
      roundRect(ctx, -44, -14, 42, 28, 14);
      ctx.stroke();
      roundRect(ctx, 2, -14, 42, 28, 14);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'rc_download': {
      setupStroke(ctx, STROKE_LIGHT, 10.5);
      ctx.beginPath();
      ctx.moveTo(64, 22); ctx.lineTo(64, 80);
      ctx.moveTo(40, 58); ctx.lineTo(64, 82); ctx.lineTo(88, 58);
      ctx.moveTo(24, 92); ctx.lineTo(24, 104); ctx.lineTo(104, 104); ctx.lineTo(104, 92);
      ctx.stroke();
      break;
    }
    case 'rc_cards': {
      setupStroke(ctx, STROKE_LIGHT, 9.5);
      roundRect(ctx, 24, 30, 54, 74, 10);
      ctx.stroke();
      roundRect(ctx, 50, 20, 54, 74, 10);
      ctx.fillStyle = '#19191F';
      ctx.fill();
      ctx.strokeStyle = STROKE_CYAN;
      ctx.stroke();
      break;
    }
    case 'rc_prev': {
      setupStroke(ctx, STROKE_LIGHT, 12);
      ctx.beginPath();
      ctx.moveTo(78, 28);
      ctx.lineTo(44, 64);
      ctx.lineTo(78, 100);
      ctx.stroke();
      break;
    }
    case 'rc_next': {
      setupStroke(ctx, STROKE_LIGHT, 12);
      ctx.beginPath();
      ctx.moveTo(50, 28);
      ctx.lineTo(84, 64);
      ctx.lineTo(50, 100);
      ctx.stroke();
      break;
    }
    case 'rc_external': {
      setupStroke(ctx, STROKE_LIGHT, 10.5);
      ctx.beginPath();
      ctx.moveTo(44, 84); ctx.lineTo(94, 34);
      ctx.moveTo(58, 34); ctx.lineTo(94, 34); ctx.lineTo(94, 70);
      ctx.stroke();
      break;
    }
    case 'rc_clock': {
      setupStroke(ctx, STROKE_CYAN, 10);
      ctx.beginPath();
      ctx.arc(64, 64, 42, 0, Math.PI * 2);
      ctx.stroke();
      setupStroke(ctx, STROKE_LIGHT, 10);
      ctx.beginPath();
      ctx.moveTo(64, 38);
      ctx.lineTo(64, 64);
      ctx.lineTo(84, 74);
      ctx.stroke();
      break;
    }
    case 'rc_sparkle': {
      // Minimalist 4-point editorial star + tiny accent star
      ctx.fillStyle = STROKE_LIGHT;
      ctx.beginPath();
      ctx.moveTo(58, 18);
      ctx.quadraticCurveTo(58, 56, 96, 56);
      ctx.quadraticCurveTo(58, 56, 58, 94);
      ctx.quadraticCurveTo(58, 56, 20, 56);
      ctx.quadraticCurveTo(58, 56, 58, 18);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = STROKE_CYAN;
      ctx.beginPath();
      ctx.moveTo(94, 72);
      ctx.quadraticCurveTo(94, 90, 112, 90);
      ctx.quadraticCurveTo(94, 90, 94, 108);
      ctx.quadraticCurveTo(94, 90, 76, 90);
      ctx.quadraticCurveTo(94, 90, 94, 72);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }

  return c.toBuffer('image/png');
}

export const ALL_ICON_NAMES: IconName[] = [
  'rc_brand',
  'rc_live',
  'rc_play',
  'rc_screen',
  'rc_voice',
  'rc_headphones',
  'rc_users',
  'rc_eye',
  'rc_mic',
  'rc_micoff',
  'rc_refresh',
  'rc_settings',
  'rc_link',
  'rc_download',
  'rc_cards',
  'rc_prev',
  'rc_next',
  'rc_external',
  'rc_clock',
  'rc_sparkle',
];

export interface IconRegistry {
  tag(name: IconName): string;
  button(name: IconName): ComponentEmojiResolvable | undefined;
}

export function createEmptyIconRegistry(): IconRegistry {
  return {
    tag: () => '',
    button: () => undefined,
  };
}

export async function syncApplicationIcons(client: Client): Promise<IconRegistry> {
  const map = new Map<IconName, { id: string; name: string }>();
  try {
    const app = client.application;
    if (!app) return createEmptyIconRegistry();
    const existing = await app.emojis.fetch();
    const byName = new Map<string, { id: string; name: string }>();
    for (const e of existing.values()) {
      if (e.name) byName.set(e.name, { id: e.id, name: e.name });
    }

    for (const name of ALL_ICON_NAMES) {
      const hit = byName.get(name);
      if (hit) {
        map.set(name, hit);
        continue;
      }
      try {
        const buf = await renderMinimalIcon(name);
        const created = await app.emojis.create({ attachment: buf, name });
        if (created?.id && created.name) {
          map.set(name, { id: created.id, name: created.name });
        }
      } catch (err: any) {
        console.warn(`[ResenhaX] Não foi possível enviar ícone ${name}:`, err?.message || err);
      }
    }
    console.log(`[ResenhaX] ${map.size}/${ALL_ICON_NAMES.length} ícones minimalistas sincronizados`);
  } catch (err: any) {
    console.warn('[ResenhaX] Falha ao sincronizar ícones da aplicação:', err?.message || err);
  }

  return {
    tag(name: IconName): string {
      const e = map.get(name);
      return e ? `<:${e.name}:${e.id}>` : '';
    },
    button(name: IconName): ComponentEmojiResolvable | undefined {
      const e = map.get(name);
      return e ? { id: e.id, name: e.name } : undefined;
    },
  };
}
