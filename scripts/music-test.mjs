// Real local HTTP, WebSockets and SQLite. Only provider responses are simulated.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
const require = createRequire(new URL('../server/package.json', import.meta.url));
const { WebSocket } = require('ws');
const app = require('express')();
const server = createServer(app);
const dir = mkdtempSync(join(tmpdir(), 'rc-music-'));
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
Object.assign(process.env, {
  NODE_ENV: 'test', APP_ORIGIN: base, DATABASE_PATH: join(dir, 'test.sqlite'), CINEMA_DIR: join(dir, 'cinema'),
  LIVEKIT_URL: '', LIVEKIT_API_KEY: '', LIVEKIT_API_SECRET: '',
  SPOTIFY_CLIENT_ID: randomUUID(), LASTFM_API_KEY: randomUUID(), LASTFM_API_SECRET: randomUUID(),
  MUSIC_TOKEN_KEY: randomBytes(32).toString('base64'),
});
const { createCommunity } = await import('../server/dist/community.js');
const { db } = await import('../server/dist/database.js');
const { parseTrack } = await import('../server/dist/musicProviders.js');
const { attach } = createCommunity(app);
attach(server);
const http = globalThis.fetch;
let playbackCalls = 0, refreshCalls = 0, challenge = '', failRate = false;
const refresh = randomUUID(), rotated = randomUUID(), access = randomUUID(), lastSecret = randomUUID();
const fixture = {
  is_playing: true, currently_playing_type: 'track', progress_ms: 12000,
  device: { is_private_session: false, name: 'local device' },
  item: { type: 'track', id: 'a'.repeat(22), name: 'Faixa de teste', artists: [{ name: 'Artista' }],
    album: { name: 'Disco', images: [{ url: 'https://untrusted.invalid/pixel' }] }, duration_ms: 120000 },
};
const last = { name: 'Outra faixa', artist: { '#text': 'Outro artista' }, '@attr': { nowplaying: 'true' } };
const sockets = [];
globalThis.fetch = async (input, init) => {
  const u = new URL(input);
  if (u.origin === 'https://accounts.spotify.com' && u.pathname === '/api/token') {
    assert.equal(init.body.get('client_id'), process.env.SPOTIFY_CLIENT_ID);
    if (init.body.get('grant_type') === 'refresh_token') {
      assert(init.body.get('refresh_token') === (refreshCalls ? rotated : refresh));
      refreshCalls++;
      return Response.json({ access_token: access, refresh_token: rotated, expires_in: 3600 });
    }
    assert.equal(createHash('sha256').update(init.body.get('code_verifier')).digest('base64url'), challenge);
    assert.equal(init.body.get('redirect_uri'), base + '/api/music/callback/spotify');
    return Response.json({ access_token: access, refresh_token: refresh, expires_in: 3600 });
  }
  if (u.origin === 'https://api.spotify.com' && u.pathname === '/v1/me/player') {
    assert(init.headers.Authorization === 'Bearer ' + access);
    playbackCalls++;
    if (failRate) return new Response('', { status: 429, headers: { 'Retry-After': '45' } });
    return Response.json(fixture);
  }
  if (u.origin === 'https://ws.audioscrobbler.com') {
    const q = u.searchParams;
    if (q.get('method') === 'auth.getSession') {
      const expected = createHash('md5').update('api_key' + process.env.LASTFM_API_KEY + 'methodauth.getSessiontoken' +
        q.get('token') + process.env.LASTFM_API_SECRET).digest('hex');
      assert(q.get('api_sig') === expected);
      return Response.json({ session: { name: 'perfil_teste', key: lastSecret } });
    }
    assert.equal(q.get('method'), 'user.getRecentTracks');
    assert.equal(q.get('user'), 'perfil_teste');
    assert.equal(q.get('limit'), '1');
    return Response.json({ recenttracks: { track: [last] } });
  }
  throw new Error('Unexpected provider request');
};
function account() {
  let cookie = '';
  return {
    async call(path, method = 'GET', data, status = 200) {
      const res = await http(base + '/api' + path, { method, headers: { Cookie: cookie, Origin: base,
        'Content-Type': 'application/json', 'X-ResenhaCast': '1' }, body: JSON.stringify(data) });
      assert.equal(res.status, status, method + ' ' + path);
      if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
      const raw = await res.text();
      for (const secret of [refresh, rotated, access, lastSecret]) assert(!raw.includes(secret));
      return JSON.parse(raw);
    },
    async open() {
      const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { Cookie: cookie, Origin: base } });
      sockets.push(ws);
      const events = [];
      ws.on('message', raw => {
        const event = JSON.parse(raw);
        if (event.type === 'music:sync') events.push(event.tracks);
      });
      await once(ws, 'open');
      return { ws, events };
    },
  };
}
async function until(check) {
  for (let i=0; i<100; i++) { if (check()) return; await wait(20); }
  assert.fail('Music update timed out');
}
try {
  assert.equal(parseTrack('spotify', { ...fixture, is_playing: false }, 0), null);
  assert.equal(parseTrack('spotify', { ...fixture, device: { is_private_session: true } }, 0), null);
  assert.equal(parseTrack('spotify', { ...fixture, item: { ...fixture.item, is_local: true } }, 0), null);
  assert.equal(parseTrack('lastfm', { recenttracks: { track: [{ ...last, '@attr': undefined }] } }, 0), null);
  const owner = account(), friend = account(), other = account();
  await other.call('/music', 'GET', undefined, 401);
  const ids = [];
  for (const [i, user] of [owner, friend, other].entries()) {
    ids.push((await user.call('/auth/register', 'POST', { username: 'teste' + i, email: i + '@example.test', password: randomUUID() }, 201)).user.id);
  }
  const group = (await owner.call('/servers', 'POST', { name: 'Música' }, 201)).server;
  const invite = await owner.call('/servers/' + group.id + '/invites', 'POST', {}, 201);
  await friend.call('/invites/' + invite.code + '/accept', 'POST', {});
  const listener = await friend.open(), outsider = await other.open(), player = await owner.open();
  await owner.call('/music/source', 'PUT', { provider: 'spotify' }, 400);
  for (const provider of ['spotify', 'lastfm']) {
    const root = '/music/' + provider;
    const start = new URL((await owner.call(root + '/start', 'POST')).url);
    const spotify = provider === 'spotify';
    const redirect = new URL(start.searchParams.get(spotify ? 'redirect_uri' : 'cb'));
    if (spotify) {
      challenge = start.searchParams.get('code_challenge');
      assert.equal(start.searchParams.get('scope'), 'user-read-playback-state');
      redirect.searchParams.set('state', start.searchParams.get('state'));
    }
    redirect.searchParams.set(spotify ? 'code' : 'token', randomUUID());
    assert.equal((await http(base + '/api/music/callback/' + provider + '?state=wrong')).status, 400);
    const result = await http(redirect);
    assert.equal(result.status, 200);
    const pin = (await result.text()).match(/<output>(\d{6})<\/output>/)?.[1];
    assert(pin);
    assert.equal((await http(redirect)).status, 400);
    await other.call(root + '/confirm', 'POST', { pin }, 400);
    await owner.call(root + '/confirm', 'POST', { pin: '000000' }, 400);
    const state = await owner.call(root + '/confirm', 'POST', { pin });
    assert(state.services.some(s => s.provider === provider && s.connected && !s.sharing));
    await owner.call(root + '/confirm', 'POST', { pin }, 400);
  }
  assert.equal(playbackCalls, 0);
  const rows = db.prepare('SELECT * FROM music_links').all();
  assert.equal(rows.length, 2);
  assert(!JSON.stringify(rows).includes(refresh) && !JSON.stringify(rows).includes(lastSecret));
  console.log('PASS: OAuth PKCE, signed Last.fm verification, session binding, replay prevention and opt-in');
  const source = provider => owner.call('/music/source', 'PUT', { provider });
  const current = () => listener.events.at(-1)?.[0]?.[1];
  await source('spotify');
  await until(() => current()?.provider === 'spotify');
  assert.equal(current().cover, '');
  assert.equal(current().artist, 'Artista');
  assert.equal(current().durationMs, 120000);
  assert(!JSON.stringify(current()).includes('local device'));
  await owner.call('/auth/me/presence', 'PUT', { status: 'invisible' });
  await until(() => !current());
  await owner.call('/auth/me/presence', 'PUT', { status: 'online' });
  await until(() => current()?.provider === 'spotify');
  assert.equal(refreshCalls, 1);
  await friend.call('/users/' + ids[0] + '/block', 'POST', {});
  await until(() => !current());
  await friend.call('/users/' + ids[0] + '/block', 'DELETE');
  await until(() => current()?.provider === 'spotify');
  await friend.call('/servers/' + group.id + '/members/' + ids[1], 'DELETE');
  await until(() => !current());
  await friend.call('/friends/request', 'POST', { userId: ids[0] }, 201);
  assert(!current());
  await owner.call('/friends/' + ids[1] + '/accept', 'POST', {});
  await until(() => current()?.provider === 'spotify');
  await owner.call('/friends/' + ids[1], 'DELETE');
  await until(() => !current());
  const rejoin = await owner.call('/servers/' + group.id + '/invites', 'POST', {}, 201);
  await friend.call('/invites/' + rejoin.code + '/accept', 'POST', {});
  await until(() => current()?.provider === 'spotify');
  await source('lastfm');
  await until(() => current()?.title === last.name);
  assert.equal((await owner.call('/music')).services.filter(s => s.sharing).length, 1);
  await owner.call('/music/lastfm', 'DELETE');
  await until(() => !current());
  await source('spotify');
  await until(() => current()?.provider === 'spotify');
  assert.equal(refreshCalls, 2);
  player.ws.close();
  await until(() => !current());
  failRate = true;
  await owner.open();
  await until(() => playbackCalls === 4);
  assert((await owner.call('/music')).services.find(s => s.provider === 'spotify').error);
  await source(null);
  await owner.call('/music/spotify', 'DELETE');
  assert.equal(db.prepare('SELECT count(*) n FROM music_links').get().n, 0);
  assert(outsider.events.every(tracks => tracks.length === 0));
  console.log('PASS: scoped WebSocket updates, private mode, blocks, membership, friendship, source switch, refresh rotation, rate limit, disconnect');
} finally {
  globalThis.fetch = http;
  for (const ws of sockets) ws.terminate();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await wait(50);
  db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}

