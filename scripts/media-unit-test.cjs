// Offline checks. No microphone, server, browser or network required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('../client/node_modules/typescript');

const clockApi = {};
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync('client/src/voiceClock.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { exports: clockApi },
);
const clock = new clockApi.VoiceClock();
// Reproduce the proportions of the two RTP samples 97.21s apart.
const rate = (10503360 - 7490880) / 48000 / (254.598783242 - 157.385525134);
assert.equal(clock.observe(0, 0), undefined);
assert.equal(clock.observe(1.5, 1.5 * rate), undefined);
assert(Math.abs(clock.observe(3, 3 * rate) - 0.646) < 0.002);
assert.equal(clock.observe(10, 10), undefined, 'ignore system sleep');
clock.reset();
assert.equal(clock.observe(11, 0), undefined);
assert.equal(clock.observe(12.5, 1.25), undefined);
assert(clock.observe(14, 2.75) > 0.9, 'quantized worker progress is healthy');
assert.equal(clock.observe(15, 0), undefined, 'ignore device changes');
assert.equal(clock.observe(18, 0), 0);
console.log('PASS: slow, stalled, quantized, sleep and device reset clocks');

let Processor;
vm.runInNewContext(fs.readFileSync('client/public/pcm-capture-worklet.js', 'utf8'), {
  AudioWorkletProcessor: class {
    port = {};
  },
  registerProcessor(name, ctor) {
    assert.equal(name, 'rc-pcm-capture');
    Processor = ctor;
  },
  ArrayBuffer,
  Float32Array,
});
const pcm = new Processor();
let written = 0;
function send(count) {
  const chunk = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    chunk[i * 2] = ++written;
    chunk[i * 2 + 1] = -written;
  }
  pcm.port.onmessage({ data: chunk.buffer });
}
function render(size) {
  const out = [new Float32Array(size), new Float32Array(size)];
  assert.equal(pcm.process([], [out]), true);
  return out;
}
send(960);
assert(render(128)[0].every((v) => !v));
send(480);
for (let tick = 0; tick < 100; tick++) {
  const [left, right] = render(480);
  for (let i = 0; i < left.length; i++) {
    assert.equal(left[i], tick * 480 + i + 1);
    assert.equal(left[i], -right[i]);
  }
  send(480);
}
render(1600);
send(480);
assert(render(128)[0].every((v) => !v));
send(16000);
assert.equal(render(128)[0][96], written - pcm.refill + 97);
assert.equal(pcm.underruns, 1);
assert.equal(pcm.trims, 1);
assert.equal(pcm.refill, 2400);

const output = ts.transpileModule(fs.readFileSync('client/src/screenPerformance.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const api = {};
let tick;
const timers = {
  setInterval(fn, delay) {
    assert.equal(delay, 2000);
    tick = fn;
    return 1;
  },
  clearInterval(id) {
    assert.equal(id, 1);
    tick = null;
  },
};
const capabilities = { encodingInfo: async () => ({ supported: true, smooth: true, powerEfficient: true }) };
vm.runInNewContext(output.outputText, {
  exports: api,
  window: timers,
  navigator: { mediaCapabilities: capabilities },
  RTCRtpSender: { getCapabilities: () => ({ codecs: [
    { mimeType: 'video/VP9', sdpFmtpLine: 'profile-id=0' },
    { mimeType: 'video/H264', sdpFmtpLine: 'profile-level-id=640032;packetization-mode=1' },
    { mimeType: 'video/H264', sdpFmtpLine: 'profile-level-id=42e01f;packetization-mode=0' },
    { mimeType: 'video/H264', sdpFmtpLine: 'packetization-mode=1;profile-level-id=42001f' },
  ] }) },
  performance: { now: () => timers.now },
});
assert.equal(api.captureRate(60, true, true), 60);
assert.equal(api.captureRate(30, true, true), 30);
assert.equal(api.motionScale(1280, 688, 2), 4/3);
assert.equal(api.motionScale(1280, 720, 2), 4/3);
assert.equal(api.motionScale(1280, 720, 1), 1.25);
assert.equal(api.motionScale(1920, 1032, 1), 1.5);
assert.equal(api.captureRate(60, false, true), 60);
assert.equal(api.captureRate(60, true, false), 60);
const senderCost = new api.ScreenBudget();
for (let i = 0; i < 8; i++) assert.equal(senderCost.observe('none', 1.35, 90, 60, false, 2), 0);
for (let i = 0; i < 2; i++) senderCost.observe('none', 1.86, 90, 60, false, 2);
assert.equal(senderCost.level, 1);
const budget = new api.ScreenBudget();
const frozen = new api.ScreenBudget();
for (let i = 0; i < 5; i++) assert.equal(frozen.observe('none', 0, 0, 60), 0);
assert.equal(frozen.observe('cpu', 0, 0, 60), 0);
assert.equal(frozen.observe('cpu', 0, 0, 60), 1);
assert.equal(frozen.observe('none', 0, 0, 60, true), 1);
assert.equal(frozen.observe('none', 0, 0, 60, true), 2);
const normal = () => budget.observe('none', 0.2, 120, 60);
assert.equal(budget.observe('cpu', 0.1, 120, 60), 0);
assert.equal(normal(), 0);
for (let i = 0; i < 4; i++) budget.observe('bandwidth', 0.3, 120, 60);
assert.equal(budget.level, 2);
for (let i = 0; i < 12; i++) normal();
assert.equal(budget.level, 0);
assert.equal(budget.observe('none', 1.8, 120, 60), 0);
assert.equal(budget.observe('none', 1.8, 120, 60), 1);

async function checkSender() {
  const upload = new api.UploadBudget();
  let maxBitrate = 4000000;
  const wire = {
    getParameters: () => ({encodings:[{maxBitrate, active: true}]}),
    setParameters: async params => {
      assert.equal(params.encodings[0].active, true);
      maxBitrate = params.encodings[0].maxBitrate;
    },
  };
  const queue = ms => upload.observe(wire, 6000000, ms, 3500000);
  await queue(200);
  await queue(200);
  assert.equal(maxBitrate,4000000);
  await queue(100);
  assert.equal(maxBitrate,4000000);
  await queue(80);
  assert.equal(maxBitrate,4000000, 'a draining queue should not trigger another cut');
  await queue(90);
  await queue(90);
  assert.equal(maxBitrate,2975000);
  for (let i=0;i<10;i++) await queue(3);
  assert.equal(maxBitrate,4000000);
  await queue(85);
  await queue(90);
  maxBitrate = 1200000; // an independent SDK change wins
  for (let i=0;i<10;i++) await queue(10);
  assert.equal(maxBitrate,1200000);
  const resume = new api.UploadBudget();
  maxBitrate = 8000000;
  for (let i = 0; i < 6; i++) await resume.observe(wire, 8000000, 2, 1800000, 8);
  assert.equal(maxBitrate, 3000000);
  for (let i = 0; i < 3; i++) await resume.observe(wire, 8000000, 2, maxBitrate, 48);
  assert.equal(maxBitrate, 8000000);
  // Extreme startup bufferbloat (>= 350 ms, e.g. 714 ms pacer spike) must cut on sample 2 without waiting 10s
  const spike = new api.UploadBudget();
  maxBitrate = 5200000;
  await spike.observe(wire, 5200000, 714, 5800000);
  assert.equal(maxBitrate, 5200000, 'sample 1 still ignores initial keyframe burst');
  await spike.observe(wire, 5200000, 714, 5800000);
  assert(maxBitrate < 5200000, 'sample 2 immediately relieves >= 350ms bufferbloat spike');
  const applied = [];
  const widths = [];
  const track = {
    readyState: 'live',
    getSettings: () => ({ width: 1920, height: 1080 }),
    getConstraints: () => ({ width: { max: 1920 } }),
    applyConstraints: async ({ width, frameRate }) => {
      widths.push(width.max);
      assert.equal(frameRate.max, frameRate.ideal);
      applied.push(frameRate.max);
    },
  };
  const target = Object.freeze({ width: 1920, height: 1080, frameRate: 60, maxBitrate: 5200000 });
  const accelerated = api.motionTarget(target, true, 'h264');
  assert.equal(accelerated.maxBitrate, 8000000);
  assert.equal(accelerated.frameRate, 60);
  assert.equal(target.maxBitrate, 5200000);
  assert.equal(api.motionTarget(target, true, 'vp8'), target);
  assert.equal(api.motionTarget(target, false, 'h264'), target);
  for (const other of [{ ...target, frameRate: 30 }, { ...target, width: 1280, height: 720 }]) {
    assert.equal(api.motionTarget(other, true, 'h264'), other);
  }
  assert.equal(await api.screenCodec(track, target), 'h264');
  assert.equal(await api.screenCodec(track, target, true, 'vp9'), 'vp9');
  assert.equal(await api.screenCodec(track, target, true, 'vp8'), 'vp8');
  const camera = new api.CameraBudget();
  let layers = [{active:true, maxFramerate:30, maxBitrate:1700000}];
  const cam = {
    track: {readyState:'live',getSettings:()=>({width:1280,height:720})},
    getParameters:()=>({encodings:structuredClone(layers)}),
    setParameters:async p=>{layers=p.encodings},
  };
  await camera.set(cam, true);
  assert.deepEqual(layers,[{active:true,maxFramerate:24,maxBitrate:450000,scaleResolutionDownBy:2}]);
  layers[0].maxBitrate = 220000; // simulated independent SFU cap
  await camera.set(cam, false);
  assert.deepEqual(layers,[{active:true,maxFramerate:30,maxBitrate:220000}]);
  layers = [{rid:'q',active:false,maxBitrate:90000,maxFramerate:10,scaleResolutionDownBy:4},
    {rid:'f',active:true,maxFramerate:30,maxBitrate:1500000,scaleResolutionDownBy:1}];
  const baseline = structuredClone(layers);
  await camera.set(cam,true);
  assert.deepEqual(layers[0],baseline[0]);
  assert.equal(layers[1].maxBitrate,450000);
  await camera.set(cam,false);
  assert.deepEqual(layers,baseline);
  await Promise.all([camera.set(cam,true),camera.set(cam,false)]);
  assert.deepEqual(layers,baseline);
  console.log('PASS: VP9 and VP8 choice, reversible camera limits and inactive layers');
  capabilities.encodingInfo = async () => ({ supported: true, smooth: true, powerEfficient: false });
  assert.equal(await api.screenCodec(track, target), 'vp8');
  capabilities.encodingInfo = async ({video}) => ({
    supported: true, smooth: true,
    powerEfficient: video.contentType === 'video/H264;profile-level-id=42001f;packetization-mode=1',
  });
  assert.equal(await api.screenCodec(track, target, true), 'h264');
  assert.equal(await api.screenCodec(track, target, false), 'h264');
  // Even if only High Profile (640032) is marked powerEfficient by a driver, hardware H.264 is still detected
  capabilities.encodingInfo = async ({video}) => ({
    supported: true, smooth: true,
    powerEfficient: video.contentType === 'video/H264;profile-level-id=640032;packetization-mode=1',
  });
  assert.equal(await api.screenCodec(track, target, true), 'h264');
  capabilities.encodingInfo = async ({video}) => {
    if (/42001f/.test(video.contentType)) throw Error('rejected baseline');
    return { supported: true, smooth: true, powerEfficient: /640032/.test(video.contentType) };
  };
  assert.equal(await api.screenCodec(track, target, true), 'h264', 'one rejected profile must not cancel the remaining probes');
  capabilities.encodingInfo = async () => { throw Error('no WebRTC capabilities'); };
  assert.equal(await api.screenCodec(track, target, true), 'vp8');
  let samples = 0;
  const sender = {
    track,
    getStats: async () => {
      if (++samples === 1) throw Error('Transient RTC stats failure');
      return [
        {
          type: 'outbound-rtp',
          kind: 'video',
          ssrc: 42,
          framesEncoded: 60 * samples,
          totalEncodeTime: 0.2 * samples,
          qualityLimitationReason: samples <= 6 ? 'cpu' : 'none',
        },
      ];
    },
  };
  const stop = api.watchScreen(track, sender, target);
  for (let i = 0; i < 18; i++) await tick();
  assert.deepEqual(applied, [45, 30, 45, 60]);
  assert.deepEqual(widths, [1920, 1280, 1920, 1920]);
  stop();
  assert.equal(tick, null);
  // A fast encoder can feed a congested sender even without a CPU or bandwidth flag.
  for (const cause of ['queue', 'unsent', 'capture', 'flowing', 'ramp', 'transient']) {
    let count = 0;
    const changes = [];
    const moving = {
      ...track,
      getSettings: () => ({ width: 1280, height: 720 }),
      getConstraints: () => ({ width: { max: 1280 } }),
      applyConstraints: async c => {
        if (cause === 'transient' && count === 3) throw Error('display changed');
        changes.push([c.width.max, c.frameRate.max]);
      },
    };
    const publisher = {
      track: moving,
      async getStats() {
        const n = ++count;
        const limited = Math.min(n, 5);
        const encoded = (cause === 'capture' ? n - limited : n) * (cause === 'ramp' ? 40 : 60);
        return new Map([
          ['source', { type: 'media-source', frames: cause === 'ramp' ? encoded : n * 60 }],
          ['send', {
            type: 'outbound-rtp', kind: 'video', ssrc: 1, mediaSourceId: 'source',
            timestamp: n * 2000,
            qualityLimitationReason: cause === 'flowing' || cause === 'ramp' ? 'bandwidth' : cause === 'transient' && n <= 5 ? 'cpu' : 'none',
            framesEncoded: encoded, framesSent: cause === 'unsent' ? (n - limited) * 60 : encoded,
            packetsSent: n * 100, totalPacketSendDelay: cause === 'queue' ? limited * 20 : 0,
          }],
        ]);
      },
    };
    const done = api.watchScreen(moving, publisher, { ...target, frameRate: 30 }, true, cause === 'ramp');
    for (let i = 0; i < 17; i++) await tick();
    const expected = [[1024, 30], [852, 24], [1024, 30], [1280, 30]];
    assert.deepEqual(changes, cause === 'flowing' || cause === 'ramp' ? [] : cause === 'transient' ? expected.slice(1) : expected, cause);
    done();
  }
  const cadence = [];
  const rates = [0, 60, 60, 0, 0, 24, 24, 18, 18, 45, 45, 45, 45, 45, 45];
  let frames = 0;
  const live = { ...track, applyConstraints: async c => { cadence.push(c.frameRate.max); } };
  const release = api.watchScreen(live, {
    track: live,
    getStats: async () => [{
      type: 'outbound-rtp', kind: 'video', ssrc: 1, timestamp: (20 - rates.length) * 2000,
      framesEncoded: frames += rates.shift() * 2, qualityLimitationReason: 'none',
    }],
  }, target, true);
  while (rates.length > 6) {
    await tick();
    if (rates.length > 6) assert.deepEqual(cadence, []);
  }
  assert.deepEqual(cadence, [45]);
  while (rates.length) await tick();
  assert.deepEqual(cadence, [45, 60]);
  release();
  // Healthy network + stable frame cadence, but no headroom on the GPU.
  let sample;
  timers.resenhaDesktop = { monitorGame(cb) { sample = cb; return () => { sample = null; }; } };
  let n = 0;
  const ratesUnderLoad = [];
  const gameTrack = { ...track, applyConstraints: async c => { ratesUnderLoad.push(c.frameRate.max); } };
  const finish = api.watchScreen(gameTrack, {
    track: gameTrack,
    getStats: async () => [{
      type: 'outbound-rtp', kind: 'video', ssrc: 1, timestamp: ++n * 2000,
      framesEncoded: n * 60, framesSent: n * 60, qualityLimitationReason: 'none',
    }],
  }, { ...target, frameRate: 30 }, true, true);
  async function load(cpu, gpu, count) {
    for (let i=0; i<count; i++) {
      timers.now = 2000*n;
      sample(cpu,gpu,timers.now);
      await tick();
    }
  }
  await load(20,98,1);
  await load(45,35,2);
  assert.deepEqual(ratesUnderLoad, []);
  await load(30,97,4);
  await load(30,90,3);
  assert.deepEqual(ratesUnderLoad, [25,20]);
  await load(68,75,10);
  assert.deepEqual(ratesUnderLoad, [25,20,25,30]);
  await load(92,-1,2);
  assert.equal(ratesUnderLoad.at(-1), 25);
  timers.now += 8000;
  await tick();
  assert.equal(ratesUnderLoad.at(-1), 30);
  finish();
  assert.equal(sample,null);
  // Reproduce dynacast pause (0 viewers watching -> active: false, 0 encoded fps while 60 input fps),
  // slow source followed by motion, then sustained local load.
  // Desktop scaling must adjust RTCRtpSender parameters WITHOUT calling track.applyConstraints()
  // (which restarts Windows Graphics Capture / DWM swapchains and causes game input lag).
  const levels = [];
  let counter = 0;
  let sourceFrames = 0;
  let encodedFrames = 0;
  let sourceFps = 60;
  let dynacastActive = false;
  let dimensions = { width: 1920, height: 1080 };
  const captureChanges = [];
  const desktopTrack = {
    ...gameTrack,
    getSettings: () => ({ ...dimensions, frameRate: 60 }),
    getConstraints: () => ({ width: { max: 1920 }, height: { max: 1080 }, frameRate: { max: 60, ideal: 60 } }),
    applyConstraints: async c => {
      dimensions = { width: c.width.max, height: c.height.max };
      captureChanges.push([dimensions.width, dimensions.height, c.frameRate.max]);
    },
  };
  let encoding = { maxFramerate: 60, maxBitrate: 3600000, scaleResolutionDownBy: 1 };
  const subscriber = {
    track: desktopTrack,
    getParameters: () => ({ encodings: [{ ...encoding, active: dynacastActive }] }),
    async setParameters(params) {
      encoding = params.encodings[0];
      levels.push([encoding.maxFramerate, encoding.scaleResolutionDownBy]);
    },
    async getStats() {
      sourceFrames += sourceFps * 2;
      encodedFrames += dynacastActive ? 2 * Math.min(sourceFps, encoding.maxFramerate) : 0;
      return new Map([
        ['src', { frames: sourceFrames }],
        ['out', {
          type: 'outbound-rtp', kind: 'video', ssrc: 1, mediaSourceId: 'src',
          active: dynacastActive,
          timestamp: ++counter * 2000, framesEncoded: encodedFrames, framesSent: encodedFrames,
          qualityLimitationReason: 'none',
        }],
      ]);
    },
  };
  const startChanges = ratesUnderLoad.length;
  const dispose = api.watchScreen(desktopTrack, subscriber, target, true, true);
  // While nobody is subscribed (dynacastActive = false), 0 encoded frames must NEVER trigger downscale!
  await load(25, -1, 6);
  assert.deepEqual(levels, [], 'dynacast-paused stream must never downscale to 540p');
  assert.deepEqual(captureChanges, [], 'dynacast-paused stream must never restart Windows capture');
  dynacastActive = true;
  sourceFps = 50;
  await load(31, 22, 3);
  sourceFps = 8;
  await load(31, 22, 8);
  sourceFps = 50;
  await load(31, 22, 2);
  assert.deepEqual(levels, []);
  assert.deepEqual(captureChanges, []);
  await load(93, 20, 6);
  assert.deepEqual(captureChanges, [], 'never call track.applyConstraints mid-stream on Windows desktop');
  assert.deepEqual(levels, [[60, 1.5], [60, 2]], 'scale smoothly via RTCRtpSender pixels before cutting FPS');
  sourceFps = 60;
  await load(100, 20, 4);
  assert.deepEqual(levels, [[60, 1.5], [60, 2], [48, 2]], 'critical sustained load can still protect the game');
  await load(29, 24, 3);
  assert.deepEqual(levels, [[60, 1.5], [60, 2], [48, 2], [60, 1]]);
  assert.equal(encoding.maxBitrate, 3600000);
  assert.equal(ratesUnderLoad.length, startChanges);
  dispose();
  assert.equal(sample, null);

  // Verify zero-AudioContext StereoPcmFramer (arbitrary pipe splits, unaligned slab views, unity gain, soft-knee & trim cap)
  const dspApi = {};
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync('client/src/screenAudioDsp.ts', 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { exports: dspApi, Float32Array, Uint8Array, ArrayBuffer, Math, Number },
  );
  const framer = new dspApi.StereoPcmFramer(100, 4);
  // Generate 3 blocks (1440 stereo frames = 11520 bytes) and push in nasty prime-sized unaligned slices
  const totalTestFrames = 480 * 3;
  const rawInterleaved = new Float32Array(totalTestFrames * 2);
  for (let i = 0; i < totalTestFrames; i++) {
    rawInterleaved[i * 2] = Math.sin(i / 17) * 0.8;
    rawInterleaved[i * 2 + 1] = -Math.sin(i / 17) * 0.8;
  }
  const slab = new Uint8Array(rawInterleaved.byteLength + 7);
  slab.set(new Uint8Array(rawInterleaved.buffer), 3); // intentionally 3-byte unaligned offset!
  let cursor = 3;
  const end = 3 + rawInterleaved.byteLength;
  const stepSizes = [13, 511, 1920, 7, 3841, 10000];
  let stepIdx = 0;
  while (cursor < end) {
    const len = Math.min(stepSizes[stepIdx++ % stepSizes.length], end - cursor);
    framer.pushChunk(slab.subarray(cursor, cursor + len));
    cursor += len;
  }
  assert.equal(framer.blockCount, 3);
  assert.equal(framer.queuedBlocks, 3);
  assert.equal(framer.trims, 0);
  for (let b = 0; b < 3; b++) {
    const blk = framer.shift();
    assert.equal(blk.timestampUs, b * 10000);
    assert.equal(blk.frames, 480);
    for (let f = 0; f < 480; f++) {
      const idx = b * 480 + f;
      assert(Math.abs(blk.planar[f] - rawInterleaved[idx * 2]) < 1e-6);
      assert(Math.abs(blk.planar[480 + f] - rawInterleaved[idx * 2 + 1]) < 1e-6);
    }
  }
  // Test 200% boost + soft-knee peak protection & bounded queue trim
  framer.setVolume(200);
  const loudBlock = new Float32Array(480 * 2).fill(0.85);
  for (let k = 0; k < 6; k++) framer.pushChunk(loudBlock);
  assert.equal(framer.queuedBlocks, 4, 'queue never accumulates > maxQueuedBlocks latency');
  assert.equal(framer.trims, 2);
  const boosted = framer.shift();
  assert(boosted.planar.every(s => Number.isFinite(s) && s > 0.92 && s <= 1.0), 'soft-knee protects 200% boost from hard clipping');
  console.log('PASS: StereoPcmFramer unaligned chunks, bit-exact 48 kHz unity gain, 200% soft-knee and latency cap');
  console.log('PASS: dynacast 0-viewer immunity, RTP-only desktop scaling (zero capturer restarts) and 60 fps cadence');
  console.log('PASS: desktop H264 profile, CPU/GPU headroom and stale sampler recovery');
  console.log('PASS: screen pressure, 720p motion, send queue and missing encode time');
  console.log('PASS: stereo PCM, wraparound, refill, stale data, codec and capture FPS recovery');
}
checkSender().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

// The native-window path must hand the PCM port to the worklet before starting capture.
async function testWindowAudioBridge() {
  const { MessageChannel } = require('node:worker_threads');
  const { once } = require('node:events');
  const events = [];
  const sink = new Processor();
  let api, sender;
  const electron = {
    contextBridge: { exposeInMainWorld: (_, bridge) => { api = bridge; } },
    sharedTexture: { setSharedTextureReceiver() {} },
    ipcRenderer: {
      on() {}, send() {},
      postMessage(name, _, [port]) { events.push(name); sender = port; },
      invoke(name) {
        events.push(name);
        return name === 'desktop:video-start' ? new Promise(() => {}) : Promise.resolve({ ok: true });
      },
    },
  };
  vm.runInNewContext(fs.readFileSync('desktop/src/preload.js', 'utf8'), {
    require: name => { assert.equal(name, 'electron'); return electron; },
    process: { platform: 'win32' }, MessageChannel,
    window: {
      location: { origin: 'http://localhost' },
      postMessage(name, origin, [port]) {
        assert.equal(origin, 'http://localhost');
        events.push(name);
        sink.port.onmessage({ data: { port } });
      },
    },
  });
  try {
    await api.windowVideo.start('window:1:0', 'fixture');
    await api.loopback.start('window:1:0', { directPCM: true });
    assert.deepEqual(events, ['desktop:video-start', 'desktop:pcm-connect', 'resenhacast:pcm-port', 'desktop:start-loopback']);
    assert.deepEqual(await once(sender, 'message', { signal: AbortSignal.timeout(2000) }), ['ready']);
    const samples = new Float32Array(1920 * 2);
    for (let i = 0; i < samples.length; i += 2) {
      samples[i] = 0.25;
      samples[i + 1] = -0.125;
    }
    const delivered = once(sink.direct, 'message', { signal: AbortSignal.timeout(2000) });
    sender.postMessage(new Uint8Array(samples.buffer));
    await delivered;
    const output = [new Float32Array(128), new Float32Array(128)];
    sink.process([], [output]);
    assert(output[0].every(n => n === 0.25) && output[1].every(n => n === -0.125));
    api.windowVideo.stop('fixture');
    events.length = 0;
    await api.loopback.start('window:1:0', { directPCM: true });
    assert.deepEqual(events, ['desktop:start-loopback']);
    console.log('PASS: simulated Electron IPC, real MessageChannel, stereo samples in the PCM worklet');
  } finally {
    sender?.close();
    sink.port.onmessage({ data: 'stop' });
  }
}
testWindowAudioBridge().catch(error => { console.error(error); process.exitCode = 1; });
