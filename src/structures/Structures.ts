import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { HEIGHT, SIZE_X, SIZE_Z, WATER_LEVEL, World } from '../world/World';
import { Block } from '../world/blocks';
import { mulberry32 } from '../world/noise';

export interface TreasureReward {
  item: string | number;
  count: number;
}

export interface TreasureEntry {
  pos: THREE.Vector3;
  reward: TreasureReward[];
  opened: boolean;
}

export type SpawnKind = 'monster' | 'helper' | 'boss';

export interface SpawnPoint {
  pos: THREE.Vector3;
  kind: SpawnKind;
}

export interface StructuresResult {
  treasures: TreasureEntry[];
  spawnPoints: SpawnPoint[];
}

export const treasures: TreasureEntry[] = [];
export const spawnPoints: SpawnPoint[] = [];

interface PlacedSite {
  x: number;
  z: number;
  radius: number;
}

const ARMOR_ITEMS = ['armor_helmet', 'armor_chest', 'armor_legs', 'armor_boots'] as const;

function fillBox(
  world: World,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  block: Block,
): void {
  const minX = Math.max(1, Math.min(x0, x1));
  const maxX = Math.min(SIZE_X - 2, Math.max(x0, x1));
  const minY = Math.max(1, Math.min(y0, y1));
  const maxY = Math.min(HEIGHT - 2, Math.max(y0, y1));
  const minZ = Math.max(1, Math.min(z0, z1));
  const maxZ = Math.min(SIZE_Z - 2, Math.max(z0, z1));
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        world.set(x, y, z, block, false);
      }
    }
  }
}

function makeReward(rnd: () => number, tier: 'normal' | 'rare' | 'boss'): TreasureReward[] {
  const list: TreasureReward[] = [];
  const coins = tier === 'boss' ? 12 + Math.floor(rnd() * 9) : 4 + Math.floor(rnd() * 8);
  list.push({ item: 'coins', count: coins });

  if (tier === 'boss') {
    list.push({ item: Block.Gold, count: 2 + Math.floor(rnd() * 3) });
    if (rnd() < 0.08) {
      list.push({ item: 'dragon_egg', count: 1 });
    } else if (rnd() < 0.55) {
      list.push({ item: 'sword', count: 1 });
    } else {
      const piece = ARMOR_ITEMS[Math.floor(rnd() * ARMOR_ITEMS.length)];
      list.push({ item: piece, count: 1 });
    }
    return list;
  }

  if (tier === 'rare') {
    if (rnd() < 0.5) {
      const piece = ARMOR_ITEMS[Math.floor(rnd() * ARMOR_ITEMS.length)];
      list.push({ item: piece, count: 1 });
    } else {
      list.push({ item: 'sword', count: 1 });
    }
    if (rnd() < 0.5) list.push({ item: Block.Gold, count: 1 + Math.floor(rnd() * 2) });
    return list;
  }

  if (rnd() < 0.45) {
    list.push({ item: Block.Gold, count: 1 + Math.floor(rnd() * 2) });
  } else if (rnd() < 0.75) {
    const piece = ARMOR_ITEMS[Math.floor(rnd() * ARMOR_ITEMS.length)];
    list.push({ item: piece, count: 1 });
  }
  return list;
}

function addTreasure(x: number, y: number, z: number, reward: TreasureReward[]): void {
  treasures.push({
    pos: new THREE.Vector3(x + 0.5, y, z + 0.5),
    reward,
    opened: false,
  });
}

function addSpawn(x: number, y: number, z: number, kind: SpawnKind): void {
  spawnPoints.push({
    pos: new THREE.Vector3(x + 0.5, y, z + 0.5),
    kind,
  });
}

function isFarEnough(
  x: number,
  z: number,
  radius: number,
  village: THREE.Vector3,
  placed: PlacedSite[],
): boolean {
  if (Math.hypot(x - village.x, z - village.z) < 30 + radius) return false;
  for (const site of placed) {
    if (Math.hypot(x - site.x, z - site.z) < site.radius + radius + 12) return false;
  }
  return true;
}

function findSite(
  world: World,
  rnd: () => number,
  village: THREE.Vector3,
  placed: PlacedSite[],
  radius: number,
  preferHigh: boolean,
  minAboveWater: number,
): { x: number; z: number; y: number } | null {
  const margin = Math.min(Math.floor(Math.min(SIZE_X, SIZE_Z) / 4), radius + 4);
  let best: { x: number; z: number; y: number; score: number } | null = null;
  const attempts = preferHigh ? 240 : 140;

  for (let i = 0; i < attempts; i++) {
    const x = margin + Math.floor(rnd() * Math.max(1, SIZE_X - margin * 2));
    const z = margin + Math.floor(rnd() * Math.max(1, SIZE_Z - margin * 2));
    if (!isFarEnough(x, z, radius, village, placed)) continue;
    const y = world.surfaceHeight(x, z);
    const ground = world.get(x, y - 1, z);
    if (y < WATER_LEVEL + minAboveWater || ground === Block.Water) continue;
    if (y >= HEIGHT - 8) continue;
    const score = preferHigh ? y : -Math.abs(y - (WATER_LEVEL + 4));
    if (!best || score > best.score) {
      best = { x, z, y, score };
    }
  }

  return best ? { x: best.x, z: best.z, y: best.y } : null;
}

function carveRoom(
  world: World,
  x0: number,
  baseY: number,
  z0: number,
  x1: number,
  z1: number,
): void {
  // Paredes, suelo y techo de ladrillo con 3 bloques de altura interior.
  fillBox(world, x0 - 1, baseY, z0 - 1, x1 + 1, baseY + 4, z1 + 1, Block.DungeonBrick);
  fillBox(world, x0, baseY + 1, z0, x1, baseY + 3, z1, Block.Air);
}

function buildHiddenTreeEntrance(world: World, x: number, y: number, z: number): void {
  // Árbol grande junto a la bajada con hojas que camuflan el hueco.
  const tx = x + 2;
  const tz = z;
  const trunkTop = Math.min(HEIGHT - 4, y + 6);
  fillBox(world, tx, y, tz, tx + 1, trunkTop, tz + 1, Block.Wood);
  for (let dx = -3; dx <= 4; dx++) {
    for (let dz = -3; dz <= 4; dz++) {
      for (let dy = 3; dy <= 6; dy++) {
        if (Math.abs(dx - 0.5) + Math.abs(dz - 0.5) + Math.abs(dy - 4.5) > 5.5) continue;
        const lx = tx + dx;
        const ly = y + dy;
        const lz = tz + dz;
        if (world.inBounds(lx, ly, lz) && world.get(lx, ly, lz) === Block.Air) {
          world.set(lx, ly, lz, Block.Leaves, false);
        }
      }
    }
  }
  world.set(x, y, z, Block.Leaves, false);
  world.set(x, y + 1, z, Block.Leaves, false);
}

function buildHiddenHillEntrance(world: World, x: number, y: number, z: number): void {
  // Montículo de piedra y hierba con cortina de hojas ocultando la entrada.
  fillBox(world, x - 2, y, z - 2, x + 2, y + 3, z + 1, Block.Stone);
  fillBox(world, x - 2, y + 3, z - 2, x + 2, y + 3, z + 1, Block.Grass);
  fillBox(world, x, y, z - 1, x, y + 2, z + 1, Block.Air);
  world.set(x, y, z - 1, Block.Leaves, false);
  world.set(x, y + 1, z - 1, Block.Leaves, false);
}

function buildDungeon(
  ctx: GameContext,
  world: World,
  rnd: () => number,
  index: number,
  cx: number,
  surfaceY: number,
  cz: number,
): void {
  const baseY = Math.max(1, Math.min(surfaceY - 8, WATER_LEVEL - 2));
  const drop = Math.max(4, surfaceY - baseY);

  // Sala de entrada segura.
  carveRoom(world, cx - 3, baseY, cz - 3, cx + 3, cz + 3);
  world.set(cx - 2, baseY + 2, cz - 2, Block.Torch, false);
  world.set(cx + 2, baseY + 2, cz - 2, Block.Torch, false);

  // Pasillo hacia la sala central.
  carveRoom(world, cx - 1, baseY, cz + 4, cx + 1, cz + 8);

  // Sala central con columnas y antorchas.
  const hallZ = cz + 13;
  carveRoom(world, cx - 4, baseY, hallZ - 4, cx + 4, hallZ + 4);
  for (const px of [cx - 2, cx + 2]) {
    for (const pz of [hallZ - 2, hallZ + 2]) {
      fillBox(world, px, baseY + 1, pz, px, baseY + 3, pz, Block.DungeonBrick);
      world.set(px, baseY + 2, pz - 1, Block.Torch, false);
    }
  }

  // Pasillo y sala lateral del tesoro.
  carveRoom(world, cx + 5, baseY, hallZ - 1, cx + 8, hallZ + 1);
  carveRoom(world, cx + 9, baseY, hallZ - 2, cx + 13, hallZ + 2);
  world.set(cx + 11, baseY + 2, hallZ - 2, Block.Torch, false);
  world.set(cx + 11, baseY, hallZ, Block.Gold, false);

  // Pasillo y cámara del jefe al fondo.
  carveRoom(world, cx - 1, baseY, hallZ + 5, cx + 1, hallZ + 8);
  const bossZ = hallZ + 13;
  carveRoom(world, cx - 4, baseY, bossZ - 4, cx + 4, bossZ + 4);
  fillBox(world, cx - 1, baseY, bossZ + 1, cx + 1, baseY, bossZ + 3, Block.Gold);
  world.set(cx - 3, baseY + 2, bossZ - 3, Block.Torch, false);
  world.set(cx + 3, baseY + 2, bossZ - 3, Block.Torch, false);
  world.set(cx - 3, baseY + 2, bossZ + 3, Block.Torch, false);
  world.set(cx + 3, baseY + 2, bossZ + 3, Block.Torch, false);

  // Escalera subterránea hacia la entrada escondida.
  for (let s = 1; s <= drop; s++) {
    const sz = cz - 3 - s;
    const sy = baseY + s;
    fillBox(world, cx - 1, sy - 1, sz, cx + 1, sy + 3, sz, Block.DungeonBrick);
    fillBox(world, cx, sy, sz, cx, sy + 2, sz, Block.Air);
  }

  const entranceX = cx;
  const entranceZ = Math.max(3, cz - 3 - drop);
  const entranceY = world.surfaceHeight(entranceX, entranceZ);
  fillBox(world, entranceX, baseY + drop, entranceZ, entranceX, entranceY + 2, entranceZ, Block.Air);
  if (index % 2 === 0) {
    buildHiddenTreeEntrance(world, entranceX, entranceY, entranceZ);
  } else {
    buildHiddenHillEntrance(world, entranceX, entranceY, entranceZ);
  }

  ctx.places.set(`dungeon${index + 1}`, new THREE.Vector3(entranceX + 0.5, entranceY, entranceZ + 0.5));

  // Premios repartidos por la mazmorra.
  addTreasure(cx + 11, baseY + 1, hallZ, makeReward(rnd, 'rare'));
  addTreasure(cx - 3, baseY + 1, hallZ + 3, makeReward(rnd, 'normal'));
  addTreasure(cx + 3, baseY + 1, hallZ - 3, makeReward(rnd, 'normal'));
  addTreasure(cx - 3, baseY + 1, bossZ + 3, makeReward(rnd, 'rare'));
  addTreasure(cx, baseY + 1, bossZ + 2, makeReward(rnd, 'boss'));

  // Puntos de aparición de ayudante, monstruos y jefe.
  addSpawn(cx - 2, baseY + 1, cz, 'helper');
  addSpawn(cx, baseY + 1, hallZ, 'monster');
  addSpawn(cx + 10, baseY + 1, hallZ, 'monster');
  addSpawn(cx, baseY + 1, hallZ + 6, 'monster');
  addSpawn(cx, baseY + 1, bossZ - 1, 'boss');
}

function buildPalace(
  ctx: GameContext,
  world: World,
  rnd: () => number,
  cx: number,
  baseY: number,
  cz: number,
): void {
  const half = 13;
  const wallH = 6;
  const towerH = 10;

  // Nivelación de la colina y cimientos de piedra.
  for (let x = cx - half; x <= cx + half; x++) {
    for (let z = cz - half; z <= cz + half; z++) {
      const groundY = world.surfaceHeight(x, z);
      for (let y = Math.min(groundY, baseY - 1); y < baseY; y++) {
        world.set(x, y, z, Block.Stone, false);
      }
      for (let y = baseY; y < Math.min(HEIGHT - 1, baseY + towerH + 4); y++) {
        world.set(x, y, z, Block.Air, false);
      }
      world.set(x, baseY - 1, z, Block.Planks, false);
    }
  }

  // Muralla exterior de piedra con remate de tablones y ventanas de cristal.
  for (let x = cx - half; x <= cx + half; x++) {
    for (let y = 0; y < wallH; y++) {
      const b = y === wallH - 1 ? Block.Planks : Block.Stone;
      world.set(x, baseY + y, cz - half, b, false);
      world.set(x, baseY + y, cz + half, b, false);
    }
    if (Math.abs(x - cx) % 4 === 2) {
      world.set(x, baseY + 2, cz - half, Block.Glass, false);
      world.set(x, baseY + 3, cz - half, Block.Glass, false);
      world.set(x, baseY + 2, cz + half, Block.Glass, false);
      world.set(x, baseY + 3, cz + half, Block.Glass, false);
    }
  }
  for (let z = cz - half; z <= cz + half; z++) {
    for (let y = 0; y < wallH; y++) {
      const b = y === wallH - 1 ? Block.Planks : Block.Stone;
      world.set(cx - half, baseY + y, z, b, false);
      world.set(cx + half, baseY + y, z, b, false);
    }
    if (Math.abs(z - cz) % 4 === 2) {
      world.set(cx - half, baseY + 2, z, Block.Glass, false);
      world.set(cx - half, baseY + 3, z, Block.Glass, false);
      world.set(cx + half, baseY + 2, z, Block.Glass, false);
      world.set(cx + half, baseY + 3, z, Block.Glass, false);
    }
  }

  // Cuatro torres en las esquinas con almenas y antorchas.
  const corners: Array<[number, number]> = [
    [cx - half, cz - half],
    [cx + half - 4, cz - half],
    [cx - half, cz + half - 4],
    [cx + half - 4, cz + half - 4],
  ];
  for (const [tx, tz] of corners) {
    fillBox(world, tx, baseY, tz, tx + 4, baseY + towerH - 1, tz + 4, Block.Stone);
    fillBox(world, tx + 1, baseY, tz + 1, tx + 3, baseY + towerH - 2, tz + 3, Block.Air);
    fillBox(world, tx, baseY + towerH - 1, tz, tx + 4, baseY + towerH - 1, tz + 4, Block.Planks);
    for (let dx = 0; dx <= 4; dx += 2) {
      world.set(tx + dx, baseY + towerH, tz, Block.Stone, false);
      world.set(tx + dx, baseY + towerH, tz + 4, Block.Stone, false);
    }
    for (let dz = 0; dz <= 4; dz += 2) {
      world.set(tx, baseY + towerH, tz + dz, Block.Stone, false);
      world.set(tx + 4, baseY + towerH, tz + dz, Block.Stone, false);
    }
    world.set(tx + 2, baseY + towerH, tz + 2, Block.Torch, false);
    // Puerta de acceso a la planta baja de la torre.
    const doorX = tx < cx ? tx + 4 : tx;
    fillBox(world, doorX, baseY, tz + 2, doorX, baseY + 2, tz + 2, Block.Air);
  }

  // Puerta principal al sur y escalinata exterior.
  fillBox(world, cx - 2, baseY, cz + half, cx + 2, baseY + 3, cz + half, Block.Air);
  world.set(cx - 3, baseY + 2, cz + half + 1, Block.Torch, false);
  world.set(cx + 3, baseY + 2, cz + half + 1, Block.Torch, false);
  for (let step = 1; step <= 8; step++) {
    const sy = baseY - step;
    const sz = cz + half + step;
    if (sy < 1 || sz >= SIZE_Z - 2) break;
    fillBox(world, cx - 2, Math.max(1, sy - 2), sz, cx + 2, sy, sz, Block.Stone);
    fillBox(world, cx - 2, sy + 1, sz, cx + 2, sy + 4, sz, Block.Air);
  }

  // Jardín delantero con césped, setos y fuente de agua.
  fillBox(world, cx - 8, baseY - 1, cz + 4, cx + 8, baseY - 1, cz + half - 1, Block.Grass);
  fillBox(world, cx - 1, baseY - 1, cz + 4, cx + 1, baseY - 1, cz + half - 1, Block.Stone);
  for (const gx of [cx - 6, cx + 6]) {
    fillBox(world, gx - 1, baseY, cz + 6, gx + 1, baseY + 1, cz + 10, Block.Leaves);
    world.set(gx, baseY, cz + 5, Block.CropRipe, false);
  }
  fillBox(world, cx - 5, baseY, cz + 7, cx - 3, baseY, cz + 9, Block.Stone);
  world.set(cx - 4, baseY, cz + 8, Block.Water, false);

  // Sala del trono techada en la mitad norte.
  fillBox(world, cx - 8, baseY, cz - 10, cx + 8, baseY + wallH, cz + 2, Block.Stone);
  fillBox(world, cx - 7, baseY, cz - 9, cx + 7, baseY + wallH - 1, cz + 1, Block.Air);
  fillBox(world, cx - 7, baseY - 1, cz - 9, cx + 7, baseY - 1, cz + 1, Block.Planks);
  fillBox(world, cx - 2, baseY + wallH, cz - 6, cx + 2, baseY + wallH, cz - 2, Block.Glass);
  // Entrada a la sala del trono.
  fillBox(world, cx - 2, baseY, cz + 2, cx + 2, baseY + 3, cz + 2, Block.Air);

  // Alfombra dorada, estrado y trono.
  fillBox(world, cx, baseY - 1, cz - 7, cx, baseY - 1, cz + 1, Block.Gold);
  fillBox(world, cx - 3, baseY, cz - 9, cx + 3, baseY, cz - 7, Block.Stone);
  fillBox(world, cx - 1, baseY + 1, cz - 9, cx + 1, baseY + 3, cz - 9, Block.Gold);
  world.set(cx, baseY + 1, cz - 8, Block.Gold, false);

  // Antorchas en la sala del trono.
  for (const tx of [cx - 6, cx + 6]) {
    for (const tz of [cz - 7, cz - 3, cz]) {
      world.set(tx, baseY + 2, tz, Block.Torch, false);
    }
  }

  ctx.places.set('palace', new THREE.Vector3(cx + 0.5, baseY, cz + 0.5));

  // Premios del palacio.
  addTreasure(cx - half + 2, baseY, cz - half + 2, makeReward(rnd, 'normal'));
  addTreasure(cx + half - 2, baseY, cz - half + 2, makeReward(rnd, 'rare'));
  addTreasure(cx - half + 2, baseY, cz + half - 2, makeReward(rnd, 'normal'));
  addTreasure(cx + 6, baseY, cz + 11, makeReward(rnd, 'normal'));
  addTreasure(cx - 5, baseY, cz - 8, makeReward(rnd, 'rare'));
  addTreasure(cx + 5, baseY, cz - 8, makeReward(rnd, 'boss'));

  // Ayudantes en el patio, monstruos en alas laterales y jefe en la sala del trono.
  addSpawn(cx + 3, baseY, cz + 8, 'helper');
  addSpawn(cx - 3, baseY, cz + 11, 'helper');
  addSpawn(cx - 10, baseY, cz - 2, 'monster');
  addSpawn(cx + 10, baseY, cz - 2, 'monster');
  addSpawn(cx, baseY, cz - 5, 'boss');
}

function buildMaze(
  ctx: GameContext,
  world: World,
  rnd: () => number,
  index: number,
  cx: number,
  baseY: number,
  cz: number,
): void {
  const size = 31;
  const half = Math.floor(size / 2);
  const startX = cx - half;
  const startZ = cz - half;

  // Matriz del laberinto: 1 es pared de seto, 0 es pasillo.
  const grid: number[][] = Array.from({ length: size }, () => Array<number>(size).fill(1));
  const stack: Array<[number, number]> = [[1, 1]];
  grid[1][1] = 0;

  const dirs: Array<[number, number]> = [
    [0, -2],
    [2, 0],
    [0, 2],
    [-2, 0],
  ];

  // Algoritmo de laberinto perfecto por backtracking iterativo.
  while (stack.length > 0) {
    const [gx, gz] = stack[stack.length - 1];
    const neighbors: Array<[number, number, number, number]> = [];
    for (const [dx, dz] of dirs) {
      const nx = gx + dx;
      const nz = gz + dz;
      if (nx > 0 && nx < size - 1 && nz > 0 && nz < size - 1 && grid[nx][nz] === 1) {
        neighbors.push([nx, nz, gx + dx / 2, gz + dz / 2]);
      }
    }
    if (neighbors.length === 0) {
      stack.pop();
      continue;
    }
    const pick = neighbors[Math.floor(rnd() * neighbors.length)];
    grid[pick[2]][pick[3]] = 0;
    grid[pick[0]][pick[1]] = 0;
    stack.push([pick[0], pick[1]]);
  }

  // Abertura de entrada en el borde sur y plaza central de 3x3.
  grid[half][size - 1] = 0;
  grid[half][size - 2] = 0;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      grid[half + dx][half + dz] = 0;
    }
  }

  // Construcción de suelo plano, muros de hojas de 2 de alto y cielo despejado.
  for (let gx = 0; gx < size; gx++) {
    for (let gz = 0; gz < size; gz++) {
      const wx = startX + gx;
      const wz = startZ + gz;
      const groundY = world.surfaceHeight(wx, wz);
      for (let y = Math.min(groundY, baseY - 1); y < baseY; y++) {
        world.set(wx, y, wz, Block.Stone, false);
      }
      world.set(wx, baseY - 1, wz, Block.Grass, false);
      for (let y = baseY; y < Math.min(HEIGHT - 1, baseY + 6); y++) {
        world.set(wx, y, wz, Block.Air, false);
      }
      if (grid[gx][gz] === 1) {
        world.set(wx, baseY, wz, Block.Leaves, false);
        world.set(wx, baseY + 1, wz, Block.Leaves, false);
      }
    }
  }

  // Plaza central decorada con tablones, oro y antorchas.
  fillBox(world, cx - 1, baseY - 1, cz - 1, cx + 1, baseY - 1, cz + 1, Block.Planks);
  world.set(cx, baseY - 1, cz, Block.Gold, false);
  world.set(cx - 1, baseY, cz - 1, Block.Torch, false);
  world.set(cx + 1, baseY, cz + 1, Block.Torch, false);

  // Recopilar callejones sin salida para esconder premios y monstruos.
  const deadEnds: Array<[number, number]> = [];
  for (let gx = 1; gx < size - 1; gx += 2) {
    for (let gz = 1; gz < size - 1; gz += 2) {
      if (Math.abs(gx - half) <= 2 && Math.abs(gz - half) <= 2) continue;
      let walls = 0;
      if (grid[gx + 1][gz] === 1) walls++;
      if (grid[gx - 1][gz] === 1) walls++;
      if (grid[gx][gz + 1] === 1) walls++;
      if (grid[gx][gz - 1] === 1) walls++;
      if (walls >= 3) deadEnds.push([gx, gz]);
    }
  }
  for (let i = deadEnds.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = deadEnds[i];
    deadEnds[i] = deadEnds[j];
    deadEnds[j] = tmp;
  }

  ctx.places.set(`maze${index + 1}`, new THREE.Vector3(cx + 0.5, baseY, cz + 0.5));

  // Premio principal en el centro y 4 premios en callejones.
  addTreasure(cx, baseY, cz, makeReward(rnd, 'boss'));
  const extraCount = Math.min(4, deadEnds.length);
  for (let i = 0; i < extraCount; i++) {
    const [gx, gz] = deadEnds[i];
    addTreasure(startX + gx, baseY, startZ + gz, makeReward(rnd, i === 0 ? 'rare' : 'normal'));
  }

  // Ayudante junto a la entrada del laberinto y monstruos en pasillos interiores.
  const entryZ = Math.min(SIZE_Z - 3, startZ + size + 1);
  const entryY = world.surfaceHeight(cx + 2, entryZ);
  addSpawn(cx + 2, entryY, entryZ, 'helper');
  for (let i = extraCount; i < Math.min(deadEnds.length, extraCount + 3); i++) {
    const [gx, gz] = deadEnds[i];
    addSpawn(startX + gx, baseY, startZ + gz, 'monster');
  }
}

export function buildStructures(ctx: GameContext, seed: number): StructuresResult {
  treasures.length = 0;
  spawnPoints.length = 0;

  const rnd = mulberry32(seed ^ 0x5a3c9e1f);
  const village = ctx.places.get('village') ?? new THREE.Vector3(SIZE_X / 2, 0, SIZE_Z / 2);
  const placed: PlacedSite[] = [];

  // 1 palacio grande sobre una colina.
  const palaceSite = findSite(ctx.world, rnd, village, placed, 16, true, 3);
  if (palaceSite) {
    placed.push({ x: palaceSite.x, z: palaceSite.z, radius: 16 });
    buildPalace(ctx, ctx.world, rnd, palaceSite.x, palaceSite.y, palaceSite.z);
  }

  // 2 laberintos de setos de 31x31.
  for (let i = 0; i < 2; i++) {
    const mazeSite = findSite(ctx.world, rnd, village, placed, 17, false, 1);
    if (!mazeSite) continue;
    placed.push({ x: mazeSite.x, z: mazeSite.z, radius: 17 });
    buildMaze(ctx, ctx.world, rnd, i, mazeSite.x, mazeSite.y, mazeSite.z);
  }

  // 3 mazmorras ocultas bajo tierra.
  for (let i = 0; i < 3; i++) {
    const dungeonSite = findSite(ctx.world, rnd, village, placed, 18, false, 3);
    if (!dungeonSite) continue;
    placed.push({ x: dungeonSite.x, z: dungeonSite.z, radius: 18 });
    buildDungeon(ctx, ctx.world, rnd, i, dungeonSite.x, dungeonSite.y, dungeonSite.z);
  }

  // Reconstrucción única de la malla del mundo tras colocar todas las estructuras.
  ctx.world.loadData(ctx.world.data);

  return { treasures, spawnPoints };
}

// Guardado de las estructuras ya construidas: posiciones de premios, apariciones y lugares.
// Así al cargar no se vuelven a construir (el terreno ya las tiene) y los premios siguen en su sitio.
export interface StructuresSave {
  t: Array<[number, number, number, TreasureReward[]]>;
  s: Array<[number, number, number, SpawnKind]>;
  p: Array<[string, number, number, number]>;
}

const STRUCTURE_PLACE = /^(dungeon|palace|maze)/;

export function serializeStructures(ctx: GameContext): StructuresSave {
  const p: StructuresSave['p'] = [];
  ctx.places.forEach((v, k) => {
    if (STRUCTURE_PLACE.test(k)) p.push([k, v.x, v.y, v.z]);
  });
  return {
    t: treasures.map((e) => [e.pos.x, e.pos.y, e.pos.z, e.reward]),
    s: spawnPoints.map((e) => [e.pos.x, e.pos.y, e.pos.z, e.kind]),
    p,
  };
}

export function restoreStructures(ctx: GameContext, raw: unknown): boolean {
  const data = raw as Partial<StructuresSave> | undefined;
  if (!data || !Array.isArray(data.t) || !Array.isArray(data.s) || !Array.isArray(data.p)) return false;
  treasures.length = 0;
  spawnPoints.length = 0;
  for (const [x, y, z, reward] of data.t) {
    if (Array.isArray(reward)) treasures.push({ pos: new THREE.Vector3(x, y, z), reward, opened: false });
  }
  for (const [x, y, z, kind] of data.s) spawnPoints.push({ pos: new THREE.Vector3(x, y, z), kind });
  for (const [k, x, y, z] of data.p) ctx.places.set(k, new THREE.Vector3(x, y, z));
  return true;
}
