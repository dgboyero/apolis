import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { Block } from '../world/blocks';
import { CHUNK, Dim, WORLD_HEIGHT, dimAt, dimBounds, dimCenter, inDimBounds } from '../world/gen/ChunkGen';
import { Portals, type PortalContact } from './Portals';
import { dimName, portalCenter, type Point, type PortalDim } from './PortalShape';
import type { WorldDimensions } from './WorldDimensions';

export { dimName };

const STORAGE_KEY = 'apolis.dims';

export interface DimensionEnv {
  sky: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  ambientColor: number;
  groundColor: number;
  ambient: number;
  sunColor: number;
  sun: number;
  clouds: boolean;
}

const ENV: Record<Dim, DimensionEnv> = {
  [Dim.Main]: { sky: 0x7ec8e3, fogColor: 0x7ec8e3, fogNear: 40, fogFar: 110, ambientColor: 0xffffff,
    groundColor: 0x556644, ambient: 0.9, sunColor: 0xffffff, sun: 0.8, clouds: true },
  [Dim.Fire]: { sky: 0x71352c, fogColor: 0x824538, fogNear: 15, fogFar: 52, ambientColor: 0xffc39d,
    groundColor: 0x6c423c, ambient: 1.15, sunColor: 0xffad74, sun: 0.55, clouds: false },
  [Dim.Ice]: { sky: 0xbce1f9, fogColor: 0xc3e6fb, fogNear: 24, fogFar: 63, ambientColor: 0xe9f9ff,
    groundColor: 0x8cadc1, ambient: 1, sunColor: 0xdcecfc, sun: 0.85, clouds: true },
  [Dim.Sky]: { sky: 0x82c9f1, fogColor: 0xc6eafa, fogNear: 29, fogFar: 66, ambientColor: 0xf0faff,
    groundColor: 0x9cbbe2, ambient: 1.1, sunColor: 0xfff3c7, sun: 0.9, clouds: true },
  [Dim.Sweet]: { sky: 0xf5cddc, fogColor: 0xf8dae6, fogNear: 23, fogFar: 61, ambientColor: 0xfff1f8,
    groundColor: 0xc58b92, ambient: 1, sunColor: 0xffe6bc, sun: 0.85, clouds: true },
  [Dim.Shadow]: { sky: 0x29233f, fogColor: 0x3e3454, fogNear: 8, fogFar: 36, ambientColor: 0xc7b5ee,
    groundColor: 0x766585, ambient: 1.1, sunColor: 0xe0c2ff, sun: 0.42, clouds: false },
  // Zonas de región: mismo cielo, día y noche que el mundo principal.
  [Dim.Home]: { sky: 0x7ec8e3, fogColor: 0x7ec8e3, fogNear: 40, fogFar: 110, ambientColor: 0xffffff,
    groundColor: 0x556644, ambient: 0.9, sunColor: 0xffffff, sun: 0.8, clouds: true },
  [Dim.Park]: { sky: 0x7ec8e3, fogColor: 0x7ec8e3, fogNear: 40, fogFar: 110, ambientColor: 0xffffff,
    groundColor: 0x556644, ambient: 0.9, sunColor: 0xffffff, sun: 0.8, clouds: true },
};

export function envFor(dim: Dim): Readonly<DimensionEnv> {
  return ENV[dim];
}

export class DimensionAtmosphere {
  private readonly sky = new THREE.Color();
  private readonly fog = new THREE.Fog(0, 0, 1);
  private readonly ambientColor = new THREE.Color();
  private readonly groundColor = new THREE.Color();
  private readonly sunColor = new THREE.Color();
  private savedBackground: THREE.Scene['background'] = null;
  private savedFog: THREE.Scene['fog'] = null;
  private ambient = 0;
  private sunlight = 0;
  private applied = false;
  private env: Readonly<DimensionEnv> | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly hemi: THREE.HemisphereLight,
    private readonly sun: THREE.DirectionalLight,
    private readonly clouds: THREE.Object3D,
  ) {}

  set(dim: Dim, env: Readonly<DimensionEnv>): void {
    this.restore();
    this.env = dim === Dim.Main || dim === Dim.Home || dim === Dim.Park ? null : env;
    this.clouds.visible = env.clouds;
    this.sky.setHex(env.sky);
    this.fog.color.setHex(env.fogColor);
    this.fog.near = env.fogNear;
    this.fog.far = env.fogFar;
  }

  restore(): void {
    if (!this.applied) return;
    this.applied = false;
    this.scene.background = this.savedBackground;
    this.scene.fog = this.savedFog;
    this.hemi.color.copy(this.ambientColor);
    this.hemi.groundColor.copy(this.groundColor);
    this.hemi.intensity = this.ambient;
    this.sun.color.copy(this.sunColor);
    this.sun.intensity = this.sunlight;
  }

  apply(): void {
    const env = this.env;
    if (!env || this.applied) return;
    this.applied = true;
    this.savedBackground = this.scene.background;
    this.savedFog = this.scene.fog;
    this.ambientColor.copy(this.hemi.color);
    this.groundColor.copy(this.hemi.groundColor);
    this.sunColor.copy(this.sun.color);
    this.ambient = this.hemi.intensity;
    this.sunlight = this.sun.intensity;

    this.scene.background = this.sky;
    this.scene.fog = this.fog;
    this.hemi.color.setHex(env.ambientColor);
    this.hemi.groundColor.setHex(env.groundColor);
    this.hemi.intensity = env.ambient;
    this.sun.color.setHex(env.sunColor);
    this.sun.intensity = env.sun;
  }
}

interface TravelDeps {
  worlds: () => WorldDimensions;
  scope: () => string;
  prefetch?: (point: Point) => Promise<void>;
}

interface Remembered {
  scope: string;
  point: Point;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function isMainPoint(raw: unknown): raw is Point {
  if (!raw || typeof raw !== 'object') return false;
  const p = raw as Partial<Point>;
  return typeof p.x === 'number' && typeof p.y === 'number' && typeof p.z === 'number'
    && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)
    && p.y >= 0 && p.y < WORLD_HEIGHT && dimAt(p.x) === Dim.Main && inDimBounds(p.x, p.z);
}

function readReturns(): Remembered[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((v): v is Remembered => v !== null && typeof v === 'object'
      && typeof v.scope === 'string' && isMainPoint(v.point)).slice(0, 24);
  } catch {
    return [];
  }
}

export class DimensionManager {
  readonly portals: Portals;
  private readonly listeners = new Set<(dim: Dim, env: Readonly<DimensionEnv>) => void>();
  private readonly fade = document.createElement('div');
  private readonly countdown = document.createElement('output');
  private readonly returns = new Map<string, Point>();
  private lastDim: Dim;
  private held: PortalContact | null = null;
  private holdTime = 0;
  private waitForExit = false;
  private moving = false;
  private lavaCooldown = 0;
  private skyPeak = -Infinity;

  constructor(private readonly ctx: GameContext, private readonly deps: TravelDeps) {
    this.lastDim = this.current();
    this.portals = new Portals(ctx);
    this.fade.hidden = true;
    this.fade.setAttribute('aria-hidden', 'true');
    this.fade.style.cssText = 'position:fixed;inset:0;z-index:1000;background:#100d1c;pointer-events:auto;opacity:0';
    document.body.append(this.fade);
    this.countdown.hidden = true;
    this.countdown.setAttribute('aria-live', 'off');
    this.countdown.style.cssText = 'position:absolute;top:18%;left:50%;transform:translateX(-50%);z-index:17;padding:8px 14px;border-radius:12px;background:#221a36e8;color:white;font:700 19px system-ui;white-space:nowrap;pointer-events:none';
    ctx.hud.append(this.countdown);
  }

  get busy(): boolean {
    return this.moving;
  }

  current(): Dim {
    return dimAt(this.ctx.player.pos.x);
  }

  onChange(fn: (dim: Dim, env: Readonly<DimensionEnv>) => void): () => void {
    this.listeners.add(fn);
    const dim = this.current();
    fn(dim, envFor(dim));
    return () => this.listeners.delete(fn);
  }

  update(dt: number, active: boolean, canUsePortal: boolean): void {
    this.syncDimension();
    this.portals.update(dt, active || this.moving, active && canUsePortal && !this.moving);
    if (!active || this.moving) {
      this.resetHold();
      return;
    }

    this.updateLava(dt);
    this.syncDimension();
    if (!canUsePortal || this.portals.isChoosing) {
      this.resetHold();
      return;
    }

    const contact = this.portals.contact();
    if (!contact) {
      this.waitForExit = false;
      this.resetHold();
      return;
    }
    if (this.waitForExit) return;

    if (!this.held || this.held.dim !== contact.dim
      || Math.abs(this.held.x - contact.x) + Math.abs(this.held.z - contact.z) > 1
      || Math.abs(this.held.y - contact.y) > 1) this.resetHold();
    this.held = contact;
    this.holdTime += dt;
    const seconds = (Math.max(1, Math.ceil((1 - this.holdTime) * 10)) / 10).toFixed(1).replace('.', ',');
    const text = `Viaje en ${seconds} s`;
    if (this.countdown.textContent !== text) this.countdown.textContent = text;
    this.countdown.hidden = false;
    if (this.holdTime >= 1) {
      const dest = this.current() === contact.dim ? Dim.Main : contact.dim;
      void this.travel(dest);
    }
  }

  recoverSky(): boolean {
    const player = this.ctx.player;
    if (this.current() !== Dim.Sky) {
      this.skyPeak = -Infinity;
      return false;
    }
    const y = player.pos.y;
    if (player.onGround && y >= 20) this.skyPeak = y;
    else this.skyPeak = Math.max(this.skyPeak, y);
    if (y >= 20 || this.skyPeak - y <= 30) return false;
    const arrival = this.deps.worlds().arrival(Dim.Sky);
    this.move(arrival);
    this.skyPeak = arrival.y;
    this.resetHold();
    this.ctx.say('De vuelta a la isla de llegada');
    return true;
  }

  async travel(dest: Dim): Promise<void> {
    const from = this.current();
    if (this.moving || from === dest || this.ctx.mount?.active) return;

    const scope = this.deps.scope();
    const origin = from === Dim.Main ? this.departure() : null;
    this.moving = true;
    this.waitForExit = true;
    this.resetHold();
    this.portals.invalidate();
    this.fade.hidden = false;
    this.fade.style.opacity = '0';
    try {
      await this.fadeTo('0', '1');
      const returnPoint = dest === Dim.Main
        ? this.returns.get(scope) ?? readReturns().find((entry) => entry.scope === scope)?.point
        : undefined;
      const mainCenter = dimCenter(Dim.Main);
      const target = dest === Dim.Main
        ? returnPoint ?? { x: mainCenter.x + 0.5, z: mainCenter.z + 0.5, y: 0 }
        : this.deps.worlds().arrival(dest as PortalDim);
      await this.warm(target);
      if (origin && isMainPoint(origin)) this.remember(scope, origin);
      this.move(dest === Dim.Main ? this.safeReturn(returnPoint) : target);
      this.syncDimension();
      await nextFrame();
      await nextFrame();
      await this.fadeTo('1', '0');
    } catch {
      this.ctx.say('No se pudo completar el viaje');
    } finally {
      this.fade.hidden = true;
      this.fade.style.opacity = '0';
      this.moving = false;
    }
  }

  private async fadeTo(from: string, to: string): Promise<void> {
    const animation = this.fade.animate([{ opacity: from }, { opacity: to }], { duration: 250, fill: 'forwards' });
    await animation.finished;
    this.fade.style.opacity = to;
    animation.cancel();
  }

  private async warm(point: Point): Promise<void> {
    if (this.deps.prefetch) {
      await this.deps.prefetch(point);
      return;
    }
    const cx = Math.floor(point.x / CHUNK);
    const cz = Math.floor(point.z / CHUNK);
    const b = dimBounds(dimAt(point.x));
    for (let dz = -1; dz <= 1; dz++) {
      const z = (cz + dz) * CHUNK;
      for (let dx = -1; dx <= 1; dx++) {
        const x = (cx + dx) * CHUNK;
        if (x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1) this.ctx.world.get(x, 1, z);
      }
      await nextFrame();
    }
  }

  private departure(): Point {
    const { x, y, z } = this.ctx.player.pos;
    const contact = this.held ?? this.portals.contact();
    const frame = contact && this.portals.frameFor(contact);
    if (!frame) return { x, y, z };
    const middle = portalCenter(frame);
    const side = (frame.axis === 'x' ? z - middle.z : x - middle.x) < 0 ? -1 : 1;
    return {
      x: middle.x + (frame.axis === 'z' ? side * 1.7 : 0),
      y: frame.y + 1,
      z: middle.z + (frame.axis === 'x' ? side * 1.7 : 0),
    };
  }

  private remember(scope: string, point: Point): void {
    this.returns.set(scope, point);
    try {
      const rest = readReturns().filter((entry) => entry.scope !== scope);
      localStorage.setItem(STORAGE_KEY, JSON.stringify([{ scope, point }, ...rest].slice(0, 24)));
    } catch {
      // La salida sigue disponible en esta sesión
    }
  }

  private safeReturn(saved: Point | undefined): Point {
    const world = this.ctx.world;
    if (saved) {
      const px = Math.floor(saved.x);
      const py = Math.floor(saved.y);
      const pz = Math.floor(saved.z);
      for (let r = 0; r <= 4; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
            const x = px + dx;
            const z = pz + dz;
            if (!inDimBounds(x, z) || dimAt(x) !== Dim.Main) continue;
            for (const dy of [0, 1, -1, 2, -2, 3, -3, -4]) {
              const y = py + dy;
              if (y < 1 || y + 1 >= WORLD_HEIGHT) continue;
              if (world.get(x, y, z) !== Block.Air || world.get(x, y + 1, z) !== Block.Air) continue;
              if (world.isSolid(x, y - 1, z) && world.get(x, y - 1, z) !== Block.Lava) {
                return { x: x + 0.5, y, z: z + 0.5 };
              }
            }
          }
        }
      }
      for (let r = 0; r <= 4; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            const x = px + dx;
            const z = pz + dz;
            if (!inDimBounds(x, z) || dimAt(x) !== Dim.Main || py < 1 || py + 1 >= WORLD_HEIGHT) continue;
            if (world.get(x, py, z) === Block.Air && world.get(x, py + 1, z) === Block.Air) {
              return { x: x + 0.5, y: py, z: z + 0.5 };
            }
          }
        }
      }
    }
    const { x, z } = dimCenter(Dim.Main);
    return { x: x + 0.5, y: world.surfaceHeight(x, z) + 1, z: z + 0.5 };
  }

  private move(point: Point): void {
    const player = this.ctx.player;
    player.pos.set(point.x, point.y, point.z);
    player.vel.set(0, 0, 0);
    player.landingSpeed = 0;
  }

  private updateLava(dt: number): void {
    this.lavaCooldown = Math.max(0, this.lavaCooldown - dt);
    const { player, world, health } = this.ctx;
    const p = player.pos;
    if (p.y < 0 || p.y >= WORLD_HEIGHT + 1) return;
    const y0 = Math.floor(p.y - 0.07);
    const y1 = Math.floor(p.y);
    for (let y = y0; y <= y1; y++) {
      for (let z = Math.floor(p.z - 0.27); z <= Math.floor(p.z + 0.27); z++) {
        for (let x = Math.floor(p.x - 0.27); x <= Math.floor(p.x + 0.27); x++) {
          if (world.get(x, y, z) !== Block.Lava) continue;
          player.vel.y = Math.max(player.vel.y, 5);
          if (this.lavaCooldown === 0) {
            this.lavaCooldown = 1;
            health.damage(1);
          }
          return;
        }
      }
    }
  }

  private syncDimension(): void {
    const dim = this.current();
    if (dim === this.lastDim) return;
    this.lastDim = dim;
    this.skyPeak = dim === Dim.Sky ? this.ctx.player.pos.y : -Infinity;
    this.resetHold();
    this.portals.invalidate();
    for (const fn of this.listeners) fn(dim, envFor(dim));
  }

  private resetHold(): void {
    this.held = null;
    this.holdTime = 0;
    this.countdown.hidden = true;
  }
}
