// Sessões recentes — só no localStorage do dispositivo. Nada vai para o servidor.

export interface Recent {
  code: string;
  ts: number; // último uso
  count: number; // pessoas vistas na sala
}

const KEY = "resenhacast:recents";
const MAX = 8;

export function loadRecents(): Recent[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as Recent[];
    return Array.isArray(list) ? list.filter((r) => r && r.code) : [];
  } catch {
    return [];
  }
}

function save(list: Recent[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* sem storage — segue o baile */
  }
}

export function touchRecent(code: string, count: number): Recent[] {
  const list = loadRecents().filter((r) => r.code !== code);
  list.unshift({ code, ts: Date.now(), count });
  save(list);
  return list.slice(0, MAX);
}

export function removeRecent(code: string): Recent[] {
  const list = loadRecents().filter((r) => r.code !== code);
  save(list);
  return list;
}

export function clearRecents(): Recent[] {
  save([]);
  return [];
}

// ---------------------------------------------------------------- tokens de salas públicas
// Guardamos só o TOKEN de autorização (nunca a senha). Válido enquanto a sala
// existir e a senha não mudar — o servidor é quem valida.
const TKEY = "resenhacast:tokens";

function loadTokens(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(TKEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

export function getToken(code: string): string | null {
  return loadTokens()[code] ?? null;
}

export function saveToken(code: string, token: string) {
  try {
    const all = loadTokens();
    all[code] = token;
    localStorage.setItem(TKEY, JSON.stringify(all));
  } catch {
    /* sem storage */
  }
}

export function dropToken(code: string) {
  try {
    const all = loadTokens();
    delete all[code];
    localStorage.setItem(TKEY, JSON.stringify(all));
  } catch {
    /* sem storage */
  }
}

export function timeLeft(expiresAt: number): string {
  const ms = Math.max(0, expiresAt - Date.now());
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}

export function timeAgo(ts: number): string {
  const days = Math.floor((Date.now() - ts) / 86_400_000);
  if (days === 0) return "Hoje";
  if (days === 1) return "Ontem";
  return `${days} dias atrás`;
}
