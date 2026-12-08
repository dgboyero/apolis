import { GIANT_CAPES, GIANT_TROPHIES } from '../bosses/rewards';

// Catálogo de diversión: gorros, capas, colores de camiseta, muebles y premios por estrellas.
// Precio en monedas (0 = gratis). Lo que tiene star se gana con estrellas y no se compra.

export interface CatalogItem {
  id: string;
  name: string;
  emoji: string;
  price: number;
  star?: boolean;
  fest?: boolean; // se gana en las fiestas de la aldea
  giant?: boolean; // se gana venciendo a un jefe gigante
  color?: number;
}

export const HATS: CatalogItem[] = [
  { id: 'none', name: 'Sin gorro', emoji: '🙂', price: 0 },
  { id: 'cap', name: 'Gorra', emoji: '🧢', price: 0 },
  { id: 'wool', name: 'Gorro de lana', emoji: '🧶', price: 15 },
  { id: 'flower', name: 'Flor', emoji: '🌼', price: 20 },
  { id: 'chef', name: 'Gorro de cocinero', emoji: '👨‍🍳', price: 35 },
  { id: 'pirate', name: 'Sombrero pirata', emoji: '🏴', price: 50 },
  { id: 'horns', name: 'Casco con cuernos', emoji: '🐂', price: 70 },
  { id: 'hat_star', name: 'Gorro de estrella', emoji: '⭐', price: 0, star: true },
  { id: 'hat_wizard', name: 'Sombrero de mago', emoji: '🧙', price: 0, star: true },
  { id: 'hat_crown', name: 'Corona', emoji: '👑', price: 0, star: true },
];

export const CAPES: CatalogItem[] = [
  { id: 'none', name: 'Sin capa', emoji: '🙂', price: 0 },
  { id: 'red', name: 'Capa roja', emoji: '🟥', price: 0, color: 0xd62828 },
  { id: 'blue', name: 'Capa azul', emoji: '🟦', price: 20, color: 0x1d4ed8 },
  { id: 'green', name: 'Capa verde', emoji: '🟩', price: 20, color: 0x2a9d4b },
  { id: 'purple', name: 'Capa morada', emoji: '🟪', price: 30, color: 0x7b2cbf },
  { id: 'cape_star', name: 'Capa de estrellas', emoji: '✨', price: 0, star: true, color: 0x1b1f5c },
  { id: 'cape_rainbow', name: 'Capa arcoíris', emoji: '🌈', price: 0, star: true, color: 0xff5ca8 },
  { id: 'cape_galaxy', name: 'Capa de galaxia', emoji: '🌌', price: 0, star: true, color: 0x2b0a4f },
  // Únicas de los jefes gigantes.
  ...GIANT_CAPES,
];

// Colores de camiseta. El de estrella es dorado.
export const SHIRTS: CatalogItem[] = [
  { id: 'shirt0', name: 'Azul', emoji: '🔵', price: 0, color: 0x2f6fd6 },
  { id: 'shirt1', name: 'Naranja', emoji: '🟠', price: 0, color: 0xe0712c },
  { id: 'shirt2', name: 'Morada', emoji: '🟣', price: 0, color: 0x8651ad },
  { id: 'shirt3', name: 'Verde', emoji: '🟢', price: 0, color: 0x2fa35a },
  { id: 'shirt4', name: 'Roja', emoji: '🔴', price: 0, color: 0xd62828 },
  { id: 'shirt5', name: 'Amarilla', emoji: '🟡', price: 10, color: 0xf4c430 },
  { id: 'shirt6', name: 'Rosa', emoji: '🩷', price: 10, color: 0xff7eb6 },
  { id: 'shirt7', name: 'Negra', emoji: '⚫', price: 10, color: 0x22252b },
  { id: 'color_gold', name: 'Dorada', emoji: '🥇', price: 0, star: true, color: 0xffc800 },
];

export const FURNITURE: CatalogItem[] = [
  { id: 'chair', name: 'Silla', emoji: '🪑', price: 8 },
  { id: 'table', name: 'Mesa', emoji: '🟫', price: 12 },
  { id: 'bed', name: 'Cama', emoji: '🛏️', price: 25 },
  { id: 'sofa', name: 'Sofá', emoji: '🛋️', price: 30 },
  { id: 'lamp', name: 'Lámpara', emoji: '💡', price: 12 },
  { id: 'plant', name: 'Planta', emoji: '🪴', price: 8 },
  { id: 'shelf', name: 'Estantería', emoji: '📚', price: 20 },
  { id: 'rug', name: 'Alfombra', emoji: '🟥', price: 10 },
  { id: 'picture', name: 'Cuadro', emoji: '🖼️', price: 15 },
  { id: 'fishbowl', name: 'Pecera', emoji: '🐠', price: 25 },
  { id: 'furn_lamp_star', name: 'Lámpara estrella', emoji: '🌟', price: 0, star: true },
  { id: 'furn_trophy', name: 'Trofeo de estrellas', emoji: '🏆', price: 0, star: true },
  // Exclusivos de las fiestas (medalla de oro).
  { id: 'fest_flowers', name: 'Carrito de flores', emoji: '💐', price: 0, star: true, fest: true },
  { id: 'fest_boat', name: 'Barquita de feria', emoji: '⛵', price: 0, star: true, fest: true },
  { id: 'fest_pumpkin', name: 'Calabaza farol', emoji: '🎃', price: 0, star: true, fest: true },
  { id: 'fest_snowman', name: 'Muñeco de nieve', emoji: '⛄', price: 0, star: true, fest: true },
  // Trofeos de los jefes gigantes.
  ...GIANT_TROPHIES,
  // Premio de la Olimpiada del cole (src/mini/olimpiada/): una medalla en las tres pruebas.
  { id: 'furn_olympic_cup', name: 'Copa de la Olimpiada', emoji: '🏆', price: 0, star: true },
];

// Premio cada 5 estrellas: monedas extra y algo especial.
export const REWARDS: Array<{ coins: number; unlock?: string }> = [
  { coins: 10, unlock: 'hat_star' },
  { coins: 0, unlock: 'cape_star' },
  { coins: 20, unlock: 'color_gold' },
  { coins: 0, unlock: 'furn_lamp_star' },
  { coins: 20, unlock: 'hat_wizard' },
  { coins: 0, unlock: 'cape_rainbow' },
  { coins: 40, unlock: 'furn_trophy' },
  { coins: 0, unlock: 'hat_crown' },
  { coins: 80 },
  { coins: 150, unlock: 'cape_galaxy' },
];

const ALL = [...HATS, ...CAPES, ...SHIRTS, ...FURNITURE];

export function itemById(id: string): CatalogItem | undefined {
  return ALL.find((i) => i.id === id);
}

export function unlockName(id: string): string {
  const it = itemById(id);
  return it ? `${it.emoji} ${it.name}` : id;
}

// Se puede usar: gratis, comprado o ganado con estrellas.
export function owned(item: CatalogItem, unlocked: string[]): boolean {
  return (item.price === 0 && !item.star) || unlocked.includes(item.id);
}
