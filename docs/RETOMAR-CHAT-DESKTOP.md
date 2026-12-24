## Atualização de 24/12/2026 — Multistream, AO VIVO, PiP interno, Cineminha e Magnet Links

Implementado localmente (não publicado em produção):
- Assinatura seletiva real no LiveKit (`autoSubscribe: false` para `ScreenShare`/`ScreenShareAudio`), participação voluntária (`watchedStreams`), grade multistream e destaque sem fechar outras lives.
- `LiveBadge` (`AO VIVO` com pop-up hover/clique/toque e miniatura estática atualizada a cada 120s), `ViewerBadge` (contador e lista em tempo real), sons `viewerJoin`/`viewerLeave` exclusivos do responsável (toggle em Configurações → Notificações e Sons).
- PiP interno arrastável/redimensionável/ocultável em `client/src/StreamPip.tsx`.
- Cineminha independente com slider de volume vertical expansível na barra de reprodução sincronizado com o painel lateral e PiP, além de suporte estruturado a Magnet Links (`server/src/cinemaMagnet.ts` + `docs/MAGNET-LINKS.md`) com carregamento dinâmico opcional de `webtorrent`.
- Alterações prévias em `client/src/screenPerformance.ts` e `scripts/media-unit-test.cjs` foram preservadas intactas.

# Retomada do ResenhaCast — chat e transmissão

Versão publicada em 21/12/2026. Consulte ESTADO-ATUAL.md para dados do deploy. Base dos testes 40f9c42, versão final 0957978. As rodadas intermediárias abaixo são históricas.

## Resultado final da revisão 0957978

- 18 mil eventos únicos recebidos, sem erros (1080-60-1797878373649.json). No pico de mil mensagens/s, interface de 8,37 para 132,84 rAF/s, digitação mediana de 317,27 para 32,06 ms e p95 de 593,80 para 44,88 ms. CPU média de 21,44% para 11,69%, memória privada de 1322,18 para 896,17 MiB. Sem perda de foco, teclas ou pacotes de voz nessa rodada.
- A live teve zero congelamentos registrados contra cinco antes, mas a média no pico caiu de 42,74 para 31,87 FPS. Largura final de 1280 contra 1532. Em teste separado com CPU carregada (busy-1797878597284.txt), média de 28,45 para 32,85 FPS, intervalo máximo de 660 para 125,4 ms e zero pausas acima de 250 ms contra duas antes. Minimizado, 36,55 FPS contra 46,78. Recuperação de 24,93 para 30,74 FPS.
- API local de 16 contas (1080-60-1797878622944.json), 880/880 entregues. Na rajada, UI de 107,93 para 136,39 rAF/s, p95 de 190,49 para 43,39 ms e vídeo de 30 para 31,31 FPS. Sem refoco ou congelamento.
- Próxima investigação sugerida se houver novo pedido de desempenho. Comparar controle de taxa H.264 por hardware com software na mesma resolução. Há amostras locais de 47 a 48 FPS de entrada com 30 a 31 codificados e fila zerada. Confirmar com jogo real e GPUs diferentes antes de generalizar. Não houve medição física de latência nem teste de webcam física.

## Antes de retomar

Seguir AGENTS.md e as duas cópias de resenhacast-release-sync, reler os documentos obrigatórios, buscar refs, conferir status, versões e releases. Ver git diff e git status --short, inclusive arquivos novos. Não publicar sem novo pedido.

## Implementado e testado localmente

- client/src/chatTimeline.ts e Workspace.tsx separam o histórico da chamada. Lotes de 16/85 ms com limite de fila, ordenação, deduplicação, envio próprio imediato, tratamento de edição, reação, remoção e troca de conversa.
- ChatPanel.tsx mantém o final ancorado, conserva foco e leitura, monta só a cauda em rajadas, restaura o histórico na navegação ou após 300 ms. NearbyMedia.tsx aguarda 320 ms de proximidade antes de iniciar players/GIFs. LinkEmbeds.tsx evita interpretar texto simples como URL.
- livekit.ts e screenPerformance.ts usam margem de captura de 68 Hz no desktop em fluidez a 60, envio limitado a 60. Custo real de codificação por intervalo, sem alternar resolução só por aviso de banda. Mantidas proteções de CPU/GPU, fila e perdas. Sem alteração de prioridade global.
- Passaram builds de cliente e servidor, smoke-test, media-unit-test, chat-timeline-test, chat-scroll-test normal e CHAT_LOAD=1, incluindo expansão durante a rajada. O teste de mídia utilizou Electron e Edge locais.

## Rodada intermediária do chat

Arquivos em .local/stress-desktop/ ignorados pelo Git. Antes 1080-60-1797858916794.json. Depois 1080-60-1797860484636.json. Mesmo bench.cjs, perfil padrão automático, 18.000 eventos únicos recebidos em cada execução, 4.500 GIFs, 4.500 embeds e 9.000 textos em 42 segundos. Chamada LiveKit local, voz sintética, captura nativa de janela animada e receptor Edge, preset 1080p60. Mensagens injetadas por WebSocket de teste, mídia local, sem tráfego de produção. rAF mede a UI, digitação automatizada até o próximo quadro, não mede input lag do LoL.

| msgs/s | UI antes → depois (rAF/s) | digitação mediana (ms) | p95 (ms) | vídeo recebido (FPS) |
|---|---|---|---|---|
| 50 | 48,03 → 121,70 | 88,53 → 16,72 | 177,42 → 70,27 | 28,26 → 45,49 |
| 150 | 15,45 → 138,30 | 208,75 → 15,06 | 348,33 → 33,65 | 42,17 → 46,33 |
| 500 | 11,23 → 135,88 | 226,76 → 20,83 | 366,81 → 35,60 | 41,62 → 46,34 |
| 1000 | 8,37 → 122,34 | 317,27 → 36,43 | 593,80 → 59,95 | 42,74 → 44,48 |

No pico, CPU média do app 21,44% → 17,60%, memória privada média 1322,18 → 841,60 MiB. Resolução final nessa fase 1532x824 → 1920x1032. Congelamentos totais 5 → 2 (1,885 s → 0,481 s, incluindo aquecimento). Zero teclas perdidas ou refocos após a mudança, distância do fim zero nas amostras. Último lote pendente no corte 17900, fim da recuperação 18000, 120 linhas recentes, 2 frames e 3 GIFs carregados. A economia vem de não iniciar mídia que já saiu de vista. Não se renderizam 18 mil players. Voz detectada em todas as fases finais, sem pacotes perdidos, porém 961 amostras compensadas contra 520 antes. Não prometer 60 FPS, voz perfeita ou ganho universal.

Rodadas intermediárias 1080-60-1797859854803.json (chat rápido, vídeo 32 FPS) e 1080-60-1797860326463.json (mudava resolução, medidor RMS silencioso apesar de pacotes, inconclusivo para áudio). Sondas locais separadas em probe.cjs e probe.ps1, sem alterar o teste original. H264 via OpenH264 software e VP8 apresentaram casos de 32 FPS já na captura. Ajuste final testado com OpenH264.

## Reprodução local com o ambiente de teste original

3. Para repetir localmente, em PowerShell novo por execução na raiz (dependências locais e LiveKit já disponíveis aqui), executar os comandos abaixo. Não compartilhar perfis, banco de teste ou logs privados.

~~~powershell
npm --prefix client run build
npm --prefix server run build
node scripts/smoke-test.mjs
node scripts/media-unit-test.cjs
node scripts/chat-timeline-test.cjs
$env:PLAYWRIGHT_MODULE="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright"
node scripts/chat-scroll-test.cjs
$env:CHAT_LOAD=1
node scripts/chat-scroll-test.cjs
$env:HIGH=1
$env:INSANE=1
& .local/stress-desktop/run.ps1
~~~

Para a contraprova de 880 usar apenas HIGH=1, sem INSANE. Para 720p30 sem ambos. O script encerra a sessão do PowerShell ao concluir. Preservar os JSON de referência.

## Atualização de retomada

CHANGELOG.md e docs/DESENVOLVIMENTO.md já atualizados. Contraprova iniciada em 1080-60-1797860588807.json. Atenção para ui.original=false e 3 refocos na fase text pela API. O ganho e o foco estável nas 18 mil mensagens estão comprovados naquela rodada, mas o foco ainda pode escapar com a API ou interação externa. Investigar ui.focusLog e o que desmontou o compositor, sem atribuir causa antes de reproduzir. Conferir também amostras compensadas de voz.
Contraprova concluída. 880/880 recebidas sem erro. Na rajada pela API a UI passou de 107,93 para 125,14 rAF/s e a digitação p95 de 190,49 para 118,39 ms. Vídeo 34,45 FPS com duas pausas somando 0,766 s e 30,37 FPS na recuperação. Investigar também essa queda. git diff --check passou. Sem testes em execução.

## Atualização de 21/12/2026 — publicação solicitada

O código final inclui também o ajuste de dimensões e cadência do emissor e mantém a edição durante o envio.

No teste local com dois clientes e janela sintética, o emissor recorria à CPU durante a captura. A mudança do caminho de captura permitiu usar MediaFoundationVideoEncodeAccelerator. Sob carga com nove workers, na fase de CPU do teste busy em 1080p60, o receptor passou de 28,45 para 36,70 FPS. Maior intervalo entre quadros de 660 para 118 ms, com duas pausas acima de 250 ms antes e zero depois. Referências locais busy-1797877220581.txt e busy-1797878011264.txt. Na calibração de 720p30 o receptor passou de 21,23 para 29,74 FPS ao solicitar 34 na captura e limitar a saída a 30. O ajuste final preserva dimensões pares também em 1280x688 sob carga. Os resultados variam por máquina. Não foi medido o tempo de resposta de um jogo real.
