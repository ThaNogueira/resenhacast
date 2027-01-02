// No display, native capture or Electron process required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('desktop/src/window-capture.js','utf8');
const moduleRef = { exports: {} };
const log = [];
let started = 0, nativeStop = 0, resolve, sent = 0;
const freed = [];
const native = {
  start(...args) { started++; native.args = args; },
  stop() { nativeStop++; },
  free(x) { freed.push(x); },
};
const sharedTexture = {
  importSharedTexture({allReferencesReleased}) { return { release: allReferencesReleased }; },
  sendSharedTexture() { sent++; return new Promise(r => { resolve = r; }); },
};
vm.runInNewContext(source, {
  module: moduleRef, __dirname: '.',
  require: name => name === 'electron' ? { app:{}, sharedTexture } :
    name === 'node:path' ? require(name) : native,
});
const makeCapture = moduleRef.exports;
const { displayFor } = makeCapture;
const secondary = {id: 92, bounds:{x:1920,y:0,width:1920,height:1080}, rotation:0};
const primary = {id: 71, bounds:{...secondary.bounds,x:0}, rotation:0};
const screen = { getAllDisplays:()=>[primary, secondary], dipToScreenRect:(_,r)=>r };
const selected = {id:'screen:1:0', display_id:'92'};
const rect = displayFor(screen, selected);
assert.deepEqual({...rect},{...secondary.bounds,id:92});
assert.equal(displayFor(screen,{...selected,id:'window:92:0'}),undefined);
assert.equal(displayFor(screen,{...selected,display_id:''}),undefined);
assert.equal(displayFor(screen,{...selected,display_id:'1'}),undefined);
assert.equal(displayFor({...screen,getAllDisplays:()=>[secondary,secondary]}, selected),undefined);
assert.equal(displayFor({...screen,getAllDisplays:()=>[{...secondary,rotation:90}]}, selected),undefined);
assert.equal(displayFor({...screen,getAllDisplays:()=>[secondary,{...primary,bounds:secondary.bounds}]}, selected),undefined);
assert.equal(displayFor({...screen,dipToScreenRect:()=>({...secondary.bounds,width:3840})}, selected),undefined);
async function test() {
  const frame = {};
  const cap = makeCapture(f => f === frame,(...a)=>log.push(a));
  const options = {display:rect,fps:60,width:1920,height:1080};
  assert.equal(cap.start({}, 'test', 0, options),false);
  assert.equal(cap.start(frame, 'test', 0),false);
  assert.equal(cap.start(frame, 'test', 55, options),false);
  assert.equal(started,0);
  const lifetime = cap.start(frame,'test',0,options);
  assert.equal(native.args[0],0);
  assert.deepEqual(native.args.slice(2),[60,1920,1080,1920,0]);
  const got = native.args[1];
  got({},1920,1080,1,1);
  got({},1920,1080,2,2);
  assert.equal(sent,1);
  assert.deepEqual(freed,[2]);
  resolve();
  await new Promise(r=>setImmediate(r));
  assert.deepEqual(freed,[2,1]);
  cap.displayChanged();
  await lifetime;
  assert.equal(nativeStop,1);
  got({},1920,1080,3,3);
  assert.deepEqual(freed,[2,1,3]);
  const second = cap.start(frame,'window',123,{width:1280,height:720,fps:30});
  assert.deepEqual(native.args.slice(2),[30,1280,720]);
  cap.displayChanged();
  cap.cancel(frame,'wrong');
  assert.equal(nativeStop,1);
  cap.cancel(frame,'window');
  await second;
  assert.equal(nativeStop,2);
  console.log('PASS: explicit monitor identity, dimensions, stale frames, backpressure, topology and cancellation');
}
test().catch(e=>{console.error(e);process.exitCode=1});
