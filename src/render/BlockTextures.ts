import * as THREE from 'three';
import { Block } from '../world/blocks';
import { Biome } from '../world/gen/ChunkGen';

// Atlas v2 procedural de casillas 16x16 con relleno de 1 px para evitar sangrado.
export const TILE = 16;
const PAD = 1;
const STRIDE = TILE + PAD * 2;
const COLS = 8;
const ROWS = 8;
export const ATLAS_W = COLS * STRIDE;
export const ATLAS_H = ROWS * STRIDE;

// Casillas del atlas. La 0 es blanca para bloques con color plano.
export enum Tile {
  Flat = 0,
  GrassTop,
  GrassSide,
  Dirt,
  Stone,
  Sand,
  WoodSide,
  WoodTop,
  Leaves,
  Planks,
  Farmland,
  WetFarmland,
  Coal,
  Copper,
  Iron,
  Gold,
  Lapis,
  Red,
  Diamond,
  FurnaceSide,
  FurnaceTop,
  Sprinkler,
  Pot,
  DungeonBrick,
  DarkWoodSide,
  DarkWoodTop,
  SnowTop,
  Ice,
  SandstoneTop,
  SandstoneSide,
  CactusTop,
  CactusSide,
  JungleWoodSide,
  JungleWoodTop,
  JungleLeaves,
  PineLeaves,
  SnowGrassSide,
  Gravel,
  CastleStone,
  MossyStone,
  RedCarpet,
  Spikes,
  Sail,
  Lava,
  Basalt,
  Magma,
  FireBrick,
  PackedIce,
  Cloud,
  SkyStone,
  CandyCane,
  Gingerbread,
  Frosting,
  ShadowGrassTop,
  ShadowGrassSide,
  ShadowWoodSide,
  ShadowWoodTop,
  PortalFrame,
  PortalFire,
  PortalIce,
  PortalSky,
  PortalSweet,
  PortalShadow,
}

// Cara: 0 arriba, 1 abajo, 2 lado.
export function tileFor(b: Block, face: 0 | 1 | 2): Tile {
  switch (b) {
    case Block.Grass:
      return face === 0 ? Tile.GrassTop : face === 1 ? Tile.Dirt : Tile.GrassSide;
    case Block.Dirt:
      return Tile.Dirt;
    case Block.Stone:
      return Tile.Stone;
    case Block.Sand:
      return Tile.Sand;
    case Block.Wood:
      return face === 2 ? Tile.WoodSide : Tile.WoodTop;
    case Block.Leaves:
      return Tile.Leaves;
    case Block.Planks:
      return Tile.Planks;
    case Block.Farmland:
      return face === 0 ? Tile.Farmland : Tile.Dirt;
    case Block.WetFarmland:
      return face === 0 ? Tile.WetFarmland : Tile.Dirt;
    case Block.CoalOre:
      return Tile.Coal;
    case Block.CopperOre:
      return Tile.Copper;
    case Block.IronOre:
      return Tile.Iron;
    case Block.GoldOre:
      return Tile.Gold;
    case Block.LapisOre:
      return Tile.Lapis;
    case Block.RedOre:
      return Tile.Red;
    case Block.DiamondOre:
      return Tile.Diamond;
    case Block.DungeonBrick:
      return Tile.DungeonBrick;
    case Block.Snow:
      return Tile.SnowTop;
    case Block.Ice:
      return Tile.Ice;
    case Block.DarkWood:
      return face === 2 ? Tile.DarkWoodSide : Tile.DarkWoodTop;
    case Block.Furnace:
      return face === 2 ? Tile.FurnaceSide : Tile.FurnaceTop;
    case Block.Sprinkler:
      return Tile.Sprinkler;
    case Block.Pot:
      return face === 0 ? Tile.Farmland : Tile.Pot;
    case Block.Sandstone:
      return face === 2 ? Tile.SandstoneSide : Tile.SandstoneTop;
    case Block.Cactus:
      return face === 2 ? Tile.CactusSide : Tile.CactusTop;
    case Block.JungleWood:
      return face === 2 ? Tile.JungleWoodSide : Tile.JungleWoodTop;
    case Block.JungleLeaves:
      return Tile.JungleLeaves;
    case Block.PineLeaves:
      return Tile.PineLeaves;
    case Block.SnowGrass:
      return face === 0 ? Tile.SnowTop : face === 1 ? Tile.Dirt : Tile.SnowGrassSide;
    case Block.Gravel:
      return Tile.Gravel;
    case Block.CastleStone:
      return Tile.CastleStone;
    case Block.MossyStone:
      return Tile.MossyStone;
    case Block.RedCarpet:
      return Tile.RedCarpet;
    case Block.Spikes:
      return Tile.Spikes;
    case Block.Sail:
      return Tile.Sail;
    case Block.Lava:
      return Tile.Lava;
    case Block.Basalt:
      return Tile.Basalt;
    case Block.Magma:
      return Tile.Magma;
    case Block.FireBrick:
      return Tile.FireBrick;
    case Block.PackedIce:
      return Tile.PackedIce;
    case Block.Cloud:
      return Tile.Cloud;
    case Block.SkyStone:
      return Tile.SkyStone;
    case Block.CandyCane:
      return Tile.CandyCane;
    case Block.Gingerbread:
      return Tile.Gingerbread;
    case Block.Frosting:
      return Tile.Frosting;
    case Block.ShadowGrass:
      return face === 0 ? Tile.ShadowGrassTop : face === 1 ? Tile.Dirt : Tile.ShadowGrassSide;
    case Block.ShadowWood:
      return face === 2 ? Tile.ShadowWoodSide : Tile.ShadowWoodTop;
    case Block.PortalFrame:
      return Tile.PortalFrame;
    case Block.PortalFire:
      return Tile.PortalFire;
    case Block.PortalIce:
      return Tile.PortalIce;
    case Block.PortalSky:
      return Tile.PortalSky;
    case Block.PortalSweet:
      return Tile.PortalSweet;
    case Block.PortalShadow:
      return Tile.PortalShadow;
    default:
      return Tile.Flat;
  }
}

// Tinte multiplicativo por bioma para hierba y follaje sin duplicar casillas.
export function tintFor(b: Block, biome: number): number {
  const isGrass = b === Block.Grass;
  const isLeaf = b === Block.Leaves || b === Block.JungleLeaves || b === Block.PineLeaves;
  if (!isGrass && !isLeaf) return 0xffffff;
  switch (biome) {
    case Biome.Desert:
      return isGrass ? 0xd9cb6e : 0xcbc26b;
    case Biome.Beach:
      return isGrass ? 0xd2dc82 : 0xc6d680;
    case Biome.Snow:
    case Biome.Ice:
      return isGrass ? 0xaad8db : 0x9ac8d8;
    case Biome.Jungle:
      return isGrass ? 0xa8f88c : 0x9ef584;
    case Biome.Forest:
      return isGrass ? 0xe0f2d6 : 0xd0ebc4;
    case Biome.Mountains:
      return isGrass ? 0xcad8c2 : 0xbed0b8;
    case Biome.Islands:
    case Biome.Ocean:
      return isGrass ? 0xd8f8b4 : 0xcaf2a6;
    case Biome.Sky:
      return 0xd8ffda;
    case Biome.Sweet:
      return 0xd4ffe8;
    case Biome.Shadow:
      return 0x9e88c4;
    case Biome.Fire:
      return 0xd89c6a;
    default:
      return 0xffffff;
  }
}

// Rectángulo UV de la zona útil de cada casilla, con margen de seguridad.
export function tileUV(t: Tile): [number, number, number, number] {
  const e = 0.02;
  const col = t % COLS;
  const row = Math.floor(t / COLS);
  const x0 = col * STRIDE + PAD;
  const y0 = row * STRIDE + PAD;
  const u0 = (x0 + e) / ATLAS_W;
  const u1 = (x0 + TILE - e) / ATLAS_W;
  const v1 = 1 - (y0 + e) / ATLAS_H;
  const v0 = 1 - (y0 + TILE - e) / ATLAS_H;
  return [u0, v0, u1, v1];
}

type RGB = [number, number, number];
const hex = (h: number): RGB => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Painter {
  private readonly ox: number;
  private readonly oy: number;

  constructor(private img: ImageData, col: number, row: number) {
    this.ox = col * STRIDE + PAD;
    this.oy = row * STRIDE + PAD;
  }

  px(x: number, y: number, c: RGB, k = 1): void {
    if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
    const i = ((this.oy + y) * ATLAS_W + this.ox + x) * 4;
    const d = this.img.data;
    d[i] = Math.max(0, Math.min(255, c[0] * k));
    d[i + 1] = Math.max(0, Math.min(255, c[1] * k));
    d[i + 2] = Math.max(0, Math.min(255, c[2] * k));
    d[i + 3] = 255;
  }

  mix(x: number, y: number, c: RGB, a: number): void {
    if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
    const i = ((this.oy + y) * ATLAS_W + this.ox + x) * 4;
    const d = this.img.data;
    const inv = 1 - a;
    d[i] = Math.max(0, Math.min(255, d[i] * inv + c[0] * a));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] * inv + c[1] * a));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] * inv + c[2] * a));
    d[i + 3] = 255;
  }

  mul(x: number, y: number, k: number): void {
    if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
    const i = ((this.oy + y) * ATLAS_W + this.ox + x) * 4;
    const d = this.img.data;
    d[i] = Math.max(0, Math.min(255, d[i] * k));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] * k));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] * k));
  }

  noise(c: RGB, amp: number, r: () => number, y0 = 0, y1 = TILE): void {
    for (let y = y0; y < y1; y++) {
      for (let x = 0; x < TILE; x++) {
        this.px(x, y, c, 1 - amp * 0.5 + r() * amp);
      }
    }
  }

  speckle(c: RGB, n: number, r: () => number, k = 1): void {
    for (let i = 0; i < n; i++) {
      this.px(Math.floor(r() * TILE), Math.floor(r() * TILE), c, k * (0.9 + r() * 0.2));
    }
  }

  // Luz suave arriba y a la izquierda, sombra abajo y a la derecha.
  bevel(topK = 1.09, botK = 0.87): void {
    for (let i = 0; i < TILE; i++) {
      this.mul(i, 0, topK);
      this.mul(0, i, (topK + 1) * 0.5);
      this.mul(i, TILE - 1, botK);
      this.mul(TILE - 1, i, (botK + 1) * 0.5);
    }
  }

  // Replica los bordes en el margen de 1 px para evitar líneas entre casillas.
  pad(): void {
    const d = this.img.data;
    const copy = (sx: number, sy: number, dx: number, dy: number) => {
      const si = ((this.oy + sy) * ATLAS_W + this.ox + sx) * 4;
      const di = ((this.oy + dy) * ATLAS_W + this.ox + dx) * 4;
      d[di] = d[si];
      d[di + 1] = d[si + 1];
      d[di + 2] = d[si + 2];
      d[di + 3] = d[si + 3];
    };
    for (let i = 0; i < TILE; i++) {
      copy(i, 0, i, -1);
      copy(i, TILE - 1, i, TILE);
      copy(0, i, -1, i);
      copy(TILE - 1, i, TILE, i);
    }
    copy(0, 0, -1, -1);
    copy(TILE - 1, 0, TILE, -1);
    copy(0, TILE - 1, -1, TILE);
    copy(TILE - 1, TILE - 1, TILE, TILE);
  }
}

function paintOre(p: Painter, r: () => number, stone: RGB, ore: RGB): void {
  p.noise(stone, 0.22, r);
  p.speckle(hex(0x6c6c6c), 16, r);
  for (let s = 0; s < 5; s++) {
    const cx = 2 + Math.floor(r() * 11);
    const cy = 2 + Math.floor(r() * 11);
    p.px(cx, cy, ore, 1.08);
    p.px(cx + 1, cy, ore, 0.88);
    p.px(cx, cy + 1, ore, 0.78);
    if (r() < 0.65) p.px(cx + 1, cy + 1, ore, 0.68);
    p.mix(cx, cy, [255, 255, 255], 0.45);
  }
  p.bevel(1.06, 0.9);
}

function paintWood(side: Painter, top: Painter, r: () => number, bark: RGB, ring: RGB): void {
  for (let x = 0; x < TILE; x++) {
    const ridge = x % 4 === 0 ? 0.72 : x % 4 === 2 ? 0.9 : 1.04;
    for (let y = 0; y < TILE; y++) {
      const knot = ((x * 3 + y) % 17 === 0) ? 0.84 : 1;
      side.px(x, y, bark, ridge * knot * (0.93 + r() * 0.14));
    }
  }
  side.bevel(1.06, 0.88);

  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d > 6.8) {
        top.px(x, y, bark, 0.88 + r() * 0.14);
      } else {
        const darkRing = Math.floor(d) % 2 === 0 ? 0.82 : 1.02;
        top.px(x, y, ring, darkRing * (0.94 + r() * 0.1));
      }
    }
  }
  top.bevel(1.05, 0.9);
}

function paintLeaves(p: Painter, r: () => number, base: RGB, dark: RGB, light: RGB): void {
  p.noise(base, 0.24, r);
  for (let y = 0; y < TILE; y += 2) {
    for (let x = 0; x < TILE; x += 2) {
      const pick = r();
      if (pick < 0.28) {
        p.px(x, y, dark, 0.92);
        p.px(x + 1, y + 1, dark, 0.85);
      } else if (pick > 0.74) {
        p.px(x, y, light, 1.05);
        p.px(x + 1, y, light, 0.96);
      }
    }
  }
  p.bevel(1.08, 0.86);
}

function paintBricks(p: Painter, r: () => number, base: RGB, mortar: RGB, moss?: RGB): void {
  p.noise(base, 0.16, r);
  for (let y = 0; y < TILE; y++) {
    const row = Math.floor(y / 4);
    const seam = row % 2 === 0 ? 7 : 3;
    const seam2 = row % 2 === 0 ? 15 : 11;
    for (let x = 0; x < TILE; x++) {
      if (y % 4 === 3 || x === seam || x === seam2) {
        p.px(x, y, mortar, 0.9 + r() * 0.16);
      } else if (y % 4 === 0) {
        p.mul(x, y, 1.1);
      } else if (y % 4 === 2) {
        p.mul(x, y, 0.92);
      }
    }
  }
  if (moss) {
    for (let i = 0; i < 34; i++) {
      const mx = Math.floor(r() * TILE);
      const my = Math.floor(r() * TILE);
      p.mix(mx, my, moss, 0.65 + r() * 0.3);
      if (r() < 0.5) p.mix(mx + 1, my, moss, 0.5);
    }
  }
  p.bevel(1.05, 0.9);
}

function paintPortalSwirl(p: Painter, r: () => number, outer: RGB, mid: RGB, core: RGB): void {
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const dist = Math.hypot(dx, dy) / 10.5;
      const ang = Math.atan2(dy, dx);
      const swirl = Math.sin(ang * 3 + dist * 9) * 0.5 + 0.5;
      if (dist < 0.28) {
        p.px(x, y, core, 0.95 + swirl * 0.2);
      } else if (swirl > 0.52) {
        p.px(x, y, mid, 0.88 + (1 - dist) * 0.3);
      } else {
        p.px(x, y, outer, 0.82 + r() * 0.18);
      }
    }
  }
  p.speckle([255, 255, 255], 10, r, 0.95);
}

let atlas: THREE.CanvasTexture | null = null;

export function getBlockAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(ATLAS_W, ATLAS_H);
  const painters: Painter[] = [];
  const at = (t: Tile): Painter => {
    const p = new Painter(img, t % COLS, Math.floor(t / COLS));
    painters.push(p);
    return p;
  };
  const r = rng(20261207);

  const grass = hex(0x60bd5a);
  const dirt = hex(0x8b5a2b);
  const stone = hex(0x8a8c90);

  at(Tile.Flat).noise([255, 255, 255], 0, r);

  // Hierba y tierra con matices y briznas.
  const gt = at(Tile.GrassTop);
  gt.noise(grass, 0.22, r);
  gt.speckle(hex(0x88dc7c), 18, r);
  gt.speckle(hex(0x3f8f3f), 16, r);
  gt.bevel(1.07, 0.9);

  const gs = at(Tile.GrassSide);
  gs.noise(dirt, 0.24, r);
  gs.speckle(hex(0x6b4220), 12, r);
  for (let x = 0; x < TILE; x++) {
    const h = 3 + ((x * 5 + Math.floor(r() * 3)) % 3);
    for (let y = 0; y < h; y++) {
      gs.px(x, y, grass, y === 0 ? 1.12 : 0.86 + r() * 0.22);
    }
    gs.mul(x, h, 0.78);
  }
  gs.bevel(1.05, 0.88);

  const d = at(Tile.Dirt);
  d.noise(dirt, 0.26, r);
  d.speckle(hex(0x68401e), 16, r);
  d.speckle(hex(0xa87542), 12, r);
  d.bevel(1.06, 0.88);

  // Piedra con pequeñas grietas.
  const st = at(Tile.Stone);
  st.noise(stone, 0.2, r);
  st.speckle(hex(0x686a6e), 22, r);
  st.speckle(hex(0xaaacb0), 14, r);
  for (let x = 3; x < 10; x++) st.mix(x, 6 + (x % 2), hex(0x525458), 0.55);
  for (let x = 7; x < 14; x++) st.mix(x, 12 - (x % 2), hex(0x525458), 0.5);
  st.bevel(1.08, 0.87);

  // Arena con ondas suaves.
  const sa = at(Tile.Sand);
  sa.noise(hex(0xe8d892), 0.1, r);
  for (let y = 0; y < TILE; y++) {
    const wave = Math.sin((y / TILE) * Math.PI * 4) * 0.06;
    for (let x = 0; x < TILE; x++) sa.mul(x, y, 1 + wave);
  }
  sa.speckle(hex(0xcab66e), 14, r);
  sa.speckle(hex(0xfbf0be), 12, r);
  sa.bevel(1.05, 0.92);

  paintWood(at(Tile.WoodSide), at(Tile.WoodTop), r, hex(0x6b4226), hex(0xb88956));
  paintLeaves(at(Tile.Leaves), r, hex(0x429644), hex(0x28662a), hex(0x6ec96c));

  // Tablones con juntas y vetas.
  const pl = at(Tile.Planks);
  const plank = hex(0xcba468);
  for (let y = 0; y < TILE; y++) {
    const row = Math.floor(y / 4);
    const seam = row % 2 === 0 ? 5 : 12;
    for (let x = 0; x < TILE; x++) {
      const edge = y % 4 === 3 || x === seam;
      const hi = y % 4 === 0 ? 1.09 : 1;
      pl.px(x, y, plank, edge ? 0.64 : hi * (0.93 + r() * 0.12));
    }
  }
  pl.bevel(1.05, 0.9);

  // Tierra de cultivo seca y regada.
  const fl = at(Tile.Farmland);
  const wfl = at(Tile.WetFarmland);
  const farm = hex(0x6e4a2a);
  const wet = hex(0x462d1e);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const k = y % 4 === 0 ? 0.64 : y % 4 === 1 ? 0.88 : 1.05;
      fl.px(x, y, farm, k * (0.92 + r() * 0.16));
      wfl.px(x, y, wet, k * (0.92 + r() * 0.16));
    }
  }

  paintOre(at(Tile.Coal), r, stone, hex(0x222226));
  paintOre(at(Tile.Copper), r, stone, hex(0xdd7c3e));
  paintOre(at(Tile.Iron), r, stone, hex(0xe6c8a2));
  paintOre(at(Tile.Gold), r, stone, hex(0xffd424));
  paintOre(at(Tile.Lapis), r, stone, hex(0x2658d6));
  paintOre(at(Tile.Red), r, stone, hex(0xe8142e));
  paintOre(at(Tile.Diamond), r, stone, hex(0x5ff7f2));

  // Horno, aspersor y maceta.
  const fs = at(Tile.FurnaceSide);
  const ft = at(Tile.FurnaceTop);
  const dark = hex(0x5c5e62);
  paintBricks(fs, r, dark, hex(0x3a3c40));
  paintBricks(ft, r, dark, hex(0x3e4044));
  for (let y = 7; y < 13; y++) {
    for (let x = 4; x < 12; x++) {
      const ember = y > 9 ? hex(0xff9224) : hex(0x1b1b20);
      fs.px(x, y, ember, y > 9 ? 0.88 + r() * 0.28 : 1);
    }
  }
  const sp = at(Tile.Sprinkler);
  sp.noise(hex(0xc8733f), 0.22, r);
  for (let i = 3; i < 13; i++) {
    sp.px(i, 7, hex(0x7fd4ff));
    sp.px(7, i, hex(0x7fd4ff));
  }
  sp.px(7, 7, [255, 255, 255]);
  sp.bevel(1.1, 0.85);

  const pot = at(Tile.Pot);
  pot.noise(hex(0xb85830), 0.18, r);
  for (let x = 0; x < TILE; x++) {
    pot.px(x, 2, hex(0x883a1c));
    pot.px(x, 3, hex(0x883a1c));
  }
  pot.bevel(1.08, 0.86);

  // Bloques clásicos mejorados.
  paintBricks(at(Tile.DungeonBrick), r, hex(0x4c505c), hex(0x2e313a));
  paintWood(at(Tile.DarkWoodSide), at(Tile.DarkWoodTop), r, hex(0x3b2314), hex(0x70482e));

  const snow = at(Tile.SnowTop);
  snow.noise(hex(0xf2f8fc), 0.07, r);
  snow.speckle(hex(0xd4e8f6), 16, r);
  snow.speckle([255, 255, 255], 16, r);
  snow.bevel(1.04, 0.93);

  const ice = at(Tile.Ice);
  ice.noise(hex(0x9bd7f5), 0.12, r);
  for (let i = 2; i < 13; i++) {
    ice.mix(i, (i + 3) % TILE, [255, 255, 255], 0.55);
    ice.mix(i, (i + 9) % TILE, hex(0xcff2ff), 0.45);
  }
  ice.bevel(1.08, 0.9);

  // Bloques v0.9: Arenisca con capas.
  const ssTop = at(Tile.SandstoneTop);
  ssTop.noise(hex(0xdec98e), 0.14, r);
  ssTop.bevel(1.08, 0.88);
  const ssSide = at(Tile.SandstoneSide);
  const strata = [hex(0xe4d29a), hex(0xd5be82), hex(0xc7ae72), hex(0xdec88e)];
  for (let y = 0; y < TILE; y++) {
    const c = strata[Math.floor(y / 4) % strata.length];
    for (let x = 0; x < TILE; x++) {
      const band = y % 4 === 0 ? 1.07 : y % 4 === 3 ? 0.88 : 1;
      ssSide.px(x, y, c, band * (0.94 + r() * 0.12));
    }
  }
  ssSide.bevel(1.06, 0.88);

  // Cactus con costillas verticales y espinas.
  const cacTop = at(Tile.CactusTop);
  cacTop.noise(hex(0x359640), 0.16, r);
  for (let i = 4; i < 12; i++) {
    cacTop.px(i, 7, hex(0x52b658));
    cacTop.px(7, i, hex(0x52b658));
  }
  cacTop.bevel(1.08, 0.86);

  const cacSide = at(Tile.CactusSide);
  for (let x = 0; x < TILE; x++) {
    const rib = x % 4 === 0 ? 0.72 : x % 4 === 2 ? 1.12 : 0.96;
    for (let y = 0; y < TILE; y++) {
      cacSide.px(x, y, hex(0x2f8f3a), rib * (0.94 + r() * 0.1));
    }
  }
  for (let y = 2; y < TILE; y += 4) {
    for (let x = 2; x < TILE; x += 4) {
      cacSide.px(x, y, hex(0xfff4c8), 1);
      cacSide.px(x + 1, y, hex(0x1f5e26), 0.9);
    }
  }
  cacSide.bevel(1.05, 0.88);

  // Selva y pino.
  paintWood(at(Tile.JungleWoodSide), at(Tile.JungleWoodTop), r, hex(0x5e4724), hex(0xa88652));
  paintLeaves(at(Tile.JungleLeaves), r, hex(0x2e8534), hex(0x1c5922), hex(0x59bd54));
  paintLeaves(at(Tile.PineLeaves), r, hex(0x2f6040), hex(0x1c402c), hex(0x4b855e));

  // Hierba nevada con borde de nieve colgando sobre tierra.
  const sgs = at(Tile.SnowGrassSide);
  sgs.noise(dirt, 0.24, r);
  sgs.speckle(hex(0x6b4220), 10, r);
  for (let x = 0; x < TILE; x++) {
    const h = 4 + ((x * 7 + 1) % 3);
    for (let y = 0; y < h; y++) {
      sgs.px(x, y, hex(0xf0f7fc), y === h - 1 ? 0.86 : 0.98 + r() * 0.05);
    }
    sgs.mul(x, h, 0.78);
  }
  sgs.bevel(1.04, 0.88);

  // Grava de guijarros.
  const grv = at(Tile.Gravel);
  const pebbles = [hex(0x9a9690), hex(0x7c7874), hex(0xb0aca6), hex(0x686460)];
  for (let y = 0; y < TILE; y += 2) {
    for (let x = 0; x < TILE; x += 2) {
      const c = pebbles[Math.floor(r() * pebbles.length)];
      grv.px(x, y, c, 1.08);
      grv.px(x + 1, y, c, 0.96);
      grv.px(x, y + 1, c, 0.92);
      grv.px(x + 1, y + 1, c, 0.8);
    }
  }
  grv.bevel(1.06, 0.88);

  // Piedra de castillo en sillares y piedra con musgo.
  paintBricks(at(Tile.CastleStone), r, hex(0x9fa2a8), hex(0x6a6d74));
  paintBricks(at(Tile.MossyStone), r, hex(0x8c8f92), hex(0x5a5e60), hex(0x4d8a3c));

  // Alfombra roja con cenefa dorada.
  const carp = at(Tile.RedCarpet);
  carp.noise(hex(0xb8222c), 0.14, r);
  for (let i = 0; i < TILE; i++) {
    carp.px(i, 1, hex(0xf0c246), 1);
    carp.px(i, 14, hex(0xf0c246), 1);
    if (i % 2 === 0) {
      carp.px(i, 7, hex(0xd43840), 1);
      carp.px(i, 8, hex(0x8c161e), 1);
    }
  }
  carp.bevel(1.06, 0.88);

  // Pinchos metálicos.
  const spk = at(Tile.Spikes);
  spk.noise(hex(0x52565c), 0.15, r);
  for (let base = 1; base < 14; base += 4) {
    for (let h = 0; h < 11; h++) {
      const w = Math.max(1, 3 - Math.floor(h / 4));
      const ox = base + Math.floor((3 - w) * 0.5);
      for (let k = 0; k < w; k++) {
        spk.px(ox + k, 14 - h, hex(0xd8dee6), k === 0 ? 1.15 : 0.78);
      }
    }
  }
  spk.bevel(1.04, 0.85);

  // Vela de barco tejida con costuras.
  const sail = at(Tile.Sail);
  sail.noise(hex(0xf4f0e4), 0.08, r);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      if (y % 5 === 0 || x === 0 || x === 15) sail.mix(x, y, hex(0xc8bda4), 0.45);
    }
  }
  sail.bevel(1.05, 0.9);

  // Lava, basalto, magma y ladrillo de fuego.
  const lava = at(Tile.Lava);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const w = Math.sin((x * 0.6 + y * 0.4)) * 0.5 + 0.5;
      const c = w > 0.72 ? hex(0xffe14a) : w > 0.3 ? hex(0xff6a00) : hex(0xc82800);
      lava.px(x, y, c, 0.92 + r() * 0.16);
    }
  }

  const bas = at(Tile.Basalt);
  bas.noise(hex(0x3a3438), 0.2, r);
  for (let x = 0; x < TILE; x += 4) {
    for (let y = 0; y < TILE; y++) bas.mul(x, y, 0.78);
  }
  bas.bevel(1.08, 0.82);

  const mag = at(Tile.Magma);
  mag.noise(hex(0x3d2420), 0.2, r);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const crack = Math.abs(Math.sin(x * 0.55 + Math.cos(y * 0.55) * 1.4));
      if (crack < 0.14) mag.px(x, y, hex(0xffdd44), 1.1);
      else if (crack < 0.26) mag.px(x, y, hex(0xff6208), 1);
    }
  }
  mag.bevel(1.05, 0.86);

  paintBricks(at(Tile.FireBrick), r, hex(0x82241a), hex(0xff7424));

  // Hielo azul, nube y piedra del cielo.
  const pIce = at(Tile.PackedIce);
  pIce.noise(hex(0x6bb2e8), 0.12, r);
  for (let i = 0; i < TILE; i++) {
    pIce.mix(i, (i * 2) % TILE, hex(0xc6ecff), 0.45);
    pIce.mix(i, (15 - i) % TILE, hex(0x4b8cc4), 0.35);
  }
  pIce.bevel(1.1, 0.88);

  const cld = at(Tile.Cloud);
  cld.noise([255, 255, 255], 0.05, r);
  for (let y = 11; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) cld.mix(x, y, hex(0xd6e8ff), 0.35 + (y - 11) * 0.1);
  }

  const skySt = at(Tile.SkyStone);
  skySt.noise(hex(0xcfdcf0), 0.12, r);
  for (let i = 1; i < 15; i++) {
    skySt.mix(i, (i + 5) % TILE, hex(0x9cb8e0), 0.45);
    skySt.mix(i, (i + 1) % TILE, [255, 255, 255], 0.45);
  }
  skySt.bevel(1.08, 0.89);

  // Mundo Dulce: bastón, galleta con glaseado y glaseado con virutas.
  const cc = at(Tile.CandyCane);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const band = (x + y) % 6;
      const col = band < 3 ? hex(0xe83848) : [255, 250, 252] as RGB;
      cc.px(x, y, col, band === 0 || band === 3 ? 1.08 : 0.94);
    }
  }
  cc.bevel(1.06, 0.9);

  const gb = at(Tile.Gingerbread);
  gb.noise(hex(0xb5723c), 0.18, r);
  for (let x = 0; x < TILE; x++) {
    const wave = 2 + (x % 4 === 0 ? 1 : 0);
    for (let y = 0; y < wave; y++) gb.px(x, y, hex(0xfff4f8), 1);
  }
  gb.px(4, 8, hex(0xff6b9e));
  gb.px(11, 10, hex(0x5ce1e6));
  gb.px(8, 12, hex(0xffe066));
  gb.bevel(1.06, 0.88);

  const fr = at(Tile.Frosting);
  fr.noise(hex(0xfff0f6), 0.08, r);
  const sprinkles = [hex(0xff5c8a), hex(0x52e0c4), hex(0xffd449), hex(0x8c7bff)];
  for (let i = 0; i < 14; i++) {
    const sx = 1 + Math.floor(r() * 14);
    const sy = 1 + Math.floor(r() * 14);
    const sc = sprinkles[i % sprinkles.length];
    fr.px(sx, sy, sc, 1);
    fr.px(sx + 1, sy, sc, 0.92);
  }
  fr.bevel(1.04, 0.92);

  // Mundo Sombrío: hierba sombría y madera sombría.
  const shTop = at(Tile.ShadowGrassTop);
  shTop.noise(hex(0x4c3a66), 0.22, r);
  shTop.speckle(hex(0x7c5ca8), 14, r);
  shTop.speckle(hex(0x52d68a), 8, r);
  shTop.bevel(1.07, 0.86);

  const shSide = at(Tile.ShadowGrassSide);
  shSide.noise(hex(0x3a2c40), 0.22, r);
  for (let x = 0; x < TILE; x++) {
    const h = 3 + (x % 3);
    for (let y = 0; y < h; y++) shSide.px(x, y, hex(0x5a427c), 0.9 + r() * 0.2);
  }
  shSide.bevel(1.06, 0.86);

  paintWood(at(Tile.ShadowWoodSide), at(Tile.ShadowWoodTop), r, hex(0x2c2236), hex(0x5b4670));

  // Marco de portal con runas brillantes.
  const pf = at(Tile.PortalFrame);
  pf.noise(hex(0x2a1a4a), 0.18, r);
  for (let i = 2; i < 14; i++) {
    pf.px(i, 2, hex(0x452c78));
    pf.px(i, 13, hex(0x452c78));
    pf.px(2, i, hex(0x452c78));
    pf.px(13, i, hex(0x452c78));
  }
  const rune: Array<[number, number]> = [
    [6, 5], [7, 5], [8, 5], [9, 5], [7, 6], [8, 7], [7, 8], [6, 9], [7, 10], [8, 10], [9, 10],
  ];
  for (const [rx, ry] of rune) pf.px(rx, ry, hex(0xb87cff), 1.15);
  pf.bevel(1.1, 0.82);

  // Cinco portales con remolino brillante.
  paintPortalSwirl(at(Tile.PortalFire), r, hex(0x9e1b00), hex(0xff7700), hex(0xfff08a));
  paintPortalSwirl(at(Tile.PortalIce), r, hex(0x1f6fa8), hex(0x74d8ff), hex(0xe8fbff));
  paintPortalSwirl(at(Tile.PortalSky), r, hex(0x5aa8ff), hex(0xfff18c), [255, 255, 255]);
  paintPortalSwirl(at(Tile.PortalSweet), r, hex(0xd94892), hex(0xff94cc), hex(0xc6ffe8));
  paintPortalSwirl(at(Tile.PortalShadow), r, hex(0x3a145c), hex(0x9b48c8), hex(0x64f0a8));

  for (const p of painters) p.pad();

  ctx.putImageData(img, 0, 0);
  atlas = pixelTexture(canvas);
  return atlas;
}

// Textura de agua periódica que se anima desplazando su offset UV.
export function makeWaterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(TILE, TILE);
  const base = hex(0x3a7bd5);
  const r = rng(77);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const w = Math.sin(((x + y * 0.5) / TILE) * Math.PI * 4) * 0.5 + 0.5;
      let k = 0.86 + w * 0.18 + r() * 0.04;
      if (w > 0.92 && r() < 0.55) k = 1.38;
      const i = (y * TILE + x) * 4;
      img.data[i] = Math.min(255, base[0] * k);
      img.data[i + 1] = Math.min(255, base[1] * k);
      img.data[i + 2] = Math.min(255, base[2] * k);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = pixelTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Textura de lava periódica para animar igual que el agua con offset UV.
export function makeLavaTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(TILE, TILE);
  const r = rng(133);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const a = Math.sin((x / TILE) * Math.PI * 2) * Math.cos((y / TILE) * Math.PI * 2);
      const b = Math.sin(((x + y) / TILE) * Math.PI * 4) * 0.5 + 0.5;
      const v = a * 0.4 + b * 0.6;
      const c = v > 0.65 ? hex(0xffe652) : v > 0.25 ? hex(0xff6208) : hex(0xb52208);
      const k = 0.92 + r() * 0.14;
      const i = (y * TILE + x) * 4;
      img.data[i] = Math.min(255, c[0] * k);
      img.data[i + 1] = Math.min(255, c[1] * k);
      img.data[i + 2] = Math.min(255, c[2] * k);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = pixelTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Textura periódica de remolino para portales animados con offset UV.
export function makePortalTexture(colorHex = 0x9b59b6): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(TILE, TILE);
  const base = hex(colorHex);
  const r = rng(colorHex ^ 409);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const w1 = Math.sin((x / TILE) * Math.PI * 4 + (y / TILE) * Math.PI * 2);
      const w2 = Math.cos((y / TILE) * Math.PI * 4 - (x / TILE) * Math.PI * 2);
      const k = 0.72 + (w1 * 0.25 + w2 * 0.25 + 0.5) * 0.55 + r() * 0.08;
      const i = (y * TILE + x) * 4;
      img.data[i] = Math.min(255, base[0] * k + (k > 1.2 ? 40 : 0));
      img.data[i + 1] = Math.min(255, base[1] * k + (k > 1.2 ? 40 : 0));
      img.data[i + 2] = Math.min(255, base[2] * k + (k > 1.2 ? 40 : 0));
      img.data[i + 3] = 225;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = pixelTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function pixelTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
