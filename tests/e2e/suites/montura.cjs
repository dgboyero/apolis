// Monturas (v0.9.4) jugadas con el dedo en 780x360: el botón Montar sale con la mascota cerca, bloqueado hasta el nivel 2,
// montar y correr, subir de nivel con aviso de la habilidad nueva, volar con Subir y Bajar en el dragoncito,
// bajar en el aire sin daño, aliento de fuego y el jugador montado visto por los demás.
const { sleep } = require('../lib.cjs');

module.exports = async function montura(s, url) {
  await s.page.setViewportSize({ width: 780, height: 360 });
  await s.newGame(url);
  // Avisos de nivel: se apuntan todos los que salen (van en cola).
  await s.ev(() => {
    window.__toasts = [];
    new MutationObserver(() => {
      const t = document.querySelector('.fun-toast');
      if (t && t.textContent && window.__toasts[window.__toasts.length - 1] !== t.textContent) window.__toasts.push(t.textContent);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const st = () => s.ev(() => {
    const a = window.__apolis, p = a.player;
    return { riding: a.fun.ride.riding, flying: a.fun.ride.flying, level: a.fun.pet.level, kind: a.fun.pet.kind, y: p.pos.y, x: p.pos.x, z: p.pos.z,
      onGround: p.onGround, speed: p.ride.speed };
  });

  s.step = 'sin-mascota';
  s.ok(!(await s.visible('#btn-dragon')), 'sin dragón no sale el botón 🐉 Montar que no hacía nada');
  s.ok(!(await s.visible('#btn-ride')), 'sin mascota no sale el botón Montar');

  s.step = 'perro';
  await s.tap('#btn-fun', 'Diversión');
  await sleep(600);
  await s.page.locator('[data-pet-pick="dog"]').scrollIntoViewIfNeeded();
  await sleep(300);
  await s.tap('[data-pet-pick="dog"]', 'Elegir perro');
  await sleep(1200);
  s.ok(await s.visible('#btn-ride'), 'con la mascota cerca sale el botón Montar');
  const cap = await s.ev(() => document.querySelector('#btn-ride .kid-cap')?.textContent);
  s.ok(cap === 'Nivel 2', 'en el nivel 1 el botón dice que hace falta el nivel 2', cap);
  await s.tap('#btn-ride', 'Montar bloqueado');
  s.ok(!(await st()).riding, 'en el nivel 1 no se monta');
  // Las 3 manzanas del regalo bastan para el nivel 2 (preparación: dar de comer ya lo prueba otra suite).
  for (let i = 0; i < 3; i++) await s.ev(() => window.__apolis.fun.pet.feed());
  await sleep(500);
  s.ok((await st()).level === 2, 'con 3 manzanas llega al nivel 2');
  await s.ev(() => window.__apolis.fun.pet.placeNearPlayer());
  await sleep(400);
  await s.tap('#btn-ride', 'Montar');
  await sleep(500);
  let a = await st();
  s.ok(a.riding && a.speed > 1, 'montado en el perro y corre más', `velocidad x${a.speed.toFixed(2)}`);
  const bajarCap = await s.ev(() => document.querySelector('#btn-ride .kid-cap')?.textContent);
  s.ok(bajarCap === 'Bajar', 'el botón pasa a Bajar', bajarCap);
  s.ok(await s.visible('#ride-level'), 'barra de nivel visible');
  await s.snap('perro_montado');
  const stick = await s.center('#stick');
  const p0 = await st();
  await s.touch('touchStart', [{ x: stick.x, y: stick.y, id: 7 }]);
  for (let i = 1; i <= 5; i++) { await s.touch('touchMove', [{ x: stick.x, y: stick.y - i * 9, id: 7 }]); await sleep(16); }
  await sleep(1000);
  await s.touch('touchEnd', []);
  const p1 = await st();
  s.ok(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 1, 'el joystick mueve al jinete', `${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1)} bloques`);
  // Subir de nivel montado: aviso con la habilidad nueva.
  await s.ev(() => { window.__toasts.length = 0; window.__apolis.fun.pet.addXp(30); });
  await sleep(600);
  const toasts = await s.ev(() => window.__toasts.join(' | '));
  s.ok((await st()).level === 3 && /nivel 3/.test(toasts) && /Salto alto/.test(toasts), 'sube a nivel 3 con aviso de la habilidad nueva', toasts);
  s.ok((await s.ev(() => window.__apolis.player.ride.jump)) > 1.3, 'en el nivel 3 salta más alto');
  await s.tap('#btn-ride', 'Bajar');
  await sleep(400);
  s.ok(!(await st()).riding, 'se baja del perro');

  s.step = 'dragoncito';
  await s.addInv('apple', 5);
  await s.tap('#btn-fun', 'Diversión');
  await sleep(600);
  await s.tap('[data-fun-tab="pet"]', 'pestaña Mascota');
  await sleep(300);
  // En 780x360 las tarjetas quedan debajo: se desliza la lista como haría el niño.
  await s.page.locator('[data-pet-pick="dragon"]').scrollIntoViewIfNeeded();
  await sleep(300);
  await s.tap('[data-pet-pick="dragon"]', 'Elegir dragoncito');
  await sleep(800);
  for (let i = 0; i < 3; i++) await s.ev(() => window.__apolis.fun.pet.feed());
  await s.ev(() => window.__apolis.fun.pet.placeNearPlayer());
  await sleep(500);
  a = await st();
  s.ok(a.kind === 'dragon' && a.level >= 2, 'dragoncito en el nivel 2', `nivel ${a.level}`);
  await s.tap('#btn-ride', 'Montar dragoncito');
  await sleep(500);
  a = await st();
  s.ok(a.riding && a.flying, 'el dragoncito vuela desde el nivel 2');
  s.ok(await s.visible('#ride-up') && await s.visible('#ride-down'), 'botones Subir y Bajar a la vista');
  const up = await s.center('#ride-up');
  const y0 = (await st()).y;
  await s.hold(up.x, up.y, 1500, 3);
  await sleep(300);
  const y1 = (await st()).y;
  s.ok(y1 - y0 > 4, 'Subir hace volar hacia arriba', `${(y1 - y0).toFixed(1)} bloques`);
  await s.snap('volando');
  const down = await s.center('#ride-down');
  await s.hold(down.x, down.y, 500, 3);
  const y2 = (await st()).y;
  s.ok(y2 < y1, 'Bajar hace bajar', `${(y1 - y2).toFixed(1)} bloques`);
  // Subir alto otra vez y bajarse en el aire: aterriza suave, sin perder vida.
  await s.hold(up.x, up.y, 1200, 3);
  const hp0 = await s.ev(() => window.__apolis.ctx.health.hp);
  const high = (await st()).y - (await s.ev(() => { const p = window.__apolis.player.pos; return window.__apolis.world.surfaceHeight(Math.floor(p.x), Math.floor(p.z)); }));
  // Cada daño se apunta con el estado de la caída (para distinguir caída de monstruo).
  await s.ev(() => {
    const a = window.__apolis, h = a.ctx.health, orig = h.damage.bind(h);
    window.__hits = [];
    h.damage = (n) => { const p = a.player; window.__hits.push(`${n} soft=${p.ride.soft} vy=${p.vel.y.toFixed(1)} suelo=${p.onGround} noche=${a.ctx.dayNight.isNight}`); orig(n); };
  });
  await s.tap('#btn-ride', 'Bajar en el aire');
  for (let i = 0; i < 40 && !(await st()).onGround; i++) await sleep(250);
  await sleep(500);
  const hp1 = await s.ev(() => window.__apolis.ctx.health.hp);
  a = await st();
  s.ok(!a.riding && a.onGround, 'se baja en el aire y llega al suelo', `desde ${high.toFixed(1)} bloques`);
  s.ok(hp1 === hp0, 'aterrizaje suave: no pierde vida', `${hp0} a ${hp1} ${await s.ev(() => window.__hits.join(' | '))}`);

  s.step = 'fuego';
  await s.ev(() => window.__apolis.fun.pet.placeNearPlayer());
  await sleep(300);
  await s.tap('#btn-ride', 'Montar otra vez');
  await s.ev(() => window.__apolis.fun.pet.addXp(200));
  await sleep(500);
  s.ok((await st()).level >= 5, 'dragoncito en el nivel 5');
  let fireBtn = false;
  for (let i = 0; i < 12 && !fireBtn; i++) { fireBtn = await s.visible('#btn-ride-act'); if (!fireBtn) await sleep(250); }
  s.ok(fireBtn, 'sale el botón Fuego');
  // Hojas justo delante de la vista.
  const leaf = await s.ev(() => {
    const a = window.__apolis, p = a.player;
    p.pitch = 0;
    const e = p.eye(), d = p.lookDir();
    const x = Math.floor(e.x + d.x * 3), y = Math.floor(e.y), z = Math.floor(e.z + d.z * 3);
    a.world.set(x, y, z, 7); // Block.Leaves
    return [x, y, z];
  });
  await s.tap('#btn-ride-act', 'Fuego');
  await sleep(300);
  s.ok(await s.ev((c) => window.__apolis.world.get(c[0], c[1], c[2]) === 0, leaf), 'el aliento de fuego quema las hojas');
  await s.snap('fuego');

  s.step = 'multijugador';
  // Lo que ve otro jugador: el muñeco sube encima de su mascota montada (mensaje de red simulado).
  const remote = await s.ev(() => {
    const a = window.__apolis, rp = a.fun.deps.remotePlayers, p = a.player.pos;
    rp.receive({ t: 'pos', id: 'amigo', x: p.x + 3, y: p.y, z: p.z, yaw: 0, name: 'Amigo', c: 1 });
    a.fun.receive({ t: 'fun', p: [3, p.x + 3, p.y, p.z, 0, 4, 0, 0, 1, 1, 0] }, 'amigo');
    const av = rp.avatars.get('amigo');
    const pet = a.fun.remotePets.pets.get('amigo');
    return { lift: av?.lift, scale: pet?.model.root.scale.x, kind: pet?.kind };
  });
  s.ok(remote.lift > 0 && remote.kind === 'horse' && remote.scale >= 1, 'los demás ven al jugador montado en su caballo', JSON.stringify(remote));
  await s.ev(() => window.__apolis.fun.receive({ t: 'fun', p: null }, 'amigo'));
  s.ok(await s.ev(() => window.__apolis.fun.deps.remotePlayers.avatars.get('amigo')?.lift === 0), 'al quitar la mascota el muñeco vuelve al suelo');

  s.step = 'capitulo';
  // En un capítulo o minijuego no se puede ir montado: se baja solo.
  await s.ev(() => { window.__apolis.fun.deps.canRide = () => false; });
  await sleep(400);
  s.ok(!(await st()).riding, 'fuera del mundo libre se baja solo');
  s.ok(!(await s.visible('#btn-ride')), 'y no sale el botón Montar');
};
