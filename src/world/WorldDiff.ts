import type { Dim } from './gen/ChunkGen';
import type { World } from './World';

export const MAX_WORLD_BYTES = 32 * 1024 * 1024;

async function pipe(bytes: Uint8Array, stream: GenericTransformStream, limit?: number): Promise<Uint8Array> {
  const transform = stream as unknown as TransformStream<Uint8Array, Uint8Array>;
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(transform);
  if (limit === undefined) return new Uint8Array(await new Response(piped).arrayBuffer());

  const reader = piped.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error('El mundo supera el tamaño permitido');
      }
      chunks.push(result.value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  return pipe(bytes, new CompressionStream('gzip'));
}

export function gunzip(bytes: Uint8Array, limit?: number): Promise<Uint8Array> {
  return pipe(bytes, new DecompressionStream('gzip'), limit);
}

// El primer byte indica si el contenido usa gzip.
export async function pack(raw: Uint8Array): Promise<Uint8Array> {
  const compressed = typeof CompressionStream === 'undefined' ? raw : await gzip(raw);
  const useGzip = compressed.byteLength < raw.byteLength;
  const body = useGzip ? compressed : raw;
  const out = new Uint8Array(body.byteLength + 1);
  out[0] = useGzip ? 1 : 0;
  out.set(body, 1);
  return out;
}

export async function unpack(packed: Uint8Array, limit?: number): Promise<Uint8Array> {
  if (packed.byteLength === 0) throw new Error('Paquete vacío');
  const body = packed.subarray(1);
  if (packed[0] === 1) return gunzip(body, limit);
  if (packed[0] !== 0) throw new Error('Formato desconocido');
  if (limit !== undefined && body.byteLength > limit) throw new Error('El mundo supera el tamaño permitido');
  return body.slice();
}

export async function packWorld(world: World, dim?: Dim): Promise<Uint8Array> {
  const raw = world.exportDiff(dim);
  if (raw.byteLength >= MAX_WORLD_BYTES) throw new Error('El mundo supera el tamaño permitido');
  return pack(raw);
}

export async function unpackWorld(world: World, packed: Uint8Array, prepare?: () => boolean): Promise<boolean> {
  if (packed.byteLength > MAX_WORLD_BYTES) throw new Error('El mundo supera el tamaño permitido');
  return world.importDiff(await unpack(packed, MAX_WORLD_BYTES), prepare);
}
