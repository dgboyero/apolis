// Progreso de fiestas del jugador en este móvil: medallas, récords y premios ya dados.
// Va en localStorage (apolis.fest) y por eso sube a la nube con el resto de claves apolis.*.
export interface FestProfile {
  medals: Record<string, number>; // juego -> mejor medalla (0 a 3)
  best: Record<string, number>; // juego -> mejor puntuación
  prized: Record<string, number>; // «edición:juego» -> medalla ya premiada en esa fiesta
  warned: number; // último día en que se avisó de la fiesta
  greeted: number; // último día de fiesta en que se dio la bienvenida
  plays: number;
}

const KEY = 'apolis.fest';

function load(): FestProfile {
  const p: FestProfile = { medals: {}, best: {}, prized: {}, warned: 0, greeted: 0, plays: 0 };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<FestProfile> | null;
    if (!raw || typeof raw !== 'object') return p;
    for (const k of ['medals', 'best', 'prized'] as const) {
      const o = raw[k];
      if (o && typeof o === 'object') for (const [a, v] of Object.entries(o)) if (typeof v === 'number' && Number.isFinite(v)) p[k][a] = v;
    }
    for (const k of ['warned', 'greeted', 'plays'] as const) if (typeof raw[k] === 'number') p[k] = raw[k] as number;
    // Solo las últimas fiestas: que no crezca sin fin.
    const keys = Object.keys(p.prized);
    if (keys.length > 120) for (const k of keys.slice(0, keys.length - 120)) delete p.prized[k];
  } catch {
    /* perfil nuevo */
  }
  return p;
}

export const festProfile: FestProfile = load();

export function saveFest(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(festProfile));
  } catch {
    /* sin espacio */
  }
}
