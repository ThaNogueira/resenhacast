// Detector de "quem está falando" — analisa o nível dos tracks de voz
// localmente (AnalyserNode). Nada disso trafega pela rede.

export class SpeakingMonitor {
  private ctx: AudioContext | null = null;
  private items = new Map<
    string,
    { analyser: AnalyserNode; data: Uint8Array<ArrayBuffer>; src: MediaStreamAudioSourceNode; streamId: string }
  >();
  private timer: number | null = null;
  private speaking = new Set<string>();
  onchange?: (speaking: Set<string>) => void;

  attach(id: string, stream: MediaStream) {
    const existing = this.items.get(id);
    if (existing?.streamId === stream.id) return;
    this.detach(id);
    if (stream.getAudioTracks().length === 0) return;
    try {
      if (!this.ctx) this.ctx = new AudioContext();
      void this.ctx.resume();
      const src = this.ctx.createMediaStreamSource(stream);
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser); // analyser não vai para o destination — só medição
      this.items.set(id, {
        analyser,
        data: new Uint8Array(new ArrayBuffer(analyser.fftSize)),
        src,
        streamId: stream.id,
      });
      this.start();
    } catch {
      /* AudioContext indisponível — segue sem indicador */
    }
  }

  detach(id: string) {
    const item = this.items.get(id);
    if (!item) return;
    try {
      item.src.disconnect();
    } catch {
      /* já desconectado */
    }
    this.items.delete(id);
    if (this.speaking.delete(id)) this.onchange?.(new Set(this.speaking));
    if (this.items.size === 0) this.stop();
  }

  private start() {
    if (this.timer != null) return;
    this.timer = window.setInterval(() => this.poll(), 160);
  }

  private stop() {
    if (this.timer != null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private poll() {
    let changed = false;
    for (const [id, item] of this.items) {
      item.analyser.getByteTimeDomainData(item.data);
      let sum = 0;
      for (let i = 0; i < item.data.length; i++) {
        const v = (item.data[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / item.data.length);
      const isSpeaking = rms > 0.035;
      if (isSpeaking && !this.speaking.has(id)) {
        this.speaking.add(id);
        changed = true;
      } else if (!isSpeaking && this.speaking.has(id)) {
        this.speaking.delete(id);
        changed = true;
      }
    }
    if (changed) this.onchange?.(new Set(this.speaking));
  }

  reset() {
    for (const id of [...this.items.keys()]) this.detach(id);
    this.speaking.clear();
    this.onchange?.(new Set());
  }
}
