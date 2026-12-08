// Escenario común de la Olimpiada: capa a pantalla completa con un lienzo 2D, barra de arriba,
// mandos abajo y tarjetas en el centro. Pensado para móvil en horizontal (780x360 y 915x412) con safe-area.

const CSS = `
.apolis-olimpiada{position:fixed;inset:0;z-index:10000;color:#fff;font:700 17px system-ui,sans-serif;line-height:1.2;
  touch-action:none;user-select:none;-webkit-user-select:none;overscroll-behavior:contain;background:#1b2b4a}
.apolis-olimpiada canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.apolis-olimpiada .ol-top{position:absolute;top:max(8px,env(safe-area-inset-top));left:max(10px,env(safe-area-inset-left));
  right:max(10px,env(safe-area-inset-right));display:flex;gap:8px;align-items:flex-start;pointer-events:none;z-index:5}
.apolis-olimpiada .ol-chips{flex:1;display:flex;flex-wrap:wrap;gap:6px;min-width:0}
.apolis-olimpiada .ol-chip{background:#15223acc;border:2px solid #ffffff55;border-radius:12px;padding:6px 10px;white-space:nowrap;
  font-variant-numeric:tabular-nums}
.apolis-olimpiada button{appearance:none;font:inherit;cursor:pointer;touch-action:none;pointer-events:auto;
  border:3px solid #fff;border-radius:16px;min-height:52px;min-width:52px;padding:0 14px;color:#17243d;background:#fff4d8}
.apolis-olimpiada button:disabled{opacity:.45}
.apolis-olimpiada .ol-exit{flex:none;width:52px;height:52px;padding:0;font-size:22px;background:#ffffffdd}
.apolis-olimpiada .ol-controls{position:absolute;left:max(10px,env(safe-area-inset-left));right:max(10px,env(safe-area-inset-right));
  bottom:max(10px,env(safe-area-inset-bottom));display:flex;justify-content:space-between;align-items:flex-end;gap:10px;z-index:3;pointer-events:none}
.apolis-olimpiada .ol-controls > *{pointer-events:auto}
.apolis-olimpiada .ol-controls .ol-mid{flex:1;display:flex;justify-content:center;gap:10px;pointer-events:none}
.apolis-olimpiada .ol-controls .ol-mid > *{pointer-events:auto}
.apolis-olimpiada .ol-big{min-height:60px;min-width:120px;font-size:21px;font-weight:800}
.apolis-olimpiada .ol-go{background:#ffcb3d}
.apolis-olimpiada .ol-blue{background:#8fd3ff}
.apolis-olimpiada .ol-green{background:#8ef0a8}
.apolis-olimpiada .ol-red{background:#ffb0a8}
.apolis-olimpiada .ol-hot{animation:olpulse .5s ease-in-out infinite alternate}
@keyframes olpulse{from{transform:scale(1)}to{transform:scale(1.08)}}
.apolis-olimpiada .ol-panel{position:absolute;inset:0;display:grid;place-items:center;padding:calc(max(8px,env(safe-area-inset-top)) + 56px)
  max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));z-index:4;
  background:#0d1830a8}
.apolis-olimpiada .ol-panel[hidden]{display:none}
.apolis-olimpiada .ol-card{box-sizing:border-box;width:min(100%,760px);max-height:100%;overflow:hidden;padding:12px 16px;border-radius:22px;
  background:#fff4d8;color:#17243d;border:3px solid #fff;text-align:center;display:flex;flex-direction:column;gap:8px}
.apolis-olimpiada .ol-card h2{margin:0;font-size:24px}
.apolis-olimpiada .ol-card p{margin:0;font-size:16px;font-weight:600}
.apolis-olimpiada .ol-row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.apolis-olimpiada .ol-row > button{flex:1 1 0;min-width:0}
.apolis-olimpiada .ol-pick{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:118px;
  padding:6px 8px;background:#ffffff;border-color:#17243d33;font-size:18px}
.apolis-olimpiada .ol-pick .ol-emoji{font-size:38px;line-height:1.1}
.apolis-olimpiada .ol-pick small{font-size:14px;font-weight:600;color:#3c4a66}
.apolis-olimpiada .ol-medal{font-size:56px;line-height:1}
.apolis-olimpiada table{border-collapse:collapse;width:100%;font-size:16px}
.apolis-olimpiada td{padding:4px 6px;border-bottom:1px solid #17243d22}
.apolis-olimpiada .ol-tip{position:absolute;left:50%;bottom:calc(max(10px,env(safe-area-inset-bottom)) + 74px);transform:translateX(-50%);z-index:2;pointer-events:none;
  background:#15223acc;border-radius:14px;padding:6px 14px;font-size:20px;white-space:nowrap}
.apolis-olimpiada .ol-tip[hidden]{display:none}
@media (max-height:380px){.apolis-olimpiada .ol-card{padding:8px 12px;gap:6px}.apolis-olimpiada .ol-card h2{font-size:21px}
  .apolis-olimpiada .ol-pick{min-height:100px}.apolis-olimpiada .ol-pick .ol-emoji{font-size:32px}.apolis-olimpiada .ol-medal{font-size:44px}
  .apolis-olimpiada td{padding:2px 6px;font-size:15px}}
`;

export type Tick = (dt: number, now: number) => void;

export class Stage {
  readonly root = document.createElement('div');
  readonly canvas = document.createElement('canvas');
  readonly g: CanvasRenderingContext2D;
  readonly chips = document.createElement('div');
  readonly exitBtn = document.createElement('button');
  readonly controls = document.createElement('div');
  readonly panel = document.createElement('div');
  readonly tip = document.createElement('div');
  w = 0;
  h = 0;
  private dpr = 1;
  private tick: Tick | null = null;
  private tipTimer = 0;
  private lastFrame = performance.now();
  onExit: (() => void) | null = null;
  private readonly abort = new AbortController();

  constructor() {
    this.root.className = 'apolis-olimpiada';
    const style = document.createElement('style');
    style.textContent = CSS;
    const top = document.createElement('div');
    top.className = 'ol-top';
    this.chips.className = 'ol-chips';
    this.exitBtn.type = 'button';
    this.exitBtn.className = 'ol-exit';
    this.exitBtn.textContent = '✖';
    this.exitBtn.setAttribute('aria-label', 'Salir');
    this.exitBtn.addEventListener('click', () => this.onExit?.());
    top.append(this.chips, this.exitBtn);
    this.controls.className = 'ol-controls';
    this.panel.className = 'ol-panel';
    this.panel.hidden = true;
    this.tip.className = 'ol-tip';
    this.tip.hidden = true;
    this.root.append(style, this.canvas, this.tip, top, this.controls, this.panel);
    this.root.addEventListener('contextmenu', (e) => e.preventDefault(), { signal: this.abort.signal });
    this.g = this.canvas.getContext('2d')!;
    document.body.appendChild(this.root);
    this.resize();
    addEventListener('resize', () => this.resize(), { signal: this.abort.signal });
  }

  private resize(): void {
    this.w = Math.max(1, innerWidth);
    this.h = Math.max(1, innerHeight);
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }

  setTick(fn: Tick | null): void {
    this.tick = fn;
  }

  // Lo llama el bucle de animación del renderer.
  frame(dt: number, now: number): void {
    this.lastFrame = performance.now();
    if (this.tipTimer > 0 && (this.tipTimer -= dt) <= 0) this.tip.hidden = true;
    this.g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.tick?.(dt, now);
  }

  // Tiempo desde el último dibujo: al tocar se suma para leer la barra donde está de verdad, no donde se pintó.
  lag(): number {
    return Math.min(0.05, Math.max(0, (performance.now() - this.lastFrame) / 1000));
  }

  setChips(texts: string[]): void {
    while (this.chips.children.length > texts.length) this.chips.lastChild!.remove();
    texts.forEach((t, i) => {
      let el = this.chips.children[i] as HTMLElement | undefined;
      if (!el) {
        el = document.createElement('span');
        el.className = 'ol-chip';
        this.chips.appendChild(el);
      }
      if (el.textContent !== t) el.textContent = t;
    });
  }

  say(text: string, seconds = 1.2): void {
    this.tip.textContent = text;
    this.tip.hidden = false;
    this.tipTimer = seconds;
  }

  clearControls(): void {
    this.controls.replaceChildren();
  }

  // Botón de juego: responde al apoyar el dedo (sin esperar al click).
  pad(text: string, cls: string, onDown: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `ol-big ${cls}`;
    b.textContent = text;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!b.disabled) onDown();
    });
    return b;
  }

  // Tarjeta del centro. Devuelve el contenedor para añadir filas.
  showCard(title: string, lines: string[] = []): HTMLDivElement {
    const card = document.createElement('div');
    card.className = 'ol-card';
    const h = document.createElement('h2');
    h.textContent = title;
    card.appendChild(h);
    for (const l of lines) {
      const p = document.createElement('p');
      p.textContent = l;
      card.appendChild(p);
    }
    this.panel.replaceChildren(card);
    this.panel.hidden = false;
    return card;
  }

  hideCard(): void {
    this.panel.hidden = true;
    this.panel.replaceChildren();
  }

  destroy(): void {
    this.abort.abort();
    this.root.remove();
  }
}

// Botón de menú (responde al click, así se puede deslizar sin pulsar).
export function menuButton(text: string, cls: string, onTap: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  // Solo cuenta si el dedo empezó en este botón: el toque que abre el menú (botón de la puerta) no debe
  // «atravesar» y pulsar la prueba que aparece debajo del dedo (pasaba en 780x360).
  let armed = false;
  b.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    armed = true;
  });
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    const ok = armed || e.detail === 0;
    armed = false;
    if (ok && !b.disabled) onTap();
  });
  return b;
}

// Ida y vuelta entre 0 y 1 con periodo en segundos (barras de fuerza y de agarre).
export function pingPong(t: number, period: number): number {
  const p = ((t / period) % 1 + 1) % 1;
  return p < 0.5 ? p * 2 : 2 - p * 2;
}

// Dibujo con bloques: rectángulo con un borde más oscuro, estilo vóxel.
export function block(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, edge = 'rgba(0,0,0,0.25)'): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
  g.fillStyle = edge;
  g.fillRect(x, y + h - Math.max(1, h * 0.14), w, Math.max(1, h * 0.14));
}

// Muñeco de bloques visto de lado. pose: 0 de pie, se usa para inclinar en judo y baloncesto.
export interface Figure {
  x: number; // centro de los pies
  y: number; // suelo
  s: number; // altura total en píxeles
  body: string;
  belt?: string;
  skin?: string;
  lean?: number; // radianes
  face?: 1 | -1; // hacia donde mira
  arms?: number; // ángulo de brazos (0 abajo, 1 arriba)
  bow?: number; // 0 a 1 saludo
}

export function drawFigure(g: CanvasRenderingContext2D, f: Figure): void {
  const u = f.s / 8;
  g.save();
  g.translate(f.x, f.y);
  g.rotate((f.lean ?? 0) * (f.face ?? 1));
  // Piernas
  block(g, -u * 1.1, -u * 3, u, u * 3, '#2c3550');
  block(g, u * 0.1, -u * 3, u, u * 3, '#2c3550');
  // Tronco (con saludo se inclina hacia delante)
  g.save();
  g.translate(0, -u * 3);
  g.rotate((f.bow ?? 0) * 0.9 * (f.face ?? 1));
  block(g, -u * 1.25, -u * 3, u * 2.5, u * 3, f.body);
  if (f.belt) block(g, -u * 1.25, -u * 0.7, u * 2.5, u * 0.5, f.belt, 'rgba(0,0,0,0.2)');
  // Brazo
  g.save();
  g.translate(u * 0.3 * (f.face ?? 1), -u * 2.7);
  g.rotate(-(f.arms ?? 0) * 2.4 * (f.face ?? 1));
  block(g, -u * 0.4, 0, u * 0.8, u * 2.4, f.body);
  block(g, -u * 0.4, u * 2.2, u * 0.8, u * 0.6, f.skin ?? '#f2c79b');
  g.restore();
  // Cabeza
  block(g, -u, -u * 5, u * 2, u * 2, f.skin ?? '#f2c79b');
  g.fillStyle = '#2b2b2b';
  g.fillRect((f.face ?? 1) > 0 ? u * 0.35 : -u * 0.65, -u * 4.3, u * 0.3, u * 0.3);
  g.restore();
  g.restore();
}
