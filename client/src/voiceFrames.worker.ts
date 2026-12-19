// Chromium microphone path. Work is driven by captured frames, never a timer or an
// output device. Only the two streams cross threads. No PCM crosses app IPC.
import type { AudioPreferences } from './audioProcessing';

type Wasm = {
  memory: WebAssembly.Memory;
  __wasm_call_ctors(): void;
  rnnoise_get_frame_size(): number;
  rnnoise_create(model: number): number;
  rnnoise_process_frame(state: number, output: number, input: number): number;
  malloc(size: number): number;
};

// Reuse the package's 48 kHz RNNoise WASM. One instance per worker, no
// per-frame heap allocations inside the filter. Termination frees the instance.
async function createFilter(binary: ArrayBuffer) {
  let wasm: Wasm;
  const { instance } = await WebAssembly.instantiate(binary, {
    env: {
      emscripten_memcpy_big(to: number, from: number, size: number) {
        new Uint8Array(wasm.memory.buffer).copyWithin(to, from, from + size);
        return to;
      },
      emscripten_resize_heap: () => 0,
      __assert_fail() {
        throw Error('RNNoise assertion');
      },
    },
  });
  wasm = instance.exports as unknown as Wasm;
  wasm.__wasm_call_ctors();
  if (wasm.rnnoise_get_frame_size() !== 480) throw Error('Unexpected RNNoise frame size');
  const state = wasm.rnnoise_create(0);
  const src = wasm.malloc(480 * 4),
    dst = wasm.malloc(480 * 4);
  if (!src || !dst || !state) throw Error('RNNoise allocation failed');
  const input = new Float32Array(wasm.memory.buffer, src, 480);
  const output = new Float32Array(wasm.memory.buffer, dst, 480);
  return (pcm: Float32Array) => {
    for (let i = 0; i < 480; i++) input[i] = pcm[i] * 32767;
    wasm.rnnoise_process_frame(state, dst, src);
    for (let i = 0; i < 480; i++) pcm[i] = output[i] / 32767;
  };
}

type Start = { readable: ReadableStream<AudioData>; writable: WritableStream<AudioData>; binary: ArrayBuffer };
let prefs: AudioPreferences;
let hold = 0,
  gain = 0;
async function pump({ readable, writable, binary }: Start) {
  const filter = await createFilter(binary);
  const reader = readable.getReader(),
    writer = writable.getWriter();
  const pcm = new Float32Array(480);
  const copy: AudioDataCopyToOptions = { format: 'f32-planar', planeIndex: 0 };
  let count = 0;
  postMessage({ type: 'ready' });
  while (true) {
    const { done, value: frame } = await reader.read();
    if (done) break;
    try {
      // WebRTC APM delivers mono 10 ms blocks. Fall back for other devices.
      if (frame.sampleRate !== 48000 || frame.numberOfFrames !== 480 || frame.numberOfChannels !== 1)
        throw Error('format');
      frame.copyTo(pcm, copy);
      if (prefs.noiseSuppression && prefs.noiseEngine === 'rnnoise') filter(pcm);
      if (!prefs.autoSensitivity) {
        let energy = 0;
        for (let i = 0; i < 480; i++) energy += pcm[i] * pcm[i];
        const threshold = Math.max(-80, Math.min(0, prefs.sensitivityDb)) - (hold ? 5 : 0);
        hold = energy / 480 > 10 ** (threshold / 10) ? 18 : Math.max(0, hold - 1);
      } else hold = 0;
      const target = prefs.autoSensitivity || hold ? Math.min(2, Math.max(0, prefs.inputVolume / 100)) : 0;
      const step = (target - gain) / 480;
      for (let i = 0; i < 480; i++) {
        gain += step;
        // Soft knee above -1.4 dB protects boosted speech from hard clipping.
        const x = target === 0 && !prefs.inputVolume ? 0 : pcm[i] * gain;
        const a = Math.abs(x);
        pcm[i] = a < 0.85 ? x : Math.sign(x) * (0.85 + 0.15 * Math.tanh((a - 0.85) / 0.15));
      }
      gain = target;
      const out = new AudioData({
        timestamp: frame.timestamp,
        numberOfFrames: 480,
        numberOfChannels: 1,
        sampleRate: 48000,
        format: 'f32-planar',
        data: pcm,
      });
      try {
        await writer.write(out);
      } finally {
        out.close();
      }
      if (++count === 1 || count % 25 === 0) postMessage({ type: 'progress', count });
    } finally {
      frame.close();
    }
  }
}
onmessage = ({ data }) => {
  prefs = data.prefs;
  if (data.readable) void pump(data).catch(() => postMessage({ type: 'failure' }));
};
