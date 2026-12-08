import { Block, BLOCKS, isCropBlock } from './blocks';
import {
  Biome, CHUNK, CHUNK_VOLUME, SEA_LEVEL, WORLD_HEIGHT, chunkIndex, dimAt, inDimBounds,
  type ChunkGen, type ColumnSample, type Dim,
} from './gen/ChunkGen';
import { FlatGen } from './gen/FlatGen';
import {
  REGION_CHUNKS, chunkKey, chunkX, chunkZ, decodeRegions, encodeRegions,
  type RegionDelta, type RegionInput, type RegionRef,
} from './WorldRegions';

export const SIZE_X = 256;
export const SIZE_Z = 256;
export const HEIGHT = WORLD_HEIGHT;
export const WATER_LEVEL = SEA_LEVEL;

export type ChangeSource = 'local' | 'remote' | 'system' | 'system-save';
type GeneratorFactory = (dim: Dim) => ChunkGen;
type ChangeListener = (x: number, y: number, z: number, b: Block, source: ChangeSource) => void;
type ChunkListener = (cx: number, cz: number, loaded: boolean) => void;

interface Point {
  x: number;
  z: number;
}

interface PrefetchPlan {
  signature: string;
  wanted: Set<number>;
  spare: Iterator<number>;
  next: Iterator<number>;
}

export interface RayHit {
  hit: [number, number, number];
  prev: [number, number, number];
}

const defaultGenerators = (seed: number): GeneratorFactory => (dim) => new FlatGen(seed, dim);
const toChunk = ({ x, z }: Point): Point => ({ x: Math.floor(x / CHUNK), z: Math.floor(z / CHUNK) });
const regionOf = (c: number): number => Math.floor(c / REGION_CHUNKS);

export class World {
  private currentSeed: number;
  private gens: GeneratorFactory;
  private readonly maxLoaded: number;
  private readonly generators = new Map<Dim, ChunkGen>();
  private readonly chunks = new Map<number, Uint8Array>();
  private readonly evictable = new Set<number>();
  private readonly pinned = new Set<number>();
  private readonly regions = new Map<number, RegionDelta>();
  private readonly dirty = new Map<number, RegionRef>();
  private readonly listeners: ChangeListener[] = [];
  private readonly chunkListeners: ChunkListener[] = [];
  private lastX = 0;
  private lastZ = 0;
  private lastChunk: Uint8Array | undefined;
  private plan: PrefetchPlan | undefined;
  private baselineDepth = 0;
  private baselineChanged = false;

  constructor(seed = 1234, gens = defaultGenerators(seed), maxLoaded = 900) {
    this.currentSeed = seed;
    this.gens = gens;
    this.maxLoaded = Number.isFinite(maxLoaded) ? Math.max(1, Math.floor(maxLoaded)) : 900;
  }

  get seed(): number {
    return this.currentSeed;
  }

  reset(seed: number, gens = defaultGenerators(seed)): void {
    if (this.baselineDepth !== 0) throw new Error('La base del mundo está abierta');
    this.currentSeed = seed;
    this.gens = gens;
    this.generators.clear();
    this.chunks.clear();
    this.evictable.clear();
    this.pinned.clear();
    this.regions.clear();
    this.dirty.clear();
    this.lastChunk = undefined;
    this.plan = undefined;
    this.notifyAll();
  }

  inBounds(x: number, y: number, z: number): boolean {
    return Number.isInteger(x) && Number.isInteger(z) && Number.isInteger(y) &&
      y >= 0 && y < HEIGHT && inDimBounds(x, z);
  }

  get(x: number, y: number, z: number): Block {
    if (y < 0) return Block.Stone;
    if (y >= HEIGHT) return Block.Air;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const vox = this.getChunk(cx, cz);
    return vox?.[chunkIndex(x - cx * CHUNK, y, z - cz * CHUNK)] as Block ?? Block.Air;
  }

  set(x: number, y: number, z: number, b: Block, notify = true, source: ChangeSource = 'local'): void {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z) || y < 0 || y >= HEIGHT) return;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const vox = this.getChunk(cx, cz);
    if (!vox) return;
    const key = chunkKey(cx, cz);
    const index = chunkIndex(x - cx * CHUNK, y, z - cz * CHUNK);
    const old = vox[index] as Block;

    if (this.baselineDepth > 0) {
      if (this.evictable.delete(key)) {
        this.pinned.add(key);
        this.plan = undefined;
      }
      vox[index] = b;
      this.baselineChanged ||= old !== b;
      return;
    }

    // Los cambios de sistema existentes también forman parte de la partida.
    if (old !== b) {
      const rx = regionOf(cx);
      const rz = regionOf(cz);
      const id = chunkKey(rx, rz);
      let region = this.regions.get(id);
      const dim = region?.dim ?? dimAt(x);
      if (!region) {
        region = { dim, rx, rz, chunks: new Map() };
        this.regions.set(id, region);
      }
      let edits = region.chunks.get(key);
      if (!edits) {
        edits = new Map();
        region.chunks.set(key, edits);
      }
      const base = edits.get(index)?.base ?? old;
      if (b === base) edits.delete(index);
      else edits.set(index, { block: b, base });
      if (edits.size === 0) region.chunks.delete(key);
      if (region.chunks.size === 0) this.regions.delete(id);
      this.dirty.set(id, { dim, rx, rz });
      vox[index] = b;
    }

    if (notify) for (const listener of this.listeners) listener(x, y, z, b, source);
  }

  isSolid(x: number, y: number, z: number): boolean {
    if (y < 0) return true;
    if (y >= HEIGHT) return !inDimBounds(x, z);
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const vox = this.getChunk(cx, cz);
    if (!vox) return true;
    return BLOCKS[vox[chunkIndex(x - cx * CHUNK, y, z - cz * CHUNK)] as Block].solid;
  }

  surfaceHeight(x: number, z: number): number {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const vox = this.getChunk(cx, cz);
    if (!vox) return HEIGHT;
    const column = chunkIndex(x - cx * CHUNK, 0, z - cz * CHUNK);
    for (let y = HEIGHT - 1; y >= 0; y--) {
      if (BLOCKS[vox[column + y * CHUNK * CHUNK] as Block].solid) return y + 1;
    }
    return 0;
  }

  sample(x: number, z: number): ColumnSample {
    if (!inDimBounds(x, z)) return { h: 0, biome: Biome.Ocean, top: Block.Air };
    return this.generator(dimAt(x)).sample(x, z);
  }

  beginBaseline(): void {
    if (this.baselineDepth++ !== 0) return;
    this.baselineChanged = false;
    for (const [key, vox] of this.chunks) {
      const edits = this.editsFor(key, chunkX(key), chunkZ(key));
      if (!edits) continue;
      for (const [index, edit] of edits) {
        if (edit.base !== undefined) vox[index] = edit.base;
      }
    }
  }

  endBaseline(): void {
    if (this.baselineDepth === 0) throw new Error('La base del mundo está cerrada');
    if (--this.baselineDepth !== 0) return;
    for (const [key, vox] of this.chunks) this.applyEdits(key, chunkX(key), chunkZ(key), vox);
    if (this.baselineChanged) this.notifyAll();
  }

  onChange(fn: ChangeListener): void {
    this.listeners.push(fn);
  }

  onChunkChange(fn: ChunkListener): void {
    this.chunkListeners.push(fn);
  }

  notifyAll(): void {
    if (this.baselineDepth > 0) {
      this.baselineChanged = true;
      return;
    }
    // La altura negativa distingue el aviso de un bloque con x igual a menos uno.
    for (const listener of this.listeners) listener(-1, -1, 0, Block.Air, 'system');
  }

  getLoadedChunk(cx: number, cz: number): Uint8Array | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  forEachLoadedChunk(fn: (cx: number, cz: number, vox: Uint8Array) => void): void {
    for (const [key, vox] of this.chunks) fn(chunkX(key), chunkZ(key), vox);
  }

  // Recorre los bloques de los trozos cargados que cumplen la condición (solo para avisos globales, no cada frame).
  forEachBlock(pred: (b: Block) => boolean, fn: (x: number, y: number, z: number, b: Block) => void): void {
    for (const [key, vox] of this.chunks) {
      const x0 = chunkX(key) * CHUNK, z0 = chunkZ(key) * CHUNK;
      for (let i = 0; i < vox.length; i++) {
        const b = vox[i] as Block;
        if (b === Block.Air || !pred(b)) continue;
        fn(x0 + (i % CHUNK), Math.floor(i / (CHUNK * CHUNK)), z0 + (Math.floor(i / CHUNK) % CHUNK), b);
      }
    }
  }

  forEachModified(fn: (x: number, y: number, z: number, b: Block) => void): void {
    for (const region of this.regions.values()) {
      for (const [key, edits] of region.chunks) {
        const x = chunkX(key) * CHUNK;
        const z = chunkZ(key) * CHUNK;
        for (const [index, edit] of edits) {
          const y = Math.floor(index / (CHUNK * CHUNK));
          const lz = Math.floor(index / CHUNK) % CHUNK;
          fn(x + index % CHUNK, y, z + lz, edit.block);
        }
      }
    }
  }

  keepAround(points: readonly Point[], radius: number): void {
    const centers = points.map(toChunk);
    const limit = (Math.max(0, radius) + 2) ** 2;
    for (const key of this.evictable) {
      const cx = chunkX(key);
      const cz = chunkZ(key);
      if (!centers.some(({ x, z }) => (cx - x) ** 2 + (cz - z) ** 2 <= limit)) this.unload(key);
    }
  }

  prefetch(points: readonly Point[], radius: number, budgetMs: number): void {
    if (!(budgetMs > 0) || points.length === 0 || !Number.isFinite(radius)) return;
    const deadline = performance.now() + budgetMs;
    const centers = points.map(toChunk);
    const r = Math.max(0, Math.min(64, Math.floor(radius)));
    const signature = `${r}:${centers.map(({ x, z }) => `${x},${z}`).join(':')}`;
    if (this.plan?.signature !== signature) this.plan = this.makePlan(centers, r, signature);
    const plan = this.plan;

    // Un trozo se genera completo antes de volver a comprobar el reloj.
    while (performance.now() < deadline) {
      const next = plan.next.next();
      if (next.done) return;
      const key = next.value;
      if (this.chunks.has(key)) continue;
      const cx = chunkX(key);
      const cz = chunkZ(key);
      if (this.chunks.size >= this.maxLoaded) {
        let spare = plan.spare.next();
        while (!spare.done && !this.evictable.has(spare.value)) spare = plan.spare.next();
        if (!spare.done) this.unload(spare.value);
        else if (!this.isPinned(key, cx, cz)) continue;
      }
      this.getChunk(cx, cz);
    }
  }

  exportDiff(dim?: Dim): Uint8Array {
    return encodeRegions([...this.regions.values()].filter((region) => dim === undefined || region.dim === dim));
  }

  exportRegion(dim: Dim, rx: number, rz: number): Uint8Array {
    const region = this.regions.get(chunkKey(rx, rz));
    return encodeRegions([region?.dim === dim ? region : { dim, rx, rz, chunks: new Map() }]);
  }

  importDiff(bytes: Uint8Array, prepare: () => boolean = () => true): boolean {
    const regions = decodeRegions(bytes);
    if (!prepare()) return false;
    this.installRegions(regions, false);
    return true;
  }

  // Sustituye todos los cambios de los jugadores por otros sin tocar la base (aldea, estructuras, portales).
  // Para el invitado que se vuelve a unir al mismo mundo con la partida ya montada.
  replaceDiff(bytes: Uint8Array, prepare: () => boolean = () => true): boolean {
    const regions = decodeRegions(bytes);
    if (!prepare()) return false;
    if (this.baselineDepth !== 0) throw new Error('La base del mundo está abierta');
    for (const region of this.regions.values()) {
      for (const [key, edits] of region.chunks) {
        const vox = this.chunks.get(key);
        if (!vox) continue;
        for (const [index, edit] of edits) {
          if (edit.base !== undefined) vox[index] = edit.base;
        }
      }
    }
    for (const id of this.regions.keys()) {
      const r = this.regions.get(id)!;
      this.dirty.set(id, { dim: r.dim, rx: r.rx, rz: r.rz });
    }
    this.regions.clear();
    this.installRegions(regions, false);
    this.lastChunk = undefined;
    if (regions.length === 0) this.notifyAll();
    return true;
  }

  importRegion(dim: Dim, rx: number, rz: number, bytes: Uint8Array): void {
    this.installRegions([this.readRegion({ dim, rx, rz, bytes })], false);
  }

  importSavedRegions(inputs: readonly RegionInput[], prepare: () => boolean): boolean {
    const regions = inputs.map((input) => this.readRegion(input));
    if (!prepare()) return false;
    this.installRegions(regions, true);
    return true;
  }

  dirtyRegions(): ReadonlySet<RegionRef> {
    return new Set(this.dirty.values());
  }

  markSaved(regions: Iterable<RegionRef> = this.dirty.values()): void {
    for (const region of regions) {
      const id = chunkKey(region.rx, region.rz);
      if (this.dirty.get(id) === region) this.dirty.delete(id);
    }
  }

  raycast(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, maxDist: number): RayHit | null {
    if (!Number.isFinite(maxDist)) return null;
    let x = Math.floor(o.x);
    let y = Math.floor(o.y);
    let z = Math.floor(o.z);
    const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
    const tdx = Math.abs(1 / d.x), tdy = Math.abs(1 / d.y), tdz = Math.abs(1 / d.z);
    let tmx = sx === 0 ? Infinity : (sx > 0 ? x + 1 - o.x : o.x - x) * tdx;
    let tmy = sy === 0 ? Infinity : (sy > 0 ? y + 1 - o.y : o.y - y) * tdy;
    let tmz = sz === 0 ? Infinity : (sz > 0 ? z + 1 - o.z : o.z - z) * tdz;
    let prev: [number, number, number] = [x, y, z];
    let t = 0;
    while (t <= maxDist) {
      if (this.inBounds(x, y, z)) {
        const b = this.get(x, y, z);
        if (BLOCKS[b].solid || isCropBlock(b)) return { hit: [x, y, z], prev };
      }
      prev = [x, y, z];
      if (tmx < tmy && tmx < tmz) {
        x += sx;
        t = tmx;
        tmx += tdx;
      } else if (tmy < tmz) {
        y += sy;
        t = tmy;
        tmy += tdy;
      } else {
        z += sz;
        t = tmz;
        tmz += tdz;
      }
    }
    return null;
  }

  private generator(dim: Dim): ChunkGen {
    let gen = this.generators.get(dim);
    if (!gen) {
      gen = this.gens(dim);
      this.generators.set(dim, gen);
    }
    return gen;
  }

  private isPinned(key: number, cx: number, cz: number): boolean {
    return (cx >= 0 && cx < SIZE_X / CHUNK && cz >= 0 && cz < SIZE_Z / CHUNK) || this.pinned.has(key);
  }

  private getChunk(cx: number, cz: number): Uint8Array | undefined {
    if (this.lastChunk && cx === this.lastX && cz === this.lastZ) return this.lastChunk;
    const x = cx * CHUNK;
    if (!inDimBounds(x, cz * CHUNK)) return undefined;
    const key = chunkKey(cx, cz);
    let vox = this.chunks.get(key);
    if (vox) {
      this.lastX = cx;
      this.lastZ = cz;
      this.lastChunk = vox;
      return vox;
    }

    const pinned = this.isPinned(key, cx, cz);
    vox = new Uint8Array(CHUNK_VOLUME);
    this.generator(dimAt(x)).generateChunk(cx, cz, vox);
    if (this.baselineDepth === 0) this.applyEdits(key, cx, cz, vox);
    if (this.chunks.size >= this.maxLoaded) {
      const oldest = this.evictable.values().next();
      if (!oldest.done) this.unload(oldest.value);
    }
    this.chunks.set(key, vox);
    if (!pinned) this.evictable.add(key);
    this.lastX = cx;
    this.lastZ = cz;
    this.lastChunk = vox;
    for (const listener of this.chunkListeners) listener(cx, cz, true);
    return vox;
  }

  private unload(key: number): void {
    const vox = this.chunks.get(key);
    if (!vox) return;
    this.evictable.delete(key);
    this.chunks.delete(key);
    if (this.lastChunk === vox) this.lastChunk = undefined;
    if (this.plan?.wanted.has(key)) this.plan = undefined;
    const cx = chunkX(key);
    const cz = chunkZ(key);
    for (const listener of this.chunkListeners) listener(cx, cz, false);
  }

  private makePlan(centers: readonly Point[], radius: number, signature: string): PrefetchPlan {
    const candidates = new Map<number, number>();
    const limit = radius * radius;
    for (const { x, z } of centers) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const distance = dx * dx + dz * dz;
          const cx = x + dx;
          const cz = z + dz;
          if (distance > limit || !inDimBounds(cx * CHUNK, cz * CHUNK)) continue;
          const key = chunkKey(cx, cz);
          if (distance < (candidates.get(key) ?? Infinity)) candidates.set(key, distance);
        }
      }
    }

    const ordered = [...candidates.keys()].sort((a, b) => candidates.get(a)! - candidates.get(b)!);
    let room = this.maxLoaded - (this.chunks.size - this.evictable.size);
    for (const key of ordered) {
      if (!this.chunks.has(key) && this.isPinned(key, chunkX(key), chunkZ(key))) room--;
    }
    const wanted = new Set<number>();
    for (const key of ordered) {
      if (this.isPinned(key, chunkX(key), chunkZ(key))) wanted.add(key);
      else if (room > 0) {
        wanted.add(key);
        room--;
      }
    }
    const spare = [...this.evictable].filter((key) => !wanted.has(key));
    return { signature, wanted, spare: spare.values(), next: wanted.values() };
  }

  private editsFor(key: number, cx: number, cz: number) {
    return this.regions.get(chunkKey(regionOf(cx), regionOf(cz)))?.chunks.get(key);
  }

  private applyEdits(key: number, cx: number, cz: number, vox: Uint8Array): void {
    const edits = this.editsFor(key, cx, cz);
    if (!edits) return;
    for (const [index, edit] of edits) {
      edit.base = vox[index] as Block;
      vox[index] = edit.block;
    }
  }

  private readRegion({ dim, rx, rz, bytes }: RegionInput): RegionDelta {
    const [region, extra] = decodeRegions(bytes);
    if (!region || extra || region.dim !== dim || region.rx !== rx || region.rz !== rz) {
      throw new Error('La región no coincide con su posición');
    }
    return region;
  }

  private installRegions(regions: readonly RegionDelta[], fromDisk: boolean): void {
    for (const region of regions) {
      const { dim, rx, rz, chunks } = region;
      const id = chunkKey(rx, rz);
      if (this.baselineDepth === 0) {
        for (const [key, edits] of this.regions.get(id)?.chunks ?? []) {
          const vox = this.chunks.get(key);
          if (!vox) continue;
          for (const [index, edit] of edits) {
            if (edit.base !== undefined) vox[index] = edit.base;
          }
        }
      }

      if (chunks.size === 0) this.regions.delete(id);
      else this.regions.set(id, region);

      if (this.baselineDepth === 0) {
        for (const key of chunks.keys()) {
          const vox = this.chunks.get(key);
          if (vox) this.applyEdits(key, chunkX(key), chunkZ(key), vox);
        }
      }

      if (fromDisk) this.dirty.delete(id);
      else this.dirty.set(id, { dim, rx, rz });
    }
    if (regions.length > 0) this.notifyAll();
  }
}
