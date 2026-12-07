// Medallas, récords y progreso de los minijuegos v2. En localStorage apolis.mini: va a la nube con el resto
// de claves apolis.* y no cambia el formato del mundo. Campos siempre opcionales al leer.
const KEY = 'apolis.mini';

export type Medal = 'gold' | 'silver' | 'bronze';

export interface MiniStats {
  medals: Record<string, Medal>; // mejor medalla por prueba ('olimpiada.natacion', 'arco'...)
  best: Record<string, number>; // récords (tiempos, puntos)
  played: Record<string, number>;
  flags: Record<string, boolean>; // cosas ganadas una vez (copa, logros)
  data: Record<string, unknown>; // progreso propio de cada minijuego
}

export function loadMiniStats(): MiniStats {
  const blank: MiniStats = { medals: {}, best: {}, played: {}, flags: {}, data: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<MiniStats>;
    const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    return {
      medals: obj(raw.medals) as MiniStats['medals'],
      best: obj(raw.best) as MiniStats['best'],
      played: obj(raw.played) as MiniStats['played'],
      flags: obj(raw.flags) as MiniStats['flags'],
      data: obj(raw.data) as MiniStats['data'],
    };
  } catch {
    return blank;
  }
}

export function saveMiniStats(s: MiniStats): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Sin guardado se juega igual.
  }
}

const RANK: Record<Medal, number> = { gold: 3, silver: 2, bronze: 1 };
export const MEDAL_EMOJI: Record<Medal, string> = { gold: '🥇', silver: '🥈', bronze: '🥉' };

// Guarda la medalla si es mejor que la que había. Devuelve true si mejora.
export function awardMedal(s: MiniStats, id: string, medal: Medal): boolean {
  const prev = s.medals[id];
  if (prev && RANK[prev] >= RANK[medal]) return false;
  s.medals[id] = medal;
  return true;
}
