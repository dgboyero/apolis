import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { addCube } from '../mobs/MobSupport';
import type { SpawnPoint } from './Structures';

export interface BossInfo {
  index: number;
  name: string;
  color: string;
  level: 1 | 2 | 3;
}

interface Boss extends BossInfo {
  model: THREE.Group;
  pos: THREE.Vector3;
  defeated: boolean;
}

const FIGHT_RADIUS = 6;

// Jefes de palacio y mazmorras: esperan quietos en su sala hasta que alguien los reta.
export class Bosses {
  private readonly bosses: Boss[] = [];
  private elapsed = 0;

  constructor(private readonly ctx: GameContext, points: SpawnPoint[]) {
    points.filter((p) => p.kind === 'boss').forEach((p, i) => {
      const inPalace = this.nearestPlace(p.pos).startsWith('palace');
      const level: 1 | 2 | 3 = inPalace ? 3 : i === 0 ? 1 : 2;
      const name = inPalace ? 'el Rey Gruñón' : 'el Guardián de piedra';
      const color = inPalace ? '#8e44ad' : '#7f8c8d';
      const model = this.makeModel(new THREE.Color(color).getHex(), inPalace);
      model.position.copy(p.pos);
      ctx.scene.add(model);
      this.bosses.push({ index: i, name, color, level, model, pos: p.pos.clone(), defeated: false });
    });
  }

  update(dt: number): void {
    this.elapsed += dt;
    const player = this.ctx.player.pos;
    for (const b of this.bosses) {
      if (b.defeated) continue;
      // Solo se animan los cercanos: lo lejano no gasta batería.
      if (b.pos.distanceToSquared(player) > 40 * 40) continue;
      b.model.position.y = b.pos.y + Math.abs(Math.sin(this.elapsed * 2 + b.index)) * 0.15;
      b.model.rotation.y = Math.atan2(player.x - b.pos.x, player.z - b.pos.z);
    }
  }

  // Jefe al alcance para retarle.
  nearby(): BossInfo | null {
    const player = this.ctx.player.pos;
    for (const b of this.bosses) {
      if (!b.defeated && b.pos.distanceToSquared(player) < FIGHT_RADIUS * FIGHT_RADIUS) return b;
    }
    return null;
  }

  defeat(index: number): void {
    const b = this.bosses[index];
    if (!b) return;
    b.defeated = true;
    b.model.visible = false;
  }

  serialize(): number[] {
    return this.bosses.filter((b) => b.defeated).map((b) => b.index);
  }

  deserialize(raw: unknown): void {
    if (!Array.isArray(raw)) return;
    for (const i of raw) if (Number.isInteger(i)) this.defeat(i);
  }

  private nearestPlace(pos: THREE.Vector3): string {
    let best = '';
    let bestD = Infinity;
    this.ctx.places.forEach((v, k) => {
      const d = Math.hypot(v.x - pos.x, v.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    });
    return best;
  }

  // Muñeco grande de cubos con corona (palacio) o cuernos (mazmorra).
  private makeModel(color: number, crown: boolean): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.MeshLambertMaterial({ color });
    const dark = new THREE.MeshLambertMaterial({ color: new THREE.Color(color).multiplyScalar(0.6) });
    const eye = new THREE.MeshBasicMaterial({ color: 0xfff59d });
    const gold = new THREE.MeshLambertMaterial({ color: 0xffd54f, emissive: 0x4a3500 });
    addCube(g, dark, -0.35, 0.6, 0, 0.5, 1.2, 0.6);
    addCube(g, dark, 0.35, 0.6, 0, 0.5, 1.2, 0.6);
    addCube(g, body, 0, 1.75, 0, 1.4, 1.2, 0.9);
    addCube(g, body, -0.95, 1.7, 0, 0.4, 1.1, 0.45);
    addCube(g, body, 0.95, 1.7, 0, 0.4, 1.1, 0.45);
    addCube(g, body, 0, 2.75, 0, 0.95, 0.85, 0.85);
    addCube(g, eye, -0.22, 2.82, 0.43, 0.2, 0.14, 0.02);
    addCube(g, eye, 0.22, 2.82, 0.43, 0.2, 0.14, 0.02);
    if (crown) {
      addCube(g, gold, 0, 3.28, 0, 0.95, 0.2, 0.85);
      for (const x of [-0.35, 0, 0.35]) addCube(g, gold, x, 3.48, 0, 0.16, 0.25, 0.16);
    } else {
      addCube(g, dark, -0.4, 3.3, 0, 0.15, 0.4, 0.15);
      addCube(g, dark, 0.4, 3.3, 0, 0.15, 0.4, 0.15);
    }
    return g;
  }
}
