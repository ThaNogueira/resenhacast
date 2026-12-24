import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, type RadioState } from './community';
import { IcBroadcast, IcClose, IcFolder, IcHeadphones, IcRadio, IcSearch, IcStop, IcVolume, IcVolumeOff } from './icons';

export interface Station {
  id: string;
  name: string;
  url: string;
  favicon: string;
  tags: string;
  bitrate: number;
  codec?: string;
  country: string;
  countryCode?: string;
  source?: string;
}

const RADIO_TABS: ReadonlyArray<readonly [string, string]> = [
  ['destaques', 'Em alta 24h'],
  ['favs', 'Favoritas'],
  ['brasil', 'Brasil'],
  ['mundo', 'Internacional'],
  ['lofi', 'Lo-Fi & Chill'],
  ['sertanejo', 'Sertanejo & Forró'],
  ['pagode', 'Pagode & Samba'],
  ['mpb_funk', 'MPB & Brasilidades'],
  ['pop', 'Pop & Hits'],
  ['rock', 'Rock & Metal'],
  ['eletronica', 'Eletrônica & Synth'],
  ['hiphop', 'Hip-Hop & Rap'],
  ['anime_games', 'Animes & Games'],
  ['jazz_blues', 'Jazz & Blues'],
  ['flashback', 'Flashback 80s/90s'],
  ['classica', 'Clássica'],
  ['noticias', 'Notícias & Esportes'],
];

const COUNTRY_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ['ALL', 'Todos os países'],
  ['BR', 'Brasil'],
  ['US', 'Estados Unidos'],
  ['GB', 'Reino Unido'],
  ['JP', 'Japão'],
  ['FR', 'França'],
  ['DE', 'Alemanha'],
  ['PT', 'Portugal'],
  ['ES', 'Espanha'],
  ['AR', 'Argentina'],
];

const CURATED_FALLBACK: Station[] = [
  { id: 'c-hunter-hitsbr', name: 'Hunter.FM — Hits Brasil', url: 'https://live.hunter.fm/hitsbrasil_high', favicon: '', tags: 'brasil, hits, pop, 24h', bitrate: 192, codec: 'MP3', country: 'Brasil', countryCode: 'BR', source: 'curated' },
  { id: 'c-hunter-sertanejo', name: 'Hunter.FM — Sertanejo', url: 'https://live.hunter.fm/sertanejo_high', favicon: '', tags: 'sertanejo, brasil, 24h', bitrate: 192, codec: 'MP3', country: 'Brasil', countryCode: 'BR', source: 'curated' },
  { id: 'c-hunter-pagode', name: 'Hunter.FM — Pagode', url: 'https://live.hunter.fm/pagode_high', favicon: '', tags: 'pagode, samba, brasil', bitrate: 192, codec: 'MP3', country: 'Brasil', countryCode: 'BR', source: 'curated' },
  { id: 'c-hunter-lofi', name: 'Hunter.FM — Lo-Fi', url: 'https://live.hunter.fm/lofi_high', favicon: '', tags: 'lofi, chill, estudo', bitrate: 192, codec: 'MP3', country: 'Brasil', countryCode: 'BR', source: 'curated' },
  { id: 'c-hunter-rock', name: 'Hunter.FM — Rock', url: 'https://live.hunter.fm/rock_high', favicon: '', tags: 'rock, classic rock', bitrate: 192, codec: 'MP3', country: 'Brasil', countryCode: 'BR', source: 'curated' },
  { id: 'c-89fm', name: '89 FM — A Rádio Rock', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/RADIO_89FMAAC.aac', favicon: '', tags: 'rock, alternativo, sp', bitrate: 128, codec: 'AAC+', country: 'Brasil', countryCode: 'BR', source: 'curated' },
  { id: 'c-soma-groove', name: 'SomaFM — Groove Salad', url: 'https://ice2.somafm.com/groovesalad-128-mp3', favicon: '', tags: 'ambient, chillout, lounge', bitrate: 128, codec: 'MP3', country: 'Estados Unidos', countryCode: 'US', source: 'somafm' },
  { id: 'c-nightride', name: 'Nightride FM — Synthwave', url: 'https://stream.nightride.fm/nightride.mp3', favicon: '', tags: 'synthwave, retrowave, 24h', bitrate: 192, codec: 'MP3', country: 'Internacional', countryCode: 'INTL', source: 'curated' },
];

const SOURCE_LABELS: Record<string, string> = {
  curated: 'Curadoria 24h',
  somafm: 'SomaFM',
  onlineradios: 'OnlineRadios',
  radiobrowser: 'Radio-Browser',
};

function loadFavs(): Station[] {
  try {
    const raw = localStorage.getItem('resenhacast:radio-favs');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function StationArt({ favicon, name }: { favicon: string; name: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [favicon]);
  return (
    <div className="rc-station-art" aria-hidden="true">
      {favicon && !broken ? (
        <img src={favicon} alt={name} loading="lazy" onError={() => setBroken(true)} />
      ) : (
        <IcRadio size={18} />
      )}
    </div>
  );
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
  const [country, setCountry] = useState<string>('ALL');
  const [tab, setTab] = useState<string>('destaques');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [stations, setStations] = useState<Station[]>(CURATED_FALLBACK);
  const [sourcesUsed, setSourcesUsed] = useState<string[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [favs, setFavs] = useState<Station[]>(loadFavs);
  const [customOpen, setCustomOpen] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [customName, setCustomName] = useState('');
  const [customError, setCustomError] = useState('');
  const lastNonZeroVolRef = useRef(volume > 0 ? volume : 65);
  const localFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (volume > 0) lastNonZeroVolRef.current = volume;
  }, [volume]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setOffset(0);
      setDebouncedQuery(query.trim());
    }, 240);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (tab === 'favs') {
      setLoading(false);
      setHasMore(false);
      return;
    }
    let cancelled = false;
    const isAppend = offset > 0;
    if (isAppend) setLoadingMore(true);
    else setLoading(true);

    const params = new URLSearchParams({
      category: tab,
      country,
      limit: '48',
      offset: String(offset),
    });
    if (debouncedQuery) params.set('q', debouncedQuery);

    api<{
      stations: Station[];
      sourcesUsed?: string[];
      hasMore?: boolean;
    }>(`/radio/stations?${params}`)
      .then((res) => {
        if (cancelled) return;
        const incoming = Array.isArray(res.stations) ? res.stations : [];
        if (isAppend) {
          setStations((prev) => {
            const seen = new Set(prev.map((p) => p.url));
            const merged = [...prev];
            for (const s of incoming) {
              if (!seen.has(s.url)) {
                seen.add(s.url);
                merged.push(s);
              }
            }
            return merged;
          });
        } else {
          setStations(incoming.length ? incoming : CURATED_FALLBACK);
        }
        setSourcesUsed(Array.isArray(res.sourcesUsed) ? res.sourcesUsed : []);
        setHasMore(Boolean(res.hasMore));
      })
      .catch(() => {
        if (cancelled) return;
        if (!isAppend) {
          setStations(CURATED_FALLBACK);
          setSourcesUsed(['curated']);
          setHasMore(false);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setLoadingMore(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [tab, country, debouncedQuery, offset]);

  const displayedStations = useMemo(() => {
    if (tab !== 'favs') return stations;
    const q = debouncedQuery.toLowerCase();
    return favs.filter((f) => {
      if (country !== 'ALL' && (f.countryCode || '').toUpperCase() !== country) return false;
      if (!q) return true;
      return `${f.name} ${f.tags} ${f.country}`.toLowerCase().includes(q);
    });
  }, [tab, stations, favs, debouncedQuery, country]);

  function selectTab(nextTab: string) {
    setOffset(0);
    setTab(nextTab);
  }

  function selectCountry(nextCountry: string) {
    setOffset(0);
    setCountry(nextCountry);
  }

  function toggleFav(s: Station) {
    const exists = favs.some((f) => f.url === s.url);
    const next = exists ? favs.filter((f) => f.url !== s.url) : [s, ...favs].slice(0, 60);
    setFavs(next);
    try {
      localStorage.setItem('resenhacast:radio-favs', JSON.stringify(next));
    } catch {
      /* noop */
    }
  }

  function handlePlay(s: Station) {
    if (scope === 'room' && inCall) onPlayRoom({ name: s.name, url: s.url, favicon: s.favicon });
    else onPlayLocal({ name: s.name, url: s.url });
  }

  function handleCustomSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = customUrl.trim();
    if (!/^https:\/\/\S+$/i.test(trimmed)) {
      setCustomError('Use uma URL HTTPS direta de áudio (ex.: https://servidor/stream).');
      return;
    }
    setCustomError('');
    const label = customName.trim() || (() => {
      try { return new URL(trimmed).hostname; } catch { return 'Rádio personalizada'; }
    })();
    handlePlay({
      id: `custom-${trimmed}`,
      name: label,
      url: trimmed,
      favicon: '',
      tags: 'stream direto',
      bitrate: 0,
      country: 'Web',
      countryCode: 'WEB',
      source: 'curated',
    });
    setCustomOpen(false);
  }

  const activeInfo = useMemo(() => {
    if (!activeStation && !roomRadio) return null;
    const url = roomRadio?.streamUrl || activeStation?.url || '';
    const match = stations.find((s) => s.url === url) || favs.find((s) => s.url === url);
    return {
      name: roomRadio?.stationName || activeStation?.name || 'Rádio ativa',
      favicon: roomRadio?.favicon || match?.favicon || '',
      sub: roomRadio ? `Na sala · por ${roomRadio.startedByName}` : 'Reproduzindo só pra você',
    };
  }, [activeStation, roomRadio, stations, favs]);

  return createPortal(
    <div className="rc-overlay rc-radinho-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="rc-dialog rc-radinho-dialog" role="dialog" aria-modal="true" aria-label="Radinho">
        <section className="rc-radinho-hero">
          <header className="rc-radinho-hero-head">
            <div className="rc-radinho-brand">
              <img src="/radex.webp" width="38" height="38" alt="Radex" />
              <div>
                <h2>Radinho · Radex</h2>
                <small>{scope === 'room' && inCall ? 'Na sala (quem quiser ouve)' : 'Escuta privada no seu fone'}</small>
              </div>
            </div>

            <div className="rc-radinho-hero-actions">
              <div className="rc-radinho-scope" role="group" aria-label="Destino do áudio">
                <button
                  type="button"
                  className={scope === 'room' ? 'active' : ''}
                  disabled={!inCall}
                  title={inCall ? 'Tocar para todos na sala' : 'Entre em um canal de voz para tocar na sala'}
                  onClick={() => setScope('room')}
                >
                  <IcBroadcast size={13} /> <span>Na sala</span>
                </button>
                <button type="button" className={scope === 'local' ? 'active' : ''} onClick={() => setScope('local')}>
                  <IcHeadphones size={13} /> <span>Só pra mim</span>
                </button>
              </div>

              <button
                type="button"
                className="rc-radinho-hero-btn"
                onClick={() => setCustomOpen((v) => !v)}
                aria-expanded={customOpen}
                title="Abrir URL de streaming HTTPS"
              >
                URL
              </button>
              <button
                type="button"
                className="rc-radinho-hero-btn"
                onClick={() => localFileRef.current?.click()}
                title="Tocar arquivo de áudio local"
              >
                <IcFolder size={13} /> <span className="rc-hide-xs">Arquivo</span>
              </button>
              <button type="button" className="rc-icon rc-radinho-close" onClick={onClose} aria-label="Fechar">
                <IcClose size={17} />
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
          </header>

          <div className="rc-radinho-hero-copy">
            <b>RADEX APRESENTA</b>
            <h3>O que vamos ouvir?</h3>
            <p>Estações 24h do Brasil e do mundo, sem sair da resenha.</p>
          </div>
        </section>

        {customOpen && (
          <form className="rc-radinho-custom" onSubmit={handleCustomSubmit}>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Nome da estação (opcional)"
              aria-label="Nome da estação personalizada"
            />
            <input
              type="url"
              value={customUrl}
              onChange={(e) => { setCustomUrl(e.target.value); setCustomError(''); }}
              placeholder="https://servidor-da-radio/stream"
              aria-label="URL HTTPS da rádio"
              required
            />
            <button type="submit" className="rc-primary">Tocar URL</button>
            {customError && <span className="rc-radinho-err">{customError}</span>}
          </form>
        )}

        <div className="rc-radinho-controls">
          <div className="rc-radinho-search">
            <IcSearch size={15} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Buscar estação, estilo ou país: "89 fm", "lofi", "japan"'
              aria-label="Buscar rádio"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Limpar busca">×</button>
            )}
          </div>

          <select
            className="rc-radinho-country"
            value={country}
            onChange={(e) => selectCountry(e.target.value)}
            aria-label="Filtrar por país"
          >
            {COUNTRY_OPTIONS.map(([code, label]) => (
              <option key={code} value={code}>{label}</option>
            ))}
          </select>
        </div>

        <nav className="rc-radinho-tabs" aria-label="Estilos e categorias">
          {RADIO_TABS.map(([id, label]) => (
            <button key={id} type="button" className={tab === id ? 'active' : ''} onClick={() => selectTab(id)}>
              {label}
              {id === 'favs' && favs.length > 0 && <span className="rc-tab-count">{favs.length}</span>}
            </button>
          ))}
        </nav>

        <div className="rc-radinho-meta-bar">
          <span>
            {loading && !displayedStations.length
              ? 'Buscando frequências…'
              : `${displayedStations.length} ${displayedStations.length === 1 ? 'estação' : 'estações'}`}
          </span>
          {tab !== 'favs' && sourcesUsed.length > 0 && (
            <span className="rc-radinho-sources">
              Fontes: {sourcesUsed.map((s) => SOURCE_LABELS[s] || s).join(' · ')}
            </span>
          )}
        </div>

        <div className="rc-radinho-list">
          {loading && !displayedStations.length ? (
            <div className="rc-radinho-empty">
              <p>Sintonizando estações 24h…</p>
            </div>
          ) : !displayedStations.length ? (
            <div className="rc-radinho-empty">
              <p>{tab === 'favs' ? 'Você ainda não favoritou nenhuma estação.' : 'Nenhuma estação encontrada. Tente outro filtro ou busca.'}</p>
            </div>
          ) : (
            <div className="rc-radinho-grid">
              {displayedStations.map((s) => {
                const isPlaying = activeStation?.url === s.url || roomRadio?.streamUrl === s.url;
                const isFav = favs.some((f) => f.url === s.url);
                const code = (s.countryCode || '').trim();
                const tech = [s.bitrate ? `${s.bitrate}k` : '', s.codec || ''].filter(Boolean).join(' ');
                return (
                  <article key={s.id} className={`rc-station-row ${isPlaying ? 'playing' : ''}`}>
                    <StationArt favicon={s.favicon} name={s.name} />
                    <div className="rc-station-info">
                      <strong title={s.name}>{s.name}</strong>
                      <small title={s.tags || s.country}>{s.tags || s.country || 'Transmissão 24h'}</small>
                      <div className="rc-station-badges">
                        {code && <span>{code}</span>}
                        {tech && <span>{tech}</span>}
                        {s.source && SOURCE_LABELS[s.source] && <span>{SOURCE_LABELS[s.source]}</span>}
                      </div>
                    </div>
                    <div className="rc-station-actions">
                      <button
                        type="button"
                        className={`rc-fav-btn ${isFav ? 'on' : ''}`}
                        title={isFav ? 'Remover dos favoritos' : 'Favoritar'}
                        aria-label={isFav ? `Remover ${s.name} dos favoritos` : `Favoritar ${s.name}`}
                        onClick={() => toggleFav(s)}
                      >
                        ★
                      </button>
                      <button
                        type="button"
                        className={`rc-play-btn ${isPlaying ? 'active' : ''}`}
                        onClick={() => (isPlaying ? onStopAll() : handlePlay(s))}
                      >
                        {isPlaying ? 'Parar' : scope === 'room' && inCall ? 'Na sala' : 'Ouvir'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {hasMore && tab !== 'favs' && !loading && (
            <div className="rc-radinho-more">
              <button
                type="button"
                className="rc-secondary"
                disabled={loadingMore}
                onClick={() => setOffset((prev) => prev + 48)}
              >
                {loadingMore ? 'Carregando mais…' : 'Carregar mais estações'}
              </button>
            </div>
          )}
        </div>

        {activeInfo && (
          <footer className="rc-radinho-player">
            <div className="rc-player-meta">
              {activeInfo.favicon ? (
                <img className="rc-player-thumb" src={activeInfo.favicon} alt="" />
              ) : (
                <span className="rc-eq-mini" aria-hidden="true"><i /><i /><i /></span>
              )}
              <div>
                <strong>{activeInfo.name}</strong>
                <small>{activeInfo.sub}</small>
              </div>
            </div>
            <label className="rc-player-vol">
              <button
                type="button"
                className="rc-vol-mute"
                title={volume > 0 ? 'Silenciar' : 'Restaurar volume'}
                aria-label={volume > 0 ? 'Silenciar rádio' : 'Restaurar volume da rádio'}
                onClick={() => onVolume(volume > 0 ? 0 : lastNonZeroVolRef.current)}
              >
                {volume === 0 ? <IcVolumeOff size={15} /> : <IcVolume size={15} />}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={volume}
                aria-label="Volume do radinho"
                onChange={(e) => onVolume(Number(e.target.value))}
              />
              <span>{volume}%</span>
            </label>
            <button type="button" className="rc-danger-btn" onClick={onStopAll} title="Parar rádio">
              <IcStop size={14} /> Parar
            </button>
          </footer>
        )}
      </div>
    </div>,
    document.body
  );
}
