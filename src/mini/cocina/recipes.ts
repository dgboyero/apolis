// Recetas de la cocina con lo cosechado. Los ingredientes son los ids reales de la cosecha (src/farm2/Crops.ts):
// 'crop' es el trigo. Los platos se guardan en la mochila: se comen (FOODS de src/economy/Crafting.ts)
// o se venden (src/granja/sell.ts). Sus nombres están en src/granja/items.ts.

export type Step = 'cut' | 'stir' | 'bake';

export interface Recipe {
  id: string; // id del plato en la mochila
  name: string;
  emoji: string;
  need: Record<string, number>;
  steps: Step[];
  hearts: number;
  price: number;
}

export const INGREDIENTS: Record<string, { name: string; emoji: string; seeds: string }> = {
  crop: { name: 'trigo', emoji: '🌾', seeds: 'semillas de trigo' },
  carrot: { name: 'zanahoria', emoji: '🥕', seeds: 'semillas de zanahoria' },
  tomato: { name: 'tomate', emoji: '🍅', seeds: 'semillas de tomate' },
  corn: { name: 'maíz', emoji: '🌽', seeds: 'semillas de maíz' },
  strawberry: { name: 'fresa', emoji: '🍓', seeds: 'semillas de fresa' },
  pumpkin: { name: 'calabaza', emoji: '🎃', seeds: 'semillas de calabaza' },
  melon: { name: 'melón', emoji: '🍈', seeds: 'semillas de melón (en verano)' },
  blueberry: { name: 'arándanos', emoji: '🫐', seeds: 'semillas de arándano (en verano)' },
};

export const RECIPES: Recipe[] = [
  { id: 'dish_soup', name: 'Sopa de huerta', emoji: '🍲', need: { carrot: 2, tomato: 1 }, steps: ['cut', 'stir', 'bake'], hearts: 3, price: 20 },
  { id: 'dish_salad', name: 'Ensalada', emoji: '🥗', need: { tomato: 1, carrot: 1, corn: 1 }, steps: ['cut', 'stir'], hearts: 3, price: 22 },
  { id: 'dish_cornbread', name: 'Pan de maíz', emoji: '🍞', need: { corn: 2, crop: 1 }, steps: ['stir', 'bake'], hearts: 3, price: 18 },
  { id: 'dish_cake', name: 'Tarta de fresas', emoji: '🍰', need: { strawberry: 2, crop: 2 }, steps: ['cut', 'stir', 'bake'], hearts: 4, price: 30 },
  { id: 'dish_pie', name: 'Pastel de calabaza', emoji: '🥧', need: { pumpkin: 1, crop: 1 }, steps: ['cut', 'stir', 'bake'], hearts: 4, price: 34 },
  { id: 'dish_shake', name: 'Batido de frutas', emoji: '🥤', need: { blueberry: 1, strawberry: 1, melon: 1 }, steps: ['cut', 'stir'], hearts: 3, price: 30 },
];

// Receta de práctica: no gasta nada y no da premio.
export const PRACTICE: Recipe = { id: '', name: 'Tostada de práctica', emoji: '🍞', need: {}, steps: ['cut', 'bake'], hearts: 0, price: 0 };
