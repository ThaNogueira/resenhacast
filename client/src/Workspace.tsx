import { createTimeline } from './chatTimeline';
import { Suspense, lazy, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { applyAppearance, DEFAULT_APPEARANCE, loadAppearance, type AppearancePrefs } from './appearance';
import { Avatar, LedMeter, ServerTagBadge, RemoteAudio, THEME_OPTIONS, VolumeDuo, DEFAULT_PREFS, loadTheme, applyTheme, type PeerAudioPrefs, type Theme } from './components';
import { AvatarWithCosmetics, NameplateBackdrop, PresenceDot, ProfileEffectLayer, StyledDisplayName } from './cosmetics';
import {
  IcBan, IcCam, IcCamOff, IcChat, IcCheck, IcChevronDown, IcClose, IcCopy, IcDesktop, IcDownloadArrow, IcEdit, IcEye,
  IcHeadphones, IcHeadphonesOff, IcFilm, IcLink, IcMic, IcMicOff, IcNoiseWave, IcPhoneOff, IcPin, IcPlus, IcRadio,
  IcScreen, IcScreenOff, IcSearch, IcSoundpad, IcSettings, IcSignal, IcSparkles, IcStop,
  IcUser, IcUserCheck, IcUserPlus, IcUsers, IcVolume,
} from './icons';
import { RezenhexLogo, RezenhexMascot } from './Rezenhex';
import { BRAND_ASSETS } from './brand';
import { formatResenxSnippet, RESENX_AVATAR, RESENX_BOT_ID } from './ResenXViews';
import { LiveMusic, MusicCard, MusicLine, type MusicTrack } from './MusicViews';
import { GameActivityCard, LiveGames, IcControllerBlue, InlineGameStatus } from './GamePresenceViews';
import {
  DEFAULT_AUDIO_PREFERENCES,
  effectiveNoiseEngine,
  startProcessedMicTest,
  type MicTestSession,
  type NoiseEngine,
} from './audioProcessing';
import { MediaRoom, type Quality } from './livekit';
import { avatarFromFile, bannerBackground } from './profile';
import type { SettingsSection, VoicePrefs } from './SettingsModal';
import type { StudioTab as CosmeticsTab } from './CosmeticsStudio';
import { APP_DISPLAY_VERSION, WHATS_NEW_RELEASE, WHATS_NEW_STORAGE_KEY, type WhatsNewAction } from './whatsNew';
const WhatsNewModal = lazy(() => import('./WhatsNewModal').then(m => ({ default: m.WhatsNewModal })));
import { Signaling } from './signaling';
import {
  api, ApiError, hasPermMask, PERM, type User, type Community, type Detail, type Category, type Channel, type Member,
  type ServerRole, type Voice, type Message, type Event, type RadioState, type StreamViewer, type FriendsState, type DmThread,
  type ExpressionsState, type PresencePreference, type PresenceStatus, type UserCosmetics, type GameActivity,
} from './community';
import './workspace.css';
import { FilePreview } from './ChatExtras';
import type { DesktopDetectedGame, DesktopUpdaterState } from './vite-env';
import type { CallLayout } from './CallStage';
import { ChatPanel, createChatDraft } from './ChatPanel';
import { ConversationTabs, targetKey, type ConversationTab, type TabTarget } from './ConversationTabs';
import { playSound, playStartupOnce, setSoundPreferences } from './sounds';
import { LiveBadge, RadioBadge } from './StreamBadge';
import { StreamPip } from './StreamPip';
import type { ServerSettingsTab } from './ServerSettingsModal';
import { applyPerformance, loadPerformance, type PerformancePrefs } from './performance';

const SettingsModal = lazy(() => import('./SettingsModal').then(m => ({ default: m.SettingsModal })));
const ServerSettingsModal = lazy(() => import('./ServerSettingsModal').then(m => ({ default: m.ServerSettingsModal })));
const TransmitMenu = lazy(() => import('./TransmitMenu').then(m => ({ default: m.TransmitMenu })));
const DesktopScreenPicker = lazy(() => import('./DesktopScreenPicker').then(m => ({ default: m.DesktopScreenPicker })));
import type { CinemaState } from './Cineminha';
const Cineminha = lazy(() => import('./Cineminha'));
const RadinhoModal = lazy(() => import('./RadinhoModal').then(m => ({ default: m.RadinhoModal })));
const CallStage = lazy(() => import('./CallStage').then(m => ({ default: m.CallStage })));
const FriendsView = lazy(() => import('./FriendsView').then(m => ({ default: m.FriendsView })));
const SoundboardPopover = lazy(() => import('./SoundboardPopover').then(m => ({ default: m.SoundboardPopover })));
const EmojiPicker = lazy(() => import('./ChatExtras').then(m => ({ default: m.EmojiPicker })));
const MiniProfilePopover = lazy(() => import('./ProfileViews').then(m => ({ default: m.MiniProfilePopover })));
const DmProfileSidebar = lazy(() => import('./ProfileViews').then(m => ({ default: m.DmProfileSidebar })));
const FullProfileModal = lazy(() => import('./ProfileViews').then(m => ({ default: m.FullProfileModal })));

type Call = { channelId: string; serverId: string; name: string; startedAt: number };
type VoiceContextTarget = { voice: Voice; x: number; y: number };
type Modal = {
  kind: 'server' | 'category' | 'rename-category' | 'delete-category' | 'channel' | 'rename-server' | 'rename-channel' | 'delete-channel' | 'delete-message' | 'join';
  category?: Category;
  channel?: Channel;
  message?: Message;
} | null;
const defaults: VoicePrefs = {
  ...DEFAULT_AUDIO_PREFERENCES,
  outputVolume: 100,
  outputDevice: '',
  micDevice: '',
  camDevice: '',
  soundsEnabled: true,
  soundVolume: 100,
  viewerSoundsEnabled: true,
};
function storedPrefs(): VoicePrefs {
  try {
    const raw = JSON.parse(localStorage.getItem('resenhacast:voice-prefs') || '{}') as Partial<VoicePrefs>;
    const merged: VoicePrefs = { ...defaults, ...raw };
    if (!raw.noiseEngine) {
      merged.noiseEngine = merged.noiseSuppression === false ? 'off' : 'rnnoise';
    }
    return merged;
  } catch {
    return defaults;
  }
}
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase();
const avatar = (value: string, name: string) => value || initials(name);
const compareVoiceParticipants = (a: Voice, b: Voice) => Number(b.screen) - Number(a.screen)
  || a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' })
  || a.userId.localeCompare(b.userId);
const formatDuration = (ms: number) => {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};
const CallDuration = memo(function CallDuration({ startedAt, prefix = '' }: { startedAt: number; prefix?: string }) {
  const [text, setText] = useState(() => formatDuration(Date.now() - startedAt));
  useEffect(() => {
    setText(formatDuration(Date.now() - startedAt));
    const id = window.setInterval(() => setText(formatDuration(Date.now() - startedAt)), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);
  return <>{prefix}{text}</>;
});
const EMPTY_FRIENDS: FriendsState = { friends: [], incoming: [], outgoing: [], blocked: [] };
const DEFAULT_TABS: ConversationTab[] = [{ id: 'pinned', pinned: true, target: { kind: 'home' } }];
const isCompactViewport = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches;

function loadStoredTabs(userId: string): ConversationTab[] {
  try {
    const raw = localStorage.getItem(`resenhacast:tabs:${userId}`);
    if (!raw) return DEFAULT_TABS;
    const parsed = JSON.parse(raw) as ConversationTab[];
    if (!Array.isArray(parsed) || !parsed.length) return DEFAULT_TABS;
    const pinned = parsed[0]?.id === 'pinned' ? { ...parsed[0], pinned: true } : DEFAULT_TABS[0];
    const extras = parsed.slice(1).filter(t => t && t.id && t.id !== 'pinned' && t.target).map(t => ({ ...t, pinned: false }));
    return [pinned, ...extras.slice(0, 11)];
  } catch {
    return DEFAULT_TABS;
  }
}

function IconButton({ title, children, onClick, active = false, disabled = false, danger = false, className = '' }: {
  title: string; children: ReactNode; onClick: () => void; active?: boolean; disabled?: boolean; danger?: boolean; className?: string;
}) {
  return <button type="button" title={title} aria-label={title} aria-pressed={active} disabled={disabled}
    className={`rc-icon ${active ? 'active' : ''} ${danger ? 'danger' : ''} ${className}`} onClick={onClick}>{children}</button>;
}

type VoiceContextMenuProps = {
  target: VoiceContextTarget;
  isSelf: boolean;
  prefs: PeerAudioPrefs;
  hasScreenAudio: boolean;
  watchingScreen: boolean;
  friendStatus: 'friends' | 'outgoing' | 'incoming' | 'blocked_by_me' | 'none';
  inviteServers: Community[];
  roles?: ServerRole[];
  memberRoleIds?: string[];
  canManageRoles: boolean;
  canKick: boolean;
  canBan: boolean;
  isTargetOwner: boolean;
  onChangeAudio: (patch: Partial<PeerAudioPrefs>) => void;
  onProfile: () => void;
  onMention: () => void;
  onMessage: () => void;
  onNote: () => void;
  onWatch: () => void;
  onStopWatch: () => void;
  onInviteToServer: (srv: Community) => void;
  onFriendAction: (action: 'add' | 'accept' | 'remove') => void;
  onBlockToggle: (currentlyBlocked: boolean) => void;
  onToggleRole: (roleId: string) => void;
  onKickMember?: () => void;
  onBanMember?: () => void;
  onToggleMic: () => void;
  onToggleDeafen: () => void;
  onDisconnect: () => void;
  onClose: () => void;
};

function VoiceContextMenu(p: VoiceContextMenuProps) {
  const { target, isSelf, prefs, hasScreenAudio, watchingScreen, onChangeAudio, onClose } = p;
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: target.x, top: target.y });
  const [sub, setSub] = useState<'invite' | 'roles' | null>(null);
  const [flipSubLeft, setFlipSubLeft] = useState(false);

  useLayoutEffect(() => {
    const el = menu.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const left = Math.max(pad, Math.min(target.x, window.innerWidth - rect.width - pad));
    const top = Math.max(pad, Math.min(target.y, window.innerHeight - rect.height - pad));
    setPos({ left, top });
    setFlipSubLeft(left + rect.width + 215 > window.innerWidth);
  }, [target.x, target.y, isSelf, hasScreenAudio, p.canManageRoles, p.inviteServers.length]);

  useEffect(() => {
    const dismiss = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) onClose(); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const closeThen = (action: () => void) => { action(); onClose(); };
  const volPct = `${Math.max(0, Math.min(100, Math.round(prefs.voiceVol / 2)))}%`;
  const friendLabel =
    p.friendStatus === 'friends' ? 'Remover amigo'
    : p.friendStatus === 'incoming' ? 'Aceitar solicitação'
    : p.friendStatus === 'outgoing' ? 'Cancelar solicitação'
    : 'Adicionar amigo';
  const friendAction: 'add' | 'accept' | 'remove' =
    p.friendStatus === 'friends' || p.friendStatus === 'outgoing' ? 'remove'
    : p.friendStatus === 'incoming' ? 'accept'
    : 'add';
  const blocked = p.friendStatus === 'blocked_by_me';
  const showModeration = Boolean(
    !isSelf && (
      (p.canManageRoles && p.roles && p.roles.length > 0) ||
      (p.canKick && !p.isTargetOwner && p.onKickMember) ||
      (p.canBan && !p.isTargetOwner && p.onBanMember)
    ),
  );

  return (
    <div
      ref={menu}
      className="rc-voice-context"
      role="menu"
      aria-label={`Opções para ${target.voice.name}`}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={event => event.preventDefault()}
    >
      {isSelf ? (
        <>
          <button type="button" role="menuitem" onClick={() => closeThen(p.onProfile)}>
            <span>Meu perfil</span>
          </button>
          <button type="button" role="menuitem" disabled={target.voice.deafened} onClick={() => closeThen(p.onToggleMic)}>
            <span>{target.voice.mic ? 'Silenciar microfone' : 'Ativar microfone'}</span>
          </button>
          <button type="button" role="menuitem" onClick={() => closeThen(p.onToggleDeafen)}>
            <span>{target.voice.deafened ? 'Reativar áudio' : 'Ensurdecer'}</span>
          </button>
          <div className="rc-context-separator" />
          <button type="button" role="menuitem" className="danger" onClick={() => closeThen(p.onDisconnect)}>
            <span>Sair da chamada</span>
          </button>
        </>
      ) : (
        <>
          <button type="button" role="menuitem" onClick={() => closeThen(p.onProfile)}>
            <span>Perfil</span>
          </button>
          <button type="button" role="menuitem" onClick={() => closeThen(p.onMention)}>
            <span>Mencionar</span>
          </button>
          <button type="button" role="menuitem" onClick={() => closeThen(p.onMessage)}>
            <span>Mensagem</span>
          </button>
          <button type="button" role="menuitem" className="has-subtext" onClick={() => closeThen(p.onNote)}>
            <span className="rc-context-stack">
              <strong>Adicionar nota</strong>
              <small>Visível apenas para você</small>
            </span>
          </button>

          <div className="rc-context-separator" />

          <label className="rc-context-volume">
            <span className="rc-context-vol-head">
              <span>Volume do usuário</span>
              <output>{prefs.voiceVol}%</output>
            </span>
            <input
              aria-label={`Volume de ${target.voice.name}`}
              type="range"
              min={0}
              max={200}
              value={prefs.voiceVol}
              style={{ '--vol-pct': volPct } as React.CSSProperties}
              onChange={event => onChangeAudio({ voiceVol: Number(event.target.value) })}
            />
          </label>

          <div className="rc-context-separator" />

          <label className="rc-context-check">
            <span>Silenciar</span>
            <input
              aria-label={`Silenciar voz de ${target.voice.name}`}
              type="checkbox"
              checked={prefs.voiceMuted}
              onChange={event => onChangeAudio({ voiceMuted: event.target.checked })}
            />
            <span className="rc-context-box" aria-hidden="true">{prefs.voiceMuted && <IcCheck size={12} />}</span>
          </label>

          <label className="rc-context-check">
            <span>Silenciar efeitos sonoros</span>
            <input
              aria-label={`Silenciar efeitos sonoros de ${target.voice.name}`}
              type="checkbox"
              checked={Boolean(prefs.sbMuted)}
              onChange={event => onChangeAudio({ sbMuted: event.target.checked })}
            />
            <span className="rc-context-box" aria-hidden="true">{prefs.sbMuted && <IcCheck size={12} />}</span>
          </label>

          <label className="rc-context-check">
            <span>Desativar vídeo</span>
            <input
              aria-label={`Desativar vídeo de ${target.voice.name}`}
              type="checkbox"
              checked={Boolean(prefs.videoOff)}
              onChange={event => onChangeAudio({ videoOff: event.target.checked })}
            />
            <span className="rc-context-box" aria-hidden="true">{prefs.videoOff && <IcCheck size={12} />}</span>
          </label>

          {target.voice.screen && (
            <>
              <div className="rc-context-separator" />
              <button
                type="button"
                role="menuitem"
                onClick={() => closeThen(watchingScreen ? p.onStopWatch : p.onWatch)}
              >
                <span>{watchingScreen ? 'Parar de assistir' : 'Ver transmissão'}</span>
              </button>
              {hasScreenAudio && (
                <label className="rc-context-check">
                  <span>Silenciar transmissão</span>
                  <input
                    aria-label={`Silenciar transmissão de ${target.voice.name}`}
                    type="checkbox"
                    checked={prefs.screenMuted}
                    onChange={event => onChangeAudio({ screenMuted: event.target.checked })}
                  />
                  <span className="rc-context-box" aria-hidden="true">{prefs.screenMuted && <IcCheck size={12} />}</span>
                </label>
              )}
            </>
          )}

          <div className="rc-context-separator" />

          {p.inviteServers.length > 0 && (
            <div
              className="rc-context-subwrap"
              onMouseEnter={() => setSub('invite')}
              onMouseLeave={() => setSub(cur => cur === 'invite' ? null : cur)}
            >
              <button
                type="button"
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={sub === 'invite'}
                className={sub === 'invite' ? 'active' : ''}
                onClick={() => setSub(cur => cur === 'invite' ? null : 'invite')}
              >
                <span>Convidar para o servidor</span>
                <span className="rc-context-arrow" aria-hidden="true">›</span>
              </button>
              {sub === 'invite' && (
                <div className={`rc-context-submenu ${flipSubLeft ? 'flip-left' : ''}`} role="menu">
                  {p.inviteServers.map(srv => (
                    <button key={srv.id} type="button" role="menuitem" onClick={() => closeThen(() => p.onInviteToServer(srv))}>
                      <span>{srv.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {p.friendStatus !== 'blocked_by_me' && (
            <button type="button" role="menuitem" onClick={() => closeThen(() => p.onFriendAction(friendAction))}>
              <span>{friendLabel}</span>
            </button>
          )}

          <button type="button" role="menuitem" className={blocked ? '' : 'danger'} onClick={() => closeThen(() => p.onBlockToggle(blocked))}>
            <span>{blocked ? 'Desbloquear' : 'Bloquear'}</span>
          </button>

          {showModeration && (
            <>
              <div className="rc-context-separator" />
              {p.canManageRoles && p.roles && p.roles.length > 0 && (
                <div
                  className="rc-context-subwrap"
                  onMouseEnter={() => setSub('roles')}
                  onMouseLeave={() => setSub(cur => cur === 'roles' ? null : cur)}
                >
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={sub === 'roles'}
                    className={sub === 'roles' ? 'active' : ''}
                    onClick={() => setSub(cur => cur === 'roles' ? null : 'roles')}
                  >
                    <span>Cargos</span>
                    <span className="rc-context-arrow" aria-hidden="true">›</span>
                  </button>
                  {sub === 'roles' && (
                    <div className={`rc-context-submenu ${flipSubLeft ? 'flip-left' : ''}`} role="menu">
                      {[...p.roles].sort((a, b) => b.position - a.position).map(role => {
                        const assigned = Boolean(p.memberRoleIds?.includes(role.id));
                        return (
                          <button
                            key={role.id}
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={assigned}
                            className="rc-context-role-item"
                            onClick={() => p.onToggleRole(role.id)}
                          >
                            <span className="rc-context-role-dot" style={{ background: role.color || '#94a3b8' }} />
                            <span className="rc-context-role-name">{role.name}</span>
                            <span className={`rc-context-box ${assigned ? 'checked' : ''}`} aria-hidden="true">
                              {assigned && <IcCheck size={11} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              {p.canKick && !p.isTargetOwner && p.onKickMember && (
                <button type="button" role="menuitem" className="danger" onClick={() => closeThen(p.onKickMember!)}>
                  <span>Expulsar do servidor</span>
                </button>
              )}
              {p.canBan && !p.isTargetOwner && p.onBanMember && (
                <button type="button" role="menuitem" className="danger" onClick={() => closeThen(p.onBanMember!)}>
                  <span>Banir do servidor</span>
                </button>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function Dialog({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    (box.current?.querySelector<HTMLElement>('input,select,textarea') || box.current?.querySelector<HTMLElement>('button'))?.focus();
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') closeRef.current();
      if (event.key === 'Tab') {
        const items = [...(box.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,[tabindex="0"]') || [])];
        const first = items[0], last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); previous?.focus(); };
  }, []);
  return <div className="rc-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className={`rc-dialog ${className}`} role="dialog" aria-modal="true" aria-label={title} ref={box}>
      <header><h2>{title}</h2><IconButton title="Fechar" onClick={onClose}><IcClose /></IconButton></header>{children}
    </div>
  </div>;
}

function Auth({ onLogin }: { onLogin: (user: User) => void }) {
  const isDesktopApp = Boolean(window.resenhaDesktop?.isDesktop);
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [desktopGoogle, setDesktopGoogle] = useState<{ id: string; secret: string; authUrl: string } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const authError = params.get('auth_error');
    if (authError) {
      setError(authError);
      params.delete('auth_error');
      const nextSearch = params.toString();
      history.replaceState(null, '', `${location.pathname}${nextSearch ? `?${nextSearch}` : ''}`);
    }
    let cancelled = false;
    api<{ google?: boolean }>('/auth/providers')
      .then(result => { if (!cancelled) setGoogleEnabled(Boolean(result.google)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!desktopGoogle) return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const res = await api<{ status: string; user?: User }>('/auth/google/desktop-exchange', 'POST', {
          id: desktopGoogle.id,
          secret: desktopGoogle.secret,
        });
        if (!cancelled && res.status === 'ready' && res.user) {
          setDesktopGoogle(null);
          window.resenhaDesktop?.focusWindow?.();
          onLogin(res.user);
        }
      } catch (e) {
        if (!cancelled) {
          setDesktopGoogle(null);
          setError((e as Error).message || 'Falha na autenticação com o Google.');
        }
      }
    }, 1200);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [desktopGoogle, onLogin]);

  async function startDesktopGoogle() {
    setError('');
    setBusy(true);
    try {
      const res = await api<{ id: string; secret: string; authUrl: string }>('/auth/google/desktop-init', 'POST', {});
      setDesktopGoogle(res);
      await window.resenhaDesktop?.openExternal?.(res.authUrl);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    try {
      const result = await api<{ user: User }>(register ? '/auth/register' : '/auth/login', 'POST', Object.fromEntries(form));
      onLogin(result.user);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const googleHref = location.pathname.startsWith('/invite/')
    ? `/api/auth/google?next=${encodeURIComponent(location.pathname)}`
    : '/api/auth/google';
  return <div className={`rc-auth ${isDesktopApp ? 'is-desktop' : ''}`}>
    {isDesktopApp && (
      <header className="rc-desktop-titlebar rc-auth-titlebar">
        <div className="rc-dt-brand"><RezenhexLogo size={17} variant="mark" /><strong>Resenha Cast</strong></div>
        <div className="rc-dt-actions">
          <button type="button" className="rc-dt-win-btn" title="Minimizar" onClick={() => window.resenhaDesktop?.windowControls.minimize()}>─</button>
          <button type="button" className="rc-dt-win-btn" title="Maximizar" onClick={() => window.resenhaDesktop?.windowControls.maximize()}>□</button>
          <button type="button" className="rc-dt-win-btn is-close" title="Fechar" onClick={() => window.resenhaDesktop?.windowControls.close()}>✕</button>
        </div>
      </header>
    )}
    <div className="rc-auth-grid" aria-hidden="true" />
    <div className="rc-auth-brand"><RezenhexLogo size={92} variant="vertical" alt="Resenha Cast" /></div>
    <form className="rc-auth-form" onSubmit={submit}>
      <span className="rc-eyebrow">SEU ESPAÇO. SUA GALERA.</span>
      <h1>{register ? 'Sua próxima resenha começa aqui.' : 'Bom ter você de volta.'}</h1>
      <p>Conversa, voz, radinho e tela compartilhada. Tudo no mesmo lugar.</p>
      {register ? <><label>Nome de usuário<input name="username" autoComplete="username" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" placeholder="como a galera te chama" /></label>
        <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="voce@exemplo.com" /></label></>
        : <label>Username ou email<input name="login" autoComplete="username" required placeholder="seu username ou email" /></label>}
      <label>Senha<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 8 : 1} maxLength={128} placeholder={register ? 'Pelo menos 8 caracteres' : 'Sua senha'} /></label>
      {error && <p className="rc-error" role="alert">{error}</p>}
      <button className="rc-primary" disabled={busy}>{busy ? 'Só um instante…' : register ? 'Criar minha conta' : 'Entrar'}</button>
      {googleEnabled && <>
        <div className="rc-auth-divider" aria-hidden="true"><span>ou</span></div>
        {isDesktopApp ? (
          desktopGoogle ? (
            <div className="rc-desktop-oauth-wait" role="status">
              <span className="rc-oauth-spinner" aria-hidden="true" />
              <div>
                <strong>Aguardando conexão com o Google aberto no navegador…</strong>
                <small>Conclua o login no seu navegador. O aplicativo entrará automaticamente.</small>
              </div>
              <div className="rc-oauth-wait-actions">
                <button type="button" className="rc-secondary" onClick={() => void window.resenhaDesktop?.openExternal?.(desktopGoogle.authUrl)}>Abrir navegador novamente</button>
                <button type="button" className="rc-secondary" onClick={() => setDesktopGoogle(null)}>Cancelar</button>
              </div>
            </div>
          ) : (
            <button type="button" className="rc-google-btn" disabled={busy} onClick={() => void startDesktopGoogle()}>
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z" />
            <path fill="#34A853" d="M3.6 7.4l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.4z" />
            <path fill="#FBBC05" d="M12 21.5c2.5 0 4.6-.8 6.2-2.3l-2.9-2.4c-.8.5-1.8.9-3.3.9-2.5 0-4.7-1.7-5.4-4l-3.2 2.5c1.5 3.1 4.8 5.3 8.6 5.3z" />
            <path fill="#4285F4" d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.2-1 2.2-2.1 2.9l2.9 2.4c1.7-1.6 2.9-4 2.9-7.6z" />
          </svg>
              <span>Continuar com Google no navegador</span>
            </button>
          )
        ) : (
          <a className="rc-google-btn" href={googleHref}>
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z" />
            <path fill="#34A853" d="M3.6 7.4l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.4z" />
            <path fill="#FBBC05" d="M12 21.5c2.5 0 4.6-.8 6.2-2.3l-2.9-2.4c-.8.5-1.8.9-3.3.9-2.5 0-4.7-1.7-5.4-4l-3.2 2.5c1.5 3.1 4.8 5.3 8.6 5.3z" />
            <path fill="#4285F4" d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.2-1 2.2-2.1 2.9l2.9 2.4c1.7-1.6 2.9-4 2.9-7.6z" />
          </svg>
            <span>Continuar com Google</span>
          </a>
        )}
      </>}
      <p className="rc-auth-switch">{register ? 'Já tem uma conta?' : 'Chegando agora?'} <button type="button" onClick={() => { setRegister(!register); setError(''); }}>{register ? 'Entrar' : 'Criar conta'}</button></p>
      <small>Servidores privados. Você escolhe quem participa.</small>
    </form></div>;
}

type MemberActions = {
  inspect: (id: string, point: { x: number; y: number }) => void;
  watch: (voice: Voice) => void;
  getVoice?: (id: string) => Voice | undefined;
  contextMenu?: (member: Member, voice: Voice | undefined, point: { x: number; y: number }) => void;
  renderLive?: (voice: Voice) => ReactNode;
};

const EMPTY_TYPING_USERS: string[] = [];

const MemberRow = memo(function MemberRow({
  member,
  online,
  roleColor,
  inVoice,
  isSpeaking,
  screenVoice,
  actions,
}: {
  member: Member;
  online: boolean;
  roleColor?: string;
  inVoice: boolean;
  isSpeaking: boolean;
  screenVoice?: Voice;
  actions: { current: MemberActions };
}) {
  const np = member.cosmetics?.nameplate;
  const pStatus = member.presence_status ?? (online ? 'online' : 'offline');
  return (
    <div
      className={`rc-member ${online ? '' : 'offline'} ${np ? 'rc-has-nameplate' : ''}`}
      onContextMenu={event => {
        if (!actions.current.contextMenu) return;
        event.preventDefault();
        actions.current.contextMenu(member, actions.current.getVoice?.(member.id), { x: event.clientX, y: event.clientY });
      }}
    >
      <NameplateBackdrop nameplate={np} />
      <button onClick={e => actions.current.inspect(member.id, { x: e.clientX, y: e.clientY })}>
        <AvatarWithCosmetics
          avatar={avatar(member.avatar, member.display_name)}
          name={member.display_name}
          size={32}
          speaking={isSpeaking}
          cosmetics={member.cosmetics}
          presenceStatus={pStatus}
          showPresence
          dotCutout="var(--bg-deep)"
        />
        <span>
          <strong style={roleColor ? { color: roleColor } : undefined}>
            <StyledDisplayName name={member.display_name} cosmetics={member.cosmetics} fallbackColor={roleColor} />
            {member.profile_tag && <span className="rc-msg-user-tag">{member.profile_tag}</span>}
            <ServerTagBadge tag={member.server_tag} />
            {member.role === 'owner' && <b title="Owner"> ♛</b>}
          </strong>
          {online && member.activity ? (
            <small className="rc-sub-has-game">
              <InlineGameStatus activity={member.activity} hasExtraStatus={Boolean(inVoice || member.custom_status)} />
            </small>
          ) : (
            <MusicLine id={member.id}><small>{inVoice ? 'Em voz' : (member.custom_status || (pStatus === 'dnd' ? 'Não perturbar' : pStatus === 'idle' ? 'Ausente' : online ? 'Disponível' : 'Offline'))}</small></MusicLine>
          )}
        </span>
      </button>
      {screenVoice && (actions.current.renderLive ? actions.current.renderLive(screenVoice) : (
        <button type="button" className="rc-live" onClick={e => { e.stopPropagation(); actions.current.inspect(screenVoice.userId, { x: e.clientX, y: e.clientY }); }}>AO VIVO</button>
      ))}
    </div>
  );
});

const MemberSections = memo(function MemberSections({ members, roles, voices, memberColorMap, actions }: {
  members: Member[];
  roles: Detail['roles'];
  voices: Voice[];
  memberColorMap: Map<string, string>;
  actions: { current: MemberActions };
}) {
  const sections = useMemo(() => {
    const hoistedRoles = [...(roles || [])].filter(r => r.hoist).sort((a, b) => b.position - a.position);
    const assignedOnline = new Set<string>();
    const sections: { key: string; label: string; color?: string; online: boolean; members: typeof members }[] = [];
    for (const role of hoistedRoles) {
      const list = members.filter(m => m.online && !assignedOnline.has(m.id) && m.role_ids?.includes(role.id));
      if (list.length) {
        list.forEach(m => assignedOnline.add(m.id));
        sections.push({ key: `role-${role.id}`, label: role.name.toUpperCase(), color: role.color, online: true, members: list });
      }
    }
    const restOnline = members.filter(m => m.online && !assignedOnline.has(m.id));
    if (restOnline.length) sections.push({ key: 'online', label: 'ONLINE', online: true, members: restOnline });
    const offlineMembers = members.filter(m => !m.online);
    if (offlineMembers.length) sections.push({ key: 'offline', label: 'OFFLINE', online: false, members: offlineMembers });
    return sections;
  }, [members, roles]);
  const byUser = useMemo(() => new Map(voices.map(v => [v.userId, v])), [voices]);
  return sections.map(sec => (
    <section key={sec.key}>
      <h3 style={sec.color ? { color: sec.color } : undefined}>{sec.label} — {sec.members.length}</h3>
      {sec.members.map(member => {
        const v = byUser.get(member.id);
        return (
          <MemberRow
            key={member.id}
            member={member}
            online={sec.online}
            roleColor={memberColorMap.get(member.id)}
            inVoice={Boolean(v)}
            isSpeaking={Boolean(v?.speaking)}
            screenVoice={v?.screen ? v : undefined}
            actions={actions}
          />
        );
      })}
    </section>
  ));
});

// The live path normally appends. HTTP echoes, edits and out-of-order delivery
// still replace or insert at the correct id without sorting the whole history.
function upsertMessage(rows: Message[], message: Message) {
  if (!rows.length || rows[rows.length - 1].id < message.id) return [...rows, message];
  const index = rows.findIndex(row => row.id >= message.id);
  const next = rows.slice();
  if (rows[index].id === message.id) next[index] = message;
  else next.splice(index, 0, message);
  return next;
}

export default function Workspace() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [servers, setServers] = useState<Community[]>([]);
  const [serverDetails, setServerDetails] = useState<Record<string, Detail>>({});
  const [serverId, setServerId] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [selected, setSelected] = useState<Channel | null>(null);
  const [homeView, setHomeView] = useState<'hub' | 'friends' | 'dm'>('hub');
  const [friendsState, setFriendsState] = useState<FriendsState>(EMPTY_FRIENDS);
  const [dmThreads, setDmThreads] = useState<DmThread[]>([]);
  const [activeDmId, setActiveDmId] = useState('');
  const [dmProfileOpen, setDmProfileOpen] = useState(() => !isCompactViewport());
  const [unreadDms, setUnreadDms] = useState<Record<string, number>>({});
  const [dmTypingMap, setDmTypingMap] = useState<Record<string, Record<string, { name: string; until: number }>>>({});
  const [tabs, setTabs] = useState<ConversationTab[]>(DEFAULT_TABS);
  const [activeTabId, setActiveTabId] = useState('pinned');
  const [tabSwitcherOpen, setTabSwitcherOpen] = useState(false);

  const [hasMore, setHasMore] = useState(false);
  const [timeline] = useState(() => createTimeline(() => setHasMore(true)));
  const setMessages = timeline.set;
  useEffect(() => timeline.cancel, [timeline]);
  const activeLastReadId = useRef(0);
  const [loadedConvoKey, setLoadedConvoKey] = useState('');
  const historyGeneration = useRef(0);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [unreadChannels, setUnreadChannels] = useState<Record<string, number>>({});
  const [mentionChannels, setMentionChannels] = useState<Record<string, { count: number; serverId: string }>>({});
  const [mentionToast, setMentionToast] = useState<{
    serverId: string;
    channelId: string;
    author: string;
    channelName: string;
    serverName: string;
    preview: string;
  } | null>(null);
  const [typingMap, setTypingMap] = useState<Record<string, Record<string, { name: string; until: number }>>>({});
  const lastTypingSent = useRef(0);
  const [draftStore] = useState(createChatDraft);
  const setDraft = draftStore.set;
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentSpoiler, setAttachmentSpoiler] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const selection = useRef({ start: 0, end: 0 });
  const [sending, setSending] = useState(false);
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [call, setCall] = useState<Call | null>(null);
  const memberActions = useRef<MemberActions>({} as MemberActions);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [callView, setCallView] = useState(false);
  const [callChatOpen, setCallChatOpen] = useState(false);
  const [watching, setWatching] = useState<string | null>(null);
  const [watchedStreams, setWatchedStreams] = useState<string[]>([]);
  const [primaryStream, setPrimaryStream] = useState<string | null>(null);
  const [pipStreamKey, setPipStreamKey] = useState<string | null>(null);
  const [pipHidden, setPipHidden] = useState(false);
  const [streamViewers, setStreamViewers] = useState<Record<string, Record<string, StreamViewer[]>>>({});
  const [streamThumbs, setStreamThumbs] = useState<Record<string, Record<string, number>>>({});
  const [cinemaPipSlot, setCinemaPipSlot] = useState<HTMLDivElement | null>(null);
  const [cinemaVolume, setCinemaVolume] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('resenhacast:cinema-volume'));
      if (Number.isFinite(saved) && saved >= 0 && saved <= 2) return saved;
    } catch { /* ok */ }
    return 1;
  });
  const [cinemaMuted, setCinemaMuted] = useState(() => {
    try { return localStorage.getItem('resenhacast:cinema-muted') === '1'; } catch { return false; }
  });
  const pendingWatchRef = useRef<string | null>(null);
  const [callLayout, setCallLayout] = useState<CallLayout>('mixed');
  const [focusedCamera, setFocusedCamera] = useState<string | null>(null);
  const isDesktopApp = Boolean(window.resenhaDesktop?.isDesktop);
  const [transmitOpen, setTransmitOpen] = useState(false);
  const [desktopPickerOpen, setDesktopPickerOpen] = useState(false);
  const [screenAudioDesired, setScreenAudioDesired] = useState(true);
  const [screenShareVolume, setScreenShareVolume] = useState(100);
  const [desktopUpdater, setDesktopUpdater] = useState<DesktopUpdaterState>({ state: 'idle', version: '' });
  const [desktopMaximized, setDesktopMaximized] = useState(false);
  const [webUpdateReady, setWebUpdateReady] = useState(false);
  const initialBuildIdRef = useRef('');
  const lastPrefetchRef = useRef<Record<string, number>>({});
  const lastBadgeLabelRef = useRef('');
  const [radinhoOpen, setRadinhoOpen] = useState(false);
  const [cinemaOpen, setCinemaOpen] = useState(false);
  const [cinemaBrowseChannelId, setCinemaBrowseChannelId] = useState('');
  const lastVoiceByServerRef = useRef<Record<string, string>>({});
  const [cinexProfile, setCinexProfile] = useState(false);
  const [radexProfile, setRadexProfile] = useState(false);
  const [resenxProfile, setResenxProfile] = useState(false);
  const [listenRadio, setListenRadio] = useState(false);
  const pendingRadioListenRef = useRef<string | null>(null);
  const changingAudio = useRef(false);
  const [cinemaState, setCinemaState] = useState<CinemaState | null>(null);
  const [cinemaMagnet, setCinemaMagnet] = useState<Record<string, any> | null>(null);
  const [cinemaRevision, setCinemaRevision] = useState(0);
  const [cinemaStage, setCinemaStage] = useState<HTMLDivElement | null>(null);
  const [watchCinema, setWatchCinema] = useState(false);
  function joinCinema() {
    setSidebarOpen(false);
    setCinemaOpen(false);
    setWatchCinema(true);
    setCallView(true);
    const chId = current.current.call?.channelId;
    if (chId) watchStream(`cinema:${chId}`);
  }
  const cinemaId = useRef<string | null>(null);
  function resetCinema() {
    const chId = current.current.call?.channelId;
    if (chId) {
      setWatchedStreams(prev => prev.filter(k => k !== `cinema:${chId}`));
      setPrimaryStream(prev => (prev === `cinema:${chId}` ? null : prev));
      setPipStreamKey(prev => (prev === `cinema:${chId}` ? null : prev));
    }
    cinemaId.current = null;
    setWatchCinema(false);
    setCinemaState(null);
    setCinemaMagnet(prev => (prev && prev.storageMode === 'permanent' && !prev.permanentVideoId ? prev : null));
  }
  function watchStream(streamKey: string) {
    setWatchedStreams(prev => prev.includes(streamKey) ? prev : [...prev, streamKey]);
    if (streamKey.startsWith('screen:')) {
      const targetId = streamKey.slice('screen:'.length);
      local.setScreenSubscribed(targetId, true);
      setWatching(targetId);
    } else if (streamKey.startsWith('cinema:')) {
      setWatchCinema(true);
    }
    setPipHidden(false);
    setCallLayout(prev => (prev === 'participants' || prev === 'cameras') ? 'mixed' : prev);
    setCallView(true);
    socket.current?.send({ type: 'stream:watch', streamKey });
  }
  function unwatchStream(streamKey: string) {
    setWatchedStreams(prev => prev.filter(k => k !== streamKey));
    setPrimaryStream(prev => prev === streamKey ? null : prev);
    setPipStreamKey(prev => prev === streamKey ? null : prev);
    if (streamKey.startsWith('screen:')) {
      const targetId = streamKey.slice('screen:'.length);
      local.setScreenSubscribed(targetId, false);
      setWatching(prev => prev === targetId ? null : prev);
    } else if (streamKey.startsWith('cinema:')) {
      setWatchCinema(false);
    }
    socket.current?.send({ type: 'stream:unwatch', streamKey });
  }
  function thumbUrlFor(serverId: string, channelId: string, streamKey: string): string | null {
    const ts = streamThumbs[channelId]?.[streamKey];
    if (!ts) return null;
    const sep = streamKey.indexOf(':');
    if (sep <= 0) return null;
    const kind = streamKey.slice(0, sep);
    const targetId = streamKey.slice(sep + 1);
    return `/api/streams/thumb/${encodeURIComponent(serverId)}/${encodeURIComponent(channelId)}/${kind}/${encodeURIComponent(targetId)}?t=${ts}`;
  }
  const [roomRadio, setRoomRadio] = useState<RadioState | null>(null);
  const [localRadio, setLocalRadio] = useState<{ name: string; url: string } | null>(null);
  const [radioVolume, setRadioVolume] = useState(35);
  const radioAudioRef = useRef<HTMLAudioElement>(null);
  const [connection, setConnection] = useState('disconnected');
  const [musicTracks, setMusicTracks] = useState(() => new Map<string, MusicTrack>());
  const [realtime, setRealtime] = useState(false);
  const [joining, setJoining] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [membersOpen, setMembersOpen] = useState(() => !isCompactViewport());
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 900px)');
    const onChange = (e: MediaQueryListEvent) => {
      setSidebarOpen(false);
      if (e.matches) {
        setMembersOpen(false);
        setDmProfileOpen(false);
        setCallChatOpen(false);
      } else {
        setMembersOpen(true);
        setDmProfileOpen(true);
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [settings, setSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsSection>('profile');
  const [cosmeticsFocus, setCosmeticsFocus] = useState<{ tab?: CosmeticsTab; openForge?: boolean; nonce: number } | null>(null);
  const [appearanceFocus, setAppearanceFocus] = useState<{ tab?: 'all' | 'themes' | 'glass' | 'layout' | 'type'; nonce: number } | null>(null);
  const [whatsNewOpen, setWhatsNewOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(WHATS_NEW_STORAGE_KEY) !== WHATS_NEW_RELEASE.releaseId;
    } catch {
      return false;
    }
  });
  const markWhatsNewSeen = useCallback(() => {
    try {
      localStorage.setItem(WHATS_NEW_STORAGE_KEY, WHATS_NEW_RELEASE.releaseId);
    } catch {}
  }, []);
  const closeWhatsNew = useCallback(() => {
    markWhatsNewSeen();
    setWhatsNewOpen(false);
  }, [markWhatsNewSeen]);
  const handleWhatsNewNavigate = useCallback((action: WhatsNewAction) => {
    markWhatsNewSeen();
    setWhatsNewOpen(false);
    if (isCompactViewport()) {
      setMembersOpen(false);
      setDmProfileOpen(false);
      setCallChatOpen(false);
      setSidebarOpen(false);
    }
    if (action.kind === 'cosmetics') {
      setCosmeticsFocus({ tab: action.tab, openForge: action.openForge, nonce: Date.now() });
      setSettingsTab('cosmetics');
    } else if (action.kind === 'settings') {
      setSettingsTab(action.section);
    } else {
      setAppearanceFocus({ tab: action.tab || 'themes', nonce: Date.now() });
      setSettingsTab('appearance');
    }
    setSettings(true);
  }, [markWhatsNewSeen]);
  const [theme, setTheme] = useState(loadTheme);
  const [appearance, setAppearance] = useState<AppearancePrefs>(loadAppearance);
  const [performancePrefs, setPerformancePrefs] = useState<PerformancePrefs>(loadPerformance);
  const performancePrefsRef = useRef(performancePrefs);
  performancePrefsRef.current = performancePrefs;
  const [skinMenuOpen, setSkinMenuOpen] = useState(false);
  const [noiseOpen, setNoiseOpen] = useState(false);
  const [micMenuOpen, setMicMenuOpen] = useState(false);
  const [audioMenuOpen, setAudioMenuOpen] = useState(false);
  const [soundboardOpen, setSoundboardOpen] = useState(false);
  const [soundboardToast, setSoundboardToast] = useState('');
  const [expressions, setExpressions] = useState<ExpressionsState>({ emojis: [], stickers: [], sounds: [] });
  const [serverSettingsTab, setServerSettingsTab] = useState<ServerSettingsTab | null>(null);
  const [serverMenuOpen, setServerMenuOpen] = useState(false);
  const [prefs, setPrefs] = useState(storedPrefs);
  const [audioPrefs, setAudioPrefs] = useState<Record<string, PeerAudioPrefs>>({});
  const audioPrefsRef = useRef(audioPrefs);
  audioPrefsRef.current = audioPrefs;
  const [volumeUser, setVolumeUser] = useState<string | null>(null);
  const [voiceContextTarget, setVoiceContextTarget] = useState<VoiceContextTarget | null>(null);
  const [channelContextTarget, setChannelContextTarget] = useState<{ channel: Channel; x: number; y: number } | null>(null);
  const [noteModal, setNoteModal] = useState<{ userId: string; name: string; text: string; busy: boolean } | null>(null);
  const [pinnedMessages, setPinnedMessages] = useState<Message[]>([]);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [jumpToMsgId, setJumpToMsgId] = useState<number | null>(null);
  const [mutedChannels, setMutedChannels] = useState<Record<string, boolean>>({});
  const mutedChannelsRef = useRef(mutedChannels);
  mutedChannelsRef.current = mutedChannels;
  const [selfPopOpen, setSelfPopOpen] = useState(false);
  const [statusDraft, setStatusDraft] = useState('');
  const [statusSaving, setStatusSaving] = useState(false);
  const profileOpenSequence = useRef(0);
  const [miniProfile, setMiniProfile] = useState<{
    opening: number;
    userId: string;
    x: number;
    y: number;
    serverRole?: 'owner' | 'member';
    seed?: Partial<User> & { online?: boolean };
  } | null>(null);
  const [fullProfile, setFullProfile] = useState<{
    userId: string;
    tab: 'activity' | 'cartinha' | 'friends' | 'servers';
    serverRole?: 'owner' | 'member';
  } | null>(null);
  const [devices, setDevices] = useState<{ mics: MediaDeviceInfo[]; cams: MediaDeviceInfo[]; outputs: MediaDeviceInfo[] }>({ mics: [], cams: [], outputs: [] });
  const [modal, setModal] = useState<Modal>(null);
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<'text' | 'voice'>('text');
  const [formCategory, setFormCategory] = useState('');
  const [formIcon, setFormIcon] = useState('');
  const [formBusy, setFormBusy] = useState(false);
  const [inviteLink, setInviteLink] = useState('');
  const [inviteCode, setInviteCode] = useState(() => location.pathname.match(/^\/invite\/([A-Za-z0-9_-]+)$/)?.[1] || '');
  const [invitation, setInvitation] = useState<{ name: string; icon: string } | null>(null);
  const pendingAutoShareRef = useRef<{ channelId: string; sessionId?: string } | null>(null);
  const pendingDeepLinkRef = useRef<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [reaction, setReaction] = useState('');
  const [testingMic, setTestingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micDb, setMicDb] = useState(-90);
  const [micMonitor, setMicMonitor] = useState(false);
  const [micTestRnnoise, setMicTestRnnoise] = useState(false);
  const [, renderMedia] = useState(0);
  const media = useRef<MediaRoom>();
  if (!media.current) media.current = new MediaRoom();
  const local = media.current;
  // Follow the active call even when browsing a different server or a DM.
  const discordCall = user && call && connection === 'connected' ? call : null;
  const callDetail = discordCall && (detail?.server.id === discordCall.serverId ? detail : serverDetails[discordCall.serverId]);
  const discordServer = discordCall && servers.find(s => s.id === discordCall.serverId)?.name;
  const discordChannel = callDetail?.channels.find(c => c.id === discordCall?.channelId)?.name || discordCall?.name;
  const discordPeople = discordCall && user
    ? new Set([user.id, ...voices.filter(v => v.channelId === discordCall.channelId).map(v => v.userId)]).size
    : 0;
  const discordStreaming = local.screenOn && !local.screenAudioOnly;
  useEffect(() => {
    // Keep media publishing independent from decorative motion and preview visibility.
    const root = document.documentElement;
    let acceptInitialState = true;
    let desktopOccluded = false;
    let desktopFocused: boolean | null = null;

    const applyAttrs = () => {
      const occluded = desktopOccluded || document.hidden;
      const focused = desktopFocused !== null ? (!occluded && desktopFocused) : (!occluded && document.hasFocus());
      const prevOccluded = root.hasAttribute('data-window-occluded');
      root.toggleAttribute('data-window-occluded', occluded);
      root.toggleAttribute('data-game-background', occluded || !focused);
      if (prevOccluded !== occluded) {
        window.dispatchEvent(new Event('rc:occlusionchange'));
      }
    };

    const onDomFocusChange = () => {
      acceptInitialState = false;
      desktopFocused = null;
      applyAttrs();
    };

    applyAttrs();
    window.addEventListener('blur', onDomFocusChange);
    window.addEventListener('focus', onDomFocusChange);
    document.addEventListener('visibilitychange', applyAttrs);

    const wc = window.resenhaDesktop?.windowControls;
    const unsubVis = wc?.onVisibilityChange?.(({ occluded, focused }) => {
      acceptInitialState = false;
      desktopOccluded = occluded;
      desktopFocused = focused;
      applyAttrs();
    });
    void wc?.getVisibility?.().then(({ occluded, focused }) => {
      if (!acceptInitialState) return;
      desktopOccluded = occluded;
      desktopFocused = focused;
      applyAttrs();
    }).catch(() => {});

    return () => {
      acceptInitialState = false;
      unsubVis?.();
      root.removeAttribute('data-game-background');
      root.removeAttribute('data-window-occluded');
      window.removeEventListener('blur', onDomFocusChange);
      window.removeEventListener('focus', onDomFocusChange);
      document.removeEventListener('visibilitychange', applyAttrs);
    };
  }, []);
  useEffect(() => {
    window.resenhaDesktop?.setDiscordCall?.(discordCall && discordServer && discordChannel
      ? { server: discordServer, channel: discordChannel, streaming: discordStreaming, people: discordPeople, startedAt: discordCall.startedAt }
      : null);
  }, [discordCall, discordServer, discordChannel, discordStreaming, discordPeople]);
  useEffect(() => () => window.resenhaDesktop?.setDiscordCall?.(null), []);
  const socket = useRef<Signaling<Event> | null>(null);
  const [gameClientId, setGameClientId] = useState('');
  useEffect(() => {
    const games = window.resenhaDesktop?.games;
    if (!games || !user?.id || !gameClientId) return;
    // One request at a time per socket. A late scan cannot restore a game after a clear.
    let disposed = false, busy = false, changed = false;
    let pending: DesktopDetectedGame | null | undefined;
    let retry: number | undefined;
    async function sendLatest() {
      if (busy || disposed || pending === undefined) return;
      busy = true;
      const game = pending;
      pending = undefined;
      try {
        await api('/auth/me/activity', 'PUT', {
          clientId: gameClientId,
          activity: game ? {
            name: game.name, details: game.details, startedAt: game.startedAt,
            steamAppId: game.steamAppId, extraCount: game.extraCount,
          } : null,
          iconDataUrl: game?.iconDataUrl,
        });
      } catch (error) {
        if (!disposed && pending === undefined) {
          if (error instanceof ApiError && error.status === 400 && game) {
            pending = null;
          } else if (!(error instanceof ApiError) || error.status === 429 || error.status >= 500) {
            pending = game;
            retry = window.setTimeout(() => {
              retry = undefined;
              void sendLatest();
            }, error instanceof ApiError && error.status === 429 ? 60_000 : 5000);
          }
        }
      } finally {
        busy = false;
        if (!disposed && pending !== undefined && retry === undefined) void sendLatest();
      }
    }
    const unsubscribe = games.onActivity(game => {
      changed = true;
      pending = game;
      window.clearTimeout(retry);
      retry = undefined;
      void sendLatest();
    });
    void games.getState().then(state => {
      if (!disposed && !changed && state.enabled && state.current) {
        pending = state.current;
        void sendLatest();
      }
    }).catch(() => {});
    return () => { disposed = true; window.clearTimeout(retry); unsubscribe(); };
  }, [user?.id, gameClientId]);
  const userDockRef = useRef<HTMLDivElement>(null);
  const pendingChannelRef = useRef<{ serverId: string; channelId: string } | null>(null);
  if (call) {
    lastVoiceByServerRef.current[call.serverId] = call.channelId;
  }
  const serverVoiceChannels = (detail?.channels || []).filter(c => c.type === 'voice');
  const cinemaTarget = call
    ? { channelId: call.channelId, channelName: call.name, inCall: true, serverId: call.serverId, voiceChannels: [] as Channel[] }
    : (detail && serverVoiceChannels.length > 0
        ? (() => {
            const picked =
              serverVoiceChannels.find(c => c.id === cinemaBrowseChannelId) ||
              serverVoiceChannels.find(c => detail.cinemaChannels?.includes(c.id)) ||
              serverVoiceChannels.find(c => c.id === lastVoiceByServerRef.current[detail.server.id]) ||
              serverVoiceChannels[0];
            return {
              channelId: picked.id,
              channelName: picked.name,
              inCall: false,
              serverId: detail.server.id,
              voiceChannels: serverVoiceChannels,
            };
          })()
        : null);
  const cinemaChannelId = cinemaTarget?.channelId || '';
  const current = useRef({ user, serverId, selected, activeDmId, call, callView, prefs, deafened, micMuted, activeTabId, cinemaChannelId });
  current.current = { user, serverId, selected, activeDmId, call, callView, prefs, deafened, micMuted, activeTabId, cinemaChannelId };
  const eventHandler = useRef<(event: Event) => void>(() => {});
  const speakingSent = useRef(false);
  const micTest = useRef<MicTestSession | null>(null);
  const micTestGeneration = useRef(0);
  const deafenRestore = useRef(false);
  const callGeneration = useRef(0);
  const notifyError = useCallback((e: unknown) => {
    playSound('error');
    setError(e instanceof Error ? e.message : String(e));
  }, []);
  const blocked = useCallback(() => setAudioBlocked(true), []);
  const unblocked = useCallback(() => setAudioBlocked(false), []);
  const unlockRemoteAudio = useCallback(async () => {
    await local.unlockAudio();
    const els = [...document.querySelectorAll<HTMLAudioElement>('.rc-audio-only audio')].filter(el => !!el.srcObject);
    let stillBlocked = false;
    await Promise.all(
      els.map(el =>
        el.play().catch((err: unknown) => {
          if ((err as { name?: string } | null)?.name === 'NotAllowedError') stillBlocked = true;
        }),
      ),
    );
    if (!stillBlocked) setAudioBlocked(false);
  }, [local]);
  const safe = (fn: () => Promise<unknown>) => { void fn().catch(notifyError); };
  const closeDockPopovers = useCallback((keep?: 'transmit' | 'noise' | 'mic' | 'audio' | 'soundboard' | 'self') => {
    if (keep !== 'transmit') setTransmitOpen(false);
    if (keep !== 'noise') setNoiseOpen(false);
    if (keep !== 'mic') setMicMenuOpen(false);
    if (keep !== 'audio') setAudioMenuOpen(false);
    if (keep !== 'soundboard') setSoundboardOpen(false);
    if (keep !== 'self') setSelfPopOpen(false);
  }, []);

  const loadServers = useCallback(async () => {
    const result = await api<{ servers: Community[] }>('/servers');
    setServers(result.servers);
    return result.servers;
  }, []);

  const loadExpressions = useCallback(async () => {
    try {
      const result = await api<ExpressionsState>('/expressions');
      setExpressions(result);
    } catch {}
  }, []);

  const loadFriends = useCallback(async () => {
    const result = await api<FriendsState>('/friends');
    setFriendsState(result);
    return result;
  }, []);

  const ensureBackgroundDmTab = useCallback((thread: DmThread) => {
    const target: TabTarget = {
      kind: 'dm',
      threadId: thread.id,
      userId: thread.peer.id,
      label: thread.peer.display_name,
      avatar: thread.peer.avatar,
    };
    const key = targetKey(target);
    setTabs(prev => {
      if (prev.some(t => targetKey(t.target) === key)) return prev;
      return [...prev.slice(0, 11), { id: `tab-dm-${thread.id}`, pinned: false, target }];
    });
  }, []);

  const getStoredReadId = useCallback((isDm: boolean, targetId: string, latestId: number): number => {
    const uid = current.current.user?.id;
    if (!uid || !targetId) return 0;
    try {
      const storageKey = isDm ? `resenhacast:dm-read:${uid}` : `resenhacast:ch-read:${uid}`;
      const map = JSON.parse(localStorage.getItem(storageKey) || '{}') as Record<string, number>;
      const saved = Number(map[targetId] || 0);
      // Older clients could save the previous conversation's ID during a switch.
      if (saved > latestId) {
        map[targetId] = latestId;
        localStorage.setItem(storageKey, JSON.stringify(map));
        return latestId;
      }
      return saved;
    } catch {
      return 0;
    }
  }, []);

  const markChannelRead = useCallback((channelId: string, messageId?: number) => {
    setUnreadChannels(prev => {
      if (!prev[channelId]) return prev;
      const next = { ...prev };
      delete next[channelId];
      return next;
    });
    setMentionChannels(prev => {
      if (!prev[channelId]) return prev;
      const next = { ...prev };
      delete next[channelId];
      return next;
    });
    const uid = current.current.user?.id;
    if (!uid || !messageId) return;
    try {
      const storageKey = `resenhacast:ch-read:${uid}`;
      const map = JSON.parse(localStorage.getItem(storageKey) || '{}') as Record<string, number>;
      if ((map[channelId] || 0) < messageId) {
        map[channelId] = messageId;
        localStorage.setItem(storageKey, JSON.stringify(map));
      }
    } catch { /* ignore storage errors */ }
  }, []);

  const markServerAsRead = useCallback((targetServerId: string) => {
    const det = current.current.serverId === targetServerId ? detail : serverDetails[targetServerId];
    const chIds = new Set((det?.channels || []).map(c => c.id));
    if (!chIds.size) return;
    setUnreadChannels(prev => {
      const next = { ...prev };
      let changed = false;
      for (const id of chIds) {
        if (next[id]) { delete next[id]; changed = true; }
      }
      return changed ? next : prev;
    });
    setMentionChannels(prev => {
      const next = { ...prev };
      let changed = false;
      for (const id of Object.keys(next)) {
        if (chIds.has(id) || next[id].serverId === targetServerId) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setNotice('Servidor marcado como lido.');
  }, [detail, serverDetails]);

  const toggleMuteChannel = useCallback((channelId: string) => {
    const uid = current.current.user?.id;
    setMutedChannels(prev => {
      const next = { ...prev, [channelId]: !prev[channelId] };
      if (!next[channelId]) delete next[channelId];
      if (uid) {
        try { localStorage.setItem(`resenhacast:muted-ch:${uid}`, JSON.stringify(next)); } catch {}
      }
      return next;
    });
  }, []);

  const markDmRead = useCallback((threadId: string, messageId?: number) => {
    setUnreadDms(prev => {
      if (!prev[threadId]) return prev;
      const next = { ...prev };
      delete next[threadId];
      return next;
    });
    const uid = current.current.user?.id;
    if (!uid || !messageId) return;
    try {
      const storageKey = `resenhacast:dm-read:${uid}`;
      const map = JSON.parse(localStorage.getItem(storageKey) || '{}') as Record<string, number>;
      if ((map[threadId] || 0) < messageId) {
        map[threadId] = messageId;
        localStorage.setItem(storageKey, JSON.stringify(map));
      }
    } catch { /* ignore storage errors */ }
  }, []);

  const loadDms = useCallback(async () => {
    const result = await api<{ threads: DmThread[] }>('/dms');
    setDmThreads(result.threads);
    const uid = current.current.user?.id;
    let readMap: Record<string, number> = {};
    if (uid) {
      try { readMap = JSON.parse(localStorage.getItem(`resenhacast:dm-read:${uid}`) || '{}') as Record<string, number>; } catch { readMap = {}; }
    }
    const pendingUnread: Record<string, number> = {};
    for (const thread of result.threads) {
      const last = thread.last_message;
      if (!last || last.user_id === uid) continue;
      if (current.current.activeDmId === thread.id && !current.current.callView) continue;
      if (last.id > (readMap[thread.id] || 0)) {
        pendingUnread[thread.id] = 1;
        ensureBackgroundDmTab(thread);
      }
    }
    if (Object.keys(pendingUnread).length) {
      setUnreadDms(prev => {
        const next = { ...prev };
        for (const [tid, count] of Object.entries(pendingUnread)) {
          if (!next[tid]) next[tid] = count;
        }
        return next;
      });
    }
    return result.threads;
  }, [ensureBackgroundDmTab]);

  const loadDetail = useCallback(async (target: string) => {
    if (!target) return;
    const result = await api<Detail>(`/servers/${target}`);
    setServerDetails(prev => ({ ...prev, [target]: result }));
    setVoices(previous => [...previous.filter(v => v.serverId !== target), ...result.voices]);
    if (result.streamViewers) {
      setStreamViewers(prev => ({ ...prev, ...result.streamViewers }));
    }
    if (result.streamThumbs) {
      setStreamThumbs(prev => ({ ...prev, ...result.streamThumbs }));
    }
    if (current.current.serverId !== target) return;
    setDetail(result);
    const wanted = pendingChannelRef.current?.serverId === target ? pendingChannelRef.current.channelId : null;
    if (wanted) pendingChannelRef.current = null;
    setSelected(previous => {
      if (wanted) {
        const match = result.channels.find(c => c.id === wanted);
        if (match) return match;
      }
      return previous?.server_id === target
        ? result.channels.find(c => c.id === previous.id) || result.channels.find(c => c.type === 'text') || null
        : result.channels.find(c => c.type === 'text') || null;
    });
  }, []);

  const syncActiveTab = useCallback((target: TabTarget) => {
    const tabId = current.current.activeTabId;
    setTabs(prev => {
      const idx = prev.findIndex(t => t.id === tabId);
      if (idx === -1) return [{ id: 'pinned', pinned: true, target }, ...prev.filter(t => t.id !== 'pinned')];
      const next = [...prev];
      next[idx] = { ...next[idx], target };
      return next;
    });
  }, []);

  function publishState() {
    socket.current?.send({
      type: 'voice:update',
      mic: local.micOn,
      cam: local.camOn,
      screen: local.screenOn,
      screenLabel: local.screenOn ? local.screenLabel : '',
      deafened: current.current.deafened,
    });
    renderMedia(n => n + 1);
  }
  function endLocalCall() {
    callGeneration.current++; current.current.call = null; speakingSent.current = false; local.stopAll();
    resetCinema();
    setCall(null); setCallView(false); setWatching(null); setFocusedCamera(null);
    setWatchedStreams([]); setPrimaryStream(null); setPipStreamKey(null); setPipHidden(false);
    pendingWatchRef.current = null;
    pendingRadioListenRef.current = null;
    closeDockPopovers(); setJoining(false); setConnection('disconnected');
    setRoomRadio(null); setListenRadio(false); setAudioBlocked(false);
  }
  function disconnect() { if (current.current.call) playSound('leave'); socket.current?.send({ type: 'voice:leave' }); endLocalCall(); }
  async function toggleMicWithSound() {
    if (current.current.deafened || changingAudio.current) return;
    changingAudio.current = true;
    try {
      if (!current.current.call) {
        const nextMuted = !current.current.micMuted;
        setMicMuted(nextMuted);
        current.current.micMuted = nextMuted;
        playSound(nextMuted ? 'mute' : 'unmute');
        return;
      }
      await local.toggleMic();
      setMicMuted(!local.micOn);
      current.current.micMuted = !local.micOn;
      playSound(local.micOn ? 'unmute' : 'mute');
      publishState();
    } finally { changingAudio.current = false; }
  }
  async function toggleCamWithSound() { await local.toggleCam(); playSound(local.camOn ? 'camOn' : 'camOff'); publishState(); }

  function selectServer(target: string, opts?: { channelId?: string; homeMode?: 'hub' | 'friends'; skipTabSync?: boolean; keepDrawer?: boolean }) {
    setServerId(target);
    const cached = target ? serverDetails[target] || null : null;
    setDetail(cached);
    setActiveDmId('');
    current.current.activeDmId = '';
    setCallView(false);
    if (!opts?.keepDrawer) setSidebarOpen(false);
    setChatSearchOpen(false);
    current.current.serverId = target;
    localStorage.setItem('resenhacast:selected-server', target);

    if (!target) {
      const hv = opts?.homeMode || 'hub';
      setHomeView(hv);
      setSelected(null);
      setMessages([]);
      if (!opts?.skipTabSync) syncActiveTab({ kind: hv === 'friends' ? 'friends' : 'home' });
      const now = Date.now();
      servers.slice(0, 8).forEach(s => {
        if (now - (lastPrefetchRef.current[s.id] || 0) < 45_000) return;
        lastPrefetchRef.current[s.id] = now;
        api<Detail>(`/servers/${s.id}`).then(res => {
          setServerDetails(prev => ({ ...prev, [s.id]: res }));
          setVoices(previous => [...previous.filter(v => v.serverId !== s.id), ...res.voices]);
        }).catch(() => {});
      });
      return;
    }

    setHomeView('hub');
    if (opts?.channelId) pendingChannelRef.current = { serverId: target, channelId: opts.channelId };
    if (cached) {
      const ch = (opts?.channelId ? cached.channels.find(c => c.id === opts.channelId) : null)
        || cached.channels.find(c => c.type === 'text')
        || null;
      setSelected(ch);
      if (!opts?.skipTabSync && ch) {
        syncActiveTab({
          kind: 'channel',
          serverId: target,
          channelId: ch.id,
          label: ch.name,
          channelType: ch.type,
          serverName: cached.server.name,
          icon: cached.server.icon,
        });
      }
    } else {
      setSelected(null);
      setMessages([]);
    }
  }

  useEffect(() => {
    const onInviteAccepted = (event: Event) => {
      const serverId = (event as CustomEvent<{ serverId?: string }>).detail?.serverId;
      if (!serverId) return;
      void loadServers().then(() => selectServer(serverId));
    };
    window.addEventListener('resenhacast:invite-accepted', onInviteAccepted);
    return () => window.removeEventListener('resenhacast:invite-accepted', onInviteAccepted);
  }, [loadServers, serverDetails, servers]);

  // Handle rc_return (e.g. Discord account linking redirect after login)
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(location.search);
    const ret = params.get('rc_return') || '';
    if (ret && /^\/discord\/link\/[A-Z0-9]{6,24}$/i.test(ret)) {
      location.replace(ret);
    }
  }, [user?.id]);

  // Deep-link execution (from resenhacast:// Desktop protocol or ?rc_action=...)
  const executeDeepLink = useCallback(async (rawUrl: string) => {
    if (!rawUrl || !current.current.user) return;
    let action = '';
    let s = '';
    let c = '';
    let u = '';
    let ds = '';
    try {
      if (/^resenhacast:\/\//i.test(rawUrl)) {
        const parsed = new URL(rawUrl);
        action = (parsed.hostname || parsed.pathname.replace(/^\/+/, '')).toLowerCase();
        s = parsed.searchParams.get('s') || '';
        c = parsed.searchParams.get('c') || '';
        u = parsed.searchParams.get('u') || '';
        ds = parsed.searchParams.get('ds') || '';
      } else {
        const params = new URLSearchParams(rawUrl);
        action = (params.get('rc_action') || '').toLowerCase();
        s = params.get('s') || '';
        c = params.get('c') || '';
        u = params.get('u') || '';
        ds = params.get('ds') || '';
      }
    } catch {
      return;
    }

    if (!action || action === 'open') {
      window.resenhaDesktop?.focusWindow?.();
      return;
    }
    if (!s || !c) return;

    try {
      await loadServers();
      selectServer(s);
      const srvDetail = await api<Detail>(`/servers/${encodeURIComponent(s)}`);
      const targetChannel = srvDetail.channels.find(ch => ch.id === c && ch.type === 'voice');
      if (!targetChannel) {
        setNotice('Canal de voz do link não foi encontrado neste servidor.');
        return;
      }

      if (action === 'share') {
        if (ds) {
          void api('/discord/share-claim', 'POST', { sessionId: ds, serverId: s, channelId: c }).catch(() => {});
        }
        if (current.current.call?.channelId === targetChannel.id) {
          setCallView(true);
          if (!local.screenOn) {
            if (window.resenhaDesktop) setDesktopPickerOpen(true);
            else setTransmitOpen(true);
            setNotice('Escolha a janela ou jogo para começar sua live no Discord!');
          }
        } else {
          pendingAutoShareRef.current = { channelId: targetChannel.id, sessionId: ds || undefined };
          await joinVoice(targetChannel);
        }
      } else if (action === 'watch') {
        let streamerId = u;
        if (!streamerId && ds) {
          try {
            const info = await api<{ streamerUserId?: string }>(`/discord/share-session/${encodeURIComponent(ds)}`);
            if (info?.streamerUserId) streamerId = info.streamerUserId;
          } catch {}
        }
        if (!streamerId) {
          const activeStreamer = srvDetail.voices?.find(v => v.channelId === targetChannel.id && v.screen);
          if (activeStreamer) streamerId = activeStreamer.userId;
        }
        const watchKey = streamerId ? `screen:${streamerId}` : undefined;
        await joinVoice(targetChannel, watchKey);
      } else if (action === 'call') {
        await joinVoice(targetChannel);
      }
    } catch (err) {
      notifyError(err);
    }
  }, [loadServers, notifyError]);

  useEffect(() => {
    const desk = window.resenhaDesktop?.deepLink;
    let unsub: (() => void) | undefined;
    if (desk) {
      unsub = desk.onOpen(url => {
        if (!url) return;
        if (current.current.user && socket.current?.open) {
          void executeDeepLink(url);
        } else {
          pendingDeepLinkRef.current = url;
        }
      });
      void desk.consume().then(url => {
        if (!url) return;
        if (current.current.user && socket.current?.open) {
          void executeDeepLink(url);
        } else {
          pendingDeepLinkRef.current = url;
        }
      }).catch(() => {});
    }
    const params = new URLSearchParams(location.search);
    if (params.get('rc_action')) {
      const qs = location.search;
      history.replaceState(null, '', '/');
      if (current.current.user && socket.current?.open) {
        void executeDeepLink(qs);
      } else {
        pendingDeepLinkRef.current = qs;
      }
    }
    return () => { unsub?.(); };
  }, [executeDeepLink]);

  useEffect(() => {
    if (!user || !realtime || !pendingDeepLinkRef.current) return;
    const url = pendingDeepLinkRef.current;
    pendingDeepLinkRef.current = null;
    void executeDeepLink(url);
  }, [user?.id, realtime, executeDeepLink]);

  function openChannel(channel: Channel, srv?: Community) {
    if (channel.type === 'voice') {
      safe(() => joinVoice(channel));
      return;
    }
    setSelected(channel);
    setActiveDmId('');
    current.current.activeDmId = '';
    setCallView(false);
    setWatching(null);
    setSidebarOpen(false);
    setChatSearchOpen(false);
    setUnreadChannels(prev => { if (!prev[channel.id]) return prev; const n = { ...prev }; delete n[channel.id]; return n; });
    setMentionChannels(prev => { if (!prev[channel.id]) return prev; const n = { ...prev }; delete n[channel.id]; return n; });
    if (isCompactViewport()) {
      setDmProfileOpen(false);
      setCallChatOpen(false);
    }
    syncActiveTab({
      kind: 'channel',
      serverId: channel.server_id,
      channelId: channel.id,
      label: channel.name,
      channelType: channel.type,
      serverName: srv?.name || detail?.server.name || '',
      icon: srv?.icon || detail?.server.icon,
    });
  }

  function activateDmThread(thread: DmThread, skipTabSync = false) {
    setServerId('');
    current.current.serverId = '';
    setDetail(null);
    setSelected(null);
    setHomeView('dm');
    setActiveDmId(thread.id);
    current.current.activeDmId = thread.id;
    setCallView(false);
    setSidebarOpen(false);
    setChatSearchOpen(false);
    if (isCompactViewport()) {
      setMembersOpen(false);
      setDmProfileOpen(false);
      setCallChatOpen(false);
    }
    if (!skipTabSync) {
      const target: TabTarget = {
        kind: 'dm',
        threadId: thread.id,
        userId: thread.peer.id,
        label: thread.peer.display_name,
        avatar: thread.peer.avatar,
      };
      const existing = tabs.find(t => !t.pinned && targetKey(t.target) === targetKey(target));
      if (existing) {
        setActiveTabId(existing.id);
        current.current.activeTabId = existing.id;
      } else {
        syncActiveTab(target);
      }
    }
  }

  async function openDmWithUser(targetUserId: string, opts?: { newTab?: boolean }) {
    const res = await api<{ thread: DmThread }>('/dms', 'POST', { userId: targetUserId });
    setDmThreads(prev => [res.thread, ...prev.filter(t => t.id !== res.thread.id)]);
    const target: TabTarget = {
      kind: 'dm',
      threadId: res.thread.id,
      userId: res.thread.peer.id,
      label: res.thread.peer.display_name,
      avatar: res.thread.peer.avatar,
    };
    if (opts?.newTab) {
      openTabForTarget(target);
    } else {
      activateDmThread(res.thread);
    }
    return res.thread;
  }

  function applyTabTarget(target: TabTarget) {
    if (target.kind === 'home') {
      selectServer('', { homeMode: 'hub', skipTabSync: true });
    } else if (target.kind === 'friends') {
      selectServer('', { homeMode: 'friends', skipTabSync: true });
    } else if (target.kind === 'dm') {
      const found = dmThreads.find(t => t.id === target.threadId);
      if (found) activateDmThread(found, true);
      else {
        setServerId(''); current.current.serverId = ''; setDetail(null); setSelected(null);
        setHomeView('dm'); setActiveDmId(target.threadId); current.current.activeDmId = target.threadId;
        setCallView(false);
        void loadDms();
      }
    } else if (target.kind === 'channel') {
      if (target.channelType === 'voice') {
        const ch = serverDetails[target.serverId]?.channels.find(c => c.id === target.channelId);
        selectServer(target.serverId, { channelId: target.channelId, skipTabSync: true });
        if (ch) safe(() => joinVoice(ch));
      } else {
        selectServer(target.serverId, { channelId: target.channelId, skipTabSync: true });
      }
    }
  }

  function activateTab(tabId: string) {
    const tab = tabs.find(t => t.id === tabId);
    if (!tab) return;
    setActiveTabId(tab.id);
    current.current.activeTabId = tab.id;
    applyTabTarget(tab.target);
  }

  function closeTab(tabId: string) {
    if (tabId === 'pinned') return;
    const idx = tabs.findIndex(t => t.id === tabId);
    if (idx === -1) return;
    const nextTabs = tabs.filter(t => t.id !== tabId);
    setTabs(nextTabs);
    if (activeTabId === tabId) {
      const fallback = nextTabs[Math.max(0, idx - 1)] || nextTabs[0];
      setActiveTabId(fallback.id);
      current.current.activeTabId = fallback.id;
      applyTabTarget(fallback.target);
    }
  }

  function openTabForTarget(target: TabTarget) {
    const key = targetKey(target);
    const existingExtra = tabs.find(t => !t.pinned && targetKey(t.target) === key);
    if (existingExtra) {
      activateTab(existingExtra.id);
      return;
    }
    const newId = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    setTabs(prev => [...prev.slice(0, 11), { id: newId, pinned: false, target }]);
    setActiveTabId(newId);
    current.current.activeTabId = newId;
    applyTabTarget(target);
  }

  function openModal(value: NonNullable<Modal>) {
    setSidebarOpen(false);
    setFormName(
      value.kind === 'rename-server' ? detail?.server.name || ''
      : value.kind === 'rename-category' ? value.category?.name || ''
      : value.channel?.name || ''
    );
    setFormIcon(detail?.server.icon || ''); setFormType('text'); setFormCategory(''); setError(''); setModal(value);
  }

  async function joinVoice(channel: Channel, watchStreamKey?: string) {
    if (!socket.current?.open) { setError('A conexão está sendo restabelecida. Tente novamente.'); return; }
    setSidebarOpen(false);
    if (current.current.call?.channelId === channel.id) {
      setCallView(true);
      if (watchStreamKey) watchStream(watchStreamKey);
      return;
    }
    if (joining) return;
    current.current.call = null; local.stopAll(); callGeneration.current++;
    local.warmupAudio();
    resetCinema();
    setCall(null); setJoining(true); setConnection('connecting'); setCallView(true);
    setWatching(null); setWatchedStreams([]); setPrimaryStream(null); setPipStreamKey(null); setPipHidden(false);
    setFocusedCamera(null); setTransmitOpen(false);
    setCallLayout('mixed');
    pendingWatchRef.current = watchStreamKey || null;
    setAudioBlocked(false);
    socket.current.send({ type: 'voice:join', channelId: channel.id });
  }

  async function startScreenShare(opts?: {
    withAudio?: boolean;
    audioOnly?: boolean;
    sourceId?: string;
    audioVolume?: number;
    audioMode?: 'no-comms' | 'app' | 'system';
    audioTargetSourceId?: string;
  }) {
    if (local.screenOn && !opts) {
      local.stopScreen(); playSound('screenStop'); publishState(); return;
    }
    if (local.screenOn && opts) local.stopScreen();
    const surface = await local.startScreen(opts);
    playSound('screenStart');
    if (local.screenAudioWarning) {
      setNotice(local.screenAudioWarning);
    } else if (opts?.withAudio !== false && !opts?.sourceId) {
      if (surface !== 'browser' && surface !== 'window') {
        setNotice('Tela inteira é transmitida sem áudio. Para compartilhar som, escolha uma aba ou janela e habilite seu áudio.');
      } else if (!local.screenHasAudio) {
        setNotice('O navegador não disponibilizou áudio para essa fonte. Verifique a opção de compartilhar áudio da aba ou janela.');
      }
    }
    publishState();
  }

  async function handleFriendAction(action: 'add' | 'accept' | 'remove', targetUserId: string) {
    if (action === 'add') {
      const res = await api<{ status: string }>('/friends/request', 'POST', { userId: targetUserId });
      setNotice(res.status === 'friends' ? 'Agora vocês são amigos!' : 'Pedido de amizade enviado.');
    } else if (action === 'accept') {
      await api(`/friends/${targetUserId}/accept`, 'POST', {});
      setNotice('Solicitação de amizade aceita!');
    } else {
      await api(`/friends/${targetUserId}`, 'DELETE');
      setNotice('Amizade/solicitação removida.');
    }
    await Promise.all([loadFriends(), loadDms()]);
  }

  async function handleBlockToggle(targetUserId: string, currentlyBlocked: boolean) {
    if (currentlyBlocked) {
      await api(`/users/${targetUserId}/block`, 'DELETE');
      setNotice('Usuário desbloqueado.');
    } else {
      await api(`/users/${targetUserId}/block`, 'POST', {});
      setNotice('Usuário bloqueado.');
    }
    await Promise.all([loadFriends(), loadDms()]);
  }

  // Granular real-time WebSocket event handler (no full-page reload flicker)
  eventHandler.current = event => {
    if (event.type === 'ready') {
      setGameClientId(typeof event.clientId === 'string' ? event.clientId : '');
      setMusicTracks(new Map());
      setRealtime(true);
      safe(loadServers);
      safe(loadFriends);
      safe(loadDms);
      if (current.current.serverId) safe(() => loadDetail(current.current.serverId));
    }
    else if (event.type === 'music:sync') setMusicTracks(new Map<string, MusicTrack>(event.tracks));
    else if (event.type === 'message:new' || event.type === 'message:update') {
      const message = event.message as Message;
      const myId = current.current.user?.id;
      const mentions = event.mentions as { everyone?: boolean; here?: boolean; roleIds?: string[]; userIds?: string[] } | undefined;
      const mentionedMe = Boolean(
        event.type === 'message:new' &&
        myId &&
        message.user_id !== myId &&
        Array.isArray(mentions?.userIds) &&
        mentions.userIds.includes(myId),
      );
      const docVisible = typeof document === 'undefined' || !document.hidden;
      const viewingChannel = !current.current.activeDmId && message.channel_id === current.current.selected?.id && (!current.current.callView || callChatOpen) && docVisible;
      const chMuted = Boolean(message.channel_id && mutedChannelsRef.current[message.channel_id]);
      if (event.type === 'message:new' && message.user_id !== myId) {
        if (!chMuted || mentionedMe) playSound(mentionedMe ? 'mention' : 'message');
        if (!viewingChannel && message.channel_id && (!chMuted || mentionedMe)) {
          const chId = message.channel_id;
          const srvId = String(event.serverId || current.current.serverId || '');
          if (!chMuted) setUnreadChannels(prev => ({ ...prev, [chId]: (prev[chId] || 0) + 1 }));
          if (mentionedMe) {
            setMentionChannels(prev => ({
              ...prev,
              [chId]: { count: (prev[chId]?.count || 0) + 1, serverId: srvId || prev[chId]?.serverId || '' },
            }));
            const chName = String(event.channelName || 'canal');
            const srvName = String(event.serverName || '');
            const preview = (message.content || (message.attachment_name ? `Anexo: ${message.attachment_name}` : ''))
              .replace(/<@&[0-9a-f-]{36}>/gi, '@cargo')
              .replace(/<:([A-Za-z0-9_]{2,32}):[0-9a-f-]{36}>/g, ':$1:')
              .slice(0, 96);
            setMentionToast({
              serverId: srvId,
              channelId: chId,
              author: message.display_name,
              channelName: chName,
              serverName: srvName,
              preview,
            });
            if (!docVisible && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              try {
                new Notification(`${message.display_name} marcou você em #${chName}`, {
                  body: preview || 'Nova menção no Resenha Cast',
                  icon: BRAND_ASSETS.contextual.notificationPng,
                });
              } catch {}
            }
          }
        }
      }
      if (!current.current.activeDmId && message.channel_id === current.current.selected?.id && message.channel_id) {
        timeline.push(message, performancePrefsRef.current.messageLimit);
        setTypingMap(prev => {
          const ch = prev[message.channel_id!];
          if (!ch || !ch[message.user_id]) return prev;
          const nextCh = { ...ch }; delete nextCh[message.user_id];
          return { ...prev, [message.channel_id!]: nextCh };
        });
      }
    }
    else if (event.type === 'message:delete') {
      if (!current.current.activeDmId) setMessages(previous => previous.filter(m => m.id !== event.id));
    }
    else if (event.type === 'message:react') {
      if (!current.current.activeDmId) {
        setMessages(previous => previous.map(m => m.id === event.messageId ? { ...m, reactions: event.reactions } : m));
      }
    }
    else if (event.type === 'typing' && event.userId !== current.current.user?.id) {
      const until = Date.now() + 3800;
      setTypingMap(prev => ({
        ...prev,
        [event.channelId]: { ...(prev[event.channelId] || {}), [event.userId]: { name: event.displayName, until } },
      }));
    }
    else if (event.type === 'dm:new' || event.type === 'dm:update') {
      const message = event.message as Message;
      const threadId = String(event.threadId);
      const isActiveDm = current.current.activeDmId === threadId && !current.current.callView;
      const viewingDm = isActiveDm && (typeof document === 'undefined' || !document.hidden);
      if (event.type === 'dm:new' && message.user_id !== current.current.user?.id) {
        playSound('dm');
        if (!viewingDm) {
          setUnreadDms(prev => ({ ...prev, [threadId]: (prev[threadId] || 0) + 1 }));
        }
      }
      if (isActiveDm) {
        timeline.push(message, performancePrefsRef.current.messageLimit);
        setDmTypingMap(prev => {
          const t = prev[threadId];
          if (!t || !t[message.user_id]) return prev;
          const nextT = { ...t }; delete nextT[message.user_id];
          return { ...prev, [threadId]: nextT };
        });
      }
      setDmThreads(prev => {
        const matched = prev.find(t => t.id === threadId);
        if (!matched) { safe(loadDms); return prev; }
        if (event.type === 'dm:new' && message.user_id !== current.current.user?.id && !viewingDm) {
          queueMicrotask(() => ensureBackgroundDmTab(matched));
        }
        const updated = prev.map(t => t.id === threadId ? {
          ...t,
          last_message_at: Math.max(t.last_message_at, message.created_at),
          last_message: { id: message.id, user_id: message.user_id, content: message.content, attachment_name: message.attachment_name || null, created_at: message.created_at },
        } : t);
        return updated.sort((a, b) => b.last_message_at - a.last_message_at);
      });
    }
    else if (event.type === 'dm:delete') {
      if (current.current.activeDmId === event.threadId) {
        setMessages(previous => previous.filter(m => m.id !== event.id));
      }
    }
    else if (event.type === 'dm:react') {
      if (current.current.activeDmId === event.threadId) {
        setMessages(previous => previous.map(m => m.id === event.messageId ? { ...m, reactions: event.reactions } : m));
      }
    }
    else if (event.type === 'dm:typing' && event.userId !== current.current.user?.id) {
      const until = Date.now() + 3800;
      setDmTypingMap(prev => ({
        ...prev,
        [event.threadId]: { ...(prev[event.threadId] || {}), [event.userId]: { name: event.displayName, until } },
      }));
    }
    else if (event.type === 'friend:update') {
      safe(loadFriends);
      safe(loadDms);
    }
    else if (event.type === 'self:presence') {
      setUser(prev => prev ? { ...prev, presence_status: event.presence_status as PresencePreference } : prev);
    }
    else if (event.type === 'self:activity') {
      setUser(prev => prev ? { ...prev, activity: (event.activity as GameActivity | null) ?? null } : prev);
    }
    else if (event.type === 'user:update' && event.user) {
      const u = event.user as User;
      setDmThreads(prev => prev.map(t => t.peer.id === u.id ? { ...t, peer: { ...t.peer, ...u } } : t));
      setFriendsState(prev => ({
        ...prev,
        friends: prev.friends.map(f => f.id === u.id ? { ...f, ...u } : f),
      }));
    }
    else if (
      event.type === 'presence:update' || event.type === 'server:update' || event.type === 'cinema:presence'
      || event.type === 'category:create' || event.type === 'category:update' || event.type === 'category:delete'
      || event.type === 'channel:create' || event.type === 'channel:update' || event.type === 'channel:delete'
      || event.type === 'member:join' || event.type === 'member:leave' || event.type === 'member:update'
    ) {
      const updateDetail = (fn: (d: Detail) => Detail) => {
        setDetail(prev => (prev && prev.server.id === event.serverId ? fn(prev) : prev));
        setServerDetails(prev => (prev[event.serverId] ? { ...prev, [event.serverId]: fn(prev[event.serverId]) } : prev));
      };
      if (event.type === 'cinema:presence') {
        updateDetail(d => {
          const ids = new Set(d.cinemaChannels);
          if (event.active) ids.add(event.channelId);
          else ids.delete(event.channelId);
          const nextMeta = (d.cinemaMeta || []).filter(m => m.channelId !== event.channelId);
          if (event.active && event.meta) nextMeta.push(event.meta);
          return { ...d, cinemaChannels: [...ids], cinemaMeta: nextMeta };
        });
      } else if (event.type === 'presence:update') {
        const nextStatus = (event.presence_status as PresenceStatus | undefined) ?? (event.online ? 'online' : 'offline');
        const hasActField = 'activity' in event;
        const nextAct = hasActField ? ((event.activity as GameActivity | null) ?? null) : undefined;
        const patchAct = <T extends { online: boolean; presence_status?: PresenceStatus | PresencePreference; activity?: GameActivity | null }>(row: T): T => ({
          ...row,
          online: Boolean(event.online),
          presence_status: nextStatus,
          ...(hasActField ? { activity: event.online ? nextAct : null } : (!event.online ? { activity: null } : {})),
        });
        if (event.serverId) updateDetail(d => ({ ...d, members: d.members.map(m => m.id === event.userId ? patchAct(m) : m) }));
        setDmThreads(prev => prev.map(t => t.peer.id === event.userId ? { ...t, peer: patchAct(t.peer) } : t));
        setFriendsState(prev => ({
          ...prev,
          friends: prev.friends.map(f => f.id === event.userId ? patchAct(f) : f),
          incoming: prev.incoming.map(f => f.id === event.userId ? patchAct(f) : f),
          outgoing: prev.outgoing.map(f => f.id === event.userId ? patchAct(f) : f),
        }));
      } else if (event.type === 'server:update') {
        if (event.serverId && event.serverId === current.current.call?.serverId) setCinemaRevision(n => n + 1);
        if (event.server) {
          setServers(prev => prev.map(s => s.id === event.serverId ? { ...s, ...event.server } : s));
          updateDetail(d => ({ ...d, server: { ...d.server, ...event.server } }));
        } else if (event.serverId && current.current.serverId === event.serverId) {
          void loadDetail(event.serverId);
        }
      } else if (event.type === 'category:create' && event.category) {
        updateDetail(d => ({ ...d, categories: [...d.categories.filter(c => c.id !== event.category.id), event.category] }));
      } else if (event.type === 'category:update' && event.category) {
        updateDetail(d => ({ ...d, categories: d.categories.map(c => c.id === event.category.id ? event.category : c) }));
      } else if (event.type === 'category:delete') {
        updateDetail(d => ({
          ...d,
          categories: d.categories.filter(c => c.id !== event.categoryId),
          channels: d.channels.map(ch => ch.category_id === event.categoryId ? { ...ch, category_id: null } : ch),
        }));
      } else if (event.type === 'channel:create' && event.channel) {
        updateDetail(d => ({ ...d, channels: [...d.channels.filter(c => c.id !== event.channel.id), event.channel] }));
      } else if (event.type === 'channel:update' && event.channel) {
        updateDetail(d => ({ ...d, channels: d.channels.map(c => c.id === event.channel.id ? event.channel : c) }));
        setSelected(prev => prev && prev.id === event.channel.id ? { ...prev, ...event.channel } : prev);
      } else if (event.type === 'channel:delete') {
        updateDetail(d => ({ ...d, channels: d.channels.filter(c => c.id !== event.channelId) }));
        if (current.current.selected?.id === event.channelId) setSelected(null);
      } else if (event.type === 'member:join' && event.member) {
        updateDetail(d => ({ ...d, members: [...d.members.filter(m => m.id !== event.member.id), event.member] }));
      } else if (event.type === 'member:leave') {
        if (event.userId === current.current.user?.id) {
          setServers(prev => prev.filter(s => s.id !== event.serverId));
          if (current.current.serverId === event.serverId) selectServer('');
        } else {
          updateDetail(d => ({ ...d, members: d.members.filter(m => m.id !== event.userId) }));
        }
      } else if (event.type === 'member:update' && event.member) {
        updateDetail(d => ({ ...d, members: d.members.map(m => m.id === event.userId ? { ...m, ...event.member } : m) }));
        setDmThreads(prev => prev.map(t => t.peer.id === event.userId ? { ...t, peer: { ...t.peer, ...event.member } } : t));
        setFriendsState(prev => ({
          ...prev,
          friends: prev.friends.map(f => f.id === event.userId ? { ...f, ...event.member } : f),
        }));
      }
    }
    else if (event.type === 'expressions:update') {
      void loadExpressions();
    }
    else if (event.type === 'pins:update') {
      const isDmPin = event.scope === 'dm' && event.scopeId === current.current.activeDmId;
      const isChPin = event.scope === 'channel' && !current.current.activeDmId && event.scopeId === current.current.selected?.id;
      if (isDmPin || isChPin) {
        const ep = event.scope === 'dm' ? `/dms/${event.scopeId}/pins` : `/channels/${event.scopeId}/pins`;
        void api<{ pins: Message[] }>(ep).then(res => setPinnedMessages(res.pins || [])).catch(() => {});
      }
    }
    else if (event.type === 'soundboard:play' && event.channelId === current.current.call?.channelId) {
      const senderMuted = Boolean(event.userId && audioPrefsRef.current[String(event.userId)]?.sbMuted);
      if (!current.current.deafened && !senderMuted) {
        void import('./SoundboardPopover').then(m => m.playSoundboardAudio(String(event.url || ''), String(event.soundId || ''), Number(event.volume || 1)));
      }
      if (!senderMuted) {
        setSoundboardToast(`${event.emoji || '🔊'} ${event.displayName} tocou ${event.soundName}`);
      }
    }
    else if (event.type === 'voice:join' || event.type === 'voice:update') {
      if (event.type === 'voice:join' && event.voice.channelId === current.current.call?.channelId && event.voice.userId !== current.current.user?.id && !current.current.deafened) {
        playSound('peerJoin');
      }
      const voice: Voice = event.voice;
      if (!voice.screen && voice.channelId === current.current.call?.channelId) {
        const sk = `screen:${voice.userId}`;
        local.setScreenSubscribed(voice.userId, false);
        setWatchedStreams(prev => prev.includes(sk) ? prev.filter(k => k !== sk) : prev);
        setPrimaryStream(prev => prev === sk ? null : prev);
        setPipStreamKey(prev => prev === sk ? null : prev);
      }
      setVoices(previous => {
        const i = previous.findIndex(v => v.userId === voice.userId);
        if (i < 0) return [...previous, voice];
        const old = previous[i];
        if ((Object.keys(voice) as (keyof Voice)[]).every(k => voice[k] === old[k])) return previous;
        const next = previous.slice();
        next[i] = voice;
        return next;
      });
    }
    else if (event.type === 'voice:leave') {
      if (event.channelId === current.current.call?.channelId && event.userId !== current.current.user?.id && !current.current.deafened) {
        playSound('peerLeave');
      }
      if (event.channelId === current.current.call?.channelId) {
        const sk = `screen:${event.userId}`;
        local.setScreenSubscribed(event.userId, false);
        setWatchedStreams(prev => prev.includes(sk) ? prev.filter(k => k !== sk) : prev);
        setPrimaryStream(prev => prev === sk ? null : prev);
        setPipStreamKey(prev => prev === sk ? null : prev);
      }
      setVoices(previous => previous.filter(v => !(v.userId === event.userId && v.channelId === event.channelId)));
    }
    else if (event.type === 'voice:snapshot') setVoices(previous => [...previous.filter(v => !event.voices.some((next: Voice) => next.userId === v.userId)), ...event.voices]);
    else if (event.type === 'cinema:library' && event.channelId === current.current.cinemaChannelId) {
      setCinemaRevision(n => n + 1);
    }
    else if (event.type === 'cinema:magnet' && event.channelId === current.current.cinemaChannelId) {
      setCinemaMagnet(event.magnet || null);
    }
    else if (event.type === 'cinema:state' && event.channelId === current.current.call?.channelId) {
      const id = event.session?.id || null;
      const prevId = cinemaId.current;
      if (id && !prevId && !current.current.deafened) playSound('cinemaStart');
      if (!id && prevId && !current.current.deafened) playSound('cinemaEnd');
      // Never auto-watch a cinema session on start or join; only clean up when it ends.
      if (!id) {
        const key = `cinema:${event.channelId}`;
        setWatchCinema(false);
        setWatchedStreams(prev => prev.filter(k => k !== key));
        setPrimaryStream(prev => prev === key ? null : prev);
        setPipStreamKey(prev => prev === key ? null : prev);
      }
      cinemaId.current = id;
      setCinemaState({ session: event.session, queue: event.queue, version: event.version, now: event.now });
      setDetail(prev => {
        if (!prev || prev.server.id !== current.current.call?.serverId) return prev;
        const rest = (prev.cinemaMeta || []).filter(m => m.channelId !== event.channelId);
        if (event.session) {
          rest.push({
            channelId: event.channelId,
            title: event.session.title || (event.session.sourceType === 'youtube' ? 'YouTube' : 'Sessão ativa'),
            sourceType: event.session.sourceType || 'library',
            ...(event.session.youtubeId ? { youtubeId: event.session.youtubeId } : {}),
          });
        }
        return { ...prev, cinemaMeta: rest };
      });
    }
    else if (event.type === 'stream:snapshot') {
      const cid = String(event.channelId);
      setStreamViewers(prev => ({ ...prev, [cid]: event.viewers || {} }));
      setStreamThumbs(prev => ({ ...prev, [cid]: event.thumbs || {} }));
    }
    else if (event.type === 'stream:viewers') {
      const cid = String(event.channelId);
      const sk = String(event.streamKey);
      const list = Array.isArray(event.viewers) ? event.viewers : [];
      setStreamViewers(prev => {
        const byChan = { ...(prev[cid] || {}) };
        if (list.length) byChan[sk] = list;
        else delete byChan[sk];
        return { ...prev, [cid]: byChan };
      });
    }
    else if (event.type === 'stream:thumb') {
      const cid = String(event.channelId);
      const sk = String(event.streamKey);
      const ts = Number(event.updatedAt || 0);
      setStreamThumbs(prev => {
        const byChan = { ...(prev[cid] || {}) };
        if (ts > 0) byChan[sk] = ts;
        else delete byChan[sk];
        return { ...prev, [cid]: byChan };
      });
    }
    else if (event.type === 'stream:viewer-sound') {
      if (current.current.prefs.viewerSoundsEnabled !== false && !current.current.deafened) {
        playSound(event.action === 'join' ? 'viewerJoin' : 'viewerLeave');
      }
    }
    else if (event.type === 'radio:update') {
      const nextRadio = event.radio || null;
      const srvId = event.serverId || nextRadio?.serverId || detail?.server.id || current.current.call?.serverId || '';
      if (srvId) {
        const patchDetail = (d: Detail): Detail => {
          const prevList = d.radioChannels || [];
          const filtered = prevList.filter(r => r.channelId !== event.channelId);
          return { ...d, radioChannels: nextRadio ? [...filtered, nextRadio] : filtered };
        };
        setDetail(prev => (prev && prev.server.id === srvId ? patchDetail(prev) : prev));
        setServerDetails(prev => (prev[srvId] ? { ...prev, [srvId]: patchDetail(prev[srvId]) } : prev));
      }
      if (event.channelId === current.current.call?.channelId) {
        setRoomRadio(nextRadio);
        if (!nextRadio) setListenRadio(false);
      }
    }
    else if (event.type === 'voice:joined') {
      const generation = ++callGeneration.current;
      const nextCall = { channelId: event.channelId, serverId: event.serverId, name: event.channelName, startedAt: Date.now() };
      setCall(nextCall); current.current.call = nextCall;
      playSound('join');
      void (async () => {
        await local.setAudioPreferences(current.current.prefs);
        local.micDeviceId = current.current.prefs.micDevice || null;
        local.camDeviceId = current.current.prefs.camDevice || null;
        await local.connect(event.lkUrl, event.lkToken, event.userId);
        if (generation !== callGeneration.current) return;
        try {
          if (current.current.deafened || current.current.micMuted) {
            local.muteMic();
          } else if (!local.micOn && !changingAudio.current) {
            await local.toggleMic();
          }
        } catch (err) {
          console.warn('[resenhacast] mic auto-start:', err);
          const name = (err as { name?: string })?.name;
          if (name === 'NotFoundError' || name === 'DevicesNotFoundError') setNotice('Você entrou sem microfone: nenhum microfone foi encontrado.');
          else if (name === 'NotReadableError' || name === 'TrackStartError') setNotice('Você entrou com o microfone desligado: aparelho em uso por outro app.');
          else if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') setNotice('Você entrou com o microfone desligado. Libere a permissão no cadeado do navegador.');
          else setNotice('Você entrou com o microfone desligado. Clique no ícone do microfone para tentar de novo.');
        }
        if (generation !== callGeneration.current) { local.stopAll(); return; }
        publishState(); setJoining(false);
        if (pendingWatchRef.current) {
          const targetKey = pendingWatchRef.current;
          pendingWatchRef.current = null;
          watchStream(targetKey);
        }
        if (pendingAutoShareRef.current && pendingAutoShareRef.current.channelId === event.channelId) {
          pendingAutoShareRef.current = null;
          if (!local.screenOn) {
            if (window.resenhaDesktop) setDesktopPickerOpen(true);
            else setTransmitOpen(true);
            setNotice('Escolha a janela ou jogo para começar sua live no Discord!');
          }
        }
        if (pendingRadioListenRef.current === event.channelId) {
          pendingRadioListenRef.current = null;
          setListenRadio(true);
        }
      })().catch(e => { if (generation === callGeneration.current) { disconnect(); notifyError(e); } });
    } else if (event.type === 'voice:ended') { if (current.current.call) playSound('leave'); endLocalCall(); if (event.reason) setNotice(event.reason); }
    else if (event.type === 'error') { setJoining(false); if (!current.current.call) setCallView(false); playSound('error'); setError(event.message); }
    else if (event.type === 'reaction' && event.channelId === current.current.call?.channelId) { if (event.userId !== current.current.user?.id && !current.current.deafened) playSound('reaction'); setReaction(event.emoji); }
  };

  useEffect(() => {
    applyTheme(theme);
    applyAppearance(appearance, theme);
  }, [theme, appearance]);
  useEffect(() => {
    applyPerformance(performancePrefs);
  }, [performancePrefs]);
  // Capture and upload a single lightweight static screen thumbnail at start and every 120s.
  useEffect(() => {
    if (!call || !local.screenOn || !user) return;
    const chId = call.channelId;
    const myId = user.id;
    let cancelled = false;
    let capturedInitial = false;
    const pushThumb = async () => {
      if (cancelled || !local.screenOn) return;
      // Avoid spawning a temporary <video> + <canvas> decode on the GPU while the user is focused in-game.
      if (capturedInitial && (document.hidden || document.documentElement.hasAttribute('data-game-background'))) {
        return;
      }
      const dataUrl = await local.captureScreenThumbnail();
      if (!dataUrl || cancelled) return;
      capturedInitial = true;
      void api(`/streams/thumb/${chId}/screen/${myId}`, 'POST', { dataUrl }).catch(() => {});
    };
    const first = window.setTimeout(() => void pushThumb(), 1500);
    const interval = window.setInterval(() => void pushThumb(), 120_000);
    return () => {
      cancelled = true;
      window.clearTimeout(first);
      window.clearInterval(interval);
    };
  }, [call?.channelId, local.screenOn, user?.id]);
  useEffect(() => { setSoundPreferences(prefs.soundsEnabled, prefs.soundVolume); }, [prefs.soundsEnabled, prefs.soundVolume]);
  const totalUnreadCount = useMemo(() => {
    const chIds = new Set([...Object.keys(unreadChannels), ...Object.keys(mentionChannels)]);
    let sum = friendsState.incoming.length;
    for (const id of chIds) {
      sum += Math.max(unreadChannels[id] || 0, mentionChannels[id]?.count || 0);
    }
    for (const c of Object.values(unreadDms)) sum += c || 0;
    return sum;
  }, [unreadChannels, mentionChannels, unreadDms, friendsState.incoming.length]);

  useEffect(() => {
    document.title = totalUnreadCount > 0 ? `(${totalUnreadCount}) Resenha Cast` : 'Resenha Cast — Compartilha e resenha.';
    const desk = window.resenhaDesktop;
    if (!desk?.setBadge) return;
    if (totalUnreadCount <= 0) {
      if (lastBadgeLabelRef.current !== '') {
        lastBadgeLabelRef.current = '';
        desk.setBadge(0, '');
      }
      return;
    }
    const label = totalUnreadCount > 999 ? '999+' : String(totalUnreadCount);
    if (lastBadgeLabelRef.current === label) return;
    lastBadgeLabelRef.current = label;
    const size = 48;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 22, 0, Math.PI * 2);
    ctx.fillStyle = '#ED4245';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#121215';
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = label.length <= 1 ? 26 : label.length === 2 ? 22 : label.length === 3 ? 17 : 14;
    ctx.font = `800 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(label, size / 2, size / 2 + 1);
    desk.setBadge(totalUnreadCount, canvas.toDataURL('image/png'));
  }, [totalUnreadCount]);
  useEffect(() => {
    const desk = window.resenhaDesktop;
    if (!desk?.isDesktop) return;
    void desk.updater.getState().then(setDesktopUpdater).catch(() => {});
    void desk.windowControls.isMaximized().then(setDesktopMaximized).catch(() => {});
    const unsubUpd = desk.updater.onStatus(setDesktopUpdater);
    const unsubMax = desk.windowControls.onMaximizeChange(setDesktopMaximized);

    const checkWebBuild = async () => {
      try {
        const res = await fetch('/health', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { buildId?: string };
        if (!data.buildId) return;
        if (!initialBuildIdRef.current) {
          initialBuildIdRef.current = data.buildId;
        } else if (data.buildId !== initialBuildIdRef.current) {
          setWebUpdateReady(true);
          void desk.updater.checkNow().catch(() => {});
        }
      } catch {}
    };
    void checkWebBuild();
    const timer = window.setInterval(checkWebBuild, 60_000);
    return () => { unsubUpd(); unsubMax(); window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (!audioBlocked) return;
    const remoteCount = call ? voices.filter(v => v.channelId === call.channelId && v.userId !== user?.id).length : 0;
    if (!call || remoteCount === 0) {
      setAudioBlocked(false);
      return;
    }
    const retryUnlock = () => { void unlockRemoteAudio(); };
    window.addEventListener('pointerdown', retryUnlock, { passive: true, capture: true });
    window.addEventListener('keydown', retryUnlock, { passive: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', retryUnlock, true);
      window.removeEventListener('keydown', retryUnlock, true);
    };
  }, [audioBlocked, call, voices, user?.id, unlockRemoteAudio]);
  useEffect(() => {
    if (!user?.id) return;
    try { localStorage.setItem(`resenhacast:tabs:${user.id}`, JSON.stringify(tabs)); } catch {}
  }, [tabs, user?.id]);
  // Prune expired typing indicators only when maps are non-empty
  useEffect(() => {
    const prune = (prev: Record<string, Record<string, { name: string; until: number }>>, now: number) => {
      if (!Object.keys(prev).length) return prev;
      let changed = false;
      const next: typeof prev = {};
      for (const [chId, users] of Object.entries(prev)) {
        const kept: Record<string, { name: string; until: number }> = {};
        for (const [uid, info] of Object.entries(users)) {
          if (info.until > now) kept[uid] = info; else changed = true;
        }
        if (Object.keys(kept).length) next[chId] = kept;
      }
      return changed ? next : prev;
    };
    const id = window.setInterval(() => {
      const now = Date.now();
      setTypingMap(prev => prune(prev, now));
      setDmTypingMap(prev => prune(prev, now));
    }, 1500);
    return () => window.clearInterval(id);
  }, []);

  const activeRadioUrl = watchCinema && callView && cinemaState?.session ? '' : (localRadio?.url || (listenRadio && roomRadio?.streamUrl ? roomRadio.streamUrl : ''));
  useEffect(() => {
    const el = radioAudioRef.current;
    if (!el) return;
    el.volume = Math.max(0, Math.min(1, radioVolume / 100));
    if (!activeRadioUrl) { el.pause(); el.removeAttribute('src'); el.load(); return; }
    if (el.src !== activeRadioUrl || el.paused) { el.src = activeRadioUrl; void el.play().catch(() => setAudioBlocked(true)); }
  }, [activeRadioUrl, radioVolume]);

  useEffect(() => {
    let cancelled = false;
    api<{ user: User }>('/auth/me').then(result => { if (!cancelled) setUser(result.user); }).catch(e => { if (!cancelled && !(e instanceof ApiError && e.status === 401)) notifyError(e); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [notifyError]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setTabs(loadStoredTabs(user.id));
    setActiveTabId('pinned');
    current.current.activeTabId = 'pinned';
    void Promise.all([loadServers(), loadExpressions(), loadFriends().catch(() => EMPTY_FRIENDS), loadDms().catch(() => [])]).then(([list]) => {
      if (cancelled) return;
      const stored = localStorage.getItem('resenhacast:selected-server');
      const initialSrv = list.find(s => s.id === stored)?.id || list[0]?.id || '';
      selectServer(initialSrv);
      const now = Date.now();
      list.slice(0, 8).forEach(s => {
        if (s.id === initialSrv) { lastPrefetchRef.current[s.id] = now; return; }
        lastPrefetchRef.current[s.id] = now;
        api<Detail>(`/servers/${s.id}`).then(res => {
          if (cancelled) return;
          setServerDetails(prev => ({ ...prev, [s.id]: res }));
          setVoices(previous => [...previous.filter(v => v.serverId !== s.id), ...res.voices]);
        }).catch(() => {});
      });
    }).catch(notifyError);
    return () => { cancelled = true; };
  }, [user?.id, loadServers, loadExpressions, loadFriends, loadDms, notifyError]);
  useEffect(() => {
    if (user?.id) playStartupOnce();
  }, [user?.id]);

  useEffect(() => { if (user && serverId) safe(() => loadDetail(serverId)); }, [serverId, user?.id, loadDetail]);

  // Keep selected channel label/tab synced once loadDetail populates it
  useEffect(() => {
    if (!selected || !detail || selected.server_id !== detail.server.id || activeDmId) return;
    syncActiveTab({
      kind: 'channel',
      serverId: detail.server.id,
      channelId: selected.id,
      label: selected.name,
      channelType: selected.type,
      serverName: detail.server.name,
      icon: detail.server.icon,
    });
  }, [selected?.id, detail?.server.id, detail?.server.name, detail?.server.icon, activeDmId, syncActiveTab]);

  useEffect(() => {
    if (!user) return;
    let closed = false, retry: number | undefined;
    const connect = () => {
      if (closed) return;
      const sig = new Signaling<Event>(); socket.current = sig;
      sig.onmessage = event => { if (!closed) eventHandler.current(event); };
      const reconnect = () => {
        if (closed) return;
        setMusicTracks(new Map()); setGameClientId(''); setRealtime(false); endLocalCall();
        window.clearTimeout(retry);
        retry = window.setTimeout(() => {
          api<{ user: User }>('/auth/me').then(() => connect()).catch(e => { if (e instanceof ApiError && e.status === 401) setUser(null); else reconnect(); });
        }, 3000);
      };
      sig.onclose = reconnect;
      void sig.connect().catch(reconnect);
    };
    connect();
    return () => { closed = true; window.clearTimeout(retry); socket.current?.close(); socket.current = null; local.stopAll(); };
  }, [user?.id]);

  useEffect(() => {
    local.onchange = () => renderMedia(n => n + 1);
    local.onMicIssue = setNotice;
    local.onconnection = state => { setConnection(state); if (state === 'disconnected' && current.current.call) { socket.current?.send({ type: 'voice:leave' }); endLocalCall(); } };
    local.onScreenEnded = () => { playSound('screenStop'); publishState(); };
    local.onspeakers = ids => {
      const me = current.current.user?.id;
      const channel = current.current.call?.channelId;
      if (!channel) return;
      setVoices(previous => {
        let next: Voice[] | undefined;
        previous.forEach((voice, i) => {
          if (voice.channelId !== channel || voice.speaking === ids.has(voice.userId)) return;
          next ??= previous.slice();
          next[i] = { ...voice, speaking: !voice.speaking };
        });
        return next ?? previous;
      });
      if (me && speakingSent.current !== ids.has(me)) { speakingSent.current = ids.has(me); socket.current?.send({ type: 'voice:update', speaking: ids.has(me) }); }
    };
    return () => { local.onMicIssue = () => {}; local.onchange = () => {}; local.onconnection = () => {}; local.onspeakers = () => {}; local.stopAll(); };
  }, []);

  // Load channel or DM messages whenever active conversation changes
  const activeConvoKey = !user ? '' : activeDmId ? `dm:${activeDmId}` : selected?.type === 'text' ? `ch:${selected.id}` : '';
  useEffect(() => {
    if (!user?.id) { setMutedChannels({}); return; }
    try {
      const raw = JSON.parse(localStorage.getItem(`resenhacast:muted-ch:${user.id}`) || '{}') as Record<string, boolean>;
      setMutedChannels(raw && typeof raw === 'object' ? raw : {});
    } catch {
      setMutedChannels({});
    }
  }, [user?.id]);

  // Global keyboard shortcuts: Ctrl+K Quick Switcher & Ctrl+Tab cycling between tabs
  useEffect(() => {
    if (!user) return;
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setTabSwitcherOpen(o => !o);
      } else if (e.ctrlKey && e.key === 'Tab' && tabs.length > 1) {
        e.preventDefault();
        const curIdx = tabs.findIndex(t => t.id === activeTabId);
        const dir = e.shiftKey ? -1 : 1;
        const nextIdx = (curIdx === -1 ? 0 : (curIdx + dir + tabs.length) % tabs.length);
        const targetTab = tabs[nextIdx];
        if (targetTab) {
          setActiveTabId(targetTab.id);
          current.current.activeTabId = targetTab.id;
          applyTabTarget(targetTab.target);
        }
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [user, tabs, activeTabId]);

  useLayoutEffect(() => {
    const generation = ++historyGeneration.current;
    setLoadedConvoKey('');
    setPinsOpen(false);
    setPinnedMessages([]);
    if (!activeConvoKey) {
      setMessages([]);
      setHistoryBusy(false);
      setHasMore(false);
      return;
    }
    const isDm = activeConvoKey.startsWith('dm:');
    const targetId = activeConvoKey.slice(3);
    const pinsEndpoint = isDm ? `/dms/${targetId}/pins` : `/channels/${targetId}/pins`;
    void api<{ pins: Message[] }>(pinsEndpoint).then(res => {
      if (historyGeneration.current === generation) setPinnedMessages(res.pins || []);
    }).catch(() => {});
    activeLastReadId.current = 0;
    if (isDm) {
      setUnreadDms(prev => { if (!prev[targetId]) return prev; const n = { ...prev }; delete n[targetId]; return n; });
    } else {
      setUnreadChannels(prev => { if (!prev[targetId]) return prev; const n = { ...prev }; delete n[targetId]; return n; });
      setMentionChannels(prev => { if (!prev[targetId]) return prev; const n = { ...prev }; delete n[targetId]; return n; });
    }
    setMessages([]); setHasMore(false); setHistoryBusy(true); setDraft(''); setAttachment(null); setAttachmentSpoiler(false); setEmojiOpen(false);
    const endpoint = isDm ? `/dms/${targetId}/messages` : `/channels/${targetId}/messages`;
    api<{ messages: Message[]; hasMore: boolean }>(endpoint).then(result => {
      if (historyGeneration.current !== generation) return;
      const latestId = result.messages.at(-1)?.id ?? 0;
      activeLastReadId.current = getStoredReadId(isDm, targetId, latestId);
      setMessages(previous => [...new Map([...result.messages, ...previous.filter(m => (isDm ? m.thread_id : m.channel_id) === targetId)].map(m => [m.id, m])).values()].sort((a, b) => a.id - b.id));
      setHasMore(result.hasMore);
    }).catch(e => {
      if (historyGeneration.current === generation) notifyError(e);
    }).finally(() => {
      if (historyGeneration.current !== generation) return;
      setLoadedConvoKey(activeConvoKey);
      setHistoryBusy(false);
    });
    return () => { historyGeneration.current++; };
  }, [activeConvoKey, getStoredReadId, notifyError]);

  useEffect(() => {
    const onVisible = () => {
      if (document.hidden) return;
      const sel = current.current.selected;
      if (!current.current.activeDmId && sel && (!current.current.callView || callChatOpen)) {
        setUnreadChannels(prev => { if (!prev[sel.id]) return prev; const n = { ...prev }; delete n[sel.id]; return n; });
        setMentionChannels(prev => { if (!prev[sel.id]) return prev; const n = { ...prev }; delete n[sel.id]; return n; });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [callChatOpen]);

  useEffect(() => {
    if (!user || !inviteCode) return;
    let cancelled = false;
    api<{ invite: { name: string; icon: string } }>(`/invites/${encodeURIComponent(inviteCode)}`).then(result => { if (!cancelled) setInvitation(result.invite); }).catch(e => { if (!cancelled) { notifyError(e); setInviteCode(''); } });
    return () => { cancelled = true; };
  }, [user?.id, inviteCode, notifyError]);

  useEffect(() => { if (reaction) { const timer = setTimeout(() => setReaction(''), 1800); return () => clearTimeout(timer); } }, [reaction]);
  useEffect(() => { if (soundboardToast) { const timer = setTimeout(() => setSoundboardToast(''), 2600); return () => clearTimeout(timer); } }, [soundboardToast]);
  useEffect(() => { if (mentionToast) { const timer = setTimeout(() => setMentionToast(null), 6500); return () => clearTimeout(timer); } }, [mentionToast]);
  useEffect(() => { if (notice) { const timer = setTimeout(() => setNotice(''), 6000); return () => clearTimeout(timer); } }, [notice]);
  const refreshDevices = useCallback(() => {
    return navigator.mediaDevices?.enumerateDevices()
      .then(list => setDevices({
        mics: list.filter(d => d.kind === 'audioinput'),
        cams: list.filter(d => d.kind === 'videoinput'),
        outputs: list.filter(d => d.kind === 'audiooutput'),
      }))
      .catch(notifyError);
  }, [notifyError]);

  useEffect(() => {
    if (!settings && !micMenuOpen && !audioMenuOpen) return;
    void refreshDevices();
    navigator.mediaDevices?.addEventListener('devicechange', refreshDevices);
    return () => { navigator.mediaDevices?.removeEventListener('devicechange', refreshDevices); };
  }, [settings, micMenuOpen, audioMenuOpen, refreshDevices]);

  useEffect(() => {
    if (!transmitOpen && !noiseOpen && !micMenuOpen && !audioMenuOpen && !soundboardOpen && !selfPopOpen) return;
    const onPointer = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest?.('.rc-stage-sb, .rc-call-controls')) return;
      if (userDockRef.current && !userDockRef.current.contains(t)) closeDockPopovers();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDockPopovers();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [transmitOpen, noiseOpen, micMenuOpen, audioMenuOpen, soundboardOpen, selfPopOpen, closeDockPopovers]);

  useEffect(() => {
    if (!channelContextTarget) return;
    const onPointer = () => setChannelContextTarget(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setChannelContextTarget(null); };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
  }, [channelContextTarget]);

  useEffect(() => {
    if (!pinsOpen) return;
    const onPointer = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest?.('.rc-pin-wrap')) setPinsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPinsOpen(false); };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
  }, [pinsOpen]);

  useEffect(() => { if (!noiseOpen && !settings) stopMicTest(); }, [noiseOpen, settings]);
  useEffect(() => () => { stopMicTest(); }, []);

  async function older() {
    const messages = timeline.get();
    if (!hasMore || historyBusy || !messages.length || !activeConvoKey || loadedConvoKey !== activeConvoKey) return;
    const generation = historyGeneration.current;
    const isDm = activeConvoKey.startsWith('dm:');
    const target = activeConvoKey.slice(3);
    setHistoryBusy(true);
    try {
      const endpoint = isDm ? `/dms/${target}/messages?before=${messages[0].id}` : `/channels/${target}/messages?before=${messages[0].id}`;
      const result = await api<{ messages: Message[]; hasMore: boolean }>(endpoint);
      if (generation !== historyGeneration.current) return;
      setMessages(previous => [...new Map([...result.messages, ...previous].map(m => [m.id, m])).values()].sort((a, b) => a.id - b.id));
      setHasMore(result.hasMore);
    } finally {
      if (generation === historyGeneration.current) setHistoryBusy(false);
    }
  }
  function chooseFile(files: FileList | null) {
    if (sending || !files?.length) return;
    if (files.length > 1) { notifyError(new Error('Envie um arquivo por mensagem.')); return; }
    const file = files[0];
    if (!file.size || file.size > 25 * 1024 * 1024) { notifyError(new Error('Escolha um arquivo de até 25 MB.')); return; }
    setAttachmentSpoiler(false);
    setAttachment(file);
  }
  async function sendMessage(event: FormEvent, replyToId?: number | null) {
    event.preventDefault();
    const isDm = !!activeDmId;
    const target = isDm ? activeDmId : selected?.id;
    const draft = draftStore.get();
    if ((!draft.trim() && !attachment) || !target || sending) return;
    const generation = historyGeneration.current;
    setSending(true);
    if (!attachment) setDraft('');
    const content = draft;
    try {
      let result: { message: Message };
      if (attachment) {
        const query = new URLSearchParams({ name: attachment.name, caption: content });
        if (attachmentSpoiler) query.set('spoiler', '1');
        if (replyToId) query.set('reply_to_id', String(replyToId));
        const uploadEndpoint = isDm ? `/api/dms/${target}/attachments?${query}` : `/api/channels/${target}/attachments?${query}`;
        const response = await fetch(uploadEndpoint, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream', 'X-ResenhaCast': '1' }, body: attachment });
        const value = await response.json();
        if (!response.ok) throw new ApiError(value.error || 'Falha ao enviar arquivo.', response.status);
        result = value;
      } else {
        const msgEndpoint = isDm ? `/dms/${target}/messages` : `/channels/${target}/messages`;
        result = await api<{ message: Message }>(msgEndpoint, 'POST', { content, ...(replyToId ? { reply_to_id: replyToId } : {}) });
      }
      const stillSame = isDm ? current.current.activeDmId === target : !current.current.activeDmId && current.current.selected?.id === target;
      if (stillSame && generation === historyGeneration.current) {
        setAttachment(null);
        setAttachmentSpoiler(false);
        if (attachment && draftStore.get() === draft) setDraft('');
        timeline.push(result.message, performancePrefsRef.current.messageLimit, true);
      }
    } catch (e) {
      if (!attachment && generation === historyGeneration.current) {
        setDraft(next => next ? draft + '\n' + next : draft);
      }
      notifyError(e);
    } finally { setSending(false); }
  }
  async function sendDirectMessage(content: string, replyToId?: number | null) {
    const isDm = !!activeDmId;
    const target = isDm ? activeDmId : selected?.id;
    if (!content.trim() || !target || sending) return;
    setSending(true);
    try {
      const msgEndpoint = isDm ? `/dms/${target}/messages` : `/channels/${target}/messages`;
      const result = await api<{ message: Message }>(msgEndpoint, 'POST', { content, ...(replyToId ? { reply_to_id: replyToId } : {}) });
      const stillSame = isDm ? current.current.activeDmId === target : !current.current.activeDmId && current.current.selected?.id === target;
      if (stillSame) {
        timeline.push(result.message, performancePrefsRef.current.messageLimit, true);
      }
    } catch (e) { notifyError(e); } finally { setSending(false); }
  }
  async function submitModal(event: FormEvent) {
    event.preventDefault(); if (!modal) return;
    setFormBusy(true);
    try {
      if (modal.kind === 'server') {
        const result = await api<{ server: Community }>('/servers', 'POST', { name: formName, icon: formIcon }); await loadServers(); selectServer(result.server.id);
      } else if (modal.kind === 'category') await api(`/servers/${serverId}/categories`, 'POST', { name: formName });
      else if (modal.kind === 'rename-category') await api(`/categories/${modal.category!.id}`, 'PATCH', { name: formName });
      else if (modal.kind === 'delete-category') await api(`/categories/${modal.category!.id}`, 'DELETE');
      else if (modal.kind === 'channel') await api(`/servers/${serverId}/channels`, 'POST', { name: formName, type: formType, category_id: formCategory || null });
      else if (modal.kind === 'rename-server') await api(`/servers/${serverId}`, 'PATCH', { name: formName, icon: formIcon });
      else if (modal.kind === 'rename-channel') await api(`/channels/${modal.channel!.id}`, 'PATCH', { name: formName });
      else if (modal.kind === 'delete-channel') await api(`/channels/${modal.channel!.id}`, 'DELETE');
      else if (modal.kind === 'delete-message') {
        const delEndpoint = modal.message!.thread_id ? `/dm/messages/${modal.message!.id}` : `/messages/${modal.message!.id}`;
        await api(delEndpoint, 'DELETE');
        setMessages(previous => previous.filter(m => m.id !== modal.message!.id));
      }
      else if (modal.kind === 'join') { const code = formName.trim().split('/').filter(Boolean).at(-1) || ''; setInviteCode(code); }
      setModal(null);
    } catch (e) { notifyError(e); } finally { setFormBusy(false); }
  }
  async function acceptInvite() {
    setFormBusy(true);
    try { const result = await api<{ serverId: string }>(`/invites/${inviteCode}/accept`, 'POST', {}); await loadServers(); selectServer(result.serverId); setInvitation(null); setInviteCode(''); history.replaceState(null, '', '/'); }
    finally { setFormBusy(false); }
  }
  async function changePrefs(patch: Partial<VoicePrefs>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    localStorage.setItem('resenhacast:voice-prefs', JSON.stringify(next));
    await local.setAudioPreferences(next);
    if (patch.micDevice !== undefined) await local.setMicDevice(patch.micDevice);
    if (patch.camDevice !== undefined) await local.setCamDevice(patch.camDevice);
    if (micTest.current) {
      if (patch.micDevice !== undefined) {
        stopMicTest();
        void startProcessedMicTestRef.current?.(next);
      } else {
        await micTest.current.setPreferences(next);
      }
    }
  }
  async function resetVoicePrefs() {
    setPrefs(defaults);
    localStorage.setItem('resenhacast:voice-prefs', JSON.stringify(defaults));
    await local.setAudioPreferences(defaults);
    if (local.micDeviceId) await local.setMicDevice('');
    if (local.camDeviceId) await local.setCamDevice('');
    if (micTest.current) await micTest.current.setPreferences(defaults);
    setNotice('Preferências de voz restauradas aos padrões.');
  }
  async function toggleDeafen() {
    if (changingAudio.current) return;
    changingAudio.current = true;
    try {
      const next = !current.current.deafened;
      if (!current.current.call) {
        if (next) {
          deafenRestore.current = !current.current.micMuted;
        }
        setDeafened(next);
        current.current.deafened = next;
        playSound(next ? 'deafen' : 'undeafen');
        if (!next && deafenRestore.current) {
          setMicMuted(false);
          current.current.micMuted = false;
        }
        return;
      }
      if (next) { deafenRestore.current = local.micOn; if (local.micOn) await local.toggleMic(); }
      setDeafened(next); current.current.deafened = next;
      playSound(next ? 'deafen' : 'undeafen'); publishState();
      if (!next && deafenRestore.current && !local.micOn) {
        await local.toggleMic();
        setMicMuted(!local.micOn);
        current.current.micMuted = !local.micOn;
        publishState();
      }
    } finally { changingAudio.current = false; }
  }
  const stopMicTest = useCallback(() => {
    micTestGeneration.current++;
    micTest.current?.stop();
    micTest.current = null;
    setTestingMic(false);
    setMicLevel(0);
    setMicDb(-90);
    setMicTestRnnoise(false);
  }, []);
  const startProcessedMicTestRef = useRef<((overridePrefs?: VoicePrefs) => Promise<void>) | null>(null);
  async function startMicTest(overridePrefs?: VoicePrefs) {
    if (testingMic && !overridePrefs) { stopMicTest(); return; }
    stopMicTest();
    const generation = ++micTestGeneration.current;
    const activePrefs = overridePrefs || prefs;
    const session = await startProcessedMicTest(
      activePrefs,
      activePrefs.micDevice,
      micMonitor,
      ({ level, db, rnnoiseActive }) => {
        if (generation !== micTestGeneration.current) return;
        setMicLevel(level);
        setMicDb(db);
        setMicTestRnnoise(rnnoiseActive);
      },
    );
    if (generation !== micTestGeneration.current) {
      session.stop();
      return;
    }
    micTest.current = session;
    setTestingMic(true);
  }
  startProcessedMicTestRef.current = startMicTest;
  function toggleMicMonitor(enabled: boolean) {
    setMicMonitor(enabled);
    micTest.current?.setMonitor(enabled);
  }
  async function logout() {
    await api('/auth/logout', 'POST', {});
    endLocalCall(); socket.current?.close(); setMusicTracks(new Map()); setGameClientId(''); setServerDetails({}); setUser(null); setServers([]); setDetail(null);
    setFriendsState(EMPTY_FRIENDS); setDmThreads([]); setActiveDmId(''); setTabs(DEFAULT_TABS);
    setMiniProfile(null); setFullProfile(null); setSettings(false); setVoices([]);
    setUnreadChannels({}); setMentionChannels({}); setMentionToast(null);
  }

  async function clearMemoryCache(): Promise<string> {
    const keepIds = new Set<string>([serverId, call?.serverId || ''].filter(Boolean));
    const beforeServers = Object.keys(serverDetails).length;
    setServerDetails(prev => {
      const next: Record<string, Detail> = {};
      for (const id of keepIds) {
        if (prev[id]) next[id] = prev[id];
      }
      return next;
    });
    lastPrefetchRef.current = {};
    const limit = performancePrefsRef.current.messageLimit;
    const trimmedMessages = Math.max(0, timeline.get().length - limit);
    if (trimmedMessages > 0) {
      setMessages(prev => prev.slice(-limit));
      setHasMore(true);
    }
    const clearedDisk = await window.resenhaDesktop?.clearCache?.().catch(() => false);
    const removedServers = Math.max(0, beforeServers - keepIds.size);
    return `Cache limpo (${removedServers} servidor(es) em espera, ${trimmedMessages} mensagem(ns) arquivada(s)${clearedDisk ? ' e cache desktop' : ''}).`;
  }

  const activeDmThread = activeDmId ? dmThreads.find(t => t.id === activeDmId) || null : null;
  const dmPeer = activeDmThread?.peer;
  const liveGames = useMemo(() => {
    const games = new Map<string, GameActivity>();
    if (!realtime) return games;
    const update = (person: User) => {
      if (person.activity && person.presence_status !== 'invisible' && person.presence_status !== 'offline') {
        games.set(person.id, person.activity);
      } else games.delete(person.id);
    };
    for (const server of Object.values(serverDetails)) server.members.forEach(update);
    friendsState.friends.forEach(update);
    dmThreads.forEach(thread => update(thread.peer));
    detail?.members.forEach(update);
    if (user) update(user);
    return games;
  }, [realtime, serverDetails, detail?.members, friendsState.friends, dmThreads, user]);
  const chatMembers = useMemo<Member[] | undefined>(() => dmPeer && user
    ? [
        { ...dmPeer, role: 'member', online: Boolean(dmPeer.online) },
        { ...user, role: 'member', online: true },
      ]
    : detail?.members, [dmPeer, user, detail?.members]);

  const memberColorMap = useMemo(() => {
    const memberColorMap = new Map<string, string>();
    if (detail?.roles?.length) {
      const sortedRoles = [...detail.roles].sort((a, b) => b.position - a.position);
      for (const m of detail.members) {
        if (!m.role_ids?.length) continue;
        const top = sortedRoles.find(r => m.role_ids!.includes(r.id) && r.color);
        if (top) memberColorMap.set(m.id, top.color);
      }
    }
    return memberColorMap;
  }, [detail?.members, detail?.roles]);

  const onlineFriends = useMemo(() => {
    const onlinePeersMap = new Map<string, { id: string; display_name: string; avatar: string; username: string; serverId: string; serverName: string; activity?: GameActivity | null }>();
    Object.values(serverDetails).forEach(d => {
      d.members.forEach(m => {
        if (m.online && m.id !== user?.id && !onlinePeersMap.has(m.id)) {
          onlinePeersMap.set(m.id, { id: m.id, display_name: m.display_name, avatar: m.avatar, username: m.username, serverId: d.server.id, serverName: d.server.name, activity: m.activity });
        }
      });
    });
    return [...onlinePeersMap.values()];
  }, [serverDetails, user?.id]);

  const pinnedIdSet = useMemo(() => new Set(pinnedMessages.map(m => m.id)), [pinnedMessages]);
  const cosmeticsByUser = useMemo(() => {
    const map: Record<string, UserCosmetics> = {};
    if (user?.id && user.cosmetics) map[user.id] = user.cosmetics;
    for (const m of detail?.members || []) if (m.cosmetics) map[m.id] = m.cosmetics;
    if (dmPeer?.id && dmPeer.cosmetics) map[dmPeer.id] = dmPeer.cosmetics;
    return map;
  }, [user?.id, user?.cosmetics, detail?.members, dmPeer?.id, dmPeer?.cosmetics]);

  const activeTypingUsers = useMemo(() => {
    const map = activeDmId ? dmTypingMap[activeDmId] : selected ? typingMap[selected.id] : undefined;
    if (!map) return EMPTY_TYPING_USERS;
    const names = Object.values(map).map(x => x.name);
    return names.length ? names : EMPTY_TYPING_USERS;
  }, [activeDmId, dmTypingMap, selected, typingMap]);

  const activeChatTarget = useMemo(
    () => (activeDmThread ? { id: activeDmThread.id, name: activeDmThread.peer.display_name, type: 'text' as const } : selected),
    [activeDmThread?.id, activeDmThread?.peer.display_name, selected],
  );

  const chatDispatchRef = useRef<{
    onJumpedToMsg: () => void;
    onTogglePin: (m: Message, pinned: boolean) => void;
    onMarkRead: (maxId: number) => void;
    onOlder: () => void;
    onSend: (e: FormEvent, replyId?: number | null) => void;
    onSendDirect: (content: string, replyId?: number | null) => Promise<void>;
    onEdit: (id: number, content: string) => Promise<void>;
    onRequestDelete: (m: Message) => void;
    onToggleReaction: (id: number, emoji: string) => void;
    onOpenEmoji: () => void;
    onOpenServerExpressions: (tab: 'emojis' | 'stickers') => void;
    onTyping: () => void;
    onInspectAuthor: (uid: string, rect?: { x: number; y: number }) => void;
    onOpenNewTab: (picked: TabTarget | { kind: 'dm-user'; userId: string; label: string; avatar?: string }) => void;
    onOpenWhatsNew: () => void;
  }>(null!);

  const stableOnJumpedToMsg = useCallback(() => chatDispatchRef.current.onJumpedToMsg(), []);
  const stableOnTogglePin = useCallback((m: Message, pinned: boolean) => chatDispatchRef.current.onTogglePin(m, pinned), []);
  const stableOnMarkRead = useCallback((maxId: number) => chatDispatchRef.current.onMarkRead(maxId), []);
  const stableOnOlder = useCallback(() => chatDispatchRef.current.onOlder(), []);
  const stableOnSend = useCallback((e: FormEvent, replyId?: number | null) => chatDispatchRef.current.onSend(e, replyId), []);
  const stableOnSendDirect = useCallback((content: string, replyId?: number | null) => chatDispatchRef.current.onSendDirect(content, replyId), []);
  const stableOnEdit = useCallback((id: number, content: string) => chatDispatchRef.current.onEdit(id, content), []);
  const stableOnRequestDelete = useCallback((m: Message) => chatDispatchRef.current.onRequestDelete(m), []);
  const stableOnToggleReaction = useCallback((id: number, emoji: string) => chatDispatchRef.current.onToggleReaction(id, emoji), []);
  const stableOnOpenEmoji = useCallback(() => chatDispatchRef.current.onOpenEmoji(), []);
  const stableOnOpenServerExpressions = useCallback((tab: 'emojis' | 'stickers') => chatDispatchRef.current.onOpenServerExpressions(tab), []);
  const stableOnTyping = useCallback(() => chatDispatchRef.current.onTyping(), []);
  const stableOnInspectAuthor = useCallback((uid: string, rect?: { x: number; y: number }) => chatDispatchRef.current.onInspectAuthor(uid, rect), []);
  const stableOnOpenNewTab = useCallback(
    (picked: TabTarget | { kind: 'dm-user'; userId: string; label: string; avatar?: string }) => chatDispatchRef.current.onOpenNewTab(picked),
    [],
  );
  const stableOnOpenWhatsNew = useCallback(() => chatDispatchRef.current.onOpenWhatsNew(), []);

  if (loading) return <div className="rc-loading"><RezenhexLogo size={76} variant="mascot" alt="Resenha Cast" /><p>Abrindo sua resenha…</p></div>;
  if (!user) return <Auth onLogin={setUser} />;

  const owner = detail?.server.owner_id === user.id;
  const liveCinemas = detail?.channels.filter(ch => ch.type === 'voice' &&
    (call?.channelId === ch.id ? !!cinemaState?.session : detail.cinemaChannels?.includes(ch.id))) || [];
  const liveRadios = (detail?.channels.filter(ch => ch.type === 'voice') || [])
    .map(ch => ({
      channel: ch,
      radio: call?.channelId === ch.id ? roomRadio : (detail?.radioChannels?.find(r => r.channelId === ch.id) || null),
    }))
    .filter((entry): entry is { channel: Channel; radio: RadioState } => Boolean(entry.radio));
  function watchCinex(channel: Channel) {
    setCinexProfile(false);
    setMembersOpen(false);
    const key = `cinema:${channel.id}`;
    if (call?.channelId === channel.id) {
      setCinemaOpen(false);
      watchStream(key);
    } else {
      safe(() => joinVoice(channel, key));
    }
  }
  function listenRadex(channel: Channel) {
    setRadexProfile(false);
    setMembersOpen(false);
    setLocalRadio(null);
    if (call?.channelId === channel.id) {
      setListenRadio(true);
    } else {
      pendingRadioListenRef.current = channel.id;
      safe(() => joinVoice(channel));
    }
  }
  const ownedServers = servers.filter(s => s.owner_id === user.id);
  const inviteServers = servers.filter(s => s.owner_id === user.id || hasPermMask(s.my_permissions, PERM.MANAGE_SERVER));
  const friendStatusOf = (uid: string): 'friends' | 'outgoing' | 'incoming' | 'blocked_by_me' | 'none' => {
    if (friendsState.blocked.some(f => f.id === uid)) return 'blocked_by_me';
    if (friendsState.friends.some(f => f.id === uid)) return 'friends';
    if (friendsState.outgoing.some(f => f.id === uid)) return 'outgoing';
    if (friendsState.incoming.some(f => f.id === uid)) return 'incoming';
    return 'none';
  };
  const callPeers = voices.filter(v => v.channelId === call?.channelId).sort(compareVoiceParticipants);
  const personPrefs = (id: string) => audioPrefs[id] || DEFAULT_PREFS;
  const showCall = callView && !!call;
  const soundboardNode = call ? (
    <Suspense fallback={null}>
      <SoundboardPopover
        sounds={expressions.sounds}
        currentServerId={call.serverId}
        canManageCurrentServer={Boolean(serverDetails[call.serverId]?.server.can_manage_expressions || detail?.server.can_manage_expressions)}
        onPlaySound={(soundId) => socket.current?.send({ type: 'soundboard:play', soundId })}
        onOpenManageSounds={() => {
          setSoundboardOpen(false);
          if (call.serverId && call.serverId !== serverId) selectServer(call.serverId);
          setServerSettingsTab('sounds');
        }}
        onClose={() => setSoundboardOpen(false)}
      />
    </Suspense>
  ) : null;
  const selectedVoice = volumeUser ? callPeers.find(v => v.userId === volumeUser) : undefined;
  const modalTitle = modal ? {
    server: 'Criar servidor', category: 'Criar categoria', 'rename-category': 'Editar categoria', 'delete-category': 'Excluir categoria',
    channel: 'Criar canal', 'rename-server': 'Editar servidor', 'rename-channel': 'Renomear canal',
    'delete-channel': 'Excluir canal', 'delete-message': 'Apagar mensagem', join: 'Entrar com convite',
  }[modal.kind] : '';
  const radioPlaying = !!(localRadio || (listenRadio && roomRadio));
  const callServerName = servers.find(s => s.id === call?.serverId)?.name || detail?.server.name || '';
  const textChannels = detail?.channels.filter(c => c.type === 'text') || [];
  const pendingFriendsCount = friendsState.incoming.length;


  const openInspect = (uid: string, rect?: { x: number; y: number }) => {
    if (uid === RESENX_BOT_ID) {
      setResenxProfile(true);
      return;
    }
    const srvMember = detail?.members.find(x => x.id === uid);
    const friendPeer = friendsState.friends.find(x => x.id === uid) || dmThreads.find(t => t.peer.id === uid)?.peer;
    const seed = uid === user.id ? { ...user, online: true } : (srvMember || friendPeer);
    if (!rect) {
      setFullProfile({ userId: uid, tab: 'activity', serverRole: srvMember?.role });
      return;
    }
    setMiniProfile({
      opening: ++profileOpenSequence.current,
      userId: uid,
      x: rect.x,
      y: rect.y,
      serverRole: srvMember?.role,
      seed,
    });
  };

  memberActions.current = {
    inspect: openInspect,
    watch: voice => {
      const channel = detail?.channels.find(c => c.id === voice.channelId);
      if (channel) safe(() => joinVoice(channel, `screen:${voice.userId}`));
    },
    getVoice: id => voices.find(v => v.userId === id),
    contextMenu: (member, v, point) => {
      const targetVoice: Voice = v || {
        userId: member.id,
        channelId: '',
        serverId: detail?.server.id || '',
        name: member.display_name,
        avatar: member.avatar,
        mic: true,
        cam: false,
        screen: false,
        deafened: false,
        speaking: false,
      };
      setVoiceContextTarget({ voice: targetVoice, x: point.x, y: point.y });
    },
    renderLive: (v) => (
      <LiveBadge
        name={v.name}
        avatar={v.avatar}
        avatarOf={avatar}
        kind="screen"
        label={v.screenLabel}
        thumbUrl={thumbUrlFor(v.serverId, v.channelId, `screen:${v.userId}`)}
        viewers={streamViewers[v.channelId]?.[`screen:${v.userId}`] || []}
        watching={call?.channelId === v.channelId && watchedStreams.includes(`screen:${v.userId}`)}
        isSelf={v.userId === user.id}
        onWatch={() => { const ch = detail?.channels.find(c => c.id === v.channelId); if (ch) safe(() => joinVoice(ch, `screen:${v.userId}`)); }}
        onFocus={() => { setPipStreamKey(prev => prev === `screen:${v.userId}` ? null : prev); setCallView(true); }}
        onStopWatch={() => unwatchStream(`screen:${v.userId}`)}
      />
    ),
  };

  const dmBlockedReason = activeDmThread?.relationship.status === 'blocked_by_me'
    ? 'Você bloqueou este usuário. Desbloqueie para enviar mensagens.'
    : activeDmThread?.relationship.status === 'blocked_me'
    ? 'Você não pode enviar mensagens para este usuário.'
    : undefined;

  const dmWelcomeHeader = activeDmThread ? (
    <div className="rc-dm-welcome">
      <AvatarWithCosmetics
        avatar={avatar(activeDmThread.peer.avatar, activeDmThread.peer.display_name)}
        name={activeDmThread.peer.display_name}
        size={72}
        cosmetics={activeDmThread.peer.cosmetics}
        presenceStatus={activeDmThread.peer.presence_status ?? (activeDmThread.peer.online ? 'online' : 'offline')}
        showPresence
        dotCutout="var(--bg)"
      />
      <h1><StyledDisplayName name={activeDmThread.peer.display_name} cosmetics={activeDmThread.peer.cosmetics} /></h1>
      <span className="rc-dm-welcome-handle">@{activeDmThread.peer.username}</span>
      <p>Este é o começo do seu histórico de mensagens diretas com <strong>{activeDmThread.peer.display_name}</strong>.</p>
      <div className="rc-dm-welcome-actions">
        {activeDmThread.relationship.status === 'friends' ? (
          <button type="button" className="rc-secondary" onClick={() => safe(() => handleFriendAction('remove', activeDmThread.peer.id))}>
            <IcUserCheck size={14} /> Desfazer amizade
          </button>
        ) : activeDmThread.relationship.status === 'pending_incoming' ? (
          <button type="button" className="rc-primary" onClick={() => safe(() => handleFriendAction('accept', activeDmThread.peer.id))}>
            <IcUserCheck size={14} /> Aceitar amizade
          </button>
        ) : activeDmThread.relationship.status === 'pending_outgoing' ? (
          <button type="button" className="rc-secondary" onClick={() => safe(() => handleFriendAction('remove', activeDmThread.peer.id))}>
            Cancelar solicitação
          </button>
        ) : activeDmThread.relationship.status === 'none' ? (
          <button type="button" className="rc-primary" onClick={() => safe(() => handleFriendAction('add', activeDmThread.peer.id))}>
            <IcUserPlus size={14} /> Adicionar amigo
          </button>
        ) : null}
        <button type="button" className="rc-secondary" onClick={() => safe(() => handleBlockToggle(activeDmThread.peer.id, activeDmThread.relationship.status === 'blocked_by_me'))}>
          <IcBan size={14} /> {activeDmThread.relationship.status === 'blocked_by_me' ? 'Desbloquear' : 'Bloquear'}
        </button>
        {!dmBlockedReason && (
          <button type="button" className="rc-secondary" onClick={() => safe(async () => {
            const msgRes = await api<{ message: Message }>(`/dms/${activeDmThread.id}/messages`, 'POST', { content: '👋' });
            if (current.current.activeDmId === activeDmThread.id) {
              setMessages(prev => upsertMessage(prev, msgRes.message));
            }
          })}>
            👋 Acenar para {activeDmThread.peer.display_name}
          </button>
        )}
      </div>
    </div>
  ) : undefined;

  const myPerms = detail?.server.my_permissions ?? (owner ? 255 : 0);
  const canManageServer = Boolean(detail && hasPermMask(myPerms, PERM.MANAGE_SERVER));
  const canManageChannels = Boolean(detail && hasPermMask(myPerms, PERM.MANAGE_CHANNELS));
  const canManageExpr = Boolean(detail && (detail.server.can_manage_expressions || hasPermMask(myPerms, PERM.MANAGE_EXPRESSIONS)));
  const canModerateMessages = Boolean(detail && !activeDmThread && hasPermMask(myPerms, PERM.MANAGE_MESSAGES));

  const myServerRoleIds = activeDmThread ? undefined : detail?.members.find(m => m.id === user.id)?.role_ids;
  // Never let a newly mounted panel measure or mark another conversation's rows.
  const historyReady = loadedConvoKey === activeConvoKey;

  chatDispatchRef.current = {
    onJumpedToMsg: () => setJumpToMsgId(null),
    onTogglePin: (message, currentlyPinned) => safe(async () => {
      const baseEp = activeDmThread ? `/dms/${activeDmThread.id}/pins/${message.id}` : `/channels/${selected!.id}/pins/${message.id}`;
      await api(baseEp, currentlyPinned ? 'DELETE' : 'POST', {});
      setNotice(currentlyPinned ? 'Mensagem desafixada.' : 'Mensagem fixada no canal!');
    }),
    onMarkRead: (maxId) => {
      if (!historyReady) return;
      activeLastReadId.current = Math.max(maxId, activeLastReadId.current);
      if (activeDmThread) markDmRead(activeDmThread.id, maxId);
      else if (selected) markChannelRead(selected.id, maxId);
    },
    onOlder: () => safe(older),
    onSend: (e, replyId) => safe(() => sendMessage(e, replyId)),
    onSendDirect: (content, replyId) => sendDirectMessage(content, replyId),
    onEdit: async (id, content) => {
      const editEndpoint = activeDmThread ? `/dm/messages/${id}` : `/messages/${id}`;
      await api(editEndpoint, 'PATCH', { content });
      setMessages(previous => previous.map(m => m.id === id ? { ...m, content, edited_at: Date.now() } : m));
    },
    onRequestDelete: (message) => openModal({ kind: 'delete-message', message }),
    onToggleReaction: (id, emoji) => safe(() => api(activeDmThread ? `/dm/messages/${id}/reactions` : `/messages/${id}/reactions`, 'POST', { emoji })),
    onOpenEmoji: () => setEmojiOpen(true),
    onOpenServerExpressions: (tab) => setServerSettingsTab(tab),
    onTyping: () => {
      const now = Date.now();
      if (now - lastTypingSent.current <= 2400) return;
      lastTypingSent.current = now;
      if (activeDmThread) socket.current?.send({ type: 'typing:start', dmThreadId: activeDmThread.id });
      else if (selected) socket.current?.send({ type: 'typing:start', channelId: selected.id });
    },
    onInspectAuthor: (uid, rect) => openInspect(uid, rect),
    onOpenNewTab: (picked) => {
      if (picked.kind === 'dm-user') {
        safe(() => openDmWithUser(picked.userId, { newTab: true }));
      } else {
        openTabForTarget(picked);
      }
    },
    onOpenWhatsNew: () => setWhatsNewOpen(true),
  };

  const renderChat = (compact = false) => (
    <ChatPanel
      key={activeConvoKey}
      channel={activeChatTarget}
      userId={user.id}
      timeline={timeline}
      historyReady={historyReady}
      hasMore={historyReady && hasMore}
      historyBusy={!historyReady || historyBusy}
      draftStore={draftStore}
      sending={sending}
      attachmentOpen={!!attachment}
      typingUsers={activeTypingUsers}
      compact={compact}
      searchOpen={chatSearchOpen}
      avatarOf={avatar}
      welcomeHeader={activeDmThread ? dmWelcomeHeader : undefined}
      composerPlaceholder={activeDmThread ? `Conversar em @${activeDmThread.peer.display_name}` : undefined}
      composerDisabledReason={activeDmThread ? dmBlockedReason : undefined}
      expressions={expressions}
      currentServerId={detail?.server.id}
      canManageExpressions={canManageExpr}
      canModerateMessages={canModerateMessages}
      memberColorMap={activeDmThread ? undefined : memberColorMap}
      cosmeticsByUser={cosmeticsByUser}
      members={chatMembers}
      roles={activeDmThread ? undefined : detail?.roles}
      myUsername={user.username}
      myRoleIds={myServerRoleIds}
      isDm={Boolean(activeDmThread)}
      lastReadId={historyReady ? activeLastReadId.current : 0}
      pinnedIds={pinnedIdSet}
      jumpToMsgId={jumpToMsgId}
      onJumpedToMsg={stableOnJumpedToMsg}
      onNotice={setNotice}
      onTogglePin={stableOnTogglePin}
      onMarkRead={stableOnMarkRead}
      onOlder={stableOnOlder}
      onSend={stableOnSend}
      onSendDirect={stableOnSendDirect}
      onEdit={stableOnEdit}
      onRequestDelete={stableOnRequestDelete}
      onToggleReaction={stableOnToggleReaction}
      onChooseFile={chooseFile}
      onOpenEmoji={stableOnOpenEmoji}
      onOpenServerExpressions={detail ? stableOnOpenServerExpressions : undefined}
      onTyping={stableOnTyping}
      onInspectAuthor={stableOnInspectAuthor}
      composerRef={composerInput}
      selectionRef={selection}
    />
  );

  const rightPanelVisible = (showCall && callChatOpen)
    || (!!activeDmThread && dmProfileOpen && !showCall)
    || (!activeDmThread && membersOpen);

  return <LiveMusic.Provider value={musicTracks}><LiveGames.Provider value={liveGames}><div className={`rc-app-shell ${isDesktopApp ? 'is-desktop' : ''}`}>
    {isDesktopApp && (
      <header className="rc-desktop-titlebar">
        <div className="rc-dt-brand">
          <button
            type="button"
            className="rc-dt-brand-btn"
            title="Ver novidades desta versão"
            onClick={() => setWhatsNewOpen(true)}
          >
            <RezenhexLogo size={17} variant="mark" />
            <strong>Resenha Cast</strong>
          </button>
          <button
            type="button"
            className="rc-dt-ver-btn"
            title="Ver changelog e novidades desta versão"
            onClick={() => setWhatsNewOpen(true)}
          >
            v{desktopUpdater.version || APP_DISPLAY_VERSION}
          </button>
        </div>
        <div className="rc-dt-actions">
          {desktopUpdater.state === 'checking' && (
            <span className="rc-dt-progress is-checking" title="Verificando atualizações…">
              <i className="rc-upd-dot is-checking" aria-hidden="true" />
              <span>Verificando…</span>
            </span>
          )}
          {desktopUpdater.state === 'downloading' && (
            <span className="rc-dt-progress is-updating" title="Baixando atualização em segundo plano…">
              <i className="rc-upd-dot is-updating" aria-hidden="true" />
              <span>Atualizando… {desktopUpdater.percent || 0}%</span>
            </span>
          )}
          {desktopUpdater.state === 'installing' && (
            <span className="rc-dt-progress is-updating" title="Reiniciando para aplicar a atualização…">
              <i className="rc-upd-dot is-ready" aria-hidden="true" />
              <span>Reiniciando e atualizando…</span>
            </span>
          )}
          {desktopUpdater.state === 'ready' ? (
            <button
              type="button"
              className="rc-desktop-update-btn"
              title={`Atualização v${desktopUpdater.availableVersion || ''} pronta! Clique para reiniciar e atualizar`}
              aria-label="Update pronto — clique para reiniciar e atualizar"
              onClick={() => window.resenhaDesktop?.updater.installNow()}
            >
              <i className="rc-upd-dot is-ready" aria-hidden="true" />
              <IcDownloadArrow size={13} />
              <span>Update pronto · Reiniciar</span>
            </button>
          ) : webUpdateReady && desktopUpdater.state === 'idle' && (
            <button
              type="button"
              className="rc-desktop-update-btn"
              title="Nova atualização disponível! Clique para reiniciar o aplicativo"
              aria-label="Nova atualização disponível — clique para reiniciar"
              onClick={() => window.location.reload()}
            >
              <i className="rc-upd-dot is-ready" aria-hidden="true" />
              <IcDownloadArrow size={13} />
              <span>Update pronto · Reiniciar</span>
            </button>
          )}
          <button type="button" className="rc-dt-win-btn" title="Minimizar" aria-label="Minimizar" onClick={() => window.resenhaDesktop?.windowControls.minimize()}>─</button>
          <button type="button" className="rc-dt-win-btn" title={desktopMaximized ? 'Restaurar' : 'Maximizar'} aria-label="Maximizar" onClick={() => window.resenhaDesktop?.windowControls.maximize()}>{desktopMaximized ? '❐' : '□'}</button>
          <button type="button" className="rc-dt-win-btn is-close" title="Fechar para a bandeja" aria-label="Fechar" onClick={() => window.resenhaDesktop?.windowControls.close()}>✕</button>
        </div>
      </header>
    )}
    <ConversationTabs
      tabs={tabs}
      activeTabId={activeTabId}
      unreadChannels={unreadChannels}
      unreadDms={unreadDms}
      mentionChannels={mentionChannels}
      servers={servers}
      serverDetails={serverDetails}
      dmThreads={dmThreads}
      friends={friendsState.friends}
      switcherOpen={tabSwitcherOpen}
      onSetSwitcherOpen={setTabSwitcherOpen}
      onActivateTab={activateTab}
      onCloseTab={closeTab}
      onOpenNewTab={stableOnOpenNewTab}
      avatarOf={avatar}
      initials={initials}
      showBrandTrigger={!isDesktopApp}
      versionLabel={desktopUpdater.version || APP_DISPLAY_VERSION}
      onOpenWhatsNew={stableOnOpenWhatsNew}
    />

    <div className={`rc-workspace ${rightPanelVisible ? '' : 'without-members'} ${sidebarOpen ? 'sidebar-open' : ''} ${rightPanelVisible ? 'right-drawer-open' : ''}`}>
      {sidebarOpen && (
        <div
          className="rc-drawer-backdrop rc-left-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      {rightPanelVisible && (
        <div
          className="rc-drawer-backdrop rc-right-backdrop"
          onClick={() => {
            setCallChatOpen(false);
            if (isCompactViewport()) {
              setMembersOpen(false);
              setDmProfileOpen(false);
            }
          }}
          aria-hidden="true"
        />
      )}
      <nav className="rc-servers" aria-label="Servidores">
        <button className={`rc-server-icon rc-home ${!serverId ? 'chosen' : ''}`} title="ResenhaCast — início" aria-label="Início" data-tip="Início" onClick={() => selectServer('', { keepDrawer: isCompactViewport() && sidebarOpen })}>
          <RezenhexLogo size={28} variant="mark" />
          {pendingFriendsCount > 0 && <span className="rc-rail-badge">{pendingFriendsCount > 9 ? '9+' : pendingFriendsCount}</span>}
        </button>
        {dmThreads.filter(t => (unreadDms[t.id] || 0) > 0).map(thread => {
          const count = unreadDms[thread.id] || 0;
          return (
            <button
              key={`rail-dm-${thread.id}`}
              className="rc-server-icon rc-rail-dm"
              title={`${thread.peer.display_name} (${count} ${count === 1 ? 'nova mensagem' : 'novas mensagens'})`}
              aria-label={`Abrir conversa com ${thread.peer.display_name}`}
              data-tip={thread.peer.display_name}
              onClick={() => activateDmThread(thread)}
            >
              <Avatar avatar={avatar(thread.peer.avatar, thread.peer.display_name)} size={36} />
              <span className="rc-rail-badge">{count > 99 ? '99+' : count}</span>
            </button>
          );
        })}
        <div className="rc-rail-rule" />
        {servers.map(server => {
          const hasVoice = voices.some(v => v.serverId === server.id);
          const serverMentions = Object.values(mentionChannels).reduce(
            (sum, entry) => (entry.serverId === server.id ? sum + entry.count : sum),
            0,
          );
          const serverUnread = (serverDetails[server.id]?.channels || []).some(ch => (unreadChannels[ch.id] || 0) > 0);
          return <button key={server.id} className={`rc-server-icon ${server.id === serverId ? 'chosen' : ''} ${hasVoice ? 'in-voice' : ''} ${serverUnread || serverMentions > 0 ? 'has-unread' : ''}`} title={serverMentions > 0 ? `${server.name} (${serverMentions} ${serverMentions === 1 ? 'menção' : 'menções'})` : server.name} aria-label={server.name} data-tip={server.name} onClick={() => selectServer(server.id, { keepDrawer: isCompactViewport() && sidebarOpen })}>
            {server.icon ? <img src={server.icon} alt="" /> : initials(server.name)}
            {serverMentions > 0 && <span className="rc-rail-badge">{serverMentions > 99 ? '99+' : serverMentions}</span>}
            {hasVoice && !serverMentions && <span className="rc-rail-voice-dot" aria-hidden="true"><IcVolume size={10} /></span>}
          </button>;
        })}
        <button className="rc-server-icon rc-add" title="Criar servidor" aria-label="Criar servidor" data-tip="Criar servidor" onClick={() => { openModal({ kind: 'server' }); setFormIcon(''); }}>+</button>
        <button className="rc-server-icon rc-add-link" title="Entrar com convite" aria-label="Entrar com convite" data-tip="Entrar com convite" onClick={() => openModal({ kind: 'join' })}><IcLink size={18} /></button>
        <div className="rc-rail-spacer" />
        {!isDesktopApp && (
          <button
            type="button"
            className="rc-server-icon rc-rail-util rc-rail-download"
            title="Baixar ResenhaCast para PC (Windows)"
            aria-label="Baixar ResenhaCast para PC (Windows)"
            data-tip="Baixar app para PC"
            onClick={() => {
              const a = document.createElement('a');
              a.href = '/api/desktop/download';
              a.download = 'ResenhaCast-Setup.exe';
              document.body.appendChild(a);
              a.click();
              a.remove();
              setNotice('Baixando instalador do ResenhaCast para Windows…');
            }}
          >
            <IcDesktop size={18} className="rc-dl-pc" />
            <IcDownloadArrow size={18} className="rc-dl-arrow" />
          </button>
        )}
        {cinemaTarget && (
          <button
            className={`rc-server-icon rc-rail-util ${
              cinemaMagnet?.storageMode === 'permanent' &&
              !cinemaMagnet.permanentVideoId &&
              ['metadata', 'searching_peers', 'preparing', 'downloading', 'importing'].includes(cinemaMagnet.status)
                ? 'radio-live'
                : ''
            }`}
            title={cinemaTarget.inCall ? 'Cineminha · Cinex' : `Cineminha · ${cinemaTarget.channelName} (fora da call)`}
            aria-label="Abrir Cineminha"
            data-tip="Cineminha"
            onClick={() => { setSidebarOpen(false); setCinemaOpen(true); }}
          >
            <img src="/cinex.webp" style={{width:24,height:24}} alt="" />
          </button>
        )}
        <button className={`rc-server-icon rc-rail-util ${radioPlaying ? 'radio-live' : ''}`} title="Radinho · Radex" aria-label="Abrir Radinho" data-tip="Radinho" onClick={() => { setSidebarOpen(false); setRadinhoOpen(true); }}>
          <img src="/radex.webp" style={{width:24,height:24,objectFit:'contain'}} alt="" />
        </button>
      </nav>

      <aside className="rc-channels" aria-label="Canais">
        <header className="rc-sidebar-header">
          {detail ? (
            <div className="rc-srv-header-wrap">
              <button
                type="button"
                className="rc-srv-header-btn"
                onClick={() => setServerMenuOpen(o => !o)}
              >
                <strong>{detail.server.name}</strong>
                {detail.server.tag_text && (
                  <span
                    className="rc-srv-tag-mini"
                    style={{ borderColor: detail.server.tag_color || '#38bdf8', color: detail.server.tag_color || '#38bdf8' }}
                  >
                    {detail.server.tag_icon} {detail.server.tag_text}
                  </span>
                )}
                <IcChevronDown size={13} />
              </button>
              {serverMenuOpen && (
                <div className="rc-srv-dropdown" role="menu">
                  {canManageServer && (
                    <button type="button" onClick={() => {
                      setServerMenuOpen(false);
                      safe(async () => {
                        const result = await api<{ code: string }>(`/servers/${serverId}/invites`, 'POST', {});
                        setInviteLink(`${location.origin}/invite/${result.code}`);
                      });
                    }}>
                      <IcLink size={14} /> Convidar pessoas
                    </button>
                  )}
                  <button type="button" onClick={() => { setServerMenuOpen(false); markServerAsRead(serverId); }}>
                    <IcCheck size={14} /> Marcar servidor como lido
                  </button>
                  <button type="button" onClick={() => { setServerMenuOpen(false); setSidebarOpen(false); setServerSettingsTab('profile'); }}>
                    <IcSettings size={14} /> Configurações do servidor
                  </button>
                  <button type="button" onClick={() => { setServerMenuOpen(false); setSidebarOpen(false); setServerSettingsTab('emojis'); }}>
                    <span>😀</span> Emojis, Figurinhas e Sons
                  </button>
                  {canManageChannels && (
                    <>
                      <div className="rc-context-separator" />
                      <button type="button" onClick={() => { setServerMenuOpen(false); openModal({ kind: 'channel' }); }}>
                        <IcPlus size={14} /> Criar canal
                      </button>
                      <button type="button" onClick={() => { setServerMenuOpen(false); openModal({ kind: 'category' }); }}>
                        <IcPlus size={14} /> Criar categoria
                      </button>
                    </>
                  )}
                  {!owner && (
                    <>
                      <div className="rc-context-separator" />
                      <button type="button" className="danger" onClick={() => {
                        setServerMenuOpen(false);
                        safe(async () => {
                          await api(`/servers/${serverId}/members/${user.id}`, 'DELETE');
                          await loadServers();
                          selectServer('');
                          setNotice('Você saiu do servidor.');
                        });
                      }}>
                        Sair do servidor
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ) : (
            <span className="rc-side-brand"><RezenhexLogo size={20} variant="mark" /><strong>Início</strong></span>
          )}
          <div className="rc-sidebar-header-actions">
            {detail && (
              <IconButton
                title="Configurações do servidor"
                onClick={() => { setServerMenuOpen(false); setSidebarOpen(false); setServerSettingsTab('profile'); }}
              >
                <IcSettings size={16} />
              </IconButton>
            )}
            <IconButton className="rc-drawer-close" title="Fechar menu" onClick={() => setSidebarOpen(false)}><IcClose size={16} /></IconButton>
          </div>
        </header>
        <div className="rc-channel-scroll">
          {detail ? <>
            <div className="rc-server-actions"><span>◈ Servidor privado</span>{canManageServer && <button onClick={() => safe(async () => { const result = await api<{ code: string }>(`/servers/${serverId}/invites`, 'POST', {}); setInviteLink(`${location.origin}/invite/${result.code}`); })}>Convidar <IcLink size={13} /></button>}</div>
            {canManageChannels && <div className="rc-manage"><button onClick={() => openModal({ kind: 'category' })}>+ Categoria</button><button onClick={() => openModal({ kind: 'channel' })}>+ Canal</button></div>}
            {[...detail.categories, { id: '', server_id: serverId, name: 'SEM CATEGORIA' }].map(category => {
              const channels = detail.channels.filter(c => (c.category_id || '') === category.id);
              if (!channels.length && !category.id) return null;
              const collapsed = !!collapsedCategories[category.id || 'none'];
              return <section className={`rc-category ${collapsed ? 'collapsed' : ''}`} key={category.id}>
                <div className="rc-cat-row">
                  <button type="button" className="rc-cat-toggle" onClick={() => setCollapsedCategories(p => ({ ...p, [category.id || 'none']: !collapsed }))}>
                    <IcChevronDown size={11} />
                    <h3>{category.name}</h3>
                  </button>
                  {canManageChannels && category.id && (
                    <button type="button" className="rc-cat-edit" title={`Editar ${category.name}`} onClick={() => openModal({ kind: 'rename-category', category })}>···</button>
                  )}
                </div>
                {!collapsed && channels.map(channel => {
                  const channelVoices = channel.type === 'voice' ? voices.filter(v => v.channelId === channel.id).sort(compareVoiceParticipants) : [];
                  const unread = unreadChannels[channel.id] || 0;
                  const mentions = mentionChannels[channel.id]?.count || 0;
                  const isMutedCh = Boolean(mutedChannels[channel.id]);
                  return <div key={channel.id}>
                    <div
                      className={`rc-channel-row ${selected?.id === channel.id && !showCall ? 'selected' : ''} ${call?.channelId === channel.id ? 'connected' : ''} ${unread ? 'unread' : ''} ${mentions > 0 ? 'has-mention' : ''} ${isMutedCh ? 'muted' : ''}`}
                      onContextMenu={e => { e.preventDefault(); setChannelContextTarget({ channel, x: e.clientX, y: e.clientY }); }}
                    >
                      <button
                        className="rc-channel-link"
                        title={channel.type === 'text' ? `#${channel.name} (clique do meio abre em nova aba)` : channel.name}
                        onClick={() => openChannel(channel)}
                        onAuxClick={e => {
                          if (e.button === 1 && channel.type === 'text') {
                            e.preventDefault();
                            openTabForTarget({
                              kind: 'channel',
                              serverId: channel.server_id,
                              channelId: channel.id,
                              label: channel.name,
                              channelType: channel.type,
                              serverName: detail.server.name,
                              icon: detail.server.icon,
                            });
                          }
                        }}
                      >
                        <span className="rc-channel-symbol">{channel.type === 'text' ? '#' : <IcVolume size={17} />}</span>
                        <span>{channel.name}</span>
                        {mentions > 0 ? (
                          <span className="rc-unread-badge is-mention" title={`${mentions} ${mentions === 1 ? 'menção' : 'menções'}`}>{mentions > 99 ? '99+' : mentions}</span>
                        ) : unread > 0 && (
                          <span className="rc-unread-badge">{unread > 99 ? '99+' : unread}</span>
                        )}
                        {channel.type === 'voice' && channelVoices.length > 0 && <span className="rc-voice-count">{channelVoices.length}</span>}
                        {call?.channelId === channel.id && <i className="rc-dot" />}
                      </button>
                      {owner && <button className="rc-channel-edit" title={`Editar ${channel.name}`} aria-label={`Editar ${channel.name}`} onClick={() => openModal({ kind: 'rename-channel', channel })}>···</button>}
                    </div>
                    {liveCinemas.some(ch => ch.id === channel.id) && (() => {
                      const cMeta = (call?.channelId === channel.id && cinemaState?.session)
                        ? {
                            title: cinemaState.session.title || (cinemaState.session.sourceType === 'youtube' ? 'YouTube' : 'Sessão ativa'),
                            sourceType: cinemaState.session.sourceType || 'library',
                            youtubeId: cinemaState.session.youtubeId,
                          }
                        : detail?.cinemaMeta?.find(m => m.channelId === channel.id);
                      const cThumb = thumbUrlFor(channel.server_id, channel.id, `cinema:${channel.id}`)
                        || (cMeta?.sourceType === 'youtube' && cMeta.youtubeId ? `https://i.ytimg.com/vi/${cMeta.youtubeId}/hqdefault.jpg` : null);
                      return (
                      <div className="rc-voice-person">
                        <LiveBadge
                          name="Cinex"
                          avatar="/cinex.webp"
                          avatarOf={avatar}
                          kind="cinema"
                          label={cMeta?.title || 'Sessão ativa'}
                          youtubeId={cMeta?.sourceType === 'youtube' ? cMeta.youtubeId : undefined}
                          thumbUrl={cThumb}
                          viewers={streamViewers[channel.id]?.[`cinema:${channel.id}`] || []}
                          watching={call?.channelId === channel.id && watchedStreams.includes(`cinema:${channel.id}`)}
                          onWatch={() => watchCinex(channel)}
                          onFocus={() => { setPipStreamKey(prev => prev === `cinema:${channel.id}` ? null : prev); setCallView(true); }}
                          onStopWatch={() => unwatchStream(`cinema:${channel.id}`)}
                        >
                          <button type="button" onClick={() => setCinexProfile(true)} aria-label="Perfil do Cinex">
                            <img src="/cinex.webp" alt="" width="24" height="24" />
                            <span>Cinex</span>
                          </button>
                        </LiveBadge>
                      </div>
                      );
                    })()}
                    {(() => {
                      const activeRadioEntry = liveRadios.find(x => x.channel.id === channel.id);
                      if (!activeRadioEntry) return null;
                      const isListeningChannel = call?.channelId === channel.id && listenRadio && !!roomRadio && !localRadio;
                      return (
                        <div className="rc-voice-person">
                          <RadioBadge
                            radio={activeRadioEntry.radio}
                            channelName={channel.name}
                            listening={isListeningChannel}
                            volume={radioVolume}
                            onListen={() => listenRadex(channel)}
                            onStopListen={() => setListenRadio(false)}
                            onVolume={setRadioVolume}
                            onOpenRadinho={() => setRadinhoOpen(true)}
                          >
                            <button type="button" onClick={e => e.preventDefault()} aria-label={`Radex tocando ${activeRadioEntry.radio.stationName}`}>
                              <img src="/radex.webp" alt="" width="24" height="24" style={{objectFit:'contain'}} />
                              <span>Radex</span>
                            </button>
                          </RadioBadge>
                        </div>
                      );
                    })()}
                    {channel.type === 'voice' && channelVoices.map(v => {
                      const vMember = detail?.members.find(m => m.id === v.userId);
                      return <div className="rc-voice-person" key={v.userId} onContextMenu={event => { event.preventDefault(); setVoiceContextTarget({ voice: v, x: event.clientX, y: event.clientY }); }}>
                      {v.screen ? (
                        <LiveBadge
                          name={v.name}
                          avatar={v.avatar}
                          avatarOf={avatar}
                          kind="screen"
                          label={v.screenLabel}
                          thumbUrl={thumbUrlFor(channel.server_id, channel.id, `screen:${v.userId}`)}
                          viewers={streamViewers[channel.id]?.[`screen:${v.userId}`] || []}
                          watching={call?.channelId === channel.id && watchedStreams.includes(`screen:${v.userId}`)}
                          isSelf={v.userId === user.id}
                          onWatch={() => safe(() => joinVoice(channel, `screen:${v.userId}`))}
                          onFocus={() => { setPipStreamKey(prev => prev === `screen:${v.userId}` ? null : prev); setCallView(true); }}
                          onStopWatch={() => unwatchStream(`screen:${v.userId}`)}
                        >
                          <button onClick={e => { e.stopPropagation(); openInspect(v.userId, { x: e.clientX, y: e.clientY }); }} title={vMember?.activity ? `${v.name} · Jogando ${vMember.activity.name}` : v.name}>
                            <Avatar avatar={avatar(v.avatar, v.name)} size={24} speaking={v.speaking} />
                            <span><StyledDisplayName name={v.name} cosmetics={vMember?.cosmetics} />{v.userId === user.id ? ' (você)' : ''}</span>
                            {vMember?.activity && <IcControllerBlue size={13} />}
                            {(!v.mic || v.deafened) && <IcMicOff size={17} />}{v.deafened && <IcHeadphonesOff size={17} />}{v.cam && <IcCam size={16} />}
                          </button>
                        </LiveBadge>
                      ) : (
                        <button onClick={e => { e.stopPropagation(); openInspect(v.userId, { x: e.clientX, y: e.clientY }); }} title={vMember?.activity ? `${v.name} · Jogando ${vMember.activity.name}` : v.name}>
                          <Avatar avatar={avatar(v.avatar, v.name)} size={24} speaking={v.speaking} />
                          <span><StyledDisplayName name={v.name} cosmetics={vMember?.cosmetics} />{v.userId === user.id ? ' (você)' : ''}</span>
                          {vMember?.activity && <IcControllerBlue size={13} />}
                          {(!v.mic || v.deafened) && <IcMicOff size={17} />}{v.deafened && <IcHeadphonesOff size={17} />}{v.cam && <IcCam size={16} />}
                        </button>
                      )}
                    </div>; })}
                  </div>;
                })}
              </section>;
            })}
          </> : <div className="rc-side-home">
            <button type="button" className="rc-side-jump-btn" onClick={() => { setSidebarOpen(false); setTabSwitcherOpen(true); }}>
              <IcSearch size={13} /> Encontre ou comece uma conversa
            </button>

            <button type="button" className={`rc-home-pill ${homeView === 'hub' ? 'active' : ''}`} onClick={() => selectServer('', { homeMode: 'hub' })}>
              <RezenhexLogo size={18} /> <span>Início</span>
            </button>

            <button type="button" className={`rc-home-pill ${homeView === 'friends' ? 'active' : ''}`} onClick={() => selectServer('', { homeMode: 'friends' })}>
              <IcUsers size={17} /> <span>Amigos</span>
              {pendingFriendsCount > 0 && <span className="rc-unread-badge">{pendingFriendsCount}</span>}
            </button>

            <div className="rc-side-dm-head">
              <span>MENSAGENS DIRETAS</span>
              <button type="button" title="Nova conversa / aba" aria-label="Nova conversa" onClick={() => { setSidebarOpen(false); setTabSwitcherOpen(true); }}>
                <IcPlus size={13} />
              </button>
            </div>

            {dmThreads.length ? dmThreads.map(thread => {
              const unread = unreadDms[thread.id] || 0;
              const isSelected = homeView === 'dm' && activeDmId === thread.id && !showCall;
              const peerNp = thread.peer.cosmetics?.nameplate;
              const peerStatus = thread.peer.presence_status ?? (thread.peer.online ? 'online' : 'offline');
              return (
                <div className={`rc-dm-row ${isSelected ? 'active' : ''} ${unread > 0 ? 'unread' : ''} ${peerNp ? 'rc-has-nameplate' : ''}`} key={thread.id}>
                  <NameplateBackdrop nameplate={peerNp} />
                  <button
                    type="button"
                    className="rc-dm-link"
                    title={`${thread.peer.display_name} (@${thread.peer.username})`}
                    onClick={() => activateDmThread(thread)}
                    onAuxClick={e => {
                      if (e.button === 1) {
                        e.preventDefault();
                        openTabForTarget({
                          kind: 'dm',
                          threadId: thread.id,
                          userId: thread.peer.id,
                          label: thread.peer.display_name,
                          avatar: thread.peer.avatar,
                        });
                      }
                    }}
                  >
                    <AvatarWithCosmetics
                      avatar={avatar(thread.peer.avatar, thread.peer.display_name)}
                      name={thread.peer.display_name}
                      size={28}
                      cosmetics={thread.peer.cosmetics}
                      presenceStatus={peerStatus}
                      showPresence
                      dotCutout="var(--bg-deep)"
                    />
                    <span className="rc-dm-link-copy">
                      <strong><StyledDisplayName name={thread.peer.display_name} cosmetics={thread.peer.cosmetics} /></strong>
                      {thread.peer.online && thread.peer.activity ? (
                        <small className="rc-sub-has-game">
                          <InlineGameStatus activity={thread.peer.activity} hasExtraStatus={Boolean(thread.peer.custom_status)} />
                        </small>
                      ) : (
                        <MusicLine id={thread.peer.id}><small>{thread.peer.custom_status || (peerStatus === 'dnd' ? 'Não perturbar' : peerStatus === 'idle' ? 'Ausente' : thread.peer.online ? 'Disponível' : `@${thread.peer.username}`)}</small></MusicLine>
                      )}
                    </span>
                    {unread > 0 && <span className="rc-unread-badge">{unread > 99 ? '99+' : unread}</span>}
                  </button>
                  <button
                    type="button"
                    className="rc-dm-hide"
                    title="Fechar conversa da lista"
                    aria-label={`Fechar conversa com ${thread.peer.display_name}`}
                    onClick={() => safe(async () => {
                      await api(`/dms/${thread.id}`, 'DELETE');
                      setDmThreads(prev => prev.filter(t => t.id !== thread.id));
                      if (activeDmId === thread.id) selectServer('', { homeMode: 'hub' });
                    })}
                  >
                    <IcClose size={12} />
                  </button>
                </div>
              );
            }) : (
              <p className="rc-side-empty-note">Sem DMs abertas. Adicione amigos ou clique no perfil de um membro.</p>
            )}

            <button type="button" className="rc-side-invite-btn" onClick={() => openModal({ kind: 'join' })}>
              <IcLink size={14} /> Entrar com convite
            </button>
          </div>}
        </div>

        {/* Bottom-left Dock */}
        <div className="rc-user-dock" ref={userDockRef}>
          {transmitOpen && call && (
            <Suspense fallback={null}>
              <TransmitMenu
                quality={local.quality}
                focus={local.screenFocus}
                screenOn={local.screenOn}
                screenAudio={screenAudioDesired}
                onChangeQuality={(q: Quality) => { local.setQuality(q); renderMedia(n => n + 1); }}
                onChangeFocus={(f) => { local.setScreenFocus(f); renderMedia(n => n + 1); }}
                onChangeScreenAudio={(on: boolean) => { setScreenAudioDesired(on); if (local.screenOn) { local.setScreenAudio(on); renderMedia(n => n + 1); } }}
                onStart={(opts) => safe(() => startScreenShare(opts))}
                onStop={() => { local.stopScreen(); playSound('screenStop'); publishState(); }}
                onClose={() => setTransmitOpen(false)}
              />
            </Suspense>
          )}

          {noiseOpen && (
            <section className="rc-noise-pop" role="dialog" aria-label="Supressão de ruído">
              <header className="rc-noise-head">
                <strong>Supressão de ruído</strong>
                <label className="rc-noise-switch" title="Alternar supressão de ruído">
                  <input
                    type="checkbox"
                    aria-label="Alternar supressão de ruído"
                    checked={effectiveNoiseEngine(prefs) !== 'off'}
                    onChange={e => safe(() => changePrefs({
                      inputProfile: 'custom',
                      noiseSuppression: e.target.checked,
                      noiseEngine: e.target.checked ? (prefs.noiseEngine === 'off' ? 'rnnoise' : prefs.noiseEngine) : 'off',
                    }))}
                  />
                </label>
              </header>
              <p>
                Ative a supressão de ruído gratuita via <strong>RNNoise</strong>! Tente fazer barulho, como bater palmas, enquanto fala. Seus amigos ouvirão apenas a sua voz limpa.
              </p>
              <div className="rc-pill-row three">
                {([
                  ['rnnoise', 'RNNoise'],
                  ['browser', 'Navegador'],
                  ['off', 'Desligada'],
                ] as [NoiseEngine, string][]).map(([key, label]) => (
                  <button
                    type="button"
                    key={key}
                    className={effectiveNoiseEngine(prefs) === key ? 'active' : ''}
                    onClick={() => safe(() => changePrefs({
                      inputProfile: 'custom',
                      noiseSuppression: key !== 'off',
                      noiseEngine: key,
                    }))}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="rc-noise-test">
                <div className="rc-noise-test-label">Teste do microfone</div>
                <div className="rc-noise-test-row">
                  <button type="button" className={testingMic ? 'rc-danger-btn' : 'rc-secondary'} onClick={() => safe(() => startMicTest())}>
                    {testingMic ? 'Parar' : 'Testar'}
                  </button>
                  <LedMeter level={testingMic ? micLevel : 0} db={micDb} bars={20} compact />
                </div>
                <label className="rc-inline-check">
                  <input type="checkbox" checked={micMonitor} onChange={e => toggleMicMonitor(e.target.checked)} />
                  <span>Ouvir retorno (use fones)</span>
                </label>
              </div>
              <footer className="rc-noise-foot">
                <span>Gratuito · <strong>{effectiveNoiseEngine(prefs) === 'rnnoise' ? 'RNNoise WASM' : effectiveNoiseEngine(prefs) === 'browser' ? 'WebRTC nativo' : 'Sem filtro'}</strong></span>
                <button type="button" className="rc-link-inline" onClick={() => { closeDockPopovers(); setSidebarOpen(false); setSettingsTab('voice'); setSettings(true); }}>
                  Mais ajustes
                </button>
              </footer>
            </section>
          )}

          {micMenuOpen && (
            <section className="rc-dock-quick-pop" role="dialog" aria-label="Opções do microfone">
              <header><strong>Microfone</strong></header>
              <div className="rc-quick-device-list">
                <button type="button" className={!prefs.micDevice ? 'selected' : ''} onClick={() => safe(() => changePrefs({ micDevice: '' }))}>
                  Padrão do sistema
                </button>
                {devices.mics.map((d, i) => (
                  <button type="button" key={d.deviceId || i} className={prefs.micDevice === d.deviceId ? 'selected' : ''} onClick={() => safe(() => changePrefs({ micDevice: d.deviceId }))}>
                    {d.label || `Microfone ${i + 1}`}
                  </button>
                ))}
              </div>
              <label className="rc-slider-field">
                <span>Volume do microfone — {prefs.inputVolume}%</span>
                <input type="range" min={0} max={200} value={prefs.inputVolume} onChange={e => safe(() => changePrefs({ inputVolume: Number(e.target.value) }))} />
              </label>
              <footer>
                <button type="button" className="rc-secondary" onClick={() => { closeDockPopovers(); setSidebarOpen(false); setSettingsTab('voice'); setSettings(true); }}>
                  Abrir Voz e vídeo
                </button>
              </footer>
            </section>
          )}

          {audioMenuOpen && (
            <section className="rc-dock-quick-pop" role="dialog" aria-label="Opções de áudio">
              <header><strong>Saída de áudio</strong></header>
              {'setSinkId' in HTMLMediaElement.prototype ? (
                <div className="rc-quick-device-list">
                  <button type="button" className={!prefs.outputDevice ? 'selected' : ''} onClick={() => safe(() => changePrefs({ outputDevice: '' }))}>
                    Padrão do sistema
                  </button>
                  {devices.outputs.map((d, i) => (
                    <button type="button" key={d.deviceId || i} className={prefs.outputDevice === d.deviceId ? 'selected' : ''} onClick={() => safe(() => changePrefs({ outputDevice: d.deviceId }))}>
                      {d.label || `Saída ${i + 1}`}
                    </button>
                  ))}
                </div>
              ) : (
                <small className="rc-voice-hint">Saída gerenciada pelo sistema operacional neste navegador.</small>
              )}
              <label className="rc-slider-field">
                <span>Volume de saída — {prefs.outputVolume}%</span>
                <input type="range" min={0} max={200} value={prefs.outputVolume} onChange={e => safe(() => changePrefs({ outputVolume: Number(e.target.value) }))} />
              </label>
              <footer>
                <button type="button" className="rc-secondary" onClick={() => { closeDockPopovers(); setSidebarOpen(false); setSettingsTab('voice'); setSettings(true); }}>
                  Abrir Voz e vídeo
                </button>
              </footer>
            </section>
          )}

          {soundboardOpen && call && !showCall && soundboardNode}

          {(call || joining) && (
            <div className="rc-voice-card">
              <div className="rc-call-dock">
                <div className="rc-call-dock-info">
                  <button type="button" className="rc-call-status" aria-label="● Voz conectada" onClick={() => setCallView(true)}>
                    <IcSignal size={14} />
                    <span>{connection === 'connected' ? 'Voz conectada' : connection === 'reconnecting' ? 'Reconectando…' : 'Conectando…'}</span>
                    <span className="rc-call-timer">{call ? <CallDuration startedAt={call.startedAt} /> : '0:00'}</span>
                  </button>
                  <small>{callServerName ? `${callServerName} / ` : ''}{call?.name || 'Canal de voz'}</small>
                </div>
                <div className="rc-call-dock-tools">
                  <IconButton
                    title="Supressão de ruído"
                    active={noiseOpen || effectiveNoiseEngine(prefs) !== 'off'}
                    className="rc-noise-btn"
                    onClick={() => { closeDockPopovers('noise'); setNoiseOpen(o => !o); }}
                  >
                    <IcNoiseWave size={17} />
                  </IconButton>
                  <IconButton title="Desconectar" onClick={disconnect} danger>
                    <IcPhoneOff size={17} />
                  </IconButton>
                </div>
              </div>
              <div className="rc-dock-media" role="group" aria-label="Ações rápidas da chamada">
                <button
                  type="button"
                  className={`rc-icon ${local.camOn ? 'active' : ''}`}
                  title={local.camOn ? 'Desligar câmera (painel)' : 'Compartilhar câmera'}
                  aria-label={local.camOn ? 'Desligar câmera (painel)' : 'Compartilhar câmera'}
                  aria-pressed={local.camOn}
                  disabled={!call}
                  onClick={() => safe(toggleCamWithSound)}
                >
                  {local.camOn ? <IcCam size={18} /> : <IcCamOff size={18} />}
                </button>
                <button
                  type="button"
                  className={`rc-icon ${local.screenOn || transmitOpen ? 'active' : ''}`}
                  title={local.screenOn ? 'Gerenciar transmissão' : 'Compartilhar tela (opções)'}
                  aria-label={local.screenOn ? 'Gerenciar transmissão' : 'Compartilhar tela (opções)'}
                  aria-pressed={local.screenOn}
                  disabled={!call}
                  onClick={() => { if (isDesktopApp && !local.screenOn) { closeDockPopovers(); setDesktopPickerOpen(true); } else { closeDockPopovers('transmit'); setTransmitOpen(o => !o); } }}
                >
                  {local.screenOn ? <IcScreen size={18} /> : <IcScreenOff size={18} />}
                </button>
                <button
                  type="button"
                  className={`rc-icon ${soundboardOpen ? 'active' : ''}`}
                  title="Painel de efeitos sonoros"
                  aria-label="Painel de efeitos sonoros"
                  aria-pressed={soundboardOpen}
                  disabled={!call}
                  onClick={() => { closeDockPopovers('soundboard'); setSoundboardOpen(o => !o); }}
                >
                  <IcSoundpad size={18} />
                </button>
                <IconButton title="Abrir Cineminha" active={cinemaOpen} onClick={() => { closeDockPopovers(); setSidebarOpen(false); setCinemaOpen(true); }}>
                  <IcFilm size={18} />
                </IconButton>
              </div>
            </div>
          )}

          {selfPopOpen && (
            <section className="rc-self-scroll" role="dialog" aria-label="Status rápido da conta">
              <div className="rc-self-pop">
              <ProfileEffectLayer effect={user.cosmetics?.profile_effect} variant="self" allowOverflow />
              <div className="rc-card-clip">
              <div className="rc-self-pop-banner" style={{ background: bannerBackground(user.banner, user.profile_color, user.cosmetics?.profile_color_b) }} />
              <div className="rc-self-pop-head">
                <AvatarWithCosmetics
                  avatar={avatar(user.avatar, user.display_name)}
                  name={user.display_name}
                  size={48}
                  cosmetics={user.cosmetics}
                  presenceStatus={(user.presence_status as PresencePreference | undefined) || 'online'}
                  showPresence
                  dotCutout="var(--bg-elev)"
                />
                <div>
                  <strong><StyledDisplayName name={user.display_name} cosmetics={user.cosmetics} /></strong>
                  <button
                    type="button"
                    className="rc-self-handle-copy"
                    title="Copiar nome de usuário"
                    onClick={() => safe(async () => {
                      await navigator.clipboard?.writeText(`@${user.username}`);
                      setNotice(`@${user.username} copiado!`);
                    })}
                  >
                    @{user.username} <IcCopy size={11} />
                  </button>
                </div>
              </div>
              <div className="rc-self-presence-grid" role="group" aria-label="Status de presença">
                {([
                  ['online', 'Disponível'],
                  ['idle', 'Ausente'],
                  ['dnd', 'Ocupado'],
                  ['invisible', 'Invisível'],
                ] as [PresencePreference, string][]).map(([st, label]) => {
                  const active = ((user.presence_status as PresencePreference | undefined) || 'online') === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      className={`rc-self-presence-btn ${active ? 'active' : ''}`}
                      onClick={() => safe(async () => {
                        const res = await api<{ user: User }>('/auth/me/presence', 'PUT', { status: st });
                        setUser(res.user);
                      })}
                    >
                      <PresenceDot status={st} size={10} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
              <form
                className="rc-self-status-form"
                onSubmit={e => {
                  e.preventDefault();
                  if (statusSaving) return;
                  setStatusSaving(true);
                  safe(async () => {
                    try {
                      const res = await api<{ user: User }>('/auth/me', 'PATCH', {
                        display_name: user.display_name,
                        custom_status: statusDraft.trim(),
                      });
                      setUser(res.user);
                      setNotice(statusDraft.trim() ? 'Status atualizado.' : 'Status limpo.');
                    } finally {
                      setStatusSaving(false);
                    }
                  });
                }}
              >
                <label>
                  Status personalizado
                  <div className="rc-self-status-row">
                    <input
                      maxLength={60}
                      value={statusDraft}
                      onChange={e => setStatusDraft(e.target.value)}
                      placeholder="O que você tá fazendo?"
                    />
                    <button type="submit" className="rc-primary" disabled={statusSaving}>
                      {statusSaving ? '…' : 'Salvar'}
                    </button>
                  </div>
                </label>
                <div className="rc-self-pop-presets">
                  {['Jogando', 'Em call', 'Assistindo', ''].map(preset => (
                    <button
                      key={preset || 'clear'}
                      type="button"
                      onClick={() => safe(async () => {
                        setStatusDraft(preset);
                        setStatusSaving(true);
                        try {
                          const res = await api<{ user: User }>('/auth/me', 'PATCH', {
                            display_name: user.display_name,
                            custom_status: preset,
                          });
                          setUser(res.user);
                        } finally {
                          setStatusSaving(false);
                        }
                      })}
                    >
                      {preset || 'Limpar'}
                    </button>
                  ))}
                </div>
              </form>
              <div className="rc-context-separator" />
              <MusicCard id={user.id} />
              {user.activity && user.presence_status !== 'invisible' && (
                <div style={{ padding: '4px 12px 6px' }}>
                  <GameActivityCard activity={user.activity} compact />
                </div>
              )}
              <div className="rc-self-pop-links">
                <button type="button" onClick={() => { setSelfPopOpen(false); openInspect(user.id); }}>
                  <IcUser size={14} /> Meu perfil
                </button>
                <button type="button" onClick={() => { setSelfPopOpen(false); setSidebarOpen(false); setSettingsTab('games'); setSettings(true); }}>
                  <IcControllerBlue size={14} /> Atividade de Jogos
                </button>
                <button type="button" onClick={() => { setSelfPopOpen(false); setSidebarOpen(false); setSettingsTab('cosmetics'); setSettings(true); }}>
                  <IcSparkles size={14} /> Cosméticos Nitro
                </button>
                <button type="button" onClick={() => { setSelfPopOpen(false); setSidebarOpen(false); setSettingsTab('profile'); setSettings(true); }}>
                  <IcEdit size={14} /> Editar perfil
                </button>
                <button type="button" onClick={() => { setSelfPopOpen(false); setSidebarOpen(false); setSettings(true); }}>
                  <IcSettings size={14} /> Configurações
                </button>
              </div>
              </div>
              </div>
            </section>
          )}

          <div className={`rc-self ${user.cosmetics?.nameplate ? 'rc-has-nameplate' : ''}`}>
            <NameplateBackdrop nameplate={user.cosmetics?.nameplate} />
            <button
              type="button"
              className="rc-self-profile"
              onClick={() => {
                const next = !selfPopOpen;
                closeDockPopovers(next ? 'self' : undefined);
                setStatusDraft(user.custom_status || '');
                setSelfPopOpen(next);
              }}
            >
              <AvatarWithCosmetics
                avatar={avatar(user.avatar, user.display_name)}
                name={user.display_name}
                size={34}
                cosmetics={user.cosmetics}
                presenceStatus={(user.presence_status as PresencePreference | undefined) || 'online'}
                showPresence
                dotCutout="var(--bg-deep)"
              />
              <span>
                <strong><StyledDisplayName name={user.display_name} cosmetics={user.cosmetics} /></strong>
                {user.activity && user.presence_status !== 'invisible' ? (
                  <small className="rc-sub-has-game">
                    <InlineGameStatus activity={user.activity} hasExtraStatus={Boolean(call || user.custom_status)} />
                  </small>
                ) : (
                  <MusicLine id={user.id}><small>{call ? 'Em voz' : (user.custom_status || (user.presence_status === 'invisible' ? 'Invisível' : user.presence_status === 'dnd' ? 'Não perturbar' : user.presence_status === 'idle' ? 'Ausente' : 'Disponível'))}</small></MusicLine>
                )}
              </span>
            </button>
            <div className="rc-self-controls">
              {(() => {
                const isMicMuted = deafened || (call ? !local.micOn : micMuted);
                return (
                  <div className={`rc-split-btn ${isMicMuted ? 'is-alert' : ''}`}>
                    <IconButton
                      title={isMicMuted ? 'Ativar microfone' : 'Mutar microfone'}
                      active={isMicMuted}
                      disabled={deafened}
                      onClick={() => safe(toggleMicWithSound)}
                    >
                      {isMicMuted ? <IcMicOff size={19} /> : <IcMic size={19} />}
                    </IconButton>
                    <button
                      type="button"
                      className="rc-split-chevron"
                      title="Opções do microfone"
                      aria-label="Opções do microfone"
                      aria-expanded={micMenuOpen}
                      onClick={() => { closeDockPopovers('mic'); setMicMenuOpen(o => !o); }}
                    >
                      <IcChevronDown size={11} />
                    </button>
                  </div>
                );
              })()}
              <div className={`rc-split-btn ${deafened ? 'is-alert' : ''}`}>
                <IconButton
                  title={deafened ? 'Ativar áudio dos fones' : 'Ensurdecer'}
                  active={deafened}
                  onClick={() => safe(toggleDeafen)}
                >
                  {deafened ? <IcHeadphonesOff size={19} /> : <IcHeadphones size={19} />}
                </IconButton>
                <button
                  type="button"
                  className="rc-split-chevron"
                  title="Opções de áudio"
                  aria-label="Opções de áudio"
                  aria-expanded={audioMenuOpen}
                  onClick={() => { closeDockPopovers('audio'); setAudioMenuOpen(o => !o); }}
                >
                  <IcChevronDown size={11} />
                </button>
              </div>
              <IconButton
                title="Configurações"
                className="rc-self-gear"
                onClick={() => { closeDockPopovers(); setSidebarOpen(false); setSettings(true); }}
              >
                <IcSettings size={19} />
              </IconButton>
            </div>
          </div>
        </div>
      </aside>

      <main className="rc-main">
        <header className="rc-main-header">
          <button
            type="button"
            className="rc-mobile-menu"
            aria-label={sidebarOpen ? 'Fechar canais e servidores' : 'Mostrar canais e servidores'}
            aria-expanded={sidebarOpen}
            onClick={() => {
              const next = !sidebarOpen;
              if (next && isCompactViewport()) {
                setMembersOpen(false);
                setDmProfileOpen(false);
                setCallChatOpen(false);
              }
              setSidebarOpen(next);
            }}
          >
            ☰
            {pendingFriendsCount > 0 && <i className="rc-mobile-menu-dot" aria-hidden="true" />}
          </button>
          {showCall ? (
            <div className="rc-stage-pill">
              <IcVolume size={16} />
              <strong>{call.name}</strong>
              <span>{callServerName} · {callPeers.length} na sala</span>
              <b><CallDuration startedAt={call.startedAt} /></b>
            </div>
          ) : activeDmThread ? (
            <>
              <AvatarWithCosmetics
                avatar={avatar(activeDmThread.peer.avatar, activeDmThread.peer.display_name)}
                name={activeDmThread.peer.display_name}
                size={26}
                cosmetics={activeDmThread.peer.cosmetics}
                presenceStatus={activeDmThread.peer.presence_status ?? (activeDmThread.peer.online ? 'online' : 'offline')}
                showPresence
                dotCutout="var(--bg)"
              />
              <strong><StyledDisplayName name={activeDmThread.peer.display_name} cosmetics={activeDmThread.peer.cosmetics} /></strong>
              <span className="rc-header-description">
                {activeDmThread.peer.custom_status || `@${activeDmThread.peer.username}`}
              </span>
            </>
          ) : homeView === 'friends' && !detail ? (
            <>
              <span className="rc-header-symbol"><IcUsers size={19} /></span>
              <strong>Amigos</strong>
              <span className="rc-header-description">Adicione amigos e comece conversas privadas.</span>
            </>
          ) : selected ? (
            <>
              <span className="rc-header-symbol">#</span>
              <strong>{selected.name}</strong>
              <span className="rc-header-description">Um lugar para a sua galera.</span>
            </>
          ) : (
            <>
              <span className="rc-header-symbol"><RezenhexLogo size={22} variant="mark" /></span>
              <strong>Início</strong>
              <span className="rc-header-description">Sua resenha, do seu jeito.</span>
            </>
          )}
          <div className="rc-header-tools">
            {call && !showCall && (
              <button type="button" className="rc-call-switch" onClick={() => setCallView(true)}>
                <IcVolume size={15} /> <span className="rc-hide-xs">Voltar pra </span><span>sala</span>
              </button>
            )}
            {showCall && (
              <button
                type="button"
                className="rc-call-switch"
                title="Chat da chamada"
                aria-label="Chat da chamada"
                onClick={() => { setSidebarOpen(false); setCallChatOpen(o => !o); }}
              >
                <IcChat size={15} /> <span>{callChatOpen ? 'Fechar chat' : 'Chat'}</span>
              </button>
            )}
            {!showCall && (selected?.type === 'text' || activeDmThread) && (
              <>
                <div className="rc-pin-wrap">
                  <IconButton title="Mensagens fixadas" active={pinsOpen} onClick={() => setPinsOpen(o => !o)}>
                    <IcPin size={17} />
                    {pinnedMessages.length > 0 && <i className="rc-pin-dot">{pinnedMessages.length}</i>}
                  </IconButton>
                  {pinsOpen && (
                    <section className="rc-pins-pop" role="dialog" aria-label="Mensagens fixadas">
                      <header>
                        <strong>Mensagens fixadas ({pinnedMessages.length})</strong>
                        <button type="button" aria-label="Fechar" onClick={() => setPinsOpen(false)}>×</button>
                      </header>
                      <div className="rc-pins-list">
                        {pinnedMessages.length ? pinnedMessages.map(pm => (
                          <div key={pm.id} className="rc-pin-card">
                            <div className="rc-pin-card-head">
                              <Avatar avatar={avatar(pm.avatar, pm.display_name)} size={22} />
                              <strong>{pm.display_name}</strong>
                              <small>{new Date(pm.created_at).toLocaleDateString('pt-BR')}</small>
                            </div>
                            <p>{formatResenxSnippet(pm.user_id, pm.content) || pm.content || (pm.attachment_name ? `Anexo: ${pm.attachment_name}` : 'Mensagem')}</p>
                            <div className="rc-pin-card-actions">
                              <button type="button" onClick={() => { setJumpToMsgId(pm.id); setPinsOpen(false); }}>Ir até mensagem</button>
                              {(activeDmThread || pm.user_id === user.id || canModerateMessages) && (
                                <button type="button" className="danger" onClick={() => safe(async () => {
                                  const ep = activeDmThread ? `/dms/${activeDmThread.id}/pins/${pm.id}` : `/channels/${selected!.id}/pins/${pm.id}`;
                                  await api(ep, 'DELETE');
                                  setPinnedMessages(prev => prev.filter(x => x.id !== pm.id));
                                })}>Desafixar</button>
                              )}
                            </div>
                          </div>
                        )) : <p className="rc-muted">Nenhuma mensagem fixada aqui ainda. Clique com o botão direito ou em ⋯ em uma mensagem para fixar.</p>}
                      </div>
                    </section>
                  )}
                </div>
                <IconButton title="Buscar mensagens" active={chatSearchOpen} onClick={() => setChatSearchOpen(o => !o)}>
                  <IcSearch size={17} />
                </IconButton>
              </>
            )}
            <div className="rc-skin-wrap">
              <IconButton title="Skin e aparência" active={skinMenuOpen} onClick={() => setSkinMenuOpen(o => !o)}>
                <IcSparkles size={17} />
              </IconButton>
              {skinMenuOpen && (
                <div className="rc-skin-pop" role="dialog" aria-label="Escolher skin">
                  <strong>Aparência</strong>
                  {THEME_OPTIONS.map(opt => (
                    <button
                      key={opt.t}
                      type="button"
                      className={theme === opt.t ? 'selected' : ''}
                      onClick={() => { setTheme(opt.t as Theme); setSkinMenuOpen(false); }}
                    >
                      <span className="theme-swatch" style={{ background: opt.swatch }} />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {activeDmThread && !showCall ? (
              <IconButton
                className="rc-mobile-profile-btn"
                title={dmProfileOpen ? 'Ocultar perfil' : 'Mostrar perfil'}
                active={dmProfileOpen}
                onClick={() => {
                  setSidebarOpen(false);
                  setDmProfileOpen(v => !v);
                }}
              >
                <IcUser size={18} />
              </IconButton>
            ) : (
              <IconButton
                title="Mostrar membros"
                active={membersOpen && !(showCall && callChatOpen)}
                onClick={() => {
                  setSidebarOpen(false);
                  if (showCall && callChatOpen) setCallChatOpen(false);
                  setMembersOpen(m => !m);
                }}
              >
                <IcUsers size={19} />
              </IconButton>
            )}
          </div>
        </header>

        {call && !showCall && (
          <div className="rc-mobile-call-strip" role="region" aria-label="Chamada de voz ativa">
            <button type="button" className="rc-mobile-call-info" onClick={() => setCallView(true)}>
              <span className="rc-pod-dot" />
              <span>
                <strong>{call.name}</strong>
                <small>{connection === 'connected' ? <CallDuration startedAt={call.startedAt} prefix="Em chamada · " /> : 'Conectando…'}</small>
              </span>
            </button>
            <div className="rc-mobile-call-actions">
              <IconButton title={local.micOn ? 'Mutar microfone' : 'Ativar microfone'} active={!local.micOn} disabled={deafened} onClick={() => safe(toggleMicWithSound)}>
                {local.micOn ? <IcMic size={16} /> : <IcMicOff size={16} />}
              </IconButton>
              <button type="button" className="rc-call-switch" onClick={() => setCallView(true)}>Ver call</button>
              <IconButton title="Desconectar" danger onClick={disconnect}><IcPhoneOff size={17} /></IconButton>
            </div>
          </div>
        )}

        {!realtime && <div className="rc-connection-banner" role="status">Conectando à resenha…</div>}

        {showCall ? (
          <Suspense fallback={<div className="rc-loading"><p>Carregando chamada…</p></div>}>
            <CallStage
              channelId={call.channelId}
              callPeers={callPeers}
              cosmeticsByUser={cosmeticsByUser}
              userId={user.id}
              local={local}
              avatarOf={avatar}
              deafened={deafened}
              radioPlaying={radioPlaying}
              radioListening={!!localRadio || (listenRadio && !!roomRadio)}
              roomRadio={roomRadio}
              onOpenRadinho={() => setRadinhoOpen(true)}
              onToggleRadioListen={() => {
                if (roomRadio) { setLocalRadio(null); setListenRadio(v => !v); }
                else setRadinhoOpen(true);
              }}
              onOpenCinema={() => setCinemaOpen(true)}
              cinemaActive={!!cinemaState?.session}
              cinemaRef={setCinemaStage}
              soundboardOpen={soundboardOpen}
              soundboardNode={soundboardNode}
              onToggleSoundboard={() => { closeDockPopovers('soundboard'); setSoundboardOpen(o => !o); }}
              callLayout={callLayout}
              watchedStreams={watchedStreams}
              primaryStream={primaryStream}
              pipStreamKey={pipStreamKey}
              onRestorePip={() => { setPipStreamKey(null); setPipHidden(false); }}
              streamViewers={streamViewers[call.channelId] || {}}
              focusedCamera={focusedCamera}
              audioPrefs={audioPrefs}
              reaction={reaction}
              screenAudioDesired={screenAudioDesired}
              onSetLayout={layout => { setCallLayout(layout); }}
              onWatchStream={watchStream}
              onUnwatchStream={unwatchStream}
              onSetPrimaryStream={setPrimaryStream}
              onMinimizeToPip={streamKey => { setPipStreamKey(streamKey); setPipHidden(false); }}
              onSetFocusedCamera={setFocusedCamera}
              onSetPeerAudio={(id, patch) => setAudioPrefs(prev => ({ ...prev, [id]: { ...personPrefs(id), ...patch } }))}
              onOpenVolumeModal={(id) => setVolumeUser(id)}
              onOpenParticipantMenu={(voice, point) => setVoiceContextTarget({ voice, ...point })}
              onToggleMic={() => safe(toggleMicWithSound)}
              onToggleCam={() => safe(toggleCamWithSound)}
              onToggleDeafen={() => safe(toggleDeafen)}
              onDisconnect={disconnect}
              onStartScreen={(opts) => safe(() => startScreenShare(opts))}
              onOpenDesktopPicker={() => setDesktopPickerOpen(true)}
              onStopScreen={() => { local.stopScreen(); playSound('screenStop'); publishState(); }}
              onChangeScreenAudio={(on) => { setScreenAudioDesired(on); if (local.screenOn) { local.setScreenAudio(on); renderMedia(n => n + 1); } }}
              onRenderMedia={() => renderMedia(n => n + 1)}
            />
          </Suspense>
        ) : activeDmThread ? renderChat(false) : selected?.type === 'text' ? renderChat(false) : homeView === 'friends' && !detail ? (
          <Suspense fallback={<div className="rc-loading"><p>Carregando amigos…</p></div>}>
            <FriendsView
              friendsState={friendsState}
              avatarOf={avatar}
              onSendRequest={async username => {
                await api('/friends/request', 'POST', { username });
                await loadFriends();
              }}
              onAcceptRequest={async uid => handleFriendAction('accept', uid)}
              onRemoveFriend={async uid => handleFriendAction('remove', uid)}
              onBlockUser={async uid => handleBlockToggle(uid, false)}
              onUnblockUser={async uid => handleBlockToggle(uid, true)}
              onOpenDm={(uid) => safe(() => openDmWithUser(uid))}
              onOpenDmNewTab={(uid) => safe(() => openDmWithUser(uid, { newTab: true }))}
              onOpenProfile={(uid) => setFullProfile({ userId: uid, tab: 'activity' })}
            />
          </Suspense>
        ) : (
          <div className="rc-home-hub">
            <div className="rc-home-banner">
              <div className="rc-home-hero">
                <button
                  type="button"
                  className="rc-eyebrow"
                  style={{ cursor: 'pointer', background: 'rgba(var(--accent-rgb), 0.14)', border: '1px solid rgba(var(--accent-rgb), 0.34)', borderRadius: 999, padding: '3px 10px', width: 'fit-content' }}
                  title="Ver novidades desta versão"
                  onClick={() => setWhatsNewOpen(true)}
                >
                  RESENHACAST · v{desktopUpdater.version || APP_DISPLAY_VERSION} · Novidades ✦
                </button>
                <h1>Só mais uma resenha, <span>{user.display_name}</span>?</h1>
                <p>Um espaço privado para conversar, ouvir música no Radinho e transmitir em alta definição.</p>
                <div className="rc-home-cta-row">
                  <button className="rc-primary" onClick={() => { openModal({ kind: 'server' }); setFormIcon(''); }}>Criar um servidor</button>
                  <button className="rc-secondary" onClick={() => openModal({ kind: 'join' })}>Tenho um convite</button>
                  <button className="rc-secondary" onClick={() => selectServer('', { homeMode: 'friends' })}><IcUsers size={15} /> Amigos</button>
                  <button className="rc-secondary" onClick={() => setRadinhoOpen(true)}><IcRadio size={15} /> Abrir Radinho</button>
                </div>
              </div>
              <RezenhexMascot userName={user.display_name} />
            </div>

            <section className="rc-home-section">
              <header><h2><RezenhexLogo size={20} variant="online" /> Online agora</h2><span>{onlineFriends.length}</span></header>
              {onlineFriends.length ? (
                <div className="rc-online-chips">
                  {onlineFriends.map(f => (
                    <button key={f.id} type="button" className="rc-online-chip" onClick={e => openInspect(f.id, { x: e.clientX, y: e.clientY })}>
                      <Avatar avatar={avatar(f.avatar, f.display_name)} size={28} />
                      <span>
                        <strong>{f.display_name}</strong>
                        {f.activity ? (
                          <small className="rc-sub-has-game"><InlineGameStatus activity={f.activity} /></small>
                        ) : (
                          <small>{f.serverName}</small>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              ) : <div className="rc-inline-empty"><RezenhexLogo size={24} variant="online" /><p className="rc-muted-inline">Ainda sem galera online por aqui — convide alguém pelo botão ao lado.</p></div>}
            </section>

            <section className="rc-home-section">
              <header><h2>Seus servidores</h2><span>{servers.length}</span></header>
              <div className="rc-server-cards">
                {servers.map(s => {
                  const sVoices = voices.filter(v => v.serverId === s.id);
                  const sMembers = serverDetails[s.id]?.members.length;
                  return (
                    <button key={s.id} type="button" className="rc-server-card" onClick={() => selectServer(s.id)}>
                      <div className="rc-server-card-icon">
                        {s.icon ? <img src={s.icon} alt="" /> : initials(s.name)}
                      </div>
                      <div className="rc-server-card-info">
                        <strong>{s.name}</strong>
                        <small>{sVoices.length ? `● ${sVoices.length} na voz` : 'Servidor privado'}{sMembers ? ` · ${sMembers} membros` : ''}</small>
                      </div>
                      {sVoices.length > 0 && (
                        <div className="rc-server-card-avatars">
                          {sVoices.slice(0, 3).map(v => <Avatar key={v.userId} avatar={avatar(v.avatar, v.name)} size={24} speaking={v.speaking} />)}
                        </div>
                      )}
                    </button>
                  );
                })}
                <button type="button" className="rc-server-card add" onClick={() => { openModal({ kind: 'server' }); setFormIcon(''); }}>
                  <div className="rc-server-card-icon">+</div>
                  <div className="rc-server-card-info">
                    <strong>Novo servidor</strong>
                    <small>pro squad, jogos, resenha…</small>
                  </div>
                </button>
              </div>
            </section>
            {!servers.length && <h2 className="rc-sr-only">Junta a galera.</h2>}
          </div>
        )}
      </main>

      {showCall && callChatOpen ? (
        <aside className="rc-call-chat-drawer" aria-label="Chat da chamada">
          <header>
            <div className="rc-drawer-title">
              <IcChat size={15} />
              <strong>{selected ? `Chat · #${selected.name}` : `Chat de ${call.name}`}</strong>
            </div>
            <div className="rc-drawer-tools">
              {textChannels.length > 1 && (
                <select aria-label="Canal do chat" value={selected?.id || ''} onChange={e => setSelected(textChannels.find(c => c.id === e.target.value) || null)}>
                  {textChannels.map(c => <option key={c.id} value={c.id}>#{c.name}</option>)}
                </select>
              )}
              <div className="rc-pin-wrap">
                <IconButton title="Mensagens fixadas" active={pinsOpen} onClick={() => setPinsOpen(o => !o)}>
                  <IcPin size={15} />
                  {pinnedMessages.length > 0 && <i className="rc-pin-dot">{pinnedMessages.length}</i>}
                </IconButton>
                {pinsOpen && (
                  <section className="rc-pins-pop" role="dialog" aria-label="Mensagens fixadas">
                    <header>
                      <strong>Mensagens fixadas ({pinnedMessages.length})</strong>
                      <button type="button" aria-label="Fechar" onClick={() => setPinsOpen(false)}>×</button>
                    </header>
                    <div className="rc-pins-list">
                      {pinnedMessages.length ? pinnedMessages.map(pm => (
                        <div key={pm.id} className="rc-pin-card">
                          <div className="rc-pin-card-head">
                            <Avatar avatar={avatar(pm.avatar, pm.display_name)} size={22} />
                            <strong>{pm.display_name}</strong>
                            <small>{new Date(pm.created_at).toLocaleDateString('pt-BR')}</small>
                          </div>
                          <p>{formatResenxSnippet(pm.user_id, pm.content) || pm.content || (pm.attachment_name ? `Anexo: ${pm.attachment_name}` : 'Mensagem')}</p>
                          <div className="rc-pin-card-actions">
                            <button type="button" onClick={() => { setJumpToMsgId(pm.id); setPinsOpen(false); }}>Ir até mensagem</button>
                            {(activeDmThread || pm.user_id === user.id || canModerateMessages) && (
                              <button type="button" className="danger" onClick={() => safe(async () => {
                                const ep = activeDmThread ? `/dms/${activeDmThread.id}/pins/${pm.id}` : `/channels/${selected!.id}/pins/${pm.id}`;
                                await api(ep, 'DELETE');
                                setPinnedMessages(prev => prev.filter(x => x.id !== pm.id));
                              })}>Desafixar</button>
                            )}
                          </div>
                        </div>
                      )) : <p className="rc-muted">Nenhuma mensagem fixada aqui ainda.</p>}
                    </div>
                  </section>
                )}
              </div>
              <IconButton title="Buscar mensagens" active={chatSearchOpen} onClick={() => setChatSearchOpen(o => !o)}><IcSearch size={15} /></IconButton>
              <IconButton title="Fechar chat" onClick={() => setCallChatOpen(false)}><IcClose size={15} /></IconButton>
            </div>
          </header>
          {renderChat(true)}
        </aside>
      ) : activeDmThread && dmProfileOpen && !showCall ? (
        <Suspense fallback={null}>
          <DmProfileSidebar
            key={activeDmThread.peer.id}
            userId={activeDmThread.peer.id}
            peerSeed={activeDmThread.peer}
            avatarOf={avatar}
            onOpenFullProfile={(uid, tab) => {
              if (isCompactViewport()) { setMembersOpen(false); setDmProfileOpen(false); setCallChatOpen(false); setSidebarOpen(false); }
              setFullProfile({ userId: uid, tab: tab || 'activity' });
            }}
            onFriendAction={handleFriendAction}
            onBlockToggle={handleBlockToggle}
            onClose={() => setDmProfileOpen(false)}
          />
        </Suspense>
      ) : membersOpen && !activeDmThread && (
        <aside className="rc-members" aria-label="Membros">
          <header>
            <span>MEMBROS — {detail ? detail.members.length + 3 : 0}</span>
            <IconButton className="rc-drawer-close" title="Fechar membros" onClick={() => setMembersOpen(false)}><IcClose size={15} /></IconButton>
          </header>
          {detail && <section>
            <h3>BOTS — 3</h3>
            <div className="rc-member">
              <button onClick={() => setResenxProfile(true)}>
                <span className="rc-member-avatar"><img width="32" height="32" src={RESENX_AVATAR} alt="" /><i className="rc-presence online" /></span>
                <span><strong>ResenX</strong><small>Online · Comandos /</small></span>
              </button>
            </div>
            <div className="rc-member">
              <button onClick={() => setCinexProfile(true)}>
                <span className="rc-member-avatar"><img width="32" height="32" src="/cinex.webp" alt="" /><i className="rc-presence online" /></span>
                <span><strong>Cinex</strong><small>{liveCinemas.length ? 'Transmitindo · ' + liveCinemas.map(c => c.name).join(', ') : 'Online · Cineminha'}</small></span>
              </button>
              {liveCinemas.length === 1 && (() => {
                const ch = liveCinemas[0];
                const cMeta = (call?.channelId === ch.id && cinemaState?.session)
                  ? {
                      title: cinemaState.session.title || (cinemaState.session.sourceType === 'youtube' ? 'YouTube' : ch.name),
                      sourceType: cinemaState.session.sourceType || 'library',
                      youtubeId: cinemaState.session.youtubeId,
                    }
                  : detail?.cinemaMeta?.find(m => m.channelId === ch.id);
                const cThumb = thumbUrlFor(ch.server_id, ch.id, `cinema:${ch.id}`)
                  || (cMeta?.sourceType === 'youtube' && cMeta.youtubeId ? `https://i.ytimg.com/vi/${cMeta.youtubeId}/hqdefault.jpg` : null);
                return (
                <LiveBadge
                  name="Cinex"
                  avatar="/cinex.webp"
                  avatarOf={avatar}
                  kind="cinema"
                  label={cMeta?.title || ch.name}
                  youtubeId={cMeta?.sourceType === 'youtube' ? cMeta.youtubeId : undefined}
                  thumbUrl={cThumb}
                  viewers={streamViewers[ch.id]?.[`cinema:${ch.id}`] || []}
                  watching={call?.channelId === ch.id && watchedStreams.includes(`cinema:${ch.id}`)}
                  onWatch={() => watchCinex(ch)}
                  onFocus={() => { setPipStreamKey(prev => prev === `cinema:${ch.id}` ? null : prev); setCallView(true); }}
                  onStopWatch={() => unwatchStream(`cinema:${ch.id}`)}
                />
                );
              })()}
              {liveCinemas.length > 1 && <button className="rc-live" onClick={() => setCinexProfile(true)}>AO VIVO</button>}
            </div>
            <div className="rc-member">
              <button onClick={() => setRadexProfile(true)}>
                <span className="rc-member-avatar"><img width="32" height="32" style={{objectFit:'contain'}} src="/radex.webp" alt="" /><i className="rc-presence online" /></span>
                <span><strong>Radex</strong><small>{liveRadios.length ? 'Tocando · ' + liveRadios.map(x => x.radio.stationName).join(', ') : 'Online · Radinho'}</small></span>
              </button>
              {liveRadios.length === 1 && (
                <RadioBadge
                  radio={liveRadios[0].radio}
                  channelName={liveRadios[0].channel.name}
                  listening={call?.channelId === liveRadios[0].channel.id && listenRadio && !!roomRadio && !localRadio}
                  volume={radioVolume}
                  onListen={() => listenRadex(liveRadios[0].channel)}
                  onStopListen={() => setListenRadio(false)}
                  onVolume={setRadioVolume}
                  onOpenRadinho={() => setRadinhoOpen(true)}
                />
              )}
              {liveRadios.length > 1 && (
                <button className="rc-radex-badge" onClick={() => setRadexProfile(true)}>
                  <span className="rc-eq-mini" aria-hidden="true"><i /><i /><i /></span>
                  <span>Tocando</span>
                </button>
              )}
            </div>
          </section>}
          {detail && <MemberSections members={detail.members} roles={detail.roles} voices={voices}
            memberColorMap={memberColorMap} actions={memberActions} />}
          {!detail && <p className="rc-muted">Os membros do servidor aparecem aqui.</p>}
        </aside>
      )}
    </div>

    {callPeers.filter(v => v.userId !== user.id).map(v => <div key={v.userId} className="rc-audio-only">{local.getMicStream(v.userId) && <RemoteAudio voice stream={local.getMicStream(v.userId)!} volume={prefs.outputVolume * personPrefs(v.userId).voiceVol / 100} muted={deafened || personPrefs(v.userId).voiceMuted} onBlocked={blocked} onPlaying={unblocked} outputDevice={prefs.outputDevice} />} {watchedStreams.includes(`screen:${v.userId}`) && local.getScreenAudioStream(v.userId) && <RemoteAudio stream={local.getScreenAudioStream(v.userId)!} volume={prefs.outputVolume * personPrefs(v.userId).screenVol / 100} muted={personPrefs(v.userId).screenMuted} onBlocked={blocked} onPlaying={unblocked} outputDevice={prefs.outputDevice} />}</div>)}
    <audio ref={radioAudioRef} hidden />

    {desktopPickerOpen && call && (
      <Suspense fallback={null}>
        <DesktopScreenPicker
          quality={local.quality}
          focus={local.screenFocus}
          screenAudio={screenAudioDesired}
          screenVolume={screenShareVolume}
          onChangeQuality={(q) => { local.setQuality(q); renderMedia(n => n + 1); }}
          onChangeFocus={(f) => { local.setScreenFocus(f); renderMedia(n => n + 1); }}
          onChangeScreenAudio={(on) => setScreenAudioDesired(on)}
          onChangeScreenVolume={(v) => { setScreenShareVolume(v); local.setScreenAudioVolume(v); }}
          onShare={(opts) => {
            setDesktopPickerOpen(false);
            setScreenAudioDesired(opts.withAudio);
            setScreenShareVolume(opts.audioVolume);
            safe(() => startScreenShare(opts));
          }}
          onClose={() => setDesktopPickerOpen(false)}
        />
      </Suspense>
    )}
    {soundboardToast && <div className="rc-sb-toast" role="status">{soundboardToast}</div>}
    {mentionToast && (
      <div className="rc-mention-toast" role="status">
        <button
          type="button"
          className="rc-mention-toast-body"
          onClick={() => {
            if (mentionToast.serverId) {
              selectServer(mentionToast.serverId, { channelId: mentionToast.channelId });
              setCallView(false);
            }
            setMentionToast(null);
          }}
        >
          <RezenhexLogo size={28} variant="notification" />
          <span className="rc-mention-toast-text">
            <strong>{mentionToast.author} marcou você em #{mentionToast.channelName}</strong>
            {mentionToast.preview && <small>{mentionToast.serverName ? `${mentionToast.serverName} · ` : ''}{mentionToast.preview}</small>}
          </span>
        </button>
        <button type="button" className="rc-mention-toast-close" aria-label="Fechar notificação" onClick={() => setMentionToast(null)}>×</button>
      </div>
    )}
    {(error || notice) && <div className={`rc-toast ${error ? 'error' : ''}`} role={error ? 'alert' : 'status'}><RezenhexLogo size={22} variant={error ? 'notification' : 'mark'} /><span>{error || notice}</span><button aria-label="Fechar aviso" onClick={() => { setError(''); setNotice(''); }}>×</button></div>}

    {attachment && <Dialog title={attachment.type.startsWith('image/') ? 'Mandar essa imagem?' : 'Mandar esse arquivo?'} onClose={() => { if (!sending) { setAttachment(null); setAttachmentSpoiler(false); } }} className="rc-attach-dialog">
      <form onSubmit={e => safe(() => sendMessage(e))}>
        <FilePreview file={attachment} large />
        <label>Legenda opcional
          <input defaultValue={draftStore.get()} maxLength={4000} disabled={sending} onChange={e => setDraft(e.target.value)} placeholder="Escreva algo junto da mídia (opcional)" />
        </label>
        {(attachment.type.startsWith('image/') || attachment.type.startsWith('video/')) && (
          <label className="rc-attach-spoiler">
            <input type="checkbox" checked={attachmentSpoiler} disabled={sending} onChange={e => setAttachmentSpoiler(e.target.checked)} />
            <span>Marcar como spoiler</span>
          </label>
        )}
        <footer>
          <button type="button" className="rc-secondary" disabled={sending} onClick={() => { setAttachment(null); setAttachmentSpoiler(false); }}>Cancelar</button>
          <button type="submit" className="rc-primary" aria-label="Enviar mensagem" disabled={sending}>{sending ? 'Enviando…' : 'Enviar'}</button>
        </footer>
      </form>
    </Dialog>}

    {emojiOpen && (
      <Dialog title="Emojis" onClose={() => setEmojiOpen(false)}>
        <Suspense fallback={null}>
          <EmojiPicker onPick={emoji => { const { start, end } = selection.current; const draft = draftStore.get(); const value = draft.slice(0, start) + emoji + draft.slice(end); if (value.length > 4000) return; setDraft(value); setEmojiOpen(false); requestAnimationFrame(() => { composerInput.current?.focus(); composerInput.current?.setSelectionRange(start + emoji.length, start + emoji.length); }); }} />
        </Suspense>
      </Dialog>
    )}

    {(() => {
      const effectivePipKey = call && watchedStreams.length > 0
        ? (pipStreamKey && watchedStreams.includes(pipStreamKey)
            ? pipStreamKey
            : (!showCall
                ? (primaryStream && watchedStreams.includes(primaryStream) ? primaryStream : watchedStreams[watchedStreams.length - 1])
                : null))
        : null;
      return (
        <>
          {cinemaTarget && <Suspense fallback={null}>
            <Cineminha
              key={cinemaTarget.channelId}
              channelId={cinemaTarget.channelId}
              channelName={cinemaTarget.channelName}
              inCall={cinemaTarget.inCall}
              voiceChannels={cinemaTarget.voiceChannels.map(c => ({ id: c.id, name: c.name }))}
              onSelectChannel={(id) => {
                setCinemaBrowseChannelId(id);
                setCinemaMagnet(null);
              }}
              onJoinVoice={() => {
                const ch = detail?.channels.find(c => c.id === cinemaTarget.channelId);
                if (ch) safe(() => joinVoice(ch));
              }}
              stage={call && cinemaTarget.inCall
                ? (effectivePipKey === `cinema:${call.channelId}`
                    ? cinemaPipSlot
                    : (watchedStreams.includes(`cinema:${call.channelId}`) && showCall ? cinemaStage : null))
                : null}
              onWatch={joinCinema}
              onLeave={() => { if (call) unwatchStream(`cinema:${call.channelId}`); }}
              open={cinemaOpen}
              event={cinemaTarget.inCall ? cinemaState : null}
              magnetEvent={cinemaMagnet}
              revision={cinemaRevision}
              onOpen={() => setCinemaOpen(true)}
              onClose={() => setCinemaOpen(false)}
              volume={cinemaVolume}
              muted={cinemaMuted}
              onVolumeChange={setCinemaVolume}
              onMutedChange={setCinemaMuted} />
          </Suspense>}

          {call && effectivePipKey && (() => {
            const isCinema = effectivePipKey === `cinema:${call.channelId}`;
            const targetId = effectivePipKey.startsWith('screen:') ? effectivePipKey.slice('screen:'.length) : '';
            const peer = targetId ? callPeers.find(v => v.userId === targetId) : undefined;
            if (!isCinema && !peer?.screen) return null;
            const pPrefs = targetId ? personPrefs(targetId) : null;
            return (
              <StreamPip
                title={isCinema ? 'Cinex · Cineminha' : (peer?.name || 'Transmissão')}
                kind={isCinema ? 'cinema' : 'screen'}
                stream={!isCinema && targetId ? local.getScreenStream(targetId) : null}
                remoteTrack={!isCinema && targetId ? local.getVideoTrack(targetId, 'screen') : undefined}
                volume={isCinema ? Math.min(100, Math.round(cinemaVolume * 100)) : (pPrefs?.screenVol ?? 100)}
                muted={isCinema ? cinemaMuted : Boolean(pPrefs?.screenMuted)}
                hidden={pipHidden}
                cinemaRef={isCinema ? setCinemaPipSlot : undefined}
                onVolumeChange={(v) => {
                  if (isCinema) { setCinemaMuted(false); setCinemaVolume(v / 100); }
                  else if (targetId) setAudioPrefs(prev => ({ ...prev, [targetId]: { ...personPrefs(targetId), screenVol: v, screenMuted: false } }));
                }}
                onToggleMute={() => {
                  if (isCinema) setCinemaMuted(m => !m);
                  else if (targetId) setAudioPrefs(prev => ({ ...prev, [targetId]: { ...personPrefs(targetId), screenMuted: !personPrefs(targetId).screenMuted } }));
                }}
                onToggleHidden={setPipHidden}
                onExpand={() => { setPipStreamKey(null); setPipHidden(false); setCallView(true); }}
                onStopWatch={() => unwatchStream(effectivePipKey)}
              />
            );
          })()}
        </>
      );
    })()}
    {radinhoOpen && (
      <Suspense fallback={null}>
        <RadinhoModal
          inCall={!!call}
          activeStation={localRadio ? { ...localRadio, scope: 'local' } : (listenRadio && roomRadio) ? { name: roomRadio.stationName, url: roomRadio.streamUrl, scope: 'room' } : null}
          roomRadio={roomRadio}
          volume={radioVolume}
          onVolume={setRadioVolume}
          onPlayLocal={(s) => { playSound('radio'); setListenRadio(false); setLocalRadio(s); }}
          onPlayRoom={(s) => {
            playSound('radio');
            setLocalRadio(null);
            setListenRadio(true);
            socket.current?.send({ type: 'radio:set', stationName: s.name, streamUrl: s.url, favicon: s.favicon });
          }}
          onStopAll={() => {
            setLocalRadio(null);
            setListenRadio(false);
            if (roomRadio && call) socket.current?.send({ type: 'radio:set', streamUrl: '' });
          }}
          onClose={() => setRadinhoOpen(false)}
        />
      </Suspense>
    )}

    {miniProfile && (
      <Suspense fallback={null}>
        <MiniProfilePopover
          key={miniProfile.opening}
          targetUserId={miniProfile.userId}
          seedUser={miniProfile.seed}
          anchor={{ x: miniProfile.x, y: miniProfile.y }}
          meId={user.id}
          serverRole={miniProfile.serverRole}
          voicePeer={voices.find(x => x.userId === miniProfile.userId && x.channelId === call?.channelId)}
          personPrefs={personPrefs(miniProfile.userId)}
          hasScreenAudio={!!local.getScreenAudioStream(miniProfile.userId)}
          avatarOf={avatar}
          onChangePeerAudio={patch => setAudioPrefs(prev => ({ ...prev, [miniProfile.userId]: { ...personPrefs(miniProfile.userId), ...patch } }))}
          onOpenFullProfile={(uid, tab) => {
            if (isCompactViewport()) { setMembersOpen(false); setDmProfileOpen(false); setCallChatOpen(false); setSidebarOpen(false); }
            setFullProfile({ userId: uid, tab: tab || 'activity', serverRole: miniProfile.serverRole });
          }}
          onOpenEditProfile={() => {
            if (isCompactViewport()) { setMembersOpen(false); setDmProfileOpen(false); setCallChatOpen(false); setSidebarOpen(false); }
            setSettingsTab('profile');
            setSettings(true);
          }}
          onQuickMessage={async (uid, text) => {
            const thread = await openDmWithUser(uid);
            const msgRes = await api<{ message: Message }>(`/dms/${thread.id}/messages`, 'POST', { content: text });
            if (current.current.activeDmId === thread.id) {
              setMessages(prev => upsertMessage(prev, msgRes.message));
            }
          }}
          onFriendAction={handleFriendAction}
          onClose={() => setMiniProfile(null)}
        />
      </Suspense>
    )}

    {fullProfile && (
      <Suspense fallback={null}>
        <FullProfileModal
          key={fullProfile.userId}
          userId={fullProfile.userId}
          initialTab={fullProfile.tab}
          meId={user.id}
          ownedServers={ownedServers}
          currentServerId={serverId || undefined}
          currentServerOwner={owner}
          currentServerRole={fullProfile.serverRole || detail?.members.find(m => m.id === fullProfile.userId)?.role}
          voices={voices}
          personPrefs={personPrefs(fullProfile.userId)}
          hasScreenAudio={!!local.getScreenAudioStream(fullProfile.userId)}
          avatarOf={avatar}
          initials={initials}
          onChangePeerAudio={patch => setAudioPrefs(prev => ({ ...prev, [fullProfile.userId]: { ...personPrefs(fullProfile.userId), ...patch } }))}
          onOpenDm={(uid) => safe(() => openDmWithUser(uid))}
          onSelectServer={(sid) => selectServer(sid)}
          onOpenEditProfile={() => {
            if (isCompactViewport()) { setMembersOpen(false); setDmProfileOpen(false); setCallChatOpen(false); setSidebarOpen(false); }
            setSettingsTab('profile');
            setSettings(true);
          }}
          onFriendAction={handleFriendAction}
          onBlockToggle={handleBlockToggle}
          onInviteToServer={async (srv, targetUid, targetName) => {
            const res = await api<{ code: string }>(`/servers/${srv.id}/invites`, 'POST', {});
            const url = `${location.origin}/invite/${res.code}`;
            const thread = await openDmWithUser(targetUid);
            await api(`/dms/${thread.id}/messages`, 'POST', { content: `Convite para ${srv.name}: ${url}` });
            setNotice(`Convite para ${srv.name} enviado na DM de ${targetName}!`);
            setFullProfile(null);
          }}
          onKickFromServer={owner && serverId ? async (targetUid) => {
            await api(`/servers/${serverId}/members/${targetUid}`, 'DELETE');
            setNotice('Membro removido do servidor.');
          } : undefined}
          onSwitchProfile={(uid) => setFullProfile({ userId: uid, tab: 'activity' })}
          onNotice={setNotice}
          onClose={() => setFullProfile(null)}
        />
      </Suspense>
    )}

    {modal && <Dialog title={modalTitle} onClose={() => setModal(null)}><form onSubmit={submitModal}>
      {modal.kind === 'delete-channel' || modal.kind === 'delete-message' || modal.kind === 'delete-category' ? (
        <p>Tem certeza? {modal.kind === 'delete-channel' ? 'O canal e seu histórico serão excluídos.' : modal.kind === 'delete-category' ? 'A categoria será removida (os canais ficam sem categoria).' : 'Esta mensagem será apagada para todos.'}</p>
      ) : (
        <label>{modal.kind === 'join' ? 'Link ou código de convite' : 'Nome'}
          <input autoFocus required maxLength={modal.kind === 'join' ? 300 : 60} value={formName} onChange={e => setFormName(e.target.value)} placeholder={modal.kind === 'server' ? "Big Pelota's Club" : modal.kind === 'join' ? 'https://…/invite/…' : ''} />
        </label>
      )}
      {(modal.kind === 'server' || modal.kind === 'rename-server') && <label>Ícone opcional<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const file = e.target.files?.[0]; if (file) safe(async () => setFormIcon(await avatarFromFile(file))); }} />{formIcon && <Avatar avatar={formIcon} size={48} />}</label>}
      {modal.kind === 'channel' && <><label>Tipo<select value={formType} onChange={e => setFormType(e.target.value as 'text' | 'voice')}><option value="text"># Texto</option><option value="voice">Voz</option></select></label><label>Categoria<select value={formCategory} onChange={e => setFormCategory(e.target.value)}><option value="">Sem categoria</option>{detail?.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label></>}
      {modal.kind === 'rename-channel' && <button type="button" className="rc-danger-text" onClick={() => setModal({ kind: 'delete-channel', channel: modal.channel })}>Excluir este canal…</button>}
      {modal.kind === 'rename-category' && <button type="button" className="rc-danger-text" onClick={() => setModal({ kind: 'delete-category', category: modal.category })}>Excluir esta categoria…</button>}
      <footer><button type="button" className="rc-secondary" onClick={() => setModal(null)}>Cancelar</button><button className="rc-primary" disabled={formBusy}>{formBusy ? 'Salvando…' : modal.kind.startsWith('delete') ? 'Excluir' : 'Continuar'}</button></footer>
    </form></Dialog>}

    {inviteLink && <Dialog title="Chama a galera" onClose={() => setInviteLink('')}><p>Quem receber este link pode entrar no servidor depois de criar uma conta. Válido por 7 dias.</p><label>Link de convite<input readOnly value={inviteLink} onFocus={e => e.target.select()} /></label><button className="rc-primary" onClick={() => safe(async () => { await navigator.clipboard.writeText(inviteLink); setNotice('Convite copiado!'); })}>Copiar convite</button></Dialog>}
    {invitation && <Dialog title="Você recebeu um convite" onClose={() => { setInvitation(null); setInviteCode(''); history.replaceState(null, '', '/'); }}><div className="rc-invitation"><Avatar avatar={avatar(invitation.icon, invitation.name)} size={64} /><p>Você foi convidado para</p><h2>{invitation.name}</h2><small>Servidor privado · ResenhaCast</small></div><button className="rc-primary" disabled={formBusy} onClick={() => safe(acceptInvite)}>Entrar no servidor</button></Dialog>}
    {resenxProfile && (
      <Dialog title="ResenX" className="rc-cinex-profile" onClose={() => setResenxProfile(false)}>
        <div className="rc-cinex-portrait">
          <img src={RESENX_AVATAR} alt="" width="96" height="96" />
          <strong>● Online · Bot Geral do ResenhaCast</strong>
        </div>
        <p>
          Digite <code>/</code> em qualquer canal ou DM para abrir os comandos rápidos do ResenX:
        </p>
        <button
          type="button"
          className="rc-secondary"
          onClick={() => {
            setResenxProfile(false);
            setMembersOpen(false);
            setDraft('/perfil ');
            requestAnimationFrame(() => composerInput.current?.focus());
          }}
        >
          <code>/perfil [usuário]</code> — Desenhar perfil do ResenhaCast no chat
        </button>
        <button
          type="button"
          className="rc-secondary"
          onClick={() => {
            setResenxProfile(false);
            setMembersOpen(false);
            setDraft('/cartinha @');
            requestAnimationFrame(() => composerInput.current?.focus());
          }}
        >
          <code>/cartinha @apelido</code> — Desenhar perfil e chaveiro do Cartinha no chat
        </button>
      </Dialog>
    )}
    {cinexProfile && detail && <Dialog title="Cinex" className="rc-cinex-profile" onClose={() => setCinexProfile(false)}>
      <div className="rc-cinex-portrait"><img src="/cinex.webp" alt="" width="96" height="96" /><strong>● Online · Bot do Cineminha</strong></div>
      <p>Eu passo o filme e mantenho a sala em sincronia. Você pode abrir o Cineminha mesmo fora da call para gerenciar filmes ou baixar torrents para o servidor.</p>
      {liveCinemas.map(ch => <button key={ch.id} className="rc-secondary" onClick={() => watchCinex(ch)}><IcFilm size={18} /> Assistir em {ch.name} <span className="rc-live">AO VIVO</span></button>)}
      {cinemaTarget && <button className="rc-primary" onClick={() => { setCinexProfile(false); setMembersOpen(false); setCinemaOpen(true); }}>Abrir Cineminha</button>}
    </Dialog>}
    {radexProfile && detail && <Dialog title="Radex" className="rc-cinex-profile" onClose={() => setRadexProfile(false)}>
      <div className="rc-cinex-portrait"><img src="/radex.webp" alt="" width="96" height="96" /><strong>● Online · Bot do Radinho</strong></div>
      <p>Eu toco estações de rádio e trilhas na call. Entre em um canal de voz e escolha quando quiser me ouvir!</p>
      {liveRadios.map(({ channel, radio }) => (
        <button key={channel.id} className="rc-secondary" onClick={() => listenRadex(channel)}>
          <IcRadio size={18} /> Ouvir {radio.stationName} em {channel.name}
          <span className="rc-radex-badge"><span className="rc-eq-mini" aria-hidden="true"><i /><i /><i /></span><span>Tocando</span></span>
        </button>
      ))}
      <button className="rc-primary" onClick={() => { setRadexProfile(false); setMembersOpen(false); setRadinhoOpen(true); }}>Abrir Radinho</button>
    </Dialog>}
    {selectedVoice && <Dialog title={selectedVoice.name} onClose={() => setVolumeUser(null)}><p>Estes volumes mudam apenas o que você ouve.</p><VolumeDuo prefs={personPrefs(selectedVoice.userId)} hasScreenAudio={!!local.getScreenAudioStream(selectedVoice.userId)} onChange={patch => setAudioPrefs(previous => ({ ...previous, [selectedVoice.userId]: { ...personPrefs(selectedVoice.userId), ...patch } }))} /></Dialog>}
    {channelContextTarget && (() => {
      const ch = channelContextTarget.channel;
      const muted = Boolean(mutedChannels[ch.id]);
      const left = Math.max(8, Math.min(channelContextTarget.x, window.innerWidth - 250));
      const top = Math.max(8, Math.min(channelContextTarget.y, window.innerHeight - 250));
      return (
        <div
          className="rc-voice-context"
          role="menu"
          aria-label={`Opções de ${ch.name}`}
          style={{ left, top }}
          onContextMenu={e => e.preventDefault()}
          onPointerDown={e => e.stopPropagation()}
        >
          {ch.type === 'text' && (
            <>
              <button type="button" role="menuitem" onClick={() => {
                markChannelRead(ch.id, timeline.get().at(-1)?.id || Date.now());
                setChannelContextTarget(null);
              }}>
                <span>Marcar como lido</span>
              </button>
              <button type="button" role="menuitem" onClick={() => {
                openTabForTarget({
                  kind: 'channel',
                  serverId: ch.server_id,
                  channelId: ch.id,
                  label: ch.name,
                  channelType: ch.type,
                  serverName: detail?.server.name || '',
                  icon: detail?.server.icon,
                });
                setChannelContextTarget(null);
              }}>
                <span>Abrir em nova aba</span>
              </button>
            </>
          )}
          <button type="button" role="menuitem" onClick={() => {
            toggleMuteChannel(ch.id);
            setNotice(muted ? `Notificações de #${ch.name} reativadas.` : `Canal #${ch.name} silenciado.`);
            setChannelContextTarget(null);
          }}>
            <span>{muted ? 'Reativar notificações' : 'Silenciar canal'}</span>
          </button>
          <button type="button" role="menuitem" onClick={() => {
            void navigator.clipboard?.writeText(`#${ch.name} (${detail?.server.name || 'ResenhaCast'})`).then(() => setNotice('Referência do canal copiada!')).catch(() => {});
            setChannelContextTarget(null);
          }}>
            <span>Copiar nome do canal</span>
          </button>
          {canManageChannels && (
            <>
              <div className="rc-context-separator" />
              <button type="button" role="menuitem" onClick={() => { setChannelContextTarget(null); openModal({ kind: 'rename-channel', channel: ch }); }}>
                <span>Renomear canal</span>
              </button>
              <button type="button" role="menuitem" className="danger" onClick={() => { setChannelContextTarget(null); openModal({ kind: 'delete-channel', channel: ch }); }}>
                <span>Excluir canal</span>
              </button>
            </>
          )}
        </div>
      );
    })()}

    {voiceContextTarget && (() => {
      const targetUid = voiceContextTarget.voice.userId;
      const targetMember = detail?.members.find(m => m.id === targetUid);
      const canManageRoles = Boolean(detail && !activeDmThread && hasPermMask(myPerms, PERM.MANAGE_ROLES));
      const canKick = Boolean(detail && !activeDmThread && hasPermMask(myPerms, PERM.KICK_MEMBERS));
      const canBan = Boolean(detail && !activeDmThread && hasPermMask(myPerms, PERM.BAN_MEMBERS));
      const isTargetOwner = Boolean(detail && targetUid === detail.server.owner_id);
      const streamKey = `screen:${targetUid}`;
      const watchingThisScreen = call?.channelId === voiceContextTarget.voice.channelId && watchedStreams.includes(streamKey);
      return (
        <VoiceContextMenu
          target={voiceContextTarget}
          isSelf={targetUid === user.id}
          prefs={personPrefs(targetUid)}
          hasScreenAudio={!!local.getScreenAudioStream(targetUid)}
          watchingScreen={watchingThisScreen}
          friendStatus={friendStatusOf(targetUid)}
          inviteServers={inviteServers}
          roles={detail?.roles}
          memberRoleIds={targetMember?.role_ids}
          canManageRoles={canManageRoles}
          canKick={canKick}
          canBan={canBan}
          isTargetOwner={isTargetOwner}
          onChangeAudio={patch => setAudioPrefs(previous => ({ ...previous, [targetUid]: { ...personPrefs(targetUid), ...patch } }))}
          onProfile={() => {
            if (targetUid === user.id) { setSettingsTab('profile'); setSettings(true); return; }
            openInspect(targetUid, { x: voiceContextTarget.x, y: voiceContextTarget.y });
          }}
          onMention={() => {
            const handle = targetMember?.username || voiceContextTarget.voice.name;
            setCallChatOpen(true);
            setDraft(previous => `${previous}${previous && !/\s$/.test(previous) ? ' ' : ''}@${handle} `);
            requestAnimationFrame(() => composerInput.current?.focus());
          }}
          onMessage={() => safe(() => openDmWithUser(targetUid))}
          onNote={() => {
            const uid = targetUid;
            const uname = voiceContextTarget.voice.name;
            setNoteModal({ userId: uid, name: uname, text: '', busy: true });
            void api<{ note?: string }>(`/users/${uid}/profile`).then(res => {
              setNoteModal(cur => cur && cur.userId === uid ? { ...cur, text: res.note || '', busy: false } : cur);
            }).catch(() => {
              setNoteModal(cur => cur && cur.userId === uid ? { ...cur, busy: false } : cur);
            });
          }}
          onWatch={() => { const channel = detail?.channels.find(item => item.id === voiceContextTarget.voice.channelId); if (channel) safe(() => joinVoice(channel, streamKey)); }}
          onStopWatch={() => unwatchStream(streamKey)}
          onInviteToServer={(srv) => safe(async () => {
            const res = await api<{ code: string }>(`/servers/${srv.id}/invites`, 'POST', {});
            const url = `${location.origin}/invite/${res.code}`;
            const thread = await openDmWithUser(targetUid);
            await api(`/dms/${thread.id}/messages`, 'POST', { content: `Convite para ${srv.name}: ${url}` });
            setNotice(`Convite para ${srv.name} enviado na DM de ${voiceContextTarget.voice.name}!`);
          })}
          onFriendAction={(action) => safe(() => handleFriendAction(action, targetUid))}
          onBlockToggle={(blockedNow) => safe(() => handleBlockToggle(targetUid, blockedNow))}
          onToggleRole={(roleId) => {
            if (!detail || !targetMember) return;
            const currentIds = targetMember.role_ids || [];
            const nextIds = currentIds.includes(roleId)
              ? currentIds.filter(id => id !== roleId)
              : [...currentIds, roleId];
            safe(async () => {
              await api(`/servers/${detail.server.id}/members/${targetUid}/roles`, 'PUT', { roleIds: nextIds });
              await loadDetail(detail.server.id);
            });
          }}
          onKickMember={detail ? () => safe(async () => {
            await api(`/servers/${detail.server.id}/members/${targetUid}`, 'DELETE');
            setNotice(`${voiceContextTarget.voice.name} expulso do servidor.`);
            await loadDetail(detail.server.id);
          }) : undefined}
          onBanMember={detail ? () => safe(async () => {
            await api(`/servers/${detail.server.id}/bans`, 'POST', { userId: targetUid });
            setNotice(`${voiceContextTarget.voice.name} banido do servidor.`);
            await loadDetail(detail.server.id);
          }) : undefined}
          onToggleMic={() => safe(toggleMicWithSound)}
          onToggleDeafen={() => safe(toggleDeafen)}
          onDisconnect={disconnect}
          onClose={() => setVoiceContextTarget(null)}
        />
      );
    })()}

    {noteModal && (
      <Dialog title={`Nota sobre ${noteModal.name}`} onClose={() => { if (!noteModal.busy) setNoteModal(null); }}>
        <form onSubmit={e => {
          e.preventDefault();
          const currentNote = noteModal;
          setNoteModal(cur => cur ? { ...cur, busy: true } : null);
          safe(async () => {
            await api(`/users/${currentNote.userId}/note`, 'PUT', { note: currentNote.text.trim() });
            setNotice('Nota salva (visível apenas para você).');
            setNoteModal(null);
          });
        }}>
          <label>
            Visível apenas para você
            <textarea
              rows={3}
              maxLength={250}
              disabled={noteModal.busy}
              value={noteModal.text}
              onChange={e => setNoteModal(cur => cur ? { ...cur, text: e.target.value } : null)}
              placeholder="Escreva uma nota privada sobre essa pessoa…"
            />
          </label>
          <footer>
            <button type="button" className="rc-secondary" disabled={noteModal.busy} onClick={() => setNoteModal(null)}>Cancelar</button>
            <button type="submit" className="rc-primary" disabled={noteModal.busy}>{noteModal.busy ? 'Salvando…' : 'Salvar nota'}</button>
          </footer>
        </form>
      </Dialog>
    )}

    {serverSettingsTab && detail && (
      <Suspense fallback={null}>
        <ServerSettingsModal
          detail={detail}
          meId={user.id}
          initialTab={serverSettingsTab}
          expressions={expressions}
          avatarOf={avatar}
          initials={initials}
          onRefreshServer={async () => {
            await Promise.all([loadServers(), loadDetail(detail.server.id)]);
          }}
          onRefreshExpressions={loadExpressions}
          onNotice={setNotice}
          onError={notifyError}
          onClose={() => setServerSettingsTab(null)}
        />
      </Suspense>
    )}

    {settings && (
      <Suspense fallback={null}>
        <SettingsModal
          user={user}
          avatarOf={avatar}
          initialTab={settingsTab}
          cosmeticsFocusRequest={cosmeticsFocus}
          appearanceFocusRequest={appearanceFocus}
          versionLabel={desktopUpdater.version || APP_DISPLAY_VERSION}
          onOpenWhatsNew={() => { setSettings(false); setWhatsNewOpen(true); }}
          theme={theme}
          onChangeTheme={setTheme}
          appearance={appearance}
          onChangeAppearance={patch => setAppearance(prev => ({ ...prev, ...patch }))}
          onResetAppearance={() => {
            setTheme('dark');
            setAppearance(DEFAULT_APPEARANCE);
            setNotice('Aparência restaurada para o padrão.');
          }}
          performancePrefs={performancePrefs}
          onChangePerformance={setPerformancePrefs}
          onClearMemoryCache={clearMemoryCache}
          activeMessageCount={timeline.get().length}
          cachedServersCount={Object.keys(serverDetails).length}
          prefs={prefs}
          onChangePrefs={changePrefs}
          onResetVoicePrefs={resetVoicePrefs}
          devices={devices}
          local={local}
          screenAudioDesired={screenAudioDesired}
          onChangeScreenAudio={(on) => {
            setScreenAudioDesired(on);
            if (local.screenOn) {
              local.setScreenAudio(on);
              renderMedia(n => n + 1);
            }
          }}
          micTestActive={testingMic}
          micLevel={micLevel}
          micDb={micDb}
          micMonitor={micMonitor}
          micTestRnnoise={micTestRnnoise}
          onToggleMicTest={() => safe(() => startMicTest())}
          onToggleMicMonitor={toggleMicMonitor}
          onStopMicTest={stopMicTest}
          onSaveProfile={async patch => {
            const result = await api<{ user: User }>('/auth/me', 'PATCH', patch);
            setUser(result.user);
            setDetail(prev => prev ? { ...prev, members: prev.members.map(m => m.id === result.user.id ? { ...m, ...result.user } : m) } : prev);
            setNotice('Perfil atualizado.');
          }}
          onServerTagChange={setUser}
          onLogout={logout}
          onNotice={setNotice}
          onError={notifyError}
          onClose={() => setSettings(false)}
        />
      </Suspense>
    )}

    {whatsNewOpen && (
      <Suspense fallback={null}>
        <WhatsNewModal
          user={user}
          avatarOf={avatar}
          versionLabel={desktopUpdater.version || APP_DISPLAY_VERSION}
          isDesktopApp={isDesktopApp}
          desktopUpdater={desktopUpdater}
          onCheckDesktopUpdates={() => void window.resenhaDesktop?.updater.checkNow()}
          onInstallDesktopUpdate={() => window.resenhaDesktop?.updater.installNow()}
          onNavigateFeature={handleWhatsNewNavigate}
          onClose={closeWhatsNew}
        />
      </Suspense>
    )}
  </div></LiveGames.Provider></LiveMusic.Provider>;
}
