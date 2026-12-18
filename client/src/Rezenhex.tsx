import { memo, useState, type CSSProperties } from 'react';
import { BRAND_ASSETS, isLightUiTheme } from './brand';
import { playSound } from './sounds';

const QUOTES = [
  'Bora pra resenha?',
  'Solta o Radinho!',
  'Chama o squad!',
  'Tudo no mesmo lugar.',
  'Voz cristalina hoje!',
];

export type BrandVariant =
  | 'mark'
  | 'mascot'
  | 'horizontal'
  | 'vertical'
  | 'chat'
  | 'voice'
  | 'online'
  | 'notification'
  | 'app-icon';

interface LogoProps {
  size?: number;
  variant?: BrandVariant;
  className?: string;
  alt?: string;
  style?: CSSProperties;
}

export function resolveBrandSrc(variant: BrandVariant): string {
  const light = isLightUiTheme();
  switch (variant) {
    case 'horizontal':
      return light ? BRAND_ASSETS.horizontal.transparentLightUi : BRAND_ASSETS.horizontal.transparent;
    case 'vertical':
      return light ? BRAND_ASSETS.vertical.transparentLightUi : BRAND_ASSETS.vertical.transparent;
    case 'mascot':
      return BRAND_ASSETS.mascot.transparent;
    case 'chat':
      return BRAND_ASSETS.contextual.chat;
    case 'voice':
      return BRAND_ASSETS.contextual.voice;
    case 'online':
      return BRAND_ASSETS.contextual.online;
    case 'notification':
      return BRAND_ASSETS.contextual.notification;
    case 'app-icon':
      return BRAND_ASSETS.appIcon.roundedDark;
    case 'mark':
    default:
      return BRAND_ASSETS.mascot.compact;
  }
}

/**
 * Componente oficial da marca Resenha Cast — utiliza exclusivamente os SVGs
 * oficiais do kit sem deformação nem fundos duplicados.
 */
export const RezenhexLogo = memo(function RezenhexLogo({
  size = 24,
  variant = 'mark',
  className = '',
  alt = '',
  style,
}: LogoProps) {
  const src = resolveBrandSrc(variant);
  const isWide = variant === 'horizontal' || variant === 'vertical';
  return (
    <img
      src={src}
      alt={alt}
      aria-hidden={alt ? undefined : true}
      draggable={false}
      decoding="async"
      className={`rc-brand-img is-${variant} ${className}`.trim()}
      style={{
        height: size,
        width: isWide ? 'auto' : size,
        objectFit: 'contain',
        display: 'block',
        flexShrink: 0,
        userSelect: 'none',
        ...style,
      }}
    />
  );
});

/**
 * Mascote oficial exibido no card de boas-vindas da tela Início.
 */
export const RezenhexMascot = memo(function RezenhexMascot({ userName }: { userName: string }) {
  const [quoteIdx, setQuoteIdx] = useState(0);
  const [bouncing, setBouncing] = useState(false);

  function cheer() {
    setQuoteIdx(i => (i + 1) % QUOTES.length);
    setBouncing(false);
    requestAnimationFrame(() => setBouncing(true));
    playSound('reaction');
  }

  return (
    <div className="rc-mascot-card">
      <span className="rc-mascot-bubble" key={quoteIdx}>
        {quoteIdx === 0 ? `Salve, ${userName}!` : QUOTES[quoteIdx]}
      </span>
      <button
        type="button"
        className={`rc-mascot-stage ${bouncing ? 'cheer' : ''}`}
        onClick={cheer}
        onAnimationEnd={() => setBouncing(false)}
        title="Clique no mascote do Resenha Cast!"
        aria-label="Mascote oficial do Resenha Cast — clique para interagir"
      >
        <RezenhexLogo size={96} variant="mascot" className="rc-rezenhex-animated" />
      </button>
      <div className="rc-mascot-tag">
        <strong>RESENHA CAST</strong>
        <span>Símbolo oficial</span>
      </div>
    </div>
  );
});
