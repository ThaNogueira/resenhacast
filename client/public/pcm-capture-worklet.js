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
    this.refill = 1440;
    this.fade = 0;
    this.lastLeft = this.lastRight = 0;
    this.underruns = 0;
    this.trims = 0;
    this.rendered = 0;
    this.port.onmessage = ({ data }) => {
      if (data === 'stop') {
        this.direct?.close();
        this.direct = null;
        return;
      }
      if (data?.port) {
        this.direct = data.port;
        this.direct.onmessage = this.port.onmessage;
        this.direct.postMessage('ready');
        return;
      }
      if (ArrayBuffer.isView(data)) {
        if (data.byteOffset || data.byteLength !== data.buffer.byteLength) {
          data = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
        } else data = data.buffer;
      }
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
      if (this.write - this.read > 5760) {
        this.trims++;
        this.read = this.write - Math.max(this.refill, 1920);
        if (this.playing) this.fade = 96;
      }
    };
  }

  process(_inputs, outputs) {
    const left = outputs[0]?.[0];
    const right = outputs[0]?.[1];
    if (!left) return true;
    this.rendered += left.length;
    if (this.rendered >= 48000 * 15) {
      this.rendered = 0;
      this.direct?.postMessage({ underruns: this.underruns, trims: this.trims, refillMs: this.refill / 48 });
    }
    const available = this.write - this.read;
    // Start at 30 ms. Only increase the cushion after real starvation, up to 80 ms.
    if (!this.playing && available < this.refill) return true;
    const count = Math.min(available, left.length);
    this.playing = count === left.length;
    const fadeOut = this.playing ? 0 : Math.min(count, 96);
    if (!this.playing) this.refill = Math.min(3840, this.refill + 960);
    for (let i = 0; i < count; i++) {
      const pos = ((this.read + i) & this.mask) * 2;
      const prev = this.fade / 96;
      const gain = i < count - fadeOut ? 1 : (count - i - 1) / fadeOut;
      left[i] = (this.samples[pos] * (1 - prev) + this.lastLeft * prev) * gain;
      if (right) right[i] = (this.samples[pos + 1] * (1 - prev) + this.lastRight * prev) * gain;
      if (this.fade) this.fade--;
    }
    if (!this.playing) {
      this.underruns++;
      this.lastLeft = this.lastRight = 0;
      this.fade = 96;
    } else if (!this.fade) {
      this.lastLeft = left[count - 1];
      this.lastRight = right?.[count - 1] ?? this.lastLeft;
    }
    this.read += count;
    return true;
  }
}

registerProcessor('rc-pcm-capture', RcPcmCaptureProcessor);
