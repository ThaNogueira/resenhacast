export type YouTubeSearchItem = {
  videoId: string;
  title: string;
  author: string;
  duration: string;
  views: string;
  thumbnail: string;
};

const CACHE_TTL_MS = 5 * 60_000;
const MAX_CACHE = 80;
const searchCache = new Map<string, { at: number; items: YouTubeSearchItem[] }>();

export function parseYouTubeVideoId(raw: string): string | null {
  const input = raw.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(input)) return input;
  try {
    const u = new URL(input);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const seg = u.pathname.split('/').filter(Boolean)[0] || '';
      return /^[A-Za-z0-9_-]{11}$/.test(seg) ? seg : null;
    }
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const v = u.searchParams.get('v') || '';
      if (/^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      const kind = parts[0];
      if ((kind === 'shorts' || kind === 'embed' || kind === 'live') && /^[A-Za-z0-9_-]{11}$/.test(parts[1] || '')) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function walkVideos(node: unknown, out: YouTubeSearchItem[], seen: Set<string>): void {
  if (!node || typeof node !== 'object' || out.length >= 20) return;
  if (Array.isArray(node)) {
    for (const item of node) walkVideos(item, out, seen);
    return;
  }
  const obj = node as Record<string, any>;
  const v = obj.videoRenderer;
  if (v && typeof v.videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(v.videoId) && !seen.has(v.videoId)) {
    seen.add(v.videoId);
    const title = Array.isArray(v.title?.runs)
      ? v.title.runs.map((r: any) => r?.text || '').join('').trim()
      : String(v.title?.simpleText || '').trim();
    const author = String(v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || 'YouTube').trim();
    const duration = String(v.lengthText?.simpleText || '').trim() || (v.badges?.some((b: any) => b?.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_LIVE_NOW') ? 'AO VIVO' : '');
    const views = String(v.shortViewCountText?.simpleText || v.viewCountText?.simpleText || '').trim();
    const thumbs = Array.isArray(v.thumbnail?.thumbnails) ? v.thumbnail.thumbnails : [];
    const rawThumb = String(thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`);
    const thumbnail = rawThumb.startsWith('https://') ? rawThumb : `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;
    if (title) {
      out.push({ videoId: v.videoId, title: title.slice(0, 180), author: author.slice(0, 80), duration, views, thumbnail });
    }
    return;
  }
  for (const val of Object.values(obj)) walkVideos(val, out, seen);
}

export async function searchYouTubeVideos(rawQuery: string): Promise<YouTubeSearchItem[]> {
  const query = rawQuery.trim().slice(0, 160);
  if (!query) return [];

  const directId = parseYouTubeVideoId(query);
  if (directId) {
    try {
      const oembed = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${directId}`)}&format=json`,
        { signal: AbortSignal.timeout(4500) },
      );
      if (oembed.ok) {
        const data = (await oembed.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
        return [
          {
            videoId: directId,
            title: String(data.title || `YouTube · ${directId}`).trim().slice(0, 180),
            author: String(data.author_name || 'YouTube').trim().slice(0, 80),
            duration: '',
            views: '',
            thumbnail:
              typeof data.thumbnail_url === 'string' && data.thumbnail_url.startsWith('https://')
                ? data.thumbnail_url
                : `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
          },
        ];
      }
    } catch {
      /* fallback below */
    }
    return [
      {
        videoId: directId,
        title: `Vídeo do YouTube (${directId})`,
        author: 'YouTube',
        duration: '',
        views: '',
        thumbnail: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
      },
    ];
  }

  const key = query.toLowerCase();
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.items;

  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=pt&gl=BR`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!res.ok) return cached?.items || [];
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
    if (!match) return cached?.items || [];
    const data = JSON.parse(match[1]);
    const out: YouTubeSearchItem[] = [];
    walkVideos(data, out, new Set());
    if (searchCache.size >= MAX_CACHE) {
      const oldest = searchCache.keys().next().value;
      if (oldest) searchCache.delete(oldest);
    }
    searchCache.set(key, { at: Date.now(), items: out });
    return out;
  } catch {
    return cached?.items || [];
  }
}
