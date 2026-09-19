# Histórico

## v0.1.1 — preparação local e documentação — 2026-09-19

- Documentação interna refeita a partir de leitura do código e inspeção SSH: arquitetura, protocolo, desenvolvimento, estado atual, operação, Git, deploy e rollback.
- `AGENTS.md` define leitura prévia obrigatória e manutenção desse contexto nas próximas tarefas.
- Guias antigos preservados em `docs/legacy`; link de compatibilidade `DEPLOY-VPS.md` mantido para mensagens do app.
- Git remoto privado criado na VPS e conectado à cópia local; sem hook de deploy.
- Lockfiles npm adicionados para cliente e servidor; Dockerfile passa a usar `npm ci`.
- Exemplos sanitizados de LiveKit/Caddy e manifesto app-only para releases sem gerenciar serviços compartilhados.
- Smoke test local de HTTP/WebSocket adicionado e aprovado: HTML/health, criação/entrada em sala, chat, transferência de host, senha incorreta/correta de sala pública e encerramento.
- Builds do cliente (`tsc && vite build`, Vite 5.4.21) e servidor (`tsc`) aprovados. Vite avisou sobre bundle JS de 771,38 kB minificado (213,13 kB gzip); otimização de chunks fica para trabalho futuro.
- SHA256 do servidor compilado localmente coincide com `/app/dist/index.js` da imagem em produção. Isso comprova correspondência desse arquivo, não da árvore inteira de dependências/frontend.
- Docker não está disponível neste PC; build da imagem, execução do novo fluxo de deploy/rollback e teste audiovisual real não foram realizados.
- `npm ci` aprovado em ambos os projetos; manifesto app-only validado com `docker compose config --quiet` na VPS, sem subir serviços.
- Integridade SHA256 aprovada para os 21 arquivos originais de cliente/servidor; 18 links da documentação atual conferidos. Arquivos versionados conferidos para exclusão de segredos/certificados/dependências.
- Nenhuma alteração funcional nos fontes da aplicação; nenhum deploy/reinício de produção.

## v0.1.0-import — recuperação — 2026-09-19

- Snapshot importado de `/opt/resenhacast` para `F:\resnehudo`, commit `d9c3419`.
- Segredos reais, certificados e dependências excluídos da importação/versionamento.
- Esta tag não recupera histórico anterior nem comprova equivalência da imagem antiga.
