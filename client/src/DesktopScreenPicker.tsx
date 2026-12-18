import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DesktopScreenSource } from './vite-env';
import type { Quality, ScreenFocus } from './livekit';
import { IcClose, IcRefresh, IcScreen, IcVolume } from './icons';

type ResKey = '720' | '1080' | '1440' | 'native';

function parseQuality(q: Quality): { res: ResKey; fps: 30 | 60 } {
  const [r, f] = q.split('-');
  const res: ResKey = r === '1080' || r === '1440' || r === 'native' ? r : '720';
  return { res, fps: f === '60' ? 60 : 30 };
}

export function DesktopScreenPicker({
  quality,
  focus,
  screenAudio,
  screenVolume,
  onChangeQuality,
  onChangeFocus,
  onChangeScreenAudio,
  onChangeScreenVolume,
  onShare,
  onClose,
}: {
  quality: Quality;
  focus: ScreenFocus;
  screenAudio: boolean;
  screenVolume: number;
  onChangeQuality: (q: Quality) => void;
  onChangeFocus: (f: ScreenFocus) => void;
  onChangeScreenAudio: (on: boolean) => void;
  onChangeScreenVolume: (vol: number) => void;
  onShare: (opts: { sourceId: string; withAudio: boolean; audioVolume: number }) => void;
  onClose: () => void;
}) {
  const [sources, setSources] = useState<DesktopScreenSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'screen' | 'window'>('screen');
  const [selectedId, setSelectedId] = useState('');
  const parsed = parseQuality(quality);

  async function loadSources() {
    if (!window.resenhaDesktop) return;
    setLoading(true);
    try {
      const list = await window.resenhaDesktop.getScreenSources();
      setSources(list);
      setSelectedId(prev => (prev && list.some(s => s.id === prev) ? prev : list[0]?.id || ''));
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

  return createPortal(
    <div className="rc-overlay rc-desktop-picker-backdrop" onClick={onClose}>
      <section
        className="rc-desktop-picker"
        role="dialog"
        aria-modal="true"
        aria-label="Compartilhar tela ou aplicativo"
        onClick={e => e.stopPropagation()}
      >
        <header className="rc-dp-head">
          <div className="rc-dp-title">
            <IcScreen size={18} />
            <div>
              <strong>Compartilhar tela (App Desktop)</strong>
              <small>Escolha uma tela ou janela para transmitir com aceleração de hardware</small>
            </div>
          </div>
          <div className="rc-dp-head-actions">
            <button type="button" className="rc-icon-sm" title="Atualizar fontes" onClick={() => void loadSources()}>
              <IcRefresh size={15} />
            </button>
            <button type="button" className="rc-icon-sm" title="Fechar" onClick={onClose}>
              <IcClose size={16} />
            </button>
          </div>
        </header>

        <div className="rc-dp-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'screen'}
            className={tab === 'screen' ? 'active' : ''}
            onClick={() => setTab('screen')}
          >
            Telas ({sources.filter(s => s.kind === 'screen').length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'window'}
            className={tab === 'window' ? 'active' : ''}
            onClick={() => setTab('window')}
          >
            Janelas ({sources.filter(s => s.kind === 'window').length})
          </button>
        </div>

        <div className="rc-dp-grid">
          {loading ? (
            <div className="rc-dp-empty">Carregando telas e janelas…</div>
          ) : filtered.length === 0 ? (
            <div className="rc-dp-empty">Nenhuma fonte encontrada nesta aba.</div>
          ) : (
            filtered.map(src => (
              <button
                key={src.id}
                type="button"
                className={`rc-dp-card ${selectedId === src.id ? 'selected' : ''}`}
                onClick={() => setSelectedId(src.id)}
                onDoubleClick={() => onShare({ sourceId: src.id, withAudio: screenAudio, audioVolume: screenVolume })}
              >
                <div className="rc-dp-thumb">
                  <img src={src.thumbnail} alt={src.name} />
                </div>
                <span className="rc-dp-label">
                  {src.appIcon && <img src={src.appIcon} alt="" className="rc-dp-appicon" />}
                  <span>{src.name}</span>
                </span>
              </button>
            ))
          )}
        </div>

        <div className="rc-dp-options">
          <div className="rc-dp-opt-group">
            <span>Resolução</span>
            <div className="rc-dp-pills">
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
            <div className="rc-dp-pills">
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
            <span>Foco</span>
            <div className="rc-dp-pills">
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
          <div className="rc-dp-audio">
            <label className="rc-dp-audio-toggle">
              <input
                type="checkbox"
                checked={screenAudio}
                onChange={e => onChangeScreenAudio(e.target.checked)}
              />
              <span>Compartilhar áudio do sistema</span>
            </label>
            {screenAudio && (
              <label className="rc-dp-vol">
                <IcVolume size={14} />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={screenVolume}
                  onChange={e => onChangeScreenVolume(Number(e.target.value))}
                  aria-label="Volume do áudio compartilhado"
                />
                <span>{screenVolume}%</span>
              </label>
            )}
          </div>
          <div className="rc-dp-actions">
            <button type="button" className="rc-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="rc-primary"
              disabled={!selectedId}
              onClick={() => onShare({ sourceId: selectedId, withAudio: screenAudio, audioVolume: screenVolume })}
            >
              Transmitir agora
            </button>
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
