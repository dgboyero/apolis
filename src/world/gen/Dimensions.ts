import { Block } from '../blocks';
import { valueNoise } from '../noise';
import {
  Biome, CHUNK, Dim, WORLD_HEIGHT, chunkIndex, dimBounds, dimCenter,
  type ChunkGen, type ColumnSample,
} from './ChunkGen';
import { stampPortal, type BlockWriter, type DimensionPlace, type PortalDim } from '../../dims/PortalShape';

type Surface = {
  bottom: number;
  bed: number;
  h: number;
  top: Block;
  cap: Block;
  base: Block;
};

type Site = {
  x: number;
  z: number;
  y: number;
  rx: number;
  rz: number;
  kind: string;
  label: string;
  block: Block;
  boss: boolean;
};

function land(h: number, top: Block, base = top, bottom = 0): Surface {
  return { bottom, bed: h, h, top, cap: top, base };
}

function basin(bed: number, h: number, top: Block, base: Block): Surface {
  return { bottom: 0, bed, h, top, cap: base, base };
}

function hash(x: number, z: number, seed: number): number {
  let n = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1597334677);
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

function box(put: BlockWriter, x0: number, y: number, z0: number, x1: number, z1: number, block: Block): void {
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) put(x, y, z, block);
  }
}

function hall(put: BlockWriter, s: Site, wall: Block, trim: Block, height: number, roof: boolean): void {
  for (let dz = -s.rz; dz <= s.rz; dz++) {
    for (let dx = -s.rx; dx <= s.rx; dx++) {
      const x = s.x + dx;
      const z = s.z + dz;
      const rim = Math.abs(dx) === s.rx || Math.abs(dz) === s.rz;
      put(x, s.y - 1, z, trim);
      if (rim) {
        for (let dy = 0; dy < height; dy++) {
          const gate = Math.abs(dz) === s.rz && Math.abs(dx) <= 1 && dy < 4;
          const window = dy === 3 && (dx + dz) % 4 === 0 && Math.abs(dx) > 2;
          if (!gate) put(x, s.y + dy, z, window ? Block.Glass : dy === height - 1 ? trim : wall);
        }
        if (!roof && (dx + dz) % 2 === 0) put(x, s.y + height, z, wall);
      }
      if (roof) put(x, s.y + height, z, trim);
    }
  }
}

function towers(put: BlockWriter, s: Site, wall: Block, trim: Block, height: number): void {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = s.x + sx * (s.rx - 2);
      const z = s.z + sz * (s.rz - 2);
      for (let dy = 0; dy < height; dy++) {
        const block = dy === height - 1 ? trim : wall;
        box(put, x - 1, s.y + dy, z - 1, x + 1, z + 1, block);
      }
    }
  }
}

function house(put: BlockWriter, s: Site, wall: Block, roof: Block): void {
  hall(put, s, wall, roof, 5, true);
  for (let step = 0; step < s.rx; step++) {
    const reach = s.rx - step;
    const y = s.y + 5 + step;
    for (let z = s.z - s.rz - 1; z <= s.z + s.rz + 1; z++) {
      put(s.x - reach, y, z, roof);
      put(s.x + reach, y, z, roof);
    }
    for (const side of [-1, 1]) {
      box(put, s.x - reach + 1, y, s.z + side * s.rz, s.x + reach - 1, s.z + side * s.rz, wall);
    }
  }
  for (let z = s.z - s.rz - 1; z <= s.z + s.rz + 1; z++) put(s.x, s.y + 5 + s.rx, z, roof);
}

abstract class DimensionGen implements ChunkGen {
  private readonly center;
  private readonly bounds;
  protected readonly sites: Site[] = [];

  protected constructor(
    readonly dim: PortalDim,
    protected readonly seed: number,
    private readonly biome: Biome,
    private readonly arrivalY: number,
    private readonly arrivalBlock: Block,
  ) {
    this.center = dimCenter(dim);
    this.bounds = dimBounds(dim);
  }

  protected noise(x: number, z: number, scale: number, salt: number): number {
    return valueNoise(x / scale, z / scale, this.seed + salt);
  }

  protected addSite(
    kind: string, label: string, x: number, z: number, y: number,
    rx: number, rz: number, block: Block, boss = false,
  ): void {
    const jitterX = Math.floor(hash(x, z, this.seed) * 7) - 3;
    const jitterZ = Math.floor(hash(z, x, this.seed + 71) * 7) - 3;
    this.sites.push({ kind, label, x: x + jitterX, z: z + jitterZ, y, rx, rz, block, boss });
  }

  places(): DimensionPlace[] {
    const places: DimensionPlace[] = [{
      id: `${this.dim}:arrival`, kind: 'arrival', label: 'Llegada',
      x: this.center.x + 0.5, y: this.arrivalY, z: this.center.z + 0.5,
    }];
    for (const [index, site] of this.sites.entries()) {
      const x = this.center.x + site.x + 0.5;
      const z = this.center.z + site.z + 0.5;
      places.push({ id: `${this.dim}:${site.kind}:${index}`, kind: site.kind, label: site.label, x, y: site.y, z });
      if (site.boss) {
        places.push({ id: `${this.dim}:boss`, kind: 'boss', label: `Jefe de ${site.label.toLowerCase()}`, x, y: site.y, z });
      }
    }
    return places;
  }

  protected abstract terrain(x: number, z: number): Surface;
  protected abstract build(site: Site, put: BlockWriter): void;
  protected decorateColumn(_x: number, _z: number, _ground: Surface, _put: BlockWriter): void {}
  protected plant(_x: number, _y: number, _z: number, _size: number, _put: BlockWriter): void {}

  private ground(x: number, z: number): Surface {
    const natural = this.terrain(x, z);
    const centerDist = Math.max(Math.abs(x), Math.abs(z));
    if (centerDist <= 6) return land(this.arrivalY, this.arrivalBlock, natural.base, natural.bottom);
    if (centerDist < 13 && natural.h > 0) {
      const h = Math.round(this.arrivalY + (natural.h - this.arrivalY) * (centerDist - 6) / 7);
      if (h > natural.h) return land(h, this.arrivalBlock, natural.base, natural.bottom);
      if (natural.bed === natural.h) return land(h, natural.top, natural.base, natural.bottom);
    }
    for (const site of this.sites) {
      const distance = Math.max(Math.abs(x - site.x) - site.rx, Math.abs(z - site.z) - site.rz);
      if (distance <= 2) return land(site.y, site.block, natural.base, natural.bottom);
      if (distance < 7 && natural.bed === natural.h && natural.h > 0) {
        const h = Math.round(site.y + (natural.h - site.y) * (distance - 2) / 5);
        return land(h, natural.top, natural.base, natural.bottom);
      }
    }
    return natural;
  }

  sample(x: number, z: number): ColumnSample {
    x = Math.floor(x);
    z = Math.floor(z);
    const b = this.bounds;
    if (x < b.x0 || x >= b.x1 || z < b.z0 || z >= b.z1) return { h: 0, top: Block.Air, biome: this.biome };
    const { h, top } = this.ground(x - this.center.x, z - this.center.z);
    return { h, top, biome: this.biome };
  }

  generateChunk(cx: number, cz: number, out: Uint8Array): void {
    out.fill(Block.Air);
    const wx = cx * CHUNK;
    const wz = cz * CHUNK;
    const b = this.bounds;
    if (wx < b.x0 || wx >= b.x1 || wz < b.z0 || wz >= b.z1) return;
    const x0 = wx - this.center.x;
    const z0 = wz - this.center.z;
    const x1 = x0 + CHUNK - 1;
    const z1 = z0 + CHUNK - 1;

    const put: BlockWriter = (x, y, z, block) => {
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && y >= 0 && y < WORLD_HEIGHT) {
        out[chunkIndex(x - x0, y, z - z0)] = block;
      }
    };

    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const ground = this.ground(x, z);
        let index = chunkIndex(x - x0, ground.bottom, z - z0);
        for (let y = ground.bottom; y < ground.h; y++, index += CHUNK * CHUNK) {
          out[index] = y >= ground.bed ? ground.top : y === ground.bed - 1 ? ground.cap : ground.base;
        }
        this.decorateColumn(x, z, ground, put);
      }
    }

    if (this.dim !== Dim.Fire) this.plants(x0, z0, x1, z1, put);
    for (const site of this.sites) {
      if (site.x + site.rx + 2 < x0 || site.x - site.rx - 2 > x1
        || site.z + site.rz + 2 < z0 || site.z - site.rz - this.siteReach() > z1) continue;
      this.build(site, put);
    }

    if (x0 <= 3 && x1 >= -3 && z0 <= 3 && z1 >= -4) {
      box(put, -3, this.arrivalY - 1, -4, 3, 3, this.arrivalBlock);
      stampPortal({ x: -1, y: this.arrivalY - 1, z: -3, axis: 'x' }, this.dim, put);
    }
  }

  protected siteReach(): number {
    return 2;
  }

  private plants(x0: number, z0: number, x1: number, z1: number, put: BlockWriter): void {
    const step = this.dim === Dim.Shadow ? 7 : 9;
    for (let gz = Math.floor((z0 - 2) / step); gz <= Math.floor((z1 + 2) / step); gz++) {
      for (let gx = Math.floor((x0 - 2) / step); gx <= Math.floor((x1 + 2) / step); gx++) {
        const size = hash(gx, gz, this.seed + 37);
        if (size < 0.45) continue;
        const x = gx * step + Math.floor(hash(gx, gz, this.seed + 17) * step);
        const z = gz * step + Math.floor(hash(gz, gx, this.seed + 51) * step);
        const wx = x + this.center.x;
        const wz = z + this.center.z;
        if (Math.max(Math.abs(x), Math.abs(z)) <= 9
          || wx < this.bounds.x0 || wx >= this.bounds.x1 || wz < this.bounds.z0 || wz >= this.bounds.z1
          || x < x0 - 2 || x > x1 + 2 || z < z0 - 2 || z > z1 + 2
          || this.sites.some((s) => Math.abs(x - s.x) <= s.rx + 5 && Math.abs(z - s.z) <= s.rz + 5)) continue;
        const ground = this.ground(x, z);
        if (ground.h !== 0 && ground.h === ground.bed && ground.top !== Block.Ice && ground.top !== Block.PackedIce) {
          this.plant(x, ground.h, z, size, put);
        }
      }
    }
  }
}

export class FireGen extends DimensionGen {
  constructor(seed: number) {
    super(Dim.Fire, seed, Biome.Fire, 19, Block.FireBrick);
    this.addSite('fire_fortress', 'Fortaleza de la Brasa', 48, 23, 19, 14, 12, Block.Basalt, true);
    this.addSite('fire_fortress', 'Fortaleza del Humo', -70, -51, 20, 10, 9, Block.Basalt);
    this.addSite('fire_fortress', 'Fortaleza del Rescoldo', 91, -88, 18, 10, 9, Block.Basalt);
  }

  protected terrain(x: number, z: number): Surface {
    const channel = Math.abs(this.noise(x, z, 63, 31) - 0.5);
    const mass = this.noise(x, z, 40, 77);
    const underBridge = this.sites.some((s) =>
      Math.abs(x - s.x) < 9 && z >= s.z - s.rz - 16 && z < s.z - s.rz - 5);
    if (channel < 0.06 || mass < 0.33 || underBridge) {
      return basin(5 + Math.floor(mass * 8), 13, Block.Lava, Block.Basalt);
    }
    return land(15 + Math.floor(mass * 11), channel < 0.1 || this.noise(x, z, 8, 41) > 0.65
      ? Block.Magma : Block.Basalt, Block.Basalt);
  }

  protected decorateColumn(x: number, z: number, ground: Surface, put: BlockWriter): void {
    const roof = 54 + Math.floor(this.noise(x, z, 14, 83) * 6);
    const gx = Math.floor(x / 23);
    const gz = Math.floor(z / 23);
    const nearPlayArea = Math.max(Math.abs(x), Math.abs(z)) < 10 || this.sites.some((s) =>
      Math.abs(x - s.x) < s.rx + 4 && z >= s.z - s.rz - 21 && z <= s.z + s.rz + 4);
    const pillar = !nearPlayArea && hash(gx, gz, this.seed) > 0.52
      && (x - gx * 23 - 11) ** 2 + (z - gz * 23 - 11) ** 2 <= 5;
    for (let y = pillar ? ground.h : roof; y < WORLD_HEIGHT; y++) put(x, y, z, Block.Basalt);
  }

  protected siteReach(): number {
    return 21;
  }

  protected build(s: Site, put: BlockWriter): void {
    hall(put, s, Block.FireBrick, Block.Basalt, 7, false);
    towers(put, s, Block.FireBrick, Block.Magma, 11);
    for (let z = s.z - s.rz - 21; z < s.z - s.rz; z++) {
      for (let dx = -2; dx <= 2; dx++) {
        put(s.x + dx, s.y - 1, z, Block.FireBrick);
        for (let dy = 0; dy < 4; dy++) put(s.x + dx, s.y + dy, z, Block.Air);
        if (Math.abs(dx) === 2) put(s.x + dx, s.y, z, Block.Basalt);
      }
      if ((z - s.z) % 6 === 0) {
        for (let y = 10; y < s.y - 1; y++) put(s.x, y, z, Block.Basalt);
      }
    }
    if (s.boss) hall(put, { ...s, rx: 5, rz: 5 }, Block.FireBrick, Block.Magma, 6, true);
  }
}

export class IceGen extends DimensionGen {
  constructor(seed: number) {
    super(Dim.Ice, seed, Biome.Ice, 23, Block.PackedIce);
    this.addSite('ice_castle', 'Castillo de la Escarcha', 57, -42, 24, 16, 13, Block.PackedIce, true);
  }

  protected terrain(x: number, z: number): Surface {
    const mass = this.noise(x, z, 62, 137);
    const peak = Math.max(0, this.noise(x, z, 32, 113) - 0.57);
    if (mass < 0.33) return basin(5 + Math.floor(mass * 18), 14, Block.Ice, Block.PackedIce);
    const h = 15 + Math.floor(mass * 11 + peak * peak * 175);
    return land(h, h > 29 ? Block.PackedIce : Block.Snow, Block.PackedIce);
  }

  protected decorateColumn(x: number, z: number, ground: Surface, put: BlockWriter): void {
    const tunnel = Math.abs(this.noise(x, z, 22, 151) - 0.5) < 0.082;
    if (tunnel) {
      const floor = 6 + Math.floor(this.noise(x, z, 26, 161) * 6);
      for (let y = floor; y < Math.min(floor + 5, ground.bed - 3); y++) put(x, y, z, Block.Air);
    }
    const distance = z - 24;
    if (Math.abs(x + 36) <= 1 && distance >= 0 && distance < 15) {
      const y = Math.max(8, ground.h - 1 - distance);
      for (let clear = y + 1; clear < ground.h; clear++) put(x, clear, z, Block.Air);
      put(x, y, z, Block.PackedIce);
    }
    if (Math.abs(x + 36) <= 5 && z >= 38 && z <= 47) {
      for (let y = 9; y <= 13; y++) put(x, y, z, Block.Air);
    }
  }

  protected plant(x: number, y: number, z: number, size: number, put: BlockWriter): void {
    const h = size > 0.8 ? 6 : 5;
    for (let dy = 0; dy < h; dy++) put(x, y + dy, z, Block.Wood);
    for (let dy = 2; dy <= h; dy++) {
      const radius = dy < 4 ? 2 : dy < h ? 1 : 0;
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const distance = Math.abs(dx) + Math.abs(dz);
          if (distance <= radius && (distance > 0 || dy === h)) {
            put(x + dx, y + dy, z + dz, distance === radius && dy % 2 === 0 ? Block.Snow : Block.PineLeaves);
          }
        }
      }
    }
    put(x, y + h + 1, z, Block.Snow);
  }

  protected build(s: Site, put: BlockWriter): void {
    hall(put, s, Block.PackedIce, Block.Ice, 11, false);
    towers(put, s, Block.PackedIce, Block.Snow, 16);
    hall(put, { ...s, rx: 7, rz: 7 }, Block.PackedIce, Block.Ice, 7, true);
  }
}

type Island = { x: number; z: number; r: number; y: number };
type SkyBridge = { from: Island; to: Island; dx: number; dz: number; length2: number };

export class SkyGen extends DimensionGen {
  private readonly islands: Island[];
  private readonly bridges: SkyBridge[];

  constructor(seed: number) {
    super(Dim.Sky, seed, Biome.Sky, 39, Block.SkyStone);
    const major = { x: 0, z: 0, r: 55, y: 39 };
    this.islands = [
      major, { x: 92, z: 9, r: 26, y: 35 }, { x: -79, z: -38, r: 22, y: 34 },
      { x: 31, z: -91, r: 24, y: 43 }, { x: -12, z: 92, r: 22, y: 41 },
      { x: 133, z: 81, r: 28, y: 40 }, { x: -131, z: -99, r: 20, y: 46 },
      { x: -96, z: 64, r: 22, y: 38 }, { x: 123, z: -102, r: 22, y: 32 },
      { x: 169, z: -35, r: 18, y: 30 }, { x: -153, z: 103, r: 18, y: 45 },
    ].map((island, index) => index === 0 ? island : {
      ...island,
      x: island.x + Math.floor(hash(index, 1, seed) * 11) - 5,
      z: island.z + Math.floor(hash(index, 2, seed) * 11) - 5,
    });
    this.bridges = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [2, 6], [4, 7]].map(([a, b]) => {
      const from = this.islands[a];
      const to = this.islands[b];
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      return { from, to, dx, dz, length2: dx * dx + dz * dz };
    });
    this.addSite('sky_temple', 'Templo del Alba', 20, -14, 39, 9, 8, Block.SkyStone, true);
  }

  protected terrain(x: number, z: number): Surface {
    let edge = 0;
    let height = 0;
    for (const island of this.islands) {
      const dx = x - island.x;
      const dz = z - island.z;
      const inside = 1 - (dx * dx + dz * dz * 1.13) / (island.r * island.r);
      if (inside <= edge) continue;
      edge = inside;
      height = island.y;
    }
    if (edge === 0) return land(0, Block.Air);
    const h = height + Math.round((this.noise(x, z, 10, 191) - 0.5) * 3);
    return land(h, Block.Grass, Block.SkyStone, Math.max(20, h - 2 - Math.floor(edge * 14)));
  }

  private bridgeY(x: number, z: number): number {
    for (const { from, to, dx, dz, length2 } of this.bridges) {
      const tx = x - from.x;
      const tz = z - from.z;
      const t = (tx * dx + tz * dz) / length2;
      if (t < 0.16 || t > 0.92) continue;
      const cross = tx * dz - tz * dx;
      if (cross * cross <= 2.25 * length2) return Math.floor(from.y + (to.y - from.y) * t) - 1;
    }
    return -1;
  }

  sample(x: number, z: number): ColumnSample {
    const sample = super.sample(x, z);
    const center = dimCenter(Dim.Sky);
    const y = this.bridgeY(Math.floor(x) - center.x, Math.floor(z) - center.z);
    return y >= sample.h ? { h: y + 1, biome: sample.biome, top: Block.Cloud } : sample;
  }

  protected decorateColumn(x: number, z: number, ground: Surface, put: BlockWriter): void {
    const y = this.bridgeY(x, z);
    if (y >= ground.h) put(x, y, z, Block.Cloud);
  }

  protected plant(x: number, y: number, z: number, size: number, put: BlockWriter): void {
    if (size < 0.57 || this.bridgeY(x, z) >= 0) return;
    for (let dy = 0; dy < 4; dy++) put(x, y + dy, z, Block.Wood);
    for (let dy = 3; dy < 6; dy++) {
      const r = dy === 5 ? 1 : 2;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) + Math.abs(dz) <= r && (dy > 3 || dx !== 0 || dz !== 0)) {
            put(x + dx, y + dy, z + dz, Block.Leaves);
          }
        }
      }
    }
  }

  protected build(s: Site, put: BlockWriter): void {
    box(put, s.x - s.rx, s.y - 1, s.z - s.rz, s.x + s.rx, s.z + s.rz, Block.SkyStone);
    for (const dx of [-8, -4, 4, 8]) {
      for (const dz of [-7, 0, 7]) {
        for (let y = s.y; y < s.y + 7; y++) put(s.x + dx, y, s.z + dz, Block.SkyStone);
      }
    }
    box(put, s.x - 9, s.y + 7, s.z - 8, s.x + 9, s.z + 8, Block.Cloud);
    box(put, s.x - 6, s.y + 8, s.z - 5, s.x + 6, s.z + 5, Block.SkyStone);
    box(put, s.x - 3, s.y + 9, s.z - 3, s.x + 3, s.z + 3, Block.Gold);
  }
}

export class SweetGen extends DimensionGen {
  constructor(seed: number) {
    super(Dim.Sweet, seed, Biome.Sweet, 22, Block.Frosting);
    this.addSite('sweet_palace', 'Palacio de la Canela', 50, 37, 24, 14, 12, Block.Frosting, true);
    this.addSite('sweet_house', 'Casa de la Menta', -22, 21, 22, 4, 4, Block.Frosting);
    this.addSite('sweet_house', 'Casa de la Vainilla', -38, 12, 21, 4, 4, Block.Snow);
    this.addSite('sweet_house', 'Casa del Turrón', -21, 40, 23, 4, 4, Block.Frosting);
  }

  protected terrain(x: number, z: number): Surface {
    const hills = this.noise(x, z, 44, 217);
    const river = Math.abs(this.noise(x, z, 79, 229) - 0.5);
    if (river < 0.047) return basin(10 + Math.floor(hills * 3), 15, Block.Water, Block.Gingerbread);
    const bank = Math.min(1, (river - 0.047) * 22);
    return land(15 + Math.floor(bank * (2 + hills * 15)),
      this.noise(x, z, 22, 241) < 0.42 ? Block.Snow : Block.Frosting, Block.Gingerbread);
  }

  protected plant(x: number, y: number, z: number, size: number, put: BlockWriter): void {
    const colors = [Block.RedGift, Block.GreenGift, Block.Candy] as const;
    const h = size > 0.76 ? 5 : 4;
    for (let dy = 0; dy < h; dy++) put(x, y + dy, z, Block.CandyCane);
    for (let dy = h - 2; dy <= h + 1; dy++) {
      const r = dy === h + 1 ? 1 : 2;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) + Math.abs(dz) > r || (dy < h && dx === 0 && dz === 0)) continue;
          const color = colors[Math.floor(hash(x + dx, z + dz, this.seed + dy) * colors.length)];
          put(x + dx, y + dy, z + dz, color);
        }
      }
    }
  }

  protected build(s: Site, put: BlockWriter): void {
    if (!s.boss) {
      house(put, s, Block.Gingerbread, Block.Frosting);
      return;
    }
    hall(put, s, Block.Gingerbread, Block.Frosting, 8, false);
    towers(put, s, Block.CandyCane, Block.RedGift, 12);
    hall(put, { ...s, rx: 7, rz: 6 }, Block.Gingerbread, Block.Frosting, 7, true);
    box(put, s.x - 1, s.y - 1, s.z - s.rz, s.x + 1, s.z + s.rz, Block.Candy);
  }
}

export class ShadowGen extends DimensionGen {
  constructor(seed: number) {
    super(Dim.Shadow, seed, Biome.Shadow, 21, Block.ShadowWood);
    this.addSite('haunted_house', 'Casa del Susurro', -34, -23, 21, 6, 6, Block.ShadowGrass);
    this.addSite('graveyard', 'Cementerio de la Luna', 52, -30, 21, 13, 11, Block.ShadowGrass, true);
  }

  protected terrain(x: number, z: number): Surface {
    return land(15 + Math.floor(this.noise(x, z, 46, 281) * 12), Block.ShadowGrass, Block.Stone);
  }

  protected decorateColumn(x: number, z: number, ground: Surface, put: BlockWriter): void {
    if (Math.max(Math.abs(x), Math.abs(z)) <= 8 || this.sites.some((s) =>
      Math.abs(x - s.x) <= s.rx + 1 && Math.abs(z - s.z) <= s.rz + 1)) return;
    if (hash(x, z, this.seed + 292) < 0.012) put(x, ground.h, z, Block.Pumpkin);
  }

  protected plant(x: number, y: number, z: number, size: number, put: BlockWriter): void {
    const h = size > 0.8 ? 6 : 5;
    const side = hash(x, z, this.seed + 301) > 0.5 ? 1 : -1;
    for (let dy = 0; dy < h; dy++) put(x, y + dy, z, Block.ShadowWood);
    put(x + side, y + h - 3, z, Block.ShadowWood);
    put(x + side * 2, y + h - 2, z, Block.ShadowWood);
    put(x - side, y + h - 2, z - 1, Block.ShadowWood);
    put(x - side, y + h - 1, z - 2, Block.ShadowWood);
  }

  protected build(s: Site, put: BlockWriter): void {
    if (!s.boss) {
      house(put, s, Block.ShadowWood, Block.DarkWood);
      return;
    }
    for (const side of [-1, 1]) {
      for (let dz = -s.rz + 2; dz <= s.rz - 2; dz += 4) {
        for (let dx = 4; dx <= s.rx - 2; dx += 4) {
          const x = s.x + dx * side;
          const z = s.z + dz;
          put(x, s.y, z, Block.Gravel);
          put(x, s.y, z + 1, Block.Stone);
          put(x, s.y + 1, z + 1, Block.Stone);
        }
      }
      for (let z = s.z - s.rz; z <= s.z + s.rz; z++) put(s.x + side * s.rx, s.y, z, Block.MossyStone);
    }
    box(put, s.x - 2, s.y - 1, s.z - s.rz, s.x + 2, s.z + s.rz, Block.Gravel);
    put(s.x - 2, s.y, s.z - s.rz, Block.Pumpkin);
    put(s.x + 2, s.y, s.z - s.rz, Block.Pumpkin);
  }
}
