# API e realtime — comunidades

## Música no perfil

As rotas abaixo usam a sessão normal e as proteções de origem e cabeçalho da API. Apenas o retorno do provedor aceita um navegador sem sessão. `:provider` aceita `spotify` ou `lastfm`. Consulte [MUSICA.md](MUSICA.md) para configurar os serviços.

| Rota | Efeito |
| --- | --- |
| `GET /api/music` | Lista os serviços com configuração, vínculo, nome da conta quando disponível, compartilhamento e erro. |
| `POST /api/music/:provider/start` | Inicia autorização e devolve `url`. Substitui a autorização pendente do usuário. |
| `GET /api/music/callback/:provider` | Valida o `state` de uso único e troca o código ou token. Exibe um PIN sem vincular a conta. |
| `POST /api/music/:provider/confirm` | Recebe `pin` como string de seis dígitos na sessão original. Até cinco tentativas em dez minutos desde o início. O vínculo começa privado. |
| `PUT /api/music/source` | Recebe `provider` com o nome da fonte conectada ou `null` para ocultar a música. |
| `DELETE /api/music/:provider` | Remove o vínculo e interrompe a exibição se a fonte estiver ativa. |

O evento WebSocket `music:sync` substitui a lista inteira. `tracks` contém pares `[userId, faixa]` autorizados para quem recebe. A faixa inclui `provider`, `title`, `artist`, `album`, `cover`, `url` e, se disponíveis, `startedAt` (época Unix em ms) e `durationMs`. Uma lista vazia limpa os cartões. Limpe também ao perder a conexão, sair da conta ou receber `ready`.

O detalhe de servidor inclui `cinemaChannels`, uma lista dos IDs de canais com sessão. O evento `cinema:presence` informa apenas `serverId`, `channelId` e `active` aos membros quando uma sessão começa ou termina, inclusive na saída do último participante. O Cinex é um bot visual, sem conta, token de voz ou privilégios. O catálogo e o estado de reprodução continuam restritos à chamada. Uma pausa mantém o bot no canal.

O servidor normaliza o estado de voz antes de distribuí-lo. Com `deafened` ativo, `mic` é falso. Com microfone desligado, `speaking` é falso.

## Transmissões independentes, espectadores e miniaturas (em memória)

- `GET /api/servers/:id` inclui `streamViewers` e `streamThumbs` indexados por canal de voz e `streamKey` (`screen:<userId>` ou `cinema:<channelId>`).
- `POST /api/streams/thumb/:channelId/:kind/:targetId` recebe `{ dataUrl }` (JPEG/WebP até 96 KiB). Para `screen`, exige ser o transmissor ativo no canal; para `cinema`, exige estar conectado à chamada com sessão ativa.
- `GET /api/streams/thumb/:serverId/:channelId/:kind/:targetId` exige sessão válida e membership do servidor; retorna a imagem estática em cache ou `204` se ausente.
- Eventos WebSocket cliente → servidor: `stream:watch { streamKey }`, `stream:unwatch { streamKey }` e `screenLabel` opcional em `voice:update`.
- Eventos WebSocket servidor → cliente: `stream:snapshot { channelId, serverId, viewers, thumbs }`, `stream:viewers { serverId, channelId, streamKey, viewers }`, `stream:thumb { serverId, channelId, streamKey, updatedAt }` (`0` indica remoção) e `stream:viewer-sound { channelId, streamKey, action: 'join'|'leave', userId }` (enviado apenas ao responsável pela transmissão/Cineminha).

## Magnet Links no Cineminha

- `GET /api/cinema/:channel/magnet` retorna `{ magnet, engineAvailable }`.
- `POST /api/cinema/:channel/magnet/start` recebe `{ uri }` (`magnet:?xt=urn:btih:...`).
- `POST /api/cinema/:channel/magnet/select` recebe `{ index }` para torrents com múltiplos arquivos de vídeo.
- `POST /api/cinema/:channel/magnet/stop` encerra a sessão e solicita limpeza dos arquivos temporários.
- `GET /api/cinema/:channel/magnet/stream` entrega o vídeo selecionado com suporte a HTTP `Range` (206).
- Evento WS servidor → cliente: `cinema:magnet { channelId, magnet }`.

## Cineminha (migration 9)

Prefixo `/api/cinema/:channel`. Exige sessão válida, participação no servidor e conexão de voz no canal com a mesma sessão. Mantém a verificação de origem e o header `X-ResenhaCast: 1` nas mutações. O autor e quem gerencia canais podem editar itens e excluir pastas. Para apagar um vídeo é preciso ser dono do servidor ou ter a permissão Administrador.

- `GET /` entrega pastas, vídeos, qualidades, disponibilidade do TMDB, bytes livres e estado. `POST /folders` recebe name. `DELETE /folders/:id` mantém os vídeos sem pasta.
- `POST /uploads` recebe title, folder, size em bytes e fingerprint. Retorna id, offset e block. `POST /uploads/:id/:offset` recebe octet-stream com Content-Length exato do próximo bloco ou resto e devolve o próximo offset. Repetir a abertura com a mesma identificação retoma o envio do mesmo usuário e canal. 409 indica conflito, 507 indica espaço insuficiente.
- `PATCH /videos/:id` recebe title e folder. O catálogo retorna `canDeleteVideos` para exibir a ação de exclusão separadamente de `editable`. `DELETE /videos/:id` revalida a permissão Administrador no servidor do canal e responde 403 sem ela, inclusive ao autor. Se aprovado, encerra a sessão desse vídeo, remove o registro e solicita a remoção dos arquivos. `POST /videos/:id/quality` recebe height. `GET /videos/:id/{cover|original|altura}` aceita Range.
- `GET /state` e o evento WS `cinema:state` entregam now em ms, version e session nula ou contendo id do vídeo, position e duration em segundos, playing, at em ms e version. `POST /control` aceita command=start, id e resume opcional. Para play, pause, seek ou stop, envie id e version atuais. Seek exige position. Comando desatualizado recebe 409. O WS entrega o estado ao entrar, após comandos e durante a execução. `cinema:library` sinaliza atualização de catálogo. Ambos incluem channelId.

Fonte: `server/src/community.ts`. API JSON em `/api`, autenticação por cookie HttpOnly. Mutações exigem `Content-Type: application/json`, `X-ResenhaCast: 1` e mesma origem (ou `APP_ORIGIN` exata). Respostas de erro: `{error}` com status 400/401/403/404/409/429/500.

| Endpoint | Acesso e uso |
| --- | --- |
| `POST /auth/register` | Público: username, email, password; cria conta e sessão |
| `POST /auth/login` | Público: login (username/email), password |
| `POST /auth/reset-password` | Recebe `token` e `password` (8–128 caracteres). Uso único, sem login automático. Retorna 400 para link expirado, inválido ou usado. |
| `GET /auth/me`, `POST /auth/logout` | Usuário autenticado; lê conta/revoga sessão |
| `PUT /auth/me/presence` | Define preferência de presença (`online`, `idle`, `dnd`, `invisible`) e propaga `presence:update` |
| `PUT /auth/me/activity`, `GET /activity-icon/:hash` | Atualiza ou limpa a atividade de jogo em memória (`name`, `details?`, `startedAt`, `steamAppId?`, `extraCount?` e `iconDataUrl?` PNG/JPEG/WebP <= 48 KB) vinculada ao WebSocket ativo. O corpo inclui o `clientId` de `ready`, `activity` (objeto ou `null`) e `iconDataUrl` opcional. Uma conexão inválida ou de outra sessão retorna 409. Somente amigos e membros em comum, sem bloqueio e fora do modo Invisível, veem o jogo e o ícone de outra pessoa |
| `PATCH /auth/me` | `display_name`, avatar/banner dataURL JPG/PNG/WebP ou preset de banner (payload JSON até 350 KB), `bio` (300), `custom_status` (60), `pronouns`, `profile_color` e `profile_tag` |
| `GET /users/:id/profile` | Autenticado (exige vínculo prévio: próprio usuário, amigo ou servidor em comum); perfil completo, relação/datas, amigos e servidores mútuos, nota privada do leitor e `cartinha` (quando conectado e visível) |
| `GET /connections/cartinha`, `PATCH /connections/cartinha`, `DELETE /connections/cartinha` | Estado do vínculo, exibição no perfil e desvinculação. Ocultar a associação não altera a visibilidade de um álbum público no Cartinha. |
| `POST /connections/cartinha/challenge`, `POST /connections/cartinha/verify`, `POST /connections/cartinha/sync` | Os dois primeiros recebem `{nickname}`. O servidor confere o código na bio, a conta local e o ID estável. O último permite atualizar após 60 s. |
| `POST /cartinha/player/:nickname/:id` | Interação com o cartão. Janela de 20 min ou 60 s com `{force:true}`. A abertura explícita do perfil usa `?cartinha=open`. GET do cartão e imagens com `?preview=1` usam apenas cache local. |
| `GET /cartinha/player/:nickname/:id`, `GET /cartinha/asset/:nickname/:id/:assetHash` | Exigem sessão do ResenhaCast. O comando `/cartinha @apelido` entrega a referência ao álbum público. O servidor confere a chave do jogador e só serve imagens cadastradas na vitrine. 503 em manutenção. |
| `PUT /users/:id/note` | Salva/limpa nota privada (até 250 chars) visível apenas ao usuário autenticado |
| `GET /friends` | Lista amigos aceitos, solicitações recebidas/enviadas e bloqueios ativos |
| `POST /friends/request` | Envia pedido por `userId` ou `username`; aceita automaticamente se já houver solicitação inversa |
| `POST /friends/:userId/accept`, `DELETE /friends/:userId` | Aceita solicitação recebida ou cancela/recusa/desfaz amizade |
| `POST /users/:userId/block`, `DELETE /users/:userId/block` | Bloqueia (remove amizade/pendências) ou desbloqueia usuário |
| `GET /dms`, `POST /dms`, `DELETE /dms/:id` | Lista DMs visíveis, abre/cria thread 1:1 com `{userId}` (requer amizade ou servidor em comum e ausência de bloqueio) ou oculta thread da barra lateral |
| `GET /dms/:id/messages?before=<id>`, `POST /dms/:id/messages` | Participante; histórico paginado (50) e envio de DM com `reply_to_id` opcional e verificação de bloqueio |
| `PATCH /dm/messages/:id`, `DELETE /dm/messages/:id`, `POST /dm/messages/:id/reactions` | Edição/exclusão pelo autor ou toggle de reação emoji em DM |
| `GET /embeds/youtube/:id` | Autenticado; ID de vídeo YouTube com 11 caracteres; retorna título, autoria e thumbnail normalizados via endpoint oEmbed fixo |
| `GET /embeds/fxtwitter/:id` | Autenticado; ID numérico de post X/Twitter (2–20 dígitos); retorna post/mídia normalizados pela API FxTwitter fixa |
| `GET /embeds/fxtwitter/:id/media` | Autenticado; transmite somente vídeo HTTPS de `*.twimg.com` previamente obtido para o post, com suporte a `Range`/206 para o player |
| `GET /embeds/instagram/:id` | Autenticado; shortcode de Reel (5–40 caracteres); retorna metadados normalizados somente da rota fixa `oginstagram.com/reel/:id/` |
| `GET /embeds/instagram/:id/media` | Autenticado. Parte de `https://oginstagram.com/offload/:id/1` validado e permite um redirecionamento HTTPS para subdomínio de `cdninstagram.com` ou `fbcdn.net`, com suporte a `Range`/206 |
| `GET /servers`, `POST /servers` | Lista somente memberships/cria servidor privado; aceita name e icon opcional |
| `GET /servers/:id` | Membro; retorna server, categories, channels, members (com campos de perfil estendidos), voices |
| `PATCH /servers/:id` | Owner; renomear/ícone |
| `POST /servers/:id/categories` | Owner; name |
| `PATCH /categories/:id`, `DELETE /categories/:id` | Owner; renomear ou remover categoria (desvincula canais sem apagar histórico) |
| `POST /servers/:id/channels` | Owner; name, type=text/voice, category_id opcional |
| `PATCH /channels/:id`, `DELETE /channels/:id` | Owner; renomear/excluir, com cascade de mensagens |
| `GET /servers/:id/invites`, `POST /servers/:id/invites` | Owner; lista ou cria convite (`code`, `expires_at` 7 dias) |
| `DELETE /invites/:code` | Owner; revoga convite |
| `DELETE /servers/:id/members/:userId` | Owner remove membro (exceto o próprio owner) ou próprio membro sai do servidor |
| `GET /invites/:code`, `POST /invites/:code/accept` | Autenticado; prévia do nome/ícone, total de membros e flag de membership do leitor; aceite explícito |
| `GET /channels/:id/messages?before=<id>` | Membro; últimas 50 com `reply_to` e `reactions` agregadas, cursor exclusivo, `hasMore` |
| `POST /channels/:id/messages` | Membro; content de 1–4.000 caracteres e `reply_to_id` opcional no mesmo canal |
| `PATCH /messages/:id`, `DELETE /messages/:id` | Autor, ainda membro; edição/exclusão |
| `POST /messages/:id/reactions` | Membro; toggle de reação emoji Unicode ou personalizado (`ce:<uuid>:<nome>`, 1–72 chars) na mensagem |
| `POST /auth/me/media?kind=avatar\|banner` | Autenticado; upload binário (até 5 MB) de GIF animado ou imagem para avatar/banner (`/api/user-media/:id`) |
| `GET /expressions` | Autenticado; lista todos os emojis, figurinhas e efeitos sonoros dos servidores dos quais o usuário participa |
| `POST /servers/:id/emojis`, `PATCH/DELETE /servers/:id/emojis/:emojiId` | Membro autorizado (`MANAGE_EXPRESSIONS` ou `allow_member_expressions`); upload (até 2 MB), renomeação e remoção de emojis (`/api/emojis/:id`) |
| `POST /servers/:id/stickers`, `DELETE /servers/:id/stickers/:stickerId` | Membro autorizado. Imagens até 4 MB ou MP4, MOV e WebM com áudio até 8 segundos e 25 MB. Vídeos viram MP4 H.264/AAC de até 320 px e usam `[sticker-sound:uuid:nome]`. Leitura por `/api/stickers/:id`. |
| `POST /servers/:id/sounds`, `DELETE /servers/:id/sounds/:soundId` | Membro autorizado; upload (MP3/OGG/WAV até 3 MB) e remoção de efeitos sonoros (`/api/sounds/:id`) |
| `GET /gifs/search`, `GET /gifs/trending`, `GET/POST /gifs/favorites`, `POST /gifs/upload` | Autenticado; busca multi-fonte (ResenhaCast, Tenor, GIPHY, Klipy), favoritos por usuário e upload na biblioteca comunitária (`/api/gifs/file/:id`) |
| `GET/POST/PATCH/DELETE /servers/:id/roles`, `PUT /servers/:id/members/:userId/roles` | Membro lê; `MANAGE_ROLES` cria/edita/exclui cargos com cor, hoist e permissões granulares e atribui cargos a membros |
| `GET/POST/DELETE /servers/:id/bans` | `BAN_MEMBERS`; lista banimentos, bane (expulsando da voz e impedindo reentrada via convite) e desbane |
| `GET /servers/:id/audit-logs` | `MANAGE_SERVER` / `MANAGE_ROLES` / `BAN_MEMBERS`; últimos 100 eventos de auditoria do servidor |

Cadastro: username único case-insensitive, 3–24 letras/números/underscore; email único e formato válido; senha 8–128 caracteres. Sem verificação de email. Senhas/cookies/tokens nunca devem ser registrados. Avatares e banners personalizados aceitam imagens raster dataURL, mídia animada enviada em `/api/user-media/:id` ou URLs permitidas da galeria de GIFs; texto de chat é renderizado como texto por React (com tokens validados para emojis personalizados e figurinhas).

Embeds são leitura autenticada e não aceitam URL arbitrária: somente o provedor/ID validado acima é resolvido, com timeout de 7 segundos (10 segundos para o HTML de Reel), cache em memória de 10 minutos e máximo de 40 consultas novas por usuário/minuto. A resposta é reduzida a texto, autoria, contagens e URLs HTTPS de mídia. A mídia encaminhada pelo app é vídeo FxTwitter de `*.twimg.com` ou vídeo de Reel retornado por `oginstagram.com/offload/:shortcode/...`, sempre já validado para o ID solicitado e apenas para compatibilidade do player/Referer; não há proxy genérico nem persistência de metadados.

## WebSocket `/ws`

Upgrade autenticado por sessão e origem. Reutiliza a biblioteca `ws`; não há polling. `ready {userId,clientId}` indica conexão pronta, após a qual o cliente sincroniza a estrutura uma vez. Após perda de conexão, reconecta e sincroniza novamente; chamada interrompida precisa ser reaberta explicitamente.

Cliente → servidor: `voice:join {channelId}`, `voice:leave`, `voice:update {mic?,cam?,screen?,deafened?,speaking?}`, `typing:start {channelId?, dmThreadId?}`, `radio:set {stationName,streamUrl,favicon?}`, `reaction {emoji}`, `soundboard:play {soundId}`. Campos booleanos são validados; `radio:set` aceita apenas URLs `https://` (ou string vazia para parar) e mensagens JSON inválidas retornam erro e não derrubam o processo. Payload máximo 16 KiB, máximo 20 mensagens/segundo por socket.

Servidor → cliente:

- `message:new {message, mentions?, channelName?, serverName?}` (`mentions {everyone,here,roleIds,userIds}` resolvido no servidor; sintaxe de texto `@usuario`, `<@&roleId>`, `@everyone`, `@here`; código é ignorado e o autor é excluído), `message:update {message}`, `message:delete {id,channelId}`, `message:react {serverId,channelId,messageId,reactions}`.
- `typing {serverId,channelId,userId,displayName}`.
- `dm:new {threadId,message}`, `dm:update {threadId,message}`, `dm:delete {id,threadId}`, `dm:react {threadId,messageId,reactions}`, `dm:typing {threadId,userId,displayName}`.
- `friend:update`, `user:update {user}`.
- `server:update`, `expressions:update {serverId}`, `member:join`, `member:leave`, `member:update`, `presence:update {userId,online,presence_status,activity}`. A própria conta recebe `self:activity {activity}` mesmo quando está invisível.
- `category:create`, `category:update`, `category:delete {categoryId}`.
- `channel:create`, `channel:update`, `channel:delete {channelId}`.
- `voice:joined {channelId,serverId,channelName,userId,lkUrl,lkToken}` somente para quem entrou.
- `voice:join {voice}`, `voice:update {voice}`, `voice:leave {userId,channelId}`, `voice:snapshot {voices}`, `voice:ended {reason?}`. O servidor só redistribui `voice:update` quando algum booleano muda. O cliente não deve depender de eco para valores repetidos.
- `radio:update {channelId,radio}` (sincronia em memória do Radinho na sala de voz).
- `soundboard:play {channelId,serverId,soundId,soundName,emoji,volume,url,userId,displayName}`.
- `reaction {userId,channelId,emoji}`, `error {message}`.

Eventos de comunidade incluem serverId e são enviados apenas a membros. `voice` inclui identidade, canal/servidor, nome/avatar e flags mic/cam/screen/deafened/speaking. Presence vem de sockets ativos; estado de fala da infraestrutura RTC é anunciado pelo cliente. Heartbeat/expiração de sessão a cada 30 segundos.

HTTP `/health` permanece público e retorna ok, contagem de canais de voz ocupados/peers e uptime; não comprova funcionamento audiovisual. O protocolo antigo create/join/browse de salas anônimas não aceita conexões nesta versão.

## Anexos (migrations 2 e 4)

`POST /channels/:id/attachments?name=<nome>&caption=<legenda>` e `POST /dms/:id/attachments?name=<nome>&caption=<legenda>` usam corpo binário `application/octet-stream`, Content-Length, cookie, mesma origem e `X-ResenhaCast: 1`. Limite 25 MiB, um arquivo; cria mensagem e retorna `{message}`/201, emitindo `message:new` ou `dm:new`. Legenda opcional, até 4.000 caracteres. Mensagens incluem attachment_id/name/mime/size; mensagens antigas continuam válidas. GIFs enviados em canais de texto (não em DMs privadas) também são indexados automaticamente na biblioteca comunitária de GIFs.

`GET /attachments/:id` valida membership e `GET /dm/attachments/:id` valida participação no thread de DM, servindo mídia com suporte a Range (`?download=1` força download). Sem sessão retorna 401; fora do servidor/DM, 403. Apagar mensagem/canal também apaga anexo. Legenda de mensagem com anexo pode ser vazia. Tipos não reconhecidos nunca renderizam inline.

## Tag de servidor do usuário

`PUT /api/auth/me/server-tag {server_id}` (ou `null` para remover) escolhe qual tag de servidor aparece ao lado do nome; exige membership e tag configurada. Respostas de usuário/membro/mensagem trazem `server_tag` ou `null`. Schema v7 (`users.server_tag_id`).
