import { useEffect, useState } from 'react';

export type PerformancePreset = 'low' | 'medium' | 'default' | 'high' | 'custom';
export type PerfBlurMode = 'off' | 'optimized' | 'full';

export type PerformancePrefs = {
  preset: PerformancePreset;
  glassBlur: PerfBlurMode;
  animations: boolean;
  shadows: boolean;
  ambientEffects: boolean;
  autoEmbeds: boolean;
  reducedMedia: boolean;
  messageLimit: number; // 60 | 90 | 120 | 220
};

export const PERF_PRESET_VALUES: Record<Exclude<PerformancePreset, 'custom'>, Omit<PerformancePrefs, 'preset'>> = {
  low: {
    glassBlur: 'off',
    animations: false,
    shadows: false,
    ambientEffects: false,
    autoEmbeds: false,
    reducedMedia: true,
    messageLimit: 60,
  },
  medium: {
    glassBlur: 'off',
    animations: true,
    shadows: false,
    ambientEffects: false,
    autoEmbeds: true,
    reducedMedia: false,
    messageLimit: 90,
  },
  default: {
    glassBlur: 'optimized',
    animations: true,
    shadows: true,
    ambientEffects: true,
    autoEmbeds: true,
    reducedMedia: false,
    messageLimit: 120,
  },
  high: {
    glassBlur: 'full',
    animations: true,
    shadows: true,
    ambientEffects: true,
    autoEmbeds: true,
    reducedMedia: false,
    messageLimit: 220,
  },
};

export const DEFAULT_PERFORMANCE: PerformancePrefs = {
  preset: 'default',
  ...PERF_PRESET_VALUES.default,
};

export const PERF_PRESET_META: {
  id: Exclude<PerformancePreset, 'custom'>;
  label: string;
  badge: string;
  summary: string;
}[] = [
  {
    id: 'low',
    label: 'Baixo',
    badge: 'Máxima leveza',
    summary: 'Desativa desfoque, sombras, animações, efeitos extras e iframes automáticos para menor uso de RAM/CPU.',
  },
  {
    id: 'medium',
    label: 'Médio',
    badge: 'Equilibrado leve',
    summary: 'Mantém transições rápidas e prévias de links, mas desliga blur e sombras pesadas.',
  },
  {
    id: 'default',
    label: 'Padrão',
    badge: 'Recomendado',
    summary: 'Já otimizado de fábrica: preserva visuais e animações fluidas mantendo o consumo sob controle.',
  },
  {
    id: 'high',
    label: 'Alto',
    badge: 'Visual completo',
    summary: 'Libera vidro fosco total, efeitos atmosféricos extras, sombras completas e histórico maior na memória.',
  },
];

const STORAGE_KEY = 'resenhacast:performance';
const listeners = new Set<(prefs: PerformancePrefs) => void>();
let currentPerf: PerformancePrefs = loadPerformance();

export function normalizePerformance(raw: Partial<PerformancePrefs>): PerformancePrefs {
  const presetRaw = raw.preset;
  if (presetRaw === 'low' || presetRaw === 'medium' || presetRaw === 'default' || presetRaw === 'high') {
    const base = PERF_PRESET_VALUES[presetRaw];
    const normalized: PerformancePrefs = {
      preset: presetRaw,
      glassBlur:
        raw.glassBlur === 'off' || raw.glassBlur === 'optimized' || raw.glassBlur === 'full'
          ? raw.glassBlur
          : base.glassBlur,
      animations: typeof raw.animations === 'boolean' ? raw.animations : base.animations,
      shadows: typeof raw.shadows === 'boolean' ? raw.shadows : base.shadows,
      ambientEffects: typeof raw.ambientEffects === 'boolean' ? raw.ambientEffects : base.ambientEffects,
      autoEmbeds: typeof raw.autoEmbeds === 'boolean' ? raw.autoEmbeds : base.autoEmbeds,
      reducedMedia: typeof raw.reducedMedia === 'boolean' ? raw.reducedMedia : base.reducedMedia,
      messageLimit:
        raw.messageLimit === 60 || raw.messageLimit === 90 || raw.messageLimit === 120 || raw.messageLimit === 220
          ? raw.messageLimit
          : base.messageLimit,
    };
    const matchesPreset =
      normalized.glassBlur === base.glassBlur &&
      normalized.animations === base.animations &&
      normalized.shadows === base.shadows &&
      normalized.ambientEffects === base.ambientEffects &&
      normalized.autoEmbeds === base.autoEmbeds &&
      normalized.reducedMedia === base.reducedMedia &&
      normalized.messageLimit === base.messageLimit;
    return matchesPreset ? normalized : { ...normalized, preset: 'custom' };
  }

  return {
    preset: 'custom',
    glassBlur:
      raw.glassBlur === 'off' || raw.glassBlur === 'optimized' || raw.glassBlur === 'full'
        ? raw.glassBlur
        : DEFAULT_PERFORMANCE.glassBlur,
    animations: typeof raw.animations === 'boolean' ? raw.animations : DEFAULT_PERFORMANCE.animations,
    shadows: typeof raw.shadows === 'boolean' ? raw.shadows : DEFAULT_PERFORMANCE.shadows,
    ambientEffects: typeof raw.ambientEffects === 'boolean' ? raw.ambientEffects : DEFAULT_PERFORMANCE.ambientEffects,
    autoEmbeds: typeof raw.autoEmbeds === 'boolean' ? raw.autoEmbeds : DEFAULT_PERFORMANCE.autoEmbeds,
    reducedMedia: typeof raw.reducedMedia === 'boolean' ? raw.reducedMedia : DEFAULT_PERFORMANCE.reducedMedia,
    messageLimit:
      raw.messageLimit === 60 || raw.messageLimit === 90 || raw.messageLimit === 120 || raw.messageLimit === 220
        ? raw.messageLimit
        : DEFAULT_PERFORMANCE.messageLimit,
  };
}

export function loadPerformance(): PerformancePrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Partial<PerformancePrefs>;
    if (!raw || Object.keys(raw).length === 0) return DEFAULT_PERFORMANCE;
    return normalizePerformance(raw);
  } catch {
    return DEFAULT_PERFORMANCE;
  }
}

export function getPerformancePrefs(): PerformancePrefs {
  return currentPerf;
}

export function applyPerformance(prefs: PerformancePrefs): void {
  currentPerf = prefs;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.perfPreset = prefs.preset;
    root.dataset.perfBlur = prefs.glassBlur;
    root.dataset.perfAnimations = prefs.animations ? 'on' : 'off';
    root.dataset.perfShadows = prefs.shadows ? 'on' : 'off';
    root.dataset.perfAmbient = prefs.ambientEffects ? 'on' : 'off';
    root.dataset.perfMedia = prefs.reducedMedia ? 'eco' : 'normal';
  }
  for (const fn of listeners) fn(prefs);
}

export function makePresetPerformance(preset: Exclude<PerformancePreset, 'custom'>): PerformancePrefs {
  return { preset, ...PERF_PRESET_VALUES[preset] };
}

export function usePerformancePrefs(): PerformancePrefs {
  const [prefs, setPrefs] = useState<PerformancePrefs>(currentPerf);
  useEffect(() => {
    setPrefs(currentPerf);
    listeners.add(setPrefs);
    return () => {
      listeners.delete(setPrefs);
    };
  }, []);
  return prefs;
}
