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
  await second.addInitScript(() => {
    const create = AudioContext.prototype.createWaveShaper;
    AudioContext.prototype.createWaveShaper = function () {
      const node = create.call(this);
      window.filmMeter = this.createAnalyser();
      node.connect(window.filmMeter);
      return node;
    };
    window.filmPeak = () => {
      if (!window.filmMeter) return 0;
      const samples = new Float32Array(window.filmMeter.fftSize);
      window.filmMeter.getFloatTimeDomainData(samples);
      return Math.max(...samples);
    };
  });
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
      await page
        .getByRole('button', { name: 'Mutar microfone', exact: true })
        .first()
        .waitFor({ timeout: 18000 });

      const dir = process.env.CINEMA_SCREEN_DIR;
      async function shot(p, name) {
        if (dir) await p.screenshot({ path: require('node:path').join(dir, name + '.png') });
      }
      const videoPath = require('node:path').join(
        require('node:os').tmpdir(),
        'Cinema.S01E02.' + suffix + '.mp4',
      );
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
        const grip = page.locator('.rc-call-grip');
        await grip.click();
        await page.locator('.rc-floating-call.is-hidden').waitFor();
        await page.waitForTimeout(350);
        await grip.click();
        await page.waitForTimeout(350);
        await page.getByLabel('Mais opções da chamada').click();
        assert.equal(await page.locator('.rc-layout-picker svg').count(), 6);
        assert.equal(await page.locator('.rc-call-menu select').count(), 0);
        await page.waitForTimeout(250);
        await shot(page, 'call-layouts');
        await page.locator('.rc-layout-picker').getByText('Participantes').click();
        await page.locator('.rc-layout-participants').waitFor();
        const libraryResponse = page.waitForResponse((r) => /\/api\/cinema\/[^/]+$/.test(r.url()));
        await page.getByRole('button', { name: 'Abrir Cineminha' }).first().click();
        const root = (await libraryResponse).url();
        await page.locator('.cin-welcome').waitFor();
        await page.waitForTimeout(350);
        await shot(page, 'cinema-welcome');
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(300);
        await shot(page, 'cinema-welcome-mobile');
        assert.ok(await page.locator('.rc-cinema').evaluate((el) => el.scrollWidth <= el.clientWidth));
        await page.setViewportSize({ width: 1366, height: 768 });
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
        await second.getByLabel('Perfil do Cinex').click();
        await second.getByRole('dialog', { name: 'Cinex' }).waitFor();
        await second.waitForTimeout(250);
        await shot(second, 'cinex-profile');
        assert.equal((await second.request.get(root)).status(), 403);
        await second.getByRole('button', { name: /Assistir em Geral/ }).click();
        await second
          .getByRole('button', { name: '● Voz conectada', exact: true })
          .waitFor({ timeout: 20000 });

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
        const drawer = async (p) => {
          if (!(await p.locator('.cin-controls').isVisible())) {
            await p.locator('.cin-edge').hover();
            await p.locator('.cin-edge').click();
          }
        };
        await page.getByRole('button', { name: 'Assistir à transmissão do Cinex' }).waitFor();
        await page.locator('.cin-edge').hover();
        assert.equal(await page.locator('.cin-controls').count(), 0);
        await page.getByLabel('Posição da sala').hover();
        await page.locator('.cin-track output').waitFor();
        await page.waitForTimeout(300);
        await shot(page, 'cinema-progress');
        const barButton = (p, name) => p.locator('.cin-time').getByRole('button', { name, exact: true });
        await barButton(page, 'Pausar').click();
        await second.waitForFunction(() => document.querySelector('.cin-screen video').paused);
        await barButton(page, 'Reproduzir').click();
        await ready(second);
        await barButton(page, 'Tela cheia').click();
        await page.waitForFunction(() => document.fullscreenElement?.classList.contains('cin-player'));
        assert.ok(await second.evaluate(() => !document.fullscreenElement));
        await barButton(page, 'Sair da tela cheia').click();
        await page.waitForFunction(() => !document.fullscreenElement);
        await drawer(second);
        const volume = second.getByLabel('Meu volume');
        assert.equal(await volume.inputValue(), '1');
        await second.waitForFunction(() => window.filmPeak() > 0.15);
        const normal = await second.evaluate(() => window.filmPeak());
        await volume.press('End');
        await second.waitForFunction((peak) => window.filmPeak() > peak * 1.85, normal);
        console.log('Film peaks at 100% / 200%', normal, await second.evaluate(() => window.filmPeak()));
        assert.equal(await volume.inputValue(), '2');
        await second.getByRole('button', { name: 'Ensurdecer', exact: true }).first().click();
        await second.waitForFunction(() => document.querySelector('audio[data-source=voice]')?.muted);
        await second.waitForFunction(() => Array.from(document.querySelectorAll('.rc-voice-person button'))
          .some(b => b.textContent.includes('(você)') && b.querySelectorAll('svg').length === 2));
        await shot(second, 'call-muted');
        assert.ok(await second.evaluate(() => {
          const strip = document.querySelector('.rc-video-grid.with-stream');
          return strip && strip.getBoundingClientRect().bottom <= document.querySelector('.rc-call-controls').getBoundingClientRect().top;
        }));
        assert.ok(await second.evaluate(() => window.filmPeak() > 0.3));
        await second.getByRole('button', { name: 'Reativar áudio', exact: true }).first().click();
        await drawer(second);
        const screen = second.locator('.cin-screen video');
        await screen.click({ position: { x: 40, y: 75 } });
        await second.locator('.cin-player.cin-hidden').waitFor();
        await screen.hover();
        assert.equal(await second.locator('.cin-player.awake, .cin-controls').count(), 0);
        await screen.click();
        await second.locator('.cin-player.awake').waitFor();
        assert.ok(await screen.evaluate((el) => !el.paused));
        await drawer(second);
        await second.getByRole('button', { name: 'Silenciar filme' }).click();
        assert.ok(await second.locator('.cin-screen video').evaluate((el) => el.muted));
        assert.ok(await page.locator('.cin-screen video').evaluate((el) => !el.muted));
        await second.getByRole('button', { name: 'Ativar som do filme' }).click();
        await second.locator('.cin-controls').getByRole('button', { name: 'Pausar', exact: true }).click();
        await drawer(page);
        await barButton(page, 'Reproduzir').waitFor();
        const stale = await page.request.post(root + '/control', {
          headers: requestHeaders,
          data: { command: 'play', id: film.id, version: oldSession.version },
        });
        assert.equal(stale.status(), 409);
        await page.getByLabel('Posição da sala').press('Home');
        await second.waitForFunction(() => document.querySelector('.cin-screen video').currentTime < 0.25);
        await page.locator('.cin-controls').waitFor({ state: 'detached' });
        await page.locator('.cin-screen').hover();
        const track = await page.getByLabel('Posição da sala').boundingBox();
        await page.mouse.move(track.x + 6, track.y + track.height / 2);
        await page.mouse.down();
        await page.mouse.move(track.x + track.width * 0.5, track.y + track.height / 2, { steps: 12 });
        await page.mouse.up();
        await second.waitForFunction(
          () => Math.abs(document.querySelector('.cin-screen video').currentTime - 20) < 0.5,
        );
        await compare();
        await drawer(page);
        await page.getByRole('button', { name: 'Avançar 10 segundos' }).click();
        await second.waitForFunction(
          () => Math.abs(document.querySelector('.cin-screen video').currentTime - 30) < 0.5,
        );
        await page.getByRole('button', { name: 'Voltar 10 segundos' }).click();
        await second.waitForFunction(
          () => Math.abs(document.querySelector('.cin-screen video').currentTime - 20) < 0.5,
        );
        await page.getByLabel('Posição da sala').press('End');
        // Both clients receive the seek asynchronously, in either order.
        await Promise.all([page, second].map(p => p.waitForFunction(
          () => document.querySelector('.cin-screen video').currentTime > 39,
          null, { timeout: 2000 },
        )));
        await compare();
        await page.locator('.cin-controls').getByRole('button', { name: 'Reproduzir', exact: true }).click();
        await ready(second);
        await drawer(second);
        await second.getByLabel('Minha qualidade').selectOption('360');
        await second.waitForFunction(
          () => document.querySelector('.cin-screen video').videoHeight === 360,
          null,
          {
            timeout: 40000,
          },
        );
        await ready(second);
        await drawer(page);
        assert.equal(await page.getByLabel('Minha qualidade').inputValue(), 'auto');
        await drawer(second);
        await second.getByLabel('Minha qualidade').selectOption('original');
        await second.waitForFunction(() => document.querySelector('.cin-screen video').videoHeight === 480);
        await ready(second);
        await drawer(second);
        await second.getByLabel('Minha qualidade').selectOption('auto');
        await second.waitForTimeout(600);
        await second.locator('.cin-screen video').evaluate(el => el.dispatchEvent(new Event('waiting')));
        await second.locator('.cin-spinner').waitFor();
        await second.waitForFunction(() => document.querySelector('.cin-screen video').videoHeight === 360);
        await ready(second);
        await drawer(page);
        await compare();
        await page.waitForTimeout(350);
        await shot(page, 'cinema-desktop');
        await page.locator('.cin-controls').getByRole('button', { name: 'Tela cheia', exact: true }).click();
        await page.waitForFunction(() => document.fullscreenElement?.classList.contains('cin-player'));
        await page.locator('.cin-controls').getByRole('button', { name: 'Sair da tela cheia' }).click();
        await page.waitForFunction(() => !document.fullscreenElement);
        await page.getByRole('button', { name: 'Voltar à chamada', exact: true }).click();
        await page.locator('.cin-screen').waitFor({ state: 'detached' });
        await page.getByRole('button', { name: 'Assistir à transmissão do Cinex' }).click();
        await ready(page);
        await compare();
        await second.setViewportSize({ width: 390, height: 844 });
        await second.locator('.cin-controls').waitFor({ state: 'detached' });
        await second.locator('.cin-screen').hover();
        await second.waitForTimeout(400);
        await shot(second, 'cinema-mobile');
        await barButton(second, 'Pausar').click();
        await page.waitForFunction(() => document.querySelector('.cin-screen video').paused);
        await barButton(second, 'Reproduzir').click();
        await ready(page);
        await barButton(second, 'Tela cheia').click();
        await second.waitForFunction(() => !!document.fullscreenElement);
        await barButton(second, 'Sair da tela cheia').click();
        await second.waitForFunction(() => !document.fullscreenElement);
        await second.evaluate(() =>
          Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true }),
        );
        await barButton(second, 'Tela cheia').click();
        await second.locator('.cin-maximized').waitFor();
        assert.ok(
          await second.locator('.cin-player').evaluate((el) => {
            const rect = el.getBoundingClientRect();
            return rect.width === innerWidth && rect.height === innerHeight;
          }),
        );
        await barButton(second, 'Sair da tela cheia').click();
        await second.evaluate(() => delete document.fullscreenEnabled);
        await drawer(second);
        await second.waitForTimeout(300);
        await shot(second, 'cinema-mobile-controls');
        assert.ok(
          await second.locator('.cin-controls').evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
        );
        await second.locator('.cin-controls').waitFor({ state: 'detached' });
        await second.locator('.cin-screen').hover();
        await second.locator('.cin-player.awake').waitFor();
        await second.locator('.cin-player.awake').waitFor({ state: 'detached' });
        await drawer(second);
        await second.getByRole('button', { name: 'Voltar à chamada', exact: true }).click();
        await second.locator('.cin-screen').waitFor({ state: 'detached' });
        await drawer(page);
        await ready(page);
        await page.getByRole('button', { name: 'Encerrar sessão' }).click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Encerrar', exact: true }).click();
        await page.locator('.cin-screen').waitFor({ state: 'detached' });
        assert.ok((await uploaded()).resume > 0);
        await page.getByRole('button', { name: 'Abrir Cineminha' }).first().click();
        await page.getByRole('button', { name: 'Tudo', exact: true }).click();
        await page.locator('.cin-hero').waitFor();
        await page.locator('.cin-welcome header').waitFor();
        assert.equal(await page.getByText('O que vamos assistir?').count(), 1);
        await page.waitForTimeout(400);
        await page.locator('.rc-cinema').evaluate(el => el.scrollTo(0, 0));
        await shot(page, 'cinema-home');
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(300);
        await shot(page, 'cinema-home-mobile');
        assert.ok(await page.locator('.rc-cinema').evaluate((el) => el.scrollWidth <= el.clientWidth));
        await page.setViewportSize({ width: 1366, height: 768 });
        // Exercise large shelves with local fixture data. Keep the real video and IDs untouched.
        await page.getByLabel('Fechar Cineminha').click();
        const catalog = await (await page.request.get(root)).json();
        const more = Array.from({ length: 9 }, (_, index) => ({
          ...film,
          id: 'fixture' + index,
          title: 'Título ' + index,
          thumb: 0,
          resume: 0,
          last_played: null,
          metadata: {
            name: 'Título ' + index,
            year: '2026',
            poster: '/cinex.webp',
            rating: '8.0',
            overview: 'Teste de catálogo',
            cast: [],
            kind: 'movie',
          },
        }));
        await page.route(
          root,
          (route) => route.fulfill({ json: { ...catalog, videos: [...more, ...catalog.videos] } }),
          { times: 1 },
        );
        await page.getByRole('button', { name: 'Abrir Cineminha' }).first().click();
        await page.getByRole('button', { name: 'Destacar Título 2' }).click();
        await page.locator('.cin-hero h3', { hasText: 'Título 2' }).waitFor();
        await page.getByLabel('Buscar na biblioteca').fill('titulo 2');
        await page.locator('.cin-tile', { hasText: 'Título 2' }).waitFor();
        assert.equal(await page.locator('.cin-tile').count(), 1);
        await page.getByLabel('Buscar na biblioteca').fill('');
        await page.getByRole('button', { name: 'Próximos títulos' }).click();
        await page.waitForFunction(() =>
          Array.from(document.querySelectorAll('.cin-rail')).some((el) => el.scrollLeft > 50),
        );
        await page.getByRole('button', { name: 'Últimos assistidos' }).click();
        await page.locator('.cin-tile').click();
        await page.getByRole('button', { name: /Continuar em/ }).waitFor();
        const deleteButton = (p) => p.locator('.cin-detail').getByRole('button', { name: 'Excluir filme' });
        await deleteButton(page).click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Cancelar' }).click();
        assert.equal((await page.request.get(url + '/cover')).status(), 200);
        await deleteButton(page).click();
        const path = require('node:path');
        const exists = require('node:fs').existsSync;
        const directory = process.env.DATABASE_PATH && path.join(
          process.env.CINEMA_DIR || path.join(path.dirname(process.env.DATABASE_PATH), 'cinema'), film.id,
        );
        if (directory) assert(exists(path.join(directory, 'source')));
        const removed = page.waitForResponse(r => r.url() === url && r.request().method() === 'DELETE');
        await page.getByRole('button', { name: 'Confirmar exclusão' }).click();
        assert.equal((await removed).status(), 200);
        if (directory) {
          assert(!exists(directory), 'original, capa e conversões removidos antes de confirmar');
          const db = new (require('node:sqlite').DatabaseSync)(process.env.DATABASE_PATH, { readOnly: true });
          try {
            assert(!db.prepare('SELECT 1 FROM cinema_videos WHERE id=?').get(film.id));
            assert(!db.prepare('SELECT 1 FROM cinema_variants WHERE video=?').get(film.id));
          } finally { db.close(); }
          console.log('PASS: cinema deletion verified on disk and SQLite');
        }
        await page.locator('.cin-tile').waitFor({ state: 'detached' });
        assert.equal((await page.request.get(url + '/original')).status(), 404);
        // A member uploads a real file, then receives and loses roles while viewing its details.
        await second.setViewportSize({ width: 1366, height: 768 });
        await second.getByRole('button', { name: 'Abrir Cineminha' }).first().click();
        await second.locator('.rc-cinema input[type=file]').setInputFiles(videoPath);
        await second.locator('.cin-tile', { hasText: /00:4/ }).first().click({ timeout: 25000 });
        await second.locator('.cin-detail summary').waitFor();
        const ownUrl = root + '/videos/' + (await uploaded()).id;
        const headers = requestHeaders;
        assert.equal(await deleteButton(second).count(), 0);
        assert.equal((await second.request.delete(ownUrl, { headers })).status(), 403);
        const serverId = (await (await page.request.get(base + '/api/servers')).json()).servers[0].id;
        const memberId = (await (await second.request.get(base + '/api/auth/me')).json()).user.id;
        const serverUrl = base + '/api/servers/' + serverId;
        async function setRole(permissions) {
          const result = await page.request.post(serverUrl + '/roles', {
            headers,
            data: { name: 'Teste ' + permissions, permissions },
          });
          assert.equal(result.status(), 201);
          const role = (await result.json()).role;
          const update = await page.request.put(serverUrl + '/members/' + memberId + '/roles', {
            headers,
            data: { roleIds: [role.id] },
          });
          assert.equal(update.status(), 200);
        }
        await setRole(4);
        assert.equal((await second.request.delete(ownUrl, { headers })).status(), 403);
        await setRole(128);
        await deleteButton(second).waitFor();
        await deleteButton(second).click();
        await second.getByRole('button', { name: 'Confirmar exclusão' }).waitFor();
        await setRole(1);
        await second.getByRole('button', { name: 'Confirmar exclusão' }).waitFor({ state: 'detached' });
        assert.equal((await second.request.delete(ownUrl, { headers })).status(), 403);
        await setRole(132);
        await second.locator('.cin-detail').getByRole('button', { name: 'Assistir juntos' }).click();
        await ready(second);
        await ready(page);
        await second.getByRole('button', { name: 'Abrir Cineminha' }).first().click();
        await second.locator('.cin-tile').first().click();
        await deleteButton(second).click();
        await second
          .getByRole('alertdialog')
          .getByText(/A sessão vai terminar para todos/)
          .waitFor();
        await shot(second, 'cinema-delete');
        await second.getByRole('button', { name: 'Confirmar exclusão' }).click();
        await second.locator('.cin-tile').waitFor({ state: 'detached' });
        await page.locator('.cin-screen').waitFor({ state: 'detached' });
        await second.locator('.cin-screen').waitFor({ state: 'detached' });
        assert.equal((await (await page.request.get(root + '/state')).json()).session, null);
        await page.getByLabel('Perfil do Cinex').waitFor({ state: 'detached' });
        assert.equal((await page.request.get(ownUrl + '/original')).status(), 404);
        await second.getByLabel('Fechar Cineminha').click();
        await page.evaluate(() => {
          navigator.mediaDevices.getDisplayMedia = async () => {
            const canvas = document.createElement('canvas');
            canvas.width = 640;
            canvas.height = 360;
            const stream = canvas.captureStream(8);
            const track = stream.getVideoTracks()[0];
            const settings = track.getSettings.bind(track);
            track.getSettings = () => ({ ...settings(), displaySurface: 'browser' });
            const ctx = new AudioContext();
            const tone = ctx.createOscillator();
            const out = ctx.createMediaStreamDestination();
            const gain = ctx.createGain();
            gain.gain.value = 0.03;
            tone.connect(gain).connect(out);
            tone.start();
            stream.addTrack(out.stream.getAudioTracks()[0]);
            canvas.getContext('2d').fillRect(0, 0, 640, 360);
            return stream;
          };
        });
        await page.getByLabel('Compartilhar tela (opções)').first().click();
        await page.getByLabel('Som da tela').check();
        await page.getByText('Começar a transmitir').click();
        await second.locator('audio[data-source=screen]').waitFor({ state: 'attached' });
        await page.locator('.rc-call-controls').getByLabel('Ligar câmera').click();
        await second.locator('.rc-voice-person button.rc-live').first().click();
        await second.locator('.rc-focus-stage').waitFor();
        await second.waitForFunction(() => document.querySelectorAll('.rc-voice-person svg').length > 0);
        for (const [name, selector, count] of [
          ['Grade', '.rc-layout-mixed .rc-video-tile', 3],
          ['Só telas', '.rc-layout-screens .rc-video-tile', 1],
          ['Só câmeras', '.rc-layout-cameras .rc-video-tile', 1],
          ['Destacar câmera', '.rc-focus-stage', 1],
          ['Destacar tela', '.rc-focus-stage', 1],
          ['Participantes', '.rc-layout-participants .rc-video-tile', 2],
        ]) {
          await second.getByLabel('Mais opções da chamada').click();
          const option = second.locator('.rc-layout-picker').getByText(name, { exact: true });
          await option.click();
          await second.waitForFunction(([s, n]) => document.querySelectorAll(s).length === n, [selector, count]);
          await second.locator('.rc-call-menu').waitFor({ state: 'detached' });
        }
        console.log('PASS: six layouts with simultaneous camera and screen');
        await second.getByLabel('Abrir Radinho').first().click();
        const radio = second.getByRole('dialog', { name: 'Radinho' });
        await radio.locator('input[type=file]').setInputFiles(videoPath);
        await radio.getByLabel('Fechar').click();
        await second.waitForFunction(() => document.querySelector('audio[src^="blob:"]')?.currentTime > 0);
        await second.getByRole('button', { name: 'Ensurdecer', exact: true }).first().click();
        await second.waitForFunction(() => document.querySelector('audio[data-source=voice]')?.muted);
        assert.ok(await second.locator('audio[src^="blob:"]').evaluate(el => !el.muted && !el.paused));
        assert.ok(await second.locator('audio[data-source=screen]').evaluate(el => !el.muted));
        console.log('PASS: deafen preserves radio and screen audio');
        console.log(
          'PASS: timeline controls, owner/admin deletion, uploader and managers denied, role revocation',
        );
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
            assert.equal(
              tail.headers()['content-range'],
              'bytes ' + (size - 16) + '-' + (size - 1) + '/' + size,
            );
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
