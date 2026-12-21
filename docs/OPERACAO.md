# Operação, diagnóstico e recuperação

## Armazenamento e processamento do Cineminha

- Em versões anteriores, o código ERR_OUT_OF_RANGE pode ocorrer antes de iniciar o FFmpeg quando a duração multiplicada por 12000 produz milissegundos fracionários. Após atualizar, solicite a qualidade com falha pelo painel do filme. O ajuste arredonda o tempo limite e mantém a fila sob demanda.
- Na versão em desenvolvimento, excluir um filme encerra a sessão, marca o registro como `deleting`, interrompe as leituras daquele vídeo, cancela o processamento e remove a pasta antes de apagar o registro e suas variantes em cascata. A API só confirma sucesso após a limpeza. Se a remoção falhar, a resposta é 503 e o servidor repete na inicialização e a cada hora. Verifique `[cinema] Falha ao remover mídia`, permissões e espaço do volume. O estado usa a coluna de texto existente.
- Para conferir ocupação, agrupe `cinema_videos` por `status` e some `received` para os originais. Compare com `du` no diretório ativo, que também inclui capas, conversões e temporários. O contador da biblioteca desconta a reserva e reflete o volume inteiro. Remover uma pasta da biblioteca mantém os filmes. Backups anteriores seguem a retenção operacional.

- Em 19/12/2026, as três variantes de um vídeo vertical de 480 × 852 estavam em estado failed. A mesma imagem de produção gerou os três MP4 isoladamente. Após conferir duração, áudio, resolução e igualdade do original com o backup, os arquivos foram adicionados e as três variantes marcadas como prontas sem reiniciar a chamada. A cópia SQLite prévia está em `/opt/resenhacast-backups/20261219T230026Z/recovery-iD8VV2/before.sqlite`. A causa inicial não ficou registrada.
- A partir de `b64ce5a`, procure por `[cinema] conversion failed` e confira altura e código de saída. O modo Auto compara tamanhos por HEAD autenticado entre arquivos prontos do mesmo vídeo. A troca recarrega o MP4 na posição da sala. Ainda não há segmentos HLS ou DASH.

- O diretório cinema fica junto ao SQLite, com um subdiretório por vídeo. Para acervos grandes prefira volume persistente dedicado com espaço para originais, versões e backups. Se configurar `CINEMA_DIR`, monte esse caminho também no contêiner e inclua-o no snapshot conjunto. O backup SQLite sozinho não contém vídeos.
- `CINEMA_RESERVE_GIB` reserva 5 GiB por padrão, mínimo 2. É uma margem operacional, não uma cota por comunidade. Confira espaço e inodes antes de receber vídeos grandes. Conversões dependem de CPU e disco livre. Monitore CPU, latência da chamada e saída de rede. Um filme em 4K pode levar horas para converter. Envios parciais expiram após 72 horas de inatividade na limpeza horária.
- Falha ao analisar um vídeo pode indicar arquivo inválido ou FFmpeg ausente. Verifique binários, espaço e codecs. Tente gerar novamente pelo painel do vídeo. A fila retoma trabalhos interrompidos ao reiniciar o app. A última posição da sala fica disponível no histórico.
- O token de leitura v4 `TMDB_READ_TOKEN` é opcional e deve ficar exclusivamente no ambiente do servidor. Habilitá-lo envia o título tratado ao TMDB e permite carregar pôsteres externos. Confirme as condições de uso e os créditos do provedor antes da ativação. Não registrar o valor no Git ou em logs.

Leia `DEPLOY.md` antes de acessar a VPS. Os exemplos a seguir rodam no shell SSH; use sudo para Docker/configuração. São verificações sem alteração da aplicação.

## Recuperação de senha local

Confirme a identidade do titular e o canal privado de entrega. No contêiner da aplicação, execute `node dist/issueReset.js USUARIO` somente com a saída padrão redirecionada ao canal privado, sem imprimir ou registrar a URL. Use o nome de usuário exato. O link vence em 30 minutos e substitui qualquer anterior. Só a confirmação da nova senha encerra as sessões. Contas exclusivamente Google usam a recuperação do provedor.

O schema v8 acrescenta apenas `password_resets`. A imagem v7 recusa esse banco. Para voltar à v7, pare a aplicação, faça backup do estado atualizado e reverta somente a migration 8 em transação após confirmar a versão. Isso invalida links pendentes. Confira a integridade antes de religar.

## Diagnóstico por camada

```bash
curl -fsS http://127.0.0.1:3000/health
curl -fsS https://app.resenhacast.online/health
sudo docker inspect resenhacast --format '{{.State.Status}} {{json .State.Health}}'
sudo docker inspect livekit --format '{{.State.Status}} {{.Image}}'
sudo systemctl is-active caddy
sudo ss -lntup
```

Saúde local OK e domínio falhando sugere investigar DNS/TLS/Caddy antes de reiniciar o Node. Site e chat OK com mídia falhando requerem investigar SFU, credenciais/URL e conectividade TCP/UDP. `/health` não valida SFU. Na versão de comunidades, zero peers após reinício é normal; servidores e mensagens devem permanecer no SQLite.

Para identificar o fonte da release atual, consulte `docker inspect resenhacast --format '{{index .Config.Labels "com.docker.compose.project.config_files"}}'` e o SHA da imagem por `docker image inspect` com formato limitado à label `org.opencontainers.image.revision`. A imagem antiga não tem proveniência confirmada.

## Logs

```bash
sudo docker logs --tail 100 resenhacast
sudo docker logs --tail 100 livekit
sudo journalctl -u caddy -n 100 --no-pager
sudo docker logs --tail 10 caddy
```

Esses logs podem conter nomes/códigos de sala e, em debug, trechos de chat; revisar localmente e sanitizar antes de compartilhar. Não coletar ambiente inteiro nem JWTs. O último comando lê o Caddy Docker antigo, que não é o proxy ativo. O erro observado é `bind: address already in use` na porta 2019, ocupada pelo Caddy do sistema. Um futuro trabalho pode desabilitar o contêiner duplicado depois de conferir responsabilidades; isso não foi feito nesta recuperação.

No navegador: console com prefixo `[resenhacast]`, requisição `/ws` e mensagens de erro de conexão SFU. Evitar exportar frames de `joined` sem remover `lkToken` e `token`. Verificar permissões de câmera/microfone, escolha de captura com áudio, gesto de usuário para autoplay e contexto seguro.

## Casos frequentes

| Sintoma | Verificação |
| --- | --- |
| Build local falha com npm ausente | Usar o npm local documentado ou instalar Node 22 com npm |
| `.env` parece não funcionar | Carregar com `node --env-file`; dev não usa dotenv |
| Chat funciona, tela/câmera não | URL LiveKit, emissão de JWT, SFU, TLS e portas de mídia |
| Convite não entra | Conferir `/invite/codigo`, login e validade de sete dias; `?s=` pertence à versão antiga |
| Peer sai/reconecta | WebSocket, heartbeat, rede mobile/suspensão, eventos SFU |
| Servidor/chat desapareceu após atualização | Conferir DATABASE_PATH e volume; não é esperado perder dados persistidos. Somente chamadas ficam em RAM |
| Microfone ecoa ao compartilhar | Separar áudio da tela/voz e revisar fonte escolhida no navegador |
| Caddy Docker reinicia | Conflito com serviço do sistema, não assumir que site está fora |

## Backups

Código: Git local + bare remoto + bundle externo. Configurações: `.env`, LiveKit real, Compose efetivo, Caddyfile do sistema; guardar com acesso restrito e criptografia fora da VPS. Imagem anterior: `docker image save`, conforme deploy. Guardar release e registro do commit. O Caddy do sistema pode precisar de backup de seus dados TLS (consultar sua unidade/configuração efetiva para localização); os volumes `vps_caddy_data`/`vps_caddy_config` pertencem ao Docker antigo, não presumir que sejam o armazenamento TLS ativo.

Na versão de comunidades, há SQLite próprio em `/opt/resenhacast/data/resenhacast.sqlite`. Use `node dist/backup.js CAMINHO_NOVO.sqlite` no contêiner para backup consistente online, conforme `DEPLOY.md`; não copie só o arquivo principal enquanto WAL está em uso. Migrations são numeradas em `database.ts`, aplicadas em transação no início; nunca alterar uma migration já publicada. Não incluir bancos dos outros projetos. Não há backup de chamadas em RAM. Validar restauração do bundle e do SQLite em ambiente separado.

## Recuperação e manutenção

Para versões com anexos, o backup online de SQLite cobre somente metadados. Os bytes ficam em `/opt/resenhacast/data/uploads`. Faça snapshot conjunto com somente o app parado, conforme `DEPLOY.md`. Nunca publique esse diretório no Caddy; downloads passam pela autorização da API. Quotas de upload não substituem monitoramento de espaço/backups.

Em falha de release, usar a imagem anterior e o manifesto app-only do backup. Em perda de VPS, recuperar Git/bundle e configurações privadas, provisionar infraestrutura, carregar imagem testada, apontar DNS e validar mídia de fora da rede. O Git remoto atualmente reside na mesma VPS e não protege contra perda dessa máquina sem cópia externa.

Não rodar prune global nem apagar releases/backups automaticamente. Uma política futura de retenção deve identificar versões em uso, última versão saudável e cópias externas verificadas antes de qualquer exclusão. Não reiniciar ou substituir o proxy compartilhado durante manutenção comum do app.
