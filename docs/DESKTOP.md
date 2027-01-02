# ResenhaCast Desktop (Windows) e Auto-Updater

## Áudio com vídeo nativo

Com a captura nativa ativa, o preload abre um MessageChannel antes de iniciar o auxiliar e envia uma ponta ao processo principal e outra ao processador PCM. No Electron 45.8.3 a entrega no sentido anterior falhou com vídeo nativo. A faixa era publicada com zero bytes mesmo com READY do WASAPI. Executar `node scripts/media-unit-test.cjs` para testar com IPC simulado, depois `desktop/node_modules/.bin/electron scripts/desktop-audio-test.cjs --window-video` e validar duas faixas com energia na transmissão em um segundo cliente. O teste de vídeo sem som não cobre essa regressão.

## Vídeo de janelas e monitor no Windows x64

As novas opções de captura e os limites de câmera estão em teste local. Consulte [Medições, limitações e roteiro de reprodução](LIVES-DESEMPENHO.md).

Em **Captura e codec**, o modo automático de janela tenta [Windows Graphics Capture](https://learn.microsoft.com/en-us/windows/uwp/audio-video-camera/screen-capture) em 1080p60 com foco em movimento. O usuário também pode escolher a captura padrão ou solicitar WGC para uma janela de 1280 × 720 ou 1920 × 1080 com o perfil correspondente, em 30 ou 60 FPS. O processo principal confere a origem e a seleção. O módulo recebe só vídeo, mantém o indicador WGC e usa até seis texturas D3D11, liberadas após o último consumidor de [sharedTexture](https://www.electronjs.org/docs/latest/api/shared-texture). Prioriza o quadro recente e limita a uma transferência pendente por sessão. Fechar ou redimensionar a janela encerra a captura nativa.

Se a janela não for compatível ou o primeiro quadro não chegar em 2,2 s, o cliente tenta o caminho convencional para a janela selecionada. Tela inteira usa a captura convencional por padrão. A opção experimental DXGI exige escolha explícita de **monitor inteiro** com resolução física igual ao perfil 720p ou 1080p. Pode omitir o cursor, inclui outras janelas e notificações e exige nova seleção em caso de falha. A mudança de monitores invalida a seleção. Não há troca automática de uma janela para um monitor.

Para recompilar, usar `npm ci` em `desktop`, Windows SDK com C++/WinRT, CRT MSVC x64 e LLVM no ambiente do desenvolvedor e executar `desktop/native/build-window.ps1` na raiz. Versionar o fonte e `desktop/src/resenha-window.node` juntos. Conferir o módulo em resources fora do asar no pacote final.

## Rich Presence de Jogos no ResenhaCast

`desktop/native/resenha-games.cpp` gera `desktop/src/resenha-games.node` (compilado via `desktop/native/build-games.ps1` e empacotado em `resources/` fora do `asar`). Com a detecção habilitada, a cada 5 s `desktop/src/game-detector.js` enumera processos de usuário com `PROCESS_QUERY_LIMITED_INFORMATION` (sem leitura de memória, hooks ou consultas de GPU) e cruza com `desktop/src/game-catalog.js`, manifestos locais `steamapps/appmanifest_*.acf` e bibliotecas de jogos (Steam, Epic, XboxGames, GOG, EA e Ubisoft), excluindo navegadores, launchers e utilitários de desktop.

Quando um jogo é detectado, o processo principal extrai o ícone 32-bit em `96×96` do executável (`SHDefExtractIconW`, com fallback para o cache local da Steam ou ícone nativo), preserva o `startedAt` da sessão e sincroniza via `PUT /api/auth/me/activity`. O usuário pode ativar/desativar na bandeja (**Mostrar jogo atual no perfil do ResenhaCast**) ou gerenciar/adicionar executáveis personalizados em **Configurações → Atividade de Jogos** (`userData/game-presence.json`). Os caminhos e títulos de janelas ficam no processo principal. O cadastro manual oferece nomes de executáveis. Quando a detecção está desligada, a varredura periódica fica suspensa. Execute `node scripts/game-presence-test.cjs` para validar catálogo, exclusões, Steam, cronômetro, troca de foco e preferências.

## Discord Rich Presence

A contagem inclui o próprio usuário uma vez e exclui o Cinex. A integração omite nomes e IDs de participantes, mensagens e convites.

O Electron inicia a presença por padrão no Windows. Em **Bandeja → Mostrar atividade e nomes da chamada no Discord**, desmarque para ocultar a atividade e persistir a escolha em `userData/discord-presence-disabled`. Fechar para a bandeja mantém a atividade. Sair encerra a sessão IPC. O Discord precisa estar aberto com o compartilhamento de atividades permitido.

`Workspace.tsx` acompanha a chamada conectada independentemente da aba visível. A ponte opcional em `preload.js` comunica canal, servidor, início, total de pessoas e transmissão à janela principal. `desktop/src/discord-presence.js` usa o Application ID público `1583713485081288767` e os pipes locais do Discord, sem token. Só áudio não aciona o indicador de tela. Os nomes de canais e servidores privados ficam visíveis conforme as preferências do Discord.

O nome exibido vem do Developer Portal. Os ícones de voz e transmissão são PNGs públicos em `client/public/discord-*.png`. Publicar Web e Windows juntos. Execute `node scripts/discord-presence-test.cjs` para simular o protocolo. Com os dois apps abertos, confira o perfil ao entrar, transmitir, trocar de aba, sair, desmarcar a opção e reiniciar o Discord. O app tenta se reconectar após 15 segundos.

## Visão geral

O cliente desktop em `desktop/` empacota o ResenhaCast em Electron (`electron-builder` + NSIS para Windows x64), com:

- **Aceleração de hardware e baixa latência**: flags `enable-gpu-rasterization`, `disable-renderer-backgrounding` e `disable-background-timer-throttling` para manter voz, vídeo e WebSocket ativos mesmo com jogos em tela cheia.
- **Splash / Updater na inicialização (`desktop/src/splash.html`)**: ao abrir o aplicativo, verifica `https://app.resenhacast.online/desktop-updates/latest.yml`. Se houver atualização, baixa com barra de progresso e reinicia já atualizado.
- **Seta verde piscante no app**: verificações periódicas em segundo plano (a cada 5 min) baixam atualizações silenciosamente e exibem uma seta verde piscante na barra superior do app. Ao clicar, o app fecha, aplica o update e reabre na nova versão.
- **Compartilhamento de tela exclusivo de PC (`DesktopScreenPicker`)**: usa `desktopCapturer` + `setDisplayMediaRequestHandler` com áudio WASAPI do processo escolhido ou do modo selecionado no Windows, abas **Telas** e **Janelas**, resolução (`720p`/`1080p`/`1440p`/`Nativa`), FPS (`30`/`60`), foco e slider de volume do áudio compartilhado.
- **Bandeja do sistema (Tray)**: fechar a janela minimiza para a bandeja; menu com Abrir, Verificar atualizações e Sair.
- **Instalador NSIS customizado**: ícone `.ico`, bitmaps `installerHeader.bmp` / `installerSidebar.bmp` e `installer.nsh` na estética escura/ciano do ResenhaCast.

## Fluidez do compartilhamento

No Windows, Automático usa Fluidez também a 30 FPS. Nitidez prioriza resolução. A tela usa uma camada, prioridade média para vídeo e alta para áudio. O codec automático prefere H.264 se a consulta de capacidade indicar suporte, fluidez e eficiência. VP8 é a alternativa. O seletor permite ainda VP8 e VP9. VP9 pede L1T1 e permite codec de reserva para receptores incompatíveis, o que pode custar outra codificação. Verifique o codec e a aceleração efetivos por máquina.

A cada dois segundos o monitor compara quadros de entrada, codificados e enviados, custo de codificação e atraso médio de envio por pacote. Ignora camadas pausadas pelo Dynacast (`active === false`). A captura solicita 30 ou 60 FPS. Em Fluidez no desktop, a adaptação de camada única usa `RTCRtpSender.setParameters` e tenta novamente se a negociação falhar. A câmera local fica com limites temporários ao compartilhar vídeo. Se ligada durante a live, publica uma camada até ser reaberta. Ao parar a live, são restaurados os parâmetros de câmera ainda sob controle do cliente.

Para investigar travadas, procure `Screen RTP` em `%APPDATA%\resenhacast-desktop\updater.log`. Eventos de baixa cadência, fila ou adaptação são locais, limitados a uma linha a cada dez segundos. `encoded` e `sent` são FPS de saída no emissor (−1 indica envio indisponível), `queue` é a média local em ms, `level` é o nível de redução de 0 a 2 e `reason` vem do WebRTC. Uma cena parada também pode gerar poucos quadros. Compare com os dados de quem assiste no mesmo horário. Essas linhas não contêm imagem, título de janela ou identidade.

## Captura de áudio no Windows

`desktop/native/resenha-audio-capture.cpp` gera `desktop/src/resenha-audio-capture.exe`, incluído em `resources/` pelo electron-builder. Versione fonte e binário juntos. O processo entrega 480 quadros estéreo float32 a 48 kHz por bloco de 10 ms. A espera usa temporizador de alta resolução com alternativas para Windows sem suporte. Os caminhos são consultados sob demanda por snapshot de processos. A thread de mixagem solicita MMCSS Audio e a busca de processos roda separadamente a cada 1,2 s. A criação e a reabertura de fontes WASAPI ainda podem bloquear durante mudanças de dispositivo.

O Electron envia PCM por MessagePort diretamente ao worker de `ScreenAudioFrames` (`MediaStreamTrackGenerator` estéreo 48 kHz em blocos de 10 ms, sem `AudioContext`), mantendo o `AudioWorklet` (`pcm-capture-worklet.js`) apenas como fallback de compatibilidade. Ao encerrar, procure `Screen PCM` em `%APPDATA%\resenhacast-desktop\updater.log`. `maxGapMs` mede o maior intervalo entre entregas do helper. A cada 15 s de processamento são atualizados os contadores locais (`underruns`, `trims` e `refillMs`), sem áudio gravado.

O Electron mantém as prioridades existentes do processo principal e da interface. O processo de áudio mantém a thread dedicada com MMCSS. Durante uma transmissão de vídeo, ao perder foco, o cliente pausa animações decorativas. Os temporizadores de mídia continuam ativos.

## Compartilhamento durante jogos

- Na publicação da tela, o cliente consulta os perfis H.264 Baseline, Main e High com packetization-mode 1 anunciados pelo WebRTC. Uma falha em um perfil permite tentar os seguintes. Só escolhe H.264 quando a consulta para a resolução e a cadência pedidas indica suporte, fluidez e eficiência. A alternativa é VP8. A negociação final depende do LiveKit e dos dispositivos. Evite deduzir aceleração pelo nome da placa ou pelo codec sozinho.
- `desktop/src/game-load.js` amostra CPU agregada com `os.cpus()` após 500 ms e a cada segundo desde o início. Envia `gpu = -1` para evitar consultas WDDM durante partidas. O WebRTC monitora `totalEncodeTime` e `qualityLimitationReason`. Sem amostra por seis segundos, prevalece o WebRTC. O valor −1 indica medição indisponível.
- Duas amostras com CPU ≥ 85% ou GPU ≥ 94% sobem um nível de redução. Cinco leituras válidas com CPU < 75% e GPU < 84% recuperam um nível. Três com CPU conhecida < 60% e GPU desconhecida ou < 70% zeram a redução por carga. Em Fluidez, 1080p pode passar por 720p e 540p. Para 720p, os alvos são 576p e 540p. Sob pressão crítica sustentada o emissor pode limitar 60 a 48 FPS ou 30 a 25 FPS.
- Após aquecimento, duas medições com fila média de pelo menos 65 ms acionam o alívio. A partir da segunda amostra, uma fila de 350 ms ou mais já basta. O ajuste considera se a fila está esvaziando, limita o corte a 35% por etapa e respeita o piso de 600 kbit/s quando permitido. Cinco leituras abaixo de 25 ms permitem recuperar até 25% por etapa. Um limite menor do SDK é respeitado. Essa espera local não mede o ping do jogo.
- As linhas `Screen RTP` incluem quadros de entrada, dimensões, custo de codificação, aceleração, bitrate, codec negociado e as cargas agregadas de CPU e GPU em porcentagem. Para investigar input lag, compare a mesma cena e as mesmas configurações sem transmissão, compartilhando a janela e compartilhando o monitor. Registre ping, tempo de quadro e, se houver instrumento, tempo entre entrada e resposta visual. Mantenha outra conta assistindo. A diferença de FPS de quem assiste não mede essa latência.

Para recompilar o monitor com o mesmo ambiente x64 do capturador de áudio, execute na raiz e versione fonte e binário juntos.

```powershell
New-Item -ItemType Directory -Force .local | Out-Null
clang-cl /nologo /std:c++17 /O2 /MT /EHsc /DUNICODE /D_UNICODE /DNOMINMAX /Brepro /clang:-fuse-ld=lld /Fe.local/rc-load.exe /Fo.local/rc-load.obj desktop/native/resenha-game-load.cpp /link /Brepro gdi32.lib
if ($LASTEXITCODE) { throw 'Falha no build do monitor' }
Copy-Item -LiteralPath .local/rc-load.exe -Destination desktop/src/resenha-game-load.exe
```

### Recompilação do capturador de áudio

Para recompilar na raiz em um terminal de desenvolvimento x64 com Windows SDK recente, MSVC CRT, clang-cl e lld no PATH (build local com LLVM 23), use PowerShell.

```powershell
New-Item -ItemType Directory -Force .local | Out-Null
clang-cl /nologo /std:c++17 /O2 /MT /EHsc /DUNICODE /D_UNICODE /DNOMINMAX /Brepro /clang:-fuse-ld=lld /Fe.local/rc-new.exe /Fo.local/rc-new.obj desktop/native/resenha-audio-capture.cpp /link /Brepro ole32.lib user32.lib uuid.lib mmdevapi.lib psapi.lib avrt.lib
if ($LASTEXITCODE) { throw 'Falha no build do helper' }
Copy-Item -LiteralPath .local/rc-new.exe -Destination desktop/src/resenha-audio-capture.exe
npm --prefix desktop run pack
Get-FileHash desktop/src/resenha-audio-capture.exe, desktop/dist/win-unpacked/resources/resenha-audio-capture.exe
```

Confira se os hashes são iguais. Valide o isolamento com duas fontes sonoras distinguíveis no Windows e um receptor separado. Compare FPS e tempo por quadro do mesmo jogo sem transmissão e com o mesmo perfil antes e depois, observando CPU, GPU, motor de codificação e voz no receptor.

## Diagnóstico de voz robótica

No aplicativo atualizado, filtre `%APPDATA%\resenhacast-desktop\updater.log` por `Voice clock` e `Voice RTP`. Os horários são UTC. Não são gravados áudio, nomes, IDs ou dispositivos nessas linhas. O diagnóstico fica local.

- `Voice clock` indica caminho (frames, context, direct), motivo e janela (focused, background, minimized, hidden). Apenas `slow` expressa uma proporção medida de áudio produzido sobre tempo real. Em `start` e `recovered`, 100% é a referência nominal. `failure` pode ter valor zero sem amostra recente. Um aviso de lentidão pode ter várias causas e não comprova falta de CPU.
- `Voice RTP` resume anomalias dos [contadores WebRTC](https://www.w3.org/TR/webrtc-stats/). txLoss é a fração de perda informada pelo receptor remoto sobre o envio do microfone. rxLost soma acréscimos de perdas de entrada. concealed e jitter são os maiores percentuais de amostras reconstruídas e variações em ms observados entre as entradas verificadas. Verifica até quatro microfones por rodada de cinco segundos, em rodízio, com intervalo mínimo de 15 s entre registros. Ausência de anomalia registrada não exclui cortes.

O [Electron](https://www.electronjs.org/docs/latest/api/browser-window) com backgroundThrottling desativado pode manter a página visível mesmo minimizada. A [Microsoft](https://learn.microsoft.com/en-us/windows/win32/api/timeapi/nf-timeapi-timebeginperiod) descreve limitações de temporizadores em janelas ocultas no Windows 11. Por isso o estado da janela é lido do processo principal apenas para diagnóstico. O aplicativo não altera o temporizador global.

## Como gerar e publicar uma nova versão do Desktop

1. Atualize `"version"` em `desktop/package.json` (ex.: `"1.0.1"`).
2. Gere o instalador Windows e o manifesto de update:
   ```bash
   cd desktop
   npm run dist:win
   ```
   Isso gera em `desktop/dist/`:
   - `ResenhaCast-Setup-<versao>.exe`
   - `ResenhaCast-Setup-<versao>.exe.blockmap`
   - `latest.yml`
3. Envie os três arquivos para a VPS em `/opt/resenhacast/data/desktop-releases/` (montado em `/app/data/desktop-releases` no contêiner, sem precisar reiniciar o servidor):
   ```bash
   scp -i ~/.ssh/ssh_beyxlab_codex -o IdentitiesOnly=yes \
     desktop/dist/latest.yml \
     desktop/dist/ResenhaCast-Setup-*.exe \
     desktop/dist/ResenhaCast-Setup-*.exe.blockmap \
     bxdeploy@187.127.55.142:/tmp/
   ssh -i ~/.ssh/ssh_beyxlab_codex -o IdentitiesOnly=yes bxdeploy@187.127.55.142 \
     'sudo install -d -m 755 /opt/resenhacast/data/desktop-releases && sudo mv /tmp/latest.yml /tmp/ResenhaCast-Setup-* /opt/resenhacast/data/desktop-releases/'
   ```
4. A partir desse momento:
   - O botão de download no site (`/api/desktop/download`) passa a entregar automaticamente o novo `.exe` listado em `latest.yml`.
   - Apps já instalados exibem a **seta verde piscante** na barra superior (ou atualizam na próxima abertura pela tela de splash).
