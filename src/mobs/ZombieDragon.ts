import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { HEIGHT } from '../world/World';
import { dimAt, dimBounds } from '../world/gen/ChunkGen';

// Límites de la zona donde está x (mundo principal de 1024 o la dimensión): el dragón vuela por todo el mundo.
const area = (x: number) => dimBounds(dimAt(x));
const inX = (x: number, m: number, at = x) => { const b = area(at); return THREE.MathUtils.clamp(x, b.x0 + m, b.x1 - m); };
const inZ = (z: number, m: number, at: number) => { const b = area(at); return THREE.MathUtils.clamp(z, b.z0 + m, b.z1 - m); };
import { profile, saveProfile, petLevel } from '../fun/FunState';
import { funToast } from '../fun/ui';
import { addCube, capturePlayer, isCapturing, movePlayerTo, visibleHitDistance } from './MobSupport';

const BODY_CLEARANCE = 1.4;
const SEAT_HEIGHT = 1.15;
const CEILING = HEIGHT * 3 - SEAT_HEIGHT;
const MOUNT_DISTANCE = 5;
const SPACE_COLOR = new THREE.Color(0x040614);

type DragonState = 'hidden' | 'pet' | 'boss';

// Modelo del dragón: lo usa el dragón propio y la copia que se ve del dragón de otro jugador.
export interface DragonModel {
  model: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
}

// Pose para mandar por red: x, y, z, giro, inclinación y 1 si lleva jinete.
export type DragonPose = [number, number, number, number, number, number];

export function flapWings(parts: DragonModel, flap: number): void {
  const angle = 0.14 + Math.sin(flap) * 0.42;
  parts.leftWing.rotation.z = -angle;
  parts.rightWing.rotation.z = angle;
}

export function buildDragonModel(): DragonModel {
  const model = new THREE.Group();
  const leftWing = new THREE.Group();
  const rightWing = new THREE.Group();
  const scales = new THREE.MeshLambertMaterial({ color: 0x677e68 });
  const belly = new THREE.MeshLambertMaterial({ color: 0x9ca892 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x485f56 });
  const membrane = new THREE.MeshLambertMaterial({ color: 0x89a58c });
  const eyes = new THREE.MeshBasicMaterial({ color: 0xe7ff8f });

  model.rotation.order = 'YXZ';
  addCube(model, scales, 0, 0, 0, 2.05, 1.25, 2.8);
  addCube(model, belly, 0, -0.52, -0.16, 1.45, 0.47, 2.23);
  addCube(model, dark, 0, 0.67, 0.25, 0.9, 0.24, 1.08);
  addCube(model, scales, 0, 0.26, -1.52, 1.05, 1.16, 0.95);
  addCube(model, scales, 0, 0.48, -2.16, 1.63, 1.21, 1.3);
  addCube(model, belly, 0, 0.14, -2.93, 1.42, 0.62, 0.75);

  for (const side of [-1, 1]) {
    addCube(model, eyes, side * 0.51, 0.68, -2.823, 0.29, 0.25, 0.04);
    addCube(model, dark, side * 0.49, 1.16, -1.88, 0.24, 0.44, 0.27);
    addCube(model, dark, side * 0.4, 0.38, -3.318, 0.13, 0.11, 0.04);
    for (const z of [-0.82, 0.86]) {
      addCube(model, scales, side * 0.8, -0.82, z, 0.54, 0.76, 0.55);
      addCube(model, dark, side * 0.8, -1.24, z - 0.12, 0.58, 0.32, 0.82);
    }

    const wing = side < 0 ? leftWing : rightWing;
    wing.position.set(side * 0.94, 0.35, -0.35);
    addCube(wing, dark, side * 1.55, 0, -0.48, 3.1, 0.26, 0.32);
    addCube(wing, membrane, side * 1.14, 0, 0.36, 2.2, 0.15, 1.5);
    addCube(wing, membrane, side * 2.57, 0, 0.06, 1.24, 0.15, 0.98);
    addCube(wing, dark, side * 3.13, 0, -0.36, 0.35, 0.23, 0.37);
    model.add(wing);
  }

  addCube(model, scales, 0, 0.12, 1.8, 0.95, 0.79, 1.25);
  addCube(model, scales, 0, 0.26, 2.65, 0.63, 0.56, 0.83);
  addCube(model, dark, 0, 0.39, 3.22, 0.37, 0.35, 0.63);
  return { model, leftWing, rightWing };
}

export class ZombieDragon {
  private readonly parts = buildDragonModel();
  private readonly model = this.parts.model;
  private readonly button = document.createElement('button');
  private readonly buttonLabel = document.createElement('span');
  private readonly stars = this.createStars();
  private readonly normalSky = new THREE.Color(0x7ec8e3);
  private readonly normalFog = new THREE.Color(0x7ec8e3);
  private readonly seat = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly delta = new THREE.Vector3();
  private readonly head = new THREE.Vector3();
  private state: DragonState = 'hidden';
  private flap = 0;
  private moveZ = 0;
  private landing = false;
  private lastBossDay = 0;
  private bossTime = 0;
  private bossHits = 0;
  private xpTime = 0;

  constructor(private readonly ctx: GameContext) {
    this.model.visible = false;
    this.createButton();
    ctx.scene.add(this.model, this.stars);
  }

  setControls(_moveX: number, moveZ: number, _jump: boolean): void {
    this.moveZ = THREE.MathUtils.clamp(moveZ, -1, 1);
  }

  update(dt: number): void {
    const { dayNight } = this.ctx;
    const pet = this.ctx.settings.difficulty === 'peaceful' ||
      this.ctx.inventory.count('dragon_egg') > 0;

    if (pet && this.state !== 'pet') {
      this.state = 'pet';
      this.spawnPet();
    } else if (!pet) {
      if (this.state === 'pet' || !dayNight.isNight) this.state = 'hidden';
      if (
        this.state === 'hidden' && dayNight.isNight &&
        dayNight.day % 3 === 0 && dayNight.day !== this.lastBossDay
      ) {
        this.lastBossDay = dayNight.day;
        this.bossTime = 0;
        this.bossHits = 0;
        this.state = 'boss';
        const player = this.ctx.player.pos;
        this.model.position.set(
          inX(player.x + (player.x < (area(player.x).x0 + area(player.x).x1) / 2 ? 13 : -13), 2, player.x),
          30,
          inZ(player.z, 2, player.x),
        );
      }
    }

    if (!this.mounted) this.landing = false;
    if (!isCapturing(this.ctx)) {
      if (this.mounted) this.flyWithRider(dt);
      else if (this.state === 'pet') {
        // Si te alejas mucho (teletransporte, portal) vuelve a tu lado, como la mascota.
        if (this.model.position.distanceToSquared(this.ctx.player.pos) > 24 * 24) this.spawnPet();
        else this.followPlayer(dt);
      }
      else if (this.state === 'boss') this.flyAsBoss(dt);
    }

    this.model.visible = this.state !== 'hidden';
    if (this.model.visible) {
      this.flap += dt * (this.mounted || this.state === 'boss' ? 6 : 3.4);
      flapWings(this.parts, this.flap);
    }

    this.refreshButton();
    this.updateSky();
  }

  hitAt(origin: THREE.Vector3, dir: THREE.Vector3): boolean {
    if (
      this.state !== 'boss' || isCapturing(this.ctx) || !this.ctx.dayNight.isNight ||
      this.ctx.settings.difficulty === 'peaceful' || this.ctx.inventory.count('dragon_egg') > 0
    ) return false;
    if (!visibleHitDistance(this.ctx, [this.model], origin, dir, 6)) return false;

    if (++this.bossHits === 10) {
      this.state = 'hidden';
      this.model.visible = false;
      this.ctx.inventory.add('coins', 20);
      this.ctx.inventory.add('dragon_egg');
      this.ctx.say('¡Has encontrado un huevo de dragón!');
    }
    return true;
  }

  // Para el botón de lucha: el dragón jefe está cerca del jugador.
  bossNear(radius: number): boolean {
    return this.state === 'boss' && this.model.visible &&
      this.model.position.distanceToSquared(this.ctx.player.pos) < radius * radius;
  }

  // Ganar la lucha cuenta como derrotarlo a golpes.
  defeatBoss(): void {
    if (this.state !== 'boss') return;
    this.state = 'hidden';
    this.model.visible = false;
    this.ctx.inventory.add('coins', 20);
    this.ctx.inventory.add('dragon_egg');
    this.ctx.say('¡Has encontrado un huevo de dragón!');
  }

  getSavePosition(): { x: number; y: number; z: number } {
    const { x, y, z } = this.mounted ? this.dismountPosition() : this.ctx.player.pos;
    return { x, y, z };
  }

  // Para el multijugador: dónde está tu dragón mascota (null si no tienes o es el jefe).
  syncPose(): DragonPose | null {
    if (this.state !== 'pet' || !this.model.visible) return null;
    const { position, rotation } = this.model;
    return [position.x, position.y, position.z, rotation.y, rotation.x, this.mounted ? 1 : 0];
  }

  private get mounted(): boolean {
    const mount = this.ctx.mount;
    return !!mount?.active && mount.position === this.seat;
  }

  private createButton(): void {
    const icon = document.createElement('span');
    icon.textContent = '🐉';
    icon.setAttribute('aria-hidden', 'true');
    icon.style.fontSize = '25px';

    this.button.type = 'button';
    this.button.id = 'btn-dragon';
    this.button.hidden = true;
    this.button.append(icon, this.buttonLabel);
    Object.assign(this.button.style, {
      position: 'absolute',
      bottom: '232px',
      left: 'max(30px, calc(env(safe-area-inset-left) + 30px))',
      width: '70px',
      height: '70px',
      boxSizing: 'border-box',
      borderRadius: '50%',
      border: '2px solid #d5efbe',
      background: '#234c38',
      color: '#fff',
      font: '700 11px system-ui, sans-serif',
      lineHeight: '1.1',
      padding: '4px',
      pointerEvents: 'auto',
      touchAction: 'manipulation',
    });
    this.button.addEventListener('pointerdown', (event) => event.stopPropagation());
    this.button.addEventListener('click', () => this.toggleRide());
    window.addEventListener('keydown', (event) => {
      if (event.code === 'KeyM' && !event.repeat && document.pointerLockElement) this.toggleRide();
    });
    this.ctx.hud.appendChild(this.button);
    this.refreshButton();
  }

  private refreshButton(): void {
    this.button.hidden = !this.mounted && (
      this.state !== 'pet' ||
      this.model.position.distanceToSquared(this.ctx.player.pos) >= MOUNT_DISTANCE ** 2
    );
    this.button.disabled = this.landing || isCapturing(this.ctx);
    const label = this.landing ? 'Aterrizando' : this.mounted ? 'Aterrizar' : 'Montar';
    if (this.buttonLabel.textContent !== label) {
      this.buttonLabel.textContent = label;
      this.button.setAttribute('aria-label', label);
      this.button.title = `${label} (M)`;
    }
  }

  private toggleRide(): void {
    if (this.button.hidden || this.button.disabled || isCapturing(this.ctx)) return;

    if (this.mounted) {
      this.landing = true;
      this.refreshButton();
      return;
    }
    if (this.ctx.mount?.active || this.state !== 'pet') return;

    // El botón solo sale con el dragón cerca: basta con tocarlo, sin tener que apuntarle (para niños).
    if (this.model.position.distanceToSquared(this.ctx.player.pos) > (MOUNT_DISTANCE + 1) ** 2) {
      this.ctx.say('Acércate a tu dragón para montar');
      return;
    }

    this.updateSeat();
    this.ctx.mount = { active: true, position: this.seat };
    movePlayerTo(this.ctx, this.seat);
    this.refreshButton();
  }

  private spawnPet(): void {
    const { player } = this.ctx;
    this.model.rotation.set(0, player.yaw + Math.PI, 0);
    this.model.position.set(
      player.pos.x + Math.sin(player.yaw) * -3.8,
      player.pos.y + BODY_CLEARANCE,
      player.pos.z + Math.cos(player.yaw) * -3.8,
    );
    this.keepOverMap(this.model.position);
    if (this.model.position.distanceToSquared(player.pos) >= MOUNT_DISTANCE ** 2) {
      this.model.position.set(
        player.pos.x + Math.sin(player.yaw) * 3.8,
        player.pos.y + BODY_CLEARANCE,
        player.pos.z + Math.cos(player.yaw) * 3.8,
      );
      this.keepOverMap(this.model.position);
    }
    const position = this.model.position;
    this.model.rotation.y = Math.atan2(position.x - player.pos.x, position.z - player.pos.z);
  }

  private followPlayer(dt: number): void {
    const { pos } = this.ctx.player;
    const position = this.model.position;
    const dx = pos.x - position.x;
    const dz = pos.z - position.z;
    const distance = Math.hypot(dx, dz);
    this.target.copy(position);
    if (distance > 3.8) {
      const advance = (distance - 3.8) / distance;
      this.target.x += dx * advance;
      this.target.z += dz * advance;
      this.model.rotation.y = Math.atan2(-dx, -dz);
    }
    this.target.y = this.groundY(this.target.x, this.target.z) + BODY_CLEARANCE;
    this.moveToward(this.target, 4, dt);
    this.model.rotation.x = 0;
  }

  private flyWithRider(dt: number): void {
    const position = this.model.position;
    if (this.landing) {
      const ground = this.groundY(position.x, position.z) + BODY_CLEARANCE;
      position.y = Math.max(ground, position.y - 10 * dt);
      this.model.rotation.x = 0;
      if (position.y === ground) {
        this.ctx.mount = null;
        this.landing = false;
        movePlayerTo(this.ctx, this.dismountPosition(), true);
        return;
      }
    } else {
      const { player } = this.ctx;
      // El gran dragón también sube de nivel volando (un punto cada 5 s) y cada nivel vuela algo más rápido.
      if ((this.xpTime += dt) >= 5) {
        this.xpTime = 0;
        const before = petLevel(profile.dragonXp).level;
        profile.dragonXp += 1;
        saveProfile();
        const level = petLevel(profile.dragonXp).level;
        if (level > before) funToast('🐉', `¡Tu gran dragón sube a nivel ${level}! Ahora vuela más rápido`);
      }
      const speed = (8 + this.moveZ * 8) * (1 + (petLevel(profile.dragonXp).level - 1) * 0.06);
      position.addScaledVector(player.lookDir(), speed * dt);
      this.keepOverMap(position);
      this.model.rotation.y = player.yaw;
      this.model.rotation.x = THREE.MathUtils.clamp(player.pitch, -0.35, 0.35);
    }
    this.updateSeat();
  }

  private flyAsBoss(dt: number): void {
    this.bossTime += dt;
    const phase = this.bossTime % 18;
    const diving = phase >= 10 && phase < 14;
    const player = this.ctx.player.pos;

    if (diving) {
      this.target.set(player.x, player.y + BODY_CLEARANCE, player.z);
    } else {
      const angle = this.bossTime * 0.52;
      this.target.set(
        inX(player.x, 13) + Math.cos(angle) * 11,
        Math.max(27, player.y + 12),
        inZ(player.z, 13, player.x) + Math.sin(angle) * 11,
      );
    }

    this.delta.subVectors(this.target, this.model.position);
    const horizontal = Math.hypot(this.delta.x, this.delta.z);
    if (horizontal > 0.1) this.model.rotation.y = Math.atan2(-this.delta.x, -this.delta.z);
    this.model.rotation.x = THREE.MathUtils.clamp(Math.atan2(this.delta.y, horizontal), -0.4, 0.4);
    this.moveToward(this.target, diving ? 12 : 9, dt);

    const position = this.model.position;
    const yaw = this.model.rotation.y;
    this.head.set(position.x - Math.sin(yaw) * 2.2, position.y + 0.35, position.z - Math.cos(yaw) * 2.2);
    const playerY = player.y + 0.9;
    const touching =
      Math.hypot(position.x - player.x, position.y - playerY, position.z - player.z) < 1.65 ||
      Math.hypot(this.head.x - player.x, this.head.y - playerY, this.head.z - player.z) < 1.15;
    if (touching && capturePlayer(this.ctx) && diving) this.bossTime += 14 - phase;
  }

  private moveToward(target: THREE.Vector3, speed: number, dt: number): void {
    const position = this.model.position;
    this.delta.subVectors(target, position);
    const distance = this.delta.length();
    if (distance > 0) position.addScaledVector(this.delta, Math.min(1, speed * dt / distance));
    this.keepOverMap(position);
  }

  private groundY(x: number, z: number): number {
    return this.ctx.world.surfaceHeight(
      Math.floor(inX(x, 0.5)),
      Math.floor(inZ(z, 0.5, x)),
    );
  }

  private keepOverMap(position: THREE.Vector3): void {
    position.z = inZ(position.z, 2, position.x);
    position.x = inX(position.x, 2);
    position.y = THREE.MathUtils.clamp(
      position.y,
      this.groundY(position.x, position.z) + BODY_CLEARANCE,
      CEILING,
    );
  }

  private updateSeat(): void {
    this.seat.copy(this.model.position);
    this.seat.y += SEAT_HEIGHT;
  }

  private dismountPosition(): THREE.Vector3 {
    const position = this.model.position;
    const dx = Math.cos(this.model.rotation.y) * 3;
    const dz = -Math.sin(this.model.rotation.y) * 3;
    const ground = this.groundY(position.x, position.z);
    const sidePosition = (side: number): THREE.Vector3 => {
      const x = Math.floor(inX(position.x + dx * side, 1, position.x)) + 0.5;
      const z = Math.floor(inZ(position.z + dz * side, 1, position.x)) + 0.5;
      return new THREE.Vector3(x, this.groundY(x, z), z);
    };
    const right = sidePosition(1);
    const left = sidePosition(-1);
    return Math.abs(right.y - ground) <= Math.abs(left.y - ground) ? right : left;
  }

  private createStars(): THREE.Points {
    const positions = new Float32Array(540 * 3);
    for (let i = 0; i < positions.length; i += 3) {
      const y = Math.random() * 2 - 1;
      const angle = Math.random() * Math.PI * 2;
      const horizontal = Math.sqrt(1 - y * y);
      positions[i] = Math.cos(angle) * horizontal * 115;
      positions[i + 1] = y * 115;
      positions[i + 2] = Math.sin(angle) * horizontal * 115;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const stars = new THREE.Points(geometry, new THREE.PointsMaterial({
      color: 0xe5edff,
      size: 2,
      sizeAttenuation: false,
      fog: false,
      toneMapped: false,
      depthWrite: false,
    }));
    stars.visible = false;
    stars.frustumCulled = false;
    return stars;
  }

  private updateSky(): void {
    const position = this.mounted ? this.seat : this.ctx.player.pos;
    const inSpace = position.y > 40;
    const { background, fog } = this.ctx.scene;
    if (inSpace) {
      this.stars.position.copy(position);
      if (background instanceof THREE.Color) {
        if (!background.equals(SPACE_COLOR)) this.normalSky.copy(background);
        background.copy(SPACE_COLOR);
      }
      if (fog instanceof THREE.Fog) {
        if (!fog.color.equals(SPACE_COLOR)) this.normalFog.copy(fog.color);
        fog.color.copy(SPACE_COLOR);
      }
    } else if (this.stars.visible) {
      if (background instanceof THREE.Color && background.equals(SPACE_COLOR)) {
        background.copy(this.normalSky);
      }
      if (fog instanceof THREE.Fog && fog.color.equals(SPACE_COLOR)) fog.color.copy(this.normalFog);
    }
    this.stars.visible = inSpace;
  }
}
