import { Block } from '../world/blocks';
import type { World } from '../world/World';

type Position = [number, number, number];
type CropBlock = Block.CropSeed | Block.CropSprout | Block.CropRipe;
type Harvest = { item: 'crop'; count: number };

export function isCrop(block: Block): block is CropBlock {
  return block === Block.CropSeed || block === Block.CropSprout || block === Block.CropRipe;
}

// Clave numérica de un bloque, válida para coordenadas negativas y para las dimensiones lejanas.
export function voxelIndex(x: number, y: number, z: number): number {
  return ((x + 1024) * 4096 + (z + 2048)) * 64 + y;
}

export function voxelPosition(index: number): Position {
  const y = index % 64;
  const col = Math.floor(index / 64);
  return [Math.floor(col / 4096) - 1024, y, (col % 4096) - 2048];
}

export class Farming {
  private readonly crops = new Set<number>();
  private readonly wetSoil = new Set<number>();

  constructor(private readonly world: World) {
    world.forEachBlock(isCrop, (x, y, z) => this.crops.add(voxelIndex(x, y, z)));
    this.loadWetSoil();

    world.onChange((x, y, z, block) => {
      if (y < 0) return;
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
    this.world.forEachBlock((b) => b === Block.WetFarmland, (x, y, z) => this.wetSoil.add(voxelIndex(x, y, z)));
  }
}
