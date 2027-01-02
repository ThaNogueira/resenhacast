# Histórico

## 02/01/2027 — Web, Desktop Windows 1.0.59 e iOS 1.0.42 (43) • Cineminha acessível fora da call e download Magnet persistente em segundo plano

- **Download para o servidor persistente ao sair da call (`server/src/cinemaMagnet.ts`, `server/src/cinema.ts`):**
  - Corrigido o esvaziamento automático da sala de voz (`cinema.clear`), a troca para YouTube e a limpeza de buffer temporário (`wipeAllCache`) para **nunca interromper** um download ativo no modo **Baixar para o servidor** (`storageMode === 'permanent'`).
  - O download continua rodando em segundo plano no servidor mesmo quando todos saem da call ou fecham o Cineminha, importando o filme automaticamente na biblioteca (com pasta de destino) ao chegar em 100%; apenas o cancelamento explícito ou exclusão do canal interrompe o download.
- **Acesso ao Cineminha por servidor mesmo fora da call (`server/src/community.ts`, `server/src/cinema.ts`, `client/src/Workspace.tsx`, `client/src/Cineminha.tsx`, `client/src/cineminha.css`):**
  - Membros do servidor agora podem abrir o **Cineminha** pelo botão do Cinex na barra lateral (ou pelo perfil do bot Cinex) mesmo sem estar em um canal de voz, navegar pela biblioteca, gerenciar pastas, enviar vídeos, usar a tela de **Magnet Link** (acompanhando progresso em tempo real via WebSocket) e pesquisar no **YouTube**.
  - A reprodução, controle de player e fila coletiva continuam exigindo entrada no canal de voz (com barra informativa e botão direto **`Entrar em <canal>`** no topo quando fora da call, além de seletor de sala quando o servidor possui mais de um canal de voz).
  - Cobertura adicionada em `scripts/smoke-test.mjs` validando acesso fora da call, bloqueio para não membros (`403`), bloqueio de controle fora da call (`403`) e sobrevivência de download `permanent` após esvaziar a call.

## 02/01/2027 — Web, Desktop Windows 1.0.58 e iOS 1.0.41 (42) • Cineminha: atraso de legendas, tela cheia real, tag `AO VIVO` acima do player e telas dedicadas de Magnet Link e YouTube

- **Menu de legendas redesenhado com ajuste de atraso (`client/src/CinemaPlayer.tsx`, `client/src/cineminha.css`):**
  - Pop-up `CC` reorganizado em duas colunas no estilo compacto de controles em pílula (**Atraso**, **Tamanho**, **Posição vertical** e **Estilo**), sem corte ou rolagem desnecessária.
  - Controle de **Atraso** de `-60s` a `+60s` em passos de `0,25s` (`Shift` para `1s`, segurar para repetir, clique no valor ou em `Zerar` para voltar a `0s`), persistido por vídeo e faixa em `localStorage` (`resenhacast:sub-delays`), acompanhando o tempo real do `<video>` e mantendo o menu aberto enquanto ajusta.
- **Tela cheia real do Cineminha no layout magnético (`client/src/cineminha.css`, `client/src/magnet.css`, `client/src/workspace.css`):**
  - Corrigido o seletor `.cin-stage .cin-screen video` para `.cin-player .cin-screen video`, restaurando o preenchimento em tela cheia e dentro do tile magnético (que não usa `.cin-stage`).
  - Adicionadas regras explícitas para `.cin-player:fullscreen` / `.cin-player.cin-maximized`, liberação de `contain: layout paint` em `.mg-tile:has(.cin-player:fullscreen, .cin-player.cin-maximized)` e remoção do padding/borda quando o palco magnético entra em tela cheia com o Cineminha em foco.
- **Tag `AO VIVO` movida para barra acima do player (`client/src/MagneticStage.tsx`, `client/src/magnet.css`):**
  - Substituído o overlay inferior `.mg-caption` (que colidia com os controles inferiores do player) por um cabeçalho compacto `.mg-cin-head` acima de `.rc-cinema-portal-slot` contendo `AO VIVO`, `Cinex`, contador de espectadores e ações do tile (oculto automaticamente em tela cheia / modo solo imersivo).
- **Tela dedicada de Magnet Link + separação entre Buffer local e Download para o servidor (`client/src/Cineminha.tsx`, `client/src/cineminha.css`, `server/src/cinemaMagnet.ts`, `server/src/cinemaMagnetWorker.ts`, `server/src/cinema.ts`):**
  - Nova página dedicada com botão **`← Voltar`**, banner 3D (`client/public/cinex-magnet-hero.webp`), dois cards com toggles reais separados (**Buffer local** vs **Baixar para o servidor**) antes de enviar o link, seção pública **Em buffer local (Visível para todos na sala)** e barra de progresso dedicada de download para o servidor (com pasta de destino opcional, bloqueio de reprodução até 100%, importação automática para a biblioteca ao concluir e faixa de acompanhamento na tela inicial).
- **Revamp da tela dedicada do YouTube Watch Together (`client/src/Cineminha.tsx`, `client/src/cineminha.css`):**
  - Nova página dedicada com botão **`← Voltar`**, banner 3D (`client/public/cinex-youtube-hero.webp`), barra unificada de busca/link direto com detecção automática de URLs, sugestões rápidas, buscas recentes, skeletons de carregamento e grade de cards 16:9 com ações diretas **Assistir** e **+ Fila**.

## 02/01/2027 — Comando `/janela` animado leve + timer nativo em texto + 26 personagens 100% gerados no ResenhaX

- **Comando `/janela` otimizado (`server/src/gifEncoder.ts`, `server/src/discordRender.ts`, `server/src/discordBot.ts`):**
  - GIF89a animado leve em loop (12 quadros suaves com feixe luminoso na barra, radar pulsante no marcador proporcional de Brasília e partículas, sem loop automático em segundo plano no servidor).
  - Timer funcional em tempo real integrado nativamente no texto do widget (`<t:...:R>` + `<t:...:t>` + barra textual proporcional).
  - Botões **Atualizar** e **Outro personagem** agora editam a própria mensagem no lugar (`deferUpdate` + substituição limpa do anexo), sem gerar mensagens duplicadas; o botão **Ver próxima janela** nos avisos de reset usa `rcx:jan:open` dedicado.
- **Acervo completo com 26 personagens 100% gerados em PNG (`server/assets/cartinha-chars/`):**
  - Incorporados os 12 personagens gerados em `personagens.zip` (com `jojo-joseph.png` atualizado), fechando todos os 26 retratos no mesmo padrão editorial escuro (Frieren, JoJo 5, LoL 5, One Piece 3, Overlord 3, Attack on Titan 3, Death Note 2, Cyberpunk 2 e FNAF 2).
  - Deploy exclusivo do contêiner independente `resenhax` — sem reiniciar `resenhacast` nem desconectar chamadas de voz.

## 02/01/2027 — ResenhaX em contêiner independente (`resenhax`) + avisos automáticos do Cartinha (`/cartinha-aviso`)

- **Desacoplamento total do bot (`Dockerfile.bot`, `vps/compose.bot.yml`, `server/src/discordInternalApi.ts`, `server/src/discordRemoteBridge.ts`, `server/src/discordBotMain.ts`):**
  - O **ResenhaX** agora roda em um contêiner Docker leve e independente (`resenhax`), separado do servidor `resenhacast` (`DISCORD_BOT_STANDALONE=1`), permitindo futuras atualizações e reinícios do bot sem desconectar nenhuma chamada de voz ou live no ResenhaCast.
  - A comunicação ocorre exclusivamente pela rede interna Docker via ponte `/internal/discord/*` + SSE em tempo real, protegida por validação de rede privada (bloqueio de `X-Forwarded-*`) e segredo `DISCORD_BRIDGE_SECRET` (`timingSafeEqual`), preservando escrita única no SQLite.
- **Avisos automáticos de reset do Cartinha (`/cartinha-aviso`):**
  - Adicionado agendador em Horário de Brasília (`America/Sao_Paulo`) para as 4 janelas oficiais de reset do Cartinha (**`00:00`**, **`08:00`**, **`14:00`** e **`20:00`**), disparando um card Components V2 nativo com banner da Frieren (`server/assets/cartinha-frieren.jpg`), logo do Cartinha, linha do tempo das 4 janelas, contagem regressiva nativa da próxima janela (`<t:...:R>`) e menção ao cargo selecionado (ex.: `@Cartinha`, opcional até ser criado e selecionável a qualquer momento no menu nativo).
  - Novo comando **`/cartinha-aviso`** com seletores nativos de canal de texto (`ChannelSelectMenu`), cargo (`RoleSelectMenu`), botão **Testar aviso agora** e alternância Ativar/Pausar.
  - Migration 18 cria `discord_cartinha_alerts` no SQLite (com `last_slot_key` para evitar avisos duplicados após reinício). Sem alteração no cliente Desktop (`1.0.57`) nem no iOS (`1.0.40`).

## 02/01/2027 — Redesign nativo Discord Components V2 + Ícones Minimalistas no ResenhaX (Web/Bot)

- Migrados todos os comandos do bot **ResenhaX** (`/share`, `/call`, `/configurar`, `/cartinha` e `/resenha`) para **Discord Components V2 nativos** (`ContainerBuilder`, `SectionBuilder`, `ThumbnailBuilder`, `MediaGalleryBuilder`, `SeparatorBuilder` e `ActionRowBuilder` integrado), garantindo tipografia nativa legível em desktop e celular, timestamps relativos ao vivo (`<t:...:R>`) e menus de configuração nativos.
- Substituídos todos os emojis Unicode por **18 ícones vetoriais minimalistas** gerados em `server/src/discordIcons.ts` e sincronizados automaticamente como Application Emojis do bot.
- Redesenho editorial anti-slop em `server/src/discordRender.ts`: prévia do `/share` ao vivo agora ocupa **100% da largura (1280×720 full-bleed)** com HUD limpo de alta legibilidade, cartão do `/cartinha` com escala ampliada (`1160×640`) e banner editorial do `/resenha` (`1200×460`). Sem alteração no cliente Desktop (`1.0.57`), iOS (`1.0.40`) ou schema do banco (v17).

## 02/01/2027 — Web, Desktop Windows 1.0.57 e iOS 1.0.40 (41) • Bot ResenhaX no Discord, Deep-link Desktop, Spotify/Last.fm e melhorias de captura

- **Bot ResenhaX no Discord + protocolo `resenhacast://` (Migration 17):**
  - Adicionado o bot **ResenhaX** integrado ao backend Node (`server/src/discordBot.ts`, `server/src/discordRender.ts`, `server/src/discordLauncher.ts`), com widgets PNG em alta resolução (`@napi-rs/canvas` + fonte `Jost` e kit de marca oficial `#121215` / `#39B9EB` / `#39D89B`).
  - Comandos slash `/configurar` (vínculo autenticado e escolha de servidor/canal principal), `/share` (widget com *Assistir* e *Compartilhar* exclusivo do autor que transita automaticamente para *AO VIVO* com prévia real da tela, jogo atual, espectadores e participantes da call), `/call` (convite ao vivo com participantes, jogos, Cineminha e Radinho), `/cartinha` (cartão + chaveiro/porta-chaveiro usando o mesmo motor do ResenhaCast) e `/resenha` (cartão oficial com links para abrir no app, site e download Windows).
  - Registrado o protocolo nativo `resenhacast://` no Desktop Windows (`desktop/package.json`, `desktop/src/main.js`, `desktop/src/preload.js`) e tratamento em `client/src/Workspace.tsx` + Smart Launcher `/open/:action` para abrir o aplicativo Desktop direto compartilhando tela, assistindo à live ou entrando na call. Documentação em [DISCORD-BOT.md](docs/DISCORD-BOT.md).
- **Presença musical Spotify e Last.fm (Migration 16):**
  - Vínculo em Configurações → Conexões para exibir capa, música, artista, link e progresso no perfil e nas listas, respeitando bloqueios e o modo Invisível ([MUSICA.md](docs/MUSICA.md)).
- **Desempenho das lives no Windows e na Web:**
  - Reação antecipada à carga de CPU, redução de resolução antes de cortar FPS em Fluidez, limite temporário de câmera ao compartilhar vídeo e seletor **Captura e codec** (Auto, VP8, VP9, WGC e DXGI experimental; ver [LIVES-DESEMPENHO.md](docs/LIVES-DESEMPENHO.md)).
- **iOS 1.0.40 (41):** acompanha a numeração da release sincronizada sem alteração na interface nativa.

## 31/12/2026 — Web e Windows 1.0.56 • Layouts de chamadas em produção

- Organize lives e câmeras com encaixe nas bordas, troca pelo centro, divisórias ajustáveis, janelas flutuantes e modelos salvos por conta e canal.
- Clique no nome em **Ocultos** para recuperar uma live, câmera ou participante. Também dá para desfazer a ocultação, mostrar todos e restaurar o padrão pela barra superior.
- Ocultar uma live remota suspende a assinatura de vídeo e mantém o áudio conforme o volume escolhido. Parar de assistir desliga ambos.
- Sem mudança de banco, servidor ou iOS.

## 30/12/2026 — Web e Windows 1.0.55 em produção

- O app para Windows detecta jogos pelo executável, pelo catálogo e pelas bibliotecas locais. Em Configurações → Atividade de Jogos é possível desligar a detecção e cadastrar jogos. A bandeja do Windows também permite desativar o recurso.
- Amigos e membros do mesmo servidor veem o jogo e o tempo de sessão no perfil, nas listas e no cartão do ResenX. O modo Invisível e o bloqueio ocultam a atividade. O comando `/perfil` não grava o jogo no histórico. O servidor recebe só os dados de exibição e o ícone, sem caminhos locais ou títulos das janelas.
- Corrigida a abertura do canal de áudio no Windows para evitar lives sem som com a captura nativa de janela em 1080p60. O preload entrega a porta de áudio antes de iniciar o auxiliar de captura.
- iOS preservado em 1.0.39 (40). Não há migração de banco.

## 30/12/2026 — Small Update 1.0.54 • Web e Windows • live e chat

- O Desktop Windows 1.0.54 usa captura nativa de janelas compatíveis de 1920 × 1080 em 60 FPS com foco em movimento. Mantida a captura padrão para outras fontes. iOS mantido na versão 1.0.39 (40).

- O chat reconhece rajadas em pacotes pequenos, agrupa atualizações em segundo plano e evita reordenar todo o histórico quando as mensagens chegam em ordem.
- No desktop, as ações da mensagem são criadas ao passar o mouse, navegar pelo teclado ou selecionar a linha. A barra continua montada nas telas pequenas e em dispositivos sem hover.
- [Comparação local com o Small Update 1.0.53](docs/DESEMPENHO-EVENTO.md#chat-em-segundo-plano).

## 29/12/2026 — Small Update 1.0.53 • Web e Windows • desempenho da interface e das chamadas

- Molduras animadas e placas usam imagens estáticas compartilhadas em repouso. Interação e prévia reativam as animações. A janela minimizada ou na bandeja libera o vídeo local de visualização e preserva o envio da chamada e o PiP nativo.
- Menos atualizações de componentes do chat e dos membros durante falas. Consulta de vários perfis H.264, alívio antecipado da fila RTP e teto de 5,2 Mbps no preset 1080p60.
- [Comparação local com 18 mil mensagens por rodada](docs/DESEMPENHO-EVENTO.md). A carga de CPU caiu, mas o receptor ainda ficou abaixo de 60 FPS.

## 29/12/2026 — Integração Cartinha (cartinha.net) + Bot Geral ResenX (`/perfil` e `/cartinha`) • Web e Desktop 1.0.52 • iOS 1.0.39 (40)

- Web e Desktop recebem o cartão horizontal com Cartinha+ junto ao nome, música sob demanda e atualização manual. O histórico lê apenas a cópia local. O iOS acompanha o build sem alteração de interface nativa.

- O ResenX aceita `/cartinha @apelido` em canais e DMs para consultar perfis públicos pelo identificador do Cartinha. `/perfil` continua procurando membros do ResenhaCast. A vitrine inclui banner, moldura, chaveiro, obras e zoom das cartas.
- Para exibir a vitrine no perfil, informe o @ em Configurações → Conexões e confirme um código temporário na bio do Cartinha. Não há formulário de senha do Cartinha para os usuários nem captura de sessão no Electron.
- A migração 14 separa o vínculo pessoal da conta de consulta. Vínculos de teste da migração 13 precisam de nova confirmação. O servidor usa uma conta dedicada e tenta reautenticar em caso de expiração. Se o acesso não voltar, exibe “Cartinha em manutenção”.
- Alteração local em validação. A integração com o serviço real depende da configuração administrativa.

## 29/12/2026 — Áudio 48 kHz sem cortes nas lives, Modo Jogo Zero Input Lag (LoL) e Pastas de Patch Notes • Web e Desktop 1.0.51 (iOS mantido em 1.0.38)

- **Pipeline de Áudio de Transmissão Direto em 48 kHz Estéreo (`ScreenShareAudio` — [`screenAudioDsp.ts`](client/src/screenAudioDsp.ts), [`screenAudioFrames.ts`](client/src/screenAudioFrames.ts), [`screenAudioFrames.worker.ts`](client/src/screenAudioFrames.worker.ts), [`livekit.ts`](client/src/livekit.ts), [`components.tsx`](client/src/components.tsx), [`CallStage.tsx`](client/src/CallStage.tsx), [`StreamPip.tsx`](client/src/StreamPip.tsx), [`desktop/src/main.js`](desktop/src/main.js)):**
  - Substituído o caminho `AudioContext` + `AudioWorkletNode('rc-pcm-capture')` + `createMediaStreamDestination()` pelo pipeline direto `MessagePort` → `Worker` → `MediaStreamTrackGenerator({ kind: 'audio' })` (com fallback para `AudioWorklet` apenas onde Insertable Streams não existir), eliminando o throttling de 64% do clock de `AudioContext` em segundo plano no Windows 11 (~31,9 kHz / 33% de `concealedSamples` e 900 ms de atraso de jitter buffer nas lives auditadas) e mantendo 48.000 Hz / 50 pacotes RTP/s constantes mesmo com o jogo em tela cheia.
  - Elevado o bitrate de `ScreenShareAudio` para `128 kbps` estéreo (`forceStereo: true`, `dtx: false`, `red: true`), ajustado o ganho do transmissor para `1:1` (`0 dB` em `100%` com soft-knee acima de `0.92`, evitando pré-clipping) e alterado `RemoteAudio` nos espectadores para tocar áudio de tela `<= 100%` diretamente no `<audio srcObject>` nativo do WebRTC sem segundo `MediaStreamDestination` nem dupla compressão dinâmica (acionando `AudioContext` `playback` apenas para boost `101%–200%`, agora liberado também nos controles do palco e do PiP).
- **Modo Jogo Zero Input Lag (League of Legends / DX11 Borderless e Tela Cheia) e Estabilidade de Vídeo ([`screenPerformance.ts`](client/src/screenPerformance.ts), [`desktop/src/game-load.js`](desktop/src/game-load.js), [`desktop/src/main.js`](desktop/src/main.js), [`Workspace.tsx`](client/src/Workspace.tsx), [`cosmetics.tsx`](client/src/cosmetics.tsx), [`workspace.css`](client/src/workspace.css)):**
  - Substituído o spawn de `resenha-game-load.exe` (que consultava `D3DKMTQueryStatistics` em até 64 nós WDDM do kernel da GPU a cada 2 s) por amostragem leve de CPU em processo no Node (`os.cpus()` a cada 3 s), deixando o WebRTC medir a pressão real do codificador sem disputar locks do driver de vídeo durante a partida.
  - Removida a sobrecaptura não-harmônica de `68/34 FPS` (`captureRate` agora solicita `60` ou `30 Hz` exatos, alinhados a monitores de 60/120/144 Hz e poupando 13% de cópias de quadros 1080p), eliminadas chamadas `track.applyConstraints({ width, height })` no meio da transmissão no Desktop Windows (adaptando escala/cadência exclusivamente via `RTCRtpSender.setParameters` sem reiniciar a sessão Windows Graphics Capture / DWM sobre a janela do jogo) e deduplicadas atualizações repetidas de `setOverlayIcon` na barra de tarefas.
  - Corrigido falso positivo do Dynacast (`encoding.active === false` quando há zero espectadores assistindo via `autoSubscribe: false`), que antes derrubava transmissões recém-abertas para `960×540` antes de alguém clicar em *Assistir*, e liberada detecção do perfil baseline `H.264` acelerado por GPU (`NVENC/AMF/QSV`) também para compartilhamentos feitos pelo navegador Web (`Chrome`/`Edge`).
  - Expandido `:root[data-game-background]` durante transmissões sem foco na Web e no Desktop para pausar 100% das animações/transições CSS, parar loops `requestAnimationFrame` de `ProfileEffectCanvas`, encerrar decodificadores `AnimatedProfile`, ocultar camadas APNG/WebP decorativas (`.rc-discord-frame`, `.rc-avatar-deco-img`, `.rc-nameplate-art`, `.rc-ambient-glow`) e pular recapturas periódicas de miniatura (`120s`) enquanto o jogador está focado na partida.
- **Pastas de Patch Notes (Últimas 3 Versões — [`whatsNew.ts`](client/src/whatsNew.ts), [`WhatsNewModal.tsx`](client/src/WhatsNewModal.tsx), [`whatsNew.css`](client/src/whatsNew.css), [`Workspace.tsx`](client/src/Workspace.tsx)):**
  - `WhatsNewModal` agora organiza as notas de atualização em abas no estilo de pastas: **Página Principal · v1.0.51 (Atual)** com resumo técnico e atalhos diretos para `Voz e vídeo` e `Desempenho`, acompanhada das pastas das versões anteriores recentes (**v1.0.50** e **v1.0.49**), estritamente limitado às **últimas 3 versões** para consulta limpa sem poluir a interface.
- **Escopo iOS:** mantido intencionalmente sem nova build neste ciclo conforme solicitação explícita do usuário.

## 28/12/2026 — Fim da lista de efeitos • Desktop 1.0.50 • iOS 1.0.38 (39)

- Adicionadas as últimas 70 opções visíveis no seletor, de Travessuras na Neve (Suave) a Sentindo-se com Charme. Web e Windows agora oferecem 375 efeitos na seção Efeitos Discord. Artes diferentes com o mesmo nome conservam IDs próprios e recebem numeração.
- A interface do iOS nativo permanece igual. A compilação usa o arquivo oficial do XcodeGen 2.49.1 com SHA-256 fixo para evitar a instalação demorada pelo Homebrew.

## 28/12/2026 — Nomes em chamada e quinto lote de efeitos • Desktop 1.0.49 • iOS 1.0.37 (38)

- Web e Windows preservam o degradê e a fonte do nome nos cartões de chamada. O fundo fica apenas no rótulo externo e os indicadores ficam juntos à direita. Passe o mouse para ler nomes longos.
- A coleção Efeitos Discord passa de 185 a 305 opções. Os 120 novos efeitos vão de Surfista Prateado a Travessuras na Neve (Beijinho). As miniaturas continuam estáticas.
- O aplicativo nativo iOS acompanha a numeração. A tag usa macOS 15 Intel para evitar a fila ARM da branch.

## 28/12/2026 — Quarto lote de efeitos • Desktop 1.0.48 • iOS 1.0.36 (37)

- A Web e o Windows passam de 125 para 185 efeitos na seção Efeitos Discord. São 60 novas opções de Rosas Sombrias (Azul) até O Quarteto Fantástico, incluindo os 12 signos. Os IDs anteriores foram mantidos. O iOS nativo acompanha a versão sem mudança do seletor.

## 28/12/2026 — Terceiro lote de efeitos • Desktop 1.0.47 • iOS 1.0.35 (36)

- A Web e o Windows passam de 65 para 125 efeitos na seção Efeitos Discord. As 60 novas opções vão de Ondas Ambientais (Lavanda) até Rosas Sombrias (Branco). Os IDs anteriores foram mantidos.
- Os arquivos de animação e miniaturas continuam no Git privado de mídia e exigem sessão. O iOS nativo acompanha a versão sem mudança do seletor.

## 28/12/2026 — Proporção e reprodução dos efeitos • Desktop 1.0.46 • iOS 1.0.34 (35)

- Web e Windows exibem o cartão de referência de 300 × 587 px no Ateliê, no editor, no perfil rápido e na coluna de identidade do perfil completo. A lateral de mensagens usa a mesma proporção na largura disponível. O botão de salvar fica acima da prévia.
- Os APNGs mantêm a transparência original mesmo sob o ponteiro e voltam ao primeiro quadro em cada abertura. O modo de movimento reduzido continua respeitado.
- Luzes Cíclicas (Vaporwave e Iridescente) completam 65 opções no catálogo de efeitos do Discord. O iOS nativo acompanha a versão sem alteração visual nesta entrega.

## 28/12/2026 — Efeitos de perfil • Web e Desktop 1.0.45 • iOS 1.0.33 (34)

- A Web e o Windows ganham 63 efeitos em uma seção própria do Ateliê. A grade carrega miniaturas e a prévia toca o efeito selecionado.
- A API exige sessão para servir os arquivos e restringe os identificadores instalados ao campo de efeito do perfil.

## 28/12/2026 — Molduras Discord na Web e no Desktop 1.0.44 • iOS 1.0.32 (33)

- Na Web e no Windows, o Ateliê ganhou uma coleção separada com busca e 45 páginas. São 521 APNGs e 14 PNGs estáticos em `client/public/cosmetics/molduras-discord/`, servidos pelo próprio ResenhaCast.
- A seleção usa o campo existente `avatar_deco`. O servidor aceita os novos identificadores apenas para molduras instaladas. As 33 opções anteriores e o sorteio de visual foram preservados.

## 28/12/2026 — Cosméticos em Moldura Integrada 1:1, Placas Animadas, Criador Visual, Novidades da Versão e Temas Multijogos • Web e Desktop 1.0.43 (iOS mantido adiado em 1.0.31)

- **Reconstrução dos Efeitos de Perfil por Cantos 1:1 Integrados à Borda ([`client/public/cosmetics/`](client/public/cosmetics/), [`cosmetics.tsx`](client/src/cosmetics.tsx), [`cosmetics.css`](client/src/cosmetics.css), [`ProfileViews.tsx`](client/src/ProfileViews.tsx), [`Workspace.tsx`](client/src/Workspace.tsx), [`workspace.css`](client/src/workspace.css), [`components.tsx`](client/src/components.tsx)):**
  - Substituídos os sprites monolíticos antigos por ornamentos de canto `1:1` em alta resolução (`fx-*-tl/tr/bl/br.webp`, `420px–560px`) posicionados atrás do cartão opaco (`.rc-card-clip`), com aro luminoso na borda e partículas/raios em `<canvas>` restritos ao halo externo, eliminando deformações em cards estreitos ou largos e mantendo banner/textos 100% legíveis.
  - Layouts dedicados por superfície (`mini`, `full`, `dm`, `studio`, `compact`, `self` e `tile`), margem segura `pad = 34` em `UserPopup`, `overflow-x: clip` para preservar prévia sticky no estúdio e contenção limpa no modal mobile e painel lateral da DM (`[Amigo/Bloquear]` e rodapé sem sobreposição).
  - Molduras afinadas no traço (`frost`, `rose-crystal`, `gold-kitsune`, `blue-fire`), estreia de novos temas e cosméticos multijogos (`elden-grace`, `hollow-void`, `nordic-runes` / `nordic-bifrost`, `nether-portal`, `radiant-shard`, `mecha-eva`, `phantom-velvet`) validados também no backend ([`server/src/community.ts`](server/src/community.ts), [`scripts/smoke-test.mjs`](scripts/smoke-test.mjs)) e placas animadas em `.webp`.
- **Variantes Agrupadas, Criador Visual (`Oficina Visual`) e Modal de Novidades ([`CosmeticsStudio.tsx`](client/src/CosmeticsStudio.tsx), [`whatsNew.ts`](client/src/whatsNew.ts), [`WhatsNewModal.tsx`](client/src/WhatsNewModal.tsx), [`whatsNew.css`](client/src/whatsNew.css), [`ConversationTabs.tsx`](client/src/ConversationTabs.tsx), [`AppearanceStudio.tsx`](client/src/AppearanceStudio.tsx), [`SettingsModal.tsx`](client/src/SettingsModal.tsx)):**
  - Recolors organizados em barra de variações ao selecionar a família do cosmético; criador customizado convertido em gaveta expansível com miniaturas visuais de estilo e seletores duplos de paleta.
  - Adicionado `WhatsNewModal` exibido automaticamente por versão com prévias interativas e atalhos diretos para testar molduras, efeitos, placas, oficina e temas, reabrível pelo logo/versão no topo Web (`ConversationTabs`), barra Desktop e `SettingsModal`.
- **Escopo iOS:** mantido intencionalmente em `1.0.31` (sem publicação de IPA neste ciclo conforme orientação explícita do usuário).

## 28/12/2026 — Reformulação Visual: Molduras Adaptativas por Formato, Sprites Animados, Perfis Opacos, Call Limpa e 20 Temas + Controles HUD • Web, Desktop 1.0.42 e iOS 1.0.31

- **Molduras Adaptativas (Círculo, Squircle e Quadrado) e Sprites Animados ([`client/public/cosmetics/`](client/public/cosmetics/), [`cosmetics.tsx`](client/src/cosmetics.tsx), [`cosmetics.css`](client/src/cosmetics.css)):**
  - Todas as 20 molduras ilustradas agora possuem variantes dedicadas por formato (`-sq.webp` squircle e `-box.webp` quadrado além do circular) com autocentralização e seleção reativa via `[data-ui-avatar-shape]`, incluindo novos estilos inspirados em Dark Souls (`souls-ember`), Piltover Hextech (`hextech`), Guardiã Estelar (`star-guardian`), Ilhas das Sombras (`shadow-isles`), Trono de Noxus (`noxus`) e Horizonte de Eventos (`black-hole`), além de molduras forjadas em SVG também adaptadas aos 3 formatos.
  - Novos efeitos animados em `.webp` multi-quadro: `Buraco Negro Vivo` (`black-hole-vortex`), `Dragão da Tempestade` (`dragon-storm`) com múltiplos quadros de raios em sprite em volta do dragão (removidos os riscos simples de `<canvas>`), `Cinzas da Fogueira` (`souls-ash`) e `Runas Hextech` (`hextech-surge`), totalizando 26 molduras, 18 efeitos, 22 placas de nome e 16 combos sem nenhuma menção a `"IA"` na interface.
- **Legibilidade dos Perfis e Call Limpa ([`profile.ts`](client/src/profile.ts), [`cosmetics.css`](client/src/cosmetics.css), [`workspace.css`](client/src/workspace.css), [`Workspace.tsx`](client/src/Workspace.tsx)):**
  - Fundos dos cartões de perfil (`MiniProfilePopover`, `DmProfileSidebar`, `FullProfileModal` e prévia do estúdio) convertidos para gradientes 100% opacos (`color-mix`) sem transparência/vazamento do conteúdo atrás; hierarquia de `z-index` e máscara radial com recuo suave do efeito para as bordas garantem que nenhum efeito cubra avatares ou textos do perfil.
  - Restaurado avatar clássico `<Avatar />` sem moldura/efeitos nos participantes da lista de voz da barra lateral (`.rc-voice-person`), mantendo apenas a estilização do nome (`StyledDisplayName`).
- **20 Temas, 13 Planos de Fundo e Controles Visuais de HUD ([`components.tsx`](client/src/components.tsx), [`appearance.ts`](client/src/appearance.ts), [`AppearanceStudio.tsx`](client/src/AppearanceStudio.tsx), [`styles.css`](client/src/styles.css), [`workspace.css`](client/src/workspace.css)):**
  - Adicionados 6 novos temas (`Cinzas de Lothric`, `Piltover Hextech`, `Guardiã Estelar`, `Trono de Noxus`, `Synthwave 80s`, `Obsidiana Pura`), 13 planos de fundo panorâmicos com controle de intensidade (`ambientOpacity`), 16 cores de destaque e seletores visuais com miniatura para ícones da barra lateral (`railStyle`), destaque de canais (`channelStyle`), estilo da barra de digitação (`composerStyle`) e divisórias (`panelDivider`).

## 27/12/2026 — Sistema de Cosméticos Nitro v2 (Forja WebP + Canvas + 14 Temas e Polimento Estilo Discord) • incluído na release Web / Desktop 1.0.42 / iOS 1.0.31

- **Sistema completo de Cosméticos Nitro & Forja Procedural ([`server/src/database.ts`](server/src/database.ts), [`server/src/community.ts`](server/src/community.ts), [`client/src/community.ts`](client/src/community.ts), [`client/src/cosmetics.tsx`](client/src/cosmetics.tsx), [`client/src/cosmetics.css`](client/src/cosmetics.css), [`client/src/CosmeticsStudio.tsx`](client/src/CosmeticsStudio.tsx)):**
  - **Schema v12 (`users.cosmetics`, `users.presence_status`) e API/WS:** sanitização server-side estrita por slugs permitidos, tokens procedurais `forge:<motivo>:<c1>:<c2>` e cores hex, entregues em `GET /auth/me`, `PATCH /auth/me`, `GET /servers/:id`, `GET /users/:id/profile`, `GET /friends`, `GET /dms` e mensagens/DMs, além de novo endpoint `PUT /auth/me/presence` (`online`, `idle`, `dnd`, `invisible`) com propagação via `presence:update` / `self:presence`.
  - **Coleção em WebP e partículas em `<canvas>`:** molduras ilustradas, efeitos animados de perfil em camada com partículas em `<canvas>`, placas de nome (`Nameplates`), 12 fontes (`Silkscreen`, `Orbitron`, `Cinzel`, `Cinzel Decorative`, `Fredoka`, `Permanent Marker`, `Bangers`, `Black Ops One`, `Pacifico`, `Rubik Glitch`, `JetBrains Mono` e padrão), 14 efeitos tipográficos de nome exibido, superfícies de cartão (`Escuro`, `Vibrante`, `Platina`), conjuntos completos e **Forja Aleatória**.
- **14 Temas, Fundos Artísticos em Vidro e Polimento UI ([`client/src/appearance.ts`](client/src/appearance.ts), [`client/src/AppearanceStudio.tsx`](client/src/AppearanceStudio.tsx), [`client/src/components.tsx`](client/src/components.tsx), [`client/src/styles.css`](client/src/styles.css), [`client/src/workspace.css`](client/src/workspace.css), [`client/src/ProfileViews.tsx`](client/src/ProfileViews.tsx), [`client/src/SettingsModal.tsx`](client/src/SettingsModal.tsx)):**
  - Adicionados 9 novos temas escuros de alto nível (`Meia-Noite Onyx`, `Sakura Velvet`, `Cyber Night`, `Brasa Rubra`, `Aurora Boreal`, `Crepúsculo Solar`, `Abismo Cósmico`, `Ouro Imperial`, `Esmeralda Matrix`), fundos artísticos translúcidos opcionais no vidro (`Santuário Sakura`, `Tokyo Neon`, `Supernova`, `Covil Magma`, `Synthwave 80s`) e raio padrão suavizado para `8px`.
  - Rail lateral de servidores com morph estilo Discord (`50%` → squircle) e pílulas de não-lido, pílula esquerda em canais não-lidos, linha curva de resposta e toolbar flutuante suave no chat, seletor de presença 4-estados no Self Dock, bolhas de status personalizado e atividades em call nos cartões de perfil, e correção do anel `.speak-ring` para não piscar a opacidade do avatar.
  - Corrigida duplicação do toggle `"Notificação sonora de espectadores na live"` na aba `Voz e vídeo` de [`SettingsModal.tsx`](client/src/SettingsModal.tsx) e ajustado `UserPopup` com `ResizeObserver` em [`components.tsx`](client/src/components.tsx) para nunca cortar popovers altos na borda da janela.

## 24/12/2026 — Prévia pausada do YouTube com título real no pop-up AO VIVO do Cinex • Web em produção (Desktop 1.0.41)

- **Miniatura, título em tempo real e card estilo embed pausado do YouTube no pop-up do `Cinex` ([`cinema.ts`](server/src/cinema.ts), [`community.ts`](server/src/community.ts), [`client/src/community.ts`](client/src/community.ts), [`StreamBadge.tsx`](client/src/StreamBadge.tsx), [`Workspace.tsx`](client/src/Workspace.tsx), [`workspace.css`](client/src/workspace.css)):**
  - `captureServerThumb` agora obtém a miniatura estática do YouTube (`hqdefault.jpg`/`mqdefault.jpg`) ao iniciar ou trocar vídeo na sala, e `cinema:presence` + `GET /api/servers/:serverId` propagam `cinemaMeta` (`title`, `sourceType`, `youtubeId`) para todos os membros do servidor.
  - O pop-up `AO VIVO` do `Cinex` (na barra lateral de voz e na lista `BOTS`) agora exibe o título real do vídeo (`Cineminha · <título>`) e, em sessões do YouTube, renderiza o card `.rc-live-pop-thumb.is-yt-paused` com a prévia estática, selo + barra superior com o título do vídeo e botão de play clicável para abrir/assistir imediatamente.

## 24/12/2026 — Correção do loop de seeks/stutter, troca real de qualidade (setPlaybackQualityRange), legendas automáticas ASR no CC e botão central de play/pausa • Web e Desktop 1.0.41

- **Correção crítica de sincronização contínua e resolução real no YouTube ([`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx), [`desktop/src/main.js`](desktop/src/main.js)):**
  - Corrigida condição em `alignYT` que disparava `seekTo` incondicionalmente em cada evento `PLAYING` (`data === 1`), causando loop infinito de buffering, travamento de vídeo e stutter no áudio; agora sempre exige drift acima de `1,8s` com estabilização de `2,4s`.
  - Removido o reload via `loadVideoById` ao trocar qualidade (que causava travamentos sem trocar resolução) e adicionada ponte `postMessage` (`rcYtCmd` ↔ `rcYtBridge`) com `#movie_player.setPlaybackQualityRange` no Desktop Windows, permitindo trocar de verdade entre `2160p`, `1440p`, `1080p`, `720p`, `480p`, `360p`, `240p` e `Auto` sem reiniciar nem lagar a transmissão.
- **Legendas automáticas (ASR) no menu `CC` e remoção de `unloadModule` ([`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx), [`desktop/src/main.js`](desktop/src/main.js)):**
  - Removido `unloadModule('captions')` que apagava o `tracklist` do player; agora todas as faixas (incluindo legendas automáticas `kind: "asr"` via `getPlayerResponse()` no Desktop) ficam listadas e selecionáveis no botão `CC`, permanecendo desligadas por padrão.
- **Botão central interativo de Play/Pausa ([`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx), [`cineminha.css`](client/src/cineminha.css)):**
  - Ocultados overlays nativos inertes do YouTube no Desktop e adicionado o botão central `.cin-center-play`: clicar no botão pausa/despausa a transmissão para a sala; clicar fora dele no vídeo segue alternando/ocultando a interface normalmente.

## 24/12/2026 — YouTube Watch Together: legendas desligadas por padrão + seletor de qualidade e recuperação pós-anúncio/buffering • Web e Desktop 1.0.40

- **Legendas do YouTube desligadas por padrão e botão `CC` integrado ([`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx)):**
  - Configurado `cc_load_policy: 0` na inicialização do `YT.Player` e descarregamento automático do módulo `captions` (`setOption('captions', 'track', {})` + `unloadModule('captions')`) em `onReady`, `onApiChange` e `onStateChange` enquanto nenhuma faixa estiver selecionada, evitando que legendas ativem sozinhas.
  - O botão **`CC`** da barra do player agora lista `Desativada` e as faixas de idioma disponíveis no vídeo (`tracklist`), persistindo a preferência individual em `localStorage` (`resenhacast:yt-cc`).
- **Seletor individual de qualidade no YouTube + proteção anti-dessincronização ([`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx), [`cineminha.css`](client/src/cineminha.css)):**
  - Adicionado seletor de qualidade tanto na barra inferior (ao lado do `CC`) quanto na aba `Controles` (`Auto`, `2160p (4K)`, `1440p`, `1080p`, `720p`, `480p`, `360p`, `240p`, `144p`), usando `loadVideoById`/`cueVideoById` no timestamp ao vivo da sala para aplicar a qualidade escolhida sem perder sincronia e salvando em `resenhacast:yt-quality`.
  - Ao sair de buffering (`st === 3 → 1`) por internet lenta, o player executa realinhamento imediato (`alignYT(true)`) ao tempo da sala.
- **Prioridade do host / maioria com AdBlock durante anúncios locais no browser ([`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx), [`server/src/cinema.ts`](server/src/cinema.ts)):**
  - Detecção de anúncio ativo via `getVideoData()?.video_id` / duração divergente (`detectYtAd`), suprimindo sobrescrita de duração (`duration`), `seekTo` no anúncio e avanço prematuro da fila (`advance`) enquanto exibe aviso não intrusivo e libera clique no botão nativo *Pular anúncio* (`.cin-yt-shield.is-ad-playing`). Assim que o anúncio termina, o espectador salta instantaneamente para a posição ao vivo do host/sala.
  - Corrigido o handler `command === 'duration'` em `server/src/cinema.ts` para ler `req.body?.duration ?? req.body?.position` e respeitar permissão de controle quando a duração já existe.

## 24/12/2026 — Correção da tela preta do YouTube no Cineminha (Electron Desktop + Grid CSS) • Web e Desktop 1.0.39

- **Desktop Windows (`Origin`/`Referer` no YouTube Embed — [`desktop/src/main.js`](desktop/src/main.js), [`desktop/package.json`](desktop/package.json)):**
  - Corrigido o interceptor `onBeforeSendHeaders` no processo principal do Electron que sobrescrevia o cabeçalho `Origin` em chamadas internas `/youtubei/v1/player` e `/youtubei/v1/next` dentro do iframe do YouTube com `https://app.resenhacast.online`, fazendo a API do player retornar `HTTP 403` e travar o reprodutor em tela preta (`state: 3`, `0s`).
  - Agora apenas navegações `subFrame` iniciais de `/embed/` sem `Referer` HTTP válido recebem `Referer: https://app.resenhacast.online/`, preservando integralmente o `Origin` same-origin das requisições internas do player. Validado ao vivo no Electron real (`desktop/node_modules/electron`) com reprodução em `state: 1` e AdBlocker `@ghostery/adblocker-electron` ativo.
- **Layout do iframe do YouTube no Cineminha e PiP ([`cineminha.css`](client/src/cineminha.css), [`workspace.css`](client/src/workspace.css), [`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx)):**
  - Alterado `.cin-yt-stage`, `.cin-yt-frame` e `.cin-yt-slot` para `position: absolute; inset: 0; width: 100%; height: 100%`, acompanhando `<video>` no `.cin-screen` (CSS Grid) para eliminar colapso/encolhimento vertical em qualquer tamanho de tela ou sobreposição.
  - Garantido `position: relative` em `.cin-yt-err-box` e `.rc-pip-cinema-slot`, além de janela de graça de `2000ms` para resposta de autoplay antes de exibir o botão manual.

## 24/12/2026 — Badge `Tocando` padronizado, YouTube Watch Together com busca no Cineminha e AdBlock no Desktop • Desktop 1.0.38 e iOS 1.0.30 (31)

- **Badge `Tocando` e equalizador animado padronizados ([`StreamBadge.tsx`](client/src/StreamBadge.tsx), [`Workspace.tsx`](client/src/Workspace.tsx), [`workspace.css`](client/src/workspace.css)):**
  - Texto suavizado para **`Tocando`** (sem caixa alta agressiva), especificidade corrigida contra `.rc-app-shell button` e `.rc-live-row-wrap > button:first-child` para manter tamanho compacto e idêntico nos canais de voz, na lista `BOTS` e no pop-up do `Radex`.
  - Equalizador `.rc-eq-mini` mantido ativo e sincronizado entre sidebar, hover e pop-up sempre que as animações não estiverem explicitamente desativadas nas preferências (`data-perf-animations="off"`).
- **Mini-Navegador YouTube Watch Together + AdBlock Desktop + Sync robusto ([`cinemaYoutube.ts`](server/src/cinemaYoutube.ts), [`cinema.ts`](server/src/cinema.ts), [`Cineminha.tsx`](client/src/Cineminha.tsx), [`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx), [`cineminha.css`](client/src/cineminha.css), [`desktop/src/main.js`](desktop/src/main.js), [`desktop/package.json`](desktop/package.json)):**
  - Nova rota autenticada `GET /api/cinema/:serverId/:channel/youtube/search?q=...` (sem chave de API, com cache em memória) e botão **`▶ YouTube`** na tela principal e na aba **`Conteúdo`** do Cineminha para pesquisar vídeos por nome ou colar links, adicionar à fila ou assistir em sincronia coletiva.
  - Hardening do player sincronizado no Cineminha: montagem em slot interno isolado (`cin-yt-slot`) evitando corrupção de DOM ao trocar vídeos na fila, fallback automático `youtube.com` ↔ `youtube-nocookie.com`, detecção de bloqueio de autoplay com botão de desbloqueio e ajuste anti-drift com debounce.
  - **Bloqueio de anúncios e correção de Erro 150/153 no Desktop Windows:** integrado `@ghostery/adblocker-electron`, filtro imediato em `session.webRequest.onBeforeRequest`, ajuste de `Referer`/`Origin` em `onBeforeSendHeaders` e observer de auto-skip em subframes do YouTube (`did-frame-finish-load`).

## 24/12/2026 — Novo Radinho 24h (Multi-API + Hero 3D), Bot Radex, avatar Cinex e Cineminha completo • Desktop 1.0.37 e iOS 1.0.29 (30)

- **Revamp visual do Radinho com banner 3D do Radex ([`radex-hero.webp`](client/public/radex-hero.webp), [`RadinhoModal.tsx`](client/src/RadinhoModal.tsx), [`workspace.css`](client/src/workspace.css)):**
  - Novo banner hero 3D `.rc-radinho-hero` (mais compacto que o do Cineminha, com o mascote quadrado Y2K `Radex` sobre uma mesinha de madeira no tema escuro oficial), seletor `Na sala / Só pra mim`, botão para colar **URL HTTPS** direta de streaming e botão de áudio local no topo.
  - Layout em grade responsiva (2 colunas no desktop e 1 no mobile), barra de busca + filtro por país, 17 abas de categorias e estilos (`Em alta 24h`, `Favoritas`, `Brasil`, `Internacional`, `Lo-Fi & Chill`, `Sertanejo & Forró`, `Pagode & Samba`, `MPB & Brasilidades`, `Pop & Hits`, `Rock & Metal`, `Eletrônica & Synth`, `Hip-Hop & Rap`, `Animes & Games`, `Jazz & Blues`, `Flashback 80s/90s`, `Clássica`, `Notícias & Esportes`), paginação *Carregar mais estações* e deck inferior com controle de volume e mudo.
- **Agregador multi-API de rádios no backend ([`server/src/radio.ts`](server/src/radio.ts), [`community.ts`](server/src/community.ts)):**
  - Novo endpoint autenticado `GET /api/radio/stations` com cache em memória combinando **4 fontes** sem anúncios intrusivos: curadoria verificada 24h (Hunter.FM, 89 FM, Antena 1, Saudade FM, Radio Paradise, Nightride FM, NTS, FluxFM Chillhop, Radio France FIP), **SomaFM** (`api.somafm.com/channels.json`), **OnlineRadios API** (`onlineradios.app/api/v1`) e **Radio-Browser** com failover entre espelhos (`de1`, `fi1`, `nl1`, `at1`).
  - Filtragem estrita de streams diretos em **`https://`** compatíveis com `<audio>` em navegadores desktop/mobile e deduplicação automática por URL e nome.
- **Bot Radex e experiência opt-in do Radinho ([`radex.webp`](client/public/radex.webp), [`StreamBadge.tsx`](client/src/StreamBadge.tsx), [`Workspace.tsx`](client/src/Workspace.tsx), [`CyberLounge.tsx`](client/src/CyberLounge.tsx), [`RadinhoModal.tsx`](client/src/RadinhoModal.tsx), [`icons.tsx`](client/src/icons.tsx), [`community.ts`](server/src/community.ts)):**
  - Criado o mascote quadrado Y2K `Radex` (`client/public/radex.webp`, com grade horizontal, mostrador retrô e visual alinhado ao `Cinex`) e atualizado o ícone `IcRadio`.
  - Radinho integrado como bot `Radex` na seção `BOTS — 2`, na lista do canal de voz e no `CyberLounge`, exibindo badge **`TOCANDO`** com equalizador animado e pop-up contextual com estação atual, volume e controles.
  - **Áudio opt-in individual:** entrar em uma call ou outro usuário ligar a rádio não inicia reprodução automática; cada participante escolhe quando ouvir clicando em **Ouvir radinho** / **Parar de ouvir** no pop-up do `Radex`.
  - Adicionado `radioChannels` em `GET /api/servers/:serverId` e `serverId` em `radio:update` para visibilidade fora da call.
- **Correção do avatar do Cinex ([`components.tsx`](client/src/components.tsx)):**
  - `Avatar` agora reconhece rotas locais de imagem (`/cinex.webp`, `/radex.webp`), corrigindo o pop-up do `Cinex` que exibia o caminho em texto no lugar da imagem.
- **Aba `Conteúdo` completa, botão `Cinex Biblioteca ↗` e YouTube sincronizado ([`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx), [`Cineminha.tsx`](client/src/Cineminha.tsx), [`cinema.ts`](server/src/cinema.ts), [`cineminha.css`](client/src/cineminha.css)):**
  - Adicionado botão clicável **Cinex Biblioteca ↗** no topo do menu lateral do player para abrir a biblioteca completa (upload e organização de pastas) mesmo durante uma reprodução.
  - Aba `Conteúdo` reorganizada em 3 sub-abas dentro do menu lateral: **`Biblioteca`** (busca, filtros, pastas e botão rápido de envio/upload de vídeo), **`Magnet`** (colar link e explorar a árvore de pastas/arquivos reais do torrent com ações diretas `+ Fila` e `▶ Tocar`) e **`YouTube`** (`start-youtube` + fila coletiva sincronizada com IFrame Player `controls=0` controlado pelos controles do Cineminha).

## 24/12/2026 — Controle lateral do Cineminha em 3 abas, fila coletiva, modais nativos e permissões • Desktop 1.0.36 e iOS 1.0.28 (29)

- **Menu lateral em 3 abas no player do Cineminha ([`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx), [`cineminha.css`](client/src/cineminha.css)):**
  - **`Controles`:** controles de transporte compactos em uma linha (`-10s`, `Play/Pause`, `+10s`), indicação de quem colocou o vídeo, volume individual, seleção de qualidade, tela cheia, atalho de `Próximo da fila` para administradores e encerramento da sessão.
  - **`Conteúdo`:** miniatura navegável da biblioteca dentro do próprio player com busca, filtros (`Tudo`, `Últimos assistidos` e pastas criadas), campo rápido para enfileirar Magnet Link e ações diretas de **`+ Fila`** e **`▶ Tocar`** sem precisar parar a transmissão atual.
  - **`Fila`:** visualização do item em reprodução e dos próximos da fila com contador na aba, arrastar/soltar ou setas `↑`/`↓` para reorganizar, passar item na frente (`▶`), pular para o próximo e remover itens da fila.
- **Fila coletiva, sincronização em tempo real e modais no estilo ResenhaCast ([`cinema.ts`](server/src/cinema.ts), [`cinemaMagnet.ts`](server/src/cinemaMagnet.ts), [`community.ts`](server/src/community.ts), [`Cineminha.tsx`](client/src/Cineminha.tsx), [`Workspace.tsx`](client/src/Workspace.tsx)):**
  - Endpoints `/cinema/:channel/queue`, `/queue/reorder`, `/queue/next`, `/queue/:qid/play` e `DELETE /queue/:qid` sincronizados via `cinema:state` com versionamento monotônico e avanço automático ao final de cada vídeo (`advanceQueue` + proteção contra `onEnded` prematuro).
  - Substituídos os `confirm()` nativos do navegador/Electron por modais nativos no padrão visual do ResenhaCast (`.cin-confirm-modal`) ao trocar vídeo em reprodução — oferecendo **Adicionar à fila**, **Substituir agora** (quando permitido) e **Cancelar** — e ao remover pastas.
  - Corrigida a altura da área `.rc-cinema-portal-slot` no grid multistream mobile (`@media (max-width: 768px)` em [`workspace.css`](client/src/workspace.css)) para manter o player e as 3 abas visíveis sem colapsar em telas estreitas.
- **Lógica de permissões do Cineminha ([`cinema.ts`](server/src/cinema.ts), [`community.ts`](server/src/community.ts), [`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx)):**
  - Qualquer membro da chamada pode adicionar vídeos ou Magnet Links à fila coletiva (`POST /queue`).
  - Quem colocou o vídeo atual controla reprodução, pausa, avanço/seek e substituição do próprio vídeo; outros membros comuns ficam com transporte e barra de progresso desabilitados para esse vídeo.
  - Administradores do servidor (`PERM.ADMINISTRATOR`) mantêm controle total: reproduzir/pausar/buscar/encerrar qualquer vídeo, passar itens na frente na fila, reorganizar, pular e remover qualquer item.

## 24/12/2026 — Quality of Life estilo Discord, mensagens fixadas, barra de formatação, spoilers e som de call • Desktop 1.0.35 e iOS 1.0.27 (28)

- **Quality of Life global e navegação ([`ConversationTabs.tsx`](client/src/ConversationTabs.tsx), [`Workspace.tsx`](client/src/Workspace.tsx), [`ChatPanel.tsx`](client/src/ChatPanel.tsx), [`workspace.css`](client/src/workspace.css)):**
  - **Quick Switcher (`Ctrl+K` / `Cmd+K`) e `Ctrl+Tab`:** abertura global com prioridade para não-lidas, busca em canais/DMs/amigos/servidores e navegação por teclado (`↑`/`↓`/`Enter`).
  - **Mensagens fixadas em tempo real (`pinned_messages` / schema v11):** endpoints `/channels/:id/pins` e `/dms/:id/pins` ([`database.ts`](server/src/database.ts), [`community.ts`](server/src/community.ts)), botão no cabeçalho e no drawer da call, salto suave para a mensagem original e tag `Fixada`.
  - **Menus contextuais nativos:** menu de canal (botão direito: *Marcar como lido*, *Abrir em nova aba*, *Silenciar canal*, *Copiar nome*, *Renomear/Excluir*), menu de mensagem (`⋯` e botão direito: *Responder*, *Fixar/Desafixar*, *Copiar texto*, *Editar/Apagar*), botão *Marcar servidor como lido* no menu do servidor e atalho seta `↑` no composer vazio para editar a última mensagem própria.
  - **Status rápido no dock:** clicar no próprio perfil no dock inferior esquerdo abre pop-up compacto para copiar `@username`, alterar/limpar `custom_status` via presets ou texto e acessar perfil/configurações.

- **Padronização do som de chamada ([`sounds.ts`](client/src/sounds.ts)):**
  - `peerJoin` e `peerLeave` mapeados para `/sounds/join-call.mp3` e `/sounds/leave-call.mp3` em `SOUND_FILES`, fazendo com que todos os participantes da call ouçam exatamente o mesmo efeito de entrada/saída que o próprio usuário.
- **Lista de voz, LiveBadge e Mini Perfil ([`Workspace.tsx`](client/src/Workspace.tsx), [`StreamBadge.tsx`](client/src/StreamBadge.tsx), [`CallStage.tsx`](client/src/CallStage.tsx), [`components.tsx`](client/src/components.tsx)):**
  - Clicar com o botão esquerdo em um participante na lista da call abre o **Mini Perfil** em vez do diálogo isolado de volume.
  - Clicar em `AO VIVO` mantém o pop-up de prévia aberto e exige o clique em **Ver transmissão** (`Ver minha transmissão` para si mesmo) antes de assinar o stream, inclusive na lista lateral de membros (`MemberSections`).
  - **Menu contextual redesenhado (`VoiceContextMenu`)** com o estilo visual do ResenhaCast e ações reais alinhadas ao Discord: `Perfil`, `Mencionar`, `Mensagem`, `Adicionar nota` (*Visível apenas para você*, persistida em `/users/:id/note`), slider estilizado `Volume do usuário` (`0–200%`), checkboxes customizados (`Silenciar`, `Silenciar efeitos sonoros`, `Desativar vídeo` com efeito local real em `soundboard:play` e `CallStage`, além de `Ver transmissão` / `Silenciar transmissão`), `Convidar para o servidor ›`, `Adicionar/Remover amigo`, `Bloquear/Desbloquear` e submenus de servidor (`Cargos ›`, `Expulsar do servidor`, `Banir do servidor`).
- **Chat, foco contínuo, formatação e spoilers ([`ChatPanel.tsx`](client/src/ChatPanel.tsx), [`ChatExtras.tsx`](client/src/ChatExtras.tsx), [`Workspace.tsx`](client/src/Workspace.tsx), [`workspace.css`](client/src/workspace.css), [`database.ts`](server/src/database.ts), [`community.ts`](server/src/community.ts), [`client/src/community.ts`](client/src/community.ts)):**
  - Removido o texto de dica inferior (`.rc-composer-hint`).
  - Mantido o foco no campo de texto após enviar mensagens tanto com `Enter` quanto clicando/tocando no botão **Enviar mensagem** (desktop, call drawer e mobile) e ao fechar/enviar mídia no modal de anexo.
  - Barra flutuante de formatação ao selecionar texto no composer (`B`, `I`, `U`, `S`, `❝`, `</>`, Spoiler `||...||`) com renderização de `__sublinhado__`, `> citação` e `||spoiler||` clicável para revelar.
  - Migration v10 (`attachments.spoiler` e `dm_attachments.spoiler`) + checkbox **Marcar como spoiler** no envio de imagens/vídeos, exibindo mídia desfocada até o clique em **SPOILER**.

## 24/12/2026 — Estilo, tamanho e altura arrastável das legendas no Cineminha • Desktop 1.0.34 e iOS 1.0.26 (27)

- **Personalização completa das legendas ([`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx), [`cineminha.css`](client/src/cineminha.css)):**
  - **Estilos no menu `CC`:** escolha entre **Fundo** (caixa escura translúcida), **Branca** (texto branco transparente com contorno preto nítido) e **Amarela** (clássico de cinema com contorno preto).
  - **Tamanho e altura persistentes:** sliders de **Tamanho** (`65%–160%`) e **Altura** (`3%–45%`) no menu `CC`, botão `Padrão` e posição inicial mais baixa próxima ao rodapé (`5%`).
  - **Ajuste direto com o mouse:** quando os controles estão ativos, é possível arrastar a própria legenda verticalmente com o mouse ou toque para posicionar em qualquer altura do vídeo.

## 24/12/2026 — Correção definitiva do layout e deduplicação das legendas no Cineminha • Desktop 1.0.33 e iOS 1.0.25 (26)

- **Legendas em formato padrão de cinema sem empilhamento nem quebra por palavra ([`cineminha.css`](client/src/cineminha.css), [`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx), [`cinemaSubtitles.ts`](server/src/cinemaSubtitles.ts)):**
  - Restringido o seletor `.cin-screen > :is(button, span)` para filhos diretos e renderizadas as linhas de legenda em `.cin-sub-line` (`position: static; display: inline-block; max-width: 100%; width: min(92%, 980px)`), eliminando o colapso de largura palavra por palavra e a sobreposição vertical das linhas sobre a barra de controles.
  - Tipografia responsiva proporcional ao vídeo (`clamp(16px, 2.5cqw, 28px)`), altura adaptativa acima da barra quando os controles estão ativos (`.cin-player.awake .cin-subtitles`), intervalo WebVTT `[start, end)` com deduplicação de cues idênticos, remoção de tags ASS/desenhos vetoriais e sincronia via evento `timeupdate`.

## 24/12/2026 — Correção definitiva de buffer multi-arquivo, seek HLS, caminhos longos e lista individual de torrents em buffer • Desktop 1.0.32 e iOS 1.0.24 (25)

- **Download focado exclusivamente no arquivo escolhido e inicialização imediata ([`cinemaMagnetWorker.ts`](server/src/cinemaMagnetWorker.ts)):**
  - Adicionado `deselect: true` no `client.add(...)` e controle de intervalos selecionados (`activeRanges` + `torrent.critical` para cabeçalho inicial e índice `Cues` final), eliminando o comportamento padrão do WebTorrent que baixava todos os arquivos de torrents de séries simultaneamente em paralelo e impedia o arquivo selecionado de avançar no buffer.
  - Probe (`ffprobe`) agora aguarda a peça inicial e a peça final `Cues` estarem em disco antes de rodar, e extração de legendas embutidas é consolidada em um único passe após o download completo, evitando contenção sobre `/raw`.
  - Fallback automático para `/raw` e recuperação de erro quando caminhos no Windows excedem `MAX_PATH` (`>= 240` caracteres) ou quando o pipeline local falha, além de preservação do estado `error` no ticker.
- **Lista individual de torrents e arquivos em buffer local ([`cinemaMagnet.ts`](server/src/cinemaMagnet.ts), [`cinema.ts`](server/src/cinema.ts), [`Cineminha.tsx`](client/src/Cineminha.tsx), [`cineminha.css`](client/src/cineminha.css)):**
  - Endpoints `/magnet/cached` (`GET`, `DELETE /:infoHash`, `DELETE` total), badge `Em buffer` por arquivo na árvore, painel **Torrents em buffer local** para alternar, recarregar ou excluir buffers individualmente e gravação serializada/atômica de `.rc-cache.json`.
  - Modal do Cineminha renderizado via `createPortal(..., document.body)` com `z-index: 1250` e correção do `seekSeq` no `selectFile`.

## 24/12/2026 — Isolamento anti-cache HTTP por torrent/seek (`hlsTag`) e trava de `seekableEnd` • Desktop 1.0.31 e iOS 1.0.23 (24)

- **Fim da reutilização de buffer entre torrents/episódios e seeks ([`cinemaMagnetWorker.ts`](server/src/cinemaMagnetWorker.ts), [`cinemaMagnet.ts`](server/src/cinemaMagnet.ts), [`cinema.ts`](server/src/cinema.ts), [`Cineminha.tsx`](client/src/Cineminha.tsx), [`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx)):**
  - Segmentos `.ts` agora carregam prefixo único por execução (`seg_<runTag>_%04d.ts`), rota `/magnet/hls/<tag>/playlist.m3u8` validada contra a sessão ativa e `Cache-Control: private, no-store, no-cache`, impedindo que o cache HTTP do navegador reproduza fragmentos do início ou de outro torrent.
  - Trocar de Magnet Link ou selecionar outro episódio encerra imediatamente a sessão `magnet` anterior na sala e limpa o estado visual antes de carregar o novo torrent.
  - Corrigida trava em `CinemaPlayer.align()` para nunca aplicar `el.currentTime` além de `el.seekable.end()` (eliminando o salto para o fim quando a playlist de destino acabou de reiniciar), além de limpeza de `magnet-cache` / `magnet-tmp` na VPS no deploy.

## 24/12/2026 — Seek real no Magnet, barra de buffer YouTube e match de legenda por episódio • Desktop 1.0.30 e iOS 1.0.22 (23)

- **Seek funcional e sincronia travada no Magnet Link ([`cinemaMagnetWorker.ts`](server/src/cinemaMagnetWorker.ts), [`cinemaMagnet.ts`](server/src/cinemaMagnet.ts), [`cinema.ts`](server/src/cinema.ts), [`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx)):**
  - Priorização simultânea do bloco final (índice `Cues` do Matroska) e dos blocos ao redor do destino no `seek`, com `seekSeq` monotônico impedindo ticks antigos de sobrescreverem `hlsBaseOffset`.
  - Removida rejeição `409` por avanço de `version` em comandos de `seek`/`play`/`pause`, eliminando o retorno forçado para `0:00`.
  - Passado `startPosition` dinâmico ao `Hls` e habilitado salto direto dentro da janela disponível da playlist, sincronizando quem entra depois dentro de `< 0,5 s`.
- **Barra de progresso estilo YouTube ([`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx)):**
  - Camada cinza-claro sobre a trilha cinza mostrando exatamente até onde já está em buffer (`bufferedUntil` / `readySeconds` / `el.buffered`).
- **Filtro de legendas por episódio ([`cinemaSubtitles.ts`](server/src/cinemaSubtitles.ts), [`cinemaMagnet.ts`](server/src/cinemaMagnet.ts)):**
  - `matchSubtitleToVideo` associa `.srt`/`.ass`/`.vtt` externos do torrent estritamente ao episódio selecionado (`S06E09`, stem e pasta), evitando carregar legendas de outros episódios da série.

## 24/12/2026 — Magnet sincronizado (HLS 720p/seek/multi-áudio/legendas/.srt), árvore de pastas e toggles nativos • Desktop 1.0.29 e iOS 1.0.21 (22)

- **Pipeline HLS sincronizado + buffer coletivo no Magnet Link ([`cinemaMagnetWorker.ts`](server/src/cinemaMagnetWorker.ts), [`cinemaMagnet.ts`](server/src/cinemaMagnet.ts), [`cinema.ts`](server/src/cinema.ts), [`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx)):**
  - Adicionado pré-buffer sincronizado na sala (`buffering` coletivo até os primeiros segmentos H.264/AAC ficarem prontos), eliminando o loop no início (`0:00`) e a dessincronização entre espectadores.
  - Um único pipeline FFmpeg compartilhado gera segmentos HLS (`720p` H.264 8-bit recomendado, `480p` ou `1080p`) consumidos via `hls.js` / Safari nativo por todos os participantes, além de suporte real a seek (`-ss` sobre `/raw` com HTTP `206 Partial Content`) sem retornar ao início.
  - Adicionada seleção de faixas de áudio embutidas (ex.: Dual-Audio JAP/ENG) para a sala.
- **Legendas embutidas, do torrent e upload externo de `.SRT`/`.VTT`/`.ASS` ([`cinemaSubtitles.ts`](server/src/cinemaSubtitles.ts), [`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx)):**
  - Extração automática de legendas de texto embutidas no `.mkv` (ASS/SRT) e arquivos `.srt`/`.ass`/`.vtt` do próprio torrent em WebVTT sincronizado com o relógio coletivo.
  - Novo botão `CC` na barra do player com troca de legenda e envio de arquivo externo (`.srt`/`.vtt`/`.ass`) compartilhado em tempo real com a sala.
- **Nova tela minimalista do Magnet, árvore de pastas e toggles nativos ([`Cineminha.tsx`](client/src/Cineminha.tsx), [`cineminha.css`](client/src/cineminha.css)):**
  - Ao abrir `Magnet Link`, lê automaticamente o link da área de transferência quando disponível ou abre tela minimalista focada para colar o magnet.
  - Lista de episódios/arquivos em árvore hierárquica de pastas expansíveis, com detalhes ao passar o mouse (tamanho, formato e modo).
  - Dois toggles no padrão visual do ResenhaCast: **Cópia temporária local (6 h)** e **Cópia permanente no ResenhaCast** (salva na biblioteca definitiva assim que o download concluir).
- **Correção definitiva do Mute de áudio no streaming ([`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx), [`CallStage.tsx`](client/src/CallStage.tsx), [`components.tsx`](client/src/components.tsx)):**
  - Corrigido ganho Web Audio que ignorava o estado `muted` no `CinemaPlayer` e no `RemoteAudio`, e adicionado botão clicável de Mute diretamente nos controles da transmissão no palco (`CallStage`).

## 24/12/2026 — Magnet isolado sem crash, Auto-PiP 4 cantos, pré-call mutado/surdo e polimento visual • Desktop 1.0.28 e iOS 1.0.20 (21)

- **Worker BitTorrent isolado sem crash no Alpine (`musl`) ([`cinemaMagnetWorker.ts`](server/src/cinemaMagnetWorker.ts), [`cinemaMagnet.ts`](server/src/cinemaMagnet.ts), [`Dockerfile`](Dockerfile)):**
  - Execução do `webtorrent` isolada em processo filho dedicado (`fork`) com `utp: false` (impedindo `SIGSEGV` do módulo nativo `utp-native` em Node Alpine `musl`) e `Dockerfile` atualizado com `--omit=optional`, garantindo estabilidade absoluta do processo principal mesmo sob carga/erro de torrent.
- **Picture-in-Picture automático e proporcional nos 4 cantos ([`StreamPip.tsx`](client/src/StreamPip.tsx), [`Workspace.tsx`](client/src/Workspace.tsx)):**
  - Ao sair da tela da call para qualquer canal, DM, servidor ou tela inicial enquanto assiste a uma live/Cineminha, o PiP abre automaticamente e acompanha a navegação.
  - Snap magnético nos 4 cantos (`superior esquerdo/direito`, `inferior esquerdo/direito`) sem invadir o cabeçalho superior e 3 tamanhos proporcionais (`P`/`M`/`G`) calculados pelo aspecto real do vídeo (`videoWidth / videoHeight`), sem barras pretas.
  - Clique no botão `AO VIVO` da lista de membros e menu de contexto agora assistem exatamente `screen:<userId>`.
- **Ensurdecer vs DMs e estado pré-call ([`Workspace.tsx`](client/src/Workspace.tsx), [`sounds.ts`](client/src/sounds.ts)):**
  - `Ensurdecer` e `Mutar` agora podem ser alternados antes de entrar na call e são preservados ao conectar e sair da chamada.
  - Sons de mensagem privada (`DM`), menção e mensagens de texto continuam tocando mesmo quando ensurdecido na chamada de voz.
- **Correções visuais e responsivas ([`CallStage.tsx`](client/src/CallStage.tsx), [`StreamBadge.tsx`](client/src/StreamBadge.tsx), [`livekit.ts`](client/src/livekit.ts), [`workspace.css`](client/src/workspace.css)):**
  - Corrigidos sobreposições no topo dos tiles, transparência nos pop-ups e menu de layout (os 6 layouts nítidos em fundo sólido), tooltip de espectadores adaptativo, filtro de IDs opacos de track no rótulo compartilhado e card de transmissão 16:9 sem vazios verticais no mobile.

## 24/12/2026 — Correção completa: WebTorrent no servidor, 6 layouts no palco e sons MP3 oficiais • Desktop 1.0.27 e iOS 1.0.19 (20)

- **Magnet Links reais no Cineminha ([`cinemaMagnet.ts`](server/src/cinemaMagnet.ts), [`cinema.ts`](server/src/cinema.ts), [`Cineminha.tsx`](client/src/Cineminha.tsx), [`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx)):**
  - Adicionado `webtorrent` (`^3.0.21`) diretamente em `server/package.json` / `package-lock.json` para habilitar busca de peers/DHT e download sequencial apenas do arquivo selecionado.
  - Novo comando sincronizado `start-magnet` no Cineminha: vídeos Magnet agora rodam dentro do player coletivo (`CinemaPlayer`) no palco principal (com Play/Pause/Seek sincronizados, volume, PiP, contador de espectadores e som de entrada/saída), incluindo remux FFmpeg em tempo real para `.mkv`/`.mov`/`.avi` e liberação imediata do cliente WebTorrent quando ocioso.
- **Restauração dos 6 layouts e correções no palco ([`CallStage.tsx`](client/src/CallStage.tsx), [`Workspace.tsx`](client/src/Workspace.tsx), [`StreamBadge.tsx`](client/src/StreamBadge.tsx)):**
  - Restauradas todas as 6 visualizações (`Grade`, `Só telas`, `Só câmeras`, `Destacar tela`, `Destacar câmera`, `Participantes`) e o botão `Destacar` nos cards de câmera.
  - Corrigida limpeza de `watchedStreams` quando uma live encerra (impedindo re-entrada automática ao reiniciar) e adicionado hover na área inteira do participante em transmissão na barra lateral.
  - Miniaturas do Cineminha agora também são capturadas pelo servidor no início (`cover.jpg`) e a cada 120s com `ffmpeg`.
- **14 sons MP3 oficiais (`client/public/sounds/*.mp3`, [`sounds.ts`](client/src/sounds.ts), [`SettingsModal.tsx`](client/src/SettingsModal.tsx)):**
  - Integrados todos os áudios de `F:\resenha sons` (`startup`, `join`, `leave`, `mute`, `unmute`, `screenStart`, `screenStop`, `viewerJoin`, `viewerLeave`, `cinemaStart`, `cinemaEnd`, `mention`/`dm`, `error`, `ringtone`) com cache em `AudioBuffer`, compressor e fallback Web Audio.

## 24/12/2026 — Multistream voluntário, AO VIVO, PiP interno, Cineminha e Magnet Links • Desktop 1.0.26 e iOS 1.0.18 (19)

- **Participação independente nas transmissões ([`livekit.ts`](client/src/livekit.ts), [`Workspace.tsx`](client/src/Workspace.tsx), [`CallStage.tsx`](client/src/CallStage.tsx)):**
  - Entrar em uma call não assiste automaticamente a nenhuma transmissão nem ao Cineminha.
  - Conexão LiveKit alterada para `autoSubscribe: false`, mantendo áudio de voz e câmeras assinados e assinando `ScreenShare` / `ScreenShareAudio` **somente** quando o usuário clica para assistir (economizando banda, CPU, GPU e memória).
  - Grade multistream responsiva com destaque de uma transmissão principal sem fechar as demais e parada individual de visualização sem sair da call.
- **Indicador AO VIVO, miniaturas estáticas, contador de espectadores e notificações sonoras ([`StreamBadge.tsx`](client/src/StreamBadge.tsx), [`streamState.ts`](server/src/streamState.ts), [`sounds.ts`](client/src/sounds.ts), [`SettingsModal.tsx`](client/src/SettingsModal.tsx)):**
  - Área de interação própria para `AO VIVO` na barra lateral (clicar no nome/avatar nunca inicia a live), com pop-up contextual de hover/clique/toque exibindo avatar, nome, conteúdo compartilhado, miniatura estática atualizada a cada 120s (descartada ao encerrar), contador de espectadores e botão de assistir/parar.
  - Contador de espectadores em tempo real (`IcEye` + tooltip/toque com lista de nomes e avatares) sincronizado via WS (`stream:snapshot`, `stream:viewers`, `stream:watch`, `stream:unwatch`).
  - Sons discretos de entrada e saída de espectador (`viewerJoin` / `viewerLeave`) enviados apenas ao responsável pela live/Cineminha, com toggle em Configurações → Notificações e Sons.
- **Picture-in-Picture interno ([`StreamPip.tsx`](client/src/StreamPip.tsx)):**
  - Janela flutuante persistente ao navegar entre canais/servidores/DMs, com arrastar, redimensionar, ocultar/restaurar temporariamente, volume/mute individual, expansão e saída.
- **Cineminha e Magnet Links ([`CinemaPlayer.tsx`](client/src/CinemaPlayer.tsx), [`Cineminha.tsx`](client/src/Cineminha.tsx), [`cinemaMagnet.ts`](server/src/cinemaMagnet.ts), [`docs/MAGNET-LINKS.md`](docs/MAGNET-LINKS.md)):**
  - Controle de volume na barra de reprodução com slider vertical expansível sincronizado com o painel lateral e o PiP.
  - Infraestrutura backend/frontend de validação e reprodução progressiva de Magnet Links com HTTP Range (206) e carregamento dinâmico opcional de `webtorrent`, reportando indisponibilidade de forma transparente quando o pacote não está instalado.

## 21/12/2026 — Chat e transmissão • Desktop 1.0.25 e iOS 1.0.17 (18)

- Atualizações em lotes, renderização parcial durante rajadas e carregamento adiado de GIFs e players.
- O chat permanece editável durante o envio. Testes cobrem rajadas e respostas lentas.
- Lives no Windows usam um caminho de captura compatível com o codificador H.264 por hardware testado. O modo Fluidez ajusta a cadência de captura a 30 e 60 FPS e reduz resolução e taxa de envio sob pressão, preservando a captura sempre que possível.

## 21/12/2026 — Chat em canais movimentados • Desktop 1.0.24 e iOS 1.0.16 (17)

- Web e Windows isolam a digitação do restante da janela, reaproveitam a lista de mensagens e os grupos de membros e inserem mensagens em ordem sem reordenar a conversa inteira.
- No perfil padrão, players e vídeos anexados carregam perto da área visível. Ao sair de vista, players ociosos liberam recursos e deixam o espaço reservado. O chat reaproveita metadados públicos recentes e respeita as prévias manuais dos perfis leves.
- Esta entrega incorpora as mudanças de jogos, Discord e Cineminha da preparação anterior. O updater passa de 1.0.22 a 1.0.24. O IPA acompanha a revisão sem alterações na interface nativa.

## 21/12/2026 — Transmissão em jogos, Discord e Cineminha • Desktop 1.0.23 e iOS 1.0.15 (16)

- O IPA acompanha a revisão sem mudanças na interface nativa.

- Windows deixa de elevar a prioridade de processos inteiros ao transmitir. O cliente consulta o perfil H.264 disponível, reduz animações em segundo plano e ajusta a captura pela ocupação da CPU e GPU. O vídeo também recua quando há fila persistente de envio.
- A presença do Discord mostra o total de pessoas na chamada e na transmissão. O Cinex fica fora da contagem.
- O banner do Cinex permanece no topo da biblioteca com os controles de envio, pasta e fechamento sobre a imagem.
- A exclusão de filmes encerra as leituras e aguarda a remoção da mídia e dos registros antes de confirmar. O servidor retoma limpezas pendentes na inicialização e a cada hora.
- O Cineminha arredonda o tempo limite das conversões para milissegundos inteiros, evitando falhas antes de iniciar o FFmpeg em filmes com duração fracionária.
- O compartilhamento no Windows prioriza fluidez no modo automático. O ajuste de captura considera o atraso na fila e os quadros enviados, reduz a resolução por etapas e restaura a qualidade quando a carga cai. O modo Nitidez continua disponível.

## 20/12/2026 — Chamadas e Cinex • Desktop 1.0.22 e iOS 1.0.14 (15)

- A interface atualizada atende à Web e ao Windows. O IPA acompanha a revisão sem mudanças na interface nativa.

- Figurinhas com som mantêm o indicador visível. O painel de voz ganhou atalhos de efeitos e Cineminha, ícones mais legíveis e indicação simultânea de microfone silenciado e áudio desativado.
- A barra de chamada tem controles maiores e uma alça para recolher e expandir. Os três pontos mostram seis prévias de layout. A qualidade continua no menu de transmissão.
- Cinex aparece como bot online no painel de membros e nos canais com sessão. O perfil lista os canais ao vivo. A biblioteca e o vídeo continuam restritos a quem entrou na chamada.

## 20/12/2026 — Figurinhas com som e qualidades do Cineminha • Desktop 1.0.21 e iOS 1.0.13 (14)

- Web, Windows e iOS aceitam figurinhas de vídeo com áudio de até 8 segundos. O som começa desligado, é exclusivo e para após três reproduções ou ao sair da conversa. Na Web e no Windows, use as configurações de figurinhas do servidor. No iOS, use a aba Figurinhas do canal de texto.
- As melhorias abaixo do Cineminha se aplicam à Web e ao Windows.

- O player em Auto procura uma versão pronta pelo menos 10% menor após 3,5 segundos de espera. A seleção manual continua individual. O player espaça correções por salto para evitar buscas seguidas durante o carregamento.
- Novos vídeos acima de 360p recebem uma opção leve. Conversões de até cinco minutos podem ser repetidas uma vez em caso de falha. O catálogo volta a consultar o servidor durante o processamento.

## 19/12/2026 — Áudio da chamada e do Cineminha • Desktop 1.0.20 e iOS 1.0.12 (13)

- Os ajustes atendem à Web e ao Windows. O IPA acompanha a revisão sem mudanças no áudio nativo.

- O filme inicia em 100% com ganho de 1,5× e permite até 200% com ganho de 3× e suavização dos picos. Um clique no vídeo esconde os controles até o próximo clique.
- As vozes recebidas ganham mais volume com limitação de picos por participante. Ensurdecer silencia as vozes e o próprio microfone, mantendo o Radinho, o Cineminha e o áudio das telas.

## 19/12/2026 — Controles e exclusão no Cineminha • Desktop 1.0.19 e iOS 1.0.11 (12)

- Os controles e a exclusão estão disponíveis na Web e no Windows. O IPA acompanha a revisão sem a interface nativa do Cineminha.

- A barra de progresso ganhou play e pausa para a sala à esquerda e tela cheia individual à direita. Os mesmos controles continuam na aba lateral.
- Só o dono do servidor e quem tem a permissão Administrador podem excluir filmes. A confirmação nos detalhes avisa quando a exclusão encerra a sessão. O autor e quem gerencia canais continuam podendo editar título e pasta.

## 19/12/2026 — Cineminha com Cinex • Desktop 1.0.18 e iOS 1.0.10 (11)

- O IPA acompanha a revisão. A interface do Cineminha está disponível na Web e no Windows. O cliente nativo iOS ainda não inclui o Cineminha.

- Na Web e no Windows, o Cinex aparece na lista da chamada e apresenta o vídeo no palco, com câmeras e telas na faixa de participantes. Clicar no Cinex permite voltar ao filme em andamento.
- A biblioteca ganhou destaques, fileiras por pasta, retomada, busca sem acentos e uma ilustração própria quando vazia.
- A barra mostra a posição com um marcador circular e antecipa o tempo sob o ponteiro. A aba lateral abre pela seta à direita. Os controles se recolhem após dois segundos sem interação. A sala compartilha os saltos de dez segundos e cada pessoa controla som e resolução.

## 19/12/2026 — Continuidade de voz • Desktop 1.0.17 e iOS 1.0.9 (10)

- A correção de voz atende à Web e ao Windows. O IPA acompanha a revisão sem alteração no processamento nativo de voz.

- Em clientes compatíveis, o microfone passa a ditar o ritmo do processamento em blocos de 10 ms. O filtro RNNoise, a sensibilidade manual e o ganho rodam em um worker isolado da interface.
- Detecção de relógio lento, recuperação progressiva e diagnóstico local separado para captura e transporte. O modo nativo de emergência preserva mute e só entra com sensibilidade automática e entrada de pelo menos 100%. A faixa de tela permanece independente.

## 19/12/2026 — Cineminha • Desktop 1.0.16 e iOS 1.0.8 (9)

- O IPA acompanha a revisão. A interface nativa do iPhone ainda não inclui o Cineminha.

- Biblioteca privada por canal de voz na Web e no cliente Windows. Pastas, busca, últimos assistidos, retomada, metadados opcionais do TMDB, capa local e player sincronizado. Volume e resolução são individuais.
- Upload retomável em blocos de 4 MiB, original preservado, reprodução por intervalos HTTP e conversões locais sob demanda. A imagem Docker inclui FFmpeg. A migration 9 requer snapshot compatível para rollback.

## 19/12/2026 — Estabilidade durante jogos • Desktop 1.0.15 e iOS 1.0.7 (8)

- Windows entrega o som da transmissão diretamente ao AudioWorklet, com fila adaptativa, agendamento multimídia da mixagem e busca de processos em segundo plano. A prioridade do app sobe temporariamente durante a captura quando estava em Normal.
- A faixa de tela solicita redundância de áudio e prioridade alta no WebRTC. Sob pressão persistente, o vídeo reduz também a resolução e recupera o perfil ao estabilizar.
- Teste sintético no Electron e contadores locais para diagnosticar atrasos e interrupções de PCM.

## 19/12/2026 — Discord Rich Presence • Desktop 1.0.14 e iOS 1.0.6 (7)

- Windows mostra online, chamada ou transmissão de tela no Discord, com canal, servidor, tempo e ícones de atividade. A opção na bandeja permite ocultar a atividade neste PC.

## 19/12/2026 — Voz e compartilhamento no PC • Desktop 1.0.13 e iOS 1.0.5 (6)

A Web incorpora também as opções de áudio para jogos da versão 1.0.12. O IPA acompanha a revisão do servidor, sem alteração do código Swift.

- A tela envia uma camada de vídeo. O cliente ajusta os FPS da captura sob pressão sustentada de CPU ou de rede, com recuperação gradual e sem alterar o perfil salvo. A câmera continua com simulcast.
- A voz usa Opus mono com prioridade alta, redundância e DTX desligado. Isso mantém o fluxo durante pausas e aumenta o tráfego em silêncio. Há recuperação para falha do processador de voz e tentativa limitada de reabrir uma captura interrompida. Mute e sensibilidade manual continuam disponíveis.
- O áudio recebido pela saída padrão usa diretamente o contexto compartilhado quando ativo. A transmissão libera as fontes de áudio e vídeo ao encerrar ou falhar.
- Windows usa temporizador de alta resolução, consulta seletiva de caminhos de processos, menos cópias de PCM e fila limitada. Se a janela escolhida sumir, a captura é cancelada.
- A sinalização elimina atualizações de voz repetidas e agrupa consultas de participação no SQLite. Novos testes cobrem a fila de áudio, adaptação, falhas de captura e dois participantes sob carga e perda de pacotes.

## Áudio isolado por janela/jogo, exclusão de Discord/Resenha e modo Tela Cheia gamer • Desktop 1.0.12 e iOS 1.0.4 (5) — 2026-12-18

- **Helper WASAPI multi-processo ([`resenha-audio-capture.cpp`](desktop/native/resenha-audio-capture.cpp)):**
  - Resolvido o problema de janelas sem áudio em jogos, navegadores (Chrome/Edge/Opera) e apps multi-processo/UWP: o helper agora sobe na árvore do executável, enumera processos irmãos do mesmo app/pasta de jogo e consulta `IAudioSessionManager2` (`GetSessionEnumerator`), capturando dinamicamente todas as sessões de áudio pertencentes ao aplicativo escolhido (mixagem sincronizada em 48 kHz float32 a cada 10ms via `QueryPerformanceCounter`) com re-inicialização automática em troca de dispositivo (`AUDCLNT_E_DEVICE_INVALIDATED`).
  - Priorizado `WAVE_FORMAT_PCM` 16-bit 48k/44.1k sem `AUTOCONVERTPCM` (alinhado ao sample oficial Microsoft `ApplicationLoopback`) com fallback automático para polling sem `EVENTCALLBACK`.
  - Adicionado modo `--exclude-apps` que exclui dinamicamente o próprio Resenha Cast (`--self-pid`) e processos do Discord (`discord.exe`, `discordptb.exe`, `discordcanary.exe`) na captura de tela inteira sem subtração de fase/eco.
- **Desktop e UI Gamer ([`main.js`](desktop/src/main.js), [`preload.js`](desktop/src/preload.js), [`livekit.ts`](client/src/livekit.ts), [`DesktopScreenPicker.tsx`](client/src/DesktopScreenPicker.tsx)):**
  - Em **Telas inteiras** (recomendado para jogos em Tela Cheia Exclusiva), permite escolher **Sem Resenha e Discord**, **Só um jogo/app** (vídeo do monitor inteiro + áudio isolado só do jogo!) ou **PC todo (sem Resenha)**; na aba **Janelas**, oculta a própria janela do Resenha Cast, faz match resiliente por `window:<hwnd>:` após Alt+Tab e impede suspender o `AudioContext` enquanto o jogo está em foco.

## Correção do instalador NSIS, atalhos e reinício do auto-updater • Desktop 1.0.11 e iOS 1.0.3 (4) — 2026-12-18

- **Instalador Windows / NSIS ([`installer.nsh`](desktop/build/installer.nsh), [`desktop/package.json`](desktop/package.json)):**
  - Adicionado `customCheckAppRunning` para encerrar também o helper `resenha-audio-capture.exe` durante atualizações, evitando bloqueio de arquivos (`File is busy`) na substituição de `$INSTDIR`.
  - Configurado `createDesktopShortcut: "always"` e adicionado `customInstall` para garantir que os atalhos da Área de Trabalho e do Menu Iniciar apontando para `ResenhaCast.exe` (com `AppUserModelID`) sejam sempre preservados ou recriados mesmo em atualizações silenciosas (`--updated`), forçando `$launchLink` direto para `$INSTDIR\ResenhaCast.exe` no relançamento pós-update.
- **Auto-updater e reinicialização limpa ([`desktop/src/main.js`](desktop/src/main.js), [`splash.html`](desktop/src/splash.html), [`vite-env.d.ts`](client/src/vite-env.d.ts), [`Workspace.tsx`](client/src/Workspace.tsx)):**
  - Adicionado retry do `requestSingleInstanceLock()` quando iniciado com `--updated` (aguardando até 3s pelo encerramento da instância anterior) e saída imediata (`app.exit(0)`) quando outra instância comum já estiver aberta.
  - Removida a criação de uma nova `splashWindow` durante `quitAndInstall`, destruído `tray` e janelas antes do reinício, desabilitado `autoInstallOnAppQuit` para evitar conflitos ao sair/reabrir rapidamente, adicionado log persistente em `updater.log` e estado visual `Reiniciando e atualizando…` na barra superior.

## iPhone, aparência e chamadas • Desktop 1.0.10 e iOS 1.0.2 (3) — 2026-12-18

- Ajustes nativos em Você com conta, editor de perfil, cores e banners, aparência com prévia, desempenho, notificações e sons, voz e vídeo. Fotos usam a URL devolvida pelo upload e a alteração é salva no perfil com PATCH.
- Mensagens com links tocáveis, menções destacadas, cartões de mídia e convites. Reprodução sob demanda e prévias opcionais no modo econômico.
- LiveKit recebe as preferências de microfone e câmera. A tela usa um único gerenciador de voz e aguarda o primeiro quadro. A transmissão entre apps exige a extensão e o mesmo App Group na assinatura. Há captura alternativa apenas do ResenhaCast.
- Sensibilidade manual do microfone, teste local de quatro segundos fora da chamada e volume independente para os avisos. O filtro manual fica desativado durante a transmissão entre apps para preservar o áudio da extensão.
- A validação de captura entre apps, som, câmera e reprodução no aparelho exige um iPhone com o IPA assinado.

## Posição do chat ao alternar conversas — 2026-12-18

- Web e Desktop abrem canais e DMs no fim. Se a primeira mensagem não lida ficaria acima da parte visível, o chat abre no divisor de novas mensagens. Removida a restauração da distância antiga de rolagem.
- A troca de conversa isola o histórico e o marcador de leitura. O cliente corrige marcadores que ficaram além da última mensagem disponível. Respostas atrasadas de paginação são descartadas mesmo ao voltar rapidamente à mesma conversa.
- No iOS, cada abertura identifica suas próprias requisições e ações de rolagem pendentes. O histórico inicial preserva mensagens recebidas durante a espera.
- Adicionado `scripts/chat-scroll-test.cjs` com dados simulados para reproduzir a troca entre canais e DMs.

## Documentação e skill permanente de release multiplataforma — 2026-12-18

- **Regras anti-versão antiga e sincronização Web + Desktop + iOS ([`AGENTS.md`](AGENTS.md), [`DEPLOY.md`](DEPLOY.md), [`README.md`](README.md), [`docs/VERSIONAMENTO.md`](docs/VERSIONAMENTO.md), [`docs/ESTADO-ATUAL.md`](docs/ESTADO-ATUAL.md)):**
  - Formalizada a checagem prévia obrigatória da ponta/release mais recente (`git fetch origin --tags`, `git log`, manifests `desktop/package.json` / `ios/VERSION` / `ios/project.yml`, `gh release list` e revisão em execução na VPS) antes de editar código ou publicar.
  - Documentado o fluxo sincronizado de publicação nas 3 plataformas a partir do mesmo commit validado (Web Docker na VPS + Desktop Windows `ResenhaCast-Setup-<versao>.exe` em `/opt/resenhacast/data/desktop-releases/` + tag `ios-v<versao>` no GitHub Actions para gerar e publicar o `.ipa`).
  - Atualizado [`docs/ESTADO-ATUAL.md`](docs/ESTADO-ATUAL.md) com os dados verificados da produção atual (`7d8b6eb`, schema v8, Desktop `1.0.9`, iOS `1.0.1`).
- **Skill permanente no repositório ([`.agents/skills/resenhacast-release-sync/SKILL.md`](.agents/skills/resenhacast-release-sync/SKILL.md)):** adicionada ao controle de versão para descoberta automática por qualquer assistente compatível.

## Correção definitiva de scroll do chat, estado de leitura e barra de não lidas (Web, Desktop v1.0.9 e iOS v1.0.1) — 2026-12-18

- **Web e PC Electron v1.0.9 ([`ChatPanel.tsx`](client/src/ChatPanel.tsx), [`Workspace.tsx`](client/src/Workspace.tsx), [`workspace.css`](client/src/workspace.css), [`desktop/package.json`](desktop/package.json)):**
  - Corrigida condição de corrida entre `useEffect` e `useLayoutEffect` na troca de canais/DMs: o reset de canal agora ocorre sincronamente no `useLayoutEffect` antes do primeiro frame, evitando abertura no topo com carregamento indevido de histórico antigo.
  - Removido `content-visibility: auto` das linhas de mensagem (substituído por `contain: layout style`) para eliminar subestimação do `scrollHeight` e garantir que clicar na barra sempre desça até a última mensagem.
  - Implementado rastreamento persistente de `lastReadId` por canal e DM (`localStorage` por usuário), divisor vermelho `Novas mensagens` acima da primeira mensagem não lida, posicionamento na última posição não lida (quando fora da dobra) ou no fim do chat, e barra inferior estilo Discord em vermelho salmão (`.rc-jump-bottom.is-unread`) exibindo `1 mensagem não lida`, `N mensagens não lidas` ou `9+ mensagens não lidas` (ou barra neutra *Ir para o final ↓* quando apenas mensagens antigas estiverem sendo vistas).
- **Aplicativo nativo iOS v1.0.1 ([`AppStore.swift`](ios/Sources/Services/AppStore.swift), [`ChatView.swift`](ios/Sources/Views/Chat/ChatView.swift), [`ios/VERSION`](ios/VERSION), [`ios/project.yml`](ios/project.yml)):**
  - Persistido `activeLastReadId` por canal/DM em `UserDefaults`, substituído o detector instável `BOTTOM_ANCHOR.onAppear/.onDisappear` em `LazyVStack` por medição contínua de distância via `GeometryReader` + `ChatBottomMaxYKey`, aguardado o fim de `loadingMessages` antes de assentar o scroll inicial, e adicionados o divisor `NOVAS MENSAGENS` e a barra retangular coral-vermelha com contagem `9+ mensagens não lidas`.

## Aplicativo nativo iOS (SwiftUI + LiveKit + ReplayKit) e build automático de IPA — 2026-12-18

- **Projeto iOS nativo (`ios/`, [`project.yml`](ios/project.yml)):**
  - Interface nativa em SwiftUI inspirada no fluxo móvel do Discord: barra inferior com **Servidores**, **Mensagens**, **Notificações** e **Você**, rail vertical de servidores + gaveta de canais, chat com abertura na mensagem mais recente, paginação ascendente, pill animado de *Novas mensagens*, *Swipe-to-Reply*, autocompletar de `@menções`, reações, envio de mídia via `PhotosPicker`, seletor de GIFs/Figurinhas/Emojis e lightbox.
  - Chamadas nativas com `LiveKit` Swift SDK (`2.19.0`), áudio em segundo plano (`UIBackgroundModes: audio`), alternância viva-voz/auricular, câmera frontal/traseira e **compartilhamento de tela nativo do sistema via ReplayKit** (`ResenhaBroadcastExtension` + `App Groups` `group.online.resenhacast.ios` + `LKSampleHandler` + suporte automático a `ScreenCaptureKit` no iOS 27+).
  - Otimizações de RAM/bateria no iOS: `MediaCache` com downsampling `ImageIO`, limite configurável de cache/mensagens e perfis **Baixo (Ultra Leve)**, **Padrão (Otimizado)** e **Alto** na aba **Você**, além de login com Google via fluxo nativo.
- **CI GitHub Actions ([`ios-ipa.yml`](.github/workflows/ios-ipa.yml)):** geração automática de `.ipa` unsigned (com extensão ReplayKit embutida) em runner `macos-15` para sideload (Sideloadly / AltStore / SideStore), com opção de publicação em GitHub Release.

## Otimização de desempenho, carregamento, RAM/CPU e perfis no menu (Desktop v1.0.8) — 2026-12-18

- **Carregamento e cache HTTP ([`vite.config.ts`](client/vite.config.ts), [`index.html`](client/index.html), [`main.tsx`](client/src/main.tsx), [`Workspace.tsx`](client/src/Workspace.tsx), [`server/src/index.ts`](server/src/index.ts)):**
  - Code-splitting no Vite (`vendor-react`, `vendor-livekit`) + `React.lazy`/`Suspense` em 12 telas/modais secundários (`SettingsModal`, `ServerSettingsModal`, `FullProfileModal`/`MiniProfilePopover`/`DmProfileSidebar`, `CallStage`, `ExpressionPicker`, `SoundboardPopover`, `FriendsView`, `RadinhoModal`, `DesktopScreenPicker`, `TransmitMenu`, `MediaLightbox` e `ResetPassword`), reduzindo o chunk principal de ~`1.08 MB` para `223.95 kB` (`68.91 kB` gzip).
  - Fonte Google carregada de forma não bloqueante no `index.html` e `Cache-Control: public, max-age=31536000, immutable` adicionado aos assets com hash em `/assets/` (mantendo `no-cache` no `index.html`).
- **Redução de CPU, re-renders e consumo de RAM ([`Workspace.tsx`](client/src/Workspace.tsx), [`ChatPanel.tsx`](client/src/ChatPanel.tsx), [`components.tsx`](client/src/components.tsx), [`LinkEmbeds.tsx`](client/src/LinkEmbeds.tsx), [`ChatExtras.tsx`](client/src/ChatExtras.tsx), [`CyberLounge.tsx`](client/src/CyberLounge.tsx), [`Rezenhex.tsx`](client/src/Rezenhex.tsx), [`workspace.css`](client/src/workspace.css)):**
  - Isolado o cronômetro da chamada (`CallDuration`), eliminando re-renderizações por segundo de toda a árvore do workspace durante chamadas.
  - Memoização (`React.memo`, `useMemo` e `Intl.DateTimeFormat` em cache) nas linhas do chat (`ChatMessageRow`), `ChatPanel`, `Avatar`, `MediaVideo`, `RemoteAudio`, `ServerTagBadge`, `LinkEmbeds`, `ChatGifCard`, `CyberLounge` e logos; adicionados `content-visibility: auto`, `loading="lazy"` e `decoding="async"`.
  - Throttle (`45s` TTL, máximo 8 servidores) no prefetch de servidores ao abrir a Home/login, pausa automática da limpeza de `typing` quando ocioso, cache do canvas de badge da taskbar e limite configurável de mensagens ativas em memória.
  - Substituída a animação contínua de `box-shadow` em `rcPulseGlow` por pulso de opacidade e removido `backdrop-filter` de overlays sobre `<video>` no modo padrão (`optimized`).
- **Desktop Electron v1.0.8 ([`desktop/src/main.js`](desktop/src/main.js), [`desktop/src/preload.js`](desktop/src/preload.js)):**
  - Abertura da janela principal em paralelo à checagem do updater (sem bloqueio inicial de até 5,5s), miniaturas de captura em `240x135`, ação IPC `desktop:clear-cache` e pacote `ResenhaCast-Setup-1.0.8.exe` + `latest.yml`.
- **Nova aba Configurações → Desempenho ([`performance.ts`](client/src/performance.ts), [`SettingsModal.tsx`](client/src/SettingsModal.tsx)):**
  - Perfis estilo jogo (**Baixo**, **Médio**, **Padrão [Otimizado]**, **Alto** e **Personalizado**) + toggles individuais para `backdrop-filter`, animações, sombras 3D, efeitos extras (orbs do Lounge), prévias automáticas de links (botão sob demanda *"Carregar prévia"* quando desligado), modo econômico de mídia, limite de mensagens por chat (`60`/`90`/`120`/`220`) e botão **Limpar caches em memória**.

## Correção definitiva do áudio isolado no PC (Desktop v1.0.7) — 2026-12-18

- **Helper WASAPI nativo ([`resenha-audio-capture.cpp`](desktop/native/resenha-audio-capture.cpp)):**
  - Implementado `IID_IAgileObject` no `CompletionHandler` passado ao `ActivateAudioInterfaceAsync` (sem `IAgileObject`, o Windows pode falhar com `E_ILLEGAL_METHOD_CALL` ou não disparar o callback MTA).
  - Ajustado `IAudioClient::Initialize` em `VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK` para usar `hnsBufferDuration = 0` (conforme correção PR #330 da Microsoft) e negociação automática entre `IEEE_FLOAT 48kHz`, `PCM 16-bit 48kHz` e `PCM 16-bit 44.1kHz`, convertendo e reamostrando tudo para float32 estéreo 48kHz no `stdout`.
  - Adicionado fallback automático para loopback do endpoint de saída padrão no modo tela cheia caso o Windows não suporte `Process_Loopback`, sinalizando claramente ao app.
- **Ponte Electron e pipeline WebAudio ([`desktop/src/main.js`](desktop/src/main.js), [`client/src/livekit.ts`](client/src/livekit.ts), [`client/public/pcm-capture-worklet.js`](client/public/pcm-capture-worklet.js), [`client/src/Workspace.tsx`](client/src/Workspace.tsx)):**
  - Removido o falso positivo `{ ok: true }` no timeout de 1,5s quando `READY` não era emitido; agora aguarda `READY` até 6,5s ou retorna erro real.
  - Adicionado keepalive silencioso no `AudioContext` (`ctx.destination` com ganho `0`) para garantir execução contínua do `AudioWorklet`, normalização segura de `Uint8Array`, `dtx: false`/`red: false` na faixa `ScreenShareAudio` e exibição de aviso claro no app caso a captura isolada falhe.
- **Desktop v1.0.7:** gerado `ResenhaCast-Setup-1.0.7.exe` + `latest.yml`.

## Áudio isolado por janela/tela sem eco e revamp do modal de compartilhamento (Desktop v1.0.6) — 2026-12-17

- **Captura WASAPI isolada por processo ([`resenha-audio-capture.cpp`](desktop/native/resenha-audio-capture.cpp), [`main.js`](desktop/src/main.js), [`pcm-capture-worklet.js`](client/public/pcm-capture-worklet.js), [`livekit.ts`](client/src/livekit.ts)):**
  - Compilado utilitário nativo Windows (`resenha-audio-capture.exe`, `extraResources`) usando `VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK`.
  - Ao compartilhar **uma janela específica**, captura exclusivamente o tree de processos dessa janela (`--include-hwnd`), sem vazar o áudio de outros apps ou da call.
  - Ao compartilhar **tela inteira**, o áudio começa desligado por padrão; se o usuário ativar, captura o áudio do PC inteiro **excluindo o próprio Resenha Cast** (`--exclude-pid`), evitando eco na chamada.
- **Revamp visual do [`DesktopScreenPicker.tsx`](client/src/DesktopScreenPicker.tsx) ([`workspace.css`](client/src/workspace.css)):** alinhado ao tema e controles do app (`.rc-dialog`), com switch slide animado no toggle de áudio, slider customizado preenchido até 200%, botões segmentados e CTAs maiores com transições suaves e check de seleção.
- **Desktop v1.0.6:** gerado `ResenhaCast-Setup-1.0.6.exe` + `latest.yml`.

## Ícones compactos, ícone da bandeja + badge numérico na taskbar e boost real de áudio (Desktop v1.0.5) — 2026-12-17

- **Cabeçalhos compactos ([`Workspace.tsx`](client/src/Workspace.tsx)):** removida a logo horizontal com texto pequeno na barra superior do PC, cabeçalho lateral e cabeçalho da Home; mantido apenas o ícone do mascote oficial (`variant="mark"`) com texto nítido (`Resenha Cast` / `Início`).
- **Bandeja do sistema e badge na taskbar ([`desktop/src/main.js`](desktop/src/main.js), [`desktop/src/preload.js`](desktop/src/preload.js), [`Workspace.tsx`](client/src/Workspace.tsx)):** copiados `app-icon.png` e `tray-icon.png` para dentro de `desktop/src/` (resolvendo o ícone vazio na bandeja do Windows dentro do `.asar`) e implementado badge circular vermelho dinâmico com contagem (`1`, `2`, `100`, `999+`) via `setOverlayIcon` na barra de tarefas e `app.setBadgeCount`.
- **Áudio base e 200% sem clipar ([`components.tsx`](client/src/components.tsx), [`sounds.ts`](client/src/sounds.ts), [`SoundboardPopover.tsx`](client/src/SoundboardPopover.tsx), [`SettingsModal.tsx`](client/src/SettingsModal.tsx)):** `RemoteAudio` agora usa `AudioContext` + `GainNode` (ganho até `3,8×` em 200% e `1,85×` no padrão 100%) + `DynamicsCompressorNode` limitador anti-distorção; sliders de saída/pessoa/microfone liberados até `200%`; cues e soundboard com limitador e ganho elevado.
- **Desktop v1.0.5:** gerado `ResenhaCast-Setup-1.0.5.exe` + `latest.yml`.

## Identidade visual oficial (kit mascote sapo) e updater desktop v1.0.4 — 2026-12-17

- **Nova identidade visual oficial (`client/public/assets/resenhacast/`, [`brand.ts`](client/src/brand.ts), [`Rezenhex.tsx`](client/src/Rezenhex.tsx), [`styles.css`](client/src/styles.css)):**
  - Paleta oficial aplicada: `#121215` (fundo principal), `#39B9EB` (ciano principal), `#FFFFFF` (branco) e `#39D89B` (presença online).
  - Logos e variantes oficiais SVG/PNG sem redesenho: logo horizontal nos cabeçalhos, somente o mascote na barra lateral recolhida/rail, logo vertical em duas linhas no login/cadastro/reset de senha, favicon/PWA/Apple touch icon oficiais (`07-web/`) e ícones OG padrão (`inviteOg.ts`).
  - Variantes contextuais do mascote integradas em chat vazio (`mascote-chat.svg`), sala de voz (`mascote-voz.svg`), presença online/amigos (`mascote-online.svg`), notificações/erros (`mascote-notificacao.svg`) e carregamento (`mascote-principal-transparent.svg`), mantendo estética minimalista sem fundos duplicados.
- **Updater Desktop v1.0.4 ([`Workspace.tsx`](client/src/Workspace.tsx), [`desktop/src/main.js`](desktop/src/main.js), [`desktop/src/splash.html`](desktop/src/splash.html), [`server/src/index.ts`](server/src/index.ts)):**
  - Corrigida a inscrição do `onStatus` no cliente e adicionado `buildId` em `/health` para detectar tanto updates do `.exe` quanto novas versões web.
  - Barra superior do app PC exibe pílulas explícitas (`Verificando…`, `Atualizando… XX%` e botão verde piscante `Update pronto · Reiniciar`); ao clicar em reiniciar (ou durante update na inicialização), abre a tela de splash oficial com `"Instalando atualização…"` antes de aplicar o update e reabrir.
  - Instalador NSIS e ícones atualizados com os assets oficiais (`ResenhaCast-Setup-1.0.4.exe` + `latest.yml`).
- **Validação:** builds de cliente e servidor, `node scripts/smoke-test.mjs` e build NSIS `v1.0.4` aprovados. Validação visual completa no navegador e no executável Windows permanece para conferência manual.

## Correção do modal DesktopScreenPicker e aumento de ~30% no volume padrão — 2026-12-17

- **Overlay do modal de tela no PC ([`DesktopScreenPicker.tsx`](client/src/DesktopScreenPicker.tsx), [`workspace.css`](client/src/workspace.css)):** trocada a classe inexistente `rc-dialog-backdrop` por `rc-overlay rc-desktop-picker-backdrop` com posicionamento fixo e backdrop blur, e estabilizado o `useEffect` de carga das fontes.
- **Volume padrão +30% ([`sounds.ts`](client/src/sounds.ts), [`SoundboardPopover.tsx`](client/src/SoundboardPopover.tsx), [`audioProcessing.ts`](client/src/audioProcessing.ts), [`Workspace.tsx`](client/src/Workspace.tsx)):** `masterVolume` padrão `0.85` + ganho `1.35×` nos cues, `soundVolume` padrão `85`, soundboard padrão `0.65` + ganho `1.3×`, `inputVolume` padrão `130%`.
- Publicado em produção (`running healthy`, `/health` OK, raiz `200`, LiveKit e Caddy ativos).

## Desktop v1.0.3 (auto-updater sem exigência de assinatura) — 2026-12-17

- Removido `publisherName` de [`desktop/package.json`](desktop/package.json) para que `app-update.yml` não exija certificado Authenticode pago no `electron-updater`, permitindo updates automáticos validados por SHA-512.
- Publicado `ResenhaCast-Setup-1.0.3.exe` + `latest.yml` em `/opt/resenhacast/data/desktop-releases/`.

## Correção de createMediaStreamSource na mídia e Desktop v1.0.2 (check a cada 5 min) — 2026-12-17

- **Correção de áudio/mídia ([`audioProcessing.ts`](client/src/audioProcessing.ts), [`livekit.ts`](client/src/livekit.ts)):** protegido `InputAudioProcessor.init` contra `options.audioContext` indefinido (`createMediaStreamSource`) e adicionado fallback de `AudioContext` na captura de áudio de tela.
- **Desktop v1.0.2 ([`main.js`](desktop/src/main.js), [`package.json`](desktop/package.json)):** checagem automática de updates em segundo plano reduzida para **5 minutos**, disparando a seta verde piscante na barra superior assim que houver nova versão em `/desktop-updates/latest.yml`.

## Login Google do Desktop via navegador externo e v1.0.1 — 2026-12-17

- **OAuth Google seguro no Desktop ([`community.ts`](server/src/community.ts), [`Workspace.tsx`](client/src/Workspace.tsx), [`main.js`](desktop/src/main.js), [`preload.js`](desktop/src/preload.js)):** ao clicar em "Continuar com Google no navegador" no app desktop, o login abre no navegador padrão do sistema (`shell.openExternal`) enquanto o app exibe "Aguardando conexão com o Google aberto no navegador…" e troca o código único (`POST /auth/google/desktop-init` + `desktop-exchange`) pela sessão HttpOnly ao concluir. Também adicionada a barra de título arrastável na tela de login do desktop.
- **Desktop v1.0.1:** gerado `ResenhaCast-Setup-1.0.1.exe` + `latest.yml` para entrega via `/api/desktop/download` e auto-update.

## Deploy do App Desktop Windows, botão de download e screen picker — 2026-12-17 22:50 BRT

- Publicado `f78af392b954ad35c34101c19e0044feb958541f` (`sha256:a7e7f810ba81a7f35eeadfbc1f2b7a337ee03b44e4a943ad4823d08cde5aacc1`), incluindo `6998846` (recuperação de senha, schema v8) e o app Desktop Windows v1.0.0.
- Artefatos enviados para `/opt/resenhacast/data/desktop-releases/`: `ResenhaCast-Setup-1.0.0.exe`, `ResenhaCast-Setup-1.0.0.exe.blockmap` e `latest.yml`.
- Verificado: `running healthy`, `/health` local e público OK, raiz `200`, `/desktop-updates/latest.yml` `200`, LiveKit e Caddy ativos. Havia 1 sala com 2 peers após ~4 min de espera na troca; a chamada foi desconectada na recriação do contêiner. Teste real do `.exe` em máquina Windows permanece com o usuário.

## Aplicativo Desktop Windows (Electron), instalador customizado, auto-updater e botão de download — 2026-12-17

- **Botão de download na barra lateral ([`Workspace.tsx`](client/src/Workspace.tsx), [`workspace.css`](client/src/workspace.css))**: novo ícone de computador acima do Radinho (visível apenas no navegador) que transforma-se com animação em seta de download ao passar o mouse e baixa `/api/desktop/download`.
- **Aplicativo Desktop Windows (`desktop/`)**: empacotado com Electron 33 + `electron-builder` (NSIS x64), aceleração por GPU, `disable-renderer-backgrounding`, bandeja do sistema (tray), janela sem borda com barra superior integrada (`rc-desktop-titlebar`) e **seta verde piscante** quando há atualização pronta para instalar.
- **Splash & Auto-Updater (`desktop/src/splash.html`, `desktop/src/main.js`, `docs/DESKTOP.md`)**: verifica `/desktop-updates/latest.yml` na inicialização (com barra de progresso) e periodicamente em segundo plano; ao clicar na seta verde, reinicia e aplica o update automaticamente.
- **Compartilhamento de tela exclusivo do PC ([`DesktopScreenPicker.tsx`](client/src/DesktopScreenPicker.tsx), [`livekit.ts`](client/src/livekit.ts))**: seleção visual de telas e janelas via `desktopCapturer` + áudio loopback do sistema no Windows, resolução (`720p`–`Nativa`), `30`/`60 FPS`, foco e slider de volume do áudio compartilhado.
- **Backend ([`server/src/index.ts`](server/src/index.ts))**: rotas `/api/desktop/download` e `/desktop-updates` servindo a partir de `/app/data/desktop-releases`.
- **Validação**: builds de cliente e servidor, `node scripts/smoke-test.mjs` e geração de `ResenhaCast-Setup-1.0.0.exe` + `latest.yml` aprovados. Execução real do `.exe` em máquina Windows não realizada neste ambiente Linux.
## Recuperação de senha — 2026-12-17

- Emissão administrativa de link único para senha local, formulário em `/redefinir-senha`, validade de 30 minutos e encerramento das sessões ao salvar. Migration 8 e testes de uso concorrente, expiração e revogação.

## Deploy do lightbox de mídia — 2026-12-17 18:28 BRT

- Publicado `16d708cb2ad98cb225d17e910942d2f7270d9ffb` (`sha256:a00a872a64a793ff6f2a9ee8e4a117fdde589b6b7221896b4b1970e05b99ec57`). Backup em `/opt/resenhacast-backups/20261217T212357Z-lightbox-16d708c`. Verificado: `running healthy`, `/health` público OK, raiz `200`, `/api/auth/me` sem sessão `401`, LiveKit e Caddy ativos. Schema segue v7.
- A sala ainda tinha 1 pessoa após ~3,5 min de espera; a troca prosseguiu e desconectou essa chamada.

## Visualizador de mídia (lightbox) e anexos sem link vermelho — 2026-12-17

- Novo [`MediaLightbox.tsx`](client/src/MediaLightbox.tsx): clicar numa imagem/GIF do chat abre popup com fundo desfocado, mídia ampliada e, no canto superior direito, **Encaminhar** (Web Share ou cópia do link), **Baixar** e fechar (Esc/clique fora). Anexos de imagem/vídeo não mostram mais o link vermelho com nome do arquivo; ao passar o mouse aparecem os botões encaminhar/baixar (o link permanece só para arquivos genéricos). GIFs mantêm o botão de favoritar ★ no hover.
- Validação: build do cliente aprovado; teste visual manual não realizado. Alteração local, não publicada.

## Deploy de menções, tag de servidor e efeitos sonoros na chamada — 2026-12-17 18:12 BRT

- Publicado `ab9dac09228535286fca3357a1302b2b39a56af2` (inclui `dc89cc7`, menções) somente no contêiner `resenhacast`, imagem `resenhacast:ab9dac09…` (`sha256:c8b964ad8864e6819cb00675adb4a80066afeb860020e3c63d3d295e70d90ada`). Backup completo (imagem anterior, SQLite consistente, `data-consistent.tar.gz`, configuração) em `/opt/resenhacast-backups/20261217T211142Z-tags-soundpad-ab9dac0`.
- Verificado: `running healthy`, SQLite `user_version=7`, `/health` local e público OK, raiz `200`, `/api/auth/me` sem sessão `401`, LiveKit e Caddy ativos.
- Atenção: o script não esperou salas vazias; havia 1 sala/2 peers que foram desconectados na troca. Reverter para a imagem v6 exige restaurar `data-consistent.tar.gz`. Teste de áudio/menções com dois dispositivos reais permanece pendente.

## Tag de servidor escolhível, painel de efeitos sonoros na chamada e barra de chamada enxuta — 2026-12-17

- **Migration 7** (`ALTER TABLE users ADD COLUMN server_tag_id`; schema agora v7). Novo `PUT /auth/me/server-tag {server_id|null}` (exige ser membro de um servidor com tag); `server_tag {server_id,server_name,text,icon,color}` passa a vir em `/auth/me`, membros, mensagens e `member:update`/`user:update`. Seletor em Configurações → Perfil ([`ProfileViews.tsx`](client/src/ProfileViews.tsx)) e selo `ServerTagBadge` ao lado do nome em mensagens e lista de membros.
- Barra do palco da chamada ([`CallStage.tsx`](client/src/CallStage.tsx)) e dock lateral: removidos Radinho e Reações (e a barra de rádio do dock); adicionado botão **Efeitos sonoros** (ícone de pads) que abre o painel também no palco. Volume padrão dos efeitos agora 50% (preferência já salva é mantida).
- Validação: builds e smoke test (agora schema v7, com checagem da tag) aprovados. Teste manual com dois dispositivos em chamada real não realizado.

## Menções e notificações — 2026-12-17

- Menções `@usuario`, cargos (`<@&id>` / `@Cargo`), `@everyone` e `@here` em canais de servidor (DMs só aceitam `@usuario`). Autocomplete `@` no compositor, pílulas nas mensagens, destaque âmbar na mensagem que menciona você, som `mention`, selos vermelhos em canais/ícone do servidor/abas e toast clicável; Notification do navegador com a aba oculta.
- Servidor: `extractChannelMentions` em [`server/src/community.ts`](server/src/community.ts); `message:new` agora traz `mentions`, `channelName` e `serverName`. Sem nova migration (schema segue v6).
- Cliente: `ChatPanel.tsx`, `ConversationTabs.tsx`, `Workspace.tsx`, `sounds.ts`, `workspace.css`; asserts novos em `scripts/smoke-test.mjs`.
- Validação: builds de cliente e servidor e smoke test aprovados. Teste com dois navegadores (som, selos, Notification) **não** realizado. Alteração local, não publicada.

## Deploy das expressões, soundboard, administração de servidores e perfil com GIF — 2026-12-17 17:32 BRT

- Publicado `88c3926` (`88c3926ac03ebd9a2f317f3fe91ed895db1de6e5`) somente no contêiner `resenhacast`; `rooms=0, peers=0` no momento da troca. LiveKit (`StartedAt=2026-10-23T20:49:52.163707511Z`) e Caddy do sistema permaneceram ativos.
- Imagem `resenhacast:88c3926ac03ebd9a2f317f3fe91ed895db1de6e5` (`sha256:9d98c1c0e0627521a636c5f7baed918b934cac9c08774c1ffc7b8195367fbc32`), release imutável em `/opt/resenhacast-releases/88c3926ac03ebd9a2f317f3fe91ed895db1de6e5-20261217T203120Z`.
- Backup consistente (`resenhacast.sqlite`, `data-consistent.tar.gz`, `app-image.tar.gz` com tag `resenhacast:rollback-20261217T203120Z-expressions-admin-88c3926` e configurações) em `/opt/resenhacast-backups/20261217T203120Z-expressions-admin-88c3926`. Como o banco migrou para schema **v6**, eventual reversão para imagem anterior (v5) requer restaurar o snapshot `data-consistent.tar.gz` compatível com o app parado.
- Healthcheck isolado, contêiner `running healthy`, SQLite `schema=6 quick_check=ok`, `https://app.resenhacast.online/health` (`{"ok":true}`), `HTTP/2 200` na raiz e `401` em `/api/expressions` sem sessão verificados. Validação de áudio do Soundboard entre dois dispositivos reais permanece com o usuário.

## Expressões (GIFs, figurinhas, emojis e efeitos sonoros), administração completa de servidores e perfil com GIF animado — 2026-12-17

- **Migration 6 no SQLite (`PRAGMA user_version = 6` em [`server/src/database.ts`](server/src/database.ts))**: colunas aditivas em `servers` (`banner`, `description`, `traits`, `rules`, `tag_text`, `tag_icon`, `tag_color`, `allow_member_expressions`) e novas tabelas `server_emojis`, `server_stickers`, `server_sounds`, `gif_items`, `user_favorite_gifs`, `server_roles`, `member_roles`, `server_bans`, `server_audit_logs` e `user_media`.
- **Backend de expressões, GIFs multi-fonte e administração ([`server/src/serverExtras.ts`](server/src/serverExtras.ts), [`server/src/gifSources.ts`](server/src/gifSources.ts), [`server/src/community.ts`](server/src/community.ts))**:
  - Emojis personalizados (PNG/JPG/WebP/GIF animado até 2 MB, renomear inline, uso cruzado entre servidores no chat `<:nome:id>` e em reações `ce:<id>:<nome>`), figurinhas grandes (até 4 MB, `[sticker:<id>:<nome>]`) e efeitos sonoros de chamada (MP3/OGG/WAV até 3 MB + 6 sons integrados sintetizados) com evento WebSocket `soundboard:play` e sincronização `expressions:update`.
  - Busca multi-fonte de GIFs combinando **Tenor**, **GIPHY**, **Klipy** e a **biblioteca comunitária do ResenhaCast** (GIFs enviados em canais de texto ou via `POST /api/gifs/upload` entram automaticamente na busca interna; DMs privadas permanecem fora da biblioteca compartilhada), mais favoritos por usuário (`/api/gifs/favorites`).
  - Cargos customizáveis com cor, exibição separada (`hoist`) e 8 permissões granulares (`PERM`), atribuição de cargos a membros, banimentos com bloqueio de reentrada via convite (`/api/servers/:id/bans`), regras/características/faixa/tag do servidor e registro de auditoria (`/api/servers/:id/audit-logs`).
  - Upload de GIF animado (até 5 MB via `POST /api/auth/me/media?kind=avatar|banner`) ou escolha direta pela galeria de GIFs para foto de perfil e banner.
- **Interface ([`client/src/ExpressionPicker.tsx`](client/src/ExpressionPicker.tsx), [`client/src/SoundboardPopover.tsx`](client/src/SoundboardPopover.tsx), [`client/src/ServerSettingsModal.tsx`](client/src/ServerSettingsModal.tsx), [`client/src/ChatPanel.tsx`](client/src/ChatPanel.tsx), [`client/src/LinkEmbeds.tsx`](client/src/LinkEmbeds.tsx), [`client/src/ProfileViews.tsx`](client/src/ProfileViews.tsx), [`client/src/Workspace.tsx`](client/src/Workspace.tsx), [`client/src/workspace.css`](client/src/workspace.css))**:
  - Seletor unificado estilo Discord no compositor (`GIF` | `Figurinha` | `Emoji`) com busca, categorias coloridas (`Favoritos`, `GIFs em alta`, `ResenhaCast` e reações), grade masonry de 2 colunas com estrela `★` no hover, figurinhas 160×160 clicáveis com card de origem e emojis personalizados inline/jumbo/reações.
  - Popover **Painel de efeitos sonoros** no dock de voz (busca, volume independente, rail de servidores, prévia local, favoritos e disparo sincronizado na sala com toast flutuante).
  - Modal completo **Configurações do servidor** (menu no topo do servidor + engrenagem, acessível a membros comuns para Perfil/Expressões e a admins/owners para Perfil com prévia ao vivo, Tag, Emoji, Figurinhas, Efeitos sonoros, Membros com seleção múltipla e pílulas de cargo, Cargos, Convites, Acesso e Regras, Registro de auditoria e Banimentos), além de lista de membros agrupada por cargos destacados e nomes coloridos.
  - **Validação local**: `npm --prefix client run build` (sem avisos CSS), `npm --prefix server run build` e `node scripts/smoke-test.mjs` aprovados. Reprodução de soundboard e mídia entre dois navegadores/dispositivos em chamada real permanece pendente de validação manual. Alteração local: ainda não publicada em produção.

## Deploy do revamp da aba Aparência — 2026-12-17 16:37 BRT

- Publicado `f71bb20` (`f71bb20412dfe57d85a34b6d9a5ed50f8f84d4e0`) somente no contêiner `resenhacast`; `rooms=0, peers=0` no momento da troca. LiveKit (`StartedAt=2026-10-23T20:49:52.163707511Z`) e Caddy do sistema permaneceram ativos.
- Imagem `resenhacast:f71bb20412dfe57d85a34b6d9a5ed50f8f84d4e0` (`sha256:a702cca90aad864b10a87e4be998f398a8e48b1ee7d912ba48152cecd7922d15`), release imutável em `/opt/resenhacast-releases/f71bb20412dfe57d85a34b6d9a5ed50f8f84d4e0-20261217T193652Z`.
- Backup consistente (`resenhacast.sqlite`, `data-consistent.tar.gz`, `app-image.tar.gz` com tag `resenhacast:rollback-20261217T193652Z-appearance-studio-f71bb20` e configurações) em `/opt/resenhacast-backups/20261217T193652Z-appearance-studio-f71bb20`.
- Healthcheck isolado, contêiner `running healthy`, `https://app.resenhacast.online/health` (`{"ok":true}`) e `HTTP/2 200` verificados.

## Revamp da aba Aparência com prévias por opção e painel ao vivo — 2026-12-17

- Criado [`client/src/AppearanceStudio.tsx`](client/src/AppearanceStudio.tsx) e integrado em [`client/src/SettingsModal.tsx`](client/src/SettingsModal.tsx) e [`client/src/workspace.css`](client/src/workspace.css):
  - Layout em duas colunas (`.rc-studio-split`) com abas de filtro (`Tudo`, `Temas & Cores`, `Vidro & Cantos`, `Layout & Chat`, `Fonte & Efeitos`) à esquerda e **Prévia ao vivo** fixa (`.rc-studio-preview-sticky`) à direita que reage em tempo real a cada ajuste.
  - Todas as opções (desfoque, cantos, formato de avatar, contraste de borda, sombras, estilo de botão, disposição, largura lateral, densidade, estilo/espaçamento de mensagens, fonte e animações) agora usam cartões visuais compactos (`.rc-opt-card`) com miniatura própria demonstrando o efeito. Alteração local: ainda não publicada em produção.

## Deploy da correção de sintaxe CSS — 2026-12-17 16:30 BRT

- Publicado `6397670` (`63976706401c5ef2c8d33e683e09361c36083afb`) somente no contêiner `resenhacast`; `rooms=0, peers=0` no momento da troca. LiveKit (`StartedAt=2026-10-23T20:49:52.163707511Z`) e Caddy do sistema permaneceram ativos.
- Imagem `resenhacast:63976706401c5ef2c8d33e683e09361c36083afb` (`sha256:cb2c8fd2dfabf931084f18cc8984ea72f4854624b74545e29352e0e2eb558382`), release imutável em `/opt/resenhacast-releases/63976706401c5ef2c8d33e683e09361c36083afb-20261217T192943Z`.
- Backup consistente (`resenhacast.sqlite`, `data-consistent.tar.gz`, `app-image.tar.gz` com tag `resenhacast:rollback-20261217T192943Z-cssfix-6397670` e configurações) em `/opt/resenhacast-backups/20261217T192943Z-cssfix-6397670`.
- Build CSS sem avisos, healthcheck isolado, contêiner `running healthy`, `https://app.resenhacast.online/health` (`{"ok":true}`) e `HTTP/2 200` verificados.

## Correção de sintaxe CSS em `workspace.css` — 2026-12-17

- [`client/src/workspace.css`](client/src/workspace.css): removidas/restauradas 6 linhas com sintaxe corrompida (`.rc-social-embed`, `.rc-settings-nav-group > button`, `.rc-full-identity`, `w0;`, `.rc-mk-cta` e `.rc-composer` compacto) que quebravam o minificador CSS do Vite e afetavam o layout/bordas. Build do cliente aprovado sem nenhum aviso CSS. Alteração local: ainda não publicada em produção.

## Deploy da borda de avatar adaptável e scroll inteligente — 2026-12-17 16:26 BRT

- Publicado `18b4a4d` (`18b4a4d1e49e5eb1169d07a9b61362623207b7bf`) somente no contêiner `resenhacast`; `rooms=0, peers=0` no momento da troca. LiveKit (`StartedAt=2026-10-23T20:49:52.163707511Z`) e Caddy do sistema permaneceram ativos.
- Imagem `resenhacast:18b4a4d1e49e5eb1169d07a9b61362623207b7bf` (`sha256:9b0c04809a680501ef3ec247dd84dac2bf3486aedb8eeacc02e39aae56d88f4f`), release imutável em `/opt/resenhacast-releases/18b4a4d1e49e5eb1169d07a9b61362623207b7bf-20261217T192557Z`.
- Backup consistente (`resenhacast.sqlite`, `data-consistent.tar.gz`, `app-image.tar.gz` com tag `resenhacast:rollback-20261217T192557Z-avatar-scroll-18b4a4d` e configurações) em `/opt/resenhacast-backups/20261217T192557Z-avatar-scroll-18b4a4d`.
- Healthcheck isolado, contêiner `running healthy`, `https://app.resenhacast.online/health` (`{"ok":true}`) e `HTTP/2 200` verificados após a publicação.

## Borda do avatar adaptável e scroll inteligente do chat — 2026-12-17

- [`client/src/workspace.css`](client/src/workspace.css): `.rc-mini-avatar-ring` (`border-radius: calc(var(--ui-avatar-radius, 50%) + 4px)`) e `.rc-avatar-btn` (`border-radius: var(--ui-avatar-radius, 50%)`) agora acompanham o formato de avatar escolhido (circular, arredondado ou quadrado) sem deixar aro circular em volta de avatares quadrados.
- [`client/src/ChatPanel.tsx`](client/src/ChatPanel.tsx) e [`client/src/workspace.css`](client/src/workspace.css): chats de texto e DMs agora sempre abrem diretamente na última mensagem sem disparar carregamento automático do histórico antigo, mantêm o final fixado enquanto imagens/embeds carregam (`ResizeObserver`), preservam a posição ao carregar mensagens mais antigas, lembram a posição apenas quando o usuário rolou bastante para cima (`> 320px`) e exibem um botão **Novas mensagens ↓** mais discreto e animado em pílula translúcida. Alteração local: ainda não publicada em produção.

## Deploy de botões de amizade, Facebook dinâmico e notificações de DM — 2026-12-17 16:16 BRT

- Publicado `1b8578b` (`1b8578b4355bf7effff708e4d9618c4f7f645336`) somente no contêiner `resenhacast`; `rooms=0, peers=0` no momento da troca. LiveKit (`StartedAt=2026-10-23T20:49:52.163707511Z`) e Caddy do sistema permaneceram ativos.
- Imagem `resenhacast:1b8578b4355bf7effff708e4d9618c4f7f645336` (`sha256:84aa690f8a14e2ecabd20beeb4de0cf6023417f05e2995e679896592de877473`), release imutável em `/opt/resenhacast-releases/1b8578b4355bf7effff708e4d9618c4f7f645336-20261217T191525Z`.
- Backup consistente (`resenhacast.sqlite`, `data-consistent.tar.gz`, `app-image.tar.gz` com tag `resenhacast:rollback-20261217T191525Z-dm-fb-friends-1b8578b` e configurações) em `/opt/resenhacast-backups/20261217T191525Z-dm-fb-friends-1b8578b`.
- Healthcheck isolado, contêiner `running healthy`, `https://app.resenhacast.online/health` (`{"ok":true}`) e `HTTP/2 200` verificados após a publicação.

## Correção dos botões de amizade, embed do Facebook e notificações de DM — 2026-12-17

- [`client/src/workspace.css`](client/src/workspace.css): corrigido o contraste do botão **Aceitar** em `.rc-friend-actions > button.rc-primary` (verde `#4ade80` sobre fundo translúcido verde) e mantido o botão **Recusar (`×`)** em vermelho (`.danger` / `.rc-danger`).
- [`client/src/workspace.css`](client/src/workspace.css), [`client/src/LinkEmbeds.tsx`](client/src/LinkEmbeds.tsx) e [`server/src/community.ts`](server/src/community.ts): adicionada consulta `/api/embeds/facebook/:id` (dimensões via `og:video`/`og:image`) para aplicar `aspect-ratio` dinâmico exato no player oficial do Facebook (evitando corte vertical ou faixa branca em Reels quadrados/paisagem/9:16).
- [`client/src/Workspace.tsx`](client/src/Workspace.tsx), [`client/src/sounds.ts`](client/src/sounds.ts) e [`client/src/workspace.css`](client/src/workspace.css): DMs não lidas agora exibem contador vermelho na lista lateral (`.rc-unread-badge`), na barra de abas superior (`.rc-tab-unread`, abrindo aba automática em segundo plano que permanece após a leitura) e no rail esquerdo de servidores (`.rc-rail-dm` com avatar + badge vermelho que some ao abrir a conversa), além de toque sonoro próprio (`playSound('dm')`) e persistência local de leitura (`resenhacast:dm-read:<userId>`). Alteração local: ainda não publicada em produção.

## Deploy do Login com Google — 2026-12-17 15:43 BRT

- Publicado `8d71636` (`8d71636b57f72e83920a02075868c4efddbeeddf`) somente no contêiner `resenhacast`; `rooms=0, peers=0` no momento da troca. LiveKit (`StartedAt=2026-10-23T20:49:52.163707511Z`) e Caddy do sistema permaneceram ativos.
- Imagem `resenhacast:8d71636b57f72e83920a02075868c4efddbeeddf` (`sha256:081d70d954dc54e865390a8ae5b04ccba3e789f84a93c98a9ad0a8a7cb02fe20`), release imutável em `/opt/resenhacast-releases/8d71636b57f72e83920a02075868c4efddbeeddf-20261217T184242Z`.
- Backup consistente (`resenhacast.sqlite`, `data-consistent.tar.gz`, `app-image.tar.gz` com tag `resenhacast:rollback-20261217T184242Z-google-oauth-8d71636` e configurações) em `/opt/resenhacast-backups/20261217T184242Z-google-oauth-8d71636`.
- Healthcheck isolado, contêiner `running healthy`, `https://app.resenhacast.online/health` (`{"ok":true}`), `/api/auth/providers` (`{"google":true}`) e redirecionamento `302` de `/api/auth/google` para `accounts.google.com` verificados.

## Login com Google (OAuth 2.0 + PKCE) — 2026-12-17

- [`server/src/database.ts`](server/src/database.ts): **Migration 5** (`PRAGMA user_version = 5`) adiciona a coluna `google_sub` e índice único parcial `users_google_sub` na tabela `users`.
- [`server/src/community.ts`](server/src/community.ts): adicionadas as rotas públicas `GET /api/auth/providers`, `GET /api/auth/google` (fluxo Authorization Code + PKCE `S256` + `state` em cookie `HttpOnly`) e `GET /api/auth/google/callback` (validação de `email_verified`, vinculação por `google_sub`/email ou criação automática de conta com `password_hash='oauth:google'` e sessão `HttpOnly` padrão).
- [`client/src/Workspace.tsx`](client/src/Workspace.tsx) e [`client/src/workspace.css`](client/src/workspace.css): botão **Continuar com Google** exibido na tela de login quando `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` estão configurados, preservando redirecionamento de `/invite/:code` e exibindo erros via `?auth_error=`.
- [`.env.example`](.env.example) e [`scripts/smoke-test.mjs`](scripts/smoke-test.mjs): documentadas as variáveis `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` e adicionada verificação de `/api/auth/providers` e `/api/auth/google`. Alteração local: ainda não publicada em produção.

## Deploy da legenda compacta e embed universal de convite — 2026-12-17 15:28 BRT

- Publicado `5219c97` (`5219c970c841fad8acaa196285759601f9fbdc5c`) somente no contêiner `resenhacast`; `rooms=0, peers=0` no momento da troca. LiveKit (`StartedAt=2026-10-23T20:49:52.163707511Z`) e Caddy do sistema permaneceram ativos.
- Imagem `resenhacast:5219c970c841fad8acaa196285759601f9fbdc5c` (`sha256:5eaf1f767c8a9aadb7cf208224d3d61dd491ef08ea92b50592f99e1876b8425f`), release imutável em `/opt/resenhacast-releases/5219c970c841fad8acaa196285759601f9fbdc5c-20261217T182702Z`.
- Backup consistente (`resenhacast.sqlite`, `data-consistent.tar.gz`, `app-image.tar.gz` com tag `resenhacast:rollback-20261217T182702Z-og-igclamp-5219c97` e configurações) em `/opt/resenhacast-backups/20261217T182702Z-og-igclamp-5219c97`.
- Healthcheck isolado, contêiner `running healthy`, `https://app.resenhacast.online/health` (`{"ok":true}`), `HTTP/2 200` e endpoints públicos `/invite/:code` + `/invite/:code/image` verificados.

## Legenda compacta no Instagram e embed universal de convite — 2026-12-17

- [`client/src/LinkEmbeds.tsx`](client/src/LinkEmbeds.tsx) e [`client/src/workspace.css`](client/src/workspace.css): legenda dos Reels do Instagram agora exibe no máximo 2 linhas por padrão (`.rc-social-text-clamped`) com botão **Ver mais / Ver menos** quando o texto ultrapassa duas linhas.
- [`server/src/inviteOg.ts`](server/src/inviteOg.ts), [`server/src/community.ts`](server/src/community.ts) e [`server/src/index.ts`](server/src/index.ts): rotas públicas `GET /invite/:code` e `GET /invite/:code/image` injetam meta tags Open Graph, Twitter Card (`summary`) e `theme-color` (`#4b9eff`) com nome do servidor, contagem de membros e ícone (ou PNG gerado do ResenhaCast) para prévia universal em Discord, WhatsApp, Telegram e outros chats.
- [`scripts/smoke-test.mjs`](scripts/smoke-test.mjs): adicionada verificação de meta tags Open Graph em `/invite/:code` e resposta PNG em `/invite/:code/image`.

## Deploy de menus, convites e Reels — 2026-12-17 14:38 BRT

- Publicado `237d3a4` com os menus de `7b11dbf` e `8e29079`, ajustes da chamada e cards de convite e Reel. Backup em `/opt/resenhacast-backups/20261217T173622Z-embeds-237d3a4`. Detalhes em [Estado atual](docs/ESTADO-ATUAL.md).
- Builds locais aprovados. O smoke local excedeu o tempo de inicialização e a suíte completa passou na imagem isolada da release. A rota autenticada retornou metadados e dois trechos MP4 distintos com HTTP 206 para `DfgLisPsNtD`. Aplicação saudável após a troca.

## Correções pré-deploy — 2026-12-17

- Corrigida a leitura dos atributos HTML de Reels. O MP4 aceita um redirecionamento HTTPS do conversor para a CDN do Instagram ou Facebook.
- Recuperados de `5b00a62` os estilos dos players sociais, o enquadramento vertical do Facebook e a tag discreta de transmissão que faltavam após a integração do dock.

## Integração local do dock de voz, aparência, convites e Reels — 2026-12-17

- Reintegrada a linha `vps/feat/tabs-dms-profiles`, preservando os commits `7b11dbf` e `8e29079` que haviam divergido da linha dos embeds: dock persistente de voz, modal de configurações, supressão RNNoise, estúdio de aparência e os respectivos menus voltaram como implementados originalmente, sem redesenho substituto.
- Links próprios `https://app.resenhacast.online/invite/<código>` agora recebem um cartão nativo no chat com ícone, nome, quantidade real de membros e botão de aceite. O aceite usa a API autenticada já existente e atualiza/abre o servidor no workspace.
- Reels do Instagram passam a usar exclusivamente a rota fixa `https://oginstagram.com/reel/<shortcode>/` para normalizar metadados. O ResenhaCast valida o shortcode e as URLs `oginstagram.com/offload/<shortcode>/...`, exibe perfil, arroba, legenda, likes, comentários e player próprio; o MP4 só é transmitido pela rota autenticada/Ranged do mesmo Reel. Falha do serviço retorna ao iframe oficial do Instagram. Não há fetch/proxy de URL arbitrária.
- Build do servidor e `node scripts/smoke-test.mjs` passaram. O build do cliente permanece pendente nesta máquina porque as dependências locais de `client` não estão instaladas (`tsc` indisponível); validar no Docker de release e em navegador antes de publicar.

## Ajuste local de enquadramento para reels do Facebook — 2026-12-17

- Links `facebook.com/reel/...` recebem variante vertical 9:16 no player oficial, sem a caixa 16:9 que cortava a transmissão. Vídeos Facebook comuns permanecem em 16:9.
- Posts e links que não sejam Reels continuam usando o embed oficial do Instagram. Reels possuem o caminho controlado descrito acima; a integração não aceita URL arbitrária nem armazena mídia.

## Ajuste local do ensurdecer e Radinho — 2026-12-17

- Ensurdecer agora pausa o player local do Radinho, além de silenciá-lo. Ao reativar o áudio, a estação ainda selecionada pode retomar. A faixa de áudio de compartilhamento de tela permanece fora desse controle e só respeita seu mute individual.
- O fallback de autoplay não mostra mais o botão flutuante `Clique para ativar o áudio`: a próxima interação comum (clique/toque ou tecla) tenta retomar os players silenciosamente, sem iniciar o Radinho enquanto a pessoa estiver ensurdecida.

## Deploy dos ajustes de call e players sociais — 2026-12-17 13:42 BRT

- Publicado `8afbdcf` (`8afbdcf5f4d0fc52c00916f912834dee291cc2c2`) apenas no contêiner `resenhacast`; não havia salas nem peers conectados antes da troca. A imagem `sha256:aec969e88188c850b2e702a6b73a40d9e38de295c870681c1d83169b4d31f5eb` foi construída com os lockfiles e passou em inicialização isolada.
- Release imutável: `/opt/resenhacast-releases/8afbdcf5f4d0fc52c00916f912834dee291cc2c2-20261217T163856Z`. Backup privado completo: `/opt/resenhacast-backups/20261217T163856Z-call-social-8afbdcf5f4d0fc52c00916f912834dee291cc2c2`, com imagem anterior, config/código, backup SQLite online e snapshot conjunto `data-consistent.tar.gz`. Rollback: `resenhacast:rollback-20261217T163856Z-call-social-8afbdcf5f4d0fc52c00916f912834dee291cc2c2`.
- Após a publicação e um reinício adicional somente para completar o snapshot consistente, o app ficou `running healthy`; health local e público retornaram `{"ok":true,"rooms":0,"peers":0}`, a página pública respondeu `HTTP/2 200`, Caddy do sistema permaneceu `active` e LiveKit permaneceu `running`. Não foi executado teste humano com dois navegadores/dispositivos ou com conteúdo real das redes sociais.

## Ajustes de chamada e players sociais — 2026-12-17

- A lista de participantes agora é ordenada de forma determinística em toda renderização: transmissões no topo e, dentro de cada grupo, nome/ID. Eventos de fala continuam somente como indicador visual e não deslocam cards ou itens da barra lateral.
- Clique com botão direito em um participante na barra lateral ou no card da chamada abre o menu contextual no mesmo visual dark/glass customizado do produto. Para outras pessoas: perfil, menção, mensagem direta, assistir transmissão, volume local e silenciamentos locais de voz/transmissão. Para a própria conta: perfil, microfone, ensurdecer e sair.
- A tag `AO VIVO` foi reduzida para o padrão minimalista do produto. Ensurdecer agora silencia voz e Radinho, mas preserva o áudio da transmissão; o controle individual de transmissão continua disponível.
- Prévia de Facebook (reel/vídeo), Instagram (post/reel) e TikTok (URL de vídeo completa) usa somente players iframe oficiais, carregados sob demanda e com link de abertura original. Não há extração/proxy de mídia dessas plataformas; conteúdo privado, com login, idade ou bloqueio do provedor pode não tocar no iframe.
- Validação local pendente nesta máquina: `npm ci` do cliente não concluiu porque o registry não respondeu e o cache não contém todas as dependências. A imagem de release executará build e healthcheck isolado antes da troca; teste humano com dois navegadores/dispositivos continua necessário.

## Deploy do tema padrão escuro estilo Discord e layout encaixado contínuo — 2026-12-17 11:54 BRT

- Publicado `a781efa` (`a781efafb453d884e78c287501f74a8c44b084d3`) somente no contêiner `resenhacast` (`{"ok":true,"rooms":0,"peers":0}` antes e depois da troca); `livekit` (`StartedAt=2026-10-23T20:49:52.163707511Z`) e o Caddy do sistema permaneceram ativos.
- Imagem `resenhacast:a781efafb453d884e78c287501f74a8c44b084d3` (`sha256:59ceb712517463095bf774b0385fdb0d26c62e6882d232358d4e414b3d71e30e`) compilada com lockfiles; release imutável em `/opt/resenhacast-releases/a781efafb453d884e78c287501f74a8c44b084d3-20261217T145358Z`.
- Backup recuperável em `/opt/resenhacast-backups/20261217T145358Z-uidark-a781efa` com imagem anterior (`resenhacast:rollback-20261217T145358Z-uidark-a781efa`), `app-image.tar.gz`, `config-and-original-source.tar.gz`, backup SQLite online (`resenhacast.sqlite`) e snapshot completo `data-consistent.tar.gz` feito com somente `resenhacast` parado.
- Imagem validada isoladamente antes da troca; após publicação, contêiner ficou `running healthy` com volume `/opt/resenhacast/data:/app/data`, SQLite manteve `PRAGMA user_version = 4`, health local/público responderam `{"ok":true,"rooms":0,"peers":0}`, `https://app.resenhacast.online/` serviu `HTTP/2 200` com `assets/index-r_kQJAq5.js`, `assets/index-C2C13byt.css` e fonte `Jost:wght@400;500;600;700`, e rotas privadas sem sessão (`/api/friends`, `/api/dms`, `/api/servers`) responderam `401`. Validação ao vivo em múltiplos dispositivos físicos contra o SFU permanece pendente.

## Tema padrão escuro estilo Discord e layout encaixado contínuo — 2026-12-17

- **Tema padrão grafite escuro estilo Discord ([`client/src/styles.css`](client/src/styles.css))**: tokens padrão (`:root`) escurecidos para tons de carvão inspirados no Discord (`--bg: #0b0c10`, `--bg-rail: rgba(15,16,22,0.96)`, `--bg-raise: rgba(20,22,29,0.96)`, `--bg-raise2: rgba(27,30,40,0.96)`) com menor contraste branco nas bordas e brilhos (`--glass-top`, `--border`, `--gloss`), mantendo o visual menos claro sem recorrer ao preto puro de alto contraste e preservando os temas `Toxic 2000`, `Luminous Violet`, `Claro` e `Alto Contraste`.
- **Layout contínuo e blocos agrupados sem frestas ([`client/src/workspace.css`](client/src/workspace.css))**: grade do workspace encaixada borda a borda (`gap: 0`, `padding: 0`) alinhando a barra superior de abas (`36px`, botão de busca alinhado aos `64px` do rail de servidores) e cabeçalhos uniformes (`48px`) entre coluna de canais, área principal e painéis laterais (`.rc-members`, `.rc-call-chat-drawer`, `.rc-dm-profile-panel`) sem margens externas nem degraus espessos sob cartões; novos agrupamentos contínuos separados por linhas `var(--hairline)` em `.rc-self`, `.rc-header-tools`, `.rc-friend-actions`, `.rc-dm-welcome-actions`, `.rc-mini-banner-actions` e `.rc-full-actions`, mantendo dropdown de perfil sem recorte (`overflow: visible`); ajustes mobile de encaixe nas gavetas (`58px` rail + canais + drawers laterais), prevenção de colisão de `.rc-mini-banner-actions` com `.sheet-close` e `.rc-drawer-close-pill`, e faixa única deslizável nas ações de boas-vindas de DM em telas estreitas.
- **Validação**: `npm --prefix client run build`, `npm --prefix server run build`, `node scripts/smoke-test.mjs` e suítes Playwright desktop/mobile/call (`320px`, `360px`, `390px`, `430px`, `768px`, `844×390` e `1366×768`) executados com êxito após o último ajuste e inspecionados nos screenshots correspondentes.

## Deploy da interface 3D em blocos retos, grupos contínuos e fonte Futura — 2026-12-17 11:32 BRT

- Publicado `eafc526` (`eafc52601dd58d7fedf996b45ef86fc4a09f8158`) somente no contêiner `resenhacast` (`{"ok":true,"rooms":0,"peers":0}` antes e depois da troca); `livekit` (StartedAt `2026-10-23T20:49:52`) e o Caddy do sistema permaneceram ativos.
- Imagem `resenhacast:eafc52601dd58d7fedf996b45ef86fc4a09f8158` (`sha256:e7df5e0b4ccb2fd5573ff74afee8f4f1c0573213da1d64e6f6b8695ffa229219`) compilada com lockfiles; release imutável em `/opt/resenhacast-releases/eafc52601dd58d7fedf996b45ef86fc4a09f8158-20261217T143120Z`.
- Backup recuperável em `/opt/resenhacast-backups/20261217T143120Z-ui3d-eafc526` com imagem anterior (`resenhacast:rollback-20261217T143120Z-eafc526`), `app-image.tar.gz`, `config-and-original-source.tar.gz`, backup SQLite online (`resenhacast.sqlite`) e snapshot completo `data-consistent.tar.gz` feito com somente `resenhacast` parado.
- Imagem validada isoladamente antes da troca; após publicação, contêiner ficou `running healthy` com volume `/opt/resenhacast/data:/app/data`, SQLite manteve `PRAGMA user_version = 4`, health local/público responderam `{"ok":true,"rooms":0,"peers":0}`, `https://app.resenhacast.online/` serviu `HTTP/2 200` com `assets/index-6pnVdI5U.js`, `assets/index-CLtB-rD1.css` e fonte `Jost:wght@400;500;600;700`, e rotas privadas sem sessão (`/api/friends`, `/api/dms`, `/api/servers`) responderam `401`. Validação ao vivo em múltiplos dispositivos físicos contra o SFU permanece pendente.

## Interface 3D em blocos retos de vidro, grupos contínuos e fonte Futura — 2026-12-17 (publicado em `eafc526`)

- **Identidade visual em blocos quadrados 3D sem oscilação de fundo ([`client/src/styles.css`](client/src/styles.css), [`client/src/workspace.css`](client/src/workspace.css))**: raios de borda reduzidos para cantos arquiteturais retos (`2px–4px`, preservando avatares circulares e LEDs de presença), novos tokens `--hairline` e `--depth-face` nos cinco temas (`Slate`, `Toxic 2000`, `Luminous Violet`, `Claro` e `Alto Contraste`), profundidade táctil em degrau inferior com resposta sutil apenas nos botões (removidos saltos/oscilações em cartões, mascote, embeds e painéis), além de controles deslizantes e switches retangulares.
- **Controles e abas agrupados contínuos ([`client/src/workspace.css`](client/src/workspace.css))**: grupos de ações e abas (`.rc-tab-strip`, `.rc-call-controls`, `.rc-dock-media`, `.rc-friends-pills`, `.rc-settings-tabs`, `.rc-manage`, `.rc-pill-row`, `.rc-radinho-scope`, `.rc-radinho-regions`, `.rc-radinho-tabs`, `.rc-layout-picker` e `.rc-message-actions`) unidos sem espaçamento entre si (`gap: 0`), separados exclusivamente por linhas finas e discretas (`var(--hairline)`), destacando o item ativo em bloco de vidro translúcido brilhante; dock da chamada e filtros de Amigos ajustados no mobile (`390px` e `320px`) para encaixe limpo em linha única sem cortes horizontais.
- **Tipografia Futura ([`client/index.html`](client/index.html), [`client/src/styles.css`](client/src/styles.css))**: fontes de exibição e corpo atualizadas para `"Futura", "Jost", "Century Gothic", system-ui, sans-serif` com carregamento via Google Fonts (`Jost` + `JetBrains Mono`), garantindo renderização geométrica fiel mesmo em sistemas sem Futura nativa instalada.
- **Validação**: `npm --prefix client run build`, `npm --prefix server run build`, `node scripts/smoke-test.mjs` e suítes Playwright desktop/mobile/call (`320px`, `360px`, `390px`, `430px`, `768px`, `844×390` e `1366×768`) aprovados e inspecionados visualmente após o último ajuste.

## Deploy das abas, DMs, perfis, UX mobile e compartilhamento de tela no celular — 2026-12-17 10:33 BRT

- Publicado `9e2a1f9` (`9e2a1f9b1e98f121636e2daee60140bd7d788176`) somente no contêiner `resenhacast`, já incluindo o merge das alterações anteriores de embeds ricos e proxy FxTwitter (`4357cd9`). Não havia salas ou peers conectados antes da troca (`{"ok":true,"rooms":0,"peers":0}`); `livekit` (StartedAt `2026-10-23T20:49:52`) e o Caddy do sistema permaneceram ativos.
- Imagem `resenhacast:9e2a1f9b1e98f121636e2daee60140bd7d788176` (`sha256:a05acb2bc91f311b6ec16614d3d42ac84da4c4556f4961d495fe7724fc0ccdd4`) compilada com lockfiles; release imutável em `/opt/resenhacast-releases/9e2a1f9b1e98f121636e2daee60140bd7d788176-20261217T133224Z`.
- Backup recuperável em `/opt/resenhacast-backups/20261217T133224Z-tabs-mobile-9e2a1f9` com imagem anterior (`resenhacast:rollback-20261217T133224Z-9e2a1f9`), `app-image.tar.gz`, configurações, backup SQLite online (`resenhacast.sqlite`) e snapshot completo `data-consistent.tar.gz` feito com somente `resenhacast` parado.
- Imagem validada isoladamente antes da troca; após publicação, contêiner ficou `running healthy`, SQLite migrou para `PRAGMA user_version = 4`, health local/público responderam `{"ok":true,"rooms":0,"peers":0}`, `https://app.resenhacast.online/` serviu `HTTP/2 200` com `assets/index-BrelL9CF.js` / `assets/index-CxhsoAEK.css` e rotas privadas sem sessão (`/api/friends`, `/api/dms`, `/api/servers`) responderam `HTTP 401`. Ainda pendente validação com áudio/vídeo/screen share entre aparelhos físicos Android/iOS reais contra o LiveKit SFU.

## Experiência mobile estilo Discord e compartilhamento de tela no celular — 2026-12-17 (publicado em `9e2a1f9`)

- **Navegação mobile colapsável estilo Discord ([`client/src/Workspace.tsx`](client/src/Workspace.tsx), [`client/src/ProfileViews.tsx`](client/src/ProfileViews.tsx), [`client/src/workspace.css`](client/src/workspace.css))**: em viewports compactos (`<= 900px`), o rail de servidores e a coluna de canais/DMs/dock recolhem em um drawer esquerdo único acionado pelo botão `☰` (com indicador de não lidas), mantendo a barra de servidores aberta ao alternar servidor e fechando automaticamente ao selecionar canal, DM, aba ou modal; lista de membros, chat da chamada e painel lateral de perfil em DMs passam a abrir em drawer direito sobreposto com backdrop clicável e botão de fechar (`×`). Em resize desktop ↔ celular, os drawers sincronizam pelo breakpoint `900px`.
- **Foco para calls, toque e multitelas ([`client/src/CallStage.tsx`](client/src/CallStage.tsx), [`client/src/ChatPanel.tsx`](client/src/ChatPanel.tsx), [`client/src/components.tsx`](client/src/components.tsx), [`client/src/workspace.css`](client/src/workspace.css))**: barra persistente de chamada ativa (`.rc-mobile-call-strip`) abaixo do cabeçalho quando navegando em chats/DMs durante uma call (com timer, mute rápido, retorno `Ver call` e desconexão); fechamento de popovers da chamada por toque em qualquer área do palco (`onClickCapture`); controles de transmissão/streams com altura máxima segura e rolagem contida em celulares pequenos (`320px`) e paisagem (`max-height: 500px`); fundo opaco sob o vidro em modais e menus de chamada; toasts reposicionados para o topo no celular para não cobrir o compositor; mensagens tocáveis (`is-selected`) com ações estáticas em telas de toque; e `isMobile()` em [`components.tsx`](client/src/components.tsx) cobrindo paisagem touch (`(max-height: 500px) and (pointer: coarse)`) para uso do bottom sheet deslizável `.sheet`. Ajustes adicionais: campos de formulário com `16px` no celular (evitando zoom automático no iOS) e texto `"Arquivo local"` em [`client/src/RadinhoModal.tsx`](client/src/RadinhoModal.tsx).
- **Compartilhamento de tela em navegadores móveis ([`client/src/livekit.ts`](client/src/livekit.ts), [`client/src/TransmitMenu.tsx`](client/src/TransmitMenu.tsx))**: adicionado `MediaRoom.screenShareSupport()` (verifica `isSecureContext`, `navigator.mediaDevices.getDisplayMedia` e heurística móvel) e fallback progressivo em `startScreen()` — mantém `systemAudio: 'exclude'` e restrição de áudio apenas para abas/janelas (`browser`/`window`), não repete prompt após `AbortError`/`NotAllowedError`, tenta captura sem hints experimentais de desktop quando rejeitados (ex.: Android Chrome) e faz fallback para `{ video: true, audio: false }` se o navegador móvel não aceitar áudio na captura de tela; `TransmitMenu` exibe aviso informativo em celular ou bloqueia claramente navegadores sem `getDisplayMedia` (ex.: Safari/iOS e WebViews).
- **Validação**: `npm --prefix client run build`, `npm --prefix server run build`, `node scripts/smoke-test.mjs`, suíte unitária simulada de `screenShareSupport()`/`startScreen()` (10/10 casos), harness Playwright de `CallStage`/`TransmitMenu`/barra de call em `320×568`, `390×844` (incl. simulação sem `getDisplayMedia`) e `844×390` paisagem, além dos fluxos completos desktop/mobile em Chromium headless (`320px`, `360px`, `390px`, `430px`, `768px`, `844×390` e `1366×768`) aprovados. Ainda sem teste com hardware/LiveKit SFU real entre múltiplos dispositivos físicos (iOS/Android).

## Abas de conversas, amigos, mensagens diretas e perfis customizáveis — 2026-12-17 (publicado em `9e2a1f9`)

- **Migration 4 no SQLite (`PRAGMA user_version = 4` em [`server/src/database.ts`](server/src/database.ts))**: colunas aditivas `banner`, `pronouns`, `profile_color` e `profile_tag` em `users`, além das tabelas `friendships`, `user_notes`, `dm_threads`, `dm_messages`, `dm_attachments` e `dm_reactions`.
- **Backend social, DMs e perfis ([`server/src/community.ts`](server/src/community.ts))**: limite de payload JSON ajustado para `350kb` em `PATCH /auth/me` (foto, banner dataURL, descrição até 300 chars, pronomes, tag curta, status e cor do cartão), `GET /users/:id/profile` (amigos e servidores em comum, datas de membro/amizade e nota privada por usuário), `PUT /users/:id/note`, endpoints de amizades e bloqueios (`/friends*`, `/users/:userId/block`), threads e mensagens diretas (`/dms*`, `/dm/messages/*`, `/dm/attachments/*` compartilhando a quota de 250 MiB/usuário e 2 GiB global com autorização restrita aos dois participantes) e novos eventos WebSocket granulares (`dm:new`, `dm:update`, `dm:delete`, `dm:react`, `dm:typing`, `friend:update`, `user:update`).
- **Abas de conversas ([`client/src/ConversationTabs.tsx`](client/src/ConversationTabs.tsx))**: barra superior com a **primeira aba sempre fixa** refletindo a conversa padrão atual (sem botão de fechar), abertura de novas abas pelo seletor rápido (`+`) ou clique do meio em canais/DMs, contadores de não lidas e fechamento sem derrubar chamadas de voz ativas.
- **Amigos, DMs e perfis ([`client/src/FriendsView.tsx`](client/src/FriendsView.tsx), [`client/src/ProfileViews.tsx`](client/src/ProfileViews.tsx), [`client/src/profile.ts`](client/src/profile.ts), [`client/src/Workspace.tsx`](client/src/Workspace.tsx))**: hub de amigos (`Disponível`, `Todos`, `Pendente`, `Bloqueados`, `Adicionar amigo`), lista de mensagens diretas no Início com chat completo/painel lateral de perfil, **Mini Perfil** ao clicar em membros/autores (incluindo envio rápido de DM, badges/tags extensíveis, resumo mútuo e volume de chamada inline), **Perfil Completo** em modal de duas colunas com nota privada e abas de atividade/amigos mútuos/servidores mútuos, e **Editor de Perfil** (`Configurações → Perfil`) com pré-visualização ao vivo.
- **Validação**: `npm --prefix client run build`, `npm --prefix server run build`, `node scripts/smoke-test.mjs` (incluindo Migration 4, perfis, notas isoladas, amizades/bloqueios, DMs e anexos) e verificação visual em Chromium headless (`1366x768` e `390x844`) aprovados. Ainda não testado com chamada LiveKit entre múltiplos dispositivos físicos.

## Deploy da reprodução FxTwitter — 2026-12-17 04:25 BRT

- Publicado `3085852` (`3085852fef58eb8592fdef9d843014a9c5c39dfa`) somente no contêiner `resenhacast`; não havia salas ou peers conectados antes da reinicialização. LiveKit e Caddy do sistema permaneceram ativos.
- Backup recuperável em `/opt/resenhacast-backups/20261217T072457Z-fxtwitter-media-3085852`, com imagem anterior, configuração/código e snapshot completo `data-consistent.tar.gz`; release imutável em `/opt/resenhacast-releases/3085852fef58eb8592fdef9d843014a9c5c39dfa-20261217T072457Z`.
- Imagem testada isoladamente. Após a troca, app ficou `running healthy` e health local/público responderam `{"ok":true,"rooms":0,"peers":0}`. Build de cliente/servidor, smoke test e Range autenticado do vídeo FxTwitter passaram; falta somente a validação visual no navegador de produção.

## Correção de reprodução de vídeos FxTwitter — 2026-12-17

- O player não busca mais o MP4 do post diretamente do navegador: `GET /api/embeds/fxtwitter/:id/media` consulta somente a URL `*.twimg.com` já validada para aquele ID e encaminha `video/mp4` com Range/206. Isso evita a resposta `403` do CDN quando ele recebe o Referer da aplicação, sem habilitar proxy aberto.
- Build de cliente e servidor, smoke test e teste local autenticado para o post `2133370222585225415` aprovados. O teste de mídia retornou `206 Partial Content`, `video/mp4`, `Accept-Ranges: bytes` e os primeiros 1.024 bytes do arquivo.

## Deploy dos embeds ricos — 2026-12-17 04:17 BRT

- Publicado `9450150` (`9450150a3c930f5679f6c095502e7997a3eaefb7`) somente no contêiner `resenhacast`; não havia salas ou peers conectados antes da reinicialização. LiveKit e Caddy do sistema permaneceram ativos.
- Backup recuperável em `/opt/resenhacast-backups/20261217T071632Z-rich-embeds-9450150`, incluindo imagem anterior, configuração/código e snapshot completo `data-consistent.tar.gz`; release imutável em `/opt/resenhacast-releases/9450150a3c930f5679f6c095502e7997a3eaefb7-20261217T071632Z`.
- Imagem validada isoladamente. Após a troca, app ficou `running healthy` e health local/público responderam `{"ok":true,"rooms":0,"peers":0}`. Build de cliente/servidor, smoke test e consulta autenticada local ao post FxTwitter informado passaram; teste visual real em produção continua pendente por ausência local de Playwright.

## Embeds ricos de provedores conhecidos — 2026-12-17

- `LinkEmbeds.tsx` reconhece posts de X/Twitter/FxTwitter/FixupX/VxTwitter, URLs YouTube, mídia direta e Spotify. Cards do YouTube recebem título/autoria; posts sociais mostram autor, texto, contagens e player de vídeo ou imagem quando a fonte fornece mídia.
- `GET /api/embeds/:provider/:id` exige sessão, aceita somente IDs validados de `youtube` e `fxtwitter`, busca endpoints fixos com timeout/cache/limite por usuário e devolve payload reduzido. Não há proxy ou fetch de URLs arbitrárias.
- Build de cliente e servidor, smoke test e chamada local autenticada ao post `2133370222585225415` aprovados; a resposta confirmou autor, texto, thumbnail e URL MP4.

## Deploy das prévias de links — 2026-12-17 03:59 BRT

- Publicado `c398eb2` (`c398eb2758a80f97f39db92b67ebe6bb1eb3991e`) somente no contêiner `resenhacast`. Não havia salas ou peers conectados antes da reinicialização; LiveKit e Caddy do sistema permaneceram ativos.
- Backup recuperável em `/opt/resenhacast-backups/20261217T065923Z-link-embeds-c398eb2`, incluindo imagem anterior, configuração/código e snapshot completo `data-consistent.tar.gz`; release imutável em `/opt/resenhacast-releases/c398eb2758a80f97f39db92b67ebe6bb1eb3991e-20261217T065923Z`.
- Imagem testada isoladamente. Após a troca, app ficou `running healthy` e health local/público responderam `{"ok":true,"rooms":0,"peers":0}`. Build de cliente, build de servidor e smoke test já haviam passado; teste visual com Playwright ficou pendente por indisponibilidade dessa dependência local.

## Prévias seguras de links no chat — 2026-12-17

- [`client/src/LinkEmbeds.tsx`](client/src/LinkEmbeds.tsx) identifica URLs `http`/`https` fora de blocos/códigos inline, limita a três prévias por mensagem e renderiza players do YouTube (`watch`, `youtu.be`, `shorts`, `embed` e `live`) por `youtube-nocookie.com` com carregamento preguiçoso.
- Outros links recebem um cartão clicável com domínio e destino, sem busca de metadados Open Graph no cliente ou servidor; assim uma mensagem privada não gera requisições do backend para hosts arbitrários.
- `ChatPanel` mostra a prévia abaixo do texto e `workspace.css` mantém o player responsivo e os cartões compatíveis com os temas.

## Deploy da correção de microfone e toast — 2026-12-17 03:29 BRT

- Publicado `12b32da` (`12b32da5ba72820be2e2b81d23cf357a0e193931`), somente no container `resenhacast`; havia 1 peer em chamada antes da troca conforme verificação pós-relato do usuário. LiveKit (`StartedAt=2026-10-23T20:49:52`) e Caddy do sistema permaneceram ativos.
- Backup consistente (`data-consistent.tar.gz` com `resenhacast` parado), imagem anterior (`resenhacast:rollback-20261217-micfix-12b32da`) e configuração/código preservados em `/opt/resenhacast-backups/20261217-micfix-12b32da`.
- Release imutável em `/opt/resenhacast-releases/12b32da5ba72820be2e2b81d23cf357a0e193931-20261217-micfix-12b32da`; container `status=running health=healthy`, `https://app.resenhacast.online/health` e `HTTP/2 200` verificados após a publicação.

## Correção de fallback de microfone e toast — 2026-12-17

- [`client/src/livekit.ts`](client/src/livekit.ts): `toggleMic()` agora faz fallback automático para o microfone padrão do sistema se um `micDeviceId` salvo falhar com `OverconstrainedError` ou `NotFoundError`, aquece o `AudioContext` no gesto do usuário (`warmupAudio()` após `stopAll()`), e usa fallback sem `InputGain` caso o processador Web Audio falhe, evitando que a captura trave antes de publicar no LiveKit.
- [`client/src/Workspace.tsx`](client/src/Workspace.tsx): mensagens específicas na entrada em chamada conforme o tipo de falha (`NotFoundError`, `NotReadableError`, `NotAllowedError` ou erro genérico com retry no botão do microfone) e log de diagnóstico no console.
- [`client/src/workspace.css`](client/src/workspace.css): `.rc-toast` centralizado com `margin-inline: auto` sem conflito de `transform` com `rcPopIn`.
- Build de cliente (`tsc && vite build`), build de servidor (`tsc`) e `node scripts/smoke-test.mjs` aprovados.

## Deploy do mascote e logo Rezenhex — 2026-12-17 03:21 BRT

- Publicado `99d513b` (`99d513bdd396ffde2c9d1370e5785f4cebcb7165`), somente no container `resenhacast`; não havia peers conectados no momento da troca. LiveKit (`StartedAt=2026-10-23T20:49:52`) e Caddy do sistema permaneceram ativos.
- Backup consistente (`data-consistent.tar.gz` com `resenhacast` parado), imagem anterior (`resenhacast:rollback-20261217-rezenhex-99d513b`) e configuração/código preservados em `/opt/resenhacast-backups/20261217-rezenhex-99d513b`.
- Release imutável em `/opt/resenhacast-releases/99d513bdd396ffde2c9d1370e5785f4cebcb7165-20261217-rezenhex-99d513b`; imagem compilada com lockfiles e validada isoladamente (`{"ok":true}`); container `status=running health=healthy`, `https://app.resenhacast.online/health` e `HTTP/2 200` verificados após a publicação.

## Mascote e logo vetorizado Rezenhex — 2026-12-17

- Criado [`client/src/Rezenhex.tsx`](client/src/Rezenhex.tsx) com o ícone vetorizado minimalista **`RezenhexLogo`** (bonezinho, olhos expressivos, sorrisão e barbinha) e o componente animado interativo **`RezenhexMascot`** na tela **Início** (flutuação suave, piscada nos olhos, brilho de vidro fumê e clique com balão de falas e efeito sonoro).
- `RezenhexLogo` adotado como marca oficial na tela de login/cadastro, loading, rail esquerdo, barra lateral, cabeçalho **Início** e favicon SVG em [`client/index.html`](client/index.html), respeitando todas as skins (`Padrão (Slate)`, `Toxic 2000`, `Luminous Violet`, `Claro` e `Alto contraste`) e `prefers-reduced-motion`.
- Build de cliente (`tsc && vite build`), build de servidor (`tsc`), `node scripts/smoke-test.mjs` e inspeção visual em navegador local (`http://127.0.0.1:3100`, login e Home Hub nas skins Slate e Toxic 2000) aprovados.

## Deploy do revamp estrutural — 2026-12-17 01:23 BRT

- Publicado `ecf60bb` (`ecf60bb145a7b49a6086a6380b262165a8b3d670`), somente no container `resenhacast`; não havia peers conectados no momento da troca. LiveKit (`StartedAt=2026-10-23T20:49:52`) e Caddy do sistema permaneceram ativos.
- Backup consistente (`data-consistent.tar.gz` com `resenhacast` parado), imagem anterior (`resenhacast:rollback-20261217-revamp-ecf60bb`) e configuração/código preservados em `/opt/resenhacast-backups/20261217-revamp-ecf60bb`.
- Release imutável em `/opt/resenhacast-releases/ecf60bb145a7b49a6086a6380b262165a8b3d670-20261217-revamp-ecf60bb`; imagem compilada com lockfiles e validada isoladamente (`{"ok":true}`); container `status=running health=healthy`, `https://app.resenhacast.online/health` e `HTTP/2 200` verificados após a publicação. Não houve teste com hardware/contas reais de produção nesta etapa.

## Revamp estrutural (Backend granular + CallStage + Chat modular) — 2026-12-17

- **Migration 3 no SQLite (`PRAGMA user_version = 3`)**: campos `bio` e `custom_status` em `users`; coluna `reply_to_id` em `messages` (com índice e cascade/SET NULL seguro); tabela `message_reactions` com chave composta `(message_id, user_id, emoji)`.
- **Backend & WebSocket granulares (`server/src/community.ts`)**: hidratação de respostas e reações em mensagens/anexos, toggle `POST /messages/:id/reactions`, eventos `message:react` e `typing:start`, CRUD completo de categorias (`PATCH`/`DELETE /categories/:id`), gestão/revogação de convites, remoção/saída de membros (`DELETE /servers/:id/members/:userId`) e payloads granulares para atualização em memória no cliente sem refetch integral de `/servers/:id`.
- **Palco de chamada (`client/src/CallStage.tsx`)**: unificação da barra de controles, correção do toggle de tela cheia (sincronizado com `fullscreenchange` + fallback CSS `is-fullscreen` que permite entrar e sair pelo próprio botão ou `Esc`), **Modo Teatro** (recolher/expandir faixa de participantes), **Mini janela (PiP)**, volume inline na transmissão em foco e grade adaptativa (`single-tile` / `two-tiles`).
- **Chat modular e perfis (`client/src/ChatPanel.tsx`, `Workspace.tsx`)**: Markdown-lite (`**negrito**`, `*itálico*`, `` `código` ``, blocos e links seguros), barra e citação de resposta clicável (`Responder`), reações rápidas e picker em mensagens, indicador ao vivo de digitação, botão `Novas mensagens ↓`, badges de não lidas na barra lateral e modal interativo de cartão de perfil ao clicar em membros/autores (incluindo volume individual e ação de expulsar para owner).
- **Validação local**: `tsc && vite build`, `tsc` (servidor), `node scripts/smoke-test.mjs` (incluindo migration 3, replies, reactions e category rename/delete) e verificação ponta a ponta em navegador local com LiveKit dev aprovados (sem teste multi-usuário em hardware/WAN nesta etapa).

## Sons customizados de interface e chamada — 2026-12-17

- Adicionado `client/src/sounds.ts`, sintetizador próprio via Web Audio API com timbres suaves de marimba/cristal (sem arquivos externos e sem ruídos estridentes) para: entrada/saída na chamada, entrada/saída de outros participantes, mutar/desmutar microfone, ensurdecer/reativar áudio, câmera ligada/desligada, início/fim de compartilhamento de tela, mensagem recebida, reação em chamada e sintonia do Radinho.
- Configurações → Voz e vídeo agora inclui o toggle **Sons da interface**, slider **Volume dos sons** e botão **Testar sons da call** (preferências persistidas em `resenhacast:voice-prefs`), respeitando `deafened` e cooldown para evitar repetições incômodas.
- Build do cliente (`tsc && vite build`), build do servidor (`tsc`) e `node scripts/smoke-test.mjs` aprovados.

## Deploy do redesign Smoked-Glass Slate, skins e Radinho — 2026-12-17 00:43 BRT

- Publicado `4ca70e7` (`4ca70e7ed8f3fa1c1dd171ccaba46cd383c4d6b2`), somente no container `resenhacast`; não havia peers conectados no momento da troca. LiveKit e Caddy do sistema permaneceram ativos.
- Backup consistente (`data-consistent.tar.gz` com `resenhacast` parado), imagem anterior (`resenhacast:rollback-20261217-smoked-glass-4ca70e7`) e configuração/código preservados em `/opt/resenhacast-backups/20261217-smoked-glass-4ca70e7`.
- Release imutável em `/opt/resenhacast-releases/4ca70e7ed8f3fa1c1dd171ccaba46cd383c4d6b2-20261217-smoked-glass-4ca70e7`; imagem compilada com lockfiles e validada isoladamente; container `healthy` e `https://app.resenhacast.online/health` + `HTTP/2 200` verificados após a publicação. Não houve teste com hardware/contas reais de produção nesta etapa.

## Redesign Y2K Smoked-Glass Slate, skins e paridade Salinha — 2026-12-17

- Interface redesenhada com **cards flutuantes em vidro fumê 3D**, bordas especulares, botões táteis luminosos e transições suaves. Tema padrão em **Slate Charcoal + Ice-Blue Chrome** (`dark`), mantendo **Toxic 2000** (preto & verde neon), **Luminous Violet**, **Claro** e **Alto contraste** selecionáveis pelo menu rápido no cabeçalho ou em Configurações → Aparência.
- Hub **Início** com saudação, listagem de membros online nos servidores carregados e cartões de servidores com contagem/avatares ao vivo na voz.
- Sidebar com categorias recolhíveis, contagem de participantes nos canais de voz e dock no canto inferior esquerdo com timer da chamada, controles de câmera, **Transmitir**, **Radinho**, reações rápidas, microfone, ensurdecer e perfil.
- **Studio Lounge** interativo para chamadas sem vídeo/tela ativa, com participantes conectados, anel de fala e card player do **Radinho** com disco holográfico animado.
- **Radinho** com busca HTTPS na API Radio Browser, estações curadas, favoritos locais, arquivos de áudio do computador e modo individual (`Só pra mim`) ou sincronizado no canal de voz (`Pra sala toda`, eventos WS `radio:set` / `radio:update`).
- Menu popover **Transmitir** (`Só o som`, `720p`, `1080p`, `Personalizado` com `480p`/`720p`/`1080p`/`1440p`/`Nativa`, `30`/`60 fps`, foco `Automático`/`Jogar`/`Assistir` e toggle `Som da tela`), preservando `systemAudio: 'exclude'` e áudio restrito a `browser`/`window`.
- Palco de chamada com clique para focar/maximizar tile, halo ambiente, tira recolhível de miniaturas, proteção de prévia da própria tela (`Sua tela está no ar` + `Ver prévia`), drawer lateral **Chat** na chamada, busca de mensagens e modal de confirmação de mídia (`Mandar essa imagem?`).
- Build de cliente (`tsc && vite build`), build de servidor (`tsc`), `node scripts/smoke-test.mjs` e inspeção visual/funcional em navegador contra servidor local + LiveKit dev aprovados (sem teste multi-usuário em hardware real/WAN nesta etapa).

## Deploy de áudio exclusivo da janela — 2026-12-10 21:31 BRT

- Publicado `6122f30`, somente no container `resenhacast`; havia seis peers antes da troca e seis voltaram a ser registrados após o serviço retornar. LiveKit e Caddy do sistema permaneceram ativos.
- Backup recuperável de imagem, configuração/código e snapshot consistente de `data` em `/opt/resenhacast-backups/20261210-window-audio-6122f30`.
- Imagem compilada com lockfiles e validada isoladamente; container healthy e health público OK após a troca. Não houve teste de hardware ou contas reais de produção.

## Áudio exclusivo da janela compartilhada — 2026-12-10

- Janelas de jogos e aplicativos podem publicar sua própria faixa de áudio quando o navegador/Windows a disponibilizar; tela inteira continua sem áudio global.
- O app aceita áudio apenas de superfícies `browser` ou `window`; monitor e origem desconhecida continuam bloqueados antes da publicação no LiveKit.
- O teste sintético passa a simular uma janela com áudio isolado e confirma que o seletor pede `windowAudio: "window"` e mantém `systemAudio: "exclude"`.
- Build do cliente, build do servidor e smoke test aprovados. O teste de dois navegadores não pôde ser iniciado nesta sessão porque o Playwright não está instalado no ambiente atual.

## Deploy do menu da call e qualidade — 2026-12-10 21:22 BRT

- Publicado `865b70c`, somente no container `resenhacast`; sete peers foram desconectados conforme autorização do usuário. LiveKit e Caddy do sistema permaneceram ativos.
- Backup recuperável de imagem, configuração/código e snapshot consistente de `data` em `/opt/resenhacast-backups/20261210-call-menu-865b70c`.
- Imagem compilada com lockfiles e validada isoladamente; container healthy e health público OK após a troca. Não houve teste de hardware ou contas reais de produção.

## Menu flutuante de call e qualidade — 2026-12-10

- Os controles de layout foram removidos do topo da chamada e migrados para o menu de três pontos da barra flutuante.
- O mesmo menu oferece 720p ou 1080p, em 30 ou 60 fps, para a próxima tela compartilhada. Preferências antigas de 480p/720p/1080p são migradas para a variante de 30 fps mais próxima.
- Build do cliente, build do servidor e smoke test aprovados. O teste de mídia sintética seleciona 1080p/60 fps e verifica as constraints de captura, mas não pôde ser executado nesta sessão porque o Playwright não está instalado no ambiente atual.

## Deploy de áudio exclusivo de abas — 2026-12-10 21:10 BRT

- Publicado `f714320`, somente no container `resenhacast`; seis peers foram desconectados conforme autorização do usuário. LiveKit e Caddy do sistema permaneceram ativos.
- A imagem anterior, configuração/código e snapshot consistente de `data` foram preservados em `/opt/resenhacast-backups/20261210-tab-audio-f714320`.
- A imagem compilou com lockfiles e passou pelo healthcheck isolado. Após a troca, Docker ficou healthy e health público respondeu OK. Não houve teste com hardware ou contas reais de produção.

## Áudio exclusivo de abas compartilhadas — 2026-12-10

- A captura deixa de oferecer áudio do sistema e de janelas ao seletor do navegador.
- Como proteção adicional, uma faixa de áudio só é publicada se a fonte escolhida informar que é uma aba do navegador; qualquer áudio de tela inteira, janela ou superfície desconhecida é encerrado antes de chegar ao LiveKit.
- Ao compartilhar tela/janela, o app informa que elas seguem sem áudio e orienta a escolha de uma aba com “Compartilhar áudio da aba”. O teste de mídia sintética agora verifica as duas restrições do seletor.

## Deploy dos controles flutuantes da call — 2026-09-21 13:22 UTC

- Publicado `eca2e0c`, somente no container `resenhacast`. LiveKit e Caddy do sistema permaneceram ativos.
- Backup recuperável da imagem anterior, configuração/código e snapshot consistente de `data` guardados em `/opt/resenhacast-backups/20260921-call-controls-eca2e0c`.
- Imagem compilada com lockfiles e validada isoladamente; container healthy e health público OK após a troca. Sem teste com hardware, rede externa ou contas reais de produção.

## Controles flutuantes da call — 2026-09-21

- Os controles principais permanecem flutuando sobre a área central enquanto a pessoa está na call, inclusive ao navegar para o chat.
- A ação de esconder recolhe a barra para baixo com animação e mantém uma aba acessível para exibi-la novamente. Sair da chamada restaura o estado aberto para a próxima entrada.
- Build do cliente e smoke test do servidor aprovados. O teste de navegador inclui o cenário de recolher e reabrir durante uma call sintética, mas não pôde ser executado nesta sessão porque o módulo Playwright não está instalado no ambiente atual.

## Deploy de áudio e layouts de call — 2026-09-21 02:29 UTC

- Publicado `1ba8679`, somente no container `resenhacast`. LiveKit manteve o processo iniciado em 21/08 e o Caddy do sistema permaneceu ativo.
- Antes da troca, a imagem anterior foi preservada como `resenhacast:rollback-20260921-audio-layout-1ba8679`; código/configuração e um snapshot consistente de `data` foram guardados em `/opt/resenhacast-backups/20260921-audio-layout-1ba8679`.
- A imagem compilou com os lockfiles e passou por healthcheck isolado antes da publicação. Após a troca, Docker ficou healthy e HTML/JS/CSS públicos responderam 200. Não houve teste com hardware, rede externa ou contas reais de produção.

## Correção de áudio e layouts de call — 2026-09-21

- Processamento de ruído/eco/ganho limitado explicitamente ao microfone. Áudio de sistema/tela solicita constraints sem esses filtros e mantém reprodução local; não há controle de mixer/ducking/volume global do PC.
- Participantes ficam em ordem alfabética fixa; fala somente mostra indicador visual.
- Adicionados layouts manuais de câmeras, telas, misto, destaque de tela, destaque de câmera e participantes; várias telas aparecem simultaneamente.
- Build e dois peers LiveKit sintéticos aprovados com duas telas/áudio, layouts e ordem estável. Sem teste em hardware/rede externa.

## Deploy emojis/anexos — 2026-09-21 01:41 UTC

- Publicado `91239e3`, com autorização para interromper seis peers. Somente app substituído; SFU/proxy preservados.
- Imagem testada isoladamente; backup consistente do diretório de dados com app parado e imagem anterior guardada em `/opt/resenhacast-backups/20260921-attachments-91239e3`.
- Docker healthy, HTTPS/arquivos JS/CSS respondendo, schema 2 com integridade OK e diretório de uploads persistente. Sem teste com contas reais.

## Emojis e anexos — 2026-09-21 (local, não publicado)

- Seletor de emojis Unicode por categoria, mantendo o visual nativo do sistema e inserção na posição do cursor.
- Anexos com legenda, seleção/colar/arrastar, prévia, imagens/GIFs, player vídeo/áudio e download de demais arquivos. Um arquivo por mensagem, até 25 MiB.
- Migration 2 preserva histórico e adiciona metadados; arquivos privados no volume ao lado do banco, com autorização, limites e exclusão vinculada à mensagem/canal.
- Sem integração Tenor ou provedor substituto, conforme escolha do usuário. Backup/rollback atualizado para incluir arquivos e compatibilidade de schema.
- Builds e smoke test aprovados (autorização dos anexos, Range, limite, SVG como download e limpeza). Dois contextos Edge aprovaram seletor de emoji, GIF recebido em tempo real, reprodução de WebM enviado e quatro resoluções. Sem novo deploy ou teste de chamada nesta alteração.

## Deploy de comunidades — 2026-09-20 04:07 UTC

- Publicado `47ec310bc03255f365dbc3efb1dc6558a9b01e4b`, somente serviço resenhacast. LiveKit e Caddy do sistema não foram reiniciados.
- Imagem Docker construída com lockfiles; teste isolado de inicialização aprovado; aplicação healthy e HTTPS/API respondendo. Volume SQLite confirmado e backup online pós-deploy realizado.
- Backup anterior: `/opt/resenhacast-backups/20260920-communities-47ec310`, com imagem, configurações e registro de rollback.
- Audit do backend: zero alertas. Ferramentas de build frontend Vite/esbuild têm dois alertas (moderado/alto); não integram o runtime final. Atualização de tooling fica pendente; não expor dev server publicamente.
- Mídia com hardware real e rede externa ainda precisa de validação manual; não foi criado usuário real como teste.

## Comunidades privadas — 2026-09-20 (local, não publicado)

- Contas com scrypt, sessões HttpOnly persistentes, username/email únicos, perfil/avatar e logout; sem serviço externo de auth.
- SQLite com migration inicial, backup online e volume persistente preparado no Compose.
- Backup online validado com leitura da cópia, integridade SQLite e conferência de contas/mensagens; configuração legada exige sessão autenticada.
- Servidores privados, owner/member, categorias, canais de texto/voz, convites de sete dias e autorização por membership no backend.
- Chat WebSocket com histórico paginado, edição/exclusão pelo autor e presença; sem polling.
- Layout compacto próprio em quatro colunas; chamada independente do chat, AO VIVO clicável, vídeo principal/tiles, fullscreen, volumes separados e reações.
- LiveKit/controles existentes preservados; detecção de fala do SFU, deafen, dispositivos, ganho de entrada e processamento nativo de ruído/eco/ganho automático. Vídeo remoto conectado ao SDK via attach/detach para adaptação/visibilidade.
- Builds e integração backend aprovados. Teste Edge com duas contas aprovou cadastro, servidor, canal, convite, realtime, reload e quatro resoluções. LiveKit 1.13.5 local aprovou dois peers, voz/câmera sintéticas, screen share sintético com frames contínuos, deafen e navegação no chat sem desconectar.
- Limites da validação: não houve teste humano com hardware/WAN, seletor nativo de screen share, Docker final ou deploy. Nenhum serviço da VPS foi alterado.

## v0.1.1 — preparação local e documentação — 2026-09-19

- Documentação interna refeita a partir de leitura do código e inspeção SSH: arquitetura, protocolo, desenvolvimento, estado atual, operação, Git, deploy e rollback.
- `AGENTS.md` define leitura prévia obrigatória e manutenção desse contexto nas próximas tarefas.
- Guias antigos preservados em `docs/legacy`; link de compatibilidade `DEPLOY-VPS.md` mantido para mensagens do app.
- Git remoto privado criado na VPS e conectado à cópia local; sem hook de deploy.
- Lockfiles npm adicionados para cliente e servidor; Dockerfile passa a usar `npm ci`.
- Exemplos sanitizados de LiveKit/Caddy e manifesto app-only para releases sem gerenciar serviços compartilhados.
- Smoke test local de HTTP/WebSocket adicionado e aprovado: HTML/health, criação/entrada em sala, chat, transferência de host, senha incorreta/correta de sala pública e encerramento.
- Builds do cliente (`tsc && vite build`, Vite 5.4.21) e servidor (`tsc`) aprovados. Vite avisou sobre bundle JS de 771,38 kB minificado (213,13 kB gzip); otimização de chunks fica para trabalho futuro.
- SHA256 do servidor compilado localmente coincide com `/app/dist/index.js` da imagem em produção. Isso comprova correspondência desse arquivo, não da árvore inteira de dependências/frontend.
- Docker não está disponível neste PC; build da imagem, execução do novo fluxo de deploy/rollback e teste audiovisual real não foram realizados.
- `npm ci` aprovado em ambos os projetos; manifesto app-only validado com `docker compose config --quiet` na VPS, sem subir serviços.
- Integridade SHA256 aprovada para os 21 arquivos originais de cliente/servidor; 18 links da documentação atual conferidos. Arquivos versionados conferidos para exclusão de segredos/certificados/dependências.
- Nenhuma alteração funcional nos fontes da aplicação; nenhum deploy/reinício de produção.

## v0.1.0-import — recuperação — 2026-09-19

- Snapshot importado de `/opt/resenhacast` para `F:\resnehudo`, commit `d9c3419`.
- Segredos reais, certificados e dependências excluídos da importação/versionamento.
- Esta tag não recupera histórico anterior nem comprova equivalência da imagem antiga.
