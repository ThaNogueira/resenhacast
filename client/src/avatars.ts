// Gerador de avatares vetoriais estilo anime/gaming — 100% local, sem serviço
// externo e sem personagens protegidos. Combina cabelo × cor × pele × olhos ×
// acessório × fundo = milhares de variações. Sai como dataURL SVG (~2KB),
// compatível com o pipeline de avatar existente (que já aceita data:image/*).

const rnd = (n: number) => Math.floor(Math.random() * n);
const pick = <T,>(a: T[]): T => a[rnd(a.length)];

const BGS: [string, string][] = [
  ["#2a2140", "#5a48b0"], // arcano roxo
  ["#14243a", "#2f6fae"], // cyber azul
  ["#3a1626", "#a03060"], // neon rosa
  ["#0f2f22", "#2f8f5f"], // floresta
  ["#33230f", "#b07830"], // deserto/dourado
  ["#101018", "#3a3a55"], // void
  ["#301030", "#7030a0"], // místico
  ["#0f2833", "#2f7f8f"], // gelo
];

const SKINS = ["#ffd9b8", "#f5c9a2", "#e0ac80", "#c68d5f", "#9c6a4b", "#7a4f3a"];

const HAIR_COLORS = [
  "#8b6cff", "#ff6b9d", "#4dd0e1", "#ffd166", "#f4f4f8",
  "#23232e", "#7ec850", "#ff7043", "#c9a0ff", "#5c7cfa",
  "#e05555", "#3ec9a7",
];

// Cabelos: [trás (atrás da cabeça), frente/franja] — desenhados num viewBox 96x96,
// cabeça centrada em (48,46) com raio ~19.
const HAIRS: { back: string; front: string }[] = [
  {
    // shonen spiky
    back: "",
    front:
      "M27 50 L30 30 L36 38 L40 22 L46 34 L50 20 L55 33 L61 24 L65 38 L69 31 L69 50 Q66 32 48 31 Q31 32 27 50 Z",
  },
  {
    // longo liso (dark fantasy)
    back: "M27 42 Q26 78 30 84 L66 84 Q70 78 69 42 Q68 26 48 26 Q28 26 27 42 Z",
    front: "M28 46 Q30 30 48 29 Q66 30 68 46 L64 42 L58 46 L52 40 L44 45 L37 40 L31 46 Z",
  },
  {
    // twin tails
    back: "M24 44 Q16 58 20 74 L28 70 Q25 56 30 44 Z M72 44 Q80 58 76 74 L68 70 Q71 56 66 44 Z",
    front: "M28 47 Q28 28 48 28 Q68 28 68 47 L62 41 L54 45 L48 39 L42 45 L34 41 Z",
  },
  {
    // bob
    back: "M27 44 Q25 62 31 66 L65 66 Q71 62 69 44 Q68 27 48 27 Q28 27 27 44 Z",
    front: "M29 46 Q30 30 48 29 Q66 30 67 46 L60 40 L48 44 L36 40 Z",
  },
  {
    // samurai topknot
    back: "",
    front:
      "M30 46 Q31 31 48 30 Q65 31 66 46 L58 40 L48 43 L38 40 Z M42 26 Q48 18 54 26 Q52 31 48 31 Q44 31 42 26 Z",
  },
  {
    // capuz (rogue)
    back: "M25 50 Q22 24 48 22 Q74 24 71 50 L66 74 L30 74 Z",
    front: "M30 48 Q31 30 48 29 Q65 30 66 48 Q60 36 48 36 Q36 36 30 48 Z",
  },
  {
    // moicano suave (cyber)
    back: "",
    front:
      "M32 45 Q34 33 41 30 L44 22 L48 30 L52 22 L55 30 Q62 33 64 45 L57 40 L48 42 L39 40 Z",
  },
  {
    // franja lateral (mage)
    back: "M28 44 Q26 66 32 72 L38 68 Q33 55 33 44 Z",
    front: "M28 48 Q28 28 48 28 Q68 28 68 48 L66 40 Q60 32 50 33 L44 46 L38 38 L32 48 Z",
  },
];

// Olhos: [desenho] — usa EYE como cor.
const EYES = [
  // determinado
  (c: string) =>
    `<ellipse cx="41" cy="49" rx="3" ry="4" fill="${c}"/><ellipse cx="55" cy="49" rx="3" ry="4" fill="${c}"/>` +
    `<circle cx="42" cy="47.5" r="1" fill="#fff"/><circle cx="56" cy="47.5" r="1" fill="#fff"/>` +
    `<path d="M37 43 L45 44" stroke="#23232e" stroke-width="1.6" stroke-linecap="round"/><path d="M59 43 L51 44" stroke="#23232e" stroke-width="1.6" stroke-linecap="round"/>`,
  // feliz (fechado)
  () =>
    `<path d="M37.5 49 Q41 45.5 44.5 49" stroke="#23232e" stroke-width="1.8" fill="none" stroke-linecap="round"/>` +
    `<path d="M51.5 49 Q55 45.5 58.5 49" stroke="#23232e" stroke-width="1.8" fill="none" stroke-linecap="round"/>`,
  // sério
  (c: string) =>
    `<rect x="38" y="46" width="6" height="5" rx="2.5" fill="${c}"/><rect x="52" y="46" width="6" height="5" rx="2.5" fill="${c}"/>` +
    `<path d="M37 43 H45 M51 43 H59" stroke="#23232e" stroke-width="1.6" stroke-linecap="round"/>`,
];

const EYE_COLORS = ["#4a3a80", "#23232e", "#1f6f8f", "#7a2f4f", "#2f6f3f"];

// Acessórios (por cima de tudo)
const ACC = [
  "",
  // faixa na testa
  `<rect x="29" y="36" width="38" height="5" rx="2.5" fill="#e05555"/>`,
  // cicatriz
  `<path d="M58 40 L62 54" stroke="#c96" stroke-width="1.6" stroke-linecap="round"/>`,
  // visor cyber
  `<rect x="32" y="44" width="32" height="8" rx="4" fill="#4dd0e1" opacity="0.75"/>`,
  // orelhas de gato
  `<path d="M31 32 L27 18 L40 26 Z" fill="HAIRC"/><path d="M65 32 L69 18 L56 26 Z" fill="HAIRC"/>`,
  // chifre único
  `<path d="M48 27 L45 12 L52 26 Z" fill="#f4f4f8"/>`,
  // óculos redondos
  `<circle cx="41" cy="49" r="6" fill="none" stroke="#23232e" stroke-width="1.6"/><circle cx="55" cy="49" r="6" fill="none" stroke="#23232e" stroke-width="1.6"/><path d="M47 49 H49" stroke="#23232e" stroke-width="1.6"/>`,
];

const CLOTHES = ["#3a3a55", "#5a48b0", "#8f2f5f", "#2f6f5f", "#23232e", "#7a5230", "#2f5f8f"];

export function generateAvatar(): string {
  const [bg1, bg2] = pick(BGS);
  const skin = pick(SKINS);
  const hairC = pick(HAIR_COLORS);
  const hair = pick(HAIRS);
  const eyes = pick(EYES)(pick(EYE_COLORS));
  const acc = pick(ACC).replace(/HAIRC/g, hairC);
  const cloth = pick(CLOTHES);

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/>` +
    `</linearGradient></defs>` +
    `<rect width="96" height="96" fill="url(#g)"/>` +
    (hair.back ? `<path d="${hair.back}" fill="${hairC}" opacity="0.92"/>` : "") +
    // ombros/roupa
    `<path d="M20 96 Q22 74 48 74 Q74 74 76 96 Z" fill="${cloth}"/>` +
    // pescoço
    `<rect x="43" y="60" width="10" height="12" rx="4" fill="${skin}"/>` +
    // cabeça
    `<ellipse cx="48" cy="46" rx="18" ry="19.5" fill="${skin}"/>` +
    // orelhas
    `<circle cx="30.5" cy="48" r="3" fill="${skin}"/><circle cx="65.5" cy="48" r="3" fill="${skin}"/>` +
    // olhos + boca + blush
    eyes +
    `<path d="M44.5 57.5 Q48 60 51.5 57.5" stroke="#23232e" stroke-width="1.6" fill="none" stroke-linecap="round"/>` +
    `<circle cx="37" cy="54" r="2.4" fill="#ff6b9d" opacity="0.35"/><circle cx="59" cy="54" r="2.4" fill="#ff6b9d" opacity="0.35"/>` +
    // franja/cabelo frontal
    (hair.front ? `<path d="${hair.front}" fill="${hairC}"/>` : "") +
    acc +
    `</svg>`;

  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

// ---------------------------------------------------------------- nomes gamer
// Combinações inspiradas em RPGs/jogos clássicos, sem copiar nomes diretamente.
const NAME_A = [
  "Ashen", "Hollow", "Void", "Crystal", "Ruin", "Soul", "Dark", "Moon",
  "Estus", "Tarnished", "Phantom", "Shadow", "Storm", "Ember", "Frost",
  "Chaos", "Lunar", "Solar", "Iron", "Silver", "Crimson", "Azure",
  "Feral", "Mystic", "Cursed", "Blessed", "Neon", "Cyber", "Pixel",
  "Wander", "Grim", "Astral", "Abyss", "Rune", "Drake", "Fable",
  "Night", "Dawn", "Ancient", "Wild", "Static", "Ghost", "Omega", "Chrono",
];
const NAME_B = [
  "Knight", "Hunter", "Mage", "Walker", "Breaker", "Trainer", "Seeker",
  "Slayer", "Blade", "Whisper", "Chocobo", "Phantom", "Reaper", "Warden",
  "Ranger", "Summoner", "Paladin", "Rogue", "Bard", "Wizard", "Samurai",
  "Ronin", "Sniper", "Miner", "Crafter", "Tamer", "Keeper", "Lord",
  "Drifter", "Striker", "Vessel", "Wolf", "Dragon", "Fox", "Raven",
  "Golem", "Specter", "Pilgrim", "Nomad", "Sage", "Oracle", "Zero",
];

export function generateName(): string {
  const a = NAME_A[rnd(NAME_A.length)];
  const b = NAME_B[rnd(NAME_B.length)];
  // às vezes com número, estilo gamer tag
  return Math.random() < 0.25 ? `${a}${b}${rnd(99)}` : `${a}${b}`;
}
