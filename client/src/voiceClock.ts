import type { Room, Track } from 'livekit-client';

// Compare produced audio seconds with monotonic wall time. The counter from
// the capture worker is quantized to 250 ms. Evaluate a full 3 s window.
export class VoiceClock {
  private start?: { time: number; audio: number };
  private lastTime = 0;
  reset() {
    this.start = undefined;
  }
  observe(time: number, audio: number) {
    const base = this.start;
    const gap = time - this.lastTime;
    this.lastTime = time;
    if (!base || audio < base.audio || gap > 3.5 || gap <= 0) {
      this.start = { time, audio };
      return;
    }
    const elapsed = time - base.time;
    if (elapsed < 2.8) return;
    this.start = { time, audio };
    return (audio - base.audio) / elapsed;
  }
}

type Sample = { timestamp: number; packets: number; lost: number; concealed: number; total: number };
// Inspect a bounded number of microphone tracks. Only local aggregate anomalies
// reach the desktop log. Never send participant IDs, device names, or audio.
export function watchVoiceTransport(room: Room, source: Track.Source.Microphone) {
  const report = window.resenhaDesktop?.reportVoiceTransport;
  if (!report) return;
  const previous = new WeakMap<object, Sample>();
  let cursor = 0,
    disposed = false,
    busy = false,
    lastReport = -Infinity;
  const timer = window.setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const tracks = [...room.remoteParticipants.values()]
        .map((p) => p.getTrackPublication(source))
        .filter((pub) => pub?.track && !pub.isMuted);
      let lost = 0,
        concealed = 0,
        jitter = 0;
      for (let n = 0; n < Math.min(4, tracks.length); n++) {
        const track = tracks[cursor++ % tracks.length]?.track;
        if (!track) continue;
        const stats = await track.getRTCStatsReport().catch(() => undefined);
        if (disposed) return;
        stats?.forEach((r) => {
          if (r.type !== 'inbound-rtp' || r.kind !== 'audio') return;
          const old = previous.get(track);
          const next = {
            timestamp: r.timestamp,
            packets: r.packetsReceived,
            lost: r.packetsLost ?? 0,
            concealed: r.concealedSamples ?? 0,
            total: r.totalSamplesReceived ?? 0,
          };
          previous.set(track, next);
          if (!old || next.timestamp - old.timestamp > 30000 || next.packets <= old.packets) return;
          lost += Math.max(0, next.lost - old.lost);
          if (next.total > old.total)
            concealed = Math.max(concealed, (100 * (next.concealed - old.concealed)) / (next.total - old.total));
          jitter = Math.max(jitter, 1000 * (r.jitter ?? 0));
        });
      }
      const mic = room.localParticipant.getTrackPublication(source);
      let upstream = 0;
      if (mic?.track && !mic.isMuted) {
        const stats = await mic.track.getRTCStatsReport().catch(() => undefined);
        if (disposed) return;
        stats?.forEach((r) => {
          if (r.type === 'remote-inbound-rtp' && r.kind === 'audio')
            upstream = Math.max(upstream, 100 * (r.fractionLost ?? 0));
        });
      }
      if (
        (lost >= 3 || concealed >= 1 || jitter >= 50 || upstream >= 2) &&
        performance.now() - lastReport > 15000
      ) {
        lastReport = performance.now();
        report(Math.round(upstream), Math.round(lost), Math.round(concealed), Math.round(jitter));
      }
    } finally {
      busy = false;
    }
  }, 5000);
  return () => {
    disposed = true;
    window.clearInterval(timer);
  };
}
