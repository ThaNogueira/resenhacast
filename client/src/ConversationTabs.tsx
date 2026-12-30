import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from './components';
import type { Community, Detail, DmThread, FriendEntry } from './community';
import { IcClose, IcPin, IcPlus, IcSearch, IcUsers, IcVolume } from './icons';
import { RezenhexLogo } from './Rezenhex';

export type TabTarget =
  | { kind: 'home' }
  | { kind: 'friends' }
  | { kind: 'channel'; serverId: string; channelId: string; label: string; channelType: 'text' | 'voice'; serverName: string; icon?: string }
  | { kind: 'dm'; threadId: string; userId: string; label: string; avatar?: string };

export interface ConversationTab {
  id: string;
  pinned?: boolean;
  target: TabTarget;
}

export function describeTarget(target: TabTarget): string {
  if (target.kind === 'home') return 'Início';
  if (target.kind === 'friends') return 'Amigos';
  if (target.kind === 'dm') return target.label;
  if (target.channelType === 'text') return target.icon ? `#${target.label}` : target.label;
  return target.label;
}

export function targetKey(target: TabTarget): string {
  if (target.kind === 'channel') return `channel:${target.channelId}`;
  if (target.kind === 'dm') return `dm:${target.threadId}`;
  return target.kind;
}

export const ConversationTabs = memo(function ConversationTabs({
  tabs,
  activeTabId,
  unreadChannels,
  unreadDms,
  mentionChannels,
  servers,
  serverDetails,
  dmThreads,
  friends,
  switcherOpen,
  onSetSwitcherOpen,
  onActivateTab,
  onCloseTab,
  onOpenNewTab,
  avatarOf,
  initials,
  showBrandTrigger,
  versionLabel,
  onOpenWhatsNew,
}: {
  tabs: ConversationTab[];
  activeTabId: string;
  unreadChannels: Record<string, number>;
  unreadDms: Record<string, number>;
  mentionChannels?: Record<string, { count: number; serverId: string }>;
  servers: Community[];
  serverDetails: Record<string, Detail>;
  dmThreads: DmThread[];
  friends: FriendEntry[];
  switcherOpen: boolean;
  onSetSwitcherOpen: (open: boolean) => void;
  onActivateTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onOpenNewTab: (target: TabTarget | { kind: 'dm-user'; userId: string; label: string; avatar?: string }) => void;
  avatarOf: (value: string, name: string) => string;
  initials: (name: string) => string;
  showBrandTrigger?: boolean;
  versionLabel?: string;
  onOpenWhatsNew?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (switcherOpen) {
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [switcherOpen]);

  useEffect(() => {
    if (!switcherOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSetSwitcherOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [switcherOpen, onSetSwitcherOpen]);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: {
      key: string;
      title: string;
      subtitle: string;
      badge?: string;
      avatar?: string;
      icon?: string;
      symbol?: '#' | 'voice' | 'friends' | 'home';
      action: () => void;
    }[] = [];

    list.push({
      key: 'home',
      title: 'Início',
      subtitle: 'Hub de servidores e atividade',
      symbol: 'home',
      action: () => onOpenNewTab({ kind: 'home' }),
    });
    list.push({
      key: 'friends',
      title: 'Amigos',
      subtitle: 'Lista de amigos e solicitações',
      symbol: 'friends',
      action: () => onOpenNewTab({ kind: 'friends' }),
    });

    const dmPeerIds = new Set<string>();
    for (const thread of dmThreads) {
      dmPeerIds.add(thread.peer.id);
      const dmUnread = unreadDms[thread.id] || 0;
      list.push({
        key: `dm-${thread.id}`,
        title: thread.peer.display_name,
        subtitle: `@${thread.peer.username} · Mensagem direta`,
        avatar: avatarOf(thread.peer.avatar, thread.peer.display_name),
        badge: dmUnread > 0 ? `${dmUnread} nova(s)` : thread.peer.online ? 'Online' : undefined,
        action: () => onOpenNewTab({
          kind: 'dm',
          threadId: thread.id,
          userId: thread.peer.id,
          label: thread.peer.display_name,
          avatar: thread.peer.avatar,
        }),
      });
    }

    for (const friend of friends) {
      if (dmPeerIds.has(friend.id)) continue;
      list.push({
        key: `friend-${friend.id}`,
        title: friend.display_name,
        subtitle: `@${friend.username} · Iniciar DM`,
        avatar: avatarOf(friend.avatar, friend.display_name),
        badge: friend.online ? 'Online' : undefined,
        action: () => onOpenNewTab({
          kind: 'dm-user',
          userId: friend.id,
          label: friend.display_name,
          avatar: friend.avatar,
        }),
      });
    }

    for (const srv of servers) {
      const det = serverDetails[srv.id];
      if (!det) continue;
      for (const ch of det.channels) {
        const mentionsCount = mentionChannels?.[ch.id]?.count || 0;
        const unreadCount = unreadChannels[ch.id] || 0;
        list.push({
          key: `ch-${ch.id}`,
          title: ch.type === 'text' ? `# ${ch.name}` : ch.name,
          subtitle: `${srv.name} · ${ch.type === 'text' ? 'Canal de texto' : 'Canal de voz'}`,
          icon: srv.icon || undefined,
          symbol: ch.type === 'text' ? '#' : 'voice',
          badge: mentionsCount > 0 ? `@${mentionsCount}` : unreadCount > 0 ? `${unreadCount} não lida(s)` : undefined,
          action: () => onOpenNewTab({
            kind: 'channel',
            serverId: srv.id,
            channelId: ch.id,
            label: ch.name,
            channelType: ch.type,
            serverName: srv.name,
            icon: srv.icon,
          }),
        });
      }
    }

    if (!q) {
      const prioritized = [...list].sort((a, b) => Number(Boolean(b.badge)) - Number(Boolean(a.badge)));
      return prioritized.slice(0, 18);
    }
    return list.filter(item =>
      item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q)
    ).slice(0, 24);
  }, [query, dmThreads, friends, servers, serverDetails, unreadChannels, mentionChannels, unreadDms, avatarOf, onOpenNewTab]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, candidates.length]);

  return (
    <>
      <div className="rc-tab-bar" role="tablist" aria-label="Abas de conversas">
        {showBrandTrigger && onOpenWhatsNew && (
          <button
            type="button"
            className="rc-tab-brand-btn"
            title={`Novidades do ResenhaCast v${versionLabel || ''}`}
            aria-label={`Ver novidades da versão ${versionLabel || ''}`}
            onClick={onOpenWhatsNew}
          >
            <RezenhexLogo size={15} variant="mark" />
            <span>ResenhaCast</span>
            {versionLabel && <b className="rc-tab-brand-ver">v{versionLabel}</b>}
          </button>
        )}
        <button
          type="button"
          className="rc-tab-jump"
          title="Abrir conversa em nova aba"
          aria-label="Abrir conversa em nova aba"
          onClick={() => onSetSwitcherOpen(!switcherOpen)}
        >
          <IcSearch size={13} />
        </button>

        <div className="rc-tab-strip">
          {tabs.map(tab => {
            const active = tab.id === activeTabId;
            const mentions = tab.target.kind === 'channel'
              ? (mentionChannels?.[tab.target.channelId]?.count || 0)
              : 0;
            const unread = tab.target.kind === 'channel'
              ? (unreadChannels[tab.target.channelId] || 0)
              : tab.target.kind === 'dm'
              ? (unreadDms[tab.target.threadId] || 0)
              : 0;
            const label = describeTarget(tab.target);

            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={active}
                className={`rc-tab-item ${active ? 'active' : ''} ${tab.pinned ? 'pinned' : ''}`}
                onAuxClick={e => {
                  if (e.button === 1 && !tab.pinned) {
                    e.preventDefault();
                    onCloseTab(tab.id);
                  }
                }}
              >
                <button
                  type="button"
                  className="rc-tab-select"
                  title={tab.pinned ? `${label} (Aba padrão fixa)` : label}
                  onClick={() => onActivateTab(tab.id)}
                >
                  <span className="rc-tab-icon">
                    {tab.target.kind === 'home' ? (
                      <RezenhexLogo size={14} />
                    ) : tab.target.kind === 'friends' ? (
                      <IcUsers size={13} />
                    ) : tab.target.kind === 'dm' ? (
                      <Avatar avatar={avatarOf(tab.target.avatar || '', tab.target.label)} size={16} />
                    ) : tab.target.icon ? (
                      <img src={tab.target.icon} alt="" />
                    ) : tab.target.channelType === 'voice' ? (
                      <IcVolume size={13} />
                    ) : (
                      <span className="rc-tab-hash">#</span>
                    )}
                  </span>
                  <span className="rc-tab-label">{label}</span>
                  {tab.pinned && (
                    <span className="rc-tab-pin" title="Aba principal fixa">
                      <IcPin size={11} />
                    </span>
                  )}
                  {!active && mentions > 0 ? (
                    <span className="rc-tab-unread is-mention" title={`${mentions} ${mentions === 1 ? 'menção' : 'menções'}`}>{mentions > 99 ? '99+' : mentions}</span>
                  ) : !active && unread > 0 && (
                    <span className="rc-tab-unread">{unread > 99 ? '99+' : unread}</span>
                  )}
                </button>

                {!tab.pinned && (
                  <button
                    type="button"
                    className="rc-tab-close"
                    title="Fechar aba"
                    aria-label={`Fechar aba ${label}`}
                    onClick={e => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                  >
                    <IcClose size={11} />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            className="rc-tab-add"
            title="Nova aba"
            aria-label="Nova aba"
            onClick={() => onSetSwitcherOpen(true)}
          >
            <IcPlus size={14} />
          </button>
        </div>
      </div>

      {switcherOpen && (
        <div className="rc-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onSetSwitcherOpen(false); }}>
          <div className="rc-dialog rc-tab-switcher" role="dialog" aria-modal="true" aria-label="Navegação rápida">
            <header>
              <h2>Navegação rápida <small className="rc-kbd-hint">Ctrl+K</small></h2>
              <button type="button" className="rc-icon" aria-label="Fechar" onClick={() => onSetSwitcherOpen(false)}>
                <IcClose size={16} />
              </button>
            </header>
            <div className="rc-switcher-search">
              <IcSearch size={15} />
              <input
                ref={inputRef}
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Buscar canal, servidor, DM ou amigo…"
                aria-label="Buscar conversa para navegação rápida"
                onKeyDown={e => {
                  if (e.key === 'ArrowDown' && candidates.length) {
                    e.preventDefault();
                    setSelectedIndex(i => (i + 1) % candidates.length);
                  } else if (e.key === 'ArrowUp' && candidates.length) {
                    e.preventDefault();
                    setSelectedIndex(i => (i - 1 + candidates.length) % candidates.length);
                  } else if (e.key === 'Enter' && candidates.length) {
                    e.preventDefault();
                    const chosen = candidates[selectedIndex] || candidates[0];
                    if (chosen) { chosen.action(); onSetSwitcherOpen(false); }
                  }
                }}
              />
            </div>
            <div className="rc-switcher-list">
              {candidates.length ? candidates.map((item, idx) => (
                <button
                  key={item.key}
                  type="button"
                  className={`rc-switcher-row ${idx === selectedIndex ? 'active' : ''}`}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.action();
                    onSetSwitcherOpen(false);
                  }}
                >
                  <span className="rc-switcher-art">
                    {item.avatar ? (
                      <Avatar avatar={item.avatar} size={28} />
                    ) : item.icon ? (
                      <img src={item.icon} alt="" />
                    ) : item.symbol === 'home' ? (
                      <RezenhexLogo size={18} />
                    ) : item.symbol === 'friends' ? (
                      <IcUsers size={16} />
                    ) : item.symbol === 'voice' ? (
                      <IcVolume size={16} />
                    ) : (
                      <span>{initials(item.title.replace(/^#\s*/, '')) || '#'}</span>
                    )}
                  </span>
                  <span className="rc-switcher-meta">
                    <strong>{item.title}</strong>
                    <small>{item.subtitle}</small>
                  </span>
                  {item.badge && <span className="rc-switcher-badge">{item.badge}</span>}
                </button>
              )) : (
                <p className="rc-muted">Nenhuma conversa encontrada.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
});
