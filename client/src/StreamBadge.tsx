import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Avatar } from './components';
import type { RadioState, StreamViewer } from './community';
import { IcEye, IcFilm, IcRadio, IcScreen, IcVolume, IcVolumeOff } from './icons';

function clampPosition(rect: DOMRect, width: number, height: number, align: 'right' | 'top' = 'right') {
  const pad = 10;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = align === 'right' ? rect.right + 10 : rect.left + rect.width / 2 - width / 2;
  let top = align === 'right' ? rect.top - 8 : rect.top - height - 10;

  if (align === 'top' && top < 56 && rect.bottom + 8 + height <= vh - pad) {
    top = rect.bottom + 8;
  }
  if (align === 'right' && left + width > vw - pad) {
    left = Math.max(pad, rect.left - width - 10);
  }
  if (left + width > vw - pad) left = vw - width - pad;
  if (left < pad) left = pad;
  if (top + height > vh - pad) top = vh - height - pad;
  if (top < pad) top = pad;
  return { left, top };
}

/**
 * Contador de espectadores em tempo real (ícone de olho + número).
 * Hover (desktop) ou toque (mobile) exibe a lista com nomes e avatares.
 */
export function ViewerBadge({
  viewers,
  avatarOf,
  compact = false,
}: {
  viewers: StreamViewer[];
  avatarOf: (value: string, name: string) => string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number>();

  const show = () => {
    clearTimeout(closeTimer.current);
    const el = btnRef.current;
    if (!el) return;
    setPos(clampPosition(el.getBoundingClientRect(), 220, Math.min(260, 56 + viewers.length * 34), 'top'));
    setOpen(true);
  };
  const scheduleClose = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), 160);
  };

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: PointerEvent) => {
      if (btnRef.current && !btnRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`rc-viewer-badge ${compact ? 'is-compact' : ''}`}
        aria-label={`${viewers.length} ${viewers.length === 1 ? 'espectador' : 'espectadores'}`}
        onPointerEnter={(e) => { if (e.pointerType !== 'touch') show(); }}
        onPointerLeave={(e) => { if (e.pointerType !== 'touch') scheduleClose(); }}
        onClick={(e) => {
          e.stopPropagation();
          if (open) setOpen(false);
          else show();
        }}
      >
        <IcEye size={compact ? 12 : 14} />
        <span>{viewers.length}</span>
      </button>
      {open && createPortal(
        <div
          className="rc-viewer-tooltip"
          style={{ left: pos.left, top: pos.top }}
          role="tooltip"
          onPointerEnter={() => clearTimeout(closeTimer.current)}
          onPointerLeave={scheduleClose}
          onClick={(e) => e.stopPropagation()}
        >
          <strong>{viewers.length === 0 ? 'Nenhum espectador' : `${viewers.length} assistindo`}</strong>
          {viewers.length > 0 && (
            <ul>
              {viewers.map((v) => (
                <li key={v.userId}>
                  <Avatar avatar={avatarOf(v.avatar, v.name)} size={20} />
                  <span>{v.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}

/**
 * Indicador AO VIVO com área de interação própria e pop-up contextual de prévia estática.
 * Clicar no nome/avatar do participante NUNCA deve acionar este componente.
 */
export function LiveBadge({
  name,
  avatar,
  avatarOf,
  kind,
  label,
  thumbUrl,
  youtubeId,
  viewers,
  watching,
  isSelf = false,
  onWatch,
  onStopWatch,
  onFocus,
  children,
}: {
  name: string;
  avatar: string;
  avatarOf: (value: string, name: string) => string;
  kind: 'screen' | 'cinema';
  label?: string;
  thumbUrl?: string | null;
  youtubeId?: string;
  viewers: StreamViewer[];
  watching: boolean;
  isSelf?: boolean;
  onWatch: () => void;
  onStopWatch?: () => void;
  onFocus?: () => void;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [thumbFailed, setThumbFailed] = useState('');
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const openTimer = useRef<number>();
  const closeTimer = useRef<number>();

  const updatePos = () => {
    const el = btnRef.current;
    if (!el) return;
    setPos(clampPosition(el.getBoundingClientRect(), 268, 286, 'right'));
  };

  const openNow = () => {
    clearTimeout(closeTimer.current);
    clearTimeout(openTimer.current);
    updatePos();
    setOpen(true);
  };
  const scheduleOpen = () => {
    clearTimeout(closeTimer.current);
    clearTimeout(openTimer.current);
    openTimer.current = window.setTimeout(() => {
      updatePos();
      setOpen(true);
    }, 180);
  };
  const scheduleClose = () => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), 220);
  };

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => () => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
  }, []);

  const showThumb = thumbUrl && thumbFailed !== thumbUrl;
  const countText = viewers.length === 1 ? '1 espectador' : `${viewers.length} espectadores`;

  return (
    <span
      className="rc-live-row-wrap"
      onPointerEnter={(e) => { if (e.pointerType !== 'touch') scheduleOpen(); }}
      onPointerLeave={(e) => { if (e.pointerType !== 'touch') scheduleClose(); }}
    >
      {children}
      <button
        ref={btnRef}
        type="button"
        className={`rc-live rc-live-interactive ${watching ? 'is-watching' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Transmissão AO VIVO de ${name}`}
        onClick={(e) => {
          e.stopPropagation();
          openNow();
        }}
      >
        AO VIVO
      </button>
      {open && createPortal(
        <div
          ref={popRef}
          className="rc-live-popover"
          role="dialog"
          aria-label={`Prévia da transmissão de ${name}`}
          style={{ left: pos.left, top: pos.top }}
          onPointerEnter={() => clearTimeout(closeTimer.current)}
          onPointerLeave={scheduleClose}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="rc-live-pop-head">
            <Avatar avatar={avatarOf(avatar, name)} size={32} />
            <div className="rc-live-pop-meta">
              <div className="rc-live-pop-title">
                <strong>{name}</strong>
                <span className="rc-live">AO VIVO</span>
              </div>
              <small>
                {kind === 'cinema'
                  ? (label ? `Cineminha · ${label}` : 'Sessão do Cineminha')
                  : (label ? `Compartilhando: ${label}` : 'Compartilhando tela')}
              </small>
            </div>
          </div>

          <div
            className={`rc-live-pop-thumb ${kind === 'cinema' && youtubeId && showThumb ? 'is-yt-paused' : ''}`}
            onClick={() => {
              if (kind === 'cinema' && youtubeId) {
                setOpen(false);
                if (watching && onFocus) onFocus();
                else onWatch();
              }
            }}
          >
            {showThumb ? (
              <>
                <img src={thumbUrl} alt={`Prévia da transmissão de ${name}`} onError={() => setThumbFailed(thumbUrl)} />
                {kind === 'cinema' && youtubeId && (
                  <>
                    <div className="rc-live-yt-top">
                      <span className="rc-live-yt-badge" aria-hidden="true">▶</span>
                      <span className="rc-live-yt-title">{label || 'YouTube'}</span>
                    </div>
                    <span className="rc-live-yt-play" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor">
                        <path d="M5 2v16l13-8z" />
                      </svg>
                    </span>
                  </>
                )}
              </>
            ) : (
              <div className="rc-live-pop-placeholder">
                {kind === 'cinema' ? <IcFilm size={28} /> : <IcScreen size={28} />}
                <span>{isSelf ? 'Sua tela está no ar' : 'Prévia disponível ao iniciar'}</span>
              </div>
            )}
          </div>

          <div className="rc-live-pop-foot">
            <span className="rc-live-pop-viewers">
              <IcEye size={14} /> {countText}
            </span>
          </div>

          <div className="rc-live-pop-actions">
            {watching ? (
              <>
                {onFocus && (
                  <button
                    type="button"
                    className="rc-secondary"
                    onClick={() => { setOpen(false); onFocus(); }}
                  >
                    Abrir na tela
                  </button>
                )}
                {onStopWatch && (
                  <button
                    type="button"
                    className="rc-secondary rc-danger-text"
                    onClick={() => { setOpen(false); onStopWatch(); }}
                  >
                    Parar de assistir
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                className="rc-primary"
                onClick={() => { setOpen(false); onWatch(); }}
              >
                {isSelf ? 'Ver minha transmissão' : 'Ver transmissão'}
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </span>
  );
}

/**
 * Indicador TOCANDO para o bot Radex na lista de chamada / membros, com equalizador animado e pop-up de estação.
 * Ouvir a rádio da sala é sempre opt-in individual do usuário.
 */
export function RadioBadge({
  radio,
  channelName,
  listening,
  volume,
  onListen,
  onStopListen,
  onVolume,
  onOpenRadinho,
  children,
}: {
  radio: RadioState;
  channelName?: string;
  listening: boolean;
  volume?: number;
  onListen: () => void;
  onStopListen: () => void;
  onVolume?: (v: number) => void;
  onOpenRadinho?: () => void;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [artFailed, setArtFailed] = useState('');
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const wrapRef = useRef<HTMLSpanElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const openTimer = useRef<number>();
  const closeTimer = useRef<number>();

  const updatePos = () => {
    const el = btnRef.current || wrapRef.current;
    if (!el) return;
    setPos(clampPosition(el.getBoundingClientRect(), 268, 232, 'right'));
  };

  const openNow = () => {
    clearTimeout(closeTimer.current);
    clearTimeout(openTimer.current);
    updatePos();
    setOpen(true);
  };
  const scheduleOpen = () => {
    clearTimeout(closeTimer.current);
    clearTimeout(openTimer.current);
    openTimer.current = window.setTimeout(() => {
      updatePos();
      setOpen(true);
    }, 180);
  };
  const scheduleClose = () => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), 220);
  };

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (wrapRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => () => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
  }, []);

  const showArt = radio.favicon && artFailed !== radio.favicon;

  return (
    <span
      ref={wrapRef}
      className="rc-live-row-wrap rc-radex-row-wrap"
      onPointerEnter={(e) => { if (e.pointerType !== 'touch') scheduleOpen(); }}
      onPointerLeave={(e) => { if (e.pointerType !== 'touch') scheduleClose(); }}
      onClick={(e) => {
        e.stopPropagation();
        if (open) setOpen(false);
        else openNow();
      }}
    >
      {children}
      <button
        ref={btnRef}
        type="button"
        className={`rc-radex-badge ${listening ? 'is-listening' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Radex tocando ${radio.stationName}`}
        onClick={(e) => {
          e.stopPropagation();
          if (open) setOpen(false);
          else openNow();
        }}
      >
        <span className="rc-eq-mini" aria-hidden="true"><i /><i /><i /></span>
        <span>Tocando</span>
      </button>
      {open && createPortal(
        <div
          ref={popRef}
          className="rc-live-popover rc-radex-popover"
          role="dialog"
          aria-label={`Radex tocando ${radio.stationName}`}
          style={{ left: pos.left, top: pos.top }}
          onPointerEnter={() => clearTimeout(closeTimer.current)}
          onPointerLeave={scheduleClose}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="rc-live-pop-head">
            <Avatar avatar="/radex.webp" size={32} />
            <div className="rc-live-pop-meta">
              <div className="rc-live-pop-title">
                <strong>Radex</strong>
                <span className={`rc-radex-badge ${listening ? 'is-listening' : ''}`}>
                  <span className="rc-eq-mini" aria-hidden="true"><i /><i /><i /></span>
                  <span>Tocando</span>
                </span>
              </div>
              <small>
                Por {radio.startedByName}{channelName ? ` · ${channelName}` : ''}
              </small>
            </div>
          </div>

          <div className="rc-radex-pop-station">
            <div className="rc-radex-pop-art">
              {showArt ? (
                <img src={radio.favicon} alt="" onError={() => setArtFailed(radio.favicon)} />
              ) : (
                <img src="/radex.webp" alt="Radex" />
              )}
            </div>
            <div className="rc-radex-pop-info">
              <strong title={radio.stationName}>{radio.stationName}</strong>
              <small>{listening ? 'Você está ouvindo na call' : 'Clique abaixo para ouvir'}</small>
            </div>
          </div>

          {listening && typeof volume === 'number' && onVolume && (
            <div className="rc-radex-pop-vol">
              {volume <= 0 ? <IcVolumeOff size={15} /> : <IcVolume size={15} />}
              <input
                type="range"
                min={0}
                max={100}
                value={volume}
                aria-label="Volume do Radinho"
                onChange={(e) => onVolume(Number(e.target.value))}
              />
              <span>{volume}%</span>
            </div>
          )}

          <div className="rc-live-pop-actions">
            {listening ? (
              <>
                <button
                  type="button"
                  className="rc-secondary rc-danger-text"
                  onClick={() => { setOpen(false); onStopListen(); }}
                >
                  Parar de ouvir
                </button>
                {onOpenRadinho && (
                  <button
                    type="button"
                    className="rc-secondary"
                    onClick={() => { setOpen(false); onOpenRadinho(); }}
                  >
                    <IcRadio size={14} /> Trocar rádio
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="rc-primary"
                  onClick={() => { setOpen(false); onListen(); }}
                >
                  <IcVolume size={14} /> Ouvir radinho
                </button>
                {onOpenRadinho && (
                  <button
                    type="button"
                    className="rc-secondary"
                    onClick={() => { setOpen(false); onOpenRadinho(); }}
                  >
                    Trocar
                  </button>
                )}
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </span>
  );
}
