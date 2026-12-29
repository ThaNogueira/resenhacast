import { useEffect, useState, type CSSProperties } from "react";
import type { User } from "./community";
import {
  AvatarWithCosmetics,
  ForgeDecoThumb,
  NameplateBackdrop,
  ProfileEffectLayer,
} from "./cosmetics";
import { IcClose, IcFolder, IcScreen, IcSignal, IcVolume } from "./icons";
import { RezenhexLogo } from "./Rezenhex";
import type { DesktopUpdaterState } from "./vite-env";
import {
  APP_DISPLAY_VERSION,
  PATCH_NOTES_RELEASES,
  WHATS_NEW_RELEASE,
  type PatchNoteRelease,
  type WhatsNewAction,
  type WhatsNewItem,
} from "./whatsNew";
import "./whatsNew.css";

function HighlightPreview({
  kind,
  user,
  avatarOf,
}: {
  kind: WhatsNewItem["previewKind"];
  user: User;
  avatarOf: (value: string, name: string) => string;
}) {
  const name = user.display_name || user.username;
  if (kind === "stream-audio") {
    return (
      <div
        className="rc-wn-item-thumb"
        style={{
          background: "linear-gradient(135deg, #071923 0%, #0e3a47 100%)",
          color: "#22d3ee",
        }}
      >
        <div className="rc-wn-mini-bars" aria-hidden="true">
          <span style={{ height: 14 }} />
          <span style={{ height: 26 }} />
          <span style={{ height: 34 }} />
          <span style={{ height: 22 }} />
          <span style={{ height: 30 }} />
        </div>
      </div>
    );
  }
  if (kind === "game-lag") {
    return (
      <div
        className="rc-wn-item-thumb"
        style={{
          background: "linear-gradient(135deg, #0f172a 0%, #14332b 100%)",
          color: "#34d399",
        }}
      >
        <div style={{ display: "grid", placeItems: "center", gap: 2 }}>
          <IcSignal size={22} />
          <span style={{ fontSize: 9.5, fontWeight: 800, fontFamily: "var(--font-mono)" }}>0ms UI</span>
        </div>
      </div>
    );
  }
  if (kind === "stream-video") {
    return (
      <div
        className="rc-wn-item-thumb"
        style={{
          background: "linear-gradient(135deg, #1b1332 0%, #132842 100%)",
          color: "#a78bfa",
        }}
      >
        <div style={{ display: "grid", placeItems: "center", gap: 2 }}>
          <IcScreen size={21} />
          <span style={{ fontSize: 9, fontWeight: 800, fontFamily: "var(--font-mono)", color: "#67e8f9" }}>
            1080p60
          </span>
        </div>
      </div>
    );
  }
  if (kind === "patch-folders") {
    return (
      <div
        className="rc-wn-item-thumb"
        style={{
          background: "linear-gradient(135deg, #1f1b14 0%, #2c2111 100%)",
          color: "#fbbf24",
        }}
      >
        <div style={{ display: "grid", placeItems: "center", gap: 2 }}>
          <IcFolder size={22} />
          <span style={{ fontSize: 9, fontWeight: 800, fontFamily: "var(--font-mono)" }}>3 vers.</span>
        </div>
      </div>
    );
  }
  if (kind === "effects") {
    return (
      <div className="rc-wn-item-thumb" style={{ background: "#141722" }}>
        <div className="rc-fx-mini-card" style={{ width: 44, height: 42 }}>
          <ProfileEffectLayer effect="dragon-storm" variant="tile" lightweight />
          <div className="rc-card-clip rc-fx-mini-clip">
            <div className="rc-fx-mini-banner" style={{ height: 11, background: "linear-gradient(120deg, #9333ea, #22d3ee)" }} />
            <div className="rc-fx-mini-av" style={{ width: 12, height: 12, margin: "-6px 0 0 5px" }} />
          </div>
        </div>
      </div>
    );
  }
  if (kind === "frames") {
    return (
      <div className="rc-wn-item-thumb">
        <AvatarWithCosmetics
          avatar={avatarOf(user.avatar, name)}
          name={name}
          size={44}
          cosmetics={{ avatar_deco: "hollow-void" }}
        />
      </div>
    );
  }
  if (kind === "nameplates") {
    return (
      <div className="rc-wn-item-thumb" style={{ overflow: "hidden", padding: 4 }}>
        <div className="rc-has-nameplate" style={{ width: "100%", height: 34, display: "flex", alignItems: "center", gap: 4, padding: "0 5px" }}>
          <NameplateBackdrop nameplate="black-hole-horizon" />
          <AvatarWithCosmetics avatar={avatarOf(user.avatar, name)} name={name} size={18} />
          <span style={{ fontSize: 9, fontWeight: 700, overflow: "hidden", whiteSpace: "nowrap" }}>Neon</span>
        </div>
      </div>
    );
  }
  if (kind === "forge") {
    return (
      <div className="rc-wn-item-thumb">
        <ForgeDecoThumb motif="orbital" c1="#22d3ee" c2="#f472b6" />
      </div>
    );
  }
  return (
    <div
      className="rc-wn-item-thumb"
      style={{
        overflow: "hidden",
        background: "linear-gradient(135deg, #0b1120 0%, #3b0764 55%, #0e7490 100%)",
      }}
    >
      <div style={{ display: "grid", gap: 4, width: "74%" }}>
        <span style={{ height: 6, borderRadius: 3, background: "#22d3ee" }} />
        <span style={{ height: 6, borderRadius: 3, background: "#f472b6", width: "72%" }} />
        <span style={{ height: 6, borderRadius: 3, background: "#fbbf24", width: "86%" }} />
      </div>
    </div>
  );
}

function LatestReleaseStage() {
  const metrics = [
    { label: "Áudio da Live", value: "48 kHz · 128 kbps", note: "Estéreo direto (0% cortes em 2º plano)", accent: "#22d3ee" },
    { label: "Modo Jogo (LoL)", value: "Zero Polling GPU", note: "APNGs, canvas e UI congelados fora de foco", accent: "#34d399" },
    { label: "Captura & Vídeo", value: "60 Hz · GPU H.264", note: "Sem queda falsa p/ 540p nem restart de tela", accent: "#a78bfa" },
  ];
  return (
    <div className="rc-wn-tech-stage" aria-label="Resumo técnico da otimização de transmissão">
      <div className="rc-wn-tech-head">
        <span className="rc-live">AO VIVO</span>
        <strong>Motor de Transmissão v1.0.51</strong>
        <span className="rc-wn-tech-chip">
          <IcVolume size={12} /> 1:1 Bit-Clean
        </span>
      </div>
      <div className="rc-wn-tech-list">
        {metrics.map((m) => (
          <div key={m.label} className="rc-wn-tech-row" style={{ "--wn-metric-color": m.accent } as CSSProperties}>
            <div className="rc-wn-tech-row-top">
              <span>{m.label}</span>
              <strong>{m.value}</strong>
            </div>
            <small>{m.note}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

export function WhatsNewModal({
  user,
  avatarOf,
  versionLabel,
  isDesktopApp,
  desktopUpdater,
  onCheckDesktopUpdates,
  onInstallDesktopUpdate,
  onNavigateFeature,
  onClose,
}: {
  user: User;
  avatarOf: (value: string, name: string) => string;
  versionLabel?: string;
  isDesktopApp?: boolean;
  desktopUpdater?: DesktopUpdaterState;
  onCheckDesktopUpdates?: () => void;
  onInstallDesktopUpdate?: () => void;
  onNavigateFeature: (action: WhatsNewAction) => void;
  onClose: () => void;
}) {
  const [selectedFolderIdx, setSelectedFolderIdx] = useState(0);
  const displayVersion = versionLabel || desktopUpdater?.version || APP_DISPLAY_VERSION;
  const activeRelease: PatchNoteRelease =
    PATCH_NOTES_RELEASES[selectedFolderIdx] || WHATS_NEW_RELEASE;
  const isMainFolder = selectedFolderIdx === 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="rc-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="rc-dialog rc-wn-modal" role="dialog" aria-modal="true" aria-label={`Patch Notes — versão ${displayVersion}`}>
        <header className="rc-wn-header">
          <div className="rc-wn-title-row">
            <RezenhexLogo size={20} variant="mark" />
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>Patch Notes · ResenhaCast</h2>
                <span className="rc-wn-ver-pill">v{displayVersion}</span>
              </div>
              <small style={{ fontSize: 11, color: "var(--text-dim)" }}>
                {activeRelease.dateLabel} · Navegue pelas pastas abaixo para ver o que mudou nas últimas 3 versões
              </small>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {isDesktopApp && (
              desktopUpdater?.state === "ready" ? (
                <button type="button" className="rc-desktop-update-btn" onClick={onInstallDesktopUpdate}>
                  Instalar v{desktopUpdater.availableVersion || ""}
                </button>
              ) : (
                <button
                  type="button"
                  className="rc-secondary"
                  style={{ fontSize: 11, padding: "5px 10px" }}
                  disabled={desktopUpdater?.state === "checking" || desktopUpdater?.state === "downloading"}
                  onClick={onCheckDesktopUpdates}
                >
                  {desktopUpdater?.state === "checking"
                    ? "Verificando…"
                    : desktopUpdater?.state === "downloading"
                      ? `Baixando ${desktopUpdater.percent || 0}%`
                      : "Buscar atualização"}
                </button>
              )
            )}
            <button type="button" className="rc-icon" aria-label="Fechar novidades" onClick={onClose}>
              <IcClose size={16} />
            </button>
          </div>
        </header>

        {/* Folder Bar — strictly last 3 versions */}
        <div className="rc-wn-folder-bar" role="tablist" aria-label="Pastas de versões dos Patch Notes">
          <div className="rc-wn-folder-tabs">
            {PATCH_NOTES_RELEASES.map((rel, idx) => {
              const active = idx === selectedFolderIdx;
              return (
                <button
                  key={rel.releaseId}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`rc-wn-folder-tab ${active ? "active" : ""} ${rel.isLatest ? "is-latest" : ""}`}
                  onClick={() => setSelectedFolderIdx(idx)}
                >
                  <IcFolder size={14} />
                  <span>{rel.isLatest ? `Página Principal · v${rel.version}` : `Pasta v${rel.version}`}</span>
                  {rel.isLatest && <em className="rc-wn-folder-tag">Atual</em>}
                </button>
              );
            })}
          </div>
          <span className="rc-wn-folder-cap">Últimas {PATCH_NOTES_RELEASES.length} versões</span>
        </div>

        <div className="rc-wn-body" role="tabpanel">
          {/* Hero / Version Summary Sheet */}
          <section className={`rc-wn-hero ${isMainFolder ? "" : "is-history"}`}>
            <div className="rc-wn-hero-copy">
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="rc-wn-item-badge">{activeRelease.badgeLabel}</span>
                <span className="rc-wn-commit-pill">
                  v{activeRelease.version}
                  {activeRelease.commitShort !== "atual" ? ` · ${activeRelease.commitShort}` : ""}
                </span>
                <span style={{ fontSize: 11.5, color: "var(--text-dim)" }}>{activeRelease.dateLabel}</span>
              </div>
              <h3>{activeRelease.headline}</h3>
              <p>{activeRelease.summary}</p>

              <ul className="rc-wn-bullet-list">
                {activeRelease.bullets.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>

              {!isMainFolder && (
                <div style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    className="rc-wn-preset-btn active"
                    onClick={() => setSelectedFolderIdx(0)}
                  >
                    ← Voltar para a Página Principal (v{WHATS_NEW_RELEASE.version})
                  </button>
                </div>
              )}
            </div>

            {isMainFolder && <LatestReleaseStage />}
          </section>

          {/* Feature Cards for the Selected Version Folder */}
          <div className="rc-wn-items">
            {activeRelease.items.map((item) => (
              <article key={item.id} className="rc-wn-item">
                <HighlightPreview kind={item.previewKind} user={user} avatarOf={avatarOf} />
                <div className="rc-wn-item-content">
                  <span className="rc-wn-item-badge">{item.badge}</span>
                  <h4>{item.title}</h4>
                  <p>{item.description}</p>
                  {item.action && (
                    <button
                      type="button"
                      className="rc-wn-cta"
                      onClick={() => onNavigateFeature(item.action!)}
                    >
                      <span>{item.action.label}</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>

        <footer className="rc-wn-footer">
          <small style={{ fontSize: 11.5, color: "var(--text-dim)" }}>
            Dica: clique em <strong>v{displayVersion}</strong> {isDesktopApp ? "na barra superior" : "ou no logo no topo"} quando quiser abrir as pastas de Patch Notes.
          </small>
          <button type="button" className="rc-primary" onClick={onClose}>
            Explorar ResenhaCast
          </button>
        </footer>
      </div>
    </div>
  );
}
