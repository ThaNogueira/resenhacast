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
    { mimeType: 'video/H264', sdpFmtpLine: 'profile-level-id=640032;packetization-mode=1' },
    { mimeType: 'video/H264', sdpFmtpLine: 'profile-level-id=42e01f;packetization-mode=0' },
    { mimeType: 'video/H264', sdpFmtpLine: 'packetization-mode=1;profile-level-id=42001f' },
  ] }) },
  performance: { now: () => timers.now },
});
assert.equal(api.captureRate(60, true, true), 68);
assert.equal(api.captureRate(30, true, true), 34);
assert.equal(api.motionScale(1280, 688, 2), 4/3);
assert.equal(api.motionScale(1280, 720, 2), 4/3);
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
  const target = Object.freeze({ width: 1920, height: 1080, frameRate: 60, maxBitrate: 6000000 });
  assert.equal(await api.screenCodec(track, target), 'h264');
  capabilities.encodingInfo = async () => ({ supported: true, smooth: true, powerEfficient: false });
  assert.equal(await api.screenCodec(track, target), 'vp8');
  capabilities.encodingInfo = async ({video}) => ({
    supported: true, smooth: true,
    powerEfficient: video.contentType === 'video/H264;profile-level-id=42001f;packetization-mode=1',
  });
  assert.equal(await api.screenCodec(track, target, true), 'h264');
  assert.equal(await api.screenCodec(track, target), 'vp8');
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
  assert.deepEqual(ratesUnderLoad, [25,20,25,34]);
  await load(92,-1,2);
  assert.equal(ratesUnderLoad.at(-1), 25);
  timers.now += 8000;
  await tick();
  assert.equal(ratesUnderLoad.at(-1), 34);
  finish();
  assert.equal(sample,null);
  // Reproduce a slow source followed by motion, then sustained local load.
  // Preserve both the captured track and independent bitrate settings.
  const levels = [];
  let counter = 0;
  let sourceFrames = 0;
  let encodedFrames = 0;
  let sourceFps = 50;
  let dimensions = { width: 1920, height: 1080 };
  const captureChanges = [];
  const desktopTrack = {
    ...gameTrack,
    getSettings: () => ({ ...dimensions, frameRate: 68 }),
    getConstraints: () => ({ width: { max: 1920 }, height: { max: 1080 }, frameRate: { max: 68, ideal: 68 } }),
    applyConstraints: async c => {
      dimensions = { width: c.width.max, height: c.height.max };
      captureChanges.push([dimensions.width, dimensions.height, c.frameRate.max]);
    },
  };
  let encoding = { maxFramerate: 60, maxBitrate: 3600000 };
  const subscriber = {
    track: desktopTrack,
    getParameters: () => ({ encodings: [{ ...encoding }] }),
    async setParameters(params) {
      encoding = params.encodings[0];
      levels.push([encoding.maxFramerate, encoding.scaleResolutionDownBy]);
    },
    async getStats() {
      sourceFrames += sourceFps * 2;
      encodedFrames += 2 * Math.min(sourceFps, encoding.maxFramerate);
      return new Map([
        ['src', { frames: sourceFrames }],
        ['out', {
          type: 'outbound-rtp', kind: 'video', ssrc: 1, mediaSourceId: 'src',
          timestamp: ++counter * 2000, framesEncoded: encodedFrames, framesSent: encodedFrames,
          qualityLimitationReason: 'none',
        }],
      ]);
    },
  };
  const startChanges = ratesUnderLoad.length;
  const dispose = api.watchScreen(desktopTrack, subscriber, target, true, true);
  await load(31, 22, 3);
  sourceFps = 8;
  await load(31, 22, 8);
  sourceFps = 50;
  await load(31, 22, 2);
  assert.deepEqual(levels, []);
  assert.deepEqual(captureChanges, []);
  await load(93, 20, 6);
  assert.deepEqual(captureChanges, [[1280, 720, 68], [960, 540, 68]]);
  assert.equal(encoding.maxFramerate, 60, 'reduce capture pixels before FPS');
  assert.deepEqual(levels, [], 'do not also scale a capture already at the pixel ceiling');
  sourceFps = 60;
  await load(100, 20, 4);
  assert.deepEqual(levels, [[48, 1]], 'critical sustained load can still protect the game');
  await load(29, 24, 3);
  assert.deepEqual(levels, [[48, 1], [60, 1]]);
  assert.deepEqual(captureChanges, [[1280, 720, 68], [960, 540, 68], [1920, 1080, 68]]);
  assert.equal(encoding.maxBitrate, 3600000);
  assert.equal(ratesUnderLoad.length, startChanges);
  dispose();
  assert.equal(sample, null);
  console.log('PASS: 8 fps source recovery, queue ramp, capture-first desktop scaling and 60 fps cadence');
  console.log('PASS: desktop H264 profile, CPU/GPU headroom and stale sampler recovery');
  console.log('PASS: screen pressure, 720p motion, send queue and missing encode time');
  console.log('PASS: stereo PCM, wraparound, refill, stale data, codec and capture FPS recovery');
}
checkSender().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
