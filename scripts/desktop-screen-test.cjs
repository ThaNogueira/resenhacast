// Electron + local LiveKit only. No camera, microphone, desktop, game or public server.
const { app, BrowserWindow } = require('electron');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const { AccessToken } = require(path.join(root, 'server/node_modules/livekit-server-sdk/dist/index.cjs'));
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'rc-screen-')));
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
const ts = require(path.join(root, 'client/node_modules/typescript'));
const source = fs.readFileSync(path.join(root, 'client/src/screenPerformance.ts'), 'utf8');
const screenModule = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const server = require('node:http').createServer((req, res) => {
  if (req.url === '/screen.js') {
    res.setHeader('Content-Type', 'text/javascript');
    return res.end(screenModule);
  }
  if (req.url === '/lk.js') {
    res.setHeader('Content-Type','text/javascript');
    return res.end(fs.readFileSync(path.join(root,'client/node_modules/livekit-client/dist/livekit-client.umd.js')));
  }
  res.end('<!doctype html><script src="/lk.js"></script>');
});
async function run(tokens) {
  const { screenCodec } = await import('/screen.js');
  const { Room, LocalVideoTrack, Track } = LivekitClient;
  const rooms = [new Room({dynacast:true}), new Room()];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const output = document.createElement('video');
  output.autoplay = true;
  output.muted = true;
  document.body.appendChild(output);
  rooms[1].on('trackSubscribed', t => t.attach(output));
  await Promise.all(rooms.map((room,i) => room.connect('ws://127.0.0.1:7880', tokens[i])));
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  let x = 0;
  const timer = setInterval(() => {
    ctx.fillStyle = '#043';
    ctx.fillRect(0,0,1280,720);
    ctx.fillStyle = '#ffa';
    ctx.fillRect((x++ * 10) % 1280,42,200,512);
  }, 16);
  const results = [];
  for (const desktop of [false, true]) {
    const raw = canvas.captureStream(60).getVideoTracks()[0];
    const videoCodec = await screenCodec(raw, {width:1280,height:720,frameRate:60,maxBitrate:4500000},desktop);
    raw.contentHint = 'motion';
    const track = new LocalVideoTrack(raw, undefined, false);
    track.source = Track.Source.ScreenShare;
    await rooms[0].localParticipant.publishTrack(track, {
      source: track.source, videoCodec, simulcast: false, degradationPreference: 'maintain-framerate',
      screenShareEncoding: { maxBitrate: 4500000, maxFramerate: 60, priority: 'medium' },
    });
    await sleep(1000);
    const initial = output.getVideoPlaybackQuality().totalVideoFrames;
    await sleep(5000);
    const stats = await track.sender.getStats();
    for (const s of stats.values()) if (s.type === 'outbound-rtp') {
      const codec = stats.get(s.codecId);
      results.push({desktop, requested:videoCodec, negotiated:codec.mimeType, params:codec.sdpFmtpLine, fps:s.framesPerSecond,
        encoded:s.framesEncoded, ms:Math.round(1000*s.totalEncodeTime/s.framesEncoded*10)/10,
        width:s.frameWidth, height:s.frameHeight, received:output.videoWidth, played:output.getVideoPlaybackQuality().totalVideoFrames - initial});
    }
    await rooms[0].localParticipant.unpublishTrack(track);
    raw.stop();
  }
  clearInterval(timer);
  await Promise.all(rooms.map(room=>room.disconnect()));
  return results;
}
app.whenReady().then(async () => {
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const w = new BrowserWindow({show:false, webPreferences:{backgroundThrottling:false}});
  await w.loadURL('http://127.0.0.1:' + server.address().port);
  const tokens = await Promise.all(['publisher','viewer'].map(async identity=>{
    const token = new AccessToken('devkey','secret',{ identity,ttl:120 });
    token.addGrant({roomJoin:true,room:'bench-'+process.pid});
    return token.toJwt();
  }));
  const result = await w.webContents.executeJavaScript('('+run.toString()+')('+JSON.stringify(tokens)+').catch(e=>String(e))');
  console.log(JSON.stringify(result));
  assert.equal(result.length,2);
  assert(result.every(s=>s.encoded>0 && s.received>0 && s.played>0));
  app.exit(0);
}).catch(e=>{console.error(String(e));app.exit(1)});
setTimeout(()=>app.exit(2),40000);
