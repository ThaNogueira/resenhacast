export type RadioSource = 'curated' | 'somafm' | 'onlineradios' | 'radiobrowser';

export type RadioStation = {
  id: string;
  name: string;
  url: string;
  favicon: string;
  tags: string;
  country: string;
  countryCode: string;
  bitrate: number;
  codec: string;
  category: string;
  source: RadioSource;
  listeners?: number;
};

export type RadioCategoryId =
  | 'destaques'
  | 'brasil'
  | 'mundo'
  | 'lofi'
  | 'sertanejo'
  | 'pagode'
  | 'mpb_funk'
  | 'pop'
  | 'rock'
  | 'eletronica'
  | 'hiphop'
  | 'anime_games'
  | 'jazz_blues'
  | 'flashback'
  | 'classica'
  | 'noticias';

const UA = 'ResenhaCast/1.0 (+https://app.resenhacast.online)';
const RB_MIRRORS = [
  'https://de1.api.radio-browser.info',
  'https://fi1.api.radio-browser.info',
  'https://nl1.api.radio-browser.info',
  'https://at1.api.radio-browser.info',
];

const CACHE_TTL_MS = 10 * 60_000;
const SOMA_TTL_MS = 30 * 60_000;
const MAX_CACHE_ENTRIES = 120;

const queryCache = new Map<string, { at: number; stations: RadioStation[]; sourcesUsed: RadioSource[] }>();
let somaCache: { at: number; stations: RadioStation[] } | null = null;
let rbMirrorCursor = 0;

function validHttpsUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500 || !trimmed.startsWith('https://')) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function isPlayableDirectAudioUrl(raw: unknown): string {
  const url = validHttpsUrl(raw);
  if (!url) return '';
  const clean = url.split('?')[0].toLowerCase();
  if (
    clean.endsWith('.m3u8') ||
    clean.endsWith('.m3u') ||
    clean.endsWith('.pls') ||
    clean.endsWith('.asx') ||
    clean.endsWith('.xspf') ||
    clean.endsWith('.ram')
  ) {
    return '';
  }
  return url;
}

const CURATED_STATIONS: RadioStation[] = [
  { id: 'c-hunter-hitsbr', name: 'Hunter.FM — Hits Brasil', url: 'https://live.hunter.fm/hitsbrasil_high', favicon: '', tags: 'brasil, hits, pop, 24h', country: 'Brasil', countryCode: 'BR', bitrate: 192, codec: 'MP3', category: 'brasil', source: 'curated' },
  { id: 'c-hunter-sertanejo', name: 'Hunter.FM — Sertanejo', url: 'https://live.hunter.fm/sertanejo_high', favicon: '', tags: 'sertanejo, brasil, 24h', country: 'Brasil', countryCode: 'BR', bitrate: 192, codec: 'MP3', category: 'sertanejo', source: 'curated' },
  { id: 'c-hunter-moda', name: 'Hunter.FM — Moda Sertaneja', url: 'https://live.hunter.fm/modasertaneja_high', favicon: '', tags: 'modao, sertanejo raiz, brasil', country: 'Brasil', countryCode: 'BR', bitrate: 192, codec: 'MP3', category: 'sertanejo', source: 'curated' },
  { id: 'c-hunter-pisadinha', name: 'Hunter.FM — Pisadinha & Forró', url: 'https://live.hunter.fm/pisadinha_high', favicon: '', tags: 'pisadinha, forro, piseiro, brasil', country: 'Brasil', countryCode: 'BR', bitrate: 192, codec: 'MP3', category: 'sertanejo', source: 'curated' },
  { id: 'c-hunter-pagode', name: 'Hunter.FM — Pagode', url: 'https://live.hunter.fm/pagode_high', favicon: '', tags: 'pagode, samba, brasil, 24h', country: 'Brasil', countryCode: 'BR', bitrate: 192, codec: 'MP3', category: 'pagode', source: 'curated' },
  { id: 'c-hunter-tropical', name: 'Hunter.FM — Tropical & Axé', url: 'https://live.hunter.fm/tropical_high', favicon: '', tags: 'tropical, axe, pagode, brasil', country: 'Brasil', countryCode: 'BR', bitrate: 192, codec: 'MP3', category: 'pagode', source: 'curated' },
  { id: 'c-hunter-mpb', name: 'Hunter.FM — MPB', url: 'https://live.hunter.fm/mpb_high', favicon: '', tags: 'mpb, bossa nova, brasil, 24h', country: 'Brasil', countryCode: 'BR', bitrate: 192, codec: 'MP3', category: 'mpb_funk', source: 'curated' },
  { id: 'c-hunter-pop', name: 'Hunter.FM — Pop', url: 'https://live.hunter.fm/pop_high', favicon: '', tags: 'pop, hits, top40, 24h', country: 'Brasil', countryCode: 'BR', bitrate: 192, codec: 'MP3', category: 'pop', source: 'curated' },
  { id: 'c-hunter-rock', name: 'Hunter.FM — Rock', url: 'https://live.hunter.fm/rock_high', favicon: '', tags: 'rock, classic rock, hard rock', country: 'Brasil', countryCode: 'BR', bitrate: 192, codec: 'MP3', category: 'rock', source: 'curated' },
  { id: 'c-hunter-lofi', name: 'Hunter.FM — Lo-Fi', url: 'https://live.hunter.fm/lofi_high', favicon: '', tags: 'lofi, chill, study, beats', country: 'Brasil', countryCode: 'BR', bitrate: 192, codec: 'MP3', category: 'lofi', source: 'curated' },
  { id: 'c-hunter-80s', name: 'Hunter.FM — Anos 80', url: 'https://live.hunter.fm/80s_high', favicon: '', tags: '80s, flashback, retro, nostalgia', country: 'Brasil', countryCode: 'BR', bitrate: 192, codec: 'MP3', category: 'flashback', source: 'curated' },
  { id: 'c-hunter-gospel', name: 'Hunter.FM — Gospel', url: 'https://live.hunter.fm/gospel_high', favicon: '', tags: 'gospel, louvor, brasil', country: 'Brasil', countryCode: 'BR', bitrate: 192, codec: 'MP3', category: 'brasil', source: 'curated' },
  { id: 'c-antena1', name: 'Antena 1 FM', url: 'https://antenaone.crossradio.com.br/stream/1;', favicon: '', tags: 'pop, flashback, internacional, br', country: 'Brasil', countryCode: 'BR', bitrate: 128, codec: 'AAC+', category: 'flashback', source: 'curated' },
  { id: 'c-89fm', name: '89 FM — A Rádio Rock', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/RADIO_89FMAAC.aac', favicon: '', tags: 'rock, alternativo, brasil, sp', country: 'Brasil', countryCode: 'BR', bitrate: 128, codec: 'AAC+', category: 'rock', source: 'curated' },
  { id: 'c-saudade', name: 'Saudade FM', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/SAUDADE_FMAAC.aac', favicon: '', tags: 'flashback, mpb, classicos, br', country: 'Brasil', countryCode: 'BR', bitrate: 128, codec: 'AAC+', category: 'flashback', source: 'curated' },
  { id: 'c-rp-main', name: 'Radio Paradise — Main Mix', url: 'https://stream.radioparadise.com/aac-320', favicon: '', tags: 'eclectic, indie, rock, 320k', country: 'Estados Unidos', countryCode: 'US', bitrate: 320, codec: 'AAC', category: 'mundo', source: 'curated' },
  { id: 'c-rp-mellow', name: 'Radio Paradise — Mellow Mix', url: 'https://stream.radioparadise.com/mellow-320', favicon: '', tags: 'chill, acoustic, mellow, 320k', country: 'Estados Unidos', countryCode: 'US', bitrate: 320, codec: 'AAC', category: 'lofi', source: 'curated' },
  { id: 'c-rp-rock', name: 'Radio Paradise — Rock Mix', url: 'https://stream.radioparadise.com/rock-320', favicon: '', tags: 'rock, alt rock, 320k', country: 'Estados Unidos', countryCode: 'US', bitrate: 320, codec: 'AAC', category: 'rock', source: 'curated' },
  { id: 'c-rp-global', name: 'Radio Paradise — Global Mix', url: 'https://stream.radioparadise.com/global-320', favicon: '', tags: 'world, global, grooves, 320k', country: 'Estados Unidos', countryCode: 'US', bitrate: 320, codec: 'AAC', category: 'mundo', source: 'curated' },
  { id: 'c-nightride', name: 'Nightride FM — Synthwave', url: 'https://stream.nightride.fm/nightride.mp3', favicon: '', tags: 'synthwave, retrowave, outrun, 24h', country: 'Internacional', countryCode: 'INTL', bitrate: 192, codec: 'MP3', category: 'eletronica', source: 'curated' },
  { id: 'c-chillsynth', name: 'Nightride — Chillsynth', url: 'https://stream.nightride.fm/chillsynth.mp3', favicon: '', tags: 'chillsynth, lofi, ambient, 24h', country: 'Internacional', countryCode: 'INTL', bitrate: 192, codec: 'MP3', category: 'lofi', source: 'curated' },
  { id: 'c-chillhop-flux', name: 'FluxFM — Chillhop Beats', url: 'https://streams.fluxfm.de/Chillhop/mp3-128/streams.fluxfm.de/', favicon: '', tags: 'lofi, chillhop, hiphop beats', country: 'Alemanha', countryCode: 'DE', bitrate: 128, codec: 'MP3', category: 'lofi', source: 'curated' },
  { id: 'c-nts-1', name: 'NTS Radio — Channel 1', url: 'https://stream-relay-geo.ntslive.net/stream?client=NTSWebApp', favicon: '', tags: 'underground, eclectic, global, uk', country: 'Reino Unido', countryCode: 'GB', bitrate: 128, codec: 'MP3', category: 'mundo', source: 'curated' },
  { id: 'c-nts-2', name: 'NTS Radio — Channel 2', url: 'https://stream-relay-geo.ntslive.net/stream2?client=NTSWebApp', favicon: '', tags: 'electronic, club, leftfield, uk', country: 'Reino Unido', countryCode: 'GB', bitrate: 128, codec: 'MP3', category: 'eletronica', source: 'curated' },
  { id: 'c-fip-main', name: 'Radio France — FIP', url: 'https://icecast.radiofrance.fr/fip-midfi.mp3', favicon: '', tags: 'eclectic, jazz, world, franca', country: 'França', countryCode: 'FR', bitrate: 128, codec: 'MP3', category: 'mundo', source: 'curated' },
  { id: 'c-fip-jazz', name: 'Radio France — FIP Jazz', url: 'https://icecast.radiofrance.fr/fipjazz-midfi.mp3', favicon: '', tags: 'jazz, blues, instrumental, 24h', country: 'França', countryCode: 'FR', bitrate: 128, codec: 'MP3', category: 'jazz_blues', source: 'curated' },
  { id: 'c-fip-electro', name: 'Radio France — FIP Electro', url: 'https://icecast.radiofrance.fr/fipelectro-midfi.mp3', favicon: '', tags: 'electronic, house, french touch', country: 'França', countryCode: 'FR', bitrate: 128, codec: 'MP3', category: 'eletronica', source: 'curated' },
  { id: 'c-fip-groove', name: 'Radio France — FIP Groove', url: 'https://icecast.radiofrance.fr/fipgroove-midfi.mp3', favicon: '', tags: 'soul, funk, hiphop, rnb', country: 'França', countryCode: 'FR', bitrate: 128, codec: 'MP3', category: 'hiphop', source: 'curated' },
  { id: 'c-fip-rock', name: 'Radio France — FIP Rock', url: 'https://icecast.radiofrance.fr/fiprock-midfi.mp3', favicon: '', tags: 'rock, indie, punk, classic', country: 'França', countryCode: 'FR', bitrate: 128, codec: 'MP3', category: 'rock', source: 'curated' },
];

type RbFilter = {
  tags: string[];
  onlineradiosGenres: string[];
  preferBrazil?: boolean;
};

const CATEGORY_CONFIG: Record<RadioCategoryId, RbFilter> = {
  destaques: { tags: [], onlineradiosGenres: [] },
  brasil: { tags: ['brasil', 'brazil', 'hits', 'sertanejo', 'mpb'], onlineradiosGenres: [], preferBrazil: true },
  mundo: { tags: ['hits', 'top40', 'eclectic'], onlineradiosGenres: ['pop', 'rock', 'dance-electro'] },
  lofi: { tags: ['lofi', 'lo-fi', 'chillout', 'ambient'], onlineradiosGenres: ['chillout'] },
  sertanejo: { tags: ['sertanejo', 'forro', 'modao'], onlineradiosGenres: ['country'], preferBrazil: true },
  pagode: { tags: ['pagode', 'samba', 'axe'], onlineradiosGenres: ['latino'], preferBrazil: true },
  mpb_funk: { tags: ['mpb', 'bossa nova', 'funk'], onlineradiosGenres: ['latino'], preferBrazil: true },
  pop: { tags: ['pop', 'top 40'], onlineradiosGenres: ['pop'] },
  rock: { tags: ['rock', 'metal', 'indie'], onlineradiosGenres: ['rock', 'metal'] },
  eletronica: { tags: ['electronic', 'house', 'techno', 'synthwave'], onlineradiosGenres: ['dance-electro'] },
  hiphop: { tags: ['hiphop', 'hip-hop', 'rap', 'rnb'], onlineradiosGenres: ['rnb-hiphop'] },
  anime_games: { tags: ['anime', 'jpop', 'video game', 'chiptune'], onlineradiosGenres: [] },
  jazz_blues: { tags: ['jazz', 'blues', 'soul'], onlineradiosGenres: ['jazz-blues'] },
  flashback: { tags: ['80s', '90s', 'oldies', 'flashback'], onlineradiosGenres: ['80s-90s', 'oldies'] },
  classica: { tags: ['classical', 'piano', 'symphony'], onlineradiosGenres: ['classical'] },
  noticias: { tags: ['news', 'sports', 'noticias', 'futebol'], onlineradiosGenres: ['news'] },
};

export function normalizeCategory(raw: unknown): RadioCategoryId {
  const key = String(raw || '').trim().toLowerCase() as RadioCategoryId;
  return key in CATEGORY_CONFIG ? key : 'destaques';
}

function mapSomaCategory(genreRaw: string, titleRaw: string): RadioCategoryId {
  const g = `${genreRaw} ${titleRaw}`.toLowerCase();
  if (/ambient|chill|drone|lush|groove salad|sleep|space|deep/.test(g)) return 'lofi';
  if (/metal|rock|indie|bagel|punk|folk/.test(g)) return 'rock';
  if (/jazz|blues|swing|lounge/.test(g)) return 'jazz_blues';
  if (/80s|retro|vaporwave/.test(g)) return 'flashback';
  if (/hip|trip|soul|funk/.test(g)) return 'hiphop';
  if (/electronic|house|idm|electro|synth|defcon|techno|dub/.test(g)) return 'eletronica';
  return 'mundo';
}

async function fetchSomaFm(): Promise<RadioStation[]> {
  if (somaCache && Date.now() - somaCache.at < SOMA_TTL_MS) return somaCache.stations;
  try {
    const res = await fetch('https://api.somafm.com/channels.json', {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return somaCache?.stations || [];
    const data = (await res.json()) as { channels?: Array<Record<string, any>> };
    const list: RadioStation[] = [];
    for (const ch of data.channels || []) {
      const id = String(ch.id || '').trim();
      const title = String(ch.title || '').trim();
      if (!id || !title) continue;
      const favicon = validHttpsUrl(ch.largeimage || ch.image || '');
      const genre = String(ch.genre || 'electronic');
      list.push({
        id: `soma-${id}`,
        name: `SomaFM — ${title}`,
        url: `https://ice2.somafm.com/${id}-128-mp3`,
        favicon,
        tags: `${genre}${ch.description ? ` · ${String(ch.description).slice(0, 72)}` : ''}`,
        country: 'Estados Unidos',
        countryCode: 'US',
        bitrate: 128,
        codec: 'MP3',
        category: mapSomaCategory(genre, title),
        source: 'somafm',
        listeners: Number(ch.listeners || 0) || undefined,
      });
    }
    somaCache = { at: Date.now(), stations: list };
    return list;
  } catch {
    return somaCache?.stations || [];
  }
}

async function fetchOnlineRadios(category: RadioCategoryId, country: string, q: string): Promise<RadioStation[]> {
  const cfg = CATEGORY_CONFIG[category];
  const urls: string[] = [];
  const cc = country && country !== 'ALL' ? country.toLowerCase() : (cfg.preferBrazil ? 'br' : '');

  if (q) {
    const p = new URLSearchParams({ q, limit: '30' });
    if (cc) p.set('country', cc);
    urls.push(`https://www.onlineradios.app/api/v1/stations?${p}`);
  } else if (cfg.onlineradiosGenres.length) {
    for (const genre of cfg.onlineradiosGenres.slice(0, 2)) {
      const p = new URLSearchParams({ genre, limit: '25' });
      if (cc) p.set('country', cc);
      urls.push(`https://www.onlineradios.app/api/v1/stations?${p}`);
    }
  } else {
    const p = new URLSearchParams({ limit: '35' });
    if (cc) p.set('country', cc);
    urls.push(`https://www.onlineradios.app/api/v1/stations?${p}`);
  }

  const out: RadioStation[] = [];
  const settled = await Promise.allSettled(
    urls.map(async (u) => {
      const res = await fetch(u, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { stations?: Array<Record<string, any>> };
      return data.stations || [];
    })
  );

  for (const item of settled) {
    if (item.status !== 'fulfilled') continue;
    for (const s of item.value) {
      if (s.hls) continue;
      const streamUrl = isPlayableDirectAudioUrl(s.stream_url);
      if (!streamUrl) continue;
      const name = String(s.name || '').trim();
      if (!name) continue;
      const contentType = String(s.content_type || '').toLowerCase();
      const codec = contentType.includes('aac') ? 'AAC' : contentType.includes('ogg') ? 'OGG' : 'MP3';
      const genresList = Array.isArray(s.genres)
        ? s.genres.map((g: any) => (typeof g === 'string' ? g : g?.name || g?.id || '')).filter(Boolean).join(', ')
        : '';
      const code = String(s.country || '').toUpperCase();
      out.push({
        id: `onr-${s.id || streamUrl}`,
        name,
        url: streamUrl,
        favicon: validHttpsUrl(s.logo_url || ''),
        tags: genresList || (code === 'BR' ? 'brasil, ao vivo' : 'ao vivo'),
        country: code === 'BR' ? 'Brasil' : code || 'Internacional',
        countryCode: code,
        bitrate: Number(s.bitrate || 0),
        codec,
        category,
        source: 'onlineradios',
      });
    }
  }
  return out;
}

async function fetchRadioBrowserTag(params: URLSearchParams): Promise<Array<Record<string, any>>> {
  for (let i = 0; i < RB_MIRRORS.length; i++) {
    const base = RB_MIRRORS[(rbMirrorCursor + i) % RB_MIRRORS.length];
    try {
      const res = await fetch(`${base}/json/stations/search?${params}`, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) continue;
      const rows = (await res.json()) as Array<Record<string, any>>;
      if (Array.isArray(rows)) {
        rbMirrorCursor = (rbMirrorCursor + i) % RB_MIRRORS.length;
        return rows;
      }
    } catch {
      // Try next Radio-Browser mirror
    }
  }
  return [];
}

async function fetchRadioBrowser(
  category: RadioCategoryId,
  country: string,
  q: string,
  offset: number,
  limit: number
): Promise<RadioStation[]> {
  const cfg = CATEGORY_CONFIG[category];
  const baseParams = (): URLSearchParams => {
    const p = new URLSearchParams({
      hidebroken: 'true',
      is_https: 'true',
      order: 'clickcount',
      reverse: 'true',
      limit: String(Math.min(60, Math.max(25, limit))),
      offset: String(Math.max(0, offset)),
    });
    const resolvedCountry =
      country && country !== 'ALL' ? country.toUpperCase() : (cfg.preferBrazil && !q ? 'BR' : '');
    if (resolvedCountry) p.set('countrycode', resolvedCountry);
    if (q) p.set('name', q);
    return p;
  };

  const requests: URLSearchParams[] = [];
  if (q) {
    requests.push(baseParams());
    if (cfg.tags.length === 0) {
      const byTag = baseParams();
      byTag.delete('name');
      byTag.set('tag', q);
      requests.push(byTag);
    }
  } else if (cfg.tags.length) {
    for (const tag of cfg.tags.slice(0, 2)) {
      const p = baseParams();
      p.set('tag', tag);
      requests.push(p);
    }
  } else {
    requests.push(baseParams());
  }

  const settled = await Promise.allSettled(requests.map((p) => fetchRadioBrowserTag(p)));
  const out: RadioStation[] = [];
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    for (const r of res.value) {
      const streamUrl = isPlayableDirectAudioUrl(r.url_resolved || r.url);
      if (!streamUrl) continue;
      const name = String(r.name || '').trim();
      if (!name) continue;
      const code = String(r.countrycode || '').toUpperCase();
      out.push({
        id: String(r.stationuuid || streamUrl),
        name,
        url: streamUrl,
        favicon: validHttpsUrl(r.favicon || ''),
        tags: String(r.tags || '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 4).join(', '),
        country: String(r.country || (code === 'BR' ? 'Brasil' : 'Internacional')),
        countryCode: code,
        bitrate: Number(r.bitrate || 0),
        codec: String(r.codec || '').toUpperCase(),
        category,
        source: 'radiobrowser',
        listeners: Number(r.clickcount || 0) || undefined,
      });
    }
  }
  return out;
}

function normalizeUrlKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\/+$/, '').replace(/;$/, '');
}

function matchesSearch(station: RadioStation, q: string): boolean {
  if (!q) return true;
  const hay = `${station.name} ${station.tags} ${station.country} ${station.countryCode}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((tok) => hay.includes(tok));
}

function matchesCountry(station: RadioStation, country: string): boolean {
  if (!country || country === 'ALL') return true;
  return station.countryCode.toUpperCase() === country.toUpperCase();
}

function filterCuratedAndSoma(list: RadioStation[], category: RadioCategoryId, country: string, q: string): RadioStation[] {
  return list.filter((s) => {
    if (!matchesCountry(s, country)) return false;
    if (q) return matchesSearch(s, q);
    if (category === 'destaques') return true;
    if (category === 'brasil') return s.countryCode === 'BR';
    if (category === 'mundo') return s.countryCode !== 'BR';
    return s.category === category;
  });
}

export async function queryRadioStations(opts: {
  category?: unknown;
  country?: unknown;
  q?: unknown;
  offset?: unknown;
  limit?: unknown;
}): Promise<{
  category: RadioCategoryId;
  country: string;
  stations: RadioStation[];
  sourcesUsed: RadioSource[];
  hasMore: boolean;
}> {
  const category = normalizeCategory(opts.category);
  const country = String(opts.country || 'ALL').trim().toUpperCase().slice(0, 8) || 'ALL';
  const q = String(opts.q || '').trim().slice(0, 64);
  const offset = Math.max(0, Math.min(500, Number(opts.offset) || 0));
  const limit = Math.max(12, Math.min(60, Number(opts.limit) || 48));

  const cacheKey = `${category}|${country}|${q.toLowerCase()}|${offset}|${limit}`;
  const cached = queryCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return {
      category,
      country,
      stations: cached.stations.slice(0, limit),
      sourcesUsed: cached.sourcesUsed,
      hasMore: cached.stations.length >= limit,
    };
  }

  const [somaRes, onrRes, rbRes] = await Promise.allSettled([
    fetchSomaFm(),
    offset === 0 ? fetchOnlineRadios(category, country, q) : Promise.resolve([]),
    fetchRadioBrowser(category, country, q, offset, limit),
  ]);

  const somaAll = somaRes.status === 'fulfilled' ? somaRes.value : [];
  const onrStations = onrRes.status === 'fulfilled' ? onrRes.value : [];
  const rbStations = rbRes.status === 'fulfilled' ? rbRes.value : [];

  const merged: RadioStation[] = [];
  const sourcesUsed = new Set<RadioSource>();

  if (offset === 0) {
    for (const s of filterCuratedAndSoma(CURATED_STATIONS, category, country, q)) {
      merged.push(s);
      sourcesUsed.add('curated');
    }
    for (const s of filterCuratedAndSoma(somaAll, category, country, q)) {
      merged.push(s);
      sourcesUsed.add('somafm');
    }
  }
  for (const s of onrStations) {
    if (!matchesCountry(s, country) || (q && !matchesSearch(s, q))) continue;
    merged.push(s);
    sourcesUsed.add('onlineradios');
  }
  for (const s of rbStations) {
    if (!matchesCountry(s, country) || (q && !matchesSearch(s, q))) continue;
    merged.push(s);
    sourcesUsed.add('radiobrowser');
  }

  const seenUrls = new Set<string>();
  const seenNames = new Set<string>();
  const deduped: RadioStation[] = [];
  for (const st of merged) {
    const uKey = normalizeUrlKey(st.url);
    const nKey = `${st.name.toLowerCase().replace(/[^a-z0-9]+/g, '')}:${st.countryCode}`;
    if (seenUrls.has(uKey) || seenNames.has(nKey)) continue;
    seenUrls.add(uKey);
    seenNames.add(nKey);
    deduped.push(st);
  }

  if (queryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = queryCache.keys().next().value;
    if (oldestKey) queryCache.delete(oldestKey);
  }
  const sourceList = [...sourcesUsed];
  queryCache.set(cacheKey, { at: Date.now(), stations: deduped, sourcesUsed: sourceList });

  return {
    category,
    country,
    stations: deduped.slice(0, limit),
    sourcesUsed: sourceList,
    hasMore: rbStations.length >= 20,
  };
}
