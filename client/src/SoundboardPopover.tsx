import { useEffect, useMemo, useRef, useState } from 'react';
import type { ServerSound } from './community';
import { IcClose, IcPlus, IcSearch, IcStar, IcVolume } from './icons';

export interface BuiltinSound {
  id: string;
  name: string;
  emoji: string;
}

export const BUILTIN_SOUNDS: BuiltinSound[] = [
  { id: 'builtin:airhorn', name: 'Buzina', emoji: '📣' },
  { id: 'builtin:drum', name: 'Ba Dum Tss', emoji: '🥁' },
  { id: 'builtin:fanfare', name: 'Vitória', emoji: '🎺' },
  { id: 'builtin:cricket', name: 'Grilos', emoji: '🦗' },
  { id: 'builtin:wow', name: 'Uau!', emoji: '✨' },
  { id: 'builtin:quack', name: 'Quack', emoji: '🦆' },
];

const SB_VOL_KEY = 'resenhacast:soundboard-vol';
const SB_FAV_KEY = 'resenhacast:soundboard-favs';

export function getSoundboardVolume(): number {
  try {
    const v = Number(localStorage.getItem(SB_VOL_KEY));
    if (Number.isFinite(v) && v >= 0 && v <= 1) return v;
  } catch {}
  return 0.85;
}

function setSoundboardVolume(v: number) {
  try {
    localStorage.setItem(SB_VOL_KEY, String(v));
  } catch {}
}

function loadFavSounds(): string[] {
  try {
    const raw = localStorage.getItem(SB_FAV_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string');
  } catch {}
  return [];
}

function saveFavSounds(ids: string[]) {
  try {
    localStorage.setItem(SB_FAV_KEY, JSON.stringify(ids));
  } catch {}
}

let sbAudioCtx: AudioContext | null = null;
function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctor) return null;
  if (!sbAudioCtx) sbAudioCtx = new Ctor();
  if (sbAudioCtx.state === 'suspended') void sbAudioCtx.resume().catch(() => {});
  return sbAudioCtx;
}

export function playBuiltinSound(soundId: string, volume = 0.75) {
  const ctx = getAudioCtx();
  if (!ctx || volume <= 0.01) return;
  const now = ctx.currentTime;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3.5;
  limiter.knee.value = 5;
  limiter.ratio.value = 14;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.08;
  limiter.connect(ctx.destination);
  const master = ctx.createGain();
  master.gain.value = Math.min(1.8, Math.max(0.08, volume * 1.15));
  master.connect(limiter);

  const tone = (freq: number, start: number, dur: number, type: OscillatorType = 'triangle', endFreq?: number, gainPeak = 1) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + start);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + start + dur);
    g.gain.setValueAtTime(0.001, now + start);
    g.gain.linearRampToValueAtTime(gainPeak, now + start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(now + start);
    osc.stop(now + start + dur + 0.02);
  };

  if (soundId === 'builtin:airhorn') {
    for (const f of [392, 493.88, 587.33]) {
      tone(f, 0, 0.14, 'sawtooth', f * 1.02, 0.45);
      tone(f, 0.17, 0.14, 'sawtooth', f * 1.02, 0.45);
      tone(f, 0.34, 0.42, 'sawtooth', f * 0.99, 0.55);
    }
  } else if (soundId === 'builtin:drum') {
    tone(140, 0, 0.16, 'sine', 65, 1);
    tone(180, 0.2, 0.14, 'triangle', 95, 0.85);
    // Cymbal noise burst
    const len = Math.floor(ctx.sampleRate * 0.42);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.14));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 4800;
    const g = ctx.createGain();
    g.gain.value = 0.55;
    src.connect(hp);
    hp.connect(g);
    g.connect(master);
    src.start(now + 0.38);
  } else if (soundId === 'builtin:fanfare') {
    tone(523.25, 0, 0.14, 'sawtooth', undefined, 0.45);
    tone(659.25, 0.14, 0.14, 'sawtooth', undefined, 0.45);
    tone(783.99, 0.28, 0.14, 'sawtooth', undefined, 0.5);
    tone(1046.5, 0.42, 0.48, 'sawtooth', undefined, 0.6);
  } else if (soundId === 'builtin:cricket') {
    for (let c = 0; c < 3; c++) {
      const base = c * 0.3;
      for (let p = 0; p < 3; p++) tone(4200, base + p * 0.05, 0.035, 'sine', 4500, 0.4);
    }
  } else if (soundId === 'builtin:wow') {
    tone(320, 0, 0.25, 'sine', 680, 0.7);
    tone(680, 0.24, 0.35, 'triangle', 520, 0.6);
  } else if (soundId === 'builtin:quack') {
    tone(620, 0, 0.12, 'sawtooth', 320, 0.55);
    tone(580, 0.16, 0.16, 'sawtooth', 260, 0.55);
  }
}

export function playSoundboardAudio(url: string, soundId: string, soundVolume = 1, masterVolume = getSoundboardVolume()) {
  const boosted = Math.max(0, Math.min(2.4, soundVolume * masterVolume * 1.95));
  if (boosted <= 0.01) return;
  if (!url || soundId.startsWith('builtin:')) {
    playBuiltinSound(soundId, boosted);
    return;
  }
  try {
    const audio = new Audio(url);
    const ctx = getAudioCtx();
    if (ctx) {
      try {
        const src = ctx.createMediaElementSource(audio);
        const gain = ctx.createGain();
        gain.gain.value = boosted;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -3.5;
        limiter.knee.value = 5;
        limiter.ratio.value = 14;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.08;
        src.connect(gain);
        gain.connect(limiter);
        limiter.connect(ctx.destination);
        audio.volume = 1;
        void audio.play().catch(() => {});
        return;
      } catch {}
    }
    audio.volume = Math.max(0, Math.min(1, boosted));
    void audio.play().catch(() => {});
  } catch {}
}

export function SoundboardPopover({
  sounds,
  currentServerId,
  canManageCurrentServer,
  onPlaySound,
  onOpenManageSounds,
  onClose,
}: {
  sounds: ServerSound[];
  currentServerId?: string;
  canManageCurrentServer?: boolean;
  onPlaySound: (soundId: string) => void;
  onOpenManageSounds?: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [vol, setVol] = useState<number>(() => getSoundboardVolume());
  const [favs, setFavs] = useState<string[]>(() => loadFavSounds());
  const [filter, setFilter] = useState<string>('all');
  const [pulsingId, setPulsingId] = useState<string>('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => document.addEventListener('mousedown', onDown), 10);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [onClose]);

  const servers = useMemo(() => {
    const map = new Map<string, { id: string; name: string; icon: string; items: ServerSound[] }>();
    for (const s of sounds) {
      const g = map.get(s.server_id) || { id: s.server_id, name: s.server_name, icon: s.server_icon, items: [] };
      g.items.push(s);
      map.set(s.server_id, g);
    }
    return [...map.values()].sort((a, b) => (a.id === currentServerId ? -1 : b.id === currentServerId ? 1 : a.name.localeCompare(b.name)));
  }, [sounds, currentServerId]);

  const q = query.trim().toLowerCase();

  function toggleFav(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    const next = favs.includes(id) ? favs.filter((x) => x !== id) : [id, ...favs];
    setFavs(next);
    saveFavSounds(next);
  }

  function triggerPlay(id: string) {
    setPulsingId(id);
    window.setTimeout(() => setPulsingId((cur) => (cur === id ? '' : cur)), 550);
    onPlaySound(id);
  }

  const favBuiltins = BUILTIN_SOUNDS.filter((b) => favs.includes(b.id));
  const favCustom = sounds.filter((s) => favs.includes(s.id));

  return (
    <div ref={rootRef} className="rc-sb-popover" role="dialog" aria-label="Painel de efeitos sonoros">
      <div className="rc-sb-head">
        <strong>Painel de efeitos sonoros</strong>
        <div className="rc-sb-vol">
          <IcVolume size={14} />
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(vol * 100)}
            aria-label="Volume do painel de sons"
            onChange={(e) => {
              const next = Number(e.target.value) / 100;
              setVol(next);
              setSoundboardVolume(next);
            }}
          />
          <span>{Math.round(vol * 100)}%</span>
        </div>
        <button type="button" className="rc-expr-close" aria-label="Fechar" onClick={onClose}>
          <IcClose size={14} />
        </button>
      </div>

      <div className="rc-expr-search-row">
        <div className="rc-expr-search-box">
          <IcSearch size={14} />
          <input
            value={query}
            placeholder="Encontre o som perfeito…"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {canManageCurrentServer && onOpenManageSounds && (
          <button
            type="button"
            className="rc-expr-upload-btn"
            onClick={() => { onClose(); onOpenManageSounds(); }}
          >
            <IcPlus size={14} />
            <span>Adicionar</span>
          </button>
        )}
      </div>

      <div className="rc-expr-split">
        <aside className="rc-expr-rail">
          <button type="button" className={filter === 'all' ? 'active' : ''} title="Todos os sons" onClick={() => setFilter('all')}>
            🔊
          </button>
          <button type="button" className={filter === 'fav' ? 'active' : ''} title="Favoritos" onClick={() => setFilter('fav')}>
            ★
          </button>
          <button type="button" className={filter === 'builtin' ? 'active' : ''} title="Sons ResenhaCast" onClick={() => setFilter('builtin')}>
            🎛️
          </button>
          {servers.map((srv) => (
            <button
              key={srv.id}
              type="button"
              className={filter === srv.id ? 'active' : ''}
              title={srv.name}
              onClick={() => setFilter(srv.id)}
            >
              {srv.icon ? <img src={srv.icon} alt="" /> : srv.name.slice(0, 2).toUpperCase()}
            </button>
          ))}
        </aside>

        <div className="rc-expr-scroll">
          {(filter === 'all' || filter === 'fav') && (favBuiltins.length > 0 || favCustom.length > 0) && (
            <section className="rc-expr-section">
              <header><span>Favoritos</span><small>{favBuiltins.length + favCustom.length}</small></header>
              <div className="rc-sb-grid">
                {favBuiltins
                  .filter((b) => !q || b.name.toLowerCase().includes(q))
                  .map((b) => (
                    <div
                      key={`fav-${b.id}`}
                      role="button"
                      tabIndex={0}
                      className={`rc-sb-pad ${pulsingId === b.id ? 'is-playing' : ''}`}
                      onClick={() => triggerPlay(b.id)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); triggerPlay(b.id); } }}
                    >
                      <span className="rc-sb-emoji">{b.emoji}</span>
                      <span className="rc-sb-name">{b.name}</span>
                      <div className="rc-sb-pad-tools">
                        <button type="button" title="Prévia local" onClick={(e) => { e.stopPropagation(); playBuiltinSound(b.id, vol); }}>🔊</button>
                        <button type="button" className="active" title="Remover favorito" onClick={(e) => toggleFav(b.id, e)}>
                          <IcStar size={11} />
                        </button>
                      </div>
                    </div>
                  ))}
                {favCustom
                  .filter((s) => !q || s.name.toLowerCase().includes(q))
                  .map((s) => (
                    <div
                      key={`fav-${s.id}`}
                      role="button"
                      tabIndex={0}
                      className={`rc-sb-pad ${pulsingId === s.id ? 'is-playing' : ''}`}
                      onClick={() => triggerPlay(s.id)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); triggerPlay(s.id); } }}
                    >
                      <span className="rc-sb-emoji">{s.emoji || '🔊'}</span>
                      <span className="rc-sb-name">{s.name}</span>
                      <div className="rc-sb-pad-tools">
                        <button type="button" title="Prévia local" onClick={(e) => { e.stopPropagation(); playSoundboardAudio(s.url, s.id, s.volume, vol); }}>🔊</button>
                        <button type="button" className="active" title="Remover favorito" onClick={(e) => toggleFav(s.id, e)}>
                          <IcStar size={11} />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </section>
          )}

          {filter === 'fav' && favBuiltins.length === 0 && favCustom.length === 0 && (
            <div className="rc-expr-empty">Marque seus sons favoritos com a estrela ★ para acesso rápido.</div>
          )}

          {servers
            .filter((srv) => filter === 'all' || filter === srv.id)
            .map((srv) => {
              const list = srv.items.filter((s) => !q || s.name.toLowerCase().includes(q));
              if (!list.length) return null;
              return (
                <section key={srv.id} className="rc-expr-section">
                  <header><span>{srv.name}</span><small>{list.length}</small></header>
                  <div className="rc-sb-grid">
                    {list.map((s) => {
                      const isFav = favs.includes(s.id);
                      return (
                        <div
                          key={s.id}
                          role="button"
                          tabIndex={0}
                          className={`rc-sb-pad ${pulsingId === s.id ? 'is-playing' : ''}`}
                          onClick={() => triggerPlay(s.id)}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); triggerPlay(s.id); } }}
                        >
                          <span className="rc-sb-emoji">{s.emoji || '🔊'}</span>
                          <span className="rc-sb-name">{s.name}</span>
                          <div className="rc-sb-pad-tools">
                            <button type="button" title="Prévia local (só você ouve)" onClick={(e) => { e.stopPropagation(); playSoundboardAudio(s.url, s.id, s.volume, vol); }}>🔊</button>
                            <button type="button" className={isFav ? 'active' : ''} title="Favoritar" onClick={(e) => toggleFav(s.id, e)}>
                              <IcStar size={11} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}

          {(filter === 'all' || filter === 'builtin') && (
            <section className="rc-expr-section">
              <header><span>Sons do ResenhaCast</span><small>{BUILTIN_SOUNDS.length}</small></header>
              <div className="rc-sb-grid">
                {BUILTIN_SOUNDS
                  .filter((b) => !q || b.name.toLowerCase().includes(q))
                  .map((b) => {
                    const isFav = favs.includes(b.id);
                    return (
                      <div
                        key={b.id}
                        role="button"
                        tabIndex={0}
                        className={`rc-sb-pad ${pulsingId === b.id ? 'is-playing' : ''}`}
                        onClick={() => triggerPlay(b.id)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); triggerPlay(b.id); } }}
                      >
                        <span className="rc-sb-emoji">{b.emoji}</span>
                        <span className="rc-sb-name">{b.name}</span>
                        <div className="rc-sb-pad-tools">
                          <button type="button" title="Prévia local (só você ouve)" onClick={(e) => { e.stopPropagation(); playBuiltinSound(b.id, vol); }}>🔊</button>
                          <button type="button" className={isFav ? 'active' : ''} title="Favoritar" onClick={(e) => toggleFav(b.id, e)}>
                            <IcStar size={11} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
