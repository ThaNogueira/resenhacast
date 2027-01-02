import crypto from 'node:crypto';
import {
  ActionRowBuilder,
  ActivityType,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  Client,
  ContainerBuilder,
  Events,
  GatewayIntentBits,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  PermissionsBitField,
  REST,
  RoleSelectMenuBuilder,
  Routes,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type ButtonInteraction,
  type ChannelSelectMenuInteraction,
  type ChatInputCommandInteraction,
  type Guild,
  type Interaction,
  type RoleSelectMenuInteraction,
  type StringSelectMenuInteraction,
} from 'discord.js';
import type { DiscordBridgeEvent } from './community.js';
import type { AsyncDiscordBridge } from './discordInternalApi.js';
import {
  createEmptyIconRegistry,
  syncApplicationIcons,
  type IconName,
  type IconRegistry,
} from './discordIcons.js';
import {
  CARTINHA_RESET_HOURS,
  computeCartinhaWindowStatus,
  renderCartinhaResetBannerWithMeta,
  renderCartinhaWidget,
  renderCartinhaWindowGif,
  renderResenhaPromoWidget,
  renderServerThumb,
  renderShareWidget,
  type CartinhaWindowStatus,
} from './discordRender.js';

const BRAND_CYAN = 0x39b9eb;
const BRAND_OK = 0x39d89b;
const BRAND_LIVE = 0xf43f5e;
const BRAND_VIOLET = 0x8e8bff;
const BRAND_MUTED = 0x52525b;

const SHARE_WAIT_TTL_MS = 15 * 60_000;
const SHARE_LIVE_MAX_MS = 12 * 60 * 60_000;
const CALL_WIDGET_TTL_MS = 2 * 60 * 60_000;
const EDIT_THROTTLE_MS = 12_000;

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

function hexToInt(hex: string | undefined, fallback: number): number {
  if (!hex) return fallback;
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  return m ? parseInt(m[1], 16) : fallback;
}

function formatDurationShort(ms: number): string {
  const mins = Math.max(1, Math.floor(ms / 60_000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

function escMd(s: string): string {
  return String(s || '').replace(/([*_~`|\\])/g, '\\$1');
}

function getBrasiliaParts(now = new Date()): { dateKey: string; year: number; month: number; day: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value || '00';
  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  const rawHour = Number(get('hour'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(get('minute'));
  const dateKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { dateKey, year, month, day, hour, minute };
}

function nextCartinhaWindowUnix(now = new Date()): { unix: number; hour: number } {
  const br = getBrasiliaParts(now);
  const nextHourToday = CARTINHA_RESET_HOURS.find(h => h > br.hour);
  if (nextHourToday !== undefined) {
    const iso = `${br.dateKey}T${String(nextHourToday).padStart(2, '0')}:00:00-03:00`;
    return { unix: Math.floor(Date.parse(iso) / 1000), hour: nextHourToday };
  }
  const tomorrow = new Date(Date.parse(`${br.dateKey}T12:00:00-03:00`) + 86_400_000);
  const nextBr = getBrasiliaParts(tomorrow);
  const iso = `${nextBr.dateKey}T00:00:00-03:00`;
  return { unix: Math.floor(Date.parse(iso) / 1000), hour: 0 };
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
    .setDescription('Inicia um widget nativo de compartilhamento de tela no ResenhaCast'),
  new SlashCommandBuilder()
    .setName('call')
    .setDescription('Convida a galera para a call do ResenhaCast com status e participantes ao vivo'),
  new SlashCommandBuilder()
    .setName('cartinha')
    .setDescription('Exibe o perfil público e o chaveiro do Cartinha')
    .addStringOption(opt =>
      opt
        .setName('apelido')
        .setDescription('O @ do jogador no Cartinha (opcional se já vinculou no ResenhaCast)')
        .setRequired(false),
    ),
  new SlashCommandBuilder()
    .setName('cartinha-aviso')
    .setDescription('Configura os avisos automáticos de reset do Cartinha (00h, 08h, 14h e 20h BRT)'),
  new SlashCommandBuilder()
    .setName('janela')
    .setDescription('Mostra a prévia animada e o timer em tempo real até a próxima janela do Cartinha'),
  new SlashCommandBuilder()
    .setName('resenha')
    .setDescription('Apresenta o ResenhaCast com links para abrir no app, criar conta ou baixar'),
];

export function startDiscordBot(bridge: AsyncDiscordBridge): { stop: () => Promise<void> } | null {
  const token = (process.env.DISCORD_BOT_TOKEN || '').trim();
  if (!token) {
    console.log('[ResenhaX] DISCORD_BOT_TOKEN não definido — bot do Discord desativado.');
    return null;
  }

  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
  });

  let icons: IconRegistry = createEmptyIconRegistry();
  const shareSessions = new Map<string, ActiveShareSession>();
  const callWidgets = new Map<string, ActiveCallWidget>();
  const liveJanelaTimers = new Map<string, ReturnType<typeof setInterval>>();
  let promoBufferCache: Buffer | null = null;

  const ic = (name: IconName): string => {
    const t = icons.tag(name);
    return t ? `${t} ` : '';
  };

  function makeBtn(opts: {
    label?: string;
    icon?: IconName;
    style: ButtonStyle;
    customId?: string;
    url?: string;
    fallbackLabel?: string;
  }): ButtonBuilder {
    const btn = new ButtonBuilder().setStyle(opts.style);
    if (opts.url) btn.setURL(opts.url);
    else if (opts.customId) btn.setCustomId(opts.customId);

    const emoji = opts.icon ? icons.button(opts.icon) : undefined;
    if (emoji) btn.setEmoji(emoji);
    if (opts.label) btn.setLabel(opts.label);
    else if (!emoji && opts.fallbackLabel) btn.setLabel(opts.fallbackLabel);
    return btn;
  }

  function simpleNoticeV2(title: string, description: string, accent = BRAND_CYAN): ContainerBuilder {
    return new ContainerBuilder()
      .setAccentColor(accent)
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### ${title}\n${description}`));
  }

  async function resolveTargetChannel(discordUserId: string, guildId: string | null): Promise<{
    serverId: string;
    channelId: string;
    resenhaUserId: string;
  } | null> {
    const link = await bridge.getUserLink(discordUserId);
    if (link?.default_server_id && link?.default_channel_id && await bridge.isMember(link.resenha_user_id, link.default_server_id)) {
      const live = await bridge.getChannelLiveState(link.default_server_id, link.default_channel_id);
      if (live.state) {
        return {
          serverId: link.default_server_id,
          channelId: link.default_channel_id,
          resenhaUserId: link.resenha_user_id,
        };
      }
    }
    const gcfg = guildId ? await bridge.getGuildConfig(guildId) : undefined;
    if (gcfg && await bridge.isMember(gcfg.configured_by, gcfg.server_id)) {
      const live = await bridge.getChannelLiveState(gcfg.server_id, gcfg.channel_id);
      if (live.state) {
        return {
          serverId: gcfg.server_id,
          channelId: gcfg.channel_id,
          resenhaUserId: link?.resenha_user_id || '',
        };
      }
    }
    return null;
  }

  function findAutoCartinhaRoleId(guild: Guild | null | undefined): string {
    if (!guild) return '';
    const found = guild.roles.cache.find(r => r.name.trim().toLowerCase() === 'cartinha');
    return found?.id || '';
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

  // ---- NATIVE COMPONENTS V2: Cartinha Reset Alert ----
  async function buildCartinhaResetV2Payload(opts: {
    roleId: string;
    windowHour?: number | null;
    isTest?: boolean;
  }) {
    const next = nextCartinhaWindowUnix();
    const rendered = await renderCartinhaResetBannerWithMeta(opts.windowHour ?? null);
    const fileName = `cartinha-reset-${Date.now()}.png`;
    const file = new AttachmentBuilder(rendered.buffer, { name: fileName });

    const windowLabel = typeof opts.windowHour === 'number'
      ? `Janela das **${String(opts.windowHour).padStart(2, '0')}:00**`
      : 'Janela liberada';
    const mentionPrefix = opts.roleId ? `<@&${opts.roleId}> ` : '';
    const charCredit = rendered.character ? ` · ${rendered.character.name} (${rendered.character.work})` : '';

    const container = new ContainerBuilder()
      .setAccentColor(hexToInt(rendered.character?.accent, BRAND_VIOLET))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## ${ic('rc_cards')}**Cartinha resetou!** · ${windowLabel}${opts.isTest ? ' *(teste)*' : ''}\n` +
          `${mentionPrefix}Vá resgatar os seus pacotes e os seus selinhos — os cooldowns acabaram de virar.\n` +
          `-# Janelas oficiais: 00:00 · 08:00 · 14:00 · 20:00 (Brasília) · Próxima janela <t:${next.unix}:R>${charCredit}`,
        ),
      )
      .addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems(
          new MediaGalleryItemBuilder()
            .setURL(`attachment://${fileName}`)
            .setDescription('Cartinha resetou — Vá resgatar os seus pacotes e os seus selinhos.'),
        ),
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          makeBtn({
            label: 'Abrir Cartinha',
            icon: 'rc_external',
            style: ButtonStyle.Link,
            url: 'https://cartinha.net',
          }),
          makeBtn({
            label: 'Ver próxima janela',
            icon: 'rc_clock',
            style: ButtonStyle.Secondary,
            customId: 'rcx:jan:reroll',
          }),
          makeBtn({
            label: 'Abrir ResenhaCast',
            icon: 'rc_brand',
            style: ButtonStyle.Link,
            url: openUrl('app'),
          }),
        ),
      );

    return {
      components: [container],
      files: [file],
      flags: MessageFlags.IsComponentsV2 as const,
      allowedMentions: opts.roleId ? { roles: [opts.roleId] } : { parse: [] as const },
    };
  }

  // ---- NATIVE COMPONENTS V2: /janela (60s Real-Time Ticking GIF + Native Live Text Timer) ----
  function buildTextProgressBar(fraction: number, width = 16): string {
    const pos = Math.max(0, Math.min(width - 1, Math.round(fraction * (width - 1))));
    let out = '';
    for (let i = 0; i < width; i++) {
      if (i === pos) out += '●';
      else if (i < pos) out += '━';
      else out += '─';
    }
    return out;
  }

  function buildJanelaContainer(opts: {
    status: CartinhaWindowStatus;
    fileName: string;
    character: { id: string; name: string; work: string; accent: string } | null;
  }): ContainerBuilder {
    const { status, fileName, character } = opts;
    const charLine = character ? ` · **${escMd(character.name)}** *(${escMd(character.work)})*` : '';
    const charId = character?.id || '';
    const bar = buildTextProgressBar(status.segmentProgress, 16);

    return new ContainerBuilder()
      .setAccentColor(hexToInt(character?.accent, BRAND_VIOLET))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## ${ic('rc_clock')}Próxima janela do Cartinha · **${status.nextHourLabel}**\n` +
          `Reset **<t:${status.nextUnix}:R>** · às **<t:${status.nextUnix}:t>** *(Horário de Brasília)*\n` +
          `\`${status.prevHourLabel} ${bar} ${status.nextHourLabel}\` **${status.percentInSegment}%**\n` +
          `-# ${status.proximityLabel}${charLine}`,
        ),
      )
      .addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems(
          new MediaGalleryItemBuilder()
            .setURL(`attachment://${fileName}`)
            .setDescription(`Próxima janela do Cartinha às ${status.nextHourLabel} — faltam ${status.remainingHuman}`),
        ),
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          makeBtn({
            label: 'Atualizar',
            icon: 'rc_refresh',
            style: ButtonStyle.Secondary,
            customId: `rcx:jan:refresh:${charId}`,
          }),
          makeBtn({
            label: 'Outro personagem',
            icon: 'rc_sparkle',
            style: ButtonStyle.Primary,
            customId: 'rcx:jan:reroll',
          }),
          makeBtn({
            label: 'Abrir Cartinha',
            icon: 'rc_external',
            style: ButtonStyle.Link,
            url: 'https://cartinha.net',
          }),
        ),
      );
  }

  async function buildJanelaV2Payload(preferCharId?: string) {
    const rendered = await renderCartinhaWindowGif({ preferCharId, durationSec: 60 });
    const fileName = `cartinha-janela-${Date.now()}.gif`;
    const file = new AttachmentBuilder(rendered.buffer, { name: fileName });
    const container = buildJanelaContainer({
      status: rendered.status,
      fileName,
      character: rendered.character,
    });
    return {
      payload: {
        components: [container],
        files: [file],
        flags: MessageFlags.IsComponentsV2 as const,
      },
      fileName,
      character: rendered.character,
    };
  }

  function startJanelaLiveTicker(
    channelId: string,
    messageId: string,
    _fileName: string,
    character: { id: string; name: string; work: string; accent: string } | null,
  ) {
    const prev = liveJanelaTimers.get(messageId);
    if (prev) clearInterval(prev);

    // Every 58s (right as the 60-second ticking GIF finishes), seamlessly push the next 60s live GIF
    // for up to 5 continuous minutes! Meanwhile Discord's <t:nextUnix:R> text timer stays live forever.
    let rounds = 0;
    const MAX_ROUNDS = 4; // initial 1m + 4 auto-renewals = 5 full minutes of live second-by-second countdown
    const timer = setInterval(() => {
      rounds++;
      if (rounds > MAX_ROUNDS) {
        clearInterval(timer);
        liveJanelaTimers.delete(messageId);
        return;
      }
      void (async () => {
        try {
          const ch = await client.channels.fetch(channelId).catch(() => null);
          if (!ch || !ch.isTextBased() || !('messages' in ch)) {
            clearInterval(timer);
            liveJanelaTimers.delete(messageId);
            return;
          }
          const msg = await ch.messages.fetch(messageId).catch(() => null);
          if (!msg) {
            clearInterval(timer);
            liveJanelaTimers.delete(messageId);
            return;
          }
          const built = await buildJanelaV2Payload(character?.id || undefined);
          await msg.edit(built.payload);
        } catch (err: any) {
          if (err?.code === 10008 || err?.code === 10003 || err?.code === 50001) {
            clearInterval(timer);
            liveJanelaTimers.delete(messageId);
          }
        }
      })();
    }, 58_000);
    timer.unref?.();
    liveJanelaTimers.set(messageId, timer);
  }

  async function buildCartinhaAlertConfigV2(guild: Guild, fallbackChannelId: string): Promise<ContainerBuilder> {
    const existing = await bridge.getCartinhaAlert(guild.id);
    const autoRoleId = existing?.role_id || findAutoCartinhaRoleId(guild);
    const channelId = existing?.channel_id || fallbackChannelId;
    const enabled = existing ? existing.enabled !== 0 : false;
    const next = nextCartinhaWindowUnix();

    const statusLine = existing
      ? (enabled ? '**Ativado**' : '*Pausado*')
      : '*Ainda não ativado* (selecione um canal ou clique em Ativar)';

    return new ContainerBuilder()
      .setAccentColor(BRAND_VIOLET)
      .addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              `## ${ic('rc_cards')}Avisos de Reset do Cartinha\n` +
              'Envia um banner com personagem aleatório marcando o cargo escolhido em todas as janelas oficiais.',
            ),
          )
          .setButtonAccessory(
            makeBtn({
              label: enabled ? 'Pausar avisos' : 'Ativar avisos',
              style: enabled ? ButtonStyle.Danger : ButtonStyle.Success,
              customId: 'rcx:cta:toggle',
            }),
          ),
      )
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `**Status** — ${statusLine}\n` +
          `**Canal de avisos** — ${channelId ? `<#${channelId}>` : '*Não definido*'}\n` +
          `**Cargo mencionado** — ${autoRoleId ? `<@&${autoRoleId}>` : '*Nenhum selecionado (selecione abaixo quando o cargo for criado)*'}\n` +
          `**Horários (Brasília)** — \`00:00\` · \`08:00\` · \`14:00\` · \`20:00\` · Próxima janela <t:${next.unix}:R>`,
        ),
      )
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addActionRowComponents(
        new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
          new ChannelSelectMenuBuilder()
            .setCustomId('rcx:cta:channel')
            .setPlaceholder('Escolha o canal onde o aviso será enviado…')
            .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
        ),
      )
      .addActionRowComponents(
        new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(
          new RoleSelectMenuBuilder()
            .setCustomId('rcx:cta:role')
            .setPlaceholder('Escolha o cargo para marcar (ex.: @Cartinha)…'),
        ),
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          makeBtn({
            label: 'Testar aviso agora',
            icon: 'rc_play',
            style: ButtonStyle.Primary,
            customId: 'rcx:cta:test',
          }),
        ),
      );
  }

  let checkingCartinhaReset = false;
  async function tickCartinhaResetAlerts() {
    if (checkingCartinhaReset || !client.isReady()) return;
    const br = getBrasiliaParts();
    if (!(CARTINHA_RESET_HOURS as readonly number[]).includes(br.hour)) return;
    if (br.minute > 4) return;

    const slotKey = `${br.dateKey}@${String(br.hour).padStart(2, '0')}:00`;
    checkingCartinhaReset = true;
    try {
      const configs = await bridge.listDueCartinhaAlerts(slotKey);
      if (!configs.length) return;
      for (const cfg of configs) {
        try {
          const guild = client.guilds.cache.get(cfg.guild_id) || await client.guilds.fetch(cfg.guild_id).catch(() => null);
          const ch = await client.channels.fetch(cfg.channel_id).catch(() => null);
          if (!ch || !ch.isTextBased() || !('send' in ch)) continue;

          let roleId = cfg.role_id;
          if (!roleId && guild) {
            await guild.roles.fetch().catch(() => {});
            roleId = findAutoCartinhaRoleId(guild);
          }

          await bridge.markCartinhaAlertSlot(cfg.guild_id, slotKey, roleId || undefined);
          const payload = await buildCartinhaResetV2Payload({
            roleId,
            windowHour: br.hour,
            isTest: false,
          });
          await ch.send(payload);
          console.log(`[ResenhaX] Aviso de reset Cartinha (${slotKey}) enviado em guild=${cfg.guild_id} canal=${cfg.channel_id}`);
        } catch (err: any) {
          console.error(`[ResenhaX] Falha ao enviar aviso Cartinha em guild=${cfg.guild_id}:`, err?.message || err);
        }
      }
    } catch (err: any) {
      console.warn('[ResenhaX] Falha ao consultar avisos do Cartinha:', err?.message || err);
    } finally {
      checkingCartinhaReset = false;
    }
  }

  const cartinhaAlertTimer = setInterval(() => {
    void tickCartinhaResetAlerts();
  }, 15_000);
  cartinhaAlertTimer.unref?.();

  // ---- NATIVE COMPONENTS V2: /share ----
  async function buildShareV2Payload(
    session: ActiveShareSession,
    bundle: Awaited<ReturnType<AsyncDiscordBridge['getChannelLiveState']>>,
  ) {
    const live = bundle.state!;
    const streamer = session.resenhaUserId
      ? live.participants.find(p => p.userId === session.resenhaUserId)
      : undefined;
    const isLive = session.status === 'live' && Boolean(streamer?.screen);
    const thumb = isLive && streamer ? await bridge.getStreamThumb(session.channelId, streamer.userId) : null;
    const gameIconBuf = streamer ? (bundle.gameIconBuffers[streamer.userId] || null) : null;
    const hostAvatarBuf = streamer ? (bundle.avatarBuffers[streamer.userId] || null) : null;

    const displayHost = streamer?.displayName || session.hostName;
    const streamTitle =
      streamer?.gameActivity?.name ||
      streamer?.screenLabel ||
      session.streamTitle ||
      'Compartilhamento de tela';
    const viewersCount = streamer?.viewers.length || 0;
    const startedUnix = Math.floor(session.startedAt / 1000);

    const stamp = Date.now();
    const iconName = `srv-${stamp}.png`;
    const stageName = `stage-${stamp}.png`;

    const serverThumbBuf = await renderServerThumb(bundle.serverIconBuffer, live.server.name);
    const files: AttachmentBuilder[] = [new AttachmentBuilder(serverThumbBuf, { name: iconName })];

    let headerMd = '';
    if (session.status === 'live') {
      const viewerPiece = viewersCount === 1 ? '1 assistindo' : `${viewersCount} assistindo`;
      headerMd =
        `## ${ic('rc_live')}**${escMd(displayHost)}** está transmitindo **${escMd(streamTitle)}**\n` +
        `${ic('rc_voice')}**${escMd(live.server.name)}** · \`${escMd(live.channel.name)}\`   ·   ${ic('rc_eye')}${viewerPiece}   ·   <t:${startedUnix}:R>`;
    } else if (session.status === 'waiting') {
      headerMd =
        `## ${ic('rc_screen')}**${escMd(displayHost)}** iniciou o compartilhamento de tela\n` +
        `${ic('rc_voice')}**${escMd(live.server.name)}** · \`${escMd(live.channel.name)}\`   ·   Aguardando captura no Desktop`;
    } else {
      const dur = formatDurationShort((session.endedAt || Date.now()) - session.startedAt);
      headerMd =
        `## **${escMd(displayHost)}** encerrou a transmissão\n` +
        `${ic('rc_voice')}**${escMd(live.server.name)}** · \`${escMd(live.channel.name)}\`   ·   ${escMd(streamTitle)} · ${dur}`;
    }

    const accent = session.status === 'live' ? BRAND_LIVE : session.status === 'waiting' ? BRAND_CYAN : BRAND_MUTED;
    const container = new ContainerBuilder()
      .setAccentColor(accent)
      .addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(new TextDisplayBuilder().setContent(headerMd))
          .setThumbnailAccessory(new ThumbnailBuilder().setURL(`attachment://${iconName}`).setDescription(live.server.name)),
      );

    if (session.status !== 'ended') {
      const stageBuf = await renderShareWidget({
        status: session.status,
        serverName: live.server.name,
        serverIconBuffer: bundle.serverIconBuffer,
        channelName: live.channel.name,
        hostName: displayHost,
        hostAvatarSource: hostAvatarBuf || session.hostAvatarUrl || null,
        streamTitle,
        gameIconBuffer: gameIconBuf,
        thumbBuffer: thumb?.data || null,
        startedAt: session.startedAt,
        endedAt: session.endedAt || undefined,
        viewerCount: viewersCount,
        participants: live.participants.map(p => ({
          displayName: p.displayName,
          avatarSource: bundle.avatarBuffers[p.userId] || null,
          mic: p.mic,
          deafened: p.deafened,
          screen: p.screen,
          speaking: p.speaking,
        })),
      });
      files.push(new AttachmentBuilder(stageBuf, { name: stageName }));
      container.addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems(
          new MediaGalleryItemBuilder()
            .setURL(`attachment://${stageName}`)
            .setDescription(`${displayHost} — ${streamTitle}`),
        ),
      );
    }

    const count = live.participants.length;
    const rosterLine = count
      ? live.participants
          .slice(0, 6)
          .map(p => (p.screen ? `${ic('rc_live')}**${escMd(p.displayName)}**` : escMd(p.displayName)))
          .join(', ') + (count > 6 ? ` e +${count - 6}` : '')
      : 'Sala pronta — clique abaixo para entrar';

    container
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `${ic('rc_users')}**Na call (${count})** — ${rosterLine}\n` +
          `-# ResenhaCast · ResenhaX${session.status === 'live' ? ' · Atualiza automaticamente enquanto a live estiver ativa' : ''}`,
        ),
      );

    const row = new ActionRowBuilder<ButtonBuilder>();
    if (session.status === 'live') {
      row.addComponents(
        makeBtn({
          label: 'Assistir ao vivo',
          icon: 'rc_play',
          style: ButtonStyle.Link,
          url: openUrl('watch', { s: session.serverId, c: session.channelId, u: session.resenhaUserId, ds: session.id }),
        }),
        makeBtn({
          icon: 'rc_refresh',
          fallbackLabel: 'Atualizar',
          style: ButtonStyle.Secondary,
          customId: `rcx:share:refresh:${session.id}`,
        }),
      );
    } else if (session.status === 'ended') {
      row.addComponents(
        makeBtn({
          label: 'Entrar na call',
          icon: 'rc_headphones',
          style: ButtonStyle.Link,
          url: openUrl('call', { s: session.serverId, c: session.channelId }),
        }),
        makeBtn({
          label: 'Abrir ResenhaCast',
          icon: 'rc_brand',
          style: ButtonStyle.Link,
          url: openUrl('app'),
        }),
      );
    } else {
      row.addComponents(
        makeBtn({
          label: 'Assistir',
          icon: 'rc_play',
          style: ButtonStyle.Link,
          url: openUrl('watch', { s: session.serverId, c: session.channelId, ds: session.id }),
        }),
        makeBtn({
          label: 'Compartilhar',
          icon: 'rc_screen',
          style: ButtonStyle.Primary,
          customId: `rcx:share:go:${session.id}`,
        }),
        makeBtn({
          icon: 'rc_refresh',
          fallbackLabel: 'Atualizar',
          style: ButtonStyle.Secondary,
          customId: `rcx:share:refresh:${session.id}`,
        }),
      );
    }

    container.addActionRowComponents(row);
    return { components: [container], files, flags: MessageFlags.IsComponentsV2 as const };
  }

  async function pushShareEdit(session: ActiveShareSession) {
    if (session.updating || !session.messageId) return;
    session.updating = true;
    if (session.timer) {
      clearTimeout(session.timer);
      session.timer = null;
    }
    try {
      const bundle = await bridge.getChannelLiveState(session.serverId, session.channelId);
      if (!bundle.state) return;
      const ch = await client.channels.fetch(session.discordChannelId).catch(() => null);
      if (!ch || !ch.isTextBased() || !('messages' in ch)) return;
      const msg = await ch.messages.fetch(session.messageId).catch(() => null);
      if (!msg) {
        shareSessions.delete(session.id);
        void bridge.syncShareSession(session.id, null);
        return;
      }
      const payload = await buildShareV2Payload(session, bundle);
      await msg.edit(payload);
      session.lastEditAt = Date.now();
      if (session.status === 'ended') {
        shareSessions.delete(session.id);
        void bridge.syncShareSession(session.id, null);
      }
    } catch (err: any) {
      const code = err?.code;
      if (code === 10008 || code === 10003 || code === 50001) {
        shareSessions.delete(session.id);
        void bridge.syncShareSession(session.id, null);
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

  // ---- NATIVE COMPONENTS V2: /call ----
  async function buildCallV2Payload(
    widget: ActiveCallWidget,
    bundle: Awaited<ReturnType<AsyncDiscordBridge['getChannelLiveState']>>,
  ) {
    const live = bundle.state!;
    const iconName = `srv-call-${Date.now()}.png`;
    const serverThumbBuf = await renderServerThumb(bundle.serverIconBuffer, live.server.name);
    const files = [new AttachmentBuilder(serverThumbBuf, { name: iconName })];

    const count = live.participants.length;
    const liveCount = live.participants.filter(p => p.screen).length;
    const metaParts: string[] = [
      count === 0 ? 'Sala livre agora' : count === 1 ? '1 conectado' : `${count} conectados`,
    ];
    if (liveCount > 0) metaParts.push(liveCount === 1 ? '1 live ativa' : `${liveCount} lives ativas`);
    if (live.cinemaActive) metaParts.push(`Cineminha: ${live.cinemaTitle || 'ativo'}`);
    if (live.radioStation) metaParts.push(`Radinho: ${live.radioStation}`);

    const headerMd =
      `## ${ic('rc_voice')}${escMd(live.channel.name)} · **${escMd(live.server.name)}**\n` +
      `**${escMd(widget.inviterName)}** está convidando para uma call no ResenhaCast\n` +
      `-# ${metaParts.join(' · ')}`;

    let rosterMd: string;
    if (count === 0) {
      rosterMd = `Ninguém conectado ainda — clique em **Entrar na call** para abrir a sala direto no ResenhaCast Desktop.`;
    } else {
      const lines = live.participants.slice(0, 10).map(p => {
        const iconTag = p.screen ? ic('rc_live') : (!p.mic || p.deafened) ? ic('rc_micoff') : ic('rc_mic');
        let detail = 'Na call';
        if (p.screen) detail = p.gameActivity?.name ? `Transmitindo \`${escMd(p.gameActivity.name)}\`` : 'Transmitindo tela';
        else if (p.gameActivity?.name) detail = `Jogando \`${escMd(p.gameActivity.name)}\``;
        else if (p.deafened) detail = 'Ensurdecido';
        else if (!p.mic) detail = 'Mutado';
        return `${iconTag}**${escMd(p.displayName)}** — ${detail}`;
      });
      if (count > 10) lines.push(`-# + ${count - 10} pessoas na chamada`);
      rosterMd = lines.join('\n');
    }

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      makeBtn({
        label: 'Entrar na call',
        icon: 'rc_headphones',
        style: ButtonStyle.Link,
        url: openUrl('call', { s: widget.serverId, c: widget.channelId }),
      }),
      makeBtn({
        icon: 'rc_refresh',
        fallbackLabel: 'Atualizar',
        style: ButtonStyle.Secondary,
        customId: `rcx:call:refresh:${widget.id}`,
      }),
    );

    const container = new ContainerBuilder()
      .setAccentColor(count > 0 ? BRAND_OK : BRAND_CYAN)
      .addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(new TextDisplayBuilder().setContent(headerMd))
          .setThumbnailAccessory(new ThumbnailBuilder().setURL(`attachment://${iconName}`).setDescription(live.server.name)),
      )
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(rosterMd))
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addActionRowComponents(row);

    return { components: [container], files, flags: MessageFlags.IsComponentsV2 as const };
  }

  async function pushCallEdit(widget: ActiveCallWidget) {
    if (widget.updating || !widget.messageId) return;
    widget.updating = true;
    if (widget.timer) {
      clearTimeout(widget.timer);
      widget.timer = null;
    }
    try {
      const bundle = await bridge.getChannelLiveState(widget.serverId, widget.channelId);
      if (!bundle.state) return;
      const ch = await client.channels.fetch(widget.discordChannelId).catch(() => null);
      if (!ch || !ch.isTextBased() || !('messages' in ch)) return;
      const msg = await ch.messages.fetch(widget.messageId).catch(() => null);
      if (!msg) {
        callWidgets.delete(widget.id);
        return;
      }
      const payload = await buildCallV2Payload(widget, bundle);
      await msg.edit(payload);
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

  // ---- Subscribe to real-time ResenhaCast server events (local or SSE) ----
  const unsubscribeBridge = bridge.subscribe((event: DiscordBridgeEvent) => {
    void (async () => {
      if (event.type === 'share-claim') {
        const session = shareSessions.get(event.sessionId);
        if (!session || session.serverId !== event.serverId || session.channelId !== event.channelId) return;
        session.resenhaUserId = event.userId;
        void bridge.syncShareSession(session.id, {
          serverId: session.serverId,
          channelId: session.channelId,
          streamerUserId: session.resenhaUserId,
        });
        const bundle = await bridge.getChannelLiveState(session.serverId, session.channelId).catch(() => null);
        const streamer = bundle?.state?.participants.find(p => p.userId === event.userId);
        if (streamer?.screen) {
          session.status = 'live';
          session.startedAt = Date.now();
          session.streamTitle = streamer.gameActivity?.name || streamer.screenLabel || 'Compartilhando tela';
          scheduleShareEdit(session, 1800);
        }
        return;
      }

      if (event.type === 'channel-update') {
        const matchingShares = [...shareSessions.values()].filter(
          s => s.serverId === event.serverId && (!event.channelId || s.channelId === event.channelId),
        );
        for (const session of matchingShares) {
          const bundle = await bridge.getChannelLiveState(session.serverId, session.channelId).catch(() => null);
          const live = bundle?.state;
          if (!live) continue;

          if (session.status === 'waiting') {
            let streamer = session.resenhaUserId
              ? live.participants.find(p => p.userId === session.resenhaUserId && p.screen)
              : undefined;
            if (!streamer && !session.resenhaUserId && Date.now() - session.createdAt < 10 * 60_000) {
              const boundUserIds = new Set(
                [...shareSessions.values()]
                  .filter(s => s.id !== session.id && s.channelId === session.channelId && s.resenhaUserId)
                  .map(s => s.resenhaUserId),
              );
              streamer = live.participants.find(p => p.screen && !boundUserIds.has(p.userId));
              if (streamer) {
                session.resenhaUserId = streamer.userId;
                void bridge.syncShareSession(session.id, {
                  serverId: session.serverId,
                  channelId: session.channelId,
                  streamerUserId: session.resenhaUserId,
                });
              }
            }
            if (streamer?.screen) {
              session.status = 'live';
              session.startedAt = Date.now();
              session.streamTitle = streamer.gameActivity?.name || streamer.screenLabel || 'Compartilhando tela';
              session.hasSeenThumb = streamer.hasThumb;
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

        for (const widget of callWidgets.values()) {
          if (widget.serverId !== event.serverId) continue;
          if (event.channelId && widget.channelId !== event.channelId) continue;
          scheduleCallEdit(widget);
        }
      }
    })();
  });

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [sid, s] of shareSessions) {
      if (s.status === 'waiting' && now - s.createdAt > SHARE_WAIT_TTL_MS) {
        s.status = 'ended';
        s.endedAt = now;
        void pushShareEdit(s);
        shareSessions.delete(sid);
        void bridge.syncShareSession(sid, null);
      } else if (s.status === 'live' && now - s.startedAt > SHARE_LIVE_MAX_MS) {
        shareSessions.delete(sid);
        void bridge.syncShareSession(sid, null);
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

  // ---- NATIVE COMPONENTS V2: /configurar ----
  async function buildConfigV2(
    discordUser: { id: string; username: string; displayName: string; avatarUrl: string },
    guildId: string | null,
    scope: 'guild' | 'personal',
  ): Promise<ContainerBuilder> {
    const effectiveScope: 'guild' | 'personal' = guildId ? scope : 'personal';
    const link = await bridge.getUserLink(discordUser.id);

    if (!link) {
      const code = await bridge.createLinkToken({
        discordUserId: discordUser.id,
        username: discordUser.username,
        displayName: discordUser.displayName,
        avatarUrl: discordUser.avatarUrl,
        guildId: guildId || '',
      });
      const linkUrl = `${appOrigin()}/discord/link/${code}`;
      return new ContainerBuilder()
        .setAccentColor(BRAND_CYAN)
        .addSectionComponents(
          new SectionBuilder()
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                `## ${ic('rc_settings')}Vincular conta do ResenhaCast\n` +
                'Conecte sua conta para configurar o servidor e canal principal de `/share`, `/call` e seu `/cartinha`.',
              ),
            )
            .setButtonAccessory(
              makeBtn({
                label: 'Vincular conta',
                icon: 'rc_link',
                style: ButtonStyle.Link,
                url: linkUrl,
              }),
            ),
        )
        .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            '1. Clique em **Vincular conta** e confirme no ResenhaCast (já dá para escolher o servidor e canal lá).\n' +
            '2. Ou volte aqui e clique em **Continuar no Discord** para selecionar pelos menus.\n' +
            '-# ResenhaCast · ResenhaX · Código válido por 10 minutos · Para avisos de reset use /cartinha-aviso',
          ),
        )
        .addActionRowComponents(
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            makeBtn({
              label: 'Já vinculei, continuar',
              icon: 'rc_refresh',
              style: ButtonStyle.Primary,
              customId: `rcx:cfg:continue:${effectiveScope}`,
            }),
          ),
        );
    }

    const [allServers, userSummary, gcfg] = await Promise.all([
      bridge.listUserServersWithVoiceChannels(link.resenha_user_id),
      bridge.getUserSummary(link.resenha_user_id),
      guildId ? bridge.getGuildConfig(guildId) : Promise.resolve(undefined),
    ]);
    const servers = allServers.filter(s => s.channels.length > 0);
    const [gBundle, pBundle] = await Promise.all([
      gcfg ? bridge.getChannelLiveState(gcfg.server_id, gcfg.channel_id) : Promise.resolve(null),
      link.default_server_id && link.default_channel_id
        ? bridge.getChannelLiveState(link.default_server_id, link.default_channel_id)
        : Promise.resolve(null),
    ]);
    const gLive = gBundle?.state || null;
    const pLive = pBundle?.state || null;

    const scopeLabel = effectiveScope === 'guild' ? 'Este servidor do Discord' : 'Apenas meu padrão pessoal';
    const accountLabel = userSummary ? `**${escMd(userSummary.displayName)}** (\`@${userSummary.username}\`)` : 'Vinculada';

    const container = new ContainerBuilder()
      .setAccentColor(BRAND_CYAN)
      .addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              `## ${ic('rc_settings')}Configurar ResenhaX\n` +
              `Conta vinculada: ${accountLabel}`,
            ),
          )
          .setButtonAccessory(
            makeBtn({
              label: 'Desvincular',
              style: ButtonStyle.Danger,
              customId: 'rcx:cfg:unlink',
            }),
          ),
      )
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `**Editando** — ${scopeLabel}\n` +
          `**Padrão deste Discord** — ${gLive ? `**${escMd(gLive.server.name)}** · \`${escMd(gLive.channel.name)}\`` : '*Não configurado*'}\n` +
          `**Seu padrão pessoal** — ${pLive ? `**${escMd(pLive.server.name)}** · \`${escMd(pLive.channel.name)}\`` : '*Usa o padrão do Discord*'}\n` +
          '-# Para configurar avisos automáticos do Cartinha (00h · 08h · 14h · 20h), use /cartinha-aviso',
        ),
      );

    if (servers.length) {
      container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
      container.addActionRowComponents(
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(`rcx:cfg:server:${effectiveScope}`)
            .setPlaceholder('Escolha o servidor principal do ResenhaCast…')
            .addOptions(
              servers.slice(0, 25).map(s => ({
                label: s.name.slice(0, 100),
                description: `${s.channels.length} ${s.channels.length === 1 ? 'canal de voz' : 'canais de voz'}`,
                value: s.id,
              })),
            ),
        ),
      );
    } else {
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent('-# Nenhum servidor do ResenhaCast com canal de voz encontrado nesta conta.'),
      );
    }

    if (guildId) {
      const nextScope = effectiveScope === 'guild' ? 'personal' : 'guild';
      container.addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          makeBtn({
            label: nextScope === 'personal' ? 'Alternar para padrão pessoal' : 'Alternar para este Discord',
            icon: 'rc_settings',
            style: ButtonStyle.Secondary,
            customId: `rcx:cfg:continue:${nextScope}`,
          }),
        ),
      );
    }

    return container;
  }

  // ---- NATIVE COMPONENTS V2: /cartinha ----
  async function buildCartinhaV2Payload(nickname: string, pageIndex: number, forceFresh: boolean) {
    const { profile } = await bridge.cartinha.lookupPublic(nickname, forceFresh);
    const totalPages = profile.keychainPages.length;
    const safePage = totalPages ? ((pageIndex % totalPages) + totalPages) % totalPages : 0;
    const png = await renderCartinhaWidget(
      profile,
      hash => bridge.cartinha.getAssetBuffer(profile.nickname, profile.playerKey, hash),
      safePage,
    );
    const fileName = `cartinha-${profile.nickname}-${safePage}-${Date.now()}.png`;
    const file = new AttachmentBuilder(png, { name: fileName });

    const statsParts = [
      `**${profile.stats.totalCards}** cartas`,
      `**${profile.stats.totalCharacters}** personagens`,
    ];
    if (profile.stats.friendsCount !== null) statsParts.push(`**${profile.stats.friendsCount}** amigos`);
    if (profile.completedWorks.length > 0) statsParts.push(`**${profile.completedWorks.length}** completas`);

    const listeningLine = profile.listening?.track
      ? `\n-# Ouvindo: ${escMd(profile.listening.track)}${profile.listening.artist ? ` — ${escMd(profile.listening.artist)}` : ''}`
      : '';

    const row = new ActionRowBuilder<ButtonBuilder>();
    if (totalPages > 1) {
      const prev = (safePage - 1 + totalPages) % totalPages;
      const next = (safePage + 1) % totalPages;
      row.addComponents(
        makeBtn({
          icon: 'rc_prev',
          fallbackLabel: 'Anterior',
          style: ButtonStyle.Secondary,
          customId: `rcx:ct:page:${profile.nickname}:${prev}`,
        }),
        makeBtn({
          icon: 'rc_next',
          fallbackLabel: 'Próximo',
          style: ButtonStyle.Secondary,
          customId: `rcx:ct:page:${profile.nickname}:${next}`,
        }),
      );
    }
    row.addComponents(
      makeBtn({
        label: 'Atualizar',
        icon: 'rc_refresh',
        style: ButtonStyle.Secondary,
        customId: `rcx:ct:refresh:${profile.nickname}:${safePage}`,
      }),
      makeBtn({
        label: 'ResenhaCast',
        icon: 'rc_brand',
        style: ButtonStyle.Link,
        url: openUrl('app'),
      }),
    );

    const container = new ContainerBuilder()
      .setAccentColor(hexToInt(profile.profileColor?.from, BRAND_CYAN))
      .addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              `## ${ic('rc_cards')}**${escMd(profile.displayName)}** \`@${profile.nickname}\`${profile.plus ? '  ·  `PLUS`' : ''}\n` +
              `${statsParts.join('  ·  ')}${listeningLine}`,
            ),
          )
          .setButtonAccessory(
            makeBtn({
              label: 'Abrir Cartinha',
              icon: 'rc_external',
              style: ButtonStyle.Link,
              url: profile.profileUrl,
            }),
          ),
      )
      .addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems(
          new MediaGalleryItemBuilder()
            .setURL(`attachment://${fileName}`)
            .setDescription(`Vitrine Cartinha de @${profile.nickname}`),
        ),
      )
      .addActionRowComponents(row);

    return { components: [container], files: [file], flags: MessageFlags.IsComponentsV2 as const };
  }

  // ---- Slash Command Handlers ----
  async function handleSlashCommand(interaction: ChatInputCommandInteraction) {
    const name = interaction.commandName;

    if (name === 'configurar') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const rawScope = interaction.options.getString('escopo');
      const scope: 'guild' | 'personal' = rawScope === 'personal' ? 'personal' : 'guild';
      const container = await buildConfigV2(
        {
          id: interaction.user.id,
          username: interaction.user.username,
          displayName: interaction.user.displayName || interaction.user.username,
          avatarUrl: interaction.user.displayAvatarURL({ extension: 'png', size: 128 }),
        },
        interaction.guildId,
        scope,
      );
      await interaction.editReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    if (name === 'share') {
      const target = await resolveTargetChannel(interaction.user.id, interaction.guildId);
      if (!target) {
        await interaction.reply({
          components: [
            simpleNoticeV2(
              `${ic('rc_settings')}Configure seu servidor primeiro`,
              'Antes de usar `/share`, escolha qual servidor e canal de voz do **ResenhaCast** você quer usar rodando **`/configurar`**.',
            ),
          ],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
        return;
      }

      const bundle = await bridge.getChannelLiveState(target.serverId, target.channelId);
      if (!bundle.state) {
        await interaction.reply({
          components: [
            simpleNoticeV2(
              'Canal não encontrado',
              'O canal configurado não existe mais no ResenhaCast. Rode **`/configurar`** para escolher outro.',
              BRAND_LIVE,
            ),
          ],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
        return;
      }

      await interaction.deferReply();

      const live = bundle.state;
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
      void bridge.syncShareSession(sessionId, {
        serverId: session.serverId,
        channelId: session.channelId,
        streamerUserId: session.resenhaUserId,
      });

      const payload = await buildShareV2Payload(session, bundle);
      const sent = await interaction.editReply(payload);
      session.messageId = sent.id;

      if (session.status === 'waiting') {
        const shareLaunchUrl = openUrl('share', {
          s: session.serverId,
          c: session.channelId,
          ds: session.id,
        });
        const hostCard = new ContainerBuilder()
          .setAccentColor(BRAND_CYAN)
          .addSectionComponents(
            new SectionBuilder()
              .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                  `### ${ic('rc_screen')}Iniciar sua transmissão\n` +
                  `Abra o **ResenhaCast Desktop** direto em **${escMd(live.server.name)} · \`${escMd(live.channel.name)}\`** já compartilhando tela.`,
                ),
              )
              .setButtonAccessory(
                makeBtn({
                  label: 'Compartilhar agora',
                  icon: 'rc_screen',
                  style: ButtonStyle.Link,
                  url: shareLaunchUrl,
                }),
              ),
          );
        await interaction.followUp({
          components: [hostCard],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
      }
      return;
    }

    if (name === 'call') {
      const target = await resolveTargetChannel(interaction.user.id, interaction.guildId);
      if (!target) {
        await interaction.reply({
          components: [
            simpleNoticeV2(
              `${ic('rc_settings')}Configure seu servidor primeiro`,
              'Antes de usar `/call`, escolha qual servidor e canal de voz do **ResenhaCast** você quer usar rodando **`/configurar`**.',
            ),
          ],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
        return;
      }

      const bundle = await bridge.getChannelLiveState(target.serverId, target.channelId);
      if (!bundle.state) {
        await interaction.reply({
          components: [
            simpleNoticeV2(
              'Canal não encontrado',
              'O canal configurado não existe mais no ResenhaCast. Rode **`/configurar`** novamente.',
              BRAND_LIVE,
            ),
          ],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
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

      const payload = await buildCallV2Payload(widget, bundle);
      const sent = await interaction.editReply(payload);
      widget.messageId = sent.id;
      return;
    }

    if (name === 'cartinha') {
      let rawNick = (interaction.options.getString('apelido') || '').trim().replace(/^@/, '');
      if (!rawNick) {
        const link = await bridge.getUserLink(interaction.user.id);
        const linkedNick = link ? await bridge.cartinha.getLinkedNickname(link.resenha_user_id) : null;
        if (!linkedNick) {
          await interaction.reply({
            components: [
              simpleNoticeV2(
                `${ic('rc_cards')}Informe um perfil do Cartinha`,
                'Use `/cartinha apelido:@alguem` ou vincule sua conta do ResenhaCast + Cartinha usando `/configurar`.',
              ),
            ],
            flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
          });
          return;
        }
        rawNick = linkedNick;
      }

      await interaction.deferReply();
      try {
        const payload = await buildCartinhaV2Payload(rawNick, 0, false);
        await interaction.editReply(payload);
      } catch (err: any) {
        await interaction.editReply({
          components: [
            simpleNoticeV2(
              `${ic('rc_cards')}Cartinha`,
              err?.message || 'Não foi possível carregar este perfil do Cartinha agora.',
              BRAND_LIVE,
            ),
          ],
          flags: MessageFlags.IsComponentsV2,
        });
      }
      return;
    }

    if (name === 'cartinha-aviso') {
      if (!interaction.guild) {
        await interaction.reply({
          components: [simpleNoticeV2('Apenas em servidor', 'Use `/cartinha-aviso` dentro do servidor do Discord onde deseja receber os avisos.')],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
        return;
      }
      const perms = interaction.memberPermissions;
      const canManage = Boolean(
        perms?.has(PermissionsBitField.Flags.ManageGuild) ||
        perms?.has(PermissionsBitField.Flags.ManageChannels) ||
        perms?.has(PermissionsBitField.Flags.Administrator) ||
        interaction.guild.ownerId === interaction.user.id,
      );
      if (!canManage) {
        await interaction.reply({
          components: [simpleNoticeV2('Permissão necessária', 'Apenas administradores ou quem gerencia canais pode configurar os avisos do Cartinha.', BRAND_LIVE)],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
        return;
      }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await interaction.guild.roles.fetch().catch(() => {});
      const container = await buildCartinhaAlertConfigV2(interaction.guild, interaction.channelId);
      await interaction.editReply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    if (name === 'janela') {
      await interaction.deferReply();
      const built = await buildJanelaV2Payload();
      const sent = await interaction.editReply(built.payload);
      startJanelaLiveTicker(interaction.channelId, sent.id, built.fileName, built.character);
      return;
    }

    if (name === 'resenha') {
      await interaction.deferReply();
      if (!promoBufferCache) {
        promoBufferCache = await renderResenhaPromoWidget();
      }
      const file = new AttachmentBuilder(promoBufferCache, { name: 'resenhacast.png' });
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        makeBtn({
          label: 'Abrir no App',
          icon: 'rc_brand',
          style: ButtonStyle.Link,
          url: openUrl('app'),
        }),
        makeBtn({
          label: 'Acessar site',
          icon: 'rc_external',
          style: ButtonStyle.Link,
          url: appOrigin(),
        }),
        makeBtn({
          label: 'Baixar Windows',
          icon: 'rc_download',
          style: ButtonStyle.Link,
          url: `${appOrigin()}/api/desktop/download`,
        }),
      );
      const container = new ContainerBuilder()
        .setAccentColor(BRAND_CYAN)
        .addMediaGalleryComponents(
          new MediaGalleryBuilder().addItems(
            new MediaGalleryItemBuilder()
              .setURL('attachment://resenhacast.png')
              .setDescription('ResenhaCast — Compartilha e resenha.'),
          ),
        )
        .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            '### Venha fazer parte do ResenhaCast\n' +
            'Comunidades privadas feitas para o seu squad — voz de baixa latência com RNNoise gratuito, lives em 1080p60 sem pesar no jogo, Cineminha e Radinho sincronizados e integração nativa com o Cartinha.\n' +
            '-# Disponível para Windows, Web e iOS · app.resenhacast.online',
          ),
        )
        .addActionRowComponents(row);

      await interaction.editReply({
        components: [container],
        files: [file],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }
  }

  // ---- Interactive Button Handlers ----
  async function handleButton(interaction: ButtonInteraction) {
    const id = interaction.customId;

    if (id.startsWith('rcx:cfg:continue:')) {
      await interaction.deferUpdate();
      const scope = id.endsWith(':personal') ? 'personal' : 'guild';
      const container = await buildConfigV2(
        {
          id: interaction.user.id,
          username: interaction.user.username,
          displayName: interaction.user.displayName || interaction.user.username,
          avatarUrl: interaction.user.displayAvatarURL({ extension: 'png', size: 128 }),
        },
        interaction.guildId,
        scope,
      );
      await interaction.editReply({ components: [container], flags: MessageFlags.IsComponentsV2 });
      return;
    }

    if (id === 'rcx:cfg:unlink') {
      await interaction.deferUpdate();
      await bridge.deleteUserLink(interaction.user.id);
      await interaction.editReply({
        components: [
          simpleNoticeV2(
            'Conta desvinculada',
            'Sua conta do ResenhaCast foi desvinculada deste Discord. Rode `/configurar` quando quiser vincular novamente.',
            BRAND_OK,
          ),
        ],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    if (id.startsWith('rcx:share:go:')) {
      const sessionId = id.slice('rcx:share:go:'.length);
      const session = shareSessions.get(sessionId);
      if (!session) {
        await interaction.reply({
          components: [simpleNoticeV2('Sessão expirada', 'Use `/share` novamente para iniciar uma nova transmissão.')],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
        return;
      }
      if (interaction.user.id !== session.hostDiscordId) {
        await interaction.reply({
          components: [
            simpleNoticeV2(
              'Apenas o autor pode iniciar',
              `Somente **${escMd(session.hostName)}** pode iniciar esta transmissão. Clique em **Assistir** para acompanhar no ResenhaCast.`,
            ),
          ],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
        return;
      }
      const url = openUrl('share', { s: session.serverId, c: session.channelId, ds: session.id });
      const card = new ContainerBuilder()
        .setAccentColor(BRAND_CYAN)
        .addSectionComponents(
          new SectionBuilder()
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(
                `### ${ic('rc_screen')}Abrir no ResenhaCast Desktop\nClique ao lado para entrar na call já compartilhando sua tela.`,
              ),
            )
            .setButtonAccessory(
              makeBtn({
                label: 'Compartilhar agora',
                icon: 'rc_screen',
                style: ButtonStyle.Link,
                url,
              }),
            ),
        );
      await interaction.reply({
        components: [card],
        flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      });
      return;
    }

    if (id.startsWith('rcx:share:refresh:')) {
      const sessionId = id.slice('rcx:share:refresh:'.length);
      const session = shareSessions.get(sessionId);
      if (!session) {
        await interaction.reply({
          components: [simpleNoticeV2('Transmissão encerrada', 'Esta live já foi finalizada.')],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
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
        await interaction.reply({
          components: [simpleNoticeV2('Convite expirado', 'Use `/call` novamente para gerar um novo card ao vivo.')],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
        return;
      }
      await interaction.deferUpdate();
      await pushCallEdit(widget);
      return;
    }

    if (id === 'rcx:cta:toggle' && interaction.guild) {
      await interaction.deferUpdate();
      await interaction.guild.roles.fetch().catch(() => {});
      const existing = await bridge.getCartinhaAlert(interaction.guild.id);
      const nextEnabled = existing ? (existing.enabled ? 0 : 1) : 1;
      const chId = existing?.channel_id || interaction.channelId;
      const roleId = existing?.role_id || findAutoCartinhaRoleId(interaction.guild);
      await bridge.upsertCartinhaAlert({
        guildId: interaction.guild.id,
        channelId: chId,
        roleId,
        enabled: nextEnabled,
        configuredByDiscordId: interaction.user.id,
      });
      const container = await buildCartinhaAlertConfigV2(interaction.guild, interaction.channelId);
      await interaction.editReply({ components: [container], flags: MessageFlags.IsComponentsV2 });
      return;
    }

    if (id === 'rcx:cta:test' && interaction.guild) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await interaction.guild.roles.fetch().catch(() => {});
      const existing = await bridge.getCartinhaAlert(interaction.guild.id);
      const chId = existing?.channel_id || interaction.channelId;
      const roleId = existing?.role_id || findAutoCartinhaRoleId(interaction.guild);
      const ch = await client.channels.fetch(chId).catch(() => null);
      if (!ch || !ch.isTextBased() || !('send' in ch)) {
        await interaction.editReply({
          components: [simpleNoticeV2('Canal inacessível', 'Não tenho permissão para enviar mensagens nesse canal.', BRAND_LIVE)],
          flags: MessageFlags.IsComponentsV2,
        });
        return;
      }
      const br = getBrasiliaParts();
      const nearestPast = [...CARTINHA_RESET_HOURS].reverse().find(h => h <= br.hour) ?? 0;
      const payload = await buildCartinhaResetV2Payload({
        roleId,
        windowHour: nearestPast,
        isTest: true,
      });
      await ch.send(payload);
      await interaction.editReply({
        components: [simpleNoticeV2('Aviso de teste enviado', `Enviei a prévia em <#${chId}>${roleId ? ` marcando <@&${roleId}>` : ''}.`, BRAND_OK)],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    if (id === 'rcx:jan:reroll' || id.startsWith('rcx:jan:refresh:')) {
      const preferCharId = id.startsWith('rcx:jan:refresh:') ? id.slice('rcx:jan:refresh:'.length) : '';
      // If clicked from a reset alert ("Ver próxima janela"), reply with a new /janela card;
      // if clicked on an existing /janela card, update it in place!
      const isExistingJanela = interaction.message.attachments.some(a => a.name.startsWith('cartinha-janela-'));
      if (isExistingJanela) {
        await interaction.deferUpdate();
        const built = await buildJanelaV2Payload(preferCharId || undefined);
        await interaction.editReply(built.payload);
        startJanelaLiveTicker(interaction.channelId, interaction.message.id, built.fileName, built.character);
      } else {
        await interaction.deferReply();
        const built = await buildJanelaV2Payload();
        const sent = await interaction.editReply(built.payload);
        startJanelaLiveTicker(interaction.channelId, sent.id, built.fileName, built.character);
      }
      return;
    }

    if (id.startsWith('rcx:ct:page:') || id.startsWith('rcx:ct:refresh:')) {
      const isRefresh = id.startsWith('rcx:ct:refresh:');
      const parts = id.split(':');
      const nickname = parts[3] || '';
      const pageIdx = Math.max(0, Number(parts[4] || 0) || 0);
      if (!nickname) return;
      await interaction.deferUpdate();
      try {
        const payload = await buildCartinhaV2Payload(nickname, pageIdx, isRefresh);
        await interaction.editReply(payload);
      } catch (err: any) {
        await interaction.followUp({
          components: [
            simpleNoticeV2('Cartinha', err?.message || 'Não foi possível atualizar este perfil agora.', BRAND_LIVE),
          ],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
      }
      return;
    }
  }

  // ---- Interactive Select Menu Handlers ----
  async function handleSelectMenu(interaction: StringSelectMenuInteraction) {
    const id = interaction.customId;
    const link = await bridge.getUserLink(interaction.user.id);
    if (!link) {
      await interaction.reply({
        components: [simpleNoticeV2('Conta não vinculada', 'Rode `/configurar` para vincular sua conta primeiro.')],
        flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      });
      return;
    }

    if (id.startsWith('rcx:cfg:server:')) {
      await interaction.deferUpdate();
      const scope = id.endsWith(':personal') ? 'personal' : 'guild';
      const serverId = interaction.values[0];
      const servers = await bridge.listUserServersWithVoiceChannels(link.resenha_user_id);
      const srv = servers.find(s => s.id === serverId);
      if (!srv || !srv.channels.length) {
        await interaction.followUp({
          components: [simpleNoticeV2('Servidor indisponível', 'Nenhum canal de voz encontrado nesse servidor.', BRAND_LIVE)],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
        return;
      }

      const container = new ContainerBuilder()
        .setAccentColor(BRAND_CYAN)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `## ${ic('rc_voice')}Canal de voz em ${escMd(srv.name)}\n` +
            'Escolha o canal aberto automaticamente quando alguém usar `/share` ou `/call`.',
          ),
        )
        .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
        .addActionRowComponents(
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId(`rcx:cfg:channel:${scope}:${srv.id}`)
              .setPlaceholder('Escolha o canal de voz principal…')
              .addOptions(
                srv.channels.slice(0, 25).map(c => ({
                  label: c.name.slice(0, 100),
                  description: `Canal de voz em ${srv.name}`.slice(0, 100),
                  value: c.id,
                })),
              ),
          ),
        );
      await interaction.editReply({ components: [container], flags: MessageFlags.IsComponentsV2 });
      return;
    }

    if (id.startsWith('rcx:cfg:channel:')) {
      await interaction.deferUpdate();
      const parts = id.split(':');
      const scope = parts[3] === 'personal' ? 'personal' : 'guild';
      const serverId = parts[4];
      const channelId = interaction.values[0];

      if (!(await bridge.isMember(link.resenha_user_id, serverId))) {
        await interaction.followUp({
          components: [simpleNoticeV2('Sem acesso', 'Você não participa mais desse servidor do ResenhaCast.', BRAND_LIVE)],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
        return;
      }
      const bundle = await bridge.getChannelLiveState(serverId, channelId);
      if (!bundle.state) {
        await interaction.followUp({
          components: [simpleNoticeV2('Canal inválido', 'Esse canal de voz não existe mais.', BRAND_LIVE)],
          flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        });
        return;
      }
      const live = bundle.state;

      if (scope === 'guild' && interaction.guildId) {
        await bridge.upsertGuildConfig({
          guildId: interaction.guildId,
          serverId,
          channelId,
          configuredBy: link.resenha_user_id,
          configuredByDiscordId: interaction.user.id,
        });
        if (!link.default_server_id) {
          await bridge.setUserDefaultChannel(interaction.user.id, serverId, channelId);
        }
      } else {
        await bridge.setUserDefaultChannel(interaction.user.id, serverId, channelId);
      }

      const container = new ContainerBuilder()
        .setAccentColor(BRAND_OK)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `## ResenhaX configurado\n` +
            `**Servidor** — ${escMd(live.server.name)}\n` +
            `**Canal de voz** — \`${escMd(live.channel.name)}\`\n` +
            `**Escopo** — ${scope === 'guild' && interaction.guildId ? 'Este servidor do Discord' : 'Seu padrão pessoal'}\n\n` +
            '-# Pronto para usar /share, /call, /cartinha, /cartinha-aviso e /resenha.',
          ),
        );
      await interaction.editReply({ components: [container], flags: MessageFlags.IsComponentsV2 });
      return;
    }
  }

  async function handleChannelSelect(interaction: ChannelSelectMenuInteraction) {
    if (interaction.customId !== 'rcx:cta:channel' || !interaction.guild) return;
    await interaction.deferUpdate();
    await interaction.guild.roles.fetch().catch(() => {});
    const channelId = interaction.values[0];
    const existing = await bridge.getCartinhaAlert(interaction.guild.id);
    const roleId = existing?.role_id || findAutoCartinhaRoleId(interaction.guild);
    await bridge.upsertCartinhaAlert({
      guildId: interaction.guild.id,
      channelId,
      roleId,
      enabled: 1,
      configuredByDiscordId: interaction.user.id,
    });
    const container = await buildCartinhaAlertConfigV2(interaction.guild, channelId);
    await interaction.editReply({ components: [container], flags: MessageFlags.IsComponentsV2 });
  }

  async function handleRoleSelect(interaction: RoleSelectMenuInteraction) {
    if (interaction.customId !== 'rcx:cta:role' || !interaction.guild) return;
    await interaction.deferUpdate();
    const roleId = interaction.values[0];
    const existing = await bridge.getCartinhaAlert(interaction.guild.id);
    const channelId = existing?.channel_id || interaction.channelId;
    await bridge.upsertCartinhaAlert({
      guildId: interaction.guild.id,
      channelId,
      roleId,
      enabled: 1,
      configuredByDiscordId: interaction.user.id,
    });
    const container = await buildCartinhaAlertConfigV2(interaction.guild, channelId);
    await interaction.editReply({ components: [container], flags: MessageFlags.IsComponentsV2 });
  }

  client.on(Events.InteractionCreate, async (interaction: Interaction) => {
    try {
      if (interaction.isChatInputCommand()) await handleSlashCommand(interaction);
      else if (interaction.isButton()) await handleButton(interaction);
      else if (interaction.isStringSelectMenu()) await handleSelectMenu(interaction);
      else if (interaction.isChannelSelectMenu()) await handleChannelSelect(interaction);
      else if (interaction.isRoleSelectMenu()) await handleRoleSelect(interaction);
    } catch (err: any) {
      console.error('[ResenhaX] Erro em interação:', err?.message || err);
      try {
        if (interaction.isRepliable()) {
          const errCard = simpleNoticeV2('Erro inesperado', 'Não foi possível processar esse comando agora.', BRAND_LIVE);
          if (interaction.deferred || interaction.replied) {
            await interaction.followUp({ components: [errCard], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
          } else {
            await interaction.reply({ components: [errCard], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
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

    icons = await syncApplicationIcons(readyClient);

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
      clearInterval(cartinhaAlertTimer);
      unsubscribeBridge();
      for (const s of shareSessions.values()) if (s.timer) clearTimeout(s.timer);
      for (const w of callWidgets.values()) if (w.timer) clearTimeout(w.timer);
      for (const t of liveJanelaTimers.values()) clearInterval(t);
      shareSessions.clear();
      callWidgets.clear();
      liveJanelaTimers.clear();
      await client.destroy();
    },
  };
}
