import type { MiniApi } from '../Minis';
import type { Medal } from '../stats';
import { MEDAL_EMOJI } from '../stats';
import { button, debugHook, openShell, prize, sleep } from '../common/shell';
import { INGREDIENTS, PRACTICE, RECIPES, type Recipe, type Step } from './recipes';

// Cocina con lo cosechado: se elige una receta con los cultivos de la mochila y se cocina con toques
// (cortar, remover dando vueltas y hornear con barra de tiempo). El plato va a la mochila: se come o se vende.
// Sin ingredientes hay receta de práctica sin premio y se explica qué cultivar.

const CSS = `
.mini2-cocina .ck-menu { position: absolute; inset: 0; display: grid; grid-template-columns: repeat(4, 1fr); grid-auto-rows: 1fr; gap: 8px; padding: 8px; }
.mini2-cocina .ck-rec { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 4px; border-radius: 14px;
  border: 2px solid #fff; background: #2e6b52; color: #fff; font-size: 15px; font-weight: 700; line-height: 1.15; touch-action: manipulation; }
.mini2-cocina .ck-rec.miss { background: #4b5560; }
.mini2-cocina .ck-rec b { font-size: 30px; }
.mini2-cocina .ck-rec small { font-size: 14px; font-weight: 600; }
.mini2-cocina .ck-stage { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 24px; padding: 8px 16px; }
.mini2-cocina .ck-help { position: absolute; left: 0; right: 0; top: 6px; text-align: center; font-size: 18px; font-weight: 700; }
.mini2-cocina .ck-big { font-size: 90px; line-height: 1; }
.mini2-cocina .ck-pot { width: min(200px, 52vh); height: min(200px, 52vh); border-radius: 50%; background: radial-gradient(circle, #f4d03f 0 45%, #7f8c8d 46% 60%, #4a5459 61%);
  display: flex; align-items: center; justify-content: center; font-size: 44px; touch-action: none; }
.mini2-cocina .ck-bar { position: relative; width: min(520px, 62vw); height: 44px; border-radius: 12px; background: linear-gradient(90deg, #f6e3b4, #e8b45a 55%, #6b3a17 100%); border: 3px solid #fff; }
.mini2-cocina .ck-zone { position: absolute; top: 0; bottom: 0; background: rgba(76, 175, 80, .85); }
.mini2-cocina .ck-needle { position: absolute; top: -8px; bottom: -8px; width: 6px; margin-left: -3px; background: #d50000; border-radius: 3px; }
.mini2-cocina .ck-col { display: flex; flex-direction: column; align-items: center; gap: 14px; }
`;

function countOf(api: MiniApi, id: string): number {
  const inv = api.ctx.inventory;
  return inv.count(id) + inv.count(`${id}@2`) + inv.count(`${id}@3`);
}
function take(api: MiniApi, id: string, n: number): void {
  const inv = api.ctx.inventory;
  for (const v of [id, `${id}@2`, `${id}@3`]) {
    while (n > 0 && inv.count(v) > 0 && inv.remove(v, 1)) n--;
  }
}
const missing = (api: MiniApi, r: Recipe): Array<[string, number]> =>
  Object.entries(r.need).filter(([id, n]) => countOf(api, id) < n).map(([id, n]) => [id, n - countOf(api, id)]);

export async function play(api: MiniApi): Promise<void> {
  const shell = openShell('cocina', '🍳 Cocina');
  const css = document.createElement('style');
  css.textContent = CSS;
  shell.root.appendChild(css);
  const stage = document.createElement('div');
  shell.body.appendChild(stage);
  let exited = false;
  const exitWaiters = new Set<() => void>();
  shell.onExit(() => { exited = true; exitWaiters.forEach((fn) => fn()); });

  const dbg = { screen: 'menu', recipe: '', cuts: 0, needCuts: 6, turns: 0, needTurns: 3, needle: 0, zone: [0, 0], stars: [] as number[], pot: { x: 0, y: 0, r: 0 } };
  debugHook({ state: () => ({ ...dbg, stars: [...dbg.stars] }) });

  // Espera a que fn llame a done o a que se pulse la X.
  const until = <T>(fn: (done: (v: T) => void) => void, onExit: T): Promise<T> => new Promise<T>((resolve) => {
    const out = () => resolve(onExit);
    exitWaiters.add(out);
    fn((v) => { exitWaiters.delete(out); resolve(v); });
  });

  const menu = (): Promise<Recipe | null> => until<Recipe | null>((done) => {
    dbg.screen = 'menu';
    shell.info.textContent = 'Elige una receta';
    const grid = document.createElement('div');
    grid.className = 'ck-menu';
    for (const r of [...RECIPES, PRACTICE]) {
      const b = document.createElement('button');
      b.type = 'button';
      const ok = r === PRACTICE || missing(api, r).length === 0;
      b.className = `ck-rec${ok ? '' : ' miss'}`;
      b.dataset.rec = r.id || 'practice';
      const need = Object.entries(r.need).map(([id, n]) => `${INGREDIENTS[id].emoji}${Math.min(countOf(api, id), n)}/${n}`).join(' ');
      b.innerHTML = `<b></b><span></span><small></small>`;
      b.querySelector('b')!.textContent = r.emoji;
      b.querySelector('span')!.textContent = r.name;
      b.querySelector('small')!.textContent = r === PRACTICE ? 'Sin premio' : need;
      b.addEventListener('click', () => done(r));
      grid.appendChild(b);
    }
    stage.replaceChildren(grid);
  }, null);

  // Paso cortar: tocar el cuchillo 6 veces.
  const cut = (r: Recipe): Promise<number> => until<number>((done) => {
    dbg.screen = 'cut'; dbg.cuts = 0;
    const ing = Object.keys(r.need)[0];
    const food = ing ? INGREDIENTS[ing].emoji : '🍞';
    const wrap = document.createElement('div');
    wrap.className = 'ck-stage';
    wrap.innerHTML = '<div class="ck-help">🔪 Corta: toca el cuchillo 6 veces</div>';
    const big = document.createElement('div');
    big.className = 'ck-big';
    big.textContent = food;
    const knife = button('🔪 Cortar', 'ck-cut');
    knife.style.minHeight = '64px';
    wrap.append(big, knife);
    stage.replaceChildren(wrap);
    const t0 = performance.now();
    knife.addEventListener('click', () => {
      dbg.cuts++;
      api.sound('break');
      big.textContent = `${food}${' ▫️'.repeat(Math.min(dbg.cuts, 6))}`;
      big.style.fontSize = '54px';
      shell.info.textContent = `Cortes ${dbg.cuts}/${dbg.needCuts}`;
      if (dbg.cuts >= dbg.needCuts) {
        const s = (performance.now() - t0) / 1000;
        done(s < 5 ? 3 : s < 9 ? 2 : 1);
      }
    });
    shell.info.textContent = `Cortes 0/${dbg.needCuts}`;
  }, 0);

  // Paso remover: dar 3 vueltas con el dedo dentro de la olla.
  const stir = (): Promise<number> => until<number>((done) => {
    dbg.screen = 'stir'; dbg.turns = 0;
    const wrap = document.createElement('div');
    wrap.className = 'ck-stage';
    wrap.innerHTML = '<div class="ck-help">🥄 Remueve: da 3 vueltas con el dedo en la olla</div>';
    const pot = document.createElement('div');
    pot.className = 'ck-pot';
    pot.textContent = '🥄';
    wrap.appendChild(pot);
    stage.replaceChildren(wrap);
    const r0 = pot.getBoundingClientRect();
    dbg.pot = { x: r0.x + r0.width / 2, y: r0.y + r0.height / 2, r: r0.width / 2 };
    let prev: number | null = null, total = 0;
    const t0 = performance.now();
    const ang = (e: PointerEvent): number => {
      const r = pot.getBoundingClientRect();
      return Math.atan2(e.clientY - (r.y + r.height / 2), e.clientX - (r.x + r.width / 2));
    };
    pot.addEventListener('pointerdown', (e) => { prev = ang(e); pot.setPointerCapture?.(e.pointerId); });
    pot.addEventListener('pointermove', (e) => {
      if (prev === null) return;
      const a = ang(e);
      let d = a - prev;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      prev = a;
      total += Math.abs(d);
      pot.style.transform = `rotate(${total}rad)`;
      const turns = Math.floor(total / (Math.PI * 2));
      if (turns !== dbg.turns) { dbg.turns = turns; api.sound('splash'); }
      shell.info.textContent = `Vueltas ${Math.min(dbg.turns, 3)}/3`;
      if (dbg.turns >= dbg.needTurns) {
        prev = null;
        const s = (performance.now() - t0) / 1000;
        done(s < 6 ? 3 : s < 11 ? 2 : 1);
      }
    });
    const up = () => { prev = null; };
    pot.addEventListener('pointerup', up);
    pot.addEventListener('pointercancel', up);
    shell.info.textContent = 'Vueltas 0/3';
  }, 0);

  // Paso hornear: la aguja avanza y hay que sacar el plato en la zona verde. 0 si se quema o sale crudo.
  const bake = (): Promise<number> => until<number>((done) => {
    dbg.screen = 'bake'; dbg.needle = 0;
    const z0 = 55 + Math.round(Math.random() * 15);
    dbg.zone = [z0, z0 + 15];
    const wrap = document.createElement('div');
    wrap.className = 'ck-stage';
    wrap.innerHTML = '<div class="ck-help">🔥 Hornea: pulsa ¡Sacar! cuando la aguja esté en verde</div>';
    const col = document.createElement('div');
    col.className = 'ck-col';
    const bar = document.createElement('div');
    bar.className = 'ck-bar';
    const zone = document.createElement('div');
    zone.className = 'ck-zone';
    zone.style.left = `${z0}%`;
    zone.style.width = '15%';
    const needle = document.createElement('div');
    needle.className = 'ck-needle';
    bar.append(zone, needle);
    const takeBtn = button('🧤 ¡Sacar!', 'ck-take');
    takeBtn.style.minHeight = '60px';
    col.append(bar, takeBtn);
    wrap.appendChild(col);
    stage.replaceChildren(wrap);
    let raf = 0, last = performance.now(), over = false;
    const end = (v: number) => { if (over) return; over = true; cancelAnimationFrame(raf); done(v); };
    const tick = (now: number) => {
      dbg.needle = Math.min(100, dbg.needle + ((now - last) / 1000) * 22);
      last = now;
      needle.style.left = `${dbg.needle}%`;
      shell.info.textContent = dbg.needle < dbg.zone[0] - 10 ? 'Se está haciendo…' : dbg.needle <= dbg.zone[1] ? '¡Casi listo!' : '¡Huele a quemado!';
      if (dbg.needle >= 100) { end(0); return; }
      if (!exited) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    exitWaiters.add(() => cancelAnimationFrame(raf));
    takeBtn.addEventListener('click', () => {
      const n = dbg.needle;
      const [a, b] = dbg.zone;
      end(n >= a && n <= b ? 3 : n >= a - 8 && n <= b + 8 ? 2 : 0);
    });
  }, 0);

  const STEPS: Record<Step, (r: Recipe) => Promise<number>> = { cut, stir: () => stir(), bake: () => bake() };

  try {
    while (!exited) {
      const r = await menu();
      if (!r || exited) break;
      dbg.recipe = r.id || 'practice';
      const lack = missing(api, r);
      if (lack.length) {
        dbg.screen = 'missing';
        stage.replaceChildren();
        const list = lack.map(([id, n]) => `${n} ${INGREDIENTS[id].emoji} ${INGREDIENTS[id].name}`).join(', ');
        const seeds = lack.map(([id]) => INGREDIENTS[id].seeds).join(' y ');
        const a = await shell.card(`Te falta para ${r.name}`, [`Necesitas: ${list}.`, `Planta ${seeds} en el huerto (la tienda las vende), riega cada día y cosecha.`, 'Mientras, puedes hacer la receta de práctica.'],
          [{ id: 'practice', label: '🍞 Practicar' }, { id: 'menu', label: 'Volver', alt: true }]);
        if (a === 'exit') break;
        if (a !== 'practice') continue;
        dbg.recipe = 'practice';
      }
      const recipe = lack.length ? PRACTICE : r;
      dbg.stars = [];
      let burned = false;
      for (const st of recipe.steps) {
        const v = await STEPS[st](recipe);
        if (exited) break;
        if (v === 0) { burned = true; break; }
        dbg.stars.push(v);
        api.sound('pickup');
        await sleep(300);
      }
      if (exited) break;
      stage.replaceChildren();
      dbg.screen = 'result';
      shell.info.textContent = '';
      const isPractice = recipe === PRACTICE;
      if (burned) {
        const a = await shell.card('¡Uy! No ha salido bien', ['El plato se ha quemado o ha salido crudo.', isPractice ? 'Era de práctica: prueba otra vez.' : 'No has gastado los ingredientes. ¡Inténtalo de nuevo!'], [{ id: 'menu', label: 'Otra receta' }, { id: 'out', label: 'Salir', alt: true }]);
        if (a !== 'menu') break;
        continue;
      }
      const sum = dbg.stars.reduce((a, b) => a + b, 0), avg = sum / dbg.stars.length;
      const starTxt = '⭐'.repeat(Math.round(avg));
      if (isPractice) {
        const a = await shell.card('¡Tostada de práctica lista!', [`${starTxt} Ya sabes cocinar.`, 'Para un plato de verdad cultiva zanahorias y tomates y vuelve con ellos.'], [{ id: 'menu', label: 'Otra receta' }, { id: 'out', label: 'Salir', alt: true }]);
        if (a !== 'menu') break;
        continue;
      }
      for (const [id, n] of Object.entries(recipe.need)) take(api, id, n);
      api.give(recipe.id, 1);
      const medal: Medal = avg >= 3 ? 'gold' : avg >= 2 ? 'silver' : 'bronze';
      const lines = [`${starTxt} Está en tu mochila.`, `Cómelo para recuperar ${recipe.hearts} ❤️ o véndelo en la caja de venta por ${recipe.price} monedas.`, ...prize(api, 'cocina', medal, medal === 'gold' ? 5 : 2)];
      if (medal === 'gold' && api.unlock('hat_star')) lines.push('Premio nuevo: ⭐ Gorro de estrella');
      api.stats.data.cocina = ((api.stats.data.cocina as number) || 0) + 1;
      api.saveStats();
      api.family('chapter');
      const a = await shell.card(`¡${recipe.name}!`, lines, [{ id: 'eat', label: `😋 Comer (+${recipe.hearts} ❤️)` }, { id: 'menu', label: 'Guardar' }, { id: 'out', label: 'Salir', alt: true }], `${recipe.emoji}${MEDAL_EMOJI[medal]}`);
      if (a === 'eat') {
        if (api.ctx.inventory.remove(recipe.id, 1)) api.ctx.health.heal(recipe.hearts);
        api.say(`¡Qué rico! +${recipe.hearts} ❤️`);
        continue;
      }
      if (a !== 'menu') break;
    }
  } finally {
    shell.close();
  }
}
