const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;
const MAX_EMBEDS_PER_MESSAGE = 3;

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
  } catch {
    return null;
  }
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
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    id = url.pathname.split('/').filter(Boolean)[0] ?? null;
  } else if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const [kind, candidate] = url.pathname.split('/').filter(Boolean);
      if (kind === 'embed' || kind === 'shorts' || kind === 'live') id = candidate ?? null;
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

function YouTubeEmbed({ id }: { id: string }) {
  const source = `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`;
  return (
    <figure className="rc-link-embed rc-youtube-embed">
      <iframe
        title="Vídeo do YouTube"
        src={source}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
      />
      <figcaption>Prévia do YouTube</figcaption>
    </figure>
  );
}

function GenericLinkEmbed({ url }: { url: URL }) {
  const label = url.pathname === '/' ? url.hostname : `${url.hostname}${url.pathname}`;
  return (
    <a className="rc-link-embed rc-generic-link-embed" href={url.href} target="_blank" rel="noopener noreferrer">
      <span className="rc-link-embed-icon" aria-hidden="true">↗</span>
      <span className="rc-link-embed-copy">
        <strong>{url.hostname}</strong>
        <span title={url.href}>{label}</span>
      </span>
      <span className="rc-link-embed-open">Abrir</span>
    </a>
  );
}

/**
 * Renders previews without an unfettered Open Graph fetch. Generic links remain
 * local cards; YouTube gets its documented, privacy-enhanced iframe endpoint.
 */
export function LinkEmbeds({ text }: { text: string }) {
  const links = linksInMessage(text);
  if (!links.length) return null;
  return (
    <div className="rc-link-embeds" aria-label="Prévias de links">
      {links.map(url => {
        const videoId = youTubeVideoId(url);
        return videoId
          ? <YouTubeEmbed key={url.href} id={videoId} />
          : <GenericLinkEmbed key={url.href} url={url} />;
      })}
    </div>
  );
}
