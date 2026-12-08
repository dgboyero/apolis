import { Block } from '../world/blocks';
import { EXTRA_ITEMS, qualityId, STARS } from './items';

// Precios de venta de lo nuevo (lingotes, gemas, pesca, animales). Las cosechas los toman de Crops.
const PRICES: Record<string, number> = {
  copper_ingot: 12, iron_ingot: 20, gold_ingot: 35, amethyst: 30, crystal: 80,
  truffle: 40, wool: 15, melon: 14, sunflower: 8, blueberry: 10, grilled_fish: 12,
  fish_sardine: 6, fish_trout: 9, fish_sun: 10, fish_bream: 12, fish_salmon: 14, fish_carp: 5,
  fish_cod: 12, fish_ice: 18, fish_moon: 25, fish_star: 60,
  dish_soup: 20, dish_salad: 22, dish_cornbread: 18, dish_cake: 30, dish_pie: 34, dish_shake: 30,
};

export interface SellRow { item: Block | string; name: string; emoji: string; price: number }

export function extraSellables(crops: ReadonlyArray<{ harvestItem: string; name: string; emoji: string; sellPrice: number }>): SellRow[] {
  const rows: SellRow[] = [];
  for (const it of EXTRA_ITEMS) {
    const price = PRICES[it.id];
    if (price && !crops.some((c) => c.harvestItem === it.id)) rows.push({ item: it.id, name: it.name, emoji: it.emoji, price });
  }
  // Cosechas de plata (⭐⭐) y de oro (⭐⭐⭐): valen 1,5 y 2 veces más.
  for (const stars of [2, 3]) {
    for (const c of crops) {
      rows.push({ item: qualityId(c.harvestItem, stars), name: c.name + STARS[stars], emoji: c.emoji, price: Math.ceil(c.sellPrice * (stars === 2 ? 1.5 : 2)) });
    }
  }
  return rows;
}
