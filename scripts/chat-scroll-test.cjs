// Run after the client build. All history and accounts are synthetic.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '../server/public');
const base = 'http://localhost:3100';
const me = { id: 'me', username: 'tester', display_name: 'Tester', avatar: '' };
const server = { id: 'test', name: 'Test', icon: '', owner_id: me.id, role: 'owner' };
const channels = ['alpha', 'beta', 'empty'].map(id => ({ id, name: id, type: 'text', server_id: server.id, category_id: null }));
const sizes = { alpha: 50, beta: 50, empty: 0, one: 50, two: 50 };
const starts = { alpha: 1000, beta: 100, empty: 2000, one: 800, two: 200 };
function historyFor(id) {
  const dm = ['one', 'two'].includes(id);
  return Array.from({ length: sizes[id] }, (_, i) => ({
    id: starts[id] + i + 1, [dm ? 'thread_id' : 'channel_id']: id,
    content: id + '-' + (i + 1), created_at: 1700000000000 + i * 360000,
    user_id: 'peer', display_name: 'Peer', username: 'peer', avatar: '', edited_at: null
  }));
}
const threads = ['one', 'two'].map(id => ({
  id, peer: { id, username: id, display_name: id, avatar: '' }, relationship: { status: 'friends' },
  last_message: id === 'two' ? { ...historyFor(id).at(-1), id: 274 } : historyFor(id).at(-1)
}));
const data = {
  '/api/auth/me': { user: me },
  '/api/servers': { servers: [server] },
  '/api/servers/test': { server, channels, members: [{ ...me, role: 'owner' }], voices: [], categories: [] },
  '/api/friends': { friends: [], incoming: [], outgoing: [], blocked: [] },
  '/api/expressions': { emojis: [], stickers: [], sounds: [], favorites: [] },
  '/api/dms': { threads },
  ...Object.fromEntries(threads.map(t => [`/api/users/${t.id}/profile`, {
    user: t.peer, relationship: t.relationship, mutual_friends: [], mutual_servers: [], note: ''
  }]))
};

(async () => {
  const memberCount = Number(process.env.CHAT_MEMBERS || 0);
  for (let i = 0; i < memberCount; i++) {
    data['/api/servers/test'].members.push({ id: 'u' + i, username: 'u' + i, display_name: 'Pessoa ' + i, avatar: '', role: 'member', online: i % 2 === 0 });
  }
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    let requests = 0;
    let socket;
    await page.routeWebSocket('**/ws', ws => { socket = ws; });
    let older = 0;
    let finishOlder;
    const delayedHistory = new Promise(resolve => { finishOlder = resolve; });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      const p = url.pathname;
      if (p.startsWith('/api/embeds/youtube/')) {
        requests++;
        return route.fulfill({ json: { embed: { provider: 'youtube', title: 'Teste', author: 'Canal' } } });
      }
      if (p === '/') return route.fulfill({ path: path.join(root, 'index.html') });
      if (p.startsWith('/assets/')) return route.fulfill({ path: path.join(root, p) });
      const match = p.match(/^\/api\/(channels|dms)\/(\w+)\/messages$/);
      if (match) {
        const id = match[2];
        if (route.request().method() === 'POST') {
          const { content } = route.request().postDataJSON();
          await new Promise(resolve => setTimeout(resolve, 200));
          return route.fulfill({ json: { message: { ...historyFor(id)[0], user_id: me.id, id: 1121, content } } });
        }
        if (url.searchParams.has('before')) {
          older++;
          await delayedHistory;
          return route.fulfill({ json: { messages: historyFor(id).slice(0, 1), hasMore: false } });
        }
        const messages = historyFor(id).slice(-50);
        await new Promise(resolve => setTimeout(resolve, id === 'beta' ? 240 : 55));
        return route.fulfill({ json: { messages, hasMore: messages.length >= 50 } });
      }
      return route.fulfill({ json: data[p] || {} });
    });
    await page.addInitScript(() => {
      if (window !== window.top) return;
      localStorage.setItem('resenhacast:ch-read:me', JSON.stringify({ alpha: 1050, beta: 150 }));
      localStorage.setItem('resenhacast:dm-read:me', JSON.stringify({ one: 850, two: 250 }));
    });
    const list = page.locator('.rc-messages');
    const channel = id => page.locator('.rc-channel-link').filter({ hasText: id }).click();
    const dm = id => page.locator('.rc-dm-link').filter({ hasText: id }).click();
    async function check(id, unread = false) {
      await list.getByText(id + '-' + sizes[id], { exact: true }).waitFor();
      await list.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      const distance = await list.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop);
      console.log(id, 'distance from end:', Math.round(distance));
      if (!unread) assert.ok(Math.abs(distance) < 2, id + ' should open at the end');
      else {
        const y = await list.evaluate(el => el.querySelector('.rc-unread-divider')?.getBoundingClientRect().top - el.getBoundingClientRect().top);
        assert.ok(distance > 100 && y >= 0 && y < 110, id + ' should open at first unread');
        await page.locator('.rc-jump-bottom').click();
        await check(id);
      }
    }
    await page.goto(base);
    await check('alpha');
    const dismiss = page.getByRole('button', { name: 'Fechar novidades' });
    if (await dismiss.isVisible()) await dismiss.click();
    if (process.env.CHAT_LOAD) {
      if (memberCount) assert.equal(await page.locator('.rc-members .rc-member').count(), memberCount + 2);
      // All media is stubbed. Measure the synchronous input + layout cost, not Playwright's transport.
      for (let i = 1; i <= 70; i++) {
        const id = 1050 + i;
        const content = i % 2 ? 'https://youtu.be/' + String(id).padStart(11, '0') : 'mensagem ' + id;
        socket.send(JSON.stringify({ type: 'message:new', message: { ...historyFor('alpha')[0], id, content } }));
        if (i % 10 === 0) await page.waitForTimeout(15);
      }
      await list.locator('[data-msg-id="1120"]').waitFor();
      await page.waitForTimeout(500);
      const input = page.locator('textarea[aria-label*="alpha"]');
      await input.focus();
      const sample = await input.evaluate(el => {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        const samples = [];
        for (let i = 0; i < 35; i++) {
          const start = performance.now();
          setter.call(el, el.value + 'a');
          el.dispatchEvent(new Event('input', { bubbles: true }));
          void document.body.offsetHeight;
          if (i >= 5) samples.push(performance.now() - start);
        }
        samples.sort((a, b) => a - b);
        return { medianMs: samples[15], p95Ms: samples[28], chars: el.value.length };
      });
      const frames = await list.locator('iframe').count();
      console.log({ sample, frames, requests, rows: await list.locator('[data-msg-id]').count() });
      assert.equal(sample.chars, 35);
      assert.equal(await list.locator('[data-msg-id]').count(), 120);
      assert.ok(frames > 0 && frames < 12 && requests < 14, 'only nearby players should start');
      assert.ok(Math.abs(await list.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)) < 2);
      const recent = { ...historyFor('alpha')[0], id: 1120, content: 'edição recebida' };
      socket.send(JSON.stringify({ type: 'message:update', message: recent }));
      await list.getByText(recent.content, { exact: true }).waitFor();
      assert.equal(await list.locator('[data-msg-id="1120"]').count(), 1);
      const lastRow = list.locator('[data-msg-id="1120"] .rc-message');
      assert.ok(await list.locator('.rc-message-actions').count() < 10, 'no toolbar per idle row');
      await lastRow.hover();
      await lastRow.locator('button[title="Responder"]').waitFor();
      const priorRow = list.locator('[data-msg-id="1119"] .rc-message');
      await priorRow.focus();
      await priorRow.locator('button[title="Mais reações"]').waitFor();
      await input.focus();
      const posted = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/channels/alpha/messages'));
      await input.press('Enter');
      assert.equal((await posted).postDataJSON().content, 'a'.repeat(35));
      assert.ok(await input.evaluate(el => el === document.activeElement));
      await page.keyboard.insertText('next draft');
      await list.locator('[data-msg-id="1121"]').waitFor();
      assert.equal(await input.inputValue(), 'next draft');
      await input.fill('');
      for (const id of [1123, 1122, 1121]) {
        socket.send(JSON.stringify({ type: 'message:new', message: { ...recent, id, content: 'linha ' + id } }));
      }
      await list.getByText('linha 1121').waitFor();
      const ids = await list.locator('[data-msg-id]').evaluateAll(rows => rows.map(row => Number(row.dataset.msgId)));
      assert.deepEqual(ids.slice(-4), [1120, 1121, 1122, 1123]);
      assert.equal(ids.length, 123);
      await list.locator('[data-msg-id="1051"]').evaluate(el => el.scrollIntoView({ block: 'center' }));
      await list.locator('[data-msg-id="1051"] iframe').waitFor();
      await page.waitForTimeout(450);
      assert.ok(await list.locator('iframe').count() < 12);
      const before = requests;
      await page.locator('.rc-jump-bottom').click();
      await list.locator('[data-msg-id="1119"] iframe').waitFor();
      assert.equal(requests, before, 'recent preview metadata should be reused');
      // Real-time flood in the current chat. Older rows should reappear on
      // upward navigation even before the idle timeout. Keep the draft node.
      await input.focus();
      const original = await input.elementHandle();
      for (let id = 1124; id <= 1243; id++) {
        const content = id % 2 ? 'https://example.test/' + id + '.gif' : 'linha ' + id;
        socket.send(JSON.stringify({ type: 'message:new', message: { ...recent, id, content } }));
      }
      await list.locator('[data-msg-id="1243"]').waitFor();
      const state = await list.evaluate(el => {
        const rows = el.querySelectorAll('[data-msg-id]');
        const distance = el.scrollHeight - el.clientHeight - el.scrollTop;
        el.scrollTop -= 230;
        return { rows: rows.length, distance };
      });
      assert.ok(Math.abs(state.distance) < 2);
      assert.ok(state.rows < 100, 'render only the tail during a flood');
      await page.locator('.rc-jump-bottom').waitFor();
      await list.locator('[data-msg-id="1140"]').waitFor();
      assert.ok(await original.evaluate(el => el === document.activeElement));
      await page.locator('.rc-jump-bottom').click();
      await list.locator('[data-msg-id="1243"] img').waitFor();
      assert.ok(Math.abs(await list.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)) < 2);
      await channel('beta');
      await check('beta');
      assert.equal(await list.locator('iframe').count(), 0);
      await page.setViewportSize({ width: 740, height: 760 });
      await page.waitForFunction(() => {
        const rows = document.querySelectorAll('.rc-messages [data-msg-id]');
        return rows.length > 0 && [...rows].every(row => row.querySelector('.rc-message-actions'));
      });
      assert.deepEqual(errors, []);
      console.log('PASS: busy channel, input, edits, sends, ordering, returning to media');
      return;
    }
    await channel('beta');
    await check('beta');
    await page.setViewportSize({ width: 1200, height: 620 });
    await check('beta');
    await list.locator('.rc-msg-row-wrap').first().evaluate(el => { el.style.height = '500px'; });
    await check('beta');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('resenhacast:ch-read:me')).beta), 150);
    await list.evaluate(el => { el.scrollTop = 280; });
    await page.locator('.rc-jump-bottom').waitFor();
    await channel('alpha');
    await check('alpha');
    await page.evaluate(() => localStorage.setItem('resenhacast:ch-read:me', JSON.stringify({ alpha: 1050, beta: 9999 })));
    await channel('beta');
    await check('beta');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('resenhacast:ch-read:me')).beta), 150);
    sizes.alpha++;
    await channel('alpha');
    await check('alpha');
    await channel('empty');
    await list.getByText('Carregando conversa…').waitFor({ state: 'hidden' });
    sizes.beta += 24;
    await channel('beta');
    await check('beta', true);
    await channel('alpha');
    await check('alpha');
    await channel('beta');
    await channel('alpha');
    await check('alpha');
    await page.waitForTimeout(300);
    await check('alpha');
    // A live message arriving before the initial HTTP response must not settle the scroll early.
    const pending = page.waitForRequest(/\/beta\/messages$/);
    await channel('beta');
    await pending;
    sizes.beta++;
    socket.send(JSON.stringify({ type: 'message:new', message: historyFor('beta').at(-1) }));
    await check('beta');
    await list.getByText('beta-74', { exact: true }).waitFor();
    await check('beta');
    await list.evaluate(el => { el.scrollTop = 380; });
    await page.locator('.rc-jump-bottom').waitFor();
    sizes.beta++;
    socket.send(JSON.stringify({ type: 'message:new', message: historyFor('beta').at(-1) }));
    await list.getByText('beta-76', { exact: true }).waitFor();
    assert.equal(await list.evaluate(el => el.scrollTop), 380, 'reading history should not be interrupted');
    await page.locator('.rc-jump-bottom').click();
    await check('beta');
    await page.locator('.rc-home').click();
    await dm('one');
    await check('one');
    sizes.two += 24;
    await dm('two');
    await check('two', true);
    await dm('one');
    await check('one');
    assert.equal(older, 0, 'unexpected history pagination');
    const olderRequest = page.waitForRequest(/\/one\/messages\?before=/);
    await list.evaluate(el => { el.scrollTop = 0; });
    await olderRequest;
    await dm('two');
    await check('two');
    sizes.one++;
    await dm('one');
    await check('one');
    const late = page.waitForResponse(/\/one\/messages\?before=/);
    finishOlder();
    await late;
    await check('one');
    assert.equal(await list.locator('[data-msg-id="801"]').count(), 0, 'stale page after switching away and back');
    assert.equal(older, 1);
    assert.deepEqual(errors, []);
    console.log('PASS: switching channels and DMs, read boundaries and delayed history');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
