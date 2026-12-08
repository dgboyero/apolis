// Libro de capítulos y portales del mundo, jugados con el dedo.
const { sleep } = require('../lib.cjs');
const { openBook, pickInMenu, ignoreAudioNoise } = require('../mundo.cjs');

module.exports = async function libroPortales(s, url) {
  // Primera carga tras compilar: se calienta la página antes de jugar.
  await s.page.goto(url).catch(() => {});
  await sleep(4000);
  await s.newGame(url);

  // ---------- Libro ----------
  s.step = 'libro';
  s.ok(await openBook(s), 'el libro se abre con el dedo');
  await s.snap('libro');
  const info = await s.ev(() => {
    const m = document.querySelector('.chapter-menu');
    const r = m.getBoundingClientRect();
    const btns = [...m.querySelectorAll('button')].map((b) => ({ t: b.textContent, h: b.getBoundingClientRect().height }));
    return { top: r.top, bottom: r.bottom, can: m.scrollHeight - m.clientHeight, btns };
  });
  s.ok(info.top >= 0 && info.bottom <= 412, 'el libro cabe en la pantalla', `${Math.round(info.top)} a ${Math.round(info.bottom)}`);
  s.ok(info.btns.every((b) => b.h >= 48), 'botones del libro de 48 px o más', info.btns.map((b) => Math.round(b.h)).join(','));
  if (info.can > 4) {
    // Deslizar empezando encima de una opción no debe abrir ese capítulo.
    const box = await s.page.locator('.chapter-menu').boundingBox();
    await s.swipe(box.x + 60, box.y + box.height - 30, box.x + 60, box.y + 40, 12);
    await sleep(500);
    const st = await s.ev(() => ({ open: !document.querySelector('.chapter-menu').hidden, top: document.querySelector('.chapter-menu').scrollTop, chapter: getComputedStyle(document.getElementById('hud')).visibility }));
    s.ok(st.open && st.chapter === 'visible', 'deslizar el libro no abre un capítulo sin querer', JSON.stringify(st));
    s.ok(st.top > 4, 'el libro se desliza con el dedo', `${st.top} de ${info.can}`);
  }
  // Las 9 opciones se pueden alcanzar.
  for (const t of ['Minas', 'Saltos 1', 'Aventura 1', 'Carrera', 'tesoro', 'Retos de construcción', 'Cerrar']) {
    const vis = await s.ev((text) => {
      const m = document.querySelector('.chapter-menu');
      const b = [...m.querySelectorAll('button')].find((x) => x.textContent.includes(text));
      if (!b) return false;
      b.scrollIntoView({ block: 'nearest' });
      const r = b.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= 412 && r.right <= 915;
    }, t);
    s.ok(vis, `opción ${t} alcanzable en el libro`);
  }
  await pickInMenu(s, '.chapter-menu', 'Cerrar');
  await sleep(300);
  s.ok(!(await s.visible('.chapter-menu:not([hidden])')), 'el libro se cierra con el dedo');

  // Abrir un capítulo desde el libro y salir.
  await openBook(s);
  await pickInMenu(s, '.chapter-menu', 'Minas');
  await sleep(2500);
  s.ok(await s.visible('.mine-exit'), 'Minas se abre desde el libro');
  await s.snap('minas_desde_libro');
  await s.tap('.mine-exit', 'Salir de la mina');
  await sleep(1500);
  await s.worldOk('salir de Minas (libro)');

  // ---------- Portales ----------
  s.step = 'portales';
  const spots = await s.ev(() => window.__apolis.game().chapters.serialize());
  s.ok(Array.isArray(spots) && spots.length === 3, 'hay 3 portales en el mundo', JSON.stringify(spots));
  const names = ['Minas', 'Saltos', 'Aventura'];
  for (let i = 0; i < (spots || []).length; i++) {
    const [x, y, z] = spots[i];
    // Se llega delante del portal y se camina hacia él con el joystick.
    // Delante del portal, en la explanada (más allá el terreno cambia de altura).
    await s.tp(x, y + 0.1, z + 2.4);
    await s.ev(() => { window.__apolis.player.yaw = 0; window.__apolis.player.pitch = 0; });
    const stick = await s.center('#stick');
    await s.touch('touchStart', [{ x: stick.x, y: stick.y, id: 7 }]);
    for (let k = 1; k <= 5; k++) { await s.touch('touchMove', [{ x: stick.x, y: stick.y - k * 8, id: 7 }]); await sleep(16); }
    let seen = false;
    for (let k = 0; k < 60 && !seen; k++) { await sleep(100); seen = await s.visible('.chapter-enter:not(.expedition-enter)'); }
    await s.touch('touchEnd', []);
    await sleep(300);
    const label = await s.page.locator('.chapter-enter:not(.expedition-enter)').textContent().catch(() => '');
    s.ok(seen && label.includes(names[i]), `al acercarse al portal de ${names[i]} sale Entrar`, label);
    await s.snap(`portal_${names[i]}`);
    if (i === 0 && seen) {
      await s.tap('.chapter-enter:not(.expedition-enter)', `Entrar: ${names[i]}`);
      await sleep(2500);
      s.ok(await s.visible('.mine-exit'), 'el portal abre Minas');
      await s.tap('.mine-exit', 'Salir de la mina');
      await sleep(1500);
      await s.worldOk('salir de Minas (portal)');
    }
  }
  ignoreAudioNoise(s);
};
