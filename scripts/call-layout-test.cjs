const assert = require('node:assert/strict'),
  es = require('../client/node_modules/esbuild');
const js = es.buildSync({
  entryPoints: [require('node:path').join(__dirname, '../client/src/layoutEngine.ts')],
  platform: 'node',
  bundle: true,
  write: false,
  format: 'cjs'
}).outputFiles[0].text;
const m = {
  exports: {}
};
new Function('module', 'exports', js)(m, m.exports);
const {
  modes,
  preset,
  allKeys,
  keys,
  compute,
  dock,
  prune,
  add,
  zone,
  resize
} = m.exports;
let n = 0,
  d = 0,
  handles = 0;
function check(s, ids, w, h, g) {
  assert.deepEqual(allKeys(s).sort(), [...ids].sort());
  const {
    boxes,
    grips
  } = compute(s, w, h, g);
  for (const b of Object.values(boxes)) {
    assert([b.w, b.h, b.x, b.y].every(Number.isFinite) && b.w > 0 && b.h > 0 && b.x >= -.01 && b.y >= -.01 && b.x + b.w <= w + .01 && b.y + b.h <= h + .01);
  }
  const k = keys(s.tree);
  for (let i = 0; i < k.length; i++) for (let j = i + 1; j < k.length; j++) {
    const a = boxes[k[i]],
      b = boxes[k[j]];
    assert(a.x + a.w <= b.x || a.y + a.h <= b.y || b.x + b.w <= a.x || b.y + b.h <= a.y);
  }
  return grips;
}
for (const [w, h] of [[1920, 1080], [1366, 768], [1010, 504], [790, 445], [375, 535], [640, 255], [2560, 940]]) for (const size of [1, 2, 3, 4, 6, 8, 12]) for (const mode of Object.keys(modes)) for (const g of [4, 9, 24]) {
  const ids = Array.from({
    length: size
  }, (_, i) => (i < size / 2 ? 'screen:' : 'person:') + i);
  const s = preset(mode, ids, w / h);
  const grip = check(s, ids, w, h, g);
  n++;
  for (const bar of grip) {
    check({
      ...s,
      tree: resize(s.tree, bar.path, .83)
    }, ids, w, h, g);
    handles++;
  }
  if (ids.length > 1) {
    for (const z of ['center', 'left', 'right', 'top', 'bottom']) {
      check(dock(s, ids[0], ids[1], z), ids, w, h, g);
      d++;
    }
    const pruned = prune(s, ids.slice(1));
    check(pruned, ids.slice(1), w, h, g);
    check(add(pruned, ids[0], w / h), ids, w, h, g);
  }
}
assert.equal(zone(.05, .05), 'tl');
assert.equal(zone(.1, .5), 'left');
assert.equal(zone(.51, .5), 'center');
console.log('PASS', n, 'layouts,', d, 'drops,', handles, 'resizes, 7 viewports');
