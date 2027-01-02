/**
 * RESENHACAST v2 — servidor de signaling (mesh)
 *
 * O servidor NÃO transporta vídeo/áudio. Ele só:
 *  - cria/encontra salas
 *  - repassa SDP e ICE candidates entre os pares (mesh: todos ↔ todos)
 *  - mantém o estado de cada participante (nome, avatar, mic/cam/tela)
 *  - serve o frontend estático (build do Vite em ./public)
 *
 * v2: não existe mais "host" — todos são participantes iguais; qualquer um
 * pode transmitir tela/webcam/mic. A sala vive enquanto tiver alguém dentro.
 */
import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import { WebSocketServer, WebSocket, type RawData } from "ws";
import { AccessToken } from "livekit-server-sdk";
import { createCommunity } from "./community.js";
import { attachDiscordInternalApi } from "./discordInternalApi.js";
import { attachDiscordLauncherRoutes } from "./discordLauncher.js";
import { startDiscordBot } from "./discordBot.js";
import { decodeServerIcon, defaultInviteIconPng, injectInviteMeta } from "./inviteOg.js";

// v7: mídia via SFU (LiveKit na VPS). O signaling continua aqui; este servidor
// só emite tokens de acesso por sala. Sem essas variáveis, salas/chat seguem
// funcionando, mas sem áudio/vídeo.
const LK_URL = process.env.LIVEKIT_URL ?? "";
const LK_KEY = process.env.LIVEKIT_API_KEY ?? "";
const LK_SECRET = process.env.LIVEKIT_API_SECRET ?? "";

async function livekitToken(roomCode: string, peer: { id: string; profile: { name: string } }) {
  if (!LK_URL || !LK_KEY || !LK_SECRET) return "";
  const at = new AccessToken(LK_KEY, LK_SECRET, {
    identity: peer.id,
    name: peer.profile.name,
    ttl: "12h",
  });
  at.addGrant({ room: roomCode, roomJoin: true, canPublish: true, canSubscribe: true });
  return await at.toJwt();
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT || 3000);
const LOG_LEVEL = (process.env.LOG_LEVEL || "info") as "debug" | "info" | "error";

// ---------------------------------------------------------------- logging
const LEVELS = { debug: 0, info: 1, error: 2 } as const;
function log(level: keyof typeof LEVELS, msg: string) {
  if (LEVELS[level] < LEVELS[LOG_LEVEL]) return;
  const ts = new Date().toISOString().replace("T", " ").slice(0, 19);
  console.log(`${ts} ${level.toUpperCase().padEnd(5)} ${msg}`);
}

// ---------------------------------------------------------------- tipos
interface MediaState {
  mic: boolean;
  cam: boolean;
  screen: boolean;
}
type Role = "host" | "cohost" | "member";

interface Peer {
  id: string;
  ws: WebSocket;
  room?: string;
  alive: boolean;
  role: Role;
  profile: { name: string; avatar: string };
  state: MediaState;
  mediaStreamId: string;
  screenStreamId: string;
  chatTimes: number[];
  lastReaction: number;
  speaking: boolean;
}

const REACTION_EMOJIS = ["❤️", "😂", "🔥", "👏", "👍", "😮", "🎉", "💀", "🤣"];
interface Room {
  code: string;
  peers: Map<string, Peer>;
  createdAt: number;
  kind: "private" | "public";
  name: string;
  passwordHash: string; // sha256(senha + code) — nunca sai do servidor
  expiresAt: number; // públicas: createdAt + 24h
  tokens: Set<string>; // autorizações emitidas (invalidadas ao trocar senha/expirar)
}
const rooms = new Map<string, Room>();

const PUBLIC_TTL = 24 * 60 * 60 * 1000;

function hashPassword(password: string, code: string): string {
  return crypto.createHash("sha256").update(`${password}::${code}`).digest("hex");
}

function newToken(): string {
  return crypto.randomBytes(16).toString("hex");
}

// ---------------------------------------------------------------- lista pública (browse)
const browsers = new Set<WebSocket>();

function publicRoomsPayload() {
  const now = Date.now();
  return [...rooms.values()]
    .filter((r) => r.kind === "public" && r.expiresAt > now)
    .map((r) => ({
      code: r.code,
      name: r.name,
      count: r.peers.size,
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
      participants: [...r.peers.values()].slice(0, 8).map((p) => ({
        name: p.profile.name,
        avatar: p.profile.avatar,
        role: p.role,
        screen: p.state.screen,
        speaking: p.speaking,
      })),
    }));
}

let browseTimer: ReturnType<typeof setTimeout> | null = null;
function notifyBrowsers() {
  if (browseTimer) return; // coalesce: no máx. 1 broadcast a cada 300ms
  browseTimer = setTimeout(() => {
    browseTimer = null;
    const msg = JSON.stringify({ type: "public-rooms", rooms: publicRoomsPayload() });
    for (const ws of browsers) if (ws.readyState === WebSocket.OPEN) ws.send(msg);
  }, 300);
}

// Varredura de expiração (24h) — roda a cada minuto.
setInterval(() => {
  const now = Date.now();
  for (const room of [...rooms.values()]) {
    if (room.kind !== "public" || room.expiresAt > now) continue;
    log("info", `[${room.code}] sala pública expirou (24h)`);
    const everyone = [...room.peers.values()];
    rooms.delete(room.code);
    for (const p of everyone) {
      p.room = undefined;
      p.role = "member";
      send(p, { type: "room-ended" });
    }
    notifyBrowsers();
  }
}, 60_000);

// ---------------------------------------------------------------- sanitização
function sanitizeProfile(p: unknown): { name: string; avatar: string } {
  const obj = (p ?? {}) as { name?: unknown; avatar?: unknown };
  const name = String(obj.name ?? "").trim().slice(0, 24) || "Anônimo";
  let avatar = String(obj.avatar ?? "");
  // avatar: emoji curto OU imagem pequena em dataURL (o cliente redimensiona p/ 96px)
  const isDataImg = avatar.startsWith("data:image/") && avatar.length <= 60_000;
  const isEmoji = avatar.length > 0 && avatar.length <= 8 && !avatar.startsWith("data:");
  if (!isDataImg && !isEmoji) avatar = "👤";
  return { name, avatar };
}

function sanitizeState(s: unknown): MediaState {
  const obj = (s ?? {}) as Record<string, unknown>;
  return { mic: !!obj.mic, cam: !!obj.cam, screen: !!obj.screen };
}

function sanitizeStreamId(v: unknown): string {
  return String(v ?? "").slice(0, 80);
}

// Sem I, L, O, 0, 1 para evitar confusão ao ditar o código.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function newCode(): string {
  for (;;) {
    const bytes = crypto.randomBytes(6);
    let code = "";
    for (let i = 0; i < 6; i++) code += ALPHABET[bytes[i] % ALPHABET.length];
    if (!rooms.has(code)) return code;
  }
}

// ---------------------------------------------------------------- ICE config
interface RTCIceServerLike {
  urls: string;
  username?: string;
  credential?: string;
}
function buildIceServers(): RTCIceServerLike[] {
  const servers: RTCIceServerLike[] = [];
  const stun =
    process.env.STUN_URLS ||
    "stun:stun.l.google.com:19302,stun:stun.cloudflare.com:3478";
  for (const url of stun.split(",").map((s) => s.trim()).filter(Boolean)) {
    servers.push({ urls: url });
  }
  const { TURN_URL, TURN_USER, TURN_PASS } = process.env;
  if (TURN_URL && TURN_USER && TURN_PASS) {
    servers.push({ urls: TURN_URL, username: TURN_USER, credential: TURN_PASS });
    log("info", "TURN configurado: " + TURN_URL);
  }
  return servers;
}

// ---------------------------------------------------------------- HTTP + estático
const app = express();

const desktopReleasesDir = process.env.DESKTOP_RELEASES_DIR
  || path.join(path.dirname(process.env.DATABASE_PATH || path.join(__dirname, "..", "data", "resenhacast.sqlite")), "desktop-releases");

app.use("/desktop-updates", express.static(desktopReleasesDir, {
  maxAge: 0,
  setHeaders: (res) => { res.setHeader("Cache-Control", "no-cache"); },
}));

app.get("/api/desktop/download", (_req, res) => {
  try {
    if (!fs.existsSync(desktopReleasesDir)) {
      res.status(404).json({ error: "Instalador Windows ainda não disponível." });
      return;
    }
    let filename = "";
    const ymlPath = path.join(desktopReleasesDir, "latest.yml");
    if (fs.existsSync(ymlPath)) {
      const yml = fs.readFileSync(ymlPath, "utf8");
      const m = yml.match(/^path:\s*(.+)$/m);
      if (m) filename = path.basename(m[1].trim().replace(/^['"]|['"]$/g, ""));
    }
    if (!filename || !fs.existsSync(path.join(desktopReleasesDir, filename))) {
      const exes = fs.readdirSync(desktopReleasesDir)
        .filter((f) => /^ResenhaCast-Setup-.*\.exe$/i.test(f))
        .sort()
        .reverse();
      filename = exes[0] || "";
    }
    if (!filename) {
      res.status(404).json({ error: "Instalador Windows ainda não disponível." });
      return;
    }
    res.download(path.join(desktopReleasesDir, filename), filename);
  } catch {
    res.status(500).json({ error: "Falha ao localizar instalador." });
  }
});

const community = createCommunity(app);

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    ...community.stats(),
    uptimeSeconds: Math.round(process.uptime()),
    buildId: WEB_BUILD_ID,
  });
});

app.get("/config", (req, res) => {
  if (!community.authenticated(req)) { res.status(401).json({ error: 'Autenticação necessária.' }); return; }
  res.json({ iceServers: buildIceServers() });
});

const publicDir = path.join(__dirname, "..", "public");
const WEB_BUILD_ID = (() => {
  try {
    return crypto.createHash("sha256").update(fs.readFileSync(path.join(publicDir, "index.html"))).digest("hex").slice(0, 12);
  } catch {
    return String(Date.now());
  }
})();
const hashedAssetsDir = path.join(publicDir, "assets");
app.use(
  "/assets",
  express.static(hashedAssetsDir, {
    maxAge: "1y",
    immutable: true,
    setHeaders: (res, filePath) => {
      // Static unhashed brand assets can still refresh daily while hashed JS/CSS/WASM stay immutable
      if (filePath.includes(`${path.sep}resenhacast${path.sep}`)) {
        res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
      }
    },
  }),
);
app.use(
  express.static(publicDir, {
    maxAge: "1h",
    setHeaders: (res, filePath) => {
      if (filePath.endsWith("index.html")) {
        res.setHeader("Cache-Control", "no-cache");
      }
    },
  }),
);

function requestOrigin(req: express.Request): string {
  if (process.env.APP_ORIGIN) return process.env.APP_ORIGIN.replace(/\/+$/, "");
  const proto = (req.get("x-forwarded-proto") || req.protocol || "http").split(",")[0].trim();
  const host = (req.get("x-forwarded-host") || req.get("host") || `localhost:${PORT}`).split(",")[0].trim();
  return `${proto}://${host}`;
}

app.get("/invite/:code/image", (req, res) => {
  const preview = community.invitePreview(String(req.params.code || ""));
  const decoded = preview?.icon ? decodeServerIcon(preview.icon) : null;
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "public, max-age=300");
  if (decoded) {
    res.type(decoded.mime).send(decoded.buffer);
    return;
  }
  res.type("image/png").send(defaultInviteIconPng());
});

app.get("/invite/:code", (req, res) => {
  const code = String(req.params.code || "");
  const preview = community.invitePreview(code);
  const indexPath = path.join(publicDir, "index.html");
  let html = "";
  try {
    html = fs.readFileSync(indexPath, "utf8");
  } catch {
    html = "";
  }
  const rendered = injectInviteMeta(html, {
    origin: requestOrigin(req),
    code,
    preview,
  });
  res.setHeader("Cache-Control", "no-store");
  res.type("text/html; charset=utf-8").send(rendered);
});

attachDiscordLauncherRoutes(app);
const localDiscordBridge = attachDiscordInternalApi(app, community.discordBridge);

app.get("*", (_req, res) => res.sendFile(path.join(publicDir, "index.html")));

const certFile = process.env.SSL_CERT_FILE;
const keyFile = process.env.SSL_KEY_FILE;
let server: http.Server | https.Server;
let scheme = "http";
if (certFile && keyFile && fs.existsSync(certFile) && fs.existsSync(keyFile)) {
  server = https.createServer(
    { cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) },
    app
  );
  scheme = "https";
} else {
  server = http.createServer(app);
}

// ---------------------------------------------------------------- WebSocket (signaling)
// maxPayload 1MB: avatares em dataURL são pequenos (<60KB); SDP é texto.
community.attach(server);
// Historical room protocol is retained for reference but has no upgrade route.
// All live connections now use authenticated community channels at /ws.
const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });

function send(peer: Peer, msg: unknown) {
  if (peer.ws.readyState === WebSocket.OPEN) peer.ws.send(JSON.stringify(msg));
}

function participantOf(p: Peer) {
  return {
    id: p.id,
    name: p.profile.name,
    avatar: p.profile.avatar,
    role: p.role,
    mic: p.state.mic,
    cam: p.state.cam,
    screen: p.state.screen,
    mediaStreamId: p.mediaStreamId,
    screenStreamId: p.screenStreamId,
  };
}

function broadcast(room: Room, msg: unknown, except?: Peer) {
  for (const p of room.peers.values()) if (p !== except) send(p, msg);
}

async function joinRoom(peer: Peer, room: Room, token?: string) {
  browsers.delete(peer.ws); // socket do lobby vira socket de sala
  peer.room = room.code;
  const others = [...room.peers.values()].map(participantOf);
  room.peers.set(peer.id, peer);
  const lkToken = await livekitToken(room.code, peer);
  send(peer, {
    type: "joined",
    code: room.code,
    id: peer.id,
    role: peer.role,
    participants: others,
    kind: room.kind,
    name: room.name,
    expiresAt: room.kind === "public" ? room.expiresAt : 0,
    lkUrl: LK_URL,
    lkToken,
    ...(token ? { token } : {}),
  });
  broadcast(room, { type: "peer-joined", participant: participantOf(peer) }, peer);
  log("info", `[${room.code}] ${peer.profile.name} entrou como ${peer.role} (${room.peers.size} na sala)`);
  notifyBrowsers();
}

function leaveRoom(peer: Peer) {
  const room = peer.room ? rooms.get(peer.room) : undefined;
  const wasHost = peer.role === "host";
  peer.room = undefined;
  peer.role = "member";
  if (!room || !room.peers.delete(peer.id)) return;
  broadcast(room, { type: "peer-left", id: peer.id });
  log("info", `[${room.code}] ${peer.profile.name} saiu (${room.peers.size} na sala)`);
  notifyBrowsers();
  if (room.peers.size === 0) {
    // privada: morre vazia. Pública: persiste até expirar ou o host encerrar.
    if (room.kind === "private") {
      rooms.delete(room.code);
      log("info", `[${room.code}] sala vazia — encerrada`);
    } else {
      log("info", `[${room.code}] sala pública vazia — segue viva até expirar`);
    }
    return;
  }
  // host saiu → promove: primeiro co-host; senão, o membro mais antigo
  if (wasHost) {
    const all = [...room.peers.values()];
    const next = all.find((p) => p.role === "cohost") ?? all[0];
    next.role = "host";
    send(next, { type: "role", role: "host" });
    broadcast(room, { type: "peer-state", participant: participantOf(next) });
    log("info", `[${room.code}] ${next.profile.name} promovido a host`);
  }
}

function handleMessage(peer: Peer, raw: RawData) {
  let msg: any;
  try {
    msg = JSON.parse(raw.toString());
  } catch {
    log("error", "mensagem inválida (não é JSON) — ignorada");
    return;
  }

  switch (msg.type) {
    case "create":
    case "join": {
      if (peer.room) leaveRoom(peer);
      peer.profile = sanitizeProfile(msg.profile);
      peer.state = sanitizeState(msg.state);
      peer.mediaStreamId = sanitizeStreamId(msg.mediaStreamId);
      peer.screenStreamId = sanitizeStreamId(msg.screenStreamId);

      let room: Room | undefined;
      let issuedToken: string | undefined;

      if (msg.type === "create") {
        const kind: "private" | "public" = msg.kind === "public" ? "public" : "private";
        let code: string;
        if (kind === "public" && msg.customCode) {
          code = String(msg.customCode).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
          if (code.length < 4) {
            send(peer, { type: "error", code: "BAD_CODE", message: "O código precisa de 4 a 12 letras/números." });
            return;
          }
          if (rooms.has(code)) {
            send(peer, { type: "error", code: "CODE_TAKEN", message: "Esse código já está em uso." });
            return;
          }
        } else {
          code = newCode();
        }

        let passwordHash = "";
        let name = "";
        if (kind === "public") {
          const password = String(msg.password ?? "");
          if (password.length < 4) {
            send(peer, { type: "error", code: "BAD_PASSWORD", message: "A senha precisa de pelo menos 4 caracteres." });
            return;
          }
          name = String(msg.name ?? "").trim().slice(0, 32) || `Sala de ${peer.profile.name}`;
          passwordHash = hashPassword(password, code);
        }

        room = {
          code,
          peers: new Map(),
          createdAt: Date.now(),
          kind,
          name,
          passwordHash,
          expiresAt: kind === "public" ? Date.now() + PUBLIC_TTL : 0,
          tokens: new Set(),
        };
        rooms.set(code, room);
        peer.role = "host"; // quem cria a sala é o host
        if (kind === "public") {
          issuedToken = newToken();
          room.tokens.add(issuedToken);
          notifyBrowsers();
        }
        log("info", `[${code}] sala ${kind === "public" ? `PÚBLICA "${name}"` : "privada"} criada`);
      } else {
        peer.role = "member";
        const code = String(msg.code || "").toUpperCase().trim();
        room = rooms.get(code);
        if (!room || (room.kind === "public" && room.expiresAt <= Date.now())) {
          send(peer, {
            type: "error",
            code: "ROOM_NOT_FOUND",
            message: "Sala não encontrada ou expirada. Confere o código?",
          });
          log("info", `join recusado: sala "${code}" não existe/expirou`);
          return;
        }

        // Sala pública exige autorização: token válido OU senha correta.
        if (room.kind === "public") {
          const token = String(msg.token ?? "");
          const password = String(msg.password ?? "");
          if (token && room.tokens.has(token)) {
            issuedToken = token; // autorização existente segue válida
          } else if (password && hashPassword(password, room.code) === room.passwordHash) {
            issuedToken = newToken();
            room.tokens.add(issuedToken);
          } else {
            send(peer, {
              type: "error",
              code: password ? "WRONG_PASSWORD" : "AUTH_REQUIRED",
              message: password ? "Senha incorreta." : "Esta sala pede senha.",
            });
            return;
          }
          // sala pública vazia: quem entra assume o host
          if (room.peers.size === 0) peer.role = "host";
        }
      }
      void joinRoom(peer, room, issuedToken);
      break;
    }

    // Modo "vitrine": clientes no lobby recebem a lista de salas públicas ao vivo.
    case "browse": {
      browsers.add(peer.ws);
      send(peer, { type: "public-rooms", rooms: publicRoomsPayload() });
      break;
    }

    // Estado de fala (detectado localmente pelo cliente, com throttle) — só
    // alimenta a lista pública do lobby.
    case "speaking": {
      peer.speaking = !!msg.active;
      const room = peer.room ? rooms.get(peer.room) : undefined;
      if (room?.kind === "public") notifyBrowsers();
      break;
    }

    // Estado de mídia mudou (mic/cam/tela) — repassa para a sala inteira.
    case "state": {
      const room = peer.room ? rooms.get(peer.room) : undefined;
      if (!room) break;
      peer.state = sanitizeState(msg.state);
      peer.mediaStreamId = sanitizeStreamId(msg.mediaStreamId) || peer.mediaStreamId;
      peer.screenStreamId = sanitizeStreamId(msg.screenStreamId) || peer.screenStreamId;
      broadcast(room, { type: "peer-state", participant: participantOf(peer) }, peer);
      if (room.kind === "public") notifyBrowsers();
      log(
        "debug",
        `[${room.code}] ${peer.profile.name}: mic=${peer.state.mic} cam=${peer.state.cam} tela=${peer.state.screen}`
      );
      break;
    }

    // Relay puro de SDP/ICE — o servidor não olha o conteúdo.
    case "signal": {
      const room = peer.room ? rooms.get(peer.room) : undefined;
      if (!room) break;
      const target = room.peers.get(String(msg.to));
      if (target) send(target, { type: "signal", from: peer.id, data: msg.data });
      const kind = msg.data?.sdp ? `sdp:${msg.data.sdp.type}` : "ice";
      log("debug", `[${room.code}] relay ${peer.profile.name} → ${target?.profile.name ?? "?"} (${kind})`);
      break;
    }

    // Chat de texto: relay simples, sem histórico no servidor (privacidade).
    case "chat": {
      const room = peer.room ? rooms.get(peer.room) : undefined;
      if (!room) break;
      const text = String(msg.text ?? "").slice(0, 500).trim();
      if (!text) break;
      const now = Date.now();
      peer.chatTimes = peer.chatTimes.filter((t) => now - t < 3000);
      if (peer.chatTimes.length >= 5) break; // anti-flood: 5 msgs / 3s
      peer.chatTimes.push(now);
      broadcast(room, { type: "chat", from: peer.id, text, ts: now }, peer);
      log("debug", `[${room.code}] chat ${peer.profile.name}: ${text.slice(0, 40)}`);
      break;
    }

    // Reação com emoji: relay com cooldown (anti-spam).
    case "reaction": {
      const room = peer.room ? rooms.get(peer.room) : undefined;
      if (!room) break;
      const emoji = String(msg.emoji ?? "");
      if (!REACTION_EMOJIS.includes(emoji)) break;
      const now = Date.now();
      if (now - peer.lastReaction < 500) break;
      peer.lastReaction = now;
      broadcast(room, { type: "reaction", from: peer.id, emoji }, peer);
      break;
    }

    // Moderação (host/co-host): mute, kick, co-host, parar tela, encerrar sala.
    case "mod": {
      const room = peer.room ? rooms.get(peer.room) : undefined;
      if (!room) break;
      if (peer.role !== "host" && peer.role !== "cohost") break;
      const action = String(msg.action);

      // host altera a senha da sala pública → invalida autorizações antigas
      if (action === "set-password") {
        if (peer.role !== "host" || room.kind !== "public") break;
        const password = String(msg.password ?? "");
        if (password.length < 4) {
          send(peer, { type: "error", code: "BAD_PASSWORD", message: "A senha precisa de pelo menos 4 caracteres." });
          break;
        }
        room.passwordHash = hashPassword(password, room.code);
        room.tokens.clear();
        const mine = newToken();
        room.tokens.add(mine);
        send(peer, { type: "token", code: room.code, token: mine });
        log("info", `[${room.code}] senha alterada pelo host — autorizações antigas invalidadas`);
        break;
      }

      if (action === "end") {
        if (peer.role !== "host") break;
        log("info", `[${room.code}] sala encerrada pelo host ${peer.profile.name}`);
        const everyone = [...room.peers.values()];
        rooms.delete(room.code);
        notifyBrowsers();
        for (const p of everyone) {
          p.room = undefined;
          p.role = "member";
          send(p, { type: "room-ended" });
          try {
            p.ws.close();
          } catch {
            /* já fechado */
          }
        }
        break;
      }

      const target = room.peers.get(String(msg.target));
      if (!target || target === peer) break;
      if (target.role === "host") break; // ninguém age contra o host
      if (peer.role === "cohost" && (action === "cohost" || action === "uncohost")) break;

      switch (action) {
        case "mute":
          send(target, { type: "force-mute", by: peer.profile.name });
          log("info", `[${room.code}] ${peer.profile.name} mutou ${target.profile.name}`);
          break;
        case "unmute": // pedido, não força (privacidade do mic é de quem fala)
          send(target, { type: "unmute-request", by: peer.profile.name });
          break;
        case "stop-screen":
          send(target, { type: "force-stop-screen", by: peer.profile.name });
          log("info", `[${room.code}] ${peer.profile.name} parou a tela de ${target.profile.name}`);
          break;
        case "kick":
          send(target, { type: "kicked", by: peer.profile.name });
          log("info", `[${room.code}] ${peer.profile.name} removeu ${target.profile.name}`);
          leaveRoom(target);
          try {
            target.ws.close();
          } catch {
            /* já fechado */
          }
          break;
        case "cohost":
          target.role = "cohost";
          send(target, { type: "role", role: "cohost" });
          broadcast(room, { type: "peer-state", participant: participantOf(target) });
          log("info", `[${room.code}] ${target.profile.name} agora é co-host`);
          break;
        case "uncohost":
          target.role = "member";
          send(target, { type: "role", role: "member" });
          broadcast(room, { type: "peer-state", participant: participantOf(target) });
          log("info", `[${room.code}] ${target.profile.name} não é mais co-host`);
          break;
      }
      break;
    }

    case "leave": {
      leaveRoom(peer);
      break;
    }
  }
}

wss.on("connection", (ws) => {
  const peer: Peer = {
    id: crypto.randomBytes(8).toString("hex"),
    ws,
    alive: true,
    role: "member",
    profile: { name: "Anônimo", avatar: "👤" },
    state: { mic: false, cam: false, screen: false },
    mediaStreamId: "",
    screenStreamId: "",
    chatTimes: [],
    lastReaction: 0,
    speaking: false,
  };
  log("debug", `ws conectado (${peer.id.slice(0, 6)})`);
  ws.on("pong", () => (peer.alive = true));
  ws.on("message", (raw) => handleMessage(peer, raw));
  ws.on("close", () => {
    browsers.delete(ws);
    leaveRoom(peer);
  });
  ws.on("error", (err) => log("error", `ws erro: ${err.message}`));
  (ws as any).__peer = peer;
});

// Heartbeat: derruba conexões mortas (peer caiu sem fechar o socket)
setInterval(() => {
  for (const ws of wss.clients) {
    const peer: Peer | undefined = (ws as any).__peer;
    if (!peer) continue;
    if (!peer.alive) {
      log("info", `peer sem resposta — desconectando (${peer.profile.name}${peer.room ? ` da sala ${peer.room}` : ""})`);
      ws.terminate();
      continue;
    }
    peer.alive = false;
    ws.ping();
  }
}, 30_000);

server.listen(PORT, () => {
  log("info", `ResenhaCast Comunidades no ar → ${scheme}://0.0.0.0:${PORT}`);
  log("info", `Signaling WebSocket em ${scheme === "https" ? "wss" : "ws"}://.../ws`);
  if (LK_URL && LK_KEY && LK_SECRET) log("info", `SFU (LiveKit): ${LK_URL}`);
  else log("error", "LiveKit NÃO configurado — servidores e chat disponíveis, canais de voz indisponíveis. Veja DEPLOY-VPS.md");
  if (process.env.DISCORD_BOT_STANDALONE === "1") {
    log("info", "ResenhaX configurado em modo standalone (contêiner dedicado via /internal/discord).");
  } else {
    startDiscordBot(localDiscordBridge);
  }
});
