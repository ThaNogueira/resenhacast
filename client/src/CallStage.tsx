import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Avatar, MediaVideo, DEFAULT_PREFS, type PeerAudioPrefs } from './components';
import type { RadioState, Voice } from './community';
import {
  IcCam, IcChevronDown, IcExpand, IcGrid, IcHeadphones, IcHeadphonesOff, IcMic, IcMicOff,
  IcMinimize, IcMore, IcPhoneOff, IcPip, IcScreen, IcSoundpad, IcTheater,
  IcVolume,
} from './icons';
import { QUALITIES, type MediaRoom, type Quality, type ScreenFocus } from './livekit';
import { CyberLounge } from './CyberLounge';
import { TransmitMenu } from './TransmitMenu';

export type CallLayout = 'cameras' | 'screens' | 'mixed' | 'focus-screen' | 'focus-camera' | 'participants';
type CallTile = { kind: 'camera' | 'screen'; voice: Voice };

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

export function CallStage({
  callPeers,
  userId,
  local,
  avatarOf,
  deafened,
  radioPlaying,
  roomRadio,
  callLayout,
  watching,
  focusedCamera,
  audioPrefs,
  reaction,
  screenAudioDesired,
  onSetLayout,
  onSetWatching,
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
  onOpenCinema,
  cinemaActive, cinemaFocused, cinemaRef,
  soundboardOpen,
  soundboardNode,
  onToggleSoundboard,
  onRenderMedia,
}: {
  callPeers: Voice[];
  userId: string;
  local: MediaRoom;
  avatarOf: (value: string, name: string) => string;
  deafened: boolean;
  radioPlaying: boolean;
  roomRadio: RadioState | null;
  callLayout: CallLayout;
  watching: string | null;
  focusedCamera: string | null;
  audioPrefs: Record<string, PeerAudioPrefs>;
  reaction: string;
  screenAudioDesired: boolean;
  onSetLayout: (l: CallLayout) => void;
  onSetWatching: (id: string | null) => void;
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
  onOpenCinema: () => void;
  cinemaActive: boolean;
  cinemaFocused: boolean;
  cinemaRef: (element: HTMLDivElement | null) => void;
  soundboardOpen: boolean;
  soundboardNode: ReactNode;
  onToggleSoundboard: () => void;
  onRenderMedia: () => void;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const hadNativeFsRef = useRef(false);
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
      if (e.key === 'Escape' && !document.fullscreenElement) setExpandedFullscreen(false);
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  // Reset self-screen preview guard whenever screen share stops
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

  async function togglePip() {
    const video = shellRef.current?.querySelector('.rc-focus-stage video') as HTMLVideoElement | null;
    if (!video || !('requestPictureInPicture' in video)) return;
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else await video.requestPictureInPicture();
  }

  const screens = callPeers.filter(v => v.screen);
  const cameras = callPeers.filter(v => v.cam);
  const anyVisualMedia = screens.length > 0 || cameras.length > 0;
  const focusScreen = screens.find(v => v.userId === watching) || screens[0] || null;
  const focusCamera = cameras.find(v => v.userId === focusedCamera) || cameras[0] || null;
  const isFocus = cinemaFocused || (callLayout === 'focus-screen' && !!focusScreen) || (callLayout === 'focus-camera' && !!focusCamera);

  const layoutTiles: CallTile[] = cinemaFocused
    ? [...screens.map(voice => ({ kind: 'screen' as const, voice })), ...callPeers.map(voice => ({ kind: 'camera' as const, voice }))]
    : callLayout === 'screens'
    ? screens.map(voice => ({ kind: 'screen', voice }))
    : callLayout === 'mixed'
      ? [...screens.map(voice => ({ kind: 'screen' as const, voice })), ...callPeers.filter(v => !v.screen).map(voice => ({ kind: 'camera' as const, voice }))]
      : callLayout === 'focus-screen'
        ? [...screens.filter(v => v.userId !== focusScreen?.userId).map(voice => ({ kind: 'screen' as const, voice })), ...callPeers.map(voice => ({ kind: 'camera' as const, voice }))]
        : callLayout === 'focus-camera'
          ? [...screens.map(voice => ({ kind: 'screen' as const, voice })), ...callPeers.filter(v => v.userId !== focusCamera?.userId).map(voice => ({ kind: 'camera' as const, voice }))]
          : callPeers.map(voice => ({ kind: 'camera', voice }));

  const personPrefs = (id: string) => audioPrefs[id] || DEFAULT_PREFS;
  const gridColsClass = !isFocus && layoutTiles.length === 1 ? 'single-tile' : !isFocus && layoutTiles.length === 2 ? 'two-tiles' : '';

  const closePopovers = () => {
    if (transmitOpen || moreOpen) {
      setTransmitOpen(false);
      setMoreOpen(false);
    }
  };

  return (
    <div ref={shellRef} className={`rc-call-shell ${isFullscreen ? 'is-fullscreen' : ''} ${theaterMode && isFocus ? 'theater' : ''}`}>
      <div className="rc-call-content" onClickCapture={closePopovers}>
        {!anyVisualMedia && !cinemaFocused ? (
          <CyberLounge
            peers={callPeers}
            meId={userId}
            avatarOf={avatarOf}
            radioActive={radioPlaying}
            roomRadio={roomRadio}
            onSelectPeer={onOpenVolumeModal}
            onOpenRadinho={onOpenRadinho}
            onOpenCinema={onOpenCinema}
            cinemaActive={cinemaActive}
          />
        ) : (
          <>
            {cinemaFocused && <div className="rc-stream-stage rc-focus-stage cin-stage" ref={cinemaRef} />}
            {!cinemaFocused && callLayout === 'focus-screen' && focusScreen && (() => {
              const isSelfScreen = focusScreen.userId === userId;
              const stream = local.getScreenStream(focusScreen.userId);
              const prefs = personPrefs(focusScreen.userId);
              return (
                <div className="rc-stream-stage rc-focus-stage">
                  <div className="rc-ambient-glow" aria-hidden="true" />
                  {isSelfScreen && !showSelfPreview ? (
                    <div className="rc-self-screen-guard">
                      <span className="rc-guard-icon"><IcScreen size={26} /></span>
                      <strong>Sua tela está no ar</strong>
                      <p>A prévia fica desligada pra não pesar no seu aparelho. Quem assiste vê normal.</p>
                      <button type="button" className="rc-secondary" onClick={() => setShowSelfPreview(true)}>
                        Ver prévia
                      </button>
                    </div>
                  ) : stream ? (
                    <MediaVideo stream={stream} fit="contain" remoteTrack={local.getVideoTrack(focusScreen.userId, 'screen')} />
                  ) : (
                    <div className="rc-stream-wait">Aguardando transmissão de {focusScreen.name}…</div>
                  )}

                  <div className="rc-stream-label">
                    <span className="rc-live">AO VIVO</span>
                    <span>{isSelfScreen ? 'Sua tela' : `Tela de ${focusScreen.name}`}</span>
                  </div>

                  <div className="rc-stream-top-actions">
                    <button type="button" className="rc-stage-chip" onClick={() => { onSetLayout('mixed'); setTheaterMode(false); }} title="Voltar para grade">
                      <IcGrid size={14} /> Grade
                    </button>
                    <button type="button" className="rc-stage-chip" onClick={() => setTheaterMode(t => !t)} title={theaterMode ? 'Mostrar participantes' : 'Modo teatro'}>
                      <IcTheater size={14} /> {theaterMode ? 'Mostrar faixa' : 'Teatro'}
                    </button>
                  </div>

                  {isSelfScreen && showSelfPreview && !mirrorHintDismissed && (
                    <div className="rc-mirror-hint">
                      <span>Ampliar a sua própria tela cria um "espelho infinito" na transmissão — quem assiste vê normal</span>
                      <button type="button" onClick={() => setMirrorHintDismissed(true)} aria-label="Fechar aviso">×</button>
                    </div>
                  )}

                  <div className="rc-stream-controls">
                    {isSelfScreen && showSelfPreview && (
                      <button type="button" className="rc-secondary rc-guard-hide" onClick={() => setShowSelfPreview(false)}>
                        Ocultar prévia
                      </button>
                    )}
                    {!isSelfScreen && (
                      <label className="rc-stage-vol">
                        <IcVolume size={14} />
                        <input
                          aria-label="Volume da transmissão em destaque"
                          type="range"
                          min={0}
                          max={100}
                          value={prefs.screenVol}
                          onChange={e => onSetPeerAudio(focusScreen.userId, { screenVol: Number(e.target.value) })}
                        />
                        <span>{prefs.screenVol}%</span>
                      </label>
                    )}
                    {'pictureInPictureEnabled' in document && stream && (
                      <StageIcon title="Mini janela (PiP)" onClick={() => void togglePip()}>
                        <IcPip size={16} />
                      </StageIcon>
                    )}
                    <StageIcon title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'} active={isFullscreen} onClick={() => void toggleFullscreen()}>
                      {isFullscreen ? <IcMinimize size={17} /> : <IcExpand size={17} />}
                    </StageIcon>
                  </div>
                </div>
              );
            })()}

            {!cinemaFocused && callLayout === 'focus-camera' && focusCamera && (
              <div className="rc-stream-stage rc-focus-stage">
                <div className="rc-ambient-glow" aria-hidden="true" />
                {local.getCamStream(focusCamera.userId)
                  ? <MediaVideo stream={local.getCamStream(focusCamera.userId)!} mirror={focusCamera.userId === userId} remoteTrack={local.getVideoTrack(focusCamera.userId, 'camera')} />
                  : <div className="rc-stream-wait">Câmera de {focusCamera.name} indisponível.</div>}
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
                    <StageIcon title="Mini janela (PiP)" onClick={() => void togglePip()}>
                      <IcPip size={16} />
                    </StageIcon>
                  )}
                  <StageIcon title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'} active={isFullscreen} onClick={() => void toggleFullscreen()}>
                    {isFullscreen ? <IcMinimize size={17} /> : <IcExpand size={17} />}
                  </StageIcon>
                </div>
              </div>
            )}

            {isFocus && (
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

            {(!isFocus || !theaterMode) && (
              <div className={`rc-video-grid rc-layout-${callLayout} ${isFocus ? 'with-stream' : gridColsClass}`}>
                {layoutTiles.map(item => {
                  const v = item.voice;
                  const screen = item.kind === 'screen';
                  const cam = local.getCamStream(v.userId);
                  const shared = local.getScreenStream(v.userId);
                  const isSelfScreen = screen && v.userId === userId;
                  return (
                    <div
                      className={`rc-video-tile ${screen ? 'rc-screen-tile' : ''} ${v.speaking ? 'speaking' : ''}`}
                      key={`${item.kind}-${v.userId}`}
                      onClick={() => {
                        if (screen) { onSetWatching(v.userId); onSetLayout('focus-screen'); setTheaterMode(false); }
                        else if (v.cam) { onSetFocusedCamera(v.userId); onSetLayout('focus-camera'); setTheaterMode(false); }
                      }}
                      onContextMenu={event => { event.preventDefault(); onOpenParticipantMenu(v, { x: event.clientX, y: event.clientY }); }}
                    >
                      {isSelfScreen && !showSelfPreview ? (
                        <div className="rc-self-screen-guard compact" onClick={e => e.stopPropagation()}>
                          <IcScreen size={20} />
                          <strong>Sua tela está no ar</strong>
                          <button type="button" className="rc-secondary" onClick={() => { onSetWatching(v.userId); onSetLayout('focus-screen'); setShowSelfPreview(true); }}>
                            Ver prévia
                          </button>
                        </div>
                      ) : screen && shared ? (
                        <MediaVideo stream={shared} fit="contain" remoteTrack={local.getVideoTrack(v.userId, 'screen')} />
                      ) : v.cam && cam ? (
                        <MediaVideo stream={cam} mirror={v.userId === userId} remoteTrack={local.getVideoTrack(v.userId, 'camera')} />
                      ) : (
                        <div className="rc-video-avatar">
                          <Avatar avatar={avatarOf(v.avatar, v.name)} size={isFocus ? 48 : 78} speaking={v.speaking} />
                        </div>
                      )}
                      {v.userId === userId && v.cam && !screen && <div className="rc-self-cam-pill">Sua câmera tá ligada</div>}
                      <div className="rc-tile-label">
                        <span>{screen ? 'Tela de ' : ''}{v.name}{v.userId === userId ? ' (você)' : ''}</span>
                        {!screen && (v.deafened ? <IcHeadphonesOff size={13} /> : !v.mic ? <IcMicOff size={13} /> : null)}
                      </div>
                      {v.screen && !screen && (
                        <button className="rc-tile-live" onClick={e => { e.stopPropagation(); onSetWatching(v.userId); onSetLayout('focus-screen'); }}>
                          <span className="rc-live">AO VIVO</span> Assistir
                        </button>
                      )}
                      {!screen && v.cam && (
                        <button className="rc-tile-live rc-camera-focus" onClick={e => { e.stopPropagation(); onSetFocusedCamera(v.userId); onSetLayout('focus-camera'); }}>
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
      </div>

      {/* Unified Stage Control Bar (works smoothly inside Fullscreen too!) */}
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
            <strong>Visualização</strong>
            <div className="rc-layout-picker" role="group" aria-label="Layout da chamada">
              {([['mixed', 'Grade'], ['screens', 'Só telas'], ['cameras', 'Só câmeras'], ['focus-screen', 'Destacar tela'], ['focus-camera', 'Destacar câmera'], ['participants', 'Participantes']] as [CallLayout, string][]).map(([layout, label]) => (
                <button key={layout} className={!cinemaFocused && callLayout === layout ? 'selected' : ''} onClick={() => { onSetLayout(layout); setMoreOpen(false); }}>
                  {label}
                </button>
              ))}
            </div>
            <label>Qualidade da próxima transmissão
              <select aria-label="Qualidade da próxima transmissão" value={local.quality} onChange={e => { local.setQuality(e.target.value as Quality); onRenderMedia(); }}>
                {Object.entries(QUALITIES).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
              </select>
            </label>
            <small>Escolha antes de compartilhar a tela.</small>
            <button className="rc-secondary" onClick={async () => {
              setMoreOpen(false);
              if (isFullscreen) await toggleFullscreen();
              onOpenCinema();
            }}>{cinemaActive ? 'Cineminha · Ao vivo' : 'Cineminha'}</button>
          </section>
        )}

        <footer className="rc-call-controls" aria-label="Controles da chamada">
          <StageIcon title={local.micOn ? 'Mutar microfone' : 'Ativar microfone'} disabled={deafened} active={!local.micOn} onClick={onToggleMic}>
            {local.micOn ? <IcMic size={19} /> : <IcMicOff size={19} />}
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
          <StageIcon title={deafened ? 'Reativar áudio' : 'Ensurdecer'} active={deafened} onClick={onToggleDeafen}>
            {deafened ? <IcHeadphonesOff size={19} /> : <IcHeadphones size={19} />}
          </StageIcon>
          <StageIcon title="Mais opções da chamada" active={moreOpen} onClick={() => { setMoreOpen(o => !o); setTransmitOpen(false); }}>
            <IcMore size={19} />
          </StageIcon>
          <span className="rc-call-leave">
            <StageIcon title="Desconectar" danger onClick={onDisconnect}>
              <IcPhoneOff size={19} />
            </StageIcon>
          </span>
          <button type="button" className="rc-call-controls-hide" title="Esconder controles" aria-label="Esconder controles" onClick={() => { closePopovers(); setControlsHidden(true); }}>
            ⌄
          </button>
        </footer>
        <button type="button" className="rc-call-controls-show" aria-label="Mostrar controles da chamada" onClick={() => setControlsHidden(false)}>
          ⌃ Mostrar controles
        </button>
      </div>
    </div>
  );
}
