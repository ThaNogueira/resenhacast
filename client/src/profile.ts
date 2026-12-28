// Perfil temporário: nome + avatar predefinido. Sem conta — fica só no navegador
// (localStorage) e é enviado à sala ao entrar. Morre com a sala no servidor.

import { generateAvatar, generateName } from "./avatars";

export interface Profile {
  name: string;
  avatar: string;
}

export function randomName(): string {
  return generateName();
}

export function randomAvatar(): string {
  return generateAvatar();
}

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem("resenhacast:profile");
    if (raw) {
      const p = JSON.parse(raw) as Profile;
      if (p.name && p.avatar) {
        // migra avatares antigos em emoji para o novo estilo vetorial
        if (!p.avatar.startsWith("data:")) {
          p.avatar = generateAvatar();
          saveProfile(p);
        }
        return p;
      }
    }
  } catch {
    /* localStorage indisponível — segue com aleatório */
  }
  const p = { name: generateName(), avatar: generateAvatar() };
  saveProfile(p);
  return p;
}

export function saveProfile(p: Profile) {
  try {
    localStorage.setItem("resenhacast:profile", JSON.stringify(p));
  } catch {
    /* ok, vive só na sessão */
  }
}

/**
 * Converte uma imagem enviada pelo usuário num avatar pequeno (96×96, JPEG,
 * recorte central) como dataURL — pequeno o bastante para viajar pelo signaling.
 */
export function avatarFromFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Escolhe um arquivo de imagem (jpg, png…)"));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const SIZE = 96;
      const canvas = document.createElement("canvas");
      canvas.width = SIZE;
      canvas.height = SIZE;
      const ctx = canvas.getContext("2d")!;
      // recorte central quadrado (object-fit: cover)
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2;
      const sy = (img.height - side) / 2;
      ctx.drawImage(img, sx, sy, side, side, 0, 0, SIZE, SIZE);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
      if (dataUrl.length > 60_000) reject(new Error("Imagem complexa demais — tenta outra."));
      else resolve(dataUrl);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não consegui ler essa imagem."));
    };
    img.src = url;
  });
}

/**
 * Converte uma imagem enviada pelo usuário num banner compacto (600×210, JPEG,
 * recorte central) como dataURL para o mini perfil e modal completo.
 */
export function bannerFromFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Escolhe um arquivo de imagem (jpg, png, webp…)"));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const W = 600;
      const H = 210;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d")!;
      const targetRatio = W / H;
      const srcRatio = img.width / img.height;
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (srcRatio > targetRatio) {
        sw = img.height * targetRatio;
        sx = (img.width - sw) / 2;
      } else {
        sh = img.width / targetRatio;
        sy = (img.height - sh) / 2;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
      let dataUrl = canvas.toDataURL("image/jpeg", 0.84);
      if (dataUrl.length > 180_000) dataUrl = canvas.toDataURL("image/jpeg", 0.68);
      if (dataUrl.length > 180_000) reject(new Error("Banner complexo demais — tente outra imagem."));
      else resolve(dataUrl);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não consegui ler esse banner."));
    };
    img.src = url;
  });
}

export const BANNER_PRESETS: { id: string; label: string; css: string; accent: string }[] = [
  { id: "preset:aurora", label: "Aurora Ice", css: "linear-gradient(135deg, #0b1d33 0%, #0ea5e9 52%, #22d38a 100%)", accent: "#38bdf8" },
  { id: "preset:crimson", label: "Brasa", css: "linear-gradient(135deg, #2b0909 0%, #b91c1c 52%, #f97316 100%)", accent: "#ef4444" },
  { id: "preset:violet", label: "Nebula", css: "linear-gradient(135deg, #160c2e 0%, #7c3aed 55%, #ec4899 100%)", accent: "#a855f7" },
  { id: "preset:toxic", label: "Toxic 2K", css: "linear-gradient(135deg, #061308 0%, #15803d 55%, #39ff14 100%)", accent: "#39ff14" },
  { id: "preset:sunset", label: "Crepúsculo", css: "linear-gradient(135deg, #1e1b4b 0%, #be185d 52%, #f59e0b 100%)", accent: "#f59e0b" },
  { id: "preset:obsidian", label: "Obsidiana", css: "linear-gradient(135deg, #0f172a 0%, #334155 58%, #64748b 100%)", accent: "#94a3b8" },
];

export const PROFILE_COLOR_PRESETS = [
  { hex: "", label: "Tema" },
  { hex: "#38bdf8", label: "Ice" },
  { hex: "#ef4444", label: "Brasa" },
  { hex: "#a855f7", label: "Violeta" },
  { hex: "#22d38a", label: "Esmeralda" },
  { hex: "#f59e0b", label: "Âmbar" },
  { hex: "#ec4899", label: "Rosa" },
  { hex: "#94a3b8", label: "Cromo" },
];

export async function uploadUserMedia(file: File, kind: "avatar" | "banner"): Promise<string> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("O arquivo deve ter até 5 MB.");
  }
  const response = await fetch(`/api/auth/me/media?kind=${kind}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/octet-stream", "X-ResenhaCast": "1" },
    body: file,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Não foi possível enviar o arquivo.");
  return String(result.url || "");
}

import type { ProfileSurface } from "./community";

export function bannerBackground(banner?: string, profileColor?: string, profileColorB?: string): string {
  if (banner && (banner.startsWith("data:") || banner.startsWith("/api/") || banner.startsWith("https://"))) {
    return `url("${banner}") center / cover no-repeat`;
  }
  const preset = banner ? BANNER_PRESETS.find((p) => p.id === banner) : undefined;
  if (preset) return preset.css;
  if (profileColor && /^#[0-9a-f]{6}$/i.test(profileColor)) {
    const c2 = profileColorB && /^#[0-9a-f]{6}$/i.test(profileColorB) ? profileColorB : "#090c14";
    return `linear-gradient(135deg, ${profileColor}88 0%, ${profileColor}ee 52%, ${c2} 100%)`;
  }
  return "linear-gradient(135deg, rgba(var(--accent-rgb), 0.38) 0%, rgba(var(--accent-rgb), 0.14) 60%, rgba(0, 0, 0, 0.38) 100%)";
}

function hexToRgbTuple(hex: string): string | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return null;
  return `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}`;
}

function hexLuminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return 0.5;
  const [r, g, b] = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function profileThemeStyle(
  profileColor?: string,
  profileColorB?: string,
  surface: ProfileSurface = "dark",
): Record<string, string> | undefined {
  const primary = profileColor && /^#[0-9a-f]{6}$/i.test(profileColor) ? profileColor : "";
  const secondary = profileColorB && /^#[0-9a-f]{6}$/i.test(profileColorB) ? profileColorB : "";
  if (!primary && !secondary && surface === "dark") return undefined;

  const c1 = primary || secondary || "#38bdf8";
  const c2 = secondary || primary || "#1e293b";
  const rgb1 = hexToRgbTuple(c1) || "var(--accent-rgb)";
  const rgb2 = hexToRgbTuple(c2) || rgb1;

  if (surface === "light") {
    return {
      "--rc-p-accent": "#1e293b",
      "--rc-p-accent-b": c2,
      "--rc-p-rgb": rgb1,
      "--rc-p-bg": `linear-gradient(168deg, color-mix(in srgb, ${c1} 22%, #f4f7fc) 0%, color-mix(in srgb, ${c2} 14%, #eaedf6) 60%, #e1e6f0 100%)`,
      "--rc-p-surface": "#ffffff",
      "--rc-p-surface-border": "rgba(15, 23, 42, 0.18)",
      "--rc-p-ink": "#0f172a",
      "--rc-p-ink-2": "#334155",
      "--rc-p-ink-3": "#475569",
      "--rc-p-badge-bg": "#e2e8f0",
      "--rc-p-badge-ink": "#0f172a",
      "--rc-p-border": `rgba(${rgb1}, 0.72)`,
    };
  }

  if (surface === "tinted") {
    return {
      "--rc-p-accent": c1,
      "--rc-p-accent-b": c2,
      "--rc-p-rgb": rgb1,
      "--rc-p-bg": `linear-gradient(165deg, color-mix(in srgb, ${c1} 44%, #13151e) 0%, color-mix(in srgb, ${c2} 30%, #11131b) 52%, color-mix(in srgb, ${c2} 22%, #0d1017) 100%)`,
      "--rc-p-surface": `color-mix(in srgb, ${c1} 12%, #0d1018)`,
      "--rc-p-surface-border": "rgba(255, 255, 255, 0.16)",
      "--rc-p-border": `rgba(${rgb1}, 0.68)`,
    };
  }

  return {
    "--rc-p-accent": c1,
    "--rc-p-accent-b": c2,
    "--rc-p-rgb": rgb1,
    "--rc-p-bg": `linear-gradient(168deg, color-mix(in srgb, ${c1} 24%, #13151d) 0%, color-mix(in srgb, ${c2} 14%, #11131a) 48%, #0e1017 100%)`,
    "--rc-p-surface": "#161923",
    "--rc-p-surface-border": "rgba(255, 255, 255, 0.14)",
    "--rc-p-border": `rgba(${rgb1}, 0.60)`,
  };
}

export interface ProfileBadge {
  id: string;
  label: string;
  title: string;
  tone: "tag" | "owner" | "creator" | "voice" | "member";
}

export function computeProfileBadges({
  profileTag,
  role,
  ownedServerCount = 0,
  inVoice = false,
  createdAt,
}: {
  profileTag?: string;
  role?: "owner" | "member";
  ownedServerCount?: number;
  inVoice?: boolean;
  createdAt?: number;
}): ProfileBadge[] {
  const list: ProfileBadge[] = [];
  if (profileTag?.trim()) {
    list.push({ id: "custom-tag", label: profileTag.trim(), title: "Tag do perfil", tone: "tag" });
  }
  if (role === "owner") {
    list.push({ id: "server-owner", label: "♛ Owner", title: "Dono deste servidor", tone: "owner" });
  } else if (ownedServerCount > 0) {
    list.push({ id: "creator", label: "◈ Criador", title: `Criador de ${ownedServerCount} servidor(es)`, tone: "creator" });
  }
  if (inVoice) {
    list.push({ id: "in-voice", label: "● Em call", title: "Participando de uma chamada agora", tone: "voice" });
  }
  if (createdAt && createdAt > 0) {
    const year = new Date(createdAt).getFullYear();
    list.push({ id: "member-badge", label: `✦ ${year}`, title: "Ano de entrada no ResenhaCast", tone: "member" });
  }
  return list;
}

export function formatPtDate(ts?: number | null): string {
  if (!ts || ts <= 0) return "—";
  return new Date(ts).toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" });
}

