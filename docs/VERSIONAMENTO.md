# Git, releases e backup do código

## Repositórios

Local: `F:\resnehudo`. Remoto privado criado nesta recuperação: `bxdeploy@187.127.55.142:/home/bxdeploy/git/resenhacast.git`. É bare: guarda objetos/refs e não tem diretório de trabalho ou hook de deploy. A pasta do repositório remoto tem permissão 700. Usuários com root na VPS podem acessá-lo.

Foi configurado `core.sshCommand` somente no repositório local, com a chave `C:/Users/tharc/.ssh/ssh_beyxlab_codex.txt`, `IdentitiesOnly=yes` e `BatchMode=yes`. Chave e configurações de autenticação não foram adicionadas ao Git.

Não havia identidade Git configurada no PC. Os commits de recuperação usam a identidade técnica explícita `ResenhaCast Automation <resenhacast-automation@users.noreply.local>`, somente neste repositório. Antes dos seus commits, se desejar:

```powershell
git config user.name 'Seu Nome'
git config user.email 'seu-email'
```

## Fluxo diário

```powershell
cd F:\resnehudo
git status
git pull --ff-only
git switch -c feat/nome-da-mudanca
# editar, testar e atualizar documentos
git add caminho/do/arquivo
git diff --cached
git commit -m 'feat: descreva a mudança'
git push -u origin feat/nome-da-mudanca
```

Após revisão local, integrar à main (`git switch main`, `git merge --ff-only feat/nome-da-mudanca` quando possível) e enviar com `git push origin main`. Se não houver fast-forward, revisar divergência; não forçar push para contornar.

Crie tag anotada somente em commit testado: `git tag -a v0.2.0 -m 'Descrição da release'`, depois `git push origin v0.2.0`. A versão funcional legada v7 não equivale ao SemVer dos manifests. Não reescrever tags publicadas. Deploy usa o SHA completo do commit e a imagem `resenhacast:<SHA>`, conforme `DEPLOY.md`.

## Clonar em outro computador

```powershell
git -c core.sshCommand='ssh -i C:/caminho/da/chave -o IdentitiesOnly=yes' clone bxdeploy@187.127.55.142:/home/bxdeploy/git/resenhacast.git
```

A chave precisa estar disponível/autorizada fora do repositório. Depois configure `core.sshCommand` no clone. Não desativar a checagem de host SSH.

## Backup e migração

```powershell
git bundle create .local/resenhacast-all.bundle --all
git bundle verify .local/resenhacast-all.bundle
```

Guarde uma cópia desse bundle em armazenamento separado da VPS. Ele inclui histórico/branches/tags, mas não inclui segredos, dependências, imagem Docker, volumes, salas em RAM ou configurações do sistema.

Se depois criar um GitHub/GitLab privado, pode manter o remoto VPS como `vps` (`git remote rename origin vps`), adicionar o novo `origin`, enviar `main` e tags. O Git bare na VPS não é GitHub e não fornece PRs, CI ou interface web.
