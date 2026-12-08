import { Block, BLOCKS } from '../world/blocks';
import { Dim, WORLD_HEIGHT, dimAt, dimBounds } from '../world/gen/ChunkGen';
import type { World } from '../world/World';
import { dimName, type DimensionPlace } from './PortalShape';
import type { WorldDimensions } from './WorldDimensions';

type MapPlayer = { name: string; x: number };
type MapDeps = {
  world: World;
  player: { pos: { x: number; z: number } };
  remotePlayers: { list(): Iterable<MapPlayer> };
  me(): { name: string };
  dimensions(): WorldDimensions;
};

export class DimensionMap {
  private readonly canvas = document.createElement('canvas');
  private readonly context = this.canvas.getContext('2d')!;
  private image: ImageData | null = null;
  private generator: WorldDimensions | null = null;
  private readonly dirty = new Set<number>();
  private row = 0;
  // Filas en orden desde la del jugador hacia fuera (lo cercano sale primero) y paso de 2 en el mundo grande.
  private order: number[] = [];
  private step = 1;
  private title: HTMLElement | null = null;
  private roster: HTMLElement | null = null;
  private textIn = 0;
  private lastRoster = '';
  bounds = dimBounds(Dim.Main);

  constructor(private readonly deps: MapDeps) {
    deps.world.onChange((x, y, z, _block, source) => {
      // Aviso global de v0.9: y = -1 (el mundo entero cambió, por ejemplo al cargar otra partida).
      if (y < 0 && source === 'system') {
        this.generator = null;
        return;
      }
      const { x0, x1, z0, z1 } = this.bounds;
      if (x >= x0 && x < x1 && z >= z0 && z < z1) this.dirty.add(x - x0 + (z - z0) * (x1 - x0));
    });
  }

  mount(title: HTMLElement, side: HTMLElement): void {
    this.title = title;
    const list = document.createElement('p');
    list.style.cssText = 'font:600 13px/1.35 system-ui;margin:0;white-space:pre-line;overflow-wrap:anywhere';
    side.insertBefore(list, title.nextSibling);
    this.roster = list;
  }

  places(): DimensionPlace[] {
    return this.generator?.places(this.bounds.dim) ?? [];
  }

  update(dt: number, playing: boolean): void {
    if (!playing) return;
    const generator = this.deps.dimensions();
    const dim = dimAt(this.deps.player.pos.x);
    if (generator !== this.generator || dim !== this.bounds.dim) {
      this.generator = generator;
      this.bounds = dimBounds(dim);
      this.canvas.width = this.bounds.x1 - this.bounds.x0;
      this.canvas.height = this.bounds.z1 - this.bounds.z0;
      this.image = this.context.createImageData(this.canvas.width, this.canvas.height);
      this.row = 0;
      this.step = this.canvas.width > 512 ? 2 : 1;
      const rows = Math.ceil(this.canvas.height / this.step);
      const mid = Math.max(0, Math.min(rows - 1, Math.floor((this.deps.player.pos.z - this.bounds.z0) / this.step)));
      this.order = [mid];
      for (let d = 1; this.order.length < rows; d++) {
        if (mid - d >= 0) this.order.push(mid - d);
        if (mid + d < rows) this.order.push(mid + d);
      }
      this.dirty.clear();
      this.textIn = 0;
      if (this.title) this.title.textContent = dimName(dim);
    }

    this.paint(generator);
    this.textIn -= dt;
    if (this.textIn > 0) return;
    this.textIn = 0.25;
    const players = [`${this.deps.me().name} (tú) · ${dimName(dim)}`];
    for (const remote of this.deps.remotePlayers.list()) players.push(`${remote.name} · ${dimName(dimAt(remote.x))}`);
    const text = players.join('\n');
    if (this.roster && text !== this.lastRoster) this.roster.textContent = text;
    this.lastRoster = text;
  }

  draw(c: CanvasRenderingContext2D, left: number, top: number, span: number, size: number): void {
    const { x0, z0, x1, z1 } = this.bounds;
    c.imageSmoothingEnabled = false;
    c.fillStyle = '#16324a';
    c.fillRect(0, 0, size, size);
    const sx = Math.max(x0, left);
    const sz = Math.max(z0, top);
    const ex = Math.min(x1, left + span);
    const ez = Math.min(z1, top + span);
    if (!this.image || ex <= sx || ez <= sz) return;
    const k = size / span;
    c.drawImage(this.canvas, sx - x0, sz - z0, ex - sx, ez - sz,
      (sx - left) * k, (sz - top) * k, (ex - sx) * k, (ez - sz) * k);
  }

  private paint(generator: WorldDimensions): void {
    const image = this.image;
    if (!image) return;
    const { dim, x0, z0 } = this.bounds;
    const { width, height } = image;
    const budget = performance.now() + 2;
    const gen = generator.gens(dim);
    const step = this.step;
    const rows = this.order.length;
    while (this.row < rows && performance.now() < budget) {
      const z = this.order[this.row++] * step;
      for (let x = 0; x < width; x += step) {
        const sample = gen.sample(x + x0, z + z0);
        for (let dz = 0; dz < step && z + dz < height; dz++) {
          for (let dx = 0; dx < step && x + dx < width; dx++) this.pixel(image, x + dx + (z + dz) * width, sample.top, sample.h);
        }
      }
      this.context.putImageData(image, 0, 0, 0, z, width, Math.min(step, height - z));
    }
    if (this.row < rows) return;

    const world = this.deps.world;
    for (const index of this.dirty) {
      if (performance.now() >= budget) break;
      this.dirty.delete(index);
      const x = index % width;
      const z = Math.floor(index / width);
      let y = dim === Dim.Fire ? 53 : WORLD_HEIGHT - 1;
      let block = Block.Air;
      for (; y >= 0; y--) {
        block = world.get(x + x0, y, z + z0);
        if (block !== Block.Air && block !== Block.Torch) break;
      }
      this.pixel(image, index, block, y + 1);
      this.context.putImageData(image, 0, 0, x, z, 1, 1);
    }
  }

  private pixel(image: ImageData, index: number, block: Block, h: number): void {
    const color = BLOCKS[block].color;
    const shade = 0.68 + Math.min(0.42, h * 0.009);
    const i = index * 4;
    image.data[i] = ((color >> 16) & 255) * shade;
    image.data[i + 1] = ((color >> 8) & 255) * shade;
    image.data[i + 2] = (color & 255) * shade;
    image.data[i + 3] = block === Block.Air ? 0 : 255;
  }
}
