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

export type AppearancePrefs = {
  accent: string; // 'theme' or '#rrggbb'
  radiusPx: number; // 0..22
  avatarShape: AvatarShape;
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
  radiusPx: 2,
  avatarShape: 'circle',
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
  { label: 'Índigo', color: '#6366f1' },
  { label: 'Roxo Neon', color: '#a855f7' },
  { label: 'Verde Toxic', color: '#22c55e' },
  { label: 'Turquesa', color: '#14b8a6' },
  { label: 'Rosa Coral', color: '#f43f5e' },
  { label: 'Laranja Âmbar', color: '#f59e0b' },
  { label: 'Ouro Solar', color: '#eab308' },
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

export function normalizeAppearance(raw: Partial<AppearancePrefs>): AppearancePrefs {
  const accent =
    typeof raw.accent === 'string' && (/^#[0-9a-fA-F]{6}$/.test(raw.accent) || raw.accent === 'theme')
      ? raw.accent
      : DEFAULT_APPEARANCE.accent;
  return {
    accent,
    radiusPx: Math.round(clamp(raw.radiusPx ?? DEFAULT_APPEARANCE.radiusPx, 0, 22)),
    avatarShape: raw.avatarShape === 'rounded' || raw.avatarShape === 'square' ? raw.avatarShape : 'circle',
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

  // Avatar shape
  const avatarRadius =
    prefs.avatarShape === 'square' ? '3px' : prefs.avatarShape === 'rounded' ? '26%' : '50%';
  s.setProperty('--ui-avatar-radius', avatarRadius);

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

  // Motion
  root.dataset.uiMotion = prefs.motion;
}
