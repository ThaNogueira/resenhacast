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
  VideoQuality,
  type RemoteTrackPublication,
  type RemoteVideoTrack,
  createLocalAudioTrack,
  createLocalVideoTrack,
  LocalAudioTrack,
  LocalVideoTrack,
  type RemoteParticipant,
} from "livekit-client";
import {
  browserNoiseConstraint,
  createAudioContext48k,
  DEFAULT_AUDIO_PREFERENCES,
  effectiveNoiseEngine,
  InputAudioProcessor,
  type AudioPreferences,
  type InputProfile,
  type NoiseEngine,
} from "./audioProcessing";

import { openWindowVideo } from './windowVideo';
import { CameraBudget, captureRate, motionTarget, screenCodec, watchScreen } from './screenPerformance';
import {
  canGenerateScreenAudioFrames,
  canProcessScreenAudioTrack,
  ScreenAudioFrames,
} from './screenAudioFrames';
import { volumeToLinearGain } from './screenAudioDsp';
import { VoiceClock, watchVoiceTransport } from './voiceClock';

export type { AudioPreferences, InputProfile, NoiseEngine };
export { DEFAULT_AUDIO_PREFERENCES };

export interface DeviceInfo {
  deviceId: string;
  label: string;
}

export type Quality =
  | "480-30"
  | "480-60"
  | "720-30"
  | "720-60"
  | "1080-30"
  | "1080-60"
  | "1440-30"
  | "1440-60"
  | "native-30"
  | "native-60";

export type ScreenFocus = "auto" | "motion" | "detail";

export const QUALITIES: Record<
  Quality,
  { width: number; height: number; frameRate: number; maxBitrate: number; label: string }
> = {
  "480-30": { width: 854, height: 480, frameRate: 30, maxBitrate: 1_400_000, label: "480p · 30 fps" },
  "480-60": { width: 854, height: 480, frameRate: 60, maxBitrate: 2_000_000, label: "480p · 60 fps" },
  "720-30": { width: 1280, height: 720, frameRate: 30, maxBitrate: 2_500_000, label: "720p · 30 fps" },
  "720-60": { width: 1280, height: 720, frameRate: 60, maxBitrate: 3_800_000, label: "720p · 60 fps" },
  "1080-30": { width: 1920, height: 1080, frameRate: 30, maxBitrate: 3_800_000, label: "1080p · 30 fps" },
  "1080-60": { width: 1920, height: 1080, frameRate: 60, maxBitrate: 5_200_000, label: "1080p · 60 fps" },
  "1440-30": { width: 2560, height: 1440, frameRate: 30, maxBitrate: 6_000_000, label: "1440p · 30 fps" },
  "1440-60": { width: 2560, height: 1440, frameRate: 60, maxBitrate: 8_000_000, label: "1440p · 60 fps" },
  "native-30": { width: 0, height: 0, frameRate: 30, maxBitrate: 6_000_000, label: "Nativa · 30 fps" },
  "native-60": { width: 0, height: 0, frameRate: 60, maxBitrate: 8_000_000, label: "Nativa · 60 fps" },
};

export function loadQuality(): Quality {
  try {
    const q = localStorage.getItem("resenhacast:quality");
    if (q && q in QUALITIES) return q as Quality;
    if (q === "720" || q === "480") return "720-30";
    if (q === "1080") return "1080-30";
  } catch {
    /* padrão */
  }
  return "720-30";
}

export function loadScreenFocus(): ScreenFocus {
  try {
    const f = localStorage.getItem("resenhacast:screen-focus");
    if (f === "auto" || f === "motion" || f === "detail") return f;
  } catch {
    /* padrão */
  }
  return "auto";
}

const log = (...a: unknown[]) => console.log("[resenhacast]", ...a);

// A steady mono Opus stream avoids speech onset clipping from DTX after a quiet
// interval. Keep redundancy for voice and let video give way under congestion.
const micPublish = {
  source: Track.Source.Microphone, dtx: false, red: true, forceStereo: false,
  audioPreset: { maxBitrate: 32_000, priority: 'high' as const },
};

export class MediaRoom {
  private room: Room | null = null;
  private myId = "";
  private micTimer?: number;
  private stopVoiceTransport?: () => void;
  private readonly micClock = new VoiceClock();
  private directMic = false;
  private switchingMic = false;
  private screenStarting = false;
  private screenCapture?: MediaStream;
  private windowVideo?: ReturnType<typeof openWindowVideo>;
  private stopScreenMonitor?: () => void;
  onMicIssue: (message: string) => void = () => {};
  private micTrackLK: LocalAudioTrack | null = null;
  private camTrackLK: LocalVideoTrack | null = null;
  private cameraBudget = new CameraBudget();
  private screenTrackLK: LocalVideoTrack | null = null;
  private screenAudioTrackLK: LocalAudioTrack | null = null;
  private screenAudioFrames: ScreenAudioFrames | null = null;
  private screenAudioCtx: AudioContext | null = null;
  private screenAudioGain: GainNode | null = null;
  private screenLoopbackUnsub: (() => void) | null = null;
  private streamCache = new Map<string, MediaStream>();
  private qualityMap = new Map<string, ConnectionQuality>();
  private hiddenScreens = new Set<string>();
  private watchedScreenIds = new Set<string>();
  private generation = 0;
  private inputProcessor: InputAudioProcessor | null = null;
  private audioContext: AudioContext | null = null;
  audioPreferences: AudioPreferences = { ...DEFAULT_AUDIO_PREFERENCES };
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
  screenFocus: ScreenFocus = loadScreenFocus();
  screenAudioOnly = false;
  screenAudioWarning = "";
  screenLabel = "";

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

  setScreenFocus(f: ScreenFocus) {
    this.screenFocus = f;
    try {
      localStorage.setItem("resenhacast:screen-focus", f);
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

    const applySubscriptionPolicy = (pub: RemoteTrackPublication, participant: RemoteParticipant) => {
      if (pub.source === Track.Source.ScreenShare || pub.source === Track.Source.ScreenShareAudio) {
        const shouldSubscribe = this.watchedScreenIds.has(participant.identity) && (pub.source !== Track.Source.ScreenShare || !this.hiddenScreens.has(participant.identity));
        if (pub.isSubscribed !== shouldSubscribe) {
          pub.setSubscribed(shouldSubscribe);
        }
      } else {
        // Microphone and regular camera tiles remain subscribed for voice call continuity.
        if (!pub.isSubscribed) pub.setSubscribed(true);
      }
    };

    const bump = () => this.onchange();
    room.on(RoomEvent.TrackPublished, (pub, participant) => {
      applySubscriptionPolicy(pub, participant);
      bump();
    });
    room.on(RoomEvent.TrackUnpublished, (pub, participant) => {
      if (pub.track) this.streamCache.delete(pub.track.mediaStreamTrack.id);
      if (pub.source === Track.Source.ScreenShare) {
        this.hiddenScreens.delete(participant.identity);
        this.watchedScreenIds.delete(participant.identity);
      }
      bump();
    });
    room.on(RoomEvent.TrackSubscribed, bump);
    room.on(RoomEvent.TrackUnsubscribed, track => {
      this.streamCache.delete(track.mediaStreamTrack.id);
      bump();
    });
    room.on(RoomEvent.TrackMuted, bump);
    room.on(RoomEvent.TrackUnmuted, bump);
    room.on(RoomEvent.ParticipantConnected, (participant) => {
      for (const pub of participant.trackPublications.values()) {
        applySubscriptionPolicy(pub, participant);
      }
      bump();
    });
    room.on(RoomEvent.ParticipantDisconnected, (participant) => {
      this.hiddenScreens.delete(participant.identity);
      this.watchedScreenIds.delete(participant.identity);
      bump();
    });
    room.on(RoomEvent.LocalTrackPublished, bump);
    room.on(RoomEvent.LocalTrackUnpublished, bump);
    room.on(RoomEvent.Reconnecting, () => log("mídia: reconectando…"));
    room.on(RoomEvent.Reconnected, () => {
      log("mídia: reconectado");
      for (const participant of room.remoteParticipants.values()) {
        for (const pub of participant.trackPublications.values()) {
          applySubscriptionPolicy(pub, participant);
        }
      }
      bump();
    });
    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      if (generation !== this.generation) return;
      this.onspeakers(new Set(speakers.map((s) => s.identity)));
    });
    room.on(RoomEvent.ConnectionQualityChanged, (q, participant) => {
      if (this.qualityMap.get(participant.identity) === q) return;
      this.qualityMap.set(participant.identity, q);
      bump();
    });

    // autoSubscribe: false guarantees unwatched screen shares are NEVER downloaded or decoded!
    await room.connect(url, token, { autoSubscribe: false });
    if (generation !== this.generation) { await room.disconnect(); throw new Error('Conexão cancelada.'); }
    for (const participant of room.remoteParticipants.values()) {
      for (const pub of participant.trackPublications.values()) {
        applySubscriptionPolicy(pub, participant);
      }
    }
    this.stopVoiceTransport?.();
    this.stopVoiceTransport = watchVoiceTransport(room, Track.Source.Microphone);
    void room.startAudio().catch(() => {});
    log("mídia conectada ao SFU");

    // publica o que o usuário já tinha ligado no lobby
    if (this.micTrackLK) {
      await room.localParticipant.publishTrack(this.micTrackLK, micPublish);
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

  get isRnnoiseActive(): boolean {
    return !!this.inputProcessor?.rnnoiseActive;
  }

  get rnnoiseFallbackReason(): string {
    return this.inputProcessor?.fallbackReason || "";
  }

  warmupAudio() {
    if (this.inputProcessor?.framePath || this.directMic) return;
    try {
      this.audioContext ??= createAudioContext48k();
      if (this.audioContext.state === "suspended") void this.audioContext.resume();
    } catch {
      /* ok */
    }
  }

  async unlockAudio() {
    this.warmupAudio();
    await this.room?.startAudio().catch(() => {});
  }

  // ---------------------------------------------------------------- mic
  private micDiagnostic(path: 'frames'|'context'|'direct', rate: number, reason: 'start'|'slow'|'failure'|'recovered') {
    const value = Math.round(rate * 100);
    log('mic', path, reason, value);
    window.resenhaDesktop?.reportVoiceClock?.(path, value, reason);
  }

  private async attachMicProcessor(track: LocalAudioTrack) {
    this.audioContext ??= createAudioContext48k();
    track.setAudioContext(this.audioContext);
    const processor = new InputAudioProcessor(this.audioPreferences);
    processor.onFailure = () => {
      if (this.micTrackLK !== track || this.inputProcessor !== processor) return;
      void track.applyConstraints(this.micConstraints(true)).catch(() => {});
      this.onMicIssue('O filtro de voz falhou. O microfone passou a usar o processamento do navegador.');
    };
    try {
      await track.setProcessor(processor);
    } catch (error) {
      await processor.destroy();
      throw error;
    }
    if (this.micTrackLK !== track) { await processor.destroy(); return; }
    this.inputProcessor = processor;
    this.directMic = false;
    this.micClock.reset();
    this.micDiagnostic(processor.framePath ? 'frames' : 'context', 1, 'start');
    if (effectiveNoiseEngine(this.audioPreferences) === 'rnnoise' && !processor.rnnoiseActive) {
      await track.applyConstraints(this.micConstraints(true)).catch(() => {});
    }
  }

  private micConstraints(native: boolean) {
    const prefs = this.audioPreferences;
    return {
      echoCancellation: prefs.echoCancellation,
      noiseSuppression: native ? effectiveNoiseEngine(prefs) !== 'off' : browserNoiseConstraint(prefs),
      autoGainControl: prefs.autoGainControl,
    };
  }

  private async recoverClock(track: LocalAudioTrack, processor: InputAudioProcessor, ratio: number) {
    if (this.switchingMic || processor.captureUnavailable || !this.micOn || track.isMuted) return;
    const previous = track.mediaStreamTrack;
    this.switchingMic = true;
    try {
      this.micDiagnostic(processor.framePath ? 'frames' : 'context', ratio, processor.framesFailed ? 'failure' : 'slow');
      if (processor.framePath) {
        await processor.switchToWebAudio();
        const next = processor.processedTrack;
        if (this.micTrackLK !== track || this.inputProcessor !== processor || !next) return;
        next.enabled = this.micOn && !track.isMuted;
        if (!track.isUpstreamPaused) await track.sender?.replaceTrack(next);
        if (effectiveNoiseEngine(this.audioPreferences) === 'rnnoise' && !processor.rnnoiseActive) {
          await track.applyConstraints(this.micConstraints(true));
        }
      } else {
        // Never bypass a manual gate or a reduced/zero microphone level.
        if (!this.audioPreferences.autoSensitivity || this.audioPreferences.inputVolume < 100) {
          this.onMicIssue('Áudio lento. Confira o dispositivo e a sensibilidade do microfone.');
          return;
        }
        await track.applyConstraints(this.micConstraints(true));
        if (this.micTrackLK !== track || !this.micOn || track.isMuted ||
            !this.audioPreferences.autoSensitivity || this.audioPreferences.inputVolume < 100) return;
        await track.stopProcessor();
        if (this.micTrackLK !== track) return;
        this.inputProcessor = null;
        this.directMic = true;
        this.micDiagnostic('direct', 1, 'recovered');
        this.onMicIssue('Áudio lento. Nesta chamada, o microfone passou a usar o navegador com volume de entrada em 100%.');
      }
    } finally {
      if (this.micTrackLK === track) {
        this.mediaStream.removeTrack(previous);
        this.mediaStream.addTrack(track.mediaStreamTrack);
        this.micClock.reset();
      }
      this.switchingMic = false;
    }
  }

  private watchMicrophone(track: LocalAudioTrack) {
    window.clearInterval(this.micTimer);
    let stalled = 0, retries = 0, busy = false, warned = false;
    this.micClock.reset();
    this.micTimer = window.setInterval(async () => {
      if (busy || this.switchingMic || this.micTrackLK !== track || !this.micOn || track.isMuted || !this.room || !this.audioPreferences.inputVolume) {
        stalled = 0;
        this.micClock.reset();
        return;
      }
      const processor = this.inputProcessor;
      processor?.resume();
      const ctx = this.audioContext;
      const suspended = processor && !processor.framePath && ctx && ctx.state !== 'running';
      const broken = processor?.captureUnavailable || (!processor && (track.mediaStreamTrack.muted ||
        track.mediaStreamTrack.readyState === 'ended')) || suspended;
      if (broken) this.micClock.reset();
      const audioTime = processor?.clock;
      if (!broken && processor && audioTime !== undefined) {
        const ratio = this.micClock.observe(performance.now()/1000, audioTime);
        if (ratio !== undefined && ratio >= 0.90) warned = false;
        if (!warned && (processor.framesFailed || track.mediaStreamTrack.readyState === 'ended' ||
            (ratio !== undefined && ratio < 0.84))) {
          busy = true;
          warned = true;
          const previousTrack = track.mediaStreamTrack;
          try {
            await this.recoverClock(track, processor, ratio ?? 0);
            if (this.inputProcessor !== processor || track.mediaStreamTrack !== previousTrack) warned = false;
          }
          catch {
            if (this.micTrackLK === track) {
              this.onMicIssue('Falha ao recuperar o áudio. Confira o microfone em Voz e vídeo.');
              if (this.micOn && !track.isMuted && !processor.captureUnavailable)
                await this.setMicDevice(this.micDeviceId ?? '').catch(() => {});
            }
          }
          finally { busy = false; }
          return;
        }
      }
      // Quiet speech, DTX, a manual gate or a slow network are NOT device failures.
      if (!broken) { stalled = 0; retries = 0; return; }
      if (++stalled < 3 || retries > 0) return;
      retries++;
      busy = true;
      try {
        if (processor?.captureMuted || (!processor && track.mediaStreamTrack.muted) || suspended) {
          // A live input silenced by the OS must not be reopened behind the user's back.
          throw Error('Microphone paused');
        }
        await this.setMicDevice(this.micDeviceId ?? '');
        if (track === this.micTrackLK && this.micOn && !track.isMuted) {
          if (this.inputProcessor?.captureUnavailable || track.mediaStreamTrack.readyState !== 'live') throw Error('Microphone unavailable');
          this.onMicIssue('A captura do microfone foi reiniciada.');
        }
      } catch {
        if (track === this.micTrackLK && this.micOn && !track.isMuted) {
          this.onMicIssue('Microfone sem captura. Confira o dispositivo em Voz e vídeo.');
        }
      } finally { busy = false; }
    }, 1500);
  }

  async toggleMic(): Promise<boolean> {
    const generation = this.generation;
    if (!this.micTrackLK) {
      const baseAudio = { ...this.micConstraints(false), channelCount: 1, sampleRate: 48000 };
      let t: LocalAudioTrack;
      try {
        t = await createLocalAudioTrack({
          ...baseAudio,
          ...(this.micDeviceId ? { deviceId: { exact: this.micDeviceId } } : {}),
        });
      } catch (err) {
        const name = (err as { name?: string })?.name;
        if (this.micDeviceId && (name === "OverconstrainedError" || name === "NotFoundError")) {
          log("microfone salvo indisponível, usando padrão do sistema");
          this.micDeviceId = null;
          t = await createLocalAudioTrack(baseAudio);
        } else {
          throw err;
        }
      }
      if (generation !== this.generation) { t.stop(); return false; }
      this.micTrackLK = t;
      try {
        await this.attachMicProcessor(t);
      } catch (err) {
        log("InputAudioProcessor fallback (usando áudio direto do microfone):", err);
        if (this.micTrackLK !== t) { t.stop(); return false; }
        if (!this.audioPreferences.autoSensitivity || this.audioPreferences.inputVolume < 100) {
          t.stop(); this.micTrackLK = null; throw err;
        }
        this.inputProcessor = null;
        this.directMic = true;
        await t.applyConstraints(this.micConstraints(true)).catch(() => {});
      }
      if (generation !== this.generation) { t.stop(); return false; }
      this.mediaStream.addTrack(t.mediaStreamTrack);
      try {
        if (this.room) await this.room.localParticipant.publishTrack(t, micPublish);
      } catch (error) {
        this.mediaStream.removeTrack(t.mediaStreamTrack);
        t.stop();
        if (this.micTrackLK === t) { this.micTrackLK = null; this.inputProcessor = null; }
        throw error;
      }
      if (this.micTrackLK !== t || generation !== this.generation) return false;
      this.micOn = true;
      this.watchMicrophone(t);
    } else if (this.micOn) {
      this.micClock.reset();
      this.micTrackLK.mediaStreamTrack.enabled = false;
      await this.micTrackLK.mute();
      this.micOn = false;
    } else {
      this.warmupAudio();
      this.micClock.reset();
      const mic = this.micTrackLK;
      await mic.unmute();
      if (mic !== this.micTrackLK || mic.isMuted) return false;
      mic.mediaStreamTrack.enabled = true;
      this.micOn = true;
    }
    return this.micOn;
  }

  muteMic() {
    if (this.micTrackLK && this.micOn) {
      this.micTrackLK.mediaStreamTrack.enabled = false;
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
          // A second set of encoders competes with the live during initial
          // bandwidth estimation. Keep the normal camera-only path unchanged.
          simulcast: !this.screenTrackLK,
          ...(this.screenTrackLK ? { videoEncoding: {
            maxBitrate: 1_700_000, maxFramerate: 30, priority: 'low' as const,
          } } : {}),
        });
      if (this.screenTrackLK) void this.cameraBudget.set(t.sender, true);
      this.camOn = true;
    }
    this.onchange();
    return this.camOn;
  }

  // ---------------------------------------------------------------- tela
  /** Verifica suporte do navegador/contexto para captura de tela (útil em iOS/Android/WebView). */
  static screenShareSupport(): { supported: boolean; isMobileDevice: boolean; reason?: string } {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
      return { supported: false, isMobileDevice: false, reason: 'Ambiente sem navegador.' };
    }
    const isMobileDevice =
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')
      || (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
    if (!window.isSecureContext) {
      return {
        supported: false,
        isMobileDevice,
        reason: 'Compartilhar tela exige conexão segura (HTTPS) ou localhost.',
      };
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      return {
        supported: false,
        isMobileDevice,
        reason: isMobileDevice
          ? 'Este navegador no celular (ex.: Safari/iOS ou WebView) não suporta compartilhar tela. No Android, use o Chrome ou Edge atualizado.'
          : 'Seu navegador não suporta compartilhamento de tela (getDisplayMedia).',
      };
    }
    return { supported: true, isMobileDevice };
  }

  /** Compartilha com a qualidade escolhida (480/720/1080/1440/nativa, 30/60 fps) ou só o som. */
  async startScreen(options?: {
    captureMode?: 'standard' | 'wgc' | 'dxgi';
    screenCodec?: 'auto' | 'vp8' | 'vp9';
    withAudio?: boolean;
    audioOnly?: boolean;
    sourceId?: string;
    audioVolume?: number;
    audioMode?: 'no-comms' | 'app' | 'system';
    audioTargetSourceId?: string;
  }): Promise<string> {
    if (this.screenStarting || this.screenOn) throw new Error('Já existe uma transmissão em andamento.');
    this.screenStarting = true;
    try {
      return await this.captureScreen(options);
    } catch (error) {
      this.releaseScreenCapture();
      throw error;
    } finally { this.screenStarting = false; }
  }

  private async captureScreen(options?: Parameters<MediaRoom['startScreen']>[0]): Promise<string> {
    if (!this.room) throw new Error("Entre na sala antes de compartilhar.");
    const support = MediaRoom.screenShareSupport();
    if (!support.supported) {
      throw new Error(support.reason || 'Compartilhamento de tela indisponível neste navegador.');
    }
    const room = this.room;
    const generation = this.generation;
    const q = QUALITIES[this.quality];
    const withAudio = options?.withAudio !== false;
    const audioOnly = !!options?.audioOnly;
    const isDesktopCapture = Boolean(window.resenhaDesktop?.isDesktop && options?.sourceId);
    const motion = this.screenFocus === 'motion' || (this.screenFocus === 'auto' && (isDesktopCapture || q.frameRate >= 60));
    const bridge = window.resenhaDesktop?.windowVideo;
    const fastWindow = Boolean(isDesktopCapture && bridge && options?.sourceId?.startsWith('window:') &&
      !audioOnly && options.captureMode !== 'standard' &&
      (options.captureMode === 'wgc' && bridge.direct || motion && this.quality === '1080-60'));
    const directDisplay = options?.captureMode === 'dxgi';
    if (directDisplay && (!isDesktopCapture || !bridge?.direct || audioOnly ||
        !options?.sourceId?.startsWith('screen:'))) throw Error('Escolha novamente o monitor para transmitir.');
    const rate = captureRate(q.frameRate, isDesktopCapture, motion);
    const videoConstraints: MediaTrackConstraints = q.width > 0
      ? { width: { ideal: q.width, max: q.width }, height: { ideal: q.height, max: q.height }, frameRate: { ideal: rate, max: rate } }
      : { frameRate: { ideal: rate, max: rate } };

    // Capture directly because the LiveKit helper in the installed SDK does
    // not forward suppressLocalAudioPlayback to the browser. System audio is
    // deliberately excluded. A selected browser tab or application window may
    // publish its own track, never the global desktop mix.
    const audioConstraints = withAudio
      ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      : false;
    const primaryOpts = {
      video: videoConstraints,
      audio: audioConstraints,
      selfBrowserSurface: 'exclude',
      systemAudio: 'exclude',
      windowAudio: 'window',
      suppressLocalAudioPlayback: false,
    } as DisplayMediaStreamOptions & {
      selfBrowserSurface: 'exclude';
      systemAudio: 'exclude';
      windowAudio: 'window';
      suppressLocalAudioPlayback: boolean;
    };

    if (isDesktopCapture && options?.sourceId) {
      await window.resenhaDesktop!.selectScreenSource(options.sourceId, withAudio);
    }

    let nativeStream: MediaStream | undefined;
    if ((fastWindow || directDisplay) && options?.sourceId && generation === this.generation) {
      const session = this.windowVideo = openWindowVideo(options.sourceId, () => {
        if (this.windowVideo !== session || !this.screenOn) return;
        this.stopScreen();
        this.onScreenEnded?.();
      }, { mode: directDisplay ? 'dxgi' : 'wgc', width: q.width, height: q.height, fps: q.frameRate });
      if (session) {
        nativeStream = await session.first;
        if (generation !== this.generation || session !== this.windowVideo) {
          session.dispose();
          throw Error('Compartilhamento cancelado.');
        }
        if (!nativeStream) this.windowVideo = undefined;
      }
    }
    if (directDisplay && !nativeStream) {
      throw Error('Captura DXGI indisponível. Selecione o monitor novamente ou use a captura padrão.');
    }
    let capture: MediaStream;
    try {
      capture = nativeStream ?? (isDesktopCapture
        ? await navigator.mediaDevices.getDisplayMedia({ video: videoConstraints, audio: false })
        : await navigator.mediaDevices.getDisplayMedia(primaryOpts));
    } catch (firstErr) {
      const errName = (firstErr as { name?: string })?.name || '';
      if (errName === 'NotAllowedError') {
        throw new Error('Permissão de compartilhamento de tela negada.');
      }
      if (errName === 'AbortError') {
        throw new Error('Compartilhamento de tela cancelado.');
      }
      // Mobile browsers (e.g. Android Chrome) often reject desktop-only displaySurface hints
      // or audio constraints on screen capture, or 60fps/1080p ideal constraints.
      const isConstraintOrHintErr =
        errName === 'TypeError'
        || errName === 'OverconstrainedError'
        || errName === 'NotSupportedError'
        || errName === 'InvalidAccessError';
      if (!isConstraintOrHintErr) throw firstErr;

      try {
        capture = await navigator.mediaDevices.getDisplayMedia({
          video: support.isMobileDevice ? true : videoConstraints,
          audio: withAudio ? audioConstraints : false,
        });
      } catch (secondErr) {
        const secondName = (secondErr as { name?: string })?.name || '';
        if (secondName === 'NotAllowedError') {
          throw new Error('Permissão de compartilhamento de tela negada.');
        }
        if (secondName === 'AbortError') {
          throw new Error('Compartilhamento de tela cancelado.');
        }
        if (audioOnly) {
          throw new Error('Este navegador no celular não permite capturar somente o áudio da tela.');
        }
        if (withAudio && (secondName === 'TypeError' || secondName === 'NotSupportedError' || secondName === 'OverconstrainedError' || secondName === 'InvalidAccessError')) {
          capture = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        } else {
          throw secondErr;
        }
      }
    }

    if (generation !== this.generation) {
      capture.getTracks().forEach(track => track.stop());
      throw new Error('Compartilhamento cancelado.');
    }
    const rawVideo = capture.getVideoTracks()[0];
    if (!rawVideo) { capture.getTracks().forEach(track => track.stop()); throw new Error("Captura cancelada."); }
    this.screenCapture = capture;
    rawVideo.contentHint = motion ? 'motion' : 'detail';
    // Browsers can ignore picker hints. Trust an audio track only when the
    // selected surface identifies itself as a browser tab or one application
    // window; discard it before publishing for a monitor or unknown surface.
    const surface = nativeStream ? (directDisplay ? 'monitor' : 'window') :
      (rawVideo.getSettings() as (MediaTrackSettings & { displaySurface?: string }) | undefined)
        ?.displaySurface ?? "";
    let rawAudio = withAudio && (surface === 'browser' || surface === 'window') ? capture.getAudioTracks()[0] : undefined;
    for (const track of capture.getAudioTracks()) if (track !== rawAudio) track.stop();

    this.screenAudioWarning = "";
    let finalAudioTrack = rawAudio;
    const requestedVolume = typeof options?.audioVolume === 'number' ? options.audioVolume : 100;
    if (isDesktopCapture && withAudio && options?.sourceId && window.resenhaDesktop?.loopback) {
      const lb = window.resenhaDesktop.loopback;
      if (canGenerateScreenAudioFrames()) {
        // Primary zero-AudioContext path: WASAPI 10 ms MMCSS packets -> Worker -> MediaStreamTrackGenerator.
        // Immune to Windows 11 background window AudioContext clock throttling (31.9 kHz -> 48.0 kHz exact).
        let frames: ScreenAudioFrames | null = null;
        try {
          frames = new ScreenAudioFrames();
          await frames.startPcm(requestedVolume);
          if (generation !== this.generation) throw Error('Compartilhamento cancelado.');
          const targetFrames = frames;
          const attachPCM = (event: MessageEvent) => {
            if (event.source !== window || event.origin !== location.origin ||
                event.data !== 'resenhacast:pcm-port' || !event.ports[0] || this.screenCapture !== capture) return;
            targetFrames.attachPort(event.ports[0]);
            window.removeEventListener('message', attachPCM);
          };
          window.addEventListener('message', attachPCM);
          const unsubscribe = lb.onData((chunk) => {
            targetFrames.pushFallbackChunk(chunk);
          });
          this.screenLoopbackUnsub = () => {
            window.removeEventListener('message', attachPCM);
            unsubscribe();
          };
          const started = await lb.start(options.sourceId, {
            directPCM: true,
            audioMode: options.audioMode,
            audioTargetSourceId: options.audioTargetSourceId,
          });
          if (generation !== this.generation) throw Error('Compartilhamento cancelado.');
          if (!started.ok) {
            this.screenLoopbackUnsub();
            this.screenLoopbackUnsub = null;
            frames.dispose();
            frames = null;
            log('Captura isolada indisponível:', started.reason);
            this.screenAudioWarning = started.reason || 'Não foi possível capturar o áudio isolado desta fonte.';
          } else {
            if (started.fallback) {
              this.screenAudioWarning = 'Áudio da tela em modo compatível: este Windows não suporta isolamento por processo.';
            }
            this.screenAudioFrames = frames;
            finalAudioTrack = frames.track;
          }
        } catch (err) {
          log('Falha ao iniciar ScreenAudioFrames do loopback:', err);
          frames?.dispose();
          if (this.screenLoopbackUnsub) {
            this.screenLoopbackUnsub();
            this.screenLoopbackUnsub = null;
          }
          void lb.stop();
          this.screenAudioWarning = 'Falha ao iniciar áudio isolado da transmissão.';
        }
      } else {
        try {
          const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!AC) throw new Error('AudioContext indisponível');
          const ctx = new AC({ sampleRate: 48000, latencyHint: 'playback' });
          this.screenAudioCtx = ctx;
          ctx.onstatechange = () => {
            if (ctx.state === 'suspended' && this.screenAudioCtx === ctx) {
              void ctx.resume().catch(() => {});
            }
          };
          await ctx.audioWorklet.addModule('/pcm-capture-worklet.js?v=4');
          if (ctx.state === 'suspended') await ctx.resume();
          const node = new AudioWorkletNode(ctx, 'rc-pcm-capture', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [2],
          });
          const gain = ctx.createGain();
          gain.gain.value = volumeToLinearGain(requestedVolume);
          const limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -2.0;
          limiter.knee.value = 6;
          limiter.ratio.value = 12;
          limiter.attack.value = 0.002;
          limiter.release.value = 0.08;
          const dest = ctx.createMediaStreamDestination();
          const silentKeepalive = ctx.createGain();
          silentKeepalive.gain.value = 0;
          node.connect(gain);
          gain.connect(limiter);
          limiter.connect(dest);
          limiter.connect(silentKeepalive);
          silentKeepalive.connect(ctx.destination);
          if (ctx.state === 'suspended') void ctx.resume().catch(() => {});

          if (generation !== this.generation) throw Error('Compartilhamento cancelado.');
          this.screenAudioGain = gain;
          let directAttached = false;
          const attachPCM = (event: MessageEvent) => {
            if (event.source !== window || event.origin !== location.origin ||
                event.data !== 'resenhacast:pcm-port' || !event.ports[0] || this.screenCapture !== capture) return;
            directAttached = true;
            const port = event.ports[0];
            node.port.postMessage({ port }, [port]);
            window.removeEventListener('message', attachPCM);
          };
          window.addEventListener('message', attachPCM);
          const unsubscribe = lb.onData((chunk) => {
            if (directAttached) return;
            const view = chunk instanceof Uint8Array
              ? chunk
              : ArrayBuffer.isView(chunk)
                ? new Uint8Array((chunk as ArrayBufferView).buffer, (chunk as ArrayBufferView).byteOffset, (chunk as ArrayBufferView).byteLength)
                : new Uint8Array(chunk as ArrayBuffer);
            const usable = view.byteLength - (view.byteLength % 8);
            if (usable <= 0) return;
            const buffer = view.byteOffset === 0 && view.buffer.byteLength === usable && view.buffer instanceof ArrayBuffer
              ? view.buffer : view.slice(0, usable).buffer;
            node.port.postMessage(buffer, [buffer]);
          });

          this.screenLoopbackUnsub = () => {
            window.removeEventListener('message', attachPCM);
            unsubscribe();
            node.port.postMessage('stop');
          };
          const started = await lb.start(options.sourceId, {
            directPCM: true,
            audioMode: options.audioMode,
            audioTargetSourceId: options.audioTargetSourceId,
          });
          if (generation !== this.generation) throw Error('Compartilhamento cancelado.');
          if (!started.ok) {
            this.screenLoopbackUnsub();
            this.screenLoopbackUnsub = null;
            void ctx.close().catch(() => {});
            this.screenAudioCtx = null;
            this.screenAudioGain = null;
            log('Captura isolada indisponível:', started.reason);
            this.screenAudioWarning = started.reason || 'Não foi possível capturar o áudio isolado desta fonte.';
          } else {
            if (started.fallback) {
              this.screenAudioWarning = 'Áudio da tela em modo compatível: este Windows não suporta isolamento por processo.';
            }
            finalAudioTrack = dest.stream.getAudioTracks()[0];
          }
        } catch (err) {
          log('Falha ao iniciar AudioWorklet do loopback:', err);
          this.screenAudioWarning = 'Falha ao iniciar mixer do áudio da tela.';
          if (this.screenLoopbackUnsub) {
            this.screenLoopbackUnsub();
            this.screenLoopbackUnsub = null;
          }
          if (this.screenAudioCtx) {
            void this.screenAudioCtx.close().catch(() => {});
            this.screenAudioCtx = null;
            this.screenAudioGain = null;
          }
          void lb.stop();
        }
      }
    } else if (rawAudio) {
      if (canProcessScreenAudioTrack()) {
        // Web browser tab/window share: process gain in worker without AudioContext clock drift.
        try {
          const frames = new ScreenAudioFrames();
          await frames.startTrack(rawAudio, requestedVolume);
          if (generation !== this.generation) {
            frames.dispose();
            throw Error('Compartilhamento cancelado.');
          }
          this.screenAudioFrames = frames;
          finalAudioTrack = frames.track;
        } catch {
          // Fall back to direct rawAudio if frame processor fails.
          finalAudioTrack = rawAudio;
        }
      } else if (typeof options?.audioVolume === 'number' && Math.abs(options.audioVolume - 100) >= 0.5) {
        try {
          const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!AC) throw new Error('no AudioContext');
          const ctx = new AC({ latencyHint: 'playback' });
          this.screenAudioCtx = ctx;
          const src = ctx.createMediaStreamSource(new MediaStream([rawAudio]));
          const gain = ctx.createGain();
          gain.gain.value = volumeToLinearGain(options.audioVolume);
          const dest = ctx.createMediaStreamDestination();
          src.connect(gain);
          gain.connect(dest);
          this.screenAudioGain = gain;
          finalAudioTrack = dest.stream.getAudioTracks()[0] || rawAudio;
        } catch {
          if (this.screenAudioCtx) void this.screenAudioCtx.close().catch(() => {});
          this.screenAudioCtx = null;
          this.screenAudioGain = null;
        }
      }
    }

    if (generation !== this.generation || this.room !== room) throw Error('Compartilhamento cancelado.');
    if (audioOnly && !finalAudioTrack) {
      capture.getTracks().forEach(track => track.stop());
      throw new Error('Para transmitir só o som, escolha uma aba ou janela e habilite o áudio dela.');
    }
    let target = q;
    const video = audioOnly ? null : new LocalVideoTrack(rawVideo, undefined, false);
    if (video) video.source = Track.Source.ScreenShare;
    if (audioOnly) rawVideo.stop();
    const audio = finalAudioTrack ? new LocalAudioTrack(finalAudioTrack, undefined, false) : null;
    if (audio) audio.source = Track.Source.ScreenShareAudio;
    try {
      if (video) {
        const accelerated = motionTarget(q, Boolean(nativeStream), 'h264');
        const videoCodec = await screenCodec(rawVideo, accelerated, isDesktopCapture, options?.screenCodec);
        if (videoCodec === 'h264') target = accelerated;
        if (generation !== this.generation) throw Error('Compartilhamento cancelado.');
        await room.localParticipant.publishTrack(video, {
          source: Track.Source.ScreenShare, videoCodec, simulcast: false,
          ...(videoCodec === 'vp9' ? { scalabilityMode: 'L1T1' as const, backupCodec: true as const } : {}),
          degradationPreference: motion ? 'maintain-framerate' : 'maintain-resolution',
          screenShareEncoding: { maxBitrate: target.maxBitrate, maxFramerate: target.frameRate, priority: 'medium' },
        });
      }
      if (generation !== this.generation) throw Error('Compartilhamento cancelado.');
      if (audio) await room.localParticipant.publishTrack(audio, {
        source: Track.Source.ScreenShareAudio, dtx: false, red: true, forceStereo: true,
        audioPreset: { maxBitrate: 128_000, priority: 'high' },
      });
      if (generation !== this.generation) throw Error('Compartilhamento cancelado.');
    } catch (error) {
      for (const track of [video, audio]) {
        if (!track) continue;
        void room.localParticipant.unpublishTrack(track).catch(() => {});
        track.stop();
      }
      throw error;
    }
    if (nativeStream && rawVideo.readyState === 'ended') {
      for (const track of [video, audio]) if (track) {
        void room.localParticipant.unpublishTrack(track).catch(() => {});
        track.stop();
      }
      throw Error('A janela compartilhada foi fechada ou redimensionada.');
    }
    if (video?.sender) this.stopScreenMonitor = watchScreen(rawVideo, video.sender, target, motion, isDesktopCapture);
    this.screenTrackLK = video;
    if (video) void this.cameraBudget.set(this.camTrackLK?.sender, true);
    this.screenAudioTrackLK = audio;
    this.screenOn = true;
    this.screenAudioOnly = audioOnly;
    this.screenHasAudio = !!audio;
    this.screenAudioOn = this.screenHasAudio;
    const rawLabel = (rawVideo.label || '').replace(/^window:\d+:\d+|^screen:\d+:\d+/i, '').trim();
    // Ignore opaque WebRTC track GUIDs/IDs/base64 tokens (no spaces, >= 12 chars with digits/UUID hex/base64)
    const isOpaqueTrackId = !/\s/.test(rawLabel) && rawLabel.length >= 12 && (
      /^[0-9a-f{}-]{12,}$/i.test(rawLabel) ||
      (/[0-9]/.test(rawLabel) && /[A-Z]/.test(rawLabel) && /[a-z]/.test(rawLabel))
    );
    this.screenLabel = isOpaqueTrackId ? '' : rawLabel.slice(0, 80);
    this.screenStream = video ? new MediaStream([video.mediaStreamTrack]) : null;
    const endedSource = audioOnly ? (rawAudio ?? finalAudioTrack!) : rawVideo;
    endedSource.addEventListener("ended", () => {
        if (this.screenCapture !== capture) return;
        this.stopScreen();
        this.onScreenEnded?.();
      });
    this.onchange();
    return surface;
  }

  stopScreen() {
    if (!this.screenOn) { this.releaseScreenCapture(); return; }
    const video = this.screenTrackLK, audio = this.screenAudioTrackLK;
    this.screenTrackLK = null; this.screenAudioTrackLK = null;
    if (video) void this.cameraBudget.set(this.camTrackLK?.sender, false);
    this.screenOn = false;
    this.screenAudioOnly = false;
    this.screenHasAudio = false;
    this.screenAudioWarning = "";
    this.screenLabel = "";
    this.screenStream = null;
    if (video) { void this.room?.localParticipant.unpublishTrack(video.mediaStreamTrack); video.stop(); }
    if (audio) { void this.room?.localParticipant.unpublishTrack(audio.mediaStreamTrack); audio.stop(); }
    this.releaseScreenCapture();
    this.onchange();
  }

  private releaseScreenCapture() {
    this.windowVideo?.dispose();
    this.windowVideo = undefined;
    this.stopScreenMonitor?.();
    this.stopScreenMonitor = undefined;
    const capture = this.screenCapture;
    this.screenCapture = undefined;
    capture?.getTracks().forEach(track => track.stop());
    if (this.screenLoopbackUnsub) {
      this.screenLoopbackUnsub();
      this.screenLoopbackUnsub = null;
      void window.resenhaDesktop?.loopback?.stop?.().catch?.(() => {});
    }
    if (this.screenAudioFrames) {
      this.screenAudioFrames.dispose();
      this.screenAudioFrames = null;
    }
    if (this.screenAudioCtx) { void this.screenAudioCtx.close().catch(() => {}); this.screenAudioCtx = null; this.screenAudioGain = null; }
  }

  setScreenAudio(on: boolean) {
    const t = this.screenAudioTrackLK;
    if (t) void (on ? t.unmute() : t.mute());
    this.screenAudioOn = on && !!t;
  }

  setScreenAudioVolume(volume: number) {
    this.screenAudioFrames?.setVolume(volume);
    if (this.screenAudioGain) {
      this.screenAudioGain.gain.value = volumeToLinearGain(volume);
    }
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
    this.micClock.reset();
    this.micDeviceId = deviceId;
    if (this.micTrackLK) {
      const mic = this.micTrackLK;
      const previous = mic.mediaStreamTrack;
      await mic.restartTrack({
        ...this.micConstraints(this.directMic), channelCount: 1, sampleRate: 48000,
        deviceId: deviceId ? { exact: deviceId } : undefined,
      });
      if (this.micTrackLK !== mic) return;
      this.mediaStream.removeTrack(previous);
      this.mediaStream.addTrack(mic.mediaStreamTrack);
      // The SDK can reacquire the default device with browser defaults.
      await mic.applyConstraints({
        noiseSuppression: browserNoiseConstraint(this.audioPreferences) ||
          (effectiveNoiseEngine(this.audioPreferences) === 'rnnoise' && !this.inputProcessor?.rnnoiseActive),
        echoCancellation: this.audioPreferences.echoCancellation, autoGainControl: this.audioPreferences.autoGainControl,
      });
    }
  }

  async setAudioPreferences(prefs: AudioPreferences) {
    const old = this.audioPreferences;
    const oldBrowserNs = browserNoiseConstraint(old) ||
      (effectiveNoiseEngine(old) === 'rnnoise' && !this.inputProcessor?.rnnoiseActive);
    this.audioPreferences = prefs;
    const mic = this.micTrackLK;
    if (mic && this.directMic && (old.inputVolume !== prefs.inputVolume || old.autoSensitivity !== prefs.autoSensitivity ||
        old.noiseEngine !== prefs.noiseEngine || old.noiseSuppression !== prefs.noiseSuppression)) {
      const previous = mic.mediaStreamTrack;
      previous.enabled = false;
      await this.attachMicProcessor(mic);
      if (this.micTrackLK !== mic) return;
      this.mediaStream.removeTrack(previous);
      this.mediaStream.addTrack(mic.mediaStreamTrack);
      previous.enabled = this.micOn && !mic.isMuted;
    }
    await this.inputProcessor?.updatePreferences(prefs);
    const wantsRnnoise = effectiveNoiseEngine(prefs) === "rnnoise";
    const fallbackBrowserNs = wantsRnnoise && !this.inputProcessor?.rnnoiseActive;
    const nextBrowserNs = browserNoiseConstraint(prefs) || !!fallbackBrowserNs;
    if (this.micTrackLK && (oldBrowserNs !== nextBrowserNs || old.echoCancellation !== prefs.echoCancellation || old.autoGainControl !== prefs.autoGainControl)) {
      await this.micTrackLK.applyConstraints({
        noiseSuppression: nextBrowserNs,
        echoCancellation: prefs.echoCancellation,
        autoGainControl: prefs.autoGainControl,
      });
    }
  }

  // Hiding a watched screen leaves the audio subscription untouched.
  setScreenHidden(userId: string, hidden: boolean) {
    if (userId === this.myId || this.hiddenScreens.has(userId) === hidden) return;
    if (hidden) this.hiddenScreens.add(userId);
    else this.hiddenScreens.delete(userId);
    const pub = this.remote(userId)?.getTrackPublication(Track.Source.ScreenShare) as RemoteTrackPublication | undefined;
    const receive = this.watchedScreenIds.has(userId) && !hidden;
    if (pub && pub.isSubscribed !== receive) pub.setSubscribed(receive);
  }

  setScreenSubscribed(userId: string, subscribed: boolean) {
    if (userId === this.myId) return;
    if (subscribed) this.watchedScreenIds.add(userId);
    else { this.watchedScreenIds.delete(userId); this.hiddenScreens.delete(userId); }
    const participant = this.remote(userId);
    if (!participant) return;
    for (const source of [Track.Source.ScreenShare, Track.Source.ScreenShareAudio]) {
      const pub = participant.getTrackPublication(source) as RemoteTrackPublication | undefined;
      const receive = subscribed && (source !== Track.Source.ScreenShare || !this.hiddenScreens.has(userId));
      if (pub && pub.isSubscribed !== receive) {
        pub.setSubscribed(receive);
        if (!receive && pub.track) {
          this.streamCache.delete(pub.track.mediaStreamTrack.id);
        }
      }
    }
    this.onchange();
  }

  setScreenQuality(userId: string, level: 'high' | 'medium' | 'low') {
    if (userId === this.myId) return;
    const pub = this.remote(userId)?.getTrackPublication(Track.Source.ScreenShare) as RemoteTrackPublication | undefined;
    if (!pub?.isSubscribed) return;
    const q = level === 'high' ? VideoQuality.HIGH : level === 'medium' ? VideoQuality.MEDIUM : VideoQuality.LOW;
    try { pub.setVideoQuality(q); } catch { /* single-layer screen share ignores quality switch */ }
  }

  /** Captura um único frame leve (JPEG <= 320x180) da transmissão local sem criar conexão extra. */
  async captureScreenThumbnail(): Promise<string | null> {
    const stream = this.screenStream;
    const track = stream?.getVideoTracks()[0];
    if (!stream || !track || track.readyState !== 'live') return null;
    try {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (!video.videoWidth || !video.videoHeight) {
        video.srcObject = null;
        return null;
      }
      const maxW = 320;
      const maxH = 180;
      const scale = Math.min(1, maxW / video.videoWidth, maxH / video.videoHeight);
      const w = Math.max(2, Math.round(video.videoWidth * scale));
      const h = Math.max(2, Math.round(video.videoHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) { video.srcObject = null; return null; }
      ctx.drawImage(video, 0, 0, w, h);
      video.pause();
      video.srcObject = null;
      const dataUrl = canvas.toDataURL('image/jpeg', 0.62);
      return dataUrl.length <= 120_000 ? dataUrl : null;
    } catch {
      return null;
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
    if (!s || s.getTracks()[0] !== track.mediaStreamTrack) {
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
    this.stopVoiceTransport?.();
    this.stopVoiceTransport = undefined;
    this.generation++;
    void this.room?.disconnect();
    this.room = null;
    this.streamCache.clear();
    this.qualityMap.clear();
    this.hiddenScreens.clear();
    this.watchedScreenIds.clear();
    this.screenOn = false;
    this.screenHasAudio = false;
    this.screenLabel = "";
    this.screenStream = null;
  }

  stopAll() {
    this.directMic = false;
    this.micClock.reset();
    window.clearInterval(this.micTimer);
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
    this.inputProcessor = null;
    if (this.audioContext) { void this.audioContext.close(); this.audioContext = null; }
  }
}
