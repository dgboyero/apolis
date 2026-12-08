// Ayudas para las pruebas de los minijuegos nuevos (src/mini/): abrir desde el libro, tamaño de pantalla,
// comprobar que todo cabe sin pisarse y leer el estado que deja cada juego con ?debug.
const { sleep } = require('./lib.cjs');
const { openBook } = require('./mundo.cjs');

async function pickBook(s, text) {
  // Se desliza el libro por el centro (a los lados pueden estar los mandos) hasta ver la opción entera.
  for (let i = 0; i < 8; i++) {
    const r = await s.ev((t) => {
      const menu = document.querySelector('.chapter-menu');
      const b = [...menu.querySelectorAll('button')].find((x) => x.textContent.includes(t));
      if (!b) return null;
      const mr = menu.getBoundingClientRect(), br = b.getBoundingClientRect();
      const top = document.elementFromPoint(br.x + br.width / 2, br.y + br.height / 2);
      return { ok: br.top >= mr.top && br.bottom <= Math.min(mr.bottom, innerHeight) && !!top && b.contains(top), below: br.top > mr.top, cx: mr.x + mr.width / 2, top: mr.top, bottom: Math.min(mr.bottom, innerHeight) };
    }, text);
    if (!r) return s.ok(false, `no hay opción ${text}`);
    if (r.ok) break;
    const a = r.bottom - 30, b = r.top + 60;
    if (r.below) await s.swipe(r.cx, a, r.cx, b, 10); else await s.swipe(r.cx, b, r.cx, a, 10);
    await sleep(300);
  }
  return s.tap(`.chapter-menu button:has-text("${text}")`, text);
}

async function openMini(s, text) {
  if (!(await openBook(s))) return s.ok(false, 'se abre el libro');
  if (!(await pickBook(s, text))) return false;
  for (let i = 0; i < 40; i++) {
    if (await s.visible('.mini2')) { await sleep(300); return true; }
    await sleep(250);
  }
  await s.snap('no_se_abre');
  return s.ok(false, `se abre ${text}`);
}

async function setSize(s, w, h) {
  await s.page.setViewportSize({ width: w, height: h });
  s.W = w; s.H = h;
  await sleep(400);
}

// Todos los botones visibles dentro de la pantalla, de 48 px o más y sin pisarse entre sí.
async function checkLayout(s, what, root = '.mini2') {
  const r = await s.ev((sel) => {
    const W = innerWidth, H = innerHeight;
    const els = [...document.querySelectorAll(`${sel} button`)].filter((b) => {
      const st = getComputedStyle(b);
      const rc = b.getBoundingClientRect();
      return st.visibility !== 'hidden' && st.display !== 'none' && rc.width > 0 && !b.closest('[hidden]');
    });
    const out = [], small = [], over = [];
    const rects = els.map((b) => ({ b, r: b.getBoundingClientRect() }));
    for (const { b, r } of rects) {
      if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) out.push(b.textContent.trim().slice(0, 12));
      if (Math.min(r.width, r.height) < 47.5) small.push(`${b.textContent.trim().slice(0, 12)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i].r, c = rects[j].r;
      if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) over.push(`${rects[i].b.textContent.trim().slice(0, 8)}/${rects[j].b.textContent.trim().slice(0, 8)}`);
    }
    return { n: els.length, out, small, over, scroll: document.scrollingElement.scrollHeight > H + 1 };
  }, root);
  s.ok(r.n > 0 && !r.out.length && !r.small.length && !r.over.length, `${what}: botones dentro, grandes y sin pisarse en ${s.W || 915}x${s.H || 412}`, JSON.stringify(r));
}

const state = (s) => s.ev(() => window.__apolisMini?.state?.());
const medal = (s, id) => s.ev((k) => window.__apolis.minis.stats.medals[k] ?? null, id);
const cardText = (s) => s.ev(() => document.querySelector('.mini2 .mini2-card')?.textContent ?? '');

async function waitCard(s, ms = 60000) {
  for (let t = 0; t < ms; t += 200) {
    if (await s.visible('.mini2 .mini2-card')) return cardText(s);
    await sleep(200);
  }
  return '';
}

// Cierra el minijuego con el botón Salir del cartel (o la X) y comprueba que el mundo vuelve.
async function leave(s, where) {
  if (await s.visible('.mini2 [data-act="out"]')) await s.tap('.mini2 [data-act="out"]', 'Salir del cartel');
  else await s.tap('.mini2 .mini2-exit', 'X de salir');
  await sleep(800);
  s.ok(!(await s.ev(() => !!document.querySelector('.mini2'))), `se cierra ${where}`);
  await s.worldOk(where);
}

module.exports = { pickBook, openMini, setSize, checkLayout, state, medal, cardText, waitCard, leave };
