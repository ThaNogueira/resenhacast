import { useLayoutEffect, useRef, useState } from 'react';
import { IcVolume, IcVolumeOff } from './icons';
import type { ServerSticker } from './community';

let silenceCurrent: (() => void) | undefined;

export function stickerText(st: ServerSticker) {
  return `[sticker${st.mime === 'video/mp4' ? '-sound' : ''}:${st.id}:${st.name.replace(/\]/g, '') || 'Figurinha'}]`;
}

export function StickerPreview({ st }: { st: ServerSticker }) {
  return st.mime === 'video/mp4'
    ? <video src={st.url + '#t=0.01'} aria-label={st.name + ' com som'} muted playsInline preload="metadata" />
    : <img src={st.url} alt={st.name} loading="lazy" />;
}

export function SoundSticker({ src, name, info }: { src: string; name: string; info: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const loops = useRef(0);
  const [audible, setAudible] = useState(false);
  function silence() {
    if (ref.current) ref.current.muted = true;
    if (silenceCurrent === silence) silenceCurrent = undefined;
    setAudible(false);
  }
  useLayoutEffect(() => {
    const el = ref.current!;
    const stop = () => {
      if (!el.muted) silenceCurrent?.();
      el.muted = true;
      el.pause();
    };
    let visible = false;
    function update() {
      if (visible && !document.hidden) void el.play().catch(() => {});
      else stop();
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(el);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
      stop();
    };
  }, []);
  function toggle() {
    const el = ref.current!;
    if (!el.muted) return silenceCurrent?.();
    silenceCurrent?.();
    silenceCurrent = silence;
    loops.current = 0;
    el.currentTime = 0;
    el.muted = false;
    setAudible(true);
    void el.play().catch(() => { if (silenceCurrent === silence) silence(); });
  }
  const label = audible ? 'Silenciar figurinha' : 'Ativar som da figurinha';
  return <>
    <button type="button" className="rc-chat-sticker-btn" title={name} onClick={info}>
      <video ref={ref} src={src} playsInline muted={!audible} preload="none" disablePictureInPicture
        onError={() => { if (audible) silenceCurrent?.(); }}
        onEnded={event => {
          const el = event.currentTarget;
          if (!el.muted && ++loops.current >= 3) silenceCurrent?.();
          el.currentTime = 0;
          void el.play().catch(() => {});
        }} />
    </button>
    <button type="button" className="rc-sticker-sound" aria-pressed={audible} aria-label={label} title={label} onClick={toggle}>
      {audible ? <IcVolume size={16} /> : <IcVolumeOff size={16} />}
    </button>
  </>;
}
