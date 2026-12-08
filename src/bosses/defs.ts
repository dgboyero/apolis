import { Dim } from '../world/gen/ChunkGen';
import type { GiantDef, GiantId, PhaseDef } from './types';

// Datos de cada gigante: fases, colores del modelo, dónde vive y premios.
export interface GiantLook {
  body: number; // color principal de los bloques
  dark: number; // piernas y brazos
  accent: number; // grietas, glaseado, escarcha
  glow: number; // núcleo, ojos y puntos débiles
  shield: number; // escudos de las rodillas
  rain: number; // lo que cae del cielo en la lluvia
}

export interface GiantInfo {
  def: GiantDef;
  dim: Dim;
  look: GiantLook;
  cape: number; // color de la capa única
  scale: number; // tamaño del modelo (1 = unos 9 bloques de alto)
}

const p = (until: number, attacks: PhaseDef['attacks'], extra: Partial<PhaseDef>): PhaseDef => ({
  until, attacks, attacksBeforeRest: 2, warn: 2, rest: 6, speed: 1.5, shields: true, distract: false, ...extra,
});

export const GIANTS: Record<GiantId, GiantInfo> = {
  fire: {
    dim: Dim.Fire, scale: 1,
    look: { body: 0x4a3a36, dark: 0x2e2522, accent: 0xff6a1a, glow: 0xffd23f, shield: 0xff8c42, rain: 0xff5a1f },
    cape: 0xe8481c,
    def: { id: 'fire', hpBase: 75, arenaRadius: 14, phases: [
      p(0.66, ['slam', 'rain'], {}),
      p(0.33, ['slam', 'sweep', 'rain'], { warn: 1.8, speed: 1.8 }),
      p(0, ['charge', 'rain', 'wave'], { warn: 1.7, distract: true, attacksBeforeRest: 3 }),
    ] },
  },
  ice: {
    dim: Dim.Ice, scale: 1,
    look: { body: 0xbfe6ff, dark: 0x7fb3d9, accent: 0xffffff, glow: 0x4dd8ff, shield: 0x9be7ff, rain: 0xf2fbff },
    cape: 0x8fd3ff,
    def: { id: 'ice', hpBase: 75, arenaRadius: 14, phases: [
      p(0.66, ['sweep', 'slam'], { shields: false, distract: true }),
      p(0.33, ['rain', 'sweep'], { warn: 1.8 }),
      p(0, ['wave', 'charge', 'rain'], { warn: 1.7, distract: true, attacksBeforeRest: 3 }),
    ] },
  },
  sky: {
    dim: Dim.Sky, scale: 0.95,
    look: { body: 0xe9eef7, dark: 0xa9b8d6, accent: 0x8ecae6, glow: 0xffe066, shield: 0xb388ff, rain: 0xffffff },
    cape: 0x7aa7ff,
    def: { id: 'sky', hpBase: 70, arenaRadius: 13, phases: [
      p(0.66, ['rain', 'slam'], {}),
      p(0.33, ['wave', 'rain'], { warn: 1.9, distract: true, shields: false }),
      p(0, ['charge', 'wave', 'rain'], { warn: 1.7, attacksBeforeRest: 3 }),
    ] },
  },
  sweet: {
    dim: Dim.Sweet, scale: 1,
    look: { body: 0xb5713a, dark: 0x8a5228, accent: 0xffffff, glow: 0xff5ca8, shield: 0xff8fb8, rain: 0xff4d6d },
    cape: 0xff7eb6,
    def: { id: 'sweet', hpBase: 75, arenaRadius: 14, phases: [
      p(0.66, ['rain', 'sweep'], {}),
      p(0.33, ['slam', 'rain', 'charge'], { warn: 1.8, speed: 1.8 }),
      p(0, ['wave', 'rain', 'sweep'], { warn: 1.7, distract: true, attacksBeforeRest: 3 }),
    ] },
  },
  shadow: {
    dim: Dim.Shadow, scale: 1,
    look: { body: 0x4b3b6b, dark: 0x2f2547, accent: 0xff9f1c, glow: 0xffd166, shield: 0xc77dff, rain: 0xff8c1a },
    cape: 0x7b2cbf,
    def: { id: 'shadow', hpBase: 75, arenaRadius: 14, phases: [
      p(0.66, ['sweep', 'slam'], {}),
      p(0.33, ['charge', 'rain'], { warn: 1.8, distract: true, shields: false }),
      p(0, ['wave', 'charge', 'rain'], { warn: 1.7, attacksBeforeRest: 3 }),
    ] },
  },
  moon: {
    dim: Dim.Main, scale: 1.1,
    look: { body: 0xc9d1e3, dark: 0x8d97b3, accent: 0x6c7799, glow: 0xb8f2ff, shield: 0xe0e6ff, rain: 0xdfe8ff },
    cape: 0x2b3a6b,
    def: { id: 'moon', hpBase: 80, arenaRadius: 15, phases: [
      p(0.5, ['slam', 'rain', 'wave'], {}),
      p(0, ['charge', 'wave', 'rain', 'sweep'], { warn: 1.7, distract: true, attacksBeforeRest: 3 }),
    ] },
  },
};

// Luna llena: una noche de cada cuatro días de juego.
export const isFullMoonDay = (day: number): boolean => day % 4 === 3;

// Premios: monedas la primera vez y las siguientes.
export const COINS_FIRST = 60;
export const COINS_AGAIN = 25;

export const capeId = (id: GiantId): string => `cape_giant_${id}`;
export const trophyId = (id: GiantId): string => `trophy_giant_${id}`;
