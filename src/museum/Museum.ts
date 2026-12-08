import * as THREE from 'three';
import type { Fun } from '../fun/Fun';
import type { GameMessage } from '../net/Net';
import { Block } from '../world/blocks';
import { Dim, dimAt } from '../world/gen/ChunkGen';
import { profile, saveProfile } from '../fun/FunState';
import { funButton, funSound, funToast, makeLabel, type Label } from '../fun/ui';
import { addContextButton } from '../ui/ContextActions';
import { findSite, type Avoid } from '../bosses/sites';
import { giantRecord } from '../bosses/record';
import { giantTrophyModel } from '../bosses/rewards';
import { GIANT_TEXTS } from '../bosses/texts';
import { GIANT_IDS, type GiantId } from '../bosses/types';
import { PIECES, FOSSIL_HINT, FOSSIL_WEIGHT, ROOM_INFO, type DonateRoom, type Piece, type RoomId } from './pieces';
import { PIECE_TEXTS, ROOM_INTROS, GUIDE_NAME, GUIDE_LINES } from './texts';

export interface MuseumDeps {
  fun: Fun;
  canPlay: () => boolean;
}

const ROOMS: RoomId[] = ['minerals', 'fossils', 'fish', 'trophies', 'stickers'];
const DIG_BLOCKS = new Set<Block>([Block.Stone, Block.Dirt, Block.Sand, Block.Gravel, Block.Sandstone]);
const FOSSIL_CHANCE = 1 / 35;
const ROOM_PRIZE = 100;
const STICKERS_GOAL = 25;
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

// Huecos de las vitrinas en coordenadas locales del edificio (x a lo ancho, z hacia dentro desde la puerta).
function slotOf(p: Piece): { lx: number; lz: number; y: number } {
  const i = PIECES.filter((q) => q.room === p.room).indexOf(p);
  if (p.room === 'minerals') return { lx: -10, lz: 2 + i, y: 1.5 };
  if (p.room === 'fossils') return { lx: -6 + i, lz: 12, y: 1.5 };
  return { lx: 10, lz: 2 + i, y: 1.4 + (i % 2) * 0.9 };
}
const TROPHY_SLOTS: Array<[number, number]> = [[-3, 5], [0, 5], [3, 5], [-3, 8], [0, 8], [3, 8]];

const emojiTex = new Map<string, THREE.CanvasTexture>();
function emojiSprite(emoji: string, size: number, faded = false): THREE.Sprite {
  const key = `${emoji}${faded ? '~' : ''}`;
  let tex = emojiTex.get(key);
  if (!tex) {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g = c.getContext('2d')!;
    g.font = '72px system-ui, "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (faded) g.globalAlpha = 0.35;
    g.fillStyle = '#fff';
    g.fillText(emoji, 48, 54);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    emojiTex.set(key, tex);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}

// Museo de la aldea: salas de minerales, fósiles, peces, pegatinas y trofeos de los gigantes.
// Donar rellena las vitrinas (se ven en el mundo y en la partida de todos) y la guía explica cada pieza.
export class Museum {
  private donated = new Set<string>();
  private origin = { x: 0, z: 0 };
  private B = { x: 0, z: 1 }; // hacia dentro del edificio
  private R = { x: 1, z: 0 }; // a lo ancho
  private y = 0;
  private built = false;
  private readonly group = new THREE.Group();
  private readonly cases = new THREE.Group();
  private readonly panel = document.createElement('div');
  private readonly tabs = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly openBtn: HTMLButtonElement;
  private readonly factBtn: HTMLButtonElement;
  private room: RoomId = 'minerals';
  private scan = 0;
  private near: { piece?: Piece; giant?: GiantId } | null = null;
  private fish: Array<{ s: THREE.Sprite; base: THREE.Vector3; ph: number }> = [];
  private guide: THREE.Group | null = null;
  private stickerPanel: { mesh: THREE.Mesh; tex: THREE.CanvasTexture; canvas: HTMLCanvasElement; count: number } | null = null;
  private labels: Label[] = [];
  private greeted = false;
  private time = 0;

  constructor(private readonly deps: MuseumDeps) {
    const fun = deps.fun;
    fun.ctx.scene.add(this.group);
    this.group.add(this.cases);
    this.panel.className = 'fun-panel mus-panel';
    this.panel.id = 'museum-panel';
    this.panel.hidden = true;
    this.tabs.className = 'fun-tabs';
    this.body.className = 'fun-body';
    this.panel.append(this.tabs, this.body);
    for (const t of ['pointerdown', 'touchstart'] as const) this.panel.addEventListener(t, (e) => e.stopPropagation());
    fun.ctx.hud.appendChild(this.panel);
    this.openBtn = funButton('🏛️ Museo', 'fun-ctx mus-ctx', () => this.open());
    this.openBtn.dataset.museum = 'open';
    this.openBtn.hidden = true;
    this.factBtn = funButton('📖 Ficha', 'fun-ctx mus-ctx fact', () => this.openNear());
    this.factBtn.dataset.museum = 'fact';
    this.factBtn.hidden = true;
    addContextButton(fun.ctx.hud, this.openBtn);
    addContextButton(fun.ctx.hud, this.factBtn);
    const st = document.createElement('style');
    st.textContent = `.fun-ctx.mus-ctx{background:#8d6e63}.fun-ctx.mus-ctx.fact{background:#00897b}
      .mus-fact{background:rgba(255,255,255,.1);border-radius:14px;padding:8px 12px;margin:6px 0}
      .mus-fact h3{margin:0 0 4px;font-size:20px}.mus-fact p{margin:3px 0}
      .fun-card.mus.off .big{filter:grayscale(1) brightness(.5)}`;
    document.head.appendChild(st);
    fun.worldHooks.add((d) => this.attach(d.museum));
    fun.worldSavers.add((out) => (out.museum = { d: [...this.donated] }));
    fun.incoming.add((id, m) => this.receive(id, m));
    fun.tickers.add((dt) => this.update(dt));
    giantRecord.listeners.add(() => this.buildTrophies());
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  private get ctx() {
    return this.deps.fun.ctx;
  }

  mapMarkers(): Array<{ x: number; z: number; icon: string; label: string; color: string }> {
    if (!this.built) return [];
    const d = this.toWorld(0, 7);
    return [{ x: d.x, z: d.z, icon: '🏛️', label: 'Museo', color: '#8d6e63' }];
  }

  // Para pruebas: dónde está la puerta y qué hay donado.
  debugInfo(): { door: { x: number; y: number; z: number } | null; donated: string[] } {
    if (!this.built) return { door: null, donated: [] };
    const d = this.toWorld(0, -3);
    return { door: { x: d.x, y: this.y, z: d.z }, donated: [...this.donated] };
  }

  // ---- Edificio (dentro de la base del mundo) ----
  private toWorld(lx: number, lz: number): { x: number; z: number } {
    return { x: this.origin.x + lx * this.R.x + lz * this.B.x + 0.5, z: this.origin.z + lx * this.R.z + lz * this.B.z + 0.5 };
  }

  private toLocal(x: number, z: number): { lx: number; lz: number } {
    const dx = x - this.origin.x - 0.5, dz = z - this.origin.z - 0.5;
    return { lx: dx * this.R.x + dz * this.R.z, lz: dx * this.B.x + dz * this.B.z };
  }

  private attach(raw: unknown): void {
    this.donated.clear();
    const d = raw && typeof raw === 'object' ? (raw as { d?: unknown }).d : null;
    if (Array.isArray(d)) for (const id of d) if (typeof id === 'string' && PIECES.some((p) => p.id === id)) this.donated.add(id);
    this.built = false;
    try {
      this.build();
      this.built = true;
    } catch {
      this.built = false;
    }
    this.refreshCases();
    this.buildTrophies();
  }

  private build(): void {
    const ctx = this.ctx;
    const world = ctx.world;
    const v = ctx.places.get('village') ?? new THREE.Vector3(128, 20, 128);
    const avoid: Avoid[] = [{ x: v.x, z: v.z, r: 12 }, { x: v.x + 14, z: v.z + 6, r: 9 }, { x: v.x - 10, z: v.z - 10, r: 6 }];
    const site = findSite(world, v.x, v.z, { radii: [29, 32, 35], size: 16, avoid, water: false, voidOk: false });
    const dx = v.x - site.x, dz = v.z - site.z;
    // B apunta hacia dentro, lejos de la aldea. La puerta mira a la aldea.
    this.B = Math.abs(dx) > Math.abs(dz) ? { x: -Math.sign(dx), z: 0 } : { x: 0, z: -Math.sign(dz) };
    this.R = { x: -this.B.z, z: this.B.x };
    this.origin = { x: site.x - 7 * this.B.x, z: site.z - 7 * this.B.z };
    this.y = site.y;
    const y = site.y;
    const put = (lx: number, yy: number, lz: number, b: Block) => {
      const x = this.origin.x + lx * this.R.x + lz * this.B.x;
      const z = this.origin.z + lx * this.R.z + lz * this.B.z;
      world.set(x, yy, z, b, false, 'system');
    };
    // Explanada.
    for (let lz = -4; lz <= 15; lz++) {
      for (let lx = -13; lx <= 13; lx++) {
        for (let yy = y - 4; yy < y; yy++) put(lx, yy, lz, yy === y - 1 ? (lz < 0 || Math.abs(lx) > 12 || lz > 14 ? Block.Grass : Block.Planks) : Block.Dirt);
        for (let yy = y; yy < y + 10; yy++) put(lx, yy, lz, Block.Air);
      }
    }
    // Muros, ventanas, techo y puerta.
    for (let lz = 0; lz <= 14; lz++) {
      for (let lx = -12; lx <= 12; lx++) {
        const wall = lz === 0 || lz === 14 || Math.abs(lx) === 12;
        if (wall) {
          for (let h = 0; h < 6; h++) {
            const door = lz === 0 && Math.abs(lx) <= 1 && h < 3;
            const win = h === 3 && ((lz % 3 === 1 && Math.abs(lx) === 12) || (lx % 3 === 0 && lz === 14));
            if (!door) put(lx, y + h, lz, win ? Block.Glass : Block.Sandstone);
          }
        }
        const sky = Math.abs(lx) <= 4 && lz >= 4 && lz <= 10 && (lx + lz) % 2 === 0;
        put(lx, y + 6, lz, sky ? Block.Glass : Block.CastleStone);
      }
    }
    // Pórtico con columnas.
    for (let lz = -3; lz <= -1; lz++) for (let lx = -8; lx <= 8; lx++) {
      put(lx, y - 1, lz, Block.CastleStone);
      put(lx, y + 6, lz, Block.CastleStone);
    }
    for (const lx of [-7, -4, 4, 7]) for (let h = 0; h < 6; h++) put(lx, y + h, -3, Block.CastleStone);
    for (let lx = -6; lx <= 6; lx++) put(lx, y + 7, -2, Math.abs(lx) <= 6 - 2 ? Block.CastleStone : Block.Sandstone);
    for (let lx = -3; lx <= 3; lx++) put(lx, y + 8, -2, Block.Gold);
    // Luces.
    for (const lz of [3, 8, 13]) {
      put(-11, y + 4, lz, Block.Torch);
      put(11, y + 4, lz, Block.Torch);
    }
    // Vitrinas de minerales y fósiles: peana y cristal.
    for (const p of PIECES) {
      if (p.room === 'fish') continue;
      const s = slotOf(p);
      put(s.lx, y, s.lz, Block.CastleStone);
      put(s.lx, y + 1, s.lz, Block.Glass);
    }
    // Acuario.
    for (let lz = 1; lz <= 13; lz++) {
      for (let h = 0; h < 3; h++) {
        put(9, y + h, lz, lz === 1 || lz === 13 ? Block.Sandstone : Block.Glass);
        put(10, y + h, lz, lz === 1 || lz === 13 ? Block.Sandstone : Block.Water);
        put(11, y + h, lz, lz === 1 || lz === 13 ? Block.Sandstone : Block.Water);
      }
      for (const lx of [9, 10, 11]) put(lx, y + 3, lz, Block.Glass);
    }
    // Peanas de los trofeos.
    for (const [lx, lz] of TROPHY_SLOTS) put(lx, y, lz, Block.Gold);
    this.decorate();
  }

  // Lo que no son bloques: carteles, guía y panel de pegatinas.
  private decorate(): void {
    this.labels.forEach((l) => {
      this.group.remove(l.sprite);
      l.dispose();
    });
    this.labels = [];
    const sign = (text: string, lx: number, h: number, lz: number) => {
      const l = makeLabel(320, 64, 3.2);
      l.draw(text, 'rgba(93,64,55,.9)');
      const w = this.toWorld(lx, lz);
      l.sprite.position.set(w.x, this.y + h, w.z);
      this.group.add(l.sprite);
      this.labels.push(l);
    };
    sign('🏛️ Museo de la aldea', 0, 8.2, -4);
    sign('🪨 Minerales', -10, 4.3, 7.5);
    sign('🦴 Fósiles', 0, 4.3, 12.5);
    sign('🐟 Peces', 9, 4.6, 7.5);
    sign('🏆 Trofeos', 0, 3.4, 6.5);
    sign('📒 Pegatinas', -7.5, 5.3, 1.3);
    // Guía: científica de bata blanca.
    if (this.guide) this.group.remove(this.guide);
    const g = new THREE.Group();
    const box = new THREE.BoxGeometry(1, 1, 1);
    const part = (c: number, x: number, y: number, z: number, w: number, h: number, d: number) => {
      const m = new THREE.Mesh(box, new THREE.MeshLambertMaterial({ color: c }));
      m.position.set(x, y, z);
      m.scale.set(w, h, d);
      g.add(m);
    };
    part(0x37474f, -0.15, 0.4, 0, 0.25, 0.8, 0.3);
    part(0x37474f, 0.15, 0.4, 0, 0.25, 0.8, 0.3);
    part(0xffffff, 0, 1.15, 0, 0.7, 0.75, 0.4);
    part(0xffffff, -0.45, 1.15, 0, 0.2, 0.7, 0.25);
    part(0xffffff, 0.45, 1.15, 0, 0.2, 0.7, 0.25);
    part(0xf1c27d, 0, 1.8, 0, 0.5, 0.5, 0.5);
    part(0x5d4037, 0, 2.08, -0.05, 0.55, 0.2, 0.55);
    part(0x263238, -0.12, 1.85, 0.26, 0.12, 0.08, 0.02);
    part(0x263238, 0.12, 1.85, 0.26, 0.12, 0.08, 0.02);
    const gw = this.toWorld(3, 2);
    g.position.set(gw.x, this.y, gw.z);
    g.rotation.y = Math.atan2(-this.B.x, -this.B.z);
    const name = makeLabel(256, 64, 2);
    name.draw(`🔬 ${GUIDE_NAME}`);
    name.sprite.position.set(0, 2.7, 0);
    g.add(name.sprite);
    this.labels.push(name);
    this.guide = g;
    this.group.add(g);
    // Panel de pegatinas en la pared de dentro, junto a la puerta.
    if (!this.stickerPanel) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 220;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(7, 3), new THREE.MeshBasicMaterial({ map: tex }));
      this.stickerPanel = { mesh, tex, canvas, count: -1 };
    }
    const sp = this.stickerPanel;
    const pw = this.toWorld(-7.5, 1.02);
    sp.mesh.position.set(pw.x - 0.5 * this.B.x, this.y + 3, pw.z - 0.5 * this.B.z);
    sp.mesh.lookAt(sp.mesh.position.x + this.B.x, sp.mesh.position.y, sp.mesh.position.z + this.B.z);
    this.group.add(sp.mesh);
    sp.count = -1;
  }

  private drawStickers(): void {
    const sp = this.stickerPanel;
    if (!sp) return;
    const n = this.deps.fun.album.count;
    if (n === sp.count) return;
    sp.count = n;
    const g = sp.canvas.getContext('2d')!;
    g.fillStyle = '#5d4037';
    g.fillRect(0, 0, 512, 220);
    g.fillStyle = '#fff8e1';
    g.fillRect(8, 8, 496, 204);
    g.fillStyle = '#5d4037';
    g.font = 'bold 26px system-ui';
    g.textAlign = 'center';
    g.fillText(`📒 ${n} pegatinas`, 256, 40);
    // Cada pegatina con su dibujo del álbum (antes salían estrellas). Caben 36: 3 filas de 12.
    g.font = '30px "Noto Color Emoji", "Segoe UI Emoji", "Apple Color Emoji", system-ui';
    g.textBaseline = 'middle';
    const have = this.deps.fun.album.owned();
    have.slice(0, 36).forEach((s, i) => g.fillText(s.emoji, 40 + (i % 12) * 39, 84 + Math.floor(i / 12) * 44));
    if (have.length > 36) {
      g.font = 'bold 20px system-ui';
      g.fillText(`y ${have.length - 36} más en 🎉 Álbum`, 256, 205);
    }
    g.textBaseline = 'alphabetic';
    sp.tex.needsUpdate = true;
  }

  // Contenido de las vitrinas: lo donado se ve, lo que falta sale como «?».
  private refreshCases(): void {
    for (const c of [...this.cases.children]) {
      this.cases.remove(c);
      ((c as THREE.Sprite).material as THREE.Material).dispose();
    }
    this.fish = [];
    if (!this.built) return;
    for (const p of PIECES) {
      const s = slotOf(p);
      const w = this.toWorld(s.lx, s.lz);
      const has = this.donated.has(p.id);
      const sp = emojiSprite(has ? p.emoji : '❔', p.room === 'fish' ? 0.9 : 0.75, !has);
      sp.position.set(w.x, this.y + s.y, w.z);
      this.cases.add(sp);
      if (p.room === 'fish' && has) this.fish.push({ s: sp, base: sp.position.clone(), ph: Math.random() * 6 });
    }
  }

  private trophyGroup: THREE.Group | null = null;
  private buildTrophies(): void {
    if (this.trophyGroup) {
      this.group.remove(this.trophyGroup);
      this.trophyGroup.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) (m.material as THREE.Material).dispose();
      });
    }
    this.trophyGroup = null;
    if (!this.built) return;
    const all = new THREE.Group();
    const box = new THREE.BoxGeometry(1, 1, 1);
    GIANT_IDS.forEach((id, i) => {
      const [lx, lz] = TROPHY_SLOTS[i];
      const beaten = giantRecord.ever.has(id);
      const g = new THREE.Group();
      giantTrophyModel(`trophy_giant_${id}`, (color, x, y, z, w, h, d, glow) => {
        const c = beaten ? color : 0x777777;
        const m = new THREE.Mesh(box, glow && beaten ? new THREE.MeshBasicMaterial({ color: c }) : new THREE.MeshLambertMaterial({ color: c }));
        m.position.set(x, y + h / 2, z);
        m.scale.set(w, h, d);
        g.add(m);
      });
      g.scale.setScalar(2.2);
      const w = this.toWorld(lx, lz);
      g.position.set(w.x, this.y + 1, w.z);
      g.rotation.y = Math.atan2(this.B.x, this.B.z);
      all.add(g);
    });
    this.trophyGroup = all;
    this.group.add(all);
  }

  // ---- Fósiles al cavar ----
  onDig(x: number, y: number, z: number, b: Block): void {
    if (!DIG_BLOCKS.has(b) || Math.random() > FOSSIL_CHANCE) return;
    if (y >= this.ctx.world.sample(x, z).h - 2) return;
    const fossils = PIECES.filter((p) => p.room === 'fossils');
    // Más fácil que salga uno que aún no está en el museo.
    const missing = fossils.filter((p) => !this.donated.has(p.id) && this.ctx.inventory.count(p.items[0]) === 0);
    const pool = missing.length && Math.random() < 0.7 ? missing : fossils;
    let r = Math.random() * pool.reduce((s, p) => s + (FOSSIL_WEIGHT[p.id] ?? 5), 0);
    let found = pool[0];
    for (const p of pool) {
      r -= FOSSIL_WEIGHT[p.id] ?? 5;
      if (r <= 0) {
        found = p;
        break;
      }
    }
    this.ctx.inventory.add(found.items[0], 1);
    funSound('star');
    funToast(found.emoji, `¡Un fósil! ${PIECE_TEXTS[found.id]?.name ?? ''}. Llévalo al museo de la aldea`);
    this.deps.fun.event('fossil');
  }

  // ---- Donar ----
  private haveItem(p: Piece): Block | string | null {
    for (const it of p.items) if (this.ctx.inventory.count(it) > 0) return it;
    return null;
  }

  private donate(p: Piece, quiet = false): boolean {
    const it = this.haveItem(p);
    if (!it || this.donated.has(p.id)) return false;
    this.ctx.inventory.remove(it, 1);
    this.addDonation(p.id);
    const net = this.deps.fun.deps.net;
    if (net.isGuest) this.deps.fun.sendEvent({ t: 'funx', mus: 'don', id: p.id });
    else if (net.isHost) this.deps.fun.sendEvent({ t: 'funx', mus: 'set', d: [...this.donated] });
    this.ctx.inventory.add('coins', 5);
    this.deps.fun.event('museumDonate');
    if (!quiet) {
      funSound('prize');
      funToast(p.emoji, `${pick(GUIDE_LINES.thanks)} +5 🪙`);
    }
    this.checkRooms();
    return true;
  }

  private addDonation(id: string): void {
    if (this.donated.has(id)) return;
    this.donated.add(id);
    this.refreshCases();
  }

  private receive(_id: string, m: GameMessage): void {
    if (typeof m.mus !== 'string') return;
    const net = this.deps.fun.deps.net;
    if (m.mus === 'don' && typeof m.id === 'string' && PIECES.some((p) => p.id === m.id)) {
      this.addDonation(m.id);
      if (net.isHost) this.deps.fun.sendEvent({ t: 'funx', mus: 'set', d: [...this.donated] });
    } else if (m.mus === 'set' && Array.isArray(m.d)) {
      for (const id of m.d) if (typeof id === 'string' && PIECES.some((p) => p.id === id)) this.addDonation(id);
    }
    if (this.isOpen) this.render();
  }

  private roomProgress(room: RoomId): { have: number; total: number } {
    if (room === 'trophies') return { have: giantRecord.ever.size, total: GIANT_IDS.length };
    if (room === 'stickers') return { have: Math.min(STICKERS_GOAL, this.deps.fun.album.count), total: STICKERS_GOAL };
    const list = PIECES.filter((p) => p.room === room);
    return { have: list.filter((p) => this.donated.has(p.id)).length, total: list.length };
  }

  // Premio por sala completa: una vez por jugador.
  private checkRooms(): void {
    for (const room of ROOMS) {
      const pr = this.roomProgress(room);
      const key = `mus_room_${room}`;
      if (pr.have < pr.total || profile.counters[key]) continue;
      profile.counters[key] = 1;
      saveProfile();
      this.ctx.inventory.add('coins', ROOM_PRIZE);
      funSound('prize');
      funToast('🥇', `${pick(GUIDE_LINES.complete)} Sala de ${ROOM_INFO[room].name.toLowerCase()}: +${ROOM_PRIZE} 🪙`);
      this.deps.fun.event('museumRoom');
    }
  }

  // ---- Interfaz ----
  open(room?: RoomId, focus?: string): void {
    if (room) this.room = room;
    if (document.pointerLockElement) document.exitPointerLock();
    this.panel.hidden = false;
    document.body.classList.add('fun-open');
    this.render(focus);
  }

  close(): void {
    this.panel.hidden = true;
    document.body.classList.remove('fun-open');
  }

  private openNear(): void {
    const n = this.near;
    if (!n) return;
    if (n.giant) this.open('trophies', n.giant);
    else if (n.piece) this.open(n.piece.room, n.piece.id);
  }

  private render(focus?: string): void {
    this.checkRooms();
    this.tabs.innerHTML = '';
    for (const room of ROOMS) {
      const info = ROOM_INFO[room];
      const pr = this.roomProgress(room);
      const b = funButton('', room === this.room ? 'sel' : '', () => {
        this.room = room;
        this.render();
      });
      b.dataset.musRoom = room;
      const icon = document.createElement('b');
      icon.textContent = info.emoji;
      b.append(icon, `${info.name} ${pr.have}/${pr.total}`);
      this.tabs.appendChild(b);
    }
    const close = funButton('✖', 'fun-close', () => this.close());
    close.dataset.musClose = '';
    close.setAttribute('aria-label', 'Cerrar');
    this.tabs.appendChild(close);
    const b = this.body;
    b.innerHTML = '';
    b.scrollTop = 0;
    const info = ROOM_INFO[this.room];
    const pr = this.roomProgress(this.room);
    const h = document.createElement('h2');
    h.textContent = `${info.emoji} Sala de ${info.name.toLowerCase()}: ${pr.have} de ${pr.total}`;
    const intro = document.createElement('p');
    intro.textContent = `🔬 ${GUIDE_NAME}: ${ROOM_INTROS[this.room]}`;
    b.append(h, intro);
    const fact = document.createElement('div');
    fact.className = 'mus-fact';
    fact.hidden = true;
    b.appendChild(fact);
    const showFact = (title: string, what: string, fun: string) => {
      fact.hidden = false;
      fact.innerHTML = '';
      const t = document.createElement('h3');
      t.textContent = title;
      const p1 = document.createElement('p');
      p1.textContent = `🔎 ${what}`;
      const p2 = document.createElement('p');
      p2.textContent = `💡 ¡Qué curioso! ${fun}`;
      fact.append(t, p1, p2);
      fact.scrollIntoView?.({ block: 'nearest' });
    };
    const row = document.createElement('div');
    row.className = 'fun-row';
    if (this.room === 'trophies') {
      for (const id of GIANT_IDS) {
        const t = GIANT_TEXTS[id];
        const has = giantRecord.ever.has(id);
        const card = this.card(has ? t.emoji : '❔', has ? t.name : 'Gigante sin vencer', has ? t.where : t.where, has);
        const btn = funButton('📖 Ficha', 'fun-go alt', () => showFact(`${t.emoji} ${t.name}`, t.where, t.hint));
        card.appendChild(btn);
        row.appendChild(card);
        if (focus === id) showFact(`${t.emoji} ${t.name}`, t.where, t.hint);
      }
      b.appendChild(row);
      return;
    }
    if (this.room === 'stickers') {
      const p = document.createElement('p');
      p.textContent = `Tienes ${this.deps.fun.album.count} pegatinas. Con ${STICKERS_GOAL} la sala queda completa y te llevas ${ROOM_PRIZE} 🪙. Están en el panel junto a la puerta y en 🎉 Álbum.`;
      const go = funButton('📒 Ver mi álbum', 'fun-go', () => {
        this.close();
        this.deps.fun.open('album');
      });
      b.append(p, go);
      return;
    }
    const pieces = PIECES.filter((p) => p.room === (this.room as DonateRoom));
    const news = pieces.filter((p) => !this.donated.has(p.id) && this.haveItem(p));
    if (news.length) {
      const all = funButton(`🎁 Donar todo lo nuevo (${news.length})`, 'fun-go', () => {
        for (const p of news) this.donate(p, true);
        funSound('prize');
        funToast('🏛️', `${pick(GUIDE_LINES.thanks)} +${news.length * 5} 🪙`);
        this.render();
      });
      all.dataset.musDonateAll = '';
      b.appendChild(all);
    } else if (pr.have < pr.total) {
      const p = document.createElement('p');
      p.textContent = `🔬 ${pick(GUIDE_LINES.nothing)}`;
      b.appendChild(p);
    }
    for (const p of pieces) {
      const t = PIECE_TEXTS[p.id];
      const has = this.donated.has(p.id);
      const card = this.card(has ? p.emoji : '❔', has ? t.name : '???', has ? '' : (p.room === 'fossils' ? FOSSIL_HINT : p.hint), has);
      if (has) {
        const btn = funButton('📖 Ficha', 'fun-go alt', () => showFact(`${p.emoji} ${t.name}`, t.what, t.fun));
        btn.dataset.musFact = p.id;
        card.appendChild(btn);
      } else if (this.haveItem(p)) {
        const btn = funButton('🎁 Donar', 'fun-go', () => {
          this.donate(p);
          this.render(p.id);
        });
        btn.dataset.musDonate = p.id;
        card.appendChild(btn);
      }
      row.appendChild(card);
      if (focus === p.id && has) showFact(`${p.emoji} ${t.name}`, t.what, t.fun);
    }
    b.appendChild(row);
  }

  private card(emoji: string, name: string, small: string, has: boolean): HTMLDivElement {
    const card = document.createElement('div');
    card.className = `fun-card mini shop mus${has ? '' : ' off'}`;
    const big = document.createElement('div');
    big.className = 'big';
    big.textContent = emoji;
    const n = document.createElement('b');
    n.textContent = name;
    card.append(big, n);
    if (small) {
      const s = document.createElement('small');
      s.textContent = small;
      card.appendChild(s);
    }
    return card;
  }

  private update(dt: number): void {
    if (!this.built) return;
    this.time += dt;
    for (const f of this.fish) {
      const t = this.time * 0.6 + f.ph;
      f.s.position.set(f.base.x + Math.sin(t) * 0.35 * Math.abs(this.R.x || 0.3), f.base.y + Math.sin(t * 1.7) * 0.15, f.base.z + Math.sin(t) * 0.35 * Math.abs(this.R.z || 0.3));
    }
    if ((this.scan -= dt) > 0) return;
    this.scan = 0.25;
    const p = this.ctx.player.pos;
    const main = dimAt(p.x) === Dim.Main;
    const l = this.toLocal(p.x, p.z);
    const inside = main && l.lx > -12.5 && l.lx < 12.5 && l.lz > -4.5 && l.lz < 14.5 && Math.abs(p.y - this.y) < 6;
    const canPlay = this.deps.canPlay() && !this.isOpen;
    this.openBtn.hidden = !(inside && canPlay);
    this.near = null;
    if (inside) {
      if (!this.greeted) {
        this.greeted = true;
        this.ctx.say(`🔬 ${GUIDE_NAME}: ${pick(GUIDE_LINES.hello)}`);
      }
      this.drawStickers();
      let best = 2.2;
      for (const piece of PIECES) {
        if (!this.donated.has(piece.id)) continue;
        const s = slotOf(piece);
        const d = Math.hypot(s.lx - l.lx, s.lz - l.lz);
        if (d < best) {
          best = d;
          this.near = { piece };
        }
      }
      GIANT_IDS.forEach((id, i) => {
        if (!giantRecord.ever.has(id)) return;
        const d = Math.hypot(TROPHY_SLOTS[i][0] - l.lx, TROPHY_SLOTS[i][1] - l.lz);
        if (d < best) {
          best = d;
          this.near = { giant: id };
        }
      });
    } else if (Math.hypot(l.lx, l.lz - 7) > 30) {
      this.greeted = false;
    }
    this.factBtn.hidden = !(this.near && canPlay);
  }
}
