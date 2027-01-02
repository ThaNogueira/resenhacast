import { useContext, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { ServerTagBadge, UserPopup, VolumeDuo, type PeerAudioPrefs } from './components';
import { api, type Community, type RelationshipStatus, type User, type UserProfileData, type Voice } from './community';
import { animatedById } from './animatedProfiles';
import { AvatarWithCosmetics, ProfileEffectLayer, StyledDisplayName } from './cosmetics';
import {
  IcBan, IcChat, IcClose, IcCopy, IcEdit, IcKick, IcLink, IcMore, IcUser, IcUserCheck, IcUserPlus,
} from './icons';
import {
  avatarFromFile, BANNER_PRESETS, bannerBackground, bannerFromFile, computeProfileBadges,
  formatPtDate, PROFILE_COLOR_PRESETS, profileThemeStyle, uploadUserMedia,
} from './profile';
import { GifBrowserPanel } from './ExpressionPicker';
import { RezenhexLogo } from './Rezenhex';
import { CartinhaBrandIcon, CartinhaMiniCard, CartinhaProfilePanel } from './CartinhaViews';
import { LiveMusic, MusicCard } from './MusicViews';
import { GameActivityCard, InlineGameStatus, LiveGames } from './GamePresenceViews';

function ProfileBadges({
  profileTag,
  role,
  ownedServerCount,
  inVoice,
  createdAt,
}: {
  profileTag?: string;
  role?: 'owner' | 'member';
  ownedServerCount?: number;
  inVoice?: boolean;
  createdAt?: number;
}) {
  const badges = computeProfileBadges({ profileTag, role, ownedServerCount, inVoice, createdAt });
  if (!badges.length) return null;
  return (
    <div className="rc-badge-row" aria-label="Tags e insígnias">
      {badges.map(b => (
        <span key={b.id} className={`rc-profile-badge tone-${b.tone}`} title={b.title}>
          {b.label}
        </span>
      ))}
    </div>
  );
}

function FriendshipButton({
  status,
  onAdd,
  onAccept,
  onRemove,
  compact = false,
}: {
  status: RelationshipStatus;
  onAdd: () => void;
  onAccept: () => void;
  onRemove: () => void;
  compact?: boolean;
}) {
  if (status === 'self' || status === 'blocked_by_me' || status === 'blocked_me') return null;
  if (status === 'friends') {
    return (
      <button type="button" className="rc-p-action-btn is-friend" title="Amigo · Clique para desfazer amizade" onClick={onRemove}>
        <IcUserCheck size={15} />
        {!compact && <span>Amigo</span>}
      </button>
    );
  }
  if (status === 'pending_incoming') {
    return (
      <button type="button" className="rc-p-action-btn is-accept" title="Aceitar solicitação de amizade" onClick={onAccept}>
        <IcUserCheck size={15} />
        {!compact && <span>Aceitar</span>}
      </button>
    );
  }
  if (status === 'pending_outgoing') {
    return (
      <button type="button" className="rc-p-action-btn is-pending" title="Solicitação enviada · Clique para cancelar" onClick={onRemove}>
        <IcUserPlus size={15} />
        {!compact && <span>Solicitado</span>}
      </button>
    );
  }
  return (
    <button type="button" className="rc-p-action-btn" title="Adicionar amigo" onClick={onAdd}>
      <IcUserPlus size={15} />
      {!compact && <span>Adicionar</span>}
    </button>
  );
}

export function MiniProfilePopover({
  targetUserId,
  seedUser,
  anchor,
  meId,
  serverRole,
  voicePeer,
  personPrefs,
  hasScreenAudio,
  avatarOf,
  onChangePeerAudio,
  onOpenFullProfile,
  onOpenEditProfile,
  onQuickMessage,
  onFriendAction,
  onClose,
}: {
  targetUserId: string;
  seedUser?: Partial<User> & { online?: boolean; role?: 'owner' | 'member' };
  anchor: { x: number; y: number };
  meId: string;
  serverRole?: 'owner' | 'member';
  voicePeer?: Voice;
  personPrefs?: PeerAudioPrefs;
  hasScreenAudio: boolean;
  avatarOf: (value: string, name: string) => string;
  onChangePeerAudio?: (patch: Partial<PeerAudioPrefs>) => void;
  onOpenFullProfile: (userId: string, initialTab?: 'activity' | 'cartinha' | 'friends' | 'servers') => void;
  onOpenEditProfile: () => void;
  onQuickMessage: (userId: string, text: string) => Promise<void>;
  onFriendAction: (action: 'add' | 'accept' | 'remove', userId: string) => Promise<void>;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [quickDm, setQuickDm] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedUser, setCopiedUser] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setProfile(null);
    api<UserProfileData>(`/users/${targetUserId}/profile?cartinha=open`)
      .then(data => { if (!cancelled) setProfile(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [targetUserId]);

  const activity = useContext(LiveGames).get(targetUserId);
  const u = profile?.user || seedUser;
  const displayName = u?.display_name || 'Usuário';
  const username = u?.username || '';
  const isSelf = targetUserId === meId;
  const rel = profile?.relationship.status || (isSelf ? 'self' : 'none');
  const styleVars = profileThemeStyle(u?.profile_color, u?.cosmetics?.profile_color_b, u?.cosmetics?.profile_surface) as CSSProperties | undefined;
  const effPresence = u?.presence_status ?? (u?.online ? 'online' : 'offline');

  function copyUsername() {
    if (!username) return;
    void navigator.clipboard.writeText(`@${username}`).then(() => {
      setCopiedUser(true);
      window.setTimeout(() => setCopiedUser(false), 1500);
    }).catch(() => {});
  }

  async function submitQuickDm(e: FormEvent) {
    e.preventDefault();
    const content = quickDm.trim();
    if (!content || sending) return;
    setSending(true);
    try {
      await onQuickMessage(targetUserId, content);
      setQuickDm('');
      onClose();
    } finally {
      setSending(false);
    }
  }

  return (
    <UserPopup x={anchor.x} y={anchor.y} onClose={onClose}>
      <div className="rc-mini-card" style={styleVars}>
        <ProfileEffectLayer effect={u?.cosmetics?.profile_effect} variant="mini" allowOverflow />
        <div className="rc-card-clip">
          <div className="rc-mini-banner" style={{ background: bannerBackground(u?.banner, u?.profile_color, u?.cosmetics?.profile_color_b) }}>
            <div className="rc-mini-banner-actions">
              {isSelf ? (
                <button type="button" className="rc-mini-pill-btn" title="Editar perfil" onClick={() => { onClose(); onOpenEditProfile(); }}>
                  <IcEdit size={13} /> Editar
                </button>
              ) : (
                <FriendshipButton
                  status={rel}
                  compact
                  onAdd={() => void onFriendAction('add', targetUserId).then(() => api<UserProfileData>(`/users/${targetUserId}/profile`).then(setProfile).catch(() => {}))}
                  onAccept={() => void onFriendAction('accept', targetUserId).then(() => api<UserProfileData>(`/users/${targetUserId}/profile`).then(setProfile).catch(() => {}))}
                  onRemove={() => void onFriendAction('remove', targetUserId).then(() => api<UserProfileData>(`/users/${targetUserId}/profile`).then(setProfile).catch(() => {}))}
                />
              )}
              <button type="button" className="rc-mini-pill-btn" title="Ver Perfil Completo" aria-label="Ver Perfil Completo" onClick={() => { onClose(); onOpenFullProfile(targetUserId, 'activity'); }}>
                <IcUser size={13} />
              </button>
            </div>
          </div>

          <div className="rc-mini-avatar-row">
            <div className="rc-mini-avatar-ring">
              <AvatarWithCosmetics
                avatar={avatarOf(u?.avatar || '', displayName)}
                name={displayName}
                size={66}
                speaking={voicePeer?.speaking}
                cosmetics={u?.cosmetics}
                presenceStatus={effPresence}
                showPresence
                dotCutout="var(--rc-p-surface, var(--bg-panel))"
              />
            </div>
            {u?.custom_status && (
              <div className="rc-status-bubble" title={u.custom_status}>
                {u.custom_status}
              </div>
            )}
          </div>

          <div className="rc-mini-body">
          <div className="rc-mini-name-block">
            <h3>
              <StyledDisplayName name={displayName} cosmetics={u?.cosmetics} />
              {u?.server_tag && <ServerTagBadge tag={u.server_tag} />}
            </h3>
            <p className="rc-mini-handle">
              <button type="button" className="rc-handle-copy" onClick={copyUsername} title="Copiar @username">
                @{username} {copiedUser && <em>Copiado ✓</em>}
              </button>
              {u?.pronouns && <> · <span>{u.pronouns}</span></>}
            </p>
            <ProfileBadges
              profileTag={u?.profile_tag}
              role={serverRole}
              ownedServerCount={profile?.owned_server_count}
              inVoice={!!voicePeer}
              createdAt={u?.created_at}
            />
          </div>

          {!profile && !seedUser ? (
            <div className="rc-skeleton-block" aria-hidden="true">
              <span className="rc-skeleton-line w80" />
              <span className="rc-skeleton-line w55" />
            </div>
          ) : null}

          {!isSelf && profile && (profile.mutual_friends.length > 0 || profile.mutual_servers.length > 0) && (
            <div className="rc-mutual-inline">
              {profile.mutual_friends.length > 0 && (
                <button type="button" className="rc-mutual-chip-btn" onClick={() => { onClose(); onOpenFullProfile(targetUserId, 'friends'); }}>
                  <span className="rc-avatar-stack">
                    {profile.mutual_friends.slice(0, 3).map(mf => (
                      <img key={mf.id} src={avatarOf(mf.avatar, mf.display_name)} alt="" />
                    ))}
                  </span>
                  <span>{profile.mutual_friends.length} {profile.mutual_friends.length === 1 ? 'amigo em comum' : 'amigos em comum'}</span>
                </button>
              )}
              {profile.mutual_friends.length > 0 && profile.mutual_servers.length > 0 && <span>·</span>}
              {profile.mutual_servers.length > 0 && (
                <button type="button" onClick={() => { onClose(); onOpenFullProfile(targetUserId, 'servers'); }}>
                  {profile.mutual_servers.length} servidor{profile.mutual_servers.length === 1 ? '' : 'es'} mútuo{profile.mutual_servers.length === 1 ? '' : 's'}
                </button>
              )}
            </div>
          )}

          {u?.bio && <p className="rc-mini-bio">{u.bio}</p>}

          <MusicCard id={targetUserId} />
          {activity && (
            <GameActivityCard activity={activity} />
          )}

          {profile?.cartinhaError && <p className="rc-muted">{profile.cartinhaError}</p>}
            {profile?.cartinha && (
            <CartinhaMiniCard profile={profile.cartinha} />
          )}

          {voicePeer && (
            <div className="rc-mini-activity-chip">
              <span className="rc-mini-activity-dot" />
              <div style={{ minWidth: 0, flex: 1 }}>
                <strong>Em chamada de voz</strong>
                <small>
                  {voicePeer.screen
                    ? (voicePeer.screenLabel ? `Transmitindo: ${voicePeer.screenLabel}` : 'Transmitindo tela ao vivo')
                    : voicePeer.cam ? 'Com câmera ligada' : voicePeer.deafened ? 'Áudio ensurdecido' : voicePeer.mic ? 'Microfone ativo' : 'Silenciado no canal'}
                </small>
              </div>
            </div>
          )}

          {u?.created_at ? (
            <div className="rc-mini-dates">
              <span>Membro desde {formatPtDate(u.created_at)}</span>
              {profile?.relationship.friends_since && (
                <span> · Amigos desde {formatPtDate(profile.relationship.friends_since)}</span>
              )}
            </div>
          ) : null}

          {voicePeer && !isSelf && personPrefs && onChangePeerAudio && (
            <div className="rc-mini-vol">
              <strong>Volume na chamada</strong>
              <VolumeDuo prefs={personPrefs} hasScreenAudio={hasScreenAudio} onChange={onChangePeerAudio} />
            </div>
          )}

          {isSelf ? (
            <button type="button" className="rc-secondary rc-mini-full-btn" onClick={() => { onClose(); onOpenEditProfile(); }}>
              Personalizar perfil
            </button>
          ) : rel !== 'blocked_by_me' && rel !== 'blocked_me' ? (
            <form onSubmit={submitQuickDm} className="rc-mini-dm-form">
              <input
                value={quickDm}
                onChange={e => setQuickDm(e.target.value)}
                placeholder={`Conversar com @${displayName}`}
                aria-label={`Enviar mensagem direta para ${displayName}`}
                maxLength={4000}
                disabled={sending}
              />
            </form>
          ) : null}
          </div>
        </div>
      </div>
    </UserPopup>
  );
}

export function DmProfileSidebar({
  userId,
  peerSeed,
  avatarOf,
  onOpenFullProfile,
  onFriendAction,
  onBlockToggle,
  onClose,
}: {
  userId: string;
  peerSeed: User & { online: boolean };
  avatarOf: (value: string, name: string) => string;
  onOpenFullProfile: (userId: string, initialTab?: 'activity' | 'cartinha' | 'friends' | 'servers') => void;
  onFriendAction: (action: 'add' | 'accept' | 'remove', userId: string) => Promise<void>;
  onBlockToggle: (userId: string, currentlyBlocked: boolean) => Promise<void>;
  onClose?: () => void;
}) {
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [noteText, setNoteText] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setProfile(null);
    api<UserProfileData>(`/users/${userId}/profile`)
      .then(data => {
        if (!cancelled) {
          setProfile(data);
          setNoteText(data.note || '');
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [userId]);

  const activity = useContext(LiveGames).get(userId);
  const u = profile?.user || peerSeed;
  const rel = profile?.relationship.status || 'none';
  const styleVars = profileThemeStyle(u.profile_color, u.cosmetics?.profile_color_b, u.cosmetics?.profile_surface) as CSSProperties | undefined;

  async function saveNote() {
    await api(`/users/${userId}/note`, 'PUT', { note: noteText });
    setNoteSaved(true);
    window.setTimeout(() => setNoteSaved(false), 1600);
  }

  return (
    <aside className="rc-dm-profile-panel" style={styleVars} aria-label={`Perfil de ${u.display_name}`}>
      <div className="rc-dm-p-scroll">
        <div className="rc-dm-p-content">
        <ProfileEffectLayer effect={u.cosmetics?.profile_effect} variant="dm" />
        <div className="rc-mini-banner tall" style={{ background: bannerBackground(u.banner, u.profile_color, u.cosmetics?.profile_color_b) }}>
          {onClose && (
            <button type="button" className="rc-mini-pill-btn rc-drawer-close-pill" title="Fechar perfil" aria-label="Fechar painel de perfil" onClick={onClose}>
              <IcClose size={13} />
            </button>
          )}
          <div className="rc-mini-banner-actions">
            <FriendshipButton
              status={rel}
              compact
              onAdd={() => void onFriendAction('add', userId).then(() => api<UserProfileData>(`/users/${userId}/profile`).then(setProfile).catch(() => {}))}
              onAccept={() => void onFriendAction('accept', userId).then(() => api<UserProfileData>(`/users/${userId}/profile`).then(setProfile).catch(() => {}))}
              onRemove={() => void onFriendAction('remove', userId).then(() => api<UserProfileData>(`/users/${userId}/profile`).then(setProfile).catch(() => {}))}
            />
            <button
              type="button"
              className="rc-mini-pill-btn"
              title={rel === 'blocked_by_me' ? 'Desbloquear' : 'Bloquear'}
              onClick={() => void onBlockToggle(userId, rel === 'blocked_by_me').then(() => api<UserProfileData>(`/users/${userId}/profile`).then(setProfile).catch(() => {}))}
            >
              <IcBan size={13} />
            </button>
          </div>
        </div>

        <div className="rc-mini-avatar-row">
          <div className="rc-mini-avatar-ring">
            <AvatarWithCosmetics
              avatar={avatarOf(u.avatar, u.display_name)}
              name={u.display_name}
              size={72}
              cosmetics={u.cosmetics}
              presenceStatus={u.presence_status ?? (u.online ? 'online' : 'offline')}
              showPresence
              dotCutout="var(--rc-p-surface, var(--bg-panel))"
            />
          </div>
          {u.custom_status && <div className="rc-status-bubble">{u.custom_status}</div>}
        </div>

        <div className="rc-dm-p-body">
          <h3>
            <StyledDisplayName name={u.display_name} cosmetics={u.cosmetics} />
            {u.server_tag && <ServerTagBadge tag={u.server_tag} />}
          </h3>
          <p className="rc-mini-handle">
            @{u.username}
            {u.pronouns && <> · <span>{u.pronouns}</span></>}
          </p>
          <ProfileBadges
            profileTag={u.profile_tag}
            ownedServerCount={profile?.owned_server_count}
            createdAt={u.created_at}
          />

          {profile && (profile.mutual_friends.length > 0 || profile.mutual_servers.length > 0) && (
            <div className="rc-mutual-inline">
              <button type="button" onClick={() => onOpenFullProfile(userId, 'friends')}>
                {profile.mutual_friends.length} amigo{profile.mutual_friends.length === 1 ? '' : 's'} mútuo{profile.mutual_friends.length === 1 ? '' : 's'}
              </button>
              <span>·</span>
              <button type="button" onClick={() => onOpenFullProfile(userId, 'servers')}>
                {profile.mutual_servers.length} servidor{profile.mutual_servers.length === 1 ? '' : 'es'} mútuo{profile.mutual_servers.length === 1 ? '' : 's'}
              </button>
            </div>
          )}

          <div className="rc-dm-p-section">
            {u.custom_status && <p className="rc-mini-status">{u.custom_status}</p>}
            <MusicCard id={userId} />
            {activity && <GameActivityCard activity={activity} />}
            <p className="rc-mini-bio">{u.bio || 'Sem descrição configurada.'}</p>
            {profile?.cartinhaError && <p className="rc-muted">{profile.cartinhaError}</p>}
            {profile?.cartinha && (
              <CartinhaMiniCard profile={profile.cartinha} />
            )}
          </div>

          <div className="rc-dm-p-section">
            <span className="rc-p-label">Membro desde</span>
            <p className="rc-p-date-row"><RezenhexLogo size={14} /> {formatPtDate(u.created_at)}</p>
            {profile?.relationship.friends_since && (
              <>
                <span className="rc-p-label" style={{ marginTop: 10 }}>Amigos desde</span>
                <p className="rc-p-date-row">{formatPtDate(profile.relationship.friends_since)}</p>
              </>
            )}
          </div>

          <div className="rc-dm-p-section">
            <span className="rc-p-label">Nota (visível apenas para você) {noteSaved && <b>Salvo ✓</b>}</span>
            <textarea
              className="rc-p-note"
              value={noteText}
              maxLength={250}
              rows={2}
              placeholder="Clique para adicionar uma nota"
              onChange={e => setNoteText(e.target.value)}
              onBlur={() => void saveNote()}
            />
          </div>
        </div>
        </div>
      </div>

      <footer className="rc-dm-p-footer">
        <button type="button" className="rc-secondary" onClick={() => onOpenFullProfile(userId, 'activity')}>
          Ver Perfil Completo
        </button>
      </footer>
    </aside>
  );
}

export function FullProfileModal({
  userId,
  initialTab = 'activity',
  meId,
  ownedServers,
  currentServerId,
  currentServerOwner,
  currentServerRole,
  voices,
  personPrefs,
  hasScreenAudio,
  avatarOf,
  initials,
  onChangePeerAudio,
  onOpenDm,
  onSelectServer,
  onOpenEditProfile,
  onFriendAction,
  onBlockToggle,
  onInviteToServer,
  onKickFromServer,
  onSwitchProfile,
  onNotice,
  onClose,
}: {
  userId: string;
  initialTab?: 'activity' | 'cartinha' | 'friends' | 'servers';
  meId: string;
  ownedServers: Community[];
  currentServerId?: string;
  currentServerOwner?: boolean;
  currentServerRole?: 'owner' | 'member';
  voices: Voice[];
  personPrefs?: PeerAudioPrefs;
  hasScreenAudio: boolean;
  avatarOf: (value: string, name: string) => string;
  initials: (name: string) => string;
  onChangePeerAudio?: (patch: Partial<PeerAudioPrefs>) => void;
  onOpenDm: (userId: string, label: string, avatar?: string) => void;
  onSelectServer: (serverId: string) => void;
  onOpenEditProfile: () => void;
  onFriendAction: (action: 'add' | 'accept' | 'remove', userId: string) => Promise<void>;
  onBlockToggle: (userId: string, currentlyBlocked: boolean) => Promise<void>;
  onInviteToServer: (server: Community, targetUserId: string, targetName: string) => Promise<void>;
  onKickFromServer?: (targetUserId: string) => Promise<void>;
  onSwitchProfile: (userId: string) => void;
  onNotice: (msg: string) => void;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [tab, setTab] = useState<'activity' | 'cartinha' | 'friends' | 'servers'>(initialTab);
  const [noteText, setNoteText] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);

  const reload = () => {
    api<UserProfileData>(`/users/${userId}/profile?cartinha=open`)
      .then(data => {
        setProfile(data);
        setNoteText(data.note || '');
      })
      .catch(() => {});
  };

  useEffect(() => {
    setTab(initialTab);
    setMoreOpen(false);
    setInviteOpen(false);
    reload();
  }, [userId, initialTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const games = useContext(LiveGames);
  const hasMusic = useContext(LiveMusic).has(userId);
  const activity = games.get(userId);
  const u = profile?.user;
  const isSelf = userId === meId;
  const rel = profile?.relationship.status || (isSelf ? 'self' : 'none');
  const activeVoice = voices.find(v => v.userId === userId);
  const styleVars = profileThemeStyle(u?.profile_color, u?.cosmetics?.profile_color_b, u?.cosmetics?.profile_surface) as CSSProperties | undefined;

  async function saveNote() {
    await api(`/users/${userId}/note`, 'PUT', { note: noteText });
    setNoteSaved(true);
    window.setTimeout(() => setNoteSaved(false), 1600);
  }

  return (
    <div className="rc-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="rc-full-profile-shell" style={styleVars}>
        {u && !animatedById.has(u.cosmetics?.profile_effect ?? "") && <ProfileEffectLayer effect={u.cosmetics?.profile_effect} variant="full" allowOverflow />}
        <div className="rc-full-profile" role="dialog" aria-modal="true" aria-label={u ? `Perfil de ${u.display_name}` : 'Perfil'}>
          <button type="button" className="rc-full-close rc-icon" aria-label="Fechar" onClick={onClose}>
            <IcClose size={16} />
          </button>

        {!u ? (
          <div className="rc-full-loading">Carregando perfil…</div>
        ) : (
          <div className="rc-full-grid">
            {/* Coluna esquerda */}
            <div className="rc-full-left">
              {animatedById.has(u.cosmetics?.profile_effect ?? "") && <ProfileEffectLayer effect={u.cosmetics?.profile_effect} variant="full" />}
              <div className="rc-full-banner" style={{ background: bannerBackground(u.banner, u.profile_color, u.cosmetics?.profile_color_b) }} />
              <div className="rc-mini-avatar-row full">
                <div className="rc-mini-avatar-ring lg">
                  <AvatarWithCosmetics
                    avatar={avatarOf(u.avatar, u.display_name)}
                    name={u.display_name}
                    size={86}
                    speaking={activeVoice?.speaking}
                    cosmetics={u.cosmetics}
                    presenceStatus={u.presence_status ?? (u.online ? 'online' : 'offline')}
                    showPresence
                    dotCutout="var(--rc-p-surface, var(--bg-panel))"
                  />
                </div>
                {u.custom_status && <div className="rc-status-bubble">{u.custom_status}</div>}
              </div>

              <div className="rc-full-identity">
                <h2>
                  <StyledDisplayName name={u.display_name} cosmetics={u.cosmetics} />
                  {u.server_tag && <ServerTagBadge tag={u.server_tag} />}
                </h2>
                <p className="rc-mini-handle">
                  @{u.username}
                  {u.pronouns && <> · <span>{u.pronouns}</span></>}
                </p>
                <ProfileBadges
                  profileTag={u.profile_tag}
                  role={currentServerRole}
                  ownedServerCount={profile.owned_server_count}
                  inVoice={!!activeVoice}
                  createdAt={u.created_at}
                />

                <div className="rc-full-actions">
                  {isSelf ? (
                    <button type="button" className="rc-primary" onClick={() => { onClose(); onOpenEditProfile(); }}>
                      <IcEdit size={15} /> Editar perfil
                    </button>
                  ) : (
                    <>
                      <button type="button" className="rc-primary" onClick={() => { onClose(); onOpenDm(u.id, u.display_name, u.avatar); }}>
                        <IcChat size={15} /> Mensagem
                      </button>
                      <FriendshipButton
                        status={rel}
                        onAdd={() => void onFriendAction('add', u.id).then(reload)}
                        onAccept={() => void onFriendAction('accept', u.id).then(reload)}
                        onRemove={() => void onFriendAction('remove', u.id).then(reload)}
                      />
                      {ownedServers.length > 0 && (
                        <div className="rc-pop-wrap">
                          <button type="button" className="rc-p-action-btn" title="Convidar para servidor" aria-label="Convidar para servidor" onClick={() => { setInviteOpen(v => !v); setMoreOpen(false); }}>
                            <IcLink size={15} />
                          </button>
                          {inviteOpen && (
                            <div className="rc-profile-menu">
                              <strong>Convidar para servidor</strong>
                              {ownedServers.map(srv => (
                                <button key={srv.id} type="button" onClick={() => { setInviteOpen(false); void onInviteToServer(srv, u.id, u.display_name); }}>
                                  {srv.name}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                      <div className="rc-pop-wrap">
                        <button type="button" className="rc-p-action-btn" title="Mais opções" aria-label="Mais opções" onClick={() => { setMoreOpen(v => !v); setInviteOpen(false); }}>
                          <IcMore size={15} />
                        </button>
                        {moreOpen && (
                          <div className="rc-profile-menu">
                            <button type="button" onClick={() => {
                              setMoreOpen(false);
                              void navigator.clipboard.writeText(`@${u.username}`).then(() => onNotice('Username copiado!'));
                            }}>
                              <IcCopy size={14} /> Copiar @username
                            </button>
                            <button type="button" className="danger" onClick={() => { setMoreOpen(false); void onBlockToggle(u.id, rel === 'blocked_by_me').then(reload); }}>
                              <IcBan size={14} /> {rel === 'blocked_by_me' ? 'Desbloquear' : 'Bloquear usuário'}
                            </button>
                            {currentServerOwner && currentServerId && onKickFromServer && (
                              <button type="button" className="danger" onClick={() => { setMoreOpen(false); void onKickFromServer(u.id).then(onClose); }}>
                                <IcKick size={14} /> Expulsar do servidor
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {u.custom_status && <div className="rc-mini-status">{u.custom_status}</div>}
                {u.bio && <p className="rc-full-bio">{u.bio}</p>}

                <div className="rc-full-meta-box">
                  <div>
                    <span className="rc-p-label">Membro desde</span>
                    <p className="rc-p-date-row"><RezenhexLogo size={15} /> {formatPtDate(u.created_at)}</p>
                  </div>
                  {profile.relationship.friends_since && (
                    <div>
                      <span className="rc-p-label">Amigos desde</span>
                      <p className="rc-p-date-row">{formatPtDate(profile.relationship.friends_since)}</p>
                    </div>
                  )}
                  {currentServerRole && (
                    <div>
                      <span className="rc-p-label">Cargo neste servidor</span>
                      <div className="rc-role-pill">
                        <i className={currentServerRole === 'owner' ? 'owner' : ''} />
                        {currentServerRole === 'owner' ? 'Owner' : 'Membro'}
                      </div>
                    </div>
                  )}
                  {!isSelf && (
                    <div>
                      <span className="rc-p-label">Nota (visível apenas para você) {noteSaved && <b>Salvo ✓</b>}</span>
                      <textarea
                        className="rc-p-note"
                        value={noteText}
                        maxLength={250}
                        rows={2}
                        placeholder="Clique para adicionar uma nota"
                        onChange={e => setNoteText(e.target.value)}
                        onBlur={() => void saveNote()}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Coluna direita (abas) */}
            <div className="rc-full-right">
              <div className="rc-full-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tab === 'activity'} className={tab === 'activity' ? 'active' : ''} onClick={() => setTab('activity')}>
                  Atividade
                </button>
                {profile.cartinha && (
                  <button type="button" role="tab" aria-selected={tab === 'cartinha'} className={tab === 'cartinha' ? 'active' : ''} onClick={() => setTab('cartinha')}>
                    <CartinhaBrandIcon size={13} /> Cartinha
                  </button>
                )}
                {!isSelf && (
                  <button type="button" role="tab" aria-selected={tab === 'friends'} className={tab === 'friends' ? 'active' : ''} onClick={() => setTab('friends')}>
                    {profile.mutual_friends.length} {profile.mutual_friends.length === 1 ? 'amigo mútuo' : 'amigos mútuos'}
                  </button>
                )}
                {!isSelf && (
                  <button type="button" role="tab" aria-selected={tab === 'servers'} className={tab === 'servers' ? 'active' : ''} onClick={() => setTab('servers')}>
                    {profile.mutual_servers.length} {profile.mutual_servers.length === 1 ? 'servidor mútuo' : 'servidores mútuos'}
                  </button>
                )}
              </div>

              <div className="rc-full-tab-body">
                {tab === 'activity' && (
                  <div className="rc-full-activity">
                    <MusicCard id={userId} />
                    {activity && (
                      <GameActivityCard activity={activity} large />
                    )}
                    {activeVoice ? (
                      <div className="rc-activity-card live">
                        <span className="rc-activity-kicker">● EM CHAMADA AGORA</span>
                        <strong>Conectado no canal de voz</strong>
                        <small>{activeVoice.screen ? 'Transmitindo tela ao vivo' : activeVoice.cam ? 'Com câmera ligada' : 'Conversando por voz'}</small>
                        {!isSelf && personPrefs && onChangePeerAudio && (
                          <div className="rc-mini-vol" style={{ marginTop: 12 }}>
                            <strong>Volume na chamada</strong>
                            <VolumeDuo prefs={personPrefs} hasScreenAudio={hasScreenAudio} onChange={onChangePeerAudio} />
                          </div>
                        )}
                      </div>
                    ) : u.custom_status ? (
                      <div className="rc-activity-card">
                        <span className="rc-activity-kicker">STATUS ATUAL</span>
                        <strong>{u.custom_status}</strong>
                        <small>Status definido por {u.display_name}</small>
                      </div>
                    ) : !profile.cartinha && !activity && !hasMusic ? (
                      <div className="rc-activity-empty">
                        <strong>{u.display_name} não tem nenhuma atividade para compartilhar aqui</strong>
                        <p>Quando abrir um jogo, entrar em call ou definir um status rápido, aparece aqui.</p>
                      </div>
                    ) : null}
                    {profile.cartinhaError && <p className="rc-muted">{profile.cartinhaError}</p>}
                    {profile.cartinha && (
                      <div>
                        <span className="rc-p-label">Conexão verificada · Cartinha</span>
                        <CartinhaMiniCard profile={profile.cartinha} />
                      </div>
                    )}
                    {!isSelf && (
                      <button type="button" className="rc-secondary" onClick={() => { onClose(); onOpenDm(u.id, u.display_name, u.avatar); }}>
                        <IcChat size={14} /> Enviar mensagem direta
                      </button>
                    )}
                  </div>
                )}

                {tab === 'cartinha' && profile.cartinha && (
                  <CartinhaProfilePanel profile={profile.cartinha} inTab />
                )}

                {tab === 'friends' && (
                  <div className="rc-mutual-list">
                    {profile.mutual_friends.length ? profile.mutual_friends.map(mf => (
                      <button key={mf.id} type="button" className="rc-mutual-item" onClick={() => onSwitchProfile(mf.id)}>
                        <AvatarWithCosmetics
                          avatar={avatarOf(mf.avatar, mf.display_name)}
                          name={mf.display_name}
                          size={36}
                          cosmetics={mf.cosmetics}
                          presenceStatus={mf.presence_status ?? (mf.online ? 'online' : 'offline')}
                          showPresence
                          dotCutout="var(--bg-deep)"
                        />
                        <span>
                          <strong><StyledDisplayName name={mf.display_name} cosmetics={mf.cosmetics} /> {mf.profile_tag && <span className="rc-msg-user-tag">{mf.profile_tag}</span>}</strong>
                          {games.has(mf.id) ? (
                            <small className="rc-sub-has-game"><InlineGameStatus activity={games.get(mf.id)!} hasExtraStatus={Boolean(mf.custom_status)} /></small>
                          ) : (
                            <small>@{mf.username}{mf.custom_status ? ` · ${mf.custom_status}` : ''}</small>
                          )}
                        </span>
                      </button>
                    )) : <p className="rc-muted">Vocês ainda não têm amigos em comum.</p>}
                  </div>
                )}

                {tab === 'servers' && (
                  <div className="rc-mutual-list">
                    {profile.mutual_servers.length ? profile.mutual_servers.map(ms => (
                      <button key={ms.id} type="button" className="rc-mutual-item" onClick={() => { onSelectServer(ms.id); onClose(); }}>
                        <span className="rc-mutual-srv-icon">
                          {ms.icon ? <img src={ms.icon} alt="" /> : initials(ms.name)}
                        </span>
                        <span>
                          <strong>{ms.name}</strong>
                          <small>{ms.role === 'owner' ? 'Owner do servidor' : 'Membro'}</small>
                        </span>
                      </button>
                    )) : <p className="rc-muted">Nenhum servidor em comum.</p>}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

export function ProfileEditor({
  user,
  avatarOf,
  onSave,
  onServerTagChange,
  onOpenCosmetics,
  onOpenConnections,
  onLogout,
  onError,
}: {
  user: User;
  avatarOf: (value: string, name: string) => string;
  onSave: (patch: Partial<User>) => Promise<void>;
  onServerTagChange?: (user: User) => void;
  onOpenCosmetics?: () => void;
  onOpenConnections?: () => void;
  onLogout: () => Promise<void>;
  onError: (err: unknown) => void;
}) {
  const [displayName, setDisplayName] = useState(user.display_name || '');
  const [pronouns, setPronouns] = useState(user.pronouns || '');
  const [profileTag, setProfileTag] = useState(user.profile_tag || '');
  const [tagServers, setTagServers] = useState<Community[]>([]);
  const [tagBusy, setTagBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    api<{ servers: Community[] }>('/servers').then(r => { if (alive) setTagServers(r.servers.filter(s => s.tag_text)); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  async function pickServerTag(serverId: string | null) {
    setTagBusy(true);
    try {
      const r = await api<{ user: User }>('/auth/me/server-tag', 'PUT', { server_id: serverId });
      onServerTagChange?.(r.user);
    } catch (e) { onError(e); } finally { setTagBusy(false); }
  }
  const [status, setStatus] = useState(user.custom_status || '');
  const [bio, setBio] = useState(user.bio || '');
  const [avatar, setAvatar] = useState(user.avatar || '');
  const [banner, setBanner] = useState(user.banner || '');
  const [profileColor, setProfileColor] = useState(user.profile_color || '');
  const [saving, setSaving] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<'' | 'avatar' | 'banner'>('');
  const [gifPickFor, setGifPickFor] = useState<null | 'avatar' | 'banner'>(null);

  const previewStyle = profileThemeStyle(
    profileColor,
    user.cosmetics?.profile_color_b,
    user.cosmetics?.profile_surface,
  ) as CSSProperties | undefined;

  async function handleAvatarFile(file: File) {
    if (file.type === 'image/gif') {
      setUploadingKind('avatar');
      try {
        const url = await uploadUserMedia(file, 'avatar');
        setAvatar(url);
      } catch (err) {
        onError(err);
      } finally {
        setUploadingKind('');
      }
      return;
    }
    try {
      setAvatar(await avatarFromFile(file));
    } catch (err) {
      onError(err);
    }
  }

  async function handleBannerFile(file: File) {
    if (file.type === 'image/gif') {
      setUploadingKind('banner');
      try {
        const url = await uploadUserMedia(file, 'banner');
        setBanner(url);
      } catch (err) {
        onError(err);
      } finally {
        setUploadingKind('');
      }
      return;
    }
    try {
      setBanner(await bannerFromFile(file));
    } catch (err) {
      onError(err);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await onSave({
        display_name: displayName,
        pronouns,
        profile_tag: profileTag,
        custom_status: status,
        bio,
        avatar,
        banner,
        profile_color: profileColor,
      });
    } catch (err) {
      onError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="rc-profile-editor" onSubmit={submit}>
      <div className="rc-profile-editor-grid">
        <div className="rc-profile-editor-fields">
          <label>Nome principal
            <input value={displayName} required maxLength={32} onChange={e => setDisplayName(e.target.value)} />
          </label>
          <div className="rc-editor-row-2">
            <label>Pronomes
              <input value={pronouns} maxLength={24} placeholder="ele/dele, ela/dela…" onChange={e => setPronouns(e.target.value)} />
            </label>
            <label>Tag curta
              <input value={profileTag} maxLength={10} placeholder="ex: BR, DEV" onChange={e => setProfileTag(e.target.value)} />
            </label>
          </div>
          <div className="rc-tag-picker" role="group" aria-label="Tag de servidor">
            <span className="rc-tag-picker-title">Tag de servidor</span>
            <small>Escolha qual tag aparece ao lado do seu nome. Só servidores com tag configurada aparecem aqui.</small>
            <div className="rc-tag-picker-list">
              <button type="button" disabled={tagBusy} className={!user.server_tag ? 'selected' : ''} onClick={() => void pickServerTag(null)}>Nenhuma</button>
              {tagServers.map(s => (
                <button key={s.id} type="button" disabled={tagBusy} className={user.server_tag?.server_id === s.id ? 'selected' : ''} onClick={() => void pickServerTag(s.id)} title={s.name}>
                  <ServerTagBadge tag={{ text: s.tag_text || '', icon: s.tag_icon, color: s.tag_color }} />
                  <em>{s.name}</em>
                </button>
              ))}
              {tagServers.length === 0 && <small>Nenhum dos seus servidores tem tag ainda (Configurações do servidor → Tag).</small>}
            </div>
          </div>
          <label>Status rápido
            <input value={status} maxLength={60} placeholder="Jogando, ouvindo rádio, de boa…" onChange={e => setStatus(e.target.value)} />
          </label>
          <label>Descrição ({bio.length}/300)
            <textarea value={bio} maxLength={300} rows={3} placeholder="Fale um pouco sobre você…" onChange={e => setBio(e.target.value)} />
          </label>

          <div className="rc-editor-media-group">
            <label>Foto de perfil (JPG, PNG, WebP ou GIF animado)
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={uploadingKind === 'avatar'} onChange={e => {
                const file = e.target.files?.[0];
                if (file) void handleAvatarFile(file);
                e.currentTarget.value = '';
              }} />
            </label>
            <div className="rc-editor-media-actions">
              <button type="button" className="rc-secondary" onClick={() => setGifPickFor('avatar')}>
                Escolher GIF da galeria
              </button>
              {uploadingKind === 'avatar' && <span className="rc-muted">Enviando GIF…</span>}
              {avatar && <button type="button" className="rc-quiet" onClick={() => setAvatar('')}>Remover foto</button>}
            </div>
          </div>

          <div className="rc-editor-media-group">
            <label>Banner personalizado (imagem ou GIF animado)
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={uploadingKind === 'banner'} onChange={e => {
                const file = e.target.files?.[0];
                if (file) void handleBannerFile(file);
                e.currentTarget.value = '';
              }} />
            </label>
            <div className="rc-editor-media-actions">
              <button type="button" className="rc-secondary" onClick={() => setGifPickFor('banner')}>
                Escolher GIF pro banner
              </button>
              {uploadingKind === 'banner' && <span className="rc-muted">Enviando GIF…</span>}
              {banner && <button type="button" className="rc-quiet" onClick={() => setBanner('')}>Limpar banner</button>}
            </div>
            <div className="rc-banner-presets" role="group" aria-label="Modelos de banner">
              {BANNER_PRESETS.map(p => (
                <button
                  key={p.id}
                  type="button"
                  title={p.label}
                  className={`rc-banner-preset-btn ${banner === p.id ? 'selected' : ''}`}
                  style={{ background: p.css }}
                  onClick={() => { setBanner(p.id); if (!profileColor) setProfileColor(p.accent); }}
                />
              ))}
            </div>
          </div>

          <div className="rc-editor-media-group">
            <span className="rc-p-label">Cor do cartão de perfil</span>
            <div className="rc-color-swatches">
              {PROFILE_COLOR_PRESETS.map(c => (
                <button
                  key={c.label}
                  type="button"
                  title={c.label}
                  className={`rc-color-swatch ${profileColor === c.hex ? 'selected' : ''}`}
                  style={{ background: c.hex || 'var(--bg-raise2)' }}
                  onClick={() => setProfileColor(c.hex)}
                >
                  {!c.hex && '∅'}
                </button>
              ))}
              <input
                type="color"
                aria-label="Cor personalizada do perfil"
                value={profileColor || '#39B9EB'}
                onChange={e => setProfileColor(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="rc-profile-editor-preview">
          <span className="rc-p-label">Pré-visualização do mini perfil</span>
          <div className="rc-mini-card preview" style={previewStyle}>
            <ProfileEffectLayer effect={user.cosmetics?.profile_effect} variant="studio" allowOverflow />
            <div className="rc-card-clip">
              <div className="rc-mini-banner" style={{ background: bannerBackground(banner, profileColor, user.cosmetics?.profile_color_b) }} />
              <div className="rc-mini-avatar-row">
                <div className="rc-mini-avatar-ring">
                  <AvatarWithCosmetics
                    avatar={avatarOf(avatar, displayName || user.username)}
                    name={displayName || user.username}
                    size={64}
                    cosmetics={user.cosmetics}
                    presenceStatus={user.presence_status || 'online'}
                    showPresence
                    dotCutout="var(--rc-p-surface, var(--bg-panel))"
                  />
                </div>
                {status && <div className="rc-status-bubble">{status}</div>}
              </div>
              <div className="rc-mini-body">
                <div className="rc-mini-name-block">
                  <h3>
                    <StyledDisplayName name={displayName || user.username} cosmetics={user.cosmetics} />
                    {user.server_tag && <ServerTagBadge tag={user.server_tag} />}
                  </h3>
                  <p className="rc-mini-handle">
                    @{user.username}
                    {pronouns && <> · <span>{pronouns}</span></>}
                  </p>
                  <ProfileBadges profileTag={profileTag} createdAt={user.created_at} />
                </div>
                <p className="rc-mini-bio">{bio || 'Sua descrição aparece aqui.'}</p>
                <div className="rc-mini-dates">
                  <span>Membro desde {formatPtDate(user.created_at || Date.now())}</span>
                </div>
              </div>
            </div>
          </div>
          {onOpenCosmetics && (
            <button type="button" className="rc-secondary" style={{ marginTop: 10, width: '100%' }} onClick={onOpenCosmetics}>
              ✦ Personalizar Molduras, Efeitos &amp; Placas
            </button>
          )}
          {onOpenConnections && (
            <button type="button" className="rc-secondary" style={{ marginTop: 8, width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7 }} onClick={onOpenConnections}>
              <CartinhaBrandIcon size={15} /> Conectar perfil do Cartinha
            </button>
          )}
        </div>
      </div>

      <footer>
        <button type="submit" className="rc-primary" disabled={saving || !!uploadingKind}>{saving ? 'Salvando…' : 'Salvar perfil'}</button>
        <button type="button" className="rc-danger-text" onClick={() => void onLogout()}>Sair da conta</button>
      </footer>

      {gifPickFor && (
        <div className="rc-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setGifPickFor(null); }}>
          <div className="rc-modal rc-gif-picker-modal" role="dialog" aria-modal="true" aria-label="Escolher GIF">
            <header className="rc-modal-head">
              <h3>{gifPickFor === 'avatar' ? 'Escolher GIF para foto de perfil' : 'Escolher GIF para banner do perfil'}</h3>
              <button type="button" className="rc-icon" aria-label="Fechar" onClick={() => setGifPickFor(null)}>
                <IcClose size={16} />
              </button>
            </header>
            <GifBrowserPanel
              selectLabel={gifPickFor === 'avatar' ? 'Usar como foto' : 'Usar como banner'}
              onSelectGif={(gif) => {
                if (gifPickFor === 'avatar') setAvatar(gif.url);
                else setBanner(gif.url);
                setGifPickFor(null);
              }}
            />
          </div>
        </div>
      )}
    </form>
  );
}
