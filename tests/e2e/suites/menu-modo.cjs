// Menú «Más» (v0.9.7): modo pacífico y dificultad para todos, salir al menú principal y sin daño con un panel abierto.
// 1. Dos pestañas (Ana anfitriona, Leo invitado): Ana pone el modo pacífico, Leo lo recibe y ve «Ana ha puesto el
//    modo pacífico». Leo cambia a Fácil y Ana ve «Leo ha cambiado la dificultad a Fácil». La dificultad va en los datos del mundo.
// 2. Partida sola: con la mochila abierta no se pierde vida, 1 s de gracia al cerrarla y luego sí.
// 3. Salir al menú principal guarda, vuelve a la pantalla de inicio y al entrar otra vez sigue lo guardado.
const { sleep, mobileSession } = require('../lib.cjs');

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
  await s.page.waitForSelector('[data-host]', { timeout: 30000 });
  await sleep(500);
}

async function enterWorld(s) {
  for (let i = 0; i < 240; i++) {
    if (await s.visible('[data-enter]')) { await s.tap('[data-enter]', 'Entrar'); break; }
    await sleep(250);
  }
  for (let i = 0; i < 120; i++) {
    if (await s.ev(() => !!window.__apolis?.game() && document.getElementById('start').hidden).catch(() => false)) break;
    await sleep(250);
  }
  await sleep(1500);
  if (await s.visible('[data-daily-ok]')) await s.tap('[data-daily-ok]', 'Gracias del regalo');
  return s.ok(await s.ev(() => !!window.__apolis.game()), 'en el mundo');
}

const openMore = async (s) => {
  const ok = await s.tap('#kid-bar .kid-btn:not(.kid-help)', 'botón Más');
  await sleep(300);
  return ok;
};
const closeMore = async (s) => {
  await s.tap('dialog.kid-dialog[open] .kid-x', 'cerrar Más');
  await sleep(300);
};
const difficulty = (s) => s.ev(() => window.__apolis.ctx.settings.difficulty);
const toast = (s) => s.ev(() => { const t = document.querySelector('[data-rules-toast]'); return t && !t.hidden ? t.textContent : ''; });
async function waitFor(fn, ms = 15000) {
  let v;
  for (let t = 0; t < ms; t += 250) {
    v = await fn();
    if (v) return v;
    await sleep(250);
  }
  return v;
}

module.exports = async function menuModo(s, url) {
  const browser = s.page.context().browser();
  const port = Number(new URL(url).port);
  const extra = [];
  try {
    // ---------- 1. Dos pestañas ----------
    s.step = 'pacifico en red';
    await prep(s, url, 'Ana');
    await s.tap('[data-host]', 'Invitar a un amigo');
    let code = '';
    for (let i = 0; i < 240 && !/^[A-Z0-9]{4}([A-Z0-9]{2})?$/.test(code); i++) { await sleep(250); code = (await s.ev(() => document.querySelector('[data-room-code]')?.textContent?.trim() ?? '')) || ''; }
    s.ok(/^[A-Z0-9]{6}$/.test(code), 'código de sala sin cuenta (6 letras)', code);
    const g = await mobileSession(browser, 'menu-modo-leo', port);
    extra.push(g);
    g.step = 'pacifico en red';
    await prep(g, url, 'Leo');
    await g.tap('[data-join]', 'Ir con un amigo');
    await sleep(300);
    await g.page.fill('#lobby-code', code);
    await g.page.press('#lobby-code', 'Enter');
    await enterWorld(g);
    await enterWorld(s);
    s.ok(await waitFor(() => s.ev(() => window.__apolis.net.guestIds.length === 1)), 'Leo está en la partida de Ana');

    await openMore(s);
    await s.snap('mas-abierto');
    s.ok(await s.visible('[data-peaceful]') && await s.visible('[data-difficulty="easy"]') && await s.visible('[data-exit-menu]'),
      'en Más están el modo pacífico, la dificultad y salir al menú');
    await s.tap('[data-peaceful]', 'Modo pacífico');
    s.ok(await difficulty(s) === 'peaceful', 'Ana en modo pacífico');
    const leoSees = await waitFor(async () => (await toast(g)).includes('Ana ha puesto el modo pacífico') && await difficulty(g) === 'peaceful');
    g.ok(!!leoSees, 'Leo recibe el modo pacífico y ve el aviso con el nombre de Ana', await toast(g));
    await g.snap('aviso-pacifico');
    await closeMore(s);

    g.step = 'dificultad en red';
    await openMore(g);
    await g.tap('[data-difficulty="easy"]', 'Fácil');
    g.ok(await difficulty(g) === 'easy', 'Leo pone Fácil');
    const anaSees = await waitFor(async () => (await toast(s)).includes('Leo ha cambiado la dificultad a Fácil') && await difficulty(s) === 'easy');
    s.ok(!!anaSees, 'Ana recibe Fácil y ve el aviso con el nombre de Leo', await toast(s));
    s.ok(await s.ev(() => window.__apolis.net.getMeta()?.dif) === 'easy', 'la dificultad va con los datos del mundo');
    await s.snap('aviso-facil');
    await closeMore(g);
    // En partida compartida no se toca la dificultad guardada en el móvil.
    g.ok(await g.ev(() => !localStorage.getItem('apolis.settings')), 'el móvil de Leo no guarda la dificultad del mundo de Ana');

    // ---------- 2. Sin daño con la mochila abierta ----------
    s.step = 'mochila sin dano';
    await s.newGame(url);
    await s.ev(() => { window.__apolis.ctx.settings.difficulty = 'normal'; window.__apolis.ctx.settings.mode = 'survival'; });
    const hp0 = await s.ev(() => window.__apolis.ctx.health.hp);
    await s.tap('#btn-backpack', 'Mochila');
    await sleep(400);
    s.ok(await s.ev(() => window.__apolis.game().crafting.isOpen), 'mochila abierta');
    await s.ev(() => window.__apolis.ctx.health.damage(3));
    s.ok(await s.ev(() => window.__apolis.ctx.health.hp) === hp0, 'con la mochila abierta no se pierde vida');
    await s.tap('dialog.apolis-economy[open] header button[aria-label="Cerrar"]', 'cerrar mochila');
    await sleep(150);
    await s.ev(() => window.__apolis.ctx.health.damage(3));
    s.ok(await s.ev(() => window.__apolis.ctx.health.hp) === hp0, 'justo al cerrar hay un segundo de gracia');
    await sleep(1300);
    await s.ev(() => window.__apolis.ctx.health.damage(3));
    s.ok(await s.ev(() => window.__apolis.ctx.health.hp) < hp0, 'pasada la gracia el daño vuelve a contar');
    // Con el menú Más abierto tampoco.
    const hp1 = await s.ev(() => window.__apolis.ctx.health.hp);
    await openMore(s);
    await s.ev(() => window.__apolis.ctx.health.damage(3));
    s.ok(await s.ev(() => window.__apolis.ctx.health.hp) === hp1, 'con Más abierto no se pierde vida');

    // ---------- 3. Salir al menú principal ----------
    s.step = 'salir al menu';
    const coins = await s.inv('coins');
    await s.addInv('coins', 7);
    await s.tap('[data-exit-menu]', 'Salir al menú principal');
    await s.page.waitForEvent('load', { timeout: 30000 }).catch(() => {});
    await s.page.waitForSelector('[data-solo]', { timeout: 30000 }).catch(() => {});
    await sleep(800);
    await s.snap('inicio-tras-salir');
    s.ok(await s.ev(() => !document.getElementById('start').hidden && !window.__apolis.game()), 'vuelve a la pantalla de inicio');
    await s.tap('[data-solo]', 'Jugar solo');
    await sleep(1000);
    await enterWorld(s);
    s.ok(await s.inv('coins') === coins + 7, 'al volver a entrar sigue lo guardado', `${await s.inv('coins')} monedas`);
    await s.worldOk('salir al menú y volver');
  } finally {
    for (const x of extra) s.issues.push(...(await x.finish()));
  }
};
