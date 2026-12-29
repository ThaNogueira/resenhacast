// Direct MediaStreamTrackGenerator pipeline for ScreenShareAudio.
// Eliminates AudioContext/AudioWorklet from live stream audio capture so background
// game focus on Windows 11 cannot throttle the RTP audio clock.

type AudioGenerator = MediaStreamTrack & { writable: WritableStream<AudioData> };
type AudioProcessorWindow = Window & {
  MediaStreamTrackProcessor?: new (opts: { track: MediaStreamTrack; maxBufferSize?: number }) => {
    readable: ReadableStream<AudioData>;
  };
  MediaStreamTrackGenerator?: new (opts: { kind: 'audio' }) => AudioGenerator;
};

const {
  MediaStreamTrackProcessor: Reader,
  MediaStreamTrackGenerator: Generator,
} = (typeof window !== 'undefined' ? window : {}) as AudioProcessorWindow;

export function canGenerateScreenAudioFrames(): boolean {
  return !!(Generator && typeof AudioData !== 'undefined' && typeof Worker !== 'undefined');
}

export function canProcessScreenAudioTrack(): boolean {
  return !!(Reader && canGenerateScreenAudioFrames());
}

export class ScreenAudioFrames {
  readonly track: AudioGenerator;
  private readonly worker: Worker;
  private disposed = false;
  private portAttached = false;
  frames = 0;

  constructor() {
    if (!Generator) throw new Error('MediaStreamTrackGenerator indisponível');
    this.track = new Generator({ kind: 'audio' });
    try {
      this.worker = new Worker(new URL('./screenAudioFrames.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch (err) {
      this.track.stop();
      throw err;
    }
  }

  startPcm(volume = 100, onFailure?: () => void): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Timeout ao iniciar worker de áudio da tela'));
        }
      }, 2000);
      const fail = () => {
        if (this.disposed) return;
        window.clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(new Error('Worker de áudio da tela falhou'));
        } else {
          onFailure?.();
        }
      };
      this.worker.onerror = fail;
      this.worker.onmessageerror = fail;
      this.worker.onmessage = ({ data }) => {
        if (this.disposed || !data) return;
        if (data.type === 'failure') fail();
        else if (data.type === 'ready' && !settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        } else if (data.type === 'progress') {
          this.frames = data.count;
        }
      };
      const { writable } = this.track;
      this.worker.postMessage({ kind: 'pcm', writable, volume }, [writable]);
    });
  }

  startTrack(input: MediaStreamTrack, volume = 100, onFailure?: () => void): Promise<void> {
    if (!Reader) return Promise.reject(new Error('MediaStreamTrackProcessor indisponível'));
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Timeout ao iniciar processamento de áudio da aba/janela'));
        }
      }, 2000);
      const fail = () => {
        if (this.disposed) return;
        window.clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(new Error('Falha no processamento de áudio da aba/janela'));
        } else {
          onFailure?.();
        }
      };
      this.worker.onerror = fail;
      this.worker.onmessageerror = fail;
      this.worker.onmessage = ({ data }) => {
        if (this.disposed || !data) return;
        if (data.type === 'failure') fail();
        else if (data.type === 'ready' && !settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        } else if (data.type === 'progress') {
          this.frames = data.count;
        }
      };
      const { readable } = new Reader({ track: input, maxBufferSize: 8 });
      const { writable } = this.track;
      this.worker.postMessage({ kind: 'track', readable, writable, volume }, [readable, writable]);
    });
  }

  attachPort(port: MessagePort) {
    if (this.disposed) {
      try { port.close(); } catch {}
      return;
    }
    this.portAttached = true;
    this.worker.postMessage({ type: 'port', port }, [port]);
  }

  pushFallbackChunk(chunk: ArrayBuffer | ArrayBufferView) {
    if (this.disposed || this.portAttached) return;
    const view =
      chunk instanceof Uint8Array
        ? chunk
        : ArrayBuffer.isView(chunk)
          ? new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
          : new Uint8Array(chunk);
    const usable = view.byteLength - (view.byteLength % 8);
    if (usable <= 0) return;
    const buffer =
      view.byteOffset === 0 && view.buffer.byteLength === usable && view.buffer instanceof ArrayBuffer
        ? view.buffer
        : view.slice(0, usable).buffer;
    this.worker.postMessage({ type: 'pcm-chunk', buffer }, [buffer]);
  }

  setVolume(volume: number) {
    if (this.disposed) return;
    this.worker.postMessage({ type: 'volume', volume });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    try { this.worker.postMessage({ type: 'stop' }); } catch {}
    window.setTimeout(() => {
      try { this.worker.terminate(); } catch {}
    }, 30);
    try { this.track.stop(); } catch {}
  }
}
