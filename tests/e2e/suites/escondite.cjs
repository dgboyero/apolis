// Escondite con amigos en el mundo: partida de 2 jugadores (915x412) y de 3 jugadores (780x360) en contextos
// del mismo navegador sin pantalla. Se crea la sala con [data-host] y se entra con [data-join] y #lobby-code.
// Uno cuenta con la pantalla tapada, los demás se mueven con el joystick, el que busca toca «¡Te pillé!» cerca
// (y lejos no vale), el tiempo se acaba, rotan los turnos y al final hay puntos, medallas y monedas.
// Con ?debug, window.__apolisEsconditeFast acorta los tiempos (cuenta 5 s, búsqueda 45 s: con tres móviles en un PC cargado 30 s no daban).
const { sleep, mobileSession } = require('../lib.cjs');
const { openBook } = require('../mundo.cjs');
const { pickBook } = require('../mini2.cjs');

async function prep(s, url, name) {
  await s.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await s.ev(async (n) => {
    localStorage.clear();
    const dbs = indexedDB.databases ? await indexedDB.databases() : [];
    await Promise.all(dbs.map((d) => new Promise((r) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = () => r(); })));
    localStorage.setItem('apolis.tutorial', 'hecho');
    localStorage.setItem('apolis.playerName', n);
    const t = new Date();
    localStorage.setItem('apolis.daily', JSON.stringify({ last: `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`, streak: 1 }));
  }, name);
  await s.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await s.page.waitForSelector('[data-host]', { timeout: 20000 });
  await sleep(500);
}

async function enterWorld(s) {
  for (let i = 0; i < 240; i++) {
    if (await s.visible('[data-enter]')) { await s.tap('[data-enter]', 'Entrar'); break; }
    await sleep(250);
  }
  for (let i = 0; i < 80; i++) {
    if (await s.ev(() => !!window.__apolis?.game() && document.getElementById('start').hidden).catch(() => false)) break;
    await sleep(250);
  }
  await sleep(1500);
  if (await s.visible('[data-daily-ok]')) await s.tap('[data-daily-ok]', 'Gracias del regalo');
  await s.ev(() => { window.__apolisEsconditeFast = true; });
  return s.ok(await s.ev(() => !!window.__apolis.game() && window.__apolis.minis.api.net.active), 'en el mundo con amigos');
}

async function hostRoom(s, url) {
  await prep(s, url, 'Ana');
  for (let i = 0; i < 120 && !(await s.visible('[data-host]')); i++) await sleep(250);
  await s.tap('[data-host]', 'Invitar a un amigo');
  let code = '';
  for (let i = 0; i < 240 && !/^[A-Z0-9]{4}([A-Z0-9]{2})?$/.test(code); i++) { await sleep(250); code = (await s.ev(() => document.querySelector('[data-room-code]')?.textContent?.trim() ?? '')) || ''; }
  s.ok(/^[A-Z0-9]{6}$/.test(code), 'código de sala sin cuenta (6 letras)', code);
  return code;
}

async function joinRoom(s, url, name, code) {
  await prep(s, url, name);
  for (let i = 0; i < 120 && !(await s.visible('[data-join]')); i++) await sleep(250);
  await s.snap('inicio');
  await s.tap('[data-join]', 'Ir con un amigo');
  await sleep(300);
  await s.page.fill('#lobby-code', code);
  // La tecla «Ir» del teclado del móvil envía el código (el botón queda bajo el teclado).
  await s.page.press('#lobby-code', 'Enter');
}

const hs = (s) => s.ev(() => window.__apolisEscondite?.state?.() ?? null);
const panel = (s) => s.ev(() => document.querySelector('.hs-panel')?.textContent ?? '');

async function waitHs(s, pred, ms = 30000) {
  for (let t = 0; t < ms; t += 200) {
    const st = await hs(s);
    if (st && pred(st)) return st;
    await sleep(200);
  }
  return hs(s);
}

// Botones del escondite dentro de la pantalla, grandes y sin pisar mandos ni otros botones.
async function layout(s, what) {
  const r = await s.ev(() => {
    const vis = (e) => { const st = getComputedStyle(e); const rc = e.getBoundingClientRect(); return st.visibility !== 'hidden' && st.display !== 'none' && rc.width > 0 && !e.closest('[hidden]') && getComputedStyle(document.getElementById('hud')).visibility !== 'hidden'; };
    const mine = [...document.querySelectorAll('.hs-panel button, .hs-catch')].filter(vis);
    const others = [...document.querySelectorAll('#hud button, #touch button, #stick, .mini2-invite button')].filter((e) => vis(e) && !mine.includes(e) && !e.closest('.hs-panel'));
    const W = innerWidth, H = innerHeight, bad = [];
    for (const b of mine) {
      const a = b.getBoundingClientRect();
      if (a.left < 0 || a.top < 0 || a.right > W || a.bottom > H) bad.push(`fuera ${b.textContent}`);
      if (Math.min(a.width, a.height) < 47.5) bad.push(`pequeño ${b.textContent}`);
      for (const o of others) {
        const c = o.getBoundingClientRect();
        if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) bad.push(`${b.textContent.trim()} pisa ${o.id || o.className || o.textContent.trim().slice(0, 10)}`);
      }
    }
    return { n: mine.length, bad };
  });
  s.ok(r.n > 0 && !r.bad.length, `${what}: botones del escondite bien puestos`, JSON.stringify(r));
}

// Andar con el joystick un rato hacia un lado.
async function walk(s, dx, dy, ms) {
  const stick = await s.center('#stick');
  if (!stick) return;
  await s.touch('touchStart', [{ x: stick.x, y: stick.y, id: 7 }]);
  for (let i = 1; i <= 5; i++) { await s.touch('touchMove', [{ x: stick.x + dx * i * 9, y: stick.y + dy * i * 9, id: 7 }]); await sleep(16); }
  await sleep(ms);
  await s.touch('touchEnd', []);
}
const posOf = (s) => s.ev(() => { const p = window.__apolis.player.pos; return { x: p.x, y: p.y, z: p.z }; });
async function tpTo(s, p) { await s.tp(p.x + 0.3, p.y, p.z + 0.3); await sleep(1500); }

async function startGame(host, guests) {
  if (!(await openBook(host))) return host.ok(false, 'libro');
  if (!(await pickBook(host, '🙈 Escondite'))) return false;
  await waitHs(host, (st) => st.phase === 'lobby', 8000);
  await host.snap('esperando');
  for (const g of guests) {
    let ok = false;
    for (let i = 0; i < 40 && !ok; i++) { ok = await g.visible('.mini2-invite [data-invite-yes]'); if (!ok) await sleep(250); }
    g.ok(ok, 'llega la invitación');
    await g.snap('invitacion');
    await g.tap('.mini2-invite [data-invite-yes]', '¡Jugar! de la invitación');
    await waitHs(g, (st) => st.phase === 'lobby' && st.players.length > 0, 10000);
  }
  await waitHs(host, (st) => st.players.length === guests.length + 1, 10000);
  await layout(host, 'sala de espera');
  await host.tap('.hs-main', '¡Empezar!');
  return true;
}

async function checkCount(seeker, hiders) {
  await waitHs(seeker, (st) => st.phase === 'count', 8000);
  const cov = await seeker.ev(() => { const c = document.querySelector('.hs-cover'); if (!c || c.hidden) return false; const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return c.contains(e); });
  seeker.ok(cov, 'el que cuenta tiene la pantalla tapada');
  await seeker.snap('contando');
  for (const h of hiders) {
    let txt = '';
    for (let i = 0; i < 25 && !/escóndete/.test(txt); i++) { txt = await panel(h); if (!/escóndete/.test(txt)) await sleep(200); }
    h.ok(/escóndete/.test(txt) && !(await h.visible('.hs-cover')), 'los demás ven que tienen que esconderse', txt);
  }
}

module.exports = async function escondite(s, url) {
  const browser = s.page.context().browser();
  const port = Number(new URL(url).port);
  const extra = [];
  try {
    // Dos jugadores en 915x412.
    s.step = 'dos jugadores';
    const code = await hostRoom(s, url);
    const g1 = await mobileSession(browser, 'escondite-leo', port);
    extra.push(g1);
    g1.step = 'dos jugadores';
    await joinRoom(g1, url, 'Leo', code);
    await enterWorld(g1);
    await enterWorld(s);
    const c0 = await s.inv('coins'), c1 = await g1.inv('coins');
    if (await startGame(s, [g1])) {
      // Ronda 1: cuenta Ana (anfitriona), Leo se esconde andando.
      await checkCount(s, [g1]);
      await walk(g1, 0, -1, 1800);
      await g1.snap('escondido');
      await waitHs(s, (st) => st.phase === 'seek', 10000);
      await layout(s, 'buscando');
      await s.snap('buscando');
      const pa = await posOf(s), pl = await posOf(g1);
      if (Math.hypot(pa.x - pl.x, pa.z - pl.z) > 5) {
        await s.tap('.hs-catch', '¡Te pillé! lejos');
        await sleep(300);
        s.ok(/nadie cerca/.test(await panel(s)) && (await hs(s)).caught.length === 0, 'lejos no se pilla a nadie');
        await sleep(2000);
      }
      await tpTo(s, pl);
      await s.tap('.hs-catch', '¡Te pillé! cerca');
      const r2 = await waitHs(s, (st) => st.round === 1 && st.phase === 'count', 10000);
      s.ok(r2?.scores[r2.me] === 1, 'pilla a Leo y pasa el turno', JSON.stringify(r2?.scores));
      // Ronda 2: cuenta Leo, Ana se aleja y se acaba el tiempo.
      await checkCount(g1, [s]);
      await walk(s, 0, 1, 2200);
      await waitHs(g1, (st) => st.phase === 'seek', 10000);
      await g1.snap('leo_busca');
      const end = await waitHs(s, (st) => st.phase === 'end', 60000);
      const endG = await waitHs(g1, (st) => st.phase === 'end', 5000);
      await s.snap('final');
      await g1.snap('final');
      const ta = await panel(s), tl = await panel(g1);
      s.ok(end?.scores[end.me] === 3 && /oro/.test(ta), 'Ana gana con 3 puntos y oro', ta);
      g1.ok(endG?.scores[endG.me] === 0 && /plata/.test(tl), 'Leo pierde sin puntos y saca plata', tl);
      // El premio sale en el cartel y llega a la mochila (en partidas largas pueden sumarse monedas de otras cosas del mundo).
      const da = (await s.inv('coins')) - c0, dl = (await g1.inv('coins')) - c1;
      s.ok(/\+14 monedas/.test(ta) && /\+5 monedas/.test(tl) && da >= 14 && dl >= 5, 'monedas según puntos', `${da} y ${dl}`);
      s.ok((await s.ev(() => window.__apolis.minis.stats.medals.escondite)) === 'gold', 'medalla guardada');
      await layout(s, 'final');
      await s.tap('.hs-main', 'Vale');
      await g1.tap('.hs-main', 'Vale');
      await sleep(500);
      s.ok(!(await s.ev(() => !!document.querySelector('.hs-panel'))), 'se cierra el escondite');
      s.ok(await s.ev(() => window.__apolis.world && true), 'mundo');
      await s.worldOk('el escondite');
      await g1.worldOk('el escondite');
    }

    // Tres jugadores en 780x360: nueva sala.
    s.step = 'tres jugadores';
    for (const x of extra.splice(0)) s.issues.push(...(await x.finish()));
    await s.page.setViewportSize({ width: 780, height: 360 });
    s.W = 780; s.H = 360;
    const code3 = await hostRoom(s, url);
    const b = await mobileSession(browser, 'escondite-leo3', port);
    const c = await mobileSession(browser, 'escondite-eva3', port);
    extra.push(b, c);
    for (const x of [b, c]) { x.step = 'tres jugadores'; await x.page.setViewportSize({ width: 780, height: 360 }); x.W = 780; x.H = 360; }
    await joinRoom(b, url, 'Leo', code3);
    await enterWorld(b);
    await joinRoom(c, url, 'Eva', code3);
    await enterWorld(c);
    await enterWorld(s);
    if (await startGame(s, [b, c])) {
      const st0 = await hs(s);
      s.ok(st0.players.length === 3, 'tres en la partida');
      // Ronda 1: Ana pilla a los dos.
      await checkCount(s, [b, c]);
      await walk(b, -1, 0, 1500);
      await walk(c, 1, 0, 1500);
      await waitHs(s, (st) => st.phase === 'seek', 10000);
      await layout(s, 'buscando 780');
      for (const h of [b, c]) {
        const st = await hs(s);
        console.log(`    antes de pillar: fase ${st?.phase}, quedan ${Math.round(st?.left ?? 0)} s, pillados ${st?.caught?.length}`);
        await tpTo(s, await posOf(h));
        await s.tap('.hs-catch', '¡Te pillé!');
        await sleep(2300);
      }
      await waitHs(s, (st) => st.round === 1, 10000);
      c.ok(/pillado/.test(await panel(c)) || (await hs(c))?.round === 1, 'Eva se entera de que la han pillado');
      // Ronda 2: busca Leo y no encuentra a nadie a tiempo.
      await waitHs(b, (st) => st.seeker === st.me && st.phase === 'seek', 30000);
      await b.snap('leo_busca');
      // Ronda 3: busca Eva y pilla a Ana.
      await waitHs(c, (st) => st.seeker === st.me && st.phase === 'seek', 60000);
      await tpTo(c, await posOf(s));
      await c.tap('.hs-catch', '¡Te pillé! de Eva');
      const end = await waitHs(s, (st) => st.phase === 'end', 60000);
      for (const x of [s, b, c]) await x.snap('final3');
      // Ana: 1+1 pillando + 2 en la ronda 2 = 4. Leo: 2 (ronda 3). Eva: 2 (ronda 2) + 1 = 3.
      const sc = end?.scores ?? {};
      const [ia, ib, ic] = [end?.me, (await hs(b))?.me, (await hs(c))?.me];
      s.ok(sc[ia] === 4 && sc[ib] === 2 && sc[ic] === 3, 'puntos de los tres con turnos rotando', JSON.stringify(sc));
      s.ok(/oro/.test(await panel(s)) && /bronce/.test(await panel(b)) && /plata/.test(await panel(c)), 'medallas por puesto');
      for (const x of [s, b, c]) {
        await x.tap('.hs-main', 'Vale');
        await sleep(300);
        await x.worldOk('el escondite de tres');
      }
    }
  } finally {
    for (const x of extra) s.issues.push(...(await x.finish()));
  }
};
