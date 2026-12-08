// Lucha clásica jugada con el dedo: andar con ▶, puñetazo, patada y estrella hasta ganar, y en otra quedarse quieto y perder.
const { sleep } = require('../lib.cjs');
const { startBossFight } = require('../fight-helpers.cjs');

let lastFeats = null;
const state = (s) => s.ev(() => {
  const f = window.__apolisFight;
  if (!f || !f.player) return null;
  return { px: f.player.x, ex: f.enemy.x, ph: f.player.health, eh: f.enemy.health, charge: f.player.charge, intro: f.intro, result: f.result, feats: { ...f.feats } };
}).then((st) => { if (st) lastFeats = st.feats; return st; });

async function fight(s, mode) {
  const dlg = '.apolis-fight[open]';
  if (!s.ok(await s.visible(dlg), `se abre la lucha clásica (${mode})`)) return null;
  await s.snap(`clasica_${mode}_inicio`);
  const t0 = Date.now();
  let st, shot = false;
  while (Date.now() - t0 < 200000) {
    st = await state(s);
    if (!st || st.result) break;
    if (st.intro > 0 || mode === 'lose') { await sleep(400); continue; }
    if (!shot && st.eh < 60) { await s.snap(`clasica_${mode}_golpes`); shot = true; }
    if (st.ex - st.px > 64) {
      // Mantener ▶ hasta llegar al enemigo.
      const c = await s.center(`${dlg} button[aria-label="Derecha"]`);
      await s.touch('touchStart', [{ x: c.x, y: c.y, id: 2 }]);
      for (let i = 0; i < 20; i++) {
        await sleep(100);
        const now = await state(s);
        if (!now || now.result || now.ex - now.px <= 60) break;
      }
      await s.touch('touchEnd', []);
      continue;
    }
    const sel = st.charge >= 100 ? 'button[aria-label="Estrella especial lista"]' : Math.random() < 0.5 ? 'button[aria-label="Puñetazo"]' : 'button[aria-label="Patada"]';
    const c = await s.center(`${dlg} ${sel}`);
    if (c) await s.tapAt(c.x, c.y);
    await sleep(150);
  }
  st = await state(s);
  s.ok(!!st?.result, `la lucha clásica termina (${mode})`, `${st?.result} vida ${Math.round(st?.ph)} contra ${Math.round(st?.eh)}, ${Math.round((Date.now() - t0) / 1000)} s`);
  await s.snap(`clasica_${mode}_final`);
  const result = st?.result;
  await s.tap(`${dlg} button:text-is("Continuar")`, 'Continuar');
  await sleep(800);
  s.ok(!(await s.visible(dlg)), 'Continuar cierra la lucha');
  return result;
}

module.exports = async function luchaClasica(s, url) {
  await s.newGame(url);
  await s.addInv('coins', 5);
  // Ganar a un Guardián (nivel 2) y al Rey Gruñón (nivel 3): los jefes que hay en todos los mundos.
  for (const level of [2, 3]) {
    s.step = `ganar_nivel${level}`;
    const coins0 = await s.inv('coins');
    if (await startBossFight(s, level, 'classic')) {
      const r = await fight(s, 'win');
      s.ok(r === 'win', `se puede ganar la lucha clásica de nivel ${level} tocando`, r);
      if (r === 'win') s.ok((await s.inv('coins')) >= coins0 + 30 + level * 10, 'premio del jefe en monedas', `${coins0} a ${await s.inv('coins')}`);
      await s.worldOk(`la lucha clásica de nivel ${level}`);
    }
  }
  s.step = 'perder';
  const coins1 = await s.inv('coins');
  if (await startBossFight(s, 2, 'classic')) {
    const r = await fight(s, 'lose');
    s.ok(r === 'lose', 'quieto se pierde la lucha clásica', r);
    if (r === 'lose') s.ok((await s.inv('coins')) === coins1 - 1, 'perder solo cuesta una moneda', `${coins1} a ${await s.inv('coins')}`);
    await s.worldOk('perder la lucha clásica');
  }
  s.step = 'salir';
  if (await startBossFight(s, 2, 'classic')) {
    await s.tap('.apolis-fight[open] button[aria-label="Salir de la lucha"]', 'Salir de la lucha');
    await sleep(600);
    s.ok(!(await s.visible('.apolis-fight[open]')), 'Salir cierra la lucha');
    await s.worldOk('salir de la lucha clásica');
  }

  // Lucha en una dimensión (Fuego): escenario propio y transformación al cargar del todo.
  s.step = 'dimension';
  // Viaje de verdad a la dimensión (como por un portal) y vuelta al final.
  await s.ev((d) => window.__apolis.dimensions.travel(d), 1);
  for (let i = 0; i < 40 && (await s.ev(() => window.__apolis.dimensions.busy)); i++) await sleep(250);
  await sleep(600);
  await s.ev((v) => {
    const real = Math.random;
    Math.random = () => v;
    window.__apolis.startFight({ enemyName: 'Rival de Fuego', enemyColor: '#c86a4a', enemyLevel: 2, onWin: () => {} });
    Math.random = real;
  }, 0.9);
  await sleep(900);
  const arena = await s.ev(() => window.__apolisFight?.arena?.name ?? null);
  s.ok(arena === 'Fuego', 'la lucha clásica usa el escenario de la dimensión', arena);
  lastFeats = null;
  const rd = await fight(s, 'win');
  s.ok(rd === 'win', 'se gana la lucha clásica en la dimensión', rd);
  s.ok((lastFeats?.transforms ?? 0) > 0, 'se transforma al cargar del todo', JSON.stringify(lastFeats));
  await s.ev(() => window.__apolis.dimensions.travel(0));
  for (let i = 0; i < 40 && (await s.ev(() => window.__apolis.dimensions.busy)); i++) await sleep(250);
  await sleep(600);
  await s.worldOk('la lucha en la dimensión');
};
