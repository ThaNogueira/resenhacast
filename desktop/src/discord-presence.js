const net = require('node:net');
const { randomUUID } = require('node:crypto');

const CLIENT_ID = '1583713485081288767';
const BASE = 'https://app.resenhacast.online';
const clean = value => typeof value === 'string'
  ? Array.from(value.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').trim()).slice(0, 52).join('')
  : '';

function activity(call, opened) {
  const channel = clean(call?.channel);
  const server = clean(call?.server);
  const live = call?.streaming === true;
  const assets = {
    large_image: BASE + '/assets/resenhacast/07-web/icon-512x512.png',
    large_text: 'ResenhaCast',
  };
  if (!channel || !server) return { details: 'Online no ResenhaCast', timestamps: { start: opened }, assets };
  const label = live ? 'Transmitindo tela' : 'Em chamada';
  const people = Number.isSafeInteger(call.people) && call.people > 0 ? call.people : 0;
  const count = people ? ' · ' + people + (people === 1 ? ' pessoa' : ' pessoas') : '';
  return {
    details: label + count + ' · ' + channel,
    state: 'Servidor · ' + server,
    timestamps: { start: Math.floor(call.startedAt / 1000) },
    assets: {
      ...assets,
      small_image: BASE + (live ? '/discord-live.png' : '/discord-voice.png'),
      small_text: label + ' · ' + channel,
    },
  };
}

function frame(op, data) {
  const body = Buffer.from(JSON.stringify(data));
  const header = Buffer.alloc(8);
  header.writeUInt32LE(op);
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

// Discord's local IPC session is independent of the ResenhaCast media connection.
function createPresence(connect = path => net.createConnection(path)) {
  const opened = Math.floor(Date.now() / 1000);
  let current = activity(null, opened);
  let enabled = false, ready = false, retry, pending, socket, lastSent = 0, previous = '';

  function send(value) {
    socket.write(frame(1, {
      cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: value }, nonce: randomUUID(),
    }));
  }

  function publish() {
    if (!ready || !enabled || pending) return;
    const value = JSON.stringify(current);
    if (previous === value) return;
    const wait = lastSent + 2200 - Date.now();
    if (wait > 0) {
      pending = setTimeout(() => { pending = undefined; publish(); }, wait);
      return;
    }
    send(current);
    lastSent = Date.now();
    previous = value;
  }

  function open(index) {
    if (!enabled) return;
    const client = connect('\\\\?\\pipe\\discord-ipc-' + index);
    socket = client;
    let buffer = Buffer.alloc(0);
    client.setTimeout(5000, () => client.destroy());
    client.on('error', () => client.destroy());
    client.on('close', () => {
      if (socket !== client) return;
      const next = ready || index >= 9 ? 0 : index + 1;
      ready = false;
      socket = null;
      retry = setTimeout(() => open(next), next ? 50 : 15000);
    });
    client.on('connect', () => client.write(frame(0, { v: 1, client_id: CLIENT_ID })));
    client.on('data', chunk => {
      if (socket !== client) return;
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 8) {
        const op = buffer.readUInt32LE(0);
        const size = buffer.readUInt32LE(4);
        if (size > 1024 * 1024 || op === 2) return client.destroy();
        if (buffer.length < size + 8) return;
        let data;
        try { data = JSON.parse(buffer.toString('utf8', 8, 8 + size)); }
        catch { return client.destroy(); }
        buffer = buffer.subarray(8 + size);
        if (op === 3) client.write(frame(4, data));
        if (op === 1 && data?.evt === 'READY') {
          client.setTimeout(0);
          ready = true;
          previous = '';
          publish();
        }
        if (op === 1 && data?.evt === 'ERROR') {
          console.warn('[Discord] SET_ACTIVITY failed', Number(data.data?.code));
          previous = '';
        }
      }
    });
  }

  return {
    update(call) {
      current = activity(Number.isSafeInteger(call?.startedAt) && call.startedAt > 0 ? call : null, opened);
      publish();
    },
    enable(value) {
      if (enabled === value) return;
      enabled = value;
      if (enabled) return open(0);
      clearTimeout(retry);
      clearTimeout(pending);
      pending = undefined;
      if (ready && socket?.writable) send(null);
      if (socket) {
        const old = socket;
        old.end();
        setTimeout(() => old.destroy(), 500).unref();
      }
      socket = null;
      ready = false;
    },
  };
}

module.exports = { createPresence };
