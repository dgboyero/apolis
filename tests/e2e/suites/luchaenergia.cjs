// Lucha de energía jugada con el dedo: joystick para volar hacia el enemigo y Golpe, Bola y Rayo hasta ganar.
// En otra partida se queda quieto y pierde.
const { sleep } = require('../lib.cjs');
const { startBossFight } = require('../fight-helpers.cjs');

let lastFeats = null;
const state = (s) => s.ev(() => {
  const f = window.__apolisFight;
  if (!f || !f.player || !f.balls) return null;
  return { px: f.player.x, py: f.player.y, ex: f.enemy.x, ey: f.enemy.y, ph: f.player.health, eh: f.enemy.health, energy: f.player.energy, clash: !!f.clash, result: f.result, feats: { ...f.feats } };
}).then((st) => { if (st) lastFeats = st.feats; return st; });

async function fight(s, mode) {
  const dlg = '.apolis-energy[open]';
  if (!s.ok(await s.visible(dlg), `se abre la lucha de energía (${mode})`)) return null;
  await s.snap(`energia_${mode}_inicio`);
  const stick = await s.center(`${dlg} .ef-stick`);
  const btn = async (label) => s.center(`${dlg} .ef-actions button:has-text("${label}")`);
  const golpe = await btn('Golpe');
  const rayo = await btn('Rayo');
  const bola = await btn('Bola');
  s.ok(!!stick && !!golpe && stick.y + stick.h / 2 <= 412 && golpe.y + golpe.h / 2 <= 412, 'joystick y botones dentro de la pantalla');
  const t0 = Date.now();
  let st, shot = false;
  while (Date.now() - t0 < 200000) {
    st = await state(s);
    if (!st || st.result) break;
    if (mode === 'lose') { await sleep(400); continue; }
    if (st.clash) { await s.tapAt(rayo.x, rayo.y); continue; }
    if (!shot && st.eh < 50) { await s.snap(`energia_${mode}_golpes`); shot = true; }
    const dx = st.ex - st.px, dy = st.ey - st.py, d = Math.hypot(dx, dy);
    if (d > 55) {
      // Arrastrar el joystick hacia el enemigo y mantener un momento.
      const r = stick.w * 0.35;
      await s.touch('touchStart', [{ x: stick.x, y: stick.y, id: 3 }]);
      await s.touch('touchMove', [{ x: stick.x + (dx / d) * r, y: stick.y + (dy / d) * r, id: 3 }]);
      await sleep(Math.min(700, d * 3));
      await s.touch('touchEnd', []);
      if (d > 160 && st.energy >= 14) await s.tapAt(bola.x, bola.y);
      continue;
    }
    if (st.energy >= 100) await s.tapAt(rayo.x, rayo.y);
    else await s.tapAt(golpe.x, golpe.y);
    await sleep(120);
  }
  st = await state(s);
  s.ok(!!st?.result, `la lucha de energía termina (${mode})`, `${st?.result} vida ${Math.round(st?.ph)} contra ${Math.round(st?.eh)}, ${Math.round((Date.now() - t0) / 1000)} s`);
  await s.snap(`energia_${mode}_final`);
  const result = st?.result;
  await s.tap(`${dlg} .ef-end button`, 'Continuar');
  await sleep(800);
  s.ok(!(await s.visible(dlg)), 'Continuar cierra la lucha de energía');
  return result;
}

module.exports = async function luchaEnergia(s, url) {
  await s.newGame(url);
  await s.addInv('coins', 5);
  // Ganar a un Guardián (nivel 2) y al Rey Gruñón (nivel 3): los jefes que hay en todos los mundos.
  for (const level of [2, 3]) {
    s.step = `ganar_nivel${level}`;
    const coins0 = await s.inv('coins');
    if (await startBossFight(s, level, 'energy')) {
      const r = await fight(s, 'win');
      s.ok(r === 'win', `se puede ganar la lucha de energía de nivel ${level} tocando`, r);
      if (r === 'win') s.ok((await s.inv('coins')) >= coins0 + 30 + level * 10, 'premio del jefe en monedas', `${coins0} a ${await s.inv('coins')}`);
      await s.worldOk(`la lucha de energía de nivel ${level}`);
    }
  }
  s.step = 'perder';
  const coins1 = await s.inv('coins');
  if (await startBossFight(s, 2, 'energy')) {
    const r = await fight(s, 'lose');
    s.ok(r === 'lose', 'quieto se pierde la lucha de energía', r);
    if (r === 'lose') s.ok((await s.inv('coins')) === coins1 - 1, 'perder solo cuesta una moneda', `${coins1} a ${await s.inv('coins')}`);
    await s.worldOk('perder la lucha de energía');
  }
  s.step = 'salir';
  if (await startBossFight(s, 3, 'energy')) {
    await s.tap('.apolis-energy[open] .ef-hud button', 'Salir de la lucha de energía');
    await sleep(600);
    s.ok(!(await s.visible('.apolis-energy[open]')), 'Salir cierra la lucha de energía');
    await s.worldOk('salir de la lucha de energía');
  }

  // Lucha en una dimensión (Hielo): escenario propio y transformación al cargar del todo.
  s.step = 'dimension';
  // Viaje de verdad a la dimensión (como por un portal) y vuelta al final.
  await s.ev((d) => window.__apolis.dimensions.travel(d), 2);
  for (let i = 0; i < 40 && (await s.ev(() => window.__apolis.dimensions.busy)); i++) await sleep(250);
  await sleep(600);
  await s.ev((v) => {
    const real = Math.random;
    Math.random = () => v;
    window.__apolis.startFight({ enemyName: 'Rival de Hielo', enemyColor: '#c86a4a', enemyLevel: 2, onWin: () => {} });
    Math.random = real;
  }, 0.1);
  await sleep(900);
  const arena = await s.ev(() => window.__apolisFight?.arena?.name ?? null);
  s.ok(arena === 'Hielo', 'la lucha de energía usa el escenario de la dimensión', arena);
  // Mantiene ⚡ Cargar con el dedo hasta llenar la energía: se transforma.
  const charge = await s.center('.apolis-energy[open] .ef-actions button:has-text("Cargar")');
  if (charge) await s.hold(charge.x, charge.y, 2400, 4);
  await sleep(200);
  await s.snap('energia_dimension_transformacion');
  lastFeats = null;
  const rd = await fight(s, 'win');
  s.ok(rd === 'win', 'se gana la lucha de energía en la dimensión', rd);
  s.ok((lastFeats?.transforms ?? 0) > 0, 'se transforma al cargar del todo', JSON.stringify(lastFeats));
  await s.ev(() => window.__apolis.dimensions.travel(0));
  for (let i = 0; i < 40 && (await s.ev(() => window.__apolis.dimensions.busy)); i++) await sleep(250);
  await sleep(600);
  await s.worldOk('la lucha en la dimensión');
};
