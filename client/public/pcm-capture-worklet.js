class RcPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.cap = 19200; // 400ms ring buffer per channel at 48 kHz
    this.left = new Float32Array(this.cap);
    this.right = new Float32Array(this.cap);
    this.readIdx = 0;
    this.writeIdx = 0;
    this.count = 0;

    this.port.onmessage = (ev) => {
      const buf = ev.data;
      if (!(buf instanceof ArrayBuffer) || buf.byteLength < 8) return;
      const f32 = new Float32Array(buf);
      const frames = Math.floor(f32.length / 2);
      for (let i = 0; i < frames; i++) {
        if (this.count >= this.cap) {
          this.readIdx = (this.readIdx + 1) % this.cap;
          this.count--;
        }
        this.left[this.writeIdx] = f32[i * 2];
        this.right[this.writeIdx] = f32[i * 2 + 1];
        this.writeIdx = (this.writeIdx + 1) % this.cap;
        this.count++;
      }
    };
  }

  process(_inputs, outputs) {
    const outL = outputs[0]?.[0];
    const outR = outputs[0]?.[1];
    if (!outL) return true;
    const len = outL.length;
    for (let i = 0; i < len; i++) {
      if (this.count > 0) {
        outL[i] = this.left[this.readIdx];
        if (outR) outR[i] = this.right[this.readIdx];
        this.readIdx = (this.readIdx + 1) % this.cap;
        this.count--;
      } else {
        outL[i] = 0;
        if (outR) outR[i] = 0;
      }
    }
    return true;
  }
}

registerProcessor('rc-pcm-capture', RcPcmCaptureProcessor);
