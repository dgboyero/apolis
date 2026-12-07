import { defineConfig } from 'vite';

// base relativa: funciona igual en GitHub Pages (/apolis/) que en local o dentro de una APK.
export default defineConfig({
  base: './',
  server: { port: 5173 },
});
