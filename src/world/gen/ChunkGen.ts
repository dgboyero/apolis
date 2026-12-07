import { Block } from '../blocks';

// Contrato v0.9 «Mundos». Todos los módulos de generación lo cumplen.
// El mundo es un único espacio de coordenadas dividido en bandas: el mundo principal alrededor
// del origen y cada dimensión lejos en el eje X. Así varios jugadores pueden estar en la misma
// dimensión o en distintas sin cambiar de objeto World, y cada banda se guarda aparte.

export const CHUNK = 16;
export const WORLD_HEIGHT = 64;
export const SEA_LEVEL = 12;

export enum Dim {
  Main = 0,
  Fire = 1,
  Ice = 2,
  Sky = 3,
  Sweet = 4,
  Shadow = 5,
  // Zonas privadas de la familia (paquete de región, solo con cuenta permitida). Sin paquete miden cero.
  Home = 6,
  Park = 7,
}

// Límites de las zonas de región: los pone el cargador al recibir el paquete (vacíos si no hay).
const regionBounds = new Map<Dim, DimBounds>();
export function setRegionBounds(d: Dim, b: DimBounds | null): void {
  if (b) regionBounds.set(d, b);
  else regionBounds.delete(d);
}
export const isRegionDim = (d: Dim): boolean => d === Dim.Home || d === Dim.Park;

export interface DimBounds {
  dim: Dim;
  // Límites en bloques, [x0, x1) y [z0, z1).
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

// Mundo principal: 1024 x 1024 centrado en el núcleo antiguo (0..255), que sigue igual.
export const MAIN_BOUNDS: DimBounds = { dim: Dim.Main, x0: -384, x1: 640, z0: -384, z1: 640 };
// Cada dimensión mide 512 x 512 y vive en su propia banda lejana.
export const DIM_SPACING = 8192;
export function dimBounds(d: Dim): DimBounds {
  if (d === Dim.Main) return MAIN_BOUNDS;
  if (isRegionDim(d)) return regionBounds.get(d) ?? { dim: d, x0: d * DIM_SPACING, x1: d * DIM_SPACING, z0: 0, z1: 0 };
  const cx = d * DIM_SPACING;
  return { dim: d, x0: cx - 256, x1: cx + 256, z0: -256, z1: 256 };
}
// Centro (punto de llegada aproximado) de cada dimensión.
export function dimCenter(d: Dim): { x: number; z: number } {
  if (d === Dim.Main) return { x: 128, z: 128 };
  return { x: d * DIM_SPACING, z: 0 };
}
export function dimAt(x: number): Dim {
  const d = Math.round(x / DIM_SPACING);
  return d >= 1 && d <= 7 ? (d as Dim) : Dim.Main;
}
export function inDimBounds(x: number, z: number): boolean {
  const b = dimBounds(dimAt(x));
  return x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1;
}

export enum Biome {
  Meadow = 0, // pradera
  Forest = 1,
  Desert = 2,
  Snow = 3,
  Jungle = 4,
  Islands = 5,
  Ocean = 6,
  Mountains = 7,
  Beach = 8,
  // Dimensiones (un bioma por dimensión, para cielo, niebla y mapa).
  Fire = 20,
  Ice = 21,
  Sky = 22,
  Sweet = 23,
  Shadow = 24,
}

export interface ColumnSample {
  h: number; // altura de la superficie (primer bloque de aire encima del suelo, 0 si no hay suelo)
  biome: Biome;
  top: Block; // bloque de la superficie, para el mapa
}

// Un trozo es 16 x WORLD_HEIGHT x 16. Índice local: lx + lz * 16 + y * 256.
export const chunkIndex = (lx: number, y: number, lz: number): number => lx + lz * CHUNK + y * CHUNK * CHUNK;
export const CHUNK_VOLUME = CHUNK * CHUNK * WORLD_HEIGHT;

// Generador de una dimensión: rellena trozos de forma determinista a partir de la semilla.
// Debe ser rápido (objetivo menos de 4 ms por trozo en móvil) y no depender del orden de generación:
// lo que cruza bordes (árboles, estructuras) se decide con hash de la posición, nunca con estado.
export interface ChunkGen {
  generateChunk(cx: number, cz: number, out: Uint8Array): void;
  // Barato, sin generar el trozo: para mapa, aparición y colocación de estructuras.
  sample(x: number, z: number): ColumnSample;
}

// Estructura colocada: plantilla y posición de su esquina mínima en el mundo.
export interface Placement {
  id: string; // único y estable, por ejemplo 'castle:3:-2'
  kind: string; // 'castle_small' | 'castle_big' | 'pyramid' | 'ice_castle' | 'jungle_temple' | 'pirate_ship' | 'village' | 'dungeon' | 'fire_fortress' ...
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  // Puntos de interés de la estructura en coordenadas de mundo.
  chests: Array<{ x: number; y: number; z: number; loot: string }>;
  spawns: Array<{ x: number; y: number; z: number; kind: 'monster' | 'boss' | 'helper' | 'villager' | 'trader' }>;
  label: string; // nombre para el mapa, en español
}

// Las estructuras se estampan trozo a trozo: cada trozo pide las colocaciones que lo tocan.
export interface StructureSource {
  placementsNear(cx: number, cz: number): Placement[];
  // Escribe en el trozo la parte de la plantilla que le toca.
  stamp(p: Placement, cx: number, cz: number, out: Uint8Array): void;
  // Todas las colocaciones de un rectángulo (para el mapa y las guías), sin generar nada.
  placementsIn(x0: number, z0: number, x1: number, z1: number): Placement[];
}
