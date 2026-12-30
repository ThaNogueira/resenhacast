export type PresenceStatus = 'online' | 'idle' | 'dnd' | 'offline';
export type PresencePreference = 'online' | 'idle' | 'dnd' | 'invisible';
export type NameStyleFont = 'default' | 'pixel' | 'cyber' | 'serif' | 'bubble' | 'marker' | 'gothic' | 'cursive' | 'glitch' | 'stencil' | 'comic' | 'mono';
export type NameStyleEffect = 'solid' | 'gradient' | 'neon' | 'toon' | 'pop' | 'gummy' | 'prism' | 'gold' | 'fire' | 'ice' | 'glitch' | 'chrome' | 'holo' | 'emboss';
export type ProfileSurface = 'dark' | 'tinted' | 'light';

export interface UserCosmetics {
  avatar_deco?: string;
  profile_effect?: string;
  nameplate?: string;
  name_font?: NameStyleFont;
  name_effect?: NameStyleEffect;
  name_color_a?: string;
  name_color_b?: string;
  profile_color_b?: string;
  profile_surface?: ProfileSurface;
}

export interface GameActivity {
  kind: 'game';
  name: string;
  details?: string;
  startedAt: number;
  iconUrl?: string;
  steamAppId?: string;
  extraCount?: number;
}

export interface User {
  id: string;
  username: string;
  display_name: string;
  avatar: string;
  email?: string;
  bio?: string;
  custom_status?: string;
  banner?: string;
  pronouns?: string;
  profile_color?: string;
  profile_tag?: string;
  cosmetics?: UserCosmetics;
  presence_status?: PresenceStatus | PresencePreference;
  activity?: GameActivity | null;
  created_at?: number;
  server_tag_id?: string | null;
  server_tag?: ServerTag | null;
}
export interface ServerTag { server_id: string; server_name: string; text: string; icon: string; color: string }
export const PERM = {
  MANAGE_SERVER: 1,
  MANAGE_ROLES: 2,
  MANAGE_CHANNELS: 4,
  MANAGE_EXPRESSIONS: 8,
  KICK_MEMBERS: 16,
  BAN_MEMBERS: 32,
  MANAGE_MESSAGES: 64,
  ADMINISTRATOR: 128,
} as const;

export function hasPermMask(mask: number | undefined, perm: number): boolean {
  const m = Number(mask || 0);
  return (m & PERM.ADMINISTRATOR) !== 0 || (m & perm) === perm;
}

export interface ServerRole {
  id: string;
  server_id: string;
  name: string;
  color: string;
  position: number;
  hoist: boolean;
  permissions: number;
  created_at: number;
  member_count?: number;
}

export interface Community {
  id: string;
  name: string;
  icon: string;
  owner_id: string;
  role?: 'owner' | 'member';
  banner?: string;
  description?: string;
  traits?: string[];
  rules?: string[];
  tag_text?: string;
  tag_icon?: string;
  tag_color?: string;
  allow_member_expressions?: boolean;
  my_permissions?: number;
  can_manage_expressions?: boolean;
}
export interface Category { id: string; server_id: string; name: string }
export interface Channel { id: string; server_id: string; category_id: string | null; name: string; type: 'text' | 'voice' }
export interface Member extends User { role: 'owner' | 'member'; online: boolean; joined_at?: number; role_ids?: string[] }
export interface StreamViewer { userId: string; name: string; avatar: string }
export interface Voice { userId: string; channelId: string; serverId: string; name: string; avatar: string; mic: boolean; cam: boolean; screen: boolean; screenLabel?: string; deafened: boolean; speaking: boolean; joinedAt?: number }
export interface RadioState { channelId: string; serverId: string; stationName: string; streamUrl: string; favicon: string; startedBy: string; startedByName: string; updatedAt: number }
export interface ReplyPreview { id: number; user_id: string; display_name: string; username: string; content: string }
export interface MessageReaction { emoji: string; count: number; users: string[] }
export interface Message {
  id: number;
  channel_id?: string;
  thread_id?: string;
  user_id: string;
  username: string;
  display_name: string;
  avatar: string;
  profile_tag?: string;
  cosmetics?: UserCosmetics;
  server_tag?: ServerTag | null;
  content: string;
  created_at: number;
  edited_at: number | null;
  attachment_id?: string;
  attachment_name?: string;
  attachment_mime?: string;
  attachment_size?: number;
  attachment_spoiler?: number | boolean;
  pinned_at?: number;
  pinned_by?: string;
  pinned_by_name?: string;
  reply_to?: ReplyPreview | null;
  reactions?: MessageReaction[];
}
export interface CinemaChannelMeta { channelId: string; title: string; sourceType: 'library' | 'magnet' | 'youtube'; youtubeId?: string }
export interface Detail { server: Community; categories: Category[]; channels: Channel[]; members: Member[]; voices: Voice[]; roles?: ServerRole[]; cinemaChannels?: string[]; cinemaMeta?: CinemaChannelMeta[]; radioChannels?: RadioState[]; streamViewers?: Record<string, Record<string, StreamViewer[]>>; streamThumbs?: Record<string, Record<string, number>> }

export interface ServerEmoji {
  id: string;
  server_id: string;
  server_name: string;
  server_icon: string;
  name: string;
  mime: string;
  animated: boolean;
  uploaded_by: string;
  uploader_name: string;
  uploader_username: string;
  uploader_avatar: string;
  created_at: number;
  url: string;
}

export interface ServerSticker {
  id: string;
  server_id: string;
  server_name: string;
  server_icon: string;
  name: string;
  tags: string;
  mime: string;
  animated: boolean;
  uploaded_by: string;
  uploader_name: string;
  uploader_username: string;
  uploader_avatar: string;
  created_at: number;
  url: string;
}

export interface ServerSound {
  id: string;
  server_id: string;
  server_name: string;
  server_icon: string;
  name: string;
  emoji: string;
  volume: number;
  mime: string;
  size: number;
  uploaded_by: string;
  uploader_name: string;
  uploader_username: string;
  uploader_avatar: string;
  created_at: number;
  url: string;
}

export interface ExpressionsState {
  emojis: ServerEmoji[];
  stickers: ServerSticker[];
  sounds: ServerSound[];
}

export interface GifItem {
  key: string;
  title: string;
  url: string;
  preview_url: string;
  source: 'resenha' | 'tenor' | 'giphy' | 'klipy' | string;
  width?: number;
  height?: number;
}

export interface ServerBan {
  user_id: string;
  username: string;
  display_name: string;
  avatar: string;
  reason: string;
  banned_by_name: string;
  created_at: number;
}

export interface AuditLogEntry {
  id: number;
  action: string;
  target_label: string;
  details: string;
  created_at: number;
  actor_id: string;
  actor_name: string;
  actor_username: string;
  actor_avatar: string;
}

export type RelationshipStatus = 'self' | 'none' | 'pending_outgoing' | 'pending_incoming' | 'friends' | 'blocked_by_me' | 'blocked_me';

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
  formatSlug?: string;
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
  collectorBadgeColor?: string;
  mainTags: CartinhaTagItem[];
  collectorTags: CartinhaTagItem[];
  collectorMedals?: CartinhaCollectorMedal[];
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
export interface CartinhaConnectionState {
  nickname?: string;
  connected: boolean;
  showOnProfile: boolean;
  connectedAt: number | null;
  syncedAt: number | null;
  syncError: string;
  profile: CartinhaPublicProfile | null;
}

export interface UserProfileData {
  user: User & { online: boolean };
  relationship: { status: RelationshipStatus; friends_since: number | null };
  mutual_friends: { id: string; username: string; display_name: string; avatar: string; custom_status: string; profile_tag: string; cosmetics?: UserCosmetics; presence_status?: PresenceStatus; activity?: GameActivity | null; online: boolean }[];
  mutual_servers: { id: string; name: string; icon: string; role: 'owner' | 'member' }[];
  owned_server_count: number;
  note: string;
  cartinhaError?: string;
  cartinha?: CartinhaPublicProfile | null;
}
export interface FriendEntry extends User {
  online: boolean;
  friends_since?: number | null;
  created_at?: number;
}
export interface FriendsState {
  friends: FriendEntry[];
  incoming: FriendEntry[];
  outgoing: FriendEntry[];
  blocked: { id: string; username: string; display_name: string; avatar: string; created_at?: number }[];
}
export interface DmThread {
  id: string;
  last_message_at: number;
  peer: User & { online: boolean };
  relationship: { status: RelationshipStatus; friends_since: number | null };
  last_message: { id: number; user_id: string; content: string; attachment_name: string | null; created_at: number } | null;
}
export type Event = { type: string; [key: string]: any };
export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function api<T = { ok: boolean }>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, { method, credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-ResenhaCast': '1' },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new ApiError(result.error || 'Não foi possível concluir.', response.status);
  return result as T;
}

export async function apiUpload<T = Record<string, any>>(path: string, file: Blob): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/octet-stream', 'X-ResenhaCast': '1' },
    body: file,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(result.error || 'Não foi possível enviar o arquivo.', response.status);
  return result as T;
}
