// Saltos 1, 2 y 3 jugados con el dedo desde el libro de capítulos: ganar cada nivel, perder uno y volver al mundo.
const { sleep } = require('../lib.cjs');
const { playCourse } = require('../bots/saltos.cjs');

async function openFromBook(s, label) {
  if (!(await s.tap('.chapter-menu-btn', 'libro de capítulos'))) return false;
  await sleep(400);
  await s.snap(`libro_${label.replace(/\W+/g, '')}`);
  const sel = `.chapter-menu button:text-is("${label}")`;
  if (!(await s.tap(sel, `opción ${label}`))) return false;
  for (let i = 0; i < 40; i++) {
    if (await s.ev(() => !!window.__apolisChapter?.state)) return true;
    await sleep(250);
  }
  return s.ok(false, `se abre ${label}`);
}

module.exports = async function saltos(s, url) {
  await s.newGame(url);

  for (const level of [1, 2, 3]) {
    s.step = `saltos${level}`;
    const coins0 = await s.inv('coins');
    if (!(await openFromBook(s, `🏃 Saltos ${level}`))) continue;
    await sleep(800);
    await s.snap('empieza');
    const r = await playCourse(s, 'win', 300);
    s.ok(r.moved, 'el joystick mueve al jugador');
    await s.snap('final');
    const won = r.end?.outcome === 'win';
    s.ok(won, `se gana Saltos ${level}`, `outcome ${r.end?.outcome}, plataforma ${r.last} de ${r.end?.route.length - 1}, vidas ${r.end?.lives}`);
    if (!won) {
      // Atascado: salir con la X para no dejar la prueba colgada.
      if (!r.end?.outcome) await s.tap('.apolis-platformer .ap-exit', 'X de salir');
      else await s.tap('.apolis-platformer .ap-continue', 'Continuar');
      await sleep(800);
      await s.worldOk(`saltos ${level}`);
      continue;
    }
    const got = r.end.coins;
    await s.tap('.apolis-platformer .ap-continue', 'Continuar');
    await sleep(1000);
    const coins1 = await s.inv('coins');
    s.ok(coins1 === coins0 + got + 5, 'premio en monedas', `${coins0} a ${coins1}, recogidas ${got} + 5`);
    await s.worldOk(`saltos ${level}`);
  }

  s.step = 'saltos_perder';
  const coins0 = await s.inv('coins');
  if (await openFromBook(s, '🏃 Saltos 1')) {
    await sleep(600);
    const r = await playCourse(s, 'lose', 200);
    await s.snap('perdido');
    s.ok(r.end?.outcome === 'lose', 'se pierde al caer tres veces', `outcome ${r.end?.outcome}, vidas ${r.end?.lives}`);
    if (r.end?.outcome) {
      const msg = await s.ev(() => document.querySelector('.apolis-platformer .ap-card h2')?.textContent);
      s.ok(/vidas/.test(msg || ''), 'cartel de fin al perder', msg);
      await s.tap('.apolis-platformer .ap-continue', 'Continuar');
    } else {
      await s.tap('.apolis-platformer .ap-exit', 'X de salir');
    }
    await sleep(1000);
    s.ok((await s.inv('coins')) === coins0, 'perder no da premio');
    await s.worldOk('perder en saltos');
  }

  // Salir a mitad con la X.
  s.step = 'saltos_salir';
  if (await openFromBook(s, '🏃 Saltos 1')) {
    await sleep(600);
    await s.tap('.apolis-platformer .ap-exit', 'X de salir');
    await sleep(1000);
    s.ok(!(await s.ev(() => !!document.querySelector('.apolis-platformer'))), 'la X cierra los saltos');
    await s.worldOk('salir de saltos');
  }
};
