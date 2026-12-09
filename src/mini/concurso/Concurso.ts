import type { MiniApi } from '../Minis';
import type { Medal } from '../stats';
import { MEDAL_EMOJI } from '../stats';
import { button, debugHook, openShell, prize, record, shuffle, sleep } from '../common/shell';
import { PID } from '../common/invite';
import { QUESTIONS } from '../quiz/questions';
import { makeProblem } from '../../learn/Problems';
import { takeInvite, type SharedQuestion } from './link';

// Concurso de preguntas: rondas de 10 (cultura del banco y mates del nivel del perfil), comodines
// de 50 por ciento y pista, puntos con racha y medalla. Con amigos, las mismas preguntas a la vez y marcador.

interface Q { text: string; options: string[]; answer: number; hint: string; fact: string; math: boolean }
const TIME = 20;
const MATH_AT = new Set([2, 5, 8]);

const CSS = `
.mini2-concurso .qz { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 8px; padding: 6px 12px 8px; }
.mini2-concurso .qz-time { height: 8px; border-radius: 4px; background: #34495e; overflow: hidden; flex: 0 0 8px; }
.mini2-concurso .qz-time i { display: block; height: 100%; background: #f1c40f; }
.mini2-concurso .qz-q { flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; text-align: center; font-size: 21px; font-weight: 800; line-height: 1.2; overflow: hidden; }
.mini2-concurso .qz-opts { display: flex; gap: 10px; flex: 0 0 auto; }
.mini2-concurso .qz-opt { flex: 1; min-height: 64px; font-size: 18px; background: #3d5a80; line-height: 1.15; }
.mini2-concurso .qz-opt.ok { background: #27ae60; }
.mini2-concurso .qz-opt.bad { background: #c0392b; }
.mini2-concurso .qz-opt.gone { visibility: hidden; }
.mini2-concurso .qz-bottom { display: flex; gap: 10px; align-items: center; flex: 0 0 auto; }
.mini2-concurso .qz-note { flex: 1; font-size: 15px; font-weight: 600; line-height: 1.2; min-height: 36px; display: flex; align-items: center; overflow: hidden; }
.mini2-concurso .qz-streak { font-size: 18px; font-weight: 800; white-space: nowrap; }
`;

function levelsFor(math: number): number[] {
  return math <= 4 ? [1, 2] : math <= 8 ? [1, 2, 3] : [2, 3];
}

function mathQ(level: number): SharedQuestion {
  const p = makeProblem(level);
  const a = p.answer;
  const set = new Set<number>([a]);
  const deltas = shuffle([1, 2, 10, -1, -2, -10, 5, -5, 3, -3]);
  for (const d of deltas) {
    if (set.size >= 3) break;
    const v = a + d;
    if (v >= 0) set.add(v);
  }
  for (let v = a + 4; set.size < 3; v++) set.add(v);
  const unit = p.unit ? ` ${p.unit}` : '';
  const opts = shuffle([...set]).map((v) => `${v}${unit}`);
  return { text: p.text, options: opts, answer: opts.indexOf(`${a}${unit}`), hint: p.hint };
}

// Diez preguntas para compartir: índices del banco y mates ya resueltas.
function makeSet(api: MiniApi): SharedQuestion[] {
  const levels = levelsFor(api.mathLevel());
  const pool = shuffle(QUESTIONS.map((q, i) => ({ q, i })).filter(({ q }) => levels.includes(q.level)));
  const out: SharedQuestion[] = [];
  let k = 0;
  for (let n = 0; n < 10; n++) out.push(MATH_AT.has(n) ? mathQ(api.mathLevel()) : { c: pool[k++].i });
  return out;
}

function toQ(s: SharedQuestion): Q | null {
  if (typeof s.c === 'number') {
    const q = QUESTIONS[s.c];
    if (!q) return null;
    // Las opciones se barajan para que la buena no esté siempre en el mismo sitio.
    const order = shuffle([0, 1, 2]);
    return { text: q.q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer), hint: q.fact, fact: q.fact, math: false };
  }
  if (typeof s.text === 'string' && Array.isArray(s.options) && s.options.length === 3 && typeof s.answer === 'number') {
    return { text: s.text, options: s.options.map(String), answer: s.answer, hint: String(s.hint ?? ''), fact: '', math: true };
  }
  return null;
}

export async function play(api: MiniApi, arg?: string): Promise<void> {
  const shell = openShell('concurso', '🎤 Concurso');
  const css = document.createElement('style');
  css.textContent = CSS;
  shell.root.appendChild(css);
  const view = document.createElement('div');
  view.className = 'qz';
  view.innerHTML = `<div class="qz-time"><i></i></div><div class="qz-q"></div><div class="qz-opts"></div><div class="qz-bottom"><div class="qz-note"></div><div class="qz-streak"></div></div>`;
  const bar = view.querySelector<HTMLElement>('.qz-time i')!;
  const qEl = view.querySelector<HTMLElement>('.qz-q')!;
  const optsEl = view.querySelector<HTMLElement>('.qz-opts')!;
  const note = view.querySelector<HTMLElement>('.qz-note')!;
  const streakEl = view.querySelector<HTMLElement>('.qz-streak')!;
  const half = button('✂️ 50 %', 'qz-half', true);
  const hintB = button('💡 Pista', 'qz-hint', true);
  view.querySelector('.qz-bottom')!.prepend(half, hintB);
  let exited = false;
  shell.onExit(() => { exited = true; });

  const st = { i: 0, total: 10, phase: 'start', correct: 0, points: 0, streak: 0, bestStreak: 0, used50: false, usedHint: false, removed: [] as number[], answer: -1, mode: 'solo', others: {} as Record<string, { name: string; points: number; i: number; done: boolean }> };
  debugHook({ state: () => ({ ...st, removed: [...st.removed], others: { ...st.others } }) });

  // Con amigos: mismas preguntas y marcador.
  let gid = '';
  let set: SharedQuestion[] = [];
  const offNet = api.net.on('concurso', (from, d) => {
    if (d.t !== 'score' || d.gid !== gid || typeof d.pid !== 'string' || d.pid === PID) return;
    // Seguridad: cada jugador ocupa una sola plaza, la de su conexión (from lo pone el anfitrión, no el que manda),
    // como mucho 4 amigos y puntos acotados. Los premios de cada uno salen de sus propias respuestas.
    if (!from || from.length > 128) return;
    const key = `p:${from}`;
    if (!Object.prototype.hasOwnProperty.call(st.others, key) && Object.keys(st.others).length >= 4) return;
    const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
    const name = typeof d.name === 'string' ? d.name.slice(0, 16) : 'Amigo';
    st.others[key] = { name, points: int(d.points, 1000), i: int(d.i, 10), done: d.done === true };
  });
  const sendScore = (done: boolean) => {
    if (st.mode === 'friends') api.net.send('concurso', { t: 'score', gid, pid: PID, name: api.net.myName(), points: st.points, i: st.i, done });
  };
  const board = (): string => Object.values(st.others).map((o) => `${o.name} ${o.points}`).join(' · ');

  try {
    let invite = arg === 'join' ? takeInvite() : null;
    for (;;) {
      if (invite) {
        gid = invite.gid;
        set = invite.qs;
        st.others = {};
        st.mode = 'friends';
        const from = invite.name;
        invite = null;
        const go = await shell.card(`Concurso de ${from}`, ['Las mismas 10 preguntas para todos. ¡A ver quién suma más!'], [{ id: 'go', label: '¡Empezar!' }]);
        if (go === 'exit') break;
      } else {
        const btns = [{ id: 'solo', label: '🙂 Solo' }];
        if (api.net.active) btns.push({ id: 'friends', label: '👫 Con amigos' });
        const m = await shell.card('Concurso de preguntas', ['10 preguntas de cultura y de mates. Contesta rápido para sumar más.', 'Si aciertas seguidas, ¡racha! Tienes un 50 % y una pista por ronda.'], btns);
        if (m === 'exit') break;
        set = makeSet(api);
        st.mode = m;
        st.others = {};
        if (m === 'friends') {
          gid = `${PID}${Date.now().toString(36)}`;
          api.net.send('concurso', { t: 'invite', gid, name: api.net.myName(), qs: set });
          api.say('Invitación enviada a tus amigos');
        }
      }
      const qs = set.map(toQ).filter((q): q is Q => !!q);
      Object.assign(st, { i: 0, total: qs.length, correct: 0, points: 0, streak: 0, used50: false, usedHint: false });
      shell.body.appendChild(view);
      for (; st.i < qs.length && !exited; st.i++) {
        const q = qs[st.i];
        st.phase = 'question';
        st.removed = [];
        st.answer = q.answer;
        qEl.textContent = `${q.math ? '🔢 ' : ''}${q.text}`;
        note.textContent = '';
        streakEl.textContent = st.streak >= 2 ? `🔥 Racha ${st.streak}` : '';
        half.disabled = st.used50;
        hintB.disabled = st.usedHint;
        const opts = q.options.map((o, k) => {
          const b = button(o, 'qz-opt');
          b.dataset.opt = String(k);
          return b;
        });
        optsEl.replaceChildren(...opts);
        const picked = await new Promise<number>((resolve) => {
          const t0 = performance.now();
          let raf = 0;
          const finish = (v: number) => { cancelAnimationFrame(raf); resolve(v); };
          const tick = () => {
            const left = TIME - (performance.now() - t0) / 1000;
            bar.style.width = `${Math.max(0, (left / TIME) * 100)}%`;
            shell.info.textContent = `Pregunta ${st.i + 1}/${qs.length}  ·  ${st.points} puntos${board() ? '  ·  ' + board() : ''}`;
            if (exited) return finish(-2);
            if (left <= 0) return finish(-1);
            raf = requestAnimationFrame(tick);
          };
          raf = requestAnimationFrame(tick);
          opts.forEach((b, k) => b.addEventListener('click', () => finish(k + 100 * Math.max(0, Math.ceil(TIME - (performance.now() - t0) / 1000)))));
          half.onclick = () => {
            if (st.used50) return;
            st.used50 = true;
            half.disabled = true;
            const wrong = opts.map((_, k) => k).filter((k) => k !== q.answer);
            const k = wrong[Math.floor(Math.random() * wrong.length)];
            st.removed.push(k);
            opts[k].classList.add('gone');
          };
          hintB.onclick = () => {
            if (st.usedHint) return;
            st.usedHint = true;
            hintB.disabled = true;
            note.textContent = `💡 ${q.hint || 'Lee la pregunta despacio.'}`;
          };
        });
        if (picked === -2) break;
        const choice = picked < 0 ? -1 : picked % 100;
        const secs = picked < 0 ? 0 : Math.floor(picked / 100);
        st.phase = 'feedback';
        opts.forEach((b) => { b.disabled = true; });
        opts[q.answer].classList.add('ok');
        if (choice === q.answer) {
          st.correct++;
          st.streak++;
          st.bestStreak = Math.max(st.bestStreak, st.streak);
          const gain = Math.round((100 + secs * 5) * (st.streak >= 3 ? 1.5 : 1));
          st.points += gain;
          api.sound('coin');
          note.textContent = `¡Bien! +${gain}${st.streak >= 3 ? ' (racha x1,5)' : ''}${q.fact ? '. ' + q.fact : ''}`;
        } else {
          if (choice >= 0) opts[choice].classList.add('bad');
          st.streak = 0;
          api.sound('hurt');
          note.textContent = `${choice < 0 ? '¡Se acabó el tiempo!' : '¡Oh!'} Era «${q.options[q.answer]}».${q.fact ? ' ' + q.fact : ''}`;
        }
        streakEl.textContent = st.streak >= 2 ? `🔥 Racha ${st.streak}` : '';
        sendScore(false);
        await sleep(2200);
      }
      if (exited) break;
      st.phase = 'end';
      view.remove();
      sendScore(true);
      // Con amigos se espera un poco a que acaben los demás.
      if (st.mode === 'friends') {
        for (let w = 0; w < 30 && Object.values(st.others).some((o) => !o.done); w++) {
          shell.info.textContent = `Esperando a tus amigos… ${board()}`;
          await sleep(1000);
          if (exited) break;
        }
        if (exited) break;
      }
      const medal: Medal | null = st.correct >= 9 ? 'gold' : st.correct >= 7 ? 'silver' : st.correct >= 5 ? 'bronze' : null;
      const bestPts = record(api, 'concurso', st.points);
      const bestStreak = record(api, 'concurso.racha', st.bestStreak);
      const lines = [`${st.correct} de ${qs.length} aciertos, ${st.points} puntos${bestPts ? ' (¡récord!)' : ''}`, `Mejor racha: ${st.bestStreak}${bestStreak ? ' (¡récord!)' : ''}`];
      if (st.mode === 'friends') {
        const all = [{ name: 'Tú', points: st.points }, ...Object.values(st.others)].sort((a, b) => b.points - a.points);
        lines.push(`Clasificación: ${all.map((o, k) => `${k + 1}º ${o.name} ${o.points}`).join(', ')}`);
      }
      if (medal) {
        lines.push(...prize(api, 'concurso', medal, st.correct * 2 + (medal === 'gold' ? 10 : 0)));
        if (medal === 'gold' && api.unlock('hat_wizard')) lines.push('Premio nuevo: 🧙 Sombrero de mago');
        api.family('chapter');
      } else {
        lines.push('Necesitas 5 aciertos para la medalla de bronce. ¡Prueba otra vez!');
        api.saveStats();
      }
      const again = await shell.card(medal ? '¡Concurso terminado!' : '¡Casi!', lines, [{ id: 'again', label: 'Otra vez' }, { id: 'out', label: 'Salir', alt: true }], medal ? MEDAL_EMOJI[medal] : '');
      if (again !== 'again') break;
      gid = '';
    }
  } finally {
    offNet();
    shell.close();
  }
}
