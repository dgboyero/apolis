import { Block } from '../blocks';
import { fbm } from '../noise';
import { Biome, CHUNK, Dim, SEA_LEVEL, WORLD_HEIGHT, chunkIndex, type ChunkGen, type ColumnSample } from './ChunkGen';

const THEMES: ReadonlyArray<readonly [Biome, Block]> = [
  [Biome.Meadow, Block.Grass],
  [Biome.Fire, Block.Basalt],
  [Biome.Ice, Block.Snow],
  [Biome.Sky, Block.Cloud],
  [Biome.Sweet, Block.Frosting],
  [Biome.Shadow, Block.ShadowGrass],
];

export class FlatGen implements ChunkGen {
  private readonly biome: Biome;
  private readonly surface: Block;
  private readonly noiseSeed: number;

  constructor(seed: number, private readonly dim = Dim.Main) {
    [this.biome, this.surface] = THEMES[dim];
    this.noiseSeed = seed + dim * 101;
  }

  generateChunk(cx: number, cz: number, out: Uint8Array): void {
    out.fill(Block.Air);
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    for (let z = 0; z < CHUNK; z++) {
      for (let x = 0; x < CHUNK; x++) {
        const h = this.height(x0 + x, z0 + z);
        const top = this.top(h);
        for (let y = 0; y < h - 3; y++) out[chunkIndex(x, y, z)] = Block.Stone;
        const soil = top === Block.Grass ? Block.Dirt : top;
        out[chunkIndex(x, h - 3, z)] = soil;
        out[chunkIndex(x, h - 2, z)] = soil;
        out[chunkIndex(x, h - 1, z)] = top;
        if (this.dim === Dim.Main) {
          for (let y = h; y < SEA_LEVEL; y++) out[chunkIndex(x, y, z)] = Block.Water;
        }
      }
    }
  }

  sample(x: number, z: number): ColumnSample {
    const h = this.height(x, z);
    const top = this.top(h);
    return { h, top, biome: top === Block.Sand ? Biome.Beach : this.biome };
  }

  private height(x: number, z: number): number {
    return Math.min(WORLD_HEIGHT - 8, Math.floor(7 + fbm(x / 32, z / 32, this.noiseSeed, 3) * 16));
  }

  private top(h: number): Block {
    return this.dim === Dim.Main && h <= SEA_LEVEL + 1 ? Block.Sand : this.surface;
  }
}
