import {
  loadRnnoise,
  NoiseGateWorkletNode,
  RnnoiseWorkletNode,
} from '@sapphi-red/web-noise-suppressor';
import type { AudioProcessorOptions } from 'livekit-client';
import { canProcessFrames, VoiceFrames } from './voiceFrames';
import noiseGateWorkletUrl from '@sapphi-red/web-noise-suppressor/noiseGateWorklet.js?url';
import rnnoiseWorkletUrl from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';
import rnnoiseWasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import rnnoiseSimdWasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';

export type NoiseEngine = 'rnnoise' | 'browser' | 'off';
export type InputProfile = 'voice-isolation' | 'studio' | 'custom';

export interface AudioPreferences {
  noiseSuppression: boolean;
  noiseEngine: NoiseEngine;
  echoCancellation: boolean;
  autoGainControl: boolean;
  inputProfile: InputProfile;
  autoSensitivity: boolean;
  sensitivityDb: number;
  inputVolume: number;
}

export const DEFAULT_AUDIO_PREFERENCES: AudioPreferences = {
  noiseSuppression: true,
  noiseEngine: 'rnnoise',
  echoCancellation: true,
  autoGainControl: true,
  inputProfile: 'voice-isolation',
  autoSensitivity: true,
  sensitivityDb: -48,
  inputVolume: 130,
};

let cachedWasmPromise: Promise<ArrayBuffer> | null = null;
const loadedContexts = new WeakMap<BaseAudioContext, Promise<void>>();
const blobUrls = new Map<string, string>();

async function resolveWorkletModuleUrl(assetUrl: string): Promise<string> {
  if (!assetUrl.startsWith('data:')) return assetUrl;
  const existing = blobUrls.get(assetUrl);
  if (existing) return existing;
  const res = await fetch(assetUrl);
  const code = await res.text();
  const objectUrl = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
  blobUrls.set(assetUrl, objectUrl);
  return objectUrl;
}

function getRnnoiseBinary(): Promise<ArrayBuffer> {
  if (!cachedWasmPromise) {
    cachedWasmPromise = loadRnnoise({
      url: rnnoiseWasmUrl,
      simdUrl: rnnoiseSimdWasmUrl,
    }).catch((err) => {
      cachedWasmPromise = null;
      throw err;
    });
  }
  return cachedWasmPromise;
}

async function ensureWorkletsLoaded(ctx: BaseAudioContext): Promise<void> {
  const existing = loadedContexts.get(ctx);
  if (existing) return existing;
  const loader = (async () => {
    if (!ctx.audioWorklet) throw new Error('AudioWorklet indisponível neste navegador.');
    const [rnUrl, ngUrl] = await Promise.all([
      resolveWorkletModuleUrl(rnnoiseWorkletUrl),
      resolveWorkletModuleUrl(noiseGateWorkletUrl),
    ]);
    await Promise.all([
      ctx.audioWorklet.addModule(rnUrl),
      ctx.audioWorklet.addModule(ngUrl),
    ]);
  })().catch((err) => {
    loadedContexts.delete(ctx);
    throw err;
  });
  loadedContexts.set(ctx, loader);
  return loader;
}

export function createAudioContext48k(): AudioContext {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  try {
    return new AC({ sampleRate: 48000, latencyHint: 0.02 });
  } catch {
    return new AC();
  }
}

export function effectiveNoiseEngine(prefs: AudioPreferences): NoiseEngine {
  if (!prefs.noiseSuppression || prefs.noiseEngine === 'off') return 'off';
  return prefs.noiseEngine || 'rnnoise';
}

export function browserNoiseConstraint(prefs: AudioPreferences): boolean {
  return effectiveNoiseEngine(prefs) === 'browser';
}

export function voiceProcessingCapabilities() {
  const hasWorklet = typeof AudioWorkletNode !== 'undefined';
  const hasWasm = typeof WebAssembly !== 'undefined';
  const supported = typeof navigator !== 'undefined' ? navigator.mediaDevices?.getSupportedConstraints?.() || {} : {};
  return {
    rnnoiseReady: hasWorklet && hasWasm,
    echoCancellation: !!supported.echoCancellation,
    autoGainControl: !!supported.autoGainControl,
    browserNoiseSuppression: !!supported.noiseSuppression,
    outputSelect: typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype,
    screenShare: typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia,
  };
}

export class InputAudioProcessor {
  name = 'resenhacast-voice-processor';
  processedTrack?: MediaStreamTrack;
  rnnoiseActive = false;
  fallbackReason = '';

  private ctx?: AudioContext;
  private lifecycle = 0;
  private failedWorklet?: 'rnnoise' | 'gate';
  private input?: MediaStreamTrack;
  private frames?: VoiceFrames;
  private useCompatibilityPath = false;
  get clock() { return this.frames ? this.frames.frames / 100 : this.ctx?.currentTime; }
  get framePath() { return !!this.frames; }
  framesFailed = false;
  async switchToWebAudio() {
    if (!this.input || !this.ctx || !this.frames) return;
    const current = this.frames;
    this.useCompatibilityPath = true;
    this.frames = undefined;
    this.framesFailed = false;
    // Keep the existing microphone and LiveKit publication. Never let the SDK
    // substitute the raw input while the manual gate is being constructed.
    current.dispose();
    await this.initGraph(this.ctx, this.input);
  }
  get captureMuted() {
    return !!this.input?.muted && this.input.readyState === 'live';
  }
  get captureUnavailable() {
    return !!this.input && (this.input.muted || this.input.readyState === 'ended');
  }

  // Device changes can restart the processor without an audioContext in the SDK.
  // Keep one context per call and only resume a live, deliberately enabled input.
  resume() {
    if (!this.frames && this.input?.enabled && this.ctx?.state === 'suspended') void this.ctx.resume().catch(() => {});
  }

  private handleProcessorError = (event: Event) => {
    if (event.target !== this.rnnoise && event.target !== this.noiseGate) return;
    this.failedWorklet = event.target === this.noiseGate ? 'gate' : 'rnnoise';
    this.fallbackReason = 'O processador de áudio parou. Usando supressão do navegador quando habilitada.';
    void this.rebuildChain().then(() => this.onFailure?.());
  };
  onFailure?: () => void;
  private source?: MediaStreamAudioSourceNode;
  private rnnoise?: RnnoiseWorkletNode;
  private noiseGate?: NoiseGateWorkletNode;
  private gain?: GainNode;
  private destination?: MediaStreamAudioDestinationNode;
  private prefs: AudioPreferences;
  private currentGateDb: number | null = null;
  private configuring = false;
  private pendingReconfigure = false;

  constructor(prefs: AudioPreferences) {
    this.prefs = { ...prefs };
  }

  async init(options: AudioProcessorOptions) {
    const ctx = options?.audioContext ?? this.ctx ?? createAudioContext48k();
    this.ctx = ctx;
    this.input = options.track;
    this.framesFailed = false;
    this.failedWorklet = undefined;
    if (!this.useCompatibilityPath && canProcessFrames(options.track)) {
      const lifecycle = this.lifecycle;
      try {
        const binary = await getRnnoiseBinary();
        if (this.lifecycle !== lifecycle) return;
        const frames = new VoiceFrames();
        this.frames = frames;
        await frames.start(options.track, this.prefs, binary, () => {
          if (this.frames === frames) this.framesFailed = true;
        });
        if (this.lifecycle !== lifecycle) return;
        this.processedTrack = frames.track;
        if (ctx.state === 'running') await ctx.suspend().catch(() => {});
        if (this.lifecycle !== lifecycle) return;
        this.rnnoiseActive = effectiveNoiseEngine(this.prefs) === 'rnnoise';
        this.fallbackReason = '';
        return;
      } catch {
        if (this.lifecycle !== lifecycle) return;
        this.frames?.dispose();
        this.frames = undefined;
      }
    }
    await this.initGraph(ctx, options.track);
  }

  private async initGraph(ctx: AudioContext, input: MediaStreamTrack) {
    this.source = ctx.createMediaStreamSource(new MediaStream([input]));
    this.gain = ctx.createGain();
    this.destination = ctx.createMediaStreamDestination();
    this.destination.channelCount = 1;
    this.gain.gain.value = Math.max(0, Math.min(2, this.prefs.inputVolume / 100));
    this.processedTrack = this.destination.stream.getAudioTracks()[0];
    this.source.connect(this.gain).connect(this.destination);
    if (ctx.state === 'suspended') await ctx.resume();
    await this.rebuildChain();
  }

  async restart(options: AudioProcessorOptions) {
    const audioContext = options.audioContext ?? this.ctx;
    await this.destroy();
    await this.init({ ...options, audioContext });
  }

  async updatePreferences(next: AudioPreferences) {
    const prev = this.prefs;
    this.prefs = { ...next };
    if (this.frames) {
      this.frames.configure(this.prefs);
      this.rnnoiseActive = effectiveNoiseEngine(this.prefs) === 'rnnoise';
      return;
    }
    if (this.gain) {
      this.gain.gain.setTargetAtTime(Math.max(0, Math.min(2, next.inputVolume / 100)), this.gain.context.currentTime, 0.008);
    }
    const engineChanged = effectiveNoiseEngine(prev) !== effectiveNoiseEngine(next);
    const gateChanged = prev.autoSensitivity !== next.autoSensitivity || prev.sensitivityDb !== next.sensitivityDb;
    if (engineChanged || gateChanged) this.failedWorklet = undefined;
    if (this.ctx && (engineChanged || gateChanged)) {
      await this.rebuildChain();
    }
  }

  private async rebuildChain() {
    if (!this.ctx || !this.source || !this.gain) return;
    if (this.configuring) {
      this.pendingReconfigure = true;
      return;
    }
    this.configuring = true;
    try {
      const lifecycle = this.lifecycle;
      const wantRnnoise = !this.failedWorklet && effectiveNoiseEngine(this.prefs) === 'rnnoise';
      const wantGate = this.failedWorklet !== 'gate' && !this.prefs.autoSensitivity;
      const targetGateDb = Math.max(-80, Math.min(0, this.prefs.sensitivityDb));

      let nextRnnoise = this.rnnoise;
      let nextGate = this.noiseGate;
      let rnReady = false;

      if (wantRnnoise || wantGate) {
        try {
          if (this.ctx.sampleRate !== 48000 && wantRnnoise) {
            throw new Error(`Taxa ${this.ctx.sampleRate}Hz diferente de 48kHz.`);
          }
          await ensureWorkletsLoaded(this.ctx);
          if (this.lifecycle !== lifecycle) return;
          if (wantRnnoise && !nextRnnoise) {
            const wasmBinary = await getRnnoiseBinary();
            if (this.lifecycle !== lifecycle) return;
            nextRnnoise = new RnnoiseWorkletNode(this.ctx, { maxChannels: 1, wasmBinary });
            nextRnnoise.onprocessorerror = this.handleProcessorError;
          }
          if (wantGate && (!nextGate || this.currentGateDb !== targetGateDb)) {
            nextGate?.disconnect();
            nextGate = new NoiseGateWorkletNode(this.ctx, {
              openThreshold: targetGateDb,
              closeThreshold: Math.max(-84, targetGateDb - 5),
              holdMs: 180,
              maxChannels: 1,
            });
            nextGate.onprocessorerror = this.handleProcessorError;
            this.currentGateDb = targetGateDb;
          }
          rnReady = wantRnnoise && !!nextRnnoise;
          this.fallbackReason = '';
        } catch (err) {
          this.fallbackReason = (err as Error)?.message || 'AudioWorklet indisponível.';
          if (wantRnnoise) {
            nextRnnoise?.destroy();
            nextRnnoise?.disconnect();
            nextRnnoise = undefined;
          }
          rnReady = false;
        }
      }

      if (!wantRnnoise && nextRnnoise) {
        nextRnnoise.disconnect();
        nextRnnoise.destroy();
        nextRnnoise = undefined;
      }
      if (!wantGate && nextGate) {
        nextGate.disconnect();
        nextGate = undefined;
        this.currentGateDb = null;
      }

      if (!this.source || !this.gain) return;
      this.source.disconnect();
      nextRnnoise?.disconnect();
      nextGate?.disconnect();

      let tail: AudioNode = this.source;
      if (wantRnnoise && nextRnnoise) {
        tail.connect(nextRnnoise);
        tail = nextRnnoise;
      }
      if (wantGate && nextGate) {
        tail.connect(nextGate);
        tail = nextGate;
      }
      tail.connect(this.gain);

      this.rnnoise = nextRnnoise;
      this.noiseGate = nextGate;
      this.rnnoiseActive = rnReady;
    } finally {
      this.configuring = false;
      if (this.pendingReconfigure) {
        this.pendingReconfigure = false;
        void this.rebuildChain();
      }
    }
  }

  async destroy() {
    this.lifecycle++;
    this.frames?.dispose();
    this.frames = undefined;
    this.input = undefined;
    this.source?.disconnect();
    this.rnnoise?.disconnect();
    this.rnnoise?.destroy();
    this.noiseGate?.disconnect();
    this.gain?.disconnect();
    this.processedTrack?.stop();
    this.source = undefined;
    this.rnnoise = undefined;
    this.noiseGate = undefined;
    this.gain = undefined;
    this.destination = undefined;
    this.processedTrack = undefined;
    this.rnnoiseActive = false;
    this.currentGateDb = null;
    this.ctx = undefined;
  }
}

export interface MicTestSession {
  setPreferences: (prefs: AudioPreferences) => Promise<void>;
  setMonitor: (enabled: boolean) => void;
  stop: () => void;
}

export async function startProcessedMicTest(
  prefs: AudioPreferences,
  micDeviceId: string,
  monitorEnabled: boolean,
  onMeter: (reading: { level: number; db: number; rnnoiseActive: boolean }) => void,
): Promise<MicTestSession> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: micDeviceId ? { exact: micDeviceId } : undefined,
      noiseSuppression: browserNoiseConstraint(prefs),
      echoCancellation: prefs.echoCancellation,
      autoGainControl: prefs.autoGainControl,
    },
  });

  const ctx = createAudioContext48k();
  await ctx.resume();
  const track = stream.getAudioTracks()[0];
  let activePrefs = { ...prefs };

  const source = ctx.createMediaStreamSource(stream);
  const gain = ctx.createGain();
  gain.gain.value = Math.max(0, Math.min(2, prefs.inputVolume / 100));
  const monitorGain = ctx.createGain();
  monitorGain.gain.value = monitorEnabled ? 0.85 : 0;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.45;

  gain.connect(analyser);
  gain.connect(monitorGain).connect(ctx.destination);

  let rnnoise: RnnoiseWorkletNode | undefined;
  let noiseGate: NoiseGateWorkletNode | undefined;
  let rnnoiseActive = false;
  let currentGateDb: number | null = null;
  let closed = false;

  async function applyChain(next: AudioPreferences) {
    if (closed) return;
    activePrefs = { ...next };
    gain.gain.value = Math.max(0, Math.min(2, next.inputVolume / 100));
    const trackCurrent = stream.getAudioTracks()[0];
    if (trackCurrent) {
      void trackCurrent.applyConstraints({
        noiseSuppression: browserNoiseConstraint(next),
        echoCancellation: next.echoCancellation,
        autoGainControl: next.autoGainControl,
      }).catch(() => {});
    }

    const wantRnnoise = effectiveNoiseEngine(next) === 'rnnoise';
    const wantGate = !next.autoSensitivity;
    const gateDb = Math.max(-80, Math.min(0, next.sensitivityDb));

    if (wantRnnoise || wantGate) {
      try {
        if (ctx.sampleRate !== 48000 && wantRnnoise) throw new Error('48kHz required');
        await ensureWorkletsLoaded(ctx);
        if (closed) return;
        if (wantRnnoise && !rnnoise) {
          const wasmBinary = await getRnnoiseBinary();
          if (closed) return;
          rnnoise = new RnnoiseWorkletNode(ctx, { maxChannels: 1, wasmBinary });
        }
        if (wantGate && (!noiseGate || currentGateDb !== gateDb)) {
          noiseGate?.disconnect();
          noiseGate = new NoiseGateWorkletNode(ctx, {
            openThreshold: gateDb,
            closeThreshold: Math.max(-84, gateDb - 5),
            holdMs: 180,
            maxChannels: 1,
          });
          currentGateDb = gateDb;
        }
        rnnoiseActive = wantRnnoise && !!rnnoise;
      } catch {
        rnnoiseActive = false;
        if (wantRnnoise && rnnoise) {
          rnnoise.disconnect();
          rnnoise.destroy();
          rnnoise = undefined;
        }
      }
    }

    if (!wantRnnoise && rnnoise) {
      rnnoise.disconnect();
      rnnoise.destroy();
      rnnoise = undefined;
      rnnoiseActive = false;
    }
    if (!wantGate && noiseGate) {
      noiseGate.disconnect();
      noiseGate = undefined;
      currentGateDb = null;
    }

    source.disconnect();
    rnnoise?.disconnect();
    noiseGate?.disconnect();
    let tail: AudioNode = source;
    if (wantRnnoise && rnnoise) {
      tail.connect(rnnoise);
      tail = rnnoise;
    }
    if (wantGate && noiseGate) {
      tail.connect(noiseGate);
      tail = noiseGate;
    }
    tail.connect(gain);
  }

  source.connect(gain);
  await applyChain(activePrefs);

  const samples = new Float32Array(analyser.fftSize);
  let frame = 0;
  function tick() {
    if (closed) return;
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
    const rms = Math.sqrt(sum / samples.length);
    const db = rms > 0.00001 ? Math.max(-90, Math.min(0, 20 * Math.log10(rms))) : -90;
    const level = Math.max(0, Math.min(100, ((db + 72) / 72) * 100));
    onMeter({ level, db: Math.round(db), rnnoiseActive });
    frame = requestAnimationFrame(tick);
  }
  if (track) tick();

  return {
    setPreferences: applyChain,
    setMonitor: (enabled: boolean) => {
      monitorGain.gain.value = enabled ? 0.85 : 0;
    },
    stop: () => {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(frame);
      source.disconnect();
      rnnoise?.disconnect();
      rnnoise?.destroy();
      noiseGate?.disconnect();
      gain.disconnect();
      monitorGain.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => {});
    },
  };
}
