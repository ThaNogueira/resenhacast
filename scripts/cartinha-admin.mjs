// Local operator only. Never served by the ResenhaCast web server or packaged in Electron.
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { saveReaderSession } from '../server/dist/cartinhaReader.js';

if (process.platform !== 'win32') throw Error('Execute a configuração no Windows.');
const file = path.join(process.env.LOCALAPPDATA, 'ResenhaCast-Admin', 'cartinha.dpapi');
const origin = 'http://localhost:49329';
const site = 'https://cartinha.net';
const nonce = crypto.randomBytes(24).toString('hex');
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cartinha · Conta de consulta</title>
<style>
*{box-sizing:border-box} body{background:#0d1016;color:#f4f5fa;font:15px/1.5 system-ui;display:grid;place-items:center;margin:0;min-height:100vh;color-scheme:dark}
main{width:min(430px,94%);padding:30px;border:1px solid #313743;border-radius:18px;background:#171b23}
header{font-size:12px;letter-spacing:1.5px;color:#55cafb;font-weight:700}
h1{font-size:25px;margin:13px 0 6px;letter-spacing:-.6px}p,small{color:#b0bacb}p{margin:0 0 18px}
label{display:block;margin:14px 0;font-weight:550}input,button{display:block;width:100%;margin-top:7px;border:1px solid #38414e;border-radius:8px;padding:11px 13px;background:#0c1016;color:white;font:inherit}
input:focus{outline:2px solid #57c6fa}button{cursor:pointer;border:0;background:#47c2f7;color:#071625;font-weight:700;margin:20px 0 14px}button:disabled{opacity:.65}
output{display:block;color:#ffb287;margin:14px 0}output.ok{color:#71eab9}[hidden]{display:none!important}
</style><main><header>RESENHACAST · ADMIN LOCAL</header><h1>Conta de consulta</h1>
<p>Use a conta dedicada do Cartinha. A senha e a sessão serão protegidas pelo Windows neste computador para permitir a reconexão automática.</p>
<form id="form" autocomplete="off" method="post" action="/configure">
<div id="credentials"><label>Apelido ou e-mail<input id="user" autocomplete="off" maxlength="120" required></label>
<label>Senha<input type="password" id="secret" maxlength="256" autocomplete="new-password" required></label></div>
<label hidden id="second">Código de verificação do Cartinha<input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="24"></label>
<button id="save">Conectar e salvar</button></form><output id="status" role="status"></output>
<small>Configuração local · Nenhuma alteração na VPS.</small></main>
<script nonce="${nonce}">
const el=id=>document.getElementById(id);
el('form').onsubmit=async e=>{
 e.preventDefault();el('save').disabled=true; el('status').textContent='Validando com o Cartinha…';
 const body=el('second').hidden?{login:el('user').value.trim(),password:el('secret').value}:{code:el('code').value.trim()};
 el('secret').value=''; el('code').value='';
 try {
 const response=await fetch('/configure',{method:'POST',headers:{'Content-Type':'application/json','X-Config':'${nonce}'},body:JSON.stringify(body)});
 const result=await response.json();
 el('status').textContent=result.message;
 if(result.done){el('status').className='ok';el('form').reset();el('form').hidden=true;}
 else {
 el('credentials').hidden=!!result.two;el('secret').required=!result.two;el('second').hidden=!result.two;el('code').required=!!result.two;
 el('save').textContent=result.two?'Confirmar código':'Conectar e salvar';
 if(result.two) el('code').focus();
 }
 }catch{el('status').textContent='Configuração indisponível. Reabra o assistente local.'}
 finally{el('save').disabled=false;}
};
</script></html>`;
let pending, busy=false, done=false, attempts=0;
async function auth(step, fields, jar) {
 const headers = {Origin:site,Referer:site+'/',Accept:'application/json','Content-Type':'application/json'};
 if(jar.size) headers.Cookie=serialize(jar);
 const r=await fetch(site+'/backend/auth/'+step,{method:'POST',redirect:'error',headers,body:JSON.stringify(fields),signal:AbortSignal.timeout(15000)});
 for(const cookie of r.headers.getSetCookie()){
   const pair=cookie.split(';')[0], sep=pair.indexOf('=');
   if(sep<1)continue;
   if(pair.slice(sep+1))jar.set(pair.slice(0,sep),pair.slice(sep+1));else jar.delete(pair.slice(0,sep));
 }
 const data=await r.json();
 return r.ok?data:null;
}
function serialize(jar){return Array.from(jar,([k,v])=>k+'='+v).join('; ')}
const server=http.createServer(async(req,res)=>{
 res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; connect-src 'self'; script-src 'nonce-"+nonce+"'");
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.headers.host!=='localhost:49329'||req.socket.remoteAddress!=='127.0.0.1'||done){res.writeHead(403);return res.end()}
 if(req.method==='GET'&&req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html)}
 if(req.method!=='POST'||req.url!=='/configure'||req.headers.origin!==origin||req.headers['x-config']!==nonce||req.headers['content-type']!=='application/json'){res.writeHead(403);return res.end()}
 const reply=(message,two=false)=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({message,two,done}))};
 if(busy||++attempts>8)return reply('Limite de tentativas. Reinicie o assistente.');
 busy=true;
 try {
   let raw='';
   req.setEncoding('utf8');
   for await(const part of req){raw+=part;if(raw.length>3000)throw Error()}
   const body=JSON.parse(raw);
   const otp=typeof body.code==='string';
   if(otp && (!pending||pending.until<Date.now()))return reply('Código expirado. Entre de novo.');
   if(!otp && (typeof body.login!=='string'||typeof body.password!=='string'||!body.login||!body.password))return reply('Preencha os dois campos.');
   const {login,password,jar}=otp?pending:{login:body.login,password:body.password,jar:new Map()};
   const result=await auth(otp?'login/2fa':'login',otp?{code:body.code,ticket:pending.ticket,lembrar:true}:{login,password,lembrar:true},jar);
   if(!result)return reply('O Cartinha não aceitou os dados. Confira e tente de novo.',otp);
   if(result.codigo&&result.ticket){
     pending={login,password,jar,ticket:result.ticket,until:Date.now()+300000};
     return reply('Confirme o segundo fator da conta dedicada.',true);
   }
   if(!result.user||result.mustChangePassword||!jar.size)return reply('O Cartinha não confirmou a conta. Confira o acesso no site oficial.');
   const validation=await auth('cartinha-token',{},jar);
   if(!validation?.token)return reply('A conta não recebeu acesso à API. Nada foi salvo.');
   saveReaderSession(file, JSON.stringify({login,password,cookie:serialize(jar)}));
   pending=undefined;done=true;
   reply('Conta de consulta conectada e salva neste computador. Pode fechar esta aba.');
   server.close();
 }catch{reply('Não foi possível confirmar e salvar a conta. Tente novamente.')}
 finally{busy=false}
});
server.listen(49329,'127.0.0.1',()=>console.log('Assistente disponível em '+origin+'/'));
setTimeout(()=>server.close(),30*60_000).unref();
setInterval(()=>{if(pending&&pending.until<Date.now())pending=undefined},30000).unref();
