import crypto from 'node:crypto';

export const providers = ['spotify', 'lastfm'] as const;
export type Provider = typeof providers[number];
export type Track = {
  provider: Provider; title: string; artist: string; album: string;
  cover: string; url: string; durationMs?: number; startedAt?: number;
};
export type Link = { user_id: string; provider: Provider; account: string; refresh_enc: string; sharing: number };
type Grant = { account: string; refresh: string; access?: string; expires?: number };
type Payload = Record<string, any>;
const spotifyToken = 'https://accounts.spotify.com/api/token';
const lastApi = 'https://ws.audioscrobbler.com/2.0/';
const clean = (s: unknown) => typeof s === 'string' ? s.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 180) : '';
const imageOf = (rows: unknown, provider: Provider) => {
  if (!Array.isArray(rows)) return '';
  const ordered = provider === 'spotify' ? [rows[1], ...rows] : [...rows].reverse();
  for (const row of ordered) {
    const url = row?.url || row?.['#text'];
    if (typeof url !== 'string' || url.length > 512) continue;
    if (provider === 'spotify' ? /^https:\/\/i\.scdn\.co\/image\/[a-z0-9]+$/i.test(url)
      : /^https:\/\/lastfm\.freetls\.fastly\.net\/i\/[^?#]+$/i.test(url)) return url;
  }
  return '';
};

export function parseTrack(provider: Provider, body: Payload | null, now: number): Track | null {
  if (!body) return null;
  if (provider === 'spotify') {
    const t = body.item;
    if (body.is_playing !== true || body.device?.is_private_session !== false ||
        body.currently_playing_type !== 'track' || t?.type !== 'track' || t.is_local ||
        !/^[A-Za-z0-9]{22}$/.test(t.id) || !clean(t.name) || !Array.isArray(t.artists)) return null;
    const artist = t.artists.map((a: Payload) => clean(a?.name)).filter(Boolean).join(', ').slice(0, 180);
    if (!artist) return null;
    const duration = t.duration_ms, elapsed = body.progress_ms;
    return {
      provider, title: clean(t.name), artist, album: clean(t.album?.name), cover: imageOf(t.album?.images, provider),
      url: 'https://open.spotify.com/track/' + t.id,
      ...(Number.isSafeInteger(duration) && duration > 0 && Number.isSafeInteger(elapsed) && elapsed >= 0 && elapsed < duration
        ? { durationMs: duration, startedAt: now - elapsed } : {}),
    };
  }
  const track = body.recenttracks?.track?.[0];
  if (track?.['@attr']?.nowplaying !== 'true') return null;
  const artist = clean(track.artist?.['#text']), title = clean(track.name);
  if (!artist || !title) return null;
  const url = typeof track.url === 'string' && /^https:\/\/www\.last\.fm\/music\/[^\s]{1,1024}$/.test(track.url)
    ? track.url : 'https://www.last.fm/music/' + encodeURIComponent(artist) + '/_/' + encodeURIComponent(title);
  return { provider, title, artist, album: clean(track.album?.['#text']), cover: imageOf(track.image, provider), url };
}

export class ProviderError extends Error {
  constructor(public retrySeconds = 60, public reconnect = false) { super('Serviço de música indisponível.'); }
}

export function createProviders() {
  const origin = process.env.APP_ORIGIN?.replace(/\/+$/, '') || '';
  const validOrigin = (() => {
    try {
      const url = new URL(origin);
      return url.origin === origin && (url.protocol === 'https:' || (url.protocol === 'http:' &&
        ['127.0.0.1', '[::1]'].includes(url.hostname) && process.env.NODE_ENV !== 'production'));
    } catch { return false; }
  })();
  const spotifyId = process.env.SPOTIFY_CLIENT_ID?.trim() || '';
  const lastKey = process.env.LASTFM_API_KEY?.trim() || '';
  const lastSecret = process.env.LASTFM_API_SECRET?.trim() || '';
  const key = Buffer.from(process.env.MUSIC_TOKEN_KEY || '', 'base64');
  const enabled = {
    spotify: validOrigin && !!spotifyId && key.length === 32,
    lastfm: validOrigin && !!lastKey && !!lastSecret,
  };
  const callback = (provider: Provider) => origin + '/api/music/callback/' + provider;
  const cooldown = { spotify: 0, lastfm: 0 };
  async function request(provider: Provider, url: string, init: RequestInit = {}): Promise<Payload | null> {
    if (cooldown[provider] > Date.now()) throw new ProviderError(Math.ceil((cooldown[provider] - Date.now()) / 1000));
    const res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (res.status === 204) return null;
    const body = await res.json().catch(() => null) as Payload | null;
    if (res.status === 429 || (provider === 'lastfm' && body?.error === 29)) {
      const wait = Math.max(15, Number(res.headers.get('retry-after')) || 60);
      cooldown[provider] = Date.now() + wait * 1000;
      throw new ProviderError(wait);
    }
    if (!res.ok || !body || body.error) {
      throw new ProviderError(60, res.status === 401 || res.status === 403 || body?.error === 'invalid_grant');
    }
    return body;
  }
  function authorize(provider: Provider, state: string, verifier: string) {
    if (provider === 'lastfm') return 'https://www.last.fm/api/auth/?' + new URLSearchParams({
      api_key: lastKey, cb: callback(provider) + '?state=' + state,
    });
    return 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
      client_id: spotifyId, redirect_uri: callback(provider), response_type: 'code',
      scope: 'user-read-playback-state', state, show_dialog: 'true', code_challenge_method: 'S256',
      code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
    });
  }
  async function token(fields: Record<string, string>): Promise<Grant> {
    const response = await request('spotify', spotifyToken, {
      method: 'POST', body: new URLSearchParams({ client_id: spotifyId, ...fields }),
    });
    if (!response?.access_token || !(response.refresh_token || fields.refresh_token)) throw new ProviderError(60, true);
    return { account: '', access: response.access_token, refresh: response.refresh_token || fields.refresh_token,
      expires: Date.now() + Math.max(1, Number(response.expires_in || 3600) - 60) * 1000 };
  }
  async function exchange(provider: Provider, code: string, verifier: string): Promise<Grant> {
    if (provider === 'spotify') return token({
      grant_type: 'authorization_code', redirect_uri: callback(provider), code, code_verifier: verifier,
    });
    // Last.fm requires this signature for auth.getSession. Only retain the verified username.
    const api_sig = crypto.createHash('md5').update('api_key' + lastKey + 'methodauth.getSessiontoken' + code + lastSecret).digest('hex');
    const response = await request('lastfm', lastApi + '?' + new URLSearchParams({
      method: 'auth.getSession', api_key: lastKey, token: code, api_sig, format: 'json',
    }));
    const account = clean(response?.session?.name);
    if (!account || !response?.session?.key) throw new ProviderError();
    return { account, refresh: '' };
  }
  function seal(userId: string, refresh: string) {
    if (!refresh) return '';
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from('spotify:' + userId));
    const data = Buffer.concat([cipher.update(refresh, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
  }
  function open(link: Link) {
    try {
      const data = Buffer.from(link.refresh_enc, 'base64');
      const cipher = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
      cipher.setAAD(Buffer.from('spotify:' + link.user_id));
      cipher.setAuthTag(data.subarray(12, 28));
      return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8');
    } catch { throw new ProviderError(60, true); }
  }
  async function playing(link: Link, grant: Pick<Grant, 'access' | 'expires'> | undefined, save: (grant: Grant) => boolean) {
    if (link.provider === 'lastfm') {
      const params = new URLSearchParams({ method: 'user.getRecentTracks', user: link.account, api_key: lastKey, limit: '1', format: 'json' });
      return parseTrack('lastfm', await request('lastfm', lastApi + '?' + params), Date.now());
    }
    const load = (access: string) => request('spotify', 'https://api.spotify.com/v1/me/player', {
      headers: { Authorization: 'Bearer ' + access },
    });
    if (grant?.access && grant.expires && grant.expires > Date.now()) {
      try { return parseTrack('spotify', await load(grant.access), Date.now()); }
      catch (e) { if (!(e instanceof ProviderError && e.reconnect)) throw e; }
    }
    const next = await token({ grant_type: 'refresh_token', refresh_token: open(link) });
    if (!save(next)) return null;
    return parseTrack('spotify', await load(next.access!), Date.now());
  }
  return { enabled, authorize, exchange, playing, seal };
}

