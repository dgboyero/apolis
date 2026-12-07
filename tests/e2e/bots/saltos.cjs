// Bot de Saltos y Carrera: lee dónde está el jugador y juega con dos dedos sobre los mandos de la pantalla
// (joystick a la izquierda, botón Saltar a la derecha). Nunca mueve al jugador por código.
const dedos = require('./dedos.cjs');
const { sleep } = require('../lib.cjs');

const STICK = 1, JUMP = 2;

async function center(s, sel) {
  const c = await s.center(sel);
  if (!c) throw new Error(`no veo ${sel}`);
  return c;
}

// Juega hasta ganar ('win') o hasta perder todas las vidas tirándose al vacío ('lose').
// En la carrera ('quit') juega un poco y sale con la X.
async function playCourse(s, mode, maxSeconds = 240) {
  const f = dedos(s);
  const stick = await center(s, '.apolis-platformer .ap-stick');
  const jump = await center(s, '.apolis-platformer .ap-jump');
  s.ok(stick.x > 0 && stick.y < 412 && jump.x < 915 && jump.y < 412, 'joystick y Saltar dentro de la pantalla',
    `stick ${Math.round(stick.x)},${Math.round(stick.y)} saltar ${Math.round(jump.x)},${Math.round(jump.y)}`);
  const st = () => s.ev(() => window.__apolisChapter?.state?.() ?? null);
  let last = -1;
  let jumpUntil = 0;
  let jumpedAt = -10;
  let doubleDone = false;
  let falls = 0;
  let prevY = 0;
  const t0 = Date.now();
  let moved = false;
  let bestLen = Infinity, bestAt = 0, tgtKey = -99;
  const startState = await st();
  while (Date.now() - t0 < maxSeconds * 1000) {
    const g = await st();
    if (!g) break;
    if (g.outcome) break;
    if (g.y < prevY - 6 && g.y > -2) falls++;
    prevY = g.y;
    if (g.grounded >= 0) { last = g.grounded; doubleDone = false; }
    // Lanzado por un muelle: el muelle cuenta como pisado y se va a por la siguiente.
    const spring = g.route.findIndex((p) => p.kind === 'spring' && Math.abs(g.x - p.x) < 1 && Math.abs(g.z - p.z) < 1);
    if (spring >= 0 && g.vy > 9) last = spring;
    if (process.env.BOT_TRACE) console.log(`t${g.elapsed.toFixed(2)} p${g.x.toFixed(2)},${g.y.toFixed(2)},${g.z.toFixed(2)} vy${g.vy.toFixed(1)} gr${g.grounded} last${last} j${g.jumpsUsed} L${g.lives}`);
    const cur = g.route[Math.max(0, last)];
    const tgt = g.route[Math.min(g.route.length - 1, Math.max(0, last) + 1)];
    let ax, az;
    if (mode === 'lose') {
      // Se tira por el borde de la derecha una y otra vez.
      ax = g.x - 20; az = g.z + 0.3;
    } else if (tgt.kind === 'goal') {
      ax = tgt.x; az = tgt.z + tgt.d / 2 - 0.95;
    } else {
      // Al centro de la siguiente plataforma (con vallas encima, apuntar al borde dejaría al bot sobre la valla).
      ax = tgt.x; az = tgt.z;
    }
    // Dirección deseada en el mundo y su conversión al joystick según hacia dónde mira la cámara.
    let vx = ax - g.x, vz = az - g.z;
    const len = Math.hypot(vx, vz);
    if (len < 0.15) { vx = 0; vz = 0; } else { vx /= len; vz /= len; }
    const slow = len < 0.6 ? len / 0.6 : 1;
    const c = Math.cos(g.yaw), sn = Math.sin(g.yaw);
    const ix = (-c * vx + sn * vz) * slow, iz = (sn * vx + c * vz) * slow;
    await f.move(STICK, stick.x + ix * 44, stick.y - iz * 44);
    if (!moved && len > 0.2) moved = true;

    // Saltar: al llegar al borde de la plataforma, si hay una valla delante o si el siguiente está más alto.
    const now = g.elapsed;
    if (mode !== 'lose' && g.grounded >= 0 && now - jumpedAt > 0.25) {
      const here = g.route[g.grounded];
      const edge = here.z + here.d / 2;
      const nearEdge = g.grounded === last && tgt !== here && g.z > edge - 1.1 && here.kind !== 'spring';
      const wallAhead = g.walls.some((w) => Math.abs(g.x - w.x) < w.w / 2 + 0.4 && w.z - w.d / 2 - g.z > 0 && w.z - w.d / 2 - g.z < 0.9 && w.y > g.y + 0.05);
      if (nearEdge || wallAhead) {
        await f.down(JUMP, jump.x, jump.y);
        jumpUntil = now + 0.28;
        jumpedAt = now;
      }
    }
    // Atascado (contra un escalón, en una plataforma de estrella o empujado por un bicho): saltar hacia el objetivo.
    if (mode !== 'lose') {
      if (len < bestLen - 0.3) { bestLen = len; bestAt = now; }
      if (now - bestAt > 0.8 && Math.abs(g.vy) < 0.01 && now - jumpedAt > 0.4) {
        await f.down(JUMP, jump.x, jump.y);
        jumpUntil = now + 0.28;
        jumpedAt = now;
        bestAt = now;
        bestLen = len;
      }
      if (tgtKey !== last) { tgtKey = last; bestLen = len; bestAt = now; }
    }
    // Se ha caído por el borde sin saltar: aún queda el salto en el aire.
    if (mode !== 'lose' && g.grounded < 0 && g.jumpsUsed === 0 && g.vy < 0 && !f.isDown(JUMP)) {
      await f.down(JUMP, jump.x, jump.y);
      jumpUntil = now + 0.25;
      jumpedAt = now;
      doubleDone = true;
    }
    // Doble salto si se queda corto.
    if (mode !== 'lose' && g.grounded < 0 && !doubleDone && g.jumpsUsed === 1 && g.vy < 0 && g.y < tgt.y + 0.4 && g.z < tgt.z - tgt.d / 2 + 0.2 && now - jumpedAt > 0.3) {
      if (f.isDown(JUMP)) await f.up(JUMP);
      await f.down(JUMP, jump.x, jump.y);
      jumpUntil = now + 0.25;
      doubleDone = true;
    }
    if (f.isDown(JUMP) && now > jumpUntil) await f.up(JUMP);
    if (mode === 'quit' && g.clock > 3) break;
    await sleep(15);
  }
  await f.upAll();
  const end = await st();
  return { end, startState, moved, falls, last };
}

module.exports = { playCourse };
