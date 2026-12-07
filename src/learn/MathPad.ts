import { GRADES, makeProblem, type Problem, type Topic } from './Problems';
import { currentName, loadProfile, record, saveProfile, setGrade, type LearnProfile, type Medal } from './Profile';

// Ventana de retos con teclado numérico grande propio (nunca el del sistema).
// Fallar no castiga: primero sale una pista, al segundo fallo se explica cómo se hace y viene otro.

export interface SessionOpts {
  title: string;
  intro?: string;
  count: number; // aciertos para terminar (en contrarreloj, sin límite)
  topic?: Topic;
  make?: (level: number) => Problem;
  timed?: number; // segundos del contrarreloj amable
  finish: (r: SessionResult, profile: LearnProfile) => string; // da el premio y devuelve el texto
}

export interface SessionResult { solved: number; firstTry: number; done: boolean }

type Sound = (name: 'coin' | 'pickup' | 'place') => void;

export class MathPad {
  private readonly dialog = document.createElement('dialog');
  private resolve: ((r: SessionResult) => void) | null = null;
  private opts: SessionOpts | null = null;
  private profile: LearnProfile = loadProfile();
  private problem: Problem | null = null;
  private typed = '';
  private attempts = 0;
  private result: SessionResult = { solved: 0, firstTry: 0, done: false };
  private medals: Medal[] = [];
  private timeLeft = 0;
  private timer = 0;
  private paused = false;
  private waiting = false;
  private lockedElement: Element | null = null;
  private openedAt = 0;

  constructor(private readonly sound: Sound) {
    this.dialog.className = 'learn-pad';
    for (const name of ['pointerdown', 'pointerup', 'pointermove', 'click', 'keyup', 'touchstart']) {
      this.dialog.addEventListener(name, (e) => e.stopPropagation());
    }
    this.dialog.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (/^[0-9]$/.test(e.key)) this.press(e.key);
      else if (e.key === 'Backspace') this.press('⌫');
      else if (e.key === 'Enter') { e.preventDefault(); this.press('✔'); }
    });
    this.dialog.addEventListener('cancel', (e) => { e.preventDefault(); this.close(); });
    // Un toque que abre la ventana no debe pulsar también lo que aparece debajo del dedo.
    this.dialog.addEventListener('click', (e) => {
      if (performance.now() - this.openedAt < 400) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    document.body.appendChild(this.dialog);
    injectStyles();
  }

  get isOpen(): boolean {
    return this.dialog.open;
  }

  // Abre una sesión de retos. Pregunta el curso la primera vez.
  run(opts: SessionOpts): Promise<SessionResult> {
    if (this.isOpen) return Promise.resolve({ solved: 0, firstTry: 0, done: false });
    this.opts = opts;
    this.profile = loadProfile();
    this.result = { solved: 0, firstTry: 0, done: false };
    this.medals = [];
    this.open();
    return new Promise((resolve) => {
      this.resolve = resolve;
      if (!this.profile.grade) this.gradePicker(() => this.startSession());
      else this.startSession();
    });
  }

  // Cambiar el curso desde la Academia o el menú.
  chooseGrade(): Promise<void> {
    if (this.isOpen) return Promise.resolve();
    this.profile = loadProfile();
    this.opts = null;
    this.open();
    return new Promise((resolve) => this.gradePicker(() => { this.close(); resolve(); }));
  }

  // Ventana libre (Academia, estadísticas): el contenido lo pone quien llama.
  showCustom(build: (body: HTMLElement, close: () => void) => void): void {
    if (this.isOpen) return;
    this.opts = null;
    this.open();
    this.dialog.replaceChildren();
    const body = document.createElement('div');
    body.className = 'learn-custom';
    this.dialog.appendChild(body);
    build(body, () => this.close());
  }

  private open(): void {
    this.lockedElement = document.pointerLockElement;
    if (this.lockedElement) document.exitPointerLock();
    this.dialog.showModal();
    this.openedAt = performance.now();
  }

  close(): void {
    clearInterval(this.timer);
    if (this.dialog.open) this.dialog.close();
    const r = this.resolve;
    this.resolve = null;
    r?.(this.result);
  }

  private gradePicker(next: () => void): void {
    this.dialog.replaceChildren();
    const box = el('div', 'learn-grade');
    box.append(
      el('h2', '', `¡Hola, ${currentName()}! 👋`),
      el('p', '', '¿En qué curso estás? Así los retos serán de tu nivel. Luego se ajustan solos.'),
    );
    const row = el('div', 'learn-grade-row');
    for (const g of GRADES) {
      const b = button(`${g.label}<small>${g.ages}</small>`, 'learn-grade-btn', () => {
        setGrade(this.profile, g.grade);
        saveProfile(this.profile);
        next();
      });
      if (g.grade === this.profile.grade) b.classList.add('sel');
      row.appendChild(b);
    }
    box.appendChild(row);
    this.dialog.appendChild(box);
  }

  private startSession(): void {
    const o = this.opts!;
    clearInterval(this.timer);
    if (o.timed) {
      this.timeLeft = o.timed;
      this.timer = window.setInterval(() => {
        if (this.paused || !this.isOpen) return;
        this.timeLeft--;
        const t = this.dialog.querySelector('.learn-timer');
        if (t) t.textContent = `⏱ ${Math.max(0, this.timeLeft)}`;
        if (this.timeLeft <= 0) {
          clearInterval(this.timer);
          this.result.done = true;
          this.celebrate();
        }
      }, 1000);
    }
    this.nextProblem();
  }

  private nextProblem(): void {
    const o = this.opts!;
    this.problem = o.make ? o.make(this.profile.level) : makeProblem(this.profile.level, o.topic);
    this.typed = '';
    this.attempts = 0;
    this.waiting = false;
    this.paused = false;
    this.render();
  }

  private render(): void {
    const o = this.opts!, p = this.problem!;
    this.dialog.replaceChildren();
    const head = el('div', 'learn-head');
    head.appendChild(el('b', 'learn-title', o.title));
    head.appendChild(el('span', 'learn-chip', `Nivel ${this.profile.level}`));
    if (o.timed) head.appendChild(el('span', 'learn-chip learn-timer', `⏱ ${Math.max(0, this.timeLeft)}`));
    if (o.timed) head.appendChild(el('span', 'learn-chip', `✅ ${this.result.solved}`));
    else if (o.count > 1) {
      head.appendChild(el('span', 'learn-dots', Array.from({ length: o.count }, (_, i) => (i < this.result.solved ? '●' : '○')).join('')));
    }
    const close = button('✕', 'learn-x', () => this.close());
    close.setAttribute('aria-label', 'Cerrar');
    head.appendChild(close);

    const left = el('div', 'learn-left');
    if (o.intro && this.result.solved === 0 && this.attempts === 0) left.appendChild(el('p', 'learn-intro', o.intro));
    left.appendChild(el('p', 'learn-q', p.text));
    if (p.visual) {
      const v = el('div', 'learn-visual');
      v.innerHTML = p.visual;
      left.appendChild(v);
    }
    const ans = el('div', 'learn-answer');
    ans.append(el('span', 'learn-typed', this.typed || '?'), el('span', 'learn-unit', p.unit ?? ''));
    left.appendChild(ans);
    left.appendChild(el('p', 'learn-feedback', ''));
    const tools = el('div', 'learn-tools');
    tools.appendChild(button('💡 Pista', 'learn-hint', () => this.feedback(`💡 ${p.hint}`, 'hint')));
    left.appendChild(tools);

    const pad = el('div', 'learn-keys');
    for (const k of ['7', '8', '9', '4', '5', '6', '1', '2', '3', '⌫', '0', '✔']) {
      const b = button(k, k === '✔' ? 'learn-ok' : k === '⌫' ? 'learn-del' : '', () => this.press(k));
      if (k === '⌫') b.setAttribute('aria-label', 'Borrar');
      if (k === '✔') b.setAttribute('aria-label', 'Comprobar');
      pad.appendChild(b);
    }
    const body = el('div', 'learn-body');
    body.append(left, pad);
    this.dialog.append(head, body);
  }

  private feedback(text: string, kind: 'hint' | 'ok' | 'explain' | 'info'): void {
    const f = this.dialog.querySelector('.learn-feedback');
    if (!f) return;
    f.className = `learn-feedback ${kind}`;
    f.textContent = text;
  }

  private press(k: string): void {
    if (!this.problem || this.waiting || !this.dialog.querySelector('.learn-keys')) return;
    if (k === '⌫') this.typed = this.typed.slice(0, -1);
    else if (k === '✔') return this.check();
    else if (this.typed.length < 7) this.typed = (this.typed === '0' ? '' : this.typed) + k;
    const t = this.dialog.querySelector('.learn-typed');
    if (t) t.textContent = this.typed || '?';
  }

  private check(): void {
    const p = this.problem!;
    if (!this.typed) {
      this.feedback('Escribe tu respuesta con los números y pulsa ✔', 'info');
      return;
    }
    const value = Number(this.typed);
    if (value === p.answer) {
      const first = this.attempts === 0;
      const eff = record(this.profile, p.topic, first);
      saveProfile(this.profile);
      this.medals.push(...eff.medals);
      this.result.solved++;
      if (first) this.result.firstTry++;
      this.sound('coin');
      const extra = eff.levelUp ? ' ¡Subes de nivel! 🚀' : '';
      this.feedback(`${pick(['¡Correcto!', '¡Muy bien!', '¡Genial!', '¡Eso es!'])} 🎉${extra}`, 'ok');
      this.dialog.querySelector('.learn-answer')?.classList.add('right');
      this.waiting = true;
      setTimeout(() => {
        if (!this.isOpen || this.problem !== p) return;
        if (!this.opts!.timed && this.result.solved >= this.opts!.count) {
          this.result.done = true;
          this.celebrate();
        } else this.nextProblem();
      }, eff.levelUp ? 1500 : 1000);
      return;
    }
    this.attempts++;
    this.typed = '';
    const t = this.dialog.querySelector('.learn-typed');
    if (t) t.textContent = '?';
    const box = this.dialog.querySelector('.learn-answer');
    box?.classList.remove('shake');
    void (box as HTMLElement | null)?.offsetWidth;
    box?.classList.add('shake');
    if (this.attempts === 1) {
      this.feedback(`¡Casi! Prueba otra vez. 💡 ${p.hint}`, 'hint');
      return;
    }
    // Segundo fallo: se explica y se pasa a otro, sin quitar nada.
    const eff = record(this.profile, p.topic, false);
    saveProfile(this.profile);
    this.medals.push(...eff.medals);
    this.waiting = true;
    this.paused = true;
    const shown = this.dialog.querySelector('.learn-typed');
    if (shown) shown.textContent = String(p.answer);
    this.dialog.querySelector('.learn-answer')?.classList.add('reveal');
    this.feedback(`Mira cómo se hace: ${p.explain} La respuesta es ${p.answer}.${eff.levelDown ? ' Vamos con unos más fáciles.' : ''}`, 'explain');
    const keys = this.dialog.querySelector('.learn-keys');
    if (keys) {
      const next = button('Entendido, otro ▶', 'learn-next', () => this.nextProblem());
      keys.replaceChildren(next);
    }
  }

  private celebrate(): void {
    const o = this.opts!;
    clearInterval(this.timer);
    const text = o.finish(this.result, this.profile);
    saveProfile(this.profile);
    this.dialog.replaceChildren();
    const box = el('div', 'learn-end');
    box.append(el('div', 'learn-big', '🎉'), el('p', 'learn-q', text));
    if (this.medals.length) {
      box.appendChild(el('p', 'learn-medals', `Medallas nuevas: ${this.medals.map((m) => `${m.emoji} ${m.name}`).join(', ')}`));
    }
    box.appendChild(button('¡Genial! Seguir jugando', 'learn-next', () => this.close()));
    this.dialog.appendChild(box);
    this.sound('pickup');
  }
}

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export function button(html: string, cls: string, onTap: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  if (cls) b.className = cls;
  b.innerHTML = html;
  // click y no pointerdown: así un dedo que pasa por encima no lo pulsa sin querer.
  b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onTap(); });
  return b;
}

function injectStyles(): void {
  if (document.getElementById('learn-style')) return;
  const s = document.createElement('style');
  s.id = 'learn-style';
  s.textContent = `
  .learn-pad{box-sizing:border-box;width:min(96vw,860px);max-height:96vh;padding:12px 14px;border:0;border-radius:20px;
    background:#fffdf5;color:#172234;font-family:system-ui,sans-serif;font-size:18px;overflow:auto;touch-action:manipulation}
  .learn-pad::backdrop{background:rgba(10,20,35,.6)}
  .learn-pad button{font:inherit;touch-action:manipulation;cursor:pointer}
  .learn-head{display:flex;align-items:center;gap:8px;margin-bottom:8px}
  .learn-title{font-size:20px;flex:1;min-width:0}
  .learn-chip{background:#e3ecf7;border-radius:999px;padding:4px 10px;font-size:16px;font-weight:700;white-space:nowrap}
  .learn-dots{font-size:20px;letter-spacing:2px;color:#2e9d57}
  .learn-x{width:56px;height:56px;border-radius:14px;border:0;background:#e6e8ee;font-size:24px!important}
  .learn-body{display:grid;grid-template-columns:1fr auto;gap:14px;align-items:start}
  .learn-intro{margin:0 0 4px;font-size:16px;color:#5a6577}
  .learn-q{margin:0 0 8px;font-size:24px;font-weight:700;line-height:1.3}
  .learn-answer{display:inline-flex;align-items:baseline;gap:8px;min-width:150px;padding:4px 16px;border:3px solid #3d5afe;border-radius:14px;background:#fff;font-size:40px;font-weight:800}
  .learn-answer.right{border-color:#2e9d57;background:#e3f8e9}
  .learn-answer.reveal{border-color:#8b95a5;background:#eef1f6;color:#3d4a5c}
  .learn-answer.shake{animation:learn-shake .35s}
  @keyframes learn-shake{25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}
  .learn-unit{font-size:18px;font-weight:600;color:#5a6577}
  .learn-feedback{min-height:24px;margin:8px 0;font-size:18px;line-height:1.35;border-radius:12px}
  .learn-feedback.hint{background:#fff3c4;padding:6px 10px}
  .learn-feedback.ok{color:#1e7a3e;font-size:24px;font-weight:800}
  .learn-feedback.explain{background:#e3ecf7;padding:6px 10px}
  .learn-feedback.info{color:#5a6577}
  .learn-tools{display:flex;gap:8px}
  .learn-hint{min-height:56px;padding:0 18px;border-radius:14px;border:0;background:#ffe08a;font-weight:700}
  .learn-keys{display:grid;grid-template-columns:repeat(3,64px);grid-auto-rows:60px;gap:6px}
  .learn-keys button{border:0;border-radius:14px;background:#dfe6f3;font-size:28px;font-weight:800;color:#172234}
  .learn-keys button:active{background:#b9c7e6}
  .learn-keys .learn-ok{background:#2e9d57;color:#fff}
  .learn-keys .learn-del{background:#f3d9d9}
  .learn-keys .learn-next{grid-column:1/-1;grid-row:span 2}
  .learn-next{min-height:64px;padding:0 20px;border:0;border-radius:16px;background:#2e9d57;color:#fff;font-size:20px!important;font-weight:800}
  .learn-visual{margin:4px 0 10px}
  .learn-grid{display:grid;gap:2px;width:min(220px,100%);background:#6b4a2b;border:4px solid #c08a3e;border-radius:4px}
  .learn-grid span{background:#6dbb4f}
  .learn-frac{display:grid;gap:3px;width:200px;height:34px}
  .learn-frac span{background:#e6e8ee;border:2px solid #8b95a5;border-radius:4px}
  .learn-frac span.on{background:#ffb74d;border-color:#c77800}
  .learn-coins{display:flex;flex-wrap:wrap;gap:4px;max-width:330px}
  .learn-coin{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:50%;
    background:radial-gradient(#ffe27a,#d9a400);border:2px solid #a87b00;font-weight:800;font-size:16px}
  .learn-end,.learn-grade{text-align:center;padding:8px}
  .learn-big{font-size:56px}
  .learn-medals{font-size:18px;font-weight:700;color:#8a5a00}
  .learn-grade h2{margin:0 0 4px}
  .learn-grade p{margin:0 0 12px}
  .learn-grade-row{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
  .learn-grade-btn{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:110px;min-height:76px;
    border:0;border-radius:16px;background:#3d5afe;color:#fff;font-size:28px!important;font-weight:800}
  .learn-grade-btn small{font-size:16px;font-weight:600}
  .learn-grade-btn.sel{background:#f0a500;color:#172234}
  .learn-custom h2{margin:0 0 8px;font-size:24px}
  .learn-menu{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .learn-menu button{min-height:60px;border:0;border-radius:14px;background:#3d5afe;color:#fff;font-size:18px!important;font-weight:700;padding:4px 10px}
  .learn-menu button.alt{background:#e3ecf7;color:#172234}
  .learn-menu .wide{grid-column:1/-1}
  .learn-stats{font-size:17px;line-height:1.5}
  @media (max-height:500px){
    .learn-pad{padding:8px 12px}
    .learn-q{font-size:21px}
    .learn-keys{grid-auto-rows:56px;gap:5px}
    .learn-answer{font-size:34px}
    .learn-big{font-size:40px}
  }
  @media (max-height:340px){
    .learn-pad{padding:6px 10px;max-height:98vh}
    .learn-head{margin-bottom:4px}
    .learn-x{width:48px;height:48px}
    .learn-keys{grid-template-columns:repeat(3,58px);grid-auto-rows:48px;gap:4px}
    .learn-keys button{font-size:24px}
    .learn-q{font-size:19px;margin-bottom:4px}
    .learn-answer{font-size:28px;padding:2px 12px}
    .learn-hint{min-height:48px}
    .learn-feedback{font-size:16px;margin:4px 0}
    .learn-grade-btn{min-height:60px;min-width:96px}
  }
  `;
  document.head.appendChild(s);
}
