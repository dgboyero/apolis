import type { MiniApi } from '../Minis';
import type { Medal } from '../stats';
import { MEDAL_EMOJI } from '../stats';
import { debugHook, openShell, prize, record, shuffle, sleep } from '../common/shell';

// Memoria de cartas: parejas con dibujos del juego (bloques, animales y cultivos), tres tamaños,
// contador de intentos con medalla y modo por turnos para dos jugadores en el mismo móvil.

const FACES = ['🧱', '⛏️', '🐮', '🐷', '🐔', '🐑', '🥕', '🌽', '🍓', '🎃', '🌻', '💎', '🍄', '🐟', '🐝', '🌳'];
const SIZES: Record<string, number> = { s6: 6, s8: 8, s12: 12 };

const CSS = `
.mini2-memoria .mm-grid { position: absolute; inset: 0; display: grid; justify-content: center; align-content: center; gap: 6px; padding: 6px; }
.mini2-memoria .mm-card { border-radius: 12px; border: 3px solid #fff; background: #3d5a80; color: #fff; padding: 0; line-height: 1;
  display: flex; align-items: center; justify-content: center; touch-action: manipulation; transition: transform .15s; }
.mini2-memoria .mm-card.open { background: #f7f1e3; transform: scale(1.03); }
.mini2-memoria .mm-card.done { background: #c8f0c0; border-color: #4caf50; }
.mini2-memoria .mm-card.p2.done { background: #ffd9b3; border-color: #e67e22; }
`;

export async function play(api: MiniApi): Promise<void> {
  const shell = openShell('memoria', '🃏 Memoria');
  const css = document.createElement('style');
  css.textContent = CSS;
  shell.root.appendChild(css);
  const grid = document.createElement('div');
  grid.className = 'mm-grid';
  shell.body.appendChild(grid);
  let exited = false;
  shell.onExit(() => { exited = true; });

  let faces: string[] = [];
  let matched: number[] = []; // 0 sin pareja, 1 o 2 jugador que la encontró
  let open: number[] = [];
  let attempts = 0, maxAttempts = 0, turn = 1, done = false, locked = false;
  let mode: 'solo' | 'duo' = 'solo';
  const scores = [0, 0];
  let cards: HTMLButtonElement[] = [];

  debugHook({ state: () => ({ faces, matched: [...matched], open: [...open], attempts, maxAttempts, done, mode, turn, scores: [...scores], locked }) });

  const info = (): void => {
    const pairs = faces.length / 2, found = matched.filter(Boolean).length / 2;
    shell.info.textContent = mode === 'solo'
      ? `Parejas ${found}/${pairs}  ·  Intentos ${attempts}/${maxAttempts}`
      : `Turno: ${turn === 1 ? '🔵 Jugador 1' : '🟠 Jugador 2'}  ·  🔵 ${scores[0]}  🟠 ${scores[1]}`;
  };

  const layout = (): void => {
    const n = faces.length;
    const r = shell.body.getBoundingClientRect();
    let best = { cols: 4, size: 0 };
    for (let cols = 2; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const size = Math.min((r.width - 12 - (cols - 1) * 6) / cols, (r.height - 12 - (rows - 1) * 6) / rows);
      if (size > best.size) best = { cols, size };
    }
    const size = Math.floor(Math.min(best.size, 110));
    grid.style.gridTemplateColumns = `repeat(${best.cols}, ${size}px)`;
    grid.style.gridAutoRows = `${size}px`;
    for (const c of cards) c.style.fontSize = `${Math.round(size * 0.55)}px`;
  };
  addEventListener('resize', layout);

  const paint = (i: number): void => {
    const c = cards[i];
    const show = matched[i] > 0 || open.includes(i);
    c.textContent = show ? faces[i] : '❓';
    c.classList.toggle('open', open.includes(i));
    c.classList.toggle('done', matched[i] > 0);
    c.classList.toggle('p2', matched[i] === 2);
    c.setAttribute('aria-label', show ? faces[i] : 'Carta tapada');
  };

  let finish: (() => void) | null = null;
  const flip = async (i: number): Promise<void> => {
    if (locked || done || matched[i] || open.includes(i)) return;
    open.push(i);
    api.sound('place');
    paint(i);
    if (open.length < 2) return;
    attempts++;
    const [a, b] = open;
    if (faces[a] === faces[b]) {
      matched[a] = matched[b] = mode === 'duo' ? turn : 1;
      if (mode === 'duo') scores[turn - 1]++;
      open = [];
      api.sound('pickup');
      paint(a); paint(b);
    } else {
      locked = true;
      info();
      await sleep(850);
      open = [];
      paint(a); paint(b);
      locked = false;
      if (mode === 'duo') turn = turn === 1 ? 2 : 1;
    }
    info();
    if (matched.every(Boolean) || (mode === 'solo' && attempts >= maxAttempts)) {
      done = true;
      finish?.();
    }
  };

  try {
    for (;;) {
      grid.replaceChildren();
      const m = await shell.card('Memoria de cartas', ['Da la vuelta a dos cartas. Si son iguales, ¡pareja!'], [{ id: 'solo', label: '🙂 Solo' }, { id: 'duo', label: '👫 Dos jugadores' }]);
      if (m === 'exit' || exited) break;
      mode = m === 'duo' ? 'duo' : 'solo';
      const z = await shell.card('¿Cuántas cartas?', [mode === 'duo' ? 'Por turnos en este móvil. Si aciertas, repites.' : 'Cuantos menos intentos, mejor medalla.'], [{ id: 's6', label: '12 cartas' }, { id: 's8', label: '16 cartas' }, { id: 's12', label: '24 cartas' }]);
      if (z === 'exit' || exited) break;
      const pairs = SIZES[z] ?? 6;
      faces = shuffle([...shuffle([...FACES]).slice(0, pairs).flatMap((f) => [f, f])]);
      matched = faces.map(() => 0);
      open = [];
      attempts = 0;
      maxAttempts = pairs * 3;
      turn = 1;
      scores[0] = scores[1] = 0;
      done = false;
      locked = false;
      cards = faces.map((_, i) => {
        const c = document.createElement('button');
        c.type = 'button';
        c.className = 'mm-card';
        c.dataset.i = String(i);
        c.addEventListener('click', () => void flip(i));
        return c;
      });
      grid.replaceChildren(...cards);
      cards.forEach((_, i) => paint(i));
      layout();
      info();
      await new Promise<void>((resolve) => { finish = resolve; shell.onExit(resolve); });
      finish = null;
      if (exited) break;
      await sleep(500);
      let title: string, lines: string[], icon = '';
      if (mode === 'duo') {
        title = scores[0] === scores[1] ? '¡Empate!' : `¡Gana ${scores[0] > scores[1] ? '🔵 Jugador 1' : '🟠 Jugador 2'}!`;
        lines = [`🔵 ${scores[0]} parejas  ·  🟠 ${scores[1]} parejas`, ...prize(api, 'memoria', null, 4)];
      } else if (matched.every(Boolean)) {
        const medal: Medal = attempts <= pairs * 1.6 ? 'gold' : attempts <= pairs * 2.2 ? 'silver' : 'bronze';
        const best = record(api, `memoria.${pairs}`, attempts, true);
        title = '¡Todas las parejas!';
        icon = MEDAL_EMOJI[medal];
        lines = [`${attempts} intentos${best ? ' (¡récord!)' : ''}`, ...prize(api, 'memoria', medal, pairs + (medal === 'gold' ? 10 : medal === 'silver' ? 6 : 3))];
        if (medal === 'gold' && pairs >= 12 && api.unlock('furn_lamp_star')) lines.push('Mueble nuevo: 🌟 Lámpara estrella');
      } else {
        title = 'Se acabaron los intentos';
        lines = [`Encontraste ${matched.filter(Boolean).length / 2} de ${pairs} parejas. ¡Prueba otra vez!`];
        prize(api, 'memoria', null, 0);
      }
      const again = await shell.card(title, lines, [{ id: 'again', label: 'Otra vez' }, { id: 'out', label: 'Salir', alt: true }], icon);
      if (again !== 'again') break;
    }
  } finally {
    removeEventListener('resize', layout);
    shell.close();
  }
}
