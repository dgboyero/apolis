import { Block } from '../blocks';
import { fbm, mulberry32, valueNoise } from '../noise';
import {
  Biome,
  CHUNK,
  MAIN_BOUNDS,
  SEA_LEVEL,
  WORLD_HEIGHT,
  chunkIndex,
  type ChunkGen,
  type ColumnSample,
  type StructureSource,
} from './ChunkGen';

// Centro y radios del núcleo antiguo (pradera y bosque con alturas clásicas).
const CORE_X = 128;
const CORE_Z = 128;
const CORE_RADIUS = 150;
const CORE_FADE = 60;
const BORDER_FADE = 48;
const TREE_MARGIN = 3;
const TREE_CELL = 3;

// Minerales con la misma rareza por altura que en World.ts.
const ORES: ReadonlyArray<readonly [Block, number, number, number]> = [
  [Block.CoalOre, 30, 30, 8],
  [Block.CopperOre, 18, 24, 6],
  [Block.IronOre, 16, 20, 6],
  [Block.LapisOre, 6, 12, 4],
  [Block.RedOre, 8, 10, 5],
  [Block.GoldOre, 5, 10, 4],
  [Block.DiamondOre, 3, 6, 3],
];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function hash2Int(x: number, z: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function inMainBounds(x: number, z: number): boolean {
  return x >= MAIN_BOUNDS.x0 && x < MAIN_BOUNDS.x1 && z >= MAIN_BOUNDS.z0 && z < MAIN_BOUNDS.z1;
}

export class OverworldGen implements ChunkGen {
  // Búferes reutilizables por trozo para evitar reservas de memoria en caliente.
  private readonly colH = new Int16Array(CHUNK * CHUNK);
  private readonly colBiome = new Uint8Array(CHUNK * CHUNK);

  constructor(
    readonly seed: number,
    private readonly structures?: StructureSource,
  ) {}

  biomeAt(x: number, z: number): Biome {
    return this.sample(x, z).biome;
  }

  sample(x: number, z: number): ColumnSample {
    if (!inMainBounds(x, z)) {
      return { h: 0, biome: Biome.Ocean, top: Block.Air };
    }
    const h = this.evalColumn(x, z);
    const biome = this.lastBiome;
    const top = this.surfaceBlock(x, z, h, biome);
    return { h, biome, top };
  }

  // Campo interno actualizado por evalColumn para evitar crear objetos por columna.
  private lastBiome: Biome = Biome.Meadow;

  private evalColumn(x: number, z: number): number {
    const s = this.seed;

    // Distancia al borde del mundo para bajar hacia océano en los últimos 48 bloques.
    const edgeDist = Math.min(
      x - MAIN_BOUNDS.x0,
      MAIN_BOUNDS.x1 - 1 - x,
      z - MAIN_BOUNDS.z0,
      MAIN_BOUNDS.z1 - 1 - z,
    );
    const edgeFactor = smoothstep(0, BORDER_FADE, edgeDist);

    // Peso del núcleo antiguo alrededor de (128, 128).
    const cdx = x - CORE_X;
    const cdz = z - CORE_Z;
    const distCore = Math.sqrt(cdx * cdx + cdz * cdz);
    const coreW = distCore <= CORE_RADIUS ? 1 : 1 - smoothstep(CORE_RADIUS, CORE_RADIUS + CORE_FADE, distCore);

    // Ruidos lentos de clima, continente y relieve.
    const temp = clamp01((fbm(x / 210, z / 210, s + 11, 2) - 0.18) / 0.64);
    const humid = clamp01((fbm(x / 195, z / 195, s + 23, 2) - 0.18) / 0.64);
    const contRaw = clamp01((fbm(x / 250, z / 250, s + 37, 3) - 0.16) / 0.68);
    const effCont = contRaw * edgeFactor;

    const detail = fbm(x / 32, z / 32, s, 3);
    const mountRaw = fbm(x / 90, z / 90, s + 7, 3);
    const mount = clamp01((mountRaw - 0.22) / 0.56);

    // Zona de océano e islas pequeñas con suavizado hacia el borde exterior.
    const landW = smoothstep(0.30, 0.44, effCont);
    const islandNoise = fbm(x / 42, z / 42, s + 53, 3);
    const islandZone = smoothstep(0.35, 0.78, edgeFactor) * (1 - smoothstep(0.32, 0.44, effCont));
    const islandLift = smoothstep(0.55, 0.78, islandNoise) * islandZone;
    const oceanIslandH = 4 + effCont * 15 + islandLift * 12;

    // Pesos suaves entre biomas terrestres para mezclar alturas sin escalones.
    const wSnow = smoothstep(0.34, 0.18, temp);
    const wDesert = smoothstep(0.62, 0.78, temp) * smoothstep(0.52, 0.34, humid);
    const wJungle = smoothstep(0.56, 0.72, temp) * smoothstep(0.50, 0.66, humid);
    const wForest = smoothstep(0.45, 0.62, humid) * (1 - wSnow) * (1 - wDesert) * (1 - wJungle);
    const wMeadow = Math.max(0.05, 1 - (wSnow + wDesert + wJungle + wForest));
    const wSum = wSnow + wDesert + wJungle + wForest + wMeadow;

    const nSnow = wSnow / wSum;
    const nDesert = wDesert / wSum;
    const nJungle = wJungle / wSum;
    const nForest = wForest / wSum;
    const nMeadow = wMeadow / wSum;

    const wMountains = smoothstep(0.64, 0.84, mount) * smoothstep(0.42, 0.58, effCont);

    // Alturas por bioma.
    const dunes = fbm(x / 52, z / 52, s + 71, 2);
    const lakeDip = smoothstep(0.60, 0.78, fbm(x / 48, z / 48, s + 89, 2));
    const mountPeak = Math.max(0, mountRaw - 0.48) * 2;

    const hMeadow = 13 + detail * 11;
    const hForest = 14 + detail * 13;
    const hDesert = 13 + dunes * 9 + detail * 2;
    const hSnow = 13 + detail * 11 - lakeDip * 6;
    const hJungle = 14 + detail * 15;
    const hMountains = 20 + detail * 14 + mountPeak * mountPeak * 28;

    const baseLandH =
      hMeadow * nMeadow +
      hForest * nForest +
      hDesert * nDesert +
      hSnow * nSnow +
      hJungle * nJungle;
    const landH = lerp(baseLandH, hMountains, wMountains);
    const outerH = lerp(oceanIslandH, landH, landW);

    // Altura clásica en el núcleo antiguo (6 + colinas * 16 + montañas suaves).
    let finalH = outerH;
    if (coreW > 0) {
      const legacyMtn = Math.max(0, mountRaw - 0.5) * 2;
      const legacyH = Math.min(40, 6 + detail * 16 + legacyMtn * legacyMtn * 26);
      finalH = lerp(outerH, legacyH, coreW);
    }

    const h = Math.max(2, Math.min(58, Math.floor(finalH)));

    // Selección del bioma principal de la columna.
    let biome: Biome;
    if (coreW > 0.5) {
      biome = humid > 0.52 ? Biome.Forest : Biome.Meadow;
    } else if (landW < 0.45) {
      biome = islandLift > 0.14 ? Biome.Islands : Biome.Ocean;
    } else if (wMountains > 0.45 && h >= 24) {
      biome = Biome.Mountains;
    } else {
      let best = nMeadow;
      biome = Biome.Meadow;
      if (nForest > best) {
        best = nForest;
        biome = Biome.Forest;
      }
      if (nDesert > best) {
        best = nDesert;
        biome = Biome.Desert;
      }
      if (nSnow > best) {
        best = nSnow;
        biome = Biome.Snow;
      }
      if (nJungle > best) {
        biome = Biome.Jungle;
      }
      if (
        biome !== Biome.Snow &&
        biome !== Biome.Desert &&
        h >= SEA_LEVEL - 1 &&
        h <= SEA_LEVEL + 1
      ) {
        biome = Biome.Beach;
      }
    }

    this.lastBiome = biome;
    return h;
  }

  private surfaceBlock(x: number, z: number, h: number, biome: Biome): Block {
    if (h < SEA_LEVEL) {
      return biome === Biome.Snow ? Block.Ice : Block.Water;
    }
    switch (biome) {
      case Biome.Desert:
      case Biome.Beach:
        return Block.Sand;
      case Biome.Snow:
        return Block.SnowGrass;
      case Biome.Ocean:
        return h <= 6 ? Block.Gravel : Block.Sand;
      case Biome.Islands:
        return h <= SEA_LEVEL + 2 ? Block.Sand : Block.Grass;
      case Biome.Mountains:
        if (h > 44) return Block.Snow;
        if (h > 28) {
          return (hash2Int(x, z, this.seed + 307) & 3) === 0 ? Block.Gravel : Block.Stone;
        }
        return h <= SEA_LEVEL + 1 ? Block.Gravel : Block.Grass;
      default:
        return h <= SEA_LEVEL + 1 ? Block.Sand : Block.Grass;
    }
  }

  generateChunk(cx: number, cz: number, out: Uint8Array): void {
    out.fill(Block.Air);
    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;

    // Salida rápida si el trozo entero queda fuera de MAIN_BOUNDS.
    if (
      x0 + CHUNK <= MAIN_BOUNDS.x0 ||
      x0 >= MAIN_BOUNDS.x1 ||
      z0 + CHUNK <= MAIN_BOUNDS.z0 ||
      z0 >= MAIN_BOUNDS.z1
    ) {
      return;
    }

    const s = this.seed;

    // 1. Terreno base, agua, hielo y cuevas ligeras por columna.
    for (let lz = 0; lz < CHUNK; lz++) {
      const wz = z0 + lz;
      const zIn = wz >= MAIN_BOUNDS.z0 && wz < MAIN_BOUNDS.z1;
      for (let lx = 0; lx < CHUNK; lx++) {
        const wx = x0 + lx;
        const col = lx + lz * CHUNK;
        if (!zIn || wx < MAIN_BOUNDS.x0 || wx >= MAIN_BOUNDS.x1) {
          this.colH[col] = 0;
          this.colBiome[col] = Biome.Ocean;
          continue;
        }

        const h = this.evalColumn(wx, wz);
        const biome = this.lastBiome;
        this.colH[col] = h;
        this.colBiome[col] = biome;

        // Gusano de cueva barato en 2D bajo la piedra profunda.
        const caveMask = Math.abs(valueNoise(wx / 24, wz / 24, s + 131) - 0.5);
        const hasCave = caveMask < 0.042 && h > 11;
        const caveMinY = hasCave ? 3 + Math.floor(valueNoise(wx / 36, wz / 36, s + 149) * 8) : -1;
        const caveMaxY = hasCave ? Math.min(caveMinY + 3, h - 5, SEA_LEVEL - 2) : -1;

        const gravelTop =
          biome === Biome.Mountains && h > 28 && h <= 44 && (hash2Int(wx, wz, s + 307) & 3) === 0;

        for (let y = 0; y < h; y++) {
          if (hasCave && y >= caveMinY && y <= caveMaxY) {
            continue;
          }
          let b = Block.Stone;
          if (y > 0) {
            b = this.terrainBlockAt(y, h, biome, gravelTop);
          }
          out[chunkIndex(lx, y, lz)] = b;
        }

        // Agua o hielo por debajo de SEA_LEVEL.
        if (h < SEA_LEVEL) {
          for (let y = h; y < SEA_LEVEL; y++) {
            out[chunkIndex(lx, y, lz)] =
              biome === Biome.Snow && y === SEA_LEVEL - 1 ? Block.Ice : Block.Water;
          }
        }
      }
    }

    // 2. Vetas de minerales deterministas por posición del trozo.
    this.generateOres(cx, cz, out);

    // 3. Árboles, arbustos, palmeras y cactus con margen de 3 bloques.
    this.generateFlora(x0, z0, out);

    // 4. Estructuras si hay fuente conectada.
    if (this.structures) {
      const placements = this.structures.placementsNear(cx, cz);
      for (let i = 0; i < placements.length; i++) {
        this.structures.stamp(placements[i], cx, cz, out);
      }
    }
  }

  private terrainBlockAt(y: number, h: number, biome: Biome, gravelTop: boolean): Block {
    const depth = h - 1 - y;
    switch (biome) {
      case Biome.Desert:
        if (depth <= 2) return Block.Sand;
        if (depth <= 5) return Block.Sandstone;
        return Block.Stone;
      case Biome.Beach:
        if (depth <= 2) return Block.Sand;
        if (depth <= 4) return Block.Sandstone;
        return Block.Stone;
      case Biome.Snow:
        if (depth === 0) return h < SEA_LEVEL ? Block.Gravel : Block.SnowGrass;
        if (depth <= 2) return Block.Dirt;
        return Block.Stone;
      case Biome.Ocean:
        if (depth <= 1) return h <= 6 ? Block.Gravel : Block.Sand;
        return Block.Stone;
      case Biome.Islands:
        if (h <= SEA_LEVEL + 2) {
          return depth <= 2 ? Block.Sand : Block.Stone;
        }
        if (depth === 0) return Block.Grass;
        if (depth <= 2) return Block.Dirt;
        return Block.Stone;
      case Biome.Mountains:
        if (h > 44) {
          if (depth <= 1) return Block.Snow;
          return Block.Stone;
        }
        if (h > 28) {
          if (depth === 0 && gravelTop) return Block.Gravel;
          return Block.Stone;
        }
        if (depth === 0) return h <= SEA_LEVEL + 1 ? Block.Gravel : Block.Grass;
        if (depth <= 2) return Block.Dirt;
        return Block.Stone;
      default:
        if (h <= SEA_LEVEL + 1) {
          return depth <= 2 ? Block.Sand : Block.Stone;
        }
        if (depth === 0) return Block.Grass;
        if (depth <= 2) return Block.Dirt;
        return Block.Stone;
    }
  }

  private generateOres(cx: number, cz: number, out: Uint8Array): void {
    const rnd = mulberry32(hash2Int(cx, cz, this.seed + 503));
    for (let o = 0; o < ORES.length; o++) {
      const [ore, per64, maxY, size] = ORES[o];
      const expected = per64 / 16;
      const baseCount = Math.floor(expected);
      const count = baseCount + (rnd() < expected - baseCount ? 1 : 0);
      for (let i = 0; i < count; i++) {
        let lx = Math.floor(rnd() * CHUNK);
        let y = 1 + Math.floor(rnd() * (maxY - 1));
        let lz = Math.floor(rnd() * CHUNK);
        for (let k = 0; k < size; k++) {
          if (lx >= 0 && lx < CHUNK && lz >= 0 && lz < CHUNK && y >= 1 && y < WORLD_HEIGHT) {
            const idx = chunkIndex(lx, y, lz);
            if (out[idx] === Block.Stone) out[idx] = ore;
          }
          lx += Math.floor(rnd() * 3) - 1;
          y += Math.floor(rnd() * 3) - 1;
          lz += Math.floor(rnd() * 3) - 1;
        }
      }
    }
  }

  private generateFlora(x0: number, z0: number, out: Uint8Array): void {
    const minX = x0 - TREE_MARGIN;
    const maxX = x0 + CHUNK - 1 + TREE_MARGIN;
    const minZ = z0 - TREE_MARGIN;
    const maxZ = z0 + CHUNK - 1 + TREE_MARGIN;

    const gx0 = Math.floor(minX / TREE_CELL);
    const gx1 = Math.floor(maxX / TREE_CELL);
    const gz0 = Math.floor(minZ / TREE_CELL);
    const gz1 = Math.floor(maxZ / TREE_CELL);

    const s = this.seed + 911;

    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const h1 = hash2Int(gx, gz, s);
        const wx = gx * TREE_CELL + (h1 % TREE_CELL);
        const wz = gz * TREE_CELL + ((h1 >>> 4) % TREE_CELL);
        if (!inMainBounds(wx, wz)) continue;

        const r = ((h1 >>> 8) & 0xffff) / 65536;
        // Descarte rápido por encima de la densidad máxima de cualquier bioma.
        if (r >= 0.72) continue;

        let h: number;
        let biome: Biome;
        const lx = wx - x0;
        const lz = wz - z0;
        if (lx >= 0 && lx < CHUNK && lz >= 0 && lz < CHUNK) {
          const col = lx + lz * CHUNK;
          h = this.colH[col];
          biome = this.colBiome[col] as Biome;
        } else {
          h = this.evalColumn(wx, wz);
          biome = this.lastBiome;
        }

        if (h <= SEA_LEVEL || h >= WORLD_HEIGHT - 11) continue;
        const top = this.surfaceBlock(wx, wz, h, biome);
        const variant = (h1 >>> 24) & 0xff;

        switch (biome) {
          case Biome.Meadow:
            if (r < 0.08 && top === Block.Grass) {
              this.placeOak(out, x0, z0, wx, h, wz, 4 + (variant & 1));
            }
            break;
          case Biome.Forest:
            if (r < 0.52 && top === Block.Grass) {
              this.placeOak(out, x0, z0, wx, h, wz, 4 + (variant % 3));
            }
            break;
          case Biome.Snow:
            if (r < 0.36 && top === Block.SnowGrass) {
              this.placePine(out, x0, z0, wx, h, wz, 5 + (variant % 3));
            }
            break;
          case Biome.Jungle:
            if (top === Block.Grass) {
              if (r < 0.44) {
                this.placeJungleTree(out, x0, z0, wx, h, wz, 7 + (variant % 4));
              } else if (r < 0.70) {
                this.placeJungleBush(out, x0, z0, wx, h, wz);
              }
            }
            break;
          case Biome.Islands:
            if (r < 0.28 && (top === Block.Sand || top === Block.Grass) && h >= SEA_LEVEL + 1) {
              this.placePalm(out, x0, z0, wx, h, wz, 5 + (variant & 1), variant);
            }
            break;
          case Biome.Desert:
            if (r < 0.14 && top === Block.Sand) {
              this.placeCactus(out, x0, z0, wx, h, wz, 2 + (variant % 3));
            }
            break;
          default:
            break;
        }
      }
    }
  }

  private setBlock(
    out: Uint8Array,
    x0: number,
    z0: number,
    wx: number,
    y: number,
    wz: number,
    b: Block,
    onlyAir: boolean,
  ): void {
    const lx = wx - x0;
    const lz = wz - z0;
    if (lx < 0 || lx >= CHUNK || lz < 0 || lz >= CHUNK || y < 0 || y >= WORLD_HEIGHT) return;
    const idx = chunkIndex(lx, y, lz);
    if (onlyAir && out[idx] !== Block.Air) return;
    out[idx] = b;
  }

  private placeOak(
    out: Uint8Array,
    x0: number,
    z0: number,
    wx: number,
    y: number,
    wz: number,
    height: number,
  ): void {
    for (let t = 0; t < height; t++) {
      this.setBlock(out, x0, z0, wx, y + t, wz, Block.Wood, false);
    }
    const base = y + height - 1;
    for (let dy = 0; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (Math.abs(dx) + Math.abs(dz) + dy > 3) continue;
          this.setBlock(out, x0, z0, wx + dx, base + dy, wz + dz, Block.Leaves, true);
        }
      }
    }
  }

  private placePine(
    out: Uint8Array,
    x0: number,
    z0: number,
    wx: number,
    y: number,
    wz: number,
    height: number,
  ): void {
    for (let t = 0; t < height; t++) {
      this.setBlock(out, x0, z0, wx, y + t, wz, Block.DarkWood, false);
    }
    const top = y + height;
    this.setBlock(out, x0, z0, wx, top, wz, Block.PineLeaves, true);
    this.setBlock(out, x0, z0, wx, top + 1, wz, Block.PineLeaves, true);
    for (let dy = 2; dy < height; dy++) {
      const radius = dy < height - 2 ? 2 : 1;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          if (Math.abs(dx) + Math.abs(dz) > radius + 1) continue;
          this.setBlock(out, x0, z0, wx + dx, y + dy, wz + dz, Block.PineLeaves, true);
        }
      }
    }
  }

  private placeJungleTree(
    out: Uint8Array,
    x0: number,
    z0: number,
    wx: number,
    y: number,
    wz: number,
    height: number,
  ): void {
    for (let t = 0; t < height; t++) {
      this.setBlock(out, x0, z0, wx, y + t, wz, Block.JungleWood, false);
    }
    const crown = y + height - 2;
    for (let dy = 0; dy <= 3; dy++) {
      const rad = dy === 0 || dy === 3 ? 2 : 3;
      const limit = dy === 0 || dy === 3 ? 3 : 4;
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dz = -rad; dz <= rad; dz++) {
          if (Math.abs(dx) + Math.abs(dz) > limit) continue;
          this.setBlock(out, x0, z0, wx + dx, crown + dy, wz + dz, Block.JungleLeaves, true);
        }
      }
    }
  }

  private placeJungleBush(
    out: Uint8Array,
    x0: number,
    z0: number,
    wx: number,
    y: number,
    wz: number,
  ): void {
    this.setBlock(out, x0, z0, wx, y, wz, Block.JungleWood, false);
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          if (dy === 1 && Math.abs(dx) + Math.abs(dz) > 1) continue;
          this.setBlock(out, x0, z0, wx + dx, y + dy, wz + dz, Block.JungleLeaves, true);
        }
      }
    }
  }

  private placePalm(
    out: Uint8Array,
    x0: number,
    z0: number,
    wx: number,
    y: number,
    wz: number,
    height: number,
    variant: number,
  ): void {
    const dirX = (variant & 2) === 0 ? ((variant & 1) === 0 ? 1 : -1) : 0;
    const dirZ = (variant & 2) !== 0 ? ((variant & 1) === 0 ? 1 : -1) : 0;
    let tx = wx;
    let tz = wz;
    for (let t = 0; t < height; t++) {
      if (t === 2 || t === 4) {
        tx += dirX;
        tz += dirZ;
      }
      this.setBlock(out, x0, z0, tx, y + t, tz, Block.JungleWood, false);
    }
    const topY = y + height;
    this.setBlock(out, x0, z0, tx, topY, tz, Block.JungleLeaves, true);
    const dirs: ReadonlyArray<readonly [number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let i = 0; i < dirs.length; i++) {
      const [dx, dz] = dirs[i];
      this.setBlock(out, x0, z0, tx + dx, topY, tz + dz, Block.JungleLeaves, true);
      this.setBlock(out, x0, z0, tx + dx * 2, topY - 1, tz + dz * 2, Block.JungleLeaves, true);
    }
  }

  private placeCactus(
    out: Uint8Array,
    x0: number,
    z0: number,
    wx: number,
    y: number,
    wz: number,
    height: number,
  ): void {
    for (let t = 0; t < height; t++) {
      this.setBlock(out, x0, z0, wx, y + t, wz, Block.Cactus, true);
    }
  }
}
