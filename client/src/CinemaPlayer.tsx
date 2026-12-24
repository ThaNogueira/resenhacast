import { useEffect, useRef, useState } from 'react';
import { IcExpand, IcMinimize, IcVolume, IcVolumeOff, IcClose, IcStop, IcChevronDown, IcGrid } from './icons';
import type { CinemaState, Video } from './Cineminha';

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
const fill = (fraction: number) => {
  const pct = Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) * 100 : 0;
  return {
    backgroundImage:
      'linear-gradient(to right, var(--accent-neon) ' +
      pct +
      '%, #ffffff52 ' +
      pct +
      '%)',
  };
};
type Props = {
  session: NonNullable<CinemaState['session']>;
  video: Video;
  base: string;
  isMagnet?: boolean;
  offset: number;
  control: (command: string, position?: number) => void;
  onLeave: () => void;
  request: (height: number) => Promise<void>;
  volume?: number;
  muted?: boolean;
  onVolumeChange?: (v: number) => void;
  onMutedChange?: (m: boolean) => void;
};
export default function CinemaPlayer({
  session: s,
  video: v,
  base,
  isMagnet = false,
  offset,
  control,
  request,
  onLeave,
  volume: extVolume,
  muted: extMuted,
  onVolumeChange,
  onMutedChange,
}: Props) {
  const [drawer, setDrawer] = useState(false);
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
    hideDrawer.current = window.setTimeout(() => {
      if (!held.current && !selecting.current) setDrawer(false);
    }, 2000);
  }
  function toggle() {
    held.current = false;
    selecting.current = false;
    clearTimeout(hideDrawer.current);
    setConfirmEnd(false);
    if (!drawer) delayClose();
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
  const [boostFailed, setBoostFailed] = useState(false);
  const gain = useRef<GainNode>();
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
        level.gain.value = currentVolume.current * filmGain / 3;
        level.connect(limiter).connect(context.destination);
        context.createMediaElementSource(el).connect(level);
        gain.current = level;
        el.volume = 1;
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
    const level = gain.current;
    if (level) level.gain.setTargetAtTime(volume * filmGain / 3, level.context.currentTime, 0.01);
    else if (media.current) media.current.volume = Math.min(1, volume);
  }, [volume, quality]);
  useEffect(() => {
    setBusy(true);
    setBlocked(false);
    setError(false);
  }, [quality]);
  useEffect(() => {
    const el = media.current!;
    let lastSeek = -Infinity;
    let disposed = false,
      starting = false;
    function align() {
      const effectiveDuration = s.duration > 0 ? s.duration : (Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0);
      const rawTarget = Math.max(0, s.position + (s.playing ? (Date.now() + offset - s.at) / 1000 : 0));
      const target = effectiveDuration > 0 ? Math.min(effectiveDuration, rawTarget) : rawTarget;
      setPosition(target);
      if (!s.playing && !el.paused) el.pause();
      if (!el.readyState || el.seeking || el.error) return;
      if (isMagnet && s.duration <= 0 && Number.isFinite(el.duration) && el.duration > 0) {
        control('duration', el.duration);
      }
      const delta = target - el.currentTime;
      const ended = effectiveDuration > 0 && target >= effectiveDuration;
      if (Math.abs(delta) > (s.playing ? 0.65 : 0.08) &&
          (!s.playing || performance.now() - lastSeek > 3000) &&
          (!s.playing || el.paused || el.readyState >= 3)) {
        try {
          el.currentTime = target;
          lastSeek = performance.now();
        } catch { /* live remux stream may not support seeking */ }
      }
      const speed =
        s.playing && Math.abs(delta) > 0.12 && Math.abs(delta) < 0.65 ? 1 + Math.sign(delta) * 0.045 : 1;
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
    document.addEventListener('visibilitychange', align);
    const timer = setInterval(align, 600);
    align();
    return () => {
      disposed = true;
      clearInterval(timer);
      el.removeEventListener('loadedmetadata', align);
      el.removeEventListener('canplay', align);
      document.removeEventListener('visibilitychange', align);
    };
  }, [s, offset, quality, blocked]);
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
  const knownDuration = s.duration > 0 ? s.duration : (Number.isFinite(media.current?.duration) && media.current!.duration > 0 ? media.current!.duration : 0);
  const displayPosition = scrub ?? position;
  const preview = scrub ?? hoverTime;
  const playing = s.playing && (knownDuration <= 0 || position < knownDuration);
  const playbackLabel = playing ? 'Pausar' : 'Reproduzir';
  const playbackButton = (
    <button
      className="cin-play"
      title={playbackLabel + ' para todos'}
      aria-label={playbackLabel}
      onClick={() => control(playing ? 'pause' : 'play')}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path d={playing ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 2v16l13-8z'} />
      </svg>
    </button>
  );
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
  return (
    <div
      className={
        'cin-player' +
        (hidden ? ' cin-hidden' : visible || scrub !== undefined ? ' awake' : '') +
        (drawer ? ' expanded' : '') +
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
      <div className="cin-screen">
        <video
          onClick={toggleInterface}
          ref={media}
          src={isMagnet ? base : base + '/' + quality}
          playsInline
          preload="auto"
          muted={muted}
          onWaiting={() => setBusy(true)}
          onCanPlay={() => setBusy(false)}
          onPlaying={() => setBusy(false)}
          onError={() => setError(true)}
        />
        {busy && !error && !blocked && (
          <span className="cin-spinner" role="status" aria-label="Carregando vídeo" />
        )}
        {error ? (
          <button className="rc-secondary" onClick={toggle}>
            Falha ao reproduzir · Trocar qualidade
          </button>
        ) : (
          blocked &&
          s.playing && (
            <button
              className="rc-primary"
              onClick={() => {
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
        <b className="rc-live">{playing ? 'AO VIVO' : position >= s.duration ? 'FIM' : 'PAUSADO'}</b>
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
          <input
            style={fill(knownDuration > 0 ? displayPosition / knownDuration : 0)}
            aria-valuetext={clock(displayPosition)}
            onPointerMove={(e) => {
              if (knownDuration <= 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              setHoverTime(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * knownDuration);
            }}
            onPointerLeave={() => setHoverTime(undefined)}
            onPointerDown={(e) => {
              if (drawer) clearTimeout(hideDrawer.current);
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onLostPointerCapture={() => {
              if (drawer) delayClose();
            }}
            aria-label="Posição da sala"
            type="range"
            min="0"
            max={knownDuration || 1}
            step="0.1"
            disabled={knownDuration <= 0}
            value={scrub ?? position}
            onChange={(e) => setScrub(Number(e.currentTarget.value))}
            onPointerUp={(e) => {
              if (knownDuration > 0) control('seek', Number(e.currentTarget.value));
              setScrub(undefined);
            }}
            onPointerCancel={() => setScrub(undefined)}
            onBlur={() => setScrub(undefined)}
            onKeyUp={() => {
              if (scrub !== undefined && knownDuration > 0) control('seek', scrub);
              setScrub(undefined);
            }}
          />
        </div>
        <time>{knownDuration > 0 ? clock(knownDuration) : '--:--'}</time>
        {fullscreenButton}
      </div>
      {drawer && (
        <aside
          className="cin-controls"
          aria-label="Controles da sessão"
          onPointerMove={delayClose}
          onFocus={delayClose}
          onKeyDown={delayClose}
          onWheel={delayClose}
          onPointerDown={(e) => {
            if (e.target instanceof HTMLInputElement) {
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
          {!confirmEnd && (
            <>
              {' '}
              <div className="cin-row">
                <strong className="cin-grow">Para todos</strong>
                <button className="rc-icon" aria-label="Fechar controles" onClick={toggle}>
                  <IcClose size={16} />
                </button>
              </div>
              <div className="cin-row cin-transport">
                <button
                  title="Voltar 10 segundos"
                  aria-label="Voltar 10 segundos"
                  onClick={() => control('seek', Math.max(0, position - 10))}
                >
                  <JumpIcon />
                </button>
                {playbackButton}
                <button
                  title="Avançar 10 segundos"
                  aria-label="Avançar 10 segundos"
                  onClick={() => control('seek', Math.min(s.duration, position + 10))}
                >
                  <JumpIcon forward />
                </button>
              </div>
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
              {!isMagnet && (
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
                <button onClick={onLeave} title="Voltar à chamada" aria-label="Voltar à chamada">
                  <IcGrid size={16} /> <span>Voltar à chamada</span>
                </button>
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
              </div>
            </>
          )}
          {confirmEnd && (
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
          {!confirmEnd && pending && (
            <small>
              {wanted?.status === 'failed'
                ? 'Falha na conversão. Confira o espaço livre.'
                : 'Preparando ' + pending + 'p para você. A troca será automática.'}
            </small>
          )}
        </aside>
      )}
    </div>
  );
}
