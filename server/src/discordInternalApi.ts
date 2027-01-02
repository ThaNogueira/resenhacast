import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import express from 'express';
import { all, one, run } from './database.js';
import type { DiscordBridge, DiscordBridgeEvent } from './community.js';

export interface DiscordUserLinkRow {
  discord_user_id: string;
  resenha_user_id: string;
  discord_username: string;
  discord_display_name: string;
  discord_avatar: string;
  default_server_id: string | null;
  default_channel_id: string | null;
  linked_at: number;
}

export interface DiscordGuildConfigRow {
  guild_id: string;
  server_id: string;
  channel_id: string;
  configured_by: string;
  configured_by_discord_id: string;
  updated_at: number;
}

export interface DiscordCartinhaAlertRow {
  guild_id: string;
  channel_id: string;
  role_id: string;
  enabled: number;
  last_slot_key: string;
  configured_by_discord_id: string;
  updated_at: number;
}

export interface AsyncDiscordBridge {
  getChannelLiveState(serverId: string, channelId: string): Promise<{
    state: ReturnType<DiscordBridge['getChannelLiveState']>;
    serverIconBuffer: Buffer | null;
    avatarBuffers: Record<string, Buffer>;
    gameIconBuffers: Record<string, Buffer>;
  }>;
  getStreamThumb(channelId: string, userId: string): Promise<{ mime: string; data: Buffer; updatedAt: number } | null>;
  listUserServersWithVoiceChannels(resenhaUserId: string): Promise<Array<{
    id: string;
    name: string;
    icon: string;
    channels: Array<{ id: string; name: string }>;
  }>>;
  isMember(resenhaUserId: string, serverId: string): Promise<boolean>;
  getUserSummary(resenhaUserId: string): Promise<{ id: string; username: string; displayName: string; avatar: string } | null>;
  cartinha: {
    getLinkedNickname(userId: string): Promise<string | null>;
    lookupPublic(rawNickname: string, fresh?: boolean): Promise<{ profile: Awaited<ReturnType<DiscordBridge['cartinha']['lookupPublic']>>['profile'] }>;
    getAssetBuffer(nickname: string, playerKey: string, assetHash: string): Promise<Buffer | null>;
  };
  subscribe(listener: (event: DiscordBridgeEvent) => void): () => void;
  syncShareSession(sessionId: string, data: { serverId: string; channelId: string; streamerUserId: string } | null): Promise<void>;
  // Persisted Discord state (hosted by ResenhaCast SQLite — single writer, zero lock contention)
  getUserLink(discordUserId: string): Promise<DiscordUserLinkRow | undefined>;
  deleteUserLink(discordUserId: string): Promise<void>;
  setUserDefaultChannel(discordUserId: string, serverId: string, channelId: string): Promise<void>;
  createLinkToken(input: {
    discordUserId: string;
    username: string;
    displayName: string;
    avatarUrl: string;
    guildId: string;
  }): Promise<string>;
  getGuildConfig(guildId: string): Promise<DiscordGuildConfigRow | undefined>;
  upsertGuildConfig(input: {
    guildId: string;
    serverId: string;
    channelId: string;
    configuredBy: string;
    configuredByDiscordId: string;
  }): Promise<void>;
  getCartinhaAlert(guildId: string): Promise<DiscordCartinhaAlertRow | undefined>;
  listDueCartinhaAlerts(slotKey: string): Promise<DiscordCartinhaAlertRow[]>;
  upsertCartinhaAlert(input: {
    guildId: string;
    channelId: string;
    roleId: string;
    enabled: number;
    lastSlotKey?: string;
    configuredByDiscordId: string;
  }): Promise<void>;
  markCartinhaAlertSlot(guildId: string, slotKey: string, roleId?: string): Promise<void>;
}

function randomLinkCode(len = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length];
  return out;
}

/** Wraps the local in-process DiscordBridge + SQLite into the AsyncDiscordBridge contract. */
export function createLocalAsyncBridge(bridge: DiscordBridge): AsyncDiscordBridge {
  const localShareSessions = new Map<string, { serverId: string; channelId: string; streamerUserId: string }>();
  bridge.setShareSessionResolver(sid => localShareSessions.get(sid) || null);

  return {
    async getChannelLiveState(serverId, channelId) {
      const state = bridge.getChannelLiveState(serverId, channelId);
      const avatarBuffers: Record<string, Buffer> = {};
      const gameIconBuffers: Record<string, Buffer> = {};
      const serverIconBuffer = state ? bridge.resolveMediaBuffer(state.server.icon) : null;
      if (state) {
        for (const p of state.participants) {
          const av = bridge.resolveMediaBuffer(p.avatar);
          if (av) avatarBuffers[p.userId] = av;
          const gi = bridge.getActivityIconBuffer(p.gameActivity?.iconUrl);
          if (gi) gameIconBuffers[p.userId] = gi;
        }
      }
      return { state, serverIconBuffer, avatarBuffers, gameIconBuffers };
    },
    async getStreamThumb(channelId, userId) {
      return bridge.getStreamThumb(channelId, userId);
    },
    async listUserServersWithVoiceChannels(resenhaUserId) {
      return bridge.listUserServersWithVoiceChannels(resenhaUserId);
    },
    async isMember(resenhaUserId, serverId) {
      return bridge.isMember(resenhaUserId, serverId);
    },
    async getUserSummary(resenhaUserId) {
      return bridge.getUserSummary(resenhaUserId);
    },
    cartinha: {
      async getLinkedNickname(userId) {
        return bridge.cartinha.getLinkedNickname(userId);
      },
      async lookupPublic(rawNickname, fresh) {
        const res = await bridge.cartinha.lookupPublic(rawNickname, fresh);
        return { profile: res.profile };
      },
      async getAssetBuffer(nickname, playerKey, assetHash) {
        return bridge.cartinha.getAssetBuffer(nickname, playerKey, assetHash);
      },
    },
    subscribe(listener) {
      return bridge.subscribe(listener);
    },
    async syncShareSession(sessionId, data) {
      if (!data) localShareSessions.delete(sessionId);
      else localShareSessions.set(sessionId, data);
    },
    async getUserLink(discordUserId) {
      return one<DiscordUserLinkRow>('SELECT * FROM discord_user_links WHERE discord_user_id=?', discordUserId);
    },
    async deleteUserLink(discordUserId) {
      run('DELETE FROM discord_user_links WHERE discord_user_id=?', discordUserId);
    },
    async setUserDefaultChannel(discordUserId, serverId, channelId) {
      run(
        'UPDATE discord_user_links SET default_server_id=?, default_channel_id=? WHERE discord_user_id=?',
        serverId,
        channelId,
        discordUserId,
      );
    },
    async createLinkToken(input) {
      run('DELETE FROM discord_link_tokens WHERE expires_at<=?', Date.now());
      const code = randomLinkCode(10);
      run(
        `INSERT INTO discord_link_tokens(code, discord_user_id, discord_username, discord_display_name, discord_avatar, guild_id, expires_at)
         VALUES (?,?,?,?,?,?,?)`,
        code,
        input.discordUserId,
        input.username.slice(0, 64),
        input.displayName.slice(0, 64),
        input.avatarUrl.slice(0, 300),
        input.guildId,
        Date.now() + 10 * 60_000,
      );
      return code;
    },
    async getGuildConfig(guildId) {
      return one<DiscordGuildConfigRow>('SELECT * FROM discord_guild_configs WHERE guild_id=?', guildId);
    },
    async upsertGuildConfig(input) {
      run(
        `INSERT INTO discord_guild_configs(guild_id, server_id, channel_id, configured_by, configured_by_discord_id, updated_at)
         VALUES (?,?,?,?,?,?)
         ON CONFLICT(guild_id) DO UPDATE SET
           server_id=excluded.server_id, channel_id=excluded.channel_id,
           configured_by=excluded.configured_by, configured_by_discord_id=excluded.configured_by_discord_id,
           updated_at=excluded.updated_at`,
        input.guildId,
        input.serverId,
        input.channelId,
        input.configuredBy,
        input.configuredByDiscordId,
        Date.now(),
      );
    },
    async getCartinhaAlert(guildId) {
      return one<DiscordCartinhaAlertRow>('SELECT * FROM discord_cartinha_alerts WHERE guild_id=?', guildId);
    },
    async listDueCartinhaAlerts(slotKey) {
      return all<DiscordCartinhaAlertRow>(
        'SELECT * FROM discord_cartinha_alerts WHERE enabled=1 AND last_slot_key<>?',
        slotKey,
      );
    },
    async upsertCartinhaAlert(input) {
      const existing = one<DiscordCartinhaAlertRow>('SELECT * FROM discord_cartinha_alerts WHERE guild_id=?', input.guildId);
      run(
        `INSERT INTO discord_cartinha_alerts(guild_id, channel_id, role_id, enabled, last_slot_key, configured_by_discord_id, updated_at)
         VALUES (?,?,?,?,?,?,?)
         ON CONFLICT(guild_id) DO UPDATE SET
           channel_id=excluded.channel_id,
           role_id=excluded.role_id,
           enabled=excluded.enabled,
           configured_by_discord_id=excluded.configured_by_discord_id,
           updated_at=excluded.updated_at`,
        input.guildId,
        input.channelId,
        input.roleId,
        input.enabled,
        input.lastSlotKey ?? existing?.last_slot_key ?? '',
        input.configuredByDiscordId,
        Date.now(),
      );
    },
    async markCartinhaAlertSlot(guildId, slotKey, roleId) {
      if (roleId) {
        run('UPDATE discord_cartinha_alerts SET last_slot_key=?, role_id=? WHERE guild_id=?', slotKey, roleId, guildId);
      } else {
        run('UPDATE discord_cartinha_alerts SET last_slot_key=? WHERE guild_id=?', slotKey, guildId);
      }
    },
  };
}

function isPrivateRemote(req: Request): boolean {
  // Never accept forwarded public requests through Caddy
  if (req.headers['x-forwarded-for'] || req.headers['x-forwarded-host']) return false;
  const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  return (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip.startsWith('172.') ||
    ip.startsWith('10.') ||
    ip.startsWith('192.168.')
  );
}

function secretMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length || a.length < 16) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Exposes /internal/discord/* on ResenhaCast so standalone ResenhaX container can operate independently. */
export function attachDiscordInternalApi(app: Express, bridge: DiscordBridge): AsyncDiscordBridge {
  const local = createLocalAsyncBridge(bridge);
  const router = express.Router();
  router.use(express.json({ limit: '256kb' }));

  router.use((req: Request, res: Response, next: NextFunction) => {
    const secret = (process.env.DISCORD_BRIDGE_SECRET || '').trim();
    const header = String(req.get('X-ResenhaX-Secret') || '');
    if (!secret || !isPrivateRemote(req) || !secretMatches(header, secret)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Real-time Server-Sent Events stream from ResenhaCast -> standalone ResenhaX bot
  router.get('/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    const unsub = local.subscribe(ev => {
      try {
        res.write(`data: ${JSON.stringify(ev)}\n\n`);
      } catch {}
    });
    const hb = setInterval(() => {
      try { res.write(': ping\n\n'); } catch {}
    }, 20_000);
    hb.unref?.();

    req.on('close', () => {
      clearInterval(hb);
      unsub();
    });
  });

  router.get('/channel-live', async (req, res) => {
    const serverId = String(req.query.serverId || '');
    const channelId = String(req.query.channelId || '');
    const result = await local.getChannelLiveState(serverId, channelId);
    const avatarBase64: Record<string, string> = {};
    for (const [uid, buf] of Object.entries(result.avatarBuffers)) avatarBase64[uid] = buf.toString('base64');
    const gameIconBase64: Record<string, string> = {};
    for (const [uid, buf] of Object.entries(result.gameIconBuffers)) gameIconBase64[uid] = buf.toString('base64');
    res.json({
      state: result.state,
      serverIconBase64: result.serverIconBuffer ? result.serverIconBuffer.toString('base64') : '',
      avatarBase64,
      gameIconBase64,
    });
  });

  router.get('/stream-thumb', async (req, res) => {
    const channelId = String(req.query.channelId || '');
    const userId = String(req.query.userId || '');
    const thumb = await local.getStreamThumb(channelId, userId);
    if (!thumb) {
      res.status(204).end();
      return;
    }
    res.setHeader('Content-Type', thumb.mime);
    res.setHeader('X-Thumb-Updated-At', String(thumb.updatedAt));
    res.end(thumb.data);
  });

  router.get('/user-servers', async (req, res) => {
    res.json({ servers: await local.listUserServersWithVoiceChannels(String(req.query.userId || '')) });
  });

  router.get('/is-member', async (req, res) => {
    const ok = await local.isMember(String(req.query.userId || ''), String(req.query.serverId || ''));
    res.json({ ok });
  });

  router.get('/user-summary', async (req, res) => {
    res.json({ user: await local.getUserSummary(String(req.query.userId || '')) });
  });

  router.get('/cartinha/linked', async (req, res) => {
    res.json({ nickname: await local.cartinha.getLinkedNickname(String(req.query.userId || '')) });
  });

  router.post('/cartinha/lookup', async (req, res) => {
    try {
      const out = await local.cartinha.lookupPublic(String(req.body?.nickname || ''), Boolean(req.body?.fresh));
      res.json(out);
    } catch (err: any) {
      res.status(err?.status || 503).json({ error: err?.message || 'Cartinha indisponível.' });
    }
  });

  router.get('/cartinha/asset', async (req, res) => {
    const buf = await local.cartinha.getAssetBuffer(
      String(req.query.nickname || ''),
      String(req.query.playerKey || ''),
      String(req.query.hash || ''),
    );
    if (!buf) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.end(buf);
  });

  router.post('/share-session-sync', async (req, res) => {
    const sessionId = String(req.body?.sessionId || '');
    if (!sessionId) { res.status(400).end(); return; }
    if (req.body?.delete) {
      await local.syncShareSession(sessionId, null);
    } else {
      await local.syncShareSession(sessionId, {
        serverId: String(req.body?.serverId || ''),
        channelId: String(req.body?.channelId || ''),
        streamerUserId: String(req.body?.streamerUserId || ''),
      });
    }
    res.json({ ok: true });
  });

  // Persisted Discord Bot State Routes
  router.get('/state/user-link/:id', async (req, res) => {
    res.json({ row: (await local.getUserLink(String(req.params.id))) || null });
  });

  router.delete('/state/user-link/:id', async (req, res) => {
    await local.deleteUserLink(String(req.params.id));
    res.json({ ok: true });
  });

  router.put('/state/user-link/:id/default', async (req, res) => {
    await local.setUserDefaultChannel(
      String(req.params.id),
      String(req.body?.serverId || ''),
      String(req.body?.channelId || ''),
    );
    res.json({ ok: true });
  });

  router.post('/state/link-token', async (req, res) => {
    const code = await local.createLinkToken({
      discordUserId: String(req.body?.discordUserId || ''),
      username: String(req.body?.username || ''),
      displayName: String(req.body?.displayName || ''),
      avatarUrl: String(req.body?.avatarUrl || ''),
      guildId: String(req.body?.guildId || ''),
    });
    res.json({ code });
  });

  router.get('/state/guild-config/:id', async (req, res) => {
    res.json({ row: (await local.getGuildConfig(String(req.params.id))) || null });
  });

  router.put('/state/guild-config/:id', async (req, res) => {
    await local.upsertGuildConfig({
      guildId: String(req.params.id),
      serverId: String(req.body?.serverId || ''),
      channelId: String(req.body?.channelId || ''),
      configuredBy: String(req.body?.configuredBy || ''),
      configuredByDiscordId: String(req.body?.configuredByDiscordId || ''),
    });
    res.json({ ok: true });
  });

  router.get('/state/cartinha-alerts/:guildId', async (req, res) => {
    res.json({ row: (await local.getCartinhaAlert(String(req.params.guildId))) || null });
  });

  router.get('/state/cartinha-alerts', async (req, res) => {
    const slotKey = String(req.query.dueFor || '');
    res.json({ rows: await local.listDueCartinhaAlerts(slotKey) });
  });

  router.put('/state/cartinha-alerts/:guildId', async (req, res) => {
    await local.upsertCartinhaAlert({
      guildId: String(req.params.guildId),
      channelId: String(req.body?.channelId || ''),
      roleId: String(req.body?.roleId || ''),
      enabled: Number(req.body?.enabled) ? 1 : 0,
      lastSlotKey: typeof req.body?.lastSlotKey === 'string' ? req.body.lastSlotKey : undefined,
      configuredByDiscordId: String(req.body?.configuredByDiscordId || ''),
    });
    res.json({ ok: true });
  });

  router.post('/state/cartinha-alerts/:guildId/mark', async (req, res) => {
    await local.markCartinhaAlertSlot(
      String(req.params.guildId),
      String(req.body?.slotKey || ''),
      typeof req.body?.roleId === 'string' ? req.body.roleId : undefined,
    );
    res.json({ ok: true });
  });

  app.use('/internal/discord', router);
  return local;
}
