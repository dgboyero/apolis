// Catálogo de bloques. Añadir un bloque nuevo = una entrada aquí.
export enum Block {
  Air = 0,
  Grass,
  Dirt,
  Stone,
  Sand,
  Water,
  Wood,
  Leaves,
  Planks,
  Farmland,
  WetFarmland,
  CropSeed,
  CropSprout,
  CropRipe,
  Workbench,
  Chest,
  CoalOre,
  CopperOre,
  IronOre,
  GoldOre,
  LapisOre,
  RedOre,
  DiamondOre,
  // Bloques de las estructuras (siempre al final para no romper guardados).
  DungeonBrick,
  Gold,
  Glass,
  Torch,
  // Bloques de temporada (Navidad, Halloween, Reyes).
  Snow,
  Ice,
  Pumpkin,
  RedGift,
  GreenGift,
  Candy,
  DarkWood,
  RoyalBlue,
  // Granja y minerales (v0.8): horno, aspersor y maceta.
  Furnace,
  Sprinkler,
  Pot,
}

export interface BlockInfo {
  name: string;
  color: number;
  solid: boolean;
  transparent?: boolean;
  placeable?: boolean;
}

export const BLOCKS: Record<Block, BlockInfo> = {
  [Block.Air]: { name: 'Aire', color: 0x000000, solid: false, transparent: true },
  [Block.Grass]: { name: 'Hierba', color: 0x5cb85c, solid: true, placeable: true },
  [Block.Dirt]: { name: 'Tierra', color: 0x8b5a2b, solid: true, placeable: true },
  [Block.Stone]: { name: 'Piedra', color: 0x8a8a8a, solid: true, placeable: true },
  [Block.Sand]: { name: 'Arena', color: 0xe6d690, solid: true, placeable: true },
  [Block.Water]: { name: 'Agua', color: 0x3a7bd5, solid: false, transparent: true },
  [Block.Wood]: { name: 'Tronco', color: 0x6b4226, solid: true, placeable: true },
  [Block.Leaves]: { name: 'Hojas', color: 0x3e8e41, solid: true, placeable: true },
  [Block.Planks]: { name: 'Tablones', color: 0xc8a165, solid: true, placeable: true },
  [Block.Farmland]: { name: 'Tierra arada', color: 0x6e4a2a, solid: true },
  [Block.WetFarmland]: { name: 'Tierra regada', color: 0x4a3020, solid: true },
  [Block.CropSeed]: { name: 'Semilla', color: 0x9acd32, solid: false, transparent: true },
  [Block.CropSprout]: { name: 'Brote', color: 0x7fbf3f, solid: false, transparent: true },
  [Block.CropRipe]: { name: 'Cosecha', color: 0xffc107, solid: false, transparent: true },
  [Block.Workbench]: { name: 'Mesa de trabajo', color: 0xb5835a, solid: true, placeable: true },
  [Block.Chest]: { name: 'Cofre', color: 0x8d5524, solid: true, placeable: true },
  [Block.CoalOre]: { name: 'Carbón', color: 0x3a3a3a, solid: true, placeable: true },
  [Block.CopperOre]: { name: 'Cobre', color: 0xc8733f, solid: true, placeable: true },
  [Block.IronOre]: { name: 'Hierro', color: 0xd8c3a5, solid: true, placeable: true },
  [Block.GoldOre]: { name: 'Oro', color: 0xffd700, solid: true, placeable: true },
  [Block.LapisOre]: { name: 'Lapislázuli', color: 0x1f4fbf, solid: true, placeable: true },
  [Block.RedOre]: { name: 'Piedra roja', color: 0xd1001f, solid: true, placeable: true },
  [Block.DiamondOre]: { name: 'Diamante', color: 0x5ff5f0, solid: true, placeable: true },
  [Block.DungeonBrick]: { name: 'Ladrillo de mazmorra', color: 0x4a4d57, solid: true, placeable: true },
  [Block.Gold]: { name: 'Bloque de oro', color: 0xf2c94c, solid: true, placeable: true },
  [Block.Glass]: { name: 'Cristal', color: 0x9be7ff, solid: true, transparent: true, placeable: true },
  [Block.Torch]: { name: 'Antorcha', color: 0xffb300, solid: false, transparent: true, placeable: true },
  [Block.Snow]: { name: 'Nieve', color: 0xf4f8fb, solid: true, placeable: true },
  [Block.Ice]: { name: 'Hielo', color: 0x9bd7f5, solid: true, placeable: true },
  [Block.Pumpkin]: { name: 'Calabaza', color: 0xf77f00, solid: true, placeable: true },
  [Block.RedGift]: { name: 'Regalo rojo', color: 0xd62828, solid: true, placeable: true },
  [Block.GreenGift]: { name: 'Regalo verde', color: 0x2a9d5c, solid: true, placeable: true },
  [Block.Candy]: { name: 'Caramelo', color: 0xf472b6, solid: true, placeable: true },
  [Block.DarkWood]: { name: 'Madera oscura', color: 0x3b2314, solid: true, placeable: true },
  [Block.RoyalBlue]: { name: 'Tela azul', color: 0x1d3557, solid: true, placeable: true },
  [Block.Furnace]: { name: 'Horno', color: 0x6d6d6d, solid: true, placeable: true },
  [Block.Sprinkler]: { name: 'Aspersor', color: 0xc8733f, solid: true, placeable: true },
  [Block.Pot]: { name: 'Maceta', color: 0xb5562f, solid: true, placeable: true },
};

export const PLACEABLE: Block[] = (Object.keys(BLOCKS) as unknown as Block[])
  .map(Number)
  .filter((b) => BLOCKS[b as Block].placeable) as Block[];

export const isCropBlock = (b: Block): boolean => b >= Block.CropSeed && b <= Block.CropRipe;
