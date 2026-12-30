import type { ChatTimeline } from './chatTimeline';
import { NearbyMedia } from './NearbyMedia';
import { Suspense, lazy, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ServerTagBadge } from './components';
import { AvatarWithCosmetics, StyledDisplayName } from './cosmetics';
import { SoundSticker, stickerText } from './SoundSticker';
import { RezenhexLogo } from './Rezenhex';
import type { Channel, ExpressionsState, GifItem, Member, Message, ServerRole, ServerSticker, UserCosmetics } from './community';
import { Attachment } from './ChatExtras';
import { IcEye, IcMore, IcPin, IcReaction, IcReply, IcSearch, IcSend } from './icons';
import { ChatGifCard, isGifMediaUrl, LinkEmbeds } from './LinkEmbeds';
import { CartinhaBrandIcon } from './CartinhaViews';
import {
  formatResenxSnippet,
  parseResenxPayload,
  RESENX_AVATAR,
  RESENX_BOT_ID,
  RESENX_COMMANDS,
  ResenXMessageEmbed,
  type SlashCommandDef,
} from './ResenXViews';

const noMessages: Message[] = [];
const ExpressionPicker = lazy(() => import('./ExpressionPicker').then(m => ({ default: m.ExpressionPicker })));

function parseCustomEmojiToken(token: string): { id: string; name: string } | null {
  const m = /^<:([A-Za-z0-9_]{2,32}):([0-9a-f-]{36})>$/i.exec(token);
  if (m) return { name: m[1], id: m[2] };
  const r = /^ce:([0-9a-f-]{36}):([A-Za-z0-9_]{2,32})$/i.exec(token);
  if (r) return { id: r[1], name: r[2] };
  return null;
}

const TIME_FMT = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const DATE_FMT = new Intl.DateTimeFormat('pt-BR');
const time = (ts: number) => TIME_FMT.format(ts);
const dayStr = (ts: number) => DATE_FMT.format(ts);

const STICKER_RE = /^\[sticker(?:-sound)?:([0-9a-f-]{36}):([^\]]{1,64})\]$/i;
const CUSTOM_EMOJI_RE = /<:([A-Za-z0-9_]{2,32}):([0-9a-f-]{36})>/g;
const ROLE_MENTION_RE = /^<@&([0-9a-f-]{36})>$/i;

interface MentionContext {
  members?: Member[];
  roles?: ServerRole[];
  myUsername?: string;
  myRoleIds?: string[];
  isDm?: boolean;
  onInspectAuthor?: (userId: string, rect?: { x: number; y: number }) => void;
}

function stripCodeForMentions(text: string): string {
  return (text || '').replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]+`/g, ' ');
}

function isMessageMentioningMe(
  content: string,
  myUsername?: string,
  myRoleIds?: string[],
  roles?: ServerRole[],
  isDm?: boolean,
): boolean {
  if (!content || !content.includes('@')) return false;
  const clean = stripCodeForMentions(content);
  if (!isDm && /(?:^|[\s([{\-.,!?;:])@(?:everyone|here)(?=$|[\s)\]}\-.,!?;:])/i.test(clean)) {
    return true;
  }
  if (myUsername) {
    const escaped = myUsername.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|[\\s([{\\-.,!?;:])@${escaped}(?=$|[\\s)\\]}\\-.,!?;:])`, 'i').test(clean)) {
      return true;
    }
  }
  if (!isDm && myRoleIds && myRoleIds.length > 0) {
    const mySet = new Set(myRoleIds.map(id => id.toLowerCase()));
    for (const m of clean.matchAll(/<@&([0-9a-f-]{36})>/gi)) {
      if (mySet.has(m[1].toLowerCase())) return true;
    }
    if (roles && roles.length > 0) {
      const myRoleNames = new Set(
        roles.filter(r => mySet.has(r.id.toLowerCase())).map(r => r.name.trim().toLowerCase()),
      );
      for (const m of clean.matchAll(/(?:^|[\s([{\-.,!?;:])@([A-Za-z0-9_]{2,32})(?=$|[\s)\]}\-.,!?;:])/g)) {
        if (myRoleNames.has(m[1].toLowerCase())) return true;
      }
    }
  }
  return false;
}

function formatSnippetText(content: string, roles?: ServerRole[]): string {
  if (!content) return 'Anexo';
  if (content.startsWith('{"resenx":')) {
    return formatResenxSnippet(RESENX_BOT_ID, content) || 'Comando ResenX';
  }
  if (STICKER_RE.test(content.trim())) return 'Figurinha';
  const roleMap = new Map((roles || []).map(r => [r.id.toLowerCase(), r.name]));
  return content
    .replace(/<@&([0-9a-f-]{36})>/gi, (_m, id) => `@${roleMap.get(String(id).toLowerCase()) || 'cargo'}`)
    .replace(CUSTOM_EMOJI_RE, (_m, name) => `:${name}:`);
}

function isEmojiOnlyMessage(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const withoutCustom = trimmed.replace(CUSTOM_EMOJI_RE, '').replace(/\s+/g, '');
  if (withoutCustom.length === 0) {
    const count = (trimmed.match(CUSTOM_EMOJI_RE) || []).length;
    return count >= 1 && count <= 10;
  }
  return false;
}

/** Click-to-reveal spoiler span matching ||spoiler|| markdown. */
function SpoilerText({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      role="button"
      tabIndex={revealed ? -1 : 0}
      aria-label={revealed ? undefined : 'Revelar spoiler'}
      className={`rc-spoiler-text ${revealed ? 'revealed' : ''}`}
      onClick={(e) => {
        if (!revealed) { e.stopPropagation(); setRevealed(true); }
      }}
      onKeyDown={(e) => {
        if (!revealed && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setRevealed(true); }
      }}
    >
      <span>{children}</span>
    </span>
  );
}

/** Safe React markdown formatter: **bold**, *italic*, __underline__, ~~strike~~, ||spoiler||, `code`, ```block```, > quote, emojis, mentions, and links. */
const FormatText = memo(function FormatText({ text, mentionCtx }: { text: string; mentionCtx?: MentionContext }) {
  const jumbo = isEmojiOnlyMessage(text);
  const parts = text.split(/(```[\s\S]*?```)/g);
  return (
    <span className={jumbo ? 'rc-jumbo-emojis' : undefined}>
      {parts.map((part, i) => {
        if (part.startsWith('```') && part.endsWith('```') && part.length >= 6) {
          const code = part.slice(3, -3).replace(/^\n/, '');
          return <pre key={i} className="rc-code-block"><code>{code}</code></pre>;
        }
        return <span key={i}>{formatLinesWithQuotes(part, jumbo, mentionCtx)}</span>;
      })}
    </span>
  );
});

function formatLinesWithQuotes(input: string, jumbo: boolean, mentionCtx?: MentionContext): ReactNode[] {
  const lines = input.split('\n');
  const out: ReactNode[] = [];
  let quoteLines: string[] = [];
  let normalLines: string[] = [];
  let key = 0;
  const flushNormal = () => {
    if (!normalLines.length) return;
    out.push(<span key={key++}>{formatInline(normalLines.join('\n'), jumbo, mentionCtx)}</span>);
    normalLines = [];
  };
  const flushQuote = () => {
    if (!quoteLines.length) return;
    out.push(<blockquote key={key++} className="rc-quote">{formatInline(quoteLines.join('\n'), jumbo, mentionCtx)}</blockquote>);
    quoteLines = [];
  };
  for (const line of lines) {
    if (/^>\s?/.test(line)) {
      flushNormal();
      quoteLines.push(line.replace(/^>\s?/, ''));
    } else {
      flushQuote();
      normalLines.push(line);
    }
  }
  flushQuote();
  flushNormal();
  return out;
}

function formatInline(input: string, jumbo = false, mentionCtx?: MentionContext): ReactNode[] {
  const regex = /(`[^`\n]+`|\|\|[^|\n]+\|\||\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|~~[^~\n]+~~|<:[A-Za-z0-9_]{2,32}:[0-9a-f-]{36}>|<@&[0-9a-f-]{36}>|https?:\/\/[^\s<>"']+|(?:^|[\s([{\-.,!?;:])@(?:everyone|here|[A-Za-z0-9_]{2,32})(?=$|[\s)\]}\-.,!?;:]))/gi;
  const nodes: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  const members = mentionCtx?.members || [];
  const roles = mentionCtx?.roles || [];
  const myUsernameLower = mentionCtx?.myUsername?.toLowerCase();
  const myRoleSet = new Set((mentionCtx?.myRoleIds || []).map(id => id.toLowerCase()));

  while ((match = regex.exec(input)) !== null) {
    if (match.index > last) nodes.push(input.slice(last, match.index));
    const token = match[0];
    if (token.startsWith('`')) {
      nodes.push(<code key={key++} className="rc-inline-code">{token.slice(1, -1)}</code>);
    } else if (token.startsWith('||') && token.endsWith('||')) {
      nodes.push(<SpoilerText key={key++}>{formatInline(token.slice(2, -2), false, mentionCtx)}</SpoilerText>);
    } else if (token.startsWith('**')) {
      nodes.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('__') && token.endsWith('__')) {
      nodes.push(<u key={key++}>{token.slice(2, -2)}</u>);
    } else if (token.startsWith('*')) {
      nodes.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('~~')) {
      nodes.push(<del key={key++}>{token.slice(2, -2)}</del>);
    } else if (token.startsWith('<:')) {
      const parsed = parseCustomEmojiToken(token);
      if (parsed) {
        nodes.push(
          <img
            key={key++}
            className={`rc-custom-emoji ${jumbo ? 'jumbo' : ''}`}
            src={`/api/emojis/${parsed.id}`}
            alt={`:${parsed.name}:`}
            title={`:${parsed.name}:`}
            loading="lazy"
            decoding="async"
          />
        );
      } else {
        nodes.push(token);
      }
    } else if (ROLE_MENTION_RE.test(token)) {
      const roleId = token.slice(3, -1).toLowerCase();
      const role = roles.find(r => r.id.toLowerCase() === roleId);
      const isMe = myRoleSet.has(roleId);
      const color = role?.color || '#5865f2';
      nodes.push(
        <span
          key={key++}
          className={`rc-mention-pill is-role ${isMe ? 'is-me' : ''}`}
          style={{ '--mention-color': color } as CSSProperties}
          title={role ? `Cargo @${role.name}` : 'Cargo removido'}
        >
          @{role?.name || 'cargo'}
        </span>
      );
    } else if (/^https?:\/\//i.test(token)) {
      nodes.push(
        <a key={key++} className="rc-chat-link" href={token} target="_blank" rel="noopener noreferrer">
          {token}
        </a>
      );
    } else {
      const atIdx = token.indexOf('@');
      if (atIdx > 0) nodes.push(token.slice(0, atIdx));
      const mentionText = token.slice(atIdx);
      const handle = mentionText.slice(1);
      const handleLower = handle.toLowerCase();
      if (!mentionCtx?.isDm && (handleLower === 'everyone' || handleLower === 'here')) {
        nodes.push(
          <span
            key={key++}
            className="rc-mention-pill is-everyone"
            title={handleLower === 'everyone' ? 'Notifica todos os membros deste servidor' : 'Notifica membros online agora'}
          >
            @{handleLower}
          </span>
        );
      } else {
        const matchedMember = members.find(m => m.username.toLowerCase() === handleLower);
        if (matchedMember) {
          const isMe = !!myUsernameLower && matchedMember.username.toLowerCase() === myUsernameLower;
          nodes.push(
            <button
              key={key++}
              type="button"
              className={`rc-mention-pill is-user ${isMe ? 'is-me' : ''}`}
              title={`@${matchedMember.username}`}
              onClick={e => {
                e.stopPropagation();
                mentionCtx?.onInspectAuthor?.(matchedMember.id, { x: e.clientX, y: e.clientY });
              }}
            >
              @{matchedMember.display_name}
            </button>
          );
        } else {
          const matchedRole = !mentionCtx?.isDm ? roles.find(r => r.name.trim().toLowerCase() === handleLower) : undefined;
          if (matchedRole) {
            const isMe = myRoleSet.has(matchedRole.id.toLowerCase());
            nodes.push(
              <span
                key={key++}
                className={`rc-mention-pill is-role ${isMe ? 'is-me' : ''}`}
                style={{ '--mention-color': matchedRole.color || '#5865f2' } as CSSProperties}
                title={`Cargo @${matchedRole.name}`}
              >
                @{matchedRole.name}
              </span>
            );
          } else {
            nodes.push(mentionText);
          }
        }
      }
    }
    last = match.index + token.length;
  }
  if (last < input.length) nodes.push(input.slice(last));
  return nodes;
}

const ReactionVisual = memo(function ReactionVisual({ token }: { token: string }) {
  const custom = parseCustomEmojiToken(token);
  if (custom) {
    return (
      <img
        className="rc-rx-custom-emoji"
        src={`/api/emojis/${custom.id}`}
        alt={`:${custom.name}:`}
        title={`:${custom.name}:`}
        loading="lazy"
        decoding="async"
      />
    );
  }
  return <span>{token}</span>;
});

const QUICK_REACTS = ['👍', '😂', '🔥', '❤️', '💀'];

type MentionCandidate =
  | { kind: 'member'; key: string; member: Member; insert: string }
  | { kind: 'role'; key: string; role: ServerRole; insert: string }
  | { kind: 'special'; key: 'everyone' | 'here'; label: string; desc: string; insert: string };

type SlashTrigger =
  | { kind: 'cmd'; query: string }
  | { kind: 'user'; cmd: 'perfil' | 'cartinha'; query: string };

type SlashCandidate =
  | { kind: 'cmd'; key: string; def: SlashCommandDef }
  | { kind: 'user'; key: string; cmd: 'perfil' | 'cartinha'; member: Member };

function findSlashTrigger(text: string, caret: number): SlashTrigger | null {
  if (!text.startsWith('/') || text.includes('\n')) return null;
  if (caret < 1) return null;
  const cmdOnly = /^\/([A-Za-z0-9_-]{0,24})$/.exec(text);
  if (cmdOnly) {
    return { kind: 'cmd', query: cmdOnly[1].toLowerCase() };
  }
  const argMatch = /^\/(perfil|cartinha)\s+@?([^\s]{0,32})$/i.exec(text);
  if (argMatch && caret >= text.indexOf(' ') + 1) {
    return {
      kind: 'user',
      cmd: argMatch[1].toLowerCase() as 'perfil' | 'cartinha',
      query: argMatch[2].toLowerCase(),
    };
  }
  return null;
}

function findMentionTrigger(text: string, caret: number): { start: number; end: number; query: string } | null {
  if (text.startsWith('/') && !text.includes('\n') && /^\/(perfil|cartinha)(?:\s|$)/i.test(text)) return null;
  const before = text.slice(0, caret);
  const match = /(?:^|\s)@([^\s@]{0,32})$/.exec(before);
  if (!match) return null;
  const query = match[1];
  const start = caret - query.length - 1;
  return { start, end: caret, query };
}

type RowDispatch = {
  onSelectMsg: (id: number) => void;
  onJump: (id: number) => void;
  onInspect: (userId: string, rect?: { x: number; y: number }) => void;
  onSaveEdit: (id: number, text: string) => void;
  onCancelEdit: () => void;
  onStartEdit: (m: Message) => void;
  onEditText: (text: string) => void;
  onToggleStickerInfo: (id: number) => void;
  onToggleReaction: (id: number, emoji: string) => void;
  onToggleReactPicker: (id: number) => void;
  onCloseReactPicker: () => void;
  onReply: (m: Message) => void;
  onDelete: (m: Message) => void;
  onOpenMenu: (m: Message, point: { x: number; y: number }) => void;
  onOpenServerExpressions?: (tab: 'emojis' | 'stickers') => void;
};

const EMPTY_EXPRESSIONS: ExpressionsState = { emojis: [], stickers: [], sounds: [] };

// On small screens the toolbar occupies space even before interaction.
const inlineToolbar = window.matchMedia('(max-width: 768px), (hover: none)');
const subscribeToolbar = (notify: () => void) => {
  inlineToolbar.addEventListener('change', notify);
  return () => inlineToolbar.removeEventListener('change', notify);
};
const showInlineToolbar = () => inlineToolbar.matches;

const ChatMessageRow = memo(function ChatMessageRow({
  message,
  inlineActions,
  same,
  showDate,
  msgDate,
  isSelected,
  isPinned,
  isEditing,
  editText,
  reactPickerOpen,
  stickerInfoOpen,
  userId,
  compact,
  canDelete,
  canManageExpressions,
  currentServerId,
  authorColor,
  authorCosmetics,
  roles,
  mentionCtx,
  safeExpressions,
  avatarOf,
  dispatchRef,
}: {
  message: Message;
  inlineActions: boolean;
  same: boolean;
  showDate: boolean;
  msgDate: string;
  isSelected: boolean;
  isPinned?: boolean;
  isEditing: boolean;
  editText: string;
  reactPickerOpen: boolean;
  stickerInfoOpen: boolean;
  userId: string;
  compact: boolean;
  canDelete: boolean;
  canManageExpressions?: boolean;
  currentServerId?: string;
  authorColor?: string;
  authorCosmetics?: UserCosmetics;
  roles?: ServerRole[];
  mentionCtx: MentionContext;
  safeExpressions: ExpressionsState;
  avatarOf: (value: string, name: string) => string;
  dispatchRef: React.MutableRefObject<RowDispatch>;
}) {
  const [visited, setVisited] = useState(false);
  const showActions = inlineActions || visited || isSelected || reactPickerOpen;
  const revealActions = showActions ? undefined : () => setVisited(true);
  const trimmedContent = (message.content || '').trim();
  const resenxPayload = parseResenxPayload(message.user_id, trimmedContent);
  const stickerMatch = !resenxPayload ? STICKER_RE.exec(trimmedContent) : null;
  const pureGifUrl = !resenxPayload && !stickerMatch && !message.attachment_id && isGifMediaUrl(trimmedContent) ? trimmedContent : '';
  const stickerMeta = stickerMatch ? safeExpressions.stickers.find((s) => s.id === stickerMatch[1]) : undefined;
  const soundSticker = stickerMeta ? stickerMeta.mime === 'video/mp4' : /^\[sticker-sound:/i.test(trimmedContent);
  const isMentioned = !resenxPayload && !stickerMatch && !pureGifUrl && isMessageMentioningMe(
    message.content || '',
    mentionCtx.myUsername,
    mentionCtx.myRoleIds,
    roles,
    mentionCtx.isDm,
  );
  const effectiveCanDelete = canDelete || Boolean(resenxPayload?.invokedBy?.id === userId);

  return (
    <div data-msg-id={message.id} className="rc-msg-row-wrap">
      {showDate && <div className="rc-date"><span>{msgDate}</span></div>}
      <article
        onPointerEnter={revealActions}
        onFocusCapture={revealActions}
        tabIndex={inlineActions ? undefined : 0}
        className={`rc-message ${same && !showDate ? 'grouped' : ''} ${isSelected ? 'is-selected' : ''} ${isMentioned ? 'is-mentioned' : ''} ${isPinned ? 'is-pinned' : ''}`}
        onClick={e => {
          const t = e.target as HTMLElement;
          if (t.closest('button, a, input, textarea, video, audio, img, form, .rc-expr-popover')) return;
          dispatchRef.current.onSelectMsg(message.id);
        }}
        onContextMenu={e => {
          const t = e.target as HTMLElement;
          if (t.closest('input, textarea')) return;
          e.preventDefault();
          dispatchRef.current.onOpenMenu(message, { x: e.clientX, y: e.clientY });
        }}
      >
        {message.reply_to && (
          <button type="button" className="rc-reply-quote" onClick={() => dispatchRef.current.onJump(message.reply_to!.id)}>
            <IcReply size={12} />
            <strong>@{message.reply_to.display_name}</strong>
            <span>{formatSnippetText(message.reply_to.content || '', roles)}</span>
          </button>
        )}
        <div className="rc-message-row">
          <div className="rc-message-avatar">
            {!same || showDate ? (
              <button
                type="button"
                className="rc-avatar-btn"
                onClick={e => dispatchRef.current.onInspect(message.user_id, { x: e.clientX, y: e.clientY })}
                title={`Ver perfil de ${message.display_name}`}
              >
                <AvatarWithCosmetics
                  avatar={avatarOf(message.avatar, message.display_name)}
                  name={message.display_name}
                  size={compact ? 30 : 36}
                  cosmetics={authorCosmetics || message.cosmetics}
                />
              </button>
            ) : <time>{time(message.created_at)}</time>}
          </div>
          <div className="rc-message-body">
            {(!same || showDate) && (
              <header>
                <button
                  type="button"
                  className="rc-author-name"
                  style={authorColor ? { color: authorColor } : undefined}
                  title={`@${message.username}`}
                  onClick={e => dispatchRef.current.onInspect(message.user_id, { x: e.clientX, y: e.clientY })}
                >
                  <StyledDisplayName
                    name={message.display_name}
                    cosmetics={authorCosmetics || message.cosmetics}
                    fallbackColor={authorColor}
                  />
                </button>
                {message.profile_tag && <span className="rc-msg-user-tag">{message.profile_tag}</span>}
                <ServerTagBadge tag={message.server_tag} />
                <time dateTime={new Date(message.created_at).toISOString()}>{time(message.created_at)}</time>
                {isPinned && <span className="rc-msg-pin-tag" title="Mensagem fixada"><IcPin size={10} /> Fixada</span>}
              </header>
            )}
            {isEditing ? (
              <form onSubmit={e => { e.preventDefault(); dispatchRef.current.onSaveEdit(message.id, editText); }}>
                <input
                  aria-label="Editar mensagem"
                  value={editText}
                  maxLength={4000}
                  onChange={e => dispatchRef.current.onEditText(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); dispatchRef.current.onCancelEdit(); } }}
                  autoFocus
                />
                <small>Enter para salvar · Esc para cancelar · <button type="button" onClick={() => dispatchRef.current.onCancelEdit()}>Cancelar</button></small>
              </form>
            ) : resenxPayload ? (
              <ResenXMessageEmbed
                payload={resenxPayload}
                members={mentionCtx.members}
                avatarOf={avatarOf}
                onInspect={(uid, rect) => dispatchRef.current.onInspect(uid, rect)}
              />
            ) : stickerMatch ? (
              <div className="rc-chat-sticker-wrap">
                {soundSticker ? <SoundSticker key={stickerMatch[1]} src={`/api/stickers/${stickerMatch[1]}`} name={stickerMatch[2]}
                  info={() => dispatchRef.current.onToggleStickerInfo(message.id)} /> :
                <button
                  type="button"
                  className="rc-chat-sticker-btn"
                  title={stickerMatch[2]}
                  onClick={() => dispatchRef.current.onToggleStickerInfo(message.id)}
                >
                  <img src={`/api/stickers/${stickerMatch[1]}`} alt={stickerMatch[2]} loading="lazy" decoding="async" />
                </button>}
                {stickerInfoOpen && (
                  <div className="rc-sticker-info-pop">
                    {!soundSticker && <img src={`/api/stickers/${stickerMatch[1]}`} alt={stickerMatch[2]} decoding="async" />}
                    <div>
                      <strong>{stickerMeta?.name || stickerMatch[2]}</strong>
                      <small>{stickerMeta ? `Figurinha de ${stickerMeta.server_name}` : 'Figurinha personalizada'}</small>
                    </div>
                  </div>
                )}
              </div>
            ) : pureGifUrl ? (
              <NearbyMedia estimate={200}><ChatGifCard url={pureGifUrl} /></NearbyMedia>
            ) : (
              message.content && <p><FormatText text={message.content} mentionCtx={mentionCtx} />{message.edited_at && <small className="rc-edited"> (editada)</small>}</p>
            )}
            {!isEditing && !resenxPayload && message.content && !stickerMatch && !pureGifUrl && /https?:\/\//i.test(message.content) && <LinkEmbeds text={message.content} />}
            {message.attachment_id && <Attachment message={message} />}
            {!!message.reactions?.length && (
              <div className="rc-msg-reactions">
                {message.reactions.map(rx => {
                  const mine = rx.users.includes(userId);
                  return (
                    <button
                      key={rx.emoji}
                      type="button"
                      className={`rc-rx-chip ${mine ? 'mine' : ''}`}
                      onClick={() => dispatchRef.current.onToggleReaction(message.id, rx.emoji)}
                    >
                      <ReactionVisual token={rx.emoji} />
                      <b>{rx.count}</b>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {showActions && <div className="rc-message-actions">
          {QUICK_REACTS.map(emoji => (
            <button key={emoji} type="button" className="rc-act-emoji" title={`Reagir ${emoji}`} onClick={() => dispatchRef.current.onToggleReaction(message.id, emoji)}>{emoji}</button>
          ))}
          <button type="button" title="Mais reações" onClick={() => dispatchRef.current.onToggleReactPicker(message.id)}><IcReaction size={13} /></button>
          <button type="button" title="Responder" onClick={() => dispatchRef.current.onReply(message)}><IcReply size={13} /></button>
          {message.user_id === userId && !stickerMatch && !resenxPayload && (
            <button type="button" aria-label="Editar mensagem" onClick={() => dispatchRef.current.onStartEdit(message)}>Editar</button>
          )}
          {effectiveCanDelete && (
            <button type="button" aria-label="Apagar mensagem" onClick={() => dispatchRef.current.onDelete(message)}>Apagar</button>
          )}
          <button
            type="button"
            title="Mais ações"
            aria-label="Mais ações da mensagem"
            onClick={e => {
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              dispatchRef.current.onOpenMenu(message, { x: r.right, y: r.bottom + 4 });
            }}
          >
            <IcMore size={13} />
          </button>
        </div>}

        {reactPickerOpen && (
          <div className="rc-rx-picker-anchor">
            <Suspense fallback={null}>
              <ExpressionPicker
                mode="reaction"
                initialTab="emoji"
                expressions={safeExpressions}
                currentServerId={currentServerId}
                canManageCurrentServer={canManageExpressions}
                onPickEmoji={(token) => {
                  dispatchRef.current.onToggleReaction(message.id, token);
                  dispatchRef.current.onCloseReactPicker();
                }}
                onOpenServerExpressions={dispatchRef.current.onOpenServerExpressions}
                onClose={() => dispatchRef.current.onCloseReactPicker()}
              />
            </Suspense>
          </div>
        )}
      </article>
    </div>
  );
});

// Keep the draft shared with attachments, emoji and mentions, but only notify
// mounted composers. Keystrokes must not render Workspace or the call UI.
export function createChatDraft() {
  let value = '';
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: string | ((previous: string) => string)) {
      const updated = typeof next === 'function' ? next(value) : next;
      if (updated === value) return;
      value = updated;
      listeners.forEach(notify => notify());
    },
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
  };
}

export const ChatPanel = memo(function ChatPanel({
  channel,
  userId,
  timeline,
  historyReady,
  hasMore,
  historyBusy,
  draftStore,
  sending,
  attachmentOpen,
  typingUsers,
  compact = false,
  searchOpen,
  avatarOf,
  welcomeHeader,
  composerPlaceholder,
  composerDisabledReason,
  expressions,
  currentServerId,
  canManageExpressions,
  canModerateMessages,
  memberColorMap,
  cosmeticsByUser,
  members,
  roles,
  myUsername,
  myRoleIds,
  isDm = false,
  onOlder,
  onSend,
  onSendDirect,
  onEdit,
  onRequestDelete,
  onToggleReaction,
  onChooseFile,
  onOpenEmoji,
  onOpenServerExpressions,
  onTyping,
  onInspectAuthor,
  composerRef,
  selectionRef,
  lastReadId = 0,
  onMarkRead,
  onTogglePin,
  onNotice,
  pinnedIds,
  jumpToMsgId,
  onJumpedToMsg,
}: {
  channel: Channel | { id: string; name: string; type: 'text' } | null;
  userId: string;
  timeline: ChatTimeline;
  historyReady: boolean;
  hasMore: boolean;
  historyBusy: boolean;
  draftStore: ReturnType<typeof createChatDraft>;
  sending: boolean;
  attachmentOpen: boolean;
  typingUsers: string[];
  compact?: boolean;
  searchOpen: boolean;
  avatarOf: (value: string, name: string) => string;
  welcomeHeader?: ReactNode;
  composerPlaceholder?: string;
  composerDisabledReason?: string;
  expressions?: ExpressionsState;
  currentServerId?: string;
  canManageExpressions?: boolean;
  canModerateMessages?: boolean;
  memberColorMap?: Map<string, string>;
  cosmeticsByUser?: Record<string, UserCosmetics>;
  members?: Member[];
  roles?: ServerRole[];
  myUsername?: string;
  myRoleIds?: string[];
  isDm?: boolean;
  lastReadId?: number;
  onMarkRead?: (maxId: number) => void;
  onTogglePin?: (m: Message, pinned: boolean) => void;
  onNotice?: (text: string) => void;
  pinnedIds?: Set<number>;
  jumpToMsgId?: number | null;
  onJumpedToMsg?: () => void;
  onOlder: () => void;
  onSend: (e: FormEvent, replyToId?: number | null) => void;
  onSendDirect?: (content: string, replyToId?: number | null) => Promise<void>;
  onEdit: (id: number, content: string) => Promise<void>;
  onRequestDelete: (m: Message) => void;
  onToggleReaction: (id: number, emoji: string) => void;
  onChooseFile: (files: FileList | null) => void;
  onOpenEmoji: () => void;
  onOpenServerExpressions?: (tab: 'emojis' | 'stickers') => void;
  onTyping: () => void;
  onInspectAuthor: (userId: string, rect?: { x: number; y: number }) => void;
  composerRef: React.RefObject<HTMLTextAreaElement>;
  selectionRef: React.MutableRefObject<{ start: number; end: number }>;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draft = useSyncExternalStore(draftStore.subscribe, draftStore.get);
  const onDraftChange = draftStore.set;
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [reactPickerMsg, setReactPickerMsg] = useState<number | null>(null);
  const [exprPickerTab, setExprPickerTab] = useState<null | 'gif' | 'sticker' | 'emoji'>(null);
  const [stickerInfoMsg, setStickerInfoMsg] = useState<number | null>(null);
  const [selectedMsgId, setSelectedMsgId] = useState<number | null>(null);
  const live = useSyncExternalStore(timeline.subscribe, timeline.get);
  const messages = historyReady ? live : noMessages;
  const [scrolledUp, setScrolledUp] = useState(false);
  const [mentionTrigger, setMentionTrigger] = useState<{ start: number; end: number; query: string } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionDismissedAt, setMentionDismissedAt] = useState<number | null>(null);
  const [slashTrigger, setSlashTrigger] = useState<SlashTrigger | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const initialSettledRef = useRef(false);
  const pinnedToBottomRef = useRef(true);
  const firstMsgIdRef = useRef<number | null>(null);
  const lastMsgIdRef = useRef<number | null>(null);
  const scrollSnapshotRef = useRef({ height: 0, top: 0 });

  const expandAnchor = useRef<{ node: HTMLElement; top: number } | null>(null);
  const readThrough = useRef(0);
  const effectiveLastReadId = initialSettledRef.current && pinnedToBottomRef.current
    ? messages.at(-1)?.id ?? 0 : Math.max(lastReadId, readThrough.current);
  const firstUnreadId = useMemo(() => {
    if (!effectiveLastReadId) return null;
    return messages.find(m => m.id > effectiveLastReadId && m.user_id !== userId)?.id ?? null;
  }, [messages, effectiveLastReadId, userId]);

  const unreadBelowCount = useMemo(() => {
    if (!effectiveLastReadId) return 0;
    let count = 0;
    for (const m of messages) {
      if (m.id > effectiveLastReadId && m.user_id !== userId) count++;
    }
    return count;
  }, [messages, effectiveLastReadId, userId]);

  const mentionCandidates = useMemo<MentionCandidate[]>(() => {
    if (!mentionTrigger) return [];
    const q = mentionTrigger.query.toLowerCase();
    const out: MentionCandidate[] = [];
    const sortedMembers = [...(members || [])].sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      if ((a.id === userId) !== (b.id === userId)) return a.id === userId ? 1 : -1;
      return a.display_name.localeCompare(b.display_name, 'pt-BR');
    });
    for (const m of sortedMembers) {
      if (!q || m.display_name.toLowerCase().includes(q) || m.username.toLowerCase().includes(q)) {
        out.push({ kind: 'member', key: `u:${m.id}`, member: m, insert: `@${m.username} ` });
      }
      if (out.length >= 8) break;
    }
    if (!isDm) {
      const sortedRoles = [...(roles || [])].sort((a, b) => b.position - a.position);
      for (const r of sortedRoles) {
        if (!q || r.name.toLowerCase().includes(q)) {
          out.push({ kind: 'role', key: `r:${r.id}`, role: r, insert: `<@&${r.id}> ` });
        }
        if (out.length >= 12) break;
      }
      if (!q || 'everyone'.includes(q) || 'todos'.includes(q)) {
        out.push({
          kind: 'special',
          key: 'everyone',
          label: '@everyone',
          desc: 'Notifica todos os membros deste servidor',
          insert: '@everyone ',
        });
      }
      if (!q || 'here'.includes(q) || 'online'.includes(q) || 'aqui'.includes(q)) {
        out.push({
          kind: 'special',
          key: 'here',
          label: '@here',
          desc: 'Notifica membros online agora',
          insert: '@here ',
        });
      }
    }
    return out.slice(0, 14);
  }, [mentionTrigger, members, roles, isDm, userId]);

  const slashCandidates = useMemo<SlashCandidate[]>(() => {
    if (!slashTrigger) return [];
    if (slashTrigger.kind === 'cmd') {
      const q = slashTrigger.query;
      return RESENX_COMMANDS
        .filter(c => !q || c.name.startsWith(q) || c.name.includes(q))
        .map(def => ({ kind: 'cmd' as const, key: `cmd:${def.name}`, def }));
    }
    if (slashTrigger.cmd === 'cartinha') return [];
    const q = slashTrigger.query;
    const sortedMembers = [...(members || [])].sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return a.display_name.localeCompare(b.display_name, 'pt-BR');
    });
    const out: SlashCandidate[] = [];
    for (const m of sortedMembers) {
      if (!q || m.username.toLowerCase().includes(q) || m.display_name.toLowerCase().includes(q)) {
        out.push({ kind: 'user', key: `su:${m.id}`, cmd: slashTrigger.cmd, member: m });
      }
      if (out.length >= 10) break;
    }
    return out;
  }, [slashTrigger, members]);

  const slashMenuOpen = Boolean(
    slashTrigger &&
    !slashDismissed &&
    slashCandidates.length > 0 &&
    !composerDisabledReason,
  );

  useEffect(() => {
    setSlashIndex(0);
  }, [slashTrigger?.kind, slashTrigger?.query]);

  const mentionMenuOpen = Boolean(
    !slashMenuOpen &&
    mentionTrigger &&
    mentionDismissedAt !== mentionTrigger.start &&
    mentionCandidates.length > 0 &&
    !composerDisabledReason,
  );

  useEffect(() => {
    setMentionIndex(0);
  }, [mentionTrigger?.query, mentionTrigger?.start]);

  useEffect(() => {
    if (!draft) {
      setMentionTrigger(null);
      setMentionDismissedAt(null);
      setSlashTrigger(null);
      setSlashDismissed(false);
    }
  }, [draft]);

  const onMarkReadRef = useRef(onMarkRead);
  onMarkReadRef.current = onMarkRead;

  useEffect(() => {
    setSearch('');
    setEditingId(null);
    setReplyTo(null);
    setReactPickerMsg(null);
    setExprPickerTab(null);
    setStickerInfoMsg(null);
    setSelectedMsgId(null);
    setMentionTrigger(null);
    setMentionDismissedAt(null);
  }, [channel?.id]);

  useLayoutEffect(() => {
    const anchor = expandAnchor.current;
    const el = scrollRef.current;
    expandAnchor.current = null;
    if (el && anchor?.node.isConnected && !pinnedToBottomRef.current) {
      el.scrollTop += anchor.node.getBoundingClientRect().top - anchor.top;
      scrollSnapshotRef.current = { top: el.scrollTop, height: el.scrollHeight };
    }
  }, [scrolledUp]);

  // The panel is keyed by conversation. Only position it once its own history is ready.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const inner = innerRef.current;
    if (!el || !inner || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (pinnedToBottomRef.current) el.scrollTop = el.scrollHeight;
      scrollSnapshotRef.current = { height: el.scrollHeight, top: el.scrollTop };
    });
    observer.observe(inner);
    observer.observe(el);
    return () => observer.disconnect();
  }, [channel?.id]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const firstId = messages[0]?.id ?? null;
    const lastId = messages.at(-1)?.id ?? null;
    const pin = () => {
      pinnedToBottomRef.current = true;
      el.scrollTop = el.scrollHeight;
      setScrolledUp(false);
      if (lastId !== null) {
        readThrough.current = lastId;
        onMarkReadRef.current?.(lastId);
      }
    };

    if (!initialSettledRef.current) {
      if (historyBusy) return;
      initialSettledRef.current = true;
      el.scrollTop = el.scrollHeight;
      const divider = el.querySelector<HTMLElement>('.rc-unread-divider');
      // Measure relative to the viewport, not the nearest positioned ancestor.
      const offset = divider ? divider.getBoundingClientRect().top - el.getBoundingClientRect().top : 0;
      if (offset < 0) {
        el.scrollTop += offset - 16;
        pinnedToBottomRef.current = false;
        setScrolledUp(true);
      } else {
        pin();
      }
    } else if (firstId !== null && firstMsgIdRef.current !== null && firstId < firstMsgIdRef.current) {
      // Older history prepended: preserve current viewport position.
      const delta = el.scrollHeight - scrollSnapshotRef.current.height;
      if (delta > 0) el.scrollTop = scrollSnapshotRef.current.top + delta;
    } else if (lastId !== null && (lastMsgIdRef.current === null || lastId > lastMsgIdRef.current)) {
      if (pinnedToBottomRef.current || messages.at(-1)?.user_id === userId) pin();
      else setScrolledUp(true);
    }

    firstMsgIdRef.current = firstId;
    lastMsgIdRef.current = lastId;
    scrollSnapshotRef.current = { height: el.scrollHeight, top: el.scrollTop };
  }, [messages, userId, historyBusy, firstUnreadId]);

  const jumpToMessage = useCallback((id: number) => {
    const reveal = () => {
      const node = scrollRef.current?.querySelector(`[data-msg-id="${id}"]`);
      if (!node) return false;
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      node.classList.add('flash-highlight');
      window.setTimeout(() => node.classList.remove('flash-highlight'), 1200);
      return true;
    };
    if (!reveal() && timeline.get().some(row => row.id === id)) {
      pinnedToBottomRef.current = false;
      setScrolledUp(true);
      requestAnimationFrame(reveal);
    }
  }, [timeline]);

  const rowDispatchRef = useRef<RowDispatch>({} as RowDispatch);
  rowDispatchRef.current = {
    onSelectMsg: (id) => {
      setSelectedMsgId(prev => prev === id ? null : id);
      if (reactPickerMsg && reactPickerMsg !== id) setReactPickerMsg(null);
      if (stickerInfoMsg && stickerInfoMsg !== id) setStickerInfoMsg(null);
    },
    onJump: jumpToMessage,
    onInspect: onInspectAuthor,
    onSaveEdit: (id, text) => { void onEdit(id, text).then(() => setEditingId(null)); },
    onCancelEdit: () => setEditingId(null),
    onStartEdit: (m) => { setEditingId(m.id); setEditText(m.content); },
    onEditText: setEditText,
    onToggleStickerInfo: (id) => setStickerInfoMsg(cur => cur === id ? null : id),
    onToggleReaction: onToggleReaction,
    onToggleReactPicker: (id) => setReactPickerMsg(p => p === id ? null : id),
    onCloseReactPicker: () => setReactPickerMsg(null),
    onReply: (m) => { setReplyTo(m); composerRef.current?.focus(); },
    onDelete: onRequestDelete,
    onOpenMenu: (m, pt) => {
      setMsgMenu({
        message: m,
        x: Math.max(8, Math.min(pt.x, window.innerWidth - 230)),
        y: Math.max(8, Math.min(pt.y, window.innerHeight - 240)),
      });
    },
    onOpenServerExpressions,
  };

  const [msgMenu, setMsgMenu] = useState<{ message: Message; x: number; y: number } | null>(null);
  const msgMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!msgMenu) return;
    const dismiss = (e: PointerEvent) => { if (!msgMenuRef.current?.contains(e.target as Node)) setMsgMenu(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMsgMenu(null); };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', onKey); };
  }, [msgMenu]);

  useEffect(() => {
    if (!jumpToMsgId) return;
    jumpToMessage(jumpToMsgId);
    onJumpedToMsg?.();
  }, [jumpToMsgId, jumpToMessage, onJumpedToMsg]);

  const visibleMessages = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(m =>
      m.content.toLowerCase().includes(q) ||
      m.display_name.toLowerCase().includes(q)
    );
  }, [messages, search]);

  const safeExpressions = expressions || EMPTY_EXPRESSIONS;
  const mentionCtx = useMemo<MentionContext>(() => ({
    members,
    roles,
    myUsername,
    myRoleIds,
    isDm,
    onInspectAuthor: (uid, rect) => rowDispatchRef.current.onInspect(uid, rect),
  }), [members, roles, myUsername, myRoleIds, isDm]);

  // During floods, reserve the older portion as one spacer. Expand immediately
  // on navigation, or when traffic subsides. History/search keep their full rows.
  const [settled, setSettled] = useState(0);
  const windowed = timeline.isBurst() && live.at(-1)?.id !== settled && initialSettledRef.current
    && pinnedToBottomRef.current && !scrolledUp && !search && !editingId && !reactPickerMsg
    && !selectedMsgId && !stickerInfoMsg && !historyBusy;
  useEffect(() => {
    if (!windowed) return;
    const timer = window.setTimeout(() => setSettled(live.at(-1)?.id ?? 0), 300);
    return () => window.clearTimeout(timer);
  }, [live, windowed]);
  const skip = useMemo(() => {
    if (!windowed) return 0;
    let height = 0;
    const overscan = (scrollRef.current?.clientHeight || 900) * 1.5;
    for (let i = visibleMessages.length - 1; i > 0; i--) {
      const row = visibleMessages[i];
      height += row.content && isGifMediaUrl(row.content) ? 120 : 20;
      if (height >= overscan && visibleMessages.length - i >= 16) return i;
    }
    return 0;
  }, [visibleMessages, windowed]);

  const memberCosmeticsMap = useMemo(() => {
    const map = new Map<string, UserCosmetics>();
    for (const m of members || []) if (m.cosmetics) map.set(m.id, m.cosmetics);
    return map;
  }, [members]);

  const inlineActions = useSyncExternalStore(subscribeToolbar, showInlineToolbar);
  const messageRows = useMemo(() => {
    let previousDate = '';
    return visibleMessages.slice(skip).flatMap((message, index) => {
      const previous = visibleMessages[skip + index - 1];
      const isFirstUnread = firstUnreadId === message.id;
      const same = !isFirstUnread && !message.reply_to && message.user_id !== RESENX_BOT_ID && previous?.user_id === message.user_id && message.created_at - previous.created_at < 300000;
      const msgDate = dayStr(message.created_at);
      const showDate = previousDate !== msgDate;
      previousDate = msgDate;
      const isEditing = editingId === message.id;

      const row = (
        <ChatMessageRow
          key={message.id}
          inlineActions={inlineActions}
          message={message}
          same={same}
          showDate={showDate}
          msgDate={msgDate}
          isSelected={selectedMsgId === message.id}
          isPinned={Boolean(pinnedIds?.has(message.id))}
          isEditing={isEditing}
          editText={isEditing ? editText : ''}
          reactPickerOpen={reactPickerMsg === message.id}
          stickerInfoOpen={stickerInfoMsg === message.id}
          userId={userId}
          compact={compact}
          canDelete={message.user_id === userId || Boolean(canModerateMessages)}
          canManageExpressions={canManageExpressions}
          currentServerId={currentServerId}
          authorColor={memberColorMap?.get(message.user_id)}
          authorCosmetics={cosmeticsByUser?.[message.user_id] ?? memberCosmeticsMap.get(message.user_id) ?? message.cosmetics}
          roles={roles}
          mentionCtx={mentionCtx}
          safeExpressions={safeExpressions}
          avatarOf={avatarOf}
          dispatchRef={rowDispatchRef}
        />
      );

      if (isFirstUnread) {
        return [
          <div key={`unread-${message.id}`} className="rc-unread-divider" role="separator">
            <span>Novas mensagens</span>
          </div>,
          row,
        ];
      }
      return [row];
    });
  }, [visibleMessages, skip, inlineActions, firstUnreadId, editingId, selectedMsgId, editText, reactPickerMsg,
    stickerInfoMsg, userId, compact, canModerateMessages, canManageExpressions, currentServerId,
    memberColorMap, cosmeticsByUser, memberCosmeticsMap, roles, mentionCtx, safeExpressions, avatarOf, pinnedIds]);

  if (!channel || channel.type !== 'text') {
    return <p className="rc-muted">Selecione um canal de texto para conversar.</p>;
  }

  function insertAtCursor(token: string) {
    const { start, end } = selectionRef.current;
    const prefix = draft.slice(0, start);
    const suffix = draft.slice(end);
    const space = token.startsWith('<:') ? ' ' : '';
    const next = `${prefix}${token}${space}${suffix}`.slice(0, 4000);
    const pos = Math.min(next.length, start + token.length + space.length);
    selectionRef.current = { start: pos, end: pos };
    onDraftChange(next);
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(pos, pos);
    });
  }

  function applyMentionCandidate(candidate: MentionCandidate) {
    if (!mentionTrigger) return;
    const prefix = draft.slice(0, mentionTrigger.start);
    const suffix = draft.slice(mentionTrigger.end);
    const next = `${prefix}${candidate.insert}${suffix}`.slice(0, 4000);
    const pos = Math.min(next.length, mentionTrigger.start + candidate.insert.length);
    selectionRef.current = { start: pos, end: pos };
    setMentionTrigger(null);
    setMentionDismissedAt(null);
    onDraftChange(next);
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(pos, pos);
    });
  }

  function applySlashCandidate(cand: SlashCandidate) {
    const next = cand.kind === 'cmd'
      ? cand.def.name === 'cartinha' ? '/cartinha @' : '/perfil '
      : `/${cand.cmd} ${cand.member.username} `;
    const pos = next.length;
    selectionRef.current = { start: pos, end: pos };
    setSlashDismissed(false);
    setSlashTrigger(findSlashTrigger(next, pos));
    onDraftChange(next);
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(pos, pos);
    });
  }

  function syncMentionFromCaret(value: string, caret: number) {
    const st = findSlashTrigger(value, caret);
    setSlashTrigger(st);
    if (!st) setSlashDismissed(false);
    const trigger = st ? null : findMentionTrigger(value, caret);
    setMentionTrigger(trigger);
    if (!trigger) setMentionDismissedAt(null);
  }

  const keepFocusRef = useRef(false);
  const prevAttachmentOpenRef = useRef(attachmentOpen);
  const [fmtSel, setFmtSel] = useState<{ start: number; end: number } | null>(null);

  const refocusComposer = useCallback(() => {
    const el = composerRef.current;
    if (!el || composerDisabledReason) return;
    requestAnimationFrame(() => {
      if (composerRef.current && !composerDisabledReason) {
        composerRef.current.focus({ preventScroll: true });
      }
    });
  }, [composerRef, composerDisabledReason]);

  useEffect(() => {
    if (!sending && keepFocusRef.current) {
      keepFocusRef.current = false;
      if (!attachmentOpen) refocusComposer();
    }
  }, [sending, attachmentOpen, refocusComposer]);

  useEffect(() => {
    if (prevAttachmentOpenRef.current && !attachmentOpen) {
      refocusComposer();
    }
    prevAttachmentOpenRef.current = attachmentOpen;
  }, [attachmentOpen, refocusComposer]);

  useEffect(() => {
    const onSelectionChange = () => {
      const el = composerRef.current;
      if (!el || document.activeElement !== el) return;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      selectionRef.current = { start, end };
      setFmtSel(end > start && !composerDisabledReason ? { start, end } : null);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [composerRef, composerDisabledReason, selectionRef]);

  function syncSelectionBar(el: HTMLTextAreaElement) {
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    selectionRef.current = { start, end };
    if (end > start && !composerDisabledReason) setFmtSel({ start, end });
    else setFmtSel(null);
  }

  function applyFormatting(kind: 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'quote' | 'spoiler') {
    const el = composerRef.current;
    if (!el) return;
    const val = draftStore.get();
    const start = el.selectionStart ?? fmtSel?.start ?? 0;
    const end = el.selectionEnd ?? fmtSel?.end ?? 0;
    if (end <= start) return;
    const selectedText = val.slice(start, end);

    let nextVal = val;
    let nextStart = start;
    let nextEnd = end;

    if (kind === 'quote') {
      const lines = selectedText.split('\n');
      const allQuoted = lines.every(l => /^>\s?/.test(l));
      const transformed = lines.map(l => allQuoted ? l.replace(/^>\s?/, '') : `> ${l}`).join('\n');
      nextVal = val.slice(0, start) + transformed + val.slice(end);
      nextEnd = start + transformed.length;
    } else {
      const wrapMap = {
        bold: '**',
        italic: '*',
        underline: '__',
        strike: '~~',
        spoiler: '||',
        code: selectedText.includes('\n') ? '```\n' : '`',
      } as const;
      const openMarker = wrapMap[kind];
      const closeMarker = kind === 'code' && selectedText.includes('\n') ? '\n```' : openMarker;
      const before = val.slice(Math.max(0, start - openMarker.length), start);
      const after = val.slice(end, end + closeMarker.length);
      if (before === openMarker && after === closeMarker) {
        nextVal = val.slice(0, start - openMarker.length) + selectedText + val.slice(end + closeMarker.length);
        nextStart = start - openMarker.length;
        nextEnd = nextStart + selectedText.length;
      } else if (selectedText.startsWith(openMarker) && selectedText.endsWith(closeMarker) && selectedText.length >= openMarker.length + closeMarker.length) {
        const inner = selectedText.slice(openMarker.length, selectedText.length - closeMarker.length);
        nextVal = val.slice(0, start) + inner + val.slice(end);
        nextStart = start;
        nextEnd = start + inner.length;
      } else {
        const wrapped = openMarker + selectedText + closeMarker;
        nextVal = val.slice(0, start) + wrapped + val.slice(end);
        nextStart = start + openMarker.length;
        nextEnd = nextStart + selectedText.length;
      }
    }

    if (nextVal.length > 4000) return;
    onDraftChange(nextVal);
    requestAnimationFrame(() => {
      const node = composerRef.current;
      if (!node) return;
      node.focus({ preventScroll: true });
      node.setSelectionRange(nextStart, nextEnd);
      selectionRef.current = { start: nextStart, end: nextEnd };
      setFmtSel(nextEnd > nextStart ? { start: nextStart, end: nextEnd } : null);
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (sending || composerDisabledReason) return;
    setMentionTrigger(null);
    setMentionDismissedAt(null);
    setSlashTrigger(null);
    setSlashDismissed(false);
    setFmtSel(null);
    keepFocusRef.current = true;
    const replyId = replyTo?.id ?? null;
    onSend(e, replyId);
    setReplyTo(null);
    refocusComposer();
  }

  function handleSendInstant(content: string) {
    if (composerDisabledReason || !onSendDirect) return;
    keepFocusRef.current = true;
    const replyId = replyTo?.id ?? null;
    void onSendDirect(content, replyId);
    setReplyTo(null);
    refocusComposer();
  }

  return (
    <>
      {searchOpen && (
        <div className="rc-chat-search-bar">
          <IcSearch size={14} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar mensagens nesta conversa…" aria-label="Buscar mensagens" autoFocus />
          {search && <button type="button" onClick={() => setSearch('')}>×</button>}
        </div>
      )}

      <div
        className="rc-messages" style={{ overflowAnchor: scrolledUp ? 'auto' : 'none' }}
        ref={scrollRef}
        onScroll={() => {
          const el = scrollRef.current;
          if (!el || !initialSettledRef.current) return;
          // Ignore events for positions already applied by layout or pagination.
          if (el.scrollTop === scrollSnapshotRef.current.top) return;
          if (pinnedToBottomRef.current && el.scrollHeight !== scrollSnapshotRef.current.height) {
            el.scrollTop = el.scrollHeight;
            scrollSnapshotRef.current = { height: el.scrollHeight, top: el.scrollTop };
            return;
          }
          const movedUp = el.scrollTop < scrollSnapshotRef.current.top;
          scrollSnapshotRef.current = { height: el.scrollHeight, top: el.scrollTop };
          const distFromBottom = Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
          const atBottom = distFromBottom <= 72;
          pinnedToBottomRef.current = atBottom;
          if (atBottom) {
            setScrolledUp(false);
            if (messages.length > 0) {
              readThrough.current = messages[messages.length - 1].id;
              onMarkReadRef.current?.(readThrough.current);
            }
          } else {
            if (skip) {
              const node = el.querySelector<HTMLElement>('[data-msg-id]');
              if (node && node.getBoundingClientRect().top <= el.getBoundingClientRect().bottom) {
                expandAnchor.current = { node, top: node.getBoundingClientRect().top };
              }
              setSettled(live.at(-1)?.id ?? 0);
            }
            setScrolledUp(true);
          }
          if (movedUp && el.scrollTop < 48 && el.scrollHeight > el.clientHeight + 40 && hasMore && !historyBusy) {
            onOlder();
          }
        }}
      >
        <div className="rc-messages-inner" ref={innerRef}>
        {hasMore ? (
          <button className="rc-history" disabled={historyBusy} onClick={onOlder}>
            {historyBusy ? 'Carregando…' : 'Carregar mensagens anteriores'}
          </button>
        ) : (
          welcomeHeader || (
            <div className={`rc-chat-start ${compact ? 'compact' : ''}`}>
              <span className="rc-chat-start-mascot"><RezenhexLogo size={54} variant="chat" /></span>
              <h1>Bem-vindo a #{channel.name}</h1>
              <p>O começo de uma boa resenha. Manda a primeira mensagem.</p>
            </div>
          )
        )}

        {skip > 0 && <div aria-hidden style={{ height: skip * 52 }} />}
        {messageRows}
        {historyBusy && !messages.length && <p className="rc-muted">Carregando conversa…</p>}
        </div>
      </div>

      {(scrolledUp || unreadBelowCount > 0) && (
        <button
          type="button"
          className={`rc-jump-bottom ${unreadBelowCount > 0 ? 'is-unread' : ''}`}
          onClick={() => {
            pinnedToBottomRef.current = true;
            const el = scrollRef.current;
            if (el) el.scrollTop = el.scrollHeight;
            setScrolledUp(false);
            if (messages.length > 0) {
              readThrough.current = messages[messages.length - 1].id;
              onMarkReadRef.current?.(readThrough.current);
            }
          }}
        >
          <span>
            {unreadBelowCount > 0
              ? (unreadBelowCount > 9
                ? '9+ mensagens não lidas'
                : unreadBelowCount === 1
                  ? '1 mensagem não lida'
                  : `${unreadBelowCount} mensagens não lidas`)
              : 'Você está vendo mensagens antigas'}
          </span>
          <span className="rc-jump-bottom-action">
            {unreadBelowCount > 0 ? 'Ir para as mais recentes' : 'Ir para o final'}
            <span className="rc-jump-arrow" aria-hidden="true">↓</span>
          </span>
        </button>
      )}

      {!!typingUsers.length && (
        <div className="rc-typing-bar" aria-live="polite">
          <span className="rc-typing-dots"><i /><i /><i /></span>
          <span>
            {typingUsers.length === 1
              ? `${typingUsers[0]} está digitando…`
              : `${typingUsers.slice(0, 2).join(', ')} estão digitando…`}
          </span>
        </div>
      )}

      {replyTo && (
        <div className="rc-reply-banner">
          <span><IcReply size={13} /> Respondendo a <strong>{replyTo.display_name}</strong>: <small>{formatSnippetText(replyTo.content || '', roles)}</small></span>
          <button type="button" aria-label="Cancelar resposta" onClick={() => setReplyTo(null)}>×</button>
        </div>
      )}

      <div key="composer" className="rc-composer-shell">
        {slashMenuOpen && (
          <div className="rc-mention-menu" role="listbox" aria-label="Comandos do ResenX">
            <div className="rc-mention-menu-head">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <img src={RESENX_AVATAR} alt="" width="16" height="16" style={{ borderRadius: '50%' }} />
                {slashTrigger?.kind === 'cmd'
                  ? 'RESENX · COMANDOS'
                  : `RESENX · ESCOLHER PESSOA PARA /${slashTrigger?.cmd.toUpperCase()}`}
              </span>
              <small>↑↓ navegar · Tab/Enter selecionar</small>
            </div>
            <div className="rc-mention-menu-list">
              {slashCandidates.map((cand, idx) => {
                const active = idx === slashIndex;
                if (cand.kind === 'cmd') {
                  return (
                    <button
                      key={cand.key}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={`rc-mention-opt ${active ? 'active' : ''}`}
                      onMouseEnter={() => setSlashIndex(idx)}
                      onMouseDown={e => { e.preventDefault(); applySlashCandidate(cand); }}
                    >
                      <span className="rc-slash-opt-icon">
                        {cand.def.name === 'cartinha' ? (
                          <CartinhaBrandIcon size={16} />
                        ) : (
                          <img src={RESENX_AVATAR} alt="" />
                        )}
                      </span>
                      <span className="rc-mention-opt-main">
                        <strong>
                          {cand.def.command}
                          <span className="rc-slash-arg-pill">{cand.def.argHint}</span>
                        </strong>
                      </span>
                      <small className="rc-mention-opt-sub">{cand.def.description}</small>
                    </button>
                  );
                }
                const mColor = memberColorMap?.get(cand.member.id);
                return (
                  <button
                    key={cand.key}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`rc-mention-opt ${active ? 'active' : ''}`}
                    onMouseEnter={() => setSlashIndex(idx)}
                    onMouseDown={e => { e.preventDefault(); applySlashCandidate(cand); }}
                  >
                    <span className="rc-mention-opt-avatar">
                      <AvatarWithCosmetics
                        avatar={avatarOf(cand.member.avatar, cand.member.display_name)}
                        name={cand.member.display_name}
                        size={24}
                        cosmetics={cand.member.cosmetics}
                        presenceStatus={cand.member.presence_status ?? (cand.member.online ? 'online' : 'offline')}
                        showPresence
                        dotCutout="var(--bg-elev)"
                      />
                    </span>
                    <span className="rc-mention-opt-main">
                      <strong style={mColor ? { color: mColor } : undefined}>
                        <StyledDisplayName name={cand.member.display_name} cosmetics={cand.member.cosmetics} fallbackColor={mColor} />
                      </strong>
                    </span>
                    <small className="rc-mention-opt-sub">@{cand.member.username}</small>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {mentionMenuOpen && (
          <div className="rc-mention-menu" role="listbox" aria-label="Sugestões de menção">
            <div className="rc-mention-menu-head">
              <span>{isDm ? 'MENCIONAR PESSOA' : 'MEMBROS, CARGOS E MENÇÕES'}</span>
              <small>↑↓ navegar · Enter/Tab selecionar</small>
            </div>
            <div className="rc-mention-menu-list">
              {mentionCandidates.map((cand, idx) => {
                const active = idx === mentionIndex;
                if (cand.kind === 'member') {
                  const mColor = memberColorMap?.get(cand.member.id);
                  return (
                    <button
                      key={cand.key}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={`rc-mention-opt ${active ? 'active' : ''}`}
                      onMouseEnter={() => setMentionIndex(idx)}
                      onMouseDown={e => { e.preventDefault(); applyMentionCandidate(cand); }}
                    >
                      <span className="rc-mention-opt-avatar">
                        <AvatarWithCosmetics
                          avatar={avatarOf(cand.member.avatar, cand.member.display_name)}
                          name={cand.member.display_name}
                          size={24}
                          cosmetics={cand.member.cosmetics}
                          presenceStatus={cand.member.presence_status ?? (cand.member.online ? 'online' : 'offline')}
                          showPresence
                          dotCutout="var(--bg-elev)"
                        />
                      </span>
                      <span className="rc-mention-opt-main">
                        <strong style={mColor ? { color: mColor } : undefined}>
                          <StyledDisplayName name={cand.member.display_name} cosmetics={cand.member.cosmetics} fallbackColor={mColor} />
                        </strong>
                      </span>
                      <small className="rc-mention-opt-sub">@{cand.member.username}</small>
                    </button>
                  );
                }
                if (cand.kind === 'role') {
                  return (
                    <button
                      key={cand.key}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={`rc-mention-opt ${active ? 'active' : ''}`}
                      onMouseEnter={() => setMentionIndex(idx)}
                      onMouseDown={e => { e.preventDefault(); applyMentionCandidate(cand); }}
                    >
                      <span className="rc-mention-opt-badge is-role" style={{ '--mention-color': cand.role.color || '#5865f2' } as CSSProperties}>@</span>
                      <span className="rc-mention-opt-main">
                        <strong style={cand.role.color ? { color: cand.role.color } : undefined}>@{cand.role.name}</strong>
                        <em>Cargo</em>
                      </span>
                      <small className="rc-mention-opt-sub">
                        {typeof cand.role.member_count === 'number'
                          ? `${cand.role.member_count} ${cand.role.member_count === 1 ? 'membro' : 'membros'}`
                          : 'Notifica o cargo'}
                      </small>
                    </button>
                  );
                }
                return (
                  <button
                    key={cand.key}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`rc-mention-opt ${active ? 'active' : ''}`}
                    onMouseEnter={() => setMentionIndex(idx)}
                    onMouseDown={e => { e.preventDefault(); applyMentionCandidate(cand); }}
                  >
                    <span className="rc-mention-opt-badge is-everyone">@</span>
                    <span className="rc-mention-opt-main">
                      <strong>{cand.label}</strong>
                    </span>
                    <small className="rc-mention-opt-sub">{cand.desc}</small>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {exprPickerTab && (
          <div className="rc-composer-expr-anchor">
            <Suspense fallback={null}>
              <ExpressionPicker
                initialTab={exprPickerTab}
                mode="chat"
                expressions={safeExpressions}
                currentServerId={currentServerId}
                canManageCurrentServer={canManageExpressions}
                onPickEmoji={(token) => insertAtCursor(token)}
                onPickSticker={(st: ServerSticker) => handleSendInstant(stickerText(st))}
                onPickGif={(gif: GifItem) => handleSendInstant(gif.url)}
                onOpenServerExpressions={onOpenServerExpressions}
                onClose={() => setExprPickerTab(null)}
              />
            </Suspense>
          </div>
        )}

        {fmtSel && !composerDisabledReason && (
            <div
              className="rc-format-toolbar"
              role="toolbar"
              aria-label="Formatação de texto"
              onMouseDown={e => e.preventDefault()}
              onPointerDown={e => e.preventDefault()}
            >
            <button type="button" title="Negrito (**texto**)" aria-label="Negrito" onClick={() => applyFormatting('bold')}><strong>B</strong></button>
            <button type="button" title="Itálico (*texto*)" aria-label="Itálico" onClick={() => applyFormatting('italic')}><em>I</em></button>
            <button type="button" title="Sublinhado (__texto__)" aria-label="Sublinhado" onClick={() => applyFormatting('underline')}><u>U</u></button>
            <button type="button" title="Tachado (~~texto~~)" aria-label="Tachado" onClick={() => applyFormatting('strike')}><s>S</s></button>
            <span className="rc-fmt-sep" aria-hidden="true" />
            <button type="button" title="Citação (> texto)" aria-label="Citação" onClick={() => applyFormatting('quote')}>❝</button>
            <button type="button" title="Código (`texto`)" aria-label="Código" onClick={() => applyFormatting('code')} className="rc-fmt-mono">{'</>'}</button>
            <button type="button" title="Spoiler (||texto||)" aria-label="Spoiler" onClick={() => applyFormatting('spoiler')}><IcEye size={14} /></button>
          </div>
        )}
        <form className="rc-composer" onSubmit={handleSubmit} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!composerDisabledReason) onChooseFile(e.dataTransfer.files); }}>
          <input hidden ref={fileInputRef} type="file" aria-label="Arquivo para enviar" onChange={e => { onChooseFile(e.target.files); e.target.value = ''; }} />
          <button type="button" aria-label="Anexar arquivo" title="Foto, GIF, vídeo ou arquivo (até 25 MB)" disabled={sending || !!composerDisabledReason} onClick={() => fileInputRef.current?.click()}>＋</button>
          <textarea
            ref={composerRef}
            aria-label={`Conversar em ${channel.name}`}
            placeholder={composerDisabledReason || composerPlaceholder || `Conversar em #${channel.name}`}
            value={draft}
            disabled={!!composerDisabledReason}
            maxLength={4000}
            rows={1}
            onChange={e => {
              const val = e.target.value;
              const caret = e.currentTarget.selectionStart ?? val.length;
              const end = e.currentTarget.selectionEnd ?? caret;
              selectionRef.current = { start: caret, end };
              setFmtSel(end > caret ? { start: caret, end } : null);
              syncMentionFromCaret(val, caret);
              onDraftChange(val);
              if (val.trim()) onTyping();
            }}
            onSelect={e => {
              const start = e.currentTarget.selectionStart;
              const end = e.currentTarget.selectionEnd;
              syncSelectionBar(e.currentTarget);
              if (start === end) syncMentionFromCaret(e.currentTarget.value, start);
              else setMentionTrigger(null);
            }}
            onMouseUp={e => syncSelectionBar(e.currentTarget)}
            onKeyUp={e => syncSelectionBar(e.currentTarget)}
            onBlur={() => setFmtSel(null)}
            onPaste={e => { if (e.clipboardData.files.length && !composerDisabledReason) { e.preventDefault(); onChooseFile(e.clipboardData.files); } }}
            onKeyDown={e => {
              if (slashMenuOpen) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setSlashIndex(i => (i + 1) % slashCandidates.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setSlashIndex(i => (i - 1 + slashCandidates.length) % slashCandidates.length);
                  return;
                }
                if (e.key === 'Tab') {
                  e.preventDefault();
                  const chosen = slashCandidates[slashIndex] || slashCandidates[0];
                  if (chosen) applySlashCandidate(chosen);
                  return;
                }
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  const chosen = slashCandidates[slashIndex] || slashCandidates[0];
                  if (chosen) {
                    const alreadyExactUser = chosen.kind === 'user'
                      && slashTrigger?.kind === 'user'
                      && slashTrigger.query === chosen.member.username.toLowerCase();
                    if (!alreadyExactUser) {
                      e.preventDefault();
                      applySlashCandidate(chosen);
                      return;
                    }
                  }
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setSlashDismissed(true);
                  return;
                }
              }
              if (mentionMenuOpen) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setMentionIndex(i => (i + 1) % mentionCandidates.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setMentionIndex(i => (i - 1 + mentionCandidates.length) % mentionCandidates.length);
                  return;
                }
                if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
                  e.preventDefault();
                  const chosen = mentionCandidates[mentionIndex] || mentionCandidates[0];
                  if (chosen) applyMentionCandidate(chosen);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  if (mentionTrigger) setMentionDismissedAt(mentionTrigger.start);
                  return;
                }
              }
              if (e.key === 'Escape' && replyTo && !mentionMenuOpen) {
                e.preventDefault();
                setReplyTo(null);
                return;
              }
              if (e.key === 'ArrowUp' && !e.shiftKey && !draft && !mentionMenuOpen && !editingId) {
                const lastOwn = [...messages].reverse().find(m => m.user_id === userId && !STICKER_RE.test((m.content || '').trim()) && m.content);
                if (lastOwn) {
                  e.preventDefault();
                  setEditingId(lastOwn.id);
                  setEditText(lastOwn.content);
                  return;
                }
              }
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); handleSubmit(e); }
            }}
          />
          <button
            type="button"
            className={`rc-comp-pill-btn ${exprPickerTab === 'gif' ? 'active' : ''}`}
            aria-label="Escolher GIF"
            title="Enviar GIF"
            disabled={sending || !!composerDisabledReason}
            onClick={() => setExprPickerTab(cur => cur === 'gif' ? null : 'gif')}
          >
            GIF
          </button>
          <button
            type="button"
            className={`rc-comp-icon-btn ${exprPickerTab === 'sticker' ? 'active' : ''}`}
            aria-label="Escolher figurinha"
            title="Enviar figurinha"
            disabled={sending || !!composerDisabledReason}
            onClick={() => setExprPickerTab(cur => cur === 'sticker' ? null : 'sticker')}
          >
            ✦
          </button>
          <button
            type="button"
            className={exprPickerTab === 'emoji' ? 'active' : ''}
            aria-label="Escolher emoji"
            title="Emojis"
            disabled={sending || !!composerDisabledReason}
            onClick={() => {
              const input = composerRef.current;
              selectionRef.current = { start: input?.selectionStart ?? draft.length, end: input?.selectionEnd ?? draft.length };
              if (onSendDirect) setExprPickerTab(cur => cur === 'emoji' ? null : 'emoji');
              else onOpenEmoji();
            }}
          >
            ☺
          </button>
          <button
            type="submit"
            onMouseDown={e => e.preventDefault()}
            onPointerDown={e => e.preventDefault()}
            aria-label={attachmentOpen ? undefined : 'Enviar mensagem'}
            title="Enviar mensagem"
            disabled={(!draft.trim() && !attachmentOpen) || sending || !!composerDisabledReason}
          >
            {sending ? '…' : <IcSend size={18} />}
          </button>
        </form>
      </div>

      {msgMenu && createPortal(
        <div
          ref={msgMenuRef}
          className="rc-voice-context"
          role="menu"
          aria-label="Ações da mensagem"
          style={{ left: msgMenu.x, top: msgMenu.y }}
          onContextMenu={e => e.preventDefault()}
        >
          <button type="button" role="menuitem" onClick={() => { const m = msgMenu.message; setMsgMenu(null); setReplyTo(m); composerRef.current?.focus(); }}>
            <span>Responder</span>
          </button>
          {onTogglePin && (isDm || msgMenu.message.user_id === userId || Boolean(canModerateMessages)) && (() => {
            const pinned = Boolean(pinnedIds?.has(msgMenu.message.id));
            return (
              <button type="button" role="menuitem" onClick={() => { const m = msgMenu.message; setMsgMenu(null); onTogglePin(m, pinned); }}>
                <span>{pinned ? 'Desafixar mensagem' : 'Fixar mensagem'}</span>
              </button>
            );
          })()}
          {msgMenu.message.content && msgMenu.message.user_id !== RESENX_BOT_ID && (
            <button type="button" role="menuitem" onClick={() => {
              const txt = msgMenu.message.content;
              setMsgMenu(null);
              void navigator.clipboard?.writeText(txt).then(() => onNotice?.('Texto copiado!')).catch(() => {});
            }}>
              <span>Copiar texto</span>
            </button>
          )}
          {msgMenu.message.user_id === userId && !STICKER_RE.test((msgMenu.message.content || '').trim()) && (
            <button type="button" role="menuitem" onClick={() => { const m = msgMenu.message; setMsgMenu(null); setEditingId(m.id); setEditText(m.content); }}>
              <span>Editar mensagem</span>
            </button>
          )}
          {(msgMenu.message.user_id === userId || Boolean(canModerateMessages) || parseResenxPayload(msgMenu.message.user_id, (msgMenu.message.content || '').trim())?.invokedBy?.id === userId) && (
            <>
              <div className="rc-context-separator" />
              <button type="button" role="menuitem" className="danger" onClick={() => { const m = msgMenu.message; setMsgMenu(null); onRequestDelete(m); }}>
                <span>Apagar mensagem</span>
              </button>
            </>
          )}
        </div>,
        document.body,
      )}
    </>
  );
});
