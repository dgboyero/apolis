import { Dim, MAIN_BOUNDS, type ChunkGen } from './ChunkGen';
import { OverworldGen } from './Overworld';
import { StructurePlacer } from './Structures';
import { WorldDimensions } from '../../dims/WorldDimensions';

// Une los generadores de v0.9: mundo principal con biomas y estructuras, portales fijos y dimensiones.
export class WorldGens {
  readonly placer: StructurePlacer;
  readonly overworld: OverworldGen;
  readonly dims: WorldDimensions;

  constructor(readonly seed: number) {
    const base = new OverworldGen(seed);
    this.placer = new StructurePlacer(seed, (x, z) => base.sample(x, z), MAIN_BOUNDS);
    this.overworld = new OverworldGen(seed, this.placer);
    this.dims = new WorldDimensions(seed, this.overworld, { x: 128, z: 128 });
  }

  gen(d: Dim): ChunkGen {
    return this.dims.gens(d);
  }
}

let current: WorldGens | null = null;

// Fábrica para World: crea (o reutiliza) los generadores de esa semilla.
export function gensFor(seed: number): (d: Dim) => ChunkGen {
  if (!current || current.seed !== seed) current = new WorldGens(seed);
  const g = current;
  return (d) => g.gen(d);
}

export function currentGens(seed: number): WorldGens {
  if (!current || current.seed !== seed) current = new WorldGens(seed);
  return current;
}
