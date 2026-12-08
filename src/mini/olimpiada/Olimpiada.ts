import type { MiniApi } from '../Minis';
import { MEDAL_EMOJI, type Medal } from '../stats';
import { debugHook } from '../../game/debugHook';
import { Stage, menuButton, block } from './stage';
import { CUP_FLAG, EVENTS, MEDAL_NAME, grant, recordText, schoolTitle, statKey, type EventId, type GameEnv, type Outcome } from './prizes';

// Olimpiada del cole a pantalla completa: menú de pruebas, medallero y las tres pruebas.
// Se carga solo al jugarla (import dinámico desde src/mini/catalog.ts).
type Next = EventId | 'menu' | 'medallero' | 'exit';

const isEvent = (s: string | undefined): s is EventId => EVENTS.some((e) => e.id === s);

export async function play(api: MiniApi, arg?: string): Promise<void> {
  const stage = new Stage();
  let screen = 'menu';
  let state: (() => Record<string, unknown>) | null = null;
  debugHook('__apolisOlimpiada', { screen: () => screen, state: () => state?.() ?? null });
  const env: GameEnv = { api, stage, debug: (fn) => { state = fn; } };
  let last = performance.now();
  api.renderer.setAnimationLoop((time) => {
    const dt = Math.min(0.05, Math.max(0, (time - last) / 1000));
    last = time;
    if (!document.hidden) stage.frame(dt, time / 1000);
  });
  try {
    let next: Next = isEvent(arg) ? arg : 'menu';
    while (next !== 'exit') {
      screen = next;
      if (next === 'menu') next = await menu(api, stage);
      else if (next === 'medallero') next = await medallero(api, stage);
      else {
        const id: EventId = next;
        const out = await runEvent(env, id);
        if (!out) { next = 'menu'; continue; }
        screen = 'resultado';
        next = await result(api, stage, id, out);
      }
    }
  } finally {
    debugHook('__apolisOlimpiada', null);
    api.renderer.setAnimationLoop(null);
    stage.destroy();
  }
}

async function runEvent(env: GameEnv, id: EventId): Promise<Outcome | null> {
  env.stage.hideCard();
  if (id === 'natacion') return (await import('./Swim')).playSwim(env);
  if (id === 'judo') return (await import('./Judo')).playJudo(env);
  return (await import('./Basket')).playBasket(env);
}

// Fondo del menú: podio de bloques y banderines de colores (sin escudos ni logotipos).
function drawPodium(stage: Stage, t: number): void {
  const g = stage.g, W = stage.w, H = stage.h;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#5fb6ff');
  sky.addColorStop(1, '#bfe6ff');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const colors = ['#e53935', '#ffd23f', '#43a047', '#1e88e5', '#8e24aa'];
  for (let i = 0; i * 28 < W; i++) {
    g.fillStyle = colors[i % colors.length];
    const y = 6 + Math.sin(t * 2 + i) * 2;
    g.beginPath();
    g.moveTo(i * 28, y);
    g.lineTo(i * 28 + 24, y);
    g.lineTo(i * 28 + 12, y + 18);
    g.fill();
  }
  block(g, 0, H - 40, W, 40, '#5cb85c');
}

function menu(api: MiniApi, stage: Stage): Promise<Next> {
  return new Promise((done) => {
    stage.clearControls();
    stage.setChips([]);
    stage.setTick((_dt, now) => drawPodium(stage, now));
    const card = stage.showCard(`🏅 ${schoolTitle(api)}`, ['Elige una prueba. ¡Gana medallas, monedas y la copa para tu casa!']);
    const row = document.createElement('div');
    row.className = 'ol-row';
    for (const e of EVENTS) {
      const medal = api.stats.medals[statKey(e.id)];
      const rec = recordText(api, e.id);
      const b = menuButton('', 'ol-pick', () => done(e.id));
      b.dataset.ol = e.id;
      b.innerHTML = `<span class="ol-emoji">${e.emoji}</span>${e.name}<small>${medal ? MEDAL_EMOJI[medal] + ' ' : ''}${rec ? 'Récord ' + rec : e.hint}</small>`;
      row.appendChild(b);
    }
    card.appendChild(row);
    const bottom = document.createElement('div');
    bottom.className = 'ol-row';
    const tally = menuButton('🏆 Medallero', 'ol-go', () => done('medallero'));
    tally.dataset.ol = 'medallero';
    const exit = menuButton('🚪 Salir', '', () => done('exit'));
    exit.dataset.ol = 'salir';
    bottom.append(tally, exit);
    card.appendChild(bottom);
    stage.onExit = () => done('exit');
  });
}

function medallero(api: MiniApi, stage: Stage): Promise<Next> {
  return new Promise((done) => {
    stage.clearControls();
    const count: Record<Medal, number> = { gold: 0, silver: 0, bronze: 0 };
    for (const e of EVENTS) {
      const m = api.stats.medals[statKey(e.id)];
      if (m) count[m]++;
    }
    const card = stage.showCard(`🏆 Medallero · ${schoolTitle(api)}`);
    const table = document.createElement('table');
    for (const e of EVENTS) {
      const m = api.stats.medals[statKey(e.id)];
      const tr = document.createElement('tr');
      const cells = [`${e.emoji} ${e.name}`, m ? `${MEDAL_EMOJI[m]} ${MEDAL_NAME[m]}` : 'Sin medalla', recordText(api, e.id) ? `Récord: ${recordText(api, e.id)}` : 'Sin récord'];
      for (const c of cells) {
        const td = document.createElement('td');
        td.textContent = c;
        tr.appendChild(td);
      }
      table.appendChild(tr);
    }
    card.appendChild(table);
    const p = document.createElement('p');
    p.dataset.ol = 'copa';
    p.textContent = `${MEDAL_EMOJI.gold} ${count.gold}  ${MEDAL_EMOJI.silver} ${count.silver}  ${MEDAL_EMOJI.bronze} ${count.bronze}   ` +
      (api.stats.flags[CUP_FLAG] ? '🏆 ¡Copa ganada! Está en Diversión, Muebles' : '🏆 La copa: una medalla en cada prueba');
    card.appendChild(p);
    const row = document.createElement('div');
    row.className = 'ol-row';
    const back = menuButton('⬅️ Volver', 'ol-go', () => done('menu'));
    back.dataset.ol = 'volver';
    row.appendChild(back);
    card.appendChild(row);
    stage.onExit = () => done('menu');
  });
}

function result(api: MiniApi, stage: Stage, id: EventId, out: Outcome): Promise<Next> {
  const lines = grant(api, id, out);
  return new Promise((done) => {
    stage.clearControls();
    stage.setChips([]);
    stage.setTick((_dt, now) => drawPodium(stage, now));
    const card = stage.showCard(out.title);
    card.dataset.ol = 'resultado';
    const big = document.createElement('div');
    big.className = 'ol-medal';
    big.textContent = out.medal ? MEDAL_EMOJI[out.medal] : '💪';
    card.insertBefore(big, card.firstChild);
    for (const l of [...out.lines, ...lines]) {
      const p = document.createElement('p');
      p.textContent = l;
      card.appendChild(p);
    }
    const row = document.createElement('div');
    row.className = 'ol-row';
    const again = menuButton('🔁 Otra vez', 'ol-go', () => done(id));
    again.dataset.ol = 'otra';
    const menuB = menuButton('📋 Pruebas', '', () => done('menu'));
    menuB.dataset.ol = 'pruebas';
    const exit = menuButton('🚪 Salir', '', () => done('exit'));
    exit.dataset.ol = 'salir';
    row.append(again, menuB, exit);
    card.appendChild(row);
    // Un momento sin responder: el dedo que seguía nadando o tirando no pulsa Salir sin querer.
    for (const b of [again, menuB, exit]) b.disabled = true;
    setTimeout(() => { for (const b of [again, menuB, exit]) b.disabled = false; }, 900);
    stage.onExit = () => done('menu');
  });
}
