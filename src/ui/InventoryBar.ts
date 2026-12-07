import { Block, BLOCKS, PLACEABLE } from '../world/blocks';
import { Inventory } from './Inventory';

// Barra inferior de bloques con contador y acceso al modo creativo.
export class InventoryBar {
  selected = 0;
  private el: HTMLElement;
  private slots: HTMLDivElement[] = [];
  private badges: HTMLSpanElement[] = [];
  private creativeBtn: HTMLButtonElement;

  constructor(private inventory: Inventory) {
    this.el = document.getElementById('hotbar')!;
    this.el.innerHTML = '';

    PLACEABLE.forEach((b, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.title = BLOCKS[b].name;
      slot.style.background = '#' + BLOCKS[b].color.toString(16).padStart(6, '0');

      const badge = document.createElement('span');
      badge.className = 'slot-count';
      slot.appendChild(badge);

      slot.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.select(i);
      });

      this.el.appendChild(slot);
      this.slots.push(slot);
      this.badges.push(badge);
    });

    this.creativeBtn = document.createElement('button');
    this.creativeBtn.id = 'btn-creative';
    this.creativeBtn.type = 'button';
    this.creativeBtn.textContent = 'Creativo';
    this.creativeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.inventory.creative = !this.inventory.creative;
    });
    (document.getElementById('hud') ?? document.body).appendChild(this.creativeBtn);

    this.inventory.onChange(() => this.render());
    this.select(0);
    this.render();
  }

  get creative(): boolean {
    return this.inventory.creative;
  }

  set creative(value: boolean) {
    this.inventory.creative = value;
  }

  select(i: number): void {
    if (i < 0 || i >= PLACEABLE.length) return;
    this.selected = i;
    this.slots.forEach((slot, j) => slot.classList.toggle('sel', j === i));
  }

  get block(): Block {
    return PLACEABLE[this.selected];
  }

  private render(): void {
    const isCreative = this.inventory.creative;
    PLACEABLE.forEach((b, i) => {
      const count = this.inventory.count(b);
      this.badges[i].textContent = isCreative ? '∞' : String(count);
      this.slots[i].classList.toggle('empty', !isCreative && count === 0);
    });
    // Si el bloque elegido se ha acabado (o nunca lo tuviste), se elige el primero que tengas.
    if (!isCreative && this.inventory.count(this.block) === 0) {
      const next = PLACEABLE.findIndex((b) => this.inventory.count(b) > 0);
      if (next >= 0) this.select(next);
    }
    this.creativeBtn.classList.toggle('active', isCreative);
    this.creativeBtn.setAttribute('aria-pressed', String(isCreative));
  }
}
