import { useEffect, useRef, useState } from 'react';
import type { RadioState } from './community';
import { IcBroadcast, IcClose, IcFolder, IcHeadphones, IcRadio, IcSearch, IcStop } from './icons';

export interface Station {
  id: string;
  name: string;
  url: string;
  favicon: string;
  tags: string;
  bitrate: number;
  country: string;
}

const CURATED_BR: Station[] = [
  { id: 'jp-fm', name: 'Jovem Pan FM 100.9', url: 'https://stream-152.zeno.fm/c45y2q51y18uv', favicon: '', tags: 'pop, brasil, ao vivo', bitrate: 128, country: 'BR' },
  { id: 'hunter-rock', name: 'Hunter.FM — Rock', url: 'https://live.hunter.fm/rock_high', favicon: '', tags: 'rock, classic rock', bitrate: 192, country: 'BR' },
  { id: 'hunter-pop', name: 'Hunter.FM — Pop', url: 'https://live.hunter.fm/pop_high', favicon: '', tags: 'pop, hits', bitrate: 192, country: 'BR' },
  { id: 'hunter-lofi', name: 'Hunter.FM — Lo-Fi', url: 'https://live.hunter.fm/lofi_high', favicon: '', tags: 'lofi, chill, foco', bitrate: 192, country: 'BR' },
  { id: 'hunter-sert', name: 'Hunter.FM — Sertanejo', url: 'https://live.hunter.fm/sertanejo_high', favicon: '', tags: 'sertanejo, brasil', bitrate: 192, country: 'BR' },
  { id: 'hunter-pagode', name: 'Hunter.FM — Pagode', url: 'https://live.hunter.fm/pagode_high', favicon: '', tags: 'pagode, samba', bitrate: 192, country: 'BR' },
  { id: 'hunter-pisadinha', name: 'Hunter.FM — Pisadinha', url: 'https://live.hunter.fm/pisadinha_high', favicon: '', tags: 'pisadinha, forró', bitrate: 192, country: 'BR' },
  { id: 'hunter-smash', name: 'Hunter.FM — Smash (Eletrônica)', url: 'https://live.hunter.fm/smash_high', favicon: '', tags: 'eletrônica, dance', bitrate: 192, country: 'BR' },
];

const CURATED_GLOBAL: Station[] = [
  { id: 'soma-groove', name: 'SomaFM — Groove Salad', url: 'https://ice2.somafm.com/groovesalad-128-mp3', favicon: '', tags: 'ambient, chillout', bitrate: 128, country: 'US' },
  { id: 'soma-defcon', name: 'SomaFM — DEF CON Radio', url: 'https://ice2.somafm.com/defcon-128-mp3', favicon: '', tags: 'cyber, electronic, hacker', bitrate: 128, country: 'US' },
  { id: 'soma-synth', name: 'SomaFM — Vaporwaves', url: 'https://ice2.somafm.com/vaporwaves-128-mp3', favicon: '', tags: 'synthwave, y2k, retro', bitrate: 128, country: 'US' },
  { id: 'nightride', name: 'Nightride FM — Synthwave', url: 'https://stream.nightride.fm/nightride.mp3', favicon: '', tags: 'synthwave, darksynth, gaming', bitrate: 192, country: 'US' },
];

function loadFavs(): Station[] {
  try {
    const raw = localStorage.getItem('resenhacast:radio-favs');
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export function RadinhoModal({
  inCall,
  activeStation,
  roomRadio,
  volume,
  onVolume,
  onPlayLocal,
  onPlayRoom,
  onStopAll,
  onClose,
}: {
  inCall: boolean;
  activeStation: { name: string; url: string; scope: 'local' | 'room' } | null;
  roomRadio: RadioState | null;
  volume: number;
  onVolume: (v: number) => void;
  onPlayLocal: (station: { name: string; url: string }) => void;
  onPlayRoom: (station: { name: string; url: string; favicon: string }) => void;
  onStopAll: () => void;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<'room' | 'local'>(inCall ? 'room' : 'local');
  const [region, setRegion] = useState<'br' | 'global'>('br');
  const [tab, setTab] = useState<string>('trending');
  const [query, setQuery] = useState('');
  const [stations, setStations] = useState<Station[]>(CURATED_BR);
  const [loading, setLoading] = useState(false);
  const [favs, setFavs] = useState<Station[]>(loadFavs);
  const localFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tab === 'favs') {
      setStations(favs);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({
      limit: '25',
      hidebroken: 'true',
      order: 'clickcount',
      reverse: 'true',
    });
    if (region === 'br') params.set('countrycode', 'BR');
    if (query.trim()) params.set('name', query.trim());
    else if (tab !== 'trending') params.set('tag', tab);

    fetch(`https://de1.api.radio-browser.info/json/stations/search?${params}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: any[]) => {
        if (cancelled) return;
        const safe: Station[] = (rows || [])
          .filter((x) => typeof x.url_resolved === 'string' && x.url_resolved.startsWith('https://'))
          .slice(0, 24)
          .map((x) => ({
            id: String(x.stationuuid || x.url_resolved),
            name: String(x.name || 'Estação').trim(),
            url: String(x.url_resolved),
            favicon: typeof x.favicon === 'string' && x.favicon.startsWith('https://') ? x.favicon : '',
            tags: String(x.tags || '').split(',').slice(0, 3).join(' · '),
            bitrate: Number(x.bitrate || 128),
            country: String(x.countrycode || ''),
          }));
        const fallback = region === 'br' ? CURATED_BR : CURATED_GLOBAL;
        setStations(safe.length ? safe : fallback);
      })
      .catch(() => {
        if (!cancelled) setStations(region === 'br' ? CURATED_BR : CURATED_GLOBAL);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [region, tab, query, favs]);

  function toggleFav(s: Station) {
    const exists = favs.some((f) => f.url === s.url);
    const next = exists ? favs.filter((f) => f.url !== s.url) : [s, ...favs].slice(0, 40);
    setFavs(next);
    try { localStorage.setItem('resenhacast:radio-favs', JSON.stringify(next)); } catch { /* ok */ }
  }

  function handlePlay(s: Station) {
    if (scope === 'room' && inCall) onPlayRoom({ name: s.name, url: s.url, favicon: s.favicon });
    else onPlayLocal({ name: s.name, url: s.url });
  }

  const tabs = [
    ['trending', region === 'br' ? 'Em alta no Brasil' : 'Mais ouvidas'],
    ['favs', 'Favoritas'],
    ['sertanejo', 'Sertanejo'],
    ['pagode', 'Pagode'],
    ['rock', 'Rock'],
    ['lofi', 'Lo-fi'],
    ['electronic', 'Eletrônica'],
    ['pop', 'Pop'],
  ];

  return (
    <div className="rc-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="rc-dialog rc-radinho-dialog" role="dialog" aria-modal="true" aria-label="Radinho">
        <header className="rc-radinho-head">
          <div className="rc-radinho-title">
            <span className="rc-radinho-icon"><IcRadio size={20} /></span>
            <div>
              <h2>Radinho</h2>
              <p>{scope === 'room' && inCall ? 'A rádio toca sincronizada para toda a sala' : 'Ouça só no seu fone'}</p>
            </div>
          </div>
          <button type="button" className="rc-icon" onClick={onClose} aria-label="Fechar"><IcClose size={18} /></button>
        </header>

        <div className="rc-radinho-scope">
          <button
            type="button"
            className={scope === 'room' ? 'active' : ''}
            disabled={!inCall}
            title={inCall ? 'Tocar para todos na sala' : 'Entre em um canal de voz para tocar na sala'}
            onClick={() => setScope('room')}
          >
            <IcBroadcast size={14} /> Pra sala toda
          </button>
          <button type="button" className={scope === 'local' ? 'active' : ''} onClick={() => setScope('local')}>
            <IcHeadphones size={14} /> Só pra mim
          </button>
        </div>

        <div className="rc-radinho-search">
          <IcSearch size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Nome, estilo ou cidade: "rock curitiba"'
            aria-label="Buscar rádio"
          />
          {query && <button type="button" onClick={() => setQuery('')}>×</button>}
        </div>

        <div className="rc-radinho-regions">
          <button type="button" className={region === 'br' ? 'active' : ''} onClick={() => { setRegion('br'); if (tab === 'favs') setTab('trending'); }}>
            Brasil
          </button>
          <button type="button" className={region === 'global' ? 'active' : ''} onClick={() => { setRegion('global'); if (tab === 'favs') setTab('trending'); }}>
            Outros países
          </button>
          <button type="button" className="rc-local-file-btn" onClick={() => localFileRef.current?.click()}>
            <IcFolder size={13} /> Do meu computador
          </button>
          <input
            hidden
            ref={localFileRef}
            type="file"
            accept="audio/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onPlayLocal({ name: file.name, url: URL.createObjectURL(file) });
              e.target.value = '';
            }}
          />
        </div>

        <div className="rc-radinho-tabs">
          {tabs.map(([id, label]) => (
            <button key={id} type="button" className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="rc-radinho-list">
          {loading && !stations.length ? (
            <p className="rc-muted">Sintonizando frequências…</p>
          ) : !stations.length ? (
            <p className="rc-muted">Nenhuma estação encontrada. Tente outro termo.</p>
          ) : (
            stations.map((s) => {
              const isPlaying = activeStation?.url === s.url || roomRadio?.streamUrl === s.url;
              const isFav = favs.some((f) => f.url === s.url);
              return (
                <div key={s.id} className={`rc-station-row ${isPlaying ? 'playing' : ''}`}>
                  <div className="rc-station-art">
                    {s.favicon ? <img src={s.favicon} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : <IcRadio size={18} />}
                  </div>
                  <div className="rc-station-info">
                    <strong>{s.name}</strong>
                    <small>{s.bitrate ? `${s.bitrate} kbps` : 'Stream'}{s.tags ? ` · ${s.tags}` : ''}</small>
                  </div>
                  <button
                    type="button"
                    className={`rc-fav-btn ${isFav ? 'on' : ''}`}
                    title={isFav ? 'Remover dos favoritos' : 'Favoritar'}
                    onClick={() => toggleFav(s)}
                  >
                    ★
                  </button>
                  <button
                    type="button"
                    className={`rc-play-btn ${isPlaying ? 'active' : ''}`}
                    onClick={() => (isPlaying ? onStopAll() : handlePlay(s))}
                  >
                    {isPlaying ? 'Parar' : scope === 'room' && inCall ? 'Tocar na sala' : 'Tocar'}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {(activeStation || roomRadio) && (
          <footer className="rc-radinho-player">
            <div className="rc-player-meta">
              <span className="rc-eq-mini" aria-hidden="true"><i /><i /><i /></span>
              <div>
                <strong>{roomRadio?.stationName || activeStation?.name}</strong>
                <small>{roomRadio ? `Na sala · por ${roomRadio.startedByName}` : 'Só pra você'}</small>
              </div>
            </div>
            <label className="rc-player-vol">
              <span>Vol</span>
              <input type="range" min={0} max={100} value={volume} onChange={(e) => onVolume(Number(e.target.value))} />
            </label>
            <button type="button" className="rc-danger-btn" onClick={onStopAll} title="Parar rádio">
              <IcStop size={14} /> Parar
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}
