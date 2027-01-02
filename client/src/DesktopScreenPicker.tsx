import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DesktopScreenSource } from './vite-env';
import type { Quality, ScreenFocus } from './livekit';
import { IcCheck, IcClose, IcRefresh, IcScreen, IcVolume } from './icons';

type ResKey = '720' | '1080' | '1440' | 'native';

function parseQuality(q: Quality): { res: ResKey; fps: 30 | 60 } {
  const [r, f] = q.split('-');
  const res: ResKey = r === '1080' || r === '1440' || r === 'native' ? r : '720';
  return { res, fps: f === '60' ? 60 : 30 };
}

export function DesktopScreenPicker({
  quality,
  focus,
  screenVolume,
  onChangeQuality,
  onChangeFocus,
  onChangeScreenVolume,
  onShare,
  onClose,
}: {
  quality: Quality;
  focus: ScreenFocus;
  screenAudio?: boolean;
  screenVolume: number;
  onChangeQuality: (q: Quality) => void;
  onChangeFocus: (f: ScreenFocus) => void;
  onChangeScreenAudio?: (on: boolean) => void;
  onChangeScreenVolume: (vol: number) => void;
  onShare: (opts: {
    captureMode?: 'standard' | 'wgc' | 'dxgi';
    screenCodec?: 'auto' | 'vp8' | 'vp9';
    sourceId: string;
    withAudio: boolean;
    audioVolume: number;
    audioMode?: 'no-comms' | 'app' | 'system';
    audioTargetSourceId?: string;
  }) => void;
  onClose: () => void;
}) {
  const [sources, setSources] = useState<DesktopScreenSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'window' | 'screen'>('window');
  const [selectedId, setSelectedId] = useState('');
  const [codec, setCodec] = useState<'auto' | 'vp8' | 'vp9'>('auto');
  const [directSource, setDirectSource] = useState('');
  const [windowMode, setWindowMode] = useState<'auto' | 'standard' | 'wgc'>('auto');
  // Window defaults to isolated window audio ON; full screen defaults to audio OFF.
  const [windowAudioOn, setWindowAudioOn] = useState(true);
  const [screenAudioOn, setScreenAudioOn] = useState(false);
  const [screenAudioMode, setScreenAudioMode] = useState<'no-comms' | 'app' | 'system'>('no-comms');
  const [screenAudioTargetId, setScreenAudioTargetId] = useState('');

  const parsed = parseQuality(quality);
  const supportsNative = window.resenhaDesktop?.windowVideo?.direct &&
    (parsed.res === '1080' || parsed.res === '720');
  const canDuplicate = supportsNative && tab === 'screen' &&
    sources.find(s => s.id === selectedId)?.directHeight === Number(parsed.res);
  const audioEnabled = tab === 'window' ? windowAudioOn : screenAudioOn;

  const windowSources = useMemo(
    () => sources.filter(s => s.kind === 'window'),
    [sources],
  );

  const nonDiscordWindows = useMemo(
    () => windowSources.filter(s => !/discord/i.test(s.name)),
    [windowSources],
  );

  function toggleAudio(next: boolean) {
    if (tab === 'window') setWindowAudioOn(next);
    else setScreenAudioOn(next);
  }

  async function loadSources() {
    if (!window.resenhaDesktop) return;
    setDirectSource('');
    setLoading(true);
    try {
      const list = await window.resenhaDesktop.getScreenSources();
      setSources(list);
      const windows = list.filter(s => s.kind === 'window');
      const screens = list.filter(s => s.kind === 'screen');
      if (tab === 'window' && windows.length === 0 && screens.length > 0) {
        setTab('screen');
        setSelectedId(screens[0].id);
      } else {
        setSelectedId(prev => (prev && list.some(s => s.id === prev) ? prev : (windows[0] || screens[0])?.id || ''));
      }
      const preferredAudioApp = windows.find(s => !/discord/i.test(s.name)) || windows[0];
      setScreenAudioTargetId(prev => (prev && windows.some(w => w.id === prev) ? prev : preferredAudioApp?.id || ''));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSources();
  }, []);

  // An explicit display choice only applies to this monitor and preset.
  useEffect(() => { setDirectSource(''); }, [tab, selectedId, quality]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const filtered = useMemo(
    () => sources.filter(s => s.kind === tab),
    [sources, tab],
  );

  useEffect(() => {
    if (filtered.length > 0 && !filtered.some(s => s.id === selectedId)) {
      setSelectedId(filtered[0].id);
    }
  }, [filtered, selectedId]);

  const volPct = Math.max(0, Math.min(200, screenVolume));
  const sliderFill = Math.round((volPct / 200) * 100);

  function emitShare(targetId: string) {
    if (!targetId) return;
    const isScreen = targetId.startsWith('screen:');
    onShare({
      screenCodec: codec,
      captureMode: isScreen
        ? canDuplicate && directSource === targetId && targetId === selectedId ? 'dxgi' : 'standard'
        : supportsNative && windowMode !== 'auto' ? windowMode : undefined,
      sourceId: targetId,
      withAudio: audioEnabled,
      audioVolume: volPct,
      audioMode: isScreen ? screenAudioMode : undefined,
      audioTargetSourceId: isScreen && screenAudioMode === 'app' ? screenAudioTargetId : undefined,
    });
  }

  return createPortal(
    <div className="rc-overlay rc-desktop-picker-backdrop" onClick={onClose}>
      <section
        className="rc-dialog rc-desktop-picker"
        role="dialog"
        aria-modal="true"
        aria-label="Transmitir tela ou janela"
        onClick={e => e.stopPropagation()}
      >
        <header className="rc-dp-head">
          <div className="rc-dp-title">
            <span className="rc-dp-badge-ico"><IcScreen size={20} /></span>
            <div>
              <h2>Compartilhar tela</h2>
              <small>Para jogos em tela cheia exclusiva, use Telas inteiras e isole o áudio do jogo</small>
            </div>
          </div>
          <div className="rc-dp-head-actions">
            <button type="button" className="rc-dp-icon-btn" title="Atualizar lista" aria-label="Atualizar lista" onClick={() => void loadSources()}>
              <IcRefresh size={16} />
            </button>
            <button type="button" className="rc-dp-icon-btn" title="Fechar" aria-label="Fechar" onClick={onClose}>
              <IcClose size={17} />
            </button>
          </div>
        </header>

        <div className="rc-dp-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'window'}
            className={tab === 'window' ? 'active' : ''}
            onClick={() => setTab('window')}
          >
            <span>Janelas</span>
            <b>{windowSources.length}</b>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'screen'}
            className={tab === 'screen' ? 'active' : ''}
            onClick={() => setTab('screen')}
          >
            <span>Telas inteiras</span>
            <b>{sources.filter(s => s.kind === 'screen').length}</b>
          </button>
        </div>

        <div className="rc-dp-grid">
          {loading ? (
            <div className="rc-dp-empty">Carregando janelas e telas disponíveis…</div>
          ) : filtered.length === 0 ? (
            <div className="rc-dp-empty">Nenhuma fonte disponível nesta aba.</div>
          ) : (
            filtered.map(src => {
              const isSelected = selectedId === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  className={`rc-dp-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => setSelectedId(src.id)}
                  onDoubleClick={() => emitShare(src.id)}
                >
                  <div className="rc-dp-thumb">
                    <img src={src.thumbnail} alt={src.name} />
                    {isSelected && (
                      <span className="rc-dp-check" aria-hidden="true">
                        <IcCheck size={14} />
                      </span>
                    )}
                  </div>
                  <span className="rc-dp-label">
                    {src.appIcon && <img src={src.appIcon} alt="" className="rc-dp-appicon" />}
                    <span>{src.name}</span>
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="rc-dp-options">
          <div className="rc-dp-opt-group">
            <span>Resolução</span>
            <div className="rc-pill-row four rc-dp-seg">
              {(['720', '1080', '1440', 'native'] as ResKey[]).map(r => (
                <button
                  key={r}
                  type="button"
                  className={parsed.res === r ? 'active' : ''}
                  onClick={() => onChangeQuality(`${r}-${parsed.fps}` as Quality)}
                >
                  {r === 'native' ? 'Nativa' : `${r}p`}
                </button>
              ))}
            </div>
          </div>

          <div className="rc-dp-opt-group">
            <span>Taxa de quadros</span>
            <div className="rc-pill-row two rc-dp-seg">
              {([30, 60] as const).map(fps => (
                <button
                  key={fps}
                  type="button"
                  className={parsed.fps === fps ? 'active' : ''}
                  onClick={() => onChangeQuality(`${parsed.res}-${fps}` as Quality)}
                >
                  {fps} FPS
                </button>
              ))}
            </div>
          </div>

          <div className="rc-dp-opt-group">
            <span>Prioridade</span>
            <div className="rc-pill-row two rc-dp-seg">
              <button
                type="button"
                className={focus === 'detail' ? 'active' : ''}
                onClick={() => onChangeFocus('detail')}
              >
                Nitidez
              </button>
              <button
                type="button"
                className={focus !== 'detail' ? 'active' : ''}
                onClick={() => onChangeFocus('motion')}
              >
                Fluidez
              </button>
            </div>
          </div>
        </div>

        <details className="rc-dp-advanced">
          <summary>Captura e codec · {codec === 'auto' ? 'Automático' : codec.toUpperCase()}{canDuplicate && directSource === selectedId ? ' · DXGI' : ''}</summary>
          <div className="rc-dp-tuning">
            <label>Codec de vídeo
              <select value={codec} onChange={e => setCodec(e.target.value as typeof codec)}>
                <option value="auto">Automático (recomendado)</option>
                <option value="vp9">VP9 · reserva VP8</option>
                <option value="vp8">VP8</option>
              </select>
            </label>
            {supportsNative && tab === 'window' && <label>Captura da janela
              <select value={windowMode} onChange={e => setWindowMode(e.target.value as typeof windowMode)}>
                <option value="auto">Automática</option>
                <option value="standard">Padrão do navegador</option>
                <option value="wgc">Nativa do Windows (WGC)</option>
              </select>
            </label>}
            {canDuplicate && <label className="rc-dp-direct">
              <input type="checkbox" checked={directSource === selectedId}
                onChange={e => setDirectSource(e.target.checked ? selectedId : '')} />
              Baixa latência do mouse · DXGI experimental
            </label>}
          </div>
          <small className="rc-toggle-sub">
            {tab === 'screen' && window.resenhaDesktop?.windowVideo?.direct &&
              (canDuplicate ? 'DXGI transmite o monitor inteiro e pode omitir o ponteiro. ' :
                'DXGI exige que a resolução da live e do monitor sejam iguais em 720p ou 1080p. ')}
            {codec === 'auto' ? 'O modo automático prioriza H.264 com aceleração de hardware.' :
              'Sem H.264, o uso de CPU pode subir. Se o jogo travar, teste 720p a 30 FPS.'}
          </small>
        </details>
        <footer className="rc-dp-foot">
          <div className="rc-dp-audio-panel">
            <label className="rc-toggle rc-dp-switch">
              <span>
                <strong>
                  {tab === 'window'
                    ? 'Compartilhar áudio apenas desta janela'
                    : 'Compartilhar áudio da tela'}
                </strong>
                <small className="rc-toggle-sub">
                  {tab === 'window'
                    ? 'Isolado: transmite somente o som do jogo/app escolhido (sem Resenha Cast e sem Discord).'
                    : 'Desligado por padrão. Ao ligar, exclui o Resenha Cast e o Discord automaticamente.'}
                </small>
              </span>
              <input
                type="checkbox"
                checked={audioEnabled}
                onChange={e => toggleAudio(e.target.checked)}
              />
            </label>

            {audioEnabled && tab === 'screen' && (
              <div className="rc-dp-audio-source">
                <div className="rc-pill-row three rc-dp-seg">
                  <button
                    type="button"
                    className={screenAudioMode === 'no-comms' ? 'active' : ''}
                    onClick={() => setScreenAudioMode('no-comms')}
                  >
                    Sem Resenha e Discord
                  </button>
                  <button
                    type="button"
                    className={screenAudioMode === 'app' ? 'active' : ''}
                    disabled={windowSources.length === 0}
                    onClick={() => setScreenAudioMode('app')}
                  >
                    Só um jogo/app
                  </button>
                  <button
                    type="button"
                    className={screenAudioMode === 'system' ? 'active' : ''}
                    onClick={() => setScreenAudioMode('system')}
                  >
                    PC todo (sem Resenha)
                  </button>
                </div>

                {screenAudioMode === 'app' && windowSources.length > 0 && (
                  <select
                    className="rc-dp-select"
                    value={screenAudioTargetId}
                    onChange={e => setScreenAudioTargetId(e.target.value)}
                    aria-label="Selecionar jogo ou aplicativo para capturar o áudio"
                  >
                    {[...nonDiscordWindows, ...windowSources.filter(w => /discord/i.test(w.name))].map(w => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {audioEnabled && (
              <div className="rc-dp-vol-wrap">
                <IcVolume size={16} />
                <span className="rc-dp-vol-label">Volume do áudio</span>
                <input
                  type="range"
                  className="rc-dp-slider"
                  min={0}
                  max={200}
                  value={volPct}
                  style={{ '--fill': `${sliderFill}%` } as React.CSSProperties}
                  onChange={e => onChangeScreenVolume(Number(e.target.value))}
                  aria-label="Volume do áudio compartilhado"
                />
                <output className="rc-dp-vol-pct">{volPct}%</output>
              </div>
            )}
          </div>

          <div className="rc-dp-actions">
            <button type="button" className="rc-secondary rc-dp-btn-cancel" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="rc-primary rc-dp-btn-go"
              disabled={!selectedId}
              onClick={() => emitShare(selectedId)}
            >
              <IcScreen size={16} />
              <span>Transmitir agora</span>
            </button>
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
