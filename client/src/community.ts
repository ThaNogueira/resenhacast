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
  created_at?: number;
}
export interface Community { id: string; name: string; icon: string; owner_id: string; role?: 'owner' | 'member' }
export interface Category { id: string; server_id: string; name: string }
export interface Channel { id: string; server_id: string; category_id: string | null; name: string; type: 'text' | 'voice' }
export interface Member extends User { role: 'owner' | 'member'; online: boolean }
export interface Voice { userId: string; channelId: string; serverId: string; name: string; avatar: string; mic: boolean; cam: boolean; screen: boolean; deafened: boolean; speaking: boolean; joinedAt?: number }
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
  content: string;
  created_at: number;
  edited_at: number | null;
  attachment_id?: string;
  attachment_name?: string;
  attachment_mime?: string;
  attachment_size?: number;
  reply_to?: ReplyPreview | null;
  reactions?: MessageReaction[];
}
export interface Detail { server: Community; categories: Category[]; channels: Channel[]; members: Member[]; voices: Voice[] }
export type RelationshipStatus = 'self' | 'none' | 'pending_outgoing' | 'pending_incoming' | 'friends' | 'blocked_by_me' | 'blocked_me';
export interface UserProfileData {
  user: User & { online: boolean };
  relationship: { status: RelationshipStatus; friends_since: number | null };
  mutual_friends: { id: string; username: string; display_name: string; avatar: string; custom_status: string; profile_tag: string; online: boolean }[];
  mutual_servers: { id: string; name: string; icon: string; role: 'owner' | 'member' }[];
  owned_server_count: number;
  note: string;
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
