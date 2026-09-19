import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Signaling,
  type Participant,
  type PublicRoomInfo,
  type Role,
  type ServerMessage,
} from "./signaling";
import { MediaRoom, QUALITIES, type DeviceInfo, type Quality } from "./livekit";
import { avatarFromFile, loadProfile, randomAvatar, randomName, saveProfile, type Profile } from "./profile";
import {
  clearRecents,
  dropToken,
  getToken,
  loadRecents,
  removeRecent,
  saveToken,
  timeAgo,
  timeLeft,
  touchRecent,
  type Recent,
} from "./recents";
import {
  Avatar,
  ConfirmDialog,
  DEFAULT_PREFS,
  MediaVideo,
  RemoteAudio,
  RoleBadge,
  ThemeSelector,
  UserPopup,
  VolumeDuo,
  applyTheme,
  isMobile,
  loadTheme,
  type PeerAudioPrefs,
  type Theme,
} from "./components";
import {
  IcCam,
  IcCamOff,
  IcChat,
  IcCrown,
  IcCinema,
  IcClose,
  IcCopy,
  IcDice,
  IcExpand,
  IcFoco,
  IcGrid,
  IcKick,
  IcLeave,
  IcLink,
  IcMic,
  IcMicOff,
  IcMusic,
  IcPhoto,
  IcPin,
  IcReaction,
  IcScreen,
  IcScreenOff,
  IcSend,
  IcSettings,
  IcStar,
  IcStop,
  IcUsers,
  IcVolume,
  IcVolumeOff,
} from "./icons";

const REACTIONS = ["❤️", "😂", "🔥", "👏", "👍", "😮", "🎉", "💀", "🤣"];

interface Tile {
  key: string;
  peerId: string;
  kind: "cam" | "screen";
  name: string;
  avatar: string;
  role: Role;
  isSelf: boolean;
  stream: MediaStream | null;
  hasVideo: boolean;
  micOn: boolean;
  sharing: boolean;
}

interface ToastMsg {
  id: number;
  text: string;
}
interface ChatMsg {
  id: number;
  name: string;
  avatar: string;
  text: string;
  ts: number;
  self: boolean;
}
interface FloatingReaction {
  id: number;
  emoji: string;
  name: string;
  x: number;
}

type MyState = { mic: boolean; cam: boolean; screen: boolean };
type LayoutMode = "grade" | "foco" | "cinema";

interface JoinPayload {
  create: boolean;
  code: string;
  kind?: "private" | "public";
  name?: string;
  customCode?: string;
  password?: string;
  token?: string;
}

let seq = 0;

export default function App() {
  const localRef = useRef<MediaRoom | null>(null);
  if (!localRef.current) localRef.current = new MediaRoom();
  const local = localRef.current;

  const [view, setView] = useState<"lobby" | "room">("lobby");
  const [theme, setTheme] = useState<Theme>(() => loadTheme());
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  const [codeInput, setCodeInput] = useState(
    () => new URLSearchParams(location.search).get("s")?.toUpperCase().slice(0, 6) ?? ""
  );
  const [roomCode, setRoomCode] = useState("");
  const [myId, setMyId] = useState("");
  const [myRole, setMyRole] = useState<Role>("member");
  const [parts, setParts] = useState<Participant[]>([]);
  const partsRef = useRef<Participant[]>([]);
  const [myState, setMyState] = useState<MyState>({ mic: false, cam: false, screen: false });
  const [remoteTickV, setRemoteTickV] = useState(0);
  const [layout, setLayout] = useState<LayoutMode>("grade");
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const chatOpenRef = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [userPopup, setUserPopup] = useState<{ id: string; x: number; y: number } | null>(null);
  const [confirmKick, setConfirmKick] = useState<{ id: string; name: string } | null>(null);
  const [devices, setDevices] = useState<{ mics: DeviceInfo[]; cams: DeviceInfo[] }>({
    mics: [],
    cams: [],
  });
  const [audioPrefs, setAudioPrefs] = useState<Record<string, PeerAudioPrefs>>({});
  const [masterVol, setMasterVol] = useState(100);
  const [audioMuted, setAudioMuted] = useState(false);
  const [needUnlock, setNeedUnlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [copied, setCopied] = useState<"" | "code" | "invite">("");
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [unread, setUnread] = useState(0);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [speaking, setSpeaking] = useState<Set<string>>(new Set());
  const [rtts, setRtts] = useState<Record<string, number>>({});
  const [recents, setRecents] = useState<Recent[]>(() => loadRecents());
  const [publicRooms, setPublicRooms] = useState<PublicRoomInfo[]>([]);
  const [roomSearch, setRoomSearch] = useState("");
  const [createKind, setCreateKind] = useState<"private" | "public">("private");
  const [pubName, setPubName] = useState("");
  const [pubCode, setPubCode] = useState("");
  const [pubPass, setPubPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [passModal, setPassModal] = useState<{ code: string; name: string } | null>(null);
  const [passInput, setPassInput] = useState("");
  const [pubDetail, setPubDetail] = useState<PublicRoomInfo | null>(null);
  const [uiHidden, setUiHidden] = useState(false); // modo imersivo mobile
  const uiTimerRef = useRef<number | null>(null);
  const [tileOrder, setTileOrder] = useState<string[]>([]); // ordem escolhida pelo usuário (global)
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [armedKey, setArmedKey] = useState<string | null>(null); // long-press mobile
  const [qMenuOpen, setQMenuOpen] = useState(false);
  const dragKeyRef = useRef<string | null>(null);
  const justDraggedRef = useRef(false);
  const longPressRef = useRef<number | null>(null);
  const speakTimersRef = useRef<Map<string, number>>(new Map());
  const [roomMeta, setRoomMeta] = useState<{ kind: "private" | "public"; name: string; expiresAt: number }>({
    kind: "private",
    name: "",
    expiresAt: 0,
  });
  const [, setNowTick] = useState(0); // re-render do countdown "expira em"
  const pendingJoinRef = useRef<{ code: string; name: string } | null>(null);
  const speakSentRef = useRef({ v: false, t: 0 });
  const browseRef = useRef<Signaling | null>(null); // socket quente do lobby
  const browseAdoptedRef = useRef(false); // true = o join adotou o socket, não fechar

  const sigRef = useRef<Signaling | null>(null);
  const pmRef = useRef<MediaRoom | null>(null);
  const leavingRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const prevScreensRef = useRef<string[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const lastReactionRef = useRef(0);
  const roomCodeRef = useRef("");

  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => {
    roomCodeRef.current = roomCode;
  }, [roomCode]);
  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) setUnread(0);
  }, [chatOpen]);

  const bumpRemote = useCallback(() => setRemoteTickV((t) => t + 1), []);

  // Speaking com histerese: acende imediato, apaga com 350ms de segurada —
  // sem piscar com pausas curtas da fala. PURAMENTE visual (nenhum volume muda).
  const onSpeakers = useCallback((ids: Set<string>) => {
    setSpeaking((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        next.add(id);
        const t = speakTimersRef.current.get(id);
        if (t != null) {
          window.clearTimeout(t);
          speakTimersRef.current.delete(id);
        }
      }
      for (const id of prev) {
        if (!ids.has(id) && !speakTimersRef.current.has(id)) {
          const t = window.setTimeout(() => {
            speakTimersRef.current.delete(id);
            setSpeaking((p) => {
              const n = new Set(p);
              n.delete(id);
              return n;
            });
          }, 350);
          speakTimersRef.current.set(id, t);
        }
      }
      return next;
    });
  }, []);

  const toast = useCallback((text: string) => {
    const id = ++seq;
    setToasts((t) => [...t.slice(-2), { id, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  // ---------------------------------------------------------------- perfil
  const updateProfile = useCallback((p: Profile) => {
    setProfile(p);
    saveProfile(p);
  }, []);

  const pickAvatarFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      try {
        updateProfile({ ...profile, avatar: await avatarFromFile(file) });
      } catch (e) {
        toast((e as Error).message);
      }
    },
    [profile, updateProfile, toast]
  );

  // ---------------------------------------------------------------- prefs de áudio
  const getPrefs = useCallback(
    (id: string): PeerAudioPrefs => audioPrefs[id] ?? DEFAULT_PREFS,
    [audioPrefs]
  );
  const patchPrefs = useCallback((id: string, patch: Partial<PeerAudioPrefs>) => {
    setAudioPrefs((prev) => ({ ...prev, [id]: { ...(prev[id] ?? DEFAULT_PREFS), ...patch } }));
  }, []);

  // ---------------------------------------------------------------- estado → servidor
  const sendState = useCallback(() => {
    setMyState({ mic: local.micOn, cam: local.camOn, screen: local.screenOn });
    sigRef.current?.send({
      type: "state",
      state: { mic: local.micOn, cam: local.camOn, screen: local.screenOn },
      mediaStreamId: local.mediaStream.id,
      screenStreamId: local.screenStream?.id ?? "",
    });
  }, [local]);

  // ---------------------------------------------------------------- sair (declarado cedo p/ handlers)
  const leave = useCallback(() => {
    leavingRef.current = true;
    sigRef.current?.send({ type: "leave" });
    local.stopScreen();
    pmRef.current?.closeAll();
    pmRef.current = null;
    sigRef.current?.close();
    sigRef.current = null;
    partsRef.current = [];
    setParts([]);
    setMyId("");
    setMyRole("member");
    setRoomCode("");
    setFocusKey(null);
    setLayout("grade");
    setPanelOpen(false);
    setChatOpen(false);
    setSettingsOpen(false);
    setPickerOpen(false);
    setUserPopup(null);
    setConfirmKick(null);
    setReconnecting(false);
    setChat([]);
    setUnread(0);
    setReactions([]);
    setAudioPrefs({});
    setRtts({});
    setSpeaking(new Set());
    setTileOrder([]);
    setDragKey(null);
    setDropKey(null);
    setArmedKey(null);
    setQMenuOpen(false);
    for (const t of speakTimersRef.current.values()) window.clearTimeout(t);
    speakTimersRef.current.clear();
    setMyState({ mic: local.micOn, cam: local.camOn, screen: false });
    setRoomMeta({ kind: "private", name: "", expiresAt: 0 });
    pendingJoinRef.current = null;
    speakSentRef.current = { v: false, t: 0 };
    setRecents(loadRecents());
    setView("lobby");
    history.replaceState(null, "", location.pathname);
  }, [local]);

  // Socket "quente" do lobby: recebe a lista de salas públicas ao vivo E é
  // reaproveitado pelo ENTRAR/CRIAR (fast path — sem novo handshake no toque).
  useEffect(() => {
    if (view !== "lobby") return;
    let cancelled = false;
    let retry: number | null = null;

    const open = () => {
      if (cancelled || browseRef.current?.open) return;
      const s = new Signaling();
      browseRef.current = s;
      browseAdoptedRef.current = false;
      s.onmessage = (m) => {
        if (m.type === "public-rooms") setPublicRooms(m.rooms);
      };
      s.onclose = () => {
        if (!cancelled && !browseAdoptedRef.current) retry = window.setTimeout(open, 5000);
      };
      s.connect(8000)
        .then(() => {
          if (!cancelled) s.send({ type: "browse" });
          else s.close();
        })
        .catch(() => {
          if (!cancelled) retry = window.setTimeout(open, 5000);
        });
    };
    open();

    // celular: ao voltar para a aba, o socket pode ter morrido em silêncio —
    // derruba e reabre na hora para o ENTRAR ficar instantâneo de novo.
    const onVisible = () => {
      if (document.visibilityState !== "visible" || cancelled) return;
      if (!browseRef.current?.open && !browseAdoptedRef.current) {
        browseRef.current?.close();
        browseRef.current = null;
        open();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      if (retry != null) window.clearTimeout(retry);
      document.removeEventListener("visibilitychange", onVisible);
      if (!browseAdoptedRef.current) {
        browseRef.current?.close();
        browseRef.current = null;
      }
    };
  }, [view]);

  // countdown "expira em" (atualiza a cada 30s)
  useEffect(() => {
    const iv = window.setInterval(() => setNowTick((t) => t + 1), 30_000);
    return () => window.clearInterval(iv);
  }, []);

  // publica o estado "falando" (throttled) — alimenta a lista pública do lobby
  const selfSpeaking = speaking.has(myId);
  useEffect(() => {
    if (view !== "room" || roomMeta.kind !== "public") return;
    const st = speakSentRef.current;
    if (st.v === selfSpeaking) return;
    const wait = Math.max(0, 900 - (Date.now() - st.t));
    const id = window.setTimeout(() => {
      speakSentRef.current = { v: selfSpeaking, t: Date.now() };
      sigRef.current?.send({ type: "speaking", active: selfSpeaking });
    }, wait);
    return () => window.clearTimeout(id);
  }, [selfSpeaking, view, roomMeta.kind]);

  // ---------------------------------------------------------------- entrar/criar
  const connectAndJoin = useCallback(
    async (payload: JoinPayload) => {
      // FAST PATH (crítico no celular): se o socket do lobby já está aberto,
      // entra por ele — zero handshake novo no caminho do toque.
      let sig: Signaling;
      const warm = browseRef.current;
      if (warm?.open) {
        sig = warm;
        browseAdoptedRef.current = true;
        browseRef.current = null;
      } else {
        sig = new Signaling();
        await sig.connect(8000);
      }
      sigRef.current = sig;

      sig.onmessage = (m: ServerMessage) => {
        switch (m.type) {
          case "joined": {
            setMyId(m.id);
            setMyRole(m.role);
            setRoomCode(m.code);
            partsRef.current = m.participants;
            setParts(m.participants);
            // SFU: conecta a mídia ao LiveKit (o signaling continua neste ws)
            local.onchange = bumpRemote;
            local.onspeakers = onSpeakers;
            pmRef.current = local;
            void local.connect(m.lkUrl, m.lkToken, m.id).catch((e) => {
              toast((e as Error).message);
            });
            setView("room");
            setReconnecting(false);
            setRoomMeta({ kind: m.kind, name: m.name, expiresAt: m.expiresAt });
            if (m.token) saveToken(m.code, m.token);
            pendingJoinRef.current = null;
            setRecents(touchRecent(m.code, m.participants.length + 1));
            history.replaceState(null, "", `?s=${m.code}`);
            break;
          }
          case "peer-joined": {
            partsRef.current = [
              ...partsRef.current.filter((p) => p.id !== m.participant.id),
              m.participant,
            ];
            setParts(partsRef.current);
            toast(`${m.participant.name} entrou`);
            break;
          }
          case "peer-left": {
            const gone = partsRef.current.find((p) => p.id === m.id);
            partsRef.current = partsRef.current.filter((p) => p.id !== m.id);
            setParts(partsRef.current);
            setUserPopup((u) => (u?.id === m.id ? null : u));
            if (gone) toast(`${gone.name} saiu`);
            break;
          }
          case "peer-state": {
            const prev = partsRef.current.find((p) => p.id === m.participant.id);
            partsRef.current = partsRef.current.map((p) =>
              p.id === m.participant.id ? m.participant : p
            );
            setParts(partsRef.current);
            if (prev && !prev.screen && m.participant.screen)
              toast(`${m.participant.name} começou a compartilhar a tela`);
            if (prev && prev.screen && !m.participant.screen)
              toast(`${m.participant.name} parou de compartilhar`);
            if (prev && prev.role !== m.participant.role && m.participant.role === "cohost")
              toast(`${m.participant.name} agora é co-host`);
            if (prev && prev.role !== m.participant.role && m.participant.role === "host")
              toast(`${m.participant.name} agora é o host`);
            break;
          }
          case "chat": {
            const sender = partsRef.current.find((p) => p.id === m.from);
            const msg: ChatMsg = {
              id: ++seq,
              name: sender?.name ?? "Alguém",
              avatar: sender?.avatar ?? "👤",
              text: m.text,
              ts: m.ts,
              self: false,
            };
            setChat((c) => [...c.slice(-199), msg]);
            if (!chatOpenRef.current) {
              setUnread((u) => u + 1);
              toast(`💬 ${msg.name}: ${m.text.slice(0, 60)}${m.text.length > 60 ? "…" : ""}`);
            }
            break;
          }
          case "reaction": {
            const sender = partsRef.current.find((p) => p.id === m.from);
            const r: FloatingReaction = {
              id: ++seq,
              emoji: m.emoji,
              name: sender?.name ?? "",
              x: 15 + Math.random() * 70,
            };
            setReactions((rs) => [...rs.slice(-11), r]);
            window.setTimeout(() => setReactions((rs) => rs.filter((x) => x.id !== r.id)), 2600);
            break;
          }
          case "role": {
            setMyRole(m.role);
            if (m.role === "cohost") toast("⭐ Você agora é co-host da sala");
            else if (m.role === "host") toast("👑 Você agora é o host da sala");
            else toast("Você não é mais co-host");
            break;
          }
          case "force-mute": {
            local.muteMic();
            sendState();
            toast(`${m.by} mutou seu microfone`);
            break;
          }
          case "unmute-request": {
            toast(`${m.by} pediu para você ativar o microfone (M)`);
            break;
          }
          case "force-stop-screen": {
            local.stopScreen();
            sendState();
            toast(`${m.by} encerrou seu compartilhamento de tela`);
            break;
          }
          case "kicked": {
            toast(`Você foi removido da sala por ${m.by}`);
            leave();
            break;
          }
          case "room-ended": {
            toast("O host encerrou a sala.");
            leave();
            break;
          }
          case "token": // nova autorização após o host trocar a senha
            saveToken(m.code, m.token);
            break;
          case "error": {
            sig.close();
            sigRef.current = null;
            setReconnecting(false);
            setView("lobby");
            const pend = pendingJoinRef.current;
            if (m.code === "AUTH_REQUIRED" && pend) {
              dropToken(pend.code); // token antigo não vale mais
              setPassModal(pend);
            } else if (m.code === "WRONG_PASSWORD" && pend) {
              toast(m.message);
              setPassModal(pend);
            } else {
              toast(m.message);
            }
            break;
          }
        }
      };

      sig.onclose = () => {
        if (leavingRef.current) return;
        pmRef.current?.closeAll();
        setReconnecting(true);
        toast("Conexão perdida — reconectando…");
        window.setTimeout(() => {
          if (!leavingRef.current)
            connectAndJoin({
              create: false,
              code: roomCodeRef.current,
              token: getToken(roomCodeRef.current) ?? undefined,
            }).catch(() => {
              toast("Não consegui reconectar. Verifique sua internet.");
              setReconnecting(false);
              setView("lobby");
            });
        }, 2500);
      };

      sig.send({
        type: payload.create ? "create" : "join",
        code: payload.code,
        kind: payload.kind,
        name: payload.name,
        customCode: payload.customCode,
        password: payload.password,
        token: payload.token,
        profile,
        state: { mic: local.micOn, cam: local.camOn, screen: local.screenOn },
        mediaStreamId: local.mediaStream.id,
        screenStreamId: local.screenStream?.id ?? "",
      });
    },
    [local, profile, toast, bumpRemote, onSpeakers, sendState, leave]
  );

  const runJoin = useCallback(
    async (payload: JoinPayload) => {
      setBusy(true);
      leavingRef.current = false;
      try {
        await connectAndJoin(payload);
      } catch {
        // retry automático: conexão nova = novo sorteio de rota (resolve o
        // clássico IPv6 ruim/rádio dormindo do celular)
        toast("Conexão demorando — tentando de novo…");
        try {
          await connectAndJoin(payload);
        } catch (e2) {
          toast((e2 as Error).message);
        }
      } finally {
        setBusy(false);
      }
    },
    [connectAndJoin, toast]
  );

  const enter = useCallback(
    async (create: boolean) => {
      if (create) {
        if (createKind === "public") {
          if (pubPass.trim().length < 4) {
            toast("A senha da sala pública precisa de pelo menos 4 caracteres.");
            return;
          }
          await runJoin({
            create: true,
            code: "",
            kind: "public",
            name: pubName.trim(),
            customCode: pubCode.trim() || undefined,
            password: pubPass,
          });
        } else {
          await runJoin({ create: true, code: "" });
        }
        return;
      }
      const code = codeInput.trim().toUpperCase();
      if (code.length < 4) {
        toast("Código inválido.");
        return;
      }
      pendingJoinRef.current = {
        code,
        name: publicRooms.find((r) => r.code === code)?.name ?? code,
      };
      await runJoin({ create: false, code, token: getToken(code) ?? undefined });
    },
    [codeInput, createKind, pubName, pubCode, pubPass, publicRooms, runJoin, toast]
  );

  // entrar numa sala pública a partir do card
  const joinPublicRoom = useCallback(
    (r: PublicRoomInfo) => {
      pendingJoinRef.current = { code: r.code, name: r.name };
      const token = getToken(r.code);
      if (!token) {
        setPassModal({ code: r.code, name: r.name });
        return;
      }
      void runJoin({ create: false, code: r.code, token });
    },
    [runJoin]
  );

  const submitPassword = useCallback(() => {
    const pm = passModal;
    if (!pm || passInput.length < 1) return;
    pendingJoinRef.current = pm;
    setPassModal(null);
    const pass = passInput;
    setPassInput("");
    void runJoin({ create: false, code: pm.code, password: pass });
  }, [passModal, passInput, runJoin]);

  useEffect(() => {
    const bye = () => sigRef.current?.send({ type: "leave" });
    window.addEventListener("beforeunload", bye);
    return () => window.removeEventListener("beforeunload", bye);
  }, []);

  // ---------------------------------------------------------------- moderação
  const mod = useCallback((action: string, target?: string) => {
    sigRef.current?.send({ type: "mod", action, target });
  }, []);

  // ---------------------------------------------------------------- controles de mídia
  const toggleMic = useCallback(async () => {
    try {
      await local.toggleMic();
    } catch {
      toast("Permissão do microfone negada. Libere no cadeado da barra de endereço.");
    }
    sendState();
  }, [local, sendState, toast]);

  const toggleCam = useCallback(async () => {
    try {
      await local.toggleCam();
    } catch {
      toast("Permissão da câmera negada. Libere no cadeado da barra de endereço.");
    }
    sendState();
  }, [local, sendState, toast]);

  const toggleScreen = useCallback(async () => {
    if (local.screenOn) {
      local.stopScreen();
      sendState();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast(
        isMobile()
          ? "Celular não transmite tela: Chrome/Safari mobile não têm essa API (limitação deles, não do app). Pelo celular você assiste, fala e usa a câmera — para transmitir a tela, use um PC."
          : "Este navegador bloqueou a captura porque a página não está em HTTPS. Veja a seção HTTPS do guia."
      );
      return;
    }
    try {
      const surface = await local.startScreen();
      local.onScreenEnded = () => {
        sendState();
        toast("Compartilhamento encerrado");
      };
      sendState();
      if (!local.screenHasAudio) {
        toast("Compartilhando SEM áudio. Para som: tela inteira ou aba, marcando “Compartilhar áudio”.");
      } else if (surface === "monitor" && partsRef.current.length > 0) {
        toast(
          "O som do ResenhaCast é removido da captura automaticamente. Áudio de outros apps (ex.: Discord) vai junto — para som 100% limpo, compartilhe uma ABA."
        );
      }
    } catch (e) {
      const err = e as Error;
      if (err.name !== "NotAllowedError") toast("Não consegui capturar a tela: " + err.message);
    }
  }, [local, sendState, toast]);

  const toggleScreenAudio = useCallback(() => {
    local.setScreenAudio(!local.screenAudioOn);
    bumpRemote();
  }, [local, bumpRemote]);

  // ---------------------------------------------------------------- chat & reações
  const sendChat = useCallback(() => {
    const text = chatInput.trim();
    if (!text || !sigRef.current) return;
    sigRef.current.send({ type: "chat", text });
    setChat((c) => [
      ...c.slice(-199),
      { id: ++seq, name: profile.name, avatar: profile.avatar, text, ts: Date.now(), self: true },
    ]);
    setChatInput("");
  }, [chatInput, profile]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.length, chatOpen]);

  const sendReaction = useCallback((emoji: string) => {
    const now = Date.now();
    if (now - lastReactionRef.current < 600) return;
    lastReactionRef.current = now;
    sigRef.current?.send({ type: "reaction", emoji });
    const r: FloatingReaction = { id: ++seq, emoji, name: "você", x: 15 + Math.random() * 70 };
    setReactions((rs) => [...rs.slice(-11), r]);
    window.setTimeout(() => setReactions((rs) => rs.filter((x) => x.id !== r.id)), 2600);
    setPickerOpen(false);
  }, []);

  // ---------------------------------------------------------------- devices
  const changeQuality = useCallback(
    (q: Quality) => {
      local.setQuality(q);
      bumpRemote();
      if (local.screenOn) {
        local.stopScreen();
        sendState();
        toast(`Qualidade ${QUALITIES[q].label} salva — compartilhe a tela de novo para aplicar.`);
      } else {
        toast(`Tela será transmitida em ${QUALITIES[q].label}.`);
      }
    },
    [local, bumpRemote, sendState, toast]
  );

  const openSettings = useCallback(async () => {
    setSettingsOpen(true);
    try {
      setDevices(await local.listDevices());
    } catch {
      /* labels aparecem depois de dar permissão */
    }
  }, [local]);

  // ---------------------------------------------------------------- RTT
  useEffect(() => {
    if (view !== "room") return;
    const iv = window.setInterval(async () => {
      const pm = pmRef.current;
      if (!pm) return;
      const out: Record<string, number> = {};
      for (const p of partsRef.current) {
        const r = await pm.measureRtt(p.id);
        if (r != null) out[p.id] = r;
      }
      setRtts(out);
    }, 5000);
    return () => window.clearInterval(iv);
  }, [view]);

  useEffect(() => {
    if (view === "room" && roomCode) setRecents(touchRecent(roomCode, parts.length + 1));
  }, [view, roomCode, parts.length]);

  // ---------------------------------------------------------------- copiar
  const copy = useCallback(async (text: string, kind: "code" | "invite") => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(kind);
    window.setTimeout(() => setCopied(""), 1500);
  }, []);

  const inviteUrl = `${location.origin}${location.pathname}?s=${roomCode}`;

  // ---------------------------------------------------------------- tiles
  const tiles = useMemo<Tile[]>(() => {
    const pm = pmRef.current;
    const list: Tile[] = [];
    if (myState.screen && local.screenStream) {
      list.push({
        key: "self-screen",
        peerId: myId,
        kind: "screen",
        name: profile.name,
        avatar: profile.avatar,
        role: myRole,
        isSelf: true,
        stream: local.screenStream,
        hasVideo: true,
        micOn: myState.mic,
        sharing: true,
      });
    }
    for (const p of parts) {
      if (p.screen) {
        const s = pm?.getScreenStream(p.id) ?? null;
        list.push({
          key: `${p.id}-screen`,
          peerId: p.id,
          kind: "screen",
          name: p.name,
          avatar: p.avatar,
          role: p.role,
          isSelf: false,
          stream: s,
          hasVideo: !!s && s.getVideoTracks().some((t) => t.readyState === "live"),
          micOn: p.mic,
          sharing: true,
        });
      }
    }
    list.push({
      key: "self-cam",
      peerId: myId,
      kind: "cam",
      name: `${profile.name} (você)`,
      avatar: profile.avatar,
      role: myRole,
      isSelf: true,
      stream: local.mediaStream,
      hasVideo: myState.cam,
      micOn: myState.mic,
      sharing: myState.screen,
    });
    for (const p of parts) {
      const s = pm?.getCamStream(p.id) ?? null;
      list.push({
        key: `${p.id}-cam`,
        peerId: p.id,
        kind: "cam",
        name: p.name,
        avatar: p.avatar,
        role: p.role,
        isSelf: false,
        stream: s,
        hasVideo: p.cam && !!s && s.getVideoTracks().some((t) => t.readyState === "live"),
        micOn: p.mic,
        sharing: p.screen,
      });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parts, myState, myId, myRole, profile, remoteTickV, local]);

  // Ordem GLOBAL escolhida pelo usuário — vale para grade, foco, cinema e strip.
  // Reordenar só muda posição visual (mesmos elementos React por key → mídia intacta).
  const orderedTiles = useMemo(() => {
    if (tileOrder.length === 0) return tiles;
    const idx = new Map(tileOrder.map((k, i) => [k, i]));
    return [...tiles].sort((a, b) => {
      const ia = idx.get(a.key) ?? 10_000 + tiles.indexOf(a);
      const ib = idx.get(b.key) ?? 10_000 + tiles.indexOf(b);
      return ia - ib;
    });
  }, [tiles, tileOrder]);

  const moveTile = useCallback(
    (src: string, dst: string) => {
      if (src === dst) return;
      const keys = orderedTiles.map((t) => t.key);
      const from = keys.indexOf(src);
      const to = keys.indexOf(dst);
      if (from < 0 || to < 0) return;
      keys.splice(from, 1);
      keys.splice(to, 0, src);
      setTileOrder(keys);
    },
    [orderedTiles]
  );

  useEffect(() => {
    const keys = tiles.filter((t) => t.kind === "screen").map((t) => t.key);
    const added = keys.find((k) => !prevScreensRef.current.includes(k));
    prevScreensRef.current = keys;
    if (added && !added.startsWith("self") && layout === "grade" && !focusKey) {
      setFocusKey(added);
      setLayout("cinema");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tiles]);

  useEffect(() => {
    if (focusKey && !tiles.some((t) => t.key === focusKey)) setFocusKey(null);
  }, [tiles, focusKey]);

  const focused = useMemo(() => {
    if (layout === "grade") return null;
    return (
      orderedTiles.find((t) => t.key === focusKey) ??
      orderedTiles.find((t) => t.kind === "screen") ??
      orderedTiles[0] ??
      null
    );
  }, [orderedTiles, focusKey, layout]);

  const focusTile = useCallback(
    (key: string) => {
      setFocusKey(key);
      if (layout === "grade") setLayout("cinema");
    },
    [layout]
  );

  // MODO IMERSIVO (mobile): assistindo tela em foco/cinema, topbar e controles
  // somem após 3,5s; tocar no palco traz de volta.
  const pokeUi = useCallback(() => {
    setUiHidden(false);
    if (uiTimerRef.current != null) window.clearTimeout(uiTimerRef.current);
    if (isMobile() && view === "room" && layout !== "grade" && focused?.kind === "screen") {
      uiTimerRef.current = window.setTimeout(() => setUiHidden(true), 3500);
    }
  }, [view, layout, focused]);

  useEffect(() => {
    pokeUi();
    return () => {
      if (uiTimerRef.current != null) window.clearTimeout(uiTimerRef.current);
    };
  }, [pokeUi]);

  // ---------------------------------------------------------------- atalhos
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (view !== "room") return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const k = e.key.toLowerCase();
      if (k === "m") void toggleMic();
      else if (k === "v") void toggleCam();
      else if (k === "c") setChatOpen((o) => !o);
      else if (k === "p") setPanelOpen((o) => !o);
      else if (k === "f") void stageRef.current?.requestFullscreen?.().catch(() => {});
      else if (k === "escape") {
        setLayout("grade");
        setFocusKey(null);
        setPanelOpen(false);
        setChatOpen(false);
        setSettingsOpen(false);
        setPickerOpen(false);
        setUserPopup(null);
        setArmedKey(null);
        setQMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, toggleMic, toggleCam]);

  // ---------------------------------------------------------------- áudio remoto
  const audioEntries = useMemo(() => {
    const pm = pmRef.current;
    const out: { key: string; peerId: string; kind: "voice" | "screen"; stream: MediaStream }[] = [];
    for (const p of parts) {
      const media = pm?.getMicStream(p.id);
      if (media && media.getAudioTracks().length > 0)
        out.push({ key: `${p.id}-voice`, peerId: p.id, kind: "voice", stream: media });
      if (p.screen) {
        const scr = pm?.getScreenAudioStream(p.id);
        if (scr && scr.getAudioTracks().length > 0)
          out.push({ key: `${p.id}-screenaudio`, peerId: p.id, kind: "screen", stream: scr });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parts, remoteTickV]);

  // quem está falando: vem direto do SFU (ActiveSpeakersChanged) via local.onspeakers

  const peerHasScreenAudio = useCallback(
    (id: string) => audioEntries.some((a) => a.peerId === id && a.kind === "screen"),
    [audioEntries]
  );

  const unlockAudio = useCallback(() => {
    document.querySelectorAll("audio").forEach((a) => void a.play().catch(() => {}));
    setNeedUnlock(false);
  }, []);
  const onBlocked = useCallback(() => setNeedUnlock(true), []);

  const openUserPopup = useCallback((id: string, x: number, y: number) => {
    setUserPopup({ id, x, y });
  }, []);

  // ---------------------------------------------------------------- tile render
  const renderTile = (t: Tile, big: boolean) => {
    const isSpeaking = t.kind === "cam" && speaking.has(t.peerId);
    return (
      <div
        key={t.key}
        className={`tile ${big ? "tile-big" : ""} ${t.kind === "screen" ? "tile-screen" : ""} ${
          isSpeaking && t.hasVideo ? "tile-speaking" : ""
        } ${dragKey === t.key ? "tile-dragging" : ""} ${dropKey === t.key ? "tile-drop" : ""} ${
          armedKey === t.key ? "tile-armed" : ""
        }`}
        draggable={!big}
        onDragStart={(e) => {
          dragKeyRef.current = t.key;
          setDragKey(t.key);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (dropKey !== t.key) setDropKey(t.key);
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (dragKeyRef.current) moveTile(dragKeyRef.current, t.key);
          dragKeyRef.current = null;
          setDragKey(null);
          setDropKey(null);
          justDraggedRef.current = true;
          window.setTimeout(() => (justDraggedRef.current = false), 150);
        }}
        onDragEnd={() => {
          dragKeyRef.current = null;
          setDragKey(null);
          setDropKey(null);
          justDraggedRef.current = true;
          window.setTimeout(() => (justDraggedRef.current = false), 150);
        }}
        onTouchStart={() => {
          // long-press (mobile): arma o tile para reposicionar com um toque
          longPressRef.current = window.setTimeout(() => {
            setArmedKey(t.key);
            if (navigator.vibrate) navigator.vibrate(25);
            toast("Toque no lugar para onde quer mover este card");
          }, 500);
        }}
        onTouchMove={() => {
          if (longPressRef.current != null) window.clearTimeout(longPressRef.current);
        }}
        onTouchEnd={() => {
          if (longPressRef.current != null) window.clearTimeout(longPressRef.current);
        }}
        onClick={() => {
          if (justDraggedRef.current) return;
          if (armedKey) {
            if (armedKey !== t.key) moveTile(armedKey, t.key);
            setArmedKey(null);
            return;
          }
          if (big) {
            setLayout("grade");
            setFocusKey(null);
          } else focusTile(t.key);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          openUserPopup(t.peerId, e.clientX, e.clientY);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          void (e.currentTarget as HTMLElement).requestFullscreen?.().catch(() => {});
        }}
      >
        {t.hasVideo && t.stream ? (
          <MediaVideo
            stream={t.stream}
            mirror={t.isSelf && t.kind === "cam"}
            fit={t.kind === "screen" ? "contain" : "cover"}
          />
        ) : (
          <div className="tile-empty">
            <Avatar avatar={t.avatar} size={big ? 128 : 92} speaking={isSpeaking} />
            <span className="tile-empty-name">
              {t.name} <RoleBadge role={t.role} />
            </span>
            <span className="tile-empty-status">
              <span className={t.micOn ? "st-on" : "st-off"}>
                {t.micOn ? <IcMic size={15} /> : <IcMicOff size={15} />}
              </span>
              {t.sharing && (
                <span className="st-on" title="Compartilhando tela">
                  <IcScreen size={15} />
                </span>
              )}
            </span>
          </div>
        )}

        {t.hasVideo && t.stream && (
          <div className="tile-label">
            <span className="tile-name">{t.name}</span>
            <RoleBadge role={t.role} />
            {t.kind === "screen" && <span className="tile-tag">tela</span>}
            {t.kind === "cam" && !t.micOn && (
              <span className="tile-mute">
                <IcMicOff size={11} />
              </span>
            )}
          </div>
        )}

        {t.kind === "cam" && t.sharing && <span className="live-tag tile-live">AO VIVO</span>}

        <div className="tile-actions" onClick={(e) => e.stopPropagation()}>
          <button
            className="tile-btn"
            title="Opções do usuário"
            onClick={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              openUserPopup(t.peerId, r.left, r.bottom + 6);
            }}
          >
            <IcVolume size={15} />
          </button>
          {!big && (
            <button className="tile-btn" title="Destacar" onClick={() => focusTile(t.key)}>
              <IcPin size={15} />
            </button>
          )}
          <button
            className="tile-btn"
            title="Tela cheia"
            onClick={(e) => {
              const tileEl = (e.currentTarget as HTMLElement).closest(".tile") as HTMLElement | null;
              void tileEl?.requestFullscreen?.().catch(() => {});
            }}
          >
            <IcExpand size={15} />
          </button>
        </div>
      </div>
    );
  };

  const partCount = parts.length + 1;
  const thumbs = focused ? orderedTiles.filter((t) => t.key !== focused.key) : [];
  const canModerate = myRole === "host" || myRole === "cohost";

  // ---------------------------------------------------------------- popup de usuário
  const popupTarget = useMemo(() => {
    if (!userPopup) return null;
    if (userPopup.id === myId)
      return {
        id: myId,
        name: profile.name,
        avatar: profile.avatar,
        role: myRole,
        mic: myState.mic,
        screen: myState.screen,
        self: true,
      };
    const p = parts.find((x) => x.id === userPopup.id);
    if (!p) return null;
    return { id: p.id, name: p.name, avatar: p.avatar, role: p.role, mic: p.mic, screen: p.screen, self: false };
  }, [userPopup, myId, profile, myRole, myState, parts]);

  // ================================================================ LOBBY
  if (view === "lobby") {
    return (
      <div className="app">
        <div className="corner-theme">
          <ThemeSelector theme={theme} onChange={setTheme} />
        </div>
        <main className="hero fade-in">
          <div className="brand">
            <span className="brand-dot" />
            RESENHACAST
          </div>
          <p className="tagline">Compartilha e resenha.</p>

          <div className="lobby-wrap">
            <div className="lobby-card">
              <input
                className="field code-field"
                value={codeInput}
                maxLength={6}
                placeholder="CÓDIGO DA SALA"
                onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && codeInput.length === 6 && enter(false)}
              />
              <input
                className="field"
                value={profile.name}
                maxLength={24}
                placeholder="Seu nome"
                onChange={(e) => updateProfile({ ...profile, name: e.target.value })}
              />

              <div className="lobby-avatar">
                <Avatar avatar={profile.avatar} size={76} />
                <div className="lobby-avatar-btns">
                  <button className="chip" onClick={() => fileRef.current?.click()}>
                    <IcPhoto size={14} /> Enviar foto
                  </button>
                  <button
                    className="chip"
                    onClick={() =>
                      updateProfile({ name: profile.name || randomName(), avatar: randomAvatar() })
                    }
                  >
                    <IcDice size={14} /> Sortear
                  </button>
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => void pickAvatarFile(e.target.files?.[0])}
                />
              </div>

              {myState.cam && (
                <div className="lobby-preview">
                  <MediaVideo stream={local.mediaStream} mirror fit="cover" />
                </div>
              )}

              <div className="lobby-toggles">
                <button className={`chip ${myState.mic ? "chip-on" : ""}`} onClick={toggleMic}>
                  {myState.mic ? <IcMic size={14} /> : <IcMicOff size={14} />}
                  {myState.mic ? "Mic ligado" : "Mic desligado"}
                </button>
                <button className={`chip ${myState.cam ? "chip-on" : ""}`} onClick={toggleCam}>
                  {myState.cam ? <IcCam size={14} /> : <IcCamOff size={14} />}
                  {myState.cam ? "Câmera ligada" : "Câmera desligada"}
                </button>
              </div>

              <div className="kind-toggle">
                <button
                  className={`kind-btn ${createKind === "private" ? "on" : ""}`}
                  onClick={() => setCreateKind("private")}
                >
                  🔒 Privada
                </button>
                <button
                  className={`kind-btn ${createKind === "public" ? "on" : ""}`}
                  onClick={() => setCreateKind("public")}
                >
                  🌐 Pública
                </button>
              </div>

              {createKind === "public" && (
                <>
                  <input
                    className="field"
                    value={pubName}
                    maxLength={32}
                    placeholder="Nome da sala pública"
                    onChange={(e) => setPubName(e.target.value)}
                  />
                  <input
                    className="field"
                    value={pubCode}
                    maxLength={12}
                    placeholder="Código personalizado (opcional)"
                    onChange={(e) => setPubCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                  />
                  <input
                    className="field"
                    type="password"
                    value={pubPass}
                    maxLength={64}
                    placeholder="Senha da sala (mín. 4)"
                    onChange={(e) => setPubPass(e.target.value)}
                  />
                  <p className="kind-hint">
                    Aparece na lista pública, dura 24h e pede senha na primeira entrada.
                  </p>
                </>
              )}

              <div className="lobby-actions">
                <button
                  className="btn btn-primary"
                  disabled={busy || codeInput.length < 4}
                  onClick={() => enter(false)}
                >
                  {busy ? "ENTRANDO…" : "ENTRAR"}
                </button>
                <button className="btn btn-ghost" disabled={busy} onClick={() => enter(true)}>
                  {createKind === "public" ? "CRIAR SALA PÚBLICA" : "CRIAR SALA NOVA"}
                </button>
              </div>
            </div>

            {recents.length > 0 && (
              <div className="recents">
                <div className="recents-head">
                  <span>SESSÕES RECENTES</span>
                  <button className="link" onClick={() => setRecents(clearRecents())}>
                    limpar
                  </button>
                </div>
                {recents.map((r, i) => (
                  <div key={r.code} className="recent-item">
                    <button className="recent-main" onClick={() => setCodeInput(r.code)}>
                      <span className={`dot ${i === 0 ? "dot-ok" : "dot-warn"}`} />
                      <span className="recent-code"># {r.code}</span>
                      <span className="recent-meta">
                        {timeAgo(r.ts)}
                        {r.count > 1 ? ` • ${r.count} pessoas` : ""}
                      </span>
                    </button>
                    <button className="recent-x" title="Remover" onClick={() => setRecents(removeRecent(r.code))}>
                      <IcClose size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {publicRooms.length > 0 && (
            <div className="pubrooms">
              <div className="recents-head pub-head">
                <span>
                  <IcUsers size={12} /> SALAS PÚBLICAS
                </span>
                {publicRooms.length > 3 && (
                  <input
                    className="pub-search"
                    placeholder="Procurar sala…"
                    value={roomSearch}
                    onChange={(e) => setRoomSearch(e.target.value)}
                  />
                )}
              </div>
              <div className="pub-grid">
                {publicRooms
                  .filter(
                    (r) =>
                      !roomSearch ||
                      r.name.toLowerCase().includes(roomSearch.toLowerCase()) ||
                      r.code.toLowerCase().includes(roomSearch.toLowerCase())
                  )
                  .sort(
                    (a, b) =>
                      b.count - a.count || b.createdAt - a.createdAt || b.expiresAt - a.expiresAt
                  )
                  .map((r) => (
                    <div
                      key={r.code}
                      className="pubcard"
                      onClick={() => setPubDetail(r)}
                      title="Ver detalhes da sala"
                    >
                      <div className="pubcard-top">
                        <span className="pubcard-name" title={r.name}>
                          {r.name}
                        </span>
                        <span className="pubcard-code"># {r.code}</span>
                      </div>
                      <div className="pubcard-people">
                        {r.participants.slice(0, 5).map((p, i) => (
                          <span
                            key={i}
                            className="pub-av"
                            title={`${p.name}${
                              p.role === "host" ? " · HOST" : p.role === "cohost" ? " · CO-HOST" : ""
                            }${p.screen ? " · AO VIVO" : ""}${p.speaking ? " · falando" : ""}`}
                          >
                            <Avatar avatar={p.avatar} size={30} speaking={p.speaking} />
                            {p.screen && <span className="pub-live-dot" />}
                            {p.role === "host" && (
                              <span className="pub-crown">
                                <IcCrown size={9} />
                              </span>
                            )}
                          </span>
                        ))}
                        {r.count > 5 && (
                          <span
                            className="pub-more"
                            title={r.participants.slice(5).map((p) => p.name).join(", ")}
                          >
                            +{r.count - 5}
                          </span>
                        )}
                        {r.count === 0 && <span className="pubcard-empty">vazia — seja o primeiro</span>}
                      </div>
                      <div className="pubcard-bottom">
                        <span className="pubcard-meta">
                          {r.count} online · expira em {timeLeft(r.expiresAt)}
                        </span>
                        <button
                          className="btn btn-primary btn-sm"
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            joinPublicRoom(r);
                          }}
                        >
                          ENTRAR
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          <p className="footnote">Sem conta. Sem cadastro. P2P direto entre vocês.</p>
        </main>

        {pubDetail && (
          <div className="modal-back" onClick={() => setPubDetail(null)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <div className="panel-head">
                <span>{pubDetail.name}</span>
                <button className="panel-close" onClick={() => setPubDetail(null)}>
                  <IcClose size={14} />
                </button>
              </div>
              <p className="pubcard-meta">
                # {pubDetail.code} · {pubDetail.count} online · expira em{" "}
                {timeLeft(pubDetail.expiresAt)}
              </p>
              <div className="pubdetail-list">
                {pubDetail.participants.length === 0 && (
                  <p className="chat-empty">Sala vazia — seja o primeiro a entrar.</p>
                )}
                {pubDetail.participants.map((p, i) => (
                  <div key={i} className="pubdetail-row">
                    <Avatar avatar={p.avatar} size={34} speaking={p.speaking} />
                    <span className="pubdetail-name">{p.name}</span>
                    <span className="pubdetail-tags">
                      <RoleBadge role={p.role} />
                      {p.screen && <span className="live-tag">AO VIVO</span>}
                    </span>
                  </div>
                ))}
                {pubDetail.count > pubDetail.participants.length && (
                  <p className="pubcard-meta">
                    +{pubDetail.count - pubDetail.participants.length} pessoas
                  </p>
                )}
              </div>
              <button
                className="btn btn-primary"
                disabled={busy}
                onClick={() => {
                  const r = pubDetail;
                  setPubDetail(null);
                  joinPublicRoom(r);
                }}
              >
                {getToken(pubDetail.code) ? "ENTRAR" : "ENTRAR NA SALA"}
              </button>
            </div>
          </div>
        )}

        {passModal && (
          <div className="modal-back" onClick={() => setPassModal(null)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <div className="panel-head">
                <span>Entrar na sala</span>
                <button className="panel-close" onClick={() => setPassModal(null)}>
                  <IcClose size={14} />
                </button>
              </div>
              <p className="confirm-text">
                <b>{passModal.name}</b> pede senha na primeira entrada.
              </p>
              <input
                className="field"
                type="password"
                autoFocus
                placeholder="Senha da sala"
                value={passInput}
                onChange={(e) => setPassInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submitPassword()}
              />
              <div className="confirm-actions">
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setPassModal(null);
                    setPassInput("");
                  }}
                >
                  Cancelar
                </button>
                <button className="btn btn-primary btn-sm" disabled={!passInput} onClick={submitPassword}>
                  Entrar
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="toasts">
          {toasts.map((t) => (
            <div key={t.id} className="toast">
              {t.text}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ================================================================ SALA
  return (
    <div className={`app ${uiHidden ? "ui-hidden" : ""}`}>
      <header className="topbar">
        <button className="chip" onClick={() => copy(roomCode, "code")} title="Copiar código">
          <IcCopy size={13} />
          {copied === "code" ? "copiado ✓" : roomCode}
        </button>
        <button className="chip" onClick={() => copy(inviteUrl, "invite")} title="Copiar link de convite">
          <IcLink size={13} />
          {copied === "invite" ? "✓" : ""}
        </button>

        <div className="layouts">
          <button className={`layout-btn ${layout === "grade" ? "on" : ""}`} onClick={() => setLayout("grade")} title="Grade">
            <IcGrid size={15} />
          </button>
          <button className={`layout-btn ${layout === "foco" ? "on" : ""}`} onClick={() => setLayout("foco")} title="Foco">
            <IcFoco size={15} />
          </button>
          <button className={`layout-btn ${layout === "cinema" ? "on" : ""}`} onClick={() => setLayout("cinema")} title="Cinema">
            <IcCinema size={15} />
          </button>
        </div>

        <span className="topbar-title">ResenhaCast</span>
        {roomMeta.kind === "public" && (
          <span className="chip chip-static" title={roomMeta.name}>
            🌐 {roomMeta.name.slice(0, 16)}
            {roomMeta.name.length > 16 ? "…" : ""} · {timeLeft(roomMeta.expiresAt)}
          </span>
        )}
        <span className="chip chip-static">
          <span className={`dot ${reconnecting ? "dot-warn" : "dot-ok"}`} />
          {reconnecting ? "reconectando…" : partCount}
        </span>
        {needUnlock && (
          <button className="chip chip-attn" onClick={unlockAudio}>
            <IcVolume size={13} /> Ativar áudio
          </button>
        )}
      </header>

      <main className="room">
        <section className="stage" ref={stageRef} onTouchStart={pokeUi}>
          {layout === "grade" || !focused ? (
            <div className={`grid grid-${Math.min(orderedTiles.length, 6)}`}>
              {orderedTiles.map((t) => renderTile(t, false))}
            </div>
          ) : layout === "foco" ? (
            <div className="foco-layout">
              <div className="focus-main">{renderTile(focused, true)}</div>
              <div className="side-strip">
                {thumbs.map((t) => renderTile(t, false))}
                <button className="strip-grid-btn" onClick={() => setLayout("grade")} title="Grade">
                  <IcGrid size={16} />
                </button>
              </div>
            </div>
          ) : (
            <div className="focus-layout">
              <div className="focus-main">{renderTile(focused, true)}</div>
              <div className="strip">
                {thumbs.map((t) => renderTile(t, false))}
                <button className="strip-grid-btn" onClick={() => setLayout("grade")} title="Grade">
                  <IcGrid size={16} />
                </button>
              </div>
            </div>
          )}

          <div className="reactions-layer">
            {reactions.map((r) => (
              <span key={r.id} className="reaction-float" style={{ left: `${r.x}%` }}>
                {r.emoji}
                <em>{r.name}</em>
              </span>
            ))}
          </div>
        </section>

        {chatOpen && <div className="panel-backdrop" onClick={() => setChatOpen(false)} />}
        {chatOpen && (
          <aside className="panel slide-in">
            <div className="panel-head">
              <span>Chat</span>
              <button className="panel-close" onClick={() => setChatOpen(false)}>
                <IcClose size={14} />
              </button>
            </div>
            <div className="chat-list">
              {chat.length === 0 && <p className="chat-empty">Nenhuma mensagem ainda. Solta a resenha.</p>}
              {chat.map((m) => (
                <div key={m.id} className={`chat-msg ${m.self ? "chat-self" : ""}`}>
                  <Avatar avatar={m.avatar} size={28} />
                  <div className="chat-body">
                    <div className="chat-meta">
                      <span className="chat-name">{m.self ? "Você" : m.name}</span>
                      <span className="chat-time">
                        {new Date(m.ts).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                    <div className="chat-text">{m.text}</div>
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <div className="chat-input-row">
              <textarea
                className="chat-input"
                rows={1}
                placeholder="Escrever mensagem…"
                value={chatInput}
                maxLength={500}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendChat();
                  }
                }}
              />
              <button className="chat-send" onClick={sendChat} disabled={!chatInput.trim()} title="Enviar">
                <IcSend size={16} />
              </button>
            </div>
          </aside>
        )}

        {panelOpen && <div className="panel-backdrop" onClick={() => setPanelOpen(false)} />}
        {panelOpen && (
          <aside className="panel slide-in">
            <div className="panel-head">
              <span>Pessoas — {partCount}</span>
              <button className="panel-close" onClick={() => setPanelOpen(false)}>
                <IcClose size={14} />
              </button>
            </div>
            <div className="panel-list">
              {[
                {
                  id: myId,
                  name: profile.name,
                  avatar: profile.avatar,
                  role: myRole,
                  mic: myState.mic,
                  cam: myState.cam,
                  screen: myState.screen,
                  self: true,
                },
                ...parts.map((p) => ({
                  id: p.id,
                  name: p.name,
                  avatar: p.avatar,
                  role: p.role,
                  mic: p.mic,
                  cam: p.cam,
                  screen: p.screen,
                  self: false,
                })),
              ].map((p) => {
                const conn = p.self
                  ? ("connected" as RTCPeerConnectionState)
                  : pmRef.current?.getState(p.id) ?? ("new" as RTCPeerConnectionState);
                return (
                  <div key={p.id} className={`member-wrap ${p.screen ? "member-sharing" : ""}`}>
                    <button
                      className="member"
                      onClick={(e) => openUserPopup(p.id, e.clientX, e.clientY)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        openUserPopup(p.id, e.clientX, e.clientY);
                      }}
                    >
                      <Avatar avatar={p.avatar} size={38} speaking={speaking.has(p.id)} />
                      <div className="member-info">
                        <span className="member-name">
                          {p.name}
                          {p.self && <em> · você</em>}
                          <RoleBadge role={p.role} />
                        </span>
                        {p.screen && <span className="live-tag">AO VIVO</span>}
                      </div>
                      <div className="member-icons">
                        <span className={p.mic ? "icon-on" : "icon-off"}>
                          {p.mic ? <IcMic size={14} /> : <IcMicOff size={14} />}
                        </span>
                        <span className={p.cam ? "icon-on" : "icon-off"}>
                          {p.cam ? <IcCam size={14} /> : <IcCamOff size={14} />}
                        </span>
                        {!p.self && (
                          <span
                            className={`dot ${
                              conn === "connected"
                                ? "dot-ok"
                                : conn === "failed" || conn === "disconnected"
                                ? "dot-bad"
                                : "dot-warn"
                            }`}
                            title={`Conexão: ${conn}${rtts[p.id] != null ? ` · ${rtts[p.id]} ms` : ""}`}
                          />
                        )}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>
        )}
      </main>

      <footer className="controls">
        <button className={`ctrl ${myState.mic ? "" : "ctrl-off"}`} onClick={toggleMic} title="Microfone (M)">
          {myState.mic ? <IcMic /> : <IcMicOff />}
        </button>
        <button className={`ctrl ${myState.cam ? "" : "ctrl-off"}`} onClick={toggleCam} title="Webcam (V)">
          {myState.cam ? <IcCam /> : <IcCamOff />}
        </button>
        <div className="picker-wrap">
          {qMenuOpen && (
            <div className="qmenu">
              <span className="qmenu-title">Qualidade da tela</span>
              {(Object.keys(QUALITIES) as Quality[]).map((q) => (
                <button
                  key={q}
                  className={`qmenu-item ${local.quality === q ? "on" : ""}`}
                  onClick={() => {
                    changeQuality(q);
                    setQMenuOpen(false);
                  }}
                >
                  {QUALITIES[q].label}
                  <em>~{Math.round(QUALITIES[q].maxBitrate / 1_000_000)} Mbps</em>
                </button>
              ))}
            </div>
          )}
          <button
            className={`ctrl ${myState.screen ? "ctrl-active" : ""}`}
            onClick={toggleScreen}
            title={myState.screen ? "Parar de compartilhar" : "Compartilhar tela"}
          >
            {myState.screen ? <IcScreenOff /> : <IcScreen />}
          </button>
          <button
            className={`ctrl ctrl-caret ${qMenuOpen ? "ctrl-active" : ""}`}
            onClick={() => setQMenuOpen((o) => !o)}
            title={`Qualidade da tela: ${QUALITIES[local.quality].label}`}
          >
            ▾
          </button>
        </div>
        {myState.screen && local.screenHasAudio && (
          <button
            className={`ctrl ctrl-sm ${local.screenAudioOn ? "" : "ctrl-off"}`}
            onClick={toggleScreenAudio}
            title="Som da minha tela"
          >
            <IcMusic size={16} />
          </button>
        )}
        <span className="ctrl-sep" />
        <div className="picker-wrap">
          {pickerOpen && (
            <div className="picker">
              {REACTIONS.map((e) => (
                <button key={e} className="picker-emoji" onClick={() => sendReaction(e)}>
                  {e}
                </button>
              ))}
            </div>
          )}
          <button className={`ctrl ${pickerOpen ? "ctrl-active" : ""}`} onClick={() => setPickerOpen((o) => !o)} title="Reagir">
            <IcReaction />
          </button>
        </div>
        <button
          className={`ctrl ${panelOpen ? "ctrl-active" : ""}`}
          onClick={() => {
            setPanelOpen((o) => !o);
            setChatOpen(false);
          }}
          title="Pessoas (P)"
        >
          <IcUsers />
          <span className="ctrl-badge">{partCount}</span>
        </button>
        <button
          className={`ctrl ${chatOpen ? "ctrl-active" : ""}`}
          onClick={() => {
            setChatOpen((o) => !o);
            setPanelOpen(false);
          }}
          title="Chat (C)"
        >
          <IcChat />
          {unread > 0 && <span className="ctrl-badge ctrl-badge-attn">{unread}</span>}
        </button>
        <button
          className={`ctrl ${audioMuted ? "ctrl-off" : ""}`}
          onClick={() => setAudioMuted((m) => !m)}
          title={audioMuted ? "Reativar áudio da sala" : "Silenciar tudo"}
        >
          {audioMuted ? <IcVolumeOff /> : <IcVolume />}
        </button>
        <input
          className="vol"
          type="range"
          min={0}
          max={100}
          value={masterVol}
          disabled={audioMuted}
          onChange={(e) => setMasterVol(Number(e.target.value))}
          title={`Volume geral: ${masterVol}%`}
        />
        <button className="ctrl" onClick={openSettings} title="Configurações">
          <IcSettings />
        </button>
        <button className="ctrl ctrl-danger" onClick={leave} title="Sair da sala">
          <IcLeave />
        </button>
      </footer>

      {settingsOpen && (
        <div className="modal-back" onClick={() => setSettingsOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <span>Configurações</span>
              <button className="panel-close" onClick={() => setSettingsOpen(false)}>
                <IcClose size={14} />
              </button>
            </div>
            <label className="modal-label">
              Tema
              <ThemeSelector theme={theme} onChange={setTheme} />
            </label>
            <label className="modal-label">
              Qualidade do compartilhamento de tela
              <select
                className="field"
                value={local.quality}
                onChange={(e) => changeQuality(e.target.value as Quality)}
              >
                {(Object.keys(QUALITIES) as Quality[]).map((q) => (
                  <option key={q} value={q}>
                    {QUALITIES[q].label} · ~{Math.round(QUALITIES[q].maxBitrate / 1_000_000)} Mbps
                  </option>
                ))}
              </select>
            </label>
            <label className="modal-label">
              Microfone
              <select
                className="field"
                value={local.micDeviceId ?? ""}
                onChange={(e) => void local.setMicDevice(e.target.value).catch(() => toast("Não consegui usar esse microfone."))}
              >
                <option value="" disabled>
                  {devices.mics.length ? "Escolher…" : "Ligue o mic para listar"}
                </option>
                {devices.mics.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="modal-label">
              Câmera
              <select
                className="field"
                value={local.camDeviceId ?? ""}
                onChange={(e) => void local.setCamDevice(e.target.value).catch(() => toast("Não consegui usar essa câmera."))}
              >
                <option value="" disabled>
                  {devices.cams.length ? "Escolher…" : "Ligue a câmera para listar"}
                </option>
                {devices.cams.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
            {myRole === "host" && roomMeta.kind === "public" && (
              <label className="modal-label">
                Alterar senha da sala pública
                <div className="pass-row">
                  <input
                    className="field"
                    type="password"
                    value={newPass}
                    maxLength={64}
                    placeholder="Nova senha (mín. 4)"
                    onChange={(e) => setNewPass(e.target.value)}
                  />
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      if (newPass.trim().length < 4) {
                        toast("A senha precisa de pelo menos 4 caracteres.");
                        return;
                      }
                      sigRef.current?.send({ type: "mod", action: "set-password", password: newPass });
                      setNewPass("");
                      toast("Senha alterada — autorizações antigas foram invalidadas.");
                    }}
                  >
                    Salvar
                  </button>
                </div>
              </label>
            )}
            {myRole === "host" && (
              <button
                className="btn btn-danger btn-sm"
                onClick={() => {
                  setSettingsOpen(false);
                  mod("end");
                }}
              >
                Encerrar sala para todos
              </button>
            )}
            <p className="modal-hint">
              Atalhos: <b>M</b> mic · <b>V</b> webcam · <b>C</b> chat · <b>P</b> pessoas · <b>F</b>{" "}
              tela cheia · <b>Esc</b> volta · botão direito num usuário = opções
            </p>
          </div>
        </div>
      )}

      {userPopup && popupTarget && (
        <UserPopup x={userPopup.x} y={userPopup.y} onClose={() => setUserPopup(null)}>
          <div className="up-head">
            <Avatar avatar={popupTarget.avatar} size={44} speaking={speaking.has(popupTarget.id)} />
            <div className="up-id">
              <span className="up-name">
                {popupTarget.name}
                {popupTarget.self && <em> · você</em>}
              </span>
              <span className="up-status">
                <RoleBadge role={popupTarget.role} />
                {popupTarget.screen && <span className="live-tag">AO VIVO</span>}
                {speaking.has(popupTarget.id) ? (
                  <span className="up-speaking">● falando</span>
                ) : popupTarget.mic ? (
                  "mic ligado"
                ) : (
                  "mic desligado"
                )}
              </span>
            </div>
          </div>

          {!popupTarget.self && (
            <VolumeDuo
              prefs={getPrefs(popupTarget.id)}
              hasScreenAudio={peerHasScreenAudio(popupTarget.id)}
              onChange={(patch) => patchPrefs(popupTarget.id, patch)}
            />
          )}

          <div className="up-actions">
            {popupTarget.screen && (
              <button
                className="chip"
                onClick={() => {
                  focusTile(popupTarget.self ? "self-screen" : `${popupTarget.id}-screen`);
                  setUserPopup(null);
                }}
              >
                <IcPin size={13} /> Focar tela
              </button>
            )}
            <button
              className="chip"
              onClick={() => {
                focusTile(popupTarget.self ? "self-cam" : `${popupTarget.id}-cam`);
                setUserPopup(null);
              }}
            >
              <IcCam size={13} /> Focar câmera
            </button>
          </div>

          {canModerate && !popupTarget.self && popupTarget.role !== "host" && (
            <div className="up-admin">
              <span className="up-admin-title">Moderação</span>
              <div className="up-actions">
                {popupTarget.mic ? (
                  <button className="chip" onClick={() => mod("mute", popupTarget.id)}>
                    <IcMicOff size={13} /> Mutar
                  </button>
                ) : (
                  <button className="chip" onClick={() => mod("unmute", popupTarget.id)}>
                    <IcMic size={13} /> Pedir voz
                  </button>
                )}
                {popupTarget.screen && (
                  <button className="chip" onClick={() => mod("stop-screen", popupTarget.id)}>
                    <IcStop size={13} /> Parar tela
                  </button>
                )}
                {myRole === "host" &&
                  (popupTarget.role === "cohost" ? (
                    <button className="chip" onClick={() => mod("uncohost", popupTarget.id)}>
                      <IcStar size={13} /> Tirar co-host
                    </button>
                  ) : (
                    <button className="chip" onClick={() => mod("cohost", popupTarget.id)}>
                      <IcStar size={13} /> Dar co-host
                    </button>
                  ))}
                <button
                  className="chip chip-danger"
                  onClick={() => {
                    setConfirmKick({ id: popupTarget.id, name: popupTarget.name });
                    setUserPopup(null);
                  }}
                >
                  <IcKick size={13} /> Remover
                </button>
              </div>
            </div>
          )}
        </UserPopup>
      )}

      {confirmKick && (
        <ConfirmDialog
          title="Remover usuário?"
          text={`Tem certeza que deseja remover ${confirmKick.name} da sala?`}
          confirmLabel="Remover"
          onCancel={() => setConfirmKick(null)}
          onConfirm={() => {
            mod("kick", confirmKick.id);
            setConfirmKick(null);
          }}
        />
      )}

      {audioEntries.map((a) => {
        const pref = getPrefs(a.peerId);
        const vol = (masterVol / 100) * ((a.kind === "voice" ? pref.voiceVol : pref.screenVol) / 100) * 100;
        const muted = audioMuted || (a.kind === "voice" ? pref.voiceMuted : pref.screenMuted);
        return <RemoteAudio key={a.key} stream={a.stream} volume={vol} muted={muted} onBlocked={onBlocked} />;
      })}

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
