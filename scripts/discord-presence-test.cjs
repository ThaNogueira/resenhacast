// Simulated Discord, isolated from any installed Discord client.
const assert = require('node:assert/strict');
const net = require('node:net');
const { createPresence } = require('../desktop/src/discord-presence');
const address = process.platform === 'win32'
  ? '\\\\?\\pipe\\rc-test-' + process.pid : '/tmp/rc-test-' + process.pid;
const presence = createPresence(() => net.createConnection(address));
const call = { channel: 'Geral', server: 'Comunidade', startedAt: Date.now(), people: 1, streaming: false };
const timeout = setTimeout(() => { throw Error('Timeout'); }, 15000);
let step = 0;
const server = net.createServer(client => {
  let buffer = Buffer.alloc(0);
  client.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 8 && buffer.length >= 8 + buffer.readUInt32LE(4)) {
      const end = 8 + buffer.readUInt32LE(4);
      const data = JSON.parse(buffer.toString('utf8', 8, end));
      const op = buffer.readUInt32LE(0);
      buffer = buffer.subarray(end);
      if (op === 0) {
        assert.equal(data.client_id, '1583713485081288767');
        const body = Buffer.from('{"evt":"READY"}');
        const head = Buffer.alloc(8);
        head.writeUInt32LE(1);
        head.writeUInt32LE(body.length, 4);
        client.write(head.subarray(0, 5));
        setImmediate(() => client.write(Buffer.concat([head.subarray(5), body])));
        continue;
      }
      assert.equal(data.cmd, 'SET_ACTIVITY');
      assert.equal(data.args.pid, process.pid);
      const a = data.args.activity;
      switch (step++) {
        case 0:
          assert.equal(a.details, 'Online no ResenhaCast');
          presence.update(call);
          break;
        case 1:
          assert.equal(a.details, 'Em chamada · 1 pessoa · Geral');
          assert.equal(a.state, 'Servidor · Comunidade');
          assert.match(a.assets.small_image, /voice\.png$/);
          presence.update(call);
          presence.update({ ...call, people: 3 });
          break;
        case 2:
          assert.equal(a.details, 'Em chamada · 3 pessoas · Geral');
          assert.equal(a.timestamps.start, Math.floor(call.startedAt / 1000));
          presence.update({ ...call, people: 2, streaming: true });
          break;
        case 3:
          assert.equal(a.details, 'Transmitindo tela · 2 pessoas · Geral');
          assert.match(a.assets.small_image, /live\.png$/);
          assert.equal(a.timestamps.start, Math.floor(call.startedAt / 1000));
          presence.update(null);
          break;
        case 4:
          assert.equal(a.details, 'Online no ResenhaCast');
          assert(!a.state && !a.assets.small_image);
          presence.enable(false);
          break;
        case 5:
          assert.equal(a, null);
          clearTimeout(timeout);
          server.close();
          console.log('PASS: handshake, online, call, screen, leave, clear');
          break;
        default: assert.fail('unexpected activity');
      }
    }
  });
});
server.listen(address, () => presence.enable(true));
