import { useCallback, useEffect, useRef, useState } from 'react';
import { api, apiUpload } from './community';
import { IcClose, IcFilm, IcFolder, IcPlus, IcTrash } from './icons';
import CinemaPlayer, { clock } from './CinemaPlayer';
import './cineminha.css';

export type CinemaState = {
  version: number;
  now: number;
  session: null | {
    id: string;
    position: number;
    duration: number;
    at: number;
    playing: boolean;
    version: number;
  };
};
export type Video = {
  id: string;
  title: string;
  folder: string | null;
  editable: boolean;
  status: 'upload' | 'probing' | 'queued' | 'ready' | 'failed';
  size: number;
  received: number;
  original: string | null;
  height: number;
  duration: number;
  thumb: number;
  last_played: number | null;
  resume: number;
  error: string | null;
  qualities: { height: number; status: 'available' | 'queued' | 'encoding' | 'ready' | 'failed' }[];
  metadata: null | {
    name: string;
    kind: 'tv' | 'movie';
    year: string;
    overview: string;
    rating: string;
    cast: string[];
    poster: string | null;
  };
};
type Library = CinemaState & {
  videos: Video[];
  folders: { id: string; name: string; editable: boolean }[];
  tmdb: boolean;
  free: number;
};
type Props = {
  channelId: string;
  channelName: string;
  open: boolean;
  event: CinemaState | null;
  revision: number;
  onClose: () => void;
};
const bytes = (size: number) =>
  size >= 1024 ** 3 ? (size / 1024 ** 3).toFixed(1) + ' GiB' : Math.ceil(size / 1024 ** 2) + ' MiB';
const playable = (v: Video) =>
  v.status === 'ready' && (!!v.original || v.qualities.some((q) => q.status === 'ready'));
const label = (v: Video) =>
  v.status === 'upload'
    ? 'Envio · ' + Math.floor((100 * v.received) / v.size) + '%'
    : v.error ||
      (playable(v)
        ? clock(v.duration)
        : v.qualities.some((q) => q.status === 'failed')
          ? 'Falha na conversão'
          : 'Preparando…');
async function fingerprint(file: File) {
  const sample = new Blob([file.size + '-' + file.lastModified, file.slice(0, 65536), file.slice(-65536)]);
  const digest = await crypto.subtle.digest('SHA-256', await sample.arrayBuffer());
  return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('');
}
function Cover({ v, url }: { v: Video; url: string }) {
  const [failed, setFailed] = useState('');
  const poster = v.metadata?.poster;
  const src = poster && poster !== failed ? poster : v.thumb ? url + '/cover' : null;
  return (
    <div className={'cin-cover' + (src === poster ? ' cin-poster' : '')}>
      {src && src !== failed ? (
        <img loading="lazy" alt="" src={src} referrerPolicy="no-referrer" onError={() => setFailed(src)} />
      ) : (
        <IcFilm size={38} />
      )}
    </div>
  );
}
export default function Cineminha({ channelId, channelName, open, event, revision, onClose }: Props) {
  const root = '/cinema/' + channelId;
  const videoUrl = (id: string) => '/api' + root + '/videos/' + id;
  const [library, setLibrary] = useState<Library>();
  const [state, setState] = useState<CinemaState>();
  const [offset, setOffset] = useState<number>();
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [active, setActive] = useState('');
  const [adding, setAdding] = useState(false);
  const [progress, setProgress] = useState<{ name: string; sent: number; size: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);
  const serial = useRef(0);
  const report = useCallback(
    (e: unknown) => setError(e instanceof Error ? e.message : 'Não foi possível atualizar a sala.'),
    [],
  );
  const sync = useCallback((next: CinemaState) => {
    setState((prev) => (!prev || prev.version < next.version ? next : prev));
  }, []);
  const reload = useCallback(async () => {
    const sequence = ++serial.current;
    try {
      const data = await api<Library>(root);
      if (sequence !== serial.current) return;
      setLibrary(data);
      sync(data);
    } catch (e) {
      report(e);
    }
  }, [root, sync, report]);
  useEffect(() => {
    if (event) sync(event);
  }, [event, sync]);
  useEffect(() => {
    if (open) void reload();
  }, [open, reload, revision, event?.session?.id]);
  useEffect(() => {
    if (!open) return;
    let disposed = false;
    const calibrate = async () => {
      if (document.hidden) return;
      const before = Date.now();
      try {
        const next = await api<CinemaState>(root + '/state');
        const after = Date.now();
        if (disposed) return;
        sync(next);
        setOffset((prev) =>
          prev !== undefined && after - before > 1500 ? prev : next.now - (before + after) / 2,
        );
      } catch (e) {
        if (!disposed) report(e);
      }
    };
    const interval = setInterval(calibrate, 15000);
    document.addEventListener('visibilitychange', calibrate);
    void calibrate();
    return () => {
      disposed = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', calibrate);
    };
  }, [root, open, sync, report]);
  useEffect(
    () => () => {
      uploading.current = false;
      serial.current++;
    },
    [],
  );
  const session = state?.session;
  useEffect(() => {
    if (open && session?.id) document.querySelector('.rc-cinema')?.scrollTo(0, 0);
  }, [open, session?.id]);
  const folders = library?.folders || [];
  const folder = folders.find((f) => f.id === filter);
  const videos = library?.videos || [];
  const current = videos.find((v) => v.id === session?.id);
  const selected = videos.find((v) => v.id === active);
  const entries = videos.filter((v) => {
    if (
      ![v.title, v.metadata?.name, ...(v.metadata?.cast || [])]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    )
      return false;
    if (folder) return v.folder === folder.id;
    if (filter === 'recent') return !!v.last_played;
    if (filter === 'movie' || filter === 'tv') return v.metadata?.kind === filter;
    return true;
  });
  if (filter === 'recent') entries.sort((a, b) => Number(b.last_played) - Number(a.last_played));
  async function change(path: string, method: string, body?: unknown) {
    setError('');
    try {
      const result = await api<{ id?: string }>(root + path, method, body);
      if (result.id) {
        setFilter(result.id);
        setSearch('');
        setAdding(false);
      }
      await reload();
      return true;
    } catch (e) {
      report(e);
      return false;
    }
  }
  async function control(command: string, position?: number, id = session?.id, resume = false) {
    setError('');
    try {
      sync(
        await api<CinemaState>(root + '/control', 'POST', {
          command,
          position,
          id,
          resume,
          version: session?.version,
        }),
      );
      setActive('');
      if (command === 'start' || command === 'stop') await reload();
    } catch (e) {
      report(e);
      void reload();
    }
  }
  async function upload(file: File) {
    if (uploading.current) return;
    uploading.current = true;
    setError('');
    setProgress({ name: file.name, sent: 0, size: file.size });
    try {
      const { id, offset, block } = await api<{ id: string; offset: number; block: number }>(
        root + '/uploads',
        'POST',
        {
          title: file.name.replace(/\.[^.]+$/, '').slice(0, 180) || 'Sem título',
          folder: folder?.id,
          size: file.size,
          fingerprint: await fingerprint(file),
        },
      );
      let sent = offset;
      while (sent < file.size && uploading.current) {
        const result = await apiUpload<{ offset: number }>(
          root + '/uploads/' + id + '/' + sent,
          file.slice(sent, sent + block),
        );
        sent = result.offset;
        setProgress({ name: file.name, sent, size: file.size });
      }
      setFilter(folder?.id || 'all');
      setSearch('');
    } catch (e) {
      report(e);
    } finally {
      uploading.current = false;
      setProgress(null);
      void reload();
    }
  }
  if (!open) return null;
  const info = selected?.metadata;
  const tabs = [
    ['all', 'Tudo'],
    ['recent', 'Últimos assistidos'],
    ...(library?.tmdb
      ? [
          ['movie', 'Filmes'],
          ['tv', 'Séries'],
        ]
      : []),
  ];
  return (
    <div
      className="rc-overlay cin-overlay"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' && !document.fullscreenElement) onClose();
      }}
    >
      <section className="rc-dialog rc-cinema" role="dialog" aria-modal="true" aria-label="Cineminha">
        <header>
          <div className="cin-row">
            <span className="cin-symbol">
              <IcFilm size={24} />
            </span>
            <div>
              <h2>Cineminha</h2>
              <small>{channelName} · Sala de voz</small>
            </div>
          </div>
          <button
            autoFocus
            className="rc-icon"
            aria-label="Fechar Cineminha"
            title="Fechar só para mim"
            onClick={onClose}
          >
            <IcClose size={18} />
          </button>
        </header>
        {error && (
          <div className="cin-alert" role="alert">
            {error}
            <button className="rc-icon" onClick={() => setError('')} aria-label="Dispensar">
              <IcClose size={14} />
            </button>
          </div>
        )}
        {session && current && offset !== undefined && (
          <>
            <CinemaPlayer
              key={current.id}
              base={videoUrl(current.id)}
              video={current}
              session={session}
              offset={offset}
              control={control}
              request={async (height) => {
                if (!(await change('/videos/' + current.id + '/quality', 'POST', { height }))) throw Error();
              }}
            />
            <div className="cin-row cin-now">
              <div className="cin-grow">
                <span className="rc-player-kicker">EM EXIBIÇÃO</span>
                <h3>{current.title}</h3>
                <small>Play, pausa e posição valem para toda a sala.</small>
              </div>
              <button
                className="rc-secondary"
                onClick={() => {
                  if (confirm('Encerrar a sessão para todos?')) void control('stop');
                }}
              >
                Encerrar sessão
              </button>
            </div>
          </>
        )}
        <div className="cin-row cin-actions">
          <h3 className="cin-grow">Biblioteca</h3>
          <input
            ref={input}
            hidden
            type="file"
            accept="video/mp4,video/webm,video/quicktime,.mkv,.m4v"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
              e.target.value = '';
            }}
          />
          <button className="rc-secondary" onClick={() => setAdding(!adding)}>
            <IcFolder size={15} /> Nova pasta
          </button>
          <button className="rc-primary" disabled={!!progress} onClick={() => input.current?.click()}>
            <IcPlus size={16} /> Enviar vídeo
          </button>
        </div>
        {progress && (
          <div className="cin-row cin-progress">
            <div className="cin-grow">
              <strong>{progress.name}</strong>
              <progress max={progress.size} value={progress.sent} />
              <small>
                {bytes(progress.sent)} de {bytes(progress.size)}
              </small>
            </div>
            <button
              className="rc-secondary"
              onClick={() => {
                uploading.current = false;
              }}
            >
              Pausar envio
            </button>
          </div>
        )}
        {adding && (
          <form
            className="cin-row"
            onSubmit={(e) => {
              e.preventDefault();
              void change('/folders', 'POST', { name: new FormData(e.currentTarget).get('name') });
            }}
          >
            <input
              autoFocus
              name="name"
              required
              maxLength={60}
              placeholder="Nome da pasta"
              aria-label="Nome da pasta"
            />
            <button className="rc-primary">Criar</button>
          </form>
        )}
        <div className="cin-tools">
          <nav>
            {[...tabs, ...folders.map((f) => [f.id, f.name])].map(([id, name]) => (
              <button
                key={id}
                aria-pressed={filter === id}
                onClick={() => {
                  setFilter(id);
                  setActive('');
                }}
              >
                {folders.some((f) => f.id === id) && <IcFolder size={14} />}
                {name}
              </button>
            ))}
          </nav>
          {folder?.editable && (
            <button
              aria-label="Excluir pasta"
              className="rc-icon"
              onClick={() => {
                if (confirm('Remover a pasta e manter os vídeos na biblioteca?'))
                  void change('/folders/' + folder.id, 'DELETE').then((ok) => {
                    if (ok) setFilter('all');
                  });
              }}
            >
              <IcTrash size={15} />
            </button>
          )}
          <input
            type="search"
            placeholder="Buscar na biblioteca"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar na biblioteca"
          />
        </div>
        {selected && (
          <section className="cin-detail" key={selected.id}>
            <Cover v={selected} url={videoUrl(selected.id)} />
            <div>
              <div className="cin-row">
                <h3 className="cin-grow">{info?.name || selected.title}</h3>
                <button className="rc-icon" aria-label="Fechar detalhes" onClick={() => setActive('')}>
                  <IcClose size={16} />
                </button>
              </div>
              <small>
                {[
                  info?.year,
                  info && '★ ' + info.rating,
                  selected.height > 0 && selected.height + 'p',
                  bytes(selected.size),
                  label(selected),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              {info && (
                <>
                  <p>{info.overview}</p>
                  <small>{info.cast.join(' · ')}</small>
                </>
              )}
              {selected.status === 'upload' && (
                <p>Selecione o mesmo arquivo em Enviar vídeo para continuar de onde parou.</p>
              )}
              <div className="cin-row">
                {playable(selected) && (
                  <>
                    {selected.resume > 0 && (
                      <button className="rc-primary" onClick={() => control('start', 0, selected.id, true)}>
                        Continuar em {clock(selected.resume)}
                      </button>
                    )}
                    <button
                      className={selected.resume ? 'rc-secondary' : 'rc-primary'}
                      onClick={() => control('start', 0, selected.id)}
                    >
                      {selected.resume ? 'Do início' : 'Assistir juntos'}
                    </button>
                  </>
                )}
              </div>
              {selected.status === 'ready' && (
                <div className="cin-row">
                  {selected.qualities.map((q) => (
                    <button
                      key={q.height}
                      className="rc-secondary"
                      disabled={q.status !== 'available' && q.status !== 'failed'}
                      onClick={() => change('/videos/' + selected.id + '/quality', 'POST', { height: q.height })}
                    >
                      {q.status === 'ready'
                        ? '✓'
                        : q.status === 'failed'
                          ? 'Tentar de novo'
                          : q.status === 'available'
                            ? 'Preparar'
                            : 'Na fila'}{' '}
                      {q.height}p
                    </button>
                  ))}
                </div>
              )}
              {selected.editable && (
                <details>
                  <summary>Editar e organizar</summary>
                  <form
                    className="cin-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void change(
                        '/videos/' + selected.id,
                        'PATCH',
                        Object.fromEntries(new FormData(e.currentTarget)),
                      ).then((ok) => {
                        if (ok) setActive('');
                      });
                    }}
                  >
                    <input
                      name="title"
                      required
                      maxLength={180}
                      aria-label="Título"
                      defaultValue={selected.title}
                    />
                    <select name="folder" aria-label="Pasta" defaultValue={selected.folder || ''}>
                      <option value="">Sem pasta</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                    <button className="rc-primary">Salvar</button>
                    <button
                      className="rc-secondary"
                      type="button"
                      onClick={() => {
                        if (confirm('Excluir o vídeo e todas as qualidades?'))
                          void change('/videos/' + selected.id, 'DELETE');
                      }}
                    >
                      <IcTrash size={14} /> Excluir
                    </button>
                  </form>
                </details>
              )}
            </div>
          </section>
        )}
        {entries.length ? (
          <div className="cin-grid">
            {entries.map((v) => (
              <button
                key={v.id}
                className="cin-tile"
                aria-pressed={v.id === selected?.id}
                onClick={(e) => {
                  setActive(v.id === selected?.id ? '' : v.id);
                  const panel = e.currentTarget.closest('.rc-cinema');
                  requestAnimationFrame(() =>
                    panel?.querySelector('.cin-detail')?.scrollIntoView({ block: 'nearest' }),
                  );
                }}
              >
                <Cover v={v} url={videoUrl(v.id)} />
                <span className="cin-tag">{label(v)}</span>
                {v.resume > 0 && <progress value={v.resume} max={v.duration} />}
                <strong>{v.title}</strong>
                <small>
                  {[
                    v.metadata?.year,
                    v.metadata && '★ ' + v.metadata.rating,
                    v.height ? v.height + 'p' : bytes(v.size),
                    v.resume > 0 && 'Em ' + clock(v.resume),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </button>
            ))}
          </div>
        ) : (
          <div className="cin-empty">
            <IcFilm size={36} />
            <h3>
              {!library
                ? 'Carregando…'
                : search
                  ? 'Nenhum resultado'
                  : filter === 'recent'
                    ? 'Ainda não assistiram juntos'
                    : folder
                      ? 'Pasta vazia'
                      : 'Escolha o primeiro vídeo da sala'}
            </h3>
            <p>
              {search
                ? 'Tente outro título.'
                : 'Envie um MP4, WebM, MOV ou MKV. Quem está na chamada pode assistir e controlar a sessão.'}
            </p>
          </div>
        )}
        {library && (
          <small>
            {bytes(library.free)} livres para vídeos · Envie apenas conteúdo autorizado. Para retomar, selecione o
            mesmo arquivo em até 72 h.
          </small>
        )}
        {library?.tmdb && (
          <details>
            <summary>Créditos do catálogo</summary>
            <img
              width="90"
              alt="TMDB"
              referrerPolicy="no-referrer"
              src="https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg"
            />
            <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
          </details>
        )}
      </section>
    </div>
  );
}
