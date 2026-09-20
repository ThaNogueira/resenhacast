// Conexão WebSocket com o servidor de signaling.
// Só troca mensagens de controle (salas, estado, SDP, ICE) — nunca mídia.

export type Role = "host" | "cohost" | "member";

export interface Participant {
  id: string;
  name: string;
  avatar: string;
  role: Role;
  mic: boolean;
  cam: boolean;
  screen: boolean;
  mediaStreamId: string;
  screenStreamId: string;
}

export interface SignalData {
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export interface PublicRoomInfo {
  code: string;
  name: string;
  count: number;
  createdAt: number;
  expiresAt: number;
  participants: {
    name: string;
    avatar: string;
    role: Role;
    screen: boolean;
    speaking: boolean;
  }[];
}

export type ServerMessage =
  | {
      type: "joined";
      code: string;
      id: string;
      role: Role;
      participants: Participant[];
      kind: "private" | "public";
      name: string;
      expiresAt: number;
      lkUrl: string;
      lkToken: string;
      token?: string;
    }
  | { type: "peer-joined"; participant: Participant }
  | { type: "peer-left"; id: string }
  | { type: "peer-state"; participant: Participant }
  | { type: "signal"; from: string; data: SignalData }
  | { type: "chat"; from: string; text: string; ts: number }
  | { type: "reaction"; from: string; emoji: string }
  | { type: "role"; role: Role }
  | { type: "force-mute"; by: string }
  | { type: "unmute-request"; by: string }
  | { type: "force-stop-screen"; by: string }
  | { type: "kicked"; by: string }
  | { type: "room-ended" }
  | { type: "public-rooms"; rooms: PublicRoomInfo[] }
  | { type: "token"; code: string; token: string }
  | { type: "error"; code: string; message: string };

export class Signaling<Message extends { type: string } = ServerMessage> {
  private ws: WebSocket | null = null;
  onmessage: (m: Message) => void = () => {};
  onclose: () => void = () => {};

  /** true se o socket está aberto e utilizável agora */
  get open(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  /**
   * Conecta com TIMEOUT (crítico no celular: rotas IPv6 ruins/rádio dormindo
   * deixavam o handshake pendurado por minutos — agora falha rápido e o
   * chamador tenta de novo com uma conexão nova).
   */
  connect(timeoutMs = 8000): Promise<void> {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${proto}://${location.host}/ws`);
      const timer = window.setTimeout(() => {
        try {
          ws.close();
        } catch {
          /* já fechado */
        }
        reject(new Error("Servidor demorando para responder."));
      }, timeoutMs);
      ws.onopen = () => {
        window.clearTimeout(timer);
        console.log("[resenhacast] websocket conectado");
        resolve();
      };
      ws.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error("Não consegui falar com o servidor. Ele está rodando?"));
      };
      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data) as Message;
          console.log("[resenhacast] ←", msg.type);
          this.onmessage(msg);
        } catch {
          /* ignora mensagem malformada */
        }
      };
      ws.onclose = () => {
        console.log("[resenhacast] websocket fechado");
        this.onclose();
      };
      this.ws = ws;
    });
  }

  send(msg: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  close() {
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }
}

let iceCache: RTCIceServer[] | null = null;

export async function fetchIceServers(): Promise<RTCIceServer[]> {
  if (iceCache) return iceCache; // fora do caminho crítico após a 1ª vez
  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 5000);
    const r = await fetch("/config", { signal: ctrl.signal });
    window.clearTimeout(timer);
    const j = await r.json();
    iceCache = j.iceServers ?? [];
    return iceCache!;
  } catch {
    console.warn("[resenhacast] /config falhou — usando STUN padrão");
    return [{ urls: "stun:stun.l.google.com:19302" }];
  }
}
