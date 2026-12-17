import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Avatar } from './components';
import type { Channel, Message } from './community';
import { Attachment } from './ChatExtras';
import { IcReaction, IcReply, IcSearch, IcSend } from './icons';
import { LinkEmbeds } from './LinkEmbeds';

const time = (ts: number) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Safe React inline markdown formatter: **bold**, *italic*, ~~strike~~, `code`, ```block```, and https:// links. */
function FormatText({ text }: { text: string }) {
  const parts = text.split(/(```[\s\S]*?```)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith('```') && part.endsWith('```') && part.length >= 6) {
          const code = part.slice(3, -3).replace(/^\n/, '');
          return <pre key={i} className="rc-code-block"><code>{code}</code></pre>;
        }
        return <span key={i}>{formatInline(part)}</span>;
      })}
    </>
  );
}

function formatInline(input: string): ReactNode[] {
  const regex = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|~~[^~\n]+~~|https?:\/\/[^\s<>"']+)/g;
  const nodes: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = regex.exec(input)) !== null) {
    if (match.index > last) nodes.push(input.slice(last, match.index));
    const token = match[0];
    if (token.startsWith('`')) {
      nodes.push(<code key={key++} className="rc-inline-code">{token.slice(1, -1)}</code>);
    } else if (token.startsWith('**')) {
      nodes.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*')) {
      nodes.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('~~')) {
      nodes.push(<del key={key++}>{token.slice(2, -2)}</del>);
    } else {
      nodes.push(
        <a key={key++} className="rc-chat-link" href={token} target="_blank" rel="noopener noreferrer">
          {token}
        </a>
      );
    }
    last = match.index + token.length;
  }
  if (last < input.length) nodes.push(input.slice(last));
  return nodes;
}

const QUICK_REACTS = ['👍', '😂', '🔥', '❤️', '💀'];

const DEEP_SCROLL_THRESHOLD = 320;
const savedChatScroll = new Map<string, number>();

export function ChatPanel({
  channel,
  userId,
  messages,
  hasMore,
  historyBusy,
  draft,
  sending,
  attachmentOpen,
  typingUsers,
  compact = false,
  searchOpen,
  avatarOf,
  welcomeHeader,
  composerPlaceholder,
  composerDisabledReason,
  onOlder,
  onDraftChange,
  onSend,
  onEdit,
  onRequestDelete,
  onToggleReaction,
  onChooseFile,
  onOpenEmoji,
  onTyping,
  onInspectAuthor,
  composerRef,
  selectionRef,
}: {
  channel: Channel | { id: string; name: string; type: 'text' } | null;
  userId: string;
  messages: Message[];
  hasMore: boolean;
  historyBusy: boolean;
  draft: string;
  sending: boolean;
  attachmentOpen: boolean;
  typingUsers: string[];
  compact?: boolean;
  searchOpen: boolean;
  avatarOf: (value: string, name: string) => string;
  welcomeHeader?: ReactNode;
  composerPlaceholder?: string;
  composerDisabledReason?: string;
  onOlder: () => void;
  onDraftChange: (v: string) => void;
  onSend: (e: FormEvent, replyToId?: number | null) => void;
  onEdit: (id: number, content: string) => Promise<void>;
  onRequestDelete: (m: Message) => void;
  onToggleReaction: (id: number, emoji: string) => void;
  onChooseFile: (files: FileList | null) => void;
  onOpenEmoji: () => void;
  onTyping: () => void;
  onInspectAuthor: (userId: string, rect?: { x: number; y: number }) => void;
  composerRef: React.RefObject<HTMLTextAreaElement>;
  selectionRef: React.MutableRefObject<{ start: number; end: number }>;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [reactPickerMsg, setReactPickerMsg] = useState<number | null>(null);
  const [selectedMsgId, setSelectedMsgId] = useState<number | null>(null);
  const [scrolledUp, setScrolledUp] = useState(false);
  const initialSettledRef = useRef(false);
  const pinnedToBottomRef = useRef(true);
  const firstMsgIdRef = useRef<number | null>(null);
  const lastMsgIdRef = useRef<number | null>(null);
  const scrollSnapshotRef = useRef({ height: 0, top: 0 });

  useEffect(() => {
    setSearch('');
    setEditingId(null);
    setReplyTo(null);
    setReactPickerMsg(null);
    setSelectedMsgId(null);
    initialSettledRef.current = false;
    firstMsgIdRef.current = null;
    lastMsgIdRef.current = null;
    scrollSnapshotRef.current = { height: 0, top: 0 };
    const savedDist = channel?.id ? (savedChatScroll.get(channel.id) ?? 0) : 0;
    const isDeep = savedDist > DEEP_SCROLL_THRESHOLD;
    pinnedToBottomRef.current = !isDeep;
    setScrolledUp(isDeep);
  }, [channel?.id]);

  // Keep pinned to bottom when images/embeds expand height after initial open
  useEffect(() => {
    const el = scrollRef.current;
    const inner = innerRef.current;
    if (!el || !inner || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (pinnedToBottomRef.current) {
        el.scrollTop = el.scrollHeight;
      }
      scrollSnapshotRef.current = { height: el.scrollHeight, top: el.scrollTop };
    });
    observer.observe(inner);
    return () => observer.disconnect();
  }, [channel?.id]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const firstId = messages[0]?.id ?? null;
    const lastId = messages[messages.length - 1]?.id ?? null;

    if (!initialSettledRef.current) {
      if (messages.length > 0) {
        const savedDist = channel?.id ? (savedChatScroll.get(channel.id) ?? 0) : 0;
        if (savedDist > DEEP_SCROLL_THRESHOLD) {
          el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight - savedDist);
          pinnedToBottomRef.current = false;
          setScrolledUp(true);
        } else {
          el.scrollTop = el.scrollHeight;
          pinnedToBottomRef.current = true;
          setScrolledUp(false);
        }
        requestAnimationFrame(() => {
          initialSettledRef.current = true;
          scrollSnapshotRef.current = { height: el.scrollHeight, top: el.scrollTop };
        });
      }
    } else if (firstId !== null && firstMsgIdRef.current !== null && firstId < firstMsgIdRef.current) {
      // Older history prepended: preserve current viewport position
      const delta = el.scrollHeight - scrollSnapshotRef.current.height;
      if (delta > 0) {
        el.scrollTop = scrollSnapshotRef.current.top + delta;
      }
    } else if (lastId !== null && lastMsgIdRef.current !== null && lastId > lastMsgIdRef.current) {
      const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      const isMine = messages[messages.length - 1]?.user_id === userId;
      if (distFromBottom < 180 || pinnedToBottomRef.current || isMine) {
        pinnedToBottomRef.current = true;
        if (channel?.id) savedChatScroll.delete(channel.id);
        requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }));
        setScrolledUp(false);
      } else {
        setScrolledUp(true);
      }
    }

    firstMsgIdRef.current = firstId;
    lastMsgIdRef.current = lastId;
    scrollSnapshotRef.current = { height: el.scrollHeight, top: el.scrollTop };
  }, [messages, channel?.id, userId]);

  if (!channel || channel.type !== 'text') {
    return <p className="rc-muted">Selecione um canal de texto para conversar.</p>;
  }

  const visibleMessages = search.trim()
    ? messages.filter(m =>
        m.content.toLowerCase().includes(search.trim().toLowerCase()) ||
        m.display_name.toLowerCase().includes(search.trim().toLowerCase())
      )
    : messages;

  function jumpToMessage(id: number) {
    const node = scrollRef.current?.querySelector(`[data-msg-id="${id}"]`);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      node.classList.add('flash-highlight');
      window.setTimeout(() => node.classList.remove('flash-highlight'), 1200);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (composerDisabledReason) return;
    const replyId = replyTo?.id ?? null;
    onSend(e, replyId);
    setReplyTo(null);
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
        className="rc-messages"
        ref={scrollRef}
        onScroll={() => {
          const el = scrollRef.current;
          if (!el) return;
          scrollSnapshotRef.current = { height: el.scrollHeight, top: el.scrollTop };
          const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
          pinnedToBottomRef.current = distFromBottom <= 80;
          if (channel?.id) {
            if (distFromBottom > DEEP_SCROLL_THRESHOLD) savedChatScroll.set(channel.id, distFromBottom);
            else savedChatScroll.delete(channel.id);
          }
          setScrolledUp(distFromBottom > 180);
          if (initialSettledRef.current && el.scrollTop < 48 && el.scrollHeight > el.clientHeight + 40 && hasMore && !historyBusy) {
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
              <div>#</div>
              <h1>Bem-vindo a #{channel.name}</h1>
              <p>O começo de uma boa resenha. Manda a primeira mensagem.</p>
            </div>
          )
        )}

        {visibleMessages.map((message, index) => {
          const previous = visibleMessages[index - 1];
          const same = !message.reply_to && previous?.user_id === message.user_id && message.created_at - previous.created_at < 300000;
          const msgDate = new Date(message.created_at).toLocaleDateString('pt-BR');
          const showDate = !previous || new Date(previous.created_at).toLocaleDateString('pt-BR') !== msgDate;
          const isSelected = selectedMsgId === message.id;
          return (
            <div key={message.id} data-msg-id={message.id}>
              {showDate && <div className="rc-date"><span>{msgDate}</span></div>}
              <article
                className={`rc-message ${same && !showDate ? 'grouped' : ''} ${isSelected ? 'is-selected' : ''}`}
                onClick={e => {
                  const t = e.target as HTMLElement;
                  if (t.closest('button, a, input, textarea, video, audio, img, form')) return;
                  setSelectedMsgId(prev => prev === message.id ? null : message.id);
                  if (reactPickerMsg && reactPickerMsg !== message.id) setReactPickerMsg(null);
                }}
              >
                {message.reply_to && (
                  <button type="button" className="rc-reply-quote" onClick={() => jumpToMessage(message.reply_to!.id)}>
                    <IcReply size={12} />
                    <strong>@{message.reply_to.display_name}</strong>
                    <span>{message.reply_to.content || 'Anexo'}</span>
                  </button>
                )}
                <div className="rc-message-row">
                  <div className="rc-message-avatar">
                    {!same || showDate ? (
                      <button
                        type="button"
                        className="rc-avatar-btn"
                        onClick={e => onInspectAuthor(message.user_id, { x: e.clientX, y: e.clientY })}
                        title={`Ver perfil de ${message.display_name}`}
                      >
                        <Avatar avatar={avatarOf(message.avatar, message.display_name)} size={compact ? 30 : 36} />
                      </button>
                    ) : <time>{time(message.created_at)}</time>}
                  </div>
                  <div className="rc-message-body">
                    {(!same || showDate) && (
                      <header>
                        <button
                          type="button"
                          className="rc-author-name"
                          title={`@${message.username}`}
                          onClick={e => onInspectAuthor(message.user_id, { x: e.clientX, y: e.clientY })}
                        >
                          {message.display_name}
                        </button>
                        {message.profile_tag && <span className="rc-msg-user-tag">{message.profile_tag}</span>}
                        <time dateTime={new Date(message.created_at).toISOString()}>{time(message.created_at)}</time>
                      </header>
                    )}
                    {editingId === message.id ? (
                      <form onSubmit={e => { e.preventDefault(); void onEdit(message.id, editText).then(() => setEditingId(null)); }}>
                        <input aria-label="Editar mensagem" value={editText} maxLength={4000} onChange={e => setEditText(e.target.value)} autoFocus />
                        <small>Enter para salvar · <button type="button" onClick={() => setEditingId(null)}>Cancelar</button></small>
                      </form>
                    ) : (
                      message.content && <p><FormatText text={message.content} />{message.edited_at && <small className="rc-edited"> (editada)</small>}</p>
                    )}
                    {editingId !== message.id && message.content && <LinkEmbeds text={message.content} />}
                    <Attachment message={message} />
                    {!!message.reactions?.length && (
                      <div className="rc-msg-reactions">
                        {message.reactions.map(rx => {
                          const mine = rx.users.includes(userId);
                          return (
                            <button
                              key={rx.emoji}
                              type="button"
                              className={`rc-rx-chip ${mine ? 'mine' : ''}`}
                              onClick={() => onToggleReaction(message.id, rx.emoji)}
                            >
                              <span>{rx.emoji}</span>
                              <b>{rx.count}</b>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="rc-message-actions">
                  {QUICK_REACTS.map(emoji => (
                    <button key={emoji} type="button" className="rc-act-emoji" title={`Reagir ${emoji}`} onClick={() => onToggleReaction(message.id, emoji)}>{emoji}</button>
                  ))}
                  <button type="button" title="Mais reações" onClick={() => setReactPickerMsg(p => p === message.id ? null : message.id)}><IcReaction size={13} /></button>
                  <button type="button" title="Responder" onClick={() => { setReplyTo(message); composerRef.current?.focus(); }}><IcReply size={13} /></button>
                  {message.user_id === userId && (
                    <>
                      <button type="button" aria-label="Editar mensagem" onClick={() => { setEditingId(message.id); setEditText(message.content); }}>Editar</button>
                      <button type="button" aria-label="Apagar mensagem" onClick={() => onRequestDelete(message)}>Apagar</button>
                    </>
                  )}
                </div>

                {reactPickerMsg === message.id && (
                  <div className="rc-mini-rx-pop">
                    {['👍', '😂', '🔥', '❤️', '👏', '😮', '🎉', '💀', '🤣', '🤝', '⚡', '👀'].map(emoji => (
                      <button key={emoji} type="button" onClick={() => { onToggleReaction(message.id, emoji); setReactPickerMsg(null); }}>{emoji}</button>
                    ))}
                  </div>
                )}
              </article>
            </div>
          );
        })}
        {historyBusy && !messages.length && <p className="rc-muted">Carregando conversa…</p>}
        </div>
      </div>

      {scrolledUp && (
        <button
          type="button"
          className="rc-jump-bottom"
          onClick={() => {
            pinnedToBottomRef.current = true;
            if (channel?.id) savedChatScroll.delete(channel.id);
            scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
            setScrolledUp(false);
          }}
        >
          <span>Novas mensagens</span>
          <span className="rc-jump-arrow" aria-hidden="true">↓</span>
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
          <span><IcReply size={13} /> Respondendo a <strong>{replyTo.display_name}</strong>: <small>{replyTo.content || 'Anexo'}</small></span>
          <button type="button" aria-label="Cancelar resposta" onClick={() => setReplyTo(null)}>×</button>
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
          disabled={sending || !!composerDisabledReason}
          maxLength={4000}
          rows={1}
          onChange={e => { onDraftChange(e.target.value); if (e.target.value.trim()) onTyping(); }}
          onSelect={e => { selectionRef.current = { start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd }; }}
          onPaste={e => { if (e.clipboardData.files.length && !composerDisabledReason) { e.preventDefault(); onChooseFile(e.clipboardData.files); } }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); handleSubmit(e); } }}
        />
        <button type="button" aria-label="Escolher emoji" title="Emojis" disabled={sending || !!composerDisabledReason} onClick={() => { const input = composerRef.current; selectionRef.current = { start: input?.selectionStart ?? draft.length, end: input?.selectionEnd ?? draft.length }; onOpenEmoji(); }}>☺</button>
        <button aria-label={attachmentOpen ? undefined : 'Enviar mensagem'} title="Enviar mensagem" disabled={(!draft.trim() && !attachmentOpen) || sending || !!composerDisabledReason}>{sending ? '…' : <IcSend size={18} />}</button>
      </form>
      {!compact && <div className="rc-composer-hint">Enter envia · **negrito**, *itálico*, `código` · Arraste ou cole um arquivo</div>}
    </>
  );
}
