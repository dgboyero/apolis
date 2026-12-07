import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { BLOCKS, Block } from '../world/blocks';
import type { TreasureEntry, TreasureReward } from './Structures';

interface ChestVisual {
  entry: TreasureEntry;
  root: THREE.Group;
  lidPivot: THREE.Group;
  glow: THREE.Mesh;
  baseY: number;
  phase: number;
  openAnim: number;
}

const ITEM_LABELS: Record<string, string> = {
  coins: 'monedas',
  sword: 'espada',
  armor_helmet: 'casco',
  armor_chest: 'peto',
  armor_legs: 'grebas',
  armor_boots: 'botas',
  dragon_egg: 'huevo de dragón',
  bread: 'pan',
  apple: 'manzana',
};

function formatReward(rewards: TreasureReward[]): string {
  return rewards
    .map((r) => {
      if (typeof r.item === 'number') {
        const info = BLOCKS[r.item as Block];
        const label = info ? info.name.toLowerCase() : 'bloque';
        return `${r.count} de ${label}`;
      }
      const label = ITEM_LABELS[r.item] ?? r.item;
      return r.count > 1 ? `${r.count} ${label}` : label;
    })
    .join(', ');
}

// Gestiona los cofres premio flotantes, su animación de apertura y su guardado.
export class Treasures {
  readonly group = new THREE.Group();
  private chests: ChestVisual[] = [];
  private elapsed = 0;
  // Candado de mates (v0.8): si está puesto, el cofre se abre al resolver el reto.
  lock: ((open: () => void) => void) | null = null;
  private asking: ChestVisual | null = null;

  constructor(
    private ctx: GameContext,
    private entries: TreasureEntry[],
  ) {
    const baseGeo = new THREE.BoxGeometry(0.56, 0.3, 0.4);
    const lidGeo = new THREE.BoxGeometry(0.58, 0.14, 0.42);
    const bandGeo = new THREE.BoxGeometry(0.6, 0.06, 0.44);
    const claspGeo = new THREE.BoxGeometry(0.1, 0.12, 0.06);
    const glowGeo = new THREE.OctahedronGeometry(0.52, 0);

    const woodMat = new THREE.MeshLambertMaterial({ color: 0x8d5524 });
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xffd54f, emissive: 0x553b00 });

    entries.forEach((entry, index) => {
      const root = new THREE.Group();
      const baseY = entry.pos.y + 0.48;
      root.position.set(entry.pos.x, baseY, entry.pos.z);

      const base = new THREE.Mesh(baseGeo, woodMat);
      base.position.y = -0.05;
      root.add(base);

      const band = new THREE.Mesh(bandGeo, goldMat);
      band.position.y = 0.05;
      root.add(band);

      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 0.1, -0.2);

      const lid = new THREE.Mesh(lidGeo, woodMat);
      lid.position.set(0, 0.07, 0.2);
      lidPivot.add(lid);

      const clasp = new THREE.Mesh(claspGeo, goldMat);
      clasp.position.set(0, 0.02, 0.42);
      lidPivot.add(clasp);

      root.add(lidPivot);

      const glowMat = new THREE.MeshBasicMaterial({
        color: 0xffe066,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      const glow = new THREE.Mesh(glowGeo, glowMat);
      root.add(glow);

      if (entry.opened) {
        lidPivot.rotation.x = -1.15;
        glow.visible = false;
        root.position.y = entry.pos.y + 0.22;
      }

      this.group.add(root);
      this.chests.push({
        entry,
        root,
        lidPivot,
        glow,
        baseY,
        phase: index * 1.13,
        openAnim: entry.opened ? 1 : 0,
      });
    });

    this.ctx.scene.add(this.group);
  }

  update(dt: number): void {
    this.elapsed += dt;
    const px = this.ctx.player.pos.x;
    const py = this.ctx.player.pos.y + 0.9;
    const pz = this.ctx.player.pos.z;

    for (const chest of this.chests) {
      if (!chest.entry.opened) {
        chest.root.position.y = chest.baseY + Math.sin(this.elapsed * 2.6 + chest.phase) * 0.12;
        chest.root.rotation.y += dt * 1.4;
        const glowMat = chest.glow.material as THREE.MeshBasicMaterial;
        glowMat.opacity = 0.2 + Math.sin(this.elapsed * 4 + chest.phase) * 0.1;
        chest.glow.rotation.y -= dt * 2.2;

        const dx = chest.entry.pos.x - px;
        const dy = chest.entry.pos.y + 0.5 - py;
        const dz = chest.entry.pos.z - pz;
        if (dx * dx + dy * dy + dz * dz < 1.5 * 1.5) {
          if (!this.lock) this.openChest(chest);
          else if (this.asking !== chest) {
            // Se pregunta una vez. Si cierra sin resolver, se vuelve a preguntar al alejarse y volver.
            this.asking = chest;
            this.lock(() => { if (!chest.entry.opened) this.openChest(chest); });
          }
        } else if (this.asking === chest && dx * dx + dy * dy + dz * dz > 3 * 3) {
          this.asking = null;
        }
        continue;
      }

      if (chest.openAnim < 1) {
        chest.openAnim = Math.min(1, chest.openAnim + dt * 2.2);
        const t = chest.openAnim;
        chest.lidPivot.rotation.x = -1.15 * t;
        chest.root.position.y = chest.baseY + Math.sin(t * Math.PI) * 0.25 - 0.26 * t;
        const scale = 1 + t * 0.8;
        chest.glow.scale.setScalar(scale);
        const glowMat = chest.glow.material as THREE.MeshBasicMaterial;
        glowMat.opacity = Math.max(0, 0.35 * (1 - t));
        if (t >= 1) chest.glow.visible = false;
      }
    }
  }

  private openChest(chest: ChestVisual): void {
    chest.entry.opened = true;
    chest.openAnim = 0;
    for (const r of chest.entry.reward) {
      this.ctx.inventory.add(r.item, r.count);
    }
    this.ctx.say(`¡Premio! ${formatReward(chest.entry.reward)}`);
  }

  serialize(): number[] {
    const opened: number[] = [];
    this.entries.forEach((entry, index) => {
      if (entry.opened) opened.push(index);
    });
    return opened;
  }

  deserialize(data: unknown): void {
    if (!Array.isArray(data)) return;
    const openedSet = new Set<number>();
    for (const value of data) {
      const idx = Number(value);
      if (Number.isInteger(idx) && idx >= 0 && idx < this.chests.length) {
        openedSet.add(idx);
      }
    }
    this.chests.forEach((chest, index) => {
      const isOpen = openedSet.has(index);
      chest.entry.opened = isOpen;
      chest.openAnim = isOpen ? 1 : 0;
      chest.lidPivot.rotation.x = isOpen ? -1.15 : 0;
      chest.glow.visible = !isOpen;
      chest.glow.scale.setScalar(1);
      chest.root.position.y = isOpen ? chest.entry.pos.y + 0.22 : chest.baseY;
    });
  }
}
