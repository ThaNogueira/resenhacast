import { createContext, memo, useEffect, useState, type SVGProps } from 'react';
import type { GameActivity } from './community';
import type { DesktopGamesState } from './vite-env';
import { IcClose, IcDesktop, IcPlus, IcRefresh, IcTrash } from './icons';

export const LiveGames = createContext<ReadonlyMap<string, GameActivity>>(new Map());

// Filled mini controller icon in ResenhaCast Blue (#39B9EB), matching the Discord-style gamepad silhouette
// with crisp negative-space D-pad cross and action buttons via evenodd compound path.
export function IcControllerBlue({
  size = 14,
  className = '',
  ...rest
}: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      fillRule="evenodd"
      clipRule="evenodd"
      aria-hidden="true"
      className={`rc-game-ctrl-blue ${className}`.trim()}
      {...rest}
    >
      <path d="M6.9 5.5h10.2c2.25 0 4.02 1.56 4.44 3.77l.87 4.58c.39 2.05-.65 4.02-2.46 4.65-1.36.47-2.85-.06-3.79-1.28l-1.15-1.49a1.45 1.45 0 0 0-1.15-.56h-3.72c-.45 0-.87.21-1.15.56l-1.15 1.49c-.94 1.22-2.43 1.75-3.79 1.28-1.81-.63-2.85-2.6-2.46-4.65l.87-4.58C2.88 7.06 4.65 5.5 6.9 5.5ZM7.35 8.55a.65.65 0 0 1 .65-.65h.8a.65.65 0 0 1 .65.65v1.05h1.05a.65.65 0 0 1 .65.65v.8a.65.65 0 0 1-.65.65H9.45v1.05a.65.65 0 0 1-.65.65H8a.65.65 0 0 1-.65-.65V11.7H6.3a.65.65 0 0 1-.65-.65v-.8a.65.65 0 0 1 .65-.65h1.05V8.55Zm8.95.2a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3Zm-1.85 2.05a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3Zm3.7 0a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3Zm-1.85 2.05a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3Z" />
    </svg>
  );
}

function IcSteamMark({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-9.96 9.04l5.37 2.22a2.83 2.83 0 0 1 1.6-.49l2.4-3.48v-.05a3.78 3.78 0 1 1 3.78 3.78h-.09l-3.42 2.44c0 .06.01.12.01.18a2.84 2.84 0 0 1-5.63.57L2.24 14.6A10 10 0 1 0 12 2Zm3.19 5.5a2.52 2.52 0 1 0 0 5.04 2.52 2.52 0 0 0 0-5.04Zm0 1.26a1.26 1.26 0 1 1 0 2.52 1.26 1.26 0 0 1 0-2.52Zm-6.34 5.98a1.96 1.96 0 0 0-1.1-.33l1.3.54a1.45 1.45 0 0 1-.82 2.75l-1.26-.52a1.96 1.96 0 0 0 3.77-.74c0-.72-.39-1.35-.99-1.7Z" />
    </svg>
  );
}

export function formatGameElapsed(startedAt: number, now = Date.now()): string {
  const totalSec = Math.max(0, Math.floor((now - startedAt) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const GameElapsedTimer = memo(function GameElapsedTimer({ startedAt }: { startedAt: number }) {
  const [text, setText] = useState(() => formatGameElapsed(startedAt));

  useEffect(() => {
    setText(formatGameElapsed(startedAt));
    const tick = () => {
      // Pause DOM updates while the user is focused inside a game or window is occluded
      if (document.hidden || document.documentElement.hasAttribute('data-window-occluded')) return;
      setText(formatGameElapsed(startedAt));
    };
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);

  return <span>{text}</span>;
});

export const InlineGameStatus = memo(function InlineGameStatus({
  activity,
  hasExtraStatus = false,
  iconSize = 13,
}: {
  activity: GameActivity;
  hasExtraStatus?: boolean;
  iconSize?: number;
}) {
  const plus = (activity.extraCount || 0) + (hasExtraStatus ? 1 : 0);
  return (
    <span className="rc-inline-game" title={`Jogando ${activity.name}`}>
      <IcControllerBlue size={iconSize} />
      <span className="rc-inline-game-name">{activity.name}</span>
      {plus > 0 && <b className="rc-inline-game-plus">+{plus}</b>}
    </span>
  );
});

export const GameActivityCard = memo(function GameActivityCard({
  activity,
  iconOverride,
  large = false,
  compact = false,
}: {
  activity: GameActivity;
  iconOverride?: string;
  large?: boolean;
  compact?: boolean;
}) {
  const src = iconOverride || activity.iconUrl || '';
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const showImg = Boolean(src) && !imgFailed;
  const steamUrl = activity.steamAppId
    ? `https://store.steampowered.com/app/${encodeURIComponent(activity.steamAppId)}`
    : '';

  return (
    <section
      className={`rc-game-presence-card ${large ? 'is-large' : ''} ${compact ? 'is-compact' : ''}`.trim()}
      aria-label={`Jogando ${activity.name}`}
    >
      <header className="rc-game-presence-head">
        <span>Jogando</span>
        {Boolean(activity.extraCount && activity.extraCount > 0) && (
          <em className="rc-game-presence-extra">+{activity.extraCount}</em>
        )}
      </header>

      <div className="rc-game-presence-body">
        <div className="rc-game-presence-art">
          {showImg ? (
            <img
              src={src}
              alt={activity.name}
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <div className="rc-game-presence-fallback" aria-hidden="true">
              <IcControllerBlue size={large ? 32 : 26} />
            </div>
          )}
        </div>

        <div className="rc-game-presence-meta">
          <strong className="rc-game-presence-title" title={activity.name}>
            {activity.name}
          </strong>
          {activity.details && (
            <span className="rc-game-presence-details" title={activity.details}>
              {activity.details}
            </span>
          )}
          <div className="rc-game-presence-elapsed">
            <IcControllerBlue size={13} />
            <GameElapsedTimer startedAt={activity.startedAt} />
          </div>
        </div>
      </div>

      {steamUrl && !compact && (
        <a
          className="rc-game-steam-btn"
          href={steamUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            if (window.resenhaDesktop?.openExternal) {
              e.preventDefault();
              void window.resenhaDesktop.openExternal(steamUrl);
            }
          }}
        >
          <IcSteamMark size={14} />
          <span>Ver na Steam</span>
        </a>
      )}
    </section>
  );
});

export function GameActivitySettingsPanel({
  onDownloadDesktop,
  onNotice,
}: {
  onDownloadDesktop?: () => void;
  onNotice?: (msg: string) => void;
}) {
  const gamesApi = window.resenhaDesktop?.games;
  const isDesktop = Boolean(window.resenhaDesktop?.isDesktop && gamesApi);
  const [state, setState] = useState<DesktopGamesState>({
    enabled: true,
    current: null,
    candidates: [],
    customGames: [],
    disabledIds: [],
  });
  const [loading, setLoading] = useState(isDesktop);
  const [addingOpen, setAddingOpen] = useState(false);
  const [selectedExe, setSelectedExe] = useState('');
  const [customTitle, setCustomTitle] = useState('');

  useEffect(() => {
    if (!gamesApi) return;
    let alive = true;
    void gamesApi.scanNow().then((s) => {
      if (alive) {
        setState(s);
        setLoading(false);
      }
    }).catch(() => {
      if (alive) setLoading(false);
    });
    const unsub = gamesApi.onActivity(() => {
      void gamesApi.getState().then((s) => {
        if (alive) setState(s);
      }).catch(() => {});
    });
    return () => {
      alive = false;
      unsub();
    };
  }, [gamesApi]);

  if (!isDesktop) {
    return (
      <div className="rc-settings-stack">
        <div className="rc-game-settings-banner">
          <div className="rc-game-settings-banner-icon">
            <IcControllerBlue size={28} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h4>Detecção Automática de Jogos (Rich Presence)</h4>
            <p>
              No aplicativo <strong>ResenhaCast Desktop para Windows</strong>, os jogos abertos são detectados automaticamente — igual ao Discord — mostrando ícone, nome e tempo de jogo no seu perfil e abaixo do seu nome.
            </p>
            <p style={{ marginTop: 6 }}>
              Você ainda vê normalmente no navegador e no celular o que seus amigos estão jogando em tempo real!
            </p>
            {onDownloadDesktop && (
              <button type="button" className="rc-primary" style={{ marginTop: 12 }} onClick={onDownloadDesktop}>
                <IcDesktop size={15} /> Baixar ResenhaCast para Windows
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  async function toggleEnabled(next: boolean) {
    if (!gamesApi) return;
    const updated = await gamesApi.setEnabled(next);
    setState(updated);
    onNotice?.(next ? 'Atividade de jogos ativada no seu perfil.' : 'Atividade de jogos ocultada.');
  }

  async function refreshScan() {
    if (!gamesApi) return;
    setLoading(true);
    try {
      const updated = await gamesApi.scanNow();
      setState(updated);
    } finally {
      setLoading(false);
    }
  }

  async function handleAddCustom() {
    if (!gamesApi || !selectedExe) return;
    const title = customTitle.trim() || selectedExe.replace(/\.exe$/i, '');
    const updated = await gamesApi.addCustom(selectedExe, title);
    setState(updated);
    setAddingOpen(false);
    setSelectedExe('');
    setCustomTitle('');
    onNotice?.(`"${title}" adicionado aos seus jogos registrados!`);
  }

  return (
    <div className="rc-settings-stack">
      <div className="rc-game-settings-toggle-card">
        <div>
          <strong>Exibir atividade de jogo atual como mensagem de status</strong>
          <small>
            Mostra automaticamente o jogo que você está jogando, ícone e tempo decorrido no seu perfil e na lista de membros. No modo Invisível, a atividade fica oculta.
          </small>
        </div>
        <label className="rc-noise-switch" title="Alternar Rich Presence de jogos">
          <input
            type="checkbox"
            aria-label="Exibir atividade de jogo atual como mensagem de status"
            checked={state.enabled}
            onChange={(e) => void toggleEnabled(e.target.checked)}
          />
        </label>
      </div>

      <div className="rc-game-settings-now">
        <div className="rc-game-settings-sec-head">
          <span>STATUS DE DETECÇÃO ATUAL</span>
          <button type="button" className="rc-secondary rc-btn-xs" disabled={loading} onClick={() => void refreshScan()}>
            <IcRefresh size={13} /> {loading ? 'Verificando…' : 'Verificar agora'}
          </button>
        </div>

        {state.current ? (
          <div style={{ maxWidth: 340 }}>
            <GameActivityCard
              activity={{
                kind: 'game',
                name: state.current.name,
                details: state.current.details,
                startedAt: state.current.startedAt,
                steamAppId: state.current.steamAppId,
                extraCount: state.current.extraCount,
              }}
              iconOverride={state.current.iconDataUrl}
            />
          </div>
        ) : (
          <div className="rc-game-settings-empty">
            <IcControllerBlue size={24} />
            <div>
              <strong>Nenhum jogo em execução detectado</strong>
              <small>
                {state.enabled
                  ? 'Abra qualquer jogo da Steam, Riot, Epic, Battle.net, Xbox, Minecraft ou adicione um executável abaixo.'
                  : 'A exibição de atividade de jogos está desativada no interruptor acima.'}
              </small>
            </div>
          </div>
        )}
      </div>

      <div className="rc-game-settings-add-box">
        <div className="rc-game-settings-add-row">
          <span>Não achou seu jogo?</span>
          <button
            type="button"
            className="rc-link-inline"
            onClick={() => {
              const next = !addingOpen;
              setAddingOpen(next);
              if (next) void refreshScan();
            }}
          >
            {addingOpen ? 'Fechar' : 'Adicione-o!'}
          </button>
        </div>

        {addingOpen && (
          <div className="rc-game-settings-add-form">
            <label>
              Escolha uma janela aberta no PC
              <select
                value={selectedExe}
                onChange={(e) => {
                  const exe = e.target.value;
                  setSelectedExe(exe);
                  setCustomTitle(exe.replace(/\.exe$/i, ''));
                }}
              >
                <option value="">Selecione um processo…</option>
                {state.candidates.map((c) => (
                  <option key={c.exe} value={c.exe}>
                    {c.exe}
                  </option>
                ))}
              </select>
            </label>
            {selectedExe && (
              <label>
                Nome exibido no perfil
                <input
                  value={customTitle}
                  maxLength={80}
                  placeholder="Ex: Minecraft Modpack"
                  onChange={(e) => setCustomTitle(e.target.value)}
                />
              </label>
            )}
            <div className="rc-game-settings-add-actions">
              <button type="button" className="rc-primary rc-btn-xs" disabled={!selectedExe} onClick={() => void handleAddCustom()}>
                <IcPlus size={13} /> Adicionar jogo
              </button>
              <button type="button" className="rc-secondary rc-btn-xs" onClick={() => setAddingOpen(false)}>
                <IcClose size={13} /> Cancelar
              </button>
            </div>
          </div>
        )}
      </div>

      {state.customGames.length > 0 && (
        <div className="rc-game-settings-custom-list">
          <div className="rc-game-settings-sec-head">
            <span>JOGOS ADICIONADOS MANUALMENTE ({state.customGames.length})</span>
          </div>
          {state.customGames.map((g) => (
            <div key={g.exe} className="rc-game-custom-row">
              <div className="rc-game-custom-info">
                <strong>{g.name}</strong>
                <small>{g.exe}</small>
              </div>
              <div className="rc-game-custom-actions">
                <label className="rc-inline-check" title="Detectar este jogo">
                  <input
                    type="checkbox"
                    checked={!g.disabled}
                    onChange={(e) => {
                      if (!gamesApi) return;
                      void gamesApi.toggleDisabled(g.id, !e.target.checked).then(setState);
                    }}
                  />
                  <span>Ativo</span>
                </label>
                <button
                  type="button"
                  className="rc-icon danger"
                  title="Remover jogo adicionado"
                  aria-label={`Remover ${g.name}`}
                  onClick={() => {
                    if (!gamesApi) return;
                    void gamesApi.removeCustom(g.exe).then(setState);
                  }}
                >
                  <IcTrash size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
