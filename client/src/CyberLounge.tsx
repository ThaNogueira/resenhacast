import { memo } from 'react';
import { Avatar } from './components';
import { RezenhexLogo } from './Rezenhex';
import type { RadioState, Voice } from './community';
import { IcHeadphonesOff, IcMicOff, IcRadio } from './icons';
import { usePerformancePrefs } from './performance';

/** Floating 3D smoked-glass Y2K Lounge & Holographic CD Radinho Deck. */
export const CyberLounge = memo(function CyberLounge({
  peers,
  meId,
  avatarOf,
  radioActive,
  roomRadio,
  onSelectPeer,
  onOpenRadinho,
  onOpenCinema,
  cinemaActive,
}: {
  peers: Voice[];
  meId: string;
  avatarOf: (value: string, name: string) => string;
  radioActive: boolean;
  roomRadio: RadioState | null;
  onSelectPeer: (userId: string) => void;
  onOpenRadinho: () => void;
  onOpenCinema: () => void;
  cinemaActive: boolean;
}) {
  const perf = usePerformancePrefs();
  return (
    <div className="rc-lounge">
      {perf.ambientEffects && (
        <>
          <div className="rc-lounge-orb orb-a" aria-hidden="true" />
          <div className="rc-lounge-orb orb-b" aria-hidden="true" />
        </>
      )}

      <div className="rc-lounge-stage">
        {/* Smoked-glass 3D Lounge Pod with seated participants */}
        <div className="rc-lounge-pod">
          <div className="rc-pod-head">
            <RezenhexLogo size={20} variant="voice" />
            <span className="rc-pod-dot" />
            <span>Na sala agora · {peers.length}</span>
          </div>

          <div className="rc-sofa-seats">
            {peers.map((v) => {
              const isMe = v.userId === meId;
              return (
                <button
                  type="button"
                  key={v.userId}
                  className={`rc-lounge-seat ${v.speaking ? 'speaking' : ''} ${isMe ? 'me' : ''}`}
                  onClick={() => { if (!isMe) onSelectPeer(v.userId); }}
                  title={isMe ? `${v.name} (você)` : `Ajustar volume de ${v.name}`}
                >
                  <div className="rc-seat-avatar-wrap">
                    <Avatar avatar={avatarOf(v.avatar, v.name)} size={58} speaking={v.speaking} />
                    {(v.deafened || !v.mic) && (
                      <span className="rc-seat-badge" aria-label={v.deafened ? 'Ensurdecido' : 'Mutado'}>
                        {v.deafened ? <IcHeadphonesOff size={11} /> : <IcMicOff size={11} />}
                      </span>
                    )}
                  </div>
                  <span className="rc-seat-name">{isMe ? 'você' : v.name}</span>
                  {!isMe && <span className="rc-seat-tip">Ajustar som</span>}
                </button>
              );
            })}
          </div>

          <div className="rc-pod-rail" aria-hidden="true" />
        </div>

        {/* Image-1/3-inspired Glass Media Player Card for Radinho */}
        <button
          type="button"
          className={`rc-lounge-player-card ${radioActive ? 'playing' : ''}`}
          onClick={onOpenRadinho}
          title={roomRadio ? `Radinho: ${roomRadio.stationName}` : 'Abrir Radinho'}
          aria-label="Abrir Radinho"
        >
          <div className="rc-lounge-cd">
            <div className="rc-cd-disc">
              <div className="rc-cd-core" />
            </div>
          </div>
          <div className="rc-lounge-player-meta">
            <span className="rc-player-kicker">{radioActive ? 'TOCANDO AGORA' : 'RADINHO'}</span>
            <strong>{radioActive ? (roomRadio?.stationName || 'Rádio local') : 'Ligar o Radinho'}</strong>
            <div className="rc-deck-eq" aria-hidden="true">
              <span /><span /><span /><span /><span /><span /><span /><span /><span /><span />
            </div>
          </div>
          <span className="rc-lounge-orb-btn" aria-hidden="true">
            <IcRadio size={18} />
          </span>
        </button>
        <button type="button" className="rc-lounge-player-card" onClick={onOpenCinema} aria-label="Abrir Cineminha">
          <span className="rc-lounge-cd"><img src="/cinex.webp" width="38" alt="Cinex" /></span>
          <span className="rc-lounge-player-meta">
            <span className="rc-player-kicker">{cinemaActive ? 'EM EXIBIÇÃO' : 'CINEMINHA'}</span>
            <strong>{cinemaActive ? 'Cinex · Ao vivo' : 'Assistir juntos'}</strong>
          </span>
          <span className="rc-lounge-orb-btn" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z" /></svg>
          </span>
        </button>
      </div>
    </div>
  );
});
