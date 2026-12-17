import { useState } from 'react';
import { IcBroadcast, IcEye, IcGamepad, IcMusic, IcScreen, IcSettings, IcSparkles, IcVolume } from './icons';
import { MediaRoom, type Quality, type ScreenFocus } from './livekit';

type Preset = 'audio' | '720' | '1080' | 'custom';
type ResKey = '480' | '720' | '1080' | '1440' | 'native';

function parseQuality(q: Quality): { res: ResKey; fps: 30 | 60 } {
  const [r, f] = q.split('-') as [ResKey, '30' | '60'];
  return { res: r || '720', fps: f === '60' ? 60 : 30 };
}

/** Salinha-inspired screen transmission popover above the bottom-left dock. */
export function TransmitMenu({
  quality,
  focus,
  screenOn,
  screenAudio,
  onChangeQuality,
  onChangeFocus,
  onChangeScreenAudio,
  onStart,
  onStop,
  onClose,
}: {
  quality: Quality;
  focus: ScreenFocus;
  screenOn: boolean;
  screenAudio: boolean;
  onChangeQuality: (q: Quality) => void;
  onChangeFocus: (f: ScreenFocus) => void;
  onChangeScreenAudio: (on: boolean) => void;
  onStart: (opts: { withAudio: boolean; audioOnly: boolean }) => void;
  onStop: () => void;
  onClose: () => void;
}) {
  const support = MediaRoom.screenShareSupport();
  const parsed = parseQuality(quality);
  const initialPreset: Preset =
    quality === '720-30' ? '720' : quality === '1080-30' ? '1080' : 'custom';
  const [preset, setPreset] = useState<Preset>(initialPreset);

  function choosePreset(next: Preset) {
    setPreset(next);
    if (next === '720') onChangeQuality('720-30');
    else if (next === '1080') onChangeQuality('1080-30');
  }

  function setRes(res: ResKey) {
    onChangeQuality(`${res}-${parsed.fps}` as Quality);
    setPreset('custom');
  }

  function setFps(fps: 30 | 60) {
    onChangeQuality(`${parsed.res}-${fps}` as Quality);
    setPreset('custom');
  }

  const heavyWarning = parsed.fps === 60 || parsed.res === '1440' || parsed.res === 'native';

  return (
    <section className="rc-transmit-pop" role="dialog" aria-label="Transmitir">
      <header className="rc-transmit-head">
        <strong>Transmitir</strong>
        <button type="button" onClick={onClose} aria-label="Fechar menu de transmissão">×</button>
      </header>

      {!support.supported && (
        <p className="rc-transmit-warn rc-transmit-unsupported">{support.reason}</p>
      )}
      {support.supported && support.isMobileDevice && (
        <p className="rc-transmit-mobile-note">
          No celular, alguns navegadores transmitem somente o vídeo sem áudio da tela.
        </p>
      )}

      <div className="rc-transmit-presets">
        <button
          type="button"
          className={`rc-preset-card ${preset === 'audio' ? 'active' : ''}`}
          onClick={() => choosePreset('audio')}
        >
          <IcMusic size={16} />
          <span>
            <strong>Só o som</strong>
            <small>sem imagem</small>
          </span>
        </button>

        <button
          type="button"
          className={`rc-preset-card ${preset === '720' ? 'active' : ''}`}
          onClick={() => choosePreset('720')}
        >
          <IcScreen size={16} />
          <span>
            <strong>720p</strong>
            <small>Padrão</small>
          </span>
        </button>

        <button
          type="button"
          className={`rc-preset-card ${preset === '1080' ? 'active' : ''}`}
          onClick={() => choosePreset('1080')}
        >
          <span className="rc-preset-badge">sugerido</span>
          <IcBroadcast size={16} />
          <span>
            <strong>1080p</strong>
            <small>Mais nítido</small>
          </span>
        </button>

        <button
          type="button"
          className={`rc-preset-card ${preset === 'custom' ? 'active' : ''}`}
          onClick={() => choosePreset('custom')}
        >
          <IcSettings size={16} />
          <span>
            <strong>Personalizado</strong>
            <small>{parsed.res === 'native' ? 'Nativa' : `${parsed.res}p`} · {parsed.fps} fps</small>
          </span>
        </button>
      </div>

      {preset === 'custom' && (
        <div className="rc-transmit-custom">
          <div className="rc-custom-block">
            <span>Resolução</span>
            <div className="rc-pill-row">
              {([['480', '480p'], ['720', '720p'], ['1080', '1080p'], ['1440', '1440p'], ['native', 'Nativa']] as [ResKey, string][]).map(
                ([key, label]) => (
                  <button
                    type="button"
                    key={key}
                    className={parsed.res === key ? 'active' : ''}
                    onClick={() => setRes(key)}
                  >
                    {label}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="rc-custom-block">
            <span>Quadros por segundo</span>
            <div className="rc-pill-row two">
              <button type="button" className={parsed.fps === 30 ? 'active' : ''} onClick={() => setFps(30)}>
                Normal (30)
              </button>
              <button type="button" className={parsed.fps === 60 ? 'active' : ''} onClick={() => setFps(60)}>
                Mais fluido (até 60)
              </button>
            </div>
          </div>

          <div className="rc-custom-block">
            <span>Foco</span>
            <div className="rc-pill-row three">
              <button type="button" className={focus === 'auto' ? 'active' : ''} onClick={() => onChangeFocus('auto')}>
                <IcSparkles size={12} /> Automático
              </button>
              <button type="button" className={focus === 'motion' ? 'active' : ''} onClick={() => onChangeFocus('motion')}>
                <IcGamepad size={12} /> Jogar
              </button>
              <button type="button" className={focus === 'detail' ? 'active' : ''} onClick={() => onChangeFocus('detail')}>
                <IcEye size={12} /> Assistir
              </button>
            </div>
          </div>

          {heavyWarning && (
            <p className="rc-transmit-warn">
              ⚠ Pode pesar. Se não der conta, o SFU adapta automaticamente.
            </p>
          )}
        </div>
      )}

      <label className="rc-transmit-audio-row">
        <span><IcVolume size={15} /> Som da tela</span>
        <input
          type="checkbox"
          checked={preset === 'audio' ? true : screenAudio}
          disabled={preset === 'audio'}
          onChange={(e) => onChangeScreenAudio(e.target.checked)}
        />
      </label>

      <div className="rc-transmit-cta">
        {screenOn ? (
          <>
            <button type="button" className="rc-danger-btn" onClick={() => { onStop(); onClose(); }}>
              Parar transmissão
            </button>
            <button
              type="button"
              className="rc-primary"
              disabled={!support.supported}
              onClick={() => { onStart({ withAudio: preset === 'audio' || screenAudio, audioOnly: preset === 'audio' }); onClose(); }}
            >
              Trocar janela
            </button>
          </>
        ) : (
          <button
            type="button"
            className="rc-primary"
            disabled={!support.supported}
            onClick={() => { onStart({ withAudio: preset === 'audio' || screenAudio, audioOnly: preset === 'audio' }); onClose(); }}
          >
            Começar a transmitir
          </button>
        )}
      </div>
    </section>
  );
}
