import type { GameContext } from '../game/GameContext';
import type { Crops } from '../farm2/Crops';
import type { Farming } from '../farming/Farming';
import type { Family } from '../village/Family';
import { voxelPosition } from '../farming/Farming';
import { backpackExtras } from '../economy/Crafting';
import { Block } from '../world/blocks';
import type { SoundName } from '../audio/Audio';
import { carveCaves } from './caves';
import { Fishing } from './fishing';
import { Guide } from './guide';
import { bestPickaxe, Mining, ORE_BLOCKS } from './mining';
import { OreSparkles } from './sparkles';
import { VillageLife } from './village';

export interface GranjaDeps {
  crops: Crops;
  farming: Farming;
  family: Family;
  closeBackpack: () => void;
  play: (s: SoundName) => void;
  guest: boolean;
}

interface GranjaSave {
  caves?: boolean;
  village?: unknown;
  fish?: number;
}

// Granja y minerales (v0.8): un solo punto de entrada para main.ts.
export class Granja {
  readonly mining: Mining;
  readonly sparkles: OreSparkles;
  readonly fishing: Fishing;
  readonly village: VillageLife;
  readonly guide: Guide;
  private caves = false;

  constructor(private readonly ctx: GameContext, private readonly deps: GranjaDeps, save: unknown) {
    const data = (save && typeof save === 'object' ? save : {}) as GranjaSave;
    // Cuevas: una vez por mundo, en partida propia (la del amigo ya llega excavada).
    this.caves = !!data.caves;
    if (!deps.guest && !this.caves) {
      carveCaves(ctx, ctx.world.seed ^ Math.floor(ctx.places.get('village')?.x ?? 7));
      this.caves = true;
    }
    this.mining = new Mining(ctx, deps.play);
    this.sparkles = new OreSparkles(ctx);
    this.fishing = new Fishing(ctx, deps.play);
    if (typeof data.fish === 'number') this.fishing.caught = data.fish;
    this.village = new VillageLife(ctx, deps.family, deps.play);
    this.village.deserialize(data.village);
    this.guide = new Guide(ctx, deps.family, deps.closeBackpack);
    backpackExtras.push(() => this.guide.walkieButton());
    // Aspersores: cada mañana, después de secarse la tierra, riegan las 8 casillas de alrededor.
    deps.crops.afterNewDay.push((list) => {
      for (const i of list) {
        const [x, y, z] = voxelPosition(i);
        this.sprinkle(x, y, z);
      }
    });
  }

  get isOpen(): boolean {
    return this.village.isOpen;
  }

  // Antes de romper un bloque: picos por niveles y golpes. Devuelve true si se rompe ya.
  breakBlock(x: number, y: number, z: number, b: Block): boolean {
    if (!this.mining.hit(x, y, z, b)) return false;
    // Geodas: a veces al picar minerales o piedra muy honda.
    const chance = ORE_BLOCKS.has(b) ? 0.07 : b === Block.Stone && y < 9 ? 0.02 : 0;
    if (chance && Math.random() < chance) {
      this.ctx.inventory.add('geode', 1);
      setTimeout(() => this.ctx.say('🪨 ¡Una geoda! Ábrela en la aldea'), 700);
    }
    return true;
  }

  // Regadera: la de cobre riega 3x3 de golpe. Devuelve true si se ha encargado ella.
  water(x: number, y: number, z: number): boolean {
    if (this.ctx.inventory.count('copper_can') <= 0) return false;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) this.deps.farming.water(x + dx, y, z + dz);
    return true;
  }

  onPlaced(x: number, y: number, z: number, b: Block): void {
    if (b === Block.Sprinkler) {
      this.sprinkle(x, y, z);
      this.ctx.say('💦 Aspersor puesto: regará solo cada mañana');
    } else if (b === Block.Pot) {
      this.ctx.say('🪴 Maceta: planta aquí cualquier semilla, en cualquier estación');
    } else if (b === Block.Furnace) {
      this.ctx.say('🔥 Horno puesto. Abre la mochila aquí al lado para fundir');
    }
  }

  private sprinkle(x: number, y: number, z: number): void {
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        for (const dy of [0, -1]) if (dx || dz) this.deps.farming.water(x + dx, y + dy, z + dz);
  }

  update(dt: number, blocked: boolean): void {
    this.mining.update(dt);
    this.sparkles.update(dt);
    this.fishing.update(dt, blocked);
    this.village.update(dt, blocked);
    this.guide.update(dt, blocked);
  }

  serialize(): GranjaSave {
    return { caves: this.caves, village: this.village.serialize(), fish: this.fishing.caught };
  }
}

// Pico para el capítulo de Minas (allí solo hay cuatro niveles).
export function minesPickaxe(inv: GameContext['inventory']): 'none' | 'wood' | 'stone' | 'iron' {
  const tier = bestPickaxe(inv).tier;
  return tier >= 3 ? 'iron' : tier === 2 ? 'stone' : tier === 1 ? 'wood' : 'none';
}
