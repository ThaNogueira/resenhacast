import { all } from './database.js';

export type GifSource = 'resenha' | 'tenor' | 'giphy' | 'klipy';

export interface GifResult {
  key: string;
  title: string;
  url: string;
  preview_url: string;
  source: GifSource;
  width?: number;
  height?: number;
}

const ALLOWED_GIF_HOSTS = new Set([
  'media.tenor.com',
  'c.tenor.com',
  'media.giphy.com',
  'media0.giphy.com',
  'media1.giphy.com',
  'media2.giphy.com',
  'media3.giphy.com',
  'media4.giphy.com',
  'i.giphy.com',
  'static.klipy.com',
]);

export function isAllowedGifUrl(value: string): boolean {
  if (!value || value.length > 1000) return false;
  if (/^\/api\/gifs\/file\/[a-f0-9-]{36}$/.test(value)) return true;
  if (/^\/api\/user-media\/[a-f0-9-]{36}$/.test(value)) return true;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_GIF_HOSTS.has(host) || host.endsWith('.giphy.com') || host.endsWith('.tenor.com') || host.endsWith('.klipy.com');
  } catch {
    return false;
  }
}

const cache = new Map<string, { items: GifResult[]; until: number }>();
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36';

function cached(key: string): GifResult[] | null {
  const entry = cache.get(key);
  if (entry && entry.until > Date.now()) return entry.items;
  return null;
}

function storeCache(key: string, items: GifResult[]) {
  cache.set(key, { items, until: Date.now() + 5 * 60_000 });
  if (cache.size > 250) {
    const now = Date.now();
    for (const [k, v] of cache) if (v.until <= now) cache.delete(k);
  }
}

export function searchLocalGifs(query: string, limit = 24): GifResult[] {
  const q = query.trim().toLowerCase();
  const rows = q
    ? all<{ id: string; title: string; url: string; preview_url: string; width: number; height: number }>(
        'SELECT id, title, url, preview_url, width, height FROM gif_items WHERE lower(title) LIKE ? OR lower(tags) LIKE ? ORDER BY created_at DESC LIMIT ?',
        `%${q}%`, `%${q}%`, limit,
      )
    : all<{ id: string; title: string; url: string; preview_url: string; width: number; height: number }>(
        'SELECT id, title, url, preview_url, width, height FROM gif_items ORDER BY created_at DESC LIMIT ?',
        limit,
      );
  return rows.map((r) => ({
    key: `resenha:${r.id}`,
    title: r.title || 'GIF da comunidade',
    url: r.url,
    preview_url: r.preview_url || r.url,
    source: 'resenha' as const,
    width: r.width || 0,
    height: r.height || 0,
  }));
}

async function fetchGiphy(query: string, limit = 16): Promise<GifResult[]> {
  const ck = `giphy:${query.toLowerCase()}`;
  const hit = cached(ck);
  if (hit) return hit;
  const urls = query
    ? [
        `https://giphy.com/api/v1/proxy-gif/search/?q=${encodeURIComponent(query)}&limit=${limit}&rating=pg-13`,
        `https://api.giphy.com/v1/gifs/search?api_key=GlVGYHkr3WSBnllca54iNt0yFbjz7L65&q=${encodeURIComponent(query)}&limit=${limit}&rating=pg-13`,
      ]
    : [
        `https://api.giphy.com/v1/gifs/trending?api_key=GlVGYHkr3WSBnllca54iNt0yFbjz7L65&limit=${limit}&rating=pg-13`,
        `https://giphy.com/api/v1/proxy-gif/search/?q=trending&limit=${limit}&rating=pg-13`,
      ];
  for (const endpoint of urls) {
    try {
      const res = await fetch(endpoint, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(5_000) });
      if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) continue;
      const json = (await res.json()) as { data?: Record<string, any>[] };
      const items: GifResult[] = [];
      for (const row of json.data || []) {
        const imgs = row.images || {};
        const full = String(imgs.downsized?.url || imgs.original?.url || imgs.fixed_width?.url || '');
        const preview = String(imgs.fixed_width?.url || imgs.fixed_width_small?.url || full);
        if (!isAllowedGifUrl(full) || !isAllowedGifUrl(preview)) continue;
        items.push({
          key: `giphy:${String(row.id || full)}`,
          title: String(row.title || query || 'GIPHY GIF').slice(0, 80),
          url: full,
          preview_url: preview,
          source: 'giphy',
          width: Number(imgs.fixed_width?.width || 0),
          height: Number(imgs.fixed_width?.height || 0),
        });
      }
      if (items.length) {
        storeCache(ck, items);
        return items;
      }
    } catch { /* try fallback */ }
  }
  return [];
}

async function fetchTenor(query: string, limit = 16): Promise<GifResult[]> {
  const ck = `tenor:${query.toLowerCase()}`;
  const hit = cached(ck);
  if (hit) return hit;
  const slug = query.trim().toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');
  const url = slug ? `https://tenor.com/search/${encodeURIComponent(slug)}-gifs` : 'https://tenor.com/';
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(5_500) });
    if (!res.ok) return [];
    const html = await res.text();
    const matches = [...new Set(html.match(/https:\/\/media\.tenor\.com\/[A-Za-z0-9_-]+\/[^"'\s<>\\]+\.gif/g) || [])];
    const items: GifResult[] = [];
    const seenBase = new Set<string>();
    for (const raw of matches) {
      if (!isAllowedGifUrl(raw)) continue;
      const base = raw.split('/').pop() || raw;
      if (seenBase.has(base)) continue;
      seenBase.add(base);
      const title = decodeURIComponent(base.replace(/\.gif$/i, '').replace(/[-_]+/g, ' ')).slice(0, 80) || 'Tenor GIF';
      items.push({
        key: `tenor:${raw}`,
        title,
        url: raw,
        preview_url: raw,
        source: 'tenor',
      });
      if (items.length >= limit) break;
    }
    if (items.length) storeCache(ck, items);
    return items;
  } catch {
    return [];
  }
}

async function fetchKlipy(query: string, limit = 16): Promise<GifResult[]> {
  const ck = `klipy:${query.toLowerCase()}`;
  const hit = cached(ck);
  if (hit) return hit;
  const url = query.trim() ? `https://klipy.com/search/${encodeURIComponent(query.trim())}` : 'https://klipy.com/';
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(5_500) });
    if (!res.ok) return [];
    const html = await res.text();
    const matches = [...new Set(html.match(/https:\/\/static\.klipy\.com\/ii\/[^"'\s<>\\]+\.(?:gif|webp)/g) || [])];
    const items: GifResult[] = [];
    for (const raw of matches) {
      if (!isAllowedGifUrl(raw)) continue;
      items.push({
        key: `klipy:${raw}`,
        title: query.trim() ? `${query.trim()} · Klipy` : 'Klipy GIF',
        url: raw,
        preview_url: raw,
        source: 'klipy',
      });
      if (items.length >= limit) break;
    }
    if (items.length) storeCache(ck, items);
    return items;
  } catch {
    return [];
  }
}

export async function searchAllGifSources(
  query: string,
  source: 'all' | GifSource = 'all',
  limit = 36,
): Promise<GifResult[]> {
  const q = query.trim();
  if (source === 'resenha') return searchLocalGifs(q, limit);
  if (source === 'giphy') return fetchGiphy(q, limit);
  if (source === 'tenor') return fetchTenor(q, limit);
  if (source === 'klipy') return fetchKlipy(q, limit);

  const local = searchLocalGifs(q, 12);
  const [g, t, k] = await Promise.allSettled([
    fetchGiphy(q, 14),
    fetchTenor(q, 14),
    fetchKlipy(q, 14),
  ]);
  const gItems = g.status === 'fulfilled' ? g.value : [];
  const tItems = t.status === 'fulfilled' ? t.value : [];
  const kItems = k.status === 'fulfilled' ? k.value : [];

  // Interleave sources so results feel rich and diverse
  const out: GifResult[] = [...local];
  const maxLen = Math.max(gItems.length, tItems.length, kItems.length);
  for (let i = 0; i < maxLen && out.length < limit; i++) {
    if (tItems[i]) out.push(tItems[i]);
    if (gItems[i] && out.length < limit) out.push(gItems[i]);
    if (kItems[i] && out.length < limit) out.push(kItems[i]);
  }
  return out;
}
