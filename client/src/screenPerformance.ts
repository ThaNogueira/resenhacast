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

  observe(reason: string, encodeSeconds: number, frames: number, fps: number, dropped = false) {
    if (frames < 0 || encodeSeconds < 0) return this.level;
    const limited = reason === 'cpu' || reason === 'bandwidth' || dropped;
    if (!frames && !limited) {
      // Static content is neither pressure nor evidence that a higher tier is sustainable.
      this.pressure = this.healthy = 0;
      return this.level;
    }
    const cost = frames ? encodeSeconds * fps / frames : 0;
    const busy = limited || cost > 0.75;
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
export function watchScreen(track: MediaStreamTrack, sender: RTCRtpSender, target: ScreenTarget, motion = false) {
  const budget = new ScreenBudget();
  let previous: RTCOutboundRtpStreamStats | undefined;
  let previousCaptured: number | undefined;
  const initial = track.getSettings?.();
  const width = initial?.width || target.width;
  const height = initial?.height || target.height;
  const original = track.getConstraints();
  let applied = 0;
  let stopped = false;
  let pending = false;
  const fps = (level: number) => {
    if (motion && target.frameRate === 30) return [30, 30, 24][level];
    return Math.round(target.frameRate * [1, 0.75, 0.5][level]);
  };
  let retryAfter = 0;
  let establishedMotion = false;
  const timer = window.setInterval(async () => {
    if (pending || stopped || track.readyState !== 'live' || sender.track !== track) return;
    pending = true;
    try {
      const report = await sender.getStats().catch(() => undefined);
      if (!report || stopped) return;
      let current: RTCOutboundRtpStreamStats | undefined;
      report.forEach(row => {
        if (row.type === 'outbound-rtp' && row.kind === 'video' && row.framesEncoded != null) current = row;
      });
      const last = previous;
      previous = current;
      const captured = current?.mediaSourceId ? report.get(current.mediaSourceId)?.frames : undefined;
      const input = captured - (previousCaptured ?? captured);
      previousCaptured = captured;
      if (!last || !current || last.ssrc !== current.ssrc || sender.track !== track) {
        establishedMotion = false;
        return;
      }
      const frames = (current.framesEncoded ?? 0) - (last.framesEncoded ?? 0);
      const encodedTime = (current.totalEncodeTime ?? 0) - (last.totalEncodeTime ?? 0);
      const sent = (current.framesSent ?? 0) - (last.framesSent ?? 0);
      const packets = (current.packetsSent ?? 0) - (last.packetsSent ?? 0);
      const delay = (current.totalPacketSendDelay ?? 0) - (last.totalPacketSendDelay ?? 0);
      // A good bitrate can still hide frames stuck after encoding. Require actual
      // motion or sustained packet queuing, never infer a freeze from low FPS alone.
      const backlog = (current.framesSent != null && last.framesSent != null && frames >= 8 && sent < frames * 0.6)
        || (packets >= 20 && frames >= 4 && delay / packets > 0.15);
      const dropped = input >= 12 && frames < input * 0.6;
      // WebRTC may report bandwidth while it is already maintaining frame cadence
      // by scaling down internally. Avoid a second reduction at the capture source.
      const seconds = (current.timestamp - last.timestamp) / 1000;
      const flowing = seconds > 0 && frames >= seconds * fps(applied) * 0.8;
      // A busy renderer may stop producing frames at the requested cadence while
      // WebRTC reports no limitation. Only react after real-time motion was seen.
      // A still desktop and a steady 24 fps video should keep their resolution.
      if (flowing) establishedMotion = true;
      const slowMotion = motion && establishedMotion && seconds > 0 && frames >= seconds * 5
        && frames < seconds * Math.min(21, target.frameRate * 0.5);
      const reason = current.qualityLimitationReason ?? '';
      const level = budget.observe(motion && flowing && reason === 'bandwidth' ? '' : reason, encodedTime,
        frames, fps(applied), dropped || backlog || slowMotion);
      if (seconds > 0 && (frames > 0 || dropped) && (backlog || dropped || level !== applied || !flowing)) {
        window.resenhaDesktop?.reportScreenStats?.(
          Math.round(frames / seconds), current.framesSent == null ? -1 : Math.round(sent / seconds),
          packets > 0 ? Math.round(1000 * delay / packets) : 0, level, reason || 'none',
        );
      }
      if (retryAfter > 0) { retryAfter--; return; }
      if (level === applied) return;
      const frameRate = fps(level);
      const constraints = { ...original, frameRate: { max: frameRate, ideal: frameRate } };
      // Under sustained overload reduce pixel work too. Keep the source aspect
      // ratio and restore the original constraints when pressure subsides.
      const pixels = width * height;
      const cap = motion
        ? Math.max(854 * 480, Math.min(pixels * (level === 1 ? 0.64 : 0.44), level === 1 ? 1600 * 900 : 1280 * 720))
        : 1280 * 720;
      if ((level === 2 || (motion && level === 1)) && pixels > cap) {
        const scale = Math.sqrt(cap / pixels);
        constraints.width = { max: 2 * Math.floor(width * scale / 2) };
        constraints.height = { max: 2 * Math.floor(height * scale / 2) };
      }
      try {
        await track.applyConstraints(constraints);
      } catch (error) {
        if (!level || stopped || sender.track !== track || track.readyState !== 'live') throw error;
        // Some capturers accept frame-rate changes only.
        const fallback = Math.round(target.frameRate * [1, 0.75, 0.5][level]);
        await track.applyConstraints({ ...original, frameRate: { ideal: fallback, max: fallback } });
      }
      applied = level;
    } catch {
      // A transient display change should not disable adaptation for the entire call.
      retryAfter = 2;
    } finally { pending = false; }
  }, 2000);
  return () => { stopped = true; window.clearInterval(timer); };
}
