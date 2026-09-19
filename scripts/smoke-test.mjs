// Integration test against an isolated child process, never the VPS.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import net from 'node:net';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../server/package.json', import.meta.url));
const { WebSocket } = require('ws');
const probe = net.createServer();
probe.listen(0, '127.0.0.1');
await once(probe, 'listening');
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const child = spawn(process.execPath, ['dist/index.js'], {
  cwd: fileURLToPath(new URL('../server/', import.meta.url)),
  env: { ...process.env, PORT: String(port), LOG_LEVEL: 'error',
    LIVEKIT_URL: '', LIVEKIT_API_KEY: '', LIVEKIT_API_SECRET: '',
    SSL_CERT_FILE: '', SSL_KEY_FILE: '' },
  windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
});
let errors = '';
child.stderr.on('data', data => { errors += data; });
const sockets = [];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const base = `http://127.0.0.1:${port}`;

async function connect() {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  sockets.push(ws);
  const messages = [];
  ws.on('message', raw => messages.push(JSON.parse(raw.toString())));
  await Promise.race([once(ws, 'open'), delay(5000).then(() => { throw Error('WS timeout'); })]);
  return {
    send: value => ws.send(JSON.stringify(value)),
    async next(type) {
      for (let i = 0; i < 100; i++) {
        const idx = messages.findIndex(msg => msg.type === type);
        if (idx !== -1) return messages.splice(idx, 1)[0];
        await delay(30);
      }
      throw Error(`Missing message: ${type}`);
    },
  };
}
const profile = name => ({ profile: { name, avatar: 'X' }, state: { mic: false, cam: false, screen: false } });

try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw Error(`Server exited: ${errors}`);
    try {
      const response = await fetch(`${base}/health`);
      if (response.ok) { ready = true; break; }
    } catch { /* startup */ }
    await delay(100);
  }
  assert.ok(ready, `Server startup timed out: ${errors}`);
  assert.equal((await (await fetch(`${base}/health`)).json()).ok, true);
  assert.match(await (await fetch(base)).text(), /<div id="root"><\/div>/);
  const first = await connect();
  first.send({ type: 'create', ...profile('smoke-host') });
  const created = await first.next('joined');
  assert.equal(created.role, 'host');
  assert.equal(created.lkToken, '');
  const second = await connect();
  second.send({ type: 'join', code: created.code, ...profile('smoke-member') });
  const joined = await second.next('joined');
  assert.equal(joined.participants[0].id, created.id);
  second.send({ type: 'chat', text: 'smoke-test' });
  assert.equal((await first.next('chat')).text, 'smoke-test');
  first.send({ type: 'leave' });
  assert.equal((await second.next('role')).role, 'host');
  second.send({ type: 'mod', action: 'end' });
  await second.next('room-ended');
  const publicHost = await connect();
  publicHost.send({ type: 'create', kind: 'public', name: 'Smoke', password: 'test-only', ...profile('public-host') });
  const publicRoom = await publicHost.next('joined');
  assert.ok(publicRoom.token);
  const guest = await connect();
  guest.send({ type: 'join', code: publicRoom.code, password: 'wrong', ...profile('guest') });
  assert.equal((await guest.next('error')).code, 'WRONG_PASSWORD');
  guest.send({ type: 'join', code: publicRoom.code, password: 'test-only', ...profile('guest') });
  assert.equal((await guest.next('joined')).role, 'member');
  publicHost.send({ type: 'mod', action: 'end' });
  await guest.next('room-ended');
  assert.equal((await (await fetch(`${base}/health`)).json()).rooms, 0);
  console.log('PASS: HTTP/static, private room, join/chat, host transfer, public password and room cleanup.');
} finally {
  for (const ws of sockets) ws.terminate();
  if (child.exitCode === null) {
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  }
}
