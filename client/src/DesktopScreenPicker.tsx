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
  onShare: (opts: { sourceId: string; withAudio: boolean; audioVolume: number }) => void;
  onClose: () => void;
}) {
  const [sources, setSources] = useState<DesktopScreenSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'window' | 'screen'>('window');
  const [selectedId, setSelectedId] = useState('');
  // Window defaults to isolated window audio ON; full screen defaults to audio OFF.
  const [windowAudioOn, setWindowAudioOn] = useState(true);
  const [screenAudioOn, setScreenAudioOn] = useState(false);

  const parsed = parseQuality(quality);
  const audioEnabled = tab === 'window' ? windowAudioOn : screenAudioOn;

  function toggleAudio(next: boolean) {
    if (tab === 'window') setWindowAudioOn(next);
    else setScreenAudioOn(next);
  }

  async function loadSources() {
    if (!window.resenhaDesktop) return;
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
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSources();
  }, []);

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
              <small>Escolha um aplicativo para áudio isolado ou uma tela inteira</small>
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
            <b>{sources.filter(s => s.kind === 'window').length}</b>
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
                  onDoubleClick={() => onShare({ sourceId: src.id, withAudio: audioEnabled, audioVolume: volPct })}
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
                className={focus === 'motion' ? 'active' : ''}
                onClick={() => onChangeFocus('motion')}
              >
                Fluidez
              </button>
            </div>
          </div>
        </div>

        <footer className="rc-dp-foot">
          <div className="rc-dp-audio-panel">
            <label className="rc-toggle rc-dp-switch">
              <span>
                <strong>
                  {tab === 'window'
                    ? 'Compartilhar áudio desta janela'
                    : 'Compartilhar áudio do PC (sem o Resenha Cast)'}
                </strong>
                <small className="rc-toggle-sub">
                  {tab === 'window'
                    ? 'Isolado: transmite somente o som do aplicativo escolhido.'
                    : 'Desligado por padrão na tela inteira. Se ativar, exclui a call para não dar eco.'}
                </small>
              </span>
              <input
                type="checkbox"
                checked={audioEnabled}
                onChange={e => toggleAudio(e.target.checked)}
              />
            </label>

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
              onClick={() => onShare({ sourceId: selectedId, withAudio: audioEnabled, audioVolume: volPct })}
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
