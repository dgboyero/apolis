import type { Course } from '../chapters/Platformer';
import type { MiniStats } from '../mini/stats';

// Aventuras encadenadas: cada estructura del mundo (castillo, pirámide, templo, barco, castillo de hielo,
// mazmorra) y cada dimensión tiene su aventura. Al acabar una, un portal lleva a la siguiente de la cadena.
// Aquí solo hay datos y progreso: la pantalla está en src/mini/aventura/.

export type AdventureId =
  | 'castillo' | 'piramide' | 'templo' | 'barco' | 'mazmorra' | 'hielo'
  | 'fuego' | 'cielo' | 'dulce' | 'sombrio';

export interface Guardian {
  name: string;
  color: string;
  level: 1 | 2 | 3;
  style: 'classic' | 'energy';
  hello: string; // lo que dice antes de luchar
  bye: string; // lo que dice al perder
}

export interface Adventure {
  id: AdventureId;
  title: string;
  emoji: string;
  dim: number; // escenario de la lucha (Dim: 0 normal, 1 Fuego, 2 Hielo, 3 Cielo, 4 Dulce, 5 Sombrío)
  colors: [string, string]; // fondo de las salas (arriba y abajo)
  rooms: [string, string, string, string, string]; // nombres: entrada, llave, saltos, guardián, portal
  guardian: Guardian;
  coins: number; // premio del cofre del guardián
  prize?: { item: string; name: string; emoji: string }; // llave de dimensión u objeto, solo la primera vez
  next: AdventureId;
}

export const ADVENTURES: Record<AdventureId, Adventure> = {
  castillo: {
    id: 'castillo', title: 'El castillo de las banderas', emoji: '🏰', dim: 0, colors: ['#5d6f9e', '#2d3555'],
    rooms: ['Puerta del castillo', 'Armería', 'Puente de banderas', 'Patio del guardián', 'Torre del portal'],
    guardian: { name: 'Don Tilín', color: '#b98e54', level: 1, style: 'classic', hello: '¡Al ritmo de mi campana!', bye: 'Toca la campana de la victoria' },
    coins: 20, prize: { item: 'key_fire', name: 'Llave de Fuego', emoji: '🔥' }, next: 'piramide',
  },
  piramide: {
    id: 'piramide', title: 'La pirámide de arena', emoji: '🔺', dim: 0, colors: ['#c99b5a', '#6b4a2c'],
    rooms: ['Entrada de arena', 'Sala de los jeroglíficos', 'Foso de las losas', 'Cámara de la momia', 'Portal del sol'],
    guardian: { name: 'Momia Duna', color: '#b7794d', level: 1, style: 'energy', hello: '¡Que no se me suelte la venda!', bye: 'Llévate mi tesoro de arena' },
    coins: 22, prize: { item: 'sword', name: 'Espada de madera', emoji: '🗡️' }, next: 'templo',
  },
  templo: {
    id: 'templo', title: 'El templo de las lianas', emoji: '🌿', dim: 0, colors: ['#4f8a4a', '#24401f'],
    rooms: ['Arco de piedra', 'Sala de las lianas', 'Saltos del río', 'Patio de hojas', 'Portal verde'],
    guardian: { name: 'Brinco Musgo', color: '#619351', level: 2, style: 'classic', hello: 'Escucha cómo crujen las hojas', bye: 'El templo te deja pasar' },
    coins: 25, prize: { item: 'key_sky', name: 'Llave del Cielo', emoji: '☁️' }, next: 'barco',
  },
  barco: {
    id: 'barco', title: 'El barco de la capitana', emoji: '⛵', dim: 0, colors: ['#3f78a8', '#1d3350'],
    rooms: ['Pasarela', 'Bodega', 'Mástiles', 'Cubierta de mando', 'Portal del mar'],
    guardian: { name: 'Capitana Espuma', color: '#496db2', level: 2, style: 'energy', hello: '¡Con los pies firmes en cubierta!', bye: '¡El cofre es para tu tripulación!' },
    coins: 25, prize: { item: 'key_sweet', name: 'Llave Dulce', emoji: '🍬' }, next: 'mazmorra',
  },
  mazmorra: {
    id: 'mazmorra', title: 'La mazmorra de las antorchas', emoji: '🕯️', dim: 0, colors: ['#5a5466', '#26232e'],
    rooms: ['Escalera', 'Sala de las antorchas', 'Puente de piedras', 'Guarida del topo', 'Portal escondido'],
    guardian: { name: 'Topo Linterna', color: '#8a7a5c', level: 2, style: 'classic', hello: '¿Quién ha encendido la luz?', bye: 'Vale, vale, pasa' },
    coins: 25, prize: { item: 'key_shadow', name: 'Llave Sombría', emoji: '🌑' }, next: 'hielo',
  },
  hielo: {
    id: 'hielo', title: 'El castillo de hielo', emoji: '❄️', dim: 2, colors: ['#7fb6d8', '#2f5a78'],
    rooms: ['Puerta helada', 'Sala de los carámbanos', 'Puente de hielo', 'Patio helado', 'Portal de escarcha'],
    guardian: { name: 'Nina Escarcha', color: '#5e9dcb', level: 2, style: 'energy', hello: '¿Sabes patinar en el aire?', bye: 'Este cofre ya es tuyo' },
    coins: 28, prize: { item: 'key_ice', name: 'Llave de Hielo', emoji: '🧊' }, next: 'fuego',
  },
  fuego: {
    id: 'fuego', title: 'La forja de fuego', emoji: '🔥', dim: 1, colors: ['#b0503a', '#4a1f1c'],
    rooms: ['Puerta de brasas', 'Forja', 'Puente de lava', 'Torre de la brasa', 'Portal de fuego'],
    guardian: { name: 'Búho Ascua', color: '#be5949', level: 2, style: 'classic', hello: 'Vuela conmigo sobre la forja', bye: 'Has iluminado toda la torre' },
    coins: 30, next: 'cielo',
  },
  cielo: {
    id: 'cielo', title: 'Las islas del cielo', emoji: '☁️', dim: 3, colors: ['#8cc0f0', '#4a6fa8'],
    rooms: ['Isla del viento', 'Nido de nubes', 'Saltos de nube', 'Isla del trueno', 'Portal de arcoíris'],
    guardian: { name: 'Nube Trueno', color: '#8b95c9', level: 3, style: 'energy', hello: '¡Prrrum! ¿Jugamos?', bye: 'Me voy a llover a otra parte' },
    coins: 32, next: 'dulce',
  },
  dulce: {
    id: 'dulce', title: 'El mundo dulce', emoji: '🍭', dim: 4, colors: ['#e08bbd', '#7d3d6b'],
    rooms: ['Puerta de galleta', 'Despensa', 'Saltos de gominola', 'Patio de caramelo', 'Portal de azúcar'],
    guardian: { name: 'Señora Gominola', color: '#e0607e', level: 3, style: 'classic', hello: '¡Qué blandito está el suelo!', bye: 'Toma, un premio dulce' },
    coins: 32, next: 'sombrio',
  },
  sombrio: {
    id: 'sombrio', title: 'El mundo sombrío', emoji: '🌙', dim: 5, colors: ['#4c3f6e', '#1b1729'],
    rooms: ['Bosque de niebla', 'Sala de la luna', 'Saltos de sombra', 'Claro de la bruma', 'Portal de estrellas'],
    guardian: { name: 'Sombra Bruma', color: '#7a62a8', level: 3, style: 'energy', hello: 'Shhh, aquí todo es silencio', bye: 'Has traído la luz' },
    coins: 35, next: 'castillo',
  },
};

// Estructura del mundo (Placement.kind) y dimensión (Dim) a aventura.
export function adventureForStructure(kind: string): AdventureId | null {
  if (kind.startsWith('castle_')) return 'castillo';
  const map: Record<string, AdventureId> = {
    pyramid: 'piramide', jungle_temple: 'templo', pirate_ship: 'barco', dungeon: 'mazmorra',
    ice_castle: 'hielo', fire_fortress: 'fuego',
  };
  return map[kind] ?? null;
}

export function adventureForDim(dim: number): AdventureId | null {
  return ({ 1: 'fuego', 2: 'hielo', 3: 'cielo', 4: 'dulce', 5: 'sombrio' } as Record<number, AdventureId>)[dim] ?? null;
}

export function isAdventure(id: unknown): id is AdventureId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(ADVENTURES, id);
}

// Sala de saltos: pista corta con los colores de la aventura (motor de src/chapters/Platformer.ts).
export function jumpCourse(adv: Adventure): Course {
  const hard = adv.guardian.level >= 2;
  const sky = parseInt(adv.colors[0].slice(1), 16);
  return {
    sky,
    colors: [0xffcf69, 0x83a6df, 0xf39985],
    route: [
      [0, 0, 0, 6, 5],
      [0, 0.2, 4.8, 4.6, 4],
      [0.5, 0.4, 9.5, 4.5, 4, hard ? 'moving' : 'plain'],
      [0, 0.6, 14.3, 5, 4.4, 'checkpoint'],
      [-0.8, 0.8, 19.2, 4.6, 4.2, hard ? 'falling' : 'plain'],
      [-0.6, 1, 24.2, 6, 5, 'goal'],
    ],
    hides: [[-4.3, 0.3, 5.6, 2.7, 2.6]],
    patrols: [],
  };
}

// Progreso en api.stats.data.aventura (localStorage apolis.mini, va a la nube). Todo opcional al leer.
export interface QuestProgress {
  done: AdventureId[]; // aventuras ganadas alguna vez
  last: AdventureId | null; // la última que se empezó (para seguir la cadena desde el libro)
  wins: number;
}

export function readProgress(stats: MiniStats): QuestProgress {
  const raw = stats.data.aventura as Partial<QuestProgress> | undefined;
  const done = Array.isArray(raw?.done) ? raw!.done.filter(isAdventure) : [];
  return {
    done: [...new Set(done)],
    last: isAdventure(raw?.last) ? raw!.last : null,
    wins: typeof raw?.wins === 'number' && Number.isFinite(raw.wins) ? raw.wins : 0,
  };
}

export function writeProgress(stats: MiniStats, p: QuestProgress): void {
  stats.data.aventura = { done: p.done, last: p.last, wins: p.wins };
}

// Bolsa de premios de una partida: se entrega al volver al mundo.
export interface Bag {
  coins: number;
  items: Record<string, number>;
}

export function bagText(bag: Bag, names: Record<string, string>): string {
  const parts = bag.coins > 0 ? [`🪙 ${bag.coins}`] : [];
  for (const [item, n] of Object.entries(bag.items)) if (n > 0) parts.push(`${names[item] ?? item} x${n}`);
  return parts.join('  ');
}
