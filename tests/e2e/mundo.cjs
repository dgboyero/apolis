// Ayudas para jugar en el mundo con el dedo: mirar arrastrando, poner y romper, libro de capítulos.
const { sleep } = require('./lib.cjs');

// Mirar hacia un punto arrastrando el dedo por la mitad derecha (cada píxel gira 0,005 rad).
async function aimAt(s, p) {
  for (let i = 0; i < 8; i++) {
    const d = await s.ev((t) => {
      const P = window.__apolis.player;
      const e = P.eye();
      const dx = t.x - e.x, dy = t.y - e.y, dz = t.z - e.z;
      const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
      let dyaw = yaw - P.yaw;
      while (dyaw > Math.PI) dyaw -= 2 * Math.PI;
      while (dyaw < -Math.PI) dyaw += 2 * Math.PI;
      return { dyaw, dpitch: pitch - P.pitch };
    }, p);
    if (Math.abs(d.dyaw) < 0.015 && Math.abs(d.dpitch) < 0.015) return true;
    const clamp = (v) => Math.max(-200, Math.min(200, v));
    const mx = clamp(-d.dyaw / 0.005), my = clamp(-d.dpitch / 0.005);
    await s.swipe(640, 200, 640 + mx, 200 + my, 8, 4);
    await sleep(60);
  }
  return false;
}
// Mirar a la cara de arriba de un bloque.
const aimTop = (s, x, y, z) => aimAt(s, { x: x + 0.5, y: y + 0.97, z: z + 0.5 });

// Explanada de hierba de (2r+1)^2 con suelo en G-1 (preparación del escenario, no jugada).
const flat = (s, cx, cz, G, r = 6) => s.ev(([cx, cz, G, r]) => {
  const W = window.__apolis.world;
  for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++) {
    for (let y = G - 3; y < G; y++) W.set(x, y, z, y === G - 1 ? 1 : 2);
    for (let y = G; y < G + 14; y++) W.set(x, y, z, 0);
  }
}, [cx, cz, G, r]);

async function openBook(s) {
  if (!(await s.visible('.chapter-menu:not([hidden])'))) await s.tap('.chapter-menu-btn', 'libro 📖');
  await sleep(300);
  return s.visible('.chapter-menu:not([hidden])');
}

// Pulsa una opción de un menú desplazable: si no se ve, desliza el menú con el dedo hasta verla.
async function pickInMenu(s, menuSel, text) {
  const sel = `${menuSel} button:has-text("${text}")`;
  for (let i = 0; i < 6; i++) {
    const r = await s.ev(([m, t]) => {
      const menu = document.querySelector(m);
      const b = [...menu.querySelectorAll('button')].find((x) => x.textContent.includes(t));
      if (!b) return null;
      const mr = menu.getBoundingClientRect(), br = b.getBoundingClientRect();
      return { inside: br.top >= mr.top - 1 && br.bottom <= mr.bottom + 1 && br.bottom <= 412, mr: { x: mr.x, y: mr.y, w: mr.width, h: mr.height }, below: br.top > mr.top };
    }, [menuSel, text]);
    if (!r) { s.ok(false, `no hay opción ${text}`); return false; }
    if (r.inside) break;
    const x = r.mr.x + 30;
    const top = Math.max(r.mr.y + 20, 20), bottom = Math.min(r.mr.y + r.mr.h - 20, 392);
    if (r.below) await s.swipe(x, bottom, x, top, 10);
    else await s.swipe(x, top, x, bottom, 10);
    await sleep(300);
  }
  return s.tap(sel, text);
}

// Chromium sin tarjeta de sonido (pruebas sin pantalla) avisa de un error de audio que en el móvil no sale.
function ignoreAudioNoise(s) {
  const keep = s.errors.filter((e) => !/AudioContext encountered an error/.test(e));
  s.errors.length = 0;
  s.errors.push(...keep);
}

module.exports = { aimAt, aimTop, flat, openBook, pickInMenu, ignoreAudioNoise };
