// Olimpiada del cole jugada con el dedo: el cole en el mundo, botón de la entrada, las tres pruebas
// hasta ganar y perdiendo alguna, medallero, monedas, copa para la casa y vuelta al mundo.
// En 915x412 y también en 780x360 (segunda sesión).
const { sleep, mobileSession } = require('../lib.cjs');
const { aimAt, openBook, pickInMenu, ignoreAudioNoise } = require('../mundo.cjs');

const st = (s) => s.ev(() => window.__apolisOlimpiada?.state() ?? null);
const screen = (s) => s.ev(() => window.__apolisOlimpiada?.screen() ?? null);

async function waitFor(s, fn, ms = 10000, every = 100) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await fn();
    if (v) return v;
    await sleep(every);
  }
  return null;
}

// Toque rápido en el centro de un botón ya conocido (para el juego, sin esperas largas).
async function quickTap(s, c, id = 2) {
  if (!c) return;
  await s.touch('touchStart', [{ x: c.x, y: c.y, id }]);
  await sleep(30);
  await s.touch('touchEnd', []);
}

// Toque a tiempo: mide el ritmo del juego y la latencia, busca cuándo la marca estará en la zona buena
// (good(estado, tiempoDelJuego)) y toca en el centro de esa ventana. Así el bot no depende de lo rápido que vaya la prueba.
const pp = (t, period) => { const p = ((t / period) % 1 + 1) % 1; return p < 0.5 ? p * 2 : 2 - p * 2; };
async function timedTap(s, ol, good) {
  const read = () => s.ev(() => ({ x: window.__apolisOlimpiada?.state() ?? null, now: performance.now() }));
  const a = await read();
  await sleep(120);
  const r0 = Date.now();
  const b = await read();
  const rtt = Date.now() - r0;
  if (!a.x || !b.x || a.x.phase !== b.x.phase || b.now <= a.now) return false;
  const rate = Math.max(0.05, (b.x.t - a.x.t) / ((b.now - a.now) / 1000));
  const lead = rtt / 1000 + 0.03;
  for (let tau = lead; tau < 4; tau += 0.005) {
    if (!good(b.x, b.x.t + tau * rate)) continue;
    let end = tau;
    while (end < tau + 2 && good(b.x, b.x.t + end * rate)) end += 0.005;
    const mid = (tau + end) / 2;
    const at = r0 + rtt / 2 + mid * 1000 - rtt / 2;
    const wait = at - Date.now();
    if (wait > 0) await sleep(wait);
    await quickTap(s, await btn(s, ol));
    // Se espera a que el juego atienda el toque: si no, el siguiente toque caería en la fase siguiente.
    const phase = b.x.phase, t1 = Date.now();
    while (Date.now() - t1 < 1500 && (await s.ev(() => window.__apolisOlimpiada?.state()?.phase ?? null)) === phase) await sleep(40);
    return true;
  }
  return false;
}

const btn = (s, ol) => s.ev((id) => {
  const b = document.querySelector(`.apolis-olimpiada [data-ol="${id}"]`);
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
}, ol);

// Todo lo visible de la Olimpiada cabe en la pantalla y los botones miden 48 px o más.
async function fits(s, where, W, H) {
  const r = await s.ev(([w, h]) => {
    const out = [];
    for (const b of document.querySelectorAll('.apolis-olimpiada button')) {
      const q = b.getBoundingClientRect();
      if (!q.width || getComputedStyle(b).visibility === 'hidden') continue;
      if (q.left < -1 || q.top < -1 || q.right > w + 1 || q.bottom > h + 1) out.push(`fuera ${b.textContent.trim()}`);
      if (q.height < 47.5) out.push(`bajo ${b.textContent.trim()} ${Math.round(q.height)}`);
      const top = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      if (top && !b.contains(top)) out.push(`tapado ${b.textContent.trim()}`);
    }
    const card = document.querySelector('.apolis-olimpiada .ol-card');
    if (card) {
      const c = card.getBoundingClientRect();
      if (c.top < 0 || c.bottom > h || card.scrollHeight > card.clientHeight + 2) out.push('la tarjeta no cabe');
    }
    return out;
  }, [W, H]);
  s.ok(r.length === 0, `todo cabe y nada se pisa: ${where}`, r.join(', '));
}

// Ir al cole (preparación) y abrir la Olimpiada con el botón de la puerta.
async function openFromDoor(s) {
  const cole = await s.ev(() => window.__apolisCole);
  if (!s.ok(!!cole, 'el cole está construido en el mundo')) return false;
  // Un poco más atrás para ver la fachada con el rótulo, y luego a la puerta.
  if (!s.cole) {
    // Solo la primera vez: fachada, piscina por dentro y pabellón con el tatami (para mirar las capturas).
    s.cole = true;
    const views = [
      ['fachada_del_cole', [cole.door.x, cole.g + 0.05, cole.door.z - 4], [cole.door.x, cole.g + 4, cole.door.z + 2]],
      ['piscina', [cole.ox + 38, cole.g + 0.05, cole.oz + 12], [cole.ox + 38, cole.g - 1, cole.oz + 4]],
      ['pabellon', [cole.ox + 9, cole.g + 0.05, cole.oz + 19], [cole.ox + 9, cole.g - 1, cole.oz + 27]],
      ['pistas', [cole.ox + 44, cole.g + 0.05, cole.oz + 22], [cole.ox + 27, cole.g, cole.oz + 30]],
    ];
    for (const [name, p, look] of views) {
      await s.tp(p[0], p[1], p[2]);
      await sleep(1200);
      await aimAt(s, { x: look[0], y: look[1], z: look[2] });
      await sleep(600);
      await s.snap(name);
    }
  }
  await s.tp(cole.door.x, cole.g + 0.05, cole.door.z - 1.5);
  await sleep(1200);
  const shown = await waitFor(s, () => s.visible('.cole-olimpiada-btn'), 6000);
  s.ok(!!shown, 'junto a la puerta sale el botón 🏅 Olimpiada');
  if (!shown) return false;
  await s.snap('puerta_del_cole');
  await s.tap('.cole-olimpiada-btn', 'botón Olimpiada');
  if (!(await waitFor(s, async () => (await screen(s)) === 'menu' || !!(await s.ev(() => !!document.querySelector('.apolis-olimpiada'))), 15000))) {
    // Pista para depurar si el toque no abre nada, y un segundo intento.
    const info = await s.ev(() => ({ hud: getComputedStyle(document.getElementById('hud')).visibility, btn: !document.querySelector('.cole-olimpiada-btn')?.hidden,
      overlay: !!document.querySelector('.apolis-olimpiada'), book: !document.querySelector('.chapter-menu')?.hidden }));
    s.log.push(`primer toque sin menú: ${JSON.stringify(info)}`);
    console.log('  primer toque sin menú', JSON.stringify(info));
    if (info.btn) await s.tap('.cole-olimpiada-btn', 'botón Olimpiada (otra vez)');
  }
  const opened = !!(await waitFor(s, async () => (await screen(s)) === 'menu', 45000));
  const why = opened ? '' : JSON.stringify(await s.ev(() => ({ hook: typeof window.__apolisOlimpiada, screen: window.__apolisOlimpiada?.screen?.() ?? null,
    card: document.querySelector('.apolis-olimpiada .ol-card')?.textContent?.slice(0, 80) ?? null, hud: getComputedStyle(document.getElementById('hud')).visibility })));
  return s.ok(opened, 'el botón abre el menú de la Olimpiada', why);
}

async function waitResult(s, ms) {
  const ok = await waitFor(s, async () => (await screen(s)) === 'resultado', ms, 150);
  await sleep(1000); // los botones del resultado tardan un momento en responder
  return ok;
}

// ---------- Natación ----------
async function swim(s, mode) {
  const ok = await waitFor(s, async () => (await st(s))?.phase === 'race', 25000);
  if (!s.ok(!!ok, 'empieza la carrera de natación')) return;
  const L = await btn(s, 'left'), R = await btn(s, 'right'), S = await btn(s, 'sprint');
  let side = 0, sprinted = false, shot = false, k = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 50000) {
    if (mode === 'win') {
      // Brazadas alternas a ritmo fijo (unos 0,32 s), mirando el estado solo de vez en cuando.
      const wait = t0 + k * 320 - Date.now();
      if (wait > 0) await sleep(wait);
      k++;
      await quickTap(s, side ? R : L);
      side ^= 1;
      if (k % 3) continue;
      const x = await st(s);
      if (!x) break;
      if (!sprinted && x.d >= 35 && x.energy > 0.1) {
        await quickTap(s, S, 3);
        sprinted = true;
      }
    } else {
      const x = await st(s);
      if (!x) break;
      if (!shot && x.d > 3) { shot = true; await s.snap('natacion_carrera'); }
      // Machacar siempre el mismo brazo: no hay ritmo.
      await quickTap(s, L);
      await sleep(120);
    }
  }
  if (mode === 'win') s.ok(sprinted, 'se usa el sprint del final');
}

// ---------- Judo ----------
async function judo(s, belt, mode) {
  if (!(await s.tap(`.apolis-olimpiada [data-ol="belt${belt}"]`, `cinturón ${belt}`))) return;
  await sleep(300);
  await s.tap('.apolis-olimpiada [data-ol="bow"]', 'Saludar al empezar');
  await waitFor(s, async () => (await st(s))?.phase === 'grip', 5000);
  await s.snap(`judo_${mode}`);
  const t0 = Date.now();
  let saw = {};
  while (Date.now() - t0 < 120000) {
    const x = await st(s);
    if (!x) break;
    saw[x.phase] = true;
    if (x.phase === 'bow2') {
      await sleep(200);
      await s.tap('.apolis-olimpiada [data-ol="bow"]', 'Saludar al terminar');
      await sleep(1800);
      continue;
    }
    if (mode === 'lose') { await sleep(150); continue; }
    if (x.phase === 'grip') await timedTap(s, 'grip', (y, t) => Math.abs(pp(t, y.gripPeriod) - y.zone) < y.gripHalf * 0.5);
    else if (x.phase === 'unbalance') { await sleep(250); await quickTap(s, await btn(s, x.lean < 0 ? 'left' : 'right')); }
    else if (x.phase === 'throw') await timedTap(s, 'throw', (y, t) => Math.abs(pp(t, y.throwPeriod) - y.zone) < 0.04);
    else if (x.phase === 'defend') await timedTap(s, 'defend', (y, t) => 1 - t / y.defendTime <= 0.2 && 1 - t / y.defendTime >= 0.05);
    else { await sleep(30); continue; }
    await sleep(120);
  }
  s.ok(saw.bow2, 'el combate termina con el saludo');
  if (mode === 'win') s.ok(saw.unbalance && saw.throw, 'se agarra, desequilibra y proyecta');
}

// ---------- Baloncesto ----------
async function basket(s, mode) {
  if (!(await s.tap(`.apolis-olimpiada [data-ol="${mode}"]`, `modo ${mode}`))) return;
  const t0 = Date.now();
  let snapped = false, blocks = 0;
  while (Date.now() - t0 < 150000) {
    const x = await st(s);
    if (!x) break;
    if (x.phase === 'aim') await timedTap(s, 'shoot', (y, t) => Math.abs(38 + 36 * pp(t, 2.2) - 55) < 4);
    else if (x.phase === 'power') {
      if (!snapped) { snapped = true; await s.snap(`baloncesto_${mode}_fuerza`); }
      await timedTap(s, 'shoot', (y, t) => Math.abs(pp(t, y.powerPeriod) - y.ideal) < y.tol * 0.45);
    } else if (x.phase === 'defend') { if (await timedTap(s, 'block', (y, t) => 1 - t / 1.5 <= 0.2 && 1 - t / 1.5 >= 0.05)) blocks++; }
    else { await sleep(30); continue; }
    await sleep(150);
  }
  if (mode !== 'tiros') s.ok(blocks > 0, 'se hacen tapones en defensa');
}

async function resultText(s) {
  return s.ev(() => document.querySelector('.apolis-olimpiada [data-ol="resultado"]')?.textContent ?? '');
}

module.exports = async function olimpiada(s, url) {
  if (process.env.OLIMPIADA_SOLO780) return small(s, url);
  await s.page.goto(url).catch(() => {});
  await sleep(3000);
  await s.newGame(url);

  s.step = 'cole';
  const map = await s.ev(() => {
    const p = window.__apolis.ctx.places.get('cole');
    const v = window.__apolis.ctx.places.get('village');
    return p && v ? Math.hypot(p.x - v.x, p.z - v.z) : null;
  });
  s.ok(map !== null && map < 220, 'el cole está cerca de la aldea y en los sitios del mapa', `${Math.round(map)} bloques, descartes ${JSON.stringify(await s.ev(() => window.__apolisCole?.stats))}`);
  const diff = await s.ev(() => window.__apolis.world.exportDiff().length);
  if (!(await openFromDoor(s))) return;
  await s.snap('menu');
  await fits(s, 'menú 915x412', 915, 412);
  const title = await s.ev(() => document.querySelector('.apolis-olimpiada .ol-card h2')?.textContent);
  s.ok(/Olimpiada del cole/.test(title || ''), 'sin cuenta el menú dice «Olimpiada del cole»', title);

  // Natación: ganar con ritmo y perder machacando.
  s.step = 'natacion';
  let coins = await s.inv('coins');
  await s.tap('.apolis-olimpiada [data-ol="natacion"]', 'Natación');
  await sleep(400);
  await fits(s, 'natación', 915, 412);
  await swim(s, 'win');
  await waitResult(s, 8000);
  let txt = await resultText(s);
  await s.snap('natacion_resultado');
  s.ok(/🥇/.test(txt), 'natación con ritmo: medalla de oro', txt);
  s.ok((await s.inv('coins')) > coins, 'la medalla da monedas', `${coins} a ${await s.inv('coins')}`);
  await fits(s, 'resultado', 915, 412);
  await s.tap('.apolis-olimpiada [data-ol="otra"]', 'Otra vez');
  await swim(s, 'lose');
  await waitResult(s, 10000);
  txt = await resultText(s);
  s.ok(/sin medalla/i.test(txt), 'machacando el mismo brazo se pierde', txt);
  s.ok(await s.ev(() => JSON.parse(localStorage.getItem('apolis.mini')).medals['olimpiada.natacion'] === 'gold'), 'perder no quita el oro guardado');
  await s.tap('.apolis-olimpiada [data-ol="pruebas"]', 'Pruebas');
  await sleep(400);

  // Judo: perder sin defender y ganar al cinturón verde.
  s.step = 'judo';
  await s.tap('.apolis-olimpiada [data-ol="judo"]', 'Judo');
  await sleep(400);
  await s.snap('judo_elegir');
  await fits(s, 'judo elegir rival', 915, 412);
  await judo(s, 0, 'lose');
  await waitResult(s, 8000);
  txt = await resultText(s);
  s.ok(/gana el rival/i.test(txt), 'judo sin defender: gana el rival', txt);
  await s.tap('.apolis-olimpiada [data-ol="otra"]', 'Otra vez');
  await sleep(400);
  coins = await s.inv('coins');
  await judo(s, 2, 'win');
  await waitResult(s, 8000);
  txt = await resultText(s);
  await s.snap('judo_resultado');
  s.ok(/🥇/.test(txt) && /verde/.test(txt), 'judo: gana al cinturón verde con oro', txt);
  s.ok((await s.inv('coins')) > coins, 'el judo da monedas');
  await s.tap('.apolis-olimpiada [data-ol="pruebas"]', 'Pruebas');
  await sleep(400);

  // Baloncesto: concurso de tiros y partido 2 contra 2.
  s.step = 'baloncesto';
  await s.tap('.apolis-olimpiada [data-ol="baloncesto"]', 'Baloncesto');
  await sleep(400);
  await fits(s, 'baloncesto elegir', 915, 412);
  // Concurso de tiros: se juega hasta sacar el oro (como un niño que lo intenta otra vez), como mucho 4 veces.
  coins = await s.inv('coins');
  let cupSeen = false, tries = 0, before = coins;
  for (; tries < 3; tries++) {
    if (tries) { await s.tap('.apolis-olimpiada [data-ol="otra"]', 'Otra vez'); await sleep(400); }
    before = await s.inv('coins');
    await basket(s, 'tiros');
    await waitResult(s, 8000);
    txt = await resultText(s);
    cupSeen ||= /copa/i.test(txt);
    if (/🥇/.test(txt)) break;
  }
  await s.snap('baloncesto_resultado');
  s.ok(/🥇/.test(txt), 'concurso de tiros con oro', `intento ${Math.min(tries + 1, 3)}: ${txt}`);
  s.ok(cupSeen, 'con las tres medallas se gana la copa');
  s.ok((await s.inv('coins')) >= before + 15, 'el oro da monedas', `${before} a ${await s.inv('coins')}`);
  s.ok((await s.inv('coins')) >= coins + 35, 'oro y copa dan monedas en total', `${coins} a ${await s.inv('coins')}`);
  const fun = await s.ev(() => JSON.parse(localStorage.getItem('apolis.fun') || '{}').unlocked || []);
  s.ok(fun.includes('furn_olympic_cup'), 'la copa queda desbloqueada para la casa');
  await s.tap('.apolis-olimpiada [data-ol="otra"]', 'Otra vez');
  await sleep(400);
  await basket(s, 'p2');
  await waitResult(s, 8000);
  txt = await resultText(s);
  await s.snap('partido_resultado');
  s.ok(/Marcador/.test(txt), 'el partido 2 contra 2 termina con marcador', txt);
  await s.tap('.apolis-olimpiada [data-ol="pruebas"]', 'Pruebas');
  await sleep(400);

  // Medallero.
  s.step = 'medallero';
  await s.tap('.apolis-olimpiada [data-ol="medallero"]', 'Medallero');
  await sleep(400);
  await s.snap('medallero');
  await fits(s, 'medallero', 915, 412);
  txt = await s.ev(() => document.querySelector('.apolis-olimpiada .ol-card')?.textContent ?? '');
  s.ok((txt.match(/Oro/g) || []).length >= 3 && /Copa ganada/.test(txt), 'medallero con tres oros y la copa', txt.slice(0, 160));
  await s.tap('.apolis-olimpiada [data-ol="volver"]', 'Volver');
  await sleep(300);
  await s.tap('.apolis-olimpiada [data-ol="salir"]', 'Salir');
  await sleep(1000);
  s.ok(!(await s.ev(() => !!document.querySelector('.apolis-olimpiada'))), 'Salir cierra la Olimpiada');
  s.ok((await s.ev(() => window.__apolis.world.exportDiff().length)) === diff, 'el cole no entra en el guardado (diferencia igual)');
  await s.worldOk('la Olimpiada');

  // Desde el libro de capítulos y con la X.
  s.step = 'libro';
  await openBook(s);
  await pickInMenu(s, '.chapter-menu', 'Olimpiada');
  s.ok(!!(await waitFor(s, async () => (await screen(s)) === 'menu', 25000)), 'el libro abre la Olimpiada');
  await s.tap('.apolis-olimpiada .ol-exit', 'X de salir');
  await sleep(1000);
  await s.worldOk('salir con la X');
  ignoreAudioNoise(s);

  // ---------- Segunda sesión en 780x360 ----------
  await small(s, url);
};

// Segunda sesión en 780x360 (también se puede lanzar sola con OLIMPIADA_SOLO780=1).
async function small(s, url) {
  // La primera partida se deja en blanco: dos juegos 3D a la vez sin GPU van a tirones y falsean la prueba.
  await s.page.goto('about:blank').catch(() => {});
  const port = Number(new URL(url).port);
  const s2 = await mobileSession(s.page.context().browser(), 'olimpiada-780', port);
  s2.cole = true; // sin las capturas del edificio, ya hechas en 915x412
  try {
    await s2.page.setViewportSize({ width: 780, height: 360 });
    await s2.page.goto(url).catch(() => {});
    await sleep(1500);
    await s2.newGame(url);
    s2.step = '780';
    if (await openFromDoor(s2)) {
      await s2.snap('menu_780');
      await fits(s2, 'menú 780x360', 780, 360);
      await s2.tap('.apolis-olimpiada [data-ol="natacion"]', 'Natación');
      await sleep(500);
      await fits(s2, 'natación 780x360', 780, 360);
      await swim(s2, 'win');
      await waitResult(s2, 8000);
      await s2.snap('natacion_resultado_780');
      await fits(s2, 'resultado 780x360', 780, 360);
      s2.ok(/🥇|🥈/.test(await resultText(s2)), 'natación en 780x360 con medalla');
      await s2.tap('.apolis-olimpiada [data-ol="pruebas"]', 'Pruebas');
      await sleep(300);
      await s2.tap('.apolis-olimpiada [data-ol="judo"]', 'Judo');
      await sleep(300);
      await fits(s2, 'judo elegir 780x360', 780, 360);
      await s2.tap('.apolis-olimpiada [data-ol="belt1"]', 'cinturón naranja');
      await sleep(300);
      await s2.tap('.apolis-olimpiada [data-ol="bow"]', 'Saludar');
      await waitFor(s2, async () => (await st(s2))?.phase === 'grip', 5000);
      await s2.snap('judo_780');
      await fits(s2, 'judo 780x360', 780, 360);
      await s2.tap('.apolis-olimpiada .ol-exit', 'X durante el judo');
      await sleep(400);
      await s2.tap('.apolis-olimpiada [data-ol="baloncesto"]', 'Baloncesto');
      await sleep(300);
      await fits(s2, 'baloncesto elegir 780x360', 780, 360);
      await s2.tap('.apolis-olimpiada [data-ol="p1"]', 'Partido 1 contra 1');
      await sleep(600);
      await s2.snap('baloncesto_780');
      await fits(s2, 'baloncesto 780x360', 780, 360);
      await s2.tap('.apolis-olimpiada .ol-exit', 'X durante el baloncesto');
      await sleep(400);
      await s2.tap('.apolis-olimpiada [data-ol="medallero"]', 'Medallero');
      await sleep(300);
      await s2.snap('medallero_780');
      await fits(s2, 'medallero 780x360', 780, 360);
      await s2.tap('.apolis-olimpiada [data-ol="volver"]', 'Volver');
      await sleep(300);
      await s2.tap('.apolis-olimpiada [data-ol="salir"]', 'Salir');
      await sleep(1000);
      await s2.worldOk('la Olimpiada en 780x360');
    }
    ignoreAudioNoise(s2);
  } finally {
    const issues = await s2.finish();
    s.issues.push(...issues);
  }
}
