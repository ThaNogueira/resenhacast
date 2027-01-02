// Only the selected window is captured. Do not retain queued frames while the
// renderer is busy: each VideoFrame pins a D3D texture until it is released.
type VideoGenerator = MediaStreamTrack & { writable: WritableStream<VideoFrame> };
type WindowBridge = NonNullable<NonNullable<Window['resenhaDesktop']>['windowVideo']>;

export function openWindowVideo(sourceId: string, onEnded: () => void, options?: Parameters<WindowBridge['start']>[2]) {
  const bridge: WindowBridge | undefined = window.resenhaDesktop?.windowVideo;
  const Generator = (window as Window & {
    MediaStreamTrackGenerator?: new (init: { kind: 'video' }) => VideoGenerator;
  }).MediaStreamTrackGenerator;
  if (!bridge || !Generator || typeof VideoFrame === 'undefined') return;

  const id = crypto.randomUUID();
  const track = new Generator({ kind: 'video' });
  const writer = track.writable.getWriter();
  let ready = false;
  let stopped = false;
  let writing = false;
  let resolve: (stream?: MediaStream) => void;
  const first = new Promise<MediaStream | undefined>(done => { resolve = done; });
  const timer = window.setTimeout(failed, 2200);

  function dispose() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    window.removeEventListener('message', receive);
    bridge!.stop(id);
    track.stop();
    void writer.abort().catch(() => {});
    resolve();
  }
  function failed() {
    if (stopped) return;
    dispose();
    if (ready) onEnded();
  }
  function receive(event: MessageEvent) {
    if (event.source !== window || event.origin !== location.origin || event.data?.id !== id) return;
    if (event.data.type === 'rc:window-ended') return failed();
    const frame = event.data.frame;
    if (event.data.type !== 'rc:window-frame' || !(frame instanceof VideoFrame)) return;
    if (writing || stopped) return frame.close();
    writing = true;
    writer.write(frame).then(() => {
      if (ready || stopped) return;
      ready = true;
      clearTimeout(timer);
      resolve(new MediaStream([track]));
    }).catch(failed).finally(() => {
      writing = false;
      frame.close();
    });
  }

  window.addEventListener('message', receive);
  void bridge.start(sourceId, id, options).then(ok => { if (!ok) failed(); }).catch(failed);
  return { first, dispose };
}
