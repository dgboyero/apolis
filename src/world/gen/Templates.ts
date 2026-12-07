import { Block } from '../blocks';
import { mulberry32 } from '../noise';

export const KEEP = 255;
export const MAX_TEMPLATE_W = 48;
export const MAX_TEMPLATE_H = 40;

export type TemplateSpawnKind = 'monster' | 'boss' | 'helper' | 'villager' | 'trader';

export interface TemplateChest {
  x: number;
  y: number;
  z: number;
  loot: string;
}

export interface TemplateSpawn {
  x: number;
  y: number;
  z: number;
  kind: TemplateSpawnKind;
}

export interface Template {
  name: string;
  sx: number;
  sy: number;
  sz: number;
  // Altura local que se alinea con el suelo o el nivel del agua.
  groundY: number;
  // Si es cierto, se rellena piedra bajo las columnas solidas al estampar.
  support: boolean;
  blocks: Uint8Array;
  chests: TemplateChest[];
  spawns: TemplateSpawn[];
}

export type TemplateKind =
  | 'castle_small'
  | 'castle_medium'
  | 'castle_big'
  | 'pyramid'
  | 'ice_castle'
  | 'jungle_temple'
  | 'pirate_ship'
  | 'village_meadow'
  | 'village_desert'
  | 'village_snow'
  | 'village_jungle'
  | 'dungeon';

export function templateIndex(sx: number, sz: number, x: number, y: number, z: number): number {
  return x + z * sx + y * sx * sz;
}

// Constructor de plantillas de bloques con utilidades geometricas.
export class TemplateBuilder {
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly blocks: Uint8Array;
  readonly chests: TemplateChest[] = [];
  readonly spawns: TemplateSpawn[] = [];
  private readonly name: string;
  private readonly groundY: number;
  private readonly support: boolean;

  constructor(name: string, sx: number, sy: number, sz: number, groundY: number, support = true) {
    this.name = name;
    this.sx = Math.min(MAX_TEMPLATE_W, Math.max(1, sx));
    this.sy = Math.min(MAX_TEMPLATE_H, Math.max(1, sy));
    this.sz = Math.min(MAX_TEMPLATE_W, Math.max(1, sz));
    this.groundY = groundY;
    this.support = support;
    this.blocks = new Uint8Array(this.sx * this.sy * this.sz);
    this.blocks.fill(KEEP);
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && x < this.sx && y >= 0 && y < this.sy && z >= 0 && z < this.sz;
  }

  set(x: number, y: number, z: number, b: number): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (!this.inBounds(ix, iy, iz)) return;
    this.blocks[templateIndex(this.sx, this.sz, ix, iy, iz)] = b;
  }

  get(x: number, y: number, z: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (!this.inBounds(ix, iy, iz)) return KEEP;
    return this.blocks[templateIndex(this.sx, this.sz, ix, iy, iz)];
  }

  fill(b: number): void {
    this.blocks.fill(b);
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: number): void {
    const minX = Math.max(0, Math.min(x0, x1));
    const maxX = Math.min(this.sx - 1, Math.max(x0, x1));
    const minY = Math.max(0, Math.min(y0, y1));
    const maxY = Math.min(this.sy - 1, Math.max(y0, y1));
    const minZ = Math.max(0, Math.min(z0, z1));
    const maxZ = Math.min(this.sz - 1, Math.max(z0, z1));
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          this.blocks[templateIndex(this.sx, this.sz, x, y, z)] = b;
        }
      }
    }
  }

  hollowBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    b: number,
    interior: number = Block.Air,
  ): void {
    this.box(x0, y0, z0, x1, y1, z1, b);
    const minX = Math.min(x0, x1) + 1;
    const maxX = Math.max(x0, x1) - 1;
    const minY = Math.min(y0, y1) + 1;
    const maxY = Math.max(y0, y1) - 1;
    const minZ = Math.min(z0, z1) + 1;
    const maxZ = Math.max(z0, z1) - 1;
    if (minX <= maxX && minY <= maxY && minZ <= maxZ) {
      this.box(minX, minY, minZ, maxX, maxY, maxZ, interior);
    }
  }

  cylinder(
    cx: number,
    y0: number,
    cz: number,
    radius: number,
    height: number,
    b: number,
    hollow = false,
  ): void {
    const r = Math.ceil(radius);
    const r2 = radius * radius;
    const inner2 = Math.max(0, (radius - 1.05) * (radius - 1.05));
    for (let dy = 0; dy < height; dy++) {
      const y = y0 + dy;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const d2 = dx * dx + dz * dz;
          if (d2 > r2) continue;
          if (hollow && dy > 0 && dy < height - 1 && d2 < inner2) {
            this.set(cx + dx, y, cz + dz, Block.Air);
          } else {
            this.set(cx + dx, y, cz + dz, b);
          }
        }
      }
    }
  }

  stairs(
    x0: number,
    y0: number,
    z0: number,
    dx: number,
    dz: number,
    steps: number,
    b: number,
    clearHeight = 3,
  ): void {
    for (let i = 0; i < steps; i++) {
      const x = x0 + dx * i;
      const y = y0 + i;
      const z = z0 + dz * i;
      this.set(x, y, z, b);
      for (let c = 1; c <= clearHeight; c++) {
        this.set(x, y + c, z, Block.Air);
      }
    }
  }

  battlements(x0: number, y: number, z0: number, x1: number, z1: number, b: number): void {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minZ = Math.min(z0, z1);
    const maxZ = Math.max(z0, z1);
    for (let x = minX; x <= maxX; x++) {
      if ((x - minX) % 2 === 0) {
        this.set(x, y, minZ, b);
        this.set(x, y, maxZ, b);
      }
    }
    for (let z = minZ; z <= maxZ; z++) {
      if ((z - minZ) % 2 === 0) {
        this.set(minX, y, z, b);
        this.set(maxX, y, z, b);
      }
    }
  }

  window(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    axis: 'x' | 'z',
    b: number = Block.Glass,
  ): void {
    for (let dy = 0; dy < height; dy++) {
      for (let i = 0; i < width; i++) {
        const wx = axis === 'x' ? x + i : x;
        const wz = axis === 'z' ? z + i : z;
        this.set(wx, y + dy, wz, b);
      }
    }
  }

  addChest(x: number, y: number, z: number, loot: string): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (!this.inBounds(ix, iy, iz)) return;
    this.set(ix, iy, iz, Block.Chest);
    this.set(ix, iy + 1, iz, Block.Air);
    this.chests.push({ x: ix, y: iy, z: iz, loot });
  }

  addSpawn(x: number, y: number, z: number, kind: TemplateSpawnKind): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (!this.inBounds(ix, iy, iz)) return;
    this.set(ix, iy, iz, Block.Air);
    this.set(ix, iy + 1, iz, Block.Air);
    this.spawns.push({ x: ix, y: iy, z: iz, kind });
  }

  build(): Template {
    return {
      name: this.name,
      sx: this.sx,
      sy: this.sy,
      sz: this.sz,
      groundY: this.groundY,
      support: this.support,
      blocks: this.blocks,
      chests: this.chests,
      spawns: this.spawns,
    };
  }
}

// Castillo configurable en tres tamanos con foso, puente, torres con escalera y salon del trono.
function buildCastle(size: 'small' | 'medium' | 'big', seed: number): Template {
  const rnd = mulberry32(seed ^ 0x2468ace1);
  const keepSize = size === 'small' ? 21 : size === 'medium' ? 31 : 41;
  const moat = 2;
  const total = keepSize + moat * 2;
  const wallH = size === 'small' ? 6 : size === 'medium' ? 8 : 10;
  const towerH = wallH + (size === 'small' ? 4 : size === 'medium' ? 6 : 8);
  const sy = towerH + 6;
  const groundY = 2;

  const tb = new TemplateBuilder(`castle_${size}`, total, sy, total, groundY, true);
  const roundTowers = rnd() < 0.5;
  const cx = Math.floor(total / 2);
  const cz = Math.floor(total / 2);
  const x0 = moat;
  const x1 = total - 1 - moat;
  const z0 = moat;
  const z1 = total - 1 - moat;

  // Foso de agua rodeando las murallas.
  tb.box(0, 0, 0, total - 1, 0, total - 1, Block.CastleStone);
  tb.box(0, 1, 0, total - 1, 1, total - 1, Block.Water);
  tb.box(0, groundY, 0, total - 1, sy - 1, total - 1, Block.Air);

  // Plataforma del patio dentro del foso.
  tb.box(x0, 0, z0, x1, groundY - 1, z1, Block.CastleStone);
  tb.box(x0 + 1, groundY - 1, z0 + 1, x1 - 1, groundY - 1, z1 - 1, Block.Grass);
  tb.box(cx - 2, groundY - 1, cz - 2, cx + 2, groundY - 1, z1 - 1, Block.Gravel);

  // Murallas perimetrales con almenas y ventanas.
  tb.hollowBox(x0, groundY, z0, x1, groundY + wallH - 1, z1, Block.CastleStone, Block.Air);
  tb.box(x0 + 1, groundY + wallH - 1, z0 + 1, x1 - 1, groundY + wallH - 1, z1 - 1, Block.Air);
  // Camino de ronda superior.
  tb.box(x0, groundY + wallH - 1, z0, x1, groundY + wallH - 1, z0 + 1, Block.CastleStone);
  tb.box(x0, groundY + wallH - 1, z1 - 1, x1, groundY + wallH - 1, z1, Block.CastleStone);
  tb.box(x0, groundY + wallH - 1, z0, x0 + 1, groundY + wallH - 1, z1, Block.CastleStone);
  tb.box(x1 - 1, groundY + wallH - 1, z0, x1, groundY + wallH - 1, z1, Block.CastleStone);
  tb.battlements(x0, groundY + wallH, z0, x1, z1, Block.CastleStone);

  for (let x = x0 + 5; x <= x1 - 5; x += 4) {
    tb.window(x, groundY + 2, z0, 1, 2, 'x', Block.Glass);
    tb.window(x, groundY + 2, z1, 1, 2, 'x', Block.Glass);
  }
  for (let z = z0 + 5; z <= z1 - 5; z += 4) {
    tb.window(x0, groundY + 2, z, 1, 2, 'z', Block.Glass);
    tb.window(x1, groundY + 2, z, 1, 2, 'z', Block.Glass);
  }

  // Cuatro torres en las esquinas con escalera interior hasta la azotea.
  const towerR = size === 'small' ? 2 : 3;
  const towerCenters: Array<[number, number]> = [
    [x0 + towerR, z0 + towerR],
    [x1 - towerR, z0 + towerR],
    [x0 + towerR, z1 - towerR],
    [x1 - towerR, z1 - towerR],
  ];
  for (const [tx, tz] of towerCenters) {
    if (roundTowers) {
      tb.cylinder(tx, groundY, tz, towerR + 0.35, towerH, Block.CastleStone, true);
      tb.cylinder(tx, groundY + towerH - 1, tz, towerR + 0.35, 1, Block.Planks, false);
      tb.battlements(tx - towerR, groundY + towerH, tz - towerR, tx + towerR, tz + towerR, Block.CastleStone);
    } else {
      tb.hollowBox(
        tx - towerR,
        groundY,
        tz - towerR,
        tx + towerR,
        groundY + towerH - 1,
        tz + towerR,
        Block.CastleStone,
        Block.Air,
      );
      tb.box(
        tx - towerR + 1,
        groundY + towerH - 1,
        tz - towerR + 1,
        tx + towerR - 1,
        groundY + towerH - 1,
        tz + towerR - 1,
        Block.Planks,
      );
      tb.battlements(tx - towerR, groundY + towerH, tz - towerR, tx + towerR, tz + towerR, Block.CastleStone);
    }
    // Escalera interior en espiral sencilla alrededor del centro de la torre.
    const spiral: Array<[number, number]> = [
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
      [0, -1],
      [1, -1],
    ];
    for (let step = 0; step < towerH - 1; step++) {
      const [ox, oz] = spiral[step % spiral.length];
      const syStep = groundY + step;
      tb.set(tx + ox, syStep, tz + oz, Block.Planks);
      tb.set(tx + ox, syStep + 1, tz + oz, Block.Air);
      tb.set(tx + ox, syStep + 2, tz + oz, Block.Air);
    }
    // Abertura en la azotea y puerta al patio.
    const [topOx, topOz] = spiral[(towerH - 2) % spiral.length];
    tb.set(tx + topOx, groundY + towerH - 1, tz + topOz, Block.Air);
    tb.set(tx, groundY + towerH, tz, Block.Torch);
    const doorX = tx < cx ? tx + towerR : tx - towerR;
    tb.box(doorX, groundY, tz, doorX, groundY + 2, tz, Block.Air);
  }

  // Puerta principal al sur y puente levadizo de tablones sobre el foso.
  tb.box(cx - 2, groundY, z1 - 1, cx + 2, groundY + 3, z1 + 1, Block.Air);
  tb.box(cx - 2, groundY - 1, z1, cx + 2, groundY - 1, total - 1, Block.Planks);
  tb.box(cx - 2, groundY, z1 + 1, cx - 2, groundY + 2, z1 + 1, Block.DarkWood);
  tb.box(cx + 2, groundY, z1 + 1, cx + 2, groundY + 2, z1 + 1, Block.DarkWood);
  tb.set(cx - 3, groundY + 2, z1 + 1, Block.Torch);
  tb.set(cx + 3, groundY + 2, z1 + 1, Block.Torch);

  // Salon del trono en la mitad norte del patio.
  const hallW = size === 'small' ? 5 : size === 'medium' ? 8 : 11;
  const hallH = size === 'small' ? 5 : 7;
  const hallZ0 = z0 + 3;
  const hallZ1 = cz + 1;
  tb.hollowBox(cx - hallW, groundY, hallZ0, cx + hallW, groundY + hallH, hallZ1, Block.CastleStone, Block.Air);
  tb.box(cx - hallW + 1, groundY - 1, hallZ0 + 1, cx + hallW - 1, groundY - 1, hallZ1 - 1, Block.Planks);
  // Entrada al salon del trono.
  tb.box(cx - 2, groundY, hallZ1, cx + 2, groundY + 3, hallZ1, Block.Air);
  // Alfombra roja y trono de oro.
  tb.box(cx - 1, groundY - 1, hallZ0 + 2, cx + 1, groundY - 1, hallZ1 - 1, Block.RedCarpet);
  tb.box(cx - 2, groundY, hallZ0 + 1, cx + 2, groundY, hallZ0 + 3, Block.CastleStone);
  tb.box(cx - 1, groundY + 1, hallZ0 + 1, cx + 1, groundY + 3, hallZ0 + 1, Block.Gold);
  tb.set(cx, groundY + 1, hallZ0 + 2, Block.Gold);
  // Antorchas y ventanas del salon.
  tb.set(cx - hallW + 1, groundY + 2, hallZ0 + 2, Block.Torch);
  tb.set(cx + hallW - 1, groundY + 2, hallZ0 + 2, Block.Torch);
  tb.set(cx - hallW + 1, groundY + 2, hallZ1 - 2, Block.Torch);
  tb.set(cx + hallW - 1, groundY + 2, hallZ1 - 2, Block.Torch);
  tb.window(cx - 1, groundY + hallH, Math.floor((hallZ0 + hallZ1) / 2), 3, 1, 'x', Block.Glass);

  // Cofres del tesoro y puntos de aparicion.
  tb.addChest(cx + 3, groundY + 1, hallZ0 + 2, 'castle');
  if (size !== 'small') {
    tb.addChest(cx - 3, groundY + 1, hallZ0 + 2, 'castle');
  }
  if (size === 'big') {
    tb.addChest(x0 + towerR, groundY, z0 + towerR, 'castle');
  }

  tb.addSpawn(cx, groundY, Math.floor((hallZ0 + hallZ1) / 2), 'boss');
  tb.addSpawn(cx + 3, groundY, z1 - 2, 'helper');
  tb.addSpawn(cx - hallW + 2, groundY, hallZ1 + 3, 'monster');
  if (size !== 'small') {
    tb.addSpawn(cx + hallW - 2, groundY, hallZ1 + 3, 'monster');
  }

  return tb.build();
}

// Piramide de arenisca con pasillos, trampas de pinchos, losas falsas y sala del tesoro.
function buildPyramid(seed: number): Template {
  const rnd = mulberry32(seed ^ 0x13579bdf);
  const base = 25;
  const groundY = 3;
  const layers = 13;
  const sy = groundY + layers + 1;
  const tb = new TemplateBuilder('pyramid', base, sy, base, groundY, true);
  const cx = Math.floor(base / 2);
  const cz = Math.floor(base / 2);

  // Cimiento de arenisca bajo la piramide.
  tb.box(0, 0, 0, base - 1, groundY - 1, base - 1, Block.Sandstone);

  // Exterior escalonado de la piramide.
  for (let l = 0; l < layers; l++) {
    tb.box(l, groundY + l, l, base - 1 - l, groundY + l, base - 1 - l, Block.Sandstone);
  }
  tb.set(cx, groundY + layers, cz, Block.Gold);

  // Entrada sur con corredor principal.
  tb.box(cx - 1, groundY, base - 4, cx + 1, groundY + 2, base - 1, Block.Air);
  tb.set(cx - 2, groundY + 2, base - 1, Block.Torch);
  tb.set(cx + 2, groundY + 2, base - 1, Block.Torch);

  // Pasillo oeste con trampas de pinchos en el suelo y paso lateral estrecho.
  tb.box(4, groundY, base - 6, cx + 1, groundY + 2, base - 4, Block.Air);
  tb.box(4, groundY, 6, 6, groundY + 2, base - 5, Block.Air);
  for (let z = 8; z <= base - 7; z += 2) {
    tb.set(5, groundY, z, Block.Spikes);
    if (rnd() < 0.5) tb.set(4, groundY, z, Block.Spikes);
  }
  tb.set(4, groundY + 2, 10, Block.Torch);
  tb.set(4, groundY + 2, 16, Block.Torch);

  // Pasillo este con losas falsas sobre un foso poco profundo de 2 bloques y escalera de salida.
  tb.box(cx + 1, groundY, base - 6, base - 5, groundY + 2, base - 4, Block.Air);
  tb.box(base - 7, groundY, 6, base - 5, groundY + 2, base - 5, Block.Air);
  // Foso de 2 bloques de profundidad con arena en el fondo y salida sin peligro mortal.
  tb.box(base - 7, groundY - 2, 11, base - 5, groundY - 1, 15, Block.Air);
  tb.box(base - 7, groundY - 3, 11, base - 5, groundY - 3, 15, Block.Sand);
  // Losas falsas alternas que dejan caer al foso y escalones para subir.
  tb.set(base - 6, groundY - 1, 12, Block.Sand);
  tb.set(base - 6, groundY - 1, 14, Block.Sand);
  tb.set(base - 6, groundY - 2, 11, Block.Sandstone);
  tb.set(base - 6, groundY - 1, 10, Block.Sandstone);

  // Conexion de ambos pasillos hacia la camara central del tesoro.
  tb.box(4, groundY, 6, base - 5, groundY + 2, 8, Block.Air);
  tb.box(cx - 1, groundY, 8, cx + 1, groundY + 2, cz - 3, Block.Air);

  // Sala del tesoro en el corazon de la piramide.
  tb.box(cx - 4, groundY, cz - 4, cx + 4, groundY + 4, cz + 4, Block.Air);
  tb.box(cx - 4, groundY - 1, cz - 4, cx + 4, groundY - 1, cz + 4, Block.Sandstone);
  tb.box(cx - 1, groundY - 1, cz - 1, cx + 1, groundY - 1, cz + 1, Block.Gold);
  tb.set(cx - 3, groundY + 2, cz - 3, Block.Torch);
  tb.set(cx + 3, groundY + 2, cz - 3, Block.Torch);
  tb.set(cx - 3, groundY + 2, cz + 3, Block.Torch);
  tb.set(cx + 3, groundY + 2, cz + 3, Block.Torch);

  tb.addChest(cx, groundY, cz - 2, 'pyramid');
  tb.addChest(cx + 3, groundY, cz + 3, 'pyramid');
  tb.addSpawn(cx, groundY, cz + 1, 'boss');
  tb.addSpawn(5, groundY, 7, 'monster');
  tb.addSpawn(base - 6, groundY, 7, 'monster');

  return tb.build();
}

// Castillo de hielo con torres afiladas, cristal y salon helado.
function buildIceCastle(seed: number): Template {
  const rnd = mulberry32(seed ^ 0x31415926);
  const size = 27;
  const sy = 24;
  const groundY = 1;
  const tb = new TemplateBuilder('ice_castle', size, sy, size, groundY, true);
  const cx = Math.floor(size / 2);
  const cz = Math.floor(size / 2);

  // Base de hielo azul y nieve.
  tb.box(1, 0, 1, size - 2, 0, size - 2, Block.PackedIce);
  tb.box(2, 0, 2, size - 3, 0, size - 3, Block.Snow);

  // Muralla exterior de hielo azul con remates de nieve.
  tb.hollowBox(2, groundY, 2, size - 3, groundY + 6, size - 3, Block.PackedIce, Block.Air);
  tb.box(3, groundY + 6, 3, size - 4, groundY + 6, size - 4, Block.Air);
  tb.battlements(2, groundY + 7, 2, size - 3, size - 3, Block.Snow);
  // Puerta sur.
  tb.box(cx - 2, groundY, size - 3, cx + 2, groundY + 3, size - 3, Block.Air);
  tb.set(cx - 3, groundY + 2, size - 2, Block.Torch);
  tb.set(cx + 3, groundY + 2, size - 2, Block.Torch);

  // Cuatro torres afiladas en las esquinas.
  const spires: Array<[number, number]> = [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
    [size - 4, size - 4],
  ];
  for (const [tx, tz] of spires) {
    tb.cylinder(tx, groundY, tz, 2.5, 9, Block.PackedIce, true);
    tb.cylinder(tx, groundY + 9, tz, 1.8, 4, Block.Ice, false);
    tb.cylinder(tx, groundY + 13, tz, 1.1, 4, Block.Snow, false);
    tb.box(tx, groundY + 17, tz, tx, groundY + 20, tz, Block.Glass);
  }

  // Gran salon central de hielo con cupula afilada y ventanales de cristal.
  const hr = 6;
  tb.hollowBox(cx - hr, groundY, cz - hr, cx + hr, groundY + 8, cz + hr, Block.Ice, Block.Air);
  tb.box(cx - hr + 1, 0, cz - hr + 1, cx + hr - 1, 0, cz + hr - 1, Block.PackedIce);
  tb.box(cx - 1, 0, cz - hr + 2, cx + 1, 0, cz + hr - 1, Block.Glass);
  tb.box(cx - 2, groundY, cz + hr, cx + 2, groundY + 3, cz + hr, Block.Air);

  // Ventanas de cristal en los costados.
  tb.window(cx - hr, groundY + 2, cz - 2, 5, 3, 'z', Block.Glass);
  tb.window(cx + hr, groundY + 2, cz - 2, 5, 3, 'z', Block.Glass);
  tb.window(cx - 2, groundY + 2, cz - hr, 5, 3, 'x', Block.Glass);

  // Aguja central sobre el salon.
  for (let i = 0; i < 6; i++) {
    const r = Math.max(0, 5 - i);
    tb.box(cx - r, groundY + 9 + i, cz - r, cx + r, groundY + 9 + i, cz + r, i % 2 === 0 ? Block.PackedIce : Block.Snow);
  }
  tb.box(cx, groundY + 15, cz, cx, groundY + 18, cz, Block.Ice);

  // Iluminacion y detalles de nieve.
  tb.set(cx - 4, groundY + 2, cz - 4, Block.Torch);
  tb.set(cx + 4, groundY + 2, cz - 4, Block.Torch);
  tb.set(cx - 4, groundY + 2, cz + 4, Block.Torch);
  tb.set(cx + 4, groundY + 2, cz + 4, Block.Torch);
  if (rnd() < 0.5) {
    tb.box(cx - 1, groundY, cz - hr + 1, cx + 1, groundY + 2, cz - hr + 1, Block.PackedIce);
  }

  tb.addChest(cx, groundY, cz - 4, 'ice');
  tb.addChest(cx - 4, groundY, cz - 4, 'ice');
  tb.addSpawn(cx, groundY, cz, 'boss');
  tb.addSpawn(cx - 3, groundY, size - 6, 'monster');
  tb.addSpawn(cx + 3, groundY, size - 6, 'monster');

  return tb.build();
}

// Templo escalonado de la selva con vegetacion superior y pasillo de palancas sencillo.
function buildJungleTemple(seed: number): Template {
  const rnd = mulberry32(seed ^ 0x42424242);
  const size = 23;
  const sy = 17;
  const groundY = 1;
  const tb = new TemplateBuilder('jungle_temple', size, sy, size, groundY, true);
  const cx = Math.floor(size / 2);
  const cz = Math.floor(size / 2);

  // Base escalonada de piedra con musgo.
  tb.box(1, 0, 1, size - 2, 0, size - 2, Block.MossyStone);
  tb.box(1, groundY, 1, size - 2, groundY + 3, size - 2, Block.MossyStone);
  tb.box(3, groundY + 4, 3, size - 4, groundY + 7, size - 4, Block.MossyStone);
  tb.box(5, groundY + 8, 5, size - 6, groundY + 10, size - 6, Block.CastleStone);

  // Escalinata exterior en la cara sur.
  for (let s = 0; s < 4; s++) {
    tb.box(cx - 2, groundY + s, size - 2 - s, cx + 2, groundY + s, size - 2 - s, Block.CastleStone);
  }

  // Entrada interior y pasillo de palancas con bloques que se quitan para abrir el paso.
  tb.box(cx - 1, groundY, size - 4, cx + 1, groundY + 2, size - 1, Block.Air);
  tb.box(4, groundY, 4, size - 5, groundY + 3, size - 5, Block.Air);

  // Muro separador del pasillo de palancas con dos pasos cerrados por madera facil de quitar.
  tb.box(4, groundY, cz + 2, size - 5, groundY + 3, cz + 2, Block.MossyStone);
  tb.box(cx - 5, groundY, cz + 2, cx - 4, groundY + 2, cz + 2, Block.JungleWood);
  tb.box(cx + 4, groundY, cz + 2, cx + 5, groundY + 2, cz + 2, Block.JungleWood);
  // Marcadores de palanca con piedra roja y antorchas junto a las puertas.
  tb.set(cx - 6, groundY + 1, cz + 3, Block.RedOre);
  tb.set(cx + 6, groundY + 1, cz + 3, Block.RedOre);
  tb.set(cx - 3, groundY + 2, cz + 3, Block.Torch);
  tb.set(cx + 3, groundY + 2, cz + 3, Block.Torch);

  // Segundo muro con abertura central y pequena trampa de pinchos en un costado.
  tb.box(4, groundY, cz - 2, size - 5, groundY + 3, cz - 2, Block.MossyStone);
  tb.box(cx - 1, groundY, cz - 2, cx + 1, groundY + 2, cz - 2, Block.Planks);
  tb.set(cx, groundY + 1, cz, Block.RedOre);
  tb.set(cx - 4, groundY, cz, Block.Spikes);
  tb.set(cx + 4, groundY, cz, Block.Spikes);

  // Camara del altar al fondo.
  tb.box(cx - 2, 0, 5, cx + 2, 0, 8, Block.Gold);
  tb.set(cx - 4, groundY + 2, 5, Block.Torch);
  tb.set(cx + 4, groundY + 2, 5, Block.Torch);

  // Copa de hojas de selva y lianas decorativas por encima del templo.
  for (let x = 2; x <= size - 3; x++) {
    for (let z = 2; z <= size - 3; z++) {
      if (rnd() < 0.35) {
        for (let y = sy - 2; y >= groundY + 4; y--) {
          if (tb.get(x, y, z) !== KEEP && tb.get(x, y, z) !== Block.Air) {
            tb.set(x, y + 1, z, Block.JungleLeaves);
            if (rnd() < 0.3) tb.set(x, y + 2, z, Block.JungleLeaves);
            break;
          }
        }
      }
    }
  }

  tb.addChest(cx, groundY, 5, 'jungle');
  tb.addChest(cx + 5, groundY, cz, 'jungle');
  tb.addSpawn(cx, groundY, 7, 'boss');
  tb.addSpawn(cx - 3, groundY, cz + 4, 'monster');
  tb.addSpawn(cx + 3, groundY, cz + 4, 'monster');

  return tb.build();
}

// Barco pirata flotante con casco oscuro, cubierta, camarote, velas y canones decorativos.
function buildPirateShip(seed: number): Template {
  const rnd = mulberry32(seed ^ 0x77777777);
  const sx = 15;
  const sy = 22;
  const sz = 31;
  const groundY = 3;
  const tb = new TemplateBuilder('pirate_ship', sx, sy, sz, groundY, false);
  const cx = Math.floor(sx / 2);

  // Casco de madera oscura con forma ahusada en proa y popa.
  for (let z = 2; z <= sz - 3; z++) {
    const distEnd = Math.min(z - 2, sz - 3 - z);
    const halfW = Math.min(5, Math.max(1, Math.floor(distEnd * 0.8) + 1));
    // Quilla y bodega.
    tb.box(cx - Math.max(1, halfW - 2), 0, z, cx + Math.max(1, halfW - 2), 0, z, Block.DarkWood);
    tb.box(cx - Math.max(1, halfW - 1), 1, z, cx + Math.max(1, halfW - 1), 2, z, Block.DarkWood);
    tb.box(cx - halfW, 3, z, cx + halfW, 4, z, Block.DarkWood);
    // Interior de bodega vacio.
    if (halfW >= 3 && z >= 6 && z <= sz - 7) {
      tb.box(cx - halfW + 2, 1, z, cx + halfW - 2, 3, z, Block.Air);
    }
    // Cubierta de tablones y borda.
    tb.box(cx - halfW + 1, 4, z, cx + halfW - 1, 4, z, Block.Planks);
    tb.set(cx - halfW, 5, z, Block.DarkWood);
    tb.set(cx + halfW, 5, z, Block.DarkWood);
    tb.box(cx - halfW + 1, 5, z, cx + halfW - 1, 9, z, Block.Air);
  }

  // Baupres en proa.
  tb.stairs(cx, 5, 2, 0, -1, 3, Block.Wood, 2);

  // Camarote del capitan en popa.
  tb.hollowBox(cx - 4, 5, sz - 9, cx + 4, 9, sz - 3, Block.DarkWood, Block.Air);
  tb.box(cx - 3, 5, sz - 8, cx + 3, 5, sz - 4, Block.Planks);
  tb.box(cx - 1, 5, sz - 8, cx + 1, 5, sz - 5, Block.RedCarpet);
  tb.box(cx - 1, 6, sz - 9, cx + 1, 7, sz - 9, Block.Air);
  tb.window(cx - 2, 7, sz - 3, 5, 1, 'x', Block.Glass);
  tb.set(cx - 3, 7, sz - 5, Block.Torch);
  tb.set(cx + 3, 7, sz - 5, Block.Torch);

  // Dos mastiles de tronco con velas desplegadas.
  const masts = [10, 18];
  for (const mz of masts) {
    const mastH = mz === 10 ? 14 : 16;
    tb.box(cx, 5, mz, cx, 4 + mastH, mz, Block.Wood);
    // Vergas horizontales y velas.
    const sailW = mz === 10 ? 4 : 5;
    tb.box(cx - sailW, 9, mz, cx + sailW, 9, mz, Block.Wood);
    tb.box(cx - sailW, 10, mz - 1, cx + sailW, 15, mz - 1, Block.Sail);
    tb.box(cx - sailW, 16, mz, cx + sailW, 16, mz, Block.Wood);
    // Bandera superior.
    tb.box(cx, 4 + mastH, mz, cx + 2, 4 + mastH, mz, rnd() < 0.5 ? Block.RedCarpet : Block.RoyalBlue);
  }

  // Canones decorativos en ambas bandas.
  for (const czCannon of [12, 16, 20]) {
    tb.set(cx - 5, 5, czCannon, Block.Basalt);
    tb.set(cx - 6, 5, czCannon, Block.CoalOre);
    tb.set(cx + 5, 5, czCannon, Block.Basalt);
    tb.set(cx + 6, 5, czCannon, Block.CoalOre);
  }

  tb.addChest(cx, 6, sz - 5, 'pirate');
  tb.addChest(cx, 1, 14, 'pirate');
  tb.addSpawn(cx, 5, 13, 'monster');
  tb.addSpawn(cx - 2, 5, 19, 'monster');
  tb.addSpawn(cx + 2, 5, 19, 'monster');
  tb.addSpawn(cx, 6, sz - 7, 'monster');

  return tb.build();
}

interface VillagePalette {
  wall: Block;
  frame: Block;
  roof: Block;
  floor: Block;
  well: Block;
}

const VILLAGE_PALETTES: Record<'meadow' | 'desert' | 'snow' | 'jungle', VillagePalette> = {
  meadow: {
    wall: Block.Planks,
    frame: Block.Wood,
    roof: Block.DarkWood,
    floor: Block.Stone,
    well: Block.Stone,
  },
  desert: {
    wall: Block.Sandstone,
    frame: Block.Sandstone,
    roof: Block.Sand,
    floor: Block.Sandstone,
    well: Block.Sandstone,
  },
  snow: {
    wall: Block.DarkWood,
    frame: Block.Wood,
    roof: Block.Snow,
    floor: Block.Planks,
    well: Block.PackedIce,
  },
  jungle: {
    wall: Block.Planks,
    frame: Block.JungleWood,
    roof: Block.JungleLeaves,
    floor: Block.MossyStone,
    well: Block.MossyStone,
  },
};

function buildHouse(
  tb: TemplateBuilder,
  x0: number,
  groundY: number,
  z0: number,
  w: number,
  d: number,
  pal: VillagePalette,
  doorSide: 'n' | 's' | 'e' | 'w',
): void {
  const x1 = x0 + w - 1;
  const z1 = z0 + d - 1;
  const h = 4;

  tb.box(x0, 0, z0, x1, groundY - 1, z1, pal.floor);
  tb.hollowBox(x0, groundY, z0, x1, groundY + h, z1, pal.wall, Block.Air);

  // Pilares en las esquinas.
  tb.box(x0, groundY, z0, x0, groundY + h, z0, pal.frame);
  tb.box(x1, groundY, z0, x1, groundY + h, z0, pal.frame);
  tb.box(x0, groundY, z1, x0, groundY + h, z1, pal.frame);
  tb.box(x1, groundY, z1, x1, groundY + h, z1, pal.frame);

  // Tejado sencillo elevado.
  tb.box(x0, groundY + h, z0, x1, groundY + h, z1, pal.roof);
  if (w >= 5 && d >= 5) {
    tb.box(x0 + 1, groundY + h + 1, z0 + 1, x1 - 1, groundY + h + 1, z1 - 1, pal.roof);
  }

  // Puerta y ventanas.
  const mx = Math.floor((x0 + x1) / 2);
  const mz = Math.floor((z0 + z1) / 2);
  if (doorSide === 's') tb.box(mx, groundY, z1, mx, groundY + 1, z1, Block.Air);
  if (doorSide === 'n') tb.box(mx, groundY, z0, mx, groundY + 1, z0, Block.Air);
  if (doorSide === 'e') tb.box(x1, groundY, mz, x1, groundY + 1, mz, Block.Air);
  if (doorSide === 'w') tb.box(x0, groundY, mz, x0, groundY + 1, mz, Block.Air);

  if (doorSide !== 'n') tb.set(mx, groundY + 1, z0, Block.Glass);
  if (doorSide !== 's') tb.set(mx, groundY + 1, z1, Block.Glass);
  if (doorSide !== 'w') tb.set(x0, groundY + 1, mz, Block.Glass);
  if (doorSide !== 'e') tb.set(x1, groundY + 1, mz, Block.Glass);
  tb.set(mx, groundY + 2, mz, Block.Torch);
}

// Aldea de 5 a 8 casas segun bioma con pozo, huerto, caminos de grava y aldeanos.
function buildVillage(variant: 'meadow' | 'desert' | 'snow' | 'jungle', seed: number): Template {
  const rnd = mulberry32(seed ^ 0x55aa55aa);
  const size = 35;
  const sy = 12;
  const groundY = 1;
  const tb = new TemplateBuilder(`village_${variant}`, size, sy, size, groundY, true);
  const pal = VILLAGE_PALETTES[variant];
  const cx = Math.floor(size / 2);
  const cz = Math.floor(size / 2);

  // Caminos de grava en cruz y plaza central.
  tb.box(2, 0, cz - 1, size - 3, 0, cz + 1, Block.Gravel);
  tb.box(cx - 1, 0, 2, cx + 1, 0, size - 3, Block.Gravel);
  tb.box(cx - 3, 0, cz - 3, cx + 3, 0, cz + 3, Block.Gravel);
  tb.box(2, groundY, cz - 1, size - 3, groundY + 4, cz + 1, Block.Air);
  tb.box(cx - 1, groundY, 2, cx + 1, groundY + 4, size - 3, Block.Air);

  // Pozo en el centro de la plaza.
  tb.box(cx - 1, 0, cz - 1, cx + 1, groundY, cz + 1, pal.well);
  tb.set(cx, 0, cz, Block.Water);
  tb.set(cx, groundY, cz, Block.Water);
  tb.box(cx - 1, groundY + 1, cz - 1, cx - 1, groundY + 2, cz - 1, pal.frame);
  tb.box(cx + 1, groundY + 1, cz + 1, cx + 1, groundY + 2, cz + 1, pal.frame);
  tb.box(cx - 1, groundY + 3, cz - 1, cx + 1, groundY + 3, cz + 1, pal.roof);

  // Huerto en el cuadrante sureste.
  const fx0 = cx + 4;
  const fz0 = cz + 4;
  tb.box(fx0, 0, fz0, fx0 + 6, 0, fz0 + 5, Block.WetFarmland);
  tb.box(fx0 + 3, 0, fz0, fx0 + 3, 0, fz0 + 5, Block.Water);
  tb.box(fx0, groundY, fz0, fx0 + 6, groundY + 2, fz0 + 5, Block.Air);
  for (let x = fx0; x <= fx0 + 6; x++) {
    if (x === fx0 + 3) continue;
    for (let z = fz0; z <= fz0 + 5; z++) {
      tb.set(x, groundY, z, rnd() < 0.65 ? Block.CropRipe : Block.CropSprout);
    }
  }

  // Parcelas disponibles para 5 a 8 casas alrededor de los caminos.
  const slots: Array<{ x: number; z: number; w: number; d: number; door: 'n' | 's' | 'e' | 'w' }> = [
    { x: 3, z: 3, w: 6, d: 6, door: 's' },
    { x: 10, z: 3, w: 5, d: 6, door: 's' },
    { x: 20, z: 3, w: 6, d: 6, door: 's' },
    { x: 27, z: 3, w: 5, d: 6, door: 'w' },
    { x: 3, z: 10, w: 6, d: 5, door: 'e' },
    { x: 26, z: 10, w: 6, d: 5, door: 'w' },
    { x: 3, z: 20, w: 6, d: 6, door: 'n' },
    { x: 10, z: 26, w: 5, d: 6, door: 'n' },
  ];

  // Barajado determinista para elegir entre 5 y 8 casas.
  const houseCount = 5 + Math.floor(rnd() * 4);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = slots[i];
    slots[i] = slots[j];
    slots[j] = tmp;
  }

  for (let i = 0; i < houseCount; i++) {
    const s = slots[i];
    buildHouse(tb, s.x, groundY, s.z, s.w, s.d, pal, s.door);
    if (i === 0) {
      tb.addChest(s.x + 2, groundY, s.z + 2, 'village');
    }
    if (i === 1) {
      tb.addChest(s.x + 2, groundY, s.z + 2, 'village');
    }
    if (i < 4) {
      tb.addSpawn(s.x + Math.floor(s.w / 2), groundY, s.z + Math.floor(s.d / 2), 'villager');
    }
  }

  tb.addSpawn(cx + 2, groundY, cz + 2, 'trader');
  tb.addSpawn(cx - 2, groundY, cz - 2, 'villager');

  return tb.build();
}

// Mazmorra subterranea amplia de 3 bloques de altura con escalera desde la superficie.
function buildDungeon(seed: number): Template {
  const rnd = mulberry32(seed ^ 0x9e3779b9);
  const sx = 35;
  const sy = 20;
  const sz = 35;
  const groundY = 14;
  const tb = new TemplateBuilder('dungeon', sx, sy, sz, groundY, false);
  const cx = Math.floor(sx / 2);

  const carveRoom = (x0: number, z0: number, x1: number, z1: number): void => {
    tb.box(x0 - 1, 0, z0 - 1, x1 + 1, 4, z1 + 1, Block.DungeonBrick);
    tb.box(x0, 1, z0, x1, 3, z1, Block.Air);
    // Detalles de piedra con musgo en suelo y paredes.
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      for (let z = z0 - 1; z <= z1 + 1; z++) {
        if (rnd() < 0.22) tb.set(x, 0, z, Block.MossyStone);
      }
    }
  };

  // Entrada superficial en ruinas con bajada en escalera hasta el nivel subterraneo.
  const entryZ = 2;
  tb.hollowBox(cx - 2, groundY, entryZ, cx + 2, groundY + 3, entryZ + 4, Block.MossyStone, Block.Air);
  tb.box(cx - 1, groundY, entryZ, cx + 1, groundY + 2, entryZ, Block.Air);
  tb.set(cx - 2, groundY + 2, entryZ, Block.Torch);
  tb.set(cx + 2, groundY + 2, entryZ, Block.Torch);

  // Escalera descendente desde groundY hasta y = 1.
  for (let s = 0; s < groundY; s++) {
    const syStep = groundY - s;
    const szStep = entryZ + 2 + s;
    tb.box(cx - 2, syStep - 1, szStep, cx + 2, syStep + 3, szStep, Block.DungeonBrick);
    tb.box(cx - 1, syStep, szStep, cx + 1, syStep + 2, szStep, Block.Air);
  }

  // Sala de entrada subterranea.
  const startZ = entryZ + 2 + groundY;
  carveRoom(cx - 4, startZ, cx + 4, startZ + 5);
  tb.set(cx - 3, 2, startZ + 1, Block.Torch);
  tb.set(cx + 3, 2, startZ + 1, Block.Torch);

  // Gran salon central con pilares.
  const hallZ0 = startZ + 6;
  const hallZ1 = Math.min(sz - 10, hallZ0 + 6);
  carveRoom(cx - 6, hallZ0, cx + 6, hallZ1);
  for (const px of [cx - 3, cx + 3]) {
    for (const pz of [hallZ0 + 1, hallZ1 - 1]) {
      tb.box(px, 1, pz, px, 3, pz, Block.MossyStone);
      tb.set(px, 2, pz - 1, Block.Torch);
    }
  }

  // Salas laterales oeste y este del tesoro.
  carveRoom(4, hallZ0 + 1, cx - 7, hallZ1 - 1);
  carveRoom(cx + 7, hallZ0 + 1, sx - 5, hallZ1 - 1);
  tb.set(5, 2, hallZ0 + 2, Block.Torch);
  tb.set(sx - 6, 2, hallZ0 + 2, Block.Torch);

  // Camara del jefe al sur del salon.
  const bossZ0 = hallZ1 + 1;
  const bossZ1 = Math.min(sz - 2, bossZ0 + 6);
  carveRoom(cx - 5, bossZ0, cx + 5, bossZ1);
  tb.box(cx - 1, 0, bossZ1 - 2, cx + 1, 0, bossZ1 - 1, Block.Gold);
  tb.box(cx - 1, 0, bossZ0 + 1, cx + 1, 0, bossZ1 - 3, Block.RedCarpet);
  tb.set(cx - 4, 2, bossZ1 - 1, Block.Torch);
  tb.set(cx + 4, 2, bossZ1 - 1, Block.Torch);

  // Aberturas entre las salas.
  tb.box(cx - 1, 1, startZ + 5, cx + 1, 3, hallZ0, Block.Air);
  tb.box(cx - 7, 1, hallZ0 + 2, cx - 6, 3, hallZ0 + 4, Block.Air);
  tb.box(cx + 6, 1, hallZ0 + 2, cx + 7, 3, hallZ0 + 4, Block.Air);
  tb.box(cx - 1, 1, hallZ1, cx + 1, 3, bossZ0, Block.Air);

  tb.addChest(5, 1, hallZ0 + 3, 'dungeon');
  tb.addChest(sx - 6, 1, hallZ0 + 3, 'dungeon');
  tb.addChest(cx, 1, bossZ1 - 1, 'dungeon');

  tb.addSpawn(cx - 2, 1, startZ + 2, 'helper');
  tb.addSpawn(cx, 1, Math.floor((hallZ0 + hallZ1) / 2), 'monster');
  tb.addSpawn(6, 1, hallZ0 + 3, 'monster');
  tb.addSpawn(sx - 7, 1, hallZ0 + 3, 'monster');
  tb.addSpawn(cx, 1, bossZ0 + 2, 'boss');

  return tb.build();
}

const templateCache = new Map<string, Template>();

// Devuelve una plantilla determinista con cache por tipo y variante de semilla.
export function getTemplate(kind: TemplateKind, seed: number): Template {
  const variant = (seed >>> 0) % 4;
  const key = `${kind}:${variant}`;
  const cached = templateCache.get(key);
  if (cached) return cached;

  const vSeed = ((variant + 1) * 0x45d9f3b) >>> 0;
  let tpl: Template;
  switch (kind) {
    case 'castle_small':
      tpl = buildCastle('small', vSeed);
      break;
    case 'castle_medium':
      tpl = buildCastle('medium', vSeed);
      break;
    case 'castle_big':
      tpl = buildCastle('big', vSeed);
      break;
    case 'pyramid':
      tpl = buildPyramid(vSeed);
      break;
    case 'ice_castle':
      tpl = buildIceCastle(vSeed);
      break;
    case 'jungle_temple':
      tpl = buildJungleTemple(vSeed);
      break;
    case 'pirate_ship':
      tpl = buildPirateShip(vSeed);
      break;
    case 'village_meadow':
      tpl = buildVillage('meadow', vSeed);
      break;
    case 'village_desert':
      tpl = buildVillage('desert', vSeed);
      break;
    case 'village_snow':
      tpl = buildVillage('snow', vSeed);
      break;
    case 'village_jungle':
      tpl = buildVillage('jungle', vSeed);
      break;
    case 'dungeon':
      tpl = buildDungeon(vSeed);
      break;
  }

  templateCache.set(key, tpl);
  return tpl;
}
