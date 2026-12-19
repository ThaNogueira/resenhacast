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

      const dir = process.env.CINEMA_SCREEN_DIR;
      async function shot(p, name) {
        if (dir) await p.screenshot({ path: require('node:path').join(dir, name + '.png') });
      }
      const videoPath = require('node:path').join(require('node:os').tmpdir(), 'Cinema.S01E02.' + suffix + '.mp4');
      try {
        require('node:child_process').execFileSync(
          process.env.FFMPEG_PATH || 'ffmpeg',
          [
            '-v',
            'error',
            '-f',
            'lavfi',
            '-i',
            'testsrc2=size=854x480:rate=24',
            '-f',
            'lavfi',
            '-i',
            'sine=frequency=440',
            '-t',
            '40',
            '-c:v',
            'libx264',
            '-threads',
            '2',
            '-pix_fmt',
            'yuv420p',
            '-b:v',
            '1800k',
            '-c:a',
            'aac',
            '-movflags',
            '+faststart',
            videoPath,
          ],
          { windowsHide: true },
        );
        const libraryResponse = page.waitForResponse((r) => /\/api\/cinema\/[^/]+$/.test(r.url()));
        await page.getByRole('button', { name: 'Abrir Cineminha' }).first().click();
        const root = (await libraryResponse).url();
        assert.equal((await second.request.get(root)).status(), 403);
        await page.getByRole('button', { name: 'Nova pasta' }).click();
        await page.getByLabel('Nome da pasta').fill('Sessão de sábado');
        await page.locator('.rc-cinema form button').click();
        await page.locator('.cin-tools [aria-pressed=true]', { hasText: 'Sessão de sábado' }).waitFor();
        const input = page.locator('.rc-cinema input[type=file]');
        const pattern = '**/uploads/*/4194304';
        await page.route(pattern, (route) => route.abort(), { times: 1 });
        await input.setInputFiles(videoPath);
        await page.locator('.cin-alert').waitFor();
        const uploaded = async () => (await (await page.request.get(root)).json()).videos[0];
        const partial = await uploaded();
        assert.equal(partial.received, 4194304);
        assert.ok(partial.folder);
        await input.setInputFiles(videoPath);
        await page.locator('.cin-tile', { hasText: /00:4/ }).first().waitFor({ timeout: 25000 });
        const film = await uploaded();
        assert.equal(film.received, film.size);
        assert.equal(film.height, 480);
        assert.equal(film.thumb, 1);
        const url = root + '/videos/' + film.id;
        assert.equal(
          (await second.request.get(url + '/original', { headers: { Range: 'bytes=0-31' } })).status(),
          403,
        );
        const range = await page.request.get(url + '/original', { headers: { Range: 'bytes=1024-1055' } });
        assert.equal(range.status(), 206);
        assert.equal((await range.body()).length, 32);
        assert.equal(
          (await page.request.get(url + '/original', { headers: { Range: 'bytes=9999999999-' } })).status(),
          416,
        );
        console.log('PASS: voice membership, folder, interrupted upload, resume, poster, HTTP ranges');
        await page.locator('.cin-tile').first().click();
        await shot(page, 'cinema-library');
        await page.locator('.cin-detail').getByRole('button', { name: 'Assistir juntos' }).click();
        const ready = (p) =>
          p.waitForFunction(() => {
            const v = document.querySelector('.cin-screen video');
            return v && !v.paused && v.currentTime > 0.1;
          });
        await ready(page);
        await second.getByRole('button', { name: /^Geral(?:\s*\d+)?$/ }).click();
        await second.getByRole('button', { name: '● Voz conectada', exact: true }).waitFor({ timeout: 20000 });

        await ready(second);
        const requestHeaders = { 'X-ResenhaCast': '1', Origin: base };
        const forbidden = await second.request.delete(url, { headers: requestHeaders });
        assert.equal(forbidden.status(), 403);
        assert.equal(
          (
            await page.request.post(url + '/quality', { headers: requestHeaders, data: { height: 1080 } })
          ).status(),
          400,
        );
        const oldSession = (await (await page.request.get(root + '/state')).json()).session;
        const position = (p) => p.locator('.cin-screen video').evaluate((v) => v.currentTime);
        const compare = async () => {
          const [a, b] = await Promise.all([position(page), position(second)]);
          console.log('Peer drift (s)', Math.abs(a - b).toFixed(3));
          assert.ok(Math.abs(a - b) < 1);
        };
        await compare();
        await second.getByRole('button', { name: 'Pausar', exact: true }).click();
        await page.getByRole('button', { name: 'Reproduzir', exact: true }).waitFor();
        const stale = await page.request.post(root + '/control', {
          headers: requestHeaders,
          data: { command: 'play', id: film.id, version: oldSession.version },
        });
        assert.equal(stale.status(), 409);
        await page.getByLabel('Posição da sala').press('Home');
        await page.waitForTimeout(350);
        await page.getByLabel('Posição da sala').press('End');
        await second.waitForFunction(() => document.querySelector('.cin-screen video').currentTime > 39);
        await compare();
        await page.getByRole('button', { name: 'Reproduzir', exact: true }).click();
        await ready(second);
        await second.getByLabel('Minha qualidade').selectOption('360');
        await second.waitForFunction(() => document.querySelector('.cin-screen video').videoHeight === 360, null, {
          timeout: 40000,
        });
        await ready(second);
        assert.equal(await page.getByLabel('Minha qualidade').inputValue(), 'original');
        await compare();
        await shot(page, 'cinema-desktop');
        await second.setViewportSize({ width: 390, height: 844 });
        await second.waitForTimeout(400);
        await shot(second, 'cinema-mobile');
        assert.ok(await second.locator('.rc-cinema').evaluate((el) => el.scrollWidth <= el.clientWidth));
        await second.getByLabel('Fechar Cineminha').click();
        await ready(page);
        page.once('dialog', (d) => d.accept());
        await page.getByRole('button', { name: 'Encerrar sessão' }).click();
        await page.locator('.cin-screen').waitFor({ state: 'detached' });
        assert.ok((await uploaded()).resume > 0);
        await page.getByRole('button', { name: 'Últimos assistidos' }).click();
        await page.locator('.cin-tile').click();
        await page.getByRole('button', { name: /Continuar em/ }).waitFor();
        await page.locator('.cin-detail summary').click();
        page.once('dialog', (d) => d.accept());
        await page.locator('.cin-detail').getByRole('button', { name: 'Excluir' }).click();
        await page.locator('.cin-tile').waitFor({ state: 'detached' });
        assert.equal((await page.request.get(url + '/original')).status(), 404);
        if (process.env.TEST_CINEMA_LARGE === '1') {
          const headers = { 'X-ResenhaCast': '1', Origin: base };
          const size = 10 * 1024 ** 3;
          const start = await page.request.post(root + '/uploads', {
            headers,
            data: { title: 'Cineminha 4K', fingerprint: suffix, size },
          });
          assert.equal(start.status(), 200);
          const { id, block } = await start.json();
          const movie = root + '/videos/' + id;
          try {
            // A short, real 4K clip followed by MP4 free-space boxes. Don't allocate 10 GiB in RAM.
            require('node:child_process').execFileSync(
              process.env.FFMPEG_PATH || 'ffmpeg',
              [
                '-v',
                'error',
                '-y',
                '-f',
                'lavfi',
                '-i',
                'testsrc2=size=3840x2160:rate=12',
                '-t',
                '3',
                '-c:v',
                'libx264',
                '-threads',
                '2',
                '-pix_fmt',
                'yuv420p',
                '-b:v',
                '3500k',
                '-movflags',
                '+faststart',
                videoPath,
              ],
              { windowsHide: true },
            );
            const clip = require('node:fs').readFileSync(videoPath);
            assert.ok(clip.length + 8 < block);
            const data = Buffer.alloc(block);
            clip.copy(data);
            const cookies = (await owner.cookies(base)).map((c) => c.name + '=' + c.value).join('; ');
            const started = Date.now();
            for (let offset = 0; offset < size; offset += block) {
              const prefix = offset ? 0 : clip.length;
              data.writeUInt32BE(block - prefix, prefix);
              data.write('free', prefix + 4);
              const r = await fetch(root + '/uploads/' + id + '/' + offset, {
                method: 'POST',
                headers: { ...headers, Cookie: cookies, 'Content-Type': 'application/octet-stream' },
                body: data,
                redirect: 'error',
              });
              assert.equal(r.status, 200);
              assert.equal((await r.json()).offset, offset + block);
              if ((offset + block) % 1024 ** 3 === 0)
                console.log(
                  (offset + block) / 1024 ** 3,
                  'GiB saved',
                  Math.floor((Date.now() - started) / 1000),
                  's',
                );
            }
            for (let n = 0; n < 90; n++) {
              if ((await uploaded()).qualities.some((q) => q.height === 720 && q.status === 'ready')) break;
              await page.waitForTimeout(500);
            }
            const large = await uploaded();
            assert.equal(large.received, size);
            assert.equal(large.height, 2160);
            assert.equal(large.original, 'video/mp4');
            assert.ok(large.qualities.some((q) => q.height === 720 && q.status === 'ready'));
            const tail = await page.request.get(movie + '/original', { headers: { Range: 'bytes=-16' } });
            assert.equal(tail.status(), 206);
            assert.equal(tail.headers()['content-range'], 'bytes ' + (size - 16) + '-' + (size - 1) + '/' + size);
            console.log('PASS: 10 GiB padded MP4, 4K original, 720p conversion and range beyond 4 GiB');
          } finally {
            await page.request.delete(movie, { headers });
          }
        }
        assert.deepEqual(errors, []);
        console.log(
          'PASS: late join, playback, pause, seek, independent 360p, mobile, local close, history, deletion',
        );
      } catch (err) {
        await shot(page, 'cinema-fail');
        await shot(second, 'cinema-peer-fail');
        console.log('UI error', await page.locator('.cin-alert').allTextContents(), errors);
        throw err;
      } finally {
        require('node:fs').rmSync(videoPath, { force: true });
      }
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(String(e.stack || e).replace(/cookie:.*$/gim, '[redacted]'));
  process.exitCode = 1;
});
