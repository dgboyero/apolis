import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { addContextButton } from '../ui/ContextActions';
import { Block } from '../world/blocks';
import { itemEmoji, itemName } from '../economy/Items';
import { seasonOf } from './seasons';

// Peces por estación (0 primavera, 1 verano, 2 otoño, 3 invierno) con su peso de suerte.
const FISH: ReadonlyArray<{ id: string; seasons: number[]; weight: number; night?: boolean; day?: boolean }> = [
  { id: 'fish_carp', seasons: [0, 1, 2, 3], weight: 30 },
  { id: 'fish_sardine', seasons: [0], weight: 30 },
  { id: 'fish_trout', seasons: [0, 2], weight: 20 },
  { id: 'fish_sun', seasons: [1], weight: 25, day: true },
  { id: 'fish_bream', seasons: [1], weight: 20 },
  { id: 'fish_salmon', seasons: [2], weight: 22 },
  { id: 'fish_cod', seasons: [3], weight: 28 },
  { id: 'fish_ice', seasons: [3], weight: 14 },
  { id: 'fish_moon', seasons: [0, 1, 2, 3], weight: 12, night: true },
  { id: 'fish_star', seasons: [0, 1, 2, 3], weight: 2 },
];

type State = 'idle' | 'waiting' | 'bite' | 'done';

// Pesca de un toque: lanzas, esperas a que el corcho se hunda y pulsas «¡Tira!» a tiempo (hay margen).
export class Fishing {
  private readonly castBtn: HTMLButtonElement;
  private readonly pullBtn: HTMLButtonElement;
  private readonly bobber = new THREE.Group();
  private state: State = 'idle';
  private timer = 0;
  private water: THREE.Vector3 | null = null;
  private checkTimer = 0;
  private t = 0;
  caught = 0;
  onCatch: ((id: string) => void) | null = null;

  constructor(private readonly ctx: GameContext, private readonly play: (s: 'splash' | 'pickup' | 'levelup') => void) {
    this.castBtn = this.button('🎣 Pescar', '#0369a1', () => this.cast());
    this.castBtn.id = 'btn-fish';
    this.pullBtn = this.button('🐟 ¡Tira!', '#dc2626', () => this.pull());
    this.pullBtn.id = 'btn-pull';
    this.pullBtn.style.minWidth = '200px';
    this.pullBtn.style.minHeight = '72px';
    this.pullBtn.style.fontSize = '24px';
    addContextButton(ctx.hud, this.castBtn);
    addContextButton(ctx.hud, this.pullBtn);
    const float = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshLambertMaterial({ color: 0xef4444 }));
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    top.position.y = 0.1;
    this.bobber.add(float, top);
    this.bobber.visible = false;
    ctx.scene.add(this.bobber);
  }

  get busy(): boolean {
    return this.state === 'waiting' || this.state === 'bite';
  }

  update(dt: number, blocked: boolean): void {
    this.t += dt;
    if (this.busy) {
      // Si te alejas mucho, se recoge el sedal.
      if (!this.water || this.water.distanceTo(this.ctx.player.pos) > 9 || blocked) return this.stop();
      this.timer -= dt;
      const dip = this.state === 'bite' ? -0.18 + Math.sin(this.t * 18) * 0.06 : Math.sin(this.t * 2.5) * 0.04;
      this.bobber.position.set(this.water.x, this.water.y + 0.05 + dip, this.water.z);
      if (this.state === 'waiting' && this.timer <= 0) {
        this.state = 'bite';
        this.timer = 2.2;
        this.play('splash');
        this.pullBtn.style.display = 'block';
        if (navigator.vibrate) navigator.vibrate(120);
      } else if (this.state === 'bite' && this.timer <= 0) {
        this.ctx.say('¡Se escapó! Prueba otra vez');
        this.stop();
      }
      return;
    }
    if ((this.checkTimer -= dt) > 0) return;
    this.checkTimer = 0.3;
    // Sale junto al agua aunque no tengas caña: así el niño descubre que se puede pescar.
    const show = !blocked && !!this.findWater();
    this.castBtn.style.display = show ? 'block' : 'none';
  }

  // Busca agua delante del jugador (hasta 7 bloques), mirando un poco hacia abajo.
  private findWater(): THREE.Vector3 | null {
    const { player, world } = this.ctx;
    const eye = player.eye();
    const dir = player.lookDir();
    const flat = new THREE.Vector3(dir.x, 0, dir.z);
    if (flat.lengthSq() < 0.01) return null;
    flat.normalize();
    const surface = (x: number, z: number): THREE.Vector3 | null => {
      for (let y = Math.floor(eye.y) + 1; y >= Math.floor(eye.y) - 6; y--) {
        const b = world.get(x, y, z);
        if (b === Block.Water && world.get(x, y + 1, z) === Block.Air) return new THREE.Vector3(x + 0.5, y + 0.9, z + 0.5);
        if (b !== Block.Air && b !== Block.Water) break;
      }
      return null;
    };
    for (let d = 1.5; d <= 7; d += 0.5) {
      const hit = surface(Math.floor(eye.x + flat.x * d), Math.floor(eye.z + flat.z * d));
      if (hit) return hit;
    }
    // Si no miras justo al agua pero la tienes al lado, también vale (la más cercana).
    let best: THREE.Vector3 | null = null;
    let bd = Infinity;
    const px = Math.floor(player.pos.x), pz = Math.floor(player.pos.z);
    for (let dx = -3; dx <= 3; dx++)
      for (let dz = -3; dz <= 3; dz++) {
        if (!dx && !dz) continue;
        const hit = surface(px + dx, pz + dz);
        const d = dx * dx + dz * dz;
        if (hit && d < bd) {
          bd = d;
          best = hit;
        }
      }
    return best;
  }

  private cast(): void {
    if (this.busy) return;
    if (this.ctx.inventory.count('fishing_rod') <= 0) {
      this.ctx.say('🎣 Necesitas una caña de pescar. Hazla con 3 palos en la mochila');
      return;
    }
    this.water = this.findWater();
    if (!this.water) return;
    this.state = 'waiting';
    this.timer = 1.5 + Math.random() * 3;
    this.bobber.visible = true;
    this.bobber.position.copy(this.water);
    this.castBtn.style.display = 'none';
    this.play('splash');
    this.ctx.say('Espera a que se hunda el corcho...');
  }

  private pull(): void {
    if (this.state !== 'bite') return;
    const id = this.pick();
    this.ctx.inventory.add(id, 1);
    this.caught += 1;
    this.play(id === 'fish_star' ? 'levelup' : 'pickup');
    this.ctx.say(`${itemEmoji(id)} ¡Has pescado ${itemName(id).toLowerCase()}!`);
    this.onCatch?.(id);
    this.stop();
  }

  private pick(): string {
    const season = seasonOf(this.ctx.dayNight.day);
    const night = this.ctx.dayNight.isNight;
    const pool = FISH.filter((f) => f.seasons.includes(season) && (!f.night || night) && (!f.day || !night));
    let roll = Math.random() * pool.reduce((s, f) => s + f.weight, 0);
    for (const f of pool) if ((roll -= f.weight) < 0) return f.id;
    return 'fish_carp';
  }

  private stop(): void {
    this.state = 'idle';
    this.bobber.visible = false;
    this.pullBtn.style.display = 'none';
    this.checkTimer = 0.6;
  }

  private button(label: string, color: string, action: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    Object.assign(btn.style, {
      display: 'none', minWidth: '176px', minHeight: '56px', padding: '0 18px', borderRadius: '14px',
      border: '2px solid #fff', background: color, color: '#fff', fontSize: '18px', fontWeight: '700', cursor: 'pointer',
    });
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      action();
    });
    return btn;
  }
}
