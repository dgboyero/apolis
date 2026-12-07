// Minas jugadas con el dedo: entrar por el portal del mundo, bajar dos pisos rompiendo rocas,
// salir con lo encontrado, y en otra visita quedarse sin energía.
const { sleep } = require('../lib.cjs');
const { playMines } = require('../bots/minas.cjs');
const dedos = require('../bots/dedos.cjs');

const ORES = { 16: 'carbón', 17: 'cobre', 18: 'hierro', 19: 'oro', 20: 'lapislázuli', 21: 'roja', 22: 'diamante' };
// Minerales (bloques) y geodas (objeto de la granja, v0.8).
const oreCount = (s) => s.ev((ids) => ids.reduce((n, id) => n + window.__apolis.ctx.inventory.count(Number(id)), 0) + window.__apolis.ctx.inventory.count('geode'), Object.keys(ORES));
const waitMines = async (s) => {
  for (let i = 0; i < 40; i++) {
    if (await s.ev(() => !!window.__apolisMines)) return true;
    await sleep(250);
  }
  return false;
};

module.exports = async function minas(s, url) {
  await s.newGame(url);

  s.step = 'portal';
  const spot = await s.ev(() => window.__apolis.game().chapters.serialize()[0]);
  if (!s.ok(!!spot, 'hay portal de minas')) return;
  // El niño llega andando desde fuera de la explanada (por delante del portal), con el joystick y saltando escalones.
  await s.ev((sp) => {
    const A = window.__apolis;
    const x = sp[0], z = sp[2] + 6;
    A.player.pos.set(x, A.world.surfaceHeight(Math.floor(x), Math.floor(z)) + 0.01, z);
    A.player.vel.set(0, 0, 0);
    A.player.yaw = 0;
    A.player.pitch = 0;
  }, spot);
  await sleep(600);
  s.ok(!(await s.visible('.chapter-enter')), 'lejos del portal no sale Entrar');
  const stick = await s.center('#stick');
  const jumpBtn = await s.center('#btn-jump');
  const f = dedos(s);
  await f.down(3, stick.x, stick.y);
  for (let i = 1; i <= 5; i++) { await f.move(3, stick.x, stick.y - i * 9); await sleep(16); }
  const trail = [];
  for (let i = 0; i < 60 && !(await s.visible('.chapter-enter')); i++) {
    trail.push(await s.ev(() => { const p = window.__apolis.player.pos; return `${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)} hp${window.__apolis.ctx.health?.hp}`; }));
    // Un toque a Saltar de vez en cuando, con el otro dedo, para subir los escalones.
    if (i % 3 === 0) { await f.down(4, jumpBtn.x, jumpBtn.y); await sleep(120); await f.up(4); }
    // El joystick del mundo solo lee la dirección al mover el dedo: se mueve un poco tras recolocarlo.
    await f.move(3, stick.x + (i % 2), stick.y - 45);
    await sleep(250);
  }
  await f.upAll();
  await s.snap('portal');
  const near = await s.ev((sp) => { const p = window.__apolis.player.pos; return `jugador ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} portal ${sp.join(',')}`; }, spot);
  s.ok(await s.visible('.chapter-enter'), 'al llegar al portal sale Entrar', `${near} camino ${trail.filter((_, i) => i % 4 === 0).join(' | ')}`);
  if (!(await s.tap('.chapter-enter', 'Entrar: Minas'))) return;
  s.ok(await waitMines(s), 'se abren las minas por el portal');

  s.step = 'ganar';
  await sleep(600);
  await s.snap('piso1');
  const ores0 = await oreCount(s);
  const coins0 = await s.inv('coins');
  const r = await playMines(s, { floors: 2, mode: 'win', maxSeconds: 300 });
  await s.snap('piso3');
  s.ok(r.moved, 'el joystick mueve al minero');
  s.ok(r.end && r.end.depth >= 3, 'baja dos pisos rompiendo rocas', `piso ${r.end?.depth}, golpes ${r.strikes}, energía ${r.end?.energy}`);
  const loot = r.end?.loot ?? {};
  await s.tap('.apolis-mines .mine-exit', 'Salir');
  await sleep(1000);
  const ores1 = await oreCount(s);
  const coins1 = await s.inv('coins');
  const lootOres = Object.entries(loot).filter(([k]) => k !== 'coins').reduce((n, [, v]) => n + v, 0);
  s.ok(ores1 - ores0 === lootOres && coins1 - coins0 === (loot.coins ?? 0), 'lo encontrado llega a la mochila', `${JSON.stringify(loot)}, minerales ${ores0} a ${ores1}`);
  await s.worldOk('las minas');

  s.step = 'perder';
  if (await s.tap('.chapter-menu-btn', 'libro')) {
    await sleep(300);
    await s.tap('.chapter-menu button:text-is("⛏️ Minas")', 'opción Minas');
    if (s.ok(await waitMines(s), 'se abren las minas por el libro')) {
      await sleep(500);
      const r2 = await playMines(s, { mode: 'lose', maxSeconds: 200 });
      s.ok(r2.end === null || r2.end.finished, 'los bichos dejan sin energía y se sale solo', `energía ${r2.end?.energy}`);
      await sleep(1000);
      s.ok(!(await s.ev(() => !!document.querySelector('.apolis-mines'))), 'pantalla de mina cerrada al desmayarse');
      await s.worldOk('desmayarse en la mina');
    }
  }
};
