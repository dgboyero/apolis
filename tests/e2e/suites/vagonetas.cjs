// Vagonetas jugadas con el dedo: llegar a la meta con medalla y premio (915x412 y 780x360) y chocar tres veces sin medalla.
const { sleep } = require('../lib.cjs');
const { openMini, setSize, checkLayout, state, medal, waitCard, leave } = require('../mini2.cjs');

// Bot que toca los botones: esquiva (gana) o busca los choques (pierde).
async function drive(s, mode) {
  const t0 = Date.now();
  let st;
  while (Date.now() - t0 < 90000) {
    st = await state(s);
    if (!st || st.done) break;
    if (!st.running) { await sleep(100); continue; }
    const near = st.ahead.filter((o) => o.d > -0.3);
    const threat = (l, maxD) => near.some((o) => o.kind !== 'beam' && o.lane === l && o.d < maxD);
    const beam = near.find((o) => o.kind === 'beam' && o.d < st.speed * 0.45 + 1);
    if (mode === 'win') {
      if (beam && st.duck <= 0 && st.jump <= 0) { await s.tap('.vg-duck', 'agacharse'); continue; }
      let target = st.lane;
      if (threat(st.lane, 24)) target = [-1, 0, 1].filter((l) => !threat(l, 30)).sort((a, b) => Math.abs(a - st.lane) - Math.abs(b - st.lane))[0] ?? st.lane;
      else {
        const gem = st.gemsAhead.find((g) => g.d < 16);
        if (gem && !threat(gem.lane, 30) && Math.abs(gem.lane - st.lane) === 1) target = gem.lane;
      }
      if (target !== st.lane) { await s.tap(target < st.lane ? '.vg-left' : '.vg-right', 'cambio de vía'); continue; }
      // Roca sin vía libre: saltar.
      const rock = near.find((o) => o.kind === 'rock' && o.lane === st.lane && o.d < st.speed * 0.3);
      if (rock && st.jump <= 0) { await s.tap('.vg-jump', 'saltar'); continue; }
    } else {
      const next = near.find((o) => o.kind !== 'beam');
      if (next && next.lane !== st.lane) { await s.tap(next.lane < st.lane ? '.vg-left' : '.vg-right', 'ir hacia la roca'); continue; }
    }
    await sleep(40);
  }
  return st;
}

async function round(s, mode, label) {
  const coins0 = await s.inv('coins');
  const m0 = await medal(s, 'vagonetas');
  if (!(await openMini(s, 'Vagonetas'))) return;
  await s.snap(`${label}_inicio`);
  await s.tap('.mini2 [data-act="go"]', '¡Vamos!');
  await sleep(2000);
  await checkLayout(s, 'vagonetas en marcha');
  await s.snap(`${label}_carrera`);
  const st = await drive(s, mode);
  const text = await waitCard(s);
  await s.snap(`${label}_final`);
  const coins1 = await s.inv('coins');
  if (mode === 'win') {
    s.ok(st?.done === 'win' && /Meta/.test(text) && /Medalla/.test(text), 'llega a la meta con medalla', `${st?.done} ${st?.hearts} vidas, ${st?.gems} gemas: ${text}`);
    s.ok(coins1 - coins0 === st.gems + 10, 'premio de gemas y meta', `${coins0} a ${coins1}`);
    s.ok(!!(await medal(s, 'vagonetas')), 'medalla guardada', await medal(s, 'vagonetas'));
  } else {
    s.ok(st?.done === 'lose' && /parado/.test(text), 'tres choques y se acaba', `${st?.done}: ${text}`);
    s.ok(coins1 - coins0 === st.gems, 'sin premio de meta', `${coins0} a ${coins1}`);
    s.ok((await medal(s, 'vagonetas')) === m0, 'sin medalla nueva');
  }
  await checkLayout(s, 'cartel final');
  await leave(s, `vagonetas (${label})`);
}

module.exports = async function vagonetas(s, url) {
  await s.newGame(url);
  s.step = 'ganar 915';
  await round(s, 'win', 'g915');
  await setSize(s, 780, 360);
  s.step = 'perder 780';
  await round(s, 'lose', 'p780');
  s.step = 'ganar 780';
  await round(s, 'win', 'g780');
};
