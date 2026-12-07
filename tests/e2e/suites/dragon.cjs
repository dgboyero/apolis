// Dragón jugado con el dedo: el jefe de noche (botón ¡Luchar!), el huevo, montar, volar con el joystick y aterrizar.
const { sleep } = require('../lib.cjs');
const { aimAt, ignoreAudioNoise } = require('../mundo.cjs');

module.exports = async function dragon(s, url) {
  await s.newGame(url);

  // ---------- Jefe: sale de noche cada 3 días ----------
  s.step = 'jefe';
  await s.ev(() => {
    const g = window.__apolis.game();
    const dn = window.__apolis.ctx.dayNight; void g;
    window.__qaDN = dn;
  });
  const hasDN = await s.ev(() => !!window.__qaDN);
  if (s.ok(hasDN, 'acceso al día y la noche')) {
    // Se adelanta el reloj hasta la noche del día 3 (preparación, no jugada).
    await s.ev(() => {
      const dn = window.__qaDN;
      for (let i = 0; i < 4000 && !(dn.isNight && dn.day % 3 === 0); i++) dn.update(1);
    });
    const st = await s.ev(() => ({ night: window.__qaDN.isNight, day: window.__qaDN.day }));
    s.ok(st.night && st.day % 3 === 0, 'es de noche del día 3', JSON.stringify(st));
    // Contar cuánto tiempo sale el botón ¡Luchar! en 20 s quieto.
    let visibleFor = 0, firstAt = -1;
    for (let i = 0; i < 90; i++) {
      await sleep(500);
      if (await s.visible('#btn-fight')) { visibleFor += 0.5; if (firstAt < 0) firstAt = i * 0.5; }
      const captured = await s.ev(() => document.body.innerText.includes('Te pillaron'));
      if (visibleFor >= 1.5) break;
      void captured;
    }
    await s.snap('jefe_noche');
    s.ok(visibleFor >= 1, 'el botón ¡Luchar! contra el dragón aparece y se queda', `visible ${visibleFor} s, primera vez a los ${firstAt} s`);
    if (await s.visible('#btn-fight')) {
      const coins0 = await s.inv('coins');
      await s.tap('#btn-fight', '¡Luchar!');
      await sleep(1500);
      const fight = await s.ev(() => !!window.__apolisFight);
      s.ok(fight, 'empieza la lucha contra el dragón');
      await s.snap('lucha_dragon');
      // La lucha en sí la prueban las suites de lucha. Aquí se gana con el asa de pruebas y se mira el premio.
      if (fight) {
        for (let i = 0; i < 40 && (await s.ev(() => !!window.__apolisFight)); i++) {
          await s.ev(() => { const f = window.__apolisFight; if (f && f.enemy && 'health' in f.enemy) f.enemy.health = 0; });
          await sleep(500);
          const next = await s.ev(() => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => x.offsetParent && /Continuar|Seguir|Vale|Volver/.test(x.textContent)); if (b) b.dataset.qa = 'next'; return !!b; });
          if (next) await s.tap('[data-qa="next"]', 'Continuar');
        }
        await sleep(800);
        const egg = await s.inv('dragon_egg');
        const coins1 = await s.inv('coins');
        s.ok(egg >= 1, 'premio: huevo de dragón');
        s.ok(coins1 > coins0, 'premio: monedas', `${coins0} a ${coins1}`);
      }
    }
    await s.worldOk('el jefe dragón');
  }

  // ---------- Montar y volar ----------
  s.step = 'montar';
  if ((await s.inv('dragon_egg')) < 1) await s.addInv('dragon_egg', 1);
  // De día, para ver bien.
  await s.ev(() => { const dn = window.__qaDN; for (let i = 0; i < 4000 && dn.isNight; i++) dn.update(1); });
  let near = false;
  for (let i = 0; i < 20 && !near; i++) { await sleep(300); near = await s.visible('#btn-dragon'); }
  s.ok(near, 'con el huevo sale el dragón mascota y el botón 🐉');
  const dpos = await s.ev(() => {
    let p = null;
    window.__apolis.ctx.scene.traverse((o) => { if (!p && o.visible && o.children.length > 5 && o.position.distanceTo(window.__apolis.player.pos) < 6 && o.position.y > window.__apolis.player.pos.y) p = { x: o.position.x, y: o.position.y, z: o.position.z }; });
    return p;
  });
  if (dpos) await aimAt(s, { x: dpos.x, y: dpos.y + 0.3, z: dpos.z });
  await s.snap('dragon_mascota');
  await s.tap('#btn-dragon', 'Montar');
  await sleep(600);
  let mounted = await s.ev(() => !!window.__apolis.ctx.mount?.active);
  if (!mounted) {
    const said = await s.ev(() => document.body.innerText.includes('Mira al dragón'));
    s.ok(false, 'montar a la primera tocando 🐉', said ? 'pide mirar al dragón' : '');
    await s.snap('montar_fallo');
  } else s.ok(true, 'montar tocando 🐉');
  if (mounted) {
    const p0 = await s.ev(() => ({ ...window.__apolis.player.pos }));
    // Volar hacia delante y arriba: mirar arriba arrastrando y empujar el joystick.
    await s.swipe(640, 300, 640, 220, 8, 4);
    const stick = await s.center('#stick');
    await s.touch('touchStart', [{ x: stick.x, y: stick.y, id: 7 }]);
    for (let k = 1; k <= 5; k++) { await s.touch('touchMove', [{ x: stick.x, y: stick.y - k * 9, id: 7 }]); await sleep(16); }
    for (let k = 0; k < 40; k++) {
      await sleep(250);
      const q = await s.ev(() => ({ ...window.__apolis.player.pos }));
      if (Math.hypot(q.x - p0.x, q.z - p0.z) > 12) break;
    }
    await s.touch('touchEnd', []);
    const p1 = await s.ev(() => ({ ...window.__apolis.player.pos }));
    s.ok(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 10, 'el dragón vuela con el joystick', `${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1)} bloques`);
    s.ok(p1.y > p0.y + 1, 'mirando arriba sube', `${p0.y.toFixed(1)} a ${p1.y.toFixed(1)}`);
    await s.snap('volando');
    const btn = await s.center('#btn-dragon');
    s.ok(btn && btn.y > 0 && btn.y < 412, 'botón Aterrizar en pantalla', JSON.stringify(btn));
    await s.tap('#btn-dragon', 'Aterrizar');
    let down = false;
    for (let i = 0; i < 40 && !down; i++) { await sleep(250); down = !(await s.ev(() => !!window.__apolis.ctx.mount?.active)); }
    s.ok(down, 'aterriza y se baja');
    const hp = await s.ev(() => window.__apolis.ctx.health?.hp ?? null);
    s.ok(hp === null || hp > 0, 'al bajar no se hace daño grave', String(hp));
    await s.snap('aterrizado');
  }
  await s.worldOk('montar el dragón');
  ignoreAudioNoise(s);
};
