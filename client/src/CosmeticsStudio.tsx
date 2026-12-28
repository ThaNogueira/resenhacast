import { useState, type CSSProperties } from "react";
import type { NameStyleEffect, NameStyleFont, ProfileSurface, UserCosmetics, User } from "./community";
import { bannerBackground, PROFILE_COLOR_PRESETS, profileThemeStyle } from "./profile";
import {
  AVATAR_DECOS,
  AvatarWithCosmetics,
  COSMETIC_BUNDLES,
  describeCosmeticToken,
  FORGE_DECO_MOTIFS,
  FORGE_EFFECT_MOTIFS,
  FORGE_NAMEPLATE_MOTIFS,
  FORGE_PALETTES,
  forgeRandomCosmetics,
  NAME_EFFECT_OPTIONS,
  NAME_FONT_OPTIONS,
  NAMEPLATES,
  NameplateBackdrop,
  PROFILE_EFFECTS,
  PROFILE_SURFACE_OPTIONS,
  ProfileEffectLayer,
  StyledDisplayName,
} from "./cosmetics";
import { ServerTagBadge } from "./components";

type StudioTab = "bundles" | "deco" | "effect" | "nameplate" | "name";

export function CosmeticsStudio({
  user,
  avatarOf,
  cosmetics,
  profileColor,
  banner,
  onChangeCosmetics,
  onChangeProfileColor,
  onChangeBanner,
  onSave,
  saving,
  savedNotice,
}: {
  user: User;
  avatarOf: (value: string, name: string) => string;
  cosmetics: UserCosmetics;
  profileColor: string;
  banner: string;
  onChangeCosmetics: (next: UserCosmetics) => void;
  onChangeProfileColor: (hex: string) => void;
  onChangeBanner?: (banner: string) => void;
  onSave?: () => void;
  saving?: boolean;
  savedNotice?: string;
}) {
  const [tab, setTab] = useState<StudioTab>("bundles");
  const [forgeC1, setForgeC1] = useState("#22d3ee");
  const [forgeC2, setForgeC2] = useState("#a855f7");
  const [forgeDecoMotif, setForgeDecoMotif] = useState<string>("orbital");
  const [forgeEffectMotif, setForgeEffectMotif] = useState<string>("petals");
  const [forgePlateMotif, setForgePlateMotif] = useState<string>("waves");

  const patch = (partial: Partial<UserCosmetics>) => {
    onChangeCosmetics({ ...cosmetics, ...partial });
  };

  const applyForgeAll = () => {
    const forged = forgeRandomCosmetics();
    onChangeCosmetics(forged.cosmetics);
    onChangeProfileColor(forged.profile_color);
  };

  const applyCustomForge = (kind: "deco" | "effect" | "nameplate") => {
    if (kind === "deco") patch({ avatar_deco: `forge:${forgeDecoMotif}:${forgeC1}:${forgeC2}` });
    if (kind === "effect") patch({ profile_effect: `forge:${forgeEffectMotif}:${forgeC1}:${forgeC2}` });
    if (kind === "nameplate") patch({ nameplate: `forge:${forgePlateMotif}:${forgeC1}:${forgeC2}` });
  };

  const surface = cosmetics.profile_surface || "dark";
  const themeStyle = profileThemeStyle(profileColor, cosmetics.profile_color_b, surface) as CSSProperties | undefined;
  const previewName = user.display_name || user.username;

  return (
    <div className="rc-cosm-studio">
      <div className="rc-cosm-controls">
        <div className="rc-forge-box">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink-1)" }}>
                Ateliê &amp; Forja de Cosméticos
              </div>
              <div style={{ fontSize: 11, color: "var(--ink-2)" }}>
                {AVATAR_DECOS.length} molduras dinâmicas por formato, {PROFILE_EFFECTS.length} efeitos animados de perfil, {NAMEPLATES.length} placas ilustradas, {NAME_FONT_OPTIONS.length} fontes e {NAME_EFFECT_OPTIONS.length} estilos de texto.
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" className="rc-primary" onClick={applyForgeAll}>
                ✦ Forjar Combo Aleatório
              </button>
              <button
                type="button"
                className="rc-secondary"
                onClick={() => onChangeCosmetics({})}
              >
                Limpar tudo
              </button>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 11, color: "var(--ink-2)" }}>
            <span>Moldura: <b>{describeCosmeticToken(cosmetics.avatar_deco, AVATAR_DECOS)}</b></span>
            <span>·</span>
            <span>Efeito: <b>{describeCosmeticToken(cosmetics.profile_effect, PROFILE_EFFECTS)}</b></span>
            <span>·</span>
            <span>Placa: <b>{describeCosmeticToken(cosmetics.nameplate, NAMEPLATES)}</b></span>
          </div>
        </div>

        <div className="rc-cosm-tabs" role="tablist" aria-label="Categorias de cosméticos">
          {([
            ["bundles", `✦ Combos (${COSMETIC_BUNDLES.length})`],
            ["deco", `Molduras (${AVATAR_DECOS.length})`],
            ["effect", `Efeitos (${PROFILE_EFFECTS.length})`],
            ["nameplate", `Placas (${NAMEPLATES.length})`],
            ["name", "Texto & Cartão"],
          ] as [StudioTab, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`rc-cosm-tab ${tab === id ? "active" : ""}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "bundles" && (
          <div className="rc-cosm-bundle-grid">
            {COSMETIC_BUNDLES.map((bundle) => {
              const bStyle = profileThemeStyle(
                bundle.profile_color,
                bundle.cosmetics.profile_color_b,
                bundle.cosmetics.profile_surface,
              ) as CSSProperties | undefined;
              return (
                <button
                  key={bundle.id}
                  type="button"
                  className="rc-cosm-bundle"
                  style={bStyle}
                  onClick={() => {
                    onChangeCosmetics({ ...bundle.cosmetics });
                    onChangeProfileColor(bundle.profile_color);
                    if (onChangeBanner) onChangeBanner(bundle.banner);
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12, width: "100%" }}>
                    <AvatarWithCosmetics
                      avatar={avatarOf(user.avatar, previewName)}
                      name={previewName}
                      size={42}
                      cosmetics={bundle.cosmetics}
                      presenceStatus="online"
                      showPresence
                      dotCutout="var(--bg-deep)"
                    />
                    <div style={{ minWidth: 0, textAlign: "left" }}>
                      <div style={{ fontSize: 13.5 }}>
                        <StyledDisplayName
                          name={bundle.title}
                          cosmetics={bundle.cosmetics}
                          fallbackColor={bundle.profile_color}
                        />
                      </div>
                      <div style={{ fontSize: 10.5, color: "var(--rc-p-ink-2, var(--ink-3))", marginTop: 2 }}>{bundle.subtitle}</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {tab === "deco" && (
          <>
            <div className="rc-cosm-grid">
              <button
                type="button"
                className={`rc-cosm-tile ${!cosmetics.avatar_deco ? "active" : ""}`}
                onClick={() => patch({ avatar_deco: "" })}
              >
                <AvatarWithCosmetics avatar={avatarOf(user.avatar, previewName)} name={previewName} size={46} />
                <span className="rc-cosm-tile-label">Sem moldura</span>
                <span className="rc-cosm-tile-tag">Clássico</span>
              </button>
              {AVATAR_DECOS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`rc-cosm-tile ${cosmetics.avatar_deco === item.id ? "active" : ""}`}
                  onClick={() => patch({ avatar_deco: item.id })}
                >
                  <AvatarWithCosmetics
                    avatar={avatarOf(user.avatar, previewName)}
                    name={previewName}
                    size={48}
                    cosmetics={{ avatar_deco: item.id }}
                  />
                  <span className="rc-cosm-tile-label">{item.label}</span>
                  <span className="rc-cosm-tile-tag">{item.tag}</span>
                </button>
              ))}
            </div>
            <div className="rc-forge-box">
              <div style={{ fontSize: 12, fontWeight: 700 }}>Forja de Moldura Customizada</div>
              <div className="rc-forge-colors">
                <label className="rc-color-input">
                  <span>Motivo</span>
                  <select
                    value={forgeDecoMotif}
                    onChange={(e) => setForgeDecoMotif(e.target.value)}
                    style={{ background: "transparent", color: "inherit", border: "none", fontSize: 12 }}
                  >
                    {FORGE_DECO_MOTIFS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                </label>
                <label className="rc-color-input">
                  <span>Cor 1</span>
                  <input type="color" value={forgeC1} onChange={(e) => setForgeC1(e.target.value)} />
                </label>
                <label className="rc-color-input">
                  <span>Cor 2</span>
                  <input type="color" value={forgeC2} onChange={(e) => setForgeC2(e.target.value)} />
                </label>
                <button type="button" className="rc-primary" onClick={() => applyCustomForge("deco")}>
                  Aplicar Moldura Forjada
                </button>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {FORGE_PALETTES.map((pal) => (
                  <button
                    key={pal.name}
                    type="button"
                    className="rc-secondary"
                    style={{ fontSize: 10, padding: "4px 8px" }}
                    onClick={() => {
                      setForgeC1(pal.c1);
                      setForgeC2(pal.c2);
                      patch({ avatar_deco: `forge:${forgeDecoMotif}:${pal.c1}:${pal.c2}` });
                    }}
                  >
                    <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: pal.c1, marginRight: 5 }} />
                    {pal.name}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === "effect" && (
          <>
            <div className="rc-cosm-grid">
              <button
                type="button"
                className={`rc-cosm-tile ${!cosmetics.profile_effect ? "active" : ""}`}
                onClick={() => patch({ profile_effect: "" })}
              >
                <span className="rc-cosm-tile-label">Sem efeito</span>
                <span className="rc-cosm-tile-tag">Limpo</span>
              </button>
              {PROFILE_EFFECTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`rc-cosm-tile ${cosmetics.profile_effect === item.id ? "active" : ""}`}
                  style={{ overflow: "hidden", minHeight: 88 }}
                  onClick={() => patch({ profile_effect: item.id })}
                >
                  <ProfileEffectLayer effect={item.id} lightweight />
                  <span className="rc-cosm-tile-label" style={{ position: "relative", zIndex: 5 }}>{item.label}</span>
                  <span className="rc-cosm-tile-tag" style={{ position: "relative", zIndex: 5 }}>{item.tag}</span>
                </button>
              ))}
            </div>
            <div className="rc-forge-box">
              <div style={{ fontSize: 12, fontWeight: 700 }}>Forja de Efeito de Perfil Animado</div>
              <div className="rc-forge-colors">
                <label className="rc-color-input">
                  <span>Partículas</span>
                  <select
                    value={forgeEffectMotif}
                    onChange={(e) => setForgeEffectMotif(e.target.value)}
                    style={{ background: "transparent", color: "inherit", border: "none", fontSize: 12 }}
                  >
                    {FORGE_EFFECT_MOTIFS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                </label>
                <label className="rc-color-input">
                  <span>Cor 1</span>
                  <input type="color" value={forgeC1} onChange={(e) => setForgeC1(e.target.value)} />
                </label>
                <label className="rc-color-input">
                  <span>Cor 2</span>
                  <input type="color" value={forgeC2} onChange={(e) => setForgeC2(e.target.value)} />
                </label>
                <button type="button" className="rc-primary" onClick={() => applyCustomForge("effect")}>
                  Aplicar Efeito Forjado
                </button>
              </div>
            </div>
          </>
        )}

        {tab === "nameplate" && (
          <>
            <div className="rc-cosm-np-grid">
              <button
                type="button"
                className={`rc-cosm-np-tile ${!cosmetics.nameplate ? "active" : ""}`}
                onClick={() => patch({ nameplate: "" })}
              >
                <AvatarWithCosmetics avatar={avatarOf(user.avatar, previewName)} name={previewName} size={30} />
                <div>
                  <div className="rc-cosm-tile-label">Sem placa</div>
                  <div className="rc-cosm-tile-tag">Padrão</div>
                </div>
              </button>
              {NAMEPLATES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`rc-cosm-np-tile rc-has-nameplate ${cosmetics.nameplate === item.id ? "active" : ""}`}
                  onClick={() => patch({ nameplate: item.id })}
                >
                  <NameplateBackdrop nameplate={item.id} />
                  <AvatarWithCosmetics avatar={avatarOf(user.avatar, previewName)} name={previewName} size={30} cosmetics={{ avatar_deco: cosmetics.avatar_deco }} />
                  <div style={{ minWidth: 0 }}>
                    <div className="rc-cosm-tile-label">{item.label}</div>
                    <div className="rc-cosm-tile-tag">{item.tag}</div>
                  </div>
                </button>
              ))}
            </div>
            <div className="rc-forge-box">
              <div style={{ fontSize: 12, fontWeight: 700 }}>Forja de Placa Customizada</div>
              <div className="rc-forge-colors">
                <label className="rc-color-input">
                  <span>Arte</span>
                  <select
                    value={forgePlateMotif}
                    onChange={(e) => setForgePlateMotif(e.target.value)}
                    style={{ background: "transparent", color: "inherit", border: "none", fontSize: 12 }}
                  >
                    {FORGE_NAMEPLATE_MOTIFS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                </label>
                <label className="rc-color-input">
                  <span>Base</span>
                  <input type="color" value={forgeC1} onChange={(e) => setForgeC1(e.target.value)} />
                </label>
                <label className="rc-color-input">
                  <span>Realce</span>
                  <input type="color" value={forgeC2} onChange={(e) => setForgeC2(e.target.value)} />
                </label>
                <button type="button" className="rc-primary" onClick={() => applyCustomForge("nameplate")}>
                  Aplicar Placa Forjada
                </button>
              </div>
            </div>
          </>
        )}

        {tab === "name" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="rc-forge-box">
              <div style={{ fontSize: 12, fontWeight: 700 }}>Fonte do Nome Exibido ({NAME_FONT_OPTIONS.length} fontes)</div>
              <div className="rc-cosm-grid">
                {NAME_FONT_OPTIONS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`rc-cosm-tile ${(cosmetics.name_font || "default") === f.id ? "active" : ""}`}
                    onClick={() => patch({ name_font: f.id as NameStyleFont })}
                  >
                    <StyledDisplayName
                      name={f.sample}
                      cosmetics={{ ...cosmetics, name_font: f.id, name_effect: cosmetics.name_effect || "solid" }}
                    />
                    <span className="rc-cosm-tile-label">{f.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rc-forge-box">
              <div style={{ fontSize: 12, fontWeight: 700 }}>Efeito Tipográfico ({NAME_EFFECT_OPTIONS.length} efeitos)</div>
              <div className="rc-cosm-grid">
                {NAME_EFFECT_OPTIONS.map((ef) => (
                  <button
                    key={ef.id}
                    type="button"
                    className={`rc-cosm-tile ${(cosmetics.name_effect || "solid") === ef.id ? "active" : ""}`}
                    onClick={() => patch({ name_effect: ef.id as NameStyleEffect })}
                  >
                    <StyledDisplayName
                      name="Estilo"
                      cosmetics={{
                        ...cosmetics,
                        name_effect: ef.id,
                        name_color_a: cosmetics.name_color_a || "#f472b6",
                        name_color_b: cosmetics.name_color_b || "#38bdf8",
                      }}
                    />
                    <span className="rc-cosm-tile-label">{ef.label}</span>
                  </button>
                ))}
              </div>
              <div className="rc-forge-colors" style={{ marginTop: 4 }}>
                <label className="rc-color-input">
                  <span>Cor A do nome</span>
                  <input
                    type="color"
                    value={cosmetics.name_color_a || "#f472b6"}
                    onChange={(e) => patch({ name_color_a: e.target.value })}
                  />
                </label>
                <label className="rc-color-input">
                  <span>Cor B do nome</span>
                  <input
                    type="color"
                    value={cosmetics.name_color_b || "#38bdf8"}
                    onChange={(e) => patch({ name_color_b: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  className="rc-secondary"
                  onClick={() => patch({ name_color_a: "", name_color_b: "" })}
                >
                  Cor padrão do tema
                </button>
              </div>
            </div>

            <div className="rc-forge-box">
              <div style={{ fontSize: 12, fontWeight: 700 }}>Tema Duplo &amp; Superfície do Cartão de Perfil</div>
              <div className="rc-color-swatches" style={{ marginBottom: 6 }}>
                {PROFILE_COLOR_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className={`rc-color-swatch ${profileColor === p.hex ? "selected" : ""}`}
                    style={{ background: p.hex || "var(--accent)" }}
                    title={`Primária: ${p.label}`}
                    onClick={() => onChangeProfileColor(p.hex)}
                  >
                    {!p.hex && <span style={{ fontSize: 10 }}>∅</span>}
                  </button>
                ))}
              </div>
              <div className="rc-forge-colors">
                <label className="rc-color-input">
                  <span>Cor Primária</span>
                  <input
                    type="color"
                    value={profileColor || "#7c3aed"}
                    onChange={(e) => onChangeProfileColor(e.target.value)}
                  />
                </label>
                <label className="rc-color-input">
                  <span>Cor Secundária</span>
                  <input
                    type="color"
                    value={cosmetics.profile_color_b || "#ec4899"}
                    onChange={(e) => patch({ profile_color_b: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  className="rc-secondary"
                  onClick={() => patch({ profile_color_b: "" })}
                >
                  Cor única
                </button>
              </div>
              <div className="rc-cosm-grid" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
                {PROFILE_SURFACE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`rc-cosm-tile ${surface === opt.id ? "active" : ""}`}
                    onClick={() => patch({ profile_surface: opt.id })}
                  >
                    <span className="rc-cosm-tile-label">{opt.label}</span>
                    <span className="rc-cosm-tile-tag">{opt.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live sticky Preview */}
      <div className="rc-cosm-preview-col">
        <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)" }}>
          Prévia ao vivo
        </div>

        <div className="rc-cosm-preview-card" style={themeStyle}>
          <ProfileEffectLayer effect={cosmetics.profile_effect} allowOverflow />
          <div
            className="rc-cosm-preview-banner"
            style={{ background: bannerBackground(banner, profileColor, cosmetics.profile_color_b) }}
          />
          <div className="rc-cosm-preview-body">
            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
              <div className="rc-cosm-preview-av">
                <AvatarWithCosmetics
                  avatar={avatarOf(user.avatar, previewName)}
                  name={previewName}
                  size={64}
                  cosmetics={cosmetics}
                  presenceStatus={user.presence_status || "online"}
                  showPresence
                  dotCutout="var(--rc-p-surface, var(--bg-panel))"
                />
              </div>
              {user.custom_status && (
                <div className="rc-status-bubble" style={{ marginBottom: 4 }}>
                  {user.custom_status}
                </div>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 18 }}>
                <StyledDisplayName name={previewName} cosmetics={cosmetics} />
              </span>
              {user.server_tag && <ServerTagBadge tag={user.server_tag} />}
            </div>
            <div style={{ fontSize: 12, color: "var(--rc-p-ink-2, var(--ink-2))", marginTop: 2 }}>
              @{user.username} {user.pronouns ? `· ${user.pronouns}` : ""}
            </div>
            <div style={{ marginTop: 10, padding: "8px 10px", borderRadius: "var(--radius)", background: "var(--rc-p-surface, rgba(0,0,0,0.28))", border: "1px solid var(--rc-p-surface-border, var(--border))", fontSize: 12 }}>
              {user.bio?.trim() || "Sua bio e efeito artístico animado aparecem aqui no cartão flutuante e no modal."}
            </div>
          </div>
        </div>

        {/* Member list row preview */}
        <div style={{ background: "var(--bg-deep)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: 10 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)", marginBottom: 6 }}>
            Na Lista de Membros
          </div>
          <div className={`rc-member ${cosmetics.nameplate ? "rc-has-nameplate" : ""}`} style={{ padding: "6px 8px" }}>
            <NameplateBackdrop nameplate={cosmetics.nameplate} />
            <button type="button" style={{ cursor: "default" }}>
              <AvatarWithCosmetics
                avatar={avatarOf(user.avatar, previewName)}
                name={previewName}
                size={30}
                cosmetics={cosmetics}
                presenceStatus={user.presence_status || "online"}
                showPresence
                dotCutout="var(--bg-deep)"
              />
              <span>
                <strong><StyledDisplayName name={previewName} cosmetics={cosmetics} /></strong>
                <small>{user.custom_status || "Disponível"}</small>
              </span>
            </button>
          </div>
        </div>

        {/* Chat message preview */}
        <div style={{ background: "var(--bg-deep)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: 10 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)", marginBottom: 6 }}>
            No Chat
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <AvatarWithCosmetics
              avatar={avatarOf(user.avatar, previewName)}
              name={previewName}
              size={34}
              cosmetics={cosmetics}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                <StyledDisplayName name={previewName} cosmetics={cosmetics} />
                <span style={{ fontSize: 10, color: "var(--ink-3)" }}>Hoje às 21:42</span>
              </div>
              <div style={{ fontSize: 13, color: "var(--ink-2)", marginTop: 2 }}>
                E aí, bora colar na call? 🔥
              </div>
            </div>
          </div>
        </div>

        {onSave && (
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button type="button" className="rc-primary" style={{ flex: 1 }} onClick={onSave} disabled={saving}>
              {saving ? "Salvando cosméticos…" : "Salvar cosméticos"}
            </button>
            {savedNotice && <span style={{ fontSize: 12, color: "var(--ok, #22d38a)", fontWeight: 600 }}>{savedNotice}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
