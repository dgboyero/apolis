import { isCrop, voxelIndex, voxelPosition } from '../farming/Farming';
import type { GameContext } from '../game/GameContext';
import { Block } from '../world/blocks';
import { qualityId } from '../granja/items';
import { SEASONS, seasonOf } from '../granja/seasons';

export type CropType = 'wheat' | 'carrot' | 'tomato' | 'pumpkin' | 'strawberry' | 'corn' | 'melon' | 'sunflower' | 'blueberry';

export interface CropDef {
  type: CropType;
  name: string;
  days: number;
  sellPrice: number;
  seedPrice: number;
  emoji: string;
  color: number;
  seedItem: string;
  harvestItem: string;
  // Estaciones en las que crece fuera (0 primavera, 1 verano, 2 otoño, 3 invierno). En maceta, siempre.
  seasons: readonly number[];
}

export interface CropHarvest {
  item: string;
  seed: string;
  count: number;
  type: CropType;
}

interface CropEntry {
  type: CropType;
  days: number;
  // Noches que pasó sin regar en su estación: si no se le olvida ninguna, sale mejor.
  missed?: number;
}

type SerializedCrop = [number, number, number, CropType, number] | [number, number, number, CropType, number, number];

// Catálogo de cultivos con sus días de crecimiento, precios y color al madurar.
export const CROPS: Record<CropType, CropDef> = {
  wheat: {
    type: 'wheat',
    name: 'Trigo',
    days: 2,
    sellPrice: 2,
    seedPrice: 1,
    emoji: '🌾',
    color: 0xffc107,
    seedItem: 'seeds',
    seasons: [0, 1, 2],
    harvestItem: 'crop',
  },
  carrot: {
    type: 'carrot',
    name: 'Zanahoria',
    days: 2,
    sellPrice: 4,
    seedPrice: 2,
    emoji: '🥕',
    color: 0xff7a1a,
    seedItem: 'seeds_carrot',
    seasons: [0, 2],
    harvestItem: 'carrot',
  },
  tomato: {
    type: 'tomato',
    name: 'Tomate',
    days: 3,
    sellPrice: 6,
    seedPrice: 3,
    emoji: '🍅',
    color: 0xe53935,
    seedItem: 'seeds_tomato',
    seasons: [1],
    harvestItem: 'tomato',
  },
  corn: {
    type: 'corn',
    name: 'Maíz',
    days: 3,
    sellPrice: 7,
    seedPrice: 3,
    emoji: '🌽',
    color: 0xfdd835,
    seedItem: 'seeds_corn',
    seasons: [1, 2],
    harvestItem: 'corn',
  },
  strawberry: {
    type: 'strawberry',
    name: 'Fresa',
    days: 4,
    sellPrice: 9,
    seedPrice: 4,
    emoji: '🍓',
    color: 0xd81b60,
    seedItem: 'seeds_strawberry',
    seasons: [0],
    harvestItem: 'strawberry',
  },
  pumpkin: {
    type: 'pumpkin',
    name: 'Calabaza',
    days: 5,
    sellPrice: 12,
    seedPrice: 6,
    emoji: '🎃',
    color: 0xe67e22,
    seedItem: 'seeds_pumpkin',
    seasons: [2],
    harvestItem: 'pumpkin',
  },
  melon: {
    type: 'melon', name: 'Melón', days: 4, sellPrice: 14, seedPrice: 5, emoji: '🍈', color: 0x9ccc65,
    seedItem: 'seeds_melon', seasons: [1], harvestItem: 'melon',
  },
  sunflower: {
    type: 'sunflower', name: 'Girasol', days: 3, sellPrice: 8, seedPrice: 3, emoji: '🌻', color: 0xffeb3b,
    seedItem: 'seeds_sunflower', seasons: [1, 2], harvestItem: 'sunflower',
  },
  blueberry: {
    type: 'blueberry', name: 'Arándanos', days: 3, sellPrice: 10, seedPrice: 4, emoji: '🫐', color: 0x3f51b5,
    seedItem: 'seeds_blueberry', seasons: [1], harvestItem: 'blueberry',
  },
};

export const CROP_TYPES: readonly CropType[] = [
  'wheat',
  'carrot',
  'tomato',
  'corn',
  'strawberry',
  'pumpkin',
  'melon',
  'sunflower',
  'blueberry',
];

function isCropType(value: unknown): value is CropType {
  return typeof value === 'string' && value in CROPS;
}

// Amplía la granja con variedades de cultivos, tiempos por especie y selector de semilla.
export class Crops {
  private readonly plots = new Map<string, CropEntry>();
  private selected: CropType = 'wheat';
  private readonly panel: HTMLDivElement;
  private readonly buttons = new Map<CropType, { btn: HTMLButtonElement; badge: HTMLSpanElement }>();
  // Se llama al final de cada noche, con los aspersores encontrados (para que rieguen).
  readonly afterNewDay: Array<(sprinklers: number[]) => void> = [];

  constructor(private readonly ctx: GameContext) {
    ctx.world.onChange((x, y, z, block) => {
      if (y < 0) return;
      if (!isCrop(block)) this.plots.delete(this.key(x, y, z));
    });

    this.panel = this.buildSelector();
    ctx.hud.appendChild(this.panel);
    ctx.inventory.onChange(() => this.refreshPanel());
    this.watchSeedTool();
    this.refreshPanel();
  }

  get selectedType(): CropType {
    return this.selected;
  }

  selectType(type: CropType): void {
    this.selected = type;
    this.refreshPanel();
  }

  setSelectorVisible(visible: boolean): void {
    this.panel.style.display = visible ? 'flex' : 'none';
  }

  cropTypeAt(x: number, y: number, z: number): CropType {
    return this.plots.get(this.key(x, y, z))?.type ?? 'wheat';
  }

  cropColorAt(x: number, y: number, z: number): number {
    return CROPS[this.cropTypeAt(x, y, z)].color;
  }

  // Planta una semilla sobre tierra arada o en la casilla libre justo encima.
  plant(type: CropType, x: number, y: number, z: number): boolean {
    const world = this.ctx.world;
    const target = world.get(x, y, z);
    let cropY = y;

    let soil = target;
    if (target === Block.Farmland || target === Block.WetFarmland || target === Block.Pot) {
      cropY = y + 1;
    } else if (target === Block.Air) {
      soil = world.get(x, y - 1, z);
      if (soil !== Block.Farmland && soil !== Block.WetFarmland && soil !== Block.Pot) return false;
    } else {
      return false;
    }

    if (!world.inBounds(x, cropY, z) || world.get(x, cropY, z) !== Block.Air) return false;

    const def = CROPS[type];
    if (!this.ctx.inventory.creative && this.ctx.inventory.count(def.seedItem) <= 0) return false;
    const season = seasonOf(this.ctx.dayNight.day);
    if (soil !== Block.Pot && !def.seasons.includes(season)) {
      const when = def.seasons.map((i) => SEASONS[i].name.toLowerCase()).join(' y ');
      this.ctx.say(`${def.emoji} ${def.name}: se planta en ${when}. ¡O en una maceta!`);
      return false;
    }

    world.set(x, cropY, z, Block.CropSeed, true, 'local');
    this.plots.set(this.key(x, cropY, z), { type, days: 0 });
    if (!this.ctx.inventory.creative) this.ctx.inventory.remove(def.seedItem, 1);
    return true;
  }

  // Avanza el crecimiento según los días de cada cultivo y seca la tierra regada.
  onNewDay(): void {
    const world = this.ctx.world;
    const wetIndices: number[] = [];
    const cropIndices: number[] = [];

    const sprinklers: number[] = [];
    const season = seasonOf(this.ctx.dayNight.day - 1);
    // Solo los trozos cargados (lo lejano se queda como estaba hasta que vuelvas).
    world.forEachBlock((b) => b === Block.WetFarmland || b === Block.Sprinkler || isCrop(b), (x, y, z, b) => {
      const i = voxelIndex(x, y, z);
      if (b === Block.WetFarmland) wetIndices.push(i);
      else if (b === Block.Sprinkler) sprinklers.push(i);
      else cropIndices.push(i);
    });

    for (const index of cropIndices) {
      const [x, y, z] = voxelPosition(index);
      const soil = world.get(x, y - 1, z);
      const k = this.key(x, y, z);
      const current = world.get(x, y, z);
      let entry = this.plots.get(k);
      if (!entry) {
        const startDays = current === Block.CropRipe ? CROPS.wheat.days : current === Block.CropSprout ? 1 : 0;
        entry = { type: 'wheat', days: startDays };
        this.plots.set(k, entry);
      }
      // Fuera de su estación se queda quieto (no se muere). En maceta crece siempre y no hay que regar.
      if (soil !== Block.Pot && !CROPS[entry.type].seasons.includes(season)) continue;
      if (soil !== Block.WetFarmland && soil !== Block.Pot) {
        if (current !== Block.CropRipe) entry.missed = (entry.missed ?? 0) + 1;
        continue;
      }

      const totalDays = CROPS[entry.type].days;
      entry.days = Math.min(totalDays, entry.days + 1);
      const sproutDay = Math.ceil(totalDays / 2);

      if (entry.days >= totalDays && current !== Block.CropRipe) {
        world.set(x, y, z, Block.CropRipe, true, 'system');
      } else if (entry.days >= sproutDay && current === Block.CropSeed) {
        world.set(x, y, z, Block.CropSprout, true, 'system');
      }
    }

    for (const index of wetIndices) {
      const [x, y, z] = voxelPosition(index);
      if (world.get(x, y, z) === Block.WetFarmland) {
        world.set(x, y, z, Block.Farmland, true, 'system');
      }
    }
    for (const fn of this.afterNewDay) fn(sprinklers);
  }

  harvest(x: number, y: number, z: number): CropHarvest | null {
    if (this.ctx.world.get(x, y, z) !== Block.CropRipe) return null;

    const type = this.cropTypeAt(x, y, z);
    const def = CROPS[type];
    const missed = this.plots.get(this.key(x, y, z))?.missed ?? 0;
    this.plots.delete(this.key(x, y, z));
    this.ctx.world.set(x, y, z, Block.Air, true, 'local');
    // Calidad: si no se te olvidó regar ningún día, más fácil que salga de plata o de oro (el trigo no).
    const roll = Math.random();
    const stars = type === 'wheat' ? 1 : roll < (missed === 0 ? 0.22 : 0.05) ? 3 : roll < (missed === 0 ? 0.55 : 0.2) ? 2 : 1;
    if (stars === 3) this.ctx.say(`⭐⭐⭐ ¡${def.name} de oro! Vale el doble`);
    else if (stars === 2) this.ctx.say(`⭐⭐ ¡${def.name} de plata!`);

    return {
      item: qualityId(def.harvestItem, stars),
      seed: def.seedItem,
      count: 1 + Math.floor(Math.random() * 3),
      type,
    };
  }

  serialize(): SerializedCrop[] {
    const out: SerializedCrop[] = [];
    this.plots.forEach((entry, k) => {
      const parts = k.split(',');
      out.push(entry.missed
        ? [Number(parts[0]), Number(parts[1]), Number(parts[2]), entry.type, entry.days, entry.missed]
        : [Number(parts[0]), Number(parts[1]), Number(parts[2]), entry.type, entry.days]);
    });
    return out;
  }

  deserialize(data: unknown): void {
    this.plots.clear();
    if (!Array.isArray(data)) return;

    for (const row of data) {
      if (!Array.isArray(row) || (row.length !== 5 && row.length !== 6)) continue;
      const [x, y, z, type, days, missed] = row;
      if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) continue;
      if (!isCropType(type) || typeof days !== 'number' || !Number.isFinite(days)) continue;
      if (!this.ctx.world.inBounds(x, y, z) || !isCrop(this.ctx.world.get(x, y, z))) continue;
      this.plots.set(this.key(x, y, z), { type, days: Math.max(0, Math.floor(days)), missed: Number.isFinite(missed) ? Math.max(0, Math.floor(missed)) : 0 });
    }
  }

  private key(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }

  private buildSelector(): HTMLDivElement {
    const panel = document.createElement('div');
    panel.id = 'seed-selector';
    Object.assign(panel.style, {
      position: 'absolute',
      top: '72px',
      left: '50%',
      transform: 'translateX(-50%)',
      display: 'none',
      gap: '6px',
      padding: '6px',
      borderRadius: '14px',
      background: 'rgba(0,0,0,0.55)',
      pointerEvents: 'auto',
      flexWrap: 'wrap',
      justifyContent: 'center',
      maxWidth: '94vw',
      zIndex: '10',
    });

    for (const type of CROP_TYPES) {
      const def = CROPS[type];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = def.name;
      Object.assign(btn.style, {
        position: 'relative',
        minWidth: '56px',
        minHeight: '56px',
        borderRadius: '12px',
        border: '2px solid rgba(255,255,255,0.5)',
        background: 'rgba(20,30,40,0.7)',
        color: '#fff',
        fontSize: '26px',
        padding: '0 6px 12px',
        cursor: 'pointer',
      });

      const icon = document.createElement('span');
      icon.textContent = def.emoji;
      const badge = document.createElement('span');
      Object.assign(badge.style, {
        position: 'absolute',
        bottom: '2px',
        left: '0',
        right: '0',
        fontSize: '12px',
        fontWeight: '700',
        textAlign: 'center',
      });

      btn.append(icon, badge);
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.selectType(type);
      });

      panel.appendChild(btn);
      this.buttons.set(type, { btn, badge });
    }

    return panel;
  }

  private refreshPanel(): void {
    const creative = this.ctx.inventory.creative;
    const season = seasonOf(this.ctx.dayNight.day);
    this.buttons.forEach(({ btn, badge }, type) => {
      const inSeason = CROPS[type].seasons.includes(season);
      btn.title = inSeason ? CROPS[type].name : `${CROPS[type].name} (no es su estación, solo en maceta)`;
      const count = this.ctx.inventory.count(CROPS[type].seedItem);
      const isSelected = type === this.selected;
      badge.textContent = creative ? '∞' : String(count);
      btn.style.borderColor = isSelected ? '#fff' : 'rgba(255,255,255,0.45)';
      btn.style.background = isSelected ? 'rgba(92,184,92,0.85)' : 'rgba(20,30,40,0.7)';
      btn.style.opacity = !creative && count === 0 ? '0.55' : '1';
      btn.style.filter = inSeason ? '' : 'grayscale(0.85)';
    });
  }

  private watchSeedTool(): void {
    const seedBtn = document.querySelector<HTMLButtonElement>('#tools button[data-tool="seeds"]');
    if (!seedBtn) return;

    const sync = (): void => {
      this.setSelectorVisible(seedBtn.classList.contains('sel'));
    };

    const observer = new MutationObserver(sync);
    observer.observe(seedBtn, { attributes: true, attributeFilter: ['class'] });
    sync();
  }
}
