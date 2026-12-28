import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type {
  NameStyleEffect,
  NameStyleFont,
  PresencePreference,
  PresenceStatus,
  ProfileSurface,
  UserCosmetics,
} from "./community";
import "./cosmetics.css";

export interface CosmeticItem {
  id: string;
  label: string;
  tag: string;
  c1: string;
  c2: string;
  motif: string;
  artUrl?: string;
}

export const AVATAR_DECOS: CosmeticItem[] = [
  { id: "souls-ember", label: "Fogueira Abissal", tag: "Dark Souls", c1: "#f59e0b", c2: "#78350f", motif: "ember", artUrl: "/cosmetics/deco-souls-ember.webp" },
  { id: "black-hole", label: "Horizonte de Eventos", tag: "Cósmico", c1: "#c084fc", c2: "#22d3ee", motif: "orbital", artUrl: "/cosmetics/deco-black-hole.webp" },
  { id: "hextech", label: "Núcleo Hextech", tag: "Hextech", c1: "#fbbf24", c2: "#22d3ee", motif: "crystal", artUrl: "/cosmetics/deco-hextech.webp" },
  { id: "star-guardian", label: "Guardiã Estelar", tag: "Mágico", c1: "#f472b6", c2: "#c084fc", motif: "halo", artUrl: "/cosmetics/deco-star-guardian.webp" },
  { id: "shadow-isles", label: "Ilhas das Sombras", tag: "Espectral", c1: "#34d399", c2: "#064e3b", motif: "ember", artUrl: "/cosmetics/deco-shadow-isles.webp" },
  { id: "noxus", label: "Trono Carmesim", tag: "RPG", c1: "#ef4444", c2: "#991b1b", motif: "crown", artUrl: "/cosmetics/deco-noxus.webp" },
  { id: "sakura", label: "Santuário Sakura", tag: "Sakura", c1: "#f9a8d4", c2: "#f43f5e", motif: "botanical", artUrl: "/cosmetics/deco-sakura.webp" },
  { id: "sakura-void", label: "Sakura Abissal", tag: "Sakura", c1: "#c084fc", c2: "#38bdf8", motif: "botanical", artUrl: "/cosmetics/deco-sakura-void.webp" },
  { id: "cyber", label: "Netrunner HUD", tag: "Cyberpunk", c1: "#22d3ee", c2: "#818cf8", motif: "cyber", artUrl: "/cosmetics/deco-cyber.webp" },
  { id: "crimson-cyber", label: "Katana Escarlate", tag: "Cyberpunk", c1: "#f43f5e", c2: "#fbbf24", motif: "cyber", artUrl: "/cosmetics/deco-crimson-cyber.webp" },
  { id: "inferno", label: "Dragão Infernal", tag: "Dragão", c1: "#fb923c", c2: "#ef4444", motif: "ember", artUrl: "/cosmetics/deco-inferno.webp" },
  { id: "blue-fire", label: "Fogo Espectral", tag: "Chama", c1: "#38bdf8", c2: "#6366f1", motif: "ember", artUrl: "/cosmetics/deco-blue-fire.webp" },
  { id: "celestial", label: "Astrolábio Real", tag: "Celestial", c1: "#fde047", c2: "#a855f7", motif: "halo", artUrl: "/cosmetics/deco-celestial.webp" },
  { id: "arcane", label: "Runas Arcanas", tag: "Arcano", c1: "#c084fc", c2: "#f59e0b", motif: "crystal", artUrl: "/cosmetics/deco-arcane.webp" },
  { id: "emerald-arcane", label: "Mana Esmeralda", tag: "Arcano", c1: "#34d399", c2: "#22d3ee", motif: "crystal", artUrl: "/cosmetics/deco-emerald-arcane.webp" },
  { id: "kitsune", label: "Espírito Kitsune", tag: "Kitsune", c1: "#f43f5e", c2: "#fde047", motif: "botanical", artUrl: "/cosmetics/deco-kitsune.webp" },
  { id: "gold-kitsune", label: "Kitsune Dourada", tag: "Kitsune", c1: "#fbbf24", c2: "#f97316", motif: "crown", artUrl: "/cosmetics/deco-gold-kitsune.webp" },
  { id: "frost", label: "Cristal Glacial", tag: "Glacial", c1: "#7dd3fc", c2: "#e0f2fe", motif: "crystal", artUrl: "/cosmetics/deco-frost.webp" },
  { id: "rose-crystal", label: "Quartzo Rosa", tag: "Cristal", c1: "#f472b6", c2: "#e879f9", motif: "crystal", artUrl: "/cosmetics/deco-rose-crystal.webp" },
  { id: "arcade", label: "Arcade 8-Bit", tag: "8-Bit", c1: "#f472b6", c2: "#22d3ee", motif: "glitch", artUrl: "/cosmetics/deco-arcade.webp" },
  { id: "plasma", label: "Orbe de Plasma", tag: "Energia", c1: "#a855f7", c2: "#ec4899", motif: "orbital" },
  { id: "aurora", label: "Coroa Aurora", tag: "Boreal", c1: "#22d38a", c2: "#38bdf8", motif: "halo" },
  { id: "crimson-thorn", label: "Espinhos Rubros", tag: "Trevas", c1: "#ef4444", c2: "#f97316", motif: "ember" },
  { id: "void-halo", label: "Eclipse do Vazio", tag: "Cósmico", c1: "#c084fc", c2: "#312e81", motif: "halo" },
  { id: "golden-laurel", label: "Louros Dourados", tag: "Realeza", c1: "#fbbf24", c2: "#f59e0b", motif: "crown" },
  { id: "toxic-hazard", label: "Reator Tóxico", tag: "Neon", c1: "#39ff14", c2: "#10b981", motif: "cyber" },
];

export const PROFILE_EFFECTS: CosmeticItem[] = [
  { id: "black-hole-vortex", label: "Buraco Negro Vivo", tag: "Cósmico", c1: "#c084fc", c2: "#22d3ee", motif: "orbital", artUrl: "/cosmetics/fx-black-hole.webp" },
  { id: "dragon-storm", label: "Dragão da Tempestade", tag: "Animado", c1: "#a855f7", c2: "#22d3ee", motif: "cyber", artUrl: "/cosmetics/fx-dragon-storm.webp" },
  { id: "souls-ash", label: "Cinzas da Fogueira", tag: "Dark Souls", c1: "#f59e0b", c2: "#fb923c", motif: "embers", artUrl: "/cosmetics/fx-souls-ash.webp" },
  { id: "hextech-surge", label: "Runas Hextech", tag: "Hextech", c1: "#fbbf24", c2: "#22d3ee", motif: "sigil", artUrl: "/cosmetics/fx-hextech.webp" },
  { id: "sakura-petals", label: "Cerejeiras em Flor", tag: "Animado", c1: "#f9a8d4", c2: "#ec4899", motif: "petals", artUrl: "/cosmetics/fx-sakura.webp" },
  { id: "abyssal-blossom", label: "Sakura Estelar", tag: "Animado", c1: "#a78bfa", c2: "#38bdf8", motif: "petals", artUrl: "/cosmetics/fx-abyssal-blossom.webp" },
  { id: "crimson-petals", label: "Pétalas Carmesim", tag: "Animado", c1: "#fb7185", c2: "#f59e0b", motif: "petals", artUrl: "/cosmetics/fx-crimson-petals.webp" },
  { id: "cyber-scan", label: "Dragão Holográfico", tag: "Animado", c1: "#22d3ee", c2: "#818cf8", motif: "cyber", artUrl: "/cosmetics/fx-cyber.webp" },
  { id: "toxic-cyber", label: "Dragão Tóxico", tag: "Animado", c1: "#39ff14", c2: "#14b8a6", motif: "cyber", artUrl: "/cosmetics/fx-toxic-cyber.webp" },
  { id: "crimson-cyber-fx", label: "Samurai Netrunner", tag: "Animado", c1: "#f43f5e", c2: "#fbbf24", motif: "cyber", artUrl: "/cosmetics/fx-crimson-cyber.webp" },
  { id: "flame-embers", label: "Tempestade de Brasas", tag: "Partículas", c1: "#fb923c", c2: "#ef4444", motif: "embers" },
  { id: "kitsune-wisps", label: "Chamas Kitsune", tag: "Partículas", c1: "#f43f5e", c2: "#38bdf8", motif: "embers" },
  { id: "stardust", label: "Supernova Estelar", tag: "Partículas", c1: "#fde047", c2: "#a855f7", motif: "stars" },
  { id: "arcane-sigil", label: "Selo Arcano Vivo", tag: "Arcano", c1: "#c084fc", c2: "#fbbf24", motif: "sigil" },
  { id: "frost-drift", label: "Nevasca Cristalina", tag: "Glacial", c1: "#e0f2fe", c2: "#38bdf8", motif: "frost" },
  { id: "aurora-mist", label: "Véu Aurora Boreal", tag: "Boreal", c1: "#22d38a", c2: "#38bdf8", motif: "ribbons" },
  { id: "electric-arc", label: "Aura Voltaica", tag: "Energia", c1: "#38bdf8", c2: "#e879f9", motif: "bolts" },
  { id: "pixel-rush", label: "Chuva Pixel 8-Bit", tag: "Arcade", c1: "#f472b6", c2: "#fde047", motif: "pixel" },
];

export const NAMEPLATES: CosmeticItem[] = [
  { id: "souls-bonfire", label: "Fogueira de Lothric", tag: "Dark Souls", c1: "#451a03", c2: "#f59e0b", motif: "embers", artUrl: "/cosmetics/plate-souls-bonfire.webp" },
  { id: "black-hole-horizon", label: "Horizonte Singular", tag: "Cósmico", c1: "#1e1b4b", c2: "#c084fc", motif: "aurora", artUrl: "/cosmetics/plate-black-hole.webp" },
  { id: "hextech-vault", label: "Forja Hextech", tag: "Hextech", c1: "#0c4a6e", c2: "#fbbf24", motif: "circuit", artUrl: "/cosmetics/plate-hextech.webp" },
  { id: "star-guardian-sky", label: "Firmamento Estelar", tag: "Mágico", c1: "#4a044e", c2: "#f472b6", motif: "stars", artUrl: "/cosmetics/plate-star-guardian.webp" },
  { id: "shadow-isles-mist", label: "Névoa das Sombras", tag: "Espectral", c1: "#022c22", c2: "#34d399", motif: "embers", artUrl: "/cosmetics/plate-shadow-isles.webp" },
  { id: "sakura-mist", label: "Santuário Sakura", tag: "Sakura", c1: "#831843", c2: "#f472b6", motif: "blossom", artUrl: "/cosmetics/plate-sakura.webp" },
  { id: "sakura-void-plate", label: "Sakura Noturna", tag: "Sakura", c1: "#312e81", c2: "#c084fc", motif: "blossom", artUrl: "/cosmetics/plate-sakura-void.webp" },
  { id: "kitsune-shrine", label: "Festival Kitsune", tag: "Kitsune", c1: "#7f1d1d", c2: "#fbbf24", motif: "blossom", artUrl: "/cosmetics/plate-kitsune-shrine.webp" },
  { id: "cyber-rain", label: "Tokyo Neon Cyber", tag: "Cyberpunk", c1: "#0f172a", c2: "#22d3ee", motif: "circuit", artUrl: "/cosmetics/plate-cyberpunk.webp" },
  { id: "emerald-cyber", label: "Shibuya Matrix", tag: "Cyberpunk", c1: "#064e3b", c2: "#34d399", motif: "circuit", artUrl: "/cosmetics/plate-emerald-cyber.webp" },
  { id: "crimson-cyber-plate", label: "Arasaka Carmesim", tag: "Cyberpunk", c1: "#4c0519", c2: "#f43f5e", motif: "circuit", artUrl: "/cosmetics/plate-crimson-cyber.webp" },
  { id: "magma-core", label: "Covil do Dragão", tag: "Dragão", c1: "#7f1d1d", c2: "#f97316", motif: "embers", artUrl: "/cosmetics/plate-magma.webp" },
  { id: "blue-fire-plate", label: "Chama Espectral", tag: "Chama", c1: "#0c4a6e", c2: "#38bdf8", motif: "embers", artUrl: "/cosmetics/plate-blue-fire.webp" },
  { id: "violet-nebula", label: "Horizonte Supernova", tag: "Cósmico", c1: "#2e1065", c2: "#c084fc", motif: "aurora", artUrl: "/cosmetics/plate-galaxy.webp" },
  { id: "frost-glass", label: "Glaciar Boreal", tag: "Glacial", c1: "#0c4a6e", c2: "#7dd3fc", motif: "stars", artUrl: "/cosmetics/plate-frost-aurora.webp" },
  { id: "golden-supernova", label: "Nébula Dourada", tag: "Cósmico", c1: "#451a03", c2: "#fbbf24", motif: "stars", artUrl: "/cosmetics/plate-golden-supernova.webp" },
  { id: "synth-horizon", label: "Outrun Synthwave", tag: "Synthwave", c1: "#4c1d95", c2: "#f43f5e", motif: "waves", artUrl: "/cosmetics/plate-vaporwave.webp" },
  { id: "emerald-grid", label: "Grade Esmeralda", tag: "Vetor", c1: "#064e3b", c2: "#22d38a", motif: "grid" },
  { id: "midnight-stars", label: "Meia-Noite Estelar", tag: "Vetor", c1: "#1e1b4b", c2: "#60a5fa", motif: "stars" },
  { id: "toxic-pulse", label: "Pulso Tóxico", tag: "Vetor", c1: "#052e16", c2: "#39ff14", motif: "circuit" },
  { id: "royal-velvet", label: "Veludo Imperial", tag: "Vetor", c1: "#451a03", c2: "#f59e0b", motif: "prism" },
  { id: "gold-circuit", label: "Circuito Dourado", tag: "Vetor", c1: "#422006", c2: "#fbbf24", motif: "circuit" },
];

export const NAME_FONT_OPTIONS: { id: NameStyleFont; label: string; sample: string }[] = [
  { id: "default", label: "Padrão", sample: "Abc" },
  { id: "pixel", label: "Pixel 8-bit", sample: "Abc" },
  { id: "cyber", label: "Cyberpunk", sample: "Abc" },
  { id: "serif", label: "Realeza", sample: "Abc" },
  { id: "gothic", label: "Épico RPG", sample: "Abc" },
  { id: "bubble", label: "Chibi Pop", sample: "Abc" },
  { id: "marker", label: "Grafite", sample: "Abc" },
  { id: "comic", label: "Shonen HQ", sample: "Abc" },
  { id: "stencil", label: "Tático", sample: "Abc" },
  { id: "cursive", label: "Assinatura", sample: "Abc" },
  { id: "glitch", label: "Corrompido", sample: "Abc" },
  { id: "mono", label: "Terminal", sample: "Abc" },
];

export const NAME_EFFECT_OPTIONS: { id: NameStyleEffect; label: string }[] = [
  { id: "solid", label: "Sólido" },
  { id: "gradient", label: "Gradiente" },
  { id: "neon", label: "Neon Duplo" },
  { id: "holo", label: "Holográfico" },
  { id: "gold", label: "Ouro Real" },
  { id: "fire", label: "Fogo Vivo" },
  { id: "ice", label: "Gelo Glacial" },
  { id: "chrome", label: "Cromo Y2K" },
  { id: "prism", label: "Prisma" },
  { id: "toon", label: "Toon 3D" },
  { id: "emboss", label: "Arcade 3D" },
  { id: "pop", label: "Pop" },
  { id: "gummy", label: "Gelatina" },
  { id: "glitch", label: "Glitch RGB" },
];

export const PROFILE_SURFACE_OPTIONS: { id: ProfileSurface; label: string; desc: string }[] = [
  { id: "dark", label: "Escuro", desc: "Superfície clássica escura" },
  { id: "tinted", label: "Vibrante", desc: "Cartão inteiro colorido" },
  { id: "light", label: "Platina", desc: "Claro de alto contraste" },
];

export const FORGE_DECO_MOTIFS = [
  { id: "orbital", label: "Orbital Duplo" },
  { id: "botanical", label: "Coroa Floral" },
  { id: "cyber", label: "HUD Tático" },
  { id: "crystal", label: "Cristal Arcano" },
  { id: "ember", label: "Chamas Flamejantes" },
  { id: "halo", label: "Auréola Celestial" },
  { id: "crown", label: "Coroa Imperial" },
  { id: "glitch", label: "Glitch Arcade" },
] as const;

export const FORGE_EFFECT_MOTIFS = [
  { id: "petals", label: "Chuva de Pétalas" },
  { id: "embers", label: "Brasas Flamejantes" },
  { id: "stars", label: "Supernova Estelar" },
  { id: "cyber", label: "Cyber Chuva + Raios" },
  { id: "sigil", label: "Selo Arcano Giratório" },
  { id: "ribbons", label: "Aurora Boreal" },
  { id: "bolts", label: "Raios Elétricos" },
  { id: "frost", label: "Neve Cristalina" },
  { id: "pixel", label: "Pixel Rush" },
] as const;

export const FORGE_NAMEPLATE_MOTIFS = [
  { id: "waves", label: "Ondas" },
  { id: "grid", label: "Grade" },
  { id: "blossom", label: "Pétalas" },
  { id: "embers", label: "Chamas" },
  { id: "stars", label: "Cosmos" },
  { id: "circuit", label: "Circuito" },
  { id: "aurora", label: "Aurora" },
  { id: "prism", label: "Prisma" },
] as const;

export const FORGE_PALETTES: { name: string; c1: string; c2: string }[] = [
  { name: "Sakura Bloom", c1: "#f9a8d4", c2: "#f43f5e" },
  { name: "Cyber Cyan", c1: "#22d3ee", c2: "#6366f1" },
  { name: "Brasa Solar", c1: "#fb923c", c2: "#ef4444" },
  { name: "Toxic Neon", c1: "#39ff14", c2: "#14b8a6" },
  { name: "Royal Gold", c1: "#fbbf24", c2: "#b45309" },
  { name: "Nebula Rosa", c1: "#c084fc", c2: "#ec4899" },
  { name: "Gelo Ártico", c1: "#e0f2fe", c2: "#0284c7" },
  { name: "Crimson Void", c1: "#f43f5e", c2: "#4c1d95" },
];

export interface CosmeticBundle {
  id: string;
  title: string;
  subtitle: string;
  profile_color: string;
  banner: string;
  cosmetics: UserCosmetics;
}

export const COSMETIC_BUNDLES: CosmeticBundle[] = [
  {
    id: "bundle-souls",
    title: "Senhor das Cinzas",
    subtitle: "Fogueira Abissal + Cinzas Vivas + Lothric",
    profile_color: "#f59e0b",
    banner: "preset:sunset",
    cosmetics: {
      avatar_deco: "souls-ember",
      profile_effect: "souls-ash",
      nameplate: "souls-bonfire",
      name_font: "gothic",
      name_effect: "gold",
      name_color_a: "#fde68a",
      name_color_b: "#d97706",
      profile_color_b: "#78350f",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-blackhole",
    title: "Horizonte de Eventos",
    subtitle: "Buraco Negro Vivo + Disco Cósmico + Singularidade",
    profile_color: "#c084fc",
    banner: "preset:violet",
    cosmetics: {
      avatar_deco: "black-hole",
      profile_effect: "black-hole-vortex",
      nameplate: "black-hole-horizon",
      name_font: "cyber",
      name_effect: "holo",
      name_color_a: "#e9d5ff",
      name_color_b: "#22d3ee",
      profile_color_b: "#1e1b4b",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-dragon-storm",
    title: "Dragão da Tempestade",
    subtitle: "Dragão + Raios de Plasma + Tokyo Neon",
    profile_color: "#a855f7",
    banner: "preset:aurora",
    cosmetics: {
      avatar_deco: "cyber",
      profile_effect: "dragon-storm",
      nameplate: "cyber-rain",
      name_font: "cyber",
      name_effect: "neon",
      name_color_a: "#67e8f9",
      name_color_b: "#c084fc",
      profile_color_b: "#312e81",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-hextech",
    title: "Artesão Hextech",
    subtitle: "Núcleo Piltover + Runas Arcanas + Ouro Real",
    profile_color: "#fbbf24",
    banner: "preset:aurora",
    cosmetics: {
      avatar_deco: "hextech",
      profile_effect: "hextech-surge",
      nameplate: "hextech-vault",
      name_font: "serif",
      name_effect: "gold",
      name_color_a: "#fef08a",
      name_color_b: "#22d3ee",
      profile_color_b: "#0e7490",
      profile_surface: "tinted",
    },
  },
  {
    id: "bundle-star-guardian",
    title: "Guardiã Estelar",
    subtitle: "Coroa Estelar + Chuva Cósmica + Prisma",
    profile_color: "#f472b6",
    banner: "preset:violet",
    cosmetics: {
      avatar_deco: "star-guardian",
      profile_effect: "stardust",
      nameplate: "star-guardian-sky",
      name_font: "bubble",
      name_effect: "prism",
      name_color_a: "#fbcfe8",
      name_color_b: "#a855f7",
      profile_color_b: "#9333ea",
      profile_surface: "tinted",
    },
  },
  {
    id: "bundle-shadow-isles",
    title: "Ilhas das Sombras",
    subtitle: "Chama Espectral + Névoa Verde + Runa Gótica",
    profile_color: "#34d399",
    banner: "preset:toxic",
    cosmetics: {
      avatar_deco: "shadow-isles",
      profile_effect: "kitsune-wisps",
      nameplate: "shadow-isles-mist",
      name_font: "gothic",
      name_effect: "neon",
      name_color_a: "#a7f3d0",
      name_color_b: "#10b981",
      profile_color_b: "#064e3b",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-sakura",
    title: "Kasane Sakura",
    subtitle: "Cerejeiras Animadas + Santuário Floral + Brilho",
    profile_color: "#f472b6",
    banner: "preset:violet",
    cosmetics: {
      avatar_deco: "sakura",
      profile_effect: "sakura-petals",
      nameplate: "sakura-mist",
      name_font: "bubble",
      name_effect: "gradient",
      name_color_a: "#fbcfe8",
      name_color_b: "#f43f5e",
      profile_color_b: "#a855f7",
      profile_surface: "tinted",
    },
  },
  {
    id: "bundle-cyber",
    title: "Netrunner Dragão",
    subtitle: "Dragão Holográfico + Tokyo Neon + HUD Cibernético",
    profile_color: "#22d3ee",
    banner: "preset:aurora",
    cosmetics: {
      avatar_deco: "cyber",
      profile_effect: "cyber-scan",
      nameplate: "cyber-rain",
      name_font: "cyber",
      name_effect: "holo",
      name_color_a: "#67e8f9",
      name_color_b: "#818cf8",
      profile_color_b: "#6366f1",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-brasa",
    title: "Fúria de Brasa",
    subtitle: "Dragão Infernal + Brasas Vivas + Fogo Shonen",
    profile_color: "#ef4444",
    banner: "preset:crimson",
    cosmetics: {
      avatar_deco: "inferno",
      profile_effect: "flame-embers",
      nameplate: "magma-core",
      name_font: "comic",
      name_effect: "fire",
      name_color_a: "#fde047",
      name_color_b: "#ef4444",
      profile_color_b: "#f97316",
      profile_surface: "tinted",
    },
  },
  {
    id: "bundle-blue-dragon",
    title: "Dragão Espectral",
    subtitle: "Chamas Azuis + Aura Voltaica + Gelo Cristalino",
    profile_color: "#38bdf8",
    banner: "preset:aurora",
    cosmetics: {
      avatar_deco: "blue-fire",
      profile_effect: "electric-arc",
      nameplate: "blue-fire-plate",
      name_font: "stencil",
      name_effect: "ice",
      name_color_a: "#e0f2fe",
      name_color_b: "#38bdf8",
      profile_color_b: "#312e81",
      profile_surface: "tinted",
    },
  },
  {
    id: "bundle-kitsune",
    title: "Festival Kitsune",
    subtitle: "Máscara Espiritual + Pétalas Carmesim + Ouro",
    profile_color: "#fbbf24",
    banner: "preset:sunset",
    cosmetics: {
      avatar_deco: "kitsune",
      profile_effect: "crimson-petals",
      nameplate: "kitsune-shrine",
      name_font: "gothic",
      name_effect: "gold",
      name_color_a: "#fde68a",
      name_color_b: "#f43f5e",
      profile_color_b: "#b91c1c",
      profile_surface: "tinted",
    },
  },
  {
    id: "bundle-frost",
    title: "Glacial Aurora",
    subtitle: "Cristais de Gelo + Nevasca + Glaciar Boreal",
    profile_color: "#7dd3fc",
    banner: "preset:aurora",
    cosmetics: {
      avatar_deco: "frost",
      profile_effect: "frost-drift",
      nameplate: "frost-glass",
      name_font: "serif",
      name_effect: "ice",
      name_color_a: "#f0f9ff",
      name_color_b: "#38bdf8",
      profile_color_b: "#0ea5e9",
      profile_surface: "tinted",
    },
  },
  {
    id: "bundle-arcane",
    title: "Arquimago Cósmico",
    subtitle: "Runas Arcanas + Selo Mágico + Nébula Violeta",
    profile_color: "#a855f7",
    banner: "preset:violet",
    cosmetics: {
      avatar_deco: "arcane",
      profile_effect: "arcane-sigil",
      nameplate: "violet-nebula",
      name_font: "gothic",
      name_effect: "neon",
      name_color_a: "#e879f9",
      name_color_b: "#fbbf24",
      profile_color_b: "#6366f1",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-platinum",
    title: "Eclipse Platinado",
    subtitle: "Astrolábio Dourado + Cartão Claro + Cromo Y2K",
    profile_color: "#94a3b8",
    banner: "preset:obsidian",
    cosmetics: {
      avatar_deco: "celestial",
      profile_effect: "stardust",
      nameplate: "golden-supernova",
      name_font: "serif",
      name_effect: "chrome",
      name_color_a: "#e2e8f0",
      name_color_b: "#94a3b8",
      profile_color_b: "#475569",
      profile_surface: "light",
    },
  },
  {
    id: "bundle-toxic",
    title: "Toxic Arcade",
    subtitle: "Pixel 8-Bit + Dragão Tóxico + Glitch RGB",
    profile_color: "#39ff14",
    banner: "preset:toxic",
    cosmetics: {
      avatar_deco: "arcade",
      profile_effect: "toxic-cyber",
      nameplate: "emerald-cyber",
      name_font: "pixel",
      name_effect: "glitch",
      name_color_a: "#4ade80",
      name_color_b: "#22d3ee",
      profile_color_b: "#10b981",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-sakura-void",
    title: "Sakura Estelar",
    subtitle: "Cerejeira Violeta + Chuva Astral + Synthwave",
    profile_color: "#c084fc",
    banner: "preset:violet",
    cosmetics: {
      avatar_deco: "sakura-void",
      profile_effect: "abyssal-blossom",
      nameplate: "sakura-void-plate",
      name_font: "cursive",
      name_effect: "prism",
      name_color_a: "#e9d5ff",
      name_color_b: "#67e8f9",
      profile_color_b: "#38bdf8",
      profile_surface: "tinted",
    },
  },
];

export function resolveForgeOrCatalog(
  value: string | undefined,
  catalog: CosmeticItem[],
  fallbackMotif: string,
): { motif: string; c1: string; c2: string; artUrl?: string } | null {
  if (!value) return null;
  if (value.startsWith("forge:")) {
    const [, motif, c1, c2] = value.split(":");
    if (motif && /^#[0-9a-f]{6}$/i.test(c1 || "") && /^#[0-9a-f]{6}$/i.test(c2 || "")) {
      return { motif, c1, c2 };
    }
    return { motif: fallbackMotif, c1: "#38bdf8", c2: "#a855f7" };
  }
  const found = catalog.find((item) => item.id === value);
  if (!found) return null;
  return { motif: found.motif, c1: found.c1, c2: found.c2, artUrl: found.artUrl };
}

export function forgeRandomCosmetics(seed?: number): {
  cosmetics: UserCosmetics;
  profile_color: string;
} {
  const rand = seed === undefined ? Math.random : (() => {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  })();
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
  const pal = pick(FORGE_PALETTES);
  // Blend curated artwork collections with forged procedural combos
  const preferArt = rand() < 0.72;
  const deco = preferArt ? pick(AVATAR_DECOS).id : `forge:${pick(FORGE_DECO_MOTIFS).id}:${pal.c1}:${pal.c2}`;
  const fx = preferArt ? pick(PROFILE_EFFECTS).id : `forge:${pick(FORGE_EFFECT_MOTIFS).id}:${pal.c1}:${pal.c2}`;
  const np = preferArt ? pick(NAMEPLATES).id : `forge:${pick(FORGE_NAMEPLATE_MOTIFS).id}:${pal.c2}:${pal.c1}`;
  const font = pick(NAME_FONT_OPTIONS).id;
  const effect = pick(["gradient", "neon", "holo", "gold", "fire", "ice", "toon", "prism", "glitch", "emboss"] as NameStyleEffect[]);
  const surface = pick(["dark", "tinted", "dark"] as ProfileSurface[]);
  return {
    profile_color: pal.c1,
    cosmetics: {
      avatar_deco: deco,
      profile_effect: fx,
      nameplate: np,
      name_font: font,
      name_effect: effect,
      name_color_a: pal.c1,
      name_color_b: pal.c2,
      profile_color_b: pal.c2,
      profile_surface: surface,
    },
  };
}

export function describeCosmeticToken(value: string | undefined, catalog: CosmeticItem[]): string {
  if (!value) return "Nenhum";
  if (value.startsWith("forge:")) {
    const [, motif] = value.split(":");
    return `Forjado (${motif})`;
  }
  return catalog.find((c) => c.id === value)?.label || value;
}

export type AvatarDecoShape = "circle" | "rounded" | "square";

function readDomAvatarShape(): AvatarDecoShape {
  if (typeof document === "undefined") return "circle";
  const attr = document.documentElement.dataset.uiAvatarShape;
  if (attr === "rounded" || attr === "square") return attr;
  const radius = getComputedStyle(document.documentElement).getPropertyValue("--ui-avatar-radius").trim();
  if (radius.startsWith("2")) return "rounded";
  if (radius === "3px" || radius === "4px" || radius === "6px") return "square";
  return "circle";
}

function useAvatarShape(): AvatarDecoShape {
  const [shape, setShape] = useState<AvatarDecoShape>(readDomAvatarShape);
  useEffect(() => {
    const sync = () => setShape(readDomAvatarShape());
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-ui-avatar-shape", "style"] });
    return () => obs.disconnect();
  }, []);
  return shape;
}

function resolveShapedArtUrl(artUrl: string, shape: AvatarDecoShape): string {
  if (shape === "rounded") return artUrl.replace(/\.webp$/i, "-sq.webp");
  if (shape === "square") return artUrl.replace(/\.webp$/i, "-box.webp");
  return artUrl;
}

export function renderAvatarDecorationLayer(value?: string, shape: AvatarDecoShape = "circle"): ReactNode {
  const resolved = resolveForgeOrCatalog(value, AVATAR_DECOS, "orbital");
  if (!resolved) return null;
  if (resolved.artUrl) {
    const shapedSrc = resolveShapedArtUrl(resolved.artUrl, shape);
    return (
      <>
        <img
          src={shapedSrc}
          className={`rc-avatar-deco-img is-${shape}`}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
        {shape === "circle" && (
          <svg className="rc-avatar-deco is-circle" viewBox="0 0 100 100" aria-hidden="true">
            <g className="rc-deco-spin" opacity="0.65">
              <circle cx="14" cy="18" r="1.4" fill="#fff" />
              <circle cx="88" cy="30" r="1.7" fill={resolved.c1} />
              <circle cx="24" cy="84" r="1.3" fill={resolved.c2} />
              <circle cx="78" cy="82" r="1.2" fill="#fff" />
            </g>
          </svg>
        )}
      </>
    );
  }
  const { motif, c1, c2 } = resolved;
  const uid = `${motif}-${shape}-${c1.slice(1, 5)}-${c2.slice(1, 5)}`;
  const isBox = shape !== "circle";
  const boxRx = shape === "square" ? 6 : 22;

  const FramePerimeter = ({
    r = 41,
    stroke,
    strokeWidth = 2.8,
    opacity = 1,
    dash,
  }: { r?: number; stroke: string; strokeWidth?: number; opacity?: number; dash?: string }) =>
    isBox ? (
      <rect
        x={50 - r}
        y={50 - r}
        width={r * 2}
        height={r * 2}
        rx={Math.max(4, Math.round((boxRx * r) / 42))}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
        opacity={opacity}
      />
    ) : (
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
        opacity={opacity}
      />
    );

  return (
    <svg className={`rc-avatar-deco is-${shape}`} viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id={`grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={c1} />
          <stop offset="100%" stopColor={c2} />
        </linearGradient>
      </defs>

      {motif === "botanical" && (
        <g>
          <FramePerimeter r={41} stroke={`url(#grad-${uid})`} strokeWidth={2.8} opacity={0.92} />
          <FramePerimeter r={44} stroke={c1} strokeWidth={1} opacity={0.6} dash="3 5" />
          <g className={isBox ? "rc-deco-pulse" : "rc-deco-spin"} opacity="0.96">
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <g key={deg} transform={`rotate(${deg} 50 50)`}>
                <ellipse cx="50" cy="8" rx="4.6" ry="2.7" fill={deg % 90 === 0 ? c1 : c2} opacity="0.95" />
                <circle cx="50" cy="8" r="1.2" fill="#fff" />
              </g>
            ))}
          </g>
        </g>
      )}

      {motif === "cyber" && (
        <g>
          <g className={isBox ? "rc-deco-pulse" : "rc-deco-spin"}>
            <FramePerimeter r={42} stroke={c1} strokeWidth={2.4} opacity={0.95} dash="16 6 4 6" />
          </g>
          <g className={isBox ? undefined : "rc-deco-spin-rev"}>
            <FramePerimeter r={46} stroke={c2} strokeWidth={1.6} opacity={0.9} dash="8 10" />
          </g>
          <path d="M14 25 L14 12 L27 12 M86 25 L86 12 L73 12 M14 75 L14 88 L27 88 M86 75 L86 88 L73 88" fill="none" stroke={c1} strokeWidth="2.8" strokeLinecap="round" />
        </g>
      )}

      {motif === "glitch" && (
        <g>
          <rect x="7" y="7" width="86" height="86" rx={shape === "square" ? 6 : shape === "rounded" ? 24 : 38} fill="none" stroke={c1} strokeWidth="2.5" strokeDasharray="12 5" />
          <rect x="10" y="10" width="80" height="80" rx={shape === "square" ? 5 : shape === "rounded" ? 22 : 36} fill="none" stroke={c2} strokeWidth="1.8" strokeDasharray="5 9" />
          <path d="M12 20 h7 v7 h-7 z M80 12 h7 v7 h-7 z M8 64 h6 v6 h-6 z M85 56 h6 v6 h-6 z" fill={c1} className="rc-deco-pulse" />
        </g>
      )}

      {motif === "orbital" && (
        <g>
          <FramePerimeter r={40} stroke={`url(#grad-${uid})`} strokeWidth={2.8} />
          <g className={isBox ? "rc-deco-pulse" : "rc-deco-spin"}>
            <ellipse cx="50" cy="50" rx="46" ry="20" fill="none" stroke={c1} strokeWidth="2" opacity="0.88" transform="rotate(-24 50 50)" />
            <ellipse cx="50" cy="50" rx="46" ry="18" fill="none" stroke={c2} strokeWidth="1.5" opacity="0.76" transform="rotate(34 50 50)" />
            <circle cx="14" cy="34" r="3.4" fill="#fff" stroke={c1} strokeWidth="1.6" />
            <circle cx="85" cy="64" r="3.0" fill={c2} />
          </g>
        </g>
      )}

      {motif === "halo" && (
        <g>
          <FramePerimeter r={41} stroke={`url(#grad-${uid})`} strokeWidth={3.2} />
          <ellipse cx="50" cy="11" rx="26" ry="6" fill="none" stroke={c1} strokeWidth="2.8" />
          <ellipse cx="50" cy="11" rx="26" ry="6" fill="none" stroke="#fff" strokeWidth="1" opacity="0.75" />
        </g>
      )}

      {motif === "ember" && (
        <g>
          <FramePerimeter r={40} stroke={`url(#grad-${uid})`} strokeWidth={3.0} />
          <g className="rc-deco-pulse">
            {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((deg) => (
              <polygon key={deg} points="50,2 55,14 45,14" fill={deg % 72 === 0 ? c1 : c2} transform={`rotate(${deg} 50 50)`} />
            ))}
          </g>
        </g>
      )}

      {motif === "crown" && (
        <g>
          <FramePerimeter r={40} stroke={`url(#grad-${uid})`} strokeWidth={3.0} />
          <path d="M30 16 L35 5 L44 13 L50 3 L56 13 L65 5 L70 16 Z" fill={c1} stroke={c2} strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="50" cy="3" r="2.2" fill="#fff" />
        </g>
      )}

      {motif === "crystal" && (
        <g>
          {isBox ? (
            <FramePerimeter r={42} stroke={`url(#grad-${uid})`} strokeWidth={2.8} />
          ) : (
            <polygon points="50,4 90,27 90,73 50,96 10,73 10,27" fill="none" stroke={`url(#grad-${uid})`} strokeWidth="2.6" />
          )}
          <g className={isBox ? "rc-deco-pulse" : "rc-deco-spin-rev"}>
            <FramePerimeter r={45} stroke={c1} strokeWidth={1.5} dash="8 5" />
          </g>
          <polygon points="50,2 54,10 50,18 46,10" fill="#fff" />
        </g>
      )}
    </svg>
  );
}

/* ---------- Avatar + Moldura Adaptativa + Proteção + Presença ---------- */
export function AvatarWithCosmetics({
  avatar,
  name,
  size = 36,
  cosmetics,
  presenceStatus,
  showPresence = false,
  dotCutout,
  className = "",
  speaking = false,
}: {
  avatar: string;
  name: string;
  size?: number;
  cosmetics?: UserCosmetics | null;
  presenceStatus?: PresenceStatus | PresencePreference;
  showPresence?: boolean;
  dotCutout?: string;
  className?: string;
  speaking?: boolean;
}) {
  const shape = useAvatarShape();
  const deco = cosmetics?.avatar_deco;
  const normalizedPresence: PresenceStatus =
    presenceStatus === "idle" || presenceStatus === "dnd"
      ? presenceStatus
      : presenceStatus === "online"
        ? "online"
        : "offline";

  const dotSize = Math.max(8, Math.round(size * 0.3));
  const isImageSrc = Boolean(
    avatar && (avatar.startsWith("data:") || avatar.startsWith("https://") || avatar.startsWith("http://") || /^\/[^/]/.test(avatar)),
  );
  const initial = (!isImageSrc && avatar ? avatar : (name || "?").trim().charAt(0).toUpperCase()) || "?";

  return (
    <span
      className={`rc-avatar-wrap ${speaking ? "speak-ring" : ""} ${className}`}
      style={{ width: size, height: size, ...(dotCutout ? { "--rc-dot-cutout": dotCutout } as CSSProperties : {}) }}
    >
      {isImageSrc ? (
        <img
          src={avatar}
          alt=""
          className="av-img"
          style={{ width: size, height: size }}
          loading="lazy"
        />
      ) : (
        <span
          className="av-fallback"
          style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.4)) }}
          aria-hidden="true"
        >
          {initial}
        </span>
      )}
      {deco && renderAvatarDecorationLayer(deco, shape)}
      {showPresence && (
        <span className="rc-avatar-presence-pin">
          <PresenceDot status={normalizedPresence} size={dotSize} />
        </span>
      )}
    </span>
  );
}

/* ---------- Discord-Accurate 4-State Presence Dot ---------- */
export function PresenceDot({
  status = "offline",
  size = 10,
  title,
  className = "",
}: {
  status?: PresenceStatus | PresencePreference;
  size?: number;
  title?: string;
  className?: string;
}) {
  const eff: PresenceStatus = status === "invisible" ? "offline" : status;
  const labelMap: Record<PresenceStatus, string> = {
    online: "Disponível",
    idle: "Ausente",
    dnd: "Não perturbar",
    offline: "Offline",
  };
  return (
    <span
      className={`rc-presence-dot rc-presence-dot--${eff} ${className}`}
      style={{ width: size, height: size }}
      title={title ?? labelMap[eff]}
      aria-label={title ?? labelMap[eff]}
    >
      {eff === "online" && (
        <svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="6" fill="#23a55a" /></svg>
      )}
      {eff === "idle" && (
        <svg viewBox="0 0 12 12">
          <path d="M6 0a6 6 0 1 0 6 6A4.6 4.6 0 0 1 6 0Z" fill="#f0b232" />
        </svg>
      )}
      {eff === "dnd" && (
        <svg viewBox="0 0 12 12">
          <circle cx="6" cy="6" r="6" fill="#f23f43" />
          <rect x="2.4" y="4.8" width="7.2" height="2.4" rx="1.2" fill="#18191e" />
        </svg>
      )}
      {eff === "offline" && (
        <svg viewBox="0 0 12 12">
          <circle cx="6" cy="6" r="4.5" fill="#18191e" stroke="#80848e" strokeWidth="2.8" />
        </svg>
      )}
    </span>
  );
}

/* ---------- Styled Display Name with High Contrast Protection ---------- */
function boostHexIfTooDark(hex?: string): string | undefined {
  if (!hex || !/^#([0-9a-f]{6})$/i.test(hex)) return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum >= 0.24) return hex;
  const lift = (v: number) => Math.min(255, Math.round(v + (225 - v) * 0.55));
  return `rgb(${lift(r)}, ${lift(g)}, ${lift(b)})`;
}

export function StyledDisplayName({
  name,
  cosmetics,
  fallbackColor,
  className = "",
}: {
  name: string;
  cosmetics?: UserCosmetics | null;
  fallbackColor?: string;
  className?: string;
}) {
  const font = cosmetics?.name_font || "default";
  const effect = cosmetics?.name_effect || "solid";
  const c1 = boostHexIfTooDark(cosmetics?.name_color_a || fallbackColor) || "";
  const c2 = boostHexIfTooDark(cosmetics?.name_color_b || c1) || "";

  const style: Record<string, string> = {};
  if (c1) style["--rc-n1"] = c1;
  if (c2) style["--rc-n2"] = c2;

  return (
    <span
      className={`rc-dname rc-dname--${font} rc-dname--${effect} ${className}`}
      style={Object.keys(style).length ? (style as CSSProperties) : undefined}
    >
      {name}
    </span>
  );
}

/* ---------- Member Row / Dock Pattern & Scenic Nameplates ---------- */
export function NameplateBackdrop({ nameplate }: { nameplate?: string }) {
  const resolved = resolveForgeOrCatalog(nameplate, NAMEPLATES, "waves");
  if (!resolved) return null;
  const { motif, c1, c2, artUrl } = resolved;
  const style = { "--rc-np1": c1, "--rc-np2": c2 } as CSSProperties;

  return (
    <span className="rc-nameplate-layer" style={style} aria-hidden="true">
      {artUrl ? (
        <span className="rc-nameplate-photo" style={{ backgroundImage: `url("${artUrl}")` }} />
      ) : (
        <>
          <span className="rc-nameplate-art" />
          <svg className="rc-nameplate-svg" viewBox="0 0 240 48" preserveAspectRatio="none">
            {motif === "grid" || motif === "circuit" ? (
              <g stroke={c2} strokeOpacity="0.52" strokeWidth="1.2" fill="none">
                <path d="M90 8 H160 L176 24 H240 M120 40 H185 L205 20 H240" />
                <circle cx="160" cy="8" r="2.5" fill={c2} />
                <circle cx="185" cy="40" r="2.5" fill={c1} />
                <path d="M130 0 V48 M170 0 V48 M210 0 V48" opacity="0.32" />
              </g>
            ) : motif === "blossom" ? (
              <g fill={c2} opacity="0.7">
                <circle cx="176" cy="14" r="5" />
                <circle cx="183" cy="20" r="4" opacity="0.8" />
                <circle cx="212" cy="30" r="6" />
                <circle cx="220" cy="22" r="4.5" opacity="0.7" />
              </g>
            ) : motif === "stars" || motif === "prism" ? (
              <g fill="#fff" opacity="0.82">
                <circle cx="145" cy="12" r="1.5" />
                <circle cx="178" cy="28" r="2" />
                <circle cx="196" cy="10" r="2.5" fill={c2} />
                <circle cx="218" cy="36" r="1.8" />
                <circle cx="230" cy="16" r="2.6" fill={c1} />
              </g>
            ) : (
              <g opacity="0.6">
                <path d="M70 48 C115 20, 165 44, 240 10 L240 48 Z" fill={c2} opacity="0.4" />
                <path d="M110 48 C155 14, 195 38, 240 22 L240 48 Z" fill={c1} opacity="0.36" />
              </g>
            )}
          </svg>
        </>
      )}
      <span className="rc-nameplate-shimmer" />
    </span>
  );
}

/* ---------- Smooth Edge-Safe Particle & Ambient VFX Canvas ---------- */
function ProfileEffectCanvas({ motif, c1, c2, hasArt }: { motif: string; c1: string; c2: string; hasArt?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const root = document.documentElement;
    const reduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      root.dataset.uiMotion === "reduced" ||
      root.dataset.perfAnimations === "off" ||
      root.classList.contains("rc-perf-reduced") ||
      root.classList.contains("rc-perf-off");

    let w = 320;
    let h = 420;
    const syncSize = () => {
      const r = canvas.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        w = r.width;
        h = r.height;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    syncSize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncSize) : null;
    ro?.observe(canvas);

    type Particle = {
      x: number; y: number; vx: number; vy: number; size: number;
      rot: number; vrot: number; phase: number; color: string; alpha: number; flip: number;
    };

    // Fewer ambient canvas particles when animated WebP art already leads
    const count = hasArt ? 14 : (motif === "petals" ? 24 : motif === "embers" ? 26 : 22);
    const particles: Particle[] = Array.from({ length: count }, (_, i) => {
      // Bias spawn toward card borders so center text stays crystal clear
      const side = i % 3 === 0 ? Math.random() * (w * 0.16) : i % 3 === 1 ? w * (0.78 + Math.random() * 0.22) : Math.random() * w;
      return {
        x: side,
        y: Math.random() * h,
        vx: (Math.random() - 0.35) * 0.4,
        vy: motif === "embers" ? -(0.55 + Math.random() * 0.95) : 0.42 + Math.random() * 0.85,
        size: motif === "petals" ? 4.2 + Math.random() * 4.5 : motif === "frost" ? 3.5 + Math.random() * 4.5 : 1.8 + Math.random() * 2.8,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.04,
        phase: Math.random() * Math.PI * 2,
        color: i % 2 === 0 ? c1 : c2,
        alpha: 0.4 + Math.random() * 0.45,
        flip: Math.random() * Math.PI * 2,
      };
    });

    let t = 0;
    let raf = 0;

    const drawFrame = (stepTime: number) => {
      t = stepTime * 0.001;
      ctx.clearRect(0, 0, w, h);

      if (motif === "sigil" && !hasArt) {
        ctx.save();
        ctx.translate(w * 0.82, h * 0.16);
        ctx.rotate(t * 0.35);
        ctx.strokeStyle = c1;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 44, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2;
          ctx.lineTo(Math.cos(ang) * 40, Math.sin(ang) * 40);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.rotate(-t * 0.72);
        ctx.strokeStyle = c2;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (motif === "bolts" && !hasArt) {
        // Smooth travelling plasma energy nodes along perimeter ring (never choppy random sticks)
        for (let orb = 0; orb < 4; orb++) {
          const pos = (t * 0.45 + orb * 0.25) % 1;
          const perimX = pos < 0.25 ? (pos / 0.25) * w : pos < 0.5 ? w - 6 : pos < 0.75 ? w * (1 - (pos - 0.5) / 0.25) : 6;
          const perimY = pos < 0.25 ? 6 : pos < 0.5 ? ((pos - 0.25) / 0.25) * h : pos < 0.75 ? h - 6 : h * (1 - (pos - 0.75) / 0.25);
          ctx.save();
          const grad = ctx.createRadialGradient(perimX, perimY, 0, perimX, perimY, 24);
          grad.addColorStop(0, orb % 2 === 0 ? c1 : c2);
          grad.addColorStop(1, "transparent");
          ctx.globalAlpha = 0.55;
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(perimX, perimY, 24, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      for (const p of particles) {
        if (!reduced) {
          p.x += p.vx + Math.sin(t * 1.4 + p.phase) * (motif === "petals" ? 0.5 : 0.22);
          p.y += p.vy;
          p.rot += p.vrot;
          p.flip += 0.045;
          if (motif === "embers") {
            if (p.y < -16) { p.y = h + 14; p.x = Math.random() < 0.7 ? (Math.random() < 0.5 ? Math.random() * w * 0.16 : w * (0.82 + Math.random() * 0.18)) : Math.random() * w; }
          } else {
            if (p.y > h + 16) { p.y = -14; p.x = Math.random() * w; }
            if (p.x > w + 16) p.x = -12;
            if (p.x < -16) p.x = w + 12;
          }
        }

        // Strongly attenuate opacity whenever drifting inside center bio / avatar safe zone
        const inSafeZone = p.x > w * 0.10 && p.x < w * 0.86 && p.y > h * 0.16 && p.y < h * 0.88;
        const zoneScale = inSafeZone ? 0.12 : 1.0;

        ctx.save();
        ctx.translate(p.x, p.y);
        const baseA = motif === "stars" ? 0.32 + 0.6 * Math.abs(Math.sin(t * 2 + p.phase)) : p.alpha;
        ctx.globalAlpha = baseA * zoneScale;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;

        if (motif === "petals") {
          ctx.rotate(p.rot);
          ctx.scale(1, Math.max(0.28, Math.abs(Math.cos(p.flip))));
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 4;
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.bezierCurveTo(p.size * 0.85, -p.size * 0.4, p.size * 0.75, p.size * 0.85, 0, p.size);
          ctx.bezierCurveTo(-p.size * 0.75, p.size * 0.85, -p.size * 0.85, -p.size * 0.4, 0, -p.size);
          ctx.fill();
        } else if (motif === "embers") {
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 7;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.75, 0, Math.PI * 2);
          ctx.fill();
        } else if (motif === "frost") {
          ctx.rotate(p.rot);
          ctx.lineWidth = 1.2;
          for (let a = 0; a < 3; a++) {
            ctx.rotate(Math.PI / 3);
            ctx.beginPath();
            ctx.moveTo(-p.size, 0);
            ctx.lineTo(p.size, 0);
            ctx.stroke();
          }
        } else if (motif === "cyber") {
          ctx.fillRect(0, 0, 1.5, p.size * 3.4);
        } else if (motif === "pixel") {
          ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size);
        } else {
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 6;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    };

    if (reduced) {
      drawFrame(1200);
    } else {
      const tick = (now: number) => {
        drawFrame(now);
        raf = window.requestAnimationFrame(tick);
      };
      raf = window.requestAnimationFrame(tick);
    }

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [motif, c1, c2, hasArt]);

  return <canvas ref={canvasRef} className="rc-fx-canvas" aria-hidden="true" />;
}

/* ---------- Full Card Profile Effects Layer (Intro -> Border Settle) ---------- */
const PREVIEW_SEEDS = [
  { left: "12%", delay: "0s", dur: "6.4s", size: 8 },
  { left: "34%", delay: "1.4s", dur: "7.2s", size: 7 },
  { left: "62%", delay: "0.7s", dur: "5.9s", size: 9 },
  { left: "84%", delay: "2.1s", dur: "6.8s", size: 7 },
];

export function ProfileEffectLayer({
  effect,
  allowOverflow = false,
  lightweight = false,
}: {
  effect?: string;
  allowOverflow?: boolean;
  lightweight?: boolean;
}) {
  const resolved = resolveForgeOrCatalog(effect, PROFILE_EFFECTS, "stars");
  if (!resolved) return null;
  const { motif, c1, c2, artUrl } = resolved;
  const style = { "--rc-fx1": c1, "--rc-fx2": c2 } as CSSProperties;

  return (
    <div
      className={`rc-profile-fx ${allowOverflow ? "rc-profile-fx--overflow" : ""} ${artUrl ? "rc-profile-fx--has-art" : ""}`}
      style={style}
      aria-hidden="true"
    >
      <div className="rc-fx-border-glow" />
      {motif === "ribbons" && <div className="rc-fx-aurora-ribbon" />}
      {artUrl && (
        <img src={artUrl} className="rc-fx-art-layer" alt="" draggable={false} />
      )}
      {!lightweight ? (
        <ProfileEffectCanvas motif={motif} c1={c1} c2={c2} hasArt={Boolean(artUrl)} />
      ) : (
        PREVIEW_SEEDS.map((p, i) => (
          <span
            key={i}
            className={`rc-fx-particle ${motif === "embers" ? "rc-fx-particle--rise" : "rc-fx-particle--fall"}`}
            style={{
              left: p.left,
              width: p.size,
              height: p.size,
              borderRadius: motif === "petals" ? "75% 15% 75% 15%" : "50%",
              background: i % 2 === 0 ? c1 : c2,
              "--dur": p.dur,
              "--delay": p.delay,
            } as CSSProperties}
          />
        ))
      )}
    </div>
  );
}
