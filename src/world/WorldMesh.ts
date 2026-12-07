import * as THREE from 'three';
import { Block, BLOCKS } from './blocks';
import { World, SIZE_X, SIZE_Z, HEIGHT } from './World';

const NEIGHBORS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

// Dibuja el mundo con un InstancedMesh por tipo de bloque, solo con los bloques visibles.
export class WorldMesh {
  readonly group = new THREE.Group();
  private geo = new THREE.BoxGeometry(1, 1, 1);
  private materials = new Map<Block, THREE.Material>();

  constructor(private world: World) {
    for (const key of Object.keys(BLOCKS)) {
      const b = Number(key) as Block;
      if (b === Block.Air) continue;
      const info = BLOCKS[b];
      this.materials.set(
        b,
        new THREE.MeshLambertMaterial({ color: info.color, transparent: b === Block.Water, opacity: b === Block.Water ? 0.7 : 1 }),
      );
    }
    let pending = false;
    world.onChange(() => {
      if (pending) return;
      pending = true;
      queueMicrotask(() => { pending = false; this.rebuild(); });
    });
    this.rebuild();
  }

  private exposed(x: number, y: number, z: number, b: Block): boolean {
    for (const [dx, dy, dz] of NEIGHBORS) {
      const n = this.world.get(x + dx, y + dy, z + dz);
      if (n === Block.Air) return true;
      if (BLOCKS[n].transparent && n !== b) return true;
    }
    return false;
  }

  rebuild(): void {
    for (const c of this.group.children) if (c instanceof THREE.InstancedMesh) c.dispose();
    this.group.clear();
    const buckets = new Map<Block, number[]>();
    for (let y = 0; y < HEIGHT; y++)
      for (let z = 0; z < SIZE_Z; z++)
        for (let x = 0; x < SIZE_X; x++) {
          const b = this.world.get(x, y, z);
          if (b === Block.Air || b >= Block.CropSeed || !this.exposed(x, y, z, b)) continue;
          let arr = buckets.get(b);
          if (!arr) buckets.set(b, (arr = []));
          arr.push(x, y, z);
        }
    const m = new THREE.Matrix4();
    const color = new THREE.Color();
    for (const [b, pos] of buckets) {
      const count = pos.length / 3;
      const mesh = new THREE.InstancedMesh(this.geo, this.materials.get(b)!, count);
      for (let i = 0; i < count; i++) {
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        m.makeTranslation(x + 0.5, y + 0.5, z + 0.5);
        mesh.setMatrixAt(i, m);
        // Ligera variación de tono para que no parezca plano.
        const v = 0.9 + (((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 255) / 255 * 0.15;
        mesh.setColorAt(i, color.setScalar(v));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.group.add(mesh);
    }
  }
}
