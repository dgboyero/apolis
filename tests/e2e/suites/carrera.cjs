// Carrera de obstáculos jugada con el dedo: llegar a la meta con récord y premio, y salir a medias sin premio.
const { sleep } = require('../lib.cjs');
const { playCourse } = require('../bots/saltos.cjs');

async function openRace(s) {
  if (!(await s.tap('.chapter-menu-btn', 'libro de capítulos'))) return false;
  await sleep(400);
  if (!(await s.tap('.chapter-menu button:text-is("🏁 Carrera")', 'opción Carrera'))) return false;
  for (let i = 0; i < 40; i++) {
    if (await s.ev(() => !!window.__apolisChapter?.state)) return true;
    await sleep(250);
  }
  return s.ok(false, 'se abre la carrera');
}

module.exports = async function carrera(s, url) {
  await s.newGame(url);

  s.step = 'meta';
  const coins0 = await s.inv('coins');
  if (await openRace(s)) {
    await sleep(600);
    await s.snap('salida');
    const r = await playCourse(s, 'win', 400);
    await s.snap('meta');
    s.ok(r.moved, 'el joystick mueve al corredor');
    const won = r.end?.outcome === 'win';
    s.ok(won, 'se llega a la meta', `plataforma ${r.last} de ${r.end?.route.length - 1}, tiempo ${r.end?.clock?.toFixed(1)} s`);
    if (won) {
      const msg = await s.ev(() => document.querySelector('.apolis-platformer .ap-card')?.textContent);
      s.ok(/Meta/.test(msg || '') && /récord/i.test(msg || ''), 'cartel de meta con récord', msg);
      const got = r.end.coins;
      await s.tap('.apolis-platformer .ap-continue', 'Continuar');
      await sleep(1000);
      const coins1 = await s.inv('coins');
      s.ok(coins1 === coins0 + got + 15, 'premio de meta y récord', `${coins0} a ${coins1}, recogidas ${got} + 15`);
      s.ok(await s.ev(() => JSON.parse(localStorage.getItem('apolis.race') || '{}').best > 0), 'se guarda el récord');
    } else {
      await s.tap('.apolis-platformer .ap-exit', 'X de salir');
      await sleep(800);
    }
    await s.worldOk('la carrera');
  }

  s.step = 'abandonar';
  const coins2 = await s.inv('coins');
  if (await openRace(s)) {
    await sleep(600);
    const q = await playCourse(s, 'quit', 60);
    await s.tap('.apolis-platformer .ap-exit', 'X de salir');
    await sleep(1000);
    s.ok(!(await s.ev(() => !!document.querySelector('.apolis-platformer'))), 'la X cierra la carrera');
    // Se quedan las monedas cogidas por el camino, sin el premio de meta.
    s.ok((await s.inv('coins')) === coins2 + (q.end?.coins ?? 0), 'salir a medias no da premio de meta', `${coins2} a ${await s.inv('coins')}`);
    await s.worldOk('abandonar la carrera');
  }
};
