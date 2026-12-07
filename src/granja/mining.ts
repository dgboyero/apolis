import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import type { Inventory } from '../ui/Inventory';
import { Block } from '../world/blocks';

// Picos por niveles: cuanto mejor, más fuerte golpea y mejores minerales saca.
export interface PickaxeDef {
  id: string;
  name: string;
  tier: number;
  power: number;
}

export const PICKAXES: readonly PickaxeDef[] = [
  { id: 'diamond_pickaxe', name: 'pico de diamante', tier: 5, power: 10 },
  { id: 'iron_pickaxe', name: 'pico de hierro', tier: 4, power: 6 },
  { id: 'copper_pickaxe', name: 'pico de cobre', tier: 3, power: 4 },
  { id: 'stone_pickaxe', name: 'pico de piedra', tier: 2, power: 3 },
  { id: 'wood_pickaxe', name: 'pico de madera', tier: 1, power: 2 },
];
const HAND: PickaxeDef = { id: 'hand', name: 'mano', tier: 0, power: 1 };

export function bestPickaxe(inv: Inventory): PickaxeDef {
  return PICKAXES.find((p) => inv.count(p.id) > 0) ?? HAND;
}

// Dureza (golpes con la mano) y nivel de pico necesario.
interface Hardness { hp: number; tier: number }
export const HARDNESS: Partial<Record<Block, Hardness>> = {
  [Block.Stone]: { hp: 3, tier: 0 },
  [Block.DungeonBrick]: { hp: 4, tier: 0 },
  [Block.Furnace]: { hp: 2, tier: 0 },
  [Block.CoalOre]: { hp: 4, tier: 0 },
  [Block.CopperOre]: { hp: 5, tier: 1 },
  [Block.IronOre]: { hp: 6, tier: 2 },
  [Block.LapisOre]: { hp: 6, tier: 2 },
  [Block.GoldOre]: { hp: 8, tier: 3 },
  [Block.RedOre]: { hp: 8, tier: 3 },
  [Block.DiamondOre]: { hp: 10, tier: 4 },
};

export const ORE_BLOCKS = new Set<Block>([
  Block.CoalOre, Block.CopperOre, Block.IronOre, Block.LapisOre, Block.GoldOre, Block.RedOre, Block.DiamondOre,
]);

export const TIER_NAME = ['la mano', 'un pico de madera', 'un pico de piedra', 'un pico de cobre', 'un pico de hierro', 'un pico de diamante'];

// Golpes, grietas y botín al picar. Lo que no es piedra ni mineral se rompe de un toque, como siempre.
export class Mining {
  private target = '';
  private damage = 0;
  private idle = 0;
  private readonly bar: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly cracks: THREE.LineSegments;
  private lastBlockedSay = 0;

  constructor(private readonly ctx: GameContext, private readonly play: (s: 'break' | 'place' | 'levelup' | 'gift') => void) {
    this.bar = document.createElement('div');
    this.bar.id = 'mine-progress';
    Object.assign(this.bar.style, {
      position: 'absolute', left: '50%', top: 'calc(50% + 26px)', width: '84px', height: '12px', marginLeft: '-42px',
      borderRadius: '6px', background: 'rgba(0,0,0,.55)', border: '2px solid #fff', display: 'none', pointerEvents: 'none', zIndex: '9',
    });
    this.fill = document.createElement('div');
    Object.assign(this.fill.style, { height: '100%', width: '0%', borderRadius: '4px', background: '#ffd54f' });
    this.bar.append(this.fill);
    ctx.hud.append(this.bar);
    // Grietas: unas líneas blancas sobre el bloque que se está picando.
    const pts: number[] = [];
    const r = (n: number) => ((Math.sin(n * 91.7) + 1) / 2);
    for (let f = 0; f < 6; f++) {
      for (let i = 0; i < 4; i++) {
        const a = r(f * 10 + i), b = r(f * 10 + i + 5), c = r(f * 10 + i + 7), d = r(f * 10 + i + 9);
        const face = (u: number, v: number): [number, number, number] => {
          const s = f % 2 ? 1.012 : -0.012;
          if (f < 2) return [s, u, v];
          if (f < 4) return [u, s, v];
          return [u, v, s];
        };
        pts.push(...face(a, b), ...face((a + c) / 2, (b + d) / 2), ...face((a + c) / 2, (b + d) / 2), ...face(c, d));
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.cracks = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
    this.cracks.visible = false;
    ctx.scene.add(this.cracks);
  }

  // Devuelve true si el bloque debe romperse ya. Si no, cuenta el golpe o avisa de qué pico hace falta.
  hit(x: number, y: number, z: number, b: Block): boolean {
    const h = HARDNESS[b];
    if (!h || this.ctx.inventory.creative) return true;
    const pick = bestPickaxe(this.ctx.inventory);
    if (pick.tier < h.tier) {
      const now = performance.now();
      if (now - this.lastBlockedSay > 1500) {
        this.lastBlockedSay = now;
        this.ctx.say(`Necesitas ${TIER_NAME[h.tier]} para esto ⛏️`);
        dispatchEvent(new CustomEvent('apolis-guide', { detail: { kind: 'needPick', tier: h.tier } }));
      }
      return false;
    }
    const key = `${x},${y},${z}`;
    if (key !== this.target) {
      this.target = key;
      this.damage = 0;
    }
    this.idle = 0;
    // Mejor pico: hasta 1,5 veces más fuerte con los minerales de su nivel o menos.
    this.damage += pick.power * (pick.tier > h.tier ? 1.5 : 1);
    if (this.damage >= h.hp) {
      this.reset();
      return true;
    }
    this.play('break');
    this.fill.style.width = `${Math.round((this.damage / h.hp) * 100)}%`;
    this.bar.style.display = 'block';
    this.cracks.position.set(x, y, z);
    this.cracks.visible = true;
    (this.cracks.material as THREE.LineBasicMaterial).opacity = 0.35 + 0.6 * (this.damage / h.hp);
    return false;
  }

  update(dt: number): void {
    if (!this.target) return;
    this.idle += dt;
    if (this.idle > 2.5) this.reset();
  }

  private reset(): void {
    this.target = '';
    this.damage = 0;
    this.bar.style.display = 'none';
    this.cracks.visible = false;
  }
}
