import { Block } from '../world/blocks';

// Recetas nuevas: horno, fundición, picos, armaduras y cosas de granja y pesca.
// table: junto a una mesa de trabajo. furnace: junto a un horno (y gasta carbón o tronco como leña).
export interface ExtraRecipe {
  output: { item: Block | string; amount: number };
  ingredients: ReadonlyArray<{ item: Block | string; amount: number }>;
  table?: boolean;
  furnace?: boolean;
}

export const EXTRA_RECIPES: readonly ExtraRecipe[] = [
  { output: { item: Block.Torch, amount: 4 }, ingredients: [{ item: Block.CoalOre, amount: 1 }, { item: 'stick', amount: 1 }] },
  { output: { item: Block.Furnace, amount: 1 }, table: true, ingredients: [{ item: Block.Stone, amount: 8 }] },
  // Fundir en el horno: mineral + carbón = lingote.
  { output: { item: 'copper_ingot', amount: 1 }, furnace: true, ingredients: [{ item: Block.CopperOre, amount: 1 }, { item: Block.CoalOre, amount: 1 }] },
  { output: { item: 'iron_ingot', amount: 1 }, furnace: true, ingredients: [{ item: Block.IronOre, amount: 1 }, { item: Block.CoalOre, amount: 1 }] },
  { output: { item: 'gold_ingot', amount: 1 }, furnace: true, ingredients: [{ item: Block.GoldOre, amount: 1 }, { item: Block.CoalOre, amount: 1 }] },
  { output: { item: 'grilled_fish', amount: 1 }, furnace: true, ingredients: [{ item: 'fish_carp', amount: 1 }, { item: Block.Wood, amount: 1 }] },
  { output: { item: 'grilled_fish', amount: 1 }, furnace: true, ingredients: [{ item: 'fish_sardine', amount: 1 }, { item: Block.Wood, amount: 1 }] },
  // Picos.
  { output: { item: 'copper_pickaxe', amount: 1 }, table: true, ingredients: [{ item: 'copper_ingot', amount: 3 }, { item: 'stick', amount: 2 }] },
  { output: { item: 'iron_pickaxe', amount: 1 }, table: true, ingredients: [{ item: 'iron_ingot', amount: 3 }, { item: 'stick', amount: 2 }] },
  { output: { item: 'diamond_pickaxe', amount: 1 }, table: true, ingredients: [{ item: Block.DiamondOre, amount: 3 }, { item: 'stick', amount: 2 }] },
  // Armaduras completas.
  { output: { item: 'copper_armor', amount: 1 }, table: true, ingredients: [{ item: 'copper_ingot', amount: 6 }] },
  { output: { item: 'iron_armor', amount: 1 }, table: true, ingredients: [{ item: 'iron_ingot', amount: 6 }] },
  { output: { item: 'diamond_armor', amount: 1 }, table: true, ingredients: [{ item: Block.DiamondOre, amount: 5 }, { item: 'iron_ingot', amount: 2 }] },
  // Granja.
  { output: { item: 'copper_can', amount: 1 }, table: true, ingredients: [{ item: 'copper_ingot', amount: 3 }] },
  { output: { item: Block.Sprinkler, amount: 1 }, table: true, ingredients: [{ item: 'copper_ingot', amount: 2 }, { item: 'iron_ingot', amount: 1 }] },
  { output: { item: Block.Pot, amount: 1 }, table: true, ingredients: [{ item: Block.Dirt, amount: 2 }, { item: Block.Stone, amount: 2 }] },
  { output: { item: 'fishing_rod', amount: 1 }, table: true, ingredients: [{ item: 'stick', amount: 3 }] },
];
