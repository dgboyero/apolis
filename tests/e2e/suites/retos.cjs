// Retos de construcción jugados con el dedo: torre de 10 (subiendo con saltos) y muro de 5x3, con medalla y monedas.
const { sleep } = require('../lib.cjs');
const { aimAt, aimTop, flat, openBook, pickInMenu, ignoreAudioNoise } = require('../mundo.cjs');

async function startChallenge(s, title) {
  await openBook(s);
  await pickInMenu(s, '.chapter-menu', 'Retos de construcción');
  await sleep(800);
  s.ok(await s.visible('.build-menu'), 'sale el menú de retos');
  await s.snap(`menu_retos_${title.split(' ')[0]}`);
  await pickInMenu(s, '.build-menu', title);
  await sleep(500);
  const shown = await s.page.locator('.build-panel b').textContent().catch(() => '');
  s.ok(shown.includes(title), `reto ${title} empezado`, shown);
}

async function closeWin(s, what) {
  let ok = false;
  for (let i = 0; i < 15 && !ok; i++) { await sleep(200); ok = await s.visible('.build-win'); }
  s.ok(ok, `sale la medalla de ${what}`);
  await s.snap(`medalla_${what}`);
  if (ok) await s.tap('.build-win button', '¡Genial!');
  await sleep(300);
}

module.exports = async function retos(s, url) {
  await s.newGame(url);
  await s.addInv(3, 40); // piedra para construir
  const base = await s.ev(() => ({ x: Math.floor(window.__apolis.player.pos.x) + 20, z: Math.floor(window.__apolis.player.pos.z) }));
  const G = await s.ev((b) => window.__apolis.world.surfaceHeight(b.x, b.z), base);

  // ---------- Torre de 10 ----------
  s.step = 'torre';
  await flat(s, base.x, base.z, G, 6);
  await s.tp(base.x + 0.5, G + 0.01, base.z + 0.5);
  await sleep(500);
  await startChallenge(s, 'Torre de 10');
  // Mirar al suelo arrastrando el dedo.
  await aimAt(s, { x: base.x + 0.5, y: G - 5, z: base.z + 0.5 });
  const jump = await s.center('#btn-jump');
  const place = await s.center('#btn-place');
  s.ok(!!jump && !!place, 'botones de saltar y poner a la vista');
  const coins0 = await s.inv('coins');
  let placed = 0;
  // Con el móvil lento algún salto no llega a tiempo: se reintenta, como haría un niño.
  for (let i = 0; i < 30 && placed < 10; i++) {
    const y0 = await s.ev(() => window.__apolis.player.pos.y);
    // Un dedo salta y otro pone el bloque debajo en lo alto del salto.
    await s.touch('touchStart', [{ x: jump.x, y: jump.y, id: 2 }]);
    let t = 0;
    while (t < 20 && (await s.ev(() => window.__apolis.player.pos.y)) < y0 + 1.05) { await sleep(15); t++; }
    await s.touch('touchStart', [{ x: jump.x, y: jump.y, id: 2 }, { x: place.x, y: place.y, id: 3 }]);
    await sleep(40);
    await s.touch('touchEnd', []);
    await sleep(500);
    const y1 = await s.ev(() => window.__apolis.player.pos.y);
    if (y1 > y0 + 0.9) placed++;
    // Volver a mirar abajo por si se ha movido la vista.
    if (i % 3 === 2) await aimAt(s, { x: base.x + 0.5, y: y1 - 6, z: base.z + 0.5 });
  }
  s.ok(placed >= 10, 'se sube poniendo bloques debajo con saltar y poner', `${placed} bloques`);
  await closeWin(s, 'torre');
  const coins1 = await s.inv('coins');
  s.ok(coins1 >= coins0 + 15, 'llegan las monedas de la torre', `${coins0} a ${coins1}`);
  const medals = await s.ev(() => JSON.parse(localStorage.getItem('apolis.medals') || '{}'));
  s.ok(!!medals['build.tower'], 'medalla de la torre guardada');
  // Bajar de la torre (se deja caer al lado, con daño de caída si toca).
  await s.tp(base.x + 3.5, G + 0.01, base.z + 0.5);
  await s.worldOk('la torre');

  // ---------- Muro 5x3 ----------
  s.step = 'muro';
  const wx = base.x - 30;
  await flat(s, wx, base.z, G, 6);
  // De pie a 3 bloques del muro, mirando hacia él.
  await s.tp(wx - 2.5, G + 0.01, base.z + 0.5);
  await sleep(500);
  await startChallenge(s, 'Muro grande');
  const wallX = wx + 1;
  // El suelo real donde está de pie (por si el terreno no quedó a la altura esperada).
  const GW = await s.ev(() => Math.floor(window.__apolis.player.pos.y + 0.01));
  if (GW !== G) console.log(`    muro: suelo a ${GW} y no a ${G}`);
  // Hueco limpio entre el jugador y el muro (a veces queda un bloque del terreno delante).
  await s.ev(([x0, x1, z0, y]) => { const W = window.__apolis.world; for (let x = x0; x <= x1; x++) for (let z = z0 - 3; z <= z0 + 3; z++) { W.set(x, y - 1, z, 1); for (let k = 0; k < 4; k++) W.set(x, y + k, z, 0); } }, [wx - 2, wallX + 1, base.z, GW]);
  await sleep(300);
  // David y Juncal vienen a saludar y a veces se ponen justo delante del muro: se les manda lejos un rato.
  await s.ev(() => { const f = window.__apolis.game().family; for (const k of ['davidPos', 'juncalPos', 'davidHome', 'juncalHome']) f[k]?.set?.(f[k].x + 60, f[k].y, f[k].z + 60); });
  const coins2 = await s.inv('coins');
  const pl = await s.center('#btn-place');
  let ok = 0;
  for (let row = 0; row < 2; row++) {
    for (let k = -2; k <= 2; k++) {
      const z = base.z + k;
      await aimTop(s, wallX, GW - 1 + row, z);
      const before = await s.ev(([x, y, z]) => window.__apolis.world.get(x, y, z), [wallX, GW + row, z]);
      await s.tapAt(pl.x, pl.y);
      await sleep(150);
      const after = await s.ev(([x, y, z]) => window.__apolis.world.get(x, y, z), [wallX, GW + row, z]);
      if (before === 0 && after !== 0) ok++;
      else {
        const why = await s.ev(([x, y, z]) => {
          const A = window.__apolis;
          const h = A.world.raycast(A.player.eye(), A.player.lookDir(), 6);
          return { want: [x, y, z], hit: h?.hit, prev: h?.prev, eye: A.player.eye().toArray().map((v) => +v.toFixed(2)), pitch: +A.player.pitch.toFixed(3), yaw: +A.player.yaw.toFixed(3), before: A.world.get(x, y, z) };
        }, [wallX, GW + row, z]);
        console.log('    muro sin poner', JSON.stringify(why));
      }
    }
  }
  s.ok(ok >= 9, 'muro de 5x2 puesto con el botón de poner', `${ok} de 10`);
  await s.snap('muro');
  await closeWin(s, 'muro');
  const coins3 = await s.inv('coins');
  s.ok(coins3 >= coins2 + 20, 'llegan las monedas del muro', `${coins2} a ${coins3}`);
  await s.worldOk('el muro');

  // ---------- Dejar un reto ----------
  s.step = 'dejar';
  await startChallenge(s, 'Escalera');
  await s.tap('.build-min', 'minimizar reto');
  await sleep(200);
  s.ok(await s.visible('.build-chip'), 'el reto se minimiza en un botón');
  await s.tap('.build-chip', 'abrir reto');
  await sleep(200);
  await openBook(s);
  await pickInMenu(s, '.chapter-menu', 'Retos de construcción');
  await sleep(500);
  await pickInMenu(s, '.build-menu', 'Dejar el reto');
  await sleep(300);
  s.ok(!(await s.visible('.build-panel')) && !(await s.visible('.build-chip')), 'se puede dejar el reto');
  await s.worldOk('dejar el reto');
  ignoreAudioNoise(s);
};
