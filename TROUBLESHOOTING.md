# TROUBLESHOOTING — diagnóstico rápido

## "O áudio da tela abaixa sozinho quando alguém fala"

O ResenhaCast **não** altera volume automaticamente — voz e áudio de tela são
canais 100% independentes (verifique: os sliders não se mexem). Esse ducking
vem do sistema operacional:

- **Windows:** Painel de Controle → Som → aba **Comunicações** → marque
  **"Não fazer nada"**. (O padrão do Windows reduz outros sons em 80% quando
  detecta um microfone de chamada ativo.)
- **Android:** o sistema reduz mídia quando outro áudio começa (audio focus) —
  comportamento do SO, sem controle via navegador.

Ferramentas que você vai usar:

- **Logs do servidor:** `cd ~/resenhacast && docker compose logs -f` (detalhe máximo: `LOG_LEVEL=debug` no `.env` + `docker compose restart`)
- **Health check:** `curl http://localhost:3000/health` na NAS, ou `http://IP-DA-NAS:3000/health` no navegador
- **Console do navegador:** F12 → Console — tudo do app tem prefixo `[resenhacast]`
- **Raio-X do WebRTC:** abra `chrome://webrtc-internals` numa aba antes de conectar

---

## 1. "O servidor está funcionando?"

```bash
docker compose ps          # deve mostrar Up (healthy)
curl http://localhost:3000/health
```

- `{"ok":true,...}` → servidor ok, pule para o item 2.
- Container `Restarting` → `docker compose logs --tail 50` e leia o erro.
- `curl: connection refused` → container parado: `docker compose up -d`.
- Abre na NAS mas não no PC → firewall/rede: confira o IP (`hostname -I`) e se PC e NAS estão na mesma rede.

## 2. "O WebSocket está funcionando?"

Abra o site, F12 → Console. Deve aparecer `[resenhacast] websocket conectado` ao criar/entrar numa sala.

- `Não consegui falar com o servidor` → aba Network (F12) → filtro WS → veja o status da conexão `/ws`. Se estiver atrás de proxy próprio, ele precisa suportar upgrade de WebSocket (Cloudflare Tunnel e Tailscale suportam de fábrica).

## 3. "A sala foi criada? O viewer entrou?"

Logs do servidor contam a história inteira:

```
INFO  [K7X9P2] sala criada
INFO  [K7X9P2] viewer entrou (1 assistindo)
INFO  [K7X9P2] transmissão INICIADA
INFO  [K7X9P2] viewer saiu (0 assistindo)
INFO  [K7X9P2] host saiu — sala encerrada
```

- "Sala não encontrada" para um código certo → a sala morreu (o host fechou a aba ou caiu — a sala só existe enquanto o host está conectado).

## 4. "O botão de compartilhar tela não funciona"

Causa nº 1 disparada: **você está em `http://` (sem HTTPS)**. O navegador bloqueia `getDisplayMedia` fora de contexto seguro. O app mostra um toast explicando. Solução: `DEPLOY-NAS.md` passo 12 (certificado local ou chrome://flags). Em `localhost` funciona sempre.

- Seletor abriu e você cancelou → sem erro, é só clicar de novo.
- macOS: dê permissão de gravação de tela ao navegador em Ajustes → Privacidade → Gravação de Tela.

## 5. "O WebRTC conectou?"

Console do **viewer**:

```
[resenhacast] conexão: connecting
[resenhacast] conexão: connected      ← sucesso
[resenhacast] stream recebido: video+audio
```

Console do **broadcaster**: `viewer ab12cd: connected`. A barra inferior também mostra o status.

- Preso em `connecting` → `failed`: veja item 7 (STUN/NAT).
- `connected` mas tela preta: veja item 8.

## 6. "O peer caiu?"

- Viewer caiu → broadcaster loga `viewer ab12cd: disconnected` e o servidor loga `viewer saiu`. Se fechou sem avisar, o heartbeat do servidor derruba em até 60s: `peer sem resposta — desconectando`.
- Host caiu → viewers recebem "O host encerrou a sala" e voltam para a home.

## 7. "Erro de STUN / conexão P2P falha"

Sintomas: status `failed`, console com `conexão P2P falhou (possível NAT/firewall — TURN resolveria)`.

Diagnóstico com `chrome://webrtc-internals`: procure os pares de candidatos ICE.

- Só candidatos `host` e nada conecta (mesma rede): algum firewall/VLAN/"AP isolation" no roteador está bloqueando tráfego entre dispositivos.
- Nenhum candidato `srflx` aparece: STUN inacessível (rede bloqueia UDP para fora — comum em rede corporativa). Teste `https://IP:3000/config` para conferir os STUN configurados.
- Candidatos `srflx` existem mas não conecta (redes diferentes): NAT restritivo/CGNAT dos dois lados → precisa de TURN (`ACESSO-EXTERNO.md`, seção TURN) ou use Tailscale.

## 8. "Vídeo ok, mas sem áudio" (ou tela preta)

Sem áudio — na ordem de probabilidade:

1. Viewer está mudo: o overlay **🔊 ATIVAR SOM** apareceu? Clique nele (navegadores bloqueiam autoplay com som).
2. Broadcaster não marcou **"Compartilhar áudio do sistema/da guia"** no seletor de captura — a barra mostra "Sem áudio do sistema" nesse caso. Pare e compartilhe de novo marcando a caixinha.
3. SO/navegador não suporta (macOS/Linux tela inteira, Firefox) → compartilhe uma **aba** ou use o microfone. Tabela completa no `README.md`.
4. Botões 🔊/🎙 da barra estão em "mudo" no broadcaster.

Tela preta: jogo em fullscreen exclusivo (use borderless) ou janela minimizada (Windows não captura janela minimizada), ou conteúdo protegido por DRM (Netflix etc. fica preto de propósito).

## 9. Vídeo travando / qualidade ruim

- O upload de quem transmite é o gargalo: cada viewer custa uma cópia do stream (~2–4 Mbps cada em 1080p). 3 viewers ≈ 6–12 Mbps de upload.
- Prefira cabo de rede a Wi-Fi para quem transmite.
- Reduza a resolução da tela compartilhada ou compartilhe uma janela menor.

## 10. Reset geral (o "desliga e liga")

```bash
cd ~/resenhacast
docker compose down
docker compose up -d --build
docker compose logs -f
```

E se quiser começar do zero absoluto (apaga imagens antigas):

```bash
docker compose down --rmi local
docker compose up -d --build
```
