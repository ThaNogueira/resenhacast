import { useEffect, useMemo, useRef, useState } from 'react';
import {
  countCustomAppearanceChanges,
  DEFAULT_APPEARANCE,
  type AppearancePrefs,
} from './appearance';
import { AppearanceStudio } from './AppearanceStudio';
import {
  effectiveNoiseEngine,
  voiceProcessingCapabilities,
  type AudioPreferences,
  type InputProfile,
  type NoiseEngine,
} from './audioProcessing';
import type { User, UserCosmetics } from './community';
import { LedMeter, type Theme } from './components';
import { AvatarWithCosmetics, StyledDisplayName } from './cosmetics';
import { CosmeticsStudio, type StudioTab as CosmeticsTab } from './CosmeticsStudio';
import {
  IcBell, IcCam, IcClose, IcEdit, IcLeave, IcLink, IcMic, IcNoiseWave,
  IcPalette, IcScreen, IcSearch, IcSettings, IcSignal, IcUser, IcVolume,
} from './icons';
import { MusicSettings } from './MusicViews';
import { CartinhaConnectionsSettings } from './CartinhaViews';
import { GameActivitySettingsPanel, IcControllerBlue } from './GamePresenceViews';
import { QUALITIES, type MediaRoom, type Quality, type ScreenFocus } from './livekit';
import {
  DEFAULT_PERFORMANCE,
  makePresetPerformance,
  normalizePerformance,
  PERF_PRESET_META,
  type PerfBlurMode,
  type PerformancePrefs,
} from './performance';
import { ProfileEditor } from './ProfileViews';
import { playSound, type SoundCue } from './sounds';

export { LedMeter };

export type VoicePrefs = AudioPreferences & {
  outputVolume: number;
  outputDevice: string;
  micDevice: string;
  camDevice: string;
  soundsEnabled: boolean;
  soundVolume: number;
  viewerSoundsEnabled?: boolean;
};

export type SettingsSection = 'account' | 'profile' | 'connections' | 'games' | 'cosmetics' | 'voice' | 'appearance' | 'performance' | 'sounds';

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

export function SettingsModal({
  user,
  avatarOf,
  initialTab,
  cosmeticsFocusRequest,
  appearanceFocusRequest,
  versionLabel,
  onOpenWhatsNew,
  theme,
  onChangeTheme,
  appearance = DEFAULT_APPEARANCE,
  onChangeAppearance = () => {},
  onResetAppearance = () => {},
  performancePrefs = DEFAULT_PERFORMANCE,
  onChangePerformance = () => {},
  onClearMemoryCache,
  activeMessageCount = 0,
  cachedServersCount = 0,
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
  onServerTagChange,
  onLogout,
  onNotice,
  onError,
  onClose,
}: {
  user: User;
  avatarOf: (value: string, name: string) => string;
  initialTab: SettingsSection;
  cosmeticsFocusRequest?: { tab?: CosmeticsTab; openForge?: boolean; nonce: number } | null;
  appearanceFocusRequest?: { tab?: 'all' | 'themes' | 'glass' | 'layout' | 'type'; nonce: number } | null;
  versionLabel?: string;
  onOpenWhatsNew?: () => void;
  theme: Theme;
  onChangeTheme: (t: Theme) => void;
  appearance?: AppearancePrefs;
  onChangeAppearance?: (patch: Partial<AppearancePrefs>) => void;
  onResetAppearance?: () => void;
  performancePrefs?: PerformancePrefs;
  onChangePerformance?: (next: PerformancePrefs) => void;
  onClearMemoryCache?: () => Promise<string>;
  activeMessageCount?: number;
  cachedServersCount?: number;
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
  onServerTagChange?: (user: User) => void;
  onLogout: () => Promise<void>;
  onNotice?: (msg: string) => void;
  onError: (err: unknown) => void;
  onClose: () => void;
}) {
  const [section, setSection] = useState<SettingsSection>(initialTab);
  const [search, setSearch] = useState('');
  const [showEmail, setShowEmail] = useState(false);
  const [cacheStatus, setCacheStatus] = useState('');
  const [voiceAnchor, setVoiceAnchor] = useState<'voice' | 'processing' | 'stream' | 'sounds' | 'advanced'>('voice');
  const [, bumpMedia] = useState(0);
  const [cosmDraft, setCosmDraft] = useState<UserCosmetics>(() => user.cosmetics || {});
  const [cosmColor, setCosmColor] = useState<string>(() => user.profile_color || '');
  const [cosmBanner, setCosmBanner] = useState<string>(() => user.banner || '');
  const [cosmSaving, setCosmSaving] = useState(false);
  const [cosmSaved, setCosmSaved] = useState('');

  useEffect(() => {
    setCosmDraft(user.cosmetics || {});
    setCosmColor(user.profile_color || '');
    setCosmBanner(user.banner || '');
  }, [user.id, user.cosmetics, user.profile_color, user.banner]);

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
    connections: 'Conexões',
    games: 'Atividade de Jogos',
    cosmetics: 'Cosméticos Nitro',
    voice: 'Voz e vídeo',
    appearance: 'Aparência',
    performance: 'Desempenho e Leveza',
    sounds: 'Notificações e Sons',
  };

  async function saveCosmeticsDraft() {
    if (cosmSaving) return;
    setCosmSaving(true);
    setCosmSaved('');
    try {
      await onSaveProfile({
        display_name: user.display_name,
        cosmetics: cosmDraft,
        profile_color: cosmColor,
        banner: cosmBanner,
      });
      setCosmSaved('Salvo ✓');
      window.setTimeout(() => setCosmSaved(''), 2200);
    } catch (err) {
      onError(err);
    } finally {
      setCosmSaving(false);
    }
  }

  function updatePerfPatch(patch: Partial<PerformancePrefs>) {
    onChangePerformance(normalizePerformance({ ...performancePrefs, ...patch }));
  }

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
            <AvatarWithCosmetics
              avatar={avatarOf(user.avatar, user.display_name)}
              name={user.display_name}
              size={36}
              cosmetics={user.cosmetics}
              presenceStatus={user.presence_status || 'online'}
              showPresence
              dotCutout="var(--bg-deep)"
            />
            <span>
              <strong><StyledDisplayName name={user.display_name} cosmetics={user.cosmetics} /></strong>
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
              {navMatches('conexoes cartinha integracao contas chaveiro colecao cartas spotify last.fm lastfm musica ouvindo') && (
                <button
                  type="button"
                  className={section === 'connections' ? 'selected' : ''}
                  onClick={() => switchSection('connections')}
                >
                  <IcLink size={15} /> Conexões
                  <em className="rc-settings-pill-count">Novo</em>
                </button>
              )}
              {navMatches('atividade jogos rich presence jogando detectar steam lol valorant fortnite minecraft controle') && (
                <button
                  type="button"
                  className={section === 'games' ? 'selected' : ''}
                  onClick={() => switchSection('games')}
                >
                  <IcControllerBlue size={15} /> Atividade de Jogos
                  <em className="rc-settings-pill-count">Novo</em>
                </button>
              )}
              {navMatches('cosmeticos nitro moldura avatar efeito placa nameplate forja nome estilo fonte neon') && (
                <button
                  type="button"
                  className={section === 'cosmetics' ? 'selected' : ''}
                  onClick={() => switchSection('cosmetics')}
                >
                  <span style={{ display: 'inline-flex', width: 15, justifyContent: 'center' }}>✦</span> Cosméticos
                  <em className="rc-settings-pill-count">Novo</em>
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
              {navMatches('desempenho performance leveza ram cpu memoria blur animacoes baixo medio padrao alto cache') && (
                <button
                  type="button"
                  className={section === 'performance' ? 'selected' : ''}
                  onClick={() => switchSection('performance')}
                >
                  <IcSignal size={15} /> Desempenho
                  <em className="rc-settings-pill-count">
                    {performancePrefs.preset === 'low'
                      ? 'Baixo'
                      : performancePrefs.preset === 'medium'
                        ? 'Médio'
                        : performancePrefs.preset === 'high'
                          ? 'Alto'
                          : performancePrefs.preset === 'custom'
                            ? 'Custom'
                            : 'Padrão'}
                  </em>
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
            ['connections', 'Conexões'],
            ['games', 'Jogos'],
            ['cosmetics', 'Cosméticos'],
            ['voice', 'Voz e vídeo'],
            ['appearance', 'Aparência'],
            ['performance', 'Desempenho'],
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {onOpenWhatsNew && (
                <button
                  type="button"
                  className="rc-secondary"
                  style={{ fontSize: 11, padding: '4px 9px' }}
                  onClick={onOpenWhatsNew}
                >
                  ✦ Novidades {versionLabel ? `v${versionLabel}` : ''}
                </button>
              )}
              <span className="rc-esc-hint" aria-hidden="true">ESC</span>
              <button
                type="button"
                className="rc-icon"
                title="Fechar"
                aria-label="Fechar"
                onClick={onClose}
              >
                <IcClose size={17} />
              </button>
            </div>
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
                    <AvatarWithCosmetics
                      avatar={avatarOf(user.avatar, user.display_name)}
                      name={user.display_name}
                      size={66}
                      cosmetics={user.cosmetics}
                      presenceStatus={user.presence_status || 'online'}
                      showPresence
                      dotCutout="var(--bg-panel)"
                    />
                    <div>
                      <strong><StyledDisplayName name={user.display_name} cosmetics={user.cosmetics} /></strong>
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
                onServerTagChange={onServerTagChange}
                onOpenCosmetics={() => switchSection('cosmetics')}
                onOpenConnections={() => switchSection('connections')}
                onLogout={onLogout}
                onError={onError}
              />
            )}

            {section === 'connections' && (
              <>
                <MusicSettings userId={user.id} onNotice={onNotice} />
                <CartinhaConnectionsSettings onError={onError} onNotice={onNotice} />
              </>
            )}

            {section === 'games' && (
              <GameActivitySettingsPanel
                onNotice={onNotice}
                onDownloadDesktop={() => {
                  const a = document.createElement('a');
                  a.href = '/api/desktop/download';
                  a.download = 'ResenhaCast-Setup.exe';
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  onNotice?.('Baixando instalador do ResenhaCast para Windows…');
                }}
              />
            )}

            {section === 'cosmetics' && (
              <CosmeticsStudio
                user={user}
                avatarOf={avatarOf}
                cosmetics={cosmDraft}
                profileColor={cosmColor}
                banner={cosmBanner}
                focusRequest={cosmeticsFocusRequest}
                onChangeCosmetics={setCosmDraft}
                onChangeProfileColor={setCosmColor}
                onChangeBanner={setCosmBanner}
                onSave={() => void saveCosmeticsDraft()}
                saving={cosmSaving}
                savedNotice={cosmSaved}
              />
            )}

            {section === 'appearance' && (
              <AppearanceStudio
                user={user}
                theme={theme}
                appearance={appearance}
                customCount={customAppearanceCount}
                avatarOf={avatarOf}
                focusRequest={appearanceFocusRequest}
                onChangeTheme={onChangeTheme}
                onChangeAppearance={onChangeAppearance}
                onResetAppearance={onResetAppearance}
              />
            )}

            {section === 'performance' && (() => {
              const memInfo = (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
              const heapMb = memInfo ? Math.round(memInfo.usedJSHeapSize / (1024 * 1024)) : null;
              return (
                <div className="rc-settings-stack rc-perf-settings">
                  <section className="rc-settings-section">
                    <div className="rc-perf-head-row">
                      <div>
                        <h3>Modo de desempenho</h3>
                        <p className="rc-settings-desc">
                          Escolha um perfil pronto como em jogos de PC ou ajuste cada recurso abaixo para economizar RAM e CPU.
                        </p>
                      </div>
                      {performancePrefs.preset === 'custom' && (
                        <span className="rc-perf-custom-badge">Personalizado</span>
                      )}
                    </div>

                    <div className="rc-perf-presets" role="radiogroup" aria-label="Predefinições de desempenho">
                      {PERF_PRESET_META.map((item) => {
                        const active = performancePrefs.preset === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={`rc-perf-card is-${item.id} ${active ? 'active' : ''}`}
                            aria-pressed={active}
                            onClick={() => {
                              onChangePerformance(makePresetPerformance(item.id));
                              setCacheStatus('');
                            }}
                          >
                            <div className="rc-perf-card-top">
                              <strong>{item.label}</strong>
                              <span className="rc-perf-badge">{item.badge}</span>
                            </div>
                            <p>{item.summary}</p>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  <section className="rc-settings-section">
                    <h3>Ajustes individuais de leveza</h3>
                    <div className="rc-custom-block">
                      <span>Desfoque e vidro (Backdrop Blur)</span>
                      <div className="rc-pill-row three">
                        {([
                          ['off', 'Desligado (mais rápido)'],
                          ['optimized', 'Otimizado (padrão)'],
                          ['full', 'Completo (alto)'],
                        ] as [PerfBlurMode, string][]).map(([mode, label]) => (
                          <button
                            key={mode}
                            type="button"
                            className={performancePrefs.glassBlur === mode ? 'active' : ''}
                            onClick={() => updatePerfPatch({ glassBlur: mode })}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="rc-toggle">
                      <span>
                        <strong>Animações e transições da interface</strong>
                        <small className="rc-toggle-sub">Desligue para resposta instantânea e menor uso de GPU/CPU.</small>
                      </span>
                      <input
                        type="checkbox"
                        checked={performancePrefs.animations}
                        onChange={(e) => updatePerfPatch({ animations: e.target.checked })}
                      />
                    </label>

                    <label className="rc-toggle">
                      <span>
                        <strong>Sombras, brilhos e relevo 3D</strong>
                        <small className="rc-toggle-sub">Remove camadas pesadas de box-shadow em painéis, cards e menus.</small>
                      </span>
                      <input
                        type="checkbox"
                        checked={performancePrefs.shadows}
                        onChange={(e) => updatePerfPatch({ shadows: e.target.checked })}
                      />
                    </label>

                    <label className="rc-toggle">
                      <span>
                        <strong>Efeitos visuais extras (orbs do Lounge, halos e fundo)</strong>
                        <small className="rc-toggle-sub">Desliga partículas decorativas e animações contínuas em segundo plano.</small>
                      </span>
                      <input
                        type="checkbox"
                        checked={performancePrefs.ambientEffects}
                        onChange={(e) => updatePerfPatch({ ambientEffects: e.target.checked })}
                      />
                    </label>

                    <label className="rc-toggle">
                      <span>
                        <strong>Carregar prévias automáticas de links (YouTube, X, Reels, Spotify)</strong>
                        <small className="rc-toggle-sub">Quando desligado, exibe cartão leve com botão “Carregar prévia” sob demanda.</small>
                      </span>
                      <input
                        type="checkbox"
                        checked={performancePrefs.autoEmbeds}
                        onChange={(e) => updatePerfPatch({ autoEmbeds: e.target.checked })}
                      />
                    </label>

                    <label className="rc-toggle">
                      <span>
                        <strong>Modo econômico para mídia e GIFs</strong>
                        <small className="rc-toggle-sub">Reduz decodificação paralela e evita pré-carregamentos pesados em PCs fracos.</small>
                      </span>
                      <input
                        type="checkbox"
                        checked={performancePrefs.reducedMedia}
                        onChange={(e) => updatePerfPatch({ reducedMedia: e.target.checked })}
                      />
                    </label>

                    <div className="rc-custom-block">
                      <span>Mensagens ativas em memória por chat (mais antigo carrega ao rolar)</span>
                      <div className="rc-pill-row four">
                        {([
                          [60, '60 (Baixo)'],
                          [90, '90 (Médio)'],
                          [120, '120 (Padrão)'],
                          [220, '220 (Alto)'],
                        ] as [number, string][]).map(([limit, label]) => (
                          <button
                            key={limit}
                            type="button"
                            className={performancePrefs.messageLimit === limit ? 'active' : ''}
                            onClick={() => updatePerfPatch({ messageLimit: limit })}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>

                  <section className="rc-settings-section">
                    <h3>Saúde e Memória</h3>
                    <div className="rc-diag-grid">
                      <div>
                        <span>Perfil ativo</span>
                        <strong className="ok">
                          {performancePrefs.preset === 'low'
                            ? 'Baixo (Ultra leve)'
                            : performancePrefs.preset === 'medium'
                              ? 'Médio'
                              : performancePrefs.preset === 'high'
                                ? 'Alto'
                                : performancePrefs.preset === 'custom'
                                  ? 'Personalizado'
                                  : 'Padrão (Otimizado)'}
                        </strong>
                      </div>
                      <div>
                        <span>Memória JS em uso</span>
                        <strong>{heapMb !== null ? `${heapMb} MB` : 'Gerenciada pelo navegador'}</strong>
                      </div>
                      <div>
                        <span>Mensagens na conversa atual</span>
                        <strong>{activeMessageCount}</strong>
                      </div>
                      <div>
                        <span>Servidores em cache local</span>
                        <strong>{cachedServersCount}</strong>
                      </div>
                    </div>
                    <div className="rc-perf-actions-row">
                      {onClearMemoryCache && (
                        <button
                          type="button"
                          className="rc-secondary"
                          onClick={() => {
                            void onClearMemoryCache().then((msg) => setCacheStatus(msg)).catch(onError);
                          }}
                        >
                          Limpar caches em memória
                        </button>
                      )}
                      <button
                        type="button"
                        className="rc-secondary"
                        onClick={() => {
                          onChangePerformance(DEFAULT_PERFORMANCE);
                          setCacheStatus('Restaurado para o Padrão otimizado.');
                        }}
                      >
                        Restaurar Padrão otimizado
                      </button>
                    </div>
                    {cacheStatus && <small className="rc-voice-hint">{cacheStatus}</small>}
                  </section>
                </div>
              );
            })()}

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
                  <label className="rc-toggle">
                    <span>Notificação sonora de espectadores na live</span>
                    <input
                      type="checkbox"
                      checked={prefs.viewerSoundsEnabled !== false}
                      disabled={!prefs.soundsEnabled}
                      onChange={(e) => safe(() => onChangePrefs({ viewerSoundsEnabled: e.target.checked }))}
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
                      ['startup', 'Abrir ResenhaCast'],
                      ['join', 'Entrar na call'],
                      ['leave', 'Sair da call'],
                      ['mute', 'Mutar mic'],
                      ['unmute', 'Ativar mic'],
                      ['deafen', 'Ensurdecer'],
                      ['undeafen', 'Reativar fones'],
                      ['screenStart', 'Iniciar live'],
                      ['screenStop', 'Encerrar live'],
                      ['cinemaStart', 'Iniciar Cineminha'],
                      ['cinemaEnd', 'Encerrar Cineminha'],
                      ['viewerJoin', 'Espectador entrou'],
                      ['viewerLeave', 'Espectador saiu'],
                      ['mention', 'Alerta / Menção'],
                      ['message', 'Mensagem'],
                      ['reaction', 'Reação'],
                      ['error', 'Erro'],
                      ['ringtone', 'Toque (Chamada)'],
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
                        max={200}
                        value={prefs.inputVolume}
                        onChange={(e) => safe(() => onChangePrefs({ inputVolume: Number(e.target.value) }))}
                      />
                    </label>

                    <label className="rc-slider-field">
                      <span>Volume do Alto-falante — {prefs.outputVolume}%</span>
                      <input
                        type="range"
                        min={0}
                        max={200}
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
                  <label className="rc-toggle">
                    <span>Notificação sonora de espectadores na live</span>
                    <input
                      type="checkbox"
                      checked={prefs.viewerSoundsEnabled !== false}
                      disabled={!prefs.soundsEnabled}
                      onChange={(e) => safe(() => onChangePrefs({ viewerSoundsEnabled: e.target.checked }))}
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
