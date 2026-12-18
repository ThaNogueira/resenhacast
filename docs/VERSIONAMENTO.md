# Git, releases e backup do código

## Repositórios

- **GitHub (`origin`):** `https://github.com/ThaNogueira/resenhacast.git` (branch ativa `feat/private-communities`, tags `ios-v*` que disparam `.github/workflows/ios-ipa.yml`).
- **Remoto bare na VPS:** `bxdeploy@187.127.55.142:/home/bxdeploy/git/resenhacast.git` (guarda objetos/refs para o build Docker descrito em `DEPLOY.md`, permissão `700`, sem deploy automático).

Para enviar à VPS a partir de qualquer clone com a chave SSH autorizada:

```bash
GIT_SSH_COMMAND="ssh -i ~/.ssh/ssh_beyxlab_codex -o IdentitiesOnly=yes" git push bxdeploy@187.127.55.142:/home/bxdeploy/git/resenhacast.git feat/private-communities
```

Não adicionar chaves SSH ao Git.

## Regra anti-versão antiga e sincronização de releases

Antes de editar código ou publicar:

1. Execute `git fetch origin --tags` e `git log -n 5 --oneline`.
2. Confira a release mais recente em `docs/ESTADO-ATUAL.md`, `CHANGELOG.md`, `desktop/package.json`, `ios/VERSION`, `ios/project.yml` e `gh release list --limit 5`.
3. Ao publicar uma nova versão do ResenhaCast, sincronize **todas as 3 plataformas** a partir do mesmo commit:
   - **Web:** `REV` exato em `DEPLOY.md`.
   - **Desktop (`desktop/package.json`):** bump SemVer (ex.: `1.0.9` → `1.0.10`) + `npm run dist:win` + upload para `/opt/resenhacast/data/desktop-releases/`.
   - **iOS (`ios/VERSION` + `ios/project.yml`):** bump de versão e `CURRENT_PROJECT_VERSION`, mais tag `ios-v<versao>` enviada ao `origin` para o GitHub Actions gerar e publicar o `.ipa`.

## Fluxo diário

```bash
git status
git fetch origin --tags
git pull --ff-only
# editar, validar client/server build + node scripts/smoke-test.mjs e atualizar CHANGELOG.md
git add <arquivos>
git commit -m "tipo: descreva a mudança"
git push origin feat/private-communities
```

Não reescrever tags já publicadas (`ios-v*`). Deploy usa o SHA completo do commit e a imagem `resenhacast:<SHA>`, conforme `DEPLOY.md`.

## Backup e migração

```bash
git bundle create .local/resenhacast-all.bundle --all
git bundle verify .local/resenhacast-all.bundle
```

Guarde uma cópia desse bundle em armazenamento separado da VPS. Ele inclui histórico/branches/tags, mas não inclui segredos, dependências, imagem Docker, volumes, salas em RAM ou configurações do sistema.
