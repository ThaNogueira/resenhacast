// One sender per share. Do not change the user's saved capture preset.
type ScreenTarget = { width: number; height: number; frameRate: number; maxBitrate: number };

export async function screenCodec(track: MediaStreamTrack, target: ScreenTarget): Promise<'h264' | 'vp8'> {
  // Electron builds can expose H.264 even when they only have a software encoder.
  // Prefer H.264 only when the client reports efficient WebRTC encoding.
  try {
    const { width, height } = track.getSettings();
    const result = await navigator.mediaCapabilities.encodingInfo({
      type: 'webrtc',
      video: {
        contentType: 'video/H264', width: width || target.width, height: height || target.height,
        framerate: target.frameRate, bitrate: target.maxBitrate,
      },
    });
    if (result.supported && result.powerEfficient && result.smooth) return 'h264';
  } catch { /* No capability result. Keep the SDK's interoperable VP8 default. */ }
  return 'vp8';
}

export class ScreenBudget {
  private pressure = 0;
  private healthy = 0;
  level = 0;

  observe(reason: string, encodeSeconds: number, frames: number, fps: number) {
    if (frames <= 0 || encodeSeconds < 0) return this.level;
    const cost = encodeSeconds * fps / frames;
    const busy = reason === 'cpu' || reason === 'bandwidth' || cost > 0.75;
    this.pressure = busy ? this.pressure + 1 : 0;
    this.healthy = !busy && cost < 0.45 ? this.healthy + 1 : 0;
    if (this.pressure >= 2 && this.level < 2) {
      this.level++;
      this.pressure = 0;
    } else if (this.healthy >= 6 && this.level > 0) {
      this.level--;
      this.healthy = 0;
    }
    return this.level;
  }
}

// Throttle capture at the source, not just the sender. Use deltas, not lifetime
// averages, so a brief spike doesn't penalize the rest of the game.
export function watchScreen(track: MediaStreamTrack, sender: RTCRtpSender, target: ScreenTarget) {
  const budget = new ScreenBudget();
  let previous: RTCOutboundRtpStreamStats | undefined;
  let applied = 0;
  let stopped = false;
  let pending = false;
  const fps = (level: number) => Math.round(target.frameRate * [1, 0.75, 0.5][level]);
  const timer = window.setInterval(async () => {
    if (pending || stopped || track.readyState !== 'live' || sender.track !== track) return;
    pending = true;
    try {
      const report = await sender.getStats().catch(() => undefined);
      if (!report || stopped) return;
      let current: RTCOutboundRtpStreamStats | undefined;
      report.forEach(row => {
        if (row.type === 'outbound-rtp' && row.kind === 'video' && row.framesEncoded) current = row;
      });
      const last = previous;
      previous = current;
      if (stopped || !last || !current || last.ssrc !== current.ssrc || current.totalEncodeTime == null || last.totalEncodeTime == null) return;
      const level = budget.observe(current.qualityLimitationReason ?? '', current.totalEncodeTime - last.totalEncodeTime,
        (current.framesEncoded ?? 0) - (last.framesEncoded ?? 0), fps(applied));
      if (level === applied || sender.track !== track || stopped) return;
      const frameRate = fps(level);
      await track.applyConstraints({ ...track.getConstraints(), frameRate: { max: frameRate, ideal: frameRate } });
      applied = level;
    } catch {
      // Some platforms have read-only display tracks. Let WebRTC handle adaptation.
      window.clearInterval(timer);
    } finally { pending = false; }
  }, 2000);
  return () => { stopped = true; window.clearInterval(timer); };
}
