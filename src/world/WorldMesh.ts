import * as THREE from 'three';
import { Block, BLOCKS, isCropBlock } from './blocks';
import { World } from './World';
import { getBlockAtlas, makeWaterTexture, tileFor, tileUV, Tile } from '../render/BlockTextures';
import { CX, CZ, CHUNK, copyChunk, meshChunk, PADDED_SIZE, type ChunkResult, type MeshArrays, type MeshTables } from './ChunkMesher';

export { CHUNK };

// Trozos editados por el jugador que se rehacen en el acto (sin esperar al worker) en cada frame.
const URGENT_MAX = 4;
// Trozos pedidos al worker a la vez: pocos, para que los cercanos no esperen detrás de una cola larga.
const MAX_JOBS = 8;
// Si el worker deja de contestar este tiempo, se vuelve al mallado en el hilo principal.
const WORKER_TIMEOUT = 4000;

interface Reply {
  i: number;
  version: number;
  res: ChunkResult;
  ms: number;
}

// Dibuja el mundo por trozos de 16x16. Solo se rehacen los trozos que cambian, unos pocos por frame.
// El mallado va en un Web Worker si el navegador lo permite. Las ediciones del jugador se mallan
// aquí mismo para que se vean al instante, y si no hay worker todo se hace aquí como antes.
export class WorldMesh {
  readonly group = new THREE.Group();
  // Tiempos de mallado por trozo en ms (para pruebas de rendimiento con ?debug).
  readonly stats = { times: [] as number[] };
  private solidMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: getBlockAtlas() });
  private waterTex = makeWaterTexture();
  private waterMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    map: this.waterTex,
    transparent: true,
    opacity: 0.72,
  });
  private meshes: Array<THREE.Mesh[]> = [];
  private dirty = new Set<number>();
  private urgent = new Set<number>();
  // Versión de cada trozo: sube con cada cambio. Un resultado del worker con versión vieja se tira.
  private version = new Uint32Array(CX * CZ);
  private tables: MeshTables;
  private worker: Worker | null = null;
  private flying = new Set<number>();
  private jobs = 0;
  private ready: Reply[] = [];
  private lastReply = 0;
  private fx = 0;
  private fz = 0;
  private scratch = new Uint8Array(PADDED_SIZE);

  constructor(private world: World) {
    this.tables = buildTables();
    for (let i = 0; i < CX * CZ; i++) {
      this.meshes.push([]);
      this.dirty.add(i);
    }
    this.worker = this.startWorker();
    world.onChange((x, _y, z, _b, source) => {
      if (x < 0) {
        for (let i = 0; i < CX * CZ; i++) this.mark(i, false);
        return;
      }
      // El trozo del bloque y los vecinos si está en el borde.
      const fast = source !== 'system';
      for (const dx of [-1, 0, 1])
        for (const dz of [-1, 0, 1]) {
          const ccx = Math.floor((x + dx) / CHUNK), ccz = Math.floor((z + dz) / CHUNK);
          if (ccx >= 0 && ccx < CX && ccz >= 0 && ccz < CZ) this.mark(ccx + ccz * CX, fast);
        }
    });
  }

  // Rehace los trozos pendientes empezando por los más cercanos al jugador.
  update(focus: THREE.Vector3, budget = 6): void {
    // Agua: la textura se desliza despacio (coste casi nulo, solo cambia la matriz de UV).
    const t = performance.now() / 1000;
    this.waterTex.offset.set(t * 0.05, Math.sin(t * 0.6) * 0.08);
    this.fx = focus.x / CHUNK;
    this.fz = focus.z / CHUNK;
    // 1. Ediciones del jugador: en el acto.
    if (this.urgent.size > 0) {
      for (const i of this.nearest(this.urgent).slice(0, URGENT_MAX)) this.buildNow(i);
    }
    // 2. Resultados del worker ya listos (crear la geometría es barato).
    for (let n = 0; n < budget * 2 && this.ready.length > 0; n++) {
      const r = this.ready.shift()!;
      if (r.version === this.version[r.i] && !this.dirty.has(r.i)) this.apply(r.i, r.res);
    }
    if (this.worker && this.jobs > 0 && performance.now() - this.lastReply > WORKER_TIMEOUT) this.dropWorker();
    if (this.dirty.size === 0) return;
    // 3. El resto: al worker o, sin worker, unos pocos aquí por frame.
    if (this.worker) this.pump();
    else for (const i of this.nearest(this.dirty).slice(0, budget)) this.buildNow(i);
  }

  get pending(): number {
    return this.dirty.size + this.jobs + this.ready.length;
  }

  // Trozos pedidos al worker que aún no se han dibujado.
  get inFlight(): number {
    return this.jobs + this.ready.length;
  }

  private mark(i: number, fast: boolean): void {
    this.version[i]++;
    this.dirty.add(i);
    if (fast) this.urgent.add(i);
  }

  private nearest(set: Set<number>): number[] {
    const fx = this.fx, fz = this.fz;
    const dist = (i: number) => ((i % CX) + 0.5 - fx) ** 2 + (Math.floor(i / CX) + 0.5 - fz) ** 2;
    return [...set].sort((a, b) => dist(a) - dist(b));
  }

  private buildNow(i: number): void {
    this.dirty.delete(i);
    this.urgent.delete(i);
    const t = performance.now();
    const res = meshChunk(copyChunk(this.world.data, i, this.scratch), i, this.tables);
    this.stats.times.push(performance.now() - t);
    this.apply(i, res);
  }

  // Manda al worker los trozos pendientes más cercanos (los urgentes se hacen aquí).
  private pump(): void {
    const w = this.worker;
    if (!w || this.jobs + this.ready.length >= MAX_JOBS || this.dirty.size === 0) return;
    if (this.jobs === 0) this.lastReply = performance.now();
    for (const i of this.nearest(this.dirty)) {
      if (this.jobs + this.ready.length >= MAX_JOBS) break;
      if (this.urgent.has(i)) continue;
      this.dirty.delete(i);
      this.flying.add(i);
      this.jobs++;
      const vox = copyChunk(this.world.data, i);
      w.postMessage({ type: 'mesh', i, version: this.version[i], vox }, [vox.buffer]);
    }
  }

  private onReply(r: Reply): void {
    this.jobs--;
    this.flying.delete(r.i);
    this.lastReply = performance.now();
    this.stats.times.push(r.ms);
    if (r.version === this.version[r.i]) this.ready.push(r);
    this.pump();
  }

  private startWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    try {
      const w = new Worker(new URL('./MeshWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<Reply>) => this.onReply(e.data);
      w.onerror = () => this.dropWorker();
      w.onmessageerror = () => this.dropWorker();
      w.postMessage({ type: 'init', tables: this.tables });
      return w;
    } catch {
      return null;
    }
  }

  // El worker ha fallado: lo que tenía pendiente vuelve a la cola y se malla aquí.
  private dropWorker(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const i of this.flying) this.mark(i, false);
    this.flying.clear();
    this.jobs = 0;
  }

  private apply(i: number, res: ChunkResult): void {
    for (const m of this.meshes[i]) {
      m.geometry.dispose();
      this.group.remove(m);
    }
    this.meshes[i] = [];
    for (const [data, mat] of [[res.solid, this.solidMat], [res.water, this.waterMat]] as const) {
      if (!data) continue;
      const mesh = new THREE.Mesh(toGeometry(data), mat);
      if (mat === this.waterMat) mesh.renderOrder = 1;
      this.group.add(mesh);
      this.meshes[i].push(mesh);
    }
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

// Tablas por tipo de bloque para el mallador (colores en el mismo espacio que antes: THREE.Color).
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
    for (const k of [0, 1, 2] as const) {
      const t = tileFor(b, k);
      if (t === Tile.Flat) continue;
      hasTile[b * 3 + k] = 1;
      tile.set(tileUV(t), (b * 3 + k) * 4);
    }
  }
  return { opaque, skip, color, tile, hasTile };
}
