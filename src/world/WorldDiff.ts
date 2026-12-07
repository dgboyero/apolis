import { World } from './World';

// Mundo como diferencia respecto al generado por la semilla, comprimido con gzip.
// Lo usan la unión del invitado (v0.8) y el guardado en la nube.
// Formato del paquete: 1 byte de cabecera (1 = gzip, 0 = sin comprimir) y después la diferencia.
// Diferencia: repeticiones de [salto varint][largo varint][largo bytes nuevos] hasta el final.

let cached: { seed: number; data: Uint8Array } | null = null;

// Mundo recién generado con esa semilla. Se guarda el último para no generarlo dos veces.
export function baseWorldData(seed: number): Uint8Array {
  if (cached?.seed === seed) return cached.data;
  const data = new World(seed).data;
  cached = { seed, data };
  return data;
}

function writeVarint(out: number[], value: number): void {
  while (value >= 0x80) {
    out.push((value & 0x7f) | 0x80);
    value = Math.floor(value / 128);
  }
  out.push(value);
}

// Junta en una diferencia los bytes que cambian. Dos cambios separados por menos de 4 bytes iguales van en el mismo tramo.
export function encodeDiff(base: Uint8Array, data: Uint8Array): Uint8Array {
  if (base.length !== data.length) throw new Error('Tamaños distintos');
  const head: number[] = [];
  const parts: Uint8Array[] = [];
  let size = 0;
  let last = 0;
  let i = 0;
  const n = data.length;
  while (i < n) {
    if (data[i] === base[i]) { i++; continue; }
    const start = i;
    let end = i + 1;
    let same = 0;
    for (let j = end; j < n; j++) {
      if (data[j] === base[j]) {
        if (++same >= 4) break;
      } else {
        same = 0;
        end = j + 1;
      }
    }
    writeVarint(head, start - last);
    writeVarint(head, end - start);
    const bytes = new Uint8Array(head.length + (end - start));
    bytes.set(head);
    bytes.set(data.subarray(start, end), head.length);
    parts.push(bytes);
    size += bytes.length;
    head.length = 0;
    last = end;
    i = end;
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// Aplica la diferencia sobre una copia del mundo base.
export function applyDiff(base: Uint8Array, diff: Uint8Array): Uint8Array {
  const out = base.slice();
  let pos = 0;
  let at = 0;
  const read = (): number => {
    let value = 0;
    let mul = 1;
    for (;;) {
      if (at >= diff.length) throw new Error('Diferencia cortada');
      const b = diff[at++];
      value += (b & 0x7f) * mul;
      if (b < 0x80) return value;
      mul *= 128;
      if (mul > 2 ** 35) throw new Error('Diferencia rota');
    }
  };
  while (at < diff.length) {
    pos += read();
    const len = read();
    if (pos + len > out.length || at + len > diff.length) throw new Error('Diferencia fuera del mundo');
    out.set(diff.subarray(at, at + len), pos);
    at += len;
    pos += len;
  }
  return out;
}

const canGzip = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as TransformStream<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

export async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  return pipe(bytes, new CompressionStream('gzip'));
}

export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  return pipe(bytes, new DecompressionStream('gzip'));
}

// Empaqueta cualquier dato binario con cabecera de compresión.
export async function pack(raw: Uint8Array): Promise<Uint8Array> {
  const body = canGzip() ? await gzip(raw) : raw;
  const out = new Uint8Array(body.length + 1);
  out[0] = canGzip() ? 1 : 0;
  out.set(body, 1);
  return out;
}

export async function unpack(packed: Uint8Array): Promise<Uint8Array> {
  if (packed.length < 1) throw new Error('Paquete vacío');
  const body = packed.subarray(1);
  if (packed[0] === 0) return body.slice();
  if (packed[0] === 1) return gunzip(body);
  throw new Error('Formato desconocido');
}

// Mundo entero a paquete pequeño (la diferencia con la semilla comprimida).
export async function packWorld(seed: number, data: Uint8Array): Promise<Uint8Array> {
  return pack(encodeDiff(baseWorldData(seed), data));
}

export async function unpackWorld(seed: number, packed: Uint8Array): Promise<Uint8Array> {
  return applyDiff(baseWorldData(seed), await unpack(packed));
}
