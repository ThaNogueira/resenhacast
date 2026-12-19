import { useEffect, useRef, useState } from 'react';
import { IcExpand, IcVolume } from './icons';
import type { CinemaState, Video } from './Cineminha';

export function clock(seconds: number) {
  const n = Math.max(0, Math.floor(seconds));
  const pad = (v: number) => String(v).padStart(2, '0');
  return (n >= 3600 ? Math.floor(n / 3600) + ':' : '') + pad(Math.floor(n / 60) % 60) + ':' + pad(n % 60);
}

type Props = {
  session: NonNullable<CinemaState['session']>;
  video: Video;
  base: string;
  offset: number;
  control: (command: string, position?: number) => void;
  request: (height: number) => Promise<void>;
};
export default function CinemaPlayer({ session: s, video: v, base, offset, control, request }: Props) {
  const media = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [volume, setVolume] = useState(0.65);
  const [quality, setQuality] = useState(() => {
    const lighter = v.qualities.find((q) => q.height === 720 && q.status === 'ready');
    if (lighter && (!v.original || v.height > 1080 || window.innerWidth < 700)) return '720';
    return v.original ? 'original' : String(v.qualities.find((q) => q.status === 'ready')?.height);
  });
  const [pending, setPending] = useState<number>();
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState(false);
  const [position, setPosition] = useState(s.position);
  const [scrub, setScrub] = useState<number>();
  const wanted = v.qualities.find((q) => q.height === pending);
  useEffect(() => {
    if (wanted?.status === 'ready') {
      setQuality(String(wanted.height));
      setPending(undefined);
    }
  }, [wanted]);
  useEffect(() => {
    if (media.current) media.current.volume = volume;
  }, [volume, quality]);
  useEffect(() => {
    setBlocked(false);
    setError(false);
  }, [quality]);
  useEffect(() => {
    const el = media.current!;
    let disposed = false,
      starting = false;
    function align() {
      const target = Math.min(
        s.duration,
        Math.max(0, s.position + (s.playing ? (Date.now() + offset - s.at) / 1000 : 0)),
      );
      setPosition(target);
      if (!s.playing && !el.paused) el.pause();
      if (!el.readyState || el.seeking || el.error) return;
      const delta = target - el.currentTime;
      const ended = target >= s.duration;
      if (Math.abs(delta) > (s.playing ? 0.65 : 0.08) && (!s.playing || el.paused || el.readyState >= 3))
        el.currentTime = target;
      const speed =
        s.playing && Math.abs(delta) > 0.12 && Math.abs(delta) < 0.65 ? 1 + Math.sign(delta) * 0.045 : 1;
      if (el.playbackRate !== speed) el.playbackRate = speed;
      if (!s.playing || ended) {
        el.pause();
        return;
      }
      if (el.paused && !blocked && !starting) {
        starting = true;
        void el
          .play()
          .catch((err) => {
            if (!disposed && err.name !== 'AbortError') setBlocked(true);
          })
          .finally(() => {
            starting = false;
          });
      }
    }
    el.addEventListener('loadedmetadata', align);
    el.addEventListener('canplay', align);
    document.addEventListener('visibilitychange', align);
    const timer = setInterval(align, 600);
    align();
    return () => {
      disposed = true;
      clearInterval(timer);
      el.removeEventListener('loadedmetadata', align);
      el.removeEventListener('canplay', align);
      document.removeEventListener('visibilitychange', align);
    };
  }, [s, offset, quality, blocked]);
  function change(value: string) {
    if (value === 'original' || v.qualities.some((q) => String(q.height) === value && q.status === 'ready')) {
      setQuality(value);
      setPending(undefined);
    } else {
      setPending(Number(value));
      void request(Number(value)).catch(() => setPending(undefined));
    }
  }
  return (
    <div className="cin-player" ref={frame}>
      <div className="cin-screen">
        <video
          key={quality}
          ref={media}
          src={base + '/' + quality}
          playsInline
          preload="auto"
          onError={() => setError(true)}
        />
        {error ? (
          <span>Não foi possível reproduzir. Escolha outra qualidade.</span>
        ) : (
          blocked &&
          s.playing && (
            <button
              className="rc-primary"
              onClick={() => {
                void media.current
                  ?.play()
                  .then(() => setBlocked(false))
                  .catch(() => setError(true));
              }}
            >
              Entrar na sessão
            </button>
          )
        )}
      </div>
      <div className="cin-controls">
        <input
          aria-label="Posição da sala"
          type="range"
          min="0"
          max={s.duration}
          step="0.1"
          value={scrub ?? position}
          onChange={(e) => setScrub(Number(e.currentTarget.value))}
          onPointerUp={(e) => {
            control('seek', Number(e.currentTarget.value));
            setScrub(undefined);
          }}
          onPointerCancel={() => setScrub(undefined)}
          onBlur={() => setScrub(undefined)}
          onKeyUp={() => {
            if (scrub !== undefined) control('seek', scrub);
            setScrub(undefined);
          }}
        />
        <div className="cin-row">
          <button className="rc-primary" onClick={() => control(s.playing ? 'pause' : 'play')}>
            {s.playing ? 'Pausar' : 'Reproduzir'}
          </button>
          <time>
            {clock(scrub ?? position)} / {clock(s.duration)}
          </time>
          <span className="cin-grow" />
          <div className="cin-volume">
            <IcVolume size={16} />
            <input
              type="range"
              min="0"
              max="1"
              step=".01"
              aria-label="Meu volume"
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
            />
          </div>
          <select aria-label="Minha qualidade" value={quality} onChange={(e) => change(e.target.value)}>
            {v.original && <option value="original">Original · {v.height}p</option>}
            {v.qualities.map((q) => (
              <option key={q.height} value={q.height}>
                {q.height}p
                {q.status === 'ready'
                  ? ''
                  : q.status === 'failed'
                    ? ' · tentar novamente'
                    : q.status === 'available'
                      ? ' · preparar'
                      : ' · na fila'}
              </option>
            ))}
          </select>
          {document.fullscreenEnabled && (
            <button
              className="rc-icon"
              aria-label="Tela cheia"
              onClick={() =>
                document.fullscreenElement ? document.exitFullscreen() : frame.current?.requestFullscreen()
              }
            >
              <IcExpand size={17} />
            </button>
          )}
        </div>
        {pending && (
          <small>
            {wanted?.status === 'failed'
              ? 'Falha na conversão. Confira o espaço livre.'
              : 'Preparando ' + pending + 'p para você. A troca será automática.'}
          </small>
        )}
      </div>
    </div>
  );
}
