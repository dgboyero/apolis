import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { Block, BLOCKS } from '../world/blocks';
import { ORE_BLOCKS } from './mining';

const MAX = 320;
const RX = 11;
const RY = 9;
const NEIGHBORS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

function starTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  g.fillStyle = '#fff';
  g.fillRect(15, 2, 2, 28);
  g.fillRect(2, 15, 28, 2);
  return new THREE.CanvasTexture(c);
}

// Destellos sobre los minerales que se ven (con alguna cara al aire) cerca del jugador.
// Recorre la zona poco a poco, una loncha por frame, nunca el mundo entero.
export class OreSparkles {
  private readonly points: THREE.Points;
  private readonly pos = new Float32Array(MAX * 3);
  private readonly col = new Float32Array(MAX * 3);
  private readonly base = new Float32Array(MAX * 3);
  private readonly phase = new Float32Array(MAX);
  private count = 0;
  private next: Array<[number, number, number, Block, number]> = [];
  private slice = -RX;
  private center = new THREE.Vector3();
  private t = 0;
  // Minerales vistos en la última pasada (los usa la guía para chivar vetas cercanas).
  visible: Array<[number, number, number, Block]> = [];

  constructor(private readonly ctx: GameContext) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.PointsMaterial({
      size: 0.24, map: starTexture(), vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    ctx.scene.add(this.points);
  }

  update(dt: number): void {
    this.t += dt;
    this.scanSlice();
    // Parpadeo: cada destello se enciende y se apaga a su ritmo.
    for (let i = 0; i < this.count; i++) {
      const k = Math.max(0, Math.sin(this.t * 3.2 + this.phase[i]));
      const s = k * k * k;
      this.col[i * 3] = this.base[i * 3] * s;
      this.col[i * 3 + 1] = this.base[i * 3 + 1] * s;
      this.col[i * 3 + 2] = this.base[i * 3 + 2] * s;
    }
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  private scanSlice(): void {
    const w = this.ctx.world;
    if (this.slice === -RX) this.center.set(Math.floor(this.ctx.player.pos.x), Math.floor(this.ctx.player.pos.y), Math.floor(this.ctx.player.pos.z));
    const x = this.center.x + this.slice;
    for (let y = this.center.y - RY; y <= this.center.y + RY; y++) {
      for (let z = this.center.z - RX; z <= this.center.z + RX; z++) {
        const b = w.get(x, y, z);
        if (!ORE_BLOCKS.has(b)) continue;
        for (let n = 0; n < 6; n++) {
          const [dx, dy, dz] = NEIGHBORS[n];
          const nb = w.get(x + dx, y + dy, z + dz);
          if (BLOCKS[nb].solid && !BLOCKS[nb].transparent) continue;
          this.next.push([x, y, z, b, n]);
          break;
        }
      }
    }
    if (++this.slice <= RX) return;
    this.slice = -RX;
    this.publish();
  }

  private publish(): void {
    const list = this.next;
    this.next = [];
    this.visible = list.map(([x, y, z, b]) => [x, y, z, b]);
    // Dos destellos por mineral, en la cara que da al aire.
    let i = 0;
    for (const [x, y, z, b, n] of list) {
      const [dx, dy, dz] = NEIGHBORS[n];
      const color = new THREE.Color(b === Block.CoalOre ? 0xbfc6d0 : BLOCKS[b].color);
      for (let k = 0; k < 2 && i < MAX; k++, i++) {
        const j = () => 0.15 + Math.random() * 0.7;
        this.pos[i * 3] = x + (dx ? (dx > 0 ? 1.05 : -0.05) : j());
        this.pos[i * 3 + 1] = y + (dy ? (dy > 0 ? 1.05 : -0.05) : j());
        this.pos[i * 3 + 2] = z + (dz ? (dz > 0 ? 1.05 : -0.05) : j());
        const boost = b === Block.DiamondOre || b === Block.GoldOre ? 1.6 : 1.2;
        this.base[i * 3] = Math.min(1, color.r * boost + 0.25);
        this.base[i * 3 + 1] = Math.min(1, color.g * boost + 0.25);
        this.base[i * 3 + 2] = Math.min(1, color.b * boost + 0.25);
        this.phase[i] = Math.random() * Math.PI * 2;
      }
    }
    this.count = i;
    const geo = this.points.geometry;
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    geo.setDrawRange(0, this.count);
  }
}
