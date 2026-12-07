import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { Block } from '../world/blocks';
import { HEIGHT, SIZE_X, SIZE_Z, WATER_LEVEL } from '../world/World';
import { mulberry32 } from '../world/noise';
import { profile, saveProfile } from './FunState';
import { funButton, funSound, funToast } from './ui';
import { REWARDS, unlockName } from './catalog';

// 50 estrellas escondidas por el mundo, siempre en los mismos sitios para la misma semilla.
// Cada una tiene una pequeña prueba alrededor: torre con escalera, laberinto de setos,
// enterrada bajo una X de cristal, isla en un estanque o con candado de números.
export type StarKind = 'tower' | 'maze' | 'dig' | 'pond' | 'lock';
export interface StarSpot {
  id: number;
  x: number; // centro del bloque de la estrella
  y: number;
  z: number;
  k: StarKind;
}

// Datos del mundo (van en el guardado del anfitrión y en el meta para los invitados).
export interface StarsWorld {
  list: StarSpot[];
  found: Record<string, string>; // id -> nombre de quien la encontró
}

export const STAR_TOTAL = 50;
const KINDS: StarKind[] = ['tower', 'maze', 'dig', 'pond', 'lock'];
const NATURAL = new Set<Block>([Block.Air, Block.Grass, Block.Dirt, Block.Stone, Block.Sand, Block.Wood, Block.Leaves, Block.Snow]);
const KIND_HINT: Record<StarKind, string> = {
  tower: 'Está en lo alto de una torre con escalera',
  maze: 'Está en el centro de un laberinto de setos',
  dig: 'Está enterrada bajo una X de cristal: ¡cava!',
  pond: 'Está en una isla en medio de un estanque',
  lock: 'Tiene un candado de números',
};

// Elige los sitios con la semilla. No construye nada.
export function pickStarSpots(ctx: GameContext, seed: number): StarSpot[] {
  const w = ctx.world;
  const rnd = mulberry32((seed ^ 0x57a25) >>> 0);
  const avoid = [...ctx.places.values()];
  const list: StarSpot[] = [];
  // Primero sitios muy buenos y, si no llegan a 50, se relajan las condiciones.
  const passes = [
    { tries: 5000, place: 20, gap: 16, bump: 3 },
    { tries: 6000, place: 14, gap: 11, bump: 5 },
  ];
  for (const pass of passes)
  for (let tries = 0; tries < pass.tries && list.length < STAR_TOTAL; tries++) {
    const x = 10 + Math.floor(rnd() * (SIZE_X - 20));
    const z = 10 + Math.floor(rnd() * (SIZE_Z - 20));
    const k = KINDS[list.length % KINDS.length];
    if (avoid.some((p) => Math.hypot(p.x - x, p.z - z) < pass.place)) continue;
    if (list.some((s) => Math.hypot(s.x - x, s.z - z) < pass.gap)) continue;
    const g = w.surfaceHeight(x, z);
    if (g <= WATER_LEVEL + 1 || g > HEIGHT - 14) continue;
    let lo = 99, hi = 0, ok = true;
    for (let dx = -4; dx <= 4 && ok; dx++)
      for (let dz = -4; dz <= (k === 'tower' ? 7 : 4) && ok; dz++) {
        const h = w.surfaceHeight(x + dx, z + dz);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
        if (w.get(x + dx, h - 1, z + dz) === Block.Water) ok = false;
        for (let y = h - 4; y < h + 9 && ok; y++) if (!NATURAL.has(w.get(x + dx, y, z + dz))) ok = false;
      }
    if (!ok || hi - lo > pass.bump) continue;
    const y = k === 'tower' ? g + 4 : k === 'dig' ? g - 1 : k === 'lock' ? g + 1 : g;
    list.push({ id: list.length, x, y, z, k });
  }
  return list;
}

// Construye las pruebas alrededor de cada estrella (una vez por mundo, solo el anfitrión).
export function buildStarSpots(ctx: GameContext, list: StarSpot[]): void {
  const w = ctx.world;
  const set = (x: number, y: number, z: number, b: Block) => w.set(x, y, z, b, true, 'system');
  // Suelo plano de 9x9 a la altura del suelo de la estrella y aire encima.
  const flatten = (s: StarSpot, g: number, r = 4, south = r) => {
    for (let dx = -r; dx <= r; dx++)
      for (let dz = -r; dz <= south; dz++) {
        for (let y = g - 3; y < g; y++) if (!w.isSolid(s.x + dx, y, s.z + dz)) set(s.x + dx, y, s.z + dz, Block.Dirt);
        set(s.x + dx, g - 1, s.z + dz, Block.Grass);
        for (let y = g; y < g + 9; y++) if (w.get(s.x + dx, y, s.z + dz) !== Block.Air) set(s.x + dx, y, s.z + dz, Block.Air);
      }
  };
  for (const s of list) {
    if (s.k === 'tower') {
      // Torre de 3x3 con la estrella arriba y una escalera ancha por el sur.
      const g = s.y - 4;
      // Por el sur se allana más para que la escalera empiece a ras de suelo.
      flatten(s, g, 4, 7);
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) for (let y = g; y < s.y; y++) set(s.x + dx, y, s.z + dz, Block.Stone);
      for (let i = 0; i < 3; i++)
        for (let dx = -1; dx <= 1; dx++) for (let y = g; y < s.y - 1 - i; y++) set(s.x + dx, y, s.z + 2 + i, Block.Planks);
    } else if (s.k === 'maze') {
      const g = s.y;
      flatten(s, g, 4);
      const rows = ['LLL.LLL', 'L.....L', 'L.LLL.L', 'L.L.L.L', 'L.L.L.L', 'L...L.L', 'LLLLLLL'];
      rows.forEach((row, rz) =>
        [...row].forEach((c, rx) => {
          if (c !== 'L') return;
          for (let y = g; y < g + 2; y++) set(s.x + rx - 3, y, s.z + rz - 3, Block.Leaves);
        }),
      );
    } else if (s.k === 'dig') {
      // La X de cristal marca el sitio y la estrella está en el bloque de tierra del centro.
      const g = s.y + 1;
      flatten(s, g, 2);
      for (const [dx, dz] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) set(s.x + dx, g - 1, s.z + dz, Block.Glass);
      set(s.x, g - 1, s.z, Block.Dirt);
    } else if (s.k === 'pond') {
      const g = s.y;
      flatten(s, g, 4);
      for (let dx = -3; dx <= 3; dx++)
        for (let dz = -3; dz <= 3; dz++) {
          const r = Math.max(Math.abs(dx), Math.abs(dz));
          if (r === 0) set(s.x, g - 1, s.z, Block.Sand);
          else if (r <= 2) {
            set(s.x + dx, g - 1, s.z + dz, Block.Water);
            set(s.x + dx, g - 2, s.z + dz, Block.Water);
            set(s.x + dx, g - 3, s.z + dz, Block.Sand);
          } else set(s.x + dx, g - 1, s.z + dz, Block.Sand);
        }
      // Una piedra para saltar a la isla.
      set(s.x + 2, g - 1, s.z, Block.Stone);
    } else {
      const g = s.y - 1;
      flatten(s, g, 2);
      set(s.x, g, s.z, Block.Gold);
      for (const [dx, dz] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) for (let y = g; y < g + 3; y++) set(s.x + dx, y, s.z + dz, Block.Glass);
    }
  }
}

export interface StarsHooks {
  isGuest: () => boolean;
  myName: () => string;
  send: (message: Record<string, unknown>) => void; // evento fiable al resto de la partida
  event: (name: string) => void;
  mathLock: (onOk: () => void) => boolean;
  canPlay: () => boolean;
}

// Malla de estrella de cinco puntas.
function starGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.17 : 0.4;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const px = Math.cos(a) * r, py = Math.sin(a) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false });
  geo.translate(0, 0, -0.06);
  return geo;
}

export class Stars {
  data: StarsWorld = { list: [], found: {} };
  private readonly group = new THREE.Group();
  private readonly meshes = new Map<number, THREE.Mesh>();
  private readonly geo = starGeometry();
  private readonly mat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
  private readonly glowMat = new THREE.SpriteMaterial({ color: 0xfff3a0, transparent: true, opacity: 0.45, depthWrite: false });
  private time = 0;
  private lockCooldown = 0;
  private readonly lockBtn: HTMLButtonElement;
  private lockTarget: StarSpot | null = null;

  constructor(private readonly ctx: GameContext, private readonly hooks: StarsHooks, lockBtn: (b: HTMLButtonElement) => void) {
    ctx.scene.add(this.group);
    this.lockBtn = funButton('🔐 Abrir el candado de la estrella', 'fun-ctx lock', () => this.tryLock());
    this.lockBtn.dataset.starLock = '';
    this.lockBtn.hidden = true;
    lockBtn(this.lockBtn);
  }

  // Mundo propio: lee lo guardado o elige y construye. Mundo de un amigo: lo que manda el anfitrión.
  // Se llama dentro de la base del mundo (world.beginBaseline): las pruebas no van en el guardado,
  // se rehacen igual cada vez con la semilla. Lo encontrado sí se guarda.
  load(seed: number, _guest: boolean, saved: unknown): void {
    const d = saved as Partial<StarsWorld> | null | undefined;
    const valid = d && Array.isArray(d.list) && d.list.length > 0 && d.list.every((s) => s && typeof s.x === 'number' && typeof s.y === 'number' && typeof s.z === 'number');
    const list = valid ? (d.list as StarSpot[]) : pickStarSpots(this.ctx, seed);
    buildStarSpots(this.ctx, list);
    this.data = { list, found: d?.found && typeof d.found === 'object' ? { ...d.found } : {} };
    this.rebuild();
  }

  serialize(): StarsWorld {
    return this.data;
  }

  get foundCount(): number {
    return Object.keys(this.data.found).length;
  }

  // Estrellas que quedan (para que la mascota las huela).
  remaining(): StarSpot[] {
    return this.data.list.filter((s) => !(s.id in this.data.found));
  }

  foundSpots(): StarSpot[] {
    return this.data.list.filter((s) => s.id in this.data.found);
  }

  hint(s: StarSpot): string {
    return KIND_HINT[s.k];
  }

  private rebuild(): void {
    this.meshes.forEach((m) => this.group.remove(m));
    this.meshes.clear();
    for (const s of this.remaining()) {
      const m = new THREE.Mesh(this.geo, this.mat);
      m.position.set(s.x + 0.5, s.y + 0.5, s.z + 0.5);
      const glow = new THREE.Sprite(this.glowMat);
      glow.scale.setScalar(1.3);
      m.add(glow);
      this.group.add(m);
      this.meshes.set(s.id, m);
    }
  }

  // Una estrella enterrada sale cuando se cava encima.
  private buried(s: StarSpot): boolean {
    if (s.k !== 'dig') return false;
    const w = this.ctx.world;
    return w.isSolid(s.x, s.y, s.z);
  }

  // Altura a la que se ve y se coge (la enterrada sale al suelo al cavar).
  private showY(s: StarSpot): number {
    return s.k === 'dig' ? s.y + 1 : s.y;
  }

  update(dt: number): void {
    this.time += dt;
    this.lockCooldown = Math.max(0, this.lockCooldown - dt);
    const p = this.ctx.player.pos;
    let near: StarSpot | null = null;
    for (const s of this.remaining()) {
      const m = this.meshes.get(s.id);
      if (!m) continue;
      const dx = s.x + 0.5 - p.x, dz = s.z + 0.5 - p.z;
      const far = Math.abs(dx) > 60 || Math.abs(dz) > 60;
      const hidden = this.buried(s);
      m.visible = !far && !hidden;
      if (!m.visible) continue;
      m.rotation.y = this.time * 2 + s.id;
      m.position.y = this.showY(s) + 0.55 + Math.sin(this.time * 2.5 + s.id) * 0.12;
      const dy = this.showY(s) + 0.5 - (p.y + 0.8);
      if (Math.hypot(dx, dz) < (s.k === 'lock' ? 1.7 : 1.2) && Math.abs(dy) < 1.3) {
        if (s.k === 'lock') near = s;
        else this.collect(s);
      }
    }
    this.lockTarget = near;
    this.lockBtn.hidden = !near || !this.hooks.canPlay();
    if (near && this.lockCooldown <= 0 && this.hooks.canPlay()) {
      this.lockCooldown = 999;
      this.tryLock();
    } else if (!near && this.lockCooldown > 3) this.lockCooldown = 0;
  }

  private tryLock(): void {
    const s = this.lockTarget;
    if (!s) return;
    const opened = this.hooks.mathLock(() => {
      if (!(s.id in this.data.found)) this.collect(s);
    });
    if (!opened) this.collect(s);
  }

  private collect(s: StarSpot): void {
    if (s.id in this.data.found) return;
    this.markFound(s.id, this.hooks.myName());
    this.hooks.send({ t: 'funx', star: s.id, by: this.hooks.myName() });
    funSound('star');
    const total = (profile.counters.stars ?? 0) + 1;
    profile.counters.stars = total;
    saveProfile();
    const inWorld = this.foundCount;
    funToast('⭐', `¡Estrella encontrada! Llevas ${inWorld} de ${this.data.list.length} en este mundo`);
    this.hooks.event('star');
    this.prize(total);
  }

  // Premio cada 5 estrellas (cuentan todas las que has encontrado tú).
  private prize(total: number): void {
    if (total % 5) return;
    const r = REWARDS[total / 5 - 1];
    const coins = 10 * (total / 5) + (r?.coins ?? 0);
    this.ctx.inventory.add('coins', coins);
    let text = `¡${total} estrellas! Premio: ${coins} 🪙`;
    if (r?.unlock && !profile.unlocked.includes(r.unlock)) {
      profile.unlocked.push(r.unlock);
      saveProfile();
      text += ` y ${unlockName(r.unlock)}`;
    }
    funSound('prize');
    funToast('🏆', text);
    this.hooks.event(`starPrize:${total}`);
  }

  private markFound(id: number, by: string): void {
    this.data.found[String(id)] = by;
    const m = this.meshes.get(id);
    if (m) {
      this.group.remove(m);
      this.meshes.delete(id);
    }
  }

  // Otro jugador ha encontrado una estrella de este mundo.
  receive(message: Record<string, unknown>): void {
    const id = Number(message.star);
    if (!Number.isInteger(id) || id in this.data.found || !this.data.list.some((s) => s.id === id)) return;
    const by = typeof message.by === 'string' ? message.by.slice(0, 20) : 'tu amigo';
    this.markFound(id, by);
    this.ctx.say(`⭐ ${by} ha encontrado una estrella`);
  }

  // Panel: contador, premios y pista de la más cercana.
  render(b: HTMLElement): void {
    const h = document.createElement('h2');
    const total = this.data.list.length;
    h.textContent = total ? `⭐ Estrellas de este mundo: ${this.foundCount} de ${total}` : '⭐ Estrellas escondidas';
    const bar = document.createElement('div');
    bar.className = 'fun-bar';
    const fill = document.createElement('i');
    fill.style.width = `${total ? Math.round((this.foundCount / total) * 100) : 0}%`;
    bar.appendChild(fill);
    const p = document.createElement('p');
    const mine = profile.counters.stars ?? 0;
    const next = 5 - (mine % 5);
    p.textContent = total
      ? `Hay ${total} estrellas escondidas, cada una con una pequeña prueba. Has encontrado ${mine} en total. Te faltan ${next} para el próximo premio. Las que ya habéis encontrado salen en el mapa.`
      : 'En la partida de un amigo las estrellas son las de su mundo.';
    b.append(h, bar, p);
    const near = this.nearest();
    if (near) {
      const tip = document.createElement('p');
      const dist = Math.round(Math.hypot(near.x - this.ctx.player.pos.x, near.z - this.ctx.player.pos.z));
      tip.innerHTML = `<b>Pista:</b> hay una a unos ${dist} pasos hacia el <b>${this.direction(near)}</b>. ${this.hint(near)}.`;
      b.appendChild(tip);
    }
    const row = document.createElement('div');
    row.className = 'fun-row';
    for (let i = 0; i < REWARDS.length; i++) {
      const n = (i + 1) * 5;
      const r = REWARDS[i];
      const card = document.createElement('div');
      card.className = `fun-card mini${mine >= n ? ' sel' : ''}`;
      card.innerHTML = `<div class="big">${mine >= n ? '🏆' : '⭐'}</div><b>${n}</b><small>${r.unlock ? unlockName(r.unlock) : `${10 * (i + 1) + r.coins} 🪙`}</small>`;
      row.appendChild(card);
    }
    b.appendChild(row);
  }

  nearest(): StarSpot | null {
    const p = this.ctx.player.pos;
    let best: StarSpot | null = null;
    let bd = Infinity;
    for (const s of this.remaining()) {
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  // Dirección en palabras (el norte es -z, como en el mapa).
  private direction(s: StarSpot): string {
    const p = this.ctx.player.pos;
    const a = Math.atan2(s.x - p.x, -(s.z - p.z));
    const names = ['norte', 'noreste', 'este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste'];
    return names[(Math.round(a / (Math.PI / 4)) + 8) % 8];
  }
}
