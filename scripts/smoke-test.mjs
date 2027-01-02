// Isolated HTTP/WebSocket integration checks, including database persistence.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(new URL('../server/package.json', import.meta.url));
const { WebSocket } = require('ws');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'resenhacast-test-'));
const dbPath = path.join(directory, 'test.sqlite');
const listener = net.createServer().listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise(resolve=>listener.close(resolve));
const base = `http://127.0.0.1:${port}`;
const sockets = [];
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
let cdnValidSig = 'sig-v1';
let cardsOffline = false;
let cartinhaSessionExpired = false;
let cartinhaAuthRequests = 0;
let cdnLoginPage = false;
const mockImage = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const readerFile = path.join(directory,'reader.json');
const readerConfig = {login:'reader', password:'fixture-only',cookie:''};
fs.writeFileSync(readerFile,JSON.stringify(readerConfig));
let proof='',playerId='site-u1',privateAlbum=false,requireTwo=false;
let externalCalls = 0, albumCalls = 0;
const mockCartinha = http.createServer(async (req, res) => {
  externalCalls++;
  if (req.url === '/backend/people/thore') albumCalls++;
  const u = new URL(req.url || '/', 'http://127.0.0.1');
  const sendJson = (code, obj, extraHeaders = {}) => {
    res.writeHead(code, { 'Content-Type': 'application/json', ...extraHeaders });
    res.end(JSON.stringify(obj));
  };
  if (u.pathname === '/backend/auth/login') {
    cartinhaAuthRequests++;
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const auth = JSON.parse(raw);
    assert.equal(auth.login, 'reader');
    assert.equal(auth.password, 'fixture-only');
    if (requireTwo) return sendJson(200, { codigo:true, ticket:'fixture' });
    cartinhaSessionExpired = false;
    return sendJson(200, {user:{nickname:'reader'}}, {'Set-Cookie':'ct_sid=fixture; HttpOnly; Path=/'});
  }
  if (u.pathname.startsWith('/backend/')) {
    if (cartinhaSessionExpired || req.headers.cookie !== 'ct_sid=fixture') return sendJson(401,{});
    if (u.pathname === '/backend/auth/cartinha-token') return sendJson(200,{token:'mock-bearer-jwt'});
    if (u.pathname === '/backend/people/thore/friends') return sendJson(200,{total:4});
    if (u.pathname === '/backend/people/thore') return sendJson(200,{user:{
      nickname:'thore', name:'Thore', id:playerId, bio:proof, apiUserId:'mock-id',
      avatarUrl:mockCartinhaBase+'/avatar.webp?verify='+cdnValidSig,
      avatarFrameUrl:mockCartinhaBase+'/frame.webp?verify='+cdnValidSig,
      coverUrl:mockCartinhaBase+'/cover.webp?verify='+cdnValidSig,
    }});
    return sendJson(404,{});
  }
  if (u.pathname.startsWith('/v1/')) {
    assert.equal(req.headers.authorization, 'Bearer mock-bearer-jwt');
    assert.equal(req.headers.cookie, undefined);
    assert.ok(!u.pathname.startsWith('/v1/me'));
    if (u.pathname === '/v1/users/'+playerId+'/cards') {
      if (privateAlbum) return sendJson(200,{private:true});
      if (cardsOffline) return sendJson(503, { error: 'unavailable' });
      const cardChuu = {
        id: 'fbdefc80-221a-478e-9ac0-d3d01387d650',
        character_id: 'char-chuu',
        character_name: 'Chuu',
        work: { id: 'loona', name: 'LOOΠΔ', slug: 'loonaverse' },
        level: 1,
        finish: 'christmas',
        foil: true,
        count: 2,
        owners: 42,
        wanters: 19,
        slot: 0,
        image: `${mockCartinhaBase}/cards/chuu-full.webp?verify=${cdnValidSig}`,
        image_thumb: `${mockCartinhaBase}/cards/chuu-thumb.webp?verify=${cdnValidSig}`,
      };
      sendJson(200, {
        wallpaper_url: mockCartinhaBase+'/wallpaper.webp?verify='+cdnValidSig,
        total: 176,
        total_pages: 4,
        summary: { total: 176, characters: 173, by_rarity: { '1': 155, '2': 9, '3': 1, evt: 11, christmas: 11 } },
        completed_works: [{ work_id: 'pr-2017', work_name: 'Power Rangers (2017)', format_slug: 'filmes', characters: 1 }],
        keychain_pages: [{
          border: { id: 'own', name: 'Cristal', overlay_url: `${mockCartinhaBase}/borders/overlay.webp?verify=${cdnValidSig}` },
          keychain: [cardChuu],
        }],
        slots: [cardChuu],
      });
      return;
    }
    if (u.pathname === '/v1/users/site-u1/collections') {
      sendJson(200, { collections: [{ id: 'col-1', name: 'Favoritas LOONA', count: 6, cover_url: `${mockCartinhaBase}/cards/chuu-thumb.webp?verify=${cdnValidSig}` }] });
      return;
    }
    if (u.pathname === '/v1/users/site-u1/wishlist') {
      sendJson(200, { used: 1, max: 10, works: [{ id: 'w1', name: 'NMIXX', format: { name: 'Música' } }], characters: [] });
      return;
    }
    if (u.pathname === '/v1/players/thore/listening') {
      sendJson(200, { enabled: true, listening: { now_playing: true, track: 'Butterfly', artist: 'LOOΠΔ', album: '[X X]', url: 'https://www.last.fm/music/LOONA' } });
      return;
    }
  }
  if (u.pathname.endsWith('.webp') || u.pathname.endsWith('.png')) {
    if (cdnLoginPage) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html>Entrar</html>');
      return;
    }
    if (u.searchParams.get('verify') !== cdnValidSig) {
      res.writeHead(403);
      res.end('expired');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': String(mockImage.length) });
    res.end(mockImage);
    return;
  }
  sendJson(404, { error: 'not_found' });
});
mockCartinha.listen(0, '127.0.0.1');
await once(mockCartinha, 'listening');
const mockCartinhaBase = `http://127.0.0.1:${mockCartinha.address().port}`;
let child;
async function start(extraEnv={}) {
  child = spawn(process.execPath,['dist/index.js'],{
    cwd:fileURLToPath(new URL('../server/',import.meta.url)),windowsHide:true,
    env:{...process.env,PORT:String(port),DATABASE_PATH:dbPath,CARTINHA_READER_FILE:readerFile,CINEMA_DIR:path.join(directory,'cinema'),CARTINHA_SITE_URL:mockCartinhaBase,CARTINHA_API_URL:mockCartinhaBase,CARTINHA_CDN_URL:mockCartinhaBase,NODE_ENV:'test',LIVEKIT_URL:'',LIVEKIT_API_KEY:'',LIVEKIT_API_SECRET:'',SSL_CERT_FILE:'',SSL_KEY_FILE:'',APP_ORIGIN:base,...extraEnv},
    stdio:['ignore','ignore','pipe']
  });
  let error=''; child.stderr.on('data',data=>{error+=data;});
  for(let attempt=0;attempt<600;attempt++) {
    if(child.exitCode!==null) throw Error(error);
    try { if((await fetch(`${base}/health`)).ok) return; } catch {}
    await delay(50);
  }
  throw Error('Startup timed out');
}
async function stop() {
  for(const ws of sockets) ws.terminate();
  if(child && child.exitCode===null) {const exit=once(child,'exit');child.kill();await exit;}
}
function client() {
  let cookie='';
  return { get cookie(){return cookie;}, async request(url,method='GET',body,expected=200,headers={}) {
    const res=await fetch(`${base}/api${url}`,{method,headers:{Cookie:cookie,'Content-Type':'application/json','X-ResenhaCast':'1',Origin:base,...headers},body:body===undefined?undefined:JSON.stringify(body)});
    const result=await res.json(); assert.equal(res.status,expected,`${method} ${url}: ${JSON.stringify(result)}`);
    if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
    return result;
  }};
}
async function wsClient(account) {
  const ws=new WebSocket(base.replace('http','ws')+'/ws',{headers:{Cookie:account.cookie,Origin:base}});sockets.push(ws);
  const queue=[];ws.on('message',raw=>queue.push(JSON.parse(raw.toString())));
  await once(ws,'open');
  return { ws, send:value=>ws.send(JSON.stringify(value)), async next(type) {
    for(let i=0;i<100;i++){const index=queue.findIndex(x=>x.type===type);if(index>=0)return queue.splice(index,1)[0];await delay(20);}
    throw Error(`Missing ${type}`);
  }};
}
try {
  const effectDir = path.join(directory, 'profile-effects');
  fs.mkdirSync(effectDir);
  const effectId = 'fx-abcdef0123456789';
  for (const ext of ['png', 'webp']) fs.writeFileSync(path.join(effectDir, effectId + '.' + ext), 'fixture');
  await start();
  assert.match(await(await fetch(base)).text(),/id="root"/);
  const owner=client(),member=client(),outsider=client(),anon=client();
  await anon.request('/servers','GET',undefined,401);
  assert.equal((await fetch(`${base}/config`)).status,401);
  const providers=await anon.request('/auth/providers');
  assert.equal(providers.google,false);
  const googleStart=await fetch(`${base}/api/auth/google`,{redirect:'manual'});
  assert.equal(googleStart.status,302);
  assert.ok((googleStart.headers.get('location')||'').includes('auth_error='));
  await anon.request('/auth/register','POST',{username:'bad',email:'bad',password:'short'},400);
  const ownerUser=(await owner.request('/auth/register','POST',{username:'owner',email:'owner@example.test',password:'testing-pass-123'},201)).user;
  const memberUser=(await member.request('/auth/register','POST',{username:'friend',email:'friend@example.test',password:'testing-pass-123'},201)).user;
  await outsider.request('/auth/register','POST',{username:'outside',email:'outside@example.test',password:'testing-pass-123'},201);
  await anon.request('/auth/register','POST',{username:'OWNER',email:'other@example.test',password:'testing-pass-123'},409);
  await anon.request('/auth/register','POST',{username:'other',email:'OWNER@example.test',password:'testing-pass-123'},409);
  await anon.request('/auth/login','POST',{login:'owner',password:'wrong'},401);
  await anon.request('/auth/login','POST',{login:'owner',password:'testing-pass-123'},403,{Origin:'https://evil.invalid'});
  await anon.request('/embeds/fxtwitter/2133370222585225415','GET',undefined,401);
  await anon.request('/embeds/instagram/DfgLisPsNtD','GET',undefined,401);
  await owner.request('/embeds/fxtwitter/not-a-status','GET',undefined,400);
  await owner.request('/embeds/instagram/not-a-reel!','GET',undefined,400);
  await owner.request('/embeds/unknown/2133370222585225415','GET',undefined,400);
  const a=await wsClient(owner),b=await wsClient(member);const {clientId}=await a.next('ready');await b.next('ready');
  const server=(await owner.request('/servers','POST',{name:"Big Pelota's Club"},201)).server;
  assert.equal((await outsider.request('/servers')).servers.length,0);
  await outsider.request(`/servers/${server.id}`,'GET',undefined,403);
  const invite=await owner.request(`/servers/${server.id}/invites`,'POST',{},201);
  await anon.request(`/invites/${invite.code}`,'GET',undefined,401);
  const invitePreview = (await member.request(`/invites/${invite.code}`)).invite;
  assert.equal(invitePreview.name,server.name);
  assert.equal(invitePreview.member_count,1);
  assert.equal(invitePreview.is_member,false);
  const ogRes=await fetch(`${base}/invite/${invite.code}`);
  assert.equal(ogRes.status,200);
  const ogHtml=await ogRes.text();
  assert.ok(ogHtml.includes('property="og:title" content="Big Pelota&#39;s Club"'));
  assert.ok(ogHtml.includes('property="og:site_name" content="ResenhaCast · Convite para servidor"'));
  assert.ok(ogHtml.includes('name="theme-color" content="#39B9EB"'));
  assert.ok(ogHtml.includes(`property="og:image" content="${base}/invite/${invite.code}/image"`));
  assert.ok(ogHtml.includes('name="twitter:card" content="summary"'));
  const ogImgRes=await fetch(`${base}/invite/${invite.code}/image`);
  assert.equal(ogImgRes.status,200);
  assert.ok(ogImgRes.headers.get('content-type')?.startsWith('image/png'));
  const ogImgBuf=Buffer.from(await ogImgRes.arrayBuffer());
  assert.equal(ogImgBuf.subarray(0,4).toString('hex'),'89504e47');
  const badOgRes=await fetch(`${base}/invite/nonexistent_invite_code`);
  assert.equal(badOgRes.status,200);
  const badOgHtml=await badOgRes.text();
  assert.ok(badOgHtml.includes('Convite inválido ou expirado'));
  assert.ok(badOgHtml.includes('name="theme-color" content="#ef4444"'));
  await member.request(`/invites/${invite.code}/accept`,'POST',{});
  await a.next('member:join');
  const detail=await owner.request(`/servers/${server.id}`);
  assert.equal(detail.members.length,2);assert.equal(detail.categories.length,2);
  const textChannel=detail.channels.find(c=>c.type==='text'),voiceChannel=detail.channels.find(c=>c.type==='voice');
  await member.request(`/servers/${server.id}/channels`,'POST',{name:'forbidden',type:'text'},403);
  await member.request(`/servers/${server.id}/invites`,'POST',{},403);
  await outsider.request(`/channels/${textChannel.id}/messages`,'GET',undefined,403);
  const message=(await owner.request(`/channels/${textChannel.id}/messages`,'POST',{content:'Mensagem de teste'},201)).message;
  assert.equal((await a.next('message:new')).message.id,message.id);
  assert.equal((await b.next('message:new')).message.id,message.id);
  const reply=(await member.request(`/channels/${textChannel.id}/messages`,'POST',{content:'Respondendo!',reply_to_id:message.id},201)).message;
  assert.equal(reply.reply_to.id,message.id);
  assert.equal((await a.next('message:new')).message.reply_to.id,message.id);
  assert.equal((await b.next('message:new')).message.id,reply.id);
  await member.request(`/messages/${message.id}/reactions`,'POST',{emoji:'🔥'});
  assert.equal((await a.next('message:react')).reactions[0].emoji,'🔥');
  await member.request(`/messages/${reply.id}`,'DELETE');
  assert.equal((await a.next('message:delete')).id,reply.id);
  assert.equal((await b.next('message:delete')).id,reply.id);
  await member.request(`/messages/${message.id}`,'PATCH',{content:'forbidden'},403);
  await member.request(`/messages/${message.id}`,'DELETE',undefined,403);
  await owner.request(`/messages/${message.id}`,'PATCH',{content:'Editada'});
  const msgCheck=await b.next('message:update');
  assert.equal(msgCheck.message.content,'Editada');
  // Populate only this isolated database to exercise pagination without throttling delays.
  const db=new DatabaseSync(dbPath);db.exec('PRAGMA foreign_keys=ON');
  const insert=db.prepare('INSERT INTO messages(channel_id,user_id,content,created_at) VALUES (?,?,?,?)');
  for(let i=0;i<60;i++)insert.run(textChannel.id,ownerUser.id,`History ${i}`,Date.now());
  const first=await member.request(`/channels/${textChannel.id}/messages`);assert.equal(first.messages.length,50);assert.ok(first.hasMore);
  const second=await member.request(`/channels/${textChannel.id}/messages?before=${first.messages[0].id}`);assert.equal(second.messages.length,11);assert.equal(second.hasMore,false);
  assert.ok(second.messages.at(-1).id<first.messages[0].id);
  assert.ok(db.prepare('SELECT password_hash FROM users WHERE id=?').get(ownerUser.id).password_hash.startsWith('scrypt$'));
  assert.equal(db.prepare('SELECT count(*) AS n FROM sessions WHERE token_hash=?').get(owner.cookie.split('=')[1]).n,0);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,18);db.close();
  // Cosmetics & 4-state presence verification
  await owner.request('/auth/me','PATCH',{display_name:'Owner',cosmetics:{avatar_deco:'invalid-hack!'}},400);
  await owner.request('/auth/me','PATCH',{display_name:'Owner',cosmetics:{avatar_deco:'discord-missing-frame'}},400);
  await owner.request('/auth/me','PATCH',{display_name:'Owner',cosmetics:{profile_effect:'discord-air'}},400);
  await owner.request('/auth/me','PATCH',{display_name:'Owner',cosmetics:{avatar_deco:'discord-air'}});
  assert.equal((await owner.request('/auth/me')).user.cosmetics.avatar_deco,'discord-air');
  await anon.request('/profile-effects/' + effectId + '.png', 'GET', undefined, 401);
  await owner.request('/profile-effects/fx-0000000000000000.png', 'GET', undefined, 404);
  await owner.request('/auth/me','PATCH',{display_name:'Owner',cosmetics:{avatar_deco:effectId}},400);
  await owner.request('/auth/me','PATCH',{display_name:'Owner',cosmetics:{profile_effect:effectId}});
  assert.equal((await owner.request('/auth/me')).user.cosmetics.profile_effect, effectId);
  for (const ext of ['png','webp']) {
    const media = await fetch(base + '/api/profile-effects/' + effectId + '.' + ext, { headers: { Cookie: owner.cookie } });
    assert.equal(media.status, 200);
    assert.match(media.headers.get('cache-control'), /private/);
    assert.equal(await media.text(), 'fixture');
  }
  const frame = await fetch(base + '/cosmetics/molduras-discord/air.png');
  assert.equal(frame.headers.get('content-type'),'image/png');
  assert.ok(Buffer.from(await frame.arrayBuffer()).includes('acTL'));
  const patchedCosm=(await owner.request('/auth/me','PATCH',{
    display_name:'Owner',
    profile_color:'#a855f7',
    cosmetics:{
      avatar_deco:'sakura',
      profile_effect:'forge:petals:#f9a8d4:#a855f7',
      nameplate:'sakura-mist',
      name_font:'cyber',
      name_effect:'neon',
      name_color_a:'#f9a8d4',
      name_color_b:'#38bdf8',
      profile_color_b:'#ec4899',
      profile_surface:'light',
    },
  })).user;
  assert.equal(patchedCosm.cosmetics.avatar_deco,'sakura');
  assert.equal(patchedCosm.cosmetics.profile_effect,'forge:petals:#f9a8d4:#a855f7');
  assert.equal(patchedCosm.cosmetics.profile_surface,'light');
  await a.next('member:update');
  await b.next('member:update');
  const profAfter=(await member.request(`/users/${ownerUser.id}/profile`)).user;
  assert.equal(profAfter.cosmetics.nameplate,'sakura-mist');
  assert.equal(profAfter.cosmetics.name_font,'cyber');
  // New collection slugs must also validate cleanly on server allowlist
  const revampCosm=(await owner.request('/auth/me','PATCH',{
    display_name:'Owner',
    cosmetics:{
      avatar_deco:'souls-ember',
      profile_effect:'black-hole-vortex',
      nameplate:'hextech-vault',
    },
  })).user;
  assert.equal(revampCosm.cosmetics.avatar_deco,'souls-ember');
  assert.equal(revampCosm.cosmetics.profile_effect,'black-hole-vortex');
  assert.equal(revampCosm.cosmetics.nameplate,'hextech-vault');
  const multiGameCosm=(await owner.request('/auth/me','PATCH',{
    display_name:'Owner',
    cosmetics:{
      avatar_deco:'elden-grace',
      profile_effect:'hollow-void-fx',
      nameplate:'nether-portal-plate',
    },
  })).user;
  assert.equal(multiGameCosm.cosmetics.avatar_deco,'elden-grace');
  assert.equal(multiGameCosm.cosmetics.profile_effect,'hollow-void-fx');
  assert.equal(multiGameCosm.cosmetics.nameplate,'nether-portal-plate');
  await owner.request('/auth/me','PATCH',{
    display_name:'Owner',
    cosmetics:{
      avatar_deco:'sakura',
      profile_effect:'forge:petals:#f9a8d4:#a855f7',
      nameplate:'sakura-mist',
      name_font:'cyber',
      name_effect:'neon',
      name_color_a:'#f9a8d4',
      name_color_b:'#38bdf8',
      profile_color_b:'#ec4899',
      profile_surface:'light',
    },
  });
  const detailCosm=await member.request(`/servers/${server.id}`);
  assert.equal(detailCosm.members.find(m=>m.id===ownerUser.id).cosmetics.avatar_deco,'sakura');
  const msgAfter=(await member.request(`/channels/${textChannel.id}/messages`)).messages.find(m=>m.user_id===ownerUser.id);
  assert.ok(msgAfter);
  assert.equal(msgAfter.cosmetics.name_effect,'neon');
  const dndSelf=(await owner.request('/auth/me/presence','PUT',{status:'dnd'})).user;
  assert.equal(dndSelf.presence_status,'dnd');
  const pDnd=await b.next('presence:update');
  assert.equal(pDnd.presence_status,'dnd');assert.equal(pDnd.online,true);
  const invSelf=(await owner.request('/auth/me/presence','PUT',{status:'invisible'})).user;
  assert.equal(invSelf.presence_status,'invisible');
  const pInv=await b.next('presence:update');
  assert.equal(pInv.online,false);assert.equal(pInv.presence_status,'offline');
  assert.equal((await member.request(`/users/${ownerUser.id}/profile`)).user.online,false);
  await owner.request('/auth/me/presence','PUT',{status:'online'});
  const pOn=await b.next('presence:update');
  assert.equal(pOn.online,true);assert.equal(pOn.presence_status,'online');
  // Game Rich Presence verification (icon cache, realtime WS broadcast, invisible privacy, clear)
  const miniPng='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAALElEQVR42u3OMQEAAAgDoJfc6Bpjg4M0kS6BAAAAAAAAAAAAAAAAAAAA4G8BD6AAAZ7b7Y0AAAAASUVORK5CYII=';
  const startedGameAt=Date.now()-29*60_000-43_000;
  assert.ok(clientId);
  await owner.request('/auth/me/activity','PUT',{activity:{name:'Sem conexão'}},409);
  await member.request('/auth/me/activity','PUT',{clientId,activity:{name:'Outra conta'}},409);
  const setActRes=await owner.request('/auth/me/activity','PUT',{clientId,
    activity:{name:'Call of Duty®: Modern Warfare III',details:'Kill Confirmed',startedAt:startedGameAt,steamAppId:'1938090',extraCount:1},
    iconDataUrl:miniPng,
  });
  assert.equal(setActRes.activity.name,'Call of Duty®: Modern Warfare III');
  assert.equal(setActRes.activity.steamAppId,'1938090');
  assert.equal(setActRes.activity.extraCount,1);
  assert.match(setActRes.activity.iconUrl,/^\/api\/activity-icon\/[a-f0-9]{24}$/);
  const pGame=await b.next('presence:update');
  assert.equal(pGame.activity.name,'Call of Duty®: Modern Warfare III');
  await anon.request(setActRes.activity.iconUrl.replace(/^\/api/,''),'GET',undefined,401);
  const iconStatus=async account=>(await fetch(base+setActRes.activity.iconUrl,{headers:{Cookie:account.cookie}})).status;
  assert.equal(await iconStatus(outsider),404);
  const iconFetch=await fetch(`${base}${setActRes.activity.iconUrl}`,{headers:{Cookie:member.cookie}});
  assert.equal(iconFetch.status,200);
  assert.equal(iconFetch.headers.get('content-type'),'image/png');
  assert.equal((await member.request(`/users/${ownerUser.id}/profile`)).user.activity.name,'Call of Duty®: Modern Warfare III');
  assert.equal((await member.request(`/servers/${server.id}`)).members.find(m=>m.id===ownerUser.id).activity.name,'Call of Duty®: Modern Warfare III');
  // Invisible mode must hide game activity publicly while keeping self state recoverable
  await owner.request('/auth/me/presence','PUT',{status:'invisible'});
  const pGameInv=await b.next('presence:update');
  assert.equal(pGameInv.online,false);
  assert.equal(pGameInv.activity,null);
  assert.equal(await iconStatus(member),404);
  assert.equal((await owner.request('/auth/me')).user.activity.startedAt,startedGameAt);
  assert.equal((await member.request(`/users/${ownerUser.id}/profile`)).user.activity,null);
  await owner.request('/auth/me/presence','PUT',{status:'online'});
  const pGameBack=await b.next('presence:update');
  assert.equal(pGameBack.online,true);
  assert.equal(pGameBack.activity.name,'Call of Duty®: Modern Warfare III');
  const gameProfile=(await member.request('/channels/'+textChannel.id+'/messages','POST',{content:'/perfil owner'},201)).message;
  assert.equal('activity' in JSON.parse(gameProfile.content).target,false);
  assert.equal((await b.next('message:new')).message.id,gameProfile.id);
  await member.request('/messages/'+gameProfile.id,'DELETE');
  assert.equal((await b.next('message:delete')).id,gameProfile.id);
  const otherWindow=await wsClient(owner);
  const otherId=(await otherWindow.next('ready')).clientId;
  assert.equal((await b.next('presence:update')).activity.startedAt,startedGameAt);
  await owner.request('/auth/me/activity','PUT',{clientId:otherId,activity:{name:'Segundo jogo'}});
  assert.equal((await b.next('presence:update')).activity.name,'Segundo jogo');
  otherWindow.ws.close();
  assert.equal((await b.next('presence:update')).activity.startedAt,startedGameAt);
  await owner.request('/auth/me/activity','PUT',{clientId:otherId,activity:null},409);
  await owner.request('/auth/me/activity','PUT',{clientId,activity:null});
  const pGameCleared=await b.next('presence:update');
  assert.equal(pGameCleared.activity,null);
  assert.equal(await iconStatus(member),404);
  console.log('PASS: game activity, privacy, icon access, transient ResenX and multi-window reconnect');
  const snapshot=path.join(directory,'snapshot.sqlite');
  execFileSync(process.execPath,['dist/backup.js',snapshot],{cwd:fileURLToPath(new URL('../server/',import.meta.url)),env:{...process.env,DATABASE_PATH:dbPath},windowsHide:true,stdio:'pipe'});
  const restored=new DatabaseSync(snapshot,{readOnly:true});
  assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.equal(restored.prepare('SELECT count(*) AS n FROM messages').get().n,61);
  assert.equal(restored.prepare("SELECT count(*) AS n FROM users WHERE id NOT LIKE 'bot:%'").get().n,3);
  restored.close();
  await owner.request(`/messages/${message.id}`,'DELETE');assert.equal((await b.next('message:delete')).id,message.id);
  const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');
  async function upload(account,bytes,name,expected=201) {
    const response=await fetch(`${base}/api/channels/${textChannel.id}/attachments?name=${encodeURIComponent(name)}&caption=GIF`,{method:'POST',headers:{Cookie:account.cookie,Origin:base,'X-ResenhaCast':'1','Content-Type':'application/octet-stream'},body:bytes});
    const value=await response.json();assert.equal(response.status,expected,JSON.stringify(value));return value.message;
  }
  // Pin & unpin check in channel
  const pinMsg=await member.request(`/channels/${textChannel.id}/messages`,'POST',{content:'Mensagem importante para fixar'},201);
  await b.next('message:new');
  await member.request(`/channels/${textChannel.id}/pins/${pinMsg.message.id}`,'POST',{},201);
  await b.next('pins:update');
  const pinsList=await owner.request(`/channels/${textChannel.id}/pins`);
  assert.equal(pinsList.pins.length,1);
  assert.equal(pinsList.pins[0].id,pinMsg.message.id);
  await member.request(`/channels/${textChannel.id}/pins/${pinMsg.message.id}`,'DELETE');
  await b.next('pins:update');
  assert.equal((await owner.request(`/channels/${textChannel.id}/pins`)).pins.length,0);
  await member.request(`/messages/${pinMsg.message.id}`,'DELETE');
  await b.next('message:delete');
  await upload(outsider,gif,'no.gif',403);
  const media=await upload(owner,gif,'reaction.gif');
  assert.equal(media.attachment_mime,'image/gif');
  assert.equal((await b.next('message:new')).message.attachment_id,media.attachment_id);
  const spoilerRes=await fetch(`${base}/api/channels/${textChannel.id}/attachments?name=spoiler.gif&caption=SP&spoiler=1`,{method:'POST',headers:{Cookie:owner.cookie,Origin:base,'X-ResenhaCast':'1','Content-Type':'application/octet-stream'},body:gif});
  const spoilerPayload=await spoilerRes.json();assert.equal(spoilerRes.status,201);assert.equal(spoilerPayload.message.attachment_spoiler,1);
  assert.equal((await b.next('message:new')).message.attachment_id,spoilerPayload.message.attachment_id);
  await owner.request(`/messages/${spoilerPayload.message.id}`,'DELETE');
  assert.equal((await b.next('message:delete')).id,spoilerPayload.message.id);
  const mediaURL=`${base}/api/attachments/${media.attachment_id}`;
  assert.equal((await fetch(mediaURL)).status,401);
  assert.equal((await fetch(mediaURL,{headers:{Cookie:outsider.cookie}})).status,403);
  const accessible=await fetch(mediaURL,{headers:{Cookie:member.cookie}});
  assert.equal(accessible.headers.get('content-type'),'image/gif');
  assert.deepEqual(Buffer.from(await accessible.arrayBuffer()),gif);
  const partial=await fetch(mediaURL,{headers:{Cookie:member.cookie,Range:'bytes=0-5'}});assert.equal(partial.status,206);
  assert.equal((await partial.arrayBuffer()).byteLength,6);
  // Uploaded channel GIF should also be indexed in ResenhaCast GIF library
  const resenhaGifs=await member.request('/gifs/search?source=resenha&q=reaction');
  assert.ok(resenhaGifs.items.length>=1);
  const unsafe=await upload(owner,Buffer.from('<svg onload="alert(1)"></svg>'),'script.svg');
  assert.equal(unsafe.attachment_mime,'application/octet-stream');
  const download=await fetch(`${base}/api/attachments/${unsafe.attachment_id}`,{headers:{Cookie:owner.cookie}});
  assert.match(download.headers.get('content-disposition'),/^attachment/);
  await owner.request(`/messages/${media.id}`,'PATCH',{content:''});
  await owner.request(`/messages/${media.id}`,'DELETE');
  await owner.request(`/messages/${unsafe.id}`,'DELETE');
  assert.equal((await fetch(mediaURL,{headers:{Cookie:member.cookie}})).status,404);
  assert.equal(fs.existsSync(path.join(directory,'uploads',media.attachment_id)),false);
  assert.equal(fs.existsSync(path.join(directory,'uploads',unsafe.attachment_id)),false);
  const tooLarge=await fetch(`${base}/api/channels/${textChannel.id}/attachments?name=large.bin`,{method:'POST',headers:{Cookie:owner.cookie,Origin:base,'X-ResenhaCast':'1','Content-Type':'application/octet-stream'},body:Buffer.alloc(25*1024*1024+1)});
  assert.equal(tooLarge.status,413);
  a.send(null);assert.match((await a.next('error')).message,/inválida/);
  a.send({type:'voice:join',channelId:voiceChannel.id});assert.match((await a.next('error')).message,/mídia não configurado/);
  const category=(await owner.request(`/servers/${server.id}/categories`,'POST',{name:'JOGOS'},201)).category;
  await owner.request(`/categories/${category.id}`,'PATCH',{name:'JOGOS RENOMEADO'});
  const extra=await owner.request(`/servers/${server.id}/channels`,'POST',{name:'memes',type:'text',category_id:category.id},201);
  await owner.request(`/channels/${extra.id}`,'PATCH',{name:'memes-renamed'});
  await owner.request(`/channels/${extra.id}`,'DELETE');
  await owner.request(`/categories/${category.id}`,'DELETE');
  const longBio='Bio estendida de teste '.repeat(10).trim();
  const updatedMe=await owner.request('/auth/me','PATCH',{display_name:'Owner Test',avatar:'',bio:longBio,custom_status:'Online test',banner:'preset:crimson',pronouns:'ele/dele',profile_color:'#ef4444',profile_tag:'RES'});
  assert.equal(updatedMe.user.banner,'preset:crimson');assert.equal(updatedMe.user.pronouns,'ele/dele');assert.equal(updatedMe.user.profile_tag,'RES');
  await outsider.request(`/users/${ownerUser.id}/profile`,'GET',undefined,403);
  const memberView=await member.request(`/users/${ownerUser.id}/profile`);
  assert.equal(memberView.user.profile_color,'#ef4444');assert.equal(memberView.mutual_servers.length,1);assert.ok(memberView.user.created_at>0);
  await member.request(`/users/${ownerUser.id}/note`,'PUT',{note:'Nota secreta do amigo'});
  assert.equal((await member.request(`/users/${ownerUser.id}/profile`)).note,'Nota secreta do amigo');
  assert.equal((await owner.request(`/users/${ownerUser.id}/profile`)).note,'');
  await owner.request('/friends/request','POST',{username:'friend'},201);
  await b.next('friend:update');
  assert.equal((await member.request('/friends')).incoming.length,1);
  await member.request(`/friends/${ownerUser.id}/accept`,'POST',{});
  await a.next('friend:update');
  const profileAfterFriend=await member.request(`/users/${ownerUser.id}/profile`);
  assert.equal(profileAfterFriend.relationship.status,'friends');assert.ok(profileAfterFriend.relationship.friends_since>0);
  await outsider.request('/dms','POST',{userId:ownerUser.id},403);
  const thread=(await owner.request('/dms','POST',{userId:memberUser.id})).thread;
  const dmMsg=(await owner.request(`/dms/${thread.id}/messages`,'POST',{content:'Salve na DM!'},201)).message;
  assert.equal((await b.next('dm:new')).message.id,dmMsg.id);
  const dmReply=(await member.request(`/dms/${thread.id}/messages`,'POST',{content:'Respondendo DM',reply_to_id:dmMsg.id},201)).message;
  assert.equal(dmReply.reply_to.id,dmMsg.id);
  await a.next('dm:new');
  await member.request(`/dm/messages/${dmMsg.id}/reactions`,'POST',{emoji:'🔥'});
  assert.equal((await a.next('dm:react')).reactions[0].emoji,'🔥');
  await owner.request(`/dm/messages/${dmMsg.id}`,'PATCH',{content:'DM editada'});
  assert.equal((await b.next('dm:update')).message.content,'DM editada');
  const dmUploadRes=await fetch(`${base}/api/dms/${thread.id}/attachments?name=dm.gif&caption=DMGIF`,{method:'POST',headers:{Cookie:owner.cookie,Origin:base,'X-ResenhaCast':'1','Content-Type':'application/octet-stream'},body:gif});
  assert.equal(dmUploadRes.status,201);
  const dmMedia=(await dmUploadRes.json()).message;
  await b.next('dm:new');
  assert.equal((await fetch(`${base}/api/dm/attachments/${dmMedia.attachment_id}`,{headers:{Cookie:outsider.cookie}})).status,403);
  assert.equal((await fetch(`${base}/api/dm/attachments/${dmMedia.attachment_id}`,{headers:{Cookie:member.cookie}})).status,200);
  await owner.request(`/dm/messages/${dmMedia.id}`,'DELETE');
  await b.next('dm:delete');
  assert.equal(fs.existsSync(path.join(directory,'uploads',dmMedia.attachment_id)),false);
  await owner.request(`/dms/${thread.id}`,'DELETE');
  assert.equal((await owner.request('/dms')).threads.length,0);
  await member.request(`/dms/${thread.id}/messages`,'POST',{content:'Reaparecendo DM'},201);
  await a.next('dm:new');
  assert.equal((await owner.request('/dms')).threads.length,1);
  await owner.request(`/users/${memberUser.id}/block`,'POST',{});
  await member.request(`/dms/${thread.id}/messages`,'POST',{content:'Bloqueado'},403);
  await owner.request(`/users/${memberUser.id}/block`,'DELETE');

  // --- Migration 6: Expressions (Emojis, Stickers, Soundboard), GIFs, Animated Avatar/Banner, Roles, Bans, Audit ---
  const emojiRes=await fetch(`${base}/api/servers/${server.id}/emojis?name=risada_top`,{method:'POST',headers:{Cookie:member.cookie,Origin:base,'X-ResenhaCast':'1','Content-Type':'application/octet-stream'},body:gif});
  assert.equal(emojiRes.status,201);
  const createdEmoji=(await emojiRes.json()).emoji;
  assert.equal(createdEmoji.animated,true);
  await member.request(`/servers/${server.id}/emojis/${createdEmoji.id}`,'PATCH',{name:'risada_v2'});
  const stickerRes=await fetch(`${base}/api/servers/${server.id}/stickers?name=FiguTop&tags=meme`,{method:'POST',headers:{Cookie:owner.cookie,Origin:base,'X-ResenhaCast':'1','Content-Type':'application/octet-stream'},body:gif});
  assert.equal(stickerRes.status,201);
  const createdSticker=(await stickerRes.json()).sticker;
  const wav=Buffer.from('UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=','base64');
  const soundRes=await fetch(`${base}/api/servers/${server.id}/sounds?name=Buzina&emoji=${encodeURIComponent('📣')}&volume=0.8`,{method:'POST',headers:{Cookie:owner.cookie,Origin:base,'X-ResenhaCast':'1','Content-Type':'application/octet-stream'},body:wav});
  assert.equal(soundRes.status,201);
  const createdSound=(await soundRes.json()).sound;
  const exprs=await member.request('/expressions');
  assert.equal(exprs.emojis.length,1);
  assert.equal(exprs.stickers.length,1);
  assert.equal(exprs.sounds.length,1);
  // Custom emoji reaction (>16 chars)
  const msgForCustomRx=(await owner.request(`/channels/${textChannel.id}/messages`,'POST',{content:`<:${createdEmoji.name}:${createdEmoji.id}>`},201)).message;
  await member.request(`/messages/${msgForCustomRx.id}/reactions`,'POST',{emoji:`ce:${createdEmoji.id}:risada_v2`});
  // GIF upload + favorite toggle
  const gifUpRes=await fetch(`${base}/api/gifs/upload?title=MeuGif&tags=teste`,{method:'POST',headers:{Cookie:member.cookie,Origin:base,'X-ResenhaCast':'1','Content-Type':'application/octet-stream'},body:gif});
  assert.equal(gifUpRes.status,201);
  const uploadedGif=(await gifUpRes.json()).gif;
  const favOn=await member.request('/gifs/favorites','POST',{key:uploadedGif.key,title:uploadedGif.title,url:uploadedGif.url,preview_url:uploadedGif.url,source:'resenha'},201);
  assert.equal(favOn.favorited,true);
  assert.equal((await member.request('/gifs/favorites')).items.length,1);
  // Animated GIF avatar & banner upload
  const avGifRes=await fetch(`${base}/api/auth/me/media?kind=avatar`,{method:'POST',headers:{Cookie:owner.cookie,Origin:base,'X-ResenhaCast':'1','Content-Type':'application/octet-stream'},body:gif});
  assert.equal(avGifRes.status,201);
  const avUrl=(await avGifRes.json()).url;
  const bnGifRes=await fetch(`${base}/api/auth/me/media?kind=banner`,{method:'POST',headers:{Cookie:owner.cookie,Origin:base,'X-ResenhaCast':'1','Content-Type':'application/octet-stream'},body:gif});
  assert.equal(bnGifRes.status,201);
  const bnUrl=(await bnGifRes.json()).url;
  const savedAnimated=await owner.request('/auth/me','PATCH',{display_name:'Owner Test',avatar:avUrl,banner:bnUrl});
  assert.equal(savedAnimated.user.avatar,avUrl);
  assert.equal(savedAnimated.user.banner,bnUrl);
  // Server profile, tag, rules, roles & permissions
  await owner.request(`/servers/${server.id}`,'PATCH',{description:'Servidor da resenha',traits:['Jogos','Música'],rules:['Respeitar geral'],tag_text:'RSN',tag_icon:'⚡',tag_color:'#38bdf8',allow_member_expressions:true});
  const tagSet=await owner.request('/auth/me/server-tag','PUT',{server_id:server.id});assert.equal(tagSet.user.server_tag.text,'RSN');
  assert.equal((await owner.request('/auth/me')).user.server_tag.server_id,server.id);
  assert.equal((await owner.request('/auth/me/server-tag','PUT',{server_id:null})).user.server_tag,null);
  await owner.request('/auth/me/server-tag','PUT',{server_id:server.id});
  const modRole=(await owner.request(`/servers/${server.id}/roles`,'POST',{name:'Moderador',color:'#22c55e',hoist:true,permissions:4|64},201)).role;
  await owner.request(`/servers/${server.id}/members/${memberUser.id}/roles`,'PUT',{roleIds:[modRole.id]});
  // Mentions resolution over WebSocket (@user, <@&roleId>, @everyone, @here, ignoring code)
  async function nextMessageEvent(ws, expectedId) {
    for (let i = 0; i < 10; i++) {
      const ev = await ws.next('message:new');
      if (ev.message?.id === expectedId) return ev;
    }
    throw Error(`Missing message:new for id ${expectedId}`);
  }
  const mUser=(await owner.request(`/channels/${textChannel.id}/messages`,'POST',{content:'E aí @friend, bora jogar!'},201)).message;
  const evUser=await nextMessageEvent(b,mUser.id);
  assert.equal(evUser.mentions.everyone,false);
  assert.ok(evUser.mentions.userIds.includes(memberUser.id));
  assert.equal(evUser.mentions.userIds.includes(ownerUser.id),false);
  const mRole=(await owner.request(`/channels/${textChannel.id}/messages`,'POST',{content:`Atenção <@&${modRole.id}>`},201)).message;
  const evRole=await nextMessageEvent(b,mRole.id);
  assert.ok(evRole.mentions.roleIds.includes(modRole.id));
  assert.ok(evRole.mentions.userIds.includes(memberUser.id));
  const mAll=(await owner.request(`/channels/${textChannel.id}/messages`,'POST',{content:'Chamando @everyone para a call'},201)).message;
  const evAll=await nextMessageEvent(b,mAll.id);
  assert.equal(evAll.mentions.everyone,true);
  assert.ok(evAll.mentions.userIds.includes(memberUser.id));
  const mHere=(await owner.request(`/channels/${textChannel.id}/messages`,'POST',{content:'Quem está @here agora?'},201)).message;
  const evHere=await nextMessageEvent(b,mHere.id);
  assert.equal(evHere.mentions.here,true);
  assert.ok(evHere.mentions.userIds.includes(memberUser.id));
  const mCode=(await owner.request(`/channels/${textChannel.id}/messages`,'POST',{content:'Exemplo em código: `@everyone` e `@friend`'},201)).message;
  const evCode=await nextMessageEvent(b,mCode.id);
  assert.equal(evCode.mentions.everyone,false);
  assert.equal(evCode.mentions.userIds.length,0);
  // Now member has MANAGE_CHANNELS (4), so creating a channel succeeds!
  const modChan=await member.request(`/servers/${server.id}/channels`,'POST',{name:'canal-do-mod',type:'text'},201);
  await member.request(`/channels/${modChan.id}`,'DELETE');
  // Audit logs exist
  const audit=await owner.request(`/servers/${server.id}/audit-logs`);
  assert.ok(audit.logs.length>=5);
  // Ban outsider after joining and verify banned user cannot rejoin via invite
  const outsiderInvite=await owner.request(`/servers/${server.id}/invites`,'POST',{},201);
  await outsider.request(`/invites/${outsiderInvite.code}/accept`,'POST',{});
  await owner.request(`/servers/${server.id}/bans`,'POST',{userId:(await outsider.request('/auth/me')).user.id,reason:'Spam teste'},201);
  await outsider.request(`/invites/${outsiderInvite.code}/accept`,'POST',{},403);
  assert.equal((await owner.request(`/servers/${server.id}/bans`)).bans.length,1);
  await owner.request(`/servers/${server.id}/bans/${(await outsider.request('/auth/me')).user.id}`,'DELETE');
  assert.equal((await owner.request(`/servers/${server.id}/bans`)).bans.length,0);
  // Cleanup created expressions
  await owner.request(`/servers/${server.id}/emojis/${createdEmoji.id}`,'DELETE');
  await owner.request(`/servers/${server.id}/stickers/${createdSticker.id}`,'DELETE');
  await owner.request(`/servers/${server.id}/sounds/${createdSound.id}`,'DELETE');

  await stop();
  // Restart with a pending removal, an expired transfer and a resumable upload.
  const pendingDb = new DatabaseSync(dbPath);
  const fixture = pendingDb.prepare('INSERT INTO cinema_videos(id,channel_id,owner,title,fingerprint,size,updated,status) VALUES(?,?,?,?,?,?,?,?)');
  const cinemaPath = id => path.join(directory, 'cinema', id);
  for (const id of ['pending','expired','recent']) {
    fixture.run(id, voiceChannel.id, ownerUser.id, id, id, 42,
      id === 'expired' ? 1 : Date.now(), id === 'pending' ? 'deleting' : 'upload');
    fs.mkdirSync(cinemaPath(id), { recursive: true });
    fs.writeFileSync(path.join(cinemaPath(id), 'source'), 'test');
  }
  pendingDb.close();
  await start({ LIVEKIT_URL: 'ws://127.0.0.1:7880', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'local-test-secret-key-minimum-32-chars' });
  const checkDb = new DatabaseSync(dbPath, {readOnly:true});
  const remaining = () => checkDb.prepare('SELECT id FROM cinema_videos ORDER BY id').all().map(row=>row.id);
  for (let i = 0; i < 100 && remaining().length > 1; i++) await delay(50);
  assert.deepEqual(remaining(), ['recent']);
  checkDb.close();
  assert(!fs.existsSync(cinemaPath('pending')) && !fs.existsSync(cinemaPath('expired')));
  assert(fs.existsSync(path.join(cinemaPath('recent'), 'source')));
  console.log('PASS: pending and expired cinema cleanup on restart, recent upload preserved');

  // Cineminha collective queue & administrator vs video starter permissions
  {
    const qDb = new DatabaseSync(dbPath);
    const ins = qDb.prepare(
      "INSERT INTO cinema_videos(id,channel_id,owner,title,fingerprint,size,received,updated,status,duration,width,height,original) VALUES(?,?,?,?,?,?,?,?, 'ready', ?, 1280, 720, 'video/mp4')"
    );
    for (const [id, title] of [['qvid1', 'Primeiro Filme'], ['qvid2', 'Segundo Filme'], ['qvid3', 'Terceiro Filme']]) {
      ins.run(id, voiceChannel.id, ownerUser.id, title, id, 128, 128, Date.now(), 120);
      fs.mkdirSync(cinemaPath(id), { recursive: true });
      fs.writeFileSync(path.join(cinemaPath(id), 'original'), Buffer.alloc(128));
    }
    qDb.close();

    const a2 = await wsClient(owner);
    await a2.next('ready');
    const b2 = await wsClient(member);
    await b2.next('ready');

    // Server members outside the voice call can browse library, manage folders, check magnet & search YouTube,
    // while outsiders remain blocked (403) and playback control still requires being in the voice channel (403).
    await outsider.request(`/cinema/${voiceChannel.id}`, 'GET', undefined, 403);
    await outsider.request(`/cinema/${voiceChannel.id}/magnet`, 'GET', undefined, 403);
    const outLib = await member.request(`/cinema/${voiceChannel.id}`);
    assert.equal(outLib.videos.length >= 3, true);
    const outMag = await member.request(`/cinema/${voiceChannel.id}/magnet`);
    assert.ok(Array.isArray(outMag.cached));
    const outFolder = await owner.request(`/cinema/${voiceChannel.id}/folders`, 'POST', { name: 'Fora da Call' });
    assert.ok(outFolder.id);
    await owner.request(`/cinema/${voiceChannel.id}/folders/${outFolder.id}`, 'DELETE');
    await member.request(`/cinema/${voiceChannel.id}/control`, 'POST', { command: 'start', id: 'qvid1', position: 0 }, 403);
    await member.request(`/cinema/${voiceChannel.id}/queue`, 'POST', { sourceType: 'library', videoId: 'qvid1' }, 403);

    a2.send({ type: 'voice:join', channelId: voiceChannel.id });
    b2.send({ type: 'voice:join', channelId: voiceChannel.id });
    await a2.next('voice:joined');
    await b2.next('voice:joined');

    const libOwner = await owner.request(`/cinema/${voiceChannel.id}`);
    const libMember = await member.request(`/cinema/${voiceChannel.id}`);
    assert.equal(libOwner.isAdmin, true);
    assert.equal(libMember.isAdmin, false);
    assert.deepEqual(libOwner.queue, []);

    // Member starts qvid1 -> member controls own video, admin (owner) also controls all
    const stMember = await member.request(`/cinema/${voiceChannel.id}/control`, 'POST', { command: 'start', id: 'qvid1', position: 0 });
    assert.equal(stMember.session.starterId, memberUser.id);
    await member.request(`/cinema/${voiceChannel.id}/control`, 'POST', { command: 'pause', id: 'qvid1', version: stMember.session.version });
    await owner.request(`/cinema/${voiceChannel.id}/control`, 'POST', { command: 'play', id: 'qvid1', version: (await owner.request(`/cinema/${voiceChannel.id}/state`)).session.version });

    // Admin (owner) starts qvid2 -> regular member is denied pause/seek/stop (403)
    const stOwner = await owner.request(`/cinema/${voiceChannel.id}/control`, 'POST', { command: 'start', id: 'qvid2', position: 0 });
    assert.equal(stOwner.session.starterId, ownerUser.id);
    await member.request(`/cinema/${voiceChannel.id}/control`, 'POST', { command: 'pause', id: 'qvid2', version: stOwner.session.version }, 403);
    await member.request(`/cinema/${voiceChannel.id}/control`, 'POST', { command: 'seek', id: 'qvid2', position: 20, version: stOwner.session.version }, 403);
    await member.request(`/cinema/${voiceChannel.id}/control`, 'POST', { command: 'stop', id: 'qvid2', version: stOwner.session.version }, 403);

    // Anyone in call can add videos (or valid magnet links) to queue
    const q1 = await member.request(`/cinema/${voiceChannel.id}/queue`, 'POST', { sourceType: 'library', videoId: 'qvid1' }, 201);
    const q2 = await member.request(`/cinema/${voiceChannel.id}/queue`, 'POST', { sourceType: 'library', videoId: 'qvid3' }, 201);
    assert.equal(q2.queue.length, 2);
    assert.equal(q2.queue[0].addedById, memberUser.id);
    const qid1 = q1.queue[0].qid;
    const qid3 = q2.queue[1].qid;

    // Non-admin cannot reorder, jump ahead, remove from queue or skip next
    await member.request(`/cinema/${voiceChannel.id}/queue/reorder`, 'PATCH', { qid: qid3, toIndex: 0 }, 403);
    await member.request(`/cinema/${voiceChannel.id}/queue/${qid3}/play`, 'POST', {}, 403);
    await member.request(`/cinema/${voiceChannel.id}/queue/${qid1}`, 'DELETE', undefined, 403);
    await member.request(`/cinema/${voiceChannel.id}/queue/next`, 'POST', {}, 403);

    // Admin can reorder, remove, jump ahead ("passar na frente") and skip
    const reordered = await owner.request(`/cinema/${voiceChannel.id}/queue/reorder`, 'PATCH', { qid: qid3, toIndex: 0 });
    assert.deepEqual(reordered.queue.map(x => x.qid), [qid3, qid1]);
    const deleted = await owner.request(`/cinema/${voiceChannel.id}/queue/${qid1}`, 'DELETE');
    assert.equal(deleted.queue.length, 1);
    await member.request(`/cinema/${voiceChannel.id}/queue`, 'POST', { sourceType: 'library', videoId: 'qvid1' }, 201);
    const jumped = await owner.request(`/cinema/${voiceChannel.id}/queue/${qid3}/play`, 'POST', {});
    assert.equal(jumped.session.id, 'qvid3');
    assert.equal(jumped.session.starterId, memberUser.id);
    assert.equal(jumped.queue.length, 1);
    // Original queuer (member) controls playback of qvid3 once it starts!
    await member.request(`/cinema/${voiceChannel.id}/control`, 'POST', { command: 'pause', id: 'qvid3', version: jumped.session.version });
    // Admin advances to next queued video (qvid1), tests YouTube queueing/start and radioChannels in server detail
    const nextRes = await owner.request(`/cinema/${voiceChannel.id}/queue/next`, 'POST', {});
    assert.equal(nextRes.session.id, 'qvid1');
    assert.equal(nextRes.queue.length, 0);
    const ytQueued = await member.request(`/cinema/${voiceChannel.id}/queue`, 'POST', { sourceType: 'youtube', youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ', title: 'YouTube Smoke' }, 201);
    assert.equal(ytQueued.queue.length, 1);
    assert.equal(ytQueued.queue[0].youtubeId, 'dQw4w9WgXcQ');
    const ytSearch = await member.request(`/cinema/${voiceChannel.id}/youtube/search?q=${encodeURIComponent('https://youtu.be/dQw4w9WgXcQ')}`);
    assert.ok(Array.isArray(ytSearch.items) && ytSearch.items.length >= 1 && ytSearch.items[0].videoId === 'dQw4w9WgXcQ');
    const ytStarted = await owner.request(`/cinema/${voiceChannel.id}/control`, 'POST', { command: 'start-youtube', youtubeUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', title: 'BBB YouTube' });
    assert.equal(ytStarted.session.id, 'yt:aqz-KE-bpKQ');
    assert.equal(ytStarted.session.sourceType, 'youtube');
    await owner.request(`/cinema/${voiceChannel.id}/control`, 'POST', { command: 'stop', id: 'yt:aqz-KE-bpKQ', version: ytStarted.session.version });

    a2.send({ type: 'radio:set', stationName: 'Radio Teste', streamUrl: 'https://stream.example.test/radio.mp3' });
    await b2.next('radio:update');
    const srvDetailWithRadio = await owner.request(`/servers/${server.id}`);
    assert.equal(srvDetailWithRadio.radioChannels.length, 1);
    assert.equal(srvDetailWithRadio.radioChannels[0].stationName, 'Radio Teste');
    a2.send({ type: 'radio:set', streamUrl: '' });
    await b2.next('radio:update');
    // Start a permanent server download while in call, then disconnect everyone from voice:
    // the background download MUST survive room emptying and remain readable/cancelable outside the call!
    const permStart = await owner.request(`/cinema/${voiceChannel.id}/magnet/start`, 'POST', {
      uri: 'magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=SmokeTestPermanent',
      storageMode: 'permanent',
    });
    assert.equal(permStart.magnet.storageMode, 'permanent');
    a2.ws.terminate();
    b2.ws.terminate();
    await delay(250);
    const afterLeaveMag = await member.request(`/cinema/${voiceChannel.id}/magnet`);
    assert.ok(afterLeaveMag.magnet, 'permanent download must survive voice channel becoming empty');
    assert.equal(afterLeaveMag.magnet.storageMode, 'permanent');
    assert.equal(afterLeaveMag.magnet.infoHash, '0123456789abcdef0123456789abcdef01234567');
    await owner.request(`/cinema/${voiceChannel.id}/magnet/stop`, 'POST', {});
    const afterStopMag = await member.request(`/cinema/${voiceChannel.id}/magnet`);
    assert.equal(afterStopMag.magnet, null);
    console.log('PASS: cineminha collective queue, YouTube source, admin/starter permissions, outside-call access & background download persistence');
    await anon.request('/radio/stations?category=destaques', 'GET', undefined, 401);
    const radioTop = await owner.request('/radio/stations?category=destaques&limit=24');
    assert.ok(Array.isArray(radioTop.stations) && radioTop.stations.length >= 6);
    for (const st of radioTop.stations) {
      assert.ok(typeof st.url === 'string' && st.url.startsWith('https://'), `Expected https stream url, got ${st.url}`);
    }
    const radioBr = await owner.request('/radio/stations?category=brasil&country=BR&limit=24');
    assert.ok(Array.isArray(radioBr.stations) && radioBr.stations.length >= 4);
    console.log('PASS: /api/radio/stations multi-API directory and HTTPS enforcement');

    // Only the dedicated reader authenticates. Viewers and linked accounts never send credentials.
    function ageSnapshot(minutes) {
      const db = new DatabaseSync(dbPath);
      db.prepare('UPDATE cartinha_cache SET synced_at=? WHERE nickname=?').run(Date.now()-minutes*60_000,'thore');
      db.close();
    }
    const root = '/connections/cartinha';
    const player = '/users/' + ownerUser.id + '/profile';
    await anon.request(root,'GET',undefined,401);
    for (const legacy of ['/login','/login/2fa','/cookie']) await owner.request(root+legacy,'POST',{},404);
    const claim = {nickname:'@Thore'};
    await owner.request(root+'/challenge','POST',{nickname:'../me'},400);
    const challenge = await owner.request(root+'/challenge','POST',claim);
    assert.equal(cartinhaAuthRequests,1);
    await member.request(root+'/verify','POST',claim,400);
    await owner.request(root+'/verify','POST',claim,409);
    proof = 'bio ' + challenge.code;
    const linked = await owner.request(root+'/verify','POST',claim);
    assert.ok(!JSON.stringify(linked).includes(challenge.code));
    assert.equal(linked.connected,true);
    await owner.request(root+'/verify','POST',claim,400);
    assert.equal((await member.request(root)).connected,false);
    const {cartinha: profile} = await member.request(player+'?cartinha=open');
    assert.equal(profile.stats.totalCards,176);
    assert.equal(profile.listening.track,'Butterfly');
    assert.equal(profile.keychainPages[0].cards[0].name,'Chuu');
    const img = profile.keychainPages[0].cards[0].imageUrl;
    const read = () => fetch(base+img,{headers:{Cookie:member.cookie}});
    assert.equal((await fetch(base+img)).status,401);
    ageSnapshot(2);
    cdnValidSig='sig-v2';
    assert.deepEqual(Buffer.from(await (await read()).arrayBuffer()),mockImage);
    await owner.request(root,'PATCH',{show_on_profile:false});
    assert.equal((await member.request(player)).cartinha,null);
    await owner.request(root,'PATCH',{show_on_profile:true});
    cdnLoginPage = true;
    assert.ok(profile.wallpaperUrl);
    const wallpaper = base + profile.wallpaperUrl;
    assert.equal((await fetch(wallpaper,{headers:{Cookie:member.cookie}})).status,502);
    cdnLoginPage = false;
    assert.equal((await fetch(wallpaper,{headers:{Cookie:member.cookie}})).status,200);
    ageSnapshot(2);
    cardsOffline = true;
    assert.equal((await owner.request(root+'/sync','POST',{})).syncError,'Cartinha em manutenção');
    cardsOffline = false;
    fs.writeFileSync(readerFile,JSON.stringify({...readerConfig,cookie:'ct_sid=fixture'}));
    await stop(); await start();
    const command = async (content) => (await member.request('/channels/'+textChannel.id+'/messages','POST',{content},201)).message;
    const local = await command('/perfil owner');
    assert.equal(JSON.parse(local.content).target.username,'owner');
    await member.request('/messages/'+local.id,'DELETE');
    const msg = await command('/cartinha @thore');
    assert.equal(msg.user_id,'bot:resenx');
    const ref = JSON.parse(msg.content);
    assert.equal(ref.nickname,'thore');
    assert.doesNotMatch(msg.content,/verify=|ct_sid|mock-bearer|fixture|RC-|Chuu/);
    const display = '/cartinha/player/thore/'+ref.playerKey;
    await anon.request(display,'GET',undefined,401);
    assert.equal((await member.request(display)).profile.nickname,'thore');
    const dm = (await member.request('/dms/'+thread.id+'/messages','POST',{content:'/cartinha @thore'},201)).message;
    assert.equal(JSON.parse(dm.content).playerKey,ref.playerKey);
    await owner.request('/dm/messages/'+dm.id,'DELETE',undefined,403);
    await member.request('/dm/messages/'+dm.id,'DELETE');
    assert.match(JSON.parse((await command('/cartinha @missing')).content).text,/não encontrado/);
    // A timeline reload, expired token and evicted image must all stay offline.
    ageSnapshot(21);
    await stop(); await start();
    const before = externalCalls;
    const views = await Promise.all(Array.from({length:20}, () => member.request(display)));
    const passive = views[0].profile;
    assert.match(passive.coverUrl, /preview=1$/);
    assert.equal((await fetch(base+passive.coverUrl,{headers:{Cookie:member.cookie}})).status,200);
    assert.equal((await fetch(base+passive.keychainPages[0].cards[0].imageUrl,{headers:{Cookie:member.cookie}})).status,200);
    await member.request(player);
    assert.equal(externalCalls,before);
    const old = albumCalls;
    await Promise.all([member.request(display,'POST',{}),owner.request(display,'POST',{}),member.request(player+'?cartinha=open')]);
    assert.equal(albumCalls,old+1);
    await member.request(display,'POST',{force:true});
    assert.equal(albumCalls,old+1);
    ageSnapshot(2);
    await member.request(display,'POST',{});
    assert.equal(albumCalls,old+1);
    await Promise.all([member.request(display,'POST',{force:true}),owner.request(display,'POST',{force:true})]);
    assert.equal(albumCalls,old+2);
    console.log('PASS: passive history 20 reads + images after restart = 0 upstream calls; concurrent refresh = 1 lookup');
    ageSnapshot(2);
    playerId='other';
    assert.match((await owner.request(root+'/sync','POST',{})).syncError,/mudou/);
    await member.request(display,'GET',undefined,404);
    ageSnapshot(2);
    playerId='site-u1';privateAlbum=true;
    assert.match((await owner.request(root+'/sync','POST',{})).syncError,/público/);
    assert.equal((await member.request(player)).cartinha,null);
    privateAlbum=false;
    await stop(); await start();
    assert.ok((await owner.request(root+'/sync','POST',{})).profile);
    // Rotate the dedicated secret to simulate a restart and challenge the next login.
    ageSnapshot(21);
    cartinhaSessionExpired=true;requireTwo=true;
    fs.writeFileSync(readerFile,JSON.stringify({...readerConfig,cookie:'ct_sid=expired'}));
    const failure=await Promise.all([member.request(display,'POST',{},503),member.request(display,'POST',{},503)]);
    assert.equal(failure[0].error,'Cartinha em manutenção');
    assert.equal(cartinhaAuthRequests,2);
    assert.equal((await member.request(player)).cartinhaError,'Cartinha em manutenção');
    assert.equal(JSON.parse((await command('/cartinha @thore')).content).text,'Cartinha em manutenção');
    assert.equal(cartinhaAuthRequests,2);
    requireTwo=false;cartinhaSessionExpired=false;
    fs.writeFileSync(readerFile,JSON.stringify({...readerConfig,cookie:'ct_sid=fixture',renewed:true}));
    assert.equal((await member.request(display)).profile.nickname,'thore');
    await owner.request(root,'DELETE');
    assert.equal((await member.request(player)).cartinha,null);
    assert.equal((await member.request(display)).profile.nickname,'thore');
    console.log('PASS: Cartinha by handle, ownership, private album, reconnect, 2FA maintenance, recovery, CDN, channel and DM');
  }
  assert.equal((await owner.request('/auth/me')).user.display_name,'Owner Test');
  assert.equal((await owner.request(`/servers/${server.id}`)).members.length,2);
  assert.equal((await member.request(`/channels/${textChannel.id}/messages`)).messages.length,50);
  assert.equal((await owner.request(`/dms/${thread.id}/messages`)).messages.length,3);
  const reconnected=await wsClient(member);await reconnected.next('ready');
  const closed=once(reconnected.ws,'close');await member.request('/auth/logout','POST',{});await closed;
  await member.request('/auth/me','GET',undefined,401);
  assert.equal(memberUser.username,'friend');
  const issue=()=>new URL(execFileSync(process.execPath,['dist/issueReset.js','owner'],{
    cwd:fileURLToPath(new URL('../server/',import.meta.url)),windowsHide:true,
    env:{...process.env,DATABASE_PATH:dbPath,APP_ORIGIN:base,NODE_ENV:'test'},encoding:'utf8',stdio:'pipe'
  })).hash.slice(1);
  const otherSession=client();
  await otherSession.request('/auth/login','POST',{login:'owner',password:'testing-pass-123'});
  const live=await wsClient(owner);
  const expired=issue();
  const resetDb=new DatabaseSync(dbPath);
  resetDb.exec('UPDATE password_resets SET expires_at=0');
  resetDb.close();
  const endpoint='/auth/reset-password';
  const password='new-test-password';
  await anon.request(endpoint,'POST',{token:expired,password},400);
  const replaced=issue(), token=issue();
  assert.ok(/^[A-Za-z0-9_-]{43}$/.test(token));
  await anon.request(endpoint,'POST',{token:replaced,password},400);
  await anon.request(endpoint,'POST',{token,password},403,{Origin:'https://evil.invalid'});
  await anon.request(endpoint,'POST',{token,password:'short'},400);
  await owner.request('/auth/me');
  const disconnected=once(live.ws,'close');
  const attempts=await Promise.all([1,2].map(()=>fetch(base+'/api'+endpoint,{
    method:'POST', headers:{'Content-Type':'application/json','X-ResenhaCast':'1',Origin:base},
    body:JSON.stringify({token,password})
  })));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,400]);
  assert.equal((await disconnected)[0],4001);
  await anon.request(endpoint,'POST',{token,password},400);
  await owner.request('/auth/me','GET',undefined,401);
  await otherSession.request('/auth/me','GET',undefined,401);
  await anon.request('/auth/login','POST',{login:'owner',password:'testing-pass-123'},401);
  await anon.request('/auth/login','POST',{login:'owner',password});
  console.log('PASS: schema v18, reset expiration, replacement, atomic use, session revocation and login.');
  console.log('PASS: auth, unique identities, CSRF, private membership, invites, owner/role permissions, realtime edits/deletes, pagination, password/session hashing, malformed WS, unavailable SFU, migrations v18, attachment spoilers, pinned messages, profiles/notes/animated-gif, cosmetics/presence, friends/blocks, DMs/attachments, expressions (emojis/stickers/sounds), GIF library/favorites, bans, audit logs, online backup integrity, persistence/restart and logout.');
} finally {
  await stop();
  await new Promise(resolve => mockCartinha.close(resolve));
  // Only the unique directory created by this test is removed.
  fs.rmSync(directory,{recursive:true,force:true});
}
