/**
 * Gerenciamento centralizado dos assets oficiais e paleta do Resenha Cast.
 * Todos os arquivos apontam para /assets/resenhacast/ extraídos do kit oficial.
 */

export const BRAND_COLORS = {
  cyan: '#39B9EB',
  background: '#121215',
  white: '#FFFFFF',
  online: '#39D89B',
  notification: '#39B9EB',
} as const;

export const BRAND_ASSETS = {
  mascot: {
    dark: '/assets/resenhacast/01-mascote/mascote-principal-dark.svg',
    light: '/assets/resenhacast/01-mascote/mascote-principal-light.svg',
    transparent: '/assets/resenhacast/01-mascote/mascote-principal-transparent.svg',
    compact: '/assets/resenhacast/01-mascote/mascote-recorte-justo.svg',
  },
  appIcon: {
    cyan: '/assets/resenhacast/02-app-icons/app-icon-cyan.svg',
    roundedDark: '/assets/resenhacast/02-app-icons/app-icon-rounded-dark.svg',
    avatarCircularDark: '/assets/resenhacast/02-app-icons/avatar-circular-dark.svg',
  },
  vertical: {
    dark: '/assets/resenhacast/03-logo-vertical/logo-vertical-dark.svg',
    light: '/assets/resenhacast/03-logo-vertical/logo-vertical-light.svg',
    transparent: '/assets/resenhacast/03-logo-vertical/logo-vertical-transparent.svg',
    transparentLightUi: '/assets/resenhacast/03-logo-vertical/logo-vertical-transparent-light-ui.svg',
  },
  horizontal: {
    dark: '/assets/resenhacast/04-logo-horizontal/logo-horizontal-dark.svg',
    light: '/assets/resenhacast/04-logo-horizontal/logo-horizontal-light.svg',
    transparent: '/assets/resenhacast/04-logo-horizontal/logo-horizontal-transparent.svg',
    transparentLightUi: '/assets/resenhacast/04-logo-horizontal/logo-horizontal-transparent-light-ui.svg',
    stackedTransparent: '/assets/resenhacast/04-logo-horizontal/logo-horizontal-texto-empilhado-transparent.svg',
    mascotRight: '/assets/resenhacast/04-logo-horizontal/logo-horizontal-mascote-direita.svg',
  },
  wordmark: {
    horizontalTransparent: '/assets/resenhacast/05-wordmarks/wordmark-horizontal-transparent.svg',
    horizontalTransparentLightUi: '/assets/resenhacast/05-wordmarks/wordmark-horizontal-transparent-light-ui.svg',
    verticalTransparent: '/assets/resenhacast/05-wordmarks/wordmark-vertical-transparent.svg',
    verticalTransparentLightUi: '/assets/resenhacast/05-wordmarks/wordmark-vertical-transparent-light-ui.svg',
  },
  contextual: {
    chat: '/assets/resenhacast/06-icones-interface/mascote-chat.svg',
    voice: '/assets/resenhacast/06-icones-interface/mascote-voz.svg',
    online: '/assets/resenhacast/06-icones-interface/mascote-online.svg',
    notification: '/assets/resenhacast/06-icones-interface/mascote-notificacao.svg',
    notificationPng: '/assets/resenhacast/06-icones-interface/mascote-notificacao.png',
  },
  web: {
    faviconSvg: '/assets/resenhacast/07-web/favicon.svg',
    faviconIco: '/assets/resenhacast/07-web/favicon.ico',
    faviconPng: '/assets/resenhacast/07-web/favicon.png',
    icon192: '/assets/resenhacast/07-web/icon-192x192.png',
    icon512: '/assets/resenhacast/07-web/icon-512x512.png',
  },
} as const;

export function isLightUiTheme(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.dataset.theme === 'light';
}
