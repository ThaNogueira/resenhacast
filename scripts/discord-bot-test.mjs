import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const renderDir = process.env.DISCORD_RENDER_OUT || path.join(os.tmpdir(), `resenhax-widgets-${Date.now()}`);
fs.mkdirSync(renderDir, { recursive: true });

// 1. Visual Widget Renderer Tests
const {
  renderShareWidget,
  renderCallWidget,
  renderCartinhaWidget,
  renderCartinhaResetBanner,
  renderCartinhaResetBannerWithMeta,
  renderCartinhaWindowGif,
  computeCartinhaWindowStatus,
  renderResenhaPromoWidget,
} = await import('../server/dist/discordRender.js');
const { listCartinhaCharacters } = await import('../server/dist/cartinhaCharacters.js');
import { createRequire } from 'node:module';
const serverRequire = createRequire(path.join(rootDir, 'server', 'package.json'));
const { createCanvas } = serverRequire('@napi-rs/canvas');

function makeMockThumb(title, bg1, bg2) {
  const c = createCanvas(640, 360);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 640, 360);
  g.addColorStop(0, bg1);
  g.addColorStop(1, bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 640, 360);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(90 + i * 95, 175 + (i % 2 ? -35 : 35), 42, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 320, 170);
  return c.toBuffer('image/png');
}

function makeMockCardArt(label, c1, c2) {
  const c = createCanvas(220, 310);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 220, 310);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 220, 310);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.arc(110, 118, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 110, 118);
  return c.toBuffer('image/png');
}

const sampleThumb = makeMockThumb('LEAGUE OF LEGENDS · SUMMONER RIFT', '#0C2D48', '#145DA0');
const sampleServerIcon = makeMockThumb('CR', '#1E3A8A', '#39B9EB');

const shareWaitPng = await renderShareWidget({
  status: 'waiting',
  serverName: 'Coqui-Resenha',
  serverIconBuffer: sampleServerIcon,
  channelName: 'Geral',
  hostName: 'Tharcisio',
  hostAvatarSource: null,
  streamTitle: '',
  startedAt: Date.now(),
  viewerCount: 0,
  participants: [
    { displayName: 'Lucas', avatarSource: null, mic: true, deafened: false, screen: false, speaking: true },
    { displayName: 'Bia', avatarSource: null, mic: false, deafened: false, screen: false, speaking: false },
  ],
});
assert.ok(shareWaitPng.length > 5000, 'shareWaitPng rendered');
fs.writeFileSync(path.join(renderDir, '01-share-waiting.png'), shareWaitPng);

const shareLivePng = await renderShareWidget({
  status: 'live',
  serverName: 'Coqui-Resenha',
  serverIconBuffer: sampleServerIcon,
  channelName: 'Geral',
  hostName: 'Tharcisio',
  hostAvatarSource: null,
  streamTitle: 'League of Legends',
  thumbBuffer: sampleThumb,
  startedAt: Date.now() - 14 * 60_000,
  viewerCount: 3,
  participants: [
    { displayName: 'Tharcisio', avatarSource: null, mic: true, deafened: false, screen: true, speaking: true },
    { displayName: 'Lucas', avatarSource: null, mic: true, deafened: false, screen: false, speaking: false },
    { displayName: 'Bia', avatarSource: null, mic: true, deafened: false, screen: false, speaking: false },
    { displayName: 'Rafael', avatarSource: null, mic: false, deafened: true, screen: false, speaking: false },
    { displayName: 'Gabi', avatarSource: null, mic: true, deafened: false, screen: false, speaking: false },
  ],
});
assert.ok(shareLivePng.length > 10000, 'shareLivePng rendered');
fs.writeFileSync(path.join(renderDir, '02-share-live.png'), shareLivePng);

const callPng = await renderCallWidget({
  serverName: 'Coqui-Resenha',
  serverIconBuffer: sampleServerIcon,
  channelName: 'Geral',
  inviterName: 'Tharcisio',
  inviterAvatarSource: null,
  cinemaTitle: 'JoJo S01E01',
  radioStation: 'Lo-Fi Beats 24h',
  participants: [
    { displayName: 'Tharcisio', avatarSource: null, mic: true, cam: false, screen: true, deafened: false, speaking: true, gameName: 'League of Legends' },
    { displayName: 'Lucas', avatarSource: null, mic: true, cam: true, screen: false, deafened: false, speaking: false, gameName: 'Valorant' },
    { displayName: 'Bia', avatarSource: null, mic: false, cam: false, screen: false, deafened: false, speaking: false, gameName: '' },
    { displayName: 'Rafael', avatarSource: null, mic: true, cam: false, screen: false, deafened: false, speaking: true, gameName: 'Elden Ring' },
  ],
});
assert.ok(callPng.length > 5000, 'callPng rendered');
fs.writeFileSync(path.join(renderDir, '03-call-active.png'), callPng);

const mockCards = [
  ['Gojo', 'Jujutsu Kaisen', '#2563EB', '#7C3AED', 5, true],
  ['Frieren', 'Frieren', '#0EA5E9', '#1E3A8A', 4, false],
  ['Jinx', 'Arcane', '#EC4899', '#4C1D95', 6, true],
  ['Guts', 'Berserk', '#334155', '#0F172A', 3, false],
  ['Ahri', 'League of Legends', '#F43F5E', '#881337', 5, true],
  ['Link', 'Zelda', '#10B981', '#064E3B', 2, false],
];
const cardBuffers = new Map();
const cardItems = mockCards.map(([name, workName, c1, c2, level, foil], idx) => {
  const hash = `${String(idx + 1).padStart(24, '0')}.png`;
  cardBuffers.set(hash, makeMockCardArt(String(name), String(c1), String(c2)));
  return {
    id: `card-${idx}`,
    code: `#00${idx + 1}`,
    characterId: `char-${idx}`,
    name: String(name),
    workName: String(workName),
    workSlug: 'anime',
    workLogoUrl: '',
    level: Number(level),
    variant: foil ? 'holo' : 'standard',
    foil: Boolean(foil),
    count: 1,
    imageUrl: `/api/cartinha/asset/thore/abc/${hash}`,
    thumbUrl: `/api/cartinha/asset/thore/abc/${hash}`,
    owners: 10,
    wanters: 20,
    locked: false,
    transmuted: false,
    slot: idx,
  };
});

const cartinhaPng = await renderCartinhaWidget(
  {
    cartinhaUserId: '12345',
    playerKey: 'abcdef1234567890abcdef12',
    nickname: 'thore',
    displayName: 'Thore',
    pronouns: 'ele/dele',
    bio: 'Colecionando cartas raras de anime e games no ResenhaCast!',
    joinedAt: '2025-03-14T12:00:00Z',
    plus: true,
    tradeLikes: 42,
    friendsCount: 28,
    profileUrl: 'https://cartinha.net/jogadores/thore',
    avatarUrl: '',
    avatarFrameUrl: '',
    coverUrl: '',
    wallpaperUrl: '',
    cardBack: 'standard',
    nameEffect: 'aurora',
    profileEffect: '',
    profileEffectColor: '',
    profileColor: { from: '#39B9EB', to: '#7A5CFF' },
    collectorBadgeColor: '',
    mainTags: [{ id: 't1', label: 'Colecionador', display: 'text', iconName: '', color: '#fff', bgFrom: '#39B9EB', bgTo: '#2563EB' }],
    collectorTags: [{ id: 't2', label: 'Top 10', display: 'text', iconName: '', color: '#fff', bgFrom: '#F59E0B', bgTo: '#DC2626' }],
    collectorMedals: [{ workId: 'w1', workName: 'Jujutsu Kaisen', workSlug: 'jjk', formatSlug: 'anime', position: 3, logoUrl: '' }],
    profileMusic: null,
    listening: { nowPlaying: true, track: 'SPECIALZ', artist: 'King Gnu', album: 'JJK', imageUrl: '', url: '' },
    socials: [],
    stats: {
      totalCards: 418,
      totalCharacters: 295,
      friendsCount: 28,
      tradeLikes: 42,
      completedWorksCount: 4,
      rarities: [
        { key: '1', label: 'Nível I', count: 140, tone: 'lvl-1' },
        { key: '2', label: 'Nível II', count: 112, tone: 'lvl-2' },
        { key: '3', label: 'Nível III', count: 84, tone: 'lvl-3' },
        { key: '5', label: 'Nível V', count: 29, tone: 'lvl-5' },
        { key: 'holo', label: 'Holo', count: 18, tone: 'holo' },
        { key: 'prism', label: 'Prismática', count: 7, tone: 'prism' },
      ],
    },
    completedWorks: [{ id: 'w1', name: 'Jujutsu Kaisen', slug: 'jjk', formatSlug: 'anime', characterCount: 34, logoUrl: '' }],
    keychainPages: [{ index: 0, border: null, cards: cardItems }],
    collectionCards: [],
    customCollections: [],
    wishlist: { used: null, max: null, works: [], characters: [] },
    syncedAt: Date.now(),
  },
  async hash => cardBuffers.get(hash) || null,
  0,
);
assert.ok(cartinhaPng.length > 10000, 'cartinhaPng rendered');
fs.writeFileSync(path.join(renderDir, '04-cartinha.png'), cartinhaPng);

const promoPng = await renderResenhaPromoWidget();
assert.ok(promoPng.length > 10000, 'promoPng rendered');
fs.writeFileSync(path.join(renderDir, '05-resenha-promo.png'), promoPng);

const resetBannerPng = await renderCartinhaResetBanner(8);
assert.ok(resetBannerPng.length > 20000, 'resetBannerPng rendered');
fs.writeFileSync(path.join(renderDir, '06-cartinha-reset-08h.png'), resetBannerPng);

// Verify multi-franchise character gallery (26 custom-generated PNGs) + non-repeating shuffle + animated /janela GIF
const chars = listCartinhaCharacters();
assert.equal(chars.length, 26, `expected 26 custom-generated characters in cartinha-chars gallery, got ${chars.length}`);
const resetA = await renderCartinhaResetBannerWithMeta(14);
const resetB = await renderCartinhaResetBannerWithMeta(20);
assert.ok(resetA.character && resetB.character, 'random characters picked for reset alerts');
assert.notEqual(resetA.character.id, resetB.character.id, 'consecutive reset alerts do not repeat the same character');

// Verify proportional timeline positions across BRT times (01:50, 04:00, 13:50)
const st0150 = computeCartinhaWindowStatus(new Date('2027-01-02T01:50:00-03:00'));
assert.equal(st0150.prevHour, 0);
assert.equal(st0150.nextHour, 8);
assert.ok(st0150.segmentProgress > 0.2 && st0150.segmentProgress < 0.26, '01:50 sits near start of 00->08 segment');

const st0400 = computeCartinhaWindowStatus(new Date('2027-01-02T04:00:00-03:00'));
assert.ok(Math.abs(st0400.segmentProgress - 0.5) < 0.01, '04:00 sits dead-center of 00->08 segment');

const st1350 = computeCartinhaWindowStatus(new Date('2027-01-02T13:50:00-03:00'));
assert.equal(st1350.prevHour, 8);
assert.equal(st1350.nextHour, 14);
assert.ok(st1350.segmentProgress > 0.96, '13:50 sits right next to 14:00');

const t0 = Date.now();
const janelaGif = await renderCartinhaWindowGif({ now: new Date('2027-01-02T13:50:15-03:00') });
const gifMs = Date.now() - t0;
assert.equal(janelaGif.buffer.subarray(0, 6).toString('ascii'), 'GIF89a', 'valid GIF89a header');
assert.ok(janelaGif.buffer.length > 25000 && janelaGif.buffer.length < 4_000_000, `reasonable animated GIF size (${janelaGif.buffer.length} bytes)`);
fs.writeFileSync(path.join(renderDir, '07-cartinha-janela-13h50.gif'), janelaGif.buffer);
console.log(`JANELA_GIF_OK ${janelaGif.buffer.length} bytes in ${gifMs}ms (${janelaGif.character?.name} · ${janelaGif.character?.work})`);

// 2. End-to-End Server HTTP Tests for Smart Launcher, Discord Link API & Standalone Internal Bridge
const { createRemoteAsyncBridge } = await import('../server/dist/discordRemoteBridge.js');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-discord-test-'));
const dbPath = path.join(tmpDir, 'test.sqlite');
const port = 37412;
const origin = `http://127.0.0.1:${port}`;
const bridgeSecret = 'test-bridge-secret-0123456789abcdef';
const srv = spawn(process.execPath, [path.join(rootDir, 'server', 'dist', 'index.js')], {
  cwd: path.join(rootDir, 'server'),
  env: {
    ...process.env,
    PORT: String(port),
    DATABASE_PATH: dbPath,
    APP_ORIGIN: origin,
    DISCORD_BOT_TOKEN: '',
    DISCORD_BOT_STANDALONE: '1',
    DISCORD_BRIDGE_SECRET: bridgeSecret,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

try {
  // Wait for /health
  let healthy = false;
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${origin}/health`);
      if (r.ok) { healthy = true; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 150));
  }
  assert.ok(healthy, 'Test server started and healthy');

  // Test Smart Launcher routes
  const shareOpen = await fetch(`${origin}/open/share?s=srv1&c=ch1&ds=sess123`);
  assert.equal(shareOpen.status, 200);
  const shareHtml = await shareOpen.text();
  assert.ok(shareHtml.includes('resenhacast://share?s=srv1&amp;c=ch1&amp;ds=sess123'), 'share deep link present');
  assert.ok(!shareHtml.includes('Continuar pelo navegador'), 'share enforces Desktop app (no web fallback)');

  const watchOpen = await fetch(`${origin}/open/watch?s=srv1&c=ch1&u=u1&ds=sess123`);
  assert.equal(watchOpen.status, 200);
  const watchHtml = await watchOpen.text();
  assert.ok(watchHtml.includes('resenhacast://watch?s=srv1&amp;c=ch1&amp;u=u1&amp;ds=sess123'), 'watch deep link present');
  assert.ok(watchHtml.includes('Continuar pelo navegador'), 'watch includes web fallback');

  const callOpen = await fetch(`${origin}/open/call?s=srv1&c=ch1`);
  assert.equal(callOpen.status, 200);
  const callHtml = await callOpen.text();
  assert.ok(callHtml.includes('resenhacast://call?s=srv1&amp;c=ch1'), 'call deep link present');

  const appOpen = await fetch(`${origin}/open/app`);
  assert.equal(appOpen.status, 200);
  const appHtml = await appOpen.text();
  assert.ok(appHtml.includes('resenhacast://open'), 'app deep link present');

  const linkPage = await fetch(`${origin}/discord/link/ABCDEF1234`);
  assert.equal(linkPage.status, 200);
  const linkHtml = await linkPage.text();
  assert.ok(linkHtml.includes('Vincular Discord'), 'discord link page rendered');

  // Unauthenticated API calls must return 401
  const unauthLink = await fetch(`${origin}/api/discord/link/ABCDEF1234`);
  assert.equal(unauthLink.status, 401, 'unauthenticated /api/discord/link returns 401');

  // Register a user and test authenticated link confirmation + share claim
  const reg = await fetch(`${origin}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-ResenhaCast': '1', Origin: origin },
    body: JSON.stringify({ username: 'tester_dx', email: 'dx@example.com', password: 'Password123!' }),
  });
  assert.equal(reg.status, 201);
  const cookie = reg.headers.get('set-cookie').split(';')[0];

  const createSrv = await fetch(`${origin}/api/servers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-ResenhaCast': '1', Origin: origin, Cookie: cookie },
    body: JSON.stringify({ name: 'Squad Teste' }),
  });
  assert.equal(createSrv.status, 201);
  const srvJson = await createSrv.json();
  const serverId = srvJson.server.id;
  const detailRes = await fetch(`${origin}/api/servers/${serverId}`, { headers: { Cookie: cookie } });
  assert.equal(detailRes.status, 200);
  const detailJson = await detailRes.json();
  const voiceCh = detailJson.channels.find(c => c.type === 'voice');
  assert.ok(voiceCh, 'default voice channel exists');

  // Insert link token directly into SQLite to verify /api/discord/link/:code and confirm flow
  const { DatabaseSync } = await import('node:sqlite');
  const testDb = new DatabaseSync(dbPath);
  testDb.prepare(
    `INSERT INTO discord_link_tokens(code, discord_user_id, discord_username, discord_display_name, discord_avatar, guild_id, expires_at)
     VALUES (?,?,?,?,?,?,?)`,
  ).run('TESTCODE99', '999888777666', 'thore_dc', 'Thore', '', 'guild-123', Date.now() + 600_000);

  const linkInfo = await fetch(`${origin}/api/discord/link/TESTCODE99`, { headers: { Cookie: cookie } });
  assert.equal(linkInfo.status, 200);
  const linkData = await linkInfo.json();
  assert.equal(linkData.discordUsername, 'thore_dc');
  assert.equal(linkData.servers.length, 1);

  const confirm = await fetch(`${origin}/api/discord/link/TESTCODE99/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-ResenhaCast': '1', Origin: origin, Cookie: cookie },
    body: JSON.stringify({ serverId, channelId: voiceCh.id, scope: 'both' }),
  });
  assert.equal(confirm.status, 200);
  const confirmJson = await confirm.json();
  assert.equal(confirmJson.linked, true);
  assert.equal(confirmJson.configured, true);

  const savedLink = testDb.prepare('SELECT * FROM discord_user_links WHERE discord_user_id=?').get('999888777666');
  assert.equal(savedLink.default_server_id, serverId);
  assert.equal(savedLink.default_channel_id, voiceCh.id);
  const savedGuild = testDb.prepare('SELECT * FROM discord_guild_configs WHERE guild_id=?').get('guild-123');
  assert.equal(savedGuild.server_id, serverId);
  assert.equal(savedGuild.channel_id, voiceCh.id);
  testDb.close();

  const claim = await fetch(`${origin}/api/discord/share-claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-ResenhaCast': '1', Origin: origin, Cookie: cookie },
    body: JSON.stringify({ sessionId: 'sess_abc123', serverId, channelId: voiceCh.id }),
  });
  assert.equal(claim.status, 200);

  // 3. Standalone Internal Bridge Security & Remote Async Bridge Roundtrip
  const noSecret = await fetch(`${origin}/internal/discord/state/guild-config/guild-123`);
  assert.equal(noSecret.status, 404, 'internal bridge rejects missing secret with 404');

  const wrongSecret = await fetch(`${origin}/internal/discord/state/guild-config/guild-123`, {
    headers: { 'X-ResenhaX-Secret': 'wrong-secret-0000000000000000' },
  });
  assert.equal(wrongSecret.status, 404, 'internal bridge rejects wrong secret with 404');

  const forwardedReq = await fetch(`${origin}/internal/discord/state/guild-config/guild-123`, {
    headers: { 'X-ResenhaX-Secret': bridgeSecret, 'X-Forwarded-For': '203.0.113.10' },
  });
  assert.equal(forwardedReq.status, 404, 'internal bridge rejects proxied requests (X-Forwarded-For) with 404');

  const remote = createRemoteAsyncBridge(origin, bridgeSecret);
  const remoteGuild = await remote.getGuildConfig('guild-123');
  assert.equal(remoteGuild?.server_id, serverId);
  assert.equal(remoteGuild?.channel_id, voiceCh.id);

  const remoteUser = await remote.getUserLink('999888777666');
  assert.equal(remoteUser?.discord_username, 'thore_dc');

  const liveRes = await remote.getChannelLiveState(serverId, voiceCh.id);
  assert.equal(liveRes.state?.server.name, 'Squad Teste');
  assert.equal(liveRes.state?.channel.id, voiceCh.id);

  // Cartinha Alerts CRUD + slot dedup over HTTP bridge
  await remote.upsertCartinhaAlert({
    guildId: 'guild-123',
    channelId: 'ch-cartinha-1',
    roleId: '',
    enabled: 1,
    configuredByDiscordId: '999888777666',
  });
  const alertRow = await remote.getCartinhaAlert('guild-123');
  assert.equal(alertRow?.channel_id, 'ch-cartinha-1');
  assert.equal(alertRow?.role_id, '');
  assert.equal(alertRow?.enabled, 1);

  const dueBefore = await remote.listDueCartinhaAlerts('2027-01-02-08');
  assert.equal(dueBefore.length, 1);
  await remote.markCartinhaAlertSlot('guild-123', '2027-01-02-08', 'role-cartinha-99');
  const dueAfter = await remote.listDueCartinhaAlerts('2027-01-02-08');
  assert.equal(dueAfter.length, 0);
  const alertMarked = await remote.getCartinhaAlert('guild-123');
  assert.equal(alertMarked?.role_id, 'role-cartinha-99');

  // SSE event delivery + share session sync over remote bridge
  const receivedEvents = [];
  const unsubSse = remote.subscribe(ev => receivedEvents.push(ev));
  await new Promise(r => setTimeout(r, 250));
  await remote.syncShareSession('sess_remote_1', { serverId, channelId: voiceCh.id, streamerUserId: remoteUser.resenha_user_id });
  const claim2 = await fetch(`${origin}/api/discord/share-claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-ResenhaCast': '1', Origin: origin, Cookie: cookie },
    body: JSON.stringify({ sessionId: 'sess_remote_1', serverId, channelId: voiceCh.id }),
  });
  assert.equal(claim2.status, 200);
  for (let i = 0; i < 20 && !receivedEvents.length; i++) {
    await new Promise(r => setTimeout(r, 50));
  }
  unsubSse();
  assert.ok(receivedEvents.some(e => e.type === 'share-claim' && e.sessionId === 'sess_remote_1'), 'SSE delivered share-claim event to standalone bot');

  console.log(`DISCORD_BOT_TEST_PASSED (widgets saved in ${renderDir})`);
} finally {
  srv.kill();
  await new Promise(r => setTimeout(r, 250));
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
}
