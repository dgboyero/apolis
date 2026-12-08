// Expedición: entrar por el portal del mundo, andar con el joystick, fotos a los 6 animales,
// 5 tesoros, premio al volver y memoria de la GPU liberada. También entra desde el libro.
const { sleep } = require('../lib.cjs');

module.exports = async (s, url) => {
  await s.newGame(url);
  const vw = await s.ev(() => `${innerWidth}x${innerHeight}`);
  s.step = 'portal';
  let spot = null;
  for (let i = 0; i < 20 && !spot; i++) {
    spot = await s.ev(() => { const p = window.__apolis.expeditionPortal.position; return p && [p.x, p.y, p.z]; });
    if (!spot) await sleep(500);
  }
  if (!s.ok(!!spot, 'hay portal de la Expedición en el mundo')) return;
  await s.tp(spot[0] + 1.2, spot[1] + 0.5, spot[2] + 1.2);
  await sleep(1200);
  await s.snap('portal');
  const coins0 = await s.inv('coins');
  const mem0 = await s.ev(() => ({ ...window.__apolis.renderer.info.memory }));
  const rend0 = await s.ev(() => ({ tm: window.__apolis.renderer.toneMapping, sh: window.__apolis.renderer.shadowMap.enabled }));
  const t0 = Date.now();
  if (!await s.tap('.expedition-enter', 'Entrar: Expedición')) return;

  s.step = 'carga';
  await s.page.waitForSelector('.expedition', { timeout: 10000 });
  let loaded = false;
  for (let i = 0; i < 240 && !loaded; i++) {
    loaded = await s.ev(() => !!document.querySelector('.ex-loading')?.hidden).catch(() => false);
    if (!loaded) await sleep(250);
  }
  const wall = Date.now() - t0;
  if (!s.ok(loaded, 'la bahía termina de cargar', `${wall} ms`)) { await s.snap('sin-carga'); return; }
  await sleep(2500);
  let info = await s.ev(() => window.__apolisExpedition.info());
  s.log.push(`INFO ${vw} nivel ${info.level}, carga ${Math.round(info.loadMs)} ms, montar ${Math.round(info.buildMs)} ms, compilar ${Math.round(info.compileMs)} ms, total ${wall} ms, llamadas ${info.calls}, triángulos ${info.triangles}`);
  console.log('  ' + s.log[s.log.length - 1]);
  await s.snap('llegada');

  s.step = 'andar';
  const stick = await s.center('.ex-stick');
  const p0 = info.pos;
  await s.touch('touchStart', [{ x: stick.x, y: stick.y, id: 3 }]);
  for (let i = 1; i <= 5; i++) { await s.touch('touchMove', [{ x: stick.x, y: stick.y - i * 12, id: 3 }]); await sleep(16); }
  await sleep(1500);
  await s.touch('touchEnd', []);
  info = await s.ev(() => window.__apolisExpedition.info());
  s.ok(Math.hypot(info.pos[0] - p0[0], info.pos[2] - p0[2]) > 1, 'el joystick mueve', info.pos.map((n) => n.toFixed(1)).join(','));
  // Mirar con el dedo a la derecha.
  const y0 = info.yaw;
  const vwPx = await s.ev(() => innerWidth);
  await s.swipe(Math.round(vwPx * 0.75), 200, Math.round(vwPx * 0.5), 200, 8, 4);
  info = await s.ev(() => window.__apolisExpedition.info());
  s.ok(Math.abs(info.yaw - y0) > 0.2, 'arrastrar mira alrededor');

  // Botones grandes y sin solapes.
  for (const sel of ['.ex-exit', '.ex-hint', '.ex-photo']) {
    const c = await s.center(sel);
    s.ok(c && c.h >= 47 && c.w >= 47, `${sel} de 48 px o más`, c ? `${Math.round(c.w)}x${Math.round(c.h)}` : '');
  }
  await s.tap('.ex-hint', 'Pista');
  await sleep(600);
  s.ok(await s.visible('.ex-arrow'), 'la pista enseña una flecha');
  await s.snap('pista');

  s.step = 'fotos';
  const shots = {
    gull: [-4, 30, null], squirrel: [30, -24], kingfisher: [2, -12], crab: [-14, 26], otter: [8, -46], bat: [-76, -20],
  };
  for (const [id, [x, z]] of Object.entries(shots)) {
    await s.ev(([a, b, k]) => { window.__apolisExpedition.go(a, b); window.__apolisExpedition.lookAt(k); }, [x, z, id]);
    await sleep(400);
    await s.ev((k) => window.__apolisExpedition.lookAt(k), id);
    await sleep(300);
    await s.ev((k) => window.__apolisExpedition.lookAt(k), id);
    await s.tap('.ex-photo', 'Hacer foto');
    await sleep(800);
    const ok = await s.visible('.ex-card');
    if (!s.ok(ok, `foto de ${id}`, await s.ev(() => document.querySelector('.ex-toast')?.textContent))) { await s.snap(`foto-mal-${id}`); continue; }
    if (id === 'otter' || id === 'bat' || id === 'gull') await s.snap(`foto-${id}`);
    await s.tap('.ex-card button', 'Seguir explorando');
    await sleep(300);
  }

  s.step = 'tesoros';
  for (const id of ['fossil', 'chest', 'bottle', 'compass', 'spyglass']) {
    await s.ev((k) => { const e = window.__apolisExpedition; e.near(k, 4); e.lookAt(k); }, id);
    await sleep(600);
    if (id === 'chest' || id === 'fossil' || id === 'spyglass') await s.snap(`antes-${id}`);
    await s.ev((k) => window.__apolisExpedition.near(k, 0), id);
    await sleep(700);
    const ok = await s.visible('.ex-card');
    s.ok(ok, `tesoro ${id}`);
    if (ok) await s.tap('.ex-card button', 'Seguir explorando');
    await sleep(500);
  }
  await sleep(500);
  const done = await s.visible('.ex-card');
  s.ok(done, 'tarjeta final de enhorabuena');
  await s.snap('final');
  info = await s.ev(() => window.__apolisExpedition.info());
  s.log.push(`INFO fps aprox ${info.fps.toFixed(1)} (nivel ${info.level}) en ${vw}`);
  console.log('  ' + s.log[s.log.length - 1]);

  s.step = 'volver';
  if (done) await s.tap('.ex-card button', 'Volver al mundo');
  else await s.tap('.ex-exit', 'Volver al mundo');
  await sleep(1500);
  s.ok(!(await s.ev(() => !!document.querySelector('.expedition'))), 'se cierra la expedición');
  const coins1 = await s.inv('coins');
  s.ok(coins1 - coins0 >= 85, 'premio en monedas', `${coins1 - coins0}`);
  const stickers = await s.ev(() => JSON.parse(localStorage.getItem('apolis.fun') || '{}').stickers || {});
  s.ok(!!stickers.exp_photos && !!stickers.exp_treasures && !!stickers.exp_visit, 'pegatinas del álbum', Object.keys(stickers).filter((k) => k.startsWith('exp')).join(','));
  const mem = await s.ev(() => window.__apolisExpeditionMemory);
  s.ok(mem && mem.after.geometries <= mem0.geometries + 2 && mem.after.textures <= mem0.textures + 1, 'memoria de la GPU liberada', JSON.stringify({ antes: mem0, despues: mem && mem.after }));
  const r = await s.ev(() => ({ tm: window.__apolis.renderer.toneMapping, sh: window.__apolis.renderer.shadowMap.enabled }));
  s.ok(r.tm === rend0.tm && r.sh === rend0.sh, 'renderizador restaurado', JSON.stringify(r));
  await s.worldOk('la expedición');
  await s.snap('vuelta');

  s.step = 'libro';
  if (await s.tap('.chapter-menu-btn', 'Libro')) {
    await sleep(400);
    const has = await s.ev(() => [...document.querySelectorAll('.chapter-menu button')].some((b) => b.textContent.includes('Expedición')));
    s.ok(has, 'el libro tiene la Expedición');
    await s.snap('libro');
    const btn = s.page.locator('.chapter-menu button', { hasText: 'Expedición' }).first();
    if (has && await btn.isVisible()) {
      await btn.scrollIntoViewIfNeeded();
      const b = await btn.boundingBox();
      await s.tapAt(b.x + b.width / 2, b.y + b.height / 2);
      let ok = false;
      for (let i = 0; i < 120 && !ok; i++) { ok = await s.ev(() => !!document.querySelector('.ex-loading')?.hidden); if (!ok) await sleep(250); }
      s.ok(ok, 'entra desde el libro');
      await sleep(1500);
      const pr = await s.ev(() => window.__apolisExpedition.info().progress);
      s.ok(pr.photos.length === 0 && pr.rounds === 1, 'segunda expedición empieza de cero');
      await s.tap('.ex-exit', 'Volver al mundo');
      await sleep(1200);
    }
  }
};
