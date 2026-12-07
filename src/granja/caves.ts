import type { GameContext } from '../game/GameContext';
import { Block } from '../world/blocks';
import { HEIGHT, SIZE_X, SIZE_Z } from '../world/World';
import { mulberry32 } from '../world/noise';

const CARVABLE = new Set<Block>([
  Block.Stone, Block.Dirt, Block.Grass, Block.Sand, Block.CoalOre, Block.CopperOre, Block.IronOre,
  Block.LapisOre, Block.GoldOre, Block.RedOre, Block.DiamondOre,
]);

// Mineral para la pared de una cueva según la profundidad: cuanto más abajo, mejor.
function wallOre(y: number, r: number): Block {
  const table: Array<[Block, number]> = y < 7
    ? [[Block.DiamondOre, 9], [Block.GoldOre, 12], [Block.RedOre, 12], [Block.LapisOre, 10], [Block.IronOre, 27], [Block.CopperOre, 15], [Block.CoalOre, 15]]
    : y < 12
      ? [[Block.IronOre, 30], [Block.CopperOre, 30], [Block.CoalOre, 22], [Block.LapisOre, 8], [Block.GoldOre, 6], [Block.DiamondOre, 4]]
      : [[Block.CoalOre, 50], [Block.CopperOre, 40], [Block.IronOre, 10]];
  let roll = r * table.reduce((s, [, w]) => s + w, 0);
  for (const [b, w] of table) if ((roll -= w) < 0) return b;
  return Block.CoalOre;
}

// Cuevas con entrada a la vista, antorchas y minerales en las paredes. Se excavan una vez por mundo.
// Sin ellas los minerales estaban todos enterrados y los niños no los veían nunca.
export function carveCaves(ctx: GameContext, seed: number): void {
  const w = ctx.world;
  const rnd = mulberry32(seed ^ 0x6a7e5c11);
  const touched = new Set<number>();
  const avoid = [...ctx.places.entries()].map(([k, p]) => ({ x: p.x, z: p.z, r: k === 'village' ? 22 : 9 }));
  // En partidas antiguas, lejos de donde está el jugador (su casa suele estar cerca).
  avoid.push({ x: ctx.player.pos.x, z: ctx.player.pos.z, r: 14 });
  const blocked = (x: number, z: number) => avoid.some((a) => (a.x - x) ** 2 + (a.z - z) ** 2 < a.r * a.r);

  const sphere = (cx: number, cy: number, cz: number, r: number) => {
    const ri = Math.ceil(r);
    for (let dx = -ri; dx <= ri; dx++)
      for (let dy = -ri; dy <= ri; dy++)
        for (let dz = -ri; dz <= ri; dz++) {
          if (dx * dx + dy * dy * 1.4 + dz * dz > r * r) continue;
          const x = Math.round(cx + dx), y = Math.round(cy + dy), z = Math.round(cz + dz);
          if (y < 2 || y >= HEIGHT - 1 || x < 2 || z < 2 || x >= SIZE_X - 2 || z >= SIZE_Z - 2) continue;
          if (!CARVABLE.has(w.get(x, y, z))) continue;
          // No dejar colgando lo que haya encima (cultivos, casas, cofres): solo terreno, aire u hojas.
          const above = w.get(x, y + 1, z);
          if (above !== Block.Air && above !== Block.Leaves && above !== Block.Wood && above !== Block.Torch && !CARVABLE.has(above)) continue;
          // Nunca abrir bajo el agua: el agua no fluye y quedaría colgando.
          if (w.get(x, y + 1, z) === Block.Water || w.get(x + 1, y, z) === Block.Water || w.get(x - 1, y, z) === Block.Water ||
              w.get(x, y, z + 1) === Block.Water || w.get(x, y, z - 1) === Block.Water) continue;
          w.set(x, y, z, Block.Air, false);
          touched.add((x >> 4) + (z >> 4) * 16);
        }
  };

  const decorate = (cx: number, cy: number, cz: number, r: number) => {
    for (let k = 0; k < 3; k++) {
      const a = rnd() * Math.PI * 2, e = (rnd() - 0.5) * 1.6;
      const x = Math.round(cx + Math.cos(a) * (r + 0.8)), y = Math.round(cy + e * r), z = Math.round(cz + Math.sin(a) * (r + 0.8));
      if (w.get(x, y, z) === Block.Stone && rnd() < 0.55) w.set(x, y, z, wallOre(y, rnd()), false);
    }
  };

  const worm = (sx: number, sz: number, length: number, deep: number) => {
    let x = sx + 0.5, z = sz + 0.5, y = w.surfaceHeight(sx, sz) - 1;
    let yaw = rnd() * Math.PI * 2;
    for (let i = 0; i < length; i++) {
      const r = 1.3 + rnd() * 0.9 + (i > length * 0.6 ? 0.6 : 0);
      if (blocked(x, z)) return;
      sphere(x, y, z, r);
      if (i % 2 === 0) decorate(x, y, z, r);
      // Antorcha en el suelo de vez en cuando, para ver dentro.
      if (i % 11 === 6) {
        let fy = Math.round(y);
        while (fy > 2 && w.get(Math.round(x), fy - 1, Math.round(z)) === Block.Air) fy--;
        if (w.get(Math.round(x), fy, Math.round(z)) === Block.Air) w.set(Math.round(x), fy, Math.round(z), Block.Torch, false);
      }
      yaw += (rnd() - 0.5) * 0.7;
      const down = y > deep ? 0.75 : (rnd() - 0.5) * 0.4;
      x += Math.cos(yaw) * 0.9;
      z += Math.sin(yaw) * 0.9;
      y = Math.max(3, y - down);
      if (x < 4 || z < 4 || x > SIZE_X - 4 || z > SIZE_Z - 4) return;
    }
  };

  // Una cueva de inicio cerca de la aldea, con su sala de minerales al fondo.
  const village = ctx.places.get('village');
  if (village) {
    for (let tries = 0; tries < 20; tries++) {
      const a = rnd() * Math.PI * 2, d = 26 + rnd() * 10;
      const sx = Math.floor(village.x + Math.cos(a) * d), sz = Math.floor(village.z + Math.sin(a) * d);
      if (sx < 8 || sz < 8 || sx > SIZE_X - 8 || sz > SIZE_Z - 8 || blocked(sx, sz)) continue;
      if (w.get(sx, w.surfaceHeight(sx, sz) - 1, sz) !== Block.Grass) continue;
      worm(sx, sz, 46, 4);
      ctx.places.set('starter_cave', village.clone().set(sx + 0.5, w.surfaceHeight(sx, sz), sz + 0.5));
      break;
    }
  }
  for (let i = 0; i < 28; i++) {
    const sx = 8 + Math.floor(rnd() * (SIZE_X - 16)), sz = 8 + Math.floor(rnd() * (SIZE_Z - 16));
    worm(sx, sz, 40 + Math.floor(rnd() * 40), 3 + Math.floor(rnd() * 6));
  }
  // Un aviso por trozo tocado: la malla se rehace en segundo plano y la red no lo manda (es del sistema).
  for (const i of touched) {
    const x = (i % 16) * 16 + 8, z = Math.floor(i / 16) * 16 + 8;
    w.set(x, HEIGHT - 1, z, w.get(x, HEIGHT - 1, z), true, 'system');
  }
}
