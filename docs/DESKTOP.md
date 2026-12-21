# ResenhaCast Desktop (Windows) e Auto-Updater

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

No Windows, Automático usa Fluidez também a 30 FPS. Nitidez preserva a preferência por resolução. Há uma única codificação WebRTC com prioridade média para vídeo e alta para áudio. A cada dois segundos o monitor compara quadros de entrada, codificados e enviados, custo de codificação e atraso médio de envio por pacote. Duas amostras de pressão reduzem a captura em um nível, seis amostras saudáveis recuperam um nível. O ajuste vale só para a transmissão. Em Fluidez a 30 FPS, o primeiro ajuste tenta manter 30 FPS com menos pixels e o segundo solicita 24 FPS.

Para investigar travadas, procure `Screen RTP` em `%APPDATA%\resenhacast-desktop\updater.log`. Eventos de baixa cadência, fila ou adaptação são locais, limitados a uma linha a cada dez segundos. `encoded` e `sent` são FPS de saída no emissor (−1 indica envio indisponível), `queue` é a média local em ms, `level` é o nível de redução de 0 a 2 e `reason` vem do WebRTC. Uma cena parada também pode gerar poucos quadros. Compare com os dados de quem assiste no mesmo horário. Essas linhas não contêm imagem, título de janela ou identidade.

## Captura de áudio no Windows

`desktop/native/resenha-audio-capture.cpp` gera `desktop/src/resenha-audio-capture.exe`, incluído em `resources/` pelo electron-builder. Versione fonte e binário juntos. O processo entrega 480 quadros estéreo float32 a 48 kHz por bloco de 10 ms. A espera usa temporizador de alta resolução com alternativas para Windows sem suporte. Os caminhos são consultados sob demanda por snapshot de processos. A thread de mixagem solicita MMCSS Audio e a busca de processos roda separadamente a cada 1,2 s. A criação e a reabertura de fontes WASAPI ainda podem bloquear durante mudanças de dispositivo.

O Electron envia PCM por MessagePort ao AudioWorklet, com o caminho via interface para versões antigas ou sem confirmação do canal direto. A fila começa em 30 ms e pode aumentar até 80 ms após esvaziamentos. Acima de 120 ms acumulados conserva os 40 a 80 ms mais recentes. Ao encerrar, procure `Screen PCM` em `%APPDATA%\resenhacast-desktop\updater.log`. `maxGapMs` mede o maior intervalo entre entregas do helper. A cada 15 s de processamento o worklet atualiza o total de esvaziamentos (`underruns`), descartes de fila antiga (`trims`) e a espera de reposição (`refillMs`). A última amostra pode faltar em sessões curtas. São contadores locais, sem áudio gravado.

Durante a transmissão, `stream-priority.js` tenta passar o processo principal e o renderer de Normal para Acima do normal. Só restaura os que alterou e ainda estão nesse nível. O jogo e a GPU mantêm as configurações do usuário.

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
