// Pruebas de la diferencia de mundos y la compresión (se ejecutan con npm test).
import { World } from '../src/world/World';
import { Block } from '../src/world/blocks';
import { applyDiff, baseWorldData, encodeDiff, pack, packWorld, unpack, unpackWorld } from '../src/world/WorldDiff';

let fails = 0;
const ok = (cond: boolean, name: string, extra = '') => {
  console.log(`${cond ? 'OK ' : 'MAL'} ${name} ${extra}`);
  if (!cond) fails++;
};
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

(async () => {
  const seed = 4242;
  let t = performance.now();
  const base = baseWorldData(seed);
  ok(base.length === 256 * 256 * 48, 'mundo base', `${(performance.now() - t).toFixed(0)} ms`);
  ok(baseWorldData(seed) === base, 'mundo base en caché');

  // Sin cambios: diferencia vacía.
  ok(encodeDiff(base, base.slice()).length === 0, 'sin cambios la diferencia está vacía');

  // Cambios sueltos, tramos y bordes.
  const w = new World(seed);
  w.set(0, 0, 0, Block.Air, false);
  w.set(255, 47, 255, Block.Gold, false);
  for (let x = 10; x < 60; x++) for (let y = 20; y < 30; y++) w.set(x, y, 100, Block.Planks, false);
  for (let i = 0; i < 2000; i++) w.set((i * 37) % 256, (i * 11) % 48, (i * 101) % 256, Block.Stone, false);
  const diff = encodeDiff(base, w.data);
  ok(same(applyDiff(base, diff), w.data), 'aplicar la diferencia da el mismo mundo', `${diff.length} bytes`);

  t = performance.now();
  const packed = await packWorld(seed, w.data);
  const packMs = performance.now() - t;
  t = performance.now();
  const back = await unpackWorld(seed, packed);
  ok(same(back, w.data), 'empaquetar y desempaquetar el mundo', `${packed.length} bytes, ${packMs.toFixed(0)} y ${(performance.now() - t).toFixed(0)} ms`);
  ok(packed.length < 64 * 1024, 'el paquete cabe en un trozo de 64 KB');

  // Mundo muy cambiado (todo aire hasta y=20): sigue funcionando.
  const big = base.slice();
  big.fill(0, 0, 256 * 256 * 20);
  const pbig = await packWorld(seed, big);
  ok(same(await unpackWorld(seed, pbig), big), 'mundo muy cambiado', `${pbig.length} bytes`);

  // Datos cualesquiera con pack y unpack.
  const text = new TextEncoder().encode(JSON.stringify({ a: 1, b: 'hola'.repeat(500) }));
  ok(same(await unpack(await pack(text)), text), 'pack y unpack de datos sueltos');

  // Diferencia rota: error, nunca un mundo mal.
  let threw = false;
  try { applyDiff(base, new Uint8Array([0x80, 0x80, 0x80])); } catch { threw = true; }
  ok(threw, 'diferencia rota da error');

  console.log(fails ? `${fails} fallos` : 'TODO OK');
  process.exit(fails ? 1 : 0);
})();
