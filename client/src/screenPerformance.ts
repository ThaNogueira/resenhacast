// One sender per share. Do not change the user's saved capture preset.
type ScreenTarget = { width: number; height: number; frameRate: number; maxBitrate: number };

// Chromium fallback uses the selected rate without oversampling.
export function captureRate(fps: number, _desktop?: boolean, _motion?: boolean) {
  return fps;
}

export function motionTarget<T extends ScreenTarget>(target: T, fastWindow: boolean, codec: string): T {
  if (!fastWindow || codec !== 'h264' || target.frameRate !== 60 ||
      target.width !== 1920 || target.height !== 1080) return target;
  // Let WebRTC probe up to 8 Mbps. The same ceiling must be used when
  // recovering from congestion. Never mutate the shared preset.
  return { ...target, maxBitrate: 8_000_000 };
}

export async function screenCodec(track: MediaStreamTrack, target: ScreenTarget, desktop = false,
    preference: 'auto' | 'vp8' | 'vp9' = 'auto'): Promise<'h264' | 'vp8' | 'vp9'> {
  if (preference === 'vp8') return 'vp8';
  try {
    if (preference === 'vp9') {
      const codecs = RTCRtpSender.getCapabilities('video')?.codecs ?? [];
      return codecs.some(c => c.mimeType.toLowerCase() === 'video/vp9' &&
        (!c.sdpFmtpLine || /(?:^|;)\s*profile-id=0(?:;|$)/i.test(c.sdpFmtpLine))) ? 'vp9' : 'vp8';
    }
    const { width, height } = track.getSettings();
    const candidates: string[] = [];
    if (typeof RTCRtpSender !== 'undefined' && RTCRtpSender.getCapabilities) {
      // LiveKit negotiates packetized H.264 (packetization-mode=1).
      // Querying bare 'video/H264' without profile-level-id hits software OpenH264 in Chromium,
      // and some Windows drivers list 42e01f (OpenH264, powerEfficient: false) ahead of 42001f /
      // 4d001f / 640032 (MediaFoundation NVENC/AMF/QSV, powerEfficient: true). Probe hardware-backed
      // profiles in priority order before falling back to VP8.
      const profiles = new Set<string>();
      for (const codec of RTCRtpSender.getCapabilities('video')?.codecs ?? []) {
        if (codec.mimeType.toLowerCase() !== 'video/h264') continue;
        const fmtp = codec.sdpFmtpLine ?? '';
        if (!/(?:^|;)\s*packetization-mode=1(?:;|$)/i.test(fmtp)) continue;
        const profile = fmtp.match(/profile-level-id=([0-9a-f]{6})/i)?.[1]?.toLowerCase();
        if (profile && /^(?:42|4d|64)/.test(profile)) profiles.add(profile);
      }
      const rank = (p: string) =>
        p.startsWith('4200') ? 0 : p.startsWith('64') ? 1 : p.startsWith('4d') ? 2 : 3;
      for (const profile of [...profiles].sort((a, b) => rank(a) - rank(b))) {
        candidates.push(`video/H264;profile-level-id=${profile};packetization-mode=1`);
      }
      if (!candidates.length) {
        if (desktop) return 'vp8';
        candidates.push('video/H264');
      }
    } else {
      candidates.push('video/H264');
    }

    for (const contentType of candidates) {
      // Some drivers reject a single profile while supporting another.
      const result = await navigator.mediaCapabilities.encodingInfo({
        type: 'webrtc',
        video: {
          contentType,
          width: width || target.width,
          height: height || target.height,
          framerate: target.frameRate,
          bitrate: target.maxBitrate,
        },
      }).catch(() => null);
      if (result?.supported && result.powerEfficient && result.smooth) return 'h264';
    }
  } catch { /* Keep VP8 on unsupported platforms. */ }
  return 'vp8';
}

// The sender can meet its frame target while competing with a game for the last
// few milliseconds of each frame. Only sustained, fresh Windows samples count.
export class GameBudget {
  private hot = 0;
  private cool = 0;
  private updated = -Infinity;
  private spare = 0;
  private level = 0;
  cpu = -1;
  gpu = -1;

  sample(cpu: number, gpu: number, now: number) {
    this.read(now);
    this.updated = now;
    this.cpu = cpu;
    this.gpu = gpu;
    const valid = cpu >= 0 || gpu >= 0;
    // The desktop sampler intentionally leaves GPU unknown. A healthy CPU is
    // useful evidence there, but two missing readings are not a recovery.
    this.spare = cpu >= 0 && cpu < 60 && gpu < 70 ? this.spare + 1 : 0;
    this.hot = cpu >= 85 || gpu >= 94 ? this.hot + 1 : 0;
    this.cool = valid && cpu < 75 && gpu < 84 ? this.cool + 1 : 0;
    if (this.hot >= 2 && this.level < 2) {
      this.level++;
      this.hot = this.cool = this.spare = 0;
    } else if (this.spare >= 3 && this.level > 0) {
      // The load has gone away. Restore in one step instead of switching twice.
      this.level = this.cool = this.spare = 0;
    } else if (this.cool >= 5 && this.level > 0) {
      this.level--;
      this.cool = 0;
    }
  }

  read(now: number) {
    if (now - this.updated > 6000) {
      this.spare = this.hot = this.cool = this.level = 0;
      this.cpu = this.gpu = -1;
    }
    return this.level;
  }
}

// Keep a little uplink headroom when the sender is actually queueing packets.
// Only touch our single video encoding. Respect a lower cap set by the SDK.
export class UploadBudget {
  private high = 0;
  private clear = 0;
  private samples = 0;
  private original?: number;
  private applied?: number;
  private quiet = 0;
  private lastQueue = 0;
  private recovering = false;

  async observe(sender: RTCRtpSender, max: number, queueMs: number, sentBps: number, sourceFps?: number) {
    if (!Number.isFinite(sentBps) || sentBps <= 0 || queueMs < 0) return;
    // Don't lock in the low throughput of the first keyframe / bandwidth probe,
    // unless an extreme bufferbloat spike (>= 350 ms) is already stalling the pacer on sample 2.
    ++this.samples;
    if (this.samples === 1 || (this.samples === 2 && queueMs < 350)) return;
    // A draining queue needs no further cut. Avoid compounding a WebRTC
    // reduction or applying a new limit on each low-bandwidth probe.
    const draining = this.lastQueue > 0 && queueMs < this.lastQueue * 0.85;
    this.lastQueue = queueMs;
    const severeQueue = queueMs >= 350 && !draining;
    this.high = severeQueue ? 2 : queueMs >= 65 && !draining ? this.high + 1 : 0;
    this.clear = queueMs < 25 ? this.clear + 1 : 0;
    // After a static/slow scene WebRTC's pacer may have learned a much lower
    // rate. Bound the first burst and ramp back quickly while the queue is empty.
    this.quiet = sourceFps != null && sourceFps > 0 && sourceFps <= 12 && sentBps < max * 0.55
      ? this.quiet + 1 : 0;
    const paceResume = this.quiet >= 2 && this.applied == null && max > 3000000;
    if (this.quiet && this.recovering && this.high < 2) return;
    if (!paceResume && this.high < 2 && (this.applied == null || this.clear < (this.recovering ? 1 : 5))) return;
    try {
      const params = sender.getParameters();
      if (params.encodings.length !== 1) return;
      const encoding = params.encodings[0];
      const current = encoding.maxBitrate ?? max;
      if (this.applied != null && current !== this.applied) {
        this.original = this.applied = undefined;
        this.recovering = false;
        this.high = this.clear = 0;
        return;
      }
      this.original ??= Math.min(current, max);
      const congested = this.high >= 2;
      const next = congested
        ? Math.min(current, Math.max(600000, Math.round(current * 0.65), Math.round(Math.min(current, sentBps) * 0.85)))
        : paceResume ? Math.min(current, Math.max(3000000, Math.round(sentBps * 1.35)))
        : Math.min(this.original, Math.round(current * (this.recovering ? 1.5 : 1.25)));
      this.high = this.clear = 0;
      if (next === current) return;
      encoding.maxBitrate = next;
      await sender.setParameters(params);
      this.applied = next === this.original ? undefined : next;
      this.recovering = !congested && this.applied != null && (paceResume || this.recovering);
      if (this.applied == null) this.original = undefined;
    } catch {
      // Renegotiation can invalidate the transaction. Keep capture adaptation active.
      this.high = this.clear = 0;
    }
  }
}

export class ScreenBudget {
  private pressure = 0;
  private healthy = 0;
  level = 0;

  observe(reason: string, encodeSeconds: number, frames: number, fps: number, dropped = false, interval?: number) {
    if (frames < 0 || encodeSeconds < 0) return this.level;
    const limited = reason === 'cpu' || reason === 'bandwidth' || dropped;
    if (!frames && !limited) {
      // Static content is neither pressure nor evidence that a higher tier is sustainable.
      this.pressure = this.healthy = 0;
      return this.level;
    }
    // When only 32–48 frames arrive, projecting the encode cost to 60 can
    // cause expensive resolution switches despite a healthy sender. CPU,
    // queue and frame-loss signals still take precedence over utilization.
    const measured = interval != null && interval > 0;
    const cost = measured ? encodeSeconds / interval : frames ? encodeSeconds * fps / frames : 0;
    const busy = limited || cost > (measured ? 0.88 : 0.75);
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

// Odd output dimensions can force H.264 off the GPU. Prefer simple ratios
// and tolerate both rounding and truncation by the native scaler.
export function motionScale(width: number, height: number, level: number) {
  // 720p used to do nothing on the first pressure tier. Keep 60 fps and
  // relieve the encoder earlier, even when the selected preset is 720p.
  const cap = level === 2 ? 960 * 540 : width * height <= 1280 * 720 ? 1024 * 576 : 1280 * 720;
  if (!level || width * height <= cap) return 1;
  const min = Math.sqrt(width * height / cap);
  const even = (n: number) => Math.floor(n) % 2 === 0 && Math.round(n) % 2 === 0;
  const usable = (s: number) => even(width / s) && even(height / s);
  for (const ratio of [1.25, 4/3, 1.5, 2, 8/3, 3, 4]) {
    if (ratio >= min && ratio <= min * 1.1 && usable(ratio)) return ratio;
  }
  const start = 2 * Math.floor(width / min / 2);
  for (let w = start; w >= Math.max(2, start - 64); w -= 2) {
    if (usable(width / w)) return width / w;
  }
  return Math.ceil(min);
}

// Changing capture constraints restarts some Windows capturers, even if
// only the frame limit changed. Pace and scale the single RTP layer first.
// Never replace a lower cap set independently by LiveKit.
class MotionSender {
  private original?: { scale: number; fps: number };
  private owned?: { scale: number; fps: number };

  async adapt(sender: RTCRtpSender, target: ScreenTarget, level: number, width: number, height: number, fps: number) {
    const params = sender.getParameters();
    if (params.encodings.length !== 1) return false;
    const encoding = params.encodings[0];
    const scale = encoding.scaleResolutionDownBy ?? 1;
    const current = encoding.maxFramerate ?? target.frameRate;
    if (this.owned && (current !== this.owned.fps || Math.abs(scale - this.owned.scale) > 0.001)) {
      this.original = this.owned = undefined;
      return false;
    }
    this.original ??= { scale, fps: Math.min(current, target.frameRate) };
    const nextScale = Math.max(this.original.scale, motionScale(width, height, level));
    const nextFps = Math.min(this.original.fps, fps);
    if (nextScale !== scale || nextFps !== current) {
      encoding.scaleResolutionDownBy = nextScale;
      encoding.maxFramerate = nextFps;
      await sender.setParameters(params);
    }
    this.owned = { scale: nextScale, fps: nextFps };
    return true;
  }
}

// Reserve room for the active screen without restarting the camera or
// changing LiveKit's subscription state. Queue stop/start against setParameters
// and restore only the limits we still own, even across layer changes.
export class CameraBudget {
  private pending = Promise.resolve();
  private saved = new WeakMap<RTCRtpSender, Map<string, {
    before: RTCRtpEncodingParameters; applied: RTCRtpEncodingParameters;
  }>>();

  set(sender: RTCRtpSender | undefined, sharing: boolean) {
    if (!sender) return;
    this.pending = this.pending.then(async () => {
      if (!sender.track || sender.track.readyState !== 'live') return;
      const previous = this.saved.get(sender);
      if (!sharing && !previous) return;
      const params = sender.getParameters();
      const layers = new Map<string, {before: RTCRtpEncodingParameters; applied: RTCRtpEncodingParameters}>();
      const { width = 0, height = 0 } = sender.track.getSettings();
      const scale = Math.max(1, Math.sqrt(width * height / (640 * 360)));
      let changed = false;
      for (const enc of params.encodings) {
        const key = enc.rid ?? 'single';
        const owned = previous?.get(key);
        if (sharing) {
          if (owned) { layers.set(key, owned); continue; }
          const before = { ...enc };
          const small = (enc.scaleResolutionDownBy ?? 1) > scale;
          enc.maxBitrate = Math.min(enc.maxBitrate ?? Infinity, small ? 150_000 : 450_000);
          enc.maxFramerate = Math.min(enc.maxFramerate ?? Infinity, small ? 15 : 24);
          // Preserve the ordering of spatial layers for simulcast.
          if (params.encodings.length === 1 && scale > (enc.scaleResolutionDownBy ?? 1))
            enc.scaleResolutionDownBy = scale;
          layers.set(key, { before, applied: { ...enc } });
          changed = true;
        } else if (owned) {
          for (const k of ['maxBitrate', 'maxFramerate', 'scaleResolutionDownBy'] as const) {
            if (enc[k] !== owned.applied[k] || enc[k] === owned.before[k]) continue;
            if (owned.before[k] == null) delete enc[k];
            else enc[k] = owned.before[k];
            changed = true;
          }
        }
      }
      if (changed) await sender.setParameters(params);
      if (sharing) this.saved.set(sender, layers);
      else this.saved.delete(sender);
    }).catch(() => { /* Unsupported or renegotiating. Leave capture and audio running. */ });
    return this.pending;
  }
}

// Measure deltas, not lifetime averages. Use source constraints on clients
// without single-layer sender control and for detail-oriented shares.
export function watchScreen(track: MediaStreamTrack, sender: RTCRtpSender, target: ScreenTarget, motion = false, desktop = false) {
  const budget = new ScreenBudget();
  const game = new GameBudget();
  const upload = new UploadBudget();
  const motionSender = new MotionSender();
  let useSender = (desktop || motion) && typeof sender.getParameters === 'function' && typeof sender.setParameters === 'function';
  const stopLoad = desktop ? window.resenhaDesktop?.monitorGame?.((cpu, gpu) =>
    game.sample(cpu, gpu, performance.now())) : undefined;
  let previous: RTCOutboundRtpStreamStats | undefined;
  let previousCaptured: number | undefined;
  const initial = track.getSettings?.();
  const width = initial?.width || target.width;
  const height = initial?.height || target.height;
  const original = track.getConstraints();
  let applied = 0;
  let appliedFps = target.frameRate;
  let lastReport = -Infinity;
  let stopped = false;
  let pending = false;
  const fps = (level: number) => {
    if (motion && target.frameRate === 30) return [30, 30, 24][level];
    return Math.round(target.frameRate * [1, 0.75, 0.5][level]);
  };
  let retryAfter = 0;
  let establishedMotion = false;
  let severeSamples = 0;
  let clearSamples = 0;
  let cadenceLimited = false;
  const timer = window.setInterval(async () => {
    if (pending || stopped || track.readyState !== 'live' || sender.track !== track) return;
    pending = true;
    try {
      const report = await sender.getStats().catch(() => undefined);
      if (!report || stopped) return;
      let current: (RTCOutboundRtpStreamStats & { powerEfficientEncoder?: boolean; active?: boolean }) | undefined;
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
      // LiveKit dynacast + autoSubscribe: false pauses encoding (active === false -> 0 encoded fps)
      // whenever zero viewers are currently watching. Never mistake an unwatched stream for an
      // encoder drop or crush it down to 540p before viewers join.
      const encodingActive = typeof sender.getParameters === 'function'
        ? sender.getParameters()?.encodings?.[0]?.active
        : undefined;
      if (current.active === false || encodingActive === false) {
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
      const stalled = current.framesSent != null && last.framesSent != null && frames >= 8 && sent < frames * 0.6;
      const backlog = stalled || (packets >= 20 && frames >= 4 && delay / packets > 0.15);
      const seconds = (current.timestamp - last.timestamp) / 1000;
      if (seconds <= 0 || frames < 0 || sent < 0 || packets < 0) return;
      const expected = Math.min(input, seconds * appliedFps);
      const dropped = expected >= 12 && frames < expected * 0.6;
      // WebRTC may report bandwidth while it is already maintaining frame cadence
      // by scaling down internally. Avoid a second reduction at the capture source.
      if ((desktop || useSender) && packets >= 20 && current.totalPacketSendDelay != null &&
          last.totalPacketSendDelay != null && current.bytesSent != null && last.bytesSent != null) {
        await upload.observe(sender, target.maxBitrate, 1000 * delay / packets,
          8 * (current.bytesSent - last.bytesSent) / seconds, motion ? input / seconds : undefined);
        if (stopped || sender.track !== track) return;
      }
      const flowing = frames >= seconds * appliedFps * 0.8;
      // A busy renderer may stop producing frames at the requested cadence while
      // WebRTC reports no limitation. Only react after real-time motion was seen.
      // A still desktop and a steady 24 fps video should keep their resolution.
      if (flowing) establishedMotion = true;
      // A low source rate is not encoder overload. If Windows supplies 8 fps
      // and we send all 8, further reductions cannot recover the missing frames.
      const slowMotion = motion && (!desktop || !Number.isFinite(input)) && establishedMotion && frames >= seconds * 5
        && frames < seconds * Math.min(21, target.frameRate * 0.5);
      const reason = current.qualityLimitationReason ?? '';
      // A bandwidth flag alone is not capture pressure. The sender already
      // scales for the link, and changing Windows capture here stalls delivery
      // during bitrate ramp-up. Keep CPU, frame loss and queue safeguards.
      const rtcLevel = budget.observe(motion && (desktop || flowing) && reason === 'bandwidth' ? '' : reason, encodedTime,
        frames, appliedFps, dropped || (useSender ? stalled : backlog) || slowMotion, desktop && motion ? seconds : undefined);
      const gameLevel = stopLoad ? game.read(performance.now()) : 0;
      const level = Math.max(rtcLevel, gameLevel);
      const pixels = width * height;
      // For 60 Hz gameplay, spend fewer pixels per frame before sacrificing
      // cadence. A hot machine alone doesn't prove the encoder is overloaded.
      // Cut FPS only if the lowest resolution is already active and the sender
      // still cannot keep up (or the machine remains critically saturated).
      const desktop60 = useSender && target.frameRate === 60;
      const stressed = rtcLevel === 2 && (reason === 'cpu' || dropped || stalled || backlog) ||
        gameLevel === 2 && (game.cpu >= 95 || game.gpu >= 98) && input / seconds >= 48;
      severeSamples = desktop60 && applied === 2 && stressed ? severeSamples + 1 : 0;
      clearSamples = !stressed ? clearSamples + 1 : 0;
      if (severeSamples >= 3) cadenceLimited = true;
      if (level < 2 || clearSamples >= 6) cadenceLimited = false;
      const frameRate = useSender
        ? (target.frameRate === 30 ? [30, 30, 25][level] : desktop60
          ? (cadenceLimited ? 48 : 60) : Math.min(target.frameRate, [target.frameRate, 48, 36][level]))
        : gameLevel && target.frameRate === 30
        ? Math.min(fps(level), gameLevel === 1 ? 25 : 20) : fps(level);
      const now = performance.now();
      if ((frames > 0 || input > 0 || dropped) && (now - lastReport >= 10000 || level !== applied || dropped || backlog)) {
        lastReport = now;
        const codec = current.codecId ? report.get(current.codecId)?.mimeType?.split('/')[1] : '';
        window.resenhaDesktop?.reportScreenStats?.(
          Math.round(frames / seconds), current.framesSent == null ? -1 : Math.round(sent / seconds),
          packets > 0 ? Math.round(1000 * delay / packets) : 0, level, reason || 'none', codec || '', game.cpu, game.gpu, {
            input: Number.isFinite(input) && input >= 0 ? Math.round(input / seconds) : -1,
            width: current.frameWidth ?? -1, height: current.frameHeight ?? -1,
            encodeMs: frames && current.totalEncodeTime != null ? Math.round(1000 * encodedTime / frames) : -1,
            hw: current.powerEfficientEncoder == null ? -1 : Number(current.powerEfficientEncoder),
            kbps: current.bytesSent != null && last.bytesSent != null
              ? Math.round((current.bytesSent - last.bytesSent) * 0.008 / seconds) : -1,
            budget: rtcLevel, game: gameLevel,
          },
        );
      }
      if (retryAfter > 0) { retryAfter--; return; }
      // Scale and pace via RTCRtpSender.setParameters (MotionSender) whenever supported instead of
      // calling track.applyConstraints() mid-stream on Windows Desktop. Mutating width/height on a
      // live Windows Graphics Capture / DXGI track restarts the OS capturer, causing DWM swapchain
      // hitches (input lag spikes in fullscreen/borderless games like LoL) and multi-second freezes.
      if (level === applied && frameRate === appliedFps) return;
      if (useSender) {
        try {
          const settings = track.getSettings();
          if (await motionSender.adapt(sender, target, level, settings.width || width, settings.height || height, frameRate)) {
            applied = level;
            appliedFps = frameRate;
            return;
          }
        } catch {
          // A renegotiation invalidates the transaction. Retrying is cheaper
          // than restarting a Windows capturer during mouse movement.
          if (desktop || applied !== 0) { retryAfter = 1; return; }
        }
        if (stopped || sender.track !== track) return;
        if (desktop) { retryAfter = 1; return; }
        useSender = false;
        return;
      }
      const rate = level === 0 ? captureRate(frameRate, desktop, motion) : frameRate;
      const constraints = { ...original, frameRate: { max: rate, ideal: rate } };
      // Under sustained overload reduce pixel work too. Keep the source aspect
      // ratio and restore the original constraints when pressure subsides.
      const cap = motion
        ? Math.max(854 * 480, Math.min(pixels * (level === 1 ? 0.64 : 0.44), level === 1 ? 1600 * 900 : 1280 * 720))
        : 1280 * 720;
      if ((level === 2 || (motion && level === 1)) && pixels > cap) {
        // Round down to even dimensions for 4:2:0 encoders.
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
      appliedFps = frameRate;
    } catch {
      // A transient display change should not disable adaptation for the entire call.
      retryAfter = 2;
    } finally { pending = false; }
  }, 2000);
  return () => { stopped = true; window.clearInterval(timer); stopLoad?.(); };
}
