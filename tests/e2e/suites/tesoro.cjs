// Búsqueda del tesoro jugada con el dedo: empezar desde el libro, mapa, acercarse con el joystick, ganar, premio y abandonar.
const { sleep } = require('../lib.cjs');
const { aimAt, openBook, pickInMenu, ignoreAudioNoise } = require('../mundo.cjs');

module.exports = async function tesoro(s, url) {
  await s.newGame(url);
  s.step = 'empezar';
  await openBook(s);
  await pickInMenu(s, '.chapter-menu', 'tesoro');
  await sleep(1200);
  s.ok(await s.visible('.hunt-panel'), 'sale el panel de la búsqueda');
  s.ok(await s.visible('.hunt-map'), 'sale el mapa');
  await s.snap('tesoro_mapa');
  // Botones del panel dentro de la pantalla y sin tapar.
  for (const sel of ['.hunt-map-btn', '.hunt-quit']) {
    const c = await s.center(sel);
    s.ok(c && c.w >= 48 && c.h >= 48 && c.x > 0 && c.x < 915 && c.y > 0 && c.y < 412, `botón ${sel} grande y en pantalla`, JSON.stringify(c));
  }
  await s.tap('.hunt-map-btn', 'cerrar mapa');
  await sleep(300);
  s.ok(!(await s.visible('.hunt-map')), 'el mapa se cierra con el dedo');
  await s.tap('.hunt-map-btn', 'abrir mapa');
  await sleep(300);
  s.ok(await s.visible('.hunt-map'), 'el mapa se abre con el dedo');
  await s.tap('.hunt-map-btn', 'cerrar mapa');

  s.step = 'buscar';
  const t = await s.ev(() => JSON.parse(localStorage.getItem('apolis.treasureHunt')));
  if (!s.ok(!!t, 'hay tesoro escondido')) return;
  // Viaje largo por teletransporte hasta 12 bloques, el último tramo andando con el joystick.
  // Se elige un lado con camino llano hasta el tesoro (entre árboles o cuestas el niño también rodearía).
  const ang = await s.ev((tt) => {
    const W = window.__apolis.world;
    let best = 0, bestScore = Infinity;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      let score = 0;
      for (let r = 1; r <= 12; r++) {
        const h = W.surfaceHeight(Math.floor(tt.x + 0.5 + Math.cos(a) * r), Math.floor(tt.z + 0.5 + Math.sin(a) * r));
        score += Math.abs(h - tt.y) > 1 ? 10 : Math.abs(h - tt.y);
      }
      if (score < bestScore) { bestScore = score; best = a; }
    }
    return best;
  }, t);
  const sx = t.x + 0.5 + Math.cos(ang) * 12, sz = t.z + 0.5 + Math.sin(ang) * 12;
  const sy = await s.ev(([x, z]) => window.__apolis.world.surfaceHeight(Math.floor(x), Math.floor(z)), [sx, sz]);
  await s.tp(sx, sy + 0.1, sz);
  await sleep(2500);
  const heat = await s.page.locator('.hunt-heat').textContent();
  s.ok(/caliente|quemas/i.test(heat), 'cerca del tesoro dice caliente', heat);
  const hint = await s.page.locator('.hunt-hint').textContent();
  s.ok(/Pista/.test(hint), 'se ven las pistas', hint);
  await s.snap('tesoro_cerca');
  const coins0 = await s.inv('coins');
  const stick = await s.center('#stick');
  let won = false;
  for (let leg = 0; leg < 8 && !won; leg++) {
    await aimAt(s, { x: t.x + 0.5, y: t.y + 0.5, z: t.z + 0.5 });
    await s.touch('touchStart', [{ x: stick.x, y: stick.y, id: 7 }]);
    for (let k = 1; k <= 5; k++) { await s.touch('touchMove', [{ x: stick.x, y: stick.y - k * 9, id: 7 }]); await sleep(16); }
    // Saltar a la vez por si hay un escalón.
    const jump = await s.center('#btn-jump');
    for (let k = 0; k < 6 && !won; k++) {
      await s.touch('touchStart', [{ x: stick.x, y: stick.y - 45, id: 7 }, { x: jump.x, y: jump.y, id: 8 }]);
      await sleep(250);
      await s.touch('touchMove', [{ x: stick.x, y: stick.y - 45, id: 7 }]);
      await sleep(150);
      won = await s.visible('.hunt-win');
    }
    await s.touch('touchEnd', []);
  }
  s.ok(won, 'se encuentra el tesoro andando');
  await s.snap('tesoro_ganado');
  const coins1 = await s.inv('coins');
  s.ok(coins1 >= coins0 + 25, 'llega el premio de monedas', `${coins0} a ${coins1}`);
  s.ok(!(await s.visible('.hunt-panel')), 'el panel de búsqueda se quita al ganar');
  if (won) {
    const c = await s.center('.hunt-win button');
    s.ok(c && c.y < 412 && c.h >= 48, 'botón ¡Vale! en pantalla', JSON.stringify(c));
    await s.tap('.hunt-win button', '¡Vale!');
    await sleep(300);
    s.ok(!(await s.visible('.hunt-win')), 'la tarjeta se cierra con el dedo');
  }
  await s.worldOk('ganar el tesoro');

  s.step = 'abandonar';
  await openBook(s);
  await pickInMenu(s, '.chapter-menu', 'tesoro');
  await sleep(1000);
  const t2 = await s.ev(() => JSON.parse(localStorage.getItem('apolis.treasureHunt')));
  s.ok(!!t2, 'se puede empezar otra búsqueda');
  await s.tap('.hunt-quit', 'abandonar');
  await sleep(400);
  const st = await s.ev((p) => ({ panel: !document.querySelector('.hunt-panel').hidden, map: !document.querySelector('.hunt-map').hidden, chest: p ? window.__apolis.world.get(p.x, p.y, p.z) : -1, save: localStorage.getItem('apolis.treasureHunt') }), t2);
  s.ok(!st.panel && !st.map && st.save === null, 'abandonar quita panel, mapa y búsqueda', JSON.stringify(st));
  await s.snap('tesoro_abandonado');
  await s.worldOk('abandonar el tesoro');
  ignoreAudioNoise(s);
};
