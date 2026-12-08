// Recorrido largo de Apolis: la red de seguridad de todos los agentes (v0.7, 780x360 en v0.9.1, juego actual en v0.9.2).
// Uso: npm run build && npm run test:recorrido [-- pasadas] (movil por defecto; también tutorial y escritorio).
// Levanta su propio vite preview en APOLIS_PORT (4188 por defecto). Capturas e informe en tests/e2e/shots/recorrido/.
// Pasadas: movil (780x360 táctil, salta el tutorial), tutorial (780x360, hace el tutorial), escritorio (1280x720).
const fs = require('fs');
const path = require('path');
const { launch, startServer } = require('./lib.cjs');

const PORT = process.env.APOLIS_PORT || '4188';
const ONLY = (process.argv[2] || 'movil').split(',');
const URL = `http://127.0.0.1:${PORT}/?debug`;
const ROOT = path.join(process.env.APOLIS_SHOTS || path.join(__dirname, 'shots'), 'recorrido');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runPass(browser, name, opts) {
  const OUT = path.join(ROOT, name);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const mobile = !!opts.mobile;
  const context = await browser.newContext(mobile
    ? { viewport: { width: 780, height: 360 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }
    : { viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const log = [];
  const issues = [];
  const consoleMsgs = [];
  let shot = 0;
  let stepName = 'inicio';
  page.on('pageerror', (e) => consoleMsgs.push(`[${stepName}] pageerror ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') consoleMsgs.push(`[${stepName}] ${m.type()} ${m.text()}`);
  });
  page.on('dialog', (d) => d.dismiss().catch(() => {}));

  const ok = (cond, what, extra = '') => {
    const line = `${cond ? 'OK ' : 'MAL'} ${stepName}: ${what}${extra ? ' (' + extra + ')' : ''}`;
    log.push(line);
    if (!cond) issues.push(line);
    console.log(`  ${line}`);
    return cond;
  };
  const snap = async (label) => {
    shot++;
    const file = path.join(OUT, `${String(shot).padStart(2, '0')}_${label}.png`);
    await page.screenshot({ path: file }).catch(() => {});
  };
  const ev = (fn, arg) => page.evaluate(fn, arg);
  // Pulsa como lo haría un niño: toque real en móvil, clic real en escritorio. Si algo tapa el botón, falla.
  // once: sin reintento (compras: un segundo toque compraría dos veces).
  const press = async (sel, what, once = false) => {
    try {
      const el = page.locator(sel).first();
      await el.waitFor({ state: 'visible', timeout: 4000 });
      const box = await el.boundingBox();
      // Desde v0.9.5 los mandos son compactos en pantallas bajas: 44 px como mínimo (46 en 780x360).
      if (mobile && box && (box.width < 44 || box.height < 44)) ok(false, `botón pequeño ${what || sel}`, `${Math.round(box.width)}x${Math.round(box.height)}`);
      // Un reintento: con swiftshader un fotograma lento a veces hace que el botón no parezca «estable».
      try {
        if (mobile) await el.tap({ timeout: 4000 });
        else await el.click({ timeout: 4000 });
      } catch (e) {
        if (once) throw e;
        await sleep(800);
        // Con el PC cargado el toque a veces llega aunque Playwright avise de tiempo agotado: si el botón ya
        // no está (la pantalla cambió), el toque sirvió.
        if (!(await el.isVisible().catch(() => false))) return true;
        if (mobile) await el.tap({ timeout: 4000 });
        else await el.click({ timeout: 4000 });
      }
      await sleep(250);
      return true;
    } catch (e) {
      const lines = String(e.message).split('\n');
      const why = lines.filter((l) => /intercept|stable|visible|outside|detached|waiting|perform/.test(l)).slice(-2).join(' | ');
      ok(false, `no se puede pulsar ${what || sel}`, (lines[0].slice(0, 100) + ' ' + why.trim()).slice(0, 400));
      return false;
    }
  };
  const visible = (sel) => page.locator(sel).first().isVisible().catch(() => false);
  const inv = (item) => ev((i) => window.__apolis.ctx.inventory.count(i), item);
  let stopped = false;
  const step = async (label, fn) => {
    if (stopped) return;
    if (process.env.STOP && process.env.STOP === label) stopped = true;
    stepName = label;
    console.log(`- ${name}: ${label}`);
    try {
      await fn();
    } catch (e) {
      ok(false, 'excepción', String(e.message).split('\n')[0].slice(0, 200));
    }
    await snap(label);
  };
  // HUD visible y sin paneles colgados.
  const hudBack = async (where) => {
    const st = await ev(() => ({
      hud: getComputedStyle(document.getElementById('hud')).visibility,
      touch: document.getElementById('touch') ? getComputedStyle(document.getElementById('touch')).visibility : 'visible',
      dialogs: [...document.querySelectorAll('dialog[open]')].map((d) => d.className),
      overlays: [...document.querySelectorAll('.apolis-platformer,.apolis-mines,.apolis-energy')].length,
    }));
    ok(st.hud === 'visible' && st.touch === 'visible', `HUD vuelve tras ${where}`, JSON.stringify(st));
    ok(st.dialogs.length === 0 && st.overlays === 0, `sin paneles abiertos tras ${where}`, JSON.stringify(st));
  };
  const mood = () => ev(() => window.__apolis.audioMood?.() ?? null);

  // Ayudas dentro de la página.
  const installHelpers = () => ev(() => {
    const A = window.__apolis;
    window.T = {
      tp(x, y, z) {
        A.player.pos.set(x, y, z);
        A.player.vel.set(0, 0, 0);
      },
      tpSurface(x, z) {
        const y = A.world.surfaceHeight(Math.floor(x), Math.floor(z));
        window.T.tp(x, y + 0.01, z);
        return y;
      },
      // Apunta la cámara al centro de un bloque.
      aim(x, y, z) {
        const e = A.player.eye();
        const dx = x + 0.5 - e.x, dy = y + 0.5 - e.y, dz = z + 0.5 - e.z;
        A.player.yaw = Math.atan2(-dx, -dz);
        A.player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      },
      // Apunta a la cara de arriba de un bloque (para arar, plantar o poner encima).
      aimTop(x, y, z) {
        window.T.aimPoint({ x: x + 0.5, y: y + 0.98, z: z + 0.5 });
      },
      aimPoint(p) {
        const e = A.player.eye();
        const dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z;
        A.player.yaw = Math.atan2(-dx, -dz);
        A.player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      },
      place(key) {
        const p = A.ctx.places.get(key);
        return p ? { x: p.x, y: p.y, z: p.z } : null;
      },
      // Explanada de hierba de 9x9 en (cx, cz) a la altura G (suelo en G-1).
      flat(cx, cz, G) {
        for (let x = cx - 4; x <= cx + 4; x++) for (let z = cz - 4; z <= cz + 4; z++) {
          for (let y = G - 3; y < G; y++) A.world.set(x, y, z, y === G - 1 ? 1 : 2);
          for (let y = G; y < G + 6; y++) A.world.set(x, y, z, 0);
        }
      },
    };
  });

  const enterGame = async () => {
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForSelector('[data-solo]', { timeout: 15000 });
    await sleep(800);
  };

  // ---------- 1. Mundo nuevo ----------
  await step('mundo_nuevo', async () => {
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await ev(async (tut) => {
      localStorage.clear();
      const dbs = indexedDB.databases ? await indexedDB.databases() : [{ name: 'apolis-saves' }];
      await Promise.all(dbs.map((d) => new Promise((r) => {
        const q = indexedDB.deleteDatabase(d.name);
        q.onsuccess = q.onerror = q.onblocked = () => r();
      })));
      if (!tut) localStorage.setItem('apolis.tutorial', 'hecho');
      localStorage.setItem('apolis.playerName', 'Hugo');
    }, !!opts.tutorial);
    await enterGame();
    ok(await visible('[data-solo]'), 'pantalla de inicio con Jugar solo');
  });

  await step('entrar', async () => {
    await press('[data-solo]', 'Jugar solo');
    await sleep(1200);
    if (await visible('[data-enter]')) await press('[data-enter]', 'Entrar');
    await sleep(3500);
    const st = await ev(() => ({ start: document.getElementById('start').hidden, game: !!window.__apolis.game() }));
    ok(st.start && st.game, 'partida empezada', JSON.stringify(st));
    await installHelpers();
  });

  // Regalo diario (puede salir al entrar o tras el tutorial).
  const closeDaily = async () => {
    for (let i = 0; i < 6 && !(await visible('[data-daily]')); i++) await sleep(500);
    if (await visible('[data-daily]')) {
      await snap('regalo');
      await press('[data-daily-ok]', 'Gracias del regalo');
      ok(!(await visible('[data-daily]')), 'regalo diario se cierra');
    }
  };

  if (opts.tutorial) {
    await step('tutorial', async () => {
      ok(await visible('#tutorial'), 'tutorial visible');
      const text = () => page.locator('#tutorial .tut-text').textContent().catch(() => '');
      // 1 andar
      const p0 = await ev(() => ({ ...window.__apolis.player.pos }));
      await ev((p) => window.T.tp(p.x + 4, p.y + 0.5, p.z), p0);
      await sleep(1200);
      ok((await text()).startsWith('2/'), 'paso andar', await text());
      await snap('tut_mirar');
      // 2 mirar: arrastrar el dedo por la derecha en móvil
      if (mobile) {
        const s = await page.context().newCDPSession(page);
        const pt = (x, y) => ({ x, y, id: 1 });
        await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(600, 200)] });
        for (let i = 1; i <= 10; i++) {
          await s.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt(600 + i * 30, 200)] });
          await sleep(40);
        }
        await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(1000);
        if (!(await text()).startsWith('3/')) {
          ok(false, 'mirar con el dedo no avanza el tutorial', await text());
          await ev(() => (window.__apolis.player.yaw += 1));
        }
      } else {
        await ev(() => (window.__apolis.player.yaw += 1));
      }
      await sleep(1000);
      ok((await text()).startsWith('3/'), 'paso mirar', await text());
      // 3 romper
      await ev(() => {
        const A = window.__apolis;
        const p = A.player.pos;
        const x = Math.floor(p.x) + 2, z = Math.floor(p.z);
        const y = A.world.surfaceHeight(x, z) - 1;
        window.T.aim(x, y, z);
      });
      await snap('tut_romper');
      if (mobile) await press('#btn-break', 'romper');
      else await page.mouse.click(640, 360, { button: 'left' });
      await sleep(600);
      ok((await text()).startsWith('4/'), 'paso romper', await text());
      if (mobile) await press('#btn-place', 'poner');
      else await page.mouse.click(640, 360, { button: 'right' });
      await sleep(600);
      ok((await text()).startsWith('5/'), 'paso poner', await text());
      await snap('tut_mochila');
      await press('#btn-backpack', 'mochila');
      await sleep(600);
      await snap('tut_mochila_abierta');
      await press('.apolis-economy[open] [aria-label="Cerrar"]', 'cerrar mochila');
      await sleep(600);
      ok((await text()).startsWith('6/'), 'paso mochila', await text());
      const v = await ev(() => window.T.place('village'));
      await ev((p) => window.T.tpSurface(p.x + 10, p.z), v);
      await sleep(1500);
      ok(!(await visible('#tutorial')), 'tutorial terminado');
      ok((await ev(() => localStorage.getItem('apolis.tutorial'))) === 'hecho', 'tutorial guardado');
    });
    await step('regalo_tras_tutorial', closeDaily);
    await step('fin_tutorial', async () => {
      await hudBack('tutorial');
    });
  } else {
    await step('regalo', closeDaily);
  }

  if (opts.short) {
    await context.close();
    return { name, log, issues, consoleMsgs };
  }

  // ---------- 2. Aldea y tienda ----------
  await step('aldea', async () => {
    const v = await ev(() => window.T.place('village'));
    ok(!!v, 'hay aldea');
    await ev((p) => window.T.tpSurface(p.x, p.z + 4), v);
    await sleep(1500);
    await sleep(1200);
    ok((await mood()) === 'village' || (await mood()) === null, 'música de aldea', String(await mood()));
  });

  await step('tienda', async () => {
    await ev(() => window.__apolis.ctx.inventory.add('coins', 300));
    const s = await ev(() => window.T.place('shop_tools'));
    // Frente al vendedor (está en z+1.1 mirando al sur).
    await ev((p) => { window.T.tp(p.x, p.y + 0.01, p.z + 3); window.T.aimPoint({ x: p.x, y: p.y + 1.5, z: p.z + 1.1 }); }, s);
    await sleep(900);
    const buy = 'button:has-text("Comprar (")';
    ok(await visible(buy), 'botón Comprar junto al vendedor');
    await snap('vendedor');
    await press(buy, 'Comprar');
    await sleep(500);
    ok(await visible('.apolis-economy[open]'), 'tienda abierta');
    await snap('tienda_abierta');
    const c0 = await inv('coins');
    await press('[data-focus-key="buy-hoe"]', 'comprar azada', true);
    await press('[data-focus-key="buy-seeds"]', 'comprar semillas', true);
    await press('[data-focus-key="buy-sword"]', 'comprar espada', true);
    const c1 = await inv('coins');
    ok(c1 === c0 - 18, 'monedas descontadas', `${c0} -> ${c1}`);
    ok((await inv('seeds')) >= 5 && (await inv('hoe')) >= 1, 'semillas y azada en la mochila');
    await snap('tienda_comprado');
    await press('.apolis-economy[open] [aria-label="Cerrar"]', 'cerrar tienda');
    ok(!(await visible('.apolis-economy[open]')), 'tienda cerrada');
    // Comida: gallina y vaca.
    const f = await ev(() => window.T.place('shop_food'));
    await ev((p) => { window.T.tp(p.x, p.y + 0.01, p.z + 3); window.T.aimPoint({ x: p.x, y: p.y + 1.5, z: p.z + 1.1 }); }, f);
    await sleep(900);
    console.log('    pila', JSON.stringify(await ev(async () => {
      const out = [];
      for (let i = 0; i < 12; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        out.push([...document.querySelectorAll('#context-actions > *')].filter((b) => b.offsetParent).map((b) => b.textContent.trim().slice(0, 12) + '@' + Math.round(b.getBoundingClientRect().top * 10) / 10 + ',' + Math.round(b.getBoundingClientRect().left * 10) / 10).join(' '));
      }
      return [...new Set(out)];
    })));
    if (await press(buy, 'Comprar comida')) {
      await sleep(400);
      await press('[data-focus-key="buy-chicken"]', 'comprar gallina', true);
      await press('[data-focus-key="buy-cow"]', 'comprar vaca', true);
      await snap('tienda_comida');
      await press('.apolis-economy[open] [aria-label="Cerrar"]', 'cerrar tienda comida');
    }
    await sleep(800);
  });

  // ---------- 3. Mochila: fabricar ----------
  await step('fabricar', async () => {
    await ev(() => window.__apolis.ctx.inventory.add(8, 20)); // tablas
    const planks = await ev(() => {
      const B = window.__apolis.ctx.inventory;
      return B.count(8);
    });
    ok(planks >= 20, 'tablas en la mochila', String(planks));
    await press('#btn-backpack', 'mochila');
    await sleep(400);
    await snap('mochila');
    await press('.apolis-economy[open] [data-focus-key="recipes"]', 'pestaña Fabricar');
    await sleep(400);
    await snap('recetas');
    const chestKey = await ev(() => {
      const btns = [...document.querySelectorAll('.apolis-economy[open] [data-focus-key^="recipe-"]')];
      const b = btns.find((x) => /Cofre/.test(x.getAttribute('aria-label') || ''));
      return b ? b.dataset.focusKey : null;
    });
    ok(!!chestKey, 'receta de cofre');
    const before = await ev(() => document.querySelector('.apolis-economy[open]') ? 1 : 0);
    if (chestKey) {
      const sel = `.apolis-economy[open] [data-focus-key="${chestKey}"]`;
      await page.locator(sel).scrollIntoViewIfNeeded().catch(() => {});
      await press(sel, 'fabricar cofre');
    }
    ok(before === 1, 'mochila abierta');
    const chests = await ev(() => {
      const B = window.__apolis.ctx.inventory;
      for (let i = 0; i < 200; i++) { /* busca el id del cofre */ }
      return B.count(window.__apolis.chestBlock ?? -1);
    });
    await snap('fabricado');
    await press('.apolis-economy[open] [aria-label="Cerrar"]', 'cerrar mochila');
    void chests;
  });

  // ---------- 4. Cofre ----------
  await step('cofre', async () => {
    const site = await ev(() => {
      const A = window.__apolis;
      const v = A.ctx.places.get('village');
      const cx = Math.floor(v.x) + 30, cz = Math.floor(v.z) + 30;
      const G = Math.max(A.world.surfaceHeight(cx, cz), 20);
      window.T.flat(cx, cz, G);
      window.T.tp(cx + 0.5, G + 0.01, cz + 3.5);
      return { cx, cz, G };
    });
    await sleep(300);
    // Elegir el cofre en la mochila (Mis cosas) y ponerlo.
    await press('#btn-backpack', 'mochila');
    await sleep(300);
    const chestCard = '.apolis-economy[open] .apolis-economy-card[aria-label^="Elegir Cofre"]';
    ok((await inv(15)) === 1, 'cofre fabricado', String(await inv(15)));
    if (await visible(chestCard)) {
      await press(chestCard, 'elegir cofre');
      console.log('    elegido', await ev(() => document.querySelector('#hotbar .slot.sel')?.title));
    } else { ok(false, 'cofre fabricado en la mochila'); await press('.apolis-economy[open] [aria-label="Cerrar"]', 'cerrar'); }
    await sleep(300);
    await ev((s) => window.T.aimTop(s.cx, s.G - 1, s.cz), site);
    await sleep(200);
    if (mobile) await press('#btn-place', 'poner');
    else await ev(() => window.__apolis.input.onPlace());
    await sleep(400);
    const placed = await ev((s) => window.__apolis.world.get(s.cx, s.G, s.cz), site);
    ok(placed !== 0, 'cofre puesto', String(placed));
    await ev((s) => window.T.aim(s.cx, s.G, s.cz), site);
    await sleep(500);
    await snap('cofre_puesto');
    if (!(await visible('button:has-text("Abrir cofre")'))) {
      console.log('    diag cofre', JSON.stringify(await ev((s) => {
        const A = window.__apolis;
        const hit = A.world.raycast(A.player.eye(), A.player.lookDir(), 6);
        return { hit, block: A.world.get(s.cx, s.G, s.cz), pos: A.player.pos, mount: !!A.ctx.mount?.active,
          b: [...document.querySelectorAll('#economy-actions button')].map((x) => [x.textContent, x.hidden]) };
      }, site)));
    }
    ok(await visible('button:has-text("Abrir cofre")'), 'botón Abrir cofre');
    await press('button:has-text("Abrir cofre")', 'abrir cofre');
    await sleep(400);
    await snap('cofre_abierto');
    const seedBtn = '.apolis-economy[open] .apolis-economy-transfer[aria-label^="Guardar Semillas"]';
    const appleBefore = await inv('seeds');
    if (await visible(seedBtn)) await press(seedBtn, 'guardar semilla');
    else ok(false, 'hay semillas para guardar');
    await sleep(300);
    ok((await inv('seeds')) === appleBefore - 1, 'una semilla guardada', `${appleBefore} -> ${await inv('seeds')}`);
    await snap('cofre_guardado');
    await press('.apolis-economy[open] [aria-label="Cerrar"]', 'cerrar cofre');
    await ev((s) => { window.__T_chest = s; }, site);
    opts.chestSite = site;
  });

  // ---------- 5. Granja ----------
  await step('granja', async () => {
    const site = await ev(() => {
      const A = window.__apolis;
      const v = A.ctx.places.get('village');
      const cx = Math.floor(v.x) + 30, cz = Math.floor(v.z) + 18;
      const G = Math.max(A.world.surfaceHeight(cx, cz), 20);
      window.T.flat(cx, cz, G);
      window.T.tp(cx + 0.5, G + 0.01, cz + 3.5);
      return { cx, cz, G };
    });
    opts.farmSite = site;
    // En pantallas bajas las herramientas van recogidas en un botón (la que tienes): primer toque abre, segundo elige.
    const tool = async (t) => {
      const sel = `#tools button[data-tool="${t}"]`;
      if (!(await visible(sel))) await press('#tools button.sel', 'abrir herramientas');
      await sleep(200);
      const done = await press(sel, `herramienta ${t}`);
      await sleep(300);
      ok(await ev((k) => document.querySelector(`#tools button[data-tool="${k}"]`)?.classList.contains('sel'), t), `herramienta ${t} elegida`);
      return done;
    };
    const useAt = async (x, y, z) => {
      await ev((p) => window.T.aimTop(p.x, p.y, p.z), { x, y, z });
      if (mobile) await press('#btn-place', 'usar herramienta');
      else await ev(() => window.__apolis.input.onPlace());
    };
    await tool('hoe');
    for (let i = -1; i <= 1; i++) await useAt(site.cx + i, site.G - 1, site.cz);
    const tilled = await ev((s) => [-1, 0, 1].map((i) => window.__apolis.world.get(s.cx + i, s.G - 1, s.cz)), site);
    await snap('arado');
    await tool('seeds');
    await sleep(300);
    await snap('selector_semillas');
    for (let i = -1; i <= 1; i++) await useAt(site.cx + i, site.G - 1, site.cz);
    const planted = await ev((s) => [-1, 0, 1].map((i) => window.__apolis.world.get(s.cx + i, s.G, s.cz)), site);
    ok(planted.every((b) => b !== 0), 'tres semillas plantadas', JSON.stringify({ tilled, planted }));
    await tool('can');
    for (let day = 0; day < 3; day++) {
      for (let i = -1; i <= 1; i++) await useAt(site.cx + i, site.G - 1, site.cz);
      await ev(() => window.__apolis.ctx.dayNight.sleep());
      await sleep(300);
    }
    const grown = await ev((s) => [-1, 0, 1].map((i) => window.__apolis.world.get(s.cx + i, s.G, s.cz)), site);
    await snap('maduro');
    await tool('hand');
    const crop0 = await inv('crop');
    for (let i = -1; i <= 1; i++) {
      await ev((p) => window.T.aim(p.x, p.y, p.z), { x: site.cx + i, y: site.G, z: site.cz });
      if (mobile) await press('#btn-break', 'cosechar');
      else await ev(() => window.__apolis.input.onBreak());
    }
    const crop1 = await inv('crop');
    ok(crop1 > crop0, 'cosecha recogida', `${crop0} -> ${crop1} plantas ${JSON.stringify(grown)}`);
  });

  // ---------- 6. Caja de venta ----------
  await step('caja_venta', async () => {
    await ev(() => window.__apolis.ctx.inventory.add('crop', 5));
    const b = await ev(() => window.T.place('shipping_bin'));
    ok(!!b, 'hay caja de venta');
    await ev((p) => window.T.tp(p.x + 1.5, p.y + 0.01, p.z), b);
    await sleep(600);
    await snap('caja_cerca');
    await press('button:text-is("📦 Vender")', 'Vender');
    await sleep(400);
    await snap('caja_abierta');
    const c0 = await inv('crop');
    const sellBtn = await ev(() => {
      const bs = [...document.querySelectorAll('button')].filter((x) => x.offsetParent && /^Vender|^1$|Vender 1|^\+?1/.test(x.textContent.trim()));
      return bs.map((x) => x.textContent.trim()).slice(0, 6);
    });
    console.log('    botones de venta', sellBtn);
    const first = page.locator('div[style*="z-index: 25"] button').nth(1);
    try { if (mobile) await first.tap({ timeout: 3000 }); else await first.click({ timeout: 3000 }); } catch (e) { ok(false, 'pulsar vender en la caja', e.message.split('\n')[0]); }
    await sleep(300);
    const c1 = await inv('crop');
    ok(c1 < c0, 'cosecha metida en la caja', `${c0} -> ${c1}`);
    await snap('caja_vendido');
    const coins0 = await inv('coins');
    await press('button:text-is("Cerrar")', 'cerrar caja');
    await ev(() => window.__apolis.ctx.dayNight.sleep());
    await sleep(500);
    const coins1 = await inv('coins');
    ok(coins1 > coins0, 'monedas al día siguiente', `${coins0} -> ${coins1}`);
    await snap('caja_dia_siguiente');
  });

  // ---------- 7. Gallinas y vacas ----------
  await step('animales', async () => {
    const c = await ev(() => window.T.place('farm_corral'));
    ok(!!c, 'hay corral');
    const n = await ev(() => window.__apolis.game().animals.animals.length);
    ok(n >= 2, 'gallina y vaca en el corral', String(n));
    await ev(() => {
      const a = window.__apolis.game().animals.animals[0];
      const o = window.__apolis.game().animals.origin;
      window.T.tp(a.x + 1, o.y + 0.01, a.z);
    });
    await sleep(500);
    await snap('corral');
    if (await visible('button:text-is("🌾 Dar de comer")')) await press('button:text-is("🌾 Dar de comer")', 'dar de comer');
    else ok(false, 'botón Dar de comer cerca del animal');
    await ev(() => window.__apolis.ctx.dayNight.sleep());
    await sleep(300);
    const drops = await ev(() => window.__apolis.game().animals.drops.map((d) => ({ x: d.x, z: d.z, y: d.baseY })));
    ok(drops.length > 0, 'huevos o leche al día siguiente', String(drops.length));
    for (const d of drops) {
      await ev((p) => window.T.tp(p.x, p.y - 0.8, p.z), d);
      await sleep(150);
    }
    const eggs = await inv('egg'), milk = await inv('milk');
    ok(eggs + milk > 0, 'huevos y leche recogidos', `huevos ${eggs} leche ${milk}`);
    await snap('recogido');
  });

  // ---------- 8. Dragón ----------
  await step('dragon', async () => {
    await ev(() => window.__apolis.ctx.inventory.add('dragon_egg', 1));
    const v = await ev(() => window.T.place('village'));
    await ev((p) => window.T.tpSurface(p.x + 25, p.z - 25), v);
    await sleep(2500);
    await ev(() => window.T.aimPoint(window.__apolis.game().dragon.model.position));
    await sleep(500);
    await snap('dragon_cerca');
    // Desde v0.9.1 se monta tocando el botón 🐉 sin tener que apuntar al dragón.
    const btn = '#btn-dragon';
    for (let i = 0; i < 20 && !(await visible(btn)); i++) await sleep(300);
    if (await visible(btn)) await press(btn, 'Montar', true);
    else ok(false, 'botón Montar visible');
    await sleep(400);
    const mounted = await ev(() => !!window.__apolis.ctx.mount?.active);
    ok(mounted, 'montado en el dragón');
    const y0 = await ev(() => window.__apolis.player.pos.y);
    await ev(() => { window.__apolis.player.pitch = 0.3; });
    // Con el PC cargado el vuelo va a saltos: se espera hasta 6 s a que suba.
    let y1 = y0;
    for (let i = 0; i < 12 && y1 <= y0 + 2; i++) { await sleep(500); y1 = await ev(() => window.__apolis.player.pos.y); }
    ok(y1 > y0 + 2, 'vuela hacia arriba', `${y0.toFixed(1)} -> ${y1.toFixed(1)}`);
    await snap('volando');
    if (await visible('#btn-dragon')) await press('#btn-dragon', 'Aterrizar', true);
    for (let i = 0; i < 20 && (await ev(() => !!window.__apolis.ctx.mount?.active)); i++) await sleep(500);
    ok(!(await ev(() => !!window.__apolis.ctx.mount?.active)), 'aterriza');
    await snap('aterrizado');
  });

  // ---------- 9. Luchas ----------
  const fight = async (want) => {
    for (let tries = 0; tries < 12; tries++) {
      const coins0 = await inv('coins');
      const p = ev(() => window.__apolis.startFight({
        enemyName: 'Rival', enemyColor: '#aa3333', enemyLevel: 1,
        onWin: () => { window.__won = (window.__won || 0) + 1; window.__apolis.ctx.inventory.add('coins', 7); },
      }));
      await sleep(900);
      const kind = await ev(() => document.querySelector('dialog.apolis-energy[open]') ? 'energy' : document.querySelector('dialog[open]') ? 'classic' : 'none');
      if (kind !== want) {
        await ev(() => { const f = window.__apolisFight; const d = document.querySelector('dialog[open]'); if (d) d.querySelectorAll('button').forEach((b) => { if (/Salir/.test(b.textContent)) b.click(); }); void f; });
        await p.catch(() => {});
        await sleep(400);
        continue;
      }
      await snap(`lucha_${want}_inicio`);
      // Espera la cuenta atrás y luego golpea con el rival casi sin vida.
      await sleep(3500);
      await snap(`lucha_${want}_combate`);
      await ev(() => { const f = window.__apolisFight; if (f) f.enemy.health = 1; });
      const keys = want === 'classic' ? ['ArrowRight', 'KeyZ', 'KeyX'] : ['KeyJ', 'Space', 'KeyK'];
      let ended = false;
      let res = null;
      for (let i = 0; i < 80 && !ended; i++) {
        await ev(() => { const f = window.__apolisFight; if (f && f.enemy.health > 1) f.enemy.health = 1; if (f) f.player.health = Math.max(f.player.health, 50); });
        if (want === 'classic') {
          await page.keyboard.down('ArrowRight'); await sleep(120); await page.keyboard.up('ArrowRight');
          await page.keyboard.press('KeyZ');
        } else {
          for (const k of keys) await page.keyboard.press(k);
          // Acercarse volando hacia el rival.
          await page.keyboard.down('KeyD'); await sleep(150); await page.keyboard.up('KeyD');
        }
        await sleep(150);
        // El resultado se lee mientras la lucha existe: al cerrarse, el asa de pruebas desaparece.
        const st = await ev(() => { const f = window.__apolisFight; return { gone: !f, result: f?.result ?? null }; });
        if (st.result) res = st.result;
        ended = st.gone || !!st.result;
      }
      ok(ended, `lucha ${want} termina`);
      await sleep(800);
      await snap(`lucha_${want}_final`);
      res = (await ev(() => window.__apolisFight?.result ?? null)) ?? res;
      const closed = await ev(() => !window.__apolisFight && !document.querySelector('dialog[open]'));
      // Si la lucha ya se cerró sola, el premio dice si se ganó.
      if (closed && !res) res = (await inv('coins')) > coins0 ? 'win' : null;
      ok(res === 'win', `gana la lucha ${want}`, String(res));
      // Botón del final (si la lucha no se ha cerrado ya sola).
      const endBtn = want === 'classic' ? 'dialog[open] .fight-card button' : 'dialog[open] .ef-end button';
      if (!closed) await press(endBtn, `botón final ${want}`);
      await p.catch(() => {});
      await sleep(600);
      ok((await inv('coins')) > coins0, `premio tras lucha ${want}`, `${coins0} -> ${await inv('coins')}`);
      await hudBack(`lucha ${want}`);
      return;
    }
    ok(false, `no salió la lucha ${want}`);
  };
  await step('lucha_clasica', () => fight('classic'));
  await step('lucha_energia', () => fight('energy'));

  // ---------- 10. Capítulos del libro ----------
  const openBook = async (label) => {
    await ev(() => { const v = window.T.place('village'); window.T.tpSurface(v.x, v.z + 4); });
    await sleep(500);
    await press('.chapter-menu-btn', 'libro');
    await sleep(300);
    const btn = page.locator('.chapter-menu button', { hasText: label }).first();
    try {
      if (mobile) await btn.tap({ timeout: 3000 }); else await btn.click({ timeout: 3000 });
    } catch (e) {
      ok(false, `abrir ${label} en el libro`, e.message.split('\n')[0]);
      return false;
    }
    await sleep(1500);
    return true;
  };
  const afterChapter = async (label) => {
    await sleep(800);
    await hudBack(label);
    const m = await mood();
    ok(m !== 'fight' && m !== null, 'música vuelve al mundo', String(m));
    ok(await visible('.chapter-menu-btn'), 'botón del libro vuelve');
  };

  await step('minas', async () => {
    if (!(await openBook('Minas'))) return;
    ok(await visible('.apolis-mines'), 'minas abiertas');
    ok((await mood()) === 'dungeon', 'música de mina', String(await mood()));
    await snap('minas_dentro');
    for (let i = 0; i < 10; i++) {
      await page.keyboard.down('KeyD'); await sleep(200); await page.keyboard.up('KeyD');
      await page.keyboard.press('Space');
    }
    await snap('minas_jugando');
    await press('.mine-exit', 'Salir de la mina');
    await afterChapter('minas');
  });

  const platform = async (label, level) => {
    if (!(await openBook(label))) return;
    ok(await visible('.apolis-platformer'), `${label} abierto`);
    ok((await mood()) === (level ? 'day' : 'fight'), `música de ${label}`, String(await mood()));
    await snap(`${label}_dentro`);
    await page.keyboard.down('ArrowUp'); await sleep(800); await page.keyboard.up('ArrowUp');
    await page.keyboard.press('Space');
    await sleep(500);
    await snap(`${label}_jugando`);
    const coins0 = await inv('coins');
    await ev(() => window.__apolisChapter?.goal());
    await sleep(1500);
    await snap(`${label}_meta`);
    const cont = page.locator('.apolis-platformer button:visible', { hasText: /Seguir|Continuar|Volver|Vale|Genial|Salir/ }).last();
    const labels = await page.$$eval('.apolis-platformer button', (bs) => bs.filter((b) => b.offsetParent).map((b) => b.textContent.trim()));
    console.log('    botones', labels);
    try { if (mobile) await cont.tap({ timeout: 3000 }); else await cont.click({ timeout: 3000 }); } catch (e) { ok(false, 'botón de final', e.message.split('\n')[0]); }
    await sleep(800);
    ok((await inv('coins')) > coins0, `premio de ${label}`, `${coins0} -> ${await inv('coins')}`);
    if (level) ok((await ev(() => JSON.parse(localStorage.getItem('apolis.chapters') || '{}').platform)) >= level, `progreso ${label} guardado`);
    await afterChapter(label);
  };
  await step('saltos1', () => platform('Saltos 1', 1));
  await step('saltos2', () => platform('Saltos 2', 2));
  await step('saltos3', () => platform('Saltos 3', 3));
  await step('carrera', () => platform('Carrera', 0));

  const rpg = async (label, n) => {
    if (!(await openBook(label))) return;
    await snap(`${label}_dentro`);
    ok((await mood()) === 'village', `música de ${label}`, String(await mood()));
    // Pasa los diálogos tocando.
    for (let i = 0; i < 12; i++) {
      const ph = await ev(() => window.__apolisChapter?.phase());
      if (ph !== 'dialog') break;
      await page.keyboard.press('Enter');
      await sleep(250);
    }
    await snap(`${label}_explorar`);
    for (let i = 0; i < 4; i++) { await page.keyboard.down('ArrowRight'); await sleep(300); await page.keyboard.up('ArrowRight'); }
    await ev(() => window.__apolisChapter?.boss());
    await sleep(800);
    await snap(`${label}_jefe`);
    const coins0 = await inv('coins');
    for (let i = 0; i < 40; i++) {
      const ph = await ev(() => window.__apolisChapter?.phase() ?? 'fuera');
      if (ph === 'ending' || ph === 'fuera') break;
      if (ph === 'dialog') { await page.keyboard.press('Enter'); await sleep(300); continue; }
      const atk = page.locator('button:visible', { hasText: /Atacar|Golpe|Espada/ }).first();
      if (await atk.count()) { try { if (mobile) await atk.tap({ timeout: 1500 }); else await atk.click({ timeout: 1500 }); } catch {} }
      await sleep(700);
    }
    await snap(`${label}_final`);
    const end = page.locator('button:visible', { hasText: '¡Volver a la granja!' });
    if (await end.count()) { if (mobile) await end.tap(); else await end.click(); } else ok(false, 'pantalla final de la aventura');
    await sleep(800);
    ok((await inv('coins')) > coins0, `premio de ${label}`);
    ok((await ev(() => JSON.parse(localStorage.getItem('apolis.chapters') || '{}').rpg)) >= n, `progreso ${label} guardado`);
    await afterChapter(label);
  };
  await step('aventura1', () => rpg('Aventura 1', 1));
  await step('aventura2', () => rpg('Aventura 2', 2));

  await step('tesoro', async () => {
    if (!(await openBook('Búsqueda del tesoro'))) return;
    await sleep(800);
    ok(await visible('.hunt-panel'), 'panel de la búsqueda');
    await snap('tesoro_panel');
    if (await visible('.hunt-map-btn')) { await press('.hunt-map-btn', 'mapa'); await sleep(400); await snap('tesoro_mapa'); await press('.hunt-map-btn', 'cerrar mapa'); }
    const t = await ev(() => JSON.parse(localStorage.getItem('apolis.treasureHunt') || 'null'));
    ok(!!t, 'tesoro guardado', JSON.stringify(t));
    if (t) {
      await ev((p) => window.T.tp(p.x + 0.5, p.y + 1, p.z + 2.5), t);
      await sleep(1500);
      await snap('tesoro_cerca');
      const coins0 = await inv('coins');
      await ev((p) => window.T.tp(p.x + 0.5, p.y + 1, p.z + 1.2), t);
      await sleep(1200);
      ok(await visible('.hunt-win'), 'tarjeta de tesoro encontrado');
      await snap('tesoro_ganado');
      if (await visible('.hunt-win button')) await press('.hunt-win button', 'Vale');
      ok((await inv('coins')) > coins0, 'premio del tesoro');
    }
  });

  await step('retos', async () => {
    if (!(await openBook('Retos de construcción'))) return;
    await sleep(500);
    ok(await visible('.build-menu'), 'menú de retos');
    await snap('retos_menu');
    await press('.build-menu button[data-challenge="tower"]', 'reto torre');
    await sleep(500);
    await snap('retos_torre');
    const site = await ev(() => {
      const A = window.__apolis;
      const v = A.ctx.places.get('village');
      const cx = Math.floor(v.x) - 30, cz = Math.floor(v.z) + 30;
      const G = Math.max(A.world.surfaceHeight(cx, cz), 20);
      window.T.flat(cx, cz, G);
      A.ctx.inventory.add(3, 40);
      return { cx, cz, G };
    });
    // Torre de 10 con la ruta real de poner bloque (input.onPlace), como build.cjs.
    const n = await ev(({ cx, cz, G }) => {
      const A = window.__apolis;
      const solid = (x, y, z) => A.world.isSolid(x, y, z);
      const DIRS = [[0, -1, 0, 0, -1.5], [-1, 0, 0, Math.PI / 2, 0], [1, 0, 0, -Math.PI / 2, 0], [0, 0, -1, 0, 0], [0, 0, 1, Math.PI, 0]];
      const place = (x, y, z) => {
        for (const [dx, dy, dz, yaw, pitch] of DIRS) {
          if (!solid(x + dx, y + dy, z + dz)) continue;
          let free = true;
          for (let k = 1; k <= 3; k++) if (solid(x - dx * k, y - dy * k, z - dz * k)) free = false;
          if (!free) continue;
          A.player.pos.set(x + 0.5 - dx * 2.5, y + 0.5 - dy * 2.5 - 1.6, z + 0.5 - dz * 2.5);
          A.player.vel.set(0, 0, 0);
          A.player.yaw = yaw;
          A.player.pitch = pitch;
          A.input.onPlace();
          if (A.world.get(x, y, z) !== 0) return true;
        }
        return false;
      };
      let c = 0;
      for (let i = 0; i < 10; i++) if (place(cx, G + i, cz)) c++;
      window.T.tp(cx + 2.5, G + 0.01, cz + 0.5);
      return c;
    }, site);
    await sleep(1500);
    ok(n >= 10, 'torre construida', String(n));
    ok(await visible('.build-win'), 'tarjeta de reto conseguido');
    await snap('retos_ganado');
    if (await visible('.build-win button')) await press('.build-win button', '¡Genial!');
    ok(((await ev(() => localStorage.getItem('apolis.medals'))) || '').includes('tower'), 'medalla de la torre guardada');
  });

  // ---------- 11. Guardar y recargar ----------
  await step('guardar_recargar', async () => {
    const before = await ev(() => {
      const A = window.__apolis, g = A.game();
      return {
        coins: A.ctx.inventory.count('coins'), seeds: A.ctx.inventory.count('seeds'), egg: A.ctx.inventory.count('egg'),
        pos: [A.player.pos.x, A.player.pos.y, A.player.pos.z].map((n) => Math.round(n)),
        chests: JSON.stringify(g.crafting.chests.serialize()),
        village: JSON.stringify(g.village.serialize()),
        animals: g.animals.animals.length,
        medals: localStorage.getItem('apolis.medals'),
        chapters: localStorage.getItem('apolis.chapters'),
        day: A.ctx.dayNight.day,
      };
    });
    // Guardado: espera a que el autoguardado corra.
    await sleep(500);
    // Como al cambiar de app en el móvil: la pestaña se oculta y se guarda.
    await ev(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(3000);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForSelector('[data-solo]', { timeout: 15000 });
    await sleep(1000);
    await press('[data-solo]', 'Jugar solo');
    await sleep(1000);
    if (await visible('[data-enter]')) await press('[data-enter]', 'Entrar');
    await sleep(3500);
    await installHelpers();
    await closeDaily();
    const after = await ev(() => {
      const A = window.__apolis, g = A.game();
      return {
        coins: A.ctx.inventory.count('coins'), seeds: A.ctx.inventory.count('seeds'), egg: A.ctx.inventory.count('egg'),
        pos: [A.player.pos.x, A.player.pos.y, A.player.pos.z].map((n) => Math.round(n)),
        chests: JSON.stringify(g.crafting.chests.serialize()),
        village: JSON.stringify(g.village.serialize()),
        animals: g.animals.animals.length,
        medals: localStorage.getItem('apolis.medals'),
        chapters: localStorage.getItem('apolis.chapters'),
        day: A.ctx.dayNight.day,
      };
    });
    for (const k of Object.keys(before)) {
      const a = JSON.stringify(before[k]), b = JSON.stringify(after[k]);
      const same = k === 'pos' ? before.pos.every((v, i) => Math.abs(v - after.pos[i]) <= 2) : a === b;
      ok(same, `se conserva ${k}`, same ? '' : `${a.slice(0, 120)} -> ${b.slice(0, 120)}`);
    }
    const farm = opts.farmSite;
    if (farm) {
      const soil = await ev((s) => window.__apolis.world.get(s.cx, s.G - 1, s.cz), farm);
      ok(soil === 9 || soil === 10, 'granja arada se conserva', String(soil));
    }
    const ch = opts.chestSite;
    if (ch) ok((await ev((s) => window.__apolis.world.get(s.cx, s.G, s.cz), ch)) !== 0, 'cofre sigue en el mundo');
    await hudBack('recargar');
  });

  await context.close();
  return { name, log, issues, consoleMsgs };
}

(async () => {
  const server = await startServer(Number(PORT));
  const browser = await launch();
  const results = [];
  try {
  if (ONLY.includes('movil')) results.push(await runPass(browser, 'movil', { mobile: true }));
  if (ONLY.includes('tutorial')) results.push(await runPass(browser, 'tutorial', { mobile: true, tutorial: true, short: true }));
  if (ONLY.includes('escritorio')) results.push(await runPass(browser, 'escritorio', { mobile: false }));
  } finally {
    await browser.close();
    server.kill();
  }
  const lines = [];
  for (const r of results) {
    lines.push(`=== ${r.name}: ${r.issues.length} fallos, ${r.consoleMsgs.length} mensajes de consola`);
    r.issues.forEach((l) => lines.push('  ' + l));
    [...new Set(r.consoleMsgs)].forEach((l) => lines.push('  consola ' + l.slice(0, 300)));
  }
  fs.writeFileSync(path.join(ROOT, 'resumen.txt'), lines.join('\n') + '\n\n' + results.map((r) => r.log.join('\n')).join('\n\n'));
  console.log(lines.join('\n'));
  const fails = results.reduce((n, r) => n + r.issues.length, 0);
  console.log(fails ? `${fails} fallos` : 'Todo bien');
  process.exit(fails ? 1 : 0);
})();
