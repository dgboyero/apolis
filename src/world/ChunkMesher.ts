import { Block } from './blocks';
import { CHUNK, WORLD_HEIGHT, chunkIndex } from './gen/ChunkGen';
import type { World } from './World';

export { CHUNK };

const WIDTH = CHUNK + 2;
const SLAB = WIDTH * WIDTH;
export const PADDED_SIZE = SLAB * (WORLD_HEIGHT + 2);

export interface MeshTables {
  opaque: Uint8Array;
  skip: Uint8Array;
  color: Float32Array;
  tile: Float32Array;
  hasTile: Uint8Array;
  // Tinte por bioma (v0.9.1): tintKind 1 hierba (solo la cara de arriba), 2 hojas. tint[(bioma * 2 + tipo - 1) * 3].
  tintKind: Uint8Array;
  tint: Float32Array;
}

export const TINT_BIOMES = 32;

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

type Vector = [number, number, number];

const RAW: Array<{ normal: Vector; corners: Vector[]; shade: number }> = [
  { normal: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.8 },
  { normal: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.8 },
  { normal: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1 },
  { normal: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.5 },
  { normal: [0, 0, 1], corners: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.7 },
  { normal: [0, 0, -1], corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.7 },
];

const offset = (v: Vector): number => v[0] + v[2] * WIDTH + v[1] * SLAB;
const FACES = RAW.map((face) => {
  const { normal, corners } = face;
  const axis = normal[0] !== 0 ? 0 : normal[1] !== 0 ? 1 : 2;
  const [a, b] = axis === 0 ? [2, 1] : axis === 1 ? [0, 2] : [0, 1];
  const kind = axis !== 1 ? 2 : normal[1] > 0 ? 0 : 1;
  const uv = corners.map((corner) => [corner[a], corner[b]]);
  const ao = corners.map((corner) => {
    const sideA = (corner[a] ? 1 : -1) * offsetAxis(a);
    const sideB = (corner[b] ? 1 : -1) * offsetAxis(b);
    const n = offset(normal);
    return [n + sideA, n + sideB, n + sideA + sideB];
  });
  return { ...face, kind, uv, ao, neighbor: offset(normal) };
});

function offsetAxis(axis: number): number {
  return axis === 0 ? 1 : axis === 1 ? SLAB : WIDTH;
}

const AO_LEVEL = [0.55, 0.72, 0.86, 1];

// El borde incluye las diagonales que necesita la oclusión ambiental.
export function copyChunk(world: World, cx: number, cz: number, out = new Uint8Array(PADDED_SIZE)): Uint8Array {
  out.fill(Block.Air);
  out.fill(Block.Stone, 0, SLAB);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const src = world.getLoadedChunk(cx + dx, cz + dz);
      if (!src) continue;
      const sx = dx < 0 ? CHUNK - 1 : 0;
      const sz = dz < 0 ? CHUNK - 1 : 0;
      const px = dx < 0 ? 0 : dx > 0 ? CHUNK + 1 : 1;
      const pz = dz < 0 ? 0 : dz > 0 ? CHUNK + 1 : 1;
      const width = dx === 0 ? CHUNK : 1;
      const depth = dz === 0 ? CHUNK : 1;
      for (let y = 0; y < WORLD_HEIGHT; y++) {
        for (let z = 0; z < depth; z++) {
          const from = chunkIndex(sx, y, sz + z);
          const to = (y + 1) * SLAB + (pz + z) * WIDTH + px;
          for (let x = 0; x < width; x++) out[to + x] = src[from + x];
        }
      }
    }
  }
  return out;
}

class Grow {
  a = new Float32Array(4096);
  n = 0;

  reserve(size: number): void {
    if (this.n + size <= this.a.length) return;
    const next = new Float32Array(Math.max(this.a.length * 2, this.n + size));
    next.set(this.a.subarray(0, this.n));
    this.a = next;
  }
}

class Buffer {
  readonly pos = new Grow();
  readonly nor = new Grow();
  readonly col = new Grow();
  readonly uv = new Grow();
  idx = new Uint32Array(4096);
  ni = 0;
  verts = 0;

  reset(): void {
    this.pos.n = this.nor.n = this.col.n = this.uv.n = 0;
    this.ni = this.verts = 0;
  }

  reserveQuad(): void {
    this.pos.reserve(12);
    this.nor.reserve(12);
    this.col.reserve(12);
    this.uv.reserve(8);
    if (this.ni + 6 <= this.idx.length) return;
    const next = new Uint32Array(this.idx.length * 2);
    next.set(this.idx);
    this.idx = next;
  }

  take(): MeshArrays | null {
    if (this.ni === 0) return null;
    const indices = this.idx.subarray(0, this.ni);
    return {
      pos: this.pos.a.slice(0, this.pos.n),
      nor: this.nor.a.slice(0, this.nor.n),
      col: this.col.a.slice(0, this.col.n),
      uv: this.uv.a.slice(0, this.uv.n),
      idx: this.verts <= 65536 ? Uint16Array.from(indices) : indices.slice(),
    };
  }
}

const solidBuffer = new Buffer();
const waterBuffer = new Buffer();
const brightness = new Float32Array(4);

// Las posiciones son locales y las UV del agua usan coordenadas de mundo.
export function meshChunk(vox: Uint8Array, cx: number, cz: number, tables: MeshTables, biomes?: Uint8Array): ChunkResult {
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const { opaque, skip, color, tile, hasTile, tintKind, tint } = tables;
  solidBuffer.reset();
  waterBuffer.reset();

  for (let y = 0; y < WORLD_HEIGHT; y++) {
    for (let z = 0; z < CHUNK; z++) {
      let p = (y + 1) * SLAB + (z + 1) * WIDTH + 1;
      for (let x = 0; x < CHUNK; x++, p++) {
        const block = vox[p];
        if (skip[block]) continue;
        const water = block === Block.Water;
        const out = water ? waterBuffer : solidBuffer;
        const wx = x0 + x, wz = z0 + z;
        const variation = 0.9 + ((((wx * 73856093) ^ (y * 19349663) ^ (wz * 83492791)) & 255) / 255) * 0.15;

        for (const face of FACES) {
          const { normal, corners, ao, kind } = face;
          if (y + normal[1] < 0) continue;
          const neighbor = vox[p + face.neighbor];
          if (water ? neighbor !== Block.Air : opaque[neighbor]) continue;

          out.reserveQuad();
          const start = out.verts;
          const shade = face.shade * variation;
          // Tinte del bioma: hierba arriba y hojas en todas las caras.
          const tk = biomes && tintKind ? tintKind[block] : 0;
          let tr = 1, tg = 1, tb = 1;
          if (tk && (tk === 2 || kind === 0)) {
            const t = ((biomes![x + z * CHUNK] % TINT_BIOMES) * 2 + tk - 1) * 3;
            tr = tint[t]; tg = tint[t + 1]; tb = tint[t + 2];
          }
          const tileId = block * 3 + kind;
          const atlas = hasTile[tileId] === 1;
          const ti = tileId * 4;
          const { pos, nor, col, uv } = out;

          for (let i = 0; i < 4; i++) {
            const corner = corners[i];
            let light = 1;
            if (!water) {
              const offsets = ao[i];
              const a = opaque[vox[p + offsets[0]]], b = opaque[vox[p + offsets[1]]];
              light = AO_LEVEL[a && b ? 0 : 3 - a - b - opaque[vox[p + offsets[2]]]];
            }
            brightness[i] = light;
            pos.a[pos.n++] = x + corner[0];
            pos.a[pos.n++] = y + corner[1] - (water && corner[1] ? 0.1 : 0);
            pos.a[pos.n++] = z + corner[2];
            nor.a[nor.n++] = normal[0];
            nor.a[nor.n++] = normal[1];
            nor.a[nor.n++] = normal[2];

            const k = shade * light;
            if (water) {
              uv.a[uv.n++] = kind === 2 && normal[0] !== 0 ? wz + corner[2] : wx + corner[0];
              uv.a[uv.n++] = kind === 2 ? y + corner[1] : wz + corner[2];
            } else if (atlas) {
              const [u, v] = face.uv[i];
              uv.a[uv.n++] = tile[ti] + (tile[ti + 2] - tile[ti]) * u;
              uv.a[uv.n++] = tile[ti + 1] + (tile[ti + 3] - tile[ti + 1]) * v;
            } else {
              uv.a[uv.n++] = 1 / 256;
              uv.a[uv.n++] = 1 - 1 / 256;
            }

            const ci = block * 3;
            col.a[col.n++] = (water || atlas ? k : color[ci] * k) * tr;
            col.a[col.n++] = (water || atlas ? k : color[ci + 1] * k) * tg;
            col.a[col.n++] = (water || atlas ? k : color[ci + 2] * k) * tb;
          }

          const ix = out.idx;
          if (brightness[0] + brightness[2] >= brightness[1] + brightness[3]) {
            ix[out.ni++] = start;
            ix[out.ni++] = start + 1;
            ix[out.ni++] = start + 2;
            ix[out.ni++] = start;
            ix[out.ni++] = start + 2;
            ix[out.ni++] = start + 3;
          } else {
            ix[out.ni++] = start + 1;
            ix[out.ni++] = start + 2;
            ix[out.ni++] = start + 3;
            ix[out.ni++] = start + 1;
            ix[out.ni++] = start + 3;
            ix[out.ni++] = start;
          }
          out.verts += 4;
        }
      }
    }
  }
  return { solid: solidBuffer.take(), water: waterBuffer.take() };
}
