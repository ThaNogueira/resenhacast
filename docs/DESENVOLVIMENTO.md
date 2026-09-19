# Desenvolvimento local

## Ferramentas e dependências

Use Node 22 (mesma linha principal do Dockerfile) e npm 10. Cliente e servidor possuem `package-lock.json` independentes. Use `npm ci` dentro de cada diretório. Não existe `package.json` na raiz, monorepo npm workspace ou script `npm test` original.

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

Execute `npm run dev` em `server`, e em outro terminal execute `npm run dev` em `client`. Vite usa porta 5173 e encaminha `/ws`, `/config`, `/health` ao Node em 3000. Permite desenvolver lobby, chat, temas e boa parte da interface. Ao entrar numa sala sem LiveKit, a UI informa indisponibilidade de mídia.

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

O smoke test inicia um servidor isolado em porta efêmera, sem credenciais SFU, verifica saúde, entrega do HTML, criação de sala privada, entrada de outro participante, chat, transferência de host, encerramento da sala e rejeição de senha errada/aceitação de senha correta numa sala pública. Encerra o processo criado. Não usa a VPS.

## Testes manuais necessários para alterações de mídia/UI

Abra dois perfis de navegador/dispositivos; verifique criação/entrada por convite, mic, câmera, tela com/sem áudio, dispositivos, qualidade, volume de voz/tela independentes, saída e retorno. Teste host/cohost, mute, pedido de unmute, kick, troca de senha e sala pública na vitrine. Teste mobile, suspensão/retorno à aba, reconexão, temas e foco/grade/cinema.

Permissões e suporte de captura dependem de navegador/SO. `localhost` é tratado como contexto seguro, mas um IP LAN por HTTP geralmente não é. O build e o teste de signaling não comprovam qualidade de transmissão nem comportamento de autoplay.
