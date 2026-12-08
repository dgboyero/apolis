import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import type { Difficulty } from '../game/Settings';
import { Block } from '../world/blocks';
import { HEIGHT } from '../world/World';
import { type MonsterKind } from './BestiaryModels';
import { makeMob, type MobRig } from './MobModels2';
import {
  allPlayers, isCapturing, lerpAngle, nearestPlayer, visibleHitDistance, type Prize, type SyncEntity,
} from './MobSupport';

type Loot = readonly [item: string, label: string];

interface Species {
  name: string;
  hp: number;
  damage: number;
  speed: number;
  radius: number;
  height: number;
  coins: number;
  loot?: Loot;
}

const SPECIES: Record<MonsterKind, Species> = {
  zombie: { name: 'Zombi', hp: 4, damage: 2, speed: 1.35, radius: 0.4, height: 1.98, coins: 2 },
  skeleton: { name: 'Esqueleto', hp: 3, damage: 1, speed: 2.15, radius: 0.34, height: 1.87, coins: 3, loot: ['bone', 'un hueso'] },
  spider: { name: 'Araña', hp: 3, damage: 2, speed: 3.65, radius: 0.42, height: 0.82, coins: 2, loot: ['string', 'un hilo'] },
  slime: { name: 'Babosa', hp: 3, damage: 1, speed: 2.1, radius: 0.46, height: 0.92, coins: 2, loot: ['slime_ball', 'una bolita de baba'] },
  mummy: { name: 'Momia', hp: 7, damage: 3, speed: 1.1, radius: 0.43, height: 1.82, coins: 4, loot: ['bandage', 'una venda'] },
  ghost: { name: 'Fantasma', hp: 4, damage: 2, speed: 2.4, radius: 0.35, height: 1.58, coins: 3 },
};

const KINDS: readonly MonsterKind[] = ['zombie', 'skeleton', 'spider', 'slime', 'mummy', 'ghost'];
const LIMIT: Record<Difficulty, number> = { peaceful: 0, easy: 3, normal: 6, hard: 10 };
const SPEED: Record<Difficulty, number> = { peaceful: 0, easy: 0.85, normal: 1, hard: 1.25 };
const REACH = 6;
const THINK_INTERVAL = 0.2;
const SINK_DURATION = 0.7;
const DUST_PER_MONSTER = 6;
const BONE_RADIUS = 0.17;
const boneGeometry = new THREE.IcosahedronGeometry(BONE_RADIUS, 1);
const boneMaterial = new THREE.MeshBasicMaterial({ color: 0xffefb7 });
const barBack = new THREE.SpriteMaterial({ color: 0x302744, depthWrite: false });
const barFill = new THREE.SpriteMaterial({ color: 0x8af09a, depthWrite: false });
const dustMaterial = new THREE.PointsMaterial({ color: 0xf6c385, size: 0.14 });

interface Monster {
  id: number;
  // Solo en el invitado: último dato del anfitrión.
  target: THREE.Vector3;
  rot: number;
  kind: MonsterKind;
  small: boolean;
  nocturnal: boolean;
  pos: THREE.Vector3;
  root: THREE.Group;
  model: THREE.Group;
  bar: THREE.Group;
  fill: THREE.Sprite;
  scale: number;
  hp: number;
  maxHp: number;
  vx: number;
  vy: number;
  vz: number;
  sandLevel: number;
  phase: number;
  attackAt: number;
  hopAt: number;
  barUntil: number;
  sinking: number;
}

interface Bone {
  mesh: THREE.Mesh;
  direction: THREE.Vector3;
  nocturnal: boolean;
  life: number;
}

export class Bestiary {
  private readonly monsters: Monster[] = [];
  private readonly bones: Bone[] = [];
  private readonly group = new THREE.Group();
  private readonly flash = document.createElement('div');
  private readonly dustPositions = new THREE.BufferAttribute(
    new Float32Array(LIMIT.hard * DUST_PER_MONSTER * 3), 3,
  ).setUsage(THREE.DynamicDrawUsage);
  private readonly dustGeometry = new THREE.BufferGeometry();
  private readonly rayDirection = new THREE.Vector3();
  private readonly ray = new THREE.Ray();
  private readonly playerBounds = new THREE.Box3();
  private readonly impact = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private readonly source = new THREE.Vector3();
  private readonly candidate = new THREE.Vector3();
  private readonly push = new THREE.Vector2();

  private time = 0;
  private thinkAt = 0;
  private spawnAt = 0;
  private immuneUntil = 0;
  private flashUntil = 0;
  private audio: AudioContext | null = null;
  private gruntAt = 0;
  private voice: OscillatorNode | null = null;
  private nextId = 1;
  // Invitado en partida de otro: el anfitrión mueve los monstruos y aquí solo se dibujan.
  replica = false;

  // Relevo sin recargar: el invitado pasa a anfitrión. Las copias se quitan y los bichos salen solos.
  promote(): void {
    this.clear();
    this.replica = false;
    this.onRemoteHit = null;
  }
  onRemoteHit: ((id: number, power: number) => void) | null = null;

  constructor(private readonly ctx: GameContext) {
    this.dustGeometry.setAttribute('position', this.dustPositions);
    this.dustGeometry.setDrawRange(0, 0);
    const dust = new THREE.Points(this.dustGeometry, dustMaterial);
    dust.frustumCulled = false;
    this.group.add(dust);
    ctx.scene.add(this.group);

    this.flash.setAttribute('aria-hidden', 'true');
    Object.assign(this.flash.style, {
      position: 'absolute',
      inset: '0',
      background: '#ef3939',
      pointerEvents: 'none',
      opacity: '0',
    });
    ctx.hud.prepend(this.flash);
    ctx.world.onChange((_x, y) => {
      if (y < 0) this.clear();
    });

    if (typeof AudioContext !== 'undefined') {
      window.addEventListener('pointerup', this.unlockAudio, { passive: true });
      window.addEventListener('keydown', this.unlockAudio);
    }
  }

  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;

    // Los pasos cortos evitan atravesar bloques con saltos o empujones.
    let remaining = Math.min(dt, 0.25);
    while (remaining > 0) {
      const step = Math.min(remaining, 0.05);
      this.step(step);
      remaining -= step;
    }
    this.drawDust();
    if (this.flashUntil > 0) {
      const opacity = 0.35 * Math.max(0, (this.flashUntil - this.time) / 0.22);
      this.flash.style.opacity = String(opacity);
      if (opacity === 0) this.flashUntil = 0;
    }
  }

  hitAt(origin: THREE.Vector3, dir: THREE.Vector3, power = 1): boolean {
    if (this.ctx.settings.difficulty === 'peaceful' || !Number.isFinite(power) || power <= 0) {
      return false;
    }

    const active = this.monsters.filter((mob) => mob.sinking === 0);
    const hit = visibleHitDistance(this.ctx, active.map((mob) => mob.model), origin, dir, REACH);
    const mob = hit && active.find((entry) => entry.model === hit.model);
    if (!mob) return false;

    if (this.replica) {
      this.onRemoteHit?.(mob.id, power);
      return true;
    }
    const prize = this.damage(mob, power);
    if (prize) {
      for (const [item, count] of prize.items) this.ctx.inventory.add(item, count);
      if (prize.text) this.ctx.say(prize.text);
    }
    return true;
  }

  // Anfitrión: golpe de otro jugador. Devuelve su premio si lo ha vencido.
  hitById(id: number, power: number): Prize | null {
    if (this.replica || this.ctx.settings.difficulty === 'peaceful') return null;
    const mob = this.monsters.find((entry) => entry.id === id && entry.sinking === 0);
    return mob ? this.damage(mob, Math.max(1, Math.min(2, power))) : null;
  }

  // Anfitrión: monstruos para mandar a los demás. state: negativo al hundirse, vida si se ve la barra.
  syncList(): SyncEntity[] {
    return this.monsters.map((mob) => ({
      id: mob.id,
      kind: KINDS.indexOf(mob.kind) + (mob.small ? 8 : 0),
      x: mob.pos.x, y: mob.pos.y, z: mob.pos.z,
      rot: mob.model.rotation.y,
      state: mob.sinking > 0 ? -Math.min(1, mob.sinking / SINK_DURATION)
        : this.time < mob.barUntil ? Math.max(0.01, mob.hp / mob.maxHp) : 0,
    }));
  }

  // Invitado: crea, mueve o quita copias según lo que manda el anfitrión.
  applySync(list: readonly SyncEntity[]): void {
    const seen = new Set<number>();
    for (const entry of list) {
      const kind = KINDS[entry.kind & 7];
      if (!kind) continue;
      const small = (entry.kind & 8) !== 0;
      seen.add(entry.id);
      let mob = this.monsters.find((m) => m.id === entry.id);
      if (!mob || mob.kind !== kind || mob.small !== small) {
        if (mob) this.removeMonster(this.monsters.indexOf(mob));
        this.candidate.set(entry.x, entry.y, entry.z);
        mob = this.addMonster(kind, this.candidate, false, small);
        mob.id = entry.id;
        mob.model.rotation.y = entry.rot;
      }
      mob.target.set(entry.x, entry.y, entry.z);
      mob.rot = entry.rot;
      if (mob.pos.distanceToSquared(mob.target) > 36) mob.pos.copy(mob.target);
      if (entry.state < 0) {
        mob.sinking = Math.max(mob.sinking, -entry.state * SINK_DURATION, 0.001);
      } else {
        mob.sinking = 0;
        if (entry.state > 0) {
          mob.barUntil = this.time + 0.5;
          mob.fill.scale.x = 0.66 * mob.scale * Math.min(1, entry.state);
        }
      }
    }
    for (let i = this.monsters.length - 1; i >= 0; i--) {
      if (!seen.has(this.monsters[i].id)) this.removeMonster(i);
    }
  }

  private damage(mob: Monster, power: number): Prize | null {
    mob.hp -= power;
    if (mob.hp > 0) {
      mob.barUntil = this.time + 2;
      mob.bar.visible = true;
      mob.fill.scale.x = 0.66 * mob.scale * mob.hp / mob.maxHp;
      return null;
    }
    return this.defeat(mob);
  }

  // Invitado: las copias se acercan al dato del anfitrión y atacan al jugador de este móvil.
  private replicaStep(dt: number): void {
    this.time += dt;
    const canAttack = this.ctx.settings.mode === 'survival' && !isCapturing(this.ctx) &&
      this.ctx.settings.difficulty !== 'peaceful';
    if (canAttack) this.applyPush(dt);
    else this.push.set(0, 0);
    const weight = 1 - Math.exp(-10 * dt);
    for (const mob of this.monsters) {
      mob.pos.lerp(mob.target, weight);
      mob.model.rotation.y = lerpAngle(mob.model.rotation.y, mob.rot, weight);
      if (mob.sinking > 0) mob.sinking = Math.min(SINK_DURATION, mob.sinking + dt);
      else if (canAttack) this.attackLocal(mob);
      this.pose(mob);
    }
    this.updateBones(dt, canAttack, true);
  }

  private attackLocal(mob: Monster): void {
    if (this.time < mob.attackAt) return;
    const { player } = this.ctx;
    const species = SPECIES[mob.kind];
    const distance = Math.hypot(player.pos.x - mob.pos.x, player.pos.z - mob.pos.z);
    if (distance > 12) return;
    this.source.copy(mob.pos);
    this.source.y += species.height * mob.scale * 0.7;
    this.aim.set(player.pos.x, player.pos.y + 0.95, player.pos.z).sub(this.source);
    const sightDistance = this.aim.length();
    if (sightDistance > 0.001 && this.hasBlock(this.source, this.aim.multiplyScalar(1 / sightDistance), sightDistance)) return;
    if (mob.kind === 'skeleton') {
      if (distance >= 6 && distance <= 10 && sightDistance <= 12) {
        this.throwBone(this.source, this.aim, false);
        mob.attackAt = this.time + 1.9;
      }
      return;
    }
    const reach = 0.7 + species.radius * mob.scale;
    if (distance <= reach && Math.abs(player.pos.y - mob.pos.y) <= 1.05) {
      this.hurtPlayer(species.damage, mob.pos.x, mob.pos.z);
      mob.attackAt = this.time + 1.15;
    }
  }

  clear(): void {
    while (this.monsters.length) this.removeMonster(this.monsters.length - 1);
    while (this.bones.length) this.removeBone(this.bones.length - 1);
    this.dustGeometry.setDrawRange(0, 0);
    this.flash.style.opacity = '0';
    this.push.set(0, 0);
    this.immuneUntil = 0;
    this.flashUntil = 0;
    this.gruntAt = 0;
    this.thinkAt = this.time;
    this.spawnAt = this.time;
    this.voice?.stop();
  }

  private step(dt: number): void {
    if (this.replica) {
      this.replicaStep(dt);
      return;
    }
    this.time += dt;
    const { difficulty, mode } = this.ctx.settings;
    const limit = LIMIT[difficulty];
    if (limit === 0) {
      if (this.monsters.length || this.bones.length || this.flashUntil > 0) this.clear();
      return;
    }

    let used = this.population();
    while (used > limit) {
      used -= this.reservedSlots(this.monsters[this.monsters.length - 1]);
      this.removeMonster(this.monsters.length - 1);
    }

    const night = this.ctx.dayNight.isNight;
    const canAttack = mode === 'survival' && !isCapturing(this.ctx);
    const think = this.time >= this.thinkAt;
    if (think) this.thinkAt = this.time + THINK_INTERVAL;

    if (canAttack) this.applyPush(dt);
    else this.push.set(0, 0);

    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const mob = this.monsters[i];
      if (mob.pos.distanceToSquared(nearestPlayer(this.ctx, mob.pos)) > 48 ** 2) {
        this.removeMonster(i);
        continue;
      }

      if (!night && mob.nocturnal && mob.sinking === 0) mob.sinking = dt;
      if (mob.sinking > 0) {
        mob.sinking += dt;
        if (mob.sinking >= SINK_DURATION) {
          this.removeMonster(i);
          continue;
        }
      } else {
        if (think) this.chooseAction(mob, SPEED[difficulty], canAttack);
        if (!canAttack) {
          mob.vx = 0;
          mob.vz = 0;
          if (mob.kind === 'ghost') mob.vy = 0;
        }
        if (!this.moveMonster(mob, dt)) {
          this.removeMonster(i);
          continue;
        }
      }
      this.pose(mob);
    }

    this.updateBones(dt, canAttack, night);
    if (this.time >= this.spawnAt) {
      this.spawnAt = this.time + 0.8;
      this.trySpawn(limit - this.population(), night);
    }
  }

  private reservedSlots(mob: Monster): number {
    return mob.kind === 'slime' && !mob.small ? 2 : 1;
  }

  private population(): number {
    return this.monsters.reduce((count, mob) => count + this.reservedSlots(mob), 0);
  }

  private trySpawn(free: number, night: boolean): void {
    if (free <= 0) return;
    const kinds = KINDS.filter((kind) =>
      (kind !== 'zombie' || night) && (kind !== 'slime' || free >= 2),
    );
    const first = Math.floor(Math.random() * kinds.length);
    for (let i = 0; i < kinds.length; i++) {
      if (this.spawnKind(kinds[(first + i) % kinds.length], night)) return;
    }
  }

  private spawnKind(kind: MonsterKind, night: boolean): boolean {
    const { world, places } = this.ctx;
    // Cada intento elige a un jugador al azar: también aparecen monstruos cerca de los invitados.
    const players = allPlayers(this.ctx);
    const player = { pos: players[Math.floor(Math.random() * players.length)] };
    const species = SPECIES[kind];
    const centres: THREE.Vector3[] = [];
    if (kind === 'ghost' || kind === 'skeleton') {
      for (const [key, position] of places) {
        const relevant = key.startsWith('dungeon') || (kind === 'ghost' && key.startsWith('halloween'));
        if (relevant && position.distanceToSquared(player.pos) <= 44 ** 2) centres.push(position);
      }
      if (!centres.length && (kind === 'ghost' || !night)) return false;
    }

    for (let attempt = 0; attempt < 14; attempt++) {
      const nearPlace = centres.length > 0 && attempt < 8;
      const centre = nearPlace
        ? centres[Math.floor(Math.random() * centres.length)]
        : player.pos;
      const angle = Math.random() * Math.PI * 2;
      const radius = nearPlace ? Math.sqrt(Math.random()) * 11 : 14 + Math.random() * 18;
      const x = Math.floor(centre.x + Math.cos(angle) * radius);
      const z = Math.floor(centre.z + Math.sin(angle) * radius);
      if (!world.inBounds(x, 0, z)) continue;

      const surface = world.surfaceHeight(x, z);
      const searchBelow = kind === 'spider' || kind === 'ghost' || (kind === 'skeleton' && centres.length > 0);
      const lowest = searchBelow ? Math.max(1, Math.ceil(player.pos.y - 32)) : surface;
      for (let y = Math.min(surface, HEIGHT - 2); y >= lowest; y--) {
        if (world.get(x, y, z) !== Block.Air || !world.isSolid(x, y - 1, z)) continue;
        this.candidate.set(x + 0.5, y, z + 0.5);
        const distance = this.candidate.distanceToSquared(player.pos);
        if (distance < 16 ** 2 || distance > 32 ** 2) continue;
        if (players.some((other) => this.candidate.distanceToSquared(other) < 16 ** 2)) continue;
        if (this.monsters.some((mob) => mob.pos.distanceToSquared(this.candidate) < 1.8 ** 2)) continue;

        const ground = world.get(x, y - 1, z);
        const open = y === surface && ground !== Block.Wood && ground !== Block.Leaves;
        const covered = y + 2 <= surface;
        const dungeon = covered && this.nearPlace('dungeon', this.candidate);
        let allowed = false;
        let nocturnal = false;

        switch (kind) {
          case 'zombie':
            allowed = night && open;
            nocturnal = true;
            break;
          case 'skeleton':
            allowed = dungeon || (night && open);
            nocturnal = !dungeon;
            break;
          case 'spider':
            allowed = (night && open) || (covered && y < 15 && this.darkCave(x, y, z));
            nocturnal = open;
            break;
          case 'slime':
            allowed = open;
            break;
          case 'mummy':
            allowed = ground === Block.Sand;
            break;
          case 'ghost':
            allowed = dungeon || this.nearPlace('halloween', this.candidate);
            break;
        }

        if (allowed && !this.blocked(x + 0.5, y, z + 0.5, species.radius, species.height)) {
          this.addMonster(kind, this.candidate, nocturnal);
          return true;
        }
      }
    }
    return false;
  }

  private nearPlace(prefix: string, position: THREE.Vector3): boolean {
    for (const [key, location] of this.ctx.places) {
      if (key.startsWith(prefix) && position.distanceToSquared(location) <= 12 ** 2) return true;
    }
    return false;
  }

  private darkCave(x: number, y: number, z: number): boolean {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dz = -3; dz <= 3; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (dx * dx + dy * dy + dz * dz > 10) continue;
          if (this.ctx.world.get(x + dx, y + dy, z + dz) === Block.Torch) return false;
        }
      }
    }
    return true;
  }

  private addMonster(
    kind: MonsterKind, position: THREE.Vector3, nocturnal: boolean, small = false,
  ): Monster {
    const species = SPECIES[kind];
    const scale = small ? 0.58 : 1;
    const root = new THREE.Group();
    root.position.copy(position);
    // v0.9: modelos con más detalle, animados y con versión simple de lejos.
    const rig = makeMob(kind);
    const model = rig.group;
    model.userData.rig = rig;
    model.scale.setScalar(scale);

    const bar = new THREE.Group();
    bar.position.y = species.height * scale + 0.23;
    bar.visible = false;
    const back = new THREE.Sprite(barBack);
    const fill = new THREE.Sprite(barFill);
    back.scale.set(0.73 * scale, 0.105, 1);
    fill.scale.set(0.66 * scale, 0.06, 1);
    back.renderOrder = 1;
    fill.renderOrder = 2;
    bar.add(back, fill);
    root.add(model, bar);
    this.group.add(root);

    const hp = small ? 1 : species.hp;
    const mob: Monster = {
      id: this.nextId++, target: position.clone(), rot: 0,
      kind, small, nocturnal, pos: position.clone(), root, model, bar, fill, scale,
      hp, maxHp: hp, vx: 0, vy: 0, vz: 0, sandLevel: Math.floor(position.y) - 1,
      phase: Math.random() * Math.PI * 2, attackAt: this.time + 0.6, hopAt: this.time,
      barUntil: 0, sinking: 0,
    };
    this.monsters.push(mob);
    return mob;
  }

  private chooseAction(mob: Monster, speedFactor: number, canAttack: boolean): void {
    // Persigue al jugador más cercano. Solo hace daño al de este móvil: los demás lo calculan en el suyo.
    const player = { pos: nearestPlayer(this.ctx, mob.pos) };
    const own = player.pos === this.ctx.player.pos;
    const species = SPECIES[mob.kind];
    const dx = player.pos.x - mob.pos.x;
    const dz = player.pos.z - mob.pos.z;
    const distance = Math.hypot(dx, dz);
    const facing = distance > 0.001;
    mob.vx = 0;
    mob.vz = 0;
    if (mob.kind === 'ghost') mob.vy = 0;
    if (!canAttack || distance > 32) return;

    this.source.copy(mob.pos);
    this.source.y += species.height * mob.scale * 0.7;
    this.aim.set(player.pos.x, player.pos.y + 0.95, player.pos.z).sub(this.source);
    const sightDistance = this.aim.length();
    const visible = sightDistance < 0.001 ||
      !this.hasBlock(this.source, this.aim.multiplyScalar(1 / sightDistance), sightDistance);
    if (!visible && mob.kind !== 'ghost') return;

    if (facing) mob.model.rotation.y = Math.atan2(dx, dz);
    const speed = species.speed * speedFactor * (mob.small ? 1.17 : 1);
    if (mob.kind === 'skeleton') {
      const walk = distance < 6 ? -1 : distance > 10 ? 1 : 0;
      if (facing) {
        mob.vx = dx / distance * speed * walk;
        mob.vz = dz / distance * speed * walk;
      }
      if (own && distance >= 6 && distance <= 10 && sightDistance <= 12 && this.time >= mob.attackAt) {
        this.throwBone(this.source, this.aim, mob.nocturnal);
        mob.attackAt = this.time + 1.9;
      }
      return;
    }

    const reach = 0.7 + species.radius * mob.scale;
    if (facing && distance > reach * 0.68) {
      mob.vx = dx / distance * speed;
      mob.vz = dz / distance * speed;
    }
    if (mob.kind === 'ghost') {
      mob.vy = THREE.MathUtils.clamp((player.pos.y + 0.15 - mob.pos.y) * 2, -speed, speed);
    } else if (mob.kind === 'zombie' && distance < 10 && own) {
      this.grunt();
    }

    if (own && visible && distance <= reach && Math.abs(player.pos.y - mob.pos.y) <= 1.05 &&
      this.time >= mob.attackAt) {
      this.hurtPlayer(species.damage, mob.pos.x, mob.pos.z);
      mob.attackAt = this.time + 1.15;
    }
  }

  private moveMonster(mob: Monster, dt: number): boolean {
    const { pos, kind } = mob;
    const species = SPECIES[kind];
    const radius = species.radius * mob.scale;
    const height = species.height * mob.scale;
    if (kind === 'ghost') {
      const x = pos.x + mob.vx * dt;
      const y = pos.y + mob.vy * dt;
      const z = pos.z + mob.vz * dt;
      this.candidate.set(x, y, z);
      if ((this.nearPlace('dungeon', this.candidate) || this.nearPlace('halloween', this.candidate)) &&
        !this.blocked(x, y, z, radius, height, true)) {
        pos.copy(this.candidate);
      }
      return true;
    }

    const grounded = mob.vy <= 0 && this.blocked(pos.x, pos.y - 0.05, pos.z, radius, height);
    if (grounded && kind === 'mummy') {
      mob.sandLevel = Math.floor(pos.y - 0.05);
      if (this.ctx.world.get(Math.floor(pos.x), mob.sandLevel, Math.floor(pos.z)) !== Block.Sand) {
        return false;
      }
    }

    const hopping = kind === 'spider' || kind === 'slime';
    if (grounded && hopping && this.time >= mob.hopAt && (mob.vx !== 0 || mob.vz !== 0)) {
      mob.vy = kind === 'spider' ? 8.7 : mob.small ? 6.2 : 7.1;
      mob.hopAt = this.time + (kind === 'spider' ? 1.4 : 0.95);
    }

    const travel = kind === 'slime' && grounded && mob.vy <= 0 ? 0 : dt;
    for (const axis of ['x', 'z'] as const) {
      const delta = (axis === 'x' ? mob.vx : mob.vz) * travel;
      if (delta === 0) continue;
      const x = pos.x + (axis === 'x' ? delta : 0);
      const z = pos.z + (axis === 'z' ? delta : 0);
      if (kind === 'mummy' && !this.sandAhead(x, z, mob.sandLevel)) continue;
      if (!this.blocked(x, pos.y, z, radius, height)) {
        pos[axis] += delta;
      } else if (grounded && !this.blocked(x, pos.y + 1.04, z, radius, height)) {
        mob.vy = Math.max(mob.vy, kind === 'spider' ? 9.4 : 8.3);
      }
    }

    mob.vy = Math.max(-12, mob.vy - 22 * dt);
    const nextY = pos.y + mob.vy * dt;
    if (mob.vy < 0 && this.ctx.world.get(Math.floor(pos.x), Math.floor(nextY), Math.floor(pos.z)) === Block.Water) {
      return false;
    }
    if (this.blocked(pos.x, nextY, pos.z, radius, height)) {
      mob.vy = 0;
    } else {
      pos.y = nextY;
    }
    return true;
  }

  private sandAhead(x: number, z: number, level: number): boolean {
    const { world } = this.ctx;
    const bx = Math.floor(x), bz = Math.floor(z);
    for (let y = level - 1; y <= level + 1; y++) {
      const above = world.get(bx, y + 1, bz);
      if (world.get(bx, y, bz) === Block.Sand && above !== Block.Water && !world.isSolid(bx, y + 1, bz)) {
        return true;
      }
    }
    return false;
  }

  private blocked(x: number, y: number, z: number, radius: number, height: number, phase = false): boolean {
    const { world } = this.ctx;
    if (phase && !world.inBounds(Math.floor(x), Math.floor(y), Math.floor(z))) return true;
    for (let bx = Math.floor(x - radius); bx <= Math.floor(x + radius); bx++) {
      for (let bz = Math.floor(z - radius); bz <= Math.floor(z + radius); bz++) {
        for (let by = Math.floor(y); by <= Math.floor(y + height - 0.001); by++) {
          if (world.get(bx, by, bz) === Block.Water || (!phase && world.isSolid(bx, by, bz))) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private hasBlock(origin: THREE.Vector3, direction: THREE.Vector3, length: number): boolean {
    // El recorrido de vóxeles requiere componentes distintos de cero.
    this.rayDirection.set(
      direction.x || Number.EPSILON,
      direction.y || Number.EPSILON,
      direction.z || Number.EPSILON,
    );
    return this.ctx.world.raycast(origin, this.rayDirection, length) !== null;
  }

  private throwBone(origin: THREE.Vector3, direction: THREE.Vector3, nocturnal: boolean): void {
    if (this.bones.length >= LIMIT.hard) return;
    const mesh = new THREE.Mesh(boneGeometry, boneMaterial);
    mesh.position.copy(origin);
    this.group.add(mesh);
    this.bones.push({ mesh, direction: direction.clone(), nocturnal, life: 3.5 });
  }

  private updateBones(dt: number, canAttack: boolean, night: boolean): void {
    const { pos } = this.ctx.player;
    this.playerBounds.min.set(pos.x - 0.3 - BONE_RADIUS, pos.y - BONE_RADIUS, pos.z - 0.3 - BONE_RADIUS);
    this.playerBounds.max.set(pos.x + 0.3 + BONE_RADIUS, pos.y + 1.8 + BONE_RADIUS, pos.z + 0.3 + BONE_RADIUS);
    for (let i = this.bones.length - 1; i >= 0; i--) {
      const bone = this.bones[i];
      if (!canAttack || (!night && bone.nocturnal) || (bone.life -= dt) <= 0) {
        this.removeBone(i);
        continue;
      }

      const origin = bone.mesh.position;
      const length = dt * 4.4;
      this.ray.set(origin, bone.direction);
      const contact = this.ray.intersectBox(this.playerBounds, this.impact);
      const distance = this.playerBounds.containsPoint(origin) ? 0 : contact ? origin.distanceTo(contact) : Infinity;
      if (this.hasBlock(origin, bone.direction, Math.min(distance, length))) {
        this.removeBone(i);
      } else if (distance <= length) {
        this.hurtPlayer(SPECIES.skeleton.damage, origin.x, origin.z);
        this.removeBone(i);
      } else {
        origin.addScaledVector(bone.direction, length);
        bone.mesh.rotation.x += dt * 4;
        bone.mesh.rotation.z += dt * 2;
      }
    }
  }

  private hurtPlayer(amount: number, x: number, z: number): void {
    if (this.time < this.immuneUntil) return;
    const { player, health } = this.ctx;
    this.push.set(player.pos.x - x, player.pos.z - z);
    if (this.push.lengthSq() < 0.0001) this.push.set(Math.sin(player.yaw), Math.cos(player.yaw));

    const before = health.hp;
    health.damage(amount);
    if (health.hp === before) {
      this.push.set(0, 0);
      return;
    }

    this.immuneUntil = this.time + 0.5;
    this.flashUntil = this.time + 0.22;
    if (health.hp < before) this.push.setLength(6);
    else this.push.set(0, 0);
  }

  private applyPush(dt: number): void {
    if (this.push.lengthSq() < 0.01) return;
    const { player } = this.ctx;
    const dx = this.push.x * dt;
    const dz = this.push.y * dt;

    this.candidate.copy(player.pos);
    this.candidate.x += dx;
    if (!player.collides(this.candidate)) player.pos.x += dx;
    this.candidate.copy(player.pos);
    this.candidate.z += dz;
    if (!player.collides(this.candidate)) player.pos.z += dz;
    this.push.multiplyScalar(Math.exp(-9 * dt));
  }

  private defeat(mob: Monster): Prize {
    const species = SPECIES[mob.kind];
    this.removeMonster(this.monsters.indexOf(mob));
    if (mob.kind === 'slime' && !mob.small) {
      const angle = Math.random() * Math.PI * 2;
      for (const sign of [-1, 1]) {
        const dx = Math.cos(angle) * sign;
        const dz = Math.sin(angle) * sign;
        this.candidate.copy(mob.pos);
        this.candidate.x += dx * 0.34;
        this.candidate.z += dz * 0.34;
        const fits = !this.blocked(
          this.candidate.x, this.candidate.y, this.candidate.z, species.radius * 0.58, species.height * 0.58,
        );
        const child = this.addMonster('slime', fits ? this.candidate : mob.pos, false, true);
        child.vx = dx * 1.8;
        child.vy = 4;
        child.vz = dz * 1.8;
        child.hopAt = this.time + 0.4;
      }
    }

    const coins = mob.small ? 1 : species.coins;
    const loot = species.loot;
    const reward = coins === 1 ? '1 moneda' : `${coins} monedas`;
    if (loot && Math.random() < 0.35) {
      return { items: [['coins', coins], [loot[0], 1]], text: `${species.name}. Ganaste ${reward} y ${loot[1]}` };
    }
    return { items: [['coins', coins]], text: `${species.name}. Ganaste ${reward}` };
  }

  private removeMonster(index: number): void {
    const mob = this.monsters[index];
    this.group.remove(mob.root);
    (mob.model.userData.rig as MobRig | undefined)?.dispose();
    this.monsters.splice(index, 1);
  }

  private removeBone(index: number): void {
    this.group.remove(this.bones[index].mesh);
    this.bones.splice(index, 1);
  }

  private pose(mob: Monster): void {
    const moved = mob.root.position.distanceToSquared(mob.pos) > 1e-5;
    mob.root.position.copy(mob.pos);
    const rig = mob.model.userData.rig as MobRig | undefined;
    if (rig) {
      rig.setLod(mob.pos.distanceToSquared(this.ctx.player.pos) > 24 * 24);
      rig.animate(this.time, moved, false);
    }
    mob.bar.visible = mob.sinking === 0 && this.time < mob.barUntil;
    if (mob.sinking > 0) {
      mob.root.position.y -= 2.15 * mob.sinking / SINK_DURATION;
    } else if (mob.kind === 'ghost') {
      mob.model.position.y = Math.sin(this.time * 4 + mob.phase) * 0.12;
    } else if (mob.kind === 'slime') {
      const stretch = THREE.MathUtils.clamp(mob.vy / 38, -0.16, 0.16);
      mob.model.scale.set(mob.scale * (1 - stretch / 2), mob.scale * (1 + stretch), mob.scale * (1 - stretch / 2));
    }
  }

  private drawDust(): void {
    let count = 0;
    for (const mob of this.monsters) {
      if (mob.sinking === 0) continue;
      const t = mob.sinking / SINK_DURATION;
      for (let i = 0; i < DUST_PER_MONSTER; i++) {
        const angle = mob.phase + i * Math.PI * 2 / DUST_PER_MONSTER + t * 0.4;
        const radius = 0.21 + t * (0.25 + i * 0.055);
        this.dustPositions.setXYZ(
          count++,
          mob.pos.x + Math.cos(angle) * radius,
          mob.pos.y + 0.06 + Math.sin(Math.PI * t) * (0.28 + i * 0.045),
          mob.pos.z + Math.sin(angle) * radius,
        );
      }
    }
    this.dustGeometry.setDrawRange(0, count);
    if (count > 0) this.dustPositions.needsUpdate = true;
  }

  private readonly unlockAudio = (event: Event): void => {
    if (!event.isTrusted) return;
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume().then(() => {
        if (this.audio?.state !== 'running') return;
        window.removeEventListener('pointerup', this.unlockAudio);
        window.removeEventListener('keydown', this.unlockAudio);
      }).catch(() => undefined);
    } catch {
      // El juego sigue si el navegador bloquea el audio.
    }
  };

  private grunt(): void {
    const audio = this.audio;
    if (!audio || audio.state !== 'running' || this.time < this.gruntAt || this.voice) return;
    this.gruntAt = this.time + 3 + Math.random() * 2;
    const start = audio.currentTime;
    const oscillator = audio.createOscillator();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    this.voice = oscillator;

    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(116, start);
    oscillator.frequency.exponentialRampToValueAtTime(59, start + 0.25);
    filter.type = 'lowpass';
    filter.frequency.value = 230;
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.045, start + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.27);
    oscillator.connect(filter).connect(gain).connect(audio.destination);
    oscillator.onended = () => {
      oscillator.disconnect();
      filter.disconnect();
      gain.disconnect();
      if (this.voice === oscillator) this.voice = null;
    };
    oscillator.start(start);
    oscillator.stop(start + 0.28);
  }
}
