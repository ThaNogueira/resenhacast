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
