import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { disposeTree } from '../render/Dispose';

export type Season = 'christmas' | 'halloween' | 'none';

// Temporada según la fecha del dispositivo.
export function currentSeason(d = new Date()): Season {
  const m = d.getMonth() + 1, day = d.getDate();
  if (m === 12 || (m === 1 && day <= 7)) return 'christmas';
  if ((m === 10 && day >= 15) || (m === 11 && day <= 2)) return 'halloween';
  return 'none';
}

const box = (w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y, z);
  return m;
};

interface Drop {
  mesh: THREE.Object3D;
  vy: number;
  landed: boolean;
  reward: Array<[string, number]>;
}

// Visitantes del cielo que dejan caer regalos, más nieve o murciélagos según la época.
export class SeasonEvents {
  readonly season: Season;
  private group = new THREE.Group();
  private flyer: THREE.Group | null = null;
  private flyerDir = new THREE.Vector3();
  private flyerTimer = 20;
  private dropTimer = 0;
  private drops: Drop[] = [];
  private snow: THREE.Points | null = null;
  private visitor = 0;

  constructor(private ctx: GameContext, season = currentSeason()) {
    this.season = season;
    ctx.scene.add(this.group);
    if (season === 'christmas') this.makeSnow();
  }

  private makeSnow(): void {
    const n = 700;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 60;
      pos[i * 3 + 1] = Math.random() * 30;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.snow = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.15 }));
    this.group.add(this.snow);
  }

  // Trineo con renos o los tres Reyes en camello, hechos de cubos.
  private makeFlyer(): THREE.Group {
    const g = new THREE.Group();
    if (this.season === 'halloween') {
      for (let i = 0; i < 6; i++) {
        const bat = new THREE.Group();
        bat.add(box(0.4, 0.3, 0.4, 0x222222), box(0.8, 0.05, 0.3, 0x333333, -0.55, 0.1), box(0.8, 0.05, 0.3, 0x333333, 0.55, 0.1));
        bat.position.set((Math.random() - 0.5) * 6, Math.random() * 3, (Math.random() - 0.5) * 6);
        g.add(bat);
      }
      return g;
    }
    if (this.visitor % 2 === 0) {
      // Papá Noel en su trineo
      g.add(box(2.4, 0.8, 1.2, 0xc62828), box(2.6, 0.15, 0.15, 0xffd54f, 0, -0.5, 0.5), box(2.6, 0.15, 0.15, 0xffd54f, 0, -0.5, -0.5));
      g.add(box(0.6, 0.8, 0.6, 0xd32f2f, -0.3, 0.8, 0), box(0.45, 0.45, 0.45, 0xffcc99, -0.3, 1.4, 0), box(0.5, 0.35, 0.1, 0xffffff, -0.3, 1.2, 0.25));
      g.add(box(0.5, 0.3, 0.5, 0xd32f2f, -0.3, 1.75, 0), box(1, 0.8, 1, 0x8d6e63, 0.6, 0.6, 0));
      for (let i = 0; i < 2; i++) {
        const deer = new THREE.Group();
        deer.add(box(1.2, 0.6, 0.5, 0x8d6e63), box(0.4, 0.4, 0.4, 0x8d6e63, 0.7, 0.4), box(0.1, 0.4, 0.4, 0x5d4037, 0.7, 0.8));
        deer.position.set(2.5 + i * 1.8, 0.2, 0);
        if (i === 1) deer.add(box(0.15, 0.15, 0.15, 0xff0000, 0.95, 0.4));
        g.add(deer);
      }
    } else {
      // Los tres Reyes Magos en camello
      const colors = [0xffc107, 0xc62828, 0x1a237e];
      colors.forEach((c, i) => {
        const k = new THREE.Group();
        k.add(box(1.4, 0.8, 0.6, 0xc8a165, 0, 0, 0), box(0.4, 1, 0.4, 0xc8a165, 0.8, 0.5), box(0.4, 0.5, 0.4, 0xc8a165, 0.5, 0.6));
        k.add(box(0.5, 0.8, 0.5, c, -0.1, 0.8), box(0.4, 0.4, 0.4, i === 2 ? 0x5d4037 : 0xffcc99, -0.1, 1.4), box(0.45, 0.2, 0.45, 0xffd700, -0.1, 1.7));
        k.position.set(-i * 2.2, 0, (i - 1) * 1.2);
        g.add(k);
      });
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), new THREE.MeshBasicMaterial({ color: 0xfff176 }));
      star.position.set(3, 2, 0);
      g.add(star);
    }
    return g;
  }

  private spawnFlyer(): void {
    const p = this.ctx.player.pos;
    const a = Math.random() * Math.PI * 2;
    this.flyer = this.makeFlyer();
    this.flyer.position.set(p.x - Math.cos(a) * 60, p.y + 18, p.z - Math.sin(a) * 60);
    this.flyerDir.set(Math.cos(a), 0, Math.sin(a));
    this.flyer.rotation.y = -a;
    this.group.add(this.flyer);
    this.ctx.say(this.season === 'halloween' ? '¡Murciélagos con caramelos!' : this.visitor % 2 === 0 ? '¡Mira arriba! ¡Papá Noel!' : '¡Los Reyes Magos pasan por aquí!');
    this.visitor++;
  }

  private dropGift(at: THREE.Vector3): void {
    const g = new THREE.Group();
    const halloween = this.season === 'halloween';
    const color = halloween ? 0xff9800 : [0xe53935, 0x43a047, 0x1e88e5][Math.floor(Math.random() * 3)];
    g.add(box(0.6, 0.6, 0.6, color), box(0.65, 0.12, 0.12, 0xffeb3b, 0, 0.25), box(0.12, 0.12, 0.65, 0xffeb3b, 0, 0.25));
    g.position.copy(at);
    this.group.add(g);
    const reward: Array<[string, number]> = halloween
      ? [['candy', 2], ['coins', 2]]
      : Math.random() < 0.15
        ? [['coins', 15], ['bread', 1]]
        : [['coins', 3 + Math.floor(Math.random() * 5)]];
    this.drops.push({ mesh: g, vy: 0, landed: false, reward });
  }

  update(dt: number): void {
    if (this.season === 'none') return;
    const p = this.ctx.player.pos;
    if (this.snow) {
      this.snow.position.set(p.x, p.y - 5, p.z);
      const arr = this.snow.geometry.attributes.position.array as Float32Array;
      for (let i = 1; i < arr.length; i += 3) if ((arr[i] -= dt * 2) < 0) arr[i] = 30;
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
    if (!this.flyer) {
      if ((this.flyerTimer -= dt) <= 0) this.spawnFlyer();
    } else {
      this.flyer.position.addScaledVector(this.flyerDir, dt * 8);
      this.flyer.position.y += Math.sin(performance.now() / 300) * dt;
      if ((this.dropTimer -= dt) <= 0) {
        this.dropTimer = 1.2;
        const d = this.flyer.position.distanceTo(p);
        if (d < 45 && this.drops.length < 25) this.dropGift(this.flyer.position.clone());
      }
      if (this.flyer.position.distanceTo(p) > 90) {
        this.group.remove(this.flyer);
        disposeTree(this.flyer);
        this.flyer = null;
        this.flyerTimer = 90 + Math.random() * 60;
      }
    }
    // Los regalos caen hasta el suelo y se recogen al pasar cerca.
    const w = this.ctx.world;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      if (!d.landed) {
        d.vy -= 6 * dt;
        d.vy = Math.max(d.vy, -4);
        d.mesh.position.y += d.vy * dt;
        d.mesh.rotation.y += dt * 2;
        const ground = w.surfaceHeight(Math.floor(d.mesh.position.x), Math.floor(d.mesh.position.z));
        if (d.mesh.position.y <= ground + 0.3) {
          d.mesh.position.y = ground + 0.3;
          d.landed = true;
        }
      } else d.mesh.rotation.y += dt;
      if (d.mesh.position.distanceTo(new THREE.Vector3(p.x, p.y + 0.5, p.z)) < 1.6) {
        for (const [item, n] of d.reward) this.ctx.inventory.add(item, n);
        this.ctx.say(this.season === 'halloween' ? '¡Caramelos!' : '¡Un regalo!');
        this.group.remove(d.mesh);
        disposeTree(d.mesh);
        this.drops.splice(i, 1);
      }
    }
  }
}
