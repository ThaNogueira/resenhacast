import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { MAX_UPLOAD, mediaType, uploadPath, removeUploads } from './uploads.js';
import type { IncomingMessage, Server } from 'node:http';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { all, db, one, run, transaction, databasePath } from './database.js';
import { createMusic } from './music.js';
import { createCinema } from './cinema.js';
import { queryRadioStations } from './radio.js';
import { attachCartinhaRoutes, type CartinhaPublicProfile } from './cartinha.js';
import { StreamRegistry, parseStreamKey, parseThumbDataUrl, MAX_THUMB_BYTES, type StreamViewer } from './streamState.js';

export type DiscordParticipantLive = {
  userId: string;
  username: string;
  displayName: string;
  avatar: string;
  mic: boolean;
  cam: boolean;
  screen: boolean;
  screenLabel: string;
  deafened: boolean;
  speaking: boolean;
  joinedAt: number;
  gameActivity: { name: string; details?: string; startedAt: number; iconUrl?: string } | null;
  viewers: StreamViewer[];
  hasThumb: boolean;
  thumbUpdatedAt: number;
};

export type DiscordChannelLiveState = {
  server: { id: string; name: string; icon: string };
  channel: { id: string; name: string };
  participants: DiscordParticipantLive[];
  cinemaActive: boolean;
  cinemaTitle: string;
  radioStation: string;
};

export type DiscordBridgeEvent =
  | { type: 'channel-update'; serverId: string; channelId?: string; reason: string; userId?: string }
  | { type: 'share-claim'; sessionId: string; serverId: string; channelId: string; userId: string }
  | { type: 'user-linked'; discordUserId: string; resenhaUserId: string; guildId?: string };

export interface DiscordBridge {
  getChannelLiveState(serverId: string, channelId: string): DiscordChannelLiveState | null;
  getStreamThumb(channelId: string, userId: string): { mime: string; data: Buffer; updatedAt: number } | null;
  resolveMediaBuffer(value: string): Buffer | null;
  getActivityIconBuffer(iconUrl?: string): Buffer | null;
  listUserServersWithVoiceChannels(resenhaUserId: string): Array<{
    id: string;
    name: string;
    icon: string;
    channels: Array<{ id: string; name: string }>;
  }>;
  isMember(resenhaUserId: string, serverId: string): boolean;
  getUserSummary(resenhaUserId: string): { id: string; username: string; displayName: string; avatar: string } | null;
  cartinha: {
    getLinkedNickname(userId: string): string | null;
    lookupPublic(rawNickname: string, fresh?: boolean): Promise<{ profile: CartinhaPublicProfile; assets: Record<string, string> }>;
    getAssetBuffer(nickname: string, playerKey: string, assetHash: string): Promise<Buffer | null>;
  };
  subscribe(listener: (event: DiscordBridgeEvent) => void): () => void;
  setShareSessionResolver(fn: (sessionId: string) => { serverId: string; channelId: string; streamerUserId: string } | null): void;
}
import {
  attachServerExtras, canManageExpressions, hasPerm, indexGifBytes, isBannedFromServer,
  logAudit, memberRoleIdsMap, PERM, serverRolesList, userPermissions,
} from './serverExtras.js';
import { isAllowedGifUrl } from './gifSources.js';

type PresencePreference = 'online' | 'idle' | 'dnd' | 'invisible';
type PresenceStatus = 'online' | 'idle' | 'dnd' | 'offline';
type NameStyleFont = 'default' | 'pixel' | 'cyber' | 'serif' | 'bubble' | 'marker' | 'gothic' | 'cursive' | 'glitch' | 'stencil' | 'comic' | 'mono';
type NameStyleEffect = 'solid' | 'gradient' | 'neon' | 'toon' | 'pop' | 'gummy' | 'prism' | 'gold' | 'fire' | 'ice' | 'glitch' | 'chrome' | 'holo' | 'emboss';
type ProfileSurface = 'dark' | 'tinted' | 'light';
type UserCosmetics = {
  avatar_deco?: string;
  profile_effect?: string;
  nameplate?: string;
  name_font?: NameStyleFont;
  name_effect?: NameStyleEffect;
  name_color_a?: string;
  name_color_b?: string;
  profile_color_b?: string;
  profile_surface?: ProfileSurface;
};
type User = {
  id: string; username: string; display_name: string; email: string; avatar: string; bio: string; custom_status: string;
  banner: string; pronouns: string; profile_color: string; profile_tag: string;
  cosmetics?: string | UserCosmetics; presence_status?: string; created_at: number; server_tag_id?: string | null;
};
type Session = { user: User; hash: string; expires: number };
type GameActivity = {
  kind: 'game';
  name: string;
  details?: string;
  startedAt: number;
  iconUrl?: string;
  steamAppId?: string;
  extraCount?: number;
};
type Voice = { userId: string; channelId: string; serverId: string; name: string; avatar: string;
  mic: boolean; cam: boolean; screen: boolean; screenLabel?: string; deafened: boolean; speaking: boolean; joinedAt: number };
type RadioState = { channelId: string; serverId: string; stationName: string; streamUrl: string;
  favicon: string; startedBy: string; startedByName: string; updatedAt: number };
type Client = { ws: WebSocket; clientId: string; session: Session; alive: boolean; voice?: Voice; activity?: GameActivity | null; activityUpdatedAt?: number; queue: Promise<void>; times: number[] };
type LinkEmbed =
  | { provider: 'youtube'; title: string; author: string; thumbnailUrl: string }
  | { provider: 'fxtwitter'; url: string; author: { name: string; handle: string; avatarUrl: string }; text: string; createdAt: string; stats: { replies: number; reposts: number; likes: number; views: number }; media?: { type: 'video' | 'image'; url: string; thumbnailUrl: string; width: number; height: number } }
  | { provider: 'instagram'; url: string; author: { name: string; handle: string; avatarUrl: string }; text: string; createdAt: string; stats: { comments: number; likes: number }; media: { url: string; thumbnailUrl: string; width: number; height: number } }
  | { provider: 'facebook'; width: number; height: number };

const COOKIE = 'resenhacast_session';
const OAUTH_COOKIE = 'resenhacast_oauth';
const SESSION_AGE = 30 * 86400_000;
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID?.trim() || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';
const LK_URL = process.env.LIVEKIT_URL || '';
const LK_KEY = process.env.LIVEKIT_API_KEY || '';
const LK_SECRET = process.env.LIVEKIT_API_SECRET || '';
const rtc = LK_URL && LK_KEY && LK_SECRET
  ? new RoomServiceClient(LK_URL.replace(/^ws/, 'http'), LK_KEY, LK_SECRET) : null;
const digest = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
const id = () => crypto.randomUUID();
function serverTagOf(userId: string, tagServerId?: string | null) {
  const sid = tagServerId === undefined ? one('SELECT server_tag_id FROM users WHERE id=?', userId)?.server_tag_id : tagServerId;
  if (!sid) return null;
  const row = one('SELECT s.id,s.name,s.tag_text,s.tag_icon,s.tag_color FROM servers s JOIN server_members m ON m.server_id=s.id AND m.user_id=? WHERE s.id=? AND s.tag_text<>\'\'', userId, sid);
  return row ? { server_id: row.id, server_name: row.name, text: row.tag_text, icon: row.tag_icon || '', color: row.tag_color || '' } : null;
}
const COSMETIC_SLUGS = new Set([
  // Curated & Shape-Adaptive Avatar decorations
  'sakura', 'sakura-void', 'cyber', 'crimson-cyber', 'inferno', 'blue-fire',
  'celestial', 'arcane', 'emerald-arcane', 'kitsune', 'gold-kitsune',
  'frost', 'rose-crystal', 'arcade',
  'souls-ember', 'elden-grace', 'hollow-void', 'nordic-runes', 'nether-portal',
  'radiant-shard', 'mecha-eva', 'phantom-velvet',
  'hextech', 'star-guardian', 'shadow-isles', 'black-hole', 'noxus',
  'plasma', 'aurora', 'crimson-thorn', 'void-halo', 'golden-laurel',
  'frost-crystal', 'starlight', 'toxic-hazard', 'synthwave', 'pixel-heart', 'solar-flare', 'void',
  // Animated Sprite & VFX Profile effects
  'sakura-petals', 'abyssal-blossom', 'crimson-petals',
  'cyber-scan', 'dragon-storm', 'toxic-cyber', 'crimson-cyber-fx',
  'black-hole-vortex', 'souls-ash', 'hextech-surge',
  'elden-grace-fx', 'hollow-void-fx', 'nordic-bifrost-fx', 'nether-portal-fx',
  'stardust', 'flame-embers', 'aurora-mist', 'matrix-rain',
  'electric-arc', 'frost-drift', 'void-ripples', 'petal-storm', 'kitsune-wisps', 'arcane-sigil', 'pixel-rush',
  // Panoramic Animated Nameplates
  'sakura-mist', 'sakura-void-plate', 'kitsune-shrine', 'cyber-rain', 'emerald-cyber', 'crimson-cyber-plate',
  'magma-core', 'blue-fire-plate', 'violet-nebula', 'frost-glass', 'golden-supernova', 'synth-horizon',
  'souls-bonfire', 'elden-grace-plate', 'hollow-void-plate', 'nordic-bifrost-plate', 'nether-portal-plate',
  'hextech-vault', 'black-hole-horizon', 'star-guardian-sky', 'shadow-isles-mist',
  'emerald-grid', 'midnight-stars', 'toxic-pulse', 'royal-velvet', 'gold-circuit',
  'arcane-tome', 'crimson-roses', 'arcade-neon', 'supernova',
]);
const NAME_FONTS: readonly NameStyleFont[] = ['default', 'pixel', 'cyber', 'serif', 'bubble', 'marker', 'gothic', 'cursive', 'glitch', 'stencil', 'comic', 'mono'];
const NAME_EFFECTS: readonly NameStyleEffect[] = ['solid', 'gradient', 'neon', 'toon', 'pop', 'gummy', 'prism', 'gold', 'fire', 'ice', 'glitch', 'chrome', 'holo', 'emboss'];
const PROFILE_SURFACES: readonly ProfileSurface[] = ['dark', 'tinted', 'light'];
const PRESENCE_PREFS: readonly PresencePreference[] = ['online', 'idle', 'dnd', 'invisible'];
const FORGE_RE = /^forge:[a-z0-9-]{2,16}:#[0-9a-fA-F]{6}:#[0-9a-fA-F]{6}$/;

// Vite serve client/public em desenvolvimento e copia os mesmos PNGs para server/public no build.
const frameDir = ['../public/', '../../client/public/']
  .map(root => new URL(root + 'cosmetics/molduras-discord/', import.meta.url))
  .find(dir => fs.existsSync(dir));
const discordFrames = new Set(frameDir ? fs.readdirSync(frameDir, { withFileTypes: true })
  .filter(entry => entry.isFile() && /^[a-z0-9_-]+\.png$/.test(entry.name))
  .map(entry => 'discord-' + entry.name.slice(0, -4)) : []);

// Media lives beside SQLite, never in the public static directory.
const effectDir = path.join(path.dirname(databasePath), 'profile-effects');
const effectIds = new Set(fs.existsSync(effectDir) ? fs.readdirSync(effectDir, { withFileTypes: true })
  .filter(f => f.isFile() && /^fx-[a-f0-9]{16}\.png$/.test(f.name))
  .map(f => f.name.slice(0, -4))
  .filter(id => fs.existsSync(path.join(effectDir, id + '.webp'))) : []);

function validCosmetic(value: unknown, slot: 'avatar_deco' | 'profile_effect' | 'nameplate') {
  return typeof value === 'string' && (COSMETIC_SLUGS.has(value) || FORGE_RE.test(value) ||
    (slot === 'avatar_deco' && discordFrames.has(value)) || (slot === 'profile_effect' && effectIds.has(value)));
}

function parseCosmetics(raw: unknown): UserCosmetics {
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed as Record<string, unknown>;
    } catch { obj = null; }
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return {};
  const out: UserCosmetics = {};
  if (validCosmetic(obj.avatar_deco, 'avatar_deco')) out.avatar_deco = String(obj.avatar_deco).toLowerCase();
  if (validCosmetic(obj.profile_effect, 'profile_effect')) out.profile_effect = String(obj.profile_effect).toLowerCase();
  if (validCosmetic(obj.nameplate, 'nameplate')) out.nameplate = String(obj.nameplate).toLowerCase();
  if (typeof obj.name_font === 'string' && NAME_FONTS.includes(obj.name_font as NameStyleFont) && obj.name_font !== 'default') {
    out.name_font = obj.name_font as NameStyleFont;
  }
  if (typeof obj.name_effect === 'string' && NAME_EFFECTS.includes(obj.name_effect as NameStyleEffect) && obj.name_effect !== 'solid') {
    out.name_effect = obj.name_effect as NameStyleEffect;
  }
  if (typeof obj.name_color_a === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.name_color_a)) out.name_color_a = obj.name_color_a.toLowerCase();
  if (typeof obj.name_color_b === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.name_color_b)) out.name_color_b = obj.name_color_b.toLowerCase();
  if (typeof obj.profile_color_b === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.profile_color_b)) out.profile_color_b = obj.profile_color_b.toLowerCase();
  if (typeof obj.profile_surface === 'string' && PROFILE_SURFACES.includes(obj.profile_surface as ProfileSurface) && obj.profile_surface !== 'dark') {
    out.profile_surface = obj.profile_surface as ProfileSurface;
  }
  return out;
}

function sanitizeCosmetics(raw: unknown): UserCosmetics {
  if (raw == null || raw === '') return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) fail(400, 'Cosméticos inválidos.');
  const obj = raw as Record<string, unknown>;
  const out: UserCosmetics = {};
  const checkSlugOrForge = (key: 'avatar_deco' | 'profile_effect' | 'nameplate', label: string) => {
    const val = obj[key];
    if (val === undefined || val === null || val === '') return;
    if (typeof val !== 'string') fail(400, `${label} inválido.`);
    const clean = val.trim().toLowerCase();
    if (!validCosmetic(clean, key)) fail(400, `${label} inválido.`);
    out[key] = clean;
  };
  checkSlugOrForge('avatar_deco', 'Decoração de avatar');
  checkSlugOrForge('profile_effect', 'Efeito de perfil');
  checkSlugOrForge('nameplate', 'Placa de identificação');

  if (obj.name_font !== undefined && obj.name_font !== '') {
    if (typeof obj.name_font !== 'string' || !NAME_FONTS.includes(obj.name_font as NameStyleFont)) fail(400, 'Fonte do nome inválida.');
    if (obj.name_font !== 'default') out.name_font = obj.name_font as NameStyleFont;
  }
  if (obj.name_effect !== undefined && obj.name_effect !== '') {
    if (typeof obj.name_effect !== 'string' || !NAME_EFFECTS.includes(obj.name_effect as NameStyleEffect)) fail(400, 'Efeito do nome inválido.');
    if (obj.name_effect !== 'solid') out.name_effect = obj.name_effect as NameStyleEffect;
  }
  for (const cKey of ['name_color_a', 'name_color_b', 'profile_color_b'] as const) {
    const val = obj[cKey];
    if (val === undefined || val === null || val === '') continue;
    const clean = hexColor(val);
    if (clean) out[cKey] = clean;
  }
  if (obj.profile_surface !== undefined && obj.profile_surface !== '') {
    if (typeof obj.profile_surface !== 'string' || !PROFILE_SURFACES.includes(obj.profile_surface as ProfileSurface)) fail(400, 'Estilo de cartão inválido.');
    if (obj.profile_surface !== 'dark') out.profile_surface = obj.profile_surface as ProfileSurface;
  }
  return out;
}

function parsePresencePreference(raw: unknown): PresencePreference {
  if (typeof raw === 'string' && PRESENCE_PREFS.includes(raw as PresencePreference)) return raw as PresencePreference;
  return 'online';
}

function validatePresencePreference(raw: unknown): PresencePreference {
  if (typeof raw !== 'string' || !PRESENCE_PREFS.includes(raw as PresencePreference)) fail(400, 'Status de presença inválido.');
  return raw as PresencePreference;
}

const selfFields = (u: User) => ({
  id: u.id, username: u.username, email: u.email, display_name: u.display_name, avatar: u.avatar || '',
  bio: u.bio || '', custom_status: u.custom_status || '', banner: u.banner || '',
  pronouns: u.pronouns || '', profile_color: u.profile_color || '', profile_tag: u.profile_tag || '',
  cosmetics: parseCosmetics(u.cosmetics),
  presence_status: parsePresencePreference(u.presence_status),
  server_tag_id: u.server_tag_id ?? null,
  created_at: Number(u.created_at || 0),
  server_tag: serverTagOf(u.id, u.server_tag_id),
});

class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
function fail(status: number, message: string): never { throw new ApiError(status, message); }
function text(value: unknown, min: number, max: number, field: string): string {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) fail(400, `${field}: use de ${min} a ${max} caracteres.`);
  return value.trim();
}
function singleLineText(value: unknown, min: number, max: number, field: string): string {
  const clean = text(value, min, max, field);
  if (/[\r\n\x00-\x1f\x7f]/.test(clean)) fail(400, `${field}: use apenas uma linha.`);
  return clean;
}
function isInternalMediaPath(value: string): boolean {
  return /^\/api\/(user-media|gifs\/file)\/[0-9a-f-]{36}$/i.test(value);
}
function image(value: unknown): string {
  if (value === '' || value == null) return '';
  if (typeof value === 'string') {
    if (isInternalMediaPath(value) || isAllowedGifUrl(value)) return value;
    if (value.length <= 60_000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return value;
    if (value.length <= 250_000 && /^data:image\/gif;base64,[A-Za-z0-9+/=]+$/.test(value)) return value;
  }
  return fail(400, 'Use uma imagem JPG, PNG, WebP ou GIF.');
}
function bannerValue(value: unknown): string {
  if (value === '' || value == null) return '';
  if (typeof value === 'string') {
    if (/^preset:[a-z0-9-]{1,24}$/.test(value)) return value;
    if (isInternalMediaPath(value) || isAllowedGifUrl(value)) return value;
    if (value.length <= 180_000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return value;
    if (value.length <= 250_000 && /^data:image\/gif;base64,[A-Za-z0-9+/=]+$/.test(value)) return value;
  }
  return fail(400, 'Banner inválido: use uma imagem JPG, PNG, WebP, GIF ou um modelo.');
}
function parseJsonStringArray(raw: unknown, max: number): string[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, max);
  } catch {
    return [];
  }
}
function hexColor(value: unknown): string {
  if (value === '' || value == null) return '';
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())) return value.trim().toLowerCase();
  return fail(400, 'Cor do perfil inválida.');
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
  const row = one('SELECT u.id,u.username,u.email,u.display_name,u.avatar,u.bio,u.custom_status,u.banner,u.pronouns,u.profile_color,u.profile_tag,u.cosmetics,u.presence_status,u.server_tag_id,u.created_at,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?', hash, Date.now());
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
function dmParticipant(userId: string, threadId: string) {
  const row = one('SELECT * FROM dm_threads WHERE id=?', threadId);
  if (!row) fail(404, 'Conversa não encontrada.');
  if (row.user1_id !== userId && row.user2_id !== userId) fail(403, 'Sem permissão para esta conversa.');
  return row;
}
function isBlockedEitherWay(a: string, b: string) {
  return !!one("SELECT 1 FROM friendships WHERE ((user_id=? AND friend_id=?) OR (user_id=? AND friend_id=?)) AND status='blocked'", a, b, b, a);
}
function canInteractWithUser(viewerId: string, targetId: string) {
  if (viewerId === targetId) return true;
  if (one('SELECT 1 FROM server_members m1 JOIN server_members m2 ON m1.server_id=m2.server_id WHERE m1.user_id=? AND m2.user_id=? LIMIT 1', viewerId, targetId)) return true;
  if (one('SELECT 1 FROM friendships WHERE (user_id=? AND friend_id=?) OR (user_id=? AND friend_id=?) LIMIT 1', viewerId, targetId, targetId, viewerId)) return true;
  const [u1, u2] = viewerId < targetId ? [viewerId, targetId] : [targetId, viewerId];
  return !!one('SELECT 1 FROM dm_threads WHERE user1_id=? AND user2_id=? LIMIT 1', u1, u2);
}
function relationshipBetween(viewerId: string, targetId: string) {
  if (viewerId === targetId) return { status: 'self' as const, friends_since: null as number | null };
  if (one("SELECT 1 FROM friendships WHERE user_id=? AND friend_id=? AND status='blocked'", viewerId, targetId)) return { status: 'blocked_by_me' as const, friends_since: null };
  if (one("SELECT 1 FROM friendships WHERE user_id=? AND friend_id=? AND status='blocked'", targetId, viewerId)) return { status: 'blocked_me' as const, friends_since: null };
  const accepted = one("SELECT accepted_at FROM friendships WHERE user_id=? AND friend_id=? AND status='accepted'", viewerId, targetId);
  if (accepted) return { status: 'friends' as const, friends_since: accepted.accepted_at ? Number(accepted.accepted_at) : null };
  if (one("SELECT 1 FROM friendships WHERE user_id=? AND friend_id=? AND status='pending'", viewerId, targetId)) return { status: 'pending_outgoing' as const, friends_since: null };
  if (one("SELECT 1 FROM friendships WHERE user_id=? AND friend_id=? AND status='pending'", targetId, viewerId)) return { status: 'pending_incoming' as const, friends_since: null };
  return { status: 'none' as const, friends_since: null };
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
function ogInstagramUrl(value: string, id: string, kind: 'media' | 'image' | 'avatar') {
  try {
    const url = new URL(value);
    if (url.origin !== 'https://oginstagram.com' || url.username || url.password) return '';
    const path = kind === 'avatar' ? `/offload/${id}/avatar` : `/offload/${id}/1`;
    return url.pathname === path ? url.href : '';
  } catch { return ''; }
}
function embedText(value: unknown, max = 1_500) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max) : '';
}
function embedCount(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.min(Math.floor(value), 9_999_999_999) : 0;
}
function countText(value: string) {
  const digits = value.replace(/[^\d]/g, '');
  return digits ? embedCount(Number(digits)) : 0;
}
function htmlEntity(value: string) {
  return value.replace(/&(?:#x([0-9a-f]+)|#(\d+)|amp|quot|apos|lt|gt);/gi, (_match, hex, decimal) => {
    if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
    if (decimal) return String.fromCodePoint(Number.parseInt(decimal, 10));
    const named: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>' };
    return named[_match.toLowerCase()] || _match;
  });
}
function htmlAttribute(tag: string, name: string) {
  for (const attr of tag.matchAll(/\s+([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g)) {
    if (attr[1].toLowerCase() === name) return htmlEntity(attr[2] ?? attr[3] ?? attr[4] ?? '');
  }
  return '';
}
function htmlMeta(html: string, name: string) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const key = htmlAttribute(tag, 'property') || htmlAttribute(tag, 'name');
    if (key.toLowerCase() === name.toLowerCase()) return htmlAttribute(tag, 'content');
  }
  return '';
}
function htmlLink(html: string, rel: string) {
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    if (htmlAttribute(tag, 'rel').toLowerCase() === rel.toLowerCase()) return htmlAttribute(tag, 'href');
  }
  return '';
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
async function instagramEmbed(id: string): Promise<LinkEmbed> {
  let response: globalThis.Response;
  try {
    response = await fetch(`https://oginstagram.com/reel/${id}/`, {
      headers: { Accept: 'text/html', 'User-Agent': 'ResenhaCast/1.0 (+https://app.resenhacast.online)' },
      redirect: 'error', signal: AbortSignal.timeout(10_000),
    });
  } catch { fail(502, 'Prévia do Instagram indisponível no momento.'); }
  if (!response!.ok || !response!.headers.get('content-type')?.includes('text/html')) fail(404, 'Reel não encontrado ou indisponível.');
  const html = await response!.text();
  if (html.length > 2_000_000) fail(502, 'Prévia do Instagram indisponível no momento.');
  const canonical = externalHttps(htmlMeta(html, 'og:url'));
  const videoUrl = ogInstagramUrl(htmlMeta(html, 'og:video'), id, 'media');
  const title = embedText(htmlMeta(html, 'og:title'), 160);
  const handle = embedText(htmlMeta(html, 'twitter:creator').replace(/^@/, ''), 80);
  const description = embedText(htmlMeta(html, 'og:description'));
  const stats = description.match(/❤️\s*([^\s]+)\s+💬\s*([^\s]+)/);
  const name = title.replace(/\s*\(@[^)]+\)\s*$/, '').trim();
  if (!videoUrl || !name || !handle || canonical.replace(/\/$/, '') !== `https://www.instagram.com/reel/${id}`) fail(502, 'Prévia do Instagram indisponível no momento.');
  return {
    provider: 'instagram', url: canonical,
    author: { name, handle, avatarUrl: ogInstagramUrl(htmlLink(html, 'apple-touch-icon'), id, 'avatar') },
    text: description.replace(/^❤️\s*[^\s]+\s+💬\s*[^\n]+\n*/, '').trim(),
    createdAt: embedText(htmlMeta(html, 'article:published_time'), 80),
    stats: { likes: countText(stats?.[1] || ''), comments: countText(stats?.[2] || '') },
    media: {
      url: videoUrl,
      thumbnailUrl: ogInstagramUrl(htmlMeta(html, 'og:image'), id, 'image'),
      width: embedCount(Number(htmlMeta(html, 'og:video:width'))),
      height: embedCount(Number(htmlMeta(html, 'og:video:height'))),
    },
  };
}
function imageDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    const width = buf.readUInt32BE(16), height = buf.readUInt32BE(20);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker === 0xff) { i++; continue; }
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3) {
        const height = buf.readUInt16BE(i + 5), width = buf.readUInt16BE(i + 7);
        return width > 0 && height > 0 ? { width, height } : null;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      const segLen = buf.readUInt16BE(i + 2);
      if (segLen < 2) break;
      i += 2 + segLen;
    }
  }
  if (buf.length >= 30 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    const chunk = buf.subarray(12, 16).toString('ascii');
    if (chunk === 'VP8X') {
      const width = 1 + buf.readUIntLE(24, 3), height = 1 + buf.readUIntLE(27, 3);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (chunk === 'VP8 ' && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
      const width = buf.readUInt16LE(26) & 0x3fff, height = buf.readUInt16LE(28) & 0x3fff;
      return width > 0 && height > 0 ? { width, height } : null;
    }
  }
  return null;
}
async function facebookEmbed(id: string): Promise<LinkEmbed> {
  const ua = 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)';
  let html = '';
  for (const target of [`https://www.facebook.com/reel/${id}`, `https://www.facebook.com/watch/?v=${id}`]) {
    try {
      const response = await fetch(target, { headers: { 'User-Agent': ua, Accept: 'text/html' }, signal: AbortSignal.timeout(7_000) });
      if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
        const body = await response.text();
        if (body.length <= 2_500_000) { html = body; break; }
      }
    } catch { /* try next */ }
  }
  if (!html) fail(502, 'Prévia do Facebook indisponível no momento.');
  const metaW = embedCount(Number(htmlMeta(html, 'og:video:width') || htmlMeta(html, 'og:image:width')));
  const metaH = embedCount(Number(htmlMeta(html, 'og:video:height') || htmlMeta(html, 'og:image:height')));
  if (metaW > 0 && metaH > 0) return { provider: 'facebook', width: metaW, height: metaH };
  const imgUrl = externalHttps(htmlMeta(html, 'og:image'));
  let imgHost = '';
  try { imgHost = imgUrl ? new URL(imgUrl).hostname.toLowerCase() : ''; } catch { imgHost = ''; }
  if (!imgUrl || (!imgHost.endsWith('.fbcdn.net') && !imgHost.endsWith('.facebook.com'))) {
    fail(502, 'Prévia do Facebook indisponível no momento.');
  }
  let dims: { width: number; height: number } | null = null;
  try {
    const imgRes = await fetch(imgUrl, { signal: AbortSignal.timeout(6_000) });
    if (imgRes.ok) {
      const buf = Buffer.from(await imgRes.arrayBuffer());
      if (buf.length <= 2_000_000) dims = imageDimensions(buf);
    }
  } catch { /* ignore */ }
  if (!dims) fail(502, 'Prévia do Facebook indisponível no momento.');
  return { provider: 'facebook', width: dims.width, height: dims.height };
}

const messageSQL = `
  SELECT m.*, u.username, u.display_name, u.avatar, u.profile_tag, u.cosmetics AS user_cosmetics,
    a.id AS attachment_id, a.name AS attachment_name, a.mime AS attachment_mime, a.size AS attachment_size, COALESCE(a.spoiler, 0) AS attachment_spoiler,
    rm.id AS reply_id, rm.user_id AS reply_user_id, rm.content AS reply_content,
    ru.display_name AS reply_display_name, ru.username AS reply_username
  FROM messages m
  JOIN users u ON u.id = m.user_id
  LEFT JOIN attachments a ON a.message_id = m.id
  LEFT JOIN messages rm ON rm.id = m.reply_to_id
  LEFT JOIN users ru ON ru.id = rm.user_id
`;
const dmMessageSQL = `
  SELECT m.*, u.username, u.display_name, u.avatar, u.profile_tag, u.cosmetics AS user_cosmetics,
    a.id AS attachment_id, a.name AS attachment_name, a.mime AS attachment_mime, a.size AS attachment_size, COALESCE(a.spoiler, 0) AS attachment_spoiler,
    rm.id AS reply_id, rm.user_id AS reply_user_id, rm.content AS reply_content,
    ru.display_name AS reply_display_name, ru.username AS reply_username
  FROM dm_messages m
  JOIN users u ON u.id = m.user_id
  LEFT JOIN dm_attachments a ON a.message_id = m.id
  LEFT JOIN dm_messages rm ON rm.id = m.reply_to_id
  LEFT JOIN users ru ON ru.id = rm.user_id
`;

function reactionsFromTable(table: 'message_reactions' | 'dm_reactions', messageIds: number[]) {
  if (!messageIds.length) return new Map<number, { emoji: string; count: number; users: string[] }[]>();
  const placeholders = messageIds.map(() => '?').join(',');
  const rows = all<{ message_id: number; emoji: string; user_id: string }>(
    `SELECT message_id, emoji, user_id FROM ${table} WHERE message_id IN (${placeholders}) ORDER BY created_at`,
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
const reactionsFor = (messageIds: number[]) => reactionsFromTable('message_reactions', messageIds);
const dmReactionsFor = (messageIds: number[]) => reactionsFromTable('dm_reactions', messageIds);

function hydrateRows(rows: Record<string, any>[], rxMap: Map<number, { emoji: string; count: number; users: string[] }[]>) {
  return rows.map(r => {
    const reply_to = r.reply_id ? {
      id: r.reply_id,
      user_id: r.reply_user_id,
      display_name: r.reply_display_name,
      username: r.reply_username,
      content: String(r.reply_content || '').slice(0, 140),
    } : null;
    const { reply_id, reply_user_id, reply_content, reply_display_name, reply_username, user_cosmetics, ...rest } = r;
    return { ...rest, cosmetics: parseCosmetics(user_cosmetics), server_tag: serverTagOf(String(r.user_id)), reply_to, reactions: rxMap.get(Number(r.id)) || [] };
  });
}
function hydrateMessages(rows: Record<string, any>[]) {
  return hydrateRows(rows, reactionsFor(rows.map(r => Number(r.id))));
}
function hydrateDmMessages(rows: Record<string, any>[]) {
  return hydrateRows(rows, dmReactionsFor(rows.map(r => Number(r.id))));
}
function hydrateMessage(idVal: number) {
  const row = one(`${messageSQL} WHERE m.id=?`, idVal);
  return row ? hydrateMessages([row])[0] : undefined;
}
function hydrateDmMessage(idVal: number) {
  const row = one(`${dmMessageSQL} WHERE m.id=?`, idVal);
  return row ? hydrateDmMessages([row])[0] : undefined;
}

export function createCommunity(app: Express) {
  const clients = new Set<Client>();
  const channelRadios = new Map<string, RadioState>();
  const streams = new StreamRegistry();
  const embeds = new Map<string, { until: number; value: LinkEmbed }>();
  const activityIcons = new Map<string, { mime: string; data: Buffer; updatedAt: number }>();

  function storeActivityIcon(dataUrl: unknown): string {
    if (typeof dataUrl !== 'string' || !dataUrl) return '';
    if (dataUrl.length > 68_000) fail(400, 'Ícone do jogo excede o tamanho permitido.');
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
    if (!match) fail(400, 'Formato de ícone inválido.');
    const bytes = Buffer.from(match[2], 'base64');
    if (bytes.length < 32 || bytes.length > 48_000) fail(400, 'Dimensão do ícone inválida.');
    const detected = mediaType(bytes);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(detected)) fail(400, 'Ícone precisa ser PNG, JPEG ou WebP.');
    const hash = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 24);
    activityIcons.set(hash, { mime: detected, data: bytes, updatedAt: Date.now() });
    if (activityIcons.size > 320) {
      let oldestKey = '';
      let oldestTs = Infinity;
      for (const [k, v] of activityIcons) {
        if (v.updatedAt < oldestTs) { oldestTs = v.updatedAt; oldestKey = k; }
      }
      if (oldestKey) activityIcons.delete(oldestKey);
    }
    return `/api/activity-icon/${hash}`;
  }
  let uploadsInFlight = 0;
  const limits = new Map<string, { count: number; until: number }>();
  function limit(key: string, max: number, windowMs: number) {
    const now = Date.now();
    const entry = limits.get(key);
    if (!entry || entry.until < now) { limits.set(key, { count: 1, until: now + windowMs }); return; }
    if (++entry.count > max) fail(429, 'Muitas tentativas. Aguarde um pouco e tente novamente.');
  }
  const liveSession = db.prepare('SELECT 1 FROM sessions WHERE token_hash=? AND expires_at>?');
  // Fetch only connected members. Re-evaluate membership on every event, including after a kick.
  const onlineMembers = db.prepare(`SELECT user_id FROM server_members
    WHERE server_id=? AND user_id IN (SELECT value FROM json_each(?))`);
  function send(client: Client, value: unknown) {
    sendEncoded(client, JSON.stringify(value));
  }
  function sendEncoded(client: Client, payload: string) {
    if (client.ws.readyState === WebSocket.OPEN) {
      if (client.ws.bufferedAmount > 1024 * 1024) { client.ws.close(1013, 'Slow connection'); return; }
      client.ws.send(payload);
    }
  }
  function sendToUser(userId: string, value: Record<string, unknown>) {
    if (value.type === 'friend:update') syncMusic();
    for (const client of clients) if (client.session.user.id === userId) send(client, value);
  }
  const discordListeners = new Set<(event: DiscordBridgeEvent) => void>();
  let resolveDiscordShareSession: ((sessionId: string) => { serverId: string; channelId: string; streamerUserId: string } | null) | null = null;
  function emitDiscordBridge(event: DiscordBridgeEvent) {
    for (const fn of discordListeners) {
      try { fn(event); } catch {}
    }
  }
  function broadcast(serverId: string, value: Record<string, unknown>) {
    if (value.type === 'member:join' || value.type === 'member:leave') syncMusic();
    const t = String(value.type || '');
    if (
      t === 'voice:join' || t === 'voice:leave' || t === 'voice:update' ||
      t === 'stream:thumb' || t === 'stream:viewers' ||
      t === 'presence:update' || t === 'cinema:presence' || t === 'radio:update'
    ) {
      const voiceObj = (value.voice && typeof value.voice === 'object' ? value.voice : null) as { channelId?: string; userId?: string } | null;
      emitDiscordBridge({
        type: 'channel-update',
        serverId,
        channelId: typeof value.channelId === 'string' ? value.channelId : voiceObj?.channelId,
        userId: typeof value.userId === 'string' ? value.userId : voiceObj?.userId,
        reason: t,
      });
    }
    if (!clients.size) return;
    const ids = Array.from(clients, c => c.session.user.id);
    const members = new Set(onlineMembers.all(serverId, JSON.stringify(ids)).map(row => row.user_id));
    const payload = JSON.stringify({ ...value, serverId });
    let hidden: string | undefined;
    for (const client of clients) {
      const viewer = client.session.user.id;
      if (!members.has(viewer)) continue;
      if (value.type === 'presence:update' && value.activity && isBlockedEitherWay(viewer, String(value.userId))) {
        hidden ??= JSON.stringify({ ...value, serverId, activity: null });
        sendEncoded(client, hidden);
      } else sendEncoded(client, payload);
    }
  }
  function relatedPeerIds(userId: string): Set<string> {
    const peers = new Set<string>();
    for (const r of all<{ user_id: string }>("SELECT friend_id AS user_id FROM friendships WHERE user_id=? AND status='accepted'", userId)) peers.add(r.user_id);
    for (const r of all<{ user_id: string }>('SELECT CASE WHEN user1_id=? THEN user2_id ELSE user1_id END AS user_id FROM dm_threads WHERE user1_id=? OR user2_id=?', userId, userId, userId)) peers.add(r.user_id);
    return peers;
  }
  function isOnline(userId: string) {
    return [...clients].some(c => c.session.user.id === userId && c.ws.readyState === WebSocket.OPEN);
  }
  function activeGameOf(userId: string): GameActivity | null {
    let best: GameActivity | null = null;
    let bestTs = -1;
    for (const c of clients) {
      if (c.session.user.id === userId && c.ws.readyState === WebSocket.OPEN && c.activity) {
        const ts = c.activityUpdatedAt || 0;
        if (ts >= bestTs) {
          best = c.activity;
          bestTs = ts;
        }
      }
    }
    return best;
  }
  function effectivePresence(userId: string, stored?: string | null): { online: boolean; presence_status: PresenceStatus; activity: GameActivity | null } {
    const raw = stored !== undefined ? stored : one<{ presence_status?: string }>('SELECT presence_status FROM users WHERE id=?', userId)?.presence_status;
    const pref = parsePresencePreference(raw);
    const connected = isOnline(userId);
    if (!connected || pref === 'invisible') return { online: false, presence_status: 'offline', activity: null };
    return { online: true, presence_status: pref, activity: activeGameOf(userId) };
  }
  const selfUser = (u: User) => ({ ...selfFields(u), activity: activeGameOf(u.id) });
  // Share the visibility check with game presence. One query covers all music sources for a viewer.
  const visibleActivities = db.prepare(`WITH candidates(viewer, player) AS (SELECT ?, value FROM json_each(?))
    SELECT player FROM candidates WHERE viewer=player OR (
      NOT EXISTS (SELECT 1 FROM friendships WHERE status='blocked' AND
        ((user_id=viewer AND friend_id=player) OR (user_id=player AND friend_id=viewer)))
      AND (EXISTS (SELECT 1 FROM friendships WHERE user_id=viewer AND friend_id=player AND status='accepted')
        OR EXISTS (SELECT 1 FROM server_members a JOIN server_members b ON a.server_id=b.server_id
          WHERE a.user_id=viewer AND b.user_id=player))
    )`);
  function canSeeGame(viewer: string, player: string) {
    return viewer === player || !!visibleActivities.get(viewer, JSON.stringify([player]));
  }
  // Generic profile broadcasts are shared by many viewers. Only attach a game to a scoped response.
  const publicUser = (u: User, viewer?: string) => {
    const eff = effectivePresence(u.id, u.presence_status);
    return {
      id: u.id, username: u.username, display_name: u.display_name, avatar: u.avatar || '',
      bio: u.bio || '', custom_status: u.custom_status || '', banner: u.banner || '',
      pronouns: u.pronouns || '', profile_color: u.profile_color || '', profile_tag: u.profile_tag || '',
      cosmetics: parseCosmetics(u.cosmetics),
      presence_status: eff.presence_status,
      online: eff.online,
      ...(viewer ? { activity: eff.activity && canSeeGame(viewer, u.id) ? eff.activity : null } : {}),
      created_at: Number(u.created_at || 0), server_tag: serverTagOf(u.id),
    };
  };
  function notifyPresence(userId: string) {
    music.reconcile(userId);
    const eff = effectivePresence(userId);
    sendToUser(userId, { type: 'self:activity', activity: activeGameOf(userId) });
    const serverUsers = new Set<string>();
    for (const row of all('SELECT server_id FROM server_members WHERE user_id=?', userId)) {
      broadcast(row.server_id, { type: 'presence:update', userId, online: eff.online, presence_status: eff.presence_status, activity: eff.activity });
      for (const m of all<{ user_id: string }>('SELECT user_id FROM server_members WHERE server_id=?', row.server_id)) serverUsers.add(m.user_id);
    }
    for (const peerId of relatedPeerIds(userId)) {
      if (!serverUsers.has(peerId)) sendToUser(peerId, { type: 'presence:update', userId, online: eff.online, presence_status: eff.presence_status, activity: eff.activity && canSeeGame(peerId, userId) ? eff.activity : null });
    }
  }
  function broadcastStreamViewers(serverId: string, channelId: string, streamKey: string) {
    broadcast(serverId, {
      type: 'stream:viewers',
      serverId,
      channelId,
      streamKey,
      viewers: streams.getViewers(channelId, streamKey),
    });
  }
  function streamOwnerId(channelId: string, streamKey: string): string | null {
    const parsed = parseStreamKey(streamKey);
    if (!parsed) return null;
    if (parsed.kind === 'screen') {
      const owner = [...clients].find(c => c.voice?.channelId === channelId && c.voice.userId === parsed.targetId && c.voice.screen);
      return owner ? owner.voice!.userId : null;
    }
    if (parsed.kind === 'cinema' && parsed.targetId === channelId && cinema.activeChannels().includes(channelId)) {
      return cinema.starterOf(channelId);
    }
    return null;
  }
  function isStreamActive(channelId: string, streamKey: string): boolean {
    const parsed = parseStreamKey(streamKey);
    if (!parsed) return false;
    if (parsed.kind === 'screen') {
      return [...clients].some(c => c.voice?.channelId === channelId && c.voice.userId === parsed.targetId && c.voice.screen);
    }
    return parsed.kind === 'cinema' && parsed.targetId === channelId && cinema.activeChannels().includes(channelId);
  }
  function notifyStreamOwnerSound(channelId: string, streamKey: string, action: 'join' | 'leave', viewerUserId: string) {
    const ownerId = streamOwnerId(channelId, streamKey);
    if (!ownerId || ownerId === viewerUserId) return;
    for (const c of clients) {
      if (c.voice?.channelId === channelId && c.session.user.id === ownerId && c.ws.readyState === WebSocket.OPEN) {
        send(c, { type: 'stream:viewer-sound', channelId, streamKey, action, userId: viewerUserId });
      }
    }
  }
  function clearStreamState(serverId: string, channelId: string, streamKey: string) {
    const { hadViewers, hadThumb } = streams.clearStream(channelId, streamKey);
    if (hadViewers) broadcastStreamViewers(serverId, channelId, streamKey);
    if (hadThumb) broadcast(serverId, { type: 'stream:thumb', serverId, channelId, streamKey, updatedAt: 0 });
  }
  async function leaveVoice(client: Client) {
    const voice = client.voice;
    if (!voice) return;
    client.voice = undefined;
    // Remove user from any streams they were watching in this channel
    const unwatched = streams.removeUserFromAll(voice.channelId, voice.userId);
    for (const streamKey of unwatched) {
      broadcastStreamViewers(voice.serverId, voice.channelId, streamKey);
      notifyStreamOwnerSound(voice.channelId, streamKey, 'leave', voice.userId);
    }
    // If user was sharing screen, clear viewers and cached thumbnail
    if (voice.screen) {
      clearStreamState(voice.serverId, voice.channelId, `screen:${voice.userId}`);
    }
    if (![...clients].some(c => c.voice?.channelId === voice.channelId)) cinema.clear(voice.channelId);
    broadcast(voice.serverId, { type: 'voice:leave', userId: voice.userId, channelId: voice.channelId });
    if (![...clients].some(c => c.voice?.channelId === voice.channelId) && channelRadios.delete(voice.channelId)) {
      broadcast(voice.serverId, { type: 'radio:update', channelId: voice.channelId, serverId: voice.serverId, radio: null });
    }
    if (rtc) {
      try { await rtc.removeParticipant(voice.channelId, voice.userId); }
      catch { /* disconnected participants may already have left the SFU */ }
    }
  }

  const api = express.Router();
  app.disable('x-powered-by');
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  api.use(express.json({ limit: '350kb' }));
  api.use((req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && (!originAllowed(req) || req.get('X-ResenhaCast') !== '1')) return next(new ApiError(403, 'Origem da solicitação inválida.'));
    next();
  });
  const route = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve().then(() => fn(req, res)).catch(next);
  };
  const music = createMusic({
    route, fail, limit, changed: syncMusic, visible: id => effectivePresence(id).online,
  });
  // A snapshot replaces the previous set, including on block, leave or reconnect.
  const musicSent = new WeakMap<Client, string>();
  let musicQueued = false;
  function syncMusic() {
    if (musicQueued) return;
    musicQueued = true;
    queueMicrotask(() => {
      musicQueued = false;
      const snapshots = new Map<string, string>();
      const entries = [...music.tracks];
      const ids = JSON.stringify([...music.tracks.keys()]);
      for (const client of clients) {
        const viewer = client.session.user.id;
        if (!music.tracks.size && !musicSent.has(client)) continue;
        let payload = snapshots.get(viewer);
        if (!payload) {
          const allowed = new Set(visibleActivities.all(viewer, ids).map(row => row.player));
          const tracks = entries.filter(([id]) => allowed.has(id));
          payload = JSON.stringify({ type: 'music:sync', tracks });
          snapshots.set(viewer, payload);
        }
        if (musicSent.get(client) !== payload) {
          sendEncoded(client, payload);
          musicSent.set(client, payload);
        }
      }
    });
  }
  music.callbacks(api);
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
    const now = Date.now();
    run('INSERT INTO users(id,username,email,display_name,password_hash,avatar,created_at) VALUES (?,?,?,?,?,?,?)', userId, username, email, username, hash, '', now);
    newSession(req, res, userId);
    res.status(201).json({
      user: {
        id: userId, username, email, display_name: username, avatar: '', bio: '', custom_status: '',
        banner: '', pronouns: '', profile_color: '', profile_tag: '', cosmetics: {}, presence_status: 'online', created_at: now,
      },
    });
  }));

  api.post('/auth/login', route(async (req, res) => {
    limit(`auth:${req.socket.remoteAddress}`, 20, 15 * 60_000);
    const login = text(req.body?.login, 1, 254, 'Username ou email').toLowerCase();
    limit(`account:${digest(login)}`, 12, 15 * 60_000);
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length > 128) fail(400, 'Senha inválida.');
    const user = one('SELECT * FROM users WHERE username=? OR email=?', login, login);
    const valid = await verifyPassword(password, user?.password_hash || `scrypt$${'0'.repeat(32)}$${'0'.repeat(128)}`);
    // A reset can complete while scrypt is running.
    if (!user || !valid || !one('SELECT 1 FROM users WHERE id=? AND password_hash=?', user.id, user.password_hash)) fail(401, 'Login ou senha incorretos.');
    newSession(req, res, user.id);
    res.json({ user: selfUser(user as User) });
  }));

  api.post('/auth/reset-password', route(async (req, res) => {
    limit(`reset:${req.socket.remoteAddress}`, 30, 60_000);
    const { token, password } = req.body ?? {};
    const invalid = 'Link inválido, expirado ou já utilizado. Solicite um novo link.';
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) fail(400, invalid);
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      fail(400, 'Senha precisa ter de 8 a 128 caracteres.');
    }
    const hash = digest(token);
    if (!one('SELECT 1 FROM password_resets WHERE token_hash=? AND expires_at>?', hash, Date.now())) fail(400, invalid);
    const newHash = await hashPassword(password);
    const uid = transaction(() => {
      const row = one<{user_id: string}>('DELETE FROM password_resets WHERE token_hash=? AND expires_at>? RETURNING user_id', hash, Date.now());
      if (!row) fail(400, invalid);
      run('UPDATE users SET password_hash=? WHERE id=?', newHash, row.user_id);
      run('DELETE FROM sessions WHERE user_id=?', row.user_id);
      return row.user_id;
    });
    for (const client of clients) if (client.session.user.id === uid) client.ws.close(4001, 'Password changed');
    res.json({ ok: true });
  }));

  function safeNextPath(raw: unknown): string {
    if (typeof raw !== 'string') return '/';
    const trimmed = raw.trim();
    if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/api/')) return '/';
    return trimmed.slice(0, 200);
  }
  function googleRedirectUri(req: Request): string {
    if (process.env.GOOGLE_REDIRECT_URI) return process.env.GOOGLE_REDIRECT_URI.trim();
    const base = process.env.APP_ORIGIN
      ? process.env.APP_ORIGIN.replace(/\/+$/, '')
      : `${(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim()}://${(req.get('x-forwarded-host') || req.get('host') || 'localhost:3000').split(',')[0].trim()}`;
    return `${base}/api/auth/google/callback`;
  }
  function oauthCookieOf(req: IncomingMessage): { state: string; verifier: string; next: string; desktopId?: string } | null {
    const raw = req.headers.cookie?.split(';').map(v => v.trim()).find(v => v.startsWith(`${OAUTH_COOKIE}=`))?.slice(OAUTH_COOKIE.length + 1);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Record<string, unknown>;
      if (typeof parsed.state === 'string' && typeof parsed.verifier === 'string') {
        return { state: parsed.state, verifier: parsed.verifier, next: safeNextPath(parsed.next), desktopId: typeof parsed.desktopId === "string" ? parsed.desktopId : undefined };
      }
    } catch { /* ignore malformed oauth cookie */ }
    return null;
  }
  function uniqueUsernameForGoogle(email: string, name: string): string {
    const baseRaw = (email.split('@')[0] || name || 'resenha')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 18);
    const base = baseRaw.length >= 3 ? baseRaw : `${baseRaw}user`.slice(0, 18);
    if (!one('SELECT 1 FROM users WHERE username=?', base)) return base;
    for (let i = 0; i < 20; i++) {
      const candidate = `${base.slice(0, 18)}_${crypto.randomInt(1000, 9999)}`;
      if (!one('SELECT 1 FROM users WHERE username=?', candidate)) return candidate;
    }
    return `user_${crypto.randomBytes(4).toString('hex')}`;
  }
  function authErrorRedirect(res: Response, nextPath: string, message: string) {
    const sep = nextPath.includes('?') ? '&' : '?';
    res.redirect(`${nextPath}${sep}auth_error=${encodeURIComponent(message)}`);
  }

  const desktopOAuthPending = new Map<string, { secret: string; status: 'pending' | 'ready' | 'error'; userId?: string; error?: string; expiresAt: number }>();
  function pruneDesktopOAuth() {
    const now = Date.now();
    for (const [k, v] of desktopOAuthPending) if (v.expiresAt <= now) desktopOAuthPending.delete(k);
  }
  function desktopAuthHtml(ok: boolean, title: string, desc: string) {
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const accent = ok ? '#39B9EB' : '#f43f5e';
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><title>${esc(title)} — ResenhaCast</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#121215;color:#FFFFFF;font-family:system-ui,-apple-system,sans-serif}
.c{max-width:420px;padding:32px;border-radius:16px;background:#111827;border:1px solid ${accent}44;text-align:center;box-shadow:0 20px 60px #0009}
h1{font-size:20px;margin:0 0 10px;color:${accent}}p{margin:0;color:#94a3b8;font-size:14px;line-height:1.5}</style></head>
<body><div class="c"><img src="/assets/resenhacast/01-mascote/mascote-recorte-justo.svg" alt="Resenha Cast" width="64" height="54" style="margin:0 auto 14px;display:block;object-fit:contain"/><h1>${esc(title)}</h1><p>${esc(desc)}</p></div></body></html>`;
  }

  api.get('/auth/providers', route((_req, res) => {
    res.json({ google: Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET) });
  }));

  api.post('/auth/google/desktop-init', route((req, res) => {
    limit(`auth:${req.socket.remoteAddress}`, 30, 15 * 60_000);
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) fail(400, 'Login com Google não configurado neste servidor.');
    pruneDesktopOAuth();
    if (desktopOAuthPending.size > 1000) fail(429, 'Muitas tentativas simultâneas. Tente novamente.');
    const desktopId = crypto.randomUUID();
    const secret = crypto.randomBytes(32).toString('hex');
    desktopOAuthPending.set(desktopId, { secret, status: 'pending', expiresAt: Date.now() + 5 * 60_000 });
    const base = process.env.APP_ORIGIN
      ? process.env.APP_ORIGIN.replace(/\/+$/, '')
      : `${(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim()}://${(req.get('x-forwarded-host') || req.get('host') || 'localhost:3000').split(',')[0].trim()}`;
    res.json({ id: desktopId, secret, authUrl: `${base}/api/auth/google?desktop_id=${encodeURIComponent(desktopId)}` });
  }));

  api.post('/auth/google/desktop-exchange', route((req, res) => {
    limit(`auth-poll:${req.socket.remoteAddress}`, 400, 15 * 60_000);
    pruneDesktopOAuth();
    const desktopId = typeof req.body?.id === 'string' ? req.body.id : '';
    const secret = typeof req.body?.secret === 'string' ? req.body.secret : '';
    const entry = desktopOAuthPending.get(desktopId);
    if (!entry) { res.status(410).json({ error: 'Sessão de login expirada. Tente novamente.' }); return; }
    const okSecret = secret.length === entry.secret.length && crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(entry.secret));
    if (!okSecret) { res.status(403).json({ error: 'Token inválido.' }); return; }
    if (entry.status === 'pending') { res.json({ status: 'pending' }); return; }
    desktopOAuthPending.delete(desktopId);
    if (entry.status === 'error' || !entry.userId) {
      res.status(400).json({ error: entry.error || 'Falha na autenticação com o Google.' });
      return;
    }
    const user = one<User>('SELECT * FROM users WHERE id=?', entry.userId);
    if (!user) { res.status(404).json({ error: 'Usuário não encontrado.' }); return; }
    newSession(req, res, user.id);
    res.json({ status: 'ready', user: selfUser(user) });
  }));

  api.get('/auth/google', route((req, res) => {
    limit(`auth:${req.socket.remoteAddress}`, 30, 15 * 60_000);
    const nextPath = safeNextPath(req.query.next);
    const rawDesktopId = typeof req.query.desktop_id === 'string' ? req.query.desktop_id : '';
    const desktopId = rawDesktopId && desktopOAuthPending.has(rawDesktopId) ? rawDesktopId : '';
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
      authErrorRedirect(res, nextPath, 'Login com Google não configurado neste servidor.');
      return;
    }
    const state = crypto.randomBytes(24).toString('hex');
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const payload = Buffer.from(JSON.stringify({ state, verifier, next: nextPath, desktopId })).toString('base64url');
    res.cookie(OAUTH_COOKIE, payload, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 10 * 60_000,
      path: '/api/auth/google',
    });
    const params = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: googleRedirectUri(req),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  }));

  api.get('/auth/google/callback', route(async (req, res) => {
    limit(`auth:${req.socket.remoteAddress}`, 30, 15 * 60_000);
    const saved = oauthCookieOf(req);
    res.clearCookie(OAUTH_COOKIE, { path: '/api/auth/google' });
    const nextPath = saved?.next || '/';
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
      authErrorRedirect(res, nextPath, 'Login com Google não configurado neste servidor.');
      return;
    }
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const stateMatch = Boolean(
      saved && state.length === saved.state.length &&
      crypto.timingSafeEqual(Buffer.from(state), Buffer.from(saved.state)),
    );
    if (req.query.error || !code || !stateMatch || !saved) {
      authErrorRedirect(res, nextPath, 'Não foi possível concluir o login com Google.');
      return;
    }
    let profile: { sub?: unknown; email?: unknown; email_verified?: unknown; name?: unknown } | null = null;
    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: GOOGLE_CLIENT_ID,
          client_secret: GOOGLE_CLIENT_SECRET,
          redirect_uri: googleRedirectUri(req),
          grant_type: 'authorization_code',
          code_verifier: saved.verifier,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!tokenRes.ok) throw new Error('token');
      const tokenJson = await tokenRes.json() as { access_token?: unknown };
      if (typeof tokenJson.access_token !== 'string' || !tokenJson.access_token) throw new Error('access_token');
      const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!userRes.ok) throw new Error('userinfo');
      profile = await userRes.json() as { sub?: unknown; email?: unknown; email_verified?: unknown; name?: unknown };
    } catch {
      authErrorRedirect(res, nextPath, 'Falha ao validar sua conta Google. Tente novamente.');
      return;
    }

    const sub = typeof profile?.sub === 'string' ? profile.sub.trim() : '';
    const email = typeof profile?.email === 'string' ? profile.email.trim().toLowerCase() : '';
    const verified = profile?.email_verified === true;
    const rawName = typeof profile?.name === 'string' ? profile.name.trim() : '';
    if (!sub || sub.length > 128 || !email || !verified || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      authErrorRedirect(res, nextPath, 'Sua conta Google precisa ter um email verificado.');
      return;
    }

    let user = one<User & { google_sub?: string }>('SELECT * FROM users WHERE google_sub=?', sub);
    if (!user) {
      user = one<User & { google_sub?: string }>('SELECT * FROM users WHERE email=?', email);
      if (user) {
        run('UPDATE users SET google_sub=? WHERE id=?', sub, user.id);
      }
    }
    if (!user) {
      const userId = id();
      const username = uniqueUsernameForGoogle(email, rawName);
      const displayName = rawName.replace(/[\r\n\x00-\x1f\x7f]/g, ' ').trim().slice(0, 32) || username;
      const now = Date.now();
      run(
        'INSERT INTO users(id,username,email,display_name,password_hash,avatar,created_at,google_sub) VALUES (?,?,?,?,?,?,?,?)',
        userId, username, email, displayName, 'oauth:google', '', now, sub,
      );
      user = one<User & { google_sub?: string }>('SELECT * FROM users WHERE id=?', userId)!;
    }
    if (saved.desktopId) {
      const pending = desktopOAuthPending.get(saved.desktopId);
      if (pending) {
        pending.status = 'ready';
        pending.userId = user.id;
        res.type('text/html; charset=utf-8').send(
          desktopAuthHtml(true, 'Conectado com o Google!', 'Você já pode fechar esta aba e voltar para o aplicativo ResenhaCast.')
        );
        return;
      }
    }
    newSession(req, res, user.id);
    res.redirect(nextPath);
  }));

  api.use((req, res, next) => {
    const session = sessionOf(req);
    if (!session) return next(new ApiError(401, 'Entre na sua conta para continuar.'));
    res.locals.session = session;
    next();
  });
  const me = (res: Response): Session => res.locals.session;
  music.routes(api);
  const cinema = createCinema((res, id) => {
    const {hash,user} = me(res);
    const row = channel(user.id,id);
    if (row.type !== 'voice') fail(400,'O Cineminha pertence a um canal de voz.');
    const inVoice = [...clients].some(c => c.voice?.channelId === id && c.session.hash === hash && c.ws.readyState === WebSocket.OPEN);
    const permissions = userPermissions(user.id, row.server_id);
    return {
      uid: user.id,
      displayName: user.display_name,
      manageChannels: Boolean(permissions & PERM.MANAGE_CHANNELS),
      canDeleteVideos: Boolean(permissions & PERM.ADMINISTRATOR),
      isAdmin: Boolean(permissions & PERM.ADMINISTRATOR),
      inVoice,
    };
  }, (id,event) => {
    const row = one<{server_id: string}>('SELECT server_id FROM channels WHERE id=?', id);
    if ('type' in event && event.type === 'cinema:presence') {
      if (row) {
        if ('active' in event && !event.active) {
          clearStreamState(row.server_id, id, `cinema:${id}`);
        }
        broadcast(row.server_id, { ...event });
      }
      return;
    }
    if ('type' in event && (event.type === 'cinema:magnet' || event.type === 'cinema:library')) {
      if (row) broadcast(row.server_id, { ...event });
      return;
    }
    for (const c of clients) if (c.voice?.channelId === id && membership(c.session.user.id,c.voice.serverId)) send(c,event);
  },fail,singleLineText,limit, (channelId, ownerId, mime, data) => {
    const row = one<{ server_id: string }>('SELECT server_id FROM channels WHERE id=?', channelId);
    if (!row) return;
    const streamKey = `cinema:${channelId}`;
    const updatedAt = Date.now();
    streams.setThumb(channelId, streamKey, {
      mime, data, updatedAt, ownerId, channelId, serverId: row.server_id,
    });
    broadcast(row.server_id, { type: 'stream:thumb', serverId: row.server_id, channelId, streamKey, updatedAt });
  });
  api.get('/profile-effects/:file', route((req, res) => {
    const file = String(req.params.file);
    const match = /^(fx-[a-f0-9]{16})\.(png|webp)$/.exec(file);
    if (!match || !effectIds.has(match[1])) return fail(404, 'Efeito indisponível.');
    res.set('Cache-Control', 'private, max-age=86400').vary('Cookie');
    res.sendFile(path.join(effectDir, file), { cacheControl: false },
      error => { if (error && !res.headersSent) res.status(404).end(); });
  }));
  api.use('/cinema', cinema.router);
  api.get('/auth/me', route((_req, res) => {
    const u = me(res).user;
    res.json({ user: selfUser(u) });
  }));
  api.get('/activity-icon/:hash', route((req, res) => {
    const hash = String(req.params.hash || '');
    if (!/^[a-f0-9]{24}$/.test(hash)) fail(404, 'Ícone não encontrado.');
    const entry = activityIcons.get(hash);
    const viewer = me(res).user.id;
    const visible = entry && [...clients].some(c => {
      const player = c.session.user.id;
      if (c.ws.readyState !== WebSocket.OPEN || c.activity?.iconUrl !== `/api/activity-icon/${hash}`) return false;
      return player === viewer || (effectivePresence(player).activity === c.activity && canSeeGame(viewer, player));
    });
    if (!entry || !visible) fail(404, 'Ícone não encontrado.');
    entry.updatedAt = Date.now();
    res.set({
      'Content-Type': entry.mime,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'private, no-store',
      'Content-Length': String(entry.data.length),
    });
    res.end(entry.data);
  }));
  api.put('/auth/me/activity', route((req, res) => {
    const user = me(res).user;
    limit(`activity:${user.id}`, 35, 60_000);
    const clientId = typeof req.body?.clientId === 'string' ? req.body.clientId.trim() : '';
    const targetSocket = [...clients].find(c => c.clientId === clientId && c.session.hash === me(res).hash
      && c.session.user.id === user.id && c.ws.readyState === WebSocket.OPEN);
    if (!targetSocket) fail(409, 'Conexão de atividade encerrada.');
    const rawAct = req.body?.activity;
    let nextActivity: GameActivity | null = null;
    if (rawAct !== null && rawAct !== undefined) {
      if (typeof rawAct !== 'object' || Array.isArray(rawAct)) fail(400, 'Atividade inválida.');
      const name = singleLineText(rawAct.name, 1, 80, 'Nome do jogo');
      const details = rawAct.details ? singleLineText(rawAct.details, 0, 80, 'Detalhes') : '';
      const now = Date.now();
      const rawStart = Number(rawAct.startedAt);
      const startedAt = Number.isFinite(rawStart) && rawStart > 0
        ? Math.max(now - 14 * 86400_000, Math.min(now, Math.floor(rawStart)))
        : now;
      const steamAppId = typeof rawAct.steamAppId === 'string' && /^\d{1,10}$/.test(rawAct.steamAppId.trim())
        ? rawAct.steamAppId.trim()
        : '';
      const extraRaw = Number(rawAct.extraCount || 0);
      const extraCount = Number.isInteger(extraRaw) && extraRaw > 0 && extraRaw <= 20 ? extraRaw : 0;
      let iconUrl = '';
      if (req.body?.iconDataUrl) {
        iconUrl = storeActivityIcon(req.body.iconDataUrl);
      } else if (typeof rawAct.iconUrl === 'string') {
        const m = /^\/api\/activity-icon\/([a-f0-9]{24})$/.exec(rawAct.iconUrl.trim());
        if (m && targetSocket.activity?.iconUrl === rawAct.iconUrl.trim() && activityIcons.has(m[1])) iconUrl = rawAct.iconUrl.trim();
      }
      nextActivity = {
        kind: 'game',
        name,
        ...(details ? { details } : {}),
        startedAt,
        ...(iconUrl ? { iconUrl } : {}),
        ...(steamAppId ? { steamAppId } : {}),
        ...(extraCount > 0 ? { extraCount } : {}),
      };
    }

    targetSocket.activity = nextActivity;
    targetSocket.activityUpdatedAt = nextActivity ? Date.now() : 0;
    notifyPresence(user.id);
    res.json({ ok: true, activity: activeGameOf(user.id) });
  }));
  api.put('/auth/me/presence', route((req, res) => {
    const user = me(res).user;
    const status = validatePresencePreference(req.body?.status ?? req.body?.presence_status);
    run('UPDATE users SET presence_status=? WHERE id=?', status, user.id);
    const updatedUser: User = { ...user, presence_status: status };
    for (const c of clients) if (c.session.user.id === user.id) c.session.user = updatedUser;
    sendToUser(user.id, { type: 'self:presence', presence_status: status });
    notifyPresence(user.id);
    res.json({ user: selfUser(updatedUser) });
  }));
  api.put('/auth/me/server-tag', route((req, res) => {
    const user = me(res).user;
    const raw = req.body?.server_id;
    const sid = raw ? String(raw) : null;
    if (sid) {
      const row = one('SELECT s.tag_text FROM servers s JOIN server_members m ON m.server_id=s.id AND m.user_id=? WHERE s.id=?', user.id, sid);
      if (!row) fail(403, 'Você não participa desse servidor.');
      if (!row.tag_text) fail(400, 'Esse servidor não tem uma tag.');
    }
    run('UPDATE users SET server_tag_id=? WHERE id=?', sid, user.id);
    const updatedUser: User = { ...user, server_tag_id: sid };
    for (const c of clients) if (c.session.user.id === user.id) c.session.user = updatedUser;
    const publicUpdate = publicUser(updatedUser);
    const serverUsers = new Set<string>();
    for (const row of all('SELECT server_id FROM server_members WHERE user_id=?', user.id)) {
      broadcast(row.server_id, { type: 'member:update', userId: user.id, member: publicUpdate });
      for (const m of all<{ user_id: string }>('SELECT user_id FROM server_members WHERE server_id=?', row.server_id)) serverUsers.add(m.user_id);
    }
    for (const peerId of relatedPeerIds(user.id)) if (!serverUsers.has(peerId)) sendToUser(peerId, { type: 'user:update', user: publicUpdate });
    res.json({ user: selfUser(updatedUser) });
  }));
  async function resolveEmbed(provider: 'youtube' | 'fxtwitter' | 'instagram' | 'facebook', id: string, userId: string) {
    const key = `${provider}:${id}`;
    const cached = embeds.get(key);
    if (cached && cached.until > Date.now()) return cached.value;
    limit(`embed:${userId}`, 40, 60_000);
    const value = provider === 'youtube' ? await youtubeEmbed(id) : provider === 'fxtwitter' ? await fxTwitterEmbed(id) : provider === 'instagram' ? await instagramEmbed(id) : await facebookEmbed(id);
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
  api.get('/embeds/instagram/:id/media', route(async (req, res) => {
    const id = String(req.params.id);
    if (!/^[A-Za-z0-9_-]{5,40}$/.test(id)) fail(400, 'Prévia inválida.');
    const embed = await resolveEmbed('instagram', id, me(res).user.id);
    if (embed.provider !== 'instagram' || !embed.media.url || !ogInstagramUrl(embed.media.url, id, 'media')) fail(404, 'Vídeo indisponível.');
    const range = typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/.test(req.headers.range) ? req.headers.range : '';
    let upstream: globalThis.Response;
    try {
      const options = { headers: range ? { Range: range } : undefined, redirect: 'manual' as const, signal: AbortSignal.timeout(120_000) };
      upstream = await fetch(embed.media.url, options);
      if ([301, 302, 303, 307, 308].includes(upstream.status)) {
        await upstream.body?.cancel();
        const cdn = new URL(upstream.headers.get('location') || '');
        if (cdn.protocol !== 'https:' || cdn.port || cdn.username || cdn.password ||
            !/\.(cdninstagram\.com|fbcdn\.net)$/.test(cdn.hostname)) fail(502, 'Destino de vídeo inválido.');
        upstream = await fetch(cdn, options);
      }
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
    const valid = provider === 'youtube' ? /^[A-Za-z0-9_-]{11}$/.test(id) : provider === 'fxtwitter' ? /^\d{2,20}$/.test(id) : provider === 'instagram' ? /^[A-Za-z0-9_-]{5,40}$/.test(id) : provider === 'facebook' ? /^\d{5,30}$/.test(id) : false;
    if (!valid) fail(400, 'Prévia inválida.');
    const value = await resolveEmbed(provider as 'youtube' | 'fxtwitter' | 'instagram' | 'facebook', id, me(res).user.id);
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
    const name = singleLineText(req.body?.display_name, 1, 32, 'Nome');
    const avatar = req.body?.avatar === undefined ? user.avatar : image(req.body?.avatar);
    const bio = req.body?.bio === undefined ? user.bio : text(req.body?.bio, 0, 300, 'Bio');
    const customStatus = req.body?.custom_status === undefined ? user.custom_status : singleLineText(req.body?.custom_status, 0, 60, 'Status');
    const banner = req.body?.banner === undefined ? (user.banner || '') : bannerValue(req.body?.banner);
    const pronouns = req.body?.pronouns === undefined ? (user.pronouns || '') : singleLineText(req.body?.pronouns, 0, 24, 'Pronomes');
    const profileColor = req.body?.profile_color === undefined ? (user.profile_color || '') : hexColor(req.body?.profile_color);
    const profileTag = req.body?.profile_tag === undefined ? (user.profile_tag || '') : singleLineText(req.body?.profile_tag, 0, 10, 'Tag');
    const cosmeticsObj = req.body?.cosmetics === undefined ? parseCosmetics(user.cosmetics) : sanitizeCosmetics(req.body?.cosmetics);
    const cosmeticsJson = JSON.stringify(cosmeticsObj);
    run(
      'UPDATE users SET display_name=?,avatar=?,bio=?,custom_status=?,banner=?,pronouns=?,profile_color=?,profile_tag=?,cosmetics=? WHERE id=?',
      name, avatar, bio, customStatus, banner, pronouns, profileColor, profileTag, cosmeticsJson, user.id
    );
    const updatedUser: User = {
      ...user, display_name: name, avatar, bio, custom_status: customStatus,
      banner, pronouns, profile_color: profileColor, profile_tag: profileTag, cosmetics: cosmeticsObj,
    };
    const publicUpdate = publicUser(updatedUser);
    for (const c of clients) if (c.session.user.id === user.id) {
      c.session.user = updatedUser;
      if (c.voice) { c.voice.name = name; c.voice.avatar = avatar; broadcast(c.voice.serverId, { type: 'voice:update', voice: c.voice }); }
    }
    streams.updateViewerProfile(user.id, name, avatar);
    const serverUsers = new Set<string>();
    for (const row of all('SELECT server_id FROM server_members WHERE user_id=?', user.id)) {
      broadcast(row.server_id, { type: 'member:update', userId: user.id, member: publicUpdate });
      for (const m of all<{ user_id: string }>('SELECT user_id FROM server_members WHERE server_id=?', row.server_id)) serverUsers.add(m.user_id);
    }
    for (const peerId of relatedPeerIds(user.id)) {
      if (!serverUsers.has(peerId)) sendToUser(peerId, { type: 'user:update', user: publicUpdate });
    }
    res.json({ user: selfUser(updatedUser) });
  }));

  function formatServerRow(srv: Record<string, any>, myId: string, role?: string) {
    return {
      ...srv,
      role: role ?? srv.role,
      banner: srv.banner || '',
      description: srv.description || '',
      traits: parseJsonStringArray(srv.traits, 5),
      rules: parseJsonStringArray(srv.rules, 15),
      tag_text: srv.tag_text || '',
      tag_icon: srv.tag_icon || '',
      tag_color: srv.tag_color || '',
      allow_member_expressions: Number(srv.allow_member_expressions ?? 1) === 1,
      my_permissions: userPermissions(myId, srv.id),
      can_manage_expressions: canManageExpressions(myId, srv.id),
    };
  }

  api.get('/servers', route((_req, res) => {
    const myId = me(res).user.id;
    const rows = all('SELECT s.*,m.role FROM servers s JOIN server_members m ON m.server_id=s.id WHERE m.user_id=? ORDER BY m.joined_at,s.id', myId);
    res.json({ servers: rows.map((r) => formatServerRow(r, myId)) });
  }));
  api.post('/servers', route((req, res) => {
    const userId = me(res).user.id;
    limit(`server:${userId}`, 10, 3600_000);
    const name = text(req.body?.name, 1, 60, 'Nome do servidor');
    const serverId = id();
    const icon = image(req.body?.icon);
    transaction(() => {
      run('INSERT INTO servers(id,name,icon,owner_id,created_at) VALUES (?,?,?,?,?)', serverId, name, icon, userId, Date.now());
      run('INSERT INTO server_members VALUES (?,?,?,?)', serverId, userId, 'owner', Date.now());
      for (const [label, type, channelName] of [['CANAIS DE TEXTO', 'text', 'geral'], ['CANAIS DE VOZ', 'voice', 'Geral']]) {
        const categoryId = id();
        run('INSERT INTO categories VALUES (?,?,?,?)', categoryId, serverId, label, type === 'text' ? 0 : 1);
        run('INSERT INTO channels VALUES (?,?,?,?,?,?,?)', id(), serverId, categoryId, channelName, type, 0, Date.now());
      }
    });
    res.status(201).json({ server: formatServerRow(one('SELECT * FROM servers WHERE id=?', serverId)!, userId, 'owner') });
  }));
  api.get('/servers/:id', route((req, res) => {
    const serverId = String(req.params.id);
    const myId = me(res).user.id;
    const role = member(myId, serverId).role;
    const roleMap = memberRoleIdsMap(serverId);
    res.json({
      server: formatServerRow(one('SELECT * FROM servers WHERE id=?', serverId)!, myId, role),
      categories: all('SELECT * FROM categories WHERE server_id=? ORDER BY position,rowid', serverId),
      channels: all('SELECT * FROM channels WHERE server_id=? ORDER BY position,rowid', serverId),
      roles: serverRolesList(serverId),
      members: all('SELECT u.id,u.username,u.display_name,u.avatar,u.bio,u.custom_status,u.banner,u.pronouns,u.profile_color,u.profile_tag,u.cosmetics,u.presence_status,u.created_at,m.role,m.joined_at FROM server_members m JOIN users u ON u.id=m.user_id WHERE m.server_id=? ORDER BY m.role DESC,u.display_name', serverId)
        .map(u => {
          const eff = effectivePresence(u.id, u.presence_status);
          return { ...u, cosmetics: parseCosmetics(u.cosmetics), server_tag: serverTagOf(u.id), joined_at: Number(u.joined_at || 0), role_ids: roleMap.get(u.id) || [], online: eff.online, presence_status: eff.presence_status, activity: eff.activity && canSeeGame(myId, u.id) ? eff.activity : null };
        }),
      voices: [...clients].flatMap(c => c.voice?.serverId === serverId ? [c.voice] : []),
      cinemaChannels: cinema.activeChannels().filter(id => one('SELECT 1 FROM channels WHERE id=? AND server_id=?', id, serverId)),
      cinemaMeta: cinema.activeMeta().filter(m => one('SELECT 1 FROM channels WHERE id=? AND server_id=?', m.channelId, serverId)),
      radioChannels: [...channelRadios.values()].filter(r => r.serverId === serverId),
      streamViewers: streams.serverViewers(all<{ id: string }>('SELECT id FROM channels WHERE server_id=? AND type=?', serverId, 'voice').map(r => r.id)),
      streamThumbs: streams.serverThumbs(all<{ id: string }>('SELECT id FROM channels WHERE server_id=? AND type=?', serverId, 'voice').map(r => r.id)),
    });
  }));
  api.post('/streams/thumb/:channelId/:kind/:targetId', route((req, res) => {
    const user = me(res).user;
    const channelId = text(req.params.channelId, 1, 64, 'Canal');
    const kind = req.params.kind;
    const targetId = text(req.params.targetId, 1, 64, 'Transmissão');
    if (kind !== 'screen' && kind !== 'cinema') fail(400, 'Tipo inválido.');
    const row = channel(user.id, channelId);
    if (row.type !== 'voice') fail(400, 'Canal inválido.');
    const streamKey = `${kind}:${targetId}`;
    if (kind === 'screen') {
      if (targetId !== user.id) fail(403, 'Apenas quem transmite pode atualizar a miniatura.');
      if (![...clients].some(c => c.voice?.channelId === channelId && c.voice.userId === user.id && c.voice.screen)) {
        fail(404, 'Transmissão não encontrada.');
      }
    } else {
      if (targetId !== channelId || !cinema.activeChannels().includes(channelId)) fail(404, 'Sessão não encontrada.');
      if (![...clients].some(c => c.voice?.channelId === channelId && c.session.user.id === user.id)) {
        fail(403, 'Entre na chamada para enviar a miniatura.');
      }
    }
    limit(`stream-thumb:${user.id}:${streamKey}`, 4, 30_000);
    const parsed = parseThumbDataUrl(req.body?.dataUrl);
    if (!parsed) fail(400, `Miniatura inválida (JPEG/WebP até ${Math.floor(MAX_THUMB_BYTES / 1024)} KiB).`);
    const updatedAt = Date.now();
    streams.setThumb(channelId, streamKey, {
      mime: parsed.mime,
      data: parsed.data,
      updatedAt,
      ownerId: user.id,
      channelId,
      serverId: row.server_id,
    });
    broadcast(row.server_id, { type: 'stream:thumb', serverId: row.server_id, channelId, streamKey, updatedAt });
    res.json({ ok: true, updatedAt });
  }));
  api.get('/streams/thumb/:serverId/:channelId/:kind/:targetId', route((req, res) => {
    const user = me(res).user;
    const serverId = text(req.params.serverId, 1, 64, 'Servidor');
    const channelId = text(req.params.channelId, 1, 64, 'Canal');
    const kind = req.params.kind;
    const targetId = text(req.params.targetId, 1, 64, 'Transmissão');
    if (kind !== 'screen' && kind !== 'cinema') fail(400, 'Tipo inválido.');
    member(user.id, serverId);
    const streamKey = `${kind}:${targetId}`;
    const thumb = streams.getThumb(channelId, streamKey);
    if (!thumb || thumb.serverId !== serverId) { res.status(204).end(); return; }
    res.set({
      'Content-Type': thumb.mime,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=30',
      'Content-Length': String(thumb.data.length),
    });
    res.end(thumb.data);
  }));
  api.get('/radio/stations', route(async (req, res) => {
    const user = me(res).user;
    limit(`radio-browse:${user.id}`, 45, 60_000);
    const result = await queryRadioStations({
      category: req.query.category,
      country: req.query.country,
      q: req.query.q,
      offset: req.query.offset,
      limit: req.query.limit,
    });
    res.json(result);
  }));
  api.patch('/servers/:id', route((req, res) => {
    const serverId = String(req.params.id);
    const actorId = me(res).user.id;
    member(actorId, serverId);
    if (!hasPerm(actorId, serverId, PERM.MANAGE_SERVER)) fail(403, 'Sem permissão para editar este servidor.');
    const existing = one('SELECT * FROM servers WHERE id=?', serverId)!;
    const name = req.body?.name === undefined ? existing.name : text(req.body.name, 1, 60, 'Nome');
    const nextIcon = req.body?.icon === undefined ? existing.icon : image(req.body.icon);
    const nextBanner = req.body?.banner === undefined ? (existing.banner || '') : bannerValue(req.body.banner);
    const nextDesc = req.body?.description === undefined ? (existing.description || '') : text(req.body.description, 0, 300, 'Descrição');
    let nextTraits = existing.traits || '[]';
    if (req.body?.traits !== undefined) {
      if (!Array.isArray(req.body.traits)) fail(400, 'Características inválidas.');
      const cleaned = req.body.traits.slice(0, 5).map((t: unknown) => singleLineText(t, 1, 32, 'Característica'));
      nextTraits = JSON.stringify(cleaned);
    }
    let nextRules = existing.rules || '[]';
    if (req.body?.rules !== undefined) {
      if (!Array.isArray(req.body.rules)) fail(400, 'Regras inválidas.');
      const cleaned = req.body.rules.slice(0, 15).map((r: unknown) => singleLineText(r, 1, 200, 'Regra'));
      nextRules = JSON.stringify(cleaned);
    }
    const nextTagText = req.body?.tag_text === undefined ? (existing.tag_text || '') : singleLineText(req.body.tag_text, 0, 8, 'Tag do servidor');
    const nextTagIcon = req.body?.tag_icon === undefined ? (existing.tag_icon || '') : singleLineText(req.body.tag_icon, 0, 8, 'Ícone da tag');
    const nextTagColor = req.body?.tag_color === undefined ? (existing.tag_color || '') : hexColor(req.body.tag_color);
    const nextAllowExpr = req.body?.allow_member_expressions === undefined
      ? Number(existing.allow_member_expressions ?? 1)
      : (req.body.allow_member_expressions ? 1 : 0);
    run(
      'UPDATE servers SET name=?,icon=?,banner=?,description=?,traits=?,rules=?,tag_text=?,tag_icon=?,tag_color=?,allow_member_expressions=? WHERE id=?',
      name, nextIcon, nextBanner, nextDesc, nextTraits, nextRules, nextTagText, nextTagIcon, nextTagColor, nextAllowExpr, serverId,
    );
    logAudit(serverId, actorId, 'server.update', name);
    const updated = one('SELECT * FROM servers WHERE id=?', serverId)!;
    broadcast(serverId, {
      type: 'server:update',
      server: {
        id: serverId, name, icon: nextIcon, banner: nextBanner, description: nextDesc,
        traits: parseJsonStringArray(nextTraits, 5), rules: parseJsonStringArray(nextRules, 15),
        tag_text: nextTagText, tag_icon: nextTagIcon, tag_color: nextTagColor,
        allow_member_expressions: nextAllowExpr === 1,
      },
    });
    res.json({ ok: true, server: formatServerRow(updated, actorId) });
  }));
  api.delete('/servers/:id/members/:userId', route(async (req, res) => {
    const serverId = String(req.params.id);
    const targetId = String(req.params.userId);
    const actorId = me(res).user.id;
    const srv = one('SELECT owner_id FROM servers WHERE id=?', serverId);
    if (!srv) fail(404, 'Servidor não encontrado.');
    if (targetId === srv.owner_id) fail(400, 'O owner não pode ser removido.');
    if (actorId !== targetId) {
      member(actorId, serverId);
      if (!hasPerm(actorId, serverId, PERM.KICK_MEMBERS)) fail(403, 'Sem permissão para expulsar membros.');
    } else {
      member(actorId, serverId);
    }
    const targetUser = one<{ display_name: string }>('SELECT display_name FROM users WHERE id=?', targetId);
    transaction(() => {
      run('DELETE FROM member_roles WHERE server_id=? AND user_id=?', serverId, targetId);
      run('DELETE FROM server_members WHERE server_id=? AND user_id=?', serverId, targetId);
    });
    if (actorId !== targetId) logAudit(serverId, actorId, 'member.kick', targetUser?.display_name || targetId);
    for (const c of clients) if (c.session.user.id === targetId && c.voice?.serverId === serverId) {
      await leaveVoice(c); send(c, { type: 'voice:ended', reason: 'Você saiu do servidor.' });
    }
    broadcast(serverId, { type: 'member:leave', userId: targetId });
    res.json({ ok: true });
  }));

  api.post('/servers/:id/categories', route((req, res) => {
    const serverId = String(req.params.id);
    const actorId = me(res).user.id;
    member(actorId, serverId);
    if (!hasPerm(actorId, serverId, PERM.MANAGE_CHANNELS)) fail(403, 'Sem permissão para criar categorias.');
    const name = text(req.body?.name, 1, 40, 'Categoria');
    const categoryId = id();
    const pos = Date.now();
    run('INSERT INTO categories VALUES (?,?,?,?)', categoryId, serverId, name, pos);
    const created = { id: categoryId, server_id: serverId, name, position: pos };
    logAudit(serverId, actorId, 'category.create', name);
    broadcast(serverId, { type: 'category:create', category: created });
    res.status(201).json({ id: categoryId, category: created });
  }));
  api.patch('/categories/:id', route((req, res) => {
    const row = one('SELECT * FROM categories WHERE id=?', String(req.params.id));
    if (!row) fail(404, 'Categoria não encontrada.');
    const actorId = me(res).user.id;
    member(actorId, row.server_id);
    if (!hasPerm(actorId, row.server_id, PERM.MANAGE_CHANNELS)) fail(403, 'Sem permissão para editar categorias.');
    const name = text(req.body?.name, 1, 40, 'Categoria');
    run('UPDATE categories SET name=? WHERE id=?', name, row.id);
    logAudit(row.server_id, actorId, 'category.update', name);
    broadcast(row.server_id, { type: 'category:update', category: { ...row, name } });
    res.json({ ok: true });
  }));
  api.delete('/categories/:id', route((req, res) => {
    const row = one('SELECT * FROM categories WHERE id=?', String(req.params.id));
    if (!row) fail(404, 'Categoria não encontrada.');
    const actorId = me(res).user.id;
    member(actorId, row.server_id);
    if (!hasPerm(actorId, row.server_id, PERM.MANAGE_CHANNELS)) fail(403, 'Sem permissão para excluir categorias.');
    run('DELETE FROM categories WHERE id=?', row.id);
    logAudit(row.server_id, actorId, 'category.delete', row.name);
    broadcast(row.server_id, { type: 'category:delete', categoryId: row.id });
    res.json({ ok: true });
  }));

  api.post('/servers/:id/channels', route((req, res) => {
    const serverId = String(req.params.id);
    const actorId = me(res).user.id;
    member(actorId, serverId);
    if (!hasPerm(actorId, serverId, PERM.MANAGE_CHANNELS)) fail(403, 'Sem permissão para criar canais.');
    const name = text(req.body?.name, 1, 40, 'Canal');
    if (!['text','voice'].includes(req.body?.type)) fail(400, 'Tipo de canal inválido.');
    const categoryId = req.body.category_id || null;
    if (categoryId && !one('SELECT id FROM categories WHERE id=? AND server_id=?', String(categoryId), serverId)) fail(400, 'Categoria inválida.');
    const channelId = id();
    const now = Date.now();
    run('INSERT INTO channels VALUES (?,?,?,?,?,?,?)', channelId, serverId, categoryId, name, req.body.type, now, now);
    const created = { id: channelId, server_id: serverId, category_id: categoryId, name, type: req.body.type };
    logAudit(serverId, actorId, 'channel.create', name);
    broadcast(serverId, { type: 'channel:create', channel: created });
    res.status(201).json({ id: channelId, channel: created });
  }));
  api.patch('/channels/:id', route((req, res) => {
    const actorId = me(res).user.id;
    const row = channel(actorId, String(req.params.id));
    if (!hasPerm(actorId, row.server_id, PERM.MANAGE_CHANNELS)) fail(403, 'Sem permissão para editar canais.');
    const name = text(req.body?.name, 1, 40, 'Canal');
    run('UPDATE channels SET name=? WHERE id=?', name, row.id);
    logAudit(row.server_id, actorId, 'channel.update', name);
    broadcast(row.server_id, { type: 'channel:update', channel: { ...row, name } }); res.json({ ok: true });
  }));
  api.delete('/channels/:id', route(async (req, res) => {
    const actorId = me(res).user.id;
    const row = channel(actorId, String(req.params.id));
    if (!hasPerm(actorId, row.server_id, PERM.MANAGE_CHANNELS)) fail(403, 'Sem permissão para excluir canais.');
    const files = all('SELECT a.id FROM attachments a JOIN messages m ON m.id=a.message_id WHERE m.channel_id=?', row.id);
    cinema.removeChannel(row.id);
    run('DELETE FROM channels WHERE id=?', row.id);
    removeUploads(files.map(file => file.id));
    logAudit(row.server_id, actorId, 'channel.delete', row.name);
    for (const c of clients) if (c.voice?.channelId === row.id) { await leaveVoice(c); send(c, { type: 'voice:ended', reason: 'Canal excluído.' }); }
    broadcast(row.server_id, { type: 'channel:delete', channelId: row.id }); res.json({ ok: true });
  }));

  api.get('/servers/:id/invites', route((req, res) => {
    const serverId = String(req.params.id);
    const actorId = me(res).user.id;
    member(actorId, serverId);
    if (!hasPerm(actorId, serverId, PERM.MANAGE_SERVER)) fail(403, 'Sem permissão para ver convites.');
    const invites = all(
      `SELECT i.code, i.created_at, i.expires_at, u.display_name AS inviter_name, u.username AS inviter_username
       FROM invites i LEFT JOIN users u ON u.id=i.created_by
       WHERE i.server_id=? AND i.expires_at>? ORDER BY i.created_at DESC`,
      serverId, Date.now(),
    );
    res.json({ invites });
  }));
  api.post('/servers/:id/invites', route((req, res) => {
    const serverId = String(req.params.id);
    const actorId = me(res).user.id;
    member(actorId, serverId);
    if (!hasPerm(actorId, serverId, PERM.MANAGE_SERVER)) fail(403, 'Sem permissão para criar convites.');
    limit(`invite:${actorId}`, 20, 3600_000);
    const code = crypto.randomBytes(18).toString('base64url');
    const expires = Date.now() + 7 * 86400_000;
    run('INSERT INTO invites VALUES (?,?,?,?,?)', code, serverId, actorId, Date.now(), expires);
    logAudit(serverId, actorId, 'invite.create', code.slice(0, 10));
    res.status(201).json({ code, expires_at: expires });
  }));
  api.delete('/invites/:code', route((req, res) => {
    const row = one('SELECT * FROM invites WHERE code=?', String(req.params.code));
    if (!row) fail(404, 'Convite não encontrado.');
    const actorId = me(res).user.id;
    member(actorId, row.server_id);
    if (!hasPerm(actorId, row.server_id, PERM.MANAGE_SERVER)) fail(403, 'Sem permissão para revogar convites.');
    run('DELETE FROM invites WHERE code=?', row.code);
    logAudit(row.server_id, actorId, 'invite.revoke', row.code.slice(0, 10));
    res.json({ ok: true });
  }));
  function invite(code: string) {
    const row = one('SELECT i.*,s.name,s.icon FROM invites i JOIN servers s ON s.id=i.server_id WHERE i.code=? AND i.expires_at>?', code, Date.now());
    if (!row) fail(404, 'Convite inválido ou expirado.');
    return row;
  }
  api.get('/invites/:code', route((req, res) => {
    const row = invite(String(req.params.code));
    const memberCount = Number(one<{ count: number }>('SELECT COUNT(*) AS count FROM server_members WHERE server_id=?', row.server_id)?.count || 0);
    res.json({ invite: {
      code: row.code, server_id: row.server_id, name: row.name, icon: row.icon, expires_at: row.expires_at,
      member_count: memberCount, is_member: !!membership(me(res).user.id, row.server_id),
    } });
  }));
  api.post('/invites/:code/accept', route((req, res) => {
    const row = invite(String(req.params.code));
    const u = me(res).user;
    if (isBannedFromServer(u.id, row.server_id)) fail(403, 'Você está banido deste servidor.');
    const now = Date.now();
    const inserted = run('INSERT OR IGNORE INTO server_members VALUES (?,?,?,?)', row.server_id, u.id, 'member', now);
    if (inserted.changes) broadcast(row.server_id, { type: 'member:join', userId: u.id, member: { ...publicUser(u), role: 'member', joined_at: now, role_ids: [] } });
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
    const spoiler = req.query.spoiler === '1' || req.query.spoiler === 'true' ? 1 : 0;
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
      const total = one('SELECT coalesce((SELECT sum(size) FROM attachments),0) + coalesce((SELECT sum(size) FROM dm_attachments),0) AS size')!.size;
      const own = one('SELECT coalesce((SELECT sum(a.size) FROM attachments a JOIN messages m ON m.id=a.message_id WHERE m.user_id=?),0) + coalesce((SELECT sum(a.size) FROM dm_attachments a JOIN dm_messages m ON m.id=a.message_id WHERE m.user_id=?),0) AS size', me(res).user.id, me(res).user.id)!.size;
      if (total + size > 2 * 1024 ** 3 || own + size > 250 * 1024 ** 2) fail(413, 'Limite de armazenamento atingido. Apague anexos antigos.');
      const bytes = Buffer.concat(chunks), fileId = id();
      const detectedMime = mediaType(bytes);
      fs.writeFileSync(uploadPath(fileId), bytes, { flag: 'wx', mode: 0o600 });
      let messageId: number;
      try {
        messageId = transaction(() => {
          const result = run('INSERT INTO messages(channel_id,user_id,content,created_at,reply_to_id) VALUES (?,?,?,?,?)', row.id, me(res).user.id, caption, Date.now(), replyToId);
          const value = Number(result.lastInsertRowid);
          run('INSERT INTO attachments(id,message_id,name,mime,size,spoiler) VALUES (?,?,?,?,?,?)', fileId, value, name, detectedMime, size, spoiler);
          return value;
        });
      } catch (error) { removeUploads([fileId]); throw error; }
      if (detectedMime === 'image/gif') {
        try { indexGifBytes(bytes, name, caption, me(res).user.id); } catch {}
      }
      const message = hydrateMessage(messageId);
      const mentions = extractChannelMentions(row.server_id, caption, me(res).user.id);
      const serverName = one<{ name: string }>('SELECT name FROM servers WHERE id=?', row.server_id)?.name || '';
      broadcast(row.server_id, { type: 'message:new', message, mentions, channelName: row.name, serverName }); res.status(201).json({ message });
    } finally { uploadsInFlight--; }
  }));

  function extractChannelMentions(serverId: string, content: string, authorId: string) {
    const clean = (content || '').replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]+`/g, ' ');
    const everyone = /(?:^|[\s([{\-.,!?;:])@everyone(?=$|[\s)\]}\-.,!?;:])/i.test(clean);
    const here = /(?:^|[\s([{\-.,!?;:])@here(?=$|[\s)\]}\-.,!?;:])/i.test(clean);
    const roleTokenIds = new Set<string>();
    for (const m of clean.matchAll(/<@&([0-9a-f-]{36})>/gi)) roleTokenIds.add(m[1].toLowerCase());
    const atTokens = new Set<string>();
    for (const m of clean.matchAll(/(?:^|[\s([{\-.,!?;:])@([A-Za-z0-9_]{2,32})(?=$|[\s)\]}\-.,!?;:])/g)) {
      const tok = m[1].toLowerCase();
      if (tok !== 'everyone' && tok !== 'here') atTokens.add(tok);
    }
    if (!everyone && !here && roleTokenIds.size === 0 && atTokens.size === 0) {
      return { everyone: false, here: false, roleIds: [] as string[], userIds: [] as string[] };
    }
    const serverMembers = all<{ id: string; username: string }>(
      'SELECT u.id, u.username FROM server_members m JOIN users u ON u.id=m.user_id WHERE m.server_id=?',
      serverId,
    );
    const serverRoles = all<{ id: string; name: string }>(
      'SELECT id, name FROM server_roles WHERE server_id=?',
      serverId,
    );
    const matchedRoleIds = new Set<string>();
    for (const role of serverRoles) {
      if (roleTokenIds.has(role.id.toLowerCase()) || atTokens.has(role.name.trim().toLowerCase())) {
        matchedRoleIds.add(role.id);
      }
    }
    const userIds = new Set<string>();
    for (const m of serverMembers) {
      if (m.id === authorId) continue;
      if (everyone || (here && isOnline(m.id)) || atTokens.has(m.username.toLowerCase())) {
        userIds.add(m.id);
      }
    }
    if (matchedRoleIds.size > 0) {
      const roleIdList = [...matchedRoleIds];
      const placeholders = roleIdList.map(() => '?').join(',');
      const roleHolders = all<{ user_id: string }>(
        `SELECT DISTINCT user_id FROM member_roles WHERE server_id=? AND role_id IN (${placeholders})`,
        serverId,
        ...roleIdList,
      );
      for (const holder of roleHolders) {
        if (holder.user_id !== authorId) userIds.add(holder.user_id);
      }
    }
    return {
      everyone,
      here,
      roleIds: [...matchedRoleIds],
      userIds: [...userIds],
    };
  }

  api.post('/channels/:id/messages', route(async (req, res) => {
    const sender = me(res).user;
    const row = channel(sender.id, String(req.params.id));
    if (row.type !== 'text') fail(400, 'Escolha um canal de texto.');
    limit(`chat:${sender.id}`, 8, 3000);
    const content = text(req.body?.content, 1, 4000, 'Mensagem');
    const replyRaw = req.body?.reply_to_id == null ? null : Number(req.body.reply_to_id);
    let replyToId: number | null = null;
    if (replyRaw !== null) {
      if (!Number.isSafeInteger(replyRaw) || !one('SELECT id FROM messages WHERE id=? AND channel_id=?', replyRaw, row.id)) fail(400, 'Mensagem respondida inválida.');
      replyToId = replyRaw;
    }
    const botPayload = await tryBuildResenxPayload(content, sender, { kind: 'channel', serverId: row.server_id });
    if (botPayload) {
      channel(sender.id, String(req.params.id));
      ensureResenxBotUser();
      const result = run('INSERT INTO messages(channel_id,user_id,content,created_at,reply_to_id) VALUES (?,?,?,?,?)', row.id, RESENX_BOT_ID, botPayload, Date.now(), replyToId);
      const message = hydrateMessage(Number(result.lastInsertRowid));
      const serverName = one<{ name: string }>('SELECT name FROM servers WHERE id=?', row.server_id)?.name || '';
      broadcast(row.server_id, { type: 'message:new', message, mentions: { everyone: false, here: false, roleIds: [], userIds: [] }, channelName: row.name, serverName });
      res.status(201).json({ message });
      return;
    }
    const result = run('INSERT INTO messages(channel_id,user_id,content,created_at,reply_to_id) VALUES (?,?,?,?,?)', row.id, sender.id, content, Date.now(), replyToId);
    const message = hydrateMessage(Number(result.lastInsertRowid));
    const mentions = extractChannelMentions(row.server_id, content, sender.id);
    const serverName = one<{ name: string }>('SELECT name FROM servers WHERE id=?', row.server_id)?.name || '';
    broadcast(row.server_id, { type: 'message:new', message, mentions, channelName: row.name, serverName }); res.status(201).json({ message });
  }));

  api.post('/messages/:id/reactions', route((req, res) => {
    const msgId = Number(req.params.id);
    if (!Number.isSafeInteger(msgId)) fail(400, 'Mensagem inválida.');
    const message = one('SELECT * FROM messages WHERE id=?', msgId);
    if (!message) fail(404, 'Mensagem não encontrada.');
    const row = channel(me(res).user.id, message.channel_id);
    const emoji = text(req.body?.emoji, 1, 72, 'Emoji');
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
    const myId = me(res).user.id;
    const row = channel(myId, message.channel_id);
    if (method === 'patch') {
      if (message.user_id !== myId) fail(403, 'Você só pode alterar suas mensagens.');
      const hasAttachment = !!one('SELECT id FROM attachments WHERE message_id=?', message.id);
      run('UPDATE messages SET content=?,edited_at=? WHERE id=?', text(req.body?.content, hasAttachment ? 0 : 1, 4000, 'Mensagem'), Date.now(), message.id);
      broadcast(row.server_id, { type: 'message:update', message: hydrateMessage(Number(message.id)) });
    } else {
      const canDeleteBot = message.user_id === RESENX_BOT_ID && isResenxInvoker(message.content, myId);
      if (message.user_id !== myId && !canDeleteBot && !hasPerm(myId, row.server_id, PERM.MANAGE_MESSAGES)) {
        fail(403, 'Você só pode apagar suas mensagens.');
      }
      const file = one('SELECT id FROM attachments WHERE message_id=?', message.id);
      run('DELETE FROM pinned_messages WHERE scope=? AND scope_id=? AND message_id=?', 'channel', message.channel_id, message.id);
      run('DELETE FROM messages WHERE id=?', message.id);
      if (file) removeUploads([file.id]);
      broadcast(row.server_id, { type: 'message:delete', channelId: message.channel_id, id: message.id });
    }
    res.json({ ok: true });
  }));

  // ---------- Mensagens fixadas (Canais & DMs) ----------
  function hydrateChannelPins(channelId: string) {
    const pinRows = all<{ message_id: number; pinned_by: string; pinned_at: number; pinned_by_name: string }>(
      `SELECT p.message_id, p.pinned_by, p.pinned_at, u.display_name AS pinned_by_name
       FROM pinned_messages p JOIN users u ON u.id = p.pinned_by
       WHERE p.scope='channel' AND p.scope_id=? ORDER BY p.pinned_at DESC LIMIT 50`,
      channelId,
    );
    if (!pinRows.length) return [];
    const ids = pinRows.map(r => r.message_id);
    const placeholders = ids.map(() => '?').join(',');
    const hydrated = hydrateMessages(all(`${messageSQL} WHERE m.channel_id=? AND m.id IN (${placeholders})`, channelId, ...ids)) as Array<Record<string, any>>;
    const byId = new Map(hydrated.map(m => [Number(m.id), m]));
    return pinRows
      .map(pr => {
        const msg = byId.get(pr.message_id);
        return msg ? { ...msg, pinned_at: pr.pinned_at, pinned_by: pr.pinned_by, pinned_by_name: pr.pinned_by_name } : null;
      })
      .filter(Boolean);
  }

  function hydrateDmPins(threadId: string) {
    const pinRows = all<{ message_id: number; pinned_by: string; pinned_at: number; pinned_by_name: string }>(
      `SELECT p.message_id, p.pinned_by, p.pinned_at, u.display_name AS pinned_by_name
       FROM pinned_messages p JOIN users u ON u.id = p.pinned_by
       WHERE p.scope='dm' AND p.scope_id=? ORDER BY p.pinned_at DESC LIMIT 50`,
      threadId,
    );
    if (!pinRows.length) return [];
    const ids = pinRows.map(r => r.message_id);
    const placeholders = ids.map(() => '?').join(',');
    const hydrated = hydrateDmMessages(all(`${dmMessageSQL} WHERE m.thread_id=? AND m.id IN (${placeholders})`, threadId, ...ids)) as Array<Record<string, any>>;
    const byId = new Map(hydrated.map(m => [Number(m.id), m]));
    return pinRows
      .map(pr => {
        const msg = byId.get(pr.message_id);
        return msg ? { ...msg, pinned_at: pr.pinned_at, pinned_by: pr.pinned_by, pinned_by_name: pr.pinned_by_name } : null;
      })
      .filter(Boolean);
  }

  api.get('/channels/:id/pins', route((req, res) => {
    const row = channel(me(res).user.id, String(req.params.id));
    res.json({ pins: hydrateChannelPins(row.id) });
  }));

  api.post('/channels/:id/pins/:msgId', route((req, res) => {
    const myId = me(res).user.id;
    const row = channel(myId, String(req.params.id));
    const msgId = Number(req.params.msgId);
    const msg = one<{ id: number; user_id: string }>('SELECT id, user_id FROM messages WHERE id=? AND channel_id=?', msgId, row.id);
    if (!msg) fail(404, 'Mensagem não encontrada.');
    if (msg.user_id !== myId && !hasPerm(myId, row.server_id, PERM.MANAGE_MESSAGES)) {
      fail(403, 'Sem permissão para fixar mensagens de outros membros.');
    }
    const existing = one('SELECT 1 FROM pinned_messages WHERE scope=? AND scope_id=? AND message_id=?', 'channel', row.id, msgId);
    if (!existing) {
      const total = one<{ n: number }>('SELECT count(*) AS n FROM pinned_messages WHERE scope=? AND scope_id=?', 'channel', row.id)?.n || 0;
      if (total >= 50) fail(400, 'Este canal já atingiu o limite de 50 mensagens fixadas.');
      run('INSERT INTO pinned_messages(scope,scope_id,message_id,pinned_by,pinned_at) VALUES (?,?,?,?,?)', 'channel', row.id, msgId, myId, Date.now());
      broadcast(row.server_id, { type: 'pins:update', scope: 'channel', scopeId: row.id });
    }
    res.status(201).json({ ok: true });
  }));

  api.delete('/channels/:id/pins/:msgId', route((req, res) => {
    const myId = me(res).user.id;
    const row = channel(myId, String(req.params.id));
    const msgId = Number(req.params.msgId);
    const pin = one<{ pinned_by: string }>('SELECT pinned_by FROM pinned_messages WHERE scope=? AND scope_id=? AND message_id=?', 'channel', row.id, msgId);
    if (!pin) fail(404, 'Mensagem não está fixada.');
    const msg = one<{ user_id: string }>('SELECT user_id FROM messages WHERE id=? AND channel_id=?', msgId, row.id);
    if (pin.pinned_by !== myId && msg?.user_id !== myId && !hasPerm(myId, row.server_id, PERM.MANAGE_MESSAGES)) {
      fail(403, 'Sem permissão para desafixar esta mensagem.');
    }
    run('DELETE FROM pinned_messages WHERE scope=? AND scope_id=? AND message_id=?', 'channel', row.id, msgId);
    broadcast(row.server_id, { type: 'pins:update', scope: 'channel', scopeId: row.id });
    res.json({ ok: true });
  }));

  api.get('/dms/:id/pins', route((req, res) => {
    const thread = dmParticipant(me(res).user.id, String(req.params.id));
    res.json({ pins: hydrateDmPins(thread.id) });
  }));

  api.post('/dms/:id/pins/:msgId', route((req, res) => {
    const myId = me(res).user.id;
    const thread = dmParticipant(myId, String(req.params.id));
    const msgId = Number(req.params.msgId);
    const msg = one<{ id: number }>('SELECT id FROM dm_messages WHERE id=? AND thread_id=?', msgId, thread.id);
    if (!msg) fail(404, 'Mensagem não encontrada.');
    const existing = one('SELECT 1 FROM pinned_messages WHERE scope=? AND scope_id=? AND message_id=?', 'dm', thread.id, msgId);
    if (!existing) {
      const total = one<{ n: number }>('SELECT count(*) AS n FROM pinned_messages WHERE scope=? AND scope_id=?', 'dm', thread.id)?.n || 0;
      if (total >= 50) fail(400, 'Esta conversa já atingiu o limite de 50 mensagens fixadas.');
      run('INSERT INTO pinned_messages(scope,scope_id,message_id,pinned_by,pinned_at) VALUES (?,?,?,?,?)', 'dm', thread.id, msgId, myId, Date.now());
      sendToUser(thread.user1_id, { type: 'pins:update', scope: 'dm', scopeId: thread.id });
      sendToUser(thread.user2_id, { type: 'pins:update', scope: 'dm', scopeId: thread.id });
    }
    res.status(201).json({ ok: true });
  }));

  api.delete('/dms/:id/pins/:msgId', route((req, res) => {
    const myId = me(res).user.id;
    const thread = dmParticipant(myId, String(req.params.id));
    const msgId = Number(req.params.msgId);
    run('DELETE FROM pinned_messages WHERE scope=? AND scope_id=? AND message_id=?', 'dm', thread.id, msgId);
    sendToUser(thread.user1_id, { type: 'pins:update', scope: 'dm', scopeId: thread.id });
    sendToUser(thread.user2_id, { type: 'pins:update', scope: 'dm', scopeId: thread.id });
    res.json({ ok: true });
  }));

  // ---------- Perfis completos, notas privadas, amizades e bloqueios ----------
  api.get('/users/:id/profile', route(async (req, res) => {
    const myId = me(res).user.id;
    const targetId = String(req.params.id);
    const target = one('SELECT id,username,display_name,email,avatar,bio,custom_status,banner,pronouns,profile_color,profile_tag,cosmetics,presence_status,created_at FROM users WHERE id=?', targetId) as User | undefined;
    if (!target) fail(404, 'Usuário não encontrado.');
    if (!canInteractWithUser(myId, targetId)) fail(403, 'Sem permissão para ver este perfil.');
    const showcase = await cartinha.getPublicProfile(targetId, req.query.cartinha === 'open');
    if (!canInteractWithUser(myId, targetId)) fail(403, 'Sem permissão para ver este perfil.');
    const mutualFriends = myId === targetId ? [] : all(
      `SELECT u.id,u.username,u.display_name,u.avatar,u.custom_status,u.profile_tag,u.cosmetics,u.presence_status
       FROM friendships f1
       JOIN friendships f2 ON f1.friend_id=f2.friend_id
       JOIN users u ON u.id=f1.friend_id
       WHERE f1.user_id=? AND f1.status='accepted' AND f2.user_id=? AND f2.status='accepted'
       ORDER BY u.display_name`,
      myId, targetId
    ).map(u => {
      const eff = effectivePresence(u.id, u.presence_status);
      return { ...u, cosmetics: parseCosmetics(u.cosmetics), online: eff.online, presence_status: eff.presence_status, activity: eff.activity && canSeeGame(myId, u.id) ? eff.activity : null };
    });
    const mutualServers = myId === targetId ? [] : all(
      `SELECT s.id,s.name,s.icon,m2.role AS role
       FROM server_members m1
       JOIN server_members m2 ON m1.server_id=m2.server_id
       JOIN servers s ON s.id=m1.server_id
       WHERE m1.user_id=? AND m2.user_id=?
       ORDER BY s.name`,
      myId, targetId
    );
    const ownedCount = Number(one('SELECT count(*) AS n FROM servers WHERE owner_id=?', targetId)?.n || 0);
    const noteRow = one('SELECT note FROM user_notes WHERE owner_id=? AND target_id=?', myId, targetId);
    res.json({
      user: publicUser({ ...target, presence_status: undefined }, myId),
      relationship: relationshipBetween(myId, targetId),
      mutual_friends: mutualFriends,
      mutual_servers: mutualServers,
      owned_server_count: ownedCount,
      note: noteRow?.note || '',
      cartinha: null, ...showcase,
    });
  }));

  api.put('/users/:id/note', route((req, res) => {
    const myId = me(res).user.id;
    const targetId = String(req.params.id);
    if (!one('SELECT id FROM users WHERE id=?', targetId)) fail(404, 'Usuário não encontrado.');
    if (!canInteractWithUser(myId, targetId)) fail(403, 'Sem permissão para anotar neste perfil.');
    const note = text(req.body?.note ?? '', 0, 250, 'Nota');
    if (!note) run('DELETE FROM user_notes WHERE owner_id=? AND target_id=?', myId, targetId);
    else run(
      'INSERT INTO user_notes(owner_id,target_id,note,updated_at) VALUES (?,?,?,?) ON CONFLICT(owner_id,target_id) DO UPDATE SET note=excluded.note, updated_at=excluded.updated_at',
      myId, targetId, note, Date.now()
    );
    res.json({ ok: true, note });
  }));

  api.get('/friends', route((_req, res) => {
    const myId = me(res).user.id;
    const friends = all(
      `SELECT u.id,u.username,u.display_name,u.avatar,u.bio,u.custom_status,u.banner,u.pronouns,u.profile_color,u.profile_tag,u.cosmetics,u.presence_status,u.created_at,f.accepted_at AS friends_since
       FROM friendships f JOIN users u ON u.id=f.friend_id
       WHERE f.user_id=? AND f.status='accepted'
       ORDER BY u.display_name`,
      myId
    ).map(u => {
      const eff = effectivePresence(u.id, u.presence_status);
      return { ...u, cosmetics: parseCosmetics(u.cosmetics), online: eff.online, presence_status: eff.presence_status, activity: eff.activity && canSeeGame(myId, u.id) ? eff.activity : null };
    });
    const incoming = all(
      `SELECT u.id,u.username,u.display_name,u.avatar,u.custom_status,u.profile_tag,u.cosmetics,u.presence_status,f.created_at
       FROM friendships f JOIN users u ON u.id=f.user_id
       WHERE f.friend_id=? AND f.status='pending'
       ORDER BY f.created_at DESC`,
      myId
    ).map(u => {
      const eff = effectivePresence(u.id, u.presence_status);
      return { ...u, cosmetics: parseCosmetics(u.cosmetics), online: eff.online, presence_status: eff.presence_status, activity: eff.activity && canSeeGame(myId, u.id) ? eff.activity : null };
    });
    const outgoing = all(
      `SELECT u.id,u.username,u.display_name,u.avatar,u.custom_status,u.profile_tag,u.cosmetics,u.presence_status,f.created_at
       FROM friendships f JOIN users u ON u.id=f.friend_id
       WHERE f.user_id=? AND f.status='pending'
       ORDER BY f.created_at DESC`,
      myId
    ).map(u => {
      const eff = effectivePresence(u.id, u.presence_status);
      return { ...u, cosmetics: parseCosmetics(u.cosmetics), online: eff.online, presence_status: eff.presence_status, activity: eff.activity && canSeeGame(myId, u.id) ? eff.activity : null };
    });
    const blocked = all(
      `SELECT u.id,u.username,u.display_name,u.avatar,f.created_at
       FROM friendships f JOIN users u ON u.id=f.friend_id
       WHERE f.user_id=? AND f.status='blocked'
       ORDER BY f.created_at DESC`,
      myId
    );
    res.json({ friends, incoming, outgoing, blocked });
  }));

  api.post('/friends/request', route((req, res) => {
    const myId = me(res).user.id;
    const target = req.body?.userId
      ? one('SELECT id,username FROM users WHERE id=? AND id NOT LIKE \'bot:%\'', String(req.body.userId))
      : one('SELECT id,username FROM users WHERE username=? AND id NOT LIKE \'bot:%\'', text(req.body?.username, 1, 32, 'Username').replace(/^@/, '').toLowerCase());
    if (!target) fail(404, 'Usuário não encontrado.');
    if (target.id === myId) fail(400, 'Você não pode adicionar a si mesmo.');
    if (isBlockedEitherWay(myId, target.id)) fail(403, 'Não foi possível enviar solicitação para este usuário.');
    const rel = relationshipBetween(myId, target.id);
    if (rel.status === 'friends') fail(409, 'Vocês já são amigos.');
    if (rel.status === 'pending_outgoing') fail(409, 'Solicitação de amizade já enviada.');
    const now = Date.now();
    if (rel.status === 'pending_incoming') {
      transaction(() => {
        run("UPDATE friendships SET status='accepted', accepted_at=? WHERE user_id=? AND friend_id=? AND status='pending'", now, target.id, myId);
        run("INSERT OR REPLACE INTO friendships(user_id,friend_id,status,created_at,accepted_at) VALUES (?,?,'accepted',?,?)", myId, target.id, now, now);
      });
      sendToUser(myId, { type: 'friend:update' });
      sendToUser(target.id, { type: 'friend:update' });
      res.json({ status: 'friends' });
      return;
    }
    limit(`friendreq:${myId}`, 30, 3600_000);
    run("INSERT INTO friendships(user_id,friend_id,status,created_at,accepted_at) VALUES (?,?,'pending',?,NULL)", myId, target.id, now);
    sendToUser(myId, { type: 'friend:update' });
    sendToUser(target.id, { type: 'friend:update' });
    res.status(201).json({ status: 'pending_outgoing' });
  }));

  api.post('/friends/:userId/accept', route((req, res) => {
    const myId = me(res).user.id;
    const targetId = String(req.params.userId);
    const pending = one("SELECT 1 FROM friendships WHERE user_id=? AND friend_id=? AND status='pending'", targetId, myId);
    if (!pending) fail(404, 'Solicitação de amizade não encontrada.');
    if (isBlockedEitherWay(myId, targetId)) fail(403, 'Não foi possível aceitar esta solicitação.');
    const now = Date.now();
    transaction(() => {
      run("UPDATE friendships SET status='accepted', accepted_at=? WHERE user_id=? AND friend_id=? AND status='pending'", now, targetId, myId);
      run("INSERT OR REPLACE INTO friendships(user_id,friend_id,status,created_at,accepted_at) VALUES (?,?,'accepted',?,?)", myId, targetId, now, now);
    });
    sendToUser(myId, { type: 'friend:update' });
    sendToUser(targetId, { type: 'friend:update' });
    if (activeGameOf(myId)) notifyPresence(myId);
    if (activeGameOf(targetId)) notifyPresence(targetId);
    res.json({ ok: true });
  }));

  api.delete('/friends/:userId', route((req, res) => {
    const myId = me(res).user.id;
    const targetId = String(req.params.userId);
    run("DELETE FROM friendships WHERE ((user_id=? AND friend_id=?) OR (user_id=? AND friend_id=?)) AND status!='blocked'", myId, targetId, targetId, myId);
    sendToUser(myId, { type: 'friend:update' });
    sendToUser(targetId, { type: 'friend:update' });
    if (activeGameOf(myId)) notifyPresence(myId);
    if (activeGameOf(targetId)) notifyPresence(targetId);
    res.json({ ok: true });
  }));

  api.post('/users/:userId/block', route((req, res) => {
    const myId = me(res).user.id;
    const targetId = String(req.params.userId);
    if (targetId === myId) fail(400, 'Você não pode bloquear a si mesmo.');
    if (!one('SELECT id FROM users WHERE id=?', targetId)) fail(404, 'Usuário não encontrado.');
    transaction(() => {
      run("DELETE FROM friendships WHERE ((user_id=? AND friend_id=?) OR (user_id=? AND friend_id=?)) AND status!='blocked'", myId, targetId, targetId, myId);
      run("INSERT OR REPLACE INTO friendships(user_id,friend_id,status,created_at,accepted_at) VALUES (?,?,'blocked',?,NULL)", myId, targetId, Date.now());
    });
    sendToUser(myId, { type: 'friend:update' });
    sendToUser(targetId, { type: 'friend:update' });
    if (activeGameOf(myId)) notifyPresence(myId);
    if (activeGameOf(targetId)) notifyPresence(targetId);
    res.json({ ok: true });
  }));

  api.delete('/users/:userId/block', route((req, res) => {
    const myId = me(res).user.id;
    const targetId = String(req.params.userId);
    run("DELETE FROM friendships WHERE user_id=? AND friend_id=? AND status='blocked'", myId, targetId);
    sendToUser(myId, { type: 'friend:update' });
    sendToUser(targetId, { type: 'friend:update' });
    if (activeGameOf(myId)) notifyPresence(myId);
    if (activeGameOf(targetId)) notifyPresence(targetId);
    res.json({ ok: true });
  }));

  // ---------- Mensagens Diretas (DMs) ----------
  function formatDmThread(row: Record<string, any>, myId: string) {
    const peerId = row.user1_id === myId ? row.user2_id : row.user1_id;
    const peer = one('SELECT id,username,display_name,email,avatar,bio,custom_status,banner,pronouns,profile_color,profile_tag,cosmetics,presence_status,created_at FROM users WHERE id=?', peerId) as User;
    const lastMsg = one(
      `SELECT m.id,m.user_id,m.content,m.created_at,a.name AS attachment_name
       FROM dm_messages m LEFT JOIN dm_attachments a ON a.message_id=m.id
       WHERE m.thread_id=? ORDER BY m.id DESC LIMIT 1`,
      row.id
    );
    return {
      id: row.id,
      last_message_at: Number(row.last_message_at),
      peer: publicUser(peer, myId),
      relationship: relationshipBetween(myId, peerId),
      last_message: lastMsg ? {
        id: lastMsg.id,
        user_id: lastMsg.user_id,
        content: lastMsg.content,
        attachment_name: lastMsg.attachment_name || null,
        created_at: Number(lastMsg.created_at),
      } : null,
    };
  }

  api.get('/dms', route((_req, res) => {
    const myId = me(res).user.id;
    const rows = all(
      `SELECT * FROM dm_threads
       WHERE (user1_id=? AND user1_hidden=0) OR (user2_id=? AND user2_hidden=0)
       ORDER BY last_message_at DESC, created_at DESC`,
      myId, myId
    );
    res.json({ threads: rows.map(r => formatDmThread(r, myId)) });
  }));

  api.post('/dms', route((req, res) => {
    const myId = me(res).user.id;
    const targetId = text(req.body?.userId, 1, 64, 'Usuário');
    if (targetId === myId) fail(400, 'Escolha outra pessoa para conversar.');
    if (!one('SELECT id FROM users WHERE id=?', targetId)) fail(404, 'Usuário não encontrado.');
    const [u1, u2] = myId < targetId ? [myId, targetId] : [targetId, myId];
    let thread = one('SELECT * FROM dm_threads WHERE user1_id=? AND user2_id=?', u1, u2);
    if (!thread) {
      if (isBlockedEitherWay(myId, targetId)) fail(403, 'Não foi possível abrir conversa com este usuário.');
      if (!canInteractWithUser(myId, targetId)) fail(403, 'Adicione como amigo ou compartilhe um servidor para conversar.');
      const threadId = id();
      const now = Date.now();
      run('INSERT INTO dm_threads(id,user1_id,user2_id,created_at,last_message_at,user1_hidden,user2_hidden) VALUES (?,?,?,?,?,0,0)', threadId, u1, u2, now, now);
      thread = one('SELECT * FROM dm_threads WHERE id=?', threadId)!;
    } else {
      const col = thread.user1_id === myId ? 'user1_hidden' : 'user2_hidden';
      if (thread[col]) run(`UPDATE dm_threads SET ${col}=0 WHERE id=?`, thread.id);
    }
    res.json({ thread: formatDmThread(thread, myId) });
  }));

  api.delete('/dms/:id', route((req, res) => {
    const myId = me(res).user.id;
    const thread = dmParticipant(myId, String(req.params.id));
    const col = thread.user1_id === myId ? 'user1_hidden' : 'user2_hidden';
    run(`UPDATE dm_threads SET ${col}=1 WHERE id=?`, thread.id);
    res.json({ ok: true });
  }));

  api.get('/dms/:id/messages', route((req, res) => {
    const thread = dmParticipant(me(res).user.id, String(req.params.id));
    const before = req.query.before === undefined ? Number.MAX_SAFE_INTEGER : Number(req.query.before);
    if (!Number.isSafeInteger(before) || before < 1) fail(400, 'Cursor inválido.');
    const rows = all(`${dmMessageSQL} WHERE m.thread_id=? AND m.id<? ORDER BY m.id DESC LIMIT 51`, thread.id, before);
    const hasMore = rows.length > 50;
    res.json({ messages: hydrateDmMessages(rows.slice(0, 50).reverse()), hasMore });
  }));

  api.post('/dms/:id/messages', route(async (req, res) => {
    const sender = me(res).user;
    const myId = sender.id;
    const thread = dmParticipant(myId, String(req.params.id));
    if (isBlockedEitherWay(thread.user1_id, thread.user2_id)) fail(403, 'Você não pode enviar mensagens para este usuário.');
    limit(`chat:${myId}`, 8, 3000);
    const content = text(req.body?.content, 1, 4000, 'Mensagem');
    const replyRaw = req.body?.reply_to_id == null ? null : Number(req.body.reply_to_id);
    let replyToId: number | null = null;
    if (replyRaw !== null) {
      if (!Number.isSafeInteger(replyRaw) || !one('SELECT id FROM dm_messages WHERE id=? AND thread_id=?', replyRaw, thread.id)) fail(400, 'Mensagem respondida inválida.');
      replyToId = replyRaw;
    }
    const botPayload = await tryBuildResenxPayload(content, sender, { kind: 'dm', user1Id: thread.user1_id, user2Id: thread.user2_id });
    if (botPayload) {
      dmParticipant(myId, thread.id);
      if (isBlockedEitherWay(thread.user1_id, thread.user2_id)) fail(403, 'Conversa indisponível.');
    }
    const now = Date.now();
    const authorId = botPayload ? (ensureResenxBotUser(), RESENX_BOT_ID) : myId;
    const finalContent = botPayload || content;
    const messageId = transaction(() => {
      const result = run('INSERT INTO dm_messages(thread_id,user_id,content,created_at,reply_to_id) VALUES (?,?,?,?,?)', thread.id, authorId, finalContent, now, replyToId);
      run('UPDATE dm_threads SET last_message_at=?, user1_hidden=0, user2_hidden=0 WHERE id=?', now, thread.id);
      return Number(result.lastInsertRowid);
    });
    const message = hydrateDmMessage(messageId);
    sendToUser(thread.user1_id, { type: 'dm:new', threadId: thread.id, message });
    sendToUser(thread.user2_id, { type: 'dm:new', threadId: thread.id, message });
    res.status(201).json({ message });
  }));

  api.post('/dms/:id/attachments', route(async (req, res) => {
    const myId = me(res).user.id;
    const thread = dmParticipant(myId, String(req.params.id));
    if (isBlockedEitherWay(thread.user1_id, thread.user2_id)) fail(403, 'Você não pode enviar arquivos para este usuário.');
    if (req.get('Content-Type') !== 'application/octet-stream') fail(415, 'Envie o arquivo binário.');
    limit(`upload:${myId}`, 12, 60_000);
    if (uploadsInFlight >= 4) fail(429, 'Há muitos envios. Tente novamente em instantes.');
    const name = text(req.query.name, 1, 180, 'Nome do arquivo').replace(/[\\/\x00-\x1f\x7f]/g, '_');
    const caption = req.query.caption === undefined ? '' : text(req.query.caption, 0, 4000, 'Legenda');
    const spoiler = req.query.spoiler === '1' || req.query.spoiler === 'true' ? 1 : 0;
    const replyToRaw = req.query.reply_to_id ? Number(req.query.reply_to_id) : null;
    const replyToId = replyToRaw && Number.isSafeInteger(replyToRaw) && one('SELECT id FROM dm_messages WHERE id=? AND thread_id=?', replyToRaw, thread.id) ? replyToRaw : null;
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
      dmParticipant(myId, thread.id);
      const total = one('SELECT coalesce((SELECT sum(size) FROM attachments),0) + coalesce((SELECT sum(size) FROM dm_attachments),0) AS size')!.size;
      const own = one('SELECT coalesce((SELECT sum(a.size) FROM attachments a JOIN messages m ON m.id=a.message_id WHERE m.user_id=?),0) + coalesce((SELECT sum(a.size) FROM dm_attachments a JOIN dm_messages m ON m.id=a.message_id WHERE m.user_id=?),0) AS size', myId, myId)!.size;
      if (total + size > 2 * 1024 ** 3 || own + size > 250 * 1024 ** 2) fail(413, 'Limite de armazenamento atingido. Apague anexos antigos.');
      const bytes = Buffer.concat(chunks), fileId = id();
      const detectedMime = mediaType(bytes);
      fs.writeFileSync(uploadPath(fileId), bytes, { flag: 'wx', mode: 0o600 });
      let messageId: number;
      const now = Date.now();
      try {
        messageId = transaction(() => {
          const result = run('INSERT INTO dm_messages(thread_id,user_id,content,created_at,reply_to_id) VALUES (?,?,?,?,?)', thread.id, myId, caption, now, replyToId);
          const value = Number(result.lastInsertRowid);
          run('INSERT INTO dm_attachments(id,message_id,name,mime,size,spoiler) VALUES (?,?,?,?,?,?)', fileId, value, name, detectedMime, size, spoiler);
          run('UPDATE dm_threads SET last_message_at=?, user1_hidden=0, user2_hidden=0 WHERE id=?', now, thread.id);
          return value;
        });
      } catch (error) { removeUploads([fileId]); throw error; }
      const message = hydrateDmMessage(messageId);
      sendToUser(thread.user1_id, { type: 'dm:new', threadId: thread.id, message });
      sendToUser(thread.user2_id, { type: 'dm:new', threadId: thread.id, message });
      res.status(201).json({ message });
    } finally { uploadsInFlight--; }
  }));

  api.get('/dm/attachments/:id', route((req, res) => {
    const file = one('SELECT a.*,m.thread_id FROM dm_attachments a JOIN dm_messages m ON m.id=a.message_id WHERE a.id=?', String(req.params.id));
    if (!file) fail(404, 'Arquivo não encontrado.');
    dmParticipant(me(res).user.id, file.thread_id);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.type(file.mime);
    res.setHeader('Content-Disposition', `${file.mime==='application/octet-stream'||req.query.download==='1'?'attachment':'inline'}; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    res.sendFile(uploadPath(file.id), { dotfiles: 'allow', cacheControl: false }, error => { if (error && !res.headersSent) res.status(404).end(); });
  }));

  api.post('/dm/messages/:id/reactions', route((req, res) => {
    const msgId = Number(req.params.id);
    if (!Number.isSafeInteger(msgId)) fail(400, 'Mensagem inválida.');
    const message = one('SELECT * FROM dm_messages WHERE id=?', msgId);
    if (!message) fail(404, 'Mensagem não encontrada.');
    const thread = dmParticipant(me(res).user.id, message.thread_id);
    const emoji = text(req.body?.emoji, 1, 72, 'Emoji');
    limit(`msgreact:${me(res).user.id}`, 12, 5000);
    const existing = one('SELECT 1 FROM dm_reactions WHERE message_id=? AND user_id=? AND emoji=?', msgId, me(res).user.id, emoji);
    if (existing) run('DELETE FROM dm_reactions WHERE message_id=? AND user_id=? AND emoji=?', msgId, me(res).user.id, emoji);
    else run('INSERT INTO dm_reactions VALUES (?,?,?,?)', msgId, me(res).user.id, emoji, Date.now());
    const reactions = dmReactionsFor([msgId]).get(msgId) || [];
    sendToUser(thread.user1_id, { type: 'dm:react', threadId: thread.id, messageId: msgId, reactions });
    sendToUser(thread.user2_id, { type: 'dm:react', threadId: thread.id, messageId: msgId, reactions });
    res.json({ reactions });
  }));

  for (const method of ['patch', 'delete'] as const) api[method]('/dm/messages/:id', route((req, res) => {
    const message = one('SELECT * FROM dm_messages WHERE id=?', String(req.params.id));
    if (!message) fail(404, 'Mensagem não encontrada.');
    const myId = me(res).user.id;
    const thread = dmParticipant(myId, message.thread_id);
    const canDeleteBot = method === 'delete' && message.user_id === RESENX_BOT_ID && isResenxInvoker(message.content, myId);
    if (message.user_id !== myId && !canDeleteBot) fail(403, 'Você só pode alterar suas mensagens.');
    if (method === 'patch') {
      const hasAttachment = !!one('SELECT id FROM dm_attachments WHERE message_id=?', message.id);
      run('UPDATE dm_messages SET content=?,edited_at=? WHERE id=?', text(req.body?.content, hasAttachment ? 0 : 1, 4000, 'Mensagem'), Date.now(), message.id);
      const updated = hydrateDmMessage(Number(message.id));
      sendToUser(thread.user1_id, { type: 'dm:update', threadId: thread.id, message: updated });
      sendToUser(thread.user2_id, { type: 'dm:update', threadId: thread.id, message: updated });
    } else {
      const file = one('SELECT id FROM dm_attachments WHERE message_id=?', message.id);
      run('DELETE FROM pinned_messages WHERE scope=? AND scope_id=? AND message_id=?', 'dm', message.thread_id, message.id);
      run('DELETE FROM dm_messages WHERE id=?', message.id);
      if (file) removeUploads([file.id]);
      sendToUser(thread.user1_id, { type: 'dm:delete', threadId: thread.id, id: message.id });
      sendToUser(thread.user2_id, { type: 'dm:delete', threadId: thread.id, id: message.id });
    }
    res.json({ ok: true });
  }));

  const RESENX_BOT_ID = 'bot:resenx';
  const RESENX_AVATAR = '/assets/resenhacast/02-app-icons/avatar-circular-dark.svg';

  function ensureResenxBotUser() {
    if (one('SELECT 1 FROM users WHERE id=?', RESENX_BOT_ID)) return;
    run(
      `INSERT OR IGNORE INTO users(id,username,email,display_name,password_hash,avatar,profile_tag,created_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      RESENX_BOT_ID,
      '__resenx__',
      'resenx@bot.resenhacast.local',
      'ResenX',
      'bot:resenx',
      RESENX_AVATAR,
      'BOT',
      Date.now(),
    );
  }

  function isResenxInvoker(rawContent: unknown, userId: string): boolean {
    if (typeof rawContent !== 'string' || !rawContent.startsWith('{"resenx":')) return false;
    try {
      const parsed = JSON.parse(rawContent);
      return parsed?.invokedBy?.id === userId;
    } catch {
      return false;
    }
  }

  function resolveResenxTarget(
    rawArg: string,
    sender: User,
    ctx: { kind: 'channel'; serverId: string } | { kind: 'dm'; user1Id: string; user2Id: string },
  ): { user: User; role?: 'owner' | 'member' } | null {
    const clean = rawArg.trim().replace(/^@+/, '').trim();
    if (!clean) {
      const fullSender = one('SELECT * FROM users WHERE id=?', sender.id) as User | undefined;
      const role = ctx.kind === 'channel'
        ? (one<{ role: 'owner' | 'member' }>('SELECT role FROM server_members WHERE server_id=? AND user_id=?', ctx.serverId, sender.id)?.role)
        : undefined;
      return fullSender ? { user: fullSender, role } : { user: sender, role };
    }
    const q = clean.toLowerCase();
    if (ctx.kind === 'channel') {
      const members = all<User & { role: 'owner' | 'member' }>(
        `SELECT u.*, m.role
         FROM server_members m JOIN users u ON u.id=m.user_id
         WHERE m.server_id=? AND u.id NOT LIKE 'bot:%'`,
        ctx.serverId,
      );
      const exactUser = members.find(m => m.username.toLowerCase() === q);
      if (exactUser) return { user: exactUser, role: exactUser.role };
      const exactName = members.find(m => m.display_name.toLowerCase() === q);
      if (exactName) return { user: exactName, role: exactName.role };
      const prefixMatch = members.find(m => m.username.toLowerCase().startsWith(q) || m.display_name.toLowerCase().startsWith(q));
      if (prefixMatch) return { user: prefixMatch, role: prefixMatch.role };
      const subMatch = members.find(m => m.username.toLowerCase().includes(q) || m.display_name.toLowerCase().includes(q));
      if (subMatch) return { user: subMatch, role: subMatch.role };
    } else {
      const peers = all<User>(
        `SELECT * FROM users WHERE id IN (?,?) AND id NOT LIKE 'bot:%'`,
        ctx.user1Id,
        ctx.user2Id,
      );
      const exactPeer = peers.find(p => p.username.toLowerCase() === q || p.display_name.toLowerCase() === q);
      if (exactPeer) return { user: exactPeer };
      const subPeer = peers.find(p => p.username.toLowerCase().includes(q) || p.display_name.toLowerCase().includes(q));
      if (subPeer) return { user: subPeer };
    }
    const friendCandidate = one<User>(
      `SELECT * FROM users WHERE lower(username)=? AND id NOT LIKE 'bot:%'`,
      q,
    );
    if (friendCandidate && canInteractWithUser(sender.id, friendCandidate.id)) {
      return { user: friendCandidate };
    }
    return null;
  }

  async function tryBuildResenxPayload(
    rawText: string,
    sender: User,
    ctx: { kind: 'channel'; serverId: string } | { kind: 'dm'; user1Id: string; user2Id: string },
  ): Promise<string | null> {
    const trimmed = rawText.trim();
    const match = /^\/(perfil|cartinha)(?:\s+([\s\S]+))?$/i.exec(trimmed);
    if (!match) return null;
    const cmd = match[1].toLowerCase() as 'perfil' | 'cartinha';
    const arg = (match[2] || '').trim();
    const invokedBy = {
      id: sender.id,
      username: sender.username,
      displayName: sender.display_name,
    };
    if (cmd === 'cartinha') {
      try {
        const ref = await cartinha.command(sender.id, arg);
        return JSON.stringify({ resenx: 'cartinha', v: 2, command: '/cartinha', invokedBy, ...ref });
      } catch (err) {
        if (err instanceof ApiError && err.status === 429) throw err;
        return JSON.stringify({ resenx: 'notice', v: 2, command: '/cartinha', invokedBy,
          text: err instanceof ApiError ? err.message : 'Cartinha em manutenção' });
      }
    }
    const resolved = resolveResenxTarget(arg, sender, ctx);
    if (!resolved) {
      return JSON.stringify({
        resenx: 'notice',
        v: 1,
        command: `/${cmd}`,
        invokedBy,
        text: `Não encontrei "${arg.slice(0, 32)}" neste chat.`,
      });
    }
    const target = resolved.user;
    {
      const pub = publicUser(target);
      const ownedServerCount = Number(one<{ n: number }>('SELECT count(*) AS n FROM servers WHERE owner_id=?', target.id)?.n || 0);
      return JSON.stringify({
        resenx: 'perfil',
        v: 1,
        command: '/perfil',
        invokedBy,
        target: {
          id: pub.id,
          username: pub.username,
          display_name: pub.display_name,
          avatar: pub.avatar.startsWith('data:') ? '' : pub.avatar,
          banner: pub.banner.startsWith('data:') ? '' : pub.banner,
          hasDataMedia: pub.avatar.startsWith('data:') || pub.banner.startsWith('data:'),
          bio: pub.bio,
          custom_status: pub.custom_status,
          pronouns: pub.pronouns,
          profile_color: pub.profile_color,
          profile_tag: pub.profile_tag,
          cosmetics: pub.cosmetics,
          presence_status: pub.presence_status,
          online: pub.online,
          created_at: pub.created_at,
          server_tag: pub.server_tag,
          role: resolved.role,
          owned_server_count: ownedServerCount,
        },
      });
    }

  }

  const cartinha = attachCartinhaRoutes(api, {
    route, fail, limit, me,
    notifyProfileChanged(userId: string) {
      const uRow = one('SELECT id,username,display_name,email,avatar,bio,custom_status,banner,pronouns,profile_color,profile_tag,cosmetics,presence_status,created_at,server_tag_id FROM users WHERE id=?', userId) as User | undefined;
      if (!uRow) return;
      const pub = publicUser(uRow);
      const notified = new Set<string>();
      for (const row of all<{ server_id: string }>('SELECT server_id FROM server_members WHERE user_id=?', userId)) {
        broadcast(row.server_id, { type: 'member:update', userId, member: pub });
        for (const m of all<{ user_id: string }>('SELECT user_id FROM server_members WHERE server_id=?', row.server_id)) notified.add(m.user_id);
      }
      for (const peerId of relatedPeerIds(userId)) {
        if (!notified.has(peerId)) sendToUser(peerId, { type: 'user:update', user: pub });
      }
      sendToUser(userId, { type: 'cartinha:update', userId });
    },
  });

  attachServerExtras(api, {
    route, fail, text, singleLineText, hexColor, limit, me, membership, member, broadcast,
    async kickFromVoice(userId: string, serverId: string, reason: string) {
      for (const c of clients) if (c.session.user.id === userId && c.voice?.serverId === serverId) {
        await leaveVoice(c);
        send(c, { type: 'voice:ended', reason });
      }
    },
  });

  function resolveMediaBuffer(value: string): Buffer | null {
    if (!value || typeof value !== 'string') return null;
    const dataMatch = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(value);
    if (dataMatch) {
      try {
        const buf = Buffer.from(dataMatch[2], 'base64');
        return buf.length ? buf : null;
      } catch {
        return null;
      }
    }
    const mediaMatch = /^\/api\/user-media\/([0-9a-f-]{36})$/i.exec(value);
    if (mediaMatch) {
      try {
        const filePath = uploadPath(mediaMatch[1].toLowerCase());
        if (fs.existsSync(filePath)) return fs.readFileSync(filePath);
      } catch {
        return null;
      }
    }
    return null;
  }

  function listUserServersWithVoiceChannels(resenhaUserId: string) {
    const srvRows = all<{ id: string; name: string; icon: string }>(
      `SELECT s.id, s.name, s.icon FROM servers s
       JOIN server_members m ON m.server_id=s.id
       WHERE m.user_id=? ORDER BY s.created_at ASC`,
      resenhaUserId,
    );
    return srvRows.map(s => {
      const channels = all<{ id: string; name: string }>(
        `SELECT id, name FROM channels WHERE server_id=? AND type='voice' ORDER BY position ASC, created_at ASC`,
        s.id,
      );
      return { id: s.id, name: s.name, icon: s.icon || '', channels };
    });
  }

  // ---- Discord Bot Pairing & Share Claim API ----
  api.get('/discord/link/:code', route((req, res) => {
    const user = me(res).user;
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6,24}$/.test(code)) fail(404, 'Código de vínculo inválido ou expirado.');
    run('DELETE FROM discord_link_tokens WHERE expires_at<=?', Date.now());
    const tok = one<{
      code: string; discord_user_id: string; discord_username: string;
      discord_display_name: string; discord_avatar: string; guild_id: string; expires_at: number;
    }>('SELECT * FROM discord_link_tokens WHERE code=? AND expires_at>?', code, Date.now());
    if (!tok) fail(404, 'Código de vínculo inválido ou expirado. Rode /configurar novamente no Discord.');
    res.json({
      code: tok.code,
      discordUserId: tok.discord_user_id,
      discordUsername: tok.discord_username,
      discordDisplayName: tok.discord_display_name,
      discordAvatar: tok.discord_avatar,
      guildId: tok.guild_id,
      user: { id: user.id, username: user.username, displayName: user.display_name, avatar: user.avatar },
      servers: listUserServersWithVoiceChannels(user.id),
    });
  }));

  api.post('/discord/link/:code/confirm', route((req, res) => {
    const user = me(res).user;
    limit(`discord-link:${user.id}`, 10, 60_000);
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6,24}$/.test(code)) fail(404, 'Código de vínculo inválido ou expirado.');
    const tok = one<{
      code: string; discord_user_id: string; discord_username: string;
      discord_display_name: string; discord_avatar: string; guild_id: string; expires_at: number;
    }>('SELECT * FROM discord_link_tokens WHERE code=? AND expires_at>?', code, Date.now());
    if (!tok) fail(404, 'Código de vínculo inválido ou expirado. Rode /configurar novamente no Discord.');

    const rawServerId = typeof req.body?.serverId === 'string' ? req.body.serverId.trim() : '';
    const rawChannelId = typeof req.body?.channelId === 'string' ? req.body.channelId.trim() : '';
    const scope = req.body?.scope === 'personal' ? 'personal' : 'both';

    let validServerId: string | null = null;
    let validChannelId: string | null = null;
    if (rawServerId && rawChannelId) {
      if (!membership(user.id, rawServerId)) fail(403, 'Você não é membro desse servidor do ResenhaCast.');
      const ch = one<{ id: string; server_id: string; type: string }>('SELECT id, server_id, type FROM channels WHERE id=? AND server_id=?', rawChannelId, rawServerId);
      if (!ch || ch.type !== 'voice') fail(400, 'Escolha um canal de voz válido.');
      validServerId = rawServerId;
      validChannelId = rawChannelId;
    }

    const now = Date.now();
    transaction(() => {
      run('DELETE FROM discord_user_links WHERE discord_user_id=? OR resenha_user_id=?', tok.discord_user_id, user.id);
      run(
        `INSERT INTO discord_user_links(discord_user_id, resenha_user_id, discord_username, discord_display_name, discord_avatar, default_server_id, default_channel_id, linked_at)
         VALUES (?,?,?,?,?,?,?,?)`,
        tok.discord_user_id, user.id, tok.discord_username, tok.discord_display_name, tok.discord_avatar,
        validServerId, validChannelId, now,
      );
      if (tok.guild_id && validServerId && validChannelId && scope !== 'personal') {
        run(
          `INSERT INTO discord_guild_configs(guild_id, server_id, channel_id, configured_by, configured_by_discord_id, updated_at)
           VALUES (?,?,?,?,?,?)
           ON CONFLICT(guild_id) DO UPDATE SET
             server_id=excluded.server_id, channel_id=excluded.channel_id,
             configured_by=excluded.configured_by, configured_by_discord_id=excluded.configured_by_discord_id,
             updated_at=excluded.updated_at`,
          tok.guild_id, validServerId, validChannelId, user.id, tok.discord_user_id, now,
        );
      }
      run('DELETE FROM discord_link_tokens WHERE code=?', tok.code);
    });
    emitDiscordBridge({ type: 'user-linked', discordUserId: tok.discord_user_id, resenhaUserId: user.id, guildId: tok.guild_id || undefined });
    res.json({ ok: true, linked: true, configured: Boolean(validServerId && validChannelId) });
  }));

  api.post('/discord/share-claim', route((req, res) => {
    const user = me(res).user;
    limit(`discord-claim:${user.id}`, 20, 60_000);
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const serverId = typeof req.body?.serverId === 'string' ? req.body.serverId.trim() : '';
    const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId.trim() : '';
    if (!/^[a-zA-Z0-9_-]{6,64}$/.test(sessionId)) fail(400, 'Sessão inválida.');
    if (!serverId || !channelId || !membership(user.id, serverId)) fail(403, 'Sem acesso a este servidor.');
    const ch = one<{ id: string; type: string }>('SELECT id, type FROM channels WHERE id=? AND server_id=?', channelId, serverId);
    if (!ch || ch.type !== 'voice') fail(400, 'Canal de voz inválido.');
    emitDiscordBridge({ type: 'share-claim', sessionId, serverId, channelId, userId: user.id });
    res.json({ ok: true });
  }));

  api.get('/discord/share-session/:sessionId', route((req, res) => {
    const user = me(res).user;
    const sessionId = String(req.params.sessionId || '').trim();
    if (!/^[a-zA-Z0-9_-]{6,64}$/.test(sessionId)) fail(404, 'Sessão não encontrada.');
    const info = resolveDiscordShareSession?.(sessionId);
    if (!info || !membership(user.id, info.serverId)) fail(404, 'Sessão não encontrada.');
    res.json(info);
  }));

  const discordBridge: DiscordBridge = {
    getChannelLiveState(serverId: string, channelId: string): DiscordChannelLiveState | null {
      const srv = one<{ id: string; name: string; icon: string }>('SELECT id, name, icon FROM servers WHERE id=?', serverId);
      const ch = one<{ id: string; name: string; type: string }>('SELECT id, name, type FROM channels WHERE id=? AND server_id=?', channelId, serverId);
      if (!srv || !ch || ch.type !== 'voice') return null;

      const byUser = new Map<string, DiscordParticipantLive>();
      for (const c of clients) {
        const v = c.voice;
        if (!v || v.serverId !== serverId || v.channelId !== channelId) continue;
        const u = c.session.user;
        const act = activeGameOf(v.userId);
        const streamKey = `screen:${v.userId}`;
        const thumb = v.screen ? streams.getThumb(channelId, streamKey) : null;
        byUser.set(v.userId, {
          userId: v.userId,
          username: u.username,
          displayName: v.name || u.display_name,
          avatar: v.avatar || u.avatar || '',
          mic: v.mic,
          cam: v.cam,
          screen: v.screen,
          screenLabel: v.screenLabel || '',
          deafened: v.deafened,
          speaking: v.speaking,
          joinedAt: v.joinedAt,
          gameActivity: act ? { name: act.name, details: act.details, startedAt: act.startedAt, iconUrl: act.iconUrl } : null,
          viewers: v.screen ? streams.getViewers(channelId, streamKey) : [],
          hasThumb: Boolean(thumb),
          thumbUpdatedAt: thumb?.updatedAt || 0,
        });
      }
      const participants = [...byUser.values()].sort((a, b) => {
        if (a.screen !== b.screen) return a.screen ? -1 : 1;
        return a.joinedAt - b.joinedAt;
      });
      const cinemaMeta = cinema.activeMeta().find(m => m.channelId === channelId);
      const radio = channelRadios.get(channelId);
      return {
        server: { id: srv.id, name: srv.name, icon: srv.icon || '' },
        channel: { id: ch.id, name: ch.name },
        participants,
        cinemaActive: Boolean(cinemaMeta),
        cinemaTitle: cinemaMeta?.title || '',
        radioStation: radio?.stationName || '',
      };
    },
    getStreamThumb(channelId: string, userId: string) {
      const thumb = streams.getThumb(channelId, `screen:${userId}`);
      if (!thumb) return null;
      return { mime: thumb.mime, data: thumb.data, updatedAt: thumb.updatedAt };
    },
    resolveMediaBuffer,
    getActivityIconBuffer(iconUrl?: string) {
      if (!iconUrl) return null;
      const m = /^\/api\/activity-icon\/([a-f0-9]{24})$/.exec(iconUrl);
      if (!m) return null;
      return activityIcons.get(m[1])?.data || null;
    },
    listUserServersWithVoiceChannels,
    isMember(resenhaUserId: string, serverId: string) {
      return Boolean(membership(resenhaUserId, serverId));
    },
    getUserSummary(resenhaUserId: string) {
      const u = one<{ id: string; username: string; display_name: string; avatar: string }>(
        'SELECT id, username, display_name, avatar FROM users WHERE id=?',
        resenhaUserId,
      );
      if (!u) return null;
      return { id: u.id, username: u.username, displayName: u.display_name, avatar: u.avatar || '' };
    },
    cartinha: {
      getLinkedNickname: cartinha.getLinkedNickname,
      lookupPublic: cartinha.lookupPublic,
      getAssetBuffer: cartinha.getAssetBuffer,
    },
    subscribe(listener) {
      discordListeners.add(listener);
      return () => { discordListeners.delete(listener); };
    },
    setShareSessionResolver(fn) {
      resolveDiscordShareSession = fn;
    },
  };

  api.use((_req, _res, next) => next(new ApiError(404, 'Rota não encontrada.')));
  api.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err instanceof ApiError ? err.status : err.type === 'entity.too.large' ? 413 : err instanceof SyntaxError ? 400 : 500;
    if (status === 500) console.error('[api]', err.code || err.name || 'Error');
    res.status(status).json({ error: status === 500 ? 'Não foi possível concluir a operação.' : status === 413 ? 'Arquivo muito grande.' : err.message });
  });
  app.use('/api', api);

  return {
    authenticated: (req: IncomingMessage) => !!sessionOf(req),
    discordBridge,
    invitePreview(code: string) {
      if (!/^[A-Za-z0-9_-]{4,64}$/.test(code)) return null;
      const row = one<{ name: string; icon: string; server_id: string }>(
        'SELECT s.name, s.icon, i.server_id FROM invites i JOIN servers s ON s.id=i.server_id WHERE i.code=? AND i.expires_at>?',
        code,
        Date.now(),
      );
      if (!row) return null;
      const memberCount = Number(
        one<{ count: number }>('SELECT COUNT(*) AS count FROM server_members WHERE server_id=?', row.server_id)?.count || 0,
      );
      return { name: row.name, icon: row.icon || '', memberCount };
    },
    stats: () => ({ rooms: new Set([...clients].flatMap(c => c.voice ? [c.voice.channelId] : [])).size, peers: [...clients].filter(c => c.voice).length }),
    attach(server: Server) {
      const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024,
        verifyClient: (info, done) => done(originAllowed(info.req) && !!sessionOf(info.req), 401, 'Authentication required') });
      wss.on('connection', (ws, req) => {
        const session = sessionOf(req);
        if (!session) { ws.close(4001); return; }
        const client: Client = { ws, clientId: id(), session, alive: true, queue: Promise.resolve(), times: [] };
        clients.add(client);
        send(client, { type: 'ready', userId: session.user.id, clientId: client.clientId }); notifyPresence(session.user.id); syncMusic();
        ws.on('pong', () => { client.alive = true; });
        ws.on('error', () => {});
        ws.on('close', () => {
          clients.delete(client);
          music.reconcile(session.user.id);
          client.queue = client.queue.finally(async () => { await leaveVoice(client); notifyPresence(session.user.id); });
        });
        ws.on('message', raw => {
          const now = Date.now(); client.times = client.times.filter(t => now - t < 1000);
          if (client.times.length >= 20) { ws.close(1008, 'Rate limit'); return; }
          client.times.push(now);
          client.queue = client.queue.then(async () => {
            if (ws.readyState !== WebSocket.OPEN) return;
            if (!liveSession.get(session.hash, Date.now())) { ws.close(4001); return; }
            let msg: any;
            try { msg = JSON.parse(raw.toString()); } catch { fail(400, 'Mensagem inválida.'); }
            if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') fail(400, 'Mensagem inválida.');
            if (msg.type === 'typing:start') {
              if (msg.dmThreadId) {
                const thread = dmParticipant(session.user.id, text(msg.dmThreadId, 1, 64, 'Conversa'));
                if (!isBlockedEitherWay(thread.user1_id, thread.user2_id)) {
                  limit(`typing:${session.user.id}`, 6, 3000);
                  const peerId = thread.user1_id === session.user.id ? thread.user2_id : thread.user1_id;
                  sendToUser(peerId, { type: 'dm:typing', threadId: thread.id, userId: session.user.id, displayName: session.user.display_name });
                }
              } else {
                const row = channel(session.user.id, text(msg.channelId, 1, 64, 'Canal'));
                if (row.type === 'text') {
                  limit(`typing:${session.user.id}`, 6, 3000);
                  broadcast(row.server_id, { type: 'typing', channelId: row.id, userId: session.user.id, displayName: session.user.display_name });
                }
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
              send(client, {type:'cinema:state',channelId:row.id,...cinema.snapshot(row.id)});
              const streamSnap = streams.channelSnapshot(row.id);
              send(client, { type: 'stream:snapshot', channelId: row.id, serverId: row.server_id, ...streamSnap });
              if (activeRadio) send(client, { type: 'radio:update', channelId: row.id, radio: activeRadio });
            } else if (msg.type === 'voice:leave') { await leaveVoice(client); send(client, { type: 'voice:ended' }); }
            else if (msg.type === 'voice:update' && client.voice) {
              const v = client.voice;
              const wasScreen = v.screen;
              let changed = false;
              for (const key of ['mic','cam','screen','deafened','speaking'] as const) {
                if (typeof msg[key] !== 'boolean' || v[key] === msg[key]) continue;
                v[key] = msg[key];
                changed = true;
              }
              if (typeof msg.screenLabel === 'string') {
                const nextLabel = msg.screenLabel.replace(/[\r\n\x00-\x1f\x7f]/g, ' ').trim().slice(0, 80);
                if ((v.screenLabel || '') !== nextLabel) {
                  v.screenLabel = nextLabel;
                  changed = true;
                }
              }
              if (!v.screen && v.screenLabel) {
                v.screenLabel = '';
                changed = true;
              }
              if (v.deafened) v.mic = false;
              if (!v.mic) v.speaking = false;
              if (wasScreen && !v.screen) {
                clearStreamState(v.serverId, v.channelId, `screen:${v.userId}`);
              }
              if (changed) broadcast(v.serverId, { type: 'voice:update', voice: v });
            } else if (msg.type === 'stream:watch' && client.voice) {
              limit(`stream-watch:${session.user.id}`, 30, 10_000);
              const parsed = parseStreamKey(msg.streamKey);
              if (!parsed) fail(400, 'Transmissão inválida.');
              const v = client.voice;
              if (parsed.kind === 'screen' && parsed.targetId === v.userId) return;
              if (!isStreamActive(v.channelId, parsed.key)) return;
              const added = streams.addViewer(v.channelId, parsed.key, {
                userId: v.userId,
                name: v.name,
                avatar: v.avatar,
              });
              if (added) {
                broadcastStreamViewers(v.serverId, v.channelId, parsed.key);
                notifyStreamOwnerSound(v.channelId, parsed.key, 'join', v.userId);
              }
            } else if (msg.type === 'stream:unwatch' && client.voice) {
              limit(`stream-watch:${session.user.id}`, 30, 10_000);
              const parsed = parseStreamKey(msg.streamKey);
              if (!parsed) fail(400, 'Transmissão inválida.');
              const v = client.voice;
              const removed = streams.removeViewer(v.channelId, parsed.key, v.userId);
              if (removed) {
                broadcastStreamViewers(v.serverId, v.channelId, parsed.key);
                notifyStreamOwnerSound(v.channelId, parsed.key, 'leave', v.userId);
              }
            } else if (msg.type === 'radio:set' && client.voice) {
              limit(`radio:${session.user.id}`, 10, 10_000);
              const streamUrl = typeof msg.streamUrl === 'string' ? msg.streamUrl.trim() : '';
              if (!streamUrl) {
                channelRadios.delete(client.voice.channelId);
                broadcast(client.voice.serverId, { type: 'radio:update', channelId: client.voice.channelId, serverId: client.voice.serverId, radio: null });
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
                broadcast(client.voice.serverId, { type: 'radio:update', channelId: client.voice.channelId, serverId: client.voice.serverId, radio });
              }
            } else if (msg.type === 'reaction' && client.voice) {
              limit(`reaction:${session.user.id}`, 2, 1000);
              if (!['❤️','😂','🔥','👏','👍','😮','🎉','💀','🤣'].includes(msg.emoji)) fail(400, 'Reação inválida.');
              broadcast(client.voice.serverId, { type: 'reaction', userId: session.user.id, channelId: client.voice.channelId, emoji: msg.emoji });
            } else if (msg.type === 'soundboard:play' && client.voice) {
              limit(`soundboard:${session.user.id}`, 4, 5000);
              const soundId = singleLineText(msg.soundId, 1, 80, 'Som');
              const BUILTINS: Record<string, { name: string; emoji: string }> = {
                'builtin:airhorn': { name: 'Buzina', emoji: '📣' },
                'builtin:drum': { name: 'Ba Dum Tss', emoji: '🥁' },
                'builtin:fanfare': { name: 'Vitória', emoji: '🎺' },
                'builtin:cricket': { name: 'Grilos', emoji: '🦗' },
                'builtin:wow': { name: 'Uau!', emoji: '✨' },
                'builtin:quack': { name: 'Quack', emoji: '🦆' },
              };
              if (BUILTINS[soundId]) {
                const b = BUILTINS[soundId];
                broadcast(client.voice.serverId, {
                  type: 'soundboard:play',
                  channelId: client.voice.channelId,
                  serverId: client.voice.serverId,
                  soundId,
                  soundName: b.name,
                  emoji: b.emoji,
                  volume: 0.9,
                  url: '',
                  userId: session.user.id,
                  displayName: session.user.display_name,
                });
              } else {
                const sound = one<{ id: string; server_id: string; name: string; emoji: string; volume: number }>(
                  'SELECT id, server_id, name, emoji, volume FROM server_sounds WHERE id=?',
                  soundId,
                );
                if (!sound) fail(404, 'Som não encontrado.');
                if (!membership(session.user.id, sound.server_id)) fail(403, 'Sem acesso a este som.');
                broadcast(client.voice.serverId, {
                  type: 'soundboard:play',
                  channelId: client.voice.channelId,
                  serverId: client.voice.serverId,
                  soundId: sound.id,
                  soundName: sound.name,
                  emoji: sound.emoji,
                  volume: Number(sound.volume || 1),
                  url: `/api/sounds/${sound.id}`,
                  userId: session.user.id,
                  displayName: session.user.display_name,
                });
              }
            }
          }).catch(error => send(client, { type: 'error', message: error instanceof ApiError ? error.message : 'Falha na conexão de voz.' }));
        });
      });
      const timer = setInterval(() => {
        run('DELETE FROM sessions WHERE expires_at<?', Date.now());
        run('DELETE FROM password_resets WHERE expires_at<=?', Date.now());
        for (const [key, value] of limits) if (value.until < Date.now()) limits.delete(key);
        for (const client of clients) {
          if (!client.alive || !one('SELECT user_id FROM sessions WHERE token_hash=?', client.session.hash)) { client.ws.terminate(); continue; }
          client.alive = false; client.ws.ping();
        }
      }, 30_000);
      timer.unref(); wss.on('close', () => { clearInterval(timer); music.close(); });
    }
  };
}
