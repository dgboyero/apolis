// Sala sin cuenta (rama seguridad, 2026-12-08): código de 6 letras en PeerJS, aviso al anfitrión con el apodo de
// quien entra y botón Sacar. Ana abre la sala, Leo entra, Ana ve «Leo ha entrado» y le saca. Leo ve que le han
// sacado y, si vuelve a entrar con el mismo nombre, le vuelve a sacar sola.
// Necesita internet (servidor público de PeerJS), como escondite y menu-modo.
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

async function waitFor(fn, ms = 20000) {
  let v;
  for (let t = 0; t < ms; t += 250) {
    v = await fn();
    if (v) return v;
    await sleep(250);
  }
  return v;
}

const notice = (s) => s.ev(() => document.querySelector('[data-join-notice]')?.textContent ?? '');
const status = (s) => s.ev(() => `${document.getElementById('net-status')?.textContent ?? ''} ${document.querySelector('[data-message]')?.textContent ?? ''}`);

module.exports = async function sacar(s, url) {
  const browser = s.page.context().browser();
  const port = Number(new URL(url).port);
  const extra = [];
  try {
    s.step = 'sala sin cuenta';
    await prep(s, url, 'Ana');
    await s.tap('[data-host]', 'Invitar a un amigo');
    let code = '';
    for (let i = 0; i < 240 && !/^[A-Z]{6}$/.test(code); i++) { await sleep(250); code = (await s.ev(() => document.querySelector('[data-room-code]')?.textContent?.trim() ?? '')) || ''; }
    s.ok(/^[A-Z]{6}$/.test(code), 'código de sala sin cuenta con 6 letras', code);
    s.ok(!/[IO01]/.test(code), 'sin I, O, 0 ni 1 en el código', code);

    const g = await mobileSession(browser, 'sacar-leo', port);
    extra.push(g);
    g.step = 'entrar';
    await prep(g, url, 'Leo');
    await g.tap('[data-join]', 'Ir con un amigo');
    await sleep(300);
    await g.page.fill('#lobby-code', code);
    await g.page.press('#lobby-code', 'Enter');
    await enterWorld(g);
    await enterWorld(s);
    s.ok(await waitFor(() => s.ev(() => window.__apolis.net.guestIds.length === 1)), 'Leo está en la partida de Ana');
    const seen = await waitFor(async () => (await notice(s)).includes('Leo'));
    s.ok(!!seen, 'Ana ve el aviso con el apodo de Leo', await notice(s));
    await s.snap('aviso-entra');

    s.step = 'sacar';
    await s.tap('[data-kick]', 'Sacar');
    s.ok(await waitFor(() => s.ev(() => window.__apolis.net.guestIds.length === 0)), 'Leo ya no está en la partida de Ana');
    const out = await waitFor(async () => (await status(g)).includes('te ha sacado'));
    g.ok(!!out, 'Leo ve que el anfitrión le ha sacado', await status(g));
    await g.snap('sacado');

    s.step = 'volver a entrar';
    await prep(g, url, 'Leo');
    await g.tap('[data-join]', 'Ir con un amigo');
    await sleep(300);
    await g.page.fill('#lobby-code', code);
    await g.page.press('#lobby-code', 'Enter');
    await enterWorld(g).catch(() => false);
    await sleep(3000);
    s.ok(await waitFor(() => s.ev(() => window.__apolis.net.guestIds.length === 0), 15000), 'Leo no puede volver a la partida de la que le sacaron');
  } finally {
    for (const x of extra) await x.page.context().close().catch(() => {});
  }
};
