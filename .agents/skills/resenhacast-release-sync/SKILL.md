---
name: resenhacast-release-sync
description: "Rotina obrigatória para o projeto ResenhaCast: verificar sempre a base, commit e releases mais recentes antes de editar ou publicar, e publicar novas versões sincronizadas nas 3 plataformas (Web VPS, Desktop Windows e iOS IPA). Use em qualquer tarefa de código, release ou deploy no ResenhaCast."
---

# ResenhaCast — Checagem Anti-Versão Antiga e Release Multiplataforma

## 1. Leitura e Checagem Antes de Qualquer Ação

Nunca comece a editar código ou publicar assumindo memória antiga. Antes de agir:

1. Leia na ordem definida em `AGENTS.md`: `README.md`, `docs/ARQUITETURA.md`, `docs/ESTADO-ATUAL.md`, `CHANGELOG.md` e o guia específico (`DEPLOY.md` / `docs/DESKTOP.md` / `docs/DESENVOLVIMENTO.md`).
2. Sincronize e confira o estado mais recente sem descartar alterações locais:
   ```bash
   git fetch origin --tags
   git status -s
   git branch --show-current
   git log -n 5 --oneline
   ```
3. Verifique as versões mais recentes publicadas:
   - `desktop/package.json` (`"version"`)
   - `ios/VERSION` e `ios/project.yml` (`MARKETING_VERSION`, `CURRENT_PROJECT_VERSION`)
   - `gh release list --limit 5`
   - `docs/ESTADO-ATUAL.md` e topo de `CHANGELOG.md`
4. Antes de publicar na VPS, confira o que está realmente no ar:
   ```bash
   ssh -i ~/.ssh/ssh_beyxlab_codex -o IdentitiesOnly=yes bxdeploy@187.127.55.142 \
     'sudo docker inspect resenhacast --format "{{index .Config.Labels \"org.opencontainers.image.revision\"}}" && sudo head -n 4 /opt/resenhacast/data/desktop-releases/latest.yml'
   ```
   Confirme que o commit local a publicar é descendente direto do commit em produção — nunca sobrescreva a produção com código antigo.

---

## 2. Regra de Publicação nas 3 Plataformas (Web + Desktop + iOS)

Quando o usuário solicitar **publicar**, **mandar para prod** ou **lançar nova versão** (exceto restrição explícita a apenas uma plataforma), publique **as 3 plataformas a partir do mesmo commit validado**:

### Passo A — Incrementar versões e documentar
1. Incremente `"version"` em `desktop/package.json` (ex.: `1.0.9` → `1.0.10`).
2. Incremente `ios/VERSION`, `MARKETING_VERSION` e `CURRENT_PROJECT_VERSION` em `ios/project.yml`.
3. Atualize `CHANGELOG.md` registrando as alterações e as versões de Desktop e iOS.

### Passo B — Validar builds e testes locais
```bash
npm --prefix client run build
npm --prefix server run build
node scripts/smoke-test.mjs
```

### Passo C — Commit, pushes (GitHub + VPS bare) e tag iOS
```bash
git add <arquivos>
git commit -m "tipo: resumo da release (Desktop vX.Y.Z, iOS vA.B.C)"
REV=$(git rev-parse HEAD)
git tag ios-vA.B.C
git push origin feat/private-communities ios-vA.B.C
GIT_SSH_COMMAND="ssh -i ~/.ssh/ssh_beyxlab_codex -o IdentitiesOnly=yes" \
  git push bxdeploy@187.127.55.142:/home/bxdeploy/git/resenhacast.git feat/private-communities
```

### Passo D — Gerar e publicar Desktop Windows (`desktop/`)
```bash
# dentro de desktop/
npm run dist:win
scp -i ~/.ssh/ssh_beyxlab_codex -o IdentitiesOnly=yes \
  dist/latest.yml dist/ResenhaCast-Setup-X.Y.Z.exe dist/ResenhaCast-Setup-X.Y.Z.exe.blockmap \
  bxdeploy@187.127.55.142:/tmp/
ssh -i ~/.ssh/ssh_beyxlab_codex -o IdentitiesOnly=yes bxdeploy@187.127.55.142 \
  'sudo install -d -m 755 /opt/resenhacast/data/desktop-releases && sudo mv /tmp/latest.yml /tmp/ResenhaCast-Setup-X.Y.Z.exe* /opt/resenhacast/data/desktop-releases/'
```

### Passo E — Publicar Web na VPS (conforme `DEPLOY.md`)
- Nunca usar `docker compose down`, `--remove-orphans`, prune global ou alterar `/etc/caddy/Caddyfile`.
- Nunca publicar sem o volume `/opt/resenhacast/data:/app/data`.
- Fazer antes da troca: `git archive "$REV"`, `docker build`, tag + `docker image save` da imagem anterior, tar de config, backup consistente SQLite (`docker exec resenhacast node dist/backup.js ...`) e teste em contêiner isolado `resenhacast-check-$STAMP`.
- Atualizar somente o app com `docker compose -p vps -f "$RELEASE/vps/compose.app.yml" up -d --no-deps resenhacast`.
- Confirmar `resenhacast` `running healthy`, `livekit` e `caddy` ativos, `/health` local e HTTPS `200` e `https://app.resenhacast.online/desktop-updates/latest.yml`.

### Passo F — Confirmar build e Release iOS no GitHub Actions
```bash
gh run list --workflow=ios-ipa.yml --limit 3
gh run watch <RUN_ID> --exit-status
gh release view ios-vA.B.C --json url,assets
```
Atualize `docs/ESTADO-ATUAL.md` após a publicação com o commit, image ID, caminho de backup e versões de Desktop e iOS verificadas.
