import * as THREE from 'three';
import { Block, BLOCKS, isCropBlock } from './blocks';
import { World, SIZE_X, SIZE_Z, HEIGHT } from './World';
import { getBlockAtlas, makeWaterTexture, tileFor, tileUV, Tile } from '../render/BlockTextures';

export const CHUNK = 16;
const CX = Math.ceil(SIZE_X / CHUNK);
const CZ = Math.ceil(SIZE_Z / CHUNK);

interface Face {
  n: [number, number, number];
  c: number[][];
  shade: number;
  kind: 0 | 1 | 2; // 0 arriba, 1 abajo, 2 lado
  uv: Array<[number, number]>; // coordenadas 0..1 de cada esquina dentro de la casilla
  ao: number[][][]; // por esquina: lado 1, lado 2 y diagonal (posiciones relativas)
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

const FACES: Face[] = RAW.map((f) => {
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
  return { ...f, kind, uv, ao };
});

// Brillo según cuántas vecinas tapan la esquina (0 = muy tapada).
const AO_LEVEL = [0.55, 0.72, 0.86, 1];

const isOpaque = (b: Block) => b !== Block.Air && !BLOCKS[b].transparent;

interface Buf {
  pos: number[];
  nor: number[];
  col: number[];
  uv: number[];
  idx: number[];
}
const newBuf = (): Buf => ({ pos: [], nor: [], col: [], uv: [], idx: [] });

// Dibuja el mundo por trozos de 16x16. Solo se rehacen los trozos que cambian, unos pocos por frame.
export class WorldMesh {
  readonly group = new THREE.Group();
  private solidMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: getBlockAtlas() });
  private waterTex = makeWaterTexture();
  private waterMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    map: this.waterTex,
    transparent: true,
    opacity: 0.72,
  });
  private meshes: Array<THREE.Mesh[]> = [];
  private dirty = new Set<number>();
  private palette = new Map<Block, THREE.Color>();
  private tiles = new Map<Block, Array<[number, number, number, number] | null>>();

  constructor(private world: World) {
    for (const key of Object.keys(BLOCKS)) {
      const b = Number(key) as Block;
      this.palette.set(b, new THREE.Color(BLOCKS[b].color));
      // Casilla del atlas por tipo de cara, o null si el bloque va con color plano.
      this.tiles.set(
        b,
        ([0, 1, 2] as const).map((k) => {
          const t = tileFor(b, k);
          return t === Tile.Flat ? null : tileUV(t);
        }),
      );
    }
    for (let i = 0; i < CX * CZ; i++) {
      this.meshes.push([]);
      this.dirty.add(i);
    }
    world.onChange((x, _y, z) => {
      if (x < 0) {
        for (let i = 0; i < CX * CZ; i++) this.dirty.add(i);
        return;
      }
      // El trozo del bloque y los vecinos si está en el borde.
      for (const dx of [-1, 0, 1])
        for (const dz of [-1, 0, 1]) {
          const ccx = Math.floor((x + dx) / CHUNK), ccz = Math.floor((z + dz) / CHUNK);
          if (ccx >= 0 && ccx < CX && ccz >= 0 && ccz < CZ) this.dirty.add(ccx + ccz * CX);
        }
    });
  }

  // Rehace los trozos pendientes empezando por los más cercanos al jugador.
  update(focus: THREE.Vector3, budget = 6): void {
    // Agua: la textura se desliza despacio (coste casi nulo, solo cambia la matriz de UV).
    const t = performance.now() / 1000;
    this.waterTex.offset.set(t * 0.05, Math.sin(t * 0.6) * 0.08);
    if (this.dirty.size === 0) return;
    const fx = focus.x / CHUNK, fz = focus.z / CHUNK;
    const dist = (i: number) => ((i % CX) + 0.5 - fx) ** 2 + (Math.floor(i / CX) + 0.5 - fz) ** 2;
    const list = [...this.dirty].sort((a, b) => dist(a) - dist(b));
    for (const i of list.slice(0, budget)) {
      this.dirty.delete(i);
      this.buildChunk(i);
    }
  }

  get pending(): number {
    return this.dirty.size;
  }

  private buildChunk(i: number): void {
    for (const m of this.meshes[i]) {
      m.geometry.dispose();
      this.group.remove(m);
    }
    this.meshes[i] = [];
    const x0 = (i % CX) * CHUNK, z0 = Math.floor(i / CX) * CHUNK;
    const solid = newBuf();
    const water = newBuf();
    const w = this.world;
    const occ = (x: number, y: number, z: number) => (isOpaque(w.get(x, y, z)) ? 1 : 0);
    const bright = [1, 1, 1, 1];
    for (let y = 0; y < HEIGHT; y++)
      for (let z = z0; z < Math.min(z0 + CHUNK, SIZE_Z); z++)
        for (let x = x0; x < Math.min(x0 + CHUNK, SIZE_X); x++) {
          const b = w.get(x, y, z);
          if (b === Block.Air || isCropBlock(b)) continue;
          const isWater = b === Block.Water;
          const out = isWater ? water : solid;
          const base = this.palette.get(b)!;
          const tiles = this.tiles.get(b)!;
          // Variación de tono por bloque para que no se vea plano.
          const v = 0.9 + ((((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 255) / 255) * 0.15;
          for (const f of FACES) {
            if (y + f.n[1] < 0) continue;
            const n = w.get(x + f.n[0], y + f.n[1], z + f.n[2]);
            if (isWater ? n !== Block.Air : isOpaque(n)) continue;
            const start = out.pos.length / 3;
            const k = f.shade * v;
            const rect = tiles[f.kind];
            // Oclusión ambiental: 3 vecinas por esquina (el agua no la lleva).
            for (let c = 0; c < 4; c++) {
              if (isWater) {
                bright[c] = 1;
                continue;
              }
              const [s1, s2, d] = f.ao[c];
              const a = occ(x + s1[0], y + s1[1], z + s1[2]);
              const e = occ(x + s2[0], y + s2[1], z + s2[2]);
              const level = a && e ? 0 : 3 - a - e - occ(x + d[0], y + d[1], z + d[2]);
              bright[c] = AO_LEVEL[level];
            }
            for (let c = 0; c < 4; c++) {
              const cc = f.c[c];
              out.pos.push(x + cc[0], y + cc[1] - (isWater && cc[1] === 1 ? 0.1 : 0), z + cc[2]);
              out.nor.push(f.n[0], f.n[1], f.n[2]);
              const kk = k * bright[c];
              if (isWater) {
                // Coordenadas de mundo para que la textura del agua sea continua.
                if (f.kind === 2) out.uv.push(f.n[0] !== 0 ? z + cc[2] : x + cc[0], y + cc[1]);
                else out.uv.push(x + cc[0], z + cc[2]);
                out.col.push(kk, kk, kk);
              } else if (rect) {
                const [u, vv] = f.uv[c];
                out.uv.push(rect[0] + (rect[2] - rect[0]) * u, rect[1] + (rect[3] - rect[1]) * vv);
                out.col.push(kk, kk, kk);
              } else {
                // Bloque sin textura: casilla blanca del atlas y color plano de BLOCKS.
                out.uv.push(1 / 256, 1 - 1 / 256);
                out.col.push(base.r * kk, base.g * kk, base.b * kk);
              }
            }
            // Diagonal elegida según la oclusión para que la sombra no salga torcida.
            if (bright[0] + bright[2] >= bright[1] + bright[3])
              out.idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
            else out.idx.push(start + 1, start + 2, start + 3, start + 1, start + 3, start);
          }
        }
    for (const [data, mat] of [[solid, this.solidMat], [water, this.waterMat]] as const) {
      if (data.idx.length === 0) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(data.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(data.col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
      g.setIndex(data.idx);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      if (mat === this.waterMat) mesh.renderOrder = 1;
      this.group.add(mesh);
      this.meshes[i].push(mesh);
    }
  }
}
