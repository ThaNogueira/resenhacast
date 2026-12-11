// Optional UI smoke test. Supply PLAYWRIGHT_MODULE if it is not installed globally.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PREVIEW_URL || 'http://localhost:3100';
const suffix = Date.now().toString(36);
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge',args:process.env.TEST_RTC?['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required']:[]});
 const owner=await browser.newContext({viewport:{width:1366,height:768}});
 const friend=await browser.newContext({viewport:{width:1366,height:768}});
 const page=await owner.newPage(), second=await friend.newPage();
 page.setDefaultTimeout(10000);second.setDefaultTimeout(10000);
 if(process.env.TEST_RTC)for(const context of [owner,friend])await context.addInitScript(()=>{
  // Synthetic test pattern only; does not capture the user's desktop or microphone.
  navigator.mediaDevices.getDisplayMedia=async options=>{
   window.__resenhaDisplayOptions=options;
   const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
   const paint=()=>{const ctx=canvas.getContext('2d');ctx.fillStyle='#252038';ctx.fillRect(0,0,1280,720);ctx.fillStyle='#a694ff';ctx.font='48px sans-serif';ctx.fillText('ResenhaCast · transmissão de teste',80,220);ctx.font='30px monospace';ctx.fillText(String(Date.now()),80,320);};paint();const timer=setInterval(paint,100);
   const stream=canvas.captureStream(10);const video=stream.getVideoTracks()[0],videoSettings=video.getSettings.bind(video);video.getSettings=()=>({...videoSettings(),displaySurface:'browser'});const audio=new AudioContext();const oscillator=audio.createOscillator();const gain=audio.createGain();gain.gain.value=.03;const output=audio.createMediaStreamDestination();oscillator.connect(gain).connect(output);oscillator.start();stream.addTrack(output.stream.getAudioTracks()[0]);
   stream.getVideoTracks()[0].addEventListener('ended',()=>{clearInterval(timer);oscillator.stop();audio.close();});return stream;
  };
 });
 const errors=[];page.on('pageerror',e=>errors.push(e.message));second.on('pageerror',e=>errors.push(e.message));
 async function register(p,name){
  await p.goto(base);await p.getByRole('button',{name:'Criar conta',exact:true}).click();
  await p.getByLabel('Nome de usuário').fill(name);await p.getByLabel('Email',{exact:true}).fill(`${name}@example.test`);
  await p.getByLabel('Senha',{exact:true}).fill('local-test-password-123');await p.getByRole('button',{name:'Criar minha conta'}).click();
  await p.getByRole('heading',{name:'Junta a galera.'}).waitFor({state:'visible'});
 }
 try {
  await register(page,`owner_${suffix}`);
  await page.getByRole('button',{name:'Criar servidor',exact:true}).click();
  await page.getByRole('dialog').getByLabel('Nome',{exact:true}).fill("Big Pelota's Club");
  await page.getByRole('dialog').getByRole('button',{name:'Continuar'}).click();
  await page.getByRole('heading',{name:'Bem-vindo a #geral'}).waitFor();
  await page.getByRole('button',{name:'+ Canal',exact:true}).click();
  await page.getByRole('dialog').getByLabel('Nome',{exact:true}).fill('memes');
  await page.getByRole('dialog').getByRole('combobox').nth(1).selectOption({label:'CANAIS DE TEXTO'});
  await page.getByRole('dialog').getByRole('button',{name:'Continuar'}).click();
  await page.getByRole('button',{name:'# memes',exact:true}).waitFor();
  await page.getByRole('button',{name:'Convidar',exact:true}).click();
  const invite=await page.getByLabel('Link de convite').inputValue();
  await page.getByRole('button',{name:'Fechar',exact:true}).click();
  await register(second,`friend_${suffix}`);await second.goto(invite);
  await second.getByRole('button',{name:'Entrar no servidor',exact:true}).click();
  await second.getByRole('heading',{name:'Bem-vindo a #geral'}).waitFor();
  await page.getByRole('textbox',{name:'Conversar em geral'}).fill('A resenha está aberta. Quem entra na call?');
  await page.getByRole('button',{name:'Enviar mensagem'}).click();
  await second.getByText('A resenha está aberta. Quem entra na call?',{exact:true}).waitFor();
  await second.getByRole('textbox',{name:'Conversar em geral'}).fill('Cheguei! Bora jogar e compartilhar a tela.');
  await second.getByRole('button',{name:'Enviar mensagem'}).click();
  await page.getByText('Cheguei! Bora jogar e compartilhar a tela.',{exact:true}).waitFor();
  await page.getByRole('textbox',{name:'Conversar em geral'}).fill('Emoji: ');
  await page.getByRole('button',{name:'Escolher emoji'}).click();
  await page.getByRole('button',{name:'Inserir 😂',exact:true}).click();
  await page.getByRole('button',{name:'Enviar mensagem'}).click();
  await second.getByText('Emoji: 😂',{exact:true}).waitFor();
  await page.getByLabel('Arquivo para enviar').setInputFiles({name:'reaction.gif',mimeType:'image/gif',buffer:Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64')});
  await page.getByAltText('Prévia do anexo').waitFor();
  await page.getByRole('button',{name:'Enviar mensagem'}).click();
  await second.getByAltText('reaction.gif').waitFor();
  await second.getByAltText('reaction.gif').evaluate(async img=>{await img.decode();if(img.naturalWidth!==1)throw Error('Unexpected GIF width');});
  const videoBytes=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=160;canvas.height=90;
    const stream=canvas.captureStream(10),chunks=[];
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm'});
    recorder.ondataavailable=event=>chunks.push(event.data);
    const done=new Promise(resolve=>recorder.onstop=resolve);recorder.start();
    const timer=setInterval(()=>{const c=canvas.getContext('2d');c.fillStyle='#7367f0';c.fillRect(0,0,160,90);},50);
    await new Promise(resolve=>setTimeout(resolve,600));recorder.stop();await done;clearInterval(timer);stream.getTracks().forEach(t=>t.stop());
    return [...new Uint8Array(await new Blob(chunks).arrayBuffer())];
  });
  await page.getByLabel('Arquivo para enviar').setInputFiles({name:'clip.webm',mimeType:'video/webm',buffer:Buffer.from(videoBytes)});
  await page.getByRole('button',{name:'Enviar mensagem'}).click();
  await second.getByLabel('clip.webm').waitFor();
  await second.getByLabel('clip.webm').evaluate(video=>video.play());
  await second.waitForFunction(()=>document.querySelector('video[aria-label="clip.webm"]')?.videoWidth===160);
  console.log('PASS: emoji picker, GIF preview/realtime image and uploaded WebM playback.');
  if(process.env.TEST_RTC){
   await page.getByRole('button',{name:'Geral',exact:true}).click();
   await page.getByRole('button',{name:'● Voz conectada',exact:true}).waitFor({timeout:20000});
   await page.getByRole('button',{name:'Mutar microfone',exact:true}).first().waitFor();
   await second.getByRole('button',{name:'Geral',exact:true}).click();
   await second.getByRole('button',{name:'● Voz conectada',exact:true}).waitFor({timeout:20000});
   await page.getByRole('button',{name:'Ligar câmera',exact:true}).click();
   await second.waitForFunction(()=>[...document.querySelectorAll('.rc-video-grid video')].some(video=>video.videoWidth>0),{timeout:15000});
   await page.getByRole('button',{name:'Compartilhar tela',exact:true}).first().click();
   assert.deepEqual(await page.evaluate(()=>window.__resenhaDisplayOptions.audio),{echoCancellation:false,noiseSuppression:false,autoGainControl:false});
   assert.equal(await page.evaluate(()=>window.__resenhaDisplayOptions.suppressLocalAudioPlayback),false);
   assert.equal(await page.evaluate(()=>window.__resenhaDisplayOptions.systemAudio),'exclude');
   assert.equal(await page.evaluate(()=>window.__resenhaDisplayOptions.windowAudio),'exclude');
   await second.locator('.rc-voice-person button.rc-live').click();
   await second.waitForFunction(()=>{const video=document.querySelector('.rc-stream-stage video');return video?.videoWidth>=640&&video.currentTime>1;},{timeout:15000});
   await second.getByRole('button',{name:'Compartilhar tela',exact:true}).first().click();
   assert.deepEqual(await second.evaluate(()=>window.__resenhaDisplayOptions.audio),{echoCancellation:false,noiseSuppression:false,autoGainControl:false});
   assert.equal(await second.evaluate(()=>window.__resenhaDisplayOptions.suppressLocalAudioPlayback),false);
   assert.equal(await second.evaluate(()=>window.__resenhaDisplayOptions.systemAudio),'exclude');
   assert.equal(await second.evaluate(()=>window.__resenhaDisplayOptions.windowAudio),'exclude');
   await second.getByRole('button',{name:'Telas',exact:true}).click();
   await second.waitForFunction(()=>document.querySelectorAll('.rc-screen-tile video').length===2,{timeout:15000});
   await second.getByRole('button',{name:'Misto',exact:true}).click();
   await second.waitForFunction(()=>document.querySelectorAll('.rc-screen-tile').length===2,{timeout:15000});
   const ordered=await second.locator('.rc-layout-mixed .rc-tile-label span').allTextContents();
   assert.deepEqual([...ordered].sort((a,b)=>a.localeCompare(b,'pt-BR')),ordered);
   await second.getByLabel('Layout da chamada').getByRole('button',{name:'Destacar tela',exact:true}).click();
   assert.equal(await second.locator('.rc-focus-stage').count(),1);
   await second.getByLabel('Layout da chamada').getByRole('button',{name:'Destacar câmera',exact:true}).click();
   assert.equal(await second.locator('.rc-focus-stage').count(),1);
   await second.getByRole('button',{name:'Participantes',exact:true}).click();
   assert.ok(await second.locator('.rc-layout-participants .rc-video-tile').count()>=2);
   await second.screenshot({path:path.resolve('.local/resenhacast-call.png')});
   await second.getByRole('button',{name:'# geral',exact:true}).click();
   await second.getByRole('textbox',{name:'Conversar em geral'}).fill('Continuo na chamada enquanto navego no chat.');
   await second.getByRole('button',{name:'Enviar mensagem'}).click();
   assert.equal(await second.getByRole('button',{name:'● Voz conectada',exact:true}).isVisible(),true);
   assert.ok(await second.locator('audio').count()>0);
   await second.getByRole('button',{name:'Esconder controles',exact:true}).click();
   await second.locator('.rc-floating-call.is-hidden').waitFor();
   await second.getByRole('button',{name:'Mostrar controles da chamada',exact:true}).click();
   await second.waitForFunction(()=>!document.querySelector('.rc-floating-call.is-hidden'));
   await second.getByRole('button',{name:'Ensurdecer',exact:true}).first().click();
   assert.ok(await second.locator('audio').evaluateAll(elements=>elements.every(audio=>audio.muted)));
   await second.getByRole('button',{name:'Reativar áudio',exact:true}).click();
   await page.getByRole('button',{name:'Parar compartilhamento',exact:true}).click();
   await page.getByRole('button',{name:'Desconectar',exact:true}).first().click();
   await second.getByRole('button',{name:'Desconectar',exact:true}).first().click();
   console.log('PASS: LiveKit local two-peer voice, camera, synthetic screen/audio, remote video frames, chat navigation without disconnect, deafen and cleanup.');
  }
  await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('button',{name:'Voz e vídeo',exact:true}).click();
  assert.equal(await page.getByLabel('Supressão de ruído',{exact:true}).isChecked(),true);
  await page.getByLabel('Supressão de ruído',{exact:true}).uncheck();
  await page.getByRole('button',{name:'Fechar',exact:true}).click();
  await page.reload();await page.getByRole('heading',{name:'Bem-vindo a #geral'}).waitFor();
  await page.getByRole('button',{name:'Configurações',exact:true}).click();await page.getByRole('button',{name:'Voz e vídeo',exact:true}).click();
  assert.equal(await page.getByLabel('Supressão de ruído',{exact:true}).isChecked(),false);
  await page.getByRole('button',{name:'Fechar',exact:true}).click();
  fs.mkdirSync(path.resolve('.local'),{recursive:true});
  for(const [width,height] of [[1366,768],[1920,1080],[2560,1440],[390,844]]){
   await page.setViewportSize({width,height});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Horizontal overflow at ${width}`);
   await page.screenshot({path:path.resolve(`.local/resenhacast-${width}.png`)});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: two-account UI flow, server/channel creation, invite, realtime chat, persistent login/settings and 4 viewport checks.');
 }catch(error){
  await page.screenshot({path:path.resolve('.local/browser-failure.png')});
  console.error('Page:',await page.locator('body').innerText());
  console.error('Browser errors:',errors);
  throw error;
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
