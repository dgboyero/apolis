// Mandos táctiles en cinco pantallas (horizontal 780x360 del S23, 846x384 y 915x412, vertical 360x780 y 412x915):
// ningún mando pisa a otro, todos reciben el dedo, el centro de la vista queda libre (60 % del ancho y del alto)
// y con el libro de capítulos abierto el joystick y Romper, Poner y Saltar no quedan encima de él.
const { sleep } = require('../lib.cjs');
const { openBook } = require('../mundo.cjs');
const { setSize } = require('../mini2.cjs');

const SIZES = [[780, 360], [846, 384], [915, 412], [360, 780], [412, 915]];
const CTRLS = '#stick, #buttons button, #kid-bar > button, #tools button, #hotbar, #minimap, #kid-clock, #btn-backpack, #btn-dragon, #btn-ride, #ride-fly button, #seed-selector, .fun-btn, #context-actions > button';

async function hud(s) {
  const r = await s.ev((sel) => {
    const W = innerWidth, H = innerHeight;
    const vis = (e) => { const st = getComputedStyle(e); const rc = e.getBoundingClientRect(); return st.display !== 'none' && st.visibility !== 'hidden' && rc.width > 0 && !e.closest('[hidden]'); };
    const els = [...document.querySelectorAll(sel)].filter(vis);
    // Los contenedores no cuentan contra sus propios botones.
    const items = els.filter((e) => !els.some((o) => o !== e && e.contains(o) && o.tagName === 'BUTTON'));
    const name = (e) => e.id || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 10);
    const over = [], out = [], center = [], blocked = [];
    const rs = items.map((e) => [e, e.getBoundingClientRect()]);
    for (let i = 0; i < rs.length; i++) {
      const [e, a] = rs[i];
      if (a.left < -1 || a.top < -1 || a.right > W + 1 || a.bottom > H + 1) out.push(name(e));
      if (!e.closest('#context-actions') && a.left < W * 0.8 && a.right > W * 0.2 && a.top < H * 0.8 && a.bottom > H * 0.2) center.push(name(e));
      if (e.tagName === 'BUTTON') {
        const t = document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2);
        if (!t || !e.contains(t)) blocked.push(`${name(e)}<${t ? name(t) : '-'}`);
      }
      for (let j = i + 1; j < rs.length; j++) {
        const c = rs[j][1];
        if (e.contains(rs[j][0]) || rs[j][0].contains(e)) continue;
        if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) over.push(`${name(e)}/${name(rs[j][0])}`);
      }
    }
    const tap = Math.round(document.querySelector('#buttons button').getBoundingClientRect().width);
    const stick = Math.round(document.querySelector('#stick').getBoundingClientRect().width);
    return { n: items.length, tap, stick, over, out, center, blocked };
  }, CTRLS);
  s.ok(r.n > 5 && !r.over.length && !r.out.length && !r.blocked.length, `mandos sin pisarse en ${s.W}x${s.H}`, JSON.stringify(r));
  s.ok(!r.center.length, `centro de la vista libre en ${s.W}x${s.H}`, JSON.stringify(r.center));
  s.ok(r.tap >= 44 && r.tap <= 56 && r.stick >= 90 && r.stick <= 120, `mandos compactos en ${s.W}x${s.H}`, `botón ${r.tap} px, joystick ${r.stick} px`);
}

async function book(s) {
  const r = await s.ev(() => {
    const menu = document.querySelector('.chapter-menu');
    const mr = menu.getBoundingClientRect();
    const vis = (e) => { const st = getComputedStyle(e); const rc = e.getBoundingClientRect(); return st.display !== 'none' && st.visibility !== 'hidden' && rc.width > 0; };
    const over = [...document.querySelectorAll('#stick, #buttons button')].filter(vis)
      .filter((e) => { const c = e.getBoundingClientRect(); return c.left < mr.right - 1 && mr.left < c.right - 1 && c.top < mr.bottom - 1 && mr.top < c.bottom - 1; })
      .map((e) => e.id);
    // Cada opción visible del libro recibe el dedo en su centro (nada la tapa).
    const hidden = [...menu.querySelectorAll('button')].filter((b) => {
      const c = b.getBoundingClientRect();
      if (c.top < mr.top || c.bottom > mr.bottom || c.top < 0 || c.bottom > innerHeight) return false;
      const t = document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2);
      // Las que quedan bajo el botón Cerrar fijo se ven al deslizar el libro.
      return !t || (!b.contains(t) && !t.closest('.chapter-close'));
    }).map((b) => b.textContent.trim().slice(0, 14));
    return { over, hidden, menu: [Math.round(mr.left), Math.round(mr.top), Math.round(mr.right), Math.round(mr.bottom)] };
  });
  s.ok(!r.over.length && !r.hidden.length, `libro sin mandos encima en ${s.W}x${s.H}`, JSON.stringify(r));
}

module.exports = async function libroMandos(s, url) {
  await s.newGame(url);
  for (const [w, h] of SIZES) {
    s.step = `${w}x${h}`;
    await setSize(s, w, h);
    await sleep(600);
    await hud(s);
    await s.snap(`mundo_${w}x${h}`);
    if (!(await openBook(s))) { s.ok(false, 'se abre el libro'); continue; }
    await sleep(400);
    await book(s);
    await s.snap(`libro_${w}x${h}`);
    await s.tap('.chapter-menu .chapter-close', 'cerrar el libro');
    await sleep(300);
    s.ok(!(await s.visible('.chapter-menu:not([hidden])')), 'se cierra el libro');
  }
};
