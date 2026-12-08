import { debugHook } from '../game/debugHook';
import { arenaFor, auraColor, FightNotice, newFeats, paintArena, type Arena } from './FightPlus';

type FightResult = 'win' | 'lose' | 'quit';
type FightOptions = {
  enemyName: string;
  enemyColor: string;
  enemyLevel: 1 | 2 | 3;
  playerName: string;
  playerColor: string;
  dim?: number; // dimensión donde se lucha: cambia el escenario (sin ella, el de siempre)
  bonusHealth?: number; // vida extra (poción de las aventuras)
};

type Attack = 'punch' | 'kick' | 'star';
type Control = 'left' | 'right' | 'jump' | 'guard' | 'dodge' | Attack;
type Pose = 'idle' | 'walk' | 'jump' | 'guard' | 'hurt' | 'victory' | Attack;

type Swing = {
  kind: Attack;
  age: number;
  checked: boolean;
  bonus?: number; // más daño: tercer golpe del combo o supergolpe
};

type Fighter = {
  x: number;
  height: number;
  velocity: number;
  direction: 1 | -1;
  health: number;
  maxHealth: number;
  charge: number;
  stun: number;
  guard: boolean;
  walking: boolean;
  swing: Swing | null;
  color: string;
};

const WIDTH = 640;
const HEIGHT = 300;
const FLOOR = 252;
const ROUND_SECONDS = 60;
const INTRO_SECONDS = 3.55;
const STEP = 1 / 120;
// Esquiva: un saltito atrás sin daño. Si el rival ataca justo antes o durante la esquiva, contraataque.
const DODGE_SECONDS = 0.45;
const DODGE_COOLDOWN = 0.75;
const COUNTER_BEFORE = 0.35;
// Combo fácil: tres puñetazos seguidos (sin esperar más de 1,2 s entre uno y otro).
const COMBO_GAP = 1.2;

const attacks = {
  punch: { reach: 68, height: 45, impact: 0.13, duration: 0.32, damage: 13 },
  kick: { reach: 94, height: 55, impact: 0.23, duration: 0.47, damage: 18 },
  star: { reach: 183, height: 94, impact: 0.30, duration: 0.66, damage: 37 },
} satisfies Record<Attack, {
  reach: number;
  height: number;
  impact: number;
  duration: number;
  damage: number;
}>;

// Ajustado para niños de 9 años con el dedo en el móvil: antes el nivel 3 (Rey Gruñón) ganaba en 7 segundos
// y el 2 (Guardián) casi siempre. Probado con tests/e2e/suites/luchaclasica.cjs.
const levels = {
  1: { health: 70, speed: 95, delay: 0.70, attack: 0.38, guard: 0.06, damage: 0.32 },
  2: { health: 80, speed: 110, delay: 0.60, attack: 0.45, guard: 0.12, damage: 0.40 },
  3: { health: 90, speed: 125, delay: 0.50, attack: 0.50, guard: 0.18, damage: 0.50 },
} as const;

const keyControls = new Map<string, Control>([
  ['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowUp', 'jump'],
  ['KeyZ', 'punch'], ['KeyX', 'kick'], ['KeyC', 'guard'], ['KeyV', 'star'], ['KeyB', 'dodge'],
]);

const styles = `
.apolis-fight[open] {
  position: fixed; inset: 0; box-sizing: border-box;
  width: 100%; height: 100%; max-width: none; max-height: none;
  margin: 0; border: 0; color: #fff; background: #193047;
  display: grid; grid-template-rows: auto minmax(0, 1fr) auto;
  padding: max(4px, env(safe-area-inset-top)) max(4px, env(safe-area-inset-right))
    max(4px, env(safe-area-inset-bottom)) max(4px, env(safe-area-inset-left));
  gap: 4px; overflow: hidden; overscroll-behavior: contain;
}
.apolis-fight::backdrop { background: #193047; }
.apolis-fight button {
  box-sizing: border-box; min-width: 56px; min-height: 56px;
  padding: 4px; border: 2px solid #94bccb; border-radius: 12px;
  background: #254961; color: #fff; font: 700 16px system-ui, sans-serif;
  touch-action: none; cursor: pointer;
}
.apolis-fight button:focus-visible { outline: 3px solid #ffe17c; outline-offset: -5px; }
.apolis-fight button[data-held="true"] { background: #447990; }
.apolis-fight button[data-ready="true"] { background: #ffe17c; border-color: #ffe17c; color: #233147; }
.apolis-fight .fight-header {
  display: grid; grid-template-columns: minmax(0, 1fr) 3ch minmax(0, 1fr) auto;
  gap: 4px; align-items: center;
}
.apolis-fight .fight-name {
  display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: clamp(12px, 2.8vw, 18px); font-weight: 800;
}
.apolis-fight .fight-clock { text-align: center; font-weight: 900; font-variant-numeric: tabular-nums; }
.apolis-fight progress {
  display: block; width: 100%; height: 13px; accent-color: #a9e77d;
}
.apolis-fight .fight-enemy { text-align: right; }
.apolis-fight .fight-enemy progress { accent-color: #ffac87; }
.apolis-fight .fight-stage { position: relative; min-height: 0; overflow: hidden; background: #75c4d4; }
.apolis-fight canvas { position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; }
.apolis-fight .fight-count {
  position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none;
  font-size: clamp(28px, 9vmin, 76px); font-weight: 900;
  color: #fff5cd; text-shadow: 0 3px 0 #193047, 0 0 8px #193047;
}
.apolis-fight .fight-controls {
  display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 4px;
}
.apolis-fight .fight-pad { display: grid; grid-auto-flow: column; gap: 4px; }
.apolis-fight .fight-pad button {
  width: clamp(56px, 10vw, 78px); height: clamp(56px, 12vmin, 78px); font-size: 24px;
}
.apolis-fight .fight-actions { min-width: 0; }
.apolis-fight .fight-actions .fight-pad { grid-template-columns: repeat(2, auto); grid-auto-flow: row; }
.apolis-fight .fight-charge { display: block; font-size: 13px; font-weight: 700; }
.apolis-fight .fight-charge progress { height: 10px; accent-color: #ffe17c; margin-bottom: 4px; }
.apolis-fight .fight-card {
  position: absolute; z-index: 1; inset: 0; box-sizing: border-box;
  display: grid; place-content: center; justify-items: center; gap: 12px;
  padding: 12px; text-align: center; background: #14283cdb;
}
.apolis-fight .fight-card h2 { margin: 0; font-size: clamp(24px, 7vmin, 54px); }
.apolis-fight .fight-card button { padding-inline: 16px; }
.apolis-fight .fight-choices { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.apolis-fight [hidden] { display: none !important; }
@media (orientation: landscape) and (min-width: 520px) {
  .apolis-fight .fight-actions .fight-pad { grid-template-columns: repeat(5, auto); }
}
`;

function makeDialog(label: string): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = 'apolis-fight';
  dialog.setAttribute('aria-label', label);
  const style = document.createElement('style');
  style.textContent = styles;
  dialog.append(style);
  return dialog;
}

function makeButton(text: string, label = text): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.setAttribute('aria-label', label);
  return button;
}

function makeMeter(label: string, max: number, value: number): HTMLProgressElement {
  const meter = document.createElement('progress');
  meter.setAttribute('aria-label', label);
  meter.max = max;
  meter.value = value;
  return meter;
}

function releasePointerLock(): void {
  if (document.pointerLockElement) document.exitPointerLock();
}

export function askToFight(enemyName: string): Promise<boolean> {
  const dialog = makeDialog(`¿Luchar contra ${enemyName}?`);
  const card = document.createElement('div');
  card.className = 'fight-card';
  const heading = document.createElement('h2');
  heading.textContent = `¿Luchar contra ${enemyName}?`;
  const choices = document.createElement('div');
  choices.className = 'fight-choices';
  const accept = makeButton('Luchar');
  const decline = makeButton('Ahora no');
  decline.autofocus = true;
  choices.append(accept, decline);
  card.append(heading, choices);
  dialog.append(card);
  return new Promise<boolean>((resolve) => {
    const finish = (accepted: boolean): void => {
      dialog.close();
      dialog.remove();
      resolve(accepted);
    };
    accept.addEventListener('click', () => finish(true));
    decline.addEventListener('click', () => finish(false));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(false);
    });
    releasePointerLock();
    document.body.append(dialog);
    dialog.showModal();
  });
}

function makeFighter(x: number, direction: 1 | -1, health: number, color: string, fallback: string): Fighter {
  return {
    x, height: 0, velocity: 0, direction, health, maxHealth: health, charge: 0,
    stun: 0, guard: false, walking: false, swing: null,
    color: CSS.supports('color', color) ? color : fallback,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function beginAttack(fighter: Fighter, kind: Attack): boolean {
  if (fighter.stun > 0 || fighter.swing || fighter.guard) return false;
  if (kind === 'star') {
    if (fighter.charge < 100) return false;
    fighter.charge = 0;
  }
  fighter.swing = { kind, age: 0, checked: false };
  return true;
}

function advanceFighter(fighter: Fighter, dt: number): void {
  fighter.stun = Math.max(0, fighter.stun - dt);
  if (fighter.height > 0 || fighter.velocity > 0) {
    fighter.height = Math.max(0, fighter.height + fighter.velocity * dt);
    fighter.velocity = fighter.height > 0 ? fighter.velocity - 860 * dt : 0;
  }
}

function getHit(attacker: Fighter, target: Fighter, dt: number): Attack | null {
  const swing = attacker.swing;
  if (!swing) return null;
  const attack = attacks[swing.kind];
  swing.age += dt;
  if (swing.age >= attack.duration) attacker.swing = null;
  if (swing.checked || swing.age < attack.impact) return null;
  swing.checked = true;
  const distance = (target.x - attacker.x) * attacker.direction;
  return distance >= 0 && distance <= attack.reach
    && Math.abs(attacker.height - target.height) <= attack.height ? swing.kind : null;
}

function applyHit(attacker: Fighter, target: Fighter, kind: Attack, scale: number, guarded: boolean): void {
  const damage = Math.round(attacks[kind].damage * scale * (guarded ? 0.22 : 1));
  target.health = Math.max(0, target.health - damage);
  if (guarded) return;
  target.swing = null;
  target.stun = kind === 'star' ? 0.30 : 0.16;
  target.x += attacker.direction * (kind === 'star' ? 25 : 11);
  if (kind !== 'star') attacker.charge = Math.min(100, attacker.charge + 34);
}

function drawScenery(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#75c4d4';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#ffe39c';
  ctx.fillRect(488, 26, 42, 42);
  ctx.fillStyle = '#b3dfe2';
  ctx.fillRect(46, 51, 101, 12);
  ctx.fillRect(65, 40, 55, 11);
  ctx.fillRect(306, 73, 72, 10);

  const ridges = [
    { color: '#5899a5', width: 40, heights: [60, 88, 112, 132, 108, 80, 52, 70, 99, 123, 146, 117, 96, 70, 88, 103] },
    { color: '#43827f', width: 64, heights: [46, 64, 82, 59, 40, 53, 74, 67, 45, 54] },
  ];
  for (const ridge of ridges) {
    ctx.fillStyle = ridge.color;
    ridge.heights.forEach((height, index) => ctx.fillRect(index * ridge.width, FLOOR - height, ridge.width, height));
  }

  ctx.fillStyle = '#674936';
  ctx.fillRect(0, FLOOR, WIDTH, HEIGHT - FLOOR);
  ctx.fillStyle = '#9ccb69';
  ctx.fillRect(0, FLOOR, WIDTH, 9);
  ctx.fillStyle = '#805a40';
  for (let x = 0; x < WIDTH; x += 32) {
    ctx.fillRect(x, FLOOR + 10, 29, 13);
    ctx.fillRect(x + 13, FLOOR + 26, 28, 12);
  }
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.fillStyle = '#ffe17c';
  ctx.fillRect(x - size / 6, y - size / 2, size / 3, size);
  ctx.fillRect(x - size / 2, y - size / 6, size, size / 3);
  ctx.fillRect(x - size / 3, y - size / 3, size * 2 / 3, size * 2 / 3);
  ctx.fillStyle = '#fff6cc';
  ctx.fillRect(x - size / 6, y - size / 6, size / 3, size / 3);
}

function drawAura(ctx: CanvasRenderingContext2D, fighter: Fighter, time: number, color: string): void {
  const pulse = Math.sin(time * 9) * 4;
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(fighter.x) - 34 - pulse, FLOOR - Math.round(fighter.height) - 112 - pulse, 68 + pulse * 2, 112 + pulse);
  ctx.globalAlpha = 0.8;
  for (let i = 0; i < 6; i++) {
    const y = FLOOR - fighter.height - ((time * 90 + i * 19) % 110);
    ctx.fillRect(Math.round(fighter.x) - 30 + i * 11, Math.round(y), 4, 9);
  }
  ctx.restore();
}

function drawFighter(ctx: CanvasRenderingContext2D, fighter: Fighter, time: number, victory: boolean, hair?: string): void {
  const pose: Pose = victory ? 'victory'
    : fighter.stun > 0 ? 'hurt'
    : fighter.swing?.kind ?? (fighter.guard ? 'guard'
    : fighter.height > 0 ? 'jump' : fighter.walking ? 'walk' : 'idle');
  const stride = pose === 'walk' ? Math.round(Math.sin(time * 17) * 10) : 0;
  const lift = pose === 'jump' ? 10 : 0;
  const bob = pose === 'idle' ? Math.floor(time * 3) % 2 : 0;
  const swing = fighter.swing;
  const extended = swing !== null && swing.age >= attacks[swing.kind].impact;
  const punch = pose === 'punch' ? (extended ? 25 : -9) : 0;
  const kick = pose === 'kick' && extended;
  const lean = pose === 'hurt' ? -8 : pose === 'guard' ? -3 : 0;

  ctx.fillStyle = 'rgba(25, 48, 71, .28)';
  const shadow = 24 - fighter.height / 10;
  ctx.fillRect(Math.round(fighter.x - shadow), FLOOR - 3, shadow * 2, 5);
  ctx.save();
  ctx.translate(Math.round(fighter.x), FLOOR - Math.round(fighter.height) - bob);
  ctx.scale(fighter.direction, 1);

  ctx.fillStyle = '#25354b';
  ctx.fillRect(-18 - stride, -23 - lift, 15, 20);
  ctx.fillRect(3 + stride, kick ? -27 : -23 - lift / 2, kick ? 40 : 15, kick ? 12 : 20);
  ctx.fillStyle = '#e0eddf';
  ctx.fillRect(-19 - stride, -7 - lift, 17, 7);
  ctx.fillRect(kick ? 35 : 4 + stride, kick ? -27 : -7 - lift / 2, kick ? 10 : 17, kick ? 12 : 7);

  ctx.fillStyle = '#23364d';
  ctx.fillRect(-22 + lean, -64, 44, 44);
  ctx.fillStyle = fighter.color;
  ctx.fillRect(-18 + lean, -60, 36, 34);
  ctx.fillStyle = '#e8f4dc';
  ctx.fillRect(-18 + lean, -34, 36, 5);
  ctx.fillRect(-13 + lean, -89, 32, 24);
  ctx.fillStyle = '#25354b';
  ctx.fillRect(9 + lean, -82, 5, 6);
  ctx.fillStyle = hair ?? fighter.color;
  ctx.fillRect(-16 + lean, -94, 37, 8);
  ctx.fillRect(16 + lean, -89, 9, 5);
  if (hair) {
    // Pelo de punta de la transformación
    ctx.fillRect(-14 + lean, -102, 8, 9);
    ctx.fillRect(-2 + lean, -106, 8, 13);
    ctx.fillRect(10 + lean, -101, 8, 8);
  }

  ctx.fillStyle = '#d6e8da';
  if (pose === 'victory') {
    const wave = Math.floor(time * 8) % 2 * 4;
    ctx.fillRect(-32, -82 - wave, 12, 31);
    ctx.fillRect(21, -87 + wave, 12, 31);
  } else if (pose === 'guard') {
    ctx.fillRect(14, -71, 13, 30);
    ctx.fillRect(24, -77, 11, 26);
  } else {
    ctx.fillRect(-27 + lean, -54, 13, 25);
    ctx.fillRect(12 + lean + punch, pose === 'punch' ? -56 : -50, 15, pose === 'punch' ? 13 : 23);
    if (punch > 0) ctx.fillRect(18, -55, punch, 11);
  }
  if (pose === 'star' && swing) {
    const attack = attacks.star;
    const flight = clamp((swing.age - attack.impact) / 0.24, 0, 1);
    drawStar(ctx, 32 + flight * 133, -52, (extended ? 76 : 25 + swing.age * 85) * (swing.bonus ? 1.3 : 1));
  }
  ctx.restore();
}

class FightRound {
  private readonly dialog = makeDialog('Lucha de Apolis');
  private readonly canvas = document.createElement('canvas');
  private readonly stage = document.createElement('div');
  private readonly countdown = document.createElement('div');
  private readonly clock = document.createElement('span');
  private readonly card = document.createElement('div');
  private readonly heading = document.createElement('h2');
  private readonly next = makeButton('Continuar');
  private readonly exit = makeButton('✖ Salir', 'Salir de la lucha');
  private readonly events = new AbortController();
  private readonly keys = new Set<Control>();
  private readonly pointers = new Map<number, Control>();
  private readonly buttons = new Map<Control, HTMLButtonElement>();
  private readonly player: Fighter;
  private readonly enemy: Fighter;
  private readonly playerLife: HTMLProgressElement;
  private readonly enemyLife: HTMLProgressElement;
  private readonly charge = makeMeter('Carga de la estrella', 100, 0);
  private readonly level: (typeof levels)[1 | 2 | 3];
  private readonly arena: Arena | null;
  private readonly notice = new FightNotice();
  private readonly aura = auraColor();
  // Jugadas especiales hechas en esta lucha (las pruebas las leen con ?debug).
  readonly feats = newFeats();
  private dodgeTime = 0;
  private dodgeCooldown = 0;
  private pendingDodge = false;
  private counterUntil = 0; // el rival ataca dentro de la esquiva: contraataque
  private enemySwingAt = -9;
  private clockTime = 0;
  private punchChain = 0;
  private lastPunchAt = -9;
  private transformed = false;

  private frame = 0;
  private lastTime: number | null = null;
  private intro = INTRO_SECONDS;
  private remaining = ROUND_SECONDS;
  private animationTime = 0;
  private accumulator = 0;
  private aiDelay = 0.25;
  private aiGuard = 0;
  private pendingAttack: Attack | null = null;
  private pendingJump = false;
  private result: 'win' | 'lose' | null = null;
  private audio: AudioContext | null = null;

  constructor(options: FightOptions) {
    this.level = levels[options.enemyLevel];
    this.arena = arenaFor(options.dim);
    this.player = makeFighter(236, 1, 100 + Math.max(0, options.bonusHealth ?? 0), options.playerColor, '#4d947c');
    this.enemy = makeFighter(404, -1, this.level.health, options.enemyColor, '#cd7854');
    this.playerLife = makeMeter(`Vida de ${options.playerName}`, this.player.maxHealth, this.player.health);
    this.enemyLife = makeMeter(`Vida de ${options.enemyName}`, this.enemy.maxHealth, this.enemy.health);

    const header = document.createElement('div');
    header.className = 'fight-header';
    this.clock.className = 'fight-clock';
    this.clock.setAttribute('role', 'timer');
    this.clock.setAttribute('aria-label', 'Segundos restantes');
    header.append(
      this.score(options.playerName, this.playerLife),
      this.clock,
      this.score(options.enemyName, this.enemyLife, true),
      this.exit,
    );

    this.stage.className = 'fight-stage';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.countdown.className = 'fight-count';
    this.countdown.setAttribute('role', 'status');
    this.stage.append(this.canvas, this.countdown, this.notice.el);

    const controls = document.createElement('div');
    controls.className = 'fight-controls';
    const movement = document.createElement('div');
    movement.className = 'fight-pad';
    movement.append(
      this.control('left', '◀', 'Izquierda', '←'),
      this.control('right', '▶', 'Derecha', '→'),
      this.control('jump', '▲', 'Saltar', '↑'),
    );
    const actions = document.createElement('div');
    actions.className = 'fight-actions';
    const chargeLabel = document.createElement('label');
    chargeLabel.className = 'fight-charge';
    chargeLabel.append('Estrella', this.charge);
    const actionPad = document.createElement('div');
    actionPad.className = 'fight-pad';
    actionPad.append(
      this.control('punch', '👊', 'Puñetazo', 'Z'),
      this.control('kick', '🦶', 'Patada', 'X'),
      this.control('guard', '🛡', 'Bloquear', 'C'),
      this.control('star', '⭐', 'Estrella especial', 'V'),
      this.control('dodge', '💨', 'Esquivar', 'B'),
    );
    actions.append(chargeLabel, actionPad);
    controls.append(movement, actions);

    this.card.className = 'fight-card';
    this.card.hidden = true;
    this.heading.setAttribute('role', 'status');
    this.card.append(this.heading, this.next);
    this.dialog.append(header, this.stage, controls, this.card);
  }

  play(): Promise<FightResult> {
    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) return Promise.resolve('quit');
    const { signal } = this.events;

    return new Promise<FightResult>((resolve) => {
      const finish = (result: FightResult): void => {
        debugHook('__apolisFight', null);
        this.events.abort();
        cancelAnimationFrame(this.frame);
        this.dialog.close();
        this.dialog.remove();
        if (this.audio) void this.audio.close().catch(() => undefined);
        resolve(result);
      };

      this.exit.addEventListener('click', () => finish('quit'), { signal });
      this.next.addEventListener('click', () => {
        if (this.result) finish(this.result);
      }, { signal });
      this.dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        if (!this.result) finish('quit');
      }, { signal });
      this.dialog.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
      for (const type of ['pointerdown', 'pointerup', 'pointermove', 'click'] as const) {
        this.dialog.addEventListener(type, (event) => event.stopPropagation(), { signal });
      }

      window.addEventListener('keydown', (event) => this.onKey(event, true), { capture: true, signal });
      window.addEventListener('keyup', (event) => this.onKey(event, false), { capture: true, signal });
      window.addEventListener('blur', () => this.resetInputs(), { signal });
      document.addEventListener('visibilitychange', () => {
        this.resetInputs();
        this.lastTime = null;
        this.accumulator = 0;
      }, { signal });

      releasePointerLock();
      document.body.append(this.dialog);
      debugHook('__apolisFight', this);
      this.dialog.showModal();
      this.updateDisplay();

      const tick = (now: number): void => {
        const elapsed = this.lastTime === null ? 0 : (now - this.lastTime) / 1000;
        this.lastTime = now;
        this.animationTime += Math.min(elapsed, 0.1);
        this.notice.update(Math.min(elapsed, 0.1));
        if (!this.result) this.advanceRound(elapsed);
        this.updateDisplay();
        this.paint(ctx);
        this.frame = requestAnimationFrame(tick);
      };

      this.frame = requestAnimationFrame(tick);
    });
  }

  private score(name: string, meter: HTMLProgressElement, enemy = false): HTMLDivElement {
    const score = document.createElement('div');
    if (enemy) score.className = 'fight-enemy';
    const nameTag = document.createElement('span');
    nameTag.className = 'fight-name';
    nameTag.textContent = name;
    score.append(nameTag, meter);
    return score;
  }

  private control(control: Control, glyph: string, label: string, key: string): HTMLButtonElement {
    const { signal } = this.events;
    const button = makeButton(glyph, label);
    button.title = `${label} (${key})`;
    button.setAttribute('aria-keyshortcuts', key === '←' ? 'ArrowLeft'
      : key === '→' ? 'ArrowRight' : key === '↑' ? 'ArrowUp' : key);
    this.buttons.set(control, button);

    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.result) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, control);
      this.press(control);
      this.updateHeld();
    }, { signal });

    for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(eventName, (event) => {
        this.pointers.delete(event.pointerId);
        this.updateHeld();
      }, { signal });
    }

    button.addEventListener('click', (event) => {
      if (event.detail === 0) this.press(control);
    }, { signal });
    return button;
  }

  private onKey(event: KeyboardEvent, down: boolean): void {
    const control = keyControls.get(event.code);
    if (!control) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (down && !this.result) {
      if (!event.repeat && !this.keys.has(control)) this.press(control);
      this.keys.add(control);
    } else {
      this.keys.delete(control);
    }
    this.updateHeld();
  }

  private held(control: Control): boolean {
    if (this.keys.has(control)) return true;
    for (const active of this.pointers.values()) if (active === control) return true;
    return false;
  }

  private updateHeld(): void {
    for (const [control, button] of this.buttons) button.dataset.held = String(this.held(control));
  }

  private resetInputs(): void {
    this.keys.clear();
    this.pointers.clear();
    this.pendingAttack = null;
    this.pendingJump = false;
    this.pendingDodge = false;
    this.updateHeld();
  }

  private press(control: Control): void {
    if (this.result) return;
    if (typeof AudioContext !== 'undefined') {
      try {
        this.audio ??= new AudioContext();
        if (this.audio.state === 'suspended') void this.audio.resume().catch(() => undefined);
      } catch {
        this.audio = null;
      }
    }
    if (this.intro > 0) return;
    if (control === 'jump') this.pendingJump = true;
    if (control === 'dodge') this.pendingDodge = true;
    if (control === 'punch' || control === 'kick' || control === 'star') {
      this.pendingAttack = control;
      this.pendingUntil = this.clockTime + 0.35;
    }
  }

  private advanceRound(elapsed: number): void {
    const introTime = Math.min(this.intro, elapsed);
    this.intro -= introTime;
    const activeTime = elapsed - introTime;
    if (activeTime <= 0) return;

    const frameTime = Math.min(this.remaining, activeTime);
    this.remaining -= frameTime;
    this.accumulator += Math.min(frameTime, 0.1);
    while (this.accumulator >= STEP && !this.result) {
      this.accumulator -= STEP;
      this.step(STEP);
      if (this.player.health === 0 || this.enemy.health === 0) this.endRound();
    }
    if (this.remaining <= 0 && !this.result) endAtTime(this);

    function endAtTime(round: FightRound): void {
      round.endRound();
    }
  }

  private step(dt: number): void {
    const { player, enemy } = this;
    this.clockTime += dt;
    advanceFighter(player, dt);
    advanceFighter(enemy, dt);
    this.dodgeTime = Math.max(0, this.dodgeTime - dt);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.pendingDodge) this.startDodge();
    this.pendingDodge = false;

    player.guard = this.held('guard') && !player.swing && player.stun === 0 && player.height === 0;
    if (this.pendingJump && player.height === 0 && !player.guard && !player.swing && player.stun === 0) {
      player.velocity = 327;
      player.height = player.velocity * dt;
    }
    // El golpe tocado mientras aún dura el anterior se guarda un momento: así tocar rápido hace combo.
    if (this.pendingAttack && (this.playerAttack(this.pendingAttack) || this.clockTime > this.pendingUntil)) this.pendingAttack = null;
    this.pendingJump = false;

    this.aiDelay -= dt;
    this.aiGuard = Math.max(0, this.aiGuard - dt);
    enemy.guard = this.aiGuard > 0 && !enemy.swing && enemy.stun === 0;
    const distance = enemy.x - player.x;
    if (this.aiDelay <= 0 && !enemy.swing && enemy.stun === 0 && !enemy.guard && distance <= 96) {
      this.aiDelay = this.level.delay * (0.85 + Math.random() * 0.3);
      if (Math.random() < this.level.guard) {
        this.aiGuard = 0.36;
        enemy.guard = true;
      } else if (Math.random() < this.level.attack) {
        if (beginAttack(enemy, distance > 64 || Math.random() < 0.28 ? 'kick' : 'punch')) this.enemyAttacked();
      }
    }

    const playerMove = Number(this.held('right')) - Number(this.held('left'));
    this.move(player, playerMove, 206, dt);
    this.move(enemy, distance > 61 ? -1 : 0, this.level.speed, dt);
    this.keepApart();

    const playerHit = getHit(player, enemy, dt);
    const enemyHit = getHit(enemy, player, dt);
    if (playerHit) {
      // Combo y supergolpe atraviesan la guardia del rival: así un niño ve que funciona.
      const bonus = this.lastBonus;
      applyHit(player, enemy, playerHit, bonus, enemy.guard && bonus === 1);
      if (bonus > 1 && playerHit === 'punch') this.notice.show('¡Combo x3!');
    }
    // Durante la esquiva no hace daño nada.
    if (enemyHit && this.dodgeTime === 0) applyHit(enemy, player, enemyHit, this.level.damage, player.guard);
    if (playerHit || enemyHit) this.beep(playerHit === 'star', Boolean(playerHit ? enemy.guard : player.guard));
    if (this.counterUntil > 0 && this.clockTime <= this.counterUntil && this.enemySwingAt >= this.counterUntil - DODGE_SECONDS - COUNTER_BEFORE) {
      this.counter();
    }
    this.checkTransform();
    this.keepApart();
  }

  private lastBonus = 1;
  private pendingUntil = 0;

  // Ataque del jugador con combo (tercer puñetazo seguido) y supergolpe (estrella transformado).
  private playerAttack(kind: Attack): boolean {
    const player = this.player;
    const super_ = kind === 'star' && this.transformed;
    if (!beginAttack(player, kind)) return false;
    let bonus = 1;
    if (kind === 'punch') {
      this.punchChain = this.clockTime - this.lastPunchAt <= COMBO_GAP ? this.punchChain + 1 : 1;
      this.lastPunchAt = this.clockTime;
      if (this.punchChain >= 3) {
        this.punchChain = 0;
        bonus = 1.7;
        this.feats.combos++;
      }
    } else {
      this.punchChain = 0;
    }
    if (super_) {
      bonus = 1.25;
      this.transformed = false;
      this.feats.supers++;
      this.notice.show('¡SUPERGOLPE!');
    }
    if (player.swing) player.swing.bonus = bonus > 1 ? bonus : undefined;
    this.lastBonus = bonus;
    return true;
  }

  private startDodge(): void {
    const player = this.player;
    if (this.dodgeCooldown > 0 || player.stun > 0) return;
    player.swing = null;
    player.guard = false;
    this.dodgeTime = DODGE_SECONDS;
    this.dodgeCooldown = DODGE_COOLDOWN;
    player.x -= 26;
    if (player.height === 0) {
      player.velocity = 180;
      player.height = 1;
    }
    this.feats.dodges++;
    this.punchChain = 0;
    // Si el rival acaba de empezar un golpe, el contraataque sale ya. Si no, queda preparado.
    this.counterUntil = this.clockTime + DODGE_SECONDS;
    if (this.clockTime - this.enemySwingAt <= COUNTER_BEFORE) this.counter();
    else this.notice.show('¡Esquiva!', 0.7);
  }

  private enemyAttacked(): void {
    this.enemySwingAt = this.clockTime;
  }

  private counter(): void {
    this.counterUntil = 0;
    const { player, enemy } = this;
    if (enemy.health <= 0) return;
    enemy.swing = null;
    applyHit(player, enemy, 'kick', 0.8, false);
    this.feats.counters++;
    this.notice.show('¡Contraataque!');
    this.beep(false, false);
  }

  // Con la estrella cargada del todo el jugador se transforma: aura de su color y supergolpe.
  private checkTransform(): void {
    if (!this.transformed && this.player.charge >= 100) {
      this.transformed = true;
      this.feats.transforms++;
      this.notice.show('¡Transformación! Usa ⭐', 1.6);
    } else if (this.transformed && this.player.charge < 100) {
      this.transformed = false;
    }
  }

  private move(fighter: Fighter, axis: number, speed: number, dt: number): void {
    const movement = fighter.stun > 0 || fighter.guard || fighter.swing ? 0 : axis;
    fighter.walking = movement !== 0;
    fighter.x += movement * speed * dt;
  }

  private keepApart(): void {
    const edge = 32;
    const separation = 46;
    const { player, enemy } = this;
    player.x = clamp(player.x, edge, WIDTH - edge - separation);
    enemy.x = clamp(enemy.x, edge + separation, WIDTH - edge);
    if (enemy.x - player.x < separation) {
      player.x = clamp((player.x + enemy.x - separation) / 2, edge, WIDTH - edge - separation);
      enemy.x = player.x + separation;
    }
  }

  private endRound(): void {
    this.result = this.player.health >= this.enemy.health ? 'win' : 'lose';
    this.resetInputs();
    for (const fighter of [this.player, this.enemy]) {
      fighter.swing = null;
      fighter.guard = false;
      fighter.walking = false;
      fighter.stun = 0;
      fighter.height = 0;
    }
    this.exit.disabled = true;
    for (const button of this.buttons.values()) button.disabled = true;
    this.heading.textContent = this.result === 'win' ? '¡HAS GANADO!' : '¡Casi! Inténtalo otra vez';
    this.card.hidden = false;
    this.next.focus();
  }

  private updateDisplay(): void {
    const clockText = String(Math.ceil(this.remaining));
    if (this.clock.textContent !== clockText) this.clock.textContent = clockText;
    const introText = this.intro > 0.55 ? String(Math.ceil(this.intro - 0.55))
      : this.intro > 0 ? '¡A luchar!' : '';
    if (this.countdown.textContent !== introText) this.countdown.textContent = introText;
    if (this.playerLife.value !== this.player.health) this.playerLife.value = this.player.health;
    if (this.enemyLife.value !== this.enemy.health) this.enemyLife.value = this.enemy.health;
    if (this.charge.value !== this.player.charge) this.charge.value = this.player.charge;
    const star = this.buttons.get('star');
    const ready = String(this.player.charge >= 100);
    if (star && star.dataset.ready !== ready) {
      star.dataset.ready = ready;
      star.setAttribute('aria-label', ready === 'true' ? 'Estrella especial lista' : 'Estrella especial');
    }
  }

  private paint(ctx: CanvasRenderingContext2D): void {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(this.stage.clientWidth * ratio);
    const height = Math.round(this.stage.clientHeight * ratio);
    if (width < 1 || height < 1) return;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;

    const scale = Math.min(width / WIDTH, height / HEIGHT);
    const x = Math.round((width - WIDTH * scale) / 2);
    const y = Math.round((height - HEIGHT * scale) / 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#193047';
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, x, y);
    ctx.beginPath();
    ctx.rect(0, 0, WIDTH, HEIGHT);
    ctx.clip();
    if (this.arena) paintArena(ctx, WIDTH, HEIGHT, FLOOR, this.arena, this.animationTime);
    else drawScenery(ctx);
    drawFighter(ctx, this.enemy, this.animationTime, this.result === 'lose');
    if (this.transformed) drawAura(ctx, this.player, this.animationTime, this.aura);
    if (this.dodgeTime > 0) ctx.globalAlpha = 0.55;
    drawFighter(ctx, this.player, this.animationTime, this.result === 'win', this.transformed ? this.aura : undefined);
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private beep(star: boolean, guarded: boolean): void {
    const audio = this.audio;
    if (!audio || audio.state !== 'running') return;
    const now = audio.currentTime;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(star ? 660 : guarded ? 240 : 410, now);
    oscillator.frequency.exponentialRampToValueAtTime(star ? 980 : 175, now + 0.09);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.12);
  }
}

export class FightMode {
  private active: Promise<FightResult> | null = null;

  start(options: FightOptions): Promise<FightResult> {
    this.active ??= new FightRound(options).play().finally(() => {
      this.active = null;
    });
    return this.active;
  }
}
