import * as THREE from 'three';
import { Block, BLOCKS } from '../world/blocks';
import type { World } from '../world/World';
import { isCrop, voxelIndex, voxelPosition } from './Farming';

type CropBlock = Block.CropSeed | Block.CropSprout | Block.CropRipe;

export class CropMesh {
  readonly group = new THREE.Group();

  private readonly seedGeometry = new THREE.BoxGeometry(0.4, 0.4, 0.4);
  private readonly plantGeometry = new THREE.PlaneGeometry(0.8, 0.8);
  private readonly materials = {
    [Block.CropSeed]: new THREE.MeshLambertMaterial({ color: BLOCKS[Block.CropSeed].color }),
    [Block.CropSprout]: new THREE.MeshLambertMaterial({
      color: BLOCKS[Block.CropSprout].color,
      side: THREE.DoubleSide,
    }),
    [Block.CropRipe]: new THREE.MeshLambertMaterial({
      color: BLOCKS[Block.CropRipe].color,
      side: THREE.DoubleSide,
    }),
  };

  private readonly crops = new Map<number, CropBlock>();
  private readonly dirty = new Set<CropBlock>();
  private readonly meshes = new Map<CropBlock, THREE.InstancedMesh>();
  private readonly matrix = new THREE.Matrix4();

  // colorAt: color del cultivo maduro según su tipo (zanahoria, tomate...).
  constructor(world: World, private readonly colorAt?: (x: number, y: number, z: number) => number) {
    if (colorAt) this.materials[Block.CropRipe].color.set(0xffffff);
    const scan = () =>
      {
        for (const index of [...this.crops.keys()]) {
          const [x, y, z] = voxelPosition(index);
          this.track(index, world.get(x, y, z));
        }
        world.forEachBlock(isCrop, (x, y, z, b) => this.track(voxelIndex(x, y, z), b));
      };
    scan();
    // x < 0: el mundo entero ha cambiado (partida cargada o recibida), se vuelve a buscar.
    world.onChange((x, y, z, block) => (y < 0 ? scan() : this.track(voxelIndex(x, y, z), block)));
    this.update();
  }

  update(): void {
    for (const block of this.dirty) this.rebuild(block);
    this.dirty.clear();
  }

  private track(index: number, block: Block): void {
    const previous = this.crops.get(index);
    const next = isCrop(block) ? block : undefined;
    if (previous === next) return;

    if (previous !== undefined) this.dirty.add(previous);
    if (next === undefined) {
      this.crops.delete(index);
    } else {
      this.crops.set(index, next);
      this.dirty.add(next);
    }
  }

  private rebuild(block: CropBlock): void {
    const previousMesh = this.meshes.get(block);
    if (previousMesh) {
      this.group.remove(previousMesh);
      previousMesh.dispose();
      this.meshes.delete(block);
    }

    const positions: number[] = [];
    for (const [index, stage] of this.crops) {
      if (stage === block) positions.push(index);
    }
    if (positions.length === 0) return;

    const seed = block === Block.CropSeed;
    const geometry = seed ? this.seedGeometry : this.plantGeometry;
    const mesh = new THREE.InstancedMesh(geometry, this.materials[block], positions.length * (seed ? 1 : 2));

    let instance = 0;
    for (const index of positions) {
      const [x, y, z] = voxelPosition(index);
      if (seed) {
        this.matrix.makeTranslation(x + 0.5, y + 0.2, z + 0.5);
        mesh.setMatrixAt(instance++, this.matrix);
      } else {
        for (const angle of [Math.PI / 4, -Math.PI / 4]) {
          this.matrix.makeRotationY(angle);
          this.matrix.setPosition(x + 0.5, y + 0.4, z + 0.5);
          mesh.setMatrixAt(instance++, this.matrix);
        }
      }
    }

    if (block === Block.CropRipe && this.colorAt) {
      const color = new THREE.Color();
      positions.forEach((index, i) => {
        color.set(this.colorAt!(...voxelPosition(index)));
        mesh.setColorAt(i * 2, color);
        mesh.setColorAt(i * 2 + 1, color);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    this.meshes.set(block, mesh);
    this.group.add(mesh);
  }
}
