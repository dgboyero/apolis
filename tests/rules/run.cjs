// Prueba las reglas de Firebase (firestore.rules y database.rules.json) con los emuladores, sin tocar el proyecto real.
// Uso: npm run test:rules
// Necesita Java 11+ en el PATH y firebase-tools: FIREBASE_BIN=ruta al ejecutable firebase (si no, npx firebase-tools).
// APOLIS_EMU_PLUS suma a los puertos de los emuladores (400 por defecto, para no chocar con otros en marcha).
// firebase emulators:exec arranca los emuladores, ejecuta la prueba y los para siempre al acabar.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PLUS = Number(process.env.APOLIS_EMU_PLUS || 400);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apolis-rules-'));
const cfg = {
  firestore: { rules: path.join(ROOT, 'firestore.rules') },
  database: { rules: path.join(ROOT, 'database.rules.json') },
  emulators: {
    auth: { port: 9099 + PLUS },
    firestore: { port: 8085 + PLUS },
    database: { port: 9000 + PLUS },
    hub: { port: 4400 + PLUS },
    logging: { port: 4500 + PLUS },
    ui: { enabled: false },
    singleProjectMode: true,
  },
};
const cfgPath = path.join(dir, 'firebase.json');
fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

// Con shell en Windows los argumentos no se citan solos: la orden de la prueba va entre comillas.
const test = `"node ${path.join(__dirname, 'rules.test.mjs')}"`;
const args = ['emulators:exec', '--only', 'auth,firestore,database', '--project', 'apolis-7147b', '--config', cfgPath, test];
const bin = process.env.FIREBASE_BIN;
const res = bin
  ? spawnSync(bin, args, { stdio: 'inherit', cwd: ROOT, shell: process.platform === 'win32', env: { ...process.env, APOLIS_EMU_PLUS: String(PLUS) } })
  : spawnSync('npx', ['--yes', 'firebase-tools', ...args], { stdio: 'inherit', cwd: ROOT, shell: process.platform === 'win32', env: { ...process.env, APOLIS_EMU_PLUS: String(PLUS) } });
fs.rmSync(dir, { recursive: true, force: true });
process.exit(res.status ?? 1);
