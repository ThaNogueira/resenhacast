// Componentes reutilizáveis do ResenhaCast.
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Role } from "./signaling";
import type { RemoteVideoTrack } from "livekit-client";
import {
  IcClose,
  IcContrast,
  IcCrown,
  IcMic,
  IcMicOff,
  IcMoon,
  IcScreen,
  IcScreenOff,
  IcStar,
  IcSun,
} from "./icons";

/** Breakpoint único do app: telas de toque/celulares em retrato ou paisagem. */
export function isMobile(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 768px), (max-height: 500px) and (pointer: coarse)").matches;
}

// ---------------------------------------------------------------- Avatar
export const Avatar = memo(function Avatar({
  avatar,
  size = 34,
  speaking = false,
}: {
  avatar: string;
  size?: number;
  speaking?: boolean;
}) {
  const style = { width: size, height: size, fontSize: size * 0.55 };
  const cls = speaking ? "speak-ring" : "";
  const isImg = avatar.startsWith("data:") || avatar.startsWith("https://") || /^\/[^/]/.test(avatar);
  return isImg ? (
    <img className={`avatar-img ${cls}`} style={style} src={avatar} alt="" loading="lazy" decoding="async" />
  ) : (
    <span className={`avatar-emoji ${cls}`} style={style}>
      {avatar}
    </span>
  );
});

// ---------------------------------------------------------------- RoleBadge
export function RoleBadge({ role }: { role: Role }) {
  if (role === "host")
    return (
      <span className="badge badge-host" title="Host da sala">
        <IcCrown size={11} /> HOST
      </span>
    );
  if (role === "cohost")
    return (
      <span className="badge badge-cohost" title="Co-host">
        <IcStar size={11} /> CO-HOST
      </span>
    );
  return null;
}

// ---------------------------------------------------------------- MediaVideo
export const MediaVideo = memo(function MediaVideo({
  stream,
  mirror = false,
  fit = "cover",
  remoteTrack,
}: {
  stream: MediaStream;
  mirror?: boolean;
  fit?: "cover" | "contain";
  remoteTrack?: RemoteVideoTrack;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let attached = false;
    let release: number | undefined;
    let visible = false;
    const detach = () => {
      if (!attached) return;
      attached = false;
      remoteTrack?.detach(el);
      el.pause();
      el.srcObject = null;
    };
    const update = () => {
      clearTimeout(release);
      const occluded = document.hidden || document.documentElement.hasAttribute('data-window-occluded');
      if ((!visible || occluded) && document.pictureInPictureElement !== el) {
        // Avoid restarting the decoder on transient layout changes / fullscreen,
        // while releasing video decode/compositor load when minimized or hidden to tray.
        if (attached) release = window.setTimeout(detach, 400);
        return;
      }
      if (!attached) {
        if (remoteTrack) remoteTrack.attach(el); else el.srcObject = stream;
        attached = true;
      }
      if (el.paused) void el.play().catch(() => {});
    };
    const observer = new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].isIntersecting;
      update();
    });
    el.addEventListener('enterpictureinpicture', update);
    el.addEventListener('leavepictureinpicture', update);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('rc:occlusionchange', update);
    observer.observe(el);
    return () => {
      observer.disconnect();
      el.removeEventListener('enterpictureinpicture', update);
      el.removeEventListener('leavepictureinpicture', update);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('rc:occlusionchange', update);
      clearTimeout(release);
      detach();
    };
  }, [stream, remoteTrack]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      className={mirror ? "mirror" : ""}
      style={{ objectFit: fit }}
    />
  );
});

// ---------------------------------------------------------------- RemoteAudio
let sharedRemoteAudioCtx: AudioContext | null = null;
function getRemoteAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!sharedRemoteAudioCtx || sharedRemoteAudioCtx.state === 'closed') {
    try {
      sharedRemoteAudioCtx = new AC({ latencyHint: 'playback', sampleRate: 48000 });
    } catch {
      sharedRemoteAudioCtx = new AC();
    }
  }
  if (sharedRemoteAudioCtx.state === 'suspended') {
    void sharedRemoteAudioCtx.resume().catch(() => {});
  }
  return sharedRemoteAudioCtx;
}

function remoteGainValue(volume: number, voice: boolean): number {
  const v = Math.max(0, Number.isFinite(volume) ? volume : 100);
  if (v <= 0) return 0;
  if (voice) return Math.min(6, v <= 100 ? v * 0.025 : 2.5 + (v - 100) * 0.035);
  // Screen audio: 1.0x unity at 100% (no double-compression pumping), smooth boost up to 3.0x at 200%.
  if (v <= 100) return v / 100;
  return Math.min(3.0, 1.0 + ((v - 100) / 100) * 2.0);
}

export const RemoteAudio = memo(function RemoteAudio({
  voice = false,
  stream,
  volume,
  muted,
  onBlocked,
  onPlaying,
  outputDevice = '',
}: {
  voice?: boolean;
  stream: MediaStream;
  volume: number; // 0–200+ (with gain boost + limiter)
  muted: boolean;
  onBlocked: () => void;
  onPlaying?: () => void;
  outputDevice?: string;
}) {
  const elRef = useRef<HTMLAudioElement | null>(null);
  const kickRef = useRef<HTMLAudioElement | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const lastSinkRef = useRef('');
  const volRef = useRef(volume);
  const mutedRef = useRef(muted);
  volRef.current = volume;
  mutedRef.current = muted;
  // For screen/live audio at <= 100%, render directly on <audio srcObject={stream}> via Chromium's
  // native C++ WebRTC playout path — zero AudioContext clock drift in background tabs/games and
  // zero compressor pumping. Only engage WebAudio when voice makeup gain or >100% boost is needed.
  const useBoostGraph = voice || volume > 100;

  useEffect(() => {
    const el = elRef.current;
    const kick = kickRef.current;
    if (!el) return;

    let cleanup: (() => void) | null = null;
    const ctx = useBoostGraph ? getRemoteAudioCtx() : null;

    if (useBoostGraph && ctx && stream.getAudioTracks().length > 0) {
      try {
        // Keep raw WebRTC MediaStream active in Chromium so MediaStreamSource pulls packets
        if (kick) {
          kick.muted = true;
          kick.srcObject = stream;
          void kick.play().catch(() => {});
        }
        const source = ctx.createMediaStreamSource(stream);
        const gain = ctx.createGain();
        const initialGain = mutedRef.current ? 0 : remoteGainValue(volRef.current, voice);
        gain.gain.setValueAtTime(initialGain, ctx.currentTime);
        gain.gain.value = initialGain;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = voice ? -6 : -2.0;
        limiter.knee.value = voice ? 5 : 6;
        limiter.ratio.value = voice ? 20 : 12;
        limiter.attack.value = 0.002;
        limiter.release.value = voice ? 0.14 : 0.08;
        // Connect directly to ctx.destination whenever no custom sink is requested; avoid trapping
        // audio inside a secondary createMediaStreamDestination() clock when ctx starts suspended.
        const dest = outputDevice ? ctx.createMediaStreamDestination() : null;
        source.connect(gain);
        gain.connect(limiter);
        limiter.connect(dest ?? ctx.destination);
        gainRef.current = gain;

        const onCtxState = () => {
          if (ctx.state === 'running' && !mutedRef.current) onPlaying?.();
        };
        ctx.addEventListener('statechange', onCtxState);
        if (ctx.state === 'suspended') {
          void ctx.resume().then(() => {
            if (ctx.state === 'running' && !mutedRef.current) onPlaying?.();
          }).catch(() => {});
        } else if (ctx.state === 'running' && !mutedRef.current && !dest) {
          onPlaying?.();
        }

        el.volume = 1;
        el.muted = mutedRef.current;
        el.srcObject = dest?.stream ?? null;
        if (dest) void el.play()
          .then(() => { if (!mutedRef.current) onPlaying?.(); })
          .catch((err: unknown) => {
            const name = (err as { name?: string } | null)?.name;
            if (name === 'NotAllowedError') onBlocked();
          });

        cleanup = () => {
          ctx.removeEventListener('statechange', onCtxState);
          gainRef.current = null;
          dest?.stream.getTracks().forEach(t => t.stop());
          try { source.disconnect(); } catch {}
          try { gain.disconnect(); } catch {}
          try { limiter.disconnect(); } catch {}
          if (kick) { kick.pause(); kick.srcObject = null; }
        };
      } catch {
        cleanup = null;
      }
    }

    if (!cleanup) {
      gainRef.current = null;
      el.volume = Math.max(0, Math.min(1, volRef.current / 100));
      el.muted = mutedRef.current;
      el.srcObject = stream;
      void el.play()
        .then(() => { if (!mutedRef.current) onPlaying?.(); })
        .catch((err: unknown) => {
          const name = (err as { name?: string } | null)?.name;
          if (name === 'NotAllowedError') onBlocked();
        });
    }

    return () => {
      cleanup?.();
      el.pause();
      el.srcObject = null;
      if (kick) { kick.pause(); kick.srcObject = null; }
    };
  }, [stream, onBlocked, onPlaying, outputDevice, voice, useBoostGraph]);

  useEffect(() => {
    const el = elRef.current;
    if (gainRef.current) {
      const gain = gainRef.current;
      const now = gain.context.currentTime;
      gain.gain.cancelScheduledValues(now);
      if (muted || volume <= 0) {
        gain.gain.setValueAtTime(0, now);
        gain.gain.value = 0;
      } else {
        gain.gain.setTargetAtTime(remoteGainValue(volume, voice), now, 0.008);
      }
    }
    if (el) {
      if (!gainRef.current) el.volume = Math.max(0, Math.min(1, volume / 100));
      el.muted = muted;
    }
  }, [volume, muted, voice]);

  useEffect(() => {
    const el = elRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!el?.setSinkId) return;
    if (!outputDevice && !lastSinkRef.current) return;
    el.setSinkId(outputDevice)
      .then(() => {
        lastSinkRef.current = outputDevice;
      })
      .catch(() => {
        if (outputDevice) {
          el.setSinkId?.('').then(() => { lastSinkRef.current = ''; }).catch(() => {});
        }
      });
  }, [outputDevice]);

  return (
    <>
      <audio ref={kickRef} autoPlay playsInline muted hidden />
      <audio ref={elRef} data-source={voice ? 'voice' : 'screen'} autoPlay playsInline onPlaying={() => { if (!muted) onPlaying?.(); }} />
    </>
  );
});

// ---------------------------------------------------------------- VolumeDuo
export interface PeerAudioPrefs {
  voiceVol: number;
  voiceMuted: boolean;
  screenVol: number;
  screenMuted: boolean;
  sbMuted?: boolean;
  videoOff?: boolean;
}
export const DEFAULT_PREFS: PeerAudioPrefs = {
  voiceVol: 100,
  voiceMuted: false,
  screenVol: 100,
  screenMuted: false,
  sbMuted: false,
  videoOff: false,
};

export function VolumeDuo({
  prefs,
  hasScreenAudio,
  onChange,
}: {
  prefs: PeerAudioPrefs;
  hasScreenAudio: boolean;
  onChange: (patch: Partial<PeerAudioPrefs>) => void;
}) {
  return (
    <div className="volduo">
      <div className="volduo-row">
        <button
          className={`volduo-mute ${prefs.voiceMuted ? "on" : ""}`}
          onClick={() => onChange({ voiceMuted: !prefs.voiceMuted })}
          title={prefs.voiceMuted ? "Reativar voz" : "Mutar voz (só para você)"}
        >
          {prefs.voiceMuted ? <IcMicOff size={14} /> : <IcMic size={14} />}
        </button>
        <input
          className="vol"
          type="range"
          min={0}
          max={200}
          value={prefs.voiceVol}
          disabled={prefs.voiceMuted}
          onChange={(e) => onChange({ voiceVol: Number(e.target.value) })}
        />
        <span className="volduo-pct">{prefs.voiceMuted ? "mudo" : `${prefs.voiceVol}%`}</span>
      </div>
      <div className={`volduo-row ${hasScreenAudio ? "" : "volduo-off"}`}>
        <button
          className={`volduo-mute ${prefs.screenMuted ? "on" : ""}`}
          onClick={() => onChange({ screenMuted: !prefs.screenMuted })}
          disabled={!hasScreenAudio}
          title={prefs.screenMuted ? "Reativar áudio da tela" : "Mutar áudio da tela (só para você)"}
        >
          {prefs.screenMuted ? <IcScreenOff size={14} /> : <IcScreen size={14} />}
        </button>
        <input
          className="vol"
          type="range"
          min={0}
          max={200}
          value={prefs.screenVol}
          disabled={!hasScreenAudio || prefs.screenMuted}
          onChange={(e) => onChange({ screenVol: Number(e.target.value) })}
        />
        <span className="volduo-pct">
          {!hasScreenAudio ? "—" : prefs.screenMuted ? "mudo" : `${prefs.screenVol}%`}
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- ThemeSelector
export type Theme =
  | "dark"
  | "midnight"
  | "crimson"
  | "aurora"
  | "sakura"
  | "cyberpunk"
  | "sunset"
  | "abyss"
  | "royal"
  | "emerald"
  | "souls"
  | "hextech"
  | "noxus"
  | "starguardian"
  | "vaporwave"
  | "obsidian"
  | "toxic"
  | "violet"
  | "light"
  | "contrast";

const ALL_THEMES = new Set<Theme>([
  "dark", "midnight", "crimson", "aurora", "sakura", "cyberpunk", "sunset",
  "abyss", "royal", "emerald", "souls", "hextech", "noxus", "starguardian",
  "vaporwave", "obsidian", "toxic", "violet", "light", "contrast",
]);

export function loadTheme(): Theme {
  try {
    const t = localStorage.getItem("resenhacast:theme") as Theme | null;
    if (t && ALL_THEMES.has(t)) return t;
  } catch {
    /* padrão */
  }
  return "dark";
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem("resenhacast:theme", t);
  } catch {
    /* ok */
  }
}

export const THEME_OPTIONS: { t: Theme; icon: ReactNode; label: string; swatch: string }[] = [
  { t: "dark", icon: <IcMoon size={15} />, label: "Padrão (Slate)", swatch: "#39B9EB" },
  { t: "midnight", icon: <IcMoon size={15} />, label: "Meia-Noite Onyx", swatch: "#60a5fa" },
  { t: "souls", icon: <IcCrown size={15} />, label: "Cinzas de Lothric", swatch: "#f59e0b" },
  { t: "hextech", icon: <IcStar size={15} />, label: "Piltover Hextech", swatch: "#22d3ee" },
  { t: "starguardian", icon: <IcStar size={15} />, label: "Guardiã Estelar", swatch: "#f472b6" },
  { t: "noxus", icon: <IcCrown size={15} />, label: "Trono de Noxus", swatch: "#ef4444" },
  { t: "vaporwave", icon: <IcStar size={15} />, label: "Synthwave 80s", swatch: "#e879f9" },
  { t: "obsidian", icon: <IcMoon size={15} />, label: "Obsidiana Pura", swatch: "#cbd5e1" },
  { t: "sakura", icon: <IcStar size={15} />, label: "Sakura Velvet", swatch: "#f472b6" },
  { t: "cyberpunk", icon: <IcStar size={15} />, label: "Cyber Night", swatch: "#00f5d4" },
  { t: "crimson", icon: <IcStar size={15} />, label: "Brasa Rubra", swatch: "#f43f5e" },
  { t: "aurora", icon: <IcStar size={15} />, label: "Aurora Boreal", swatch: "#22d38a" },
  { t: "sunset", icon: <IcStar size={15} />, label: "Crepúsculo Solar", swatch: "#fb923c" },
  { t: "abyss", icon: <IcStar size={15} />, label: "Abismo Cósmico", swatch: "#818cf8" },
  { t: "royal", icon: <IcCrown size={15} />, label: "Ouro Imperial", swatch: "#fbbf24" },
  { t: "emerald", icon: <IcStar size={15} />, label: "Esmeralda Matrix", swatch: "#34d399" },
  { t: "toxic", icon: <IcStar size={15} />, label: "Toxic 2000", swatch: "#39ff14" },
  { t: "violet", icon: <IcStar size={15} />, label: "Luminous Violet", swatch: "#a855f7" },
  { t: "light", icon: <IcSun size={15} />, label: "Claro", swatch: "#ffffff" },
  { t: "contrast", icon: <IcContrast size={15} />, label: "Alto contraste", swatch: "#000000" },
];

export function ThemeSelector({
  theme,
  onChange,
}: {
  theme: Theme;
  onChange: (t: Theme) => void;
}) {
  return (
    <div className="themes" role="radiogroup" aria-label="Tema">
      {THEME_OPTIONS.map((o) => (
        <button
          key={o.t}
          type="button"
          className={`theme-btn ${theme === o.t ? "on" : ""}`}
          onClick={() => onChange(o.t)}
          title={o.label}
          aria-checked={theme === o.t}
          role="radio"
        >
          <span className="theme-swatch" style={{ background: o.swatch }} />
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- ConfirmDialog
export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div className="modal-back" onClick={onCancel}>
      <div className="modal modal-confirm" onClick={(e) => e.stopPropagation()}>
        <h3 className="confirm-title">{title}</h3>
        <p className="confirm-text">{text}</p>
        <div className="confirm-actions">
          <button className="btn btn-ghost btn-sm" onClick={onCancel}>
            Cancelar
          </button>
          <button className="btn btn-danger btn-sm" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- UserPopup
// Popup flutuante ancorado no clique — SEMPRE dentro da viewport, nunca
// cortado por overflow de cards (renderiza em position: fixed no topo da árvore).
export function UserPopup({
  x,
  y,
  onClose,
  children,
}: {
  x: number;
  y: number;
  onClose: () => void;
  children: ReactNode;
}) {
  const mobile = isMobile();
  const ref = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<number | null>(null);
  const [pos, setPos] = useState({ left: x, top: y, ready: false });

  useLayoutEffect(() => {
    if (mobile) return; // bottom sheet não precisa de clamp
    const el = ref.current;
    if (!el) return;
    const clampPos = () => {
      const r = el.getBoundingClientRect();
      const pad = 34;
      let left = x;
      let top = y;
      if (left + r.width + pad > window.innerWidth) left = window.innerWidth - r.width - pad;
      if (top + r.height + pad > window.innerHeight) top = window.innerHeight - r.height - pad;
      left = Math.max(pad, left);
      top = Math.max(pad, top);
      setPos({ left, top, ready: true });
    };
    clampPos();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(clampPos) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [x, y, mobile]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onResize = () => onClose();
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [onClose]);

  // MOBILE: bottom sheet — desliza de baixo, fecha por arraste na alça,
  // toque fora, botão X ou Esc. Sempre dentro da viewport + safe area.
  if (mobile) {
    return (
      <>
        <div className="popup-backdrop sheet-backdrop" onClick={onClose} />
        <div ref={sheetRef} className="sheet" onClick={(e) => e.stopPropagation()}>
          <div
            className="sheet-grab"
            onTouchStart={(e) => {
              dragRef.current = e.touches[0].clientY;
            }}
            onTouchMove={(e) => {
              if (dragRef.current == null || !sheetRef.current) return;
              const d = e.touches[0].clientY - dragRef.current;
              if (d > 0) sheetRef.current.style.transform = `translateY(${d}px)`;
            }}
            onTouchEnd={(e) => {
              const start = dragRef.current;
              dragRef.current = null;
              if (start == null) return;
              const d = e.changedTouches[0].clientY - start;
              if (d > 90) onClose();
              else if (sheetRef.current) sheetRef.current.style.transform = "";
            }}
          >
            <span className="sheet-handle" />
          </div>
          <button className="sheet-close" onClick={onClose} aria-label="Fechar">
            <IcClose size={16} />
          </button>
          {children}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="popup-backdrop" onClick={onClose} onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }} />
      <div
        ref={ref}
        className="user-popup"
        style={{ left: pos.left, top: pos.top, visibility: pos.ready ? "visible" : "hidden" }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </>
  );
}

export const ServerTagBadge = memo(function ServerTagBadge({ tag }: { tag?: { text: string; icon?: string; color?: string; server_name?: string } | null }) {
  if (!tag || !tag.text) return null;
  const color = /^#[0-9a-fA-F]{6}$/.test(tag.color || '') ? tag.color! : '#39B9EB';
  return (
    <span className="rc-server-tag-badge" title={tag.server_name ? `Tag do servidor ${tag.server_name}` : 'Tag de servidor'} style={{ '--tag-color': color } as import('react').CSSProperties}>
      {tag.icon ? <i>{tag.icon}</i> : null}{tag.text}
    </span>
  );
});

export function LedMeter({
  level,
  db,
  thresholdDb,
  bars = 32,
  compact = false,
}: {
  level: number;
  db?: number;
  thresholdDb?: number;
  bars?: number;
  compact?: boolean;
}) {
  const lit = Math.round((Math.max(0, Math.min(100, level)) / 100) * bars);
  const thresholdIdx =
    thresholdDb !== undefined ? Math.round(((thresholdDb + 72) / 72) * bars) : -1;
  return (
    <div
      className={`rc-led-meter ${compact ? 'compact' : ''}`}
      role="meter"
      aria-label="Nível do microfone"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(level)}
    >
      {Array.from({ length: bars }, (_, idx) => {
        const active = idx < lit;
        const zone = idx >= bars * 0.82 ? 'hot' : idx >= bars * 0.62 ? 'warm' : 'ok';
        const isGateMark = thresholdIdx >= 0 && idx === thresholdIdx;
        return (
          <i
            key={idx}
            data-db={db}
            className={`${active ? `on ${zone}` : ''} ${isGateMark ? 'gate-mark' : ''}`}
          />
        );
      })}
    </div>
  );
}
