// Tiro con arco jugado con el dedo: apuntar arrastrando, soltar con la fuerza buena y ganar medalla (915x412),
// y tirar mal a propósito para quedarse sin medalla (780x360).
const { sleep } = require('../lib.cjs');
const { openMini, setSize, checkLayout, state, medal, waitCard, leave } = require('../mini2.cjs');

async function shoot(s, good) {
  const rect = await s.ev(() => { const r = document.querySelector('.mini2-arco canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  let fx = rect.x + rect.w * 0.5, fy = rect.y + rect.h * 0.55;
  await s.touch('touchStart', [{ x: fx, y: fy, id: 3 }]);
  if (!good) {
    await sleep(40);
    await s.touch('touchMove', [{ x: fx - 380, y: fy - 40, id: 3 }]);
    await sleep(250);
    await s.touch('touchEnd', []);
    return;
  }
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    const r = await s.ev(() => { const m = window.__apolisMini; return { st: m.state(), tg: m.targetAt(0.56) }; });
    const want = { x: r.tg.x - r.st.windPx, y: r.tg.y };
    const dx = want.x - r.st.aim.x, dy = want.y - r.st.aim.y;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      fx += dx; fy += dy;
      await s.touch('touchMove', [{ x: fx, y: fy, id: 3 }]);
    }
    if (Date.now() - t0 > 200 && r.st.phase === 'draw' && Math.abs(r.st.power - r.st.ideal) < 4 && Math.abs(dx) < 6) break;
    await sleep(10);
  }
  await s.touch('touchEnd', []);
}

async function game(s, good, label) {
  const coins0 = await s.inv('coins');
  const m0 = await medal(s, 'arco');
  if (!(await openMini(s, 'Tiro con arco'))) return;
  for (let r = 0; r < 3; r++) {
    await s.tap('.mini2 [data-act="go"]', `empezar ronda ${r + 1}`);
    await sleep(400);
    if (r === 0) await checkLayout(s, 'arco apuntando');
    for (let a = 0; a < 3; a++) {
      for (let i = 0; i < 40 && (await state(s)).phase !== 'aim'; i++) await sleep(100);
      await shoot(s, good);
      if (a === 1) await s.snap(`${label}_r${r + 1}`);
      for (let i = 0; i < 30 && (await state(s)).phase !== 'card'; i++) await sleep(100);
      await sleep(900);
    }
  }
  const text = await waitCard(s, 5000);
  const st = await state(s);
  await s.snap(`${label}_final`);
  const coins1 = await s.inv('coins');
  if (good) {
    s.ok(st.points >= 40 && /Medalla de (oro|plata)/.test(text), 'medalla de oro o plata con buenos tiros', `${st.points} puntos: ${text}`);
    s.ok(coins1 - coins0 === Math.round(st.points / 3), 'monedas según los puntos', `${coins0} a ${coins1}`);
    s.ok(['gold', 'silver'].includes(await medal(s, 'arco')), 'medalla guardada');
  } else {
    s.ok(st.points < 20 && /Casi/.test(text), 'sin medalla con malos tiros', `${st.points} puntos: ${text}`);
    s.ok(coins1 === coins0 && (await medal(s, 'arco')) === m0, 'sin premio');
  }
  await checkLayout(s, 'cartel del arco');
  await leave(s, `arco (${label})`);
}

module.exports = async function arco(s, url) {
  await s.newGame(url);
  s.step = 'ganar 915';
  await game(s, true, 'g915');
  await setSize(s, 780, 360);
  s.step = 'perder 780';
  await game(s, false, 'p780');
  s.step = 'ganar 780';
  await game(s, true, 'g780');
};
