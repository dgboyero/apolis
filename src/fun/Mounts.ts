import type { PetKind } from './FunState';

// Monturas: cada mascota se puede montar desde el nivel 2 y gana habilidades al subir de nivel.
// El nivel 2 se consigue en la primera sesión (las 3 manzanas del regalo ya lo dan).
export const RIDE_LEVEL = 2;

export type SkillId = 'ride' | 'run' | 'jump' | 'double' | 'glide' | 'fly' | 'sniff' | 'dig' | 'climb' | 'swim' | 'fire';

export interface Skill {
  level: number;
  id: SkillId;
  icon: string;
  name: string;
  text: string;
}

const RIDE: Skill = { level: RIDE_LEVEL, id: 'ride', icon: '🏇', name: 'Montar', text: 'Ya puedes montarlo con el botón Montar. Corre más que tú.' };
const JUMP = (level: number): Skill => ({ level, id: 'jump', icon: '⤒', name: 'Salto alto', text: 'Salta el doble de alto.' });
const DOUBLE = (level: number): Skill => ({ level, id: 'double', icon: '✨', name: 'Doble salto', text: 'En el aire, pulsa saltar otra vez.' });
const RUN = (level: number): Skill => ({ level, id: 'run', icon: '💨', name: 'Supercarrera', text: 'Corre todavía más rápido.' });
const GLIDE = (level: number): Skill => ({ level, id: 'glide', icon: '🪂', name: 'Planear', text: 'Mantén saltar al caer y bajas despacito.' });
const FLY = (level: number): Skill => ({ level, id: 'fly', icon: '🕊️', name: 'Volar', text: 'Vuela con los botones Subir y Bajar.' });

export const SKILLS: Record<PetKind, Skill[]> = {
  dog: [
    RIDE, JUMP(3),
    { level: 4, id: 'sniff', icon: '👃', name: 'Olfato montado', text: 'Huele cofres, minerales y estrellas aunque vayas encima.' },
    DOUBLE(5),
    { level: 6, id: 'dig', icon: '🕳️', name: 'Excavar', text: 'Botón Excavar: cava tierra, arena y nieve delante.' },
    RUN(7), GLIDE(8), FLY(10),
  ],
  cat: [
    RIDE, JUMP(2),
    { level: 3, id: 'climb', icon: '🧗', name: 'Trepar', text: 'Contra una pared, sigue andando y trepa.' },
    DOUBLE(4), RUN(6), GLIDE(7), FLY(10),
  ],
  horse: [
    RIDE, JUMP(3),
    { level: 4, id: 'swim', icon: '🌊', name: 'Nadar rápido', text: 'En el agua nada deprisa y sube con saltar.' },
    RUN(5), DOUBLE(6), GLIDE(8), FLY(10),
  ],
  dragon: [
    { ...FLY(RIDE_LEVEL), text: 'Ya puedes montarlo y volar con los botones Subir y Bajar.' },
    JUMP(3), RUN(4),
    { level: 5, id: 'fire', icon: '🔥', name: 'Aliento de fuego', text: 'Botón Fuego: quema hojas, cactus y nieve, y derrite el hielo.' },
    DOUBLE(6),
  ],
};

export function hasSkill(kind: PetKind, level: number, id: SkillId): boolean {
  if (id === 'ride') return level >= RIDE_LEVEL;
  return SKILLS[kind].some((s) => s.id === id && s.level <= level);
}

export function skillsAt(kind: PetKind, level: number): Skill[] {
  return SKILLS[kind].filter((s) => s.level === level);
}

export function nextSkill(kind: PetKind, level: number): Skill | null {
  return SKILLS[kind].find((s) => s.level > level) ?? null;
}

// Lo que cambia en la física del jugador al ir montado.
export interface RideStats {
  speed: number;
  jump: number;
  airJumps: number;
  glide: boolean;
  fly: boolean;
  climb: boolean;
  swim: boolean;
}

export function rideStats(kind: PetKind, level: number): RideStats {
  const has = (id: SkillId) => hasSkill(kind, level, id);
  const base = kind === 'horse' ? 1.8 : kind === 'cat' ? 1.4 : 1.5;
  return {
    speed: base * (has('run') ? 1.35 : 1) * (1 + (level - RIDE_LEVEL) * 0.02),
    jump: has('jump') ? 1.45 : 1.1,
    airJumps: has('double') ? 1 : 0,
    glide: has('glide'),
    fly: has('fly'),
    climb: has('climb'),
    swim: has('swim'),
  };
}
