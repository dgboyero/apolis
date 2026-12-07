import * as THREE from 'three';
import { Block } from '../world/blocks';

// Atlas de texturas pixel 16x16 dibujado en un canvas al arrancar. Sin archivos de imagen.
export const TILE = 16;
const COLS = 8;
const ROWS = 4;
export const ATLAS_W = COLS * TILE;
export const ATLAS_H = ROWS * TILE;

// Índices de casillas del atlas. La 0 es blanca: bloques sin textura usan su color plano.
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
    case Block.Furnace:
      return face === 2 ? Tile.FurnaceSide : Tile.FurnaceTop;
    case Block.Sprinkler:
      return Tile.Sprinkler;
    case Block.Pot:
      return face === 0 ? Tile.Farmland : Tile.Pot;
    default:
      return Tile.Flat;
  }
}

// Rectángulo UV de una casilla, con un margen mínimo para que no se cuele la vecina.
export function tileUV(t: Tile): [number, number, number, number] {
  const e = 0.02;
  const col = t % COLS, row = Math.floor(t / COLS);
  const u0 = (col * TILE + e) / ATLAS_W, u1 = ((col + 1) * TILE - e) / ATLAS_W;
  // flipY: la fila 0 del canvas queda arriba (v = 1).
  const v1 = 1 - (row * TILE + e) / ATLAS_H, v0 = 1 - ((row + 1) * TILE - e) / ATLAS_H;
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
  constructor(private img: ImageData, private ox: number, private oy: number) {}
  px(x: number, y: number, c: RGB, k = 1): void {
    if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
    const i = ((this.oy + y) * ATLAS_W + this.ox + x) * 4;
    const d = this.img.data;
    d[i] = Math.max(0, Math.min(255, c[0] * k));
    d[i + 1] = Math.max(0, Math.min(255, c[1] * k));
    d[i + 2] = Math.max(0, Math.min(255, c[2] * k));
    d[i + 3] = 255;
  }
  // Relleno con ruido de brillo (amp = variación máxima).
  noise(c: RGB, amp: number, r: () => number, y0 = 0, y1 = TILE): void {
    for (let y = y0; y < y1; y++) for (let x = 0; x < TILE; x++) this.px(x, y, c, 1 - amp / 2 + r() * amp);
  }
  speckle(c: RGB, n: number, r: () => number, k = 1): void {
    for (let i = 0; i < n; i++) this.px(Math.floor(r() * TILE), Math.floor(r() * TILE), c, k * (0.9 + r() * 0.2));
  }
}

function paintOre(p: Painter, r: () => number, stone: RGB, ore: RGB): void {
  p.noise(stone, 0.22, r);
  const spots = 5;
  for (let s = 0; s < spots; s++) {
    const cx = 2 + Math.floor(r() * 11), cy = 2 + Math.floor(r() * 11);
    p.px(cx, cy, ore, 1);
    p.px(cx + 1, cy, ore, 0.85);
    p.px(cx, cy + 1, ore, 0.75);
    if (r() < 0.6) p.px(cx + 1, cy + 1, ore, 0.65);
    p.px(cx, cy, [255, 255, 255], 0.55 + (ore[0] + ore[1] + ore[2]) / 1700);
  }
}

let atlas: THREE.CanvasTexture | null = null;

export function getBlockAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(ATLAS_W, ATLAS_H);
  const at = (t: Tile) => new Painter(img, (t % COLS) * TILE, Math.floor(t / COLS) * TILE);
  const r = rng(20261207);

  const grass = hex(0x5cb85c), dirt = hex(0x8b5a2b), stone = hex(0x8a8a8a);

  at(Tile.Flat).noise([255, 255, 255], 0, r);

  const gt = at(Tile.GrassTop);
  gt.noise(grass, 0.25, r);
  gt.speckle(hex(0x7ed07e), 14, r);
  gt.speckle(hex(0x3f8f3f), 14, r);

  const gs = at(Tile.GrassSide);
  gs.noise(dirt, 0.25, r);
  for (let x = 0; x < TILE; x++) {
    const h = 3 + Math.floor(r() * 3);
    for (let y = 0; y < h; y++) gs.px(x, y, grass, 0.85 + r() * 0.25);
  }
  gs.speckle(hex(0x6b4220), 8, r);

  const d = at(Tile.Dirt);
  d.noise(dirt, 0.28, r);
  d.speckle(hex(0x6b4220), 14, r);
  d.speckle(hex(0xa8743e), 8, r);

  const st = at(Tile.Stone);
  st.noise(stone, 0.2, r);
  st.speckle(hex(0x6c6c6c), 22, r);
  st.speckle(hex(0xa4a4a4), 12, r);

  const sa = at(Tile.Sand);
  sa.noise(hex(0xe6d690), 0.12, r);
  sa.speckle(hex(0xcdbb72), 16, r);
  sa.speckle(hex(0xf6ebb8), 10, r);

  // Tronco: vetas verticales.
  const ws = at(Tile.WoodSide);
  const bark = hex(0x6b4226);
  for (let x = 0; x < TILE; x++) {
    const k = x % 4 === 0 ? 0.7 : x % 4 === 2 ? 0.88 : 1;
    for (let y = 0; y < TILE; y++) ws.px(x, y, bark, k * (0.92 + r() * 0.16));
  }
  // Tronco por arriba: anillos.
  const wt = at(Tile.WoodTop);
  const ring = hex(0xb08050);
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const dd = Math.hypot(x - 7.5, y - 7.5);
      if (dd > 7) wt.px(x, y, bark, 0.9 + r() * 0.1);
      else wt.px(x, y, ring, Math.floor(dd) % 3 === 0 ? 0.75 : 0.95 + r() * 0.08);
    }

  const lv = at(Tile.Leaves);
  lv.noise(hex(0x3e8e41), 0.3, r);
  lv.speckle(hex(0x2a6a2c), 30, r);
  lv.speckle(hex(0x62b865), 16, r);

  // Tablones: cuatro tablas con juntas desplazadas.
  const pl = at(Tile.Planks);
  const plank = hex(0xc8a165);
  for (let y = 0; y < TILE; y++) {
    const row = Math.floor(y / 4);
    const seam = row % 2 === 0 ? 5 : 12;
    for (let x = 0; x < TILE; x++) {
      const edge = y % 4 === 3 || x === seam;
      pl.px(x, y, plank, edge ? 0.68 : 0.93 + r() * 0.12);
    }
  }

  // Tierra de cultivo: surcos.
  const fl = at(Tile.Farmland);
  const wfl = at(Tile.WetFarmland);
  const farm = hex(0x6e4a2a), wet = hex(0x4a3020);
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const k = y % 4 === 0 ? 0.65 : y % 4 === 1 ? 0.85 : 1;
      fl.px(x, y, farm, k * (0.9 + r() * 0.2));
      wfl.px(x, y, wet, k * (0.9 + r() * 0.2));
    }

  paintOre(at(Tile.Coal), r, stone, hex(0x202020));
  paintOre(at(Tile.Copper), r, stone, hex(0xd8783a));
  paintOre(at(Tile.Iron), r, stone, hex(0xe2c4a0));
  paintOre(at(Tile.Gold), r, stone, hex(0xffd21f));
  paintOre(at(Tile.Lapis), r, stone, hex(0x2456d0));
  paintOre(at(Tile.Red), r, stone, hex(0xe0102a));
  paintOre(at(Tile.Diamond), r, stone, hex(0x5ff5f0));

  // Horno: piedra oscura con boca de fuego en los lados.
  const fs = at(Tile.FurnaceSide), ft = at(Tile.FurnaceTop);
  const dark = hex(0x5a5a5a);
  fs.noise(dark, 0.2, r);
  ft.noise(dark, 0.2, r);
  for (let y = 7; y < 13; y++) for (let x = 4; x < 12; x++) fs.px(x, y, y > 9 ? hex(0xff8a1f) : hex(0x1c1c1c), y > 9 ? 0.85 + r() * 0.3 : 1);
  for (let x = 0; x < TILE; x++) { fs.px(x, 0, dark, 0.6); fs.px(x, 15, dark, 0.6); }
  // Aspersor: cobre con una cruz de agua.
  const sp = at(Tile.Sprinkler);
  sp.noise(hex(0xc8733f), 0.25, r);
  for (let i = 3; i < 13; i++) { sp.px(i, 7, hex(0x7fd0ff)); sp.px(7, i, hex(0x7fd0ff)); }
  sp.px(7, 7, [255, 255, 255]);
  // Maceta: barro cocido con una franja.
  const pot = at(Tile.Pot);
  pot.noise(hex(0xb5562f), 0.18, r);
  for (let x = 0; x < TILE; x++) { pot.px(x, 2, hex(0x8a3d1f)); pot.px(x, 3, hex(0x8a3d1f)); }

  ctx.putImageData(img, 0, 0);
  atlas = pixelTexture(canvas);
  return atlas;
}

// Textura de agua que se repite por bloque. Se anima moviendo su offset (sin shader propio).
export function makeWaterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(TILE, TILE);
  const base = hex(0x3a7bd5);
  const r = rng(77);
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      // Ondas suaves y algún brillo, periódicas para que no se vean costuras.
      const w = Math.sin(((x + y * 0.5) / TILE) * Math.PI * 4) * 0.5 + 0.5;
      let k = 0.88 + w * 0.16 + r() * 0.04;
      if (w > 0.93 && r() < 0.5) k = 1.35;
      const i = (y * TILE + x) * 4;
      img.data[i] = Math.min(255, base[0] * k);
      img.data[i + 1] = Math.min(255, base[1] * k);
      img.data[i + 2] = Math.min(255, base[2] * k);
      img.data[i + 3] = 255;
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
