import { meshChunk, type ChunkResult, type MeshArrays, type MeshTables } from './ChunkMesher';

export type MeshRequest =
  | { type: 'init'; tables: MeshTables }
  | { type: 'mesh'; key: number; cx: number; cz: number; version: number; vox: Uint8Array; biomes?: Uint8Array };

export interface MeshReply {
  key: number;
  version: number;
  res: ChunkResult;
  ms: number;
}

let tables: MeshTables | undefined;

function buffers(mesh: MeshArrays | null): ArrayBuffer[] {
  if (!mesh) return [];
  return [mesh.pos.buffer, mesh.nor.buffer, mesh.col.buffer, mesh.uv.buffer, mesh.idx.buffer] as ArrayBuffer[];
}

self.onmessage = ({ data }: MessageEvent<MeshRequest>) => {
  if (data.type === 'init') {
    tables = data.tables;
    return;
  }
  if (!tables) return;
  const start = performance.now();
  const res = meshChunk(data.vox, data.cx, data.cz, tables, data.biomes);
  const reply: MeshReply = { key: data.key, version: data.version, res, ms: performance.now() - start };
  (self as unknown as Worker).postMessage(reply, [...buffers(res.solid), ...buffers(res.water)]);
};
