# API e realtime — comunidades

Fonte: `server/src/community.ts`. API JSON em `/api`, autenticação por cookie HttpOnly. Mutações exigem `Content-Type: application/json`, `X-ResenhaCast: 1` e mesma origem (ou `APP_ORIGIN` exata). Respostas de erro: `{error}` com status 400/401/403/404/409/429/500.

| Endpoint | Acesso e uso |
| --- | --- |
| `POST /auth/register` | Público: username, email, password; cria conta e sessão |
| `POST /auth/login` | Público: login (username/email), password |
| `GET /auth/me`, `POST /auth/logout` | Usuário autenticado; lê conta/revoga sessão |
| `PATCH /auth/me` | display_name e avatar dataURL JPG/PNG/WebP até 60.000 caracteres |
| `GET /servers`, `POST /servers` | Lista somente memberships/cria servidor privado; aceita name e icon opcional |
| `GET /servers/:id` | Membro; retorna server, categories, channels, members, voices |
| `PATCH /servers/:id` | Owner; renomear/ícone |
| `POST /servers/:id/categories` | Owner; name |
| `POST /servers/:id/channels` | Owner; name, type=text/voice, category_id opcional |
| `PATCH /channels/:id`, `DELETE /channels/:id` | Owner; renomear/excluir, com cascade de mensagens |
| `POST /servers/:id/invites` | Owner; retorna code e expires_at (7 dias) |
| `GET /invites/:code`, `POST /invites/:code/accept` | Autenticado; prévia do nome/ícone e aceite explícito |
| `GET /channels/:id/messages?before=<id>` | Membro; últimas 50, cursor exclusivo, hasMore |
| `POST /channels/:id/messages` | Membro; content de 1–4.000 caracteres |
| `PATCH /messages/:id`, `DELETE /messages/:id` | Autor, ainda membro; edição/exclusão |

Cadastro: username único case-insensitive, 3–24 letras/números/underscore; email único e formato válido; senha 8–128 caracteres. Sem verificação de email. Senhas/cookies/tokens nunca devem ser registrados. Avatares só aceitam imagens raster dataURL; texto de chat é renderizado como texto por React.

## WebSocket `/ws`

Upgrade autenticado por sessão e origem. Reutiliza a biblioteca `ws`; não há polling. `ready {userId}` indica conexão pronta, após a qual o cliente sincroniza a estrutura uma vez. Após perda de conexão, reconecta e sincroniza novamente; chamada interrompida precisa ser reaberta explicitamente.

Cliente → servidor: `voice:join {channelId}`, `voice:leave`, `voice:update {mic?,cam?,screen?,deafened?,speaking?}`, `radio:set {stationName,streamUrl,favicon?}`, `reaction {emoji}`. Campos booleanos são validados; `radio:set` aceita apenas URLs `https://` (ou string vazia para parar) e mensagens JSON inválidas retornam erro e não derrubam o processo. Payload máximo 16 KiB, máximo 20 mensagens/segundo por socket.

Servidor → cliente:

- `message:new {message}`, `message:update {message}`, `message:delete {id,channelId}`.
- `server:update`, `member:join`, `member:update`, `presence:update {userId,online}`.
- `channel:create`, `channel:update`, `channel:delete {channelId}`.
- `voice:joined {channelId,serverId,channelName,userId,lkUrl,lkToken}` somente para quem entrou.
- `voice:join {voice}`, `voice:update {voice}`, `voice:leave {userId,channelId}`, `voice:snapshot {voices}`, `voice:ended {reason?}`.
- `radio:update {channelId,radio}` (sincronia em memória do Radinho na sala de voz).
- `reaction {userId,channelId,emoji}`, `error {message}`.

Eventos de comunidade incluem serverId e são enviados apenas a membros. `voice` inclui identidade, canal/servidor, nome/avatar e flags mic/cam/screen/deafened/speaking. Presence vem de sockets ativos; estado de fala da infraestrutura RTC é anunciado pelo cliente. Heartbeat/expiração de sessão a cada 30 segundos.

HTTP `/health` permanece público e retorna ok, contagem de canais de voz ocupados/peers e uptime; não comprova funcionamento audiovisual. O protocolo antigo create/join/browse de salas anônimas não aceita conexões nesta versão.

## Anexos (migration 2)

`POST /channels/:id/attachments?name=<nome>&caption=<legenda>` usa corpo binário `application/octet-stream`, Content-Length, cookie, mesma origem e `X-ResenhaCast: 1`. Limite 25 MiB, um arquivo; cria mensagem e retorna `{message}`/201, emitindo `message:new`. Legenda opcional, até 4.000 caracteres. Mensagens incluem attachment_id/name/mime/size; mensagens antigas continuam válidas.

`GET /attachments/:id` valida membership e serve mídia com suporte a Range; `?download=1` força download. Sem sessão retorna 401; fora do servidor, 403. Apagar mensagem/canal também apaga anexo. Legenda de mensagem com anexo pode ser vazia. Tipos não reconhecidos nunca renderizam inline.
