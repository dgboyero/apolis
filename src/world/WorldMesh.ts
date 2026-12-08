import * as THREE from 'three';
import { getBlockAtlas, makeWaterTexture, tileFor, tileUV, tintFor, Tile } from '../render/BlockTextures';
import { Block, BLOCKS, isCropBlock } from './blocks';
import { copyChunk, meshChunk, PADDED_SIZE, TINT_BIOMES, type ChunkResult, type MeshArrays, type MeshTables } from './ChunkMesher';
import { CHUNK, inDimBounds } from './gen/ChunkGen';
import type { MeshReply, MeshRequest } from './MeshWorker';
import type { World } from './World';
import { chunkKey } from './WorldRegions';

export { CHUNK };

const URGENT_MAX = 4;
const MAX_JOBS = 8;
const WORKER_TIMEOUT = 4000;
const MAX_TIMES = 512;

interface VisibleChunk {
  cx: number;
  cz: number;
  version: number;
}

interface Offset {
  x: number;
  z: number;
  distance: number;
}

export class WorldMesh {
  readonly group = new THREE.Group();
  readonly stats = { times: [] as number[] };
  private readonly solidMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: getBlockAtlas() });
  private readonly waterTex = makeWaterTexture();
  private readonly waterMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    map: this.waterTex,
    transparent: true,
    opacity: 0.72,
  });
  private readonly tables = buildTables();
  private readonly scratch = new Uint8Array(PADDED_SIZE);
  // Bioma de cada columna por trozo (no cambia con la partida, solo con la semilla).
  private readonly biomeCache = new Map<number, Uint8Array>();
  private biomeSeed = NaN;
  private readonly meshes = new Map<number, THREE.Mesh[]>();
  private visible = new Map<number, VisibleChunk>();
  private dirty = new Set<number>();
  private readonly urgent = new Set<number>();
  private readonly flying = new Map<number, number>();
  private readonly ready: MeshReply[] = [];
  private worker: Worker | null = null;
  private lastReply = 0;
  private version = 0;
  private timeIndex = 0;
  private radius = -1;
  private offsets: Offset[] = [];
  private cx = NaN;
  private cz = NaN;

  constructor(private readonly world: World) {
    this.setViewRadius(matchMedia('(pointer: coarse)').matches ? 6 : 8);
    this.worker = this.startWorker();
    world.onChange((x, y, z, _b, source) => {
      if (x === -1 && y === -1) {
        for (const [key, entry] of this.visible) {
          if (world.getLoadedChunk(entry.cx, entry.cz)) this.mark(key, false);
          else this.forget(key, entry);
        }
        return;
      }

      const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
      const lx = x - cx * CHUNK, lz = z - cz * CHUNK;
      const fast = source === 'local' || source === 'remote';
      for (let dz = lz === 0 ? -1 : 0; dz <= (lz === CHUNK - 1 ? 1 : 0); dz++) {
        for (let dx = lx === 0 ? -1 : 0; dx <= (lx === CHUNK - 1 ? 1 : 0); dx++) {
          this.mark(chunkKey(cx + dx, cz + dz), fast);
        }
      }
    });
    world.onChunkChange((cx, cz, loaded) => {
      const key = chunkKey(cx, cz);
      const entry = this.visible.get(key);
      if (!loaded && entry) this.forget(key, entry);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) this.mark(chunkKey(cx + dx, cz + dz), false);
      }
    });
  }

  get viewRadius(): number {
    return this.radius;
  }

  setViewRadius(n: number): void {
    if (!Number.isFinite(n)) return;
    const radius = Math.max(0, Math.min(16, Math.floor(n)));
    if (radius === this.radius) return;
    this.radius = radius;
    this.cx = NaN;
    this.offsets = [];
    for (let z = -radius; z <= radius; z++) {
      for (let x = -radius; x <= radius; x++) {
        const distance = x * x + z * z;
        if (distance <= radius * radius) this.offsets.push({ x, z, distance });
      }
    }
    this.offsets.sort((a, b) => a.distance - b.distance);
  }

  get pending(): number {
    return this.dirty.size + this.inFlight;
  }

  get inFlight(): number {
    return this.flying.size + this.ready.length;
  }

  update(focus: THREE.Vector3, budget = 6): void {
    const now = performance.now();
    const t = now / 1000;
    this.waterTex.offset.set(t * 0.05, Math.sin(t * 0.6) * 0.08);
    this.syncView(Math.floor(focus.x / CHUNK), Math.floor(focus.z / CHUNK));

    for (let n = 0; n < URGENT_MAX && this.urgent.size > 0; n++) {
      const first = this.urgent.values().next();
      if (!first.done) this.buildNow(first.value);
    }
    for (let n = 0; n < budget * 2 && this.ready.length > 0; n++) {
      const reply = this.ready.shift()!;
      if (this.visible.get(reply.key)?.version === reply.version && !this.dirty.has(reply.key)) {
        this.apply(reply.key, reply.res);
      }
    }

    if (this.worker && this.flying.size > 0 && now - this.lastReply > WORKER_TIMEOUT) this.dropWorker();
    if (this.worker) {
      this.pump();
      return;
    }

    for (let n = 0; n < budget && this.dirty.size > 0; n++) {
      const first = this.dirty.values().next();
      if (!first.done) this.buildNow(first.value);
    }
  }

  private syncView(cx: number, cz: number): void {
    if (cx === this.cx && cz === this.cz) return;
    this.cx = cx;
    this.cz = cz;
    const previous = this.visible;
    const next = new Map<number, VisibleChunk>();
    for (const offset of this.offsets) {
      const x = cx + offset.x, z = cz + offset.z;
      if (!inDimBounds(x * CHUNK, z * CHUNK)) continue;
      const key = chunkKey(x, z);
      next.set(key, previous.get(key) ?? { cx: x, cz: z, version: 0 });
    }
    for (const [key, entry] of previous) {
      if (!next.has(key)) this.forget(key, entry);
    }
    this.visible = next;
    const reordered = new Set<number>();
    for (const key of next.keys()) {
      if (!previous.has(key)) this.mark(key, false);
      if (this.dirty.has(key)) reordered.add(key);
    }
    this.dirty = reordered;
  }

  private mark(key: number, fast: boolean): void {
    const entry = this.visible.get(key);
    if (!entry || !this.world.getLoadedChunk(entry.cx, entry.cz)) return;
    entry.version = ++this.version;
    this.dirty.add(key);
    if (fast) this.urgent.add(key);
  }

  private forget(key: number, entry: VisibleChunk): void {
    entry.version = ++this.version;
    this.dirty.delete(key);
    this.urgent.delete(key);
    this.removeMeshes(key);
  }

  // Muestra el bioma cada 4 bloques (16 muestras baratas por trozo) y lo reparte por columnas.
  private biomesOf(key: number, cx: number, cz: number): Uint8Array {
    if (this.world.seed !== this.biomeSeed) {
      this.biomeSeed = this.world.seed;
      this.biomeCache.clear();
    }
    let out = this.biomeCache.get(key);
    if (out) return out;
    out = new Uint8Array(CHUNK * CHUNK);
    for (let bz = 0; bz < CHUNK; bz += 4) {
      for (let bx = 0; bx < CHUNK; bx += 4) {
        const biome = this.world.sample(cx * CHUNK + bx + 2, cz * CHUNK + bz + 2).biome;
        for (let z = bz; z < bz + 4; z++) out.fill(biome, z * CHUNK + bx, z * CHUNK + bx + 4);
      }
    }
    if (this.biomeCache.size > 4000) this.biomeCache.clear();
    this.biomeCache.set(key, out);
    return out;
  }

  private buildNow(key: number): void {
    this.dirty.delete(key);
    this.urgent.delete(key);
    const entry = this.visible.get(key);
    if (!entry || !this.world.getLoadedChunk(entry.cx, entry.cz)) return;
    const { cx, cz } = entry;
    const start = performance.now();
    const res = meshChunk(copyChunk(this.world, cx, cz, this.scratch), cx, cz, this.tables, this.biomesOf(key, cx, cz));
    this.recordTime(performance.now() - start);
    this.apply(key, res);
  }

  private pump(): void {
    const worker = this.worker;
    if (!worker || this.inFlight >= MAX_JOBS || this.dirty.size === 0) return;
    for (const key of this.dirty) {
      if (this.inFlight >= MAX_JOBS) break;
      if (this.urgent.has(key) || this.flying.has(key)) continue;
      this.dirty.delete(key);
      const entry = this.visible.get(key);
      if (!entry || !this.world.getLoadedChunk(entry.cx, entry.cz)) continue;
      const { cx, cz, version } = entry;
      const vox = copyChunk(this.world, cx, cz);
      if (this.flying.size === 0) this.lastReply = performance.now();
      this.flying.set(key, version);
      const request: MeshRequest = { type: 'mesh', key, cx, cz, version, vox, biomes: this.biomesOf(key, cx, cz) };
      try {
        worker.postMessage(request, [vox.buffer as ArrayBuffer]);
      } catch {
        this.dropWorker();
        break;
      }
    }
  }

  private startWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    let worker: Worker | undefined;
    try {
      const instance = new Worker(new URL('./MeshWorker.ts', import.meta.url), { type: 'module' });
      worker = instance;
      instance.onmessage = ({ data }: MessageEvent<MeshReply>) => {
        if (this.worker !== instance || this.flying.get(data.key) !== data.version) return;
        this.flying.delete(data.key);
        this.lastReply = performance.now();
        this.recordTime(data.ms);
        if (this.visible.get(data.key)?.version === data.version) this.ready.push(data);
      };
      const failed = () => {
        if (this.worker === instance) this.dropWorker();
      };
      instance.onerror = failed;
      instance.onmessageerror = failed;
      const request: MeshRequest = { type: 'init', tables: this.tables };
      instance.postMessage(request);
      return instance;
    } catch {
      worker?.terminate();
      return null;
    }
  }

  private dropWorker(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const [key, version] of this.flying) {
      if (this.visible.get(key)?.version === version) this.mark(key, false);
    }
    this.flying.clear();
  }

  private recordTime(ms: number): void {
    this.stats.times[this.timeIndex] = ms;
    this.timeIndex = (this.timeIndex + 1) % MAX_TIMES;
  }

  private removeMeshes(key: number): void {
    const meshes = this.meshes.get(key);
    if (!meshes) return;
    for (const mesh of meshes) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
    }
    this.meshes.delete(key);
  }

  private apply(key: number, res: ChunkResult): void {
    const entry = this.visible.get(key);
    if (!entry) return;
    this.removeMeshes(key);
    const meshes: THREE.Mesh[] = [];
    for (const [data, material] of [[res.solid, this.solidMat], [res.water, this.waterMat]] as const) {
      if (!data) continue;
      const mesh = new THREE.Mesh(toGeometry(data), material);
      mesh.position.set(entry.cx * CHUNK, 0, entry.cz * CHUNK);
      if (material === this.waterMat) mesh.renderOrder = 1;
      this.group.add(mesh);
      meshes.push(mesh);
    }
    if (meshes.length > 0) this.meshes.set(key, meshes);
  }
}

function toGeometry(m: MeshArrays): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(m.col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  g.computeBoundingSphere();
  return g;
}

function buildTables(): MeshTables {
  const opaque = new Uint8Array(256), skip = new Uint8Array(256), hasTile = new Uint8Array(256 * 3);
  const color = new Float32Array(256 * 3), tile = new Float32Array(256 * 3 * 4);
  skip.fill(1);
  const c = new THREE.Color();
  for (const key of Object.keys(BLOCKS)) {
    const b = Number(key) as Block;
    const info = BLOCKS[b];
    opaque[b] = b !== Block.Air && !info.transparent ? 1 : 0;
    skip[b] = b === Block.Air || isCropBlock(b) ? 1 : 0;
    c.set(info.color);
    color.set([c.r, c.g, c.b], b * 3);
    for (const kind of [0, 1, 2] as const) {
      const t = tileFor(b, kind);
      if (t === Tile.Flat) continue;
      hasTile[b * 3 + kind] = 1;
      tile.set(tileUV(t), (b * 3 + kind) * 4);
    }
  }
  const tintKind = new Uint8Array(256), tint = new Float32Array(TINT_BIOMES * 2 * 3);
  tintKind[Block.Grass] = 1;
  for (const leaf of [Block.Leaves, Block.JungleLeaves, Block.PineLeaves]) tintKind[leaf] = 2;
  for (let biome = 0; biome < TINT_BIOMES; biome++) {
    for (const [kind, block] of [[1, Block.Grass], [2, Block.Leaves]] as const) {
      c.set(tintFor(block, biome));
      tint.set([c.r, c.g, c.b], (biome * 2 + kind - 1) * 3);
    }
  }
  return { opaque, skip, color, tile, hasTile, tintKind, tint };
}
