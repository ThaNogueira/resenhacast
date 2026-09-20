// v7: transporte de mídia via SFU (LiveKit) — modelo Discord.
// Cada participante envia UMA cópia de cada stream para a VPS; o SFU replica.
//
// Esta classe é um "facade" com a mesma superfície do antigo par
// LocalMedia+PeerManager, para o App continuar funcionando com o mínimo de
// mudanças. O signaling próprio (salas/chat/cargos) continua na NAS — o
// LiveKit só transporta mídia.

import {
  ConnectionQuality,
  Room,
  RoomEvent,
  Track,
  type AudioProcessorOptions,
  type RemoteVideoTrack,
  createLocalAudioTrack,
  createLocalVideoTrack,
  type LocalAudioTrack,
  type LocalVideoTrack,
  type RemoteParticipant,
} from "livekit-client";

export interface DeviceInfo {
  deviceId: string;
  label: string;
}

export type Quality = "480" | "720" | "1080";

export const QUALITIES: Record<
  Quality,
  { width: number; height: number; frameRate: number; maxBitrate: number; label: string }
> = {
  "480": { width: 854, height: 480, frameRate: 30, maxBitrate: 1_200_000, label: "480p" },
  "720": { width: 1280, height: 720, frameRate: 30, maxBitrate: 2_800_000, label: "720p" },
  "1080": { width: 1920, height: 1080, frameRate: 30, maxBitrate: 5_000_000, label: "1080p" },
};

export function loadQuality(): Quality {
  try {
    const q = localStorage.getItem("resenhacast:quality");
    if (q === "480" || q === "720" || q === "1080") return q;
  } catch {
    /* padrão */
  }
  return "720";
}

const log = (...a: unknown[]) => console.log("[resenhacast]", ...a);

export interface AudioPreferences {
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
  inputVolume: number;
}

// Lightweight gain only. Noise/echo processing stays in the browser's WebRTC stack.
class InputGain {
  name = 'resenhacast-input-gain';
  processedTrack?: MediaStreamTrack;
  private source?: MediaStreamAudioSourceNode;
  private gain?: GainNode;
  private destination?: MediaStreamAudioDestinationNode;
  constructor(private volume: number) {}
  setVolume(value: number) { this.volume = value; if (this.gain) this.gain.gain.value = value / 100; }
  async init(options: AudioProcessorOptions) {
    this.source = options.audioContext.createMediaStreamSource(new MediaStream([options.track]));
    this.gain = options.audioContext.createGain();
    this.destination = options.audioContext.createMediaStreamDestination();
    this.gain.gain.value = this.volume / 100;
    this.source.connect(this.gain).connect(this.destination);
    this.processedTrack = this.destination.stream.getAudioTracks()[0];
    await options.audioContext.resume();
  }
  async restart(options: AudioProcessorOptions) { await this.destroy(); await this.init(options); }
  async destroy() {
    this.source?.disconnect(); this.gain?.disconnect(); this.processedTrack?.stop();
    this.source = undefined; this.gain = undefined; this.destination = undefined; this.processedTrack = undefined;
  }
}

export class MediaRoom {
  private room: Room | null = null;
  private myId = "";
  private micTrackLK: LocalAudioTrack | null = null;
  private camTrackLK: LocalVideoTrack | null = null;
  private streamCache = new Map<string, MediaStream>();
  private qualityMap = new Map<string, ConnectionQuality>();
  private generation = 0;
  private gainProcessor: InputGain | null = null;
  private audioContext: AudioContext | null = null;
  audioPreferences: AudioPreferences = { noiseSuppression: true, echoCancellation: true, autoGainControl: true, inputVolume: 100 };
  onconnection: (state: string) => void = () => {};

  // superfície compatível com o antigo LocalMedia
  readonly mediaStream = new MediaStream(); // preview local (mic+cam)
  screenStream: MediaStream | null = null;
  micOn = false;
  camOn = false;
  screenOn = false;
  screenHasAudio = false;
  screenAudioOn = true;
  micDeviceId: string | null = null;
  camDeviceId: string | null = null;
  quality: Quality = loadQuality();

  onchange: () => void = () => {};
  onspeakers: (ids: Set<string>) => void = () => {};
  onScreenEnded?: () => void;

  setQuality(q: Quality) {
    this.quality = q;
    try {
      localStorage.setItem("resenhacast:quality", q);
    } catch {
      /* ok */
    }
  }

  // ---------------------------------------------------------------- conexão
  async connect(url: string, token: string, myId: string) {
    if (!url || !token) {
      throw new Error("Servidor de mídia (LiveKit) não configurado — veja DEPLOY-VPS.md");
    }
    this.myId = myId;
    const generation = ++this.generation;
    const room = new Room({ adaptiveStream: true, dynacast: true });
    this.room = room;
    room.on(RoomEvent.ConnectionStateChanged, state => { if (generation === this.generation) this.onconnection(state); });

    const bump = () => this.onchange();
    room.on(RoomEvent.TrackSubscribed, bump);
    room.on(RoomEvent.TrackUnsubscribed, bump);
    room.on(RoomEvent.TrackMuted, bump);
    room.on(RoomEvent.TrackUnmuted, bump);
    room.on(RoomEvent.ParticipantConnected, bump);
    room.on(RoomEvent.ParticipantDisconnected, bump);
    room.on(RoomEvent.LocalTrackPublished, bump);
    room.on(RoomEvent.LocalTrackUnpublished, bump);
    room.on(RoomEvent.Reconnecting, () => log("mídia: reconectando…"));
    room.on(RoomEvent.Reconnected, () => {
      log("mídia: reconectado");
      bump();
    });
    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      this.onspeakers(new Set(speakers.map((s) => s.identity)));
    });
    room.on(RoomEvent.ConnectionQualityChanged, (q, participant) => {
      this.qualityMap.set(participant.identity, q);
      bump();
    });

    await room.connect(url, token);
    if (generation !== this.generation) { await room.disconnect(); throw new Error('Conexão cancelada.'); }
    log("mídia conectada ao SFU");

    // publica o que o usuário já tinha ligado no lobby
    if (this.micTrackLK) {
      await room.localParticipant.publishTrack(this.micTrackLK, {
        source: Track.Source.Microphone,
      });
      if (!this.micOn) await this.micTrackLK.mute();
    }
    if (this.camTrackLK) {
      await room.localParticipant.publishTrack(this.camTrackLK, {
        source: Track.Source.Camera,
        simulcast: true,
      });
    }
    this.onchange();
  }

  // ---------------------------------------------------------------- mic
  async toggleMic(): Promise<boolean> {
    const generation = this.generation;
    if (!this.micTrackLK) {
      const t = await createLocalAudioTrack({
        echoCancellation: this.audioPreferences.echoCancellation,
        noiseSuppression: this.audioPreferences.noiseSuppression,
        autoGainControl: this.audioPreferences.autoGainControl,
        ...(this.micDeviceId ? { deviceId: { exact: this.micDeviceId } } : {}),
      });
      if (generation !== this.generation) { t.stop(); return false; }
      this.micTrackLK = t;
      this.audioContext ??= new AudioContext();
      t.setAudioContext(this.audioContext);
      this.gainProcessor = new InputGain(this.audioPreferences.inputVolume);
      await t.setProcessor(this.gainProcessor);
      if (generation !== this.generation) { t.stop(); return false; }
      this.mediaStream.addTrack(t.mediaStreamTrack);
      if (this.room)
        await this.room.localParticipant.publishTrack(t, { source: Track.Source.Microphone });
      this.micOn = true;
    } else if (this.micOn) {
      await this.micTrackLK.mute();
      this.micOn = false;
    } else {
      await this.micTrackLK.unmute();
      this.micOn = true;
    }
    return this.micOn;
  }

  muteMic() {
    if (this.micTrackLK && this.micOn) {
      void this.micTrackLK.mute();
      this.micOn = false;
    }
  }

  // ---------------------------------------------------------------- cam
  async toggleCam(): Promise<boolean> {
    const generation = this.generation;
    if (this.camOn) {
      const t = this.camTrackLK;
      this.camTrackLK = null;
      this.camOn = false;
      if (t) {
        if (this.room) this.room.localParticipant.unpublishTrack(t.mediaStreamTrack);
        this.mediaStream.removeTrack(t.mediaStreamTrack);
        t.stop(); // apaga a luz da câmera
      }
    } else {
      const t = await createLocalVideoTrack({
        resolution: { width: 1280, height: 720, frameRate: 30 },
        ...(this.camDeviceId ? { deviceId: { exact: this.camDeviceId } } : {}),
      });
      if (generation !== this.generation) { t.stop(); return false; }
      this.camTrackLK = t;
      this.mediaStream.addTrack(t.mediaStreamTrack);
      if (this.room)
        await this.room.localParticipant.publishTrack(t, {
          source: Track.Source.Camera,
          simulcast: true,
        });
      this.camOn = true;
    }
    this.onchange();
    return this.camOn;
  }

  // ---------------------------------------------------------------- tela
  /** Compartilha com a qualidade escolhida (480/720/1080). */
  async startScreen(): Promise<string> {
    if (!this.room) throw new Error("Entre na sala antes de compartilhar.");
    const room = this.room;
    const generation = this.generation;
    const q = QUALITIES[this.quality];
    const pubs = await this.room.localParticipant.setScreenShareEnabled(
      true,
      {
        audio: true,
        contentHint: "detail",
        resolution: { width: q.width, height: q.height, frameRate: q.frameRate },
        selfBrowserSurface: "exclude",
        systemAudio: "include",
      },
      {
        screenShareEncoding: { maxBitrate: q.maxBitrate, maxFramerate: q.frameRate },
      }
    );
    if (generation !== this.generation) {
      await room.localParticipant.setScreenShareEnabled(false);
      throw new Error('Compartilhamento cancelado.');
    }
    const videoPub = this.room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
    const audioPub = this.room.localParticipant.getTrackPublication(
      Track.Source.ScreenShareAudio
    );
    const vt = videoPub?.track?.mediaStreamTrack ?? null;
    if (!pubs && !vt) throw new Error("Captura cancelada.");
    this.screenOn = true;
    this.screenHasAudio = !!audioPub?.track;
    this.screenAudioOn = this.screenHasAudio;
    const tracks: MediaStreamTrack[] = [];
    if (vt) tracks.push(vt);
    this.screenStream = new MediaStream(tracks);
    if (vt)
      vt.addEventListener("ended", () => {
        this.stopScreen();
        this.onScreenEnded?.();
      });
    this.onchange();
    const surface =
      (vt?.getSettings() as (MediaTrackSettings & { displaySurface?: string }) | undefined)
        ?.displaySurface ?? "";
    return surface;
  }

  stopScreen() {
    if (!this.screenOn) return;
    this.screenOn = false;
    this.screenHasAudio = false;
    this.screenStream = null;
    void this.room?.localParticipant.setScreenShareEnabled(false);
    this.onchange();
  }

  setScreenAudio(on: boolean) {
    const pub = this.room?.localParticipant.getTrackPublication(Track.Source.ScreenShareAudio);
    const t = pub?.track;
    if (t) void (on ? t.unmute() : t.mute());
    this.screenAudioOn = on && !!t;
  }

  // ---------------------------------------------------------------- dispositivos
  async listDevices(): Promise<{ mics: DeviceInfo[]; cams: DeviceInfo[]; outputs: DeviceInfo[] }> {
    const all = await navigator.mediaDevices.enumerateDevices();
    const map = (d: MediaDeviceInfo, i: number, kind: string): DeviceInfo => ({
      deviceId: d.deviceId,
      label: d.label || `${kind} ${i + 1}`,
    });
    return {
      mics: all.filter((d) => d.kind === "audioinput").map((d, i) => map(d, i, "Microfone")),
      cams: all.filter((d) => d.kind === "videoinput").map((d, i) => map(d, i, "Câmera")),
      outputs: all.filter((d) => d.kind === "audiooutput").map((d, i) => map(d, i, "Saída")),
    };
  }

  async setMicDevice(deviceId: string) {
    this.micDeviceId = deviceId;
    if (this.micTrackLK) await this.micTrackLK.restartTrack({ ...this.audioPreferences, deviceId: deviceId ? { exact: deviceId } : undefined });
  }

  async setAudioPreferences(prefs: AudioPreferences) {
    const old = this.audioPreferences;
    this.audioPreferences = prefs;
    this.gainProcessor?.setVolume(prefs.inputVolume);
    if (this.micTrackLK && (old.noiseSuppression !== prefs.noiseSuppression || old.echoCancellation !== prefs.echoCancellation || old.autoGainControl !== prefs.autoGainControl)) {
      await this.micTrackLK.applyConstraints({ noiseSuppression: prefs.noiseSuppression, echoCancellation: prefs.echoCancellation, autoGainControl: prefs.autoGainControl });
    }
  }

  getVideoTrack(id: string, source: 'camera' | 'screen'): RemoteVideoTrack | undefined {
    const track = this.remote(id)?.getTrackPublication(source === 'screen' ? Track.Source.ScreenShare : Track.Source.Camera)?.track;
    return track?.kind === Track.Kind.Video ? track as RemoteVideoTrack : undefined;
  }

  async setCamDevice(deviceId: string) {
    this.camDeviceId = deviceId;
    if (this.camTrackLK) await this.camTrackLK.restartTrack({ deviceId: { exact: deviceId } });
  }

  // ---------------------------------------------------------------- acesso a streams remotos
  private remote(id: string): RemoteParticipant | undefined {
    return this.room?.remoteParticipants.get(id);
  }

  private streamOf(track: { mediaStreamTrack: MediaStreamTrack } | null | undefined) {
    if (!track) return null;
    const key = track.mediaStreamTrack.id;
    let s = this.streamCache.get(key);
    if (!s) {
      s = new MediaStream([track.mediaStreamTrack]);
      this.streamCache.set(key, s);
    }
    return s;
  }

  getCamStream(id: string): MediaStream | null {
    if (id === this.myId) return this.mediaStream;
    return this.streamOf(this.remote(id)?.getTrackPublication(Track.Source.Camera)?.track);
  }

  getScreenStream(id: string): MediaStream | null {
    if (id === this.myId) return this.screenStream;
    return this.streamOf(this.remote(id)?.getTrackPublication(Track.Source.ScreenShare)?.track);
  }

  getMicStream(id: string): MediaStream | null {
    const pub = this.remote(id)?.getTrackPublication(Track.Source.Microphone);
    if (!pub?.track || pub.isMuted) return null;
    return this.streamOf(pub.track);
  }

  getScreenAudioStream(id: string): MediaStream | null {
    return this.streamOf(
      this.remote(id)?.getTrackPublication(Track.Source.ScreenShareAudio)?.track
    );
  }

  // compat com o painel (estado de conexão por pessoa)
  getState(id: string): RTCPeerConnectionState {
    const p = this.remote(id);
    if (!p) return "new";
    const q = this.qualityMap.get(id);
    if (q === ConnectionQuality.Lost) return "disconnected";
    return "connected";
  }

  async measureRtt(_id: string): Promise<number | null> {
    return null; // qualidade vem do ConnectionQuality do SFU
  }

  // ---------------------------------------------------------------- limpeza
  closeAll() {
    this.generation++;
    void this.room?.disconnect();
    this.room = null;
    this.streamCache.clear();
    this.qualityMap.clear();
    this.screenOn = false;
    this.screenHasAudio = false;
    this.screenStream = null;
  }

  stopAll() {
    this.stopScreen();
    if (this.camTrackLK) {
      this.mediaStream.removeTrack(this.camTrackLK.mediaStreamTrack);
      this.camTrackLK.stop();
      this.camTrackLK = null;
      this.camOn = false;
    }
    if (this.micTrackLK) {
      this.mediaStream.removeTrack(this.micTrackLK.mediaStreamTrack);
      this.micTrackLK.stop();
      this.micTrackLK = null;
      this.micOn = false;
    }
    this.closeAll();
    this.gainProcessor = null;
    if (this.audioContext) { void this.audioContext.close(); this.audioContext = null; }
  }
}
