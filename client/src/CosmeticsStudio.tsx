import { useEffect, useState, type CSSProperties } from "react";
import type { NameStyleEffect, NameStyleFont, UserCosmetics, User } from "./community";
import { bannerBackground, PROFILE_COLOR_PRESETS, profileThemeStyle } from "./profile";
import {
  AVATAR_DECO_FAMILIES,
  AVATAR_DECOS,
  AvatarWithCosmetics,
  COSMETIC_BUNDLES,
  describeCosmeticToken,
  FORGE_DECO_MOTIFS,
  FORGE_EFFECT_MOTIFS,
  FORGE_NAMEPLATE_MOTIFS,
  FORGE_PALETTES,
  ForgeDecoThumb,
  ForgeEffectThumb,
  ForgePlateThumb,
  forgeRandomCosmetics,
  NAME_EFFECT_OPTIONS,
  NAME_FONT_OPTIONS,
  NAMEPLATE_FAMILIES,
  NAMEPLATES,
  NameplateBackdrop,
  PROFILE_EFFECT_FAMILIES,
  PROFILE_EFFECTS,
  PROFILE_SURFACE_OPTIONS,
  ProfileEffectLayer,
  StyledDisplayName,
  type CosmeticFamily,
} from "./cosmetics";
import { ServerTagBadge } from "./components";
import { animatedProfiles } from "./animatedProfiles";
import { DISCORD_FRAMES } from "./discordFrames";

export type StudioTab = "bundles" | "deco" | "effect" | "nameplate" | "name";

function parseForgeColors(token: string | undefined, fallbackMotif: string, defC1: string, defC2: string) {
  if (token && token.startsWith("forge:")) {
    const [, motif, c1, c2] = token.split(":");
    return {
      motif: motif || fallbackMotif,
      c1: /^#[0-9a-f]{6}$/i.test(c1 || "") ? c1 : defC1,
      c2: /^#[0-9a-f]{6}$/i.test(c2 || "") ? c2 : defC2,
    };
  }
  return { motif: fallbackMotif, c1: defC1, c2: defC2 };
}

function VariantSelectorBar({
  family,
  selectedId,
  onSelect,
}: {
  family: CosmeticFamily | undefined;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
}) {
  if (!family || family.variants.length <= 1) return null;
  return (
    <div className="rc-variant-bar" role="region" aria-label={`Variações de ${family.label}`}>
      <div className="rc-variant-bar-head">
        <span>Variações de <strong>{family.label}</strong></span>
        <span>{family.variants.length} estilos</span>
      </div>
      <div className="rc-variant-pills">
        {family.variants.map((v) => {
          const active = selectedId === v.id;
          return (
            <button
              key={v.id}
              type="button"
              className={`rc-variant-pill ${active ? "active" : ""}`}
              aria-pressed={active}
              onClick={() => onSelect(v.id)}
            >
              <span
                className="rc-variant-dot"
                style={{ background: `linear-gradient(135deg, ${v.c1} 50%, ${v.c2} 50%)` }}
              />
              <span>{v.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function VisualForgeDrawer({
  kind,
  user,
  avatarOf,
  currentValue,
  cosmetics,
  open,
  onToggleOpen,
  onApply,
}: {
  kind: "deco" | "effect" | "nameplate";
  user: User;
  avatarOf: (value: string, name: string) => string;
  currentValue: string | undefined;
  cosmetics: UserCosmetics;
  open: boolean;
  onToggleOpen: () => void;
  onApply: (token: string) => void;
}) {
  const defaultMotif = kind === "deco" ? "orbital" : kind === "effect" ? "petals" : "waves";
  const initial = parseForgeColors(currentValue, defaultMotif, "#22d3ee", "#a855f7");
  const [motif, setMotif] = useState(initial.motif);
  const [c1, setC1] = useState(initial.c1);
  const [c2, setC2] = useState(initial.c2);

  useEffect(() => {
    if (currentValue?.startsWith("forge:")) {
      const parsed = parseForgeColors(currentValue, defaultMotif, c1, c2);
      setMotif(parsed.motif);
      setC1(parsed.c1);
      setC2(parsed.c2);
    }
  }, [currentValue]);

  const motifs =
    kind === "deco"
      ? FORGE_DECO_MOTIFS
      : kind === "effect"
        ? FORGE_EFFECT_MOTIFS
        : FORGE_NAMEPLATE_MOTIFS;

  const isForgedActive = Boolean(currentValue?.startsWith("forge:"));
  const forgedToken = `forge:${motif}:${c1}:${c2}`;
  const previewName = user.display_name || user.username;

  const applyPatch = (nextMotif = motif, nextC1 = c1, nextC2 = c2) => {
    setMotif(nextMotif);
    setC1(nextC1);
    setC2(nextC2);
    onApply(`forge:${nextMotif}:${nextC1}:${nextC2}`);
  };

  const labels = kind === "deco"
    ? {
        title: "Criador Visual de Moldura",
        sub: "Monte sua moldura exclusiva escolhendo o desenho em volta da foto e duas cores.",
        styleTitle: "1. Escolha o desenho em volta da foto",
        c1Label: "Cor da moldura",
        c1Sub: "Traço e aro principal",
        c2Label: "Cor do brilho",
        c2Sub: "Detalhes e aura secundária",
      }
    : kind === "effect"
      ? {
          title: "Criador Visual de Efeito de Perfil",
          sub: "Personalize partículas e bordas animadas com suas próprias cores no cartão.",
          styleTitle: "1. Escolha o tipo de animação nas bordas",
          c1Label: "Cor principal",
          c1Sub: "Partículas e brilho",
          c2Label: "Cor secundária",
          c2Sub: "Reflexos alternados",
        }
      : {
          title: "Criador Visual de Placa",
          sub: "Crie uma faixa exclusiva atrás do seu nome na lista de membros.",
          styleTitle: "1. Escolha o cenário da placa",
          c1Label: "Fundo esquerdo",
          c1Sub: "Base escura para o nome",
          c2Label: "Brilho e arte",
          c2Sub: "Gradiente e detalhe à direita",
        };

  return (
    <div className="rc-forge-accordion">
      <button
        type="button"
        className="rc-forge-toggle"
        aria-expanded={open}
        onClick={onToggleOpen}
      >
        <div className="rc-forge-toggle-left">
          <span className="rc-forge-toggle-icon" aria-hidden="true">
            {kind === "deco" && <ForgeDecoThumb motif={motif} c1={c1} c2={c2} />}
            {kind === "effect" && <ForgeEffectThumb motif={motif} c1={c1} c2={c2} />}
            {kind === "nameplate" && <ForgePlateThumb motif={motif} c1={c1} c2={c2} />}
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink-1)" }}>
              {labels.title} {isForgedActive && <span style={{ color: "var(--ok, #22d38a)", fontSize: 11 }}>· Em uso</span>}
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-3)" }}>{labels.sub}</div>
          </div>
        </div>
        <span className="rc-forge-toggle-right">
          {open ? "Recolher ▴" : "Personalizar ▾"}
        </span>
      </button>

      {open && (
        <div className="rc-forge-drawer">
          {/* Isolated Live Item Stage */}
          <div className="rc-forge-stage">
            <div className="rc-forge-stage-preview">
              {kind === "deco" && (
                <AvatarWithCosmetics
                  avatar={avatarOf(user.avatar, previewName)}
                  name={previewName}
                  size={66}
                  cosmetics={{ avatar_deco: forgedToken }}
                />
              )}
              {kind === "effect" && (
                <div className="rc-fx-tile-stage" style={{ width: 92, height: 82 }}>
                  <div className="rc-fx-mini-card" style={{ width: 62, height: 58 }}>
                    <ProfileEffectLayer effect={forgedToken} variant="tile" lightweight />
                    <div className="rc-card-clip rc-fx-mini-clip">
                      <div className="rc-fx-mini-banner" style={{ background: `linear-gradient(120deg, ${c1}99, ${c2}99)` }} />
                      <div className="rc-fx-mini-av" />
                    </div>
                  </div>
                </div>
              )}
              {kind === "nameplate" && (
                <div
                  className="rc-has-nameplate"
                  style={{ width: 114, height: 38, display: "flex", alignItems: "center", gap: 6, padding: "0 8px" }}
                >
                  <NameplateBackdrop nameplate={forgedToken} />
                  <AvatarWithCosmetics avatar={avatarOf(user.avatar, previewName)} name={previewName} size={22} />
                  <span style={{ fontSize: 10, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {previewName}
                  </span>
                </div>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
              <div className="rc-forge-step-label">
                <strong>Prévia instantânea do seu design</strong>
                <small>Cada clique abaixo atualiza o visual na hora no cartão ao lado.</small>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="rc-primary"
                  style={{ fontSize: 11.5, padding: "6px 12px" }}
                  onClick={() => onApply(forgedToken)}
                >
                  {currentValue === forgedToken ? "Aplicado no perfil ✓" : "Usar no meu perfil"}
                </button>
                <button
                  type="button"
                  className="rc-secondary"
                  style={{ fontSize: 11.5, padding: "6px 10px" }}
                  title="Trocar cor 1 com cor 2"
                  onClick={() => applyPatch(motif, c2, c1)}
                >
                  ⇄ Inverter cores
                </button>
              </div>
            </div>
          </div>

          {/* Step 1: Visual Motif Thumbnails */}
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <div className="rc-forge-step-label">
              <strong>{labels.styleTitle}</strong>
              <small>Clique no ícone para ver como fica no seu perfil.</small>
            </div>
            <div className="rc-forge-motif-grid">
              {motifs.map((m) => {
                const active = motif === m.id && currentValue === forgedToken;
                const chosenMotif = motif === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`rc-forge-motif-btn ${chosenMotif ? "active" : ""}`}
                    title={m.hint}
                    aria-pressed={active}
                    onClick={() => applyPatch(m.id, c1, c2)}
                  >
                    <span className="rc-forge-motif-thumb" aria-hidden="true">
                      {kind === "deco" && <ForgeDecoThumb motif={m.id} c1={c1} c2={c2} />}
                      {kind === "effect" && <ForgeEffectThumb motif={m.id} c1={c1} c2={c2} />}
                      {kind === "nameplate" && <ForgePlateThumb motif={m.id} c1={c1} c2={c2} />}
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 700, lineHeight: 1.15 }}>{m.label}</span>
                    <span style={{ fontSize: 9.5, color: "var(--ink-3)", lineHeight: 1.15 }}>{m.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Intuitive Color Cards + Harmonious Dual Palettes */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="rc-forge-step-label">
              <strong>2. Escolha as cores</strong>
              <small>Clique nos círculos coloridos ou escolha uma dupla pronta abaixo.</small>
            </div>
            <div className="rc-forge-color-row">
              <label className="rc-forge-color-card">
                <input
                  type="color"
                  value={c1}
                  onChange={(e) => applyPatch(motif, e.target.value, c2)}
                />
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-1)" }}>{labels.c1Label}</div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-3)" }}>{labels.c1Sub} · <code>{c1.toUpperCase()}</code></div>
                </div>
              </label>

              <label className="rc-forge-color-card">
                <input
                  type="color"
                  value={c2}
                  onChange={(e) => applyPatch(motif, c1, e.target.value)}
                />
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-1)" }}>{labels.c2Label}</div>
                  <div style={{ fontSize: 10.5, color: "var(--ink-3)" }}>{labels.c2Sub} · <code>{c2.toUpperCase()}</code></div>
                </div>
              </label>
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", paddingTop: 2 }}>
              {FORGE_PALETTES.map((pal) => (
                <button
                  key={pal.name}
                  type="button"
                  className="rc-forge-palette-chip"
                  onClick={() => applyPatch(motif, pal.c1, pal.c2)}
                >
                  <span
                    className="rc-forge-split-dot"
                    style={{ background: `linear-gradient(135deg, ${pal.c1} 50%, ${pal.c2} 50%)` }}
                  />
                  <span>{pal.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const FRAMES_PER_PAGE = 12;

function DiscordFramePicker({ selected, avatar, name, onSelect }: {
  selected?: string;
  avatar: string;
  name: string;
  onSelect: (id: string) => void;
}) {
  const selectedIndex = DISCORD_FRAMES.findIndex(frame => frame.id === selected);
  const [open, setOpen] = useState(selectedIndex >= 0);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(() => Math.max(0, Math.floor(selectedIndex / FRAMES_PER_PAGE)));
  const query = search.trim().toLowerCase();
  const matches = query ? DISCORD_FRAMES.filter(frame => frame.label.toLowerCase().includes(query)) : DISCORD_FRAMES;
  const pages = Math.ceil(matches.length / FRAMES_PER_PAGE);

  return (
    <section className="rc-forge-box">
      <button type="button" className="rc-secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
        Molduras Discord ({DISCORD_FRAMES.length}) {open ? "▴" : "▾"}
      </button>
      {open && <>
        <div className="rc-frame-tools">
          <input type="search" placeholder="Buscar moldura" aria-label="Buscar moldura Discord" value={search}
            onChange={event => { setSearch(event.target.value); setPage(0); }} />
          {pages > 0 && <nav aria-label="Páginas de molduras Discord">
            <button type="button" className="rc-secondary" disabled={!page} aria-label="Página anterior" onClick={() => setPage(page - 1)}>‹</button>
            <span aria-live="polite">{page + 1} / {pages}</span>
            <button type="button" className="rc-secondary" disabled={page + 1 >= pages} aria-label="Próxima página" onClick={() => setPage(page + 1)}>›</button>
          </nav>}
        </div>
        {!pages && <span role="status">Nenhuma moldura encontrada.</span>}
        <div className="rc-cosm-grid">
          {matches.slice(page * FRAMES_PER_PAGE, (page + 1) * FRAMES_PER_PAGE).map(frame => (
            <button key={frame.id} type="button" className={`rc-cosm-tile ${selected === frame.id ? "active" : ""}`}
              aria-pressed={selected === frame.id} onClick={() => onSelect(frame.id)}>
              <AvatarWithCosmetics avatar={avatar} name={name} size={48} cosmetics={{ avatar_deco: frame.id }} />
              <span className="rc-cosm-tile-label">{frame.label}</span>
              <span className="rc-cosm-tile-tag">{frame.animated ? "Animada" : "Estática"}</span>
            </button>
          ))}
        </div>
      </>}
    </section>
  );
}

function AnimatedEffectPicker({ selected, onSelect }: { selected?: string; onSelect: (id: string) => void }) {
  const index = animatedProfiles.findIndex(item => item.id === selected);
  const [open, setOpen] = useState(index >= 0);
  const [page, setPage] = useState(Math.max(0, Math.floor(index / FRAMES_PER_PAGE)));
  const [search, setSearch] = useState("");
  const simplify = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const query = simplify(search);
  const matches = animatedProfiles.filter(item => simplify(item.label).includes(query));
  const pages = Math.ceil(matches.length / FRAMES_PER_PAGE);
  return <section className="rc-forge-box">
    <button type="button" className="rc-secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
      Efeitos Discord ({animatedProfiles.length}) {open ? "▴" : "▾"}
    </button>
    {open && <>
      <div className="rc-frame-tools">
        <input type="search" placeholder="Buscar efeito" aria-label="Buscar efeito Discord" value={search}
          onChange={e => { setSearch(e.target.value); setPage(0); }} />
        {pages > 0 && <nav aria-label="Páginas de efeitos Discord">
          <button type="button" aria-label="Página anterior" className="rc-secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</button>
          <span aria-live="polite">{page + 1} / {pages}</span>
          <button type="button" aria-label="Próxima página" className="rc-secondary" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>›</button>
        </nav>}
      </div>
      {!pages && <span role="status">Nenhum efeito encontrado.</span>}
      <div className="rc-cosm-grid">
        {matches.slice(page * FRAMES_PER_PAGE, (page + 1) * FRAMES_PER_PAGE).map(item => (
          <button key={item.id} type="button" className={"rc-cosm-tile rc-effect-option" + (selected === item.id ? " active" : "")}
            aria-pressed={selected === item.id} onClick={() => onSelect(item.id)}>
            <img alt="" loading="lazy" decoding="async" src={"/api/profile-effects/" + item.id + ".webp"} />
            <span className="rc-cosm-tile-label">{item.label}</span>
          </button>
        ))}
      </div>
    </>}
  </section>;
}

export function CosmeticsStudio({
  user,
  avatarOf,
  cosmetics,
  profileColor,
  banner,
  focusRequest,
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
  focusRequest?: { tab?: StudioTab; openForge?: boolean; nonce: number } | null;
  onChangeCosmetics: (next: UserCosmetics) => void;
  onChangeProfileColor: (hex: string) => void;
  onChangeBanner?: (banner: string) => void;
  onSave?: () => void;
  saving?: boolean;
  savedNotice?: string;
}) {
  const [tab, setTab] = useState<StudioTab>(focusRequest?.tab || "bundles");
  const [forgeOpen, setForgeOpen] = useState<{ deco: boolean; effect: boolean; nameplate: boolean }>({
    deco: Boolean(focusRequest?.openForge),
    effect: false,
    nameplate: false,
  });

  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.tab) setTab(focusRequest.tab);
    if (focusRequest.openForge) {
      const targetTab = focusRequest.tab === "effect" || focusRequest.tab === "nameplate" ? focusRequest.tab : "deco";
      setForgeOpen((prev) => ({ ...prev, [targetTab]: true }));
    }
  }, [focusRequest]);

  const patch = (partial: Partial<UserCosmetics>) => {
    onChangeCosmetics({ ...cosmetics, ...partial });
  };

  const applyForgeAll = () => {
    const forged = forgeRandomCosmetics();
    onChangeCosmetics(forged.cosmetics);
    onChangeProfileColor(forged.profile_color);
  };

  const findActiveFamily = (families: CosmeticFamily[], value: string | undefined) =>
    families.find((f) => f.variants.some((v) => v.id === value));

  const activeDecoFamily = findActiveFamily(AVATAR_DECO_FAMILIES, cosmetics.avatar_deco);
  const activeEffectFamily = findActiveFamily(PROFILE_EFFECT_FAMILIES, cosmetics.profile_effect);
  const activePlateFamily = findActiveFamily(NAMEPLATE_FAMILIES, cosmetics.nameplate);

  const surface = cosmetics.profile_surface || "dark";
  const themeStyle = profileThemeStyle(profileColor, cosmetics.profile_color_b, surface) as CSSProperties | undefined;
  const previewName = user.display_name || user.username;

  return (
    <div className="rc-cosm-studio">
      <div className="rc-cosm-controls">
        <div className="rc-forge-box">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink-1)" }}>
                Ateliê de Cosméticos
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-2)" }}>
                {AVATAR_DECO_FAMILIES.length} temas de moldura ({AVATAR_DECOS.length} variações), {DISCORD_FRAMES.length} molduras Discord, {PROFILE_EFFECT_FAMILIES.length} famílias de efeito, {NAMEPLATE_FAMILIES.length} séries de placas animadas e criador visual.
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" className="rc-primary" onClick={applyForgeAll}>
                ✦ Sortear Visual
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
            ["deco", `Molduras (${AVATAR_DECOS.length + DISCORD_FRAMES.length})`],
            ["effect", `Efeitos (${PROFILE_EFFECTS.length + animatedProfiles.length})`],
            ["nameplate", `Placas (${NAMEPLATE_FAMILIES.length})`],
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
            <DiscordFramePicker
              selected={cosmetics.avatar_deco}
              avatar={avatarOf(user.avatar, previewName)}
              name={previewName}
              onSelect={(id) => patch({ avatar_deco: id })}
            />
            <VariantSelectorBar
              family={activeDecoFamily}
              selectedId={cosmetics.avatar_deco}
              onSelect={(id) => patch({ avatar_deco: id })}
            />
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
              {AVATAR_DECO_FAMILIES.map((fam) => {
                const isFamActive = fam.variants.some((v) => v.id === cosmetics.avatar_deco);
                const shown = (isFamActive && fam.variants.find((v) => v.id === cosmetics.avatar_deco)) || fam.variants[0];
                return (
                  <button
                    key={fam.id}
                    type="button"
                    className={`rc-cosm-tile ${isFamActive ? "active" : ""}`}
                    onClick={() => patch({ avatar_deco: shown.id })}
                  >
                    {fam.variants.length > 1 && (
                      <span className="rc-cosm-variant-pip" title={`${fam.variants.length} variações de cor`}>
                        {fam.variants.length} cores
                      </span>
                    )}
                    <AvatarWithCosmetics
                      avatar={avatarOf(user.avatar, previewName)}
                      name={previewName}
                      size={48}
                      cosmetics={{ avatar_deco: shown.id }}
                    />
                    <span className="rc-cosm-tile-label">{fam.label}</span>
                    <span className="rc-cosm-tile-tag">{fam.tag}</span>
                  </button>
                );
              })}
            </div>
            <VisualForgeDrawer
              kind="deco"
              user={user}
              avatarOf={avatarOf}
              currentValue={cosmetics.avatar_deco}
              cosmetics={cosmetics}
              open={forgeOpen.deco}
              onToggleOpen={() => setForgeOpen((p) => ({ ...p, deco: !p.deco }))}
              onApply={(tok) => patch({ avatar_deco: tok })}
            />
          </>
        )}

        {tab === "effect" && (
          <>
            <AnimatedEffectPicker selected={cosmetics.profile_effect} onSelect={id => patch({ profile_effect: id })} />
            <VariantSelectorBar
              family={activeEffectFamily}
              selectedId={cosmetics.profile_effect}
              onSelect={(id) => patch({ profile_effect: id })}
            />
            <div className="rc-cosm-grid">
              <button
                type="button"
                className={`rc-cosm-tile ${!cosmetics.profile_effect ? "active" : ""}`}
                onClick={() => patch({ profile_effect: "" })}
              >
                <span className="rc-cosm-tile-label">Sem efeito</span>
                <span className="rc-cosm-tile-tag">Limpo</span>
              </button>
              {PROFILE_EFFECT_FAMILIES.map((fam) => {
                const isFamActive = fam.variants.some((v) => v.id === cosmetics.profile_effect);
                const shown = (isFamActive && fam.variants.find((v) => v.id === cosmetics.profile_effect)) || fam.variants[0];
                return (
                  <button
                    key={fam.id}
                    type="button"
                    className={`rc-cosm-tile ${isFamActive ? "active" : ""}`}
                    onClick={() => patch({ profile_effect: shown.id })}
                  >
                    {fam.variants.length > 1 && (
                      <span className="rc-cosm-variant-pip">
                        {fam.variants.length} cores
                      </span>
                    )}
                    <div className="rc-fx-tile-stage">
                      <div className="rc-fx-mini-card">
                        <ProfileEffectLayer effect={shown.id} variant="tile" lightweight />
                        <div className="rc-card-clip rc-fx-mini-clip">
                          <div
                            className="rc-fx-mini-banner"
                            style={{ background: `linear-gradient(120deg, ${shown.c1}aa, ${shown.c2}99)` }}
                          />
                          <div className="rc-fx-mini-av" />
                          <div className="rc-fx-mini-lines">
                            <span />
                            <span style={{ width: "62%" }} />
                          </div>
                        </div>
                      </div>
                    </div>
                    <span className="rc-cosm-tile-label">{fam.label}</span>
                    <span className="rc-cosm-tile-tag">{fam.tag}</span>
                  </button>
                );
              })}
            </div>
            <VisualForgeDrawer
              kind="effect"
              user={user}
              avatarOf={avatarOf}
              currentValue={cosmetics.profile_effect}
              cosmetics={cosmetics}
              open={forgeOpen.effect}
              onToggleOpen={() => setForgeOpen((p) => ({ ...p, effect: !p.effect }))}
              onApply={(tok) => patch({ profile_effect: tok })}
            />
          </>
        )}

        {tab === "nameplate" && (
          <>
            <VariantSelectorBar
              family={activePlateFamily}
              selectedId={cosmetics.nameplate}
              onSelect={(id) => patch({ nameplate: id })}
            />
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
              {NAMEPLATE_FAMILIES.map((fam) => {
                const isFamActive = fam.variants.some((v) => v.id === cosmetics.nameplate);
                const shown = (isFamActive && fam.variants.find((v) => v.id === cosmetics.nameplate)) || fam.variants[0];
                return (
                  <button
                    key={fam.id}
                    type="button"
                    className={`rc-cosm-np-tile rc-has-nameplate ${isFamActive ? "active" : ""}`}
                    onClick={() => patch({ nameplate: shown.id })}
                  >
                    <NameplateBackdrop nameplate={shown.id} />
                    <AvatarWithCosmetics avatar={avatarOf(user.avatar, previewName)} name={previewName} size={30} cosmetics={{ avatar_deco: cosmetics.avatar_deco }} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="rc-cosm-tile-label">{fam.label}</div>
                      <div className="rc-cosm-tile-tag">
                        {fam.tag}{fam.variants.length > 1 ? ` · ${fam.variants.length} cores` : ""}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <VisualForgeDrawer
              kind="nameplate"
              user={user}
              avatarOf={avatarOf}
              currentValue={cosmetics.nameplate}
              cosmetics={cosmetics}
              open={forgeOpen.nameplate}
              onToggleOpen={() => setForgeOpen((p) => ({ ...p, nameplate: !p.nameplate }))}
              onApply={(tok) => patch({ nameplate: tok })}
            />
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
              <div className="rc-forge-color-row" style={{ marginTop: 4 }}>
                <label className="rc-forge-color-card">
                  <input
                    type="color"
                    value={cosmetics.name_color_a || "#f472b6"}
                    onChange={(e) => patch({ name_color_a: e.target.value })}
                  />
                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 700 }}>Cor inicial do nome</div>
                    <div style={{ fontSize: 10.5, color: "var(--ink-3)" }}>{(cosmetics.name_color_a || "#f472b6").toUpperCase()}</div>
                  </div>
                </label>
                <label className="rc-forge-color-card">
                  <input
                    type="color"
                    value={cosmetics.name_color_b || "#38bdf8"}
                    onChange={(e) => patch({ name_color_b: e.target.value })}
                  />
                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 700 }}>Cor final / brilho</div>
                    <div style={{ fontSize: 10.5, color: "var(--ink-3)" }}>{(cosmetics.name_color_b || "#38bdf8").toUpperCase()}</div>
                  </div>
                </label>
                <button
                  type="button"
                  className="rc-secondary"
                  onClick={() => patch({ name_color_a: "", name_color_b: "" })}
                >
                  Cor padrão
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
              <div className="rc-forge-color-row">
                <label className="rc-forge-color-card">
                  <input
                    type="color"
                    value={profileColor || "#7c3aed"}
                    onChange={(e) => onChangeProfileColor(e.target.value)}
                  />
                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 700 }}>Cor primária do cartão</div>
                    <div style={{ fontSize: 10.5, color: "var(--ink-3)" }}>{(profileColor || "Tema").toUpperCase()}</div>
                  </div>
                </label>
                <label className="rc-forge-color-card">
                  <input
                    type="color"
                    value={cosmetics.profile_color_b || "#ec4899"}
                    onChange={(e) => patch({ profile_color_b: e.target.value })}
                  />
                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 700 }}>Cor secundária (degradê)</div>
                    <div style={{ fontSize: 10.5, color: "var(--ink-3)" }}>{(cosmetics.profile_color_b || "Única").toUpperCase()}</div>
                  </div>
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

      {/* Live sticky Preview with room around edges for overflowing effects */}
      <div className="rc-cosm-preview-col">
        <div className="rc-cosm-preview-heading">
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink-3)" }}>
            Prévia ao vivo
          </div>
          {onSave && (
            <div className="rc-cosm-save" style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <button type="button" className="rc-primary" style={{ flex: 1 }} onClick={onSave} disabled={saving}>
                {saving ? "Salvando cosméticos…" : "Salvar cosméticos"}
              </button>
              {savedNotice && <span style={{ fontSize: 12, color: "var(--ok, #22d38a)", fontWeight: 600 }}>{savedNotice}</span>}
            </div>
          )}
        </div>

        <div className="rc-cosm-preview-card" style={themeStyle}>
          <ProfileEffectLayer effect={cosmetics.profile_effect} variant="studio" allowOverflow />
          <div className="rc-card-clip">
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
      </div>
    </div>
  );
}
