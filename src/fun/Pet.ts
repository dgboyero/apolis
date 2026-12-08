import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { Block } from '../world/blocks';
import { profile, saveProfile, petLevel, type PetKind } from './FunState';
import { buildPetModel, animatePet, type PetModel } from './PetModels';
import { funSound, funToast, makeLabel, type Label } from './ui';
import { skillsAt, nextSkill } from './Mounts';

// El orden importa: viaja por red como número (el caballo va el último para que los móviles antiguos lo ignoren).
export const PET_KINDS: PetKind[] = ['dog', 'cat', 'dragon', 'horse'];
export const PET_INFO: Record<PetKind, { name: string; emoji: string; label: string; text: string }> = {
  dog: { name: 'Pipo', emoji: '🐶', label: 'Perrito', text: 'Tiene muy buen olfato para los cofres.' },
  cat: { name: 'Misi', emoji: '🐱', label: 'Gatito', text: 'Salta muy alto y encuentra minerales.' },
  dragon: { name: 'Chispa', emoji: '🐲', label: 'Dragoncito', text: 'Un dragón bebé. Montado, vuela desde el nivel 2.' },
  horse: { name: 'Trueno', emoji: '🐴', label: 'Caballito', text: 'El más rápido. Montado, galopa y nada.' },
};

// Comida que acepta la mascota, por orden de preferencia.
const FOODS = ['apple', 'bread', 'carrot', 'strawberry', 'corn', 'tomato', 'crop', 'egg', 'milk', 'pumpkin'];
const FOOD_EMOJI: Record<string, string> = {
  apple: '🍎', bread: '🍞', carrot: '🥕', strawberry: '🍓', corn: '🌽', tomato: '🍅', crop: '🌾', egg: '🥚', milk: '🥛', pumpkin: '🎃',
};

interface Find {
  kind: 'star' | 'chest' | 'ore';
  block?: Block;
  x: number;
  y: number;
  z: number;
}

const ORE_NAMES: Partial<Record<Block, [string, string, number]>> = {
  [Block.DiamondOre]: ['un diamante', '💎', 5],
  [Block.GoldOre]: ['oro', '🟡', 4],
  [Block.LapisOre]: ['lapislázuli', '🔵', 3],
  [Block.RedOre]: ['piedra roja', '🔴', 3],
  [Block.IronOre]: ['hierro', '⚪', 2],
};

const GRAVITY = 22;

// Tamaño al ir montado: la mascota crece para que quepa el jinete (lomo a algo más de un bloque).
const rideScales = new Map<PetKind, number>();
export function rideScale(kind: PetKind): number {
  let s = rideScales.get(kind);
  if (s === undefined) {
    const size = new THREE.Box3().setFromObject(buildPetModel(kind).root).getSize(new THREE.Vector3());
    s = Math.max(1, 1.35 / Math.max(0.3, size.y));
    rideScales.set(kind, s);
  }
  return s;
}

export class Pet {
  kind: PetKind | null = null;
  private model: PetModel | null = null;
  private readonly root = new THREE.Group();
  readonly pos = new THREE.Vector3();
  private vy = 0;
  private yaw = 0;
  private onGround = false;
  private time = 0;
  private speed = 0;
  private sniff = 0;
  private sniffTimer = 3;
  happy = 0;
  private scanTimer = 2;
  private find: Find | null = null;
  private findTimer = 0;
  private readonly noticed = new Set<string>();
  private readonly label: Label = makeLabel(256, 56, 1.3);
  private readonly bubble: Label = makeLabel(128, 96, 0.9);
  private bubbleTimer = 0;
  private readonly hearts: Array<{ s: THREE.Sprite; t: number; vx: number; vz: number }> = [];
  private heartMaterial: THREE.SpriteMaterial | null = null;
  private patCooldown = 0;
  private lastLevel = 1;
  // Montada por el jugador (src/fun/Ride.ts): va debajo de él y no busca cosas por su cuenta.
  riding = false;
  // Con Olfato montado sigue oliendo tesoros aunque vayas encima.
  sniffRiding = false;

  constructor(
    private readonly ctx: GameContext,
    private readonly hooks: {
      stars: () => Array<{ x: number; y: number; z: number }>;
      event: (name: string) => void;
    },
  ) {
    this.root.visible = false;
    this.label.sprite.position.y = 1.25;
    this.bubble.sprite.position.y = 1.85;
    this.bubble.sprite.visible = false;
    this.root.add(this.label.sprite, this.bubble.sprite);
    ctx.scene.add(this.root);
    if (profile.pet) this.setKind(profile.pet, false);
  }

  get name(): string {
    return this.kind ? PET_INFO[this.kind].name : '';
  }

  get level(): number {
    return this.kind ? petLevel(profile.petXp[this.kind]).level : 1;
  }

  setKind(kind: PetKind, announce = true): void {
    if (this.model) this.root.remove(this.model.root);
    this.kind = kind;
    profile.pet = kind;
    saveProfile();
    this.model = buildPetModel(kind);
    this.root.add(this.model.root);
    this.root.visible = true;
    this.placeNearPlayer();
    this.lastLevel = this.level;
    this.refreshLabel();
    if (announce) {
      this.happy = 1;
      this.vy = 6;
      this.sound();
    }
  }

  // Detrás del jugador, en el suelo.
  placeNearPlayer(): void {
    const p = this.ctx.player;
    const x = p.pos.x + Math.sin(p.yaw) * 2;
    const z = p.pos.z + Math.cos(p.yaw) * 2;
    this.pos.set(x, this.groundAt(x, z, p.pos.y + 1), z);
    this.vy = 0;
  }

  private sound(): void {
    funSound(this.kind === 'cat' ? 'meow' : this.kind === 'dragon' ? 'roar' : 'bark');
  }

  setRiding(on: boolean): void {
    if (!this.kind) return;
    this.riding = on;
    this.label.sprite.visible = !on;
    if (on) this.bubble.sprite.visible = false;
    else {
      this.placeNearPlayer();
      this.happy = 1;
    }
    this.refreshLabel();
  }

  private refreshLabel(): void {
    this.label.draw(`${this.name} · nivel ${this.level}`);
    const s = this.riding && this.kind ? rideScale(this.kind) : 1 + (this.level - 1) * 0.05;
    this.model?.root.scale.setScalar(s);
    this.label.sprite.position.y = 1.15 * s;
    this.bubble.sprite.position.y = 1.75 * s;
  }

  private groundAt(x: number, z: number, fromY: number): number {
    const w = this.ctx.world;
    const bx = Math.floor(x), bz = Math.floor(z);
    for (let y = Math.floor(fromY + 0.6); y >= Math.floor(fromY) - 10; y--) {
      if (w.isSolid(bx, y, bz) && !w.isSolid(bx, y + 1, bz)) return y + 1;
    }
    return w.surfaceHeight(bx, bz);
  }

  // ¿Está cerca y a la vista para acariciar o dar de comer?
  canInteract(): boolean {
    if (!this.kind || !this.root.visible) return false;
    const p = this.ctx.player;
    const eye = p.eye();
    const to = new THREE.Vector3(this.pos.x - eye.x, this.pos.y + 0.4 - eye.y, this.pos.z - eye.z);
    const d = to.length();
    if (d > 3.6) return false;
    return to.normalize().dot(p.lookDir()) > 0.75;
  }

  addXp(n: number): void {
    if (!this.kind) return;
    profile.petXp[this.kind] += n;
    saveProfile();
    const level = this.level;
    if (level > this.lastLevel) {
      this.lastLevel = level;
      // Aviso con la habilidad nueva (o la que viene después).
      const fresh = skillsAt(this.kind, level);
      const next = nextSkill(this.kind, level);
      const extra = fresh.length ? ` Nuevo: ${fresh.map((k) => `${k.icon} ${k.name}`).join(' y ')}`
        : next ? ` En el nivel ${next.level}: ${next.icon} ${next.name}` : '';
      funToast(PET_INFO[this.kind].emoji, `¡${this.name} sube a nivel ${level}!${extra}`);
      if (fresh.length) this.ctx.say(`${fresh[0].icon} ${fresh[0].text}`);
      funSound('prize');
      this.vy = 7;
      this.happy = 1;
      this.hooks.event('petLevel');
    }
    this.refreshLabel();
  }

  pat(): void {
    if (!this.kind) return;
    this.happy = 1;
    this.vy = this.onGround ? 4.5 : this.vy;
    this.spawnHearts(5);
    funSound('pet');
    if (this.patCooldown <= 0) {
      this.patCooldown = 4;
      this.addXp(2);
    }
    this.showBubble('💖');
    this.hooks.event('petPat');
  }

  feed(): boolean {
    if (!this.kind) return false;
    const inv = this.ctx.inventory;
    const food = FOODS.find((f) => inv.count(f) > 0);
    if (!food || !inv.remove(food, 1)) {
      this.ctx.say(`${this.name} tiene hambre. Busca fruta o comida de la granja`);
      return false;
    }
    this.happy = 1;
    this.vy = this.onGround ? 5 : this.vy;
    this.showBubble(FOOD_EMOJI[food] ?? '😋');
    funSound('eat');
    this.spawnHearts(3);
    this.addXp(8);
    this.hooks.event('petFeed');
    return true;
  }

  private showBubble(text: string, seconds = 2): void {
    this.bubble.draw(text, 'rgba(255,255,255,.92)');
    this.bubble.sprite.visible = true;
    this.bubbleTimer = seconds;
  }

  private spawnHearts(n: number): void {
    if (!this.heartMaterial) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d')!;
      g.font = '52px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('❤️', 32, 36);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.heartMaterial = new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true });
    }
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(this.heartMaterial);
      s.scale.setScalar(0.35);
      s.position.set(this.pos.x + (Math.random() - 0.5) * 0.5, this.pos.y + 0.8, this.pos.z + (Math.random() - 0.5) * 0.5);
      this.ctx.scene.add(s);
      this.hearts.push({ s, t: 1.2 + Math.random() * 0.4, vx: (Math.random() - 0.5) * 0.8, vz: (Math.random() - 0.5) * 0.8 });
    }
  }

  // Busca cofres, minerales buenos y estrellas cerca del jugador (pocas veces por segundo, en una caja pequeña).
  private scan(): void {
    const w = this.ctx.world;
    const p = this.ctx.player.pos;
    const px = Math.floor(p.x), py = Math.floor(p.y), pz = Math.floor(p.z);
    const lvl = this.level;
    let best: Find | null = null;
    let bestScore = -Infinity;
    const consider = (f: Find, value: number) => {
      const key = `${f.x},${f.y},${f.z}`;
      if (this.noticed.has(key)) return;
      const d = Math.hypot(f.x + 0.5 - p.x, f.y - p.y, f.z + 0.5 - p.z);
      const score = value * 10 - d;
      if (score > bestScore) {
        bestScore = score;
        best = f;
      }
    };
    for (const s of this.hooks.stars()) {
      if (Math.hypot(s.x - p.x, s.z - p.z) < 12 + lvl && Math.abs(s.y - p.y) < 14) {
        consider({ kind: 'star', x: Math.floor(s.x), y: Math.floor(s.y), z: Math.floor(s.z) }, 9);
      }
    }
    const r = Math.min(9, 4 + Math.floor(lvl / 2));
    const rc = 9;
    for (let dx = -rc; dx <= rc; dx++)
      for (let dz = -rc; dz <= rc; dz++)
        for (let dy = -r; dy <= 3; dy++) {
          const x = px + dx, y = py + dy, z = pz + dz;
          const b = w.get(x, y, z);
          if (b === Block.Chest) consider({ kind: 'chest', x, y, z }, 6);
          else if (Math.abs(dx) <= r && Math.abs(dz) <= r) {
            const ore = ORE_NAMES[b];
            if (ore) consider({ kind: 'ore', block: b, x, y, z }, ore[2]);
          }
        }
    if (!best) return;
    const f: Find = best;
    // Una veta cuenta una sola vez: se marcan también sus vecinos del mismo tipo.
    this.noticed.add(`${f.x},${f.y},${f.z}`);
    if (f.block !== undefined) {
      for (let dx = -3; dx <= 3; dx++)
        for (let dy = -3; dy <= 3; dy++)
          for (let dz = -3; dz <= 3; dz++) if (w.get(f.x + dx, f.y + dy, f.z + dz) === f.block) this.noticed.add(`${f.x + dx},${f.y + dy},${f.z + dz}`);
    }
    this.find = f;
    this.findTimer = 9;
    const what = f.kind === 'star' ? ['una estrella', '⭐'] : f.kind === 'chest' ? ['un cofre', '📦'] : ORE_NAMES[f.block!]!;
    this.showBubble(`${what[1]}❗`, 9);
    this.sound();
    const where = f.y < p.y - 1.5 ? ' ahí abajo' : '';
    this.ctx.say(`¡${this.name} ha olido ${what[0]}${where}!`);
    this.hooks.event(f.kind === 'star' ? 'petFindStar' : 'petFind');
  }

  update(dt: number): void {
    this.time += dt;
    this.updateHearts(dt);
    if (!this.kind || !this.model) return;
    this.patCooldown -= dt;
    this.happy = Math.max(0, this.happy - dt * 0.4);
    if (this.bubbleTimer > 0 && (this.bubbleTimer -= dt) <= 0) this.bubble.sprite.visible = false;

    const player = this.ctx.player;
    if (this.riding) {
      this.updateRiding(dt);
      return;
    }
    const mounted = !!this.ctx.mount?.active;
    const dxp = player.pos.x - this.pos.x, dzp = player.pos.z - this.pos.z;
    const distP = Math.hypot(dxp, dzp);
    if (distP > (mounted ? 40 : 18) || this.pos.y < -5) {
      this.placeNearPlayer();
      this.find = null;
    }

    if ((this.scanTimer -= dt) <= 0) {
      this.scanTimer = 1.6;
      if (!this.find && !mounted) this.scan();
    }

    // Objetivo: lo que ha olido (hasta que llegas) o el jugador.
    let tx = player.pos.x, tz = player.pos.z, stop = 2.1;
    if (this.find) {
      this.findTimer -= dt;
      const fx = this.find.x + 0.5, fz = this.find.z + 0.5;
      if (this.findTimer <= 0 || Math.hypot(player.pos.x - fx, player.pos.z - fz) < 2.2) {
        this.find = null;
      } else {
        tx = fx;
        tz = fz;
        stop = 1.2;
      }
    }
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    const dist = Math.hypot(dx, dz);
    let moving = false;
    if (dist > stop) {
      const speed = Math.min(7, 2 + dist * 0.9);
      const step = Math.min(dist - stop, speed * dt);
      const ux = dx / dist, uz = dz / dist;
      this.yaw = Math.atan2(-ux, -uz);
      moving = this.tryMove(ux * step, uz * step);
      this.speed = moving ? speed : 0;
      this.sniff = Math.max(0, this.sniff - dt * 4);
    } else {
      this.speed = 0;
      // Mira al jugador (o al hallazgo) y de vez en cuando olfatea el suelo.
      const lx = (this.find ? this.find.x + 0.5 : player.pos.x) - this.pos.x;
      const lz = (this.find ? this.find.z + 0.5 : player.pos.z) - this.pos.z;
      if (Math.hypot(lx, lz) > 0.2) this.yaw = Math.atan2(-lx, -lz);
      this.sniffTimer -= dt;
      if (this.sniffTimer <= 0) {
        this.sniffTimer = 4 + Math.random() * 4;
        if (Math.random() < 0.3 && this.onGround) this.vy = 5;
      }
      const sniffing = this.sniffTimer < 1.3 || !!this.find;
      this.sniff += ((sniffing ? 1 : 0) - this.sniff) * Math.min(1, dt * 5);
    }

    // Gravedad, suelo y agua (en el agua flota).
    const w = this.ctx.world;
    const ground = this.groundAt(this.pos.x, this.pos.z, this.pos.y);
    const inWater = w.get(Math.floor(this.pos.x), Math.floor(this.pos.y + 0.3), Math.floor(this.pos.z)) === Block.Water;
    this.vy -= (inWater ? 4 : GRAVITY) * dt;
    if (inWater) this.vy = Math.min(Math.max(this.vy, 1.2), 2);
    this.pos.y += this.vy * dt;
    this.onGround = false;
    if (this.pos.y <= ground) {
      this.pos.y = ground;
      this.vy = 0;
      this.onGround = true;
    }
    // El dragoncito planea al caer.
    if (this.kind === 'dragon' && this.vy < -2) this.vy = -2;

    const r = this.root;
    r.position.copy(this.pos);
    const turn = Math.atan2(Math.sin(this.yaw - r.rotation.y), Math.cos(this.yaw - r.rotation.y));
    r.rotation.y += turn * Math.min(1, dt * 10);
    animatePet(this.model, this.time, this.speed, this.sniff, this.happy, !this.onGround);
  }

  // Montada: va justo debajo del jugador y mira hacia donde mira él.
  private updateRiding(dt: number): void {
    const player = this.ctx.player;
    this.pos.copy(player.pos);
    this.yaw = player.yaw;
    this.speed = Math.hypot(player.vel.x, player.vel.z);
    this.onGround = player.onGround;
    this.vy = 0;
    this.find = null;
    if (this.sniffRiding && (this.scanTimer -= dt) <= 0) {
      this.scanTimer = 2.5;
      this.scan();
      this.bubble.sprite.visible = false;
    }
    const r = this.root;
    r.position.copy(this.pos);
    r.rotation.y = this.yaw;
    animatePet(this.model!, this.time, this.speed, 0, this.happy, !this.onGround || player.ride.fly);
  }

  // Avanza si no hay pared. Si hay un escalón de un bloque, salta.
  private tryMove(mx: number, mz: number): boolean {
    const w = this.ctx.world;
    const y = Math.floor(this.pos.y + 0.05);
    const free = (x: number, z: number) => !w.isSolid(Math.floor(x), y, Math.floor(z)) && !w.isSolid(Math.floor(x), y + 1, Math.floor(z));
    let moved = false;
    if (free(this.pos.x + mx, this.pos.z)) {
      this.pos.x += mx;
      moved = true;
    }
    if (free(this.pos.x, this.pos.z + mz)) {
      this.pos.z += mz;
      moved = true;
    }
    if (!moved || !free(this.pos.x + mx * 4, this.pos.z + mz * 4)) {
      const nx = Math.floor(this.pos.x + Math.sign(mx) * 0.6), nz = Math.floor(this.pos.z + Math.sign(mz) * 0.6);
      if (this.onGround && w.isSolid(nx, y, nz) && !w.isSolid(nx, y + 1, nz) && !w.isSolid(nx, y + 2, nz)) this.vy = 7.2;
    }
    return moved;
  }

  private updateHearts(dt: number): void {
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const h = this.hearts[i];
      h.t -= dt;
      h.s.position.x += h.vx * dt;
      h.s.position.z += h.vz * dt;
      h.s.position.y += dt * 1.1;
      if (h.t <= 0) {
        this.ctx.scene.remove(h.s);
        this.hearts.splice(i, 1);
      }
    }
  }

  // Para el multijugador: tipo, posición, giro, nivel, alegría y olfateo.
  pose(): number[] | null {
    if (!this.kind) return null;
    return [PET_KINDS.indexOf(this.kind), +this.pos.x.toFixed(2), +this.pos.y.toFixed(2), +this.pos.z.toFixed(2),
      +this.root.rotation.y.toFixed(2), this.level, this.happy > 0.3 ? 1 : 0, this.sniff > 0.5 ? 1 : 0, this.speed > 0 ? 1 : 0,
      this.riding ? 1 : 0, this.riding && !this.onGround ? 1 : 0];
  }
}

// Mascotas de los otros jugadores: copia que se mueve suave hacia la última posición recibida.
interface RemotePet {
  kind: PetKind;
  model: PetModel;
  root: THREE.Group;
  label: Label;
  target: THREE.Vector3;
  yaw: number;
  happy: number;
  sniff: number;
  moving: number;
  riding: number;
  airborne: number;
  seen: number;
}

export class RemotePets {
  private readonly pets = new Map<string, RemotePet>();
  private time = 0;

  // onRide avisa de quién va montado (para subir un poco su muñeco y que se vea encima de la mascota).
  constructor(private readonly scene: THREE.Scene, private readonly onRide?: (id: string, riding: boolean) => void) {}

  receive(id: string, pose: unknown, owner: string): void {
    if (!Array.isArray(pose) || pose.length < 9 || !pose.every((n) => typeof n === 'number' && Number.isFinite(n))) {
      if (pose === null) this.remove(id);
      return;
    }
    const [k, x, y, z, yaw, level, happy, sniff, moving, riding = 0, airborne = 0] = pose as number[];
    const kind = PET_KINDS[k];
    if (!kind || Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 1024) return;
    let pet = this.pets.get(id);
    if (pet && pet.kind !== kind) {
      this.remove(id);
      pet = undefined;
    }
    if (!pet) {
      const model = buildPetModel(kind);
      const root = new THREE.Group();
      root.add(model.root);
      const label = makeLabel(256, 56, 1.3);
      label.sprite.position.y = 1.15;
      root.add(label.sprite);
      root.position.set(x, y, z);
      this.scene.add(root);
      pet = { kind, model, root, label, target: new THREE.Vector3(x, y, z), yaw, happy: 0, sniff: 0, moving: 0, riding: 0, airborne: 0, seen: 0 };
      this.pets.set(id, pet);
    }
    pet.target.set(x, y, z);
    pet.yaw = yaw;
    pet.happy = happy;
    pet.sniff = sniff;
    pet.moving = moving;
    pet.airborne = airborne;
    pet.seen = this.time;
    if (!!riding !== !!pet.riding) this.onRide?.(id, !!riding);
    pet.riding = riding;
    pet.label.sprite.visible = !riding;
    const lvl = Math.max(1, Math.min(10, Math.round(level)));
    pet.model.root.scale.setScalar(riding ? rideScale(kind) : 1 + (lvl - 1) * 0.05);
    pet.label.draw(`${PET_INFO[kind].name} de ${owner}`);
  }

  update(dt: number): void {
    this.time += dt;
    const weight = 1 - Math.exp(-10 * dt);
    for (const [id, pet] of this.pets) {
      if (this.time - pet.seen > 5) {
        this.remove(id);
        continue;
      }
      if (pet.root.position.distanceToSquared(pet.target) > 100) pet.root.position.copy(pet.target);
      pet.root.position.lerp(pet.target, weight);
      const turn = Math.atan2(Math.sin(pet.yaw - pet.root.rotation.y), Math.cos(pet.yaw - pet.root.rotation.y));
      pet.root.rotation.y += turn * weight;
      animatePet(pet.model, this.time, pet.moving ? 4 : 0, pet.sniff, pet.happy, !!pet.airborne);
    }
  }

  remove(id: string): void {
    const pet = this.pets.get(id);
    if (!pet) return;
    if (pet.riding) this.onRide?.(id, false);
    this.scene.remove(pet.root);
    pet.label.dispose();
    this.pets.delete(id);
  }
}
