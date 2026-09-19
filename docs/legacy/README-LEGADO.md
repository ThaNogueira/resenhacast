# Documentação histórica

Arquivos desta pasta foram copiados da VPS e preservados como referência. Misturam fases v2/P2P, NAS e v7/LiveKit. Não são instruções atuais de produção. Em particular, não executar os exemplos de `docker compose down`, substituição de Caddy ou configuração de firewall sem consultar o runbook atual.

Documentação vigente: `../../README.md`, `../../DEPLOY.md`, `../ARQUITETURA.md`, `../ESTADO-ATUAL.md` e `../OPERACAO.md`.

`docker-compose.vps.yml` é a definição antiga, com build relativo ao antigo diretório `vps`, LiveKit `latest` e Caddy Docker. Foi movida apenas como evidência; não é executável diretamente desta pasta. `Caddyfile.template` preserva os domínios de exemplo encontrados.
