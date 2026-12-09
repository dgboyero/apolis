import * as THREE from 'three';
import type { Fun } from './Fun';
import { profile, saveProfile } from './FunState';
import { FURNITURE, owned, type CatalogItem } from './catalog';
import { funButton, funSound, funToast } from './ui';
import { addContextButton } from '../ui/ContextActions';
import { giantTrophyModel } from '../bosses/rewards';

// Muebles para decorar la casa: se compran con monedas (o se ganan con estrellas), se ponen
// delante de ti y los ven todos los jugadores de la partida. Se guardan con el mundo.
interface Placed {
  k: string; // clave única
  i: string; // id del mueble
  x: number;
  y: number;
  z: number;
  r: number; // giro en cuartos de vuelta
}

const MAX_PLACED = 300;
// Seguridad: muebles que puede tener puestos un invitado en el mundo del anfitrión en cada partida (el anfitrión
// no ve la mochila del invitado) y distancia a la que los puede poner.
const MAX_GUEST_PLACED = 20;
const GUEST_REACH = 6;
const box = new THREE.BoxGeometry(1, 1, 1);
const mats = new Map<number, THREE.Material>();
function mat(color: number, glow = false): THREE.Material {
  const key = glow ? color + 0x1000000 : color;
  let m = mats.get(key);
  if (!m) {
    m = glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color });
    mats.set(key, m);
  }
  return m;
}

// Modelo de cubos de cada mueble. Origen en el centro del suelo del bloque, mirando a -z.
export function buildFurniture(id: string): THREE.Group {
  const g = new THREE.Group();
  const add = (color: number, x: number, y: number, z: number, w: number, h: number, d: number, glow = false) => {
    const m = new THREE.Mesh(box, mat(color, glow));
    m.position.set(x, y + h / 2, z);
    m.scale.set(w, h, d);
    g.add(m);
  };
  const wood = 0x9c6b3c, dark = 0x6b4226;
  switch (id) {
    case 'chair':
      add(wood, 0, 0.42, 0, 0.6, 0.08, 0.6);
      for (const [x, z] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) add(dark, x, 0, z, 0.08, 0.42, 0.08);
      add(wood, 0, 0.5, 0.26, 0.6, 0.5, 0.08);
      break;
    case 'table':
      add(wood, 0, 0.7, 0, 0.96, 0.1, 0.96);
      for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) add(dark, x, 0, z, 0.1, 0.7, 0.1);
      break;
    case 'bed':
      add(dark, 0, 0, 0, 0.96, 0.3, 0.96);
      add(0xe63946, 0, 0.3, 0.1, 0.94, 0.14, 0.76);
      add(0xffffff, 0, 0.3, -0.36, 0.8, 0.18, 0.22);
      add(dark, 0, 0.3, -0.46, 0.96, 0.5, 0.06);
      break;
    case 'sofa':
      add(0x3d5afe, 0, 0, 0, 0.96, 0.4, 0.8);
      add(0x3d5afe, 0, 0.4, 0.3, 0.96, 0.45, 0.2);
      add(0x2f47d0, -0.44, 0.4, 0, 0.12, 0.22, 0.8);
      add(0x2f47d0, 0.44, 0.4, 0, 0.12, 0.22, 0.8);
      break;
    case 'lamp':
      add(dark, 0, 0, 0, 0.3, 0.06, 0.3);
      add(0x333333, 0, 0.06, 0, 0.06, 0.9, 0.06);
      add(0xfff1a8, 0, 0.9, 0, 0.42, 0.3, 0.42, true);
      break;
    case 'plant':
      add(0xb5651d, 0, 0, 0, 0.4, 0.35, 0.4);
      add(0x2e9d5b, 0, 0.35, 0, 0.5, 0.4, 0.5);
      add(0x3fbf6a, 0, 0.7, 0, 0.3, 0.25, 0.3);
      break;
    case 'shelf':
      add(wood, 0, 0, 0.3, 0.96, 1.4, 0.3);
      for (const [y, c] of [[0.2, 0xe63946], [0.65, 0x1d4ed8], [1.05, 0x2a9d4b]] as const) add(c, 0, y, 0.2, 0.8, 0.28, 0.14);
      break;
    case 'rug':
      add(0xc0392b, 0, 0, 0, 0.98, 0.03, 0.98);
      add(0xffd23f, 0, 0.005, 0, 0.6, 0.03, 0.6);
      break;
    case 'picture':
      add(dark, 0, 0.9, 0.45, 0.8, 0.6, 0.06);
      add(0x8ecae6, 0, 1.05, 0.42, 0.66, 0.3, 0.02);
      add(0x52b788, 0, 0.95, 0.42, 0.66, 0.16, 0.02);
      break;
    case 'fishbowl':
      add(dark, 0, 0, 0, 0.6, 0.5, 0.6);
      add(0x9be7ff, 0, 0.5, 0, 0.56, 0.45, 0.56);
      add(0xff8c42, 0.05, 0.7, 0, 0.14, 0.08, 0.06, true);
      break;
    case 'furn_lamp_star':
      add(0x333333, 0, 0, 0, 0.3, 0.06, 0.3);
      add(0x333333, 0, 0.06, 0, 0.06, 0.8, 0.06);
      add(0xffd23f, 0, 0.86, 0, 0.36, 0.36, 0.1, true);
      add(0xffd23f, 0, 0.96, 0, 0.52, 0.14, 0.1, true);
      break;
    case 'furn_trophy':
      add(0x6b4226, 0, 0, 0, 0.5, 0.2, 0.5);
      add(0xffc800, 0, 0.2, 0, 0.12, 0.3, 0.12, true);
      add(0xffc800, 0, 0.5, 0, 0.44, 0.36, 0.44, true);
      add(0xffc800, 0.28, 0.6, 0, 0.1, 0.2, 0.1, true);
      add(0xffc800, -0.28, 0.6, 0, 0.1, 0.2, 0.1, true);
      break;
    case 'fest_flowers':
      add(wood, 0, 0, 0, 0.9, 0.5, 0.6);
      for (const [x, c] of [[-0.3, 0xff5ca8], [0, 0xffd23f], [0.3, 0xb388ff]] as const) {
        add(0x2e9d5b, x, 0.5, 0, 0.06, 0.3, 0.06);
        add(c, x, 0.8, 0, 0.22, 0.18, 0.22, true);
      }
      for (const x of [-0.38, 0.38]) add(0x333333, x, 0, 0.32, 0.12, 0.3, 0.06);
      break;
    case 'fest_boat':
      add(0x1d4ed8, 0, 0, 0, 0.9, 0.25, 0.45);
      add(0xffffff, 0, 0.25, 0, 0.8, 0.08, 0.38);
      add(0x6b4226, 0, 0.3, 0, 0.06, 0.8, 0.06);
      add(0xff595e, 0.15, 0.5, 0, 0.28, 0.45, 0.03);
      break;
    case 'fest_pumpkin':
      add(0xf57c00, 0, 0, 0, 0.7, 0.55, 0.7);
      add(0x4e7a27, 0, 0.55, 0, 0.1, 0.18, 0.1);
      add(0xffe066, 0, 0.18, -0.36, 0.36, 0.12, 0.02, true);
      for (const x of [-0.14, 0.14]) add(0xffe066, x, 0.34, -0.36, 0.1, 0.1, 0.02, true);
      break;
    case 'fest_snowman':
      add(0xffffff, 0, 0, 0, 0.7, 0.6, 0.7);
      add(0xffffff, 0, 0.6, 0, 0.48, 0.45, 0.48);
      add(0xff7043, 0, 0.8, -0.3, 0.08, 0.08, 0.2);
      add(0x263238, 0, 1.05, 0, 0.4, 0.3, 0.4);
      add(0xd62828, 0, 0.58, 0, 0.52, 0.08, 0.52);
      break;
    case 'furn_olympic_cup':
      // Copa de la Olimpiada: peana de dos pisos, copa ancha, asas y lazo rojo.
      add(0x1d3557, 0, 0, 0, 0.56, 0.14, 0.56);
      add(0xf7f7f7, 0, 0.14, 0, 0.42, 0.1, 0.42);
      add(0xd9a400, 0, 0.24, 0, 0.1, 0.26, 0.1, true);
      add(0xffc800, 0, 0.5, 0, 0.5, 0.12, 0.5, true);
      add(0xffc800, 0, 0.62, 0, 0.42, 0.3, 0.42, true);
      add(0xffc800, 0.3, 0.66, 0, 0.12, 0.08, 0.08, true);
      add(0xffc800, -0.3, 0.66, 0, 0.12, 0.08, 0.08, true);
      add(0xffc800, 0.34, 0.74, 0, 0.06, 0.16, 0.08, true);
      add(0xffc800, -0.34, 0.74, 0, 0.06, 0.16, 0.08, true);
      add(0xe53935, 0, 0.56, -0.215, 0.2, 0.12, 0.02);
      break;
    default:
      if (!giantTrophyModel(id, add)) add(wood, 0, 0, 0, 0.6, 0.6, 0.6);
  }
  return g;
}

export class Furniture {
  private placed: Placed[] = [];
  private readonly group = new THREE.Group();
  private readonly meshes = new Map<string, THREE.Group>();
  private readonly removeBtn: HTMLButtonElement;
  private readonly rotateBtn: HTMLButtonElement;
  private target: Placed | null = null;
  private scanTimer = 0;
  // Anfitrión: muebles puestos por cada invitado en esta partida.
  private readonly byGuest = new Map<string, Set<string>>();

  constructor(private readonly fun: Fun) {
    fun.ctx.scene.add(this.group);
    fun.addTab({ id: 'home', icon: '🏠', label: 'Muebles', render: (b) => this.render(b) });
    this.rotateBtn = funButton('🔄 Girar mueble', 'fun-ctx home', () => this.rotate());
    this.removeBtn = funButton('📦 Guardar mueble', 'fun-ctx home', () => this.pickUp());
    this.rotateBtn.dataset.furn = 'rotate';
    this.removeBtn.dataset.furn = 'remove';
    this.rotateBtn.hidden = this.removeBtn.hidden = true;
    addContextButton(fun.ctx.hud, this.rotateBtn);
    addContextButton(fun.ctx.hud, this.removeBtn);
    fun.worldHooks.add((data) => this.load(data.furniture));
    fun.worldSavers.add((out) => (out.furniture = this.placed));
    fun.hostChecks.add((from, m) => this.allowGuest(from, m as Record<string, unknown>));
    fun.incoming.add((_id, m) => {
      if (m.t === 'funx' && m.furn) this.receive(m as Record<string, unknown>);
    });
    fun.tickers.add((dt) => this.update(dt));
  }

  private load(data: unknown): void {
    this.placed = [];
    this.meshes.forEach((m) => this.group.remove(m));
    this.meshes.clear();
    if (!Array.isArray(data)) return;
    for (const p of data.slice(0, MAX_PLACED)) {
      const v = clean(p);
      if (v) this.add(v);
    }
  }

  private add(p: Placed): void {
    if (this.meshes.has(p.k) || this.placed.length >= MAX_PLACED) return;
    this.placed.push(p);
    const m = buildFurniture(p.i);
    m.position.set(p.x + 0.5, p.y, p.z + 0.5);
    m.rotation.y = (p.r * Math.PI) / 2;
    this.group.add(m);
    this.meshes.set(p.k, m);
  }

  private del(k: string): Placed | null {
    const i = this.placed.findIndex((p) => p.k === k);
    if (i < 0) return null;
    const [p] = this.placed.splice(i, 1);
    const m = this.meshes.get(k);
    if (m) this.group.remove(m);
    this.meshes.delete(k);
    return p;
  }

  // Cuántos tienes guardados de cada mueble (los de estrella se ganan de uno en uno).
  private stock(id: string): number {
    return profile.counters[`f_${id}`] ?? 0;
  }

  private setStock(id: string, n: number): void {
    profile.counters[`f_${id}`] = Math.max(0, n);
    saveProfile();
  }

  private buy(item: CatalogItem): void {
    const inv = this.fun.ctx.inventory;
    if (inv.count('coins') < item.price) {
      this.fun.ctx.say(`Te faltan ${item.price - inv.count('coins')} 🪙 para ${item.name}`);
      return;
    }
    inv.remove('coins', item.price);
    this.setStock(item.id, this.stock(item.id) + 1);
    funSound('prize');
    this.fun.event('buyFun');
    this.fun.render();
  }

  // Pone el mueble en el suelo, dos pasos delante de ti, mirándote.
  private place(item: CatalogItem): void {
    const { player, world } = this.fun.ctx;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    const x = Math.floor(player.pos.x + fx * 1.8), z = Math.floor(player.pos.z + fz * 1.8);
    let y = Math.floor(player.pos.y + 0.2);
    let found = false;
    for (const dy of [0, 1, -1, 2, -2]) {
      const yy = y + dy;
      if (!world.isSolid(x, yy, z) && world.isSolid(x, yy - 1, z) && !world.isSolid(x, yy + 1, z)) {
        y = yy;
        found = true;
        break;
      }
    }
    if (!found || this.placed.some((p) => p.x === x && p.y === y && p.z === z)) {
      this.fun.ctx.say('Ahí no cabe. Mira hacia un sitio libre del suelo');
      return;
    }
    const r = ((Math.round(player.yaw / (Math.PI / 2)) % 4) + 4) % 4;
    const p: Placed = { k: `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, i: item.id, x, y, z, r };
    this.add(p);
    this.setStock(item.id, this.stock(item.id) - 1);
    this.fun.sendEvent({ t: 'funx', furn: 'add', f: p });
    funSound('pet');
    this.fun.event('furniture');
    this.fun.close();
    funToast(item.emoji, `¡${item.name} puesta!`);
  }

  private rotate(): void {
    const p = this.target;
    if (!p) return;
    p.r = (p.r + 1) % 4;
    const m = this.meshes.get(p.k);
    if (m) m.rotation.y = (p.r * Math.PI) / 2;
    this.fun.sendEvent({ t: 'funx', furn: 'rot', k: p.k, r: p.r });
  }

  private pickUp(): void {
    const p = this.target;
    if (!p) return;
    this.del(p.k);
    this.setStock(p.i, this.stock(p.i) + 1);
    this.fun.sendEvent({ t: 'funx', furn: 'del', k: p.k });
    funSound('eat');
    this.target = null;
  }

  // Anfitrión: un invitado solo pone muebles del catálogo, cerca de él, con tope, y solo gira o guarda los que hay.
  private allowGuest(from: string, m: Record<string, unknown>): boolean {
    if (m.t !== 'funx' || m.furn === undefined) return true;
    if (m.furn === 'add') {
      const p = clean(m.f);
      if (!p || this.meshes.has(p.k) || this.placed.length >= MAX_PLACED) return false;
      const mine = this.byGuest.get(from) ?? new Set<string>();
      for (const k of mine) if (!this.meshes.has(k)) mine.delete(k);
      if (mine.size >= MAX_GUEST_PLACED) return false;
      const where = this.fun.deps.remotePlayers.positionOf(from);
      if (!where || Math.hypot(where.x - (p.x + 0.5), where.z - (p.z + 0.5)) > GUEST_REACH || Math.abs(where.y - p.y) > 4) return false;
      mine.add(p.k);
      this.byGuest.set(from, mine);
      return true;
    }
    if (m.furn === 'del' || m.furn === 'rot') return typeof m.k === 'string' && this.meshes.has(m.k);
    return false;
  }

  private receive(m: Record<string, unknown>): void {
    if (m.furn === 'add') {
      const p = clean(m.f);
      if (p) this.add(p);
    } else if (m.furn === 'del' && typeof m.k === 'string') {
      this.del(m.k);
    } else if (m.furn === 'rot' && typeof m.k === 'string' && typeof m.r === 'number') {
      const p = this.placed.find((x) => x.k === m.k);
      if (!p) return;
      p.r = ((Math.floor(m.r) % 4) + 4) % 4;
      const mesh = this.meshes.get(p.k);
      if (mesh) mesh.rotation.y = (p.r * Math.PI) / 2;
    }
  }

  // Botones Girar y Guardar cuando estás junto a un mueble.
  private update(dt: number): void {
    if ((this.scanTimer -= dt) > 0) return;
    this.scanTimer = 0.25;
    const pos = this.fun.ctx.player.pos;
    let best: Placed | null = null;
    let bd = 2.7;
    for (const p of this.placed) {
      const d = Math.hypot(p.x + 0.5 - pos.x, p.z + 0.5 - pos.z);
      if (d < bd && Math.abs(p.y - pos.y) < 1.6) {
        bd = d;
        best = p;
      }
    }
    this.target = best;
    // Si ya hay muchas acciones a la vez (David, Juncal, tiendas), los muebles esperan para no tapar la pantalla.
    const others = [...document.querySelectorAll('#context-actions > *')].filter((e) => e !== this.rotateBtn && e !== this.removeBtn && (e as HTMLElement).getBoundingClientRect().height > 0).length;
    const show = !!best && others <= 2 && !this.fun.isOpen && this.fun.deps.canPlay();
    this.rotateBtn.hidden = this.removeBtn.hidden = !show;
  }

  private render(b: HTMLElement): void {
    const h = document.createElement('h2');
    h.textContent = '🏠 Muebles para tu casa';
    const p = document.createElement('p');
    p.textContent = `Compra un mueble y pulsa «Poner»: aparece delante de ti. Junto a un mueble puedes girarlo o guardarlo. Tienes ${this.fun.ctx.inventory.count('coins')} 🪙.`;
    b.append(h, p);
    const row = document.createElement('div');
    row.className = 'fun-row';
    for (const item of FURNITURE) {
      // Los de estrella: al ganarlos tienes uno.
      if (item.star && owned(item, profile.unlocked) && !profile.counters[`fgot_${item.id}`]) {
        profile.counters[`fgot_${item.id}`] = 1;
        this.setStock(item.id, this.stock(item.id) + 1);
      }
      const n = this.stock(item.id);
      const card = document.createElement('div');
      card.className = `fun-card mini shop${item.star && !owned(item, profile.unlocked) ? ' off' : ''}`;
      const big = document.createElement('div');
      big.className = 'big';
      big.textContent = item.emoji;
      const name = document.createElement('b');
      name.textContent = item.name;
      const small = document.createElement('small');
      small.textContent = n ? `Tienes ${n}` : item.giant ? 'Se gana venciendo a un gigante' : item.fest ? 'Se gana en las fiestas' : item.id === 'furn_olympic_cup' ? 'Se gana en la Olimpiada' : item.star ? 'Se gana con estrellas' : `${item.price} 🪙`;
      card.append(big, name, small);
      if (n > 0) {
        const put = funButton('Poner', 'fun-go', () => this.place(item));
        put.dataset.furnPut = item.id;
        card.appendChild(put);
      }
      if (!item.star) {
        const buy = funButton(`Comprar ${item.price} 🪙`, 'fun-go alt', () => this.buy(item));
        buy.dataset.furnBuy = item.id;
        card.appendChild(buy);
      }
      row.appendChild(card);
    }
    b.appendChild(row);
  }
}

function clean(v: unknown): Placed | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.k !== 'string' || typeof o.i !== 'string' || !FURNITURE.some((f) => f.id === o.i)) return null;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.floor(x) : NaN);
  const x = n(o.x), y = n(o.y), z = n(o.z), r = n(o.r);
  if ([x, y, z].some((a) => Number.isNaN(a) || Math.abs(a) > 1024)) return null;
  return { k: o.k.slice(0, 24), i: o.i, x, y, z, r: Number.isNaN(r) ? 0 : ((r % 4) + 4) % 4 };
}
