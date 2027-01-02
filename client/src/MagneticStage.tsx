import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { MediaVideo, DEFAULT_PREFS, type PeerAudioPrefs } from './components';
import { ViewerBadge } from './StreamBadge';
import { AvatarWithCosmetics, StyledDisplayName } from './cosmetics';
import type { Voice, StreamViewer, UserCosmetics } from './community';
import type { MediaRoom } from './livekit';
import { IcCam, IcScreen, IcPin, IcExpand, IcMinimize, IcPip, IcVolume, IcVolumeOff, IcEye, IcGrid, IcMore, IcClose, IcCheck, IcRefresh, IcChevronDown, IcMicOff, IcMic, IcStar, IcTrash, IcPlus, IcStop, IcTheater } from './icons';
import { preset, prune, add, allKeys, zone, dock, clamp, resize, compute, modes, type Shape, type Grip, type Mode, type Box, type Zone } from './layoutEngine';
import './magnet.css';
type Props = {
  streamViewers: Record<string, StreamViewer[]>;
  cosmeticsByUser?: Record<string, UserCosmetics>;
  avatarOf: (value: string, name: string) => string;
  onOpenParticipantMenu: (v: Voice, point: {
    x: number;
    y: number;
  }) => void;
  onRestorePip?: () => void;
  showSelfPreview: boolean;
  onSelfPreview: (show: boolean) => void;
  callPeers: Voice[];
  userId: string;
  local: MediaRoom;
  watchedStreams: string[];
  pipStreamKey: string | null;
  channelId: string;
  cinemaActive: boolean;
  cinemaRef: (e: HTMLDivElement | null) => void;
  audioPrefs: Record<string, PeerAudioPrefs>;
  onSetPeerAudio: (id: string, v: Partial<PeerAudioPrefs>) => void;
  onWatchStream: (id: string) => void;
  onUnwatchStream: (id: string) => void;
  onMinimizeToPip: (id: string) => void;
  onOpenVolumeModal: (id: string) => void;
  fullscreen: boolean;
  toggleFullscreen: () => void;
  folded: boolean;
  classic: () => void;
  closePopovers: () => void;
};
type State = {
  mode: Mode;
  shape: Shape | null;
  hide: string[];
  pins: string[];
  filter: 'all' | 'people' | 'screens';
  voice: boolean;
  cols: number;
  gap: number;
  cover: string[];
  lead: string;
};
type Source = {
  k: string;
  v?: Voice;
  screen: boolean;
  name: string;
  playing: boolean;
  cin?: boolean;
};
type Saved = {
  name: string;
  state: State;
};
const fresh: State = {
  mode: 'auto',
  shape: null,
  hide: [],
  pins: [],
  filter: 'all',
  voice: false,
  cols: 3,
  gap: 9,
  cover: [],
  lead: ''
};
const toggle = (arr: string[], k: string) => arr.includes(k) ? arr.filter(a => a !== k) : [...arr, k];
const css = (b: Box) => ({
  left: b.x,
  top: b.y,
  width: b.w,
  height: b.h
});
const storage = (key: string, value?: unknown) => {
  try {
    if (value !== undefined) localStorage.setItem(key, JSON.stringify(value));
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
};
const toPercent = (b: Box, w: number, h: number) => ({
  x: b.x / w,
  y: b.y / h,
  w: b.w / w,
  h: b.h / h
});
function glyph(name: string, size = 16) {
  const d: Record<string, string> = {
    back: 'M9 5L3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
    lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 15v2',
    unlock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0M12 15v2',
    eye: 'M3 3l18 18M9 5.5q7-2 13 6.5l-3 4M5 7l-3 5q6 9 14 6M9 10a3 3 0 0 0 4 5',
    grab: 'M8 5h.1M16 5h.1M8 12h.1M16 12h.1M8 19h.1M16 19h.1',
    save: 'M4 3H17l4 4v14H3V3zM8 3v6h8V3M8 21v-7h8v7',
    mag: 'M5 5v9a7 7 0 0 0 14 0V5h-5v9a2 2 0 0 1-4 0V5zM5 9h5M14 9h5',
    help: 'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20M9 9a3 3 0 1 1 4 3c-1 .6-1 1-1 2M12 17h.01',
    fit: 'M3 9V4h5M16 4h5v5M21 15v5h-5M8 20H3v-5M7 9h10v6H7z'
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'grab' ? 3.6 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d[name]} /></svg>;
}
function Mini({
  mode
}: {
  mode: Mode;
}) {
  const ids = mode === 'duo' || mode === 'stack' ? ['a', 'b'] : mode === 'auto' ? ['a', 'b', 'person:1', 'person:2', 'person:3'] : mode === 'cinema' ? ['a'] : mode === 'pip' ? ['a', 'b', 'c'] : mode === 'rows' || mode === 'multi' ? ['a', 'b', 'c', 'd', 'e', 'f'] : ['a', 'b', 'c', 'd'];
  const p = preset(mode, ids, mode === 'multi' ? 2.5 : 1.75, mode === 'rows' ? 2 : 3);
  const boxes = compute(p, 540, 300, 19).boxes;
  return <svg viewBox="0 0 540 300" aria-hidden>{Object.values(boxes).map((b, i) => <rect key={i} x={b.x + 6} y={b.y + 6} width={b.w - 12} height={b.h - 12} rx="19" fill="currentColor" opacity={!i ? 1 : .56} stroke="#181b22" strokeWidth="9" />)}</svg>;
}
function Btn({
  name,
  click,
  children,
  active,
  disabled,
  cls = ''
}: {
  name: string;
  click: () => void;
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  cls?: string;
}) {
  return <button type="button" aria-label={name} title={name} aria-pressed={active} className={'mg-btn ' + cls} disabled={disabled} onClick={click}>{children}</button>;
}
function arranged(st: State, ids: string[], asp: number) {
  if (!st.shape) return preset(st.mode, ids, asp, st.cols);
  let s = prune(st.shape, ids);
  for (const id of ids) if (!allKeys(s).includes(id)) s = add(s, id, asp);
  return s;
}
function floating(s: Shape, k: string, b: Box) {
  const left = prune(s, allKeys(s).filter(a => a !== k));
  left.floats[k] = b;
  return left;
}
const hint = {
  left: 'Dividir à esquerda',
  right: 'Dividir à direita',
  top: 'Dividir acima',
  bottom: 'Dividir abaixo',
  center: 'Trocar telas',
  tl: 'Flutuar no canto',
  tr: 'Flutuar no canto',
  bl: 'Flutuar no canto',
  br: 'Flutuar no canto'
};
export function MagneticStage(p: Props) {
  const idKey = 'rc:magnet:2:' + p.userId + ':' + p.channelId;
  const [st, setSt] = useState<State>(() => storage(idKey) || fresh);
  const [saved, setSaved] = useState<Saved[]>(() => storage(idKey + ':saved') || []);
  const [fav, setFav] = useState<Mode[]>(() => storage(idKey + ':fav') || ['auto', 'right']);
  const [recent, setRecent] = useState<Mode[]>(() => storage(idKey + ':recent') || []);
  const [lastHidden, setLastHidden] = useState('');
  const [panel, setPanel] = useState(''),
    [lock, setLock] = useState(false),
    [zoom, setZoom] = useState(''),
    [peek, setPeek] = useState<Mode | null>(null);
  const [saveName, setSaveName] = useState(''),
    [toast, setToast] = useState(''),
    [tab, setTab] = useState('all'),
    [raised, setRaised] = useState('');
  const [drag, setDrag] = useState(''),
    [preview, setPreview] = useState<{
      box: Box;
      label: string;
    } | null>(null);
  const [dims, setDims] = useState({
      w: 900,
      h: 560
    }),
    [moving, setMoving] = useState(false);
  const area = useRef<HTMLDivElement>(null),
    wrap = useRef<HTMLDivElement>(null);
  const nodes = useRef(new Map<string, HTMLElement>()),
    undo = useRef<State[]>([]),
    last = useRef<Record<string, Box>>({});
  const cancel = useRef<null | (() => void)>(null),
    timer = useRef(0),
    hover = useRef(0);
  const {
      w,
      h
    } = dims,
    asp = w / h;
  useLayoutEffect(() => {
    wrap.current?.querySelector('.mg-recover-list')?.scrollTo?.({
      left: 0
    });
  }, [st.hide]);
  const sources: Source[] = [];
  for (const v of p.callPeers) if (v.screen) sources.push({
    k: 'screen:' + v.userId,
    v,
    name: v.userId === p.userId ? 'Sua tela' : v.name,
    screen: true,
    playing: p.watchedStreams.includes('screen:' + v.userId)
  });
  if (p.cinemaActive) sources.push({
    k: 'cinema:' + p.channelId,
    cin: true,
    name: 'Cinex',
    screen: true,
    playing: p.watchedStreams.includes('cinema:' + p.channelId)
  });
  const feeds = sources.length;
  for (const v of p.callPeers) sources.push({
    k: 'person:' + v.userId,
    v,
    name: v.userId === p.userId ? v.name + ' (você)' : v.name,
    screen: false,
    playing: true
  });
  function selected(state: State) {
    const a = sources.filter(s => s.playing && p.pipStreamKey !== s.k && !state.hide.includes(s.k) && (s.screen ? state.filter !== 'people' : state.filter !== 'screens' && (s.v?.cam || state.voice)));
    return a.map(s => s.k).sort((a, b) => Number(b === state.lead) - Number(a === state.lead) || Number(state.pins.includes(b)) - Number(state.pins.includes(a)));
  }
  const ids = selected(st);
  const suspend = sources.filter(s => s.screen && s.playing && s.v && s.k !== p.pipStreamKey && !ids.includes(s.k)).map(s => s.v!.userId);
  const suspended = useRef<string[]>([]);
  useEffect(() => {
    for (const id of suspended.current) if (!suspend.includes(id)) p.local.setScreenHidden(id, false);
    for (const id of suspend) if (!suspended.current.includes(id)) p.local.setScreenHidden(id, true);
    suspended.current = suspend;
  }, [JSON.stringify(suspend), p.local]);
  useEffect(() => () => {
    for (const id of suspended.current) p.local.setScreenHidden(id, false);
    suspended.current = [];
  }, [p.local]);
  const shape = arranged(st, ids, asp);
  const individual = zoom && ids.includes(zoom) ? zoom : st.mode === 'cinema' ? ids[0] : '';
  const view = peek ? preset(peek, peek === 'cinema' ? ids.slice(0, 1) : ids, asp, st.cols) : individual ? {
    tree: individual,
    floats: {}
  } : shape;
  const {
    boxes,
    grips
  } = compute(view, w, h, st.gap);
  const note = (t: string) => {
    setToast(t);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(''), 2300);
  };
  const close = () => {
    clearTimeout(hover.current);
    setPanel('');
    setPeek(null);
  };
  const open = (n: string) => {
    p.closePopovers();
    close();
    if (panel !== n) setPanel(n);
  };
  function record(state = st) {
    undo.current = [...undo.current.slice(-34), state];
  }
  function change(d: Partial<State>, stay = false) {
    record();
    setLastHidden('');
    setToast('');
    setSt({
      ...st,
      ...d
    });
    setZoom('');
    if (!stay) close();
  }
  function custom(shape: Shape) {
    change({
      mode: 'custom',
      shape
    });
  }
  function back() {
    const u = undo.current.pop();
    if (u) {
      setLastHidden('');
      setToast('');
      setSt(u);
      setZoom('');
      close();
    }
  }
  function choose(mode: Mode) {
    if (lock) return;
    if (mode === 'cinema' && ids.length) {
      setZoom(ids[0]);
      close();
    } else change({
      mode,
      shape: null
    });
    const r = [mode, ...recent.filter(m => m !== mode)].slice(0, 5);
    setRecent(r);
    storage(idKey + ':recent', r);
  }
  function magnify(k: string) {
    if (st.mode === 'cinema' && !zoom) {
      setSt({
        ...st,
        mode: 'auto'
      });
      return;
    }
    setZoom(k === zoom ? '' : k);
    close();
  }
  function float(k: string) {
    if (shape.floats[k]) {
      custom(add(prune(shape, ids.filter(i => i !== k)), k, asp));
      return;
    }
    const r = Math.min(.4, .43 / asp * 16 / 9),
      n = Object.keys(shape.floats).length % 4;
    custom(floating(shape, k, {
      x: .98 - r - n * .044,
      y: .97 - r * asp * 9 / 16 - n * .05,
      w: r,
      h: r * asp * 9 / 16
    }));
  }
  // Hiding is local. Only an explicit request to watch can start a new stream.
  function visibility(s: Source) {
    const id = s.k,
      show = !ids.includes(id);
    if (show && p.pipStreamKey === id) p.onRestorePip?.();else if (show && !s.playing) p.onWatchStream(id);
    const hide = show ? st.hide.filter(k => k !== id) : [...st.hide, id];
    change({
      hide,
      ...(show ? {
        filter: 'all' as const,
        voice: st.voice || !s.screen && !s.v?.cam
      } : {}),
      ...(st.mode === 'cinema' ? {
        mode: 'auto' as const,
        shape: null
      } : {})
    }, panel === 'feeds');
    if (!show) {
      setLastHidden(id);
      note(kind(s) + ' de ' + s.name + ' fora do layout');
    }
  }
  function focus(k: string) {
    change({
      lead: k,
      mode: 'right',
      shape: null
    });
  }
  function sound(s: Source) {
    if (s.cin || !s.v || s.v.userId === p.userId) return null;
    const id = s.v.userId;
    const pref = p.audioPrefs[id] || DEFAULT_PREFS;
    const mute = pref.screenMuted || !pref.screenVol;
    return <div className="mg-sound">
   <Btn name={mute ? 'Ativar som de ' + s.name : 'Silenciar ' + s.name} click={() => p.onSetPeerAudio(id, {
        screenMuted: !mute,
        screenVol: pref.screenVol || 100
      })}>{mute ? <IcVolumeOff size={16} /> : <IcVolume size={16} />}</Btn>
   <input type="range" min={0} max={200} aria-label={'Volume de ' + s.name} value={mute ? 0 : pref.screenVol} onChange={e => p.onSetPeerAudio(id, {
        screenVol: +e.target.value,
        screenMuted: false
      })} /><span>{mute ? 0 : pref.screenVol}%</span>
  </div>;
  }
  useEffect(() => {
    if (!moving) storage(idKey, st);
  }, [st, moving, idKey]);
  useLayoutEffect(() => {
    const el = area.current!;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (w > 0 && h > 0) setDims({
        w,
        h
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const shell = wrap.current!.parentElement!;
    if (!(p.fullscreen || individual) || panel || moving || drag) return;
    let t = 0;
    let lastInput = 0;
    function sleep() {
      t = 0;
      const remaining = 3200 - (performance.now() - lastInput);
      if (remaining > 0) t = window.setTimeout(sleep, Math.ceil(remaining));
      else if (!shell.querySelector('.rc-call-menu,.rc-stage-sb,.rc-call-controls:hover,input:focus'))
        shell.classList.add('mg-asleep');
    }
    function wake() {
      lastInput = performance.now();
      if (t) return;
      shell.classList.remove('mg-asleep');
      t = window.setTimeout(sleep, 3200);
    }
    wake();
    shell.addEventListener('pointermove', wake);
    shell.addEventListener('pointerdown', wake);
    shell.addEventListener('keydown', wake);
    return () => {
      clearTimeout(t);
      shell.classList.remove('mg-asleep');
      shell.removeEventListener('pointermove', wake);
      shell.removeEventListener('pointerdown', wake);
      shell.removeEventListener('keydown', wake);
    };
  }, [p.fullscreen, individual, panel, drag, moving]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (cancel.current) cancel.current();else if (panel) close();else if (zoom) setZoom('');else if (st.mode === 'cinema') choose('auto');else return;
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      if ((e.target as HTMLElement)?.closest('input,textarea,[contenteditable=true]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !lock && !cancel.current) {
        e.preventDefault();
        back();
      }
    }
    function outside(e: PointerEvent) {
      if (!(e.target as HTMLElement).closest('.mg-panel,.mg-bar,.mg-actions,.mg-cin-actions,.mg-pop,.mg-recover,.mg-toast')) close();
    }
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', outside);
    };
  });
  useEffect(() => () => {
    cancel.current?.();
    clearTimeout(timer.current);
    clearTimeout(hover.current);
  }, []);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = boxes;
    if (moving || drag || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const [k, b] of Object.entries(boxes)) {
      const el = nodes.current.get(k),
        a = before[k];
      if (!el || !b.w || !b.h) continue;
      if (!a) {
        el.animate([{
          opacity: 0
        }, {
          opacity: 1
        }], {
          duration: 155
        });
        continue;
      }
      if (a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h) continue;
      el.getAnimations().forEach(t => t.cancel());
      el.animate([{
        transform: 'translate(' + (a.x - b.x) + 'px,' + (a.y - b.y) + 'px) scale(' + a.w / b.w + ',' + a.h / b.h + ')'
      }, {
        transform: 'none'
      }], {
        duration: 240,
        easing: 'cubic-bezier(.17,.85,.24,1.035)'
      });
    }
  }, [JSON.stringify(boxes), moving, drag]);
  // Batch pointer events to one position update per display frame.
  function pointer(e: React.PointerEvent, run: (ev: PointerEvent) => void, end: (ok: boolean) => void) {
    e.preventDefault();
    e.stopPropagation();
    cancel.current?.();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    let frame = 0,
      ev: PointerEvent | null = null;
    const move = (v: PointerEvent) => {
      if (v.pointerId !== e.pointerId) return;
      ev = v;
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        if (ev) run(ev);
      });
    };
    const finish = (ok: boolean, v?: PointerEvent) => {
      if (v && v.pointerId !== e.pointerId) return;
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', bad);
      window.removeEventListener('blur', abort);
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      cancel.current = null;
      if (ok && v) run(v);
      end(ok);
    };
    const bad = (v: PointerEvent) => finish(false, v),
      up = (v: PointerEvent) => finish(true, v),
      abort = () => finish(false);
    cancel.current = abort;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', bad);
    window.addEventListener('blur', abort);
  }
  function stretch(e: React.PointerEvent, g?: Grip, k?: string) {
    if (lock || e.button !== 0 || individual) return;
    const x = e.clientX,
      y = e.clientY;
    setMoving(true);
    close();
    let changed = false;
    pointer(e, v => {
      const dx = v.clientX - x,
        dy = v.clientY - y;
      if (!changed && Math.abs(dx) + Math.abs(dy) < 2) return;
      changed = true;
      let result: Shape = shape;
      if (g) {
        const ratio = g.ratio + (g.axis === 'x' ? dx / (g.box.w - st.gap) : dy / (g.box.h - st.gap));
        const r = [.25, 1 / 3, .5, 2 / 3, .75].find(a => Math.abs(a - ratio) < .012) ?? ratio;
        result = {
          ...shape,
          tree: resize(shape.tree, g.path, clamp(r, g.min, g.max))
        };
      } else if (k) {
        const b = boxes[k];
        result = floating(shape, k, toPercent({
          ...b,
          w: clamp(b.w + dx, Math.min(132, w - b.x), w - b.x),
          h: clamp(b.h + dy, Math.min(80, h - b.y), h - b.y)
        }, w, h));
      }
      setSt({
        ...st,
        mode: 'custom',
        shape: result
      });
    }, ok => {
      if (ok && changed) record();else setSt(st);
      setMoving(false);
    });
  }
  function start(e: React.PointerEvent, id: string) {
    if (lock || individual || e.button !== 0 || (e.target as HTMLElement).closest('button,input,.mg-resize,.mg-sound,.rc-cinema-portal-slot')) return;
    const el = nodes.current.get(id)!,
      base = area.current!.getBoundingClientRect(),
      b = boxes[id],
      startX = e.clientX,
      startY = e.clientY;
    const wasFree = !!shape.floats[id];
    let next: Shape | null = null,
      active = false;
    let hintKey = '';
    const offsets = new Map<HTMLElement, string>();
    function neighbors(proposal: Shape | null) {
      const positions = proposal ? compute(proposal, w, h, st.gap).boxes : boxes;
      for (const [key, r] of Object.entries(boxes)) {
        const target = nodes.current.get(key),
          pos = positions[key];
        if (key === id || !target || !pos) continue;
        const dx = pos.x - r.x + (pos.w - r.w) / 2,
          dy = pos.y - r.y + (pos.h - r.h) / 2;
        const scale = Math.min(1, pos.w / r.w, pos.h / r.h);
        const value = dx || dy || scale !== 1 ? 'translate3d(' + (dx + r.w * (1 - scale) / 2) + 'px,' + (dy + r.h * (1 - scale) / 2) + 'px,0) scale(' + scale + ')' : '';
        if ((offsets.get(target) || '') === value) continue;
        offsets.set(target, value);
        target.style.transition = 'transform 165ms cubic-bezier(.2,.8,.25,1)';
        target.style.transform = value;
      }
    }
    const ox = (startX - base.left - b.x) / b.w,
      oy = (startY - base.top - b.y) / b.h;
    if (wasFree) setRaised(id);
    pointer(e, v => {
      if (!active && Math.hypot(v.clientX - startX, v.clientY - startY) < 5) return;
      if (!active) {
        active = true;
        close();
        el.getAnimations().forEach(t => t.cancel());
        setDrag(id);
      }
      const x = v.clientX - base.left,
        y = v.clientY - base.top;
      const loose = v.altKey || wasFree && !v.shiftKey;
      const scale = loose && wasFree ? 1 : Math.min(.94, Math.max(160, w * .34) / b.w, Math.max(95, h * .42) / b.h);
      const width = b.w * scale,
        height = b.h * scale;
      let left = x - ox * width,
        top = y - oy * height;
      let box: Box | null = null,
        label = '';
      next = null;
      if (loose) {
        const align = (value: number, size: number, lines: number[]) => {
          for (const line of lines) {
            if (Math.abs(line - value) < 9) return line;
            if (Math.abs(line - (value + size)) < 9) return line - size;
          }
          return value;
        };
        const others = Object.keys(boxes).filter(a => a !== id).map(a => boxes[a]);
        left = clamp(align(left, width, [0, w, ...others.flatMap(o => [o.x, o.x + o.w, o.x - st.gap, o.x + o.w + st.gap])]), 0, w - width);
        top = clamp(align(top, height, [0, h, ...others.flatMap(o => [o.y, o.y + o.h, o.y - st.gap, o.y + o.h + st.gap])]), 0, h - height);
        box = {
          x: left,
          y: top,
          w: width,
          h: height
        };
        label = 'Flutuante';
        next = floating(shape, id, toPercent(box, w, h));
      } else {
        const other = Object.entries(boxes).filter(([k]) => k !== id).sort(([a], [b]) => +!!shape.floats[b] - +!!shape.floats[a]).find(([, r]) => x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h);
        if (other) {
          const [k, b2] = other,
            z: Zone = shape.floats[k] ? 'center' : zone((x - b2.x) / b2.w, (y - b2.y) / b2.h);
          label = hint[z];
          if (z.length === 2) {
            const ww = Math.min(w * .42, Math.max(158, b2.w * .45)),
              hh = Math.min(h * .45, ww * .5625);
            const r = {
              x: clamp(z[1] === 'l' ? b2.x + 8 : b2.x + b2.w - ww - 8, 0, w - ww),
              y: clamp(z[0] === 't' ? b2.y + 8 : b2.y + b2.h - hh - 8, 0, h - hh),
              w: ww,
              h: hh
            };
            next = floating(shape, id, toPercent(r, w, h));
          } else next = dock(shape, id, k, z);
          box = compute(next, w, h, st.gap).boxes[id];
        }
      }
      el.style.transform = 'translate3d(' + (left - b.x) + 'px,' + (top - b.y) + 'px,0) scale(' + scale + ')';
      const token = loose ? 'loose' : JSON.stringify([label, box]);
      if (token !== hintKey) {
        hintKey = token;
        neighbors(loose ? null : next);
        setPreview(!loose && box ? {
          box,
          label
        } : null);
      }
    }, ok => {
      const a = el.getBoundingClientRect();
      const before = {
        ...boxes
      };
      for (const [name, n] of nodes.current) if (offsets.has(n)) {
        const r = n.getBoundingClientRect();
        before[name] = {
          x: r.left - base.left,
          y: r.top - base.top,
          w: r.width,
          h: r.height
        };
      }
      for (const elem of offsets.keys()) {
        elem.style.transition = 'none';
        elem.style.transform = '';
      }
      el.style.transform = '';
      setPreview(null);
      setDrag('');
      last.current = before;
      requestAnimationFrame(() => offsets.forEach((_, n) => {
        n.style.transition = '';
      }));
      if (active && ok && next) {
        last.current = {
          ...last.current,
          [id]: {
            x: a.x - base.left,
            y: a.y - base.top,
            w: a.width,
            h: a.height
          }
        };
        custom(next);
        setRaised(id);
      }
    });
  }
  const panelSource = sources.find(s => s.k === panel);
  const actions = (s: Source) => {
    const k = s.k,
      fl = !!shape.floats[k],
      pinned = st.pins.includes(k),
      show = ids.includes(k);
    return <>
   <div className="mg-row"><b>{s.name}</b><Btn name="Fechar" click={close}><IcClose size={15} /></Btn></div>
   {s.screen ? sound(s) : s.v?.userId !== p.userId && <button onClick={() => {
        p.onOpenVolumeModal(s.v!.userId);
        close();
      }}><IcVolume size={16} /> Volume da voz</button>}
   <button disabled={lock} onClick={() => focus(k)}><IcTheater size={16} /> Destacar na lateral</button>
   <button disabled={lock} onClick={() => change({
        pins: toggle(st.pins, k)
      })}><IcPin size={16} />{pinned ? 'Desafixar' : 'Fixar no layout'}</button>
   <button disabled={lock} onClick={() => float(k)}><IcPip size={16} />{fl ? 'Encaixar na grade' : 'Soltar janela flutuante'}</button>
   {s.screen && p.onRestorePip && <button onClick={() => {
        close();
        p.onMinimizeToPip(k);
      }}><IcMinimize size={16} /> Levar para o chat</button>}
   <button onClick={() => change({
        cover: toggle(st.cover, k)
      })}>{glyph('fit')}{st.cover.includes(k) ? 'Ajustar sem cortar' : 'Preencher moldura'}</button>
   <button disabled={lock} onClick={() => visibility(s)}>{glyph('eye')}{show ? 'Ocultar do layout' : 'Mostrar no layout'}</button>
   {s.screen && s.v?.userId === p.userId && <button onClick={() => {
        p.onSelfPreview(!p.showSelfPreview);
        close();
      }}><IcEye size={16} />{p.showSelfPreview ? 'Ocultar minha prévia' : 'Ver minha prévia'}</button>}
   {s.screen && <button className="mg-red" onClick={() => {
        p.onUnwatchStream(k);
        close();
      }}><IcStop size={16} />Parar de assistir</button>}
  </>;
  };
  const reset = () => {
    if (p.pipStreamKey) p.onRestorePip?.();
    setLock(false);
    change({
      ...fresh
    });
    note('Layout padrão restaurado');
  };
  function kind(s: Source) {
    return s.screen ? 'Live' : s.v?.cam ? 'Câmera' : 'Voz';
  }
  // Only explicitly hidden sources belong here. A filtered camera or an unwatched
  // live must never turn into an implicit subscription when restoring the layout.
  const hidden = sources.filter(s => s.playing && p.pipStreamKey !== s.k && st.hide.includes(s.k)).sort((a, b) => st.hide.indexOf(b.k) - st.hide.indexOf(a.k));
  const justHidden = hidden.find(s => s.k === lastHidden);
  const otherFilter = st.filter !== 'all';
  const showAll = () => change({
    hide: [],
    filter: 'all',
    voice: st.voice || hidden.some(s => !s.screen && !s.v?.cam)
  });
  const hideBar = hidden.length > 0 || otherFilter;
  const save = () => {
    if (!saveName.trim()) return;
    const name = saveName.trim(),
      list = [{
        name,
        state: st
      }, ...saved.filter(s => s.name !== name)].slice(0, 12);
    setSaved(list);
    const written = storage(idKey + ':saved', list);
    setSaveName('');
    close();
    note(written ? 'Layout salvo neste dispositivo' : 'Salvo somente nesta janela');
  };
  const available = (Object.keys(modes) as Mode[]).filter(m => m !== 'custom' && (tab === 'all' || (tab === 'fav' ? fav : recent).includes(m)));
  const style = panelSource && boxes[panelSource.k];
  const immersive = !!individual || p.fullscreen;
  const solo = Object.keys(boxes).length === 1;
  return <div className={'magnetic' + (lock ? ' locked' : '') + (drag ? ' dragging' : '') + (p.folded ? ' folded' : '') + (immersive ? ' immersive' : '') + (solo ? ' is-solo' : '') + (moving ? ' resizing' : '')} ref={wrap}>
  <div className="mg-bar">
   {individual ? <Btn name="Voltar ao layout" click={() => magnify(individual)} cls="mg-cta">{glyph('back')} Voltar</Btn> : <Btn name="Escolher layout" active={panel === 'modes'} click={() => open('modes')} cls="mg-cta"><IcGrid size={16} /><span>{modes[st.mode]}</span><IcChevronDown size={13} /></Btn>}
   <Btn name="Transmissões e câmeras" active={panel === 'feeds'} click={() => open('feeds')} cls="mg-broadcast"><b className="mg-dot" /><span>Lives</span> {sources.slice(0, feeds).filter(s => ids.includes(s.k)).length}/{feeds}</Btn>
   <Btn name="Restaurar padrão" click={reset} cls="mg-default"><IcRefresh size={15} /> <span>Restaurar<span> padrão</span></span></Btn>
   <div className="mg-grow" />
   <Btn name="Desfazer • Ctrl Z" disabled={lock || !undo.current.length} click={back}>{glyph('back')}</Btn>
   <Btn name={lock ? 'Desbloquear layout' : 'Bloquear layout'} active={lock} click={() => {
        setLock(!lock);
        note(lock ? 'Layout desbloqueado' : 'Layout bloqueado');
      }}>{glyph(lock ? 'lock' : 'unlock')}</Btn>
   <Btn name="Salvar layout" click={() => open('save')}>{glyph('save')}</Btn>
   <Btn name="Como organizar" click={() => open('help')}>{glyph('help')}</Btn>
   <Btn name={p.fullscreen ? 'Sair da tela cheia' : 'Tela cheia'} click={p.toggleFullscreen}>{p.fullscreen ? <IcMinimize size={17} /> : <IcExpand size={17} />}</Btn>
  </div>
  {hideBar && <div className="mg-recover" role="group" aria-label="Voltar ao layout da chamada">
   {otherFilter && <Btn name="Remover filtro" click={() => change({
        filter: 'all'
      })} disabled={lock}>{st.filter === 'screens' ? 'Só lives' : 'Só câmeras'} <IcClose size={13} /></Btn>}
   {hidden.length > 0 && <>
    <b>Ocultos · {hidden.length}</b>
    <div className="mg-recover-list">
     {hidden.map(s => <Btn key={s.k} name={'Trazer de volta ' + kind(s).toLowerCase() + ' de ' + s.name} click={() => visibility(s)} disabled={lock}>
       {s.screen ? <IcScreen size={14} /> : s.v?.cam ? <IcCam size={14} /> : <IcMic size={14} />}
       <span>{s.name}</span><IcPlus size={14} />
     </Btn>)}
    </div>
    {hidden.length > 1 && <Btn name="Mostrar todos os ocultos" click={showAll} cls="mg-cta" disabled={lock}>Mostrar todos</Btn>}
   </>}
  </div>}
  <div ref={area} className="mg-board" onPointerDown={e => {
      if (e.currentTarget === e.target) close();
    }}>
   {!Object.keys(boxes).length && <div className="mg-empty"><IcScreen size={34} /><b>Escolha o que assistir</b><button onClick={() => open('feeds')}>Ver lives e câmeras</button><button onClick={reset}>Restaurar automático</button></div>}
   {sources.map(s => {
        const {
            k,
            v,
            screen
          } = s,
          b = boxes[k];
        if (!b) return null;
        const self = v?.userId === p.userId;
        const guardSelf = screen && self && !p.showSelfPreview;
        const stream = v && !guardSelf ? screen ? p.local.getScreenStream(v.userId) : !p.audioPrefs[v.userId]?.videoOff && p.local.getCamStream(v.userId) : null;
        const pref = v ? p.audioPrefs[v.userId] || DEFAULT_PREFS : DEFAULT_PREFS,
          muted = pref.screenMuted || !pref.screenVol;
        const fl = !!view.floats[k],
          pinned = st.pins.includes(k);
        return <div key={k} role="group" aria-label={(screen ? 'Live de ' : 'Participante ') + s.name} ref={n => {
          if (n) nodes.current.set(k, n);else nodes.current.delete(k);
        }} className={'mg-tile' + (screen ? ' mg-screen' : ' mg-person') + (s.cin ? ' mg-cinema' : '') + (st.cover.includes(k) ? ' mg-cover' : '') + (fl ? ' floating' : '') + (drag === k ? ' moving' : '') + (v?.speaking && !screen ? ' speaking' : '') + (b.w < 242 || b.h < 116 ? ' small' : '') + (pinned ? ' pinned' : '')} style={{
          ...css(b),
          zIndex: drag === k ? 25 : fl ? raised === k ? 10 : 7 : 1
        }} onPointerDown={e => {
          p.closePopovers();
          start(e, k);
        }} onDoubleClick={e => {
          if (!(e.target as HTMLElement).closest('button,input,.mg-actions,.mg-cin-actions,.rc-cinema-portal-slot')) magnify(k);
        }} onContextMenu={e => {
          e.preventDefault();
          if (!s.screen && v && !p.fullscreen) p.onOpenParticipantMenu(v, {
            x: e.clientX,
            y: e.clientY
          });else open(k);
        }}>
      {s.cin ? <>
        <div className="mg-cin-head">
          {!lock && !individual && <span className="mg-cin-grab" aria-hidden="true">{glyph('grab', 14)}</span>}
          <b className="mg-live">AO VIVO</b>
          <strong>{s.name}</strong>
          <ViewerBadge viewers={p.streamViewers[k] || []} avatarOf={p.avatarOf} compact />
          {pinned && <IcPin size={13} />}
          <div className="mg-cin-actions" onDoubleClick={e => e.stopPropagation()}>
            {!lock && <Btn name="Fixar" active={pinned} click={() => change({
              pins: toggle(st.pins, k)
            })}><IcPin size={14} /></Btn>}
            {!lock && <Btn name="Ocultar" click={() => visibility(s)}>{glyph('eye', 14)}</Btn>}
            <Btn name={individual ? 'Restaurar' : 'Maximizar'} click={() => magnify(k)}>{individual ? <IcMinimize size={14} /> : <IcExpand size={14} />}</Btn>
            <Btn name={'Opções de ' + s.name} click={() => open(k)}><IcMore size={15} /></Btn>
          </div>
        </div>
        <div ref={p.cinemaRef} className="rc-cinema-portal-slot" />
      </> : <>
        {guardSelf ? <div className="mg-avatar"><IcScreen size={24} /><strong>Sua tela está no ar</strong>
         <button type="button" onClick={() => p.onSelfPreview(true)}>Ver prévia</button></div> : stream && v ? <MediaVideo stream={stream} fit={st.cover.includes(k) ? 'cover' : 'contain'} mirror={self && !screen} remoteTrack={p.local.getVideoTrack(v.userId, screen ? 'screen' : 'camera')} /> : <div className="mg-avatar">{v && <AvatarWithCosmetics avatar={p.avatarOf(v.avatar, v.name)} name={v.name} size={Math.max(18, Math.min(78, Math.floor(b.h * .45)))} speaking={v.speaking} cosmetics={p.cosmeticsByUser?.[v.userId]} />} {screen && <small>Carregando…</small>}</div>}
        <div className="mg-shade" />
        <div className="mg-caption">{screen ? <b className="mg-live">AO VIVO</b> : v?.mic ? <IcMic size={14} /> : <IcMicOff size={14} />}<strong>{v && !self ? <StyledDisplayName name={v.name} cosmetics={p.cosmeticsByUser?.[v.userId]} /> : s.name}</strong>
        {screen && <ViewerBadge viewers={p.streamViewers[k] || []} avatarOf={p.avatarOf} compact />}{pinned && <IcPin size={13} />}{screen && muted && <IcVolumeOff size={13} />}</div>
        {v?.speaking && !screen && <span className="mg-wave"><i /><i /><i /></span>}
        {!lock && !individual && <div className="mg-handle">{glyph('grab')}</div>}
        <div className="mg-actions" onDoubleClick={e => e.stopPropagation()}>
         {screen && v && !self && <Btn name={muted ? 'Ativar som' : 'Silenciar'} click={() => p.onSetPeerAudio(v.userId, {
                screenMuted: !muted,
                screenVol: pref.screenVol || 100
              })}>{muted ? <IcVolumeOff size={15} /> : <IcVolume size={15} />}</Btn>}
         {!lock && <Btn name="Fixar" active={pinned} click={() => change({
                pins: toggle(st.pins, k)
              })}><IcPin size={15} /></Btn>}
         {!lock && <Btn name="Ocultar" click={() => visibility(s)}>{glyph('eye')}</Btn>}
         <Btn name={individual ? 'Restaurar' : 'Maximizar'} click={() => magnify(k)}>{individual ? <IcMinimize size={15} /> : <IcExpand size={15} />}</Btn>
         <Btn name={'Opções de ' + s.name} click={() => open(k)}><IcMore size={16} /></Btn>
        </div>
      </>}
      {fl && !lock && !individual && <div className="mg-resize" title="Redimensionar" onPointerDown={e => stretch(e, undefined, k)} />}
    </div>;
      })}
   {!lock && !individual && !peek && grips.map(g => {
        const hor = g.axis === 'x',
          b = g.box;
        return <div role="separator" key={g.path} tabIndex={0} aria-label="Redimensionar divisão" aria-orientation={hor ? 'vertical' : 'horizontal'} aria-valuenow={Math.round(g.ratio * 100)} className={'mg-grip ' + g.axis} style={hor ? {
          left: b.x + g.offset - 6,
          top: b.y + 4,
          height: Math.max(0, b.h - 8)
        } : {
          left: b.x + 4,
          top: b.y + g.offset - 6,
          width: Math.max(0, b.w - 8)
        }} onPointerDown={e => stretch(e, g)} onDoubleClick={() => custom({
          ...shape,
          tree: resize(shape.tree, g.path, .5)
        })} onKeyDown={e => {
          if (e.key.startsWith('Arrow')) {
            e.preventDefault();
            custom({
              ...shape,
              tree: resize(shape.tree, g.path, clamp(g.ratio + (['ArrowLeft', 'ArrowUp'].includes(e.key) ? -.04 : .04), g.min, g.max))
            });
          }
        }}><i /></div>;
      })}
   {preview && <div className="mg-preview" style={css(preview.box)}><b>{preview.label}</b></div>}
   {drag && <div className="mg-tips">{glyph('mag')} Centro troca · Borda divide · Canto flutua · {shape.floats[drag] ? 'Shift encaixa' : 'Alt solta'} · Esc cancela</div>}
  </div>
  {panel === 'modes' && <section className="mg-panel mg-modes" role="dialog" aria-label="Organizar telas">
   <div className="mg-row"><b>Layout da chamada</b><Btn name="Restaurar automático" click={reset}><IcRefresh size={15} /></Btn><Btn name="Fechar" click={close}><IcClose size={16} /></Btn></div>
   <div className="mg-tabs">{[['all', 'Modelos'], ['fav', 'Favoritos'], ['recent', 'Recentes'], ['saved', 'Salvos']].map(([id, label]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}</div>
   {tab === 'saved' ? <>{!saved.length && <p>Salve sua primeira composição pelo ícone de disquete.</p>}{saved.map((item, i) => <div key={i} className="mg-row"><button disabled={lock} onClick={() => change(item.state)}>{item.name}</button><Btn name="Excluir layout" click={() => {
            const list = saved.filter(a => a !== item);
            setSaved(list);
            storage(idKey + ':saved', list);
          }}><IcTrash size={14} /></Btn></div>)}</> : <div className="mg-choices">{(tab === 'recent' ? recent : available).map(m => <div key={m} className={m === st.mode ? 'chosen' : ''}>
      <button disabled={lock} onClick={() => choose(m)} onPointerEnter={e => {
            if (e.pointerType === 'mouse' && !lock) {
              clearTimeout(hover.current);
              hover.current = window.setTimeout(() => setPeek(m), 320);
            }
          }} onPointerLeave={() => {
            clearTimeout(hover.current);
            setPeek(null);
          }}><Mini mode={m} />{modes[m]}</button>
      <Btn name="Favoritar" active={fav.includes(m)} click={() => {
            const a = toggle(fav, m) as Mode[];
            setFav(a);
            storage(idKey + ':fav', a);
          }}><IcStar size={12} /></Btn>
    </div>)}{!available.length && <p>Nenhum modelo aqui ainda.</p>}</div>}
   <div className="mg-tabs">{(['all', 'screens', 'people'] as const).map((f, i) => <button key={f} disabled={lock} aria-pressed={st.filter === f} onClick={() => change({
          filter: f
        }, true)}>{['Tudo', 'Só lives', 'Só câmeras'][i]}</button>)}</div>
   <label><input type="checkbox" checked={st.voice} disabled={lock} onChange={() => change({
          voice: !st.voice
        }, true)} /> Mostrar quem está só em voz</label>
   <label>Espaçamento<input type="range" min={4} max={24} disabled={lock} value={st.gap} onPointerDown={() => record()} onChange={e => setSt({
          ...st,
          gap: +e.target.value
        })} />{st.gap}px</label>
   <label>Colunas<input type="range" min={1} max={6} value={st.cols} disabled={lock} onPointerDown={() => record()} onChange={e => setSt({
          ...st,
          mode: 'rows',
          shape: null,
          cols: +e.target.value
        })} />{st.cols}</label>
   <button className="mg-classic" onClick={p.classic}>Comparar com o layout anterior</button>
  </section>}
  {panel === 'feeds' && <section className="mg-panel mg-feeds" role="dialog" aria-label="Gerenciar lives">
   <div className="mg-row"><b>Transmissões</b><Btn name="Fechar" click={close}><IcClose size={16} /></Btn></div>
   {sources.map((s, i) => {
        const shown = ids.includes(s.k),
          pin = st.pins.includes(s.k),
          v = s.v;
        const stream = v && s.playing && shown && (!s.screen || v.userId !== p.userId || p.showSelfPreview) && (!s.screen ? !p.audioPrefs[v.userId]?.videoOff : true) && (s.screen ? p.local.getScreenStream(v.userId) : p.local.getCamStream(v.userId));
        return <React.Fragment key={s.k}>{i === feeds && <div className="mg-row"><b>Câmeras e voz</b></div>}
      <div className="mg-feed">
       <div className="mg-row">
        <div className="mg-thumb">{stream ? <MediaVideo stream={stream} /> : s.screen ? <IcScreen size={17} /> : v?.cam ? <IcCam size={16} /> : <IcMic size={16} />}</div>
        <div className="mg-name"><strong>{s.name}</strong><small>{!s.playing ? 'Disponível' : !shown ? s.screen ? 'Oculta · áudio mantido' : v?.cam ? 'Oculta' : 'Só voz' : shape.floats[s.k] ? 'Flutuante' : s.k === individual || st.lead === s.k ? 'Em destaque' : pin ? 'Fixada' : s.screen ? 'Assistindo' : v?.cam ? 'Na grade' : 'Só voz'}</small></div>
        {shown && <Btn name={'Fixar ' + s.name} disabled={lock} active={pin} click={() => change({
                pins: toggle(st.pins, s.k)
              }, true)}><IcPin size={14} /></Btn>}
        <Btn disabled={lock} name={shown ? 'Ocultar ' + s.name : s.playing ? 'Mostrar ' + s.name : 'Assistir ' + s.name} cls={!shown ? 'mg-cta' : ''} click={() => visibility(s)}>{shown ? glyph('eye') : s.playing ? <IcEye size={15} /> : <><IcPlus size={13} />Assistir</>}</Btn>
        {s.screen && s.playing && <Btn name={'Parar de assistir ' + s.name} click={() => p.onUnwatchStream(s.k)}><IcStop size={13} /></Btn>}
       </div>
       {s.screen && s.playing && sound(s)}
      </div></React.Fragment>;
      })}
  </section>}
  {panelSource && style && <section className="mg-panel mg-pop" style={{
      left: clamp(style.x + style.w - 225, 6, Math.max(6, w - 220)),
      top: clamp(style.y + 60, 10, Math.max(10, h - 264))
    }}>{actions(panelSource)}</section>}
  {panel === 'save' && <form className="mg-panel mg-save" onSubmit={e => {
      e.preventDefault();
      save();
    }}>
   <div className="mg-row"><b>Salvar neste dispositivo</b><Btn name="Fechar" click={close}><IcClose size={16} /></Btn></div>
   <input type="text" autoFocus maxLength={32} value={saveName} placeholder="Nome do layout" onChange={e => setSaveName(e.target.value)} />
   <button disabled={!saveName.trim()} className="mg-cta"><IcCheck size={15} />{saved.some(s => s.name === saveName.trim()) ? 'Substituir' : 'Salvar'}</button>
  </form>}
  {panel === 'help' && <section className="mg-panel mg-save">
   <div className="mg-row"><b>Encaixe magnético</b><Btn name="Fechar" click={close}><IcClose size={16} /></Btn></div>
   <p>Arraste pelo vídeo. Solte no centro para trocar, na borda para dividir ou no canto para flutuar.</p>
   <p>Com Alt, solte em qualquer lugar. Segure Shift para encaixar uma janela flutuante. Arraste o canto inferior direito para redimensionar.</p>
   <p>Arraste a divisória para ajustar o espaço. Dois cliques nela equilibram as metades. Dois cliques no vídeo ampliam ou restauram.</p>
   <p>Na faixa Ocultos, clique no nome para trazer uma câmera ou live de volta. A opção Restaurar padrão sai dos filtros e recupera o layout automático sem apagar seus modelos salvos.</p>
   <p>Use Ctrl+Z para desfazer e Esc para cancelar. O cadeado protege a composição. Só você vê essas mudanças.</p>
   <p>Ocultar mantém o som. Silenciar mantém a imagem. Parar encerra a recepção dos dois.</p>
   <button className="mg-cta" onClick={reset}>Voltar ao automático</button>
  </section>}
  {toast && <div className="mg-toast" role="status">{toast}
    {justHidden && !lock && <Btn name="Desfazer ocultação" click={() => visibility(justHidden)}>Desfazer</Btn>}
  </div>}
 </div>;
}
