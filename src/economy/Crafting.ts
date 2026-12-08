import type { GameContext } from '../game/GameContext';
import type { RayHit } from '../world/World';
import { Block, BLOCKS } from '../world/blocks';
import { Chests, type ChestPosition } from './Chests';
import { EconomyPanel, economyButton, itemBadge, paragraph } from './EconomyPanel';
import { inventoryStacks, itemName, takeFromInventory, type ItemStack } from './Items';
import { familyEvent } from '../village/Family';
import { EXTRA_RECIPES } from '../granja/recipes';

interface Recipe {
  output: ItemStack;
  ingredients: readonly ItemStack[];
  table?: boolean;
  furnace?: boolean;
}

const RECIPES: readonly Recipe[] = [
  { output: { item: Block.Planks, amount: 4 }, ingredients: [{ item: Block.Wood, amount: 1 }] },
  { output: { item: 'stick', amount: 4 }, ingredients: [{ item: Block.Planks, amount: 2 }] },
  { output: { item: Block.Workbench, amount: 1 }, ingredients: [{ item: Block.Planks, amount: 4 }] },
  { output: { item: Block.Chest, amount: 1 }, ingredients: [{ item: Block.Planks, amount: 8 }] },
  {
    output: { item: 'wood_pickaxe', amount: 1 }, table: true,
    ingredients: [{ item: Block.Planks, amount: 3 }, { item: 'stick', amount: 2 }],
  },
  {
    output: { item: 'stone_pickaxe', amount: 1 }, table: true,
    ingredients: [{ item: Block.Stone, amount: 3 }, { item: 'stick', amount: 2 }],
  },
  {
    output: { item: 'wood_axe', amount: 1 }, table: true,
    ingredients: [{ item: Block.Planks, amount: 3 }, { item: 'stick', amount: 2 }],
  },
  {
    output: { item: 'hoe', amount: 1 }, table: true,
    ingredients: [{ item: Block.Planks, amount: 2 }, { item: 'stick', amount: 2 }],
  },
  {
    output: { item: 'sword', amount: 1 }, table: true,
    ingredients: [{ item: Block.Planks, amount: 2 }, { item: 'stick', amount: 1 }],
  },
  { output: { item: 'bread', amount: 1 }, table: true, ingredients: [{ item: 'crop', amount: 3 }] },
  ...EXTRA_RECIPES,
];

const FOODS = [
  { item: 'bread', hearts: 3 },
  { item: 'apple', hearts: 1 },
  { item: 'grilled_fish', hearts: 2 },
  { item: 'dish_soup', hearts: 3 },
  { item: 'dish_salad', hearts: 3 },
  { item: 'dish_cornbread', hearts: 3 },
  { item: 'dish_cake', hearts: 4 },
  { item: 'dish_pie', hearts: 4 },
  { item: 'dish_shake', hearts: 3 },
] as const;

// Otros módulos pueden añadir cosas al final de «Mis cosas» (por ejemplo el walkie de la familia).
export const backpackExtras: Array<() => HTMLElement | null> = [];

const REACH = 4;
const CHEST_RAY_REACH = REACH - 1e-9;

function bindTransfer(button: HTMLButtonElement, transfer: (all: boolean) => void): void {
  let start: { x: number; y: number; id: number } | undefined;
  let timer: number | undefined;
  let held = false;

  const cancel = () => {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = undefined;
    start = undefined;
  };

  button.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    cancel();
    held = false;
    start = { x: event.clientX, y: event.clientY, id: event.pointerId };
    timer = window.setTimeout(() => {
      held = true;
      transfer(true);
    }, 550);
  });
  button.addEventListener('pointermove', (event) => {
    if (start?.id === event.pointerId &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) {
      held = true;
      cancel();
    }
  });
  for (const name of ['pointerup', 'pointercancel', 'pointerleave']) {
    button.addEventListener(name, cancel);
  }
  button.addEventListener('contextmenu', (event) => event.preventDefault());
  button.addEventListener('click', (event) => {
    if (!held || event.detail === 0) transfer(false);
    held = false;
  });
}

export class Crafting {
  readonly chests: Chests;
  private readonly panel: EconomyPanel;
  private readonly chestButton: HTMLButtonElement;
  private view: 'things' | 'recipes' | 'chest' = 'things';
  private openedChest: ChestPosition | null = null;
  private tableNearby = false;
  private furnaceNearby = false;
  private timeUntilTableCheck = 0;
  private refreshPending = false;
  // Aviso de lo último fabricado para que se note que ha funcionado.
  private made: string | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly selectBlock: (block: Block) => void,
  ) {
    this.chests = new Chests(ctx);
    this.chests.onRemoteChange = () => this.scheduleRefresh();
    this.panel = new EconomyPanel(ctx.hud, 'apolis-backpack');

    const actions = document.createElement('div');
    actions.className = 'apolis-economy-actions';
    actions.id = 'economy-actions';
    const backpack = economyButton('🎒', () => this.showBackpack());
    backpack.setAttribute('aria-label', 'Abrir mochila');
    backpack.id = 'btn-backpack';
    this.chestButton = economyButton('📦 Abrir cofre', () => this.showChest());
    this.chestButton.hidden = true;
    actions.append(backpack, this.chestButton);
    ctx.hud.append(actions);
    ctx.inventory.onChange(() => this.scheduleRefresh());
  }

  get isOpen(): boolean {
    return this.panel.isOpen;
  }

  // Tecla E en PC.
  toggleBackpack(): void {
    if (this.isOpen) this.panel.close();
    else this.showBackpack();
  }

  update(dt: number, hit: RayHit | null): void {
    const aimingAtChest = hit !== null && this.chests.exists(hit.hit);
    const canOpenChest = aimingAtChest && this.findChest() !== null;
    if (this.chestButton.hidden === canOpenChest) this.chestButton.hidden = !canOpenChest;

    if (!this.isOpen) return;
    if (this.view === 'chest' && this.openedChest && !this.chests.exists(this.openedChest)) {
      this.panel.close(false);
    }
    if (this.view !== 'recipes') return;

    this.timeUntilTableCheck -= dt;
    if (this.timeUntilTableCheck > 0) return;
    this.timeUntilTableCheck = 0.15;
    const nearby = this.hasWorkbench();
    const furnace = this.hasWorkbench(Block.Furnace);
    if (nearby !== this.tableNearby || furnace !== this.furnaceNearby) this.render();
  }

  private showBackpack(): void {
    this.made = null;
    this.view = 'things';
    this.openedChest = null;
    this.panel.show('🎒 Mochila');
    this.render();
  }

  private showChest(): void {
    const position = this.findChest();
    if (!position) return;
    this.view = 'chest';
    this.openedChest = position;
    this.panel.show('📦 Cofre');
    this.render();
  }

  private findChest(): ChestPosition | null {
    const { world, player } = this.ctx;
    const hit = world.raycast(player.eye(), player.lookDir(), CHEST_RAY_REACH);
    return hit && this.chests.exists(hit.hit) ? hit.hit : null;
  }

  private hasWorkbench(station: Block = Block.Workbench): boolean {
    // Llevarla en la mochila también vale (la mesa y el horno).
    if (this.ctx.inventory.count(station) > 0) return true;
    const { world, player } = this.ctx;
    const pos = player.pos;
    const minX = Math.ceil(pos.x - REACH - 0.5);
    const minY = Math.ceil(pos.y - REACH - 0.5);
    const minZ = Math.ceil(pos.z - REACH - 0.5);
    const maxX = Math.floor(pos.x + REACH - 0.5);
    const maxY = Math.floor(pos.y + REACH - 0.5);
    const maxZ = Math.floor(pos.z + REACH - 0.5);

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          const distanceSquared = (x + 0.5 - pos.x) ** 2 + (y + 0.5 - pos.y) ** 2 + (z + 0.5 - pos.z) ** 2;
          if (distanceSquared < REACH ** 2 && world.get(x, y, z) === station) return true;
        }
      }
    }
    return false;
  }

  private scheduleRefresh(): void {
    if (!this.isOpen || this.refreshPending) return;
    this.refreshPending = true;
    queueMicrotask(() => {
      this.refreshPending = false;
      if (this.isOpen) this.render();
    });
  }

  private render(): void {
    if (this.view === 'chest') {
      if (this.openedChest && this.chests.exists(this.openedChest)) this.renderChest(this.openedChest);
      else this.panel.close(false);
      return;
    }

    const tabs = document.createElement('div');
    tabs.className = 'apolis-economy-tabs';
    const views = [['things', 'Mis cosas'], ['recipes', 'Fabricar']] as const;
    for (const [view, label] of views) {
      const button = economyButton(label, () => {
        this.view = view;
        this.panel.body.scrollTop = 0;
        this.render();
      });
      button.setAttribute('aria-pressed', String(this.view === view));
      button.dataset.focusKey = view;
      tabs.append(button);
    }

    const coins = paragraph(`🪙 Monedas ${this.ctx.inventory.count('coins')}`);
    this.panel.replaceContent(coins, tabs, this.view === 'things' ? this.renderThings() : this.renderRecipes());
  }

  private renderThings(): HTMLElement {
    const section = document.createElement('section');
    const grid = document.createElement('div');
    grid.className = 'apolis-economy-grid';
    const stacks = inventoryStacks(this.ctx.inventory).filter(({ item }) => item !== 'coins');

    for (const { item, amount } of stacks) {
      let card: HTMLElement;
      if (typeof item === 'number' && BLOCKS[item].placeable) {
        const button = economyButton('', () => {
          this.selectBlock(item);
          this.panel.close();
        });
        button.setAttribute('aria-label', `Elegir ${itemName(item)} para colocar. Tienes ${amount}.`);
        button.dataset.focusKey = `block-${item}`;
        card = button;
      } else {
        card = document.createElement('div');
      }
      card.classList.add('apolis-economy-card');
      card.append(itemBadge(item, amount));
      grid.append(card);
    }
    if (stacks.some(({ item }) => typeof item === 'number' && BLOCKS[item].placeable)) {
      section.append(paragraph('Toca un bloque para llevarlo en la mano.'));
    }
    section.append(stacks.length ? grid : paragraph('Tu mochila está vacía.'));

    for (const { item, hearts } of FOODS) {
      if (this.ctx.inventory.count(item) < 1) continue;
      const eat = economyButton(`Comer ${itemName(item).toLowerCase()} · ${hearts} ❤`, () => {
        if (takeFromInventory(this.ctx.inventory, item, 1)) this.ctx.health.heal(hearts);
      });
      eat.dataset.focusKey = `eat-${item}`;
      section.append(eat);
    }
    for (const extra of backpackExtras) {
      const el = extra();
      if (el) section.append(el);
    }
    return section;
  }

  private renderRecipes(): HTMLElement {
    this.tableNearby = this.hasWorkbench();
    this.furnaceNearby = this.hasWorkbench(Block.Furnace);
    const section = document.createElement('section');
    if (this.made) {
      const done = paragraph(this.made);
      done.style.cssText = 'position:sticky;top:0;z-index:1;padding:8px 12px;border-radius:12px;background:#d8f5d0;font-weight:700';
      section.append(done);
    }
    section.append(paragraph(this.tableNearby ? 'Tienes una mesa de trabajo 🛠️: puedes fabricar de todo.'
      : 'Fabrica una mesa de trabajo 🛠️ (4 tablones) y podrás hacer picos, hachas y más.'));
    section.append(paragraph(this.furnaceNearby ? '🔥 Tienes un horno: puedes fundir mineral.' : 'Con un horno 🔥 (8 de piedra) fundes mineral en lingotes.'));

    // Lo que ya se puede fabricar sale primero, para no tener que buscarlo.
    const ready = (r: Recipe) => (this.canMake(r, this.tableNearby, this.furnaceNearby) ? 1 : 0);
    const sorted = RECIPES.map((r, i) => ({ r, i })).sort((a, b) => ready(b.r) - ready(a.r) || a.i - b.i);
    for (const { r: recipe, i: index } of sorted) {
      const row = document.createElement('div');
      row.className = 'apolis-economy-row';
      const details = document.createElement('div');
      const needs = recipe.ingredients.map(({ item, amount }) => `${itemName(item)} ×${amount}`).join(' + ');
      details.append(itemBadge(recipe.output.item, recipe.output.amount), paragraph(`Necesitas ${needs}`));
      if (recipe.table && !this.tableNearby) details.append(paragraph('Necesitas una mesa 🛠️ cerca o en la mochila'));
      if (recipe.furnace && !this.furnaceNearby) details.append(paragraph('Necesitas un horno 🔥 cerca o en la mochila'));
      // El botón dice qué falta: así se entiende por qué no se puede.
      const lacking = recipe.ingredients.find(({ item, amount }) => this.ctx.inventory.count(item) < amount);
      const canNow = this.canMake(recipe, this.tableNearby, this.furnaceNearby);
      const label = canNow ? (recipe.furnace ? 'Fundir' : 'Fabricar')
        : lacking ? `Falta ${itemName(lacking.item).toLowerCase()}`
        : recipe.furnace && !this.furnaceNearby ? 'Falta horno 🔥' : 'Falta mesa 🛠️';
      const button = economyButton(label, () => this.make(recipe));
      button.setAttribute('aria-label', `Fabricar ${itemName(recipe.output.item)}`);
      button.dataset.focusKey = `recipe-${index}`;
      button.disabled = !canNow;
      row.append(details, button);
      section.append(row);
    }
    return section;
  }

  private canMake(recipe: Recipe, tableNearby: boolean, furnaceNearby: boolean): boolean {
    return (!recipe.table || tableNearby) && (!recipe.furnace || furnaceNearby) &&
      recipe.ingredients.every(({ item, amount }) => this.ctx.inventory.count(item) >= amount);
  }

  private make(recipe: Recipe): void {
    if (!this.canMake(recipe, !recipe.table || this.hasWorkbench(), !recipe.furnace || this.hasWorkbench(Block.Furnace))) {
      this.render();
      return;
    }
    for (const { item, amount } of recipe.ingredients) {
      takeFromInventory(this.ctx.inventory, item, amount);
    }
    const item = recipe.output.item;
    this.made = `${recipe.furnace ? '🔥 ¡Fundido!' : '✅ ¡Hecho!'} Ya tienes ${itemName(item)} ×${this.ctx.inventory.count(item) + recipe.output.amount}`;
    this.ctx.inventory.add(item, recipe.output.amount);
    familyEvent('craft');
  }

  private renderChest(position: ChestPosition): void {
    const columns = document.createElement('div');
    columns.className = 'apolis-economy-columns';
    for (const toChest of [true, false]) {
      const column = document.createElement('section');
      const title = document.createElement('h3');
      title.textContent = toChest ? 'Mochila' : 'Cofre';
      const grid = document.createElement('div');
      grid.className = 'apolis-economy-grid';
      const stacks = toChest ? inventoryStacks(this.ctx.inventory) : this.chests.stacks(position);
      for (const { item, amount } of stacks) {
        const button = economyButton('');
        button.classList.add('apolis-economy-transfer');
        button.dataset.focusKey = `${toChest}:${typeof item}:${item}`;
        button.setAttribute('aria-label', `${toChest ? 'Guardar' : 'Sacar'} ${itemName(item)}. Hay ${amount}.`);
        button.append(itemBadge(item, amount));
        bindTransfer(button, (all) => {
          if (this.isOpen && this.openedChest === position && this.chests.transfer(position, item, toChest, all)) {
            this.scheduleRefresh();
          }
        });
        grid.append(button);
      }
      column.append(title, stacks.length ? grid : paragraph('Aquí no hay nada.'));
      columns.append(column);
    }
    this.panel.replaceContent(paragraph('Toca para mover uno. Déjalo pulsado para moverlos todos.'), columns);
  }
}
