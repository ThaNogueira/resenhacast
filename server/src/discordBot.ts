import crypto from 'node:crypto';
import {
  ActionRowBuilder,
  ActivityType,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  MessageFlags,
  REST,
  Routes,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Interaction,
  type StringSelectMenuInteraction,
} from 'discord.js';
import { one, run } from './database.js';
import type { DiscordBridge, DiscordBridgeEvent, DiscordChannelLiveState } from './community.js';
import {
  mapParticipantsForWidget,
  renderCallWidget,
  renderCartinhaWidget,
  renderResenhaPromoWidget,
  renderShareWidget,
} from './discordRender.js';

const BRAND_CYAN = 0x39b9eb;
const BRAND_OK = 0x39d89b;
const BRAND_ERR = 0xf43f5e;

const SHARE_WAIT_TTL_MS = 15 * 60_000;
const SHARE_LIVE_MAX_MS = 12 * 60 * 60_000;
const CALL_WIDGET_TTL_MS = 2 * 60 * 60_000;
const EDIT_THROTTLE_MS = 12_000;

interface DiscordUserLinkRow {
  discord_user_id: string;
  resenha_user_id: string;
  discord_username: string;
  discord_display_name: string;
  discord_avatar: string;
  default_server_id: string | null;
  default_channel_id: string | null;
  linked_at: number;
}

interface DiscordGuildConfigRow {
  guild_id: string;
  server_id: string;
  channel_id: string;
  configured_by: string;
  configured_by_discord_id: string;
  updated_at: number;
}

interface ActiveShareSession {
  id: string;
  discordGuildId: string;
  discordChannelId: string;
  messageId: string;
  hostDiscordId: string;
  hostName: string;
  hostAvatarUrl: string;
  serverId: string;
  channelId: string;
  resenhaUserId: string;
  status: 'waiting' | 'live' | 'ended';
  createdAt: number;
  startedAt: number;
  endedAt: number;
  streamTitle: string;
  hasSeenThumb: boolean;
  lastEditAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  updating: boolean;
}

interface ActiveCallWidget {
  id: string;
  discordChannelId: string;
  messageId: string;
  inviterName: string;
  inviterAvatarUrl: string;
  serverId: string;
  channelId: string;
  createdAt: number;
  lastEditAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  updating: boolean;
}

function appOrigin(): string {
  return (process.env.APP_ORIGIN || 'https://app.resenhacast.online').replace(/\/+$/, '');
}

function randomCode(len = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length];
  return out;
}

export const RESENHAX_SLASH_COMMANDS = [
  new SlashCommandBuilder()
    .setName('configurar')
    .setDescription('Configura o servidor e o canal de voz padrão do ResenhaCast para /share e /call')
    .addStringOption(opt =>
      opt
        .setName('escopo')
        .setDescription('Onde aplicar esta configuração')
        .setRequired(false)
        .addChoices(
          { name: 'Este servidor do Discord', value: 'guild' },
          { name: 'Apenas meu padrão pessoal', value: 'personal' },
        ),
    ),
  new SlashCommandBuilder()
    .setName('share')
    .setDescription('Inicia um widget interativo de compartilhamento de tela no ResenhaCast'),
  new SlashCommandBuilder()
    .setName('call')
    .setDescription('Convida a galera para a call do ResenhaCast com status e participantes ao vivo'),
  new SlashCommandBuilder()
    .setName('cartinha')
    .setDescription('Desenha o cartão e chaveiro de um perfil público do Cartinha')
    .addStringOption(opt =>
      opt
        .setName('apelido')
        .setDescription('O @ do jogador no Cartinha (opcional se já vinculou no ResenhaCast)')
        .setRequired(false),
    ),
  new SlashCommandBuilder()
    .setName('resenha')
    .setDescription('Apresenta o ResenhaCast com links para abrir no app, criar conta ou baixar'),
];

export function startDiscordBot(bridge: DiscordBridge): { stop: () => Promise<void> } | null {
  const token = (process.env.DISCORD_BOT_TOKEN || '').trim();
  if (!token) {
    console.log('[ResenhaX] DISCORD_BOT_TOKEN não definido — bot do Discord desativado.');
    return null;
  }

  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
  });

  const shareSessions = new Map<string, ActiveShareSession>();
  const callWidgets = new Map<string, ActiveCallWidget>();
  let promoBufferCache: Buffer | null = null;

  bridge.setShareSessionResolver(sessionId => {
    const s = shareSessions.get(sessionId);
    if (!s) return null;
    return {
      serverId: s.serverId,
      channelId: s.channelId,
      streamerUserId: s.resenhaUserId || '',
    };
  });

  function getUserLink(discordUserId: string): DiscordUserLinkRow | undefined {
    return one<DiscordUserLinkRow>('SELECT * FROM discord_user_links WHERE discord_user_id=?', discordUserId);
  }

  function getGuildConfig(guildId: string | null): DiscordGuildConfigRow | undefined {
    if (!guildId) return undefined;
    return one<DiscordGuildConfigRow>('SELECT * FROM discord_guild_configs WHERE guild_id=?', guildId);
  }

  function resolveTargetChannel(discordUserId: string, guildId: string | null): {
    serverId: string;
    channelId: string;
    resenhaUserId: string;
  } | null {
    const link = getUserLink(discordUserId);
    if (link?.default_server_id && link?.default_channel_id && bridge.isMember(link.resenha_user_id, link.default_server_id)) {
      const live = bridge.getChannelLiveState(link.default_server_id, link.default_channel_id);
      if (live) {
        return {
          serverId: link.default_server_id,
          channelId: link.default_channel_id,
          resenhaUserId: link.resenha_user_id,
        };
      }
    }
    const gcfg = getGuildConfig(guildId);
    if (gcfg && bridge.isMember(gcfg.configured_by, gcfg.server_id)) {
      const live = bridge.getChannelLiveState(gcfg.server_id, gcfg.channel_id);
      if (live) {
        return {
          serverId: gcfg.server_id,
          channelId: gcfg.channel_id,
          resenhaUserId: link?.resenha_user_id || '',
        };
      }
    }
    return null;
  }

  function createLinkToken(user: { id: string; username: string; displayName: string; avatarUrl: string }, guildId: string): string {
    run('DELETE FROM discord_link_tokens WHERE expires_at<=?', Date.now());
    const code = randomCode(10);
    run(
      `INSERT INTO discord_link_tokens(code, discord_user_id, discord_username, discord_display_name, discord_avatar, guild_id, expires_at)
       VALUES (?,?,?,?,?,?,?)`,
      code,
      user.id,
      user.username.slice(0, 64),
      user.displayName.slice(0, 64),
      user.avatarUrl.slice(0, 300),
      guildId,
      Date.now() + 10 * 60_000,
    );
    return code;
  }

  function openUrl(action: 'share' | 'watch' | 'call' | 'app', params?: Record<string, string>): string {
    const base = `${appOrigin()}/open/${action}`;
    if (!params) return base;
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
    const str = qs.toString();
    return str ? `${base}?${str}` : base;
  }

  function buildShareComponents(session: ActiveShareSession): ActionRowBuilder<ButtonBuilder>[] {
    if (session.status === 'live') {
      return [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setLabel('Assistir ao vivo')
            .setEmoji('▶️')
            .setStyle(ButtonStyle.Link)
            .setURL(
              openUrl('watch', {
                s: session.serverId,
                c: session.channelId,
                u: session.resenhaUserId,
                ds: session.id,
              }),
            ),
          new ButtonBuilder()
            .setCustomId(`rcx:share:refresh:${session.id}`)
            .setLabel('Atualizar prévia')
            .setEmoji('🔄')
            .setStyle(ButtonStyle.Secondary),
        ),
      ];
    }
    if (session.status === 'ended') {
      return [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setLabel('Entrar na call')
            .setEmoji('🎧')
            .setStyle(ButtonStyle.Link)
            .setURL(openUrl('call', { s: session.serverId, c: session.channelId })),
          new ButtonBuilder()
            .setLabel('Abrir ResenhaCast')
            .setEmoji('🚀')
            .setStyle(ButtonStyle.Link)
            .setURL(openUrl('app')),
        ),
      ];
    }
    // Waiting state: "Assistir" for viewers + "Compartilhar" exclusively for the host
    return [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setLabel('Assistir')
          .setEmoji('▶️')
          .setStyle(ButtonStyle.Link)
          .setURL(
            openUrl('watch', {
              s: session.serverId,
              c: session.channelId,
              ds: session.id,
            }),
          ),
        new ButtonBuilder()
          .setCustomId(`rcx:share:go:${session.id}`)
          .setLabel('Compartilhar')
          .setEmoji('🖥️')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(`rcx:share:refresh:${session.id}`)
          .setLabel('Atualizar')
          .setEmoji('🔄')
          .setStyle(ButtonStyle.Secondary),
      ),
    ];
  }

  async function buildSharePng(session: ActiveShareSession, live: DiscordChannelLiveState): Promise<Buffer> {
    const streamer = session.resenhaUserId
      ? live.participants.find(p => p.userId === session.resenhaUserId)
      : undefined;
    const isLive = session.status === 'live' && Boolean(streamer?.screen);
    const thumb = isLive && streamer ? bridge.getStreamThumb(session.channelId, streamer.userId) : null;
    const gameIconBuf = streamer?.gameActivity?.iconUrl
      ? bridge.getActivityIconBuffer(streamer.gameActivity.iconUrl)
      : null;
    const hostAvatarBuf = streamer ? bridge.resolveMediaBuffer(streamer.avatar) : null;

    return await renderShareWidget({
      status: session.status,
      serverName: live.server.name,
      serverIconBuffer: bridge.resolveMediaBuffer(live.server.icon),
      channelName: live.channel.name,
      hostName: streamer?.displayName || session.hostName,
      hostAvatarSource: hostAvatarBuf || session.hostAvatarUrl || null,
      streamTitle:
        streamer?.gameActivity?.name ||
        streamer?.screenLabel ||
        session.streamTitle ||
        'Compartilhamento de tela',
      gameIconBuffer: gameIconBuf,
      thumbBuffer: thumb?.data || null,
      startedAt: session.startedAt,
      endedAt: session.endedAt || undefined,
      viewerCount: streamer?.viewers.length || 0,
      participants: mapParticipantsForWidget(live.participants, bridge.resolveMediaBuffer),
    });
  }

  async function pushShareEdit(session: ActiveShareSession) {
    if (session.updating || !session.messageId) return;
    session.updating = true;
    if (session.timer) {
      clearTimeout(session.timer);
      session.timer = null;
    }
    try {
      const live = bridge.getChannelLiveState(session.serverId, session.channelId);
      if (!live) return;
      const png = await buildSharePng(session, live);
      const ch = await client.channels.fetch(session.discordChannelId).catch(() => null);
      if (!ch || !ch.isTextBased() || !('messages' in ch)) return;
      const msg = await ch.messages.fetch(session.messageId).catch(() => null);
      if (!msg) {
        shareSessions.delete(session.id);
        return;
      }
      const file = new AttachmentBuilder(png, { name: `resenha-share-${Date.now()}.png` });
      await msg.edit({
        content: '',
        embeds: [],
        files: [file],
        components: buildShareComponents(session),
      });
      session.lastEditAt = Date.now();
      if (session.status === 'ended') {
        shareSessions.delete(session.id);
      }
    } catch (err: any) {
      const code = err?.code;
      if (code === 10008 || code === 10003 || code === 50001) {
        shareSessions.delete(session.id);
      }
    } finally {
      session.updating = false;
    }
  }

  function scheduleShareEdit(session: ActiveShareSession, immediateDelayMs?: number) {
    if (session.timer) return;
    const elapsed = Date.now() - session.lastEditAt;
    const wait = immediateDelayMs !== undefined
      ? immediateDelayMs
      : Math.max(1500, EDIT_THROTTLE_MS - elapsed);
    session.timer = setTimeout(() => {
      session.timer = null;
      void pushShareEdit(session);
    }, wait);
    session.timer.unref?.();
  }

  async function buildCallPng(widget: ActiveCallWidget, live: DiscordChannelLiveState): Promise<Buffer> {
    return await renderCallWidget({
      serverName: live.server.name,
      serverIconBuffer: bridge.resolveMediaBuffer(live.server.icon),
      channelName: live.channel.name,
      inviterName: widget.inviterName,
      inviterAvatarSource: widget.inviterAvatarUrl || null,
      participants: mapParticipantsForWidget(live.participants, bridge.resolveMediaBuffer),
      cinemaTitle: live.cinemaActive ? live.cinemaTitle || 'Sessão ativa' : '',
      radioStation: live.radioStation,
    });
  }

  function buildCallComponents(widget: ActiveCallWidget): ActionRowBuilder<ButtonBuilder>[] {
    return [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setLabel('Entrar na call')
          .setEmoji('🎧')
          .setStyle(ButtonStyle.Link)
          .setURL(openUrl('call', { s: widget.serverId, c: widget.channelId })),
        new ButtonBuilder()
          .setCustomId(`rcx:call:refresh:${widget.id}`)
          .setLabel('Atualizar')
          .setEmoji('🔄')
          .setStyle(ButtonStyle.Secondary),
      ),
    ];
  }

  async function pushCallEdit(widget: ActiveCallWidget) {
    if (widget.updating || !widget.messageId) return;
    widget.updating = true;
    if (widget.timer) {
      clearTimeout(widget.timer);
      widget.timer = null;
    }
    try {
      const live = bridge.getChannelLiveState(widget.serverId, widget.channelId);
      if (!live) return;
      const png = await buildCallPng(widget, live);
      const ch = await client.channels.fetch(widget.discordChannelId).catch(() => null);
      if (!ch || !ch.isTextBased() || !('messages' in ch)) return;
      const msg = await ch.messages.fetch(widget.messageId).catch(() => null);
      if (!msg) {
        callWidgets.delete(widget.id);
        return;
      }
      const file = new AttachmentBuilder(png, { name: `resenha-call-${Date.now()}.png` });
      await msg.edit({
        content: '',
        embeds: [],
        files: [file],
        components: buildCallComponents(widget),
      });
      widget.lastEditAt = Date.now();
    } catch (err: any) {
      if (err?.code === 10008 || err?.code === 10003 || err?.code === 50001) {
        callWidgets.delete(widget.id);
      }
    } finally {
      widget.updating = false;
    }
  }

  function scheduleCallEdit(widget: ActiveCallWidget) {
    if (widget.timer) return;
    const elapsed = Date.now() - widget.lastEditAt;
    const wait = Math.max(2000, EDIT_THROTTLE_MS - elapsed);
    widget.timer = setTimeout(() => {
      widget.timer = null;
      void pushCallEdit(widget);
    }, wait);
    widget.timer.unref?.();
  }

  // ---- Subscribe to real-time ResenhaCast server events ----
  const unsubscribeBridge = bridge.subscribe((event: DiscordBridgeEvent) => {
    if (event.type === 'share-claim') {
      const session = shareSessions.get(event.sessionId);
      if (!session || session.serverId !== event.serverId || session.channelId !== event.channelId) return;
      session.resenhaUserId = event.userId;
      const live = bridge.getChannelLiveState(session.serverId, session.channelId);
      const streamer = live?.participants.find(p => p.userId === event.userId);
      if (streamer?.screen) {
        session.status = 'live';
        session.startedAt = Date.now();
        session.streamTitle = streamer.gameActivity?.name || streamer.screenLabel || 'Compartilhando tela';
        scheduleShareEdit(session, 1800);
      }
      return;
    }

    if (event.type === 'channel-update') {
      // Update matching /share sessions
      for (const session of shareSessions.values()) {
        if (session.serverId !== event.serverId) continue;
        if (event.channelId && session.channelId !== event.channelId) continue;
        const live = bridge.getChannelLiveState(session.serverId, session.channelId);
        if (!live) continue;

        if (session.status === 'waiting') {
          let streamer = session.resenhaUserId
            ? live.participants.find(p => p.userId === session.resenhaUserId && p.screen)
            : undefined;
          // Fallback: if host hasn't linked Discord yet and a user starts sharing right after /share in this channel
          if (!streamer && !session.resenhaUserId && Date.now() - session.createdAt < 10 * 60_000) {
            const boundUserIds = new Set(
              [...shareSessions.values()]
                .filter(s => s.id !== session.id && s.channelId === session.channelId && s.resenhaUserId)
                .map(s => s.resenhaUserId),
            );
            streamer = live.participants.find(p => p.screen && !boundUserIds.has(p.userId));
            if (streamer) session.resenhaUserId = streamer.userId;
          }
          if (streamer?.screen) {
            session.status = 'live';
            session.startedAt = Date.now();
            session.streamTitle = streamer.gameActivity?.name || streamer.screenLabel || 'Compartilhando tela';
            session.hasSeenThumb = streamer.hasThumb;
            // Slight delay (2.2s) so the client's 1.5s initial thumbnail upload lands right in the first live render
            scheduleShareEdit(session, streamer.hasThumb ? 400 : 2200);
          } else if (event.reason === 'voice:join' || event.reason === 'voice:leave') {
            scheduleShareEdit(session);
          }
        } else if (session.status === 'live') {
          const streamer = live.participants.find(p => p.userId === session.resenhaUserId);
          if (!streamer || !streamer.screen) {
            session.status = 'ended';
            session.endedAt = Date.now();
            scheduleShareEdit(session, 300);
          } else {
            const nextTitle = streamer.gameActivity?.name || streamer.screenLabel || session.streamTitle;
            const titleChanged = nextTitle !== session.streamTitle;
            session.streamTitle = nextTitle;
            const gotFirstThumb = !session.hasSeenThumb && streamer.hasThumb;
            if (gotFirstThumb) {
              session.hasSeenThumb = true;
              scheduleShareEdit(session, 500);
            } else if (titleChanged) {
              scheduleShareEdit(session, 2000);
            } else {
              scheduleShareEdit(session);
            }
          }
        }
      }

      // Update matching /call widgets
      for (const widget of callWidgets.values()) {
        if (widget.serverId !== event.serverId) continue;
        if (event.channelId && widget.channelId !== event.channelId) continue;
        scheduleCallEdit(widget);
      }
    }
  });

  // Periodic sweep for expired sessions/widgets
  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [sid, s] of shareSessions) {
      if (s.status === 'waiting' && now - s.createdAt > SHARE_WAIT_TTL_MS) {
        s.status = 'ended';
        s.endedAt = now;
        void pushShareEdit(s);
        shareSessions.delete(sid);
      } else if (s.status === 'live' && now - s.startedAt > SHARE_LIVE_MAX_MS) {
        shareSessions.delete(sid);
      }
    }
    for (const [wid, w] of callWidgets) {
      if (now - w.createdAt > CALL_WIDGET_TTL_MS) {
        if (w.timer) clearTimeout(w.timer);
        callWidgets.delete(wid);
      }
    }
  }, 60_000);
  sweepTimer.unref?.();

  // ---- Config UI Builder ----
  function buildConfigReply(
    discordUser: { id: string; username: string; displayName: string; avatarUrl: string },
    guildId: string | null,
    scope: 'guild' | 'personal',
  ) {
    const effectiveScope: 'guild' | 'personal' = guildId ? scope : 'personal';
    const link = getUserLink(discordUser.id);
    if (!link) {
      const code = createLinkToken(discordUser, guildId || '');
      const linkUrl = `${appOrigin()}/discord/link/${code}`;
      const embed = new EmbedBuilder()
        .setColor(BRAND_CYAN)
        .setTitle('🔗 Vincular conta do ResenhaCast')
        .setDescription(
          'Para configurar seu servidor e canal de voz principal (e usar `/share`, `/call` e seu `/cartinha` automaticamente), vincule sua conta do **ResenhaCast**:\n\n' +
          '1. Clique em **Vincular conta ResenhaCast** abaixo.\n' +
          '2. Confirme o vínculo (já dá para escolher o servidor e canal lá mesmo!).\n' +
          '3. Se preferir escolher aqui no Discord, volte e clique em **Já vinculei, continuar**.',
        )
        .setFooter({ text: 'ResenhaCast · ResenhaX · Código válido por 10 minutos' });
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setLabel('Vincular conta ResenhaCast')
          .setEmoji('🔗')
          .setStyle(ButtonStyle.Link)
          .setURL(linkUrl),
        new ButtonBuilder()
          .setCustomId(`rcx:cfg:continue:${effectiveScope}`)
          .setLabel('Já vinculei, continuar')
          .setEmoji('✅')
          .setStyle(ButtonStyle.Primary),
      );
      return { embeds: [embed], components: [row] };
    }

    const servers = bridge.listUserServersWithVoiceChannels(link.resenha_user_id).filter(s => s.channels.length > 0);
    const userSummary = bridge.getUserSummary(link.resenha_user_id);
    const gcfg = getGuildConfig(guildId);
    const gLive = gcfg ? bridge.getChannelLiveState(gcfg.server_id, gcfg.channel_id) : null;
    const pLive = link.default_server_id && link.default_channel_id
      ? bridge.getChannelLiveState(link.default_server_id, link.default_channel_id)
      : null;

    const scopeLabel = effectiveScope === 'guild' ? 'Este servidor do Discord' : 'Apenas meu padrão pessoal';
    const descLines = [
      `👤 **Conta vinculada:** ${userSummary ? `**${userSummary.displayName}** (\`@${userSummary.username}\`)` : 'Vinculada'}`,
      `🎯 **Editando:** ${scopeLabel}`,
      '',
      `🏠 **Padrão deste Discord:** ${gLive ? `**${gLive.server.name}** → 🔊 **${gLive.channel.name}**` : '_Não configurado_'}`,
      `⭐ **Seu padrão pessoal:** ${pLive ? `**${pLive.server.name}** → 🔊 **${pLive.channel.name}**` : '_Usa o padrão do Discord_'}`,
    ];

    if (!servers.length) {
      descLines.push('', '⚠️ Você ainda não participa de nenhum servidor do ResenhaCast com canal de voz. Crie ou entre em um servidor primeiro!');
    } else {
      descLines.push('', 'Selecione abaixo o **servidor principal do ResenhaCast** para escolher o canal de voz:');
    }

    const embed = new EmbedBuilder()
      .setColor(BRAND_CYAN)
      .setTitle('⚙️ Configurar ResenhaX')
      .setDescription(descLines.join('\n'))
      .setFooter({ text: 'ResenhaCast · ResenhaX' });

    const components: Array<ActionRowBuilder<StringSelectMenuBuilder> | ActionRowBuilder<ButtonBuilder>> = [];
    if (servers.length) {
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`rcx:cfg:server:${effectiveScope}`)
        .setPlaceholder('Escolha o servidor do ResenhaCast…')
        .addOptions(
          servers.slice(0, 25).map(s => ({
            label: s.name.slice(0, 100),
            description: `${s.channels.length} ${s.channels.length === 1 ? 'canal de voz' : 'canais de voz'}`,
            value: s.id,
          })),
        );
      components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu));
    }

    const btnRow = new ActionRowBuilder<ButtonBuilder>();
    if (guildId) {
      const nextScope = effectiveScope === 'guild' ? 'personal' : 'guild';
      btnRow.addComponents(
        new ButtonBuilder()
          .setCustomId(`rcx:cfg:continue:${nextScope}`)
          .setLabel(nextScope === 'personal' ? 'Mudar para Padrão Pessoal' : 'Mudar para Este Discord')
          .setEmoji('🔁')
          .setStyle(ButtonStyle.Secondary),
      );
    }
    btnRow.addComponents(
      new ButtonBuilder()
        .setCustomId('rcx:cfg:unlink')
        .setLabel('Desvincular conta')
        .setEmoji('🔓')
        .setStyle(ButtonStyle.Danger),
    );
    components.push(btnRow);

    return { embeds: [embed], components };
  }

  function buildCartinhaComponents(nickname: string, profileUrl: string, pageIndex: number, totalPages: number) {
    const row = new ActionRowBuilder<ButtonBuilder>();
    if (totalPages > 1) {
      const prev = (pageIndex - 1 + totalPages) % totalPages;
      const next = (pageIndex + 1) % totalPages;
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`rcx:ct:page:${nickname}:${prev}`)
          .setLabel('◀ Chaveiro')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId(`rcx:ct:page:${nickname}:${next}`)
          .setLabel('Chaveiro ▶')
          .setStyle(ButtonStyle.Secondary),
      );
    }
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`rcx:ct:refresh:${nickname}:${pageIndex}`)
        .setLabel('Atualizar')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setLabel('Ver no Cartinha')
        .setEmoji('🃏')
        .setStyle(ButtonStyle.Link)
        .setURL(profileUrl),
      new ButtonBuilder()
        .setLabel('ResenhaCast')
        .setEmoji('🚀')
        .setStyle(ButtonStyle.Link)
        .setURL(openUrl('app')),
    );
    return [row];
  }

  // ---- Slash Command Handlers ----
  async function handleSlashCommand(interaction: ChatInputCommandInteraction) {
    const name = interaction.commandName;

    if (name === 'configurar') {
      const rawScope = interaction.options.getString('escopo');
      const scope: 'guild' | 'personal' = rawScope === 'personal' ? 'personal' : 'guild';
      const reply = buildConfigReply(
        {
          id: interaction.user.id,
          username: interaction.user.username,
          displayName: interaction.user.displayName || interaction.user.username,
          avatarUrl: interaction.user.displayAvatarURL({ extension: 'png', size: 128 }),
        },
        interaction.guildId,
        scope,
      );
      await interaction.reply({ ...reply, flags: MessageFlags.Ephemeral });
      return;
    }

    if (name === 'share') {
      const target = resolveTargetChannel(interaction.user.id, interaction.guildId);
      if (!target) {
        const embed = new EmbedBuilder()
          .setColor(BRAND_CYAN)
          .setTitle('⚙️ Configure seu servidor primeiro')
          .setDescription(
            'Antes de usar `/share`, configure qual servidor e canal de voz do **ResenhaCast** você quer usar rodando **`/configurar`**.',
          );
        await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
        return;
      }

      const live = bridge.getChannelLiveState(target.serverId, target.channelId);
      if (!live) {
        await interaction.reply({
          content: 'O canal configurado não existe mais no ResenhaCast. Rode `/configurar` novamente.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      await interaction.deferReply();

      const sessionId = crypto.randomBytes(8).toString('base64url');
      const alreadyStreaming = target.resenhaUserId
        ? live.participants.find(p => p.userId === target.resenhaUserId && p.screen)
        : undefined;

      const hostName = interaction.member && 'displayName' in interaction.member
        ? String((interaction.member as any).displayName || interaction.user.displayName || interaction.user.username)
        : (interaction.user.displayName || interaction.user.username);

      const session: ActiveShareSession = {
        id: sessionId,
        discordGuildId: interaction.guildId || '',
        discordChannelId: interaction.channelId,
        messageId: '',
        hostDiscordId: interaction.user.id,
        hostName,
        hostAvatarUrl: interaction.user.displayAvatarURL({ extension: 'png', size: 128 }),
        serverId: target.serverId,
        channelId: target.channelId,
        resenhaUserId: target.resenhaUserId,
        status: alreadyStreaming ? 'live' : 'waiting',
        createdAt: Date.now(),
        startedAt: Date.now(),
        endedAt: 0,
        streamTitle: alreadyStreaming?.gameActivity?.name || alreadyStreaming?.screenLabel || '',
        hasSeenThumb: Boolean(alreadyStreaming?.hasThumb),
        lastEditAt: Date.now(),
        timer: null,
        updating: false,
      };
      shareSessions.set(sessionId, session);

      const png = await buildSharePng(session, live);
      const file = new AttachmentBuilder(png, { name: `resenha-share.png` });
      const sent = await interaction.editReply({
        files: [file],
        components: buildShareComponents(session),
      });
      session.messageId = sent.id;

      // Immediately give ONLY the host a 1-click ephemeral launch link to start sharing in the Desktop app!
      if (session.status === 'waiting') {
        const shareLaunchUrl = openUrl('share', {
          s: session.serverId,
          c: session.channelId,
          ds: session.id,
        });
        const hostRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setLabel('Abrir ResenhaCast e Compartilhar')
            .setEmoji('🖥️')
            .setStyle(ButtonStyle.Link)
            .setURL(shareLaunchUrl),
        );
        await interaction.followUp({
          content: `Pronto, **${hostName}**! Clique abaixo para abrir o **ResenhaCast Desktop** já no canal **${live.channel.name}** (${live.server.name}) e compartilhar sua tela:`,
          components: [hostRow],
          flags: MessageFlags.Ephemeral,
        });
      }
      return;
    }

    if (name === 'call') {
      const target = resolveTargetChannel(interaction.user.id, interaction.guildId);
      if (!target) {
        const embed = new EmbedBuilder()
          .setColor(BRAND_CYAN)
          .setTitle('⚙️ Configure seu servidor primeiro')
          .setDescription(
            'Antes de usar `/call`, configure qual servidor e canal de voz do **ResenhaCast** você quer usar rodando **`/configurar`**.',
          );
        await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
        return;
      }

      const live = bridge.getChannelLiveState(target.serverId, target.channelId);
      if (!live) {
        await interaction.reply({
          content: 'O canal configurado não existe mais no ResenhaCast. Rode `/configurar` novamente.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      await interaction.deferReply();

      const widgetId = crypto.randomBytes(6).toString('base64url');
      const inviterName = interaction.member && 'displayName' in interaction.member
        ? String((interaction.member as any).displayName || interaction.user.displayName || interaction.user.username)
        : (interaction.user.displayName || interaction.user.username);

      const widget: ActiveCallWidget = {
        id: widgetId,
        discordChannelId: interaction.channelId,
        messageId: '',
        inviterName,
        inviterAvatarUrl: interaction.user.displayAvatarURL({ extension: 'png', size: 128 }),
        serverId: target.serverId,
        channelId: target.channelId,
        createdAt: Date.now(),
        lastEditAt: Date.now(),
        timer: null,
        updating: false,
      };
      callWidgets.set(widgetId, widget);

      const png = await buildCallPng(widget, live);
      const file = new AttachmentBuilder(png, { name: 'resenha-call.png' });
      const sent = await interaction.editReply({
        files: [file],
        components: buildCallComponents(widget),
      });
      widget.messageId = sent.id;
      return;
    }

    if (name === 'cartinha') {
      let rawNick = (interaction.options.getString('apelido') || '').trim().replace(/^@/, '');
      if (!rawNick) {
        const link = getUserLink(interaction.user.id);
        const linkedNick = link ? bridge.cartinha.getLinkedNickname(link.resenha_user_id) : null;
        if (!linkedNick) {
          await interaction.reply({
            content: 'Informe um `@apelido` (ex.: `/cartinha apelido:@thore`) ou vincule sua conta do ResenhaCast + Cartinha usando `/configurar`.',
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        rawNick = linkedNick;
      }

      await interaction.deferReply();
      try {
        const { profile } = await bridge.cartinha.lookupPublic(rawNick, false);
        const png = await renderCartinhaWidget(
          profile,
          hash => bridge.cartinha.getAssetBuffer(profile.nickname, profile.playerKey, hash),
          0,
        );
        const file = new AttachmentBuilder(png, { name: `cartinha-${profile.nickname}.png` });
        await interaction.editReply({
          files: [file],
          components: buildCartinhaComponents(profile.nickname, profile.profileUrl, 0, profile.keychainPages.length),
        });
      } catch (err: any) {
        const msg = err?.message || 'Não foi possível carregar este perfil do Cartinha agora.';
        const embed = new EmbedBuilder()
          .setColor(BRAND_ERR)
          .setTitle('🃏 Cartinha')
          .setDescription(msg);
        await interaction.editReply({ embeds: [embed] });
      }
      return;
    }

    if (name === 'resenha') {
      await interaction.deferReply();
      if (!promoBufferCache) {
        promoBufferCache = await renderResenhaPromoWidget();
      }
      const file = new AttachmentBuilder(promoBufferCache, { name: 'resenhacast.png' });
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setLabel('Abrir no App')
          .setEmoji('🚀')
          .setStyle(ButtonStyle.Link)
          .setURL(openUrl('app')),
        new ButtonBuilder()
          .setLabel('Acessar site')
          .setEmoji('🌐')
          .setStyle(ButtonStyle.Link)
          .setURL(appOrigin()),
        new ButtonBuilder()
          .setLabel('Baixar App Windows')
          .setEmoji('⬇️')
          .setStyle(ButtonStyle.Link)
          .setURL(`${appOrigin()}/api/desktop/download`),
      );
      await interaction.editReply({ files: [file], components: [row] });
      return;
    }
  }

  // ---- Interactive Button Handlers ----
  async function handleButton(interaction: ButtonInteraction) {
    const id = interaction.customId;

    if (id.startsWith('rcx:cfg:continue:')) {
      const scope = id.endsWith(':personal') ? 'personal' : 'guild';
      const reply = buildConfigReply(
        {
          id: interaction.user.id,
          username: interaction.user.username,
          displayName: interaction.user.displayName || interaction.user.username,
          avatarUrl: interaction.user.displayAvatarURL({ extension: 'png', size: 128 }),
        },
        interaction.guildId,
        scope,
      );
      await interaction.update(reply);
      return;
    }

    if (id === 'rcx:cfg:unlink') {
      run('DELETE FROM discord_user_links WHERE discord_user_id=?', interaction.user.id);
      const embed = new EmbedBuilder()
        .setColor(BRAND_OK)
        .setTitle('🔓 Conta desvinculada')
        .setDescription('Sua conta do ResenhaCast foi desvinculada deste Discord. Rode `/configurar` quando quiser vincular novamente.');
      await interaction.update({ embeds: [embed], components: [] });
      return;
    }

    if (id.startsWith('rcx:share:go:')) {
      const sessionId = id.slice('rcx:share:go:'.length);
      const session = shareSessions.get(sessionId);
      if (!session) {
        await interaction.reply({
          content: 'Esta sessão de `/share` já expirou. Use `/share` novamente para criar uma nova!',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      if (interaction.user.id !== session.hostDiscordId) {
        await interaction.reply({
          content: `Apenas **${session.hostName}** pode iniciar esta transmissão! Clique em **▶️ Assistir** para abrir a live no ResenhaCast.`,
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      const url = openUrl('share', { s: session.serverId, c: session.channelId, ds: session.id });
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setLabel('Abrir ResenhaCast e Compartilhar')
          .setEmoji('🖥️')
          .setStyle(ButtonStyle.Link)
          .setURL(url),
      );
      await interaction.reply({
        content: 'Clique abaixo para abrir o **ResenhaCast Desktop** já compartilhando tela no canal configurado:',
        components: [row],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (id.startsWith('rcx:share:refresh:')) {
      const sessionId = id.slice('rcx:share:refresh:'.length);
      const session = shareSessions.get(sessionId);
      if (!session) {
        await interaction.reply({ content: 'Esta transmissão já foi encerrada.', flags: MessageFlags.Ephemeral });
        return;
      }
      await interaction.deferUpdate();
      await pushShareEdit(session);
      return;
    }

    if (id.startsWith('rcx:call:refresh:')) {
      const widgetId = id.slice('rcx:call:refresh:'.length);
      const widget = callWidgets.get(widgetId);
      if (!widget) {
        await interaction.reply({ content: 'Este convite expirou. Use `/call` para gerar um novo card!', flags: MessageFlags.Ephemeral });
        return;
      }
      await interaction.deferUpdate();
      await pushCallEdit(widget);
      return;
    }

    if (id.startsWith('rcx:ct:page:') || id.startsWith('rcx:ct:refresh:')) {
      const isRefresh = id.startsWith('rcx:ct:refresh:');
      const parts = id.split(':'); // rcx : ct : page|refresh : nickname : pageIdx
      const nickname = parts[3] || '';
      const pageIdx = Math.max(0, Number(parts[4] || 0) || 0);
      if (!nickname) return;
      await interaction.deferUpdate();
      try {
        const { profile } = await bridge.cartinha.lookupPublic(nickname, isRefresh);
        const png = await renderCartinhaWidget(
          profile,
          hash => bridge.cartinha.getAssetBuffer(profile.nickname, profile.playerKey, hash),
          pageIdx,
        );
        const file = new AttachmentBuilder(png, { name: `cartinha-${profile.nickname}-${pageIdx}.png` });
        await interaction.editReply({
          files: [file],
          components: buildCartinhaComponents(profile.nickname, profile.profileUrl, pageIdx, profile.keychainPages.length),
        });
      } catch (err: any) {
        await interaction.followUp({
          content: err?.message || 'Não foi possível atualizar este perfil do Cartinha agora.',
          flags: MessageFlags.Ephemeral,
        });
      }
      return;
    }
  }

  // ---- Interactive Select Menu Handlers ----
  async function handleSelectMenu(interaction: StringSelectMenuInteraction) {
    const id = interaction.customId;
    const link = getUserLink(interaction.user.id);
    if (!link) {
      await interaction.reply({ content: 'Vincule sua conta primeiro com `/configurar`.', flags: MessageFlags.Ephemeral });
      return;
    }

    if (id.startsWith('rcx:cfg:server:')) {
      const scope = id.endsWith(':personal') ? 'personal' : 'guild';
      const serverId = interaction.values[0];
      const servers = bridge.listUserServersWithVoiceChannels(link.resenha_user_id);
      const srv = servers.find(s => s.id === serverId);
      if (!srv || !srv.channels.length) {
        await interaction.reply({ content: 'Servidor ou canais de voz não encontrados.', flags: MessageFlags.Ephemeral });
        return;
      }

      const embed = new EmbedBuilder()
        .setColor(BRAND_CYAN)
        .setTitle(`🔊 Escolha o canal de voz em ${srv.name}`)
        .setDescription('Esse será o canal aberto automaticamente quando alguém usar `/share` ou `/call`.');
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`rcx:cfg:channel:${scope}:${srv.id}`)
        .setPlaceholder('Escolha o canal de voz principal…')
        .addOptions(
          srv.channels.slice(0, 25).map(c => ({
            label: c.name.slice(0, 100),
            description: `Canal de voz em ${srv.name}`.slice(0, 100),
            value: c.id,
          })),
        );
      await interaction.update({
        embeds: [embed],
        components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)],
      });
      return;
    }

    if (id.startsWith('rcx:cfg:channel:')) {
      const parts = id.split(':'); // rcx : cfg : channel : scope : serverId
      const scope = parts[3] === 'personal' ? 'personal' : 'guild';
      const serverId = parts[4];
      const channelId = interaction.values[0];

      if (!bridge.isMember(link.resenha_user_id, serverId)) {
        await interaction.reply({ content: 'Você não tem acesso a esse servidor do ResenhaCast.', flags: MessageFlags.Ephemeral });
        return;
      }
      const live = bridge.getChannelLiveState(serverId, channelId);
      if (!live) {
        await interaction.reply({ content: 'Canal de voz inválido.', flags: MessageFlags.Ephemeral });
        return;
      }

      const now = Date.now();
      if (scope === 'guild' && interaction.guildId) {
        run(
          `INSERT INTO discord_guild_configs(guild_id, server_id, channel_id, configured_by, configured_by_discord_id, updated_at)
           VALUES (?,?,?,?,?,?)
           ON CONFLICT(guild_id) DO UPDATE SET
             server_id=excluded.server_id, channel_id=excluded.channel_id,
             configured_by=excluded.configured_by, configured_by_discord_id=excluded.configured_by_discord_id,
             updated_at=excluded.updated_at`,
          interaction.guildId,
          serverId,
          channelId,
          link.resenha_user_id,
          interaction.user.id,
          now,
        );
        if (!link.default_server_id) {
          run(
            'UPDATE discord_user_links SET default_server_id=?, default_channel_id=? WHERE discord_user_id=?',
            serverId,
            channelId,
            interaction.user.id,
          );
        }
      } else {
        run(
          'UPDATE discord_user_links SET default_server_id=?, default_channel_id=? WHERE discord_user_id=?',
          serverId,
          channelId,
          interaction.user.id,
        );
      }

      const embed = new EmbedBuilder()
        .setColor(BRAND_OK)
        .setTitle('✅ ResenhaX configurado!')
        .setDescription(
          `🏠 **Servidor:** ${live.server.name}\n` +
          `🔊 **Canal de voz:** ${live.channel.name}\n` +
          `🎯 **Escopo:** ${scope === 'guild' && interaction.guildId ? 'Este servidor do Discord' : 'Seu padrão pessoal'}\n\n` +
          'Tudo pronto! Agora é só mandar **`/share`**, **`/call`**, **`/cartinha`** ou **`/resenha`**.',
        )
        .setFooter({ text: 'ResenhaCast · ResenhaX' });
      await interaction.update({ embeds: [embed], components: [] });
      return;
    }
  }

  client.on(Events.InteractionCreate, async (interaction: Interaction) => {
    try {
      if (interaction.isChatInputCommand()) await handleSlashCommand(interaction);
      else if (interaction.isButton()) await handleButton(interaction);
      else if (interaction.isStringSelectMenu()) await handleSelectMenu(interaction);
    } catch (err: any) {
      console.error('[ResenhaX] Erro em interação:', err?.message || err);
      try {
        if (interaction.isRepliable()) {
          if (interaction.deferred || interaction.replied) {
            await interaction.followUp({ content: 'Ops, algo falhou ao processar esse comando.', flags: MessageFlags.Ephemeral });
          } else {
            await interaction.reply({ content: 'Ops, algo falhou ao processar esse comando.', flags: MessageFlags.Ephemeral });
          }
        }
      } catch {}
    }
  });

  client.once(Events.ClientReady, async readyClient => {
    console.log(`[ResenhaX] Bot do Discord conectado como ${readyClient.user.tag}`);
    readyClient.user.setPresence({
      status: 'online',
      activities: [{ name: 'ResenhaCast · /share', type: ActivityType.Watching }],
    });

    try {
      const appId = (process.env.DISCORD_CLIENT_ID || readyClient.application.id).trim();
      const devGuildId = (process.env.DISCORD_DEV_GUILD_ID || '').trim();
      const rest = new REST({ version: '10' }).setToken(token);
      const body = RESENHAX_SLASH_COMMANDS.map(c => c.toJSON());
      if (devGuildId) {
        await rest.put(Routes.applicationGuildCommands(appId, devGuildId), { body });
        console.log(`[ResenhaX] ${body.length} comandos registrados na guild de teste ${devGuildId}`);
      } else {
        await rest.put(Routes.applicationCommands(appId), { body });
        console.log(`[ResenhaX] ${body.length} comandos globais registrados no Discord`);
      }
    } catch (err: any) {
      console.error('[ResenhaX] Falha ao registrar comandos slash:', err?.message || err);
    }
  });

  client.on(Events.Error, err => {
    console.error('[ResenhaX] Discord client error:', err?.message || err);
  });

  void client.login(token).catch(err => {
    console.error('[ResenhaX] Falha ao conectar no Discord:', err?.message || err);
  });

  return {
    async stop() {
      clearInterval(sweepTimer);
      unsubscribeBridge();
      for (const s of shareSessions.values()) if (s.timer) clearTimeout(s.timer);
      for (const w of callWidgets.values()) if (w.timer) clearTimeout(w.timer);
      shareSessions.clear();
      callWidgets.clear();
      await client.destroy();
    },
  };
}
