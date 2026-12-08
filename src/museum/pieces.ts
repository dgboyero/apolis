import { Block } from '../world/blocks';

// Piezas del museo por sala. item: lo que hay que llevar en la mochila (bloque o objeto). hint: dónde se encuentra.
export type RoomId = 'minerals' | 'fossils' | 'fish' | 'stickers' | 'trophies';
export type DonateRoom = 'minerals' | 'fossils' | 'fish';

export interface Piece {
  id: string;
  room: DonateRoom;
  emoji: string;
  items: Array<Block | string>;
  hint: string;
}

const ROCK = 'Pica en cuevas y montañas con el pico adecuado.';

export const PIECES: Piece[] = [
  { id: 'coal', room: 'minerals', emoji: '⚫', items: [Block.CoalOre], hint: ROCK },
  { id: 'copper', room: 'minerals', emoji: '🟠', items: [Block.CopperOre], hint: ROCK },
  { id: 'iron', room: 'minerals', emoji: '⚙️', items: [Block.IronOre], hint: ROCK },
  { id: 'gold', room: 'minerals', emoji: '🟡', items: [Block.GoldOre], hint: 'Bajo tierra, con pico de cobre o mejor.' },
  { id: 'lapis', room: 'minerals', emoji: '🔵', items: [Block.LapisOre], hint: ROCK },
  { id: 'jasper', room: 'minerals', emoji: '🔴', items: [Block.RedOre], hint: 'La piedra roja sale bajo tierra con pico de cobre.' },
  { id: 'diamond', room: 'minerals', emoji: '💎', items: [Block.DiamondOre], hint: 'Muy hondo, con pico de hierro.' },
  { id: 'amethyst', room: 'minerals', emoji: '🔮', items: ['amethyst'], hint: 'Abre geodas en la aldea.' },
  { id: 'moonstone', room: 'minerals', emoji: '💠', items: ['crystal'], hint: 'El cristal de luna sale en las geodas, muy pocas veces.' },
  { id: 'basalt', room: 'minerals', emoji: '⬛', items: [Block.Basalt], hint: 'Rompe roca oscura en el Mundo de Fuego.' },
  { id: 'sandstone', room: 'minerals', emoji: '🟫', items: [Block.Sandstone], hint: 'Está en el desierto, bajo la arena.' },
  { id: 'ice', room: 'minerals', emoji: '🧊', items: [Block.Ice, Block.PackedIce], hint: 'Rompe hielo en la nieve o en el Mundo de Hielo.' },
  { id: 'ammonite', room: 'fossils', emoji: '🐚', items: ['fossil_ammonite'], hint: '' },
  { id: 'trilobite', room: 'fossils', emoji: '🪲', items: ['fossil_trilobite'], hint: '' },
  { id: 'fern', room: 'fossils', emoji: '🌿', items: ['fossil_fern'], hint: '' },
  { id: 'shark_tooth', room: 'fossils', emoji: '🦈', items: ['fossil_shark_tooth'], hint: '' },
  { id: 'amber', room: 'fossils', emoji: '🟠', items: ['fossil_amber'], hint: '' },
  { id: 'fossil_fish', room: 'fossils', emoji: '🐟', items: ['fossil_fossil_fish'], hint: '' },
  { id: 'footprint', room: 'fossils', emoji: '🦶', items: ['fossil_footprint'], hint: '' },
  { id: 'dino_egg', room: 'fossils', emoji: '🥚', items: ['fossil_dino_egg'], hint: '' },
  { id: 'coprolite', room: 'fossils', emoji: '💩', items: ['fossil_coprolite'], hint: '' },
  { id: 'petrified_wood', room: 'fossils', emoji: '🪵', items: ['fossil_petrified_wood'], hint: '' },
  { id: 'mammoth_tusk', room: 'fossils', emoji: '🦣', items: ['fossil_mammoth_tusk'], hint: '' },
  { id: 'horned_skull', room: 'fossils', emoji: '🦕', items: ['fossil_horned_skull'], hint: '' },
  { id: 'sardine', room: 'fish', emoji: '🐟', items: ['fish_sardine'], hint: 'Pesca en primavera.' },
  { id: 'trout', room: 'fish', emoji: '🐟', items: ['fish_trout'], hint: 'Pesca en primavera u otoño.' },
  { id: 'sunfish', room: 'fish', emoji: '🐠', items: ['fish_sun'], hint: 'Pesca en verano, de día.' },
  { id: 'bream', room: 'fish', emoji: '🐠', items: ['fish_bream'], hint: 'Pesca en verano.' },
  { id: 'salmon', room: 'fish', emoji: '🐟', items: ['fish_salmon'], hint: 'Pesca en otoño.' },
  { id: 'carp', room: 'fish', emoji: '🐟', items: ['fish_carp'], hint: 'Pica en cualquier estación.' },
  { id: 'cod', room: 'fish', emoji: '🐟', items: ['fish_cod'], hint: 'Pesca en invierno.' },
  { id: 'icefish', room: 'fish', emoji: '🧊', items: ['fish_ice'], hint: 'Pesca en invierno.' },
  { id: 'ocean_sunfish', room: 'fish', emoji: '🌙', items: ['fish_moon'], hint: 'Solo pica de noche.' },
  { id: 'golden_star', room: 'fish', emoji: '⭐', items: ['fish_star'], hint: 'Rarísimo. ¡Sigue pescando!' },
];

export const FOSSIL_HINT = 'Cava piedra, tierra o arena bajo la superficie. ¡A veces sale un fósil!';

// Fósiles como objetos de la mochila (se registran en el catálogo de objetos).
const FOSSIL_NAMES: Record<string, string> = {
  ammonite: 'Amonites', trilobite: 'Trilobites', fern: 'Helecho fósil', shark_tooth: 'Diente de megalodón',
  amber: 'Ámbar con insecto', fossil_fish: 'Pez fósil', footprint: 'Huella de dinosaurio', dino_egg: 'Huevo de dinosaurio',
  coprolite: 'Coprolito', petrified_wood: 'Madera petrificada', mammoth_tusk: 'Colmillo de mamut', horned_skull: 'Cráneo con cuernos',
};

export const MUSEUM_ITEMS = PIECES.filter((p) => p.room === 'fossils').map((p) => ({
  id: `fossil_${p.id}`, name: FOSSIL_NAMES[p.id], emoji: p.emoji, description: 'Un fósil. Dónalo al museo de la aldea.',
}));

// Fósiles raros salen menos.
export const FOSSIL_WEIGHT: Record<string, number> = {
  ammonite: 10, trilobite: 9, fern: 10, shark_tooth: 8, amber: 6, fossil_fish: 8, footprint: 6, dino_egg: 3,
  coprolite: 7, petrified_wood: 8, mammoth_tusk: 4, horned_skull: 2,
};

export const ROOM_INFO: Record<RoomId, { emoji: string; name: string }> = {
  minerals: { emoji: '🪨', name: 'Minerales' },
  fossils: { emoji: '🦴', name: 'Fósiles' },
  fish: { emoji: '🐟', name: 'Peces' },
  stickers: { emoji: '📒', name: 'Pegatinas' },
  trophies: { emoji: '🏆', name: 'Trofeos' },
};
