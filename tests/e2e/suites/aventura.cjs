// Aventura (rol por turnos) capítulos 1 y 2 jugada con el dedo: libro de capítulos, cruceta, diálogos y combate.
// El bot lee dónde está (asa __apolisChapter.state con ?debug) pero todo lo hace tocando los botones.
const { sleep } = require('../lib.cjs');

const DIRS = { up: [0, -1, '▲'], down: [0, 1, '▼'], left: [-1, 0, '◀'], right: [1, 0, '▶'] };

// Camino más corto por casillas hasta el jefe (las casillas de los personajes no se pisan).
function nextDir(st) {
  const key = (x, y) => `${x},${y}`;
  const blocked = new Set(st.npcs.map((n) => key(n.x, n.y)));
  const walk = new Set(st.walkable);
  const prev = new Map([[key(st.x, st.y), null]]);
  const queue = [[st.x, st.y]];
  while (queue.length) {
    const [x, y] = queue.shift();
    if (x === st.boss.x && y === st.boss.y) {
      let cur = key(x, y), last = null;
      while (prev.get(cur)) { last = cur; cur = prev.get(cur); }
      const [lx, ly] = (last ?? key(x, y)).split(',').map(Number);
      for (const [d, [dx, dy]] of Object.entries(DIRS)) if (st.x + dx === lx && st.y + dy === ly) return d;
      return null;
    }
    for (const [dx, dy] of Object.values(DIRS)) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (prev.has(k) || blocked.has(k)) continue;
      const isBoss = nx === st.boss.x && ny === st.boss.y;
      if (!isBoss && !walk.has(st.grid[ny]?.[nx])) continue;
      prev.set(k, key(x, y));
      queue.push([nx, ny]);
    }
  }
  return null;
}

async function playChapter(s, chapter, mode) {
  const label = `🗡️ Aventura ${chapter}`;
  await s.tap('.chapter-menu-btn', 'libro de capítulos');
  await sleep(400);
  await s.snap(`a${chapter}_libro`);
  if (!(await s.tap(`.chapter-menu button:text-is("${label}")`, label))) return null;
  await sleep(1500);
  const st0 = await s.ev(() => window.__apolisChapter?.state?.());
  if (!s.ok(!!st0, `empieza ${label}`)) return null;
  await s.snap(`a${chapter}_inicio`);
  const coins0 = await s.inv('coins');
  const t0 = Date.now();
  let battles = 0, steps = 0, lastPhase = '', stuck = 0, lastPos = '';
  let shotBattle = false, shotDialog = false;
  while (Date.now() - t0 < 6 * 60 * 1000) {
    const st = await s.ev(() => window.__apolisChapter?.state?.());
    if (!st) break;
    if (st.phase !== lastPhase && st.phase === 'battle') battles++;
    lastPhase = st.phase;
    if (st.phase === 'ending') break;
    if (st.phase === 'dialog') {
      if (!shotDialog) { await s.snap(`a${chapter}_dialogo`); shotDialog = true; }
      const ok = await s.tap('button:text-matches("^(Siguiente ▶|¡Listo! ✓)$")', 'Siguiente del diálogo');
      if (!ok) break;
      await sleep(250);
      continue;
    }
    if (st.phase === 'battle') {
      if (!st.enemy) { await sleep(300); continue; }
      if (!shotBattle) { await s.snap(`a${chapter}_combate`); shotBattle = true; }
      const has = async (t) => page(s).locator(`button:text-is("${t}")`).first().isVisible().catch(() => false);
      if (!(await has('⚔️ Atacar')) && !(await has('◀ Volver'))) { await sleep(300); continue; }
      if (await has('◀ Volver')) {
        if (await page(s).locator('button:text-matches("^Poción Vida")').first().isVisible().catch(() => false)) {
          await s.tap('button:text-matches("^Poción Vida")', 'Poción de vida');
        } else {
          await s.tap('button:text-is("◀ Volver")', 'Volver');
        }
        await sleep(400);
        continue;
      }
      if (mode === 'lose') {
        // Para perder: solo defenderse contra el jefe (huir no se puede).
        await s.tap(st.enemy.boss ? 'button:text-is("🛡️ Defender")' : 'button:text-is("🏃 Huir")', 'Defender o huir');
      } else {
        const weak = st.heroes.some((h) => h.hp > 0 && h.hp < h.maxHp * 0.35) && st.hpPotions > 0;
        await s.tap(weak ? 'button:text-is("🧪 Objeto")' : 'button:text-is("⚔️ Atacar")', weak ? 'Objeto' : 'Atacar');
      }
      await sleep(400);
      continue;
    }
    // Explorar: un toque en la cruceta hacia el jefe.
    if (st.moving) { await sleep(120); continue; }
    const pos = `${st.x},${st.y}`;
    stuck = pos === lastPos ? stuck + 1 : 0;
    lastPos = pos;
    if (stuck > 25) { s.ok(false, `el héroe no avanza en ${label}`, pos); break; }
    const d = nextDir(st);
    if (!d) { s.ok(false, `sin camino al jefe en ${label}`, pos); break; }
    const c = await s.center(`button:text-is("${DIRS[d][2]}")`);
    if (!c) { s.ok(false, 'no se ve la cruceta'); break; }
    await s.tapAt(c.x, c.y);
    steps++;
    if (steps === 12) await s.snap(`a${chapter}_explorar`);
  }
  const st = await s.ev(() => window.__apolisChapter?.state?.());
  s.ok(st?.phase === 'ending', `${label} llega al final (${mode})`, `${steps} pasos, ${battles} combates, fase ${st?.phase}, ${Math.round((Date.now() - t0) / 1000)} s`);
  await s.snap(`a${chapter}_${mode}_final`);
  if (st?.phase === 'ending') {
    await s.tap('button:text-is("¡Volver a la granja!")', 'Volver a la granja');
    await sleep(1200);
  }
  return { coins: (await s.inv('coins')) - coins0, st };
}

const page = (s) => s.page;

module.exports = async function aventura(s, url) {
  await s.newGame(url);
  s.step = 'aventura1';
  const r1 = await playChapter(s, 1, 'win');
  if (r1) {
    s.ok(r1.coins >= 80, 'premio de monedas de la Aventura 1', `+${r1.coins}`);
    s.ok((await s.inv('magic_staff')) >= 1, 'Bastón Mágico en la mochila');
    await s.worldOk('la Aventura 1');
  }
  s.step = 'aventura2';
  const r2 = await playChapter(s, 2, 'win');
  if (r2) {
    s.ok(r2.coins >= 120, 'premio de monedas de la Aventura 2', `+${r2.coins}`);
    s.ok((await s.inv('ice_crown')) >= 1, 'Corona de Hielo en la mochila');
    await s.worldOk('la Aventura 2');
  }
  s.step = 'aventura_perder';
  const r3 = await playChapter(s, 1, 'lose');
  if (r3) await s.worldOk('perder la Aventura');
  // Salir a mitad con el botón Salir.
  s.step = 'aventura_salir';
  await s.tap('.chapter-menu-btn', 'libro de capítulos');
  await sleep(300);
  await s.tap('.chapter-menu button:text-is("🗡️ Aventura 1")', 'Aventura 1');
  // Con el PC cargado el capítulo tarda en montarse: se espera a que salga Salir.
  for (let i = 0; i < 40 && !(await s.visible('button:text-is("Salir"):visible')); i++) await sleep(250);
  await s.tap('button:text-is("Salir"):visible', 'Salir de la aventura');
  await sleep(800);
  s.ok(!(await s.ev(() => !!window.__apolisChapter)), 'Salir cierra la aventura');
  await s.worldOk('salir de la Aventura');
};
