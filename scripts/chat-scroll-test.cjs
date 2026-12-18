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
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    let socket;
    await page.routeWebSocket('**/ws', ws => { socket = ws; });
    let older = 0;
    let finishOlder;
    const delayedHistory = new Promise(resolve => { finishOlder = resolve; });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      const p = url.pathname;
      if (p === '/') return route.fulfill({ path: path.join(root, 'index.html') });
      if (p.startsWith('/assets/')) return route.fulfill({ path: path.join(root, p) });
      const match = p.match(/^\/api\/(channels|dms)\/(\w+)\/messages$/);
      if (match) {
        const id = match[2];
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
