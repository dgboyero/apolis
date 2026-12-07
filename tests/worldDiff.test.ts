// Pruebas del guardado por diferencia (v0.9), la compresión y la conversión de partidas antiguas (npm test).
import { World } from '../src/world/World';
import { Block } from '../src/world/blocks';
import { pack, unpack, packWorld, unpackWorld } from '../src/world/WorldDiff';
import { gensFor } from '../src/world/gen/WorldGens';
import { Dim, DIM_SPACING } from '../src/world/gen/ChunkGen';
import { convertLegacy, legacyShape } from '../src/save/Legacy';
import type { SaveData } from '../src/save/SaveGame';

let fails = 0;
const ok = (cond: boolean, name: string, extra = '') => {
  console.log(`${cond ? 'OK ' : 'MAL'} ${name} ${extra}`);
  if (!cond) fails++;
};
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

(async () => {
  const seed = 4242;

  // Sin cambios: diferencia sin regiones.
  const empty = new World(seed);
  const fresh = empty.exportDiff();
  const back0 = new World(seed);
  ok(back0.importDiff(fresh), 'mundo sin cambios', `${fresh.length} bytes`);

  // Cambios sueltos, tramos, bordes y otra dimensión.
  const w = new World(seed);
  const edits: Array<[number, number, number, Block]> = [
    [0, 0, 0, Block.Air], [255, 47, 255, Block.Gold], [-384, 5, -384, Block.Planks], [639, 63, 639, Block.Glass],
    [Dim.Fire * DIM_SPACING, 20, 0, Block.Lava],
  ];
  for (let i = 0; i < 2000; i++) w.set((i * 37) % 256, (i * 11) % 48, (i * 101) % 256, Block.Stone, false);
  for (let x = 10; x < 60; x++) for (let y = 20; y < 30; y++) w.set(x, y, 100, Block.Planks, false);
  for (const [x, y, z, b] of edits) w.set(x, y, z, b, false);
  const diff = w.exportDiff();
  const w2 = new World(seed);
  w2.importDiff(diff);
  let equal = true;
  for (const [x, y, z, b] of edits) equal &&= w2.get(x, y, z) === b;
  for (let x = 10; x < 60; x++) for (let y = 20; y < 30; y++) equal &&= w2.get(x, y, 100) === Block.Planks;
  ok(equal, 'importar la diferencia da el mismo mundo', `${diff.length} bytes`);
  ok(same(w2.exportDiff(), diff), 'exportar otra vez da la misma diferencia');
  ok(w.exportDiff(Dim.Fire).length < diff.length, 'diferencia de una sola dimensión');

  // Empaquetado comprimido.
  const packed = await packWorld(w);
  const w3 = new World(seed);
  ok(await unpackWorld(w3, packed) && w3.get(255, 47, 255) === Block.Gold, 'empaquetar y desempaquetar el mundo', `${packed.length} bytes`);
  const text = new TextEncoder().encode(JSON.stringify({ a: 1, b: 'hola'.repeat(500) }));
  ok(same(await unpack(await pack(text)), text), 'pack y unpack de datos sueltos');

  // Diferencia rota: error, nunca un mundo mal.
  let threw = false;
  try { new World(seed).importDiff(new Uint8Array([0x80, 0x80, 0x80])); } catch { threw = true; }
  ok(threw, 'diferencia rota da error');

  // Partida antigua de v0.8 (256 x 48 x 256): se coloca en el núcleo con su contenido exacto.
  const gens = gensFor(seed);
  const ref = new World(seed, gens);
  const SX = 256, H = 48;
  const old = new Uint8Array(SX * SX * H);
  for (let y = 0; y < H; y++) for (let z = 0; z < SX; z++) for (let x = 0; x < SX; x++) old[x + z * SX + y * SX * SX] = ref.get(x, y, z);
  // Lo que el viejo generador hacía distinto (vetas y árboles) más lo construido por el jugador.
  for (let i = 0; i < 40000; i++) old[(i * 7919) % old.length] = (i % 3 === 0 ? Block.CoalOre : i % 3 === 1 ? Block.Air : Block.Planks);
  for (let x = 100; x < 140; x++) for (let y = 30; y < 48; y++) old[x + 128 * SX + y * SX * SX] = Block.Glass;
  const save: SaveData = { version: 1, seed, world: old, player: { x: 120, y: 30, z: 128, yaw: 1, pitch: 0 }, extras: { flags: [] } };
  ok(!!legacyShape(save), 'reconoce la partida antigua');
  const t = performance.now();
  const conv = convertLegacy(save);
  const convMs = performance.now() - t;
  ok(!legacyShape(conv) && conv.seed === seed && conv.player.x === 120, 'convierte la partida antigua', `${conv.world.length} bytes, ${convMs.toFixed(0)} ms`);
  const loaded = new World(seed, gensFor(seed));
  loaded.importDiff(conv.world);
  let exact = true;
  for (let y = 0; y < 64 && exact; y++) {
    for (let z = 0; z < SX && exact; z++) {
      for (let x = 0; x < SX; x++) {
        const want = y < H ? old[x + z * SX + y * SX * SX] : Block.Air;
        if (loaded.get(x, y, z) !== want) { exact = false; console.log('  distinto en', x, y, z); break; }
      }
    }
  }
  ok(exact, 'el núcleo es idéntico al mundo antiguo');
  ok(loaded.get(-200, 20, -200) === ref.get(-200, 20, -200), 'fuera del núcleo sigue el mundo nuevo');
  ok(conv.world.length < 2 * 1024 * 1024, 'la diferencia convertida es pequeña');

  // v0.2 (64 x 32 x 64).
  const tiny = new Uint8Array(64 * 64 * 32).fill(Block.Stone);
  const conv2 = convertLegacy({ ...save, world: tiny });
  const l2 = new World(seed, gensFor(seed));
  l2.importDiff(conv2.world);
  ok(l2.get(63, 31, 63) === Block.Stone && l2.get(10, 40, 10) === Block.Air, 'convierte la partida de v0.2');

  console.log(fails ? `${fails} fallos` : 'TODO OK');
  process.exit(fails ? 1 : 0);
})();
