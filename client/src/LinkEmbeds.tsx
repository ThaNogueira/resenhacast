import { Suspense, lazy, memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import { NearbyMedia } from './NearbyMedia';
import { api } from './community';
import { usePerformancePrefs } from './performance';

const MediaLightbox = lazy(() => import('./MediaLightbox').then(m => ({ default: m.MediaLightbox })));

const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;
const MAX_EMBEDS_PER_MESSAGE = 3;

type RemoteEmbed =
  | { provider: 'youtube'; title: string; author: string; thumbnailUrl: string }
  | { provider: 'fxtwitter'; url: string; author: { name: string; handle: string; avatarUrl: string }; text: string; createdAt: string; stats: { replies: number; reposts: number; likes: number; views: number }; media?: { type: 'video' | 'image'; url: string; thumbnailUrl: string; width: number; height: number } }
  | { provider: 'instagram'; url: string; author: { name: string; handle: string; avatarUrl: string }; text: string; createdAt: string; stats: { comments: number; likes: number }; media: { url: string; thumbnailUrl: string; width: number; height: number } }
  | { provider: 'facebook'; width: number; height: number };

type InvitePreview = { code: string; server_id: string; name: string; icon: string; expires_at: number; member_count: number; is_member: boolean };

function trimLinkPunctuation(value: string) {
  let url = value.replace(/[.,!?;:]+$/, '');
  while (url.endsWith(')')) {
    const opens = (url.match(/\(/g) ?? []).length;
    const closes = (url.match(/\)/g) ?? []).length;
    if (closes <= opens) break;
    url = url.slice(0, -1);
  }
  return url;
}

function safeHttpUrl(value: string) {
  const candidate = trimLinkPunctuation(value);
  try {
    const url = new URL(candidate);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch { return null; }
}

/** URLs outside Markdown code are the only URLs eligible for a preview. */
export function linksInMessage(text: string) {
  const withoutCode = text.replace(/```[\s\S]*?```|`[^`\n]+`/g, ' ');
  const links: URL[] = [];
  const seen = new Set<string>();
  for (const match of withoutCode.matchAll(URL_PATTERN)) {
    const url = safeHttpUrl(match[0]);
    if (!url || seen.has(url.href)) continue;
    seen.add(url.href);
    links.push(url);
    if (links.length === MAX_EMBEDS_PER_MESSAGE) break;
  }
  return links;
}

function youTubeVideoId(url: URL) {
  const host = url.hostname.toLowerCase();
  let id: string | null = null;
  if (host === 'youtu.be' || host === 'www.youtu.be') id = url.pathname.split('/').filter(Boolean)[0] ?? null;
  else if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const [kind, candidate] = url.pathname.split('/').filter(Boolean);
      if (kind === 'embed' || kind === 'shorts' || kind === 'live') id = candidate ?? null;
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

function fxTwitterStatusId(url: URL) {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const socialHosts = new Set(['x.com', 'twitter.com', 'mobile.twitter.com', 'fxtwitter.com', 'fixupx.com', 'vxtwitter.com']);
  if (!socialHosts.has(host)) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const statusAt = parts.findIndex(part => part === 'status' || part === 'statuses');
  const id = statusAt >= 0 ? parts[statusAt + 1] : null;
  return id && /^\d{2,20}$/.test(id) ? id : null;
}

function directMediaType(url: URL) {
  const path = url.pathname.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|avif)$/i.test(path)) return 'image' as const;
  if (/\.(mp4|webm|ogv|mov)$/i.test(path)) return 'video' as const;
  if (/\.(mp3|ogg|wav|m4a|aac|flac)$/i.test(path)) return 'audio' as const;
  return null;
}

function spotifyTarget(url: URL) {
  if (url.hostname.toLowerCase() !== 'open.spotify.com') return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const [type, id] = parts[0] === 'embed' ? parts.slice(1) : parts;
  return ['track', 'album', 'playlist', 'episode', 'show'].includes(type) && /^[A-Za-z0-9]{10,40}$/.test(id) ? { type, id } : null;
}

type SocialPlayerTarget = { provider: 'facebook' | 'instagram' | 'tiktok'; variant?: 'reel'; id?: string; src: string; label: string };

function socialPlayerTarget(url: URL): SocialPlayerTarget | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  if (host === 'facebook.com') {
    const isReel = parts[0] === 'reel' && /^\d{5,30}$/.test(parts[1] || '');
    const videoId = url.searchParams.get('v');
    const isVideo = (parts.includes('videos') && /^\d{5,30}$/.test(parts.at(-1) || '')) || /^\d{5,30}$/.test(videoId || '');
    const fbId = isReel ? parts[1] : (/^\d{5,30}$/.test(videoId || '') ? videoId! : (parts.includes('videos') ? parts.at(-1) : undefined));
    if (isReel || isVideo) return { provider: 'facebook', variant: isReel ? 'reel' : undefined, id: fbId, label: 'Facebook', src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url.href)}&show_text=false&width=${isReel ? 400 : 560}` };
  }
  if (host === 'instagram.com') {
    const kindAt = parts.findIndex(part => ['p', 'reel', 'tv'].includes(part));
    const kind = kindAt >= 0 ? parts[kindAt] : '';
    const id = kindAt >= 0 ? parts[kindAt + 1] : '';
    if (['p', 'reel', 'tv'].includes(kind) && /^[A-Za-z0-9_-]{5,40}$/.test(id || '')) {
      return { provider: 'instagram', label: 'Instagram', src: `https://www.instagram.com/${kind}/${id}/embed/captioned/` };
    }
  }
  if ((host === 'tiktok.com' || host === 'm.tiktok.com') && parts[0]?.startsWith('@') && parts[1] === 'video' && /^\d{15,25}$/.test(parts[2] || '')) {
    return { provider: 'tiktok', label: 'TikTok', src: `https://www.tiktok.com/player/v1/${parts[2]}?controls=1&description=1&music_info=1` };
  }
  return null;
}

function instagramReelId(url: URL) {
  if (url.hostname.toLowerCase().replace(/^www\./, '') !== 'instagram.com') return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const reelAt = parts.findIndex(part => part === 'reel');
  const id = reelAt >= 0 ? parts[reelAt + 1] : null;
  return id && /^[A-Za-z0-9_-]{5,40}$/.test(id) ? id : null;
}

function resenhaInviteCode(url: URL) {
  const trustedHosts = new Set(['app.resenhacast.online', window.location.hostname.toLowerCase()]);
  if (!trustedHosts.has(url.hostname.toLowerCase())) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const code = parts[0] === 'invite' ? parts[1] : null;
  return code && /^[A-Za-z0-9_-]{12,64}$/.test(code) ? code : null;
}

// Public provider metadata only. Invite and membership data never enter this cache.
const previews = new Map<string, { value: RemoteEmbed; expires: number }>();
function cachedPreview(key: string) {
  const hit = previews.get(key);
  return hit && hit.expires > Date.now() ? hit.value : undefined;
}

function useRemoteEmbed(provider: 'youtube' | 'fxtwitter' | 'instagram' | 'facebook', id: string) {
  const key = `/api/embeds/${provider}/${id}`;
  const [state, setState] = useState<{ value?: RemoteEmbed; failed: boolean }>(() => ({ value: cachedPreview(key), failed: false }));
  useEffect(() => {
    const value = cachedPreview(key);
    if (value) {
      setState(prev => prev.value === value ? prev : { value, failed: false });
      return;
    }
    const controller = new AbortController();
    fetch(key, { credentials: 'same-origin', signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error('Embed indisponível'); return (await response.json()).embed as RemoteEmbed; })
      .then(value => {
        if (controller.signal.aborted) return;
        previews.delete(key);
        if (previews.size >= 96) previews.delete(previews.keys().next().value!);
        previews.set(key, { value, expires: Date.now() + 120_000 });
        setState({ value, failed: false });
      })
      .catch(() => { if (!controller.signal.aborted) setState({ failed: true }); });
    return () => controller.abort();
  }, [key]);
  return state;
}

function useInviteEmbed(code: string) {
  const [state, setState] = useState<{ value?: InvitePreview; failed: boolean }>({ failed: false });
  useEffect(() => {
    let cancelled = false;
    setState({ failed: false });
    api<{ invite: InvitePreview }>(`/invites/${encodeURIComponent(code)}`)
      .then(result => { if (!cancelled) setState({ value: result.invite, failed: false }); })
      .catch(() => { if (!cancelled) setState({ failed: true }); });
    return () => { cancelled = true; };
  }, [code]);
  return state;
}

function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return <a className={className} href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}

function GenericLinkEmbed({ url }: { url: URL }) {
  const label = url.pathname === '/' ? url.hostname : `${url.hostname}${url.pathname}`;
  return <ExternalLink className="rc-link-embed rc-generic-link-embed" href={url.href}><span className="rc-link-embed-icon" aria-hidden="true">↗</span><span className="rc-link-embed-copy"><strong>{url.hostname}</strong><span title={url.href}>{label}</span></span><span className="rc-link-embed-open">Abrir</span></ExternalLink>;
}

function YouTubeEmbed({ id, href }: { id: string; href: string }) {
  const { value, failed } = useRemoteEmbed('youtube', id);
  const metadata = value?.provider === 'youtube' ? value : null;
  const source = `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`;
  return <figure className="rc-link-embed rc-youtube-embed"><div className="rc-embed-heading"><span>YouTube</span>{metadata ? <ExternalLink href={href}>{metadata.author}</ExternalLink> : <span>{failed ? 'Vídeo' : 'Carregando…'}</span>}</div>{metadata && <ExternalLink className="rc-embed-title" href={href}>{metadata.title}</ExternalLink>}<iframe title="Vídeo do YouTube" src={source} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /></figure>;
}

const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format;

function FxTwitterEmbed({ id, fallbackHref }: { id: string; fallbackHref: string }) {
  const { value, failed } = useRemoteEmbed('fxtwitter', id);
  const embed = value?.provider === 'fxtwitter' ? value : null;
  if (failed) return <GenericLinkEmbed url={new URL(fallbackHref)} />;
  if (!embed) return <div className="rc-link-embed rc-social-skeleton" aria-label="Carregando prévia do post">Carregando prévia do post…</div>;
  const timestamp = embed.createdAt ? new Date(embed.createdAt).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  return <article className="rc-link-embed rc-social-embed"><ExternalLink className="rc-social-author" href={embed.url}>{embed.author.avatarUrl ? <img src={embed.author.avatarUrl} alt="" referrerPolicy="no-referrer" /> : <span className="rc-social-avatar" aria-hidden="true">𝕏</span>}<span><strong>{embed.author.name}</strong><small>@{embed.author.handle}</small></span></ExternalLink>{embed.text && <p className="rc-social-text">{embed.text}</p>}<div className="rc-social-stats" aria-label="Estatísticas do post"><span>💬 {compact(embed.stats.replies)}</span><span>🔁 {compact(embed.stats.reposts)}</span><span>♥ {compact(embed.stats.likes)}</span><span>◉ {compact(embed.stats.views)}</span></div>{embed.media?.type === 'video' && <video className="rc-social-media" controls playsInline preload="metadata" poster={embed.media.thumbnailUrl || undefined}><source src={`/api/embeds/fxtwitter/${id}/media`} type="video/mp4" /></video>}{embed.media?.type === 'image' && <ExternalLink className="rc-social-image" href={embed.url}><img src={embed.media.url} alt="Imagem anexada ao post" referrerPolicy="no-referrer" /></ExternalLink>}<footer><span aria-hidden="true">𝕏</span> FxTwitter {timestamp && <>· <time>{timestamp}</time></>}</footer></article>;
}

function ExpandableCaption({ text }: { text: string }) {
  const clean = text.trim();
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const [textEl, setTextEl] = useState<HTMLParagraphElement | null>(null);

  useEffect(() => {
    setExpanded(false);
  }, [clean]);

  useEffect(() => {
    if (!textEl || expanded) return;
    const measure = () => {
      setCanExpand(textEl.scrollHeight > textEl.clientHeight + 1);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(textEl);
    return () => observer.disconnect();
  }, [textEl, clean, expanded]);

  if (!clean) return null;
  return (
    <div className="rc-social-caption">
      <p ref={setTextEl} className={`rc-social-text${expanded ? '' : ' rc-social-text-clamped'}`}>{clean}</p>
      {(canExpand || expanded) && (
        <button
          type="button"
          className="rc-social-more"
          aria-expanded={expanded}
          onClick={() => setExpanded(prev => !prev)}
        >
          {expanded ? 'Ver menos' : 'Ver mais'}
        </button>
      )}
    </div>
  );
}

function InstagramEmbed({ id, fallbackHref }: { id: string; fallbackHref: string }) {
  const { value, failed } = useRemoteEmbed('instagram', id);
  const embed = value?.provider === 'instagram' ? value : null;
  if (failed) return <SocialPlayerEmbed target={{ provider: 'instagram', label: 'Instagram', src: `https://www.instagram.com/reel/${id}/embed/captioned/` }} href={fallbackHref} />;
  if (!embed) return <div className="rc-link-embed rc-social-skeleton" aria-label="Carregando prévia do Reel">Carregando prévia do Reel…</div>;
  const timestamp = embed.createdAt ? new Date(embed.createdAt).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const profileHref = `https://www.instagram.com/${encodeURIComponent(embed.author.handle)}/`;
  return <article className="rc-link-embed rc-social-embed rc-instagram-native-embed">
    <ExternalLink className="rc-social-author" href={profileHref}>{embed.author.avatarUrl ? <img src={embed.author.avatarUrl} alt="" referrerPolicy="no-referrer" /> : <span className="rc-social-avatar" aria-hidden="true">◎</span>}<span><strong>{embed.author.name}</strong><small>@{embed.author.handle}</small></span></ExternalLink>
    {embed.text && <ExpandableCaption text={embed.text} />}
    <div className="rc-social-stats" aria-label="Estatísticas do Reel"><span>♥ {compact(embed.stats.likes)}</span><span>💬 {compact(embed.stats.comments)}</span></div>
    <video className="rc-social-media rc-instagram-native-media" controls playsInline preload="metadata" poster={embed.media.thumbnailUrl || undefined}><source src={`/api/embeds/instagram/${id}/media`} type="video/mp4" /></video>
    <footer><span aria-hidden="true">◎</span> Instagram {timestamp && <>· <time>{timestamp}</time></>}</footer>
  </article>;
}

function InviteEmbed({ code, fallbackHref }: { code: string; fallbackHref: string }) {
  const { value: invite, failed } = useInviteEmbed(code);
  const [accepting, setAccepting] = useState(false);
  const [joined, setJoined] = useState(false);
  if (failed) return <GenericLinkEmbed url={new URL(fallbackHref)} />;
  if (!invite) return <div className="rc-link-embed rc-social-skeleton" aria-label="Carregando convite">Carregando convite…</div>;
  const alreadyJoined = joined || invite.is_member;
  async function accept() {
    if (accepting || alreadyJoined) return;
    setAccepting(true);
    try {
      const result = await api<{ serverId: string }>(`/invites/${encodeURIComponent(code)}/accept`, 'POST', {});
      setJoined(true);
      window.dispatchEvent(new CustomEvent('resenhacast:invite-accepted', { detail: { serverId: result.serverId } }));
    } finally { setAccepting(false); }
  }
  return <article className="rc-link-embed rc-invite-embed">
    <div className="rc-invite-identity"><span className="rc-invite-icon" aria-hidden="true">{invite.icon ? <img src={invite.icon} alt="" /> : invite.name.slice(0, 2).toUpperCase()}</span><span><small>CONVITE PARA SERVIDOR</small><strong>{invite.name}</strong><em>{invite.member_count === 1 ? '1 pessoa no servidor' : `${compact(invite.member_count)} pessoas no servidor`}</em></span></div>
    <div className="rc-invite-actions"><span>Servidor privado · ResenhaCast</span><button type="button" className="rc-primary" disabled={accepting || alreadyJoined} onClick={() => { void accept(); }}>{alreadyJoined ? 'Você já entrou' : accepting ? 'Entrando…' : 'Aceitar convite'}</button></div>
  </article>;
}

export function isGifMediaUrl(value: string): boolean {
  const s = value.trim();
  if (/^\/api\/gifs\/file\/[0-9a-f-]{36}$/i.test(s)) return true;
  if (!/^https?:\/\//i.test(s)) return false;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const h = u.hostname.toLowerCase();
    const p = u.pathname.toLowerCase();
    if (p.endsWith('.gif')) return true;
    if ((h.endsWith('.tenor.com') || h.endsWith('.giphy.com') || h.endsWith('.klipy.com')) && /\.(gif|webp)$/i.test(p)) {
      return true;
    }
  } catch {}
  return false;
}

export const ChatGifCard = memo(function ChatGifCard({ url, title = 'GIF' }: { url: string; title?: string }) {
  const [fav, setFav] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  async function toggleFav() {
    if (busy) return;
    setBusy(true);
    try {
      const source = url.startsWith('/api/gifs/') ? 'resenha' : url.includes('tenor.com') ? 'tenor' : url.includes('giphy.com') ? 'giphy' : url.includes('klipy.com') ? 'klipy' : 'external';
      const res = await api<{ favorited: boolean }>('/gifs/favorites', 'POST', {
        key: url,
        title,
        url,
        preview_url: url,
        source,
      });
      setFav(res.favorited);
    } catch {}
    setBusy(false);
  }

  return (
    <div className="rc-chat-gif-card">
      <button type="button" className="rc-attachment-open" onClick={() => setOpen(true)} aria-label="Ampliar GIF"><img src={url} alt={title} loading="lazy" decoding="async" referrerPolicy="no-referrer" /></button>
      {open && <Suspense fallback={null}><MediaLightbox src={url} name="gif" onClose={() => setOpen(false)} /></Suspense>}
      <button
        type="button"
        className={`rc-gif-fav-btn ${fav ? 'active' : ''}`}
        title={fav ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
        aria-label={fav ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
        onClick={() => void toggleFav()}
      >
        ★
      </button>
    </div>
  );
});

function DirectMediaEmbed({ url, type }: { url: URL; type: 'image' | 'video' | 'audio' }) {
  if (type === 'image' && isGifMediaUrl(url.href)) {
    return <ChatGifCard url={url.href} />;
  }
  return <DirectMediaFigure url={url} type={type} />;
}

function DirectMediaFigure({ url, type }: { url: URL; type: 'image' | 'video' | 'audio' }) {
  const [open, setOpen] = useState(false);
  return <figure className={`rc-link-embed rc-direct-media rc-direct-${type}`}>{type === 'image' && <button type="button" className="rc-attachment-open" onClick={() => setOpen(true)} aria-label="Ampliar imagem"><img src={url.href} alt="Imagem compartilhada no chat" loading="lazy" decoding="async" referrerPolicy="no-referrer" /></button>}{open && <Suspense fallback={null}><MediaLightbox src={url.href} name={url.pathname.split('/').pop() || 'imagem'} onClose={() => setOpen(false)} /></Suspense>}{type === 'video' && <video controls playsInline preload="metadata"><source src={url.href} /></video>}{type === 'audio' && <audio controls preload="none"><source src={url.href} /></audio>}<figcaption>{url.hostname}</figcaption></figure>;
}

function SpotifyEmbed({ type, id }: { type: string; id: string }) {
  return <iframe className="rc-link-embed rc-spotify-embed" title="Player do Spotify" src={`https://open.spotify.com/embed/${type}/${id}?utm_source=resenhacast`} loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" />;
}

function FacebookPlayerEmbed({ target, href }: { target: SocialPlayerTarget; href: string }) {
  const { value } = useRemoteEmbed('facebook', target.id || '');
  const dims = value?.provider === 'facebook' && value.width > 0 && value.height > 0 ? value : null;
  const portrait = dims ? dims.width < dims.height : target.variant === 'reel';
  const figureStyle = dims
    ? { maxWidth: portrait ? `min(400px, calc(72vh * ${(dims.width / dims.height).toFixed(4)}))` : '560px' }
    : undefined;
  const iframeStyle = dims
    ? { aspectRatio: `${dims.width} / ${dims.height}`, minHeight: 0, maxHeight: 'none' }
    : undefined;
  const src = dims
    ? `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(href)}&show_text=false&width=${portrait ? 400 : 560}`
    : target.src;
  return <figure className={`rc-link-embed rc-social-player-embed rc-facebook-embed ${portrait ? 'rc-facebook-reel' : ''}`} style={figureStyle}>
    <div className="rc-embed-heading"><span>{target.label}</span><ExternalLink href={href}>Abrir original</ExternalLink></div>
    <iframe title="Vídeo do Facebook" src={src} style={iframeStyle} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture; web-share" allowFullScreen />
  </figure>;
}

function SocialPlayerEmbed({ target, href }: { target: SocialPlayerTarget; href: string }) {
  if (target.provider === 'facebook' && target.id) return <FacebookPlayerEmbed target={target} href={href} />;
  return <figure className={`rc-link-embed rc-social-player-embed rc-${target.provider}-embed ${target.variant ? `rc-${target.provider}-${target.variant}` : ''}`}>
    <div className="rc-embed-heading"><span>{target.label}</span><ExternalLink href={href}>Abrir original</ExternalLink></div>
    <iframe title={`Vídeo do ${target.label}`} src={target.src} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture; web-share" allowFullScreen />
  </figure>;
}

function OnDemandEmbedGate({ label, url, children }: { label: string; url: string; children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  if (loaded) return <>{children}</>;
  return (
    <div className="rc-link-embed rc-ondemand-embed">
      <div className="rc-ondemand-copy">
        <strong>{label}</strong>
        <span title={url}>{url}</span>
      </div>
      <div className="rc-ondemand-actions">
        <button type="button" className="rc-secondary" onClick={() => setLoaded(true)}>Carregar prévia</button>
        <ExternalLink className="rc-link-embed-open" href={url}>Abrir</ExternalLink>
      </div>
    </div>
  );
}

/** Known providers only: metadata is never fetched from arbitrary user supplied URLs. */
export const LinkEmbeds = memo(function LinkEmbeds({ text }: { text: string }) {
  const links = useMemo(() => linksInMessage(text), [text]);
  if (!links.length) return null;
  return <PreviewList links={links} />;
});

function PreviewList({ links }: { links: URL[] }) {
  const deferHeavy = !usePerformancePrefs().autoEmbeds;
  return <div className="rc-link-embeds" aria-label="Prévias de links">{links.map(url => {
    const videoId = youTubeVideoId(url), statusId = fxTwitterStatusId(url), reelId = instagramReelId(url), inviteCode = resenhaInviteCode(url), media = directMediaType(url), spotify = spotifyTarget(url), socialPlayer = socialPlayerTarget(url);
    if (videoId) {
      const node = <YouTubeEmbed id={videoId} href={url.href} />;
      return deferHeavy ? <OnDemandEmbedGate key={url.href} label="YouTube (iframe)" url={url.href}>{node}</OnDemandEmbedGate> : <NearbyMedia key={url.href}>{node}</NearbyMedia>;
    }
    if (statusId) {
      const node = <FxTwitterEmbed id={statusId} fallbackHref={url.href} />;
      return deferHeavy ? <OnDemandEmbedGate key={url.href} label="X / Twitter" url={url.href}>{node}</OnDemandEmbedGate> : <NearbyMedia key={url.href}>{node}</NearbyMedia>;
    }
    if (reelId) {
      const node = <InstagramEmbed id={reelId} fallbackHref={url.href} />;
      return deferHeavy ? <OnDemandEmbedGate key={url.href} label="Instagram Reel" url={url.href}>{node}</OnDemandEmbedGate> : <NearbyMedia key={url.href}>{node}</NearbyMedia>;
    }
    if (inviteCode) return <InviteEmbed key={url.href} code={inviteCode} fallbackHref={url.href} />;
    if (media === 'video') return <NearbyMedia key={url.href}><DirectMediaEmbed url={url} type={media} /></NearbyMedia>;
    if (media) return <DirectMediaEmbed key={url.href} url={url} type={media} />;
    if (spotify) {
      const node = <SpotifyEmbed {...spotify} />;
      return deferHeavy ? <OnDemandEmbedGate key={url.href} label="Spotify (player)" url={url.href}>{node}</OnDemandEmbedGate> : <NearbyMedia key={url.href}>{node}</NearbyMedia>;
    }
    if (socialPlayer) {
      const node = <SocialPlayerEmbed target={socialPlayer} href={url.href} />;
      return deferHeavy ? <OnDemandEmbedGate key={url.href} label={socialPlayer.label} url={url.href}>{node}</OnDemandEmbedGate> : <NearbyMedia key={url.href}>{node}</NearbyMedia>;
    }
    return <GenericLinkEmbed key={url.href} url={url} />;
  })}</div>;
}
