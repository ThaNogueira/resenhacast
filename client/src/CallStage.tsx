import { MagneticStage } from './MagneticStage';
import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { MediaVideo, DEFAULT_PREFS, type PeerAudioPrefs } from './components';
import { AvatarWithCosmetics, StyledDisplayName } from './cosmetics';
import type { RadioState, StreamViewer, UserCosmetics, Voice } from './community';
import {
  IcCam, IcChevronDown, IcClose, IcExpand, IcGrid, IcHeadphones, IcHeadphonesOff, IcMic, IcMicOff,
  IcMinimize, IcMore, IcPhoneOff, IcPip, IcScreen, IcSoundpad, IcTheater,
  IcVolume, IcVolumeOff,
} from './icons';
import { type MediaRoom, type Quality, type ScreenFocus } from './livekit';
import { CyberLounge } from './CyberLounge';
import { TransmitMenu } from './TransmitMenu';
import { ViewerBadge } from './StreamBadge';

export type CallLayout = 'cameras' | 'screens' | 'mixed' | 'focus-screen' | 'focus-camera' | 'participants';
type WatchedEntry = { kind: 'screen'; streamKey: string; voice: Voice } | { kind: 'cinema'; streamKey: string };

function LayoutPreview({ layout }: { layout: CallLayout }) {
  const focus = layout.startsWith('focus');
  const screen = layout === 'screens' || layout === 'focus-screen';
  const people = layout === 'participants';
  const tiles = focus ? [[2,2,60,39],[65,2,23,18],[65,23,23,18]]
    : people ? [[2,2],[32,2],[62,2],[2,23],[32,23],[62,23]].map(([x,y]) => [x,y,26,18])
    : [[2,2,41,18],[46,2,41,18],[2,23,41,18],[46,23,41,18]];
  return <svg viewBox="0 0 90 43" width="80" height="39" aria-hidden="true">
    {tiles.map(([x,y,w,h],i) => {
      const display = (screen && (!focus || i === 0)) || (layout === 'mixed' && i === 0);
      return <g key={i}>
        <rect x={x} y={y} width={w} height={h} rx="3" fill="currentColor" opacity={i === 0 ? .32 : .14} />
        <g transform={`translate(${x+w/2} ${y+h/2}) scale(${h/20})`} fill="currentColor" opacity=".88">
          {display ? <path fill="none" stroke="currentColor" strokeWidth="1.6" d="M-8 -5h16v9H-8zM-3 7h6" />
            : people ? <circle r="5" /> : <path d="M0 0a3 3 0 1 0 0-6 3 3 0 1 0 0 6M-6 6a6 5 0 0 1 12 0Z" />}
        </g>
      </g>;
    })}
  </svg>;
}

function StageIcon({
  title, children, onClick, active = false, disabled = false, danger = false,
}: {
  title: string; children: ReactNode; onClick: () => void; active?: boolean; disabled?: boolean; danger?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      className={`rc-icon ${active ? 'active' : ''} ${danger ? 'danger' : ''}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export const CallStage = memo(function CallStage({
  channelId,
  callPeers,
  cosmeticsByUser,
  userId,
  local,
  avatarOf,
  deafened,
  radioPlaying,
  radioListening,
  roomRadio,
  callLayout,
  watchedStreams,
  primaryStream,
  pipStreamKey,
  streamViewers,
  focusedCamera,
  audioPrefs,
  reaction,
  screenAudioDesired,
  onSetLayout,
  onWatchStream,
  onUnwatchStream,
  onSetPrimaryStream,
  onMinimizeToPip,
  onRestorePip,
  onSetFocusedCamera,
  onSetPeerAudio,
  onOpenVolumeModal,
  onOpenParticipantMenu,
  onToggleMic,
  onToggleCam,
  onToggleDeafen,
  onDisconnect,
  onStartScreen,
  onOpenDesktopPicker,
  onStopScreen,
  onChangeScreenAudio,
  onOpenRadinho,
  onToggleRadioListen,
  onOpenCinema,
  cinemaActive,
  cinemaRef,
  soundboardOpen,
  soundboardNode,
  onToggleSoundboard,
  onRenderMedia,
}: {
  channelId: string;
  callPeers: Voice[];
  cosmeticsByUser?: Record<string, UserCosmetics>;
  userId: string;
  local: MediaRoom;
  avatarOf: (value: string, name: string) => string;
  deafened: boolean;
  radioPlaying: boolean;
  radioListening?: boolean;
  roomRadio: RadioState | null;
  callLayout: CallLayout;
  watchedStreams: string[];
  primaryStream: string | null;
  pipStreamKey: string | null;
  streamViewers: Record<string, StreamViewer[]>;
  focusedCamera: string | null;
  audioPrefs: Record<string, PeerAudioPrefs>;
  reaction: string;
  screenAudioDesired: boolean;
  onSetLayout: (l: CallLayout) => void;
  onWatchStream: (streamKey: string) => void;
  onUnwatchStream: (streamKey: string) => void;
  onSetPrimaryStream: (streamKey: string | null) => void;
  onMinimizeToPip: (streamKey: string) => void;
  onRestorePip?: () => void;
  onSetFocusedCamera: (id: string | null) => void;
  onSetPeerAudio: (id: string, patch: Partial<PeerAudioPrefs>) => void;
  onOpenVolumeModal: (id: string) => void;
  onOpenParticipantMenu: (voice: Voice, point: { x: number; y: number }) => void;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onToggleDeafen: () => void;
  onDisconnect: () => void;
  onStartScreen: (opts?: { withAudio?: boolean; audioOnly?: boolean }) => void;
  onOpenDesktopPicker?: () => void;
  onStopScreen: () => void;
  onChangeScreenAudio: (on: boolean) => void;
  onOpenRadinho: () => void;
  onToggleRadioListen?: () => void;
  onOpenCinema: () => void;
  cinemaActive: boolean;
  cinemaRef: (element: HTMLDivElement | null) => void;
  soundboardOpen: boolean;
  soundboardNode: ReactNode;
  onToggleSoundboard: () => void;
  onRenderMedia: () => void;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const hadNativeFsRef = useRef(false);
  const [modern, setModern] = useState(true);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [expandedFullscreen, setExpandedFullscreen] = useState(false);
  const isFullscreen = nativeFullscreen || expandedFullscreen;
  const [theaterMode, setTheaterMode] = useState(false);
  const [showSelfPreview, setShowSelfPreview] = useState(false);
  const [mirrorHintDismissed, setMirrorHintDismissed] = useState(false);
  const [controlsHidden, setControlsHidden] = useState(false);
  const [transmitOpen, setTransmitOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const syncFs = () => {
      const active = document.fullscreenElement === shellRef.current;
      setNativeFullscreen(active);
      if (active) {
        hadNativeFsRef.current = true;
      } else if (hadNativeFsRef.current) {
        hadNativeFsRef.current = false;
        setExpandedFullscreen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMoreOpen(false); setTransmitOpen(false); }
      if (e.key === 'Escape' && !document.fullscreenElement) setExpandedFullscreen(false);
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (!local.screenOn) {
      setShowSelfPreview(false);
      setMirrorHintDismissed(false);
    }
  }, [local.screenOn]);

  async function toggleFullscreen() {
    const el = shellRef.current;
    if (!el) return;
    if (isFullscreen) {
      setExpandedFullscreen(false);
      hadNativeFsRef.current = false;
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      return;
    }
    setExpandedFullscreen(true);
    try {
      if (el.requestFullscreen) await el.requestFullscreen();
    } catch {
      // In-app expanded fullscreen remains active when native Fullscreen API is unavailable
    }
  }

  async function toggleNativePip(container?: HTMLElement | null) {
    const video = (container || shellRef.current)?.querySelector('.rc-stream-stage video') as HTMLVideoElement | null;
    if (!video || !('requestPictureInPicture' in video)) return;
    if (document.pictureInPictureElement) await document.exitPictureInPicture().catch(() => {});
    else await video.requestPictureInPicture().catch(() => {});
  }

  const cinemaKey = `cinema:${channelId}`;
  const screens = callPeers.filter(v => v.screen);
  const cameras = callPeers.filter(v => v.cam);

  // Build list of streams the user has VOLUNTARILY chosen to watch (excluding one minimized in PiP).
  const watchedEntries: WatchedEntry[] = [];
  for (const key of watchedStreams) {
    if (key === pipStreamKey) continue;
    if (key === cinemaKey && cinemaActive) {
      watchedEntries.push({ kind: 'cinema', streamKey: key });
    } else if (key.startsWith('screen:')) {
      const targetId = key.slice('screen:'.length);
      const voice = screens.find(v => v.userId === targetId);
      if (voice) watchedEntries.push({ kind: 'screen', streamKey: key, voice });
    }
  }

  const supports = (layout: CallLayout) => {
    if (layout === 'screens' || layout === 'focus-screen') return watchedEntries.length > 0;
    if (layout === 'cameras' || layout === 'focus-camera') return cameras.length > 0;
    return true;
  };
  const effectiveLayout: CallLayout = supports(callLayout) ? callLayout : (watchedEntries.length > 0 ? 'mixed' : 'participants');

  const showWatchedOnStage = watchedEntries.length > 0 && (effectiveLayout === 'mixed' || effectiveLayout === 'screens' || effectiveLayout === 'focus-screen');
  const activePrimary = showWatchedOnStage
    ? (primaryStream && watchedEntries.find(e => e.streamKey === primaryStream))
      || (effectiveLayout === 'focus-screen' ? watchedEntries[0] : null)
    : null;

  const focusCamera = cameras.find(v => v.userId === focusedCamera) || cameras[0] || null;
  const isCamFocus = effectiveLayout === 'focus-camera' && !!focusCamera;
  const isFocus = showWatchedOnStage || isCamFocus;
  const anyVisualMedia = showWatchedOnStage || screens.length > 0 || cameras.length > 0 || cinemaActive;

  const personPrefs = (id: string) => audioPrefs[id] || DEFAULT_PREFS;

  const participantTiles = effectiveLayout === 'cameras'
    ? cameras
    : isCamFocus
      ? callPeers.filter(v => v.userId !== focusCamera?.userId)
      : callPeers;

  const showParticipantGrid = effectiveLayout !== 'screens' && (!isFocus || !theaterMode);
  const gridColsClass = !isFocus && participantTiles.length === 1
    ? 'single-tile'
    : !isFocus && participantTiles.length === 2
      ? 'two-tiles'
      : '';

  const closePopovers = () => {
    if (transmitOpen || moreOpen) {
      setTransmitOpen(false);
      setMoreOpen(false);
    }
  };

  function renderWatchedStream(entry: WatchedEntry, compact = false) {
    const viewers = streamViewers[entry.streamKey] || [];
    if (entry.kind === 'cinema') {
      return (
        <div
          key={entry.streamKey}
          className={`rc-stream-stage rc-multistream-tile cin-stage ${compact ? 'is-compact' : ''} ${activePrimary?.streamKey === entry.streamKey ? 'is-primary' : ''}`}
        >
          <div className="rc-cinema-portal-slot" ref={cinemaRef} />
          <div className="rc-multistream-overlay">
            <ViewerBadge viewers={viewers} avatarOf={avatarOf} compact={compact} />
            <div className="rc-multistream-actions">
              {watchedEntries.length > 1 && (
                <button
                  type="button"
                  className="rc-stage-chip"
                  title={activePrimary?.streamKey === entry.streamKey ? 'Voltar para grade' : 'Destacar'}
                  onClick={() => {
                    const nextPrimary = activePrimary?.streamKey === entry.streamKey ? null : entry.streamKey;
                    onSetPrimaryStream(nextPrimary);
                    onSetLayout(nextPrimary ? 'focus-screen' : 'mixed');
                  }}
                >
                  <IcGrid size={13} />
                </button>
              )}
              <button type="button" className="rc-stage-chip" title="Minimizar (PiP)" onClick={() => onMinimizeToPip(entry.streamKey)}>
                <IcPip size={13} />
              </button>
              <button type="button" className="rc-stage-chip is-stop" title="Parar de assistir" onClick={() => onUnwatchStream(entry.streamKey)}>
                <IcClose size={13} />
              </button>
            </div>
          </div>
        </div>
      );
    }

    const v = entry.voice;
    const isSelfScreen = v.userId === userId;
    const stream = local.getScreenStream(v.userId);
    const prefs = personPrefs(v.userId);
    const isPrimary = activePrimary?.streamKey === entry.streamKey;

    return (
      <div
        key={entry.streamKey}
        className={`rc-stream-stage rc-multistream-tile ${compact ? 'is-compact' : ''} ${isPrimary ? 'is-primary' : ''}`}
      >
        <div className="rc-ambient-glow" aria-hidden="true" />
        {isSelfScreen && !showSelfPreview ? (
          <div className="rc-self-screen-guard">
            <span className="rc-guard-icon"><IcScreen size={compact ? 18 : 26} /></span>
            <strong>Sua tela está no ar</strong>
            {!compact && <p>A prévia fica desligada pra não pesar no seu aparelho. Quem assiste vê normal.</p>}
            <button type="button" className="rc-secondary" onClick={() => setShowSelfPreview(true)}>
              Ver prévia
            </button>
          </div>
        ) : stream ? (
          <MediaVideo stream={stream} fit="contain" remoteTrack={local.getVideoTrack(v.userId, 'screen')} />
        ) : (
          <div className="rc-stream-wait">Aguardando transmissão de {v.name}…</div>
        )}

        <div className="rc-stream-topbar">
          <div className="rc-stream-label">
            <span className="rc-live">AO VIVO</span>
            <span className="rc-stream-owner">{isSelfScreen ? 'Sua tela' : v.name}</span>
            <ViewerBadge viewers={viewers} avatarOf={avatarOf} compact />
          </div>

          <div className="rc-stream-top-actions">
            {watchedEntries.length > 1 && (
              <button
                type="button"
                className="rc-stage-chip"
                title={isPrimary ? 'Voltar para grade' : 'Destacar transmissão'}
                onClick={() => {
                  const nextPrimary = isPrimary ? null : entry.streamKey;
                  onSetPrimaryStream(nextPrimary);
                  onSetLayout(nextPrimary ? 'focus-screen' : 'mixed');
                }}
              >
                <IcGrid size={13} /> {!compact && <span className="rc-chip-label">{isPrimary ? 'Grade' : 'Destacar'}</span>}
              </button>
            )}
            {!compact && effectiveLayout !== 'screens' && (
              <button type="button" className="rc-stage-chip" onClick={() => setTheaterMode(t => !t)} title={theaterMode ? 'Mostrar participantes' : 'Modo teatro'}>
                <IcTheater size={13} /> <span className="rc-chip-label">{theaterMode ? 'Faixa' : 'Teatro'}</span>
              </button>
            )}
            <button type="button" className="rc-stage-chip" title="Minimizar (PiP)" onClick={() => onMinimizeToPip(entry.streamKey)}>
              <IcPip size={13} />
            </button>
            <button type="button" className="rc-stage-chip is-stop" title="Parar de assistir" onClick={() => onUnwatchStream(entry.streamKey)}>
              <IcClose size={13} />
            </button>
          </div>
        </div>

        {isSelfScreen && showSelfPreview && !mirrorHintDismissed && !compact && (
          <div className="rc-mirror-hint">
            <span>Ampliar a sua própria tela cria um "espelho infinito" — quem assiste vê normal</span>
            <button type="button" onClick={() => setMirrorHintDismissed(true)} aria-label="Fechar aviso">×</button>
          </div>
        )}

        {!compact && (
          <div className="rc-stream-controls">
            {isSelfScreen && showSelfPreview && (
              <button type="button" className="rc-secondary rc-guard-hide" onClick={() => setShowSelfPreview(false)}>
                Ocultar prévia
              </button>
            )}
            {!isSelfScreen && (
              <div className="rc-stage-vol">
                <button
                  type="button"
                  className="rc-stage-chip"
                  title={prefs.screenMuted || prefs.screenVol <= 0 ? 'Reativar áudio da transmissão' : 'Silenciar transmissão'}
                  aria-label={prefs.screenMuted || prefs.screenVol <= 0 ? `Reativar áudio de ${v.name}` : `Silenciar transmissão de ${v.name}`}
                  onClick={() => onSetPeerAudio(v.userId, { screenMuted: !prefs.screenMuted })}
                >
                  {prefs.screenMuted || prefs.screenVol <= 0 ? <IcVolumeOff size={14} /> : <IcVolume size={14} />}
                </button>
                <input
                  aria-label={`Volume da transmissão de ${v.name}`}
                  type="range"
                  min={0}
                  max={200}
                  value={prefs.screenMuted ? 0 : prefs.screenVol}
                  onChange={e => onSetPeerAudio(v.userId, { screenVol: Number(e.target.value), screenMuted: false })}
                />
                <span>{prefs.screenMuted ? 0 : prefs.screenVol}%</span>
              </div>
            )}
            <StageIcon title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'} active={isFullscreen} onClick={() => void toggleFullscreen()}>
              {isFullscreen ? <IcMinimize size={17} /> : <IcExpand size={17} />}
            </StageIcon>
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={shellRef} className={`rc-call-shell ${isFullscreen ? 'is-fullscreen' : ''} ${theaterMode && isFocus ? 'theater' : ''}`}>
      {modern && anyVisualMedia ? (
        <>
          <MagneticStage
            key={channelId}
            {...{callPeers, userId, local, watchedStreams, pipStreamKey, channelId,
              cinemaActive, cinemaRef, audioPrefs, onSetPeerAudio, onWatchStream,
              onUnwatchStream, onMinimizeToPip, onOpenVolumeModal, closePopovers,
              streamViewers, avatarOf, cosmeticsByUser, onOpenParticipantMenu,
              onRestorePip, showSelfPreview}}
            onSelfPreview={setShowSelfPreview}
            fullscreen={isFullscreen}
            toggleFullscreen={() => void toggleFullscreen()}
            folded={controlsHidden}
            classic={() => setModern(false)}
          />
          {reaction && <div className="rc-reaction-pop" aria-live="polite">{reaction}</div>}
        </>
      ) : <div className={`rc-call-content ${controlsHidden ? 'controls-folded' : ''}`} onClickCapture={closePopovers}>
        {!anyVisualMedia && effectiveLayout === 'mixed' ? (
          <CyberLounge
            peers={callPeers}
            meId={userId}
            avatarOf={avatarOf}
            radioActive={radioPlaying}
            radioListening={radioListening}
            roomRadio={roomRadio}
            onSelectPeer={onOpenVolumeModal}
            onOpenRadinho={onOpenRadinho}
            onToggleRadioListen={onToggleRadioListen}
            onOpenCinema={onOpenCinema}
            cinemaActive={cinemaActive}
          />
        ) : (
          <>
            {showWatchedOnStage && (
              activePrimary ? (
                <div className="rc-multistream-focus">
                  <div className="rc-multistream-main">
                    {renderWatchedStream(activePrimary)}
                  </div>
                  {watchedEntries.length > 1 && (
                    <div className="rc-multistream-side">
                      {watchedEntries
                        .filter(e => e.streamKey !== activePrimary.streamKey)
                        .map(e => renderWatchedStream(e, true))}
                    </div>
                  )}
                </div>
              ) : (
                <div className={`rc-multistream-grid count-${Math.min(watchedEntries.length, 4)}`}>
                  {watchedEntries.map(e => renderWatchedStream(e, watchedEntries.length >= 3))}
                </div>
              )
            )}

            {isCamFocus && focusCamera && (
              <div className="rc-stream-stage rc-focus-stage">
                <div className="rc-ambient-glow" aria-hidden="true" />
                {!personPrefs(focusCamera.userId).videoOff && local.getCamStream(focusCamera.userId)
                  ? <MediaVideo stream={local.getCamStream(focusCamera.userId)!} mirror={focusCamera.userId === userId} remoteTrack={local.getVideoTrack(focusCamera.userId, 'camera')} />
                  : <div className="rc-stream-wait">{personPrefs(focusCamera.userId).videoOff ? `Vídeo de ${focusCamera.name} desativado para você.` : `Câmera de ${focusCamera.name} indisponível.`}</div>}
                <div className="rc-stream-label">
                  {focusCamera.userId === userId ? 'Sua câmera tá ligada' : `Câmera de ${focusCamera.name}`}
                </div>
                <div className="rc-stream-top-actions">
                  <button type="button" className="rc-stage-chip" onClick={() => { onSetLayout('mixed'); setTheaterMode(false); }}>
                    <IcGrid size={14} /> Grade
                  </button>
                  <button type="button" className="rc-stage-chip" onClick={() => setTheaterMode(t => !t)}>
                    <IcTheater size={14} /> {theaterMode ? 'Mostrar faixa' : 'Teatro'}
                  </button>
                </div>
                <div className="rc-stream-controls">
                  {'pictureInPictureEnabled' in document && (
                    <StageIcon title="Mini janela (PiP)" onClick={() => void toggleNativePip()}>
                      <IcPip size={16} />
                    </StageIcon>
                  )}
                  <StageIcon title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'} active={isFullscreen} onClick={() => void toggleFullscreen()}>
                    {isFullscreen ? <IcMinimize size={17} /> : <IcExpand size={17} />}
                  </StageIcon>
                </div>
              </div>
            )}

            {isFocus && effectiveLayout !== 'screens' && (
              <div className="rc-strip-divider">
                <button
                  type="button"
                  className="rc-strip-toggle"
                  onClick={() => setTheaterMode(t => !t)}
                  title={theaterMode ? 'Mostrar participantes' : 'Recolher participantes'}
                >
                  <IcChevronDown size={14} className={theaterMode ? 'flipped' : ''} />
                </button>
              </div>
            )}

            {showParticipantGrid && (
              <div className={`rc-video-grid rc-layout-${isFocus ? 'strip' : effectiveLayout} ${isFocus ? 'with-stream' : gridColsClass}`}>
                {/* Available Cinex card in the participants grid when cinema is active & NOT watched */}
                {cinemaActive && effectiveLayout !== 'cameras' && !watchedStreams.includes(cinemaKey) && (
                  <div
                    className="rc-video-tile rc-available-stream-tile"
                    onClick={() => onWatchStream(cinemaKey)}
                  >
                    <div className="rc-video-avatar">
                      <img src="/cinex.webp" alt="Cinex" className="rc-cinex-tile-img" width={isFocus ? 46 : 72} height={isFocus ? 46 : 72} />
                    </div>
                    <div className="rc-tile-label">
                      <span>Cinex · Cineminha</span>
                    </div>
                    <div className="rc-tile-live-row">
                      <ViewerBadge viewers={streamViewers[cinemaKey] || []} avatarOf={avatarOf} compact />
                      <button
                        type="button"
                        className="rc-tile-live"
                        onClick={e => { e.stopPropagation(); onWatchStream(cinemaKey); }}
                      >
                        <span className="rc-live">AO VIVO</span> Assistir
                      </button>
                    </div>
                  </div>
                )}

                {participantTiles.map(v => {
                  const pPrefs = personPrefs(v.userId);
                  const cam = pPrefs.videoOff ? null : local.getCamStream(v.userId);
                  const streamKey = `screen:${v.userId}`;
                  const isWatchingScreen = watchedStreams.includes(streamKey);
                  const viewers = streamViewers[streamKey] || [];
                  return (
                    <div
                      className={`rc-video-tile ${v.speaking ? 'speaking' : ''}`}
                      key={v.userId}
                      onClick={() => {
                        // Clicking a participant NEVER auto-opens their live stream; only focuses camera if camera is active.
                        if (v.cam && !pPrefs.videoOff) { onSetFocusedCamera(v.userId); onSetLayout('focus-camera'); setTheaterMode(false); }
                      }}
                      onContextMenu={event => { event.preventDefault(); onOpenParticipantMenu(v, { x: event.clientX, y: event.clientY }); }}
                    >
                      {v.cam && cam && !pPrefs.videoOff ? (
                        <MediaVideo stream={cam} mirror={v.userId === userId} remoteTrack={local.getVideoTrack(v.userId, 'camera')} />
                      ) : (
                        <div className="rc-video-avatar">
                          <AvatarWithCosmetics
                            avatar={avatarOf(v.avatar, v.name)}
                            name={v.name}
                            size={isFocus ? 48 : 78}
                            speaking={v.speaking}
                            cosmetics={cosmeticsByUser?.[v.userId]}
                          />
                        </div>
                      )}
                      {v.userId === userId && v.cam && <div className="rc-self-cam-pill">Sua câmera tá ligada</div>}
                      <div className="rc-tile-label">
                        <span title={v.name}><StyledDisplayName name={v.name} cosmetics={cosmeticsByUser?.[v.userId]} />{v.userId === userId ? ' (você)' : ''}</span>
                        {(!v.mic || v.deafened) && <IcMicOff size={17} />}
                        {v.deafened && <IcHeadphonesOff size={17} />}
                      </div>

                      {v.screen && (
                        <div className="rc-tile-live-row" onClick={e => e.stopPropagation()}>
                          <ViewerBadge viewers={viewers} avatarOf={avatarOf} compact />
                          <button
                            type="button"
                            className={`rc-tile-live ${isWatchingScreen ? 'is-watching' : ''}`}
                            onClick={() => isWatchingScreen ? onUnwatchStream(streamKey) : onWatchStream(streamKey)}
                          >
                            <span className="rc-live">AO VIVO</span> {isWatchingScreen ? 'Parar' : 'Assistir'}
                          </button>
                        </div>
                      )}

                      {v.cam && (
                        <button
                          type="button"
                          className="rc-tile-live rc-camera-focus"
                          onClick={e => { e.stopPropagation(); onSetFocusedCamera(v.userId); onSetLayout('focus-camera'); setTheaterMode(false); }}
                        >
                          Destacar
                        </button>
                      )}

                      {v.userId !== userId && (
                        <button className="rc-tile-volume" aria-label={`Volume de ${v.name}`} onClick={e => { e.stopPropagation(); onOpenVolumeModal(v.userId); }}>
                          <IcVolume size={15} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
        {!callPeers.length && <p className="rc-muted">Conectando à chamada…</p>}
        {reaction && <div className="rc-reaction-pop" aria-live="polite">{reaction}</div>}
      </div>}
      {!modern && <button className="mg-return" onClick={()=>{setModern(true);setTheaterMode(false);setMoreOpen(false)}}>Voltar ao layout magnético</button>}

      {/* Unified Stage Control Bar */}
      <div className={`rc-floating-call ${controlsHidden ? 'is-hidden' : ''}`}>
        {transmitOpen && (
          <TransmitMenu
            quality={local.quality}
            focus={local.screenFocus}
            screenOn={local.screenOn}
            screenAudio={screenAudioDesired}
            onChangeQuality={(q: Quality) => { local.setQuality(q); onRenderMedia(); }}
            onChangeFocus={(f: ScreenFocus) => { local.setScreenFocus(f); onRenderMedia(); }}
            onChangeScreenAudio={onChangeScreenAudio}
            onStart={onStartScreen}
            onStop={onStopScreen}
            onClose={() => setTransmitOpen(false)}
          />
        )}
        {soundboardOpen && <div className="rc-stage-sb">{soundboardNode}</div>}
        {moreOpen && (
          <section className="rc-call-menu" role="dialog" aria-label="Opções da chamada">
            {modern&&anyVisualMedia?<button className="mg-classic" onClick={()=>{setModern(false);setMoreOpen(false)}}>Ver layout anterior</button>:<><strong>Visualização</strong>
            <div className="rc-layout-picker" role="group" aria-label="Layout da chamada">
              {([
                ['mixed', 'Grade'],
                ['screens', 'Só telas'],
                ['cameras', 'Só câmeras'],
                ['focus-screen', 'Destacar tela'],
                ['focus-camera', 'Destacar câmera'],
                ['participants', 'Participantes'],
              ] as [CallLayout, string][]).map(([layout, label]) => (
                <button
                  key={layout}
                  type="button"
                  aria-pressed={effectiveLayout === layout}
                  disabled={!supports(layout)}
                  className={effectiveLayout === layout ? 'selected' : ''}
                  onClick={() => {
                    setTheaterMode(false);
                    if (layout !== 'focus-screen') onSetPrimaryStream(null);
                    else if (!primaryStream && watchedEntries[0]) onSetPrimaryStream(watchedEntries[0].streamKey);
                    onSetLayout(layout);
                    setMoreOpen(false);
                  }}
                >
                  <LayoutPreview layout={layout} />{label}
                </button>
              ))}
            </div>
          </>}
          </section>
        )}

        <button type="button" className="rc-call-grip" aria-expanded={!controlsHidden}
          title={controlsHidden ? 'Mostrar controles da chamada' : 'Esconder controles'}
          aria-label={controlsHidden ? 'Mostrar controles da chamada' : 'Esconder controles'}
          onClick={() => {
            closePopovers();
            if (soundboardOpen) onToggleSoundboard();
            setControlsHidden(hidden => !hidden);
          }}><span /></button>
        <footer className="rc-call-controls" aria-label="Controles da chamada">
          <StageIcon title={local.micOn ? 'Mutar microfone' : 'Ativar microfone'} disabled={deafened} active={!local.micOn} onClick={onToggleMic}>
            {local.micOn ? <IcMic size={19} /> : <IcMicOff size={19} />}
          </StageIcon>
          <StageIcon title={deafened ? 'Reativar áudio' : 'Ensurdecer'} active={deafened} onClick={onToggleDeafen}>
            {deafened ? <IcHeadphonesOff size={19} /> : <IcHeadphones size={19} />}
          </StageIcon>
          <StageIcon title={local.camOn ? 'Desligar câmera' : 'Ligar câmera'} active={local.camOn} onClick={onToggleCam}>
            <IcCam size={19} />
          </StageIcon>
          <StageIcon title={local.screenOn ? 'Parar compartilhamento' : 'Transmitir tela'} active={local.screenOn || transmitOpen} onClick={() => { if (window.resenhaDesktop?.isDesktop && !local.screenOn && onOpenDesktopPicker) { onOpenDesktopPicker(); setTransmitOpen(false); setMoreOpen(false); } else { setTransmitOpen(o => !o); setMoreOpen(false); } }}>
            <IcScreen size={19} />
          </StageIcon>
          <StageIcon title="Efeitos sonoros" active={soundboardOpen} onClick={() => { onToggleSoundboard(); setTransmitOpen(false); setMoreOpen(false); }}>
            <IcSoundpad size={19} />
          </StageIcon>
          {anyVisualMedia && (
            <StageIcon title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'} active={isFullscreen} onClick={() => void toggleFullscreen()}>
              {isFullscreen ? <IcMinimize size={19} /> : <IcExpand size={19} />}
            </StageIcon>
          )}
          <StageIcon title="Mais opções da chamada" active={moreOpen} onClick={() => { setMoreOpen(o => !o); setTransmitOpen(false); }}>
            <IcMore size={19} />
          </StageIcon>
          <span className="rc-call-leave">
            <StageIcon title="Desconectar" danger onClick={onDisconnect}>
              <IcPhoneOff size={19} />
            </StageIcon>
          </span>
        </footer>
      </div>
    </div>
  );
});
