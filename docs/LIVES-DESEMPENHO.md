# ResenhaCast | Investigação de desempenho das lives e atraso do mouse

**Retomada técnica · 31 de dezembro de 2026 · São Paulo · Windows e Web**

Este documento reúne a investigação local para continuar em outra sessão. As tabelas incluem resultados negativos. Os números de FPS são do receptor, salvo indicação em contrário. As mudanças de código estão no diretório de trabalho local, sem commit e sem publicação.

## 1. Comece aqui

O usuário sente o mouse pesado assim que compartilha vídeo. Isso acontece no jogo e na área de trabalho. O exemplo citado foi Bloodborne. O objetivo principal é preservar o controle local durante a transmissão. Depois vêm continuidade do áudio, regularidade dos quadros de quem assiste e resolução. O caso de carga é uma chamada com duas lives e uma câmera ao mesmo tempo, com as duas lives abertas no receptor.

**Recomendação provisória para jogar neste PC** — Começar em **720p60, Fluidez, codec Automático e captura de janela padrão**. Comparar com 1080p60 na mesma cena. Se a CPU continuar no limite, experimentar 720p30. Para texto e conteúdo com pouco movimento, incluir 1080p30. Usar a captura padrão como referência para isolar o caminho nativo. Ela também pode usar componentes do Windows internamente. Nenhum desses perfis foi validado no Bloodborne.

| Pergunta | Resposta com a evidência disponível |
| --- | --- |
| As duas lives podem chegar perto de 60 FPS? | Sim, localmente. Em uma repetição 1080p60 vimos 59,8 e 59,9 FPS. Em 720p60 foram 59,9 e 60,0 FPS, com menor uso médio de CPU e GPU naquela execução. |
| O mouse físico melhorou? | Em aberto. O p95 do evento simulado até o próximo callback gráfico no navegador foi 6,9 ms com H.264 nos dois perfis de 60 FPS. O teste não mede a cadeia física de entrada e exibição. |
| Houve travamento? | Sim. Uma execução em 1080p60 registrou dois intervalos de CPU a 100%, um congelamento por live e um na câmera, mesmo com perda de pacotes igual a zero. |
| O áudio continuou? | As duas faixas chegaram ao receptor nas rodadas válidas. Na rodada crítica houve uma leitura ausente em cada faixa e compensação de amostras. Não houve escuta em fones ou captura de som do jogo. |
| Vale obrigar sempre o mesmo codec? | Manter seleção automática. H.264 aproveitou o motor de vídeo da GPU neste cenário. VP8 e VP9 funcionaram como alternativas, com custo e resolução variáveis. |
| O problema está no servidor? | Ainda não foi demonstrado. Uma falha ocorreu em loopback. A VPS real ficou inacessível ao ambiente desta investigação. |

**Próximo experimento de maior valor** — Comparar, no Windows interativo, a mesma cena sem transmissão, com janela padrão, com janela WGC e, se autorizado pelo usuário no seletor, com o monitor DXGI. Manter o codec fixo por comparação, registrar o capturador efetivo e usar um segundo computador para assistir. Fazer primeiro no desktop, depois no jogo. Só trocar o codec depois de isolar a captura.

## 2. Contexto que a próxima IA precisa preservar

- Repositório local em `F:\resnehudo`, branch `feat/private-communities`. Base conferida no GitHub em `945ac421515b668f9f4d8ee3a43cb7747c7db50a`. O commit `c17f742` contém a implementação da versão publicada 1.0.56 conforme os documentos do projeto. A revisão ativa da VPS não foi reconfirmada nesta sessão.
- Desktop 1.0.56. iOS 1.0.39, build 40, sem alteração. O usuário havia excluído iOS do escopo. O trabalho atual é de diagnóstico e validação local. Nenhum deploy, push, tag, instalação no PC do usuário ou reinício da produção foi feito.
- A escrita em `.git/FETCH_HEAD` foi negada no `git fetch origin --tags`. A consulta pelo CLI `gh` também ficou sem rede. A ponta da branch e as releases foram consultadas pelo acesso ao GitHub. Revalidar o remoto e a versão antes de editar de novo.
- Existem alterações locais independentes de Spotify e Last.fm, inclusive no cliente, servidor, testes e documentação. Preservá-las. O build candidato foi feito com a árvore local. O controle usou uma cópia limpa da versão anterior. Essa diferença limita atribuições causais. Evitar comandos globais de restauração e não incluir o trabalho de música em uma publicação de mídia por acidente.
- Se este arquivo chegar sozinho, ele contém as medições e decisões. **O código modificado não está no commit-base.** Para avaliar a implementação exata, abrir o diretório de trabalho indicado ou obter o diff e os novos arquivos da mesma máquina. Conferir também o binário nativo recompilado.
- Seguir o `AGENTS.md` vigente. Ler `README.md`, `docs/ARQUITETURA.md`, `docs/ESTADO-ATUAL.md`, `CHANGELOG.md` e os guias aplicáveis. Usar `docs/DESENVOLVIMENTO.md` localmente, `DEPLOY.md` e `docs/OPERACAO.md` para a VPS, `docs/PROTOCOLO.md` para salas e sinalização. Não levar chaves, configurações reais, dados de sessão ou logs integrais para outro chat.
- O caminho ativo é `main.tsx → Workspace.tsx → livekit.ts`. O vídeo segue do capturador ao emissor WebRTC, passa pelo SFU LiveKit e chega ao receptor. O antigo `App.tsx` e o código de mesh são históricos. A interface de chamadas já permite ocultar o vídeo remoto mantendo o áudio e parar de assistir para desligar ambos. Preservar esse comportamento.

## 3. Evidências anteriores que motivaram as hipóteses

### Sessão de uso real registrada antes da versão 1.0.56

Entre 01h07 e 01h11 BRT, as 15 amostras locais disponíveis indicavam H.264 e aceleração por hardware. Treze estavam em 720p e duas em 540p. Às 01h08min18s a CPU chegou a 100%, entraram e saíram 23 FPS, a codificação levou cerca de 6 ms e a fila média de envio ficou em 0 ms. Às 01h08min52s entraram e saíram 22 FPS.

Nesse instante o emissor já recebia poucos quadros. Isso direciona a investigação para produção dos quadros, captura, compositor e disputa de CPU antes de aumentar o bitrate. O log não identifica o jogo, não traz medição de GPU nessa sessão e não mede resposta do mouse. Não atribuir esses horários ao Bloodborne nem confundir essa sessão com uma reprodução específica da queda histórica de 43 para 32 FPS.

### Controle anterior com câmera em conta separada

Quatro sessões locais da 1.0.56, duas fontes 1080p60, uma conta só para câmera e outra assistindo. A câmera chegou em 320 × 180 a 20 FPS. O teste mudou a ordem de entrada da câmera entre execuções.

| Métrica | Automático com H.264 | VP8 com H.264 indisponível na consulta |
| --- | ---: | ---: |
| Intervalo medido | 32,21 s | 32,22 s |
| Amostras com as duas lives em Full HD | 33/33 | 0/33 |
| Live A / B em FPS | 59,77 / 59,92 | 58,53 / 58,28 |
| CPU média do PC | 44,04% | 66,98% |
| GPU média / motor de codificação | 34,64% / 26,76% | 33,79% / 0% |
| Codificação média A / B | 4,87 / 5,06 ms | 9,82 / 7,57 ms |
| Congelamentos das lives | 0 | 3 |
| Leituras com tom por faixa | 322/322 | 322/322 |
| Amostras de áudio compensadas | 0 | 1.025 em uma faixa |

Com VP8 a primeira live ficou em 720p e a segunda variou de 480p a 1080p. Nas duas rodadas não houve perda de pacotes de áudio. O contador de callbacks de vídeo havia sugerido cerca de 54 FPS em uma sondagem. As comparações principais usam a diferença entre quadros totais e descartados no elemento de vídeo para evitar subcontagem por callbacks.

### Quando o primeiro emissor também liga a câmera

Em duas execuções anteriores a primeira live caiu até **426 × 240** ao ligar a câmera na mesma conta. A outra permaneceu em 1080p na primeira execução. O WebRTC indicou limitação de banda no ambiente local e houve congelamento de 190 ms. O receptor da primeira execução encerrou inesperadamente após 26,19 s. O segundo teste ocultou e restaurou a live, com 298/298 detecções por faixa ao longo de 29,75 s, sem perda ou compensação. A queda não apareceu em todas as repetições com a base limpa. Testar a ordem de entrada e a divisão de banda entre as faixas do mesmo emissor.

### Antecedente de áudio no Windows

O histórico em `docs/ESTADO-ATUAL.md` descreve uma versão anterior com produção irregular de áudio em segundo plano, cerca de 32,1 pacotes/s e 33,2% de amostras reconstruídas apesar de 0% de perda. É um incidente histórico distinto. Por isso, as novas medições verificam presença dos tons, avanço da reprodução e compensação de amostras além da perda de pacotes. Preservar o caminho de áudio corrigido na 1.0.55.

## 4. Método das 21 rodadas principais

- PC com Ryzen 5 5600X, GeForce RTX 2070, Windows e dois monitores Full HD. Painel no secundário `DISPLAY2`, posição X=2070 e Y=56, tamanho 1620 × 910. Ele mostrava prévias e números. As três instâncias independentes de Edge 159 rodaram em segundo plano, em modo headless. A frequência física de atualização do monitor não foi medida.
- WebRTC e LiveKit reais no próprio PC, aplicação e SQLite locais com identidades descartáveis. Emissor A compartilha e depois liga a câmera. Emissor B compartilha. O receptor abre as duas lives e vê a câmera. Sem usuários reais de produção. Uma única máquina faz captura sintética, codificação, encaminhamento e recepção.
- Duas animações de teste com formas em movimento e relógio, produzidas por canvas. A câmera sintética tem 640 × 360 a 30 FPS na origem. A cena tem complexidade diferente de um jogo. Estabilização de cerca de 4,5 s depois da entrada da câmera. Janelas medidas de 14 a 19 s, com amostragem de estatísticas em torno de 1 s.
- Cada live tem um tom próprio de 468,75 Hz ou 984,375 Hz. No receptor um analisador Web Audio de 48 kHz e FFT de 2.048 pontos consulta os dois tons a cada 100 ms com limiar de −45 dB. Também são registrados `currentTime`, pausa, volume, `packetsLost` e `concealedSamples`. Saída das instâncias de teste silenciosa. Um tom detectável pode coexistir com uma interrupção curta.
- FPS apresentados = variação de `totalVideoFrames − droppedVideoFrames` dividida pelo tempo decorrido no receptor. Não confundir com FPS configurado, capturado, codificado, transmitido ou do jogo. A coluna de congelamentos usa a variação de `freezeCount` do WebRTC. Uma média de 60 FPS pode esconder quedas pontuais.
- CPU é a ocupação agregada do PC durante a rodada. O pico é o maior intervalo entre amostras, e não o pico instantâneo de um núcleo. GPU e motor de codificação são médias das leituras do `nvidia-smi` do computador. Outros processos e a ordem dos testes interferem. O monitor de carga do cliente usa apenas CPU. O coletor externo de GPU pertence ao teste.
- As rodadas com seletor usam a interface real do cliente em Edge com uma ponte simulada de desktop. A captura escolhida foi janela padrão com Fluidez. As rodadas de ponteiro conectaram o coletor real `desktop/src/game-load.js` à ponte simulada. A captura WGC, DXGI, o áudio WASAPI e o processo completo do Electron não foram exercitados por essa matriz.
- Seis tentativas de preparação falharam antes da coleta válida, quatro por tempo de abertura de sessão e duas ao localizar um controle do seletor. Foram repetidas após ajuste ou reinício do teste. As tabelas incluem as 21 execuções com janela mensurável, inclusive a de CPU saturada. Faltam repetições longas e com ordem aleatória.

## 5. Matriz completa de desempenho

Cada identificador corresponde ao nome de um JSON local sem a extensão. O sufixo indica o perfil pedido para cada uma das duas lives. O receptor pode ter recebido uma resolução menor. As contagens de tom coincidiram entre as duas faixas em cada rodada. As contagens de compensação são por faixa, na ordem dos registros do receptor, sem atribuir uma faixa a uma pessoa.

### 5.1. Seletor de desktop, carga de CPU ativa e ponteiro simulado

| Execução | s | FPS A / B | FPS câmera | CPU média / pico % | GPU / codificação % | Tons por faixa | Amostras compensadas nas duas faixas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `mouse-1080-60` | 19,1 | 59,8 / 59,9 | 24,0 | 46,1 / 71,4 | 30,7 / 35,0 | 192/192 | 0 / 0 |
| `mouse-720-60` | 19,1 | 59,9 / 60,0 | 24,0 | 35,3 / 62,8 | 21,7 / 16,6 | 191/191 | 634 / 0 |
| `mouseVP9-1080-60` | 16,1 | 58,2 / 58,4 | 24,0 | 70,2 / 97,5 | 29,4 / 0,0 | 162/162 | 1268 / 205 |

Em Automático foi negociado H.264 nas duas telas. Ambas mantiveram a resolução solicitada nas amostras e não registraram congelamento. Em 720p60 a CPU média foi 10,8 pontos percentuais menor que em 1080p60 nesta comparação. A câmera chegou a 24 FPS, com alturas de 270 e 360 pixels. O intervalo de 19 segundos não garante estabilidade prolongada.

O seletor VP9 efetivo negociou VP9 nas duas lives. A CPU chegou a 97,5% e as duas reduziram a resolução de 1080p para 720p e 540p antes de voltar a 1080p, sem congelamento registrado. É uma demonstração da adaptação sob carga. A causa da carga adicional não foi isolada. O motor de codificação da GPU marcou 0% nessa execução.

### 5.2. Seletor de desktop, Automático, sem o coletor de CPU da ponte

| Execução | s | FPS A / B | FPS câmera | CPU média / pico % | GPU / codificação % | Tons por faixa | Amostras compensadas nas duas faixas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `final-1080-60` | 16,3 | 56,5 / 56,5 | 23,5 | 58,8 / 100,0 | 33,2 / 28,9 | 162/163 | 9510 / 8815 |
| `final-720-60` | 16,1 | 59,8 / 60,0 | 24,0 | 39,1 / 61,7 | 23,7 / 16,9 | 161/161 | 0 / 0 |
| `final-1080-30` | 16,1 | 30,0 / 30,0 | 24,0 | 22,1 / 38,6 | 17,8 / 18,0 | 161/161 | 0 / 0 |
| `final-720-30` | 16,1 | 30,0 / 30,0 | 24,0 | 28,6 / 40,7 | 18,7 / 7,9 | 161/161 | 0 / 0 |

**Não descartar o caso ruim.** Na execução `final-1080-60` a CPU ficou em 100% em duas janelas consecutivas de cerca de um segundo. As lives congelaram por 270 e 237 ms e a câmera por 205 ms conforme os contadores do receptor. Os tons estiveram ausentes em uma leitura por faixa. Os contadores de áudio aumentaram em 9.510 e 8.815 amostras compensadas, o equivalente aproximado a 198 e 184 ms se contados a 48 kHz. Isso não significa um corte contínuo de igual duração. As três outras execuções desta tabela não registraram congelamentos.

A carga de pico na repetição `mouse-1080-60` foi 71,4%, bem abaixo dos 100% desta execução. A repetição sob carga diferente não demonstra que o novo coletor impediu o congelamento. Para provar o efeito, repetir a mesma carga externa, com o coletor ativo e desativado, alternando a ordem.

### 5.3. Controle limpo da versão 1.0.56 e primeira intervenção na câmera

| Execução | s | FPS A / B | FPS câmera | CPU média / pico % | GPU / codificação % | Tons por faixa | Amostras compensadas nas duas faixas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `base-1080-60` | 14,1 | 59,9 / 60,0 | 20,0 | 38,3 / 58,3 | 34,5 / 33,3 | 141/141 | 0 / 0 |
| `base-720-60` | 14,1 | 59,9 / 60,0 | 20,0 | 35,9 / 47,6 | 33,5 / 17,7 | 141/141 | 0 / 0 |
| `base-1080-30` | 14,1 | 29,9 / 29,9 | 20,0 | 22,9 / 31,2 | 32,9 / 19,9 | 142/142 | 0 / 0 |
| `base-720-30` | 14,1 | 30,0 / 30,0 | 20,1 | 33,3 / 58,3 | 21,1 / 8,3 | 141/141 | 0 / 0 |
| `cam-1080-60` | 15,1 | 59,9 / 59,8 | 23,9 | 34,1 / 48,4 | 33,7 / 32,6 | 151/151 | 0 / 0 |
| `cam-720-60` | 15,1 | 60,0 / 60,0 | 24,0 | 30,5 / 42,9 | 32,5 / 18,1 | 151/151 | 0 / 0 |

`base` é o cliente sem as mudanças desta rodada. `cam` é a primeira comparação com limites de câmera, antes dos testes completos pelo seletor. O controle entregou uma camada de câmera de 320 × 180 a aproximadamente 20 FPS. Com o ajuste, houve 270p e 360p a cerca de 24 FPS. As telas conservaram as alturas solicitadas nessas seis rodadas. A base limpa também atingiu 60 FPS em condições favoráveis. O ganho global de desempenho do candidato continua por demonstrar.

### 5.4. Alternativas sem H.264 na tela

| Execução | s | FPS A / B | FPS câmera | CPU média / pico % | GPU / codificação % | Tons por faixa | Amostras compensadas nas duas faixas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `vp8-1080-60` | 14,1 | 57,9 / 59,4 | 24,1 | 54,4 / 89,8 | 31,3 / 0,0 | 141/141 | 0 / 0 |
| `vp8-720-60` | 14,1 | 59,9 / 60,1 | 24,1 | 48,1 / 55,6 | 31,5 / 0,0 | 141/141 | 0 / 0 |
| `vp8-1080-30` | 14,1 | 30,0 / 30,0 | 24,0 | 66,7 / 81,2 | 31,0 / 0,0 | 141/141 | 0 / 0 |
| `vp8-720-30` | 14,1 | 30,0 / 30,0 | 24,0 | 29,8 / 46,8 | 35,1 / 0,0 | 141/141 | 0 / 0 |
| `vp9-1080-60` | 14,1 | 59,8 / 59,8 | 24,0 | 54,4 / 63,7 | 33,1 / 0,0 | 141/141 | 0 / 0 |
| `vp9-720-60` | 14,1 | 59,7 / 60,0 | 24,0 | 54,1 / 62,0 | 32,5 / 0,0 | 141/141 | 0 / 0 |
| `vp9-1080-30` | 14,1 | 30,0 / 30,0 | 23,9 | 37,1 / 43,9 | 34,9 / 0,0 | 141/141 | 0 / 0 |
| `vp9-720-30` | 14,1 | 30,0 / 30,0 | 23,9 | 35,9 / 46,0 | 34,7 / 0,0 | 141/141 | 0 / 0 |

Na comparação exploratória de VP8 foi simulada a indisponibilidade do H.264 na consulta de capacidade. Para VP9, a resposta do pacote JavaScript local foi modificada apenas na sessão de teste para pedir VP9 L1T1 sem codec de reserva. O codec negociado foi conferido nas estatísticas. A implementação final do seletor permite reserva e foi exercitada separadamente em `mouseVP9-1080-60`. Os valores não são diretamente intercambiáveis entre esses dois métodos.

VP8 a 1080p60 preservou parte da cadência sacrificando resolução. A primeira live teve alturas de 480, 360 e 540 pixels e a segunda de 1080 e 720. Em 720p60 ambas chegaram perto de 60 FPS na dimensão pedida. VP9 deu 59,8 FPS em cada live em um teste curto a 1080p60, mas exigiu redução de resolução na repetição com mais carga. Para experimentar sem H.264, começar por VP8 em 720p60 e comparar VP9 na mesma cena. O VP9 não foi escolhido como padrão.

**Áudio e perda nas 21 execuções.** As duas faixas de live tiveram zero pacotes perdidos nos intervalos medidos, assim como as três faixas de vídeo. Em 18 execuções todas as checagens de tom passaram e os contadores de compensação ficaram em zero. Nas outras três, a tabela registra as compensações. Mesmo com 191/191 em 720p60 houve 634 amostras compensadas em uma faixa. O teste não valida eco, mixagem de processos, volume físico ou qualidade perceptiva da fala.

## 6. Mouse e captura no Windows

### O que a instrumentação mede

O Playwright moveu o ponteiro sintético do primeiro emissor cerca de uma vez a cada 50 ms. O navegador capturou `pointermove` e calculou `performance.now() − event.timeStamp` no próximo `requestAnimationFrame`. A tabela mostra milissegundos e percentis de observações individuais. Um p95 de 6,9 ms significa que 95% das observações ficaram até esse intervalo. Não é o atraso total de mover o mouse até o pixel acender.

| Perfil | Fase | Eventos | Mediana | p95 | p99 | Máximo |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1080p60, automático | Chamada inicial | 61 | 1,7 | 36,0 | 377,4 | 377,4 |
| 1080p60, automático | Duas lives + câmera | 303 | 1,4 | 6,9 | 8,1 | 9,7 |
| 720p60, automático | Chamada inicial | 65 | 1,8 | 8,5 | 364,2 | 364,2 |
| 720p60, automático | Duas lives + câmera | 306 | 1,2 | 6,9 | 7,5 | 7,6 |
| 1080p60, VP9 | Chamada inicial | 63 | 1,8 | 20,4 | 238,4 | 238,4 |
| 1080p60, VP9 | Duas lives + câmera | 252 | 1,9 | 7,5 | 9,4 | 12,6 |

O trecho inicial durou apenas 4,5 s, coincidiu com o aquecimento do cliente e teve poucos eventos. Os máximos iniciais altos impedem concluir que abrir a live melhora a resposta. O teste não inclui USB, taxa de leitura de um mouse físico, cursor do Windows, compositor, fila de renderização do jogo ou varredura do monitor. A interface pode responder rapidamente enquanto o cursor do sistema parece atrasado.

### Hipótese WGC e ensaio DXGI

Há relatos históricos de cursor renderizado por software ao iniciar Windows Graphics Capture. Na discussão da Microsoft, desativar a inclusão do cursor no vídeo não eliminava necessariamente essa mudança nas versões da época. O OBS registrou sintoma semelhante. A hipótese é compatível com a queixa na área de trabalho. Falta provar que o sistema e o driver atuais mostram o mesmo comportamento.

O caminho experimental de duplicação da área de trabalho via DXGI tenta evitar o uso explícito de WGC para um monitor. Se o ponteiro for uma camada independente, ele pode ficar invisível para quem assiste. Depois do quadro inicial, atualizações exclusivas do ponteiro não disparam cópia de um novo quadro do desktop. Isso não garante redução de latência local. Janela padrão do Chromium também pode escolher WGC internamente.

| Sondagem nativa no secundário | Quadros produzidos pela fonte OpenGL | Quadros entregues pelo capturador | Resultado |
| --- | ---: | ---: | --- |
| DXGI, monitor 1920 × 1080 | 630 | 0 | HRESULT `0x80070005` |
| WGC, janela 1920 × 1080 | 990 | 0 | HRESULT `0x80070005` |

O módulo nativo foi recompilado, mas o ambiente negou acesso à captura. O processo Electron de teste também não completou a inicialização, com código `0x80000003`. Não inferir velocidade, eficácia ou falha no PC fora desse contexto a partir dos zero quadros. O painel no segundo monitor foi usado nas medições do navegador. Não houve compartilhamento real do jogo, captura real da webcam, escuta em fones ou comparação física em dois dispositivos.

**Privacidade de DXGI** — A opção transmite o monitor inteiro, inclusive janelas que passem por cima e notificações. Foi deixada desligada e exige escolha explícita. Para o teste, usar só a fonte sintética no monitor secundário, fechar dados privados e confirmar qual monitor foi escolhido. Ao mudar origem, aba ou qualidade, confirmar novamente. Falha de DXGI deve encerrar a tentativa, sem mudar silenciosamente para outra tela.

## 7. Alterações locais de código

### Emissão de tela, câmera e interface

| Arquivo | Alteração e ponto de atenção |
| --- | --- |
| `client/src/screenPerformance.ts` | `screenCodec` aceita VP8 e VP9 perfil 0. O automático continua consultando perfis H.264 por suporte, eficiência e fluidez, com VP8 de reserva. `GameBudget`, `motionScale`, `CameraBudget` e `watchScreen` controlam a reação à pressão. |
| `client/src/livekit.ts` | Integra seleção de captura e codec, publicação VP9 L1T1 com reserva, redução temporária da câmera e restauração no encerramento da tela. Mantém o tratamento separado do som. Uma captura nativa de monitor é identificada como monitor. |
| `client/src/DesktopScreenPicker.tsx` e `client/src/workspace.css` | Seção **Captura e codec**. Automático, VP8 ou VP9. Janela com modo automático, padrão ou WGC. DXGI aparece para monitor compatível com a resolução pedida. |
| `client/src/MagneticStage.tsx` | Evita ouvir movimentos para ocultar controles quando o modo imersivo está inativo. No modo imersivo confere inatividade de 3,2 s sem recriar um temporizador a cada evento. Preserva o arraste das telas. |
| `client/src/windowVideo.ts` e `client/src/vite-env.d.ts` | Propagam modo, largura, altura e FPS pela ponte. Aguardar o primeiro quadro tem limite de 2,2 s. |

### Políticas que precisam de teste de regressão

1. **CPU do PC.** `desktop/src/game-load.js` coleta `os.cpus()` após 500 ms e a cada segundo desde o início, antes a cada 3 s. A GPU fica em −1 para evitar sondagens WDDM no cliente. Duas leituras com CPU ≥ 85% ou GPU ≥ 94% sobem um nível de redução, até dois. Cinco leituras válidas abaixo de 75% de CPU e 84% de GPU recuperam um nível. Três com CPU conhecida abaixo de 60% e GPU indisponível ou abaixo de 70% permitem zerar a redução por carga. Duas métricas desconhecidas não demonstram recuperação. Após seis segundos sem amostra atual, passa a valer a informação WebRTC.
2. **Cadência.** O monitor RTP trabalha em intervalos de cerca de 2 s e combina o nível de carga com o nível WebRTC pelo maior dos dois. Na tela em Fluidez, os degraus usuais são 1920 × 1080 → 1280 × 720 → 960 × 540 ou 1280 × 720 → 1024 × 576 → 960 × 540. Em 720p o primeiro degrau anterior podia não fazer nada. Evitar dimensões ímpares no escalonamento. O alvo de 60 FPS pode ir a 48 sob pressão crítica sustentada já na menor escala. O de 30 pode ir a 25 no nível máximo.
3. **Estabilidade da captura.** Em Fluidez com emissor de uma camada no desktop, ajustar `RTCRtpSender.setParameters`. Uma negociação concorrente pode invalidar a transação. O cliente espera e tenta novamente, evitando reiniciar a captura do Windows nessa falha. Confirmar em execução se o navegador realmente aplicou escala e FPS. Se o ajuste for recusado de forma permanente, a redução pode não ocorrer.
4. **Câmera do emissor.** Ao compartilhar vídeo, limites temporários por camada de até 450 kbit/s e 24 FPS, ou 150 kbit/s e 15 FPS nas camadas menores identificadas pelo fator de escala. Para uma camada só, a escala busca no máximo a área de 640 × 360. Não elevar limites menores existentes. Preservar RID, estado ativo e ordem das camadas. Serializar alterações e restaurar apenas campos ainda iguais aos aplicados pelo cliente. Uma câmera ligada durante a live começa com uma camada e segue assim até ser reaberta, mesmo após a restauração dos limites. Uma câmera já ativa mantém a estrutura de simulcast. Conferir as duas ordens e também compartilhamento só de áudio.
5. **Codec e congestionamento.** Uma camada principal por tela. VP9 pede L1T1 e permite codec de reserva do LiveKit, que pode custar outra codificação com receptores incompatíveis. A seleção de capacidade não garante aceleração na sessão. Conferir o codec negociado, `powerEfficientEncoder` quando disponível e uso do motor de codificação. O teto nativo H.264 1080p60 de 8 Mbit/s é um máximo. Preservar o controle de fila, a proteção de áudio e a pausa do Dynacast sem espectadores. Uma cena parada pode naturalmente produzir poucos quadros.

### Captura e processo principal do Windows

| Arquivo | Alteração |
| --- | --- |
| `desktop/src/main.js` e `desktop/src/preload.js` | A ponte anuncia suporte ao novo caminho. O processo principal confere o quadro confiável, a seleção, o tipo, a resolução e a frequência permitida. Para monitor, reenumera a fonte, confere identidade e retângulo físico e invalida a seleção por mudança de topologia. |
| `desktop/src/window-capture.js` | Converte coordenadas do Electron para pixels físicos, rejeita ambiguidades e rotação fora do caso suportado. Limita a uma transferência pendente por sessão, libera texturas atrasadas e registra início ou HRESULT sem conteúdo do vídeo. |
| `desktop/native/resenha-window.cpp` | WGC usa fila de dois quadros e prefere o mais recente. O caminho DXGI usa Desktop Duplication para o monitor confirmado e trata separadamente as atualizações do ponteiro. Os dois caminhos aceitam dimensões nativas 1280 × 720 ou 1920 × 1080 e 30 ou 60 FPS. |
| `desktop/native/build-window.ps1` e `desktop/src/resenha-window.node` | Ligação com DXGI e recompilação do módulo Windows x64. Manter fonte e binário compatíveis, conferir o empacotamento fora do asar antes de uma distribuição. |

O automático de **janela** tenta WGC na condição anterior de 1080p60 com foco em movimento. A escolha manual permite testar também os demais perfis suportados se a janela tiver as dimensões exatas. Se a janela não entregar o primeiro quadro no prazo, o cliente pode voltar à captura convencional da mesma janela. Conferir o log de início efetivo. A opção DXGI de **monitor** falha explicitamente se não puder iniciar. Não converter uma janela em transmissão de monitor.

### Testes e documentação

- `scripts/media-unit-test.cjs` cobre a seleção de codec, limites reversíveis da câmera, preservação de camadas inativas, controle de carga e escalonamento a 720p, além das verificações de mídia existentes.
- `scripts/desktop-capture-policy-test.cjs` usa componentes simulados para verificar seleção de monitor, dimensões, cancelamento, mudança de topologia, liberação de quadros atrasados e limite de transferências simultâneas. Não executa a API nativa da GPU.
- `scripts/livekit-sample.sh` é um coletor de leitura para Linux. Ainda não foi executado na VPS. A tentativa de validar a sintaxe pelo Bash do Git no Windows falhou ao iniciar o runtime MSYS com acesso negado. Rodar `sh -n` no ambiente Linux antes da coleta.
- `CHANGELOG.md`, `docs/DESKTOP.md` e este relatório registram a fase local. O estado documentado da produção foi preservado.

## 8. Como reproduzir e verificar

### Verificações locais concluídas

Os dois builds e os testes abaixo passaram na árvore de trabalho. O compilador nativo também concluiu a geração do módulo x64. A verificação de diferenças não acusou erros de espaços, embora o Git tenha mostrado avisos de normalização de finais de linha.

```powershell
npm --prefix client run build
npm --prefix server run build
node scripts/smoke-test.mjs
node scripts/media-unit-test.cjs
node scripts/desktop-capture-policy-test.cjs
node scripts/call-layout-test.cjs
node --check desktop/src/main.js
node --check desktop/src/preload.js
node --check desktop/src/window-capture.js
node --check desktop/src/game-load.js
git diff --check
```

O teste de layout informou 2.058 layouts, 8.820 operações de soltar, 7.308 redimensionamentos e sete tamanhos de janela. O teste de mídia incluiu o transporte PCM simulado por IPC e o worklet. O smoke test valida o servidor local. Nenhum deles prova desempenho de uma sessão Windows real.

### Evidências locais e bancada descartável

Na máquina original, a pasta `F:\resnehudo\.local\dual56` contém o relatório anterior `ResenhaCast-Teste-1080p60.md`, nomes de rodadas da seção 5 com extensão `.json`, métricas brutas `metrics-run-*.json`, medições `run-*-sharing.json`, registros de execução e `sum.cjs`. Os diretórios temporários de perfil das 27 tentativas desta matriz foram removidos após a coleta. Recalcular o resumo das rodadas existentes com o comando abaixo na raiz do projeto.

```powershell
node .local/dual56/sum.cjs
```

A bancada local usa `matrix.cjs`, `matrix-media.cjs`, `matrix-service.cjs`, `matrix-server.cjs`, `panel.ps1` e `batch.ps1`. São auxiliares da máquina, fora do Git. Dependem de Edge, Playwright, PowerShell 7, LiveKit local em `.local/livekit/livekit-server.exe`, builds presentes e da posição exata do monitor secundário. O controle usa `.local/w56`. Não transferir perfis, bancos, credenciais de teste ou registros completos. Em outra máquina, recriar a bancada a partir do método descrito na seção 4.

Para uma repetição com o candidato já compilado, em uma nova sessão PowerShell na máquina original, usar um rótulo novo para preservar os resultados. O exemplo solicita 60 segundos por perfil. As medições deste relatório foram mais curtas. O script tem limite de duas tentativas por perfil. Examinar cada resultado antes de incluir na análise.

```powershell
$env:SIM_PICKER = '1'
$env:POINTER = '1'
$etiqueta = 'rep' + (Get-Date -Format 'yyyyMMddHHmmss')
& .\.local\dual56\batch.ps1 -Label $etiqueta -Presets @('1080-60','720-60','1080-30','720-30') -Seconds 60
```

Para testar o seletor sem H.264, repetir com nova etiqueta e `-Codec 'vp8'` ou `-Codec 'vp9'`. Manter `SIM_PICKER` ligado para usar o seletor. O protótipo de VP9 sem o seletor altera a resposta de um pacote de teste de uma versão anterior e pode não corresponder ao código atual. O teste abre apenas dados sintéticos. Verificar que o segundo monitor continua em X=1920, Y=0, 1920 × 1080 antes de executar e que não há outra bancada usando as mesmas portas.

## 9. Roteiro de investigação em ordem de prioridade

### P0 · Medir a resposta local e isolar o capturador

1. Usar sessão interativa do Windows, com o emissor no PC do usuário, fonte sintética no monitor secundário e um espectador de teste em outro computador. Anotar versão do sistema, driver, resolução, escala, Hz de cada monitor, limite de FPS do jogo e taxa de leitura do mouse. Manter as configurações iguais entre cenários.
2. Aquecer por 30 s. Fazer pelo menos três passagens de 60 a 120 s por cenário, alternando a ordem e repetindo o controle sem transmissão entre blocos. Começar com chamada sem vídeo, seguir para prévia/seleção de fonte, live sem espectador, live com espectador e depois câmera e segunda live. Separar o custo de abrir o seletor do custo permanente de transmitir.
3. Comparar janela padrão, WGC e DXGI em 1080p60 no monitor Full HD. Para WGC verificar as dimensões reais da janela. Para 720p60 no mesmo monitor Full HD, usar a captura padrão ou uma janela de exatamente 1280 × 720 para WGC. DXGI 720p exige monitor físico compatível com o perfil. Não mudar resolução do sistema no meio de uma comparação.
4. Confirmar no log local a mensagem de início efetivo de WGC ou DXGI e o primeiro quadro. Registrar separadamente tentativas que caíram na captura convencional. Se o erro `0x80070005` persistir, examinar sessão interativa, políticas de captura, permissões e origem protegida, sem contornar as proteções do Windows.
5. Usar câmera externa em alta frequência ou equipamento dedicado para medir o intervalo do movimento físico até a imagem. Uma câmera de 240 FPS oferece cerca de 4,17 ms por quadro. Gravar mouse e monitor no mesmo enquadramento, repetir movimentos na mesma área, comparar mediana e p95 por condição e declarar a incerteza. Capturar também tempos de quadro do jogo e p99, por exemplo com PresentMon. Evitar gravar a tela com outro capturador durante o ensaio.
6. Repetir no jogo em uma cena reproduzível. Se a área de trabalho ficar pesada mesmo quando não há espectador, priorizar capturador, cursor, compositor e custo de prévia. Se só piorar ao entrar um espectador, investigar encoder, cópias e CPU. Testar uma margem de GPU reduzindo temporariamente o limite de FPS do jogo em uma rodada separada. Não alterar permanentemente prioridades, registro ou drivers como parte do ensaio.

### P1 · Distinguir origem, codificação, transporte e receptor

Usar relógios alinhados e intervalos equivalentes nos dois computadores. No Windows, procurar localmente apenas os eventos relevantes de `Screen RTP`, `Captura WGC`, `Captura DXGI`, `Voice clock` e `Voice RTP` em `%APPDATA%\resenhacast-desktop\updater.log`. A telemetria do app é espaçada. Para análise fina, coletar deltas WebRTC a cada 1–2 s em uma sessão de teste. Não exportar SDP, endereços, tokens ou o arquivo integral.

| Sinal simultâneo | Hipótese a testar primeiro | Verificação |
| --- | --- | --- |
| Entrada e saída baixas em movimento contínuo, fila pequena | Jogo, captura, compositor ou CPU antes do encoder | Comparar cadência da fonte sem live, com captura e com receptor. Verificar máximos por núcleo e tempo de quadro. |
| Entrada perto de 60, codificados caem, tempo de codificação cresce | Encoder ou cópias de GPU | Comparar H.264 acelerado e VP8/VP9 com a mesma fonte. Conferir codec efetivo, motor de vídeo, memória e `qualityLimitationReason`. |
| Codificados estáveis, enviados abaixo, fila ou RTT aumentam | Envio local ou caminho de rede | Medir variação de `totalPacketSendDelay / packetsSent`, bitrate, perdas, retransmissões e candidato ICE selecionado. Usar deltas do mesmo intervalo. |
| Emissor estável, vários receptores pioram juntos | Caminho compartilhado, saída da VPS ou SFU | Cruzar horários com carga, erros UDP e descarte de rede no host. Separar conexões UDP de TCP ou relay. |
| Emissor estável, um receptor descarta quadros | Decodificação, renderização ou link do receptor | Comparar `framesReceived`, `framesDecoded`, `framesDropped`, `totalDecodeTime` e reprodução do elemento. Repetir com uma live oculta. |
| Ao ligar câmera, só a live da mesma conta perde resolução | Disputa de banda ou codificadores | Inverter ordem de entrada, comparar uma camada e simulcast, registrar resolução, camadas ativas e bitrate por faixa. |
| Áudio falha com perda zero | Produção irregular, jitter ou atraso do receptor | Comparar taxa de produção, pacotes, energia, amostras compensadas e variação do atraso do buffer por amostra emitida. |

Calcular custos médios com a variação de cada contador no intervalo, por exemplo `1000 × ΔtotalEncodeTime / ΔframesEncoded`. Descartar divisões por zero, reinícios de contador e trocas de faixa. Ignorar pausas por falta de assinantes. RTT, fila de pacotes, tempo do encoder e FPS de quem assiste medem etapas diferentes do atraso físico do mouse.

### P1 · Validar áudio do desktop

Usar duas aplicações de teste com tons diferentes. Compartilhar o áudio de uma, conferir no segundo computador a presença do tom escolhido e a ausência do outro. Manter o microfone como faixa separada. Repetir com a janela em foco, em segundo plano e minimizada, ocultar e restaurar uma live, parar de assistir, voltar e encerrar. Verificar som de jogo real, voz, eco, volume, interrupções e se o áudio foi liberado ao encerrar. Testar câmera antes e depois da live. A API de vídeo nativa não transporta som.

### P1 · Diagnóstico da VPS pelo ambiente com acesso

A tentativa SSH desta sessão retornou acesso negado na porta 22. O endpoint público de saúde também não pôde ser confirmado daqui. Isso não caracteriza indisponibilidade do serviço. A análise do servidor ficou limitada aos arquivos do repositório e ao SFU de teste em loopback.

O exemplo em `vps/livekit.example.yaml` prevê sinalização na porta 7880, TCP de mídia 7881, UDP 50000–60000 e anúncio de IP externo. Conferir os valores realmente ativos e o tipo de conexão ICE negociada. Uma resposta HTTP saudável não mede desempenho do caminho de mídia. LiveKit encaminha fluxos aos assinantes e o custo de saída depende de quantas faixas cada espectador recebe.

Em uma sessão já autorizada pela rotina do projeto, no host Linux com o script disponível, executar em repouso e durante uma chamada de teste. A amostra deve coincidir com os intervalos dos clientes.

```sh
sh -n scripts/livekit-sample.sh
sh scripts/livekit-sample.sh 30
```

O script registra horário UTC, CPU ocupada e tempo de CPU retido pelo hipervisor, memória disponível, deltas de bytes e descartes de interfaces e erros UDP do host. Quando disponíveis, as métricas Docker são filtradas por nomes previstos. O host é compartilhado e interfaces virtuais podem duplicar tráfego. O namespace de rede do contêiner pode ter contadores próprios. Ausência de uma linha do Docker não prova que o serviço esteja parado.

Conferir se há crescimento de `RcvbufErrors`, `SndbufErrors`, `InErrors`, descartes, CPU sustentada ou saturação da saída em relação ao limite contratado. Para estimar saída útil por segundo, somar o bitrate de cada faixa multiplicado pelo número de assinantes ativos daquela faixa, depois considerar áudio, retransmissões e overhead. Comparar com uma chamada equivalente em LAN. Não mudar firewall, Caddy, Docker, limites do kernel ou portas sem evidência e sem escopo de operação. Não executar teste de carga em usuários reais.

### P2 · Critérios propostos para decidir se a mudança ajuda

- Comparar p95 de atraso físico e p99 de tempo por quadro do jogo com e sem live. Considerar a resolução do instrumento e a variação entre repetições. Uma melhora no navegador sem confirmação física não encerra a queixa.
- Em cena móvel com máquina e rede estáveis, usar como meta inicial pelo menos 95% da cadência pedida por live, ou 57 FPS para 60 e 28,5 para 30. Informar também a fração do tempo na resolução pedida, as piores janelas de um segundo e a duração dos congelamentos. Não contar 540p60 como sucesso de 1080p60.
- Repetir uma sessão longa de pelo menos 10 minutos com duas lives, câmera e áudio. Conferir ausência de congelamentos perceptíveis, continuidade por faixa, isolamento de áudio, recuperação de resolução após carga e retorno dos parâmetros da câmera. Reportar qualquer desvio mesmo se o FPS médio for bom.
- Antes de sugerir publicação, registrar a revisão testada, os resultados do Windows real e a comparação com outro dispositivo. Se o caminho experimental não mostrar ganho ou tiver problema de privacidade, mantê-lo fora da distribuição até revisão. A decisão sobre produção fica para o pedido correspondente.

## 10. Fontes técnicas consultadas e aplicação ao ResenhaCast

| Fonte | O que ajuda a avaliar |
| --- | --- |
| [Microsoft, discussão sobre atraso do cursor com WGC](https://github.com/microsoft/Windows.UI.Composition-Win32-Samples/issues/51) e [OBS, relato de atraso na captura WGC](https://github.com/obsproject/obs-studio/issues/7190) | Evidência histórica para testar o caminho de captura independentemente do codec. Não comprova o comportamento da versão atual do Windows. |
| [Microsoft, Desktop Duplication API](https://learn.microsoft.com/en-us/windows/win32/direct3ddxgi/desktop-dup-api) e [DXGI_OUTDUPL_FRAME_INFO](https://learn.microsoft.com/en-us/windows/win32/api/dxgi1_2/ns-dxgi1_2-dxgi_outdupl_frame_info) | Ponteiro separado, posição, metadados, `LastPresentTime` e atualizações sem mudança da imagem. |
| [Electron, identificação da fonte](https://www.electronjs.org/docs/latest/api/structures/desktop-capturer-source) e [texturas compartilhadas](https://www.electronjs.org/docs/latest/api/shared-texture) | Associar `display_id` ao monitor escolhido e controlar o ciclo de vida das texturas entre processos. |
| [Discord, tecnologia do Go Live](https://discord.com/blog/how-it-all-goes-live-an-overview-of-discords-streaming-technology) | Separar captura, codificação, transmissão e reprodução. Avaliar compressão, aceleração e banda efetiva. |
| [Jitsi, seleção de codecs](https://jitsi.org/blog/av1-and-more-how-does-jitsi-meet-pick-video-codecs/) | Comparação de modos VP9 e AV1 e de camadas. AV1 não foi ensaiado nesta máquina. |
| [Google Meet, requisitos de hardware](https://support.google.com/meet/answer/7317473?hl=pt-br) | Contexto para variar perfis conforme recursos disponíveis e carga concorrente. |
| [LiveKit, codecs e camadas](https://docs.livekit.io/transport/media/advanced/), [arquitetura SFU](https://docs.livekit.io/reference/internals/livekit-sfu/) e [benchmark](https://docs.livekit.io/transport/self-hosting/benchmark/) | Simulcast, SVC, Dynacast, assinaturas e dimensionamento da carga do servidor. |
| [MDN, RTCRtpSender.setParameters](https://developer.mozilla.org/en-US/docs/Web/API/RTCRtpSender/setParameters) e [W3C, estatísticas WebRTC](https://www.w3.org/TR/webrtc-stats/) | Parâmetros de envio e interpretação dos contadores observados no emissor e receptor. |

### Anexo para quem tiver apenas este documento

Conteúdo de `scripts/livekit-sample.sh` na árvore local. Se o arquivo ainda não estiver disponível no host de diagnóstico, salvar o bloco com finais de linha LF em um diretório de trabalho do operador. Usar o caminho correspondente nos comandos da seção 9. A coleta lê contadores e não modifica serviços. O código ainda precisa de validação no Linux.

```sh
#!/bin/sh
# Read-only Linux host sample. No room names, peers, addresses, keys or logs.
set -eu
seconds=${1:-30}
case "$seconds" in ''|*[!0-9]*) echo 'Use 5 a 300 segundos.' >&2; exit 2;; esac
[ "$seconds" -ge 5 ] && [ "$seconds" -le 300 ] || exit 2
snapshot() {
  awk '
    /^Udp: / && ++n==1 {for (i=2;i<=NF;i++) name[i]=$i; next}
    /^Udp: / && n==2 {
      for (i=2;i<=NF;i++)
        if(name[i]~/^(InDatagrams|OutDatagrams|InErrors|RcvbufErrors|SndbufErrors|InCsumErrors)$/)
          print "udp." name[i],$i
    }' /proc/net/snmp
  awk '/^cpu / {printf "cpu.total %.0f\ncpu.idle %.0f\ncpu.steal %.0f\n",$2+$3+$4+$5+$6+$7+$8+$9,$5+$6,$9}' /proc/stat
  awk 'NR>2 && $1!="lo:" {rx+=$2;tx+=$10;rdrop+=$5;tdrop+=$13}
       END {printf "net.rx %.0f\nnet.tx %.0f\nnet.rxDrop %.0f\nnet.txDrop %.0f\n",rx,tx,rdrop,tdrop}' /proc/net/dev
}
date -u '+UTC %F %T'
echo 'Amostra agregada do host. Inclui outros serviços e interfaces virtuais.'
if command -v docker >/dev/null 2>&1; then
  docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}} {{.NetIO}}' 2>/dev/null |
    awk 'tolower($1)~/^(resenhacast|livekit|vps-livekit-[0-9]+)$/'
fi
awk '/^MemAvailable:/ {print "MemAvailable KiB",$2}' /proc/meminfo
before=$(snapshot)
sleep "$seconds"
after=$(snapshot)
printf '%s\n--\n%s\n' "$before" "$after" | awk '
  /^--$/ {second=1;next}
  !second {a[$1]=$2;next}
  $1 in a {delta[$1]=$2-a[$1]}
  END {
    if(delta["cpu.total"]>0) printf "CPU busy %.1f%%  steal %.1f%%\n",
      100*(1-delta["cpu.idle"]/delta["cpu.total"]),100*delta["cpu.steal"]/delta["cpu.total"]
    for (i in delta) if(i!~/^cpu\./) printf "%s delta %.0f\n",i,delta[i]
  }'
date -u '+UTC %F %T'
```

## 11. Texto curto para iniciar a próxima sessão

> Continue a investigação no ResenhaCast a partir deste relatório e do diretório de trabalho em `F:\resnehudo`. Preserve as alterações de música. Priorize o atraso físico do mouse dentro e fora do jogo. Confirme o capturador realmente ativo, compare janela padrão, WGC e DXGI em sessão Windows interativa e use outro computador para assistir. Registre a resposta local, FPS por segundo, resolução recebida, quedas e áudio por faixa. Reproduza o pico de CPU com e sem o monitor de carga em condições equivalentes. Se houver acesso autorizado à VPS, correlacione as amostras Linux com os clientes. Separe fatos medidos, hipóteses e pendências. Não trate os 6,9 ms do navegador como latência física. Atualize este relatório com os resultados. O escopo desta retomada é diagnóstico e validação local.
