import { superColor } from '../fun/FunState';

// Extras comunes de las dos luchas (clásica y de energía): escenario por dimensión, avisos grandes
// (combo, esquiva, contraataque, transformación) y el color del aura. Todo opcional: sin dimensión
// se pinta el escenario de siempre.

export interface Arena {
  name: string;
  sky: string;
  light: string;
  ridge: string;
  floor: string;
  edge: string;
  dots: string; // copos, chispas, nubes o caramelos que caen despacio
}

// Índices como Dim de src/world/gen/ChunkGen.ts: 1 Fuego, 2 Hielo, 3 Cielo, 4 Dulce, 5 Sombrío.
const ARENAS: Record<number, Arena> = {
  1: { name: 'Fuego', sky: '#74332f', light: '#ffd08a', ridge: '#aa4b41', floor: '#503034', edge: '#f38953', dots: '#ffb15c' },
  2: { name: 'Hielo', sky: '#4c86ae', light: '#eefcff', ridge: '#90c7dc', floor: '#31647d', edge: '#abecf4', dots: '#ffffff' },
  3: { name: 'Cielo', sky: '#689ee0', light: '#fff8d8', ridge: '#bfdcf7', floor: '#5271a5', edge: '#e4f2ff', dots: '#f4fbff' },
  4: { name: 'Dulce', sky: '#a44d86', light: '#ffead9', ridge: '#e392b6', floor: '#77517f', edge: '#ffd5de', dots: '#ffe58a' },
  5: { name: 'Sombrío', sky: '#302747', light: '#ddc9ff', ridge: '#58486d', floor: '#211e35', edge: '#a88ad1', dots: '#c9b2ff' },
};

export function arenaFor(dim: number | undefined): Arena | null {
  return dim ? ARENAS[dim] ?? null : null;
}

export function auraColor(): string {
  return superColor();
}

// Fondo de la dimensión: cielo, sol o luna, montañas en escalones, suelo con borde y partículas.
export function paintArena(
  ctx: CanvasRenderingContext2D, width: number, height: number, floor: number, arena: Arena, time: number,
): void {
  ctx.fillStyle = arena.sky;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = arena.light;
  ctx.fillRect(width * 0.76, height * 0.1, width * 0.07, width * 0.07);
  ctx.fillStyle = arena.ridge;
  for (let i = 0; i < 12; i++) {
    const rise = height * (0.13 + ((i * 7) % 11) * 0.022);
    ctx.fillRect(i * width / 12, floor - rise, Math.ceil(width / 12) + 1, rise);
  }
  ctx.fillStyle = arena.floor;
  ctx.fillRect(0, floor, width, height - floor);
  ctx.fillStyle = arena.edge;
  ctx.fillRect(0, floor, width, 5);
  for (let i = 0; i < 12; i++) ctx.fillRect(i * width / 12 + 8, floor + 12 + (i % 2) * 7, width / 25, 3);
  ctx.fillStyle = arena.dots;
  ctx.globalAlpha = 0.7;
  for (let i = 0; i < 18; i++) {
    const x = ((i * 97.3 + time * (12 + (i % 3) * 6)) % (width + 20)) - 10;
    const y = ((i * 53.7 + time * (18 + (i % 4) * 5)) % (floor + 10)) - 10;
    ctx.fillRect(x, y, 3 + (i % 2), 3 + (i % 2));
  }
  ctx.globalAlpha = 1;
}

// Cartel grande en la parte de arriba del escenario: «¡Combo!», «¡Contraataque!»...
export class FightNotice {
  readonly el = document.createElement('div');
  private timer = 0;

  constructor() {
    this.el.setAttribute('role', 'status');
    this.el.className = 'fight-notice';
    Object.assign(this.el.style, {
      position: 'absolute', left: '50%', top: '6px', transform: 'translateX(-50%)', zIndex: '1',
      padding: '4px 14px', borderRadius: '12px', background: '#14283ccc', color: '#fff5cd',
      font: '900 clamp(16px, 5vmin, 30px) system-ui, sans-serif', pointerEvents: 'none',
      whiteSpace: 'nowrap', visibility: 'hidden',
    });
  }

  show(text: string, seconds = 1.2): void {
    this.el.textContent = text;
    this.el.style.visibility = 'visible';
    this.timer = seconds;
  }

  update(dt: number): void {
    if (this.timer <= 0) return;
    this.timer -= dt;
    if (this.timer <= 0) this.el.style.visibility = 'hidden';
  }
}

// Cuenta de las jugadas especiales (las pruebas y el resumen las leen).
export interface FightFeats {
  combos: number;
  dodges: number;
  counters: number;
  transforms: number;
  supers: number;
}

export function newFeats(): FightFeats {
  return { combos: 0, dodges: 0, counters: 0, transforms: 0, supers: 0 };
}
