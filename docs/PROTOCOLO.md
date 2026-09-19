# HTTP e protocolo WebSocket

Fonte de verdade: `server/src/index.ts` e `client/src/signaling.ts`. Não há OpenAPI nem compartilhamento automático de tipos entre os dois projetos.

## HTTP

| Rota | Resposta/uso |
| --- | --- |
| `GET /health` | JSON `{ok, rooms, peers, uptimeSeconds}`; mede o processo Node, não valida áudio/vídeo |
| `GET /config` | JSON `{iceServers}` com STUN e TURN opcionais do caminho antigo; inclui credencial TURN se configurada |
| `/ws` | Upgrade WebSocket, mesmo host/origem do frontend |
| Demais caminhos | Arquivos de `server/public` e fallback para `index.html` |

Não existe endpoint HTTP de criação de sala nem `/api/token`. O JWT LiveKit é enviado na mensagem `joined`. Não registrar a mensagem completa em ferramentas de diagnóstico.

## Cliente → servidor

Toda mensagem é um objeto JSON com `type`.

| `type` | Campos principais | Semântica |
| --- | --- | --- |
| `browse` | nenhum | Assina vitrine e recebe `public-rooms` |
| `create` | `profile`, `state`, `mediaStreamId`, `screenStreamId`, `kind?`, `name?`, `password?`, `customCode?` | Cria sala e entra como host |
| `join` | `code`, perfil/estado/streams, `password?`, `token?` | Entra em sala existente; pública exige autorização |
| `state` | `state: {mic,cam,screen}`, IDs de streams | Atualiza estado anunciado |
| `speaking` | `active` | Alimenta indicador de fala na vitrine |
| `chat` | `text` | Texto, até 500 caracteres, até cinco mensagens por três segundos/peer |
| `reaction` | `emoji` | Allowlist no servidor, intervalo mínimo de 500 ms/peer |
| `signal` | `to`, `data` | Relay legado de SDP/ICE entre peers na mesma sala |
| `mod` | `action`, `target?`, `password?` | Moderação |
| `leave` | nenhum | Sai da sala; não precisa fechar o WebSocket |

Perfil: `{name, avatar}`; nome aparado até 24 caracteres, padrão Anônimo. Avatar aceita string curta até oito caracteres ou `data:image/` até 60.000 caracteres. Payload máximo do WebSocket é 1 MiB. JSON inválido é ignorado, mas JSON válido com estrutura inválida não tem tratamento completo.

## Servidor → cliente

`joined` retorna `code`, `id`, `role`, `participants`, `kind`, `name`, `expiresAt`, `lkUrl`, `lkToken` e `token` opcional de reentrada pública. Os participantes contêm `id`, `name`, `avatar`, `role`, flags de mídia e IDs de streams. `lkToken` é JWT de acesso ao SFU e `token` é autorização aleatória do signaling: não são intercambiáveis.

Eventos: `peer-joined {participant}`, `peer-left {id}`, `peer-state {participant}`, `chat {from,text,ts}`, `reaction {from,emoji}`, `signal {from,data}`, `role {role}`, `force-mute {by}`, `unmute-request {by}`, `force-stop-screen {by}`, `kicked {by}`, `room-ended`, `token {code,token}`, `public-rooms {rooms}`, `error {code,message}`.

Chat e reação são enviados aos outros participantes; a UI trata o envio local. `public-rooms` inclui código, nome, contagem, datas e até oito perfis resumidos; não inclui senha/token. Broadcast da vitrine é agregado em janelas de 300 ms.

## Moderação

| Ação | Quem pode | Efeito |
| --- | --- | --- |
| `mute`, `unmute`, `stop-screen`, `kick` | host/cohost | Comando ao destino, ou retirada do signaling no kick |
| `cohost`, `uncohost` | host | Atualiza cargo e avisa participantes |
| `set-password` | host, sala pública | Troca hash, limpa tokens de reentrada e emite token novo para host |
| `end` | host | Remove sala, envia `room-ended` e fecha sockets |

Não é possível agir sobre si mesmo ou o host. Cohost pode moderar outro cohost nas ações permitidas. Não há banimento persistente. Unmute é pedido ao usuário, não ativação forçada do microfone.

## Erros e tempo

Erros conhecidos: `BAD_CODE`, `CODE_TAKEN`, `BAD_PASSWORD`, `ROOM_NOT_FOUND`, `WRONG_PASSWORD`, `AUTH_REQUIRED`. Ping/pong do WebSocket é verificado a cada 30 segundos; peer sem resposta é terminado na verificação posterior. Salas públicas vencem por relógio do servidor. Tokens LiveKit autorizam entrar/publicar/assinar somente na sala indicada, TTL de 12 horas.
