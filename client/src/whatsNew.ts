import type { StudioTab as CosmeticsTab } from "./CosmeticsStudio";
import type { UserCosmetics } from "./community";

export const APP_DISPLAY_VERSION = "1.0.56";
export const WHATS_NEW_STORAGE_KEY = "resenhacast:whats-new-seen";
export const MAX_PATCH_NOTE_VERSIONS = 3;

export type WhatsNewAction =
  | { kind: "cosmetics"; tab: CosmeticsTab; openForge?: boolean; label: string }
  | { kind: "appearance"; tab?: "all" | "themes" | "glass" | "layout" | "type"; label: string }
  | { kind: "settings"; section: "voice" | "performance" | "connections"; label: string };

export type WhatsNewPreviewKind =
  | "stream-audio"
  | "game-lag"
  | "stream-video"
  | "patch-folders"
  | "effects"
  | "frames"
  | "nameplates"
  | "forge"
  | "themes";

export interface WhatsNewItem {
  id: string;
  badge: string;
  title: string;
  description: string;
  previewKind: WhatsNewPreviewKind;
  action?: WhatsNewAction;
}

export interface PatchNoteRelease {
  releaseId: string;
  version: string;
  commitShort: string;
  folderTitle: string;
  isLatest?: boolean;
  badgeLabel: string;
  dateLabel: string;
  headline: string;
  summary: string;
  bullets: string[];
  items: WhatsNewItem[];
}

export interface WhatsNewShowcasePreset {
  id: string;
  label: string;
  banner: string;
  profileColor: string;
  cosmetics: UserCosmetics;
}

export const WHATS_NEW_SHOWCASE_PRESETS: WhatsNewShowcasePreset[] = [
  {
    id: "dragon",
    label: "Dragão",
    banner: "preset:aurora",
    profileColor: "#a855f7",
    cosmetics: {
      avatar_deco: "cyber",
      profile_effect: "dragon-storm",
      nameplate: "black-hole-horizon",
      name_font: "cyber",
      name_effect: "neon",
      name_color_a: "#67e8f9",
      name_color_b: "#c084fc",
      profile_color_b: "#312e81",
    },
  },
  {
    id: "elden",
    label: "Elden Ring",
    banner: "preset:sunset",
    profileColor: "#fbbf24",
    cosmetics: {
      avatar_deco: "elden-grace",
      profile_effect: "elden-grace-fx",
      nameplate: "elden-grace-plate",
      name_font: "serif",
      name_effect: "gold",
      name_color_a: "#fef08a",
      name_color_b: "#d97706",
      profile_color_b: "#78350f",
    },
  },
  {
    id: "hollow",
    label: "Hollow Knight",
    banner: "preset:obsidian",
    profileColor: "#38bdf8",
    cosmetics: {
      avatar_deco: "hollow-void",
      profile_effect: "hollow-void-fx",
      nameplate: "hollow-void-plate",
      name_font: "gothic",
      name_effect: "ice",
      name_color_a: "#f8fafc",
      name_color_b: "#38bdf8",
      profile_color_b: "#0f172a",
    },
  },
  {
    id: "sakura",
    label: "Sakura",
    banner: "preset:violet",
    profileColor: "#f472b6",
    cosmetics: {
      avatar_deco: "sakura",
      profile_effect: "sakura-petals",
      nameplate: "sakura-mist",
      name_font: "bubble",
      name_effect: "gradient",
      name_color_a: "#fbcfe8",
      name_color_b: "#f43f5e",
      profile_color_b: "#a855f7",
    },
  },
];

// Mantém estritamente apenas as últimas 3 versões para consulta rápida sem poluir a interface.
const RAW_PATCH_NOTES: PatchNoteRelease[] = [
  {
    releaseId: "2026.12.30-layouts-v1.0.56",
    version: "1.0.56",
    commitShort: "atual",
    folderTitle: "Página Principal · v1.0.56",
    isLatest: true,
    badgeLabel: "Lives e câmeras",
    dateLabel: "30 de dezembro de 2026",
    headline: "Monte sua própria tela de chamada",
    summary: "Arraste uma live sobre outra para trocar de lugar. Solte na borda para dividir o espaço ou no canto para criar uma janela flutuante.",
    bullets: [
      "Abra Lives para escolher o que assistir. Cada transmissão tem seu próprio controle de som.",
      "Para recuperar uma live ou câmera, clique no nome na faixa Ocultos.",
      "Use Restaurar padrão na barra da chamada para voltar à organização automática. Seus layouts salvos continuam disponíveis.",
    ],
    items: [],
  },
  {
    releaseId: "2026.12.30-jogos-v1.0.55",
    version: "1.0.55",
    commitShort: "d8d5a77",
    folderTitle: "v1.0.55",
    badgeLabel: "Jogos e lives",
    dateLabel: "30 de dezembro de 2026",
    headline: "Veja o que a galera está jogando",
    summary: "O app para Windows mostra o jogo e o tempo de partida no perfil. Seus amigos também podem ver pelo navegador.",
    bullets: [
      "Em Configurações → Atividade de Jogos, você pode ocultar a atividade ou adicionar um jogo manualmente.",
      "No modo Invisível, ninguém vê o seu jogo.",
      "Corrigimos uma falha que deixava a live sem som ao compartilhar uma janela em 1080p60 no Windows.",
    ],
    items: [],
  },
  {
    releaseId: "2026.12.30-small-update-v1.0.54",
    version: "1.0.54",
    commitShort: "05b87fe",
    folderTitle: "v1.0.54",
    badgeLabel: "Versão anterior",
    dateLabel: "30 de dezembro de 2026",
    headline: "Mais fluidez na transmissão de jogos",
    summary: "No Windows, compartilhe a janela do jogo em 1080p a 60 FPS com foco em Fluidez.",
    bullets: [
      "A captura de janelas compatíveis usa a placa de vídeo para transferir os quadros.",
      "O chat agrupa mensagens em momentos de pico para aliviar o processador.",
    ],
    items: [],
  },
  {
    releaseId: "2026.12.29-small-update-v1.0.53",
    version: "1.0.53",
    commitShort: "76636fa",
    folderTitle: "v1.0.53",
    badgeLabel: "Versão anterior",
    dateLabel: "29 de dezembro de 2026",
    headline: "Menos trabalho em segundo plano",
    summary: "O ResenhaCast economiza CPU quando você alterna entre a chamada e o jogo.",
    bullets: [
      "Molduras e placas ficam paradas em repouso e voltam a animar ao interagir com o perfil.",
      "O chat e a lista de membros atualizam menos elementos quando alguém fala.",
      "A transmissão reage mais cedo quando os pacotes de vídeo se acumulam.",
    ],
    items: [],
  },
  {
    releaseId: "2026.12.29-cartinha-resenx-v1.0.52",
    version: "1.0.52",
    commitShort: "ccd0624",
    folderTitle: "v1.0.52",
    badgeLabel: "Versão anterior",
    dateLabel: "29 de Dezembro de 2026",
    headline: "Integração com o Cartinha & Bot Geral ResenX (/perfil e /cartinha)",
    summary:
      "Conecte sua conta do Cartinha em Configurações → Conexões para exibir banner, moldura, coleção, níveis, obras completas e porta-chaveiro interativo no perfil, e use os novos comandos / do bot ResenX no chat.",
    bullets: [
      "Vincule seu @ do Cartinha com um código temporário na bio.",
      "Vitrine Cartinha nos perfis: cartão no Mini Perfil, lateral de DM e Perfil Completo com porta-chaveiro 902×912, níveis/eventos, selos hexagonais de obras completas, música e zoom 3D com Virar carta.",
      "Novo bot geral ResenX com autocomplete ao digitar / em qualquer canal ou DM.",
      "Comandos /perfil [usuário] e /cartinha @apelido: desenham o perfil animado do ResenhaCast ou o cartão completo do Cartinha (com o primeiro chaveiro e moldura) direto no chat.",
    ],
    items: [
      {
        id: "wn-1052-cartinha",
        badge: "Cartinha",
        title: "Conecte seu perfil do Cartinha e exiba seu chaveiro",
        description:
          "Vá em Configurações → Conexões para vincular sua conta do Cartinha e mostrar banner, moldura, estatísticas, obras completas e suas cartas em destaque.",
        previewKind: "frames",
        action: { kind: "settings", section: "connections", label: "Conectar Cartinha" },
      },
      {
        id: "wn-1052-resenx",
        badge: "Bot ResenX",
        title: "Comandos /perfil e /cartinha direto no chat",
        description:
          "Use /perfil para ver alguém da conversa ou /cartinha @apelido para consultar um álbum público do Cartinha.",
        previewKind: "effects",
      },
    ],
  },
  {
    releaseId: "2026.12.29-stream-audio-zero-lag-v1.0.51",
    version: "1.0.51",
    commitShort: "19ac8dc",
    folderTitle: "v1.0.51",
    badgeLabel: "Versão anterior",
    dateLabel: "29 de Dezembro de 2026",
    headline: "Lives com Áudio 48 kHz Sem Picotar & Modo Jogo Zero Input Lag",
    summary:
      "Novo pipeline de áudio direto em 48 kHz estéreo (128 kbps) imune ao estrangulamento de segundo plano do Windows 11, eliminação de input lag no mouse/teclado em jogos como League of Legends, fim das quedas falsas para 540p e pastas de histórico das últimas 3 versões.",
    bullets: [
      "Áudio da transmissão reescrito com MediaStreamTrackGenerator em worker dedicado (48 kHz estéreo, 128 kbps, ganho 1:1 sem dupla compressão e saída direta até 200% no palco e PiP).",
      "Zero Input Lag em jogos (LoL / tela cheia / sem bordas): removidas consultas periódicas ao driver WDDM da GPU, captura alinhada em 60/30 Hz exatos para monitores 144 Hz e pausa completa de APNGs, canvas e animações quando o jogo está em foco.",
      "Estabilidade e nitidez de vídeo: corrigida queda falsa para 540p antes de espectadores entrarem (Dynacast), escala suave via RTP sem reiniciar o capturador do Windows e H.264 acelerado por GPU habilitado também no navegador.",
      "Pastas de Patch Notes: página principal da versão atual + consulta rápida às versões anteriores (limitado às últimas 3 versões).",
    ],
    items: [
      {
        id: "wn-1051-audio",
        badge: "Áudio 48 kHz",
        title: "Fim do áudio picotado e atrasado nas lives",
        description:
          "O som compartilhado não passa mais por AudioContext sujeito a throttling em segundo plano: os pacotes WASAPI de 10 ms seguem direto em 48 kHz estéreo a 128 kbps, com reprodução nativa limpa nos espectadores.",
        previewKind: "stream-audio",
        action: { kind: "settings", section: "voice", label: "Abrir Voz e vídeo" },
      },
      {
        id: "wn-1051-gamelag",
        badge: "Zero Input Lag",
        title: "Mouse e teclado leves no League of Legends e jogos em tela cheia",
        description:
          "Eliminamos o polling WDDM na GPU a cada 2s, os reinícios de captura no meio da partida e a composição de APNGs/canvas em 144 Hz enquanto o ResenhaCast está atrás do jogo.",
        previewKind: "game-lag",
        action: { kind: "settings", section: "performance", label: "Ver Desempenho" },
      },
      {
        id: "wn-1051-video",
        badge: "Nitidez & GPU",
        title: "Sem quedas falsas para 540p + H.264 por hardware na Web e PC",
        description:
          "Transmissões aguardando espectadores no Dynacast mantêm resolução máxima de imediato, com bitrates refinados (até 9 Mbps em 1080p60 / 12 Mbps em 1440p60) e codificação por GPU também no Chrome/Edge.",
        previewKind: "stream-video",
        action: { kind: "settings", section: "voice", label: "Configurar qualidade" },
      },
      {
        id: "wn-1051-folders",
        badge: "Histórico limpo",
        title: "Pastas de Patch Notes (últimas 3 versões)",
        description:
          "Use as abas em formato de pasta no topo desta janela para alternar entre a Página Principal da última versão e o que entrou nas duas versões anteriores.",
        previewKind: "patch-folders",
      },
    ],
  },
  {
    releaseId: "2026.12.28-profile-effects-v1.0.50",
    version: "1.0.50",
    commitShort: "4d7c7e2",
    folderTitle: "v1.0.50",
    badgeLabel: "Versão anterior",
    dateLabel: "28 de Dezembro de 2026",
    headline: "Fechamento da coleção com 375 efeitos animados de perfil",
    summary:
      "Adicionadas as últimas 70 opções visíveis no seletor de Efeitos Discord na Web e no Windows, preservando proporções originais 300 × 587 px e brilho integral.",
    bullets: [
      "70 novos efeitos adicionados ao catálogo (de Travessuras na Neve (Suave) até Sentindo-se com Charme), totalizando 375 efeitos animados de perfil.",
      "Artes distintas com o mesmo título agora mantêm IDs independentes e recebem numeração automática para fácil escolha.",
      "Reprodução reinicia no primeiro quadro sempre que alguém abre o seu cartão de perfil, respeitando o modo de movimento reduzido.",
    ],
    items: [
      {
        id: "wn-1050-effects",
        badge: "375 Efeitos",
        title: "Coleção Efeitos Discord completa no Ateliê",
        description:
          "Em Cosméticos → Efeitos → Efeitos Discord, pesquise pelo nome entre as 375 opções com miniaturas leves e prévia instantânea no cartão.",
        previewKind: "effects",
        action: { kind: "cosmetics", tab: "effect", label: "Explorar os 375 efeitos" },
      },
      {
        id: "wn-1050-frames",
        badge: "535 Molduras",
        title: "Compatível com as 535 molduras e temas do cartão",
        description:
          "Combine qualquer um dos 375 efeitos com as 521 molduras animadas, 14 estáticas e cartões opacos sem vazamento de fundo.",
        previewKind: "frames",
        action: { kind: "cosmetics", tab: "deco", label: "Combinar molduras" },
      },
    ],
  },
  {
    releaseId: "2026.12.28-call-names-effects-v1.0.49",
    version: "1.0.49",
    commitShort: "b49b8e5",
    folderTitle: "v1.0.49",
    badgeLabel: "Versão anterior",
    dateLabel: "28 de Dezembro de 2026",
    headline: "Nomes personalizados nos cartões da chamada & 5º lote de efeitos",
    summary:
      "Os cartões de voz e vídeo voltaram a exibir a fonte e o degradê personalizados de cada participante, junto com 120 novos efeitos animados no Ateliê.",
    bullets: [
      "Cartões da chamada preservam o degradê, efeito tipográfico e fonte personalizada do nome, mantendo o fundo apenas no rótulo externo.",
      "Indicadores de microfone/áudio agrupados à direita nos cartões e leitura completa de nomes longos ao passar o mouse.",
      "Quinto lote com +120 efeitos em Efeitos Discord (de Surfista Prateado e Galactus até Travessuras na Neve (Beijinho)), elevando o catálogo de 185 para 305 opções.",
    ],
    items: [
      {
        id: "wn-1049-names",
        badge: "Chamada",
        title: "Fontes e degradês personalizados visíveis na call",
        description:
          "Seu estilo tipográfico e cores customizadas aparecem com nitidez nos cartões de participantes durante chamadas de voz e transmissões.",
        previewKind: "nameplates",
        action: { kind: "cosmetics", tab: "name", label: "Personalizar estilo do nome" },
      },
      {
        id: "wn-1049-lot5",
        badge: "+120 Efeitos",
        title: "Quinto lote de efeitos temáticos e signos",
        description:
          "Incluiu Surfista Prateado, Galactus, Patos Boiando de Ahri e variações sazonais com carregamento sob sessão autenticada.",
        previewKind: "effects",
        action: { kind: "cosmetics", tab: "effect", label: "Ver efeitos no Ateliê" },
      },
    ],
  },
];

export const PATCH_NOTES_RELEASES: PatchNoteRelease[] = RAW_PATCH_NOTES.slice(0, MAX_PATCH_NOTE_VERSIONS);

export const WHATS_NEW_RELEASE = PATCH_NOTES_RELEASES[0];
