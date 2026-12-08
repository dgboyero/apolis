import type { MiniApi } from '../Minis';
import type { Medal } from '../stats';
import { button, debugHook, fitCanvas, openShell, prize, record, sleep } from '../common/shell';

// Carrera de vagonetas en la mina: tres vías, cambios a izquierda y derecha, saltar y agacharse,
// gemas por el camino y meta con tiempo y medalla. Lienzo 2D con perspectiva sencilla.

type Kind = 'rock' | 'beam' | 'wall';
interface Obstacle { at: number; lane: number; kind: Kind; done: boolean }
interface Gem { at: number; lane: number; got: boolean }

const LENGTH = 620; // metros hasta la meta
const LANE_W = 1.7;
const JUMP_T = 0.8;
const DUCK_T = 0.85;
const VIEW = 70; // metros que se ven por delante

function buildTrack(): { obstacles: Obstacle[]; gems: Gem[] } {
  const obstacles: Obstacle[] = [];
  const gems: Gem[] = [];
  let at = 45;
  while (at < LENGTH - 25) {
    const r = Math.random();
    const lane = Math.floor(Math.random() * 3) - 1;
    const kind: Kind = r < 0.4 ? 'rock' : r < 0.68 ? 'beam' : 'wall';
    obstacles.push({ at, lane, kind, done: false });
    // Gemas en fila en una vía libre entre obstáculos.
    const gl = kind === 'beam' ? lane : ((lane + 2) % 3) - 1;
    for (let i = 0; i < 3; i++) gems.push({ at: at + 9 + i * 3, lane: gl, got: false });
    at += 26 + Math.random() * 10;
  }
  return { obstacles, gems };
}

export async function play(api: MiniApi): Promise<void> {
  const shell = openShell('vagonetas', '⛏️ Vagonetas');
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  shell.body.appendChild(canvas);
  const g = canvas.getContext('2d')!;
  const pad = document.createElement('div');
  pad.style.cssText = 'position:absolute;left:0;right:0;bottom:8px;display:flex;justify-content:space-between;padding:0 12px;pointer-events:none';
  const left = button('⬅', 'vg-left'), right = button('➡', 'vg-right'), up = button('⬆', 'vg-jump'), down = button('⬇', 'vg-duck');
  for (const b of [left, right, up, down]) b.style.cssText = 'width:64px;height:60px;font-size:28px;pointer-events:auto;background:rgba(46,107,82,.85)';
  const lpad = document.createElement('div'), rpad = document.createElement('div');
  lpad.style.cssText = rpad.style.cssText = 'display:flex;gap:12px';
  lpad.append(left, right);
  rpad.append(down, up);
  pad.append(lpad, rpad);
  shell.body.appendChild(pad);

  let exited = false;
  shell.onExit(() => { exited = true; });

  let { obstacles, gems } = buildTrack();
  let s = 0, speed = 14, lane = 0, laneX = 0, jump = 0, duck = 0, hearts = 3, got = 0, time = 0, hurt = 0;
  let running = false, done: 'win' | 'lose' | null = null;

  const act = (a: 'l' | 'r' | 'j' | 'd'): void => {
    if (!running) return;
    if (a === 'l') lane = Math.max(-1, lane - 1);
    else if (a === 'r') lane = Math.min(1, lane + 1);
    else if (a === 'j' && jump <= 0 && duck <= 0) { jump = JUMP_T; api.sound('jump'); }
    else if (a === 'd' && jump <= 0) duck = DUCK_T;
  };
  const press = (b: HTMLButtonElement, a: 'l' | 'r' | 'j' | 'd') => b.addEventListener('pointerdown', (e) => { e.preventDefault(); act(a); });
  press(left, 'l'); press(right, 'r'); press(up, 'j'); press(down, 'd');
  // Deslizar el dedo por la pantalla también vale.
  let sw: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => { sw = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!sw) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    sw = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) return;
    if (Math.abs(dx) > Math.abs(dy)) act(dx < 0 ? 'l' : 'r');
    else act(dy < 0 ? 'j' : 'd');
  });
  const keys = (e: KeyboardEvent): void => {
    const m: Record<string, 'l' | 'r' | 'j' | 'd'> = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'j', Space: 'j', KeyW: 'j', ArrowDown: 'd', KeyS: 'd' };
    if (m[e.code]) { e.preventDefault(); act(m[e.code]); }
  };
  addEventListener('keydown', keys);

  debugHook({
    state: () => ({
      s, speed, lane, hearts, gems: got, totalGems: gems.length, running, done, time, jump, duck,
      ahead: obstacles.filter((o) => !o.done && o.at > s - 0.5).slice(0, 4).map((o) => ({ d: o.at - s, lane: o.lane, kind: o.kind })),
      gemsAhead: gems.filter((m) => !m.got && m.at > s).slice(0, 3).map((m) => ({ d: m.at - s, lane: m.lane })),
    }),
  });

  const draw = (): void => {
    const { w, h, dpr } = fitCanvas(canvas);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const hy = h * 0.3, cx = w / 2, camH = 2.2, F = h * 0.55;
    const proj = (x: number, y: number, z: number) => { const k = F / (z + 2.5); return { x: cx + (x - laneX * LANE_W * 0.6) * k, y: hy + (camH - y) * k, k }; };
    // Paredes y suelo de la mina.
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#1a1410'); sky.addColorStop(0.3, '#3b2a1e'); sky.addColorStop(1, '#5a4330');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a1f17';
    g.beginPath(); g.moveTo(0, h); g.lineTo(cx - 6, hy); g.lineTo(cx + 6, hy); g.lineTo(w, h); g.closePath(); g.fill();
    // Traviesas.
    for (let z = VIEW; z >= -2; z -= 2) {
      const zz = z - (s % 2);
      if (zz < -1.6) continue;
      for (let l = -1; l <= 1; l++) {
        const a = proj(l * LANE_W - 0.7, 0, zz), b = proj(l * LANE_W + 0.7, 0, zz);
        g.strokeStyle = '#6b4a2b';
        g.lineWidth = Math.max(1, 0.25 * a.k);
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      }
    }
    // Raíles.
    g.strokeStyle = '#b8c0c8';
    g.lineWidth = 2;
    for (let l = -1; l <= 1; l++) for (const off of [-0.45, 0.45]) {
      const a = proj(l * LANE_W + off, 0, -1.6), b = proj(l * LANE_W + off, 0, VIEW);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    // Arcos de madera cada 10 metros.
    for (let z = VIEW; z >= 0; z -= 10) {
      const zz = z - (s % 10);
      if (zz < 0.5) continue;
      const a = proj(-3 * LANE_W, 0, zz), b = proj(3 * LANE_W, 4.4, zz);
      g.strokeStyle = '#8a5a2b';
      g.lineWidth = Math.max(1.5, 0.4 * a.k);
      g.strokeRect(a.x, b.y, b.x - a.x, a.y - b.y);
      // Farolillo.
      g.fillStyle = '#ffcf5a';
      g.beginPath(); g.arc((a.x + b.x) / 2, b.y + 0.4 * a.k, Math.max(1.5, 0.18 * a.k), 0, Math.PI * 2); g.fill();
    }
    // Meta.
    const fz = LENGTH - s;
    if (fz < VIEW && fz > 0) {
      const a = proj(-2.6 * LANE_W, 0, fz), b = proj(2.6 * LANE_W, 3.6, fz);
      const sq = Math.max(2, (b.x - a.x) / 12);
      for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#fff' : '#111'; g.fillRect(a.x + i * sq, b.y, sq, sq); }
      g.fillStyle = '#fff'; g.fillRect(a.x, b.y, 3, a.y - b.y); g.fillRect(b.x - 3, b.y, 3, a.y - b.y);
    }
    // Gemas y obstáculos de lejos a cerca.
    const items: Array<{ z: number; fn: () => void }> = [];
    for (const m of gems) {
      const z = m.at - s;
      if (m.got || z < 0 || z > VIEW) continue;
      items.push({ z, fn: () => {
        const p = proj(m.lane * LANE_W, 0.9, z), r = Math.max(2, 0.35 * p.k);
        g.fillStyle = '#4fd6ff';
        g.beginPath(); g.moveTo(p.x, p.y - r); g.lineTo(p.x + r * 0.8, p.y); g.lineTo(p.x, p.y + r); g.lineTo(p.x - r * 0.8, p.y); g.closePath(); g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 1; g.stroke();
      } });
    }
    for (const o of obstacles) {
      const z = o.at - s;
      if (o.done || z < -0.5 || z > VIEW) continue;
      items.push({ z, fn: () => {
        if (o.kind === 'beam') {
          const a = proj(-2.4 * LANE_W, 1.6, Math.max(z, 0.1)), b = proj(2.4 * LANE_W, 2.2, Math.max(z, 0.1));
          g.fillStyle = '#a0662f'; g.fillRect(a.x, b.y, b.x - a.x, a.y - b.y);
          g.fillStyle = '#ffd23f'; g.fillRect(a.x, b.y + (a.y - b.y) * 0.4, b.x - a.x, Math.max(1, (a.y - b.y) * 0.2));
        } else if (o.kind === 'rock') {
          const p = proj(o.lane * LANE_W, 0.45, Math.max(z, 0.1)), r = 0.55 * p.k;
          g.fillStyle = '#7d7f86'; g.beginPath(); g.ellipse(p.x, p.y, r * 1.2, r, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#9fa2a8'; g.beginPath(); g.ellipse(p.x - r * 0.3, p.y - r * 0.3, r * 0.4, r * 0.3, 0, 0, Math.PI * 2); g.fill();
        } else {
          const a = proj(o.lane * LANE_W - 0.8, 0, Math.max(z, 0.1)), b = proj(o.lane * LANE_W + 0.8, 2.6, Math.max(z, 0.1));
          g.fillStyle = '#5b3a1e'; g.fillRect(a.x, b.y, b.x - a.x, a.y - b.y);
          g.fillStyle = '#e74c3c'; g.fillRect(a.x, b.y, b.x - a.x, (a.y - b.y) * 0.25);
          g.fillStyle = '#fff'; g.font = `bold ${Math.max(8, 0.5 * a.k)}px system-ui`; g.textAlign = 'center';
          g.fillText('FIN', (a.x + b.x) / 2, b.y + (a.y - b.y) * 0.2);
        }
      } });
    }
    items.sort((a, b) => b.z - a.z).forEach((it) => it.fn());
    // La vagoneta.
    const jh = jump > 0 ? Math.sin((1 - jump / JUMP_T) * Math.PI) * 1.4 : 0;
    const pc = proj(laneX * LANE_W, 0.6 + jh, -0.9);
    const cw = 1.3 * pc.k, ch = 0.75 * pc.k;
    if (!(hurt > 0 && Math.floor(hurt * 10) % 2)) {
      // Viajero.
      const head = duck > 0 ? 0.15 : 0.75;
      g.fillStyle = api.playerColor;
      g.fillRect(pc.x - cw * 0.18, pc.y - ch * (0.5 + head * 1.1), cw * 0.36, ch * (head * 1.1));
      g.fillStyle = '#f2c79a';
      g.fillRect(pc.x - cw * 0.14, pc.y - ch * (0.85 + head * 1.1), cw * 0.28, ch * 0.4);
      g.fillStyle = '#ffcf33';
      g.fillRect(pc.x - cw * 0.17, pc.y - ch * (0.95 + head * 1.1), cw * 0.34, ch * 0.16);
      g.fillStyle = '#6d7b86';
      g.fillRect(pc.x - cw / 2, pc.y - ch / 2, cw, ch);
      g.fillStyle = '#4a565f';
      g.fillRect(pc.x - cw / 2, pc.y - ch / 2, cw, ch * 0.18);
      g.fillStyle = '#222';
      for (const sx of [-0.32, 0.32]) { g.beginPath(); g.arc(pc.x + sx * cw, pc.y + ch / 2, ch * 0.2, 0, Math.PI * 2); g.fill(); }
    }
    // Marcador.
    shell.info.textContent = `${'❤️'.repeat(hearts)}${'🖤'.repeat(3 - hearts)}  💎 ${got}  ⏱ ${time.toFixed(1)} s  ${Math.max(0, Math.round(LENGTH - s))} m`;
  };

  const step = (dt: number): void => {
    if (!running) return;
    time += dt;
    speed = Math.min(21, speed + dt * 0.18);
    const v = hurt > 0 ? speed * 0.55 : speed;
    const prev = s;
    s += v * dt;
    laneX += (lane - laneX) * Math.min(1, dt * 12);
    jump = Math.max(0, jump - dt);
    duck = Math.max(0, duck - dt);
    hurt = Math.max(0, hurt - dt);
    const curLane = Math.round(laneX);
    const air = jump > 0 && Math.sin((1 - jump / JUMP_T) * Math.PI) > 0.35;
    for (const o of obstacles) {
      if (o.done || o.at > s || o.at < prev - 0.01) continue;
      o.done = true;
      const hit = o.kind === 'beam' ? duck <= 0 : o.lane === curLane && (o.kind === 'wall' || !air);
      if (hit && hurt <= 0) {
        hearts--;
        hurt = 1.1;
        api.sound('hurt');
        if (hearts <= 0) { done = 'lose'; running = false; }
      }
    }
    for (const m of gems) {
      if (m.got || m.at > s || m.at < prev - 0.01) continue;
      if (m.lane === curLane && duck <= 0) { m.got = true; got++; api.sound('pickup'); }
    }
    if (s >= LENGTH && !done) { done = 'win'; running = false; }
  };

  let last = performance.now();
  let raf = 0;
  const loop = (now: number): void => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(dt);
    draw();
    if (!shell.closed) raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  try {
    for (;;) {
      const go = await shell.card('Carrera de vagonetas', ['Cambia de vía con ⬅ ➡, salta las rocas con ⬆ y agáchate bajo las vigas con ⬇.', 'Las vías con cartel FIN se cortan: ¡cámbiate!'], [{ id: 'go', label: '¡Vamos!' }]);
      if (go === 'exit' || exited) break;
      ({ obstacles, gems } = buildTrack());
      s = 0; speed = 14; lane = 0; laneX = 0; jump = 0; duck = 0; hearts = 3; got = 0; time = 0; hurt = 0; done = null;
      for (const n of ['3', '2', '1']) {
        shell.info.textContent = n;
        await sleep(500);
        if (exited) break;
      }
      if (exited) break;
      running = true;
      while (!done && !exited) await sleep(100);
      running = false;
      if (exited) break;
      let lines: string[];
      let title: string;
      let medalIcon = '';
      if (done === 'win') {
        const ratio = got / gems.length;
        const medal: Medal = hearts === 3 && ratio >= 0.6 ? 'gold' : hearts >= 2 && ratio >= 0.3 ? 'silver' : 'bronze';
        const best = record(api, 'vagonetas.tiempo', Math.round(time * 10) / 10, true);
        title = '¡Meta!';
        medalIcon = medal === 'gold' ? '🥇' : medal === 'silver' ? '🥈' : '🥉';
        lines = [`Tiempo ${time.toFixed(1)} s${best ? ' (¡récord!)' : ''}, gemas ${got} de ${gems.length}`, ...prize(api, 'vagonetas', medal, got + 10)];
        if (medal === 'gold' && api.unlock('furn_trophy')) lines.push('Mueble nuevo: 🏆 Trofeo de estrellas');
        api.family('chapter');
      } else {
        title = '¡Uy! La vagoneta se ha parado';
        lines = ['Has chocado tres veces. Mira bien las señales.', ...prize(api, 'vagonetas', null, got)];
      }
      const again = await shell.card(title, lines, [{ id: 'again', label: 'Otra vez' }, { id: 'out', label: 'Salir', alt: true }], medalIcon);
      if (again !== 'again') break;
    }
  } finally {
    cancelAnimationFrame(raf);
    removeEventListener('keydown', keys);
    shell.close();
  }
}
