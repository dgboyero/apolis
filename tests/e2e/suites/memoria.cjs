// Memoria jugada con el dedo: ganar solo con medalla (24 cartas, 915x412), perder por intentos (780x360)
// y partida de dos jugadores por turnos en el mismo móvil (780x360).
const { sleep } = require('../lib.cjs');
const { openMini, setSize, checkLayout, state, medal, waitCard, leave } = require('../mini2.cjs');

const tapCard = (s, i) => s.tap(`.mini2 .mm-card[data-i="${i}"]`, `carta ${i}`);

async function waitFree(s) {
  for (let i = 0; i < 30; i++) {
    const st = await state(s);
    if (!st.locked) return st;
    await sleep(100);
  }
  return state(s);
}

// Perfecto: cada pareja a la primera. Fallar: siempre dos cartas distintas.
async function playCards(s, mode) {
  for (let k = 0; k < 200; k++) {
    const st = await waitFree(s);
    if (st.done) return st;
    const free = st.faces.map((f, i) => i).filter((i) => !st.matched[i]);
    let a, b;
    if (mode === 'win') {
      a = free[0];
      b = free.find((i) => i !== a && st.faces[i] === st.faces[a]);
    } else {
      a = free[0];
      b = free.find((i) => st.faces[i] !== st.faces[a]);
    }
    await tapCard(s, a);
    await tapCard(s, b);
    if (k === 0) await s.snap(`${mode}_dos_cartas`);
  }
  return state(s);
}

async function start(s, modeBtn, sizeBtn) {
  if (!(await openMini(s, 'Memoria'))) return false;
  await s.tap(`.mini2 [data-act="${modeBtn}"]`, modeBtn);
  await sleep(300);
  await s.tap(`.mini2 [data-act="${sizeBtn}"]`, sizeBtn);
  await sleep(500);
  return true;
}

module.exports = async function memoria(s, url) {
  await s.newGame(url);

  s.step = 'ganar 24 cartas 915';
  let coins0 = await s.inv('coins');
  if (await start(s, 'solo', 's12')) {
    await checkLayout(s, '24 cartas');
    await s.snap('tablero24');
    const st = await playCards(s, 'win');
    const text = await waitCard(s, 5000);
    await s.snap('ganar');
    s.ok(st.done && st.attempts === 12 && /Todas las parejas/.test(text), 'todas las parejas en 12 intentos', text);
    s.ok((await medal(s, 'memoria')) === 'gold', 'medalla de oro guardada');
    s.ok((await s.inv('coins')) - coins0 === 22, 'premio 12 + 10 monedas', `${coins0} a ${await s.inv('coins')}`);
    s.ok(await s.ev(() => JSON.parse(localStorage.getItem('apolis.fun') || '{}').unlocked?.includes('furn_lamp_star') === true), 'mueble de premio');
    await leave(s, 'memoria (ganar)');
  }

  await setSize(s, 780, 360);
  s.step = 'perder 780';
  coins0 = await s.inv('coins');
  if (await start(s, 'solo', 's6')) {
    await checkLayout(s, '12 cartas');
    const st = await playCards(s, 'lose');
    const text = await waitCard(s, 5000);
    await s.snap('perder');
    s.ok(st.done && st.attempts === 18 && /Se acabaron/.test(text), 'se acaban los 18 intentos', text);
    s.ok((await s.inv('coins')) === coins0, 'sin premio al perder');
    await leave(s, 'memoria (perder)');
  }

  s.step = 'dos jugadores 780';
  coins0 = await s.inv('coins');
  if (await start(s, 'duo', 's8')) {
    await checkLayout(s, '16 cartas por turnos');
    await s.snap('turnos');
    // Jugador 1 falla una vez (pasa el turno) y luego el jugador 2 encuentra todas.
    let st = await state(s);
    const a = 0, b = st.faces.findIndex((f) => f !== st.faces[0]);
    await tapCard(s, a); await tapCard(s, b);
    st = await waitFree(s);
    s.ok(st.turn === 2, 'al fallar pasa el turno al jugador 2');
    st = await playCards(s, 'win');
    const text = await waitCard(s, 5000);
    await s.snap('turnos_final');
    s.ok(st.done && st.scores[1] === 8 && /Gana .*Jugador 2/.test(text), 'gana el jugador 2', text);
    s.ok((await s.inv('coins')) - coins0 === 4, 'premio de la partida a dos');
    await leave(s, 'memoria (dos jugadores)');
  }
};
