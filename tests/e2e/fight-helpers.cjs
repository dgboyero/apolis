// Ayudas para las luchas: llevar al jugador junto a un jefe del mundo y tocar «¡Luchar!».
// El tipo de lucha sale al azar en el juego: aquí se fija durante el toque para probar cada una.
const { sleep } = require('./lib.cjs');

// Jefes del mundo (posición y nivel). Se lee del juego para saber a dónde ir.
async function bosses(s) {
  return s.ev(() => (window.__apolis.game().bosses?.bosses ?? []).map((b) => ({
    index: b.index, level: b.level, name: b.name, defeated: b.defeated, x: b.pos.x, y: b.pos.y, z: b.pos.z,
  })));
}

// Va junto al jefe del nivel pedido, espera el botón y lo toca. kind: 'classic' o 'energy'.
async function startBossFight(s, level, kind) {
  const list = (await bosses(s)).filter((b) => !b.defeated);
  const boss = list.find((b) => b.level === level) ?? list[0];
  if (!s.ok(!!boss, `hay un jefe para luchar (nivel ${level})`)) return null;
  // De día: de noche el jefe dragón ronda cerca y el botón ¡Luchar! puede ser el suyo (lucha clásica).
  await s.ev(() => { const dn = window.__apolis.ctx.dayNight; for (let i = 0; i < 4000 && dn?.isNight; i++) dn.update(1); });
  // Se coloca a 3 bloques del jefe, en un hueco con aire. Desde v0.9 el mundo carga por zonas: si la zona
  // aún no estaba cargada se vuelve a colocar cuando ya hay bloques.
  for (let attempt = 0; attempt < 4 && !(await s.visible('#btn-fight')); attempt++) {
    await s.ev((b) => {
      const A = window.__apolis;
      const x = Math.floor(b.x) + 3, z = Math.floor(b.z);
      let y = Math.floor(b.y);
      while (y < 120 && (A.world.isSolid(x, y, z) || A.world.isSolid(x, y + 1, z))) y++;
      A.player.pos.set(x + 0.5, y + 0.01, z + 0.5);
      A.player.vel.set(0, 0, 0);
    }, boss);
    for (let i = 0; i < 20 && !(await s.visible('#btn-fight')); i++) await sleep(250);
  }
  await s.snap(`luchar_${kind}_boton`);
  // Fija el azar solo durante este toque: >= 0,5 lucha clásica, < 0,5 de energía.
  await s.ev((v) => {
    const real = Math.random;
    addEventListener('pointerdown', () => {
      Math.random = () => v;
      setTimeout(() => { Math.random = real; }, 0);
    }, { capture: true, once: true });
  }, kind === 'classic' ? 0.9 : 0.1);
  if (!(await s.tap('#btn-fight', '¡Luchar!'))) return null;
  await sleep(800);
  return boss;
}

module.exports = { bosses, startBossFight };
