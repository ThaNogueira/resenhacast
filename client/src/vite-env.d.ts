/// <reference types="vite/client" />

export interface DesktopScreenSource {
  id: string;
  name: string;
  kind: 'screen' | 'window';
  thumbnail: string;
  appIcon: string;
  directHeight?: number;
}

export interface DesktopUpdaterState {
  state: 'idle' | 'checking' | 'downloading' | 'ready' | 'installing';
  version: string;
  availableVersion?: string;
  percent?: number;
}

export interface DesktopDetectedGame {
  id: string;
  exe: string;
  name: string;
  details?: string;
  startedAt: number;
  steamAppId?: string;
  extraCount?: number;
  iconDataUrl?: string;
}

export interface DesktopGamesState {
  enabled: boolean;
  current: DesktopDetectedGame | null;
  candidates: { exe: string }[];
  customGames: { id: string; exe: string; name: string; addedAt: number; disabled: boolean }[];
  disabledIds: string[];
}

export interface ResenhaDesktopBridge {
  isDesktop: boolean;
  windowVideo?: {
    direct?: boolean;
    start(sourceId: string, id: string, options?: {
      mode: 'wgc' | 'dxgi'; width: number; height: number; fps: number;
    }): Promise<boolean>;
    stop(id: string): void;
  };
  monitorGame?: (callback: (cpu: number, gpu: number) => void) => () => void;
  reportScreenStats?: (encoded: number, sent: number, queueMs: number, level: number, reason: string, codec: string, cpu: number, gpu: number,
    metrics?: { input: number; width: number; height: number; encodeMs: number; hw: number; kbps: number; budget: number; game: number }) => void;
  reportVoiceClock?: (path: string, percent: number, reason: string) => void;
  reportVoiceTransport?: (upstream: number, lost: number, concealed: number, jitter: number) => void;
  setDiscordCall?: (call: { server: string; channel: string; startedAt: number; streaming: boolean; people: number } | null) => void;
  games?: {
    getState: () => Promise<DesktopGamesState>;
    scanNow: () => Promise<DesktopGamesState>;
    setEnabled: (enabled: boolean) => Promise<DesktopGamesState>;
    addCustom: (exe: string, name: string) => Promise<DesktopGamesState>;
    removeCustom: (exe: string) => Promise<DesktopGamesState>;
    toggleDisabled: (id: string, disabled: boolean) => Promise<DesktopGamesState>;
    onActivity: (cb: (activity: DesktopDetectedGame | null) => void) => () => void;
  };
  platform: string;
  deepLink?: {
    consume: () => Promise<string>;
    onOpen: (cb: (url: string) => void) => () => void;
  };
  getVersion: () => Promise<string>;
  openExternal?: (url: string) => Promise<boolean>;
  focusWindow?: () => void;
  clearCache?: () => Promise<boolean>;
  setBadge?: (count: number, dataUrl: string) => void;
  getScreenSources: () => Promise<DesktopScreenSource[]>;
  selectScreenSource: (sourceId: string, withAudio: boolean) => Promise<boolean>;
  loopback?: {
    start: (
      sourceId: string,
      opts?: { audioMode?: 'no-comms' | 'app' | 'system'; audioTargetSourceId?: string; directPCM?: boolean },
    ) => Promise<{ ok: boolean; reason?: string; fallback?: boolean }>;
    stop: () => Promise<boolean>;
    onData: (cb: (chunk: Uint8Array) => void) => () => void;
  };
  windowControls: {
    minimize: () => void;
    maximize: () => void;
    close: () => void;
    isMaximized: () => Promise<boolean>;
    onMaximizeChange: (cb: (maximized: boolean) => void) => () => void;
    getVisibility?: () => Promise<{ occluded: boolean; focused: boolean }>;
    onVisibilityChange?: (cb: (state: { occluded: boolean; focused: boolean }) => void) => () => void;
  };
  updater: {
    getState: () => Promise<DesktopUpdaterState>;
    checkNow: () => Promise<DesktopUpdaterState>;
    installNow: () => void;
    onStatus: (cb: (state: DesktopUpdaterState) => void) => () => void;
  };
}

declare global {
  interface Window {
    resenhaDesktop?: ResenhaDesktopBridge;
  }
}
