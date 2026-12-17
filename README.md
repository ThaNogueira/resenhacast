# ResenhaCast — desenvolvimento e operação

Aplicação de comunicação privada: contas, servidores por convite, categorias, canais de texto/voz, câmera e compartilhamento de tela. React/TypeScript/Vite no navegador, Node/Express/WebSocket, SQLite para persistência e LiveKit SFU para mídia.

Recuperado da VPS em **19/09/2026**. A reestruturação em comunidades foi publicada em **20/09/2026 às 04:07 UTC**, commit `47ec310`, branch `feat/private-communities`. Produção usa contas e SQLite persistente. Veja o registro em `docs/ESTADO-ATUAL.md`.

## Leitura inicial

Atualização de produção: **17/12/2026 12:56 BRT**, commit `e1db2db`, inclui estúdio **Aparência** com prévias em mockup dos 5 temas, prévia ao vivo, customizações completas da interface (bordas, avatares, sombras, relevo 3D, vidro, densidade, layout encaixado/flutuante, estilo de mensagens, fonte e restauração ao padrão) e correção do botão de desbloqueio de áudio remoto (sobre dock de voz persistente com `RNNoise` WASM, tema grafite escuro, abas, DMs, perfis, UX mobile e embeds). Banco em schema **v4**; backups precisam incluir também `data/uploads`.

Antes de qualquer tarefa, leia [AGENTS.md](AGENTS.md), este README, [contexto técnico](docs/ARQUITETURA.md), [estado verificado](docs/ESTADO-ATUAL.md) e [histórico](CHANGELOG.md). Para executar comandos de desenvolvimento, consulte [DESENVOLVIMENTO.md](docs/DESENVOLVIMENTO.md). Para acessar produção, leia [DEPLOY.md](DEPLOY.md).

| Documento | Conteúdo |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Regras persistentes para assistentes que trabalham nesta pasta |
| [Arquitetura](docs/ARQUITETURA.md) | Componentes, estado, mídia, arquivos e invariantes |
| [Protocolo](docs/PROTOCOLO.md) | HTTP, WebSocket, permissões, limites e eventos |
| [Desenvolvimento](docs/DESENVOLVIMENTO.md) | Instalação, configuração, build e testes |
| [Deploy](DEPLOY.md) | SSH, infraestrutura, releases, atualização e rollback |
| [Operação](docs/OPERACAO.md) | Diagnóstico, backups, recuperação e incidentes |
| [Estado atual](docs/ESTADO-ATUAL.md) | Evidências datadas, diferenças e problemas conhecidos |
| [Versionamento](docs/VERSIONAMENTO.md) | Git local/remoto, branches, tags e cópia externa |
| [Changelog](CHANGELOG.md) | Alterações feitas a partir da recuperação |
| [Legado](docs/legacy/README-LEGADO.md) | Documentos originais preservados, com informações antigas |

## Ambientes

| Ambiente | Endereço/caminho |
| --- | --- |
| Pasta de trabalho | `F:\resnehudo` |
| Site | `https://app.resenhacast.online` |
| SFU | `wss://livekit.resenhacast.online` |
| VPS | `bxdeploy@187.127.55.142` — Ubuntu 24.04.4 |
| Instalação recuperada | `/opt/resenhacast` |
| Git remoto privado | `bxdeploy@187.127.55.142:/home/bxdeploy/git/resenhacast.git` |

O repositório remoto é um Git bare na VPS, sem interface GitHub e sem deploy automático. `git push` guarda código; não reinicia o site. O HTTPS efetivo é fornecido pelo serviço **Caddy do sistema**, compartilhado com outros sites. O antigo contêiner `caddy` está em conflito com ele; veja o estado atual.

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
