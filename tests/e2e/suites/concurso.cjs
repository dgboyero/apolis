// Concurso jugado con el dedo: 10 aciertos con comodines, racha y medalla de oro (915x412) y todo mal sin medalla (780x360).
const { sleep } = require('../lib.cjs');
const { openMini, setSize, checkLayout, state, medal, waitCard, leave } = require('../mini2.cjs');

async function waitQuestion(s, i) {
  for (let t = 0; t < 8000; t += 100) {
    const st = await state(s);
    if (st.phase === 'question' && st.i === i) return st;
    if (st.phase === 'end') return st;
    await sleep(100);
  }
  return state(s);
}

async function game(s, good, label) {
  const coins0 = await s.inv('coins');
  const m0 = await medal(s, 'concurso');
  if (!(await openMini(s, '🎤 Concurso'))) return;
  await s.tap('.mini2 [data-act="solo"]', 'Solo');
  let math = 0;
  for (let i = 0; i < 10; i++) {
    const st = await waitQuestion(s, i);
    if (st.phase !== 'question') break;
    const q = await s.ev(() => document.querySelector('.qz-q').textContent);
    if (q.startsWith('🔢')) math++;
    if (i === 0) {
      await checkLayout(s, 'pregunta');
      await s.snap(`${label}_pregunta`);
      if (good) {
        await s.tap('.mini2 .qz-half', '50 %');
        const st2 = await state(s);
        s.ok(st2.used50 && st2.removed.length === 1 && st2.removed[0] !== st2.answer, 'el 50 % quita una mala');
        await s.snap(`${label}_50`);
      }
    }
    if (i === 1 && good) {
      await s.tap('.mini2 .qz-hint', 'Pista');
      const note = await s.ev(() => document.querySelector('.qz-note').textContent);
      s.ok(note.startsWith('💡') && note.length > 5, 'la pista se ve', note);
      await s.snap(`${label}_pista`);
    }
    const pick = good ? st.answer : [0, 1, 2].find((k) => k !== st.answer);
    await s.tap(`.mini2 .qz-opt[data-opt="${pick}"]`, `respuesta ${i + 1}`);
    if (i === 3) { await sleep(300); await s.snap(`${label}_respuesta`); await checkLayout(s, 'respuesta con dato'); }
  }
  s.ok(math === 3, 'tres preguntas de mates en la ronda', String(math));
  const text = await waitCard(s, 8000);
  await s.snap(`${label}_final`);
  const st = await state(s);
  const coins1 = await s.inv('coins');
  if (good) {
    s.ok(st.correct === 10 && st.bestStreak === 10 && /Medalla de oro/.test(text), '10 aciertos, racha 10 y oro', text);
    s.ok(coins1 - coins0 === 30, 'premio de 30 monedas', `${coins0} a ${coins1}`);
    s.ok((await s.ev(() => window.__apolis.minis.stats.best['concurso.racha'])) === 10, 'récord de racha guardado');
  } else {
    s.ok(st.correct === 0 && /Casi/.test(text), 'todo mal y sin medalla', text);
    s.ok(coins1 === coins0 && (await medal(s, 'concurso')) === m0, 'sin premio');
  }
  await checkLayout(s, 'cartel final');
  await leave(s, `el concurso (${label})`);
}

module.exports = async function concurso(s, url) {
  await s.newGame(url);
  s.step = 'ganar 915';
  await game(s, true, 'g915');
  await setSize(s, 780, 360);
  s.step = 'perder 780';
  await game(s, false, 'p780');
  s.step = 'ganar 780';
  await game(s, true, 'g780');
};
