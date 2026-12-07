import { Block } from '../world/blocks';
import { SIZE_X, SIZE_Z, type World } from '../world/World';

type Position = [number, number, number];
type CropBlock = Block.CropSeed | Block.CropSprout | Block.CropRipe;
type Harvest = { item: 'crop'; count: number };

export function isCrop(block: Block): block is CropBlock {
  return block === Block.CropSeed || block === Block.CropSprout || block === Block.CropRipe;
}

export function voxelIndex(x: number, y: number, z: number): number {
  return x + SIZE_X * (z + SIZE_Z * y);
}

export function voxelPosition(index: number): Position {
  const row = Math.floor(index / SIZE_X);
  return [index % SIZE_X, Math.floor(row / SIZE_Z), row % SIZE_Z];
}

export class Farming {
  private readonly crops = new Set<number>();
  private readonly wetSoil = new Set<number>();

  constructor(private readonly world: World) {
    world.data.forEach((value, index) => {
      if (isCrop(value as Block)) this.crops.add(index);
    });
    this.loadWetSoil();

    world.onChange((x, y, z, block) => {
      if (x < 0) return;
      const index = voxelIndex(x, y, z);

      if (isCrop(block)) this.crops.add(index);
      else this.crops.delete(index);

      if (block === Block.WetFarmland) this.wetSoil.add(index);
      else this.wetSoil.delete(index);
    });
  }

  till(x: number, y: number, z: number): void {
    const block = this.world.get(x, y, z);
    if (block === Block.Grass || block === Block.Dirt) {
      this.world.set(x, y, z, Block.Farmland, true, 'local');
    }
  }

  plant(x: number, y: number, z: number): void {
    const soil = this.world.get(x, y, z);
    if (soil !== Block.Farmland && soil !== Block.WetFarmland) return;

    const cropY = y + 1;
    if (!this.world.inBounds(x, cropY, z) || this.world.get(x, cropY, z) !== Block.Air) return;

    this.world.set(x, cropY, z, Block.CropSeed, true, 'local');
  }

  water(x: number, y: number, z: number): void {
    if (this.world.get(x, y, z) === Block.Farmland) {
      this.world.set(x, y, z, Block.WetFarmland, true, 'local');
    }
  }

  harvest(x: number, y: number, z: number): Harvest | null {
    if (this.world.get(x, y, z) !== Block.CropRipe) return null;

    this.world.set(x, y, z, Block.Air, true, 'local');
    return { item: 'crop', count: 1 + Math.floor(Math.random() * 3) };
  }

  onNewDay(): void {
    for (const index of this.crops) {
      const [x, y, z] = voxelPosition(index);
      if (this.world.get(x, y - 1, z) !== Block.WetFarmland) continue;

      const crop = this.world.get(x, y, z);
      if (crop === Block.CropSeed) {
        this.world.set(x, y, z, Block.CropSprout, true, 'system');
      } else if (crop === Block.CropSprout) {
        this.world.set(x, y, z, Block.CropRipe, true, 'system');
      }
    }

    for (const index of this.wetSoil) {
      this.wetSoil.delete(index);
      const position = voxelPosition(index);
      if (this.world.get(...position) === Block.WetFarmland) {
        this.world.set(...position, Block.Farmland, true, 'system');
      }
    }
  }

  serialize(): Position[] {
    return Array.from(this.crops, voxelPosition);
  }

  deserialize(data: unknown): void {
    if (!Array.isArray(data)) return;

    this.crops.clear();
    for (const position of data) {
      if (!Array.isArray(position) || position.length !== 3) continue;

      const [x, y, z] = position;
      if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) continue;
      if (this.world.inBounds(x, y, z) && isCrop(this.world.get(x, y, z))) {
        this.crops.add(voxelIndex(x, y, z));
      }
    }
    this.loadWetSoil();
  }

  private loadWetSoil(): void {
    this.wetSoil.clear();
    const data = this.world.data;
    let index = data.indexOf(Block.WetFarmland);
    while (index !== -1) {
      this.wetSoil.add(index);
      index = data.indexOf(Block.WetFarmland, index + 1);
    }
  }
}
