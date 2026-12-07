import * as THREE from 'three';
import { bindTap } from '../economy/EconomyPanel';
import type { GameContext } from '../game/GameContext';
import { addContextButton } from '../ui/ContextActions';
import type { InventoryItem } from '../ui/Inventory';
import { Block } from '../world/blocks';
import { SIZE_X, SIZE_Z } from '../world/World';
import { CROPS, CROP_TYPES } from './Crops';
import { familyEvent } from '../village/Family';
import { extraSellables } from '../granja/sell';

interface SellEntry {
  item: InventoryItem;
  name: string;
  emoji: string;
  price: number;
}

interface SerializedBin {
  pendingCoins: number;
  pos: [number, number, number];
}

const SELLABLES: readonly SellEntry[] = [
  ...CROP_TYPES.map((type) => ({
    item: CROPS[type].harvestItem,
    name: CROPS[type].name,
    emoji: CROPS[type].emoji,
    price: CROPS[type].sellPrice,
  })),
  { item: 'egg', name: 'Huevo', emoji: '🥚', price: 5 },
  { item: 'milk', name: 'Leche', emoji: '🥛', price: 10 },
  { item: Block.CoalOre, name: 'Carbón', emoji: '🪨', price: 3 },
  { item: Block.CopperOre, name: 'Cobre', emoji: '🟠', price: 5 },
  { item: Block.IronOre, name: 'Hierro', emoji: '⚪', price: 8 },
  { item: Block.LapisOre, name: 'Lapislázuli', emoji: '🔵', price: 10 },
  { item: Block.RedOre, name: 'Piedra roja', emoji: '🔴', price: 12 },
  { item: Block.GoldOre, name: 'Oro', emoji: '🟡', price: 15 },
  { item: Block.DiamondOre, name: 'Diamante', emoji: '💎', price: 40 },
  ...extraSellables(CROP_TYPES.map((t) => CROPS[t])),
];

const CUBE = new THREE.BoxGeometry(1, 1, 1);
const MAT_BODY = new THREE.MeshLambertMaterial({ color: 0x9c6644 });
const MAT_TRIM = new THREE.MeshLambertMaterial({ color: 0x582f0e });
const MAT_GOLD = new THREE.MeshLambertMaterial({ color: 0xffd166 });

// Caja de venta junto al corral para vender cosechas, productos animales y minerales.
export class ShippingBin {
  readonly group = new THREE.Group();
  readonly position = new THREE.Vector3();
  private readonly coinEmblem: THREE.Mesh;
  private pendingCoins = 0;
  private panelOpen = false;
  private elapsed = 0;
  private readonly openBtn: HTMLButtonElement;
  private readonly panel: HTMLDivElement;
  private readonly summaryEl: HTMLParagraphElement;
  private readonly listEl: HTMLDivElement;

  get isOpen(): boolean {
    return this.panelOpen;
  }

  constructor(private readonly ctx: GameContext) {
    this.position.copy(this.findBinPosition());
    this.coinEmblem = this.buildMesh();
    this.group.position.copy(this.position);
    ctx.scene.add(this.group);
    ctx.places.set('shipping_bin', this.position.clone());

    this.openBtn = this.buildOpenButton();
    const ui = this.buildPanel();
    this.panel = ui.panel;
    this.summaryEl = ui.summaryEl;
    this.listEl = ui.listEl;

    addContextButton(ctx.hud, this.openBtn);
    ctx.hud.append(this.panel);
    ctx.inventory.onChange(() => {
      if (this.panelOpen) this.renderList();
    });
  }

  update(dt: number): void {
    this.elapsed += dt;
    this.coinEmblem.rotation.y = Math.sin(this.elapsed * 2) * 0.25;

    const p = this.ctx.player.pos;
    const dx = p.x - this.position.x;
    const dy = p.y - this.position.y;
    const dz = p.z - this.position.z;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (this.panelOpen && distSq > 5.5 * 5.5) this.setPanelOpen(false);
    this.openBtn.style.display = !this.panelOpen && distSq <= 3.8 * 3.8 ? 'block' : 'none';
  }

  onNewDay(): void {
    if (this.pendingCoins <= 0) return;
    const earned = this.pendingCoins;
    this.pendingCoins = 0;
    this.ctx.inventory.add('coins', earned);
    this.ctx.say(`¡Has ganado ${earned} monedas con tu granja!`);
    if (this.panelOpen) this.renderList();
  }

  serialize(): SerializedBin {
    return {
      pendingCoins: this.pendingCoins,
      pos: [this.position.x, this.position.y, this.position.z],
    };
  }

  deserialize(data: unknown): void {
    if (!data || typeof data !== 'object') return;
    const raw = data as Partial<SerializedBin>;

    if (typeof raw.pendingCoins === 'number' && Number.isFinite(raw.pendingCoins)) {
      this.pendingCoins = Math.max(0, Math.floor(raw.pendingCoins));
    }
    if (Array.isArray(raw.pos) && raw.pos.length === 3 && raw.pos.every(Number.isFinite)) {
      this.position.set(raw.pos[0], raw.pos[1], raw.pos[2]);
      this.group.position.copy(this.position);
      this.ctx.places.set('shipping_bin', this.position.clone());
    }
    if (this.panelOpen) this.renderList();
  }

  private findBinPosition(): THREE.Vector3 {
    const corral = this.ctx.places.get('farm_corral') ?? this.ctx.places.get('village');
    const baseX = corral ? Math.floor(corral.x) : Math.floor(SIZE_X / 2);
    const baseZ = corral ? Math.floor(corral.z) : Math.floor(SIZE_Z / 2);
    const bx = Math.max(4, Math.min(SIZE_X - 5, baseX - 7));
    const bz = Math.max(4, Math.min(SIZE_Z - 5, baseZ + 2));
    const by = this.ctx.world.surfaceHeight(bx, bz);
    return new THREE.Vector3(bx + 0.5, by, bz + 0.5);
  }

  private buildMesh(): THREE.Mesh {
    const body = new THREE.Mesh(CUBE, MAT_BODY);
    body.position.set(0, 0.45, 0);
    body.scale.set(1.2, 0.9, 0.9);
    this.group.add(body);

    const lid = new THREE.Mesh(CUBE, MAT_TRIM);
    lid.position.set(0, 0.96, 0);
    lid.scale.set(1.3, 0.16, 1.0);
    this.group.add(lid);

    const band = new THREE.Mesh(CUBE, MAT_TRIM);
    band.position.set(0, 0.45, 0);
    band.scale.set(1.26, 0.14, 0.96);
    this.group.add(band);

    const coin = new THREE.Mesh(CUBE, MAT_GOLD);
    coin.position.set(0, 0.55, 0.49);
    coin.scale.set(0.28, 0.28, 0.08);
    this.group.add(coin);
    return coin;
  }

  private buildOpenButton(): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '📦 Vender';
    Object.assign(btn.style, {
      position: 'absolute',
      bottom: '156px',
      left: '50%',
      transform: 'translateX(-50%)',
      display: 'none',
      minWidth: '156px',
      minHeight: '56px',
      padding: '0 20px',
      borderRadius: '14px',
      border: '2px solid #fff',
      background: '#d97706',
      color: '#fff',
      fontSize: '18px',
      fontWeight: '700',
      pointerEvents: 'auto',
      cursor: 'pointer',
      zIndex: '12',
    });

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setPanelOpen(true);
    });

    return btn;
  }

  private buildPanel(): {
    panel: HTMLDivElement;
    summaryEl: HTMLParagraphElement;
    listEl: HTMLDivElement;
  } {
    const panel = document.createElement('div');
    Object.assign(panel.style, {
      position: 'fixed',
      inset: '16px',
      margin: 'auto',
      maxWidth: '460px',
      maxHeight: '82vh',
      display: 'none',
      flexDirection: 'column',
      gap: '10px',
      padding: '16px',
      borderRadius: '20px',
      background: '#fffdf7',
      color: '#172234',
      boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
      pointerEvents: 'auto',
      zIndex: '25',
    });

    const header = document.createElement('div');
    Object.assign(header.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '8px',
    });

    const title = document.createElement('h2');
    title.textContent = '📦 Caja de venta';
    title.style.margin = '0';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'Cerrar';
    Object.assign(closeBtn.style, {
      minWidth: '84px',
      minHeight: '56px',
      borderRadius: '12px',
      border: '0',
      background: '#172234',
      color: '#fff',
      fontSize: '16px',
      fontWeight: '700',
      cursor: 'pointer',
    });
    closeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setPanelOpen(false);
    });

    header.append(title, closeBtn);

    const summaryEl = document.createElement('p');
    Object.assign(summaryEl.style, {
      margin: '0',
      padding: '10px 12px',
      borderRadius: '12px',
      background: '#fef3c7',
      fontWeight: '700',
    });

    const listEl = document.createElement('div');
    Object.assign(listEl.style, {
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
      overflowY: 'auto',
      touchAction: 'pan-y',
    });

    panel.append(header, summaryEl, listEl);
    return { panel, summaryEl, listEl };
  }

  private setPanelOpen(open: boolean): void {
    this.panelOpen = open;
    this.panel.style.display = open ? 'flex' : 'none';
    if (open) {
      this.openBtn.style.display = 'none';
      this.renderList();
    }
  }

  private sell(entry: SellEntry, amount: number): void {
    const owned = this.ctx.inventory.count(entry.item);
    const qty = Math.min(owned, amount);
    if (qty <= 0) return;
    if (!this.ctx.inventory.remove(entry.item, qty)) return;

    this.pendingCoins += qty * entry.price;
    familyEvent('sell');
    this.renderList();
  }

  private renderList(): void {
    this.summaryEl.textContent = `Mañana te llegan ${this.pendingCoins} monedas`;
    this.listEl.innerHTML = '';

    let shown = 0;
    for (const entry of SELLABLES) {
      const count = this.ctx.inventory.count(entry.item);
      if (count <= 0) continue;
      shown++;

      const row = document.createElement('div');
      Object.assign(row.style, {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        padding: '8px 10px',
        borderRadius: '12px',
        background: '#f1f5f9',
      });

      const info = document.createElement('div');
      info.innerHTML = `<strong>${entry.emoji} ${entry.name}</strong><br><small>x${count} · ${entry.price} monedas</small>`;

      const actions = document.createElement('div');
      Object.assign(actions.style, { display: 'flex', gap: '6px' });

      const oneBtn = this.makeSellButton('+1', '#2563eb', () => this.sell(entry, 1));
      const allBtn = this.makeSellButton('Todo', '#15803d', () => this.sell(entry, count));

      actions.append(oneBtn, allBtn);
      row.append(info, actions);
      this.listEl.appendChild(row);
    }

    if (shown === 0) {
      const empty = document.createElement('p');
      empty.textContent = 'Ahora no tienes nada para vender. ¡Cosecha, coge huevos o busca minerales!';
      empty.style.margin = '12px 0';
      this.listEl.appendChild(empty);
    }
  }

  private makeSellButton(label: string, bg: string, onTap: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    Object.assign(btn.style, {
      minWidth: '58px',
      minHeight: '56px',
      padding: '0 12px',
      borderRadius: '12px',
      border: '0',
      background: bg,
      color: '#fff',
      fontSize: '16px',
      fontWeight: '700',
      cursor: 'pointer',
    });
    // Al levantar el dedo y sin deslizar: así se puede mover la lista empezando encima de un botón.
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    bindTap(btn, onTap);
    return btn;
  }
}
