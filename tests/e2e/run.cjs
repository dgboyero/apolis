// Pruebas jugadas de Apolis en móvil (915x412 táctil). Uso: npm run test:e2e [-- nombre1,nombre2]
// Cada prueba es un fichero tests/e2e/suites/<nombre>.cjs que exporta async (s, url) => {}.
// Compila antes (npm run build). Levanta vite preview en el puerto APOLIS_PORT (4177 por defecto).
// Capturas e informe en tests/e2e/shots/<prueba>/ (o en APOLIS_SHOTS).
const fs = require('fs');
const path = require('path');
const { launch, startServer, mobileSession } = require('./lib.cjs');

const DIR = path.join(__dirname, 'suites');
const SUITES = Object.fromEntries(fs.readdirSync(DIR).filter((f) => f.endsWith('.cjs')).sort()
  .map((f) => [f.replace(/\.cjs$/, ''), path.join(DIR, f)]));

(async () => {
  const only = (process.argv[2] || Object.keys(SUITES).join(',')).split(',');
  const port = Number(process.env.APOLIS_PORT || 4177);
  const server = await startServer(port);
  const browser = await launch();
  const url = `http://127.0.0.1:${port}/?debug`;
  const all = [];
  try {
    for (const name of only) {
      if (!SUITES[name]) { console.log(`No existe la prueba ${name}. Hay: ${Object.keys(SUITES).join(', ')}`); continue; }
      console.log(`== ${name}`);
      const s = await mobileSession(browser, name, port);
      try {
        await require(SUITES[name])(s, url);
      } catch (e) {
        s.ok(false, 'excepción', String(e.message).split('\n')[0]);
        await s.snap('excepcion');
      }
      all.push(...(await s.finish()));
    }
  } finally {
    await browser.close();
    server.kill();
  }
  console.log(`\n${all.length ? all.length + ' fallos' : 'Todo bien'}`);
  for (const f of all) console.log(f);
  process.exit(all.length ? 1 : 0);
})();
