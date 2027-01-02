// Local operator only. Never served by the ResenhaCast web server or packaged in Electron.
// Validates DISCORD_BOT_TOKEN with Discord API and writes it securely to local .env and/or VPS /opt/resenhacast/.env without printing secrets.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const localEnvPath = path.join(rootDir, '.env');
const sshKeyPath = process.env.RESENHA_SSH_KEY || 'C:\\Users\\tharc\\.ssh\\ssh_beyxlab_codex.txt';
const vpsHost = 'bxdeploy@187.127.55.142';
const expectedAppId = '1588765768907231358';
const inviteUrl = `https://discord.com/oauth2/authorize?client_id=${expectedAppId}&permissions=52224&integration_type=0&scope=bot+applications.commands`;
const port = 49330;
const origin = `http://localhost:${port}`;
const nonce = crypto.randomBytes(24).toString('hex');

const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ResenhaX · Configurar Token do Bot</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 20px;
      background: radial-gradient(640px 360px at 15% 10%, rgba(57,185,235,.18), transparent 65%), #121215;
      color: #fff; font: 15px/1.5 "Segoe UI", system-ui, sans-serif; color-scheme: dark;
    }
    main {
      width: min(470px, 96%); padding: 30px; border-radius: 20px;
      background: #19191F; border: 1px solid rgba(255,255,255,.12);
      box-shadow: 0 24px 64px rgba(0,0,0,.55); position: relative; overflow: hidden;
    }
    main::before { content: ""; position: absolute; inset: 0 0 auto 0; height: 3px; background: linear-gradient(90deg, #39B9EB, #39D89B); }
    header { font-size: 12px; letter-spacing: 1.5px; color: #39B9EB; font-weight: 700; }
    h1 { font-size: 24px; margin: 10px 0 8px; }
    p, small { color: rgba(255,255,255,.68); }
    p { margin: 0 0 18px; }
    label { display: block; margin: 14px 0 6px; font-weight: 600; font-size: 14px; }
    input[type="password"] {
      width: 100%; padding: 12px 14px; border-radius: 10px;
      border: 1px solid rgba(255,255,255,.16); background: #121215; color: #fff; font: inherit;
    }
    input[type="password"]:focus { outline: 2px solid #39B9EB; border-color: transparent; }
    .checks { display: flex; flex-direction: column; gap: 8px; margin: 14px 0; }
    .checks label { display: flex; align-items: center; gap: 8px; margin: 0; font-weight: 500; cursor: pointer; }
    button, a.btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      width: 100%; padding: 12px 16px; border-radius: 12px; border: 0;
      font: inherit; font-weight: 700; cursor: pointer; text-decoration: none; margin-top: 12px;
    }
    button.primary { background: #39B9EB; color: #08131A; }
    button.primary:hover { background: #5DC7F0; }
    button:disabled { opacity: .6; cursor: default; }
    a.btn.invite { background: #39D89B; color: #062117; }
    a.btn.invite:hover { background: #5EE6B2; }
    output { display: block; margin-top: 14px; color: #FBBF24; font-weight: 500; }
    output.ok { color: #39D89B; }
    output.err { color: #FDA4AF; }
    [hidden] { display: none !important; }
  </style>
</head>
<body>
  <main>
    <header>RESENHACAST · ADMIN LOCAL</header>
    <h1>Token do Bot ResenhaX</h1>
    <p>Na aba <b>Bot</b> do Discord Developer Portal, clique em <b>Redefinir token</b>, copie e cole aqui. O segredo é validado direto no Discord e gravado com segurança sem passar pelo chat ou Git.</p>
    <form id="form" autocomplete="off">
      <label for="tok">DISCORD_BOT_TOKEN</label>
      <input id="tok" type="password" autocomplete="new-password" placeholder="Cole o token do bot ResenhaX…" required />
      <div class="checks">
        <label><input id="saveVps" type="checkbox" checked /> Salvar em produção na VPS (<code>/opt/resenhacast/.env</code>)</label>
        <label><input id="saveLocal" type="checkbox" checked /> Salvar localmente em <code>F:\\resnehudo\\.env</code></label>
      </div>
      <button id="save" class="primary" type="submit">Validar e salvar token</button>
    </form>
    <output id="status" role="status"></output>
    <a id="inviteBtn" class="btn invite" href="${inviteUrl}" target="_blank" rel="noopener">➕ Adicionar ResenhaX ao servidor do Discord</a>
    <p style="margin-top:14px"><small>Assistente exclusivo 127.0.0.1 · Encerra automaticamente após salvar.</small></p>
  </main>
  <script nonce="${nonce}">
    const el = id => document.getElementById(id);
    el('form').onsubmit = async e => {
      e.preventDefault();
      const token = el('tok').value.trim();
      if (!token) return;
      el('save').disabled = true;
      el('status').className = '';
      el('status').textContent = 'Validando token no Discord e gravando…';
      el('tok').value = '';
      try {
        const r = await fetch('/configure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Config': '${nonce}' },
          body: JSON.stringify({
            token,
            saveVps: el('saveVps').checked,
            saveLocal: el('saveLocal').checked,
          }),
        });
        const data = await r.json();
        el('status').textContent = data.message;
        el('status').className = data.ok ? 'ok' : 'err';
        if (data.ok) {
          el('form').hidden = true;
        }
      } catch {
        el('status').className = 'err';
        el('status').textContent = 'Falha ao comunicar com o assistente local.';
      } finally {
        el('save').disabled = false;
      }
    };
  </script>
</body>
</html>`;

function upsertEnvFile(filePath, updates) {
  let content = '';
  try { content = fs.readFileSync(filePath, 'utf8'); } catch {}
  const lines = content ? content.split(/\r?\n/) : [];
  const seen = new Set();
  const out = lines.map(line => {
    for (const [k, v] of Object.entries(updates)) {
      if (new RegExp(`^\\s*${k}=`).test(line)) {
        seen.add(k);
        return `${k}=${v}`;
      }
    }
    return line;
  });
  for (const [k, v] of Object.entries(updates)) {
    if (!seen.has(k)) out.push(`${k}=${v}`);
  }
  const finalText = out.filter((l, i, arr) => !(i === arr.length - 1 && l === '')).join('\n') + '\n';
  fs.writeFileSync(filePath, finalText, { mode: 0o600 });
}

function updateVpsEnv(updates) {
  return new Promise((resolve, reject) => {
    const pyScript = [
      'import json, os, sys',
      'updates = json.loads(sys.stdin.read())',
      'path = "/opt/resenhacast/.env"',
      'lines = open(path, "r", encoding="utf-8").read().splitlines() if os.path.exists(path) else []',
      'seen = set()',
      'out = []',
      'for line in lines:',
      '    replaced = False',
      '    for k, v in updates.items():',
      '        if line.lstrip().startswith(k + "="):',
      '            out.append(f"{k}={v}")',
      '            seen.add(k)',
      '            replaced = True',
      '            break',
      '    if not replaced:',
      '        out.append(line)',
      'for k, v in updates.items():',
      '    if k not in seen:',
      '        out.append(f"{k}={v}")',
      'tmp = path + ".tmp.resenhax"',
      'with open(tmp, "w", encoding="utf-8") as f:',
      '    f.write("\\n".join(out) + "\\n")',
      'os.chmod(tmp, 0o600)',
      'os.replace(tmp, path)',
      'print("VPS_ENV_UPDATED")',
    ].join('\n');
    const child = spawn(
      'ssh',
      ['-i', sshKeyPath, '-o', 'IdentitiesOnly=yes', vpsHost, `sudo python3 -c '${pyScript.replace(/'/g, "'\\''")}'`],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', d => { stdout += d.toString(); });
    child.stderr.on('data', d => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0 && stdout.includes('VPS_ENV_UPDATED')) resolve();
      else reject(new Error(stderr.trim() || `SSH exit ${code}`));
    });
    child.stdin.write(JSON.stringify(updates));
    child.stdin.end();
  });
}

let busy = false;
let done = false;
let attempts = 0;

const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; connect-src 'self'; script-src 'nonce-${nonce}'`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.headers.host !== `localhost:${port}` || req.socket.remoteAddress !== '127.0.0.1') {
    res.writeHead(403);
    return res.end();
  }
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }
  if (req.method !== 'POST' || req.url !== '/configure' || req.headers.origin !== origin || req.headers['x-config'] !== nonce || req.headers['content-type'] !== 'application/json') {
    res.writeHead(403);
    return res.end();
  }

  const reply = (ok, message) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok, message }));
  };

  if (done) return reply(true, 'Token já configurado!');
  if (busy || ++attempts > 8) return reply(false, 'Limite de tentativas atingido. Reinicie o assistente.');
  busy = true;
  try {
    let raw = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 4096) throw new Error('Payload grande demais.');
    }
    const body = JSON.parse(raw);
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (!token || /[\r\n\s]/.test(token) || token.length < 30) {
      return reply(false, 'Token inválido. Copie exatamente o token gerado na aba Bot.');
    }

    // Validate token directly with Discord API
    const meRes = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bot ${token}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (!meRes.ok) {
      return reply(false, `Discord rejeitou o token (HTTP ${meRes.status}). Gere um novo em Redefinir token e tente novamente.`);
    }
    const botUser = await meRes.json();
    const appRes = await fetch('https://discord.com/api/v10/oauth2/applications/@me', {
      headers: { Authorization: `Bot ${token}` },
      signal: AbortSignal.timeout(12_000),
    });
    const appData = appRes.ok ? await appRes.json() : null;
    const appId = String(appData?.id || expectedAppId);

    const updates = {
      DISCORD_BOT_TOKEN: token,
      DISCORD_CLIENT_ID: appId,
    };

    const savedWhere = [];
    if (body.saveLocal) {
      upsertEnvFile(localEnvPath, updates);
      savedWhere.push('PC local (.env)');
    }
    if (body.saveVps) {
      await updateVpsEnv(updates);
      savedWhere.push('VPS (/opt/resenhacast/.env)');
    }

    done = true;
    console.log(`DISCORD_TOKEN_CONFIGURED bot=${botUser.username} appId=${appId} targets=${savedWhere.join(',')}`);
    reply(true, `Token do bot ${botUser.username} validado e salvo em: ${savedWhere.join(' + ')}! Agora clique no botão verde abaixo para adicionar o ResenhaX no seu servidor do Discord.`);
    setTimeout(() => server.close(), 1500).unref();
  } catch (err) {
    reply(false, `Erro ao salvar: ${err?.message || 'falha inesperada'}`);
  } finally {
    busy = false;
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`ASSISTENTE_PRONTO ${origin}/`);
});
setTimeout(() => server.close(), 30 * 60_000).unref();
