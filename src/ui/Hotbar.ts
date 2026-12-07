import { Block, BLOCKS, PLACEABLE } from '../world/blocks';

// Barra de bloques seleccionables (abajo en pantalla).
export class Hotbar {
  selected = 0;
  private el = document.getElementById('hotbar')!;

  constructor() {
    PLACEABLE.forEach((b, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.title = BLOCKS[b].name;
      slot.style.background = '#' + BLOCKS[b].color.toString(16).padStart(6, '0');
      const pick = (e: Event) => { e.preventDefault(); this.select(i); };
      slot.addEventListener('mousedown', pick);
      slot.addEventListener('touchstart', pick);
      this.el.appendChild(slot);
    });
    this.select(0);
  }

  select(i: number): void {
    if (i < 0 || i >= PLACEABLE.length) return;
    this.selected = i;
    Array.from(this.el.children).forEach((c, j) => c.classList.toggle('sel', j === i));
  }

  get block(): Block {
    return PLACEABLE[this.selected];
  }
}
