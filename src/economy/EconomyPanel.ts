import type { InventoryItem } from '../ui/Inventory';
import { BLOCKS } from '../world/blocks';
import { itemEmoji, itemName } from './Items';

const STYLE = `
.apolis-economy-actions {
  position: absolute;
  top: max(72px, calc(env(safe-area-inset-top) + 60px));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 8px;
  pointer-events: none;
}
.apolis-economy-button {
  box-sizing: border-box;
  min-width: 56px;
  min-height: 56px;
  padding: 8px 12px;
  border: 2px solid #347755;
  border-radius: 12px;
  background: #e4f4e4;
  color: #152e25;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  pointer-events: auto;
  touch-action: manipulation;
  overflow-wrap: anywhere;
}
.apolis-economy-button:disabled { opacity: .58; cursor: default; }
.apolis-economy-button[aria-pressed="true"] { background: #ffe6a1; border-color: #895900; }
.apolis-economy-button:focus-visible { outline: 3px solid #1457a2; outline-offset: -4px; }
.apolis-economy {
  box-sizing: border-box;
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: hidden;
  color: #152e25;
  background: #fffaf0;
  pointer-events: auto;
}
.apolis-economy[open] { display: grid; grid-template-rows: auto minmax(0, 1fr); }
html:has(.apolis-economy[open]), body:has(.apolis-economy[open]) { touch-action: auto; }
.apolis-economy-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: max(8px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right))
    8px max(12px, env(safe-area-inset-left));
  background: #d7eddb;
}
.apolis-economy-header h2 { margin: 0; font-size: 1.3rem; }
.apolis-economy-body {
  box-sizing: border-box;
  width: min(100%, 760px);
  margin: 0 auto;
  padding: 10px max(12px, env(safe-area-inset-right))
    max(16px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
  overflow: auto;
  overscroll-behavior: contain;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
}
.apolis-economy-body p { margin: 8px 0; }
.apolis-economy-tabs, .apolis-economy-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.apolis-economy-columns h3 { margin: 8px 0; }
.apolis-economy-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 112px), 1fr));
  align-items: stretch;
  gap: 8px;
}
.apolis-economy-card, .apolis-economy-row {
  box-sizing: border-box;
  padding: 8px;
  border: 1px solid #aac3ac;
  border-radius: 12px;
}
.apolis-economy-card { display: grid; min-height: 56px; place-items: center; text-align: center; }
.apolis-economy-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 8px 0;
}
.apolis-economy-row .apolis-economy-button { flex-shrink: 0; }
.apolis-economy-item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 5px;
  overflow-wrap: anywhere;
}
.apolis-economy-swatch {
  box-sizing: border-box;
  width: 22px;
  height: 22px;
  border: 1px solid #182a21;
  border-radius: 5px;
}
.apolis-economy-transfer { width: 100%; touch-action: pan-y; }
`;

export function economyButton(label: string, action?: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'apolis-economy-button';
  button.textContent = label;
  button.addEventListener('pointerdown', (event) => event.stopPropagation());
  if (action) bindTap(button, action);
  return button;
}

// Toque fiable en móvil: actúa al levantar el dedo sobre el botón (si no se ha deslizado la lista)
// y también con click (ratón, teclado). Si el navegador no genera click tras el toque, el botón funciona igual.
// Compartido por todos los botones: tras actuar con el dedo se ignora el click que genera ese mismo toque, aunque
// llegue tarde (móvil cargado) o caiga en un botón nuevo porque la lista se ha rehecho. Así no se compra dos veces.
let touchActed = false;
let touchActedAt = 0;
export function bindTap(button: HTMLElement, action: () => void): void {
  let down: { id: number; x: number; y: number } | null = null;
  button.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return;
    down = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  button.addEventListener('pointercancel', () => (down = null));
  button.addEventListener('pointerup', (event) => {
    const start = down;
    down = null;
    if (!start || start.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) return;
    if ((button as HTMLButtonElement).disabled) return;
    touchActed = true;
    touchActedAt = performance.now();
    action();
  });
  button.addEventListener('click', () => {
    // El click de un toque ya atendido (hasta 3 s después) no repite la acción.
    if (touchActed && performance.now() - touchActedAt < 3000) {
      touchActed = false;
      return;
    }
    touchActed = false;
    action();
  });
}

export function itemBadge(item: InventoryItem, amount = 1): HTMLSpanElement {
  const badge = document.createElement('span');
  badge.className = 'apolis-economy-item';
  const icon = document.createElement('span');
  icon.setAttribute('aria-hidden', 'true');
  if (typeof item === 'number') {
    icon.className = 'apolis-economy-swatch';
    const color = (BLOCKS[item]?.color ?? 0x777777).toString(16).padStart(6, '0');
    icon.style.backgroundColor = `#${color}`;
  } else {
    icon.textContent = itemEmoji(item);
  }
  const label = document.createElement('span');
  label.textContent = `${itemName(item)} ×${amount}`;
  badge.append(icon, label);
  return badge;
}

export function paragraph(text: string): HTMLParagraphElement {
  const entry = document.createElement('p');
  entry.textContent = text;
  return entry;
}

export class EconomyPanel {
  private readonly dialog = document.createElement('dialog');
  private readonly title = document.createElement('h2');
  private readonly closeButton = economyButton('✖', () => this.close());
  private lockedElement: Element | null = null;
  private lastSignature = '';
  readonly body = document.createElement('div');

  constructor(hud: HTMLElement, id: string) {
    if (!document.getElementById('apolis-economy-style')) {
      const style = document.createElement('style');
      style.id = 'apolis-economy-style';
      style.textContent = STYLE;
      document.head.append(style);
    }

    this.dialog.className = 'apolis-economy';
    this.title.id = `${id}-title`;
    this.dialog.setAttribute('aria-labelledby', this.title.id);
    this.closeButton.setAttribute('aria-label', 'Cerrar');
    const header = document.createElement('header');
    header.className = 'apolis-economy-header';
    header.append(this.title, this.closeButton);
    this.body.className = 'apolis-economy-body';
    this.dialog.append(header, this.body);
    for (const name of ['pointerdown', 'pointerup', 'pointermove', 'click', 'keydown', 'keyup']) {
      this.dialog.addEventListener(name, (event) => event.stopPropagation());
    }
    this.dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.close();
    });
    hud.append(this.dialog);
  }

  get isOpen(): boolean {
    return this.dialog.open;
  }

  show(title: string): void {
    this.title.textContent = title;
    this.body.scrollTop = 0;
    if (this.isOpen) return;

    this.lockedElement = document.pointerLockElement;
    if (this.lockedElement) document.exitPointerLock();
    this.dialog.showModal();
    this.closeButton.focus({ preventScroll: true });
    // Cerrada no se puede mover la lista: se sube arriba ya abierta.
    this.body.scrollTop = 0;
  }

  close(restorePointer = true): void {
    if (!this.isOpen) return;
    this.dialog.close();
    const element = this.lockedElement;
    this.lockedElement = null;
    if (restorePointer && element?.isConnected) {
      void Promise.resolve(element.requestPointerLock()).catch(() => {});
    }
  }

  replaceContent(...nodes: HTMLElement[]): void {
    const signature = nodes.map((node) => node.outerHTML).join('');
    if (signature === this.lastSignature && this.body.childElementCount === nodes.length) return;
    this.lastSignature = signature;
    const focused = document.activeElement;
    const key = focused instanceof HTMLElement && this.body.contains(focused)
      ? focused.dataset.focusKey
      : undefined;
    this.body.replaceChildren(...nodes);
    if (!key) return;
    const next = Array.from(this.body.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.dataset.focusKey === key && !button.disabled);
    (next ?? this.closeButton).focus({ preventScroll: true });
  }
}
