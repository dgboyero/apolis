import type {
  AttackKind, BrainEvent, BrainMode, BrainSnapshot, Fighter, GiantDef, GiantPart, Shape,
} from './types';

const SHIELD_PARTS = ['shieldL', 'shieldR'] as const;
const WALK_RANGE = 5;
const WALK_EPSILON = 1e-9;

type ShieldTap = { id: string; expires: number };
type Rect = Extract<Shape, { k: 'rect' }>;

export function shapeContains(s: Shape, x: number, z: number): boolean {
  const dx = x - s.x;
  const dz = z - s.z;
  if (s.k === 'rect') {
    const sin = Math.sin(s.yaw);
    const cos = Math.cos(s.yaw);
    const forward = dx * sin + dz * cos;
    const side = dx * cos - dz * sin;
    return forward >= 0 && forward <= s.len && Math.abs(side) <= s.w / 2;
  }
  const distanceSquared = dx * dx + dz * dz;
  if (s.k === 'circle') return distanceSquared <= s.r * s.r;
  return distanceSquared >= s.r0 * s.r0 && distanceSquared <= s.r1 * s.r1;
}

export class GiantBrain {
  private events: BrainEvent[] = [];
  private fighters: Fighter[] = [];
  private readonly distractAfter = new Map<string, number>();
  private randomState: number;
  private now = 0;
  private modeEnds = Infinity;
  private emptySince: number | null = null;
  private focus: { id: string; expires: number } | null = null;

  private x = 0;
  private z = 0;
  private yaw = 0;
  private hp: number;
  private maxHp: number;
  private playerCount = 1;
  private phaseIndex = 0;
  private mode: BrainMode = 'sleep';
  private attack: AttackKind | null = null;
  private lastAttack: AttackKind | null = null;
  private shapes: Shape[] = [];
  private charge: Rect | null = null;
  private shields: [boolean, boolean] = [false, false];
  private taps: [ShieldTap | null, ShieldTap | null] = [null, null];
  private attackCount = 0;

  constructor(private readonly def: GiantDef, seed: number) {
    this.randomState = seed >>> 0;
    this.hp = this.maxHp = this.scaledHp(1);
    this.preparePhase();
  }

  drain(): BrainEvent[] {
    const pending = this.events;
    this.events = [];
    return pending;
  }

  get snapshot(): BrainSnapshot {
    return {
      x: Math.round(this.x * 100) / 100 || 0,
      z: Math.round(this.z * 100) / 100 || 0,
      yaw: Math.round(this.yaw * 1000) / 1000 || 0,
      hp: this.hp,
      maxHp: this.maxHp,
      phase: this.phaseIndex,
      mode: this.mode,
      modeLeft: this.awake && this.mode !== 'walk' ? Math.max(0, this.modeEnds - this.now) : 0,
      attack: this.attack,
      shapes: this.copyShapes(),
      shields: [this.shields[0], this.shields[1]],
      coreOpen: this.coreOpen,
      backOpen: this.backOpen,
      target: this.awake ? this.target?.id ?? null : null,
      focusLeft: this.focus ? Math.max(0, this.focus.expires - this.now) : 0,
    };
  }

  get awake(): boolean {
    return this.mode !== 'sleep' && this.mode !== 'down';
  }

  start(fighters: Fighter[]): void {
    if (this.mode !== 'sleep') return;
    this.enter('roar', 2.5);
    this.setFighters(fighters);
    this.events.push({ e: 'wake' });
  }

  setFighters(fighters: Fighter[]): void {
    const byId = new Map<string, Fighter>();
    for (const fighter of fighters) byId.set(fighter.id, { ...fighter });
    this.fighters = [...byId.values()];
    if (this.focus && !byId.has(this.focus.id)) this.focus = null;
    if (!this.awake) return;

    const count = this.fighters.filter(fighter => !fighter.helper).length;
    this.emptySince = count === 0 ? this.emptySince ?? this.now : null;
    const players = Math.min(4, Math.max(1, count));
    if (players > this.playerCount) {
      const nextMax = this.scaledHp(players);
      this.hp = nextMax * (this.hp / this.maxHp);
      this.maxHp = nextMax;
      this.playerCount = players;
    }
  }

  update(dt: number): void {
    if (!this.awake || !Number.isFinite(dt) || dt <= 0) return;
    const end = this.now + dt;

    while (this.awake) {
      this.expire();
      const emptyDeadline = this.emptySince === null ? Infinity : this.emptySince + 12;
      if (this.now >= emptyDeadline && end > emptyDeadline) {
        this.reset();
        return;
      }

      const target = this.target;
      const arrival = this.mode === 'walk' ? this.walkArrival(target) : Infinity;
      if (this.now >= this.modeEnds || arrival === 0) {
        this.advance(target);
        continue;
      }
      if (this.now >= end) return;

      const next = Math.min(
        end, this.modeEnds, this.now + arrival, emptyDeadline,
        this.focus?.expires ?? Infinity,
        this.taps[0]?.expires ?? Infinity,
        this.taps[1]?.expires ?? Infinity,
      );
      this.move(target, next);
      this.now = next;
    }
  }

  hit(id: string, part: GiantPart, power: number): void {
    if (!this.awake) return;
    if (this.mode === 'roar') {
      this.events.push({ e: 'blocked', part, id });
      return;
    }

    if (part === 'shieldL' || part === 'shieldR') {
      const index = part === 'shieldL' ? 0 : 1;
      if (!this.shields[index]) return;
      const tap = this.taps[index];
      if (tap && tap.id !== id && this.now < tap.expires) {
        this.shields[index] = false;
        this.taps[index] = null;
        this.events.push({ e: 'shieldBroken', part, ids: [tap.id, id] });
      } else {
        this.taps[index] = { id, expires: this.now + 0.9 };
        this.events.push({ e: 'shieldTap', part, id });
      }
      return;
    }

    const open = part === 'core' ? this.coreOpen : this.backOpen && id !== this.focus?.id;
    if (!open) {
      this.events.push({ e: 'blocked', part, id });
      return;
    }
    if (!Number.isFinite(power) || power <= 0) return;

    const amount = part === 'back' ? Math.ceil(power * 1.5) : power;
    this.hp = Math.max(0, this.hp - amount);
    this.events.push({ e: 'damage', part, id, amount });
    if (this.hp === 0) {
      this.enter('down');
      this.focus = null;
      this.taps = [null, null];
      this.events.push({ e: 'defeated' });
    } else if (this.phaseIndex + 1 < this.def.phases.length &&
               this.hp <= this.phase.until * this.maxHp) {
      this.phaseIndex++;
      this.preparePhase();
      this.enter('roar', 2.5);
      this.events.push({ e: 'phase', index: this.phaseIndex });
    }
  }

  distract(id: string): boolean {
    if (!this.awake || !this.phase.distract ||
        this.now < (this.distractAfter.get(id) ?? 0) ||
        !this.fighters.some(fighter => fighter.id === id)) return false;

    this.focus = { id, expires: this.now + 6 };
    this.distractAfter.set(id, this.now + 8);
    this.events.push({ e: 'focus', id });
    return true;
  }

  // Sigue la pelea donde la dejó otro anfitrión (relevo en plena lucha): vida, fase, sitio y escudos.
  resume(snap: BrainSnapshot, players: number): void {
    if (snap.mode === 'sleep' || snap.mode === 'down') return;
    const phase = Math.max(0, Math.min(this.def.phases.length - 1, Math.floor(snap.phase) || 0));
    this.phaseIndex = phase;
    this.preparePhase();
    this.playerCount = Math.min(4, Math.max(1, Math.floor(players) || 1));
    this.maxHp = snap.maxHp > 0 ? snap.maxHp : this.scaledHp(this.playerCount);
    this.hp = Math.max(1, Math.min(this.maxHp, snap.hp));
    this.x = snap.x || 0;
    this.z = snap.z || 0;
    this.yaw = snap.yaw || 0;
    this.shields = [snap.shields[0], snap.shields[1]];
    if (snap.mode === 'rest') this.enter('rest', Math.max(1, snap.modeLeft));
    else this.enter('walk');
  }

  reset(): void {
    this.enter('sleep');
    this.x = this.z = this.yaw = 0;
    this.phaseIndex = 0;
    this.playerCount = 1;
    this.hp = this.maxHp = this.scaledHp(1);
    this.emptySince = null;
    this.focus = null;
    this.lastAttack = null;
    this.fighters = [];
    this.distractAfter.clear();
    this.preparePhase();
    this.events.push({ e: 'reset' });
  }

  private get phase() {
    return this.def.phases[this.phaseIndex];
  }

  private get radius(): number {
    return Math.max(0, this.def.arenaRadius - 4);
  }

  private get target(): Fighter | null {
    if (this.focus) {
      const focused = this.fighters.find(fighter => fighter.id === this.focus?.id);
      if (focused) return focused;
    }

    let nearest: Fighter | null = null;
    let best = Infinity;
    for (const fighter of this.fighters) {
      const distance = Math.hypot(fighter.x - this.x, fighter.z - this.z);
      if (distance < best) {
        nearest = fighter;
        best = distance;
      }
    }
    return nearest;
  }

  private get coreOpen(): boolean {
    return this.mode === 'rest' && !this.shields[0] && !this.shields[1];
  }

  private get backOpen(): boolean {
    return this.awake && this.phase.distract && this.focus !== null;
  }

  private scaledHp(players: number): number {
    return Math.round(this.def.hpBase * (1 + 0.6 * (players - 1)));
  }

  private copyShapes(): Shape[] {
    return this.shapes.map(shape => ({ ...shape }));
  }

  private preparePhase(): void {
    this.shields = [this.phase.shields, this.phase.shields];
    this.taps = [null, null];
    this.attackCount = 0;
  }

  private enter(mode: BrainMode, duration = Infinity): void {
    this.mode = mode;
    this.modeEnds = this.now + duration;
    if (mode === 'warn' || mode === 'strike') return;
    this.attack = null;
    this.shapes = [];
    this.charge = null;
  }

  private expire(): void {
    if (this.focus && this.now >= this.focus.expires) this.focus = null;
    for (const index of [0, 1] as const) {
      const tap = this.taps[index];
      if (!tap || this.now < tap.expires) continue;
      this.taps[index] = null;
      this.events.push({ e: 'needPartner', part: SHIELD_PARTS[index], id: tap.id });
    }
  }

  private walkArrival(target: Fighter | null): number {
    if (!target) return Infinity;
    const dx = target.x - this.x;
    const dz = target.z - this.z;
    const distance = Math.hypot(dx, dz);
    if (distance <= WALK_RANGE + WALK_EPSILON) return 0;
    if (this.phase.speed <= 0) return Infinity;

    const travel = distance - WALK_RANGE;
    const fraction = travel / distance;
    const reach = Math.hypot(this.x + dx * fraction, this.z + dz * fraction);
    return reach <= this.radius + WALK_EPSILON ? travel / this.phase.speed : Infinity;
  }

  private move(target: Fighter | null, next: number): void {
    if (this.mode === 'strike' && this.charge) {
      const line = this.charge;
      const distance = line.len * (1 - (this.modeEnds - next) / 0.5);
      this.place(line.x + Math.sin(line.yaw) * distance, line.z + Math.cos(line.yaw) * distance);
      return;
    }
    if (!target || this.mode === 'warn' || this.mode === 'strike') return;

    const dx = target.x - this.x;
    const dz = target.z - this.z;
    const distance = Math.hypot(dx, dz);
    if (distance === 0) return;
    const dt = next - this.now;
    const turn = Math.atan2(dx, dz) - this.yaw;
    const shortest = Math.atan2(Math.sin(turn), Math.cos(turn));
    const maxTurn = 2.5 * dt;
    const yaw = this.yaw + Math.max(-maxTurn, Math.min(maxTurn, shortest));
    this.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));

    if (this.mode === 'walk') {
      const step = Math.min(distance - WALK_RANGE, Math.max(0, this.phase.speed) * dt) / distance;
      this.place(this.x + dx * step, this.z + dz * step);
    }
  }

  private place(x: number, z: number): void {
    const distance = Math.hypot(x, z);
    const scale = distance > this.radius ? this.radius / distance : 1;
    this.x = x * scale;
    this.z = z * scale;
  }

  private advance(target: Fighter | null): void {
    switch (this.mode) {
      case 'roar':
        this.enter('walk', 2.5);
        break;
      case 'walk':
        this.warn(target);
        break;
      case 'warn':
        this.strike();
        break;
      case 'strike':
        this.attackCount++;
        if (this.attackCount >= this.phase.attacksBeforeRest) {
          this.enter('rest', this.phase.rest);
          this.events.push({ e: 'rest' });
        } else {
          this.enter('walk', 2.5);
        }
        break;
      case 'rest':
        this.attackCount = 0;
        this.events.push({ e: 'restEnd' });
        this.enter('walk', 2.5);
        break;
    }
  }

  private warn(target: Fighter | null): void {
    const choices = this.phase.attacks.filter(attack => attack !== this.lastAttack);
    const pool = choices.length > 0 ? choices : this.phase.attacks;
    const attack = pool[Math.floor(this.random() * pool.length)] ?? 'slam';

    this.enter('warn', this.phase.warn);
    this.attack = this.lastAttack = attack;
    this.shapes = this.buildShapes(attack, target);
    this.events.push({ e: 'warn', attack, shapes: this.copyShapes() });
  }

  private buildShapes(attack: AttackKind, target: Fighter | null): Shape[] {
    const { x, z } = this;
    if (attack === 'slam') return [{ k: 'circle', x, z, r: 5 }];
    if (attack === 'wave') return [{ k: 'ring', x, z, r0: 4, r1: this.def.arenaRadius + 2 }];
    if (attack === 'rain') {
      const circles: Shape[] = this.fighters.map(fighter => ({
        k: 'circle', x: fighter.x, z: fighter.z, r: 2.2,
      }));
      for (let i = 0; i < 2; i++) {
        const angle = this.random() * 2 * Math.PI;
        const radius = Math.sqrt(this.random()) * Math.max(0, this.def.arenaRadius - 2.2);
        circles.push({ k: 'circle', x: Math.sin(angle) * radius, z: Math.cos(angle) * radius, r: 2.2 });
      }
      return circles;
    }

    const dx = target ? target.x - x : 0;
    const dz = target ? target.z - z : 0;
    const yaw = dx === 0 && dz === 0 ? this.yaw : Math.atan2(dx, dz);
    if (attack === 'sweep') return [{ k: 'rect', x, z, yaw, len: 12, w: 3 }];

    const dot = x * Math.sin(yaw) + z * Math.cos(yaw);
    const discriminant = dot * dot + this.radius ** 2 - x * x - z * z;
    const len = Math.max(0, Math.sqrt(Math.max(0, discriminant)) - dot);
    this.charge = { k: 'rect', x, z, yaw, len, w: 3.5 };
    return [this.charge];
  }

  private strike(): void {
    const attack = this.attack;
    if (attack === null) return;
    this.enter('strike', 0.5);
    this.events.push({ e: 'strike', attack, shapes: this.copyShapes() });
    for (const fighter of this.fighters) {
      const shape = this.shapes.find(s => shapeContains(s, fighter.x, fighter.z));
      if (!shape) continue;
      const dx = fighter.x - shape.x;
      const dz = fighter.z - shape.z;
      let kx: number;
      let kz: number;
      if (shape.k === 'rect') {
        const nx = Math.cos(shape.yaw);
        const nz = -Math.sin(shape.yaw);
        const side = dx * nx + dz * nz < 0 ? -1 : 1;
        kx = nx * side;
        kz = nz * side;
      } else {
        const distance = Math.hypot(dx, dz);
        kx = distance === 0 ? Math.sin(this.yaw) : dx / distance;
        kz = distance === 0 ? Math.cos(this.yaw) : dz / distance;
      }
      this.events.push({ e: 'hitPlayer', id: fighter.id, kx, kz });
    }
  }

  private random(): number {
    this.randomState = (this.randomState + 0x6d2b79f5) | 0;
    let value = Math.imul(this.randomState ^ (this.randomState >>> 15), 1 | this.randomState);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
}
