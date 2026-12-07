// Mallado de un trozo de 16x16 sin Three.js: lo usan el hilo principal (respaldo y ediciones)
// y el Web Worker (MeshWorker.ts). Solo trabaja con arrays tipados para ir rápido y poder
// pasar el resultado entre hilos sin copiarlo.
import { SIZE_X, SIZE_Z, HEIGHT } from './World';
import { Block } from './blocks';

export const CHUNK = 16;
export const CX = Math.ceil(SIZE_X / CHUNK);
export const CZ = Math.ceil(SIZE_Z / CHUNK);

// Bloques del trozo con un borde de 1 bloque alrededor (y una capa extra abajo y arriba).
const PX = CHUNK + 2;
const PZ = CHUNK + 2;
const PY = HEIGHT + 2;
const SLAB = PX * PZ;
export const PADDED_SIZE = SLAB * PY;

const WATER = Block.Water;
const STONE = Block.Stone; // lo que hay bajo el mundo

// Datos por tipo de bloque que necesita el mallador. Se calculan una vez en el hilo principal.
export interface MeshTables {
  opaque: Uint8Array; // 1 si tapa las caras vecinas
  skip: Uint8Array; // 1 si no se dibuja aquí (aire y cultivos)
  color: Float32Array; // r, g, b por bloque
  tile: Float32Array; // por bloque y tipo de cara (arriba, abajo, lado): u0, v0, u1, v1
  hasTile: Uint8Array; // por bloque y tipo de cara: 1 si lleva casilla del atlas
}

export interface MeshArrays {
  pos: Float32Array;
  nor: Float32Array;
  col: Float32Array;
  uv: Float32Array;
  idx: Uint16Array | Uint32Array;
}

export interface ChunkResult {
  solid: MeshArrays | null;
  water: MeshArrays | null;
}

interface Face {
  n: [number, number, number];
  c: number[][];
  shade: number;
  kind: 0 | 1 | 2; // 0 arriba, 1 abajo, 2 lado
  uv: Array<[number, number]>;
  ao: number[][][];
}

// Caras del cubo: normal, 4 esquinas y sombreado fijo (arriba claro, abajo oscuro).
const RAW: Array<{ n: [number, number, number]; c: number[][]; shade: number }> = [
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.8 },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.8 },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1 },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.5 },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.7 },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.7 },
];

const off = (d: number[]) => d[0] + d[2] * PX + d[1] * SLAB;

const FACES = RAW.map((f) => {
  const axis = f.n[0] !== 0 ? 0 : f.n[1] !== 0 ? 1 : 2;
  const [ta, tb] = axis === 0 ? [2, 1] : axis === 1 ? [0, 2] : [0, 1];
  const kind: 0 | 1 | 2 = axis !== 1 ? 2 : f.n[1] > 0 ? 0 : 1;
  const uv = f.c.map((c) => [c[ta], c[tb]] as [number, number]);
  const ao = f.c.map((c) => {
    const da = c[ta] === 1 ? 1 : -1, db = c[tb] === 1 ? 1 : -1;
    const s1 = [...f.n], s2 = [...f.n], d = [...f.n];
    s1[ta] += da;
    s2[tb] += db;
    d[ta] += da;
    d[tb] += db;
    return [s1, s2, d];
  });
  const face: Face = { ...f, kind, uv, ao };
  // Desplazamientos ya calculados dentro del volumen con borde.
  return { ...face, nOff: off(f.n), aoOff: ao.map((a) => a.map(off)) };
});

// Brillo según cuántas vecinas tapan la esquina (0 = muy tapada).
const AO_LEVEL = [0.55, 0.72, 0.86, 1];

// Copia los bloques del trozo i (más el borde) desde el array del mundo.
export function copyChunk(data: Uint8Array, i: number, out = new Uint8Array(PADDED_SIZE)): Uint8Array {
  const x0 = (i % CX) * CHUNK, z0 = Math.floor(i / CX) * CHUNK;
  out.fill(0);
  // Capa de debajo del mundo: piedra (como World.get con y < 0).
  out.fill(STONE, 0, SLAB);
  const xa = Math.max(0, x0 - 1), xb = Math.min(SIZE_X, x0 + CHUNK + 1);
  for (let y = 0; y < HEIGHT; y++)
    for (let pz = 0; pz < PZ; pz++) {
      const z = z0 - 1 + pz;
      if (z < 0 || z >= SIZE_Z) continue;
      const src = z * SIZE_X + y * SIZE_X * SIZE_Z;
      out.set(data.subarray(src + xa, src + xb), (y + 1) * SLAB + pz * PX + (xa - (x0 - 1)));
    }
  return out;
}

// Búfer que crece al doble cuando se llena.
class Grow {
  a = new Float32Array(4096);
  n = 0;
  reserve(k: number): void {
    if (this.n + k <= this.a.length) return;
    let len = this.a.length * 2;
    while (len < this.n + k) len *= 2;
    const b = new Float32Array(len);
    b.set(this.a.subarray(0, this.n));
    this.a = b;
  }
}

class Buf {
  pos = new Grow();
  nor = new Grow();
  col = new Grow();
  uv = new Grow();
  idx = new Uint32Array(4096);
  ni = 0;
  verts = 0;
  reset(): void {
    this.pos.n = this.nor.n = this.col.n = this.uv.n = 0;
    this.ni = 0;
    this.verts = 0;
  }
  quad(): void {
    this.pos.reserve(12);
    this.nor.reserve(12);
    this.col.reserve(12);
    this.uv.reserve(8);
    if (this.ni + 6 > this.idx.length) {
      const b = new Uint32Array(this.idx.length * 2);
      b.set(this.idx);
      this.idx = b;
    }
  }
  take(): MeshArrays | null {
    if (this.ni === 0) return null;
    const idx = this.verts > 65535 ? this.idx.slice(0, this.ni) : Uint16Array.from(this.idx.subarray(0, this.ni));
    return {
      pos: this.pos.a.slice(0, this.pos.n),
      nor: this.nor.a.slice(0, this.nor.n),
      col: this.col.a.slice(0, this.col.n),
      uv: this.uv.a.slice(0, this.uv.n),
      idx,
    };
  }
}

const solidBuf = new Buf();
const waterBuf = new Buf();
const bright = [1, 1, 1, 1];

// Malla el trozo i a partir de sus bloques con borde (copyChunk).
export function meshChunk(vox: Uint8Array, i: number, t: MeshTables): ChunkResult {
  const x0 = (i % CX) * CHUNK, z0 = Math.floor(i / CX) * CHUNK;
  const xEnd = Math.min(CHUNK, SIZE_X - x0), zEnd = Math.min(CHUNK, SIZE_Z - z0);
  const { opaque, skip, color, tile, hasTile } = t;
  solidBuf.reset();
  waterBuf.reset();
  for (let ly = 0; ly < HEIGHT; ly++)
    for (let lz = 0; lz < zEnd; lz++)
      for (let lx = 0; lx < xEnd; lx++) {
        const p = lx + 1 + (lz + 1) * PX + (ly + 1) * SLAB;
        const b = vox[p];
        if (skip[b]) continue;
        const x = x0 + lx, y = ly, z = z0 + lz;
        const isWater = b === WATER;
        const out = isWater ? waterBuf : solidBuf;
        // Variación de tono por bloque para que no se vea plano.
        const v = 0.9 + ((((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 255) / 255) * 0.15;
        for (const f of FACES) {
          if (y + f.n[1] < 0) continue;
          const n = vox[p + f.nOff];
          if (isWater ? n !== 0 : opaque[n]) continue;
          out.quad();
          const start = out.verts;
          const k = f.shade * v;
          const tk = (b * 3 + f.kind) * 4;
          const textured = hasTile[b * 3 + f.kind] === 1;
          // Oclusión ambiental: 3 vecinas por esquina (el agua no la lleva).
          for (let c = 0; c < 4; c++) {
            if (isWater) {
              bright[c] = 1;
              continue;
            }
            const ao = f.aoOff[c];
            const a = opaque[vox[p + ao[0]]], e = opaque[vox[p + ao[1]]];
            const level = a && e ? 0 : 3 - a - e - opaque[vox[p + ao[2]]];
            bright[c] = AO_LEVEL[level];
          }
          const pos = out.pos, nor = out.nor, col = out.col, uv = out.uv;
          for (let c = 0; c < 4; c++) {
            const cc = f.c[c];
            pos.a[pos.n++] = x + cc[0];
            pos.a[pos.n++] = y + cc[1] - (isWater && cc[1] === 1 ? 0.1 : 0);
            pos.a[pos.n++] = z + cc[2];
            nor.a[nor.n++] = f.n[0];
            nor.a[nor.n++] = f.n[1];
            nor.a[nor.n++] = f.n[2];
            const kk = k * bright[c];
            if (isWater) {
              // Coordenadas de mundo para que la textura del agua sea continua.
              if (f.kind === 2) {
                uv.a[uv.n++] = f.n[0] !== 0 ? z + cc[2] : x + cc[0];
                uv.a[uv.n++] = y + cc[1];
              } else {
                uv.a[uv.n++] = x + cc[0];
                uv.a[uv.n++] = z + cc[2];
              }
              col.a[col.n++] = kk;
              col.a[col.n++] = kk;
              col.a[col.n++] = kk;
            } else if (textured) {
              const [u, vv] = f.uv[c];
              uv.a[uv.n++] = tile[tk] + (tile[tk + 2] - tile[tk]) * u;
              uv.a[uv.n++] = tile[tk + 1] + (tile[tk + 3] - tile[tk + 1]) * vv;
              col.a[col.n++] = kk;
              col.a[col.n++] = kk;
              col.a[col.n++] = kk;
            } else {
              // Bloque sin textura: casilla blanca del atlas y color plano de BLOCKS.
              uv.a[uv.n++] = 1 / 256;
              uv.a[uv.n++] = 1 - 1 / 256;
              col.a[col.n++] = color[b * 3] * kk;
              col.a[col.n++] = color[b * 3 + 1] * kk;
              col.a[col.n++] = color[b * 3 + 2] * kk;
            }
          }
          out.verts += 4;
          const ix = out.idx;
          // Diagonal elegida según la oclusión para que la sombra no salga torcida.
          if (bright[0] + bright[2] >= bright[1] + bright[3]) {
            ix[out.ni++] = start; ix[out.ni++] = start + 1; ix[out.ni++] = start + 2;
            ix[out.ni++] = start; ix[out.ni++] = start + 2; ix[out.ni++] = start + 3;
          } else {
            ix[out.ni++] = start + 1; ix[out.ni++] = start + 2; ix[out.ni++] = start + 3;
            ix[out.ni++] = start + 1; ix[out.ni++] = start + 3; ix[out.ni++] = start;
          }
        }
      }
  return { solid: solidBuf.take(), water: waterBuf.take() };
}
