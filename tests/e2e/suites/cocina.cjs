// Cocina jugada con el dedo: sopa con zanahorias y tomate (cortar, remover y hornear) que va a la mochila,
// receta sin ingredientes que explica qué cultivar y práctica sin premio (915x412), plato quemado que no gasta
// nada y plato que se come y da corazones (780x360).
const { sleep } = require('../lib.cjs');
const { openMini, setSize, checkLayout, state, medal, waitCard, leave, cardText } = require('../mini2.cjs');

async function waitScreen(s, name, ms = 5000) {
  for (let t = 0; t < ms; t += 100) {
    const st = await state(s);
    if (st?.screen === name) return st;
    await sleep(100);
  }
  s.ok(false, `aparece el paso ${name}`);
  return state(s);
}

async function doCut(s) {
  await waitScreen(s, 'cut');
  for (let i = 0; i < 6; i++) await s.tap('.mini2 .ck-cut', 'cuchillo');
}

async function doStir(s, label) {
  const st = await waitScreen(s, 'stir');
  const { x, y, r } = st.pot;
  const R = r * 0.6;
  await s.touch('touchStart', [{ x: x + R, y, id: 2 }]);
  for (let i = 1; i <= 3.3 * 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    await s.touch('touchMove', [{ x: x + Math.cos(a) * R, y: y + Math.sin(a) * R, id: 2 }]);
    if (i === 30 && label) await s.snap(label);
    await sleep(16);
  }
  await s.touch('touchEnd', []);
}

async function doBake(s, good, label) {
  const st0 = await waitScreen(s, 'bake');
  await checkLayout(s, 'horno');
  if (label) await s.snap(label);
  for (let t = 0; t < 8000; t += 30) {
    const st = await state(s);
    if (st.screen !== 'bake') return;
    if (good && st.needle >= st0.zone[0] + 3) { await s.tap('.mini2 .ck-take', '¡Sacar!'); return; }
    await sleep(30);
  }
}

async function cookSoup(s, bakeGood, label) {
  await s.tap('.mini2 [data-rec="dish_soup"]', 'receta sopa');
  await doCut(s);
  await doStir(s, `${label}_remover`);
  await doBake(s, bakeGood, `${label}_horno`);
  return waitCard(s, 6000);
}

module.exports = async function cocina(s, url) {
  await s.newGame(url);

  s.step = 'sopa 915';
  await s.addInv('carrot', 2);
  await s.addInv('tomato', 1);
  let coins0 = await s.inv('coins');
  if (await openMini(s, 'Cocina')) {
    await checkLayout(s, 'menú de recetas');
    await s.snap('menu');
    const text = await cookSoup(s, true, 'g915');
    await s.snap('sopa_lista');
    s.ok(/Sopa de huerta/.test(text) && /mochila/.test(text) && /Medalla/.test(text), 'sopa lista con medalla', text);
    s.ok((await s.inv('dish_soup')) === 1 && (await s.inv('carrot')) === 0 && (await s.inv('tomato')) === 0, 'la sopa va a la mochila y se gastan los ingredientes');
    s.ok((await s.inv('coins')) > coins0 && !!(await medal(s, 'cocina')), 'monedas y medalla de cocina');
    await checkLayout(s, 'cartel del plato');
    await s.tap('.mini2 [data-act="menu"]', 'Guardar');
    await sleep(400);

    s.step = 'sin ingredientes 915';
    await s.tap('.mini2 [data-rec="dish_pie"]', 'receta pastel sin ingredientes');
    const miss = await waitCard(s, 3000);
    await s.snap('falta');
    s.ok(/Planta semillas de calabaza/.test(miss) && /trigo/.test(miss), 'explica qué cultivar', miss);
    coins0 = await s.inv('coins');
    await s.tap('.mini2 [data-act="practice"]', 'Practicar');
    await doCut(s);
    await doBake(s, true);
    const pr = await waitCard(s, 6000);
    s.ok(/práctica/.test(pr) && (await s.inv('coins')) === coins0, 'práctica sin premio', pr);
    await s.snap('practica');
    await leave(s, 'la cocina');
    s.ok((await s.inv('dish_soup')) === 1, 'la sopa sigue en la mochila al volver');
  }

  await setSize(s, 780, 360);
  s.step = 'quemar 780';
  await s.addInv('carrot', 2);
  await s.addInv('tomato', 1);
  if (await openMini(s, 'Cocina')) {
    await checkLayout(s, 'menú de recetas');
    const text = await cookSoup(s, false, 'p780');
    await s.snap('quemada');
    s.ok(/No ha salido bien/.test(text), 'se quema si no se saca a tiempo', text);
    s.ok((await s.inv('carrot')) === 2 && (await s.inv('tomato')) === 1 && (await s.inv('dish_soup')) === 1, 'no se gastan ingredientes ni hay plato');
    await s.tap('.mini2 [data-act="menu"]', 'Otra receta');
    await sleep(400);

    s.step = 'comer 780';
    await s.ev(() => { window.__apolis.ctx.health.hp = 4; window.__apolis.ctx.health.heal(0); });
    const t2 = await cookSoup(s, true, 'g780');
    s.ok(/Sopa de huerta/.test(t2), 'segunda sopa lista', t2);
    await checkLayout(s, 'cartel del plato');
    await s.snap('comer');
    await s.tap('.mini2 [data-act="eat"]', 'Comer');
    await sleep(400);
    const hp = await s.ev(() => window.__apolis.ctx.health.hp);
    s.ok(hp === 7 && (await s.inv('dish_soup')) === 1, 'comer da 3 corazones y gasta el plato nuevo', `hp ${hp}`);
    s.ok(/Elige/.test(await s.ev(() => document.querySelector('.mini2-info').textContent)) || !(await cardText(s)), 'vuelve al menú');
    await leave(s, 'la cocina (comer)');
  }
};
