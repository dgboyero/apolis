import { Block } from '../blocks';
import { Biome, CHUNK, WORLD_HEIGHT, chunkIndex, type ChunkGen, type ColumnSample, type Dim } from './ChunkGen';

// Generador de una zona de región (Mi barrio y su parque). Los datos llegan en un paquete privado
// (columnas: altura, bloque de arriba, edificio, fachada, tejado y adorno, más plantillas de bloques).
// Sin paquete no hay zona: los límites de la dimensión miden cero y nunca se llama a generateChunk.

export interface RegionTemplate {
  name: string;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  vox: Uint8Array; // ya traducido a Block, índice x + z * sx + y * sx * sz
}

export interface RegionPortal {
  x: number;
  y: number;
  z: number;
  axis: 'x';
  to: number; // 0 mundo principal, 1 barrio, 2 parque
  label: string;
}

export interface RegionZone {
  key: string;
  dim: Dim;
  name: string;
  w: number;
  h: number;
  x0: number; // esquina en coordenadas de mundo
  z0: number;
  H: Uint8Array;
  T: Uint8Array;
  B: Uint8Array;
  M: Uint8Array;
  R: Uint8Array;
  D: Uint8Array;
  templates: RegionTemplate[];
  portals: RegionPortal[];
  labels: Array<{ x: number; z: number; text: string }>;
  stars: Array<{ x: number; y: number; z: number }>;
  mission: { title: string; reward: number; steps: Array<{ x: number; z: number; r: number; label: string }> } | null;
  arrival: { x: number; z: number };
  route: Array<[number, number]> | null;
}

const TOP = WORLD_HEIGHT - 1;

export class RegionGen implements ChunkGen {
  constructor(readonly zone: RegionZone) {}

  sample(x: number, z: number): ColumnSample {
    const zn = this.zone;
    const lx = x - zn.x0, lz = z - zn.z0;
    if (lx < 0 || lz < 0 || lx >= zn.w || lz >= zn.h) return { h: 0, biome: Biome.Meadow, top: Block.Air };
    const i = lz * zn.w + lx;
    const b = zn.B[i];
    return { h: zn.H[i] + b + (b ? zn.R[i] : 0), biome: Biome.Meadow, top: b ? (zn.R[i] ? Block.RoofTile : Block.RoofSlate) : zn.T[i] as Block };
  }

  generateChunk(cx: number, cz: number, out: Uint8Array): void {
    const zn = this.zone;
    const bx = cx * CHUNK - zn.x0, bz = cz * CHUNK - zn.z0;
    const put = (lx: number, y: number, lz: number, b: Block) => {
      if (lx < 0 || lz < 0 || lx >= CHUNK || lz >= CHUNK || y < 0 || y > TOP) return;
      out[chunkIndex(lx, y, lz)] = b;
    };
    for (let lz = 0; lz < CHUNK; lz++) {
      for (let lx = 0; lx < CHUNK; lx++) {
        const x = bx + lx, z = bz + lz;
        if (x < 0 || z < 0 || x >= zn.w || z >= zn.h) continue;
        this.column(x, z, lx, lz, put);
      }
    }
    // Adornos que cruzan bordes (copas de árbol): margen de 2 columnas.
    for (let lz = -2; lz < CHUNK + 2; lz++) {
      for (let lx = -2; lx < CHUNK + 2; lx++) {
        const x = bx + lx, z = bz + lz;
        if (x < 0 || z < 0 || x >= zn.w || z >= zn.h) continue;
        const d = zn.D[z * zn.w + x];
        if (d) this.decor(d, zn.H[z * zn.w + x], lx, lz, put);
      }
    }
    for (const t of zn.templates) {
      if (t.x + t.sx <= bx || t.z + t.sz <= bz || t.x >= bx + CHUNK || t.z >= bz + CHUNK) continue;
      for (let y = 0; y < t.sy; y++) {
        for (let z = Math.max(0, bz - t.z); z < Math.min(t.sz, bz + CHUNK - t.z); z++) {
          for (let x = Math.max(0, bx - t.x); x < Math.min(t.sx, bx + CHUNK - t.x); x++) {
            const b = t.vox[x + z * t.sx + y * t.sx * t.sz];
            if (b) put(t.x + x - bx, t.y + y, t.z + z - bz, b as Block);
          }
        }
      }
    }
    for (const p of zn.portals) {
      if (p.x + 4 <= bx || p.x >= bx + CHUNK || p.z < bz || p.z >= bz + CHUNK) continue;
      for (let v = 0; v < 5; v++) {
        for (let u = 0; u < 4; u++) {
          const rim = v === 0 || v === 4 || u === 0 || u === 3;
          put(p.x + u - bx, p.y - 1 + v, p.z - bz, rim ? Block.Gold : Block.PortalHome);
        }
      }
    }
  }

  private column(x: number, z: number, lx: number, lz: number, put: (lx: number, y: number, lz: number, b: Block) => void): void {
    const zn = this.zone;
    const i = z * zn.w + x;
    const h = zn.H[i];
    const top = zn.T[i] as Block;
    if (top === Block.Water) {
      for (let y = 0; y < h; y++) put(lx, y, lz, y >= h - 2 ? Block.Water : y === h - 3 ? Block.Sand : y < h - 6 ? Block.Stone : Block.Dirt);
    } else {
      for (let y = 0; y < h; y++) put(lx, y, lz, y === h - 1 ? top : y < h - 4 ? Block.Stone : Block.Dirt);
    }
    const b = zn.B[i];
    if (!b) return;
    const wall = zn.M[i] as Block;
    const r = zn.R[i];
    const edge = (n: number, ok: boolean) => !ok || zn.B[n] === 0;
    const perimeter = edge(i - 1, x > 0) || edge(i + 1, x < zn.w - 1) || edge(i - zn.w, z > 0) || edge(i + zn.w, z < zn.h - 1);
    const window = perimeter && ((x + z) & 1) === 0;
    if (r > 0) {
      for (let dy = 0; dy < b; dy++) put(lx, h + dy, lz, window && dy % 2 === 1 ? Block.Glass : wall);
      for (let dy = 0; dy < r; dy++) put(lx, h + b + dy, lz, Block.RoofTile);
    } else if (perimeter) {
      for (let dy = 0; dy <= b; dy++) put(lx, h + dy, lz, window && dy % 2 === 1 && dy < b ? Block.Glass : wall);
    } else {
      for (let dy = 0; dy < b - 1; dy++) put(lx, h + dy, lz, wall);
      put(lx, h + b - 1, lz, Block.RoofSlate);
    }
  }

  // 1 árbol, 2 pino, 3 banco, 4 señal, 7 seto, 8 matorral.
  private decor(d: number, h: number, lx: number, lz: number, put: (lx: number, y: number, lz: number, b: Block) => void): void {
    if (d === 1) {
      for (let y = 0; y < 3; y++) put(lx, h + y, lz, Block.Wood);
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const m = Math.abs(dx) + Math.abs(dz);
          if (m <= 2) put(lx + dx, h + 3, lz + dz, Block.Leaves);
          if (m <= 1) put(lx + dx, h + 4, lz + dz, Block.Leaves);
          if (m <= 2 && m > 0 && Math.abs(dx) < 2 && Math.abs(dz) < 2) put(lx + dx, h + 2, lz + dz, Block.Leaves);
        }
      }
      put(lx, h + 5, lz, Block.Leaves);
    } else if (d === 2) {
      for (let y = 0; y < 2; y++) put(lx, h + y, lz, Block.DarkWood);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        put(lx + dx, h + 2, lz + dz, Block.PineLeaves);
        if (Math.abs(dx) + Math.abs(dz) <= 1) put(lx + dx, h + 3, lz + dz, Block.PineLeaves);
      }
      put(lx, h + 4, lz, Block.PineLeaves);
      put(lx, h + 5, lz, Block.PineLeaves);
    } else if (d === 3) {
      put(lx, h, lz, Block.Planks);
    } else if (d === 4) {
      put(lx, h, lz, Block.Metal);
      put(lx, h + 1, lz, Block.Metal);
      put(lx, h + 2, lz, Block.SignBlue);
    } else if (d === 7) {
      put(lx, h, lz, Block.Leaves);
      put(lx, h + 1, lz, Block.Leaves);
    } else if (d === 8) {
      put(lx, h, lz, Block.Leaves);
    }
  }
}

// Registro de generadores de región por dimensión (los pone el cargador del paquete).
const registry = new Map<Dim, RegionGen>();
export function setRegionGen(dim: Dim, gen: RegionGen | null): void {
  if (gen) registry.set(dim, gen);
  else registry.delete(dim);
}
export function regionGen(dim: Dim): RegionGen | undefined {
  return registry.get(dim);
}

// Generador fijo por dimensión que delega en el paquete cargado (World lo guarda en caché).
const EMPTY: ColumnSample = { h: 0, biome: Biome.Meadow, top: Block.Air };
export function regionProxy(dim: Dim): ChunkGen {
  return {
    sample: (x, z) => registry.get(dim)?.sample(x, z) ?? EMPTY,
    generateChunk: (cx, cz, out) => registry.get(dim)?.generateChunk(cx, cz, out),
  };
}
