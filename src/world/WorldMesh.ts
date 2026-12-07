import * as THREE from 'three';
import { Block, BLOCKS, isCropBlock } from './blocks';
import { World, SIZE_X, SIZE_Z, HEIGHT } from './World';

export const CHUNK = 16;
const CX = Math.ceil(SIZE_X / CHUNK);
const CZ = Math.ceil(SIZE_Z / CHUNK);

// Caras del cubo: normal, 4 esquinas y sombreado fijo (arriba claro, abajo oscuro).
const FACES: Array<{ n: [number, number, number]; c: number[][]; shade: number }> = [
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.8 },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.8 },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1 },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.5 },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.7 },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.7 },
];

const isOpaque = (b: Block) => b !== Block.Air && !BLOCKS[b].transparent;

// Dibuja el mundo por trozos de 16x16. Solo se rehacen los trozos que cambian, unos pocos por frame.
export class WorldMesh {
  readonly group = new THREE.Group();
  private solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private waterMat = new THREE.MeshLambertMaterial({ color: BLOCKS[Block.Water].color, transparent: true, opacity: 0.7 });
  private meshes: Array<THREE.Mesh[]> = [];
  private dirty = new Set<number>();
  private palette = new Map<Block, THREE.Color>();

  constructor(private world: World) {
    for (const key of Object.keys(BLOCKS)) {
      const b = Number(key) as Block;
      this.palette.set(b, new THREE.Color(BLOCKS[b].color));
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
    const solid = { pos: [] as number[], nor: [] as number[], col: [] as number[], idx: [] as number[] };
    const water = { pos: [] as number[], nor: [] as number[], col: [] as number[], idx: [] as number[] };
    const w = this.world;
    for (let y = 0; y < HEIGHT; y++)
      for (let z = z0; z < Math.min(z0 + CHUNK, SIZE_Z); z++)
        for (let x = x0; x < Math.min(x0 + CHUNK, SIZE_X); x++) {
          const b = w.get(x, y, z);
          if (b === Block.Air || isCropBlock(b)) continue;
          const isWater = b === Block.Water;
          const out = isWater ? water : solid;
          const base = this.palette.get(b)!;
          // Variación de tono por bloque para que no se vea plano.
          const v = 0.9 + ((((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 255) / 255) * 0.15;
          for (const f of FACES) {
            if (y + f.n[1] < 0) continue;
            const n = w.get(x + f.n[0], y + f.n[1], z + f.n[2]);
            if (isWater ? n !== Block.Air : isOpaque(n)) continue;
            const start = out.pos.length / 3;
            const k = f.shade * v;
            for (const c of f.c) {
              out.pos.push(x + c[0], y + c[1] - (isWater && c[1] === 1 ? 0.1 : 0), z + c[2]);
              out.nor.push(f.n[0], f.n[1], f.n[2]);
              out.col.push(base.r * k, base.g * k, base.b * k);
            }
            out.idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
          }
        }
    for (const [data, mat] of [[solid, this.solidMat], [water, this.waterMat]] as const) {
      if (data.idx.length === 0) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(data.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(data.col, 3));
      g.setIndex(data.idx);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      this.group.add(mesh);
      this.meshes[i].push(mesh);
    }
  }
}
