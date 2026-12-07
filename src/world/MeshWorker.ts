// Web Worker de mallado: recibe los bloques de un trozo (con borde) y devuelve sus arrays.
// El hilo principal solo tiene que crear la BufferGeometry, así no se atasca al cargar el mundo.
import { meshChunk, type MeshArrays, type MeshTables } from './ChunkMesher';

type In = { type: 'init'; tables: MeshTables } | { type: 'mesh'; i: number; version: number; vox: Uint8Array };

let tables: MeshTables | null = null;

const buffers = (m: MeshArrays | null): ArrayBuffer[] =>
  m ? [m.pos.buffer, m.nor.buffer, m.col.buffer, m.uv.buffer, m.idx.buffer] as ArrayBuffer[] : [];

self.onmessage = (e: MessageEvent<In>) => {
  const msg = e.data;
  if (msg.type === 'init') {
    tables = msg.tables;
    return;
  }
  if (!tables) return;
  const t = performance.now();
  const res = meshChunk(msg.vox, msg.i, tables);
  const ms = performance.now() - t;
  (self as unknown as Worker).postMessage(
    { i: msg.i, version: msg.version, res, ms },
    [...buffers(res.solid), ...buffers(res.water)],
  );
};
