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

## Chat em segundo plano

Experimento local posterior ao Small Update 1.0.53. A referência é uma nova execução do código publicado em 76636fa, com o mesmo teste e a mesma instrumentação da variante local. Uma rodada por configuração no segundo monitor, com dois clientes no mesmo PC, live sintética, chat da chamada aberto e digitação automatizada. Não houve mudança no codec, no bitrate ou no preset entre essas duas rodadas.

Cada rodada recebeu 18.000 eventos distintos por WebSocket, em grupos a cada 100 ms. Foram 9.000 textos, 4.500 links de GIF e 4.500 links de vídeo com respostas locais. Só as mídias que ficam próximas à área visível por tempo suficiente iniciam o carregamento. A medição cobre o cliente e exclui o custo de gravação dessas mensagens no servidor.

| Durante as quatro rajadas | 1.0.53 | Local |
| --- | ---: | ---: |
| CPU média do Electron | 12,68% | 9,65% |
| CPU dos renderizadores | 8,03% | 5,28% |
| Memória privada média | 860,32 MiB | 811,94 MiB |
| Tempo acumulado de layout | 7,22 s | 2,11 s |
| Tempo acumulado de recálculo de estilos | 5,24 s | 1,53 s |
| Ciclos de desenho da interface por segundo | 59,06 | 83,91 |
| FPS de captura | 42,19 | 41,44 |
| FPS codificados | 30,81 | 31,18 |
| FPS exibidos pelo receptor | 30,86 | 31,17 |

Médias ponderadas pelo tempo medido de cada etapa. A CPU do Electron caiu 3,03 pontos percentuais, cerca de 24% em termos relativos. Sem tráfego, com a live e o chat abertos, foi de 6,38% para 6,46%. Minimizado, de 5,19% para 5,28%. Não há evidência de ganho em repouso.

| Eventos/s | Duração alvo | CPU anterior → local | Digitação p95 anterior → local |
| ---: | ---: | ---: | ---: |
| 50 | 10 s | 12,90% → 8,16% | 387 → 45 ms |
| 150 | 10 s | 11,30% → 8,75% | 96 → 51 ms |
| 500 | 12 s | 12,45% → 10,07% | 135 → 69 ms |
| 1.000 | 10 s | 14,09% → 11,54% | 213 → 218 ms |

A digitação inclui a automação e a espera pelo próximo quadro. Não houve teclas perdidas, troca do campo de texto, perda de pacotes de voz ou congelamentos registrados nas duas rodadas. O histórico terminou na mensagem 18.000, sem deslocamento do fim. O receptor reconstruiu algumas amostras de áudio fora das rajadas. A qualidade auditiva e o atraso do jogo não foram medidos.

O limite antigo considerava só a quantidade de mensagens em cada lote. Cinco mensagens a cada 100 ms escapavam do modo de rajada. Agora a detecção acumula dez mensagens em uma janela de 280 ms. A entrega visual em rajadas usa um temporizador de 85 ms em foco, 180 ms sem foco ou 240 ms com a janela oculta. Uma mensagem após o repouso volta a 16 ms. A fila continua limitada a 512 itens e eventos imediatos drenam a fila. Para os itens efetivamente montados, a 150 eventos/s o p95 entre chegada e montagem subiu de 140 para 203 ms. O agrupamento troca parte da rapidez de exibição em segundo plano por menos trabalho de renderização.

Retomar pelo pico de 1.000 eventos/s e separar o custo de entrega pelo WebSocket do custo de desenho. A live ainda não sustenta 60 FPS. A carga externa e a variação entre 720p e 1080p no modo Fluidez limitam a comparação. Repetir com receptor em outro computador antes de concluir sobre a captura de jogos. Os relatórios brutos desta máquina estão em `.local/perf52/cpu53-1080-60-1798595851222.json` e `.local/perf52/cpuOpt-1080-60-1798596069873.json`.

## Captura de janela 1.0.54 em 30/12/2026

Teste local no monitor secundário, janela sintética animada de 1920 × 1080 com identificador visual, Electron 45.8.3, LiveKit e receptor Edge no mesmo computador. O chat recebeu 18.000 mensagens distintas em quatro rajadas, incluindo GIFs e embeds simulados. FPS exibido desconta descartes do player. A contagem de quadros distintos usa uma trilha clonada no receptor e o identificador da cena. CPU média do conjunto de processos do Electron.

| Cenário | FPS exibido | Quadros distintos 1080p/s | CPU |
| --- | ---: | ---: | ---: |
| Controle | 60,02 | 60,1 | 5,39% |
| 50 mensagens/s | 59,89 | 59,4 | 6,32% |
| 150 mensagens/s | 59,36 | 59,1 | 7,38% |
| 500 mensagens/s | 59,60 | 59,3 | 7,41% |
| 1.000 mensagens/s | 58,27 | 57,7 | 9,25% |
| Minimizado | 59,85 | 58,1 | 5,17% |

Sem congelamentos registrados ou pacotes de voz perdidos na rodada. A fonte não era o LoL. Teste sem áudio do jogo, sem rede externa e sem segundo computador. Não mede latência de entrada nem garante a mesma taxa em outro hardware. Relatório local em .local/perf52/livePaced-1080-60-1798635771809.json.
