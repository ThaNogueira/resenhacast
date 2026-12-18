// Componentes reutilizáveis do ResenhaCast.
import {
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
export function Avatar({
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
  const isImg = avatar.startsWith("data:") || avatar.startsWith("/api/") || avatar.startsWith("https://");
  return isImg ? (
    <img className={`avatar-img ${cls}`} style={style} src={avatar} alt="" />
  ) : (
    <span className={`avatar-emoji ${cls}`} style={style}>
      {avatar}
    </span>
  );
}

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
export function MediaVideo({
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
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        if (remoteTrack) remoteTrack.attach(el); else el.srcObject = stream;
        void el.play().catch(() => {});
      } else { remoteTrack?.detach(el); el.pause(); el.srcObject = null; }
    });
    observer.observe(el);
    return () => { observer.disconnect(); remoteTrack?.detach(el); el.pause(); el.srcObject = null; };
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
}

// ---------------------------------------------------------------- RemoteAudio
export function RemoteAudio({
  stream,
  volume,
  muted,
  onBlocked,
  onPlaying,
  outputDevice = '',
}: {
  stream: MediaStream;
  volume: number; // 0–100 final
  muted: boolean;
  onBlocked: () => void;
  onPlaying?: () => void;
  outputDevice?: string;
}) {
  const elRef = useRef<HTMLAudioElement | null>(null);
  const lastSinkRef = useRef('');
  const ref = useCallback(
    (el: HTMLAudioElement | null) => {
      elRef.current = el;
      if (el && el.srcObject !== stream) {
        el.volume = Math.max(0, Math.min(1, volume / 100));
        el.muted = muted;
        el.srcObject = stream;
        void el.play()
          .then(() => {
            if (!muted) onPlaying?.();
          })
          .catch((err: unknown) => {
            const name = (err as { name?: string } | null)?.name;
            if (name === 'NotAllowedError') onBlocked();
          });
      }
    },
    [stream, onBlocked, onPlaying]
  );
  useEffect(() => {
    const el = elRef.current;
    if (el) {
      el.volume = Math.max(0, Math.min(1, volume / 100));
      el.muted = muted;
    }
  }, [volume, muted]);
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
  return <audio ref={ref} autoPlay playsInline onPlaying={() => { if (!muted) onPlaying?.(); }} />;
}

// ---------------------------------------------------------------- VolumeDuo
export interface PeerAudioPrefs {
  voiceVol: number;
  voiceMuted: boolean;
  screenVol: number;
  screenMuted: boolean;
}
export const DEFAULT_PREFS: PeerAudioPrefs = {
  voiceVol: 100,
  voiceMuted: false,
  screenVol: 100,
  screenMuted: false,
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
          max={100}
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
          max={100}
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
export type Theme = "dark" | "toxic" | "violet" | "light" | "contrast";

export function loadTheme(): Theme {
  try {
    const t = localStorage.getItem("resenhacast:theme");
    if (t === "light" || t === "contrast" || t === "dark" || t === "toxic" || t === "violet") return t;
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
    const r = el.getBoundingClientRect();
    const pad = 10;
    let left = x;
    let top = y;
    if (left + r.width + pad > window.innerWidth) left = window.innerWidth - r.width - pad;
    if (top + r.height + pad > window.innerHeight) top = window.innerHeight - r.height - pad;
    left = Math.max(pad, left);
    top = Math.max(pad, top);
    setPos({ left, top, ready: true });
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

export function ServerTagBadge({ tag }: { tag?: { text: string; icon?: string; color?: string; server_name?: string } | null }) {
  if (!tag || !tag.text) return null;
  const color = /^#[0-9a-fA-F]{6}$/.test(tag.color || '') ? tag.color! : '#39B9EB';
  return (
    <span className="rc-server-tag-badge" title={tag.server_name ? `Tag do servidor ${tag.server_name}` : 'Tag de servidor'} style={{ '--tag-color': color } as import('react').CSSProperties}>
      {tag.icon ? <i>{tag.icon}</i> : null}{tag.text}
    </span>
  );
}
