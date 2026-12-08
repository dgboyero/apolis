import type { MiniApi } from '../Minis';
import type { Medal } from '../stats';
import { MEDAL_EMOJI } from '../stats';
import { debugHook, fitCanvas, openShell, prize, record, sleep } from '../common/shell';

// Tiro con arco a dianas: se apunta arrastrando el dedo, mientras el dedo está puesto la barra de fuerza
// sube y baja y al soltar sale la flecha. El viento se ve en la bandera y empuja la flecha.
// Tres rondas de tres flechas: diana cerca, diana lejos con viento y diana que se mueve.

interface RoundDef { title: string; text: string; dist: number; wind: number; move: number }
const ROUNDS: RoundDef[] = [
  { title: 'Ronda 1: diana cerca', text: 'Arrastra el dedo para apuntar. Suelta cuando la fuerza esté en la zona verde.', dist: 0, wind: 0, move: 0 },
  { title: 'Ronda 2: diana lejos', text: 'Mira la bandera: el viento empuja la flecha. Apunta un poco al otro lado.', dist: 1, wind: 1, move: 0 },
  { title: 'Ronda 3: diana que se mueve', text: 'La diana va y viene. Apunta a donde va a estar.', dist: 1, wind: 0.6, move: 1 },
];
const ARROWS = 3;
const FLIGHT = 0.5; // segundos que tarda la flecha
const CYCLE = 1.3; // segundos de 0 a 100 en la barra de fuerza

export async function play(api: MiniApi): Promise<void> {
  const shell = openShell('arco', '🏹 Tiro con arco');
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
  shell.body.appendChild(canvas);
  const g = canvas.getContext('2d')!;
  let exited = false;
  shell.onExit(() => { exited = true; });

  let W = 800, H = 300;
  let round = 0, arrow = 0, points = 0, roundPoints = 0;
  let phase: 'card' | 'aim' | 'draw' | 'flying' = 'card';
  let aim = { x: 400, y: 150 };
  let power = 0, drawT = 0, ideal = 70, wind = 0, t = 0;
  let flyT = 0, impact = { x: 0, y: 0 };
  let last = 0;
  let hits: Array<{ x: number; y: number }> = []; // relativas al centro de la diana
  let shotDone: (() => void) | null = null;

  const def = (): RoundDef => ROUNDS[Math.min(round, ROUNDS.length - 1)];
  const tgtR = (): number => H * (def().dist ? 0.13 : 0.17);
  const target = (dt = 0): { x: number; y: number; r: number } => {
    const d = def();
    const tt = t + dt;
    const x = W * 0.45 + (d.move ? Math.sin(tt * 1.1) * W * 0.22 : 0);
    return { x, y: H * (d.dist ? 0.38 : 0.45), r: tgtR() };
  };
  const windPx = (): number => wind * H * 0.06;
  const dropPx = (p: number): number => ((ideal - p) / 100) * H * 0.6;

  debugHook({
    state: () => ({ round, arrow, phase, points, roundPoints, last, aim: { ...aim }, power, ideal, wind, windPx: windPx(), W, H, target: target(), done: round >= ROUNDS.length }),
    targetAt: (dt: number) => target(dt),
  });

  // Dedo: abajo empieza a tensar, arrastrar mueve la mira, soltar dispara.
  let finger: { id: number; x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (phase !== 'aim' || finger) return;
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
    phase = 'draw';
    drawT = 0;
    power = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!finger || e.pointerId !== finger.id) return;
    aim.x = Math.max(0, Math.min(W, aim.x + (e.clientX - finger.x)));
    aim.y = Math.max(0, Math.min(H, aim.y + (e.clientY - finger.y)));
    finger.x = e.clientX;
    finger.y = e.clientY;
  });
  const release = (e: PointerEvent): void => {
    if (!finger || e.pointerId !== finger.id) return;
    finger = null;
    if (phase !== 'draw') return;
    if (drawT < 0.12) { phase = 'aim'; power = 0; return; }
    phase = 'flying';
    flyT = 0;
    impact = { x: aim.x + windPx(), y: aim.y + dropPx(power) };
    api.sound('jump');
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  const score = (): void => {
    const tg = target();
    const d = Math.hypot(impact.x - tg.x, impact.y - tg.y) / tg.r;
    last = d < 0.2 ? 10 : d < 0.4 ? 8 : d < 0.6 ? 6 : d < 0.8 ? 4 : d < 1 ? 2 : 0;
    points += last;
    roundPoints += last;
    if (last > 0) hits.push({ x: (impact.x - tg.x) / tg.r, y: (impact.y - tg.y) / tg.r });
    api.sound(last >= 8 ? 'coin' : last > 0 ? 'place' : 'splash');
  };

  const draw = (): void => {
    const f = fitCanvas(canvas);
    W = f.w; H = f.h;
    g.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, H * 0.6);
    sky.addColorStop(0, '#7ec8f2'); sky.addColorStop(1, '#cfeefe');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = '#8bc34a';
    g.beginPath(); g.moveTo(0, H * 0.55); g.quadraticCurveTo(W * 0.3, H * 0.45, W * 0.6, H * 0.55); g.quadraticCurveTo(W * 0.85, H * 0.6, W, H * 0.52); g.lineTo(W, H); g.lineTo(0, H); g.fill();
    g.fillStyle = '#6aa83a'; g.fillRect(0, H * 0.62, W, H * 0.38);
    // Diana con soporte.
    const tg = target();
    g.strokeStyle = '#7a4b25'; g.lineWidth = Math.max(3, tg.r * 0.12);
    g.beginPath(); g.moveTo(tg.x - tg.r * 0.6, tg.y + tg.r * 2); g.lineTo(tg.x, tg.y); g.lineTo(tg.x + tg.r * 0.6, tg.y + tg.r * 2); g.stroke();
    const rings = ['#ffffff', '#222222', '#2f80ed', '#e74c3c', '#ffd23f'];
    rings.forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(tg.x, tg.y, tg.r * (1 - i * 0.2), 0, Math.PI * 2); g.fill(); });
    g.strokeStyle = '#555'; g.lineWidth = 1; g.beginPath(); g.arc(tg.x, tg.y, tg.r, 0, Math.PI * 2); g.stroke();
    for (const h of hits) {
      g.fillStyle = '#5b3a1e'; g.beginPath(); g.arc(tg.x + h.x * tg.r, tg.y + h.y * tg.r, 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e74c3c'; g.fillRect(tg.x + h.x * tg.r - 1, tg.y + h.y * tg.r - 9, 3, 7);
    }
    // Bandera del viento.
    const fx = 70, fy = 28;
    g.strokeStyle = '#555'; g.lineWidth = 3; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, fy + 44); g.stroke();
    const wv = wind;
    g.fillStyle = '#ff7043';
    const flap = Math.sin(t * 8) * 3;
    const len = 10 + Math.abs(wv) * 30;
    g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + Math.sign(wv || 0.001) * len, fy + 7 + flap * (Math.abs(wv) < 0.1 ? 3 : 1)); g.lineTo(fx, fy + 16); g.fill();
    g.fillStyle = '#1d2733'; g.font = 'bold 15px system-ui'; g.textAlign = 'left';
    g.fillText(Math.abs(wv) < 0.05 ? 'Sin viento' : `Viento ${wv < 0 ? '⬅' : '➡'} ${Math.round(Math.abs(wv) * 3)}`, 14, fy + 64);
    // Barra de fuerza a la derecha con la zona verde.
    const bx = W - 46, by = H * 0.12, bh = H * 0.62, bw = 26;
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(bx - 4, by - 4, bw + 8, bh + 8);
    g.fillStyle = '#ddd'; g.fillRect(bx, by, bw, bh);
    g.fillStyle = '#4caf50'; g.fillRect(bx, by + bh * (1 - (ideal + 7) / 100), bw, bh * 0.14);
    g.fillStyle = '#ff9800'; g.fillRect(bx + 4, by + bh * (1 - power / 100), bw - 8, bh * (power / 100));
    g.fillStyle = '#1d2733'; g.font = 'bold 13px system-ui'; g.textAlign = 'center'; g.fillText('Fuerza', bx + bw / 2, by + bh + 18);
    // Arco abajo.
    const ax0 = W * 0.5, ay0 = H - 8;
    const pull = phase === 'draw' ? power / 100 : 0;
    g.strokeStyle = '#8d5524'; g.lineWidth = 6;
    g.beginPath(); g.arc(ax0, ay0 + 30, 70, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    g.strokeStyle = '#eee'; g.lineWidth = 1.5;
    const lx = ax0 + 70 * Math.cos(Math.PI * 1.15), ly = ay0 + 30 + 70 * Math.sin(Math.PI * 1.15);
    const rx = ax0 + 70 * Math.cos(Math.PI * 1.85);
    g.beginPath(); g.moveTo(lx, ly); g.lineTo(ax0, ly + 12 + pull * 22); g.lineTo(rx, ly); g.stroke();
    // Flecha en vuelo.
    if (phase === 'flying') {
      const k = flyT / FLIGHT;
      const x = ax0 + (impact.x - ax0) * k, y = ay0 + (impact.y - ay0) * k - Math.sin(k * Math.PI) * 30;
      const dx = impact.x - ax0, dy = impact.y - ay0, n = Math.hypot(dx, dy) || 1, L = 26 * (1 - k * 0.6);
      g.strokeStyle = '#5b3a1e'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x - (dx / n) * L, y - (dy / n) * L); g.stroke();
    }
    // Mira.
    if (phase === 'aim' || phase === 'draw') {
      g.strokeStyle = '#d50000'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(aim.x, aim.y, 12, 0, Math.PI * 2); g.moveTo(aim.x - 20, aim.y); g.lineTo(aim.x + 20, aim.y); g.moveTo(aim.x, aim.y - 20); g.lineTo(aim.x, aim.y + 20); g.stroke();
    }
    shell.info.textContent = `Ronda ${Math.min(round + 1, 3)}/3  ·  Flecha ${Math.min(arrow + 1, ARROWS)}/${ARROWS}  ·  ${points} puntos`;
  };

  let raf = 0;
  let prevNow = performance.now();
  const loop = (now: number): void => {
    const dt = Math.min(0.05, (now - prevNow) / 1000);
    prevNow = now;
    t += dt;
    if (phase === 'draw') {
      drawT += dt;
      const c = (drawT / CYCLE) % 2;
      power = (c < 1 ? c : 2 - c) * 100;
    }
    if (phase === 'flying') {
      flyT += dt;
      if (flyT >= FLIGHT) {
        score();
        phase = 'card';
        shotDone?.();
      }
    }
    draw();
    if (!shell.closed) raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  try {
    outer: for (;;) {
      round = 0; points = 0;
      for (; round < ROUNDS.length; round++) {
        hits = [];
        roundPoints = 0;
        const go = await shell.card(def().title, [def().text], [{ id: 'go', label: '¡A tirar!' }]);
        if (go === 'exit' || exited) break outer;
        for (arrow = 0; arrow < ARROWS; arrow++) {
          wind = def().wind ? (Math.random() < 0.5 ? -1 : 1) * def().wind * (0.5 + Math.random() * 0.5) : 0;
          ideal = 55 + Math.round(Math.random() * 25);
          aim = { x: W * 0.5, y: H * 0.5 };
          power = 0;
          phase = 'aim';
          await new Promise<void>((resolve) => { shotDone = resolve; shell.onExit(resolve); });
          shotDone = null;
          if (exited) break outer;
          shell.info.textContent = last ? `¡${last} puntos!` : '¡Fuera!';
          await sleep(700);
        }
      }
      round = ROUNDS.length;
      const medal: Medal | null = points >= 60 ? 'gold' : points >= 40 ? 'silver' : points >= 20 ? 'bronze' : null;
      const best = record(api, 'arco', points);
      let lines: string[];
      if (medal) {
        lines = [`${points} puntos de 90${best ? ' (¡récord!)' : ''}`, ...prize(api, 'arco', medal, Math.round(points / 3))];
        if (medal === 'gold' && api.unlock('hat_crown')) lines.push('Premio nuevo: 👑 Corona');
        api.family('chapter');
      } else {
        lines = [`${points} puntos de 90. Necesitas 20 para la medalla de bronce.`, 'Consejo: suelta el dedo cuando la barra esté en la zona verde.'];
        api.saveStats();
      }
      const again = await shell.card(medal ? '¡Buen tiro!' : '¡Casi!', lines, [{ id: 'again', label: 'Otra vez' }, { id: 'out', label: 'Salir', alt: true }], medal ? MEDAL_EMOJI[medal] : '');
      if (again !== 'again') break;
    }
  } finally {
    cancelAnimationFrame(raf);
    shell.close();
  }
}
