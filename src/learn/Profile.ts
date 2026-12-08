import { GRADES, MAX_LEVEL, MIN_LEVEL, TOPICS, type Topic } from './Problems';

// Perfil de mates de cada niño (por su nombre, así dos hermanos pueden compartir móvil).
// Se guarda en localStorage aparte de la partida: no cambia el formato del mundo.
const KEY = 'apolis.learn';

export interface TopicStats { ok: number; fail: number }

export interface LearnProfile {
  grade: number; // 0 si todavía no lo ha elegido
  level: number;
  rightRow: number; // aciertos seguidos
  wrongRow: number; // fallos seguidos
  total: number; // aciertos totales
  tries: number; // problemas intentados
  topics: Partial<Record<Topic, TopicStats>>;
  gems: number;
  medals: string[];
  daily: { last: string; streak: number };
  bestTimed: number;
  doors: string[]; // candados de mazmorra ya abiertos (por posición)
  recent?: boolean[]; // últimos 5 resultados (true = acierto a la primera)
}

// Techo de nivel por curso: el nivel de entrada del curso más 3 (4.º hasta 8, 5.º hasta 10).
export function levelCap(p: Pick<LearnProfile, 'grade'>): number {
  const g = GRADES.find((x) => x.grade === p.grade);
  return g ? Math.min(MAX_LEVEL, g.level + 3) : MAX_LEVEL;
}

export interface Medal { id: string; name: string; emoji: string }

export const MEDALS: Medal[] = [
  { id: 'primer', name: 'Primer acierto', emoji: '⭐' },
  { id: 't10', name: '10 aciertos', emoji: '🥉' },
  { id: 't50', name: '50 aciertos', emoji: '🥈' },
  { id: 't100', name: '100 aciertos', emoji: '🥇' },
  { id: 't250', name: '250 aciertos', emoji: '🏆' },
  { id: 'sube', name: 'Subir de nivel', emoji: '🚀' },
  { id: 'racha3', name: 'Reto del día 3 días seguidos', emoji: '🔥' },
  { id: 'racha7', name: 'Reto del día 7 días seguidos', emoji: '🌟' },
  { id: 'rayo', name: '10 en el contrarreloj', emoji: '⚡' },
  ...TOPICS.map((t) => ({ id: `tema.${t.id}`, name: `Maestro de ${t.name.toLowerCase()}`, emoji: t.emoji })),
];

const blank = (): LearnProfile => ({
  grade: 0, level: 3, rightRow: 0, wrongRow: 0, total: 0, tries: 0, topics: {}, gems: 0, medals: [],
  daily: { last: '', streak: 0 }, bestTimed: 0, doors: [],
});

export function currentName(): string {
  try {
    return (localStorage.getItem('apolis.playerName') ?? '').trim().slice(0, 16) || 'Explorador';
  } catch {
    return 'Explorador';
  }
}

function readAll(): Record<string, LearnProfile> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return raw && typeof raw === 'object' ? raw as Record<string, LearnProfile> : {};
  } catch {
    return {};
  }
}

export function loadProfile(name = currentName()): LearnProfile {
  const saved = readAll()[name];
  return { ...blank(), ...(saved ?? {}) };
}

export function saveProfile(p: LearnProfile, name = currentName()): void {
  try {
    const all = readAll();
    all[name] = p;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Sin guardado se puede jugar igual.
  }
}

export function setGrade(p: LearnProfile, grade: number): void {
  const g = GRADES.find((x) => x.grade === grade) ?? GRADES[1];
  p.grade = g.grade;
  p.level = g.level;
  p.rightRow = 0;
  p.wrongRow = 0;
}

export interface AnswerEffect { levelUp: boolean; levelDown: boolean; medals: Medal[] }

// Registra un problema terminado. firstTry: acertado a la primera.
// Sube de nivel con 3 aciertos seguidos (sin pasar del techo del curso) y baja con 2 fallos seguidos
// o 3 fallos de los últimos 5 (sin bajar del curso menos 2).
export function record(p: LearnProfile, topic: Topic, firstTry: boolean): AnswerEffect {
  const s = p.topics[topic] ?? { ok: 0, fail: 0 };
  p.tries++;
  p.recent = [...(p.recent ?? []), firstTry].slice(-5);
  const effect: AnswerEffect = { levelUp: false, levelDown: false, medals: [] };
  if (firstTry) {
    s.ok++;
    p.total++;
    p.rightRow++;
    p.wrongRow = 0;
    if (p.rightRow >= 3 && p.level < levelCap(p)) {
      p.level++;
      p.rightRow = 0;
      effect.levelUp = true;
    }
  } else {
    s.fail++;
    p.wrongRow++;
    p.rightRow = 0;
    const floor = Math.max(MIN_LEVEL, (GRADES.find((g) => g.grade === p.grade)?.level ?? 3) - 2);
    const misses = p.recent.filter((ok) => !ok).length;
    if ((p.wrongRow >= 2 || misses >= 3) && p.level > floor) {
      p.level--;
      p.wrongRow = 0;
      p.recent = [];
      effect.levelDown = true;
    }
  }
  p.topics[topic] = s;
  const gain = (id: string, cond: boolean) => {
    if (!cond || p.medals.includes(id)) return;
    p.medals.push(id);
    const m = MEDALS.find((x) => x.id === id);
    if (m) effect.medals.push(m);
  };
  gain('primer', p.total >= 1);
  gain('t10', p.total >= 10);
  gain('t50', p.total >= 50);
  gain('t100', p.total >= 100);
  gain('t250', p.total >= 250);
  gain('sube', effect.levelUp);
  gain(`tema.${topic}`, s.ok >= 15);
  return effect;
}

export function award(p: LearnProfile, id: string): Medal | null {
  if (p.medals.includes(id)) return null;
  const m = MEDALS.find((x) => x.id === id);
  if (!m) return null;
  p.medals.push(id);
  return m;
}

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function yesterday(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dailyDone(p: LearnProfile): boolean {
  return p.daily.last === today();
}

// Marca el reto del día como hecho y devuelve la racha nueva.
export function completeDaily(p: LearnProfile): number {
  if (p.daily.last === today()) return p.daily.streak;
  p.daily = { last: today(), streak: p.daily.last === yesterday() ? p.daily.streak + 1 : 1 };
  return p.daily.streak;
}
