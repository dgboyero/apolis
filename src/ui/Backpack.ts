import { BLOCKS, Block } from '../world/blocks';
import { Inventory } from './Inventory';

// Nombres y dibujos de los objetos especiales (los que no son bloques).
const ITEMS: Record<string, [string, string]> = {
  coins: ['🪙', 'Monedas'],
  seeds: ['🌱', 'Semillas'],
  crop: ['🌾', 'Cosecha'],
};

// Mochila: muestra todo lo que lleva el jugador.
export class Backpack {
  private panel = document.createElement('div');
  private grid = document.createElement('div');

  constructor(private inventory: Inventory) {
    const btn = document.createElement('button');
    btn.id = 'btn-backpack';
    btn.textContent = '🎒';
    btn.title = 'Mochila';
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggle();
    });
    this.panel.id = 'backpack';
    this.panel.hidden = true;
    const title = document.createElement('h2');
    title.textContent = 'Mis cosas';
    const close = document.createElement('button');
    close.className = 'close';
    close.textContent = '✖';
    close.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.toggle(false);
    });
    this.grid.className = 'grid';
    this.panel.append(close, title, this.grid);
    document.getElementById('hud')!.append(btn, this.panel);
    inventory.onChange(() => !this.panel.hidden && this.render());
    addEventListener('keydown', (e) => e.code === 'KeyE' && this.toggle());
  }

  toggle(open = this.panel.hidden): void {
    this.panel.hidden = !open;
    if (open) {
      document.exitPointerLock?.();
      this.render();
    }
  }

  private render(): void {
    this.grid.innerHTML = '';
    const data = this.inventory.serialize();
    const shown: Array<[string | number, number]> = [
      ...Object.entries(data.items),
      ...Object.entries(data.blocks).map(([k, n]): [number, number] => [Number(k), n]),
    ];
    if (shown.length === 0) {
      this.grid.textContent = 'La mochila está vacía. ¡Rompe bloques para recoger cosas!';
      return;
    }
    for (const [id, n] of shown) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const icon = document.createElement('div');
      icon.className = 'icon';
      let name: string;
      if (typeof id === 'number' || /^\d+$/.test(String(id))) {
        const b = Number(id) as Block;
        icon.style.background = '#' + BLOCKS[b].color.toString(16).padStart(6, '0');
        name = BLOCKS[b].name;
      } else {
        const [emoji, label] = ITEMS[id] ?? ['📦', id];
        icon.textContent = emoji;
        name = label;
      }
      cell.innerHTML = `<b>${n}</b>`;
      cell.prepend(icon);
      cell.append(name);
      this.grid.appendChild(cell);
    }
  }
}
