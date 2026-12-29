// Zero-AudioContext stereo 48 kHz PCM framing and soft-knee gain processor for
// screen-share audio. Driven directly by WASAPI 10 ms MMCSS packets or WebCodecs
// AudioData frames so Windows background AudioContext throttling can never chop
// or slow down live streams.

export const SCREEN_AUDIO_SAMPLE_RATE = 48_000;
export const SCREEN_AUDIO_CHANNELS = 2;
export const SCREEN_AUDIO_BLOCK_FRAMES = 480; // 10 ms @ 48 kHz
export const SCREEN_AUDIO_BLOCK_US = 10_000;

export function volumeToLinearGain(volumePercent: number): number {
  if (!Number.isFinite(volumePercent) || volumePercent <= 0) return 0;
  // 100% = 1.0x unity gain (0 dB) so mastered game/media audio is never pre-compressed;
  // up to 200% = 2.0x (+6 dB) boost protected by softKneeSample().
  return Math.max(0, Math.min(2, volumePercent / 100));
}

export function softKneeSample(x: number): number {
  const a = Math.abs(x);
  if (a <= 0.92) return x;
  return Math.sign(x) * (0.92 + 0.08 * Math.tanh((a - 0.92) / 0.08));
}

export function applyGainPlanar(
  planar: Float32Array,
  frames: number,
  channels: number,
  startGain: number,
  targetGain: number,
): number {
  if (frames <= 0) return targetGain;
  if (startGain === 1 && targetGain === 1) {
    // Fast path at 100% unity volume: only clamp out-of-range overshoots (> 1.0).
    const total = frames * channels;
    for (let i = 0; i < total; i++) {
      const s = planar[i];
      if (s > 1 || s < -1) planar[i] = softKneeSample(s);
    }
    return 1;
  }
  if (startGain === 0 && targetGain === 0) {
    planar.fill(0, 0, frames * channels);
    return 0;
  }
  const step = (targetGain - startGain) / frames;
  let g = startGain;
  for (let f = 0; f < frames; f++) {
    g += step;
    for (let c = 0; c < channels; c++) {
      const idx = c * frames + f;
      planar[idx] = softKneeSample(planar[idx] * g);
    }
  }
  return targetGain;
}

export interface FramedAudioBlock {
  planar: Float32Array<ArrayBuffer>; // length = 960 (L: 0..479, R: 480..959)
  timestampUs: number;
  frames: number;
}

/**
 * Accumulates arbitrary byte chunks of interleaved stereo float32 PCM (48 kHz)
 * into exact 480-frame (10 ms) planar blocks with monotonic timestamps and
 * bounded queue latency.
 */
export class StereoPcmFramer {
  private staging = new Float32Array(SCREEN_AUDIO_BLOCK_FRAMES * SCREEN_AUDIO_CHANNELS);
  private stagedFrames = 0;
  private carryoverBytes = new Uint8Array(8);
  private carryoverLen = 0;
  private readonly queue: FramedAudioBlock[] = [];
  private readonly maxQueuedBlocks: number;
  private gain = 1;
  private targetGain = 1;
  blockCount = 0;
  trims = 0;

  constructor(initialVolume = 100, maxQueuedBlocks = 10) {
    this.maxQueuedBlocks = Math.max(2, maxQueuedBlocks);
    this.gain = this.targetGain = volumeToLinearGain(initialVolume);
  }

  setVolume(volumePercent: number) {
    this.targetGain = volumeToLinearGain(volumePercent);
  }

  pushChunk(raw: ArrayBuffer | ArrayBufferView): number {
    let view: Uint8Array;
    if (raw instanceof Uint8Array) {
      view = raw;
    } else if (ArrayBuffer.isView(raw)) {
      view = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    } else if (raw instanceof ArrayBuffer) {
      view = new Uint8Array(raw);
    } else {
      return 0;
    }
    if (view.byteLength === 0) return 0;

    let offset = 0;
    let produced = 0;

    // Complete any leftover sub-frame (< 8 bytes = 1 stereo float32 pair) from a split pipe read.
    if (this.carryoverLen > 0) {
      const needed = 8 - this.carryoverLen;
      const take = Math.min(needed, view.byteLength);
      this.carryoverBytes.set(view.subarray(0, take), this.carryoverLen);
      this.carryoverLen += take;
      offset += take;
      if (this.carryoverLen < 8) return 0;
      const pair = new Float32Array(this.carryoverBytes.buffer, 0, 2);
      this.staging[this.stagedFrames] = pair[0];
      this.staging[SCREEN_AUDIO_BLOCK_FRAMES + this.stagedFrames] = pair[1];
      this.carryoverLen = 0;
      if (++this.stagedFrames === SCREEN_AUDIO_BLOCK_FRAMES) {
        this.commitStagedBlock();
        produced++;
      }
    }

    const remainingBytes = view.byteLength - offset;
    const usableBytes = remainingBytes - (remainingBytes % 8);
    if (usableBytes > 0) {
      const sub = view.subarray(offset, offset + usableBytes);
      // Guard against unaligned byteOffset from pooled Node slab buffers.
      const floats =
        sub.byteOffset % 4 === 0
          ? new Float32Array(sub.buffer, sub.byteOffset, usableBytes / 4)
          : new Float32Array(sub.slice().buffer);
      const incomingFrames = floats.length >>> 1;
      let cursor = 0;
      while (cursor < incomingFrames) {
        const space = SCREEN_AUDIO_BLOCK_FRAMES - this.stagedFrames;
        const copyFrames = Math.min(space, incomingFrames - cursor);
        const dstL = this.stagedFrames;
        const dstR = SCREEN_AUDIO_BLOCK_FRAMES + this.stagedFrames;
        for (let i = 0; i < copyFrames; i++) {
          const srcIdx = (cursor + i) * 2;
          this.staging[dstL + i] = floats[srcIdx];
          this.staging[dstR + i] = floats[srcIdx + 1];
        }
        this.stagedFrames += copyFrames;
        cursor += copyFrames;
        if (this.stagedFrames === SCREEN_AUDIO_BLOCK_FRAMES) {
          this.commitStagedBlock();
          produced++;
        }
      }
      offset += usableBytes;
    }

    const tail = view.byteLength - offset;
    if (tail > 0) {
      this.carryoverBytes.set(view.subarray(offset), 0);
      this.carryoverLen = tail;
    }

    return produced;
  }

  private commitStagedBlock() {
    const out = new Float32Array(SCREEN_AUDIO_BLOCK_FRAMES * SCREEN_AUDIO_CHANNELS);
    out.set(this.staging);
    this.stagedFrames = 0;
    this.gain = applyGainPlanar(
      out,
      SCREEN_AUDIO_BLOCK_FRAMES,
      SCREEN_AUDIO_CHANNELS,
      this.gain,
      this.targetGain,
    );
    const timestampUs = this.blockCount * SCREEN_AUDIO_BLOCK_US;
    this.blockCount++;
    if (this.queue.length >= this.maxQueuedBlocks) {
      this.queue.shift();
      this.trims++;
    }
    this.queue.push({
      planar: out,
      timestampUs,
      frames: SCREEN_AUDIO_BLOCK_FRAMES,
    });
  }

  shift(): FramedAudioBlock | undefined {
    return this.queue.shift();
  }

  get queuedBlocks(): number {
    return this.queue.length;
  }
}
