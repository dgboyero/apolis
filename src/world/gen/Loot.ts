import { Block } from '../blocks';

export interface LootItem {
  item: string | number;
  count: number;
}

const ARMOR_PIECES = [
  'armor_helmet',
  'armor_chest',
  'armor_legs',
  'armor_boots',
] as const;

const PORTAL_KEYS = [
  'key_fire',
  'key_ice',
  'key_sky',
  'key_sweet',
  'key_shadow',
] as const;

const COMMON_ORES: readonly Block[] = [
  Block.CoalOre,
  Block.CopperOre,
  Block.IronOre,
];

const RARE_ORES: readonly Block[] = [
  Block.GoldOre,
  Block.LapisOre,
  Block.RedOre,
  Block.DiamondOre,
];

function pick<T>(list: readonly T[], rnd: () => number): T {
  return list[Math.floor(rnd() * list.length)];
}

function randInt(min: number, max: number, rnd: () => number): number {
  return min + Math.floor(rnd() * (max - min + 1));
}

function pickKeyForKind(kind: string, rnd: () => number): string {
  if (kind === 'pyramid') return rnd() < 0.65 ? 'key_fire' : pick(PORTAL_KEYS, rnd);
  if (kind === 'ice') return rnd() < 0.65 ? 'key_ice' : pick(PORTAL_KEYS, rnd);
  if (kind === 'jungle') return rnd() < 0.65 ? 'key_sky' : pick(PORTAL_KEYS, rnd);
  if (kind === 'village') return rnd() < 0.65 ? 'key_sweet' : pick(PORTAL_KEYS, rnd);
  if (kind === 'dungeon') return rnd() < 0.65 ? 'key_shadow' : pick(PORTAL_KEYS, rnd);
  return pick(PORTAL_KEYS, rnd);
}

// Genera el botin determinista de un cofre segun el tipo de estructura.
export function lootFor(kind: string, rnd: () => number): LootItem[] {
  const items: LootItem[] = [];

  if (kind === 'village') {
    items.push({ item: 'coins', count: randInt(4, 10, rnd) });
    items.push({ item: pick(COMMON_ORES, rnd), count: randInt(2, 5, rnd) });
    if (rnd() < 0.35) {
      items.push({ item: pick(ARMOR_PIECES, rnd), count: 1 });
    } else if (rnd() < 0.6) {
      items.push({ item: Block.Gold, count: 1 });
    }
    if (rnd() < 0.05) {
      items.push({ item: pickKeyForKind(kind, rnd), count: 1 });
    }
    return items;
  }

  const isBossTier = kind === 'castle' || kind === 'ice' || kind === 'pyramid' || kind === 'jungle';
  const coins = isBossTier ? randInt(12, 24, rnd) : randInt(8, 16, rnd);
  items.push({ item: 'coins', count: coins });

  if (isBossTier) {
    items.push({ item: Block.Gold, count: randInt(2, 4, rnd) });
    items.push({ item: pick(RARE_ORES, rnd), count: randInt(2, 4, rnd) });
  } else {
    items.push({ item: Block.Gold, count: randInt(1, 3, rnd) });
    items.push({ item: pick(rnd() < 0.5 ? RARE_ORES : COMMON_ORES, rnd), count: randInt(2, 5, rnd) });
  }

  // Equipo de combate y proteccion.
  const gearRoll = rnd();
  if (gearRoll < 0.4) {
    items.push({ item: 'sword', count: 1 });
  } else if (gearRoll < 0.85) {
    items.push({ item: pick(ARMOR_PIECES, rnd), count: 1 });
  }

  // Llaves de portales raras y huevo de dragon muy raro.
  const keyChance = isBossTier ? 0.16 : 0.1;
  if (rnd() < keyChance) {
    items.push({ item: pickKeyForKind(kind, rnd), count: 1 });
  }

  const eggChance = kind === 'castle' || kind === 'dungeon' ? 0.03 : 0.015;
  if (rnd() < eggChance) {
    items.push({ item: 'dragon_egg', count: 1 });
  }

  return items;
}
