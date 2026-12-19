// Electron, loopback only. Measure silent Web Audio graphs without capturing real devices.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'rc-clock-')));
for (const flag of [
  'disable-background-timer-throttling',
  'disable-renderer-backgrounding',
  'use-fake-device-for-media-stream',
  'use-fake-ui-for-media-stream',
])
  app.commandLine.appendSwitch(flag);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const assert = require('node:assert/strict');
const assets = path.resolve(__dirname, '../server/public/assets');
const server = http.createServer((req, res) => {
  if (req.url === '/worker.js' || req.url === '/rnnoise.wasm') {
    const js = req.url.endsWith('js');
    const file = fs.readdirSync(assets).find((x) => x.startsWith(js ? 'voiceFrames.worker-' : 'rnnoise_simd-'));
    res.setHeader('Content-Type', js ? 'text/javascript' : 'application/wasm');
    return res.end(fs.readFileSync(path.join(assets, file)));
  }
  res.end('<!doctype html><title>ResenhaCast · teste local</title>');
});
async function init() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { sampleRate: 48000, channelCount: 1, noiseSuppression: false },
  });
  const mic = stream.getAudioTracks()[0];
  const { readable } = new MediaStreamTrackProcessor({ track: mic, maxBufferSize: 8 });
  const out = new MediaStreamTrackGenerator({ kind: 'audio' });
  const { writable } = out;
  const binary = await (await fetch('/rnnoise.wasm')).arrayBuffer();
  const worker = (window.worker = new Worker('/worker.js', { type: 'module' }));
  const prefs = { noiseSuppression: true, noiseEngine: 'rnnoise', autoSensitivity: true, inputVolume: 130 };
  window.failures = window.produced = 0;
  worker.onmessage = (e) => {
    if (e.data.type === 'failure') window.failures++;
    if (e.data.type === 'progress') window.produced = e.data.count;
  };
  worker.onerror = () => window.failures++;
  worker.postMessage({ prefs, binary, readable, writable }, [readable, writable]);
  const reader = new MediaStreamTrackProcessor({ track: out, maxBufferSize: 16 }).readable.getReader();
  window.frames = 0;
  (async () => {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      window.frames += value.numberOfFrames;
      value.close();
    }
  })();
  const graphs = (window.graphs = []);
  for (const latencyHint of ['interactive', 0.02, 0.032]) {
    const ctx = new AudioContext({ sampleRate: 48000, latencyHint });
    const src = ctx.createMediaStreamSource(stream);
    const dest = ctx.createMediaStreamDestination();
    src.connect(ctx.createGain()).connect(dest);
    graphs.push({ src, dest, ctx });
    await ctx.resume();
  }
  return {
    baseLatency: graphs.map((g) => g.ctx.baseLatency),
    rate: mic.getSettings().sampleRate,
    channels: mic.getSettings().channelCount,
  };
}
async function checkLevels() {
  const binary = await (await fetch('/rnnoise.wasm')).arrayBuffer();
  const worker = new Worker('/worker.js', { type: 'module' });
  const input = new TransformStream(),
    output = new TransformStream();
  const src = input.writable.getWriter(),
    dest = output.readable.getReader();
  const { readable } = input,
    { writable } = output;
  const prefs = {
    noiseSuppression: false,
    noiseEngine: 'off',
    autoSensitivity: false,
    sensitivityDb: -40,
    inputVolume: 200,
  };
  worker.postMessage({ prefs, binary, readable, writable }, [readable, writable]);
  const last = [];
  for (let n = 0; n < 24; n++) {
    const data = new Float32Array(480).fill(n === 1 ? 0.2 : n === 2 ? 0.9 : 0.005);
    const frame = new AudioData({
      format: 'f32-planar',
      numberOfChannels: 1,
      numberOfFrames: 480,
      sampleRate: 48000,
      timestamp: n * 10000,
      data,
    });
    await src.write(frame);
    const { value } = await dest.read();
    value.copyTo(data, { planeIndex: 0 });
    if (value.timestamp !== n * 10000) throw Error('timestamp changed');
    last.push(data[479]);
    value.close();
    frame.close();
  }
  worker.terminate();
  return last;
}
function read() {
  return [
    performance.now() / 1000,
    ...window.graphs.map((g) => g.ctx.currentTime),
    window.frames / 48000,
    window.produced / 100,
  ];
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app
  .whenReady()
  .then(async () => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const w = new BrowserWindow({
      show: false,
      skipTaskbar: true,
      width: 160,
      height: 100,
      webPreferences: { backgroundThrottling: false },
    });
    await w.loadURL('http://127.0.0.1:' + server.address().port);
    const run = (fn) => w.webContents.executeJavaScript('(' + fn.toString() + ')()');
    const levels = await run(checkLevels);
    assert.equal(levels[0], 0);
    assert(Math.abs(levels[1] - 0.4) < 0.001);
    assert(levels[2] > 0.85 && levels[2] <= 1);
    assert(levels[5] > 0);
    assert.equal(levels.at(-1), 0);
    console.log('PASS: timestamps, gate, hold, gain and soft peak limiting');
    console.log(await run(init));
    await wait(4000);
    for (const mode of ['hidden', 'minimized', 'busy']) {
      if (mode === 'minimized') w.minimize();
      if (mode === 'busy')
        await run(() => {
          setInterval(() => {
            const end = performance.now() + 48;
            while (performance.now() < end) {}
          }, 75);
        });
      const a = await run(read);
      await wait(5500);
      const b = await run(read);
      console.log({
        mode,
        minimized: w.isMinimized(),
        visible: w.isVisible(),
        ratios: b.slice(1).map((v, i) => ((v - a[i + 1]) / (b[0] - a[0])).toFixed(3)),
      });
      assert.equal(await run(() => window.failures), 0);
      assert((b.at(-1) - a.at(-1)) / (b[0] - a[0]) > 0.93, 'worker clock running slow');
    }
    app.exit(0);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
setTimeout(() => app.exit(2), 40000);
