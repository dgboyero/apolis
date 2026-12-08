import { block, drawFigure, menuButton, pingPong } from './stage';
import type { GameEnv, Outcome } from './prizes';
import type { Medal } from '../stats';

// Judo amable: saludo, agarre, desequilibrio y proyección. Sin golpes de ningún tipo.
// Gana quien hace un ippon o suma dos waza-ari. El rival se elige por cinturón (más difícil, mejor medalla).
type Phase = 'pick' | 'bow1' | 'grip' | 'unbalance' | 'throw' | 'defend' | 'pause' | 'bow2' | 'end';

interface Level {
  belt: string;
  color: string;
  medal: Medal;
  gripPeriod: number;
  gripHalf: number;
  gripTimeout: number;
  leanWindow: number;
  throwPeriod: number;
  defendTime: number;
  attack: number; // probabilidad de que el rival ataque tras un fallo
}

const LEVELS: Level[] = [
  { belt: 'amarillo', color: '#ffd23f', medal: 'bronze', gripPeriod: 2.4, gripHalf: 0.16, gripTimeout: 4.5, leanWindow: 1.9, throwPeriod: 2.6, defendTime: 1.7, attack: 0.35 },
  { belt: 'naranja', color: '#ff8f1f', medal: 'silver', gripPeriod: 2.1, gripHalf: 0.13, gripTimeout: 3.6, leanWindow: 1.5, throwPeriod: 2.3, defendTime: 1.4, attack: 0.5 },
  { belt: 'verde', color: '#3fb950', medal: 'gold', gripPeriod: 1.8, gripHalf: 0.12, gripTimeout: 3, leanWindow: 1.2, throwPeriod: 2, defendTime: 1.15, attack: 0.55 },
];
const BOUT = 60;
const RIVALS = ['Kenta', 'Aiko', 'Taro'];

export function playJudo(env: GameEnv): Promise<Outcome | null> {
  const { api, stage } = env;
  return new Promise((resolve) => {
    let phase: Phase = 'pick';
    let level = LEVELS[0];
    let levelIndex = 0;
    let t = 0; // tiempo dentro de la fase
    let clock = BOUT;
    let golden = false;
    const score = { me: { waza: 0, ippon: false }, rival: { waza: 0, ippon: false } };
    let zone = 0.5; // centro de la zona buena de la barra
    let lean: -1 | 1 = 1;
    let bow = 0;
    let anim = { meLean: 0, rivalLean: 0, rivalDown: 0, meDown: 0, close: 0 };
    let banner = '';
    let after: Phase = 'grip';
    let ended = false;
    let winner: 'me' | 'rival' | null = null;
    let tries = 0;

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

    // Elección del rival.
    const card = stage.showCard('🥋 Judo amable', ['Saluda, agarra, desequilibra y proyecta. Sin golpes. Gana un ippon o dos waza-ari.']);
    const row = document.createElement('div');
    row.className = 'ol-row';
    LEVELS.forEach((lv, i) => {
      const b = menuButton('', 'ol-pick', () => start(i));
      b.dataset.ol = `belt${i}`;
      b.innerHTML = `<span class="ol-emoji">${['🟡', '🟠', '🟢'][i]}</span>Cinturón ${lv.belt}<small>${['Fácil', 'Normal', 'Difícil'][i]} · ${['bronce', 'plata', 'oro'][i]}</small>`;
      row.appendChild(b);
    });
    card.appendChild(row);

    function start(i: number): void {
      levelIndex = i;
      level = LEVELS[i];
      stage.hideCard();
      if (api.net.active) api.net.send('olimpiada', { k: 'start', n: api.playerName(), g: 'judo' });
      setPhase('bow1');
    }

    // Botones de cada fase.
    function controls(list: Array<[string, string, string, () => void]>): void {
      stage.clearControls();
      const mid = document.createElement('div');
      mid.className = 'ol-mid';
      for (const [text, cls, id, fn] of list) {
        const b = stage.pad(text, cls, fn);
        b.dataset.ol = id;
        b.style.minWidth = '150px';
        mid.appendChild(b);
      }
      stage.controls.appendChild(mid);
    }

    function setPhase(p: Phase): void {
      phase = p;
      t = 0;
      if (p === 'bow1' || p === 'bow2') {
        bow = 0;
        banner = p === 'bow1' ? 'Saluda a tu rival para empezar' : 'Saluda para terminar';
        controls([['🙇 Saludar', 'ol-go', 'bow', () => { if (bow === 0) bow = 0.01; }]]);
      } else if (p === 'grip') {
        zone = 0.25 + Math.random() * 0.5;
        banner = '✋ Agarra el judogi cuando la marca esté en verde';
        anim.close = 0;
        controls([['✋ Agarrar', 'ol-go', 'grip', grip]]);
      } else if (p === 'unbalance') {
        lean = Math.random() < 0.5 ? -1 : 1;
        banner = 'Desequilibra: lleva al rival hacia donde se inclina';
        controls([['⬅️ Izquierda', 'ol-blue', 'left', () => push(-1)], ['Derecha ➡️', 'ol-blue', 'right', () => push(1)]]);
      } else if (p === 'throw') {
        zone = 0.3 + Math.random() * 0.4;
        banner = '🤸 Proyecta: centro dorado ippon, verde waza-ari';
        controls([['🤸 Proyectar', 'ol-go', 'throw', throwIt]]);
      } else if (p === 'defend') {
        banner = '🛡️ ¡El rival intenta proyectarte! Defiende cuando el aro toque el círculo';
        controls([['🛡️ Defender', 'ol-red', 'defend', defend]]);
      } else if (p === 'pause') {
        stage.clearControls();
      }
    }

    // Con lag: el valor en el instante del toque.
    const gripValue = (lag = 0) => pingPong(t + lag, level.gripPeriod);
    const throwValue = (lag = 0) => pingPong(t + lag, level.throwPeriod);
    const ring = (lag = 0) => Math.max(0, 1 - (t + lag) / level.defendTime);

    function grip(): void {
      if (phase !== 'grip') return;
      if (Math.abs(gripValue(stage.lag()) - zone) <= level.gripHalf) {
        api.sound('pickup');
        anim.close = 1;
        setPhase('unbalance');
      } else {
        stage.say('¡Se escapa!');
        missed();
      }
    }

    function push(dir: -1 | 1): void {
      if (phase !== 'unbalance') return;
      if (dir === lean) {
        stage.say('¡Desequilibrado!');
        setPhase('throw');
      } else {
        stage.say('Se recupera');
        missed();
      }
    }

    function throwIt(): void {
      if (phase !== 'throw') return;
      const d = Math.abs(throwValue(stage.lag()) - zone);
      if (d <= 0.07) score.me.ippon = true;
      else if (d <= 0.19) score.me.waza++;
      else { stage.say('No sale la proyección'); missed(); return; }
      api.sound('land');
      anim.rivalDown = 0.01;
      scored('me', score.me.ippon ? '¡IPPON!' : '¡Waza-ari!');
    }

    function defend(): void {
      if (phase !== 'defend') return;
      const r = ring(stage.lag());
      if (r <= 0.3) {
        stage.say('¡Bien defendido!');
        api.sound('pickup');
        pause('grip', 0.8);
      } else rivalScores();
    }

    function rivalScores(): void {
      if (levelIndex === 2 && Math.random() < 0.2) score.rival.ippon = true;
      else score.rival.waza++;
      anim.meDown = 0.01;
      api.sound('land');
      scored('rival', score.rival.ippon ? 'Ippon del rival' : 'Waza-ari del rival');
    }

    // Tras un fallo a veces ataca el rival.
    function missed(): void {
      tries++;
      if (Math.random() < level.attack) pause('defend', 0.5);
      else pause('grip', 0.6);
    }

    function scored(who: 'me' | 'rival', text: string): void {
      banner = text;
      stage.say(text, 1.4);
      const s = score[who];
      if (s.ippon || s.waza >= 2 || golden) {
        winner = who;
        pause('bow2', 1.6);
      } else pause('grip', 1.6);
    }

    function pause(next: Phase, seconds: number): void {
      after = next;
      setPhase('pause');
      t = -seconds;
    }

    function outcome(): Outcome {
      const won = winner === 'me';
      return {
        medal: won ? level.medal : null,
        title: won ? `¡Ganas al cinturón ${level.belt}!` : 'Esta vez gana el rival',
        lines: [won ? (score.me.ippon ? 'Con un ippon perfecto.' : 'Con dos waza-ari.') : 'Agarra en verde y defiende cuando el aro toque el círculo.',
          'Os dais la mano: ¡buen combate!'],
        record: won ? { value: levelIndex + 1, better: 'high', text: (v) => `cinturón ${LEVELS[v - 1].belt}` } : undefined,
      };
    }

    env.debug(() => ({ game: 'judo', phase, t, gripPeriod: level.gripPeriod, throwPeriod: level.throwPeriod, defendTime: level.defendTime, grip: gripValue(), throwV: throwValue(), zone, gripHalf: level.gripHalf, lean, ring: ring(),
      me: { ...score.me }, rival: { ...score.rival }, winner, clock, golden, tries }));

    stage.setTick((dt) => {
      t += dt;
      // Reloj del combate (no corre durante los saludos).
      if (phase === 'grip' || phase === 'unbalance' || phase === 'throw' || phase === 'defend') {
        if (!golden) clock -= dt;
        if (!golden && clock <= 0) {
          clock = 0;
          const a = score.me.waza, b = score.rival.waza;
          if (a !== b) { winner = a > b ? 'me' : 'rival'; banner = '¡Tiempo!'; pause('bow2', 1.2); }
          else { golden = true; stage.say('Punto de oro: el siguiente punto gana', 2); }
        }
      }
      if (phase === 'grip' && t > level.gripTimeout) { stage.say('El rival agarra primero'); pause('defend', 0.4); }
      if (phase === 'unbalance' && t > level.leanWindow) { stage.say('Se recupera'); missed(); }
      if (phase === 'defend' && t > level.defendTime) rivalScores();
      if (phase === 'pause' && t >= 0) {
        anim = { meLean: 0, rivalLean: 0, rivalDown: 0, meDown: 0, close: 0 };
        setPhase(after);
      }
      if ((phase === 'bow1' || phase === 'bow2') && bow > 0) {
        bow += dt;
        if (bow > 1.3) {
          if (phase === 'bow1') { api.sound('bell'); stage.say('¡Hajime! ¡A empezar!'); setPhase('grip'); }
          else { phase = 'end'; finish(outcome()); return; }
        }
      }
      if (anim.rivalDown > 0) anim.rivalDown = Math.min(1, anim.rivalDown + dt * 2.2);
      if (anim.meDown > 0) anim.meDown = Math.min(1, anim.meDown + dt * 2.2);
      anim.rivalLean = phase === 'unbalance' ? lean * Math.min(0.35, t * 0.8) : anim.rivalLean * 0.9;
      const mark = (s: { waza: number; ippon: boolean }) => (s.ippon ? 'IPPON' : `${'●'.repeat(s.waza)}${'○'.repeat(2 - s.waza)}`);
      stage.setChips([
        phase === 'pick' ? '🥋 Judo' : golden ? '⏱️ Punto de oro' : `⏱️ ${Math.ceil(clock)} s`,
        `🙂 Tú ${mark(score.me)}`,
        `${['🟡', '🟠', '🟢'][levelIndex]} ${RIVALS[levelIndex]} ${mark(score.rival)}`,
      ]);
      draw();
    });

    function bar(y: number, value: number, center: number, half: number, gold = 0): void {
      const g = stage.g;
      const W = stage.w;
      const x0 = W * 0.22, bw = W * 0.56;
      block(g, x0 - 3, y - 3, bw + 6, 28, '#17243d');
      g.fillStyle = '#e9e2cf';
      g.fillRect(x0, y, bw, 22);
      g.fillStyle = '#5fd37a';
      g.fillRect(x0 + bw * (center - half), y, bw * half * 2, 22);
      if (gold) { g.fillStyle = '#ffc800'; g.fillRect(x0 + bw * (center - gold), y, bw * gold * 2, 22); }
      g.fillStyle = '#17243d';
      g.fillRect(x0 + bw * value - 3, y - 6, 6, 34);
    }

    function draw(): void {
      const g = stage.g, W = stage.w, H = stage.h;
      // Pabellón: pared, ventanas y tatami.
      g.fillStyle = '#c9b48d';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#9be7ff';
      for (let x = 30; x < W; x += 120) g.fillRect(x, 70, 70, 26);
      const floor = H - 92;
      block(g, 0, floor, W, H - floor, '#2f7d6d');
      block(g, W * 0.12, floor, W * 0.76, 14, '#c2aa5c');
      const s = Math.min(150, (floor - 110) * 1.05);
      const cx = W / 2;
      const gap = phase === 'bow1' || phase === 'bow2' || phase === 'pick' ? s * 0.75 : anim.close ? s * 0.32 : s * 0.45;
      const bowAmt = (phase === 'bow1' || phase === 'bow2') && bow > 0 ? Math.sin(Math.min(1, bow / 1.3) * Math.PI) : 0;
      const armUp = phase === 'grip' || phase === 'unbalance' || phase === 'throw' || phase === 'defend' ? 0.45 : 0;
      // Tú a la izquierda (judogi blanco), el rival a la derecha (judogi azul). Al caer se quedan tumbados, sin golpes.
      drawFigure(g, { x: cx - gap, y: floor, s, body: '#f7f7f7', belt: api.playerColor, face: 1, arms: armUp, bow: bowAmt,
        lean: -anim.meDown * 1.45 });
      drawFigure(g, { x: cx + gap, y: floor, s, body: '#2e6fd8', belt: level.color, face: -1, arms: armUp, bow: bowAmt,
        lean: anim.rivalDown * 1.45 + anim.rivalLean });
      g.textAlign = 'center';
      g.font = '800 16px system-ui,sans-serif';
      g.fillStyle = '#17243d';
      if (phase !== 'pick') g.fillText(banner, W / 2, 118);
      if (phase === 'grip') bar(64, pingPong(t, level.gripPeriod), zone, level.gripHalf);
      if (phase === 'throw') bar(64, pingPong(t, level.throwPeriod), zone, 0.19, 0.07);
      if (phase === 'unbalance') {
        g.font = `900 ${Math.round(s * 0.4)}px system-ui,sans-serif`;
        g.fillText(lean < 0 ? '⬅️' : '➡️', cx + gap, floor - s * 1.2);
        const left = Math.max(0, 1 - t / level.leanWindow);
        block(g, W * 0.3, 70, W * 0.4 * left, 12, '#ffcb3d');
      }
      if (phase === 'defend') {
        const target = s * 0.32;
        const r = target + ring() * s * 0.8;
        g.lineWidth = 6;
        g.strokeStyle = '#5fd37a';
        g.beginPath();
        g.arc(cx - gap, floor - s * 0.55, target, 0, Math.PI * 2);
        g.stroke();
        g.strokeStyle = '#e53935';
        g.beginPath();
        g.arc(cx - gap, floor - s * 0.55, r, 0, Math.PI * 2);
        g.stroke();
      }
    }
  });
}
