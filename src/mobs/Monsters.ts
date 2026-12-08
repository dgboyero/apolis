import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { Block } from '../world/blocks';
import { SIZE_X, SIZE_Z } from '../world/World';
import {
  addCube, allPlayers, capturePlayer, isCapturing, lerpAngle, nearestPlayer, visibleHitDistance,
  type Prize, type SyncEntity,
} from './MobSupport';

const RULES = {
  peaceful: { max: 0, speed: 0 },
  easy: { max: 1, speed: 2 },
  normal: { max: 2, speed: 3 },
  hard: { max: 4, speed: 4 },
};

const HALF_WIDTH = 0.29;
const HEIGHT = 1.88;
const DUST_LIFE = 0.65;
const DUST_PER_MONSTER = 8;

interface Monster {
  id: number;
  model: THREE.Group;
  // Solo en el invitado: último dato del anfitrión.
  target: THREE.Vector3;
  rot: number;
  arms: [THREE.Mesh, THREE.Mesh];
  legs: [THREE.Mesh, THREE.Mesh];
  hits: number;
  verticalSpeed: number;
  grounded: boolean;
  stride: number;
}

interface Dust {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
}

export class Monsters {
  private readonly monsters: Monster[] = [];
  private readonly body = new THREE.MeshLambertMaterial({ color: 0x5c9b50 });
  private readonly limbs = new THREE.MeshLambertMaterial({ color: 0x77b960 });
  private readonly boots = new THREE.MeshLambertMaterial({ color: 0x425d60 });
  private readonly eye = new THREE.MeshBasicMaterial({ color: 0xfff1ab });
  private readonly pupil = new THREE.MeshBasicMaterial({ color: 0x283729 });
  private readonly dust: Dust[] = [];
  private readonly dustMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xb9db8d }),
    RULES.hard.max * DUST_PER_MONSTER,
  );
  private readonly dustTransform = new THREE.Object3D();
  private spawnDelay = 0;
  private nextId = 1;
  // Invitado en partida de otro: los monstruos los mueve el anfitrión y aquí solo se dibujan.
  replica = false;
  onRemoteHit: ((id: number, power: number) => void) | null = null;

  // Relevo sin recargar: el invitado pasa a anfitrión. Las copias se quitan y los monstruos salen solos.
  promote(): void {
    for (const monster of this.monsters) monster.model.removeFromParent();
    this.monsters.length = 0;
    this.replica = false;
    this.onRemoteHit = null;
  }

  constructor(private readonly ctx: GameContext) {
    this.dustMesh.count = 0;
    this.dustMesh.frustumCulled = false;
    this.dustMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    ctx.scene.add(this.dustMesh);
  }

  update(dt: number): void {
    if (this.replica) {
      this.updateReplica(dt);
      return;
    }
    const { max, speed } = RULES[this.ctx.settings.difficulty];
    if (!this.ctx.dayNight.isNight || max === 0) {
      for (const monster of this.monsters) {
        if (!this.ctx.dayNight.isNight) this.makeDust(monster.model.position);
        monster.model.removeFromParent();
      }
      this.monsters.length = 0;
      this.spawnDelay = 0;
      this.updateDust(dt);
      return;
    }

    this.updateDust(dt);
    if (isCapturing(this.ctx)) return;

    while (this.monsters.length > max) this.monsters.pop()?.model.removeFromParent();
    this.spawnDelay -= dt;
    if (this.monsters.length < max && this.spawnDelay <= 0) {
      this.spawnDelay = this.trySpawn() ? 2 : 0.5;
    }

    for (const monster of this.monsters) {
      this.walk(monster, speed, dt);
      // Solo atrapa al jugador de este móvil: los demás lo comprueban en el suyo.
      if (
        monster.model.position.distanceToSquared(this.ctx.player.pos) < 1.2 ** 2 &&
        capturePlayer(this.ctx)
      ) break;
    }
  }

  hitAt(origin: THREE.Vector3, dir: THREE.Vector3): boolean {
    const power = this.ctx.inventory.count('sword') > 0 ? 2 : 1;
    if (this.replica) {
      if (isCapturing(this.ctx) || this.monsters.length === 0) return false;
      const hit = visibleHitDistance(this.ctx, this.monsters.map(({ model }) => model), origin, dir, 4);
      const monster = hit && this.monsters.find(({ model }) => model === hit.model);
      if (!monster) return false;
      this.onRemoteHit?.(monster.id, power);
      return true;
    }
    if (
      isCapturing(this.ctx) ||
      !this.ctx.dayNight.isNight ||
      this.ctx.settings.difficulty === 'peaceful' ||
      this.monsters.length === 0
    ) return false;

    const hit = visibleHitDistance(this.ctx, this.monsters.map(({ model }) => model), origin, dir, 4);
    if (!hit) return false;

    const monster = this.monsters.find(({ model }) => model === hit.model);
    const prize = monster && this.damage(monster, power);
    if (prize) for (const [item, count] of prize.items) this.ctx.inventory.add(item, count);
    return true;
  }

  // Anfitrión: golpe de otro jugador. Devuelve su premio si lo ha vencido.
  hitById(id: number, power: number): Prize | null {
    if (this.replica || !this.ctx.dayNight.isNight) return null;
    const monster = this.monsters.find((entry) => entry.id === id);
    return monster ? this.damage(monster, power) : null;
  }

  // Anfitrión: monstruos para mandar a los demás.
  syncList(): SyncEntity[] {
    return this.monsters.map(({ id, model }) => ({
      id, kind: 0, x: model.position.x, y: model.position.y, z: model.position.z, rot: model.rotation.y, state: 0,
    }));
  }

  // Invitado: crea, mueve o quita copias según lo que manda el anfitrión.
  applySync(list: readonly SyncEntity[]): void {
    const seen = new Set<number>();
    for (const entry of list) {
      seen.add(entry.id);
      let monster = this.monsters.find((m) => m.id === entry.id);
      if (!monster) {
        monster = this.createMonster();
        monster.id = entry.id;
        monster.model.position.set(entry.x, entry.y, entry.z);
        monster.model.rotation.y = entry.rot;
        this.monsters.push(monster);
        this.ctx.scene.add(monster.model);
      }
      monster.target.set(entry.x, entry.y, entry.z);
      monster.rot = entry.rot;
      if (monster.model.position.distanceToSquared(monster.target) > 36) monster.model.position.copy(monster.target);
    }
    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const monster = this.monsters[i];
      if (seen.has(monster.id)) continue;
      this.makeDust(monster.model.position);
      monster.model.removeFromParent();
      this.monsters.splice(i, 1);
    }
  }

  private damage(monster: Monster, power: number): Prize | null {
    monster.hits++;
    if (monster.hits < 3 && power < 2) return null;
    const index = this.monsters.indexOf(monster);
    if (index >= 0) this.monsters.splice(index, 1);
    monster.model.removeFromParent();
    this.spawnDelay = Math.max(this.spawnDelay, 5);
    return { items: [['coins', 1 + Math.floor(Math.random() * 3)]] };
  }

  private updateReplica(dt: number): void {
    this.updateDust(dt);
    const weight = 1 - Math.exp(-10 * dt);
    let captured = false;
    for (const monster of this.monsters) {
      const position = monster.model.position;
      const before = position.clone();
      position.lerp(monster.target, weight);
      monster.model.rotation.y = lerpAngle(monster.model.rotation.y, monster.rot, weight);
      this.swing(monster, Math.hypot(position.x - before.x, position.z - before.z));
      if (!captured && position.distanceToSquared(this.ctx.player.pos) < 1.2 ** 2) captured = capturePlayer(this.ctx);
    }
  }

  private trySpawn(): boolean {
    const players = allPlayers(this.ctx);
    const player = players[Math.floor(Math.random() * players.length)];
    const { world } = this.ctx;
    for (let attempt = 0; attempt < 32; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 15 + Math.random() * 10;
      const x = Math.floor(player.x + Math.cos(angle) * radius);
      const z = Math.floor(player.z + Math.sin(angle) * radius);
      if (x < 0 || x >= SIZE_X || z < 0 || z >= SIZE_Z) continue;

      const y = world.surfaceHeight(x, z);
      const px = x + 0.5;
      const pz = z + 0.5;
      if (y === 0 || world.get(x, y, z) === Block.Water || this.collides(px, y, pz)) continue;
      const distance = Math.hypot(px - player.x, y - player.y, pz - player.z);
      if (distance < 15 || distance > 25) continue;
      if (this.monsters.some(({ model }) =>
        Math.hypot(model.position.x - px, model.position.z - pz) < 1.5
      )) continue;

      const monster = this.createMonster();
      monster.model.position.set(px, y, pz);
      this.monsters.push(monster);
      this.ctx.scene.add(monster.model);
      return true;
    }
    return false;
  }

  private createMonster(): Monster {
    const model = new THREE.Group();
    addCube(model, this.body, 0, 0.89, 0, 0.61, 0.71, 0.43);
    addCube(model, this.limbs, 0, 1.51, 0, 0.69, 0.69, 0.62);
    addCube(model, this.body, 0.06, 1.41, -0.34, 0.18, 0.14, 0.13);

    for (const side of [-1, 1]) {
      addCube(model, this.eye, side * 0.16, 1.59, -0.32, 0.19, 0.16, 0.04);
      addCube(model, this.pupil, side * 0.16 + 0.03, 1.58, -0.346, 0.065, 0.075, 0.02);
    }

    return {
      id: this.nextId++,
      model,
      target: new THREE.Vector3(),
      rot: 0,
      arms: [
        addCube(model, this.limbs, -0.4, 0.85, -0.14, 0.19, 0.86, 0.22),
        addCube(model, this.limbs, 0.4, 0.85, -0.14, 0.19, 0.86, 0.22),
      ],
      legs: [
        addCube(model, this.boots, -0.16, 0.28, 0, 0.22, 0.56, 0.34),
        addCube(model, this.boots, 0.16, 0.28, 0, 0.22, 0.56, 0.34),
      ],
      hits: 0,
      verticalSpeed: 0,
      grounded: true,
      stride: Math.random() * Math.PI * 2,
    };
  }

  private walk(monster: Monster, speed: number, dt: number): void {
    if (dt <= 0) return;

    const position = monster.model.position;
    const chase = nearestPlayer(this.ctx, position);
    const dx = chase.x - position.x;
    const dz = chase.z - position.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 0.001) monster.model.rotation.y = Math.atan2(-dx, -dz);

    const steps = Math.ceil(dt / 0.02);
    const step = dt / steps;
    const travel = Math.min(distance, speed * dt) / steps;
    const stepX = distance > 0.001 ? dx / distance * travel : 0;
    const stepZ = distance > 0.001 ? dz / distance * travel : 0;
    const startX = position.x;
    const startZ = position.z;

    for (let i = 0; i < steps; i++) {
      const { x, y, z } = position;
      if (
        monster.grounded &&
        (stepX !== 0 || stepZ !== 0) &&
        this.collides(x + stepX, y, z + stepZ) &&
        !this.collides(x, y + 1.01, z) &&
        !this.collides(x + stepX, y + 1.01, z + stepZ)
      ) {
        monster.verticalSpeed = 8.5;
      }

      monster.verticalSpeed = Math.max(-15, monster.verticalSpeed - 25 * step);
      const nextY = y + monster.verticalSpeed * step;
      monster.grounded = false;
      if (this.collides(x, nextY, z)) {
        monster.grounded = monster.verticalSpeed < 0;
        if (monster.grounded) position.y = Math.floor(y);
        monster.verticalSpeed = 0;
      } else {
        position.y = nextY;
      }

      if (!this.collides(x + stepX, position.y, z)) position.x += stepX;
      if (!this.collides(position.x, position.y, z + stepZ)) position.z += stepZ;
    }

    this.swing(monster, Math.hypot(position.x - startX, position.z - startZ));
  }

  private swing(monster: Monster, walked: number): void {
    monster.stride += walked * 5;
    const swing = walked > 0.001 ? Math.sin(monster.stride) * 0.35 : 0;
    monster.legs[0].rotation.x = swing;
    monster.legs[1].rotation.x = -swing;
    monster.arms[0].rotation.x = -0.6 - swing;
    monster.arms[1].rotation.x = -0.6 + swing;
  }

  private collides(x: number, y: number, z: number): boolean {
    for (let bx = Math.floor(x - HALF_WIDTH); bx <= Math.floor(x + HALF_WIDTH); bx++) {
      for (let by = Math.floor(y); by <= Math.floor(y + HEIGHT - 0.01); by++) {
        for (let bz = Math.floor(z - HALF_WIDTH); bz <= Math.floor(z + HALF_WIDTH); bz++) {
          if (this.ctx.world.isSolid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  private makeDust(origin: THREE.Vector3): void {
    for (let i = 0; i < DUST_PER_MONSTER; i++) {
      this.dust.push({
        position: origin.clone().add(new THREE.Vector3(
          (Math.random() - 0.5) * 0.7,
          0.5 + Math.random() * 1.1,
          (Math.random() - 0.5) * 0.7,
        )),
        velocity: new THREE.Vector3(
          Math.random() * 2.6 - 1.3,
          0.5 + Math.random() * 1.7,
          Math.random() * 2.6 - 1.3,
        ),
        age: 0,
      });
    }
  }

  private updateDust(dt: number): void {
    if (this.dust.length === 0) return;

    let count = 0;
    for (const particle of this.dust) {
      particle.age += dt;
      if (particle.age >= DUST_LIFE) continue;

      particle.position.addScaledVector(particle.velocity, dt);
      this.dustTransform.position.copy(particle.position);
      this.dustTransform.rotation.set(particle.age * 4, particle.age * 2, 0);
      this.dustTransform.scale.setScalar(0.18 * (1 - particle.age / DUST_LIFE));
      this.dustTransform.updateMatrix();
      this.dustMesh.setMatrixAt(count, this.dustTransform.matrix);
      this.dust[count++] = particle;
    }

    this.dust.length = count;
    this.dustMesh.count = count;
    this.dustMesh.instanceMatrix.needsUpdate = true;
  }
}
