import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Hls from 'hls.js';
import { IcExpand, IcMinimize, IcVolume, IcVolumeOff, IcClose, IcStop, IcChevronDown, IcGrid, IcFolder, IcFilm, IcSearch, IcPlus, IcTrash, IcCrown, IcLink } from './icons';
import { displayTitle, type CachedTorrent, type CinemaQueueItem, type CinemaState, type MagnetFileItem, type MagnetSnapshot, type Video, type YouTubeSearchItem } from './Cineminha';

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          host?: string;
          videoId: string;
          width?: string | number;
          height?: string | number;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
            onApiChange?: (e: { target: YTPlayerInstance }) => void;
            onError?: (e: { data?: number }) => void;
          };
        },
      ) => YTPlayerInstance;
      PlayerState?: { ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number; CUED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}
type YTPlayerInstance = {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (sec: number, allowSeekAhead: boolean) => void;
  loadVideoById?: (opts: { videoId: string; startSeconds?: number; suggestedQuality?: string }) => void;
  cueVideoById?: (opts: { videoId: string; startSeconds?: number; suggestedQuality?: string }) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getPlaybackQuality?: () => string;
  setPlaybackQuality?: (q: string) => void;
  getAvailableQualityLevels?: () => string[];
  loadModule?: (mod: string) => void;
  unloadModule?: (mod: string) => void;
  getOption?: (mod: string, opt: string) => unknown;
  setOption?: (mod: string, opt: string, val: unknown) => void;
  getIframe?: () => HTMLIFrameElement | null;
  getVideoData?: () => { video_id?: string; title?: string; author?: string };
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
};
const YT_QUALITY_ORDER = ['auto', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'] as const;
const YT_QUALITY_LABELS: Record<string, string> = {
  auto: 'Auto',
  default: 'Auto',
  hd2160: '2160p (4K)',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
};
const YT_QUALITY_SHORT: Record<string, string> = {
  auto: 'Auto',
  default: 'Auto',
  hd2160: '4K',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
};
type YTCaptionTrack = { languageCode: string; languageName: string; vssId?: string; kind?: string };
let ytApiPromise: Promise<NonNullable<Window['YT']>> | null = null;
function loadYouTubeApi(): Promise<NonNullable<Window['YT']>> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error('YouTube Player API indisponível'));
    };
    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Falha ao carregar YouTube IFrame API'));
      };
      document.head.appendChild(s);
    }
  });
  return ytApiPromise;
}

type VttCue = { start: number; end: number; text: string };

function parseVttTime(raw: string): number {
  const parts = raw.trim().replace(',', '.').split(':');
  if (parts.length === 3) return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  if (parts.length === 2) return Number(parts[0]) * 60 + Number(parts[1]);
  return NaN;
}

function cleanCueText(raw: string): string {
  const cleaned = raw
    .replace(/\{[^}]*\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\\N/gi, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\h/g, ' ')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter((l) => l && !/^[ml]\s+-?\d+(?:\s+-?\d+)+(?:\s+[mlbsc]\s+[-.\d\s]+)*$/i.test(l));
  return cleaned.join('\n').trim();
}

function parseWebVtt(raw: string): VttCue[] {
  const cues: VttCue[] = [];
  const blocks = raw.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split('\n').filter(Boolean);
    const tsIdx = lines.findIndex((l) => l.includes('-->'));
    if (tsIdx === -1) continue;
    const [a, b] = lines[tsIdx].split('-->').map((s) => s.trim().split(/\s+/)[0]);
    const start = parseVttTime(a);
    const end = parseVttTime(b);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const text = cleanCueText(lines.slice(tsIdx + 1).join('\n'));
    if (text) cues.push({ start, end, text });
  }
  return cues;
}

const filmGain = 1.5;
// Leave quiet samples linear and round off peaks above 80% of full scale.
const peakCurve = Float32Array.from({ length: 4097 }, (_, i) => {
  const x = (i / 2048 - 1) * 3;
  return Math.abs(x) <= 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * Math.tanh((Math.abs(x) - 0.8) / 0.2));
});

export function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const n = Math.max(0, Math.floor(seconds));
  const pad = (v: number) => String(v).padStart(2, '0');
  return (n >= 3600 ? Math.floor(n / 3600) + ':' : '') + pad(Math.floor(n / 60) % 60) + ':' + pad(n % 60);
}

function JumpIcon({ forward = false }: { forward?: boolean }) {
  return (
    <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true">
      <g
        transform={forward ? 'translate(28 0) scale(-1 1)' : undefined}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M10 2 6 6l4 4M6 6h9a10 10 0 1 1-10.1 8" />
      </g>
      <path
        d="m10 15 1.7-1.5V20m5.25-6.5c-2.65 0-2.65 6.5 0 6.5s2.65-6.5 0-6.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
const fill = (fraction: number, bufStartFrac = 0, bufEndFrac = 0) => {
  const clamp = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) * 100 : 0);
  const pos = clamp(fraction);
  const bStart = clamp(bufStartFrac);
  const bEnd = Math.max(pos, clamp(bufEndFrac));
  if (bEnd <= pos + 0.1) {
    return {
      backgroundImage: `linear-gradient(to right, var(--accent-neon) ${pos}%, #ffffff38 ${pos}%)`,
    };
  }
  const grayStart = Math.max(pos, bStart);
  return {
    backgroundImage:
      `linear-gradient(to right, ` +
      `var(--accent-neon) 0%, var(--accent-neon) ${pos}%, ` +
      `#ffffff38 ${pos}%, #ffffff38 ${grayStart}%, ` +
      `#ffffff78 ${grayStart}%, #ffffff78 ${bEnd}%, ` +
      `#ffffff38 ${bEnd}%, #ffffff38 100%)`,
  };
};
type Props = {
  session: NonNullable<CinemaState['session']>;
  video: Video;
  base: string;
  hlsUrl?: string;
  isMagnet?: boolean;
  magnetStatus?: MagnetSnapshot | null;
  queue: CinemaQueueItem[];
  videos: Video[];
  folders: { id: string; name: string; editable: boolean }[];
  videoUrl: (id: string) => string;
  isAdmin: boolean;
  canControl: boolean;
  offset: number;
  control: (command: string, position?: number) => void;
  onLeave: () => void;
  uploadProgress?: { name: string; sent: number; size: number } | null;
  onOpenLibrary?: () => void;
  onUploadVideo?: (file: File) => Promise<void> | void;
  onQueueVideo: (video: Video) => Promise<void> | void;
  onSwitchVideo: (video: Video) => void;
  onQueueMagnet: (opts?: { magnetUri?: string; title?: string; fileIndex?: number | null }) => Promise<boolean> | void;
  onLoadMagnet?: (uri: string, targetFileIndex?: number | null) => Promise<void> | void;
  onSelectMagnetFile?: (index: number) => Promise<unknown> | void;
  onWatchMagnetFile?: (index: number, title: string) => Promise<void> | void;
  cachedTorrents?: CachedTorrent[];
  magnetBusy?: boolean;
  onSearchYouTube?: (q: string) => Promise<YouTubeSearchItem[]>;
  onQueueYouTube?: (url: string, title?: string) => Promise<boolean> | void;
  onWatchYouTube?: (url: string, title?: string) => void;
  onPlayQueueItem: (qid: string) => Promise<void> | void;
  onReorderQueue: (qid: string, toIndex: number) => Promise<void> | void;
  onRemoveQueueItem: (qid: string) => Promise<void> | void;
  onNextQueue: () => Promise<void> | void;
  request: (height: number) => Promise<void>;
  onUploadSubtitle?: (name: string, content: string) => Promise<void>;
  onSelectSubtitle?: (subId: string | null) => void;
  onSelectAudio?: (audioIndex: number) => void;
  volume?: number;
  muted?: boolean;
  onVolumeChange?: (v: number) => void;
  onMutedChange?: (m: boolean) => void;
};
const normalizeFilter = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export default function CinemaPlayer({
  session: s,
  video: v,
  base,
  hlsUrl,
  isMagnet = false,
  magnetStatus,
  queue,
  videos,
  folders,
  videoUrl,
  isAdmin,
  canControl,
  offset,
  control,
  request,
  onLeave,
  uploadProgress,
  onOpenLibrary,
  onUploadVideo,
  onQueueVideo,
  onSwitchVideo,
  onQueueMagnet,
  onLoadMagnet,
  onSelectMagnetFile,
  onWatchMagnetFile,
  cachedTorrents = [],
  magnetBusy = false,
  onSearchYouTube,
  onQueueYouTube,
  onWatchYouTube,
  onPlayQueueItem,
  onReorderQueue,
  onRemoveQueueItem,
  onNextQueue,
  onUploadSubtitle,
  onSelectSubtitle,
  onSelectAudio,
  volume: extVolume,
  muted: extMuted,
  onVolumeChange,
  onMutedChange,
}: Props) {
  const [drawer, setDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'controls' | 'content' | 'queue'>('controls');
  const [contentSource, setContentSource] = useState<'library' | 'magnet' | 'youtube'>('library');
  const drawerTabRef = useRef(drawerTab);
  drawerTabRef.current = drawerTab;
  const [libFilter, setLibFilter] = useState('all');
  const [libSearch, setLibSearch] = useState('');
  const [magnetDraft, setMagnetDraft] = useState('');
  const [ytDraft, setYtDraft] = useState('');
  const [ytBusy, setYtBusy] = useState(false);
  const [ytResults, setYtResults] = useState<YouTubeSearchItem[]>([]);
  const [ytSearching, setYtSearching] = useState(false);
  const [ytErrorCode, setYtErrorCode] = useState<number | null>(null);
  const [ytHostMode, setYtHostMode] = useState<'main' | 'nocookie'>('main');
  const [miniCollapsedDirs, setMiniCollapsedDirs] = useState<Record<string, boolean>>({});
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const ytMountRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytLastSeekRef = useRef(0);
  const ytPlayAttemptAtRef = useRef(0);
  const ytWasAdRef = useRef(false);
  const ytAudioAppliedRef = useRef<{ vol: number; mut: boolean } | null>(null);
  const ytDurationSentRef = useRef(0);
  const ytBridgeActiveRef = useRef(false);
  const ytAlignRef = useRef<() => void>(() => {});
  const [ytDuration, setYtDuration] = useState(0);
  const [ytQualities, setYtQualities] = useState<string[]>(['auto', 'hd1080', 'hd720', 'large', 'medium', 'small']);
  const [ytQuality, setYtQuality] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('resenhacast:yt-quality');
      if (saved && saved in YT_QUALITY_LABELS) return saved;
    } catch {}
    return 'auto';
  });
  const [ytActiveQuality, setYtActiveQuality] = useState('auto');
  const [ytQualMenuOpen, setYtQualMenuOpen] = useState(false);
  const [ytCaptions, setYtCaptions] = useState<YTCaptionTrack[]>([]);
  const [ytCaptionLang, setYtCaptionLang] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem('resenhacast:yt-cc');
      return saved && saved !== 'off' ? saved : null;
    } catch {
      return null;
    }
  });
  const [ytAdPlaying, setYtAdPlaying] = useState(false);
  const ytPrefsRef = useRef({ quality: ytQuality, captionLang: ytCaptionLang });
  ytPrefsRef.current = { quality: ytQuality, captionLang: ytCaptionLang };
  const [dragQid, setDragQid] = useState<string | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const advanceSentRef = useRef('');
  const drawerHovered = useRef(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [visible, setVisible] = useState(true);
  const [hidden, setHidden] = useState(false);
  const idle = useRef<number>();
  const hideDrawer = useRef<number>();
  const [hoverTime, setHoverTime] = useState<number>();
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [localMuted, setLocalMuted] = useState(() => {
    try { return localStorage.getItem('resenhacast:cinema-muted') === '1'; } catch { return false; }
  });
  const muted = extMuted !== undefined ? extMuted : localMuted;
  const setMuted = (next: boolean) => {
    setLocalMuted(next);
    try { localStorage.setItem('resenhacast:cinema-muted', next ? '1' : '0'); } catch { /* ok */ }
    onMutedChange?.(next);
  };
  const [barVolOpen, setBarVolOpen] = useState(false);
  const [barVolDrag, setBarVolDrag] = useState(false);
  const volCloseTimer = useRef<number>();
  const lastNonZeroVol = useRef(1);
  const [busy, setBusy] = useState(true);
  const held = useRef(false);
  const selecting = useRef(false);
  function wake() {
    setVisible(true);
    clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setVisible(false), 2000);
  }
  function toggleInterface() {
    if (hidden || (!visible && !drawer)) {
      setHidden(false);
      wake();
      return;
    }
    if (drawer) toggle();
    clearTimeout(idle.current);
    setHoverTime(undefined);
    setVisible(false);
    setHidden(true);
  }
  function delayClose() {
    clearTimeout(hideDrawer.current);
    if (drawerTabRef.current !== 'controls') return;
    hideDrawer.current = window.setTimeout(() => {
      if (!held.current && !selecting.current && !drawerHovered.current && drawerTabRef.current === 'controls') {
        setDrawer(false);
      }
    }, 5000);
  }
  function toggle() {
    held.current = false;
    selecting.current = false;
    drawerHovered.current = false;
    clearTimeout(hideDrawer.current);
    setConfirmEnd(false);
    if (!drawer && drawerTabRef.current === 'controls') delayClose();
    setDrawer(!drawer);
  }
  useEffect(() => {
    wake();
    const syncFullscreen = () => {
      setFullscreen(frame.current === document.fullscreenElement);
      wake();
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      clearTimeout(idle.current);
      clearTimeout(hideDrawer.current);
      clearTimeout(volCloseTimer.current);
    };
  }, []);
  const media = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const [localVolume, setLocalVolume] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('resenhacast:cinema-volume'));
      if (Number.isFinite(saved) && saved >= 0 && saved <= 2) return saved;
    } catch { /* ok */ }
    return 1;
  });
  const volume = extVolume !== undefined ? extVolume : localVolume;
  const setVolume = (next: number) => {
    const clamped = Math.max(0, Math.min(2, next));
    if (clamped > 0) lastNonZeroVol.current = clamped;
    setLocalVolume(clamped);
    try { localStorage.setItem('resenhacast:cinema-volume', String(clamped)); } catch { /* ok */ }
    onVolumeChange?.(clamped);
  };
  const currentVolume = useRef(volume);
  const currentMuted = useRef(muted);
  const [boostFailed, setBoostFailed] = useState(false);
  const gain = useRef<GainNode>();
  const subInputRef = useRef<HTMLInputElement>(null);
  const [subMenuOpen, setSubMenuOpen] = useState(false);
  const [localSubId, setLocalSubId] = useState<string | null | undefined>(undefined);
  const [cues, setCues] = useState<VttCue[]>([]);
  const [subBusy, setSubBusy] = useState(false);
  const [subTick, setSubTick] = useState(0);
  const [subStyle, setSubStyle] = useState<'box' | 'white-outline' | 'yellow-outline'>(() => {
    try {
      const v = localStorage.getItem('resenhacast:sub-style');
      if (v === 'white-outline' || v === 'yellow-outline' || v === 'box') return v;
    } catch {}
    return 'box';
  });
  const [subScale, setSubScale] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('resenhacast:sub-scale'));
      if (Number.isFinite(v) && v >= 0.6 && v <= 1.7) return v;
    } catch {}
    return 0.9;
  });
  const [subBottomPct, setSubBottomPct] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('resenhacast:sub-bottom'));
      if (Number.isFinite(v) && v >= 3 && v <= 45) return v;
    } catch {}
    return 5;
  });
  const [subDragging, setSubDragging] = useState(false);
  const subDragRef = useRef<{ startY: number; startBottom: number } | null>(null);
  const [subDelay, setSubDelay] = useState<number>(0);
  const [mediaTime, setMediaTime] = useState<number | null>(null);
  const updateSubStyle = (next: 'box' | 'white-outline' | 'yellow-outline') => {
    setSubStyle(next);
    try { localStorage.setItem('resenhacast:sub-style', next); } catch {}
  };
  const updateSubScale = (next: number) => {
    const clamped = Math.round(Math.max(0.65, Math.min(1.6, next)) * 100) / 100;
    setSubScale(clamped);
    try { localStorage.setItem('resenhacast:sub-scale', String(clamped)); } catch {}
  };
  const updateSubBottom = (next: number) => {
    const clamped = Math.round(Math.max(3, Math.min(45, next)));
    setSubBottomPct(clamped);
    try { localStorage.setItem('resenhacast:sub-bottom', String(clamped)); } catch {}
  };
  const [quality, setQuality] = useState(() => {
    if (isMagnet) return 'magnet';
    const lighter = v.qualities.find((q) => q.height === 720 && q.status === 'ready');
    if (lighter && (!v.original || v.height > 1080 || window.innerWidth < 700)) return '720';
    return v.original ? 'original' : String(v.qualities.find((q) => q.status === 'ready')?.height);
  });
  const [pending, setPending] = useState<number>();
  const [automatic, setAutomatic] = useState(true);
  const lastSwitch = useRef(0);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState(false);
  const [position, setPosition] = useState(s.position);
  const [scrub, setScrub] = useState<number>();
  const [mediaBufferedEnd, setMediaBufferedEnd] = useState(0);
  const pendingSeekRef = useRef<{ target: number; at: number } | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const wanted = v.qualities.find((q) => q.height === pending);
  const readyFormats = v.qualities.filter(q => q.status === 'ready').map(q => q.height).join(',');
  useEffect(() => {
    if (isMagnet || !automatic || !busy || !s.playing || error || blocked) return;
    const controller = new AbortController();
    const formats = readyFormats.split(',').filter(Boolean);
    if (v.original) formats.push('original');
    if (formats.length < 2) return;
    const timer = window.setTimeout(async () => {
      const size = async (format: string) => {
        if (format === 'original') return v.size;
        try {
          const r = await fetch(base + '/' + format, { method: 'HEAD', signal: controller.signal });
          return r.ok ? Number(r.headers.get('content-length')) : 0;
        } catch {
          return 0;
        }
      };
      const choices = await Promise.all(formats.map(async format => ({ format, bytes: await size(format) })));
      const current = choices.find(c => c.format === quality)?.bytes;
      const smaller = choices.filter(c => c.bytes > 0).sort((a, b) => a.bytes - b.bytes)[0];
      if (!controller.signal.aborted && current && smaller && smaller.bytes < current * 0.9) {
        lastSwitch.current = Date.now();
        setQuality(smaller.format);
      }
    }, Math.max(3500, lastSwitch.current + 15000 - Date.now()));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [automatic, busy, s.playing, error, blocked, readyFormats, quality, base, v.original, v.size]);
  useEffect(() => {
    if (wanted?.status === 'ready') {
      setQuality(String(wanted.height));
      setPending(undefined);
    }
  }, [wanted]);
  useEffect(() => {
    const el = media.current!;
    let context: AudioContext;
    try {
      context = new AudioContext();
    } catch {
      setBoostFailed(true);
      return;
    }
    // Don't redirect native audio into a suspended context. Defer attachment
    // through the first effect cleanup when running in React StrictMode.
    let disposed = false;
    function connect() {
      if (disposed || context.state !== 'running' || gain.current) return;
      try {
        const level = context.createGain();
        const limiter = context.createWaveShaper();
        limiter.curve = peakCurve;
        const initGain = currentMuted.current ? 0 : (currentVolume.current * filmGain) / 3;
        level.gain.setValueAtTime(initGain, context.currentTime);
        level.gain.value = initGain;
        level.connect(limiter).connect(context.destination);
        context.createMediaElementSource(el).connect(level);
        gain.current = level;
        el.volume = 1;
        el.muted = currentMuted.current;
      } catch {
        setBoostFailed(true);
        void context.close();
      }
    }
    function resume() {
      if (context.state === 'suspended') void context.resume().then(connect).catch(() => {});
    }
    queueMicrotask(connect);
    context.addEventListener('statechange', connect);
    document.addEventListener('pointerdown', resume);
    document.addEventListener('keydown', resume);
    return () => {
      disposed = true;
      document.removeEventListener('pointerdown', resume);
      document.removeEventListener('keydown', resume);
      context.removeEventListener('statechange', connect);
      gain.current = undefined;
      if (context.state !== 'closed') void context.close();
    };
  }, []);
  useEffect(() => {
    currentVolume.current = volume;
    currentMuted.current = muted;
    const level = gain.current;
    if (level) {
      const now = level.context.currentTime;
      level.gain.cancelScheduledValues(now);
      if (muted || volume <= 0) {
        level.gain.setValueAtTime(0, now);
        level.gain.value = 0;
      } else {
        level.gain.setTargetAtTime((volume * filmGain) / 3, now, 0.008);
      }
    }
    if (media.current) {
      media.current.muted = muted;
      if (!level) media.current.volume = muted ? 0 : Math.min(1, volume);
    }
  }, [volume, muted, quality]);
  const isYouTube = s.sourceType === 'youtube' && !!s.youtubeId;
  const isHlsMagnet = isMagnet && s.playbackMode === 'hls' && !!hlsUrl;
  const hlsRevision = s.hlsRevision || 0;
  const hlsTag = s.hlsTag || '';
  const hlsBaseOffset = isHlsMagnet ? (s.hlsBaseOffset || 0) : 0;
  const activeSrc = isYouTube
    ? ''
    : isHlsMagnet
      ? `${hlsUrl}${hlsUrl?.includes('?') ? '&' : '?'}tag=${encodeURIComponent(hlsTag || String(hlsRevision))}`
      : isMagnet
        ? base
        : `${base}/${quality}`;

  // Manage Hls.js lifecycle for progressive synced Magnet streams
  useEffect(() => {
    if (isYouTube) return;
    const el = media.current;
    if (!el) return;
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setMediaBufferedEnd(0);
    if (!isHlsMagnet || s.buffering || (s.sourceType === 'magnet' && !hlsTag)) {
      if (isHlsMagnet) {
        el.removeAttribute('src');
        el.load();
      }
      return;
    }
    setBusy(true);
    setError(false);
    if (Hls.isSupported()) {
      const initPos = Math.max(
        0,
        s.position + (s.playing ? (Date.now() + offset - s.at) / 1000 : 0) - hlsBaseOffset,
      );
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startPosition: initPos,
        backBufferLength: 60,
        maxBufferLength: 30,
        manifestLoadingRetryDelay: 1200,
        fragLoadingRetryDelay: 1000,
      });
      hlsRef.current = hls;
      hls.loadSource(activeSrc);
      hls.attachMedia(el);
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
          else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
          else setError(true);
        }
      });
      return () => {
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
      };
    }
    el.src = activeSrc;
    return () => {
      el.removeAttribute('src');
    };
  }, [isHlsMagnet, activeSrc, s.buffering]);

  useEffect(() => {
    if (!isMagnet || magnetStatus?.downloadComplete) return;
    const t = window.setInterval(() => setSubTick((n) => n + 1), 15000);
    return () => window.clearInterval(t);
  }, [isMagnet, magnetStatus?.downloadComplete]);

  const availableSubs = s.subtitles || [];
  const effectiveSubId = localSubId !== undefined ? localSubId : (s.activeSubtitleId ?? null);
  const activeSubTrack = availableSubs.find((t) => t.id === effectiveSubId) || null;
  const subDelayKey = `${s.id}::${effectiveSubId || ''}`;
  const subHoldRef = useRef<{ timer?: number; interval?: number }>({});
  const stopSubHold = () => {
    clearTimeout(subHoldRef.current.timer);
    clearInterval(subHoldRef.current.interval);
    subHoldRef.current = {};
  };
  const startSubHold = (fn: () => void) => {
    stopSubHold();
    wake();
    fn();
    subHoldRef.current.timer = window.setTimeout(() => {
      subHoldRef.current.interval = window.setInterval(() => {
        wake();
        fn();
      }, 95);
    }, 360);
  };
  useEffect(() => () => stopSubHold(), []);
  const updateSubDelay = (next: number) => {
    const clamped = Math.round(Math.max(-60, Math.min(60, next)) * 100) / 100;
    const normalized = Object.is(clamped, -0) ? 0 : clamped;
    setSubDelay(normalized);
    try {
      const raw = JSON.parse(localStorage.getItem('resenhacast:sub-delays') || '{}');
      const map: Record<string, number> = raw && typeof raw === 'object' ? raw : {};
      if (normalized === 0) delete map[subDelayKey];
      else map[subDelayKey] = normalized;
      const keys = Object.keys(map);
      if (keys.length > 40) {
        for (const k of keys.slice(0, keys.length - 40)) delete map[k];
      }
      localStorage.setItem('resenhacast:sub-delays', JSON.stringify(map));
    } catch {}
  };
  const stepSubDelay = (delta: number) => {
    setSubDelay((prev) => {
      const clamped = Math.round(Math.max(-60, Math.min(60, prev + delta)) * 100) / 100;
      const normalized = Object.is(clamped, -0) ? 0 : clamped;
      try {
        const raw = JSON.parse(localStorage.getItem('resenhacast:sub-delays') || '{}');
        const map: Record<string, number> = raw && typeof raw === 'object' ? raw : {};
        if (normalized === 0) delete map[subDelayKey];
        else map[subDelayKey] = normalized;
        const keys = Object.keys(map);
        if (keys.length > 40) {
          for (const k of keys.slice(0, keys.length - 40)) delete map[k];
        }
        localStorage.setItem('resenhacast:sub-delays', JSON.stringify(map));
      } catch {}
      return normalized;
    });
  };
  const formatSubDelay = (sec: number) => {
    if (sec === 0) return '0s';
    const sign = sec > 0 ? '+' : '-';
    const abs = Math.abs(sec);
    const num = Number.isInteger(abs) ? String(abs) : String(Number(abs.toFixed(2))).replace('.', ',');
    return `${sign}${num}s`;
  };
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('resenhacast:sub-delays') || '{}');
      const saved = Number(raw?.[subDelayKey]);
      setSubDelay(Number.isFinite(saved) && saved >= -60 && saved <= 60 ? Math.round(saved * 100) / 100 : 0);
    } catch {
      setSubDelay(0);
    }
  }, [subDelayKey]);

  useEffect(() => {
    if (!activeSubTrack) {
      setCues([]);
      return;
    }
    const ctrl = new AbortController();
    fetch(`${activeSubTrack.url}${activeSubTrack.url.includes('?') ? '&' : '?'}t=${subTick}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.text() : ''))
      .then((txt) => {
        if (!ctrl.signal.aborted) setCues(txt ? parseWebVtt(txt) : []);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setCues([]);
      });
    return () => ctrl.abort();
  }, [activeSubTrack?.id, activeSubTrack?.url, subTick]);

  useEffect(() => {
    setBusy(true);
    setBlocked(false);
    setError(false);
  }, [quality, hlsRevision, s.id]);

  // Reset YouTube host retry & ad state on new videoId
  useEffect(() => {
    setYtErrorCode(null);
    setYtHostMode('main');
    setYtAdPlaying(false);
    setYtCaptions([]);
    setYtQualMenuOpen(false);
    ytWasAdRef.current = false;
    ytBridgeActiveRef.current = false;
  }, [s.youtubeId]);

  const postYtBridgeCmd = (payload: Record<string, unknown>) => {
    try {
      const iframe = ytPlayerRef.current?.getIframe?.() || ytMountRef.current?.querySelector('iframe');
      iframe?.contentWindow?.postMessage(payload, '*');
    } catch {}
  };

  const trackKey = (tr: { languageCode: string; vssId?: string; kind?: string }) =>
    `${tr.languageCode}|${tr.vssId || ''}|${tr.kind || ''}`;

  const readYtTrackList = (p: YTPlayerInstance): YTCaptionTrack[] => {
    try {
      const raw = p.getOption?.('captions', 'tracklist');
      if (!Array.isArray(raw)) return [];
      const seen = new Set<string>();
      const list: YTCaptionTrack[] = [];
      for (const item of raw) {
        const rec = item as Record<string, unknown>;
        const code = typeof rec?.languageCode === 'string' ? rec.languageCode.trim() : '';
        const vssId = typeof rec?.vss_id === 'string' ? rec.vss_id.trim() : (typeof rec?.vssId === 'string' ? rec.vssId.trim() : '');
        const kind = typeof rec?.kind === 'string' ? rec.kind.trim() : '';
        const key = `${code}|${vssId}|${kind}`;
        if (!code || seen.has(key)) continue;
        seen.add(key);
        const name = String(rec?.languageName || rec?.displayName || code).trim();
        list.push({ languageCode: code, languageName: name, ...(vssId ? { vssId } : {}), ...(kind ? { kind } : {}) });
      }
      return list;
    } catch {
      return [];
    }
  };

  const mergeYtTracks = (next: YTCaptionTrack[]) => {
    if (!next.length) return;
    setYtCaptions((prev) => {
      const map = new Map<string, YTCaptionTrack>();
      for (const t of prev) map.set(trackKey(t), t);
      for (const t of next) map.set(trackKey(t), t);
      const merged = Array.from(map.values());
      if (merged.length === prev.length && merged.every((x, i) => trackKey(x) === trackKey(prev[i]))) return prev;
      return merged;
    });
  };

  const applyYtCaptions = (p: YTPlayerInstance, langKey: string | null, explicitTrack?: YTCaptionTrack | null) => {
    try {
      const found = readYtTrackList(p);
      mergeYtTracks(found);
      if (!langKey) {
        // Keep captions module loaded so tracklist stays discoverable, and just clear active track.
        p.setOption?.('captions', 'track', {});
        postYtBridgeCmd({ rcYtCmd: 'setCaption', track: null });
        return;
      }
      const chosen =
        explicitTrack ||
        found.find((t) => trackKey(t) === langKey || t.languageCode === langKey) ||
        ytCaptions.find((t) => trackKey(t) === langKey || t.languageCode === langKey) ||
        { languageCode: langKey.split('|')[0], languageName: langKey };
      p.loadModule?.('captions');
      const payload = {
        languageCode: chosen.languageCode,
        ...(chosen.vssId ? { vss_id: chosen.vssId, vssId: chosen.vssId } : {}),
        ...(chosen.kind ? { kind: chosen.kind } : {}),
      };
      p.setOption?.('captions', 'track', payload);
      postYtBridgeCmd({ rcYtCmd: 'setCaption', track: chosen });
    } catch {}
  };

  const detectYtAd = (p: YTPlayerInstance, sess: NonNullable<CinemaState['session']>, mainId: string) => {
    try {
      const vd = p.getVideoData?.();
      const vdId = typeof vd?.video_id === 'string' ? vd.video_id : '';
      if (vdId && mainId && vdId !== mainId) return true;
      const dur = p.getDuration?.() || 0;
      if (sess.duration > 35 && dur > 0 && dur < Math.min(sess.duration * 0.45, 95) && Math.abs(dur - sess.duration) > 15 && !vd?.title) {
        return true;
      }
    } catch {}
    return false;
  };

  // Synchronized YouTube IFrame Player API lifecycle (no native YouTube UI controls)
  const ytLatestRef = useRef({ s, offset, volume, muted, canControl, control });
  ytLatestRef.current = { s, offset, volume, muted, canControl, control };

  useEffect(() => {
    if (!isYouTube || !s.youtubeId) {
      ytPlayerRef.current = null;
      ytAlignRef.current = () => {};
      ytAudioAppliedRef.current = null;
      ytDurationSentRef.current = 0;
      setYtDuration(0);
      setYtAdPlaying(false);
      if (ytMountRef.current) ytMountRef.current.replaceChildren();
      return;
    }
    let disposed = false;
    let timer = 0;
    let ccCheckTimer = 0;
    const onBridgeMessage = (ev: MessageEvent) => {
      const b = ev?.data?.rcYtBridge;
      if (!b || typeof b !== 'object' || disposed) return;
      ytBridgeActiveRef.current = true;
      if (Array.isArray(b.availableQualities) && b.availableQualities.length) {
        const filtered = YT_QUALITY_ORDER.filter((q) => b.availableQualities.includes(q));
        if (filtered.length) {
          const nextList = filtered.includes('auto') ? filtered : ['auto', ...filtered];
          setYtQualities((prev) =>
            prev.length === nextList.length && prev.every((q, i) => q === nextList[i]) ? prev : nextList,
          );
        }
      }
      if (typeof b.playbackQuality === 'string' && b.playbackQuality) {
        setYtActiveQuality((prev) => (prev === b.playbackQuality ? prev : b.playbackQuality));
      }
      if (Array.isArray(b.captions)) {
        mergeYtTracks(b.captions as YTCaptionTrack[]);
      }
    };
    window.addEventListener('message', onBridgeMessage);
    const mainYtId = s.youtubeId;
    const hostEl = ytMountRef.current;
    if (!hostEl) return;
    hostEl.replaceChildren();
    const slot = document.createElement('div');
    slot.className = 'cin-yt-slot';
    hostEl.appendChild(slot);
    ytLastSeekRef.current = 0;
    ytPlayAttemptAtRef.current = 0;
    ytWasAdRef.current = false;
    ytAudioAppliedRef.current = null;
    ytDurationSentRef.current = 0;
    setBusy(true);
    setError(false);
    setBlocked(false);

    const alignYT = () => {
      const p = ytPlayerRef.current;
      if (!p || disposed) return;
      const { s: sess, offset: off, volume: vol, muted: mut, canControl: ctrlAllowed, control: ctrl } = ytLatestRef.current;
      try {
        const volPct = Math.min(100, Math.max(0, Math.round(vol * 100)));
        if (!ytAudioAppliedRef.current || ytAudioAppliedRef.current.vol !== volPct || ytAudioAppliedRef.current.mut !== mut) {
          ytAudioAppliedRef.current = { vol: volPct, mut };
          p.setVolume(volPct);
          if (mut) p.mute();
          else p.unMute();
        }

        const rawTarget = Math.max(0, sess.position + (sess.playing ? (Date.now() + off - sess.at) / 1000 : 0));
        const adNow = detectYtAd(p, sess, mainYtId);
        if (adNow) {
          ytWasAdRef.current = true;
          setYtAdPlaying(true);
          setBusy(false);
          setBlocked(false);
          const roomDur = sess.duration > 0 ? sess.duration : 0;
          setPosition(roomDur > 0 ? Math.min(roomDur, rawTarget) : rawTarget);
          return;
        }
        if (ytWasAdRef.current) {
          // Returning from a local YouTube ad: clear seek cooldown once so we jump back to the host / adblock majority immediately.
          ytWasAdRef.current = false;
          setYtAdPlaying(false);
          ytLastSeekRef.current = 0;
          ytPlayAttemptAtRef.current = 0;
        }

        const dur = p.getDuration?.() || 0;
        if (dur > 0) {
          setYtDuration((prev) => (Math.abs(prev - dur) > 0.5 ? dur : prev));
          if (
            ctrlAllowed &&
            Math.abs(ytDurationSentRef.current - dur) > 2 &&
            (sess.duration <= 0 || Math.abs(sess.duration - dur) > 2)
          ) {
            ytDurationSentRef.current = dur;
            ctrl('duration', dur);
          }
        }
        const avail = p.getAvailableQualityLevels?.();
        if (Array.isArray(avail) && avail.length) {
          const filtered = YT_QUALITY_ORDER.filter((q) => avail.includes(q));
          if (filtered.length) {
            const nextList = filtered.includes('auto') ? filtered : ['auto', ...filtered];
            setYtQualities((prev) =>
              prev.length === nextList.length && prev.every((q, i) => q === nextList[i]) ? prev : nextList,
            );
          }
        }
        const curQual = p.getPlaybackQuality?.();
        if (curQual) setYtActiveQuality((prev) => (prev === curQual ? prev : curQual));

        if (ytPrefsRef.current.captionLang === null) {
          const activeTrack = p.getOption?.('captions', 'track') as { languageCode?: string } | undefined;
          if (activeTrack && activeTrack.languageCode) {
            applyYtCaptions(p, null);
          }
        }

        const effectiveDur = dur > 0 ? dur : (sess.duration > 0 ? sess.duration : 0);
        const target = effectiveDur > 0 ? Math.min(effectiveDur, rawTarget) : rawTarget;
        setPosition(target);
        const st = p.getPlayerState?.();
        const cur = p.getCurrentTime?.() || 0;
        const now = performance.now();
        // Never bypass the drift threshold: seeking unnecessarily when already within ~1.8s causes buffering/audio stutters!
        if (st !== 3 && st !== -1 && Math.abs(cur - target) > 1.8 && now - ytLastSeekRef.current > 2400) {
          ytLastSeekRef.current = now;
          p.seekTo(target, true);
        }
        if (sess.playing) {
          if (st !== 1 && st !== 3) {
            if (!ytPlayAttemptAtRef.current) ytPlayAttemptAtRef.current = now;
            p.playVideo();
            if (now - ytPlayAttemptAtRef.current > 2000) {
              setBlocked(true);
              setBusy(false);
            }
          } else {
            ytPlayAttemptAtRef.current = 0;
          }
        } else {
          ytPlayAttemptAtRef.current = 0;
          if (st === 1) p.pauseVideo();
        }
      } catch {}
    };
    ytAlignRef.current = alignYT;

    void loadYouTubeApi()
      .then((YT) => {
        if (disposed || !slot.isConnected) return;
        const playerHost = ytHostMode === 'nocookie' ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com';
        const savedQual = ytPrefsRef.current.quality;
        const initVars: Record<string, string | number> = {
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          rel: 0,
          iv_load_policy: 3,
          cc_load_policy: 0,
          playsinline: 1,
          autoplay: 1,
          mute: muted ? 1 : 0,
          enablejsapi: 1,
          origin: window.location.origin,
          widget_referrer: window.location.origin,
        };
        if (savedQual && savedQual !== 'auto') initVars.vq = savedQual;
        const player = new YT.Player(slot, {
          host: playerHost,
          videoId: mainYtId,
          width: '100%',
          height: '100%',
          playerVars: initVars,
          events: {
            onReady: ({ target }) => {
              if (disposed) { try { target.destroy(); } catch {} return; }
              ytPlayerRef.current = target;
              setBusy(false);
              applyYtCaptions(target, ytPrefsRef.current.captionLang);
              if (ytPrefsRef.current.quality && ytPrefsRef.current.quality !== 'auto') {
                postYtBridgeCmd({ rcYtCmd: 'setQuality', quality: ytPrefsRef.current.quality });
              }
              postYtBridgeCmd({ rcYtCmd: 'syncState' });
              ccCheckTimer = window.setTimeout(() => {
                if (!disposed) {
                  applyYtCaptions(target, ytPrefsRef.current.captionLang);
                  postYtBridgeCmd({ rcYtCmd: 'syncState' });
                }
              }, 600);
              alignYT();
              timer = window.setInterval(alignYT, 350);
            },
            onApiChange: ({ target }) => {
              if (disposed) return;
              mergeYtTracks(readYtTrackList(target));
              postYtBridgeCmd({ rcYtCmd: 'syncState' });
              if (ytPrefsRef.current.captionLang === null) {
                applyYtCaptions(target, null);
              }
            },
            onStateChange: ({ data, target }) => {
              if (disposed) return;
              const adNow = detectYtAd(target, ytLatestRef.current.s, mainYtId);
              if (data === 1 || data === 2 || data === 5) setBusy(false);
              else if (data === 3) setBusy(true);
              else if (data === 0) {
                if (adNow) return;
                const dur = target.getDuration?.() || ytLatestRef.current.s.duration || 0;
                const cur = target.getCurrentTime?.() || 0;
                if (dur > 0 && cur < dur - 4) return;
                if (advanceSentRef.current !== ytLatestRef.current.s.id) {
                  advanceSentRef.current = ytLatestRef.current.s.id;
                  ytLatestRef.current.control('advance');
                }
              }
              if (data === 1) {
                ytPlayAttemptAtRef.current = 0;
                setBlocked(false);
                if (!adNow && ytPrefsRef.current.captionLang === null) {
                  const activeTrack = target.getOption?.('captions', 'track') as { languageCode?: string } | undefined;
                  if (activeTrack && activeTrack.languageCode) applyYtCaptions(target, null);
                }
                alignYT();
              }
              if (!adNow) {
                try {
                  const dur = target.getDuration?.() || 0;
                  if (dur > 0) setYtDuration((prev) => (Math.abs(prev - dur) > 0.5 ? dur : prev));
                } catch {}
              }
            },
            onError: (ev) => {
              if (disposed) return;
              const code = Number(ev?.data || 0) || null;
              if (ytHostMode === 'main' && (code === 101 || code === 150 || code === 153 || code === 5)) {
                setYtHostMode('nocookie');
                return;
              }
              setBusy(false);
              setYtErrorCode(code);
              setError(true);
            },
          },
        });
        ytPlayerRef.current = player;
      })
      .catch(() => {
        if (!disposed) {
          setBusy(false);
          setError(true);
        }
      });

    return () => {
      disposed = true;
      window.removeEventListener('message', onBridgeMessage);
      window.clearInterval(timer);
      window.clearTimeout(ccCheckTimer);
      ytAlignRef.current = () => {};
      try { ytPlayerRef.current?.destroy(); } catch {}
      ytPlayerRef.current = null;
      hostEl.replaceChildren();
    };
  }, [isYouTube, s.youtubeId, ytHostMode]);

  useEffect(() => {
    if (isYouTube) return;
    const el = media.current!;
    if (!el) return;
    let lastSeek = -Infinity;
    let disposed = false,
      starting = false;
    function align() {
      const effectiveDuration = s.duration > 0 ? s.duration : (Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0);
      if (el.buffered.length > 0) {
        setMediaBufferedEnd(hlsBaseOffset + el.buffered.end(el.buffered.length - 1));
      }
      const pend = pendingSeekRef.current;
      if (pend && Date.now() - pend.at < 2600 && Math.abs(s.position - pend.target) > 2) {
        if (!el.paused) el.pause();
        setPosition(pend.target);
        return;
      }
      if (pend && (Date.now() - pend.at >= 2600 || Math.abs(s.position - pend.target) <= 2)) {
        pendingSeekRef.current = null;
      }
      if (s.buffering) {
        if (!el.paused) el.pause();
        setPosition(s.position);
        return;
      }
      const rawTarget = Math.max(0, s.position + (s.playing ? (Date.now() + offset - s.at) / 1000 : 0));
      const target = effectiveDuration > 0 ? Math.min(effectiveDuration, rawTarget) : rawTarget;
      setPosition(target);
      if (el.readyState > 0 && Number.isFinite(el.currentTime)) {
        setMediaTime(hlsBaseOffset + el.currentTime);
      } else {
        setMediaTime(null);
      }
      if (!s.playing && !el.paused) el.pause();
      if (!el.readyState || el.seeking || el.error) return;
      if (isMagnet && s.duration <= 0 && Number.isFinite(el.duration) && el.duration > 0) {
        control('duration', el.duration);
      }
      const desiredMediaTime = Math.max(0, target - hlsBaseOffset);
      const delta = desiredMediaTime - el.currentTime;
      const ended = effectiveDuration > 0 && target >= effectiveDuration;
      const seekableEnd = el.seekable.length > 0 ? el.seekable.end(el.seekable.length - 1) : 0;
      // Never clamp el.currentTime past real el.seekable.end (which snaps to EOF/0:00)
      const canLocalSeek = !isHlsMagnet || (seekableEnd > 0 && desiredMediaTime <= seekableEnd + 0.25);
      if (canLocalSeek &&
          Math.abs(delta) > (s.playing ? 0.85 : 0.12) &&
          (!s.playing || performance.now() - lastSeek > 2200) &&
          (!s.playing || el.paused || el.readyState >= 1)) {
        try {
          el.currentTime = desiredMediaTime;
          lastSeek = performance.now();
        } catch { /* ignore unseekable range */ }
      }
      const speed =
        s.playing && Math.abs(delta) > 0.18 && Math.abs(delta) < 0.85 ? 1 + Math.sign(delta) * 0.045 : 1;
      if (el.playbackRate !== speed) el.playbackRate = speed;
      if (!s.playing || ended) {
        el.pause();
        return;
      }
      if (el.paused && !blocked && !starting) {
        starting = true;
        void el
          .play()
          .catch((err) => {
            if (!disposed && err.name !== 'AbortError') setBlocked(true);
          })
          .finally(() => {
            starting = false;
          });
      }
    }
    el.addEventListener('loadedmetadata', align);
    el.addEventListener('canplay', align);
    el.addEventListener('timeupdate', align);
    el.addEventListener('seeked', align);
    document.addEventListener('visibilitychange', align);
    const timer = setInterval(align, 600);
    align();
    return () => {
      disposed = true;
      clearInterval(timer);
      el.removeEventListener('loadedmetadata', align);
      el.removeEventListener('canplay', align);
      el.removeEventListener('timeupdate', align);
      el.removeEventListener('seeked', align);
      document.removeEventListener('visibilitychange', align);
    };
  }, [s, offset, quality, blocked, hlsBaseOffset, isHlsMagnet]);
  function change(value: string) {
    setAutomatic(value === 'auto');
    if (value === 'auto') {
      setPending(undefined);
      if (v.original) setQuality('original');
      return;
    }
    if (value === 'original' || v.qualities.some((q) => String(q.height) === value && q.status === 'ready')) {
      setQuality(value);
      setPending(undefined);
    } else {
      setPending(Number(value));
      void request(Number(value)).catch(() => setPending(undefined));
    }
  }
  const knownDuration = isYouTube
    ? (s.duration > 0 ? s.duration : ytDuration)
    : (s.duration > 0 ? s.duration : (Number.isFinite(media.current?.duration) && media.current!.duration > 0 ? media.current!.duration : 0));
  const displayPosition = scrub ?? position;
  const preview = scrub ?? hoverTime;
  const playing = s.playing && (knownDuration <= 0 || position < knownDuration);
  const playbackLabel = playing ? 'Pausar' : 'Reproduzir';
  const controlDeniedTitle = 'Apenas administradores ou quem colocou este vídeo podem controlar a reprodução';
  const playbackButton = (
    <button
      className="cin-play"
      disabled={!canControl}
      title={canControl ? playbackLabel + ' para todos' : controlDeniedTitle}
      aria-label={playbackLabel}
      onClick={() => {
        if (canControl) control(playing ? 'pause' : 'play');
      }}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path d={playing ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 2v16l13-8z'} />
      </svg>
    </button>
  );
  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f.name])), [folders]);
  const miniVideos = useMemo(() => {
    const q = normalizeFilter(libSearch.trim());
    const list = videos.filter((item) => {
      if (item.status !== 'ready' || (!item.original && !item.qualities.some((qual) => qual.status === 'ready'))) {
        return false;
      }
      if (
        q &&
        !normalizeFilter([item.title, item.metadata?.name, ...(item.metadata?.cast || [])].join(' ')).includes(q)
      ) {
        return false;
      }
      if (libFilter === 'recent') return !!item.last_played;
      if (libFilter !== 'all') return item.folder === libFilter;
      return true;
    });
    if (libFilter === 'recent') {
      list.sort((a, b) => Number(b.last_played || 0) - Number(a.last_played || 0));
    }
    return list;
  }, [videos, libFilter, libSearch]);
  const maximized = fullscreen || expanded;
  const fullscreenLabel = maximized ? 'Sair da tela cheia' : 'Tela cheia';
  async function toggleFullscreen() {
    const el = frame.current;
    if (!el) return;
    if (expanded) return setExpanded(false);
    if (document.fullscreenElement === el) return document.exitFullscreen();
    // Keep the room controls available even without native element fullscreen.
    if (!document.fullscreenEnabled) return setExpanded(true);
    try {
      await el.requestFullscreen();
    } catch {
      setExpanded(true);
    }
  }
  const fullscreenButton = (
    <button title={fullscreenLabel} aria-label={fullscreenLabel} onClick={toggleFullscreen}>
      {maximized ? <IcMinimize size={19} /> : <IcExpand size={19} />}
      <span>{fullscreenLabel}</span>
    </button>
  );
  const toggleMute = () => {
    if (!volume || (muted && volume === 0)) {
      setVolume(lastNonZeroVol.current || 1);
      setMuted(false);
    } else {
      setMuted(!muted);
    }
  };
  const effectiveVol = muted ? 0 : volume;
  const volumeIcon = effectiveVol <= 0 ? <IcVolumeOff size={18} /> : <IcVolume size={18} />;
  const maxVol = boostFailed ? 1 : 2;
  const barVolumeControl = (
    <div
      className={`cin-bar-vol ${barVolOpen || barVolDrag ? 'is-open' : ''}`}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') {
          clearTimeout(volCloseTimer.current);
          setBarVolOpen(true);
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'touch' && !barVolDrag) {
          clearTimeout(volCloseTimer.current);
          volCloseTimer.current = window.setTimeout(() => setBarVolOpen(false), 180);
        }
      }}
      onFocus={() => {
        clearTimeout(volCloseTimer.current);
        setBarVolOpen(true);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null) && !barVolDrag) {
          setBarVolOpen(false);
        }
      }}
    >
      <button
        type="button"
        className="cin-bar-vol-btn"
        aria-label={muted || !volume ? 'Ativar som do filme' : 'Silenciar filme'}
        title={muted || !volume ? 'Ativar som' : 'Silenciar'}
        onClick={(e) => {
          e.stopPropagation();
          if (e.detail === 0 || window.matchMedia('(pointer: coarse)').matches) {
            if (!barVolOpen) { setBarVolOpen(true); return; }
          }
          toggleMute();
        }}
      >
        {volumeIcon}
      </button>
      <div className="cin-bar-vol-pop" aria-hidden={!(barVolOpen || barVolDrag)}>
        <span className="cin-bar-vol-pct">{Math.round(effectiveVol * 100)}%</span>
        <div className="cin-bar-vol-track">
          <div className="cin-bar-vol-fill" style={{ height: `${Math.min(100, (effectiveVol / maxVol) * 100)}%` }} />
          <input
            type="range"
            min={0}
            max={maxVol}
            step={0.01}
            value={effectiveVol}
            aria-label="Volume do filme"
            aria-valuetext={`${Math.round(effectiveVol * 100)}%`}
            onPointerDown={(e) => {
              e.stopPropagation();
              setBarVolDrag(true);
              clearTimeout(idle.current);
              clearTimeout(volCloseTimer.current);
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerUp={() => {
              setBarVolDrag(false);
              wake();
            }}
            onPointerCancel={() => setBarVolDrag(false)}
            onLostPointerCapture={() => setBarVolDrag(false)}
            onChange={(e) => {
              setMuted(false);
              setVolume(Number(e.currentTarget.value));
            }}
          />
        </div>
      </div>
    </div>
  );
  const activeCueText = useMemo(() => {
    if (!cues.length) return '';
    const baseTime = scrub !== undefined ? scrub : (mediaTime !== null ? mediaTime : position);
    const t = baseTime - subDelay;
    const seen = new Set<string>();
    const active: string[] = [];
    for (const c of cues) {
      if (t >= c.start && t < c.end) {
        if (!seen.has(c.text)) {
          seen.add(c.text);
          active.push(c.text);
        }
      }
    }
    return active.slice(-2).join('\n');
  }, [cues, mediaTime, position, scrub, subDelay]);

  const selectYtCaption = (tr: YTCaptionTrack | null) => {
    const key = tr ? trackKey(tr) : null;
    setYtCaptionLang(key);
    try { localStorage.setItem('resenhacast:yt-cc', key || 'off'); } catch {}
    if (ytPlayerRef.current) applyYtCaptions(ytPlayerRef.current, key, tr);
    setSubMenuOpen(false);
  };

  const changeYtQuality = (nextQ: string) => {
    const normalized = nextQ in YT_QUALITY_LABELS ? nextQ : 'auto';
    setYtQuality(normalized);
    try { localStorage.setItem('resenhacast:yt-quality', normalized); } catch {}
    setYtQualMenuOpen(false);
    const p = ytPlayerRef.current;
    if (!p || !s.youtubeId || detectYtAd(p, s, s.youtubeId)) return;
    const qCode = normalized === 'auto' ? 'default' : normalized;
    try {
      // Never reload/seek via loadVideoById (causes stutters and is ignored by ABR on web);
      // update playback quality cleanly via Electron bridge (#movie_player.setPlaybackQualityRange) + public hint.
      postYtBridgeCmd({ rcYtCmd: 'setQuality', quality: normalized });
      p.setPlaybackQuality?.(qCode);
      setYtActiveQuality(normalized);
    } catch {}
  };

  const ytQualityButtonLabel = YT_QUALITY_SHORT[ytQuality === 'auto' ? (ytActiveQuality in YT_QUALITY_SHORT ? ytActiveQuality : 'auto') : ytQuality] || 'Auto';
  const ytQualityControl = isYouTube ? (
    <div className={`cin-bar-sub ${ytQualMenuOpen ? 'is-open' : ''}`}>
      <button
        type="button"
        className={`cin-bar-cc-btn ${ytQuality !== 'auto' ? 'is-active' : ''}`}
        title="Qualidade do YouTube (só para você)"
        aria-label="Qualidade do YouTube"
        aria-expanded={ytQualMenuOpen}
        onClick={(e) => {
          e.stopPropagation();
          setSubMenuOpen(false);
          setYtQualMenuOpen((o) => !o);
        }}
      >
        {ytQuality === 'auto' ? 'Auto' : ytQualityButtonLabel}
      </button>
      {ytQualMenuOpen && (
        <div className="cin-bar-sub-pop" role="menu" onClick={(e) => e.stopPropagation()}>
          <strong>Qualidade do vídeo</strong>
          {ytQualities.map((q) => (
            <button
              key={q}
              type="button"
              className={ytQuality === q ? 'is-selected' : ''}
              onClick={() => changeYtQuality(q)}
            >
              {YT_QUALITY_LABELS[q] || q}
              {q === 'auto' && ytActiveQuality in YT_QUALITY_SHORT && ytActiveQuality !== 'auto'
                ? ` (${YT_QUALITY_SHORT[ytActiveQuality]})`
                : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  ) : null;

  const audioTracks = magnetStatus?.audioTracks || [];
  const subtitleControl = (
    <div className={`cin-bar-sub ${subMenuOpen ? 'is-open' : ''}`}>
      <input
        ref={subInputRef}
        type="file"
        hidden
        accept=".srt,.vtt,.ass,.ssa,text/plain"
        onChange={async (e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (!file || !onUploadSubtitle) return;
          setSubBusy(true);
          try {
            const content = await file.text();
            await onUploadSubtitle(file.name, content);
            setLocalSubId(undefined);
            setSubMenuOpen(false);
          } catch { /* ignore */ } finally {
            setSubBusy(false);
          }
        }}
      />
      <button
        type="button"
        className={`cin-bar-cc-btn ${(isYouTube ? ytCaptionLang !== null : !!activeSubTrack) ? 'is-active' : ''}`}
        title={isYouTube ? 'Legendas do YouTube' : 'Legendas e faixas'}
        aria-label="Legendas"
        aria-expanded={subMenuOpen}
        onClick={(e) => {
          e.stopPropagation();
          setYtQualMenuOpen(false);
          if (isYouTube && ytPlayerRef.current) {
            mergeYtTracks(readYtTrackList(ytPlayerRef.current));
            postYtBridgeCmd({ rcYtCmd: 'syncState' });
          }
          setSubMenuOpen((o) => !o);
        }}
      >
        CC
      </button>
      {subMenuOpen && (
        <div className={`cin-bar-sub-pop ${!isYouTube ? 'is-rich' : ''}`} role="menu" onClick={(e) => e.stopPropagation()}>
          {isYouTube ? (
            <>
              <strong>Legendas do YouTube</strong>
              <button
                type="button"
                className={`cin-sub-track-btn ${ytCaptionLang === null ? 'is-selected' : ''}`}
                onClick={() => selectYtCaption(null)}
              >
                <span>Desativada</span>
                {ytCaptionLang === null && <i className="cin-sub-dot" aria-hidden="true" />}
              </button>
              {ytCaptions.length > 0 ? (
                ytCaptions.map((tr) => {
                  const key = trackKey(tr);
                  const selected = ytCaptionLang === key || ytCaptionLang === tr.languageCode;
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`cin-sub-track-btn ${selected ? 'is-selected' : ''}`}
                      onClick={() => selectYtCaption(tr)}
                    >
                      <span>{tr.languageName}</span>
                      {selected && <i className="cin-sub-dot" aria-hidden="true" />}
                    </button>
                  );
                })
              ) : (
                <small className="cin-sub-hint">Nenhuma faixa de legenda detectada neste vídeo.</small>
              )}
            </>
          ) : (
            <div className="cin-sub-grid">
              <div className="cin-sub-col cin-sub-col-tracks">
                <strong className="cin-sub-col-title">Legendas</strong>
                <div className="cin-sub-track-list">
                  <button
                    type="button"
                    className={`cin-sub-track-btn ${!effectiveSubId ? 'is-selected' : ''}`}
                    onClick={() => {
                      setLocalSubId(null);
                      onSelectSubtitle?.(null);
                      setSubMenuOpen(false);
                    }}
                  >
                    <span>Desativada</span>
                    {!effectiveSubId && <i className="cin-sub-dot" aria-hidden="true" />}
                  </button>
                  {availableSubs.map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      className={`cin-sub-track-btn ${effectiveSubId === tr.id ? 'is-selected' : ''}`}
                      onClick={() => {
                        setLocalSubId(tr.id);
                        onSelectSubtitle?.(tr.id);
                        setSubMenuOpen(false);
                      }}
                    >
                      <span>{tr.label}</span>
                      {effectiveSubId === tr.id && <i className="cin-sub-dot" aria-hidden="true" />}
                    </button>
                  ))}
                </div>
                {onUploadSubtitle && (
                  <button
                    type="button"
                    className="cin-sub-upload-btn"
                    disabled={subBusy}
                    onClick={() => subInputRef.current?.click()}
                  >
                    {subBusy ? 'Enviando…' : '+ Enviar .SRT / .VTT'}
                  </button>
                )}
                {audioTracks.length > 1 && onSelectAudio && (
                  <div className="cin-sub-audio-group">
                    <strong className="cin-sub-col-title">Áudio da sala</strong>
                    <div className="cin-sub-track-list">
                      {audioTracks.map((a) => {
                        const sel = magnetStatus?.selectedAudioIndex === a.index;
                        return (
                          <button
                            key={a.index}
                            type="button"
                            className={`cin-sub-track-btn ${sel ? 'is-selected' : ''}`}
                            onClick={() => {
                              onSelectAudio(a.index);
                              setSubMenuOpen(false);
                            }}
                          >
                            <span>{a.title || a.language || `Faixa ${a.index + 1}`}</span>
                            {sel && <i className="cin-sub-dot" aria-hidden="true" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="cin-sub-col cin-sub-col-settings">
                <div className="cin-sub-pref-head">
                  <strong className="cin-sub-col-title">Ajustes da legenda</strong>
                  <button
                    type="button"
                    className="cin-sub-reset"
                    onClick={() => {
                      updateSubStyle('box');
                      updateSubScale(0.9);
                      updateSubBottom(5);
                      updateSubDelay(0);
                    }}
                  >
                    Padrão
                  </button>
                </div>

                <div className="cin-sub-field">
                  <div className="cin-sub-field-head">
                    <span>Atraso</span>
                    {subDelay !== 0 ? (
                      <button
                        type="button"
                        className="cin-sub-reset"
                        onClick={() => updateSubDelay(0)}
                      >
                        Zerar
                      </button>
                    ) : (
                      <small>{subDelay === 0 ? '− adianta · + atrasa' : ''}</small>
                    )}
                  </div>
                  <div className="cin-sub-stepper" role="group" aria-label="Atraso da legenda">
                    <button
                      type="button"
                      className="cin-step-btn"
                      aria-label="Adiantar legenda"
                      title="Adiantar legenda (-0,25s · segure para repetir · Shift: -1s)"
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.preventDefault();
                        const step = e.shiftKey ? -1 : -0.25;
                        startSubHold(() => stepSubDelay(step));
                      }}
                      onPointerUp={stopSubHold}
                      onPointerLeave={stopSubHold}
                      onPointerCancel={stopSubHold}
                      onClick={(e) => {
                        if (e.detail === 0) stepSubDelay(e.shiftKey ? -1 : -0.25);
                      }}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="cin-step-val"
                      title={subDelay !== 0 ? 'Clique para zerar o atraso' : 'Atraso atual da legenda'}
                      aria-live="polite"
                      onClick={() => {
                        if (subDelay !== 0) updateSubDelay(0);
                      }}
                    >
                      {formatSubDelay(subDelay)}
                    </button>
                    <button
                      type="button"
                      className="cin-step-btn"
                      aria-label="Atrasar legenda"
                      title="Atrasar legenda (+0,25s · segure para repetir · Shift: +1s)"
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.preventDefault();
                        const step = e.shiftKey ? 1 : 0.25;
                        startSubHold(() => stepSubDelay(step));
                      }}
                      onPointerUp={stopSubHold}
                      onPointerLeave={stopSubHold}
                      onPointerCancel={stopSubHold}
                      onClick={(e) => {
                        if (e.detail === 0) stepSubDelay(e.shiftKey ? 1 : 0.25);
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="cin-sub-field">
                  <div className="cin-sub-field-head">
                    <span>Tamanho</span>
                  </div>
                  <div className="cin-sub-stepper" role="group" aria-label="Tamanho da legenda">
                    <button
                      type="button"
                      className="cin-step-btn"
                      aria-label="Diminuir tamanho da legenda"
                      disabled={subScale <= 0.65}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.preventDefault();
                        startSubHold(() => setSubScale((p) => {
                          const next = Math.round(Math.max(0.65, Math.min(1.6, p - 0.05)) * 100) / 100;
                          try { localStorage.setItem('resenhacast:sub-scale', String(next)); } catch {}
                          return next;
                        }));
                      }}
                      onPointerUp={stopSubHold}
                      onPointerLeave={stopSubHold}
                      onPointerCancel={stopSubHold}
                      onClick={(e) => {
                        if (e.detail === 0) updateSubScale(subScale - 0.05);
                      }}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="cin-step-val"
                      title="Clique para voltar ao tamanho padrão (90%)"
                      onClick={() => updateSubScale(0.9)}
                    >
                      {Math.round(subScale * 100)}%
                    </button>
                    <button
                      type="button"
                      className="cin-step-btn"
                      aria-label="Aumentar tamanho da legenda"
                      disabled={subScale >= 1.6}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.preventDefault();
                        startSubHold(() => setSubScale((p) => {
                          const next = Math.round(Math.max(0.65, Math.min(1.6, p + 0.05)) * 100) / 100;
                          try { localStorage.setItem('resenhacast:sub-scale', String(next)); } catch {}
                          return next;
                        }));
                      }}
                      onPointerUp={stopSubHold}
                      onPointerLeave={stopSubHold}
                      onPointerCancel={stopSubHold}
                      onClick={(e) => {
                        if (e.detail === 0) updateSubScale(subScale + 0.05);
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="cin-sub-field">
                  <div className="cin-sub-field-head">
                    <span>Posição vertical</span>
                  </div>
                  <div className="cin-sub-stepper" role="group" aria-label="Posição vertical da legenda">
                    <button
                      type="button"
                      className="cin-step-btn"
                      aria-label="Descer legenda"
                      disabled={subBottomPct <= 3}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.preventDefault();
                        startSubHold(() => setSubBottomPct((p) => {
                          const next = Math.round(Math.max(3, Math.min(45, p - 1)));
                          try { localStorage.setItem('resenhacast:sub-bottom', String(next)); } catch {}
                          return next;
                        }));
                      }}
                      onPointerUp={stopSubHold}
                      onPointerLeave={stopSubHold}
                      onPointerCancel={stopSubHold}
                      onClick={(e) => {
                        if (e.detail === 0) updateSubBottom(subBottomPct - 1);
                      }}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="cin-step-val"
                      title="Clique para voltar à altura padrão (5%)"
                      onClick={() => updateSubBottom(5)}
                    >
                      {subBottomPct}%
                    </button>
                    <button
                      type="button"
                      className="cin-step-btn"
                      aria-label="Subir legenda"
                      disabled={subBottomPct >= 45}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.preventDefault();
                        startSubHold(() => setSubBottomPct((p) => {
                          const next = Math.round(Math.max(3, Math.min(45, p + 1)));
                          try { localStorage.setItem('resenhacast:sub-bottom', String(next)); } catch {}
                          return next;
                        }));
                      }}
                      onPointerUp={stopSubHold}
                      onPointerLeave={stopSubHold}
                      onPointerCancel={stopSubHold}
                      onClick={(e) => {
                        if (e.detail === 0) updateSubBottom(subBottomPct + 1);
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="cin-sub-styles" role="group" aria-label="Estilo da legenda">
                  <button
                    type="button"
                    className={subStyle === 'box' ? 'is-selected' : ''}
                    onClick={() => updateSubStyle('box')}
                  >
                    Fundo
                  </button>
                  <button
                    type="button"
                    className={subStyle === 'white-outline' ? 'is-selected' : ''}
                    onClick={() => updateSubStyle('white-outline')}
                  >
                    Branca
                  </button>
                  <button
                    type="button"
                    className={subStyle === 'yellow-outline' ? 'is-selected' : ''}
                    onClick={() => updateSubStyle('yellow-outline')}
                  >
                    Amarela
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div
      className={
        'cin-player' +
        (hidden ? ' cin-hidden' : visible || scrub !== undefined || subMenuOpen || ytQualMenuOpen || barVolDrag ? ' awake' : '') +
        (drawer ? ` expanded cin-drawer-${drawerTab}` : '') +
        (expanded ? ' cin-maximized' : '')
      }
      ref={frame}
      onPointerMove={hidden ? undefined : wake}
      onPointerEnter={hidden ? undefined : wake}
      onFocus={() => {
        setHidden(false);
        wake();
      }}
      onKeyDown={(e) => {
        setHidden(false);
        wake();
        if (e.key === 'Escape' && drawer) {
          e.stopPropagation();
          setDrawer(false);
        } else if (e.key === 'Escape' && expanded) {
          e.stopPropagation();
          setExpanded(false);
        }
      }}
    >
      <div className="cin-screen" ref={screenRef}>
        {isYouTube ? (
          <div className="cin-yt-stage">
            <div ref={ytMountRef} className="cin-yt-frame" />
            <div
              className={`cin-yt-shield ${ytAdPlaying ? 'is-ad-playing' : ''}`}
              onClick={() => {
                setSubMenuOpen(false);
                setYtQualMenuOpen(false);
                toggleInterface();
              }}
            />
            {ytAdPlaying && (
              <div className="cin-yt-ad-banner" role="status">
                Anúncio local no YouTube · a sala continua em {clock(displayPosition)} e você voltará ao tempo da sala ao terminar.
              </div>
            )}
          </div>
        ) : (
          <video
            onClick={() => {
              setSubMenuOpen(false);
              setYtQualMenuOpen(false);
              toggleInterface();
            }}
            ref={media}
            src={isHlsMagnet ? undefined : activeSrc}
            playsInline
            preload="auto"
            muted={muted}
            onWaiting={() => setBusy(true)}
            onCanPlay={() => setBusy(false)}
            onPlaying={() => setBusy(false)}
            onEnded={() => {
              if (knownDuration > 0 && position < knownDuration - 3) return;
              if (advanceSentRef.current !== s.id) {
                advanceSentRef.current = s.id;
                control('advance');
              }
            }}
            onError={() => { if (!isHlsMagnet && !s.buffering) setError(true); }}
          />
        )}
        {activeCueText && (
          <div
            className={`cin-subtitles cin-sub-style-${subStyle} ${subDragging ? 'is-dragging' : ''}`}
            style={{
              ['--sub-scale' as string]: String(subScale),
              ['--sub-bottom' as string]: String(subBottomPct),
            }}
            title="Arraste para cima ou para baixo para ajustar a altura"
            aria-live="off"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => {
              e.stopPropagation();
              wake();
              e.currentTarget.setPointerCapture(e.pointerId);
              subDragRef.current = { startY: e.clientY, startBottom: subBottomPct };
              setSubDragging(true);
            }}
            onPointerMove={(e) => {
              if (!subDragRef.current) return;
              wake();
              const h = screenRef.current?.clientHeight || 420;
              const deltaPct = ((subDragRef.current.startY - e.clientY) / Math.max(180, h)) * 100;
              updateSubBottom(subDragRef.current.startBottom + deltaPct);
            }}
            onPointerUp={(e) => {
              if (!subDragRef.current) return;
              subDragRef.current = null;
              setSubDragging(false);
              try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
            }}
            onPointerCancel={() => {
              subDragRef.current = null;
              setSubDragging(false);
            }}
          >
            {activeCueText.split('\n').map((line, i) => (
              <div key={i} className="cin-sub-line">{line}</div>
            ))}
          </div>
        )}
        {s.buffering ? (
          <div className="cin-buffer-gate" role="status">
            <span className="cin-spinner" aria-hidden="true" />
            <strong>Preparando buffer sincronizado para a sala…</strong>
            {magnetStatus && (
              <small>
                {magnetStatus.message} · Peers: {magnetStatus.peers} · {Math.round(magnetStatus.downloadSpeed / 1024)} KiB/s · Cópia: {Math.round(magnetStatus.progress * 100)}%
              </small>
            )}
          </div>
        ) : busy && !error && !blocked ? (
          <span className="cin-spinner" role="status" aria-label="Carregando vídeo" />
        ) : null}
        {!s.buffering && !busy && !error && !blocked && !ytAdPlaying && (
          <button
            type="button"
            className="cin-center-play"
            aria-label={playing ? 'Pausar vídeo' : 'Reproduzir vídeo'}
            title={canControl ? `${playbackLabel} para todos` : controlDeniedTitle}
            onClick={(e) => {
              e.stopPropagation();
              wake();
              if (canControl) control(playing ? 'pause' : 'play');
            }}
          >
            <svg width="26" height="26" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d={playing ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 2v16l13-8z'} />
            </svg>
          </button>
        )}
        {error ? (
          isYouTube && s.youtubeId ? (
            <div className="cin-yt-err-box" role="alert">
              <strong>
                {ytErrorCode === 101 || ytErrorCode === 150
                  ? 'Este vídeo tem incorporação bloqueada pelo autor.'
                  : 'Não foi possível reproduzir este vídeo no player.'}
              </strong>
              <div className="cin-row">
                <button className="rc-secondary" onClick={toggle}>Trocar vídeo</button>
                <a
                  className="rc-primary"
                  href={`https://www.youtube.com/watch?v=${s.youtubeId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Abrir no YouTube ↗
                </a>
              </div>
            </div>
          ) : (
            <button className="rc-secondary" onClick={toggle}>
              Falha ao reproduzir · Abrir opções
            </button>
          )
        ) : (
          blocked &&
          s.playing &&
          !s.buffering && (
            <button
              className="rc-primary"
              onClick={() => {
                if (isYouTube) {
                  try {
                    if (!muted) ytPlayerRef.current?.unMute();
                    ytPlayerRef.current?.playVideo();
                    setBlocked(false);
                  } catch { setError(true); }
                  return;
                }
                void media.current
                  ?.play()
                  .then(() => setBlocked(false))
                  .catch(() => setError(true));
              }}
            >
              Entrar na sessão
            </button>
          )
        )}
      </div>
      <div className="cin-host">
        <img src="/cinex.webp" alt="" width="30" />
        <strong>Cinex</strong>
        <b className="rc-live">{s.buffering ? 'BUFFER' : playing ? 'AO VIVO' : knownDuration > 0 && position >= knownDuration ? 'FIM' : 'PAUSADO'}</b>
        <span>{v.metadata?.name || v.title}</span>
      </div>
      {!drawer && (
        <button className="cin-edge" aria-label="Controles do Cinex" aria-expanded={drawer} onClick={toggle}>
          <IcChevronDown size={21} />
        </button>
      )}
      <div className="cin-time" role="group" aria-label="Reprodução do Cineminha">
        {playbackButton}
        {barVolumeControl}
        <time>{clock(displayPosition)}</time>
        <div className="cin-track">
          {preview !== undefined && visible && knownDuration > 0 && (
            <output style={{ left: 'clamp(34px,' + (100 * preview) / knownDuration + '%,calc(100% - 34px))' }}>
              {clock(preview)}
            </output>
          )}
          {(() => {
            const bufStartSec = isHlsMagnet ? hlsBaseOffset : 0;
            const bufEndSec = isHlsMagnet
              ? ((s.hlsFinished || magnetStatus?.hlsFinished) && hlsBaseOffset === 0 && knownDuration > 0
                  ? knownDuration
                  : Math.max(s.bufferedUntil || 0, hlsBaseOffset + (s.hlsReadySeconds ?? magnetStatus?.readySeconds ?? 0), mediaBufferedEnd))
              : Math.max(s.bufferedUntil || 0, mediaBufferedEnd);
            return (
              <input
                style={fill(
                  knownDuration > 0 ? displayPosition / knownDuration : 0,
                  knownDuration > 0 ? bufStartSec / knownDuration : 0,
                  knownDuration > 0 ? bufEndSec / knownDuration : 0,
                )}
                aria-valuetext={clock(displayPosition)}
                onPointerMove={(e) => {
                  if (knownDuration <= 0) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHoverTime(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * knownDuration);
                }}
                onPointerLeave={() => setHoverTime(undefined)}
                onPointerDown={(e) => {
                  if (!canControl) return;
                  if (drawer) clearTimeout(hideDrawer.current);
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onLostPointerCapture={() => {
                  if (drawer) delayClose();
                }}
                aria-label="Posição da sala"
                title={canControl ? 'Posição da sala' : controlDeniedTitle}
                type="range"
                min="0"
                max={knownDuration || 1}
                step="0.1"
                disabled={knownDuration <= 0 || !canControl}
                value={scrub ?? position}
                onChange={(e) => {
                  if (canControl) setScrub(Number(e.currentTarget.value));
                }}
                onPointerUp={(e) => {
                  if (!canControl) {
                    setScrub(undefined);
                    return;
                  }
                  const targetSec = Number(e.currentTarget.value);
                  if (knownDuration > 0) {
                    pendingSeekRef.current = { target: targetSec, at: Date.now() };
                    setPosition(targetSec);
                    control('seek', targetSec);
                  }
                  setScrub(undefined);
                }}
                onPointerCancel={() => setScrub(undefined)}
                onBlur={() => setScrub(undefined)}
                onKeyUp={() => {
                  if (!canControl) {
                    setScrub(undefined);
                    return;
                  }
                  if (scrub !== undefined && knownDuration > 0) {
                    pendingSeekRef.current = { target: scrub, at: Date.now() };
                    setPosition(scrub);
                    control('seek', scrub);
                  }
                  setScrub(undefined);
                }}
              />
            );
          })()}
        </div>
        <time>{knownDuration > 0 ? clock(knownDuration) : '--:--'}</time>
        {ytQualityControl}
        {subtitleControl}
        {fullscreenButton}
      </div>
      {drawer && (
        <aside
          className={`cin-controls cin-tab-${drawerTab}`}
          aria-label="Menu do Cinex"
          onPointerEnter={() => {
            drawerHovered.current = true;
            clearTimeout(hideDrawer.current);
          }}
          onPointerLeave={() => {
            drawerHovered.current = false;
            delayClose();
          }}
          onPointerMove={delayClose}
          onFocus={() => {
            clearTimeout(hideDrawer.current);
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) delayClose();
          }}
          onKeyDown={(e) => {
            clearTimeout(hideDrawer.current);
            if (e.target instanceof HTMLInputElement) e.stopPropagation();
          }}
          onWheel={delayClose}
          onPointerDown={(e) => {
            if (e.target instanceof HTMLInputElement && e.target.type === 'range') {
              held.current = true;
              e.target.setPointerCapture(e.pointerId);
            }
          }}
          onLostPointerCapture={() => {
            held.current = false;
            delayClose();
          }}
          onPointerUp={() => {
            held.current = false;
            delayClose();
          }}
          onPointerCancel={() => {
            held.current = false;
            delayClose();
          }}
        >
          <div className="cin-drawer-head">
            <button
              type="button"
              className="cin-drawer-brand"
              title="Abrir biblioteca do Cineminha (enviar vídeos e organizar pastas)"
              onClick={() => {
                setDrawer(false);
                onOpenLibrary?.();
              }}
            >
              <img src="/cinex.webp" width="18" height="18" alt="" />
              <strong>Cinex</strong>
              <span>Biblioteca ↗</span>
            </button>
            <button className="rc-icon" aria-label="Fechar painel" onClick={toggle}>
              <IcClose size={16} />
            </button>
          </div>
          <nav className="cin-drawer-tabs" role="tablist" aria-label="Seções do Cineminha">
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === 'controls'}
              className={drawerTab === 'controls' ? 'is-active' : ''}
              onClick={() => { setConfirmEnd(false); setDrawerTab('controls'); }}
            >
              Controles
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === 'content'}
              className={drawerTab === 'content' ? 'is-active' : ''}
              onClick={() => { setConfirmEnd(false); clearTimeout(hideDrawer.current); setDrawerTab('content'); }}
            >
              Conteúdo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === 'queue'}
              className={drawerTab === 'queue' ? 'is-active' : ''}
              onClick={() => { setConfirmEnd(false); clearTimeout(hideDrawer.current); setDrawerTab('queue'); }}
            >
              Fila {queue.length > 0 && <b className="cin-tab-badge">{queue.length}</b>}
            </button>
          </nav>

          {drawerTab === 'controls' && !confirmEnd && (
            <div className="cin-tab-pane">
              <div className="cin-row cin-transport">
                <button
                  disabled={!canControl}
                  title={canControl ? 'Voltar 10 segundos' : controlDeniedTitle}
                  aria-label="Voltar 10 segundos"
                  onClick={() => {
                    if (canControl) control('seek', Math.max(0, position - 10));
                  }}
                >
                  <JumpIcon />
                </button>
                {playbackButton}
                <button
                  disabled={!canControl}
                  title={canControl ? 'Avançar 10 segundos' : controlDeniedTitle}
                  aria-label="Avançar 10 segundos"
                  onClick={() => {
                    if (canControl) control('seek', Math.min(knownDuration || s.duration, position + 10));
                  }}
                >
                  <JumpIcon forward />
                </button>
              </div>
              <small className="cin-starter-line">
                {s.starterName ? `Colocado por ${s.starterName}` : 'Sessão da sala'}
                {!canControl && ' · Somente criador ou admin controla'}
              </small>
              <small className="cin-personal">Só para mim</small>
              <div className="cin-volume">
                <button
                  className="cin-mute"
                  aria-label={muted || !volume ? 'Ativar som do filme' : 'Silenciar filme'}
                  onClick={() => {
                    if (!volume) {
                      setVolume(1);
                      setMuted(false);
                    } else setMuted(!muted);
                  }}
                >
                  {muted || !volume ? <IcVolumeOff size={18} /> : <IcVolume size={18} />}
                </button>
                <input
                  type="range"
                  min="0"
                  max={boostFailed ? 1 : 2}
                  step=".01"
                  aria-label="Meu volume"
                  value={muted ? 0 : volume}
                  aria-valuetext={Math.round((muted ? 0 : volume) * 100) + '%'}
                  style={fill(muted ? 0 : volume / (boostFailed ? 1 : 2))}
                  onChange={(e) => {
                    setMuted(false);
                    setVolume(Number(e.target.value));
                  }}
                />
                <span>{muted ? 0 : Math.round(volume * 100)}%</span>
              </div>
              {boostFailed && <small role="status">Amplificação indisponível neste dispositivo.</small>}
              {isYouTube && (
                <label className="cin-quality">
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    strokeWidth="1.7"
                    stroke="currentColor"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect x="2" y="5" width="20" height="14" rx="2" />
                    <path d="M6 9v6m4-6v6m-4-3h4m4-3v6h1.4a3 3 0 0 0 0-6Z" />
                  </svg>
                  <select
                    aria-label="Qualidade do YouTube"
                    value={ytQuality}
                    onPointerDown={() => {
                      selecting.current = true;
                    }}
                    onBlur={() => {
                      held.current = false;
                      selecting.current = false;
                      delayClose();
                    }}
                    onClick={() => {
                      held.current = false;
                      selecting.current = false;
                      delayClose();
                    }}
                    onChange={(e) => {
                      held.current = false;
                      selecting.current = false;
                      delayClose();
                      changeYtQuality(e.target.value);
                    }}
                  >
                    {ytQualities.map((q) => (
                      <option key={q} value={q}>
                        {YT_QUALITY_LABELS[q] || q}
                        {q === 'auto' && ytActiveQuality in YT_QUALITY_SHORT && ytActiveQuality !== 'auto'
                          ? ` · ${YT_QUALITY_SHORT[ytActiveQuality]}`
                          : ''}
                      </option>
                    ))}
                  </select>
                  <IcChevronDown size={15} />
                </label>
              )}
              {!isMagnet && !isYouTube && (
                <label className="cin-quality">
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    strokeWidth="1.7"
                    stroke="currentColor"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect x="2" y="5" width="20" height="14" rx="2" />
                    <path d="M6 9v6m4-6v6m-4-3h4m4-3v6h1.4a3 3 0 0 0 0-6Z" />
                  </svg>
                  <select
                    aria-label="Minha qualidade"
                    value={automatic ? 'auto' : quality}
                    onPointerDown={() => {
                      selecting.current = true;
                    }}
                    onBlur={() => {
                      held.current = false;
                      selecting.current = false;
                      delayClose();
                    }}
                    onClick={() => {
                      held.current = false;
                      selecting.current = false;
                      delayClose();
                    }}
                    onChange={(e) => {
                      held.current = false;
                      selecting.current = false;
                      delayClose();
                      change(e.target.value);
                    }}
                  >
                    <option value="auto">Auto · {quality === 'original' ? v.height : quality}p</option>
                    {v.original && <option value="original">Original · {v.height}p</option>}
                    {v.qualities.map((q) => (
                      <option key={q.height} value={q.height}>
                        {q.height}p
                        {q.status === 'ready'
                          ? ''
                          : q.status === 'failed'
                            ? ' · tentar novamente'
                            : q.status === 'available'
                              ? ' · preparar'
                              : ' · na fila'}
                      </option>
                    ))}
                  </select>
                  <IcChevronDown size={15} />
                </label>
              )}
              <div className="cin-shortcuts">
                {fullscreenButton}
                {isAdmin && queue.length > 0 && (
                  <button
                    type="button"
                    title="Pular para o próximo da fila"
                    aria-label="Pular para o próximo da fila"
                    onClick={() => void onNextQueue()}
                  >
                    <IcChevronDown size={16} /> <span>Próximo da fila ({queue.length})</span>
                  </button>
                )}
                <button onClick={onLeave} title="Voltar à chamada" aria-label="Voltar à chamada">
                  <IcGrid size={16} /> <span>Voltar à chamada</span>
                </button>
                {canControl && (
                  <button
                    className="cin-end"
                    title="Encerrar sessão para todos"
                    aria-label="Encerrar sessão para todos"
                    onClick={() => {
                      setConfirmEnd(true);
                      delayClose();
                    }}
                  >
                    <IcStop size={16} /> <span>Encerrar para todos</span>
                  </button>
                )}
              </div>
              {pending && (
                <small>
                  {wanted?.status === 'failed'
                    ? 'Falha na conversão. Confira o espaço livre.'
                    : 'Preparando ' + pending + 'p para você. A troca será automática.'}
                </small>
              )}
            </div>
          )}

          {drawerTab === 'controls' && confirmEnd && (
            <div className="cin-confirm" role="alertdialog" aria-label="Encerrar para todos?">
              <strong>Encerrar para todos?</strong>
              <p>O Cinex vai parar o filme na sala.</p>
              <div className="cin-row">
                <button autoFocus onClick={() => setConfirmEnd(false)}>
                  Cancelar
                </button>
                <button className="cin-end" onClick={() => control('stop')}>
                  Encerrar
                </button>
              </div>
            </div>
          )}

          {drawerTab === 'content' && (
            <div className="cin-tab-pane cin-mini-lib">
              <div className="cin-content-sources" role="tablist" aria-label="Origem de mídia">
                <button
                  type="button"
                  role="tab"
                  aria-selected={contentSource === 'library'}
                  className={contentSource === 'library' ? 'is-selected' : ''}
                  onClick={() => setContentSource('library')}
                >
                  <IcFilm size={12} /> Biblioteca
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={contentSource === 'magnet'}
                  className={contentSource === 'magnet' ? 'is-selected' : ''}
                  onClick={() => setContentSource('magnet')}
                >
                  <IcLink size={12} /> Magnet
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={contentSource === 'youtube'}
                  className={contentSource === 'youtube' ? 'is-selected' : ''}
                  onClick={() => setContentSource('youtube')}
                >
                  ▶ YouTube
                </button>
              </div>

              {contentSource === 'library' && (
                <>
                  <div className="cin-mini-top-row">
                    <label className="cin-mini-search cin-grow">
                      <IcSearch size={14} />
                      <input
                        type="search"
                        placeholder="Buscar na biblioteca…"
                        aria-label="Buscar na mini biblioteca"
                        value={libSearch}
                        onChange={(e) => setLibSearch(e.target.value)}
                      />
                    </label>
                    {onUploadVideo && (
                      <>
                        <input
                          ref={uploadInputRef}
                          hidden
                          type="file"
                          accept="video/mp4,video/webm,video/quicktime,.mkv,.m4v"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void onUploadVideo(file);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          className="cin-mini-upload-btn"
                          disabled={!!uploadProgress}
                          title="Enviar novo vídeo para a biblioteca"
                          onClick={() => uploadInputRef.current?.click()}
                        >
                          <IcPlus size={13} /> <span>{uploadProgress ? 'Enviando…' : 'Enviar'}</span>
                        </button>
                      </>
                    )}
                  </div>
                  {uploadProgress && (
                    <div className="cin-mini-upload-prog" role="status">
                      <span>{uploadProgress.name} · {Math.floor((100 * uploadProgress.sent) / Math.max(1, uploadProgress.size))}%</span>
                      <progress value={uploadProgress.sent} max={uploadProgress.size} />
                    </div>
                  )}
                  <div className="cin-mini-chips" role="tablist" aria-label="Pastas e filtros">
                    <button
                      type="button"
                      className={libFilter === 'all' ? 'is-selected' : ''}
                      onClick={() => setLibFilter('all')}
                    >
                      Tudo
                    </button>
                    <button
                      type="button"
                      className={libFilter === 'recent' ? 'is-selected' : ''}
                      onClick={() => setLibFilter('recent')}
                    >
                      Últimos assistidos
                    </button>
                    {folders.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={libFilter === f.id ? 'is-selected' : ''}
                        onClick={() => setLibFilter(f.id)}
                      >
                        <IcFolder size={12} /> {f.name}
                      </button>
                    ))}
                  </div>
                  <div className="cin-mini-list">
                    {miniVideos.length === 0 ? (
                      <div className="cin-mini-empty">
                        <IcFilm size={22} />
                        <span>Nenhum vídeo encontrado nesta pasta.</span>
                      </div>
                    ) : (
                      miniVideos.map((item) => {
                        const thumbSrc = item.metadata?.poster || (item.thumb ? `${videoUrl(item.id)}/cover` : null);
                        const folderName = item.folder ? folderMap.get(item.folder) : undefined;
                        const isPlayingNow = item.id === s.id;
                        return (
                          <div key={item.id} className={`cin-mini-item ${isPlayingNow ? 'is-live' : ''}`}>
                            <div className="cin-mini-thumb">
                              {thumbSrc ? <img src={thumbSrc} alt="" loading="lazy" /> : <IcFilm size={15} />}
                            </div>
                            <div className="cin-mini-meta">
                              <strong title={displayTitle(item)}>{displayTitle(item)}</strong>
                              <span>
                                {[
                                  item.duration > 0 ? clock(item.duration) : null,
                                  item.height > 0 ? `${item.height}p` : null,
                                  folderName,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            </div>
                            <div className="cin-mini-actions">
                              {isPlayingNow ? (
                                <span className="cin-mini-live-tag">NO AR</span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="cin-mini-btn"
                                    title="Adicionar à fila"
                                    aria-label={`Adicionar ${displayTitle(item)} à fila`}
                                    onClick={() => void onQueueVideo(item)}
                                  >
                                    <IcPlus size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="cin-mini-btn is-play"
                                    title={canControl ? 'Tocar ou adicionar à fila' : 'Adicionar à fila'}
                                    aria-label={`Selecionar ${displayTitle(item)}`}
                                    onClick={() => onSwitchVideo(item)}
                                  >
                                    ▶
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}

              {contentSource === 'magnet' && (() => {
                type MiniTreeDir = { name: string; path: string; dirs: Map<string, MiniTreeDir>; files: MagnetFileItem[] };
                const rootDir: MiniTreeDir = { name: '', path: '', dirs: new Map(), files: [] };
                for (const f of magnetStatus?.files || []) {
                  const parts = (f.relativePath || f.name).replace(/\\/g, '/').split('/').filter(Boolean);
                  let cur = rootDir;
                  for (let i = 0; i < parts.length - 1; i++) {
                    const seg = parts[i];
                    const nextPath = cur.path ? `${cur.path}/${seg}` : seg;
                    let child = cur.dirs.get(seg);
                    if (!child) {
                      child = { name: seg, path: nextPath, dirs: new Map(), files: [] };
                      cur.dirs.set(seg, child);
                    }
                    cur = child;
                  }
                  cur.files.push(f);
                }
                const renderMiniDir = (node: MiniTreeDir, depth = 0): ReactNode => {
                  const dirs = Array.from(node.dirs.values()).sort((a, b) => a.name.localeCompare(b.name));
                  const files = [...node.files].sort((a, b) => a.name.localeCompare(b.name));
                  return (
                    <>
                      {dirs.map((d) => {
                        const closed = !!miniCollapsedDirs[d.path];
                        return (
                          <div key={d.path} className="cin-mini-dir">
                            <button
                              type="button"
                              className="cin-mini-dir-btn"
                              style={{ paddingLeft: 6 + depth * 12 }}
                              onClick={() => setMiniCollapsedDirs((prev) => ({ ...prev, [d.path]: !closed }))}
                            >
                              <IcFolder size={12} />
                              <span>{d.name}</span>
                              <small>{closed ? '▸' : '▾'}</small>
                            </button>
                            {!closed && renderMiniDir(d, depth + 1)}
                          </div>
                        );
                      })}
                      {files.map((f) => {
                        const supported = f.compatible || f.remuxable;
                        const cleanTitle = f.name.replace(/\.[^.]+$/, '');
                        const isSelectedFile = magnetStatus?.selectedFileIndex === f.index;
                        const isLiveFile = isSelectedFile && s.id === `magnet:${magnetStatus?.infoHash}:${f.index}`;
                        const fmtSize = f.size >= 1024 ** 3 ? `${(f.size / 1024 ** 3).toFixed(1)} GiB` : `${Math.ceil(f.size / 1024 ** 2)} MiB`;
                        return (
                          <div
                            key={f.index}
                            className={`cin-mini-item ${isLiveFile ? 'is-live' : isSelectedFile ? 'is-selected' : ''}`}
                            style={{ marginLeft: depth * 10 }}
                          >
                            <div className="cin-mini-meta">
                              <strong title={f.relativePath || f.name}>{f.name}</strong>
                              <span>{fmtSize} · {f.ext.replace('.', '').toUpperCase()}</span>
                            </div>
                            <div className="cin-mini-actions">
                              {isLiveFile ? (
                                <span className="cin-mini-live-tag">NO AR</span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="cin-mini-btn"
                                    disabled={!supported}
                                    title={supported ? 'Adicionar arquivo à fila' : 'Formato incompatível'}
                                    aria-label={`Adicionar ${f.name} à fila`}
                                    onClick={() => void onQueueMagnet({ title: cleanTitle, fileIndex: f.index })}
                                  >
                                    <IcPlus size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="cin-mini-btn is-play"
                                    disabled={!supported}
                                    title={supported ? (canControl ? 'Tocar ou enfileirar' : 'Adicionar à fila') : 'Formato incompatível'}
                                    aria-label={`Selecionar ${f.name}`}
                                    onClick={() => {
                                      if (onWatchMagnetFile) void onWatchMagnetFile(f.index, cleanTitle);
                                      else void onSelectMagnetFile?.(f.index);
                                    }}
                                  >
                                    ▶
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </>
                  );
                };
                return (
                  <div className="cin-mini-magnet-pane">
                    <form
                      className="cin-mini-magnet"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const uri = magnetDraft.trim();
                        if (!uri || magnetBusy) return;
                        void onLoadMagnet?.(uri);
                      }}
                    >
                      <IcLink size={13} />
                      <input
                        type="text"
                        placeholder="Colar magnet:? para explorar pastas…"
                        aria-label="Magnet link para explorar"
                        value={magnetDraft}
                        onChange={(e) => setMagnetDraft(e.target.value)}
                      />
                      <button type="submit" disabled={!magnetDraft.trim() || magnetBusy}>
                        {magnetBusy ? '…' : 'Carregar'}
                      </button>
                    </form>
                    {cachedTorrents.length > 0 && (
                      <div className="cin-mini-chips" role="group" aria-label="Torrents em cache">
                        {cachedTorrents.map((t) => (
                          <button
                            key={t.infoHash}
                            type="button"
                            className={magnetStatus?.infoHash === t.infoHash ? 'is-selected' : ''}
                            title={t.name}
                            onClick={() => {
                              setMagnetDraft(t.uri);
                              void onLoadMagnet?.(t.uri, t.selectedFileIndex);
                            }}
                          >
                            {t.name.slice(0, 18)}{t.name.length > 18 ? '…' : ''}
                          </button>
                        ))}
                      </div>
                    )}
                    {magnetStatus ? (
                      <>
                        <div className="cin-mini-magnet-status">
                          <strong title={magnetStatus.name}>{magnetStatus.name}</strong>
                          <span>
                            {magnetStatus.peers} peers · {Math.round(magnetStatus.progress * 100)}%
                            {magnetStatus.downloadSpeed > 0 ? ` · ${(magnetStatus.downloadSpeed / 1024).toFixed(0)} KiB/s` : ''}
                          </span>
                        </div>
                        <div className="cin-mini-list">
                          {magnetStatus.files.length > 0 ? (
                            renderMiniDir(rootDir)
                          ) : (
                            <div className="cin-mini-empty">
                              <span className="cin-spinner" aria-hidden="true" />
                              <span>{magnetStatus.message || 'Obtendo lista de pastas e arquivos…'}</span>
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="cin-mini-empty">
                        <IcLink size={20} />
                        <span>Cole um Magnet Link acima para listar todas as pastas e episódios e enviar direto para a fila.</span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {contentSource === 'youtube' && (
                <div className="cin-mini-yt-pane">
                  <form
                    className="cin-mini-yt-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const q = ytDraft.trim();
                      if (!q || ytSearching) return;
                      if (/^https?:\/\/\S+$/i.test(q) && !onSearchYouTube) {
                        setYtBusy(true);
                        void Promise.resolve(onQueueYouTube?.(q))
                          .then((ok) => { if (ok !== false) setYtDraft(''); })
                          .finally(() => setYtBusy(false));
                        return;
                      }
                      if (onSearchYouTube) {
                        setYtSearching(true);
                        void onSearchYouTube(q)
                          .then((items) => setYtResults(items))
                          .catch(() => setYtResults([]))
                          .finally(() => setYtSearching(false));
                      }
                    }}
                  >
                    <label className="cin-mini-search">
                      <IcSearch size={14} />
                      <input
                        type="text"
                        placeholder="Pesquisar no YouTube ou colar link…"
                        aria-label="Link do YouTube"
                        value={ytDraft}
                        onChange={(e) => setYtDraft(e.target.value)}
                      />
                    </label>
                    <div className="cin-mini-yt-actions">
                      <button
                        type="submit"
                        className="cin-mini-cta"
                        disabled={!ytDraft.trim() || ytSearching || ytBusy}
                      >
                        {ytSearching ? 'Buscando…' : 'Buscar'}
                      </button>
                      <button
                        type="button"
                        className="cin-mini-cta"
                        disabled={!ytDraft.trim() || ytBusy || !/^https?:\/\/\S+$/i.test(ytDraft.trim())}
                        onClick={() => {
                          const url = ytDraft.trim();
                          if (!url) return;
                          setYtBusy(true);
                          void Promise.resolve(onQueueYouTube?.(url))
                            .then((ok) => { if (ok !== false) setYtDraft(''); })
                            .finally(() => setYtBusy(false));
                        }}
                      >
                        + Adicionar à fila
                      </button>
                      <button
                        type="button"
                        className="cin-mini-cta is-primary"
                        disabled={!ytDraft.trim() || ytBusy || !/^https?:\/\/\S+$/i.test(ytDraft.trim())}
                        onClick={() => {
                          const url = ytDraft.trim();
                          if (!url) return;
                          onWatchYouTube?.(url);
                          setYtDraft('');
                        }}
                      >
                        ▶ Tocar agora
                      </button>
                    </div>
                  </form>
                  {ytResults.length > 0 ? (
                    <div className="cin-mini-list cin-mini-yt-results">
                      {ytResults.map((item) => {
                        const url = `https://www.youtube.com/watch?v=${item.videoId}`;
                        return (
                          <div key={item.videoId} className="cin-mini-item cin-mini-yt-row">
                            <img src={item.thumbnail} alt="" className="cin-mini-yt-thumb" loading="lazy" />
                            <div className="cin-mini-meta">
                              <strong title={item.title}>{item.title}</strong>
                              <span>{[item.author, item.duration].filter(Boolean).join(' · ')}</span>
                            </div>
                            <div className="cin-mini-actions">
                              <button
                                type="button"
                                className="cin-mini-btn"
                                title="Adicionar à fila"
                                aria-label={`Adicionar ${item.title} à fila`}
                                onClick={() => void onQueueYouTube?.(url, item.title)}
                              >
                                <IcPlus size={13} />
                              </button>
                              <button
                                type="button"
                                className="cin-mini-btn is-play"
                                title={canControl ? 'Tocar ou enfileirar' : 'Adicionar à fila'}
                                aria-label={`Assistir ${item.title}`}
                                onClick={() => onWatchYouTube?.(url, item.title)}
                              >
                                ▶
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="cin-mini-yt-note">
                      <strong>YouTube Watch Together</strong>
                      <p>Pesquise qualquer vídeo ou cole um link para assistir em sincronia coletiva de play, pausa e barra de tempo com os controles do Cineminha.</p>
                      <small>No aplicativo Desktop Windows, o bloqueio de anúncios integrado funciona automaticamente no player do YouTube.</small>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {drawerTab === 'queue' && (
            <div className="cin-tab-pane cin-queue-pane">
              <div className="cin-queue-now">
                <div className="cin-queue-now-info">
                  <span className="rc-live">TOCANDO AGORA</span>
                  <strong title={v.metadata?.name || v.title}>{v.metadata?.name || v.title}</strong>
                  <small>Por {s.starterName || 'Sala'}</small>
                </div>
                {isAdmin && queue.length > 0 && (
                  <button
                    type="button"
                    className="cin-queue-skip"
                    title="Avançar para o próximo da fila"
                    onClick={() => void onNextQueue()}
                  >
                    Próximo ▶
                  </button>
                )}
              </div>
              <div className="cin-queue-head">
                <small>Na fila ({queue.length})</small>
                {isAdmin && (
                  <span className="cin-admin-pill" title="Administrador pode reordenar, passar na frente e remover itens">
                    <IcCrown size={11} /> Admin
                  </span>
                )}
              </div>
              {queue.length === 0 ? (
                <div className="cin-mini-empty">
                  <span>A fila está vazia.</span>
                  <button
                    type="button"
                    className="cin-mini-cta"
                    onClick={() => setDrawerTab('content')}
                  >
                    Explorar Conteúdo
                  </button>
                </div>
              ) : (
                <div className="cin-queue-list">
                  {queue.map((item, idx) => (
                    <div
                      key={item.qid}
                      className={`cin-queue-item ${dragOverIdx === idx ? 'is-drag-over' : ''}`}
                      draggable={isAdmin}
                      onDragStart={() => setDragQid(item.qid)}
                      onDragOver={(e) => {
                        if (!isAdmin || !dragQid) return;
                        e.preventDefault();
                        if (dragOverIdx !== idx) setDragOverIdx(idx);
                      }}
                      onDragLeave={() => {
                        if (dragOverIdx === idx) setDragOverIdx(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverIdx(null);
                        if (isAdmin && dragQid && dragQid !== item.qid) {
                          void onReorderQueue(dragQid, idx);
                        }
                        setDragQid(null);
                      }}
                      onDragEnd={() => {
                        setDragQid(null);
                        setDragOverIdx(null);
                      }}
                    >
                      <span className="cin-queue-idx">{idx + 1}</span>
                      <div className="cin-queue-meta">
                        <strong title={item.title}>{item.title}</strong>
                        <span>
                          {item.sourceType === 'magnet' ? 'Magnet · ' : item.sourceType === 'youtube' ? 'YouTube · ' : ''}
                          {item.duration > 0 ? `${clock(item.duration)} · ` : ''}
                          Por {item.addedByName}
                        </span>
                      </div>
                      {isAdmin && (
                        <div className="cin-queue-actions">
                          <button
                            type="button"
                            className="cin-queue-btn"
                            disabled={idx === 0}
                            title="Subir na fila"
                            aria-label={`Subir ${item.title}`}
                            onClick={() => void onReorderQueue(item.qid, idx - 1)}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="cin-queue-btn"
                            disabled={idx === queue.length - 1}
                            title="Descer na fila"
                            aria-label={`Descer ${item.title}`}
                            onClick={() => void onReorderQueue(item.qid, idx + 1)}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="cin-queue-btn is-play"
                            title="Passar na frente e tocar agora"
                            aria-label={`Tocar ${item.title} agora`}
                            onClick={() => void onPlayQueueItem(item.qid)}
                          >
                            ▶
                          </button>
                          <button
                            type="button"
                            className="cin-queue-btn is-del"
                            title="Remover da fila"
                            aria-label={`Remover ${item.title}`}
                            onClick={() => void onRemoveQueueItem(item.qid)}
                          >
                            <IcTrash size={12} />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {!isAdmin && queue.length > 0 && (
                <small className="cin-queue-note">
                  Qualquer participante pode adicionar à fila. Administradores controlam ordem, avanço e remoção.
                </small>
              )}
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
