// Original Web Audio synthesizer for ResenhaCast UI cues.
// Warm, glass-marimba / soft-synth harmonic tones with gentle envelopes (never harsh or piercing).

export type SoundCue =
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
  | 'message'
  | 'dm'
  | 'mention'
  | 'reaction'
  | 'radio'
  | 'viewerJoin'
  | 'viewerLeave';

let ctx: AudioContext | null = null;
let cueOut: DynamicsCompressorNode | null = null;
let masterEnabled = true;
let masterVolume = 1.0; // 0..1
const lastPlayed = new Map<string, number>();

export function setSoundPreferences(enabled: boolean, volumePct: number) {
  masterEnabled = enabled;
  masterVolume = Math.max(0, Math.min(1, volumePct / 100));
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx || ctx.state === 'closed') { ctx = new AC(); cueOut = null; }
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

interface ToneSpec {
  freq: number;
  endFreq?: number;
  delay?: number;
  dur: number;
  gain: number;
  type?: OscillatorType;
  overtone?: number; // multiplier for subtle crystalline harmonic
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

const CUES: Record<SoundCue, ToneSpec[]> = {
  // Warm ascending maj9 glass-marimba bloom (C5 -> E5 -> G5 -> D6)
  join: [
    { freq: 523.25, delay: 0.00, dur: 0.20, gain: 0.14, overtone: 2, lpf: 3400 },
    { freq: 659.25, delay: 0.06, dur: 0.22, gain: 0.13, overtone: 2, lpf: 3600 },
    { freq: 783.99, delay: 0.12, dur: 0.26, gain: 0.12, overtone: 2, lpf: 3800 },
    { freq: 1174.66, delay: 0.18, dur: 0.34, gain: 0.10, overtone: 1.5, lpf: 4200 },
  ],
  // Gentle descending resolution (G5 -> D5 -> C5)
  leave: [
    { freq: 783.99, delay: 0.00, dur: 0.17, gain: 0.12, overtone: 2, lpf: 2600 },
    { freq: 587.33, delay: 0.07, dur: 0.19, gain: 0.11, overtone: 2, lpf: 2200 },
    { freq: 523.25, delay: 0.14, dur: 0.28, gain: 0.11, lpf: 1800 },
  ],
  // Soft two-note glass tap when a friend joins your voice room
  peerJoin: [
    { freq: 659.25, delay: 0.00, dur: 0.14, gain: 0.09, overtone: 2, lpf: 3000 },
    { freq: 987.77, delay: 0.065, dur: 0.22, gain: 0.09, overtone: 2, lpf: 3400 },
  ],
  // Subtle descending tap when a friend leaves your voice room
  peerLeave: [
    { freq: 739.99, delay: 0.00, dur: 0.13, gain: 0.08, lpf: 2200 },
    { freq: 493.88, delay: 0.065, dur: 0.20, gain: 0.08, lpf: 1800 },
  ],
  // Soft damped wooden/glass down-pop for mic mute
  mute: [
    { freq: 480, endFreq: 310, delay: 0.00, dur: 0.085, gain: 0.13, type: 'triangle', lpf: 1500 },
  ],
  // Crisp warm upward micro-chime for mic unmute
  unmute: [
    { freq: 440, endFreq: 660, delay: 0.00, dur: 0.09, gain: 0.12, overtone: 2, lpf: 3200 },
  ],
  // Cozy soundproof low-pass drop for deafen
  deafen: [
    { freq: 523.25, delay: 0.00, dur: 0.11, gain: 0.12, lpf: 1800 },
    { freq: 329.63, endFreq: 246.94, delay: 0.055, dur: 0.18, gain: 0.13, type: 'triangle', lpf: 1100 },
  ],
  // Bright airy opening chime for undeafen
  undeafen: [
    { freq: 392.00, delay: 0.00, dur: 0.12, gain: 0.10, lpf: 2600 },
    { freq: 587.33, delay: 0.05, dur: 0.16, gain: 0.11, overtone: 2, lpf: 3600 },
    { freq: 783.99, delay: 0.10, dur: 0.24, gain: 0.10, overtone: 2, lpf: 4200 },
  ],
  // Subtle optical chime for camera on/off
  camOn: [
    { freq: 587.33, delay: 0.00, dur: 0.10, gain: 0.09, overtone: 2, lpf: 3200 },
    { freq: 880.00, delay: 0.045, dur: 0.16, gain: 0.09, lpf: 3600 },
  ],
  camOff: [
    { freq: 659.25, endFreq: 440.00, delay: 0.00, dur: 0.12, gain: 0.09, lpf: 2000 },
  ],
  // Luminous Y2K chord shimmer for screen share start
  screenStart: [
    { freq: 587.33, delay: 0.00, dur: 0.22, gain: 0.10, overtone: 2, lpf: 3500 },
    { freq: 880.00, delay: 0.05, dur: 0.26, gain: 0.10, overtone: 2, lpf: 4000 },
    { freq: 1174.66, delay: 0.10, dur: 0.34, gain: 0.09, overtone: 1.5, lpf: 4400 },
  ],
  screenStop: [
    { freq: 880.00, delay: 0.00, dur: 0.14, gain: 0.09, lpf: 2400 },
    { freq: 587.33, delay: 0.06, dur: 0.22, gain: 0.09, lpf: 1900 },
  ],
  // Ultra-gentle water-glass droplet for incoming chat message
  message: [
    { freq: 783.99, endFreq: 1046.50, delay: 0.00, dur: 0.09, gain: 0.065, lpf: 3200 },
  ],
  // Distinct crisp crystal chime for incoming direct message (D5 -> A5 -> D6)
  dm: [
    { freq: 587.33, delay: 0.00, dur: 0.13, gain: 0.12, overtone: 2, lpf: 4000 },
    { freq: 880.00, delay: 0.07, dur: 0.16, gain: 0.12, overtone: 2, lpf: 4400 },
    { freq: 1174.66, delay: 0.14, dur: 0.22, gain: 0.095, overtone: 1.5, lpf: 4800 },
  ],
  // Bright attention ping for @mentions, @roles, @everyone and @here (A5 -> E6)
  mention: [
    { freq: 880.00, delay: 0.00, dur: 0.12, gain: 0.135, overtone: 2, lpf: 4600 },
    { freq: 1318.51, delay: 0.075, dur: 0.24, gain: 0.125, overtone: 1.5, lpf: 5000 },
  ],
  // Tiny sparkle chime for call reactions
  reaction: [
    { freq: 880.00, delay: 0.00, dur: 0.09, gain: 0.06, overtone: 2, lpf: 3800 },
    { freq: 1318.51, delay: 0.045, dur: 0.15, gain: 0.055, lpf: 4200 },
  ],
  // Warm analog tuner click + harmonic hum for Radinho
  radio: [
    { freq: 330.00, endFreq: 493.88, delay: 0.00, dur: 0.14, gain: 0.09, type: 'triangle', lpf: 2200 },
    { freq: 659.25, delay: 0.06, dur: 0.22, gain: 0.08, overtone: 2, lpf: 3000 },
  ],
  // Soft airy double chime heard only by the broadcaster when someone starts watching their live
  viewerJoin: [
    { freq: 783.99, delay: 0.00, dur: 0.11, gain: 0.08, overtone: 2, lpf: 3800 },
    { freq: 1046.50, delay: 0.055, dur: 0.19, gain: 0.085, overtone: 1.5, lpf: 4200 },
  ],
  // Subtle muted drop heard only by the broadcaster when someone stops watching their live
  viewerLeave: [
    { freq: 698.46, delay: 0.00, dur: 0.10, gain: 0.065, lpf: 2400 },
    { freq: 523.25, delay: 0.05, dur: 0.16, gain: 0.065, lpf: 1900 },
  ],
};

const COOLDOWN_MS: Partial<Record<SoundCue, number>> = {
  message: 1100,
  dm: 900,
  mention: 700,
  reaction: 700,
  peerJoin: 400,
  peerLeave: 400,
  viewerJoin: 500,
  viewerLeave: 500,
};

export function playSound(cue: SoundCue) {
  if (!masterEnabled || masterVolume <= 0) return;
  const nowMs = Date.now();
  const minGap = COOLDOWN_MS[cue] || 80;
  if (nowMs - (lastPlayed.get(cue) || 0) < minGap) return;
  lastPlayed.set(cue, nowMs);

  const c = getContext();
  if (!c) return;
  const tones = CUES[cue];
  const base = c.currentTime + 0.005;
  for (const tone of tones) scheduleTone(c, base, tone);
}
