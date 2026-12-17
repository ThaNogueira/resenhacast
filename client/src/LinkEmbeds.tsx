import { useEffect, useState, type ReactNode } from 'react';

const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;
const MAX_EMBEDS_PER_MESSAGE = 3;

type RemoteEmbed =
  | { provider: 'youtube'; title: string; author: string; thumbnailUrl: string }
  | { provider: 'fxtwitter'; url: string; author: { name: string; handle: string; avatarUrl: string }; text: string; createdAt: string; stats: { replies: number; reposts: number; likes: number; views: number }; media?: { type: 'video' | 'image'; url: string; thumbnailUrl: string; width: number; height: number } };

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

type SocialPlayerTarget = { provider: 'facebook' | 'instagram' | 'tiktok'; variant?: 'reel'; src: string; label: string };

function socialPlayerTarget(url: URL): SocialPlayerTarget | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  if (host === 'facebook.com') {
    const isReel = parts[0] === 'reel' && /^\d{5,30}$/.test(parts[1] || '');
    const videoId = url.searchParams.get('v');
    const isVideo = (parts.includes('videos') && /^\d{5,30}$/.test(parts.at(-1) || '')) || /^\d{5,30}$/.test(videoId || '');
    if (isReel || isVideo) return { provider: 'facebook', variant: isReel ? 'reel' : undefined, label: 'Facebook', src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url.href)}&show_text=false&width=560` };
  }
  if (host === 'instagram.com' && ['p', 'reel', 'tv'].includes(parts[0]) && /^[A-Za-z0-9_-]{5,40}$/.test(parts[1] || '')) {
    return { provider: 'instagram', label: 'Instagram', src: `https://www.instagram.com/${parts[0]}/${parts[1]}/embed/captioned/` };
  }
  if ((host === 'tiktok.com' || host === 'm.tiktok.com') && parts[0]?.startsWith('@') && parts[1] === 'video' && /^\d{15,25}$/.test(parts[2] || '')) {
    return { provider: 'tiktok', label: 'TikTok', src: `https://www.tiktok.com/player/v1/${parts[2]}?controls=1&description=1&music_info=1` };
  }
  return null;
}

function useRemoteEmbed(provider: 'youtube' | 'fxtwitter', id: string) {
  const [state, setState] = useState<{ value?: RemoteEmbed; failed: boolean }>({ failed: false });
  useEffect(() => {
    const controller = new AbortController();
    setState({ failed: false });
    fetch(`/api/embeds/${provider}/${id}`, { credentials: 'same-origin', signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error('Embed indisponível'); return (await response.json()).embed as RemoteEmbed; })
      .then(value => { if (!controller.signal.aborted) setState({ value, failed: false }); })
      .catch(() => { if (!controller.signal.aborted) setState({ failed: true }); });
    return () => controller.abort();
  }, [provider, id]);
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

function compact(value: number) { return new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(value); }

function FxTwitterEmbed({ id, fallbackHref }: { id: string; fallbackHref: string }) {
  const { value, failed } = useRemoteEmbed('fxtwitter', id);
  const embed = value?.provider === 'fxtwitter' ? value : null;
  if (failed) return <GenericLinkEmbed url={new URL(fallbackHref)} />;
  if (!embed) return <div className="rc-link-embed rc-social-skeleton" aria-label="Carregando prévia do post">Carregando prévia do post…</div>;
  const timestamp = embed.createdAt ? new Date(embed.createdAt).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  return <article className="rc-link-embed rc-social-embed"><ExternalLink className="rc-social-author" href={embed.url}>{embed.author.avatarUrl ? <img src={embed.author.avatarUrl} alt="" referrerPolicy="no-referrer" /> : <span className="rc-social-avatar" aria-hidden="true">𝕏</span>}<span><strong>{embed.author.name}</strong><small>@{embed.author.handle}</small></span></ExternalLink>{embed.text && <p className="rc-social-text">{embed.text}</p>}<div className="rc-social-stats" aria-label="Estatísticas do post"><span>💬 {compact(embed.stats.replies)}</span><span>🔁 {compact(embed.stats.reposts)}</span><span>♥ {compact(embed.stats.likes)}</span><span>◉ {compact(embed.stats.views)}</span></div>{embed.media?.type === 'video' && <video className="rc-social-media" controls playsInline preload="metadata" poster={embed.media.thumbnailUrl || undefined}><source src={`/api/embeds/fxtwitter/${id}/media`} type="video/mp4" /></video>}{embed.media?.type === 'image' && <ExternalLink className="rc-social-image" href={embed.url}><img src={embed.media.url} alt="Imagem anexada ao post" referrerPolicy="no-referrer" /></ExternalLink>}<footer><span aria-hidden="true">𝕏</span> FxTwitter {timestamp && <>· <time>{timestamp}</time></>}</footer></article>;
}

function DirectMediaEmbed({ url, type }: { url: URL; type: 'image' | 'video' | 'audio' }) {
  return <figure className={`rc-link-embed rc-direct-media rc-direct-${type}`}>{type === 'image' && <ExternalLink href={url.href}><img src={url.href} alt="Imagem compartilhada no chat" referrerPolicy="no-referrer" /></ExternalLink>}{type === 'video' && <video controls playsInline preload="metadata"><source src={url.href} /></video>}{type === 'audio' && <audio controls preload="metadata"><source src={url.href} /></audio>}<figcaption>{url.hostname}</figcaption></figure>;
}

function SpotifyEmbed({ type, id }: { type: string; id: string }) {
  return <iframe className="rc-link-embed rc-spotify-embed" title="Player do Spotify" src={`https://open.spotify.com/embed/${type}/${id}?utm_source=resenhacast`} loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" />;
}

function SocialPlayerEmbed({ target, href }: { target: SocialPlayerTarget; href: string }) {
  return <figure className={`rc-link-embed rc-social-player-embed rc-${target.provider}-embed ${target.variant ? `rc-${target.provider}-${target.variant}` : ''}`}>
    <div className="rc-embed-heading"><span>{target.label}</span><ExternalLink href={href}>Abrir original</ExternalLink></div>
    <iframe title={`Vídeo do ${target.label}`} src={target.src} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture; web-share" allowFullScreen />
  </figure>;
}

/** Known providers only: metadata is never fetched from arbitrary user supplied URLs. */
export function LinkEmbeds({ text }: { text: string }) {
  const links = linksInMessage(text);
  if (!links.length) return null;
  return <div className="rc-link-embeds" aria-label="Prévias de links">{links.map(url => {
    const videoId = youTubeVideoId(url), statusId = fxTwitterStatusId(url), media = directMediaType(url), spotify = spotifyTarget(url), socialPlayer = socialPlayerTarget(url);
    if (videoId) return <YouTubeEmbed key={url.href} id={videoId} href={url.href} />;
    if (statusId) return <FxTwitterEmbed key={url.href} id={statusId} fallbackHref={url.href} />;
    if (media) return <DirectMediaEmbed key={url.href} url={url} type={media} />;
    if (spotify) return <SpotifyEmbed key={url.href} {...spotify} />;
    if (socialPlayer) return <SocialPlayerEmbed key={url.href} target={socialPlayer} href={url.href} />;
    return <GenericLinkEmbed key={url.href} url={url} />;
  })}</div>;
}
