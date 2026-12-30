import { memo, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import type {
  NameStyleEffect,
  NameStyleFont,
  PresencePreference,
  PresenceStatus,
  ProfileSurface,
  UserCosmetics,
} from "./community";
import "./cosmetics.css";
import { animatedById } from "./animatedProfiles";
import { discordFrameById } from "./discordFrames";

export type FxCornerKey = "tr" | "tl" | "bl" | "br";
export type FxArchetype = "dragon" | "sakura" | "singularity" | "gothic" | "bracket" | "halo";
export type ProfileEffectVariant = "mini" | "full" | "dm" | "studio" | "compact" | "self" | "tile";

export interface CosmeticItem {
  id: string;
  label: string;
  tag: string;
  c1: string;
  c2: string;
  motif: string;
  artUrl?: string;
  fxPrefix?: string;
  fxArchetype?: FxArchetype;
  fxCorners?: FxCornerKey[];
}

export interface CosmeticFamily {
  id: string;
  label: string;
  tag: string;
  variants: CosmeticItem[];
}

/* =========================================================================
 * MOLDURAS DE AVATAR — Agrupadas por Tema/Jogo + Variantes por Cor
 * ========================================================================= */
export const AVATAR_DECO_FAMILIES: CosmeticFamily[] = [
  {
    id: "fam-souls",
    label: "Fogueira & Cinzas",
    tag: "Dark Souls",
    variants: [
      { id: "souls-ember", label: "Brasa de Lothric", tag: "Dark Souls", c1: "#f59e0b", c2: "#78350f", motif: "ember", artUrl: "/cosmetics/deco-souls-ember.webp" },
      { id: "elden-grace", label: "Graça da Távora", tag: "Elden Ring", c1: "#fde047", c2: "#d97706", motif: "halo", artUrl: "/cosmetics/deco-elden-grace.webp" },
    ],
  },
  {
    id: "fam-hollow",
    label: "Alma do Vazio",
    tag: "Hollow Knight",
    variants: [
      { id: "hollow-void", label: "Chifres de Hallownest", tag: "Hollow Knight", c1: "#e2e8f0", c2: "#38bdf8", motif: "crown", artUrl: "/cosmetics/deco-hollow-void.webp" },
    ],
  },
  {
    id: "fam-nordic",
    label: "Runas do Norte",
    tag: "God of War",
    variants: [
      { id: "nordic-runes", label: "Gelo & Bifrost", tag: "God of War", c1: "#7dd3fc", c2: "#c084fc", motif: "crystal", artUrl: "/cosmetics/deco-nordic-runes.webp" },
    ],
  },
  {
    id: "fam-nether",
    label: "Portal do Nether",
    tag: "Minecraft",
    variants: [
      { id: "nether-portal", label: "Obsidiana Roxa", tag: "Minecraft", c1: "#a855f7", c2: "#e879f9", motif: "glitch", artUrl: "/cosmetics/deco-nether-portal.webp" },
    ],
  },
  {
    id: "fam-radiant",
    label: "Protocolo Radiant",
    tag: "Tático FPS",
    variants: [
      { id: "radiant-shard", label: "Prisma Tático", tag: "Tático FPS", c1: "#f43f5e", c2: "#22d3ee", motif: "cyber", artUrl: "/cosmetics/deco-radiant-shard.webp" },
    ],
  },
  {
    id: "fam-mecha",
    label: "Unidade Mecha-01",
    tag: "Mecha",
    variants: [
      { id: "mecha-eva", label: "Núcleo Violeta", tag: "Mecha", c1: "#a855f7", c2: "#84cc16", motif: "cyber", artUrl: "/cosmetics/deco-mecha-eva.webp" },
    ],
  },
  {
    id: "fam-phantom",
    label: "Velvet Phantom",
    tag: "Persona",
    variants: [
      { id: "phantom-velvet", label: "Máscara Carmesim", tag: "Persona", c1: "#f43f5e", c2: "#ffffff", motif: "crown", artUrl: "/cosmetics/deco-phantom-velvet.webp" },
    ],
  },
  {
    id: "fam-hextech",
    label: "Núcleo Hextech",
    tag: "LoL · Piltover",
    variants: [
      { id: "hextech", label: "Piltover Ouro/Ciano", tag: "LoL · Piltover", c1: "#fbbf24", c2: "#22d3ee", motif: "crystal", artUrl: "/cosmetics/deco-hextech.webp" },
    ],
  },
  {
    id: "fam-star-guardian",
    label: "Guardiã Estelar",
    tag: "LoL · Mágico",
    variants: [
      { id: "star-guardian", label: "Prisma Estelar", tag: "LoL · Mágico", c1: "#f472b6", c2: "#c084fc", motif: "halo", artUrl: "/cosmetics/deco-star-guardian.webp" },
    ],
  },
  {
    id: "fam-runeterra-dark",
    label: "Sombras & Noxus",
    tag: "LoL · Reinos",
    variants: [
      { id: "shadow-isles", label: "Ilhas das Sombras", tag: "LoL · Espectral", c1: "#34d399", c2: "#064e3b", motif: "ember", artUrl: "/cosmetics/deco-shadow-isles.webp" },
      { id: "noxus", label: "Trono de Noxus", tag: "LoL · Carmesim", c1: "#ef4444", c2: "#991b1b", motif: "crown", artUrl: "/cosmetics/deco-noxus.webp" },
    ],
  },
  {
    id: "fam-blackhole",
    label: "Horizonte de Eventos",
    tag: "Cósmico",
    variants: [
      { id: "black-hole", label: "Buraco Negro", tag: "Cósmico", c1: "#c084fc", c2: "#22d3ee", motif: "orbital", artUrl: "/cosmetics/deco-black-hole.webp" },
    ],
  },
  {
    id: "fam-sakura",
    label: "Santuário Sakura",
    tag: "Sakura",
    variants: [
      { id: "sakura", label: "Cerejeira Rosa", tag: "Sakura", c1: "#f9a8d4", c2: "#f43f5e", motif: "botanical", artUrl: "/cosmetics/deco-sakura.webp" },
      { id: "sakura-void", label: "Sakura Abissal", tag: "Sakura", c1: "#c084fc", c2: "#38bdf8", motif: "botanical", artUrl: "/cosmetics/deco-sakura-void.webp" },
    ],
  },
  {
    id: "fam-cyber",
    label: "Netrunner HUD",
    tag: "Cyberpunk",
    variants: [
      { id: "cyber", label: "Ciano Night City", tag: "Cyberpunk", c1: "#22d3ee", c2: "#818cf8", motif: "cyber", artUrl: "/cosmetics/deco-cyber.webp" },
      { id: "crimson-cyber", label: "Katana Escarlate", tag: "Cyberpunk", c1: "#f43f5e", c2: "#fbbf24", motif: "cyber", artUrl: "/cosmetics/deco-crimson-cyber.webp" },
      { id: "toxic-hazard", label: "Reator Tóxico", tag: "Cyberpunk", c1: "#39ff14", c2: "#10b981", motif: "cyber" },
    ],
  },
  {
    id: "fam-dragon-flame",
    label: "Chama do Dragão",
    tag: "Dragão",
    variants: [
      { id: "inferno", label: "Fogo Infernal", tag: "Dragão", c1: "#fb923c", c2: "#ef4444", motif: "ember", artUrl: "/cosmetics/deco-inferno.webp" },
      { id: "blue-fire", label: "Fogo Espectral Azul", tag: "Chama", c1: "#38bdf8", c2: "#6366f1", motif: "ember", artUrl: "/cosmetics/deco-blue-fire.webp" },
    ],
  },
  {
    id: "fam-kitsune",
    label: "Espírito Kitsune",
    tag: "Kitsune",
    variants: [
      { id: "kitsune", label: "Kitsune Carmesim", tag: "Kitsune", c1: "#f43f5e", c2: "#fde047", motif: "botanical", artUrl: "/cosmetics/deco-kitsune.webp" },
      { id: "gold-kitsune", label: "Kitsune Dourada", tag: "Kitsune", c1: "#fbbf24", c2: "#f97316", motif: "crown", artUrl: "/cosmetics/deco-gold-kitsune.webp" },
    ],
  },
  {
    id: "fam-crystal",
    label: "Cristal Etéreo",
    tag: "Cristal",
    variants: [
      { id: "frost", label: "Cristal Glacial", tag: "Glacial", c1: "#7dd3fc", c2: "#e0f2fe", motif: "crystal", artUrl: "/cosmetics/deco-frost.webp" },
      { id: "rose-crystal", label: "Quartzo Rosa", tag: "Cristal", c1: "#f472b6", c2: "#e879f9", motif: "crystal", artUrl: "/cosmetics/deco-rose-crystal.webp" },
    ],
  },
  {
    id: "fam-arcane",
    label: "Grimório Arcano",
    tag: "Arcano",
    variants: [
      { id: "arcane", label: "Roxo Místico", tag: "Arcano", c1: "#c084fc", c2: "#f59e0b", motif: "crystal", artUrl: "/cosmetics/deco-arcane.webp" },
      { id: "emerald-arcane", label: "Mana Esmeralda", tag: "Arcano", c1: "#34d399", c2: "#22d3ee", motif: "crystal", artUrl: "/cosmetics/deco-emerald-arcane.webp" },
    ],
  },
  {
    id: "fam-celestial",
    label: "Coroa Celestial",
    tag: "Realeza",
    variants: [
      { id: "celestial", label: "Astrolábio Real", tag: "Celestial", c1: "#fde047", c2: "#a855f7", motif: "halo", artUrl: "/cosmetics/deco-celestial.webp" },
      { id: "golden-laurel", label: "Louros Dourados", tag: "Realeza", c1: "#fbbf24", c2: "#f59e0b", motif: "crown" },
    ],
  },
  {
    id: "fam-arcade",
    label: "Arcade 8-Bit",
    tag: "Retro",
    variants: [
      { id: "arcade", label: "Fliperama Neon", tag: "8-Bit", c1: "#f472b6", c2: "#22d3ee", motif: "glitch", artUrl: "/cosmetics/deco-arcade.webp" },
      { id: "plasma", label: "Orbe de Plasma", tag: "Energia", c1: "#a855f7", c2: "#ec4899", motif: "orbital" },
      { id: "aurora", label: "Coroa Aurora", tag: "Boreal", c1: "#22d38a", c2: "#38bdf8", motif: "halo" },
      { id: "crimson-thorn", label: "Espinhos Rubros", tag: "Trevas", c1: "#ef4444", c2: "#f97316", motif: "ember" },
      { id: "void-halo", label: "Eclipse do Vazio", tag: "Cósmico", c1: "#c084fc", c2: "#312e81", motif: "halo" },
    ],
  },
];

export const AVATAR_DECOS: CosmeticItem[] = AVATAR_DECO_FAMILIES.flatMap((f) => f.variants);

/* =========================================================================
 * EFEITOS DE PERFIL — Sobressaindo Fora da Borda sem Atrapalhar Banner/Texto
 * ========================================================================= */
export const PROFILE_EFFECT_FAMILIES: CosmeticFamily[] = [
  {
    id: "efam-dragon",
    label: "Dragão da Tempestade",
    tag: "Animado · Borda",
    variants: [
      { id: "dragon-storm", label: "Tempestade Violeta", tag: "Dragão", c1: "#a855f7", c2: "#22d3ee", motif: "cyber", fxPrefix: "/cosmetics/fx-dragon-storm", fxArchetype: "dragon", fxCorners: ["tl", "bl", "br", "tr"] },
      { id: "cyber-scan", label: "Dragão Cibernético", tag: "Cyberpunk", c1: "#22d3ee", c2: "#818cf8", motif: "cyber", fxPrefix: "/cosmetics/fx-cyber", fxArchetype: "dragon", fxCorners: ["tl", "bl", "br", "tr"] },
      { id: "toxic-cyber", label: "Dragão Tóxico", tag: "Neon", c1: "#39ff14", c2: "#14b8a6", motif: "cyber", fxPrefix: "/cosmetics/fx-toxic-cyber", fxArchetype: "dragon", fxCorners: ["tl", "bl", "br", "tr"] },
      { id: "crimson-cyber-fx", label: "Samurai Netrunner", tag: "Carmesim", c1: "#f43f5e", c2: "#fbbf24", motif: "cyber", fxPrefix: "/cosmetics/fx-crimson-cyber", fxArchetype: "dragon", fxCorners: ["tl", "bl", "br", "tr"] },
    ],
  },
  {
    id: "efam-blackhole",
    label: "Horizonte de Eventos",
    tag: "Cósmico · Borda",
    variants: [
      { id: "black-hole-vortex", label: "Buraco Negro Vivo", tag: "Cósmico", c1: "#c084fc", c2: "#fbbf24", motif: "stars", fxPrefix: "/cosmetics/fx-black-hole", fxArchetype: "singularity", fxCorners: ["tr", "bl"] },
    ],
  },
  {
    id: "efam-souls",
    label: "Cinzas da Fogueira",
    tag: "Dark Souls",
    variants: [
      { id: "souls-ash", label: "Brasas de Lothric", tag: "Dark Souls", c1: "#f59e0b", c2: "#fb923c", motif: "embers", fxPrefix: "/cosmetics/fx-souls-ash", fxArchetype: "gothic", fxCorners: ["tl", "tr", "bl", "br"] },
    ],
  },
  {
    id: "efam-elden",
    label: "Graça da Távora",
    tag: "Elden Ring",
    variants: [
      { id: "elden-grace-fx", label: "Raios Áureos", tag: "Elden Ring", c1: "#f59e0b", c2: "#fde047", motif: "stars", fxPrefix: "/cosmetics/fx-elden-grace", fxArchetype: "gothic", fxCorners: ["tl", "tr", "bl", "br"] },
    ],
  },
  {
    id: "efam-hollow",
    label: "Alma de Hallownest",
    tag: "Hollow Knight",
    variants: [
      { id: "hollow-void-fx", label: "Vazio & Lumaflies", tag: "Hollow Knight", c1: "#38bdf8", c2: "#f1f5f9", motif: "stars", fxPrefix: "/cosmetics/fx-hollow-void", fxArchetype: "gothic", fxCorners: ["tl", "tr", "bl", "br"] },
    ],
  },
  {
    id: "efam-nordic",
    label: "Bifrost Nórdica",
    tag: "God of War",
    variants: [
      { id: "nordic-bifrost-fx", label: "Runas & Aurora", tag: "God of War", c1: "#38bdf8", c2: "#c084fc", motif: "frost", fxPrefix: "/cosmetics/fx-nordic-bifrost", fxArchetype: "bracket", fxCorners: ["tl", "tr", "bl", "br"] },
    ],
  },
  {
    id: "efam-nether",
    label: "Portal do Nether",
    tag: "Minecraft",
    variants: [
      { id: "nether-portal-fx", label: "Vórtice Obsidiana", tag: "Minecraft", c1: "#a855f7", c2: "#e879f9", motif: "pixel", fxPrefix: "/cosmetics/fx-nether-portal", fxArchetype: "bracket", fxCorners: ["tl", "tr", "bl", "br"] },
    ],
  },
  {
    id: "efam-hextech",
    label: "Runas Hextech",
    tag: "LoL · Piltover",
    variants: [
      { id: "hextech-surge", label: "Engrenagens Arcanas", tag: "Hextech", c1: "#fbbf24", c2: "#22d3ee", motif: "sigil", fxPrefix: "/cosmetics/fx-hextech", fxArchetype: "bracket", fxCorners: ["tl", "tr", "bl", "br"] },
    ],
  },
  {
    id: "efam-sakura",
    label: "Cerejeiras em Flor",
    tag: "Sakura · Borda",
    variants: [
      { id: "sakura-petals", label: "Cerejeira Rosa", tag: "Sakura", c1: "#f9a8d4", c2: "#ec4899", motif: "petals", fxPrefix: "/cosmetics/fx-sakura", fxArchetype: "sakura", fxCorners: ["tr", "bl", "tl"] },
      { id: "abyssal-blossom", label: "Sakura Estelar", tag: "Sakura", c1: "#a78bfa", c2: "#38bdf8", motif: "petals", fxPrefix: "/cosmetics/fx-abyssal-blossom", fxArchetype: "sakura", fxCorners: ["tr", "bl", "tl"] },
      { id: "crimson-petals", label: "Pétalas Carmesim", tag: "Sakura", c1: "#fb7185", c2: "#f59e0b", motif: "petals", fxPrefix: "/cosmetics/fx-crimson-petals", fxArchetype: "sakura", fxCorners: ["tr", "bl", "tl"] },
    ],
  },
  {
    id: "efam-embers",
    label: "Tempestade de Brasas",
    tag: "Partículas",
    variants: [
      { id: "flame-embers", label: "Brasas Solares", tag: "Chama", c1: "#fb923c", c2: "#ef4444", motif: "embers", fxArchetype: "halo" },
      { id: "kitsune-wisps", label: "Chamas Kitsune", tag: "Kitsune", c1: "#f43f5e", c2: "#38bdf8", motif: "embers", fxArchetype: "halo" },
    ],
  },
  {
    id: "efam-astral",
    label: "Auras Cósmicas & Gelo",
    tag: "Partículas",
    variants: [
      { id: "stardust", label: "Supernova Estelar", tag: "Cósmico", c1: "#fde047", c2: "#a855f7", motif: "stars", fxArchetype: "halo" },
      { id: "arcane-sigil", label: "Selo Arcano Vivo", tag: "Arcano", c1: "#c084fc", c2: "#fbbf24", motif: "sigil", fxArchetype: "halo" },
      { id: "frost-drift", label: "Nevasca Cristalina", tag: "Glacial", c1: "#e0f2fe", c2: "#38bdf8", motif: "frost", fxArchetype: "halo" },
      { id: "aurora-mist", label: "Véu Aurora Boreal", tag: "Boreal", c1: "#22d38a", c2: "#38bdf8", motif: "ribbons", fxArchetype: "halo" },
    ],
  },
  {
    id: "efam-energy",
    label: "Energia & Arcade",
    tag: "Dinâmico",
    variants: [
      { id: "electric-arc", label: "Aura Voltaica", tag: "Energia", c1: "#38bdf8", c2: "#e879f9", motif: "bolts", fxArchetype: "halo" },
      { id: "pixel-rush", label: "Chuva Pixel 8-Bit", tag: "Arcade", c1: "#f472b6", c2: "#fde047", motif: "pixel", fxArchetype: "halo" },
    ],
  },
];

export const PROFILE_EFFECTS: CosmeticItem[] = PROFILE_EFFECT_FAMILIES.flatMap((f) => f.variants);

/* =========================================================================
 * PLACAS DE PERFIL — Todas Ilustradas com Movimento Animado em WebP
 * ========================================================================= */
export const NAMEPLATE_FAMILIES: CosmeticFamily[] = [
  {
    id: "nfam-bh",
    label: "Horizonte Singular",
    tag: "Cidade + Buraco Negro",
    variants: [
      { id: "black-hole-horizon", label: "Buraco Negro na Metrópole", tag: "Cósmico", c1: "#1e1b4b", c2: "#c084fc", motif: "aurora", artUrl: "/cosmetics/plate-black-hole.webp" },
    ],
  },
  {
    id: "nfam-cyber",
    label: "Night City Neon",
    tag: "Cyberpunk",
    variants: [
      { id: "cyber-rain", label: "Tokyo Neon Ciano", tag: "Cyberpunk", c1: "#0f172a", c2: "#22d3ee", motif: "circuit", artUrl: "/cosmetics/plate-cyberpunk.webp" },
      { id: "emerald-cyber", label: "Shibuya Matrix Verde", tag: "Cyberpunk", c1: "#064e3b", c2: "#34d399", motif: "circuit", artUrl: "/cosmetics/plate-emerald-cyber.webp" },
      { id: "crimson-cyber-plate", label: "Arasaka Carmesim", tag: "Cyberpunk", c1: "#4c0519", c2: "#f43f5e", motif: "circuit", artUrl: "/cosmetics/plate-crimson-cyber.webp" },
    ],
  },
  {
    id: "nfam-souls",
    label: "Fogueira de Lothric",
    tag: "Dark Souls",
    variants: [
      { id: "souls-bonfire", label: "Chamas de Lothric", tag: "Dark Souls", c1: "#451a03", c2: "#f59e0b", motif: "embers", artUrl: "/cosmetics/plate-souls-bonfire.webp" },
    ],
  },
  {
    id: "nfam-elden",
    label: "Árvore Távora",
    tag: "Elden Ring",
    variants: [
      { id: "elden-grace-plate", label: "Graça Dourada", tag: "Elden Ring", c1: "#422006", c2: "#fde047", motif: "embers", artUrl: "/cosmetics/plate-elden-grace.webp" },
    ],
  },
  {
    id: "nfam-hollow",
    label: "Abismo de Hallownest",
    tag: "Hollow Knight",
    variants: [
      { id: "hollow-void-plate", label: "Vazio & Alma Pálida", tag: "Hollow Knight", c1: "#0f172a", c2: "#7dd3fc", motif: "stars", artUrl: "/cosmetics/plate-hollow-void.webp" },
    ],
  },
  {
    id: "nfam-nordic",
    label: "Reino de Midgard",
    tag: "God of War",
    variants: [
      { id: "nordic-bifrost-plate", label: "Bifrost Boreal", tag: "God of War", c1: "#0f172a", c2: "#38bdf8", motif: "waves", artUrl: "/cosmetics/plate-nordic-bifrost.webp" },
    ],
  },
  {
    id: "nfam-nether",
    label: "Portal do Nether",
    tag: "Minecraft",
    variants: [
      { id: "nether-portal-plate", label: "Caverna Obsidiana", tag: "Minecraft", c1: "#3b0764", c2: "#e879f9", motif: "embers", artUrl: "/cosmetics/plate-nether-portal.webp" },
    ],
  },
  {
    id: "nfam-dragon",
    label: "Covil do Dragão",
    tag: "Dragão",
    variants: [
      { id: "magma-core", label: "Lava Vulcânica", tag: "Dragão", c1: "#7f1d1d", c2: "#f97316", motif: "embers", artUrl: "/cosmetics/plate-magma.webp" },
      { id: "blue-fire-plate", label: "Chama Espectral", tag: "Chama", c1: "#0c4a6e", c2: "#38bdf8", motif: "embers", artUrl: "/cosmetics/plate-blue-fire.webp" },
    ],
  },
  {
    id: "nfam-hextech",
    label: "Forja Hextech",
    tag: "LoL · Piltover",
    variants: [
      { id: "hextech-vault", label: "Cofre de Piltover", tag: "Hextech", c1: "#0c4a6e", c2: "#fbbf24", motif: "circuit", artUrl: "/cosmetics/plate-hextech.webp" },
    ],
  },
  {
    id: "nfam-sg",
    label: "Firmamento Estelar",
    tag: "LoL · Mágico",
    variants: [
      { id: "star-guardian-sky", label: "Céu Estelar", tag: "Mágico", c1: "#4a044e", c2: "#f472b6", motif: "stars", artUrl: "/cosmetics/plate-star-guardian.webp" },
    ],
  },
  {
    id: "nfam-si",
    label: "Névoa das Sombras",
    tag: "LoL · Espectral",
    variants: [
      { id: "shadow-isles-mist", label: "Bruma Esmeralda", tag: "Espectral", c1: "#022c22", c2: "#34d399", motif: "embers", artUrl: "/cosmetics/plate-shadow-isles.webp" },
    ],
  },
  {
    id: "nfam-sakura",
    label: "Santuário Sakura",
    tag: "Sakura",
    variants: [
      { id: "sakura-mist", label: "Sakura Primavera", tag: "Sakura", c1: "#831843", c2: "#f472b6", motif: "blossom", artUrl: "/cosmetics/plate-sakura.webp" },
      { id: "sakura-void-plate", label: "Sakura Noturna", tag: "Sakura", c1: "#312e81", c2: "#c084fc", motif: "blossom", artUrl: "/cosmetics/plate-sakura-void.webp" },
      { id: "kitsune-shrine", label: "Festival Kitsune", tag: "Kitsune", c1: "#7f1d1d", c2: "#fbbf24", motif: "blossom", artUrl: "/cosmetics/plate-kitsune-shrine.webp" },
    ],
  },
  {
    id: "nfam-space",
    label: "Nébula & Glaciar",
    tag: "Cósmico",
    variants: [
      { id: "violet-nebula", label: "Horizonte Supernova", tag: "Cósmico", c1: "#2e1065", c2: "#c084fc", motif: "aurora", artUrl: "/cosmetics/plate-galaxy.webp" },
      { id: "golden-supernova", label: "Nébula Dourada", tag: "Cósmico", c1: "#451a03", c2: "#fbbf24", motif: "stars", artUrl: "/cosmetics/plate-golden-supernova.webp" },
      { id: "frost-glass", label: "Glaciar Boreal", tag: "Glacial", c1: "#0c4a6e", c2: "#7dd3fc", motif: "stars", artUrl: "/cosmetics/plate-frost-aurora.webp" },
      { id: "synth-horizon", label: "Outrun Synthwave", tag: "Synthwave", c1: "#4c1d95", c2: "#f43f5e", motif: "waves", artUrl: "/cosmetics/plate-vaporwave.webp" },
    ],
  },
  {
    id: "nfam-vector",
    label: "Geométricos & Neon",
    tag: "Minimal",
    variants: [
      { id: "royal-velvet", label: "Veludo Imperial", tag: "Vetor", c1: "#451a03", c2: "#f59e0b", motif: "prism" },
      { id: "emerald-grid", label: "Grade Esmeralda", tag: "Vetor", c1: "#064e3b", c2: "#22d38a", motif: "grid" },
      { id: "midnight-stars", label: "Meia-Noite Estelar", tag: "Vetor", c1: "#1e1b4b", c2: "#60a5fa", motif: "stars" },
      { id: "toxic-pulse", label: "Pulso Tóxico", tag: "Vetor", c1: "#052e16", c2: "#39ff14", motif: "circuit" },
      { id: "gold-circuit", label: "Circuito Dourado", tag: "Vetor", c1: "#422006", c2: "#fbbf24", motif: "circuit" },
    ],
  },
];

export const NAMEPLATES: CosmeticItem[] = NAMEPLATE_FAMILIES.flatMap((f) => f.variants);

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
  { id: "orbital", label: "Orbital Duplo", hint: "Anéis cósmicos giratórios" },
  { id: "botanical", label: "Coroa Floral", hint: "Pétalas e aro delicado" },
  { id: "cyber", label: "HUD Tático", hint: "Visores e cantos futuristas" },
  { id: "crystal", label: "Cristal Arcano", hint: "Facetas e gemas mágicas" },
  { id: "ember", label: "Chamas Vivas", hint: "Pontas flamejantes" },
  { id: "halo", label: "Auréola Real", hint: "Halo brilhante no topo" },
  { id: "crown", label: "Coroa Imperial", hint: "Coroa real sobre a foto" },
  { id: "glitch", label: "Glitch Arcade", hint: "Pixels e fendas neon" },
] as const;

export const FORGE_EFFECT_MOTIFS = [
  { id: "petals", label: "Chuva de Pétalas", hint: "Pétalas caindo pelas bordas" },
  { id: "embers", label: "Brasas Flamejantes", hint: "Fagulhas subindo sem parar" },
  { id: "stars", label: "Supernova Estelar", hint: "Brilhos pulsando em volta" },
  { id: "cyber", label: "Chuva Digital", hint: "Rastros cyber nas laterais" },
  { id: "sigil", label: "Selo Arcano Vivo", hint: "Runa mágica girando no canto" },
  { id: "ribbons", label: "Aurora Boreal", hint: "Véu luminoso no topo do cartão" },
  { id: "bolts", label: "Orbes de Plasma", hint: "Pulsos orbitando toda a borda" },
  { id: "frost", label: "Neve Cristalina", hint: "Flocos suaves em queda" },
  { id: "pixel", label: "Pixel Rush", hint: "Blocos arcade brilhantes" },
] as const;

export const FORGE_NAMEPLATE_MOTIFS = [
  { id: "waves", label: "Ondas Fluídas", hint: "Camadas suaves ao fundo" },
  { id: "grid", label: "Grade Retrowave", hint: "Linhas neon em perspectiva" },
  { id: "blossom", label: "Brisa Floral", hint: "Flores brilhantes na direita" },
  { id: "embers", label: "Brasas Ardentes", hint: "Ondas quentes e partículas" },
  { id: "stars", label: "Cosmos Estelar", hint: "Céu estrelado luminoso" },
  { id: "circuit", label: "Circuito Cyber", hint: "Trilhas de energia e nós" },
  { id: "aurora", label: "Aurora Polar", hint: "Gradiente brilhante vivo" },
  { id: "prism", label: "Prisma Cristal", hint: "Reflexos diagonais brilhantes" },
] as const;

export const FORGE_PALETTES: { name: string; c1: string; c2: string }[] = [
  { name: "Sakura Bloom", c1: "#f9a8d4", c2: "#f43f5e" },
  { name: "Cyber Ciano", c1: "#22d3ee", c2: "#6366f1" },
  { name: "Brasa Solar", c1: "#fb923c", c2: "#ef4444" },
  { name: "Toxic Neon", c1: "#39ff14", c2: "#14b8a6" },
  { name: "Ouro Real", c1: "#fbbf24", c2: "#b45309" },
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
    id: "bundle-dragon-storm",
    title: "Dragão da Tempestade",
    subtitle: "Dragão na Borda + Raios de Plasma + Tokyo Neon",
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
    id: "bundle-blackhole",
    title: "Horizonte de Eventos",
    subtitle: "Buraco Negro no Canto + Cidade Neon Luminosa",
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
    id: "bundle-elden",
    title: "Maculado da Graça",
    subtitle: "Elden Ring · Anel Áureo + Raios + Árvore Távora",
    profile_color: "#fbbf24",
    banner: "preset:sunset",
    cosmetics: {
      avatar_deco: "elden-grace",
      profile_effect: "elden-grace-fx",
      nameplate: "elden-grace-plate",
      name_font: "serif",
      name_effect: "gold",
      name_color_a: "#fef08a",
      name_color_b: "#d97706",
      profile_color_b: "#78350f",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-hollow",
    title: "Cavaleiro do Vazio",
    subtitle: "Hollow Knight · Chifres Pálidos + Abismo + Hallownest",
    profile_color: "#38bdf8",
    banner: "preset:obsidian",
    cosmetics: {
      avatar_deco: "hollow-void",
      profile_effect: "hollow-void-fx",
      nameplate: "hollow-void-plate",
      name_font: "gothic",
      name_effect: "ice",
      name_color_a: "#f8fafc",
      name_color_b: "#38bdf8",
      profile_color_b: "#0f172a",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-nordic",
    title: "Guerreiro de Midgard",
    subtitle: "God of War · Runas Nórdicas + Bifrost + Gelo",
    profile_color: "#38bdf8",
    banner: "preset:aurora",
    cosmetics: {
      avatar_deco: "nordic-runes",
      profile_effect: "nordic-bifrost-fx",
      nameplate: "nordic-bifrost-plate",
      name_font: "stencil",
      name_effect: "ice",
      name_color_a: "#e0f2fe",
      name_color_b: "#a855f7",
      profile_color_b: "#1e3a8a",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-nether",
    title: "Viajante do Nether",
    subtitle: "Minecraft · Obsidiana + Portal Roxo + Partículas",
    profile_color: "#a855f7",
    banner: "preset:violet",
    cosmetics: {
      avatar_deco: "nether-portal",
      profile_effect: "nether-portal-fx",
      nameplate: "nether-portal-plate",
      name_font: "pixel",
      name_effect: "neon",
      name_color_a: "#f0abfc",
      name_color_b: "#9333ea",
      profile_color_b: "#3b0764",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-souls",
    title: "Senhor das Cinzas",
    subtitle: "Dark Souls · Fogueira Abissal + Cinzas + Lothric",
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
    id: "bundle-hextech",
    title: "Artesão Hextech",
    subtitle: "LoL · Núcleo Piltover + Engrenagens + Cofre",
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
    subtitle: "LoL · Coroa Estelar + Chuva Cósmica + Prisma",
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
    subtitle: "LoL · Chama Espectral + Névoa Esmeralda + Runa",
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
    id: "bundle-radiant",
    title: "Agente Radiant",
    subtitle: "Tático FPS · Prisma Coral/Ciano + Arasaka Neon",
    profile_color: "#f43f5e",
    banner: "preset:crimson",
    cosmetics: {
      avatar_deco: "radiant-shard",
      profile_effect: "crimson-cyber-fx",
      nameplate: "crimson-cyber-plate",
      name_font: "stencil",
      name_effect: "pop",
      name_color_a: "#f43f5e",
      name_color_b: "#22d3ee",
      profile_color_b: "#0f172a",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-mecha",
    title: "Piloto Unit-01",
    subtitle: "Mecha · Armadura Violeta + Neon Tóxico + Matrix",
    profile_color: "#a855f7",
    banner: "preset:toxic",
    cosmetics: {
      avatar_deco: "mecha-eva",
      profile_effect: "toxic-cyber",
      nameplate: "emerald-cyber",
      name_font: "cyber",
      name_effect: "glitch",
      name_color_a: "#a3e635",
      name_color_b: "#a855f7",
      profile_color_b: "#3b0764",
      profile_surface: "dark",
    },
  },
  {
    id: "bundle-sakura",
    title: "Kasane Sakura",
    subtitle: "Cerejeiras na Borda + Santuário Floral + Brilho",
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
    id: "bundle-brasa",
    title: "Fúria do Covil",
    subtitle: "Dragão Infernal + Brasas + Covil Magma Vivo",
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
    id: "bundle-phantom",
    title: "Phantom Velvet",
    subtitle: "Persona · Máscara Estelar + Pétalas Carmesim",
    profile_color: "#e11d48",
    banner: "preset:crimson",
    cosmetics: {
      avatar_deco: "phantom-velvet",
      profile_effect: "crimson-petals",
      nameplate: "crimson-cyber-plate",
      name_font: "comic",
      name_effect: "toon",
      name_color_a: "#ffffff",
      name_color_b: "#e11d48",
      profile_color_b: "#18181b",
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
];

export function resolveForgeOrCatalog(
  value: string | undefined,
  catalog: CosmeticItem[],
  fallbackMotif: string,
): {
  motif: string;
  c1: string;
  c2: string;
  artUrl?: string;
  fxPrefix?: string;
  fxArchetype?: FxArchetype;
  fxCorners?: FxCornerKey[];
} | null {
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
  return {
    motif: found.motif,
    c1: found.c1,
    c2: found.c2,
    artUrl: found.artUrl,
    fxPrefix: found.fxPrefix,
    fxArchetype: found.fxArchetype,
    fxCorners: found.fxCorners,
  };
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
  const preferArt = rand() < 0.75;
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
  if (catalog === PROFILE_EFFECTS && animatedById.has(value)) return animatedById.get(value)!.label;
  if (catalog === AVATAR_DECOS && discordFrameById.has(value)) return discordFrameById.get(value)!.label;
  if (value.startsWith("forge:")) {
    const [, motif] = value.split(":");
    return `Personalizado (${motif})`;
  }
  return catalog.find((c) => c.id === value)?.label || value;
}

export type AvatarDecoShape = "circle" | "rounded" | "square";

function readDomAvatarShape(): AvatarDecoShape {
  if (typeof document === "undefined") return "circle";
  const attr = document.documentElement.dataset.uiAvatarShape;
  if (attr === "rounded" || attr === "square") return attr;
  const radius = document.documentElement.style.getPropertyValue("--ui-avatar-radius").trim()
    || getComputedStyle(document.documentElement).getPropertyValue("--ui-avatar-radius").trim();
  if (radius.startsWith("2")) return "rounded";
  if (radius === "3px" || radius === "4px" || radius === "6px") return "square";
  return "circle";
}

let cachedAvatarShape: AvatarDecoShape = readDomAvatarShape();
const avatarShapeListeners = new Set<() => void>();
let avatarShapeObserver: MutationObserver | null = null;

function subscribeAvatarShape(listener: () => void): () => void {
  avatarShapeListeners.add(listener);
  if (!avatarShapeObserver && typeof document !== "undefined" && typeof MutationObserver !== "undefined") {
    cachedAvatarShape = readDomAvatarShape();
    avatarShapeObserver = new MutationObserver(() => {
      const next = readDomAvatarShape();
      if (next !== cachedAvatarShape) {
        cachedAvatarShape = next;
        avatarShapeListeners.forEach((fn) => fn());
      }
    });
    avatarShapeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-ui-avatar-shape", "style"],
    });
  }
  return () => {
    avatarShapeListeners.delete(listener);
    if (avatarShapeListeners.size === 0 && avatarShapeObserver) {
      avatarShapeObserver.disconnect();
      avatarShapeObserver = null;
    }
  };
}

function getAvatarShapeSnapshot(): AvatarDecoShape {
  return cachedAvatarShape;
}

function useAvatarShape(): AvatarDecoShape {
  return useSyncExternalStore(subscribeAvatarShape, getAvatarShapeSnapshot, () => "circle");
}

/* ---------- Shared UI Motion Pause Store & First-Frame Static Poster LRU Cache ---------- */
function computeUiMotionPaused(): boolean {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  return (
    document.hidden ||
    root.hasAttribute("data-game-background") ||
    root.hasAttribute("data-window-occluded") ||
    root.dataset.perfAnimations === "off" ||
    root.dataset.uiMotion === "reduced" ||
    root.classList.contains("rc-perf-reduced") ||
    root.classList.contains("rc-perf-off") ||
    (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true)
  );
}

let cachedMotionPaused = computeUiMotionPaused();
const motionPausedListeners = new Set<() => void>();
let motionPausedCleanup: (() => void) | null = null;

function subscribeUiMotionPaused(listener: () => void): () => void {
  motionPausedListeners.add(listener);
  if (!motionPausedCleanup && typeof document !== "undefined") {
    const sync = () => {
      const next = computeUiMotionPaused();
      if (next !== cachedMotionPaused) {
        cachedMotionPaused = next;
        motionPausedListeners.forEach((fn) => fn());
      }
    };
    cachedMotionPaused = computeUiMotionPaused();
    const obs = typeof MutationObserver !== "undefined" ? new MutationObserver(sync) : null;
    obs?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        "data-game-background",
        "data-window-occluded",
        "data-perf-animations",
        "data-ui-motion",
        "class",
      ],
    });
    const mq = typeof window !== "undefined" ? window.matchMedia?.("(prefers-reduced-motion: reduce)") : null;
    document.addEventListener("visibilitychange", sync);
    mq?.addEventListener?.("change", sync);
    motionPausedCleanup = () => {
      obs?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      mq?.removeEventListener?.("change", sync);
    };
  }
  return () => {
    motionPausedListeners.delete(listener);
    if (motionPausedListeners.size === 0 && motionPausedCleanup) {
      motionPausedCleanup();
      motionPausedCleanup = null;
    }
  };
}

function useUiMotionPaused(): boolean {
  return useSyncExternalStore(subscribeUiMotionPaused, () => cachedMotionPaused, () => false);
}

const MAX_POSTER_CACHE = 180;
const posterCache = new Map<string, string>();
const posterInflight = new Map<string, Promise<string>>();
const retiredPosterBlobs: string[] = [];

function rememberPoster(key: string, url: string) {
  if (posterCache.has(key)) posterCache.delete(key);
  posterCache.set(key, url);
  while (posterCache.size > MAX_POSTER_CACHE) {
    const oldestKey = posterCache.keys().next().value;
    if (!oldestKey) break;
    const evicted = posterCache.get(oldestKey);
    posterCache.delete(oldestKey);
    if (evicted && evicted.startsWith("blob:")) {
      retiredPosterBlobs.push(evicted);
      if (retiredPosterBlobs.length > 48) {
        const oldBlob = retiredPosterBlobs.shift();
        if (oldBlob) URL.revokeObjectURL(oldBlob);
      }
    }
  }
}

function buildStaticPoster(src: string, maxW: number, maxH: number): Promise<string> {
  const key = `${src}|${maxW}x${maxH}`;
  const hit = posterCache.get(key);
  if (hit) return Promise.resolve(hit);
  const pending = posterInflight.get(key);
  if (pending) return pending;
  if (typeof document === "undefined" || typeof Image === "undefined") return Promise.resolve(src);

  const task = new Promise<string>((resolve) => {
    const img = new Image();
    img.decoding = "async";
    if (/^https?:\/\//i.test(src) && typeof location !== "undefined" && !src.startsWith(location.origin)) {
      img.crossOrigin = "anonymous";
    }
    const finish = (resultUrl: string) => {
      img.onload = null;
      img.onerror = null;
      try { img.src = ""; } catch {}
      posterInflight.delete(key);
      rememberPoster(key, resultUrl);
      resolve(resultUrl);
    };
    img.onload = () => {
      try {
        const nw = img.naturalWidth || maxW;
        const nh = img.naturalHeight || maxH;
        const scale = Math.min(1, maxW / Math.max(1, nw), maxH / Math.max(1, nh));
        const tw = Math.max(1, Math.round(nw * scale));
        const th = Math.max(1, Math.round(nh * scale));
        const canvas = document.createElement("canvas");
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          finish(src);
          return;
        }
        ctx.clearRect(0, 0, tw, th);
        ctx.drawImage(img, 0, 0, tw, th);
        canvas.toBlob(
          (blob) => {
            if (blob) finish(URL.createObjectURL(blob));
            else {
              try { finish(canvas.toDataURL("image/png")); } catch { finish(src); }
            }
          },
          "image/webp",
          0.9,
        );
      } catch {
        finish(src);
      }
    };
    img.onerror = () => finish(src);
    img.src = src;
  });

  posterInflight.set(key, task);
  return task;
}

function useStaticPoster(src: string | undefined, enabled: boolean, maxW: number, maxH: number): string | undefined {
  const key = src && enabled ? `${src}|${maxW}x${maxH}` : "";
  const [poster, setPoster] = useState<{ key: string; url: string }>();

  useEffect(() => {
    if (!src || !enabled || !key) {
      setPoster(undefined);
      return;
    }
    const cached = posterCache.get(key);
    if (cached) {
      setPoster({ key, url: cached });
      return;
    }
    let cancelled = false;
    void buildStaticPoster(src, maxW, maxH).then((url) => {
      if (!cancelled) setPoster({ key, url });
    });
    return () => {
      cancelled = true;
    };
  }, [src, enabled, key, maxW, maxH]);

  return key ? (posterCache.get(key) ?? (poster?.key === key ? poster.url : undefined)) : undefined;
}

const ALWAYS_ANIMATE_SELECTOR =
  ".rc-mini-card, .rc-full-profile, .rc-dm-profile-panel, .rc-self-pop, .rc-cosm-preview-card, .rc-forge-stage, .rc-rx-card";
const HOVER_HOST_SELECTOR =
  ".rc-message, .rc-member, .rc-dm-row, .rc-video-tile, .rc-self, .rc-cosm-tile, .rc-cosm-np-tile, .rc-cosm-bundle";

function useInteractiveAnimation(
  ref: { current: HTMLElement | null },
  hasAnimatedAsset: boolean,
  forceAnimated = false,
): boolean {
  const paused = useUiMotionPaused();
  const [active, setActive] = useState(forceAnimated);

  useEffect(() => {
    if (!hasAnimatedAsset) {
      setActive(false);
      return;
    }
    if (forceAnimated) {
      setActive(true);
      return;
    }
    const el = ref.current;
    if (!el) return;
    if (el.closest(ALWAYS_ANIMATE_SELECTOR)) {
      setActive(true);
      return;
    }
    setActive(false);
    const host = (el.closest(HOVER_HOST_SELECTOR) as HTMLElement | null) || el;
    const onEnter = () => setActive(true);
    const onLeave = () => setActive(false);
    host.addEventListener("pointerenter", onEnter, { passive: true });
    host.addEventListener("pointerleave", onLeave, { passive: true });
    host.addEventListener("focusin", onEnter);
    host.addEventListener("focusout", onLeave);
    return () => {
      host.removeEventListener("pointerenter", onEnter);
      host.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("focusin", onEnter);
      host.removeEventListener("focusout", onLeave);
    };
  }, [ref, hasAnimatedAsset, forceAnimated]);

  return !paused && (forceAnimated || active);
}

function resolveShapedArtUrl(artUrl: string, shape: AvatarDecoShape): string {
  if (shape === "rounded") return artUrl.replace(/\.webp$/i, "-sq.webp");
  if (shape === "square") return artUrl.replace(/\.webp$/i, "-box.webp");
  return artUrl;
}

function renderForgeSvg(motif: string, c1: string, c2: string, shape: AvatarDecoShape, animated = true): ReactNode {
  const uid = `${motif}-${shape}-${c1.slice(1, 5)}-${c2.slice(1, 5)}`;
  const isBox = shape !== "circle";
  const boxRx = shape === "square" ? 6 : 22;

  const FramePerimeter = ({
    r = 41,
    stroke,
    strokeWidth = 2.6,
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
          <FramePerimeter r={41} stroke={`url(#grad-${uid})`} strokeWidth={2.6} opacity={0.92} />
          <FramePerimeter r={44} stroke={c1} strokeWidth={1} opacity={0.6} dash="3 5" />
          <g className={animated ? (isBox ? "rc-deco-pulse" : "rc-deco-spin") : undefined} opacity="0.96">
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
          <g className={animated ? (isBox ? "rc-deco-pulse" : "rc-deco-spin") : undefined}>
            <FramePerimeter r={42} stroke={c1} strokeWidth={2.4} opacity={0.95} dash="16 6 4 6" />
          </g>
          <g className={animated && !isBox ? "rc-deco-spin-rev" : undefined}>
            <FramePerimeter r={46} stroke={c2} strokeWidth={1.6} opacity={0.9} dash="8 10" />
          </g>
          <path d="M14 25 L14 12 L27 12 M86 25 L86 12 L73 12 M14 75 L14 88 L27 88 M86 75 L86 88 L73 88" fill="none" stroke={c1} strokeWidth="2.8" strokeLinecap="round" />
        </g>
      )}

      {motif === "glitch" && (
        <g>
          <rect x="7" y="7" width="86" height="86" rx={shape === "square" ? 6 : shape === "rounded" ? 24 : 38} fill="none" stroke={c1} strokeWidth="2.5" strokeDasharray="12 5" />
          <rect x="10" y="10" width="80" height="80" rx={shape === "square" ? 5 : shape === "rounded" ? 22 : 36} fill="none" stroke={c2} strokeWidth="1.8" strokeDasharray="5 9" />
          <path d="M12 20 h7 v7 h-7 z M80 12 h7 v7 h-7 z M8 64 h6 v6 h-6 z M85 56 h6 v6 h-6 z" fill={c1} className={animated ? "rc-deco-pulse" : undefined} />
        </g>
      )}

      {motif === "orbital" && (
        <g>
          <FramePerimeter r={40} stroke={`url(#grad-${uid})`} strokeWidth={2.6} />
          <g className={animated ? (isBox ? "rc-deco-pulse" : "rc-deco-spin") : undefined}>
            <ellipse cx="50" cy="50" rx="46" ry="20" fill="none" stroke={c1} strokeWidth="2" opacity="0.88" transform="rotate(-24 50 50)" />
            <ellipse cx="50" cy="50" rx="46" ry="18" fill="none" stroke={c2} strokeWidth="1.5" opacity="0.76" transform="rotate(34 50 50)" />
            <circle cx="14" cy="34" r="3.4" fill="#fff" stroke={c1} strokeWidth="1.6" />
            <circle cx="85" cy="64" r="3.0" fill={c2} />
          </g>
        </g>
      )}

      {motif === "halo" && (
        <g>
          <FramePerimeter r={41} stroke={`url(#grad-${uid})`} strokeWidth={3.0} />
          <ellipse cx="50" cy="11" rx="26" ry="6" fill="none" stroke={c1} strokeWidth="2.8" />
          <ellipse cx="50" cy="11" rx="26" ry="6" fill="none" stroke="#fff" strokeWidth="1" opacity="0.75" />
        </g>
      )}

      {motif === "ember" && (
        <g>
          <FramePerimeter r={40} stroke={`url(#grad-${uid})`} strokeWidth={2.8} />
          <g className={animated ? "rc-deco-pulse" : undefined}>
            {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((deg) => (
              <polygon key={deg} points="50,2 55,14 45,14" fill={deg % 72 === 0 ? c1 : c2} transform={`rotate(${deg} 50 50)`} />
            ))}
          </g>
        </g>
      )}

      {motif === "crown" && (
        <g>
          <FramePerimeter r={40} stroke={`url(#grad-${uid})`} strokeWidth={2.8} />
          <path d="M30 16 L35 5 L44 13 L50 3 L56 13 L65 5 L70 16 Z" fill={c1} stroke={c2} strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="50" cy="3" r="2.2" fill="#fff" />
        </g>
      )}

      {motif === "crystal" && (
        <g>
          {isBox ? (
            <FramePerimeter r={42} stroke={`url(#grad-${uid})`} strokeWidth={2.6} />
          ) : (
            <polygon points="50,4 90,27 90,73 50,96 10,73 10,27" fill="none" stroke={`url(#grad-${uid})`} strokeWidth="2.4" />
          )}
          <g className={animated ? (isBox ? "rc-deco-pulse" : "rc-deco-spin-rev") : undefined}>
            <FramePerimeter r={45} stroke={c1} strokeWidth={1.5} dash="8 5" />
          </g>
          <polygon points="50,2 54,10 50,18 46,10" fill="#fff" />
        </g>
      )}
    </svg>
  );
}

export function renderAvatarDecorationLayer(
  value?: string,
  shape: AvatarDecoShape = "circle",
  animated = false,
  framePosterSrc?: string,
): ReactNode {
  const frame = value && discordFrameById.get(value);
  if (frame) {
    const effectiveSrc = !animated && frame.animated && framePosterSrc ? framePosterSrc : frame.src;
    return <img src={effectiveSrc} className="rc-discord-frame" alt="" aria-hidden="true" draggable={false} decoding="async" />;
  }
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
          decoding="async"
        />
        {shape === "circle" && animated && (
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
  return renderForgeSvg(resolved.motif, resolved.c1, resolved.c2, shape, animated);
}

/* ---------- Live Miniature Icons for Visual Forge Studio ---------- */
export function ForgeDecoThumb({ motif, c1, c2 }: { motif: string; c1: string; c2: string }) {
  return (
    <span style={{ position: "relative", width: 32, height: 32, display: "inline-grid", placeItems: "center" }}>
      <span style={{ width: 20, height: 20, borderRadius: "50%", background: "rgba(148,163,184,0.22)" }} />
      {renderForgeSvg(motif, c1, c2, "circle", false)}
    </span>
  );
}

export function ForgeEffectThumb({ motif, c1, c2 }: { motif: string; c1: string; c2: string }) {
  return (
    <svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true">
      <rect x="6" y="5" width="32" height="34" rx="4" fill="rgba(255,255,255,0.06)" stroke={c1} strokeOpacity="0.45" strokeWidth="1.2" />
      <rect x="7" y="6" width="30" height="9" rx="2" fill={c2} fillOpacity="0.22" />
      {motif === "petals" && (
        <g fill={c1}>
          <ellipse cx="10" cy="10" rx="3" ry="1.8" transform="rotate(-24 10 10)" />
          <ellipse cx="35" cy="11" rx="3" ry="1.8" transform="rotate(28 35 11)" fill={c2} />
          <ellipse cx="9" cy="34" rx="2.8" ry="1.6" transform="rotate(15 9 34)" />
          <ellipse cx="36" cy="35" rx="3" ry="1.8" transform="rotate(-20 36 35)" fill={c2} />
        </g>
      )}
      {motif === "embers" && (
        <g>
          <circle cx="8" cy="34" r="2.2" fill={c1} />
          <circle cx="11" cy="24" r="1.5" fill={c2} />
          <circle cx="36" cy="32" r="2.2" fill={c2} />
          <circle cx="34" cy="14" r="1.8" fill={c1} />
          <path d="M8 40 Q22 36 36 40" stroke={c1} strokeWidth="2" fill="none" />
        </g>
      )}
      {motif === "stars" && (
        <g fill={c1}>
          <polygon points="35,4 37,9 42,11 37,13 35,18 33,13 28,11 33,9" />
          <circle cx="8" cy="35" r="2.2" fill={c2} />
          <circle cx="11" cy="10" r="1.4" fill="#fff" />
        </g>
      )}
      {motif === "sigil" && (
        <g stroke={c1} fill="none" strokeWidth="1.4">
          <circle cx="34" cy="11" r="6" />
          <polygon points="34,5 39,14 29,14" stroke={c2} />
          <circle cx="9" cy="35" r="4" stroke={c2} />
        </g>
      )}
      {motif === "ribbons" && (
        <path d="M6 12 Q22 3 38 12" stroke={c1} strokeWidth="3.5" fill="none" strokeLinecap="round" opacity="0.85" />
      )}
      {motif === "bolts" && (
        <g fill="none" strokeWidth="1.8">
          <polyline points="35,4 32,12 37,13 33,21" stroke={c1} />
          <polyline points="9,24 12,31 7,33 11,40" stroke={c2} />
        </g>
      )}
      {motif === "frost" && (
        <g stroke={c1} strokeWidth="1.4">
          <path d="M35 7 v8 M31 11 h8 M32 8 l6 6 M38 8 l-6 6" />
          <path d="M9 30 v6 M6 33 h6" stroke={c2} />
        </g>
      )}
      {(motif === "cyber" || motif === "pixel") && (
        <g fill={c1}>
          <rect x="6" y="7" width="3" height="8" rx="1" />
          <rect x="35" y="10" width="3" height="9" rx="1" fill={c2} />
          <rect x="7" y="33" width="4" height="4" />
          <rect x="34" y="32" width="4" height="4" fill={c2} />
        </g>
      )}
    </svg>
  );
}

export function ForgePlateThumb({ motif, c1, c2 }: { motif: string; c1: string; c2: string }) {
  return (
    <svg viewBox="0 0 60 28" width="42" height="24" aria-hidden="true">
      <defs>
        <linearGradient id={`np-${motif}-${c1.slice(1)}`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={c1} stopOpacity="0.65" />
          <stop offset="100%" stopColor={c2} stopOpacity="0.95" />
        </linearGradient>
      </defs>
      <rect x="1" y="2" width="58" height="24" rx="4" fill={`url(#np-${motif}-${c1.slice(1)})`} />
      {(motif === "grid" || motif === "circuit") && (
        <path d="M22 6 H42 L48 14 H58 M30 22 H46 L52 12" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.2" fill="none" />
      )}
      {motif === "blossom" && (
        <g fill="#fff" fillOpacity="0.85">
          <circle cx="44" cy="9" r="3" />
          <circle cx="51" cy="18" r="3.5" />
          <circle cx="38" cy="19" r="2" />
        </g>
      )}
      {(motif === "stars" || motif === "prism") && (
        <g fill="#fff" fillOpacity="0.9">
          <circle cx="36" cy="9" r="1.4" />
          <circle cx="48" cy="18" r="2.0" />
          <circle cx="52" cy="8" r="1.3" />
        </g>
      )}
      {(motif === "waves" || motif === "embers" || motif === "aurora") && (
        <path d="M18 25 C28 11, 42 20, 58 8 L58 26 Z" fill="#fff" fillOpacity="0.28" />
      )}
    </svg>
  );
}

/* ---------- Avatar + Moldura Adaptativa + Proteção + Presença ---------- */
export const AvatarWithCosmetics = memo(function AvatarWithCosmetics({
  avatar,
  name,
  size = 36,
  cosmetics,
  presenceStatus,
  showPresence = false,
  dotCutout,
  className = "",
  speaking = false,
  animated = false,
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
  animated?: boolean;
}) {
  const wrapRef = useRef<HTMLSpanElement>(null);
  const shape = useAvatarShape();
  const deco = cosmetics?.avatar_deco;
  const discordFrame = deco ? discordFrameById.get(deco) : undefined;
  const isImageSrc = Boolean(
    avatar && (avatar.startsWith("data:") || avatar.startsWith("https://") || avatar.startsWith("http://") || /^\/[^/]/.test(avatar)),
  );
  const isAnimatedAvatarSrc = isImageSrc && /^(?:data:image\/(?:gif|apng);)|\.(?:gif|apng)(?:$|[?#])/i.test(avatar);
  const hasAnimatedAsset = Boolean(discordFrame?.animated || isAnimatedAvatarSrc || (deco && !discordFrame));
  const liveAnim = useInteractiveAnimation(wrapRef, hasAnimatedAsset, animated);
  const framePoster = useStaticPoster(
    discordFrame?.animated ? discordFrame.src : undefined,
    Boolean(discordFrame?.animated) && !liveAnim,
    160,
    160,
  );
  const avatarPoster = useStaticPoster(
    isAnimatedAvatarSrc ? avatar : undefined,
    isAnimatedAvatarSrc && !liveAnim,
    128,
    128,
  );

  const normalizedPresence: PresenceStatus =
    presenceStatus === "idle" || presenceStatus === "dnd"
      ? presenceStatus
      : presenceStatus === "online"
        ? "online"
        : "offline";

  const dotSize = Math.max(8, Math.round(size * 0.3));
  const initial = (!isImageSrc && avatar ? avatar : (name || "?").trim().charAt(0).toUpperCase()) || "?";
  const effectiveAvatarSrc = !liveAnim && isAnimatedAvatarSrc && avatarPoster ? avatarPoster : avatar;

  return (
    <span
      ref={wrapRef}
      className={`rc-avatar-wrap ${speaking ? "speak-ring" : ""} ${className}`}
      style={{ width: size, height: size, ...(dotCutout ? { "--rc-dot-cutout": dotCutout } as CSSProperties : {}) }}
    >
      {isImageSrc ? (
        <img
          src={effectiveAvatarSrc}
          alt=""
          className="av-img"
          style={{ width: size, height: size }}
          loading="lazy"
          decoding="async"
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
      {deco && renderAvatarDecorationLayer(deco, shape, liveAnim, framePoster)}
      {showPresence && (
        <span className="rc-avatar-presence-pin">
          <PresenceDot status={normalizedPresence} size={dotSize} />
        </span>
      )}
    </span>
  );
});

/* ---------- Discord-Accurate 4-State Presence Dot ---------- */
export const PresenceDot = memo(function PresenceDot({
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
});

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

export const StyledDisplayName = memo(function StyledDisplayName({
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
});

/* ---------- Member Row / Dock Animated Nameplates ---------- */
export const NameplateBackdrop = memo(function NameplateBackdrop({
  nameplate,
  animated = false,
}: {
  nameplate?: string;
  animated?: boolean;
}) {
  const layerRef = useRef<HTMLSpanElement>(null);
  const resolved = resolveForgeOrCatalog(nameplate, NAMEPLATES, "waves");
  const artUrl = resolved?.artUrl;
  const liveAnim = useInteractiveAnimation(layerRef, Boolean(artUrl), animated);
  const platePoster = useStaticPoster(artUrl, Boolean(artUrl) && !liveAnim, 320, 80);

  if (!resolved) return null;
  const { motif, c1, c2 } = resolved;
  const style = { "--rc-np1": c1, "--rc-np2": c2 } as CSSProperties;
  const effectiveArtUrl = !liveAnim && artUrl && platePoster ? platePoster : artUrl;

  return (
    <span ref={layerRef} className="rc-nameplate-layer" style={style} aria-hidden="true">
      {effectiveArtUrl ? (
        <>
          <span className="rc-nameplate-photo" style={{ backgroundImage: `url("${effectiveArtUrl}")` }} />
          <span className="rc-nameplate-ambient" />
        </>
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
});

/* ---------- Smooth Outer-Border & Corner Particle VFX Canvas ---------- */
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

    let w = 360;
    let h = 468;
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
      rot: number; vrot: number; phase: number; color: string; alpha: number; flip: number; side: "left" | "right" | "top" | "bottom";
    };

    const spawnRimPoint = (): { x: number; y: number; side: "left" | "right" | "top" | "bottom" } => {
      const lane = Math.random();
      const rimX = Math.min(26, w * 0.10);
      const rimY = Math.min(26, h * 0.10);
      if (lane < 0.34) return { x: Math.random() * rimX, y: Math.random() * h, side: "left" };
      if (lane < 0.68) return { x: w - Math.random() * rimX, y: Math.random() * h, side: "right" };
      if (lane < 0.84) return { x: Math.random() * w, y: Math.random() * rimY, side: "top" };
      return { x: Math.random() * w, y: h - Math.random() * rimY, side: "bottom" };
    };

    const count = hasArt ? 18 : 26;
    const particles: Particle[] = Array.from({ length: count }, (_, i) => {
      const pos = spawnRimPoint();
      return {
        x: pos.x,
        y: pos.y,
        side: pos.side,
        vx: (Math.random() - 0.5) * 0.32,
        vy: motif === "embers" ? -(0.55 + Math.random() * 0.9) : 0.4 + Math.random() * 0.8,
        size: motif === "petals" ? 4.2 + Math.random() * 4.2 : motif === "frost" ? 3.2 + Math.random() * 3.8 : 2.0 + Math.random() * 2.5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.04,
        phase: Math.random() * Math.PI * 2,
        color: i % 2 === 0 ? c1 : c2,
        alpha: 0.65 + Math.random() * 0.35,
        flip: Math.random() * Math.PI * 2,
      };
    });

    let t = 0;
    let raf = 0;

    const drawLightningBolt = (x1: number, y1: number, x2: number, y2: number, color: string, seed: number) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      const segs = 5;
      for (let s = 1; s < segs; s++) {
        const u = s / segs;
        const jx = Math.sin(seed * 7.3 + s * 4.1) * 7;
        const jy = Math.cos(seed * 5.7 + s * 3.7) * 7;
        ctx.lineTo(x1 + (x2 - x1) * u + jx, y1 + (y2 - y1) * u + jy);
      }
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 0.7;
      ctx.globalAlpha *= 0.8;
      ctx.stroke();
      ctx.restore();
    };

    const drawFrame = (stepTime: number) => {
      t = stepTime * 0.001;
      ctx.clearRect(0, 0, w, h);

      // Perimeter lightning arcs crackling strictly outside card frame border (`<24px` rim)
      if (motif === "cyber" || motif === "bolts") {
        const padEdge = 17;
        for (let b = 0; b < 4; b++) {
          const pulse = Math.sin(t * 5.4 + b * 2.1);
          if (pulse < 0.15) continue;
          ctx.globalAlpha = Math.min(0.9, (pulse - 0.15) * 1.1);
          const col = b % 2 === 0 ? c1 : c2;
          const phase = Math.floor(t * 8 + b);
          if (b === 0) {
            const xS = w * (0.28 + 0.18 * Math.sin(phase));
            drawLightningBolt(xS, padEdge, xS + 52, padEdge - 10, col, phase + 1);
          } else if (b === 1) {
            const yS = h * (0.36 + 0.2 * Math.cos(phase));
            drawLightningBolt(w - padEdge, yS, w - padEdge + 11, yS + 56, col, phase + 2);
          } else if (b === 2) {
            const xS = w * (0.55 - 0.2 * Math.cos(phase));
            drawLightningBolt(xS, h - padEdge, xS - 54, h - padEdge + 10, col, phase + 3);
          } else {
            const yS = h * (0.48 + 0.18 * Math.sin(phase));
            drawLightningBolt(padEdge, yS, padEdge - 11, yS - 48, col, phase + 4);
          }
        }
        ctx.globalAlpha = 1;
      }

      if (motif === "sigil" && !hasArt) {
        ctx.save();
        ctx.translate(w - 26, 26);
        ctx.rotate(t * 0.45);
        ctx.strokeStyle = c1;
        ctx.globalAlpha = 0.78;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2;
          ctx.lineTo(Math.cos(ang) * 18, Math.sin(ang) * 18);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      for (const p of particles) {
        if (!reduced) {
          p.x += p.vx + Math.sin(t * 1.4 + p.phase) * (motif === "petals" ? 0.35 : 0.18);
          p.y += p.vy;
          p.rot += p.vrot;
          p.flip += 0.045;
          if (p.y < -10 || p.y > h + 10 || p.x < -10 || p.x > w + 10) {
            const nxt = spawnRimPoint();
            p.x = nxt.x;
            p.y = motif === "embers" && (nxt.side === "left" || nxt.side === "right") ? h - 8 : nxt.y;
          }
        }

        // Only visible in the outer frame aura (card sits opaque inside at z-index 4)
        if (p.x > 24 && p.x < w - 24 && p.y > 24 && p.y < h - 24) continue;

        ctx.save();
        ctx.translate(p.x, p.y);
        const baseA = motif === "stars" ? 0.5 + 0.5 * Math.abs(Math.sin(t * 2.2 + p.phase)) : p.alpha;
        ctx.globalAlpha = baseA;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;

        if (motif === "petals") {
          ctx.rotate(p.rot);
          ctx.scale(1, Math.max(0.3, Math.abs(Math.cos(p.flip))));
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 4;
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.bezierCurveTo(p.size * 0.85, -p.size * 0.4, p.size * 0.75, p.size * 0.85, 0, p.size);
          ctx.bezierCurveTo(-p.size * 0.75, p.size * 0.85, -p.size * 0.85, -p.size * 0.4, 0, -p.size);
          ctx.fill();
        } else if (motif === "embers") {
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.82, 0, Math.PI * 2);
          ctx.fill();
        } else if (motif === "frost") {
          ctx.rotate(p.rot);
          ctx.lineWidth = 1.3;
          for (let a = 0; a < 3; a++) {
            ctx.rotate(Math.PI / 3);
            ctx.beginPath();
            ctx.moveTo(-p.size, 0);
            ctx.lineTo(p.size, 0);
            ctx.stroke();
          }
        } else if (motif === "cyber") {
          ctx.fillRect(-0.8, -p.size, 1.8, p.size * 2.4);
        } else if (motif === "pixel") {
          ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size);
        } else {
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 6;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.72, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    };

    const isPausedByFocus = () =>
      document.hidden ||
      root.hasAttribute("data-game-background") ||
      root.hasAttribute("data-window-occluded") ||
      root.dataset.perfAnimations === "off" ||
      root.dataset.uiMotion === "reduced";

    const tick = (now: number) => {
      raf = 0;
      if (isPausedByFocus()) return;
      drawFrame(now);
      raf = window.requestAnimationFrame(tick);
    };

    const syncLoop = () => {
      if (reduced || isPausedByFocus()) {
        if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
        return;
      }
      if (!raf) raf = window.requestAnimationFrame(tick);
    };

    let mo: MutationObserver | null = null;
    if (reduced) {
      drawFrame(1200);
    } else {
      drawFrame(1200);
      syncLoop();
      mo = new MutationObserver(syncLoop);
      mo.observe(root, {
        attributes: true,
        attributeFilter: ["data-game-background", "data-window-occluded", "data-perf-animations", "data-ui-motion", "class"],
      });
      document.addEventListener("visibilitychange", syncLoop);
    }

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      mo?.disconnect();
      document.removeEventListener("visibilitychange", syncLoop);
      ro?.disconnect();
    };
  }, [motif, c1, c2, hasArt]);

  return <canvas ref={canvasRef} className="rc-fx-canvas" aria-hidden="true" />;
}

/* ---------- Outward-Protruding Profile Effects Layer ---------- */
const PREVIEW_SEEDS = [
  { left: "10%", delay: "0s", dur: "6.4s", size: 8 },
  { left: "34%", delay: "1.4s", dur: "7.2s", size: 7 },
  { left: "66%", delay: "0.7s", dur: "5.9s", size: 9 },
  { left: "88%", delay: "2.1s", dur: "6.8s", size: 7 },
];

/* ---------- Crisp SVG Vector Corners for Procedural & Custom Forged Effects ---------- */
function HaloSvgCorners({ motif, c1, c2 }: { motif: string; c1: string; c2: string }) {
  const brackets: FxCornerKey[] = ["tl", "tr", "bl", "br"];
  return (
    <>
      {brackets.map((corner) => (
        <svg
          key={corner}
          viewBox="0 0 64 64"
          className={`rc-fx-corner rc-fx-corner--${corner} rc-fx-svg-corner`}
          aria-hidden="true"
        >
          <g
            transform={
              corner === "tl"
                ? "translate(64 0) scale(-1 1)"
                : corner === "br"
                  ? "translate(0 64) scale(1 -1)"
                  : corner === "bl"
                    ? "translate(64 64) scale(-1 -1)"
                    : undefined
            }
          >
            {motif === "pixel" ? (
              <path d="M12 10 H46 V16 H54 V52 H48 V22 H12 Z" fill={c1} fillOpacity="0.88" />
            ) : motif === "petals" || motif === "ribbons" ? (
              <g>
                <path d="M8 14 Q42 8 54 52" stroke={c1} strokeWidth="2.4" fill="none" strokeLinecap="round" />
                <ellipse cx="46" cy="14" rx="7" ry="4" transform="rotate(-25 46 14)" fill={c1} />
                <ellipse cx="52" cy="24" rx="6" ry="3.5" transform="rotate(20 52 24)" fill={c2} />
                <circle cx="34" cy="12" r="2.2" fill={c2} />
              </g>
            ) : motif === "embers" ? (
              <g>
                <path d="M12 14 C34 10, 52 14, 54 50" stroke={c1} strokeWidth="2.6" fill="none" strokeLinecap="round" />
                <path d="M48 8 C54 14, 58 22, 53 32 C50 22, 44 16, 48 8 Z" fill={c2} />
                <circle cx="38" cy="12" r="2.4" fill={c1} />
              </g>
            ) : motif === "sigil" || motif === "stars" || motif === "frost" ? (
              <g stroke={c1} fill="none" strokeWidth="2">
                <path d="M10 14 H48 L52 18 V54" strokeLinecap="round" />
                <circle cx="48" cy="16" r="7" stroke={c2} strokeWidth="1.5" />
                <polygon points="48,7 50.5,13.5 57,16 50.5,18.5 48,25 45.5,18.5 39,16 45.5,13.5" fill={c2} stroke="none" />
              </g>
            ) : (
              <g stroke={c1} fill="none" strokeWidth="2.2">
                <path d="M8 14 H44 L52 22 V56" strokeLinecap="square" />
                <path d="M22 10 H48 L56 18 V44" stroke={c2} strokeWidth="1.4" opacity="0.85" />
                <rect x="47" y="13" width="5" height="5" fill={c2} stroke="none" />
              </g>
            )}
          </g>
        </svg>
      ))}
    </>
  );
}

function AnimatedProfile({ id, duration, still }: { id: string; duration: number; still: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState("");
  useEffect(() => {
    const layer = ref.current;
    const card = layer?.parentElement;
    if (!layer || !card || still) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const root = document.documentElement;
    let visible = false;
    let enabled = false;
    let timer = 0;
    let pending: AbortController | undefined;
    let url = "";
    let data: Blob | undefined;
    const stop = () => {
      clearTimeout(timer);
      pending?.abort();
      pending = undefined;
      if (url) URL.revokeObjectURL(url);
      url = "";
      setSource("");
    };
    const play = async () => {
      if (!enabled || pending || url) return;
      const request = new AbortController();
      pending = request;
      try {
        if (!data) {
          const res = await fetch("/api/profile-effects/" + id + ".png", { signal: request.signal });
          if (!res.ok) return;
          data = await res.blob();
        }
        if (request.signal.aborted) return;
        // A fresh decoder per opening, even if another card shows the same cached APNG.
        url = URL.createObjectURL(data);
        setSource(url);
      } catch {
        // A failed download must leave the profile usable. Retry on pointer entry.
      } finally {
        if (pending === request) pending = undefined;
      }
    };
    const update = () => {
      const next = visible && !document.hidden && !motion.matches
        && !root.hasAttribute("data-game-background")
        && !root.hasAttribute("data-window-occluded")
        && root.dataset.uiMotion !== "reduced"
        && root.dataset.perfAnimations !== "off" && !root.matches(".rc-perf-reduced,.rc-perf-off");
      if (enabled === next) return;
      enabled = next;
      if (enabled) void play();
      else stop();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(layer);
    const preferences = new MutationObserver(update);
    preferences.observe(root, { attributes: true, attributeFilter: ["data-game-background", "data-window-occluded", "data-perf-animations", "data-ui-motion", "class"] });
    const onLoad = () => {
      clearTimeout(timer);
      timer = window.setTimeout(stop, duration + 100);
    };
    layer.addEventListener("load", onLoad, true);
    layer.addEventListener("error", stop, true);
    card.addEventListener("pointerenter", play);
    document.addEventListener("visibilitychange", update);
    motion.addEventListener("change", update);
    return () => {
      enabled = false;
      stop();
      layer.removeEventListener("load", onLoad, true);
      layer.removeEventListener("error", stop, true);
      observer.disconnect();
      preferences.disconnect();
      card.removeEventListener("pointerenter", play);
      document.removeEventListener("visibilitychange", update);
      motion.removeEventListener("change", update);
    };
  }, [id, duration, still]);
  return <div className="rc-profile-animation" ref={ref} aria-hidden="true">
    {(source || still) && <img alt="" draggable={false} decoding="async" src={still ? "/api/profile-effects/" + id + ".webp" : source} />}
  </div>;
}

export function ProfileEffectLayer({
  effect,
  variant = "mini",
  allowOverflow = false,
  lightweight = false,
}: {
  effect?: string;
  variant?: ProfileEffectVariant;
  allowOverflow?: boolean;
  lightweight?: boolean;
}) {
  const animation = effect && animatedById.get(effect);
  if (animation) return <AnimatedProfile key={animation.id} {...animation} still={lightweight || variant === "tile"} />;
  const resolved = resolveForgeOrCatalog(effect, PROFILE_EFFECTS, "stars");
  if (!resolved) return null;
  const { motif, c1, c2, fxPrefix, fxArchetype = "halo", fxCorners } = resolved;
  const style = { "--rc-fx1": c1, "--rc-fx2": c2 } as CSSProperties;
  const effVariant: ProfileEffectVariant = lightweight && variant === "mini" ? "tile" : variant;
  const hasCorners = Boolean(fxPrefix && fxCorners?.length);

  return (
    <div
      className={`rc-profile-fx ${allowOverflow ? "rc-profile-fx--overflow" : ""} ${hasCorners ? "rc-profile-fx--has-art" : ""}`}
      data-fx-variant={effVariant}
      data-fx-arch={fxArchetype}
      style={style}
      aria-hidden="true"
    >
      <div className="rc-fx-frame-ring" />
      {hasCorners &&
        fxCorners!.map((corner) => (
          <img
            key={corner}
            src={`${fxPrefix}-${corner}.webp`}
            className={`rc-fx-corner rc-fx-corner--${corner}`}
            alt=""
            draggable={false}
          />
        ))}
      {!hasCorners && <HaloSvgCorners motif={motif} c1={c1} c2={c2} />}
      {!lightweight && effVariant !== "tile" && effVariant !== "dm" && (
        <ProfileEffectCanvas motif={motif} c1={c1} c2={c2} hasArt={hasCorners} />
      )}
    </div>
  );
}
