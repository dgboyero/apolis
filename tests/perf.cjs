// Medida de rendimiento en móvil simulado (headless): arranque en frío con red 4G lenta y CPU x4,
// entrada al mundo, fps y tiempo de script por frame en el mundo, y memoria al entrar y salir de
// portales y minijuegos. Uso: npm run build && node tests/perf.cjs [rondas] (puerto APOLIS_PORT, 4291).
// Red: la equivalente de DevTools al «Slow 4G» de Lighthouse (562,5 ms de latencia, 1,47 Mbps de bajada).
// Ojo: el PC dibuja por software (SwiftShader), así que los fps absolutos no son los del móvil. Lo que
// vale para comparar es el tiempo de script por frame y la tendencia antes y después.
const fs = require('fs');
const path = require('path');
const { launch, startServer, sleep } = require('./e2e/lib.cjs');

const ROOT = path.resolve(__dirname, '..');
const port = Number(process.env.APOLIS_PORT || 4291);
const rounds = Number(process.argv[2] || 2);
const NET = { offline: false, latency: 562.5, downloadThroughput: (1474.56 * 1024) / 8, uploadThroughput: (675 * 1024) / 8 };
const CPU = Number(process.env.APOLIS_CPU || 4);

function distReport() {
  const dir = path.join(ROOT, 'dist/assets');
  const files = fs.readdirSync(dir).map((f) => ({ f, b: fs.statSync(path.join(dir, f)).size }));
  const html = fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8');
  const entry = [...html.matchAll(/assets\/([^"]+\.js)/g)].map((m) => m[1]);
  const sw = fs.readFileSync(path.join(ROOT, 'dist/sw.js'), 'utf8');
  const list = JSON.parse(sw.match(/const FILES = (\[.*?\]);/)[1]);
  let pre = 0;
  for (const f of list) { const p = path.join(ROOT, 'dist', f.replace(/^\.\//, '')); if (fs.existsSync(p) && fs.statSync(p).isFile()) pre += fs.statSync(p).size; }
  const js = files.filter((x) => x.f.endsWith('.js'));
  return {
    entradaKB: Math.round(js.filter((x) => entry.includes(x.f)).reduce((a, x) => a + x.b, 0) / 1024),
    totalJsKB: Math.round(js.reduce((a, x) => a + x.b, 0) / 1024),
    trozos: js.length,
    precargaSwKB: Math.round(pre / 1024),
    mayores: js.sort((a, b) => b.b - a.b).slice(0, 6).map((x) => `${x.f} ${Math.round(x.b / 1024)}KB`),
  };
}

async function coldStart(browser) {
  const context = await browser.newContext({
    viewport: { width: 780, height: 360 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', NET);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  let bytes = 0;
  cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Sin tutorial ni regalo: lo que se mide es el arranque.
  await page.addInitScript(() => {
    localStorage.setItem('apolis.tutorial', 'hecho');
    localStorage.setItem('apolis.playerName', 'Prueba');
    const d = new Date();
    localStorage.setItem('apolis.daily', JSON.stringify({ last: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, streak: 1 }));
  });
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/?debug`, { waitUntil: 'commit' });
  await page.locator('[data-solo]').filter({ visible: true }).first().waitFor({ timeout: 60000 });
  const tStart = (Date.now() - t0) / 1000;
  const bytesStart = bytes;
  // Interactivo de verdad: el hilo principal responde (una tarea de 0 ms vuelve en menos de 50 ms).
  for (let i = 0; i < 100; i++) {
    const lag = await page.evaluate(() => new Promise((r) => { const a = performance.now(); setTimeout(() => r(performance.now() - a), 0); }));
    if (lag < 50) break;
    await sleep(100);
  }
  const tInteractive = (Date.now() - t0) / 1000;
  const box = await page.locator('[data-solo]').filter({ visible: true }).first().boundingBox();
  const t1 = Date.now();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
  await sleep(60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  for (let i = 0; i < 400; i++) {
    if (await page.locator('[data-enter]').filter({ visible: true }).count()) {
      const b = await page.locator('[data-enter]').filter({ visible: true }).first().boundingBox();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    const ok = await page.evaluate(() => !!window.__apolis?.game() && document.getElementById('start').hidden).catch(() => false);
    if (ok) break;
    await sleep(100);
  }
  const tWorld = (Date.now() - t1) / 1000;
  return { context, page, cdp, tStart, tInteractive, tWorld, kbStart: Math.round(bytesStart / 1024), errors };
}

async function fps(page, cdp, seconds) {
  const before = await cdp.send('Performance.getMetrics');
  const res = await page.evaluate((ms) => new Promise((resolve) => {
    const times = [];
    let last = performance.now();
    const t0 = last;
    const tick = () => {
      const now = performance.now();
      times.push(now - last);
      last = now;
      if (now - t0 < ms) requestAnimationFrame(tick);
      else {
        const s = [...times].sort((a, b) => a - b);
        const r = window.__apolis.renderer.info;
        resolve({ frames: times.length, fps: times.length / ((now - t0) / 1000), p95: s[Math.floor(s.length * 0.95)], calls: r.render.calls, tris: r.render.triangles });
      }
    };
    requestAnimationFrame(tick);
  }), seconds * 1000);
  const after = await cdp.send('Performance.getMetrics');
  const m = (list, k) => list.metrics.find((x) => x.name === k)?.value ?? 0;
  res.scriptMsFrame = ((m(after, 'ScriptDuration') - m(before, 'ScriptDuration')) * 1000) / res.frames;
  res.taskMsFrame = ((m(after, 'TaskDuration') - m(before, 'TaskDuration')) * 1000) / res.frames;
  return res;
}

async function memory(page, cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  await sleep(300);
  const heap = await cdp.send('Runtime.getHeapUsage');
  const info = await page.evaluate(() => {
    const m = window.__apolis.renderer.info.memory;
    let objs = 0;
    window.__apolis.ctx.scene?.traverse?.(() => objs++);
    return { geo: m.geometries, tex: m.textures, objs };
  });
  const listeners = await cdp.send('Runtime.evaluate', { expression: '[window, document, document.body].reduce((n, t) => n + Object.values(getEventListeners(t)).reduce((a, l) => a + l.length, 0), 0)', includeCommandLineAPI: true, returnByValue: true });
  return { heapMB: +(heap.usedSize / 1048576).toFixed(1), ...info, listeners: listeners.result.value };
}

(async () => {
  const server = await startServer(port);
  const browser = await launch();
  const out = { dist: distReport(), rondas: [] };
  console.log(JSON.stringify(out.dist, null, 1));
  try {
    for (let r = 0; r < rounds; r++) {
      const s = await coldStart(browser);
      const row = { tStart: s.tStart, tInteractive: s.tInteractive, tWorld: s.tWorld, kbStart: s.kbStart };
      // En el mundo: red normal, CPU x4, 6 s de calentamiento y 10 s de medida.
      await s.cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      await s.cdp.send('Performance.enable');
      await sleep(6000);
      row.mundo = await fps(s.page, s.cdp, 10);
      if (r === 0) {
        await s.cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        row.mem0 = await memory(s.page, s.cdp);
        // Entrar y salir de minijuegos y portales varias veces: lo que crezca sin volver es fuga.
        for (let i = 0; i < 3; i++) {
          for (const [kind, exit] of [['mines', '.apolis-mines .mine-exit'], ['platform', '.apolis-platformer .ap-exit'], ['rpg', 'button:text-is("Salir")']]) {
            await s.page.evaluate((k) => { void window.__apolis.playChapter({ kind: k, level: 1 }); }, kind).catch(() => {});
            await sleep(3000);
            const inside = await memory(s.page, s.cdp);
            row.dentro = { ...(row.dentro || {}), [kind]: inside.geo };
            await s.page.locator(exit).filter({ visible: true }).first().click({ timeout: 5000 }).catch(() => {});
            let back = false;
            for (let k = 0; k < 30 && !back; k++) {
              await sleep(300);
              back = await s.page.evaluate(() => getComputedStyle(document.getElementById('hud')).visibility === 'visible' && !document.querySelector('dialog[open]'));
              if (!back) await s.page.locator('dialog[open] button').filter({ visible: true }).last().click({ timeout: 300 }).catch(() => {});
            }
            row.vuelta = { ...(row.vuelta || {}), [kind]: back };
            await sleep(800);
          }
          for (const dim of [1, 2, 0]) {
            await s.page.evaluate((d) => window.__apolis.dimensions.travel(d), dim).catch(() => {});
            await sleep(3000);
          }
          row['mem' + (i + 1)] = await memory(s.page, s.cdp);
        }
        await s.page.screenshot({ path: path.join(__dirname, '..', 'node_modules/.cache/perf-final.png') }).catch(() => {});
      }
      row.errores = s.errors.slice(0, 3);
      await s.context.close();
      out.rondas.push(row);
      console.log(JSON.stringify(row));
    }
  } finally {
    await browser.close();
    server.kill();
  }
  const med = (k) => { const v = out.rondas.map((x) => x[k]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
  console.log(`RESUMEN inicio ${med('tStart')} s, interactivo ${med('tInteractive')} s, al mundo ${med('tWorld')} s, entrada ${out.dist.entradaKB} KB, precarga SW ${out.dist.precargaSwKB} KB`);
  if (process.env.APOLIS_PERF_OUT) fs.writeFileSync(process.env.APOLIS_PERF_OUT, JSON.stringify(out, null, 1));
})();
