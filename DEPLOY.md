# Deploy e rollback — VPS existente

Este runbook foi preparado a partir da inspeção de 19/09/2026. O primeiro deploy pelo novo fluxo **ainda não foi executado**. O pedido de recuperação/documentação criou o Git remoto, mas não alterou a aplicação em execução.

## Acesso e responsabilidades

No PowerShell:

```powershell
ssh -i 'C:\Users\tharc\.ssh\ssh_beyxlab_codex.txt' -o IdentitiesOnly=yes bxdeploy@187.127.55.142
```

O caminho efetivamente existente é `ssh_beyxlab_codex.txt`, não os subdiretórios sugeridos pelas barras extras da mensagem original. `bxdeploy` possui sudo não interativo. Não versionar nem exibir a chave.

| Recurso | Local |
| --- | --- |
| Git remoto | `/home/bxdeploy/git/resenhacast.git` |
| Fontes/configuração antigas | `/opt/resenhacast` |
| Segredos da aplicação | `/opt/resenhacast/.env` |
| LiveKit real | `/opt/resenhacast/vps/livekit.yaml` |
| Proxy efetivo compartilhado | `/etc/caddy/Caddyfile`, serviço systemd `caddy` |
| Novas releases, após primeiro deploy | `/opt/resenhacast-releases/<SHA>-<data>` |
| Backups, após primeiro deploy | `/opt/resenhacast-backups/<data>` |

Novas releases usam `vps/compose.app.yml`, somente serviço `resenhacast`, projeto Compose `vps`, porta `127.0.0.1:3000:3000`. O SFU e Caddy continuam externos a esse arquivo. Manter o nome do projeto é importante porque o contêiner antigo já pertence ao projeto `vps`.

O Compose pode avisar que `livekit` e `caddy` são órfãos em relação ao arquivo reduzido. **Não usar `--remove-orphans`**. Não usar `down` nem subir o Compose histórico. O Caddy Docker antigo tem conflito conhecido, mas uma atualização do app não exige alterar esse serviço.

## 1. Preparar código local

Leia AGENTS e documentos, revise `git status`, execute builds e smoke test em `docs/DESENVOLVIMENTO.md`, faça commit e envie `main`/tag ao remoto. Anote `git rev-parse HEAD`. Não publicar arquivos não commitados nem segredos.

`git push` não publica a aplicação. O deploy abaixo é a etapa que substitui o contêiner e desconecta sessões. Use uma janela adequada; consulte `/health` antes. O estado das salas não é recuperável por rollback.

## 2. Inspeção e preparação na VPS

Após SSH, entre num shell root com `sudo -i`. Os blocos abaixo são **Bash na VPS**, não PowerShell. Mantenha o mesmo shell para preservar variáveis. Substitua o SHA pelo commit testado e enviado; a validação rejeita o placeholder.

```bash
set -euo pipefail
REPO=/home/bxdeploy/git/resenhacast.git
REV=COLE_O_SHA_COMPLETO_DE_40_CARACTERES
[[ "$REV" =~ ^[0-9a-f]{40}$ ]]
git -c safe.directory="$REPO" --git-dir="$REPO" cat-file -e "$REV^{commit}"
test -s /opt/resenhacast/.env
docker inspect resenhacast --format '{{.State.Status}} {{.Image}}'
docker inspect livekit --format '{{.State.Status}} {{.Image}}'
systemctl is-active caddy
curl --fail --silent --show-error http://127.0.0.1:3000/health
curl --fail --silent --show-error https://app.resenhacast.online/health
df -h /opt /var/lib/docker
```

Se houver salas/peers, coordene o impacto da reinicialização. Confirme espaço para build e cópia de imagem. Não imprimir `.env` nem executar `docker inspect` completo. Confirme que a porta interna continua 3000, TLS termina no Caddy e o SFU atual está operacional. Se o arranjo mudou, atualize o runbook antes de executá-lo.

## 3. Extrair release imutável e construir

```bash
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
RELEASE="/opt/resenhacast-releases/$REV-$STAMP"
BACKUP="/opt/resenhacast-backups/$STAMP"
IMAGE="resenhacast:$REV"
ROLLBACK_IMAGE="resenhacast:rollback-$STAMP"
install -d -m 700 /opt/resenhacast-releases /opt/resenhacast-backups
mkdir -m 700 "$RELEASE" "$BACKUP"
git -c safe.directory="$REPO" --git-dir="$REPO" archive "$REV" | tar -x -C "$RELEASE"
test -f "$RELEASE/client/package-lock.json"
test -f "$RELEASE/server/package-lock.json"
test -f "$RELEASE/vps/compose.app.yml"
docker build --label "org.opencontainers.image.revision=$REV" -t "$IMAGE" "$RELEASE"
```

Não reaplicar os diretórios de release sobre `/opt/resenhacast`; esse diretório conserva configuração/segredos e fontes antigas. Após a primeira publicação, a referência correta de fonte é a release identificada pela label da imagem e pelo registro de deploy. O build usa lockfiles, mas a base `node:22-alpine` não tem digest fixado. Guardar a imagem é necessário para rollback exato.

## 4. Preservar a versão anterior

```bash
OLD_IMAGE=$(docker inspect resenhacast --format '{{.Image}}')
docker image tag "$OLD_IMAGE" "$ROLLBACK_IMAGE"
docker image save "$ROLLBACK_IMAGE" | gzip > "$BACKUP/app-image.tar.gz"
tar -czf "$BACKUP/config-and-original-source.tar.gz" -C / opt/resenhacast etc/caddy/Caddyfile
cp "$RELEASE/vps/compose.app.yml" "$BACKUP/compose.app.yml"
printf 'commit=%s\nrelease=%s\nimage=%s\nprevious_image=%s\nrollback_image=%s\n' \
  "$REV" "$RELEASE" "$IMAGE" "$OLD_IMAGE" "$ROLLBACK_IMAGE" > "$BACKUP/deploy-record.txt"
```

O tar de configuração contém segredos, portanto permanece em diretório root 700 e deve ir somente para backup privado/criptografado. Não adicionar ao Git. O Git é uma cópia do código, não das configurações reais nem das imagens. O tar contém o Caddyfile compartilhado para recuperação; não restaurá-lo indiscriminadamente por causa de uma falha da aplicação.

## 5. Testar a imagem antes da troca

Use um contêiner temporário sem portas publicadas nem credenciais do SFU. O teste comprova inicialização/HTTP, não mídia. O nome deve estar livre; se já existir, inspecione antes de continuar.

```bash
CHECK="resenhacast-check-$STAMP"
docker run -d --name "$CHECK" -e PORT=3000 "$IMAGE"
CHECK_OK=0
for attempt in $(seq 1 20); do
  if docker exec "$CHECK" wget -qO- http://127.0.0.1:3000/health; then
    CHECK_OK=1
    break
  fi
  sleep 1
done
docker rm -f "$CHECK"
test "$CHECK_OK" = 1
```

Em caso de falha anterior à remoção, remova somente o contêiner temporário criado neste passo. Não usar limpeza global. Pare o deploy se o check não passar.

## 6. Publicar somente o aplicativo

```bash
export RESENHACAST_IMAGE="$IMAGE"
export RESENHACAST_ENV_FILE=/opt/resenhacast/.env
docker compose -p vps -f "$RELEASE/vps/compose.app.yml" config --quiet
docker compose -p vps -f "$RELEASE/vps/compose.app.yml" up -d --no-deps resenhacast
docker inspect resenhacast --format '{{.State.Status}} {{json .State.Health}}'
docker inspect resenhacast --format '{{index .Config.Labels "com.docker.compose.project.config_files"}}'
curl --fail --silent --show-error --retry 10 --retry-connrefused --retry-delay 2 http://127.0.0.1:3000/health
curl --fail --silent --show-error --retry 5 --retry-delay 2 https://app.resenhacast.online/health
```

O healthcheck Docker pode ficar `starting` durante a inicialização. Aguarde `healthy`; se cair ou falhar, use rollback. Valide também site carregando, WebSocket conectado e dois dispositivos com áudio/vídeo/tela. Verifique `livekit` e o Caddy do sistema continuando ativos. Registre SHA, image ID, data, verificações e o caminho do backup em `CHANGELOG.md`/registro de operação; não inventar aprovação de mídia só porque `/health` retornou 200.

## 7. Rollback

No mesmo shell, com as variáveis acima, ou em novo shell após recuperar **os valores exatos** de `deploy-record.txt` do backup escolhido:

```bash
# Se a imagem ainda existe localmente, nao precisa executar image load.
# Se foi removida, recupere do backup:
# docker image load -i "$BACKUP/app-image.tar.gz"
export RESENHACAST_IMAGE="$ROLLBACK_IMAGE"
export RESENHACAST_ENV_FILE=/opt/resenhacast/.env
docker compose -p vps -f "$BACKUP/compose.app.yml" up -d --no-deps resenhacast
curl --fail --silent --show-error --retry 10 --retry-connrefused --retry-delay 2 http://127.0.0.1:3000/health
curl --fail --silent --show-error --retry 5 --retry-delay 2 https://app.resenhacast.online/health
```

Esse rollback troca somente a imagem do app. Se houve mudança intencional de variáveis, restaurar apenas as configurações compatíveis após comparar; não sobrescrever todos os arquivos do servidor. Salas e mensagens em RAM não voltam. Não executar apenas `git revert` esperando que o contêiner mude.

## Configuração de uma VPS nova

Este fluxo pressupõe a VPS existente. Em uma máquina nova será necessário instalar Docker/Compose e Caddy do sistema, configurar DNS para app e LiveKit, provisionar SFU com imagem/versionamento escolhido, gerar API key/secret correspondentes no `.env` e LiveKit, abrir as portas de mídia e HTTP/TLS, e validar certificados/conectividade.

`vps/livekit.example.yaml` e `vps/Caddyfile.example` são referências sanitizadas. Não são cópias prontas das credenciais/configuração real. Não aplicar a stack legada de três serviços à VPS atual. Qualquer migração do Caddy/SFU merece um plano separado porque atende tráfego e compartilha portas.
