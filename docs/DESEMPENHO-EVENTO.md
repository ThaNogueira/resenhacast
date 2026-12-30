# Desempenho do chat e do compartilhamento no Windows

Teste local de 29/12/2026. Base `50939ce` (aplicação publicada em `ccd0624`, Desktop 1.0.52). A variante de 5,2 Mbps foi publicada no Small Update 1.0.53. [Dados por etapa](desempenho-evento.csv).

## Resultado

A configuração de 5,2 Mbps reduziu a CPU média do Electron em 1,89 ponto percentual (14% em termos relativos) e a espera média dos pacotes durante as rajadas. A memória ficou praticamente igual. A live ainda não sustentou 60 FPS. A queda de resolução no modo Fluidez permite manter a chamada ativa sob pressão, mas pode deixar texto e detalhes finos menos legíveis.

| Indicador | Base 9 Mbps | Nova 5,2 Mbps | Experimento 6,8 Mbps |
| --- | ---: | ---: | ---: |
| Eventos recebidos por rodada | 18.000 | 18.000 | 18.000 |
| CPU média do Electron durante rajadas | 13,32% | 11,43% | 10,82% |
| Memória privada média durante rajadas, MiB | 990,68 | 989,08 | 987,18 |
| Ciclos de desenho da UI por segundo durante rajadas | 55,50 | 55,27 | 48,90 |
| FPS médios no receptor durante rajadas | 33,35 | 30,47 | 30,93 |
| Saída média observada durante rajadas, Mbps | 8,88 | 5,32 | 7,08 |
| Espera média na fila local durante rajadas, ms | 44,46 | 0,99 | 13,25 |
| Digitação p95 no pico de 1.000 eventos/s, ms | 145,44 | 139,34 | 264,33 |
| FPS no receptor no pico | 34,40 | 33,37 | 30,54 |
| FPS no receptor com o emissor minimizado | 28,04 | 26,45 | 32,51 |
| Congelamentos reportados em todas as etapas | 2 | 0 | 1 |
| Pacotes de voz perdidos em todas as etapas | 0 | 0 | 0 |

Os dois congelamentos da base ocorreram no controle e na restauração. Nenhuma das três rodadas registrou congelamentos durante as rajadas. A voz teve amostras reconstruídas pelo receptor, inclusive 3.088 na recuperação da rodada de 5,2 Mbps. O teste não avalia qualidade auditiva. A fila mede tempo local até envio e não latência do jogo. A taxa solicitada ao codificador pode ser excedida em intervalos de medição.

Mantivemos 5,2 Mbps pela fila menor e pela resposta ao digitar no pico. A rodada de 6,8 terminou as quatro rajadas em 720p. A de 5,2 terminou duas em 1080p e duas em 720p. A base terminou as quatro em 1080p. Uma rodada por cenário, sem controle da carga externa, não estabelece causalidade nem garante o mesmo resultado em outro PC.

## Método e retomada

- Ryzen 5 5600X, RTX 2070, Electron 33.4.11, LiveKit local, voz sintética e Edge como segundo cliente. Aplicativo sem foco e janela sintética de 1920 × 1080 no segundo monitor. Perfil padrão, Fluidez, 1080p60. Áudio da janela desativado. Nenhuma captura do jogo ou do microfone. Aceleração H.264 confirmada por MediaFoundationVideoEncodeAccelerator e powerEfficientEncoder. O perfil negociado foi 42001f. A consulta a High não força esse perfil na sessão.
- Aquecimento de 8 s, controle de 8 s, rajadas de 50, 150, 500 e 1.000 eventos/s por 10, 10, 12 e 10 s. Recuperação de 10 s, janela minimizada por 10 s e restaurada por 6 s. Eventos sintéticos por WebSocket no cliente, com 9.000 textos, 4.500 links GIF e 4.500 links de embed. Apenas parte das mídias visíveis carregou, servida localmente. O teste não mede a capacidade de gravação do servidor.
- Médias das quatro rajadas ponderadas pela duração. Fila calculada pela variação de totalPacketSendDelay dividida pelos pacotes enviados. A digitação mede a inserção automatizada até o próximo quadro. A memória e CPU usam os processos do aplicativo Electron, sem o Edge, a janela geradora e o servidor. Não houve medição isolada de uso de GPU nem de latência física do mouse.
- O roteiro local ignorado pelo Git fica em `.local/perf52/fps.ps1`, com relatórios `before-1080-60-1798594583432.json`, `after-1080-60-1798594749308.json` e `mid-1080-60-1798594926562.json`. Requer os builds da base em `.local/perf52`, o LiveKit local e as portas 3100 e 7880 livres. Use `$env:VARIANT='after'` para a compilação atual ou `'before'` para a base e execute `& .local/perf52/fps.ps1` na raiz. O teste exige o segundo monitor à direita. A variante mid foi um build temporário de 6,8 Mbps. O nome da variante por si só não muda a taxa.
- Em 6,8 Mbps foi registrado também o contador de entrada do WebRTC. A 150 eventos/s, chegaram 32,36 FPS ao emissor e o receptor exibiu 32,16. A 1.000 eventos/s, foram 32,29 e 30,54. Investigar separadamente a cadência do gerador, do compositor do Windows e da captura nativa antes de aumentar novamente o bitrate. Comparar com jogo real e outro PC receptor quando houver uma sessão dedicada a isso.

## Verificações

Builds de cliente e servidor, smoke-test, media-unit, desktop-screen, desktop-audio, voice-clock, chat-timeline, stream-state, discord-presence, cinema-metadata e desktop-cosmetics. O teste de cosméticos exercita 48 linhas repetidas, interação por ponteiro e foco, pausa e retorno. O teste de captura em Electron usa uma cena sintética 720p60. Medições anteriores ao deploy.
