# RESENHACAST

**Compartilha e resenha.**

> **v7 — mudança de arquitetura:** a mídia agora vai por **SFU (LiveKit numa VPS)**,
> modelo Discord — cada um envia 1 cópia, o servidor replica; 1080p multi-pessoa
> com seletor de qualidade (480/720/1080). O signaling (salas/senhas/chat/cargos)
> continua na NAS. Setup do SFU: `DEPLOY-VPS.md`. Sem o SFU configurado, salas e
> chat funcionam, mas sem áudio/vídeo. (O mesh P2P antigo saiu — era o limite de
> "upload × N" que travava telas com 3+ pessoas.)
>
> v4: temas (Light / Dark / Alto Contraste, persistidos), ícones vetoriais próprios,
> avatares SVG gerados localmente (estilo anime/gaming, sem copyright), nomes gamer,
> popup de usuário com volume voz/tela que nunca corta, sistema Host/Co-host
> (mutar, kick, parar tela, encerrar sala) e indicador verde de quem está falando.

Compartilhamento de tela P2P, sem conta, sem cadastro, sem servidor retransmitindo vídeo.
Um cria a sala, recebe um código tipo `K7X9P2`, os outros entram e assistem — com áudio.

```
Broadcaster ──WebRTC (P2P)──► Viewer 1
     │      ──WebRTC (P2P)──► Viewer 2
     │      ──WebRTC (P2P)──► Viewer N
     │
     └──WebSocket──► Servidor (só signaling: salas, SDP, ICE)
```

O servidor **nunca** vê o vídeo/áudio. Ele só apresenta os peers um ao outro.

---

## Decisões técnicas (e por quê)

### Web puro, sem Electron

O ResenhaCast é 100% web. Motivos:

1. **`getDisplayMedia` já resolve.** Chrome/Edge/Firefox têm um seletor nativo de captura (tela inteira, janela, aba) com qualidade excelente. Electron daria acesso a APIs de captura mais baixas (ex.: escolher áudio por aplicativo no Windows), mas o ganho é pequeno perto do custo.
2. **Viewer sem instalação.** O critério de sucesso é "abrir o link, digitar o código, assistir". Electron quebraria isso.
3. **Um único deploy na NAS.** Um app Electron precisaria de instalador por SO, auto-update etc.

Único preço a pagar do mundo web: **captura exige HTTPS** (ver `ACESSO-EXTERNO.md`).

### STUN: por que precisa

Na sua rede local, não precisa — os peers se acham pelo IP local.
Pela internet, cada peer está atrás de um roteador (NAT) e não sabe seu próprio endereço público. O servidor **STUN** só responde "seu endereço visto de fora é X" — não transporta mídia. Usamos STUN público e gratuito (Google/Cloudflare), configurável no `.env`.

### TURN: quando seria necessário

Se os dois lados estão atrás de NATs muito restritivos (CGNAT de operadora, firewall corporativo), o P2P direto falha. Aí só um relay **TURN** resolve — a mídia passa pelo TURN (criptografada, mas deixa de ser P2P puro). A arquitetura já está pronta: descomente o serviço `coturn` no `docker-compose.yml` e preencha `TURN_URL/TURN_USER/TURN_PASS` no `.env`. Detalhes em `ACESSO-EXTERNO.md`.

### Topologia (v2): mesh P2P simétrico

Não existe mais "host": todos são participantes iguais. Cada par de participantes mantém **uma** RTCPeerConnection carregando todos os tracks (mic + webcam + tela + áudio da tela), com renegociação dinâmica via *perfect negotiation* (padrão oficial WebRTC — resolve colisões de offer). Vários participantes podem compartilhar tela **ao mesmo tempo**.

**Honestidade sobre escala:** mesh não escala infinitamente. Cada stream seu é enviado (N−1) vezes; com tela+webcam (~3 Mbps), 5 pessoas consomem ~12 Mbps do SEU upload. Limite prático: **4–6 pessoas**. Acima disso seria necessário um SFU (servidor de mídia central) — o que quebraria a proposta P2P e o requisito de "servidor não vê a mídia".

### Áudio, eco e o "problema do Discord"

O eco clássico (mic captando o alto-falante) é tratado com `echoCancellation` + `noiseSuppression` no microfone. Já o cenário "estamos em call no Discord e minha captura de tela retransmite as vozes da call" tem um limite técnico real: **navegadores não têm API para excluir o áudio de um aplicativo específico** da captura de sistema (Electron também não resolve isso de forma confiável multiplataforma — a API de loopback por processo do Windows não é exposta). Não fingimos que resolvemos; o que fazemos de tecnicamente correto:

1. `selfBrowserSurface: "exclude"` — impossível capturar a própria aba do ResenhaCast (elimina o loop-espelho de áudio e vídeo).
2. Compartilhar uma **aba** captura só o áudio daquela aba — som de mídia limpo, sem call. A UI recomenda isso.
3. Quando você captura o **monitor inteiro com áudio** havendo mais gente na sala, a UI avisa do risco de eco e oferece o botão 🎵 para desligar só o som da tela (mic continua).
4. Mic e som da tela são tracks separados — mutar um não afeta o outro.

---

## Limitações de captura por sistema/navegador

| Ambiente | Vídeo | Áudio do sistema |
|---|---|---|
| Chrome/Edge no **Windows** | ✅ tudo | ✅ tela inteira ou aba (marque **"Compartilhar áudio do sistema"** no seletor!) |
| Chrome/Edge no **Linux** | ✅ tudo | ⚠️ só ao compartilhar uma **aba** ("Compartilhar áudio da guia") |
| Chrome/Edge no **macOS** | ✅ tudo | ⚠️ só ao compartilhar uma **aba** (macOS não expõe áudio do sistema) |
| Firefox | ✅ tudo | ❌ não captura áudio do sistema |
| Safari | ⚠️ limitado | ❌ |

**Resumo prático:** para transmitir com som, use **Chrome ou Edge** e marque a caixinha de áudio no seletor. Para jogos no Windows: compartilhe a **tela inteira** com "compartilhar áudio do sistema". O **microfone** funciona em todos (botão 🎙 na barra).

Jogos em tela cheia exclusiva (fullscreen exclusive) podem aparecer como tela preta — use modo "janela sem borda" (borderless), padrão da maioria dos jogos atuais.

---

## Rodar localmente (desenvolvimento)

Pré-requisito: Node.js 20+.

```bash
# terminal 1 — servidor de signaling (porta 3000)
cd server
npm install
npm run dev

# terminal 2 — frontend com hot reload (porta 5173)
cd client
npm install
npm run dev
```

Abra `http://localhost:5173`. Em `localhost` a captura de tela funciona **sem HTTPS** (o navegador trata localhost como contexto seguro).

Build de produção local:

```bash
cd client && npm run build   # gera server/public
cd ../server && npm run build && npm start
# abra http://localhost:3000
```

## Rodar com Docker

```bash
cp .env.example .env
docker compose up -d --build
# abra http://localhost:3000
```

---

## Estrutura

```
resenhacast/
├── client/                  # React + TypeScript + Vite
│   ├── index.html
│   ├── vite.config.ts
│   └── src/
│       ├── App.tsx          # lobby + sala (grid/foco, painel pessoas, controles)
│       ├── signaling.ts     # WebSocket com o servidor
│       ├── webrtc.ts        # PeerManager: mesh, perfect negotiation, tracks dinâmicos
│       ├── media.ts         # mic/webcam/tela locais, troca de dispositivos
│       ├── profile.ts       # nome + avatar (emoji ou foto redimensionada)
│       └── styles.css
├── server/                  # Node + TypeScript
│   └── src/index.ts         # signaling (salas, estado dos peers, relay SDP/ICE), /health, /config
├── Dockerfile               # multi-stage, imagem única
├── docker-compose.yml
├── .env.example
├── DEPLOY-NAS.md            # ← guia passo a passo para a NAS (CasaOS)
├── ACESSO-EXTERNO.md        # HTTPS, Tailscale, Cloudflare Tunnel, TURN
└── TROUBLESHOOTING.md
```

## Protocolo de signaling (resumo, v2)

Cliente → servidor: `create/join {code?, profile, state, mediaStreamId, screenStreamId}` · `state {…}` · `signal {to, data}` · `leave`
Servidor → cliente: `joined {code, id, participants}` · `peer-joined/left` · `peer-state {participant}` · `signal {from, data}` · `error`

`data` é SDP ou ICE candidate — o servidor repassa sem interpretar. Os `streamId`s anunciados permitem ao receptor distinguir "isso é a webcam/voz" de "isso é a tela".

## Privacidade

Sem contas, sem banco de dados, sem gravação, sem analytics. Salas vivem em memória e morrem quando a última pessoa sai. Avatares (foto opcional) são redimensionados a 96px no navegador e trafegam só pelo signaling — nada é gravado. Código de sala: 6 caracteres de um alfabeto de 31 (sem I/L/O/0/1) gerados com `crypto.randomBytes` ≈ 887 milhões de combinações — inviável de adivinhar. Link de convite: `https://…/?s=CODIGO`.

## Diagnóstico rápido

- `http://IP:3000/health` → `{"ok":true,"rooms":N,"peers":N}`
- Logs do servidor: `docker compose logs -f` (sala criada, viewer entrou/saiu, transmissão iniciada, peer caiu)
- Logs do navegador: F12 → Console, tudo prefixado com `[resenhacast]`
- WebRTC profundo: `chrome://webrtc-internals`
- Mais em `TROUBLESHOOTING.md`
