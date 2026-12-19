# ResenhaCast — desenvolvimento e operação

Aplicação de comunicação privada: contas, servidores por convite, categorias, canais de texto/voz, câmera e compartilhamento de tela. React/TypeScript/Vite no navegador, Node/Express/WebSocket, SQLite para persistência e LiveKit SFU para mídia.

Recuperado da VPS em **19/09/2026**. A reestruturação em comunidades foi publicada em **20/09/2026 às 04:07 UTC**, commit `47ec310`, branch `feat/private-communities`. Produção usa contas e SQLite persistente. Veja o registro em `docs/ESTADO-ATUAL.md`.

## Leitura inicial

Última verificação em **19/12/2026 03:21 UTC**. Web em `90d7bdc`, Desktop Windows `1.0.12` e iOS `1.0.4`. A branch `feat/private-communities` já inclui `4dbc6b3`. Consulte [o estado verificado](docs/ESTADO-ATUAL.md) antes de publicar. Banco em schema **v8**. Backups precisam incluir também `data/uploads`.

Antes de qualquer tarefa, leia [AGENTS.md](AGENTS.md), este README, [contexto técnico](docs/ARQUITETURA.md), [estado verificado](docs/ESTADO-ATUAL.md) e [histórico](CHANGELOG.md). Antes de editar ou publicar, confirme sempre a release e o commit mais recentes (ver regra anti-versão antiga em [AGENTS.md](AGENTS.md)). Para executar comandos de desenvolvimento, consulte [DESENVOLVIMENTO.md](docs/DESENVOLVIMENTO.md). Para acessar produção ou publicar nas 3 plataformas (Web, Desktop e iOS), leia [DEPLOY.md](DEPLOY.md) e [DESKTOP.md](docs/DESKTOP.md).

| Documento | Conteúdo |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Regras persistentes, checagem de versão mais recente e deploy nas 3 plataformas |
| [Arquitetura](docs/ARQUITETURA.md) | Componentes, estado, mídia, arquivos e invariantes |
| [Protocolo](docs/PROTOCOLO.md) | HTTP, WebSocket, permissões, limites e eventos |
| [Desenvolvimento](docs/DESENVOLVIMENTO.md) | Instalação, configuração, build e testes |
| [Deploy](DEPLOY.md) | SSH, infraestrutura, releases Web/Desktop/iOS, atualização e rollback |
| [iPhone](docs/IOS.md) | Ajustes nativos, links e menções, IPA, assinatura, ReplayKit e testes de mídia |
| [Desktop](docs/DESKTOP.md) | App Electron Windows, auto-updater, WASAPI e geração de `.exe` |
| [Operação](docs/OPERACAO.md) | Diagnóstico, backups, recuperação e incidentes |
| [Estado atual](docs/ESTADO-ATUAL.md) | Evidências datadas, diferenças e problemas conhecidos |
| [Versionamento](docs/VERSIONAMENTO.md) | Git local/GitHub/VPS, branches, tags e releases |
| [Changelog](CHANGELOG.md) | Alterações feitas a partir da recuperação |
| [Legado](docs/legacy/README-LEGADO.md) | Documentos originais preservados, com informações antigas |

## Ambientes

| Ambiente | Endereço/caminho |
| --- | --- |
| Pasta de trabalho (PC Windows) | `F:\resnehudo` |
| Site | `https://app.resenhacast.online` |
| SFU | `wss://livekit.resenhacast.online` |
| VPS | `bxdeploy@187.127.55.142` — Ubuntu 24.04.4 |
| Instalação recuperada | `/opt/resenhacast` |
| GitHub (origin + CI iOS `.ipa`) | `https://github.com/ThaNogueira/resenhacast.git` |
| Git remoto bare na VPS | `bxdeploy@187.127.55.142:/home/bxdeploy/git/resenhacast.git` |
| Auto-updater Desktop | `https://app.resenhacast.online/desktop-updates/latest.yml` |
| Releases iOS (`.ipa`) | GitHub Releases com tag `ios-v*` (workflow `.github/workflows/ios-ipa.yml`) |

`git push` guarda código no GitHub/VPS; não reinicia o site sozinho (exceto tags `ios-v*` e commits em `ios/`, que disparam o workflow do `.ipa` no GitHub Actions). O HTTPS efetivo é fornecido pelo serviço **Caddy do sistema**, compartilhado com outros sites. O antigo contêiner `caddy` está em conflito com ele; veja o estado atual.

## Começar a trabalhar

Use Node 22.16+ ou 24 e npm. Há dois projetos npm independentes, em `client` e `server`.

```powershell
cd F:\resnehudo\server
npm ci
npm run dev
```

Em outro terminal:

```powershell
cd F:\resnehudo\client
npm ci
npm run dev
```

Abra `http://localhost:5173` e crie uma conta. Sem as três variáveis `LIVEKIT_*`, contas/servidores/chat funcionam, mas entrar em voz retorna um erro explícito. O SQLite é criado em `server/data/resenhacast.sqlite` quando executado dentro de `server`. A configuração da VPS não foi copiada. Node não carrega `.env` automaticamente; consulte o guia de desenvolvimento.

## Escopo desta recuperação

Código-fonte, manifests, configurações exemplificativas e documentação estão versionados. Segredos, certificados, dependências e builds ficam fora do Git. O histórico anterior não existia no diretório da VPS. O Git começa no snapshot importado. A infraestrutura em execução foi inspecionada; esta preparação não publica uma nova versão da aplicação.
