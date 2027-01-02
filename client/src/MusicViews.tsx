import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from './community';
import './music.css';

type Provider = 'spotify' | 'lastfm';
export type MusicTrack = {
  provider: Provider; title: string; artist: string; album: string;
  cover: string; url: string; startedAt?: number; durationMs?: number;
};
type Service = {
  provider: Provider; account: string; configured: boolean; connected: boolean;
  sharing: boolean; error: string;
};
type Settings = { services: Service[] };
const loadError = 'Não foi possível consultar as conexões de música.';
const names = { spotify: 'Spotify', lastfm: 'Last.fm' };
export const LiveMusic = createContext<ReadonlyMap<string, MusicTrack>>(new Map());

function Note() {
  return <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <path d="M10 4.4 21 2v14a4.6 3.5-18 1 1-2-2.7V7.5l-7 1.6V18a4.6 3.5-18 1 1-2-2.7z" />
  </svg>;
}

export function MusicLine({ id, children }: { id: string; children: ReactNode }) {
  const track = useContext(LiveMusic).get(id);
  if (!track) return <>{children}</>;
  const text = track.title + ' · ' + track.artist;
  return <small className="rc-music-line" data-service={track.provider} title={'Ouvindo ' + text}>
    <Note /><span>{text}</span>
  </small>;
}

function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function Playhead({ start, duration }: { start: number; duration: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  const position = Math.min(duration, Math.max(0, now - start));
  return <div className="rc-music-time"><span>{clock(position)}</span>
    <progress value={position} max={duration} aria-label="Progresso da faixa" /><span>{clock(duration)}</span>
  </div>;
}

export function MusicCard({ id }: { id: string }) {
  const track = useContext(LiveMusic).get(id);
  const [failed, setFailed] = useState('');
  if (!track) return null;
  const { provider, title, artist, album, cover, url, startedAt, durationMs } = track;
  const text = 'Ouvindo ' + title + ' de ' + artist;
  return <section className="rc-music-card" aria-label={text} data-service={provider}>
    <div className="rc-music-head"><Note /> Ouvindo no {names[provider]}</div>
    <a href={url} target="_blank" rel="noopener noreferrer" aria-label={'Abrir ' + title + ' no ' + names[provider]}
      onClick={event => {
        if (window.resenhaDesktop?.openExternal) {
          event.preventDefault();
          void window.resenhaDesktop.openExternal(url);
        }
      }}>
      {cover && failed !== cover
        ? <img alt="" width="58" height="58" loading="lazy" referrerPolicy="no-referrer" src={cover} onError={() => setFailed(cover)} />
        : <span className="rc-music-placeholder"><Note /></span>}
      <span className="rc-music-meta">
        <strong title={title}>{title}</strong><span title={artist}>{artist}</span>
        {album && album !== title && <small title={album}>{album}</small>}
      </span>
      <span aria-hidden="true">↗</span>
    </a>
    {startedAt && durationMs ? <Playhead start={startedAt} duration={durationMs} /> : null}
  </section>;
}

export function MusicSettings({ userId, onNotice }: { userId: string; onNotice?: (s: string) => void }) {
  const [settings, setSettings] = useState<Settings>();
  const [pending, setPending] = useState<{ provider: Provider; url: string }>();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const revision = useRef(0);
  useEffect(() => {
    if (busy) return;
    let active = true;
    const refresh = async () => {
      const request = ++revision.current;
      try {
        const data = await api<Settings>('/music');
        if (active && request === revision.current) {
          setSettings(data);
          setError(previous => previous === loadError ? '' : previous);
        }
      } catch {
        if (active && request === revision.current) setError(loadError);
      }
    };
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [busy]);

  async function action(fn: () => Promise<void>) {
    revision.current++;
    setBusy(true);
    setError('');
    try { await fn(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível concluir.'); }
    finally { setBusy(false); }
  }
  function start(provider: Provider) {
    const desktop = window.resenhaDesktop?.openExternal;
    const tab = desktop ? null : window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    void action(async () => {
      try {
        const { url } = await api<{ url: string }>('/music/' + provider + '/start', 'POST');
        setPending({ provider, url });
        setPin('');
        if (desktop) await desktop(url);
        else if (tab) tab.location.replace(url);
      } catch (e) { tab?.close(); throw e; }
    });
  }
  function confirm(provider: Provider) {
    void action(async () => {
      setSettings(await api<Settings>('/music/' + provider + '/confirm', 'POST', { pin }));
      setPin('');
      setPending(undefined);
      onNotice?.(names[provider] + ' conectado. Ative a exibição para compartilhar.');
    });
  }
  return <section className="rc-music-settings" aria-label="Conexões de música">
    <h3>Música no perfil</h3>
    <p>Escolha uma fonte por vez. Amigos e pessoas dos seus servidores podem ver a faixa enquanto você estiver online. O modo Invisível oculta a música.</p>
    {!settings && !error && <p>Carregando conexões…</p>}
    {settings?.services.map(s => {
      const { provider, connected, configured, sharing } = s;
      const name = names[provider];
      return <div key={provider} className="rc-music-service" data-service={provider}>
        <div className="rc-music-row">
          <span className="rc-music-symbol"><Note /></span>
          <div><strong>{name}{s.account && ' · ' + s.account}</strong>
            <small>{!configured ? 'Aguardando configuração do servidor' : sharing ? 'Fonte ativa no perfil' : connected ? 'Conectado · Exibição desligada'
              : provider === 'spotify' ? 'Mostra a faixa atual e o progresso. Sessões privadas ficam ocultas.' : 'Mostra a faixa marcada como tocando agora no seu perfil público.'}</small>
          </div>
          {(!connected || s.error) && configured && <button type="button" className="rc-secondary" disabled={busy || !!pending}
            onClick={() => start(provider)}>{connected ? 'Reconectar' : 'Conectar'} {name}</button>}
        </div>
        {s.error && <p role="status">{s.error}</p>}
        {pending?.provider === provider && <form className="rc-music-pin" onSubmit={e => { e.preventDefault(); confirm(provider); }}>
          <p>Autorize no navegador e digite o código aqui em até 10 minutos. <a href={pending.url} target="_blank" rel="noopener noreferrer"
            onClick={e => { if (window.resenhaDesktop?.openExternal) { e.preventDefault(); void window.resenhaDesktop.openExternal(pending.url); } }}>Abrir autorização</a></p>
          <input aria-label={'Código do ' + name} autoFocus inputMode="numeric" autoComplete="one-time-code" placeholder="000000" maxLength={6}
            value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} />
          <button className="rc-primary" disabled={busy || pin.length !== 6}>Confirmar</button>
          <button type="button" className="rc-secondary" disabled={busy} onClick={() => { setPending(undefined); setPin(''); setError(''); }}>Cancelar</button>
        </form>}
        {connected && <div className="rc-music-actions">
          <label><input type="checkbox" checked={sharing} disabled={busy || (!configured && !sharing)}
            onChange={() => void action(async () => {
              setSettings(await api<Settings>('/music/source', 'PUT', { provider: sharing ? null : provider }));
            })} /> Mostrar {name} no perfil</label>
          <button type="button" className="rc-secondary" disabled={busy || !!pending} onClick={() => void action(async () => {
            setSettings(await api<Settings>('/music/' + provider, 'DELETE'));
            onNotice?.(name + ' desconectado.');
          })}>Desconectar</button>
        </div>}
      </div>;
    })}
    {error && <p role="alert">{error}</p>}
    <MusicCard id={userId} />
  </section>;
}
