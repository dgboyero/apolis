// Tipos comunes de los jefes gigantes (src/bosses/). Sin Three.js: los usa también el cerebro del jefe.
export type GiantId = 'fire' | 'ice' | 'sky' | 'sweet' | 'shadow' | 'moon';
export const GIANT_IDS: readonly GiantId[] = ['fire', 'ice', 'sky', 'sweet', 'shadow', 'moon'];

// slam: pisotón alrededor del jefe. rain: cosas que caen donde estáis. sweep: barrido en línea.
// charge: carga en línea recta. wave: onda que cubre la arena salvo junto al jefe.
export type AttackKind = 'slam' | 'rain' | 'sweep' | 'charge' | 'wave';

// Partes que se golpean: dos escudos en las rodillas (golpe doble), el núcleo del pecho y la espalda.
export type GiantPart = 'shieldL' | 'shieldR' | 'core' | 'back';

export interface PhaseDef {
  until: number; // fracción de vida en la que acaba la fase (la última 0)
  attacks: AttackKind[];
  attacksBeforeRest: number; // ataques antes de cansarse (2 o 3)
  warn: number; // segundos de aviso antes de cada ataque
  rest: number; // segundos de rodillas tras la tanda
  speed: number; // bloques por segundo al andar
  shields: boolean; // la fase empieza con dos escudos que solo se rompen con golpe doble
  distract: boolean; // si mira a otro jugador, su espalda brilla y se puede golpear
}

export interface GiantDef {
  id: GiantId;
  hpBase: number; // vida con un jugador
  arenaRadius: number;
  phases: PhaseDef[];
}

// Zonas de peligro en el suelo, en coordenadas relativas al centro de la arena.
// rect: sale de (x, z) hacia yaw (dirección sin(yaw), cos(yaw)) con largo len y ancho w.
// ring: peligro entre r0 y r1 (dentro de r0 se está a salvo).
export type Shape =
  | { k: 'circle'; x: number; z: number; r: number }
  | { k: 'rect'; x: number; z: number; yaw: number; len: number; w: number }
  | { k: 'ring'; x: number; z: number; r0: number; r1: number };

// Quien lucha: jugadores y el ayudante (helper), con posición relativa al centro de la arena.
export interface Fighter {
  id: string;
  x: number;
  z: number;
  helper?: boolean;
}

export type BrainMode = 'sleep' | 'roar' | 'walk' | 'warn' | 'strike' | 'rest' | 'down';

export type BrainEvent =
  | { e: 'wake' }
  | { e: 'warn'; attack: AttackKind; shapes: Shape[] }
  | { e: 'strike'; attack: AttackKind; shapes: Shape[] }
  | { e: 'hitPlayer'; id: string; kx: number; kz: number }
  | { e: 'rest' }
  | { e: 'restEnd' }
  | { e: 'shieldTap'; part: GiantPart; id: string }
  | { e: 'shieldBroken'; part: GiantPart; ids: [string, string] }
  | { e: 'needPartner'; part: GiantPart; id: string }
  | { e: 'damage'; part: GiantPart; id: string; amount: number }
  | { e: 'blocked'; part: GiantPart; id: string }
  | { e: 'phase'; index: number }
  | { e: 'focus'; id: string }
  | { e: 'defeated' }
  | { e: 'reset' };

export interface BrainSnapshot {
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  phase: number;
  mode: BrainMode;
  modeLeft: number; // segundos que quedan del modo actual (0 si no tiene fin fijo)
  attack: AttackKind | null;
  shapes: Shape[];
  shields: [boolean, boolean]; // true = escudo entero (izquierdo, derecho)
  coreOpen: boolean;
  backOpen: boolean;
  target: string | null;
  focusLeft: number;
}
