const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PREVIEW_URL || 'http://localhost:3100';
assert.equal(new URL(base).hostname, 'localhost');
(async () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'stickers-'));
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1366, height: 960 } });
    p.setDefaultTimeout(10000);
    await p.goto(base);
    const name = 'clip' + Date.now().toString(36);
    await p.getByRole('button', { name: 'Criar conta', exact: true }).click();
    await p.getByLabel('Nome de usuário').fill(name);
    await p.getByLabel('Email', { exact: true }).fill(name + '@example.test');
    await p.getByLabel('Senha', { exact: true }).fill(require('node:crypto').randomUUID());
    await p.getByRole('button', { name: 'Criar minha conta' }).click();
    await p.getByRole('button', { name: 'Criar servidor', exact: true }).click();
    await p.getByRole('dialog').getByLabel('Nome', { exact: true }).fill('Clipes locais');
    await p.getByRole('dialog').getByRole('button', { name: 'Continuar' }).click();
    await p.getByRole('heading', { name: 'Bem-vindo a #geral' }).waitFor();
    await p.getByRole('button', { name: '+ Canal', exact: true }).click();
    await p.getByRole('dialog').getByLabel('Nome', { exact: true }).fill('memes');
    await p.getByRole('dialog').getByRole('combobox').nth(1).selectOption({ label: 'CANAIS DE TEXTO' });
    await p.getByRole('dialog').getByRole('button', { name: 'Continuar' }).click();
    await p.locator('.rc-channel-link[title^="#memes "]').waitFor();
    const server = (await (await p.request.get(base + '/api/servers')).json()).servers[0];
    async function upload(duration, audio, status) {
      const file = path.join(dir, 'clip.mp4');
      execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-v','error','-y','-f','lavfi','-i','testsrc2=size=128x96:rate=24',
        ...(audio ? ['-f','lavfi','-i','sine=frequency=440:sample_rate=48000'] : []),
        '-t',String(duration),'-c:v','libx264','-c:a','aac',file], { windowsHide: true });
      const r = await p.request.post(base + '/api/servers/' + server.id + '/stickers?name=Clip' + duration, {
        data: fs.readFileSync(file), headers: { Origin: base, 'X-ResenhaCast': '1', 'Content-Type': 'application/octet-stream' },
      });
      console.log('clip', duration, audio, r.status());
      assert.equal(r.status(), status, status === r.status() ? '' : await r.text());
      if (status === 201) assert.equal((await r.json()).sticker.mime, 'video/mp4');
    }
    await upload(9, true, 400);
    await upload(1, false, 400);
    await upload(8, true, 201);
    await upload(1, true, 201);
    for (let i = 0; i < 2; i++) {
      await p.getByLabel('Escolher figurinha').click();
      await p.locator('.rc-sticker-btn[title="Clip1"]').click();
      await p.locator('.rc-sticker-sound').nth(i).waitFor();
    }
    const video = p.locator('.rc-chat-sticker-btn video');
    const button = p.locator('.rc-sticker-sound');
    const muted = () => video.evaluateAll(els => els.map(el => el.muted));
    assert.deepEqual(await muted(), [true, true]);
    await p.mouse.move(1, 1);
    assert.ok(await button.first().evaluate(el => Number(getComputedStyle(el).opacity) > 0.5));
    await video.first().hover();
    await button.first().click();
    assert.deepEqual(await muted(), [false, true]);
    await video.last().hover();
    await button.last().click();
    assert.deepEqual(await muted(), [true, false]);
    await video.last().evaluate(el => {
      window.cycles = 0;
      el.addEventListener('ended', () => window.cycles++);
    });
    await p.waitForFunction(() => window.cycles >= 3);
    assert.deepEqual(await muted(), [true, true]);
    await button.last().click();
    await p.locator('.rc-channel-link[title^="#memes "]').click();
    await video.last().waitFor({ state: 'detached' });
    await p.locator('.rc-channel-link[title^="#geral "]').click();
    await video.nth(1).waitFor();
    assert.deepEqual(await muted(), [true, true]);
    console.log('PASS: silent start, exclusive playback, three cycles, chat reset');
  } finally {
    await browser.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
