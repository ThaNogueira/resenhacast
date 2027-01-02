# Bot ResenhaX no Discord

O **ResenhaX** roda integrado ao backend Node do ResenhaCast (`server/src/discordBot.ts`), acessando em tempo real as chamadas de voz, prévia das transmissões de tela (`StreamRegistry`), atividade de jogos, Cineminha, Radinho e o motor do Cartinha (`server/src/cartinha.ts`).

## Comandos disponíveis

| Comando | O que faz |
| --- | --- |
| `/configurar [escopo]` | Vincula sua conta do ResenhaCast ao Discord (com verificação autenticada) e permite escolher o **servidor principal** e o **canal de voz principal** (para o servidor inteiro do Discord ou como padrão pessoal). |
| `/share` | Desenha um widget PNG no estilo ResenhaCast avisando que você iniciou um compartilhamento de tela, com botão **Assistir** para a galera e **Compartilhar** exclusivo para você (além de um link privado 1-clique que abre direto o **ResenhaCast Desktop** já iniciando a captura de tela no canal configurado). Quando a tela começa, o widget muda automaticamente para **AO VIVO** com o nome do jogo/janela, prévia real da tela, espectadores e quem está na call, atualizando continuamente até a live encerrar. |
| `/call` | Desenha um widget PNG convidando a galera para o canal de voz configurado, mostrando ícone do servidor, participantes conectados, status de microfone/live/jogo, Cineminha/Radinho e botão **Entrar na call** (abre o app Desktop direto na sala). Atualiza automaticamente enquanto a call acontece. |
| `/cartinha [apelido]` | Usa o mesmo motor verificado do ResenhaCast para desenhar em PNG o cartão completo do perfil público do Cartinha (capa, avatar + moldura, Cartinha+, tags, bio, estatísticas, raridades, obra completa hexagonal, medalha e o **Chaveiro / Porta-Chaveiro** completo com navegação de páginas e atualização). Se omitir `@apelido`, usa o Cartinha vinculado à sua conta do ResenhaCast. |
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
```

Sem `DISCORD_BOT_TOKEN`, o servidor do ResenhaCast sobe normalmente com o bot desativado.

## Validação local

```powershell
cd F:\resnehudo
npm --prefix server run build
npm --prefix client run build
node scripts/discord-bot-test.mjs
```
