// Aventuras encadenadas jugadas con el dedo: entrar desde un castillo del mundo, coger monedas, llave y abrir
// la puerta, cruzar la sala de saltos, perder una vez y ganar al guardián (combo, esquiva y transformación),
// cruzar el portal a la siguiente aventura y volver al mundo con el premio. Después, en 780x360, entrar al
// llegar a una dimensión y jugar otra aventura entera.
const { sleep } = require('../lib.cjs');
const { playCourse } = require('../bots/saltos.cjs');
const { pickInMenu, openBook } = require('../mundo.cjs');

const AV = '.apolis-aventura';
const av = (s) => s.ev(() => window.__apolisAventura?.state?.() ?? null);

// Todos los botones de la aventura dentro de la pantalla, de 48 px o más, y nada se sale por abajo.
async function layoutOk(s, label) {
  const r = await s.ev((sel) => {
    const root = document.querySelector(sel);
    if (!root) return null;
    const W = innerWidth, H = innerHeight;
    const bad = [...root.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => {
      const q = b.getBoundingClientRect();
      return (q.left < 0 || q.right > W + 1 || q.top < 0 || q.bottom > H + 1 || q.height < 48 || q.width < 48) ? `${b.textContent} ${Math.round(q.width)}x${Math.round(q.height)}@${Math.round(q.left)},${Math.round(q.top)}` : null;
    }).filter(Boolean);
    return { bad, scroll: root.scrollHeight > root.clientHeight + 1 };
  }, AV);
  s.ok(!!r && r.bad.length === 0 && !r.scroll, `botones de la aventura en pantalla y grandes (${label})`, JSON.stringify(r));
}

async function tapAction(s, text) {
  return s.tap(`${AV} .av-actions button:has-text("${text}")`, text);
}

async function next(s) {
  const before = (await av(s)).room;
  await s.tap(`${AV} .av-next`, '▶ sala siguiente');
  await sleep(250);
  return (await av(s)).room === before + 1;
}

// Lucha clásica: anda hasta el rival, combo de tres puñetazos, esquiva cuando ataca y estrella al transformarse.
async function fightClassic(s, mode) {
  const dlg = '.apolis-fight[open]';
  if (!s.ok(await s.visible(dlg), `se abre la lucha clásica (${mode})`)) return null;
  await sleep(300);
  await s.snap(`clasica_${mode}_inicio`);
  const st = () => s.ev(() => {
    const f = window.__apolisFight;
    if (!f || !f.player) return null;
    return { px: f.player.x, ex: f.enemy.x, eh: f.enemy.health, ph: f.player.health, charge: f.player.charge, intro: f.intro, result: f.result, swing: f.enemy.swing ? f.enemy.swing.age : -1, feats: { ...f.feats }, transformed: f.transformed };
  });
  const btn = async (label) => s.center(`${dlg} button[aria-label="${label}"]`);
  const punch = await btn('Puñetazo');
  const dodge = await btn('Esquivar');
  s.ok(!!punch && !!dodge && dodge.y + dodge.h / 2 <= (await s.ev(() => innerHeight)) && dodge.x + dodge.w / 2 <= (await s.ev(() => innerWidth)), 'botones de lucha (con Esquivar) dentro de la pantalla');
  const t0 = Date.now();
  let g, shotSuper = false;
  while (Date.now() - t0 < 240000) {
    g = await st();
    if (!g || g.result) break;
    if (g.intro > 0 || mode === 'lose') { await sleep(300); continue; }
    if (g.transformed && !shotSuper) { await s.snap(`clasica_${mode}_transformacion`); shotSuper = true; }
    if (g.ex - g.px > 64) {
      const c = await btn('Derecha');
      await s.touch('touchStart', [{ x: c.x, y: c.y, id: 2 }]);
      for (let i = 0; i < 20; i++) {
        await sleep(100);
        const now = await st();
        if (!now || now.result || now.ex - now.px <= 60) break;
      }
      await s.touch('touchEnd', []);
      continue;
    }
    // Primero esquiva cuando el rival empieza a atacar, hasta lograr un contraataque (como mucho 25 s).
    if (g.feats.counters < 1 && Date.now() - t0 < 25000) {
      if (g.swing >= 0 && g.swing < 0.25) await s.tapAt(dodge.x, dodge.y);
      else await sleep(40);
      continue;
    }
    if (g.charge >= 100) {
      const star = await s.center(`${dlg} button[aria-label="Estrella especial lista"]`);
      if (star) await s.tapAt(star.x, star.y);
      continue;
    }
    // Combo: tres puñetazos seguidos.
    for (let i = 0; i < 3; i++) await s.tapAt(punch.x, punch.y);
    await sleep(100);
  }
  g = await st();
  s.ok(!!g?.result, `la lucha clásica termina (${mode})`, `${g?.result} vida ${Math.round(g?.ph)} contra ${Math.round(g?.eh)}, ${Math.round((Date.now() - t0) / 1000)} s`);
  await s.snap(`clasica_${mode}_final`);
  await s.tap(`${dlg} button:text-is("Continuar")`, 'Continuar');
  await sleep(700);
  return g;
}

// Lucha de energía: vuela hacia el rival, combo de golpes, esquiva y rayo al transformarse.
async function fightEnergy(s, mode) {
  const dlg = '.apolis-energy[open]';
  if (!s.ok(await s.visible(dlg), `se abre la lucha de energía (${mode})`)) return null;
  await sleep(300);
  await s.snap(`energia_${mode}_inicio`);
  const st = () => s.ev(() => {
    const f = window.__apolisFight;
    if (!f || !f.player || !f.balls) return null;
    return { px: f.player.x, py: f.player.y, ex: f.enemy.x, ey: f.enemy.y, ph: f.player.health, eh: f.enemy.health, energy: f.player.energy, clash: !!f.clash, result: f.result, feats: { ...f.feats }, transformed: f.transformed };
  });
  const stick = await s.center(`${dlg} .ef-stick`);
  const b = async (label) => s.center(`${dlg} .ef-actions button:has-text("${label}")`);
  const golpe = await b('Golpe'), rayo = await b('Rayo'), esquiva = await b('Esquiva'), cargar = await b('Cargar');
  const H = await s.ev(() => innerHeight);
  s.ok(!!stick && !!esquiva && stick.y + stick.h / 2 <= H && esquiva.y + esquiva.h / 2 <= H, 'joystick y botones de energía dentro de la pantalla');
  const t0 = Date.now();
  let g, shotSuper = false;
  while (Date.now() - t0 < 240000) {
    g = await st();
    if (!g || g.result) break;
    if (mode === 'lose') { await sleep(300); continue; }
    if (g.clash) { await s.tapAt(rayo.x, rayo.y); continue; }
    if (g.transformed && !shotSuper) { await s.snap(`energia_${mode}_transformacion`); shotSuper = true; }
    // Al empezar mantiene ⚡ Cargar hasta llenar la energía y transformarse.
    if (g.feats.transforms === 0 && Date.now() - t0 < 20000) {
      await s.hold(cargar.x, cargar.y, 900, 4);
      continue;
    }
    const dx = g.ex - g.px, dy = g.ey - g.py, d = Math.hypot(dx, dy);
    if (d > 55) {
      const r = stick.w * 0.35;
      await s.touch('touchStart', [{ x: stick.x, y: stick.y, id: 3 }]);
      await s.touch('touchMove', [{ x: stick.x + (dx / d) * r, y: stick.y + (dy / d) * r, id: 3 }]);
      await sleep(Math.min(600, d * 3));
      await s.touch('touchEnd', []);
      continue;
    }
    if (g.energy >= 100 && g.feats.counters > 0 && g.feats.combos > 0) { await s.tapAt(rayo.x, rayo.y); continue; }
    // Cerca del rival esquiva hasta lograr un contraataque (el rival ataca a menudo de cerca).
    if (g.feats.counters < 1 && Date.now() - t0 < 40000) { await s.tapAt(esquiva.x, esquiva.y); await sleep(250); continue; }
    for (let i = 0; i < 3; i++) await s.tapAt(golpe.x, golpe.y);
  }
  g = await st();
  s.ok(!!g?.result, `la lucha de energía termina (${mode})`, `${g?.result} vida ${Math.round(g?.ph)} contra ${Math.round(g?.eh)}, ${Math.round((Date.now() - t0) / 1000)} s`);
  await s.snap(`energia_${mode}_final`);
  await s.tap(`${dlg} .ef-end button`, 'Continuar');
  await sleep(700);
  return g;
}

// Juega una aventura entera desde la entrada hasta el portal. loseFirst: pierde una vez antes de ganar.
async function playAdventure(s, label, { loseFirst = false, potion = true } = {}) {
  let a = await av(s);
  if (!s.ok(!!a && a.room === 0, `empieza la aventura ${label} en la entrada`, JSON.stringify(a))) return false;
  await s.snap(`${label}_entrada`);
  await layoutOk(s, `${label} entrada`);
  await tapAction(s, 'Coger monedas');
  if (potion) await tapAction(s, 'Coger poción');
  a = await av(s);
  s.ok(a.bag.coins >= 5, 'las monedas van a la bolsa', JSON.stringify(a.bag));
  s.ok(await next(s), 'pasa a la sala de la llave');
  // Puerta cerrada: ▶ no deja pasar.
  await s.tap(`${AV} .av-next`, '▶ con la puerta cerrada');
  s.ok((await av(s)).room === 1, 'la puerta cerrada no deja pasar');
  await tapAction(s, 'Abrir cofre');
  s.ok((await av(s)).key, 'coge la llave del cofre');
  await s.snap(`${label}_llave`);
  await tapAction(s, 'Abrir la puerta');
  a = await av(s);
  s.ok(a.doorOpen && !a.key, 'la llave abre la puerta');
  s.ok(await next(s), 'pasa a la sala de saltos');
  await layoutOk(s, `${label} saltos`);
  await tapAction(s, 'Cruzar saltando');
  for (let i = 0; i < 40 && !(await s.ev(() => !!window.__apolisChapter?.state)); i++) await sleep(250);
  await sleep(600);
  await s.snap(`${label}_saltos`);
  const r = await playCourse(s, 'win', 200);
  s.ok(r.end?.outcome === 'win', 'cruza la sala de saltos', `outcome ${r.end?.outcome}, plataforma ${r.last}`);
  if (r.end?.outcome) await s.tap('.apolis-platformer .ap-continue', 'Continuar de los saltos');
  else await s.tap('.apolis-platformer .ap-exit', 'X de los saltos');
  await sleep(900);
  a = await av(s);
  if (!s.ok(a && a.jumped, 'la sala de saltos queda superada')) return false;
  s.ok(await next(s), 'pasa a la sala del guardián');
  await s.snap(`${label}_guardian`);
  await layoutOk(s, `${label} guardián`);
  const style = await s.ev(() => window.__apolisAventura.state().adv);
  const energy = ['piramide', 'barco', 'hielo', 'cielo', 'sombrio'].includes(style);
  const fight = energy ? fightEnergy : fightClassic;
  if (loseFirst) {
    await tapAction(s, 'Luchar contra');
    await sleep(700);
    const g = await fight(s, 'lose');
    s.ok(g?.result === 'lose', 'quieto se pierde contra el guardián', g?.result);
    a = await av(s);
    s.ok(a.losses === 1 && !a.beaten && a.room === 3, 'al perder se sigue en la sala del guardián y se puede reintentar', JSON.stringify(a));
    await s.snap(`${label}_perdido`);
  }
  await tapAction(s, 'Luchar contra');
  await sleep(700);
  const g = await fight(s, 'win');
  s.ok(g?.result === 'win', `se gana al guardián de ${label}`, g?.result);
  if (g) {
    s.ok(g.feats.combos > 0, 'hace un combo', JSON.stringify(g.feats));
    s.ok(g.feats.dodges > 0 && g.feats.counters > 0, 'esquiva y contraataca', JSON.stringify(g.feats));
    s.ok(g.feats.transforms > 0, 'se transforma con la energía al máximo', JSON.stringify(g.feats));
  }
  a = await av(s);
  if (!s.ok(a.beaten, 'el guardián queda vencido')) return false;
  await tapAction(s, 'Coger el premio');
  s.ok(await next(s), 'pasa a la sala del portal');
  await s.snap(`${label}_portal`);
  await layoutOk(s, `${label} portal`);
  return true;
}

module.exports = async function cadena(s, url) {
  await s.newGame(url);
  const page = s.page;

  // 1. Entrar desde un castillo del mundo (915x412).
  s.step = 'castillo';
  const castle = await s.ev(() => {
    const A = window.__apolis;
    const all = A.gens().placer.placementsIn(-384, -384, 640, 640).filter((p) => p.kind.startsWith('castle_'));
    const px = A.player.pos.x, pz = A.player.pos.z;
    all.sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz));
    const c = all[0];
    return c ? { x: c.x, y: c.y, z: c.z, sx: c.sx, sy: c.sy, sz: c.sz, kind: c.kind } : null;
  });
  if (!s.ok(!!castle, 'hay un castillo en el mundo')) return;
  const coins0 = await s.inv('coins');
  // Se coloca dentro del castillo en el primer hueco con aire (la zona carga por trozos: se reintenta).
  for (let attempt = 0; attempt < 6 && !(await s.visible('#btn-aventura')); attempt++) {
    await s.ev((c) => {
      const A = window.__apolis;
      const x = c.x + Math.floor(c.sx / 2), z = c.z + 2;
      let y = c.y;
      while (y < 120 && (A.world.isSolid(x, y, z) || A.world.isSolid(x, y + 1, z))) y++;
      A.player.pos.set(x + 0.5, y + 0.01, z + 0.5);
      A.player.vel.set(0, 0, 0);
    }, castle);
    for (let i = 0; i < 10 && !(await s.visible('#btn-aventura')); i++) await sleep(250);
  }
  await s.snap('castillo_boton');
  const label = await s.ev(() => document.getElementById('btn-aventura')?.textContent ?? '');
  s.ok(/Entrar en la aventura/.test(label), 'sale el botón «Entrar en la aventura» en el castillo', `${castle.kind} ${label}`);
  if (!(await s.tap('#btn-aventura', 'Entrar en la aventura'))) return;
  for (let i = 0; i < 20 && !(await av(s)); i++) await sleep(250);
  const a0 = await av(s);
  s.ok(a0?.adv === 'castillo', 'abre la aventura del castillo', a0?.adv);
  if (!(await playAdventure(s, 'castillo'))) return;

  // 2. Portal a la siguiente aventura de la cadena.
  s.step = 'portal';
  await tapAction(s, 'Ir a');
  await sleep(400);
  let a = await av(s);
  s.ok(a.adv === 'piramide' && a.room === 0, 'el portal lleva a la pirámide (siguiente aventura)', JSON.stringify(a));
  s.ok(a.bag.items.key_fire === 1, 'la llave de Fuego del guardián va en la bolsa', JSON.stringify(a.bag));
  await s.snap('piramide_llegada');
  if (await playAdventure(s, 'piramide', { loseFirst: true, potion: false })) {
    // 3. Volver al mundo con el premio.
    s.step = 'volver';
    const bag = (await av(s)).bag;
    await tapAction(s, 'Volver al mundo');
    await sleep(900);
    s.ok(!(await s.ev((sel) => !!document.querySelector(sel), AV)), 'la aventura se cierra');
    const coins1 = await s.inv('coins');
    s.ok(coins1 >= coins0 + bag.coins, 'las monedas de la bolsa llegan al mundo', `${coins0} a ${coins1}, bolsa ${bag.coins}`);
    s.ok((await s.inv('key_fire')) >= 1 && (await s.inv('sword')) >= 1, 'la llave de Fuego y la espada llegan a la mochila');
    const saved = await s.ev(() => JSON.parse(localStorage.getItem('apolis.mini') || '{}').data?.aventura);
    s.ok(saved?.done?.includes('castillo') && saved?.done?.includes('piramide'), 'el progreso se guarda en apolis.mini', JSON.stringify(saved));
    await s.snap('mundo_premio');
    await s.worldOk('la aventura');
  }

  // 4. En 780x360: llegar a una dimensión, entrar y jugar su aventura.
  s.step = 'dimension_780';
  await page.setViewportSize({ width: 780, height: 360 });
  await sleep(800);
  const coins2 = await s.inv('coins');
  // Viaje de verdad al Mundo de Hielo (como por un portal).
  await s.ev(() => window.__apolis.dimensions.travel(2));
  for (let i = 0; i < 40 && (await s.ev(() => window.__apolis.dimensions.busy)); i++) await sleep(250);
  for (let i = 0; i < 20 && !(await s.visible('#btn-aventura')); i++) await sleep(250);
  await s.snap('dimension_boton');
  if (await s.tap('#btn-aventura', 'Entrar en la aventura (dimensión)')) {
    for (let i = 0; i < 20 && !(await av(s)); i++) await sleep(250);
    a = await av(s);
    s.ok(a?.adv === 'hielo', 'al llegar al Mundo de Hielo abre su aventura', a?.adv);
    if (await playAdventure(s, 'hielo780')) {
      const bag = (await av(s)).bag;
      await s.tap(`${AV} .av-exit`, 'Salir');
      await sleep(900);
      const coins3 = await s.inv('coins');
      s.ok(coins3 >= coins2 + bag.coins, 'Salir también entrega la bolsa', `${coins2} a ${coins3}, bolsa ${bag.coins}`);
      s.ok((await s.inv('key_ice')) >= 1, 'la llave de Hielo llega a la mochila');
    }
  }

  // 5. Desde el libro en 780x360: sigue la cadena (la siguiente a la última ganada) y se sale.
  s.step = 'libro_780';
  // Vuelta al mundo principal para el libro.
  await s.ev(() => window.__apolis.dimensions.travel(0));
  for (let i = 0; i < 40 && (await s.ev(() => window.__apolis.dimensions.busy)); i++) await sleep(250);
  await sleep(800);
  if (await openBook(s)) {
    await s.snap('libro');
    if (await pickInMenu(s, '.chapter-menu', 'Aventuras encadenadas')) {
      for (let i = 0; i < 20 && !(await av(s)); i++) await sleep(250);
      a = await av(s);
      s.ok(a?.adv === 'fuego', 'desde el libro sigue la cadena (tras Hielo, Fuego)', a?.adv);
      await layoutOk(s, 'libro 780');
      await s.snap('libro_fuego');
      await s.tap(`${AV} .av-exit`, 'Salir');
      await sleep(800);
      await s.worldOk('salir de la aventura desde el libro');
    }
  }
  await page.setViewportSize({ width: 915, height: 412 });
};
