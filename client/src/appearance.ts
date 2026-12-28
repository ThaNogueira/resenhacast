import type { Theme } from './components';

export type AvatarShape = 'circle' | 'rounded' | 'square';
export type ShadowLevel = 'none' | 'subtle' | 'medium' | 'strong';
export type ButtonStyle = 'glossy' | 'solid' | 'outline' | 'glass';
export type DensityMode = 'compact' | 'normal' | 'cozy' | 'spacious';
export type LayoutMode = 'docked' | 'floating';
export type MessageStyle = 'list' | 'cards';
export type MessageGap = 'tight' | 'normal' | 'relaxed';
export type FontPreset = 'futura' | 'system' | 'mono';
export type BlurLevel = 'off' | 'normal' | 'heavy';
export type BorderContrast = 'subtle' | 'normal' | 'bold';
export type MotionMode = 'normal' | 'snappy' | 'reduced';
export type AmbientBg =
  | 'none'
  | 'sakura'
  | 'sakura-night'
  | 'cyberpunk'
  | 'cyber-emerald'
  | 'galaxy'
  | 'magma'
  | 'blue-fire'
  | 'vaporwave'
  | 'frost-aurora'
  | 'souls'
  | 'hextech'
  | 'star-guardian'
  | 'shadow-isles';

export type RailStyle = 'squircle' | 'pill' | 'orb' | 'hex';
export type ChannelStyle = 'pill' | 'bar' | 'glass' | 'minimal';
export type ComposerStyle = 'floating' | 'docked' | 'neon';
export type PanelDivider = 'subtle' | 'crisp' | 'none';

export const AMBIENT_BG_OPTIONS: { id: AmbientBg; label: string; desc: string; thumb?: string }[] = [
  { id: 'none', label: 'Limpo', desc: 'Sem imagem de fundo' },
  { id: 'sakura', label: 'Santuário Sakura', desc: 'Flores e lanternas noturnas', thumb: '/cosmetics/bg-sakura.webp' },
  { id: 'sakura-night', label: 'Sakura Crepúsculo', desc: 'Cerejeiras sob luar violeta', thumb: '/cosmetics/bg-sakura-night.webp' },
  { id: 'cyberpunk', label: 'Tokyo Neon', desc: 'Chuva e hologramas cyber', thumb: '/cosmetics/bg-cyberpunk.webp' },
  { id: 'cyber-emerald', label: 'Shibuya Matrix', desc: 'Metrópole verde neon', thumb: '/cosmetics/bg-cyber-emerald.webp' },
  { id: 'galaxy', label: 'Buraco Negro', desc: 'Disco cósmico e nebulosas', thumb: '/cosmetics/bg-galaxy.webp' },
  { id: 'souls', label: 'Cinzas de Lothric', desc: 'Basalto sombrio e brasas douradas', thumb: '/cosmetics/bg-souls.webp' },
  { id: 'hextech', label: 'Piltover Hextech', desc: 'Ciano arcano e ouro real', thumb: '/cosmetics/bg-hextech.webp' },
  { id: 'star-guardian', label: 'Guardiã Estelar', desc: 'Nebulosa prismática estelar', thumb: '/cosmetics/bg-star-guardian.webp' },
  { id: 'shadow-isles', label: 'Ilhas das Sombras', desc: 'Névoa espectral esmeralda', thumb: '/cosmetics/bg-shadow-isles.webp' },
  { id: 'magma', label: 'Covil Magma', desc: 'Lava dourada vulcânica', thumb: '/cosmetics/bg-magma.webp' },
  { id: 'blue-fire', label: 'Chama Espectral', desc: 'Chamas azuis abissais', thumb: '/cosmetics/bg-blue-fire.webp' },
  { id: 'vaporwave', label: 'Synthwave 80s', desc: 'Horizonte retrowave neon', thumb: '/cosmetics/bg-vaporwave.webp' },
  { id: 'frost-aurora', label: 'Glaciar Boreal', desc: 'Horizonte polar azulado', thumb: '/cosmetics/bg-frost-aurora.webp' },
];

export type AppearancePrefs = {
  accent: string; // 'theme' or '#rrggbb'
  ambientBg: AmbientBg;
  ambientOpacity: number; // 12..60
  radiusPx: number; // 0..22
  avatarShape: AvatarShape;
  railStyle: RailStyle;
  channelStyle: ChannelStyle;
  composerStyle: ComposerStyle;
  panelDivider: PanelDivider;
  shadows: ShadowLevel;
  buttonDepth: boolean;
  buttonStyle: ButtonStyle;
  glowPercent: number; // 0..150
  density: DensityMode;
  layoutMode: LayoutMode;
  sidebarWidth: number; // 232..300
  messageStyle: MessageStyle;
  messageGap: MessageGap;
  fontSize: number; // 12..18
  fontPreset: FontPreset;
  blurLevel: BlurLevel;
  surfaceOpacity: number; // 72..100
  borderContrast: BorderContrast;
  motion: MotionMode;
};

export const DEFAULT_APPEARANCE: AppearancePrefs = {
  accent: 'theme',
  ambientBg: 'none',
  ambientOpacity: 28,
  radiusPx: 8,
  avatarShape: 'circle',
  railStyle: 'squircle',
  channelStyle: 'pill',
  composerStyle: 'floating',
  panelDivider: 'subtle',
  shadows: 'subtle',
  buttonDepth: false,
  buttonStyle: 'glossy',
  glowPercent: 100,
  density: 'normal',
  layoutMode: 'docked',
  sidebarWidth: 264,
  messageStyle: 'list',
  messageGap: 'normal',
  fontSize: 14,
  fontPreset: 'futura',
  blurLevel: 'normal',
  surfaceOpacity: 96,
  borderContrast: 'normal',
  motion: 'normal',
};

export const ACCENT_PRESETS: { label: string; color: string }[] = [
  { label: 'Ciano Resenha', color: '#39B9EB' },
  { label: 'Ciano Cyber', color: '#00f5d4' },
  { label: 'Hextech Azul', color: '#22d3ee' },
  { label: 'Índigo', color: '#6366f1' },
  { label: 'Lavanda', color: '#818cf8' },
  { label: 'Roxo Neon', color: '#a855f7' },
  { label: 'Magenta 80s', color: '#e879f9' },
  { label: 'Sakura', color: '#f472b6' },
  { label: 'Noxus Rubi', color: '#ef4444' },
  { label: 'Rosa Coral', color: '#f43f5e' },
  { label: 'Verde Toxic', color: '#22c55e' },
  { label: 'Ilhas Esmeralda', color: '#34d399' },
  { label: 'Lothric Âmbar', color: '#f59e0b' },
  { label: 'Ouro Imperial', color: '#fbbf24' },
  { label: 'Gelo Polar', color: '#7dd3fc' },
  { label: 'Prata Platina', color: '#cbd5e1' },
];

export type ThemePreviewPalette = {
  t: Theme;
  name: string;
  tagline: string;
  bg: string;
  rail: string;
  raise: string;
  raise2: string;
  text: string;
  dim: string;
  accent: string;
  ok: string;
  border: string;
};

export const THEME_MOCKUPS: ThemePreviewPalette[] = [
  {
    t: 'dark',
    name: 'Padrão (Slate)',
    tagline: 'Grafite escuro equilibrado',
    bg: '#121215',
    rail: '#141418',
    raise: '#19191f',
    raise2: '#22222a',
    text: '#FFFFFF',
    dim: 'rgba(255, 255, 255, 0.62)',
    accent: '#39B9EB',
    ok: '#39D89B',
    border: 'rgba(255, 255, 255, 0.12)',
  },
  {
    t: 'midnight',
    name: 'Meia-Noite Onyx',
    tagline: 'OLED profundo e safira cristalina',
    bg: '#080a0f',
    rail: '#0c1018',
    raise: '#111622',
    raise2: '#182032',
    text: '#f1f5ff',
    dim: 'rgba(205, 218, 245, 0.64)',
    accent: '#60a5fa',
    ok: '#34d399',
    border: 'rgba(96, 165, 250, 0.22)',
  },
  {
    t: 'crimson',
    name: 'Brasa Rubra',
    tagline: 'Obsidiana quente e rubi coral',
    bg: '#120a0d',
    rail: '#180e12',
    raise: '#211319',
    raise2: '#2c1921',
    text: '#fff2f5',
    dim: 'rgba(248, 210, 220, 0.65)',
    accent: '#f43f5e',
    ok: '#34d399',
    border: 'rgba(244, 63, 94, 0.24)',
  },
  {
    t: 'aurora',
    name: 'Aurora Boreal',
    tagline: 'Noite oceânica e verde esmeralda',
    bg: '#071112',
    rail: '#0b1819',
    raise: '#102123',
    raise2: '#172e31',
    text: '#edfcf9',
    dim: 'rgba(195, 242, 234, 0.64)',
    accent: '#22d38a',
    ok: '#39D89B',
    border: 'rgba(34, 211, 138, 0.24)',
  },
  {
    t: 'sakura',
    name: 'Sakura Velvet',
    tagline: 'Veludo ameixa e flor de cerejeira',
    bg: '#140b14',
    rail: '#1c101c',
    raise: '#251526',
    raise2: '#331c35',
    text: '#fff1f8',
    dim: 'rgba(249, 200, 228, 0.68)',
    accent: '#f472b6',
    ok: '#34d399',
    border: 'rgba(244, 114, 182, 0.28)',
  },
  {
    t: 'cyberpunk',
    name: 'Cyber Night',
    tagline: 'Índigo holográfico e ciano neon',
    bg: '#060a14',
    rail: '#0b1122',
    raise: '#111932',
    raise2: '#192447',
    text: '#ecfeff',
    dim: 'rgba(180, 235, 250, 0.68)',
    accent: '#00f5d4',
    ok: '#39ff14',
    border: 'rgba(0, 245, 212, 0.28)',
  },
  {
    t: 'sunset',
    name: 'Crepúsculo Solar',
    tagline: 'Púrpura entardecer e âmbar dourado',
    bg: '#130b14',
    rail: '#1b101b',
    raise: '#251624',
    raise2: '#331e30',
    text: '#fff7ed',
    dim: 'rgba(254, 215, 170, 0.66)',
    accent: '#fb923c',
    ok: '#34d399',
    border: 'rgba(251, 146, 60, 0.28)',
  },
  {
    t: 'abyss',
    name: 'Abismo Cósmico',
    tagline: 'Nebulosa azul e índigo estelar',
    bg: '#060713',
    rail: '#0b0d20',
    raise: '#11152e',
    raise2: '#191f42',
    text: '#eef2ff',
    dim: 'rgba(199, 210, 254, 0.66)',
    accent: '#818cf8',
    ok: '#34d399',
    border: 'rgba(129, 140, 248, 0.28)',
  },
  {
    t: 'royal',
    name: 'Ouro Imperial',
    tagline: 'Ébano fosco e ouro metálico',
    bg: '#0c0b09',
    rail: '#14120e',
    raise: '#1c1913',
    raise2: '#272219',
    text: '#fefce8',
    dim: 'rgba(253, 230, 138, 0.65)',
    accent: '#fbbf24',
    ok: '#34d399',
    border: 'rgba(251, 191, 36, 0.28)',
  },
  {
    t: 'emerald',
    name: 'Esmeralda Matrix',
    tagline: 'Floresta profunda e menta luminosa',
    bg: '#05100c',
    rail: '#081812',
    raise: '#0e241b',
    raise2: '#153327',
    text: '#ecfdf5',
    dim: 'rgba(167, 243, 208, 0.66)',
    accent: '#34d399',
    ok: '#4ade80',
    border: 'rgba(52, 211, 153, 0.28)',
  },
  {
    t: 'toxic',
    name: 'Toxic 2000',
    tagline: 'Carvão escuro e verde neon',
    bg: '#090d0a',
    rail: '#0c120d',
    raise: '#111a13',
    raise2: '#18251b',
    text: '#eef9f0',
    dim: 'rgba(208, 236, 214, 0.65)',
    accent: '#39ff14',
    ok: '#39ff14',
    border: 'rgba(57, 255, 20, 0.35)',
  },
  {
    t: 'violet',
    name: 'Luminous Violet',
    tagline: 'Roxo translúcido luminoso',
    bg: '#0b0914',
    rail: '#120e20',
    raise: '#18132b',
    raise2: '#231b3e',
    text: '#f5f2ff',
    dim: 'rgba(226, 214, 255, 0.65)',
    accent: '#a855f7',
    ok: '#34d399',
    border: 'rgba(190, 145, 255, 0.38)',
  },
  {
    t: 'souls',
    name: 'Cinzas de Lothric',
    tagline: 'Ferro forjado e brasas douradas',
    bg: '#0c0a09',
    rail: '#120f0d',
    raise: '#1a1512',
    raise2: '#241d18',
    text: '#fef3c7',
    dim: 'rgba(253, 230, 138, 0.68)',
    accent: '#f59e0b',
    ok: '#34d399',
    border: 'rgba(245, 158, 11, 0.28)',
  },
  {
    t: 'hextech',
    name: 'Piltover Hextech',
    tagline: 'Ouro mecânico e ciano arcano',
    bg: '#050c14',
    rail: '#08121e',
    raise: '#0c1a2a',
    raise2: '#12263c',
    text: '#ecfeff',
    dim: 'rgba(165, 243, 252, 0.68)',
    accent: '#22d3ee',
    ok: '#34d399',
    border: 'rgba(34, 211, 238, 0.28)',
  },
  {
    t: 'starguardian',
    name: 'Guardiã Estelar',
    tagline: 'Lilás crepúsculo e prisma rosa',
    bg: '#12081c',
    rail: '#180b24',
    raise: '#201030',
    raise2: '#2d1642',
    text: '#fdf4ff',
    dim: 'rgba(245, 208, 254, 0.70)',
    accent: '#f472b6',
    ok: '#34d399',
    border: 'rgba(244, 114, 182, 0.30)',
  },
  {
    t: 'noxus',
    name: 'Trono de Noxus',
    tagline: 'Aço sombrio e carmesim intenso',
    bg: '#0f0708',
    rail: '#140a0c',
    raise: '#1c0d10',
    raise2: '#281216',
    text: '#fef2f2',
    dim: 'rgba(254, 202, 202, 0.66)',
    accent: '#ef4444',
    ok: '#34d399',
    border: 'rgba(220, 38, 38, 0.30)',
  },
  {
    t: 'vaporwave',
    name: 'Synthwave 80s',
    tagline: 'Púrpura outrun e magenta neon',
    bg: '#0f0722',
    rail: '#150a2e',
    raise: '#1e0f3e',
    raise2: '#2a1654',
    text: '#faf5ff',
    dim: 'rgba(233, 213, 255, 0.70)',
    accent: '#e879f9',
    ok: '#2dd4bf',
    border: 'rgba(232, 121, 249, 0.30)',
  },
  {
    t: 'obsidian',
    name: 'Obsidiana Pura',
    tagline: 'Grafite neutro de estúdio',
    bg: '#08090b',
    rail: '#0d0f13',
    raise: '#13161b',
    raise2: '#1b1f26',
    text: '#f8fafc',
    dim: 'rgba(203, 213, 225, 0.66)',
    accent: '#cbd5e1',
    ok: '#34d399',
    border: 'rgba(203, 213, 225, 0.18)',
  },
  {
    t: 'light',
    name: 'Claro',
    tagline: 'Superfícies claras e nítidas',
    bg: '#eaeff6',
    rail: '#f7f9fc',
    raise: '#ffffff',
    raise2: '#edf2f8',
    text: '#141923',
    dim: 'rgba(20, 25, 35, 0.6)',
    accent: '#0ea5e9',
    ok: '#059669',
    border: 'rgba(20, 30, 48, 0.18)',
  },
  {
    t: 'contrast',
    name: 'Alto contraste',
    tagline: 'Preto puro e bordas marcadas',
    bg: '#000000',
    rail: '#050507',
    raise: '#0b0c10',
    raise2: '#141720',
    text: '#ffffff',
    dim: 'rgba(255, 255, 255, 0.84)',
    accent: '#7dd3fc',
    ok: '#4dff9e',
    border: 'rgba(255, 255, 255, 0.72)',
  },
];

const STORAGE_KEY = 'resenhacast:appearance';

const clamp = (n: number, min: number, max: number) =>
  Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;

const VALID_AMBIENT_BGS = new Set<AmbientBg>([
  'none', 'sakura', 'sakura-night', 'cyberpunk', 'cyber-emerald', 'galaxy',
  'magma', 'blue-fire', 'vaporwave', 'frost-aurora', 'souls', 'hextech',
  'star-guardian', 'shadow-isles',
]);

export function normalizeAppearance(raw: Partial<AppearancePrefs>): AppearancePrefs {
  const accent =
    typeof raw.accent === 'string' && (/^#[0-9a-fA-F]{6}$/.test(raw.accent) || raw.accent === 'theme')
      ? raw.accent
      : DEFAULT_APPEARANCE.accent;
  const ambientBg = raw.ambientBg && VALID_AMBIENT_BGS.has(raw.ambientBg) ? raw.ambientBg : 'none';
  return {
    accent,
    ambientBg,
    ambientOpacity: Math.round(clamp(raw.ambientOpacity ?? DEFAULT_APPEARANCE.ambientOpacity, 12, 60)),
    radiusPx: Math.round(clamp(raw.radiusPx ?? DEFAULT_APPEARANCE.radiusPx, 0, 22)),
    avatarShape: raw.avatarShape === 'rounded' || raw.avatarShape === 'square' ? raw.avatarShape : 'circle',
    railStyle:
      raw.railStyle === 'pill' || raw.railStyle === 'orb' || raw.railStyle === 'hex'
        ? raw.railStyle
        : 'squircle',
    channelStyle:
      raw.channelStyle === 'bar' || raw.channelStyle === 'glass' || raw.channelStyle === 'minimal'
        ? raw.channelStyle
        : 'pill',
    composerStyle:
      raw.composerStyle === 'docked' || raw.composerStyle === 'neon'
        ? raw.composerStyle
        : 'floating',
    panelDivider:
      raw.panelDivider === 'crisp' || raw.panelDivider === 'none'
        ? raw.panelDivider
        : 'subtle',
    shadows:
      raw.shadows === 'none' || raw.shadows === 'medium' || raw.shadows === 'strong'
        ? raw.shadows
        : 'subtle',
    buttonDepth: Boolean(raw.buttonDepth ?? DEFAULT_APPEARANCE.buttonDepth),
    buttonStyle:
      raw.buttonStyle === 'solid' || raw.buttonStyle === 'outline' || raw.buttonStyle === 'glass'
        ? raw.buttonStyle
        : 'glossy',
    glowPercent: Math.round(clamp(raw.glowPercent ?? DEFAULT_APPEARANCE.glowPercent, 0, 150)),
    density:
      raw.density === 'compact' || raw.density === 'cozy' || raw.density === 'spacious'
        ? raw.density
        : 'normal',
    layoutMode: raw.layoutMode === 'floating' ? 'floating' : 'docked',
    sidebarWidth: Math.round(clamp(raw.sidebarWidth ?? DEFAULT_APPEARANCE.sidebarWidth, 232, 300)),
    messageStyle: raw.messageStyle === 'cards' ? 'cards' : 'list',
    messageGap: raw.messageGap === 'tight' || raw.messageGap === 'relaxed' ? raw.messageGap : 'normal',
    fontSize: Math.round(clamp(raw.fontSize ?? DEFAULT_APPEARANCE.fontSize, 12, 18)),
    fontPreset: raw.fontPreset === 'system' || raw.fontPreset === 'mono' ? raw.fontPreset : 'futura',
    blurLevel: raw.blurLevel === 'off' || raw.blurLevel === 'heavy' ? raw.blurLevel : 'normal',
    surfaceOpacity: Math.round(clamp(raw.surfaceOpacity ?? DEFAULT_APPEARANCE.surfaceOpacity, 72, 100)),
    borderContrast:
      raw.borderContrast === 'subtle' || raw.borderContrast === 'bold' ? raw.borderContrast : 'normal',
    motion: raw.motion === 'snappy' || raw.motion === 'reduced' ? raw.motion : 'normal',
  };
}

export function loadAppearance(): AppearancePrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Partial<AppearancePrefs>;
    return normalizeAppearance(raw);
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function countCustomAppearanceChanges(prefs: AppearancePrefs, theme: Theme): number {
  let count = theme === 'dark' ? 0 : 1;
  (Object.keys(DEFAULT_APPEARANCE) as (keyof AppearancePrefs)[]).forEach((k) => {
    if (prefs[k] !== DEFAULT_APPEARANCE[k]) count += 1;
  });
  return count;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shiftHex(rgb: [number, number, number], delta: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v + delta)));
  return `rgb(${c(rgb[0])}, ${c(rgb[1])}, ${c(rgb[2])})`;
}

const ACCENT_PROPS = [
  '--accent',
  '--accent-neon',
  '--accent-hover',
  '--accent-rgb',
  '--accent-soft',
  '--accent-glow',
  '--accent-fg',
  '--icon',
] as const;

const THEME_SURFACE_BASE: Record<Theme, { rail: [number, number, number]; raise: [number, number, number]; raise2: [number, number, number] }> = {
  dark: { rail: [15, 16, 22], raise: [20, 22, 29], raise2: [27, 30, 40] },
  midnight: { rail: [12, 16, 24], raise: [17, 22, 34], raise2: [24, 32, 50] },
  souls: { rail: [18, 15, 13], raise: [26, 21, 18], raise2: [36, 29, 24] },
  hextech: { rail: [8, 18, 30], raise: [12, 26, 42], raise2: [18, 38, 60] },
  starguardian: { rail: [24, 11, 36], raise: [32, 16, 48], raise2: [45, 22, 66] },
  noxus: { rail: [20, 10, 12], raise: [28, 13, 16], raise2: [40, 18, 22] },
  vaporwave: { rail: [21, 10, 46], raise: [30, 15, 62], raise2: [42, 22, 84] },
  obsidian: { rail: [13, 15, 19], raise: [19, 22, 27], raise2: [27, 31, 38] },
  sakura: { rail: [28, 16, 28], raise: [37, 21, 38], raise2: [51, 28, 53] },
  cyberpunk: { rail: [11, 17, 34], raise: [17, 25, 50], raise2: [25, 36, 71] },
  crimson: { rail: [24, 14, 18], raise: [33, 19, 25], raise2: [44, 25, 33] },
  aurora: { rail: [11, 24, 25], raise: [16, 33, 35], raise2: [23, 46, 49] },
  sunset: { rail: [27, 16, 27], raise: [37, 22, 36], raise2: [51, 30, 48] },
  abyss: { rail: [11, 13, 32], raise: [17, 21, 46], raise2: [25, 31, 66] },
  royal: { rail: [20, 18, 14], raise: [28, 25, 19], raise2: [39, 34, 25] },
  emerald: { rail: [8, 24, 18], raise: [14, 36, 27], raise2: [21, 51, 39] },
  toxic: { rail: [12, 18, 13], raise: [17, 26, 19], raise2: [24, 37, 27] },
  violet: { rail: [18, 14, 32], raise: [24, 19, 43], raise2: [35, 27, 62] },
  light: { rail: [255, 255, 255], raise: [255, 255, 255], raise2: [240, 244, 250] },
  contrast: { rail: [5, 5, 7], raise: [11, 12, 16], raise2: [20, 23, 32] },
};

export function applyAppearance(prefs: AppearancePrefs, theme: Theme): void {
  const root = document.documentElement;
  const s = root.style;

  // Persist
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore quota */
  }

  // Accent override or clear to let active theme control it
  if (prefs.accent !== 'theme' && /^#[0-9a-fA-F]{6}$/.test(prefs.accent)) {
    const rgb = hexToRgb(prefs.accent);
    const luma = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    const glowAlpha = ((0.38 * prefs.glowPercent) / 100).toFixed(2);
    s.setProperty('--accent', shiftHex(rgb, -14));
    s.setProperty('--accent-neon', prefs.accent);
    s.setProperty('--accent-hover', shiftHex(rgb, 24));
    s.setProperty('--accent-rgb', `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`);
    s.setProperty('--accent-soft', `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.17)`);
    s.setProperty('--accent-glow', `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${glowAlpha})`);
    s.setProperty('--accent-fg', luma > 0.62 ? '#070a10' : '#ffffff');
    s.setProperty('--icon', shiftHex(rgb, 34));
  } else {
    for (const p of ACCENT_PROPS) s.removeProperty(p);
    if (prefs.glowPercent !== 100) {
      const pal = THEME_MOCKUPS.find((m) => m.t === theme) || THEME_MOCKUPS[0];
      const rgb = hexToRgb(pal.accent);
      const glowAlpha = ((0.38 * prefs.glowPercent) / 100).toFixed(2);
      s.setProperty('--accent-glow', `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${glowAlpha})`);
    }
  }

  // Radii tokens
  const r = prefs.radiusPx;
  s.setProperty('--ui-radius-xs', `${Math.max(0, Math.round(r * 0.75))}px`);
  s.setProperty('--ui-radius', `${r}px`);
  s.setProperty('--ui-radius-card', `${Math.min(26, Math.round(r * 1.15 + (r >= 6 ? 2 : 0)))}px`);
  s.setProperty('--ui-radius-btn', `${Math.min(24, r)}px`);
  s.setProperty('--radius', `${r}px`);

  // Avatar shape & HUD chrome presets
  const avatarRadius =
    prefs.avatarShape === 'square' ? '3px' : prefs.avatarShape === 'rounded' ? '26%' : '50%';
  s.setProperty('--ui-avatar-radius', avatarRadius);
  root.dataset.uiAvatarShape = prefs.avatarShape;
  root.dataset.uiRailStyle = prefs.railStyle;
  root.dataset.uiChannelStyle = prefs.channelStyle;
  root.dataset.uiComposerStyle = prefs.composerStyle;
  root.dataset.uiPanelDivider = prefs.panelDivider;

  // Shadows & 3D tactile depth
  root.dataset.uiShadow = prefs.shadows;
  root.dataset.uiDepth = prefs.buttonDepth ? '3d' : 'flat';
  root.dataset.uiBtnStyle = prefs.buttonStyle;
  root.dataset.uiGlow = prefs.glowPercent === 0 ? 'off' : 'on';

  const shadowMap: Record<ShadowLevel, string> = {
    none: 'none',
    subtle: '0 6px 18px rgba(0, 0, 0, 0.24)',
    medium: '0 10px 28px rgba(0, 0, 0, 0.42), 0 2px 6px rgba(0, 0, 0, 0.28)',
    strong: '0 18px 46px rgba(0, 0, 0, 0.65), 0 4px 12px rgba(0, 0, 0, 0.42)',
  };
  s.setProperty('--ui-elevation', shadowMap[prefs.shadows]);

  // Density & layout
  root.dataset.uiDensity = prefs.density;
  root.dataset.uiLayout = prefs.layoutMode;
  root.dataset.uiMsgStyle = prefs.messageStyle;
  root.dataset.uiMsgGap = prefs.messageGap;
  s.setProperty('--ui-sidebar-w', `${prefs.sidebarWidth}px`);

  // Typography
  s.setProperty('--ui-chat-font-size', `${prefs.fontSize}px`);
  if (prefs.fontPreset === 'system') {
    s.setProperty('--font-display', 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif');
    s.setProperty('--font-body', 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif');
  } else if (prefs.fontPreset === 'mono') {
    s.setProperty('--font-display', '"JetBrains Mono", ui-monospace, monospace');
    s.setProperty('--font-body', '"JetBrains Mono", ui-monospace, monospace');
  } else {
    s.removeProperty('--font-display');
    s.removeProperty('--font-body');
  }

  // Glass blur & surface opacity
  const blurMap: Record<BlurLevel, string> = {
    off: '0px',
    normal: '16px',
    heavy: '28px',
  };
  s.setProperty('--ui-blur', blurMap[prefs.blurLevel]);
  root.dataset.uiBlur = prefs.blurLevel;

  if (prefs.surfaceOpacity !== DEFAULT_APPEARANCE.surfaceOpacity) {
    const base = THEME_SURFACE_BASE[theme] || THEME_SURFACE_BASE.dark;
    const alpha = (prefs.surfaceOpacity / 100).toFixed(2);
    s.setProperty('--bg-rail', `rgba(${base.rail.join(', ')}, ${alpha})`);
    s.setProperty('--bg-raise', `rgba(${base.raise.join(', ')}, ${alpha})`);
    s.setProperty('--bg-raise2', `rgba(${base.raise2.join(', ')}, ${Math.min(1, prefs.surfaceOpacity / 100 + 0.03).toFixed(2)})`);
  } else {
    s.removeProperty('--bg-rail');
    s.removeProperty('--bg-raise');
    s.removeProperty('--bg-raise2');
  }

  // Border contrast
  root.dataset.uiBorder = prefs.borderContrast;
  if (prefs.borderContrast === 'subtle') {
    s.setProperty('--border', theme === 'light' ? 'rgba(20, 30, 48, 0.06)' : 'rgba(255, 255, 255, 0.04)');
    s.setProperty('--border-strong', theme === 'light' ? 'rgba(20, 30, 48, 0.13)' : 'rgba(255, 255, 255, 0.08)');
  } else if (prefs.borderContrast === 'bold') {
    s.setProperty('--border', theme === 'light' ? 'rgba(20, 30, 48, 0.24)' : 'rgba(255, 255, 255, 0.20)');
    s.setProperty('--border-strong', theme === 'light' ? 'rgba(20, 30, 48, 0.42)' : 'rgba(255, 255, 255, 0.34)');
  } else {
    s.removeProperty('--border');
    s.removeProperty('--border-strong');
  }

  // Motion & Ambient Artwork Backdrop
  root.dataset.uiMotion = prefs.motion;
  root.dataset.uiAmbient = prefs.ambientBg;
  s.setProperty('--ui-ambient-opacity', (prefs.ambientOpacity / 100).toFixed(2));
  if (prefs.ambientBg !== 'none') {
    s.setProperty('--ui-ambient-url', `url("/cosmetics/bg-${prefs.ambientBg}.webp")`);
  } else {
    s.removeProperty('--ui-ambient-url');
  }
}
