import { defineConfig, type Plugin } from 'vite';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Service worker para jugar sin red tras la primera visita: guarda en caché todos los
// ficheros del build (también los capítulos que se cargan bajo demanda).
function serviceWorker(): Plugin {
  return {
    name: 'apolis-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = new Set<string>(['./', './index.html']);
      for (const name of Object.keys(bundle)) if (!name.endsWith('.map')) files.add('./' + name);
      for (const name of readdirSync('public')) if (statSync(join('public', name)).isFile()) files.add('./' + name);
      const version = Date.now().toString(36);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: SW_SOURCE.replace('__VERSION__', version).replace('__FILES__', JSON.stringify([...files])),
      });
    },
  };
}

const SW_SOURCE = `// Generado en el build (vite.config.ts).
const CACHE = 'apolis-__VERSION__';
const FILES = __FILES__;
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('apolis-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // Página: primero la red (para tener la última versión), sin red la guardada.
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); }
      return res;
    }).catch(() => caches.match('./index.html', { ignoreSearch: true, ignoreVary: true })));
    return;
  }
  // Ficheros con nombre único: primero la caché.
  e.respondWith(caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  })));
});
`;

// base relativa: funciona igual en GitHub Pages (/apolis/) que en local o dentro de una APK.
export default defineConfig({
  base: './',
  server: { port: 5173 },
  plugins: [serviceWorker()],
  build: {
    // Three.js aparte: cambia poco, así cada versión nueva del juego no obliga a bajarlo otra vez.
    chunkSizeWarningLimit: 1000,
    rollupOptions: { output: { manualChunks: (id) => (id.includes('node_modules/three/') ? 'three' : undefined) } },
  },
});
