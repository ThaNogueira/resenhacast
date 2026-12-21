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
});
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
  for (const cause of ['queue', 'unsent', 'capture', 'flowing', 'transient']) {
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
        const encoded = (cause === 'capture' ? n - limited : n) * 60;
        return new Map([
          ['source', { type: 'media-source', frames: n * 60 }],
          ['send', {
            type: 'outbound-rtp', kind: 'video', ssrc: 1, mediaSourceId: 'source',
            timestamp: n * 2000,
            qualityLimitationReason: cause === 'flowing' ? 'bandwidth' : cause === 'transient' && n <= 5 ? 'cpu' : 'none',
            framesEncoded: encoded, framesSent: cause === 'unsent' ? (n - limited) * 60 : encoded,
            packetsSent: n * 100, totalPacketSendDelay: cause === 'queue' ? limited * 20 : 0,
          }],
        ]);
      },
    };
    const done = api.watchScreen(moving, publisher, { ...target, frameRate: 30 }, true);
    for (let i = 0; i < 17; i++) await tick();
    const expected = [[1024, 30], [852, 24], [1024, 30], [1280, 30]];
    assert.deepEqual(changes, cause === 'flowing' ? [] : cause === 'transient' ? expected.slice(1) : expected, cause);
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
  console.log('PASS: screen pressure, 720p motion, send queue and missing encode time');
  console.log('PASS: stereo PCM, wraparound, refill, stale data, codec and capture FPS recovery');
}
checkSender().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
