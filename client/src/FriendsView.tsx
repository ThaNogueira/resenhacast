import { useState, type FormEvent } from 'react';
import { Avatar } from './components';
import { AvatarWithCosmetics, NameplateBackdrop, StyledDisplayName } from './cosmetics';
import { MusicLine } from './MusicViews';
import { InlineGameStatus } from './GamePresenceViews';
import { RezenhexLogo } from './Rezenhex';
import type { FriendsState } from './community';
import { IcBan, IcChat, IcClose, IcSearch, IcUser, IcUserCheck, IcUserPlus } from './icons';

type FriendsTab = 'online' | 'all' | 'pending' | 'blocked' | 'add';

export function FriendsView({
  friendsState,
  avatarOf,
  onSendRequest,
  onAcceptRequest,
  onRemoveFriend,
  onBlockUser,
  onUnblockUser,
  onOpenDm,
  onOpenDmNewTab,
  onOpenProfile,
}: {
  friendsState: FriendsState;
  avatarOf: (value: string, name: string) => string;
  onSendRequest: (username: string) => Promise<void>;
  onAcceptRequest: (userId: string) => Promise<void>;
  onRemoveFriend: (userId: string) => Promise<void>;
  onBlockUser: (userId: string) => Promise<void>;
  onUnblockUser: (userId: string) => Promise<void>;
  onOpenDm: (userId: string, label: string, avatar?: string) => void;
  onOpenDmNewTab: (userId: string, label: string, avatar?: string) => void;
  onOpenProfile: (userId: string) => void;
}) {
  const [tab, setTab] = useState<FriendsTab>('online');
  const [search, setSearch] = useState('');
  const [usernameInput, setUsernameInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const onlineFriends = friendsState.friends.filter(f => f.online);
  const pendingCount = friendsState.incoming.length + friendsState.outgoing.length;
  const q = search.trim().toLowerCase();
  const visibleFriends = (tab === 'online' ? onlineFriends : friendsState.friends).filter(
    f => !q || f.display_name.toLowerCase().includes(q) || f.username.toLowerCase().includes(q)
  );

  async function submitAdd(e: FormEvent) {
    e.preventDefault();
    const target = usernameInput.trim();
    if (!target || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onSendRequest(target);
      setUsernameInput('');
      setFeedback({ kind: 'ok', text: `Solicitação enviada para ${target.replace(/^@/, '')}.` });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Não foi possível enviar solicitação.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rc-friends-view">
      <div className="rc-friends-bar">
        <div className="rc-friends-pills" role="tablist" aria-label="Filtros de amigos">
          <button type="button" className={tab === 'online' ? 'active' : ''} onClick={() => setTab('online')}>
            Disponível ({onlineFriends.length})
          </button>
          <button type="button" className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}>
            Todos ({friendsState.friends.length})
          </button>
          <button type="button" className={tab === 'pending' ? 'active' : ''} onClick={() => setTab('pending')}>
            Pendente {pendingCount > 0 && <span className="rc-unread-badge">{pendingCount}</span>}
          </button>
          <button type="button" className={tab === 'blocked' ? 'active' : ''} onClick={() => setTab('blocked')}>
            Bloqueados ({friendsState.blocked.length})
          </button>
        </div>
        <button type="button" className={`rc-friends-add-cta ${tab === 'add' ? 'active' : ''}`} onClick={() => { setTab('add'); setFeedback(null); }}>
          <IcUserPlus size={14} /> Adicionar amigo
        </button>
      </div>

      {tab === 'add' ? (
        <div className="rc-friends-add-card">
          <h2>Adicionar amigo</h2>
          <p>Digite o nome de usuário (@username) de quem você quer adicionar no ResenhaCast.</p>
          <form onSubmit={submitAdd} className="rc-friends-add-form">
            <input
              value={usernameInput}
              onChange={e => setUsernameInput(e.target.value)}
              placeholder="ex: tony_duck"
              aria-label="Nome de usuário para adicionar como amigo"
              maxLength={32}
              autoFocus
            />
            <button className="rc-primary" disabled={busy || !usernameInput.trim()}>
              {busy ? 'Enviando…' : 'Enviar pedido de amizade'}
            </button>
          </form>
          {feedback && (
            <p className={`rc-friends-feedback ${feedback.kind === 'err' ? 'error' : 'ok'}`}>{feedback.text}</p>
          )}
        </div>
      ) : (
        <>
          {(tab === 'online' || tab === 'all') && (
            <div className="rc-friends-search">
              <IcSearch size={15} />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar amigo por nome ou @username…" aria-label="Buscar amigos" />
              {search && <button type="button" aria-label="Limpar busca" onClick={() => setSearch('')}><IcClose size={13} /></button>}
            </div>
          )}

          {(tab === 'online' || tab === 'all') && (
            <div className="rc-friends-list">
              <header className="rc-friends-count">
                {tab === 'online' ? `DISPONÍVEIS — ${visibleFriends.length}` : `TODOS OS AMIGOS — ${visibleFriends.length}`}
              </header>
              {visibleFriends.length ? visibleFriends.map(friend => (
                <div className={`rc-friend-row ${friend.cosmetics?.nameplate ? 'rc-has-nameplate' : ''}`} key={friend.id}>
                  <NameplateBackdrop nameplate={friend.cosmetics?.nameplate} />
                  <button
                    type="button"
                    className="rc-friend-main"
                    onClick={() => onOpenDm(friend.id, friend.display_name, friend.avatar)}
                    onAuxClick={e => {
                      if (e.button === 1) {
                        e.preventDefault();
                        onOpenDmNewTab(friend.id, friend.display_name, friend.avatar);
                      }
                    }}
                  >
                    <AvatarWithCosmetics
                      avatar={avatarOf(friend.avatar, friend.display_name)}
                      name={friend.display_name}
                      size={38}
                      cosmetics={friend.cosmetics}
                      presenceStatus={friend.presence_status ?? (friend.online ? 'online' : 'offline')}
                      showPresence
                      dotCutout="var(--bg-panel)"
                    />
                    <span className="rc-friend-meta">
                      <strong>
                        <StyledDisplayName name={friend.display_name} cosmetics={friend.cosmetics} />
                        {friend.profile_tag && <span className="rc-msg-user-tag">{friend.profile_tag}</span>}
                        <small className="rc-friend-handle">@{friend.username}</small>
                      </strong>
                      {friend.activity ? (
                        <small className="rc-sub-has-game">
                          <InlineGameStatus activity={friend.activity} hasExtraStatus={Boolean(friend.custom_status)} />
                        </small>
                      ) : (
                        <MusicLine id={friend.id}><small>{friend.custom_status || (friend.online ? 'Disponível' : 'Offline')}</small></MusicLine>
                      )}
                    </span>
                  </button>
                  <div className="rc-friend-actions">
                    <button
                      type="button"
                      className="rc-icon"
                      title="Mensagem (clique do meio abre em nova aba)"
                      aria-label={`Conversar com ${friend.display_name}`}
                      onClick={() => onOpenDm(friend.id, friend.display_name, friend.avatar)}
                      onAuxClick={e => {
                        if (e.button === 1) {
                          e.preventDefault();
                          onOpenDmNewTab(friend.id, friend.display_name, friend.avatar);
                        }
                      }}
                    >
                      <IcChat size={15} />
                    </button>
                    <button type="button" className="rc-icon" title="Ver perfil completo" aria-label={`Ver perfil de ${friend.display_name}`} onClick={() => onOpenProfile(friend.id)}>
                      <IcUser size={15} />
                    </button>
                    <button type="button" className="rc-icon danger" title="Desfazer amizade" aria-label={`Desfazer amizade com ${friend.display_name}`} onClick={() => void onRemoveFriend(friend.id)}>
                      <IcClose size={15} />
                    </button>
                    <button type="button" className="rc-icon danger" title="Bloquear" aria-label={`Bloquear ${friend.display_name}`} onClick={() => void onBlockUser(friend.id)}>
                      <IcBan size={15} />
                    </button>
                  </div>
                </div>
              )) : (
                <div className="rc-friends-empty">
                  <RezenhexLogo size={58} variant={tab === 'online' ? 'online' : 'mascot'} />
                  <p>{tab === 'online' ? 'Nenhum amigo online no momento.' : 'Você ainda não adicionou amigos por aqui.'}</p>
                  <button type="button" className="rc-secondary" onClick={() => setTab('add')}>Adicionar amigo</button>
                </div>
              )}
            </div>
          )}

          {tab === 'pending' && (
            <div className="rc-friends-list">
              <header className="rc-friends-count">RECEBIDAS — {friendsState.incoming.length}</header>
              {friendsState.incoming.map(req => (
                <div className="rc-friend-row" key={`in-${req.id}`}>
                  <button type="button" className="rc-friend-main" onClick={() => onOpenProfile(req.id)}>
                    <AvatarWithCosmetics avatar={avatarOf(req.avatar, req.display_name)} name={req.display_name} size={38} cosmetics={req.cosmetics} />
                    <span className="rc-friend-meta">
                      <strong><StyledDisplayName name={req.display_name} cosmetics={req.cosmetics} /> <small className="rc-friend-handle">@{req.username}</small></strong>
                      <small>Pedido de amizade recebido</small>
                    </span>
                  </button>
                  <div className="rc-friend-actions">
                    <button type="button" className="rc-primary rc-btn-xs" onClick={() => void onAcceptRequest(req.id)}>
                      <IcUserCheck size={14} /> Aceitar
                    </button>
                    <button type="button" className="rc-icon danger" title="Recusar" aria-label="Recusar solicitação" onClick={() => void onRemoveFriend(req.id)}>
                      <IcClose size={15} />
                    </button>
                  </div>
                </div>
              ))}
              <header className="rc-friends-count">ENVIADAS — {friendsState.outgoing.length}</header>
              {friendsState.outgoing.map(req => (
                <div className="rc-friend-row" key={`out-${req.id}`}>
                  <button type="button" className="rc-friend-main" onClick={() => onOpenProfile(req.id)}>
                    <AvatarWithCosmetics avatar={avatarOf(req.avatar, req.display_name)} name={req.display_name} size={38} cosmetics={req.cosmetics} />
                    <span className="rc-friend-meta">
                      <strong><StyledDisplayName name={req.display_name} cosmetics={req.cosmetics} /> <small className="rc-friend-handle">@{req.username}</small></strong>
                      <small>Pedido enviado · aguardando resposta</small>
                    </span>
                  </button>
                  <div className="rc-friend-actions">
                    <button type="button" className="rc-icon danger" title="Cancelar pedido" aria-label="Cancelar pedido" onClick={() => void onRemoveFriend(req.id)}>
                      <IcClose size={15} />
                    </button>
                  </div>
                </div>
              ))}
              {!pendingCount && (
                <div className="rc-friends-empty"><RezenhexLogo size={54} variant="notification" /><p>Nenhuma solicitação pendente.</p></div>
              )}
            </div>
          )}

          {tab === 'blocked' && (
            <div className="rc-friends-list">
              <header className="rc-friends-count">BLOQUEADOS — {friendsState.blocked.length}</header>
              {friendsState.blocked.length ? friendsState.blocked.map(u => (
                <div className="rc-friend-row" key={`blk-${u.id}`}>
                  <div className="rc-friend-main">
                    <Avatar avatar={avatarOf(u.avatar, u.display_name)} size={38} />
                    <span className="rc-friend-meta">
                      <strong>{u.display_name} <small className="rc-friend-handle">@{u.username}</small></strong>
                      <small>Usuário bloqueado</small>
                    </span>
                  </div>
                  <div className="rc-friend-actions">
                    <button type="button" className="rc-secondary rc-btn-xs" onClick={() => void onUnblockUser(u.id)}>Desbloquear</button>
                  </div>
                </div>
              )) : (
                <div className="rc-friends-empty"><RezenhexLogo size={54} variant="mascot" /><p>Nenhum usuário bloqueado.</p></div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
