# ResenhaCast Desktop (Windows) e Auto-Updater

## Visão geral

O cliente desktop em `desktop/` empacota o ResenhaCast em Electron (`electron-builder` + NSIS para Windows x64), com:

- **Aceleração de hardware e baixa latência**: flags `enable-gpu-rasterization`, `disable-renderer-backgrounding` e `disable-background-timer-throttling` para manter voz, vídeo e WebSocket ativos mesmo com jogos em tela cheia.
- **Splash / Updater na inicialização (`desktop/src/splash.html`)**: ao abrir o aplicativo, verifica `https://app.resenhacast.online/desktop-updates/latest.yml`. Se houver atualização, baixa com barra de progresso e reinicia já atualizado.
- **Seta verde piscante no app**: verificações periódicas em segundo plano (a cada 15 min) baixam atualizações silenciosamente e exibem uma seta verde piscante na barra superior do app. Ao clicar, o app fecha, aplica o update e reabre na nova versão.
- **Compartilhamento de tela exclusivo de PC (`DesktopScreenPicker`)**: usa `desktopCapturer` + `setDisplayMediaRequestHandler` com áudio loopback do sistema no Windows, abas **Telas** e **Janelas**, resolução (`720p`/`1080p`/`1440p`/`Nativa`), FPS (`30`/`60`), foco e slider de volume do áudio compartilhado.
- **Bandeja do sistema (Tray)**: fechar a janela minimiza para a bandeja; menu com Abrir, Verificar atualizações e Sair.
- **Instalador NSIS customizado**: ícone `.ico`, bitmaps `installerHeader.bmp` / `installerSidebar.bmp` e `installer.nsh` na estética escura/ciano do ResenhaCast.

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
