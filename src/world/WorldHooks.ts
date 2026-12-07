import type { Placement } from './gen/ChunkGen';
import { Dim, dimAt } from './gen/ChunkGen';
import type { WorldGens } from './gen/WorldGens';

// Puntos de enganche de v0.9 para los minijuegos (aventuras, luchas): avisan al entrar en una
// estructura del mundo (castillo, pirámide, templo, barco, mazmorra...) o al llegar a una dimensión.
// Escuchar: WorldHooks.onEnterStructure(fn), onEnterDimension(fn), o el evento 'apolis-structure' de window.
export interface StructureEnter {
  placement: Placement;
  dim: Dim;
}

type StructureFn = (e: StructureEnter) => void;
type DimFn = (dim: Dim, previous: Dim) => void;

export class WorldHooks {
  private structureFns: StructureFn[] = [];
  private dimFns: DimFn[] = [];
  private inside: string | null = null;
  private dim: Dim = Dim.Main;
  private timer = 0;

  constructor(private readonly gens: () => WorldGens) {}

  onEnterStructure(fn: StructureFn): void {
    this.structureFns.push(fn);
  }

  onEnterDimension(fn: DimFn): void {
    this.dimFns.push(fn);
  }

  // Estructura en la que está ahora el jugador (o null).
  get current(): string | null {
    return this.inside;
  }

  // Barato: se comprueba dos veces por segundo y solo las colocaciones cercanas.
  update(dt: number, pos: { x: number; y: number; z: number }): void {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.5;
    const d = dimAt(pos.x);
    if (d !== this.dim) {
      const prev = this.dim;
      this.dim = d;
      for (const fn of this.dimFns) fn(d, prev);
    }
    let found: Placement | null = null;
    if (d === Dim.Main) {
      const x = Math.floor(pos.x), z = Math.floor(pos.z);
      for (const p of this.gens().placer.placementsIn(x - 1, z - 1, x + 1, z + 1)) {
        if (x >= p.x && x < p.x + p.sx && z >= p.z && z < p.z + p.sz && pos.y >= p.y - 2 && pos.y < p.y + p.sy + 2) {
          found = p;
          break;
        }
      }
    }
    const id = found?.id ?? null;
    if (id === this.inside) return;
    this.inside = id;
    if (!found) return;
    const e: StructureEnter = { placement: found, dim: d };
    for (const fn of this.structureFns) fn(e);
    window.dispatchEvent(new CustomEvent('apolis-structure', { detail: e }));
  }
}
