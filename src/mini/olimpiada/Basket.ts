import { block, drawFigure, menuButton, pingPong } from './stage';
import type { GameEnv, Outcome } from './prizes';
import type { Medal } from '../stats';

// Baloncesto: tiro con barra de ángulo y de fuerza. Concurso de tiros con triples
// y partido corto 1 contra 1 o 2 contra 2 (con los amigos conectados o con rivales del juego).
type Mode = 'tiros' | 'p1' | 'p2';
type Phase = 'pick' | 'aim' | 'power' | 'flight' | 'defend' | 'pause' | 'end';

const G = 9.8;
const RIM_Y = 3.05;
const RELEASE_Y = 2.1;
const V_MIN = 4, V_MAX = 12;
const TRIPLE = 6.75;
const SHOTS: Array<[number, 2 | 3]> = [[3.2, 2], [TRIPLE, 3], [4.4, 2], [TRIPLE, 3], [3.8, 2], [TRIPLE, 3], [5, 2], [TRIPLE, 3]];
const ATTACKS: Array<[number, 2 | 3]> = [[4.2, 2], [TRIPLE, 3], [3.4, 2], [5.2, 2], [TRIPLE, 3]];
const DEFEND_TIME = 1.5;
const POWER_PERIOD = 2.6;

// Velocidad justa para meter la bola desde d metros con el ángulo dado (en grados).
export function idealSpeed(d: number, angleDeg: number): number {
  const a = (angleDeg * Math.PI) / 180;
  const c = Math.cos(a);
  return Math.sqrt((G * d * d) / (2 * c * c * (d * Math.tan(a) - (RIM_Y - RELEASE_Y))));
}

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  good: boolean;
  scored: boolean;
  bounced: boolean;
  t: number;
  pts: number;
  who: 'me' | 'mate' | 'rival';
}

export function playBasket(env: GameEnv): Promise<Outcome | null> {
  const { api, stage } = env;
  return new Promise((resolve) => {
    let mode: Mode = 'tiros';
    let phase: Phase = 'pick';
    let t = 0;
    let angle = 55;
    let power = 0;
    let shot = 0; // tiro o ataque actual
    let points = 0;
    let rivalPoints = 0;
    let made = 0;
    let rivalTurn = false;
    let ball: Ball | null = null;
    let after: (() => void) | null = null;
    let ended = false;
    let message = '';
    const peers = api.net.peers().map((p) => p.name.slice(0, 12));
    let mate = 'Lía';
    let rivals = ['Bruno'];

    const finish = (r: Outcome | null) => {
      if (ended) return;
      ended = true;
      stage.setTick(null);
      stage.clearControls();
      stage.hideCard();
      env.debug(null);
      resolve(r);
    };
    stage.onExit = () => finish(null);

    const card = stage.showCard('🏀 Baloncesto', ['Primero fija el ángulo y luego la fuerza. Si la marca para en verde, ¡canasta!']);
    const row = document.createElement('div');
    row.className = 'ol-row';
    const friends = peers.length ? ` con ${peers.slice(0, 3).join(', ')}` : '';
    for (const [m, emoji, name, sub] of [
      ['tiros', '🎯', 'Concurso de tiros', '8 balones, triples valen 3'],
      ['p1', '⛹️', 'Partido 1 contra 1', `5 ataques cada uno${peers.length ? friends : ''}`],
      ['p2', '👥', 'Partido 2 contra 2', peers.length ? `Equipos${friends}` : 'Con rivales del juego'],
    ] as const) {
      const b = menuButton('', 'ol-pick', () => begin(m));
      b.dataset.ol = m;
      b.innerHTML = `<span class="ol-emoji">${emoji}</span>${name}<small>${sub}</small>`;
      row.appendChild(b);
    }
    card.appendChild(row);

    function begin(m: Mode): void {
      mode = m;
      stage.hideCard();
      if (m === 'p1') rivals = [peers[0] ?? 'Bruno'];
      if (m === 'p2') { mate = peers[0] ?? 'Lía'; rivals = [peers[1] ?? 'Bruno', peers[2] ?? 'Nora']; }
      if (api.net.active) api.net.send('olimpiada', { k: 'start', n: api.playerName(), g: 'baloncesto' });
      nextTurn();
    }

    const current = (): [number, 2 | 3] => (mode === 'tiros' ? SHOTS[Math.min(shot, SHOTS.length - 1)] : ATTACKS[shot % ATTACKS.length]);
    const comfortable = () => angle >= 48 && angle <= 62;
    const tolerance = () => (current()[1] === 3 ? 0.06 : 0.08) * (comfortable() ? 1.3 : 0.85) * (mode === 'tiros' ? 1 : 0.9);
    const idealPower = () => (idealSpeed(current()[0], angle) - V_MIN) / (V_MAX - V_MIN);
    const totalTurns = () => (mode === 'tiros' ? SHOTS.length : ATTACKS.length * 2);
    const turnsDone = () => (mode === 'tiros' ? shot : shot * 2 + (rivalTurn ? 1 : 0));

    function controls(list: Array<[string, string, string, () => void]>): HTMLButtonElement[] {
      stage.clearControls();
      const mid = document.createElement('div');
      mid.className = 'ol-mid';
      const out = list.map(([text, cls, id, fn]) => {
        const b = stage.pad(text, cls, fn);
        b.dataset.ol = id;
        b.style.minWidth = '160px';
        mid.appendChild(b);
        return b;
      });
      stage.controls.appendChild(mid);
      return out;
    }

    function nextTurn(): void {
      if (mode === 'tiros' ? shot >= SHOTS.length : shot >= ATTACKS.length) { end(); return; }
      ball = null;
      t = 0;
      if (rivalTurn) {
        phase = 'defend';
        message = `🛡️ Ataca ${rivals[shot % rivals.length]}: pulsa Tapón cuando el aro toque el círculo`;
        controls([['🖐️ ¡Tapón!', 'ol-red', 'block', block2]]);
      } else {
        phase = 'aim';
        const [d, pts] = current();
        message = `${pts === 3 ? '⭐ Triple' : 'Tiro de 2'} desde ${d.toFixed(1)} m: fija el ángulo`;
        const list: Array<[string, string, string, () => void]> = [['🏀 Tirar', 'ol-go', 'shoot', press]];
        if (mode === 'p2') list.unshift([`🤝 Pasar a ${mate}`, 'ol-blue', 'pass', pass]);
        controls(list);
      }
    }

    function press(): void {
      if (phase === 'aim') angle = 38 + 36 * pingPong(t + stage.lag(), 2.2);
      if (phase === 'power') power = pingPong(t + stage.lag(), POWER_PERIOD);
      if (phase === 'aim') {
        phase = 'power';
        t = 0;
        message = comfortable() ? '¡Buen ángulo! Ahora la fuerza' : 'Ahora la fuerza (ese ángulo es difícil)';
        const b = stage.controls.querySelector<HTMLButtonElement>('[data-ol="shoot"]');
        if (b) b.textContent = '💪 ¡Fuerza!';
        stage.controls.querySelector('[data-ol="pass"]')?.remove();
      } else if (phase === 'power') {
        const [d, pts] = current();
        const good = Math.abs(power - idealPower()) <= tolerance();
        const v = good ? idealSpeed(d, angle) : V_MIN + power * (V_MAX - V_MIN);
        throwBall(-d, angle, v, good, pts, 'me');
      }
    }

    function pass(): void {
      if (phase !== 'aim' || mode !== 'p2') return;
      const good = Math.random() < 0.6;
      const d = 1.5;
      throwBall(-d, 58, good ? idealSpeed(d, 58) : idealSpeed(d, 58) * 0.93, good, 2, 'mate');
      message = `Pase a ${mate}, que tira`;
    }

    function block2(): void {
      if (phase !== 'defend') return;
      const r = Math.max(0, 1 - (t + stage.lag()) / DEFEND_TIME);
      if (r <= 0.3) {
        stage.say('🖐️ ¡Tapón!');
        api.sound('pickup');
        message = '¡Tapón! Sin puntos para el rival';
        rivalTurn = false;
        shot++;
        wait(1, nextTurn);
      } else rivalShoots();
    }

    function rivalShoots(): void {
      const good = Math.random() < (mode === 'p2' ? 0.7 : 0.75);
      const pts: 2 | 3 = Math.random() < 0.3 ? 3 : 2;
      const d = pts === 3 ? TRIPLE : 3.6;
      throwBall(-d, 55, good ? idealSpeed(d, 55) : idealSpeed(d, 55) * 1.08, good, pts, 'rival');
    }

    function throwBall(x: number, deg: number, v: number, good: boolean, pts: number, who: Ball['who']): void {
      const a = (deg * Math.PI) / 180;
      ball = { x, y: RELEASE_Y, vx: v * Math.cos(a), vy: v * Math.sin(a), good, scored: false, bounced: false, t: 0, pts, who };
      phase = 'flight';
      stage.clearControls();
      api.sound('jump');
    }

    function landed(): void {
      const b = ball!;
      if (b.who === 'rival') {
        if (b.good) { rivalPoints += b.pts; message = `Canasta del rival: +${b.pts}`; } else message = '¡Ha fallado el rival!';
        rivalTurn = false;
        shot++;
      } else {
        if (b.good) {
          points += b.pts;
          made++;
          message = b.who === 'mate' ? `¡Canasta de ${mate}! +2` : b.pts === 3 ? '¡TRIPLE! +3' : '¡Canasta! +2';
        } else message = b.who === 'mate' ? `${mate} ha fallado` : power < idealPower() ? 'Corto: un poco más de fuerza' : 'Largo: un poco menos de fuerza';
        if (mode === 'tiros') shot++;
        else rivalTurn = true;
      }
      wait(1.1, nextTurn);
    }

    function wait(seconds: number, fn: () => void): void {
      phase = 'pause';
      t = -seconds;
      after = fn;
      stage.clearControls();
    }

    function end(): void {
      phase = 'end';
      let medal: Medal | null;
      let title: string;
      const lines: string[] = [];
      if (mode === 'tiros') {
        medal = points >= 11 ? 'gold' : points >= 7 ? 'silver' : points >= 4 ? 'bronze' : null;
        title = `${points} puntos en el concurso`;
        lines.push(`Canastas: ${made} de ${SHOTS.length}`);
        finish({ medal, title, lines, record: { value: points, better: 'high', text: (v) => `${v} puntos` } });
        return;
      }
      const diff = points - rivalPoints;
      medal = diff >= 5 ? 'gold' : diff > 0 ? 'silver' : diff === 0 ? 'bronze' : null;
      title = diff > 0 ? '¡Ganáis el partido!' : diff === 0 ? '¡Empate!' : 'Gana el otro equipo';
      lines.push(`Marcador: ${points} a ${rivalPoints}`);
      if (diff > 0) {
        const key = 'olimpiada.partidos';
        api.stats.data[key] = (typeof api.stats.data[key] === 'number' ? (api.stats.data[key] as number) : 0) + 1;
      }
      finish({ medal, title, lines });
    }

    env.debug(() => ({ game: 'baloncesto', mode, phase, t, angle, power, ideal: idealPower(), tol: tolerance(), shot, points, rivalPoints,
      rivalTurn, powerPeriod: POWER_PERIOD, ring: phase === 'defend' ? Math.max(0, 1 - t / DEFEND_TIME) : null, ball: ball ? { x: ball.x, y: ball.y, good: ball.good } : null }));

    stage.setTick((dt) => {
      t += dt;
      if (phase === 'aim') angle = 38 + 36 * pingPong(t, 2.2);
      if (phase === 'power') power = pingPong(t, POWER_PERIOD);
      if (phase === 'defend' && t > DEFEND_TIME) rivalShoots();
      if (phase === 'pause' && t >= 0 && after) { const fn = after; after = null; fn(); }
      if (phase === 'flight' && ball) stepBall(dt);
      if (ended) return;
      const chips = [`🏀 ${Math.min(turnsDone() + 1, totalTurns())} / ${totalTurns()}`];
      chips.push(mode === 'tiros' ? `⭐ ${points} puntos` : `🙂 ${points} : ${rivalPoints} 🔵`);
      stage.setChips(phase === 'pick' ? ['🏀 Baloncesto'] : chips);
      draw();
    });

    function stepBall(dt: number): void {
      const b = ball!;
      const steps = 4;
      for (let i = 0; i < steps; i++) {
        const h = dt / steps;
        const py = b.y;
        b.vy -= G * h;
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.t += h;
        // Pasa por el aro bajando.
        if (!b.scored && !b.bounced && py >= RIM_Y && b.y < RIM_Y && Math.abs(b.x) < 0.3) {
          if (b.good) { b.scored = true; b.vx = 0; b.x = 0; api.sound(b.who === 'rival' ? 'pickup' : 'coin'); }
          else { b.bounced = true; b.vx = -Math.abs(b.vx) * 0.45; b.vy = Math.abs(b.vy) * 0.4; }
        }
        // Tablero.
        if (b.x > 0.42 && b.y > 2.9 && b.y < 4.1 && b.vx > 0) { b.vx = -b.vx * 0.5; b.bounced = true; }
        if (b.y < 0.12) { b.y = 0.12; b.vy = Math.abs(b.vy) * 0.45; b.vx *= 0.7; }
      }
      if (b.t > 2.6 || (b.scored && b.y < 1)) { phase = 'pause'; landed(); }
    }

    function draw(): void {
      const g = stage.g, W = stage.w, H = stage.h;
      g.fillStyle = '#e8d9b5';
      g.fillRect(0, 0, W, H);
      const floor = H - 86;
      const scale = Math.min((W * 0.9) / 8.8, (floor - 96) / 4.4);
      const ox = W * 0.94 - 1.0 * scale; // x = 0 (centro del aro)
      const X = (m: number) => ox + m * scale;
      const Y = (m: number) => floor - m * scale;
      block(g, 0, floor, W, H - floor, '#2f7d6d');
      g.fillStyle = '#ffffffaa';
      g.fillRect(X(-TRIPLE) - 2, floor, 4, 10);
      g.font = '700 12px system-ui,sans-serif';
      g.textAlign = 'center';
      g.fillText('3', X(-TRIPLE), floor + 24);
      // Canasta: poste, tablero, aro y red.
      block(g, X(0.9), Y(3.95), scale * 0.18, 3.95 * scale, '#8f969e');
      block(g, X(0.45), Y(4.1), scale * 0.1, scale * 1.2, '#cfefff');
      g.fillStyle = '#ff7a1a';
      g.fillRect(X(-0.3), Y(RIM_Y) - 3, 0.75 * scale, 6);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2;
      for (let i = 0; i <= 4; i++) {
        g.beginPath();
        g.moveTo(X(-0.28 + i * 0.14), Y(RIM_Y));
        g.lineTo(X(-0.16 + i * 0.08), Y(RIM_Y - 0.45));
        g.stroke();
      }
      const fs = scale * 1.7;
      const [d] = current();
      const shooterX = rivalTurn ? X(-3.6) : X(-d);
      if (mode === 'p2') drawFigure(g, { x: X(-1.5), y: floor, s: fs, body: '#f7f7f7', face: 1, arms: 0.3 });
      if (mode !== 'tiros') {
        // Defensor delante del que tira.
        const defX = rivalTurn ? X(-3.6) + scale * 0.8 : X(-d) + scale * 0.9;
        drawFigure(g, { x: defX, y: floor, s: fs, body: rivalTurn ? '#f7f7f7' : '#2e6fd8', face: -1, arms: phase === 'defend' ? 0.9 : 0.6 });
      }
      drawFigure(g, { x: shooterX, y: floor, s: fs, body: rivalTurn ? '#2e6fd8' : api.playerColor, face: 1,
        arms: phase === 'aim' || phase === 'power' ? 0.85 : 0.2 });
      // Flecha del ángulo.
      if (phase === 'aim' || phase === 'power') {
        const a = (angle * Math.PI) / 180;
        const bx = X(-d), by = Y(RELEASE_Y);
        g.strokeStyle = comfortable() ? '#2e9d4b' : '#e53935';
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(bx, by);
        g.lineTo(bx + Math.cos(a) * scale * 1.6, by - Math.sin(a) * scale * 1.6);
        g.stroke();
        g.fillStyle = '#17243d';
        g.font = '800 14px system-ui,sans-serif';
        g.fillText(`${Math.round(angle)}°`, bx + Math.cos(a) * scale * 1.9, by - Math.sin(a) * scale * 1.9);
      }
      if (phase === 'power') {
        const x0 = W * 0.22, bw = W * 0.56, y = 64;
        block(g, x0 - 3, y - 3, bw + 6, 28, '#17243d');
        g.fillStyle = '#e9e2cf';
        g.fillRect(x0, y, bw, 22);
        const ip = idealPower(), tol = tolerance();
        g.fillStyle = '#5fd37a';
        g.fillRect(x0 + bw * (ip - tol), y, bw * tol * 2, 22);
        g.fillStyle = '#17243d';
        g.fillRect(x0 + bw * power - 3, y - 6, 6, 34);
      }
      if (phase === 'defend') {
        const cx = X(-3.6) + scale * 0.8, cy = Y(2.2);
        const target = scale * 0.5;
        g.lineWidth = 6;
        g.strokeStyle = '#5fd37a';
        g.beginPath();
        g.arc(cx, cy, target, 0, Math.PI * 2);
        g.stroke();
        g.strokeStyle = '#e53935';
        g.beginPath();
        g.arc(cx, cy, target + Math.max(0, 1 - t / DEFEND_TIME) * scale * 1.4, 0, Math.PI * 2);
        g.stroke();
      }
      // Bola.
      const bpos = ball ? { x: ball.x, y: ball.y } : { x: rivalTurn ? -3.4 : -d + 0.25, y: RELEASE_Y };
      g.fillStyle = '#e8711a';
      g.beginPath();
      g.arc(X(bpos.x), Y(bpos.y), Math.max(6, scale * 0.14), 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#5a2a0a';
      g.lineWidth = 1.5;
      g.stroke();
      if (phase !== 'pick') {
        g.fillStyle = '#17243d';
        g.font = '800 16px system-ui,sans-serif';
        g.textAlign = 'center';
        g.fillText(message, W / 2, 112);
      }
    }
  });
}
