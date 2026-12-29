import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  api,
  type CartinhaCardItem,
  type CartinhaConnectionState,
  type CartinhaPublicProfile,
  type CartinhaTagItem,
} from './community';
import { IcClose, IcLink } from './icons';
import { CartinhaCollectorMedalChip, CartinhaHexWorkBadge, CartinhaRarityBadge } from './ResenXViews';
import './cartinha.css';

export function CartinhaBrandIcon({ size = 16 }: { size?: number }) {
  return (
    <span className="rc-ct-icon" aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <rect x="6.5" y="2.5" width="13" height="17" rx="2.6" transform="rotate(7 6.5 2.5)" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.7" />
        <rect x="3.5" y="4.5" width="13" height="17" rx="2.6" fill="#171625" stroke="currentColor" strokeWidth="1.8" />
        <path d="M11.6 10.2a2.7 2.7 0 1 0 0 5.1" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      </svg>
    </span>
  );
}

function romanLevel(level: number): string {
  const map = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  return map[level] || String(level);
}

function variantLabel(variant: string, foil: boolean): string {
  const labels: Record<string, string> = {
    standard: foil ? 'Foil' : 'Padrão',
    holo: 'Holo',
    lenticular: 'Lenticular',
    shard: 'Estilhaçada',
    pixel: 'Pixelada',
    inverted: 'Invertida',
    prismatic: 'Prismática',
    sentimental: 'Sentimental',
    halloween: 'Halloween',
    christmas: 'Natal',
    event: 'Evento',
  };
  const base = labels[variant] || variant;
  return foil && variant !== 'standard' ? `${base} · Foil` : base;
}

function formatCartinhaDate(iso: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function openExternalSafe(url: string) {
  if (!url || !/^https?:\/\//i.test(url)) return;
  if (window.resenhaDesktop?.openExternal) {
    void window.resenhaDesktop.openExternal(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function CartinhaAvatar({
  avatarUrl,
  frameUrl,
  name,
  size = 48,
}: {
  avatarUrl: string;
  frameUrl?: string;
  name: string;
  size?: number;
}) {
  const initials = (name || '?').trim().slice(0, 2).toUpperCase();
  return (
    <span className="rc-ct-avatar" style={{ width: size, height: size }}>
      {avatarUrl ? (
        <img className="rc-ct-avatar-img" src={avatarUrl} alt={name} loading="lazy" decoding="async" />
      ) : (
        <span className="rc-ct-avatar-fallback" style={{ fontSize: Math.max(11, Math.round(size * 0.36)) }}>
          {initials}
        </span>
      )}
      {frameUrl ? (
        <img className="rc-ct-avatar-frame" src={frameUrl} alt="" aria-hidden="true" loading="lazy" decoding="async" />
      ) : null}
    </span>
  );
}

export function isPlusTag(tag: CartinhaTagItem) {
  return tag.iconName.includes('plus') || tag.label.toLowerCase() === 'cartinha+';
}

export function CartinhaPlus({profile}: {profile: CartinhaPublicProfile}) {
  const plus = profile.mainTags.find(isPlusTag);
  if (plus) return <CartinhaTagPill tag={{ ...plus, display: 'icon' }} />;
  return profile.plus ? <span className="rc-ct-tag rc-ct-plus-glyph rc-ct-plus" title="Cartinha+">c+</span> : null;
}

export function CartinhaMusic({profile}: {profile: CartinhaPublicProfile}) {
  const [open, setOpen] = useState(false);
  const music = profile.profileMusic;
  if (!music) return null;
  return (
    <>
      <button type="button" className="rc-ct-ext-btn rc-ct-track" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M9 18V6l12-3v12M9 10l12-3" /><ellipse cx="5.5" cy="18" rx="3.5" ry="3" /><ellipse cx="17.5" cy="15" rx="3.5" ry="3" />
        </svg>
        {open ? 'Ocultar música' : 'Música do perfil'}
      </button>
      {open && (
        <div className="rc-ct-spotify-frame">
          <iframe src={music.embedUrl + '?theme=0'} width="100%" height="80"
            allow="encrypted-media; fullscreen; picture-in-picture" title="Música do perfil no Cartinha" />
          <button type="button" className="rc-ct-ext-btn" onClick={() => openExternalSafe(music.openUrl)}>Abrir no Spotify ↗</button>
        </div>
      )}
    </>
  );
}

export function CartinhaTagPill({ tag }: { tag: CartinhaTagItem }) {
  const bg = tag.bgTo
    ? `linear-gradient(135deg, ${tag.bgFrom}, ${tag.bgTo})`
    : tag.bgFrom || '#6800ff';
  const isPlus = isPlusTag(tag);
  return (
    <span
      className={`rc-ct-tag ${tag.display === 'icon' ? 'is-icon-only' : ''}`}
      style={{ background: bg, color: tag.color || '#ffffff' }}
      title={tag.label}
    >
      {isPlus && <span className="rc-ct-plus-glyph">c+</span>}
      {(tag.display !== 'icon' || !isPlus) && <span>{tag.label}</span>}
    </span>
  );
}

function cartinhaColorVars(profile: CartinhaPublicProfile): CSSProperties | undefined {
  if (!profile.profileColor) return undefined;
  return {
    '--ct-from': profile.profileColor.from,
    '--ct-to': profile.profileColor.to || profile.profileColor.from,
  } as CSSProperties;
}

function updateShowcase(p: CartinhaPublicProfile) {
  return api<{profile:CartinhaPublicProfile}>('/cartinha/player/' + encodeURIComponent(p.nickname) + '/' + p.playerKey, 'POST', {});
}

export function CartinhaMiniCard({
  profile: initial,
  onOpenShowcase,
}: {
  profile: CartinhaPublicProfile;
  onOpenShowcase?: () => void;
}) {
  const [profile, setProfile] = useState(initial);
  const [problem, setProblem] = useState('');
  useEffect(() => { setProfile(initial); setProblem(''); }, [initial]);
  const [modalOpen, setModalOpen] = useState(false);
  const firstPage = profile.keychainPages[0];
  const kcCards = firstPage?.cards || [];
  const topRarities = profile.stats.rarities
    .filter(r => r.key !== '1')
    .slice(0, 2);

  const handleClick = async () => {
    try {
      const result = await updateShowcase(profile);
      setProblem('');
      setProfile(result.profile);
      if (onOpenShowcase) onOpenShowcase();
      else setModalOpen(true);
    } catch (err: any) { setProblem(err?.message || 'Cartinha em manutenção'); }
  };

  return (
    <>
      <button
        type="button"
        className="rc-ct-mini-widget"
        style={cartinhaColorVars(profile)}
        onClick={handleClick}
        aria-label={`Ver perfil completo no Cartinha de ${profile.displayName}`}
      >
        <div
          className="rc-ct-mini-banner"
          style={profile.coverUrl ? { backgroundImage: `url("${profile.coverUrl}")` } : undefined}
        >
          <div className="rc-ct-mini-top-bar">
            <span className="rc-ct-brand-pill">
              <CartinhaBrandIcon size={12} />
              <span>Perfil no Cartinha</span>
            </span>
            {profile.mainTags.filter(t => !isPlusTag(t)).slice(0, 1).map(tag => <CartinhaTagPill key={tag.id} tag={tag} />)}
          </div>
        </div>

        <div className="rc-ct-mini-body">
          <div className="rc-ct-mini-ident">
            <div className="rc-ct-mini-avatar-wrap">
              <CartinhaAvatar
                avatarUrl={profile.avatarUrl}
                frameUrl={profile.avatarFrameUrl}
                name={profile.displayName}
                size={46}
              />
            </div>
            <div className="rc-ct-mini-titles">
              <div className="rc-ct-mini-name-row">
                <strong className={`rc-ct-name ${profile.nameEffect ? `fx-${profile.nameEffect}` : ''}`}>
                  {profile.displayName}
                </strong>
                <CartinhaPlus profile={profile} />
                {profile.tradeLikes > 0 && (
                  <span className="rc-ct-likes-pill" title="Curtidas de trocas">
                    👍 {profile.tradeLikes}
                  </span>
                )}
              </div>
              <div className="rc-ct-mini-sub">
                <span>@{profile.nickname}</span>
                {profile.pronouns && <><span>·</span><span>{profile.pronouns}</span></>}
              </div>
            </div>
          </div>

          <div className="rc-ct-mini-stats">
            <span className="rc-ct-stat-chip">
              <b>{profile.stats.totalCards}</b> cartas
            </span>
            <span className="rc-ct-stat-chip">
              <b>{profile.stats.totalCharacters}</b> personagens
            </span>
            {profile.stats.completedWorksCount > 0 && (
              <span className="rc-ct-stat-chip">
                <b>{profile.stats.completedWorksCount}</b> {profile.stats.completedWorksCount === 1 ? 'obra' : 'obras'}
              </span>
            )}
            {topRarities.map(r => (
              <span key={r.key} className="rc-ct-stat-chip">
                <b>{r.count}</b> {r.label}
              </span>
            ))}
          </div>

          {kcCards.length > 0 && (
            <div className="rc-ct-mini-keychain-strip" aria-label="Prévia do chaveiro">
              {Array.from({ length: 6 }).map((_, idx) => {
                const c = kcCards.find(item => (item.slot ?? -1) === idx) || kcCards[idx];
                return (
                  <span key={idx} className="rc-ct-mini-kc-slot">
                    {c?.thumbUrl ? <img src={c.thumbUrl} alt={c.name} loading="lazy" decoding="async" /> : null}
                  </span>
                );
              })}
            </div>
          )}

          <div className="rc-ct-mini-foot">
            <span>
              {kcCards.length > 0 ? `Chaveiro (${kcCards.length}/6) & Coleção` : 'Ver coleção e estatísticas'}
            </span>
            <span>Abrir ›</span>
          </div>
        </div>
      </button>

      {problem && <span role="status">{problem}</span>}
      {modalOpen && (
        <CartinhaShowcaseModal profile={profile} onClose={() => setModalOpen(false)} />
      )}
    </>
  );
}

export function CartinhaCardInspectorModal({
  card,
  cardBack,
  profileUrl,
  onClose,
}: {
  card: CartinhaCardItem;
  cardBack: string;
  profileUrl: string;
  onClose: () => void;
}) {
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return createPortal(
    <div className="rc-ct-zoom-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="rc-ct-zoom-dialog" role="dialog" aria-modal="true" aria-label={card.name}>
        <div className="rc-ct-zoom-stage">
          <div className={`rc-ct-zoom-flipper ${flipped ? 'is-flipped' : ''}`}>
            <div className={`rc-ct-zoom-face ${card.foil || card.variant !== 'standard' ? 'is-foil' : ''}`}>
              {card.imageUrl || card.thumbUrl ? (
                <img
                  src={card.imageUrl || card.thumbUrl}
                  alt={card.name}
                  onError={event => {
                    const image = event.currentTarget;
                    if (card.thumbUrl && image.getAttribute('src') !== card.thumbUrl) image.src = card.thumbUrl;
                  }}
                />
              ) : null}
            </div>
            <div className={`rc-ct-zoom-face rc-ct-zoom-back ${cardBack === 'plus' ? 'is-plus' : ''}`}>
              <CartinhaBrandIcon size={44} />
              <strong style={{ fontSize: 14, letterSpacing: '0.06em', color: '#f3e5be' }}>CARTINHA</strong>
              {cardBack === 'plus' && (
                <span className="rc-ct-tag" style={{ background: 'linear-gradient(135deg, #6800ff, #ff6e00)' }}>
                  cartinha+
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="rc-ct-zoom-info">
          <h3>{card.name}</h3>
          {card.workName && <p className="rc-ct-zoom-work">{card.workName}</p>}

          <div className="rc-ct-zoom-badges">
            <span className="rc-ct-rarity-pill">
              Nível {romanLevel(card.level)}
            </span>
            <span className="rc-ct-rarity-pill">
              {variantLabel(card.variant, card.foil)}
            </span>
            {card.code && <span className="rc-ct-rarity-pill">{card.code}</span>}
            {card.transmuted && <span className="rc-ct-rarity-pill">✦ Transmutada</span>}
            {card.locked && <span className="rc-ct-rarity-pill">🔒 Travada</span>}
          </div>

          <div className="rc-ct-zoom-meta">
            <div>
              <small>Cópias na conta</small>
              <strong>×{card.count}</strong>
            </div>
            <div>
              <small>Nível da carta</small>
              <strong>LVL {romanLevel(card.level)}</strong>
            </div>
            {card.owners > 0 && (
              <div>
                <small>Quem tem</small>
                <strong>{card.owners} jogadores</strong>
              </div>
            )}
            {card.wanters > 0 && (
              <div>
                <small>Lista de desejos</small>
                <strong>{card.wanters} interessados</strong>
              </div>
            )}
          </div>

          <div className="rc-ct-zoom-actions">
            <button type="button" className="rc-primary" onClick={() => setFlipped(f => !f)}>
              {flipped ? 'Ver frente da carta' : 'Virar carta'}
            </button>
            <button type="button" className="rc-secondary" onClick={() => openExternalSafe(profileUrl)}>
              Ver no Cartinha ↗
            </button>
            <button type="button" className="rc-quiet" onClick={onClose}>
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function CardGridTile({
  card,
  showOverlay = true,
  onSelect,
}: {
  card: CartinhaCardItem;
  showOverlay?: boolean;
  onSelect: (card: CartinhaCardItem) => void;
}) {
  return (
    <button
      type="button"
      className={`rc-ct-card-tile ${card.foil || card.variant !== 'standard' ? 'is-foil' : ''}`}
      onClick={() => onSelect(card)}
      title={`${card.name}${card.workName ? ` · ${card.workName}` : ''} (LVL ${romanLevel(card.level)})`}
    >
      {(card.thumbUrl || card.imageUrl) && (
        <img src={card.thumbUrl || card.imageUrl} alt={card.name} loading="lazy" decoding="async" />
      )}
      <span className="rc-ct-card-lvl">LVL {romanLevel(card.level)}</span>
      {card.count > 1 && <span className="rc-ct-card-qty">×{card.count}</span>}
      {showOverlay && (
        <span className="rc-ct-card-overlay">
          <strong>{card.name}</strong>
          {card.workName && <small>{card.workName}</small>}
        </span>
      )}
    </button>
  );
}

export function CartinhaProfilePanel({
  profile: initial,
  inTab = false,
}: {
  profile: CartinhaPublicProfile;
  inTab?: boolean;
}) {
  const [profile, setProfile] = useState(initial);
  const [problem, setProblem] = useState('');
  useEffect(() => { setProfile(initial); setProblem(''); }, [initial]);
  async function inspect(card: CartinhaCardItem) {
    if (Date.now() - profile.syncedAt < 20 * 60_000) return setSelectedCard(card);
    try {
      const {profile: next} = await updateShowcase(profile);
      setProfile(next);
      setProblem('');
      const current = [...next.keychainPages.flatMap(p => p.cards), ...next.collectionCards, ...next.wishlist.characters]
        .find(c => c.id === card.id);
      if (current) setSelectedCard(current);
    } catch (err: any) { setProblem(err?.message || 'Cartinha em manutenção'); }
  }
  const [subTab, setSubTab] = useState<'overview' | 'collection' | 'wishlist'>('overview');
  const [kcPageIdx, setKcPageIdx] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedCard, setSelectedCard] = useState<CartinhaCardItem | null>(null);

  useEffect(() => {
    setKcPageIdx(0);
    setSubTab('overview');
    setSearch('');
  }, [profile.cartinhaUserId]);

  const activePage = profile.keychainPages[kcPageIdx] || profile.keychainPages[0] || { index: 0, border: null, cards: [] };
  const border = activePage.border;
  const hasBorderArt = Boolean(border && (border.overlayUrl || border.imageUrl || border.backgroundUrl));
  const joinedFormatted = formatCartinhaDate(profile.joinedAt);
  const hasWishlist = profile.wishlist.works.length > 0 || profile.wishlist.characters.length > 0;

  const filteredCollection = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profile.collectionCards;
    return profile.collectionCards.filter(
      c => c.name.toLowerCase().includes(q) || c.workName.toLowerCase().includes(q),
    );
  }, [profile.collectionCards, search]);

  return (
    <div className={`rc-ct-panel ${inTab ? 'in-tab' : ''}`} style={cartinhaColorVars(profile)}>
      {profile.wallpaperUrl && !inTab && (
        <div
          className="rc-ct-wallpaper-bg"
          style={{ backgroundImage: `url("${profile.wallpaperUrl}")` }}
          aria-hidden="true"
        />
      )}

      {/* Hero Identity Card */}
      <div className="rc-ct-hero-card">
        <div
          className="rc-ct-hero-cover"
          style={profile.coverUrl ? { backgroundImage: `url("${profile.coverUrl}")` } : undefined}
        />
        <div className="rc-ct-hero-body">
          <div className="rc-ct-hero-row">
            <div className="rc-ct-hero-ident">
              <div className="rc-ct-hero-avatar-shell">
                <CartinhaAvatar
                  avatarUrl={profile.avatarUrl}
                  frameUrl={profile.avatarFrameUrl}
                  name={profile.displayName}
                  size={74}
                />
              </div>
              <div className="rc-ct-hero-titles">
                <h3>
                  <span className={`rc-ct-name ${profile.nameEffect ? `fx-${profile.nameEffect}` : ''}`}>
                    {profile.displayName}
                  </span>
                  <CartinhaPlus profile={profile} />
                  {profile.tradeLikes > 0 && (
                    <span className="rc-ct-likes-pill" title="Curtidas em trocas no Cartinha">
                      👍 {profile.tradeLikes}
                    </span>
                  )}
                </h3>
                <p className="rc-ct-hero-handle">
                  <span>@{profile.nickname}</span>
                  {profile.pronouns && <><span>·</span><span>{profile.pronouns}</span></>}
                  {joinedFormatted && <><span>·</span><span>Joga desde {joinedFormatted}</span></>}
                </p>
                {(profile.mainTags.some(t => !isPlusTag(t)) || profile.collectorTags.length > 0) && (
                  <div className="rc-ct-tags-row">
                    {profile.mainTags.filter(t => !isPlusTag(t)).map(t => <CartinhaTagPill key={`m-${t.id}`} tag={t} />)}
                    {profile.collectorTags.map(t => <CartinhaTagPill key={`c-${t.id}`} tag={t} />)}
                  </div>
                )}
              </div>
            </div>

            {inTab && (
              <button type="button" className="rc-ct-ext-btn" onClick={() => openExternalSafe(profile.profileUrl)}>
                <IcLink size={13} /> Abrir no Cartinha ↗
              </button>
            )}
          </div>

          {profile.bio && <p className="rc-ct-hero-bio">{profile.bio}</p>}

          {(profile.listening || profile.profileMusic) && (
            <div className="rc-ct-music-row">
              {profile.listening && (
                <a
                  href={profile.listening.url || '#'}
                  onClick={e => {
                    e.preventDefault();
                    if (profile.listening?.url) openExternalSafe(profile.listening.url);
                  }}
                  className="rc-ct-listening-pill"
                >
                  {profile.listening.imageUrl && <img src={profile.listening.imageUrl} alt="" />}
                  <span>
                    <strong>{profile.listening.nowPlaying ? '♫ Ouvindo agora: ' : '♫ Última faixa: '}</strong>
                    {profile.listening.track}
                    {profile.listening.artist ? ` — ${profile.listening.artist}` : ''}
                  </span>
                </a>
              )}
              <CartinhaMusic profile={profile} />
            </div>
          )}

          {profile.socials.length > 0 && (
            <div className="rc-ct-socials-row">
              {profile.socials.map(s => (
                s.url ? (
                  <a
                    key={s.key}
                    href={s.url}
                    className="rc-ct-social-chip"
                    onClick={e => { e.preventDefault(); openExternalSafe(s.url); }}
                  >
                    <b>{s.label}:</b> <span>{s.value}</span>
                  </a>
                ) : (
                  <span key={s.key} className="rc-ct-social-chip">
                    <b>{s.label}:</b> <span>{s.value}</span>
                  </span>
                )
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="rc-ct-subtabs" role="tablist" aria-label="Seções do perfil Cartinha">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'overview'}
          className={subTab === 'overview' ? 'active' : ''}
          onClick={() => setSubTab('overview')}
        >
          Chaveiro &amp; Estatísticas
          <em>{activePage.cards.length}/6</em>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'collection'}
          className={subTab === 'collection' ? 'active' : ''}
          onClick={() => setSubTab('collection')}
        >
          Coleção
          <em>{profile.stats.totalCards}</em>
        </button>
        {hasWishlist && (
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'wishlist'}
            className={subTab === 'wishlist' ? 'active' : ''}
            onClick={() => setSubTab('wishlist')}
          >
            Lista de desejos
            <em>{profile.wishlist.characters.length || profile.wishlist.works.length}</em>
          </button>
        )}
      </div>

      {/* Sub-tab 1: Chaveiro + Resumo da Coleção */}
      {subTab === 'overview' && (
        <div className="rc-ct-overview-grid">
          <section className="rc-ct-PanelBox">
            <div className="rc-ct-section-head">
              <h4>Chaveiro · {activePage.cards.length} de 6</h4>
              {profile.keychainPages.length > 1 && (
                <div className="rc-ct-page-pills" role="group" aria-label="Páginas do chaveiro">
                  {profile.keychainPages.map((pg, i) => (
                    <button
                      key={pg.index}
                      type="button"
                      className={kcPageIdx === i ? 'active' : ''}
                      onClick={() => setKcPageIdx(i)}
                    >
                      Pág. {i + 1}
                    </button>
                  ))}
                </div>
              )}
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
                    const card = activePage.cards.find(c => (c.slot ?? -1) === slotIdx) || activePage.cards[slotIdx];
                    if (!card) return <div key={slotIdx} className="rc-ct-empty-slot" aria-hidden="true" />;
                    return (
                      <CardGridTile
                        key={`${card.id}-${slotIdx}`}
                        card={card}
                        onSelect={inspect}
                      />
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
            ) : activePage.cards.length > 0 ? (
              <div
                className={`rc-ct-compact-kc-grid ${
                  activePage.cards.length === 1 ? 'cols-1' : activePage.cards.length === 2 ? 'cols-2' : 'cols-3'
                }`}
              >
                {activePage.cards.map((card, idx) => (
                  <CardGridTile key={`${card.id}-${idx}`} card={card} onSelect={inspect} />
                ))}
              </div>
            ) : (
              <p className="rc-muted">Nenhuma carta no chaveiro.</p>
            )}
          </section>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <section className="rc-ct-PanelBox">
              <div className="rc-ct-section-head">
                <h4>Coleção &amp; Níveis</h4>
              </div>
              <div className="rc-ct-kpi-grid">
                <div className="rc-ct-kpi-card">
                  <strong>{profile.stats.totalCards}</strong>
                  <span>cartas</span>
                </div>
                <div className="rc-ct-kpi-card">
                  <strong>{profile.stats.totalCharacters}</strong>
                  <span>personagens</span>
                </div>
                {profile.stats.friendsCount !== null && (
                  <div className="rc-ct-kpi-card">
                    <strong>{profile.stats.friendsCount}</strong>
                    <span>amigos</span>
                  </div>
                )}
                {profile.stats.tradeLikes > 0 && (
                  <div className="rc-ct-kpi-card">
                    <strong>{profile.stats.tradeLikes}</strong>
                    <span>curtidas</span>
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
            </section>

            {(profile.completedWorks.length > 0 || (profile.collectorMedals && profile.collectorMedals.length > 0)) && (
              <section className="rc-ct-PanelBox">
                {profile.completedWorks.length > 0 && (
                  <>
                    <div className="rc-ct-section-head">
                      <h4>
                        ✓ Obras completas · {profile.completedWorks.length}{' '}
                        {profile.completedWorks.length === 1 ? 'obra' : 'obras'}
                      </h4>
                    </div>
                    <div className="rc-ct-hex-grid">
                      {profile.completedWorks.map(w => (
                        <CartinhaHexWorkBadge key={w.id} work={w} customColor={profile.collectorBadgeColor} />
                      ))}
                    </div>
                  </>
                )}
                {profile.collectorMedals && profile.collectorMedals.length > 0 && (
                  <div style={{ marginTop: profile.completedWorks.length > 0 ? 12 : 0 }}>
                    <div className="rc-ct-section-head">
                      <h4>🏆 Colecionador</h4>
                    </div>
                    <div className="rc-ct-hex-grid">
                      {profile.collectorMedals.map(m => (
                        <CartinhaCollectorMedalChip
                          key={`${m.workId}-${m.position}`}
                          medal={m}
                          customColor={profile.collectorBadgeColor}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {profile.collectionCards.length > 0 && (
              <section className="rc-ct-PanelBox">
                <div className="rc-ct-section-head">
                  <h4>Destaques da coleção</h4>
                  <button
                    type="button"
                    className="rc-link-inline"
                    onClick={() => setSubTab('collection')}
                  >
                    Ver todas ({profile.collectionCards.length}) ›
                  </button>
                </div>
                <div className="rc-ct-cards-grid">
                  {profile.collectionCards.slice(0, 4).map(card => (
                    <CardGridTile key={card.characterId} card={card} onSelect={inspect} />
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 2: Destaques da Coleção + Coleções personalizadas */}
      {subTab === 'collection' && (
        <section className="rc-ct-PanelBox" style={{ position: 'relative', zIndex: 1 }}>
          {profile.customCollections.length > 0 && (
            <>
              <div className="rc-ct-section-head">
                <h4>Álbuns e coleções personalizadas</h4>
              </div>
              <div className="rc-ct-collections-strip">
                {profile.customCollections.map(col => (
                  <div key={col.id} className="rc-ct-col-folder">
                    {col.coverUrl && <img src={col.coverUrl} alt="" loading="lazy" />}
                    <div>
                      <strong>{col.name}</strong>
                      <small>{col.count} {col.count === 1 ? 'carta' : 'cartas'}</small>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="rc-ct-section-head">
            <h4>Cartas em destaque na coleção ({filteredCollection.length})</h4>
          </div>
          <div className="rc-ct-filter-bar">
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Filtrar por personagem ou obra…"
              aria-label="Filtrar cartas da coleção"
            />
          </div>

          {filteredCollection.length > 0 ? (
            <div className="rc-ct-cards-grid">
              {filteredCollection.map(card => (
                <CardGridTile key={card.characterId} card={card} onSelect={inspect} />
              ))}
            </div>
          ) : (
            <p className="rc-muted">Nenhuma carta encontrada para esse filtro.</p>
          )}
        </section>
      )}

      {/* Sub-tab 3: Lista de desejos */}
      {subTab === 'wishlist' && (
        <section className="rc-ct-PanelBox" style={{ position: 'relative', zIndex: 1 }}>
          {profile.wishlist.works.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div className="rc-ct-section-head">
                <h4>Obras desejadas ({profile.wishlist.works.length})</h4>
              </div>
              <div className="rc-ct-rarities">
                {profile.wishlist.works.map(w => (
                  <span key={w.id || w.name} className="rc-ct-rarity-pill">
                    ♥ <span>{w.name}</span>
                    {w.formatName && <b>{w.formatName}</b>}
                  </span>
                ))}
              </div>
            </div>
          )}

          {profile.wishlist.characters.length > 0 && (
            <>
              <div className="rc-ct-section-head">
                <h4>Personagens desejados ({profile.wishlist.characters.length})</h4>
              </div>
              <div className="rc-ct-cards-grid">
                {profile.wishlist.characters.map(card => (
                  <CardGridTile key={card.characterId} card={card} onSelect={inspect} />
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {problem && <span role="status">{problem}</span>}
      {selectedCard && (
        <CartinhaCardInspectorModal
          card={selectedCard}
          cardBack={profile.cardBack}
          profileUrl={profile.profileUrl}
          onClose={() => setSelectedCard(null)}
        />
      )}
    </div>
  );
}

export function CartinhaShowcaseModal({
  profile,
  onClose,
}: {
  profile: CartinhaPublicProfile;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return createPortal(
    <div
      className="rc-ct-modal-overlay"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="rc-ct-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Perfil no Cartinha de ${profile.displayName}`}
      >
        <header className="rc-ct-modal-topbar">
          <div className="rc-ct-modal-topbar-left">
            <CartinhaBrandIcon size={17} />
            <span>Cartinha · @{profile.nickname}</span>
          </div>
          <div className="rc-ct-modal-topbar-actions">
            <button
              type="button"
              className="rc-ct-ext-btn"
              onClick={() => openExternalSafe(profile.profileUrl)}
            >
              <IcLink size={13} /> Abrir no Cartinha ↗
            </button>
            <button type="button" className="rc-icon" aria-label="Fechar" onClick={onClose}>
              <IcClose size={16} />
            </button>
          </div>
        </header>

        <div className="rc-ct-modal-scroll">
          <CartinhaProfilePanel profile={profile} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function CartinhaConnectionsSettings({
  onError,
  onNotice,
}: {
  onError: (err: unknown) => void;
  onNotice?: (msg: string) => void;
}) {
  const [state, setState] = useState<CartinhaConnectionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [nickname, setNickname] = useState('');
  const [changing, setChanging] = useState(false);
  const [challenge, setChallenge] = useState<{code: string; profile: CartinhaPublicProfile} | null>(null);
  const [formErr, setFormErr] = useState('');
  const [previewModal, setPreviewModal] = useState(false);

  useEffect(() => {
    let alive = true;
    api<CartinhaConnectionState>('/connections/cartinha')
      .then(res => { if (alive) setState(res); })
      .catch(onError)
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  async function submitHandle(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormErr('');
    try {
      if (!challenge) {
        setChallenge(await api<{code:string;profile:CartinhaPublicProfile}>('/connections/cartinha/challenge','POST',{nickname}));
      } else {
        const next = await api<CartinhaConnectionState>('/connections/cartinha/verify','POST',{nickname});
        setState(next);
        setChallenge(null);
        setChanging(false);
        onNotice?.('Perfil confirmado! Você já pode remover o código da bio.');
      }
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Cartinha em manutenção');
    } finally { setBusy(false); }
  }

  async function syncNow() {
    if (busy) return;
    setBusy(true);
    setFormErr('');
    try {
      const next = await api<CartinhaConnectionState>('/connections/cartinha/sync', 'POST', {});
      setState(next);
      if (!next.syncError) onNotice?.('Estatísticas e chaveiro do Cartinha atualizados!');
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  }

  async function toggleShowOnProfile(nextVal: boolean) {
    if (busy || !state?.connected) return;
    setBusy(true);
    try {
      const next = await api<CartinhaConnectionState>('/connections/cartinha', 'PATCH', { show_on_profile: nextVal });
      setState(next);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (busy) return;
    setBusy(true);
    try {
      await api('/connections/cartinha', 'DELETE');
      setState({
        connected: false,
        showOnProfile: true,
        connectedAt: null,
        syncedAt: null,
        syncError: '',
        profile: null,
      });
      setNickname('');
      setChallenge(null);
      setChanging(false);
      onNotice?.('Conta do Cartinha desconectada.');
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rc-settings-stack">
      <div className="rc-ct-settings-card">
        <div className="rc-ct-settings-head">
          <div className="rc-ct-settings-brand">
            <div className="rc-ct-settings-badge">
              <CartinhaBrandIcon size={24} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>Cartinha (cartinha.net)</h3>
              <p className="rc-settings-desc" style={{ margin: '2px 0 0' }}>
                Vincule seu @ para exibir sua coleção no perfil. Qualquer álbum público pode ser consultado com /cartinha @apelido.
              </p>
            </div>
          </div>
          {state?.connected && (
            <span className="rc-account-pill" style={{ color: '#4ade80', borderColor: 'rgba(74, 222, 128, 0.35)' }}>
              ● Conectado
            </span>
          )}
        </div>

        {loading ? (
          <p className="rc-muted">Verificando conexão com o Cartinha…</p>
        ) : state?.connected && state.profile && !changing ? (
          <>
            <div className="rc-ct-connected-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <CartinhaAvatar
                  avatarUrl={state.profile.avatarUrl}
                  frameUrl={state.profile.avatarFrameUrl}
                  name={state.profile.displayName}
                  size={44}
                />
                <div>
                  <strong style={{ display: 'block', fontSize: 14 }}>{state.profile.displayName}</strong>
                  <small style={{ color: 'var(--ink-2)' }}>
                    @{state.profile.nickname} · {state.profile.stats.totalCards} cartas
                    {state.syncedAt ? ` · Sincronizado às ${new Date(state.syncedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}
                  </small>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="rc-secondary" disabled={busy} onClick={() => void syncNow()}>
                  {busy ? 'Sincronizando…' : '↻ Sincronizar agora'}
                </button>
                <button type="button" className="rc-secondary" onClick={() => setPreviewModal(true)}>
                  Ver vitrine completa
                </button>
                <button type="button" className="rc-secondary" disabled={busy} onClick={() => { setNickname(''); setChallenge(null); setChanging(true); }}>Alterar @</button>
                <button type="button" className="rc-danger-btn" disabled={busy} onClick={() => void disconnect()}>
                  Desconectar
                </button>
              </div>
            </div>

            {state.syncError && (
              <div className="rc-ct-error-note">
                {state.syncError}
              </div>
            )}

            <label className="rc-toggle-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <span>
                <strong style={{ display: 'block' }}>Exibir no meu perfil do ResenhaCast</strong>
                <small style={{ color: 'var(--ink-2)' }}>
                  Mostra o cartão interativo do Cartinha no seu Mini Perfil, nas DMs e na aba Cartinha do Perfil Completo.
                </small>
              </span>
              <input
                type="checkbox"
                checked={state.showOnProfile}
                disabled={busy}
                onChange={e => void toggleShowOnProfile(e.target.checked)}
              />
            </label>

            <div>
              <span className="rc-p-label">Pré-visualização no seu perfil (clique para abrir o chaveiro)</span>
              <div style={{ maxWidth: 340 }}>
                <CartinhaMiniCard profile={state.profile} onOpenShowcase={() => setPreviewModal(true)} />
              </div>
            </div>

            {previewModal && (
              <CartinhaShowcaseModal profile={state.profile} onClose={() => setPreviewModal(false)} />
            )}
          </>
        ) : (
          <form className="rc-ct-login-form" onSubmit={submitHandle}>
            {state?.syncError && <div className="rc-ct-error-note">{state.syncError}</div>}
            {state?.connected && <button type="button" className="rc-secondary" onClick={disconnect} disabled={busy}>Desconectar @{state.nickname}</button>}
            <label>
              Seu @ no Cartinha
              <input value={nickname} onChange={e => { setNickname(e.target.value); setChallenge(null); setFormErr(''); }}
                maxLength={41} autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="@thore" required disabled={busy} />
            </label>
            {challenge && (
              <>
                <CartinhaMiniCard profile={challenge.profile} />
                <p className="rc-settings-desc">Para confirmar que este perfil é seu, coloque o código abaixo na bio do Cartinha e salve. Ele vale por 10 minutos.</p>
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <code style={{userSelect:'all'}}>{challenge.code}</code>
                  <button type="button" className="rc-secondary" onClick={() => navigator.clipboard.writeText(challenge.code).then(() => onNotice?.('Código copiado.')).catch(onError)}>Copiar</button>
                  <button type="button" className="rc-secondary" onClick={() => openExternalSafe(challenge.profile.profileUrl)}>Abrir Cartinha ↗</button>
                </div>
              </>
            )}
            {formErr && <div role="alert" className="rc-ct-error-note">{formErr}</div>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="submit" className="rc-primary" disabled={busy || !nickname.trim()}>{busy ? 'Consultando…' : challenge ? 'Confirmar vínculo' : 'Buscar perfil'}</button>
              {challenge && <button className="rc-secondary" type="button" disabled={busy} onClick={() => setChallenge(null)}>Voltar</button>}
              {state?.connected && state.profile && <button className="rc-secondary" type="button" onClick={() => setChanging(false)}>Cancelar</button>}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
