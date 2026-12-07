import type * as THREE from 'three';
import { playPlatformer, type Course } from '../chapters/Platformer';

// Carrera de obstáculos: una pista larga con vallas, plataformas que se mueven o se caen,
// muelles y bichos. Usa el motor de los saltos con cronómetro y sin perder vidas.
const RACE: Course = {
  sky: 0xa8e6cf,
  colors: [0x7fd3f0, 0xffd36e, 0xf6a7b5],
  route: [
    [0, 0, 0, 6, 5],
    [0, 0, 6, 5, 6],
    [0, 0.3, 11.5, 4.5, 4, 'moving'],
    [0, 0.5, 17, 5, 6],
    [1.5, 0.8, 22.5, 4, 4, 'falling'],
    [3, 1.1, 27.5, 4.5, 4, 'falling'],
    [3, 1.3, 33, 6, 5, 'checkpoint'],
    [3, 1.5, 38.5, 4.5, 4, 'spring'],
    [3, 3.8, 44, 5, 5],
    [1, 3.9, 50, 4, 6],
    [-1, 4.1, 55.5, 4, 4, 'moving'],
    [-2, 4.3, 61, 5, 5, 'checkpoint'],
    [-2, 4.5, 66.5, 3.5, 4, 'falling'],
    [-1, 4.7, 71.5, 3.5, 4, 'falling'],
    [0, 4.9, 76.5, 3.5, 4, 'moving'],
    [0, 5.1, 82, 6, 6],
    [0, 5.3, 88, 6, 5, 'goal'],
  ],
  hides: [],
  // Vallas bajitas, hay que saltarlas.
  blocks: [
    [0, 0.35, 6, 5, 0.6],
    [0, 0.85, 15.3, 5, 0.6],
    [1, 4.25, 48.2, 4, 0.6],
    [0, 5.45, 80, 6, 0.6],
    [0, 5.45, 84.3, 6, 0.6],
  ],
  patrols: [3, 9, 15],
};

const BEST_KEY = 'apolis.race';

export function loadBestTime(): number {
  try {
    const raw = JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}') as { best?: unknown };
    return typeof raw.best === 'number' && raw.best > 0 ? raw.best : 0;
  } catch {
    return 0;
  }
}

function saveBestTime(best: number): void {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify({ best }));
  } catch {
    // Sin guardado se puede correr igual.
  }
}

export interface RaceReport {
  finished: boolean;
  coins: number; // monedas recogidas más el premio por llegar
  time: number;
  record: boolean;
  message: string;
}

export async function playRace(renderer: THREE.WebGLRenderer, playerColor: string): Promise<RaceReport> {
  const best = loadBestTime();
  const res = await playPlatformer(renderer, { level: 2, playerColor, course: RACE, timed: true, bestTime: best || undefined });
  const finished = res.result === 'win';
  if (!finished) return { finished, coins: res.coins, time: 0, record: false, message: 'Carrera sin terminar' };
  const record = !best || res.time < best;
  if (record) saveBestTime(Math.round(res.time * 10) / 10);
  const prize = 5 + (record ? 10 : 0);
  const time = res.time.toFixed(1);
  return {
    finished,
    coins: res.coins + prize,
    time: res.time,
    record,
    message: record ? `¡Récord! ${time} s y ${res.coins + prize} monedas` : `¡Meta en ${time} s! ${res.coins + prize} monedas`,
  };
}
