# ResenhaCast — desenvolvimento e operação

Aplicação web de salas para conversar, compartilhar câmera e tela, trocar mensagens e reações. Sem contas de usuário ou banco de dados. React/TypeScript no navegador, Node/Express/WebSocket para controle e LiveKit SFU para mídia.

Este repositório foi recuperado de `/opt/resenhacast` na VPS em **19/09/2026**. A versão funcional se identifica no código como **v7**, mas os `package.json` continuam em `1.0.0`. As tags Git novas identificam a recuperação e a preparação do desenvolvimento; não comprovam qual commit gerou a imagem antiga.

## Leitura inicial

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

Use Node 22 e npm. Há dois projetos npm independentes, em `client` e `server`.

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

Abra `http://localhost:5173`. Sem configurar as três variáveis `LIVEKIT_*`, salas/chat funcionam, mas áudio e vídeo não. A configuração da VPS não foi copiada para o PC. O servidor não carrega `.env` automaticamente; o guia de desenvolvimento mostra como carregá-lo explicitamente e como usar um LiveKit de desenvolvimento.

## Escopo desta recuperação

Código-fonte, manifests, configurações exemplificativas e documentação estão versionados. Segredos, certificados, dependências e builds ficam fora do Git. O histórico anterior não existia no diretório da VPS. O Git começa no snapshot importado. A infraestrutura em execução foi inspecionada; esta preparação não publica uma nova versão da aplicação.
