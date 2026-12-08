// Objetos nuevos de granja, minería, pesca y aldea (v0.8). Solo datos: sin importar Items.ts.
export interface ExtraItem {
  id: string;
  name: string;
  emoji: string;
  description: string;
  protection?: number;
}

export const EXTRA_ITEMS: readonly ExtraItem[] = [
  // Lingotes y gemas.
  { id: 'copper_ingot', name: 'Lingote de cobre', emoji: '🟧', description: 'Sale del horno. Sirve para herramientas.' },
  { id: 'iron_ingot', name: 'Lingote de hierro', emoji: '⬜', description: 'Sale del horno. Muy resistente.' },
  { id: 'gold_ingot', name: 'Lingote de oro', emoji: '🟨', description: 'Brilla mucho y se vende caro.' },
  { id: 'geode', name: 'Geoda', emoji: '🪨', description: 'Ábrela en la aldea. ¡Lleva una sorpresa dentro!' },
  { id: 'amethyst', name: 'Amatista', emoji: '🔮', description: 'Una gema morada de una geoda.' },
  { id: 'crystal', name: 'Cristal de luna', emoji: '💠', description: 'Muy raro. Vale un montón.' },
  // Picos por niveles.
  { id: 'copper_pickaxe', name: 'Pico de cobre', emoji: '⛏️', description: 'Rompe rápido y saca oro y piedra roja.' },
  { id: 'iron_pickaxe', name: 'Pico de hierro', emoji: '⛏️', description: 'Muy rápido. Puede sacar diamantes.' },
  { id: 'diamond_pickaxe', name: 'Pico de diamante', emoji: '⛏️', description: 'El mejor pico. Rompe casi todo de un golpe.' },
  // Armaduras completas.
  { id: 'copper_armor', name: 'Armadura de cobre', emoji: '🛡️', description: 'Te protege la mitad del daño.', protection: 0.5 },
  { id: 'iron_armor', name: 'Armadura de hierro', emoji: '🛡️', description: 'Te protege mucho.', protection: 0.7 },
  { id: 'diamond_armor', name: 'Armadura de diamante', emoji: '💎', description: 'La armadura más fuerte.', protection: 0.85 },
  // Granja.
  { id: 'copper_can', name: 'Regadera de cobre', emoji: '🚿', description: 'Riega 9 casillas de golpe.' },
  { id: 'seeds_melon', name: 'Semillas de melón', emoji: '🍈', description: 'Verano. Crecen en 4 días.' },
  { id: 'seeds_sunflower', name: 'Semillas de girasol', emoji: '🌻', description: 'Verano y otoño. Crecen en 3 días.' },
  { id: 'seeds_blueberry', name: 'Semillas de arándano', emoji: '🫐', description: 'Verano. Crecen en 3 días.' },
  { id: 'melon', name: 'Melón', emoji: '🍈', description: 'Véndelo en la caja de venta.' },
  { id: 'sunflower', name: 'Girasol', emoji: '🌻', description: 'Véndelo o regálalo.' },
  { id: 'blueberry', name: 'Arándanos', emoji: '🫐', description: 'Véndelos en la caja de venta.' },
  { id: 'pig', name: 'Cerdo', emoji: '🐖', description: 'Va directo a tu corral. Encuentra trufas.' },
  { id: 'sheep', name: 'Oveja', emoji: '🐑', description: 'Va directa a tu corral. Da lana.' },
  { id: 'truffle', name: 'Trufa', emoji: '🍄', description: 'La encuentra el cerdo. Vale mucho.' },
  { id: 'wool', name: 'Lana', emoji: '🧶', description: 'La da la oveja cada mañana.' },
  // Pesca.
  { id: 'fishing_rod', name: 'Caña de pescar', emoji: '🎣', description: 'Acércate al agua y pulsa Pescar.' },
  { id: 'fish_sardine', name: 'Sardina', emoji: '🐟', description: 'Pez de primavera.' },
  { id: 'fish_trout', name: 'Trucha', emoji: '🐟', description: 'Pez de primavera y otoño.' },
  { id: 'fish_sun', name: 'Pez sol', emoji: '🐠', description: 'Pez de verano, de día.' },
  { id: 'fish_bream', name: 'Dorada', emoji: '🐠', description: 'Pez de verano.' },
  { id: 'fish_salmon', name: 'Salmón', emoji: '🐟', description: 'Pez de otoño.' },
  { id: 'fish_carp', name: 'Carpa', emoji: '🐟', description: 'Pez de cualquier estación.' },
  { id: 'fish_cod', name: 'Bacalao', emoji: '🐟', description: 'Pez de invierno.' },
  { id: 'fish_ice', name: 'Pez de hielo', emoji: '🧊', description: 'Pez de invierno, muy frío.' },
  { id: 'fish_moon', name: 'Pez luna', emoji: '🌙', description: 'Solo pica de noche.' },
  { id: 'fish_star', name: 'Pez estrella dorado', emoji: '⭐', description: 'Rarísimo. ¡Un tesoro!' },
  { id: 'grilled_fish', name: 'Pescado asado', emoji: '🍢', description: 'Recupera 2 corazones.' },
  // Platos de la cocina (minijuego src/mini/cocina/).
  { id: 'dish_soup', name: 'Sopa de huerta', emoji: '🍲', description: 'Recupera 3 corazones.' },
  { id: 'dish_salad', name: 'Ensalada', emoji: '🥗', description: 'Recupera 3 corazones.' },
  { id: 'dish_cornbread', name: 'Pan de maíz', emoji: '🍞', description: 'Recupera 3 corazones.' },
  { id: 'dish_cake', name: 'Tarta de fresas', emoji: '🍰', description: 'Recupera 4 corazones.' },
  { id: 'dish_pie', name: 'Pastel de calabaza', emoji: '🥧', description: 'Recupera 4 corazones.' },
  { id: 'dish_shake', name: 'Batido de frutas', emoji: '🥤', description: 'Recupera 3 corazones.' },
];

// Calidad de la cosecha: «tomato@2» es un tomate de plata y «tomato@3» de oro.
export function splitQuality(id: string): { base: string; stars: number } {
  const at = id.lastIndexOf('@');
  if (at < 0) return { base: id, stars: 1 };
  const stars = Number(id.slice(at + 1));
  return { base: id.slice(0, at), stars: stars === 2 || stars === 3 ? stars : 1 };
}

export const qualityId = (base: string, stars: number): string => (stars >= 2 ? `${base}@${stars}` : base);
export const STARS = ['', '', ' ⭐⭐', ' ⭐⭐⭐'];
