import { isCrop, voxelPosition } from '../farming/Farming';
import type { GameContext } from '../game/GameContext';
import { Block } from '../world/blocks';

export type CropType = 'wheat' | 'carrot' | 'tomato' | 'pumpkin' | 'strawberry' | 'corn';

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
}

type SerializedCrop = [number, number, number, CropType, number];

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
    harvestItem: 'pumpkin',
  },
};

export const CROP_TYPES: readonly CropType[] = [
  'wheat',
  'carrot',
  'tomato',
  'corn',
  'strawberry',
  'pumpkin',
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

  constructor(private readonly ctx: GameContext) {
    ctx.world.onChange((x, y, z, block) => {
      if (x < 0) return;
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

    if (target === Block.Farmland || target === Block.WetFarmland) {
      cropY = y + 1;
    } else if (target === Block.Air) {
      const below = world.get(x, y - 1, z);
      if (below !== Block.Farmland && below !== Block.WetFarmland) return false;
    } else {
      return false;
    }

    if (!world.inBounds(x, cropY, z) || world.get(x, cropY, z) !== Block.Air) return false;

    const def = CROPS[type];
    if (!this.ctx.inventory.creative && this.ctx.inventory.count(def.seedItem) <= 0) return false;

    world.set(x, cropY, z, Block.CropSeed, true, 'local');
    this.plots.set(this.key(x, cropY, z), { type, days: 0 });
    if (!this.ctx.inventory.creative) this.ctx.inventory.remove(def.seedItem, 1);
    return true;
  }

  // Avanza el crecimiento según los días de cada cultivo y seca la tierra regada.
  onNewDay(): void {
    const world = this.ctx.world;
    const data = world.data;
    const wetIndices: number[] = [];
    const cropIndices: number[] = [];

    for (let i = 0; i < data.length; i++) {
      const b = data[i] as Block;
      if (b === Block.WetFarmland) wetIndices.push(i);
      else if (isCrop(b)) cropIndices.push(i);
    }

    for (const index of cropIndices) {
      const [x, y, z] = voxelPosition(index);
      if (world.get(x, y - 1, z) !== Block.WetFarmland) continue;

      const k = this.key(x, y, z);
      const current = world.get(x, y, z);
      let entry = this.plots.get(k);
      if (!entry) {
        const startDays = current === Block.CropRipe ? CROPS.wheat.days : current === Block.CropSprout ? 1 : 0;
        entry = { type: 'wheat', days: startDays };
        this.plots.set(k, entry);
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
  }

  harvest(x: number, y: number, z: number): CropHarvest | null {
    if (this.ctx.world.get(x, y, z) !== Block.CropRipe) return null;

    const type = this.cropTypeAt(x, y, z);
    const def = CROPS[type];
    this.plots.delete(this.key(x, y, z));
    this.ctx.world.set(x, y, z, Block.Air, true, 'local');

    return {
      item: def.harvestItem,
      seed: def.seedItem,
      count: 1 + Math.floor(Math.random() * 3),
      type,
    };
  }

  serialize(): SerializedCrop[] {
    const out: SerializedCrop[] = [];
    this.plots.forEach((entry, k) => {
      const parts = k.split(',');
      out.push([Number(parts[0]), Number(parts[1]), Number(parts[2]), entry.type, entry.days]);
    });
    return out;
  }

  deserialize(data: unknown): void {
    this.plots.clear();
    if (!Array.isArray(data)) return;

    for (const row of data) {
      if (!Array.isArray(row) || row.length !== 5) continue;
      const [x, y, z, type, days] = row;
      if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) continue;
      if (!isCropType(type) || typeof days !== 'number' || !Number.isFinite(days)) continue;
      if (!this.ctx.world.inBounds(x, y, z) || !isCrop(this.ctx.world.get(x, y, z))) continue;
      this.plots.set(this.key(x, y, z), { type, days: Math.max(0, Math.floor(days)) });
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
    this.buttons.forEach(({ btn, badge }, type) => {
      const count = this.ctx.inventory.count(CROPS[type].seedItem);
      const isSelected = type === this.selected;
      badge.textContent = creative ? '∞' : String(count);
      btn.style.borderColor = isSelected ? '#fff' : 'rgba(255,255,255,0.45)';
      btn.style.background = isSelected ? 'rgba(92,184,92,0.85)' : 'rgba(20,30,40,0.7)';
      btn.style.opacity = !creative && count === 0 ? '0.55' : '1';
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
