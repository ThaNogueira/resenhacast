import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, apiUpload } from './community';
import { IcClose, IcFilm, IcFolder, IcPlus, IcTrash, IcSearch, IcChevronDown } from './icons';
import CinemaPlayer, { clock } from './CinemaPlayer';
import './cineminha.css';

export type CinemaSubtitleTrack = {
  id: string;
  label: string;
  language: string;
  source: 'embedded' | 'torrent' | 'uploaded';
  url: string;
};

export type MagnetFileItem = {
  index: number;
  name: string;
  relativePath: string;
  size: number;
  ext: string;
  compatible: boolean;
  remuxable?: boolean;
  buffered?: boolean;
  mime: string;
};

export type CachedTorrent = {
  infoHash: string;
  uri: string;
  name: string;
  selectedFileName: string;
  selectedFileIndex: number | null;
  progress: number;
  downloaded: number;
  totalSize: number;
  storageMode: 'temp' | 'permanent';
  active: boolean;
  updatedAt: number;
  expiresAt: number;
};

export type MagnetSnapshot = {
  status: string;
  infoHash: string;
  name: string;
  message: string;
  engineAvailable: boolean;
  storageMode: 'temp' | 'permanent';
  quality: '480' | '720' | '1080';
  peers: number;
  downloadSpeed: number;
  progress: number;
  downloaded: number;
  totalSize: number;
  duration: number;
  playbackMode: 'direct' | 'hls';
  hlsRevision: number;
  hlsTag?: string;
  hlsBaseOffset: number;
  hlsFinished?: boolean;
  readySeconds: number;
  readyForRoom: boolean;
  selectedAudioIndex: number;
  audioTracks: { index: number; streamIndex: number; language: string; title: string; codec: string }[];
  embeddedSubs: { index: number; streamIndex: number; language: string; title: string; codec: string }[];
  torrentSubs: { index: number; name: string; relativePath: string; size: number }[];
  files: MagnetFileItem[];
  selectedFileIndex: number | null;
  downloadComplete: boolean;
  permanentVideoId?: string | null;
  permanentSaving?: boolean;
};

export type CinemaQueueItem = {
  qid: string;
  sourceType: 'library' | 'magnet' | 'youtube';
  videoId?: string;
  youtubeId?: string;
  magnetUri?: string;
  magnetInfoHash?: string;
  magnetFileIndex?: number;
  storageMode?: 'temp' | 'permanent';
  quality?: '480' | '720' | '1080';
  title: string;
  duration: number;
  thumb?: number;
  addedById: string;
  addedByName: string;
  addedAt: number;
  resume?: boolean;
};

export type CinemaState = {
  version: number;
  now: number;
  queue?: CinemaQueueItem[];
  session: null | {
    id: string;
    position: number;
    duration: number;
    at: number;
    playing: boolean;
    buffering?: boolean;
    version: number;
    starterId?: string;
    starterName?: string;
    sourceType?: 'library' | 'magnet' | 'youtube';
    youtubeId?: string;
    title?: string;
    remux?: boolean;
    playbackMode?: 'direct' | 'hls';
    hlsRevision?: number;
    hlsTag?: string;
    hlsBaseOffset?: number;
    hlsReadySeconds?: number;
    hlsFinished?: boolean;
    bufferedUntil?: number;
    subtitles?: CinemaSubtitleTrack[];
    activeSubtitleId?: string | null;
  };
};
export type YouTubeSearchItem = {
  videoId: string;
  title: string;
  author: string;
  duration: string;
  views: string;
  thumbnail: string;
};
export type Video = {
  id: string;
  title: string;
  folder: string | null;
  editable: boolean;
  status: 'upload' | 'probing' | 'queued' | 'ready' | 'failed';
  size: number;
  received: number;
  original: string | null;
  height: number;
  duration: number;
  thumb: number;
  last_played: number | null;
  resume: number;
  error: string | null;
  qualities: { height: number; status: 'available' | 'queued' | 'encoding' | 'ready' | 'failed' }[];
  metadata: null | {
    name: string;
    kind: 'tv' | 'movie';
    year: string;
    overview: string;
    rating: string;
    cast: string[];
    poster: string | null;
  };
};
type Library = CinemaState & {
  canDeleteVideos: boolean;
  isAdmin?: boolean;
  myUserId?: string;
  videos: Video[];
  folders: { id: string; name: string; editable: boolean }[];
  tmdb: boolean;
  free: number;
};
type PendingConfirm =
  | {
      kind: 'replace-library';
      video: Video;
      resume: boolean;
      title: string;
    }
  | {
      kind: 'replace-magnet';
      title: string;
      magnetUri?: string;
      fileIndex?: number | null;
    }
  | {
      kind: 'replace-youtube';
      youtubeUrl: string;
      title: string;
    }
  | {
      kind: 'delete-folder';
      folderId: string;
      folderName: string;
    };
type Props = {
  channelId: string;
  channelName: string;
  stage: HTMLDivElement | null;
  onWatch: () => void;
  onLeave: () => void;
  open: boolean;
  onOpen?: () => void;
  event: CinemaState | null;
  magnetEvent?: Record<string, any> | null;
  revision: number;
  onClose: () => void;
  volume?: number;
  muted?: boolean;
  onVolumeChange?: (v: number) => void;
  onMutedChange?: (m: boolean) => void;
};
const bytes = (size: number) =>
  size >= 1024 ** 3 ? (size / 1024 ** 3).toFixed(1) + ' GiB' : Math.ceil(size / 1024 ** 2) + ' MiB';
const playable = (v: Video) =>
  v.status === 'ready' && (!!v.original || v.qualities.some((q) => q.status === 'ready'));
const label = (v: Video) =>
  v.status === 'upload'
    ? 'Envio · ' + Math.floor((100 * v.received) / v.size) + '%'
    : v.error ||
      (playable(v)
        ? clock(v.duration)
        : v.qualities.some((q) => q.status === 'failed')
          ? 'Falha na conversão'
          : 'Preparando…');
async function fingerprint(file: File) {
  const sample = new Blob([file.size + '-' + file.lastModified, file.slice(0, 65536), file.slice(-65536)]);
  const digest = await crypto.subtle.digest('SHA-256', await sample.arrayBuffer());
  return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('');
}
const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function displayTitle(v: Video) {
  // Preserve the episode number even when TMDB returns a series title.
  const episode = v.title.match(/\bS(\d{1,2})E(\d{1,3})\b/i);
  if (!v.metadata) return v.title;
  return episode
    ? v.metadata.name + ' · T' + Number(episode[1]) + ' E' + Number(episode[2])
    : v.metadata.name;
}
function PlayIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M6 3v18l15-9z" />
    </svg>
  );
}
function InfoIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5m0-9v.5" />
    </svg>
  );
}
function Cover({ v, url, landscape }: { v: Video; url: string; landscape?: boolean }) {
  const [failed, setFailed] = useState('');
  const poster = landscape && v.thumb ? null : v.metadata?.poster;
  const src = poster && poster !== failed ? poster : v.thumb ? url + '/cover' : null;
  return (
    <div className={'cin-cover' + (src && src === poster ? ' cin-poster' : '')}>
      {src && src !== failed ? (
        <img loading="lazy" alt="" src={src} referrerPolicy="no-referrer" onError={() => setFailed(src)} />
      ) : (
        <IcFilm size={38} />
      )}
    </div>
  );
}
function DeleteFilm({ live, onDelete }: { live: boolean; onDelete: () => Promise<boolean> }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  if (!confirming)
    return (
      <button type="button" className="cin-delete" onClick={() => setConfirming(true)}>
        <IcTrash size={15} /> Excluir filme
      </button>
    );
  return (
    <div
      className="cin-delete-confirm"
      role="alertdialog"
      aria-label="Excluir filme?"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !pending) {
          e.stopPropagation();
          setConfirming(false);
        }
      }}
    >
      <strong>Excluir filme?</strong>
      <p>
        {live && 'A sessão vai terminar para todos. '}O original e todas as versões serão apagados da
        biblioteca. Essa ação é permanente.
      </p>
      <div className="cin-row">
        <button autoFocus className="rc-secondary" disabled={pending} onClick={() => setConfirming(false)}>
          Cancelar
        </button>
        <button
          className="cin-delete"
          disabled={pending}
          onClick={async () => {
            setPending(true);
            if (!(await onDelete())) setPending(false);
          }}
        >
          <IcTrash size={15} /> {pending ? 'Excluindo…' : 'Confirmar exclusão'}
        </button>
      </div>
    </div>
  );
}
function Shelf({ name, rail, children }: { name: string; rail: boolean; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ before: false, after: false });
  useEffect(() => {
    const el = track.current;
    if (!rail || !el) return;
    const measure = () => {
      const before = el.scrollLeft > 1;
      const after = el.scrollWidth - el.clientWidth - el.scrollLeft > 1;
      setEdges((old) => (old.before === before && old.after === after ? old : { before, after }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    el.addEventListener('scroll', measure);
    measure();
    return () => {
      el.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, [rail, Array.isArray(children) ? children.length : 1]);
  return (
    <section className="cin-shelf" aria-label={name}>
      <div className="cin-row">
        <h3 className="cin-grow">{name}</h3>
        {rail &&
          (edges.before || edges.after) &&
          [-1, 1].map((dir) => (
            <button
              key={dir}
              className="rc-icon"
              aria-label={dir === 1 ? 'Próximos títulos' : 'Títulos anteriores'}
              disabled={dir === 1 ? !edges.after : !edges.before}
              onClick={() => {
                const el = track.current!;
                el.scrollBy({
                  left: dir * el.clientWidth * 0.85,
                  behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
                });
              }}
            >
              <IcChevronDown size={16} style={{ transform: 'rotate(' + (dir === 1 ? -90 : 90) + 'deg)' }} />
            </button>
          ))}
      </div>
      <div ref={track} className={rail ? 'cin-grid cin-rail' : 'cin-grid'}>
        {children}
      </div>
    </section>
  );
}
export default function Cineminha({
  channelId,
  channelName,
  open,
  onOpen,
  event,
  magnetEvent,
  revision,
  onClose,
  stage,
  onWatch,
  onLeave,
  volume,
  muted,
  onVolumeChange,
  onMutedChange,
}: Props) {
  const connected = open || !!stage;
  const root = '/cinema/' + channelId;
  const videoUrl = (id: string) => '/api' + root + '/videos/' + id;
  const [library, setLibrary] = useState<Library>();
  const [state, setState] = useState<CinemaState>();
  const [offset, setOffset] = useState<number>();
  const [error, setError] = useState('');
  const [spotlight, setSpotlight] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [active, setActive] = useState('');
  const [magnetOpen, setMagnetOpen] = useState(false);
  const [magnetUri, setMagnetUri] = useState('');
  const [magnetStorageMode, setMagnetStorageMode] = useState<'temp' | 'permanent'>('temp');
  const [magnetQuality, setMagnetQuality] = useState<'480' | '720' | '1080'>('720');
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});
  const [hoveredFile, setHoveredFile] = useState<MagnetFileItem | null>(null);
  const [magnetStatus, setMagnetStatus] = useState<MagnetSnapshot | null>(null);
  const [cachedTorrents, setCachedTorrents] = useState<CachedTorrent[]>([]);
  const [magnetBusy, setMagnetBusy] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [notice, setNotice] = useState('');
  const magnetInputRef = useRef<HTMLInputElement>(null);
  const noticeTimer = useRef<number>();
  const flashNotice = useCallback((msg: string) => {
    clearTimeout(noticeTimer.current);
    setNotice(msg);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 2800);
  }, []);

  const refreshCachedTorrents = useCallback(async () => {
    try {
      const res = await api<{ cached: CachedTorrent[] }>(root + '/magnet/cached');
      setCachedTorrents(res.cached || []);
    } catch { /* ignore */ }
  }, [root]);

  useEffect(() => {
    if (magnetEvent !== undefined) setMagnetStatus((magnetEvent as MagnetSnapshot | null) || null);
  }, [magnetEvent]);

  useEffect(() => {
    if (!connected || (!magnetOpen && !stage)) return;
    let mounted = true;
    void api<{ magnet: MagnetSnapshot | null; cached?: CachedTorrent[] }>(root + '/magnet')
      .then((res) => {
        if (!mounted) return;
        if (res.magnet) {
          setMagnetStatus(res.magnet);
          setMagnetStorageMode(res.magnet.storageMode || 'temp');
          setMagnetQuality(res.magnet.quality || '720');
        }
        if (Array.isArray(res.cached)) setCachedTorrents(res.cached);
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, [connected, open, magnetOpen, stage, root]);

  useEffect(() => {
    if (!stage || !open && !event?.session) return;
    const capture = () => {
      const video = stage.querySelector('video') as HTMLVideoElement | null;
      if (!video || !video.videoWidth || !video.videoHeight) return;
      try {
        const maxW = 320;
        const maxH = 180;
        const scale = Math.min(1, maxW / video.videoWidth, maxH / video.videoHeight);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(2, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(2, Math.round(video.videoHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.62);
        if (dataUrl.length <= 120_000) {
          void api(`/streams/thumb/${channelId}/cinema/${channelId}`, 'POST', { dataUrl }).catch(() => {});
        }
      } catch { /* cross-origin or unavailable frame */ }
    };
    const first = window.setTimeout(capture, 2500);
    const interval = window.setInterval(capture, 120_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
    };
  }, [stage, channelId, event?.session?.id]);

  async function submitMagnet(explicitUri?: string, targetFileIndex?: number | null) {
    const uri = (explicitUri ?? magnetUri).trim();
    if (!uri) return;
    setMagnetBusy(true);
    setError('');
    setMagnetStatus(null);
    setHoveredFile(null);
    try {
      const res = await api<{ magnet: MagnetSnapshot }>(root + '/magnet/start', 'POST', {
        uri,
        storageMode: magnetStorageMode,
        quality: magnetQuality,
      });
      setCollapsedDirs({});
      if (
        typeof targetFileIndex === 'number' &&
        res.magnet.selectedFileIndex !== targetFileIndex &&
        res.magnet.files.some((f) => f.index === targetFileIndex)
      ) {
        const sel = await api<{ magnet: MagnetSnapshot }>(root + '/magnet/select', 'POST', { index: targetFileIndex });
        setMagnetStatus(sel.magnet);
      } else {
        setMagnetStatus(res.magnet);
      }
      void refreshCachedTorrents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Magnet Link inválido.');
    } finally {
      setMagnetBusy(false);
    }
  }

  async function openMagnetModal() {
    if (magnetOpen) {
      setMagnetOpen(false);
      return;
    }
    setMagnetOpen(true);
    if (!magnetUri && !magnetStatus && navigator.clipboard?.readText) {
      try {
        const clip = (await navigator.clipboard.readText()).trim();
        if (clip.toLowerCase().startsWith('magnet:?xt=')) {
          setMagnetUri(clip);
          void submitMagnet(clip);
          return;
        }
      } catch { /* clipboard read denied or empty — focus input */ }
    }
    requestAnimationFrame(() => magnetInputRef.current?.focus());
  }

  async function updateMagnetPrefs(patch: { storageMode?: 'temp' | 'permanent'; quality?: '480' | '720' | '1080'; audioIndex?: number }) {
    if (patch.storageMode) setMagnetStorageMode(patch.storageMode);
    if (patch.quality) setMagnetQuality(patch.quality);
    if (!magnetStatus) return;
    try {
      const res = await api<{ magnet: MagnetSnapshot }>(root + '/magnet/mode', 'POST', patch);
      setMagnetStatus(res.magnet);
    } catch (err) {
      report(err);
    }
  }
  const [adding, setAdding] = useState(false);
  const [ytBrowserOpen, setYtBrowserOpen] = useState(false);
  const [ytQuery, setYtQuery] = useState('');
  const [ytResults, setYtResults] = useState<YouTubeSearchItem[]>([]);
  const [ytSearching, setYtSearching] = useState(false);
  const ytInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) {
      setYtBrowserOpen(false);
      setMagnetOpen(false);
    }
  }, [open]);
  const [progress, setProgress] = useState<{ name: string; sent: number; size: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);
  const serial = useRef(0);
  const report = useCallback(
    (e: unknown) => setError(e instanceof Error ? e.message : 'Não foi possível atualizar a sala.'),
    [],
  );
  const sync = useCallback((next: CinemaState) => {
    setState((prev) => {
      if (!prev || prev.version < next.version) return next;
      if (prev.version === next.version && next.queue !== undefined) {
        return { ...prev, queue: next.queue, now: next.now };
      }
      return prev;
    });
  }, []);
  const reload = useCallback(async () => {
    const sequence = ++serial.current;
    try {
      const data = await api<Library>(root);
      if (sequence !== serial.current) return;
      setLibrary(data);
      sync(data);
    } catch (e) {
      report(e);
    }
  }, [root, sync, report]);
  useEffect(() => {
    if (event) sync(event);
  }, [event, sync]);
  useEffect(() => {
    if (connected) void reload();
  }, [connected, open, reload, revision, event?.session?.id]);
  useEffect(() => {
    if (!connected) return;
    let disposed = false;
    const calibrate = async () => {
      if (document.hidden) return;
      const before = Date.now();
      try {
        const next = await api<CinemaState>(root + '/state');
        const after = Date.now();
        if (disposed) return;
        sync(next);
        setOffset((prev) =>
          prev !== undefined && after - before > 1500 ? prev : next.now - (before + after) / 2,
        );
      } catch (e) {
        if (!disposed) report(e);
      }
    };
    const interval = setInterval(calibrate, 15000);
    document.addEventListener('visibilitychange', calibrate);
    void calibrate();
    return () => {
      disposed = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', calibrate);
    };
  }, [root, connected, sync, report]);
  useEffect(
    () => () => {
      uploading.current = false;
      serial.current++;
      clearTimeout(noticeTimer.current);
    },
    [],
  );
  const session = state?.session;
  const queue = state?.queue || [];
  const isAdmin = !!library?.isAdmin;
  const isStarter = !!session?.starterId && !!library?.myUserId && session.starterId === library.myUserId;
  const canControl = !session || isAdmin || isStarter;
  useEffect(() => {
    if (!open) setActive('');
  }, [open]);
  const folders = library?.folders || [];
  const folder = folders.find((f) => f.id === filter);
  const videos = library?.videos || [];
  const processing = videos.some((video) =>
    video.qualities.some((q) => q.status === 'queued' || q.status === 'encoding'),
  );
  useEffect(() => {
    if (!processing || !connected || (!stage && !open)) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void reload();
    }, 15000);
    return () => clearInterval(timer);
  }, [processing, connected, stage, open, reload]);
  const current: Video | undefined = session?.sourceType === 'magnet' || session?.sourceType === 'youtube'
    ? {
        id: session.id,
        title: session.title || (session.sourceType === 'youtube' ? 'YouTube' : 'Magnet Link'),
        folder: null,
        editable: false,
        status: 'ready',
        size: 0,
        received: 0,
        original: 'video/mp4',
        height: 720,
        duration: session.duration,
        thumb: 0,
        last_played: null,
        resume: 0,
        error: null,
        qualities: [],
        metadata: null,
      }
    : videos.find((v) => v.id === session?.id);
  const selected = videos.find((v) => v.id === active);
  const query = normalize(search.trim());
  const entries = !open
    ? []
    : videos.filter((v) => {
        if (
          query &&
          !normalize([v.title, v.metadata?.name, ...(v.metadata?.cast || [])].join(' ')).includes(query)
        )
          return false;
        if (folder) return v.folder === folder.id;
        if (filter === 'recent') return !!v.last_played;
        if (filter === 'movie' || filter === 'tv') return v.metadata?.kind === filter;
        return true;
      });
  if (filter === 'recent') entries.sort((a, b) => Number(b.last_played) - Number(a.last_played));
  async function change(path: string, method: string, body?: unknown) {
    setError('');
    try {
      const result = await api<{ id?: string }>(root + path, method, body);
      if (result.id) {
        setFilter(result.id);
        setSearch('');
        setAdding(false);
      }
      await reload();
      return true;
    } catch (e) {
      report(e);
      return false;
    }
  }
  async function control(command: string, position?: number, id = session?.id, resume = false, extra?: { youtubeUrl?: string; title?: string }) {
    setError('');
    try {
      sync(
        await api<CinemaState>(root + '/control', 'POST', {
          command,
          position,
          id,
          resume,
          ...extra,
          version: session?.version,
        }),
      );
      setActive('');
      if (command === 'start' || command === 'start-magnet' || command === 'start-youtube') {
        setSearch('');
        setFilter('all');
        onWatch();
      }
      if (command === 'start' || command === 'start-magnet' || command === 'start-youtube' || command === 'stop') await reload();
    } catch (e) {
      report(e);
      void reload();
    }
  }
  function watch(video: Video, resume: boolean) {
    if (session?.id === video.id) {
      onWatch();
      return;
    }
    if (session) {
      setPendingConfirm({
        kind: 'replace-library',
        video,
        resume,
        title: displayTitle(video),
      });
      return;
    }
    void control('start', 0, video.id, resume);
  }
  async function queueLibrary(video: Video, resume = false) {
    setError('');
    try {
      const next = await api<CinemaState>(root + '/queue', 'POST', {
        sourceType: 'library',
        videoId: video.id,
        resume,
      });
      sync(next);
      flashNotice(`"${displayTitle(video)}" adicionado à fila.`);
    } catch (e) {
      report(e);
    }
  }
  async function queueMagnet(opts?: { magnetUri?: string; title?: string; fileIndex?: number | null }) {
    setError('');
    try {
      const next = await api<CinemaState>(root + '/queue', 'POST', {
        sourceType: 'magnet',
        magnetUri: opts?.magnetUri,
        magnetFileIndex: opts?.fileIndex ?? undefined,
        title: opts?.title,
        storageMode: magnetStorageMode,
        quality: magnetQuality,
      });
      sync(next);
      flashNotice(opts?.title ? `"${opts.title}" adicionado à fila.` : 'Magnet adicionado à fila.');
      return true;
    } catch (e) {
      report(e);
      return false;
    }
  }
  async function searchYouTube(q: string): Promise<YouTubeSearchItem[]> {
    const trimmed = q.trim();
    if (!trimmed) return [];
    const res = await api<{ items: YouTubeSearchItem[] }>(root + '/youtube/search?q=' + encodeURIComponent(trimmed));
    return Array.isArray(res.items) ? res.items : [];
  }
  async function runYtBrowserSearch(raw?: string) {
    const q = (raw ?? ytQuery).trim();
    if (!q) return;
    setYtSearching(true);
    setError('');
    try {
      const items = await searchYouTube(q);
      setYtResults(items);
    } catch (e) {
      report(e);
    } finally {
      setYtSearching(false);
    }
  }
  async function queueYouTube(youtubeUrl: string, title?: string) {
    setError('');
    try {
      const next = await api<CinemaState>(root + '/queue', 'POST', {
        sourceType: 'youtube',
        youtubeUrl,
        ...(title ? { title } : {}),
      });
      sync(next);
      const added = next.queue?.[next.queue.length - 1];
      flashNotice(added?.title ? `"${added.title}" adicionado à fila.` : 'Vídeo do YouTube adicionado à fila.');
      return true;
    } catch (e) {
      report(e);
      return false;
    }
  }
  function watchYouTube(youtubeUrl: string, title = 'Vídeo do YouTube') {
    if (session) {
      setPendingConfirm({
        kind: 'replace-youtube',
        youtubeUrl,
        title,
      });
      return;
    }
    void control('start-youtube', 0, undefined, false, { youtubeUrl, ...(title && title !== 'Vídeo do YouTube' ? { title } : {}) });
  }
  async function selectMagnetFile(fileIndex: number) {
    setError('');
    try {
      const res = await api<{ magnet: MagnetSnapshot }>(root + '/magnet/select', 'POST', { index: fileIndex });
      setMagnetStatus(res.magnet);
      return res.magnet;
    } catch (e) {
      report(e);
      return null;
    }
  }
  async function watchMagnetFile(fileIndex: number, title: string) {
    const snap = await selectMagnetFile(fileIndex);
    if (!snap) return;
    if (session && session.id !== 'magnet:' + snap.infoHash + ':' + fileIndex) {
      setPendingConfirm({
        kind: 'replace-magnet',
        title,
        fileIndex,
      });
      return;
    }
    void control('start-magnet');
  }
  async function playQueueItem(qid: string) {
    setError('');
    try {
      const next = await api<CinemaState>(root + '/queue/' + encodeURIComponent(qid) + '/play', 'POST');
      sync(next);
      await reload();
    } catch (e) {
      report(e);
    }
  }
  async function reorderQueue(qid: string, toIndex: number) {
    setError('');
    try {
      const next = await api<CinemaState>(root + '/queue/reorder', 'PATCH', { qid, toIndex });
      sync(next);
    } catch (e) {
      report(e);
    }
  }
  async function removeQueueItem(qid: string) {
    setError('');
    try {
      const next = await api<CinemaState>(root + '/queue/' + encodeURIComponent(qid), 'DELETE');
      sync(next);
    } catch (e) {
      report(e);
    }
  }
  async function nextQueue() {
    setError('');
    try {
      const next = await api<CinemaState>(root + '/queue/next', 'POST');
      sync(next);
      await reload();
    } catch (e) {
      report(e);
    }
  }
  async function upload(file: File) {
    if (uploading.current) return;
    uploading.current = true;
    setError('');
    setProgress({ name: file.name, sent: 0, size: file.size });
    try {
      const { id, offset, block } = await api<{ id: string; offset: number; block: number }>(
        root + '/uploads',
        'POST',
        {
          title: file.name.replace(/\.[^.]+$/, '').slice(0, 180) || 'Sem título',
          folder: folder?.id,
          size: file.size,
          fingerprint: await fingerprint(file),
        },
      );
      let sent = offset;
      while (sent < file.size && uploading.current) {
        const result = await apiUpload<{ offset: number }>(
          root + '/uploads/' + id + '/' + sent,
          file.slice(sent, sent + block),
        );
        sent = result.offset;
        setProgress({ name: file.name, sent, size: file.size });
      }
      setFilter(folder?.id || 'all');
      setSearch('');
    } catch (e) {
      report(e);
    } finally {
      uploading.current = false;
      setProgress(null);
      void reload();
    }
  }
  if (!connected) return null;
  const info = selected?.metadata;
  const tabs = [
    ['all', 'Tudo'],
    ['recent', 'Últimos assistidos'],
    ...(library?.tmdb
      ? [
          ['movie', 'Filmes'],
          ['tv', 'Séries'],
        ]
      : []),
  ];
  const home = filter === 'all' && !search.trim();
  const highlights = home && !selected ? entries.filter(playable).slice(0, 5) : [];
  const featured = highlights.find((v) => v.id === spotlight) ?? highlights[0];
  const recent = entries
    .filter((v) => v.id !== session?.id && playable(v) && v.resume > 0 && v.resume < v.duration)
    .sort((a, b) => Number(b.last_played) - Number(a.last_played));
  const shelves: [string, Video[]][] = [];
  if (open && home) {
    if (recent.length) shelves.push(['Continuar assistindo', recent]);
    const grouped = new Map(folders.map((f) => [f.id, [] as Video[]]));
    const loose: Video[] = [];
    for (const video of entries) (grouped.get(video.folder ?? '') ?? loose).push(video);
    if (loose.length) shelves.push(['Na biblioteca', loose]);
    for (const f of folders) {
      const items = grouped.get(f.id)!;
      if (items.length) shelves.push([f.name, items]);
    }
  } else {
    shelves.push([
      folder?.name || (query ? 'Resultados' : tabs.find((t) => t[0] === filter)?.[1] || 'Biblioteca'),
      entries,
    ]);
  }
  return (
    <>
      {stage &&
        createPortal(
          <>
            {session && current && offset !== undefined ? (
              <CinemaPlayer
                key={current.id}
                base={session.sourceType === 'magnet' ? '/api' + root + '/magnet/stream' : videoUrl(current.id)}
                hlsUrl={
                  session.sourceType === 'magnet'
                    ? (session.hlsTag
                        ? `/api${root}/magnet/hls/${session.hlsTag}/playlist.m3u8`
                        : `/api${root}/magnet/hls/playlist.m3u8`)
                    : undefined
                }
                isMagnet={session.sourceType === 'magnet'}
                magnetStatus={magnetStatus}
                video={current}
                session={session}
                queue={queue}
                videos={videos}
                folders={folders}
                videoUrl={videoUrl}
                isAdmin={isAdmin}
                canControl={canControl}
                offset={offset}
                control={control}
                uploadProgress={progress}
                onOpenLibrary={() => onOpen?.()}
                onUploadVideo={(file) => upload(file)}
                onQueueVideo={(v) => queueLibrary(v, false)}
                onSwitchVideo={(v) => watch(v, false)}
                onQueueMagnet={(opts) => queueMagnet(opts)}
                onLoadMagnet={(uri, fileIdx) => submitMagnet(uri, fileIdx)}
                onSelectMagnetFile={(idx) => selectMagnetFile(idx)}
                onWatchMagnetFile={(idx, title) => watchMagnetFile(idx, title)}
                cachedTorrents={cachedTorrents}
                magnetBusy={magnetBusy}
                onSearchYouTube={searchYouTube}
                onQueueYouTube={(url, title) => queueYouTube(url, title)}
                onWatchYouTube={(url, title) => watchYouTube(url, title)}
                onPlayQueueItem={playQueueItem}
                onReorderQueue={reorderQueue}
                onRemoveQueueItem={removeQueueItem}
                onNextQueue={nextQueue}
                request={async (height) => {
                  if (!(await change('/videos/' + current.id + '/quality', 'POST', { height })))
                    throw Error();
                }}
                onUploadSubtitle={async (name, content) => {
                  await api(root + '/subtitles', 'POST', { name, content });
                }}
                onSelectSubtitle={(subId) => {
                  void api(root + '/subtitles/active', 'POST', { subId }).catch(() => {});
                }}
                onSelectAudio={(audioIndex) => {
                  void updateMagnetPrefs({ audioIndex });
                }}
                onLeave={onLeave}
                volume={volume}
                muted={muted}
                onVolumeChange={onVolumeChange}
                onMutedChange={onMutedChange}
              />
            ) : (
              <div className="cin-loading">
                {error || 'Conectando ao Cinex…'}
                <button className="rc-secondary" onClick={onLeave}>
                  Voltar à chamada
                </button>
              </div>
            )}
            {error && current && (
              <button className="cin-alert" onClick={() => setError('')}>
                {error} ×
              </button>
            )}
          </>,
          stage,
        )}
      {open &&
        createPortal(
          <div
            className="rc-overlay cin-overlay"
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape' && !document.fullscreenElement) onClose();
            }}
          >
          <section className="rc-dialog rc-cinema" role="dialog" aria-modal="true" aria-label="Cineminha">
            <section className="cin-welcome">
              <header>
                <div className="cin-row">
                  <img src="/cinex.webp" width="44" alt="Cinex" />
                  <div>
                    <h2>Cineminha</h2>
                    <small>{channelName} · Sala de voz</small>
                  </div>
                </div>
                <div className="cin-row cin-actions">
                  <span className="cin-grow" />
                  <input
                    ref={input}
                    hidden
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,.mkv,.m4v"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void upload(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    className={ytBrowserOpen ? 'rc-primary' : 'rc-secondary'}
                    onClick={() => {
                      const next = !ytBrowserOpen;
                      if (next) setMagnetOpen(false);
                      setYtBrowserOpen(next);
                      if (next) requestAnimationFrame(() => ytInputRef.current?.focus());
                    }}
                  >
                    ▶ YouTube
                  </button>
                  <button
                    className={magnetOpen ? 'rc-primary' : 'rc-secondary'}
                    onClick={() => {
                      setYtBrowserOpen(false);
                      void openMagnetModal();
                    }}
                  >
                    Magnet Link
                  </button>
                  <button className="rc-secondary" onClick={() => setAdding(!adding)}>
                    <IcFolder size={15} /> Nova pasta
                  </button>
                  <button className="rc-primary" disabled={!!progress} onClick={() => input.current?.click()}>
                    <IcPlus size={16} /> Enviar vídeo
                  </button>
                </div>
                <button
                  autoFocus
                  className="rc-icon"
                  aria-label="Fechar Cineminha"
                  title="Fechar só para mim"
                  onClick={onClose}
                >
                  <IcClose size={18} />
                </button>
              </header>
              <div className="cin-copy">
                <b>CINEX APRESENTA</b>
                <h3>O que vamos assistir?</h3>
                <p>{library?.videos.length
                  ? 'Escolha um título e dê o play para a sala toda.'
                  : 'Envie o primeiro vídeo e assista em sincronia com a galera da sala.'}</p>
                {!library?.videos.length && <small>MP4, WebM, MOV ou MKV</small>}
              </div>
            </section>
            {error && (
              <div className="cin-alert" role="alert">
                {error}
                <button className="rc-icon" onClick={() => setError('')} aria-label="Dispensar">
                  <IcClose size={14} />
                </button>
              </div>
            )}
            {session && current && (
              <button className="cin-live" onClick={onWatch}>
                <img src="/cinex.webp" alt="" width="32" /> Cinex · Ao vivo <strong>{current.title}</strong>
                <span>Assistir →</span>
              </button>
            )}
            {progress && (
              <div className="cin-row cin-progress">
                <div className="cin-grow">
                  <strong>{progress.name}</strong>
                  <progress max={progress.size} value={progress.sent} />
                  <small>
                    {bytes(progress.sent)} de {bytes(progress.size)}
                  </small>
                </div>
                <button
                  className="rc-secondary"
                  onClick={() => {
                    uploading.current = false;
                  }}
                >
                  Pausar envio
                </button>
              </div>
            )}
            {adding && (
              <form
                className="cin-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  void change('/folders', 'POST', { name: new FormData(e.currentTarget).get('name') });
                }}
              >
                <input
                  autoFocus
                  name="name"
                  required
                  maxLength={60}
                  placeholder="Nome da pasta"
                  aria-label="Nome da pasta"
                />
                <button className="rc-primary">Criar</button>
              </form>
            )}
            {ytBrowserOpen && (
              <section className="cin-yt-browser" aria-label="Navegador YouTube Watch Together">
                <header className="cin-yt-browser-head">
                  <div>
                    <strong>▶ YouTube Watch Together</strong>
                    <small>Pesquise um vídeo ou cole o link para assistir em sincronia e pausa coletiva com a sala.</small>
                  </div>
                  <button type="button" className="rc-icon" aria-label="Fechar navegador YouTube" onClick={() => setYtBrowserOpen(false)}>
                    <IcClose size={16} />
                  </button>
                </header>
                <form
                  className="cin-yt-browser-bar"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runYtBrowserSearch();
                  }}
                >
                  <label className="cin-search cin-grow">
                    <IcSearch size={15} />
                    <input
                      ref={ytInputRef}
                      type="text"
                      placeholder="Pesquisar vídeos no YouTube ou colar link https://youtu.be/..."
                      aria-label="Pesquisar no YouTube"
                      value={ytQuery}
                      onChange={(e) => setYtQuery(e.target.value)}
                    />
                  </label>
                  <button type="submit" className="rc-primary" disabled={!ytQuery.trim() || ytSearching}>
                    {ytSearching ? 'Buscando…' : 'Buscar'}
                  </button>
                  {/^https?:\/\/\S+$/i.test(ytQuery.trim()) && (
                    <button
                      type="button"
                      className="rc-secondary"
                      onClick={() => {
                        watchYouTube(ytQuery.trim());
                        setYtQuery('');
                        setYtBrowserOpen(false);
                      }}
                    >
                      ▶ Tocar link
                    </button>
                  )}
                </form>
                {ytSearching && !ytResults.length && (
                  <p className="cin-yt-browser-status">Buscando vídeos no YouTube…</p>
                )}
                {ytResults.length > 0 && (
                  <div className="cin-yt-results">
                    {ytResults.map((item) => {
                      const ytUrl = `https://www.youtube.com/watch?v=${item.videoId}`;
                      return (
                        <article key={item.videoId} className="cin-yt-card">
                          <div className="cin-yt-thumb">
                            <img src={item.thumbnail} alt="" loading="lazy" />
                            {item.duration && <span className="cin-tag">{item.duration}</span>}
                          </div>
                          <div className="cin-yt-card-body">
                            <strong title={item.title}>{item.title}</strong>
                            <small>{[item.author, item.views].filter(Boolean).join(' · ')}</small>
                            <div className="cin-yt-card-actions">
                              <button
                                type="button"
                                className="rc-secondary"
                                onClick={() => void queueYouTube(ytUrl, item.title)}
                              >
                                <IcPlus size={14} /> Fila
                              </button>
                              <button
                                type="button"
                                className="rc-primary"
                                onClick={() => {
                                  watchYouTube(ytUrl, item.title);
                                  setYtBrowserOpen(false);
                                }}
                              >
                                <PlayIcon /> Assistir
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
            <div className="cin-tools">
              <nav>
                {[...tabs, ...folders.map((f) => [f.id, f.name])].map(([id, name]) => (
                  <button
                    key={id}
                    aria-pressed={filter === id}
                    onClick={() => {
                      setFilter(id);
                      setActive('');
                    }}
                  >
                    {folders.some((f) => f.id === id) && <IcFolder size={14} />}
                    {name}
                  </button>
                ))}
              </nav>
              {folder?.editable && (
                <button
                  aria-label="Excluir pasta"
                  className="rc-icon"
                  onClick={() =>
                    setPendingConfirm({
                      kind: 'delete-folder',
                      folderId: folder.id,
                      folderName: folder.name,
                    })
                  }
                >
                  <IcTrash size={15} />
                </button>
              )}
              <label className="cin-search">
                <IcSearch size={16} />
                <input
                  type="search"
                  placeholder="Buscar na biblioteca"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setActive('');
                  }}
                  aria-label="Buscar na biblioteca"
                />
              </label>
            </div>
            {featured && (
              <section className="cin-hero">
                <Cover key={featured.id} landscape v={featured} url={videoUrl(featured.id)} />
                <div className="cin-copy">
                  <b>{session?.id === featured.id ? 'AGORA COM CINEX' : 'DESTAQUE DA SALA'}</b>
                  <h3>{displayTitle(featured)}</h3>
                  <span>
                    {[
                      featured.metadata?.year,
                      clock(featured.duration),
                      featured.height + 'p',
                      featured.metadata?.rating && '★ ' + featured.metadata.rating,
                    ]
                      .filter(Boolean)
                      .join('  ·  ')}
                  </span>
                  {featured.metadata?.overview && <p>{featured.metadata.overview}</p>}
                  <div className="cin-row">
                    <button className="rc-primary" onClick={() => watch(featured, !!featured.resume)}>
                      <PlayIcon />
                      {session?.id === featured.id
                        ? 'Ver ao vivo'
                        : featured.resume
                          ? 'Continuar'
                          : 'Assistir juntos'}
                    </button>
                    {session && session.id !== featured.id && (
                      <button className="rc-secondary" onClick={() => void queueLibrary(featured, !!featured.resume)}>
                        <IcPlus size={15} /> Fila
                      </button>
                    )}
                    <button className="rc-secondary" onClick={() => setActive(featured.id)}>
                      <InfoIcon /> Detalhes
                    </button>
                  </div>
                </div>
                {highlights.length > 1 && (
                  <div className="cin-dots" role="group" aria-label="Destaques">
                    {highlights.map((v) => (
                      <button
                        key={v.id}
                        aria-label={'Destacar ' + displayTitle(v)}
                        aria-pressed={v === featured}
                        onClick={() => setSpotlight(v.id)}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}
            {selected && (
              <section className="cin-detail" key={selected.id}>
                <Cover v={selected} url={videoUrl(selected.id)} />
                <div>
                  <div className="cin-row">
                    <h3 className="cin-grow">{displayTitle(selected)}</h3>
                    <button className="rc-icon" aria-label="Fechar detalhes" onClick={() => setActive('')}>
                      <IcClose size={16} />
                    </button>
                  </div>
                  <small>
                    {[
                      info?.year,
                      info && '★ ' + info.rating,
                      selected.height > 0 && selected.height + 'p',
                      bytes(selected.size),
                      label(selected),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  {info && (
                    <>
                      <p>{info.overview}</p>
                      <small>{info.cast.join(' · ')}</small>
                    </>
                  )}
                  {selected.status === 'upload' && (
                    <p>Selecione o mesmo arquivo em Enviar vídeo para continuar de onde parou.</p>
                  )}
                  <div className="cin-row">
                    {playable(selected) && (
                      <>
                        {session?.id === selected.id ? (
                          <button className="rc-primary" onClick={onWatch}>
                            <PlayIcon /> Ver ao vivo
                          </button>
                        ) : (
                          <>
                            {selected.resume > 0 && (
                              <button className="rc-primary" onClick={() => watch(selected, true)}>
                                Continuar em {clock(selected.resume)}
                              </button>
                            )}
                            <button
                              className={selected.resume ? 'rc-secondary' : 'rc-primary'}
                              onClick={() => watch(selected, false)}
                            >
                              <PlayIcon />
                              {selected.resume ? 'Do início' : 'Assistir juntos'}
                            </button>
                            <button
                              className="rc-secondary"
                              onClick={() => void queueLibrary(selected, !!selected.resume)}
                            >
                              <IcPlus size={15} /> Adicionar à fila
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                  {selected.status === 'ready' && (
                    <div className="cin-row">
                      {selected.qualities.map((q) => (
                        <button
                          key={q.height}
                          className="rc-secondary"
                          disabled={q.status !== 'available' && q.status !== 'failed'}
                          onClick={() =>
                            change('/videos/' + selected.id + '/quality', 'POST', { height: q.height })
                          }
                        >
                          {q.status === 'ready'
                            ? '✓'
                            : q.status === 'failed'
                              ? 'Tentar de novo'
                              : q.status === 'available'
                                ? 'Preparar'
                                : 'Na fila'}{' '}
                          {q.height}p
                        </button>
                      ))}
                    </div>
                  )}
                  {selected.editable && (
                    <details>
                      <summary>Editar e organizar</summary>
                      <form
                        className="cin-row"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void change(
                            '/videos/' + selected.id,
                            'PATCH',
                            Object.fromEntries(new FormData(e.currentTarget)),
                          ).then((ok) => {
                            if (ok) setActive('');
                          });
                        }}
                      >
                        <input
                          name="title"
                          required
                          maxLength={180}
                          aria-label="Título"
                          defaultValue={selected.title}
                        />
                        <select name="folder" aria-label="Pasta" defaultValue={selected.folder || ''}>
                          <option value="">Sem pasta</option>
                          {folders.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name}
                            </option>
                          ))}
                        </select>
                        <button className="rc-primary">Salvar</button>
                      </form>
                    </details>
                  )}
                  {library?.canDeleteVideos && (
                    <DeleteFilm
                      live={session?.id === selected.id}
                      onDelete={async () => {
                        const ok = await change('/videos/' + selected.id, 'DELETE');
                        if (ok) setActive((id) => (id === selected.id ? '' : id));
                        return ok;
                      }}
                    />
                  )}
                </div>
              </section>
            )}
            {entries.length ? (
              shelves.map(([name, items], index) =>
                items.length ? (
                  <Shelf name={name} rail={home} key={name + index}>
                    {items.map((v) => (
                      <button
                        key={v.id}
                        className="cin-tile"
                        aria-pressed={v.id === selected?.id}
                        onClick={(e) => {
                          setActive(v.id === selected?.id ? '' : v.id);
                          const panel = e.currentTarget.closest('.rc-cinema');
                          requestAnimationFrame(() =>
                            panel?.querySelector('.cin-detail')?.scrollIntoView({ block: 'nearest' }),
                          );
                        }}
                      >
                        <div className="cin-art">
                          <Cover
                            v={v}
                            url={videoUrl(v.id)}
                            landscape={home && index === 0 && recent.length > 0}
                          />
                          <span className="cin-hover">
                            <InfoIcon />
                          </span>
                          <span className="cin-tag">{session?.id === v.id ? 'AO VIVO' : label(v)}</span>
                          {v.resume > 0 && <progress value={v.resume} max={v.duration} />}
                        </div>
                        <strong title={displayTitle(v)}>{displayTitle(v)}</strong>
                        <small>
                          {[
                            v.metadata?.year,
                            v.metadata && '★ ' + v.metadata.rating,
                            v.height ? v.height + 'p' : bytes(v.size),
                            v.resume > 0 && 'Em ' + clock(v.resume),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </button>
                    ))}
                  </Shelf>
                ) : null,
              )
            ) : library && home ? null : (
              <div className="cin-empty">
                <img src="/cinex.webp" alt="Cinex" width="108" />
                <h3>
                  {!library
                    ? 'Carregando…'
                    : search
                      ? 'Nenhum resultado'
                      : filter === 'recent'
                        ? 'Ainda não assistiram juntos'
                        : folder ? 'Pasta vazia' : 'Sem títulos nesta categoria'}
                </h3>
                <p>
                  {search
                    ? 'Tente outro título.'
                    : library
                      ? 'Escolha um vídeo na aba Tudo.'
                      : 'Buscando os vídeos da sala.'}
                </p>
              </div>
            )}
            {magnetOpen && (() => {
              type TreeFolder = { name: string; path: string; children: Map<string, TreeFolder>; files: MagnetFileItem[]; totalSize: number };
              const rootNode: TreeFolder = { name: '', path: '', children: new Map(), files: [], totalSize: 0 };
              for (const f of magnetStatus?.files || []) {
                const segs = (f.relativePath || f.name).split('/').filter(Boolean);
                const fileName = segs.pop() || f.name;
                let cur = rootNode;
                let accPath = '';
                for (const dir of segs) {
                  accPath = accPath ? `${accPath}/${dir}` : dir;
                  let next = cur.children.get(dir);
                  if (!next) {
                    next = { name: dir, path: accPath, children: new Map(), files: [], totalSize: 0 };
                    cur.children.set(dir, next);
                  }
                  cur.totalSize += f.size;
                  cur = next;
                }
                cur.totalSize += f.size;
                cur.files.push({ ...f, name: fileName });
              }
              const renderFolder = (node: TreeFolder, depth = 0): ReactNode => {
                const subDirs = [...node.children.values()];
                const isCollapsed = !!collapsedDirs[node.path];
                return (
                  <div key={node.path || 'root'} className="cin-tree-group">
                    {node.path && (
                      <button
                        type="button"
                        className="cin-tree-folder"
                        style={{ paddingLeft: 8 + depth * 14 }}
                        aria-expanded={!isCollapsed}
                        onClick={() => setCollapsedDirs((p) => ({ ...p, [node.path]: !isCollapsed }))}
                      >
                        <IcChevronDown size={13} style={{ transform: isCollapsed ? 'rotate(-90deg)' : 'none' }} />
                        <IcFolder size={14} />
                        <span className="cin-tree-name">{node.name}</span>
                        <small>{bytes(node.totalSize)}</small>
                      </button>
                    )}
                    {!isCollapsed && (
                      <>
                        {subDirs.map((child) => renderFolder(child, node.path ? depth + 1 : depth))}
                        {node.files.map((f) => {
                          const selectedFile = magnetStatus?.selectedFileIndex === f.index;
                          return (
                            <button
                              key={f.index}
                              type="button"
                              className={`cin-tree-file ${selectedFile ? 'is-selected' : ''}`}
                              style={{ paddingLeft: 10 + (node.path ? depth + 1 : depth) * 14 }}
                              title={`${f.relativePath}\nTamanho: ${bytes(f.size)}\n${f.compatible ? 'Reprodução direta (HTTP Range)' : 'Adaptação H.264 720p sincronizada + busca rápida'}`}
                              onMouseEnter={() => setHoveredFile(f)}
                              onMouseLeave={() => setHoveredFile((cur) => (cur?.index === f.index ? null : cur))}
                              onFocus={() => setHoveredFile(f)}
                              onClick={() =>
                                void api<{ magnet: MagnetSnapshot }>(root + '/magnet/select', 'POST', { index: f.index }).then((r) =>
                                  setMagnetStatus(r.magnet),
                                )
                              }
                            >
                              <PlayIcon />
                              <span className="cin-tree-name">{f.name}</span>
                              {f.buffered && <span className="cin-tree-badge is-buffered">Em buffer</span>}
                              <span className="cin-tree-badge">{f.ext.replace('.', '').toUpperCase()}</span>
                              <small>{bytes(f.size)}</small>
                            </button>
                          );
                        })}
                      </>
                    )}
                  </div>
                );
              };

              const selFile = magnetStatus?.files.find((f) => f.index === magnetStatus.selectedFileIndex);
              const inspectedFile = hoveredFile || selFile || null;

              return (
                <section className="cin-magnet-shell" aria-label="Reproduzir por Magnet Link">
                  <div className="cin-magnet-head">
                    <div>
                      <h3>Magnet Link</h3>
                      <small>Cole o magnet abaixo para abrir os arquivos e baixar a cópia local em alta velocidade.</small>
                    </div>
                    <div className="cin-row">
                      <select
                        className="cin-magnet-quality"
                        aria-label="Qualidade do stream torrent"
                        value={magnetQuality}
                        onChange={(e) => void updateMagnetPrefs({ quality: e.target.value as '480' | '720' | '1080' })}
                      >
                        <option value="720">720p (Recomendado)</option>
                        <option value="480">480p (Buffer leve)</option>
                        <option value="1080">1080p (Original)</option>
                      </select>
                      <button type="button" className="rc-icon" aria-label="Fechar painel Magnet" onClick={() => setMagnetOpen(false)}>
                        <IcClose size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="cin-magnet-input-row">
                    <input
                      ref={magnetInputRef}
                      type="text"
                      value={magnetUri}
                      onChange={(e) => setMagnetUri(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && magnetUri.trim()) void submitMagnet();
                      }}
                      placeholder="magnet:?xt=urn:btih:..."
                      aria-label="Magnet Link"
                    />
                    <button
                      type="button"
                      className="rc-secondary"
                      onClick={async () => {
                        try {
                          const clip = (await navigator.clipboard.readText()).trim();
                          if (clip) setMagnetUri(clip);
                        } catch { magnetInputRef.current?.focus(); }
                      }}
                    >
                      Colar
                    </button>
                    <button type="button" className="rc-primary" disabled={magnetBusy || !magnetUri.trim()} onClick={() => void submitMagnet()}>
                      {magnetBusy ? 'Verificando…' : 'Carregar'}
                    </button>
                    {magnetStatus && (
                      <button
                        type="button"
                        className="rc-secondary"
                        onClick={() => {
                          void api(root + '/magnet/stop', 'POST')
                            .then(() => refreshCachedTorrents())
                            .catch(() => {});
                          setMagnetStatus(null);
                          setHoveredFile(null);
                        }}
                      >
                        Parar
                      </button>
                    )}
                  </div>

                  <div className="cin-magnet-toggles">
                    <label className="rc-toggle">
                      <span>
                        <strong>Cópia temporária local</strong>
                        <span className="rc-toggle-sub">Mantém o arquivo em cache local por 6 h para máxima velocidade e seek rápido.</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={magnetStorageMode === 'temp'}
                        onChange={(e) => void updateMagnetPrefs({ storageMode: e.target.checked ? 'temp' : 'permanent' })}
                      />
                    </label>
                    <label className="rc-toggle">
                      <span>
                        <strong>Cópia permanente no ResenhaCast</strong>
                        <span className="rc-toggle-sub">Salva este episódio na biblioteca definitiva da sala assim que o download concluir.</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={magnetStorageMode === 'permanent'}
                        onChange={(e) => void updateMagnetPrefs({ storageMode: e.target.checked ? 'permanent' : 'temp' })}
                      />
                    </label>
                  </div>

                  {cachedTorrents.length > 0 && (
                    <div className="cin-magnet-cached">
                      <div className="cin-magnet-cached-head">
                        <small>Torrents em buffer local ({cachedTorrents.length})</small>
                        <button
                          type="button"
                          className="cin-magnet-clear-all"
                          onClick={() => {
                            void api<{ cached: CachedTorrent[] }>(root + '/magnet/cached', 'DELETE')
                              .then((res) => {
                                setCachedTorrents(res.cached || []);
                                setMagnetStatus(null);
                                setHoveredFile(null);
                              })
                              .catch(report);
                          }}
                        >
                          Limpar tudo
                        </button>
                      </div>
                      <div className="cin-magnet-cached-list">
                        {cachedTorrents.map((t) => {
                          const isCurrent = magnetStatus?.infoHash === t.infoHash;
                          const pct = Math.round((t.progress || 0) * 100);
                          return (
                            <div key={t.infoHash} className={`cin-magnet-cached-item ${isCurrent ? 'is-current' : ''}`}>
                              <button
                                type="button"
                                className="cin-magnet-cached-load"
                                title={t.selectedFileName || t.name}
                                onClick={() => {
                                  setMagnetUri(t.uri);
                                  void submitMagnet(t.uri, t.selectedFileIndex);
                                }}
                              >
                                <span className="cin-magnet-cached-name">{t.name}</span>
                                <span className="cin-magnet-cached-meta">
                                  {t.selectedFileName && `${t.selectedFileName} · `}
                                  {t.totalSize > 0 ? `${bytes(t.totalSize)} · ` : ''}
                                  {t.active ? 'Ativo' : pct >= 99 ? 'Buffer completo (100%)' : pct > 0 ? `Em buffer (${pct}%)` : 'Metadados salvos'}
                                </span>
                              </button>
                              <button
                                type="button"
                                className="rc-icon"
                                title="Remover buffer deste torrent"
                                aria-label={`Remover buffer de ${t.name}`}
                                onClick={() => {
                                  void api<{ cached: CachedTorrent[] }>(root + '/magnet/cached/' + encodeURIComponent(t.infoHash), 'DELETE')
                                    .then((res) => {
                                      setCachedTorrents(res.cached || []);
                                      if (magnetStatus?.infoHash === t.infoHash) {
                                        setMagnetStatus(null);
                                        setHoveredFile(null);
                                      }
                                    })
                                    .catch(report);
                                }}
                              >
                                <IcTrash size={14} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {magnetStatus && (
                    <div className="cin-magnet-status" role="status">
                      <div className="cin-row">
                        <strong className="cin-grow">{magnetStatus.name}</strong>
                        <span className="rc-live">
                          {({
                            metadata: 'Obtendo metadados',
                            searching_peers: 'Procurando peers',
                            preparing: 'Preparando arquivos',
                            buffering: 'Carregando buffer',
                            ready: 'Pronto para reprodução',
                            low_buffer: 'Buffer insuficiente',
                            unavailable: 'Fonte indisponível',
                            incompatible_format: 'Formato incompatível',
                            error: 'Erro de reprodução',
                          } as Record<string, string>)[magnetStatus.status] || magnetStatus.status}
                        </span>
                      </div>
                      <small>{magnetStatus.message}</small>
                      {magnetStatus.engineAvailable && (
                        <small>
                          Peers: {magnetStatus.peers} · Velocidade: {(magnetStatus.downloadSpeed / 1024).toFixed(0)} KiB/s · Cópia local: {Math.round(magnetStatus.progress * 100)}%
                          {magnetStatus.readySeconds > 0 && ` · Buffer sala: ${magnetStatus.readySeconds}s`}
                          {magnetStatus.permanentSaving && ' · Salvando na biblioteca…'}
                          {magnetStatus.permanentVideoId && ' · Salvo permanentemente!'}
                        </small>
                      )}

                      {magnetStatus.files.length > 0 && (
                        <div className="cin-tree-wrap">
                          <div className="cin-tree">{renderFolder(rootNode)}</div>
                          {inspectedFile && (
                            <div className="cin-tree-hover-bar">
                              <strong>{inspectedFile.name}</strong>
                              <span>
                                {bytes(inspectedFile.size)} · {inspectedFile.ext.replace('.', '').toUpperCase()} ·{' '}
                                {inspectedFile.compatible ? 'Direto HTTP Range' : 'Remux/Transcode sincronizado'}
                                {magnetStatus.embeddedSubs.length > 0 && inspectedFile.index === magnetStatus.selectedFileIndex
                                  ? ` · ${magnetStatus.embeddedSubs.length} legenda(s) embutida(s)`
                                  : magnetStatus.torrentSubs.length > 0
                                    ? ` · ${magnetStatus.torrentSubs.length} .srt/.ass no torrent`
                                    : ''}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {magnetStatus.engineAvailable &&
                        magnetStatus.selectedFileIndex !== null &&
                        selFile &&
                        (selFile.compatible || selFile.remuxable) &&
                        !['unavailable', 'error', 'incompatible_format'].includes(magnetStatus.status) && (
                          <div className="cin-row" style={{ marginTop: 8 }}>
                            <button
                              type="button"
                              className="rc-primary"
                              onClick={() => {
                                if (session && session.id !== 'magnet:' + magnetStatus.infoHash + ':' + magnetStatus.selectedFileIndex) {
                                  setPendingConfirm({
                                    kind: 'replace-magnet',
                                    title: selFile?.name || magnetStatus.name,
                                    fileIndex: magnetStatus.selectedFileIndex,
                                  });
                                  return;
                                }
                                void control('start-magnet');
                              }}
                            >
                              <PlayIcon /> {session?.sourceType === 'magnet' ? 'Abrir player da sala' : 'Iniciar na sala'}
                            </button>
                            <button
                              type="button"
                              className="rc-secondary"
                              onClick={() =>
                                void queueMagnet({
                                  title: selFile?.name || magnetStatus.name,
                                  fileIndex: magnetStatus.selectedFileIndex,
                                })
                              }
                            >
                              <IcPlus size={15} /> Adicionar à fila
                            </button>
                            {!magnetStatus.readyForRoom && (
                              <small>Ao iniciar, a sala aguarda automaticamente os primeiros segundos do buffer para começar sincronizada.</small>
                            )}
                          </div>
                        )}
                    </div>
                  )}
                </section>
              );
            })()}
            {library && (
              <small>
                {bytes(library.free)} livres para vídeos · Envie apenas conteúdo autorizado. Para retomar,
                selecione o mesmo arquivo em até 72 h.
              </small>
            )}
            {library?.tmdb && (
              <details>
                <summary>Créditos do catálogo</summary>
                <img
                  width="90"
                  alt="TMDB"
                  referrerPolicy="no-referrer"
                  src="https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg"
                />
                <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
              </details>
            )}
          </section>
          </div>,
          document.body,
        )}
      {notice &&
        createPortal(
          <div className="cin-toast" role="status" aria-live="polite">
            {notice}
          </div>,
          (typeof document !== 'undefined' && (document.fullscreenElement as HTMLElement | null)) || document.body,
        )}
      {pendingConfirm &&
        createPortal(
          <div
            className="rc-overlay cin-modal-overlay"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPendingConfirm(null);
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') setPendingConfirm(null);
            }}
          >
            <section
              className="rc-dialog cin-confirm-modal"
              role="alertdialog"
              aria-modal="true"
              aria-label={pendingConfirm.kind === 'delete-folder' ? 'Remover pasta' : 'Vídeo em reprodução'}
            >
              {pendingConfirm.kind === 'delete-folder' ? (
                <>
                  <header className="cin-confirm-head">
                    <h3>Remover pasta “{pendingConfirm.folderName}”?</h3>
                    <button
                      type="button"
                      className="rc-icon"
                      aria-label="Fechar"
                      onClick={() => setPendingConfirm(null)}
                    >
                      <IcClose size={16} />
                    </button>
                  </header>
                  <p className="cin-confirm-copy">
                    A pasta será excluída, mas todos os vídeos continuarão salvos na biblioteca.
                  </p>
                  <div className="cin-confirm-actions">
                    <button
                      type="button"
                      className="rc-secondary"
                      autoFocus
                      onClick={() => setPendingConfirm(null)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="rc-danger-btn"
                      onClick={() => {
                        const fid = pendingConfirm.folderId;
                        setPendingConfirm(null);
                        void change('/folders/' + fid, 'DELETE').then((ok) => {
                          if (ok) setFilter('all');
                        });
                      }}
                    >
                      Remover pasta
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <header className="cin-confirm-head">
                    <div className="cin-confirm-title">
                      <img src="/cinex.webp" width="26" height="26" alt="" />
                      <div>
                        <h3>Já há um vídeo em reprodução</h3>
                        <small>Em exibição: {current?.title || session?.title || 'Sessão atual'}</small>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="rc-icon"
                      aria-label="Fechar"
                      onClick={() => setPendingConfirm(null)}
                    >
                      <IcClose size={16} />
                    </button>
                  </header>
                  <p className="cin-confirm-copy">
                    Você selecionou <strong>{pendingConfirm.title}</strong>. Deseja adicioná-lo à fila coletiva
                    {canControl ? ' ou substituir a reprodução atual agora?' : '?'}
                  </p>
                  {!canControl && (
                    <p className="cin-confirm-note">
                      Apenas administradores ou quem iniciou o vídeo atual ({session?.starterName || 'autor'}) podem substituir a reprodução em andamento.
                    </p>
                  )}
                  <div className="cin-confirm-actions">
                    <button
                      type="button"
                      className="rc-secondary"
                      onClick={() => setPendingConfirm(null)}
                    >
                      Cancelar
                    </button>
                    {canControl && (
                      <button
                        type="button"
                        className="rc-secondary"
                        onClick={() => {
                          const target = pendingConfirm;
                          setPendingConfirm(null);
                          if (target.kind === 'replace-library') {
                            void control('start', 0, target.video.id, target.resume);
                          } else if (target.kind === 'replace-youtube') {
                            void control('start-youtube', 0, undefined, false, {
                              youtubeUrl: target.youtubeUrl,
                              ...(target.title && target.title !== 'Vídeo do YouTube' ? { title: target.title } : {}),
                            });
                          } else {
                            void control('start-magnet');
                          }
                        }}
                      >
                        Substituir agora
                      </button>
                    )}
                    <button
                      type="button"
                      className="rc-primary"
                      autoFocus
                      onClick={() => {
                        const target = pendingConfirm;
                        setPendingConfirm(null);
                        if (target.kind === 'replace-library') {
                          void queueLibrary(target.video, target.resume);
                        } else if (target.kind === 'replace-youtube') {
                          void queueYouTube(target.youtubeUrl, target.title);
                        } else {
                          void queueMagnet({
                            magnetUri: target.magnetUri,
                            title: target.title,
                            fileIndex: target.fileIndex,
                          });
                        }
                      }}
                    >
                      <IcPlus size={15} /> Adicionar à fila
                    </button>
                  </div>
                </>
              )}
            </section>
          </div>,
          (typeof document !== 'undefined' && (document.fullscreenElement as HTMLElement | null)) || document.body,
        )}
    </>
  );
}
