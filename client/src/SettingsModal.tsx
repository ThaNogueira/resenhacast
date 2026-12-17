import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ACCENT_PRESETS,
  countCustomAppearanceChanges,
  DEFAULT_APPEARANCE,
  THEME_MOCKUPS,
  type AppearancePrefs,
  type AvatarShape,
  type BlurLevel,
  type BorderContrast,
  type ButtonStyle,
  type DensityMode,
  type FontPreset,
  type LayoutMode,
  type MessageGap,
  type MessageStyle,
  type MotionMode,
  type ShadowLevel,
} from './appearance';
import {
  effectiveNoiseEngine,
  voiceProcessingCapabilities,
  type AudioPreferences,
  type InputProfile,
  type NoiseEngine,
} from './audioProcessing';
import type { User } from './community';
import { Avatar, type Theme } from './components';
import {
  IcBell, IcCam, IcClose, IcEdit, IcLeave, IcMic, IcNoiseWave,
  IcPalette, IcScreen, IcSearch, IcSettings, IcUser, IcVolume,
} from './icons';
import { QUALITIES, type MediaRoom, type Quality, type ScreenFocus } from './livekit';
import { ProfileEditor } from './ProfileViews';
import { playSound, type SoundCue } from './sounds';

export type VoicePrefs = AudioPreferences & {
  outputVolume: number;
  outputDevice: string;
  micDevice: string;
  camDevice: string;
  soundsEnabled: boolean;
  soundVolume: number;
};

export type SettingsSection = 'account' | 'profile' | 'voice' | 'appearance' | 'sounds';

function ProfileRadio({
  active,
  title,
  description,
  onClick,
}: {
  active: boolean;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`rc-radio-card ${active ? 'active' : ''}`}
      aria-pressed={active}
      onClick={onClick}
    >
      <span className="rc-radio-dot" aria-hidden="true"><i /></span>
      <span>
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
    </button>
  );
}

export function LedMeter({
  level,
  db,
  thresholdDb,
  bars = 32,
  compact = false,
}: {
  level: number;
  db?: number;
  thresholdDb?: number;
  bars?: number;
  compact?: boolean;
}) {
  const lit = Math.round((Math.max(0, Math.min(100, level)) / 100) * bars);
  const thresholdIdx =
    thresholdDb !== undefined ? Math.round(((thresholdDb + 72) / 72) * bars) : -1;
  return (
    <div
      className={`rc-led-meter ${compact ? 'compact' : ''}`}
      role="meter"
      aria-label="Nível do microfone"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(level)}
    >
      {Array.from({ length: bars }, (_, idx) => {
        const active = idx < lit;
        const zone = idx >= bars * 0.82 ? 'hot' : idx >= bars * 0.62 ? 'warm' : 'ok';
        const isGateMark = thresholdIdx >= 0 && idx === thresholdIdx;
        return (
          <i
            key={idx}
            data-db={db}
            className={`${active ? `on ${zone}` : ''} ${isGateMark ? 'gate-mark' : ''}`}
          />
        );
      })}
    </div>
  );
}

export function SettingsModal({
  user,
  avatarOf,
  initialTab,
  theme,
  onChangeTheme,
  appearance = DEFAULT_APPEARANCE,
  onChangeAppearance = () => {},
  onResetAppearance = () => {},
  prefs,
  onChangePrefs,
  onResetVoicePrefs,
  devices,
  local,
  screenAudioDesired,
  onChangeScreenAudio,
  micTestActive,
  micLevel,
  micDb,
  micMonitor,
  micTestRnnoise,
  onToggleMicTest,
  onToggleMicMonitor,
  onStopMicTest,
  onSaveProfile,
  onLogout,
  onError,
  onClose,
}: {
  user: User;
  avatarOf: (value: string, name: string) => string;
  initialTab: SettingsSection;
  theme: Theme;
  onChangeTheme: (t: Theme) => void;
  appearance?: AppearancePrefs;
  onChangeAppearance?: (patch: Partial<AppearancePrefs>) => void;
  onResetAppearance?: () => void;
  prefs: VoicePrefs;
  onChangePrefs: (patch: Partial<VoicePrefs>) => Promise<void>;
  onResetVoicePrefs: () => Promise<void>;
  devices: { mics: MediaDeviceInfo[]; cams: MediaDeviceInfo[]; outputs: MediaDeviceInfo[] };
  local: MediaRoom;
  screenAudioDesired: boolean;
  onChangeScreenAudio: (on: boolean) => void;
  micTestActive: boolean;
  micLevel: number;
  micDb: number;
  micMonitor: boolean;
  micTestRnnoise: boolean;
  onToggleMicTest: () => void;
  onToggleMicMonitor: (on: boolean) => void;
  onStopMicTest: () => void;
  onSaveProfile: (patch: Partial<User>) => Promise<void>;
  onLogout: () => Promise<void>;
  onError: (err: unknown) => void;
  onClose: () => void;
}) {
  const [section, setSection] = useState<SettingsSection>(initialTab);
  const [search, setSearch] = useState('');
  const [showEmail, setShowEmail] = useState(false);
  const [voiceAnchor, setVoiceAnchor] = useState<'voice' | 'processing' | 'stream' | 'sounds' | 'advanced'>('voice');
  const [, bumpMedia] = useState(0);

  const boxRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    setSection(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    boxRef.current?.querySelector<HTMLElement>('input,button,select')?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') closeRef.current();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      onStopMicTest();
      previous?.focus();
    };
  }, []);

  const caps = useMemo(() => voiceProcessingCapabilities(), []);
  const engine = effectiveNoiseEngine(prefs);
  const customAppearanceCount = useMemo(
    () => countCustomAppearanceChanges(appearance, theme),
    [appearance, theme],
  );
  const safe = (fn: () => Promise<unknown>) => { void fn().catch(onError); };

  function switchSection(next: SettingsSection) {
    if (next !== 'voice') onStopMicTest();
    setSection(next);
    bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function jumpVoiceSub(id: 'voice' | 'processing' | 'stream' | 'sounds' | 'advanced') {
    setVoiceAnchor(id);
    if (section !== 'voice') {
      setSection('voice');
      window.setTimeout(() => {
        boxRef.current?.querySelector(`#rc-vs-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    } else {
      boxRef.current?.querySelector(`#rc-vs-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function applyInputProfile(profile: InputProfile) {
    if (profile === 'voice-isolation') {
      safe(() =>
        onChangePrefs({
          inputProfile: 'voice-isolation',
          noiseSuppression: true,
          noiseEngine: 'rnnoise',
          echoCancellation: true,
          autoGainControl: true,
          autoSensitivity: true,
        }),
      );
    } else if (profile === 'studio') {
      safe(() =>
        onChangePrefs({
          inputProfile: 'studio',
          noiseSuppression: false,
          noiseEngine: 'off',
          echoCancellation: false,
          autoGainControl: false,
          autoSensitivity: true,
        }),
      );
    } else {
      safe(() => onChangePrefs({ inputProfile: 'custom' }));
    }
  }

  function setNoiseEngineChoice(nextEngine: NoiseEngine) {
    safe(() =>
      onChangePrefs({
        inputProfile: 'custom',
        noiseSuppression: nextEngine !== 'off',
        noiseEngine: nextEngine,
      }),
    );
  }

  const query = search.trim().toLowerCase();
  const navMatches = (keywords: string) => !query || keywords.toLowerCase().includes(query);

  const sectionTitle: Record<SettingsSection, string> = {
    account: 'Minha Conta',
    profile: 'Perfil',
    voice: 'Voz e vídeo',
    appearance: 'Aparência',
    sounds: 'Notificações e Sons',
  };

  const maskedEmail = useMemo(() => {
    if (!user.email) return 'Não informado';
    if (showEmail) return user.email;
    const [localPart, domain] = user.email.split('@');
    if (!domain) return '***';
    return `${'*'.repeat(Math.min(10, Math.max(4, localPart.length)))}@${domain}`;
  }, [user.email, showEmail]);

  const memberSince = user.created_at
    ? new Date(user.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
    : 'Recente';

  return (
    <div className="rc-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        className="rc-dialog rc-settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Configurações"
        ref={boxRef}
      >
        <aside className="rc-settings-nav" aria-label="Categorias de configurações">
          <button
            type="button"
            className="rc-settings-user-card"
            onClick={() => switchSection('profile')}
            title="Editar perfil"
          >
            <Avatar avatar={avatarOf(user.avatar, user.display_name)} size={36} />
            <span>
              <strong>{user.display_name}</strong>
              <small>Editar perfil <IcEdit size={11} /></small>
            </span>
          </button>

          <label className="rc-settings-search">
            <IcSearch size={13} />
            <input
              type="search"
              placeholder="Buscar"
              aria-label="Buscar nas configurações"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>

          <div className="rc-settings-nav-scroll">
            <div className="rc-settings-nav-group">
              <span className="rc-settings-nav-heading">Usuário</span>
              {navMatches('minha conta usuario email senha status') && (
                <button
                  type="button"
                  className={section === 'account' ? 'selected' : ''}
                  onClick={() => switchSection('account')}
                >
                  <IcUser size={15} /> Conta
                </button>
              )}
              {navMatches('perfil foto banner avatar nome pronomes tag bio') && (
                <button
                  type="button"
                  className={section === 'profile' ? 'selected' : ''}
                  onClick={() => switchSection('profile')}
                >
                  <IcEdit size={15} /> Perfil
                </button>
              )}
            </div>

            <div className="rc-settings-nav-group">
              <span className="rc-settings-nav-heading">Experiência</span>
              {navMatches('voz video microfone fone audio supressao ruido rnnoise krisp camera transmissao sensibilidade eco ganho') && (
                <>
                  <button
                    type="button"
                    className={section === 'voice' ? 'selected' : ''}
                    onClick={() => switchSection('voice')}
                  >
                    <IcMic size={15} /> Voz e vídeo
                  </button>
                  {section === 'voice' && (
                    <div className="rc-settings-subnav">
                      <button type="button" className={voiceAnchor === 'voice' ? 'selected' : ''} onClick={() => jumpVoiceSub('voice')}>
                        Voz
                      </button>
                      <button type="button" className={voiceAnchor === 'processing' ? 'selected' : ''} onClick={() => jumpVoiceSub('processing')}>
                        Supressão e Filtros
                      </button>
                      <button type="button" className={voiceAnchor === 'stream' ? 'selected' : ''} onClick={() => jumpVoiceSub('stream')}>
                        Transmissão e Vídeo
                      </button>
                      <button type="button" className={voiceAnchor === 'sounds' ? 'selected' : ''} onClick={() => jumpVoiceSub('sounds')}>
                        Sons
                      </button>
                      <button type="button" className={voiceAnchor === 'advanced' ? 'selected' : ''} onClick={() => jumpVoiceSub('advanced')}>
                        Avançado
                      </button>
                    </div>
                  )}
                </>
              )}
              {navMatches('aparencia tema cores claro escuro contraste bordas arredondadas sombras espacamento fonte vidro vidro3d botoes layout') && (
                <button
                  type="button"
                  className={section === 'appearance' ? 'selected' : ''}
                  onClick={() => switchSection('appearance')}
                >
                  <IcPalette size={15} /> Aparência
                </button>
              )}
              {navMatches('notificacoes sons efeitos volume') && (
                <button
                  type="button"
                  className={section === 'sounds' ? 'selected' : ''}
                  onClick={() => switchSection('sounds')}
                >
                  <IcBell size={15} /> Notificações e Sons
                </button>
              )}
            </div>
          </div>

          <div className="rc-settings-nav-foot">
            <button type="button" className="rc-danger-text rc-settings-logout" onClick={() => safe(onLogout)}>
              <IcLeave size={15} /> Sair da conta
            </button>
          </div>
        </aside>

        {/* Compact tab bar fallback visible on narrow screens */}
        <div className="rc-settings-mobile-tabs" role="tablist" aria-label="Abas de configurações">
          {([
            ['account', 'Conta'],
            ['profile', 'Perfil'],
            ['voice', 'Voz e vídeo'],
            ['appearance', 'Aparência'],
            ['sounds', 'Sons'],
          ] as [SettingsSection, string][]).map(([key, label]) => (
            <button
              type="button"
              key={key}
              className={section === key ? 'selected' : ''}
              onClick={() => switchSection(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <section className="rc-settings-pane">
          <header className="rc-settings-head">
            <h2>{sectionTitle[section]}</h2>
            <button
              type="button"
              className="rc-icon"
              title="Fechar"
              aria-label="Fechar"
              onClick={onClose}
            >
              <IcClose size={17} />
            </button>
          </header>

          <div className="rc-settings-body" ref={bodyRef}>
            {section === 'account' && (
              <div className="rc-settings-stack">
                <div className="rc-account-hero">
                  <div
                    className="rc-account-banner"
                    style={
                      user.banner
                        ? { backgroundImage: `url(${user.banner})` }
                        : { background: `linear-gradient(125deg, ${user.profile_color || '#1f6feb'}, #14161d)` }
                    }
                  />
                  <div className="rc-account-head">
                    <Avatar avatar={avatarOf(user.avatar, user.display_name)} size={66} />
                    <div>
                      <strong>{user.display_name}</strong>
                      <small>@{user.username}</small>
                    </div>
                    <button type="button" className="rc-primary" onClick={() => switchSection('profile')}>
                      Editar Perfil de Usuário
                    </button>
                  </div>
                </div>

                <div className="rc-account-card">
                  <div className="rc-account-row">
                    <div>
                      <span>Nome exibido</span>
                      <strong>{user.display_name}</strong>
                    </div>
                    <button type="button" className="rc-secondary" onClick={() => switchSection('profile')}>Editar</button>
                  </div>
                  <div className="rc-account-row">
                    <div>
                      <span>Nome de usuário</span>
                      <strong>@{user.username}</strong>
                    </div>
                    <span className="rc-account-pill">Membro desde {memberSince}</span>
                  </div>
                  <div className="rc-account-row">
                    <div>
                      <span>E-mail</span>
                      <strong>
                        {maskedEmail}{' '}
                        {user.email && (
                          <button type="button" className="rc-link-inline" onClick={() => setShowEmail((s) => !s)}>
                            {showEmail ? 'Ocultar' : 'Mostrar'}
                          </button>
                        )}
                      </strong>
                    </div>
                  </div>
                  {user.custom_status && (
                    <div className="rc-account-row">
                      <div>
                        <span>Status rápido</span>
                        <strong>{user.custom_status}</strong>
                      </div>
                    </div>
                  )}
                </div>

                <div className="rc-settings-section">
                  <h3>Sessão</h3>
                  <p className="rc-settings-desc">
                    Encerra sua sessão atual neste navegador. Seus servidores, amizades e mensagens continuam salvos.
                  </p>
                  <button type="button" className="rc-danger-btn" onClick={() => safe(onLogout)}>
                    <IcLeave size={15} /> Sair da conta
                  </button>
                </div>
              </div>
            )}

            {section === 'profile' && (
              <ProfileEditor
                user={user}
                avatarOf={avatarOf}
                onSave={onSaveProfile}
                onLogout={onLogout}
                onError={onError}
              />
            )}

            {section === 'appearance' && (
              <div className="rc-settings-stack rc-appearance-studio">
                <div className="rc-appearance-topbar">
                  <div>
                    <h3>Personalização da interface</h3>
                    <p className="rc-settings-desc">
                      Escolha um tema abaixo e ajuste cantos, sombras, espaçamentos, transparência e botões do seu jeito.
                    </p>
                  </div>
                  <div className="rc-appearance-actions">
                    <span className={`rc-appearance-badge ${customAppearanceCount > 0 ? 'custom' : ''}`}>
                      {customAppearanceCount === 0
                        ? 'Padrão ativo'
                        : `${customAppearanceCount} ajuste${customAppearanceCount > 1 ? 's' : ''} ativo${customAppearanceCount > 1 ? 's' : ''}`}
                    </span>
                    <button
                      type="button"
                      className="rc-secondary"
                      disabled={customAppearanceCount === 0}
                      onClick={onResetAppearance}
                    >
                      Restaurar padrão
                    </button>
                  </div>
                </div>

                <div className="rc-settings-section">
                  <h3>Temas com prévia</h3>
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
                              <div className="rc-mk-chan"><i /><span># resenha</span></div>
                              <div className="rc-mk-chan voice"><i /><span>Voz</span></div>
                              <div className="rc-mk-dock">
                                <span className="rc-mk-avatar" />
                                <span className="rc-mk-dock-lines"><b /><small /></span>
                                <span className="rc-mk-pill" />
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
                              <div className="rc-mk-msg">
                                <span className="rc-mk-avatar alt" />
                                <div>
                                  <span className="rc-mk-bar author short" />
                                  <span className="rc-mk-bar line short" />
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
                </div>

                <div className="rc-settings-section">
                  <h3>Prévia ao vivo da interface</h3>
                  <div className="rc-live-ui-preview">
                    <div className="rc-live-preview-row">
                      <div className="rc-channel-row connected" style={{ flex: 1, minWidth: 180 }}>
                        <div className="rc-channel-link">
                          <span className="rc-channel-symbol"><IcVolume size={14} /></span>
                          <span>Call da Galera</span>
                          <span className="rc-dot" />
                          <span className="rc-voice-count">3</span>
                        </div>
                      </div>
                      <div className="rc-live-preview-btns">
                        <button type="button" className="rc-primary" tabIndex={-1}>Botão principal</button>
                        <button type="button" className="rc-secondary" tabIndex={-1}>Secundário</button>
                        <span className="rc-icon active" aria-hidden="true"><IcMic size={15} /></span>
                      </div>
                    </div>
                    <div className="rc-message rc-live-preview-msg">
                      <div className="rc-message-row">
                        <div className="rc-message-avatar">
                          <Avatar avatar={avatarOf(user.avatar, user.display_name)} size={34} />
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
                    <div className="rc-composer rc-live-preview-composer">
                      <span className="rc-live-composer-text">Conversar em #geral…</span>
                    </div>
                  </div>
                </div>

                <div className="rc-settings-section">
                  <h3>Cor de destaque e Vidro</h3>
                  <div className="rc-custom-block">
                    <span>Cor de destaque da interface</span>
                    <div className="rc-color-swatches">
                      <button
                        type="button"
                        className={`rc-secondary rc-accent-default-btn ${appearance.accent === 'theme' ? 'active' : ''}`}
                        onClick={() => onChangeAppearance({ accent: 'theme' })}
                      >
                        Padrão do tema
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
                        value={appearance.accent === 'theme' ? '#38bdf8' : appearance.accent}
                        onChange={(e) => onChangeAppearance({ accent: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="rc-voice-two-col">
                    <label className="rc-slider-field">
                      <span>Brilho neon nos destaques — {appearance.glowPercent}%</span>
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
                      <span>Opacidade dos painéis — {appearance.surfaceOpacity}%</span>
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
                    <span>Desfoque de vidro (Backdrop Blur)</span>
                    <div className="rc-pill-row three">
                      {([
                        ['off', 'Desligado'],
                        ['normal', 'Equilibrado'],
                        ['heavy', 'Vidro intenso'],
                      ] as [BlurLevel, string][]).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={appearance.blurLevel === key ? 'active' : ''}
                          onClick={() => onChangeAppearance({ blurLevel: key })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="rc-settings-section">
                  <h3>Cantos, Sombras e Botões</h3>
                  <div className="rc-custom-block">
                    <span>Arredondamento das bordas — {appearance.radiusPx}px</span>
                    <div className="rc-pill-row">
                      {([
                        [0, 'Reto 0px'],
                        [2, 'Padrão 2px'],
                        [8, 'Suave 8px'],
                        [14, 'Redondo 14px'],
                        [20, 'Pílula 20px'],
                      ] as [number, string][]).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          className={appearance.radiusPx === val ? 'active' : ''}
                          onClick={() => onChangeAppearance({ radiusPx: val })}
                        >
                          {label}
                        </button>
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

                  <div className="rc-voice-two-col">
                    <div className="rc-custom-block">
                      <span>Formato dos avatares</span>
                      <div className="rc-pill-row three">
                        {([
                          ['circle', 'Circular'],
                          ['rounded', 'Squircle'],
                          ['square', 'Quadrado'],
                        ] as [AvatarShape, string][]).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={appearance.avatarShape === key ? 'active' : ''}
                            onClick={() => onChangeAppearance({ avatarShape: key })}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rc-custom-block">
                      <span>Contraste das bordas</span>
                      <div className="rc-pill-row three">
                        {([
                          ['subtle', 'Discreto'],
                          ['normal', 'Padrão'],
                          ['bold', 'Marcado'],
                        ] as [BorderContrast, string][]).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={appearance.borderContrast === key ? 'active' : ''}
                            onClick={() => onChangeAppearance({ borderContrast: key })}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="rc-custom-block">
                    <span>Intensidade das sombras</span>
                    <div className="rc-pill-row four">
                      {([
                        ['none', 'Sem sombra'],
                        ['subtle', 'Sutil'],
                        ['medium', 'Média'],
                        ['strong', 'Intensa'],
                      ] as [ShadowLevel, string][]).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={appearance.shadows === key ? 'active' : ''}
                          onClick={() => onChangeAppearance({ shadows: key })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rc-custom-block">
                    <span>Estilo dos botões principais</span>
                    <div className="rc-pill-row four">
                      {([
                        ['glossy', 'Brilho'],
                        ['solid', 'Sólido'],
                        ['outline', 'Contorno'],
                        ['glass', 'Vidro'],
                      ] as [ButtonStyle, string][]).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={appearance.buttonStyle === key ? 'active' : ''}
                          onClick={() => onChangeAppearance({ buttonStyle: key })}
                        >
                          {label}
                        </button>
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

                <div className="rc-settings-section">
                  <h3>Espaçamento e Disposição</h3>
                  <div className="rc-voice-two-col">
                    <div className="rc-custom-block">
                      <span>Disposição dos painéis (desktop)</span>
                      <div className="rc-pill-row two">
                        {([
                          ['docked', 'Encaixado'],
                          ['floating', 'Flutuante'],
                        ] as [LayoutMode, string][]).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={appearance.layoutMode === key ? 'active' : ''}
                            onClick={() => onChangeAppearance({ layoutMode: key })}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rc-custom-block">
                      <span>Largura da barra lateral</span>
                      <div className="rc-pill-row three">
                        {([
                          [232, 'Estreita'],
                          [264, 'Padrão'],
                          [300, 'Larga'],
                        ] as [number, string][]).map(([w, label]) => (
                          <button
                            key={w}
                            type="button"
                            className={appearance.sidebarWidth === w ? 'active' : ''}
                            onClick={() => onChangeAppearance({ sidebarWidth: w })}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="rc-custom-block">
                    <span>Densidade geral da interface</span>
                    <div className="rc-pill-row four">
                      {([
                        ['compact', 'Compacta'],
                        ['normal', 'Padrão'],
                        ['cozy', 'Confortável'],
                        ['spacious', 'Ampla'],
                      ] as [DensityMode, string][]).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={appearance.density === key ? 'active' : ''}
                          onClick={() => onChangeAppearance({ density: key })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rc-voice-two-col">
                    <div className="rc-custom-block">
                      <span>Estilo das mensagens no chat</span>
                      <div className="rc-pill-row two">
                        {([
                          ['list', 'Lista limpa'],
                          ['cards', 'Cartões separados'],
                        ] as [MessageStyle, string][]).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={appearance.messageStyle === key ? 'active' : ''}
                            onClick={() => onChangeAppearance({ messageStyle: key })}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rc-custom-block">
                      <span>Espaço entre mensagens</span>
                      <div className="rc-pill-row three">
                        {([
                          ['tight', 'Junto'],
                          ['normal', 'Padrão'],
                          ['relaxed', 'Arejado'],
                        ] as [MessageGap, string][]).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={appearance.messageGap === key ? 'active' : ''}
                            onClick={() => onChangeAppearance({ messageGap: key })}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rc-settings-section">
                  <h3>Tipografia e Movimento</h3>
                  <div className="rc-custom-block">
                    <span>Família tipográfica</span>
                    <div className="rc-pill-row three">
                      {([
                        ['futura', 'Futura / Jost'],
                        ['system', 'Sistema (Sans)'],
                        ['mono', 'Monoespaçada'],
                      ] as [FontPreset, string][]).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={appearance.fontPreset === key ? 'active' : ''}
                          onClick={() => onChangeAppearance({ fontPreset: key })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rc-voice-two-col">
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
                      <div className="rc-pill-row three">
                        {([
                          ['normal', 'Normais'],
                          ['snappy', 'Rápidas'],
                          ['reduced', 'Reduzidas'],
                        ] as [MotionMode, string][]).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={appearance.motion === key ? 'active' : ''}
                            onClick={() => onChangeAppearance({ motion: key })}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="rc-appearance-reset-foot">
                    <button
                      type="button"
                      className="rc-secondary"
                      disabled={customAppearanceCount === 0}
                      onClick={onResetAppearance}
                    >
                      Restaurar padrão
                    </button>
                  </div>
                </div>
              </div>
            )}

            {section === 'sounds' && (
              <div className="rc-settings-stack">
                <div className="rc-settings-section">
                  <h3>Sons da interface</h3>
                  <p className="rc-settings-desc">
                    Feedback sonoro sintetizado localmente para entrada em voz, mute, ensurdecer e mensagens.
                  </p>
                  <label className="rc-toggle">
                    <span>Ativar sons da interface</span>
                    <input
                      type="checkbox"
                      checked={prefs.soundsEnabled}
                      onChange={(e) => safe(() => onChangePrefs({ soundsEnabled: e.target.checked }))}
                    />
                  </label>
                  <label className="rc-slider-field">
                    <span>Volume dos sons — {prefs.soundVolume}%</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={prefs.soundVolume}
                      disabled={!prefs.soundsEnabled}
                      onChange={(e) => safe(() => onChangePrefs({ soundVolume: Number(e.target.value) }))}
                    />
                  </label>
                </div>

                <div className="rc-settings-section">
                  <h3>Testar toques</h3>
                  <div className="rc-sound-test-grid">
                    {([
                      ['join', 'Entrar na call'],
                      ['leave', 'Sair da call'],
                      ['mute', 'Mutar mic'],
                      ['unmute', 'Ativar mic'],
                      ['deafen', 'Ensurdecer'],
                      ['undeafen', 'Reativar fones'],
                      ['message', 'Mensagem'],
                      ['reaction', 'Reação'],
                    ] as [SoundCue, string][]).map(([cue, label]) => (
                      <button
                        key={cue}
                        type="button"
                        className="rc-secondary"
                        disabled={!prefs.soundsEnabled}
                        onClick={() => playSound(cue)}
                      >
                        <IcVolume size={14} /> {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {section === 'voice' && (
              <div className="rc-settings-stack rc-voice-settings">
                <section id="rc-vs-voice" className="rc-settings-section">
                  <h3>Voz</h3>
                  <div className="rc-voice-two-col">
                    <label>
                      Microfone
                      <select
                        value={prefs.micDevice}
                        onChange={(e) => safe(() => onChangePrefs({ micDevice: e.target.value }))}
                      >
                        <option value="">Padrão do sistema</option>
                        {devices.mics.map((d, i) => (
                          <option key={d.deviceId || i} value={d.deviceId}>
                            {d.label || `Microfone ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      Alto-falante
                      <select
                        value={prefs.outputDevice}
                        disabled={!caps.outputSelect}
                        onChange={(e) => safe(() => onChangePrefs({ outputDevice: e.target.value }))}
                      >
                        <option value="">Padrão do sistema</option>
                        {devices.outputs.map((d, i) => (
                          <option key={d.deviceId || i} value={d.deviceId}>
                            {d.label || `Saída ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {!caps.outputSelect && (
                    <small className="rc-voice-hint">Este navegador usa a saída de áudio padrão do sistema operacional.</small>
                  )}

                  <div className="rc-voice-two-col">
                    <label className="rc-slider-field">
                      <span>Volume do Microfone — {prefs.inputVolume}%</span>
                      <input
                        type="range"
                        min={0}
                        max={150}
                        value={prefs.inputVolume}
                        onChange={(e) => safe(() => onChangePrefs({ inputVolume: Number(e.target.value) }))}
                      />
                    </label>

                    <label className="rc-slider-field">
                      <span>Volume do Alto-falante — {prefs.outputVolume}%</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={prefs.outputVolume}
                        onChange={(e) => safe(() => onChangePrefs({ outputVolume: Number(e.target.value) }))}
                      />
                    </label>
                  </div>

                  <div className="rc-mic-test-panel">
                    <div className="rc-mic-test-row">
                      <button type="button" className={micTestActive ? 'rc-danger-btn' : 'rc-primary'} onClick={onToggleMicTest}>
                        {micTestActive ? 'Parar teste' : 'Teste do microfone'}
                      </button>
                      <LedMeter
                        level={micTestActive ? micLevel : 0}
                        db={micDb}
                        thresholdDb={!prefs.autoSensitivity ? prefs.sensitivityDb : undefined}
                        bars={32}
                      />
                    </div>
                    <div className="rc-mic-test-foot">
                      <label className="rc-inline-check">
                        <input
                          type="checkbox"
                          checked={micMonitor}
                          onChange={(e) => onToggleMicMonitor(e.target.checked)}
                        />
                        <span>Ouvir meu retorno (use fones para evitar eco)</span>
                      </label>
                      <span className="rc-mic-engine-tag">
                        {micTestActive
                          ? `${micDb} dBFS · ${micTestRnnoise ? 'RNNoise ativo' : engine === 'browser' ? 'Navegador' : 'Sem filtro'}`
                          : 'Testa com supressão de ruído e ganho aplicados'}
                      </span>
                    </div>
                  </div>
                </section>

                <section id="rc-vs-processing" className="rc-settings-section">
                  <h3>Perfil de entrada</h3>
                  <div className="rc-radio-stack">
                    <ProfileRadio
                      active={prefs.inputProfile === 'voice-isolation'}
                      title="Isolamento de Voz"
                      description="Só a sua voz limpa: ativa supressão neural gratuita (RNNoise), eco e ganho automático."
                      onClick={() => applyInputProfile('voice-isolation')}
                    />
                    <ProfileRadio
                      active={prefs.inputProfile === 'studio'}
                      title="Estúdio"
                      description="Áudio puro: microfone aberto sem supressão de ruído, eco ou gate manual."
                      onClick={() => applyInputProfile('studio')}
                    />
                    <ProfileRadio
                      active={prefs.inputProfile === 'custom'}
                      title="Personalizado"
                      description="Modo avançado: escolha manualmente o motor de supressão, filtros e sensibilidade."
                      onClick={() => applyInputProfile('custom')}
                    />
                  </div>

                  <div className="rc-voice-divider" />

                  <label className="rc-toggle">
                    <span>
                      <strong>Ajustar Automaticamente a Sensibilidade de Entrada</strong>
                      <small className="rc-toggle-sub">Controla automaticamente quando o microfone transmite áudio.</small>
                    </span>
                    <input
                      type="checkbox"
                      checked={prefs.autoSensitivity}
                      onChange={(e) =>
                        safe(() =>
                          onChangePrefs({
                            inputProfile: e.target.checked ? prefs.inputProfile : 'custom',
                            autoSensitivity: e.target.checked,
                          }),
                        )
                      }
                    />
                  </label>

                  {!prefs.autoSensitivity && (
                    <div className="rc-gate-box">
                      <label className="rc-slider-field">
                        <span>Sensibilidade manual (Noise Gate) — {prefs.sensitivityDb} dB</span>
                        <input
                          type="range"
                          min={-80}
                          max={-5}
                          step={1}
                          value={prefs.sensitivityDb}
                          onChange={(e) =>
                            safe(() =>
                              onChangePrefs({
                                inputProfile: 'custom',
                                sensitivityDb: Number(e.target.value),
                              }),
                            )
                          }
                        />
                      </label>
                      <small className="rc-voice-hint">
                        Sons abaixo de {prefs.sensitivityDb} dB são silenciados automaticamente antes de ir para a call.
                      </small>
                    </div>
                  )}

                  <div className="rc-voice-divider" />

                  <label className="rc-toggle">
                    <span>
                      <strong>Supressão de ruído</strong>
                      <small className="rc-toggle-sub">Remove ruídos de teclado, ventilador e fundo. Padrão gratuito com RNNoise.</small>
                    </span>
                    <input
                      type="checkbox"
                      checked={prefs.noiseSuppression}
                      onChange={(e) =>
                        safe(() =>
                          onChangePrefs({
                            inputProfile: 'custom',
                            noiseSuppression: e.target.checked,
                            noiseEngine: e.target.checked ? (prefs.noiseEngine === 'off' ? 'rnnoise' : prefs.noiseEngine) : 'off',
                          }),
                        )
                      }
                    />
                  </label>

                  {prefs.noiseSuppression && (
                    <div className="rc-noise-engine-box">
                      <div className="rc-noise-engine-head">
                        <span><IcNoiseWave size={14} /> Motor de supressão</span>
                        <span className="rc-free-badge">100% Gratuito · Local</span>
                      </div>
                      <div className="rc-pill-row three">
                        <button
                          type="button"
                          className={engine === 'rnnoise' ? 'active' : ''}
                          disabled={!caps.rnnoiseReady}
                          onClick={() => setNoiseEngineChoice('rnnoise')}
                        >
                          RNNoise Neural
                        </button>
                        <button
                          type="button"
                          className={engine === 'browser' ? 'active' : ''}
                          disabled={!caps.browserNoiseSuppression}
                          onClick={() => setNoiseEngineChoice('browser')}
                        >
                          Navegador
                        </button>
                        <button
                          type="button"
                          className={engine === 'off' ? 'active' : ''}
                          onClick={() => setNoiseEngineChoice('off')}
                        >
                          Desligado
                        </button>
                      </div>
                      <small className="rc-voice-hint">
                        {engine === 'rnnoise'
                          ? 'RNNoise (Xiph, open source via WebAssembly) roda direto no seu navegador sem custo nem envio externo.'
                          : 'Usando supressão nativa WebRTC do navegador.'}
                      </small>
                    </div>
                  )}

                  <label className="rc-toggle">
                    <span>
                      <strong>Cancelamento de eco</strong>
                      <small className="rc-toggle-sub">Impede que o som de quem fala na call retorne pelo seu microfone.</small>
                    </span>
                    <input
                      type="checkbox"
                      checked={prefs.echoCancellation}
                      disabled={!caps.echoCancellation}
                      onChange={(e) =>
                        safe(() =>
                          onChangePrefs({
                            inputProfile: 'custom',
                            echoCancellation: e.target.checked,
                          }),
                        )
                      }
                    />
                  </label>

                  <label className="rc-toggle">
                    <span>
                      <strong>Ganho automático</strong>
                      <small className="rc-toggle-sub">Normaliza diferenças de volume entre voz baixa e picos no microfone.</small>
                    </span>
                    <input
                      type="checkbox"
                      checked={prefs.autoGainControl}
                      disabled={!caps.autoGainControl}
                      onChange={(e) =>
                        safe(() =>
                          onChangePrefs({
                            inputProfile: 'custom',
                            autoGainControl: e.target.checked,
                          }),
                        )
                      }
                    />
                  </label>
                </section>

                <section id="rc-vs-stream" className="rc-settings-section">
                  <h3>Transmissão e Vídeo</h3>
                  <label>
                    <IcCam size={13} style={{ display: 'inline', verticalAlign: '-2px' }} /> Câmera padrão
                    <select
                      value={prefs.camDevice}
                      onChange={(e) => safe(() => onChangePrefs({ camDevice: e.target.value }))}
                    >
                      <option value="">Padrão do sistema</option>
                      {devices.cams.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Câmera ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    <IcScreen size={13} style={{ display: 'inline', verticalAlign: '-2px' }} /> Qualidade padrão da transmissão
                    <select
                      value={local.quality}
                      onChange={(e) => {
                        local.setQuality(e.target.value as Quality);
                        bumpMedia((n) => n + 1);
                      }}
                    >
                      {Object.entries(QUALITIES).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="rc-custom-block">
                    <span>Foco da captura de tela</span>
                    <div className="rc-pill-row three">
                      {([
                        ['auto', 'Automático'],
                        ['motion', 'Jogar (movimento)'],
                        ['detail', 'Assistir (nitidez)'],
                      ] as [ScreenFocus, string][]).map(([key, label]) => (
                        <button
                          type="button"
                          key={key}
                          className={local.screenFocus === key ? 'active' : ''}
                          onClick={() => {
                            local.setScreenFocus(key);
                            bumpMedia((n) => n + 1);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="rc-toggle">
                    <span>Compartilhar som da aba/janela por padrão</span>
                    <input
                      type="checkbox"
                      checked={screenAudioDesired}
                      onChange={(e) => onChangeScreenAudio(e.target.checked)}
                    />
                  </label>
                </section>

                <section id="rc-vs-sounds" className="rc-settings-section">
                  <h3>Sons da call</h3>
                  <label className="rc-toggle">
                    <span>Sons da interface</span>
                    <input
                      type="checkbox"
                      checked={prefs.soundsEnabled}
                      onChange={(e) => safe(() => onChangePrefs({ soundsEnabled: e.target.checked }))}
                    />
                  </label>
                  <label className="rc-slider-field">
                    <span>Volume dos sons — {prefs.soundVolume}%</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={prefs.soundVolume}
                      disabled={!prefs.soundsEnabled}
                      onChange={(e) => safe(() => onChangePrefs({ soundVolume: Number(e.target.value) }))}
                    />
                  </label>
                  <button
                    type="button"
                    className="rc-secondary"
                    disabled={!prefs.soundsEnabled}
                    onClick={() => playSound('join')}
                  >
                    Testar sons da call
                  </button>
                </section>

                <section id="rc-vs-advanced" className="rc-settings-section">
                  <h3>Avançado e Diagnóstico</h3>
                  <div className="rc-diag-grid">
                    <div>
                      <span>RNNoise AudioWorklet</span>
                      <strong className={caps.rnnoiseReady ? 'ok' : ''}>{caps.rnnoiseReady ? 'Suportado' : 'Fallback'}</strong>
                    </div>
                    <div>
                      <span>Seleção de saída (setSinkId)</span>
                      <strong className={caps.outputSelect ? 'ok' : ''}>{caps.outputSelect ? 'Disponível' : 'Sistema'}</strong>
                    </div>
                    <div>
                      <span>Compartilhar tela</span>
                      <strong className={caps.screenShare ? 'ok' : ''}>{caps.screenShare ? 'Suportado' : 'Indisponível'}</strong>
                    </div>
                    <div>
                      <span>Estado atual na chamada</span>
                      <strong>{local.micOn ? (local.isRnnoiseActive ? 'RNNoise ativo' : 'Mic ativo') : 'Desligado / Mudo'}</strong>
                    </div>
                  </div>
                  {local.rnnoiseFallbackReason && (
                    <small className="rc-voice-hint">Obs.: {local.rnnoiseFallbackReason}</small>
                  )}
                  <div style={{ marginTop: 10 }}>
                    <button type="button" className="rc-secondary" onClick={() => safe(onResetVoicePrefs)}>
                      <IcSettings size={14} /> Restaurar padrões de voz
                    </button>
                  </div>
                </section>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
