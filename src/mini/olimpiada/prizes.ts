import type { MiniApi } from '../Minis';
import { awardMedal, MEDAL_EMOJI, type Medal } from '../stats';
import type { Stage } from './stage';

// Pruebas, premios y récords de la Olimpiada del cole.
export type EventId = 'natacion' | 'judo' | 'baloncesto';

export const EVENTS: Array<{ id: EventId; name: string; emoji: string; hint: string }> = [
  { id: 'natacion', name: 'Natación', emoji: '🏊', hint: 'Brazadas con ritmo' },
  { id: 'judo', name: 'Judo', emoji: '🥋', hint: 'Agarra y proyecta' },
  { id: 'baloncesto', name: 'Baloncesto', emoji: '🏀', hint: 'Tiros y partido' },
];

export const CUP_ID = 'furn_olympic_cup';
export const CUP_FLAG = 'olimpiada.copa';
const COINS: Record<Medal, number> = { gold: 15, silver: 10, bronze: 6 };
export const MEDAL_NAME: Record<Medal, string> = { gold: 'Oro', silver: 'Plata', bronze: 'Bronce' };

// Resultado de una partida de una prueba.
export interface Outcome {
  medal: Medal | null;
  title: string;
  lines: string[];
  // Récord opcional: menos es mejor (tiempo) o más es mejor (puntos).
  record?: { value: number; better: 'low' | 'high'; text: (v: number) => string };
}

export interface GameEnv {
  api: MiniApi;
  stage: Stage;
  debug(state: (() => Record<string, unknown>) | null): void;
}

export const statKey = (id: EventId) => `olimpiada.${id}`;

export function schoolTitle(api: MiniApi): string {
  const name = api.schoolName();
  return name === 'El cole' ? 'Olimpiada del cole' : `Olimpiada de ${name}`;
}

export function recordText(api: MiniApi, id: EventId): string {
  const v = api.stats.best[statKey(id)];
  if (typeof v !== 'number') return '';
  if (id === 'natacion') return `${v.toFixed(1)} s`;
  if (id === 'judo') return ['', 'Cinturón amarillo', 'Cinturón naranja', 'Cinturón verde'][v] ?? '';
  return `${v} puntos`;
}

export function hasCup(api: MiniApi): boolean {
  return !!api.stats.flags[CUP_FLAG];
}

// Reparte medalla, monedas, récord y copa. Devuelve las líneas para la tarjeta del final.
export function grant(api: MiniApi, id: EventId, out: Outcome): string[] {
  const key = statKey(id);
  const lines: string[] = [];
  let coins = out.medal ? COINS[out.medal] : 2;
  if (out.medal) {
    const better = awardMedal(api.stats, key, out.medal);
    lines.push(`${MEDAL_EMOJI[out.medal]} Medalla de ${MEDAL_NAME[out.medal].toLowerCase()}${better ? ', ¡la mejor que tienes!' : ''}`);
  } else {
    lines.push('Esta vez sin medalla. ¡Prueba otra vez!');
  }
  if (out.record) {
    const prev = api.stats.best[key];
    const { value, better } = out.record;
    const beats = typeof prev !== 'number' || (better === 'low' ? value < prev : value > prev);
    if (beats) {
      api.stats.best[key] = value;
      if (typeof prev === 'number') {
        coins += 5;
        lines.push(`⭐ ¡Récord nuevo! ${out.record.text(value)}`);
      }
    }
  }
  // Copa para la casa: una medalla en las tres pruebas.
  if (!hasCup(api) && EVENTS.every((e) => api.stats.medals[statKey(e.id)])) {
    api.stats.flags[CUP_FLAG] = true;
    api.unlock(CUP_ID);
    coins += 20;
    lines.push('🏆 ¡Has ganado la copa! Ponla en tu casa desde Diversión, Muebles');
    api.sound('levelup');
    api.family('chapter');
  } else {
    api.sound(out.medal ? 'coin' : 'pickup');
  }
  api.coins(coins);
  lines.push(`🪙 +${coins} monedas`);
  api.saveStats();
  return lines;
}
