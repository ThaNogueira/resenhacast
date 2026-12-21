import { useEffect, useRef, useState, type ReactNode } from 'react';

// One observer per scrolling panel. The margin has to be relative to the
// conversation, since an ancestor scroller clips the document viewport.
const pools = new WeakMap<Element, {
  observer: IntersectionObserver;
  listeners: Map<Element, (near: boolean) => void>;
}>();

function observe(node: HTMLElement, listener: (near: boolean) => void) {
  const root = node.closest('.rc-messages');
  if (!root || typeof IntersectionObserver === 'undefined') {
    listener(true);
    return;
  }
  let pool = pools.get(root);
  if (!pool) {
    const listeners = new Map<Element, (near: boolean) => void>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) listeners.get(entry.target)?.(entry.isIntersecting);
    }, { root, rootMargin: '420px 0px' });
    pool = { observer, listeners };
    pools.set(root, pool);
  }
  const { observer, listeners } = pool;
  listeners.set(node, listener);
  observer.observe(node);
  return () => {
    observer.unobserve(node);
    listeners.delete(node);
    if (!listeners.size) {
      observer.disconnect();
      pools.delete(root);
    }
  };
}

export function NearbyMedia({ children, estimate = 260 }: { children: ReactNode; estimate?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const height = useRef(estimate);
  useEffect(() => {
    const node = ref.current!;
    let timer: number | undefined;
    let interacted = false;
    // Cross-origin players cannot report playback reliably. Keep a player
    // that has taken keyboard/pointer focus until its message is removed.
    const rememberFrame = () => {
      if (document.activeElement instanceof HTMLIFrameElement && node.contains(document.activeElement)) interacted = true;
    };
    const stop = observe(node, near => {
      clearTimeout(timer);
      if (near) {
        // Skip players that leave the viewport during a burst or a fast scroll.
        if (!node.firstElementChild) timer = window.setTimeout(() => setMounted(true), 320);
        return;
      }
      if (!node.firstElementChild || interacted) return;
      timer = window.setTimeout(() => {
        rememberFrame();
        if (interacted || node.matches(':focus-within') || node.contains(document.fullscreenElement)) return;
        if (Array.from(node.querySelectorAll('video, audio')).some(media =>
          media instanceof HTMLMediaElement && (!media.paused || media.currentTime > 0 || media === document.pictureInPictureElement)
        )) return;
        height.current = node.getBoundingClientRect().height || estimate;
        setMounted(false);
      }, 300);
    });
    window.addEventListener('blur', rememberFrame);
    return () => {
      window.removeEventListener('blur', rememberFrame);
      clearTimeout(timer);
      stop?.();
    };
  }, [estimate]);
  return <div ref={ref} style={mounted ? undefined : { height: height.current }} className="rc-nearby-media">
    {mounted && children}
  </div>;
}
