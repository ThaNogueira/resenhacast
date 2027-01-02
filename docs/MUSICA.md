# Música no perfil

Em **Configurações → Conexões**, conecte o Spotify, o Last.fm ou ambos. Autorize o serviço no navegador e digite o código de seis dígitos na mesma sessão do ResenhaCast. A conexão começa com a exibição desligada. Marque **Mostrar Spotify no perfil** ou **Mostrar Last.fm no perfil**. Ativar uma fonte desativa a anterior.

Amigos confirmados e membros dos mesmos servidores podem ver a faixa atual enquanto você está online, salvo bloqueio em qualquer sentido. O modo Invisível e o fechamento da última conexão ocultam a atividade. O cartão abre a faixa no serviço correspondente. A música pode aparecer junto com o jogo no perfil. A integração não reproduz áudio nem envia scrobbles.

## Configuração do servidor

Defina `APP_ORIGIN` com a origem HTTPS exata da aplicação, sem caminho. O Compose da VPS já define `https://app.resenhacast.online`. Para desenvolvimento com o backend servindo o cliente compilado, use `http://127.0.0.1:3000` e abra o app nessa mesma origem. Substitua a origem também nos retornos cadastrados. O HTTP é aceito apenas em IP de loopback fora de produção.

Os serviços são independentes. Defina as variáveis do serviço desejado no ambiente privado do processo do servidor e reinicie-o pelo procedimento normal. Nenhuma variável de segredo deve ir para o Vite, o Electron ou o Git. Desative o registro de query strings dos callbacks no proxy e em serviços de monitoramento.

### Spotify

1. No [painel de desenvolvedores](https://developer.spotify.com/dashboard), configure a Web API e cadastre o retorno exato `https://app.resenhacast.online/api/music/callback/spotify`.
2. Informe o identificador do app em `SPOTIFY_CLIENT_ID`. A autorização usa [PKCE](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow) com `user-read-playback-state`. Dispensa o Client Secret.
3. Gere 32 bytes aleatórios em Base64 para `MUSIC_TOKEN_KEY` em um gerenciador de segredos. Mantenha a chave estável e protegida separadamente do banco e dos backups do SQLite. Perder ou substituir essa chave exige reconectar as contas Spotify.
4. Confira o [nível de acesso](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers). Para testes pessoais, o titular precisa de Premium e pode adicionar até cinco outras contas em User Management. Para oferecer o recurso aos usuários do produto, solicite aprovação Business.

A cada 20 segundos, aproximadamente, o servidor consulta `GET /v1/me/player`. Pausas, sessões privadas, estado de privacidade desconhecido, arquivos locais e episódios não geram cartão. O progresso é estimado a partir da última leitura válida.

### Last.fm

1. [Cadastre o aplicativo](https://www.last.fm/api/account/create) com o retorno base `https://app.resenhacast.online/api/music/callback/lastfm`. O servidor envia o parâmetro `cb` com um `state` diferente por autorização.
2. Configure `LASTFM_API_KEY` e `LASTFM_API_SECRET` (Shared Secret). A [autorização web](https://www.last.fm/api/webauth) confirma o nome da conta via `auth.getSession`. A chave de sessão é descartada.
3. Verifique se o player atualiza a atividade pública do Last.fm. A cada 30 segundos, aproximadamente, o servidor consulta [user.getRecentTracks](https://www.last.fm/api/show/user.getRecentTracks) e usa apenas `nowplaying=true`. Uma faixa antiga do histórico não aparece. A privacidade do Spotify só é consultada quando a fonte é o Spotify.

## Verificação e operação

- Após os builds, execute `node scripts/music-test.mjs` e `node scripts/smoke-test.mjs`. O primeiro usa provedores simulados, HTTP, WebSocket e um SQLite temporário.
- Para validar os serviços reais, use contas de teste. Confira o retorno no navegador e a confirmação no app. Ative uma fonte e verifique o perfil em outra conta do mesmo servidor. Pause, aguarde a próxima consulta e confira se o cartão desaparece. Repita com a outra fonte. Teste Invisível e Desconectar. Uma conta sem vínculo não deve receber a faixa.
- A mensagem **Aguardando configuração do servidor** indica origem ou variáveis ausentes ou inválidas. Em falha de autorização, confira o retorno e as contas permitidas no painel. Inicie uma nova conexão se o código expirar. Limites de requisições suspendem as consultas daquele serviço pelo intervalo indicado pelo provedor.
- Desconectar remove o vínculo local. Para revogar a permissão no provedor, use também o painel de aplicativos autorizados do serviço.
- A migration 16 cria `music_links`. O token de renovação do Spotify fica cifrado com AES-256-GCM. Não há histórico musical persistido. O servidor anterior recusa um banco com versão mais nova. Antes de publicar, faça backup consistente conforme [DEPLOY.md](../DEPLOY.md) e planeje a restauração compatível, considerando escritas posteriores ao backup.
