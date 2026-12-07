import { Block } from '../world/blocks';
import { DIM_SPACING, type Dim } from '../world/gen/ChunkGen';
import type { RegionZone } from '../world/gen/RegionGen';

// Paquete de región «APR1» (gzip, y encima cifrado, ver decryptPack): 'APR1', largo del JSON (u32), JSON con la paleta y las zonas,
// y después, por zona, las capas H, T, B, M, R y D (w * h bytes cada una) y los vóxeles de sus plantillas.
// Los bloques van como índice de la paleta (nombres del enum Block) para no depender de su número.

interface ZoneMeta {
  key: string;
  dim: number;
  name: string;
  w: number;
  h: number;
  arrival: { x: number; z: number };
  portals: RegionZone['portals'];
  labels: RegionZone['labels'];
  stars: RegionZone['stars'];
  mission: RegionZone['mission'];
  route: RegionZone['route'];
  templates: Array<{ name: string; x: number; y: number; z: number; sx: number; sy: number; sz: number }>;
}

export interface RegionPack {
  credit: string;
  zones: RegionZone[];
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function decodeRegionPack(packed: Uint8Array): Promise<RegionPack> {
  const raw = await gunzip(packed);
  if (String.fromCharCode(raw[0], raw[1], raw[2], raw[3]) !== 'APR1') throw new Error('Paquete de región no válido');
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const len = view.getUint32(4, true);
  const meta = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + len))) as {
    v: number; palette: string[]; credit: string; zones: ZoneMeta[];
  };
  // Tabla de la paleta a bloques del juego (lo desconocido se queda en piedra).
  const map = new Uint8Array(256).fill(Block.Stone);
  meta.palette.forEach((name, i) => {
    const b = (Block as unknown as Record<string, number>)[name];
    map[i] = typeof b === 'number' ? b : Block.Stone;
  });
  const translate = (a: Uint8Array) => {
    for (let i = 0; i < a.length; i++) a[i] = map[a[i]];
    return a;
  };
  let off = 8 + len;
  const take = (n: number) => {
    if (off + n > raw.length) throw new Error('Paquete de región incompleto');
    const out = raw.slice(off, off + n);
    off += n;
    return out;
  };
  const zones: RegionZone[] = meta.zones.map((z) => {
    const n = z.w * z.h;
    const H = take(n), T = translate(take(n)), B = take(n), M = translate(take(n)), R = take(n), D = take(n);
    const templates = z.templates.map((t) => ({ ...t, vox: translate(take(t.sx * t.sy * t.sz)) }));
    return {
      key: z.key, dim: z.dim as Dim, name: z.name, w: z.w, h: z.h,
      x0: z.dim * DIM_SPACING - Math.floor(z.w / 2), z0: -Math.floor(z.h / 2),
      H, T, B, M, R, D, templates,
      portals: z.portals, labels: z.labels, stars: z.stars, mission: z.mission, arrival: z.arrival, route: z.route,
    };
  });
  return { credit: meta.credit, zones };
}

// El paquete se publica cifrado (AES-GCM 256): 12 bytes de IV y después el texto cifrado con su etiqueta.
// La clave (base64) solo está en Firestore families/familia/config/main (campo barrioKey), legible por cuentas permitidas.
export async function decryptPack(sealed: Uint8Array<ArrayBuffer>, keyB64: string): Promise<Uint8Array> {
  const raw = Uint8Array.from(atob(keyB64), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.slice(0, 12) }, key, sealed.slice(12));
  return new Uint8Array(plain);
}
