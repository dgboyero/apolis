import { Block, BLOCKS } from '../world/blocks';
import { HEIGHT, SIZE_X, SIZE_Z, WATER_LEVEL, type World } from '../world/World';
import { CHUNK, Dim, chunkIndex } from '../world/gen/ChunkGen';
import type { DimensionMap } from '../dims/DimensionMap';
import type { Player } from '../player/Player';
import type { GameContext } from '../game/GameContext';
import type { RemotePlayers } from '../net/RemotePlayers';
import { PLAYER_COLORS } from '../net/RemotePlayers';
import type { Flags } from '../net/Flags';

// Mapa (v0.8): terreno visto desde arriba en un canvas de 256 x 256 (un píxel por columna),
// minimapa en una esquina y mapa grande a pantalla completa con marcadores.
// Solo canvas 2D. El terreno se calcula una vez y luego solo cambia la columna tocada.

export interface MapDeps {
  world: World;
  player: Player;
  remotePlayers: RemotePlayers;
  flags: Flags;
  ctx: GameContext;
  me: () => { name: string; color: number };
  portals: () => Array<[number, number, number]>;
}

interface Marker {
  x: number;
  z: number;
  icon: string;
  label: string;
  color: string;
}

const LAYER = SIZE_X * SIZE_Z;
const MINI_BLOCKS = 64;
const REDRAW = 0.25;
const DISCOVER_RADIUS = 24;
const STYLE_ID = 'map-styles';
// Modo del mapa: cerrado, pequeño (minimapa) o grande. Se recuerda, la primera vez cerrado.
type MapMode = 'closed' | 'small' | 'big';
const MODE_KEY = 'apolis.mapMode';
// Lugares que se mueven o que ya se ven como aldea: no son sitios para descubrir.
const SKIP_PLACES = new Set(['village', 'santa', 'shop_armor', 'shop_tools', 'shop_food']);

// Nombre corto y emoji de cada sitio de ctx.places.
function placeInfo(key: string): [string, string] {
  const n = key.match(/\d+$/)?.[0] ?? '';
  if (key.startsWith('dungeon')) return ['🏰', `Mazmorra ${n}`];
  if (key.startsWith('maze')) return ['🌀', `Laberinto ${n}`];
  if (key.startsWith('xmas')) return ['🎄', 'Navidad'];
  if (key.startsWith('halloween')) return ['🎃', 'Halloween'];
  const names: Record<string, [string, string]> = {
    palace: ['👑', 'Palacio'],
    kings: ['⭐', 'Reyes Magos'],
    farm_corral: ['🐄', 'Granja'],
    shipping_bin: ['📦', 'Caja de venta'],
    secret: ['❓', 'Sitio secreto'],
    starter_cave: ['⛏️', 'Cueva'],
    cole: ['🏫', 'El cole'],
  };
  return names[key] ?? ['📍', key];
}

const css = (color: number) => '#' + color.toString(16).padStart(6, '0');

// Colores de cada bloque en RGB para escribir píxeles rápido.
const PALETTE: Array<[number, number, number]> = [];
for (const key of Object.keys(BLOCKS)) {
  const b = Number(key) as Block;
  const c = BLOCKS[b].color;
  PALETTE[b] = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
}

export class MapView {
  readonly terrainCanvas = document.createElement('canvas');
  private readonly terrain: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly heights = new Uint8Array(LAYER);
  private dirty: [number, number, number, number] | null = null;
  private rebuildRow = -1;

  private readonly mini: HTMLCanvasElement;
  private readonly miniCtx: CanvasRenderingContext2D;
  private readonly button: HTMLButtonElement;
  private readonly overlay: HTMLDivElement;
  private readonly big: HTMLCanvasElement;
  private readonly bigCtx: CanvasRenderingContext2D;

  private readonly discovered = new Set<string>();
  private visible = false;
  private mode: MapMode = loadMode();
  private beforeBig: MapMode = 'closed';
  private zoom = 1;
  private readonly pinch = new Map<number, [number, number]>();
  private pinchStart = 0;
  private pinchZoom = 1;
  private redrawTimer = 0;
  private discoverTimer = 0;
  private bigTimer = 0;

  // v0.9.1: mapa del mundo entero (1024 x 1024) y de cada dimensión. El núcleo 0..255 se pinta encima con detalle.
  dimMap: DimensionMap | null = null;
  private zoomed = false;

  // Medidas para pruebas: coste del cálculo inicial y de update.
  readonly stats = { initMs: 0, rebuildMs: 0, updateMs: 0, updates: 0, columns: 0 };

  constructor(private readonly deps: MapDeps) {
    this.terrainCanvas.width = SIZE_X;
    this.terrainCanvas.height = SIZE_Z;
    this.terrain = this.terrainCanvas.getContext('2d')!;
    this.image = this.terrain.createImageData(SIZE_X, SIZE_Z);
    const t0 = performance.now();
    // v0.9: el terreno se calcula por filas en varios frames para no frenar el arranque.
    this.rebuildRow = 0;
    this.stats.initMs = performance.now() - t0;

    // Al cargar un trozo del núcleo se repinta su franja (las estructuras no salen en la muestra barata).
    deps.world.onChunkChange((cx, cz, loaded) => {
      if (!loaded || cx < 0 || cx >= SIZE_X / CHUNK || cz < 0 || cz >= SIZE_Z / CHUNK) return;
      const row = cz * CHUNK;
      this.rebuildRow = this.rebuildRow < 0 ? row : Math.min(row, this.rebuildRow);
    });
    deps.world.onChange((x, y, z) => {
      if (x >= 0 && (x >= SIZE_X || z < 0 || z >= SIZE_Z)) return;
      if (x < 0 && y >= 0) return;
      if (y < 0) {
        // Cambió todo el mundo: se rehace por filas en varios frames.
        this.rebuildRow = 0;
        return;
      }
      this.computeColumn(x, z);
      if (z + 1 < SIZE_Z) this.computeColumn(x, z + 1);
      this.markDirty(x, z, x, Math.min(SIZE_Z - 1, z + 1));
    });

    injectStyles();
    const hud = deps.ctx.hud;
    this.mini = document.createElement('canvas');
    this.mini.id = 'minimap';
    this.mini.setAttribute('role', 'button');
    this.mini.setAttribute('aria-label', 'Abrir el mapa');
    this.mini.hidden = true;
    this.miniCtx = this.mini.getContext('2d')!;
    this.button = document.createElement('button');
    this.button.id = 'btn-map';
    this.button.type = 'button';
    this.button.textContent = '🗺️';
    this.button.title = 'Mapa';
    this.button.hidden = true;
    // Un solo botón que cicla: cerrado, pequeño y grande. Tocar el minimapa lo abre en grande.
    this.button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setMode(this.mode === 'closed' ? 'small' : this.mode === 'small' ? 'big' : 'closed');
      // Por el botón el ciclo sigue: al cerrar el grande queda cerrado. Desde el minimapa vuelve al pequeño.
      if (this.mode === 'big') this.beforeBig = 'closed';
    });
    this.mini.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.open();
    });
    hud.append(this.mini, this.button);

    this.overlay = document.createElement('div');
    this.overlay.id = 'map-overlay';
    this.overlay.hidden = true;
    this.big = document.createElement('canvas');
    this.bigCtx = this.big.getContext('2d')!;
    const side = document.createElement('div');
    side.className = 'map-side';
    const title = document.createElement('b');
    title.textContent = 'Mapa del mundo';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'map-close';
    close.textContent = '✕ Cerrar';
    close.setAttribute('aria-label', 'Cerrar el mapa');
    close.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.close();
    });
    const zoomRow = document.createElement('div');
    zoomRow.className = 'map-zoom';
    const zoomBtn = (text: string, label: string, f: number) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.setAttribute('aria-label', label);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.setZoom(this.zoom * f);
      });
      return b;
    };
    zoomRow.append(zoomBtn('−', 'Alejar', 1 / 1.6), zoomBtn('+', 'Acercar', 1.6));
    side.append(title, zoomRow, close);
    this.sideTitle = title;
    // Pellizco con dos dedos para acercar o alejar.
    this.big.addEventListener('pointerdown', (e) => {
      this.pinch.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.pinch.size === 2) {
        this.pinchStart = this.pinchDistance();
        this.pinchZoom = this.zoom;
      }
    });
    this.big.addEventListener('pointermove', (e) => {
      if (!this.pinch.has(e.pointerId)) return;
      this.pinch.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.pinch.size === 2 && this.pinchStart > 0) this.setZoom(this.pinchZoom * (this.pinchDistance() / this.pinchStart));
    });
    for (const name of ['pointerup', 'pointercancel', 'pointerleave']) {
      this.big.addEventListener(name, (e) => this.pinch.delete((e as PointerEvent).pointerId));
    }
    this.overlay.append(this.big, side);
    // Que ningún toque llegue al juego mientras el mapa está abierto.
    this.overlay.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.appendChild(this.overlay);

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'Escape' && this.isOpen) this.close();
      else if (e.code === 'KeyM' && this.visible) this.setMode(this.mode === 'closed' ? 'small' : this.mode === 'small' ? 'big' : 'closed');
    });
    addEventListener('resize', () => {
      if (this.isOpen) this.drawBig();
    });
  }

  private sideTitle: HTMLElement | null = null;

  // Conecta el mapa de zonas y dimensiones (src/dims/DimensionMap.ts): título y lista de quién está en cada sitio.
  attachDimensions(map: DimensionMap): void {
    this.dimMap = map;
    if (this.sideTitle) map.mount(this.sideTitle, this.sideTitle.parentElement!);
  }

  // Rectángulo del mundo donde está el jugador.
  private area(): { x0: number; z0: number; x1: number; z1: number; main: boolean } {
    const b = this.dimMap?.bounds;
    if (!b) return { x0: 0, z0: 0, x1: SIZE_X, z1: SIZE_Z, main: true };
    return { x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, main: b.dim === Dim.Main };
  }

  // Pinta el terreno de [left, left + span) x [top, top + span) en el canvas de lado size.
  private drawTerrain(c: CanvasRenderingContext2D, left: number, top: number, span: number, size: number): void {
    const a = this.area();
    if (this.dimMap) this.dimMap.draw(c, left, top, span, size);
    else {
      c.fillStyle = '#16324a';
      c.fillRect(0, 0, size, size);
    }
    if (!a.main) return;
    const k = size / span;
    const sx = Math.max(0, left), sz = Math.max(0, top);
    const ex = Math.min(SIZE_X, left + span), ez = Math.min(SIZE_Z, top + span);
    if (ex > sx && ez > sz) {
      c.imageSmoothingEnabled = false;
      c.drawImage(this.terrainCanvas, sx, sz, ex - sx, ez - sz, (sx - left) * k, (sz - top) * k, (ex - sx) * k, (ez - sz) * k);
    }
  }

  get isOpen(): boolean {
    return !this.overlay.hidden;
  }

  get currentMode(): MapMode {
    return this.mode;
  }

  open(): void {
    if (!this.visible || this.isOpen) return;
    this.setMode('big');
  }

  // Al cerrar el grande se vuelve a como estaba antes (pequeño o cerrado).
  close(): void {
    if (this.mode === 'big') this.setMode(this.beforeBig);
  }

  setMode(mode: MapMode): void {
    if (mode === 'big' && this.mode !== 'big') this.beforeBig = this.mode === 'small' ? 'small' : 'closed';
    this.mode = mode;
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      // Sin guardado se puede jugar igual.
    }
    this.applyMode();
  }

  private applyMode(): void {
    const big = this.visible && this.mode === 'big';
    if (big && this.overlay.hidden) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.overlay.hidden = false;
      this.bigTimer = REDRAW;
      this.drawBig();
    } else if (!big) this.overlay.hidden = true;
    this.mini.hidden = !this.visible || this.mode !== 'small';
    this.button.hidden = !this.visible;
    this.button.classList.toggle('on', this.mode !== 'closed');
    this.redrawTimer = 0;
  }

  private setZoom(z: number): void {
    // Con el mundo entero se puede alejar hasta verlo todo y acercar hasta unos 48 bloques.
    const span = this.area().x1 - this.area().x0;
    this.zoom = Math.max(1, Math.min(span / 48, z));
    if (this.isOpen) this.drawBig();
  }

  private pinchDistance(): number {
    const [a, b] = [...this.pinch.values()];
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
  }

  // Llamar cada frame. playing: si se está jugando (muestra u oculta el minimapa y el botón).
  update(dt: number, playing: boolean): void {
    const t0 = performance.now();
    if (playing !== this.visible) {
      this.visible = playing;
      this.applyMode();
    }
    if (this.rebuildRow >= 0) this.rebuildStep();
    this.dimMap?.update(dt, playing && (this.mode !== 'closed' || this.isOpen));
    if (this.dirty) this.flush();
    if (playing) {
      if ((this.discoverTimer -= dt) <= 0) {
        this.discoverTimer = 1;
        this.discover();
      }
      if (this.mode === 'small' && (this.redrawTimer -= dt) <= 0) {
        this.redrawTimer = REDRAW;
        this.drawMini();
      }
      if (this.isOpen && (this.bigTimer -= dt) <= 0) {
        this.bigTimer = REDRAW;
        this.drawBig();
      }
    }
    this.stats.updateMs += performance.now() - t0;
    this.stats.updates++;
  }

  // Sitios descubiertos, para el guardado (extras.discovered).
  serialize(): string[] {
    return [...this.discovered];
  }

  deserialize(data: unknown): void {
    this.discovered.clear();
    if (!Array.isArray(data)) return;
    for (const key of data.slice(0, 200)) if (typeof key === 'string' && key.length <= 40) this.discovered.add(key);
  }

  isDiscovered(key: string): boolean {
    return this.discovered.has(key);
  }

  // Marcadores que añaden otros módulos (estrellas encontradas).
  readonly extraMarkers = new Set<() => Marker[]>();

  // Marcadores actuales (también sirven para las pruebas).
  markers(): Marker[] {
    const { ctx, flags, remotePlayers } = this.deps;
    const list: Marker[] = [];
    this.extraMarkers.forEach((fn) => list.push(...fn()));
    // Los portales están en fila y muy juntos: un solo marcador en el del medio.
    const portals = this.deps.portals();
    const mid = portals[Math.floor(portals.length / 2)];
    if (mid) list.push({ x: mid[0], z: mid[2], icon: '🌀', label: 'Portales', color: '#ffffff' });
    const village = ctx.places.get('village');
    if (village) list.push({ x: village.x, z: village.z, icon: '🏘️', label: 'Aldea', color: '#ffd54f' });
    for (const key of this.discovered) {
      const p = ctx.places.get(key);
      if (!p || SKIP_PLACES.has(key)) continue;
      const [icon, label] = placeInfo(key);
      list.push({ x: p.x, z: p.z, icon, label, color: '#ffffff' });
    }
    for (const f of flags.list()) {
      list.push({ x: f.x + 0.5, z: f.z + 0.5, icon: '🚩', label: f.name, color: css(PLAYER_COLORS[f.c] ?? PLAYER_COLORS[0]) });
    }
    for (const r of remotePlayers.list()) list.push({ x: r.x, z: r.z, icon: '', label: r.name, color: css(r.color) });
    return list;
  }

  // ---- Terreno ----

  private computeRow(z: number): void {
    for (let x = 0; x < SIZE_X; x++) this.computeColumn(x, z);
  }

  // Color del bloque más alto de la columna, con sombra por altura y por relieve.
  private computeColumn(x: number, z: number): void {
    // v0.9: lee el trozo si está cargado y, si no, la muestra barata del generador (no genera nada).
    const world = this.deps.world;
    const vox = world.getLoadedChunk(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    const sample = vox ? null : world.sample(x, z);
    const read = (yy: number): Block => vox ? vox[chunkIndex(x % CHUNK, yy, z % CHUNK)] as Block
      : yy < sample!.h - 1 ? Block.Stone : yy === sample!.h - 1 ? sample!.top : yy < WATER_LEVEL ? Block.Water : Block.Air;
    const base = x + z * SIZE_X;
    let y = HEIGHT - 1;
    let b = Block.Air;
    for (; y >= 0; y--) {
      b = read(y);
      if (b !== Block.Air && b !== Block.Torch) break;
    }
    if (y < 0) y = 0;
    this.heights[base] = y;
    const [r0, g0, b0] = PALETTE[b] ?? PALETTE[Block.Stone];
    let shade: number;
    if (b === Block.Water) {
      // Agua más oscura cuanto más honda.
      let depth = 0;
      while (depth < 8 && y - depth - 1 >= 0 && read(y - depth - 1) === Block.Water) depth++;
      shade = 1.15 - depth * 0.06;
    } else {
      shade = 0.72 + (0.5 * Math.max(0, y - WATER_LEVEL + 4)) / HEIGHT;
      if (z > 0) {
        const north = this.heights[base - SIZE_X];
        if (y > north) shade *= 1.12;
        else if (y < north) shade *= 0.86;
      }
    }
    const i = base * 4;
    const px = this.image.data;
    px[i] = Math.min(255, r0 * shade);
    px[i + 1] = Math.min(255, g0 * shade);
    px[i + 2] = Math.min(255, b0 * shade);
    px[i + 3] = 255;
    this.stats.columns++;
  }

  private markDirty(x0: number, z0: number, x1: number, z1: number): void {
    const d = this.dirty;
    if (!d) this.dirty = [x0, z0, x1, z1];
    else {
      d[0] = Math.min(d[0], x0);
      d[1] = Math.min(d[1], z0);
      d[2] = Math.max(d[2], x1);
      d[3] = Math.max(d[3], z1);
    }
  }

  private flush(): void {
    const [x0, z0, x1, z1] = this.dirty!;
    this.dirty = null;
    this.terrain.putImageData(this.image, 0, 0, x0, z0, x1 - x0 + 1, z1 - z0 + 1);
  }

  // Rehace filas durante unos 3 ms por frame hasta terminar.
  private rebuildStep(): void {
    const t0 = performance.now();
    const start = this.rebuildRow;
    while (this.rebuildRow < SIZE_Z && performance.now() - t0 < 3) this.computeRow(this.rebuildRow++);
    this.markDirty(0, start, SIZE_X - 1, this.rebuildRow - 1);
    this.stats.rebuildMs += performance.now() - t0;
    if (this.rebuildRow >= SIZE_Z) this.rebuildRow = -1;
  }

  private discover(): void {
    const pos = this.deps.player.pos;
    this.deps.ctx.places.forEach((p, key) => {
      if (this.discovered.has(key) || SKIP_PLACES.has(key)) return;
      if (Math.hypot(p.x - pos.x, p.z - pos.z) < DISCOVER_RADIUS) this.discovered.add(key);
    });
  }

  // ---- Dibujo ----

  private fitCanvas(canvas: HTMLCanvasElement, size: number): number {
    const ratio = Math.min(2, devicePixelRatio || 1);
    const px = Math.max(1, Math.round(size * ratio));
    if (canvas.width !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    return ratio;
  }

  private drawMini(): void {
    const size = this.mini.clientWidth || 120;
    const ratio = this.fitCanvas(this.mini, size);
    const c = this.miniCtx;
    const w = this.mini.width;
    const pos = this.deps.player.pos;
    const left = pos.x - MINI_BLOCKS / 2;
    const top = pos.z - MINI_BLOCKS / 2;
    const k = w / MINI_BLOCKS;
    c.imageSmoothingEnabled = false;
    this.drawTerrain(c, left, top, MINI_BLOCKS, w);
    c.font = `${Math.round(13 * ratio)}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const m of this.markers()) {
      const mx = (m.x - left) * k, mz = (m.z - top) * k;
      if (mx < 0 || mz < 0 || mx > w || mz > w) continue;
      if (m.icon) c.fillText(m.icon, mx, mz);
      else this.dot(c, mx, mz, 5 * ratio, m.color);
    }
    const me = this.deps.me();
    this.arrow(c, w / 2, w / 2, 9 * ratio, css(PLAYER_COLORS[me.color] ?? PLAYER_COLORS[0]));
    // Norte arriba.
    c.font = `bold ${Math.round(12 * ratio)}px system-ui, sans-serif`;
    this.label(c, 'N', w / 2, 9 * ratio, ratio);
  }

  private drawBig(): void {
    const side = innerWidth > innerHeight ? 170 : 0;
    const size = Math.max(160, Math.min(innerHeight - 24, innerWidth - side - 24));
    this.big.style.width = this.big.style.height = `${size}px`;
    const ratio = this.fitCanvas(this.big, size);
    const c = this.bigCtx;
    const w = this.big.width;
    // Con zoom se ve una parte del mundo centrada en el jugador. Al abrirlo la primera vez, unos 256 bloques.
    const a = this.area();
    const span = a.x1 - a.x0;
    if (!this.zoomed) {
      this.zoomed = true;
      this.zoom = Math.max(1, span / 256);
    }
    this.zoom = Math.max(1, Math.min(span / 48, this.zoom));
    const view = span / this.zoom;
    const pos0 = this.deps.player.pos;
    const left = Math.max(a.x0, Math.min(a.x1 - view, pos0.x - view / 2));
    const top = Math.max(a.z0, Math.min(a.z1 - view, pos0.z - view / 2));
    const k = w / view;
    c.imageSmoothingEnabled = false;
    this.drawTerrain(c, left, top, view, w);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const iconSize = Math.round(Math.max(16, Math.min(24, size / 18)) * ratio);
    const textSize = Math.round(13 * ratio);
    const markers = this.markers();
    c.font = `${iconSize}px system-ui, sans-serif`;
    const X = (x: number) => (x - left) * k, Z = (z: number) => (z - top) * k;
    for (const m of markers) {
      if (m.icon) c.fillText(m.icon, X(m.x), Z(m.z));
      else this.dot(c, X(m.x), Z(m.z), 8 * ratio, m.color);
    }
    const pos = this.deps.player.pos;
    const me = this.deps.me();
    const color = css(PLAYER_COLORS[me.color] ?? PLAYER_COLORS[0]);
    this.arrow(c, X(pos.x), Z(pos.z), 13 * ratio, color);
    // Nombres: primero el tuyo y luego del más importante al menos. Si uno pisa a otro, se prueba encima y si no, se omite.
    const taken: Array<[number, number, number, number]> = [];
    const place = (text: string, x: number, y: number, up: number, fill: string, px: number): void => {
      if (!text) return;
      c.font = `bold ${px}px system-ui, sans-serif`;
      const w2 = c.measureText(text).width / 2 + 2, h2 = px * 0.6;
      for (const cy of [y, up]) {
        const box: [number, number, number, number] = [x - w2, cy - h2, x + w2, cy + h2];
        if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
        taken.push(box);
        this.label(c, text, x, cy, ratio, fill);
        return;
      }
    };
    place(`${me.name} (tú)`, X(pos.x), Z(pos.z) + 22 * ratio, Z(pos.z) - 22 * ratio, '#fff', Math.round(15 * ratio));
    for (let i = markers.length - 1; i >= 0; i--) {
      const m = markers[i];
      const mx = X(m.x), mz = Z(m.z);
      if (mx < 0 || mz < 0 || mx > w || mz > w) continue;
      place(m.label, mx, mz + iconSize * 0.85, mz - iconSize * 0.85, m.icon ? '#fff' : m.color, textSize);
    }
    c.font = `bold ${Math.round(16 * ratio)}px system-ui, sans-serif`;
    this.label(c, 'N', w / 2, 12 * ratio, ratio);
  }

  private dot(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
    c.lineWidth = Math.max(1.5, r / 3);
    c.strokeStyle = '#fff';
    c.stroke();
  }

  // Flecha del jugador: yaw 0 mira al norte (z negativa, arriba en el mapa).
  private arrow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
    c.save();
    c.translate(x, y);
    c.rotate(-this.deps.player.yaw);
    c.beginPath();
    c.moveTo(0, -r);
    c.lineTo(r * 0.75, r * 0.8);
    c.lineTo(0, r * 0.35);
    c.lineTo(-r * 0.75, r * 0.8);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    c.lineWidth = Math.max(2, r / 4);
    c.strokeStyle = '#fff';
    c.stroke();
    c.restore();
  }

  private label(c: CanvasRenderingContext2D, text: string, x: number, y: number, ratio: number, color = '#fff'): void {
    c.lineWidth = 3 * ratio;
    c.strokeStyle = 'rgba(0,0,0,.8)';
    c.strokeText(text, x, y);
    c.fillStyle = color;
    c.fillText(text, x, y);
  }
}

function loadMode(): MapMode {
  try {
    const m = localStorage.getItem(MODE_KEY);
    // El grande no se abre solo al entrar: vuelve como pequeño.
    return m === 'small' || m === 'big' ? 'small' : 'closed';
  } catch {
    return 'closed';
  }
}

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  // Escritorio y pantallas altas: a la derecha del libro y del altavoz.
  // Móvil en horizontal: a la derecha del altavoz, que allí sube junto al libro.
  style.textContent = `
    #minimap{position:absolute;left:80px;top:120px;width:130px;height:130px;box-sizing:border-box;border-radius:14px;
      border:3px solid rgba(255,255,255,.85);background:#16324a;box-shadow:0 2px 8px rgba(0,0,0,.4);pointer-events:auto;
      touch-action:manipulation;cursor:pointer;z-index:14}
    #btn-map{position:absolute;left:218px;top:120px;width:56px;height:56px;padding:0;border-radius:14px;
      border:2px solid rgba(255,255,255,.6);background:rgba(0,0,0,.4);font-size:28px;pointer-events:auto;
      touch-action:manipulation;cursor:pointer;z-index:14}
    #minimap[hidden],#btn-map[hidden],#map-overlay[hidden]{display:none}
    @media (max-height:500px){
      body.touch #minimap{left:148px;width:120px;height:120px;top:130px}
      body.touch #btn-map{left:276px;top:130px}
    }
    #hud:has(.hunt-map:not([hidden])) #minimap{display:none}
    #hud:has(.hunt-map:not([hidden])) #btn-map{left:366px}
    #map-overlay{position:fixed;inset:0;z-index:28;display:flex;align-items:center;justify-content:center;gap:16px;
      padding:12px;box-sizing:border-box;background:rgba(10,22,34,.94);touch-action:none;pointer-events:auto}
    #map-overlay canvas{border-radius:12px;border:3px solid #fff;image-rendering:pixelated}
    .map-side{display:flex;flex-direction:column;align-items:center;gap:16px;color:#fff;font:700 20px system-ui,sans-serif;
      text-align:center;width:160px}
    .map-close{min-width:150px;min-height:64px;border-radius:16px;border:3px solid #fff;background:#c0392b;color:#fff;
      font:800 22px system-ui,sans-serif;touch-action:manipulation;cursor:pointer}
    .map-zoom{display:flex;gap:10px}
    .map-zoom button{width:64px;height:64px;border-radius:16px;border:3px solid #fff;background:#3d5afe;color:#fff;
      font:800 32px system-ui,sans-serif;touch-action:manipulation;cursor:pointer}
    #map-overlay canvas{touch-action:none}
    #minimap{opacity:.85}
    #btn-map.on{background:rgba(61,90,254,.85)}
    @media (orientation:portrait){#map-overlay{flex-direction:column}}
  `;
  document.head.appendChild(style);
}
