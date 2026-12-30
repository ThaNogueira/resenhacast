import { useEffect, useRef, useState } from 'react';
import { MediaVideo } from './components';
import type { RemoteVideoTrack } from 'livekit-client';
import { IcClose, IcExpand, IcMinimize, IcPip, IcVolume, IcVolumeOff } from './icons';

export type PipCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type PipSize = 'sm' | 'md' | 'lg';

const HEAD_H = 30;
const SIZE_LABELS: Record<PipSize, string> = { sm: 'P', md: 'M', lg: 'G' };
const SIZE_WIDTHS: Record<PipSize, number> = { sm: 264, md: 360, lg: 468 };
const MOBILE_WIDTHS: Record<PipSize, number> = { sm: 184, md: 244, lg: 308 };

function loadCorner(): PipCorner {
  try {
    const v = localStorage.getItem('resenhacast:pip-corner');
    if (v === 'top-left' || v === 'top-right' || v === 'bottom-left' || v === 'bottom-right') return v;
  } catch {}
  return 'bottom-right';
}

function loadSize(): PipSize {
  try {
    const v = localStorage.getItem('resenhacast:pip-size');
    if (v === 'sm' || v === 'md' || v === 'lg') return v;
  } catch {}
  return 'md';
}

function computeSize(size: PipSize, aspectRatio: number): { w: number; h: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isSmall = vw <= 768;
  const padX = isSmall ? 20 : 28;
  const padY = isSmall ? 140 : 48;
  const safeRatio = Number.isFinite(aspectRatio) && aspectRatio > 0.25 && aspectRatio < 4 ? aspectRatio : 16 / 9;

  let w = Math.min((isSmall ? MOBILE_WIDTHS : SIZE_WIDTHS)[size], vw - padX);
  let videoH = Math.round(w / safeRatio);
  const maxVideoH = Math.max(96, vh - padY - HEAD_H);
  if (videoH > maxVideoH) {
    videoH = maxVideoH;
    w = Math.round(videoH * safeRatio);
  }
  return { w: Math.max(160, w), h: videoH + HEAD_H };
}

function cornerPosition(corner: PipCorner, w: number, h: number): { x: number; y: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isSmall = vw <= 768;
  const margin = isSmall ? 10 : 16;
  const topOffset = isSmall ? 92 : 52;
  const bottomOffset = isSmall ? 76 : 18;
  const left = corner.endsWith('left') ? margin : Math.max(margin, vw - w - margin);
  const top = corner.startsWith('top') ? topOffset : Math.max(topOffset, vh - h - bottomOffset);
  return { x: left, y: top };
}

function nearestCorner(cx: number, cy: number): PipCorner {
  const horizontal = cx < window.innerWidth / 2 ? 'left' : 'right';
  const vertical = cy < window.innerHeight / 2 ? 'top' : 'bottom';
  return `${vertical}-${horizontal}` as PipCorner;
}

/**
 * Picture-in-Picture integrado ao Resenha Cast.
 * Fixado nos 4 cantos da tela (com snap ao arrastar), 3 tamanhos proporcionais (P/M/G)
 * sem barras pretas, persistente ao navegar entre canais/servidores/DMs.
 */
export function StreamPip({
  title,
  kind,
  stream,
  remoteTrack,
  volume,
  muted,
  hidden,
  cinemaRef,
  onVolumeChange,
  onToggleMute,
  onToggleHidden,
  onExpand,
  onStopWatch,
}: {
  title: string;
  kind: 'screen' | 'cinema';
  stream?: MediaStream | null;
  remoteTrack?: RemoteVideoTrack;
  volume: number;
  muted: boolean;
  hidden: boolean;
  cinemaRef?: (el: HTMLDivElement | null) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleHidden: (hidden: boolean) => void;
  onExpand: () => void;
  onStopWatch: () => void;
}) {
  const [corner, setCorner] = useState<PipCorner>(loadCorner);
  const [size, setSize] = useState<PipSize>(loadSize);
  const [aspect, setAspect] = useState(16 / 9);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [, setTick] = useState(0);
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const dims = computeSize(size, aspect);
  const snapped = cornerPosition(corner, dims.w, dims.h);
  const pos = dragPos || snapped;

  useEffect(() => {
    const onResize = () => setTick((n) => n + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Measure real video dimensions so the PiP scales proportionally with zero black bars.
  useEffect(() => {
    if (hidden) return;
    const video = bodyRef.current?.querySelector('video') as HTMLVideoElement | null;
    const measure = () => {
      const v = video || (bodyRef.current?.querySelector('video') as HTMLVideoElement | null);
      if (v && v.videoWidth > 0 && v.videoHeight > 0) {
        const next = v.videoWidth / v.videoHeight;
        setAspect((prev) => (Math.abs(prev - next) > 0.01 ? next : prev));
      }
    };
    measure();
    video?.addEventListener('loadedmetadata', measure);
    video?.addEventListener('resize', measure);
    const timer = window.setInterval(measure, 2000);
    return () => {
      video?.removeEventListener('loadedmetadata', measure);
      video?.removeEventListener('resize', measure);
      window.clearInterval(timer);
    };
  }, [stream, kind, hidden]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const x = Math.max(6, Math.min(vw - dims.w - 6, d.originX + (e.clientX - d.startX)));
      const y = Math.max(6, Math.min(vh - dims.h - 6, d.originY + (e.clientY - d.startY)));
      setDragPos({ x, y });
    };
    const onUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setDragPos((cur) => {
        if (cur) {
          const next = nearestCorner(cur.x + dims.w / 2, cur.y + dims.h / 2);
          setCorner(next);
          try { localStorage.setItem('resenhacast:pip-corner', next); } catch {}
        }
        return null;
      });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [dims.w, dims.h]);

  function changeSize(next: PipSize) {
    setSize(next);
    try { localStorage.setItem('resenhacast:pip-size', next); } catch {}
  }

  async function toggleNativePip() {
    const video = bodyRef.current?.querySelector('video') as HTMLVideoElement | null;
    if (!video || !('requestPictureInPicture' in video)) return;
    if (document.pictureInPictureElement) await document.exitPictureInPicture().catch(() => {});
    else await video.requestPictureInPicture().catch(() => {});
  }

  if (hidden) {
    return (
      <button
        type="button"
        className="rc-pip-restore-pill"
        onClick={() => onToggleHidden(false)}
        title={`Restaurar mini janela de ${title}`}
      >
        <span className="rc-live">AO VIVO</span>
        <span>{title}</span>
        <IcExpand size={13} />
      </button>
    );
  }

  return (
    <aside
      className={`rc-pip-window ${dragPos ? 'is-dragging' : ''}`}
      aria-label={`Mini janela: ${title}`}
      style={{ left: pos.x, top: pos.y, width: dims.w, height: dims.h }}
    >
      <header
        className="rc-pip-head"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          dragRef.current = { startX: e.clientX, startY: e.clientY, originX: pos.x, originY: pos.y };
          setDragPos({ x: pos.x, y: pos.y });
        }}
      >
        <span className="rc-live">AO VIVO</span>
        <strong className="rc-pip-title">{title}</strong>
        <div className="rc-pip-sizes" role="group" aria-label="Tamanho da mini janela">
          {(['sm', 'md', 'lg'] as PipSize[]).map((s) => (
            <button
              key={s}
              type="button"
              className={size === s ? 'active' : ''}
              title={`Tamanho ${SIZE_LABELS[s]}`}
              onClick={() => changeSize(s)}
            >
              {SIZE_LABELS[s]}
            </button>
          ))}
        </div>
        <div className="rc-pip-actions">
          <button type="button" title="Ocultar temporariamente" aria-label="Ocultar janela" onClick={() => onToggleHidden(true)}>
            <IcMinimize size={13} />
          </button>
          <button type="button" title="Voltar para a chamada" aria-label="Expandir" onClick={onExpand}>
            <IcExpand size={13} />
          </button>
          <button type="button" title="Parar de assistir" aria-label="Parar de assistir" onClick={onStopWatch}>
            <IcClose size={13} />
          </button>
        </div>
      </header>

      <div ref={bodyRef} className="rc-pip-body">
        {kind === 'cinema' && cinemaRef ? (
          <div className="rc-pip-cinema-slot" ref={cinemaRef} />
        ) : stream ? (
          <MediaVideo stream={stream} fit="cover" remoteTrack={remoteTrack} />
        ) : (
          <div className="rc-pip-wait">Aguardando vídeo…</div>
        )}

        <div className="rc-pip-controls">
          <button type="button" onClick={onToggleMute} aria-label={muted ? 'Reativar áudio' : 'Silenciar'}>
            {muted || volume <= 0 ? <IcVolumeOff size={14} /> : <IcVolume size={14} />}
          </button>
          <input
            type="range"
            min={0}
            max={kind === 'screen' ? 200 : 100}
            value={muted ? 0 : Math.round(volume)}
            aria-label="Volume da mini janela"
            onChange={(e) => onVolumeChange(Number(e.target.value))}
          />
          {kind === 'screen' && 'pictureInPictureEnabled' in document && stream && (
            <button type="button" title="PiP do navegador" aria-label="PiP do navegador" onClick={() => void toggleNativePip()}>
              <IcPip size={13} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
