import { useState, type SVGProps } from 'react';
import { playSound } from './sounds';

const QUOTES = [
  'Bora pra resenha?',
  'Solta o Radinho!',
  'Chama o squad!',
  'Tudo no mesmo lugar.',
  'Voz cristalina hoje!',
];

interface LogoProps extends SVGProps<SVGSVGElement> {
  size?: number;
  variant?: 'mark' | 'mascot';
}

/**
 * Ícone vetorizado minimalista do Rezenhex — boné, sorrisão e barbinha.
 * Mantém legibilidade de 18px (rail/header/logo) até 120px (mascote na Home).
 */
export function RezenhexLogo({ size = 24, variant = 'mark', className = '', ...rest }: LogoProps) {
  const isMascot = variant === 'mascot';
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      className={`rc-rezenhex-svg ${isMascot ? 'is-mascot' : 'is-mark'} ${className}`}
      aria-hidden="true"
      {...rest}
    >
      {/* Orelhas minimalistas */}
      <path d="M16 31.5c-2.5 0-3.5 1.8-3.5 4.2s1 4.2 3.5 4.2" stroke="currentColor" strokeWidth={isMascot ? 2.6 : 3} strokeLinecap="round" />
      <path d="M48 31.5c2.5 0 3.5 1.8 3.5 4.2s-1 4.2-3.5 4.2" stroke="currentColor" strokeWidth={isMascot ? 2.6 : 3} strokeLinecap="round" />

      {/* Rosto */}
      <path
        d="M16.5 24.8v11.7c0 9.6 6.6 16.5 15.5 16.5s15.5-6.9 15.5-16.5V24.8"
        fill={isMascot ? 'var(--bg-raise2, #1f2531)' : 'rgba(255,255,255,0.08)'}
        stroke="currentColor"
        strokeWidth={isMascot ? 2.7 : 3.1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Bonezinho (copa + botão + brilho + aba estilosa) */}
      <circle cx="31.5" cy="9.2" r="2.2" fill="currentColor" />
      <path
        d="M15.5 24c.5-8.4 7-12.8 16.2-12.8 9.2 0 15.5 4.4 16 12.8z"
        fill={isMascot ? 'var(--accent, #4b9eff)' : 'rgba(255,255,255,0.2)'}
        stroke="currentColor"
        strokeWidth={isMascot ? 2.6 : 3}
        strokeLinejoin="round"
      />
      {isMascot && (
        <path
          d="M20.5 18.2c2.2-3 5.8-4.5 10.6-4.5"
          stroke="rgba(255,255,255,0.58)"
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
      <path
        d="M14.4 24.2c12-3 26.8-2.6 39.8 1.2 1.7.5 1.3 2.5-.5 2.4-13.2-1.2-26-1.5-39.1-.8-1.4.1-1.7-2.4-.2-2.8z"
        fill="currentColor"
      />

      {/* Olhos expressivos */}
      <g className="rc-rz-eyes">
        <rect className="rc-rz-eye" x="22.8" y="29.8" width="4.4" height="6.2" rx="2.2" fill="currentColor" />
        <rect className="rc-rz-eye" x="36.8" y="29.8" width="4.4" height="6.2" rx="2.2" fill="currentColor" />
        {isMascot && (
          <>
            <circle cx="24.3" cy="31.6" r="1" fill="#fff" opacity="0.85" />
            <circle cx="38.3" cy="31.6" r="1" fill="#fff" opacity="0.85" />
          </>
        )}
      </g>

      {/* Sorrisão */}
      <path
        d="M22.2 39.6q9.8 2.2 19.6 0c-.8 5.2-4.8 8-9.8 8s-9-2.8-9.8-8z"
        fill="#f8fafc"
        stroke="currentColor"
        strokeWidth={isMascot ? 2.4 : 2.6}
        strokeLinejoin="round"
      />

      {/* Barbinha minimalista */}
      <path
        d="M25 50.6q7 2 14 0c-.4 4.2-3.2 6.2-7 6.2s-6.6-2-7-6.2z"
        fill="currentColor"
      />
      <path
        d="M20.2 46.2q1.8 2.6 4.2 3.6M43.8 46.2q-1.8 2.6-4.2 3.6"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Mascote animado do Rezenhex exibido no card de boas-vindas da tela Início.
 */
export function RezenhexMascot({ userName }: { userName: string }) {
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
      <div className="rc-mascot-aura" aria-hidden="true" />
      <span className="rc-mascot-bubble" key={quoteIdx}>
        {quoteIdx === 0 ? `Salve, ${userName}!` : QUOTES[quoteIdx]}
      </span>
      <button
        type="button"
        className={`rc-mascot-stage ${bouncing ? 'cheer' : ''}`}
        onClick={cheer}
        onAnimationEnd={() => setBouncing(false)}
        title="Clique no Rezenhex!"
        aria-label="Mascote Rezenhex — clique para interagir"
      >
        <RezenhexLogo size={96} variant="mascot" className="rc-rezenhex-animated" />
      </button>
      <div className="rc-mascot-tag">
        <strong>REZENHEX</strong>
        <span>Mascote oficial</span>
      </div>
    </div>
  );
}
