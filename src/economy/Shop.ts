import type { GameContext } from '../game/GameContext';
import { EconomyPanel, economyButton, itemBadge, paragraph } from './EconomyPanel';
import { applyArmor, itemName, takeFromInventory } from './Items';
import { familyEvent } from '../village/Family';

export type ShopId = 'armor' | 'tools' | 'food';

interface Product {
  item: string;
  price: number;
  amount?: number;
}

const SHOPS: Record<ShopId, { title: string; products: readonly Product[] }> = {
  armor: {
    title: '🛡️ Tienda de armaduras',
    products: [
      { item: 'armor_helmet', price: 10 },
      { item: 'armor_chest', price: 30 },
      { item: 'armor_legs', price: 20 },
      { item: 'armor_boots', price: 12 },
    ],
  },
  tools: {
    title: '🛠️ Tienda de herramientas',
    products: [
      { item: 'wood_pickaxe', price: 6 },
      { item: 'stone_pickaxe', price: 12 },
      { item: 'wood_axe', price: 7 },
      { item: 'hoe', price: 6 },
      { item: 'sword', price: 8 },
      { item: 'seeds', amount: 5, price: 4 },
      { item: 'map', price: 15 },
      { item: 'fishing_rod', price: 10 },
    ],
  },
  food: {
    title: '🍎 Tienda de comida',
    products: [
      { item: 'bread', price: 4 },
      { item: 'apple', price: 2 },
      { item: 'seeds_carrot', amount: 3, price: 6 },
      { item: 'seeds_tomato', amount: 3, price: 9 },
      { item: 'seeds_corn', amount: 3, price: 9 },
      { item: 'seeds_strawberry', amount: 3, price: 12 },
      { item: 'seeds_pumpkin', amount: 3, price: 18 },
      { item: 'seeds_melon', amount: 3, price: 15 },
      { item: 'seeds_sunflower', amount: 3, price: 9 },
      { item: 'seeds_blueberry', amount: 3, price: 12 },
      { item: 'chicken', price: 30 },
      { item: 'cow', price: 80 },
      { item: 'sheep', price: 70 },
      { item: 'pig', price: 90 },
    ],
  },
};

const CROP_PRICE = 2;

export class Shop {
  private readonly panel: EconomyPanel;
  private shopId: ShopId = 'food';
  private refreshPending = false;

  constructor(private readonly ctx: GameContext) {
    this.panel = new EconomyPanel(ctx.hud, 'apolis-shop');
    ctx.inventory.onChange(() => {
      if (!this.isOpen || this.refreshPending) return;
      this.refreshPending = true;
      queueMicrotask(() => {
        this.refreshPending = false;
        if (this.isOpen) this.render();
      });
    });
  }

  get isOpen(): boolean {
    return this.panel.isOpen;
  }

  open(shopId: ShopId): void {
    this.shopId = shopId;
    this.panel.show(SHOPS[shopId].title);
    this.render();
  }

  private render(): void {
    const inventory = this.ctx.inventory;
    const coins = inventory.count('coins');
    const rows = SHOPS[this.shopId].products.map((product) => {
      // Si no llegan las monedas, el botón dice cuántas faltan (gris y quieto no se entiende).
      const missing = product.price - coins;
      const buy = economyButton(missing > 0 ? `Faltan ${missing} 🪙` : 'Comprar', () => this.buy(product));
      buy.setAttribute('aria-label', `Comprar ${itemName(product.item)} por ${product.price} monedas`);
      buy.dataset.focusKey = `buy-${product.item}`;
      buy.disabled = missing > 0;
      return this.row(product.item, product.amount ?? 1, `${product.price} 🪙`, buy);
    });

    const sell = economyButton('Vender', () => {
      if (takeFromInventory(inventory, 'crop', 1)) inventory.add('coins', CROP_PRICE);
    });
    sell.setAttribute('aria-label', `Vender una cosecha por ${CROP_PRICE} monedas`);
    sell.dataset.focusKey = 'sell-crop';
    sell.disabled = inventory.count('crop') < 1;
    this.panel.replaceContent(
      paragraph(`🪙 Monedas ${coins}`),
      ...rows,
      this.row('crop', 1, `Ganas ${CROP_PRICE} 🪙`, sell),
    );
  }

  private buy(product: Product): void {
    if (!takeFromInventory(this.ctx.inventory, 'coins', product.price)) return;
    this.ctx.inventory.add(product.item, product.amount ?? 1);
    if (this.shopId === 'armor') applyArmor(this.ctx);
    familyEvent('shop');
  }

  private row(item: string, amount: number, price: string, action: HTMLButtonElement): HTMLDivElement {
    const row = document.createElement('div');
    row.className = 'apolis-economy-row';
    const details = document.createElement('div');
    details.append(itemBadge(item, amount), paragraph(price));
    row.append(details, action);
    return row;
  }
}
