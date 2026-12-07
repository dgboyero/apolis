import { Block, BLOCKS, isCropBlock } from './blocks';
import { fbm, mulberry32 } from './noise';

export const SIZE_X = 256;
export const SIZE_Z = 256;
export const HEIGHT = 48;
export const WATER_LEVEL = 12;

export type ChangeSource = 'local' | 'remote' | 'system';

export interface RayHit {
  hit: [number, number, number];
  prev: [number, number, number];
}

export class World {
  readonly data = new Uint8Array(SIZE_X * SIZE_Z * HEIGHT);
  // source: 'local' (este jugador), 'remote' (llega por red) o 'system' (granja, carga de partida).
  private listeners: Array<(x: number, y: number, z: number, b: Block, source: ChangeSource) => void> = [];

  constructor(readonly seed = 1234) {
    this.generate();
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && x < SIZE_X && z >= 0 && z < SIZE_Z && y >= 0 && y < HEIGHT;
  }

  get(x: number, y: number, z: number): Block {
    if (!this.inBounds(x, y, z)) return y < 0 ? Block.Stone : Block.Air;
    return this.data[x + z * SIZE_X + y * SIZE_X * SIZE_Z] as Block;
  }

  set(x: number, y: number, z: number, b: Block, notify = true, source: ChangeSource = 'local'): void {
    if (!this.inBounds(x, y, z)) return;
    this.data[x + z * SIZE_X + y * SIZE_X * SIZE_Z] = b;
    if (notify) this.listeners.forEach((l) => l(x, y, z, b, source));
  }

  isSolid(x: number, y: number, z: number): boolean {
    // Bordes del mapa: pared invisible para no caerse del mundo.
    if (x < 0 || x >= SIZE_X || z < 0 || z >= SIZE_Z || y < 0) return true;
    return BLOCKS[this.get(x, y, z)].solid;
  }

  // Sustituye el mundo entero (partida guardada o recibida por red) y avisa una sola vez.
  loadData(buf: Uint8Array): void {
    if (buf.length !== this.data.length) return;
    this.data.set(buf);
    // x = -1 indica «todo el mundo ha cambiado».
    this.listeners.forEach((l) => l(-1, 0, 0, Block.Air, 'system'));
  }

  onChange(fn: (x: number, y: number, z: number, b: Block, source: ChangeSource) => void): void {
    this.listeners.push(fn);
  }

  surfaceHeight(x: number, z: number): number {
    for (let y = HEIGHT - 1; y >= 0; y--) if (this.isSolid(x, y, z)) return y + 1;
    return 0;
  }

  private generate(): void {
    const rnd = mulberry32(this.seed);
    for (let x = 0; x < SIZE_X; x++) {
      for (let z = 0; z < SIZE_Z; z++) {
        // Colinas suaves y algunas montañas grandes.
        const hills = fbm(x / 32, z / 32, this.seed);
        const mountains = Math.max(0, fbm(x / 90, z / 90, this.seed + 7) - 0.5) * 2;
        const h = Math.min(HEIGHT - 8, Math.floor(6 + hills * 16 + mountains * mountains * 26));
        for (let y = 0; y < h; y++) {
          let b = Block.Stone;
          if (y === h - 1) b = h <= WATER_LEVEL + 1 ? Block.Sand : Block.Grass;
          else if (y >= h - 3) b = h <= WATER_LEVEL + 1 ? Block.Sand : Block.Dirt;
          this.set(x, y, z, b, false);
        }
        for (let y = h; y < WATER_LEVEL; y++) this.set(x, y, z, Block.Water, false);
      }
    }
    this.generateOres(rnd);
    // Árboles sencillos sobre la hierba.
    for (let i = 0; i < 700; i++) {
      const x = 2 + Math.floor(rnd() * (SIZE_X - 4));
      const z = 2 + Math.floor(rnd() * (SIZE_Z - 4));
      const y = this.surfaceHeight(x, z);
      if (this.get(x, y - 1, z) !== Block.Grass || y + 6 >= HEIGHT) continue;
      for (let t = 0; t < 4; t++) this.set(x, y + t, z, Block.Wood, false);
      for (let dx = -2; dx <= 2; dx++)
        for (let dz = -2; dz <= 2; dz++)
          for (let dy = 3; dy <= 5; dy++) {
            if (Math.abs(dx) + Math.abs(dz) + (dy - 3) > 3) continue;
            if (this.get(x + dx, y + dy, z + dz) === Block.Air) this.set(x + dx, y + dy, z + dz, Block.Leaves, false);
          }
    }
  }

  // Minerales en vetas dentro de la piedra. Cuanto más valioso, más hondo y más raro.
  private generateOres(rnd: () => number): void {
    const area = (SIZE_X * SIZE_Z) / (64 * 64);
    const ores: Array<[Block, number, number, number]> = [
      // bloque, vetas por cada 64x64, altura máxima, tamaño de veta
      [Block.CoalOre, 30, 30, 8],
      [Block.CopperOre, 18, 24, 6],
      [Block.IronOre, 16, 20, 6],
      [Block.LapisOre, 6, 12, 4],
      [Block.RedOre, 8, 10, 5],
      [Block.GoldOre, 5, 10, 4],
      [Block.DiamondOre, 3, 6, 3],
    ];
    for (const [ore, perArea, maxY, size] of ores) {
      for (let i = 0; i < perArea * area; i++) {
        let x = Math.floor(rnd() * SIZE_X), y = 1 + Math.floor(rnd() * (maxY - 1)), z = Math.floor(rnd() * SIZE_Z);
        for (let k = 0; k < size; k++) {
          if (this.get(x, y, z) === Block.Stone) this.set(x, y, z, ore, false);
          x += Math.floor(rnd() * 3) - 1;
          y += Math.floor(rnd() * 3) - 1;
          z += Math.floor(rnd() * 3) - 1;
        }
      }
    }
  }

  // Recorrido de vóxeles (DDA): primer bloque sólido en la dirección de la mirada.
  raycast(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, maxDist: number): RayHit | null {
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
    const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
    const tdx = Math.abs(1 / d.x), tdy = Math.abs(1 / d.y), tdz = Math.abs(1 / d.z);
    let tmx = sx > 0 ? (x + 1 - o.x) * tdx : (o.x - x) * tdx;
    let tmy = sy > 0 ? (y + 1 - o.y) * tdy : (o.y - y) * tdy;
    let tmz = sz > 0 ? (z + 1 - o.z) * tdz : (o.z - z) * tdz;
    let prev: [number, number, number] = [x, y, z];
    let t = 0;
    while (t <= maxDist) {
      if (this.inBounds(x, y, z)) {
        const b = this.get(x, y, z);
        if (BLOCKS[b].solid || isCropBlock(b)) return { hit: [x, y, z], prev };
      }
      prev = [x, y, z];
      if (tmx < tmy && tmx < tmz) { x += sx; t = tmx; tmx += tdx; }
      else if (tmy < tmz) { y += sy; t = tmy; tmy += tdy; }
      else { z += sz; t = tmz; tmz += tdz; }
    }
    return null;
  }
}
