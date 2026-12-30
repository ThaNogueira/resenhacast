// Local regression check. Run with desktop/node_modules/.bin/electron.cmd.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-poster-'));
app.setPath('userData', dir);
const client = path.resolve(__dirname, '../client');
const assets = new Map([
  '/cosmetics/molduras-discord/air.png', '/cosmetics/plate-black-hole.webp',
].map(url => [url, fs.readFileSync(path.join(client, 'public', url))]));
const server = http.createServer((req, res) => {
  if (assets.has(req.url)) {
    res.setHeader('Content-Type', req.url.endsWith('.png') ? 'image/png' : 'image/webp');
    return res.end(assets.get(req.url));
  }
  res.end('<!doctype html><div id="test"></div>');
});
async function test() {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const rows = () => [...document.querySelectorAll('.rc-member')];
  const frame = el => el.querySelector('.rc-discord-frame').src;
  const plate = el => el.querySelector('.rc-nameplate-photo').style.backgroundImage;
  const check = async (label, fn) => {
    for (let n = 0; n < 100; n++) {
      if (fn()) return;
      await wait(40);
    }
    throw Error(label);
  };
  const staticRow = el => frame(el).startsWith('blob:') && plate(el).includes('blob:');
  const animated = el => frame(el).endsWith('/air.png') && plate(el).includes('plate-black-hole.webp');
  await check('shared static posters', () => rows().length === 48 && rows().every(staticRow));
  const first = rows()[0];
  const count = new Set(rows().map(frame)).size;
  const plates = new Set(rows().map(plate)).size;
  first.dispatchEvent(new Event('pointerenter'));
  await check('only hovered row animates', () => animated(first) && rows().slice(1).every(staticRow));
  const root = document.documentElement;
  root.setAttribute('data-game-background', '');
  await check('background', () => staticRow(first));
  root.removeAttribute('data-game-background');
  await check('resume', () => animated(first));
  first.dispatchEvent(new Event('pointerleave'));
  await check('idle', () => staticRow(first));
  first.dispatchEvent(new Event('focusin'));
  await check('keyboard', () => animated(first));
  root.setAttribute('data-window-occluded', '');
  await check('occluded', () => staticRow(first));
  return {count, plates};
}
app.whenReady().then(async () => {
  const bundle = await require(path.join(client, 'node_modules/esbuild')).build({
    stdin: {resolveDir:client,loader:'tsx',contents:`
      import {createRoot} from 'react-dom/client';
      import {AvatarWithCosmetics, NameplateBackdrop} from './src/cosmetics';
      createRoot(document.getElementById('test')).render(
        Array.from({length:48}, (_, i) => <div className="rc-member" key={i}>
          <NameplateBackdrop nameplate="black-hole-horizon" />
          <AvatarWithCosmetics avatar="" name="Local" cosmetics={{avatar_deco:'discord-air'}} />
        </div>)
      );`},
    bundle:true,write:false,jsx:'automatic',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"production"'},
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const win = new BrowserWindow({show:false,focusable:false,webPreferences:{backgroundThrottling:false}});
  await win.loadURL('http://127.0.0.1:' + server.address().port);
  await win.webContents.executeJavaScript(bundle.outputFiles[0].text);
  const result = await win.webContents.executeJavaScript('(' + test.toString() + ')()');
  assert.equal(result.count,1);
  assert.equal(result.plates,1);
  console.log('PASS: 48 members reuse one frame and one nameplate, hover, keyboard, background, resume and minimize');
  app.exit(0);
}).catch(e => { console.error(e.message); app.exit(1); });
setTimeout(() => app.exit(2), 30000);
