import { useEffect, useState, type ReactNode } from 'react';
import {
  ACCENT_PRESETS,
  AMBIENT_BG_OPTIONS,
  THEME_MOCKUPS,
  type AmbientBg,
  type AppearancePrefs,
  type AvatarShape,
  type BlurLevel,
  type BorderContrast,
  type ButtonStyle,
  type ChannelStyle,
  type ComposerStyle,
  type DensityMode,
  type FontPreset,
  type LayoutMode,
  type MessageGap,
  type MessageStyle,
  type MotionMode,
  type PanelDivider,
  type RailStyle,
  type ShadowLevel,
} from './appearance';
import type { User } from './community';
import { Avatar, type Theme } from './components';
import { IcMic, IcVolume } from './icons';

type StudioTab = 'all' | 'themes' | 'glass' | 'layout' | 'type';

function OptionTile({
  active,
  label,
  hint,
  preview,
  onClick,
}: {
  active: boolean;
  label: string;
  hint?: string;
  preview: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`rc-opt-card ${active ? 'active' : ''}`}
      aria-pressed={active}
      onClick={onClick}
    >
      <span className="rc-opt-thumb" aria-hidden="true">{preview}</span>
      <span className="rc-opt-meta">
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
    </button>
  );
}

export function AppearanceStudio({
  user,
  theme,
  appearance,
  customCount,
  avatarOf,
  focusRequest,
  onChangeTheme,
  onChangeAppearance,
  onResetAppearance,
}: {
  user: User;
  theme: Theme;
  appearance: AppearancePrefs;
  customCount: number;
  avatarOf: (value: string, name: string) => string;
  focusRequest?: { tab?: StudioTab; nonce: number } | null;
  onChangeTheme: (theme: Theme) => void;
  onChangeAppearance: (patch: Partial<AppearancePrefs>) => void;
  onResetAppearance: () => void;
}) {
  const [studioTab, setStudioTab] = useState<StudioTab>(focusRequest?.tab || 'all');
  useEffect(() => {
    if (focusRequest?.tab) setStudioTab(focusRequest.tab);
  }, [focusRequest]);
  const show = (tab: Exclude<StudioTab, 'all'>) => studioTab === 'all' || studioTab === tab;

  return (
    <div className="rc-settings-stack rc-appearance-studio">
      <div className="rc-appearance-topbar">
        <div>
          <h3>Personalização da interface</h3>
          <p className="rc-settings-desc">
            Clique nas miniaturas à esquerda e veja o resultado ao vivo no painel à direita.
          </p>
        </div>
        <div className="rc-appearance-actions">
          <span className={`rc-appearance-badge ${customCount > 0 ? 'custom' : ''}`}>
            {customCount === 0
              ? 'Padrão ativo'
              : `${customCount} ajuste${customCount > 1 ? 's' : ''} ativo${customCount > 1 ? 's' : ''}`}
          </span>
          <button
            type="button"
            className="rc-secondary"
            disabled={customCount === 0}
            onClick={onResetAppearance}
          >
            Restaurar padrão
          </button>
        </div>
      </div>

      <div className="rc-studio-tabs" role="tablist" aria-label="Categorias de aparência">
        {([
          ['all', 'Tudo'],
          ['themes', 'Temas & Cores'],
          ['glass', 'Vidro & Cantos'],
          ['layout', 'Layout & Chat'],
          ['type', 'Fonte & Efeitos'],
        ] as [StudioTab, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={studioTab === key}
            className={studioTab === key ? 'active' : ''}
            onClick={() => setStudioTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="rc-studio-split">
        <div className="rc-studio-controls">
          {show('themes') && (
            <div className="rc-settings-section">
              <h3>Temas</h3>
              <div className="rc-theme-grid" role="radiogroup" aria-label="Tema visual">
                {THEME_MOCKUPS.map((m) => {
                  const active = theme === m.t;
                  return (
                    <button
                      key={m.t}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`rc-theme-card ${active ? 'on' : ''}`}
                      onClick={() => onChangeTheme(m.t)}
                    >
                      <div
                        className="rc-theme-mockup"
                        aria-hidden="true"
                        style={{
                          ['--mk-bg' as string]: m.bg,
                          ['--mk-rail' as string]: m.rail,
                          ['--mk-raise' as string]: m.raise,
                          ['--mk-raise2' as string]: m.raise2,
                          ['--mk-text' as string]: m.text,
                          ['--mk-dim' as string]: m.dim,
                          ['--mk-accent' as string]: m.accent,
                          ['--mk-ok' as string]: m.ok,
                          ['--mk-border' as string]: m.border,
                        }}
                      >
                        <div className="rc-mk-rail">
                          <span className="rc-mk-rail-dot active" />
                          <span className="rc-mk-rail-dot" />
                          <span className="rc-mk-rail-dot" />
                        </div>
                        <div className="rc-mk-side">
                          <div className="rc-mk-bar title" />
                          <div className="rc-mk-chan selected"><i /><span># geral</span></div>
                          <div className="rc-mk-chan voice"><i /><span>Voz</span></div>
                          <div className="rc-mk-dock">
                            <span className="rc-mk-avatar" />
                            <span className="rc-mk-dock-lines"><b /><small /></span>
                          </div>
                        </div>
                        <div className="rc-mk-main">
                          <div className="rc-mk-head">
                            <span className="rc-mk-bar short" />
                            <span className="rc-mk-cta" />
                          </div>
                          <div className="rc-mk-msg">
                            <span className="rc-mk-avatar" />
                            <div>
                              <span className="rc-mk-bar author" />
                              <span className="rc-mk-bar line" />
                            </div>
                          </div>
                          <div className="rc-mk-composer" />
                        </div>
                      </div>
                      <div className="rc-theme-card-foot">
                        <span className="rc-theme-dot" style={{ background: m.accent }} />
                        <span className="rc-theme-meta">
                          <strong>{m.name}</strong>
                          <small>{m.tagline}</small>
                        </span>
                        {active && <span className="rc-theme-active-pill">Ativo</span>}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="rc-custom-block">
                <span>Plano de fundo da interface</span>
                <div className="rc-opt-grid four">
                  {AMBIENT_BG_OPTIONS.map((bg) => (
                    <OptionTile
                      key={bg.id}
                      active={appearance.ambientBg === bg.id}
                      label={bg.label}
                      hint={bg.desc}
                      onClick={() => onChangeAppearance({
                        ambientBg: bg.id as AmbientBg,
                        surfaceOpacity: bg.id === 'none' ? appearance.surfaceOpacity : Math.min(appearance.surfaceOpacity, 86),
                      })}
                      preview={
                        bg.thumb ? (
                          <img
                            src={bg.thumb}
                            alt=""
                            style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 4, display: 'block' }}
                          />
                        ) : (
                          <span className="rc-pv-blur">
                            <i className="rc-pv-orb" />
                          </span>
                        )
                      }
                    />
                  ))}
                </div>
                {appearance.ambientBg !== 'none' && (
                  <label className="rc-slider-field" style={{ marginTop: 8 }}>
                    <span>Intensidade do plano de fundo — {appearance.ambientOpacity}%</span>
                    <input
                      type="range"
                      min={12}
                      max={60}
                      step={2}
                      value={appearance.ambientOpacity}
                      onChange={(e) => onChangeAppearance({ ambientOpacity: Number(e.target.value) })}
                    />
                  </label>
                )}
              </div>

              <div className="rc-custom-block">
                <span>Cor de destaque</span>
                <div className="rc-color-swatches">
                  <button
                    type="button"
                    className={`rc-secondary rc-accent-default-btn ${appearance.accent === 'theme' ? 'active' : ''}`}
                    onClick={() => onChangeAppearance({ accent: 'theme' })}
                  >
                    Padrão
                  </button>
                  {ACCENT_PRESETS.map((preset) => (
                    <button
                      key={preset.color}
                      type="button"
                      title={preset.label}
                      aria-label={`Cor ${preset.label}`}
                      className={`rc-color-swatch ${appearance.accent.toLowerCase() === preset.color.toLowerCase() ? 'selected' : ''}`}
                      style={{ background: preset.color }}
                      onClick={() => onChangeAppearance({ accent: preset.color })}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Cor de destaque personalizada"
                    value={appearance.accent === 'theme' ? '#39B9EB' : appearance.accent}
                    onChange={(e) => onChangeAppearance({ accent: e.target.value })}
                  />
                </div>
              </div>
            </div>
          )}

          {show('glass') && (
            <div className="rc-settings-section">
              <h3>Vidro, Cantos e Botões</h3>

              <div className="rc-custom-block">
                <span>Desfoque de vidro (Blur)</span>
                <div className="rc-opt-grid three">
                  {([
                    ['off', 'Desligado', '0px'],
                    ['normal', 'Equilibrado', '8px'],
                    ['heavy', 'Intenso', '18px'],
                  ] as [BlurLevel, string, string][]).map(([key, label, blur]) => (
                    <OptionTile
                      key={key}
                      active={appearance.blurLevel === key}
                      label={label}
                      hint={blur}
                      onClick={() => onChangeAppearance({ blurLevel: key })}
                      preview={
                        <span className="rc-pv-blur">
                          <i className="rc-pv-orb" />
                          <b style={{ backdropFilter: `blur(${key === 'off' ? 0 : key === 'normal' ? 4 : 10}px)` }} />
                        </span>
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="rc-voice-two-col">
                <label className="rc-slider-field">
                  <span>Brilho neon — {appearance.glowPercent}%</span>
                  <input
                    type="range"
                    min={0}
                    max={150}
                    step={5}
                    value={appearance.glowPercent}
                    onChange={(e) => onChangeAppearance({ glowPercent: Number(e.target.value) })}
                  />
                </label>

                <label className="rc-slider-field">
                  <span>Opacidade — {appearance.surfaceOpacity}%</span>
                  <input
                    type="range"
                    min={72}
                    max={100}
                    step={1}
                    value={appearance.surfaceOpacity}
                    onChange={(e) => onChangeAppearance({ surfaceOpacity: Number(e.target.value) })}
                  />
                </label>
              </div>

              <div className="rc-custom-block">
                <span>Arredondamento dos cantos — {appearance.radiusPx}px</span>
                <div className="rc-opt-grid five">
                  {([
                    [0, 'Reto', '0px'],
                    [2, 'Padrão', '2px'],
                    [8, 'Suave', '8px'],
                    [14, 'Redondo', '14px'],
                    [20, 'Pílula', '20px'],
                  ] as [number, string, string][]).map(([val, label, hint]) => (
                    <OptionTile
                      key={val}
                      active={appearance.radiusPx === val}
                      label={label}
                      hint={hint}
                      onClick={() => onChangeAppearance({ radiusPx: val })}
                      preview={<span className="rc-pv-radius" style={{ borderRadius: Math.min(12, Math.round(val * 0.6)) }} />}
                    />
                  ))}
                </div>
                <input
                  type="range"
                  min={0}
                  max={22}
                  step={1}
                  aria-label="Raio das bordas em pixels"
                  value={appearance.radiusPx}
                  onChange={(e) => onChangeAppearance({ radiusPx: Number(e.target.value) })}
                />
              </div>

              <div className="rc-custom-block">
                <span>Formato dos avatares</span>
                <div className="rc-opt-grid three">
                  {([
                    ['circle', 'Circular', '50%'],
                    ['rounded', 'Squircle', '28%'],
                    ['square', 'Quadrado', '3px'],
                  ] as [AvatarShape, string, string][]).map(([key, label, r]) => (
                    <OptionTile
                      key={key}
                      active={appearance.avatarShape === key}
                      label={label}
                      onClick={() => onChangeAppearance({ avatarShape: key })}
                      preview={<span className="rc-pv-avatar" style={{ borderRadius: r }} />}
                    />
                  ))}
                </div>
              </div>

              <div className="rc-custom-block">
                <span>Contraste das bordas</span>
                <div className="rc-opt-grid three">
                  {([
                    ['subtle', 'Discreto', 'rgba(255,255,255,.12)'],
                    ['normal', 'Padrão', 'rgba(255,255,255,.28)'],
                    ['bold', 'Marcado', 'var(--accent-neon)'],
                  ] as [BorderContrast, string, string][]).map(([key, label, border]) => (
                    <OptionTile
                      key={key}
                      active={appearance.borderContrast === key}
                      label={label}
                      onClick={() => onChangeAppearance({ borderContrast: key })}
                      preview={<span className="rc-pv-border" style={{ borderColor: border }} />}
                    />
                  ))}
                </div>
              </div>

              <div className="rc-custom-block">
                <span>Intensidade das sombras</span>
                <div className="rc-opt-grid four">
                  {([
                    ['none', 'Nenhuma', 'none'],
                    ['subtle', 'Sutil', '0 3px 8px rgba(0,0,0,.45)'],
                    ['medium', 'Média', '0 6px 14px rgba(0,0,0,.65)'],
                    ['strong', 'Intensa', '0 8px 20px rgba(0,0,0,.85), 0 0 10px var(--accent-soft)'],
                  ] as [ShadowLevel, string, string][]).map(([key, label, shadow]) => (
                    <OptionTile
                      key={key}
                      active={appearance.shadows === key}
                      label={label}
                      onClick={() => onChangeAppearance({ shadows: key })}
                      preview={<span className="rc-pv-shadow" style={{ boxShadow: shadow }} />}
                    />
                  ))}
                </div>
              </div>

              <div className="rc-custom-block">
                <span>Estilo dos botões</span>
                <div className="rc-opt-grid four">
                  {([
                    ['glossy', 'Brilho'],
                    ['solid', 'Sólido'],
                    ['outline', 'Contorno'],
                    ['glass', 'Vidro'],
                  ] as [ButtonStyle, string][]).map(([key, label]) => (
                    <OptionTile
                      key={key}
                      active={appearance.buttonStyle === key}
                      label={label}
                      onClick={() => onChangeAppearance({ buttonStyle: key })}
                      preview={<span className={`rc-pv-btn is-${key}`}>OK</span>}
                    />
                  ))}
                </div>
              </div>

              <label className="rc-toggle">
                <span>
                  <strong>Relevo 3D nos botões e controles</strong>
                  <small className="rc-toggle-sub">Adiciona degrau inferior tátil e afundamento ao clicar.</small>
                </span>
                <input
                  type="checkbox"
                  checked={appearance.buttonDepth}
                  onChange={(e) => onChangeAppearance({ buttonDepth: e.target.checked })}
                />
              </label>
            </div>
          )}

          {show('layout') && (
            <div className="rc-settings-section">
              <h3>Layout e Chat</h3>

              <div className="rc-custom-block">
                <span>Disposição dos painéis (desktop)</span>
                <div className="rc-opt-grid two">
                  {([
                    ['docked', 'Encaixado', 'Sem frestas borda a borda'],
                    ['floating', 'Flutuante', 'Cartões separados com respiro'],
                  ] as [LayoutMode, string, string][]).map(([key, label, hint]) => (
                    <OptionTile
                      key={key}
                      active={appearance.layoutMode === key}
                      label={label}
                      hint={hint}
                      onClick={() => onChangeAppearance({ layoutMode: key })}
                      preview={
                        <span className={`rc-pv-layout is-${key}`}>
                          <i /><b />
                        </span>
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="rc-custom-block">
                <span>Largura da barra lateral</span>
                <div className="rc-opt-grid three">
                  {([
                    [232, 'Estreita', '232px', '28%'],
                    [264, 'Padrão', '264px', '38%'],
                    [300, 'Larga', '300px', '50%'],
                  ] as [number, string, string, string][]).map(([w, label, hint, pct]) => (
                    <OptionTile
                      key={w}
                      active={appearance.sidebarWidth === w}
                      label={label}
                      hint={hint}
                      onClick={() => onChangeAppearance({ sidebarWidth: w })}
                      preview={
                        <span className="rc-pv-sidebar">
                          <i style={{ width: pct }} /><b />
                        </span>
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="rc-custom-block">
                <span>Densidade da interface</span>
                <div className="rc-opt-grid four">
                  {([
                    ['compact', 'Compacta', '1px'],
                    ['normal', 'Padrão', '3px'],
                    ['cozy', 'Confortável', '5px'],
                    ['spacious', 'Ampla', '7px'],
                  ] as [DensityMode, string, string][]).map(([key, label, gap]) => (
                    <OptionTile
                      key={key}
                      active={appearance.density === key}
                      label={label}
                      onClick={() => onChangeAppearance({ density: key })}
                      preview={
                        <span className="rc-pv-density" style={{ gap }}>
                          <i /><i /><i />
                        </span>
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="rc-custom-block">
                <span>Estilo das mensagens</span>
                <div className="rc-opt-grid two">
                  {([
                    ['list', 'Lista limpa', 'Linhas contínuas estilo Discord'],
                    ['cards', 'Cartões', 'Cada mensagem em um bloco'],
                  ] as [MessageStyle, string, string][]).map(([key, label, hint]) => (
                    <OptionTile
                      key={key}
                      active={appearance.messageStyle === key}
                      label={label}
                      hint={hint}
                      onClick={() => onChangeAppearance({ messageStyle: key })}
                      preview={
                        <span className={`rc-pv-msgs is-${key}`}>
                          <i /><i />
                        </span>
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="rc-custom-block">
                <span>Ícones da barra de servidores</span>
                <div className="rc-opt-grid four">
                  {([
                    ['squircle', 'Squircle', 'Clássico'],
                    ['pill', 'Cápsula', 'Soft Pill'],
                    ['orb', 'Orbital', 'Redondo'],
                    ['hex', 'Chanfro', 'Cristal'],
                  ] as [RailStyle, string, string][]).map(([key, label, hint]) => (
                    <OptionTile
                      key={key}
                      active={appearance.railStyle === key}
                      label={label}
                      hint={hint}
                      onClick={() => onChangeAppearance({ railStyle: key })}
                      preview={<span className={`rc-pv-rail is-${key}`}><i /><b /></span>}
                    />
                  ))}
                </div>
              </div>

              <div className="rc-custom-block">
                <span>Destaque dos canais ativos</span>
                <div className="rc-opt-grid four">
                  {([
                    ['pill', 'Pílula', 'Fundo suave'],
                    ['bar', 'Indicador', 'Linha lateral'],
                    ['glass', 'Vidro', 'Luz neon'],
                    ['minimal', 'Limpo', 'Sem borda'],
                  ] as [ChannelStyle, string, string][]).map(([key, label, hint]) => (
                    <OptionTile
                      key={key}
                      active={appearance.channelStyle === key}
                      label={label}
                      hint={hint}
                      onClick={() => onChangeAppearance({ channelStyle: key })}
                      preview={<span className={`rc-pv-chan is-${key}`}><i /><b># geral</b></span>}
                    />
                  ))}
                </div>
              </div>

              <div className="rc-custom-block">
                <span>Barra de digitação e divisórias</span>
                <div className="rc-opt-grid three">
                  {([
                    ['floating', 'Flutuante', 'Espaçada'],
                    ['docked', 'Acoplada', 'Largura total'],
                    ['neon', 'Neon', 'Borda acesa'],
                  ] as [ComposerStyle, string, string][]).map(([key, label, hint]) => (
                    <OptionTile
                      key={key}
                      active={appearance.composerStyle === key}
                      label={label}
                      hint={hint}
                      onClick={() => onChangeAppearance({ composerStyle: key })}
                      preview={<span className={`rc-pv-comp is-${key}`}><i /></span>}
                    />
                  ))}
                </div>
              </div>

              <div className="rc-custom-block">
                <span>Divisórias entre painéis</span>
                <div className="rc-opt-grid three">
                  {([
                    ['subtle', 'Suaves', 'Linhas discretas'],
                    ['crisp', 'Marcadas', 'Separador forte'],
                    ['none', 'Contínuo', 'Sem divisórias'],
                  ] as [PanelDivider, string, string][]).map(([key, label, hint]) => (
                    <OptionTile
                      key={key}
                      active={appearance.panelDivider === key}
                      label={label}
                      hint={hint}
                      onClick={() => onChangeAppearance({ panelDivider: key })}
                      preview={<span className={`rc-pv-div is-${key}`}><i /><b /></span>}
                    />
                  ))}
                </div>
              </div>

              <div className="rc-custom-block">
                <span>Espaço entre mensagens</span>
                <div className="rc-opt-grid three">
                  {([
                    ['tight', 'Junto', '2px'],
                    ['normal', 'Padrão', '5px'],
                    ['relaxed', 'Arejado', '9px'],
                  ] as [MessageGap, string, string][]).map(([key, label, gap]) => (
                    <OptionTile
                      key={key}
                      active={appearance.messageGap === key}
                      label={label}
                      onClick={() => onChangeAppearance({ messageGap: key })}
                      preview={
                        <span className="rc-pv-density" style={{ gap }}>
                          <i /><i />
                        </span>
                      }
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {show('type') && (
            <div className="rc-settings-section">
              <h3>Tipografia e Movimento</h3>

              <div className="rc-custom-block">
                <span>Família tipográfica</span>
                <div className="rc-opt-grid three">
                  {([
                    ['futura', 'Futura / Jost', 'Jost, Inter, sans-serif'],
                    ['system', 'Sistema', 'system-ui, sans-serif'],
                    ['mono', 'Monoespaçada', '"JetBrains Mono", monospace'],
                  ] as [FontPreset, string, string][]).map(([key, label, fam]) => (
                    <OptionTile
                      key={key}
                      active={appearance.fontPreset === key}
                      label={label}
                      onClick={() => onChangeAppearance({ fontPreset: key })}
                      preview={<span className="rc-pv-font" style={{ fontFamily: fam }}>Aa</span>}
                    />
                  ))}
                </div>
              </div>

              <label className="rc-slider-field">
                <span>Tamanho do texto do chat — {appearance.fontSize}px</span>
                <input
                  type="range"
                  min={12}
                  max={18}
                  step={1}
                  value={appearance.fontSize}
                  onChange={(e) => onChangeAppearance({ fontSize: Number(e.target.value) })}
                />
              </label>

              <div className="rc-custom-block">
                <span>Animações</span>
                <div className="rc-opt-grid three">
                  {([
                    ['normal', 'Normais', 'Suaves'],
                    ['snappy', 'Rápidas', 'Instantâneas'],
                    ['reduced', 'Reduzidas', 'Sem movimento'],
                  ] as [MotionMode, string, string][]).map(([key, label, hint]) => (
                    <OptionTile
                      key={key}
                      active={appearance.motion === key}
                      label={label}
                      hint={hint}
                      onClick={() => onChangeAppearance({ motion: key })}
                      preview={<span className={`rc-pv-motion is-${key}`}><i /></span>}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <aside className="rc-studio-preview-col" aria-label="Prévia ao vivo da interface">
          <div className="rc-studio-preview-sticky">
            <header className="rc-studio-preview-head">
              <strong>Prévia ao vivo</strong>
              <span>Atualiza em tempo real</span>
            </header>

            <div className="rc-live-ui-preview">
              <div className="rc-live-preview-row">
                <div className="rc-channel-row connected" style={{ flex: 1, minWidth: 140 }}>
                  <div className="rc-channel-link">
                    <span className="rc-channel-symbol"><IcVolume size={14} /></span>
                    <span>Call da Galera</span>
                    <span className="rc-dot" />
                    <span className="rc-voice-count">3</span>
                  </div>
                </div>
                <span className="rc-icon active" aria-hidden="true"><IcMic size={14} /></span>
              </div>

              <div className="rc-live-preview-btns">
                <button type="button" className="rc-primary" tabIndex={-1}>Principal</button>
                <button type="button" className="rc-secondary" tabIndex={-1}>Secundário</button>
              </div>

              <div className="rc-message rc-live-preview-msg">
                <div className="rc-message-row">
                  <div className="rc-message-avatar">
                    <Avatar avatar={avatarOf(user.avatar, user.display_name)} size={32} />
                  </div>
                  <div className="rc-message-body">
                    <header>
                      <span className="rc-author-name">{user.display_name}</span>
                      <time>agora</time>
                    </header>
                    <p>Assim ficam suas mensagens, cantos, sombras e cores no chat.</p>
                    <div className="rc-msg-reactions">
                      <span className="rc-rx-chip mine">🔥 <b>3</b></span>
                      <span className="rc-rx-chip">🎧 <b>2</b></span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rc-message rc-live-preview-msg">
                <div className="rc-message-row">
                  <div className="rc-message-avatar">
                    <Avatar avatar={avatarOf('', 'Resenha')} size={32} />
                  </div>
                  <div className="rc-message-body">
                    <header>
                      <span className="rc-author-name">Resenha</span>
                      <time>19:42</time>
                    </header>
                    <p>Cada opção já muda esse quadro na hora!</p>
                  </div>
                </div>
              </div>

              <div className="rc-composer rc-live-preview-composer">
                <span className="rc-live-composer-text">Conversar em #geral…</span>
              </div>
            </div>

            <div className="rc-studio-specs">
              <span>{appearance.radiusPx}px</span>
              <span>{appearance.fontSize}px</span>
              <span>{appearance.avatarShape}</span>
              <span>{appearance.layoutMode === 'docked' ? 'Encaixado' : 'Flutuante'}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
