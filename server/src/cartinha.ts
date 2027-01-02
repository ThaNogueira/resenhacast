import crypto from 'node:crypto';
import { readReaderSession, saveReaderSession } from './cartinhaReader.js';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, Router } from 'express';
import { databasePath, one, run } from './database.js';

// The service credential may go only to Cartinha. Local mocks require a test process.
function endpoint(mock: string | undefined, official: string) {
  return process.env.NODE_ENV === 'test' && mock && /^http:\/\/127\.0\.0\.1:\d+$/.test(mock) ? mock : official;
}
const SITE_BASE = endpoint(process.env.CARTINHA_SITE_URL, 'https://cartinha.net');
const API_BASE = endpoint(process.env.CARTINHA_API_URL, 'https://api.cartinha.net');
const CDN_BASE = endpoint(process.env.CARTINHA_CDN_URL, 'https://cdn.cartinha.net');
const CDN_ORIGIN = (() => {
  try { return new URL(CDN_BASE).origin; } catch { return 'https://cdn.cartinha.net'; }
})();

const CACHE_DIR = path.join(path.dirname(databasePath), 'cartinha-cache');
const MAX_CACHE_BYTES = 120 * 1024 * 1024;
const MAX_ASSET_BYTES = 8 * 1024 * 1024;
const AUTO_SYNC_TTL_MS = 20 * 60_000;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface CartinhaTagItem {
  id: string;
  label: string;
  display: 'icon' | 'text' | 'both';
  iconName: string;
  color: string;
  bgFrom: string;
  bgTo: string;
}

export interface CartinhaRarityItem {
  key: string;
  label: string;
  count: number;
  tone: string;
}

export interface CartinhaCompletedWork {
  id: string;
  name: string;
  slug: string;
  formatSlug: string;
  characterCount: number;
  logoUrl: string;
}

export interface CartinhaCollectorMedal {
  workId: string;
  workName: string;
  workSlug: string;
  formatSlug: string;
  position: number;
  logoUrl: string;
}

export interface CartinhaCardItem {
  id: string;
  code: string;
  characterId: string;
  name: string;
  workName: string;
  workSlug: string;
  workLogoUrl: string;
  level: number;
  variant: string;
  foil: boolean;
  count: number;
  imageUrl: string;
  thumbUrl: string;
  owners: number;
  wanters: number;
  locked: boolean;
  transmuted: boolean;
  slot?: number;
}

export interface CartinhaKeychainBorder {
  id: string;
  name: string;
  imageUrl: string;
  backgroundUrl: string;
  overlayUrl: string;
}

export interface CartinhaKeychainPage {
  index: number;
  border: CartinhaKeychainBorder | null;
  cards: CartinhaCardItem[];
}

export interface CartinhaCustomCollection {
  id: string;
  name: string;
  count: number;
  coverUrl: string;
}

export interface CartinhaSocialLink {
  key: string;
  label: string;
  value: string;
  url: string;
}

export interface CartinhaPublicProfile {
  cartinhaUserId: string;
  playerKey: string;
  nickname: string;
  displayName: string;
  pronouns: string;
  bio: string;
  joinedAt: string;
  plus: boolean;
  tradeLikes: number;
  friendsCount: number | null;
  profileUrl: string;
  avatarUrl: string;
  avatarFrameUrl: string;
  coverUrl: string;
  wallpaperUrl: string;
  cardBack: string;
  nameEffect: string;
  profileEffect: string;
  profileEffectColor: string;
  profileColor: { from: string; to: string } | null;
  collectorBadgeColor: string;
  mainTags: CartinhaTagItem[];
  collectorTags: CartinhaTagItem[];
  collectorMedals: CartinhaCollectorMedal[];
  profileMusic: {
    service: string;
    kind: string;
    id: string;
    embedUrl: string;
    openUrl: string;
  } | null;
  listening: {
    nowPlaying: boolean;
    track: string;
    artist: string;
    album: string;
    imageUrl: string;
    url: string;
  } | null;
  socials: CartinhaSocialLink[];
  stats: {
    totalCards: number;
    totalCharacters: number;
    friendsCount: number | null;
    tradeLikes: number;
    completedWorksCount: number;
    rarities: CartinhaRarityItem[];
  };
  completedWorks: CartinhaCompletedWork[];
  keychainPages: CartinhaKeychainPage[];
  collectionCards: CartinhaCardItem[];
  customCollections: CartinhaCustomCollection[];
  wishlist: {
    used: number | null;
    max: number | null;
    works: { id: string; name: string; formatName: string }[];
    characters: CartinhaCardItem[];
  };
  syncedAt: number;
}

function ensureCacheDir() {
  try { fs.mkdirSync(CACHE_DIR, { recursive: true }); } catch {}
}

function parseCookieString(raw: string): Map<string, string> {
  const jar = new Map<string, string>();
  for (const part of String(raw || '').split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    const low = k.toLowerCase();
    if (['path', 'domain', 'expires', 'max-age', 'samesite', 'secure', 'httponly', 'priority', 'partitioned'].includes(low)) continue;
    if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(k)) continue;
    if (/[\r\n\x00]/.test(v)) continue;
    jar.set(k, v);
  }
  return jar;
}

function mergeResponseCookies(jar: Map<string, string>, res: globalThis.Response) {
  const setCookies: string[] = typeof (res.headers as any).getSetCookie === 'function'
    ? (res.headers as any).getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')!] : []);
  for (const sc of setCookies) {
    const first = sc.split(';')[0]?.trim();
    if (!first) continue;
    const eq = first.indexOf('=');
    if (eq <= 0) continue;
    const name = first.slice(0, eq).trim();
    const val = first.slice(eq + 1).trim();
    if (!name) continue;
    if (!val || /max-age=0/i.test(sc)) jar.delete(name);
    else jar.set(name, val);
  }
}

function serializeCookieJar(jar: Map<string, string>): string {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

const MIME_BY_EXT: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

function allowedCdnAssetUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let u: URL;
  try {
    u = raw.startsWith('/') ? new URL(raw, SITE_BASE) : new URL(raw);
  } catch {
    return null;
  }
  if (u.origin !== CDN_ORIGIN) return null;
  if (u.username || u.password) return null;
  const ext = path.posix.extname(u.pathname).toLowerCase();
  if (!MIME_BY_EXT[ext]) return null;
  return u;
}

function registerAsset(
  ownerId: string,
  rawUrl: unknown,
  assetsMap: Record<string, string>,
): string {
  const parsed = allowedCdnAssetUrl(rawUrl);
  if (!parsed) return '';
  const ext = path.posix.extname(parsed.pathname).toLowerCase();
  const hash = crypto.createHash('sha256').update(parsed.pathname).digest('hex').slice(0, 24) + ext;
  assetsMap[hash] = parsed.toString();
  return `/api/cartinha/asset/${ownerId}/${hash}`;
}

function shortCardCode(rawId: unknown): string {
  const s = typeof rawId === 'string' ? rawId.trim() : '';
  if (!s) return '';
  const clean = s.replace(/-/g, '').toUpperCase();
  return clean.length >= 6 ? `#${clean.slice(-6)}` : `#${clean}`;
}

const FINISH_VARIANT: Record<string, string> = {
  standard: 'standard',
  holo: 'holo',
  holographic: 'holo',
  lenticular: 'lenticular',
  shattered: 'shard',
  shard: 'shard',
  pixel: 'pixel',
  inverted: 'inverted',
  prismatic: 'prismatic',
  sentimental: 'sentimental',
  halloween: 'halloween',
  christmas: 'christmas',
  event: 'event',
};

function normalizeCard(
  raw: Record<string, any>,
  ownerId: string,
  assetsMap: Record<string, string>,
  fallbackSlot?: number,
): CartinhaCardItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || (Array.isArray(raw.card_ids) && raw.card_ids[0]) || raw.character_id || '').trim();
  const characterId = String(raw.character_id || id).trim();
  const name = String(raw.character_name || raw.name || '').trim();
  if (!name) return null;
  const rawImg = Array.isArray(raw.images) && raw.images[0]
    ? raw.images[0]
    : (raw.special_image || raw.special_image_2 || raw.special_image_3 || raw.image || '');
  const rawThumb = Array.isArray(raw.images_thumb) && raw.images_thumb[0]
    ? raw.images_thumb[0]
    : (raw.special_image_thumb || raw.image_thumb || rawImg || '');
  const imageUrl = registerAsset(ownerId, rawImg, assetsMap);
  const thumbUrl = registerAsset(ownerId, rawThumb, assetsMap) || imageUrl;
  const work = raw.work && typeof raw.work === 'object' ? raw.work : {};
  const finishKey = String(raw.finish || '').toLowerCase();
  return {
    id: id || characterId,
    code: raw.dex_number ? `#${String(raw.dex_number)}` : shortCardCode(raw.card_id || raw.id || (Array.isArray(raw.card_ids) && raw.card_ids[0])),
    characterId,
    name: name.slice(0, 80),
    workName: String(work.name || '').trim().slice(0, 90),
    workSlug: String(work.slug || '').trim().slice(0, 80),
    workLogoUrl: registerAsset(ownerId, work.logo_url, assetsMap),
    level: Math.max(1, Math.min(20, Number(raw.level || raw.highest_level_owned || 1) || 1)),
    variant: FINISH_VARIANT[finishKey] || (finishKey ? finishKey.slice(0, 20) : 'standard'),
    foil: Boolean(raw.foil),
    count: Math.max(1, Number(raw.count || 1) || 1),
    imageUrl,
    thumbUrl,
    owners: Math.max(0, Number(raw.owners || 0) || 0),
    wanters: Math.max(0, Number(raw.wanters_character ?? raw.wanters ?? 0) || 0),
    locked: Boolean(raw.locked),
    transmuted: Boolean(raw.transmuted),
    ...(fallbackSlot !== undefined ? { slot: Number.isInteger(raw.slot) ? Number(raw.slot) : fallbackSlot } : {}),
  };
}

function normalizeBorder(
  raw: unknown,
  ownerId: string,
  assetsMap: Record<string, string>,
): CartinhaKeychainBorder | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, any>;
  const imageUrl = registerAsset(ownerId, b.image_url, assetsMap);
  const backgroundUrl = registerAsset(ownerId, b.background_url, assetsMap);
  const overlayUrl = registerAsset(ownerId, b.overlay_url, assetsMap);
  if (!imageUrl && !backgroundUrl && !overlayUrl) return null;
  return {
    id: String(b.id || 'custom').slice(0, 48),
    name: String(b.name || 'Borda personalizada').slice(0, 64),
    imageUrl,
    backgroundUrl,
    overlayUrl,
  };
}

function normalizeTags(rawList: unknown): CartinhaTagItem[] {
  if (!Array.isArray(rawList)) return [];
  const out: CartinhaTagItem[] = [];
  for (const item of rawList.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Record<string, any>;
    const label = String(t.label || t.name || '').trim().slice(0, 36);
    if (!label && !t.icon_name) continue;
    out.push({
      id: String(t.id || label || out.length).slice(0, 48),
      label: label || 'cartinha+',
      display: t.display === 'icon' || t.display === 'text' ? t.display : 'both',
      iconName: String(t.icon_name || '').slice(0, 32),
      color: /^#[0-9a-f]{3,8}$/i.test(String(t.color || '')) ? String(t.color) : '#ffffff',
      bgFrom: /^#[0-9a-f]{3,8}$/i.test(String(t.bg_from || '')) ? String(t.bg_from) : '#6800ff',
      bgTo: /^#[0-9a-f]{3,8}$/i.test(String(t.bg_to || '')) ? String(t.bg_to) : '',
    });
  }
  return out;
}

const RARITY_DEFS: { key: string; fields: string[]; label: string; tone: string }[] = [
  { key: '1', fields: ['1'], label: 'Nível I', tone: 'lvl-1' },
  { key: '2', fields: ['2'], label: 'Nível II', tone: 'lvl-2' },
  { key: '3', fields: ['3'], label: 'Nível III', tone: 'lvl-3' },
  { key: '4', fields: ['4'], label: 'Nível IV', tone: 'lvl-4' },
  { key: '5', fields: ['5'], label: 'Nível V', tone: 'lvl-5' },
  { key: '6', fields: ['6'], label: 'Nível VI', tone: 'lvl-6' },
  { key: '7', fields: ['7'], label: 'Nível VII', tone: 'lvl-7' },
  { key: '8', fields: ['8'], label: 'Nível VIII', tone: 'lvl-8' },
  { key: '9', fields: ['9'], label: 'Nível IX', tone: 'lvl-9' },
  { key: '10', fields: ['10'], label: 'Nível X', tone: 'lvl-10' },
  { key: 'holo', fields: ['holo'], label: 'Holo', tone: 'holo' },
  { key: 'lent', fields: ['lent'], label: 'Lenticular', tone: 'lent' },
  { key: 'shard', fields: ['shard'], label: 'Estilhaçada', tone: 'shard' },
  { key: 'pix', fields: ['pix'], label: 'Pixelada', tone: 'pix' },
  { key: 'inv', fields: ['inv'], label: 'Invertida', tone: 'inv' },
  { key: 'prism', fields: ['prism'], label: 'Prismática', tone: 'prism' },
  { key: 'sent', fields: ['sent'], label: 'Sentimental', tone: 'sent' },
  { key: 'nat', fields: ['christmas', 'nat'], label: 'Natal', tone: 'christmas' },
  { key: 'hal', fields: ['halloween'], label: 'Halloween', tone: 'halloween' },
];

function normalizeRarities(byRarityRaw: unknown): CartinhaRarityItem[] {
  if (!byRarityRaw || typeof byRarityRaw !== 'object') return [];
  const r = byRarityRaw as Record<string, any>;
  const out: CartinhaRarityItem[] = [];
  for (const def of RARITY_DEFS) {
    let val = 0;
    for (const f of def.fields) {
      const n = Number(r[f] || 0);
      if (n > 0) { val = n; break; }
    }
    if (val > 0) out.push({ key: def.key, label: def.label, count: val, tone: def.tone });
  }
  const christmas = Number(r.christmas || 0);
  const halloween = Number(r.halloween || 0);
  const rawEvt = Number(r.evt || 0);
  const extraEvt = Math.max(0, rawEvt - christmas - halloween);
  if (extraEvt > 0) {
    out.push({ key: 'evt', label: 'Evento', count: extraEvt, tone: 'event' });
  }
  return out;
}

const SOCIAL_FIELDS: { field: string; key: string; label: string; url: (v: string) => string }[] = [
  { field: 'lastfm_user', key: 'lastfm', label: 'Last.fm', url: v => `https://www.last.fm/user/${encodeURIComponent(v)}` },
  { field: 'spotify_user', key: 'spotify', label: 'Spotify', url: v => `https://open.spotify.com/user/${encodeURIComponent(v)}` },
  { field: 'steam_id', key: 'steam', label: 'Steam', url: v => `https://steamcommunity.com/id/${encodeURIComponent(v)}` },
  { field: 'anilist_user', key: 'anilist', label: 'AniList', url: v => `https://anilist.co/user/${encodeURIComponent(v)}` },
  { field: 'mal_user', key: 'mal', label: 'MyAnimeList', url: v => `https://myanimelist.net/profile/${encodeURIComponent(v)}` },
  { field: 'letterboxd_user', key: 'letterboxd', label: 'Letterboxd', url: v => `https://letterboxd.com/${encodeURIComponent(v)}/` },
  { field: 'twitch_user', key: 'twitch', label: 'Twitch', url: v => `https://www.twitch.tv/${encodeURIComponent(v)}` },
  { field: 'youtube_handle', key: 'youtube', label: 'YouTube', url: v => `https://www.youtube.com/@${encodeURIComponent(v.replace(/^@/, ''))}` },
  { field: 'x_user', key: 'x', label: 'X', url: v => `https://x.com/${encodeURIComponent(v.replace(/^@/, ''))}` },
  { field: 'instagram_user', key: 'instagram', label: 'Instagram', url: v => `https://www.instagram.com/${encodeURIComponent(v.replace(/^@/, ''))}` },
  { field: 'bluesky_handle', key: 'bluesky', label: 'Bluesky', url: v => `https://bsky.app/profile/${encodeURIComponent(v.replace(/^@/, ''))}` },
  { field: 'psn_id', key: 'psn', label: 'PSN', url: () => '' },
  { field: 'xbox_gamertag', key: 'xbox', label: 'Xbox', url: () => '' },
];

function extractSocials(source: Record<string, any>): CartinhaSocialLink[] {
  const out: CartinhaSocialLink[] = [];
  for (const s of SOCIAL_FIELDS) {
    const raw = typeof source[s.field] === 'string' ? source[s.field].trim() : '';
    if (!raw) continue;
    out.push({ key: s.key, label: s.label, value: raw.slice(0, 48), url: s.url(raw) });
  }
  return out;
}

async function fetchJson(url: string, init: RequestInit, timeoutMs = 15_000): Promise<{ res: globalThis.Response; data: any }> {
  const res = await fetch(url, {
    ...init,
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  });
  const txt = await res.text();
  let data: any = null;
  try { data = txt ? JSON.parse(txt) : null; } catch { data = null; }
  return { res, data };
}

async function pruneCacheIfNeeded() {
  try {
    ensureCacheDir();
    const entries = fs.readdirSync(CACHE_DIR, { withFileTypes: true }).filter(e => e.isFile());
    let total = 0;
    const stats = entries.map(e => {
      const full = path.join(CACHE_DIR, e.name);
      const st = fs.statSync(full);
      total += st.size;
      return { full, size: st.size, mtime: st.mtimeMs };
    });
    if (total <= MAX_CACHE_BYTES) return;
    stats.sort((a, b) => a.mtime - b.mtime);
    for (const item of stats) {
      if (total <= MAX_CACHE_BYTES * 0.8) break;
      try {
        fs.unlinkSync(item.full);
        total -= item.size;
      } catch {}
    }
  } catch {}
}

async function downloadAndCacheAsset(assetHash: string, signedUrl: string): Promise<Buffer | null> {
  if (!/^[0-9a-f]{24}\.(webp|png|jpg|jpeg|gif|svg)$/.test(assetHash)) return null;
  const parsed = allowedCdnAssetUrl(signedUrl);
  if (!parsed) return null;
  try {
    const res = await fetch(parsed, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'image/*,*/*;q=0.8' },
      redirect: 'manual',
      signal: AbortSignal.timeout(12_000),
    });
    // A CDN may return a login page with HTTP 200 for an expired signature.
    const type = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!res.ok || (type && !type.startsWith('image/') && type !== 'application/octet-stream')) {
      await res.body?.cancel();
      return null;
    }
    const len = Number(res.headers.get('content-length') || 0);
    if (len > MAX_ASSET_BYTES) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX_ASSET_BYTES || /^\s*<(?:!doctype\s+html|html\b)/i.test(buf.toString('utf8', 0, 256))) return null;
    ensureCacheDir();
    const tmp = path.join(CACHE_DIR, `${assetHash}.${process.pid}.${Date.now()}.tmp`);
    const dest = path.join(CACHE_DIR, assetHash);
    fs.writeFileSync(tmp, buf, { mode: 0o600 });
    fs.renameSync(tmp, dest);
    return buf;
  } catch {
    return null;
  }
}

export function attachCartinhaRoutes(
  api: Router,
  deps: {
    route: (fn: (req: Request, res: Response) => unknown) => any;
    fail: (status: number, message: string) => never;
    limit: (key: string, max: number, windowMs: number) => void;
    me: (res: Response) => { user: { id: string } };
    notifyProfileChanged: (userId: string) => void;
  },
) {
  const { route, fail, limit, me, notifyProfileChanged } = deps;
  type Link = { user_id: string; player_id: string; nickname: string; show_on_profile: number; connected_at: number };
  type Snapshot = { profile: CartinhaPublicProfile; assets: Record<string, string>; proofText: string };
  const links = (uid: string) => one<Link>('SELECT * FROM cartinha_links WHERE user_id=?', uid);
  const cache = new Map<string, Snapshot>();
  const pending = new Map<string, { nickname: string; playerId: string; code: string; expiresAt: number }>();
  const loading = new Map<string, Promise<Snapshot>>();
  const unavailable = 'Cartinha em manutenção';
  const missing = 'Perfil não encontrado. Confira se o @ do Cartinha mudou.';
  const hidden = 'Este álbum não está público no Cartinha.';
  const readerError = 'Cartinha em manutenção';
  const readerPath = process.env.CARTINHA_READER_FILE;
  let reader: { source: string; jar: Map<string,string>; login: string; password: string } | undefined;
  let reconnecting: Promise<void> | undefined;
  let lastLogin = 0;
  let auth: Promise<string> | undefined;
  let token = '';
  let expires = 0;
  let retryAfter = 0;

  function offline(blocked = false): never {
    expires = 0;
    cache.clear();
    retryAfter = blocked ? Infinity : Date.now() + 60_000;
    return fail(503, readerError);
  }

  function handle(raw: unknown) {
    const name = String(raw ?? '').trim().replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9_][a-z0-9_.-]{0,39}$/.test(name)) fail(400, 'Informe o @ do Cartinha, por exemplo @thore.');
    return name;
  }

  function service() {
    if (!readerPath) return fail(503, readerError);
    try {
      const stat = fs.statSync(readerPath);
      const source = [stat.ino, stat.mtimeMs, stat.size].join(':');
      if (source !== reader?.source) {
        const record = JSON.parse(readReaderSession(readerPath));
        if (!record?.login || !record?.password) throw Error();
        reader = { source, jar: parseCookieString(record.cookie), login: record.login, password: record.password };
        lastLogin = 0;
        cache.clear();
        expires = 0;
        retryAfter = 0;
      }
    } catch { return fail(503, readerError); }
    if (retryAfter > Date.now()) return fail(503, readerError);

    return reader.jar;
  }

  async function reconnect(stale: Map<string, string>) {
    if (stale !== reader?.jar) return;
    if (reconnecting) return reconnecting;
    if (Date.now() - lastLogin < 300_000) return offline();
    lastLogin = Date.now();
    const account = reader;
    reconnecting = (async () => {
      const login = await fetchJson(SITE_BASE + '/backend/auth/login', {
        method: 'POST', headers: { Origin: SITE_BASE, Referer: SITE_BASE + '/', 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
        body: JSON.stringify({ login: account.login, password: account.password, lembrar: true }),
      }, 10000).catch(() => offline());
      if (!login.res.ok || !login.data?.user || login.data.codigo || login.data.mustChangePassword) {
        offline(login.res.status === 401 || login.res.status === 403 || !!login.data?.codigo || !!login.data?.mustChangePassword);
      }
      const jar = new Map<string,string>();
      mergeResponseCookies(jar, login.res);
      if (!jar.size) return offline();
      if (reader === account) {
        account.jar = jar;
        expires = 0;
        if (process.platform === 'win32' && readerPath && process.env.NODE_ENV !== 'test') {
          saveReaderSession(readerPath, JSON.stringify({ login: account.login, password: account.password, cookie: serializeCookieJar(jar) }));
        }
      }
    })().finally(() => { reconnecting = undefined; });
    return reconnecting;
  }

  async function site(url: string, method = 'GET', retry = true): Promise<Awaited<ReturnType<typeof fetchJson>>> {
    const jar = service();
    const response = await fetchJson(SITE_BASE + '/backend/' + url, {
      method, headers: { Cookie: serializeCookieJar(jar), Origin: SITE_BASE, Referer: SITE_BASE + '/', Accept: 'application/json', 'User-Agent': USER_AGENT },
    }, 8000).catch(() => fail(503, unavailable));
    if (response.res.status === 429) offline();
    mergeResponseCookies(jar, response.res);
    if (response.res.status === 401 || (response.res.status >= 300 && response.res.status < 400) ||
        (url === 'auth/cartinha-token' && (response.res.status === 403 || (response.res.ok && !response.data?.token)))) {
      if (!retry) return offline();
      await reconnect(jar);
      return site(url, method, false);
    }
    return response;
  }

  async function accessToken() {
    service();
    if (Date.now() < expires) return token;
    if (!auth) auth = site('auth/cartinha-token', 'POST').then(({ res, data }) => {
      if (!res.ok || !data?.token) return offline();
      token = data.token;
      expires = Math.min(Date.parse(data.expires_at) || Date.now() + 240_000, Date.now() + 90_000) - 30_000;
      return token;
    }).finally(() => { auth = undefined; });
    return auth;
  }

  async function publicApi(path: string, retry = true): Promise<Awaited<ReturnType<typeof fetchJson>>> {
    const bearer = await accessToken();
    const out = await fetchJson(API_BASE + '/v1/' + path, {
      headers: { Authorization: 'Bearer ' + bearer, Origin: SITE_BASE, Referer: SITE_BASE + '/', Accept: 'application/json', 'User-Agent': USER_AGENT },
    }, 8000).catch(() => fail(503, unavailable));
    if (out.res.status === 429) offline();
    if (out.res.status !== 401) return out;
    if (!retry) return offline();
    if (token === bearer) expires = 0;
    return publicApi(path, false);
  }

  const isPrivate = (obj: any) => obj?.private === true || obj?.album_public === false || obj?.albumPublic === false || !!obj?.album_hidden_reason;
  async function readPlayer(nickname: string): Promise<Snapshot> {
    await accessToken();
    const person = await site('people/' + encodeURIComponent(nickname));
    if (person.res.status === 404) fail(404, missing);
    if (person.res.status === 403 || isPrivate(person.data?.user)) fail(403, hidden);
    const siteUser = person.data?.user;
    if (!person.res.ok || !siteUser?.id || !siteUser.nickname) fail(503, unavailable);
    if (String(siteUser.nickname).toLowerCase() !== nickname) fail(404, missing);
    if (siteUser.apiUserId === null) fail(404, 'Este jogador ainda não começou o álbum.');
    const cartinhaUserId = String(siteUser.id);
    const ownerId = nickname + '/' + identity(cartinhaUserId);
    const player = 'users/' + encodeURIComponent(cartinhaUserId);
    const page = await publicApi(player + '/cards?group_by=character&page=1&per_page=36&include_summary=true');
    const cardsData = page.data;
    if (page.res.status === 403 || isPrivate(cardsData) || isPrivate(cardsData?.profile)) fail(403, hidden);
    if (page.res.status === 404) fail(404, missing);
    if (!page.res.ok || !cardsData || !(Array.isArray(cardsData.slots) || Array.isArray(cardsData.keychain_pages) ||
      Array.isArray(cardsData.keychain) || Number.isFinite(cardsData.total) || Number.isFinite(cardsData.summary?.total))) fail(503, unavailable);
    const meApi = { ...cardsData, ...cardsData.profile };
    const proofText = [siteUser.bio, meApi.bio].filter(x => typeof x === 'string').join(' ');
    const optional = (path: string) => publicApi(path)
      .then(({ res, data }) => res.ok && !isPrivate(data) ? data : null).catch(() => null);
    const [collectionsData, wishlistData, listeningData, friendsOut] = await Promise.all([
      optional(player + '/collections'), optional(player + '/wishlist'), optional('players/' + nickname + '/listening'),
      site('people/' + nickname + '/friends').catch(() => null),
    ]);

    let friendsCount: number | null = null;
    if (friendsOut?.res.ok && friendsOut.data) {
      if (typeof friendsOut.data.total === 'number') friendsCount = friendsOut.data.total;
      else if (Array.isArray(friendsOut.data.friends)) friendsCount = friendsOut.data.friends.length;
      else if (Array.isArray(friendsOut.data.users)) friendsCount = friendsOut.data.users.length;
      else if (Array.isArray(friendsOut.data)) friendsCount = friendsOut.data.length;
    }

    const assetsMap: Record<string, string> = {};

    const displayName = String(meApi.display_name || siteUser.name || nickname).trim().slice(0, 64);
    const pronouns = String(meApi.pronouns || cardsData.pronouns || '').trim().slice(0, 32);
    const bio = String(meApi.bio ?? siteUser.bio ?? '').replace(/RC-[0-9A-F]{12}/g,'').trim().slice(0, 300);
    const joinedAt = String(meApi.created_at || cardsData.joined_at || '').trim().slice(0, 40);
    const plus = Boolean(siteUser.plus || meApi.subscribed);
    const tradeLikes = Math.max(0, Number(meApi.trade_likes ?? cardsData.trade_likes ?? 0) || 0);

    const avatarUrl = registerAsset(ownerId, meApi.avatar_url || siteUser.avatarUrl || siteUser.avatarSmallUrl, assetsMap);
    const avatarFrameUrl = registerAsset(ownerId, meApi.avatar_frame_url || siteUser.avatarFrameUrl || meApi.avatar_frame_small_url || siteUser.avatarFrameSmallUrl, assetsMap);
    const coverUrl = registerAsset(ownerId, meApi.cover_url || siteUser.coverUrl, assetsMap);
    const wallpaperUrl = registerAsset(ownerId, meApi.wallpaper_url || meApi.wallpaper_mobile_url, assetsMap);

    let profileColor: { from: string; to: string } | null = null;
    const rawColor = meApi.profile_color || cardsData.profile_color;
    if (rawColor && typeof rawColor === 'object' && /^#[0-9a-f]{6}$/i.test(String(rawColor.from || ''))) {
      const from = String(rawColor.from).toLowerCase();
      const to = /^#[0-9a-f]{6}$/i.test(String(rawColor.to || '')) ? String(rawColor.to).toLowerCase() : from;
      profileColor = { from, to };
    }

    const mainTags = normalizeTags(siteUser.mainTags || meApi.main_tags || meApi.tags || cardsData.tags);
    const rawCollectorList = Array.isArray(meApi.collector_tags)
      ? meApi.collector_tags
      : (Array.isArray(cardsData.collector_tags) ? cardsData.collector_tags : []);
    const collectorTags = normalizeTags(rawCollectorList.filter((x: any) => x && (x.label || x.name) && !x.work_name));
    const collectorMedals: CartinhaCollectorMedal[] = [];
    for (const cm of rawCollectorList.slice(0, 14)) {
      if (!cm || typeof cm !== 'object') continue;
      const wName = String(cm.work_name || cm.name || '').trim().slice(0, 100);
      if (!wName || (!cm.work_id && !cm.position)) continue;
      collectorMedals.push({
        workId: String(cm.work_id || cm.id || wName).slice(0, 64),
        workName: wName,
        workSlug: String(cm.work_slug || cm.slug || '').slice(0, 80),
        formatSlug: String(cm.format_slug || '').slice(0, 40),
        position: Math.max(1, Number(cm.position || 1) || 1),
        logoUrl: registerAsset(ownerId, cm.logo_url, assetsMap),
      });
    }

    let profileMusic: CartinhaPublicProfile['profileMusic'] = null;
    const pm = meApi.profile_music;
    if (pm && typeof pm === 'object' && pm.service === 'spotify' && typeof pm.id === 'string' && /^[A-Za-z0-9]{10,40}$/.test(pm.id)) {
      const kind = ['track', 'album', 'playlist'].includes(String(pm.kind)) ? String(pm.kind) : 'track';
      profileMusic = {
        service: 'spotify',
        kind,
        id: pm.id,
        embedUrl: `https://open.spotify.com/embed/${kind}/${pm.id}`,
        openUrl: `https://open.spotify.com/${kind}/${pm.id}`,
      };
    }

    let listening: CartinhaPublicProfile['listening'] = null;
    if (listeningData?.enabled && listeningData.listening && typeof listeningData.listening === 'object') {
      const ls = listeningData.listening;
      const track = String(ls.track || '').trim().slice(0, 120);
      const artist = String(ls.artist || '').trim().slice(0, 120);
      if (track) {
        listening = {
          nowPlaying: Boolean(ls.now_playing),
          track,
          artist,
          album: String(ls.album || '').trim().slice(0, 120),
          imageUrl: typeof ls.image_url === 'string' && ls.image_url.startsWith('https://') ? ls.image_url.slice(0, 400) : '',
          url: typeof ls.url === 'string' && ls.url.startsWith('https://') ? ls.url.slice(0, 400) : '',
        };
      }
    }

    const selectedBorderRaw = cardsData.keychain_border || null;
    const keychainPages: CartinhaKeychainPage[] = [];
    if (Array.isArray(cardsData.keychain_pages) && cardsData.keychain_pages.length > 0) {
      cardsData.keychain_pages.slice(0, 6).forEach((pg: any, idx: number) => {
        const cards = (Array.isArray(pg?.keychain) ? pg.keychain : [])
          .map((c: any, i: number) => normalizeCard(c, ownerId, assetsMap, i))
          .filter((c: CartinhaCardItem | null): c is CartinhaCardItem => Boolean(c))
          .sort((a: CartinhaCardItem, b: CartinhaCardItem) => (a.slot ?? 0) - (b.slot ?? 0))
          .slice(0, 6);
        const border = normalizeBorder(pg?.border || (idx === 0 ? selectedBorderRaw : null), ownerId, assetsMap);
        if (cards.length > 0 || idx === 0) {
          keychainPages.push({ index: idx, border, cards });
        }
      });
    } else {
      const cards = (Array.isArray(cardsData.keychain) ? cardsData.keychain : [])
        .map((c: any, i: number) => normalizeCard(c, ownerId, assetsMap, i))
        .filter((c: CartinhaCardItem | null): c is CartinhaCardItem => Boolean(c))
        .sort((a: CartinhaCardItem, b: CartinhaCardItem) => (a.slot ?? 0) - (b.slot ?? 0))
        .slice(0, 6);
      keychainPages.push({
        index: 0,
        border: normalizeBorder(selectedBorderRaw, ownerId, assetsMap),
        cards,
      });
    }

    // Completed works
    const rawCompleted = Array.isArray(cardsData.completed_works)
      ? cardsData.completed_works
      : (Array.isArray(meApi.completed_works) ? meApi.completed_works : []);
    const completedWorks: CartinhaCompletedWork[] = [];
    for (const cw of rawCompleted.slice(0, 24)) {
      if (!cw || typeof cw !== 'object') continue;
      const name = String(cw.work_name || cw.name || '').trim().slice(0, 100);
      if (!name) continue;
      completedWorks.push({
        id: String(cw.work_id || cw.id || name).slice(0, 64),
        name,
        slug: String(cw.work_slug || cw.slug || '').slice(0, 80),
        formatSlug: String(cw.format_slug || '').slice(0, 40),
        characterCount: Math.max(0, Number(cw.characters ?? cw.character_count ?? cw.total ?? 0) || 0),
        logoUrl: registerAsset(ownerId, cw.logo_url, assetsMap),
      });
    }

    const seenChars = new Set<string>();
    const collectionCards: CartinhaCardItem[] = [];
    const candidateSlots = Array.isArray(cardsData.slots) ? cardsData.slots : [];
    for (const rawSlot of candidateSlots) {
      if (collectionCards.length >= 36) break;
      const card = normalizeCard(rawSlot, ownerId, assetsMap);
      if (!card || seenChars.has(card.characterId)) continue;
      seenChars.add(card.characterId);
      collectionCards.push(card);
    }

    // Custom collections
    const customCollections: CartinhaCustomCollection[] = [];
    const rawColList = Array.isArray(collectionsData?.collections)
      ? collectionsData.collections
      : (Array.isArray(collectionsData) ? collectionsData : []);
    for (const col of rawColList.slice(0, 12)) {
      if (!col || typeof col !== 'object') continue;
      const name = String(col.name || col.title || '').trim().slice(0, 80);
      if (!name) continue;
      const coverCandidate = col.cover_url || col.image_url || (Array.isArray(col.cards) && col.cards[0]?.image_thumb) || '';
      customCollections.push({
        id: String(col.id || name).slice(0, 64),
        name,
        count: Math.max(0, Number(col.count ?? col.cards_count ?? (Array.isArray(col.cards) ? col.cards.length : 0)) || 0),
        coverUrl: registerAsset(ownerId, coverCandidate, assetsMap),
      });
    }

    // Wishlist
    const wishWorks = (Array.isArray(wishlistData?.works) ? wishlistData.works : [])
      .slice(0, 16)
      .map((w: any) => ({
        id: String(w?.id || '').slice(0, 64),
        name: String(w?.name || '').trim().slice(0, 90),
        formatName: String(w?.format?.name || '').trim().slice(0, 40),
      }))
      .filter((w: { name: string }) => Boolean(w.name));
    const wishChars = (Array.isArray(wishlistData?.characters) ? wishlistData.characters : [])
      .slice(0, 18)
      .map((c: any) => normalizeCard(c, ownerId, assetsMap))
      .filter((c: CartinhaCardItem | null): c is CartinhaCardItem => Boolean(c));

    const summary = cardsData.summary && typeof cardsData.summary === 'object' ? cardsData.summary : {};
    const totalCards = Math.max(0, Number(summary.total ?? cardsData.total ?? 0) || 0);
    const totalCharacters = Math.max(0, Number(summary.characters ?? 0) || 0);
    const rarities = normalizeRarities(summary.by_rarity);
    const syncedAt = Date.now();

    const profile: CartinhaPublicProfile = {
      cartinhaUserId,
      playerKey: identity(cartinhaUserId),
      nickname,
      displayName,
      pronouns,
      bio,
      joinedAt,
      plus,
      tradeLikes,
      friendsCount,
      profileUrl: `${SITE_BASE}/jogadores/${encodeURIComponent(nickname)}`,
      avatarUrl,
      avatarFrameUrl,
      coverUrl,
      wallpaperUrl,
      cardBack: String(meApi.card_back || 'standard').slice(0, 32),
      nameEffect: String(meApi.name_effect || siteUser.nameEffect || '').slice(0, 32),
      profileEffect: String(meApi.profile_effect || '').slice(0, 32),
      profileEffectColor: /^#[0-9a-f]{3,8}$/i.test(String(meApi.profile_effect_color || '')) ? String(meApi.profile_effect_color) : '',
      profileColor,
      collectorBadgeColor: /^#[0-9a-f]{3,8}$/i.test(String(meApi.collector_badge_color || cardsData.collector_color || ''))
        ? String(meApi.collector_badge_color || cardsData.collector_color)
        : '',
      mainTags,
      collectorTags,
      collectorMedals,
      profileMusic,
      listening,
      socials: extractSocials({ ...cardsData, ...meApi }),
      stats: {
        totalCards,
        totalCharacters,
        friendsCount,
        tradeLikes,
        completedWorksCount: completedWorks.length,
        rarities,
      },
      completedWorks,
      keychainPages,
      collectionCards,
      customCollections,
      wishlist: {
        used: typeof wishlistData?.used === 'number' ? wishlistData.used : null,
        max: typeof wishlistData?.max === 'number' ? wishlistData.max : null,
        works: wishWorks,
        characters: wishChars,
      },
      syncedAt,
    };

    return { profile, assets: assetsMap, proofText };
  }

  function identity(id: string) {
    return crypto.createHash('sha256').update(id).digest('hex').slice(0,24);
  }

  // Reading the timeline never starts a provider request, even after a restart.
  function saved(nickname: string): Snapshot | undefined {
    service();
    const meta = one<{synced_at:number}>('SELECT synced_at FROM cartinha_cache WHERE nickname=?', nickname);
    if (!meta || Date.now() - meta.synced_at >= 86400_000) return;
    const hit = cache.get(nickname);
    if (hit && hit.profile.syncedAt === meta.synced_at) return hit;
    const row = one<{profile:string;assets:string}>('SELECT profile,assets FROM cartinha_cache WHERE nickname=?', nickname)!;
    const profile = JSON.parse(row.profile);
    profile.syncedAt = meta.synced_at;
    const snapshot = {profile, assets: JSON.parse(row.assets), proofText: ''};
    cache.set(nickname, snapshot);
    return snapshot;
  }

  const downloads = new Map<string, Promise<Buffer | null>>();
  const queue: Array<() => void> = [];
  let active = 0;
  function image(hash: string, url: string) {
    const running = downloads.get(hash);
    if (running) return running;
    if (queue.length >= 80) return Promise.resolve(null);
    const job = (async () => {
      if (active >= 3) await new Promise<void>(resolve => queue.push(resolve));
      else active++;
      try {
        if (retryAfter > Date.now()) return null;
        limit('cartinha:cdn', 180, 60_000);
        return await downloadAndCacheAsset(hash, url);
      } catch { return null; }
      finally {
        const next = queue.shift();
        if (next) next(); else active--;
      }
    })().finally(() => downloads.delete(hash));
    downloads.set(hash, job);
    return job;
  }

  async function preparePreview({profile:p, assets}: Snapshot) {
    const page = p.keychainPages[0], frame = page?.border;
    const urls = [p.avatarUrl, p.avatarFrameUrl, p.coverUrl, frame?.imageUrl, frame?.backgroundUrl, frame?.overlayUrl,
      p.completedWorks[0]?.logoUrl, p.collectorMedals?.[0]?.logoUrl,
      ...(page?.cards || []).slice(0, 6).map(card => card.thumbUrl || card.imageUrl)];
    await Promise.all([...new Set(urls)].map(url => {
      const hash = url?.split('/').pop();
      if (hash && assets[hash] && !fs.existsSync(path.join(CACHE_DIR, hash))) return image(hash, assets[hash]);
    }));
    void pruneCacheIfNeeded();
  }

  function preview(p: CartinhaPublicProfile) {
    return JSON.parse(JSON.stringify(p, (key, value) =>
      key.endsWith('Url') && typeof value === 'string' && value.startsWith('/api/cartinha/asset/') ? value + '?preview=1' : value));
  }

  const failures = new Map<string, {until:number; status:number; message:string}>();
  async function lookup(raw: unknown, fresh = false, proof = false) {
    const nickname = handle(raw);
    const hit = saved(nickname);
    const current = loading.get(nickname);
    if (current) return current;
    const now = Date.now();
    for (const [name, f] of failures) if (f.until <= now) failures.delete(name);
    const previous = failures.get(nickname);
    if (previous) return fail(previous.status, previous.message);
    if (!proof && hit && now - hit.profile.syncedAt < (fresh ? 60_000 : AUTO_SYNC_TTL_MS)) return hit;
    if (loading.size >= 3) return fail(429, 'Aguarde um momento para atualizar o Cartinha.');
    limit('cartinha:global', 18, 60_000);
    if (proof) limit('cartinha-proof:' + nickname, 4, 60_000);
    const task = readPlayer(nickname).then(async snapshot => {
      service();
      await preparePreview(snapshot);
      service();
      const p = snapshot.profile;
      run('INSERT OR REPLACE INTO cartinha_cache(nickname,player_id,synced_at,profile,assets) VALUES (?,?,?,?,?)',
        nickname, p.cartinhaUserId, p.syncedAt, JSON.stringify(p), JSON.stringify(snapshot.assets));
      run('DELETE FROM cartinha_cache WHERE synced_at<? OR nickname IN (SELECT nickname FROM cartinha_cache ORDER BY synced_at DESC LIMIT -1 OFFSET 250)', Date.now()-86400_000);
      if (cache.size >= 250) cache.delete(cache.keys().next().value!);
      cache.set(nickname, {...snapshot, proofText: ''});
      return snapshot;
    }).catch(error => {
      if (error.status === 403 || error.status === 404) {
        cache.delete(nickname);
        run('DELETE FROM cartinha_cache WHERE nickname=?', nickname);
      }
      if (error.status && retryAfter <= Date.now()) failures.set(nickname, {until: Date.now()+30_000, status:error.status, message:error.message});
      throw error;
    }).finally(() => loading.delete(nickname));
    loading.set(nickname, task);
    return task;
  }

  async function linked(link: Link, fresh = false, passive = false) {
    const album = passive ? saved(link.nickname) : await lookup(link.nickname, fresh);
    if (!album) return fail(404, 'Atualize o Cartinha para ver este perfil.');
    const { profile } = album;
    if (profile.cartinhaUserId !== link.player_id) fail(409, 'O @ mudou de dono. Atualize seu @ do Cartinha.');
    return profile;
  }

  async function connection(userId: string, fresh = false) {
    const link = links(userId);
    let profile: CartinhaPublicProfile | null = null;
    let syncError = '';
    if (link) {
      try { profile = await linked(link, fresh, !fresh); }
      catch (err: any) { syncError = err.status ? err.message : unavailable; }
    }
    return { connected: !!link, nickname: link?.nickname, showOnProfile: link?.show_on_profile !== 0,
      connectedAt: link?.connected_at ?? null, syncedAt: profile?.syncedAt ?? null, syncError, profile };
  }

  api.get('/connections/cartinha', route(async (_req, res) => {
    res.json(await connection(me(res).user.id));
  }));

  api.post('/connections/cartinha/challenge', route(async (req, res) => {
    const userId = me(res).user.id;
    limit('cartinha-link:' + userId, 8, 60_000);
    const nickname = handle(req.body?.nickname);
    const { profile } = await lookup(nickname);
    const code = 'RC-' + crypto.randomBytes(6).toString('hex').toUpperCase();
    const expiresAt = Date.now() + 10 * 60_000;
    for (const [key, p] of pending) if (p.expiresAt <= Date.now()) pending.delete(key);
    pending.set(userId, { nickname, code, expiresAt, playerId: profile.cartinhaUserId });
    res.json({ nickname, code, expiresAt, profile });
  }));

  api.post('/connections/cartinha/verify', route(async (req, res) => {
    const userId = me(res).user.id;
    limit('cartinha-verify:' + userId, 12, 60_000);
    const challenge = pending.get(userId);
    if (!challenge || challenge.nickname !== handle(req.body?.nickname) || challenge.expiresAt <= Date.now()) {
      return fail(400, 'Gere um novo código para este @.');
    }
    const { profile, proofText } = await lookup(challenge.nickname, true, true);
    if (pending.get(userId) !== challenge || challenge.expiresAt <= Date.now() ||
        profile.cartinhaUserId !== challenge.playerId || !proofText.includes(challenge.code)) {
      return fail(409, 'Código não encontrado. Salve a bio no Cartinha e tente novamente.');
    }
    if (one('SELECT 1 FROM cartinha_links WHERE player_id=? AND user_id<>?', challenge.playerId, userId)) {
      return fail(409, 'Esta conta já está vinculada a outro perfil.');
    }
    run(`INSERT INTO cartinha_links(user_id,player_id,nickname,connected_at) VALUES (?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET player_id=excluded.player_id,nickname=excluded.nickname,connected_at=excluded.connected_at`,
      userId, challenge.playerId, challenge.nickname, Date.now());
    pending.delete(userId);
    notifyProfileChanged(userId);
    res.json(await connection(userId));
  }));

  api.post('/connections/cartinha/sync', route(async (_req, res) => {
    const userId = me(res).user.id;
    limit('cartinha-sync:' + userId, 6, 60_000);
    res.json(await connection(userId, true));
  }));

  api.patch('/connections/cartinha', route(async (req, res) => {
    const userId = me(res).user.id;
    if (!links(userId)) fail(404, 'Nenhum @ conectado.');
    if (typeof req.body?.show_on_profile !== 'boolean') fail(400, 'Informe show_on_profile.');
    run('UPDATE cartinha_links SET show_on_profile=? WHERE user_id=?', req.body.show_on_profile ? 1 : 0, userId);
    notifyProfileChanged(userId);
    res.json(await connection(userId));
  }));

  api.delete('/connections/cartinha', route((_req, res) => {
    const userId = me(res).user.id;
    pending.delete(userId);
    run('DELETE FROM cartinha_links WHERE user_id=?', userId);
    notifyProfileChanged(userId);
    res.json({ ok: true });
  }));

  function checkId(profile: CartinhaPublicProfile, id: unknown) {
    if (identity(profile.cartinhaUserId) !== id) fail(404, missing);
  }

  api.get('/cartinha/player/:nickname/:id', route(async (req, res) => {
    me(res);
    const album = saved(handle(req.params.nickname));
    if (!album) return fail(404, 'Atualize para ver esta vitrine.');
    checkId(album.profile, req.params.id);
    res.json({ profile: preview(album.profile) });
  }));

  api.post('/cartinha/player/:nickname/:id', route(async (req, res) => {
    limit('cartinha-refresh:' + me(res).user.id, 12, 60_000);
    if (!/^[0-9a-f]{24}$/.test(String(req.params.id))) return fail(404, missing);
    const {profile} = await lookup(req.params.nickname, req.body?.force === true);
    checkId(profile, req.params.id);
    res.json({profile});
  }));

  api.get('/cartinha/asset/:nickname/:id/:assetHash', route(async (req, res) => {
    const viewer = me(res).user.id;
    limit('cartinha-images:' + viewer, 900, 60_000);
    const hash = String(req.params.assetHash);
    const nickname = handle(req.params.nickname);
    if (!/^[0-9a-f]{24}\.(webp|png|jpg|jpeg|gif|svg)$/.test(hash)) return fail(400, 'Imagem inválida.');
    // Only an already requested public album can authorize a CDN fetch.
    const snap = saved(nickname);
    if (!snap) return fail(404, 'Imagem não encontrada.');
    checkId(snap.profile, req.params.id);
    const url = snap.assets[hash];
    if (!url) return fail(404, 'Imagem não encontrada.');
    const ext = path.extname(hash);
    const cached = path.join(CACHE_DIR, hash);
    const sendHeaders = () => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
      res.setHeader('Cache-Control','private, no-cache');
      res.type(MIME_BY_EXT[ext]);
    };
    if (fs.existsSync(cached)) {
      sendHeaders();
      res.sendFile(cached, { dotfiles:'allow', cacheControl:false }, err => {
        if (err && !res.headersSent) res.status(404).end();
      });
      return;
    }
    if (req.query.preview === '1') return fail(404, 'Atualize a vitrine.');
    let buf = await image(hash, url);
    if (!buf) {
      limit('cartinha-retry:' + viewer, 10, 60_000);
      const renewed = await lookup(nickname, true);
      checkId(renewed.profile, req.params.id);
      if (renewed.assets[hash] && renewed.assets[hash] !== url) buf = await image(hash, renewed.assets[hash]);
    }
    if (!buf || !saved(nickname)?.assets[hash]) return fail(502, 'Imagem indisponível.');
    void pruneCacheIfNeeded();
    sendHeaders();
    res.end(buf);
  }));

  return {
    async getPublicProfile(userId: string, open = false) {
      const link = links(userId);
      if (!link?.show_on_profile) return {};
      try {
        const profile = await linked(link, false, !open);
        const latest = links(userId);
        return latest?.show_on_profile && latest.player_id === link.player_id ? { cartinha: open ? profile : preview(profile) } : {};
      } catch (err: any) {
        return err.status === 503 ? { cartinhaError: readerError } : {};
      }
    },
    async command(userId: string, arg: string) {
      limit('cartinha-command:' + userId, 15, 60_000);
      const link = links(userId);
      if (!arg && !link?.show_on_profile) return fail(400, 'Use /cartinha @apelido do Cartinha.');
      const profile = arg ? (await lookup(arg)).profile : await linked(link!);
      return { nickname: profile.nickname, playerKey: identity(profile.cartinhaUserId) };
    },
    getLinkedNickname(userId: string): string | null {
      const link = links(userId);
      return link?.nickname || null;
    },
    async lookupPublic(rawNickname: string, fresh = false): Promise<{ profile: CartinhaPublicProfile; assets: Record<string, string> }> {
      const snap = await lookup(rawNickname, fresh);
      return { profile: snap.profile, assets: snap.assets };
    },
    async getAssetBuffer(nickname: string, playerKey: string, assetHash: string): Promise<Buffer | null> {
      if (!/^[0-9a-f]{24}\.(webp|png|jpg|jpeg|gif|svg)$/.test(assetHash)) return null;
      const cleanNick = handle(nickname);
      const snap = saved(cleanNick);
      if (!snap || identity(snap.profile.cartinhaUserId) !== playerKey) return null;
      const url = snap.assets[assetHash];
      if (!url) return null;
      const cached = path.join(CACHE_DIR, assetHash);
      if (fs.existsSync(cached)) {
        try { return fs.readFileSync(cached); } catch { return null; }
      }
      const buf = await image(assetHash, url);
      if (buf) void pruneCacheIfNeeded();
      return buf;
    },
  };
}
