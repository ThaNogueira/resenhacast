// Gerenciamento em memória de espectadores e miniaturas estáticas das transmissões.
// Nunca armazena históricos; todas as miniaturas são descartadas ao encerrar a transmissão.

export type StreamViewer = { userId: string; name: string; avatar: string };
export type StreamThumb = {
  mime: string;
  data: Buffer;
  updatedAt: number;
  ownerId: string;
  channelId: string;
  serverId: string;
};

export const MAX_THUMB_BYTES = 96 * 1024; // 96 KiB máx por frame estático

export function parseStreamKey(key: unknown): { kind: 'screen' | 'cinema'; targetId: string; key: string } | null {
  if (typeof key !== 'string') return null;
  const match = /^(screen|cinema):([a-zA-Z0-9_-]{1,80})$/.exec(key);
  if (!match) return null;
  return { kind: match[1] as 'screen' | 'cinema', targetId: match[2], key: `${match[1]}:${match[2]}` };
}

export function parseThumbDataUrl(value: unknown): { mime: string; data: Buffer } | null {
  if (typeof value !== 'string' || value.length > MAX_THUMB_BYTES * 1.5) return null;
  const match = /^data:(image\/(?:jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!match) return null;
  const data = Buffer.from(match[2], 'base64');
  if (!data.length || data.length > MAX_THUMB_BYTES) return null;
  return { mime: match[1], data };
}

export class StreamRegistry {
  // channelId -> streamKey -> Map<userId, StreamViewer>
  private readonly viewers = new Map<string, Map<string, Map<string, StreamViewer>>>();
  // streamKey (scoped as channelId::streamKey) -> StreamThumb
  private readonly thumbs = new Map<string, StreamThumb>();

  private thumbKey(channelId: string, streamKey: string) {
    return `${channelId}::${streamKey}`;
  }

  addViewer(channelId: string, streamKey: string, viewer: StreamViewer): boolean {
    let byStream = this.viewers.get(channelId);
    if (!byStream) {
      byStream = new Map();
      this.viewers.set(channelId, byStream);
    }
    let map = byStream.get(streamKey);
    if (!map) {
      map = new Map();
      byStream.set(streamKey, map);
    }
    const existed = map.has(viewer.userId);
    map.set(viewer.userId, viewer);
    return !existed;
  }

  removeViewer(channelId: string, streamKey: string, userId: string): boolean {
    const byStream = this.viewers.get(channelId);
    if (!byStream) return false;
    const map = byStream.get(streamKey);
    if (!map) return false;
    const removed = map.delete(userId);
    if (!map.size) byStream.delete(streamKey);
    if (!byStream.size) this.viewers.delete(channelId);
    return removed;
  }

  /** Remove um usuário de todas as transmissões assistidas em um canal e retorna as streamKeys afetadas. */
  removeUserFromAll(channelId: string, userId: string): string[] {
    const byStream = this.viewers.get(channelId);
    if (!byStream) return [];
    const affected: string[] = [];
    for (const [streamKey, map] of byStream) {
      if (map.delete(userId)) {
        affected.push(streamKey);
        if (!map.size) byStream.delete(streamKey);
      }
    }
    if (!byStream.size) this.viewers.delete(channelId);
    return affected;
  }

  clearStream(channelId: string, streamKey: string): { hadViewers: boolean; hadThumb: boolean } {
    const byStream = this.viewers.get(channelId);
    const hadViewers = Boolean(byStream?.delete(streamKey));
    if (byStream && !byStream.size) this.viewers.delete(channelId);
    const hadThumb = this.thumbs.delete(this.thumbKey(channelId, streamKey));
    return { hadViewers, hadThumb };
  }

  getViewers(channelId: string, streamKey: string): StreamViewer[] {
    const map = this.viewers.get(channelId)?.get(streamKey);
    return map ? [...map.values()] : [];
  }

  channelSnapshot(channelId: string): { viewers: Record<string, StreamViewer[]>; thumbs: Record<string, number> } {
    const viewers: Record<string, StreamViewer[]> = {};
    const byStream = this.viewers.get(channelId);
    if (byStream) {
      for (const [streamKey, map] of byStream) {
        if (map.size) viewers[streamKey] = [...map.values()];
      }
    }
    const thumbs: Record<string, number> = {};
    const prefix = `${channelId}::`;
    for (const [tk, thumb] of this.thumbs) {
      if (tk.startsWith(prefix)) thumbs[tk.slice(prefix.length)] = thumb.updatedAt;
    }
    return { viewers, thumbs };
  }

  serverViewers(channelIds: string[]): Record<string, Record<string, StreamViewer[]>> {
    const out: Record<string, Record<string, StreamViewer[]>> = {};
    for (const cid of channelIds) {
      const snap = this.channelSnapshot(cid);
      if (Object.keys(snap.viewers).length) out[cid] = snap.viewers;
    }
    return out;
  }

  serverThumbs(channelIds: string[]): Record<string, Record<string, number>> {
    const out: Record<string, Record<string, number>> = {};
    for (const cid of channelIds) {
      const snap = this.channelSnapshot(cid);
      if (Object.keys(snap.thumbs).length) out[cid] = snap.thumbs;
    }
    return out;
  }

  setThumb(channelId: string, streamKey: string, thumb: StreamThumb) {
    this.thumbs.set(this.thumbKey(channelId, streamKey), thumb);
  }

  getThumb(channelId: string, streamKey: string): StreamThumb | null {
    return this.thumbs.get(this.thumbKey(channelId, streamKey)) || null;
  }

  updateViewerProfile(userId: string, name: string, avatar: string) {
    for (const byStream of this.viewers.values()) {
      for (const map of byStream.values()) {
        const entry = map.get(userId);
        if (entry) {
          entry.name = name;
          entry.avatar = avatar;
        }
      }
    }
  }
}
