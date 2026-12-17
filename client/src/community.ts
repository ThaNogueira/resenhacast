export interface User { id: string; username: string; display_name: string; avatar: string; email?: string; bio?: string; custom_status?: string }
export interface Community { id: string; name: string; icon: string; owner_id: string; role?: 'owner' | 'member' }
export interface Category { id: string; server_id: string; name: string }
export interface Channel { id: string; server_id: string; category_id: string | null; name: string; type: 'text' | 'voice' }
export interface Member extends User { role: 'owner' | 'member'; online: boolean }
export interface Voice { userId: string; channelId: string; serverId: string; name: string; avatar: string; mic: boolean; cam: boolean; screen: boolean; deafened: boolean; speaking: boolean; joinedAt?: number }
export interface RadioState { channelId: string; serverId: string; stationName: string; streamUrl: string; favicon: string; startedBy: string; startedByName: string; updatedAt: number }
export interface ReplyPreview { id: number; user_id: string; display_name: string; username: string; content: string }
export interface MessageReaction { emoji: string; count: number; users: string[] }
export interface Message { id: number; channel_id: string; user_id: string; username: string; display_name: string; avatar: string; content: string; created_at: number; edited_at: number | null; attachment_id?: string; attachment_name?: string; attachment_mime?: string; attachment_size?: number; reply_to?: ReplyPreview | null; reactions?: MessageReaction[] }
export interface Detail { server: Community; categories: Category[]; channels: Channel[]; members: Member[]; voices: Voice[] }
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
