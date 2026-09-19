# Arquitetura e mapa do código

## Caminho ativo da v7

O navegador abre HTTP/HTTPS no aplicativo e um WebSocket `/ws` na mesma origem. O servidor Node cria a sala e o identificador de participante, emite um JWT LiveKit e responde com `joined`. O navegador então abre uma segunda conexão com o LiveKit e publica/assina tracks de mídia. Cada participante envia seus tracks ao SFU, que os distribui aos demais. O signaling próprio continua responsável por lobby, chat, reações, estado e cargos.

```text
Navegador ── HTTPS + /ws ── Caddy do sistema ── Node :3000
     │                                           │
     │                                  salas e tokens em RAM
     └── WSS via Caddy + WebRTC ── LiveKit :7880/:7881/UDP
```

O processo Node não retransmite áudio/vídeo. O LiveKit participa do transporte de mídia. Não afirmar que toda a infraestrutura é P2P, que o servidor nunca recebe mídia ou que há criptografia ponta a ponta implementada: essas afirmações não correspondem ao caminho atual.

## Componentes

| Arquivo | Responsabilidade |
| --- | --- |
| `client/src/main.tsx` | Monta React em StrictMode e importa CSS |
| `client/src/App.tsx` | Componente central (~2.100 linhas): lobby, entrada, salas, reconexão, grade/foco/cinema, chat, cargos, dispositivos, convites, reações, controles e estados |
| `client/src/livekit.ts` | `MediaRoom`: conexão SFU, tracks locais/remotos, mic/câmera/tela, dispositivos, qualidade, limpeza |
| `client/src/signaling.ts` | Contratos de mensagens recebidas, conexão WebSocket, timeout, envio e helper ICE legado |
| `client/src/components.tsx` | Vídeo/áudio, volume de voz e tela, avatar, temas, confirmação e menu do participante |
| `client/src/profile.ts` | Perfil local, leitura/gravação, imagem de avatar redimensionada |
| `client/src/avatars.ts` | Geração local de avatar SVG e nome |
| `client/src/recents.ts` | Oito salas recentes e tokens de autorização das salas públicas no localStorage |
| `client/src/icons.tsx`, `styles.css` | Ícones SVG e apresentação/responsividade |
| `client/src/webrtc.ts`, `media.ts`, `speaking.ts` | Implementação anterior de mesh/captura/detecção de voz; fora do caminho ativo de mídia de `App.tsx` |
| `client/src/capture.ts` | Arquivo mínimo, sem implementação ativa |
| `server/src/index.ts` | Express, HTTP/HTTPS, WebSocket, salas em Map, moderação, emissão de JWT, heartbeat e expiração |
| `client/vite.config.ts` | Proxy de `/ws`, `/health`, `/config`; build em `server/public` |
| `Dockerfile` | Build frontend e backend em Node 22 Alpine; imagem final com dependências de produção |
| `vps/compose.app.yml` | Definição da aplicação para releases; não gerencia o proxy compartilhado nem o SFU |

## Estado e persistência

Não há ORM, banco, fila, API de contas, armazenamento de gravações ou migrações no código recuperado. Os outros bancos encontrados na VPS pertencem a outros projetos.

No Node, `rooms: Map<string, Room>` contém peers, tipo, nome, expiração, hash da senha e tokens de autorização. Cada peer tem WebSocket, identificador, perfil, cargo, estado de mídia, stream IDs e controles de flood. Os dados desaparecem quando o processo reinicia. Chat é transmitido e guardado temporariamente no estado React; não há histórico no servidor. Logs `debug` incluem um trecho do texto de chat.

No navegador, `resenhacast:profile`, `resenhacast:theme`, `resenhacast:quality`, `resenhacast:recents` e `resenhacast:tokens` persistem em localStorage por origem. Senhas de salas não são salvas por `recents.ts`; tokens de autorização são. Trocar domínio/porta muda esse armazenamento.

## Regras de salas

- Privada: código aleatório de seis caracteres, entrada por código, removida quando fica vazia.
- Pública: aparece na vitrine, exige senha de pelo menos quatro caracteres, nome até 32 caracteres, código customizado de 4 a 12 caracteres alfanuméricos ou aleatório. Expira 24 horas após criação, mesmo ocupada, com varredura a cada minuto. Persiste vazia até expirar/encerrar.
- Criador é host. Ao sair, assume primeiro cohost disponível, senão o membro mais antigo. Uma sala pública vazia dá host a quem entrar em seguida.
- Trocar a senha invalida os tokens de reentrada do signaling; não expulsa conexões existentes nem revoga automaticamente JWTs LiveKit.
- Host/cohost têm moderação; somente host encerra, troca senha ou concede/remove cohost. Ninguém modera o host.

## Mídia e experiência

`MediaRoom` usa `adaptiveStream` e `dynacast`; câmera publica com simulcast. Qualidade de tela: 480p/1,2 Mbps, 720p/2,8 Mbps (padrão), 1080p/5 Mbps, todas com alvo de 30 fps. A câmera usa 1280×720 a 30 fps. Voz e áudio de tela são tracks separados. Captura pede áudio e exclui a própria superfície quando o navegador aceita a opção; disponibilidade real depende do navegador/SO e da escolha do usuário.

O componente central reutiliza o WebSocket do lobby para reduzir tempo de entrada. Timeout de conexão é 8 segundos; lobby tenta novamente após 5 segundos. A indicação visual de fala usa eventos do SFU e retenção de 350 ms; lista pública recebe estado de fala com limitação no cliente. A função `measureRtt` atual retorna `null`; não representa medição real de RTT.

## Invariantes para modificações

Mantenha a identidade do participante coerente entre signaling e LiveKit. Sincronize mudanças de contrato em cliente e servidor. Não confunda desconexão do signaling com revogação de acesso de mídia. Preserve controles separados de voz/tela e a liberação de tracks no ciclo de vida. Teste entrada/saída/reconexão com microfone e câmera ligados; React StrictMode pode expor problemas de limpeza.

## Limitações identificadas por leitura

O convite lê `?s=` limitado a seis caracteres em `App.tsx`, enquanto salas públicas admitem até 12; convites longos precisam de correção futura. Mensagens JSON não recebem validação estrutural completa: `null` ou formatos inesperados podem causar erro no handler. `joinRoom` é assíncrono e chamado com `void`, sem tratamento explícito da rejeição. Não há rate limit geral de criação/entrada/tentativas de senha, verificação explícita de Origin ou quota de salas.

Mute/kick/stop-screen são majoritariamente comandos para o cliente; não há uso de RoomService para revogar no LiveKit. JWTs têm TTL de 12 horas. Não interpretar moderação como barreira forte contra clientes modificados. Essas observações são pontos de revisão, não mudanças realizadas nesta recuperação.
