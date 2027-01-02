import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadImage, type Image } from '@napi-rs/canvas';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface CartinhaCharacterEntry {
  id: string;
  name: string;
  work: string;
  file: string;
  accent: string;
}

export interface LoadedCartinhaCharacter extends CartinhaCharacterEntry {
  image: Image;
}

let cachedCharsDir: string | null | undefined;
let cachedManifest: CartinhaCharacterEntry[] | null = null;
const imageCache = new Map<string, Image>();
let shuffleBag: string[] = [];
let lastPickedId = '';

function resolveCharsDir(): string | null {
  if (cachedCharsDir !== undefined) return cachedCharsDir;
  const candidates = [
    path.resolve(__dirname, '..', 'assets', 'cartinha-chars'),
    path.resolve(__dirname, '..', '..', 'server', 'assets', 'cartinha-chars'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      cachedCharsDir = dir;
      return dir;
    }
  }
  cachedCharsDir = null;
  return null;
}

function titleFromFilename(file: string): string {
  return file
    .replace(/\.(png|jpe?g|webp)$/i, '')
    .split(/[-_]+/)
    .filter(Boolean)
    .map(w => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

export function listCartinhaCharacters(): CartinhaCharacterEntry[] {
  if (cachedManifest) return cachedManifest;
  const dir = resolveCharsDir();
  if (!dir) {
    cachedManifest = [];
    return cachedManifest;
  }

  const manifestPath = path.join(dir, 'characters.json');
  const entries: CartinhaCharacterEntry[] = [];
  const seenFiles = new Set<string>();

  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item.file !== 'string') continue;
          const full = path.join(dir, item.file);
          if (!fs.existsSync(full)) continue;
          seenFiles.add(item.file.toLowerCase());
          entries.push({
            id: String(item.id || item.file.replace(/\.[^.]+$/, '')),
            name: String(item.name || titleFromFilename(item.file)),
            work: String(item.work || 'Cartinha'),
            file: item.file,
            accent: typeof item.accent === 'string' && /^#[0-9a-f]{6}$/i.test(item.accent) ? item.accent : '#8E8BFF',
          });
        }
      }
    } catch {}
  }

  // Also pick up any extra .png files dropped directly into assets/cartinha-chars/
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!/\.png$/i.test(f)) continue;
      if (seenFiles.has(f.toLowerCase())) continue;
      entries.push({
        id: f.replace(/\.png$/i, ''),
        name: titleFromFilename(f),
        work: 'Cartinha',
        file: f,
        accent: '#8E8BFF',
      });
    }
  } catch {}

  cachedManifest = entries;
  return entries;
}

export function resetCharacterCache() {
  cachedCharsDir = undefined;
  cachedManifest = null;
  imageCache.clear();
  shuffleBag = [];
  lastPickedId = '';
}

function refillBag(entries: CartinhaCharacterEntry[]) {
  const ids = entries.map(e => e.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  // Avoid immediate repeat across bag boundary
  if (ids.length > 1 && ids[ids.length - 1] === lastPickedId) {
    [ids[0], ids[ids.length - 1]] = [ids[ids.length - 1], ids[0]];
  }
  shuffleBag = ids;
}

export async function pickRandomCartinhaCharacter(preferId?: string): Promise<LoadedCartinhaCharacter | null> {
  const dir = resolveCharsDir();
  const entries = listCartinhaCharacters();
  if (!dir || !entries.length) return null;

  let chosen: CartinhaCharacterEntry | undefined;
  if (preferId) {
    chosen = entries.find(e => e.id === preferId);
  }
  if (!chosen) {
    if (!shuffleBag.length) refillBag(entries);
    const nextId = shuffleBag.pop();
    chosen = entries.find(e => e.id === nextId) || entries[0];
    lastPickedId = chosen.id;
  }

  let img = imageCache.get(chosen.file);
  if (!img) {
    const full = path.join(dir, chosen.file);
    try {
      img = await loadImage(fs.readFileSync(full));
      imageCache.set(chosen.file, img);
    } catch {
      return null;
    }
  }
  return { ...chosen, image: img };
}
