// Bot de las Minas: busca la roca de la escalera, va con el joystick, la golpea con el botón ⛏ y baja con 🪜.
// Lee el mapa para decidir, pero todo lo hace tocando los mandos de la pantalla.
const dedos = require('./dedos.cjs');
const { sleep } = require('../lib.cjs');

const W = 24;
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// Camino por celdas: se puede pasar por rocas (se rompen), no por paredes ni agua.
function path(tiles, from, to) {
  const prev = new Map([[from, -1]]);
  const q = [from];
  while (q.length) {
    const c = q.shift();
    if (c === to) break;
    for (const [dx, dy] of DIRS) {
      const n = c + dx + dy * W;
      if (prev.has(n) || n < 0 || n >= tiles.length) continue;
      const t = tiles[n];
      if (t === 'wall' || t === 'water') continue;
      prev.set(n, c);
      q.push(n);
    }
  }
  if (!prev.has(to)) return null;
  const out = [];
  for (let c = to; c !== -1; c = prev.get(c)) out.unshift(c);
  return out;
}

async function playMines(s, { floors = 1, mode = 'win', maxSeconds = 240 } = {}) {
  const f = dedos(s);
  const stick = await s.center('.apolis-mines .mine-stick');
  const hit = await s.center('.apolis-mines .mine-hit');
  s.ok(!!stick && !!hit && stick.y < 412 && hit.y < 412 && hit.x < 915, 'joystick y ⛏ dentro de la pantalla');
  const st = () => s.ev(() => window.__apolisMines?.state?.() ?? null);
  const push = (dx, dy, k = 1) => f.move(1, stick.x + dx * 34 * k, stick.y + dy * 34 * k);
  const t0 = Date.now();
  let strikes = 0;
  let moved = false;
  const p0 = await st();
  const startDepth = p0.depth;
  while (Date.now() - t0 < maxSeconds * 1000) {
    const g = await st();
    if (!g || g.finished) break;
    if (process.env.BOT_TRACE) console.log(`piso${g.depth} e${g.energy} p${g.x.toFixed(1)},${g.y.toFixed(1)} bichos ${g.creatures.map((c) => Math.hypot(c.x - g.x, c.y - g.y).toFixed(1)).join(' ')} golpes ${strikes}`);
    if (mode === 'win' && g.depth >= startDepth + floors) break;
    if (mode === 'lose') {
      // Quieto en medio de la cueva hasta que los bichos le dejan sin energía.
      if (f.isDown(1)) await f.up(1);
      await sleep(200);
      continue;
    }
    const tiles = g.tiles.split(',');
    const here = Math.floor(g.y) * W + Math.floor(g.x);
    if (g.stairsOpen && here === g.stairs) {
      if (f.isDown(1)) await f.up(1);
      await sleep(150);
      if (await s.visible('.apolis-mines .mine-down')) {
        await s.tap('.apolis-mines .mine-down', '🪜 Bajar');
        await sleep(500);
      }
      continue;
    }
    const route = path(tiles, here, g.stairs);
    if (!route) { s.ok(false, 'hay camino a la escalera'); break; }
    const next = route[1] ?? here;
    const nx = (next % W) + 0.5, ny = Math.floor(next / W) + 0.5;
    if (tiles[next] === 'rock') {
      // Centrarse en la celda, mirar a la roca y golpear.
      const cx = (here % W) + 0.5, cy = Math.floor(here / W) + 0.5;
      const ox = cx - g.x, oy = cy - g.y;
      if (Math.hypot(ox, oy) > 0.12) {
        const l = Math.hypot(ox, oy);
        await push(ox / l, oy / l, Math.min(1, l * 3));
        await sleep(30);
        continue;
      }
      const dx = Math.sign(nx - cx), dy = Math.sign(ny - cy);
      await push(dx, dy, 1);
      await sleep(40);
      await f.up(1);
      await s.tapAt(hit.x, hit.y);
      strikes++;
      await sleep(180);
      continue;
    }
    const vx = nx - g.x, vy = ny - g.y;
    const l = Math.hypot(vx, vy);
    await push(vx / l, vy / l, 1);
    moved = true;
    await sleep(25);
  }
  await f.upAll();
  return { start: p0, end: await st(), strikes, moved };
}

module.exports = { playMines };
