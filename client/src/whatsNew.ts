import type { StudioTab as CosmeticsTab } from "./CosmeticsStudio";
import type { UserCosmetics } from "./community";

export const APP_DISPLAY_VERSION = "1.0.43";
export const WHATS_NEW_STORAGE_KEY = "resenhacast:whats-new-seen";

export type WhatsNewAction =
  | { kind: "cosmetics"; tab: CosmeticsTab; openForge?: boolean; label: string }
  | { kind: "appearance"; tab?: "all" | "themes" | "glass" | "layout" | "type"; label: string };

export interface WhatsNewItem {
  id: string;
  badge: string;
  title: string;
  description: string;
  previewKind: "effects" | "frames" | "nameplates" | "forge" | "themes";
  action: WhatsNewAction;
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

export const WHATS_NEW_RELEASE = {
  releaseId: "2026.12.28-nitro-v2.1",
  dateLabel: "28 de Dezembro de 2026",
  headline: "Cosméticos saindo da borda, placas animadas & Oficina Visual",
  summary:
    "Refizemos os efeitos para abraçar as bordas fora do cartão sem apagar nem cobrir seu banner, afinamos molduras grossas, trouxemos temas de novos jogos e criamos uma oficina visual intuitiva.",
  items: [
    {
      id: "wn-effects",
      badge: "Destaque",
      title: "Efeitos saindo fora do cartão + Banner livre",
      description:
        "O Dragão da Tempestade, flores, chamas e buraco negro agora saltam para fora das bordas e cantos em brilho máximo — sem manchar nem tampar sua foto de banner ou textos.",
      previewKind: "effects",
      action: { kind: "cosmetics", tab: "effect", label: "Testar efeitos agora" },
    },
    {
      id: "wn-frames",
      badge: "Multijogos",
      title: "Novas molduras + traço afinado e seletor de cores",
      description:
        "Estreias inspiradas em Elden Ring, Hollow Knight, God of War, Minecraft, Valorant, Mecha e Persona — com adaptações para círculo, squircle e quadrado, mais versões afinadas sem excesso.",
      previewKind: "frames",
      action: { kind: "cosmetics", tab: "deco", label: "Testar aqui as molduras" },
    },
    {
      id: "wn-nameplates",
      badge: "Animado",
      title: "Placas de perfil animadas & catálogo sem poluição",
      description:
        "Buraco Negro na cidade neon, Covil do Dragão, Fogueira de Lothric e as novas placas agora ganham vida em movimento contínuo. Recolors foram organizados em variações ao clicar no tema.",
      previewKind: "nameplates",
      action: { kind: "cosmetics", tab: "nameplate", label: "Ver placas animadas" },
    },
    {
      id: "wn-forge",
      badge: "Novo UI",
      title: "Criador Visual de peças customizadas",
      description:
        "Esqueça dropdowns confusos: abra a oficina em qualquer aba, escolha desenhos por miniatura visual, teste paletas duplas e veja o resultado ao vivo no seu cartão.",
      previewKind: "forge",
      action: { kind: "cosmetics", tab: "deco", openForge: true, label: "Abrir criador visual" },
    },
    {
      id: "wn-themes",
      badge: "Aparência",
      title: "20 Temas, 13 Planos de Fundo & Controles da HUD",
      description:
        "Personalize barra lateral, destaque de canais, formato do compositor, opacidade do vidro e intensidade artística com prévia instantânea.",
      previewKind: "themes",
      action: { kind: "appearance", tab: "themes", label: "Personalizar aparência" },
    },
  ] satisfies WhatsNewItem[],
};
