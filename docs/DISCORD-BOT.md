# Bot ResenhaX no Discord

O **ResenhaX** roda em um **contêiner Docker independente (`resenhax`)** separado do servidor principal do ResenhaCast (`resenhacast`), usando a imagem dedicada [`Dockerfile.bot`](../Dockerfile.bot) e o manifesto [`vps/compose.bot.yml`](../vps/compose.bot.yml).

Essa separação permite atualizar, reiniciar e evoluir o bot sem desconectar nenhuma chamada de voz ou live em andamento no ResenhaCast. Em desenvolvimento local, o bot também pode rodar embarcado no processo do servidor quando `DISCORD_BOT_STANDALONE` não está em `1`.

A comunicação entre `resenhax` e `resenhacast` ocorre exclusivamente pela rede interna privada do Docker (`http://resenhacast:3000/internal/discord/*` + SSE em tempo real), protegida por:
1. Bloqueio de cabeçalhos `X-Forwarded-*` e validação de origem em rede privada (retorna `404` se acessada via proxy público/Caddy).
2. Segredo compartilhado de 256 bits (`X-ResenhaX-Secret` / `DISCORD_BRIDGE_SECRET`) com comparação `timingSafeEqual`.
3. Escrita única no SQLite mantida exclusivamente no contêiner `resenhacast`, evitando disputas de lock WAL.

## Comandos disponíveis

| Comando | O que faz |
| --- | --- |
| `/configurar [escopo]` | Vincula sua conta do ResenhaCast ao Discord (com verificação autenticada) e permite escolher o **servidor principal** e o **canal de voz principal** (para o servidor inteiro do Discord ou como padrão pessoal). |
| `/share` | Desenha um widget PNG no estilo ResenhaCast avisando que você iniciou um compartilhamento de tela, com botão **Assistir** para a galera e **Compartilhar** exclusivo para você (além de um link privado 1-clique que abre direto o **ResenhaCast Desktop** já iniciando a captura de tela no canal configurado). Quando a tela começa, o widget muda automaticamente para **AO VIVO** com o nome do jogo/janela, prévia real da tela, espectadores e quem está na call, atualizando continuamente até a live encerrar. |
| `/call` | Desenha um widget PNG convidando a galera para o canal de voz configurado, mostrando ícone do servidor, participantes conectados, status de microfone/live/jogo, Cineminha/Radinho e botão **Entrar na call** (abre o app Desktop direto na sala). Atualiza automaticamente enquanto a call acontece. |
| `/cartinha [apelido]` | Usa o mesmo motor verificado do ResenhaCast para desenhar em PNG o cartão completo do perfil público do Cartinha (capa, avatar + moldura, Cartinha+, tags, bio, estatísticas, raridades, obra completa hexagonal, medalha e o **Chaveiro / Porta-Chaveiro** completo com navegação de páginas e atualização). Se omitir `@apelido`, usa o Cartinha vinculado à sua conta do ResenhaCast. |
| `/cartinha-aviso` | Configura o canal de texto e o cargo (ex.: `@Cartinha`) para receber avisos automáticos em Components V2 com um **personagem PNG aleatório** (`server/assets/cartinha-chars/`, 26 personagens de Frieren, JoJo, LoL, One Piece, Overlord, Attack on Titan, Death Note, Cyberpunk 2077 e FNAF) em todas as 4 janelas oficiais de reset do Cartinha (`00:00`, `08:00`, `14:00` e `20:00` — Horário de Brasília), com botão de teste imediato. |
| `/janela` | Gera uma **prévia animada em GIF (`GIF89a`)** com personagem aleatório, barra de progresso proporcional à hora exata atual dentro do ciclo `00:00 → 08:00 → 14:00 → 20:00 → 00:00` e contagem regressiva em tempo real (atualização ao vivo + timestamp nativo `<t:...:R>`), com botões para atualizar e sortear outro personagem. |
| `/resenha` | Desenha um cartão hero oficial do ResenhaCast com a paleta `#121215` / `#39B9EB` / `#39D89B`, mascote e wordmark oficiais, além de botões para abrir direto no app (`resenhacast://open`), acessar o site ou baixar o instalador Windows. |

## Deep-linking (`resenhacast://`)

Botões de link no Discord aceitam apenas `https://`. Por isso os botões apontam para o **Smart Launcher** em `https://app.resenhacast.online/open/<ação>`, que dispara imediatamente o protocolo nativo `resenhacast://` registrado pelo instalador Windows do ResenhaCast Desktop:

- `/open/share?s=<srv>&c=<ch>&ds=<sess>` → `resenhacast://share?...` (abre o aplicativo Desktop focado, entra no canal de voz, vincula a sessão do widget e abre o seletor de captura de tela).
- `/open/watch?s=<srv>&c=<ch>&u=<uid>&ds=<sess>` → `resenhacast://watch?...` (abre o aplicativo Desktop já assistindo a transmissão ao vivo).
- `/open/call?s=<srv>&c=<ch>` → `resenhacast://call?...` (abre o aplicativo Desktop direto na chamada).
- `/open/app` → `resenhacast://open` (abre o aplicativo se instalado, com botões para acessar o site ou baixar o instalador Windows).

> O protocolo `resenhacast://` é registrado automaticamente ao instalar ou executar o **ResenhaCast Desktop** atualizado no Windows.

## Configuração no Discord Developer Portal

1. Acesse [Discord Developer Portal](https://discord.com/developers/applications) e crie uma aplicação chamada **ResenhaX** (ou reutilize a aplicação oficial do ResenhaCast).
2. Em **General Information**, opcionalmente defina o avatar do bot usando `client/public/assets/resenhacast/02-app-icons/avatar-circular-dark.png`.
3. Em **Bot**:
   - Clique em **Reset Token** e copie o token para a variável `DISCORD_BOT_TOKEN` no `.env` (nunca versione o token no Git).
   - **Nenhuma Privileged Gateway Intent é necessária** — o bot usa apenas `Guilds` e Slash Commands.
4. Em **OAuth2 → URL Generator**:
   - Scopes: marque `bot` e `applications.commands`.
   - Bot Permissions: marque `View Channels`, `Send Messages`, `Attach Files` e `Embed Links`.
   - Abra a URL gerada e adicione o **ResenhaX** aos servidores desejados.

## Variáveis de ambiente

No `.env` local ou em `/opt/resenhacast/.env` na VPS:

```dotenv
DISCORD_BOT_TOKEN=seu_token_secreto_aqui
# Opcional: auto-detectado a partir do token se omitido
# DISCORD_CLIENT_ID=
# Opcional: registra comandos instantaneamente apenas numa guild durante testes locais
# DISCORD_DEV_GUILD_ID=
# Obrigatório para o modo separado (contêiner resenhax): gere com `openssl rand -hex 32`
DISCORD_BRIDGE_SECRET=segredo_hex_de_32_bytes
```

No contêiner `resenhacast` (`vps/compose.app.yml`), `DISCORD_BOT_STANDALONE=1` desativa o bot interno e mantém apenas a ponte `/internal/discord/*`. No contêiner `resenhax` (`vps/compose.bot.yml`), `RESENHACAST_INTERNAL_URL=http://resenhacast:3000` conecta à ponte interna.

Sem `DISCORD_BOT_TOKEN`, o servidor do ResenhaCast sobe normalmente com o bot desativado.

## Atualizando somente o bot na VPS (sem derrubar calls)

Quando uma mudança alterar apenas o bot (`discordBot.ts`, `discordRender.ts`, `discordIcons.ts`, `server/assets/`, etc.) sem exigir nova migration nem alteração no app Web/API:

```bash
# No shell root da VPS, com $REV e $RELEASE extraídos via git archive:
docker build -f "$RELEASE/Dockerfile.bot" --label "org.opencontainers.image.revision=$REV" -t "resenhax:$REV" "$RELEASE"
export RESENHAX_IMAGE="resenhax:$REV"
export RESENHACAST_ENV_FILE=/opt/resenhacast/.env
docker compose -p vps -f "$RELEASE/vps/compose.bot.yml" up -d --no-deps resenhax
```

O contêiner `resenhacast`, o `livekit` e as chamadas em andamento permanecem intactos.

## Validação local

```powershell
cd F:\resnehudo
npm --prefix server run build
npm --prefix client run build
node scripts/discord-bot-test.mjs
```
