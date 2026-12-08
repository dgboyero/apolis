// Progreso de diversión del jugador en este móvil (mascota, ropa, pegatinas, récords).
// Va en localStorage y no en el guardado del mundo: lo conservas aunque juegues en el mundo de un amigo.
export type PetKind = 'dog' | 'cat' | 'dragon' | 'horse';
export const ALL_PET_KINDS: PetKind[] = ['dog', 'cat', 'dragon', 'horse'];

export interface Look {
  color: number; // índice de BODY_COLORS
  hat: string; // id de HATS
  cape: string; // id de CAPES
  aura: number; // índice de AURA_COLORS (pelo y aura de la transformación)
}

export interface FunProfile {
  pet: PetKind | null;
  petXp: Record<PetKind, number>;
  dragonXp: number; // experiencia del gran dragón (el del huevo), que también sube de nivel volando
  look: Look;
  unlocked: string[]; // gorros, capas y colores ganados con estrellas
  stickers: Record<string, number>; // id -> fecha en ms
  counters: Record<string, number>;
  race: Record<string, number>; // circuito -> mejor tiempo en segundos
}

const KEY = 'apolis.fun';

function fresh(): FunProfile {
  return {
    pet: null,
    petXp: { dog: 0, cat: 0, dragon: 0, horse: 0 },
    dragonXp: 0,
    look: { color: 0, hat: 'none', cape: 'none', aura: 0 },
    unlocked: [],
    stickers: {},
    counters: {},
    race: {},
  };
}

function load(): FunProfile {
  const p = fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<FunProfile> | null;
    if (!raw || typeof raw !== 'object') return p;
    if (ALL_PET_KINDS.includes(raw.pet as PetKind)) p.pet = raw.pet as PetKind;
    if (typeof raw.dragonXp === 'number' && raw.dragonXp >= 0) p.dragonXp = raw.dragonXp;
    if (raw.petXp && typeof raw.petXp === 'object') {
      for (const k of ALL_PET_KINDS) {
        const v = (raw.petXp as Record<string, unknown>)[k];
        if (typeof v === 'number' && v >= 0) p.petXp[k] = v;
      }
    }
    if (raw.look && typeof raw.look === 'object') {
      const l = raw.look as Partial<Look>;
      if (typeof l.color === 'number') p.look.color = l.color;
      if (typeof l.hat === 'string') p.look.hat = l.hat;
      if (typeof l.cape === 'string') p.look.cape = l.cape;
      if (typeof l.aura === 'number') p.look.aura = l.aura;
    }
    if (Array.isArray(raw.unlocked)) p.unlocked = raw.unlocked.filter((s): s is string => typeof s === 'string');
    for (const key of ['stickers', 'counters', 'race'] as const) {
      const obj = raw[key];
      if (obj && typeof obj === 'object') {
        for (const [k, v] of Object.entries(obj)) if (typeof v === 'number') p[key][k] = v;
      }
    }
  } catch {
    /* perfil nuevo */
  }
  return p;
}

export const profile: FunProfile = load();

export function saveProfile(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    /* sin espacio: se pierde solo este cambio */
  }
}

// Nivel de la mascota según su experiencia: cada nivel pide un poco más. Máximo 10.
export function petLevel(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let need = 20;
  let rest = xp;
  while (level < 10 && rest >= need) {
    rest -= need;
    level++;
    need = 20 + (level - 1) * 10;
  }
  return { level, into: level === 10 ? need : rest, need };
}

// Colores de aura y pelo de la transformación (también los lee la lucha).
export const AURA_COLORS = ['#ffd23f', '#4dd8ff', '#ff5ca8', '#7dff6a', '#c77dff', '#ff7b2e'];

export function superColor(): string {
  return AURA_COLORS[profile.look.aura] ?? AURA_COLORS[0];
}
