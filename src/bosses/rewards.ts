import { GIANT_TEXTS } from './texts';
import { GIANT_IDS, type GiantId } from './types';

// Premios de los gigantes y del museo para el catálogo de diversión: capas únicas, trofeos para la casa y pegatinas.
// Solo datos (sin importar src/fun/ para no hacer un círculo).
const CAPE_COLORS: Record<GiantId, number> = {
  fire: 0xe8481c, ice: 0x8fd3ff, sky: 0x7aa7ff, sweet: 0xff7eb6, shadow: 0x7b2cbf, moon: 0x2b3a6b,
};

export const GIANT_CAPES = GIANT_IDS.map((id) => ({
  id: `cape_giant_${id}`, name: GIANT_TEXTS[id].cape, emoji: GIANT_TEXTS[id].emoji, price: 0, star: true, giant: true, color: CAPE_COLORS[id],
}));

export const GIANT_TROPHIES = GIANT_IDS.map((id) => ({
  id: `trophy_giant_${id}`, name: GIANT_TEXTS[id].trophy, emoji: '🏆', price: 0, star: true, giant: true,
}));

export const EXTRA_STICKERS = [
  ...GIANT_IDS.map((id) => ({
    id: `giant_${id}`, emoji: GIANT_TEXTS[id].emoji, name: GIANT_TEXTS[id].sticker, how: `Vence a ${GIANT_TEXTS[id].name}`, event: `giant_${id}`, group: 'Gigantes',
  })),
  { id: 'giant_team', emoji: '🤜', name: 'Golpe en equipo', how: 'Vence a un gigante con otro jugador', event: 'giantTeam', group: 'Gigantes' },
  { id: 'museum_1', emoji: '🏛️', name: 'Amigo del museo', how: 'Dona una pieza al museo', event: 'museumDonate', group: 'Museo' },
  { id: 'museum_10', emoji: '🔎', name: 'Coleccionista', how: 'Dona 10 piezas al museo', event: 'museumDonate', need: 10, group: 'Museo' },
  { id: 'fossil_1', emoji: '🦴', name: 'Paleontólogo', how: 'Encuentra un fósil cavando', event: 'fossil', group: 'Museo' },
  { id: 'museum_room', emoji: '🥇', name: 'Sala completa', how: 'Completa una sala del museo', event: 'museumRoom', group: 'Museo' },
];

type Add = (color: number, x: number, y: number, z: number, w: number, h: number, d: number, glow?: boolean) => void;

// Trofeo para la casa: peana dorada con un gigante en miniatura del color de cada uno.
export function giantTrophyModel(id: string, add: Add): boolean {
  const m = /^trophy_giant_(\w+)$/.exec(id);
  if (!m || !(GIANT_IDS as readonly string[]).includes(m[1])) return false;
  const g = m[1] as GiantId;
  const [body, glow] = ({
    fire: [0x4a3a36, 0xff6a1a], ice: [0xbfe6ff, 0x4dd8ff], sky: [0xe9eef7, 0xffe066],
    sweet: [0xb5713a, 0xff5ca8], shadow: [0xf57c00, 0xffd166], moon: [0xc9d1e3, 0xb8f2ff],
  } as const)[g];
  add(0x6b4226, 0, 0, 0, 0.7, 0.15, 0.7);
  add(0xffc800, 0, 0.15, 0, 0.6, 0.08, 0.6, true);
  add(body, -0.1, 0.23, 0, 0.12, 0.25, 0.14);
  add(body, 0.1, 0.23, 0, 0.12, 0.25, 0.14);
  add(body, 0, 0.48, 0, 0.36, 0.28, 0.22);
  add(glow, 0, 0.52, -0.115, 0.1, 0.1, 0.02, true);
  add(body, -0.24, 0.44, 0, 0.1, 0.3, 0.1);
  add(body, 0.24, 0.44, 0, 0.1, 0.3, 0.1);
  add(body, 0, 0.84, 0, 0.22, 0.2, 0.2);
  add(glow, -0.05, 0.86, -0.105, 0.05, 0.04, 0.01, true);
  add(glow, 0.05, 0.86, -0.105, 0.05, 0.04, 0.01, true);
  return true;
}
