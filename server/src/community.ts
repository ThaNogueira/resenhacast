import crypto from 'node:crypto';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { MAX_UPLOAD, mediaType, uploadPath, removeUploads } from './uploads.js';
import type { IncomingMessage, Server } from 'node:http';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { all, one, run, transaction } from './database.js';

type User = { id: string; username: string; display_name: string; email: string; avatar: string; bio: string; custom_status: string };
type Session = { user: User; hash: string; expires: number };
type Voice = { userId: string; channelId: string; serverId: string; name: string; avatar: string;
  mic: boolean; cam: boolean; screen: boolean; deafened: boolean; speaking: boolean; joinedAt: number };
type RadioState = { channelId: string; serverId: string; stationName: string; streamUrl: string;
  favicon: string; startedBy: string; startedByName: string; updatedAt: number };
type Client = { ws: WebSocket; session: Session; alive: boolean; voice?: Voice; queue: Promise<void>; times: number[] };
type LinkEmbed =
  | { provider: 'youtube'; title: string; author: string; thumbnailUrl: string }
  | { provider: 'fxtwitter'; url: string; author: { name: string; handle: string; avatarUrl: string }; text: string; createdAt: string; stats: { replies: number; reposts: number; likes: number; views: number }; media?: { type: 'video' | 'image'; url: string; thumbnailUrl: string; width: number; height: number } };

const COOKIE = 'resenhacast_session';
const SESSION_AGE = 30 * 86400_000;
const LK_URL = process.env.LIVEKIT_URL || '';
const LK_KEY = process.env.LIVEKIT_API_KEY || '';
const LK_SECRET = process.env.LIVEKIT_API_SECRET || '';
const rtc = LK_URL && LK_KEY && LK_SECRET
  ? new RoomServiceClient(LK_URL.replace(/^ws/, 'http'), LK_KEY, LK_SECRET) : null;
const digest = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
const id = () => crypto.randomUUID();
const publicUser = (u: User) => ({ id: u.id, username: u.username, display_name: u.display_name, avatar: u.avatar, bio: u.bio || '', custom_status: u.custom_status || '' });

class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
function fail(status: number, message: string): never { throw new ApiError(status, message); }
function text(value: unknown, min: number, max: number, field: string): string {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) fail(400, `${field}: use de ${min} a ${max} caracteres.`);
  return value.trim();
}
function image(value: unknown): string {
  if (value === '' || value == null) return '';
  if (typeof value === 'string' && value.length <= 60_000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return value;
  return fail(400, 'Use uma imagem JPG, PNG ou WebP de até 45 KB.');
}
function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => crypto.scrypt(password, salt, 64,
    { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) => err ? reject(err) : resolve(key)));
}
async function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt$${salt}$${(await derive(password, salt)).toString('hex')}`;
}
async function verifyPassword(password: string, hash: string) {
  const [, salt, expected] = hash.split('$');
  if (!salt || !expected) return false;
  const actual = await derive(password, salt);
  const bytes = Buffer.from(expected, 'hex');
  return actual.length === bytes.length && crypto.timingSafeEqual(actual, bytes);
}
function sessionOf(req: IncomingMessage): Session | undefined {
  const token = req.headers.cookie?.split(';').map(v => v.trim()).find(v => v.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return;
  const hash = digest(token);
  const row = one('SELECT u.id,u.username,u.email,u.display_name,u.avatar,u.bio,u.custom_status,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?', hash, Date.now());
  if (row) return { user: row as User, hash, expires: row.expires_at };
}
function originAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (process.env.APP_ORIGIN) return origin === process.env.APP_ORIGIN;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}
function membership(userId: string, serverId: string) {
  return one('SELECT role FROM server_members WHERE server_id=? AND user_id=?', serverId, userId);
}
function member(userId: string, serverId: string, owner = false) {
  const row = membership(userId, serverId);
  if (!row || (owner && row.role !== 'owner')) fail(403, owner ? 'Somente o owner pode fazer isso.' : 'Você não participa deste servidor.');
  return row;
}
function channel(userId: string, channelId: string, owner = false) {
  const row = one('SELECT * FROM channels WHERE id=?', channelId);
  if (!row) fail(404, 'Canal não encontrado.');
  member(userId, row.server_id, owner);
  return row;
}

function externalHttps(value: unknown) {
  if (typeof value !== 'string' || value.length > 4_000) return '';
  try { return new URL(value).protocol === 'https:' ? value : ''; } catch { return ''; }
}
function twitterMediaUrl(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && (host === 'video.twimg.com' || host === 'pbs.twimg.com' || host.endsWith('.twimg.com')) ? url.href : '';
  } catch { return ''; }
}
function embedText(value: unknown, max = 1_500) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max) : '';
}
function embedCount(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.min(Math.floor(value), 9_999_999_999) : 0;
}
async function jsonFrom(url: string) {
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(7_000) });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) fail(502, 'Prévia indisponível no momento.');
    return await response.json() as Record<string, any>;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    fail(502, 'Prévia indisponível no momento.');
  }
}
async function youtubeEmbed(id: string): Promise<LinkEmbed> {
  const source = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`;
  const data = await jsonFrom(source);
  const title = embedText(data.title, 300);
  const author = embedText(data.author_name, 160);
  const thumbnailUrl = externalHttps(data.thumbnail_url);
  if (!title || !author || !thumbnailUrl) fail(502, 'Prévia indisponível no momento.');
  return { provider: 'youtube', title, author, thumbnailUrl };
}
async function fxTwitterEmbed(id: string): Promise<LinkEmbed> {
  const data = await jsonFrom(`https://api.fxtwitter.com/2/status/${id}`);
  const status = data.status as Record<string, any> | undefined;
  if (data.code !== 200 || !status || status.type !== 'status') fail(404, 'Post não encontrado ou indisponível.');
  const author = status.author as Record<string, any> | undefined;
  const media = status.media as Record<string, any> | undefined;
  const video = Array.isArray(media?.videos) ? media.videos[0] as Record<string, any> | undefined : undefined;
  const photo = Array.isArray(media?.photos) ? media.photos[0] as Record<string, any> | undefined : undefined;
  const rawMedia = video || photo;
  const mediaUrl = twitterMediaUrl(externalHttps(rawMedia?.url));
  const thumbnailUrl = twitterMediaUrl(externalHttps(rawMedia?.thumbnail_url)) || mediaUrl;
  const result: LinkEmbed = {
    provider: 'fxtwitter',
    url: externalHttps(status.url),
    author: { name: embedText(author?.name, 160), handle: embedText(author?.screen_name, 80), avatarUrl: externalHttps(author?.avatar_url) },
    text: embedText(status.text),
    createdAt: embedText(status.created_at, 80),
    stats: { replies: embedCount(status.replies), reposts: embedCount(status.reposts), likes: embedCount(status.likes), views: embedCount(status.views) },
  };
  if (!result.url || !result.author.name || !result.author.handle) fail(502, 'Prévia indisponível no momento.');
  if (rawMedia && mediaUrl) result.media = {
    type: video ? 'video' : 'image', url: mediaUrl, thumbnailUrl,
    width: embedCount(rawMedia.width), height: embedCount(rawMedia.height),
  };
  return result;
}

const messageSQL = `
  SELECT m.*, u.username, u.display_name, u.avatar,
    a.id AS attachment_id, a.name AS attachment_name, a.mime AS attachment_mime, a.size AS attachment_size,
    rm.id AS reply_id, rm.user_id AS reply_user_id, rm.content AS reply_content,
    ru.display_name AS reply_display_name, ru.username AS reply_username
  FROM messages m
  JOIN users u ON u.id = m.user_id
  LEFT JOIN attachments a ON a.message_id = m.id
  LEFT JOIN messages rm ON rm.id = m.reply_to_id
  LEFT JOIN users ru ON ru.id = rm.user_id
`;

function reactionsFor(messageIds: number[]) {
  if (!messageIds.length) return new Map<number, { emoji: string; count: number; users: string[] }[]>();
  const placeholders = messageIds.map(() => '?').join(',');
  const rows = all<{ message_id: number; emoji: string; user_id: string }>(
    `SELECT message_id, emoji, user_id FROM message_reactions WHERE message_id IN (${placeholders}) ORDER BY created_at`,
    ...messageIds
  );
  const byMsg = new Map<number, Map<string, string[]>>();
  for (const r of rows) {
    let emojiMap = byMsg.get(r.message_id);
    if (!emojiMap) { emojiMap = new Map(); byMsg.set(r.message_id, emojiMap); }
    const list = emojiMap.get(r.emoji) || [];
    list.push(r.user_id);
    emojiMap.set(r.emoji, list);
  }
  const out = new Map<number, { emoji: string; count: number; users: string[] }[]>();
  for (const [msgId, emojiMap] of byMsg) {
    out.set(msgId, [...emojiMap.entries()].map(([emoji, users]) => ({ emoji, count: users.length, users })));
  }
  return out;
}

function hydrateMessages(rows: Record<string, any>[]) {
  const rxMap = reactionsFor(rows.map(r => Number(r.id)));
  return rows.map(r => {
    const reply_to = r.reply_id ? {
      id: r.reply_id,
      user_id: r.reply_user_id,
      display_name: r.reply_display_name,
      username: r.reply_username,
      content: String(r.reply_content || '').slice(0, 140),
    } : null;
    const { reply_id, reply_user_id, reply_content, reply_display_name, reply_username, ...rest } = r;
    return { ...rest, reply_to, reactions: rxMap.get(Number(r.id)) || [] };
  });
}

function hydrateMessage(idVal: number) {
  const row = one(`${messageSQL} WHERE m.id=?`, idVal);
  return row ? hydrateMessages([row])[0] : undefined;
}

export function createCommunity(app: Express) {
  const clients = new Set<Client>();
  const channelRadios = new Map<string, RadioState>();
  const embeds = new Map<string, { until: number; value: LinkEmbed }>();
  let uploadsInFlight = 0;
  const limits = new Map<string, { count: number; until: number }>();
  function limit(key: string, max: number, windowMs: number) {
    const now = Date.now();
    const entry = limits.get(key);
    if (!entry || entry.until < now) { limits.set(key, { count: 1, until: now + windowMs }); return; }
    if (++entry.count > max) fail(429, 'Muitas tentativas. Aguarde um pouco e tente novamente.');
  }
  function send(client: Client, value: unknown) {
    if (client.ws.readyState === WebSocket.OPEN) {
      if (client.ws.bufferedAmount > 1024 * 1024) { client.ws.close(1013, 'Slow connection'); return; }
      client.ws.send(JSON.stringify(value));
    }
  }
  function broadcast(serverId: string, value: Record<string, unknown>) {
    for (const client of clients) if (membership(client.session.user.id, serverId)) send(client, { ...value, serverId });
  }
  function notifyPresence(userId: string) {
    const online = [...clients].some(c => c.session.user.id === userId && c.ws.readyState === WebSocket.OPEN);
    for (const row of all('SELECT server_id FROM server_members WHERE user_id=?', userId))
      broadcast(row.server_id, { type: 'presence:update', userId, online });
  }
  async function leaveVoice(client: Client) {
    const voice = client.voice;
    if (!voice) return;
    client.voice = undefined;
    broadcast(voice.serverId, { type: 'voice:leave', userId: voice.userId, channelId: voice.channelId });
    if (![...clients].some(c => c.voice?.channelId === voice.channelId) && channelRadios.delete(voice.channelId)) {
      broadcast(voice.serverId, { type: 'radio:update', channelId: voice.channelId, radio: null });
    }
    if (rtc) {
      try { await rtc.removeParticipant(voice.channelId, voice.userId); }
      catch { /* disconnected participants may already have left the SFU */ }
    }
  }

  const api = express.Router();
  app.disable('x-powered-by');
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  api.use(express.json({ limit: '100kb' }));
  api.use((req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && (!originAllowed(req) || req.get('X-ResenhaCast') !== '1')) return next(new ApiError(403, 'Origem da solicitação inválida.'));
    next();
  });
  const route = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve().then(() => fn(req, res)).catch(next);
  };
  function newSession(req: Request, res: Response, userId: string) {
    const token = crypto.randomBytes(32).toString('hex');
    const existing = sessionOf(req);
    if (existing) {
      run('DELETE FROM sessions WHERE token_hash=?', existing.hash);
      for (const client of clients) if (client.session.hash === existing.hash) client.ws.close(4001, 'Session replaced');
    }
    run('INSERT INTO sessions VALUES (?,?,?)', digest(token), userId, Date.now() + SESSION_AGE);
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: SESSION_AGE, path: '/' });
  }

  api.post('/auth/register', route(async (req, res) => {
    limit(`auth:${req.socket.remoteAddress}`, 20, 15 * 60_000);
    const username = text(req.body?.username, 3, 24, 'Username').toLowerCase();
    const email = text(req.body?.email, 3, 254, 'Email').toLowerCase();
    const password = req.body?.password;
    if (!/^[a-z0-9_]+$/.test(username)) fail(400, 'Username aceita letras, números e underscore.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Email inválido.');
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) fail(400, 'Senha precisa ter de 8 a 128 caracteres.');
    if (one('SELECT id FROM users WHERE username=? OR email=?', username, email)) fail(409, 'Username ou email já cadastrado.');
    const hash = await hashPassword(password);
    if (one('SELECT id FROM users WHERE username=? OR email=?', username, email)) fail(409, 'Username ou email já cadastrado.');
    const userId = id();
    run('INSERT INTO users(id,username,email,display_name,password_hash,avatar,created_at) VALUES (?,?,?,?,?,?,?)', userId, username, email, username, hash, '', Date.now());
    newSession(req, res, userId);
    res.status(201).json({ user: { id: userId, username, email, display_name: username, avatar: '', bio: '', custom_status: '' } });
  }));

  api.post('/auth/login', route(async (req, res) => {
    limit(`auth:${req.socket.remoteAddress}`, 20, 15 * 60_000);
    const login = text(req.body?.login, 1, 254, 'Username ou email').toLowerCase();
    limit(`account:${digest(login)}`, 12, 15 * 60_000);
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length > 128) fail(400, 'Senha inválida.');
    const user = one('SELECT * FROM users WHERE username=? OR email=?', login, login);
    const valid = await verifyPassword(password, user?.password_hash || `scrypt$${'0'.repeat(32)}$${'0'.repeat(128)}`);
    if (!user || !valid) fail(401, 'Login ou senha incorretos.');
    newSession(req, res, user.id);
    res.json({ user: { ...publicUser(user as User), email: user.email } });
  }));

  api.use((req, res, next) => {
    const session = sessionOf(req);
    if (!session) return next(new ApiError(401, 'Entre na sua conta para continuar.'));
    res.locals.session = session;
    next();
  });
  const me = (res: Response): Session => res.locals.session;
  api.get('/auth/me', route((_req, res) => res.json({ user: me(res).user })));
  async function resolveEmbed(provider: 'youtube' | 'fxtwitter', id: string, userId: string) {
    const key = `${provider}:${id}`;
    const cached = embeds.get(key);
    if (cached && cached.until > Date.now()) return cached.value;
    limit(`embed:${userId}`, 40, 60_000);
    const value = provider === 'youtube' ? await youtubeEmbed(id) : await fxTwitterEmbed(id);
    embeds.set(key, { value, until: Date.now() + 10 * 60_000 });
    if (embeds.size > 500) for (const [oldKey, entry] of embeds) if (entry.until <= Date.now()) embeds.delete(oldKey);
    return value;
  }
  api.get('/embeds/fxtwitter/:id/media', route(async (req, res) => {
    const id = String(req.params.id);
    if (!/^\d{2,20}$/.test(id)) fail(400, 'Prévia inválida.');
    const embed = await resolveEmbed('fxtwitter', id, me(res).user.id);
    if (embed.provider !== 'fxtwitter' || embed.media?.type !== 'video' || !embed.media.url) fail(404, 'Vídeo indisponível.');
    const range = typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/.test(req.headers.range) ? req.headers.range : '';
    let upstream: globalThis.Response;
    try {
      upstream = await fetch(embed.media.url, { headers: range ? { Range: range } : undefined, signal: AbortSignal.timeout(20_000) });
    } catch { fail(502, 'Vídeo indisponível no momento.'); }
    if (![200, 206].includes(upstream.status) || !upstream.body || !upstream.headers.get('content-type')?.startsWith('video/')) fail(502, 'Vídeo indisponível no momento.');
    res.status(upstream.status);
    for (const header of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const value = upstream.headers.get(header);
      if (value) res.setHeader(header, value);
    }
    res.setHeader('Cache-Control', 'private, max-age=300');
    Readable.fromWeb(upstream.body as never).on('error', () => res.destroy()).pipe(res);
  }));
  api.get('/embeds/:provider/:id', route(async (req, res) => {
    const provider = String(req.params.provider);
    const id = String(req.params.id);
    const valid = provider === 'youtube' ? /^[A-Za-z0-9_-]{11}$/.test(id) : provider === 'fxtwitter' ? /^\d{2,20}$/.test(id) : false;
    if (!valid) fail(400, 'Prévia inválida.');
    const value = await resolveEmbed(provider as 'youtube' | 'fxtwitter', id, me(res).user.id);
    res.json({ embed: value });
  }));
  api.post('/auth/logout', route(async (_req, res) => {
    const session = me(res);
    run('DELETE FROM sessions WHERE token_hash=?', session.hash);
    for (const client of clients) if (client.session.hash === session.hash) { await leaveVoice(client); client.ws.close(4001, 'Logout'); }
    res.clearCookie(COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
    res.json({ ok: true });
  }));
  api.patch('/auth/me', route((req, res) => {
    const user = me(res).user;
    const name = text(req.body?.display_name, 1, 32, 'Nome');
    const avatar = req.body?.avatar === undefined ? user.avatar : image(req.body?.avatar);
    const bio = req.body?.bio === undefined ? user.bio : text(req.body?.bio, 0, 160, 'Bio');
    const customStatus = req.body?.custom_status === undefined ? user.custom_status : text(req.body?.custom_status, 0, 60, 'Status');
    run('UPDATE users SET display_name=?,avatar=?,bio=?,custom_status=? WHERE id=?', name, avatar, bio, customStatus, user.id);
    for (const c of clients) if (c.session.user.id === user.id) {
      c.session.user = { ...c.session.user, display_name: name, avatar, bio, custom_status: customStatus };
      if (c.voice) { c.voice.name = name; c.voice.avatar = avatar; broadcast(c.voice.serverId, { type: 'voice:update', voice: c.voice }); }
    }
    for (const row of all('SELECT server_id FROM server_members WHERE user_id=?', user.id))
      broadcast(row.server_id, { type: 'member:update', userId: user.id, member: { id: user.id, display_name: name, avatar, bio, custom_status: customStatus } });
    res.json({ user: { ...user, display_name: name, avatar, bio, custom_status: customStatus } });
  }));

  api.get('/servers', route((_req, res) => res.json({ servers: all('SELECT s.*,m.role FROM servers s JOIN server_members m ON m.server_id=s.id WHERE m.user_id=? ORDER BY m.joined_at,s.id', me(res).user.id) })));
  api.post('/servers', route((req, res) => {
    const userId = me(res).user.id;
    limit(`server:${userId}`, 10, 3600_000);
    const name = text(req.body?.name, 1, 60, 'Nome do servidor');
    const serverId = id();
    const icon = image(req.body?.icon);
    transaction(() => {
      run('INSERT INTO servers VALUES (?,?,?,?,?)', serverId, name, icon, userId, Date.now());
      run('INSERT INTO server_members VALUES (?,?,?,?)', serverId, userId, 'owner', Date.now());
      for (const [label, type, channelName] of [['CANAIS DE TEXTO', 'text', 'geral'], ['CANAIS DE VOZ', 'voice', 'Geral']]) {
        const categoryId = id();
        run('INSERT INTO categories VALUES (?,?,?,?)', categoryId, serverId, label, type === 'text' ? 0 : 1);
        run('INSERT INTO channels VALUES (?,?,?,?,?,?,?)', id(), serverId, categoryId, channelName, type, 0, Date.now());
      }
    });
    res.status(201).json({ server: one('SELECT * FROM servers WHERE id=?', serverId) });
  }));
  api.get('/servers/:id', route((req, res) => {
    const serverId = String(req.params.id);
    const role = member(me(res).user.id, serverId).role;
    const online = new Set([...clients].filter(c => c.ws.readyState === WebSocket.OPEN).map(c => c.session.user.id));
    res.json({ server: { ...one('SELECT * FROM servers WHERE id=?', serverId), role },
      categories: all('SELECT * FROM categories WHERE server_id=? ORDER BY position,rowid', serverId),
      channels: all('SELECT * FROM channels WHERE server_id=? ORDER BY position,rowid', serverId),
      members: all('SELECT u.id,u.username,u.display_name,u.avatar,u.bio,u.custom_status,m.role FROM server_members m JOIN users u ON u.id=m.user_id WHERE m.server_id=? ORDER BY m.role DESC,u.display_name', serverId).map(u => ({ ...u, online: online.has(u.id) })),
      voices: [...clients].flatMap(c => c.voice?.serverId === serverId ? [c.voice] : []) });
  }));
  api.patch('/servers/:id', route((req, res) => {
    const serverId = String(req.params.id); member(me(res).user.id, serverId, true);
    const name = text(req.body?.name, 1, 60, 'Nome');
    const existing = one('SELECT icon FROM servers WHERE id=?', serverId)!;
    const nextIcon = req.body.icon === undefined ? existing.icon : image(req.body.icon);
    run('UPDATE servers SET name=?,icon=? WHERE id=?', name, nextIcon, serverId);
    broadcast(serverId, { type: 'server:update', server: { id: serverId, name, icon: nextIcon } }); res.json({ ok: true });
  }));
  api.delete('/servers/:id/members/:userId', route(async (req, res) => {
    const serverId = String(req.params.id);
    const targetId = String(req.params.userId);
    const actorId = me(res).user.id;
    const srv = one('SELECT owner_id FROM servers WHERE id=?', serverId);
    if (!srv) fail(404, 'Servidor não encontrado.');
    if (targetId === srv.owner_id) fail(400, 'O owner não pode ser removido.');
    if (actorId !== targetId) member(actorId, serverId, true);
    else member(actorId, serverId);
    run('DELETE FROM server_members WHERE server_id=? AND user_id=?', serverId, targetId);
    for (const c of clients) if (c.session.user.id === targetId && c.voice?.serverId === serverId) {
      await leaveVoice(c); send(c, { type: 'voice:ended', reason: 'Você saiu do servidor.' });
    }
    broadcast(serverId, { type: 'member:leave', userId: targetId });
    res.json({ ok: true });
  }));

  api.post('/servers/:id/categories', route((req, res) => {
    const serverId = String(req.params.id); member(me(res).user.id, serverId, true);
    const name = text(req.body?.name, 1, 40, 'Categoria');
    const categoryId = id();
    const pos = Date.now();
    run('INSERT INTO categories VALUES (?,?,?,?)', categoryId, serverId, name, pos);
    const created = { id: categoryId, server_id: serverId, name, position: pos };
    broadcast(serverId, { type: 'category:create', category: created });
    res.status(201).json({ id: categoryId, category: created });
  }));
  api.patch('/categories/:id', route((req, res) => {
    const row = one('SELECT * FROM categories WHERE id=?', String(req.params.id));
    if (!row) fail(404, 'Categoria não encontrada.');
    member(me(res).user.id, row.server_id, true);
    const name = text(req.body?.name, 1, 40, 'Categoria');
    run('UPDATE categories SET name=? WHERE id=?', name, row.id);
    broadcast(row.server_id, { type: 'category:update', category: { ...row, name } });
    res.json({ ok: true });
  }));
  api.delete('/categories/:id', route((req, res) => {
    const row = one('SELECT * FROM categories WHERE id=?', String(req.params.id));
    if (!row) fail(404, 'Categoria não encontrada.');
    member(me(res).user.id, row.server_id, true);
    run('DELETE FROM categories WHERE id=?', row.id);
    broadcast(row.server_id, { type: 'category:delete', categoryId: row.id });
    res.json({ ok: true });
  }));

  api.post('/servers/:id/channels', route((req, res) => {
    const serverId = String(req.params.id); member(me(res).user.id, serverId, true);
    const name = text(req.body?.name, 1, 40, 'Canal');
    if (!['text','voice'].includes(req.body?.type)) fail(400, 'Tipo de canal inválido.');
    const categoryId = req.body.category_id || null;
    if (categoryId && !one('SELECT id FROM categories WHERE id=? AND server_id=?', String(categoryId), serverId)) fail(400, 'Categoria inválida.');
    const channelId = id();
    const now = Date.now();
    run('INSERT INTO channels VALUES (?,?,?,?,?,?,?)', channelId, serverId, categoryId, name, req.body.type, now, now);
    const created = { id: channelId, server_id: serverId, category_id: categoryId, name, type: req.body.type };
    broadcast(serverId, { type: 'channel:create', channel: created });
    res.status(201).json({ id: channelId, channel: created });
  }));
  api.patch('/channels/:id', route((req, res) => {
    const row = channel(me(res).user.id, String(req.params.id), true);
    const name = text(req.body?.name, 1, 40, 'Canal');
    run('UPDATE channels SET name=? WHERE id=?', name, row.id);
    broadcast(row.server_id, { type: 'channel:update', channel: { ...row, name } }); res.json({ ok: true });
  }));
  api.delete('/channels/:id', route(async (req, res) => {
    const row = channel(me(res).user.id, String(req.params.id), true);
    const files = all('SELECT a.id FROM attachments a JOIN messages m ON m.id=a.message_id WHERE m.channel_id=?', row.id);
    run('DELETE FROM channels WHERE id=?', row.id);
    removeUploads(files.map(file => file.id));
    for (const c of clients) if (c.voice?.channelId === row.id) { await leaveVoice(c); send(c, { type: 'voice:ended', reason: 'Canal excluído.' }); }
    broadcast(row.server_id, { type: 'channel:delete', channelId: row.id }); res.json({ ok: true });
  }));

  api.get('/servers/:id/invites', route((req, res) => {
    const serverId = String(req.params.id); member(me(res).user.id, serverId, true);
    const invites = all('SELECT code,created_at,expires_at FROM invites WHERE server_id=? AND expires_at>? ORDER BY created_at DESC', serverId, Date.now());
    res.json({ invites });
  }));
  api.post('/servers/:id/invites', route((req, res) => {
    const serverId = String(req.params.id); member(me(res).user.id, serverId, true);
    limit(`invite:${me(res).user.id}`, 20, 3600_000);
    const code = crypto.randomBytes(18).toString('base64url');
    const expires = Date.now() + 7 * 86400_000;
    run('INSERT INTO invites VALUES (?,?,?,?,?)', code, serverId, me(res).user.id, Date.now(), expires);
    res.status(201).json({ code, expires_at: expires });
  }));
  api.delete('/invites/:code', route((req, res) => {
    const row = one('SELECT * FROM invites WHERE code=?', String(req.params.code));
    if (!row) fail(404, 'Convite não encontrado.');
    member(me(res).user.id, row.server_id, true);
    run('DELETE FROM invites WHERE code=?', row.code);
    res.json({ ok: true });
  }));
  function invite(code: string) {
    const row = one('SELECT i.*,s.name,s.icon FROM invites i JOIN servers s ON s.id=i.server_id WHERE i.code=? AND i.expires_at>?', code, Date.now());
    if (!row) fail(404, 'Convite inválido ou expirado.');
    return row;
  }
  api.get('/invites/:code', route((req, res) => {
    const row = invite(String(req.params.code));
    res.json({ invite: { code: row.code, server_id: row.server_id, name: row.name, icon: row.icon, expires_at: row.expires_at } });
  }));
  api.post('/invites/:code/accept', route((req, res) => {
    const row = invite(String(req.params.code));
    const u = me(res).user;
    const inserted = run('INSERT OR IGNORE INTO server_members VALUES (?,?,?,?)', row.server_id, u.id, 'member', Date.now());
    if (inserted.changes) broadcast(row.server_id, { type: 'member:join', userId: u.id, member: { ...publicUser(u), role: 'member', online: true } });
    res.json({ serverId: row.server_id });
  }));

  api.get('/channels/:id/messages', route((req, res) => {
    const row = channel(me(res).user.id, String(req.params.id));
    if (row.type !== 'text') fail(400, 'Escolha um canal de texto.');
    const before = req.query.before === undefined ? Number.MAX_SAFE_INTEGER : Number(req.query.before);
    if (!Number.isSafeInteger(before) || before < 1) fail(400, 'Cursor inválido.');
    const rows = all(`${messageSQL} WHERE m.channel_id=? AND m.id<? ORDER BY m.id DESC LIMIT 51`, row.id, before);
    const hasMore = rows.length > 50;
    res.json({ messages: hydrateMessages(rows.slice(0, 50).reverse()), hasMore });
  }));

  api.get('/attachments/:id', route((req, res) => {
    const file = one('SELECT a.*,m.channel_id FROM attachments a JOIN messages m ON m.id=a.message_id WHERE a.id=?', String(req.params.id));
    if (!file) fail(404, 'Arquivo não encontrado.');
    channel(me(res).user.id, file.channel_id);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.type(file.mime);
    res.setHeader('Content-Disposition', `${file.mime==='application/octet-stream'||req.query.download==='1'?'attachment':'inline'}; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    res.sendFile(uploadPath(file.id), { dotfiles: 'allow', cacheControl: false }, error => { if (error && !res.headersSent) res.status(404).end(); });
  }));

  api.post('/channels/:id/attachments', route(async (req, res) => {
    const row = channel(me(res).user.id, String(req.params.id));
    if (row.type !== 'text') fail(400, 'Escolha um canal de texto.');
    if (req.get('Content-Type') !== 'application/octet-stream') fail(415, 'Envie o arquivo binário.');
    limit(`upload:${me(res).user.id}`, 12, 60_000);
    if (uploadsInFlight >= 4) fail(429, 'Há muitos envios. Tente novamente em instantes.');
    const name = text(req.query.name, 1, 180, 'Nome do arquivo').replace(/[\\/\x00-\x1f\x7f]/g, '_');
    const caption = req.query.caption === undefined ? '' : text(req.query.caption, 0, 4000, 'Legenda');
    const replyToRaw = req.query.reply_to_id ? Number(req.query.reply_to_id) : null;
    const replyToId = replyToRaw && Number.isSafeInteger(replyToRaw) && one('SELECT id FROM messages WHERE id=? AND channel_id=?', replyToRaw, row.id) ? replyToRaw : null;
    const size = Number(req.get('Content-Length'));
    if (!Number.isSafeInteger(size) || size < 1 || size > MAX_UPLOAD) fail(413, 'O arquivo deve ter até 25 MB.');
    uploadsInFlight++;
    try {
      const chunks: Buffer[] = []; let received = 0;
      for await (const chunk of req) {
        received += chunk.length;
        if (received > MAX_UPLOAD) fail(413, 'O arquivo deve ter até 25 MB.');
        chunks.push(Buffer.from(chunk));
      }
      if (received !== size) fail(400, 'Envio incompleto.');
      if (!sessionOf(req)) fail(401, 'Entre novamente para enviar.');
      channel(me(res).user.id, row.id);
      const total = one('SELECT coalesce(sum(size),0) AS size FROM attachments')!.size;
      const own = one('SELECT coalesce(sum(a.size),0) AS size FROM attachments a JOIN messages m ON m.id=a.message_id WHERE m.user_id=?', me(res).user.id)!.size;
      if (total + size > 2 * 1024 ** 3 || own + size > 250 * 1024 ** 2) fail(413, 'Limite de armazenamento atingido. Apague anexos antigos.');
      const bytes = Buffer.concat(chunks), fileId = id();
      fs.writeFileSync(uploadPath(fileId), bytes, { flag: 'wx', mode: 0o600 });
      let messageId: number;
      try {
        messageId = transaction(() => {
          const result = run('INSERT INTO messages(channel_id,user_id,content,created_at,reply_to_id) VALUES (?,?,?,?,?)', row.id, me(res).user.id, caption, Date.now(), replyToId);
          const value = Number(result.lastInsertRowid);
          run('INSERT INTO attachments VALUES (?,?,?,?,?)', fileId, value, name, mediaType(bytes), size);
          return value;
        });
      } catch (error) { removeUploads([fileId]); throw error; }
      const message = hydrateMessage(messageId);
      broadcast(row.server_id, { type: 'message:new', message }); res.status(201).json({ message });
    } finally { uploadsInFlight--; }
  }));

  api.post('/channels/:id/messages', route((req, res) => {
    const row = channel(me(res).user.id, String(req.params.id));
    if (row.type !== 'text') fail(400, 'Escolha um canal de texto.');
    limit(`chat:${me(res).user.id}`, 8, 3000);
    const content = text(req.body?.content, 1, 4000, 'Mensagem');
    const replyRaw = req.body?.reply_to_id == null ? null : Number(req.body.reply_to_id);
    let replyToId: number | null = null;
    if (replyRaw !== null) {
      if (!Number.isSafeInteger(replyRaw) || !one('SELECT id FROM messages WHERE id=? AND channel_id=?', replyRaw, row.id)) fail(400, 'Mensagem respondida inválida.');
      replyToId = replyRaw;
    }
    const result = run('INSERT INTO messages(channel_id,user_id,content,created_at,reply_to_id) VALUES (?,?,?,?,?)', row.id, me(res).user.id, content, Date.now(), replyToId);
    const message = hydrateMessage(Number(result.lastInsertRowid));
    broadcast(row.server_id, { type: 'message:new', message }); res.status(201).json({ message });
  }));

  api.post('/messages/:id/reactions', route((req, res) => {
    const msgId = Number(req.params.id);
    if (!Number.isSafeInteger(msgId)) fail(400, 'Mensagem inválida.');
    const message = one('SELECT * FROM messages WHERE id=?', msgId);
    if (!message) fail(404, 'Mensagem não encontrada.');
    const row = channel(me(res).user.id, message.channel_id);
    const emoji = text(req.body?.emoji, 1, 16, 'Emoji');
    limit(`msgreact:${me(res).user.id}`, 12, 5000);
    const existing = one('SELECT 1 FROM message_reactions WHERE message_id=? AND user_id=? AND emoji=?', msgId, me(res).user.id, emoji);
    if (existing) run('DELETE FROM message_reactions WHERE message_id=? AND user_id=? AND emoji=?', msgId, me(res).user.id, emoji);
    else run('INSERT INTO message_reactions VALUES (?,?,?,?)', msgId, me(res).user.id, emoji, Date.now());
    const reactions = reactionsFor([msgId]).get(msgId) || [];
    broadcast(row.server_id, { type: 'message:react', channelId: message.channel_id, messageId: msgId, reactions });
    res.json({ reactions });
  }));

  for (const method of ['patch', 'delete'] as const) api[method]('/messages/:id', route((req, res) => {
    const message = one('SELECT * FROM messages WHERE id=?', String(req.params.id));
    if (!message) fail(404, 'Mensagem não encontrada.');
    const row = channel(me(res).user.id, message.channel_id);
    if (message.user_id !== me(res).user.id) fail(403, 'Você só pode alterar suas mensagens.');
    if (method === 'patch') {
      const hasAttachment = !!one('SELECT id FROM attachments WHERE message_id=?', message.id);
      run('UPDATE messages SET content=?,edited_at=? WHERE id=?', text(req.body?.content, hasAttachment ? 0 : 1, 4000, 'Mensagem'), Date.now(), message.id);
      broadcast(row.server_id, { type: 'message:update', message: hydrateMessage(Number(message.id)) });
    } else {
      const file = one('SELECT id FROM attachments WHERE message_id=?', message.id);
      run('DELETE FROM messages WHERE id=?', message.id);
      if (file) removeUploads([file.id]);
      broadcast(row.server_id, { type: 'message:delete', channelId: message.channel_id, id: message.id });
    }
    res.json({ ok: true });
  }));

  api.use((_req, _res, next) => next(new ApiError(404, 'Rota não encontrada.')));
  api.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err instanceof ApiError ? err.status : err.type === 'entity.too.large' ? 413 : err instanceof SyntaxError ? 400 : 500;
    if (status === 500) console.error('[api]', err.code || err.name || 'Error');
    res.status(status).json({ error: status === 500 ? 'Não foi possível concluir a operação.' : status === 413 ? 'Arquivo muito grande.' : err.message });
  });
  app.use('/api', api);

  return {
    authenticated: (req: IncomingMessage) => !!sessionOf(req),
    stats: () => ({ rooms: new Set([...clients].flatMap(c => c.voice ? [c.voice.channelId] : [])).size, peers: [...clients].filter(c => c.voice).length }),
    attach(server: Server) {
      const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024,
        verifyClient: (info, done) => done(originAllowed(info.req) && !!sessionOf(info.req), 401, 'Authentication required') });
      wss.on('connection', (ws, req) => {
        const session = sessionOf(req);
        if (!session) { ws.close(4001); return; }
        const client: Client = { ws, session, alive: true, queue: Promise.resolve(), times: [] };
        clients.add(client);
        send(client, { type: 'ready', userId: session.user.id }); notifyPresence(session.user.id);
        ws.on('pong', () => { client.alive = true; });
        ws.on('error', () => {});
        ws.on('close', () => {
          clients.delete(client);
          client.queue = client.queue.finally(async () => { await leaveVoice(client); notifyPresence(session.user.id); });
        });
        ws.on('message', raw => {
          const now = Date.now(); client.times = client.times.filter(t => now - t < 1000);
          if (client.times.length >= 20) { ws.close(1008, 'Rate limit'); return; }
          client.times.push(now);
          client.queue = client.queue.then(async () => {
            if (ws.readyState !== WebSocket.OPEN) return;
            if (!one('SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?', session.hash, Date.now())) { ws.close(4001); return; }
            let msg: any;
            try { msg = JSON.parse(raw.toString()); } catch { fail(400, 'Mensagem inválida.'); }
            if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') fail(400, 'Mensagem inválida.');
            if (msg.type === 'typing:start') {
              const row = channel(session.user.id, text(msg.channelId, 1, 64, 'Canal'));
              if (row.type === 'text') {
                limit(`typing:${session.user.id}`, 6, 3000);
                broadcast(row.server_id, { type: 'typing', channelId: row.id, userId: session.user.id, displayName: session.user.display_name });
              }
            } else if (msg.type === 'voice:join') {
              const row = channel(session.user.id, text(msg.channelId, 1, 64, 'Canal'));
              if (row.type !== 'voice') fail(400, 'Escolha um canal de voz.');
              if (!rtc) fail(503, 'Servidor de mídia não configurado. Chat e servidores continuam disponíveis.');
              for (const other of clients) if (other !== client && other.session.user.id === session.user.id && other.voice) {
                await leaveVoice(other); send(other, { type: 'voice:ended', reason: 'Chamada aberta em outra aba.' });
              }
              await leaveVoice(client);
              const token = new AccessToken(LK_KEY, LK_SECRET, { identity: session.user.id, name: session.user.display_name, ttl: '10m' });
              token.addGrant({ room: row.id, roomJoin: true, canPublish: true, canSubscribe: true });
              const jwt = await token.toJwt();
              if (ws.readyState !== WebSocket.OPEN || !sessionOf(req)) return;
              channel(session.user.id, row.id);
              client.voice = { userId: session.user.id, channelId: row.id, serverId: row.server_id, name: session.user.display_name,
                avatar: session.user.avatar, mic: false, cam: false, screen: false, deafened: false, speaking: false, joinedAt: Date.now() };
              send(client, { type: 'voice:joined', channelId: row.id, serverId: row.server_id, channelName: row.name, lkUrl: LK_URL, lkToken: jwt, userId: session.user.id });
              broadcast(row.server_id, { type: 'voice:join', voice: client.voice });
              send(client, { type: 'voice:snapshot', voices: [...clients].flatMap(c => c.voice?.channelId === row.id ? [c.voice] : []) });
              const activeRadio = channelRadios.get(row.id) || null;
              if (activeRadio) send(client, { type: 'radio:update', channelId: row.id, radio: activeRadio });
            } else if (msg.type === 'voice:leave') { await leaveVoice(client); send(client, { type: 'voice:ended' }); }
            else if (msg.type === 'voice:update' && client.voice) {
              const v = client.voice;
              for (const key of ['mic','cam','screen','deafened','speaking'] as const) if (typeof msg[key] === 'boolean') v[key] = msg[key];
              broadcast(v.serverId, { type: 'voice:update', voice: v });
            } else if (msg.type === 'radio:set' && client.voice) {
              limit(`radio:${session.user.id}`, 10, 10_000);
              const streamUrl = typeof msg.streamUrl === 'string' ? msg.streamUrl.trim() : '';
              if (!streamUrl) {
                channelRadios.delete(client.voice.channelId);
                broadcast(client.voice.serverId, { type: 'radio:update', channelId: client.voice.channelId, radio: null });
              } else {
                if (streamUrl.length > 500 || !/^https:\/\/\S+$/i.test(streamUrl)) fail(400, 'URL da rádio inválida.');
                const stationName = text(msg.stationName, 1, 80, 'Estação');
                const favicon = typeof msg.favicon === 'string' && /^https:\/\/\S+$/i.test(msg.favicon.trim()) && msg.favicon.trim().length <= 500 ? msg.favicon.trim() : '';
                const radio: RadioState = {
                  channelId: client.voice.channelId,
                  serverId: client.voice.serverId,
                  stationName,
                  streamUrl,
                  favicon,
                  startedBy: session.user.id,
                  startedByName: session.user.display_name,
                  updatedAt: Date.now(),
                };
                channelRadios.set(client.voice.channelId, radio);
                broadcast(client.voice.serverId, { type: 'radio:update', channelId: client.voice.channelId, radio });
              }
            } else if (msg.type === 'reaction' && client.voice) {
              limit(`reaction:${session.user.id}`, 2, 1000);
              if (!['❤️','😂','🔥','👏','👍','😮','🎉','💀','🤣'].includes(msg.emoji)) fail(400, 'Reação inválida.');
              broadcast(client.voice.serverId, { type: 'reaction', userId: session.user.id, channelId: client.voice.channelId, emoji: msg.emoji });
            }
          }).catch(error => send(client, { type: 'error', message: error instanceof ApiError ? error.message : 'Falha na conexão de voz.' }));
        });
      });
      const timer = setInterval(() => {
        run('DELETE FROM sessions WHERE expires_at<?', Date.now());
        for (const [key, value] of limits) if (value.until < Date.now()) limits.delete(key);
        for (const client of clients) {
          if (!client.alive || !one('SELECT user_id FROM sessions WHERE token_hash=?', client.session.hash)) { client.ws.terminate(); continue; }
          client.alive = false; client.ws.ping();
        }
      }, 30_000);
      timer.unref(); wss.on('close', () => clearInterval(timer));
    }
  };
}
