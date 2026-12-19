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
  "480-30": { width: 854, height: 480, frameRate: 30, maxBitrate: 1_500_000, label: "480p · 30 fps" },
  "480-60": { width: 854, height: 480, frameRate: 60, maxBitrate: 2_200_000, label: "480p · 60 fps" },
  "720-30": { width: 1280, height: 720, frameRate: 30, maxBitrate: 2_800_000, label: "720p · 30 fps" },
  "720-60": { width: 1280, height: 720, frameRate: 60, maxBitrate: 4_500_000, label: "720p · 60 fps" },
  "1080-30": { width: 1920, height: 1080, frameRate: 30, maxBitrate: 5_000_000, label: "1080p · 30 fps" },
  "1080-60": { width: 1920, height: 1080, frameRate: 60, maxBitrate: 8_000_000, label: "1080p · 60 fps" },
  "1440-30": { width: 2560, height: 1440, frameRate: 30, maxBitrate: 7_500_000, label: "1440p · 30 fps" },
  "1440-60": { width: 2560, height: 1440, frameRate: 60, maxBitrate: 11_000_000, label: "1440p · 60 fps" },
  "native-30": { width: 0, height: 0, frameRate: 30, maxBitrate: 8_000_000, label: "Nativa · 30 fps" },
  "native-60": { width: 0, height: 0, frameRate: 60, maxBitrate: 12_000_000, label: "Nativa · 60 fps" },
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

export class MediaRoom {
  private room: Room | null = null;
  private myId = "";
  private micTrackLK: LocalAudioTrack | null = null;
  private camTrackLK: LocalVideoTrack | null = null;
  private screenTrackLK: LocalVideoTrack | null = null;
  private screenAudioTrackLK: LocalAudioTrack | null = null;
  private screenAudioCtx: AudioContext | null = null;
  private screenAudioGain: GainNode | null = null;
  private screenLoopbackUnsub: (() => void) | null = null;
  private streamCache = new Map<string, MediaStream>();
  private qualityMap = new Map<string, ConnectionQuality>();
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
    void room.startAudio().catch(() => {});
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

  get isRnnoiseActive(): boolean {
    return !!this.inputProcessor?.rnnoiseActive;
  }

  get rnnoiseFallbackReason(): string {
    return this.inputProcessor?.fallbackReason || "";
  }

  warmupAudio() {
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
  async toggleMic(): Promise<boolean> {
    const generation = this.generation;
    if (!this.micTrackLK) {
      const baseAudio = {
        echoCancellation: this.audioPreferences.echoCancellation,
        noiseSuppression: browserNoiseConstraint(this.audioPreferences),
        autoGainControl: this.audioPreferences.autoGainControl,
      };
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
        this.audioContext ??= createAudioContext48k();
        if (this.audioContext.state === "suspended") await this.audioContext.resume();
        t.setAudioContext(this.audioContext);
        this.inputProcessor = new InputAudioProcessor(this.audioPreferences);
        await t.setProcessor(this.inputProcessor);
        if (effectiveNoiseEngine(this.audioPreferences) === "rnnoise" && !this.inputProcessor.rnnoiseActive) {
          log("RNNoise fallback para supressão do navegador:", this.inputProcessor.fallbackReason);
          await t.applyConstraints({
            echoCancellation: this.audioPreferences.echoCancellation,
            noiseSuppression: true,
            autoGainControl: this.audioPreferences.autoGainControl,
          }).catch(() => {});
        }
      } catch (err) {
        log("InputAudioProcessor fallback (usando áudio direto do microfone):", err);
        this.inputProcessor = null;
      }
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
    withAudio?: boolean;
    audioOnly?: boolean;
    sourceId?: string;
    audioVolume?: number;
    audioMode?: 'no-comms' | 'app' | 'system';
    audioTargetSourceId?: string;
  }): Promise<string> {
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
    const videoConstraints: MediaTrackConstraints = q.width > 0
      ? { width: { ideal: q.width }, height: { ideal: q.height }, frameRate: { ideal: q.frameRate } }
      : { frameRate: { ideal: q.frameRate } };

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

    const isDesktopCapture = Boolean(window.resenhaDesktop?.isDesktop && options?.sourceId);
    if (isDesktopCapture && options?.sourceId) {
      await window.resenhaDesktop!.selectScreenSource(options.sourceId, withAudio);
    }

    let capture: MediaStream;
    try {
      capture = isDesktopCapture
        ? await navigator.mediaDevices.getDisplayMedia({ video: videoConstraints, audio: false })
        : await navigator.mediaDevices.getDisplayMedia(primaryOpts);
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
    rawVideo.contentHint = this.screenFocus === 'motion' ? 'motion' : 'detail';
    // Browsers can ignore picker hints. Trust an audio track only when the
    // selected surface identifies itself as a browser tab or one application
    // window; discard it before publishing for a monitor or unknown surface.
    const surface =
      (rawVideo.getSettings() as (MediaTrackSettings & { displaySurface?: string }) | undefined)
        ?.displaySurface ?? "";
    let rawAudio = withAudio && (surface === 'browser' || surface === 'window') ? capture.getAudioTracks()[0] : undefined;
    for (const track of capture.getAudioTracks()) if (track !== rawAudio) track.stop();

    this.screenAudioWarning = "";
    let finalAudioTrack = rawAudio;
    if (isDesktopCapture && withAudio && options?.sourceId && window.resenhaDesktop?.loopback) {
      const lb = window.resenhaDesktop.loopback;
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) throw new Error('AudioContext indisponível');
        const ctx = new AC({ sampleRate: 48000 });
        ctx.onstatechange = () => {
          if (ctx.state === 'suspended' && this.screenAudioCtx === ctx) {
            void ctx.resume().catch(() => {});
          }
        };
        await ctx.audioWorklet.addModule('/pcm-capture-worklet.js?v=2');
        if (ctx.state === 'suspended') await ctx.resume();
        const node = new AudioWorkletNode(ctx, 'rc-pcm-capture', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });
        const gain = ctx.createGain();
        const vol = typeof options.audioVolume === 'number' ? options.audioVolume : 100;
        gain.gain.value = Math.max(0, Math.min(2.2, (vol / 100) * 1.4));
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -3.5;
        limiter.knee.value = 5;
        limiter.ratio.value = 14;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.08;
        const dest = ctx.createMediaStreamDestination();
        const silentKeepalive = ctx.createGain();
        silentKeepalive.gain.value = 0;
        node.connect(gain);
        gain.connect(limiter);
        limiter.connect(dest);
        // Keep Chromium's AudioWorklet render quantum pumping continuously
        limiter.connect(silentKeepalive);
        silentKeepalive.connect(ctx.destination);
        if (ctx.state === 'suspended') void ctx.resume().catch(() => {});

        this.screenAudioCtx = ctx;
        this.screenAudioGain = gain;
        this.screenLoopbackUnsub = lb.onData((chunk) => {
          const view = chunk instanceof Uint8Array
            ? chunk
            : ArrayBuffer.isView(chunk)
              ? new Uint8Array((chunk as ArrayBufferView).buffer, (chunk as ArrayBufferView).byteOffset, (chunk as ArrayBufferView).byteLength)
              : new Uint8Array(chunk as ArrayBuffer);
          const usable = view.byteLength - (view.byteLength % 8);
          if (usable <= 0) return;
          const copy = new Uint8Array(usable);
          copy.set(view.subarray(0, usable));
          node.port.postMessage(copy.buffer, [copy.buffer]);
        });

        const started = await lb.start(options.sourceId, {
          audioMode: options.audioMode,
          audioTargetSourceId: options.audioTargetSourceId,
        });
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
    } else if (rawAudio && typeof options?.audioVolume === 'number') {
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) throw new Error('no AudioContext');
        const ctx = new AC();
        const src = ctx.createMediaStreamSource(new MediaStream([rawAudio]));
        const gain = ctx.createGain();
        gain.gain.value = Math.max(0, Math.min(2.0, options.audioVolume / 100));
        const dest = ctx.createMediaStreamDestination();
        src.connect(gain);
        gain.connect(dest);
        this.screenAudioCtx = ctx;
        this.screenAudioGain = gain;
        finalAudioTrack = dest.stream.getAudioTracks()[0] || rawAudio;
      } catch {}
    }

    if (audioOnly && !finalAudioTrack) {
      capture.getTracks().forEach(track => track.stop());
      throw new Error('Para transmitir só o som, escolha uma aba ou janela e habilite o áudio dela.');
    }
    const video = audioOnly ? null : new LocalVideoTrack(rawVideo, undefined, false);
    if (video) video.source = Track.Source.ScreenShare;
    if (audioOnly) rawVideo.stop();
    const audio = finalAudioTrack ? new LocalAudioTrack(finalAudioTrack, undefined, false) : null;
    if (audio) audio.source = Track.Source.ScreenShareAudio;
    try {
      if (video) await room.localParticipant.publishTrack(video, { source: Track.Source.ScreenShare, screenShareEncoding: { maxBitrate: q.maxBitrate, maxFramerate: q.frameRate } });
      if (audio) await room.localParticipant.publishTrack(audio, { source: Track.Source.ScreenShareAudio, dtx: false, red: false });
    } catch (error) { video?.stop(); audio?.stop(); throw error; }
    if (generation !== this.generation) { video?.stop(); audio?.stop(); throw new Error('Compartilhamento cancelado.'); }
    this.screenTrackLK = video;
    this.screenAudioTrackLK = audio;
    this.screenOn = true;
    this.screenAudioOnly = audioOnly;
    this.screenHasAudio = !!audio;
    this.screenAudioOn = this.screenHasAudio;
    this.screenStream = video ? new MediaStream([video.mediaStreamTrack]) : null;
    const endedSource = audioOnly ? rawAudio! : rawVideo;
    endedSource.addEventListener("ended", () => {
        this.stopScreen();
        this.onScreenEnded?.();
      });
    this.onchange();
    return surface;
  }

  stopScreen() {
    if (!this.screenOn) return;
    const video = this.screenTrackLK, audio = this.screenAudioTrackLK;
    this.screenTrackLK = null; this.screenAudioTrackLK = null;
    this.screenOn = false;
    this.screenAudioOnly = false;
    this.screenHasAudio = false;
    this.screenAudioWarning = "";
    this.screenStream = null;
    if (video) { void this.room?.localParticipant.unpublishTrack(video.mediaStreamTrack); video.stop(); }
    if (audio) { void this.room?.localParticipant.unpublishTrack(audio.mediaStreamTrack); audio.stop(); }
    if (this.screenLoopbackUnsub) { this.screenLoopbackUnsub(); this.screenLoopbackUnsub = null; }
    void window.resenhaDesktop?.loopback?.stop?.().catch?.(() => {});
    if (this.screenAudioCtx) { void this.screenAudioCtx.close().catch(() => {}); this.screenAudioCtx = null; this.screenAudioGain = null; }
    this.onchange();
  }

  setScreenAudio(on: boolean) {
    const t = this.screenAudioTrackLK;
    if (t) void (on ? t.unmute() : t.mute());
    this.screenAudioOn = on && !!t;
  }

  setScreenAudioVolume(volume: number) {
    if (this.screenAudioGain) {
      this.screenAudioGain.gain.value = Math.max(0, Math.min(2.2, (volume / 100) * 1.4));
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
    this.micDeviceId = deviceId;
    if (this.micTrackLK) {
      await this.micTrackLK.restartTrack({
        echoCancellation: this.audioPreferences.echoCancellation,
        noiseSuppression: browserNoiseConstraint(this.audioPreferences),
        autoGainControl: this.audioPreferences.autoGainControl,
        deviceId: deviceId ? { exact: deviceId } : undefined,
      });
    }
  }

  async setAudioPreferences(prefs: AudioPreferences) {
    const old = this.audioPreferences;
    this.audioPreferences = prefs;
    await this.inputProcessor?.updatePreferences(prefs);
    const wantsRnnoise = effectiveNoiseEngine(prefs) === "rnnoise";
    const fallbackBrowserNs = wantsRnnoise && this.inputProcessor && !this.inputProcessor.rnnoiseActive;
    const oldBrowserNs = browserNoiseConstraint(old);
    const nextBrowserNs = browserNoiseConstraint(prefs) || !!fallbackBrowserNs;
    if (this.micTrackLK && (oldBrowserNs !== nextBrowserNs || old.echoCancellation !== prefs.echoCancellation || old.autoGainControl !== prefs.autoGainControl)) {
      await this.micTrackLK.applyConstraints({
        noiseSuppression: nextBrowserNs,
        echoCancellation: prefs.echoCancellation,
        autoGainControl: prefs.autoGainControl,
      });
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
    this.inputProcessor = null;
    if (this.audioContext) { void this.audioContext.close(); this.audioContext = null; }
  }
}
