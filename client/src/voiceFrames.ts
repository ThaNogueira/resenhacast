import type { AudioPreferences } from './audioProcessing';

type AudioGenerator = MediaStreamTrack & { writable: WritableStream<AudioData> };
type VoiceWindow = Window & {
  MediaStreamTrackProcessor?: new (opts: { track: MediaStreamTrack; maxBufferSize: number }) => {
    readable: ReadableStream<AudioData>;
  };
  MediaStreamTrackGenerator?: new (opts: { kind: 'audio' }) => AudioGenerator;
};
const { MediaStreamTrackProcessor: Reader, MediaStreamTrackGenerator: Generator } = window as VoiceWindow;

function filterSettings(p: AudioPreferences) {
  return {
    noiseSuppression: p.noiseSuppression,
    noiseEngine: p.noiseEngine,
    autoSensitivity: p.autoSensitivity,
    sensitivityDb: p.sensitivityDb,
    inputVolume: p.inputVolume,
  };
}

export function canProcessFrames(input: MediaStreamTrack) {
  const settings = input.getSettings();
  return !!(
    Reader &&
    Generator &&
    typeof AudioData !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    settings.sampleRate === 48000 &&
    settings.channelCount === 1
  );
}

export class VoiceFrames {
  readonly track: AudioGenerator;
  private readonly worker: Worker;
  private disposed = false;
  private rejectStart?: () => void;
  frames = 0;
  constructor() {
    this.track = new Generator!({ kind: 'audio' });
    try {
      this.worker = new Worker(new URL('./voiceFrames.worker.ts', import.meta.url), { type: 'module' });
    } catch (e) {
      this.track.stop();
      throw e;
    }
  }
  start(input: MediaStreamTrack, prefs: AudioPreferences, binary: ArrayBuffer, onFailure: () => void) {
    return new Promise<void>((resolve, reject) => {
      let started = false;
      const timer = window.setTimeout(() => fail(), 2000);
      const fail = () => {
        if (this.disposed) return;
        clearTimeout(timer);
        if (started) onFailure();
        else reject(Error('Processamento direto indisponível'));
      };
      this.rejectStart = () => {
        clearTimeout(timer);
        if (!started) reject(Error('Captura encerrada'));
      };
      this.worker.onerror = fail;
      this.worker.onmessageerror = fail;
      this.worker.onmessage = ({ data }) => {
        if (this.disposed) return;
        if (data.type === 'failure') fail();
        if (data.type === 'progress') {
          this.frames = data.count;
          if (!started) {
            started = true;
            clearTimeout(timer);
            resolve();
          }
        }
      };
      const { readable } = new Reader!({ track: input, maxBufferSize: 8 });
      const { writable } = this.track;
      this.worker.postMessage({ readable, writable, prefs: filterSettings(prefs), binary }, [readable, writable]);
    });
  }
  configure(prefs: AudioPreferences) {
    this.worker.postMessage({ prefs: filterSettings(prefs) });
  }
  dispose() {
    this.disposed = true;
    this.rejectStart?.();
    this.worker.terminate();
    this.track.stop();
  }
}
