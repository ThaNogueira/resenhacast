import { useEffect, useRef, useState } from 'react';
import { MediaVideo } from './components';
import type { RemoteVideoTrack } from 'livekit-client';
import { IcClose, IcExpand, IcMinimize, IcPip, IcVolume, IcVolumeOff } from './icons';

export type PipGeometry = { x: number; y: number; w: number; h: number };

const MIN_W = 220;
const MIN_H = 138;

function clampGeo(g: PipGeometry): PipGeometry {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.max(Math.min(MIN_W, vw - 16), Math.min(g.w, vw - 16));
  const h = Math.max(Math.min(MIN_H, vh - 16), Math.min(g.h, vh - 16));
  const x = Math.max(8, Math.min(g.x, vw - w - 8));
  const y = Math.max(8, Math.min(g.y, vh - h - 8));
  return { x, y, w, h };
}

function defaultGeo(): PipGeometry {
  const isSmall = window.innerWidth <= 768;
  const w = isSmall ? Math.min(260, window.innerWidth - 24) : 340;
  const h = Math.round((w * 9) / 16) + 34;
  return clampGeo({
    x: window.innerWidth - w - 16,
    y: window.innerHeight - h - (isSmall ? 84 : 24),
    w,
    h,
  });
}

/**
 * Picture-in-Picture integrado ao Resenha Cast.
 * Persiste ao navegar entre canais/servidores/DMs, suporta arrastar, redimensionar,
 * ocultar temporariamente, restaurar, volume/mute individual, expandir e parar de assistir.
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
  onCloseWindow,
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
  onCloseWindow: () => void;
  onStopWatch: () => void;
}) {
  const [geo, setGeo] = useState<PipGeometry>(() => defaultGeo());
  const dragRef = useRef<{ mode: 'move' | 'resize'; startX: number; startY: number; origin: PipGeometry } | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onResize = () => setGeo((g) => clampGeo(g));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (d.mode === 'move') {
        setGeo(clampGeo({ ...d.origin, x: d.origin.x + dx, y: d.origin.y + dy }));
      } else {
        setGeo(clampGeo({ ...d.origin, w: d.origin.w + dx, h: d.origin.h + dy }));
      }
    };
    const onUp = () => { dragRef.current = null; };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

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
      className="rc-pip-window"
      aria-label={`Mini janela: ${title}`}
      style={{ left: geo.x, top: geo.y, width: geo.w, height: geo.h }}
    >
      <header
        className="rc-pip-head"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          dragRef.current = { mode: 'move', startX: e.clientX, startY: e.clientY, origin: geo };
        }}
      >
        <span className="rc-live">AO VIVO</span>
        <strong className="rc-pip-title">{title}</strong>
        <div className="rc-pip-actions">
          <button type="button" title="Ocultar temporariamente" aria-label="Ocultar janela" onClick={() => onToggleHidden(true)}>
            <IcMinimize size={13} />
          </button>
          <button type="button" title="Expandir na chamada" aria-label="Expandir" onClick={onExpand}>
            <IcExpand size={13} />
          </button>
          <button type="button" title="Fechar mini janela" aria-label="Fechar mini janela" onClick={onCloseWindow}>
            <IcClose size={13} />
          </button>
        </div>
      </header>

      <div ref={bodyRef} className="rc-pip-body">
        {kind === 'cinema' && cinemaRef ? (
          <div className="rc-pip-cinema-slot" ref={cinemaRef} />
        ) : stream ? (
          <MediaVideo stream={stream} fit="contain" remoteTrack={remoteTrack} />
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
            max={100}
            value={muted ? 0 : Math.round(volume)}
            aria-label="Volume da mini janela"
            onChange={(e) => onVolumeChange(Number(e.target.value))}
          />
          {kind === 'screen' && 'pictureInPictureEnabled' in document && stream && (
            <button type="button" title="PiP do navegador" aria-label="PiP do navegador" onClick={() => void toggleNativePip()}>
              <IcPip size={13} />
            </button>
          )}
          <button type="button" className="rc-pip-stop" onClick={onStopWatch} title="Parar de assistir">
            Sair
          </button>
        </div>
      </div>

      <div
        className="rc-pip-resize"
        aria-hidden="true"
        onPointerDown={(e) => {
          e.stopPropagation();
          dragRef.current = { mode: 'resize', startX: e.clientX, startY: e.clientY, origin: geo };
        }}
      />
    </aside>
  );
}
