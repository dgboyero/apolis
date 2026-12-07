import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { Block } from '../world/blocks';
import { HEIGHT, SIZE_X, SIZE_Z, WATER_LEVEL, World } from '../world/World';
import { mulberry32 } from '../world/noise';

export interface FighterReward {
  item: string | number;
  count: number;
}

export interface Fighter {
  id: string;
  name: string;
  pos: THREE.Vector3;
  color: string;
  level: 1 | 2 | 3 | 4;
  reward: FighterReward[];
}

interface ZoneInfo {
  id: string;
  kind: 'xmas' | 'halloween' | 'kings';
  x: number;
  z: number;
  radius: number;
}

export interface SeasonalSaveData {
  defeated: string[];
  zones: ZoneInfo[];
  positions: Record<string, [number, number, number]>;
}

interface FighterActor {
  fighter: Fighter;
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  baseY: number;
  phase: number;
}

interface CamelActor {
  group: THREE.Group;
  head: THREE.Object3D;
  phase: number;
}

const DEFAULT_FOG_NEAR = 40;
const DEFAULT_FOG_FAR = 110;
const HALLOWEEN_FOG_NEAR = 14;
const HALLOWEEN_FOG_FAR = 56;
const SNOW_COUNT = 320;
const SNOW_SPREAD = 28;
const SNOW_HEIGHT = 16;

// Lista compartida de luchadores de temporada con sus premios.
export const fighters: Fighter[] = [
  {
    id: 'santa',
    name: 'Papá Noel',
    pos: new THREE.Vector3(),
    color: '#d62828',
    level: 2,
    reward: [
      { item: 'coins', count: 60 },
      { item: 'armor_chest', count: 1 },
    ],
  },
  {
    id: 'melchor',
    name: 'Melchor',
    pos: new THREE.Vector3(),
    color: '#f4c430',
    level: 2,
    reward: [
      { item: 'coins', count: 50 },
      { item: 'sword', count: 1 },
    ],
  },
  {
    id: 'gaspar',
    name: 'Gaspar',
    pos: new THREE.Vector3(),
    color: '#c1121f',
    level: 3,
    reward: [
      { item: 'coins', count: 80 },
      { item: 'armor_helmet', count: 1 },
    ],
  },
  {
    id: 'baltasar',
    name: 'Baltasar',
    pos: new THREE.Vector3(),
    color: '#1d3557',
    level: 4,
    reward: [
      { item: 'coins', count: 200 },
      { item: 'dragon_egg', count: 1 },
      { item: 'armor_helmet', count: 1 },
      { item: 'armor_chest', count: 1 },
      { item: 'armor_legs', count: 1 },
      { item: 'armor_boots', count: 1 },
    ],
  },
  {
    id: 'giant_pumpkin',
    name: 'Calabaza Gigante',
    pos: new THREE.Vector3(),
    color: '#f77f00',
    level: 1,
    reward: [
      { item: 'coins', count: 20 },
      { item: 'candy', count: 3 },
    ],
  },
  {
    id: 'ghost',
    name: 'Fantasma',
    pos: new THREE.Vector3(),
    color: '#dbeafe',
    level: 2,
    reward: [
      { item: 'coins', count: 30 },
      { item: 'candy', count: 4 },
    ],
  },
  {
    id: 'skeleton',
    name: 'Esqueleto Bailarín',
    pos: new THREE.Vector3(),
    color: '#e5e7eb',
    level: 2,
    reward: [
      { item: 'coins', count: 40 },
      { item: 'candy', count: 5 },
    ],
  },
];

let seasonalZones: ZoneInfo[] = [];

function getFighterById(id: string): Fighter | undefined {
  return fighters.find((f) => f.id === id);
}

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

function findZoneCenter(
  world: World,
  rnd: () => number,
  radius: number,
  villageX: number,
  villageZ: number,
  existing: ZoneInfo[],
): { x: number; z: number } {
  const margin = Math.min(Math.floor(Math.min(SIZE_X, SIZE_Z) / 4), radius + 4);
  const spanX = Math.max(1, SIZE_X - margin * 2);
  const spanZ = Math.max(1, SIZE_Z - margin * 2);

  for (let pass = 0; pass < 3; pass++) {
    const villageMin = pass === 0 ? 30 + radius : 30;
    const zoneGap = pass === 0 ? 10 : pass === 1 ? 4 : 0;
    for (let i = 0; i < 350; i++) {
      const x = margin + Math.floor(rnd() * spanX);
      const z = margin + Math.floor(rnd() * spanZ);
      if (dist2D(x, z, villageX, villageZ) < villageMin) continue;
      let overlaps = false;
      for (const zInfo of existing) {
        if (dist2D(x, z, zInfo.x, zInfo.z) < radius + zInfo.radius + zoneGap) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      const y = world.surfaceHeight(x, z);
      if (y <= WATER_LEVEL + 1 || y >= HEIGHT - 14) continue;
      const top = world.get(x, y - 1, z);
      if (top === Block.Water) continue;
      return { x, z };
    }
  }

  return {
    x: margin + Math.floor(rnd() * spanX),
    z: margin + Math.floor(rnd() * spanZ),
  };
}

function clearTreesInArea(world: World, cx: number, cz: number, radius: number): void {
  const r2 = radius * radius;
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      if (dx * dx + dz * dz > r2) continue;
      const x = cx + dx;
      const z = cz + dz;
      if (!world.inBounds(x, 0, z)) continue;
      for (let y = WATER_LEVEL; y < HEIGHT; y++) {
        const b = world.get(x, y, z);
        if (b === Block.Wood || b === Block.Leaves) {
          world.set(x, y, z, Block.Air, false);
        }
      }
    }
  }
}

function fillFoundation(
  world: World,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  floorY: number,
  block: Block,
): void {
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      for (let y = floorY - 1; y >= Math.max(1, floorY - 8); y--) {
        const cur = world.get(x, y, z);
        if (cur !== Block.Air && cur !== Block.Water) break;
        world.set(x, y, z, block, false);
      }
    }
  }
}

function clearBox(world: World, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        world.set(x, y, z, Block.Air, false);
      }
    }
  }
}

function buildFestivePine(world: World, x: number, z: number, rnd: () => number): void {
  const y = world.surfaceHeight(x, z);
  if (y <= WATER_LEVEL || y + 8 >= HEIGHT) return;
  if (world.get(x, y - 1, z) !== Block.Snow) return;

  const lights: Block[] = [Block.RedGift, Block.GreenGift, Block.Gold, Block.Candy];
  for (let t = 0; t < 6; t++) {
    world.set(x, y + t, z, Block.Wood, false);
  }
  const layers = [
    { dy: 2, r: 2 },
    { dy: 3, r: 2 },
    { dy: 4, r: 1 },
    { dy: 5, r: 1 },
    { dy: 6, r: 0 },
  ];
  for (const layer of layers) {
    for (let dx = -layer.r; dx <= layer.r; dx++) {
      for (let dz = -layer.r; dz <= layer.r; dz++) {
        if (dx === 0 && dz === 0 && layer.dy < 6) continue;
        if (Math.abs(dx) === layer.r && Math.abs(dz) === layer.r && layer.r > 1) continue;
        const isLight = layer.r > 0 && rnd() < 0.24;
        const block = isLight ? lights[Math.floor(rnd() * lights.length)] : Block.Leaves;
        world.set(x + dx, y + layer.dy, z + dz, block, false);
      }
    }
  }
  world.set(x, y + 7, z, Block.Gold, false);
}

function buildSnowman(world: World, x: number, z: number): void {
  const y = world.surfaceHeight(x, z);
  if (y <= WATER_LEVEL || y + 4 >= HEIGHT) return;
  if (world.get(x, y - 1, z) !== Block.Snow) return;
  world.set(x, y, z, Block.Snow, false);
  world.set(x, y + 1, z, Block.Snow, false);
  world.set(x, y + 2, z, Block.Pumpkin, false);
  world.set(x, y + 3, z, Block.RedGift, false);
  world.set(x - 1, y + 1, z, Block.Wood, false);
  world.set(x + 1, y + 1, z, Block.Wood, false);
}

function buildSantaHouse(world: World, cx: number, cz: number): THREE.Vector3 {
  const floorY = Math.min(HEIGHT - 12, Math.max(WATER_LEVEL + 1, world.surfaceHeight(cx, cz) - 1));
  const x0 = cx - 3;
  const x1 = cx + 3;
  const z0 = cz - 3;
  const z1 = cz + 3;

  fillFoundation(world, x0 - 1, z0 - 1, x1 + 1, z1 + 2, floorY, Block.Snow);
  clearBox(world, x0 - 1, floorY + 1, z0 - 1, x1 + 1, floorY + 9, z1 + 2);

  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      world.set(x, floorY, z, Block.Planks, false);
    }
  }

  for (let y = floorY + 1; y <= floorY + 4; y++) {
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const edgeX = x === x0 || x === x1;
        const edgeZ = z === z0 || z === z1;
        if (!edgeX && !edgeZ) continue;
        const corner = edgeX && edgeZ;
        const wallBlock = corner ? Block.Wood : y % 2 === 0 ? Block.RedGift : Block.Planks;
        world.set(x, y, z, wallBlock, false);
      }
    }
  }

  // Puerta delantera y ventanas luminosas.
  world.set(cx, floorY + 1, z1, Block.Air, false);
  world.set(cx, floorY + 2, z1, Block.Air, false);
  world.set(cx - 2, floorY + 2, z1, Block.Air, false);
  world.set(cx + 2, floorY + 2, z1, Block.Air, false);
  world.set(x0, floorY + 2, cz, Block.Air, false);
  world.set(x1, floorY + 2, cz, Block.Air, false);

  // Tejado nevado a dos aguas.
  for (let step = 0; step < 4; step++) {
    const ry = floorY + 5 + step;
    for (let x = x0 - 1 + step; x <= x1 + 1 - step; x++) {
      for (let z = z0 - 1; z <= z1 + 1; z++) {
        world.set(x, ry, z, Block.Snow, false);
      }
    }
  }

  // Chimenea y regalos en la entrada.
  for (let y = floorY + 5; y <= floorY + 9; y++) {
    world.set(x1 - 1, y, z0 + 1, Block.Stone, false);
  }
  world.set(x1 - 1, floorY + 10, z0 + 1, Block.Gold, false);
  world.set(cx - 2, floorY + 1, z1 + 1, Block.RedGift, false);
  world.set(cx + 2, floorY + 1, z1 + 1, Block.GreenGift, false);

  return new THREE.Vector3(cx + 0.5, floorY + 1, z1 + 2.5);
}

function buildChristmasZone(
  world: World,
  cx: number,
  cz: number,
  radius: number,
  withHouse: boolean,
  rnd: () => number,
): THREE.Vector3 | null {
  clearTreesInArea(world, cx, cz, radius);
  const r2 = radius * radius;

  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      if (dx * dx + dz * dz > r2) continue;
      const x = cx + dx;
      const z = cz + dz;
      if (!world.inBounds(x, 0, z)) continue;
      if (world.get(x, WATER_LEVEL - 1, z) === Block.Water) {
        world.set(x, WATER_LEVEL - 1, z, Block.Ice, false);
        continue;
      }
      const y = world.surfaceHeight(x, z);
      if (y > 1) {
        world.set(x, y - 1, z, Block.Snow, false);
      }
    }
  }

  const santaSpot = withHouse ? buildSantaHouse(world, cx, cz) : null;
  const keepClear = withHouse ? 7 : 2;

  for (let i = 0; i < 16; i++) {
    const angle = rnd() * Math.PI * 2;
    const dist = keepClear + rnd() * (radius - keepClear - 2);
    const px = Math.round(cx + Math.cos(angle) * dist);
    const pz = Math.round(cz + Math.sin(angle) * dist);
    buildFestivePine(world, px, pz, rnd);
  }

  for (let i = 0; i < 3; i++) {
    const angle = rnd() * Math.PI * 2;
    const dist = keepClear + 1 + rnd() * (radius - keepClear - 4);
    const sx = Math.round(cx + Math.cos(angle) * dist);
    const sz = Math.round(cz + Math.sin(angle) * dist);
    buildSnowman(world, sx, sz);
  }

  for (let i = 0; i < 18; i++) {
    const angle = rnd() * Math.PI * 2;
    const dist = keepClear + rnd() * (radius - keepClear - 2);
    const gx = Math.round(cx + Math.cos(angle) * dist);
    const gz = Math.round(cz + Math.sin(angle) * dist);
    const gy = world.surfaceHeight(gx, gz);
    if (gy <= WATER_LEVEL || gy + 2 >= HEIGHT) continue;
    if (world.get(gx, gy - 1, gz) !== Block.Snow) continue;
    const pick = rnd();
    const block = pick < 0.45 ? Block.RedGift : pick < 0.85 ? Block.GreenGift : Block.Candy;
    world.set(gx, gy, gz, block, false);
  }

  return santaSpot;
}

function buildDarkTree(world: World, x: number, z: number, rnd: () => number): void {
  const y = world.surfaceHeight(x, z);
  if (y <= WATER_LEVEL || y + 8 >= HEIGHT) return;
  const top = world.get(x, y - 1, z);
  if (top !== Block.Dirt && top !== Block.Stone) return;

  const h = 4 + Math.floor(rnd() * 3);
  for (let t = 0; t < h; t++) {
    world.set(x, y + t, z, Block.DarkWood, false);
  }
  const dirs: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dx, dz] of dirs) {
    if (rnd() < 0.3) continue;
    world.set(x + dx, y + h - 1, z + dz, Block.DarkWood, false);
    world.set(x + dx * 2, y + h, z + dz * 2, Block.DarkWood, false);
  }
}

function buildCarvedPumpkin(world: World, x: number, z: number): void {
  const y = world.surfaceHeight(x, z);
  if (y <= WATER_LEVEL || y + 5 >= HEIGHT) return;
  clearBox(world, x - 1, y, z - 1, x + 1, y + 3, z + 1);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = 0; dy <= 2; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        world.set(x + dx, y + dy, z + dz, Block.Pumpkin, false);
      }
    }
  }
  // Hueco central con brillo y cara tallada en el frente.
  world.set(x, y + 1, z, Block.Gold, false);
  world.set(x - 1, y + 2, z + 1, Block.Air, false);
  world.set(x + 1, y + 2, z + 1, Block.Air, false);
  world.set(x, y, z + 1, Block.Air, false);
  world.set(x, y + 3, z, Block.DarkWood, false);
}

function buildHauntedHouse(world: World, cx: number, cz: number): THREE.Vector3 {
  const floorY = Math.min(HEIGHT - 14, Math.max(WATER_LEVEL + 1, world.surfaceHeight(cx, cz) - 1));
  const x0 = cx - 4;
  const x1 = cx + 4;
  const z0 = cz - 3;
  const z1 = cz + 3;

  fillFoundation(world, x0 - 1, z0 - 1, x1 + 1, z1 + 2, floorY, Block.Stone);
  clearBox(world, x0 - 1, floorY + 1, z0 - 1, x1 + 1, floorY + 11, z1 + 2);

  // Suelo de planta baja y segundo piso.
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      world.set(x, floorY, z, Block.Stone, false);
      world.set(x, floorY + 4, z, Block.Planks, false);
      world.set(x, floorY + 8, z, Block.DarkWood, false);
    }
  }

  // Muros de dos pisos.
  for (let y = floorY + 1; y <= floorY + 8; y++) {
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const edgeX = x === x0 || x === x1;
        const edgeZ = z === z0 || z === z1;
        if (!edgeX && !edgeZ) continue;
        const corner = edgeX && edgeZ;
        world.set(x, y, z, corner ? Block.Stone : Block.DarkWood, false);
      }
    }
  }

  // Puerta de entrada y ventanas en ambos pisos.
  world.set(cx, floorY + 1, z1, Block.Air, false);
  world.set(cx, floorY + 2, z1, Block.Air, false);
  for (const wy of [floorY + 2, floorY + 6]) {
    world.set(cx - 2, wy, z1, Block.Air, false);
    world.set(cx + 2, wy, z1, Block.Air, false);
    world.set(cx - 2, wy, z0, Block.Air, false);
    world.set(cx + 2, wy, z0, Block.Air, false);
    world.set(x0, wy, cz, Block.Air, false);
    world.set(x1, wy, cz, Block.Air, false);
  }
  world.set(cx, floorY + 6, z1, Block.Air, false);

  // Almenas oscuras en el tejado.
  for (let x = x0; x <= x1; x += 2) {
    world.set(x, floorY + 9, z0, Block.Stone, false);
    world.set(x, floorY + 9, z1, Block.Stone, false);
  }
  for (let z = z0; z <= z1; z += 2) {
    world.set(x0, floorY + 9, z, Block.Stone, false);
    world.set(x1, floorY + 9, z, Block.Stone, false);
  }

  // Calabazas junto a la puerta.
  world.set(cx - 2, floorY + 1, z1 + 1, Block.Pumpkin, false);
  world.set(cx + 2, floorY + 1, z1 + 1, Block.Pumpkin, false);

  return new THREE.Vector3(cx + 0.5, floorY + 1, z1 + 2.5);
}

function buildHalloweenZone(
  world: World,
  cx: number,
  cz: number,
  radius: number,
  withHouse: boolean,
  rnd: () => number,
): THREE.Vector3 {
  clearTreesInArea(world, cx, cz, radius);
  const r2 = radius * radius;

  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      if (dx * dx + dz * dz > r2) continue;
      const x = cx + dx;
      const z = cz + dz;
      if (!world.inBounds(x, 0, z)) continue;
      const y = world.surfaceHeight(x, z);
      if (y > WATER_LEVEL) {
        const b = world.get(x, y - 1, z);
        if (b === Block.Grass || b === Block.Sand) {
          world.set(x, y - 1, z, rnd() < 0.25 ? Block.Stone : Block.Dirt, false);
        }
      }
    }
  }

  const monsterSpot = withHouse
    ? buildHauntedHouse(world, cx, cz)
    : new THREE.Vector3(cx + 0.5, world.surfaceHeight(cx, cz), cz + 0.5);
  const keepClear = withHouse ? 8 : 3;

  for (let i = 0; i < 12; i++) {
    const angle = rnd() * Math.PI * 2;
    const dist = keepClear + rnd() * (radius - keepClear - 2);
    const tx = Math.round(cx + Math.cos(angle) * dist);
    const tz = Math.round(cz + Math.sin(angle) * dist);
    buildDarkTree(world, tx, tz, rnd);
  }

  for (let i = 0; i < 2; i++) {
    const angle = rnd() * Math.PI * 2;
    const dist = keepClear + 1 + rnd() * (radius - keepClear - 4);
    const px = Math.round(cx + Math.cos(angle) * dist);
    const pz = Math.round(cz + Math.sin(angle) * dist);
    buildCarvedPumpkin(world, px, pz);
  }

  // Calabazas pequeñas y lápidas de piedra.
  for (let i = 0; i < 10; i++) {
    const angle = rnd() * Math.PI * 2;
    const dist = keepClear + rnd() * (radius - keepClear - 2);
    const gx = Math.round(cx + Math.cos(angle) * dist);
    const gz = Math.round(cz + Math.sin(angle) * dist);
    const gy = world.surfaceHeight(gx, gz);
    if (gy <= WATER_LEVEL || gy + 3 >= HEIGHT) continue;
    if (rnd() < 0.5) {
      world.set(gx, gy, gz, Block.Pumpkin, false);
    } else {
      world.set(gx, gy, gz, Block.Stone, false);
      world.set(gx, gy + 1, gz, Block.Stone, false);
    }
  }

  return monsterSpot;
}

function buildTent(world: World, cx: number, cz: number, colorBlock: Block): THREE.Vector3 {
  const floorY = Math.min(HEIGHT - 10, Math.max(WATER_LEVEL + 1, world.surfaceHeight(cx, cz) - 1));
  fillFoundation(world, cx - 2, cz - 2, cx + 2, cz + 2, floorY, Block.Sand);
  clearBox(world, cx - 2, floorY + 1, cz - 2, cx + 2, floorY + 5, cz + 2);

  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      world.set(cx + dx, floorY, cz + dz, Block.Sand, false);
      if (Math.abs(dx) === 2 || Math.abs(dz) === 2) {
        if (dz === 2 && dx === 0) continue;
        world.set(cx + dx, floorY + 1, cz + dz, colorBlock, false);
        world.set(cx + dx, floorY + 2, cz + dz, colorBlock, false);
      }
    }
  }
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      world.set(cx + dx, floorY + 3, cz + dz, colorBlock, false);
    }
  }
  world.set(cx, floorY + 4, cz, Block.Gold, false);
  world.set(cx, floorY + 1, cz, Block.Wood, false);
  world.set(cx, floorY + 2, cz, Block.Wood, false);

  return new THREE.Vector3(cx + 0.5, floorY + 1, cz + 3.5);
}

function buildKingsCamp(world: World, cx: number, cz: number, radius: number): {
  center: THREE.Vector3;
  melchor: THREE.Vector3;
  gaspar: THREE.Vector3;
  baltasar: THREE.Vector3;
} {
  clearTreesInArea(world, cx, cz, radius);
  const r2 = radius * radius;
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      if (dx * dx + dz * dz > r2) continue;
      const x = cx + dx;
      const z = cz + dz;
      if (!world.inBounds(x, 0, z)) continue;
      const y = world.surfaceHeight(x, z);
      if (y > WATER_LEVEL) {
        world.set(x, y - 1, z, Block.Sand, false);
      }
    }
  }

  const melchor = buildTent(world, cx - 7, cz - 3, Block.Gold);
  const gaspar = buildTent(world, cx, cz - 6, Block.RedGift);
  const baltasar = buildTent(world, cx + 7, cz - 3, Block.RoyalBlue);
  const centerY = world.surfaceHeight(cx, cz);

  return {
    center: new THREE.Vector3(cx + 0.5, centerY, cz + 0.5),
    melchor,
    gaspar,
    baltasar,
  };
}

// Construye las 3 zonas de Navidad, 3 de Halloween y el campamento de los Reyes Magos.
export function buildSeasonal(ctx: GameContext, seed: number): void {
  const { world } = ctx;
  const rnd = mulberry32(seed + 7919);
  const village = ctx.places.get('village');
  const villageX = village ? village.x : Math.floor(SIZE_X / 2);
  const villageZ = village ? village.z : Math.floor(SIZE_Z / 2);

  seasonalZones = [];

  const xmasSpecs = [
    { id: 'xmas1', radius: 20, house: true },
    { id: 'xmas2', radius: 17, house: false },
    { id: 'xmas3', radius: 17, house: false },
  ];

  for (const spec of xmasSpecs) {
    const c = findZoneCenter(world, rnd, spec.radius, villageX, villageZ, seasonalZones);
    seasonalZones.push({ id: spec.id, kind: 'xmas', x: c.x, z: c.z, radius: spec.radius });
    const santaPos = buildChristmasZone(world, c.x, c.z, spec.radius, spec.house, rnd);
    ctx.places.set(spec.id, new THREE.Vector3(c.x + 0.5, world.surfaceHeight(c.x, c.z), c.z + 0.5));
    if (santaPos) {
      ctx.places.set('santa', santaPos.clone());
      getFighterById('santa')?.pos.copy(santaPos);
    }
  }

  const halloweenSpecs = [
    { id: 'halloween1', radius: 18, house: true, fighterId: 'giant_pumpkin' },
    { id: 'halloween2', radius: 16, house: false, fighterId: 'ghost' },
    { id: 'halloween3', radius: 16, house: false, fighterId: 'skeleton' },
  ];

  for (const spec of halloweenSpecs) {
    const c = findZoneCenter(world, rnd, spec.radius, villageX, villageZ, seasonalZones);
    seasonalZones.push({ id: spec.id, kind: 'halloween', x: c.x, z: c.z, radius: spec.radius });
    const spot = buildHalloweenZone(world, c.x, c.z, spec.radius, spec.house, rnd);
    ctx.places.set(spec.id, new THREE.Vector3(c.x + 0.5, world.surfaceHeight(c.x, c.z), c.z + 0.5));
    getFighterById(spec.fighterId)?.pos.copy(spot);
  }

  const kingsRadius = 16;
  const kc = findZoneCenter(world, rnd, kingsRadius, villageX, villageZ, seasonalZones);
  seasonalZones.push({ id: 'kings', kind: 'kings', x: kc.x, z: kc.z, radius: kingsRadius });
  const camp = buildKingsCamp(world, kc.x, kc.z, kingsRadius);
  ctx.places.set('kings', camp.center.clone());
  getFighterById('melchor')?.pos.copy(camp.melchor);
  getFighterById('gaspar')?.pos.copy(camp.gaspar);
  getFighterById('baltasar')?.pos.copy(camp.baltasar);

  // Recarga una sola vez toda la malla del mundo.
  world.loadData(world.data);
}

function makeNameTag(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const g = canvas.getContext('2d')!;
  g.fillStyle = 'rgba(15, 23, 42, 0.72)';
  g.beginPath();
  g.roundRect(8, 10, 240, 44, 14);
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = '#ffffff';
  g.font = 'bold 24px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 0.6, 1);
  return sprite;
}

function makeBox(w: number, h: number, d: number, color: number | string, opacity = 1): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshLambertMaterial({
    color,
    transparent: opacity < 1,
    opacity,
  });
  return new THREE.Mesh(geo, mat);
}

function buildFighterMesh(fighter: Fighter, index: number): FighterActor {
  const group = new THREE.Group();
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();

  if (fighter.id === 'giant_pumpkin') {
    const body = makeBox(1.2, 1.1, 1.2, 0xf77f00);
    body.position.y = 1.05;
    group.add(body);
    const stem = makeBox(0.24, 0.35, 0.24, 0x3b2314);
    stem.position.y = 1.75;
    group.add(stem);
    const eyeL = makeBox(0.2, 0.2, 0.08, 0x1f130a);
    eyeL.position.set(-0.26, 1.22, 0.61);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.26;
    const smile = makeBox(0.56, 0.14, 0.08, 0x1f130a);
    smile.position.set(0, 0.85, 0.61);
    group.add(eyeL, eyeR, smile);

    const lMesh = makeBox(0.26, 0.55, 0.26, 0x3b2314);
    lMesh.position.y = -0.25;
    leftLeg.add(lMesh);
    leftLeg.position.set(-0.3, 0.55, 0);
    const rMesh = lMesh.clone();
    rightLeg.add(rMesh);
    rightLeg.position.set(0.3, 0.55, 0);

    const aMesh = makeBox(0.22, 0.65, 0.22, 0x3b2314);
    aMesh.position.y = -0.25;
    leftArm.add(aMesh);
    leftArm.position.set(-0.72, 1.2, 0);
    rightArm.add(aMesh.clone());
    rightArm.position.set(0.72, 1.2, 0);
  } else if (fighter.id === 'ghost') {
    const body = makeBox(0.9, 1.35, 0.75, 0xeef6ff, 0.82);
    body.position.y = 1.2;
    group.add(body);
    const eyeL = makeBox(0.16, 0.18, 0.06, 0x1e293b);
    eyeL.position.set(-0.18, 1.48, 0.39);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.18;
    const mouth = makeBox(0.2, 0.14, 0.06, 0x1e293b);
    mouth.position.set(0, 1.2, 0.39);
    group.add(eyeL, eyeR, mouth);

    const aMesh = makeBox(0.2, 0.55, 0.2, 0xeef6ff, 0.82);
    aMesh.position.y = -0.2;
    leftArm.add(aMesh);
    leftArm.position.set(-0.56, 1.35, 0);
    rightArm.add(aMesh.clone());
    rightArm.position.set(0.56, 1.35, 0);
  } else if (fighter.id === 'skeleton') {
    const bone = 0xe5e7eb;
    const torso = makeBox(0.55, 0.75, 0.28, bone);
    torso.position.y = 1.15;
    const head = makeBox(0.52, 0.52, 0.52, bone);
    head.position.y = 1.82;
    const eyeL = makeBox(0.12, 0.12, 0.06, 0x111827);
    eyeL.position.set(-0.12, 1.86, 0.27);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.12;
    const hat = makeBox(0.58, 0.14, 0.58, 0x7c3aed);
    hat.position.y = 2.12;
    group.add(torso, head, eyeL, eyeR, hat);

    const legM = makeBox(0.16, 0.75, 0.16, bone);
    legM.position.y = -0.35;
    leftLeg.add(legM);
    leftLeg.position.set(-0.16, 0.75, 0);
    rightLeg.add(legM.clone());
    rightLeg.position.set(0.16, 0.75, 0);

    const armM = makeBox(0.15, 0.7, 0.15, bone);
    armM.position.y = -0.3;
    leftArm.add(armM);
    leftArm.position.set(-0.38, 1.45, 0);
    rightArm.add(armM.clone());
    rightArm.position.set(0.38, 1.45, 0);
  } else {
    // Papá Noel y los Reyes Magos con manto, barba y gorro o corona.
    const isSanta = fighter.id === 'santa';
    const isBaltasar = fighter.id === 'baltasar';
    const skinColor = isBaltasar ? 0x5c3a21 : 0xf2c9a0;
    const cloakColor = fighter.color;

    const torso = makeBox(0.72, 0.9, 0.48, cloakColor);
    torso.position.y = 1.15;
    const head = makeBox(0.54, 0.54, 0.54, skinColor);
    head.position.y = 1.88;
    const eyeL = makeBox(0.08, 0.08, 0.05, 0x111827);
    eyeL.position.set(-0.12, 1.93, 0.28);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.12;
    group.add(torso, head, eyeL, eyeR);

    if (isSanta) {
      const beard = makeBox(0.56, 0.34, 0.16, 0xffffff);
      beard.position.set(0, 1.66, 0.24);
      const trim = makeBox(0.6, 0.14, 0.6, 0xffffff);
      trim.position.y = 2.18;
      const hat = makeBox(0.46, 0.36, 0.46, 0xd62828);
      hat.position.y = 2.4;
      const pom = makeBox(0.18, 0.18, 0.18, 0xffffff);
      pom.position.set(0.14, 2.6, 0);
      const belt = makeBox(0.76, 0.14, 0.52, 0x1f2937);
      belt.position.y = 1.02;
      const buckle = makeBox(0.18, 0.16, 0.06, 0xfbbf24);
      buckle.position.set(0, 1.02, 0.27);
      group.add(beard, trim, hat, pom, belt, buckle);
    } else {
      const crown = makeBox(0.58, 0.2, 0.58, 0xfbbf24);
      crown.position.y = 2.24;
      const jewel = makeBox(0.14, 0.14, 0.06, 0xef4444);
      jewel.position.set(0, 2.24, 0.3);
      group.add(crown, jewel);
      if (fighter.id === 'melchor') {
        const beard = makeBox(0.52, 0.28, 0.14, 0xf8fafc);
        beard.position.set(0, 1.68, 0.24);
        group.add(beard);
      } else if (fighter.id === 'gaspar') {
        const beard = makeBox(0.52, 0.24, 0.14, 0x92400e);
        beard.position.set(0, 1.7, 0.24);
        group.add(beard);
      } else if (isBaltasar) {
        // Cinta marcial dorada para Baltasar.
        const belt = makeBox(0.76, 0.14, 0.52, 0xfbbf24);
        belt.position.y = 1.02;
        group.add(belt);
      }
    }

    const legM = makeBox(0.24, 0.7, 0.26, isSanta ? 0x1f2937 : cloakColor);
    legM.position.y = -0.35;
    leftLeg.add(legM);
    leftLeg.position.set(-0.18, 0.7, 0);
    rightLeg.add(legM.clone());
    rightLeg.position.set(0.18, 0.7, 0);

    const armM = makeBox(0.22, 0.75, 0.24, cloakColor);
    armM.position.y = -0.3;
    leftArm.add(armM);
    leftArm.position.set(-0.48, 1.5, 0);
    rightArm.add(armM.clone());
    rightArm.position.set(0.48, 1.5, 0);
  }

  group.add(leftLeg, rightLeg, leftArm, rightArm);

  const tag = makeNameTag(fighter.name, fighter.color);
  tag.position.y = 2.95;
  group.add(tag);

  group.position.copy(fighter.pos);
  return {
    fighter,
    group,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    baseY: fighter.pos.y,
    phase: index * 1.1,
  };
}

function buildCamelMesh(saddleColor: number, phase: number): CamelActor {
  const group = new THREE.Group();
  const fur = 0xd4a373;
  const body = makeBox(1.0, 0.85, 1.8, fur);
  body.position.y = 1.25;
  const hump = makeBox(0.7, 0.55, 0.75, 0xc68b59);
  hump.position.set(0, 1.85, -0.05);
  const saddle = makeBox(1.06, 0.16, 0.9, saddleColor);
  saddle.position.set(0, 1.66, -0.05);
  group.add(body, hump, saddle);

  for (const [lx, lz] of [
    [-0.34, -0.65],
    [0.34, -0.65],
    [-0.34, 0.65],
    [0.34, 0.65],
  ]) {
    const leg = makeBox(0.24, 0.9, 0.24, fur);
    leg.position.set(lx, 0.45, lz);
    group.add(leg);
  }

  const head = new THREE.Group();
  head.position.set(0, 1.5, 0.9);
  const neck = makeBox(0.32, 0.85, 0.34, fur);
  neck.position.set(0, 0.3, 0.15);
  const snout = makeBox(0.38, 0.34, 0.64, fur);
  snout.position.set(0, 0.68, 0.38);
  const eyeL = makeBox(0.06, 0.08, 0.08, 0x111827);
  eyeL.position.set(-0.2, 0.74, 0.36);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.2;
  head.add(neck, snout, eyeL, eyeR);
  group.add(head);

  return { group, head, phase };
}

function buildStarMesh(): THREE.Group {
  const star = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  const a = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.7, 0.7), mat);
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.8, 0.7), mat);
  const c = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 2.8), mat);
  const d = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.0, 0.5), mat);
  d.rotation.z = Math.PI / 4;
  star.add(a, b, c, d);
  return star;
}

// Gestiona los personajes de temporada, camellos, estrella, nieve y niebla.
export class SeasonalCharacters {
  private readonly root = new THREE.Group();
  private readonly actors: FighterActor[] = [];
  private readonly camels: CamelActor[] = [];
  private readonly star: THREE.Group;
  private readonly snow: THREE.Points;
  private readonly snowPositions: Float32Array;
  private readonly snowSpeeds: Float32Array;
  private readonly defeated = new Set<string>();
  private readonly reminded = new Set<string>();
  private readonly halloweenFog = new THREE.Color(0xd97736);
  private inHalloween = false;
  private savedFog: [number, number] = [DEFAULT_FOG_NEAR, DEFAULT_FOG_FAR];
  private elapsed = 0;

  constructor(private ctx: GameContext) {
    this.ctx.scene.add(this.root);

    fighters.forEach((fighter, idx) => {
      const actor = buildFighterMesh(fighter, idx);
      this.actors.push(actor);
      this.root.add(actor.group);
    });

    const camelColors = [0xf4c430, 0xc1121f, 0x1d3557];
    camelColors.forEach((col, i) => {
      const camel = buildCamelMesh(col, i * 1.4);
      this.camels.push(camel);
      this.root.add(camel.group);
    });

    this.star = buildStarMesh();
    this.root.add(this.star);
    this.placeCampProps();

    // Copos de nieve reutilizables sin recrear geometría cada frame.
    this.snowPositions = new Float32Array(SNOW_COUNT * 3);
    this.snowSpeeds = new Float32Array(SNOW_COUNT);
    for (let i = 0; i < SNOW_COUNT; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * SNOW_SPREAD;
      this.snowPositions[i * 3 + 1] = Math.random() * SNOW_HEIGHT;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * SNOW_SPREAD;
      this.snowSpeeds[i] = 1.6 + Math.random() * 1.8;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    const snowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.22,
      transparent: true,
      opacity: 0.9,
    });
    this.snow = new THREE.Points(snowGeo, snowMat);
    this.snow.visible = false;
    this.root.add(this.snow);
  }

  private placeCampProps(): void {
    const kingsPos = this.ctx.places.get('kings');
    if (!kingsPos) {
      this.star.visible = false;
      this.camels.forEach((c) => (c.group.visible = false));
      return;
    }
    this.star.visible = true;
    this.star.position.set(kingsPos.x, kingsPos.y + 11, kingsPos.z);

    const offsets: Array<[number, number, number]> = [
      [-4.5, 4.5, 0.4],
      [0, 5.5, 0],
      [4.5, 4.5, -0.4],
    ];
    this.camels.forEach((camel, i) => {
      const [ox, oz, rotY] = offsets[i];
      const cx = Math.floor(kingsPos.x + ox);
      const cz = Math.floor(kingsPos.z + oz);
      const cy = this.ctx.world.surfaceHeight(cx, cz);
      camel.group.visible = true;
      camel.group.position.set(cx + 0.5, cy, cz + 0.5);
      camel.group.rotation.y = rotY;
    });
  }

  update(dt: number): void {
    this.elapsed += dt;
    const pPos = this.ctx.player.pos;

    for (const actor of this.actors) {
      const f = actor.fighter;
      const dist = dist2D(pPos.x, pPos.z, f.pos.x, f.pos.z);
      const t = this.elapsed * 2.4 + actor.phase;

      // Balanceo suave de espera y baile para el esqueleto.
      const sway = f.id === 'skeleton' ? Math.sin(t * 2.2) * 0.45 : Math.sin(t) * 0.14;
      actor.leftArm.rotation.x = sway;
      actor.rightArm.rotation.x = -sway;
      actor.leftLeg.rotation.x = f.id === 'skeleton' ? -sway * 0.6 : 0;
      actor.rightLeg.rotation.x = f.id === 'skeleton' ? sway * 0.6 : 0;
      const hover = f.id === 'ghost' ? Math.sin(t * 1.4) * 0.25 + 0.25 : Math.sin(t * 1.2) * 0.04;
      actor.group.position.set(f.pos.x, actor.baseY + hover, f.pos.z);

      if (dist < 10) {
        const targetYaw = Math.atan2(pPos.x - f.pos.x, pPos.z - f.pos.z);
        actor.group.rotation.y = targetYaw;
      }

      if (this.defeated.has(f.id)) {
        if (dist <= 3 && !this.reminded.has(f.id)) {
          this.reminded.add(f.id);
          this.ctx.say('¡Mañana la revancha!');
        } else if (dist > 4.5) {
          this.reminded.delete(f.id);
        }
      }
    }

    for (const camel of this.camels) {
      if (!camel.group.visible) continue;
      camel.head.rotation.x = Math.sin(this.elapsed * 1.5 + camel.phase) * 0.1;
    }

    if (this.star.visible) {
      this.star.rotation.y += dt * 1.2;
      const kingsPos = this.ctx.places.get('kings');
      if (kingsPos) {
        this.star.position.y = kingsPos.y + 11 + Math.sin(this.elapsed * 2) * 0.4;
      }
    }

    let inXmas = false;
    let inHalloweenNow = false;
    for (const zone of seasonalZones) {
      const d = dist2D(pPos.x, pPos.z, zone.x, zone.z);
      if (d <= zone.radius) {
        if (zone.kind === 'xmas') inXmas = true;
        if (zone.kind === 'halloween') inHalloweenNow = true;
      }
    }

    this.snow.visible = inXmas;
    if (inXmas) {
      const half = SNOW_SPREAD * 0.5;
      for (let i = 0; i < SNOW_COUNT; i++) {
        const idx = i * 3;
        let x = this.snowPositions[idx] + Math.sin(this.elapsed + i) * dt * 0.35;
        let y = this.snowPositions[idx + 1] - this.snowSpeeds[i] * dt;
        let z = this.snowPositions[idx + 2] + Math.cos(this.elapsed * 0.8 + i) * dt * 0.35;

        if (y < pPos.y - 2) y = pPos.y + SNOW_HEIGHT - 2;
        if (y > pPos.y + SNOW_HEIGHT) y = pPos.y + Math.random() * SNOW_HEIGHT;
        if (x < pPos.x - half) x += SNOW_SPREAD;
        if (x > pPos.x + half) x -= SNOW_SPREAD;
        if (z < pPos.z - half) z += SNOW_SPREAD;
        if (z > pPos.z + half) z -= SNOW_SPREAD;

        this.snowPositions[idx] = x;
        this.snowPositions[idx + 1] = y;
        this.snowPositions[idx + 2] = z;
      }
      const attr = this.snow.geometry.getAttribute('position') as THREE.BufferAttribute;
      attr.needsUpdate = true;
    }

    const fog = this.ctx.scene.fog;
    if (fog instanceof THREE.Fog) {
      if (inHalloweenNow) {
        // Guarda la niebla normal (la que deje la calidad automática) para recuperarla al salir.
        if (!this.inHalloween) this.savedFog = [fog.near, fog.far];
        fog.color.lerp(this.halloweenFog, 0.65);
        fog.near = HALLOWEEN_FOG_NEAR;
        fog.far = HALLOWEEN_FOG_FAR;
      } else if (this.inHalloween) {
        [fog.near, fog.far] = this.savedFog;
      }
    }
    this.inHalloween = inHalloweenNow;
  }

  nearest(playerPos: THREE.Vector3, maxDist: number): Fighter | null {
    let best: Fighter | null = null;
    let bestDist = maxDist;
    for (const fighter of fighters) {
      if (this.defeated.has(fighter.id)) continue;
      const d = playerPos.distanceTo(fighter.pos);
      if (d <= bestDist) {
        bestDist = d;
        best = fighter;
      }
    }
    return best;
  }

  isDefeated(id: string): boolean {
    return this.defeated.has(id);
  }

  markDefeated(id: string): void {
    this.defeated.add(id);
  }

  onNewDay(): void {
    this.defeated.clear();
    this.reminded.clear();
  }

  serialize(): SeasonalSaveData {
    const positions: Record<string, [number, number, number]> = {};
    for (const f of fighters) {
      positions[f.id] = [f.pos.x, f.pos.y, f.pos.z];
    }
    return {
      defeated: Array.from(this.defeated),
      zones: seasonalZones.map((z) => ({ ...z })),
      positions,
    };
  }

  deserialize(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const data = raw as Partial<SeasonalSaveData>;
    this.defeated.clear();
    this.reminded.clear();
    if (Array.isArray(data.defeated)) {
      for (const id of data.defeated) {
        if (typeof id === 'string') this.defeated.add(id);
      }
    }
    if (Array.isArray(data.zones)) {
      seasonalZones = data.zones.filter(
        (z): z is ZoneInfo =>
          !!z && typeof z.id === 'string' && typeof z.x === 'number' && typeof z.z === 'number' && typeof z.radius === 'number',
      );
      for (const z of seasonalZones) {
        this.ctx.places.set(z.id, new THREE.Vector3(z.x + 0.5, this.ctx.world.surfaceHeight(z.x, z.z), z.z + 0.5));
      }
    }
    if (data.positions && typeof data.positions === 'object') {
      for (const actor of this.actors) {
        const p = data.positions[actor.fighter.id];
        if (Array.isArray(p) && p.length === 3) {
          actor.fighter.pos.set(p[0], p[1], p[2]);
          actor.baseY = p[1];
          actor.group.position.copy(actor.fighter.pos);
          if (actor.fighter.id === 'santa') {
            this.ctx.places.set('santa', actor.fighter.pos.clone());
          }
        }
      }
    }
    this.placeCampProps();
  }
}
