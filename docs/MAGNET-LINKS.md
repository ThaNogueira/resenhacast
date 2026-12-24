# Suporte a Magnet Links no Cineminha — Estudo Arquitetural e Implementação

Data: 24/12/2026

## 1. Separação de responsabilidades (referência Stremio / Torrentio)

No ecossistema de referência, cada camada tem uma responsabilidade bem definida:

| Componente | Papel | Não faz |
| --- | --- | --- |
| **Stremio (Shell + Player)** | Interface, catálogo local, player de vídeo (MP4/WebM/MKV via motor nativo no desktop) e orquestração de add-ons | Não hospeda torrents nem fornece índice próprio |
| **Torrentio / provedores** | Add-on que resolve um identificador (ex.: IMDb/TMDB) em uma lista de fontes (`infoHash`, trackers, qualidade) | Não reproduz o vídeo nem baixa as peças |
| **Catalogs / Anime Kitsu** | Descoberta de conteúdo e metadados (título, sinopse, capa, episódios) | Não fornece transporte de mídia |
| **Motor BitTorrent (`webtorrent` / libtorrent / Streaming Server)** | Conecta a peers/trackers/DHT, baixa peças sequencialmente priorizando a região de leitura e expõe um endpoint HTTP com suporte a `Range` (206 Partial Content) | Não decide permissões de sala nem sincroniza múltiplos usuários |

No Resenha Cast, **não** integramos catálogos externos não autorizados nem criamos dependências obrigatórias de serviços como Torrentio ou Kitsu. O suporte a Magnet Links opera exclusivamente sobre links fornecidos explicitamente por um participante autorizado da chamada.

## 2. WebTorrent no navegador vs. BitTorrent no backend

| Critério | WebTorrent no navegador | Motor no backend (`server/src/cinemaMagnet.ts`) |
| --- | --- | --- |
| **Peers compatíveis** | Somente peers WebRTC (quase sempre poucos ou zero em swarms tradicionais) | Peers TCP/UDP/DHT/µTP tradicionais **e** WebRTC |
| **Banda para múltiplos espectadores** | Cada espectador baixa do swarm separadamente (ou falha por falta de peers WebRTC) | Um único download progressivo compartilhado por HTTP `Range` entre todos os espectadores da sala |
| **Sincronização do Cineminha** | Difícil garantir que todos tenham o mesmo buffer | Centralizada na VPS; reaproveita o relógio de sincronia existente do Cineminha |
| **Compatibilidade Mobile / Safari iOS** | Limitada / instável | Excelente para MP4 (H.264/AAC) e WebM via `<video>` HTML5 com `Range` |
| **Custo de servidor** | Baixo no servidor, mas geralmente não funciona com swarms reais | Usa banda de saída proporcional aos espectadores + armazenamento temporário controlado |

**Decisão arquitetural:** adotar o modelo intermediário no **backend** com carregamento dinâmico opcional de `webtorrent` (`server/src/cinemaMagnet.ts`).

## 3. Implementação atual no repositório

- **`server/src/cinemaMagnet.ts`:**
  - `validateMagnetUri()`: valida `magnet:?xt=urn:btih:...` (SHA-1 hex de 40 caracteres ou Base32 de 32 caracteres), sanitiza `dn` e limita/valida trackers (`udp://`, `http://`, `https://`, `ws://`, `wss://`).
  - `MagnetManager`: gerencia sessões por canal com estados explícitos:
    - `metadata`, `searching_peers`, `preparing`, `buffering`, `ready`, `low_buffer`, `unavailable`, `incompatible_format`, `error`.
  - Lista arquivos de vídeo em torrents multi-arquivo e permite seleção explícita.
  - Endpoint `GET /api/cinema/:channel/magnet/stream` com suporte a **HTTP Range Requests (206)**, `Accept-Ranges: bytes`, `Cache-Control: private, no-store` e `X-Content-Type-Options: nosniff`.
  - Limpeza automática (`destroy({ destroyStore: true })`) ao parar a sessão ou quando o último participante sai do canal de voz.
- **Endpoints REST em `server/src/cinema.ts` (mesma autorização do Cineminha):**
  - `GET /api/cinema/:channel/magnet` — estado atual e disponibilidade do motor.
  - `POST /api/cinema/:channel/magnet/start` — valida e inicia a sessão.
  - `POST /api/cinema/:channel/magnet/select` — escolhe o arquivo de vídeo.
  - `POST /api/cinema/:channel/magnet/stop` — encerra e limpa temporários.
  - `GET /api/cinema/:channel/magnet/stream` — entrega progressiva via HTTP Range.
- **Frontend (`client/src/Cineminha.tsx`):**
  - Painel **Magnet Link** na biblioteca do Cineminha com campo validado, status, contagem de peers, velocidade, progresso do buffer, seletor de arquivo e botão **Parar**.

## 4. Como habilitar o motor BitTorrent em produção

O pacote `webtorrent` é carregado dinamicamente para não inflar nem quebrar o build quando ausente. Para ativar a reprodução progressiva real na VPS:

```bash
cd /opt/resenhacast/server
npm install --no-save webtorrent
```

Verifique também:
- Espaço livre em `CINEMA_DIR/magnet-tmp` (recomenda-se monitorar quota de disco).
- Regras de firewall/saída da VPS para conexões TCP/UDP BitTorrent (se desejado DHT/peers externos).
- Para contêineres **MKV/HEVC**, navegadores geralmente exigem remux ou transcodificação via FFmpeg (já presente na imagem Docker) para MP4 H.264/AAC; atualmente o sistema sinaliza `incompatible_format` com orientação clara e prioriza reprodução direta para `.mp4`, `.m4v` e `.webm`.

## 5. Limitações conhecidas

- **Sem `webtorrent` instalado neste ambiente local/sandbox:** o motor retorna explicitamente `status: "unavailable"` com mensagem orientativa (sem simulação nem vídeo falso).
- **Codecs/contêineres:** reprodução direta via navegador funciona para MP4 (H.264/AAC) e WebM (VP8/VP9/AV1 + Opus). MKV/HEVC/AC3/DTS ainda não possuem pipeline de remux/transcodificação em tempo real neste módulo.
- **Segurança:** nunca permitir acesso público aos arquivos em `magnet-tmp`; o streaming sempre passa pela autorização de sessão e canal de voz do Cineminha.
