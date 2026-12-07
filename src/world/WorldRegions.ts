import { Block, BLOCKS } from './blocks';
import { CHUNK, CHUNK_VOLUME, Dim, dimAt, inDimBounds } from './gen/ChunkGen';

export const REGION_CHUNKS = 8;
const REGION_BLOCKS = REGION_CHUNKS * CHUNK;
const REGION_SLOTS = REGION_CHUNKS * REGION_CHUNKS;
const KEY_STRIDE = 4096;
const Z_OFFSET = KEY_STRIDE / 2;
const FORMAT = 1;
const MAX_REGIONS = 144;

export const chunkKey = (cx: number, cz: number): number => cx * KEY_STRIDE + cz + Z_OFFSET;
export const chunkX = (key: number): number => Math.floor(key / KEY_STRIDE);
export const chunkZ = (key: number): number => key - chunkX(key) * KEY_STRIDE - Z_OFFSET;

export interface RegionRef {
  readonly dim: Dim;
  readonly rx: number;
  readonly rz: number;
}

export interface Edit {
  block: Block;
  base?: Block;
}

export interface RegionDelta extends RegionRef {
  chunks: Map<number, Map<number, Edit>>;
}

export interface RegionInput extends RegionRef {
  bytes: Uint8Array;
}

class Writer {
  private bytes = new Uint8Array(128);
  private length = 0;

  private byte(value: number): void {
    if (this.length === this.bytes.length) {
      const next = new Uint8Array(this.length * 2);
      next.set(this.bytes);
      this.bytes = next;
    }
    this.bytes[this.length++] = value;
  }

  uint(value: number): void {
    while (value >= 128) {
      this.byte((value & 127) | 128);
      value >>>= 7;
    }
    this.byte(value);
  }

  finish(): Uint8Array {
    return this.bytes.slice(0, this.length);
  }
}

class Reader {
  private offset = 0;

  constructor(private readonly bytes: Uint8Array) {}

  uint(): number {
    let value = 0;
    for (let shift = 0; shift <= 28; shift += 7) {
      if (this.offset >= this.bytes.length) throw new Error('Diferencia incompleta');
      const byte = this.bytes[this.offset++];
      if (shift === 28 && byte > 15) break;
      value += (byte & 127) * 2 ** shift;
      if (byte < 128) return value;
    }
    throw new Error('Número fuera de rango');
  }

  get done(): boolean {
    return this.offset === this.bytes.length;
  }
}

const signed = (n: number): number => n < 0 ? -2 * n - 1 : 2 * n;
const unsigned = (n: number): number => n % 2 ? -(n + 1) / 2 : n / 2;

// Cada región contiene las casillas de sus trozos y pares de índice y bloque.
export function encodeRegions(regions: readonly RegionDelta[]): Uint8Array {
  const out = new Writer();
  out.uint(FORMAT);
  out.uint(regions.length);
  for (const { dim, rx, rz, chunks } of regions) {
    out.uint(dim);
    out.uint(signed(rx));
    out.uint(signed(rz));
    out.uint(chunks.size);
    for (const [key, edits] of chunks) {
      const lx = chunkX(key) - rx * REGION_CHUNKS;
      const lz = chunkZ(key) - rz * REGION_CHUNKS;
      out.uint(lx + lz * REGION_CHUNKS);
      out.uint(edits.size);
      for (const [index, edit] of edits) {
        out.uint(index);
        out.uint(edit.block);
      }
    }
  }
  return out.finish();
}

export function decodeRegions(bytes: Uint8Array): RegionDelta[] {
  const raw = new Reader(bytes);
  if (raw.uint() !== FORMAT) throw new Error('Formato de mundo desconocido');
  const count = raw.uint();
  if (count > MAX_REGIONS) throw new Error('Demasiadas regiones');
  const regions: RegionDelta[] = [];
  const seen = new Set<number>();
  for (let n = 0; n < count; n++) {
    const dim = raw.uint() as Dim;
    const rx = unsigned(raw.uint());
    const rz = unsigned(raw.uint());
    const x = rx * REGION_BLOCKS;
    const z = rz * REGION_BLOCKS;
    const numChunks = raw.uint();
    const id = chunkKey(rx, rz);
    if (!inDimBounds(x, z) || dimAt(x) !== dim || seen.has(id) || numChunks > REGION_SLOTS) {
      throw new Error('Región inválida');
    }
    seen.add(id);
    const chunks = new Map<number, Map<number, Edit>>();
    for (let c = 0; c < numChunks; c++) {
      const slot = raw.uint();
      const size = raw.uint();
      const cx = rx * REGION_CHUNKS + slot % REGION_CHUNKS;
      const cz = rz * REGION_CHUNKS + Math.floor(slot / REGION_CHUNKS);
      const key = chunkKey(cx, cz);
      if (slot >= REGION_SLOTS || chunks.has(key) || size === 0 || size > CHUNK_VOLUME) {
        throw new Error('Trozo inválido');
      }
      const edits = new Map<number, Edit>();
      for (let i = 0; i < size; i++) {
        const index = raw.uint();
        const block = raw.uint() as Block;
        if (index >= CHUNK_VOLUME || block >= 256 || !BLOCKS[block] || edits.has(index)) {
          throw new Error('Cambio de bloque inválido');
        }
        edits.set(index, { block });
      }
      chunks.set(key, edits);
    }
    regions.push({ dim, rx, rz, chunks });
  }
  if (!raw.done) throw new Error('Sobran datos del mundo');
  return regions;
}
