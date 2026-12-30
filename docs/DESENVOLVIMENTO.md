# Desenvolvimento local

## Testes de rajada e captura

Execute `node scripts/chat-timeline-test.cjs` para validar a fila offline. Após o build, rode `scripts/chat-scroll-test.cjs` com `CHAT_LOAD=1` para verificar expansão do histórico, foco e retorno da mídia. Rode `node scripts/media-unit-test.cjs` para verificar adaptação sob pressão. Consulte [a comparação local](RETOMAR-CHAT-DESKTOP.md) para as condições da medição em dois clientes.

## Validação de transmissão e limpeza de mídia

- `node scripts/media-unit-test.cjs` simula fila, perda de quadros, estatísticas incompletas, rejeição temporária de restrições e recuperação. `node scripts/media-load-test.cjs` usa duas sessões do Edge e LiveKit local. Defina também `TEST_DESKTOP=1` para testar o seletor do Windows com uma janela simulada e áudio PCM sintético. Confira os quadros exibidos no receptor em cada etapa. A captura sintética não mede o desempenho de um jogo com GPU saturada.
- Para `scripts/cinema-test.cjs`, passe ao teste o mesmo `DATABASE_PATH` absoluto do servidor descartável e, se configurado, o mesmo `CINEMA_DIR`. O teste confere a remoção em disco e no SQLite após a confirmação. O smoke test verifica a limpeza após reinício e a preservação de um envio recente.

## Figurinhas e Cineminha

Com servidor local descartável, Edge, Playwright e FFmpeg/FFprobe no PATH ou nos caminhos configurados, execute `node scripts/sticker-test.cjs`. O teste cria dois canais, verifica o limite de oito segundos, rejeita vídeo sem áudio e exercita o botão de som, as três repetições e o retorno à conversa. No iPhone, verifique também o seletor de vídeos em Figurinhas e o retorno do segundo plano.

O teste `scripts/cinema-test.cjs` usa duas sessões do Edge e áudio sintético. Verifica o nível do tom do filme a 100% e 200%, o clique que oculta e restaura os controles e o comportamento de ensurdecer com filme, rádio local e transmissão. Verifique também com fones físicos em volume baixo e duas vozes simultâneas. A limitação de picos atua por participante. Na Web e no Windows, com saída geral em 100%, a voz recebe ganho de 2,5× em 100% e 6× em 200% antes do limitador. A transmissão mantém sua curva própria.

## Testes de continuidade do microfone

Após os builds, rode `node scripts/media-unit-test.cjs` e, no Windows, `desktop\node_modules\.bin\electron.cmd scripts/voice-clock-test.cjs`. Este último usa dispositivos sintéticos e o worker compilado. As três primeiras razões são relógios Web Audio de referência, seguidas pela leitura da saída e pela produção do worker.

Com o ambiente descartável de duas contas descrito abaixo, rode `node scripts/media-load-test.cjs`. O teste exige Edge com suporte a processamento de áudio em faixas e emulação de perdas. Valida envio sob carga, perda induzida, mute, fim da entrada, parada forçada do worker e simulação do relógio a 64,6%. A simulação altera a leitura do relógio para testar a recuperação. Não reproduz a causa física da lentidão. Para validar em campo compare os registros locais de quem fala e de quem ouve no mesmo intervalo UTC.

### Evidência local de 19/12/2026

Entre dois relatórios de um microfone do Windows, o contador RTP avançou 3.012.480 unidades a 48 kHz em 97,21 s, cerca de 64,6% do esperado. A perda acumulada de pacotes ficou em zero nos dois pontos. Era uma sessão anterior à entrada do segundo cliente. A sessão com dois clientes registrou retomada de conexão. Não foi possível determinar se o relato corresponde a um desses intervalos. O log anterior não continha estado da janela.

No teste sintético do Electron, a produção acompanhou 99,8% do tempo com janela minimizada e 99,4% com carga na interface, em janelas curtas de 5,5 s. Minimizar também não bastou para reproduzir a lentidão nos contextos de referência. Com dois clientes Edge e LiveKit em loopback, ambas as faixas receberam 300 pacotes em 6 s sob carga e nenhuma amostra precisou ser reconstruída. Ao injetar 7% de perda, houve reconstrução e alerta de transporte. A parada forçada do worker e a leitura artificial de 64,6% no Web Audio acionaram os caminhos de recuperação. Esses testes não medem a inteligibilidade da fala de uma pessoa ou o efeito de um jogo específico.

## Cineminha

Para validar os atalhos da barra, o teste usa os botões dentro de `.cin-time` e verifica a pausa no outro cliente e a tela cheia local. O cenário de exclusão verifica dono, autor sem cargo, gestão de canais, gestão do servidor, Administrador e revogação do cargo durante a confirmação.

O cenário de `scripts/cinema-test.cjs` cobre a entrada pelo Cinex, painel lateral, silêncio local, arraste, saltos de dez segundos, tela cheia, saída local, sincronização e encerramento. Também testa a biblioteca em 390 e 1366 px. A última etapa simula títulos extras somente na resposta do navegador para exercitar destaques, busca e navegação horizontal. As faixas coloridas nas capturas são o padrão de teste do FFmpeg.

Use FFmpeg com libx264 e ffprobe no PATH ou defina `FFMPEG_PATH` e `FFPROBE_PATH`. Use um SQLite temporário e disco local dedicado. Após os builds, rode `node scripts/cinema-metadata-test.mjs` para testar a identificação com dados simulados e `node scripts/smoke-test.mjs` para migrações e regressão.

Para o teste de duas contas, suba o app e um LiveKit de desenvolvimento em loopback com credenciais locais, `APP_ORIGIN` igual a `PREVIEW_URL` (http://localhost:porta) e banco descartável. Com Edge, Playwright disponível em `PLAYWRIGHT_MODULE` ou instalado e `TEST_RTC=1`, rode `node scripts/cinema-test.cjs`. `CINEMA_SCREEN_DIR` opcional salva capturas em uma pasta local existente. O teste cria contas e um servidor de teste. Nunca execute contra dados reais.

Opcionalmente use `TEST_CINEMA_LARGE=1` com pelo menos 10 GiB livres além da reserva e espaço para conversão. O teste transmite 10 GiB de dados em blocos reais. A amostra contém 3 segundos de vídeo 4K e preenchimento MP4. Não mede a conversão de um longa inteiro.

## Ferramentas e dependências

Use Node 22.16+ ou 24 e npm 10. SQLite usa a API nativa do Node. Cliente e servidor possuem `package-lock.json` independentes. Use `npm ci` dentro de cada diretório. Não existe `package.json` na raiz ou monorepo npm workspace.

Neste PC, há `node.exe` disponível pelo runtime do aplicativo, mas `npm` não estava no PATH. Foi obtido o npm 10.9.4 em `.local/package`, ignorado pelo Git. Nesta instalação, substitua `npm` por `node F:\resnehudo\.local\package\bin\npm-cli.js`, sempre dentro de `client` ou `server`. Para uso fora deste PC, instale Node 22 com npm. `.local` não é requisito do projeto e não é enviado ao remoto.

```powershell
cd F:\resnehudo\server
npm ci
cd F:\resnehudo\client
npm ci
```

Os lockfiles foram gerados durante a recuperação. Fixam a resolução local a partir desta versão; não recuperam a árvore exata de dependências do frontend da imagem antiga. Qualquer atualização deve revisar os dois lockfiles e repetir os builds.

As versões resolvidas diferem em parte da imagem antiga; a comparação está em `ESTADO-ATUAL.md`. Compilar o mesmo JavaScript do servidor não comprova equivalência de suas dependências de runtime.

## Configuração sem mídia

Execute `npm run dev` em `server`, e em outro terminal execute `npm run dev` em `client`. Vite usa porta 5173 e encaminha `/api`, `/ws`, `/config`, `/health` ao Node em 3000. Crie uma conta de teste; servidores/canais/chat são persistidos no SQLite. Sem LiveKit, entrar em voz retorna indisponibilidade explícita.

## Configuração com mídia

Utilize um LiveKit dedicado ao desenvolvimento. Com Docker disponível, uma opção local é:

```powershell
docker run --rm --name resenhacast-livekit-dev -p 7880:7880 -p 7881:7881 -p 7882:7882/udp livekit/livekit-server:v1.13.5 --dev --bind 0.0.0.0
```

Esse comando é uma receita de desenvolvimento, não foi executado nesta máquina (Docker indisponível). O modo dev usa a chave `devkey` e secret `secret`, exclusivos desse ambiente. Para dois clientes no mesmo PC, no terminal do servidor:

```powershell
$env:LIVEKIT_URL = 'ws://localhost:7880'
$env:LIVEKIT_API_KEY = 'devkey'
$env:LIVEKIT_API_SECRET = 'secret'
cd F:\resnehudo\server
npm run dev
```

Para um SFU remoto de desenvolvimento, configure sua URL WSS e credenciais correspondentes. Não conectar testes ao SFU de produção por padrão. Em múltiplos dispositivos, `localhost` aponta para cada dispositivo; é necessário um endereço alcançável, HTTPS/WSS válido e portas de mídia acessíveis. O Compose de desenvolvimento acima não é configuração pública de produção.

## Carregar `.env`

Copie `.env.example` para `.env` na raiz e preencha localmente. O código não usa dotenv; `npm run dev` sozinho não lê esse arquivo. No Node 22, execute explicitamente:

```powershell
cd F:\resnehudo\server
node --env-file=../.env --import tsx --watch src/index.ts
```

Para o build do servidor: `node --env-file=../.env dist/index.js`. No Docker Compose, `env_file` injeta as variáveis automaticamente. Nenhuma chave secreta deve usar prefixo `VITE_`, pois esse prefixo serve para valores incluídos no cliente.

| Variável | Uso/padrão |
| --- | --- |
| `PORT` | 3000; manter 3000 para o proxy Vite e mapeamento atual da VPS |
| `LOG_LEVEL` | `info`; alternativas `debug`, `error` |
| `LIVEKIT_URL` | Endereço acessível pelo navegador, WSS em produção |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Emissão de JWT no Node, correspondem à configuração do SFU |
| `STUN_URLS`, `TURN_URL`, `TURN_USER`, `TURN_PASS` | Endpoint ICE legado, não substituem configuração de rede do SFU |
| `SSL_CERT_FILE`, `SSL_KEY_FILE` | HTTPS embutido opcional, somente quando ambos os arquivos existem |

## Build e verificação

```powershell
cd F:\resnehudo\client
npm run build
cd F:\resnehudo\server
npm run build
cd F:\resnehudo
node scripts/smoke-test.mjs
```

Cliente executa `tsc && vite build`, gerando `server/public`; Vite esvazia somente esse diretório gerado. Servidor executa `tsc`, gerando `server/dist`. Para abrir build final: `cd server`, `npm start`, acessar `http://localhost:3000`.

O smoke test usa servidor/SQLite temporários, valida cadastro/login, cookies, CSRF, membership/owner, convites, chat realtime, edição/exclusão, paginação, hashes e persistência após reinício. Encerra o processo e remove apenas a pasta temporária criada. Não usa a VPS.

`scripts/browser-test.cjs` valida dois usuários no Edge headless, convites, chat, sessão/preferências e quatro resoluções. Requer Playwright disponível por `PLAYWRIGHT_MODULE` e backend em `PREVIEW_URL` (padrão `http://localhost:3100`). Com `TEST_RTC=1`, usa dispositivos sintéticos e captura canvas para validar mídia com um LiveKit de desenvolvimento; não captura hardware/tela reais. No ambiente desta implementação, LiveKit 1.13.5 Windows foi obtido do release oficial, checksum verificado, e executado em `.local/livekit/livekit-server.exe --dev --bind 127.0.0.1`.

`DATABASE_PATH` controla o arquivo SQLite; executar em `server` sem variável cria `server/data/resenhacast.sqlite`. Não excluir esse diretório para resolver erros: contém contas/mensagens. `APP_ORIGIN` em dev pode ficar ausente (validação usa Host), em produção deve ser a origem HTTPS. `npm run backup -- CAMINHO_NOVO.sqlite` dentro de `server` faz backup consistente após build.

## Testes de voz e transmissão sob carga

Com LiveKit de desenvolvimento exclusivo na porta 7880 em loopback, execute `desktop\node_modules\.bin\electron.cmd scripts/desktop-screen-test.cjs`. O teste usa o Electron do projeto, um emissor e um receptor locais e uma animação sintética em 720p60. Compara as consultas genérica e de desktop, imprime perfil negociado e quadros reproduzidos. Não captura o desktop. Verifique o motor de codificação da GPU separadamente para confirmar aceleração. O teste de áudio também verifica a entrega de amostras do monitor nativo ao Electron.

No Windows, depois de instalar as dependências de Desktop, rode na raiz `desktop\node_modules\.bin\electron.cmd scripts/desktop-audio-test.cjs --legacy` e repita sem `--legacy`. O teste envia PCM constante de 48 kHz por dois segundos a um Electron oculto e bloqueia a interface por 350 ms. Conta amostras em silêncio dentro do Web Audio e verifica que as prioridades do Electron permanecem inalteradas. Não acessa dispositivos de captura. Para validar o capturador WASAPI com um jogo, use o roteiro de [Desktop](DESKTOP.md).

Após instalar as dependências de cliente, rode `node scripts/media-unit-test.cjs` na raiz para validar a ordem dos canais estéreo, a recuperação da fila PCM, o descarte de áudio antigo e a adaptação de FPS.

Para o teste integrado, faça os dois builds, inicie o LiveKit de desenvolvimento e o servidor local com mídia conforme acima. Use **SQLite descartável** e `APP_ORIGIN` igual a `PREVIEW_URL`. O teste cria contas e uma comunidade locais. É preciso Edge com suporte ao comando CDP `Network.emulateNetworkConditionsByRule` e Playwright local ou `PLAYWRIGHT_MODULE` apontando para o módulo.

```powershell
$env:PREVIEW_URL = 'http://localhost:3100'
$env:TEST_RTC = '1'
node scripts/media-load-test.cjs
```

Dois contextos de navegador usam dispositivos sintéticos e canvas de 1080p a 60 FPS. Cada fase dura 6 s. A primeira mede a referência local, a segunda aplica desaceleração de CPU 4× e ocupa a thread principal por 32 ms a cada 60 ms. A terceira restaura a CPU e injeta 60 ms de latência, 7% de perda e limite de upload de 400.000 bytes/s. A linha `enc` traz largura, altura, quadros, tempo acumulado de codificação em ms no intervalo e motivo da limitação. Cada linha de `audio` traz pacotes recebidos, perdas, amostras reconstruídas e amostras totais por fluxo. A ordem dos fluxos pode variar.

O teste verifica uma codificação de tela, duas faixas de áudio, desligamento da captura, mute, recuperação do microfone e falha do filtro. Não extrapole os resultados para FPS de jogos reais ou drivers WASAPI. Para isso, siga também `docs/DESKTOP.md`.

### Medições locais de 19/12/2026

Com dois participantes sintéticos, o teste inicial observou codificações de 540p e 1080p na mesma janela de referência. Após a mudança, houve uma codificação de 1080p. Na última rodada de 6 s sob carga, cada faixa teve zero pacotes perdidos. Uma precisou reconstruir 872 amostras (cerca de 18 ms a 48 kHz) e a outra zero. Na fase de rede degradada houve 26 pacotes perdidos por faixa. O receptor voltou a registrar energia de áudio com a tela desligada após interromper o microfone e simular erro do filtro. As amostras variam entre rodadas e não identificam a causa de um incidente real.

Em uma medição separada do temporizador do helper, sem sessões WASAPI, três execuções de 500 blocos produziram mediana de 55 intervalos acima de 16 ms antes e 1 depois, medidos na leitura do pipe. O teste isola a cadência da saída e não mede o custo total de um jogo ou de uma transmissão.

## Rolagem de canais e mensagens diretas

Após `npm --prefix client run build`, execute `node scripts/chat-scroll-test.cjs` com Edge e Playwright disponíveis. Use `PLAYWRIGHT_MODULE` para apontar para a instalação local do Playwright se necessário. O teste serve os arquivos do build pelo navegador com HTTP e WebSocket simulados. Não precisa de backend ou contas reais.

Com CHAT_LOAD=1, o mesmo teste envia 70 mensagens sobre um histórico de 50, com 35 links do YouTube simulados. Ele mede o custo síncrono de 30 eventos de digitação após aquecimento, incluindo layout, e valida a quantidade de players, o envio, edições, duplicatas, ordem, rolagem e cache. Use CHAT_MEMBERS=500 para incluir membros sintéticos. Esses tempos não incluem pintura, decodificação real ou latência de rede. Compare na mesma máquina, perfil e navegador. Sem CHAT_LOAD, rode também a regressão de rolagem.

Confira a abertura no fim, a primeira não lida fora da tela, o retorno ao fim após leitura, o redimensionamento, a chegada de mensagens em tempo real e a troca rápida com histórico pendente. No iOS, repita em simulador ou aparelho e alterne entre canais e DMs antes de terminar o carregamento.

## Testes manuais necessários para alterações de mídia/UI

Abra dois perfis de navegador/dispositivos; verifique conta/convite privado, mic, câmera, tela com/sem áudio, dispositivos, qualidade, volumes de voz/tela independentes, mute/deafen, saída e retorno. Teste owner/member, persistência e isolamento entre servidores. Navegue em chats/servidores durante a chamada, abra AO VIVO, fullscreen e confira suspensão/retorno à aba, reconexão e temas. Não há vitrine pública, host/cohost ou senha de sala no modelo novo.

Permissões e suporte de captura dependem de navegador/SO. `localhost` é tratado como contexto seguro, mas um IP LAN por HTTP geralmente não é. O build e o teste de signaling não comprovam qualidade de transmissão nem comportamento de autoplay.

Para validar layouts de call, `TEST_RTC=1 node scripts/browser-test.cjs` sobe dois peers sintéticos: câmera, duas capturas de tela com áudio sintético, grids de telas/misto, destaques e participantes. O teste também confirma que `getDisplayMedia` recebe NS/EC/AGC desligados para áudio de tela e pede exclusão de áudio do sistema/janelas. Não altera volume do sistema operacional e não substitui validação em hardware real. Em navegador real, verifique que uma aba com a opção de áudio marcada transmite somente seu som e que tela inteira/janela não publica faixa de áudio.

## Cartões e efeitos de perfil na Web e no Windows

O tamanho de referência é **300 × 587 px CSS** (altura calculada de 586,67 px). As variáveis **--rc-profile-width** e **--rc-profile-ratio** em client/src/cosmetics.css definem a largura de 300 px e a proporção 45 / 88 da arte de 450 × 880 px. A altura mínima é a largura efetiva multiplicada por 88/45, inclusive sem efeito. A imagem usa object-fit contain, centralizada no topo, opacidade 1, sem máscara ou atenuação ao passar o mouse. Não alterar o canal alfa do arquivo.

O Ateliê, editor de perfil, cartão rápido e menu pessoal usam a mesma reserva de espaço. No modal completo o efeito acompanha apenas a coluna de identidade. Na lateral de conversa direta acompanha a largura real do painel e rola com o conteúdo. Conteúdo longo pode aumentar o cartão. Em janelas baixas, rolar o conteúdo sem comprimir a arte. As miniaturas da grade são WebP estáticos, fora desta regra.

Ao abrir, AnimatedProfile em client/src/cosmetics.tsx lê o APNG com a sessão e o cache privado. Cada reprodução recebe uma URL de objeto própria para começar no primeiro quadro mesmo com outra instância aberta. O componente revoga a URL ao terminar, ocultar ou fechar. A preferência de movimento reduzido e a desativação de animações têm prioridade. Atualizações comuns do perfil não devem reiniciar a animação.

Para conferir, usar uma conta de teste, salvar um efeito, fechar e reabrir rapidamente o mesmo perfil e passar ao modal completo. Verificar também uma janela baixa, texto longo e movimento reduzido. Em ambiente local, colocar a pasta profile-effects com os pares PNG/WebP do Git privado ao lado do SQLite de teste antes de iniciar o servidor. Manter os IDs de client/src/animatedProfiles.ts e o catálogo privado em sincronia.

## Verificação de desempenho no Windows

Rode `desktop\node_modules\.bin\electron.cmd scripts/desktop-cosmetics-test.cjs` para validar no Electron os cartazes estáticos compartilhados por 48 membros, interação, pausa e retomada. O teste usa arquivos locais e uma janela invisível. Veja também [a medição de estresse](DESEMPENHO-EVENTO.md).
