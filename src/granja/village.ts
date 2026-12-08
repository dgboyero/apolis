import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { addContextButton } from '../ui/ContextActions';
import { EconomyPanel, economyButton, itemBadge, paragraph } from '../economy/EconomyPanel';
import { inventoryStacks, itemEmoji, itemName, takeFromInventory } from '../economy/Items';
import type { InventoryItem } from '../ui/Inventory';
import type { Family } from '../village/Family';
import { VILLAGE_ORIGIN_X, VILLAGE_ORIGIN_Z, VILLAGE_Y } from '../village/Village';
import { Block } from '../world/blocks';
import { splitQuality } from './items';

// Vecinos con los que se hace amistad: la familia y los tenderos.
type Friend = 'David' | 'Juncal' | 'Bruno' | 'Clara' | 'Mateo';
const FRIENDS: readonly Friend[] = ['David', 'Juncal', 'Bruno', 'Clara', 'Mateo'];
const LIKES: Record<Friend, string[]> = {
  David: ['fish_salmon', 'fish_trout', 'corn', 'truffle', 'iron_ingot', 'grilled_fish', 'fish_star'],
  Juncal: ['strawberry', 'sunflower', 'amethyst', 'blueberry', 'milk', 'crystal', 'wool'],
  Bruno: ['iron_ingot', 'copper_ingot', 'gold_ingot', Block.DiamondOre as unknown as string, 'crystal'],
  Clara: ['copper_ingot', 'wool', 'melon', 'pumpkin', 'amethyst'],
  Mateo: ['egg', 'milk', 'tomato', 'carrot', 'truffle', 'melon', 'fish_bream'],
};
// Premio al llegar a 2, 4, 6, 8 y 10 corazones.
const PRIZES: Record<Friend, Array<[InventoryItem, number, string]>> = {
  David: [['coins', 20, '20 monedas'], ['fishing_rod', 1, 'una caña de pescar'], ['iron_pickaxe', 1, 'su pico de hierro'], ['coins', 80, '80 monedas'], ['diamond_pickaxe', 1, '¡su pico de diamante!']],
  Juncal: [['bread', 3, 'pan casero'], [Block.Pot, 3, 'tres macetas'], [Block.Sprinkler, 2, 'dos aspersores'], ['seeds_melon', 6, 'semillas de melón'], ['diamond_armor', 1, '¡una armadura de diamante!']],
  Bruno: [['coins', 15, '15 monedas'], ['copper_ingot', 4, 'lingotes de cobre'], ['copper_armor', 1, 'una armadura de cobre'], ['iron_ingot', 6, 'lingotes de hierro'], ['iron_armor', 1, 'una armadura de hierro']],
  Clara: [['coins', 15, '15 monedas'], ['copper_can', 1, 'una regadera de cobre'], [Block.Furnace, 1, 'un horno'], [Block.Sprinkler, 2, 'dos aspersores'], ['copper_pickaxe', 1, 'un pico de cobre']],
  Mateo: [['seeds_strawberry', 5, 'semillas de fresa'], ['sheep', 1, 'una oveja'], ['seeds_pumpkin', 6, 'semillas de calabaza'], ['pig', 1, 'un cerdo'], ['coins', 100, '100 monedas']],
};

// Encargos del tablón: lo que se pide, cuánto, monedas de premio y quién lo pide.
const REQUESTS: ReadonlyArray<{ item: InventoryItem; amount: number; coins: number; who: Friend }> = [
  { item: 'pumpkin', amount: 5, coins: 90, who: 'Mateo' },
  { item: 'copper_ingot', amount: 3, coins: 50, who: 'Bruno' },
  { item: 'iron_ingot', amount: 2, coins: 60, who: 'Bruno' },
  { item: 'egg', amount: 4, coins: 30, who: 'Mateo' },
  { item: 'milk', amount: 2, coins: 30, who: 'Juncal' },
  { item: 'carrot', amount: 6, coins: 35, who: 'Mateo' },
  { item: 'strawberry', amount: 4, coins: 45, who: 'Juncal' },
  { item: 'tomato', amount: 5, coins: 40, who: 'Mateo' },
  { item: 'corn', amount: 5, coins: 45, who: 'David' },
  { item: 'melon', amount: 2, coins: 40, who: 'Clara' },
  { item: 'sunflower', amount: 3, coins: 30, who: 'Juncal' },
  { item: 'blueberry', amount: 5, coins: 45, who: 'Clara' },
  { item: 'wool', amount: 2, coins: 40, who: 'Clara' },
  { item: Block.CoalOre, amount: 8, coins: 25, who: 'Bruno' },
  { item: Block.LapisOre, amount: 2, coins: 35, who: 'Clara' },
  { item: Block.DiamondOre, amount: 1, coins: 70, who: 'Bruno' },
  { item: 'fish_carp', amount: 2, coins: 20, who: 'David' },
  { item: 'fish_salmon', amount: 1, coins: 30, who: 'David' },
  { item: 'crop', amount: 10, coins: 25, who: 'Mateo' },
  { item: 'gold_ingot', amount: 1, coins: 50, who: 'Bruno' },
];

// Sorpresas de las geodas, con su peso.
const GEODE_LOOT: ReadonlyArray<[InventoryItem, number, number]> = [
  ['amethyst', 1, 34], [Block.LapisOre, 2, 16], ['gold_ingot', 1, 12], ['coins', 15, 16],
  [Block.DiamondOre, 1, 9], ['iron_ingot', 2, 8], ['crystal', 1, 5],
];

interface VillageSave {
  board: number[];
  boardDay: number;
  points: Partial<Record<Friend, number>>;
  gifted: Partial<Record<Friend, number>>;
  prized: Partial<Record<Friend, number>>;
}

// Tablón de encargos, amistad con regalos y apertura de geodas en la aldea.
export class VillageLife {
  private readonly panel: EconomyPanel;
  private readonly boardBtn: HTMLButtonElement;
  private readonly giftBtn: HTMLButtonElement;
  private readonly geodeBtn: HTMLButtonElement;
  private readonly boardMesh = new THREE.Group();
  private board: number[] = [];
  private boardDay = 0;
  private points: Partial<Record<Friend, number>> = {};
  private gifted: Partial<Record<Friend, number>> = {};
  private prized: Partial<Record<Friend, number>> = {};
  private nearFriend: Friend | null = null;
  private view: 'board' | 'gift' | 'geode' | null = null;
  // Un solo tablón en la aldea con dos pestañas: encargos de la granja y retos de mates (src/learn/).
  private boardTab: 'tasks' | 'maths' | 'fest' = 'tasks';
  mathBoard: { label: () => string; ready: () => boolean; open: () => void } | null = null;
  // Pestaña de fiestas (src/festivals/): calendario y botón para jugar.
  festBoard: { render: (section: HTMLElement, close: () => void) => void } | null = null;
  private checkTimer = 0;
  delivered = 0;

  constructor(private readonly ctx: GameContext, private readonly family: Family, private readonly play: (s: 'coin' | 'gift' | 'levelup' | 'break') => void) {
    this.panel = new EconomyPanel(ctx.hud, 'apolis-village-life');
    this.boardBtn = this.ctxButton('📋 Tablón de la aldea', '#7c3aed', () => this.openBoard());
    this.boardBtn.id = 'btn-board';
    this.giftBtn = this.ctxButton('🎁 Regalar', '#db2777', () => this.openGift());
    this.giftBtn.id = 'btn-gift';
    this.geodeBtn = this.ctxButton('🪨 Abrir geoda', '#57534e', () => this.openGeode());
    this.geodeBtn.id = 'btn-geode';
    ctx.inventory.onChange(() => {
      if (this.panel.isOpen && this.view) queueMicrotask(() => this.render());
    });
    this.buildBoardMesh();
    ctx.scene.add(this.boardMesh);
    ctx.dayNight.onNewDay((day) => this.refreshBoard(day));
  }

  get isOpen(): boolean {
    return this.panel.isOpen;
  }

  hearts(friend: Friend): number {
    return Math.floor((this.points[friend] ?? 0) / 10);
  }

  private boardPos(): THREE.Vector3 {
    return new THREE.Vector3(VILLAGE_ORIGIN_X + 8.5, VILLAGE_Y, VILLAGE_ORIGIN_Z + 4.5);
  }

  private friendPos(f: Friend): THREE.Vector3 {
    if (f === 'David' || f === 'Juncal') return this.family.positionOf(f);
    const ox = VILLAGE_ORIGIN_X, oz = VILLAGE_ORIGIN_Z;
    const at = { Bruno: [12.5, 11.6], Clara: [16.5, 11.6], Mateo: [12.5, 15.6] }[f];
    return new THREE.Vector3(ox + at[0], VILLAGE_Y, oz + at[1]);
  }

  update(dt: number, blocked: boolean): void {
    this.boardMesh.position.copy(this.boardPos());
    if ((this.checkTimer -= dt) > 0) return;
    this.checkTimer = 0.25;
    if (this.board.length === 0) this.refreshBoard(this.ctx.dayNight.day);
    const p = this.ctx.player.pos;
    const show = (btn: HTMLButtonElement, on: boolean) => (btn.style.display = on && !blocked ? 'block' : 'none');
    show(this.boardBtn, this.boardPos().distanceTo(p) < 3.6);
    this.nearFriend = null;
    let best = 3.2;
    for (const f of FRIENDS) {
      const d = this.friendPos(f).distanceTo(p);
      if (d < best) {
        best = d;
        this.nearFriend = f;
      }
    }
    show(this.giftBtn, !!this.nearFriend);
    if (this.nearFriend) this.giftBtn.textContent = `🎁 Regalar a ${this.nearFriend} ${'❤'.repeat(Math.min(5, Math.ceil(this.hearts(this.nearFriend) / 2))) || '🤍'}`;
    const village = this.ctx.places.get('village');
    const geodes = this.ctx.inventory.count('geode');
    show(this.geodeBtn, geodes > 0 && !!village && Math.hypot(village.x - p.x, village.z - p.z) < 16);
    if (geodes > 0) this.geodeBtn.textContent = `🪨 Abrir geoda (${geodes})`;
  }

  // Tres encargos al día. Los cumplidos se cambian por otros nuevos cada mañana.
  private refreshBoard(day: number): void {
    if (this.boardDay === day && this.board.length === 3) return;
    this.boardDay = day;
    const keep = this.board.filter((i) => i >= 0 && Math.random() < 0.5);
    while (keep.length < 3) {
      const i = Math.floor(Math.random() * REQUESTS.length);
      if (!keep.includes(i)) keep.push(i);
    }
    this.board = keep.slice(0, 3);
  }

  // Cuenta también las cosechas de plata y oro.
  private countAll(item: InventoryItem): number {
    if (typeof item === 'number') return this.ctx.inventory.count(item);
    return inventoryStacks(this.ctx.inventory).reduce((s, st) => s + (typeof st.item === 'string' && splitQuality(st.item).base === item ? st.amount : 0), 0);
  }

  private takeAll(item: InventoryItem, amount: number): void {
    if (typeof item === 'number') {
      takeFromInventory(this.ctx.inventory, item, amount);
      return;
    }
    let left = amount;
    for (const id of [item, `${item}@2`, `${item}@3`]) {
      const n = Math.min(left, this.ctx.inventory.count(id));
      if (n > 0) takeFromInventory(this.ctx.inventory, id, n);
      left -= n;
    }
  }

  private openBoard(): void {
    this.view = 'board';
    this.panel.show('📋 Tablón de la aldea');
    this.render();
  }

  private openGift(): void {
    if (!this.nearFriend) return;
    this.view = 'gift';
    this.panel.show(`🎁 Regalo para ${this.nearFriend}`);
    this.render();
  }

  private openGeode(): void {
    this.view = 'geode';
    this.panel.show('🪨 Geodas');
    this.render();
  }

  private render(): void {
    if (!this.panel.isOpen) {
      this.view = null;
      return;
    }
    if (this.view === 'board') this.renderBoard();
    else if (this.view === 'gift') this.renderGift();
    else if (this.view === 'geode') this.renderGeode();
  }

  private boardTabs(section: HTMLElement): void {
    if (!this.mathBoard && !this.festBoard) return;
    const tabs = document.createElement('div');
    tabs.className = 'board-tabs';
    Object.assign(tabs.style, { display: 'flex', gap: '8px', marginBottom: '8px' });
    const list: Array<readonly ['tasks' | 'maths' | 'fest', string]> = [['tasks', '📦 Encargos']];
    if (this.mathBoard) list.push(['maths', '🧮 Mates']);
    if (this.festBoard) list.push(['fest', '🎪 Fiestas']);
    for (const [id, label] of list) {
      const b = economyButton(label, () => {
        this.boardTab = id;
        this.render();
      });
      b.dataset.boardTab = id;
      b.setAttribute('aria-pressed', String(this.boardTab === id));
      tabs.append(b);
    }
    section.append(tabs);
  }

  private renderMaths(): void {
    const section = document.createElement('section');
    this.boardTabs(section);
    const m = this.mathBoard!;
    section.append(paragraph('Los aldeanos necesitan ayuda con 3 cuentas. Si las haces, te pagan monedas y una gema.'));
    const btn = economyButton(m.label(), () => {
      this.panel.close();
      this.view = null;
      m.open();
    });
    btn.dataset.boardMaths = '';
    btn.disabled = !m.ready();
    section.append(btn);
    this.panel.replaceContent(section);
  }

  private renderBoard(): void {
    if (this.festBoard && this.boardTab === 'fest') {
      const section = document.createElement('section');
      this.boardTabs(section);
      this.festBoard.render(section, () => {
        this.panel.close();
        this.view = null;
      });
      this.panel.replaceContent(section);
      return;
    }
    if (this.mathBoard && this.boardTab === 'maths') {
      this.renderMaths();
      return;
    }
    const section = document.createElement('section');
    this.boardTabs(section);
    section.append(paragraph('Los vecinos necesitan cosas. ¡Ayúdales y te pagarán! Cada mañana hay encargos nuevos.'));
    this.board.forEach((index, slot) => {
      const row = document.createElement('div');
      row.className = 'apolis-economy-row';
      const details = document.createElement('div');
      if (index < 0) {
        details.append(paragraph('✅ ¡Hecho! Mañana habrá otro encargo.'));
        row.append(details);
        section.append(row);
        return;
      }
      const req = REQUESTS[index];
      const have = this.countAll(req.item);
      details.append(itemBadge(req.item, req.amount), paragraph(`${req.who} te da ${req.coins} 🪙 y ❤ amistad. Tienes ${have}.`));
      const btn = economyButton('Entregar', () => {
        if (this.countAll(req.item) < req.amount) return;
        this.takeAll(req.item, req.amount);
        this.ctx.inventory.add('coins', req.coins);
        this.board[slot] = -1;
        this.delivered += 1;
        this.addPoints(req.who, 15);
        this.play('coin');
        this.ctx.say(`¡Encargo hecho! ${req.who} te da ${req.coins} monedas`);
        this.render();
      });
      btn.dataset.focusKey = `req-${slot}`;
      btn.disabled = have < req.amount;
      row.append(details, btn);
      section.append(row);
    });
    const friends = document.createElement('p');
    friends.textContent = 'Amistad: ' + FRIENDS.map((f) => `${f} ${this.hearts(f)}❤`).join(' · ');
    section.append(friends);
    this.panel.replaceContent(section);
  }

  private renderGift(): void {
    const f = this.nearFriend;
    const section = document.createElement('section');
    if (!f) {
      this.panel.close();
      return;
    }
    const today = this.ctx.dayNight.day;
    section.append(paragraph(`${f} tiene ${this.hearts(f)} ❤ de 10. Un regalo al día. Si le gusta mucho, sube más.`));
    if (this.gifted[f] === today) {
      section.append(paragraph('Hoy ya le has regalado algo. ¡Vuelve mañana!'));
      this.panel.replaceContent(section);
      return;
    }
    const grid = document.createElement('div');
    grid.className = 'apolis-economy-grid';
    const skip = new Set(['coins', 'map', 'dragon_egg']);
    const stacks = inventoryStacks(this.ctx.inventory).filter(({ item }) => typeof item === 'number' || (!skip.has(item) && !item.endsWith('pickaxe') && !item.endsWith('armor') && !item.startsWith('armor')));
    for (const { item, amount } of stacks) {
      const btn = economyButton('', () => this.give(f, item));
      btn.classList.add('apolis-economy-card');
      btn.dataset.focusKey = `gift-${item}`;
      btn.append(itemBadge(item, amount));
      grid.append(btn);
    }
    section.append(stacks.length ? grid : paragraph('No tienes nada para regalar. ¡Cosecha, pesca o mina algo!'));
    this.panel.replaceContent(section);
  }

  private give(f: Friend, item: InventoryItem): void {
    if (!takeFromInventory(this.ctx.inventory, item, 1)) return;
    this.gifted[f] = this.ctx.dayNight.day;
    const base = typeof item === 'number' ? String(item) : splitQuality(item).base;
    const loved = LIKES[f].some((l) => String(l) === base);
    this.play('gift');
    this.addPoints(f, loved ? 25 : 10);
    const said = loved ? `¡Me encanta! ¡Gracias!` : '¡Gracias, qué detalle!';
    if (f === 'David' || f === 'Juncal') this.family.advise(said, f, true);
    else this.ctx.say(`${f}: ${said}`);
    this.render();
  }

  private addPoints(f: Friend, n: number): void {
    const before = this.hearts(f);
    this.points[f] = Math.min(100, (this.points[f] ?? 0) + n);
    const after = this.hearts(f);
    // Premio al llegar a 2, 4, 6, 8 y 10 corazones.
    const level = Math.floor(after / 2);
    if (after > before && level > (this.prized[f] ?? 0)) {
      this.prized[f] = level;
      const [item, amount, text] = PRIZES[f][level - 1];
      this.ctx.inventory.add(item, amount);
      this.play('levelup');
      setTimeout(() => this.ctx.say(`❤ ¡${f} y tú sois más amigos! Te regala ${text}`), 1600);
    }
  }

  private renderGeode(): void {
    const section = document.createElement('section');
    const n = this.ctx.inventory.count('geode');
    const rock = document.createElement('div');
    rock.textContent = '🪨';
    rock.style.cssText = 'font-size:72px;text-align:center;transition:transform .15s';
    section.append(paragraph(n > 0 ? `Tienes ${n} geodas. ¡Ábrelas a ver qué llevan!` : 'No te quedan geodas. Salen al picar minerales y piedra muy honda.'), rock);
    const btn = economyButton('🔨 Abrir', () => {
      if (!takeFromInventory(this.ctx.inventory, 'geode', 1)) return;
      btn.disabled = true;
      let hits = 0;
      const shake = setInterval(() => {
        rock.style.transform = `rotate(${hits % 2 ? 12 : -12}deg) scale(${1 + hits * 0.08})`;
        this.play('break');
        if (++hits < 4) return;
        clearInterval(shake);
        const [item, amount] = this.rollGeode();
        this.ctx.inventory.add(item, amount);
        rock.style.transform = '';
        rock.textContent = typeof item === 'number' ? '💎' : itemEmoji(item);
        this.play(item === 'crystal' || item === Block.DiamondOre ? 'levelup' : 'gift');
        const msg = paragraph(`¡Dentro había ${itemName(item)} ×${amount}!`);
        msg.style.cssText = 'font-weight:800;font-size:20px;text-align:center';
        section.append(msg);
        setTimeout(() => this.render(), 1500);
      }, 220);
    });
    btn.dataset.focusKey = 'geode-open';
    btn.style.minWidth = '160px';
    btn.disabled = n <= 0;
    section.append(btn);
    this.panel.replaceContent(section);
  }

  private rollGeode(): [InventoryItem, number] {
    let roll = Math.random() * GEODE_LOOT.reduce((s, [, , w]) => s + w, 0);
    for (const [item, amount, w] of GEODE_LOOT) if ((roll -= w) < 0) return [item, amount];
    return ['amethyst', 1];
  }

  private buildBoardMesh(): void {
    const wood = new THREE.MeshLambertMaterial({ color: 0x8d5524 });
    const paper = new THREE.MeshLambertMaterial({ color: 0xfff3c4 });
    const pin = new THREE.MeshLambertMaterial({ color: 0xe11d48 });
    const box = (m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m);
      mesh.position.set(x, y, z);
      this.boardMesh.add(mesh);
    };
    box(wood, -0.8, 0.9, 0, 0.14, 1.8, 0.14);
    box(wood, 0.8, 0.9, 0, 0.14, 1.8, 0.14);
    box(wood, 0, 1.45, 0, 1.9, 0.95, 0.1);
    for (const [x, y] of [[-0.5, 1.55], [0.05, 1.4], [0.55, 1.6]]) {
      box(paper, x, y, 0.07, 0.42, 0.5, 0.02);
      box(pin, x, y + 0.2, 0.09, 0.06, 0.06, 0.03);
    }
  }

  private ctxButton(label: string, color: string, action: () => void): HTMLButtonElement {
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
    addContextButton(this.ctx.hud, btn);
    return btn;
  }

  serialize(): VillageSave {
    return { board: this.board, boardDay: this.boardDay, points: this.points, gifted: this.gifted, prized: this.prized };
  }

  deserialize(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const d = raw as Partial<VillageSave>;
    if (Array.isArray(d.board)) this.board = d.board.filter((i) => Number.isInteger(i) && i < REQUESTS.length).slice(0, 3);
    if (typeof d.boardDay === 'number') this.boardDay = d.boardDay;
    const rec = (o: unknown) => {
      const out: Partial<Record<Friend, number>> = {};
      if (o && typeof o === 'object') for (const f of FRIENDS) {
        const v = (o as Record<string, unknown>)[f];
        if (typeof v === 'number' && Number.isFinite(v)) out[f] = v;
      }
      return out;
    };
    this.points = rec(d.points);
    this.gifted = rec(d.gifted);
    this.prized = rec(d.prized);
  }
}
