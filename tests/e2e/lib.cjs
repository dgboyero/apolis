// Utilidades comunes de las pruebas jugadas (tests/e2e). Móvil horizontal 915x412 táctil, como un S22 Ultra.
// Los toques van por CDP (Input.dispatchTouchEvent), igual que un dedo de verdad: nada de click() ni evaluate para pulsar.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

function loadPlaywright() {
  // Sin rutas con el usuario del PC en el repositorio: PLAYWRIGHT_PATH o la carpeta de trabajo del perfil.
  const home = process.env.USERPROFILE || process.env.HOME || '';
  const tries = [
    'playwright',
    process.env.PLAYWRIGHT_PATH,
    path.join(home, 'AgentWorkspace/npm-global/node_modules/@playwright/mcp/node_modules/playwright'),
  ].filter(Boolean);
  for (const t of tries) {
    try { return require(t); } catch { /* siguiente */ }
  }
  throw new Error('No encuentro Playwright. Instálalo con npm i -D playwright o ajusta la ruta en tests/e2e/lib.cjs');
}
const { chromium } = loadPlaywright();

const ROOT = path.resolve(__dirname, '../..');
const SHOTS = process.env.APOLIS_SHOTS || path.join(ROOT, 'tests/e2e/shots');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Servidor de vista previa sobre dist (hay que compilar antes con npm run build).
async function startServer(port) {
  // Si ya responde algo en el puerto es el servidor de otro worktree: se probaría su juego, no el nuestro.
  const busy = await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false);
  if (busy) throw new Error(`El puerto ${port} ya lo usa otro servidor: elige otro con APOLIS_PORT`);
  const vite = path.join(ROOT, 'node_modules/vite/bin/vite.js');
  const proc = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: process.env.APOLIS_DEBUG ? 'inherit' : 'ignore' });
  // Si vite se cierra solo (puerto ocupado por otro worktree) se falla: si no, se probaría el juego de otro.
  let exited = false;
  proc.on('exit', () => (exited = true));
  for (let i = 0; i < 240; i++) { // hasta 60 s: con el PC cargado vite tarda
    if (exited) throw new Error(`vite preview no ha podido abrir el puerto ${port}`);
    try {
      const r = await fetch(`http://127.0.0.1:${port}/`);
      if (r.ok) return proc;
    } catch (e) { if (process.env.APOLIS_DEBUG) console.log(String(e.cause || e)); }
    await sleep(250);
  }
  proc.kill();
  throw new Error('vite preview no arranca');
}

async function launch() {
  // Siempre sin ventana: una ventana visible con el juego atraparía el ratón del PC.
  const opts = { headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };
  try {
    return await chromium.launch(opts);
  } catch {
    return chromium.launch({ ...opts, channel: 'msedge' });
  }
}

// Una sesión de juego en móvil: página, registro de fallos, capturas y dedos.
async function mobileSession(browser, name, port) {
  const out = path.join(SHOTS, name);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const s = { name, page, cdp, issues: [], log: [], errors: [], step: 'inicio', shot: 0, out };
  page.on('pageerror', (e) => s.errors.push(`[${s.step}] ${e.message}`));
  // Ruido del entorno de prueba (sin tarjeta de sonido, sin red hacia Firebase): no son fallos del juego.
  page.on('console', (m) => { if (m.type() === 'error' && !/AudioContext encountered an error|Firebase: Error \(auth\/network-request-failed\)|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED/.test(m.text())) s.errors.push(`[${s.step}] ${m.text()}`); });
  page.on('dialog', (d) => d.dismiss().catch(() => {}));

  s.ok = (cond, what, extra = '') => {
    const line = `${cond ? 'OK ' : 'MAL'} ${name}/${s.step}: ${what}${extra ? ' (' + extra + ')' : ''}`;
    s.log.push(line);
    if (!cond) s.issues.push(line);
    console.log('  ' + line);
    return cond;
  };
  s.snap = async (label) => {
    s.shot++;
    await page.screenshot({ path: path.join(out, `${String(s.shot).padStart(2, '0')}_${label}.png`), scale: 'css' }).catch(() => {});
  };
  s.ev = (fn, arg) => page.evaluate(fn, arg);
  s.visible = (sel) => page.locator(sel).filter({ visible: true }).first().isVisible().catch(() => false);

  // Dedos: cada id es un dedo. Los puntos en píxeles CSS.
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id ?? 1, radiusX: 8, radiusY: 8, force: 1 })) });
  s.touch = touch;
  // Toque corto en un punto.
  s.tapAt = async (x, y) => {
    await touch('touchStart', [{ x, y }]);
    await sleep(60);
    await touch('touchEnd', []);
    await sleep(120);
  };
  // Toque en un elemento: comprueba que está en pantalla y que nada lo tapa en su centro.
  s.tap = async (sel, what = sel) => {
    // Solo lo visible: hay botones ocultos con el mismo texto (por ejemplo «Salir» del panel online).
    const el = page.locator(sel).filter({ visible: true }).first();
    try {
      await el.waitFor({ state: 'visible', timeout: 5000 });
    } catch {
      s.ok(false, `no aparece ${what}`);
      return false;
    }
    const box = await el.boundingBox();
    if (!box) { s.ok(false, `sin caja ${what}`); return false; }
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    if (x < 0 || y < 0 || x > (s.W || 915) || y > (s.H || 412)) { s.ok(false, `${what} fuera de pantalla`, `${Math.round(x)},${Math.round(y)}`); return false; }
    const covered = await el.evaluate((node, p) => {
      const top = document.elementFromPoint(p.x, p.y);
      return top && !node.contains(top) && !top.contains(node) ? (top.id || top.className || top.tagName) : null;
    }, { x, y });
    if (covered) { s.ok(false, `${what} tapado por ${covered}`); return false; }
    await s.tapAt(x, y);
    return true;
  };
  // Deslizar un dedo de (x1,y1) a (x2,y2).
  s.swipe = async (x1, y1, x2, y2, steps = 10, id = 1) => {
    await touch('touchStart', [{ x: x1, y: y1, id }]);
    for (let i = 1; i <= steps; i++) {
      await touch('touchMove', [{ x: x1 + ((x2 - x1) * i) / steps, y: y1 + ((y2 - y1) * i) / steps, id }]);
      await sleep(16);
    }
    await touch('touchEnd', []);
    await sleep(200);
  };
  // Mantener un dedo en un punto (joystick o botón) mientras se ejecuta fn o durante ms.
  s.hold = async (x, y, ms, id = 1) => {
    await touch('touchStart', [{ x, y, id }]);
    await sleep(ms);
    await touch('touchEnd', []);
  };
  s.center = async (sel) => {
    const box = await page.locator(sel).first().boundingBox();
    return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2, w: box.width, h: box.height } : null;
  };
  s.inv = (item) => s.ev((i) => window.__apolis.ctx.inventory.count(i), item);
  s.addInv = (item, n) => s.ev(([i, k]) => window.__apolis.ctx.inventory.add(i, k), [item, n]);
  s.tp = (x, y, z) => s.ev(([a, b, c]) => { const p = window.__apolis.player; p.pos.set(a, b, c); p.vel.set(0, 0, 0); }, [x, y, z]);

  // Mundo nuevo, sin tutorial ni regalo, partida en solitario.
  s.newGame = async (url) => {
    await page.goto(url);
    await s.ev(async () => {
      localStorage.clear();
      const dbs = indexedDB.databases ? await indexedDB.databases() : [];
      await Promise.all(dbs.map((d) => new Promise((r) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = () => r(); })));
      localStorage.setItem('apolis.tutorial', 'hecho');
      localStorage.setItem('apolis.playerName', 'Prueba');
      const today = new Date();
      const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      localStorage.setItem('apolis.daily', JSON.stringify({ last: key, streak: 1 }));
    });
    await page.goto(url);
    await page.waitForSelector('[data-solo]', { timeout: 20000 });
    await sleep(500);
    await s.tap('[data-solo]', 'Jugar solo');
    await sleep(1000);
    if (await s.visible('[data-enter]')) await s.tap('[data-enter]', 'Entrar');
    for (let i = 0; i < 40; i++) {
      const ready = await s.ev(() => !!window.__apolis?.game() && document.getElementById('start').hidden).catch(() => false);
      if (ready) break;
      await sleep(250);
    }
    await sleep(1500);
    // Si sale el regalo del día igualmente, se cierra tocando.
    if (await s.visible('[data-daily-ok]')) await s.tap('[data-daily-ok]', 'Gracias del regalo');
    s.ok(await s.ev(() => !!window.__apolis.game()), 'partida empezada');
  };

  // El mundo sigue bien: HUD y mandos visibles, sin paneles, y el joystick mueve al jugador.
  s.worldOk = async (where) => {
    await sleep(600);
    const st = await s.ev(() => ({
      hud: getComputedStyle(document.getElementById('hud')).visibility,
      touch: getComputedStyle(document.getElementById('touch')).visibility,
      dialogs: [...document.querySelectorAll('dialog[open]')].length,
      overlays: [...document.querySelectorAll('.apolis-platformer,.apolis-mines,.apolis-energy,.apolis-rpg,.fight-overlay')].filter((e) => e.isConnected && getComputedStyle(e).display !== 'none').length,
    }));
    s.ok(st.hud === 'visible' && st.touch === 'visible' && st.dialogs === 0, `mundo y mandos de vuelta tras ${where}`, JSON.stringify(st));
    const stick = await s.center('#stick');
    if (stick) {
      // Se prueba hacia delante y, si hay pared, hacia atrás: lo que importa es que el dedo mueva al jugador.
      let moved = 0, read = 0;
      for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
        const p0 = await s.ev(() => ({ x: window.__apolis.player.pos.x, z: window.__apolis.player.pos.z }));
        await s.touch('touchStart', [{ x: stick.x, y: stick.y, id: 7 }]);
        for (let i = 1; i <= 5; i++) { await s.touch('touchMove', [{ x: stick.x + dx * i * 9, y: stick.y + dy * i * 9, id: 7 }]); await sleep(16); }
        read = Math.max(read, await s.ev(() => Math.hypot(window.__apolis.input.moveX, window.__apolis.input.moveZ)));
        await sleep(900);
        await s.touch('touchEnd', []);
        const p1 = await s.ev(() => ({ x: window.__apolis.player.pos.x, z: window.__apolis.player.pos.z }));
        moved = Math.max(moved, Math.hypot(p1.x - p0.x, p1.z - p0.z));
        if (moved > 0.5) break;
      }
      s.ok(read > 0.5 && moved > 0.5, `el joystick mueve al jugador tras ${where}`, `lectura ${read.toFixed(2)}, ${moved.toFixed(2)} bloques`);
    }
  };

  s.finish = async () => {
    s.ok(s.errors.length === 0, 'consola sin errores', s.errors.slice(0, 5).join(' | '));
    fs.writeFileSync(path.join(out, 'informe.txt'), [...s.log, '', ...s.errors].join('\n'));
    await context.close();
    return s.issues;
  };
  return s;
}

module.exports = { launch, startServer, mobileSession, sleep, SHOTS };
