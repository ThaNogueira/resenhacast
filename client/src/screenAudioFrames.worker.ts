// Dedicated worker for screen-share audio (Desktop WASAPI MessagePort PCM and
// Web MediaStreamTrackProcessor). Feeds MediaStreamTrackGenerator directly with
// 48 kHz stereo AudioData frames — bypassing AudioContext/AudioWorklet so
// background window throttling in Windows 11 never slows or chops stream audio.

import {
  applyGainPlanar,
  SCREEN_AUDIO_CHANNELS,
  SCREEN_AUDIO_SAMPLE_RATE,
  StereoPcmFramer,
  volumeToLinearGain,
} from './screenAudioDsp';

let writer: WritableStreamDefaultWriter<AudioData> | null = null;
let framer: StereoPcmFramer | null = null;
let directPort: MessagePort | null = null;
let draining = false;
let stopped = false;
let reportedBlocks = 0;
let trackGain = 1;
let trackTargetGain = 1;

function reportPortTelemetry() {
  if (!directPort || !framer) return;
  try {
    directPort.postMessage({
      underruns: 0,
      trims: framer.trims,
      refillMs: 10,
    });
  } catch {
    /* port closed */
  }
}

async function drainPcmQueue() {
  if (draining || !writer || !framer || stopped) return;
  draining = true;
  try {
    while (!stopped && framer && writer) {
      const block = framer.shift();
      if (!block) break;
      const out = new AudioData({
        timestamp: block.timestampUs,
        numberOfFrames: block.frames,
        numberOfChannels: SCREEN_AUDIO_CHANNELS,
        sampleRate: SCREEN_AUDIO_SAMPLE_RATE,
        format: 'f32-planar',
        data: block.planar as BufferSource,
      });
      try {
        await writer.write(out);
      } finally {
        out.close();
      }
      if (framer.blockCount === 1 || framer.blockCount % 50 === 0) {
        postMessage({ type: 'progress', count: framer.blockCount });
      }
      if (framer.blockCount - reportedBlocks >= 1500) {
        reportedBlocks = framer.blockCount;
        reportPortTelemetry();
      }
    }
  } catch {
    if (!stopped) postMessage({ type: 'failure' });
  } finally {
    draining = false;
  }
}

function onPcmData(payload: unknown) {
  if (stopped || !framer) return;
  if (payload instanceof ArrayBuffer || ArrayBuffer.isView(payload)) {
    const added = framer.pushChunk(payload);
    if (added > 0) void drainPcmQueue();
  }
}

async function pumpTrack(readable: ReadableStream<AudioData>, outWritable: WritableStream<AudioData>) {
  const reader = readable.getReader();
  const outWriter = outWritable.getWriter();
  let planar = new Float32Array(960);
  let count = 0;
  postMessage({ type: 'ready' });
  while (!stopped) {
    const { done, value: frame } = await reader.read();
    if (done) break;
    try {
      const frames = frame.numberOfFrames;
      const channels = Math.max(1, Math.min(2, frame.numberOfChannels));
      const needed = frames * channels;
      if (planar.length < needed) planar = new Float32Array(needed);
      const slice = planar.length === needed ? planar : planar.subarray(0, needed);
      for (let c = 0; c < channels; c++) {
        frame.copyTo(slice.subarray(c * frames, (c + 1) * frames), {
          format: 'f32-planar',
          planeIndex: c,
        });
      }
      trackGain = applyGainPlanar(slice, frames, channels, trackGain, trackTargetGain);
      const out = new AudioData({
        timestamp: frame.timestamp,
        numberOfFrames: frames,
        numberOfChannels: channels,
        sampleRate: frame.sampleRate,
        format: 'f32-planar',
        data: slice as BufferSource,
      });
      try {
        await outWriter.write(out);
      } finally {
        out.close();
      }
      if (++count === 1 || count % 50 === 0) postMessage({ type: 'progress', count });
    } finally {
      frame.close();
    }
  }
}

onmessage = ({ data }) => {
  if (!data) return;
  if (data === 'stop' || data.type === 'stop') {
    stopped = true;
    reportPortTelemetry();
    try { directPort?.close(); } catch {}
    directPort = null;
    try { void writer?.close().catch(() => {}); } catch {}
    writer = null;
    return;
  }
  if (data.type === 'volume' && typeof data.volume === 'number') {
    framer?.setVolume(data.volume);
    trackTargetGain = volumeToLinearGain(data.volume);
    return;
  }
  if (data.type === 'port' && data.port) {
    try { directPort?.close(); } catch {}
    const port: MessagePort = data.port;
    directPort = port;
    port.onmessage = (ev) => onPcmData(ev.data);
    port.postMessage('ready');
    return;
  }
  if (data.type === 'pcm-chunk' && data.buffer) {
    onPcmData(data.buffer);
    return;
  }
  if (data.kind === 'pcm' && data.writable) {
    stopped = false;
    reportedBlocks = 0;
    const vol = typeof data.volume === 'number' ? data.volume : 100;
    framer = new StereoPcmFramer(vol, 10);
    writer = (data.writable as WritableStream<AudioData>).getWriter();
    postMessage({ type: 'ready' });
    return;
  }
  if (data.kind === 'track' && data.readable && data.writable) {
    stopped = false;
    const vol = typeof data.volume === 'number' ? data.volume : 100;
    trackGain = trackTargetGain = volumeToLinearGain(vol);
    void pumpTrack(data.readable as ReadableStream<AudioData>, data.writable as WritableStream<AudioData>)
      .catch(() => { if (!stopped) postMessage({ type: 'failure' }); });
  }
};
