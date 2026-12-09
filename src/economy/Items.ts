import type { GameContext } from '../game/GameContext';
import type { Inventory, InventoryItem } from '../ui/Inventory';
import { BLOCKS, Block } from '../world/blocks';
import { EXTRA_ITEMS, splitQuality, STARS } from '../granja/items';
import { MUSEUM_ITEMS } from '../museum/pieces';

export interface ItemInfo {
  id: string;
  name: string;
  emoji: string;
  description: string;
  protection?: number;
}

export const ITEMS = [
  { id: 'coins', name: 'Monedas', emoji: '🪙', description: 'Sirven para comprar en las tiendas.' },
  { id: 'stick', name: 'Palos', emoji: '🪵', description: 'Sirven para hacer mangos.' },
  { id: 'workbench', name: 'Mesa de trabajo', emoji: '🛠️', description: 'Colócala para fabricar más cosas.' },
  { id: 'chest', name: 'Cofre', emoji: '📦', description: 'Colócalo para guardar tus cosas.' },
  { id: 'wood_pickaxe', name: 'Pico de madera', emoji: '⛏️', description: 'Para picar piedra y minerales.' },
  { id: 'stone_pickaxe', name: 'Pico de piedra', emoji: '⛏️', description: 'Un pico más fuerte, de piedra.' },
  { id: 'wood_axe', name: 'Hacha de madera', emoji: '🪓', description: 'Para cortar árboles.' },
  { id: 'hoe', name: 'Azada', emoji: '🧑‍🌾', description: 'Prepara la tierra para plantar.' },
  { id: 'sword', name: 'Espada de madera', emoji: '🗡️', description: 'Pega el doble de fuerte.' },
  { id: 'armor_helmet', name: 'Casco', emoji: '🪖', description: 'Protege la cabeza.', protection: 0.1 },
  { id: 'armor_chest', name: 'Peto', emoji: '🛡️', description: 'Protege el pecho.', protection: 0.3 },
  { id: 'armor_legs', name: 'Pantalón de armadura', emoji: '👖', description: 'Protege las piernas.', protection: 0.2 },
  { id: 'armor_boots', name: 'Botas', emoji: '🥾', description: 'Protegen los pies.', protection: 0.1 },
  { id: 'bread', name: 'Pan', emoji: '🍞', description: 'Recupera 3 corazones.' },
  { id: 'apple', name: 'Manzana', emoji: '🍎', description: 'Recupera 1 corazón.' },
  { id: 'dragon_egg', name: 'Huevo de dragón', emoji: '🥚', description: '¿Qué saldrá de aquí? ¡Guárdalo bien!' },
  { id: 'map', name: 'Mapa del tesoro', emoji: '🗺️', description: 'Te dice dónde está el tesoro.' },
  { id: 'seeds', name: 'Semillas', emoji: '🌱', description: 'Plántalas en tierra arada.' },
  { id: 'crop', name: 'Cosecha', emoji: '🌾', description: 'Véndela o haz pan con ella.' },
  { id: 'seeds_carrot', name: 'Semillas de zanahoria', emoji: '🥕', description: 'Crecen en 2 días.' },
  { id: 'seeds_tomato', name: 'Semillas de tomate', emoji: '🍅', description: 'Crecen en 3 días.' },
  { id: 'seeds_corn', name: 'Semillas de maíz', emoji: '🌽', description: 'Crecen en 3 días.' },
  { id: 'seeds_strawberry', name: 'Semillas de fresa', emoji: '🍓', description: 'Crecen en 4 días.' },
  { id: 'seeds_pumpkin', name: 'Semillas de calabaza', emoji: '🎃', description: 'Crecen despacio pero valen mucho.' },
  { id: 'carrot', name: 'Zanahoria', emoji: '🥕', description: 'Véndela en la caja de venta.' },
  { id: 'tomato', name: 'Tomate', emoji: '🍅', description: 'Véndelo en la caja de venta.' },
  { id: 'corn', name: 'Maíz', emoji: '🌽', description: 'Véndelo en la caja de venta.' },
  { id: 'strawberry', name: 'Fresa', emoji: '🍓', description: 'Véndela en la caja de venta.' },
  { id: 'pumpkin', name: 'Calabaza', emoji: '🎃', description: 'Véndela en la caja de venta.' },
  { id: 'egg', name: 'Huevo', emoji: '🥚', description: 'Lo ponen las gallinas cada mañana.' },
  { id: 'milk', name: 'Leche', emoji: '🥛', description: 'La dan las vacas cada mañana.' },
  { id: 'chicken', name: 'Gallina', emoji: '🐔', description: 'Va directa a tu corral.' },
  { id: 'cow', name: 'Vaca', emoji: '🐄', description: 'Va directa a tu corral.' },
] as const satisfies readonly ItemInfo[];

export interface ItemStack {
  item: InventoryItem;
  amount: number;
}

const catalog = new Map<string, ItemInfo>([...ITEMS, ...EXTRA_ITEMS, ...MUSEUM_ITEMS].map((item) => [item.id, item]));

export function isKnownBlock(value: number): value is Block {
  return Number.isInteger(value) && Object.prototype.hasOwnProperty.call(BLOCKS, value);
}

// Objeto que existe en el juego (catálogo de objetos o bloque). Para lo que llega por red de otro jugador.
export function isKnownItem(item: unknown): item is InventoryItem {
  if (typeof item === 'number') return isKnownBlock(item) && item !== Block.Air;
  return typeof item === 'string' && item !== 'coins' && catalog.has(splitQuality(item).base);
}

export function itemName(item: InventoryItem): string {
  if (typeof item === 'number') return BLOCKS[item]?.name ?? `Bloque ${item}`;
  const { base, stars } = splitQuality(item);
  return (catalog.get(base)?.name ?? base.replace(/_/g, ' ')) + STARS[stars];
}

export function itemEmoji(id: string): string {
  return catalog.get(splitQuality(id).base)?.emoji ?? '🎁';
}

export function inventoryStacks(inventory: Inventory): ItemStack[] {
  const { blocks, items } = inventory.serialize();
  const stacks: ItemStack[] = [];
  for (const [key, amount] of Object.entries(blocks)) {
    const item = Number(key);
    if (isKnownBlock(item)) stacks.push({ item, amount });
  }
  for (const [item, amount] of Object.entries(items)) stacks.push({ item, amount });
  return stacks;
}

export function takeFromInventory(inventory: Inventory, item: InventoryItem, amount: number): boolean {
  const remaining = inventory.count(item) - amount;
  if (!Number.isSafeInteger(amount) || amount <= 0 || !(remaining >= 0)) return false;
  if (!inventory.creative) return inventory.remove(item, amount);

  // Las compras y los cofres usan cantidades reales también en creativo.
  const data = inventory.serialize();
  if (typeof item === 'number') {
    if (remaining === 0) delete data.blocks[item];
    else data.blocks[item] = remaining;
  } else {
    if (remaining === 0) delete data.items[item];
    else data.items[item] = remaining;
  }
  inventory.deserialize(data);
  return true;
}

// Las piezas sueltas de la tienda se suman. Las armaduras completas (cobre, hierro, diamante) no se suman:
// cuenta la mejor de todas.
const FULL_ARMOR = new Set(['copper_armor', 'iron_armor', 'diamond_armor']);
export function applyArmor(ctx: GameContext): void {
  let pieces = 0;
  let full = 0;
  for (const item of catalog.values()) {
    if (!item.protection || ctx.inventory.count(item.id) <= 0) continue;
    if (FULL_ARMOR.has(item.id)) full = Math.max(full, item.protection);
    else pieces += item.protection;
  }
  ctx.health.armor = Math.min(0.85, Math.round(Math.max(Math.min(0.8, pieces), full) * 100) / 100);
}
