# Instruções para qualquer assistente neste repositório

## Leitura obrigatória antes de agir

Antes de executar comandos de tarefa, editar código, instalar dependências ou acessar a VPS, leia por completo, nesta ordem:

1. `README.md`.
2. `docs/ARQUITETURA.md`.
3. `docs/ESTADO-ATUAL.md`.
4. `CHANGELOG.md`.
5. `docs/DESENVOLVIMENTO.md` para execução local; `DEPLOY.md` e `docs/OPERACAO.md` para SSH, diagnóstico remoto, infraestrutura ou publicação; `docs/PROTOCOLO.md` para salas, signaling ou moderação.

Os comandos necessários para ler estes documentos são a exceção à regra de leitura prévia. Se faltar contexto ou algum arquivo, identifique a lacuna. Em nova sessão ou após perda de contexto, retome a leitura antes de agir. Não confunda documentação histórica em `docs/legacy` com configuração operacional atual.

## Contexto que precisa ser preservado

- O caminho ativo é `main.tsx` → `Workspace.tsx` → `livekit.ts`. Reutilizamos mídia/componentes da v7. `App.tsx`, mesh e o handler de salas antigo são referências sem rota ativa; não restaurar acesso anônimo por engano.
- Contas, sessões, servidores privados, canais, convites e mensagens ficam em SQLite (`server/src/database.ts`). Presença e chamada ficam em memória. Reiniciar desconecta chamadas, mas preserva usuários e histórico. Nunca publicar sem o volume de dados configurado.
- Autorização de membership/owner é obrigatória no backend. Cookie HttpOnly, validação de origem/header e sessão no WebSocket devem ser preservados. Toda alteração do schema precisa de nova migration; nunca editar migration já publicada.
- A VPS hospeda outros projetos. O Caddy do sistema é compartilhado. Não executar `docker compose down`, `--remove-orphans`, limpeza global do Docker, mudanças globais de firewall ou substituir `/etc/caddy/Caddyfile` em uma atualização comum da aplicação.
- `git push` não é deploy. Uma solicitação de documentação, análise ou mudança local não inclui publicar a aplicação. Quando o usuário pedir deploy, siga o procedimento já documentado, confirme o commit, faça os backups e verifique o resultado.
- Nunca colocar `.env`, `livekit.yaml` real, chaves SSH, tokens, senhas, dados de sessões ou certificados em commits, logs de ferramentas ou documentação. Não imprimir `docker inspect` completo ou `docker compose config` interpolado com segredos.
- Chave SSH fica fora do projeto. Use a identidade configurada em `.git/config` ou a indicada em `DEPLOY.md`; não copiar seu conteúdo.
- Não tratar o código importado como prova de equivalência com a imagem em execução. A imagem antiga foi construída sem lockfiles no diretório fonte.

## Fluxo de trabalho

Depois da leitura, verifique `git status`, branch e alterações do usuário. Preserve trabalho existente. Leia os módulos afetados e use a implementação como evidência quando comentários antigos divergirem. Implemente somente o escopo solicitado. Use os lockfiles e `npm ci`; atualizações de dependências precisam ser intencionais.

Execute builds de cliente e servidor ao mudar TypeScript, manifests ou build. Use `node scripts/smoke-test.mjs` para mudanças no protocolo/servidor. Alterações de mídia precisam de validação com dois navegadores/dispositivos e devem informar claramente quando esse teste não foi feito. Não usar usuários reais de produção como teste.

Ao concluir mudanças relevantes, atualize `CHANGELOG.md` e os documentos afetados. Atualize o estado datado somente com evidências novas. Relate arquivos alterados, verificações e limitações. Não invente testes, deploys ou garantias de segurança. Não criar novas regras de aprovação além do necessário para o pedido do usuário.

Este arquivo estabelece a rotina de trabalho para agentes que respeitam `AGENTS.md`; não é um bloqueio técnico capaz de controlar qualquer ferramenta externa.
