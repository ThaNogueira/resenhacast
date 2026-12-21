// Optional UI smoke test. Supply PLAYWRIGHT_MODULE if it is not installed globally.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PREVIEW_URL || 'http://localhost:3100';
assert.equal(new URL(base).hostname, 'localhost', 'Only run against a dedicated localhost database');
assert.equal(process.env.TEST_RTC, '1', 'Requires synthetic devices');
const suffix = Date.now().toString(36);
(async () => {
  const browser = await chromium.launch({
    headless: true,
    channel: 'msedge',
    args: [
      '--allow-loopback-in-peer-connection',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  const owner = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const friend = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await owner.newPage(),
    second = await friend.newPage();
  page.setDefaultTimeout(10000);
  second.setDefaultTimeout(10000);
  for (const context of [owner, friend])
    await context.addInitScript(() => {
      localStorage.setItem('resenhacast:quality', '1080-60');
      window.voiceWorkers = [];
      window.screenSamples = [];
      window.voiceEvents = [];
      window.transportEvents = [];
      window.resenhaDesktop = {
        isDesktop: false,
        setDiscordCall: call => { window.discordCall = call; },
        reportScreenStats: (...args) => window.screenSamples.push(args),
        reportVoiceClock: (...args) => window.voiceEvents.push(args),
        reportVoiceTransport: (...args) => window.transportEvents.push(args),
      };
      const WorkerBase = window.Worker;
      window.Worker = class extends WorkerBase {
        constructor(url, options) {
          super(url, options);
          if (String(url).includes('voiceFrames.worker')) {
            window.voiceWorkers.push(this);
            this.addEventListener('message', (e) => {
              if (e.data?.type === 'progress') this.frames = e.data.count;
            });
          }
        }
      };
      const PC = window.RTCPeerConnection;
      const AW = window.AudioWorkletNode;
      window.worklets = [];
      window.slowVoiceClock = () => {
        const ctx = window.worklets.at(-1).context;
        const get = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'currentTime').get;
        const start = get.call(ctx);
        Object.defineProperty(ctx, 'currentTime', {
          get() {
            return start + (get.call(ctx) - start) * 0.646;
          },
        });
      };
      window.AudioWorkletNode = class extends AW {
        constructor(...args) {
          super(...args);
          window.worklets.push(this);
        }
      };
      const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      window.mics = [];
      navigator.mediaDevices.getUserMedia = async (opts) => {
        const stream = await gum(opts);
        if (opts.audio) window.mics.push(...stream.getAudioTracks());
        return stream;
      };
      window.pcs = [];
      window.RTCPeerConnection = class extends PC {
        constructor(...args) {
          super(...args);
          window.pcs.push(this);
        }
      };
      window.metrics = async () => {
        const rows = [];
        for (const pc of window.pcs)
          if (pc.connectionState === 'connected') {
            for (const report of (await pc.getStats()).values()) {
              if (report.type === 'outbound-rtp' && report.kind === 'video' && report.framesEncoded != null)
                rows.push({
                  id: report.ssrc,
                  w: report.frameWidth,
                  h: report.frameHeight,
                  frames: report.framesEncoded,
                  sec: report.totalEncodeTime,
                  reason: report.qualityLimitationReason,
                });
              if (report.type === 'inbound-rtp' && report.kind === 'audio')
                rows.push({
                  id: report.ssrc,
                  energy: report.totalAudioEnergy,
                  received: report.packetsReceived,
                  lost: report.packetsLost,
                  concealed: report.concealedSamples,
                  total: report.totalSamplesReceived,
                });
            }
          }
        return rows;
      };
      // Synthetic test pattern only; does not capture the user's desktop or microphone.
      navigator.mediaDevices.getDisplayMedia = async (options) => {
        window.__resenhaDisplayOptions = options;
        const canvas = document.createElement('canvas');
        canvas.width = 1920;
        canvas.height = 1080;
        const paint = () => {
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#252038';
          ctx.fillRect(0, 0, 1280, 720);
          ctx.fillStyle = '#a694ff';
          ctx.font = '48px sans-serif';
          ctx.fillText('ResenhaCast · transmissão de teste', 80, 220);
          ctx.font = '30px monospace';
          ctx.fillText(String(Date.now()), 80, 320);
          ctx.fillStyle = '#83BD22';
          ctx.fillRect((Date.now() / 3) % 1700, 350, 170, 600);
        };
        paint();
        const timer = setInterval(paint, 17);
        const stream = canvas.captureStream(60);
        window.fakeDisplay = stream;
        const video = stream.getVideoTracks()[0],
          videoSettings = video.getSettings.bind(video);
        video.getSettings = () => ({
          ...videoSettings(),
          displaySurface: window.__resenhaDisplaySurface || 'browser',
        });
        if (!options.audio) return stream;
        const audio = new AudioContext();
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        gain.gain.value = 0.03;
        const output = audio.createMediaStreamDestination();
        oscillator.connect(gain).connect(output);
        oscillator.start();
        stream.addTrack(output.stream.getAudioTracks()[0]);
        stream.getVideoTracks()[0].addEventListener('ended', () => {
          clearInterval(timer);
          oscillator.stop();
          audio.close();
        });
        return stream;
      };
    });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  second.on('pageerror', (e) => errors.push(e.message));
  async function register(p, name) {
    await p.goto(base);
    await p.getByRole('button', { name: 'Criar conta', exact: true }).click();
    await p.getByLabel('Nome de usuário').fill(name);
    await p.getByLabel('Email', { exact: true }).fill(`${name}@example.test`);
    await p.getByLabel('Senha', { exact: true }).fill(require('node:crypto').randomUUID());
    await p.getByRole('button', { name: 'Criar minha conta' }).click();
    await p.getByRole('heading', { name: 'Junta a galera.' }).waitFor({ state: 'visible' });
  }
  try {
    const session = await owner.newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditionsByRule', {
      offline: false,
      matchedNetworkConditions: [
        { urlPattern: '', latency: 1, downloadThroughput: -1, uploadThroughput: -1, packetLoss: 0.01 },
      ],
    });
    await register(page, `owner_${suffix}`);
    await page.getByRole('button', { name: 'Criar servidor', exact: true }).click();
    await page.getByRole('dialog').getByLabel('Nome', { exact: true }).fill('Teste de mídia local');
    await page.getByRole('dialog').getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('heading', { name: 'Bem-vindo a #geral' }).waitFor();
    await page.getByRole('button', { name: 'Convidar', exact: true }).click();
    const invite = await page.getByLabel('Link de convite').inputValue();
    await page.getByRole('button', { name: 'Fechar', exact: true }).click();
    await register(second, `friend_${suffix}`);
    assert.equal(new URL(invite).origin, new URL(base).origin);
    await second.goto(invite);
    await second.getByRole('button', { name: 'Entrar no servidor', exact: true }).click();
    await second.getByRole('heading', { name: 'Bem-vindo a #geral' }).waitFor();
    console.log('PASS: chat with two test users');
    {
      await page.getByRole('button', { name: /^Geral(?:\s*\d+)?$/ }).click();
      await page.getByRole('button', { name: '● Voz conectada', exact: true }).waitFor({ timeout: 20000 });
      await page.getByRole('button', { name: 'Mutar microfone', exact: true }).first().waitFor({ timeout: 18000 });
      await second.getByRole('button', { name: /^Geral(?:\s*\d+)?$/ }).click();
      await second.getByRole('button', { name: '● Voz conectada', exact: true }).waitFor({ timeout: 20000 });
      // Drive the Windows picker with a synthetic window and the normal browser media stack.
      const desktop = process.env.TEST_DESKTOP === '1';
      if (desktop) await page.evaluate(() => Object.assign(window.resenhaDesktop, {
        monitorGame(cb) {
          cb(30, 50);
          const id = setInterval(() => cb(30, 50), 2000);
          return () => { clearInterval(id); window.gameStopped = true; };
        },
        loopback: {
          onData: () => () => {},
          async start() {
            const { port1, port2 } = new MessageChannel();
            window.postMessage('resenhacast:pcm-port', location.origin, [port2]);
            port1.onmessage = ({ data }) => {
              if (data !== 'ready') return;
              const pcm = Float32Array.from({ length: 960 }, (_, i) => 0.03 * Math.sin(Math.floor(i / 2) * Math.PI / 60));
              this.timer = setInterval(() => port1.postMessage(pcm), 10);
            };
            this.port = port1;
            return { ok: true };
          },
          async stop() { clearInterval(this.timer); this.port.close(); },
        },
        isDesktop: true,
        getScreenSources: async () => [{ kind: 'window', id: 'window:1:0', name: 'Teste de mídia', thumbnail: '', appIcon: '' }],
        selectScreenSource: async (id) => { window.picked = id; },
      }));
      await page.getByRole('button', { name: 'Transmitir tela', exact: true }).first().click();
      if (desktop) {
        await page.getByRole('button', { name: 'Transmitir agora', exact: true }).click();
        await page.waitForFunction(() => window.picked === 'window:1:0' && !!window.__resenhaDisplayOptions);
        assert.equal(await page.evaluate(() => window.__resenhaDisplayOptions.audio), false);
      } else {
        await page.getByRole('button', { name: 'Começar a transmitir', exact: true }).click();
        assert.deepEqual(await page.evaluate(() => window.__resenhaDisplayOptions.audio), {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        });
        assert.equal(await page.evaluate(() => window.__resenhaDisplayOptions.suppressLocalAudioPlayback), false);
        assert.equal(await page.evaluate(() => window.__resenhaDisplayOptions.systemAudio), 'exclude');
        assert.equal(await page.evaluate(() => window.__resenhaDisplayOptions.windowAudio), 'window');
      }
      assert.equal(await page.evaluate(() => window.__resenhaDisplayOptions.video.width.ideal), 1920);
      assert.equal(await page.evaluate(() => window.__resenhaDisplayOptions.video.frameRate.ideal), desktop ? 68 : 60);
      await second.locator('.rc-voice-person button.rc-live').click();
      await second.waitForFunction(
        () => {
          const video = document.querySelector('.rc-stream-stage video');
          return video?.videoWidth >= 640 && video.currentTime > 1;
        },
        null,
        { timeout: 15000 },
      );

      await page.waitForFunction(() => window.discordCall?.people === 2 && window.discordCall.streaming);
      assert.equal(await page.evaluate(() => window.fakeDisplay.getVideoTracks()[0].contentHint), 'motion');
      const presented = () => second.evaluate(() => {
        const q = document.querySelector('.rc-stream-stage video').getVideoPlaybackQuality();
        return q.totalVideoFrames - q.droppedVideoFrames;
      });
      const stats = async () => Promise.all([page, second].map((p) => p.evaluate(() => window.metrics())));
      await page.waitForFunction(() => window.voiceWorkers.at(-1)?.frames > 25);
      console.log('PASS: capture-driven processor running');
      for (const run of ['clean', 'cpu', 'loss']) {
        if (run === 'cpu') {
          await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
          await page.evaluate(() => {
            window.loadTimer = setInterval(() => {
              const end = performance.now() + 32;
              while (performance.now() < end) {}
            }, 60);
          });
        }
        if (run === 'loss') {
          await page.evaluate(() => clearInterval(window.loadTimer));
          await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
          await session.send('Network.emulateNetworkConditionsByRule', {
            offline: false,
            matchedNetworkConditions: [
              {
                urlPattern: '',
                latency: 60,
                downloadThroughput: 3000000,
                uploadThroughput: 400000,
                packetLoss: 7,
                packetQueueLength: 20,
              },
            ],
          });
        }
        const rendered = await presented();
        const [before, oldRx] = await stats();
        const produced = await page.evaluate(() => [performance.now(), window.voiceWorkers.at(-1).frames]);
        await page.waitForTimeout(6000);
        const [after, rx] = await stats();
        const enc = after
          .filter((r) => r.frames && r.w)
          .map((r) => {
            const prev = before.find((b) => b.id === r.id);
            return [
              r.w,
              r.h,
              r.frames - (prev?.frames || 0),
              Math.round(1000 * (r.sec - (prev?.sec || 0))),
              r.reason,
            ];
          });
        const audio = rx
          .filter((r) => r.total)
          .map((r) => {
            const prev = oldRx.find((b) => b.id === r.id) || {};
            return [
              r.received - (prev.received || 0),
              r.lost - (prev.lost || 0),
              r.concealed - (prev.concealed || 0),
              r.total - (prev.total || 0),
            ];
          });
        const ratio = await page.evaluate(
          ([start, frames]) => ((window.voiceWorkers.at(-1).frames - frames) * 10) / (performance.now() - start),
          produced,
        );
        const displayed = await presented() - rendered;
        const samples = await page.evaluate(() => window.screenSamples.splice(0));
        console.log(JSON.stringify({ run, enc, audio, ratio, displayed, samples }));
        assert(displayed > 0, 'screen must advance on the receiving browser');
        assert(ratio > 0.9, 'slow microphone frame production');
        if (run !== 'loss')
          assert(
            audio.every(([rx]) => rx > 255),
            'audio packet cadence degraded',
          );
        assert(enc.some((r) => r[2] > 0));
        assert.equal(enc.filter((r) => r[2] > 0).length, 1, 'only one active screen encoder');
        assert.equal(audio.filter((r) => r[0] > 0).length, 2, 'microphone and shared audio');
        if (run === 'loss')
          assert(
            audio.some((r) => r[1] > 0),
            'loss injection not active',
          );
      }
      await session.send('Network.emulateNetworkConditionsByRule', {
        offline: false,
        matchedNetworkConditions: [],
      });
      await second.waitForFunction(() => window.transportEvents.length > 0, null, { timeout: 6000 });
      console.log('PASS: remote voice loss reported', await second.evaluate(() => window.transportEvents));
      await page.getByRole('button', { name: 'Parar compartilhamento', exact: true }).first().click();
      await page.getByRole('button', { name: 'Parar transmissão', exact: true }).first().click();
      await second.locator('.rc-voice-person button.rc-live').waitFor({ state: 'hidden' });
      assert(
        await page.evaluate(() => window.fakeDisplay.getTracks().every((t) => t.readyState === 'ended')),
        'all screen sources released',
      );
      if (desktop) assert(await page.evaluate(() => window.gameStopped), 'game monitor stopped');
      const mute = page.getByRole('button', { name: 'Mutar microfone', exact: true }).first();
      await mute.click();
      const number = await page.evaluate(() => window.mics.length);
      await page.waitForTimeout(5100);
      assert.equal(await page.evaluate(() => window.mics.length), number, 'muted microphone must not restart');
      await page.getByRole('button', { name: 'Ativar microfone', exact: true }).first().click();
      await mute.waitFor();
      await page.evaluate(() => window.mics.at(-1).stop());
      await page.waitForFunction(
        (n) => window.mics.length > n && window.mics.at(-1).readyState === 'live',
        number,
        { timeout: 11000 },
      );
      console.log('PASS: intentional mute respected and stopped capture recovered');
      await page.waitForTimeout(1200);
      const worker = await page.evaluate(() => window.voiceWorkers.at(-1)?.frames);
      assert(worker > 0, 'worker restarted after device recovery');
      if (worker) {
        const original = await page.evaluate(() => window.mics.length);
        await page.evaluate(() => window.voiceWorkers.at(-1).terminate());
        await page.waitForFunction(() => window.worklets.some((w) => w.context.state === 'running'), null, {
          timeout: 10000,
        });
        assert.equal(
          await page.evaluate(() => window.mics.length),
          original,
          'no new capture permission on clock recovery',
        );
        console.log('PASS: stalled worker recovered on the existing input');
      }
      const filters = await page.evaluate(() => window.worklets.length);
      assert(filters > 0, 'microphone processor loaded');
      {
        await page.evaluate(() => window.worklets.at(-1).dispatchEvent(new Event('processorerror')));
        await page
          .getByText(/O filtro de voz falhou/)
          .first()
          .waitFor({ state: 'attached' });
        console.log('PASS: worklet fallback');
      }
      const before = await second.evaluate(() => window.metrics());
      await second.waitForFunction(
        async (prev) =>
          (await window.metrics()).some(
            (row) =>
              row.received > (prev.find((b) => b.id === row.id)?.received ?? 0) + 25 &&
              row.energy > (prev.find((b) => b.id === row.id)?.energy ?? 0),
          ),
        before,
        { timeout: 5000 },
      );
      console.log('PASS: peer received non-silent microphone audio after recovery with sharing stopped');
      const deviceCount = await page.evaluate(() => window.mics.length);
      await page.evaluate(() => window.slowVoiceClock());
      await page
        .getByText(/Áudio lento.*navegador/)
        .first()
        .waitFor({ state: 'attached', timeout: 10500 });
      await page.waitForFunction(() =>
        window.pcs.some((pc) => pc.getSenders().some((s) => s.track === window.mics.at(-1))),
      );
      assert.equal(await page.evaluate(() => window.mics.length), deviceCount);
      const previous = await second.evaluate(() => window.metrics());
      await second.waitForFunction(
        async (prev) =>
          (await window.metrics()).some((row) => {
            const last = prev.find((b) => b.id === row.id);
            return last && row.received > last.received + 60 && row.energy > last.energy;
          }),
        previous,
        { timeout: 5000 },
      );
      await mute.click();
      await page.waitForFunction(() => !window.mics.at(-1).enabled);
      console.log('PASS: 64.6% clock switched to native, non-silent peer audio, mute restored');
      const voiceEvents = await page.evaluate(() => window.voiceEvents);
      console.log(voiceEvents);
      assert(voiceEvents.some(([path, rate, reason]) => path === 'context' && rate < 84 && reason === 'slow'));
      assert.deepEqual(errors, []);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
