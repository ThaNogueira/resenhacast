// Mesh WebRTC: UMA RTCPeerConnection por par de participantes, carregando
// todos os tracks locais (mic + webcam + tela + áudio da tela).
//
// Tracks entram e saem dinamicamente → renegociação via "perfect negotiation"
// (padrão oficial do WebRTC): cada par tem um lado "polite" e um "impolite"
// decidido pela ordem dos ids, o que resolve colisões de offer (glare).
//
// HONESTIDADE SOBRE ESCALA: mesh P2P não escala infinitamente. Cada stream
// seu é enviado (N-1) vezes. Com webcam+tela em ~3 Mbps, 5 participantes já
// consomem ~12 Mbps de upload de quem transmite. Limite prático: 4–6 pessoas.
// Acima disso seria necessário um SFU (servidor de mídia) — fora da proposta P2P.

import type { Signaling, SignalData } from "./signaling";
import type { LocalMedia } from "./media";

const log = (...a: unknown[]) => console.log("[resenhacast]", ...a);

class Conn {
  pc: RTCPeerConnection;
  streams = new Map<string, MediaStream>(); // streams remotos por id
  state: RTCPeerConnectionState = "new";
  private makingOffer = false;
  private ignoreOffer = false;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    readonly peerId: string,
    private polite: boolean,
    ice: RTCIceServer[],
    private sig: Signaling,
    private notify: () => void
  ) {
    const pc = (this.pc = new RTCPeerConnection({ iceServers: ice }));

    pc.onnegotiationneeded = async () => {
      try {
        this.makingOffer = true;
        await pc.setLocalDescription();
        this.sig.send({
          type: "signal",
          to: this.peerId,
          data: { sdp: pc.localDescription!.toJSON() },
        });
      } catch (e) {
        log("erro na negociação:", (e as Error).message);
      } finally {
        this.makingOffer = false;
      }
    };

    pc.onicecandidate = (e) => {
      if (e.candidate)
        this.sig.send({
          type: "signal",
          to: this.peerId,
          data: { candidate: e.candidate.toJSON() },
        });
    };

    pc.ontrack = (e) => {
      for (const s of e.streams) {
        this.streams.set(s.id, s);
        s.onremovetrack = () => this.notify();
        s.onaddtrack = () => this.notify();
      }
      e.track.addEventListener("mute", this.notify);
      e.track.addEventListener("unmute", this.notify);
      e.track.addEventListener("ended", this.notify);
      log(`track de ${this.peerId.slice(0, 6)}: ${e.track.kind}`);
      this.notify();
    };

    pc.onconnectionstatechange = () => {
      this.state = pc.connectionState;
      log(`peer ${this.peerId.slice(0, 6)}: ${this.state}`);
      if (this.state === "failed") {
        log("tentando ICE restart…");
        pc.restartIce();
      }
      this.notify();
    };
  }

  handleSignal(data: SignalData) {
    this.queue = this.queue
      .then(() => this.process(data))
      .catch((e) => log("erro no signaling:", (e as Error).message));
  }

  private async process(data: SignalData) {
    const pc = this.pc;
    if (data.sdp) {
      const desc = data.sdp;
      const collision =
        desc.type === "offer" && (this.makingOffer || pc.signalingState !== "stable");
      this.ignoreOffer = !this.polite && collision;
      if (this.ignoreOffer) return; // o lado impolite descarta; o polite cede
      await pc.setRemoteDescription(desc); // rollback implícito quando preciso
      if (desc.type === "offer") {
        await pc.setLocalDescription();
        this.sig.send({
          type: "signal",
          to: this.peerId,
          data: { sdp: pc.localDescription!.toJSON() },
        });
      }
    } else if (data.candidate) {
      try {
        await pc.addIceCandidate(data.candidate);
      } catch (e) {
        if (!this.ignoreOffer) log("ice descartado:", (e as Error).message);
      }
    }
  }

  addTrack(track: MediaStreamTrack, stream: MediaStream) {
    if (this.pc.getSenders().some((s) => s.track === track)) return;
    this.pc.addTrack(track, stream);
  }

  removeTrack(track: MediaStreamTrack) {
    const sender = this.pc.getSenders().find((s) => s.track === track);
    if (sender) this.pc.removeTrack(sender);
  }

  async replaceTrack(oldTrack: MediaStreamTrack, newTrack: MediaStreamTrack) {
    const sender = this.pc.getSenders().find((s) => s.track === oldTrack);
    if (sender) await sender.replaceTrack(newTrack); // sem renegociação
  }

  close() {
    this.pc.onconnectionstatechange = null;
    this.pc.close();
  }
}

export class PeerManager {
  private conns = new Map<string, Conn>();
  /** chamado em qualquer mudança de streams/estado remoto (a UI re-renderiza) */
  onchange: () => void = () => {};

  private tuneTimer: number | null = null;

  constructor(
    private sig: Signaling,
    private ice: RTCIceServer[],
    private myId: string,
    private local: LocalMedia
  ) {
    // pluga a mídia local: qualquer track novo/removido vai para todas as conexões
    local.onTrackAdded = (t, s) => {
      for (const c of this.conns.values()) c.addTrack(t, s);
      this.scheduleTune();
    };
    local.onTrackRemoved = (t) => {
      for (const c of this.conns.values()) c.removeTrack(t);
    };
    local.onTrackReplaced = (o, n) => {
      for (const c of this.conns.values()) void c.replaceTrack(o, n);
    };
  }

  // ---------------------------------------------------------------- qualidade adaptativa
  // Mesh envia (N-1) cópias de cada stream: o upload de quem transmite é o
  // gargalo real. Ajustamos bitrate/fps por remetente conforme a sala cresce,
  // priorizando nitidez da tela (maintain-resolution) sobre framerate.
  private scheduleTune() {
    if (this.tuneTimer != null) return;
    this.tuneTimer = window.setTimeout(() => {
      this.tuneTimer = null;
      void this.tune();
    }, 600);
  }

  private async tune() {
    const n = this.conns.size;
    if (n === 0) return;
    const screenTrack = this.local.screenStream?.getVideoTracks()[0] ?? null;
    // orçamento POR CONEXÃO (bps) — o total é isto × N
    const screenBudget =
      n <= 1 ? 4_000_000 : n === 2 ? 2_200_000 : n === 3 ? 1_400_000 : 1_000_000;
    const camBudget = n <= 1 ? 900_000 : n === 2 ? 600_000 : 350_000;

    for (const c of this.conns.values()) {
      for (const sender of c.pc.getSenders()) {
        const t = sender.track;
        if (!t || t.kind !== "video") continue;
        const isScreen = screenTrack != null && t === screenTrack;
        try {
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            (params as { encodings: RTCRtpEncodingParameters[] }).encodings = [{}];
          }
          params.encodings[0].maxBitrate = isScreen ? screenBudget : camBudget;
          (params as unknown as { degradationPreference?: string }).degradationPreference =
            isScreen ? "maintain-resolution" : "maintain-framerate";
          await sender.setParameters(params);
        } catch {
          /* sender ainda não negociado — a próxima chamada acerta */
        }
      }
    }

    // captura: sala grande = menos fps/resolução na origem (economiza CPU e upload)
    if (screenTrack) {
      const fps = n <= 2 ? 30 : n === 3 ? 20 : 15;
      const width = n <= 2 ? 1920 : 1280;
      try {
        await screenTrack.applyConstraints({ frameRate: { max: fps }, width: { max: width } });
      } catch {
        /* nem toda captura aceita reconfigurar — ok */
      }
    }
    if (this.local.camTrack) {
      try {
        await this.local.camTrack.applyConstraints({
          height: { max: n >= 3 ? 360 : 720 },
          frameRate: { max: n >= 3 ? 20 : 30 },
        });
      } catch {
        /* ok */
      }
    }
    log(`qualidade adaptada para ${n} conexão(ões): tela ${Math.round(screenBudget / 1000)}kbps/peer`);
  }

  addPeer(id: string) {
    if (this.conns.has(id)) return;
    const polite = this.myId < id; // determinístico: um lado cede, o outro não
    const conn = new Conn(id, polite, this.ice, this.sig, () => this.onchange());
    this.conns.set(id, conn);
    // envia o que já estamos transmitindo (dispara onnegotiationneeded)
    for (const t of this.local.mediaStream.getTracks()) conn.addTrack(t, this.local.mediaStream);
    if (this.local.screenStream)
      for (const t of this.local.screenStream.getTracks())
        conn.addTrack(t, this.local.screenStream);
    log(`conexão criada com ${id.slice(0, 6)} (polite=${polite})`);
    this.scheduleTune();
  }

  removePeer(id: string) {
    this.conns.get(id)?.close();
    this.conns.delete(id);
    this.onchange();
    this.scheduleTune();
  }

  handleSignal(from: string, data: SignalData) {
    let conn = this.conns.get(from);
    if (!conn) {
      // sinal chegou antes do peer-joined (corrida rara): cria a conexão
      this.addPeer(from);
      conn = this.conns.get(from)!;
    }
    conn.handleSignal(data);
  }

  getStream(peerId: string, streamId: string): MediaStream | null {
    return this.conns.get(peerId)?.streams.get(streamId) ?? null;
  }

  getState(peerId: string): RTCPeerConnectionState {
    return this.conns.get(peerId)?.state ?? "new";
  }

  /** Latência (RTT em ms) do par ICE ativo — para o indicador de qualidade. */
  async measureRtt(peerId: string): Promise<number | null> {
    const pc = this.conns.get(peerId)?.pc;
    if (!pc || pc.connectionState !== "connected") return null;
    try {
      const stats = await pc.getStats();
      let rtt: number | null = null;
      stats.forEach((r: any) => {
        if (
          r.type === "candidate-pair" &&
          (r.state === "succeeded" || r.nominated) &&
          typeof r.currentRoundTripTime === "number"
        ) {
          rtt = Math.round(r.currentRoundTripTime * 1000);
        }
      });
      return rtt;
    } catch {
      return null;
    }
  }

  closeAll() {
    for (const c of this.conns.values()) c.close();
    this.conns.clear();
  }
}
