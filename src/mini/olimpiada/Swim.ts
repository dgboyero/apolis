import { block } from './stage';
import type { GameEnv, Outcome } from './prizes';
import type { Medal } from '../stats';

// Natación por calles: 50 metros. Brazadas alternando izquierda y derecha con buen ritmo
// (machacar no sirve), y al final un sprint que gasta la barra de energía ganada con buen ritmo.
const LENGTH = 50;
const SPRINT_FROM = 34;
const MAX_TIME = 45;
const BOT_NAMES = ['Rayo', 'Burbuja', 'Ola'];
const BOT_COLORS = ['#ff7043', '#ab47bc', '#26a69a'];

interface Lane {
  name: string;
  color: string;
  kind: 'me' | 'bot' | 'peer';
  d: number;
  T: number; // tiempo de llegada del rival del juego
  finish: number | null;
  peer?: string;
  last?: number; // último mensaje del amigo
  arm: number;
}

export function playSwim(env: GameEnv): Promise<Outcome | null> {
  const { api, stage } = env;
  return new Promise((resolve) => {
    // Rivales del juego con tiempos distintos (el rápido se gana con buen ritmo y sprint).
    const times = [11.4, 13.8, 16.4];
    const lanes: Lane[] = [
      { name: api.playerName() || 'Tú', color: api.playerColor, kind: 'me', d: 0, T: 0, finish: null, arm: 0 },
      ...BOT_NAMES.map((name, i) => ({ name, color: BOT_COLORS[i], kind: 'bot' as const, d: 0, T: times[i] + (i - 1) * 0.15, finish: null, arm: i })),
    ];
    // Mezcla de calles fija: el rápido en la calle 3.
    [lanes[1], lanes[2]] = [lanes[2], lanes[1]];
    const me = lanes[0];
    let phase: 'count' | 'race' | 'done' = 'count';
    let clock = -3; // cuenta atrás de 3 segundos
    let v = 0;
    let energy = 0;
    let sprint = 0;
    let lastSide: 'L' | 'R' | null = null;
    let lastAt = 0;
    let lastInterval = 0;
    let combo = 0;
    let doneTimer = 0;
    let sendTimer = 0;
    let strokes = 0;
    let quality = 0;
    let ended = false;

    const off = api.net.on('olimpiada', (from, data) => {
      if (data.k !== 'swim' || typeof data.d !== 'number') return;
      let lane = lanes.find((l) => l.peer === from);
      if (!lane) {
        // Un amigo que nada a la vez ocupa la calle de un rival del juego.
        const slot = [...lanes].reverse().find((l) => l.kind === 'bot');
        if (!slot) return;
        lane = slot;
        lane.kind = 'peer';
        lane.peer = from;
        lane.name = typeof data.n === 'string' ? data.n.slice(0, 14) : 'Amigo';
        lane.finish = null;
      }
      lane.d = Math.max(0, Math.min(LENGTH, data.d));
      lane.last = clock;
      if (typeof data.f === 'number' && lane.finish === null) lane.finish = data.f;
    });
    if (api.net.active) api.net.send('olimpiada', { k: 'start', n: api.playerName(), g: 'natación' });

    // Mandos: brazo izquierdo, sprint y brazo derecho.
    stage.clearControls();
    const left = stage.pad('⬅️ Brazo', 'ol-blue', () => stroke('L'));
    const right = stage.pad('Brazo ➡️', 'ol-blue', () => stroke('R'));
    const sprintBtn = stage.pad('💨 Sprint', 'ol-go', () => startSprint());
    left.style.minWidth = right.style.minWidth = '140px';
    left.dataset.ol = 'left';
    right.dataset.ol = 'right';
    sprintBtn.dataset.ol = 'sprint';
    sprintBtn.disabled = true;
    const mid = document.createElement('div');
    mid.className = 'ol-mid';
    mid.appendChild(sprintBtn);
    stage.controls.append(left, mid, right);

    function stroke(side: 'L' | 'R'): void {
      if (phase === 'count') { stage.say('¡Espera a la salida!'); return; }
      if (phase !== 'race') return;
      // El ritmo se mide con el reloj real: si el móvil va a tirones el juego no lo confunde con machacar.
      const now = performance.now() / 1000;
      const interval = now - lastAt;
      let q: number;
      if (lastSide === null) q = 0.8;
      else if (side === lastSide) { q = 0.12; combo = 0; stage.say('¡Alterna izquierda y derecha!'); }
      else if (interval < 0.2) { q = 0.05; combo = 0; stage.say('¡Más despacio, con ritmo!'); }
      else if (interval < 0.25) q = 0.35;
      else if (interval <= 0.55) q = 1;
      else if (interval <= 1) q = 1 - ((interval - 0.55) / 0.45) * 0.5;
      else q = 0.4;
      if (lastSide !== null && side !== lastSide && q >= 0.7) {
        combo = Math.abs(interval - lastInterval) < 0.12 ? combo + 1 : 1;
        if (combo === 4) stage.say('¡Buen ritmo!');
      }
      lastInterval = interval;
      lastSide = side;
      lastAt = now;
      quality = quality * 0.6 + q * 0.4;
      v += 1.5 * q * (sprint > 0 ? 1.6 : 1);
      if (q >= 0.75) energy = Math.min(1, energy + 0.07);
      me.arm = side === 'L' ? 0 : Math.PI;
      strokes++;
    }

    function startSprint(): void {
      if (phase !== 'race' || me.d < SPRINT_FROM || sprint > 0 || energy < 0.1) return;
      sprint = 1 + 2.5 * energy;
      energy = 0;
      stage.say('💨 ¡Sprint!');
      api.sound('jump');
    }

    function finish(result: Outcome | null): void {
      if (ended) return;
      ended = true;
      off();
      stage.setTick(null);
      stage.clearControls();
      env.debug(null);
      resolve(result);
    }
    stage.onExit = () => finish(null);

    function outcome(): Outcome {
      const mine = me.finish ?? MAX_TIME;
      const others = lanes.filter((l) => l !== me).map((l) => (l.kind === 'bot' ? l.T : l.finish ?? MAX_TIME + 1));
      const place = 1 + others.filter((t) => t < mine).length;
      const medal: Medal | null = me.finish === null ? null : place === 1 ? 'gold' : place === 2 ? 'silver' : place === 3 ? 'bronze' : null;
      return {
        medal,
        title: me.finish === null ? '¡Se acabó el tiempo!' : place === 1 ? '¡Primero en la piscina!' : `Has llegado ${place}º`,
        lines: me.finish === null ? ['Alterna los brazos con calma: izquierda, derecha, izquierda...'] : [`Tiempo: ${mine.toFixed(1)} s`, place > 3 ? 'Consejo: no machaques, sigue el ritmo.' : ''].filter(Boolean),
        record: me.finish === null ? undefined : { value: Math.round(mine * 10) / 10, better: 'low', text: (t) => `${t.toFixed(1)} s` },
      };
    }

    env.debug(() => ({ game: 'natacion', phase, clock, d: me.d, v, energy, sprint, strokes, quality, interval: lastInterval, combo, finish: me.finish,
      lanes: lanes.map((l) => ({ name: l.name, kind: l.kind, d: l.d })) }));

    stage.setTick((dt) => {
      clock += dt;
      if (phase === 'count' && clock >= 0) { phase = 'race'; stage.say('¡Ya!', 0.8); api.sound('bell'); }
      if (phase !== 'count') {
        // El jugador: la velocidad baja sola en el agua y sube con cada brazada.
        if (me.finish === null) {
          if (sprint > 0) { sprint -= dt; v += 1.2 * dt; }
          v -= v * 0.8 * dt;
          me.d = Math.min(LENGTH, me.d + v * dt);
          if (me.d >= LENGTH) {
            me.finish = clock;
            phase = 'done';
            api.sound('splash');
            stage.say('¡Llegada!', 1.5);
          } else if (clock >= MAX_TIME) {
            phase = 'done';
          }
        }
        for (const l of lanes) {
          if (l.kind === 'bot') {
            const u = Math.max(0, (clock - 0.5) / (l.T - 0.5));
            l.d = Math.min(LENGTH, LENGTH * u);
            if (l.d >= LENGTH && l.finish === null) l.finish = l.T;
            if (l.d < LENGTH) l.arm += dt * 7;
          } else if (l.kind === 'peer' && l.d < LENGTH) l.arm += dt * 6;
        }
        if (me.d < LENGTH) me.arm += dt * Math.min(8, v * 1.4);
        if (api.net.active && (sendTimer -= dt) <= 0) {
          sendTimer = 0.25;
          api.net.send('olimpiada', { k: 'swim', d: Math.round(me.d * 10) / 10, n: api.playerName(), f: me.finish ?? undefined });
        }
        if (phase === 'done' && (doneTimer += dt) > 1.6) { finish(outcome()); return; }
      }
      sprintBtn.disabled = !(phase === 'race' && me.d >= SPRINT_FROM && sprint <= 0 && energy >= 0.1);
      sprintBtn.classList.toggle('ol-hot', !sprintBtn.disabled);
      sprintBtn.style.background = `linear-gradient(90deg,#ffcb3d ${Math.round(energy * 100)}%,#fff4d8 ${Math.round(energy * 100)}%)`;
      stage.setChips([
        clock < 0 ? `⏱️ ${Math.ceil(-clock)}` : `⏱️ ${(me.finish ?? clock).toFixed(1)} s`,
        `📏 ${Math.floor(me.d)} / ${LENGTH} m`,
        `🎵 ${'●'.repeat(Math.min(4, combo))}${'○'.repeat(Math.max(0, 4 - combo))}`,
      ]);
      draw();
    });

    function draw(): void {
      const g = stage.g, W = stage.w, H = stage.h;
      g.fillStyle = '#d9e7ef';
      g.fillRect(0, 0, W, H);
      const top = 62, bottom = H - 80;
      const x0 = Math.max(16, W * 0.05), x1 = W - Math.max(16, W * 0.05);
      // Borde de la piscina y agua.
      block(g, x0 - 10, top - 8, x1 - x0 + 20, bottom - top + 16, '#f3f3f3');
      g.fillStyle = '#2f9ad8';
      g.fillRect(x0, top, x1 - x0, bottom - top);
      const laneH = (bottom - top) / 4;
      g.fillStyle = 'rgba(255,255,255,0.18)';
      for (let i = 0; i < 12; i++) g.fillRect(x0 + ((i * 97 + clock * 20) % (x1 - x0)), top + ((i * 53) % (bottom - top)), 26, 2);
      // Corcheras rojas y blancas.
      for (let i = 1; i < 4; i++) {
        const y = top + i * laneH;
        for (let x = x0; x < x1; x += 14) {
          g.fillStyle = Math.floor((x - x0) / 14) % 2 ? '#ffffff' : '#e53935';
          g.fillRect(x, y - 2, 12, 4);
        }
      }
      // Marcas de 10 en 10 metros y meta.
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.font = '700 11px system-ui,sans-serif';
      g.textAlign = 'center';
      for (let m = 10; m < LENGTH; m += 10) {
        const x = x0 + ((x1 - x0 - 30) * m) / LENGTH + 14;
        g.fillRect(x - 1, top, 2, bottom - top);
      }
      block(g, x1 - 6, top, 6, bottom - top, '#ffd23f');
      lanes.forEach((l, i) => {
        const cy = top + laneH * (i + 0.5);
        const sx = x0 + 14 + ((x1 - x0 - 30) * l.d) / LENGTH;
        const u = Math.min(18, laneH * 0.3);
        // Nadador visto desde arriba: cuerpo bajo el agua, gorro y brazos que giran.
        g.fillStyle = 'rgba(0,0,0,0.18)';
        g.fillRect(sx - u * 2.6, cy - u * 0.55, u * 2.4, u * 1.1);
        const a = Math.sin(l.arm), b = Math.sin(l.arm + Math.PI);
        block(g, sx - u * 0.6 + a * u * 0.9, cy - u * 1.15, u * 0.9, u * 0.5, '#f2c79b');
        block(g, sx - u * 0.6 + b * u * 0.9, cy + u * 0.65, u * 0.9, u * 0.5, '#f2c79b');
        block(g, sx - u * 0.5, cy - u * 0.5, u, u, l.color);
        // Nombre en la calle.
        g.textAlign = 'left';
        g.font = `800 ${Math.max(12, Math.min(16, laneH * 0.32))}px system-ui,sans-serif`;
        g.fillStyle = l.kind === 'me' ? '#fff59d' : '#ffffff';
        g.fillText(`${i + 1}. ${l.name}${l.kind === 'peer' ? ' 📶' : ''}`, x0 + 6, cy - laneH * 0.22);
        if (l.finish !== null) {
          const pos = 1 + lanes.filter((o) => o.finish !== null && o.finish < l.finish!).length;
          g.textAlign = 'right';
          g.fillStyle = '#fff59d';
          g.fillText(`${pos}º`, x1 - 12, cy + 5);
        }
      });
      if (phase === 'count') {
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect(W / 2 - 60, (top + bottom) / 2 - 40, 120, 80);
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        g.font = '900 56px system-ui,sans-serif';
        g.fillText(String(Math.ceil(-clock)), W / 2, (top + bottom) / 2 + 20);
      }
    }
  });
}
