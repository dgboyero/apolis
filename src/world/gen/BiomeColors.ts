import { Biome } from './ChunkGen';

// Tinte de hierba y hojas por bioma para el atlas de texturas.
const BIOME_TINTS: Record<Biome, number> = {
  [Biome.Meadow]: 0x6abf4b,
  [Biome.Forest]: 0x4ca64c,
  [Biome.Desert]: 0xb8b058,
  [Biome.Snow]: 0x8fb8a8,
  [Biome.Jungle]: 0x2fb33c,
  [Biome.Islands]: 0x66c957,
  [Biome.Ocean]: 0x5ca36e,
  [Biome.Mountains]: 0x739c68,
  [Biome.Beach]: 0x7cc45a,
  [Biome.Fire]: 0x8a4b2a,
  [Biome.Ice]: 0x99d6eb,
  [Biome.Sky]: 0x8ce09b,
  [Biome.Sweet]: 0xff8fc7,
  [Biome.Shadow]: 0x5e497a,
};

// Nombres sencillos en español para la interfaz y el mapa.
const BIOME_NAMES: Record<Biome, string> = {
  [Biome.Meadow]: 'Pradera',
  [Biome.Forest]: 'Bosque',
  [Biome.Desert]: 'Desierto',
  [Biome.Snow]: 'Nieve',
  [Biome.Jungle]: 'Selva',
  [Biome.Islands]: 'Islas',
  [Biome.Ocean]: 'Océano',
  [Biome.Mountains]: 'Montañas',
  [Biome.Beach]: 'Playa',
  [Biome.Fire]: 'Fuego',
  [Biome.Ice]: 'Hielo',
  [Biome.Sky]: 'Cielo',
  [Biome.Sweet]: 'Dulce',
  [Biome.Shadow]: 'Sombra',
};

// Colores sólidos representativos para dibujar el mapa.
const BIOME_MAP_COLORS: Record<Biome, number> = {
  [Biome.Meadow]: 0x68b853,
  [Biome.Forest]: 0x3b803d,
  [Biome.Desert]: 0xe3cf83,
  [Biome.Snow]: 0xeaf4f8,
  [Biome.Jungle]: 0x247a32,
  [Biome.Islands]: 0x6ec278,
  [Biome.Ocean]: 0x2d68b8,
  [Biome.Mountains]: 0x8d8e91,
  [Biome.Beach]: 0xe8da9b,
  [Biome.Fire]: 0xb83b1d,
  [Biome.Ice]: 0x82c7e8,
  [Biome.Sky]: 0xd8e8fa,
  [Biome.Sweet]: 0xf799c8,
  [Biome.Shadow]: 0x45345c,
};

export function biomeTint(b: Biome): number {
  return BIOME_TINTS[b] ?? 0x6abf4b;
}

export function biomeName(b: Biome): string {
  return BIOME_NAMES[b] ?? 'Pradera';
}

export function biomeMapColor(b: Biome): number {
  return BIOME_MAP_COLORS[b] ?? 0x68b853;
}
