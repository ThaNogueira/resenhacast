// Run with desktop/node_modules/.bin/electron. No real microphone, speaker or screen capture.
const { app, BrowserWindow, MessageChannelMain, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const sources = process.env.RC_TEST_ASAR
  ? path.join(process.env.RC_TEST_ASAR, 'src')
  : path.resolve(__dirname, '../desktop/src');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'rc-pcm-')));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const nativeWindow = process.argv.includes('--window-video');
const legacy = process.argv.includes('--legacy');
const server = http.createServer((req, res) => {
  if (req.url === '/audio.js') {
    res.setHeader('Content-Type', 'text/javascript');
    res.end(fs.readFileSync(path.resolve(__dirname, '../client/public/pcm-capture-worklet.js')));
  } else res.end('<!doctype html><title>Local audio test</title>');
});
setTimeout(() => app.exit(2), 25000);

async function measure() {
  const ctx = new AudioContext({ sampleRate: 48000 });
  await ctx.audioWorklet.addModule('/audio.js');
  const node = new AudioWorkletNode(ctx, 'rc-pcm-capture', {
    numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
  });
  // Count missing frames inside Web Audio, independently of the blocked UI.
  const script = new Blob([`
    class Meter extends AudioWorkletProcessor {
      process(inputs) {
        for (const sample of inputs[0][0] || []) {
          if (sample > 0.05) this.on = true;
          if (this.on) {
            this.n = (this.n || 0) + 1;
            if (!sample) this.missing = (this.missing || 0) + 1;
            if (this.n === 96000) this.port.postMessage(this.missing || 0);
          }
        }
        return true;
      }
    }
    registerProcessor('meter', Meter);
  `], { type: 'text/javascript' });
  await ctx.audioWorklet.addModule(URL.createObjectURL(script));
  const meter = new AudioWorkletNode(ctx, 'meter');
  node.connect(meter).connect(ctx.destination);
  const result = new Promise(resolve => { meter.port.onmessage = e => resolve(e.data); });
  window.addEventListener('message', event => {
    if (event.source === window && event.origin === location.origin && event.data === 'resenhacast:pcm-port') {
      node.port.postMessage({port:event.ports[0]}, event.ports);
    }
  });
  window.resenhaDesktop.loopback.onData(chunk => node.port.postMessage(chunk));
  await ctx.resume();
  window.ready = true;
  setTimeout(() => {
    const until = performance.now() + 350;
    while (performance.now() < until) { /* simulate a stalled renderer */ }
  }, 750);
  return result;
}

app.whenReady().then(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const win = new BrowserWindow({ show:false, webPreferences: {
    preload: path.join(sources, 'preload.js'), sandbox:false, backgroundThrottling:false,
  }});
  const wc = win.webContents;
  await win.loadURL('http://127.0.0.1:' + server.address().port);
  const pid = wc.getOSProcessId();
  const before = [os.getPriority(), os.getPriority(pid)];
  const executable = process.env.RC_TEST_ASAR
    ? path.join(path.dirname(process.env.RC_TEST_ASAR), 'resenha-game-load.exe')
    : path.join(sources, 'resenha-game-load.exe');
  const monitor = require(path.join(sources, 'game-load'))(executable, (cpu,gpu) => {
    wc.send('desktop:game-load', cpu, gpu);
  });
  const stopped = new Promise(resolve => ipcMain.on('desktop:monitor-game', (_event, active) => {
    if (active) monitor.start();
    else { monitor.stop(); resolve(); }
  }));
  await wc.executeJavaScript('window.stopLoad = window.resenhaDesktop.monitorGame((cpu, gpu) => { window.load = [cpu, gpu]; }); true');
  const load = wc.executeJavaScript('new Promise(r => { const timer = setInterval(() => { if(window.load){ clearInterval(timer); r(window.load); } }, 100); })');
  const missing = wc.executeJavaScript('(' + measure.toString() + ')()');
  while (!(await wc.executeJavaScript('!!window.ready'))) await new Promise(r => setTimeout(r, 30));
  let port1;
  if (nativeWindow) {
    // Simulate a live shared-texture session without opening any real source.
    ipcMain.handle('desktop:video-start', () => new Promise(() => {}));
    ipcMain.handle('desktop:start-loopback', () => ({ ok: true }));
    const incoming = new Promise(resolve => ipcMain.once('desktop:pcm-connect', e => resolve(e.ports[0])));
    await wc.executeJavaScript(`(async () => {
      await window.resenhaDesktop.windowVideo.start('window:1:0', 'test');
      await window.resenhaDesktop.loopback.start('window:1:0', { directPCM: true });
    })()`);
    port1 = await incoming;
    const ready = new Promise(resolve => port1.once('message', resolve));
    port1.start();
    assert.equal((await ready).data, 'ready');
  } else if (!legacy) {
    const channel = new MessageChannelMain();
    port1 = channel.port1;
    const port2 = channel.port2;
    const ready = new Promise(r => port1.once('message', r));
    port1.start();
    wc.postMessage('desktop:pcm-port', null, [port2]);
    assert.equal((await ready).data, 'ready');
  }
  const bytes = Buffer.from(new Float32Array(960).fill(0.25).buffer);
  const start = performance.now();
  let blocks = 0;
  const tick = setInterval(() => {
    while (blocks * 10 <= performance.now() - start) {
      blocks++;
      if (legacy) wc.send('desktop:loopback-pcm', bytes);
      else port1.postMessage(bytes);
    }
  }, 5);
  const gaps = await missing;
  clearInterval(tick);
  const during = [os.getPriority(), os.getPriority(pid)];
  assert.deepEqual(during, before);
  const sample = await load;
  assert(sample.every(n => Number.isInteger(n) && n >= -1 && n <= 100));
  await wc.executeJavaScript('window.stopLoad()');
  await stopped;
  assert.deepEqual([os.getPriority(), os.getPriority(pid)], before);
  console.log({ sample, legacy, gaps, total:96000, before, during, unchanged:true });
  if (!legacy) assert(gaps < 4800, 'excessive audio starvation');
  app.exit(0);
}).catch(err => { console.error(err); app.exit(1); });
