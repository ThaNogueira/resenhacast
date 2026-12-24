// Sound engine for ResenhaCast UI cues:
// Uses the official custom MP3 audio files in /sounds/*.mp3 routed through a gentle
// DynamicsCompressorNode, with Web Audio synthesized fallbacks for auxiliary cues.

export type SoundCue =
  | 'startup'
  | 'join'
  | 'leave'
  | 'peerJoin'
  | 'peerLeave'
  | 'mute'
  | 'unmute'
  | 'deafen'
  | 'undeafen'
  | 'camOn'
  | 'camOff'
  | 'screenStart'
  | 'screenStop'
  | 'viewerJoin'
  | 'viewerLeave'
  | 'cinemaStart'
  | 'cinemaEnd'
  | 'message'
  | 'dm'
  | 'mention'
  | 'reaction'
  | 'radio'
  | 'error'
  | 'ringtone';

const SOUND_FILES: Partial<Record<SoundCue, { url: string; gain: number }>> = {
  startup: { url: '/sounds/startup.mp3', gain: 0.72 },
  join: { url: '/sounds/join-call.mp3', gain: 0.85 },
  leave: { url: '/sounds/leave-call.mp3', gain: 0.85 },
  peerJoin: { url: '/sounds/join-call.mp3', gain: 0.78 },
  peerLeave: { url: '/sounds/leave-call.mp3', gain: 0.85 },
  mute: { url: '/sounds/mute-mic.mp3', gain: 0.85 },
  unmute: { url: '/sounds/unmute-mic.mp3', gain: 0.85 },
  screenStart: { url: '/sounds/stream-start.mp3', gain: 0.82 },
  screenStop: { url: '/sounds/end-live.mp3', gain: 0.82 },
  viewerJoin: { url: '/sounds/spec-join.mp3', gain: 0.75 },
  viewerLeave: { url: '/sounds/spec-leave.mp3', gain: 0.75 },
  cinemaStart: { url: '/sounds/cinema-start.mp3', gain: 0.80 },
  cinemaEnd: { url: '/sounds/cinema-end.mp3', gain: 0.80 },
  mention: { url: '/sounds/alert.mp3', gain: 0.85 },
  dm: { url: '/sounds/alert.mp3', gain: 0.80 },
  error: { url: '/sounds/error.mp3', gain: 0.85 },
  ringtone: { url: '/sounds/ringtone.mp3', gain: 0.75 },
};

let ctx: AudioContext | null = null;
let cueOut: DynamicsCompressorNode | null = null;
let masterEnabled = true;
let masterVolume = 1.0; // 0..1
const lastPlayed = new Map<string, number>();
const decodedBuffers = new Map<string, AudioBuffer>();
const inflightLoads = new Map<string, Promise<AudioBuffer | null>>();

export function setSoundPreferences(enabled: boolean, volumePct: number) {
  masterEnabled = enabled;
  masterVolume = Math.max(0, Math.min(1, volumePct / 100));
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx || ctx.state === 'closed') {
    ctx = new AC();
    cueOut = null;
    decodedBuffers.clear();
  }
  if (!cueOut) {
    cueOut = ctx.createDynamicsCompressor();
    cueOut.threshold.value = -4;
    cueOut.knee.value = 6;
    cueOut.ratio.value = 12;
    cueOut.attack.value = 0.002;
    cueOut.release.value = 0.08;
    cueOut.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

async function loadAudioBuffer(c: AudioContext, url: string): Promise<AudioBuffer | null> {
  const cached = decodedBuffers.get(url);
  if (cached) return cached;
  const existing = inflightLoads.get(url);
  if (existing) return existing;
  const promise = fetch(url)
    .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((buf) => c.decodeAudioData(buf))
    .then((decoded) => {
      decodedBuffers.set(url, decoded);
      inflightLoads.delete(url);
      return decoded;
    })
    .catch(() => {
      inflightLoads.delete(url);
      return null;
    });
  inflightLoads.set(url, promise);
  return promise;
}

function playBuffer(c: AudioContext, buffer: AudioBuffer, gainScale: number) {
  if (!masterEnabled || masterVolume <= 0 || c.state === 'closed') return;
  const src = c.createBufferSource();
  src.buffer = buffer;
  const gain = c.createGain();
  gain.gain.value = Math.max(0.0001, Math.min(1.5, masterVolume * gainScale));
  src.connect(gain);
  gain.connect(cueOut || c.destination);
  src.start();
}

interface ToneSpec {
  freq: number;
  endFreq?: number;
  delay?: number;
  dur: number;
  gain: number;
  type?: OscillatorType;
  overtone?: number;
  lpf?: number;
}

function scheduleTone(c: AudioContext, baseTime: number, spec: ToneSpec) {
  const start = baseTime + (spec.delay || 0);
  const stop = start + spec.dur;

  const osc = c.createOscillator();
  osc.type = spec.type || 'sine';
  osc.frequency.setValueAtTime(spec.freq, start);
  if (spec.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, spec.endFreq), stop);
  }

  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(spec.lpf || 3800, start);
  filter.Q.setValueAtTime(0.7, start);

  const env = c.createGain();
  const peak = Math.min(0.95, Math.max(0.0001, spec.gain * masterVolume * 2.25));
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(peak, start + Math.min(0.014, spec.dur * 0.25));
  env.gain.exponentialRampToValueAtTime(0.0001, stop);

  osc.connect(filter);
  filter.connect(env);
  env.connect(cueOut || c.destination);

  osc.start(start);
  osc.stop(stop + 0.02);

  if (spec.overtone) {
    const sub = c.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(spec.freq * spec.overtone, start);
    if (spec.endFreq) {
      sub.frequency.exponentialRampToValueAtTime(Math.max(40, spec.endFreq * spec.overtone), stop);
    }
    const subEnv = c.createGain();
    subEnv.gain.setValueAtTime(0.0001, start);
    subEnv.gain.linearRampToValueAtTime(peak * 0.22, start + 0.012);
    subEnv.gain.exponentialRampToValueAtTime(0.0001, start + spec.dur * 0.65);

    sub.connect(subEnv);
    subEnv.connect(filter);

    sub.start(start);
    sub.stop(stop + 0.02);
  }
}

const FALLBACK_TONES: Record<SoundCue, ToneSpec[]> = {
  startup: [
    { freq: 523.25, delay: 0.00, dur: 0.18, gain: 0.12, overtone: 2, lpf: 3400 },
    { freq: 783.99, delay: 0.08, dur: 0.26, gain: 0.12, overtone: 2, lpf: 4000 },
  ],
  join: [
    { freq: 523.25, delay: 0.00, dur: 0.20, gain: 0.14, overtone: 2, lpf: 3400 },
    { freq: 659.25, delay: 0.06, dur: 0.22, gain: 0.13, overtone: 2, lpf: 3600 },
    { freq: 783.99, delay: 0.12, dur: 0.26, gain: 0.12, overtone: 2, lpf: 3800 },
  ],
  leave: [
    { freq: 783.99, delay: 0.00, dur: 0.17, gain: 0.12, overtone: 2, lpf: 2600 },
    { freq: 523.25, delay: 0.10, dur: 0.24, gain: 0.11, lpf: 1800 },
  ],
  peerJoin: [
    { freq: 659.25, delay: 0.00, dur: 0.14, gain: 0.09, overtone: 2, lpf: 3000 },
    { freq: 987.77, delay: 0.065, dur: 0.22, gain: 0.09, overtone: 2, lpf: 3400 },
  ],
  peerLeave: [
    { freq: 739.99, delay: 0.00, dur: 0.13, gain: 0.08, lpf: 2200 },
    { freq: 493.88, delay: 0.065, dur: 0.20, gain: 0.08, lpf: 1800 },
  ],
  mute: [{ freq: 480, endFreq: 310, delay: 0.00, dur: 0.085, gain: 0.13, type: 'triangle', lpf: 1500 }],
  unmute: [{ freq: 440, endFreq: 660, delay: 0.00, dur: 0.09, gain: 0.12, overtone: 2, lpf: 3200 }],
  deafen: [
    { freq: 523.25, delay: 0.00, dur: 0.11, gain: 0.12, lpf: 1800 },
    { freq: 329.63, endFreq: 246.94, delay: 0.055, dur: 0.18, gain: 0.13, type: 'triangle', lpf: 1100 },
  ],
  undeafen: [
    { freq: 392.00, delay: 0.00, dur: 0.12, gain: 0.10, lpf: 2600 },
    { freq: 587.33, delay: 0.05, dur: 0.16, gain: 0.11, overtone: 2, lpf: 3600 },
    { freq: 783.99, delay: 0.10, dur: 0.24, gain: 0.10, overtone: 2, lpf: 4200 },
  ],
  camOn: [
    { freq: 587.33, delay: 0.00, dur: 0.10, gain: 0.09, overtone: 2, lpf: 3200 },
    { freq: 880.00, delay: 0.045, dur: 0.16, gain: 0.09, lpf: 3600 },
  ],
  camOff: [{ freq: 659.25, endFreq: 440.00, delay: 0.00, dur: 0.12, gain: 0.09, lpf: 2000 }],
  screenStart: [
    { freq: 587.33, delay: 0.00, dur: 0.22, gain: 0.10, overtone: 2, lpf: 3500 },
    { freq: 880.00, delay: 0.05, dur: 0.26, gain: 0.10, overtone: 2, lpf: 4000 },
  ],
  screenStop: [
    { freq: 880.00, delay: 0.00, dur: 0.14, gain: 0.09, lpf: 2400 },
    { freq: 587.33, delay: 0.06, dur: 0.22, gain: 0.09, lpf: 1900 },
  ],
  viewerJoin: [
    { freq: 783.99, delay: 0.00, dur: 0.11, gain: 0.08, overtone: 2, lpf: 3800 },
    { freq: 1046.50, delay: 0.055, dur: 0.19, gain: 0.085, overtone: 1.5, lpf: 4200 },
  ],
  viewerLeave: [
    { freq: 698.46, delay: 0.00, dur: 0.10, gain: 0.065, lpf: 2400 },
    { freq: 523.25, delay: 0.05, dur: 0.16, gain: 0.065, lpf: 1900 },
  ],
  cinemaStart: [
    { freq: 523.25, delay: 0.00, dur: 0.18, gain: 0.10, overtone: 2, lpf: 3500 },
    { freq: 783.99, delay: 0.08, dur: 0.24, gain: 0.10, overtone: 2, lpf: 4000 },
  ],
  cinemaEnd: [
    { freq: 783.99, delay: 0.00, dur: 0.16, gain: 0.09, lpf: 2400 },
    { freq: 523.25, delay: 0.08, dur: 0.22, gain: 0.09, lpf: 1900 },
  ],
  message: [{ freq: 783.99, endFreq: 1046.50, delay: 0.00, dur: 0.09, gain: 0.065, lpf: 3200 }],
  dm: [
    { freq: 587.33, delay: 0.00, dur: 0.13, gain: 0.12, overtone: 2, lpf: 4000 },
    { freq: 880.00, delay: 0.07, dur: 0.16, gain: 0.12, overtone: 2, lpf: 4400 },
  ],
  mention: [
    { freq: 880.00, delay: 0.00, dur: 0.12, gain: 0.135, overtone: 2, lpf: 4600 },
    { freq: 1318.51, delay: 0.075, dur: 0.24, gain: 0.125, overtone: 1.5, lpf: 5000 },
  ],
  reaction: [
    { freq: 880.00, delay: 0.00, dur: 0.09, gain: 0.06, overtone: 2, lpf: 3800 },
    { freq: 1318.51, delay: 0.045, dur: 0.15, gain: 0.055, lpf: 4200 },
  ],
  radio: [
    { freq: 330.00, endFreq: 493.88, delay: 0.00, dur: 0.14, gain: 0.09, type: 'triangle', lpf: 2200 },
    { freq: 659.25, delay: 0.06, dur: 0.22, gain: 0.08, overtone: 2, lpf: 3000 },
  ],
  error: [
    { freq: 320, endFreq: 210, delay: 0.00, dur: 0.16, gain: 0.12, type: 'triangle', lpf: 1600 },
  ],
  ringtone: [
    { freq: 783.99, delay: 0.00, dur: 0.18, gain: 0.10, overtone: 2, lpf: 3800 },
    { freq: 1046.50, delay: 0.18, dur: 0.24, gain: 0.10, overtone: 2, lpf: 4000 },
  ],
};

const COOLDOWN_MS: Partial<Record<SoundCue, number>> = {
  startup: 10_000,
  message: 1100,
  dm: 900,
  mention: 700,
  reaction: 700,
  peerJoin: 400,
  peerLeave: 400,
  viewerJoin: 500,
  viewerLeave: 500,
  error: 1200,
  ringtone: 1500,
};

let preloaded = false;
export function preloadSounds() {
  if (preloaded || typeof window === 'undefined') return;
  const c = getContext();
  if (!c) return;
  preloaded = true;
  for (const spec of Object.values(SOUND_FILES)) {
    if (spec) void loadAudioBuffer(c, spec.url);
  }
}

export function playSound(cue: SoundCue) {
  if (!masterEnabled || masterVolume <= 0) return;
  const nowMs = Date.now();
  const minGap = COOLDOWN_MS[cue] || 80;
  if (nowMs - (lastPlayed.get(cue) || 0) < minGap) return;
  lastPlayed.set(cue, nowMs);

  const c = getContext();
  if (!c) return;
  const fileSpec = SOUND_FILES[cue];
  if (fileSpec) {
    const cached = decodedBuffers.get(fileSpec.url);
    if (cached) {
      playBuffer(c, cached, fileSpec.gain);
      return;
    }
    void loadAudioBuffer(c, fileSpec.url).then((decoded) => {
      if (decoded) {
        playBuffer(c, decoded, fileSpec.gain);
      } else {
        const tones = FALLBACK_TONES[cue];
        const base = c.currentTime + 0.005;
        for (const tone of tones) scheduleTone(c, base, tone);
      }
    });
    return;
  }

  const tones = FALLBACK_TONES[cue];
  const base = c.currentTime + 0.005;
  for (const tone of tones) scheduleTone(c, base, tone);
}

let startupPlayed = false;
export function playStartupOnce() {
  if (startupPlayed || typeof window === 'undefined') return;
  startupPlayed = true;
  const c = getContext();
  if (!c) return;
  preloadSounds();
  if (c.state === 'running') {
    playSound('startup');
    return;
  }
  const onUnlock = () => {
    window.removeEventListener('pointerdown', onUnlock);
    window.removeEventListener('keydown', onUnlock);
    void c.resume().then(() => playSound('startup')).catch(() => {});
  };
  window.addEventListener('pointerdown', onUnlock, { once: true });
  window.addEventListener('keydown', onUnlock, { once: true });
}
