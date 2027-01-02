import type { DiscordBridgeEvent } from './community.js';
import type {
  AsyncDiscordBridge,
  DiscordCartinhaAlertRow,
  DiscordGuildConfigRow,
  DiscordUserLinkRow,
} from './discordInternalApi.js';

export function createRemoteAsyncBridge(baseUrl: string, secret: string): AsyncDiscordBridge {
  const origin = baseUrl.replace(/\/+$/, '');
  const listeners = new Set<(event: DiscordBridgeEvent) => void>();
  let sseRunning = false;
  let sseAbort: AbortController | null = null;
  let sseRetryTimer: ReturnType<typeof setTimeout> | null = null;

  function headers(json = false): Record<string, string> {
    return {
      'X-ResenhaX-Secret': secret,
      ...(json ? { 'Content-Type': 'application/json' } : {}),
    };
  }

  async function reqJson<T = any>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${origin}/internal/discord${path}`, {
      ...init,
      headers: {
        ...headers(Boolean(init?.body)),
        ...(init?.headers as Record<string, string> | undefined),
      },
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch {}
    if (!res.ok) {
      const err: any = new Error(data?.error || `Bridge HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data as T;
  }

  function startSseLoop() {
    if (sseRunning) return;
    sseRunning = true;

    const connect = async () => {
      if (!sseRunning) return;
      sseAbort = new AbortController();
      try {
        const res = await fetch(`${origin}/internal/discord/events`, {
          headers: { 'X-ResenhaX-Secret': secret, Accept: 'text/event-stream' },
          signal: sseAbort.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error(`SSE HTTP ${res.status}`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const parts = buf.split('\n\n');
          buf = parts.pop() || '';
          for (const frame of parts) {
            const line = frame.split('\n').find(l => l.startsWith('data: '));
            if (!line) continue;
            try {
              const ev = JSON.parse(line.slice(6)) as DiscordBridgeEvent;
              for (const fn of listeners) {
                try { fn(ev); } catch {}
              }
            } catch {}
          }
        }
      } catch (err: any) {
        if (sseRunning && err?.name !== 'AbortError') {
          console.warn('[ResenhaX] Ponte SSE desconectada, reconectando em 3s…', err?.message || '');
        }
      }
      if (sseRunning) {
        sseRetryTimer = setTimeout(() => { void connect(); }, 3000);
        sseRetryTimer.unref?.();
      }
    };

    void connect();
  }

  return {
    async getChannelLiveState(serverId, channelId) {
      const qs = new URLSearchParams({ serverId, channelId }).toString();
      const data = await reqJson<any>(`/channel-live?${qs}`);
      const avatarBuffers: Record<string, Buffer> = {};
      for (const [uid, b64] of Object.entries(data.avatarBase64 || {})) {
        if (typeof b64 === 'string' && b64) avatarBuffers[uid] = Buffer.from(b64, 'base64');
      }
      const gameIconBuffers: Record<string, Buffer> = {};
      for (const [uid, b64] of Object.entries(data.gameIconBase64 || {})) {
        if (typeof b64 === 'string' && b64) gameIconBuffers[uid] = Buffer.from(b64, 'base64');
      }
      return {
        state: data.state || null,
        serverIconBuffer: data.serverIconBase64 ? Buffer.from(data.serverIconBase64, 'base64') : null,
        avatarBuffers,
        gameIconBuffers,
      };
    },
    async getStreamThumb(channelId, userId) {
      const qs = new URLSearchParams({ channelId, userId }).toString();
      const res = await fetch(`${origin}/internal/discord/stream-thumb?${qs}`, {
        headers: headers(false),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 204 || !res.ok) return null;
      const data = Buffer.from(await res.arrayBuffer());
      if (!data.length) return null;
      return {
        mime: res.headers.get('content-type') || 'image/jpeg',
        data,
        updatedAt: Number(res.headers.get('x-thumb-updated-at') || Date.now()),
      };
    },
    async listUserServersWithVoiceChannels(resenhaUserId) {
      const qs = new URLSearchParams({ userId: resenhaUserId }).toString();
      const data = await reqJson<{ servers: any[] }>(`/user-servers?${qs}`);
      return data.servers || [];
    },
    async isMember(resenhaUserId, serverId) {
      const qs = new URLSearchParams({ userId: resenhaUserId, serverId }).toString();
      const data = await reqJson<{ ok: boolean }>(`/is-member?${qs}`);
      return Boolean(data.ok);
    },
    async getUserSummary(resenhaUserId) {
      const qs = new URLSearchParams({ userId: resenhaUserId }).toString();
      const data = await reqJson<{ user: any }>(`/user-summary?${qs}`);
      return data.user || null;
    },
    cartinha: {
      async getLinkedNickname(userId) {
        const qs = new URLSearchParams({ userId }).toString();
        const data = await reqJson<{ nickname: string | null }>(`/cartinha/linked?${qs}`);
        return data.nickname || null;
      },
      async lookupPublic(rawNickname, fresh = false) {
        return await reqJson('/cartinha/lookup', {
          method: 'POST',
          body: JSON.stringify({ nickname: rawNickname, fresh }),
        });
      },
      async getAssetBuffer(nickname, playerKey, assetHash) {
        const qs = new URLSearchParams({ nickname, playerKey, hash: assetHash }).toString();
        const res = await fetch(`${origin}/internal/discord/cartinha/asset?${qs}`, {
          headers: headers(false),
          signal: AbortSignal.timeout(12_000),
        });
        if (!res.ok) return null;
        const buf = Buffer.from(await res.arrayBuffer());
        return buf.length ? buf : null;
      },
    },
    subscribe(listener) {
      listeners.add(listener);
      startSseLoop();
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          sseRunning = false;
          if (sseRetryTimer) clearTimeout(sseRetryTimer);
          sseAbort?.abort();
        }
      };
    },
    async syncShareSession(sessionId, data) {
      await reqJson('/share-session-sync', {
        method: 'POST',
        body: JSON.stringify(data ? { sessionId, ...data } : { sessionId, delete: true }),
      }).catch(() => {});
    },
    async getUserLink(discordUserId) {
      const data = await reqJson<{ row: DiscordUserLinkRow | null }>(`/state/user-link/${encodeURIComponent(discordUserId)}`);
      return data.row || undefined;
    },
    async deleteUserLink(discordUserId) {
      await reqJson(`/state/user-link/${encodeURIComponent(discordUserId)}`, { method: 'DELETE' });
    },
    async setUserDefaultChannel(discordUserId, serverId, channelId) {
      await reqJson(`/state/user-link/${encodeURIComponent(discordUserId)}/default`, {
        method: 'PUT',
        body: JSON.stringify({ serverId, channelId }),
      });
    },
    async createLinkToken(input) {
      const data = await reqJson<{ code: string }>('/state/link-token', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return data.code;
    },
    async getGuildConfig(guildId) {
      const data = await reqJson<{ row: DiscordGuildConfigRow | null }>(`/state/guild-config/${encodeURIComponent(guildId)}`);
      return data.row || undefined;
    },
    async upsertGuildConfig(input) {
      await reqJson(`/state/guild-config/${encodeURIComponent(input.guildId)}`, {
        method: 'PUT',
        body: JSON.stringify(input),
      });
    },
    async getCartinhaAlert(guildId) {
      const data = await reqJson<{ row: DiscordCartinhaAlertRow | null }>(`/state/cartinha-alerts/${encodeURIComponent(guildId)}`);
      return data.row || undefined;
    },
    async listDueCartinhaAlerts(slotKey) {
      const qs = new URLSearchParams({ dueFor: slotKey }).toString();
      const data = await reqJson<{ rows: DiscordCartinhaAlertRow[] }>(`/state/cartinha-alerts?${qs}`);
      return data.rows || [];
    },
    async upsertCartinhaAlert(input) {
      await reqJson(`/state/cartinha-alerts/${encodeURIComponent(input.guildId)}`, {
        method: 'PUT',
        body: JSON.stringify(input),
      });
    },
    async markCartinhaAlertSlot(guildId, slotKey, roleId) {
      await reqJson(`/state/cartinha-alerts/${encodeURIComponent(guildId)}/mark`, {
        method: 'POST',
        body: JSON.stringify({ slotKey, roleId }),
      });
    },
  };
}
