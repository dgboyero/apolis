import * as THREE from 'three';
import type { Fun } from './Fun';
import { profile, saveProfile } from './FunState';
import { CAPES, HATS, SHIRTS, owned, type CatalogItem } from './catalog';
import { buildCape, buildHat, buildShirt, shirtColor } from './Dress';
import { funButton, funSound } from './ui';

// Ropa: gorros, capas y camiseta. Los demás jugadores te ven con ella (va en el mensaje 'fun').
type Slot = 'hat' | 'cape' | 'shirt';

interface Worn {
  key: string;
  group: THREE.Group;
}

export class Wardrobe {
  private readonly worn = new Map<string, Worn>();

  constructor(private readonly fun: Fun) {
    fun.addTab({ id: 'look', icon: '👕', label: 'Ropa', render: (b) => this.render(b) });
    this.publish();
    fun.incoming.add((id, message) => {
      if (Array.isArray(message.look)) this.dressRemote(id, message.look);
    });
    // Si un jugador se va, su muñeco desaparece y se olvida su ropa.
    fun.tickers.add(() => {
      for (const [id, w] of this.worn) if (!w.group.parent?.parent) this.worn.delete(id);
    });
  }

  private publish(): void {
    const l = profile.look;
    this.fun.outgoing.look = [l.color, l.hat, l.cape];
  }

  private dressRemote(id: string, look: unknown[]): void {
    const group = this.fun.deps.remotePlayers.avatarGroup(id);
    if (!group) return;
    const color = typeof look[0] === 'number' ? Math.max(0, Math.min(SHIRTS.length - 1, Math.floor(look[0]))) : 0;
    const hat = typeof look[1] === 'string' && HATS.some((h) => h.id === look[1]) ? look[1] : 'none';
    const cape = typeof look[2] === 'string' && CAPES.some((c) => c.id === look[2]) ? look[2] : 'none';
    const key = `${color}|${hat}|${cape}`;
    const old = this.worn.get(id);
    if (old && old.key === key && old.group.parent === group) return;
    if (old) old.group.parent?.remove(old.group);
    const dress = new THREE.Group();
    dress.name = 'fun-dress';
    dress.add(buildShirt(color), buildHat(hat), buildCape(cape));
    group.add(dress);
    this.worn.set(id, { key, group: dress });
  }

  private wear(slot: Slot, item: CatalogItem): void {
    if (slot === 'hat') profile.look.hat = item.id;
    else if (slot === 'cape') profile.look.cape = item.id;
    else profile.look.color = SHIRTS.indexOf(item);
    saveProfile();
    this.publish();
    funSound('pet');
    this.fun.event('look');
    this.fun.render();
  }

  private buy(slot: Slot, item: CatalogItem): void {
    const inv = this.fun.ctx.inventory;
    if (inv.count('coins') < item.price) {
      this.fun.ctx.say(`Te faltan ${item.price - inv.count('coins')} 🪙 para ${item.name}`);
      return;
    }
    inv.remove('coins', item.price);
    profile.unlocked.push(item.id);
    saveProfile();
    funSound('prize');
    this.fun.event('buyFun');
    this.wear(slot, item);
  }

  private isWorn(slot: Slot, item: CatalogItem): boolean {
    if (slot === 'hat') return profile.look.hat === item.id;
    if (slot === 'cape') return profile.look.cape === item.id;
    return SHIRTS[profile.look.color] === item;
  }

  private render(b: HTMLElement): void {
    const top = document.createElement('div');
    top.className = 'fun-look-top';
    const canvas = document.createElement('canvas');
    canvas.className = 'fun-look-preview';
    canvas.width = 120;
    canvas.height = 150;
    drawPreview(canvas, profile.look.color, profile.look.hat, profile.look.cape);
    const txt = document.createElement('div');
    const h = document.createElement('h2');
    h.textContent = '👕 Mi ropa';
    const p = document.createElement('p');
    p.textContent = `Tus amigos te ven así cuando jugáis juntos. Tienes ${this.fun.ctx.inventory.count('coins')} 🪙. Lo que lleva ⭐ se gana con estrellas.`;
    txt.append(h, p);
    top.append(canvas, txt);
    b.appendChild(top);
    const section = (title: string, slot: Slot, items: CatalogItem[]) => {
      const t = document.createElement('h3');
      t.className = 'fun-sub';
      t.textContent = title;
      const row = document.createElement('div');
      row.className = 'fun-row';
      for (const item of items) {
        const have = owned(item, profile.unlocked);
        const on = this.isWorn(slot, item);
        const card = document.createElement('div');
        card.className = `fun-card mini shop${on ? ' sel' : ''}${!have && item.star ? ' off' : ''}`;
        const big = document.createElement('div');
        big.className = 'big';
        big.textContent = item.emoji;
        if (slot === 'shirt' && item.color !== undefined) big.style.color = `#${item.color.toString(16).padStart(6, '0')}`;
        const name = document.createElement('b');
        name.textContent = item.name;
        card.append(big, name);
        let btn: HTMLButtonElement;
        if (on) {
          btn = funButton('Puesto', 'fun-go', () => {});
          btn.disabled = true;
        } else if (have) {
          btn = funButton('Ponerme', 'fun-go', () => this.wear(slot, item));
        } else if (item.giant) {
          btn = funButton('👹 Gigante', 'fun-go', () => {});
          btn.disabled = true;
        } else if (item.star) {
          btn = funButton('⭐ Estrellas', 'fun-go', () => this.fun.open('stars'));
          btn.classList.add('alt');
        } else {
          btn = funButton(`${item.price} 🪙`, 'fun-go buy', () => this.buy(slot, item));
        }
        btn.dataset.look = `${slot}:${item.id}`;
        card.appendChild(btn);
        row.appendChild(card);
      }
      b.append(t, row);
    };
    section('Gorros', 'hat', HATS);
    section('Capas', 'cape', CAPES);
    section('Camiseta', 'shirt', SHIRTS);
  }
}

// Dibujo de frente del muñeco con su ropa (sin 3D, para que sea ligero).
function drawPreview(canvas: HTMLCanvasElement, color: number, hat: string, cape: string): void {
  const c = canvas.getContext('2d')!;
  const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  c.clearRect(0, 0, canvas.width, canvas.height);
  const capeItem = CAPES.find((x) => x.id === cape);
  if (capeItem?.color !== undefined && cape !== 'none') {
    c.fillStyle = hex(capeItem.color);
    c.fillRect(26, 58, 68, 70);
  }
  c.fillStyle = '#f1c27d';
  c.fillRect(36, 18, 48, 44); // cabeza
  c.fillStyle = '#182338';
  c.fillRect(46, 36, 7, 7);
  c.fillRect(67, 36, 7, 7);
  c.fillStyle = hex(shirtColor(color));
  c.fillRect(32, 62, 56, 52); // camiseta
  c.fillStyle = '#3b4a6b';
  c.fillRect(36, 114, 22, 32);
  c.fillRect(62, 114, 22, 32);
  const h = HATS.find((x) => x.id === hat);
  if (h && hat !== 'none') {
    c.font = '34px system-ui';
    c.textAlign = 'center';
    c.fillText(h.emoji, 60, 20);
  }
}
