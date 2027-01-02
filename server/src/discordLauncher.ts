import type { Express, Request, Response } from 'express';

function escHtml(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanParam(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9_-]{1,80}$/.test(trimmed) ? trimmed : '';
}

function renderOpenPage(opts: {
  action: 'share' | 'watch' | 'call' | 'app';
  deepLink: string;
  webFallbackUrl: string;
  showWebFallback: boolean;
  title: string;
  subtitle: string;
  primaryLabel: string;
  note: string;
}): string {
  const safeDeepLink = escHtml(opts.deepLink);
  const safeWeb = escHtml(opts.webFallbackUrl);
  const jsDeepLink = JSON.stringify(opts.deepLink);

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#121215" />
  <title>${escHtml(opts.title)} · Resenha Cast</title>
  <link rel="icon" type="image/svg+xml" href="/assets/resenhacast/07-web/favicon.svg" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600;700;800&display=swap" />
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: 24px;
      background:
        radial-gradient(640px 380px at 15% 10%, rgba(57,185,235,.18), transparent 65%),
        radial-gradient(540px 340px at 88% 12%, rgba(57,216,155,.12), transparent 65%),
        #121215;
      color: #fff;
      font-family: "Jost", "Segoe UI", system-ui, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 470px;
      background: #19191F;
      border: 1px solid rgba(255,255,255,.11);
      border-radius: 22px;
      padding: 32px 28px 26px;
      text-align: center;
      box-shadow: 0 24px 64px rgba(0,0,0,.55);
      position: relative;
      overflow: hidden;
    }
    .card::before {
      content: "";
      position: absolute;
      inset: 0 0 auto 0;
      height: 3px;
      background: linear-gradient(90deg, #39B9EB, #39D89B);
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 18px;
    }
    .brand img { width: 42px; height: 42px; border-radius: 12px; }
    .brand span { font-size: 16px; font-weight: 800; letter-spacing: .06em; }
    .brand small { color: #39B9EB; font-weight: 600; font-size: 13px; margin-left: 4px; }
    h1 { font-size: 24px; font-weight: 700; line-height: 1.2; margin-bottom: 10px; }
    p.sub { color: rgba(255,255,255,.72); font-size: 15px; line-height: 1.45; margin-bottom: 22px; }
    .status {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 14px;
      border-radius: 999px;
      background: rgba(57,185,235,.14);
      border: 1px solid rgba(57,185,235,.35);
      color: #D9F4FF;
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 22px;
    }
    .dot {
      width: 8px; height: 8px; border-radius: 50%;
      background: #39B9EB;
      box-shadow: 0 0 10px #39B9EB;
      animation: pulse 1.3s ease-in-out infinite;
    }
    @keyframes pulse { 0%,100% { opacity: 1; transform: scale(1); } 50% { opacity: .45; transform: scale(.78); } }
    .actions { display: flex; flex-direction: column; gap: 10px; }
    a.btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      padding: 13px 18px;
      border-radius: 12px;
      font-weight: 700;
      font-size: 15px;
      text-decoration: none;
      transition: transform .12s ease, background .15s ease, border-color .15s ease;
    }
    a.btn:active { transform: scale(.985); }
    a.btn.primary {
      background: #39B9EB;
      color: #08131A;
    }
    a.btn.primary:hover { background: #5DC7F0; }
    a.btn.secondary {
      background: #22222A;
      color: #FFFFFF;
      border: 1px solid rgba(255,255,255,.12);
    }
    a.btn.secondary:hover { border-color: rgba(57,185,235,.48); }
    a.btn.ghost {
      background: transparent;
      color: rgba(255,255,255,.68);
      font-weight: 500;
      font-size: 14px;
      padding: 9px 14px;
    }
    a.btn.ghost:hover { color: #FFFFFF; }
    .note {
      margin-top: 18px;
      font-size: 12.5px;
      color: rgba(255,255,255,.48);
      line-height: 1.45;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="brand">
      <img src="/assets/resenhacast/02-app-icons/app-icon-rounded-dark.png" alt="Resenha Cast" />
      <span>RESENHA CAST<small>· ResenhaX</small></span>
    </div>
    <div class="status" id="st"><span class="dot"></span><span>Chamando aplicativo Desktop…</span></div>
    <h1>${escHtml(opts.title)}</h1>
    <p class="sub">${escHtml(opts.subtitle)}</p>
    <div class="actions">
      <a class="btn primary" id="openBtn" href="${safeDeepLink}">${escHtml(opts.primaryLabel)}</a>
      <a class="btn secondary" href="/api/desktop/download">⬇️ Baixar ResenhaCast para Windows</a>
      ${opts.showWebFallback ? `<a class="btn ghost" href="${safeWeb}">Continuar pelo navegador</a>` : ''}
    </div>
    <p class="note">${escHtml(opts.note)}</p>
  </main>
  <script>
    (function () {
      var target = ${jsDeepLink};
      var launched = false;
      function launch() {
        try { window.location.href = target; } catch (e) {}
      }
      window.addEventListener('blur', function () {
        launched = true;
        var st = document.getElementById('st');
        if (st) st.innerHTML = '<span class="dot" style="background:#39D89B;box-shadow:0 0 10px #39D89B"></span><span>Aplicativo aberto! Você já pode fechar esta aba.</span>';
      });
      setTimeout(launch, 120);
      setTimeout(function () {
        if (!launched) {
          var st = document.getElementById('st');
          if (st) st.innerHTML = '<span class="dot" style="background:#FBBF24;box-shadow:none;animation:none"></span><span>App não abriu? Clique abaixo ou baixe o ResenhaCast.</span>';
        }
      }, 2400);
    })();
  </script>
</body>
</html>`;
}

function renderDiscordLinkPage(code: string): string {
  const safeCode = escHtml(code);
  const jsCode = JSON.stringify(code);

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#121215" />
  <title>Vincular Discord · Resenha Cast</title>
  <link rel="icon" type="image/svg+xml" href="/assets/resenhacast/07-web/favicon.svg" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600;700;800&display=swap" />
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: 24px;
      background:
        radial-gradient(640px 380px at 15% 10%, rgba(57,185,235,.18), transparent 65%),
        radial-gradient(540px 340px at 88% 12%, rgba(57,216,155,.12), transparent 65%),
        #121215;
      color: #fff;
      font-family: "Jost", "Segoe UI", system-ui, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 480px;
      background: #19191F;
      border: 1px solid rgba(255,255,255,.11);
      border-radius: 22px;
      padding: 30px 26px 26px;
      box-shadow: 0 24px 64px rgba(0,0,0,.55);
      position: relative;
      overflow: hidden;
    }
    .card::before {
      content: "";
      position: absolute;
      inset: 0 0 auto 0;
      height: 3px;
      background: linear-gradient(90deg, #39B9EB, #39D89B);
    }
    .brand { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; }
    .brand img { width: 38px; height: 38px; border-radius: 10px; }
    .brand strong { font-size: 16px; letter-spacing: .05em; }
    .brand span { color: #39B9EB; font-size: 13px; font-weight: 600; }
    h1 { font-size: 22px; font-weight: 700; margin-bottom: 8px; }
    p.sub { color: rgba(255,255,255,.7); font-size: 14.5px; line-height: 1.45; margin-bottom: 18px; }
    .pair {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 14px;
      border-radius: 14px;
      background: #22222A;
      border: 1px solid rgba(255,255,255,.08);
      margin-bottom: 18px;
    }
    .who { min-width: 0; flex: 1; }
    .who small { display: block; color: rgba(255,255,255,.5); font-size: 11px; text-transform: uppercase; letter-spacing: .05em; }
    .who strong { display: block; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .who span { font-size: 12.5px; color: #39B9EB; }
    .arrow { font-size: 20px; color: #39D89B; font-weight: 800; }
    label { display: block; font-size: 12.5px; font-weight: 600; color: rgba(255,255,255,.7); margin: 12px 0 6px; }
    select {
      width: 100%;
      padding: 11px 12px;
      border-radius: 10px;
      background: #121215;
      color: #fff;
      border: 1px solid rgba(255,255,255,.14);
      font-family: inherit;
      font-size: 14px;
      outline: none;
    }
    select:focus { border-color: #39B9EB; }
    button, a.btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      margin-top: 18px;
      padding: 13px 18px;
      border-radius: 12px;
      border: 0;
      background: #39B9EB;
      color: #08131A;
      font-family: inherit;
      font-weight: 700;
      font-size: 15px;
      cursor: pointer;
      text-decoration: none;
    }
    button:hover, a.btn:hover { background: #5DC7F0; }
    button:disabled { opacity: .55; cursor: default; }
    .ok {
      padding: 16px;
      border-radius: 14px;
      background: rgba(57,216,155,.14);
      border: 1px solid rgba(57,216,155,.42);
      color: #D1FAE5;
      font-size: 14.5px;
      line-height: 1.5;
    }
    .err {
      padding: 14px;
      border-radius: 14px;
      background: rgba(244,63,94,.16);
      border: 1px solid rgba(244,63,94,.42);
      color: #FFE4E8;
      font-size: 14px;
      line-height: 1.45;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="brand">
      <img src="/assets/resenhacast/02-app-icons/app-icon-rounded-dark.png" alt="Resenha Cast" />
      <div><strong>RESENHA CAST</strong> <span>· ResenhaX</span></div>
    </div>
    <div id="root">
      <h1>Carregando vínculo…</h1>
      <p class="sub">Verificando sua sessão no ResenhaCast e o código <code>${safeCode}</code>.</p>
    </div>
  </main>
  <script>
    (async function () {
      var code = ${jsCode};
      var root = document.getElementById('root');
      function esc(s) {
        return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
      }
      try {
        var res = await fetch('/api/discord/link/' + encodeURIComponent(code), { credentials: 'same-origin' });
        if (res.status === 401) {
          var ret = encodeURIComponent('/discord/link/' + code);
          root.innerHTML =
            '<h1>Entre no ResenhaCast primeiro</h1>' +
            '<p class="sub">Faça login na sua conta do ResenhaCast para vincular com o bot ResenhaX no Discord.</p>' +
            '<a class="btn" href="/?rc_return=' + ret + '">Fazer login / Criar conta</a>';
          return;
        }
        var data = await res.json();
        if (!res.ok) {
          root.innerHTML = '<h1>Link expirado</h1><div class="err">' + esc(data.error || 'Código inválido.') + '</div>';
          return;
        }
        var servers = (data.servers || []).filter(function (s) { return s.channels && s.channels.length > 0; });
        var html =
          '<h1>Vincular conta ao Discord</h1>' +
          '<p class="sub">Confirme o vínculo abaixo para usar <b>/share</b>, <b>/call</b> e <b>/cartinha</b> com o ResenhaX.</p>' +
          '<div class="pair">' +
            '<div class="who"><small>Discord</small><strong>' + esc(data.discordDisplayName || data.discordUsername) + '</strong><span>@' + esc(data.discordUsername) + '</span></div>' +
            '<div class="arrow">⇄</div>' +
            '<div class="who" style="text-align:right"><small>ResenhaCast</small><strong>' + esc(data.user.displayName) + '</strong><span>@' + esc(data.user.username) + '</span></div>' +
          '</div>';
        if (servers.length) {
          html +=
            '<label for="srv">Servidor principal (opcional — também editável no /configurar)</label>' +
            '<select id="srv">' +
              servers.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('') +
            '</select>' +
            '<label for="ch">Canal de voz principal</label>' +
            '<select id="ch"></select>';
        }
        html += '<button id="confirmBtn" type="button">Confirmar vínculo e salvar</button><div id="msg" style="margin-top:12px"></div>';
        root.innerHTML = html;

        var srvSel = document.getElementById('srv');
        var chSel = document.getElementById('ch');
        function fillChannels() {
          if (!srvSel || !chSel) return;
          var srv = servers.find(function (s) { return s.id === srvSel.value; }) || servers[0];
          chSel.innerHTML = (srv ? srv.channels : []).map(function (c) {
            return '<option value="' + esc(c.id) + '">🔊 ' + esc(c.name) + '</option>';
          }).join('');
        }
        if (srvSel) {
          fillChannels();
          srvSel.addEventListener('change', fillChannels);
        }

        document.getElementById('confirmBtn').addEventListener('click', async function () {
          var btn = document.getElementById('confirmBtn');
          var msg = document.getElementById('msg');
          btn.disabled = true;
          btn.textContent = 'Salvando…';
          msg.innerHTML = '';
          try {
            var body = {
              serverId: srvSel ? srvSel.value : '',
              channelId: chSel ? chSel.value : '',
              scope: 'both'
            };
            var r = await fetch('/api/discord/link/' + encodeURIComponent(code) + '/confirm', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json', 'X-ResenhaCast': '1' },
              body: JSON.stringify(body)
            });
            var out = await r.json();
            if (!r.ok) {
              msg.innerHTML = '<div class="err">' + esc(out.error || 'Erro ao salvar.') + '</div>';
              btn.disabled = false;
              btn.textContent = 'Confirmar vínculo e salvar';
              return;
            }
            root.innerHTML =
              '<h1>Tudo pronto! 🎉</h1>' +
              '<div class="ok">Sua conta do Discord foi vinculada ao <b>ResenhaCast</b>' +
              (out.configured ? ' e seu servidor/canal principal já está salvo' : '') +
              '.<br><br>Volte para o Discord e use <b>/share</b>, <b>/call</b> ou <b>/configurar</b>!</div>' +
              '<a class="btn" href="resenhacast://open">Abrir no ResenhaCast Desktop</a>';
          } catch (e) {
            msg.innerHTML = '<div class="err">Falha de rede ao confirmar vínculo.</div>';
            btn.disabled = false;
            btn.textContent = 'Confirmar vínculo e salvar';
          }
        });
      } catch (e) {
        root.innerHTML = '<h1>Erro</h1><div class="err">Não foi possível carregar os dados de vínculo.</div>';
      }
    })();
  </script>
</body>
</html>`;
}

export function attachDiscordLauncherRoutes(app: Express) {
  app.get('/open/:action', (req: Request, res: Response) => {
    const rawAction = String(req.params.action || '').toLowerCase();
    const action: 'share' | 'watch' | 'call' | 'app' =
      rawAction === 'share' || rawAction === 'watch' || rawAction === 'call' ? rawAction : 'app';

    const s = cleanParam(req.query.s);
    const c = cleanParam(req.query.c);
    const u = cleanParam(req.query.u);
    const ds = cleanParam(req.query.ds);

    const qs = new URLSearchParams();
    if (s) qs.set('s', s);
    if (c) qs.set('c', c);
    if (u) qs.set('u', u);
    if (ds) qs.set('ds', ds);
    const qsStr = qs.toString();

    const deepLink = action === 'app'
      ? 'resenhacast://open'
      : `resenhacast://${action}${qsStr ? `?${qsStr}` : ''}`;

    const webQs = new URLSearchParams(qs);
    if (action !== 'app') webQs.set('rc_action', action);
    const webFallbackUrl = action === 'app' ? '/' : `/?${webQs.toString()}`;

    const config =
      action === 'share'
        ? {
            title: 'Compartilhar tela no ResenhaCast',
            subtitle: 'Estamos abrindo o aplicativo Desktop do ResenhaCast direto no seu servidor e canal de voz configurado para iniciar a transmissão.',
            primaryLabel: '🖥️ Abrir ResenhaCast e Compartilhar',
            showWebFallback: false,
            note: 'O compartilhamento de tela pelo /share abre diretamente no aplicativo Desktop do ResenhaCast para máxima fluidez e captura de áudio.',
          }
        : action === 'watch'
          ? {
              title: 'Assistir live no ResenhaCast',
              subtitle: 'Estamos abrindo o aplicativo Desktop do ResenhaCast direto na transmissão ao vivo.',
              primaryLabel: '▶️ Abrir live no ResenhaCast Desktop',
              showWebFallback: true,
              note: 'Se você já tem o aplicativo instalado, ele abrirá automaticamente na transmissão.',
            }
          : action === 'call'
            ? {
                title: 'Entrar na call do ResenhaCast',
                subtitle: 'Estamos abrindo o aplicativo Desktop do ResenhaCast direto no canal de voz convidado.',
                primaryLabel: '🎧 Entrar na call pelo Desktop',
                showWebFallback: true,
                note: 'Você também pode baixar o aplicativo Windows ou entrar pelo navegador abaixo.',
              }
            : {
                title: 'Venha participar do ResenhaCast',
                subtitle: 'Se você já tem o aplicativo instalado, vamos abri-lo agora. Caso contrário, crie sua conta ou baixe o app para Windows.',
                primaryLabel: '🚀 Abrir no ResenhaCast Desktop',
                showWebFallback: true,
                note: 'ResenhaCast · Voz em baixa latência, lives 1080p60, Cineminha, Radinho e Cartinha.',
              };

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Frame-Options', 'DENY');
    res.type('text/html; charset=utf-8').send(
      renderOpenPage({
        action,
        deepLink,
        webFallbackUrl,
        ...config,
      }),
    );
  });

  app.get('/discord/link/:code', (req: Request, res: Response) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6,24}$/.test(code)) {
      res.status(400).type('text/plain; charset=utf-8').send('Código de vínculo inválido.');
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Frame-Options', 'DENY');
    res.type('text/html; charset=utf-8').send(renderDiscordLinkPage(code));
  });
}
