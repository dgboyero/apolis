import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { Block } from '../world/blocks';
import { Dim, WORLD_HEIGHT, dimAt, isRegionDim, setRegionBounds } from '../world/gen/ChunkGen';
import { RegionGen, setRegionGen, type RegionZone } from '../world/gen/RegionGen';
import { decodeRegionPack, decryptPack } from './RegionPack';

// Mi barrio: zona real de la familia en bloques. El paquete se publica cifrado y la clave solo está en
// Firestore (families/familia/config, solo cuentas permitidas). Sin esa clave no se baja nada, no hay
// portal y las dimensiones miden cero.
// En el repositorio no hay nombres, calles ni coordenadas: todo llega dentro del paquete.

const PACK_URL = './data/r1.bin';
const STARS_KEY = 'apolis.barrio.stars';
const MISSION_KEY = 'apolis.barrio.mission';
const HOLD = 0.8;
const BIKE_SPEED = 1.8;

export interface RegionSource {
  regionKey(): Promise<string | null>;
}

interface Point { x: number; y: number; z: number }

function readJson<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) as T : fallback;
  } catch {
    return fallback;
  }
}

function labelSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const g = canvas.getContext('2d')!;
  g.font = 'bold 54px system-ui, sans-serif';
  const w = Math.min(500, g.measureText(text).width + 40);
  g.fillStyle = 'rgba(20,30,45,0.78)';
  g.beginPath();
  g.roundRect((512 - w) / 2, 8, w, 80, 22);
  g.fill();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 50);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set(10, 1.9, 1);
  sprite.renderOrder = 5;
  return sprite;
}

export class Barrio {
  private zones = new Map<Dim, RegionZone>();
  private loading = false;
  private source: RegionSource | null = null;
  private signedIn = false;
  private homePortal: { x: number; y: number; z: number; saved: Block[] } | null = null;
  private readonly group = new THREE.Group();
  private readonly labels: Array<{ sprite: THREE.Sprite; dim: Dim }> = [];
  private readonly stars: Array<{ mesh: THREE.Mesh; index: number }> = [];
  private readonly hud = document.createElement('div');
  private readonly badge = document.createElement('div');
  private readonly creditEl = document.createElement('div');
  private readonly fade = document.createElement('div');
  private hold = 0;
  private waitExit = false;
  private moving = false;
  private strandedFor = 0;
  private spin = 0;
  private collected: number[] = readJson<number[]>(STARS_KEY, []);
  private step = readJson<number>(MISSION_KEY, 0);
  private lastGuide = '';

  constructor(private readonly ctx: GameContext) {
    this.group.name = 'Mi barrio';
    ctx.scene.add(this.group);
    this.hud.className = 'barrio-guide';
    this.hud.hidden = true;
    this.hud.style.cssText = 'position:absolute;bottom:calc(20px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);z-index:16;'
      + 'display:flex;align-items:center;gap:8px;padding:6px 14px;border-radius:14px;background:#1d2b3ccc;color:#fff;'
      + 'font:700 16px system-ui;white-space:nowrap;pointer-events:none;max-width:70vw;overflow:hidden';
    this.badge.hidden = true;
    this.badge.textContent = '🚲';
    this.badge.style.cssText = 'position:absolute;bottom:34%;left:50%;transform:translateX(-50%);z-index:16;font-size:34px;pointer-events:none;text-shadow:0 2px 4px #0008';
    this.creditEl.hidden = true;
    this.creditEl.style.cssText = 'position:absolute;bottom:2px;left:50%;transform:translateX(-50%);z-index:15;font:11px system-ui;color:#fff;'
      + 'background:#0006;padding:1px 6px;border-radius:6px;pointer-events:none';
    this.fade.hidden = true;
    this.fade.style.cssText = 'position:fixed;inset:0;z-index:1000;background:#0e1a12;opacity:0;transition:opacity .25s;pointer-events:auto';
    ctx.hud.append(this.hud, this.badge, this.creditEl);
    document.body.append(this.fade);
    addEventListener('apolis-online', (e) => this.onPhase((e as CustomEvent<{ phase: string }>).detail.phase));
  }

  // Servicio online cuando ya está cargado (null si no hay configuración).
  attach(source: RegionSource | null): void {
    this.source = source;
    if (source && this.signedIn) void this.load();
  }

  get ready(): boolean {
    return this.zones.size > 0;
  }

  get busy(): boolean {
    return this.moving;
  }

  zone(dim: Dim): RegionZone | undefined {
    return this.zones.get(dim);
  }

  private onPhase(phase: string): void {
    const inside = phase === 'in';
    if (inside === this.signedIn) return;
    this.signedIn = inside;
    if (inside) void this.load();
    else this.uninstall();
  }

  private async load(): Promise<void> {
    if (this.loading || this.ready || !this.source) return;
    this.loading = true;
    try {
      const key = await this.source.regionKey();
      if (!key || !this.signedIn) return;
      const res = await fetch(PACK_URL, { cache: 'no-cache' });
      if (!res.ok) return;
      const bytes = await decryptPack(new Uint8Array(await res.arrayBuffer()), key);
      if (!this.signedIn) return;
      const pack = await decodeRegionPack(bytes);
      this.install(pack.zones, pack.credit);
    } catch (error) {
      console.warn('Mi barrio', error);
    } finally {
      this.loading = false;
    }
  }

  private install(zones: RegionZone[], credit: string): void {
    this.creditEl.textContent = credit;
    for (const z of zones) {
      this.zones.set(z.dim, z);
      setRegionBounds(z.dim, { dim: z.dim, x0: z.x0, x1: z.x0 + z.w, z0: z.z0, z1: z.z0 + z.h });
      setRegionGen(z.dim, new RegionGen(z));
      for (const l of z.labels) {
        const i = l.z * z.w + l.x;
        const sprite = labelSprite(l.text);
        sprite.position.set(z.x0 + l.x + 0.5, Math.min(WORLD_HEIGHT + 4, z.H[i] + z.B[i] + z.R[i] + 9), z.z0 + l.z + 0.5);
        if (z.dim === Dim.Park) sprite.scale.set(7, 1.35, 1);
        this.group.add(sprite);
        this.labels.push({ sprite, dim: z.dim });
      }
      for (const p of z.portals) {
        const sprite = labelSprite(p.label);
        sprite.scale.set(7, 1.35, 1);
        sprite.position.set(z.x0 + p.x + 2, p.y + 5.2, z.z0 + p.z + 0.5);
        this.group.add(sprite);
        this.labels.push({ sprite, dim: z.dim });
      }
      if (z.dim === Dim.Park) {
        const geo = new THREE.OctahedronGeometry(0.55);
        const mat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
        z.stars.forEach((s, index) => {
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(z.x0 + s.x + 0.5, s.y + 0.6, z.z0 + s.z + 0.5);
          mesh.visible = !this.collected.includes(index);
          this.group.add(mesh);
          this.stars.push({ mesh, index });
        });
      }
    }
  }

  private uninstall(): void {
    if (!this.ready && !this.homePortal) return;
    if (isRegionDim(dimAt(this.ctx.player.pos.x))) this.moveTo(this.mainReturn());
    this.removeHomePortal();
    for (const dim of this.zones.keys()) {
      setRegionBounds(dim, null);
      setRegionGen(dim, null);
    }
    this.zones.clear();
    for (const { sprite } of this.labels) {
      sprite.material.map?.dispose();
      sprite.material.dispose();
      this.group.remove(sprite);
    }
    this.labels.length = 0;
    for (const { mesh } of this.stars) this.group.remove(mesh);
    this.stars.length = 0;
    this.hud.hidden = true;
    this.creditEl.hidden = true;
    this.badge.hidden = true;
    this.ctx.player.speedScale = 1;
  }

  // ---------- Portal en el mundo principal (solo con paquete) ----------

  private placeHomePortal(): void {
    const { world } = this.ctx;
    const village = this.ctx.places.get('village');
    const cx = Math.floor(village?.x ?? 128) - 10, cz = Math.floor(village?.z ?? 128) - 10;
    for (let r = 0; r < 40; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const x = cx + dx, z = cz + dz;
          if (dimAt(x) !== Dim.Main) continue;
          const h = world.surfaceHeight(x, z);
          if (h < 2 || h > WORLD_HEIGHT - 8) continue;
          let ok = true;
          for (let u = -1; u <= 4 && ok; u++) {
            for (let w = -2; w <= 2 && ok; w++) {
              const ground = world.get(x + u, h - 1, z + w);
              if (world.surfaceHeight(x + u, z + w) !== h || ground === Block.Water || ground === Block.Lava || !world.isSolid(x + u, h - 1, z + w)) ok = false;
              for (let y = h; y < h + 5 && ok; y++) if (world.get(x + u, y, z + w) !== Block.Air) ok = false;
            }
          }
          if (!ok) continue;
          const saved: Block[] = [];
          world.beginBaseline();
          try {
            for (let v = 0; v < 5; v++) {
              for (let u = 0; u < 4; u++) {
                saved.push(world.get(x + u, h - 1 + v, z));
                const rim = v === 0 || v === 4 || u === 0 || u === 3;
                world.set(x + u, h - 1 + v, z, rim ? Block.Gold : Block.PortalHome, false, 'system');
              }
            }
          } finally {
            world.endBaseline();
          }
          this.homePortal = { x, y: h, z, saved };
          const sprite = labelSprite('Mi barrio');
          sprite.scale.set(6, 1.15, 1);
          sprite.position.set(x + 2, h + 5, z + 0.5);
          this.group.add(sprite);
          this.labels.push({ sprite, dim: Dim.Main });
          return;
        }
      }
    }
  }

  private removeHomePortal(): void {
    const p = this.homePortal;
    if (!p) return;
    this.homePortal = null;
    const { world } = this.ctx;
    world.beginBaseline();
    try {
      let k = 0;
      for (let v = 0; v < 5; v++) for (let u = 0; u < 4; u++) world.set(p.x + u, p.y - 1 + v, p.z, p.saved[k++], false, 'system');
    } finally {
      world.endBaseline();
    }
  }

  private mainReturn(): Point {
    const p = this.homePortal;
    if (p) return { x: p.x + 2, y: p.y, z: p.z + 2 };
    return { x: 128, y: 0, z: 128 };
  }

  // ---------- Cada frame ----------

  update(dt: number, active: boolean, canTravel: boolean): void {
    const { player, world } = this.ctx;
    const dim = dimAt(player.pos.x);
    const inRegion = isRegionDim(dim);
    if (this.ready && !this.homePortal && active) this.placeHomePortal();

    // Partida guardada dentro del barrio sin paquete (sin cuenta o sin red): vuelta al mundo.
    if (inRegion && !this.zones.has(dim) && active && !this.loading) {
      this.strandedFor += dt;
      if (this.strandedFor > 2) {
        this.strandedFor = 0;
        void this.travel(this.mainReturn());
      }
    } else this.strandedFor = 0;

    this.group.visible = active;
    this.creditEl.hidden = !inRegion || !this.ready;
    for (const { sprite, dim: d } of this.labels) {
      sprite.visible = d === dim && sprite.position.distanceToSquared(player.pos) < 90 * 90;
    }
    this.spin += dt * 2;
    for (const { mesh, index } of this.stars) {
      mesh.visible = dim === Dim.Park && !this.collected.includes(index);
      mesh.rotation.y = this.spin;
      if (active && mesh.visible && mesh.position.distanceToSquared(new THREE.Vector3(player.pos.x, player.pos.y + 0.9, player.pos.z)) < 2.2) {
        this.collectStar(index);
      }
    }

    // En bici por el carril rojo.
    let bike = false;
    if (inRegion && active && !this.ctx.mount?.active) {
      bike = world.get(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z)) === Block.BikeLane;
    }
    player.speedScale = bike ? BIKE_SPEED : 1;
    this.badge.hidden = !bike;

    this.updateGuide(dim, active);
    if (!active || !canTravel || this.moving || this.ctx.mount?.active) {
      this.hold = 0;
      return;
    }
    const contact = this.contact();
    if (!contact) {
      this.waitExit = false;
      this.hold = 0;
      return;
    }
    if (this.waitExit) return;
    this.hold += dt;
    if (this.hold >= HOLD) {
      this.hold = 0;
      this.waitExit = true;
      const target = this.destination(dim, contact);
      if (target) void this.travel(target.point, target.say);
    }
  }

  private contact(): Point | null {
    const { player, world } = this.ctx;
    const p = player.pos;
    for (let y = Math.floor(p.y); y <= Math.floor(p.y + 1.6); y++) {
      for (let z = Math.floor(p.z - 0.5); z <= Math.floor(p.z + 0.5); z++) {
        for (let x = Math.floor(p.x - 0.5); x <= Math.floor(p.x + 0.5); x++) {
          if (world.get(x, y, z) === Block.PortalHome && player.overlapsBlock(x, y, z)) return { x, y, z };
        }
      }
    }
    return null;
  }

  private destination(dim: Dim, at: Point): { point: Point; say: string } | null {
    const home = this.zones.get(Dim.Home);
    const park = this.zones.get(Dim.Park);
    if (dim === Dim.Main) {
      if (!home) return null;
      return { point: { x: home.x0 + home.arrival.x, y: 0, z: home.z0 + home.arrival.z }, say: home.name };
    }
    const zone = this.zones.get(dim);
    if (!zone) return null;
    let best = zone.portals[0];
    let bd = Infinity;
    for (const p of zone.portals) {
      const d = (zone.x0 + p.x + 2 - at.x) ** 2 + (zone.z0 + p.z - at.z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return null;
    if (best.to === 0) return { point: this.mainReturn(), say: 'De vuelta al mundo' };
    if (best.to === 2 && park) return { point: { x: park.x0 + park.arrival.x, y: 0, z: park.z0 + park.arrival.z }, say: park.name };
    if (best.to === 1 && home) {
      const back = home.portals.find((p) => p.to === 2);
      const x = back ? back.x + 2 : home.arrival.x, z = back ? back.z + 2 : home.arrival.z;
      return { point: { x: home.x0 + x, y: 0, z: home.z0 + z }, say: home.name };
    }
    return null;
  }

  private moveTo(p: Point): void {
    const { player, world } = this.ctx;
    const x = Math.floor(p.x), z = Math.floor(p.z);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) world.get(x + dx * 16, 1, z + dz * 16);
    player.pos.set(x + 0.5, world.surfaceHeight(x, z), z + 0.5);
    player.vel.set(0, 0, 0);
    player.landingSpeed = 0;
    // Los portales miran hacia z: se llega de espaldas al portal.
    player.yaw = Math.PI;
    player.pitch = 0;
  }

  private async travel(p: Point, say?: string): Promise<void> {
    if (this.moving) return;
    this.moving = true;
    try {
      this.fade.hidden = false;
      await new Promise((r) => requestAnimationFrame(r));
      this.fade.style.opacity = '1';
      await new Promise((r) => setTimeout(r, 260));
      this.moveTo(p);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      this.fade.style.opacity = '0';
      await new Promise((r) => setTimeout(r, 260));
      if (say) this.ctx.say(say);
    } finally {
      this.fade.hidden = true;
      this.moving = false;
    }
  }

  // ---------- Estrellas y misión del parque ----------

  private collectStar(index: number): void {
    if (this.collected.includes(index)) return;
    this.collected.push(index);
    localStorage.setItem(STARS_KEY, JSON.stringify(this.collected));
    const total = this.zones.get(Dim.Park)?.stars.length ?? 10;
    if (this.collected.length >= total) {
      this.ctx.inventory.add('coins', 30);
      this.ctx.say(`⭐ ¡Las ${total} estrellas del parque! +30 🪙`);
    } else this.ctx.say(`⭐ Estrella ${this.collected.length} de ${total}`);
  }

  private updateGuide(dim: Dim, active: boolean): void {
    const zone = this.zones.get(dim);
    if (!active || !zone) {
      this.hud.hidden = true;
      this.lastGuide = '';
      return;
    }
    const p = this.ctx.player.pos;
    let target: { x: number; z: number } | null = null;
    let text = '';
    if (dim === Dim.Park && zone.mission) {
      const steps = zone.mission.steps;
      if (this.step < steps.length) {
        const s = steps[this.step];
        const d = Math.hypot(zone.x0 + s.x - p.x, zone.z0 + s.z - p.z);
        if (d < s.r) {
          this.step++;
          localStorage.setItem(MISSION_KEY, JSON.stringify(this.step));
          if (this.step >= steps.length) {
            this.ctx.inventory.add('coins', zone.mission.reward);
            this.ctx.say(`🏆 ¡${zone.mission.title} completada! +${zone.mission.reward} 🪙`);
          } else this.ctx.say(`✅ ${s.label}`);
        }
      }
      const stars = `⭐ ${this.collected.length}/${zone.stars.length}`;
      if (this.step < steps.length) {
        const s = steps[this.step];
        target = { x: zone.x0 + s.x, z: zone.z0 + s.z };
        text = `${stars} · 🧭 ${s.label}`;
      } else text = `${stars} · 🏆 ${zone.mission.title}`;
    } else if (dim === Dim.Home) {
      const door = zone.portals.find((q) => q.to === 2);
      if (door) {
        target = { x: zone.x0 + door.x + 2, z: zone.z0 + door.z };
        text = '🚲 Al parque por el carril rojo';
      }
    }
    if (target) {
      const dx = target.x - p.x, dz = target.z - p.z;
      const metres = Math.round(Math.hypot(dx, dz) * (dim === Dim.Home ? 5 : 2) / 10) * 10;
      const rel = Math.atan2(-dx, -dz) - this.ctx.player.yaw;
      text += ` · ${metres} m <span style="display:inline-block;transform:rotate(${(-rel).toFixed(2)}rad)">⬆️</span>`;
    }
    if (this.lastGuide !== text) {
      this.lastGuide = text;
      this.hud.innerHTML = text;
    }
    this.hud.hidden = !text;
  }
}
