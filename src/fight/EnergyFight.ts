import { debugHook } from '../game/debugHook';
import { arenaFor, auraColor, FightNotice, newFeats, paintArena, type Arena } from './FightPlus';

type FightResult = 'win' | 'lose' | 'quit';
type FightOptions = {
  enemyName: string;
  enemyColor: string;
  enemyLevel: 1 | 2 | 3 | 4;
  playerName: string;
  playerColor: string;
  dim?: number; // dimensión donde se lucha: cambia el escenario (sin ella, el de siempre)
  bonusHealth?: number; // vida extra (poción de las aventuras)
};

type Vector = { x: number; y: number };
type Action = 'punch' | 'ball' | 'charge' | 'special' | 'dodge';

type Special = {
  direction: Vector;
  firesAt: number;
  connected: boolean;
};

type Punch = {
  landsAt: number;
  reach: number;
  damage: number;
};

type Fighter = Vector & {
  color: string;
  health: number;
  maxHealth: number;
  energy: number;
  facing: number;
  cooldown: number;
  stun: number;
  flash: number;
  invulnerable: number;
  dodgeCooldown: number;
  charging: boolean;
  aura: number;
  combo: number;
  comboUntil: number;
  punch: Punch | null;
  special: Special | null;
};

type Ball = Vector & {
  owner: Fighter;
  velocity: Vector;
  life: number;
};

type Particle = Vector & {
  vx: number;
  vy: number;
  life: number;
  duration: number;
  size: number;
  color: string;
};

type Clash = {
  endsAt: number;
  playerTaps: number;
  enemyTaps: number;
  nextEnemyTap: number;
};

type Meters = {
  container: HTMLElement;
  health: HTMLProgressElement;
  energy: HTMLProgressElement;
};

const STEP = 1 / 120;
const FULL_ENERGY = 100;
const BALL_COST = 14;
const MAX_PARTICLES = 200;
const BEAM_DURATION = 0.38;
const CLASH_WINDOW = 0.25;
const EDGE = 26;
// Esquiva con contraataque: si el rival ataca justo antes o durante la esquiva, se le devuelve el golpe.
const COUNTER_BEFORE = 0.35;
const COUNTER_AFTER = 0.45;

// Ajustado para niños de 9 años con el dedo en el móvil: antes se perdía ya contra el nivel 2.
// Probado con tests/e2e/suites/luchaenergia.cjs.
const LEVELS = {
  1: { health: 60, speed: 90, delay: 0.90, damage: 0.30, charge: 16, dodge: 0.05, tapRate: 1.2 },
  2: { health: 70, speed: 105, delay: 0.80, damage: 0.38, charge: 18, dodge: 0.12, tapRate: 1.5 },
  3: { health: 80, speed: 120, delay: 0.65, damage: 0.45, charge: 20, dodge: 0.20, tapRate: 1.9 },
  4: { health: 92, speed: 140, delay: 0.50, damage: 0.55, charge: 24, dodge: 0.30, tapRate: 2.4 },
} as const;

const COMBO = [
  { damage: 9, reach: 61, recovery: 0.23 },
  { damage: 11, reach: 67, recovery: 0.24 },
  { damage: 17, reach: 76, recovery: 0.41 },
] as const;

const ACTIONS = [
  { action: 'punch', icon: '👊', label: 'Golpe', key: 'J' },
  { action: 'ball', icon: '🔵', label: 'Bola', key: 'K' },
  { action: 'charge', icon: '⚡', label: 'Cargar', key: 'L' },
  { action: 'special', icon: '💥', label: 'Rayo', key: 'I' },
  { action: 'dodge', icon: '💨', label: 'Esquiva', key: 'Space' },
] as const;

const ACTION_KEYS = new Map<string, Action>(
  ACTIONS.map(({ key, action }) => [key === 'Space' ? key : `Key${key}`, action]),
);
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);

const styles = `
.apolis-energy[open] {
  position: fixed; inset: 0; box-sizing: border-box;
  width: 100%; height: 100%; max-width: none; max-height: none;
  margin: 0; border: 0; overflow: hidden; overscroll-behavior: contain;
  padding: max(4px, env(safe-area-inset-top)) max(4px, env(safe-area-inset-right))
    max(4px, env(safe-area-inset-bottom)) max(4px, env(safe-area-inset-left));
  display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 4px;
  background: #102b46; color: #fff; font: 700 14px system-ui, sans-serif;
}
.apolis-energy::backdrop { background: #102b46; }
.apolis-energy button {
  box-sizing: border-box; min-width: 56px; min-height: 56px; padding: 4px 8px;
  border: 2px solid #a2d2df; border-radius: 12px; background: #254c66;
  color: #fff; font: inherit; cursor: pointer; touch-action: none;
}
.apolis-energy button:focus-visible { outline: 3px solid #ffe691; outline-offset: -5px; }
.apolis-energy button[data-held="true"] { background: #397c91; }
.apolis-energy button[data-ready="true"] { background: #ffe691; color: #17314a; border-color: #fff6cf; }
.apolis-energy .ef-hud {
  display: grid; align-items: center; gap: 6px;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
}
.apolis-energy .ef-score strong { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.apolis-energy .ef-meter { display: grid; grid-template-columns: 1fr; }
.apolis-energy .ef-meter span { font-size: 11px; }
.apolis-energy progress { display: block; width: 100%; height: 9px; accent-color: #adf68c; }
.apolis-energy .ef-power { accent-color: #ffd86e; }
.apolis-energy .ef-stage { position: relative; overflow: hidden; background: #7fd0e0; outline: none; }
.apolis-energy canvas { display: block; width: 100%; height: 100%; }
.apolis-energy .ef-clash {
  position: absolute; inset: 0; display: grid; align-content: center;
  justify-items: center; gap: 6px; text-align: center; pointer-events: none;
}
.apolis-energy .ef-clash strong, .apolis-energy .ef-clash span {
  border-radius: 10px; padding: 3px 10px; background: #102b46; color: #fff5cd;
}
.apolis-energy .ef-clash strong { font-size: clamp(19px, 6vmin, 42px); }
.apolis-energy .ef-controls { display: flex; justify-content: space-between; align-items: center; gap: 4px; }
.apolis-energy .ef-stick {
  position: relative; flex: none; box-sizing: border-box;
  width: clamp(80px, 17vmin, 112px); aspect-ratio: 1;
  border: 2px solid #a2d2df; border-radius: 50%; overflow: hidden;
  background: #254c66; touch-action: none; user-select: none;
}
.apolis-energy .ef-stick::before {
  content: '✥'; position: absolute; inset: 0; display: grid; place-items: center;
  font-size: 50px; color: #a2d2df; opacity: .6; pointer-events: none;
}
.apolis-energy .ef-knob {
  position: absolute; left: 50%; top: 50%; width: 42%; aspect-ratio: 1;
  border-radius: 50%; background: #b6eef1; pointer-events: none;
}
.apolis-energy .ef-actions { display: grid; grid-template-columns: repeat(3, auto); gap: 4px; }
.apolis-energy .ef-actions button { display: grid; place-content: center; font-size: 11px; }
.apolis-energy .ef-actions button span { font-size: 21px; line-height: 1.1; }
.apolis-energy .ef-end {
  position: absolute; inset: 0; z-index: 1; background: #102b46ee;
  display: grid; place-content: center; justify-items: center;
  text-align: center; gap: 16px; padding: 12px;
}
.apolis-energy .ef-end h2 { margin: 0; font-size: clamp(24px, 8vmin, 62px); }
.apolis-energy [hidden] { display: none !important; }
@media (min-width: 540px) {
  .apolis-energy .ef-actions { grid-template-columns: repeat(5, auto); }
  .apolis-energy .ef-actions button { min-width: 72px; }
  .apolis-energy .ef-meter { grid-template-columns: 4em 1fr; align-items: center; }
}
`;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function unit(x: number, y: number): Vector {
  const length = Math.hypot(x, y);
  return length > 0 ? { x: x / length, y: y / length } : { x: 0, y: 0 };
}

function aim(from: Fighter, to: Fighter): Vector {
  const direction = unit(to.x - from.x, to.y - from.y);
  return direction.x || direction.y ? direction : { x: from.facing, y: 0 };
}

function makeFighter(color: string, fallback: string, health: number, energy: number, facing: number): Fighter {
  return {
    x: 0, y: 0, color: CSS.supports('color', color) ? color : fallback,
    health, maxHealth: health, energy, facing, cooldown: 0, stun: 0,
    flash: 0, invulnerable: 0, dodgeCooldown: 0, charging: false,
    aura: 0, combo: 0, comboUntil: 0, punch: null, special: null,
  };
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function makeButton(text: string): HTMLButtonElement {
  const button = element('button');
  button.type = 'button';
  button.textContent = text;
  return button;
}

function makeMeters(name: string, fighter: Fighter): Meters {
  const container = element('section', 'ef-score');
  const heading = element('strong');
  heading.textContent = name;
  container.append(heading);

  function addMeter(label: string, max: number, value: number, className = ''): HTMLProgressElement {
    const row = element('div', 'ef-meter');
    const caption = element('span');
    const meter = element('progress', className);
    caption.textContent = label;
    meter.setAttribute('aria-label', `${label} de ${name}`);
    meter.max = max;
    meter.value = value;
    row.append(caption, meter);
    container.append(row);
    return meter;
  }

  return {
    container,
    health: addMeter('Vida', fighter.maxHealth, fighter.health),
    energy: addMeter('Energía', FULL_ENERGY, fighter.energy, 'ef-power'),
  };
}

function ellipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function beamLine(ctx: CanvasRenderingContext2D, start: Vector, end: Vector, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();
}

class EnergyRound {
  private readonly dialog = element('dialog', 'apolis-energy');
  private readonly stage = element('div', 'ef-stage');
  private readonly canvas = element('canvas');
  private readonly stick = element('div', 'ef-stick');
  private readonly knob = element('span', 'ef-knob');
  private readonly exit = makeButton('✖ Salir');
  private readonly end = element('div', 'ef-end');
  private readonly endHeading = element('h2');
  private readonly endExit = makeButton('✖ Salir');
  private readonly clashNotice = element('div', 'ef-clash');
  private readonly clashCount = element('span');
  private readonly events = new AbortController();
  private readonly keys = new Set<string>();
  private readonly chargePointers = new Set<number>();
  private readonly buttons = new Map<Action, HTMLButtonElement>();
  private readonly balls: Ball[] = [];
  private readonly particles: Particle[] = [];
  private readonly player: Fighter;
  private readonly enemy: Fighter;
  private readonly playerMeters: Meters;
  private readonly enemyMeters: Meters;
  private readonly level: (typeof LEVELS)[FightOptions['enemyLevel']];
  private readonly joystick: Vector = { x: 0, y: 0 };
  private readonly arena: Arena | null;
  private readonly notice = new FightNotice();
  private readonly aura = auraColor();
  // Jugadas especiales hechas en esta lucha (las pruebas las leen con ?debug).
  readonly feats = newFeats();
  private transformed = false;
  private enemyAttackAt = -9;
  private counterUntil = 0;

  private joystickPointer: number | null = null;
  private chargeWithEnter = false;
  private bufferedPunchUntil = 0;
  private enemyDecision = 0.65;
  private enemyChargeUntil = 0;
  private checkedThreat: Special | Ball | null = null;
  private clash: Clash | null = null;
  private result: 'win' | 'lose' | null = null;
  private time = 0;
  private shake = 0;
  private frame = 0;
  private lastFrame: number | null = null;
  private accumulator = 0;
  private width = 0;
  private height = 0;
  private sky: CanvasGradient | null = null;
  private audio: AudioContext | null = null;

  constructor(options: FightOptions) {
    this.level = LEVELS[options.enemyLevel];
    this.arena = arenaFor(options.dim);
    this.player = makeFighter(options.playerColor, '#28867e', 100 + Math.max(0, options.bonusHealth ?? 0), 40, 1);
    this.enemy = makeFighter(options.enemyColor, '#af505f', this.level.health, 28, -1);
    this.playerMeters = makeMeters(options.playerName, this.player);
    this.enemyMeters = makeMeters(options.enemyName, this.enemy);

    this.dialog.setAttribute('aria-label', 'Lucha de energía de Apolis');
    this.stage.tabIndex = -1;
    this.canvas.setAttribute('aria-hidden', 'true');
    const style = element('style');
    style.textContent = styles;
    const hud = element('header', 'ef-hud');
    hud.append(this.playerMeters.container, this.enemyMeters.container, this.exit);

    const prompt = element('strong');
    prompt.textContent = '¡Pulsa rápido!';
    prompt.setAttribute('role', 'status');
    this.clashNotice.hidden = true;
    this.clashNotice.append(prompt, this.clashCount);
    this.stage.append(this.canvas, this.clashNotice, this.notice.el);

    this.stick.setAttribute('role', 'img');
    this.stick.setAttribute('aria-label', 'Joystick para volar. En teclado usa W, A, S y D');
    this.knob.setAttribute('aria-hidden', 'true');
    this.stick.append(this.knob);
    this.paintJoystick();
    const controls = element('div', 'ef-controls');
    const actions = element('div', 'ef-actions');
    for (const { action, icon, label, key } of ACTIONS) {
      const button = makeButton('');
      const glyph = element('span');
      glyph.textContent = icon;
      glyph.setAttribute('aria-hidden', 'true');
      button.append(glyph, label);
      button.title = `${label} (${key === 'Space' ? 'Espacio' : key})`;
      button.setAttribute('aria-keyshortcuts', key);
      this.buttons.set(action, button);
      actions.append(button);
      this.bindAction(button, action);
    }
    controls.append(this.stick, actions);

    this.end.hidden = true;
    this.endHeading.id = 'apolis-energy-result';
    this.end.setAttribute('aria-labelledby', this.endHeading.id);
    this.end.append(this.endHeading, this.endExit);
    this.dialog.append(style, hud, this.stage, controls, this.end);
  }

  play(): Promise<FightResult> {
    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) return Promise.resolve('quit');
    const { signal } = this.events;

    return new Promise<FightResult>((resolve) => {
      const observer = new ResizeObserver(() => {
        this.resize(ctx);
        this.paint(ctx);
      });
      const finish = (): void => {
        if (signal.aborted) return;
        debugHook('__apolisFight', null);
        this.events.abort();
        observer.disconnect();
        cancelAnimationFrame(this.frame);
        this.resetInputs();
        this.dialog.close();
        this.dialog.remove();
        if (this.audio && this.audio.state !== 'closed') {
          void this.audio.close().catch(() => undefined);
        }
        resolve(this.result ?? 'quit');
      };

      this.exit.addEventListener('click', finish, { signal });
      this.endExit.addEventListener('click', finish, { signal });
      this.dialog.addEventListener('close', finish, { signal });
      this.dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        finish();
      }, { signal });
      this.dialog.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
      for (const type of ['pointerdown', 'pointerup', 'pointermove', 'click'] as const) {
        this.dialog.addEventListener(type, (event) => event.stopPropagation(), { signal });
      }

      this.bindJoystick();
      window.addEventListener('keydown', (event) => this.onKey(event, true), { capture: true, signal });
      window.addEventListener('keyup', (event) => this.onKey(event, false), { capture: true, signal });
      window.addEventListener('blur', () => this.resetInputs(), { signal });
      document.addEventListener('visibilitychange', () => this.resetInputs(), { signal });

      if (document.pointerLockElement) document.exitPointerLock();
      document.body.append(this.dialog);
      debugHook('__apolisFight', this);
      this.dialog.showModal();
      this.stage.focus();
      this.resize(ctx);
      observer.observe(this.stage);
      this.updateDisplay();

      const tick = (now: number): void => {
        if (document.hidden) {
          this.lastFrame = null;
        } else {
          const elapsed = this.lastFrame === null ? 0 : (now - this.lastFrame) / 1000;
          this.lastFrame = now;
          this.accumulator += Math.min(elapsed, 0.10);
          this.notice.update(Math.min(elapsed, 0.10));
          while (this.accumulator >= STEP && !this.result) {
            this.accumulator -= STEP;
            this.step(STEP);
          }
          this.updateDisplay();
          this.paint(ctx);
        }
        if (!this.result && !signal.aborted) this.frame = requestAnimationFrame(tick);
      };

      this.frame = requestAnimationFrame(tick);
    });
  }

  private bindAction(button: HTMLButtonElement, action: Action): void {
    const { signal } = this.events;
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.result) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      if (action === 'charge') this.chargePointers.add(event.pointerId);
      this.press(action);
    }, { signal });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(type, (event) => this.chargePointers.delete(event.pointerId), { signal });
    }
    button.addEventListener('click', (event) => {
      if (event.detail === 0 && action !== 'charge') this.press(action);
    }, { signal });
    if (action === 'charge') {
      button.addEventListener('blur', () => { this.chargeWithEnter = false; }, { signal });
    }
  }

  private bindJoystick(): void {
    const { signal } = this.events;
    const update = (event: PointerEvent): void => {
      const bounds = this.stick.getBoundingClientRect();
      const radius = bounds.width * 0.35;
      const x = (event.clientX - bounds.left - bounds.width / 2) / radius;
      const y = (event.clientY - bounds.top - bounds.height / 2) / radius;
      const length = Math.hypot(x, y);
      const scale = length < 0.12 ? 0 : 1 / Math.max(1, length);
      this.joystick.x = x * scale;
      this.joystick.y = y * scale;
      this.paintJoystick();
    };
    this.stick.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.joystickPointer !== null || this.result) return;
      event.preventDefault();
      this.joystickPointer = event.pointerId;
      this.stick.setPointerCapture(event.pointerId);
      this.unlockAudio();
      update(event);
    }, { signal });
    this.stick.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.joystickPointer) update(event);
    }, { signal });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      this.stick.addEventListener(type, (event) => {
        if (event.pointerId === this.joystickPointer) this.releaseJoystick();
      }, { signal });
    }
  }

  private paintJoystick(): void {
    const x = -50 + this.joystick.x * 76;
    const y = -50 + this.joystick.y * 76;
    this.knob.style.transform = `translate(${x}%, ${y}%)`;
  }

  private releaseJoystick(): void {
    this.joystickPointer = null;
    this.joystick.x = 0;
    this.joystick.y = 0;
    this.paintJoystick();
  }

  private resetInputs(): void {
    this.keys.clear();
    this.chargePointers.clear();
    this.chargeWithEnter = false;
    this.bufferedPunchUntil = 0;
    this.releaseJoystick();
    this.lastFrame = null;
    this.accumulator = 0;
  }

  private onKey(event: KeyboardEvent, down: boolean): void {
    if (event.code === 'Enter' && event.target === this.buttons.get('charge') && !this.result) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.chargeWithEnter = down;
      if (down && !event.repeat) this.unlockAudio();
      return;
    }
    const action = ACTION_KEYS.get(event.code);
    if (!action && !MOVE_KEYS.has(event.code)) return;
    if (this.result && event.code === 'Space') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!down) {
      this.keys.delete(event.code);
      return;
    }
    if (this.result || event.repeat || this.keys.has(event.code)) return;
    this.keys.add(event.code);
    if (action) this.press(action);
    else this.unlockAudio();
  }

  private movement(): Vector {
    const x = Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'));
    const y = Number(this.keys.has('KeyS')) - Number(this.keys.has('KeyW'));
    return x || y ? unit(x, y) : this.joystick;
  }

  private press(action: Action): void {
    if (this.result) return;
    this.unlockAudio();
    if (this.clash) {
      if (action === 'special' && this.time < this.clash.endsAt) this.clash.playerTaps++;
      return;
    }
    if (action === 'charge') return;
    if (this.perform(this.player, this.enemy, action)) {
      this.bufferedPunchUntil = 0;
    } else if (action === 'punch') {
      this.bufferedPunchUntil = this.time + 0.27;
    }
  }

  private perform(fighter: Fighter, target: Fighter, action: Exclude<Action, 'charge'>): boolean {
    if (fighter.special || fighter.health <= 0) return false;
    if (action === 'dodge') {
      if (fighter.dodgeCooldown > 0) return false;
      const movement = this.movement();
      const direction = movement.x || movement.y
        ? unit(movement.x, movement.y)
        : aim(target, fighter);
      this.dodge(fighter, direction);
      return true;
    }
    if (fighter.cooldown > 0 || fighter.stun > 0) return false;
    if (fighter === this.enemy) this.enemyAttacked();

    const direction = aim(fighter, target);
    if (direction.x) fighter.facing = Math.sign(direction.x);
    fighter.charging = false;

    if (action === 'punch') {
      fighter.combo = this.time <= fighter.comboUntil ? fighter.combo % COMBO.length : 0;
      const hit = COMBO[fighter.combo];
      fighter.combo++;
      // Combo fácil para el jugador: hay casi un segundo entre golpe y golpe.
      fighter.comboUntil = this.time + (fighter === this.player ? 0.95 : 0.67);
      fighter.cooldown = hit.recovery;
      const strong = fighter === this.player && this.transformed ? 1.25 : 1;
      fighter.punch = { landsAt: this.time + 0.09, reach: hit.reach, damage: Math.round(hit.damage * strong) };
      if (fighter === this.player && fighter.combo === COMBO.length) {
        this.feats.combos++;
        this.notice.show('¡Combo x3!');
      }
      const distance = Math.hypot(target.x - fighter.x, target.y - fighter.y);
      this.move(fighter, direction, clamp(distance - 34, 0, fighter.combo === 3 ? 26 : 17));
      this.beep(270, 165, 0.07);
      return true;
    }
    if (action === 'ball') {
      if (fighter.energy < BALL_COST) return false;
      fighter.energy -= BALL_COST;
      fighter.cooldown = 0.29;
      this.balls.push({
        x: fighter.x, y: fighter.y, owner: fighter,
        velocity: { x: direction.x * 450, y: direction.y * 450 }, life: 1.85,
      });
      this.beep(440, 650, 0.10);
      return true;
    }
    if (fighter.energy < FULL_ENERGY) return false;
    fighter.energy = 0;
    fighter.special = { direction, firesAt: this.time + 1, connected: false };
    if (fighter === this.player && this.transformed) {
      this.feats.supers++;
      this.notice.show('¡SUPERGOLPE!');
    }
    this.beep(200, 580, 0.62);
    return true;
  }

  private move(fighter: Fighter, direction: Vector, distance: number): void {
    fighter.x = clamp(fighter.x + direction.x * distance, EDGE, this.width - EDGE);
    fighter.y = clamp(fighter.y + direction.y * distance, EDGE, this.height - EDGE);
  }

  private dodge(fighter: Fighter, direction: Vector): void {
    if (fighter === this.player) {
      this.feats.dodges++;
      this.counterUntil = this.time + COUNTER_AFTER;
      if (this.time - this.enemyAttackAt <= COUNTER_BEFORE) this.counter();
      else this.notice.show('¡Esquiva!', 0.7);
    }
    const startX = fighter.x;
    const startY = fighter.y;
    fighter.dodgeCooldown = 0.82;
    fighter.invulnerable = 0.24;
    fighter.stun = 0;
    fighter.cooldown = 0.12;
    fighter.punch = null;
    fighter.charging = false;
    this.move(fighter, direction, 111);
    for (let i = 0; i <= 6; i++) {
      const x = startX + (fighter.x - startX) * i / 6;
      const y = startY + (fighter.y - startY) * i / 6;
      this.sparks(x, y, i % 2 ? '#f5ffff' : fighter.color, 3, 54);
    }
    this.beep(610, 278, 0.10);
  }

  private step(dt: number): void {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 30);
    this.advanceParticles(dt);
    if (this.clash) {
      this.advanceClash(this.clash);
      this.checkResult();
      return;
    }

    const { player, enemy } = this;
    this.advanceFighter(player, dt);
    this.advanceFighter(enemy, dt);
    if (this.bufferedPunchUntil > this.time && this.perform(player, enemy, 'punch')) {
      this.bufferedPunchUntil = 0;
    }

    const movement = this.movement();
    const holdingCharge = this.keys.has('KeyL') || this.chargePointers.size > 0 || this.chargeWithEnter;
    this.charge(player, holdingCharge, 35, dt);
    this.checkTransform();
    if (!player.special && player.stun === 0) {
      const speed = player.charging ? 72 : player.cooldown > 0 ? 175 : 235;
      this.move(player, movement, speed * dt);
    }
    this.advanceEnemy(dt);
    this.keepApart();

    if (Math.abs(player.x - enemy.x) > 3) {
      player.facing = player.x < enemy.x ? 1 : -1;
      enemy.facing = -player.facing;
    }

    this.advanceSpecials();
    if (!this.clash) {
      const playerHit = this.takePunch(player, enemy);
      const enemyHit = this.takePunch(enemy, player);
      if (playerHit) this.hit(player, enemy, playerHit.damage, playerHit.damage >= 17);
      if (enemyHit) this.hit(enemy, player, enemyHit.damage, enemyHit.damage >= 17);
      this.advanceBalls(dt);
    }
    this.checkResult();
  }

  private enemyAttacked(): void {
    this.enemyAttackAt = this.time;
    if (this.time <= this.counterUntil) this.counter();
  }

  // Contraataque: un golpe fuerte de vuelta al rival, una vez por esquiva.
  private counter(): void {
    this.counterUntil = 0;
    if (this.enemy.health <= 0) return;
    this.enemy.invulnerable = 0;
    this.enemy.punch = null;
    this.feats.counters++;
    this.notice.show('¡Contraataque!');
    this.hit(this.player, this.enemy, 14, true);
  }

  private advanceFighter(fighter: Fighter, dt: number): void {
    fighter.cooldown = Math.max(0, fighter.cooldown - dt);
    fighter.dodgeCooldown = Math.max(0, fighter.dodgeCooldown - dt);
    fighter.invulnerable = Math.max(0, fighter.invulnerable - dt);
    fighter.stun = Math.max(0, fighter.stun - dt);
    fighter.flash = Math.max(0, fighter.flash - dt);
  }

  private charge(fighter: Fighter, held: boolean, rate: number, dt: number): void {
    fighter.charging = held && !fighter.special && fighter.cooldown === 0
      && fighter.stun === 0 && fighter.invulnerable === 0;
    fighter.aura = clamp(fighter.aura + (fighter.charging ? 1.5 : -3.2) * dt, 0, 1);
    if (!fighter.charging) return;
    fighter.energy = Math.min(FULL_ENERGY, fighter.energy + rate * dt);
    if (Math.random() < dt * 36) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 23 + fighter.aura * 19;
      this.sparks(fighter.x + Math.cos(angle) * radius, fighter.y + Math.sin(angle) * radius, '#fff0a1', 1, 25);
    }
  }

  private advanceEnemy(dt: number): void {
    const { enemy, player, level } = this;
    const toward = aim(enemy, player);
    const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
    const threat = this.findThreat();
    if (threat && enemy.dodgeCooldown === 0 && !enemy.special && threat !== this.checkedThreat) {
      this.checkedThreat = threat;
      const direction = 'firesAt' in threat ? threat.direction : unit(threat.velocity.x, threat.velocity.y);
      if (Math.random() < level.dodge) {
        this.enemyChargeUntil = 0;
        this.dodge(enemy, this.sideways(enemy, direction));
      }
    }
    this.charge(enemy, this.enemyChargeUntil > this.time, level.charge, dt);
    if (enemy.special || enemy.stun > 0 || enemy.invulnerable > 0) return;

    const canAct = this.time >= this.enemyDecision && enemy.cooldown === 0;
    if (canAct && !enemy.charging) {
      this.enemyDecision = this.time + level.delay * (0.86 + Math.random() * 0.28);
      const matchingRay = player.special && player.special.firesAt - this.time >= 1 - CLASH_WINDOW;
      if (enemy.energy >= FULL_ENERGY && (matchingRay || (distance > 110 && Math.random() < 0.53))) {
        this.perform(enemy, player, 'special');
      } else if (distance < 70) {
        this.perform(enemy, player, 'punch');
      } else if (distance > 172 && enemy.energy < FULL_ENERGY && (enemy.energy < 30 || Math.random() < 0.5)) {
        this.enemyChargeUntil = this.time + (level.speed >= 170 ? 0.84 : 0.65);
      } else if (distance < 320 && enemy.energy >= BALL_COST && Math.random() < 0.52) {
        this.perform(enemy, player, 'ball');
      }
    }
    if (enemy.special) return;
    if (distance < 105) {
      this.enemyChargeUntil = 0;
      enemy.charging = false;
    }
    if (distance > 48 && !enemy.charging) {
      this.move(enemy, toward, level.speed * (enemy.cooldown > 0 ? 0.66 : 1) * dt);
    }
  }

  private findThreat(): Special | Ball | null {
    const { player, enemy } = this;
    const special = player.special;
    if (special && special.firesAt >= this.time && special.firesAt - this.time < 0.22
      && this.onRay(player, special.direction, enemy, 46)) return special;
    return this.balls.find((ball) => ball.owner === player
      && Math.hypot(enemy.x - ball.x, enemy.y - ball.y) < 126
      && this.onRay(ball, unit(ball.velocity.x, ball.velocity.y), enemy, 37)) ?? null;
  }

  private sideways(fighter: Fighter, direction: Vector): Vector {
    const x = -direction.y;
    const y = direction.x;
    const forward = Math.hypot(
      clamp(fighter.x + x * 111, EDGE, this.width - EDGE) - fighter.x,
      clamp(fighter.y + y * 111, EDGE, this.height - EDGE) - fighter.y,
    );
    const backward = Math.hypot(
      clamp(fighter.x - x * 111, EDGE, this.width - EDGE) - fighter.x,
      clamp(fighter.y - y * 111, EDGE, this.height - EDGE) - fighter.y,
    );
    return forward >= backward ? { x, y } : { x: -x, y: -y };
  }

  private keepApart(): void {
    const { player, enemy } = this;
    const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
    if (distance >= 34) return;
    const push = (34 - distance) / 2;
    this.move(player, aim(enemy, player), player.special ? 0 : enemy.special ? push * 2 : push);
    this.move(enemy, aim(player, enemy), enemy.special ? 0 : player.special ? push * 2 : push);
  }

  private takePunch(attacker: Fighter, target: Fighter): Punch | null {
    const punch = attacker.punch;
    if (!punch || punch.landsAt > this.time) return null;
    attacker.punch = null;
    return Math.hypot(target.x - attacker.x, target.y - attacker.y) <= punch.reach ? punch : null;
  }

  private advanceBalls(dt: number): void {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const ball = this.balls[i];
      ball.x += ball.velocity.x * dt;
      ball.y += ball.velocity.y * dt;
      ball.life -= dt;
      const target = ball.owner === this.player ? this.enemy : this.player;
      if (Math.hypot(ball.x - target.x, ball.y - target.y) <= 23
        && this.hit(ball.owner, target, 8, false)) {
        this.balls.splice(i, 1);
      } else if (ball.life <= 0 || ball.x < -18 || ball.x > this.width + 18
        || ball.y < -18 || ball.y > this.height + 18) {
        this.balls.splice(i, 1);
      }
    }
  }

  private onRay(start: Vector, direction: Vector, target: Vector, radius: number): boolean {
    const x = target.x - start.x;
    const y = target.y - start.y;
    return x * direction.x + y * direction.y >= 0
      && Math.abs(x * direction.y - y * direction.x) <= radius;
  }

  private advanceSpecials(): void {
    const { player, enemy } = this;
    const a = player.special;
    const b = enemy.special;
    if (a && b && !a.connected && !b.connected && Math.abs(a.firesAt - b.firesAt) <= CLASH_WINDOW) {
      if (this.time >= Math.max(a.firesAt, b.firesAt)) {
        this.clash = {
          endsAt: this.time + 3, playerTaps: 0, enemyTaps: 0,
          nextEnemyTap: this.time + 0.48,
        };
        this.bufferedPunchUntil = 0;
        this.beep(340, 730, 0.30);
      }
      return;
    }
    this.advanceBeam(player, enemy);
    this.advanceBeam(enemy, player);
  }

  private advanceBeam(fighter: Fighter, target: Fighter): void {
    const special = fighter.special;
    if (!special || this.time < special.firesAt) return;
    const age = this.time - special.firesAt;
    if (age < STEP) this.beep(540, 140, 0.28);
    if (age >= BEAM_DURATION) {
      fighter.special = null;
      fighter.cooldown = 0.26;
    } else if (age >= CLASH_WINDOW && !special.connected
      && this.onRay(fighter, special.direction, target, 36)) {
      // El rayo del jugador transformado es el supergolpe.
      special.connected = this.hit(fighter, target, fighter === this.player && this.transformed ? 46 : 38, true);
    }
  }

  private advanceClash(clash: Clash): void {
    if (clash.nextEnemyTap < clash.endsAt && this.time >= clash.nextEnemyTap) {
      clash.enemyTaps++;
      clash.nextEnemyTap += (0.9 + Math.random() * 0.2) / this.level.tapRate;
    }
    if (this.time < clash.endsAt) return;

    this.clash = null;
    const { player, enemy } = this;
    player.special = null;
    enemy.special = null;
    player.cooldown = 0.30;
    enemy.cooldown = 0.30;
    const winner = clash.playerTaps >= clash.enemyTaps ? player : enemy;
    const loser = winner === player ? enemy : player;
    loser.invulnerable = 0;
    this.hit(winner, loser, 44, true);
  }

  private hit(attacker: Fighter, target: Fighter, damage: number, strong: boolean): boolean {
    if (target.invulnerable > 0 || target.health <= 0) return false;
    const scaled = attacker === this.player ? damage : Math.round(damage * this.level.damage);
    target.health = Math.max(0, target.health - scaled);
    target.flash = 0.15;
    target.stun = strong ? 0.23 : 0.11;
    target.charging = false;
    if (target === this.enemy) this.enemyChargeUntil = 0;
    if (!target.special) this.move(target, aim(attacker, target), strong ? 32 : 10);
    if (damage < 38) attacker.energy = Math.min(FULL_ENERGY, attacker.energy + (damage === 8 ? 0 : 9));
    if (strong) this.shake = Math.max(this.shake, 6);
    this.sparks(target.x, target.y, '#fff2a1', strong ? 24 : 9, strong ? 215 : 125);
    this.beep(strong ? 176 : 325, strong ? 80 : 155, strong ? 0.22 : 0.10);
    return true;
  }

  // Con la energía al máximo el jugador se transforma: aura de su color, golpes más fuertes y supergolpe.
  private checkTransform(): void {
    const full = this.player.energy >= FULL_ENERGY || !!this.player.special;
    if (full && !this.transformed) {
      this.transformed = true;
      this.feats.transforms++;
      this.notice.show('¡Transformación! Usa 💥', 1.6);
    } else if (!full && this.transformed) {
      this.transformed = false;
    }
  }

  private checkResult(): void {
    if (this.enemy.health > 0 && this.player.health > 0) return;
    this.result = this.enemy.health === 0 ? 'win' : 'lose';
    this.resetInputs();
    this.exit.disabled = true;
    for (const button of this.buttons.values()) button.disabled = true;
    this.endHeading.textContent = this.result === 'win' ? '¡HAS GANADO!' : '¡Casi! Inténtalo otra vez';
    // Al terminar no se «sale»: se sigue jugando en el mundo, como en la lucha clásica.
    this.endExit.textContent = 'Continuar';
    this.end.hidden = false;
    this.endExit.setAttribute('aria-describedby', this.endHeading.id);
    this.endExit.focus();
    if (this.result === 'win') this.beep(392, 785, 0.32);
  }

  private sparks(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count && this.particles.length < MAX_PARTICLES; i++) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = speed * (0.24 + Math.random() * 0.76);
      const duration = 0.17 + Math.random() * 0.25;
      this.particles.push({
        x, y, color, life: duration, duration, size: 2 + Math.random() * 5,
        vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity,
      });
    }
  }

  private advanceParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const particle = this.particles[i];
      particle.life -= dt;
      if (particle.life <= 0) {
        const last = this.particles.pop();
        if (last && i < this.particles.length) this.particles[i] = last;
      } else {
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
      }
    }
  }

  private updateDisplay(): void {
    const { player, enemy, playerMeters, enemyMeters, clash } = this;
    if (playerMeters.health.value !== player.health) playerMeters.health.value = player.health;
    if (enemyMeters.health.value !== enemy.health) enemyMeters.health.value = enemy.health;
    const playerEnergy = Math.floor(player.energy);
    const enemyEnergy = Math.floor(enemy.energy);
    if (playerMeters.energy.value !== playerEnergy) playerMeters.energy.value = playerEnergy;
    if (enemyMeters.energy.value !== enemyEnergy) enemyMeters.energy.value = enemyEnergy;

    const ray = this.buttons.get('special');
    const ready = String(Boolean(clash) || (player.energy >= FULL_ENERGY && !player.special));
    if (ray && ray.dataset.ready !== ready) {
      ray.dataset.ready = ready;
      ray.setAttribute('aria-label', ready === 'true' ? 'Rayo listo' : 'Rayo');
    }
    const charge = this.buttons.get('charge');
    const held = String(player.charging && !clash);
    if (charge && charge.dataset.held !== held) charge.dataset.held = held;
    if (this.clashNotice.hidden === Boolean(clash)) this.clashNotice.hidden = !clash;
    if (clash) {
      const seconds = Math.ceil(clash.endsAt - this.time);
      const text = `Tú ${clash.playerTaps} · Rival ${clash.enemyTaps} · ${seconds} s`;
      if (this.clashCount.textContent !== text) this.clashCount.textContent = text;
    }
  }

  private resize(ctx: CanvasRenderingContext2D): void {
    const stageWidth = this.stage.clientWidth;
    const stageHeight = this.stage.clientHeight;
    if (stageWidth < 1 || stageHeight < 1) return;
    const ratio = Math.min(1.65, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(stageWidth * ratio));
    const height = Math.max(1, Math.round(stageHeight * ratio));
    if (this.canvas.width === width && this.canvas.height === height && this.sky) return;
    const previousWidth = this.width;
    const previousHeight = this.height;
    const scale = Math.min(width, height) / 330;
    this.width = width / scale;
    this.height = height / scale;
    this.canvas.width = width;
    this.canvas.height = height;

    if (!previousWidth || !previousHeight) {
      this.player.x = this.width * 0.28;
      this.enemy.x = this.width * 0.72;
      this.player.y = this.height * 0.61;
      this.enemy.y = this.height * 0.39;
    } else {
      for (const object of [this.player, this.enemy, ...this.balls, ...this.particles]) {
        object.x += (this.width - previousWidth) / 2;
        object.y += (this.height - previousHeight) / 2;
      }
      this.move(this.player, this.joystick, 0);
      this.move(this.enemy, this.joystick, 0);
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    this.sky = ctx.createLinearGradient(0, 0, 0, this.height);
    this.sky.addColorStop(0, '#428cba');
    this.sky.addColorStop(0.52, '#83cfdf');
    this.sky.addColorStop(1, '#e8e8bd');
  }

  private paint(ctx: CanvasRenderingContext2D): void {
    if (!this.sky) return;
    if (this.arena) paintArena(ctx, this.width, this.height, this.height * 0.82, this.arena, this.time);
    else {
      ctx.fillStyle = this.sky;
      ctx.fillRect(0, 0, this.width, this.height);
      this.paintScenery(ctx);
    }

    ctx.save();
    ctx.translate(Math.sin(this.time * 143) * this.shake, Math.cos(this.time * 181) * this.shake * 0.65);
    ctx.lineCap = 'round';
    if (this.clash) this.paintClash(ctx);
    else {
      this.paintBeam(ctx, this.enemy);
      this.paintBeam(ctx, this.player);
    }
    for (const ball of this.balls) {
      ctx.globalAlpha = 0.32;
      ellipse(ctx, ball.x, ball.y, 13, 13, '#d6faff');
      ctx.globalAlpha = 1;
      ellipse(ctx, ball.x, ball.y, 8, 8, '#216aba');
      ellipse(ctx, ball.x - 1, ball.y - 2, 5, 5, '#d6faff');
    }
    this.paintFighter(ctx, this.enemy);
    this.paintFighter(ctx, this.player);
    for (const particle of this.particles) {
      ctx.globalAlpha = particle.life / particle.duration;
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
    }
    ctx.restore();
  }

  private paintScenery(ctx: CanvasRenderingContext2D): void {
    const focusX = (this.player.x + this.enemy.x - this.width) / 2;
    const focusY = (this.player.y + this.enemy.y - this.height) / 2;
    ellipse(ctx, this.width * 0.77, this.height * 0.19, 27, 27, '#fff1be');
    const drift = ((this.time * 8 + focusX * 0.10) % 204 + 204) % 204;
    ctx.globalAlpha = 0.70;
    for (let index = -1; index < Math.ceil(this.width / 204) + 1; index++) {
      const x = index * 204 - drift;
      const y = this.height * (Math.abs(index % 2) === 0 ? 0.24 : 0.43) - focusY * 0.06;
      ellipse(ctx, x + 44, y, 52, 10, '#f2faf2');
      ellipse(ctx, x + 28, y - 7, 23, 12, '#f2faf2');
      ellipse(ctx, x + 54, y - 6, 18, 12, '#f2faf2');
    }
    ctx.globalAlpha = 1;
    this.paintRidge(ctx, '#83aebc', focusX * 0.15, this.height * 0.80 - focusY * 0.08, 110, 53);
    this.paintRidge(ctx, '#5995a7', focusX * 0.24, this.height * 0.94 - focusY * 0.14, 88, 34);
  }

  private paintRidge(ctx: CanvasRenderingContext2D, color: string, offset: number, y: number, gap: number, lift: number): void {
    const first = Math.floor(offset / gap) - 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(first * gap - offset, this.height);
    for (let index = first; index * gap - offset <= this.width + gap; index++) {
      const x = index * gap - offset;
      const peak = lift * (0.64 + 0.36 * Math.sin(index * 2.65 + lift));
      ctx.lineTo(x, y);
      ctx.lineTo(x + gap * 0.42, y - peak);
      ctx.lineTo(x + gap * 0.62, y - peak * 0.76);
    }
    ctx.lineTo(this.width + 2 * gap, this.height);
    ctx.closePath();
    ctx.fill();
  }

  private paintFighter(ctx: CanvasRenderingContext2D, fighter: Fighter): void {
    const bob = Math.sin(this.time * 8 + fighter.facing) * 2;
    const super_ = fighter === this.player && this.transformed;
    const glow = super_ ? Math.max(fighter.aura, 0.8 + Math.sin(this.time * 9) * 0.2) : fighter.aura;
    if (glow > 0) {
      const radius = 24 + glow * 19;
      ctx.globalAlpha = glow * (super_ ? 0.42 : 0.24);
      ellipse(ctx, fighter.x, fighter.y, radius, radius, super_ ? this.aura : '#fff2ad');
      ctx.globalAlpha = glow * 0.82;
      ctx.strokeStyle = super_ ? this.aura : '#fff6c6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(fighter.x, fighter.y, radius, this.time * 3, this.time * 3 + Math.PI * 1.55);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.translate(fighter.x, fighter.y);
    ctx.scale(fighter.facing, 1);
    const extension = fighter.punch ? 9 + fighter.combo * 3 : 0;
    const wing = Math.sin(this.time * 17) * 3;
    ellipse(ctx, -17, -2 - wing, 15, 7, '#c6f4ee');
    ellipse(ctx, -16, 8 + wing, 12, 6, '#97d5df');
    ellipse(ctx, 0, 12 + bob, 11, 12, '#3a6075');
    ellipse(ctx, -2, 9 + bob, 14, 13, fighter.color);
    ellipse(ctx, 8 + extension, 8 + bob, 8, 6, '#fff1bb');
    ellipse(ctx, 0, -6 + bob, 19, 17, '#25455c');
    ellipse(ctx, 0, -8 + bob, 16, 14, fighter.flash > 0 ? '#fff6cc' : fighter.color);
    ellipse(ctx, 5, -7 + bob, 12, 8, '#17364c');
    ellipse(ctx, 3, -8 + bob, 2.3, 3.2, '#c8faf2');
    ellipse(ctx, 11, -8 + bob, 2.3, 3.2, '#c8faf2');
    ellipse(ctx, -9, -17 + bob, 4, 2, '#f9f8cf');
    if (super_) {
      // Pelo de punta del color del aura.
      ctx.fillStyle = this.aura;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(-8 + i * 8, -18 + bob);
        ctx.lineTo(-4 + i * 8, -32 + bob - (i === 0 ? 5 : 0));
        ctx.lineTo(2 + i * 8, -18 + bob);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private paintBeam(ctx: CanvasRenderingContext2D, fighter: Fighter): void {
    const special = fighter.special;
    if (!special) return;
    const length = Math.hypot(this.width, this.height) + 32;
    const end = {
      x: fighter.x + special.direction.x * length,
      y: fighter.y + special.direction.y * length,
    };
    const age = this.time - special.firesAt;
    if (age < 0) {
      ctx.globalAlpha = 0.40 + (1 + age) * 0.26;
      beamLine(ctx, fighter, end, '#fff1ab', 2);
      const radius = 10 + (1 + age) * 20;
      ellipse(ctx, fighter.x, fighter.y, radius, radius, '#fff0a9');
      ctx.globalAlpha = 1;
      return;
    }
    const width = 37 + Math.sin(this.time * 70) * 4;
    this.paintRay(ctx, fighter, end, fighter === this.player ? '#58e6ed' : '#f7a55c', width);
  }

  private paintClash(ctx: CanvasRenderingContext2D): void {
    const clash = this.clash;
    if (!clash) return;
    const position = clamp(0.5 + (clash.playerTaps - clash.enemyTaps) * 0.019, 0.25, 0.75);
    const center = {
      x: this.player.x + (this.enemy.x - this.player.x) * position,
      y: this.player.y + (this.enemy.y - this.player.y) * position,
    };
    const pulse = Math.sin(this.time * 29) * 4;
    this.paintRay(ctx, this.player, center, '#58e6ed', 32 + pulse);
    this.paintRay(ctx, this.enemy, center, '#f7a55c', 32 - pulse);
    ctx.globalAlpha = 0.38;
    ellipse(ctx, center.x, center.y, 34 + pulse, 34 + pulse, '#fff0a9');
    ctx.globalAlpha = 1;
    ellipse(ctx, center.x, center.y, 16 + pulse, 16 + pulse, '#ffffff');
  }

  private paintRay(ctx: CanvasRenderingContext2D, start: Vector, end: Vector, color: string, width: number): void {
    ctx.globalAlpha = 0.27;
    beamLine(ctx, start, end, color, width * 1.6);
    ctx.globalAlpha = 0.88;
    beamLine(ctx, start, end, color, width);
    ctx.globalAlpha = 1;
    beamLine(ctx, start, end, '#fff9dc', width * 0.47);
  }

  private unlockAudio(): void {
    if (typeof AudioContext === 'undefined') return;
    try {
      this.audio ??= new AudioContext();
      if (this.audio.state === 'suspended') void this.audio.resume().catch(() => undefined);
    } catch {
      this.audio = null;
    }
  }

  private beep(start: number, end: number, duration: number): void {
    const audio = this.audio;
    if (!audio || audio.state !== 'running') return;
    const now = audio.currentTime;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(start, now);
    oscillator.frequency.exponentialRampToValueAtTime(end, now + duration);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }
}

export class EnergyFight {
  private active: Promise<FightResult> | null = null;

  start(opts: FightOptions): Promise<FightResult> {
    this.active ??= new EnergyRound(opts).play().finally(() => {
      this.active = null;
    });
    return this.active;
  }
}
