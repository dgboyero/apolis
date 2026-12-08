import { Block } from '../world/blocks';
import type { World } from '../world/World';
import { SEA_LEVEL, WORLD_HEIGHT } from '../world/gen/ChunkGen';

// Busca un sitio llano y libre para construir (arenas de los gigantes y museo) y lo allana.
// Todo es determinista con la semilla: anfitrión e invitado eligen el mismo sitio y lo construyen
// dentro de la base del mundo (world.beginBaseline), así no va en el guardado ni por la red.
export interface Site {
  x: number;
  y: number; // altura de los pies (el suelo está en y - 1)
  z: number;
}

export interface Avoid {
  x: number;
  z: number;
  r: number;
}

// Bloques naturales: se pueden pisar al construir. Lo demás es de alguien (casas, estrellas, portales).
const NATURAL = new Set<Block>([
  Block.Air, Block.Grass, Block.Dirt, Block.Stone, Block.Sand, Block.Wood, Block.Leaves,
  Block.CoalOre, Block.CopperOre, Block.IronOre, Block.GoldOre, Block.LapisOre, Block.RedOre, Block.DiamondOre,
  Block.Snow, Block.Ice, Block.Sandstone, Block.Cactus, Block.JungleWood, Block.JungleLeaves, Block.PineLeaves,
  Block.SnowGrass, Block.Gravel, Block.MossyStone, Block.Basalt, Block.Magma, Block.PackedIce, Block.Cloud,
  Block.SkyStone, Block.CandyCane, Block.Gingerbread, Block.Frosting, Block.ShadowGrass, Block.ShadowWood, Block.Lava,
]);

export interface FindOpts {
  radii: number[]; // distancias al centro que se prueban
  size: number; // radio (o media diagonal) de lo que se construye
  avoid: Avoid[];
  water: boolean; // false: descarta sitios con agua (mundo principal)
  voidOk: boolean; // true: vale aunque debajo no haya suelo (Islas del Cielo)
  fixedY?: number; // altura fija (Islas del Cielo)
}

export function findSite(world: World, cx: number, cz: number, o: FindOpts): Site {
  const cands: Array<{ x: number; z: number; y: number; score: number }> = [];
  for (const r of o.radii) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + r * 0.37;
      const x = Math.round(cx + Math.cos(a) * r);
      const z = Math.round(cz + Math.sin(a) * r);
      if (o.avoid.some((v) => Math.hypot(v.x - x, v.z - z) < v.r + o.size)) continue;
      const hs: number[] = [];
      let bad = false;
      let voids = 0;
      for (let dz = -o.size; dz <= o.size; dz += 3) {
        for (let dx = -o.size; dx <= o.size; dx += 3) {
          const s = world.sample(x + dx, z + dz);
          if (s.h <= 0) voids++;
          else if (!o.water && (s.h <= SEA_LEVEL || s.top === Block.Water)) bad = true;
          else hs.push(s.h);
        }
      }
      if (bad || (!o.voidOk && voids > 0)) continue;
      if (!hs.length && o.fixedY === undefined) continue;
      hs.sort((p, q) => p - q);
      const y = o.fixedY ?? hs[Math.floor(hs.length / 2)];
      const spread = hs.length ? hs[hs.length - 1] - hs[0] : 0;
      cands.push({ x, z, y, score: spread + voids * 0.2 + r * 0.02 });
    }
  }
  cands.sort((p, q) => p.score - q.score);
  for (const c of cands.slice(0, 6)) {
    if (isFree(world, c.x, c.z, c.y, o.size)) return { x: c.x, y: c.y, z: c.z };
  }
  const c = cands[0] ?? { x: Math.round(cx + o.radii[0]), z: Math.round(cz), y: o.fixedY ?? world.surfaceHeight(Math.round(cx + o.radii[0]), Math.round(cz)) };
  return { x: c.x, y: c.y, z: c.z };
}

// Nada construido por otros dentro de la zona (de dos bloques bajo el suelo a 14 por encima).
function isFree(world: World, x: number, z: number, y: number, size: number): boolean {
  for (let dz = -size; dz <= size; dz++) {
    for (let dx = -size; dx <= size; dx++) {
      for (let yy = Math.max(0, y - 2); yy < Math.min(WORLD_HEIGHT, y + 14); yy++) {
        if (!NATURAL.has(world.get(x + dx, yy, z + dz))) return false;
      }
    }
  }
  return true;
}

// Arena redonda: suelo de 4 bloques, aire encima, columnas alrededor y cuatro entradas con escalones.
export function stampArena(world: World, s: Site, r: number, floor: Block, rim: Block, pillar: Block, voidOk: boolean): void {
  const put = (x: number, y: number, z: number, b: Block) => world.set(x, y, z, b, false, 'system');
  for (let dz = -r - 1; dz <= r + 1; dz++) {
    for (let dx = -r - 1; dx <= r + 1; dx++) {
      const d = Math.hypot(dx, dz);
      if (d > r + 0.5) continue;
      const top = d > r - 1.2 ? rim : (Math.floor(d) % 4 === 0 ? rim : floor);
      for (let y = s.y - 4; y < s.y; y++) put(s.x + dx, y, s.z + dz, y === s.y - 1 ? top : floor);
      for (let y = s.y; y < Math.min(WORLD_HEIGHT, s.y + 16); y++) put(s.x + dx, y, s.z + dz, Block.Air);
    }
  }
  // Columnas que marcan el borde (sin tapar las entradas).
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.round(s.x + Math.cos(a) * (r - 0.5));
    const z = Math.round(s.z + Math.sin(a) * (r - 0.5));
    for (let y = s.y; y < s.y + 3; y++) put(x, y, z, pillar);
    put(x, s.y + 3, z, Block.Torch);
  }
  // Entradas: escalones si el terreno está más bajo, pasillo si está más alto.
  for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let k = 1; k <= 14; k++) {
      for (let w = -1; w <= 1; w++) {
        const x = s.x + ux * (r + k) + (uz !== 0 ? w : 0);
        const z = s.z + uz * (r + k) + (ux !== 0 ? w : 0);
        const ground = voidOk ? 0 : world.surfaceHeight(x, z);
        const step = s.y - k;
        if (!voidOk && ground < step) for (let y = Math.max(0, ground); y < step; y++) put(x, y, z, floor);
        if (ground > s.y) for (let y = s.y; y < Math.min(WORLD_HEIGHT, ground + 2); y++) put(x, y, z, Block.Air);
      }
    }
  }
}

// Puente de 3 de ancho entre dos puntos (Islas del Cielo), con barandilla baja.
export function stampBridge(world: World, ax: number, az: number, bx: number, bz: number, y: number, floor: Block, rail: Block): void {
  const put = (x: number, yy: number, z: number, b: Block) => world.set(x, yy, z, b, false, 'system');
  const len = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / len, uz = (bz - az) / len;
  for (let t = 0; t <= len; t += 0.5) {
    const cx = ax + ux * t, cz = az + uz * t;
    for (let w = -1.5; w <= 1.5; w += 0.5) {
      const x = Math.round(cx - uz * w), z = Math.round(cz + ux * w);
      if (world.get(x, y - 1, z) === Block.Air) put(x, y - 1, z, Math.abs(w) > 1.2 ? rail : floor);
    }
  }
}
