import * as THREE from 'three';
import type { World } from '../world/World';
import { Block } from '../world/blocks';
import { mulberry32 } from './mini/kit';

// Juegos por la aldea con el jugador de verdad: huevos de colores, caramelos y adornos para el árbol.
// Las cosas salen en los mismos sitios para todos (misma semilla) y al cogerlas desaparecen para todos.
export type HuntKind = 'eggs' | 'candy' | 'tree';

export interface HuntOpts {
  kind: HuntKind;
  seed: number;
  center: THREE.Vector3;
  baseY: number;
  duration: number;
  count: number;
  onPick: (index: number, points: number) => void; // lo he cogido yo
  onDeliver?: (n: number) => void; // árbol: adornos colgados
}

interface Item {
  mesh: THREE.Object3D;
  points: number;
  alive: boolean;
}

const EGG_COLORS = [0xff5ca8, 0x4dd8ff, 0x7dff6a, 0xffd23f, 0xc77dff, 0xff8a65];
const CANDY_COLORS = [0xff4d6d, 0x7b5cff, 0x2ec4b6, 0xffb703, 0xfb5607];

export class WorldHunt {
  readonly group = new THREE.Group();
  private readonly items: Item[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];
  time = 0;
  score = 0;
  carried = 0;
  delivered = 0;
  private spin = 0;

  constructor(world: World, readonly opts: HuntOpts) {
    const rnd = mulberry32(opts.seed);
    const beam = new THREE.CylinderGeometry(0.06, 0.06, 4, 5);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
    this.disposables.push(beam, beamMat);
    let tries = 0;
    while (this.items.length < opts.count && tries++ < opts.count * 40) {
      const a = rnd() * Math.PI * 2;
      const r = 5 + rnd() * 18;
      const x = Math.floor(opts.center.x + Math.cos(a) * r);
      const z = Math.floor(opts.center.z + Math.sin(a) * r);
      const h = world.surfaceHeight(x, z);
      // Ni en el agua, ni en tejados ni en hoyos.
      if (!(h > 0) || h > opts.baseY + 2 || h < opts.baseY - 4) continue;
      const below = world.get(x, h - 1, z);
      const above = world.get(x, h, z);
      if (below === Block.Water || below === Block.Lava || above !== Block.Air) continue;
      if (this.items.some((it) => Math.hypot(it.mesh.position.x - x - 0.5, it.mesh.position.z - z - 0.5) < 2)) continue;
      const golden = opts.kind !== 'tree' && rnd() < 0.12;
      const mesh = this.makeMesh(golden, this.items.length);
      mesh.position.set(x + 0.5, h + 0.45, z + 0.5);
      const b = new THREE.Mesh(beam, beamMat);
      b.position.y = 2.2;
      mesh.add(b);
      this.group.add(mesh);
      this.items.push({ mesh, points: golden ? 3 : 1, alive: true });
    }
  }

  private makeMesh(golden: boolean, i: number): THREE.Object3D {
    const kind = this.opts.kind;
    const mat = (c: number, glow = false) => {
      const m = glow ? new THREE.MeshBasicMaterial({ color: c }) : new THREE.MeshLambertMaterial({ color: c });
      this.disposables.push(m);
      return m;
    };
    const g = new THREE.Group();
    if (kind === 'eggs') {
      const s = new THREE.SphereGeometry(0.28, 10, 8);
      this.disposables.push(s);
      const egg = new THREE.Mesh(s, mat(golden ? 0xffd23f : EGG_COLORS[i % EGG_COLORS.length], golden));
      egg.scale.set(1, 1.35, 1);
      const band = new THREE.Mesh(s, mat(0xffffff));
      band.scale.set(1.02, 0.25, 1.02);
      g.add(egg, band);
    } else if (kind === 'candy') {
      const b = new THREE.BoxGeometry(0.4, 0.26, 0.26);
      const c = new THREE.ConeGeometry(0.16, 0.22, 6);
      this.disposables.push(b, c);
      const color = golden ? 0xffd23f : CANDY_COLORS[i % CANDY_COLORS.length];
      g.add(new THREE.Mesh(b, mat(color, golden)));
      for (const sx of [-1, 1]) {
        const tip = new THREE.Mesh(c, mat(0xffffff));
        tip.rotation.z = (sx * Math.PI) / 2;
        tip.position.x = sx * 0.3;
        g.add(tip);
      }
    } else {
      const s = new THREE.SphereGeometry(0.26, 10, 8);
      this.disposables.push(s);
      g.add(new THREE.Mesh(s, mat([0xff4d6d, 0xffd23f, 0x4dd8ff, 0xc77dff][i % 4], true)));
    }
    return g;
  }

  get remaining(): number {
    return this.items.filter((i) => i.alive).length;
  }

  get timeLeft(): number {
    return Math.max(0, this.opts.duration - this.time);
  }

  get done(): boolean {
    return this.timeLeft <= 0 || (this.remaining === 0 && this.carried === 0);
  }

  // Otro jugador lo ha cogido.
  remove(index: number): void {
    const it = this.items[index];
    if (!it || !it.alive) return;
    it.alive = false;
    it.mesh.visible = false;
  }

  // Dirección y distancia a lo más cercano (para la flecha de ayuda).
  nearest(p: THREE.Vector3): { dx: number; dz: number; d: number } | null {
    let best: { dx: number; dz: number; d: number } | null = null;
    const target = this.opts.kind === 'tree' && this.carried > 0 ? [this.opts.center] : this.items.filter((i) => i.alive).map((i) => i.mesh.position);
    for (const q of target) {
      const dx = q.x - p.x, dz = q.z - p.z;
      const d = Math.hypot(dx, dz);
      if (!best || d < best.d) best = { dx, dz, d };
    }
    return best;
  }

  update(dt: number, p: THREE.Vector3): void {
    this.time += dt;
    this.spin += dt;
    this.items.forEach((it, i) => {
      if (!it.alive) return;
      it.mesh.rotation.y = this.spin * 1.5 + i;
      it.mesh.children[0].position.y = Math.sin(this.spin * 3 + i) * 0.08;
      const dx = it.mesh.position.x - p.x, dz = it.mesh.position.z - p.z;
      if (dx * dx + dz * dz > 2.6 || Math.abs(it.mesh.position.y - p.y - 0.5) > 2.4) return;
      if (this.opts.kind === 'tree' && this.carried >= 3) return;
      it.alive = false;
      it.mesh.visible = false;
      if (this.opts.kind === 'tree') this.carried++;
      else this.score += it.points;
      this.opts.onPick(i, it.points);
    });
    // Árbol: al llegar con adornos se cuelgan solos.
    if (this.opts.kind === 'tree' && this.carried > 0) {
      const c = this.opts.center;
      if (Math.hypot(c.x - p.x, c.z - p.z) < 4.5) {
        const n = this.carried;
        this.carried = 0;
        this.delivered += n;
        this.score += n;
        this.opts.onDeliver?.(n);
      }
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
