# Arquitetura — comunidades privadas

Atualizada em 17/12/2026. A implementação evolui a v7 sem trocar React/Vite, Express, WebSocket ou LiveKit. Reestruturação inicial em comunidades publicada em 20/09/2026 (`47ec310`); produção atual no commit `237d3a4` (17/12/2026 14:38 BRT) com prévias de convites e Reels, estúdio de **Aparência** e prévias em mockup, correção do desbloqueio de áudio remoto, dock de voz persistente, supressão gratuita `RNNoise` WASM, modal completo de Configurações, tema grafite escuro e tipografia Futura (`Jost`).

## Componentes ativos

| Arquivo | Responsabilidade |
| --- | --- |
| `client/src/main.tsx` → `Workspace.tsx` | Autenticação, hub Início, servidores/canais, abas de conversas, DMs, amigos, contadores de não lidos, perfis, drawers colapsáveis (`<= 900px`), barra persistente de chamada mobile, estado granular via WS, convites e configurações |
| `client/src/ConversationTabs.tsx` | Barra superior de abas com primeira aba fixa para a conversa atual, abas extras fecháveis, seletor rápido (`+`) e contadores de não lidas |
| `client/src/FriendsView.tsx` | Central de amigos no Início (`Disponível`, `Todos`, `Pendente`, `Bloqueados` e `Adicionar amigo` por `@username`) |
| `client/src/ProfileViews.tsx` + `profile.ts` | Mini Perfil popover (em desktop) / bottom sheet (em celular), drawer lateral de perfil em DMs, Modal de Perfil Completo (mútuos e nota privada), Editor de Perfil com prévia ao vivo, banners e badges |
| `client/src/CallStage.tsx` | Palco de chamada responsivo com grade adaptativa, destaque (Focus), Modo Teatro, Picture-in-Picture (PiP), tela cheia nativa com fallback in-app, fechamento de popovers por toque no palco e dock único de controles |
| `client/src/ChatPanel.tsx` + `LinkEmbeds.tsx` | Chat modular reutilizado no canal principal, no drawer da chamada e nas DMs, com Markdown-lite, respostas (`reply_to`), reações, seleção por toque em celular, indicador de digitação, busca e prévias de links |
| `client/src/CyberLounge.tsx` | Lounge cibernético Y2K interativo para chamadas sem câmera/tela ativa e atalho para o Radinho |
| `client/src/Rezenhex.tsx` | Logo vetorizado (`RezenhexLogo`) e mascote animado interativo (`RezenhexMascot`) na tela Início |
| `client/src/TransmitMenu.tsx` | Popover de transmissão (Só o som, 720p, 1080p, Personalizado 480p–Nativa/30–60 fps, Foco e Som da tela) com diagnóstico de suporte/avisos em celular via `MediaRoom.screenShareSupport()` |
| `client/src/RadinhoModal.tsx` | Player de rádio online (HTTPS via Radio Browser / estações curadas / arquivo local) com modo individual ou sincronizado na sala |
| `client/src/sounds.ts` | Sintetizador Web Audio próprio para feedback sonoro suave (entrada/saída, mute/deafen, câmera, transmissão, chat, reações e Radinho) |
| `client/src/community.ts` | Tipos e cliente HTTP com credenciais same-origin |
| `client/src/signaling.ts` | Transporte WebSocket existente, agora genérico para eventos de comunidades, amizades e DMs |
| `client/src/livekit.ts` | Transporte SFU preservado, captura, dispositivos, ponte com `InputAudioProcessor` (`RNNoise` / `NoiseGate`), ganho local, fallback progressivo de `getDisplayMedia` em celular e limpeza |
| `client/src/audioProcessing.ts` | Pipeline local de áudio em `AudioWorklet` 48 kHz com `@sapphi-red/web-noise-suppressor` (`RNNoise` WASM), `NoiseGate` manual/automático, fallback nativo e teste local com retorno opcional |
| `client/src/SettingsModal.tsx` | Modal de configurações (`Conta`, `Perfil`, `Voz e vídeo`, `Aparência`, `Notificações e Sons`), teste com medidor LED, galeria de prévias de tema e estúdio de customização da interface |
| `client/src/appearance.ts` | Estúdio de aparência com paletas de prévia em mockup, cor de destaque, cantos arredondados, formato de avatares, sombras, relevo 3D, densidade, painéis flutuantes/encaixados, estilo de mensagens, vidro/opacidade, tipografia e restauração ao padrão |
| `client/src/components.tsx` | Avatares, temas, bottom sheets móveis com gesto de arraste (`.sheet`), vídeo, áudio e volumes separados; vídeos remotos usam attach/detach do SDK e IntersectionObserver |
| `client/src/workspace.css` | Layout responsivo (desktop encaixado contínuo ou painéis flutuantes; mobile/paisagem com drawers laterais colapsáveis, alvos táteis, `100dvh` e `safe-area-inset`), dock de voz persistente, modal de configurações, estúdio de customização CSS e suporte a 5 temas |
| `server/src/index.ts` | Express/HTTP/HTTPS, estáticos e health; anexa módulo de comunidades |
| `server/src/community.ts` | API, autenticação, autorização, mensagens de canal/DM, amizades/bloqueios, perfis, presença, signaling de voz e metadados/mídia de embeds conhecidos |
| `server/src/database.ts` | SQLite, helpers parametrizados e migrations incrementais em transação |
| `server/src/backup.ts` | Backup consistente online de SQLite, sem executar migrations |

`App.tsx`, os módulos mesh e handlers antigos de sala em `index.ts` foram preservados como referência para evolução incremental, mas não têm rota ativa. O WebSocket antigo usa `noServer` sem upgrade. Não religar descoberta pública ou entrada anônima.

## Persistência e privacidade

SQLite em WAL com foreign keys. Tabelas: `users` (inclui `banner`, `pronouns`, `profile_color`, `profile_tag` na migration 4), `sessions`, `servers`, `server_members`, `categories`, `channels`, `messages` (`reply_to_id` na migration 3), `message_reactions` (migration 3), `invites`, além de `friendships`, `user_notes`, `dm_threads`, `dm_messages`, `dm_attachments` e `dm_reactions` na migration 4. `PRAGMA user_version` (atualmente 4) identifica a migration aplicada. Nenhum banco dos outros aplicativos da VPS é utilizado. Não há tabela de sessão de voz: presença e chamada são transitórias.

Senhas usam scrypt assíncrono com salt aleatório (`N=32768,r=8,p=3`); tokens de sessão de 32 bytes são guardados como SHA256 no banco. Cookie HttpOnly, SameSite=Lax, Secure em produção, duração de 30 dias. Mutações HTTP exigem `X-ResenhaCast: 1` e origem permitida. WebSocket exige cookie válido e origem permitida; logout revoga sessão e fecha sockets. Cadastro/login têm limitação em memória. Atrás do proxy, o limite por conexão pode ser compartilhado entre usuários; não habilitar trust-proxy global sem revisar os hops.

Todos os servidores são privados. Criação concede owner, convite aleatório de 18 bytes concede member. Convites duram sete dias e podem ser reutilizados nesse período. Cada consulta/mutação valida membership; gestão de servidor/canais/convites exige owner. Mensagens de canal ou DM só podem ser editadas/apagadas pelo próprio autor. Realtime é distribuído apenas a membros do servidor ou participantes autorizados da amizade/DM. DMs entre dois usuários exigem amizade ativa ou servidor em comum, são bloqueadas quando há bloqueio entre os dois lados e só expõem threads/anexos aos dois participantes; notas em `user_notes` são privadas por autor (`owner_id`).

O operador pode emitir uma recuperação para contas com senha local. A migration 8 cria `password_resets` com um hash SHA-256 por usuário e validade de 30 minutos. O cliente remove o fragmento da URL na abertura. A troca consome o link, atualiza o hash scrypt e revoga as sessões em uma transação. O servidor então encerra os WebSockets da conta.

## Anexos e emojis (publicado em 21/09/2026, commit 91239e3)

Migrations 2 e 4 adicionam metadados de anexos em canais (`attachments`) e DMs (`dm_attachments`); arquivos ficam em `uploads/` ao lado do SQLite, dentro do volume persistente. Um arquivo por mensagem, até 25 MiB; quota compartilhada de 250 MiB por autor (`attachments + dm_attachments`) e 2 GiB total, 12 envios/minuto/usuário e quatro uploads simultâneos. Download exige sessão e membership do servidor (ou participação no thread de DM); nunca servir uploads como diretório estático público. Tipos binários reconhecidos renderizam imagem/GIF/vídeo/áudio; demais tipos, incluindo SVG/HTML, são download com nosniff/sandbox. Não há antivírus ou transcodificação; codecs dependem do navegador. Exclusão de mensagem/canal remove os arquivos associados; falha abrupta pode deixar arquivo órfão, sem rotina automática de limpeza.

`ChatExtras.tsx` implementa seletor de emojis Unicode com aparência nativa do sistema, prévia e mídia no chat. Seleção, colagem e arraste de arquivo são suportados. Sem busca externa de GIFs, por escolha do usuário: a API Tenor foi encerrada em 30/06/2026 ([comunicado](https://support.google.com/tenor/answer/10455265?hl=en)).

Mensagens podem mostrar até três prévias de URL por conteúdo. `LinkEmbeds.tsx` ignora URLs dentro de código e valida somente `http`/`https`. O backend nunca busca uma URL arbitrária: `/api/embeds` aceita somente IDs validados de YouTube, X/FxTwitter e shortcode de Reel do Instagram, consulta endpoints fixos com timeout, cache de 10 minutos e limite por usuário. YouTube usa player `youtube-nocookie.com` com título/autoria do oEmbed; X, Twitter, FxTwitter, FixupX e VxTwitter usam a API FxTwitter para exibir autor, texto, contagens e mídia. Vídeos de posts X/FxTwitter são reproduzidos pela rota same-origin autenticada `/api/embeds/fxtwitter/:id/media`, que só encaminha URL HTTPS de `*.twimg.com` já retornada pela API e preserva Range. Para Reels, somente `oginstagram.com/reel/<shortcode>/` é consultado e somente URLs HTTPS `oginstagram.com/offload/<shortcode>/...` retornadas desse HTML são aceitas pelo player autenticado `/api/embeds/instagram/:id/media`; não existe proxy genérico. O card nativo mostra perfil, arroba, texto, likes/comentários e player; em falha, cai no iframe oficial. Posts/TV do Instagram, Facebook (reel/vídeo) e TikTok usam iframes oficiais no cliente; reels Facebook recebem caixa vertical 9:16, enquanto vídeo Facebook comum fica 16:9. Links de convite do próprio `app.resenhacast.online` usam `GET /invites/:code` autenticado para mostrar ícone/nome/quantidade de membros e `POST /invites/:code/accept` para entrar, sem expor convites para domínios externos. Links diretos de imagem/vídeo/áudio e links Spotify também recebem player local/embutido; outros domínios mantêm um cartão seguro para abrir em nova aba.

## Mídia

### Cineminha

O cliente Web/Electron abre `Cineminha.tsx` pelo lounge, barra lateral ou menu da chamada. `CinemaPlayer.tsx` usa vídeo HTML, sem recapturar a tela ou transmitir o filme pelo LiveKit. O navegador calcula a posição pela hora do servidor, estima a diferença entre relógios pelo ponto médio de uma requisição e corrige a deriva localmente. A sessão pertence à sala e cada pessoa escolhe volume e resolução. Fechar a janela interrompe só a reprodução local. O Radinho fica suspenso localmente enquanto o player está aberto.

O backend único de `community.ts` injeta autorização e notificações em `cinema.ts`. A migration 9 guarda pastas, vídeos, progresso da sala e conversões. A posição é gravada em comandos, na saída do último participante e a cada 15 segundos de reprodução. A sessão ativa fica em memória. Para escalar horizontalmente seria necessário compartilhar presença, relógio da sessão, fila e arquivos.

`cinemaMedia.ts` examina o contêiner e extrai uma capa numa fila independente da conversão. Há no máximo uma inspeção e uma conversão simultâneas. O original compatível é servido diretamente. Para os demais, o player aguarda MP4 H.264/AAC. Fontes maiores que 720p recebem uma versão 720p, as outras resoluções são geradas a pedido e reutilizadas. O gasto de banda da VPS cresce com a soma das taxas escolhidas pelos espectadores. Não há transcodificação por espectador.

Com `TMDB_READ_TOKEN`, o backend consulta [TMDB](https://developer.themoviedb.org/docs/authentication-application) em pt-BR usando o título tratado. O vídeo fica no servidor. Título e ano ajudam a distinguir filmes, e S01E02 seleciona séries. O resultado pode estar incorreto. Renomear refaz a consulta. As imagens externas carregam de image.tmdb.org e a marca dos [créditos](https://developer.themoviedb.org/docs/faq) de themoviedb.org. Sem token a biblioteca usa título e miniatura locais, sem consulta.

### Voz e custo da transmissão no cliente Web/Electron

O servidor Node autoriza a conexão e distribui estado. A mídia passa pelo LiveKit. A voz sai em Opus mono com teto de 32 kbit/s para o codec, prioridade alta, RED habilitado e DTX desligado. Redundância e cabeçalhos somam tráfego. A faixa de tela tem áudio Opus de até 64 kbit/s com RED solicitado e prioridade alta. O vídeo de tela tem prioridade baixa no orçamento de rede. As prioridades WebRTC são independentes das classes de processo do Windows.

`client/src/screenPerformance.ts` escolhe H.264 quando a plataforma indica codificação WebRTC fluida e energeticamente eficiente. Caso contrário prefere VP8. Há uma única camada de tela, o que evita duplicar codificações e limita a escolha de resolução por espectador. A cada 2 s, o cliente verifica a limitação informada pelo WebRTC e o custo por quadro. Duas amostras ruins baixam um nível (100%, 75%, 50% dos FPS escolhidos), seis boas sobem um nível. A redução também considera quadros descartados entre a fonte e o codificador quando o navegador informa essas métricas. No último nível, limita o custo a aproximadamente 1280 × 720 pixels mantendo a proporção. Ao recuperar, restaura as restrições originais. Só a captura atual é ajustada. O navegador pode ignorar limites ou impor os próprios.

`livekit.ts` verifica o microfone ativo a cada 1,5 s. Após três verificações com falha, tenta reiniciar uma vez o dispositivo configurado se a entrada terminou ou o relógio parou. Uma entrada bloqueada pelo sistema ou um contexto ainda suspenso gera aviso. Silêncio, mute voluntário e volume zero não disparam reabertura. Falha do worklet de voz desvia o áudio para o processamento do navegador conforme as preferências. Essa verificação local não mede inteligibilidade nem grava conteúdo de voz.

Cada canal de voz corresponde a uma sala LiveKit, com identidade do usuário autenticado. JWT limitado ao canal e com TTL de 10 minutos. Apenas uma chamada por usuário é anunciada; entrar por outra aba encerra a anterior. Troca de canal/saída/logout tenta remover o participante via RoomService. Tokens já emitidos têm vida curta, mas não há revogação criptográfica instantânea desses JWTs.

O estado de navegação (servidor/chat/view) é separado da conexão de mídia. O usuário pode continuar ouvindo/falando enquanto navega. Voz e som de tela são tracks/volumes distintos: ensurdecer silencia voz e microfone, pausa o Radinho local e preserva a faixa de compartilhamento de tela (que tem mute individual). Mídia usa `adaptiveStream`, dynacast, câmera com simulcast e attach/detach de vídeos visíveis. A qualidade de recepção é automática; a qualidade de envio da próxima transmissão pode ser 480/720/1080p. Não prometer camadas que a publicação não fornece.

Supressão de ruído padrão usa **RNNoise gratuito e open-source em WebAssembly/AudioWorklet** (`@sapphi-red/web-noise-suppressor` em `client/src/audioProcessing.ts`, `AudioContext` 48 kHz), mantendo opção para supressão nativa do navegador (`Navegador`) ou desligada (`Desligada`), além de fallback automático para `noiseSuppression` nativo caso `AudioWorklet`/WASM não carregue. Sensibilidade manual aplica `NoiseGateWorkletNode` com limiar ajustável em dB, eco e ganho automático continuam nas constraints do navegador, e um `GainNode` controla o volume local de entrada. Detecção de fala vem do LiveKit. Dispositivos e opções dependem de suporte do navegador; saída usa `setSinkId` quando disponível. Teste de microfone mede o áudio pós-processado localmente e permite ouvir o próprio retorno via fones, sem enviar áudio ao servidor e sem depender de modelos proprietários ou serviços pagos.

### Correção de áudio e layouts — publicada em 21/09/2026, commit `1ba8679`

NS/EC/AGC e `InputGain` ficam exclusivamente na trilha `Microphone`. A captura de tela solicita sua trilha de áudio com essas três constraints em `false`, tem `suppressLocalAudioPlayback: false` e é publicada/recebida como `ScreenShareAudio` separado. O player de voz e o player de tela têm volumes HTML por peer distintos; não existe API do app para alterar mixer, volume global, ducking ou configuração de comunicações do sistema operacional.

Em 10/12/2026, a versão publicada passou a excluir `systemAudio` e `windowAudio` no seletor do navegador. Além da preferência do navegador, o app só publica a faixa recebida se `displaySurface` for `browser`; portanto tela inteira, janela ou uma origem não identificada são sempre enviadas sem áudio. Para compartilhar som, a pessoa deve escolher uma aba e habilitar a opção do navegador para compartilhar o áudio daquela aba. Essa regra não tenta capturar/mixar a saída do computador.

Em 10/12/2026, `systemAudio` continuou excluído e `windowAudio: "window"` passou a permitir que uma janela escolhida (por exemplo, jogo ou aplicativo) forneça somente sua própria faixa quando o navegador e o sistema suportarem isso. O app aceita áudio somente de `browser` ou `window`; monitor/tela inteira e origem desconhecida seguem sem áudio. Não é possível prometer áudio por janela em todo navegador/jogo, pois a faixa é fornecida pelo próprio navegador; se ela não vier, o app avisa e nunca troca para a mixagem global do PC. Publicado no commit `6122f30`.

Em navegadores móveis (publicado em `9e2a1f9`), `MediaRoom.screenShareSupport()` verifica contexto seguro e disponibilidade de `navigator.mediaDevices.getDisplayMedia` (sinalizando em `TransmitMenu` quando ausente, como no Safari/iOS ou WebViews). Quando suportado (ex.: Android Chrome), `startScreen()` aplica fallback progressivo em erros de restrição/hint — removendo hints experimentais de desktop (`windowAudio`, `suppressLocalAudioPlayback`, `selfBrowserSurface`) e caindo para `{ video: true, audio: false }` caso o navegador móvel rejeite áudio na captura de tela, sem nunca repetir prompt após cancelamento/negação (`AbortError`/`NotAllowedError`) e mantendo `systemAudio` excluído.

Participantes são ordenados em toda renderização com transmissões ativas primeiro e, dentro de cada grupo, por nome/ID. O evento de fala muda apenas a borda/anel visual. Layouts manuais: câmeras, telas, misto, destaque de tela, destaque de câmera e participantes. Múltiplas telas aparecem uma por card em tela/misto e como miniaturas nos modos de destaque. O layout nunca troca automaticamente por atividade de voz. Clique direito em um card ou pessoa conectada abre ações locais já suportadas (perfil/menção/DM/volume/silenciamentos; para a própria conta, controles da chamada).

Os controles principais da chamada são uma barra flutuante sobre a área central, portanto continuam acessíveis enquanto a pessoa navega pelo chat. Ela pode ser recolhida para baixo sem sair da call; uma aba persistente permite restaurá-la. O estado é apenas da interface e é restaurado ao entrar/sair da chamada. Publicado em 21/09/2026 no commit `eca2e0c`.

Os layouts de chamada e a qualidade de próxima transmissão ficam no menu de três pontos dessa barra, sem controles no topo da tela. As opções são 720p/30, 720p/60, 1080p/30 e 1080p/60; a escolha é persistida localmente e passa a valer quando um novo compartilhamento é iniciado. A troca não interrompe uma transmissão já em andamento. Publicado em 10/12/2026 no commit `865b70c`.

## Decisões e referências pesquisadas

- [LiveKit JS, Apache-2.0](https://github.com/livekit/client-sdk-js): SDK já instalado e documentação correspondente à versão 2.22.3; preservado.
- [AudioCaptureOptions](https://docs.livekit.io/reference/client-sdk-js/interfaces/AudioCaptureOptions.html): suporte nativo a noiseSuppression/echoCancellation/autoGainControl.
- [RNNoise, BSD-3-Clause](https://github.com/xiph/rnnoise) via [@sapphi-red/web-noise-suppressor, MIT](https://github.com/sapphi-red/web-noise-suppressor): incorporado em `client/src/audioProcessing.ts` (`RnnoiseWorkletNode` e `NoiseGateWorkletNode`) para supressão neural gratuita no navegador com fallback automático.
- [SQLite do Node](https://nodejs.org/download/release/latest-jod/docs/api/sqlite.html): evita serviço/binding adicional para poucos amigos. Requer Node 22.16+ (ou 24); API ainda traz ressalvas de estabilidade conforme a linha do Node.

Não foi copiado código de outro aplicativo de comunicação nem branding proprietário. A referência visual define organização/densidade, não reprodução pixel a pixel.

## Menções e notificações

`ChatPanel` oferece autocomplete `@`, pílulas e destaque de mensagens que mencionam o usuário; `sounds.ts` tem o cue `mention`; `Workspace` mantém selos de menção (canal, servidor, abas) e toast. O servidor resolve menções em `extractChannelMentions` (`community.ts`) e as anexa ao `message:new`. Sem migration (schema v6 na época; hoje v7 por causa da tag de servidor).
