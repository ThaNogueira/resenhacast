// Simulate delivery order and timers without a server or wall-clock sleeps.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('../client/node_modules/typescript');
const api = {};
const timers = new Set();
let now = 1000;
let delay;
const attrs = new Set();
const document = { hidden: false, documentElement: { hasAttribute: name => attrs.has(name) } };
vm.runInNewContext(ts.transpileModule(fs.readFileSync('client/src/chatTimeline.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, {
  exports: api, performance: { now: () => now }, document,
  setTimeout(fn, ms) { delay = ms; timers.add(fn); return fn; },
  clearTimeout(fn) { timers.delete(fn); },
});

let trims = 0;
let renders = 0;
const timeline = api.createTimeline(() => trims++);
const stop = timeline.subscribe(() => renders++);
const send = (id, content = String(id), immediate = false) => timeline.push({ id, content }, 120, immediate);
const drain = () => { for (const fn of [...timers]) fn(); };
const ids = () => Array.from(timeline.get(), row => row.id);
send(3);
send(1);
send(3, 'updated');
send(2);
assert.equal(timers.size, 1);
drain();
assert.deepEqual(ids(), [1, 2, 3]);
assert.equal(timeline.get()[2].content, 'updated');
assert.equal(renders, 1);
send(4);
timeline.set(rows => rows.filter(row => row.id !== 4));
drain();
assert.deepEqual(ids(), [1, 2, 3]);
send(5);
send(6, 'me', true);
assert.deepEqual(ids(), [1, 2, 3, 5, 6]);
send(7);
timeline.set([]);
drain();
assert.deepEqual(ids(), []);
assert.equal(timers.size, 0);
for (let n = 1; n <= 18000; n++) send(n);
drain();
assert.equal(trims > 0, true);
assert.ok(renders < 50);
assert.deepEqual(ids(), Array.from({ length: 120 }, (_, i) => 17881 + i));
stop();
const last = renders;
send(18001);
timeline.cancel();
drain();
assert.equal(renders, last);
assert.equal(ids().at(-1), 18000);
// Small, sustained packets used to rebuild the full chat every 100 ms.
timeline.set([]);
const packet = start => {
  for (let id = start; id < start + 5; id++) send(id);
  drain();
  now += 100;
};
packet(1);
assert.equal(delay, 16);
assert.equal(timeline.isBurst(), false);
packet(6);
assert.equal(delay, 85);
assert.equal(timeline.isBurst(), true);
attrs.add('data-game-background');
packet(11);
assert.equal(delay, 180);
document.hidden = true;
packet(16);
assert.equal(delay, 240);
send(18, 'replayed');
send(22);
send(21, 'self', true);
assert.equal(timers.size, 0);
assert.equal(timeline.get()[17].content, 'replayed');
assert.deepEqual(ids(), Array.from({ length: 22 }, (_, i) => i + 1));
document.hidden = false;
attrs.clear();
now += 500;
packet(23);
assert.equal(delay, 16);
assert.equal(timeline.isBurst(), false);
timeline.set([]);
packet(1);
assert.equal(timeline.isBurst(), false, 'do not carry the burst into a new channel');
console.log('PASS: adaptive delivery, background, recovery, replay and channel reset');
console.log('PASS: ordered batches, edits, delete, immediate echo, navigation and 18k bounded events');
