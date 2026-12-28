import { useEffect, useState, type CSSProperties } from "react";
import type { User } from "./community";
import {
  AvatarWithCosmetics,
  ForgeDecoThumb,
  NameplateBackdrop,
  ProfileEffectLayer,
  StyledDisplayName,
} from "./cosmetics";
import { IcClose } from "./icons";
import { bannerBackground, profileThemeStyle } from "./profile";
import { RezenhexLogo } from "./Rezenhex";
import type { DesktopUpdaterState } from "./vite-env";
import {
  APP_DISPLAY_VERSION,
  WHATS_NEW_RELEASE,
  WHATS_NEW_SHOWCASE_PRESETS,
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
  const [presetIdx, setPresetIdx] = useState(0);
  const preset = WHATS_NEW_SHOWCASE_PRESETS[presetIdx] || WHATS_NEW_SHOWCASE_PRESETS[0];
  const displayVersion = versionLabel || desktopUpdater?.version || APP_DISPLAY_VERSION;
  const previewName = user.display_name || user.username;
  const themeStyle = profileThemeStyle(preset.profileColor, preset.cosmetics.profile_color_b, "dark") as CSSProperties | undefined;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="rc-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="rc-dialog rc-wn-modal" role="dialog" aria-modal="true" aria-label={`Novidades da versão ${displayVersion}`}>
        <header className="rc-wn-header">
          <div className="rc-wn-title-row">
            <RezenhexLogo size={20} variant="mark" />
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>Novidades do ResenhaCast</h2>
                <span className="rc-wn-ver-pill">v{displayVersion}</span>
              </div>
              <small style={{ fontSize: 11, color: "var(--text-dim)" }}>
                {WHATS_NEW_RELEASE.dateLabel} · Clique nos botões para testar direto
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

        <div className="rc-wn-body">
          {/* Interactive Hero Showcase */}
          <section className="rc-wn-hero">
            <div className="rc-wn-hero-copy">
              <span className="rc-wn-item-badge">Atualização Visual</span>
              <h3>{WHATS_NEW_RELEASE.headline}</h3>
              <p>{WHATS_NEW_RELEASE.summary}</p>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-dim)", marginTop: 2 }}>
                Alterne a prévia ao vivo ao lado:
              </div>
              <div className="rc-wn-preset-switch" role="group" aria-label="Alternar amostra ao vivo">
                {WHATS_NEW_SHOWCASE_PRESETS.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`rc-wn-preset-btn ${idx === presetIdx ? "active" : ""}`}
                    onClick={() => setPresetIdx(idx)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rc-wn-hero-stage">
              <div className="rc-cosm-preview-card" style={themeStyle}>
                <ProfileEffectLayer effect={preset.cosmetics.profile_effect} variant="compact" allowOverflow />
                <div className="rc-card-clip">
                  <div
                    className="rc-cosm-preview-banner"
                    style={{ height: 64, background: bannerBackground(preset.banner, preset.profileColor, preset.cosmetics.profile_color_b) }}
                  />
                  <div className="rc-cosm-preview-body" style={{ paddingBottom: 11 }}>
                    <div className="rc-cosm-preview-av" style={{ marginTop: -24 }}>
                      <AvatarWithCosmetics
                        avatar={avatarOf(user.avatar, previewName)}
                        name={previewName}
                        size={52}
                        cosmetics={preset.cosmetics}
                        presenceStatus="online"
                        showPresence
                        dotCutout="var(--rc-p-surface, var(--bg-panel))"
                      />
                    </div>
                    <div style={{ fontSize: 15 }}>
                      <StyledDisplayName name={previewName} cosmetics={preset.cosmetics} />
                    </div>
                    <div style={{ fontSize: 11, color: "var(--rc-p-ink-2, var(--ink-2))", marginTop: 2 }}>
                      @{user.username} · bordas &amp; banner livres
                    </div>
                  </div>
                </div>
              </div>

              <div className="rc-member rc-has-nameplate" style={{ padding: "6px 9px", border: "1px solid var(--border)" }}>
                <NameplateBackdrop nameplate={preset.cosmetics.nameplate} />
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <AvatarWithCosmetics avatar={avatarOf(user.avatar, previewName)} name={previewName} size={26} cosmetics={preset.cosmetics} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5 }}>
                      <StyledDisplayName name={previewName} cosmetics={preset.cosmetics} />
                    </div>
                    <div style={{ fontSize: 10, color: "rgba(241,245,249,0.85)" }}>Placa animada em ação</div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Direct Action Feature Cards */}
          <div className="rc-wn-items">
            {WHATS_NEW_RELEASE.items.map((item) => (
              <article key={item.id} className="rc-wn-item">
                <HighlightPreview kind={item.previewKind} user={user} avatarOf={avatarOf} />
                <div className="rc-wn-item-content">
                  <span className="rc-wn-item-badge">{item.badge}</span>
                  <h4>{item.title}</h4>
                  <p>{item.description}</p>
                  <button
                    type="button"
                    className="rc-wn-cta"
                    onClick={() => onNavigateFeature(item.action)}
                  >
                    <span>{item.action.label}</span>
                    <span aria-hidden="true">→</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>

        <footer className="rc-wn-footer">
          <small style={{ fontSize: 11.5, color: "var(--text-dim)" }}>
            Dica: clique em <strong>v{displayVersion}</strong> {isDesktopApp ? "no topo da janela" : "ou no logo no topo"} quando quiser rever esta tela.
          </small>
          <button type="button" className="rc-primary" onClick={onClose}>
            Explorar ResenhaCast
          </button>
        </footer>
      </div>
    </div>
  );
}
