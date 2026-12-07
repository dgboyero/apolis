import type { GameContext } from '../game/GameContext';
import { Block } from '../world/blocks';
import { bindTap } from '../economy/EconomyPanel';

// Retos de construcción en el mundo normal: uno a la vez, con medalla al terminar.
// Solo se miran los bloques que pone el jugador mientras el reto está activo, nunca el mundo entero.

type ChallengeId = 'tower' | 'wall' | 'stairs' | 'bridge' | 'house';

interface ChallengeDef {
  id: ChallengeId;
  title: string;
  medal: string;
  coins: number;
  hint: string;
  check: (c: BuildChallenges, last: Pos) => boolean;
}

type Pos = [number, number, number];

const MEDALS_KEY = 'apolis.medals';
const ACTIVE_KEY = 'apolis.buildChallenge';

const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

export function readMedals(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(MEDALS_KEY) ?? '{}') as unknown;
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveMedal(id: string, medal: string): void {
  try {
    localStorage.setItem(MEDALS_KEY, JSON.stringify({ ...readMedals(), [id]: medal }));
  } catch {
    // Sin guardado se puede jugar igual.
  }
}

const CHALLENGES: ChallengeDef[] = [
  {
    id: 'tower', title: 'Torre de 10', medal: '🗼', coins: 15,
    hint: 'Pon 10 bloques uno encima de otro',
    check: (c, p) => c.towerAt(p),
  },
  {
    id: 'wall', title: 'Muro grande', medal: '🧱', coins: 20,
    hint: 'Haz un muro de 5 bloques de largo y 2 de alto',
    check: (c, p) => c.wallAt(p),
  },
  {
    id: 'stairs', title: 'Escalera', medal: '🪜', coins: 20,
    hint: 'Haz una escalera de 5 escalones. Cada escalón un bloque más alto',
    check: (c, p) => c.stairsAt(p),
  },
  {
    id: 'bridge', title: 'Puente sobre el agua', medal: '🌉', coins: 30,
    hint: 'Busca agua y pon 5 bloques en fila por encima para cruzarla',
    check: (c, p) => c.bridgeAt(p),
  },
  {
    id: 'house', title: 'Casa con puerta', medal: '🏠', coins: 40,
    hint: 'Haz 4 paredes de 2 de alto, deja un hueco de puerta de 2 de alto y ponle techo',
    check: (c, p) => c.houseAt(p),
  },
];

export class BuildChallenges {
  private current: ChallengeDef | null = null;
  private readonly placed = new Map<string, Pos>();
  private last: Pos | null = null;
  private checkTimer = 0;
  private layoutTimer = 0;
  private readonly panel: HTMLDivElement;
  private readonly text: HTMLSpanElement;
  private readonly chip: HTMLButtonElement;
  private readonly menu: HTMLDivElement;

  constructor(
    private readonly ctx: GameContext,
    tickers: Set<(dt: number) => void>,
    placeHooks: Set<(x: number, y: number, z: number, b: Block) => void>,
    private readonly sound: (name: 'levelup' | 'craft') => void,
  ) {
    injectStyles();
    this.panel = document.createElement('div');
    this.panel.className = 'build-panel';
    this.panel.hidden = true;
    this.panel.innerHTML = '<div class="build-text"><b></b><span></span></div><button type="button" class="build-min" aria-label="Cerrar">✖</button>';
    this.text = this.panel.querySelector('span')!;
    this.chip = document.createElement('button');
    this.chip.type = 'button';
    this.chip.className = 'build-chip';
    this.chip.textContent = '🏗️';
    this.chip.setAttribute('aria-label', 'Reto de construcción');
    this.chip.hidden = true;
    this.menu = document.createElement('div');
    this.menu.className = 'build-menu';
    this.menu.hidden = true;
    ctx.hud.append(this.panel, this.chip, this.menu);

    tap(this.panel.querySelector('.build-min')!, () => this.minimize(true));
    tap(this.chip, () => this.minimize(false));
    placeHooks.add((x, y, z) => this.notePlaced(x, y, z));
    tickers.add((dt) => this.update(dt));

    // Reto a medias de la última vez: se sigue (sin los bloques de antes, hay que poner alguno).
    try {
      const saved = localStorage.getItem(ACTIVE_KEY);
      const def = CHALLENGES.find((d) => d.id === saved);
      if (def && !readMedals()[`build.${def.id}`]) this.begin(def, false);
    } catch {
      // Nada guardado.
    }
  }

  get active(): ChallengeId | null {
    return this.current?.id ?? null;
  }

  get isMenuOpen(): boolean {
    return !this.menu.hidden;
  }

  // Menú de retos: los hechos con su medalla y el siguiente marcado.
  openMenu(): void {
    const medals = readMedals();
    const next = CHALLENGES.find((d) => !medals[`build.${d.id}`]);
    const done = CHALLENGES.filter((d) => medals[`build.${d.id}`]).length;
    this.menu.innerHTML = '';
    const h = document.createElement('h2');
    h.textContent = `🏗️ Retos de construcción  🏅 ${done}/${CHALLENGES.length}`;
    this.menu.appendChild(h);
    for (const def of CHALLENGES) {
      const got = medals[`build.${def.id}`];
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.challenge = def.id;
      b.className = got ? 'done' : def === next ? 'next' : '';
      const now = this.current === def;
      b.textContent = `${got ? got : def === next ? '👉' : '⬜'} ${def.title}${now ? ' (ahora)' : ''}`;
      menuTap(b, () => {
        if (this.menu.hidden) return;
        this.menu.hidden = true;
        this.begin(def, true);
      });
      this.menu.appendChild(b);
    }
    if (this.current) {
      const stop = document.createElement('button');
      stop.type = 'button';
      stop.className = 'build-stop';
      stop.textContent = 'Dejar el reto';
      menuTap(stop, () => {
        if (this.menu.hidden) return;
        this.menu.hidden = true;
        this.end();
        this.ctx.say('Reto dejado. Vuelve cuando quieras');
      });
      this.menu.appendChild(stop);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'build-close';
    close.textContent = 'Cerrar';
    menuTap(close, () => (this.menu.hidden = true));
    this.menu.appendChild(close);
    this.menu.hidden = false;
  }

  private begin(def: ChallengeDef, announce: boolean): void {
    if (this.current !== def) {
      this.placed.clear();
      this.last = null;
    }
    this.current = def;
    try {
      localStorage.setItem(ACTIVE_KEY, def.id);
    } catch {
      // Sin guardado se puede jugar igual.
    }
    this.panel.querySelector('b')!.textContent = `🏗️ ${def.title}`;
    this.text.textContent = def.hint;
    this.minimize(false);
    if (announce) {
      this.ctx.say(`Reto: ${def.title}`);
      this.sound('craft');
    }
  }

  private end(): void {
    this.current = null;
    this.placed.clear();
    this.last = null;
    this.panel.hidden = true;
    this.chip.hidden = true;
    try {
      localStorage.removeItem(ACTIVE_KEY);
    } catch {
      // Nada que borrar.
    }
  }

  private minimize(min: boolean): void {
    if (!this.current) return;
    this.panel.hidden = min;
    this.chip.hidden = !min;
  }

  // Lo llama main.ts cada vez que este jugador pone un bloque.
  notePlaced(x: number, y: number, z: number): void {
    if (!this.current) return;
    const k = key(x, y, z);
    this.placed.delete(k);
    this.placed.set(k, [x, y, z]);
    // Tope de memoria: los más antiguos se olvidan.
    if (this.placed.size > 600) this.placed.delete(this.placed.keys().next().value as string);
    this.last = [x, y, z];
    this.checkTimer = 0.2;
  }

  private update(dt: number): void {
    if (!this.current) return;
    // Si la búsqueda del tesoro tiene su panel arriba, el del reto baja a la derecha (el mapa está a la izquierda).
    if ((this.layoutTimer -= dt) <= 0) {
      this.layoutTimer = 0.5;
      const low = !!document.querySelector('.hunt-panel:not([hidden])');
      this.panel.classList.toggle('build-low', low);
      this.chip.classList.toggle('build-low', low);
    }
    if (!this.placed.size) return;
    // Tras poner un bloque se mira enseguida, y además cada 2 segundos (por si rompe un hueco de puerta).
    if ((this.checkTimer -= dt) > 0) return;
    this.checkTimer = 2;
    const def = this.current, last = this.last;
    if (!last) return;
    // Se comprueba alrededor de los últimos bloques puestos.
    const recent = [...this.placed.values()].slice(-12);
    if (recent.some((p) => this.isPlaced(...p) && def.check(this, p))) this.win(def);
  }

  private win(def: ChallengeDef): void {
    const id = `build.${def.id}`;
    const first = !readMedals()[id];
    const coins = first ? def.coins : Math.ceil(def.coins / 3);
    saveMedal(id, def.medal);
    this.ctx.inventory.add('coins', coins);
    this.sound('levelup');
    this.end();
    const next = CHALLENGES.find((d) => !readMedals()[`build.${d.id}`]);
    const card = document.createElement('div');
    card.className = 'build-win';
    card.innerHTML = '<div><div class="build-medal"></div><b>¡Reto conseguido!</b><p></p><p></p><button type="button">¡Genial!</button></div>';
    card.querySelector('.build-medal')!.textContent = def.medal;
    const [p1, p2] = card.querySelectorAll('p');
    p1.textContent = `${def.title}: ${coins} monedas${first ? ' y una medalla nueva' : ''}`;
    p2.textContent = next ? `Siguiente reto: ${next.title}. Búscalo en el libro 📖` : '¡Tienes todas las medallas! Eres un gran constructor';
    const close = () => card.remove();
    tap(card.querySelector('button')!, close);
    setTimeout(close, 8000);
    this.ctx.hud.appendChild(card);
    this.ctx.say(`¡Bravo! ${def.medal} ${def.title}`);
  }

  // ---- Comprobaciones. Solo miran unos pocos bloques alrededor de lo puesto. ----

  isPlaced(x: number, y: number, z: number): boolean {
    if (!this.placed.has(key(x, y, z))) return false;
    const b = this.ctx.world.get(x, y, z);
    return b !== Block.Air && b !== Block.Water;
  }

  private solid(x: number, y: number, z: number): boolean {
    return this.ctx.world.isSolid(x, y, z);
  }

  // Torre: columna seguida de bloques sólidos con al menos 10 puestos por el jugador.
  towerAt([x, y, z]: Pos): boolean {
    let top = y, bottom = y;
    while (top - y < 30 && this.solid(x, top + 1, z)) top++;
    while (y - bottom < 30 && this.solid(x, bottom - 1, z)) bottom--;
    let n = 0;
    for (let yy = bottom; yy <= top; yy++) if (this.isPlaced(x, yy, z)) n++;
    return n >= 10;
  }

  // Muro: un rectángulo vertical de 5 x 2 puesto por el jugador (3 de alto no se alcanza desde el suelo). Se perdona un fallo.
  wallAt([x, y, z]: Pos): boolean {
    for (const [ax, az] of [[1, 0], [0, 1]]) {
      for (let u0 = -4; u0 <= 0; u0++) {
        for (let v0 = -1; v0 <= 0; v0++) {
          let solid = 0, mine = 0;
          for (let u = u0; u < u0 + 5; u++) {
            for (let v = v0; v < v0 + 2; v++) {
              const bx = x + ax * u, by = y + v, bz = z + az * u;
              if (this.solid(bx, by, bz)) solid++;
              if (this.isPlaced(bx, by, bz)) mine++;
            }
          }
          if (solid >= 10 && mine >= 9) return true;
        }
      }
    }
    return false;
  }

  // Escalera: 5 bloques que suben de uno en uno hacia un lado, con sitio para pisar encima.
  stairsAt([x, y, z]: Pos): boolean {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let k = 0; k < 5; k++) {
        const sx = x - dx * k, sy = y - k, sz = z - dz * k;
        let steps = 0, mine = 0;
        for (let i = 0; i < 5; i++) {
          const bx = sx + dx * i, by = sy + i, bz = sz + dz * i;
          if (this.solid(bx, by, bz) && !this.solid(bx, by + 1, bz)) steps++;
          if (this.isPlaced(bx, by, bz)) mine++;
        }
        if (steps >= 5 && mine >= 4) return true;
      }
    }
    return false;
  }

  // Bajo el bloque hay agua (con unos pocos huecos de aire entre medias).
  private overWater(x: number, y: number, z: number): boolean {
    for (let d = 1; d <= 5; d++) {
      const b = this.ctx.world.get(x, y - d, z);
      if (b === Block.Water) return true;
      if (b !== Block.Air) return false;
    }
    return false;
  }

  // Puente: fila de al menos 5 bloques puestos a la misma altura, casi todos encima del agua.
  bridgeAt([x, y, z]: Pos): boolean {
    for (const [ax, az] of [[1, 0], [0, 1]]) {
      let a = 0, b = 0;
      while (a > -40 && this.isPlaced(x + ax * (a - 1), y, z + az * (a - 1))) a--;
      while (b < 40 && this.isPlaced(x + ax * (b + 1), y, z + az * (b + 1))) b++;
      if (b - a + 1 < 5) continue;
      let wet = 0;
      for (let i = a; i <= b; i++) if (this.overWater(x + ax * i, y, z + az * i)) wet++;
      if (wet >= 4) return true;
    }
    return false;
  }

  // Casa: un hueco interior que solo se escapa por una puerta de 1 x 2 y que tiene techo.
  // Relleno por inundación dentro de una caja pequeña alrededor de lo puesto.
  houseAt([px, py, pz]: Pos): boolean {
    // Bloques puestos cerca del último: dan el tamaño de la casa.
    let x0 = px, x1 = px, y0 = py, y1 = py, z0 = pz, z1 = pz, near = 0;
    for (const [x, y, z] of this.placed.values()) {
      if (Math.abs(x - px) > 11 || Math.abs(z - pz) > 11 || y < py - 7 || y > py + 7 || !this.isPlaced(x, y, z)) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      near++;
    }
    if (near < 12) return false;
    // Caja de 12 x 12 x 8 como mucho, pegada al último bloque.
    x0 = Math.max(x0, px - 11); x1 = Math.min(x1, x0 + 11);
    z0 = Math.max(z0, pz - 11); z1 = Math.min(z1, z0 + 11);
    y1 = Math.min(y1, y0 + 7);
    if (x1 - x0 < 2 || z1 - z0 < 2 || y1 - y0 < 2) return false;
    // La caja de búsqueda tiene un borde de 1 alrededor: llegar al borde es escaparse.
    const bx0 = x0 - 1, by0 = y0 - 1, bz0 = z0 - 1;
    const W = x1 - x0 + 3, H = y1 - y0 + 3, D = z1 - z0 + 3;
    const idx = (x: number, y: number, z: number) => (x - bx0) + (z - bz0) * W + (y - by0) * W * D;
    const open = new Uint8Array(W * H * D);
    for (let y = by0; y < by0 + H; y++) {
      for (let z = bz0; z < bz0 + D; z++) {
        for (let x = bx0; x < bx0 + W; x++) if (!this.solid(x, y, z)) open[idx(x, y, z)] = 1;
      }
    }
    const shell = (x: number, y: number, z: number) =>
      x === bx0 || y === by0 || z === bz0 || x === bx0 + W - 1 || y === by0 + H - 1 || z === bz0 + D - 1;
    // Huecos de puerta: 2 de alto, paredes a los lados, algo encima y suelo debajo.
    const isDoor = (x: number, y: number, z: number): boolean => {
      if (!this.solid(x, y - 1, z) || this.solid(x, y + 1, z) || !this.solid(x, y + 2, z)) return false;
      const sidesX = this.solid(x - 1, y, z) && this.solid(x + 1, y, z) && this.solid(x - 1, y + 1, z) && this.solid(x + 1, y + 1, z);
      const sidesZ = this.solid(x, y, z - 1) && this.solid(x, y, z + 1) && this.solid(x, y + 1, z - 1) && this.solid(x, y + 1, z + 1);
      return sidesX || sidesZ;
    };
    const seen = new Uint8Array(W * H * D);
    const stack: number[] = [];
    // Inunda desde una semilla. Devuelve las celdas y si se escapa.
    const flood = (sx: number, sy: number, sz: number, closed: Set<number> | null, mark: Uint8Array) => {
      const cells: number[] = [];
      let escaped = false;
      stack.length = 0;
      stack.push(sx, sy, sz);
      mark[idx(sx, sy, sz)] = 1;
      while (stack.length) {
        const z = stack.pop()!, y = stack.pop()!, x = stack.pop()!;
        cells.push(x, y, z);
        if (shell(x, y, z)) {
          escaped = true;
          continue;
        }
        for (const [dx, dy, dz] of DIRS) {
          const nx = x + dx, ny = y + dy, nz = z + dz;
          const i = idx(nx, ny, nz);
          if (!open[i] || mark[i] || closed?.has(i)) continue;
          mark[i] = 1;
          stack.push(nx, ny, nz);
        }
      }
      return { cells, escaped };
    };
    for (let y = y0; y < y1; y++) {
      for (let z = z0 + 1; z < z1; z++) {
        for (let x = x0 + 1; x < x1; x++) {
          const i = idx(x, y, z);
          if (!open[i] || seen[i]) continue;
          const room = flood(x, y, z, null, seen);
          // Sin salida ninguna: está cerrado pero sin puerta.
          if (!room.escaped || room.cells.length < 6) continue;
          // Se cierran las puertas encontradas (y su parte de arriba) y se vuelve a inundar.
          const doors = new Set<number>();
          for (let c = 0; c < room.cells.length; c += 3) {
            const cx = room.cells[c], cy = room.cells[c + 1], cz = room.cells[c + 2];
            if (!shell(cx, cy, cz) && !shell(cx, cy + 1, cz) && isDoor(cx, cy, cz)) {
              doors.add(idx(cx, cy, cz));
              doors.add(idx(cx, cy + 1, cz));
            }
          }
          if (!doors.size) continue;
          // Con las puertas cerradas, algún trozo de lo inundado debe quedar encerrado.
          const mark = new Uint8Array(W * H * D);
          for (let c = 0; c < room.cells.length; c += 3) {
            const sx = room.cells[c], sy = room.cells[c + 1], sz = room.cells[c + 2];
            const si = idx(sx, sy, sz);
            if (mark[si] || doors.has(si) || shell(sx, sy, sz)) continue;
            mark[si] = 1;
            const inside = flood(sx, sy, sz, doors, mark);
            if (inside.escaped || inside.cells.length < 2) continue;
            // Que el cuarto lo haya hecho el jugador: bastantes bloques suyos alrededor.
            let mine = 0;
            for (let k = 0; k < inside.cells.length && mine < 8; k += 3) {
              const cx = inside.cells[k], cy = inside.cells[k + 1], cz = inside.cells[k + 2];
              for (const [dx, dy, dz] of DIRS) if (this.isPlaced(cx + dx, cy + dy, cz + dz)) mine++;
            }
            if (mine >= 8) return true;
          }
        }
      }
    }
    return false;
  }
}

const DIRS: Pos[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

function tap(el: Element, fn: () => void): void {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  });
}

// Opciones del menú: al levantar el dedo sin deslizar, para poder mover el menú empezando encima de una.
function menuTap(el: HTMLElement, fn: () => void): void {
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  bindTap(el, fn);
}

function injectStyles(): void {
  if (document.getElementById('build-styles')) return;
  const style = document.createElement('style');
  style.id = 'build-styles';
  style.textContent = `
    .build-panel{position:absolute;top:70px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:6px;
      max-width:min(440px,calc(100vw - 360px));pointer-events:auto;z-index:12}
    .build-panel.build-low,.build-chip.build-low{top:132px;left:auto;right:100px;transform:none;max-width:min(420px,calc(100vw - 420px))}
    .build-panel[hidden],.build-chip[hidden],.build-menu[hidden]{display:none}
    .build-text{display:flex;flex-direction:column;justify-content:center;min-height:56px;padding:4px 12px;border-radius:14px;
      background:rgba(60,40,10,.82);color:#fff;font:700 14px system-ui,sans-serif;line-height:1.2;min-width:0}
    .build-text b{font-size:16px;color:#ffd54f}
    .build-panel button,.build-chip{flex:none;width:56px;height:56px;border-radius:14px;border:2px solid #fff;background:rgba(0,0,0,.45);
      color:#fff;font-size:24px;padding:0;touch-action:manipulation;pointer-events:auto}
    .build-chip{position:absolute;top:70px;left:50%;transform:translateX(-50%);z-index:12;background:rgba(120,80,20,.8)}
    .build-menu{position:absolute;inset:0;margin:auto;width:min(92vw,460px);height:max-content;max-height:90vh;overflow:auto;
      display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:18px;background:rgba(40,28,10,.95);color:#fff;pointer-events:auto;z-index:21;
      touch-action:pan-y;overscroll-behavior:contain}
    .build-menu h2{margin:0 0 4px;text-align:center;font-size:20px}
    .build-menu button{min-height:56px;border-radius:12px;border:0;font-size:18px;font-weight:700;background:#8d6e63;color:#fff;text-align:left;padding:0 14px}
    .build-menu button.done{background:#2e7d32}
    .build-menu button.next{background:#f57c00;outline:3px solid #ffd54f}
    .build-menu .build-stop{background:#b23b3b;text-align:center}
    .build-menu .build-close{background:#777;text-align:center}
    @media (max-height:500px){.build-menu{display:grid;grid-template-columns:1fr 1fr}.build-menu h2,.build-menu .build-close,.build-menu .build-stop{grid-column:1/-1}}
    .build-win{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;z-index:25}
    .build-win>div{pointer-events:auto;width:min(86vw,380px);padding:14px 20px;border-radius:22px;border:3px solid #fff;
      background:#ffe082;color:#3e2700;text-align:center;font:700 17px system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.45)}
    .build-medal{font-size:54px;line-height:1.1}
    .build-win b{font-size:26px}
    .build-win p{margin:6px 0}
    .build-win button{min-width:140px;min-height:56px;border-radius:16px;border:0;background:#2e7d32;color:#fff;font:800 20px system-ui,sans-serif}
  `;
  document.head.appendChild(style);
}
