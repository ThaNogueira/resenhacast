class RcPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    // Native PCM arrives in 10 ms blocks. Absorb scheduling jitter without
    // replaying hundreds of milliseconds of stale sound after a renderer stall.
    this.capacity = 8192;
    this.mask = this.capacity - 1;
    this.samples = new Float32Array(this.capacity * 2);
    this.read = 0;
    this.write = 0;
    this.playing = false;
    this.port.onmessage = ({ data }) => {
      if (!(data instanceof ArrayBuffer) || !data.byteLength || data.byteLength % 8) return;
      const pcm = new Float32Array(data);
      const frames = Math.min(pcm.length / 2, this.capacity);
      const offset = pcm.length - frames * 2;
      const index = (this.write & this.mask) * 2;
      const first = Math.min(frames * 2, this.samples.length - index);
      if (first === pcm.length) this.samples.set(pcm, index);
      else {
        this.samples.set(pcm.subarray(offset, offset + first), index);
        this.samples.set(pcm.subarray(offset + first), 0);
      }
      this.write += frames;
      if (this.write - this.read > 4800) this.read = this.write - 1920;
    };
  }

  process(_inputs, outputs) {
    const left = outputs[0]?.[0];
    const right = outputs[0]?.[1];
    if (!left) return true;
    const available = this.write - this.read;
    // Web Audio supplies zeroed output buffers. Refill 30 ms on underrun.
    if (!this.playing && available < 1440) return true;
    const count = Math.min(available, left.length);
    this.playing = count === left.length;
    for (let i = 0; i < count; i++) {
      const pos = ((this.read + i) & this.mask) * 2;
      left[i] = this.samples[pos];
      if (right) right[i] = this.samples[pos + 1];
    }
    this.read += count;
    return true;
  }
}

registerProcessor('rc-pcm-capture', RcPcmCaptureProcessor);
