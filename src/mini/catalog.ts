import type { MiniApi } from './Minis';

// Lista de minijuegos v2 para el libro de capítulos. Cada uno se carga solo al jugarlo.
// arg sirve para entrar directamente en una parte (por ejemplo una prueba de la Olimpiada).
export interface MiniModule {
  play(api: MiniApi, arg?: string): Promise<void>;
}

export interface MiniEntry {
  id: string;
  title: string;
  emoji: string;
  load: () => Promise<MiniModule>;
  // Solo con amigos conectados (escondite). Si no, sale gris con el motivo.
  needsFriends?: boolean;
}

export const MINIS: MiniEntry[] = [
  { id: 'olimpiada', title: 'Olimpiada del cole', emoji: '🏅', load: () => import('./olimpiada/Olimpiada') },
  { id: 'aventura', title: 'Aventuras encadenadas', emoji: '🗝️', load: () => import('./aventura/Aventura') },
  // Juegos sueltos (feat/mini2-juegos).
  { id: 'vagonetas', title: 'Vagonetas', emoji: '⛏️', load: () => import('./vagonetas/Vagonetas') },
  { id: 'arco', title: 'Tiro con arco', emoji: '🏹', load: () => import('./arco/Arco') },
  { id: 'memoria', title: 'Memoria', emoji: '🃏', load: () => import('./memoria/Memoria') },
  { id: 'cocina', title: 'Cocina', emoji: '🍳', load: () => import('./cocina/Cocina') },
  { id: 'concurso', title: 'Concurso', emoji: '🎤', load: () => import('./concurso/Concurso') },
  { id: 'escondite', title: 'Escondite', emoji: '🙈', load: () => import('./escondite/Escondite'), needsFriends: true },
];
