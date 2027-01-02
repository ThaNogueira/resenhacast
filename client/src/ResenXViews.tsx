import { useContext, useEffect, useId, useState, type CSSProperties } from 'react';
import { BRAND_ASSETS } from './brand';
import { ServerTagBadge } from './components';
import {
  api,
  type CartinhaCardItem,
  type CartinhaCollectorMedal,
  type CartinhaCompletedWork,
  type CartinhaPublicProfile,
  type CartinhaRarityItem,
  type Member,
  type PresenceStatus,
  type ServerTag,
  type UserCosmetics,
  type UserProfileData,
} from './community';
import { MusicCard } from './MusicViews';
import { GameActivityCard, LiveGames } from './GamePresenceViews';
import { AvatarWithCosmetics, ProfileEffectLayer, StyledDisplayName } from './cosmetics';
import {
  CartinhaAvatar,
  CartinhaBrandIcon,
  CartinhaCardInspectorModal,
  CartinhaShowcaseModal,
  CartinhaTagPill, CartinhaPlus, CartinhaMusic, isPlusTag,
} from './CartinhaViews';
import { bannerBackground, computeProfileBadges, formatPtDate, profileThemeStyle } from './profile';

export const RESENX_BOT_ID = 'bot:resenx';
export const RESENX_AVATAR = BRAND_ASSETS.appIcon.avatarCircularDark;

export interface SlashCommandDef {
  name: 'perfil' | 'cartinha';
  command: '/perfil' | '/cartinha';
  argHint: string;
  description: string;
}

export const RESENX_COMMANDS: SlashCommandDef[] = [
  {
    name: 'perfil',
    command: '/perfil',
    argHint: '[usuário]',
    description: 'Desenha no chat uma prévia animada do perfil do ResenhaCast da pessoa',
  },
  {
    name: 'cartinha',
    command: '/cartinha',
    argHint: '@apelido',
    description: 'Busca um álbum público pelo @ do Cartinha',
  },
];

// Authentic Cartinha format colors (from Fl in site.js)
export const CARTINHA_FORMAT_PALETTES: Record<string, [string, string]> = {
  'analog-horror': ['#b5c27a', '#1c1f0f'],
  animal: ['#2dd4bf', '#134e4a'],
  anime: ['#ff5fa2', '#5b1fd1'],
  desenho: ['#ffd23f', '#e4572e'],
  donghua: ['#f7b500', '#b91c1c'],
  esportes: ['#3fd16b', '#0b5a2a'],
  futebol: ['#3fd16b', '#0b5a2a'],
  filmes: ['#d9b26a', '#2a1d0e'],
  games: ['#3d8bff', '#0a1a45'],
  livro: ['#c58b5a', '#3b2414'],
  manga: ['#8a8a8a', '#000000'],
  manhwa: ['#a78bfa', '#2e1065'],
  music: ['#1ed760', '#050805'],
  novela: ['#e11d48', '#4c0519'],
  outros: ['#e879f9', '#701a75'],
  pessoas: ['#fbbf77', '#9a3412'],
  pokemon: ['#ffcb05', '#2a75bb'],
  comics: ['#ff3b30', '#1d4ed8'],
  sanrio: ['#ffb3d1', '#e0457b'],
  serie: ['#22d3ee', '#0e3a5c'],
  tokusatsu: ['#ff6b1a', '#3a0a5c'],
  'visual-novels': ['#c4b5fd', '#1e3a8a'],
};
const DEFAULT_WORK_PALETTE: [string, string] = ['#f3cf6b', '#7a5410'];

function workMonogram(name: string): string {
  const words = name.replace(/\([^)]*\)/g, '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.trim().slice(0, 2).toUpperCase() || '★';
}

export function CartinhaRarityBadge({ item }: { item: CartinhaRarityItem }) {
  return (
    <span className={`rc-ct-rarity-pill tone-${item.tone}`}>
      {item.tone === 'christmas' ? (
        <span className="rc-ct-rarity-icon" aria-hidden="true">
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none">
            <rect x="6" y="1" width="4" height="2.2" rx="0.8" fill="#4ade80" />
            <circle cx="8" cy="9.2" r="5.3" fill="#ef4444" />
            <circle cx="6.3" cy="7.4" r="1.4" fill="#fecaca" fillOpacity="0.7" />
          </svg>
        </span>
      ) : item.tone === 'halloween' ? (
        <span className="rc-ct-rarity-icon" aria-hidden="true">
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none">
            <path d="M8 1.5v2.2" stroke="#4ade80" strokeWidth="1.7" strokeLinecap="round" />
            <ellipse cx="8" cy="9.5" rx="5.8" ry="4.7" fill="#f97316" />
          </svg>
        </span>
      ) : item.tone === 'holo' || item.tone === 'prism' ? (
        <span className="rc-ct-rarity-icon" aria-hidden="true">
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none">
            <polygon points="8,1.5 14,8 8,14.5 2,8" fill="#c084fc" />
          </svg>
        </span>
      ) : (
        <i aria-hidden="true" />
      )}
      <span>{item.label}</span>
      <b>{item.count}</b>
    </span>
  );
}

export function CartinhaHexWorkBadge({
  work,
  customColor,
}: {
  work: CartinhaCompletedWork;
  customColor?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const [colFrom, colTo] = customColor && /^#[0-9a-f]{6}$/i.test(customColor)
    ? [customColor, `color-mix(in srgb, ${customColor} 30%, #000)`]
    : (CARTINHA_FORMAT_PALETTES[work.formatSlug || ''] || DEFAULT_WORK_PALETTE);
  const countText = work.characterCount === 1
    ? '1 personagem'
    : work.characterCount > 1
      ? `${work.characterCount} personagens`
      : 'Completa';

  return (
    <div
      className="rc-ct-hex-item"
      style={{ '--col-de': colFrom, '--col-ate': colTo } as CSSProperties}
      title={`${work.name} completa (${countText})`}
    >
      <span className="rc-ct-hex-wrap">
        <svg className="rc-ct-hex-svg" viewBox="0 0 62 70" aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}b`} x1="0.3" y1="0" x2="0.7" y2="1">
              <stop offset="0" style={{ stopColor: 'var(--col-de)' }} />
              <stop offset="1" style={{ stopColor: 'var(--col-ate)' }} />
            </linearGradient>
            <radialGradient id={`${uid}m`} cx="0.5" cy="0.3" r="0.65">
              <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--col-ate) 45%, #555)' }} />
              <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--col-ate) 55%, #000)' }} />
            </radialGradient>
          </defs>
          <polygon points="31,0 62,17.5 62,52.5 31,70 0,52.5 0,17.5" fill={`url(#${uid}b)`} />
          <polygon points="31,4 58,19.5 58,50.5 31,66 4,50.5 4,19.5" fill={`url(#${uid}m)`} />
        </svg>
        <span className="rc-ct-hex-core">
          {work.logoUrl ? (
            <img src={work.logoUrl} alt="" loading="lazy" decoding="async" />
          ) : work.formatSlug === 'music' ? (
            <span>♫</span>
          ) : (
            <span>{workMonogram(work.name)}</span>
          )}
        </span>
        <span className="rc-ct-hex-check" aria-hidden="true">✓</span>
      </span>
      <span className="rc-ct-hex-meta">
        <strong>{work.name}</strong>
        <small>{countText}</small>
      </span>
    </div>
  );
}

export function CartinhaCollectorMedalChip({
  medal,
  customColor,
}: {
  medal: CartinhaCollectorMedal;
  customColor?: string;
}) {
  const [colFrom] = customColor && /^#[0-9a-f]{6}$/i.test(customColor)
    ? [customColor]
    : (CARTINHA_FORMAT_PALETTES[medal.formatSlug || ''] || DEFAULT_WORK_PALETTE);
  return (
    <div
      className="rc-ct-hex-item"
      style={{ '--col-de': colFrom } as CSSProperties}
      title={`#${medal.position} no ranking de ${medal.workName}`}
    >
      <span
        className="rc-ct-hex-wrap"
        style={{
          width: 30,
          height: 30,
          borderRadius: '50%',
          background: `radial-gradient(circle at 30% 30%, ${colFrom}, #171522)`,
          border: '1.5px solid rgba(255, 224, 150, 0.65)',
        }}
      >
        <span className="rc-ct-hex-core" style={{ width: 18, height: 18 }}>
          {medal.logoUrl ? <img src={medal.logoUrl} alt="" /> : <span>🏆</span>}
        </span>
      </span>
      <span className="rc-ct-hex-meta">
        <small>#{medal.position} de</small>
        <strong>{medal.workName}</strong>
      </span>
    </div>
  );
}

export type ResenxPayload =
  | {
      resenx: 'perfil';
      v: number;
      command: string;
      invokedBy?: { id: string; username: string; displayName: string };
      target: {
        id: string;
        username: string;
        display_name: string;
        avatar: string;
        banner: string;
        hasDataMedia?: boolean;
        bio: string;
        custom_status: string;
        pronouns: string;
        profile_color: string;
        profile_tag: string;
        cosmetics?: UserCosmetics;
        presence_status?: PresenceStatus;
        online?: boolean;
        created_at?: number;
        server_tag?: ServerTag | null;
        role?: 'owner' | 'member';
        owned_server_count?: number;
      };
    }
  | {
      resenx: 'cartinha';
      v: number;
      command: string;
      invokedBy?: { id: string; username: string; displayName: string };
      nickname: string;
      playerKey: string;
    }
  | {
      resenx: 'cartinha-empty' | 'notice';
      v: number;
      command: string;
      invokedBy?: { id: string; username: string; displayName: string };
      text: string;
    };

export function parseResenxPayload(userId: string, content: string): ResenxPayload | null {
  if (userId !== RESENX_BOT_ID || !content || !content.startsWith('{"resenx":')) return null;
  try {
    const parsed = JSON.parse(content);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.resenx !== 'string') return null;
    if (parsed.resenx === 'cartinha' && !parsed.playerKey) return { resenx:'notice', v:2, command:'/cartinha', text:'Use /cartinha @apelido para atualizar este cartão.' };
    return parsed as ResenxPayload;
  } catch {
    return null;
  }
}

export function formatResenxSnippet(userId: string, content: string): string | null {
  const p = parseResenxPayload(userId, content);
  if (!p) return null;
  if (p.resenx === 'perfil') return `Perfil de @${p.target.username}`;
  if (p.resenx === 'cartinha') return `Cartinha de @${p.nickname}`;
  return p.text;
}

const profileMediaCache = new Map<string, UserProfileData>();

function ResenXProfileChatCard({
  target,
  members,
  avatarOf,
  onInspect,
}: {
  target: Extract<ResenxPayload, { resenx: 'perfil' }>['target'];
  members?: Member[];
  avatarOf: (value: string, name: string) => string;
  onInspect: (userId: string, rect?: { x: number; y: number }) => void;
}) {
  const activity = useContext(LiveGames).get(target.id);
  const liveMember = members?.find(m => m.id === target.id);
  const [fetched, setFetched] = useState<UserProfileData | null>(() => profileMediaCache.get(target.id) || null);

  useEffect(() => {
    if (liveMember || profileMediaCache.has(target.id)) {
      if (profileMediaCache.has(target.id)) setFetched(profileMediaCache.get(target.id)!);
      return;
    }
    if (!target.hasDataMedia) return;
    let alive = true;
    api<UserProfileData>(`/users/${target.id}/profile`)
      .then(data => {
        profileMediaCache.set(target.id, data);
        if (alive) setFetched(data);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [target.id, target.hasDataMedia, liveMember]);

  const u = fetched?.user || liveMember || target;
  const cosmetics = u.cosmetics || target.cosmetics;
  const displayName = u.display_name || target.display_name;
  const avatarVal = u.avatar || target.avatar;
  const bannerVal = u.banner || target.banner;
  const colorA = u.profile_color || target.profile_color;
  const styleVars = profileThemeStyle(colorA, cosmetics?.profile_color_b, cosmetics?.profile_surface) as CSSProperties | undefined;
  const effPresence = (u.presence_status ?? (u.online ? 'online' : 'offline')) as PresenceStatus;
  const badges = computeProfileBadges({
    profileTag: u.profile_tag || target.profile_tag,
    role: liveMember?.role || target.role,
    ownedServerCount: fetched?.owned_server_count ?? target.owned_server_count,
    createdAt: u.created_at || target.created_at,
  });

  return (
    <div className="rc-resenx-profile-stage">
      <div className="rc-mini-card" style={styleVars}>
        <ProfileEffectLayer effect={cosmetics?.profile_effect} variant="mini" allowOverflow />
        <div className="rc-card-clip">
          <div
            className="rc-mini-banner"
            style={{ background: bannerBackground(bannerVal, colorA, cosmetics?.profile_color_b) }}
          >
            <div className="rc-mini-banner-actions">
              <button
                type="button"
                className="rc-mini-pill-btn"
                onClick={e => onInspect(target.id, { x: e.clientX, y: e.clientY })}
              >
                Ver perfil
              </button>
            </div>
          </div>

          <div className="rc-mini-avatar-row">
            <div className="rc-mini-avatar-ring">
              <AvatarWithCosmetics
                avatar={avatarOf(avatarVal || '', displayName)}
                name={displayName}
                size={64}
                cosmetics={cosmetics}
                presenceStatus={effPresence}
                showPresence
                dotCutout="var(--rc-p-surface, var(--bg-panel))"
              />
            </div>
            {(u.custom_status || target.custom_status) && (
              <div className="rc-status-bubble" title={u.custom_status || target.custom_status}>
                {u.custom_status || target.custom_status}
              </div>
            )}
          </div>

          <div className="rc-mini-body">
            <div className="rc-mini-name-block">
              <h3>
                <StyledDisplayName name={displayName} cosmetics={cosmetics} />
                {(u.server_tag || target.server_tag) && (
                  <ServerTagBadge tag={(u.server_tag || target.server_tag)!} />
                )}
              </h3>
              <p className="rc-mini-handle">
                <span>@{u.username || target.username}</span>
                {(u.pronouns || target.pronouns) && (
                  <> · <span>{u.pronouns || target.pronouns}</span></>
                )}
              </p>
              {badges.length > 0 && (
                <div className="rc-badge-row">
                  {badges.map(b => (
                    <span key={b.id} className={`rc-profile-badge tone-${b.tone}`} title={b.title}>
                      {b.label}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {(u.bio || target.bio) && <p className="rc-mini-bio">{u.bio || target.bio}</p>}

            <MusicCard id={target.id} />
            {activity && (
              <GameActivityCard activity={activity} />
            )}

            {(u.created_at || target.created_at) ? (
              <div className="rc-mini-dates">
                <span>Membro desde {formatPtDate(u.created_at || target.created_at)}</span>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function romanLvl(level: number): string {
  const map = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  return map[level] || String(level);
}

function CartinhaByHandle({ nickname, playerKey }: { nickname: string; playerKey: string }) {
  const [profile, setProfile] = useState<CartinhaPublicProfile | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const url = '/cartinha/player/' + encodeURIComponent(nickname) + '/' + encodeURIComponent(playerKey);
  useEffect(() => {
    let active = true;
    setProfile(null);
    setError('');
    api<{profile:CartinhaPublicProfile}>(url)
      .then(result => { if (active) setProfile(result.profile); })
      .catch(err => { if (active) setError(err?.message || 'Cartinha em manutenção'); });
    return () => { active = false; };
  }, [url]);
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(''), 3500);
    return () => window.clearTimeout(timer);
  }, [note]);
  async function refresh(force = false) {
    if (busy) return;
    setBusy(true);
    setNote('');
    try {
      const result = await api<{profile: CartinhaPublicProfile}>(url, 'POST', {force});
      setProfile(result.profile);
      setError('');
      if (force) setNote(result.profile.syncedAt === profile?.syncedAt ? 'Atualizado há menos de 1 min' : 'Vitrine atualizada');
      return result.profile;
    } catch (err: any) {
      if (err?.status !== 429) setProfile(null);
      setError(err?.message || 'Cartinha em manutenção');
    } finally { setBusy(false); }
  }
  if (!profile) return error
    ? <div className="rc-resenx-empty-msg">{error} <button type="button" className="rc-ct-ext-btn" disabled={busy} onClick={() => void refresh()}>Atualizar @{nickname}</button></div>
    : <p className="rc-resenx-empty-msg">Carregando @{nickname}…</p>;
  return <ResenXCartinhaChatCard profile={profile} refresh={refresh} busy={busy} note={error || note} />;
}

function ResenXCartinhaChatCard({ profile, refresh, busy, note }: {
  profile: CartinhaPublicProfile; busy: boolean; note: string;
  refresh: (force?: boolean) => Promise<CartinhaPublicProfile | undefined>;
}) {
  async function inspect(card: CartinhaCardItem) {
    const updated = await refresh();
    if (!updated) return;
    const current = updated.keychainPages[0]?.cards.find(c => c.id === card.id);
    if (current) setSelectedCard(current);
    else setShowFull(true);
  }
  const [selectedCard, setSelectedCard] = useState<CartinhaCardItem | null>(null);
  const [showFull, setShowFull] = useState(false);
  const kc = profile.keychainPages[0] || { index: 0, border: null, cards: [] };
  const border = kc.border;
  const hasBorderArt = Boolean(border && (border.overlayUrl || border.imageUrl || border.backgroundUrl));
  const cards = kc.cards || [];
  const tags = [...profile.mainTags.filter(t => !isPlusTag(t)), ...profile.collectorTags];
  const hasKeychain = hasBorderArt || cards.length > 0;
  const joinedStr = (() => {
    const ts = Date.parse(profile.joinedAt || '');
    return Number.isFinite(ts) ? new Date(ts).toLocaleDateString('pt-BR') : '';
  })();

  const colorStyle = profile.profileColor
    ? ({
        '--ct-from': profile.profileColor.from,
        '--ct-to': profile.profileColor.to || profile.profileColor.from,
      } as CSSProperties)
    : undefined;

  return (
    <>
      <div className={hasKeychain ? "rc-ct-chat-card has-keychain" : "rc-ct-chat-card"} style={colorStyle}
        onClick={event => {
          if (!(event.target as HTMLElement).closest('a,button,iframe,input') && !window.getSelection()?.toString()) void refresh();
        }}>
        <div className="rc-ct-chat-info">
          {/* Main Banner */}
          <div
            className="rc-ct-chat-banner"
            style={profile.coverUrl ? { backgroundImage: `url("${profile.coverUrl}")` } : undefined}
          >
            <div className="rc-ct-chat-banner-top">
              <span className="rc-ct-brand-pill">
                <CartinhaBrandIcon size={12} />
                <span>cartinha</span>
              </span>
              {profile.tradeLikes > 0 && (
                <span className="rc-ct-likes-pill" title="Curtidas em trocas">
                  👍 {profile.tradeLikes}
                </span>
              )}
              <button type="button" className="rc-ct-refresh" title="Atualizar Cartinha" aria-label="Atualizar Cartinha"
                disabled={busy} onClick={() => void refresh(true)}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 10a8 8 0 1 0-.9 6M20 4v6h-6" />
                </svg>
              </button>
            </div>
          </div>

          <div className="rc-ct-chat-body">
            {(busy || note) && <span role="status" className="rc-ct-refresh-note">{busy ? 'Atualizando…' : note}</span>}
            {/* Avatar + Persona Moldura + Name */}
            <div className="rc-ct-chat-ident">
              <div className="rc-ct-chat-ident-left">
                <div className="rc-ct-chat-avatar-shell">
                  <CartinhaAvatar
                    avatarUrl={profile.avatarUrl}
                    frameUrl={profile.avatarFrameUrl || undefined}
                    name={profile.displayName}
                    size={56}
                  />
                </div>
                <div className="rc-ct-chat-titles">
                  <div className="rc-ct-chat-name">
                    <h4 className={`rc-ct-name ${profile.nameEffect ? `fx-${profile.nameEffect}` : ''}`}>
                      {profile.displayName}
                    </h4>
                    <CartinhaPlus profile={profile} />
                  </div>
                  <p className="rc-ct-chat-sub">
                    <span>@{profile.nickname}</span>
                    {profile.pronouns && <><span>·</span><span>{profile.pronouns}</span></>}
                  </p>
                  {joinedStr && (
                    <p className="rc-ct-chat-since">
                      Desde {joinedStr}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {tags.length > 0 && (
              <div className="rc-ct-tags-row">{tags.slice(0, 3).map(t => <CartinhaTagPill key={t.id} tag={t} />)}</div>
            )}
            {profile.bio && <p className="rc-ct-chat-bio">{profile.bio}</p>}

            <div className="rc-ct-chat-stats">
              <div className={`rc-ct-chat-kpis ${profile.stats.friendsCount === null ? 'cols-2' : ''}`}>
                <div className="rc-ct-chat-kpi">
                  <strong>{profile.stats.totalCards}</strong>
                  <span>cartas</span>
                </div>
                <div className="rc-ct-chat-kpi">
                  <strong>{profile.stats.totalCharacters}</strong>
                  <span>personagens</span>
                </div>
                {profile.stats.friendsCount !== null && (
                  <div className="rc-ct-chat-kpi">
                    <strong>{profile.stats.friendsCount}</strong>
                    <span>amigos</span>
                  </div>
                )}
              </div>

              {profile.stats.rarities.length > 0 && (
                <div className="rc-ct-rarities">
                  {profile.stats.rarities.map(r => (
                    <CartinhaRarityBadge key={r.key} item={r} />
                  ))}
                </div>
              )}
            </div>

            {(profile.completedWorks.length > 0 || !!profile.collectorMedals?.length) && (
              <div className="rc-ct-chat-awards">
                {profile.completedWorks.length > 0 && (
                  <div className="rc-ct-chat-sec-title">Obras completas · {profile.completedWorks.length}</div>
                )}
                <div className="rc-ct-hex-grid">
                  {profile.completedWorks.slice(0, 1).map(w => <CartinhaHexWorkBadge key={w.id} work={w} customColor={profile.collectorBadgeColor} />)}
                  {profile.collectorMedals?.slice(0, 1).map(m => <CartinhaCollectorMedalChip key={m.workId} medal={m} customColor={profile.collectorBadgeColor} />)}
                </div>
              </div>
            )}
            <div className="rc-ct-chat-foot">
              <CartinhaMusic profile={profile} />
              <button type="button" className="rc-ct-ext-btn" onClick={async () => { if (await refresh()) setShowFull(true); }}>
                Abrir vitrine ›
              </button>
            </div>
          </div>
        </div>

          {/* CHAVEIRO: Always first keychain; scaled Porta-Chaveiro if bordered, or exact card count if borderless! */}
          {hasKeychain && (
            <div className="rc-ct-chat-section rc-ct-chat-kc-box">
              <div className="rc-ct-chat-sec-title">
                <span>Chaveiro</span>
                <span>{hasBorderArt ? `${cards.length} de 6` : `${cards.length} ${cards.length === 1 ? 'carta' : 'cartas'}`}</span>
              </div>

              {hasBorderArt ? (
                <div className="rc-ct-porta-chaveiro">
                  {border?.backgroundUrl && (
                    <div
                      className="rc-ct-pc-layer is-bg"
                      style={{ backgroundImage: `url("${border.backgroundUrl}")` }}
                    />
                  )}
                  {border?.imageUrl && (
                    <div
                      className="rc-ct-pc-layer is-mid"
                      style={{ backgroundImage: `url("${border.imageUrl}")` }}
                    />
                  )}
                  <div className="rc-ct-pc-grid">
                    {Array.from({ length: 6 }).map((_, slotIdx) => {
                      const card = cards.find((c, i) => (c.slot ?? i) === slotIdx);
                      if (!card) return <div key={slotIdx} className="rc-ct-empty-slot" aria-hidden="true" />;
                      return (
                        <button
                          key={`${card.id}-${slotIdx}`}
                          type="button"
                          className={`rc-ct-card-tile ${card.foil || card.variant !== 'standard' ? 'is-foil' : ''}`}
                          onClick={() => void inspect(card)}
                          title={`${card.name}${card.workName ? ` · ${card.workName}` : ''}`}
                        >
                          {(card.thumbUrl || card.imageUrl) && (
                            <img src={card.thumbUrl || card.imageUrl} alt={card.name} loading="lazy" decoding="async" />
                          )}
                          <span className="rc-ct-card-lvl">LVL {romanLvl(card.level)}</span>
                          <span className="rc-ct-card-overlay">
                            <strong>{card.name}</strong>
                            {card.workName && <small>{card.workName}</small>}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {border?.overlayUrl && (
                    <div
                      className="rc-ct-pc-layer is-front"
                      style={{ backgroundImage: `url("${border.overlayUrl}")` }}
                    />
                  )}
                </div>
              ) : (
                <div
                  className={`rc-ct-compact-kc-grid ${
                    cards.length === 1 ? 'cols-1' : cards.length === 2 ? 'cols-2' : 'cols-3'
                  }`}
                >
                  {cards.map((card, idx) => (
                    <button
                      key={`${card.id}-${idx}`}
                      type="button"
                      className={`rc-ct-card-tile ${card.foil || card.variant !== 'standard' ? 'is-foil' : ''}`}
                      onClick={() => void inspect(card)}
                      title={`${card.name}${card.workName ? ` · ${card.workName}` : ''}`}
                    >
                      {(card.thumbUrl || card.imageUrl) && (
                        <img src={card.thumbUrl || card.imageUrl} alt={card.name} loading="lazy" decoding="async" />
                      )}
                      <span className="rc-ct-card-lvl">LVL {romanLvl(card.level)}</span>
                      <span className="rc-ct-card-overlay">
                        <strong>{card.name}</strong>
                        {card.workName && <small>{card.workName}</small>}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

      </div>

      {selectedCard && (
        <CartinhaCardInspectorModal
          card={selectedCard}
          cardBack={profile.cardBack}
          profileUrl={profile.profileUrl}
          onClose={() => setSelectedCard(null)}
        />
      )}

      {showFull && (
        <CartinhaShowcaseModal profile={profile} onClose={() => setShowFull(false)} />
      )}
    </>
  );
}

export function ResenXMessageEmbed({
  payload,
  members,
  avatarOf,
  onInspect,
}: {
  payload: ResenxPayload;
  members?: Member[];
  avatarOf: (value: string, name: string) => string;
  onInspect: (userId: string, rect?: { x: number; y: number }) => void;
}) {
  return (
    <div className="rc-resenx-wrap">
      {payload.invokedBy && (
        <div className="rc-resenx-invoked">
          <span>↳</span>
          <strong>@{payload.invokedBy.username}</strong>
          <span>usou</span>
          <code>{payload.command}</code>
        </div>
      )}

      {payload.resenx === 'perfil' ? (
        <ResenXProfileChatCard
          target={payload.target}
          members={members}
          avatarOf={avatarOf}
          onInspect={onInspect}
        />
      ) : payload.resenx === 'cartinha' ? (
        <CartinhaByHandle key={payload.playerKey} nickname={payload.nickname} playerKey={payload.playerKey} />
      ) : (
        <p className="rc-resenx-empty-msg">{payload.text}</p>
      )}
    </div>
  );
}
