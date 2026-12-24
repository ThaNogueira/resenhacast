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

- **`server/package.json`:** inclui `webtorrent` (`^3.0.21`) como dependência real do servidor, garantindo instalação automática na imagem Docker de produção.
- **`server/src/cinemaMagnet.ts`:**
  - `validateMagnetUri()`: valida `magnet:?xt=urn:btih:...` (SHA-1 hex de 40 caracteres ou Base32 de 32 caracteres), sanitiza `dn` e limita/valida trackers (`udp://`, `http://`, `https://`, `ws://`, `wss://`).
  - `MagnetManager`: gerencia sessões por canal com estados explícitos (`metadata`, `searching_peers`, `preparing`, `buffering`, `ready`, `low_buffer`, `unavailable`, `incompatible_format`, `error`), deseleciona arquivos não escolhidos para evitar desperdício de banda, usa `ffprobe` para detectar duração e destrói o cliente WebTorrent + pasta temporária ao encerrar.
  - Endpoint `GET /api/cinema/:channel/magnet/stream` com suporte a **HTTP Range Requests (206)** para `.mp4`/`.m4v`/`.webm` e **remux em tempo real via FFmpeg** (`frag_keyframe+empty_moov+default_base_moof`) para contêineres `.mkv`/`.mov`/`.avi`.
- **Integração coletiva em `server/src/cinema.ts` e `client/src/Cineminha.tsx`:**
  - `POST /api/cinema/:channel/control` com `command: "start-magnet"` inicia uma sessão sincronizada coletiva no `CinemaPlayer` (palco principal, PiP, grade multistream, contador de espectadores e volume vertical sincronizado), e `command: "duration"` sincroniza a duração real detectada pelo player.

## 4. Requisitos em produção

- Espaço livre em `CINEMA_DIR/magnet-tmp` (limpeza automática ao parar a sessão ou sair da chamada).
- Regras de firewall/saída da VPS para conexões TCP/UDP BitTorrent (DHT/trackers/peers).
- **Limitação conhecida:** em contêineres remuxados em tempo real (`.mkv`/`.avi`), o seek aleatório durante o buffer inicial pode ser limitado pelo navegador; arquivos `.mp4`/`.webm` suportam seek completo via HTTP `Range`.
