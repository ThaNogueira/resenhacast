import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Avatar, MediaVideo, RemoteAudio, ThemeSelector, THEME_OPTIONS, VolumeDuo, DEFAULT_PREFS, loadTheme, applyTheme, type PeerAudioPrefs, type Theme } from './components';
import {
  IcAlienCore, IcCam, IcChat, IcChevronDown, IcClose, IcExpand, IcFoco, IcGrid,
  IcLeave, IcLink, IcMic, IcMicOff, IcMore, IcRadio, IcReaction, IcScreen,
  IcSearch, IcSend, IcSettings, IcSparkles, IcStop, IcUsers, IcVolume, IcVolumeOff,
} from './icons';
import { MediaRoom, QUALITIES, type AudioPreferences, type Quality, type ScreenFocus } from './livekit';
import { avatarFromFile } from './profile';
import { Signaling } from './signaling';
import { api, ApiError, type User, type Community, type Detail, type Channel, type Voice, type Message, type Event, type RadioState } from './community';
import './workspace.css';
import { Attachment, EmojiPicker, FilePreview } from './ChatExtras';
import { CyberLounge } from './CyberLounge';
import { TransmitMenu } from './TransmitMenu';
import { RadinhoModal } from './RadinhoModal';
import { playSound, setSoundPreferences } from './sounds';

type Call = { channelId: string; serverId: string; name: string; startedAt: number };
type CallLayout = 'cameras' | 'screens' | 'mixed' | 'focus-screen' | 'focus-camera' | 'participants';
type CallTile = { kind: 'camera' | 'screen'; voice: Voice };
type Modal = { kind: 'server' | 'category' | 'channel' | 'rename-server' | 'rename-channel' | 'delete-channel' | 'delete-message' | 'join'; channel?: Channel; message?: Message } | null;
type Preferences = AudioPreferences & { outputVolume: number; outputDevice: string; micDevice: string; camDevice: string; soundsEnabled: boolean; soundVolume: number };
const defaults: Preferences = { noiseSuppression: true, echoCancellation: true, autoGainControl: true, inputVolume: 100, outputVolume: 100, outputDevice: '', micDevice: '', camDevice: '', soundsEnabled: true, soundVolume: 65 };
function storedPrefs(): Preferences { try { return { ...defaults, ...JSON.parse(localStorage.getItem('resenhacast:voice-prefs') || '{}') }; } catch { return defaults; } }
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase();
const time = (ts: number) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const avatar = (value: string, name: string) => value || initials(name);
const formatDuration = (ms: number) => {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

function IconButton({ title, children, onClick, active = false, disabled = false, danger = false, className = '' }: {
  title: string; children: ReactNode; onClick: () => void; active?: boolean; disabled?: boolean; danger?: boolean; className?: string;
}) {
  return <button type="button" title={title} aria-label={title} aria-pressed={active} disabled={disabled}
    className={`rc-icon ${active ? 'active' : ''} ${danger ? 'danger' : ''} ${className}`} onClick={onClick}>{children}</button>;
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
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    try {
      const result = await api<{ user: User }>(register ? '/auth/register' : '/auth/login', 'POST', Object.fromEntries(form));
      onLogin(result.user);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="rc-auth">
    <div className="rc-auth-grid" aria-hidden="true" />
    <div className="rc-auth-brand"><span className="rc-mark"><IcAlienCore size={22} /></span> ResenhaCast</div>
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
      <p className="rc-auth-switch">{register ? 'Já tem uma conta?' : 'Chegando agora?'} <button type="button" onClick={() => { setRegister(!register); setError(''); }}>{register ? 'Entrar' : 'Criar conta'}</button></p>
      <small>Servidores privados. Você escolhe quem participa.</small>
    </form></div>;
}

export default function Workspace() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [servers, setServers] = useState<Community[]>([]);
  const [serverDetails, setServerDetails] = useState<Record<string, Detail>>({});
  const [serverId, setServerId] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [selected, setSelected] = useState<Channel | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const selection = useRef({ start: 0, end: 0 });
  const [sending, setSending] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [chatSearch, setChatSearch] = useState('');
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [call, setCall] = useState<Call | null>(null);
  const [callElapsed, setCallElapsed] = useState('0:00');
  const [voices, setVoices] = useState<Voice[]>([]);
  const [callView, setCallView] = useState(false);
  const [callChatOpen, setCallChatOpen] = useState(false);
  const [watching, setWatching] = useState<string | null>(null);
  const [callLayout, setCallLayout] = useState<CallLayout>('mixed');
  const [focusedCamera, setFocusedCamera] = useState<string | null>(null);
  const [stripCollapsed, setStripCollapsed] = useState(false);
  const [showSelfScreenPreview, setShowSelfScreenPreview] = useState(false);
  const [mirrorHintDismissed, setMirrorHintDismissed] = useState(false);
  const [callControlsHidden, setCallControlsHidden] = useState(false);
  const [callMenuOpen, setCallMenuOpen] = useState(false);
  const [transmitOpen, setTransmitOpen] = useState(false);
  const [screenAudioDesired, setScreenAudioDesired] = useState(true);
  const [dockReactionsOpen, setDockReactionsOpen] = useState(false);
  const [radinhoOpen, setRadinhoOpen] = useState(false);
  const [roomRadio, setRoomRadio] = useState<RadioState | null>(null);
  const [localRadio, setLocalRadio] = useState<{ name: string; url: string } | null>(null);
  const [radioVolume, setRadioVolume] = useState(35);
  const radioAudioRef = useRef<HTMLAudioElement>(null);
  const [connection, setConnection] = useState('disconnected');
  const [realtime, setRealtime] = useState(false);
  const [joining, setJoining] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [membersOpen, setMembersOpen] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState('profile');
  const [theme, setTheme] = useState(loadTheme);
  const [skinMenuOpen, setSkinMenuOpen] = useState(false);
  const [prefs, setPrefs] = useState(storedPrefs);
  const [audioPrefs, setAudioPrefs] = useState<Record<string, PeerAudioPrefs>>({});
  const [volumeUser, setVolumeUser] = useState<string | null>(null);
  const [devices, setDevices] = useState<{ mics: MediaDeviceInfo[]; cams: MediaDeviceInfo[]; outputs: MediaDeviceInfo[] }>({ mics: [], cams: [], outputs: [] });
  const [displayName, setDisplayName] = useState('');
  const [profileAvatar, setProfileAvatar] = useState('');
  const [modal, setModal] = useState<Modal>(null);
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<'text' | 'voice'>('text');
  const [formCategory, setFormCategory] = useState('');
  const [formIcon, setFormIcon] = useState('');
  const [formBusy, setFormBusy] = useState(false);
  const [inviteLink, setInviteLink] = useState('');
  const [inviteCode, setInviteCode] = useState(() => location.pathname.match(/^\/invite\/([A-Za-z0-9_-]+)$/)?.[1] || '');
  const [invitation, setInvitation] = useState<{ name: string; icon: string } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [reaction, setReaction] = useState('');
  const [testingMic, setTestingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [, renderMedia] = useState(0);
  const media = useRef<MediaRoom>();
  if (!media.current) media.current = new MediaRoom();
  const local = media.current;
  const socket = useRef<Signaling<Event> | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const current = useRef({ user, serverId, selected, call, callView, prefs, deafened });
  current.current = { user, serverId, selected, call, callView, prefs, deafened };
  const eventHandler = useRef<(event: Event) => void>(() => {});
  const refreshTimer = useRef<number>();
  const speakingSent = useRef(false);
  const micTest = useRef<{ stream: MediaStream; context: AudioContext; frame: number }>();
  const micTestGeneration = useRef(0);
  const deafenRestore = useRef(false);
  const callGeneration = useRef(0);
  const notifyError = useCallback((e: unknown) => { setError(e instanceof Error ? e.message : String(e)); }, []);
  const blocked = useCallback(() => setAudioBlocked(true), []);
  const safe = (fn: () => Promise<unknown>) => { void fn().catch(notifyError); };

  const loadServers = useCallback(async () => {
    const result = await api<{ servers: Community[] }>('/servers');
    setServers(result.servers);
    return result.servers;
  }, []);

  const loadDetail = useCallback(async (target: string) => {
    if (!target) return;
    const result = await api<Detail>(`/servers/${target}`);
    setServerDetails(prev => ({ ...prev, [target]: result }));
    setVoices(previous => [...previous.filter(v => v.serverId !== target), ...result.voices]);
    if (current.current.serverId !== target) return;
    setDetail(result);
    setSelected(previous => previous?.server_id === target
      ? result.channels.find(c => c.id === previous.id) || result.channels.find(c => c.type === 'text') || null
      : result.channels.find(c => c.type === 'text') || null);
  }, []);

  function scheduleRefresh(target: string) {
    window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(() => {
      safe(loadServers);
      if (target && target === current.current.serverId) safe(() => loadDetail(target));
    }, 100);
  }
  function publishState() {
    socket.current?.send({ type: 'voice:update', mic: local.micOn, cam: local.camOn, screen: local.screenOn, deafened: current.current.deafened });
    renderMedia(n => n + 1);
  }
  function endLocalCall() {
    callGeneration.current++; current.current.call = null; local.stopAll();
    setCall(null); setCallView(false); setWatching(null); setFocusedCamera(null);
    setCallControlsHidden(false); setCallMenuOpen(false); setTransmitOpen(false);
    setDockReactionsOpen(false); setJoining(false); setConnection('disconnected');
    setDeafened(false); setRoomRadio(null); setShowSelfScreenPreview(false);
  }
  function disconnect() { if (current.current.call) playSound('leave'); socket.current?.send({ type: 'voice:leave' }); endLocalCall(); }
  async function toggleMicWithSound() { await local.toggleMic(); playSound(local.micOn ? 'unmute' : 'mute'); publishState(); }
  async function toggleCamWithSound() { await local.toggleCam(); playSound(local.camOn ? 'camOn' : 'camOff'); publishState(); }
  function selectServer(target: string) {
    setServerId(target); setDetail(target ? serverDetails[target] || null : null);
    setSelected(null); setMessages([]); setCallView(false); setSidebarOpen(false);
    setChatSearch(''); setChatSearchOpen(false);
    current.current.serverId = target;
    localStorage.setItem('resenhacast:selected-server', target);
    if (!target) {
      servers.slice(0, 8).forEach(s => {
        api<Detail>(`/servers/${s.id}`).then(res => {
          setServerDetails(prev => ({ ...prev, [s.id]: res }));
          setVoices(previous => [...previous.filter(v => v.serverId !== s.id), ...res.voices]);
        }).catch(() => {});
      });
    }
  }
  function openModal(value: NonNullable<Modal>) {
    setFormName(value.kind === 'rename-server' ? detail?.server.name || '' : value.channel?.name || '');
    setFormIcon(detail?.server.icon || ''); setFormType('text'); setFormCategory(''); setError(''); setModal(value);
  }
  async function joinVoice(channel: Channel, watch?: string) {
    if (!socket.current?.open) { setError('A conexão está sendo restabelecida. Tente novamente.'); return; }
    if (current.current.call?.channelId === channel.id) {
      setCallView(true); setWatching(watch || null);
      if (watch) { setCallLayout('focus-screen'); setStripCollapsed(false); }
      return;
    }
    if (joining) return;
    current.current.call = null; local.stopAll(); callGeneration.current++;
    setCall(null); setJoining(true); setConnection('connecting'); setCallView(true);
    setWatching(watch || null); setFocusedCamera(null); setCallControlsHidden(false);
    setCallMenuOpen(false); setTransmitOpen(false); setShowSelfScreenPreview(false);
    if (watch) setCallLayout('focus-screen');
    setDeafened(false); deafenRestore.current = false;
    socket.current.send({ type: 'voice:join', channelId: channel.id });
  }

  async function startScreenShare(opts?: { withAudio?: boolean; audioOnly?: boolean }) {
    if (local.screenOn && !opts) {
      local.stopScreen();
      setShowSelfScreenPreview(false);
      playSound('screenStop');
      publishState();
      return;
    }
    if (local.screenOn && opts) local.stopScreen();
    const surface = await local.startScreen(opts);
    setShowSelfScreenPreview(false);
    setMirrorHintDismissed(false);
    playSound('screenStart');
    if (opts?.withAudio !== false) {
      if (surface !== 'browser' && surface !== 'window') {
        setNotice('Tela inteira é transmitida sem áudio. Para compartilhar som, escolha uma aba ou janela e habilite seu áudio.');
      } else if (!local.screenHasAudio) {
        setNotice('O navegador não disponibilizou áudio para essa fonte. Verifique a opção de compartilhar áudio da aba ou janela.');
      }
    }
    publishState();
  }

  eventHandler.current = event => {
    if (event.type === 'ready') { setRealtime(true); scheduleRefresh(current.current.serverId); }
    else if (event.type === 'message:new' || event.type === 'message:update') {
      const message = event.message as Message;
      if (event.type === 'message:new' && message.user_id !== current.current.user?.id && !current.current.deafened) {
        playSound('message');
      }
      if (message.channel_id === current.current.selected?.id) {
        const nearBottom = !scroll.current || scroll.current.scrollHeight - scroll.current.scrollTop - scroll.current.clientHeight < 100;
        setMessages(previous => [...previous.filter(m => m.id !== message.id), message].sort((a, b) => a.id - b.id));
        if (nearBottom) requestAnimationFrame(() => scroll.current?.scrollTo({ top: scroll.current.scrollHeight }));
      }
    } else if (event.type === 'message:delete') setMessages(previous => previous.filter(m => m.id !== event.id));
    else if (event.type === 'presence:update') {
      setDetail(previous => previous && previous.server.id === event.serverId ? { ...previous, members: previous.members.map(m => m.id === event.userId ? { ...m, online: event.online } : m) } : previous);
      setServerDetails(prev => {
        const existing = prev[event.serverId];
        if (!existing) return prev;
        return { ...prev, [event.serverId]: { ...existing, members: existing.members.map(m => m.id === event.userId ? { ...m, online: event.online } : m) } };
      });
    }
    else if (['server:update', 'member:join', 'member:update', 'channel:create', 'channel:update', 'channel:delete'].includes(event.type)) scheduleRefresh(event.serverId);
    else if (event.type === 'voice:join' || event.type === 'voice:update') {
      if (event.type === 'voice:join' && event.voice.channelId === current.current.call?.channelId && event.voice.userId !== current.current.user?.id && !current.current.deafened) {
        playSound('peerJoin');
      }
      setVoices(previous => [...previous.filter(v => v.userId !== event.voice.userId), event.voice]);
    }
    else if (event.type === 'voice:leave') {
      if (event.channelId === current.current.call?.channelId && event.userId !== current.current.user?.id && !current.current.deafened) {
        playSound('peerLeave');
      }
      setVoices(previous => previous.filter(v => !(v.userId === event.userId && v.channelId === event.channelId)));
    }
    else if (event.type === 'voice:snapshot') setVoices(previous => [...previous.filter(v => !event.voices.some((next: Voice) => next.userId === v.userId)), ...event.voices]);
    else if (event.type === 'radio:update') {
      if (event.channelId === current.current.call?.channelId) setRoomRadio(event.radio || null);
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
        try { if (!local.micOn) await local.toggleMic(); } catch { setNotice('Você entrou com o microfone desligado. Libere a permissão para falar.'); }
        if (generation !== callGeneration.current) { local.stopAll(); return; }
        publishState(); setJoining(false);
      })().catch(e => { if (generation === callGeneration.current) { disconnect(); notifyError(e); } });
    } else if (event.type === 'voice:ended') { if (current.current.call) playSound('leave'); endLocalCall(); if (event.reason) setNotice(event.reason); }
    else if (event.type === 'error') { setJoining(false); if (!current.current.call) setCallView(false); setError(event.message); }
    else if (event.type === 'reaction' && event.channelId === current.current.call?.channelId) { if (event.userId !== current.current.user?.id && !current.current.deafened) playSound('reaction'); setReaction(event.emoji); }
  };

  useEffect(() => { applyTheme(theme); }, [theme]);
  useEffect(() => { setSoundPreferences(prefs.soundsEnabled, prefs.soundVolume); }, [prefs.soundsEnabled, prefs.soundVolume]);
  useEffect(() => {
    if (!call) { setCallElapsed('0:00'); return; }
    const tick = () => setCallElapsed(formatDuration(Date.now() - call.startedAt));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [call?.channelId, call?.startedAt]);

  const activeRadioUrl = localRadio?.url || roomRadio?.streamUrl || '';
  useEffect(() => {
    const el = radioAudioRef.current;
    if (!el) return;
    el.volume = Math.max(0, Math.min(1, radioVolume / 100));
    el.muted = deafened;
    if (!activeRadioUrl) {
      el.pause();
      el.removeAttribute('src');
      el.load();
      return;
    }
    if (el.src !== activeRadioUrl) {
      el.src = activeRadioUrl;
      void el.play().catch(() => setAudioBlocked(true));
    }
  }, [activeRadioUrl, radioVolume, deafened]);

  useEffect(() => {
    let cancelled = false;
    api<{ user: User }>('/auth/me').then(result => { if (!cancelled) setUser(result.user); }).catch(e => { if (!cancelled && !(e instanceof ApiError && e.status === 401)) notifyError(e); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [notifyError]);
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void loadServers().then(list => {
      if (cancelled) return;
      const stored = localStorage.getItem('resenhacast:selected-server');
      selectServer(list.find(s => s.id === stored)?.id || list[0]?.id || '');
    }).catch(notifyError);
    return () => { cancelled = true; };
  }, [user?.id, loadServers, notifyError]);
  useEffect(() => { if (user && serverId) safe(() => loadDetail(serverId)); }, [serverId, user?.id]);
  useEffect(() => {
    if (!user) return;
    let closed = false, retry: number | undefined;
    const connect = () => {
      if (closed) return;
      const sig = new Signaling<Event>(); socket.current = sig;
      sig.onmessage = event => { if (!closed) eventHandler.current(event); };
      const reconnect = () => {
        if (closed) return;
        setRealtime(false); endLocalCall();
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
    local.onconnection = state => { setConnection(state); if (state === 'disconnected' && current.current.call) { socket.current?.send({ type: 'voice:leave' }); endLocalCall(); } };
    local.onScreenEnded = () => { playSound('screenStop'); publishState(); };
    local.onspeakers = ids => {
      const me = current.current.user?.id;
      setVoices(previous => previous.map(v => v.channelId === current.current.call?.channelId ? { ...v, speaking: ids.has(v.userId) } : v));
      if (me && speakingSent.current !== ids.has(me)) { speakingSent.current = ids.has(me); socket.current?.send({ type: 'voice:update', speaking: ids.has(me) }); }
    };
    return () => { local.onchange = () => {}; local.onconnection = () => {}; local.onspeakers = () => {}; local.stopAll(); };
  }, []);
  useEffect(() => {
    if (!selected || selected.type !== 'text') return;
    let cancelled = false;
    setMessages([]); setHasMore(false); setHistoryBusy(true); setDraft(''); setAttachment(null); setEmojiOpen(false); setEditing(null);
    api<{ messages: Message[]; hasMore: boolean }>(`/channels/${selected.id}/messages`).then(result => {
      if (cancelled) return;
      setMessages(previous => [...new Map([...result.messages, ...previous.filter(m => m.channel_id === selected.id)].map(m => [m.id, m])).values()].sort((a, b) => a.id - b.id));
      setHasMore(result.hasMore); requestAnimationFrame(() => scroll.current?.scrollTo({ top: scroll.current.scrollHeight }));
    }).catch(e => { if (!cancelled) notifyError(e); }).finally(() => { if (!cancelled) setHistoryBusy(false); });
    return () => { cancelled = true; };
  }, [selected?.id]);
  useEffect(() => {
    if (!user || !inviteCode) return;
    let cancelled = false;
    api<{ invite: { name: string; icon: string } }>(`/invites/${encodeURIComponent(inviteCode)}`).then(result => { if (!cancelled) setInvitation(result.invite); }).catch(e => { if (!cancelled) { notifyError(e); setInviteCode(''); } });
    return () => { cancelled = true; };
  }, [user?.id, inviteCode]);
  useEffect(() => { if (reaction) { const timer = setTimeout(() => setReaction(''), 1800); return () => clearTimeout(timer); } }, [reaction]);
  useEffect(() => { if (notice) { const timer = setTimeout(() => setNotice(''), 6000); return () => clearTimeout(timer); } }, [notice]);
  useEffect(() => {
    if (!settings) return;
    setDisplayName(user?.display_name || ''); setProfileAvatar(user?.avatar || '');
    const enumerate = () => navigator.mediaDevices?.enumerateDevices().then(list => setDevices({ mics: list.filter(d => d.kind === 'audioinput'), cams: list.filter(d => d.kind === 'videoinput'), outputs: list.filter(d => d.kind === 'audiooutput') })).catch(notifyError);
    enumerate(); navigator.mediaDevices?.addEventListener('devicechange', enumerate);
    return () => { navigator.mediaDevices?.removeEventListener('devicechange', enumerate); stopMicTest(); };
  }, [settings]);
  useEffect(() => () => { window.clearTimeout(refreshTimer.current); stopMicTest(); }, []);

  async function older() {
    if (!hasMore || historyBusy || !selected || !messages.length) return;
    const target = selected.id, beforeHeight = scroll.current?.scrollHeight || 0;
    setHistoryBusy(true);
    try {
      const result = await api<{ messages: Message[]; hasMore: boolean }>(`/channels/${target}/messages?before=${messages[0].id}`);
      if (current.current.selected?.id !== target) return;
      setMessages(previous => [...new Map([...result.messages, ...previous].map(m => [m.id, m])).values()].sort((a, b) => a.id - b.id)); setHasMore(result.hasMore);
      requestAnimationFrame(() => { if (scroll.current) scroll.current.scrollTop += scroll.current.scrollHeight - beforeHeight; });
    } finally { if (current.current.selected?.id === target) setHistoryBusy(false); }
  }
  function chooseFile(files: FileList | null) {
    if (sending || !files?.length) return;
    if (files.length > 1) { notifyError(new Error('Envie um arquivo por mensagem.')); return; }
    const file = files[0];
    if (!file.size || file.size > 25 * 1024 * 1024) { notifyError(new Error('Escolha um arquivo de até 25 MB.')); return; }
    setAttachment(file);
  }
  async function sendMessage(event: FormEvent) {
    event.preventDefault(); if ((!draft.trim() && !attachment) || !selected || sending) return;
    setSending(true); const target = selected.id, content = draft;
    try {
      let result: { message: Message };
      if (attachment) {
        const query = new URLSearchParams({ name: attachment.name, caption: content });
        const response = await fetch(`/api/channels/${target}/attachments?${query}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream', 'X-ResenhaCast': '1' }, body: attachment });
        const value = await response.json();
        if (!response.ok) throw new ApiError(value.error || 'Falha ao enviar arquivo.', response.status);
        result = value;
      } else result = await api<{ message: Message }>(`/channels/${target}/messages`, 'POST', { content });
      if (current.current.selected?.id === target) setAttachment(null);
      if (current.current.selected?.id === target) { setDraft(''); setMessages(previous => [...previous.filter(m => m.id !== result.message.id), result.message].sort((a, b) => a.id - b.id)); requestAnimationFrame(() => scroll.current?.scrollTo({ top: scroll.current.scrollHeight })); }
    } catch (e) { notifyError(e); } finally { setSending(false); }
  }
  async function submitModal(event: FormEvent) {
    event.preventDefault(); if (!modal) return;
    setFormBusy(true);
    try {
      if (modal.kind === 'server') {
        const result = await api<{ server: Community }>('/servers', 'POST', { name: formName, icon: formIcon }); await loadServers(); selectServer(result.server.id);
      } else if (modal.kind === 'category') await api(`/servers/${serverId}/categories`, 'POST', { name: formName });
      else if (modal.kind === 'channel') await api(`/servers/${serverId}/channels`, 'POST', { name: formName, type: formType, category_id: formCategory || null });
      else if (modal.kind === 'rename-server') await api(`/servers/${serverId}`, 'PATCH', { name: formName, icon: formIcon });
      else if (modal.kind === 'rename-channel') await api(`/channels/${modal.channel!.id}`, 'PATCH', { name: formName });
      else if (modal.kind === 'delete-channel') await api(`/channels/${modal.channel!.id}`, 'DELETE');
      else if (modal.kind === 'delete-message') { await api(`/messages/${modal.message!.id}`, 'DELETE'); setMessages(previous => previous.filter(m => m.id !== modal.message!.id)); }
      else if (modal.kind === 'join') { const code = formName.trim().split('/').filter(Boolean).at(-1) || ''; setInviteCode(code); }
      if (serverId) scheduleRefresh(serverId); setModal(null);
    } catch (e) { notifyError(e); } finally { setFormBusy(false); }
  }
  async function acceptInvite() {
    setFormBusy(true);
    try { const result = await api<{ serverId: string }>(`/invites/${inviteCode}/accept`, 'POST', {}); await loadServers(); selectServer(result.serverId); setInvitation(null); setInviteCode(''); history.replaceState(null, '', '/'); }
    finally { setFormBusy(false); }
  }
  async function changePrefs(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch }; setPrefs(next); localStorage.setItem('resenhacast:voice-prefs', JSON.stringify(next));
    await local.setAudioPreferences(next);
    if (patch.micDevice !== undefined) await local.setMicDevice(patch.micDevice);
    if (patch.camDevice !== undefined) await local.setCamDevice(patch.camDevice);
  }
  async function toggleDeafen() {
    const next = !deafened;
    if (next) { deafenRestore.current = local.micOn; if (local.micOn) await local.toggleMic(); }
    else if (deafenRestore.current && !local.micOn) await local.toggleMic();
    setDeafened(next); current.current.deafened = next; playSound(next ? 'deafen' : 'undeafen'); publishState();
  }
  function stopMicTest() {
    micTestGeneration.current++;
    const test = micTest.current;
    if (test) { cancelAnimationFrame(test.frame); test.stream.getTracks().forEach(t => t.stop()); void test.context.close(); micTest.current = undefined; }
    setTestingMic(false); setMicLevel(0);
  }
  async function startMicTest() {
    if (testingMic) { stopMicTest(); return; }
    const generation = ++micTestGeneration.current;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: prefs.micDevice ? { exact: prefs.micDevice } : undefined, noiseSuppression: prefs.noiseSuppression, echoCancellation: prefs.echoCancellation, autoGainControl: prefs.autoGainControl } });
    if (generation !== micTestGeneration.current) { stream.getTracks().forEach(track => track.stop()); return; }
    const context = new AudioContext(); const source = context.createMediaStreamSource(stream); const analyser = context.createAnalyser(); analyser.fftSize = 256; source.connect(analyser);
    const samples = new Uint8Array(analyser.frequencyBinCount); const test = { stream, context, frame: 0 }; micTest.current = test; setTestingMic(true);
    function frame() { analyser.getByteTimeDomainData(samples); let sum = 0; for (const value of samples) sum += ((value - 128) / 128) ** 2; setMicLevel(Math.min(100, Math.sqrt(sum / samples.length) * 400 * prefs.inputVolume / 100)); test.frame = requestAnimationFrame(frame); } frame();
  }
  async function logout() { await api('/auth/logout', 'POST', {}); endLocalCall(); socket.current?.close(); setUser(null); setServers([]); setDetail(null); setSettings(false); setVoices([]); }

  if (loading) return <div className="rc-loading"><span className="rc-mark"><IcAlienCore size={26} /></span><p>Abrindo sua resenha…</p></div>;
  if (!user) return <Auth onLogin={setUser} />;

  const owner = detail?.server.owner_id === user.id;
  const callPeers = voices.filter(v => v.channelId === call?.channelId).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }) || a.userId.localeCompare(b.userId));
  const screens = callPeers.filter(v => v.screen);
  const cameras = callPeers.filter(v => v.cam);
  const anyVisualMedia = screens.length > 0 || cameras.length > 0;
  const focusScreen = screens.find(v => v.userId === watching) || screens[0] || null;
  const focusCamera = cameras.find(v => v.userId === focusedCamera) || cameras[0] || null;
  const layoutTiles: CallTile[] = callLayout === 'screens' ? screens.map(voice => ({ kind: 'screen', voice }))
    : callLayout === 'mixed' ? [...screens.map(voice => ({ kind: 'screen' as const, voice })), ...callPeers.filter(v => !v.screen).map(voice => ({ kind: 'camera' as const, voice }))]
      : callLayout === 'focus-screen' ? [...screens.filter(v => v.userId !== focusScreen?.userId).map(voice => ({ kind: 'screen' as const, voice })), ...callPeers.map(voice => ({ kind: 'camera' as const, voice }))]
        : callLayout === 'focus-camera' ? [...screens.map(voice => ({ kind: 'screen' as const, voice })), ...callPeers.filter(v => v.userId !== focusCamera?.userId).map(voice => ({ kind: 'camera' as const, voice }))]
          : callPeers.map(voice => ({ kind: 'camera', voice }));
  const personPrefs = (id: string) => audioPrefs[id] || DEFAULT_PREFS;
  const showCall = callView && !!call;
  const selectedVoice = volumeUser ? callPeers.find(v => v.userId === volumeUser) : undefined;
  const modalTitle = modal ? { server: 'Criar servidor', category: 'Criar categoria', channel: 'Criar canal', 'rename-server': 'Editar servidor', 'rename-channel': 'Renomear canal', 'delete-channel': 'Excluir canal', 'delete-message': 'Apagar mensagem', join: 'Entrar com convite' }[modal.kind] : '';
  const radioPlaying = !!(localRadio || roomRadio);
  const callServerName = servers.find(s => s.id === call?.serverId)?.name || detail?.server.name || '';
  const textChannels = detail?.channels.filter(c => c.type === 'text') || [];

  const onlinePeersMap = new Map<string, { id: string; display_name: string; avatar: string; username: string; serverId: string; serverName: string }>();
  Object.values(serverDetails).forEach(d => {
    d.members.forEach(m => {
      if (m.online && m.id !== user.id && !onlinePeersMap.has(m.id)) {
        onlinePeersMap.set(m.id, { id: m.id, display_name: m.display_name, avatar: m.avatar, username: m.username, serverId: d.server.id, serverName: d.server.name });
      }
    });
  });
  const onlineFriends = [...onlinePeersMap.values()];

  const visibleMessages = chatSearch.trim()
    ? messages.filter(m => m.content.toLowerCase().includes(chatSearch.trim().toLowerCase()) || m.display_name.toLowerCase().includes(chatSearch.trim().toLowerCase()))
    : messages;

  const renderChatFeed = (compact = false) => selected?.type === 'text' ? <>
    {chatSearchOpen && (
      <div className="rc-chat-search-bar">
        <IcSearch size={14} />
        <input value={chatSearch} onChange={e => setChatSearch(e.target.value)} placeholder="Buscar mensagens neste canal…" aria-label="Buscar mensagens" autoFocus />
        {chatSearch && <button type="button" onClick={() => setChatSearch('')}>×</button>}
      </div>
    )}
    <div className="rc-messages" ref={scroll} onScroll={() => { if (scroll.current && scroll.current.scrollTop < 30 && hasMore && !historyBusy) safe(older); }}>
      {hasMore ? <button className="rc-history" disabled={historyBusy} onClick={() => safe(older)}>{historyBusy ? 'Carregando…' : 'Carregar mensagens anteriores'}</button>
        : <div className={`rc-chat-start ${compact ? 'compact' : ''}`}><div>#</div><h1>Bem-vindo a #{selected.name}</h1><p>O começo de uma boa resenha. Manda a primeira mensagem.</p></div>}
      {visibleMessages.map((message, index) => {
        const previous = visibleMessages[index - 1];
        const same = previous?.user_id === message.user_id && message.created_at - previous.created_at < 300000;
        const msgDate = new Date(message.created_at).toLocaleDateString('pt-BR');
        const showDate = !previous || new Date(previous.created_at).toLocaleDateString('pt-BR') !== msgDate;
        return <div key={message.id}>{showDate && <div className="rc-date"><span>{msgDate}</span></div>}<article className={`rc-message ${same && !showDate ? 'grouped' : ''}`}>
          <div className="rc-message-avatar">{!same || showDate ? <Avatar avatar={avatar(message.avatar, message.display_name)} size={compact ? 30 : 36} /> : <time>{time(message.created_at)}</time>}</div>
          <div className="rc-message-body">{(!same || showDate) && <header><strong title={`@${message.username}`}>{message.display_name}</strong><time dateTime={new Date(message.created_at).toISOString()}>{time(message.created_at)}</time></header>}
            {editing === message.id ? <form onSubmit={e => { e.preventDefault(); safe(async () => { await api(`/messages/${message.id}`, 'PATCH', { content: editText }); setMessages(previous => previous.map(m => m.id === message.id ? { ...m, content: editText, edited_at: Date.now() } : m)); setEditing(null); }); }}><input aria-label="Editar mensagem" value={editText} maxLength={4000} onChange={e => setEditText(e.target.value)} autoFocus /><small>Enter para salvar · <button type="button" onClick={() => setEditing(null)}>Cancelar</button></small></form> : <p>{message.content}{message.edited_at && <small className="rc-edited"> (editada)</small>}</p>}
            <Attachment message={message} />
          </div>{message.user_id === user.id && <div className="rc-message-actions"><button aria-label="Editar mensagem" onClick={() => { setEditing(message.id); setEditText(message.content); }}>Editar</button><button aria-label="Apagar mensagem" onClick={() => openModal({ kind: 'delete-message', message })}>Apagar</button></div>}
        </article></div>;
      })}
      {historyBusy && !messages.length && <p className="rc-muted">Carregando conversa…</p>}
    </div>
    <form className="rc-composer" onSubmit={sendMessage} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); chooseFile(e.dataTransfer.files); }}>
      <input hidden ref={fileInput} type="file" aria-label="Arquivo para enviar" onChange={e => { chooseFile(e.target.files); e.target.value = ''; }} />
      <button type="button" aria-label="Anexar arquivo" title="Foto, GIF, vídeo ou arquivo (até 25 MB)" disabled={sending} onClick={() => fileInput.current?.click()}>＋</button>
      <textarea ref={composerInput} aria-label={`Conversar em ${selected.name}`} placeholder={`Conversar em #${selected.name}`} value={draft} disabled={sending} maxLength={4000} rows={1} onChange={e => setDraft(e.target.value)} onSelect={e => { selection.current = { start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd }; }} onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); chooseFile(e.clipboardData.files); } }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void sendMessage(e); } }} />
      <button type="button" aria-label="Escolher emoji" title="Emojis" disabled={sending} onClick={() => { const input = composerInput.current; selection.current = { start: input?.selectionStart ?? draft.length, end: input?.selectionEnd ?? draft.length }; setEmojiOpen(true); }}>☺</button>
      <button aria-label={attachment ? undefined : 'Enviar mensagem'} title="Enviar mensagem" disabled={(!draft.trim() && !attachment) || sending}>{sending ? '…' : <IcSend size={18} />}</button>
    </form>
    {!compact && <div className="rc-composer-hint">Enter envia · Arraste ou cole uma imagem/arquivo · Até 25 MB</div>}
  </> : <p className="rc-muted">Selecione um canal de texto para conversar.</p>;

  const rightOpen = (showCall && callChatOpen) || membersOpen;

  return <div className={`rc-workspace ${rightOpen ? '' : 'without-members'} ${sidebarOpen ? 'sidebar-open' : ''}`}>
    <nav className="rc-servers" aria-label="Servidores">
      <button className={`rc-server-icon rc-home ${!serverId ? 'chosen' : ''}`} title="ResenhaCast — início" aria-label="Início" data-tip="Início" onClick={() => selectServer('')}><IcAlienCore size={22} /></button>
      <div className="rc-rail-rule" />
      {servers.map(server => {
        const hasVoice = voices.some(v => v.serverId === server.id);
        return <button key={server.id} className={`rc-server-icon ${server.id === serverId ? 'chosen' : ''} ${hasVoice ? 'in-voice' : ''}`} title={server.name} aria-label={server.name} data-tip={server.name} onClick={() => selectServer(server.id)}>
          {server.icon ? <img src={server.icon} alt="" /> : initials(server.name)}
          {hasVoice && <span className="rc-rail-voice-dot" aria-hidden="true"><IcVolume size={10} /></span>}
        </button>;
      })}
      <button className="rc-server-icon rc-add" title="Criar servidor" aria-label="Criar servidor" data-tip="Criar servidor" onClick={() => { openModal({ kind: 'server' }); setFormIcon(''); }}>+</button>
      <button className="rc-server-icon rc-add-link" title="Entrar com convite" aria-label="Entrar com convite" data-tip="Entrar com convite" onClick={() => openModal({ kind: 'join' })}><IcLink size={18} /></button>
      <div className="rc-rail-spacer" />
      <button className={`rc-server-icon rc-rail-util ${radioPlaying ? 'radio-live' : ''}`} title="Radinho" aria-label="Abrir Radinho" data-tip="Radinho" onClick={() => setRadinhoOpen(true)}>
        <IcRadio size={18} />
      </button>
    </nav>

    <aside className="rc-channels" aria-label="Canais">
      <header className="rc-sidebar-header">
        <strong>{detail?.server.name || 'Início'}</strong>
        {owner && <IconButton title="Editar servidor" onClick={() => openModal({ kind: 'rename-server' })}><IcSettings size={16} /></IconButton>}
      </header>
      <div className="rc-channel-scroll">
        {detail ? <>
          <div className="rc-server-actions"><span>◈ Servidor privado</span>{owner && <button onClick={() => safe(async () => { const result = await api<{ code: string }>(`/servers/${serverId}/invites`, 'POST', {}); setInviteLink(`${location.origin}/invite/${result.code}`); })}>Convidar <IcLink size={13} /></button>}</div>
          {owner && <div className="rc-manage"><button onClick={() => openModal({ kind: 'category' })}>+ Categoria</button><button onClick={() => openModal({ kind: 'channel' })}>+ Canal</button></div>}
          {[...detail.categories, { id: '', server_id: serverId, name: 'SEM CATEGORIA' }].map(category => {
            const channels = detail.channels.filter(c => (c.category_id || '') === category.id);
            if (!channels.length && !category.id) return null;
            const collapsed = !!collapsedCategories[category.id || 'none'];
            return <section className={`rc-category ${collapsed ? 'collapsed' : ''}`} key={category.id}>
              <button type="button" className="rc-cat-toggle" onClick={() => setCollapsedCategories(p => ({ ...p, [category.id || 'none']: !collapsed }))}>
                <IcChevronDown size={11} />
                <h3>{category.name}</h3>
              </button>
              {!collapsed && channels.map(channel => {
                const channelVoices = channel.type === 'voice' ? voices.filter(v => v.channelId === channel.id) : [];
                return <div key={channel.id}>
                  <div className={`rc-channel-row ${selected?.id === channel.id && !showCall ? 'selected' : ''} ${call?.channelId === channel.id ? 'connected' : ''}`}>
                    <button className="rc-channel-link" onClick={() => { if (channel.type === 'voice') safe(() => joinVoice(channel)); else { setSelected(channel); setCallView(false); setWatching(null); setSidebarOpen(false); } }}>
                      <span className="rc-channel-symbol">{channel.type === 'text' ? '#' : <IcVolume size={17} />}</span>
                      <span>{channel.name}</span>
                      {channel.type === 'voice' && channelVoices.length > 0 && <span className="rc-voice-count">{channelVoices.length}</span>}
                      {call?.channelId === channel.id && <i className="rc-dot" />}
                    </button>
                    {owner && <button className="rc-channel-edit" title={`Editar ${channel.name}`} aria-label={`Editar ${channel.name}`} onClick={() => openModal({ kind: 'rename-channel', channel })}>···</button>}
                  </div>
                  {channel.type === 'voice' && channelVoices.map(v => <div className="rc-voice-person" key={v.userId}>
                    <button onClick={() => { if (v.userId !== user.id && call?.channelId === v.channelId) setVolumeUser(v.userId); else safe(() => joinVoice(channel)); }} title={v.name}>
                      <Avatar avatar={avatar(v.avatar, v.name)} size={24} speaking={v.speaking} />
                      <span>{v.name}{v.userId === user.id ? ' (você)' : ''}</span>
                      {v.deafened ? <IcVolumeOff size={12} /> : !v.mic ? <IcMicOff size={12} /> : null}{v.cam && <IcCam size={12} />}
                    </button>
                    {v.screen && <button className="rc-live" title={`Assistir transmissão de ${v.name}`} onClick={() => safe(() => joinVoice(channel, v.userId))}>AO VIVO</button>}
                  </div>)}
                </div>;
              })}
            </section>;
          })}
        </> : <div className="rc-side-home">
          <button type="button" className="rc-home-pill active" onClick={() => selectServer('')}>
            <IcAlienCore size={16} /> <span>Início</span>
          </button>
          <div className="rc-side-section-title">ONLINE AGORA · {onlineFriends.length}</div>
          {onlineFriends.length ? onlineFriends.map(f => (
            <button key={f.id} type="button" className="rc-home-friend" onClick={() => selectServer(f.serverId)}>
              <Avatar avatar={avatar(f.avatar, f.display_name)} size={26} />
              <span><strong>{f.display_name}</strong><small>{f.serverName}</small></span>
            </button>
          )) : <p className="rc-side-empty-note">Nenhum membro online nos servidores carregados.</p>}
          <button type="button" className="rc-side-invite-btn" onClick={() => openModal({ kind: 'join' })}>
            <IcLink size={14} /> Entrar com convite
          </button>
        </div>}
      </div>

      {/* Bottom-left Cyber Deck Dock */}
      <div className="rc-user-dock">
        {transmitOpen && call && (
          <TransmitMenu
            quality={local.quality}
            focus={local.screenFocus}
            screenOn={local.screenOn}
            screenAudio={screenAudioDesired}
            onChangeQuality={(q: Quality) => { local.setQuality(q); renderMedia(n => n + 1); }}
            onChangeFocus={(f: ScreenFocus) => { local.setScreenFocus(f); renderMedia(n => n + 1); }}
            onChangeScreenAudio={(on: boolean) => { setScreenAudioDesired(on); if (local.screenOn) { local.setScreenAudio(on); renderMedia(n => n + 1); } }}
            onStart={(opts) => safe(() => startScreenShare(opts))}
            onStop={() => { local.stopScreen(); setShowSelfScreenPreview(false); playSound('screenStop'); publishState(); }}
            onClose={() => setTransmitOpen(false)}
          />
        )}
        {dockReactionsOpen && call && (
          <div className="rc-dock-reactions" role="dialog" aria-label="Reações rápidas">
            {['👍', '😂', '🔥', '❤️', '👏', '🎉', '💀'].map(emoji => (
              <button key={emoji} type="button" onClick={() => { socket.current?.send({ type: 'reaction', emoji }); setDockReactionsOpen(false); }}>{emoji}</button>
            ))}
          </div>
        )}
        {radioPlaying && (
          <div className="rc-dock-radio-bar">
            <button type="button" className="rc-dock-radio-info" onClick={() => setRadinhoOpen(true)}>
              <span className="rc-eq-mini" aria-hidden="true"><i /><i /><i /></span>
              <span>{roomRadio?.stationName || localRadio?.name}</span>
            </button>
            <button type="button" className="rc-dock-radio-stop" title="Parar Radinho" aria-label="Parar Radinho" onClick={() => {
              setLocalRadio(null);
              if (roomRadio && call) socket.current?.send({ type: 'radio:set', streamUrl: '' });
            }}><IcStop size={12} /></button>
          </div>
        )}
        {(call || joining) && <div className="rc-call-dock">
          <div>
            <button className="rc-call-status" onClick={() => setCallView(true)}>
              {connection === 'connected' ? '● Voz conectada' : connection === 'reconnecting' ? 'Reconectando…' : 'Conectando…'}
            </button>
            <span className="rc-call-timer">{callElapsed}</span>
            <small>{call?.name || 'Canal de voz'}{callServerName ? ` · ${callServerName}` : ''} · {callPeers.length} na sala</small>
          </div>
          <IconButton title="Desconectar" onClick={disconnect} danger><IcLeave size={17} /></IconButton>
        </div>}
        {call && <div className="rc-dock-media">
          <IconButton title={local.camOn ? 'Desligar câmera' : 'Ligar câmera'} active={local.camOn} onClick={() => safe(toggleCamWithSound)}><IcCam size={17} /></IconButton>
          <IconButton title="Opções de transmissão" active={local.screenOn || transmitOpen} onClick={() => { setTransmitOpen(o => !o); setDockReactionsOpen(false); }}><IcScreen size={17} /></IconButton>
          <IconButton title="Abrir Radinho" active={radioPlaying} onClick={() => setRadinhoOpen(true)}><IcRadio size={17} /></IconButton>
          <IconButton title="Reagir na chamada" active={dockReactionsOpen} onClick={() => { setDockReactionsOpen(o => !o); setTransmitOpen(false); }}><IcReaction size={17} /></IconButton>
          <IconButton title="Abrir chamada" active={showCall} onClick={() => setCallView(true)}><IcGrid size={17} /></IconButton>
        </div>}
        <div className="rc-self">
          <button className="rc-self-profile" onClick={() => { setSettingsTab('profile'); setSettings(true); }}>
            <Avatar avatar={avatar(user.avatar, user.display_name)} size={32} />
            <span><strong>{user.display_name}</strong><small>{call ? 'Em voz' : 'Online'}</small></span>
          </button>
          <IconButton title={local.micOn ? 'Mutar microfone' : 'Ativar microfone'} active={!!call && !local.micOn} disabled={!call || deafened} onClick={() => safe(toggleMicWithSound)}>{local.micOn ? <IcMic /> : <IcMicOff />}</IconButton>
          <IconButton title={deafened ? 'Reativar áudio' : 'Ensurdecer'} active={deafened} disabled={!call} onClick={() => safe(toggleDeafen)}>{deafened ? <IcVolumeOff /> : <IcVolume />}</IconButton>
          <IconButton title="Configurações" onClick={() => setSettings(true)}><IcSettings /></IconButton>
        </div>
      </div>
    </aside>

    <main className="rc-main">
      <header className="rc-main-header">
        <button className="rc-mobile-menu" aria-label="Mostrar canais" onClick={() => setSidebarOpen(!sidebarOpen)}>☰</button>
        {showCall ? (
          <div className="rc-stage-pill">
            <IcVolume size={16} />
            <strong>{call.name}</strong>
            <span>{callServerName} · {callPeers.length} na sala</span>
            <b>{callElapsed}</b>
          </div>
        ) : (
          <>
            <span className="rc-header-symbol">{selected ? '#' : <IcAlienCore size={20} />}</span>
            <strong>{selected?.name || 'Início'}</strong>
            <span className="rc-header-description">{detail ? 'Um lugar para a sua galera.' : 'Sua resenha, do seu jeito.'}</span>
          </>
        )}
        <div className="rc-header-tools">
          {call && !showCall && (
            <button className="rc-call-switch" onClick={() => setCallView(true)}>
              <IcVolume size={15} /> Voltar pra sala
            </button>
          )}
          {showCall && (
            <button className="rc-call-switch" title="Chat da chamada" aria-label="Chat da chamada" onClick={() => setCallChatOpen(o => !o)}>
              <IcChat size={15} /> {callChatOpen ? 'Fechar chat' : 'Chat'}
            </button>
          )}
          {!showCall && selected?.type === 'text' && (
            <IconButton title="Buscar mensagens" active={chatSearchOpen} onClick={() => { setChatSearchOpen(o => !o); setChatSearch(''); }}>
              <IcSearch size={17} />
            </IconButton>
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
          <IconButton title="Mostrar membros" active={membersOpen && !(showCall && callChatOpen)} onClick={() => { if (showCall && callChatOpen) setCallChatOpen(false); setMembersOpen(m => !m); }}>
            <IcUsers size={19} />
          </IconButton>
        </div>
      </header>

      {!realtime && <div className="rc-connection-banner" role="status">Conectando à resenha…</div>}

      {showCall ? <div className="rc-call-content" ref={stage}>
        {!anyVisualMedia ? (
          <CyberLounge
            peers={callPeers}
            meId={user.id}
            avatarOf={avatar}
            radioActive={radioPlaying}
            roomRadio={roomRadio}
            onSelectPeer={(id) => setVolumeUser(id)}
            onOpenRadinho={() => setRadinhoOpen(true)}
          />
        ) : (
          <>
            {(callLayout === 'focus-screen' && focusScreen) && (() => {
              const isSelfScreen = focusScreen.userId === user.id;
              const stream = local.getScreenStream(focusScreen.userId);
              return <div className="rc-stream-stage rc-focus-stage">
                <div className="rc-ambient-glow" aria-hidden="true" />
                {isSelfScreen && !showSelfScreenPreview ? (
                  <div className="rc-self-screen-guard">
                    <span className="rc-guard-icon"><IcScreen size={26} /></span>
                    <strong>Sua tela está no ar</strong>
                    <p>A prévia fica desligada pra não pesar no seu PC. Quem assiste vê normal.</p>
                    <button type="button" className="rc-secondary" onClick={() => setShowSelfScreenPreview(true)}>
                      Ver prévia
                    </button>
                  </div>
                ) : stream ? (
                  <MediaVideo stream={stream} fit="contain" remoteTrack={local.getVideoTrack(focusScreen.userId, 'screen')} />
                ) : (
                  <div className="rc-stream-wait">Aguardando transmissão de {focusScreen.name}…</div>
                )}
                <div className="rc-stream-label"><span className="rc-live">AO VIVO</span> {isSelfScreen ? 'Sua tela' : `Tela de ${focusScreen.name}`}</div>
                <button type="button" className="rc-unfocus-btn" title="Voltar para grade" onClick={() => setCallLayout('mixed')}>
                  <IcGrid size={15} />
                </button>
                {isSelfScreen && showSelfScreenPreview && !mirrorHintDismissed && (
                  <div className="rc-mirror-hint">
                    <span>Ampliar a sua própria tela cria um "espelho infinito" na transmissão — quem assiste vê normal</span>
                    <button type="button" onClick={() => setMirrorHintDismissed(true)} aria-label="Fechar aviso">×</button>
                  </div>
                )}
                <div className="rc-stream-controls">
                  {isSelfScreen && showSelfScreenPreview && (
                    <button type="button" className="rc-secondary rc-guard-hide" onClick={() => setShowSelfScreenPreview(false)}>Ocultar prévia</button>
                  )}
                  {!isSelfScreen && <label>Volume<input aria-label="Volume da transmissão em destaque" type="range" min={0} max={100} value={personPrefs(focusScreen.userId).screenVol} onChange={e => setAudioPrefs(previous => ({ ...previous, [focusScreen.userId]: { ...personPrefs(focusScreen.userId), screenVol: Number(e.target.value) } }))} /></label>}
                  <IconButton title="Tela cheia" onClick={() => safe(async () => { await stage.current?.querySelector('.rc-focus-stage')?.requestFullscreen(); })}><IcExpand size={18} /></IconButton>
                </div>
              </div>;
            })()}

            {(callLayout === 'focus-camera' && focusCamera) && <div className="rc-stream-stage rc-focus-stage">
              <div className="rc-ambient-glow" aria-hidden="true" />
              {local.getCamStream(focusCamera.userId)
                ? <MediaVideo stream={local.getCamStream(focusCamera.userId)!} mirror={focusCamera.userId === user.id} remoteTrack={local.getVideoTrack(focusCamera.userId, 'camera')} />
                : <div className="rc-stream-wait">Câmera de {focusCamera.name} indisponível.</div>}
              <div className="rc-stream-label">{focusCamera.userId === user.id ? 'Sua câmera tá ligada' : `Câmera de ${focusCamera.name}`}</div>
              <button type="button" className="rc-unfocus-btn" title="Voltar para grade" onClick={() => setCallLayout('mixed')}>
                <IcGrid size={15} />
              </button>
            </div>}

            {callLayout.startsWith('focus') && (
              <div className="rc-strip-divider">
                <button type="button" className="rc-strip-toggle" onClick={() => setStripCollapsed(c => !c)} title={stripCollapsed ? 'Mostrar participantes' : 'Recolher participantes'}>
                  <IcChevronDown size={14} className={stripCollapsed ? 'flipped' : ''} />
                </button>
              </div>
            )}

            {(!callLayout.startsWith('focus') || !stripCollapsed) && (
              <div className={`rc-video-grid rc-layout-${callLayout} ${callLayout.startsWith('focus') ? 'with-stream' : ''}`}>
                {layoutTiles.map(item => {
                  const v = item.voice; const screen = item.kind === 'screen';
                  const cam = local.getCamStream(v.userId), shared = local.getScreenStream(v.userId);
                  const isSelfScreen = screen && v.userId === user.id;
                  return <div
                    className={`rc-video-tile ${screen ? 'rc-screen-tile' : ''} ${v.speaking ? 'speaking' : ''}`}
                    key={`${item.kind}-${v.userId}`}
                    onClick={() => {
                      if (screen) { setWatching(v.userId); setCallLayout('focus-screen'); setStripCollapsed(false); }
                      else if (v.cam) { setFocusedCamera(v.userId); setCallLayout('focus-camera'); setStripCollapsed(false); }
                    }}
                  >
                    {isSelfScreen && !showSelfScreenPreview ? (
                      <div className="rc-self-screen-guard compact" onClick={e => e.stopPropagation()}>
                        <IcScreen size={20} />
                        <strong>Sua tela está no ar</strong>
                        <button type="button" className="rc-secondary" onClick={() => { setWatching(v.userId); setCallLayout('focus-screen'); setShowSelfScreenPreview(true); }}>Ver prévia</button>
                      </div>
                    ) : screen && shared ? (
                      <MediaVideo stream={shared} fit="contain" remoteTrack={local.getVideoTrack(v.userId, 'screen')} />
                    ) : v.cam && cam ? (
                      <MediaVideo stream={cam} mirror={v.userId === user.id} remoteTrack={local.getVideoTrack(v.userId, 'camera')} />
                    ) : (
                      <div className="rc-video-avatar"><Avatar avatar={avatar(v.avatar, v.name)} size={callLayout.startsWith('focus') ? 48 : 76} speaking={v.speaking} /></div>
                    )}
                    {v.userId === user.id && v.cam && !screen && <div className="rc-self-cam-pill">Sua câmera tá ligada</div>}
                    <div className="rc-tile-label"><span>{screen ? 'Tela de ' : ''}{v.name}{v.userId === user.id ? ' (você)' : ''}</span>{!screen && !v.mic && <IcMicOff size={14} />}</div>
                    {v.screen && !screen && <button className="rc-tile-live" onClick={e => { e.stopPropagation(); setWatching(v.userId); setCallLayout('focus-screen'); }}><span className="rc-live">AO VIVO</span> Destacar tela</button>}
                    {!screen && v.cam && <button className="rc-tile-live rc-camera-focus" onClick={e => { e.stopPropagation(); setFocusedCamera(v.userId); setCallLayout('focus-camera'); }}>Destacar câmera</button>}
                    {v.userId !== user.id && <button className="rc-tile-volume" aria-label={`Volume de ${v.name}`} onClick={e => { e.stopPropagation(); setVolumeUser(v.userId); }}><IcVolume size={16} /></button>}
                  </div>;
                })}
              </div>
            )}
          </>
        )}
        {!callPeers.length && <p className="rc-muted">Conectando à chamada…</p>}
        {reaction && <div className="rc-reaction-pop" aria-live="polite">{reaction}</div>}
      </div> : selected?.type === 'text' ? renderChatFeed(false) : (
        <div className="rc-home-hub">
          <div className="rc-home-hero">
            <span className="rc-eyebrow">RESENHACAST</span>
            <h1>Só mais uma resenha, <span>{user.display_name}</span>?</h1>
            <p>Um espaço privado para conversar, ouvir música no Radinho e transmitir em alta definição.</p>
            <div className="rc-home-cta-row">
              <button className="rc-primary" onClick={() => { openModal({ kind: 'server' }); setFormIcon(''); }}>Criar um servidor</button>
              <button className="rc-secondary" onClick={() => openModal({ kind: 'join' })}>Tenho um convite</button>
              <button className="rc-secondary" onClick={() => setRadinhoOpen(true)}><IcRadio size={15} /> Abrir Radinho</button>
            </div>
          </div>

          <section className="rc-home-section">
            <header><h2><i className="rc-led" /> Online agora</h2><span>{onlineFriends.length}</span></header>
            {onlineFriends.length ? (
              <div className="rc-online-chips">
                {onlineFriends.map(f => (
                  <button key={f.id} type="button" className="rc-online-chip" onClick={() => selectServer(f.serverId)}>
                    <Avatar avatar={avatar(f.avatar, f.display_name)} size={28} />
                    <span><strong>{f.display_name}</strong><small>{f.serverName}</small></span>
                  </button>
                ))}
              </div>
            ) : <p className="rc-muted-inline">Ainda sem galera online por aqui — convide alguém pelo botão ao lado.</p>}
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

      {/* Stage HUD Controls (preserved for call layouts, screen share & hide/show controls) */}
      {call && <div className={`rc-floating-call ${callControlsHidden ? 'is-hidden' : ''}`}>
        <footer className="rc-call-controls" aria-label="Controles da chamada">
          <IconButton title={local.micOn ? 'Mutar microfone' : 'Ativar microfone'} disabled={deafened} active={!local.micOn} onClick={() => safe(toggleMicWithSound)}>{local.micOn ? <IcMic /> : <IcMicOff />}</IconButton>
          <IconButton title="Câmera" active={local.camOn} onClick={() => safe(toggleCamWithSound)}><IcCam /></IconButton>
          <IconButton title={local.screenOn ? 'Parar compartilhamento' : 'Compartilhar tela'} active={local.screenOn} onClick={() => safe(() => startScreenShare())}><IcScreen /></IconButton>
          <IconButton title="Ensurdecer" active={deafened} onClick={() => safe(toggleDeafen)}><IcVolumeOff /></IconButton>
          <IconButton title="Desconectar" danger onClick={disconnect}><IcLeave /></IconButton>
          <IconButton title="Mais opções da chamada" active={callMenuOpen} onClick={() => setCallMenuOpen(open => !open)}><IcMore /></IconButton>
          <div className="rc-reactions">{['👍', '😂', '🔥', '❤️'].map(emoji => <button key={emoji} title={`Reagir ${emoji}`} onClick={() => socket.current?.send({ type: 'reaction', emoji })}>{emoji}</button>)}</div>
          <button type="button" className="rc-call-controls-hide" title="Esconder controles" aria-label="Esconder controles" onClick={() => { setCallMenuOpen(false); setCallControlsHidden(true); }}>⌄</button>
        </footer>
        {callMenuOpen && <section className="rc-call-menu" role="dialog" aria-label="Opções da chamada">
          <strong>Visualização</strong>
          <div className="rc-layout-picker" role="group" aria-label="Layout da chamada">{([['cameras', 'Câmeras'], ['screens', 'Telas'], ['mixed', 'Misto'], ['focus-screen', 'Destacar tela'], ['focus-camera', 'Destacar câmera'], ['participants', 'Participantes']] as [CallLayout, string][]).map(([layout, label]) => <button key={layout} className={callLayout === layout ? 'selected' : ''} onClick={() => { setCallLayout(layout); setCallMenuOpen(false); }}>{layout.startsWith('focus') && <IcFoco size={14} />} {label}</button>)}</div>
          <label>Qualidade da próxima transmissão<select aria-label="Qualidade da próxima transmissão" value={local.quality} onChange={e => { local.setQuality(e.target.value as Quality); renderMedia(n => n + 1); }}>{Object.entries(QUALITIES).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label>
          <small>Escolha antes de compartilhar a tela.</small>
        </section>}
        <button type="button" className="rc-call-controls-show" aria-label="Mostrar controles da chamada" onClick={() => setCallControlsHidden(false)}>⌃ Mostrar controles</button>
      </div>}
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
              <select
                aria-label="Canal do chat"
                value={selected?.id || ''}
                onChange={e => setSelected(textChannels.find(c => c.id === e.target.value) || null)}
              >
                {textChannels.map(c => <option key={c.id} value={c.id}>#{c.name}</option>)}
              </select>
            )}
            <IconButton title="Buscar mensagens" active={chatSearchOpen} onClick={() => { setChatSearchOpen(o => !o); setChatSearch(''); }}><IcSearch size={15} /></IconButton>
            <IconButton title="Fechar chat" onClick={() => setCallChatOpen(false)}><IcClose size={15} /></IconButton>
          </div>
        </header>
        {renderChatFeed(true)}
      </aside>
    ) : membersOpen && (
      <aside className="rc-members" aria-label="Membros">
        <header>MEMBROS — {detail?.members.length || 0}</header>
        {[true, false].map(online => {
          const list = detail?.members.filter(m => m.online === online) || [];
          if (!list.length) return null;
          return <section key={String(online)}><h3>{online ? 'ONLINE' : 'OFFLINE'} — {list.length}</h3>{list.map(member => {
            const v = voices.find(v => v.userId === member.id);
            return <div className={`rc-member ${online ? '' : 'offline'}`} key={member.id}>
              <button onClick={() => { if (v && call?.channelId === v.channelId && member.id !== user.id) setVolumeUser(member.id); }}>
                <span className="rc-member-avatar"><Avatar avatar={avatar(member.avatar, member.display_name)} size={32} speaking={!!v?.speaking} /><i className={`rc-presence ${online ? 'online' : ''}`} /></span>
                <span><strong>{member.display_name} {member.role === 'owner' && <b title="Owner">♛</b>}</strong><small>{v ? 'Em voz' : online ? 'Disponível' : 'Offline'}</small></span>
              </button>
              {v?.screen && <button className="rc-live" onClick={() => { const channel = detail?.channels.find(c => c.id === v.channelId); if (channel) safe(() => joinVoice(channel, v.userId)); }}>AO VIVO</button>}
            </div>;
          })}</section>;
        })}
        {!detail && <p className="rc-muted">Os membros do servidor aparecem aqui.</p>}
      </aside>
    )}

    {callPeers.filter(v => v.userId !== user.id).map(v => <div key={v.userId} className="rc-audio-only">{local.getMicStream(v.userId) && <RemoteAudio stream={local.getMicStream(v.userId)!} volume={prefs.outputVolume * personPrefs(v.userId).voiceVol / 100} muted={deafened || personPrefs(v.userId).voiceMuted} onBlocked={blocked} outputDevice={prefs.outputDevice} />} {local.getScreenAudioStream(v.userId) && <RemoteAudio stream={local.getScreenAudioStream(v.userId)!} volume={prefs.outputVolume * personPrefs(v.userId).screenVol / 100} muted={deafened || personPrefs(v.userId).screenMuted} onBlocked={blocked} outputDevice={prefs.outputDevice} />}</div>)}
    <audio ref={radioAudioRef} hidden />

    {audioBlocked && <button className="rc-unlock" onClick={() => { safe(async () => { await Promise.all([...document.querySelectorAll('audio')].map(el => el.play())); setAudioBlocked(false); }); }}>Clique para ativar o áudio</button>}
    {(error || notice) && <div className={`rc-toast ${error ? 'error' : ''}`} role={error ? 'alert' : 'status'}><span>{error || notice}</span><button aria-label="Fechar aviso" onClick={() => { setError(''); setNotice(''); }}>×</button></div>}

    {attachment && <Dialog title={attachment.type.startsWith('image/') ? 'Mandar essa imagem?' : 'Mandar esse arquivo?'} onClose={() => { if (!sending) setAttachment(null); }} className="rc-attach-dialog">
      <form onSubmit={sendMessage}>
        <FilePreview file={attachment} large />
        <label>Legenda opcional
          <input value={draft} maxLength={4000} disabled={sending} onChange={e => setDraft(e.target.value)} placeholder="Escreva algo junto da mídia (opcional)" />
        </label>
        <footer>
          <button type="button" className="rc-secondary" disabled={sending} onClick={() => setAttachment(null)}>Cancelar</button>
          <button type="submit" className="rc-primary" aria-label="Enviar mensagem" disabled={sending}>{sending ? 'Enviando…' : 'Enviar'}</button>
        </footer>
      </form>
    </Dialog>}

    {emojiOpen && <Dialog title="Emojis" onClose={() => setEmojiOpen(false)}><EmojiPicker onPick={emoji => { const { start, end } = selection.current; const value = draft.slice(0, start) + emoji + draft.slice(end); if (value.length > 4000) return; setDraft(value); setEmojiOpen(false); requestAnimationFrame(() => { composerInput.current?.focus(); composerInput.current?.setSelectionRange(start + emoji.length, start + emoji.length); }); }} /></Dialog>}

    {radinhoOpen && <RadinhoModal
      inCall={!!call}
      activeStation={localRadio ? { ...localRadio, scope: 'local' } : roomRadio ? { name: roomRadio.stationName, url: roomRadio.streamUrl, scope: 'room' } : null}
      roomRadio={roomRadio}
      volume={radioVolume}
      onVolume={setRadioVolume}
      onPlayLocal={(s) => { playSound('radio'); setLocalRadio(s); }}
      onPlayRoom={(s) => {
        playSound('radio');
        setLocalRadio(null);
        socket.current?.send({ type: 'radio:set', stationName: s.name, streamUrl: s.url, favicon: s.favicon });
      }}
      onStopAll={() => {
        setLocalRadio(null);
        if (roomRadio && call) socket.current?.send({ type: 'radio:set', streamUrl: '' });
      }}
      onClose={() => setRadinhoOpen(false)}
    />}

    {modal && <Dialog title={modalTitle} onClose={() => setModal(null)}><form onSubmit={submitModal}>
      {modal.kind === 'delete-channel' || modal.kind === 'delete-message' ? <p>Tem certeza? {modal.kind === 'delete-channel' ? 'O canal e seu histórico serão excluídos.' : 'Esta mensagem será apagada para todos.'}</p> : <label>{modal.kind === 'join' ? 'Link ou código de convite' : 'Nome'}<input autoFocus required maxLength={modal.kind === 'join' ? 300 : 60} value={formName} onChange={e => setFormName(e.target.value)} placeholder={modal.kind === 'server' ? "Big Pelota's Club" : modal.kind === 'join' ? 'https://…/invite/…' : ''} /></label>}
      {(modal.kind === 'server' || modal.kind === 'rename-server') && <label>Ícone opcional<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const file = e.target.files?.[0]; if (file) safe(async () => setFormIcon(await avatarFromFile(file))); }} />{formIcon && <Avatar avatar={formIcon} size={48} />}</label>}
      {modal.kind === 'channel' && <><label>Tipo<select value={formType} onChange={e => setFormType(e.target.value as 'text' | 'voice')}><option value="text"># Texto</option><option value="voice">Voz</option></select></label><label>Categoria<select value={formCategory} onChange={e => setFormCategory(e.target.value)}><option value="">Sem categoria</option>{detail?.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label></>}
      {modal.kind === 'rename-channel' && <button type="button" className="rc-danger-text" onClick={() => setModal({ kind: 'delete-channel', channel: modal.channel })}>Excluir este canal…</button>}
      <footer><button type="button" className="rc-secondary" onClick={() => setModal(null)}>Cancelar</button><button className="rc-primary" disabled={formBusy}>{formBusy ? 'Salvando…' : modal.kind.startsWith('delete') ? 'Excluir' : 'Continuar'}</button></footer>
    </form></Dialog>}
    {inviteLink && <Dialog title="Chama a galera" onClose={() => setInviteLink('')}><p>Quem receber este link pode entrar no servidor depois de criar uma conta. Válido por 7 dias.</p><label>Link de convite<input readOnly value={inviteLink} onFocus={e => e.target.select()} /></label><button className="rc-primary" onClick={() => safe(async () => { await navigator.clipboard.writeText(inviteLink); setNotice('Convite copiado!'); })}>Copiar convite</button></Dialog>}
    {invitation && <Dialog title="Você recebeu um convite" onClose={() => { setInvitation(null); setInviteCode(''); history.replaceState(null, '', '/'); }}><div className="rc-invitation"><Avatar avatar={avatar(invitation.icon, invitation.name)} size={64} /><p>Você foi convidado para</p><h2>{invitation.name}</h2><small>Servidor privado · ResenhaCast</small></div><button className="rc-primary" disabled={formBusy} onClick={() => safe(acceptInvite)}>Entrar no servidor</button></Dialog>}
    {selectedVoice && <Dialog title={selectedVoice.name} onClose={() => setVolumeUser(null)}><p>Estes volumes mudam apenas o que você ouve.</p><VolumeDuo prefs={personPrefs(selectedVoice.userId)} hasScreenAudio={!!local.getScreenAudioStream(selectedVoice.userId)} onChange={patch => setAudioPrefs(previous => ({ ...previous, [selectedVoice.userId]: { ...personPrefs(selectedVoice.userId), ...patch } }))} /></Dialog>}
    {settings && <Dialog title="Configurações" onClose={() => setSettings(false)}><div className="rc-settings-tabs">{[['profile', 'Perfil'], ['voice', 'Voz e vídeo'], ['appearance', 'Aparência']].map(([key, label]) => <button className={settingsTab === key ? 'selected' : ''} key={key} onClick={() => { setSettingsTab(key); stopMicTest(); }}>{label}</button>)}</div>
      {settingsTab === 'profile' && <form onSubmit={e => { e.preventDefault(); safe(async () => { const result = await api<{ user: User }>('/auth/me', 'PATCH', { display_name: displayName, avatar: profileAvatar }); setUser(result.user); setNotice('Perfil atualizado.'); }); }}><div className="rc-profile-preview"><Avatar avatar={avatar(profileAvatar, displayName || user.username)} size={64} /><div><strong>@{user.username}</strong><small>{user.email}</small></div></div><label>Nome de exibição<input value={displayName} required maxLength={32} onChange={e => setDisplayName(e.target.value)} /></label><label>Avatar<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { const file = e.target.files?.[0]; if (file) safe(async () => setProfileAvatar(await avatarFromFile(file))); }} /></label>{profileAvatar && <button type="button" className="rc-quiet" onClick={() => setProfileAvatar('')}>Remover avatar</button>}<footer><button className="rc-primary">Salvar perfil</button><button type="button" className="rc-danger-text" onClick={() => safe(logout)}>Sair da conta</button></footer></form>}
      {settingsTab === 'appearance' && <><h3>Tema</h3><p>A mesma resenha, do seu jeito.</p><ThemeSelector theme={theme} onChange={setTheme} /></>}
      {settingsTab === 'voice' && <div className="rc-voice-settings">
        {[['micDevice', 'Microfone', devices.mics], ['outputDevice', 'Saída de áudio', devices.outputs], ['camDevice', 'Câmera', devices.cams]].map(([key, label, list]) => <label key={key as string}>{label as string}<select value={prefs[key as 'micDevice']} disabled={key === 'outputDevice' && !('setSinkId' in HTMLMediaElement.prototype)} onChange={e => safe(() => changePrefs({ [key as string]: e.target.value }))}><option value="">Padrão do sistema</option>{(list as MediaDeviceInfo[]).map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `${label} ${i + 1}`}</option>)}</select></label>)}
        {!('setSinkId' in HTMLMediaElement.prototype) && <small>Este navegador usa a saída padrão do sistema.</small>}
        <label>Volume de entrada — {prefs.inputVolume}%<input type="range" min={0} max={150} value={prefs.inputVolume} onChange={e => safe(() => changePrefs({ inputVolume: Number(e.target.value) }))} /></label>
        <label>Volume de saída — {prefs.outputVolume}%<input type="range" min={0} max={100} value={prefs.outputVolume} onChange={e => safe(() => changePrefs({ outputVolume: Number(e.target.value) }))} /></label>
        {([['noiseSuppression', 'Supressão de ruído'], ['echoCancellation', 'Cancelamento de eco'], ['autoGainControl', 'Ganho automático']] as const).map(([key, label]) => <label className="rc-toggle" key={key}><span>{label}</span><input type="checkbox" checked={prefs[key]} disabled={!navigator.mediaDevices?.getSupportedConstraints()[key]} onChange={e => safe(() => changePrefs({ [key]: e.target.checked }))} /></label>)}
        <small>Processamento local do navegador. A disponibilidade depende do dispositivo e navegador.</small>
        {local.screenOn && <label className="rc-toggle">Áudio da tela<input type="checkbox" checked={local.screenAudioOn} disabled={!local.screenHasAudio} onChange={e => { local.setScreenAudio(e.target.checked); renderMedia(n => n + 1); }} /></label>}
        <button className="rc-secondary" onClick={() => safe(startMicTest)}>{testingMic ? 'Parar teste' : 'Testar microfone'}</button><meter min={0} max={100} value={micLevel} aria-label="Nível do microfone" />
        <label className="rc-toggle"><span>Sons da interface</span><input type="checkbox" checked={prefs.soundsEnabled} onChange={e => safe(() => changePrefs({ soundsEnabled: e.target.checked }))} /></label>
        <label>Volume dos sons — {prefs.soundVolume}%<input type="range" min={0} max={100} value={prefs.soundVolume} disabled={!prefs.soundsEnabled} onChange={e => safe(() => changePrefs({ soundVolume: Number(e.target.value) }))} /></label>
        <button type="button" className="rc-secondary" disabled={!prefs.soundsEnabled} onClick={() => playSound('join')}>Testar sons da call</button>
      </div>}
    </Dialog>}
  </div>;
}
