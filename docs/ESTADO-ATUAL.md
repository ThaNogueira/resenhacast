# Estado verificado — 02/01/2027

## Produção de 02/01/2027 (07:44 UTC) — Web, Windows 1.0.59 e iOS 1.0.42 (43) • Cineminha acessível fora da call e download Magnet persistente em segundo plano

- Código `e8d1d895bfb8650046a09e8562fbd57c58e271c9`, imagem `sha256:56c3d1b33a43eace91bde4bad571ba0653279a7850ba25b73bb85d8416921706` (`resenhacast:e8d1d895bfb8650046a09e8562fbd57c58e271c9`), build `0702d9c3f836`, release `/opt/resenhacast-releases/e8d1d895bfb8650046a09e8562fbd57c58e271c9-20270102T074219Z` (imagem anterior: `sha256:370accfc8dc6d5a876af1596ae4255efeabb2daf53897eb83f6b9127e5e91655`). Sem alteração de schema (schema v18).
- Backup `/opt/resenhacast-backups/20270102T074219Z` com imagem de rollback (`resenhacast:rollback-20270102T074219Z` / `app-image.tar.gz`), configuração (sem `data/`), `compose.app.yml`, `latest.yml.prev`, `deploy-record.txt` e SQLite online validado com `PRAGMA quick_check = ok`.
- Contêiner isolado `resenhacast-check-20270102T074219Z` validado (`/health` `200`, `ffmpeg 8.1.4`). Troca rápida com `docker compose -p vps ... up -d --no-deps resenhacast` (sem `--remove-orphans`, preservando volumes `/opt/resenhacast/data:/app/data` e `/opt/resenhacast-secrets:/run/resenhacast:ro`).
- Saúde em produção: `resenhacast` `running healthy`, `resenhax` `running` (`Up 2 hours`), `livekit` `running`, `caddy` `active`, `/health` local e HTTPS `200`, `/` `200`, `/api/auth/me` anônimo `401`. Conferência de disco confirmou `/opt/resenhacast/data/cinema` zerado (`12K`, `magnet-cache` e `subtitles` vazios, `cinema_videos = []`, `cinema_variants = []`).
- **Desktop Windows (`1.0.59`):** instalador sem assinatura `ResenhaCast-Setup-1.0.59.exe` (`116.846.008` bytes, SHA-256 `550f0ca5b52b938467af00cabb50b9106bfe573ff692d64cc98d0457da912a91`, SHA-512 `3dMvFc+8ctRX3f0oFcbzpc1a5NRht/eAhpWku4vjDA5ATE1KnQslMTgDvJk8CiQRg/TsnuzhDkX0quuprFKxLQ==`), `.blockmap` (`122.924` bytes) e `latest.yml` publicados em `/opt/resenhacast/data/desktop-releases/` e verificados via HTTPS (`200 OK`).
- **iOS (`1.0.42 (43)`):** tag `ios-v1.0.42` no mesmo commit; [execução 53267606804](https://github.com/ThaNogueira/resenhacast/actions/runs/53267606804) concluída em 7m25s e [Release ios-v1.0.42](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.42) com `ResenhaCast-iOS-1.0.42.ipa` sem assinatura de `13.598.439` bytes (SHA-256 `fb9c6b9b645a8ce0734004241b679e57f1ff0067873c3844c7215b56527d2be4`).
- Validações locais: builds de cliente e servidor e `scripts/smoke-test.mjs` (incluindo acesso ao Cineminha fora da call para membros, bloqueio `403` para não membros e para `/control` fora da call, e persistência de download `permanent` após esvaziar a call). Validação de download P2P real de torrent grande até 100% em produção e teste em iPhone físico seguem com o usuário.

## Produção de 02/01/2027 (07:31 UTC) — Web, Windows 1.0.58 e iOS 1.0.41 (42) • Cineminha: atraso de legendas, tela cheia real, tag `AO VIVO` acima do player e telas dedicadas de Magnet Link e YouTube

- Código `65ecaa256f81315a456991c547d93106e32d8f8b`, imagem `sha256:370accfc8dc6d5a876af1596ae4255efeabb2daf53897eb83f6b9127e5e91655`, build `8f3aa19af77d`, release `/opt/resenhacast-releases/65ecaa256f81315a456991c547d93106e32d8f8b-20270102T072937Z`, backup `/opt/resenhacast-backups/20270102T072937Z` (imagem anterior `sha256:20c04ed38ebef0cbba6c17d81049f1700fbeeb2863b0f4f4278b60c072830e26`, configuração sem `data/` e SQLite online validado com `PRAGMA quick_check = ok`).
- **Desktop Windows (`1.0.58`):** `ResenhaCast-Setup-1.0.58.exe` (`116.845.950` bytes, SHA-256 `f91c8a39773f9fc36de0063cb7e18ee0daf9bcfe6ffb51ee27c3bbd44f6f9481`), `.blockmap` (`122.929` bytes) e `latest.yml` verificados via HTTPS.
- **iOS (`1.0.41 (42)`):** [execução 53266307937](https://github.com/ThaNogueira/resenhacast/actions/runs/53266307937) concluída em 8m54s e [Release ios-v1.0.41](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.41) com `ResenhaCast-iOS-1.0.41.ipa` de `13.598.435` bytes (SHA-256 `cbe3a698395523c811e2a31fa557cb6053c48a9141a591ad6a5f6d6ccc6f01e5`).
- Validações locais pré-commit: builds de cliente e servidor, `call-layout-test.cjs` (2.058 layouts, 8.820 drops, 7.308 redimensionamentos), `smoke-test.mjs` e verificação visual/funcional em Electron real (tela cheia 1920×1080, cabeçalho `.mg-cin-head`, deslocamento ao vivo do atraso de legenda, toggles de Magnet e tela dedicada do YouTube com banners 3D finais).

## Produção de 02/01/2027 (06:04 UTC) — Atualização exclusiva do bot `resenhax` (26 personagens 100% gerados + GIF leve + edição no lugar)

- Código `dd31dfc76e8821201e230cd05789221a7761444b`, release `/opt/resenhacast-releases/dd31dfc76e8821201e230cd05789221a7761444b-20270102T060353Z`, imagem `resenhax` `sha256:5f99dc2b86e530edf288d4d2e598e231d184dd435252a9ac300db8d8aac2c3e2` (rollback tag `resenhax:rollback-20270102T060353Z`).
- **Deploy exclusivo do bot (zero downtime no ResenhaCast):** `resenhacast` intacto (`uptimeSeconds` `3917 → 3941`, 1 sala com 4 participantes sem interrupção).
- Teste isolado no Alpine (`resenhax-check`) validou todos os **26 personagens** 100% gerados em `assets/cartinha-chars/` (incluindo os 12 de `personagens.zip` com `jojo-joseph.png` atualizado e enquadramento corrigido) e GIF89a leve em loop com transparência delta (`133.647` bytes em `294 ms`). Removido auto-loop de reedição no servidor e corrigidos os botões `Atualizar` / `Outro personagem` para editar a mesma mensagem no lugar (`deferUpdate` + `attachments: []`).

## Produção de 02/01/2027 (05:31 UTC) — Atualização exclusiva do bot `resenhax` (GIF89a de 60s reais + acervo 100% gerado)

- Código `eda8b04d3276fd6765f61c7248221fdc79eebfaf`, release `/opt/resenhacast-releases/eda8b04d3276fd6765f61c7248221fdc79eebfaf-20270102T053130Z`, imagem `resenhax` `sha256:de25775eda4084bdbbed5645330c57aef654b10ff5098061c7b6247d0a5fb7db` (rollback tag `resenhax:rollback-20270102T053130Z`).
- **Deploy exclusivo do bot (zero downtime no ResenhaCast):** `resenhacast` intacto (`uptimeSeconds` `1975 → 1995`, 1 sala com 4 participantes sem interrupção).
- Teste isolado no Alpine (`resenhax-check`) validou 14 personagens 100% gerados em `assets/cartinha-chars/` e geração de `GIF89a` de 60 segundos reais (120 quadros com transparência delta índice 255, `342.790` bytes em `1.245 ms`). `ResenX#1557` conectado com `20/20` ícones e `7` comandos globais.

## Produção de 02/01/2027 (05:19 UTC) — Atualização exclusiva do bot `resenhax` (`/janela` animado + 26 personagens)

- Código `d8d752e0b2ce3ce340efbe65d54a68cf0afc813d`, release `/opt/resenhacast-releases/d8d752e0b2ce3ce340efbe65d54a68cf0afc813d-20270102T051912Z`, imagem `resenhax` `sha256:f92d1523b50d86a9e3cf70152164312591a290cc94cc6dfb96019aa310821493` (rollback tag `resenhax:rollback-20270102T051912Z`).
- **Deploy exclusivo do bot (zero downtime no ResenhaCast):** `resenhacast` permaneceu sem reinício durante toda a atualização (`uptimeSeconds` evoluiu continuamente de `1236` para `1258`, mantendo 1 sala com 4 participantes sem interrupção). Desktop Windows mantido em `1.0.57` e iOS em `1.0.40 (41)`.
- Teste isolado no Alpine (`resenhax-check`) confirmou 26 personagens em `assets/cartinha-chars/`, geração de `GIF89a` animado (`745.740` bytes) e novos ícones `rc_clock` / `rc_sparkle`.
- Logs de `resenhax` confirmaram `[ResenhaX] Bot do Discord conectado como ResenX#1557`, `[ResenhaX] 20/20 ícones minimalistas sincronizados` e `[ResenhaX] 7 comandos globais registrados no Discord` (incluindo `/janela`).

## Produção de 02/01/2027 (04:58 UTC) — Bot ResenhaX em contêiner independente (`resenhax`) + `/cartinha-aviso` (schema v18)

- Código `8c9c5928dc335a03138563a137da51589b15abd7`, release `/opt/resenhacast-releases/8c9c5928dc335a03138563a137da51589b15abd7-20270102T045708Z`. Desktop Windows mantido em `1.0.57` e iOS em `1.0.40 (41)` (sem mudança de cliente).
- **Arquitetura separada:**
  - `resenhacast` (`sha256:20c04ed38ebef0cbba6c17d81049f1700fbeeb2863b0f4f4278b60c072830e26`, `running healthy`) operando com `DISCORD_BOT_STANDALONE=1`, SQLite migrado para **v18** (`discord_cartinha_alerts`) e ponte interna `/internal/discord/*` (bloqueada no acesso público via HTTPS com `HTTP 404` e protegida por `DISCORD_BRIDGE_SECRET` gerado em `/opt/resenhacast/.env`).
  - `resenhax` (`sha256:6ad05a9213fbc253a0ab8bf0a50c4a2de7d1b00b177ecfdb8ad466b753f6b4dd`, `running`, construído por `Dockerfile.bot` e gerenciado por `vps/compose.bot.yml`) conectado em rede interna Docker (`http://resenhacast:3000`). Futuras atualizações do bot podem recriar apenas `resenhax` sem desconectar chamadas em `resenhacast`.
- Backup `/opt/resenhacast-backups/20270102T045708Z` com imagem anterior (`sha256:388de60eb04e085b05b61856d3366aa48d8190e97519879c9c7bff1f1bf11384`), configuração (sem `data/`), `compose.app.yml`, `compose.bot.yml` e SQLite online validado com `PRAGMA quick_check = ok`. A troca única interrompeu brevemente 1 sala com 4 participantes (autorizada pelo usuário).
- Testes isolados no Alpine validaram `/health` em `resenhacast` e renderização de `renderCartinhaResetBanner(8)` (`615.268` bytes) em `resenhax`. Saúde pós-deploy: `resenhacast` `running healthy`, `resenhax` `running`, `livekit` `running`, `caddy` `active`, `/health` local e HTTPS `200`, `/api/auth/me` anônimo `401` e `/internal/discord/events` via HTTPS público `404`.
- Logs de `resenhax` confirmaram `[ResenhaX] Bot do Discord conectado como ResenX#1557`, `[ResenhaX] 18/18 ícones minimalistas sincronizados` e `[ResenhaX] 6 comandos globais registrados no Discord` (incluindo `/cartinha-aviso` com janelas BRT `00:00`, `08:00`, `14:00` e `20:00`). Validação interativa do `/cartinha-aviso` e disparo no servidor do Discord seguem com o usuário.

## Produção de 02/01/2027 (04:32 UTC) — Redesign nativo Components V2 + 18 ícones minimalistas no ResenhaX (Web/Bot)

- Código `741ac5a66895a595d5a3633b2f5e8e18cf035e73`, imagem `sha256:388de60eb04e085b05b61856d3366aa48d8190e97519879c9c7bff1f1bf11384`, release `/opt/resenhacast-releases/741ac5a66895a595d5a3633b2f5e8e18cf035e73-20270102T043125Z`. Desktop Windows mantido em `1.0.57` e iOS em `1.0.40 (41)` (alteração exclusiva do backend/bot Discord, sem mudança de cliente ou schema v17).
- Backup `/opt/resenhacast-backups/20270102T043125Z` com imagem anterior, configuração (sem `data/`), Compose e SQLite online validado com `PRAGMA quick_check = ok`. Teste isolado validou `/health`, `renderResenhaPromoWidget` (`53.787` bytes) e `renderMinimalIcon` (`1.150` bytes) no Alpine.
- Produção `running healthy`, `livekit` `running`, `caddy` `active`, `/health` local e HTTPS `200`. Logs confirmaram `[ResenhaX] Bot do Discord conectado como ResenX#1557`, `[ResenhaX] 18/18 ícones minimalistas sincronizados` e `5 comandos globais registrados no Discord`.

## Produção de 02/01/2027 (04:01 UTC) — Web, Windows 1.0.57 e iOS 1.0.40 (41) • Bot ResenhaX no Discord, Deep-link Desktop, Spotify/Last.fm e captura

- Código `c52e1422918a889008d0ebb5e0c1ffbe7c9ec52c`, imagem `sha256:ea74fe3191195d5dc3af25d4051d7f93312095f82c84fd16d69245c442a1f8be`, build `d37e42250fa0`, release `/opt/resenhacast-releases/c52e1422918a889008d0ebb5e0c1ffbe7c9ec52c-20270102T035732Z` (imagem anterior: `sha256:5ab5514adf487cf67291fcf6b7884b5535be04d14ca80aac31741085c332b421`). SQLite migrado de v15 para **v17** (migrations 16 `music_links` e 17 `discord_user_links`, `discord_guild_configs`, `discord_link_tokens`).
- Backup `/opt/resenhacast-backups/20270102T035732Z` com imagem de rollback (`resenhacast:rollback-20270102T035732Z` / `app-image.tar.gz`), configuração (excluindo `data/`), manifesto anterior (`latest.yml.prev`), Compose e SQLite online validado com `PRAGMA quick_check` = `ok`.
- Contêiner isolado `resenhacast-check-20270102T035732Z` validado com `/health`, `ffmpeg 8.1.4` e renderização real de widget PNG com `@napi-rs/canvas` + fonte `Jost` no Alpine (`ALPINE_WIDGET_OK 242015`). A troca (autorizada pelo usuário) interrompeu brevemente 1 sala com 4 participantes.
- Saúde em produção: `resenhacast` `running healthy`, `livekit` `running`, `caddy` `active`, `/health` local e HTTPS `200`, página raiz `200`, `/api/auth/me` anônimo `401`, `/open/app` `200`. Bot **ResenhaX** (`ResenX#1557`, App ID público `1588765768907231358`) conectado em produção com 5 comandos slash globais registrados (`/configurar`, `/share`, `/call`, `/cartinha`, `/resenha`); segredo `DISCORD_BOT_TOKEN` salvo apenas em `/opt/resenhacast/.env` (fora do Git e da imagem).
- **Desktop Windows (`1.0.57`):** instalador sem assinatura `ResenhaCast-Setup-1.0.57.exe` (`116.845.896` bytes, SHA-256 `03eb35ab59593a0f1b888e00b2aefa300177709669a7e47347d491cabb83ab16`, SHA-512 `ZbqSNN9TGADebFjvd0QmWqwd4w1S7Ce2QWCgNF4DSViku1sQ69yisPkL2XGmEAWC43EvxccpJdJhY66fJZ5Qpg==`), blockmap e `latest.yml` publicados em `/opt/resenhacast/data/desktop-releases/` e validados via HTTPS (com protocolo `resenhacast://`).
- **iOS (`1.0.40 (41)`):** tag `ios-v1.0.40` no mesmo commit; [execução 53245005413](https://github.com/ThaNogueira/resenhacast/actions/runs/53245005413) concluída em 9m36s e [Release ios-v1.0.40](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.40) com `ResenhaCast-iOS-1.0.40.ipa` sem assinatura de `13.598.437` bytes (SHA-256 `95fc23731fb1928fa103a00799b9e2bd516f599bcb2142ffe8e46bf1b8fde7e1`).
- Validações locais pré-commit: builds de servidor e cliente, sintaxe de `desktop/src/main.js` e `preload.js`, `media-unit-test.cjs`, `desktop-capture-policy-test.cjs`, `music-test.mjs`, `discord-bot-test.mjs` (incluindo inspeção visual dos 5 widgets PNG) e `smoke-test.mjs` (schema v17). Validação ao vivo em servidor real do Discord (`/share`, `/call`, `/cartinha` e protocolo `resenhacast://` após atualizar o Windows para `1.0.57`) e teste físico em iPhone seguem com o usuário.

## Produção de 31/12/2026 (04:17 UTC) — Web e Windows 1.0.56

- Código `c17f7426765d4cd5df2b803f94ad7704f7c52e37`, imagem `sha256:5ab5514adf487cf67291fcf6b7884b5535be04d14ca80aac31741085c332b421`, build `3e67200f4bca`. iOS inalterado em 1.0.39 (40). Sem migração, sem as alterações de música.
- Backup `/opt/resenhacast-backups/20261231T041445Z` com imagem, configuração, manifesto anterior, Compose e SQLite online verificado com quick_check. Inicialização isolada aprovada. A troca interrompeu uma sala com cinco pessoas. Volume preservado, health local e HTTPS ok, página 200, sessão anônima 401, LiveKit e Caddy ativos.
- Instalador sem assinatura de 116.842.560 bytes. SHA-256 `e0a0e409019719a6180d500731b52351f53889725c30e6d78e4f1074f17f1dd9`. EXE, blockmap e manifesto validados por HTTPS.
- Builds, smoke, 2.058 layouts, 8.820 encaixes e 7.308 ajustes aprovados. Electron e Edge locais com LiveKit e mídia simulada verificaram ocultar e recuperar uma live com som, Ctrl+Z, restaurar padrão, layout anterior, janela estreita e parar de assistir. Sem teste completo de duas lives e câmera, Cinex, PiP, reações ou tela cheia em dispositivos físicos.

## Produção de 30/12/2026 (18:16 UTC) — Web e Windows 1.0.55

- Commit `d8d5a77adf9d4c435edc9c016bcb1517976fb983`, imagem `sha256:509d0dcd8caf2ff5004f25a2a964b64b185b60b2b4c36ed4e39b0233d41175e0`, build `84f2b1155827`. iOS mantido em 1.0.39 (40), sem tag.
- Backup `/opt/resenhacast-backups/20261230T181200Z` com imagem, configuração, manifesto anterior, Compose e SQLite online verificado com quick_check. Teste isolado aprovado. A troca interrompeu uma sala com cinco participantes. Volume e serviços Caddy e LiveKit preservados. Saúde local e HTTPS ok, página 200, sessão anônima 401.
- Updater 1.0.55, instalador sem assinatura de 116.842.499 bytes, blockmap e manifesto conferidos por HTTPS. SHA-256 do instalador `685c000a1b29a053836b21b7e5af4fb31e7d7b5385725773026b99e5d7c9e964`.
- Dois clientes locais com jogo simulado confirmaram perfil, relógio, invisibilidade, retorno e encerramento. Electron e Edge com vídeo de janela 1080p60 e fontes sintéticas receberam duas faixas com energia após ativação da reprodução pelo teste. Sem validação em partida real ou dois computadores.

## Produção de 30/12/2026 (13:15 UTC) — Small Update 1.0.54

- Web e Windows no commit `05b87fea27acfff58f7a5829497044d8d37ba8fd`. Imagem `sha256:b8a392211edd07dd4d41fd247cdfe515d64a17311af0504b7617d02440833b82`, build `cb8adfdefb49`. iOS mantido em 1.0.39 (40) a pedido do usuário.
- Backup em `/opt/resenhacast-backups/20261230T131300Z` com imagem anterior, configuração, manifesto, Compose e SQLite online verificado com quick_check. Servidor testado isoladamente. Sem salas ou participantes na troca.
- Health local e HTTPS ok, página 200, sessão anônima 401, Caddy e LiveKit ativos, FFmpeg presente. Updater 1.0.54, instalador de 116.767.255 bytes sem assinatura, blockmap e manifesto validados por HTTPS. SHA-256 do instalador `5192ad28737049798d5c4e9d1c69665a4d7213e4401fddbb6b6a296aab782270`.
- [Medições locais da captura de janela e do chat](DESEMPENHO-EVENTO.md). O teste de encerramento passou em duas rodadas após associar a conclusão da chamada IPC ao fim da captura. Validar o desempenho em partida real de outro computador continua pendente.

## Produção de 30/12/2026 (01:56 UTC) — Small Update 1.0.53

- Web e Windows no commit `76636fa3125f13a6a32059a55e8a688432f6cea1`. Imagem `sha256:77baa236bb6c12adce404ffce5649a4da33dd97e34567259ba73e15ae1972eb4`, build `5e0bff43c82a`. Sem alteração no iOS por solicitação explícita, mantido em 1.0.39 (40).
- Backup em `/opt/resenhacast-backups/20261230T015403Z` com imagem, configuração sem data, manifesto anterior, Compose e SQLite online v15 verificado por quick_check. Teste isolado com health, FFmpeg e marcador de versão no cliente. Na troca não havia chamadas.
- Servidor saudável, health local e HTTPS ok, página 200, sessão anônima 401, Caddy e LiveKit ativos. Updater 1.0.53 com instalador sem assinatura de 82.913.134 bytes, manifesto e blockmap conferidos por HTTPS. [Testes locais da atualização](DESEMPENHO-EVENTO.md).

## Produção de 29/12/2026 (21:04 UTC) — Cartinha e ResenX

- Web e Desktop Windows 1.0.52 no commit `ccd06243fae6e945c92b43f20067f2a5675515d6`. Imagem `sha256:93a7918ef3c2ddf473bd6cecc5b5fda7e193edf747e3f42e240223d6d31749ac`. Build `72255bd5e1b3`. GitHub e bare da VPS alinhados.
- Backup em `/opt/resenhacast-backups/20261229T210113Z`. Configuração sem data, imagem de rollback, manifesto anterior do updater e SQLite online v12 com quick_check ok. Em produção o SQLite migrou para v15. Em rollback, usar banco compatível e preservar dados novos. O segredo Cartinha permanece fora da imagem e do Git com montagem somente leitura. Ver [Cartinha](CARTINHA.md).
- No contêiner isolado da VPS, o comando com a conta dedicada retornou capa, Plus, música e miniatura HTTP 200. Atualização imediata reutilizou a mesma cópia. Teste automatizado com provedor simulado confirmou zero consultas externas em 20 leituras do histórico após reinício. Edge local com dados simulados validou cartão horizontal, atualização, controle de música, zoom e vitrine. Reprodução externa e mídia em dois dispositivos não foram testadas.
- Servidor healthy, LiveKit em execução e Caddy ativo. Health local e HTTPS ok, página HTTP 200, sessão e WebSocket anônimos 401. Updater, instalador Windows sem assinatura (82.912.940 bytes) e blockmap conferidos byte a byte por HTTPS.
- iOS 1.0.39 (40), tag `ios-v1.0.39` no mesmo commit. [Execução do GitHub Actions](https://github.com/ThaNogueira/resenhacast/actions/runs/52612829217) concluída com sucesso. [Release](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.39) com IPA sem assinatura de 13.598.437 bytes. Sem alterações na interface nativa nesta versão.

## Produção de 29/12/2026 (02:56 UTC) — Áudio 48 kHz sem cortes nas lives, Modo Jogo Zero Input Lag (LoL) e Pastas de Patch Notes

Web e Desktop Windows (`1.0.51`) publicados a partir de `19ac8dcd04ee7c5f1419b9e1683dae46e1f88217` (já incluindo também o catálogo completo de 375 efeitos de `4d7c7e2`; iOS mantido intencionalmente sem nova publicação neste ciclo por instrução explícita do usuário).

- **VPS Web:** contêiner `resenhacast` recriado às `02:56:38 UTC` e `running healthy` (`02:56:54 UTC`). Build `5867acc822ed`, imagem `sha256:4f0eb7f6e4709da180cf09684b4bc6cbd3bdd10e4f591cb88114eadd08739bed` (anterior: `sha256:507acd8973be0eb139d03daaa711b3e2e0e4d4cf3c0b8e2420e23d187c09858f`), release `/opt/resenhacast-releases/19ac8dcd04ee7c5f1419b9e1683dae46e1f88217-20261229T025321Z`. Havia 1 sala com 4 participantes antes da troca (autorizada pelo usuário). Volume `/opt/resenhacast/data:/app/data` preservado, `livekit` (`running`) e `caddy` (`active`) sem interrupção.
- **Backup:** `/opt/resenhacast-backups/20261229T025321Z` contendo imagem de rollback (`resenhacast:rollback-20261229T025321Z` / `app-image.tar.gz`), `config-and-original-source.tar.gz` (excluindo `data/`), `compose.app.yml`, `latest.yml.prev`, `deploy-record.txt` e backup consistente online do SQLite (`dist/backup.js` validado com `PRAGMA quick_check` = `ok`). Sem alteração de schema (schema v12). Contêiner isolado `resenhacast-check-20261229T025321Z` validado com `/health` e `ffmpeg 8.1.4` antes da troca.
- **Saúde e segurança em produção:** `http://127.0.0.1:3000/health` e `https://app.resenhacast.online/health` respondendo `{"ok":true,"buildId":"5867acc822ed"}`; `https://app.resenhacast.online/` (`HTTP 200`) e `/api/auth/me` anônimo (`HTTP 401`). A conta e o convite efêmeros criados durante a auditoria autorizada da live em `Coqui-Resenha` foram removidos integralmente do SQLite ainda antes do deploy.
- **Desktop Windows (`1.0.51`):** `https://app.resenhacast.online/desktop-updates/latest.yml` (`version: 1.0.51`), `ResenhaCast-Setup-1.0.51.exe` (`82.912.882` bytes, SHA-512 `eE1n0sU8E1Avs2nCmJRpREYj5A92E/IoqNHd/rW9iNwDdOAFvMOL+a1pFBFgsIq88273bsJwxdRkOjwBvaW26g==`) e `.blockmap` (`87.046` bytes) publicados em `/opt/resenhacast/data/desktop-releases/` e conferidos byte a byte via HTTPS.
- **Evidência de diagnóstico e validações:** na auditoria prévia da live real em produção (`Coqui-Resenha` → `Geral`), foi comprovado que o `ScreenShareAudio` antigo (via `AudioContext` + `AudioWorklet` em segundo plano no Windows 11) caía para `30.824–31.902 Hz` (`32,1 pps`, `33,2%` de `concealedSamples` e `899,1 ms` de `jitterBufferTargetDelay` com `0%` de perda de rede), enquanto o microfone via `MediaStreamTrackGenerator` na mesma máquina rodava a `47.996 Hz` (`50,00 pps`, `0%` de ocultação). Após a migração para `ScreenAudioFrames` + `MediaStreamTrackGenerator` estéreo `128 kbps` e otimizações de jogo, passaram `client run build`, `server run build`, `node --check desktop/src/main.js`, `node --check desktop/src/game-load.js`, `media-unit-test.cjs`, `chat-timeline-test.cjs`, `stream-state-test.mjs`, `smoke-test.mjs`, `desktop-audio-test.cjs`, `desktop-screen-test.cjs` (`H.264` acelerado por GPU em ~2,9 ms tanto na Web quanto no Desktop), `voice-clock-test.cjs` e benchmark E2E de duas janelas no Electron + LiveKit local sob janela minimizada e stalls de 42 ms na thread principal (`50,04 pps`, `47.961 Hz`, `0%` de `concealedSamples`, `60 ms` de jitter buffer, `1920×1080` `H.264` `hw: true`, `0` freezes, `0` chamadas mid-stream a `applyConstraints` e 3 pastas de Patch Notes validadas). A medição direta de input lag físico dentro de uma partida real de League of Legends depende de validação subjetiva/instrumental do usuário no cliente Desktop `1.0.51` atualizado.

## Produção de 28/12/2026 à noite (Brasília) — 185 efeitos, coleta pausada

**Retomada.** O último efeito integrado foi **O Quarteto Fantástico** (`fx-e9d82220207012a8`, posição 185). Começar em **Surfista Prateado**, depois **Galactus** e **Patos Boiando de Ahri**. Nenhum item após o 185 foi baixado nesta rodada. Conferir nomes no seletor e SHA-256 antes de anexar novos itens. A ordem do catálogo externo pode mudar. Não salvar alterações no perfil do Discord.

| Lote | Faixa | Web e Windows | Git privado de mídia | Backup da VPS (UTC) |
|---|---|---|---|---|
| 3 | 66–125, Ondas Ambientais (Lavanda) a Rosas Sombrias (Branco) | `516478d5d904add2af45ee97b8487563752cc10c`, 1.0.47 | `5e29a6090b779a5b06718ddce502a9d211d3867b` | `/opt/resenhacast-backups/20261228T194655Z` |
| 4 | 126–185, Rosas Sombrias (Azul) a O Quarteto Fantástico | `ca61d2e74bd1b4aff4fd605724f59e3e9e000b8a`, 1.0.48 | `7fc65f418ea0a8630a70e99bc01ed813be041de2` | `/opt/resenhacast-backups/20261229T000905Z` |

- Web em `153e8921312d`, imagem `sha256:784ce2312976a48f0c4dcb949d31a44085b70f1783091e95421cab34f4a0eb38`, release `/opt/resenhacast-releases/ca61d2e74bd1b4aff4fd605724f59e3e9e000b8a-20261229T000905Z`. A imagem anterior era `sha256:6f28477a09021275610e0cbebf10c4db1f02ba8d42c941a344525b9ecc4def7f`. Backups de imagem, configuração, manifesto e SQLite com quick_check ok. Saúde local e HTTPS, LiveKit e Caddy verificados. Manifestos, EXEs sem assinatura e blockmaps das duas versões comparados via HTTPS.
- Houve um participante na primeira troca e dois na segunda. Às 00h11min23 UTC de 29/12, antes da segunda troca, o contêiner anterior saiu com código 1 e reiniciou. Não houve evento OOM do Docker. O motivo não pôde ser confirmado com os registros restantes. O contêiner novo estava saudável, sem reinícios, com três participantes na verificação posterior.
- Builds e smoke passaram em ambos os lotes. A validação local no Edge percorreu as 11 e depois as 16 páginas, conferiu todos os nomes, busca, prévia, salvar, reabrir e remover. Em contêiner isolado na VPS, o teste selecionou cada um dos 120 efeitos novos e carregou cada par de arquivos com sessão. A rota de mídia em produção respondeu 401 sem login. A pasta privada contém 185 APNGs e 185 WebPs, além de catalog.json. O código e os nomes estão em `client/src/animatedProfiles.ts`. A mídia está no Git separado `/home/bxdeploy/git/resenhacast-profile-effects.git` e em `/opt/resenhacast/data/profile-effects`. Instalar pares e catálogo antes de iniciar o servidor, que lê os arquivos no início.
- O seletor é da Web e do Windows. As versões nativas do iOS só acompanham a numeração. [1.0.35 (36)](https://github.com/ThaNogueira/resenhacast/actions/runs/52371920187) ficou sem máquina macOS durante 15 minutos e foi reenviada. [1.0.36 (37)](https://github.com/ThaNogueira/resenhacast/actions/runs/52414360983) foi acionada pela tag do commit do lote 4. As duas execuções estavam na fila no encerramento solicitado. Último IPA confirmado na consulta foi 1.0.34. Antes de retomar, consultar os dois links e verificar a existência dos anexos com gh release view.

## Produção de 28/12/2026 — cartões verticais e 65 efeitos

Web, Windows 1.0.46 e iOS 1.0.34 (35) partem do commit `bab90d405a1037127ac2a72538332475d882e3d2`. A alteração de interface é da Web e do Windows. O cartão usa 300 × 587 px de referência e cada abertura ganha uma reprodução independente do APNG. Medidas e comportamento documentados em [Desenvolvimento](DESENVOLVIMENTO.md).

- Imagem `sha256:2d06cfcc2180d31e102e9efd24082827295a2dadd1b374d97c1363a4be61823c`, build `5de5b5e0ff6e`, release `/opt/resenhacast-releases/bab90d405a1037127ac2a72538332475d882e3d2-20261228T191958Z`. Backup `/opt/resenhacast-backups/20261228T191958Z` com imagem, configuração, manifesto anterior e SQLite online verificado por quick_check. Sem participantes na troca. Saúde local e HTTPS, Caddy e LiveKit verificados.
- O Git privado de mídia está em `5ccca589463c8f39ed551a324693e5b07d56d311`. Lote 2 com **Luzes Cíclicas (Vaporwave)** e **Luzes Cíclicas (Iridescente)**. Retomar por **Ondas Ambientais (Lavanda)** e **Ondas Ambientais (Chiclete)**, conferindo hashes e nomes. Os 65 pares PNG/WebP continuam no volume privado. O teste isolado salvou Iridescente, leu as duas imagens com sessão e verificou as 535 molduras. Produção devolveu 401 sem sessão.
- Cliente, servidor e smoke passaram. Testes no Edge com contas descartáveis cobriram busca, paginação, salvar/remover, repetição de abertura, perfil completo, menu pessoal, conversas diretas com o mesmo efeito simultâneo, movimento reduzido e viewport móvel de 390 × 844. O EXE Windows sem assinatura de 82.912.567 bytes, o blockmap e latest.yml foram conferidos integralmente via HTTPS.
- [Workflow 52367267520](https://github.com/ThaNogueira/resenhacast/actions/runs/52367267520) concluído. [Release ios-v1.0.34](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.34) com ResenhaCast-iOS-1.0.34.ipa sem assinatura de 13.598.463 bytes. Sem teste em iPhone físico. A tag anterior ios-v1.0.33 terminou sem máquina disponível.

## Produção de 28/12/2026 — primeiro lote de efeitos de perfil

Web e Desktop Windows 1.0.45 em `2d5747d983e1f0d12edb323578b54eee2a8229ab`. Ateliê → Efeitos → Efeitos Discord. As 63 opções completam as 22 variantes prévias. O seletor novo atende à Web e ao Windows. A reprodução usa uma animação de entrada por opção e pode diferir do tempo e das camadas da prévia original.

- A aplicação entrou em operação às 18:59:54 UTC, sem participantes na troca. Build `5d39a7852f6f`, imagem `sha256:25c04713cfef1ef6ccba6e3a6679e3713df12e26f4df81bc9bd99130fe05ae2b`, release `/opt/resenhacast-releases/2d5747d983e1f0d12edb323578b54eee2a8229ab-20261228T185630Z`. Saúde local e HTTPS, volume persistente, login no Edge, LiveKit e Caddy conferidos.
- Backup em `/opt/resenhacast-backups/20261228T185630Z` com imagem anterior, configuração, Compose, manifesto anterior e SQLite online validado. Sem mudança de schema. Teste isolado com 535 molduras e 126 arquivos de perfil.
- A mídia permanece fora do GitHub público. O Git separado da VPS em `/home/bxdeploy/git/resenhacast-profile-effects.git` contém o lote em `b8f9db43b0901003bfbcc8ee6f137fc4db0066bb`. Para instalar os arquivos, copie somente os pares PNG e WebP para a pasta `profile-effects` ao lado do SQLite antes de iniciar o servidor. Não use diretório estático público. A rota `/api/profile-effects/:file` exige sessão e retornou 401 sem login em produção. Cada ID usa os primeiros 16 caracteres hexadecimais do SHA-256 do PNG. Conservar esses IDs em futuras revisões.
- Último item do lote **Ondas Ambientais (Ártico)**. A próxima prévia observada foi **Luzes Cíclicas (Vaporwave)**. A ordem muda, confira por nome e conteúdo. O catálogo fica em `client/src/animatedProfiles.ts`. Ponto de retomada local em `.local/RETOMAR-EFEITOS.md`.
- Manifesto, EXE Windows sem assinatura (82.912.413 bytes) e blockmap conferidos integralmente via HTTPS. Builds, smoke e testes no Edge com conta descartável local passaram, incluindo pesquisa, página 6, prévia, persistência e remoção.
- [iOS 1.0.33 (34)](https://github.com/ThaNogueira/resenhacast/actions/runs/52363134140) disparado pela tag do mesmo commit. Aguardando máquina macOS na última consulta. Não há confirmação de IPA nesta etapa. A tentativa anterior da versão 1.0.32 não obteve máquina macOS em duas execuções.

## Produção de 28/12/2026 — 535 molduras de avatar

Web e Desktop Windows 1.0.44 publicados a partir de `db819fbbc2e1851b53cb3a37e8a4f35cf199af83`. O seletor está em Configurações → Cosméticos → Molduras → Molduras Discord. A coleção da Web e do Windows inclui 521 APNGs e 14 PNGs estáticos. A revisão de iOS acompanha o lançamento sem adicionar o seletor ao cliente nativo.

- Troca do aplicativo às 17:33:38 UTC sem participantes. Build `3fb49d587fe6`, imagem `sha256:4ce6eb22f9adcdc7db99b00d9a9a3a172f2c8997e3df3bb0f19f9b15723450cb`, release `/opt/resenhacast-releases/db819fbbc2e1851b53cb3a37e8a4f35cf199af83-20261228T173118Z`. Contêiner saudável, volume preservado, LiveKit e Caddy ativos.
- Backup em `/opt/resenhacast-backups/20261228T173118Z` com imagem anterior, configuração, Compose, manifesto anterior e SQLite online validado por `quick_check`. Sem mudança de schema. Teste isolado com saúde, FFprobe, libx264 e 535 arquivos.
- Conferidos em produção o login anônimo no Edge, a resposta 401 para sessão ausente, a saúde local e HTTPS e o conteúdo de toda a coleção por SHA-256 agregado. Air e Blanket Green foram baixadas pelo endereço público, comparadas com os originais e decodificadas no navegador. A seleção e a persistência foram testadas localmente com conta descartável.
- Manifesto, instalador Windows sem assinatura e blockmap comparados integralmente por HTTPS. `ResenhaCast-Setup-1.0.44.exe` tem 82.912.482 bytes e SHA-512 em Base64 `xwOCY5oD3pJLaftDErfXuCkAdwvMriYmMHqv/yVtUsmvbXoEnXAZelmHWSGyeLFwb5/5gHyxVKOpvM+8JZCR5Q==`.
- Validações locais concluídas com builds do cliente e do servidor, smoke, testes da linha do tempo e de mídia e sintaxe do processo Electron.

## Produção de 28/12/2026 — Cosméticos em cantos 1:1 integrados à moldura, placas animadas, Criador Visual, Novidades da Versão e temas multijogos

Web e Desktop Windows (`1.0.43`) publicados a partir de `a26a95b1fdf7cc25fc577b0a901021adfb57319e` (iOS mantido intencionalmente em `1.0.31` conforme orientação explícita do usuário).

- Troca concluída em produção (`~07:31 UTC`). Build `1401f10bb577`, imagem `sha256:8a7e2fe19a5f40469dbfeb93ee17ecc737d07028171a9bc4f87d3ef7ca74f443`, release `/opt/resenhacast-releases/a26a95b1fdf7cc25fc577b0a901021adfb57319e-20261228T073043Z`. Contêiner `resenhacast` ativo e `running healthy`.
- Backup `/opt/resenhacast-backups/20261228T073043Z` com imagem de rollback (`resenhacast:rollback-20261228T073043Z`), configuração + Caddyfile (`config-and-original-source.tar.gz`, excluindo `data/`) e backup consistente online do SQLite (`dist/backup.js`). Sem alteração adicional de schema (schema v12).
- Contêiner isolado `resenhacast-check-20261228T073043Z` validado com `/health`; saúde local (`http://127.0.0.1:3000/health` → `{"ok":true,"rooms":0,"peers":0,"buildId":"1401f10bb577"}`), raiz (`200`), `/api/auth/me` anônimo (`401`) e HTTPS (`https://app.resenhacast.online/health` → `{"ok":true,"buildId":"1401f10bb577"}`) conferidos. `livekit` (`running`) e `caddy` (`active`) preservados sem interrupção nem `--remove-orphans`.
- **Desktop Windows (`1.0.43`):** `/desktop-updates/latest.yml` (`version: 1.0.43`) e `ResenhaCast-Setup-1.0.43.exe` (`82912647` bytes, SHA-512 `LaWjd/HaMb91xIr2wczhMGtSCi9HtCrfS+Uke8UbW58KJs+jEKFvgPfBG8Z7vxXBqQHqJ10c1S45xk3E3wLfnA==`) publicados em `/opt/resenhacast/data/desktop-releases/` e respondendo em `https://app.resenhacast.online/desktop-updates/latest.yml`.
- **iOS IPA:** mantido em `1.0.31` (sem publicação de IPA neste ciclo por instrução do usuário para adiar alterações móveis iOS).
- Validações locais executadas antes do commit (`a26a95b`): `client run build`, `server run build`, `node --check desktop/src/main.js`, `chat-timeline-test.cjs`, `media-unit-test.cjs`, `smoke-test.mjs` e auditoria visual ao vivo em browser Desktop `1440x900` e Mobile `390x844` (chamada WebRTC multi-dispositivo real não testada neste ciclo local).

# Estado verificado — 24/12/2026

## Produção de 24/12/2026 — Prévia pausada do YouTube com título real no pop-up AO VIVO do Cinex

Web publicado a partir de `3b4590a96278a5c11eb1590ae35cc64f32e13729` (Desktop Windows `1.0.41` consome o build Web atualizado diretamente sem necessidade de recompilar o instalador; iOS segue adiado).

- Troca concluída em produção (~23:33 UTC). Build `59ae97d5713f`, imagem `sha256:06c86f07b954ff4e12761be8a1993417b84f7778081146b698fdacdf652553c5`, release `/opt/resenhacast-releases/3b4590a96278a5c11eb1590ae35cc64f32e13729-20261224T233317Z`. Contêiner `resenhacast` ativo e `healthy`.
- Backup `/opt/resenhacast-backups/20261224T233317Z` com imagem de rollback (`resenhacast:rollback-20261224T233317Z`), configuração + Caddyfile (`config-and-original-source.tar.gz`, excluindo `data/`) e backup online consistente do SQLite (`dist/backup.js`). Sem alteração de schema (schema v11).
- Contêiner isolado `resenhacast-check-20261224T233317Z` validado com `/health`, `ffmpeg 8.1.4` e `ffprobe 8.1.4`; saúde local (`http://127.0.0.1:3000/health` → `{"ok":true,"buildId":"59ae97d5713f"}`) e HTTPS (`https://app.resenhacast.online/health` → `{"ok":true,"buildId":"59ae97d5713f"}`) conferidas. `livekit` (`running`) e `caddy` (`active`) preservados sem interrupção.
- **Desktop Windows (`1.0.41`):** `/desktop-updates/latest.yml` (`version: 1.0.41`) e `ResenhaCast-Setup-1.0.41.exe` (`82912426` bytes) permanecem íntegros em `HTTP 200`, carregando o build Web `59ae97d5713f`.
- Validações executadas após a última alteração de código (`19f9c58`): `client run build`, `server run build`, `node scripts/smoke-test.mjs` e Playwright E2E (`repro-yt.cjs` com inspeção visual do pop-up `AO VIVO` do `Cinex` exibindo o título real do vídeo e a prévia estilo embed pausado `.rc-live-pop-thumb.is-yt-paused`).

## Produção de 24/12/2026 — Correção do loop de seeks/stutter, qualidade real (setPlaybackQualityRange), legendas ASR e botão central Play/Pausa

Web e Desktop Windows (`1.0.41`) publicados a partir de `963253b80b605762bf3db052fcae49f56eb195f3` (iOS mantido adiado conforme orientação do usuário).

- Troca concluída em produção (~22:59 UTC). Build `6c52aaa14f31`, imagem `sha256:f262bbc63ba1c6a6f995519f33ab4cc116cbf8c6421abe921586058ae001b689`, release `/opt/resenhacast-releases/963253b80b605762bf3db052fcae49f56eb195f3-20261224T225822Z`. Contêiner `resenhacast` ativo e `healthy`.
- Backup `/opt/resenhacast-backups/20261224T225822Z` com imagem de rollback (`resenhacast:rollback-20261224T225822Z`), configuração + Caddyfile (`config-and-original-source.tar.gz`, excluindo `data/`) e backup online consistente do SQLite (`dist/backup.js`). Sem alteração de schema (schema v11).
- Contêiner isolado `resenhacast-check-20261224T225822Z` validado com `/health`, `ffmpeg 8.1.4` e `ffprobe 8.1.4`; saúde local (`http://127.0.0.1:3000/health` → `{"ok":true,"buildId":"6c52aaa14f31"}`) e HTTPS (`https://app.resenhacast.online/health` → `{"ok":true,"buildId":"6c52aaa14f31"}`) conferidas. `livekit` (`running`) e `caddy` (`active`) preservados sem interrupção.
- **Desktop Windows (`1.0.41`):** `/desktop-updates/latest.yml` (`version: 1.0.41`) e `ResenhaCast-Setup-1.0.41.exe` (`82912426` bytes, SHA-512 `+fSEXLoKRwbKMLjMqEuc2lexZvkcbk0NeItruECJumbkCmE7fHChkKIfVZeM9TDG/Vk7+5J6Pv4TTaHDZU5MLQ==`) publicados e respondendo `HTTP 200` em `https://app.resenhacast.online/desktop-updates/latest.yml`.
- **iOS IPA:** intencionalmente não publicado neste ciclo por instrução do usuário.
- Validações executadas após a última alteração de código (`963253b`): `client run build`, `server run build`, `node --check desktop/src/main.js`, `node scripts/smoke-test.mjs`, Playwright E2E Web (`repro-yt.cjs`: legendas off por padrão, `PAUSADO`/`AO VIVO` pelo botão central `.cin-center-play`, ocultação da interface ao clicar fora, troca de qualidade sem `loadVideoById`, `STEADY_PLAYBACK` de 4,5s com `seeks=0`/`waits=0`/`spinnerVisible=0`), teste ao vivo no Electron real (`desktop/node_modules/electron/dist/electron.exe` confirmando listagem e renderização de legenda automática ASR `kind: "asr"`, desativação limpa e troca real de resolução via `setPlaybackQualityRange` para `1920x1080` e `426x240`) e `verify-cinema-ui.cjs`.

## Produção de 24/12/2026 — YouTube no Cineminha: legendas OFF por padrão, qualidade individual e recuperação pós-anúncio/buffering

Web e Desktop Windows (`1.0.40`) publicados a partir de `ea6b4ba0300b065db7c4496f3a4d3c8d50012d5b` (iOS mantido adiado conforme orientação do usuário).

- Troca concluída em produção (~22:38 UTC). Build `02ef8ab4e13e`, imagem `sha256:1c929e8de35f6338d29a844241338ea367b9281e5bbb217e24cd8536a2abb99a`, release `/opt/resenhacast-releases/ea6b4ba0300b065db7c4496f3a4d3c8d50012d5b-20261224T223747Z`. Contêiner `resenhacast` ativo e `healthy`.
- Backup `/opt/resenhacast-backups/20261224T223747Z` com imagem de rollback (`resenhacast:rollback-20261224T223747Z`), configuração + Caddyfile (`config-and-original-source.tar.gz`, excluindo `data/`) e backup online consistente do SQLite (`dist/backup.js`). Sem alteração de schema (schema v11).
- Contêiner isolado `resenhacast-check-20261224T223747Z` validado com `/health`, `ffmpeg 8.1.4` e `ffprobe 8.1.4`; saúde local (`http://127.0.0.1:3000/health` → `{"ok":true,"buildId":"02ef8ab4e13e"}`) e HTTPS (`https://app.resenhacast.online/health` → `{"ok":true,"buildId":"02ef8ab4e13e"}`) conferidas. `livekit` (`running`) e `caddy` (`active`) preservados sem interrupção.
- **Desktop Windows (`1.0.40`):** `/desktop-updates/latest.yml` (`version: 1.0.40`) e `ResenhaCast-Setup-1.0.40.exe` (`82911569` bytes, SHA-512 `lMam6F5FQrmiYDNKBddoSWtrGnv5KlEd+0wyk/H14dhjwgoth0ZqBSk/PZSP7EDxGxGtdpSg7R/cNpfve8uRGQ==`) publicados e respondendo `HTTP 200` em `https://app.resenhacast.online/desktop-updates/latest.yml`.
- **iOS IPA:** intencionalmente não publicado neste ciclo por instrução do usuário.
- Validações locais executadas após a última alteração de código (`ec213d1`): `client run build`, `server run build`, `node --check desktop/src/main.js`, `node scripts/smoke-test.mjs` e Playwright E2E (`repro-yt.cjs` confirmando legendas desligadas por padrão, menu `CC` com `Desativada` e faixas do vídeo, seletor de qualidade `240p` e `720p` com opções até `2160p (4K)` e resync automático após drift simulado); além das suítes `verify-cinema-ui.cjs`, `media-unit-test.cjs`, `chat-timeline-test.cjs`, `stream-state-test.mjs` e `chat-scroll-test.cjs` executadas antes do ajuste final de 1 linha de CSS no botão `CC`.

## Produção de 24/12/2026 — Correção da tela preta do YouTube no Cineminha (Desktop + Web)

Web e Desktop Windows (`1.0.39`) publicados a partir de `a9343c25a6d8340500c44bf3107e11606f25e299` (build iOS propositalmente adiado conforme solicitação explícita do usuário para priorizar Web VPS e Desktop Windows).

- Troca concluída em produção (~22:08 UTC). Build `19c42b9eaa70`, imagem `sha256:a3b4b516d51606dfcb2252ed699e7c93daa9c48d1c81f4ffdd4b7815dec5d8b2`, release `/opt/resenhacast-releases/a9343c25a6d8340500c44bf3107e11606f25e299-20261224T220721Z`. Contêiner `resenhacast` ativo e `healthy`.
- Backup `/opt/resenhacast-backups/20261224T220721Z` com imagem de rollback (`resenhacast:rollback-20261224T220721Z`), configuração + Caddyfile (`config-and-original-source.tar.gz`, excluindo `data/`) e backup online consistente do SQLite (`dist/backup.js`). Sem alteração de schema (schema v11).
- Contêiner isolado `resenhacast-check-20261224T220721Z` validado com `/health`, `ffmpeg 8.1.4` e `ffprobe 8.1.4`; saúde local (`http://127.0.0.1:3000/health` → `{"ok":true,"buildId":"19c42b9eaa70"}`), Web (`https://app.resenhacast.online/` → `200`, `/api/auth/me` → `401`) e `/health` HTTPS conferidos. `livekit` (`running`) e `caddy` (`active`) preservados sem interrupção.
- **Desktop Windows (`1.0.39`):** `/desktop-updates/latest.yml` (`version: 1.0.39`) e `ResenhaCast-Setup-1.0.39.exe` (`82911668` bytes, SHA-512 `x7WglBByB0KLQ/rIttEyRf7S/3o6lZGoIXEmiCr9n6AOgkDDafs7g1acWDc54YsgxDxmANR+GFyc1hm4MriN/g==`) publicados e respondendo `HTTP 200` em `https://app.resenhacast.online/desktop-updates/latest.yml`.
- **iOS IPA:** intencionalmente não publicado neste ciclo por instrução explícita do usuário (`4886a8f` anterior gerou tag `ios-v1.0.30`, que falhou na execução CI `51672311305`; iOS retomará apenas quando solicitado).
- Validações locais executadas após a última alteração de código: `client run build`, `server run build`, `node --check desktop/src/main.js`, reprodução ao vivo no Electron real (`desktop/node_modules/electron/dist/electron.exe` com reprodução de vídeo do YouTube em `state: 1` e AdBlocker ativo), Playwright E2E no Edge com 2 usuários (`cinScreen` / `cinYtStage` / `iframe` em `720×401` e PiP `358×201`, inspeção visual via screenshot + `verify-cinema-ui.cjs`), `node scripts/smoke-test.mjs`, `node --experimental-strip-types scripts/media-unit-test.cjs`, `node scripts/chat-timeline-test.cjs`, `node scripts/stream-state-test.mjs` e `node scripts/chat-scroll-test.cjs`.

## Produção de 24/12/2026 — Controle lateral do Cineminha em 3 abas, fila coletiva, modais nativos e permissões

Web, Windows 1.0.36 e iOS 1.0.28 (29) publicados de forma sincronizada a partir de `665ed37a0c70ce388f58c2c75b34a35ea99a9100`.

- Troca concluída em produção (~19:56 UTC). Build `b4ca199770e3`, imagem `sha256:fc9f57f29799feb95e5c0d091dbacc30d9db45d0dad479657b77f8bdb11b7ba8`, release `/opt/resenhacast-releases/665ed37a0c70ce388f58c2c75b34a35ea99a9100-20261224T195556Z`. Contêiner `resenhacast` ativo e `healthy`.
- Backup `/opt/resenhacast-backups/20261224T195556Z` com imagem de rollback (`resenhacast:rollback-20261224T195556Z`), configuração + Caddyfile (`config-and-original-source.tar.gz`, excluindo `data/`) e backup online consistente do SQLite (`dist/backup.js`). Sem alteração de schema (schema v11).
- Contêiner isolado `resenhacast-check-20261224T195556Z` validado com `/health`, `ffmpeg 8.1.4` e `ffprobe 8.1.4`; saúde local (`http://127.0.0.1:3000/health` → `{"ok":true,"buildId":"b4ca199770e3"}`) e HTTPS (`https://app.resenhacast.online/health` → `{"ok":true,"buildId":"b4ca199770e3"}`) conferidas. `livekit` (`running`) e `caddy` (`active`) preservados sem interrupção.
- **Desktop Windows (`1.0.36`):** `/desktop-updates/latest.yml` (`version: 1.0.36`) e `ResenhaCast-Setup-1.0.36.exe` (`82340413` bytes, SHA-512 `ji6vCMPww8GS34zs+LQogzoYBrmbl21eunqKfli4//VgNdu/XlTWVOgl/SqQk5+v0WgNM3ueq3yqQasj4UhTeA==`) publicados e respondendo em `https://app.resenhacast.online/desktop-updates/latest.yml`.
- **iOS IPA (`1.0.28 (29)`):** [ResenhaCast-iOS-1.0.28.ipa](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.28) de 13.598.466 bytes (SHA-256 `f6c20b2993aecd16cc1e2d09d3eb201e2e4608c74b580598d209350371a08140`) confirmado após a [execução 51656677262](https://github.com/ThaNogueira/resenhacast/actions/runs/51656677262).
- Validações locais executadas após a última alteração de código: `client run build`, `server run build`, `node scripts/smoke-test.mjs` (incluindo fila do Cineminha e permissões `PERM.ADMINISTRATOR` vs criador vs membro), `node scripts/media-unit-test.cjs`, `node scripts/chat-timeline-test.cjs`, `node scripts/stream-state-test.mjs`, `node scripts/chat-scroll-test.cjs` e suíte Playwright desktop/mobile (`verify-cinema-ui.cjs` com revisão visual dos prints em `1366×768` e `390×844` e stub local do módulo LiveKit). Chamada real multi-dispositivo em rede externa e teste físico em iPhone seguem pendentes no ambiente do usuário.

## Produção de 24/12/2026 — Pacote completo de Quality of Life estilo Discord, spoilers e som padronizado de chamada

Web, Windows 1.0.35 e iOS 1.0.27 (28) publicados de forma sincronizada a partir de `feede6d856f63dcb0986480cd67cf47968f40d09`.

- Troca concluída em produção (~19:16 UTC). Build `f2c1d0824a11`, imagem `sha256:1ee96341d043d2029868a333e3d6e1f815e3532ebcebc87cacccfae2d73d9545`, release `/opt/resenhacast-releases/feede6d856f63dcb0986480cd67cf47968f40d09-20261224T191605Z`. Contêiner `resenhacast` ativo e `healthy`.
- Backup `/opt/resenhacast-backups/20261224T191605Z` com imagem de rollback (`resenhacast:rollback-20261224T191605Z`), configuração + Caddyfile (`config-and-original-source.tar.gz`, excluindo `data/`) e backup online consistente do SQLite (`dist/backup.js`). Schema atualizado para **v11** (migrations v10 `attachments.spoiler`/`dm_attachments.spoiler` e v11 `pinned_messages`).
- Contêiner isolado `resenhacast-check-20261224T191605Z` validado com `/health`; saúde local (`http://127.0.0.1:3000/health` → `{"ok":true,"buildId":"f2c1d0824a11"}`) e HTTPS (`https://app.resenhacast.online/health` → `{"ok":true,"buildId":"f2c1d0824a11"}`) conferidas. `livekit` (`running`) e `caddy` (`active`) preservados sem interrupção.
- **Desktop Windows (`1.0.35`):** `/desktop-updates/latest.yml` (`version: 1.0.35`) e `ResenhaCast-Setup-1.0.35.exe` (`82340237` bytes, `sha512: raLPv+esaI6ctgdLZLBmQqqpYqfthdhoqrHB0/nUYuKFQwj7epPNtBllqIey/3kp7bxui+a7wY5q9G/JwGSGgA==`) publicados e respondendo em `https://app.resenhacast.online/desktop-updates/latest.yml`.
- **iOS IPA (`1.0.27 (28)`):** [ResenhaCast-iOS-1.0.27.ipa](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.27) de 13.598.465 bytes (SHA-256 `b2a29fc3249ac1d16d1cd0daca5afdcea1c1224e539dbd619518fc924106c5b5`) confirmado após a [execução 51650159418](https://github.com/ThaNogueira/resenhacast/actions/runs/51650159418).
- Validações locais executadas após a última alteração de código: `client run build`, `server run build`, `node scripts/smoke-test.mjs`, `node scripts/media-unit-test.cjs`, `node scripts/chat-timeline-test.cjs`, `node scripts/stream-state-test.mjs`, e suítes Playwright desktop/mobile (`verify-fixes-qol.cjs` + `verify-all-qol.cjs` com revisão visual de screenshots `12`–`23`). Chamada real multi-dispositivo em rede externa e teste físico em iPhone seguem pendentes no ambiente do usuário.

## Produção de 24/12/2026 — Legendas de cinema (estilo, tamanho, altura arrastável e deduplicação)

Web, Windows 1.0.34 e iOS 1.0.26 (27) publicados de forma sincronizada a partir de `9344e89f79b6a41b79c805117030398a12f8dc9b`.

- Troca concluída em produção (~06:30 UTC). Build `3ee26669545f`, imagem `sha256:79f3909762c7a2013da619b3eed2648d4fe43a475be9cf2dc936b1bb83405918`, release `/opt/resenhacast-releases/9344e89f79b6a41b79c805117030398a12f8dc9b-20261224T062921Z`. Contêiner `resenhacast` ativo e `healthy`.
- Backup `/opt/resenhacast-backups/20261224T062921Z` com imagem de rollback (`resenhacast:rollback-20261224T062921Z`), configuração + Caddyfile (`config-and-original-source.tar.gz`) e backup online do SQLite (`dist/backup.js`). Sem alteração de schema (schema v9).
- Contêiner isolado validado com `/health`; saúde local (`{"ok":true,"buildId":"3ee26669545f"}`) e HTTPS (`https://app.resenhacast.online/` `200`, `/health` `200`, `/api/auth/me` sem sessão `401`) conferidas. `livekit` e `caddy` preservados sem interrupção.
- **Desktop Windows (`1.0.34`):** `/desktop-updates/latest.yml` (`version: 1.0.34`) e `ResenhaCast-Setup-1.0.34.exe` (`82340282` bytes, SHA-512 `zDsjBbAMVAJrtLB+R6C3uA4eiSjY/K5lwsA2B/tCItEROatMH7lYvYFYjFoslkffJzLHB0ElWEew09CmkozVug==`) publicados e respondendo `HTTP 200`.
- **iOS IPA (`1.0.26 (27)`):** [ResenhaCast-iOS-1.0.26.ipa](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.26) de 13.598.463 bytes (SHA-256 `eaf75f93e63823f4ec63b391a585b9e8c8f1ea0a4118e79c48b64a6171cf2b8a`) confirmado após a [execução 51526899681](https://github.com/ThaNogueira/resenhacast/actions/runs/51526899681).
- Validações locais após a última alteração de código: `client run build`, `server run build`, `smoke-test.mjs`, `media-unit-test.cjs`, `chat-timeline-test.cjs`, `stream-state-test.mjs` e verificação visual/geométrica no Edge (`SUBTITLES_CUSTOMIZATION_PASSED`: remoção da quebra por palavra, deduplicação de cues sobrepostos, slider de tamanho `70%` reduzindo `15.552px` → `12.096px`, estilos `Fundo`/`Branca`/`Amarela` e arrasto direto da legenda verticalmente em `-80.2 px`). Chamada real multi-dispositivo e teste físico em iPhone seguem pendentes.

## Produção de 24/12/2026 — Correção definitiva de buffer multi-arquivo, seek HLS, caminhos longos e lista individual de buffers

Web, Windows 1.0.32 e iOS 1.0.24 (25) publicados de forma sincronizada a partir de `8acbfed919f885eac10159514fac1de490aee730`.

- Troca concluída em produção (~06:13 UTC). Build `b888dacbf5db`, imagem `sha256:9bfb051c4a554509c93b8342d805e500407757d054965a5af8faa5891d8e4215`, release `/opt/resenhacast-releases/8acbfed919f885eac10159514fac1de490aee730-20261224T061258Z`. Contêiner `resenhacast` ativo e `healthy`.
- Backup `/opt/resenhacast-backups/20261224T061258Z` com imagem de rollback (`resenhacast:rollback-20261224T061258Z`), configuração + Caddyfile (`config-and-original-source.tar.gz`) e backup online do SQLite (`dist/backup.js`). Sem alteração de schema (schema v9).
- Conforme solicitação explícita do usuário para zerar a biblioteca e caches antigos antes dos testes em produção, foram removidos todos os registros em `cinema_variants`, `cinema_videos` e `cinema_folders` no SQLite e todos os arquivos/caches antigos em `/opt/resenhacast/data/cinema/*`.
- Contêiner isolado validado com `/health`, `ffmpeg 8.1.4`, `ffprobe 8.1.4` e `libx264`. Saúde local (`http://127.0.0.1:3000/health` → `{"ok":true,"buildId":"b888dacbf5db"}`) e HTTPS (`https://app.resenhacast.online/` `200`, `/health` `200`, `/api/auth/me` sem sessão `401`) conferidas. `livekit` e `caddy` preservados sem interrupção.
- **Desktop Windows (`1.0.32`):** `/desktop-updates/latest.yml` (`version: 1.0.32`) e `ResenhaCast-Setup-1.0.32.exe` (`82340295` bytes, SHA-512 `R9pHCoxznw1aJzj72R9ue0fXf0uChvQ4vZRxbDW6LDuOxL0nAJFwfIiwW2+tktjHqKOjAjL2Tu0f2Fnj88V5+A==`) publicados e respondendo `HTTP 200`.
- **iOS IPA (`1.0.24 (25)`):** [ResenhaCast-iOS-1.0.24.ipa](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.24) de 13.598.461 bytes (SHA-256 `cb004cc63fbf7a06097b6fe97c4145c71f96781cfeb9931d1ccf6c13e8991164`) confirmado após a [execução 51523503100](https://github.com/ThaNogueira/resenhacast/actions/runs/51523503100).
- Validações locais após a última alteração de código: builds (`server` e `client`), `node scripts/smoke-test.mjs`, `node scripts/media-unit-test.cjs`, `node scripts/chat-timeline-test.cjs`, `node scripts/stream-state-test.mjs`, suíte visual `verify-ui.cjs` (`ALL_BROWSER_ASSERTIONS_PASSED`) e teste ponta a ponta real no Edge (`verify-magnet-e2e.cjs`: reprodução de JoJo multi-áudio/legenda, salto real pela barra de progresso para `609.1s` com verificação MD5 de segmentos distintos `740b05d8...` vs `e1db6c86...`, troca direta para *Big Buck Bunny* sem retorno ao vídeo anterior e lista/exclusão individual em `Torrents em buffer local`, `MAGNET_E2E_VERIFICATION_PASSED`). Chamada real simultânea entre múltiplos usuários em hardware físico para comparação de FPS/áudio e validação em dispositivo iPhone físico seguem dependentes do ambiente do usuário.

## Produção de 24/12/2026 — Magnet HLS sincronizado, Seek Cues, Barra YouTube, Legendas, PiP 4 Cantos e Sons MP3

Web, Windows 1.0.30 e iOS 1.0.22 (23) publicados de forma sincronizada a partir de `8f67052596eacd777d5302b54638e34cd203d47e`.

- Troca iniciada e concluída em produção (~05:04 UTC). Build `4b6dc4cdebbb`, imagem `sha256:4cda0f13d1df43985f1f214fc0eb5de20bdf08f79db4df4c7c3574d072eb11cb`, release `/opt/resenhacast-releases/8f67052596eacd777d5302b54638e34cd203d47e`. Contêiner `resenhacast` ativo e `healthy`.
- Backup `/opt/resenhacast-backups/20261224T050330Z-8f67052` com imagem de rollback (`resenhacast:rollback-20261224T050330Z`), `.env` e backup online do SQLite (`VACUUM INTO`, 464K). Sem alteração de schema (schema v9).
- Imagem isolada validada dentro do Alpine antes do swap com magnet real multi-áudio/multi-legendas (`[Judas] JoJo - S01E01.mkv`, `duration=1432s`, `INITIAL_READY readySec=12 dl=14%`, salto real via bloco `Cues` com `REQUEST_SEEK_600_RESTART=true` e `SEEK_600_SYNC_READY! rev=2 base=600 readySec=8`).
- Saúde local (`http://127.0.0.1:3000/health` → `{"ok":true,"buildId":"4b6dc4cdebbb"}`) e HTTPS (`https://app.resenhacast.online/` `200`, `/health` `200`, `/api/auth/me` sem sessão `401`) conferidas. `livekit` preservado sem interrupção.
- **Desktop Windows (`1.0.30`):** `/desktop-updates/latest.yml` (`version: 1.0.30`) e `ResenhaCast-Setup-1.0.30.exe` (`82340344` bytes) publicados e respondendo `HTTP/2 200`.
- **iOS IPA (`1.0.22 (23)`):** [ResenhaCast-iOS-1.0.22.ipa](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.22) de 13.598.464 bytes (SHA-256 `350ac26aa1c9991f2f72f4d2f7ca9b79530b254bbfe00b5a83786b6aac3c660e`) confirmado após a [execução 51514188748](https://github.com/ThaNogueira/resenhacast/actions/runs/51514188748).
- Validações locais executadas com aprovação após a última edição: `client run build`, `server run build`, `node scripts/smoke-test.mjs`, `node scripts/media-unit-test.cjs`, `node scripts/chat-timeline-test.cjs`, `node scripts/stream-state-test.mjs` e roteiro Playwright em navegadores reais desktop/mobile (`ALL_BROWSER_ASSERTIONS_PASSED`, incluindo verificação visual das capturas `01`–`09` e `07b`). Chamada real simultânea entre múltiplos usuários em hardware físico para comparação de FPS/áudio e validação em dispositivo iPhone físico (Safari + ReplayKit) seguem dependentes do ambiente do usuário.

## Produção de 24/12/2026 — Multistream voluntário, AO VIVO, PiP interno, Cineminha e Magnet Links

Web, Windows 1.0.26 e iOS 1.0.18 (19) publicados a partir de `dd9164368bc9afc05b1d81382e1e2944c4e72585`. As mudanças atendem à Web e ao Desktop; o IPA nativo acompanha a revisão.

- Troca iniciada às 03:35:26 UTC (com autorização do usuário; havia 1 sala com 2 participantes antes da troca). Build `50e0b3a673df`, imagem `sha256:4b54df658286a868f1fc741d292ac97aee2ca1ef88844ac7760d42f109336abb`. Release `/opt/resenhacast-releases/dd9164368bc9afc05b1d81382e1e2944c4e72585-20261224T033118Z`.
- Backup `/opt/resenhacast-backups/20261224T033118Z` com imagem anterior (`resenhacast:rollback-20261224T033118Z`), Compose, configuração (sem `data/`), `latest.yml.prev` e backup online do SQLite (`dist/backup.js`). Sem alteração de schema (schema v9). Imagem isolada validada com `/health` e `ffmpeg 8.1.4`.
- Aplicação `running healthy`, `livekit` `running`, `caddy` `active`. Saúde local e HTTPS (`{"ok":true,"buildId":"50e0b3a673df"}`), raiz `200`, `/api/auth/me` sem sessão `401` e `/desktop-updates/latest.yml` `200` (`version: 1.0.26`).
- [IPA sem assinatura](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.18) de 13.598.463 bytes (SHA-256 `fdd13e142a39e8d40eb4e63d22982f2385915b3fdd3a1b37d74ed6ced11779bf`) confirmado após a [execução 51501022485](https://github.com/ThaNogueira/resenhacast/actions/runs/51501022485).
- Builds de cliente/servidor, `smoke-test.mjs`, `media-unit-test.cjs`, `chat-timeline-test.cjs` e `stream-state-test.mjs` passaram. Testes manuais em dois dispositivos reais (LiveKit real, PiP por toque, miniaturas, sons e comparação de FPS) e instalação opcional de `webtorrent` na VPS seguem pendentes.

## Produção de 21/12/2026 — Chat e cadência da transmissão

Web, Windows 1.0.25 e iOS 1.0.17 (18) publicados a partir de `09579784b5ef4ccbfd893bd323a0f384ed12ac4a`. As otimizações são da Web e do desktop. O IPA nativo acompanha a revisão.

- Troca iniciada às 18:44:58 UTC sem participantes. Build `5367657ec517`, imagem `sha256:516e544d8e022f4492015d696d5436558580465c49cf46b5810890f57b273866`. Release `/opt/resenhacast-releases/09579784b5ef4ccbfd893bd323a0f384ed12ac4a-20261221T184011Z`.
- Backup `/opt/resenhacast-backups/20261221T184011Z` com imagem, Compose, configuração, manifesto anterior, cópia dos dados em operação e SQLite online validado com quick_check. Usar o SQLite online como referência consistente. Sem alteração de schema. Imagem isolada com saúde, libx264 e ffprobe conferidos.
- Aplicação healthy com volume preservado, saúde local e HTTPS, HTML e WebSocket sem sessão (401) conferidos. Caddy e LiveKit ativos. Manifesto, EXE e blockmap comparados integralmente via HTTPS. [IPA sem assinatura](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.17) de 13.598.461 bytes confirmado após a [execução da tag](https://github.com/ThaNogueira/resenhacast/actions/runs/50871671062).
- Builds, smoke, testes de chat, duas pontas locais com mídia sintética, perda e recuperação passaram. [Medições e limitações](RETOMAR-CHAT-DESKTOP.md). Não houve chamada de teste em produção.

## Produção de 21/12/2026 — Desempenho do chat, compartilhamento em jogos, Discord e Cineminha

Web, Windows 1.0.24 e iOS 1.0.16 (17) saíram de `44df2ee24a18d54d4e385090b7047e8a2d98a135`. As mudanças de interface atendem à Web e ao Windows. O iOS nativo acompanha a revisão. A preparação anterior gerou o IPA 1.0.15, mas a Web e o updater passaram direto da revisão ff63086 à 44df2ee.

- Troca às 05:54:56 UTC com zero participantes. Build `65383b8638ed`, imagem `sha256:f647412d5663b2a8cae940a6dc2c9bf4fe816b6f2356dd0ae32bade0f1c55c28`, release `/opt/resenhacast-releases/44df2ee24a18d54d4e385090b7047e8a2d98a135-20261221T054115Z`. Volume preservado, saúde local e HTTPS confirmada, LiveKit e Caddy ativos. Login validado no Edge e WebSocket sem sessão recusado com HTTP 401.
- Backup `/opt/resenhacast-backups/20261221T054115Z` com imagem anterior, configuração, Compose, manifesto anterior, SQLite online e cópia de dados sincronizada com o serviço pausado. Ambos os bancos passaram no quick_check com schema 9. Imagem isolada validada com FFmpeg e FFprobe.
- Windows sem assinatura, 82.340.091 bytes. Auxiliares de áudio e carga verificados. Manifesto, instalador, blockmap e download pela API conferidos byte a byte via HTTPS. [Execução iOS](https://github.com/ThaNogueira/resenhacast/actions/runs/50738414616) publicou o [IPA sem assinatura](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.16) de 13.598.461 bytes.
- Edge no perfil padrão com 120 mensagens e 35 links de vídeo simulados. A mediana do processamento síncrono da tecla e layout foi de 5,1 ms na base e 0,4 ms na validação final. Os players montados caíram de 35 para 4. Com mais 500 membros simulados, 0,3 ms e 3 players. O teste mede trabalho síncrono e exclui pintura e reprodução real.
- Builds, smoke, rolagem de canais e DMs, figurinhas, preferências persistidas e quatro larguras de tela, envio e reprodução de WebM, emojis, GIFs, testes unitários de mídia e duas sessões locais com LiveKit sob carga e perda simulada passaram. Sem medição de latência no LoL, FPS garantido ou teste físico de iPhone.

## Produção de 20/12/2026 — Controles de chamada e presença do Cinex

Web, Windows 1.0.22 e iOS 1.0.14 (15) saíram de `ff6308697d208f4fd4fa3932a6e93921416f5fc7`. As mudanças visuais atendem à Web e ao Windows. O app nativo iOS acompanha a revisão.

- VPS às 06:44:15 UTC sem participantes. Build `48e5ecca9e02`, imagem `sha256:f2920f6b0ec79b1857f69d210d25ffc41e801e4d8d63976b99b442544f058fda`, release `/opt/resenhacast-releases/ff6308697d208f4fd4fa3932a6e93921416f5fc7-20261220T064236Z`. Volume preservado. Saúde local e HTTPS confirmada, LiveKit e Caddy ativos.
- Backup `/opt/resenhacast-backups/20261220T064236Z` com imagem anterior, configuração, Compose, manifesto anterior, SQLite online e snapshot sincronizado com o app pausado. Ambos os bancos passaram no quick_check com schema 9.
- Instalador sem assinatura de 82.280.672 bytes. Helper conferido. Manifesto, instalador, blockmap e arquivos do cliente verificados pelas URLs públicas. [Execução iOS](https://github.com/ThaNogueira/resenhacast/actions/runs/50592527866) com [IPA sem assinatura](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.14) de 13.598.462 bytes.
- Builds, smoke test, figurinhas e duas contas locais com mídia sintética passaram. O teste de salto ao fim agora aguarda ambos os clientes antes de comparar posições. Imagem isolada validada com conversão de figurinha. Em produção, login carregado no Edge e WebSocket anônimo recusado. Sem teste físico no iPhone.

## Produção de 20/12/2026 — Figurinhas com som

Web, Windows 1.0.21 e iOS 1.0.13 (14) saíram de `b64ce5afdddec5250483ccbb584c8c9713442dcf`. Inclui também o modo Auto do Cineminha na Web e no Windows.

- VPS às 06:02:59 UTC, build `ed0aec66cedd`, imagem `sha256:2b30d67c27e1cf9fd7338e9f096882de547e3f546b64d0535837beeae9fb44de`, release `/opt/resenhacast-releases/b64ce5afdddec5250483ccbb584c8c9713442dcf-20261220T055948Z`. Duas conexões antes da troca, zero logo após e uma na última consulta. Volume preservado, saúde local e HTTPS confirmada, LiveKit e Caddy ativos.
- Backup `/opt/resenhacast-backups/20261220T055948Z` com imagem anterior, configuração, Compose, manifesto anterior, SQLite online e dados sincronizados com o contêiner pausado. Ambos os bancos passaram no quick_check com schema 9.
- Instalador sem assinatura de 82.280.628 bytes. Helper conferido, manifesto, instalador, blockmap, JS e CSS conferidos pelas URLs públicas. [Execução iOS](https://github.com/ThaNogueira/resenhacast/actions/runs/50588692091) concluída com [IPA sem assinatura](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.13) de 13.598.461 bytes.
- Builds e smoke test passaram. O Edge local confirmou o limite, rejeição de vídeo sem áudio, exclusividade, três ciclos e retorno ao chat. A imagem isolada converteu um vídeo de oito segundos. Em produção, login carregado no Edge e WebSocket anônimo recusado. Sem teste físico no iPhone.

## Produção de 19/12/2026 — Áudio da chamada e do Cineminha

Web, Windows 1.0.20 e iOS 1.0.12 (13) saíram do commit `d444ab0d50e2722fdcb234eeff4f9e69dd111b8d`. Os ajustes de áudio são da Web e do Windows. A interface do Cineminha continua ausente do app nativo iOS.

- VPS sem participantes na troca às 23:01:52 UTC. Imagem `sha256:8d4b6c0ad413ec577be24c1ce2b9f6bcaf91ac1c1a4066d2d599dca4dd59fb24`, build `3d8ee737eeed`, release `/opt/resenhacast-releases/d444ab0d50e2722fdcb234eeff4f9e69dd111b8d-20261219T230026Z`. Volume preservado, LiveKit e Caddy ativos. Saúde local e HTTPS, login no Edge, recusa do WebSocket anônimo e JS e CSS verificados.
- Backup `/opt/resenhacast-backups/20261219T230026Z` com imagem anterior, Compose, configuração, manifesto anterior, SQLite online e dados sincronizados com o contêiner pausado. Ambos os bancos passaram no quick_check com schema 9.
- Instalador sem assinatura de 82.280.692 bytes, manifesto e blockmap conferidos pelas URLs públicas. [Execução da tag](https://github.com/ThaNogueira/resenhacast/actions/runs/50551025310) concluída com [IPA sem assinatura](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.12) de 13.561.200 bytes.
- Builds, smoke test e imagem isolada passaram. O teste sintético com duas contas passou em `9b3c8a9`, com código idêntico. A repetição durante o build não chegou ao cadastro. Sem teste com dispositivos físicos.

## Produção de 19/12/2026 — Barra do Cinex e exclusão por administradores

Web, Windows 1.0.19 e iOS 1.0.11 (build 12) saíram do commit `0390663beda36ce7e7127a91e4ad10defb44efb7`. Na Web e no Windows, a barra tem play e pausa sincronizados e tela cheia individual. Só o dono do servidor e administradores podem excluir filmes. O iOS ainda não tem a interface nativa do Cineminha.

- **VPS.** O contêiner iniciou às 22:47:25 UTC com a imagem `sha256:43d2bc17419ce45fbe26b27fac90b2913e3fe8f1f8a60f436e8ebccb49de57d5`, release `/opt/resenhacast-releases/0390663beda36ce7e7127a91e4ad10defb44efb7-20261219T224516Z` e build `f1739e76bce8`. Havia uma conexão em chamada antes da troca, zero logo após e uma na última conferência. Volume preservado, contêiner saudável e LiveKit e Caddy ativos.
- **Backup.** `/opt/resenhacast-backups/20261219T224516Z` inclui imagem `resenhacast:rollback-20261219T224516Z`, configuração, Compose, manifesto anterior, SQLite online e dados sincronizados com o contêiner pausado. Os bancos passaram no quick_check com schema 9.
- **Windows.** Instalador sem assinatura `ResenhaCast-Setup-1.0.19.exe` (82.280.641 bytes). Helper nativo conferido. Manifesto, instalador e blockmap públicos idênticos aos locais.
- **iOS.** [Execução da tag](https://github.com/ThaNogueira/resenhacast/actions/runs/50549596917) concluída com [IPA sem assinatura](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.11) de 13.561.201 bytes.
- **Verificações.** Builds e smoke test passaram. Duas sessões locais do Edge com mídia sintética validaram sincronização, tela cheia, permissões e exclusão durante a reprodução. A imagem isolada passou em saúde, FFmpeg, FFprobe e libx264. Em produção, saúde local e HTTPS, login no Edge, recusa de WebSocket anônimo e arquivos JS e CSS do Cineminha, palco e aplicação conferidos. Sem teste com dispositivos físicos ou reprodução em produção.

## Produção de 19/12/2026 — Cineminha com Cinex

Web, Windows 1.0.18 e iOS 1.0.10 (build 11) saíram do commit `520a4ffcb279abfa7d6c1781d3288634440b816c`. A biblioteca renovada, o Cinex e o filme no palco da chamada estão disponíveis na Web e no Windows. O app nativo para iOS acompanha a revisão sem a interface do Cineminha.

- **VPS.** Troca sem participantes. Contêiner iniciado às 22:31:55 UTC, imagem `sha256:0bc2a39711dc3449828bbf4f5e139effea38d0e8f255d4c568a3e334c29be5fc`, release `/opt/resenhacast-releases/520a4ffcb279abfa7d6c1781d3288634440b816c-20261219T222957Z`, build `e67eb7e376f6`. Volume preservado. Saúde local e HTTPS confirmada, LiveKit e Caddy ativos. Tela de login carregada no Edge e conexão WebSocket anônima rejeitada. As imagens do Cinex, o JS e o CSS do Cineminha e o módulo principal publicados conferem byte a byte com o build local.
- **Recuperação.** `/opt/resenhacast-backups/20261219T222957Z` guarda a imagem anterior `resenhacast:rollback-20261219T222957Z`, configuração, Compose, manifesto anterior, SQLite online e cópia dos dados sincronizada com o contêiner pausado. Os dois bancos passaram em quick_check com schema 9.
- **Windows.** Instalador sem assinatura `ResenhaCast-Setup-1.0.18.exe` (82.280.734 bytes). Helper nativo conferido. SHA-512 do instalador, blockmap e manifesto conferidos pelas URLs públicas do atualizador.
- **iOS.** [Execução 50548065049](https://github.com/ThaNogueira/resenhacast/actions/runs/50548065049) concluída. [IPA sem assinatura](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.10) de 13.561.200 bytes. Conferidos SHA-256, integridade do arquivo e versões do app e da extensão ReplayKit.
- **Validação.** Builds Web e servidor, smoke, metadados simulados e teste local com duas contas no Edge e LiveKit passaram. Conferidos envio retomável, reprodução, busca, sincronização, resolução individual, tela cheia, entrada e saída pelo Cinex e controles em 390 e 1366 px. Sem sessão autenticada em produção ou instalação em aparelhos físicos.

## Produção de 19/12/2026 — Continuidade de voz

Web, Windows 1.0.17 e iOS 1.0.9 (build 10) saíram do commit `b3717b7c1b192342b641d7f27922367301fd531c`. O novo processamento de microfone se aplica à Web e ao Windows compatíveis. O iOS acompanha a revisão sem alterações no processamento de voz nativo.

- **VPS.** Um participante antes da troca e zero na primeira consulta posterior. Novo contêiner iniciado às 18:02:03 UTC, imagem `sha256:8e39e880c8517d7b3b6a19270112ca37ae19fae03f0ae195cf75c8b4fee8035c`, release `/opt/resenhacast-releases/b3717b7c1b192342b641d7f27922367301fd531c-20261219T180012Z`, build `30901934a784`. Volume preservado, saúde local e HTTPS confirmada, LiveKit e Caddy ativos. Login carregado no Edge, módulo de voz acessível e WebSocket anônimo rejeitado.
- **Recuperação.** `/opt/resenhacast-backups/20261219T180012Z` guarda imagem anterior `resenhacast:rollback-20261219T180012Z`, configuração, Compose, manifesto do atualizador, SQLite online e cópia dos dados sincronizada com o contêiner pausado. As duas cópias do banco passaram no quick_check com schema 9.
- **Windows.** Instalador sem assinatura `ResenhaCast-Setup-1.0.17.exe` (82.280.854 bytes). Helper de áudio conferido. SHA-512 do executável, blockmap e latest.yml conferidos pelas URLs públicas.
- **iOS.** [Execução 50520611688](https://github.com/ThaNogueira/resenhacast/actions/runs/50520611688) concluída. [IPA sem assinatura](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.9) de 13.561.200 bytes. Conferidos SHA-256, integridade do arquivo e versões do app e da extensão ReplayKit.
- **Validação.** Builds, smoke e testes unitários de mídia passaram. Testes sintéticos anteriores à publicação no Electron e com dois clientes Edge em LiveKit local estão em [Desenvolvimento](DESENVOLVIMENTO.md). Sem chamada autenticada em produção, testes em aparelhos físicos ou validação com jogo pesado. A causa do episódio específico de voz robótica permanece sem confirmação.

## Produção de 19/12/2026 — Cineminha

Web, Windows 1.0.16 e iOS 1.0.8 (build 9) saíram do commit `1a9482af3f8ce2c9d821e685471b984cd3feb437`. O Cineminha está na Web e no Windows. O app nativo iOS acompanha a versão sem a interface de cinema. O TMDB segue desativado por falta de token. A biblioteca usa títulos e miniaturas locais.

- **VPS.** Troca sem participantes às 17:10:59 UTC. Imagem `sha256:0495f7444182273082424beb2558d841dcdf1d3768fe3aa02d8f82b56aa7ff86`, release `/opt/resenhacast-releases/1a9482af3f8ce2c9d821e685471b984cd3feb437-20261219T170828Z`, build `1e677096fb7f`. Volume preservado, 123 GiB livres, banco em schema 9 com quick_check OK, contêiner saudável, LiveKit e Caddy ativos. Saúde local e HTTPS, login no Edge, módulo Cineminha e rejeição de acessos anônimos na API e no WebSocket verificados. FFmpeg e ffprobe 8.1.4 validados com conversão isolada de 1080p para 720p H.264/AAC.
- **Recuperação.** `/opt/resenhacast-backups/20261219T170828Z` guarda a imagem anterior `resenhacast:rollback-20261219T170828Z`, configuração, Compose, manifesto anterior, SQLite online e snapshot do volume com o contêiner pausado. Os dois bancos de backup passaram em quick_check com schema 8. A reversão para essa imagem exige um banco compatível. Preserve dados recentes antes de qualquer restauração.
- **Windows.** Instalador sem assinatura `ResenhaCast-Setup-1.0.16.exe` (82.280.272 bytes), helper nativo, SHA-512 dos três arquivos públicos do updater e rota de download verificados.
- **iOS.** [Execução 50515267459](https://github.com/ThaNogueira/resenhacast/actions/runs/50515267459) concluída. [IPA sem assinatura](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.8) de 13.561.200 bytes. Conferidos SHA-256, integridade do arquivo e versões do app e da extensão ReplayKit.
- **Testes.** Builds Web e servidor, smoke e metadados simulados passaram. Antes da publicação, dois usuários sintéticos validaram sincronização e conversão locais. Upload local de 10 GiB com cena curta 4K e preenchimento MP4. Sem teste de longa-metragem completo, sessão autenticada em produção ou instalação em dispositivo físico.

## Produção de 19/12/2026 — estabilidade durante jogos

Web, Windows 1.0.15 e iOS 1.0.7 (build 8) saíram do commit `a2d770d01884922157dd9f8b08ea0c0f0c03253c`. A captura direta de áudio e as prioridades de processos dependem do app Windows atualizado. O IPA acompanha a revisão sem mudanças no código Swift.

- **VPS.** Web saudável às 12:24:18 UTC. Imagem `sha256:a15092ab0ff2426f09eaa6f7880f76a111c99a0b1ca8a777244437b04a1b1635`, release `/opt/resenhacast-releases/a2d770d01884922157dd9f8b08ea0c0f0c03253c-20261219T122226Z`, build `4a94b41fdc29`. Nenhum participante na troca. Teste isolado, saúde local e HTTPS, volume, LiveKit e Caddy verificados. Página inicial no Edge e bundle com `setStreamActive` confirmados. API de sessão e WebSocket sem credenciais retornaram 401.
- **Recuperação.** `/opt/resenhacast-backups/20261219T122226Z` contém a imagem anterior `resenhacast:rollback-20261219T122226Z`, configuração, Compose, manifesto anterior, SQLite online e cópia de dados com uploads feita com o app parado. Os dois bancos passaram em `quick_check` com schema 8.
- **Windows.** Instalador sem assinatura `ResenhaCast-Setup-1.0.15.exe` (82.280.293 bytes). Conferidos o helper nativo no pacote, o SHA-512 dos downloads de instalador, manifesto e blockmap, a rota de download e o worklet v4 contra o conteúdo do Git. Builds, smoke e testes de mídia sintética passaram. A medição de FPS em jogos reais permanece pendente.
- **iOS.** [A execução da tag](https://github.com/ThaNogueira/resenhacast/actions/runs/50486859149) concluiu com sucesso. A [release ios-v1.0.7](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.7) inclui `ResenhaCast-iOS-1.0.7.ipa` sem assinatura (13.561.198 bytes). Sem teste em iPhone físico.

## Produção de 19/12/2026 — Discord Rich Presence

O commit `221aede3ce8edbdc262f38f95f47583dbb812b15` gerou a Web, o Windows 1.0.14 e o iOS 1.0.6 (build 7). A integração com o Discord é exclusiva do app Windows. O IPA acompanha a revisão sem alterações no código Swift.

- **VPS.** Web saudável às 11:43:53 UTC. Imagem `sha256:0eb85972094160d9c5a493b831028bad583dffd19a87493ccb39d7f91a22f143`, release `/opt/resenhacast-releases/221aede3ce8edbdc262f38f95f47583dbb812b15-20261219T114116Z`, build `75e4cc6c411b`. Nenhum participante na troca. Teste isolado, saúde local e HTTPS, volume, LiveKit e Caddy verificados. O Edge carregou a tela inicial e o script com a integração. API de sessão e WebSocket sem credenciais retornaram 401.
- **Recuperação.** `/opt/resenhacast-backups/20261219T114116Z` contém imagem anterior `resenhacast:rollback-20261219T114116Z`, configuração, Compose, manifesto anterior, SQLite online e snapshot com uploads feito com o app parado. Os dois bancos passaram em `quick_check` com schema 8.
- **Windows.** Instalador sem assinatura `ResenhaCast-Setup-1.0.14.exe` (82.256.727 bytes). Manifesto, instalador, blockmap e três ícones públicos conferidos por SHA-512. A rota de download serve o mesmo binário. Compilações, smoke e simulação de IPC passaram. O Discord local não expôs o pipe de conexão, então falta conferir a atividade no perfil real. Consulte [Desktop](DESKTOP.md) para desativar a presença.
- **iOS.** [A execução da tag](https://github.com/ThaNogueira/resenhacast/actions/runs/50483058816) concluiu com sucesso. A [release ios-v1.0.6](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.6) inclui `ResenhaCast-iOS-1.0.6.ipa` sem assinatura (13.561.197 bytes). Sem teste em iPhone físico.

## Produção sincronizada em 19/12/2026 às 03:54 UTC (00:54 BRT)

A Web, o Windows 1.0.13 e o iOS 1.0.5 (build 6) saíram do commit `b2c27b8361f4b4145aaec6d8484c13df1f5f67f6` da branch `feat/private-communities`. Esta publicação incorpora as mudanças de áudio de jogos de `4dbc6b3` na Web e as otimizações de voz e tela de `8e88d5c`. O app Swift foi recompilado sem mudanças no código nativo.

- **Web.** Imagem `sha256:c32fec8ee8351ba866ab0e1f4d22c3b2d431311ae5b0f2c26afe62566738190d`, release `/opt/resenhacast-releases/b2c27b8361f4b4145aaec6d8484c13df1f5f67f6-20261219T035017Z`. O teste isolado e a produção retornaram `buildId` `c4331c35401f`. Havia três participantes na troca. O serviço voltou a receber conexões. Docker saudável, saúde local e HTTPS OK, LiveKit e Caddy ativos, volume `/opt/resenhacast/data:/app/data` mantido. O Edge abriu a página em 390 e 1366 px e carregou o novo worklet. Sessão e WebSocket sem credenciais retornaram 401.
- **Recuperação.** Backup privado em `/opt/resenhacast-backups/20261219T035017Z` com imagem `resenhacast:rollback-20261219T035017Z` de `90d7bdc`, config, Compose, manifesto Windows anterior, backup online do SQLite e cópia de `data/` com uploads feita com o app parado. Ambos os bancos passaram em `quick_check`, schema v8. O tar de configuração exclui dados, guardados na cópia separada.
- **Windows.** Instalador sem assinatura `ResenhaCast-Setup-1.0.13.exe` (82.254.889 bytes) e blockmap (86.278 bytes). Manifesto público idêntico ao local. Downloads validados por SHA-512.
- **iOS.** [Workflow de tag](https://github.com/ThaNogueira/resenhacast/actions/runs/50439818521) concluído e [release ios-v1.0.5](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.5) com `ResenhaCast-iOS-1.0.5.ipa` sem assinatura (13.561.197 bytes). SHA-256 do download conferido, com app e extensão ReplayKit no pacote.
- **Validação.** Builds, smoke e testes unitários passaram. Testes de mídia com dois participantes sintéticos no ambiente local estão descritos em [Desenvolvimento](DESENVOLVIMENTO.md). Faltam medir FPS e isolamento de áudio em jogos reais e testar em dispositivos físicos, incluindo iPhone assinado. Não houve teste de voz com contas reais em produção.

## Produção verificada em 19/12/2026 03:21 UTC (00:21 BRT)

A Web estava saudável com a label `90d7bdc6d8deb081a6f1443668f25d0afc562396`, imagem `sha256:9e183c8f549f919aa38d81778e5136b74d1edaaf1983cded847cda4abe1e8f5b` e build `38b01c32b511`. O manifesto Windows já indicava `1.0.12` e o GitHub tinha a release `ios-v1.0.4` (build 5), com tag no commit `4dbc6b36cdf5762a2d455cb3d64e3c6552f9bd45`. Os dois repositórios tinham essa mesma ponta. A label da Web é anterior a esse commit. Incluir os ajustes do seletor e do áudio de jogos na próxima publicação.

## Produção anterior — Web e Windows em 18/12/2026 22:20 UTC (19:20 BRT)

Web, Desktop Windows 1.0.10 e iOS 1.0.2 (build 3) usam o commit `3d8112ac438f4d7966892caa30fb42aaab40602b` da branch `feat/private-communities`. O histórico e o indicador de novas mensagens ficam isolados por conversa. O cliente nativo ganhou ajustes, menções, links e prévias. Consulte o [guia do iPhone](IOS.md) para assinatura, transmissão e roteiro de validação.

- **VPS.** Imagem `resenhacast:3d8112ac438f4d7966892caa30fb42aaab40602b`, ID `sha256:2b49a5e9c6545835281c502995bb25cd2b1bb9ace53d8133212a065bf95c577a`. Release `/opt/resenhacast-releases/3d8112ac438f4d7966892caa30fb42aaab40602b-20261218T220420Z`. Backup em `/opt/resenhacast-backups/20261218T220420Z-sync-3d8112a` com imagem `resenhacast:rollback-20261218T220420Z`, configuração, manifesto anterior e cópia online do SQLite verificada com `quick_check`. Schema v8 preservado em `/opt/resenhacast/data:/app/data`.
- **Web.** Zero participantes no momento da troca. Após um reset transitório na inicialização, o contêiner ficou `running healthy`. Saúde local e pública OK, `buildId` `f8c0ed640829`, LiveKit e Caddy ativos. Tela inicial e script verificados no Edge a 390 e 1366 px. API de sessão e WebSocket sem sessão devolveram 401.
- **Windows.** `ResenhaCast-Setup-1.0.10.exe` (82.351.751 bytes), blockmap e manifesto em `/opt/resenhacast/data/desktop-releases/`. Download público validado contra o SHA-512 do manifesto. Instalador sem assinatura de código.
- **iOS.** [Execução da tag](https://github.com/ThaNogueira/resenhacast/actions/runs/50398775866) e [release ios-v1.0.2](https://github.com/ThaNogueira/resenhacast/releases/tag/ios-v1.0.2). `ResenhaCast-iOS-1.0.2.ipa` sem assinatura, 13.561.197 bytes, publicado às 22:24 UTC. SHA-256, integridade ZIP, versões e identificadores do app e da extensão ReplayKit conferidos.
- **Testes.** Builds do cliente e servidor, smoke local e isolado na VPS, rolagem de canais e DMs e seis casos do padrão de menções com ICU passaram. Duas sessões locais do Edge com mídia sintética e LiveKit de desenvolvimento validaram câmera, duas transmissões, recepção e layouts. O roteiro de navegador usou seletores adaptados localmente porque `scripts/browser-test.cjs` ainda busca controles antigos. A assinatura, o compartilhamento entre apps, a reprodução de embeds e a qualidade de voz no iPhone físico permanecem sem validação em aparelho.

## Produção anterior — 18/12/2026 21:14 UTC (18:14 BRT)

Publicado `7d8b6eb2d4f2bcb75064a670aa9a56a229776d3d` na branch `feat/private-communities` (correção definitiva de scroll/posicionamento ao abrir conversas, persistência de leitura `lastReadId`, divisor de não lidas e barra estilo Discord com contagem `9+ mensagens não lidas` em Web, Desktop e iOS). Banco SQLite em **schema v8** (`password_resets`, expressões, moderação/auditoria, Google OAuth, DMs/amizades e perfis).

- **Web (VPS):** imagem `resenhacast:7d8b6eb2d4f2bcb75064a670aa9a56a229776d3d` (`sha256:05431559c93b34fcba4501e97069654d9282ec163450692f1c41bbf989511f6b`), release `/opt/resenhacast-releases/7d8b6eb2d4f2bcb75064a670aa9a56a229776d3d-20261218T211316Z`, backup completo `/opt/resenhacast-backups/20261218T211316Z-chatscroll-7d8b6eb2d4f2bcb75064a670aa9a56a229776d3d` (`resenhacast:rollback-20261218T211316Z`, SQLite online backup + configs). Container `running healthy` (`buildId: 3a031a41511a`), `livekit` (`2026-10-23T20:49:52`) e `caddy` do sistema ativos, `http://127.0.0.1:3000/health` e `https://app.resenhacast.online/` retornando `HTTP 200` / `{"ok":true}`.
- **Desktop Windows:** versão **`1.0.9`** (`ResenhaCast-Setup-1.0.9.exe`, `82423509` bytes) publicada em `/opt/resenhacast/data/desktop-releases/` e verificada em `https://app.resenhacast.online/desktop-updates/latest.yml`.
- **iOS:** tag **`ios-v1.0.1`** (`ios/VERSION = 1.0.1`, `MARKETING_VERSION = 1.0.1`, `CURRENT_PROJECT_VERSION = 2`) compilada via GitHub Actions (`macos-15`, Xcode 16) e publicada na GitHub Release `ios-v1.0.1` com `ResenhaCast-iOS-1.0.1.ipa` (`13256484` bytes).

> **Regra operacional para próximas edições/releases:** sempre conferir este documento, `CHANGELOG.md`, `desktop/package.json`, `ios/VERSION`, `git log -n 5` e `gh release list` antes de começar qualquer alteração ou deploy, e publicar Web + Desktop + iOS juntos salvo instrução explícita em contrário.

## Produção anterior — 17/12/2026 17:32 BRT

Publicado `88c3926ac03ebd9a2f317f3fe91ed895db1de6e5` (expressões estilo Discord com GIFs multi-fonte + favoritos + biblioteca ResenhaCast, emojis personalizados, figurinhas grandes, painel de efeitos sonoros em chamadas, administração completa de servidores com cargos/permissões/banimentos/auditoria e avatares/banners em GIF animado; **Migration 6** no SQLite). Imagem `resenhacast:88c3926ac03ebd9a2f317f3fe91ed895db1de6e5` (`sha256:9d98c1c0e0627521a636c5f7baed918b934cac9c08774c1ffc7b8195367fbc32`); release `/opt/resenhacast-releases/88c3926ac03ebd9a2f317f3fe91ed895db1de6e5-20261217T203120Z`. Backup privado `/opt/resenhacast-backups/20261217T203120Z-expressions-admin-88c3926` contém imagem anterior (`resenhacast:rollback-20261217T203120Z-expressions-admin-88c3926`), código/configuração, backup online SQLite e `data-consistent.tar.gz` (com somente `resenhacast` parado; rollback para v5 requer restaurar snapshot compatível).

Não havia salas nem peers conectados (`rooms=0, peers=0`) no momento da troca; `livekit` (`2026-10-23T20:49:52`) e `caddy` do sistema permaneceram ativos. Container `status=running health=healthy`, SQLite `PRAGMA user_version = 6` (`quick_check=ok`), health local/público `{"ok":true}`, `https://app.resenhacast.online/` `HTTP/2 200` e `/api/expressions` sem sessão `HTTP 401` verificados. Validação de áudio do Soundboard em chamada real entre dois dispositivos permanece com o usuário.

## Produção anterior — 17/12/2026 16:37 BRT

Publicado `f71bb20412dfe57d85a34b6d9a5ed50f8f84d4e0` (revamp da aba Aparência com `AppearanceStudio.tsx`, prévias visuais por opção, filtros por categoria e painel **Prévia ao vivo** fixo à direita). Imagem `resenhacast:f71bb20412dfe57d85a34b6d9a5ed50f8f84d4e0` (`sha256:a702cca90aad864b10a87e4be998f398a8e48b1ee7d912ba48152cecd7922d15`); release `/opt/resenhacast-releases/f71bb20412dfe57d85a34b6d9a5ed50f8f84d4e0-20261217T193652Z`. Backup privado `/opt/resenhacast-backups/20261217T193652Z-appearance-studio-f71bb20` contém imagem anterior (`resenhacast:rollback-20261217T193652Z-appearance-studio-f71bb20`), código/configuração, backup online SQLite e `data-consistent.tar.gz`.

Não havia salas nem peers conectados (`rooms=0, peers=0`) no momento da troca; `livekit` (`2026-10-23T20:49:52`) e `caddy` do sistema permaneceram ativos. Container `status=running health=healthy`, health local/público `{"ok":true}` e `https://app.resenhacast.online/` `HTTP/2 200` verificados.

## Produção anterior — 17/12/2026 16:30 BRT

Publicado `63976706401c5ef2c8d33e683e09361c36083afb` (restauração de 6 linhas corrompidas em `client/src/workspace.css`, eliminando avisos de sintaxe na minificação CSS). Imagem `resenhacast:63976706401c5ef2c8d33e683e09361c36083afb` (`sha256:cb2c8fd2dfabf931084f18cc8984ea72f4854624b74545e29352e0e2eb558382`); release `/opt/resenhacast-releases/63976706401c5ef2c8d33e683e09361c36083afb-20261217T192943Z`. Backup privado `/opt/resenhacast-backups/20261217T192943Z-cssfix-6397670` contém imagem anterior (`resenhacast:rollback-20261217T192943Z-cssfix-6397670`), código/configuração, backup online SQLite e `data-consistent.tar.gz`.

Não havia salas nem peers conectados (`rooms=0, peers=0`) no momento da troca; `livekit` (`2026-10-23T20:49:52`) e `caddy` do sistema permaneceram ativos. Container `status=running health=healthy`, health local/público `{"ok":true}` e `https://app.resenhacast.online/` `HTTP/2 200` verificados.

## Produção anterior — 17/12/2026 16:26 BRT

Publicado `18b4a4d1e49e5eb1169d07a9b61362623207b7bf` (borda externa `.rc-mini-avatar-ring` adaptável a `--ui-avatar-radius`, abertura de chats sempre na última mensagem sem auto-carregar histórico antigo, memória apenas para scroll profundo `> 320px` e botão **Novas mensagens ↓** discreto e animado). Imagem `resenhacast:18b4a4d1e49e5eb1169d07a9b61362623207b7bf` (`sha256:9b0c04809a680501ef3ec247dd84dac2bf3486aedb8eeacc02e39aae56d88f4f`); release `/opt/resenhacast-releases/18b4a4d1e49e5eb1169d07a9b61362623207b7bf-20261217T192557Z`. Backup privado `/opt/resenhacast-backups/20261217T192557Z-avatar-scroll-18b4a4d` contém imagem anterior (`resenhacast:rollback-20261217T192557Z-avatar-scroll-18b4a4d`), código/configuração, backup online SQLite e `data-consistent.tar.gz`.

Não havia salas nem peers conectados (`rooms=0, peers=0`) no momento da troca; `livekit` (`2026-10-23T20:49:52`) e `caddy` do sistema permaneceram ativos. Container `status=running health=healthy`, health local/público `{"ok":true}` e `https://app.resenhacast.online/` `HTTP/2 200` verificados. Build do cliente passou antes do deploy.

## Produção anterior — 17/12/2026 16:16 BRT

Publicado `1b8578b4355bf7effff708e4d9618c4f7f645336` (botões Aceitar verde / Recusar vermelho em amizades, `aspect-ratio` dinâmico para vídeos/Reels do Facebook via `/api/embeds/facebook/:id` e notificações de DM estilo Discord no rail lateral, abas superiores, lista de DMs e som próprio). Imagem `resenhacast:1b8578b4355bf7effff708e4d9618c4f7f645336` (`sha256:84aa690f8a14e2ecabd20beeb4de0cf6023417f05e2995e679896592de877473`); release `/opt/resenhacast-releases/1b8578b4355bf7effff708e4d9618c4f7f645336-20261217T191525Z`. Backup privado `/opt/resenhacast-backups/20261217T191525Z-dm-fb-friends-1b8578b` contém imagem anterior (`resenhacast:rollback-20261217T191525Z-dm-fb-friends-1b8578b`), código/configuração, backup online SQLite e `data-consistent.tar.gz`.

Não havia salas nem peers conectados (`rooms=0, peers=0`) no momento da troca; `livekit` (`2026-10-23T20:49:52`) e `caddy` do sistema permaneceram ativos. Container `status=running health=healthy`, health local/público `{"ok":true}` e `https://app.resenhacast.online/` `HTTP/2 200` verificados. Builds de cliente/servidor e `node scripts/smoke-test.mjs` passaram antes do deploy.

## Produção anterior — 17/12/2026 15:43 BRT

Publicado `8d71636b57f72e83920a02075868c4efddbeeddf` (Login com Google via OAuth 2.0 + PKCE e Migration 5 com `google_sub` no SQLite). Imagem `resenhacast:8d71636b57f72e83920a02075868c4efddbeeddf` (`sha256:081d70d954dc54e865390a8ae5b04ccba3e789f84a93c98a9ad0a8a7cb02fe20`); release `/opt/resenhacast-releases/8d71636b57f72e83920a02075868c4efddbeeddf-20261217T184242Z`. Backup privado `/opt/resenhacast-backups/20261217T184242Z-google-oauth-8d71636` contém imagem anterior (`resenhacast:rollback-20261217T184242Z-google-oauth-8d71636`), código/configuração, backup online SQLite e `data-consistent.tar.gz`.

Não havia salas nem peers conectados (`rooms=0, peers=0`) no momento da troca; `livekit` (`2026-10-23T20:49:52`) e `caddy` do sistema permaneceram ativos. Container `status=running health=healthy`, health local/público `{"ok":true}`, `GET /api/auth/providers` (`{"google":true}`) e `GET /api/auth/google` (`HTTP/2 302` para `accounts.google.com`) verificados.

## Produção anterior — 17/12/2026 15:28 BRT

Publicado `5219c970c841fad8acaa196285759601f9fbdc5c` (legenda dos Reels limitada a 2 linhas com botão **Ver mais / Ver menos** e meta tags Open Graph/Twitter Card + `/invite/:code/image` para embed universal de convites). Imagem `resenhacast:5219c970c841fad8acaa196285759601f9fbdc5c` (`sha256:5eaf1f767c8a9aadb7cf208224d3d61dd491ef08ea92b50592f99e1876b8425f`); release `/opt/resenhacast-releases/5219c970c841fad8acaa196285759601f9fbdc5c-20261217T182702Z`. Backup privado `/opt/resenhacast-backups/20261217T182702Z-og-igclamp-5219c97` contém imagem anterior (`resenhacast:rollback-20261217T182702Z-og-igclamp-5219c97`), código/configuração, backup online SQLite e `data-consistent.tar.gz`.

Não havia salas nem peers conectados (`rooms=0, peers=0`) no momento da troca; `livekit` (`2026-10-23T20:49:52`) e `caddy` do sistema permaneceram ativos. Container `status=running health=healthy`, health local/público `{"ok":true}`, `https://app.resenhacast.online/` `HTTP/2 200` e endpoints `/invite/:code` + `/invite/:code/image` verificados. Builds de cliente/servidor e `node scripts/smoke-test.mjs` passaram antes do deploy. Os registros abaixo são históricos.

## Produção anterior — 17/12/2026 14:38 BRT

Publicado `237d3a43d562e425ce1caf2bd3684a6d41d40490` na imagem `sha256:b00c0ba30e638ee5fb94e18fafd6c4536f5978c602f5a4ec72af490af1903ff5`. Release `/opt/resenhacast-releases/237d3a43d562e425ce1caf2bd3684a6d41d40490-20261217T173622Z`. Backup privado `/opt/resenhacast-backups/20261217T173622Z-embeds-237d3a4` com imagem anterior, configuração, cópia online do SQLite e snapshot conjunto de banco e uploads com o app parado. Rollback para `8afbdcf` com a imagem `resenhacast:rollback-20261217T173622Z-embeds-237d3a4`.

Zero salas e peers antes da troca. Após um reset transitório no primeiro curl, health local e público OK, Docker healthy, volume persistente confirmado, SQLite v4 com quick_check OK, HTML/JS/CSS/RNNoise HTTP 200 e rotas de convite e Reel sem sessão HTTP 401. LiveKit manteve o início de 23/10 e Caddy permaneceu ativo. Smoke completo e dois ranges de MP4 do Reel testados em contêiner isolado. Sem reprodução visual ou chamada entre dois dispositivos físicos.

## Produção anterior — 17/12/2026 13:42 BRT

Publicado `8afbdcf5f4d0fc52c00916f912834dee291cc2c2` (menu contextual de participante/self no estilo dark/glass existente, ordem determinística de participantes com transmissões primeiro, tag `AO VIVO` minimalista, ensurdecer sem silenciar a transmissão e players oficiais para Facebook/Instagram/TikTok). Imagem `resenhacast:8afbdcf5f4d0fc52c00916f912834dee291cc2c2`, image ID `sha256:aec969e88188c850b2e702a6b73a40d9e38de295c870681c1d83169b4d31f5eb`; release `/opt/resenhacast-releases/8afbdcf5f4d0fc52c00916f912834dee291cc2c2-20261217T163856Z`. Backup privado completo `/opt/resenhacast-backups/20261217T163856Z-call-social-8afbdcf5f4d0fc52c00916f912834dee291cc2c2` contém imagem anterior, configuração/código, backup SQLite online (`resenhacast.sqlite`) e `data-consistent.tar.gz` (snapshot feito com somente `resenhacast` parado). Rollback image `resenhacast:rollback-20261217T163856Z-call-social-8afbdcf5f4d0fc52c00916f912834dee291cc2c2`; preservar dados posteriores e confirmar schema antes de voltar.

Não havia salas nem peers conectados antes da troca (`{"ok":true,"rooms":0,"peers":0}`). A imagem compilou com lockfiles e passou em inicialização isolada. Após a publicação, e após um reinício extra apenas para completar o snapshot consistente, `resenhacast` ficou `running healthy`; healthchecks local/público responderam `{"ok":true,"rooms":0,"peers":0}` e a página retornou `HTTP/2 200`. LiveKit permaneceu `running` e o Caddy do sistema permaneceu `active`; nenhum órfão foi removido. Não houve teste humano em dois navegadores/dispositivos, validação do áudio de tela com hardware ou playback real de conteúdo das plataformas. Os registros abaixo são históricos.

## Produção atual — 17/12/2026 11:54 BRT

Publicado `a781efafb453d884e78c287501f74a8c44b084d3` (tema padrão grafite escuro estilo Discord sem chegar ao preto alto contraste, layout em colunas/painéis encaixados sem frestas, barras de botões agrupadas por linhas `var(--hairline)` e correções de sobreposição mobile em bottom-sheet e drawer de DM). Imagem `resenhacast:a781efafb453d884e78c287501f74a8c44b084d3`, image ID `sha256:59ceb712517463095bf774b0385fdb0d26c62e6882d232358d4e414b3d71e30e`; release `/opt/resenhacast-releases/a781efafb453d884e78c287501f74a8c44b084d3-20261217T145358Z`. Backup privado completo `/opt/resenhacast-backups/20261217T145358Z-uidark-a781efa` contém imagem anterior, configuração/código, backup SQLite online (`resenhacast.sqlite`) e `data-consistent.tar.gz` (snapshot feito com somente `resenhacast` parado). Rollback image `resenhacast:rollback-20261217T145358Z-uidark-a781efa` (mesmo schema **v4**, rollback compatível entre `a781efa`, `eafc526` e `9e2a1f9`).

Não havia salas nem peers conectados antes da troca (`{"ok":true,"rooms":0,"peers":0}`). A imagem compilou com lockfiles, passou em inicialização isolada e, após a troca, `resenhacast` ficou `running healthy` com volume `/opt/resenhacast/data:/app/data` e SQLite em `PRAGMA user_version = 4`; `livekit` manteve `StartedAt=2026-10-23T20:49:52.163707511Z`, o Caddy do sistema ficou `active`, healthchecks local/público responderam `{"ok":true,"rooms":0,"peers":0}`, `https://app.resenhacast.online/` retornou `HTTP/2 200` servindo `assets/index-r_kQJAq5.js`, `assets/index-C2C13byt.css` e `Jost:wght@400;500;600;700`, e rotas privadas sem sessão (`/api/friends`, `/api/dms`, `/api/servers`) responderam `401`. Antes do deploy passaram builds de cliente/servidor, `node scripts/smoke-test.mjs` e suítes Playwright desktop/mobile/call (`320px` a `1366px`, paisagem e simulação iOS/Android) com inspeção visual dos screenshots; validação de áudio/vídeo/tela real entre dispositivos físicos Android/iOS sobre o SFU em produção permanece com o usuário. Os registros abaixo são históricos.

## Produção anterior — 17/12/2026 11:32 BRT

Publicado `eafc52601dd58d7fedf996b45ef86fc4a09f8158` (interface 3D em blocos retos `2px–4px` sem oscilação de fundo, controles e abas agrupados contínuos com divisórias `var(--hairline)` e fonte **Futura** / `Jost` nos 5 temas, mantendo toda a base de abas, DMs, amizades, perfis, UX mobile e embeds). Imagem `resenhacast:eafc52601dd58d7fedf996b45ef86fc4a09f8158`, image ID `sha256:e7df5e0b4ccb2fd5573ff74afee8f4f1c0573213da1d64e6f6b8695ffa229219`; release `/opt/resenhacast-releases/eafc52601dd58d7fedf996b45ef86fc4a09f8158-20261217T143120Z`. Backup privado completo `/opt/resenhacast-backups/20261217T143120Z-ui3d-eafc526` contém imagem anterior, configuração/código, backup SQLite online (`resenhacast.sqlite`) e `data-consistent.tar.gz` (snapshot feito com somente `resenhacast` parado). Rollback image `resenhacast:rollback-20261217T143120Z-eafc526` (mesmo schema **v4**, rollback compatível entre `eafc526` e `9e2a1f9`).

Não havia salas nem peers conectados antes da troca (`{"ok":true,"rooms":0,"peers":0}`). A imagem compilou com lockfiles, passou em inicialização isolada e, após a troca, `resenhacast` ficou `running healthy` com volume `/opt/resenhacast/data:/app/data` e SQLite em `PRAGMA user_version = 4`; `livekit` manteve `StartedAt=2026-10-23T20:49:52.163707511Z`, o Caddy do sistema ficou `active`, healthchecks local/público responderam `{"ok":true,"rooms":0,"peers":0}`, `https://app.resenhacast.online/` retornou `HTTP/2 200` servindo `assets/index-6pnVdI5U.js`, `assets/index-CLtB-rD1.css` e `Jost:wght@400;500;600;700`, e rotas privadas sem sessão (`/api/friends`, `/api/dms`, `/api/servers`) responderam `401`. Antes do deploy passaram builds de cliente/servidor, `node scripts/smoke-test.mjs` e suítes Playwright desktop/mobile/call (`320px` a `1366px`, paisagem e simulação iOS/Android); validação de áudio/vídeo/tela real entre dispositivos físicos Android/iOS sobre o SFU em produção permanece com o usuário. Os registros abaixo são históricos.

## Produção anterior — 17/12/2026 10:33 BRT

Publicado `9e2a1f9b1e98f121636e2daee60140bd7d788176` (abas de conversas com primeira aba fixa, amizades/bloqueios, DMs completas com anexos/respostas/reações, mini perfil/perfil completo/editor de perfil, Migration 4 no SQLite, UX responsiva mobile estilo Discord com drawers colapsáveis e barra de call persistente, além de fallback progressivo de `getDisplayMedia` no celular, sobre a base já em produção com embeds ricos e proxy FxTwitter). Imagem `resenhacast:9e2a1f9b1e98f121636e2daee60140bd7d788176`, image ID `sha256:a05acb2bc91f311b6ec16614d3d42ac84da4c4556f4961d495fe7724fc0ccdd4`; release `/opt/resenhacast-releases/9e2a1f9b1e98f121636e2daee60140bd7d788176-20261217T133224Z`. Backup privado completo `/opt/resenhacast-backups/20261217T133224Z-tabs-mobile-9e2a1f9` contém imagem anterior, configuração/código, backup SQLite online (`resenhacast.sqlite`) e `data-consistent.tar.gz` (snapshot feito com somente `resenhacast` parado). Rollback image `resenhacast:rollback-20261217T133224Z-9e2a1f9`; como o banco migrou para schema **v4** (`PRAGMA user_version = 4`), eventual reversão incompatível requer restaurar o snapshot anterior compatível (v3), considerando perda de dados posteriores.

Não havia salas nem peers conectados antes da troca (`{"ok":true,"rooms":0,"peers":0}`). A imagem compilou com lockfiles, passou em inicialização isolada e, após a troca, `resenhacast` ficou `running healthy` com volume `/opt/resenhacast/data:/app/data`; `livekit` manteve `StartedAt=2026-10-23T20:49:52.163707511Z`, o Caddy do sistema ficou `active`, healthchecks local/público responderam `{"ok":true,"rooms":0,"peers":0}`, `https://app.resenhacast.online/` retornou `HTTP/2 200` servindo `assets/index-BrelL9CF.js` e `assets/index-CxhsoAEK.css`, e endpoints privados sem sessão (`/api/friends`, `/api/dms`, `/api/servers`) responderam `HTTP 401`. Antes do deploy passaram builds de cliente/servidor, `node scripts/smoke-test.mjs`, testes unitários de fallback de compartilhamento de tela (10/10) e suítes Playwright desktop/mobile (`320px` a `1366px`, paisagem e simulação iOS/Android); validação de áudio/vídeo/tela real entre dispositivos físicos Android/iOS sobre o SFU em produção permanece com o usuário. Os registros abaixo são históricos.

## Produção anterior — 17/12/2026 04:25 BRT

Publicado `3085852fef58eb8592fdef9d843014a9c5c39dfa` (proxy autenticado de vídeo FxTwitter com Range, corrigindo bloqueio do CDN por Referer). Imagem `resenhacast:3085852fef58eb8592fdef9d843014a9c5c39dfa`, image ID `sha256:e2c98bb3e2563f0e08e3349e55b012ac6d3ebf76101aa2f0f80ddcf87386ee9e`; release `/opt/resenhacast-releases/3085852fef58eb8592fdef9d843014a9c5c39dfa-20261217T072457Z`. Backup privado completo `/opt/resenhacast-backups/20261217T072457Z-fxtwitter-media-3085852` contém imagem anterior, configuração/código e `data-consistent.tar.gz`. Rollback image `resenhacast:rollback-20261217T072457Z-fxtwitter-media-3085852`; preservar dados posteriores e confirmar compatibilidade de schema (v3) antes de voltar a uma imagem antiga.

Não havia salas nem peers conectados antes da troca. A imagem passou em inicialização isolada e, após a publicação, `resenhacast` ficou `running healthy`; `livekit` continuou `running`, o Caddy do sistema ficou `active`, e os healthchecks local/público responderam `{"ok":true,"rooms":0,"peers":0}`. Build de cliente, build de servidor e smoke test passaram. Teste local autenticado do post FxTwitter informado retornou `206 Partial Content`, `video/mp4`, `Accept-Ranges: bytes` e os primeiros 1.024 bytes do arquivo de vídeo. Ainda cabe validar visualmente o player real no navegador de produção. Os registros abaixo são históricos.

## Produção atual — 17/12/2026 04:17 BRT

Publicado `9450150a3c930f5679f6c095502e7997a3eaefb7` (embeds ricos de YouTube, X/Twitter/FxTwitter, mídia direta e Spotify). Imagem `resenhacast:9450150a3c930f5679f6c095502e7997a3eaefb7`, image ID `sha256:64be918f49bcc43ba6305fff6a4be776399fe53b23222aafb0f5b5373f291bd7`; release `/opt/resenhacast-releases/9450150a3c930f5679f6c095502e7997a3eaefb7-20261217T071632Z`. Backup privado completo `/opt/resenhacast-backups/20261217T071632Z-rich-embeds-9450150` contém imagem anterior, configuração/código e `data-consistent.tar.gz`. Rollback image `resenhacast:rollback-20261217T071632Z-rich-embeds-9450150`; preservar dados posteriores e confirmar compatibilidade de schema (v3) antes de voltar a uma imagem antiga.

Não havia salas nem peers conectados antes da troca. A imagem passou em inicialização isolada e, após a publicação, `resenhacast` ficou `running healthy`; `livekit` continuou `running`, o Caddy do sistema ficou `active`, e os healthchecks local/público responderam `{"ok":true,"rooms":0,"peers":0}`. Build de cliente, build de servidor, `node scripts/smoke-test.mjs` e uma consulta autenticada local ao post FxTwitter informado pelo usuário passaram antes do deploy. O script de navegador cobre o card social com resposta simulada, mas não foi executado nesta máquina porque o Playwright não está instalado; validar visualmente o embed real no navegador de produção segue pendente. Os registros abaixo são históricos.

## Produção atual — 17/12/2026 03:59 BRT

Publicado `c398eb2758a80f97f39db92b67ebe6bb1eb3991e` (prévias de links seguras no chat: player responsivo para URLs do YouTube e cartão local para os demais domínios). Imagem `resenhacast:c398eb2758a80f97f39db92b67ebe6bb1eb3991e`, image ID `sha256:eb950c9d1fac4af6e8c04c944d1f7e3c1ad38e3a7053d27df2f3ab181da40c75`; release `/opt/resenhacast-releases/c398eb2758a80f97f39db92b67ebe6bb1eb3991e-20261217T065923Z`. Backup privado completo `/opt/resenhacast-backups/20261217T065923Z-link-embeds-c398eb2` contém a imagem anterior, configuração/código e `data-consistent.tar.gz`. Rollback image `resenhacast:rollback-20261217T065923Z-link-embeds-c398eb2`; preservar dados posteriores e confirmar compatibilidade de schema (v3) antes de voltar a uma imagem antiga.

Não havia salas nem peers conectados antes da troca. A imagem passou em inicialização isolada e, após a publicação, `resenhacast` ficou `running healthy`; `livekit` continuou `running`, o Caddy do sistema ficou `active`, e os healthchecks local/público responderam `{"ok":true,"rooms":0,"peers":0}`. Build de cliente, build de servidor e `node scripts/smoke-test.mjs` passaram antes do deploy. O script de navegador inclui o cenário de preview do YouTube, mas não foi executado nesta máquina porque o Playwright não está instalado; ainda cabe validar um vídeo real em um navegador de produção. Os registros abaixo são históricos.

## Produção atual — 17/12/2026 03:29 BRT

Publicado `12b32da5ba72820be2e2b81d23cf357a0e193931` (fallback de microfone salvo indisponível, warmup de `AudioContext` no clique de entrada, fallback sem `InputGain`, diagnóstico específico de falha de captura e centralização de `.rc-toast`). Imagem `resenhacast:12b32da5ba72820be2e2b81d23cf357a0e193931`; release `/opt/resenhacast-releases/12b32da5ba72820be2e2b81d23cf357a0e193931-20261217-micfix-12b32da`. Backup privado `/opt/resenhacast-backups/20261217-micfix-12b32da` contém imagem anterior, código/configuração e `data-consistent.tar.gz`. Rollback image `resenhacast:rollback-20261217-micfix-12b32da`; preservar dados posteriores e confirmar compatibilidade de schema (v3) antes de voltar a uma imagem antiga.

Havia 1 peer conectado no momento da troca (reiniciado após relato do erro pelo usuário); `livekit` (`2026-10-23T20:49:52`) e `caddy` do sistema permaneceram ativos. A imagem compilou com lockfiles e respondeu ao healthcheck isolado; após a publicação, container `status=running health=healthy`, health público `{"ok":true}` e `https://app.resenhacast.online/` `HTTP/2 200` verificados. Build do cliente, build do servidor e `node scripts/smoke-test.mjs` passaram antes do deploy; validação com microfone físico real na máquina do usuário segue pendente. Os registros abaixo são históricos.

## Produção anterior — 17/12/2026 03:21 BRT

Publicado `99d513bdd396ffde2c9d1370e5785f4cebcb7165` (mascote animado e logo vetorizado minimalista **Rezenhex** na tela Início, barra lateral, autenticação e favicon, sobre o revamp estrutural `ecf60bb`). Imagem `resenhacast:99d513bdd396ffde2c9d1370e5785f4cebcb7165`; release `/opt/resenhacast-releases/99d513bdd396ffde2c9d1370e5785f4cebcb7165-20261217-rezenhex-99d513b`. Backup privado `/opt/resenhacast-backups/20261217-rezenhex-99d513b` contém imagem anterior, código/configuração e `data-consistent.tar.gz`. Rollback image `resenhacast:rollback-20261217-rezenhex-99d513b`; preservar dados posteriores e confirmar compatibilidade de schema (v3) antes de voltar a uma imagem antiga.

Não havia peers conectados no momento da troca; `livekit` (`2026-10-23T20:49:52`) e `caddy` do sistema permaneceram ativos. A imagem compilou com lockfiles e respondeu ao healthcheck isolado; após a publicação, container `status=running health=healthy`, health público `{"ok":true}` e `https://app.resenhacast.online/` `HTTP/2 200` verificados. Build do cliente, build do servidor, `node scripts/smoke-test.mjs` e inspeção visual em navegador local passaram antes do deploy; teste multi-usuário com hardware/WAN real em produção não foi executado. Os registros abaixo são históricos.

## Produção anterior — 17/12/2026 01:23 BRT

Publicado `ecf60bb145a7b49a6086a6380b262165a8b3d670` (revamp estrutural com Migration 3 no SQLite, API/WebSocket granulares para replies/reações/typing/categorias/perfil, `CallStage` modular com tela cheia nativa + fallback in-app/Modo Teatro/PiP, `ChatPanel` modular com Markdown-lite e contadores de não lidas). Imagem `resenhacast:ecf60bb145a7b49a6086a6380b262165a8b3d670`; release `/opt/resenhacast-releases/ecf60bb145a7b49a6086a6380b262165a8b3d670-20261217-revamp-ecf60bb`. Backup privado `/opt/resenhacast-backups/20261217-revamp-ecf60bb` contém imagem anterior, código/configuração e `data-consistent.tar.gz`. Rollback image `resenhacast:rollback-20261217-revamp-ecf60bb`; preservar dados posteriores e confirmar compatibilidade de schema (v3) antes de voltar a uma imagem antiga.

Não havia peers conectados no momento da troca; `livekit` (`2026-10-23T20:49:52`) e `caddy` do sistema permaneceram ativos. A imagem compilou com lockfiles e respondeu ao healthcheck isolado; após a publicação, container `status=running health=healthy`, health público `{"ok":true}` e `https://app.resenhacast.online/` `HTTP/2 200` verificados. Build do cliente, build do servidor, `node scripts/smoke-test.mjs` e inspeção visual/funcional em navegador local contra LiveKit dev passaram antes do deploy; teste multi-usuário com hardware/WAN real em produção não foi executado. Os registros abaixo são históricos.

## Produção anterior — 17/12/2026 00:43 BRT

Publicado `4ca70e7ed8f3fa1c1dd171ccaba46cd383c4d6b2` (redesign Smoked-Glass Slate, seletor de skins com `Toxic 2000`/`Luminous Violet`, hub Início, Studio Lounge, Radinho e popover Transmitir). Imagem `resenhacast:4ca70e7ed8f3fa1c1dd171ccaba46cd383c4d6b2`; release `/opt/resenhacast-releases/4ca70e7ed8f3fa1c1dd171ccaba46cd383c4d6b2-20261217-smoked-glass-4ca70e7`. Backup privado `/opt/resenhacast-backups/20261217-smoked-glass-4ca70e7` contém imagem anterior, código/configuração e `data-consistent.tar.gz`. Rollback image `resenhacast:rollback-20261217-smoked-glass-4ca70e7`; preservar dados posteriores e confirmar compatibilidade de schema antes de voltar a uma imagem antiga.

Não havia peers conectados no momento da troca; `livekit` e `caddy` do sistema permaneceram ativos. A imagem compilou com lockfiles e respondeu ao healthcheck isolado; após a publicação, container `healthy`, health público `{"ok":true}` e `https://app.resenhacast.online/` `HTTP/2 200` verificados. Build do cliente, build do servidor, `node scripts/smoke-test.mjs` e inspeção visual em navegador local passaram antes do deploy; teste multi-usuário com hardware/WAN real em produção não foi executado. Os registros abaixo são históricos.

## Produção anterior — 10/12/2026 21:31 BRT

Publicado `6122f302c68fe5c35cd5dd3a767cea999795a4db` (áudio isolado da janela compartilhada). Imagem `resenhacast:6122f302c68fe5c35cd5dd3a767cea999795a4db`; release `/opt/resenhacast-releases/6122f302c68fe5c35cd5dd3a767cea999795a4db-20261210-window-audio-6122f30`. Backup privado `/opt/resenhacast-backups/20261210-window-audio-6122f30` contém imagem anterior, código/configuração e `data-consistent.tar.gz`. Rollback image `resenhacast:rollback-20261210-window-audio-6122f30`; preservar dados posteriores e confirmar compatibilidade de schema antes de voltar a uma imagem antiga.

Jogo ou aplicativo escolhido em uma janela pode transmitir somente sua própria faixa quando o navegador/Windows a disponibilizar. O áudio global do PC continua bloqueado: somente `displaySurface` `browser` ou `window` pode publicar áudio; tela inteira/monitor e origem desconhecida não podem. Havia seis peers antes da troca e seis foram registrados novamente após o restart. A imagem compilou com lockfiles e respondeu ao healthcheck isolado; após a publicação, container healthy e health público OK. LiveKit e Caddy permaneceram ativos. Build do cliente, build do servidor e smoke passaram; o teste sintético foi ampliado para a origem `window`, mas Playwright não estava disponível nesta sessão. Suporte final depende de navegador, sistema e do jogo. Os registros abaixo são históricos.

## Produção anterior — 10/12/2026 21:22 BRT

Publicado `865b70c0cab22fa3af23cc6a54a6d9f9f192f37f` (menu flutuante e qualidade de stream). Imagem `resenhacast:865b70c0cab22fa3af23cc6a54a6d9f9f192f37f`; release `/opt/resenhacast-releases/865b70c0cab22fa3af23cc6a54a6d9f9f192f37f-20261210-call-menu-865b70c`. Backup privado `/opt/resenhacast-backups/20261210-call-menu-865b70c` contém imagem anterior, código/configuração e `data-consistent.tar.gz`. Rollback image `resenhacast:rollback-20261210-call-menu-865b70c`; preservar dados posteriores e confirmar compatibilidade de schema antes de voltar a uma imagem antiga.

Os layouts saíram do topo e foram para o menu de três pontos da barra flutuante. O menu oferece 720p/30, 720p/60, 1080p/30 e 1080p/60 para a próxima tela compartilhada. Antes da troca havia uma sala com sete peers, desconectados conforme autorização do usuário. A imagem compilou com lockfiles e respondeu ao healthcheck isolado; após a publicação, container healthy e health público OK. LiveKit e Caddy permaneceram ativos. Build do cliente, build do servidor e smoke passaram; o teste sintético de navegador foi atualizado, mas Playwright não estava disponível nesta sessão. Teste humano de navegador/hardware continua necessário. Os registros abaixo são históricos.

## Produção anterior — 10/12/2026 21:10 BRT

Publicado `f714320030a5b31db261e08937e87df0fa6adb46` (áudio somente da aba). Imagem `resenhacast:f714320030a5b31db261e08937e87df0fa6adb46`; release `/opt/resenhacast-releases/f714320030a5b31db261e08937e87df0fa6adb46-20261210-tab-audio-f714320`. Backup privado `/opt/resenhacast-backups/20261210-tab-audio-f714320` contém imagem anterior, código/configuração e `data-consistent.tar.gz`. Rollback image `resenhacast:rollback-20261210-tab-audio-f714320`; preservar dados posteriores e confirmar compatibilidade de schema antes de voltar a uma imagem antiga.

O compartilhamento não oferece áudio do sistema ou de janelas e só publica `ScreenShareAudio` quando a origem identificada é uma aba (`displaySurface: browser`). Tela inteira, janela e origem desconhecida ficam sem áudio, impedindo o vazamento da saída do Discord ou de outros programas. Antes da troca havia uma sala com seis peers, desconectados conforme autorização do usuário. A imagem compilou com lockfiles e respondeu ao healthcheck isolado; após a publicação, container healthy e health público OK. LiveKit e Caddy permaneceram ativos. Build do cliente, build do servidor e smoke passaram; o teste sintético de navegador foi atualizado, mas Playwright não estava disponível nesta sessão. Teste humano de navegador/hardware continua necessário. Os registros abaixo são históricos.

## Produção anterior — 21/09/2026 13:22 UTC

Publicado `eca2e0c13b52150fb3d63c554d533920f728e2af` (controles flutuantes da call). Imagem `resenhacast:eca2e0c13b52150fb3d63c554d533920f728e2af`; release `/opt/resenhacast-releases/eca2e0c13b52150fb3d63c554d533920f728e2af-20260921-call-controls-eca2e0c`. Backup privado `/opt/resenhacast-backups/20260921-call-controls-eca2e0c` contém imagem anterior, código/configuração e `data-consistent.tar.gz`. Rollback image `resenhacast:rollback-20260921-call-controls-eca2e0c`; preservar dados posteriores e confirmar compatibilidade de schema antes de voltar a uma imagem antiga.

O container ficou healthy e health público OK após a publicação. Não havia peers antes da troca; LiveKit preservou StartedAt de 21/08 e Caddy do sistema permaneceu ativo. Build do cliente e smoke do servidor passaram; o cenário automatizado de recolher/restaurar controles está no teste de navegador, mas o Playwright não estava disponível nesta sessão. Não houve teste com hardware, rede externa ou contas reais de produção. Os registros abaixo são históricos.

## Produção anterior — 21/09/2026 02:29 UTC

Publicado `1ba8679bd8dcc44d58999e95d374822c85119ef5` (isolamento de áudio de tela e layouts de chamada). Imagem `resenhacast:1ba8679bd8dcc44d58999e95d374822c85119ef5`; release `/opt/resenhacast-releases/1ba8679bd8dcc44d58999e95d374822c85119ef5-20260921-audio-layout-1ba8679`. Backup privado `/opt/resenhacast-backups/20260921-audio-layout-1ba8679` contém imagem anterior, código/configuração e `data-consistent.tar.gz`, copiado com somente o app parado. Rollback image `resenhacast:rollback-20260921-audio-layout-1ba8679`; ao voltar para uma imagem anterior, preservar os dados posteriores e confirmar compatibilidade de schema.

A imagem compilou com os lockfiles e respondeu healthcheck em container isolado. Após a troca, o container ficou healthy, health público OK e JS/CSS HTTPS responderam 200. Não havia peers antes do restart. LiveKit manteve StartedAt de 21/08 e Caddy permaneceu ativo. Build, smoke de backend e teste Edge/LiveKit com dois peers e duas telas sintéticas passaram antes do deploy; não houve teste com hardware, rede externa ou contas reais de produção. Os registros abaixo são históricos.

## Alteração local — 21/09/2026 (já publicada no commit `91239e3`)

Emojis e anexos publicados no commit `91239e3`, preservados na release atual. Schema 2, arquivos em `uploads` junto ao SQLite. Builds, integração de autorização/download/remoção e teste Edge com dois usuários (emoji, GIF e vídeo WebM) aprovados. Backups de qualquer rollback continuam precisando preservar banco e arquivos juntos.

## Produção atual — deploy 20/09/2026 04:07 UTC

- Commit: `47ec310bc03255f365dbc3efb1dc6558a9b01e4b` (comunidades).
- Imagem: `sha256:fe1520ba9df0694e8ff94c58fc7243a64aa0b6032cc27ddf8e8c48ef523d2687`.
- Release: `/opt/resenhacast-releases/47ec310bc03255f365dbc3efb1dc6558a9b01e4b-20260920-communities-47ec310`.
- Backup/rollback: `/opt/resenhacast-backups/20260920-communities-47ec310`; tag anterior `resenhacast:rollback-20260920-communities-47ec310`.
- Docker healthy, health local/público e HTML HTTPS verificados; API sem sessão retorna 401. Volume `/opt/resenhacast/data:/app/data` confirmado, backup online pós-deploy executado.
- LiveKit manteve imagem e StartedAt de 21/08; Caddy do sistema ativo, nenhum comando de reinício. Caddy Docker legado permanece fora do escopo.
- Sem teste de hardware/rede externa após publicação. Os registros abaixo são históricos, anteriores a este deploy.

## Atualização local — 20/09/2026

Branch `feat/private-communities`: contas e sessões persistentes, SQLite com migration 1, servidores privados por convite, owner/member, canais, chat com histórico/edição/exclusão e novo layout. `Workspace.tsx` é o frontend ativo; `community.ts` do servidor controla API e `/ws` autenticado. A v7 abaixo descreve a produção anterior, que não foi atualizada.

Validação local: builds; suíte de integração com autorização, persistência após reinício e paginação; dois contextos Edge com cadastro/convite/chat; LiveKit 1.13.5 local com microfone/câmera sintéticos e canvas/áudio sintético para screen share, frames remotos contínuos, deafen e chat sem desconectar. Layout inspecionado em 1366×768 e chamadas, capturado também em 1920×1080, 2560×1440 e 390×844. Não houve teste com hardware humano/rede WAN, seletor nativo de captura ou deploy Docker de produção.

Nenhum pacote de runtime foi adicionado. SQLite usa `node:sqlite` (Node 22.16+); a máquina de desenvolvimento usa Node 24.19.0. Banco real precisa de volume persistente e backup consistente. O Git/backup de código não contém contas nem mensagens.

Esta é uma fotografia obtida via SSH aproximadamente às 22:40–23:00 UTC. Revalidar antes de deploy; não tratar como monitoramento contínuo.

## Origem e integridade

Fontes recuperadas de `/opt/resenhacast`, diretório root, 364 KiB no momento da inspeção. Não havia `.git`, lockfiles no diretório fonte, testes automatizados ou instruções AGENTS. `.env` real e `vps/livekit.yaml` com segredo não foram copiados. Configurações exemplificativas e arquivos originais sem segredo foram preservados.

Commit inicial: `d9c3419`, tag `v0.1.0-import`. Identifica o snapshot de fontes, não uma release anterior comprovada. Os arquivos de código importados permanecem sem alterações funcionais nesta recuperação.

## Infraestrutura encontrada

| Item | Evidência |
| --- | --- |
| VPS | `187.127.55.142`, host `srv1911612`, Ubuntu 24.04.4 LTS |
| SSH | Usuário `bxdeploy`, chave `C:\Users\tharc\.ssh\ssh_beyxlab_codex.txt`, sudo não interativo disponível |
| App | Contêiner `resenhacast`, projeto Compose `vps`, porta host `127.0.0.1:3000` |
| Compose original | `/opt/resenhacast/vps/docker-compose.yml`, versão CLI 5.5.0 |
| App em execução | Node v22.23.2, express 4.22.2, livekit-server-sdk 2.17.0, ws 8.21.3 |
| LiveKit | Contêiner `livekit`, v1.13.5, rede host; arquivo `/opt/resenhacast/vps/livekit.yaml` |
| URL de mídia no app | `wss://livekit.resenhacast.online`; key/secret presentes, valores não expostos |
| HTTPS ativo | Serviço systemd `caddy`, configuração `/etc/caddy/Caddyfile` |
| Domínio app | `https://app.resenhacast.online/health` respondeu `ok: true`, zero salas/peers |
| Domínio SFU | `https://livekit.resenhacast.online` respondeu HTTP 200; não comprova WebRTC |
| Caddy Docker antigo | `caddy:2`, reiniciando por conflito na porta admin `127.0.0.1:2019` |

O Caddy Docker monta `/opt/resenhacast/vps/Caddyfile`, que ainda contém domínios de exemplo. Quem atende os domínios reais é o Caddy do sistema. `/etc/caddy/Caddyfile` também atende GLC Hub e BX Deck Lab. A porta 8080 pertence a acesso de outro projeto. Nenhum desses serviços foi modificado.

Firewall UFW ativo com 22/TCP, 80/TCP, 443/TCP, 7881/TCP, 50000–60000/UDP e 8080/TCP, incluindo IPv6. LiveKit escuta 7880/7881 no host; 7880 é encaminhada por Caddy e não aparece liberada no UFW. Não inferir do firewall a existência de proteção contra toda exposição Docker.

## Identificadores observados

- App image ID: `sha256:8bbdd86b54d07b2fd999e9c722717d71b95f819b8aaf4b5e431b52b665989b66`.
- LiveKit image ID: `sha256:3497163e15c48fef6e7830c78716f9e9d5edc28abf7aa90b61c86e93bbc306b1`.
- Caddy Docker image ID: `sha256:df7f1c2fb114453b951de51a98efc010db1655a92c2e86be6706714e2417a78d`.
- SHA256 de `/app/dist/index.js` do contêiner: `858a67d7a38f159aef10c948aea2693ba3c43431e38bc697199006ce50d4c90c`.
- SHA256 do fonte servidor recuperado: `e09e423c3a2f54e56a066d2a67262fce75cbf236e092e668b57772caaa095d6c`.
- SHA256 de `client/src/App.tsx` recuperado: `1e9e37bb64a96dfb13e8037107337e48799c6188f0311a07a6ad86143bdbc32c`.

Image IDs são identificadores locais, não garantia de que possam ser baixados de um registry. Não há proveniência Git da imagem existente. Preservar imagem anterior antes de qualquer deploy.

O build local do backend gerou exatamente o SHA256 acima de `dist/index.js`, e os hashes dos dois fontes destacados também coincidem com a VPS. Essa verificação não estabelece igualdade de todos os artefatos ou dependências do frontend.

Todos os 21 arquivos originais de `client` e `server` foram comparados por SHA256 e coincidem. Os novos lockfiles resolvem React/ReactDOM 18.3.1, livekit-client 2.22.3, Express 4.22.3, livekit-server-sdk 2.19.0 e ws 8.21.3. Express e SDK do servidor diferem da instalação em execução (4.22.2/2.17.0). Um próximo build Docker adotará essas versões fixadas; validar compatibilidade audiovisual antes de publicar. O bundle JS local também tem nome diferente do da imagem antiga.

## Pendências conhecidas

1. Caddy Docker em loop; remover/desabilitar requer tarefa operacional própria, coordenada com o Caddy do sistema. Não é necessário reiniciar proxy/SFU para atualizar somente a aplicação.
2. Convites por querystring cortam códigos a seis caracteres, mas códigos customizados públicos aceitam 12.
3. Moderação do signaling não revoga JWTs nem remove explicitamente participantes no LiveKit; revisar antes de prometer controle forte.
4. Validar estrutura de mensagens, limitar tentativas de senha/criação/entrada e tratar rejeições assíncronas em `joinRoom`.
5. Senhas de salas usam SHA256 simples com código; não há contas ou política de autenticação mais robusta.
6. Documentos originais misturam NAS/P2P/SFU; estão em `docs/legacy`, não usar como runbook atual.
7. Tags Docker antigas `latest` e `caddy:2` são móveis. Não atualizar SFU/proxy implicitamente. Releases da aplicação passam a usar tag por commit, mas a base `node:22-alpine` ainda é móvel.
8. Git remoto na mesma VPS não substitui backup externo. Não há CI/CD nem proteção de branch configurados.

## Verificações desta preparação

SSH, sudo de leitura, saúde local da aplicação e HTTPS público foram verificados. O código foi importado e versionado. Builds e smoke test locais estão registrados no `CHANGELOG.md` após a execução. Não foi realizado deploy, reinício de produção nem teste audiovisual entre dispositivos reais. Os manifests de release e o procedimento de rollback são preparados para uso futuro; precisam da verificação operacional no primeiro deploy.
