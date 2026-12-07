import * as THREE from 'three';
import { takeFromInventory } from '../economy/Items';
import type { GameContext } from '../game/GameContext';
import { addContextButton } from '../ui/ContextActions';
import { Block, BLOCKS } from '../world/blocks';
import { WORLD_HEIGHT } from '../world/gen/ChunkGen';
import {
  PORTAL, PORTAL_DIMS, forPortal, portalCenter, portalDim,
  type Point, type PortalAxis, type PortalDim, type PortalFrame,
} from './PortalShape';

const AXES: readonly PortalAxis[] = ['x', 'z'];
const ACTIVATE_DISTANCE = 4;
const SCAN_RADIUS = 12;
const SCAN_HEIGHT = 8;

type Interior = { type: 'empty' } | { type: 'token' | 'active'; dim: PortalDim } | { type: 'occupied' };

export interface PortalContact extends Point {
  dim: PortalDim;
}

function frameId(f: PortalFrame): string {
  return `${f.x},${f.y},${f.z},${f.axis}`;
}

export class Portals {
  private readonly button = document.createElement('button');
  private readonly picker = document.createElement('div');
  private readonly geometry = new THREE.PlaneGeometry(2, 3);
  private readonly materials = new Map<PortalDim, THREE.MeshBasicMaterial>();
  private readonly glows = new Map<string, THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>();
  private readonly group = new THREE.Group();
  private candidate: PortalFrame | null = null;
  private chosenFrame: PortalFrame | null = null;
  private scanIn = 0;
  private glowTime = 0;

  constructor(private readonly ctx: GameContext) {
    this.button.type = 'button';
    this.button.textContent = 'Activar portal';
    this.button.hidden = true;
    Object.assign(this.button.style, {
      minHeight: '56px', minWidth: '156px', padding: '0 16px', touchAction: 'manipulation',
    });
    this.button.addEventListener('pointerdown', (event) => event.stopPropagation());
    this.button.addEventListener('click', () => this.activate());
    addContextButton(ctx.hud, this.button);
    this.group.name = 'Portales';
    ctx.scene.add(this.group);

    this.picker.hidden = true;
    this.picker.setAttribute('role', 'dialog');
    this.picker.setAttribute('aria-label', 'Elige una llave');
    this.picker.style.cssText = 'position:fixed;inset:0;z-index:42;background:#0009;pointer-events:auto';
    this.picker.addEventListener('pointerdown', (event) => event.stopPropagation());
    ctx.hud.append(this.picker);
  }

  get isChoosing(): boolean {
    return this.chosenFrame !== null;
  }

  update(dt: number, visible: boolean, enabled: boolean): void {
    this.group.visible = visible;
    this.button.hidden = !enabled || !this.candidate || this.isChoosing;
    if (!enabled) this.closePicker();
    if (!visible) {
      this.scanIn = 0;
      return;
    }

    this.glowTime = (this.glowTime + dt * 3.8) % (2 * Math.PI);
    const opacity = 0.19 + 0.08 * Math.sin(this.glowTime);
    for (const material of this.materials.values()) material.opacity = opacity;

    this.scanIn -= dt;
    if (this.scanIn <= 0) {
      this.scanIn = 0.3;
      this.scan(enabled);
    }
  }

  invalidate(): void {
    this.candidate = null;
    this.closePicker();
    this.button.hidden = true;
    this.scanIn = 0;
    for (const mesh of this.glows.values()) this.group.remove(mesh);
    this.glows.clear();
  }

  contact(): PortalContact | null {
    const { player, world } = this.ctx;
    const p = player.pos;
    const x0 = Math.floor(p.x - 0.5);
    const x1 = Math.floor(p.x + 0.5);
    const z0 = Math.floor(p.z - 0.5);
    const z1 = Math.floor(p.z + 0.5);
    const y0 = Math.max(0, Math.floor(p.y));
    const y1 = Math.min(WORLD_HEIGHT - 1, Math.floor(p.y + 2));
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const dim = portalDim(world.get(x, y, z));
          if (dim !== undefined && player.overlapsBlock(x, y, z)) return { x, y, z, dim };
        }
      }
    }
    return null;
  }

  frameFor(contact: PortalContact): PortalFrame | null {
    for (const axis of AXES) {
      for (let v = 1; v <= 3; v++) {
        for (let u = 1; u <= 2; u++) {
          const frame: PortalFrame = {
            x: contact.x - (axis === 'x' ? u : 0), y: contact.y - v,
            z: contact.z - (axis === 'z' ? u : 0), axis,
          };
          if (!this.hasRim(frame)) continue;
          const interior = this.interior(frame);
          if (interior.type === 'active' && interior.dim === contact.dim) return frame;
        }
      }
    }
    return null;
  }

  private hasRim(frame: PortalFrame): boolean {
    let intact = true;
    forPortal(frame, true, (x, y, z) => {
      if (intact && this.ctx.world.get(x, y, z) !== Block.PortalFrame) intact = false;
    });
    return intact;
  }

  private interior(frame: PortalFrame): Interior {
    const first = this.ctx.world.get(
      frame.x + (frame.axis === 'x' ? 1 : 0), frame.y + 1, frame.z + (frame.axis === 'z' ? 1 : 0),
    );
    const active = portalDim(first);
    let count = 0;
    let token: PortalDim | undefined;
    let uniform = true;
    forPortal(frame, false, (x, y, z) => {
      const block = this.ctx.world.get(x, y, z);
      if (block !== first) uniform = false;
      if (block === Block.Air) return;
      count++;
      token = PORTAL_DIMS.find((dim) => PORTAL[dim].token === block);
    });
    if (active !== undefined && uniform) return { type: 'active', dim: active };
    if (token !== undefined && count === 1) return { type: 'token', dim: token };
    return count === 0 ? { type: 'empty' } : { type: 'occupied' };
  }

  private distance(frame: PortalFrame): number {
    const center = portalCenter(frame);
    const p = this.ctx.player.pos;
    return (center.x - p.x) ** 2 + (center.y - p.y - 0.9) ** 2 + (center.z - p.z) ** 2;
  }

  private scan(enabled: boolean): void {
    const p = this.ctx.player.pos;
    const px = Math.floor(p.x);
    const pz = Math.floor(p.z);
    const py = Math.floor(p.y);
    const world = this.ctx.world;
    const seen = new Set<string>();
    let nearest = ACTIVATE_DISTANCE ** 2;
    this.candidate = null;
    for (let y = Math.max(0, py - SCAN_HEIGHT); y <= Math.min(WORLD_HEIGHT - 5, py + SCAN_HEIGHT); y++) {
      for (let z = pz - SCAN_RADIUS; z <= pz + SCAN_RADIUS; z++) {
        for (let x = px - SCAN_RADIUS; x <= px + SCAN_RADIUS; x++) {
          if (world.get(x, y, z) !== Block.PortalFrame) continue;
          for (const axis of AXES) {
            if (world.get(x + (axis === 'x' ? 3 : 0), y + 4, z + (axis === 'z' ? 3 : 0)) !== Block.PortalFrame) continue;
            const frame = { x, y, z, axis };
            if (!this.hasRim(frame)) continue;
            const interior = this.interior(frame);
            if (interior.type === 'active') {
              const id = frameId(frame);
              seen.add(id);
              this.showGlow(id, frame, interior.dim);
            } else if (enabled) {
              const dist = this.distance(frame);
              if (dist >= nearest) continue;
              nearest = dist;
              this.candidate = frame;
            }
          }
        }
      }
    }

    for (const [id, mesh] of this.glows) {
      if (seen.has(id)) continue;
      this.group.remove(mesh);
      this.glows.delete(id);
    }
    if (this.chosenFrame && (!this.hasRim(this.chosenFrame) || this.distance(this.chosenFrame) > ACTIVATE_DISTANCE ** 2)) {
      this.closePicker();
    }
    this.button.hidden = !enabled || !this.candidate || this.isChoosing;
  }

  private showGlow(id: string, frame: PortalFrame, dim: PortalDim): void {
    let material = this.materials.get(dim);
    if (!material) {
      material = new THREE.MeshBasicMaterial({
        color: BLOCKS[PORTAL[dim].block].color, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        transparent: true, depthWrite: false, opacity: 0.22, toneMapped: false,
      });
      this.materials.set(dim, material);
    }
    const mesh = this.glows.get(id);
    if (mesh) {
      mesh.material = material;
      return;
    }
    const glow = new THREE.Mesh(this.geometry, material);
    const p = portalCenter(frame);
    glow.position.set(p.x, p.y, p.z);
    if (frame.axis === 'z') glow.rotation.y = Math.PI / 2;
    glow.renderOrder = 2;
    this.group.add(glow);
    this.glows.set(id, glow);
  }

  private activate(): void {
    const frame = this.candidate;
    if (this.button.hidden || !frame || !this.hasRim(frame) || this.distance(frame) > ACTIVATE_DISTANCE ** 2) return;
    const interior = this.interior(frame);
    if (interior.type === 'active') return;
    if (interior.type === 'occupied') {
      this.ctx.say('Deja el hueco libre o pon un solo bloque clave');
      return;
    }
    if (interior.type === 'token') {
      this.fill(frame, interior.dim);
      return;
    }
    const keys = PORTAL_DIMS.filter((dim) => this.ctx.inventory.count(PORTAL[dim].key) > 0);
    if (keys.length === 0) this.ctx.say('Necesitas una llave o un bloque clave');
    else if (keys.length === 1) this.fill(frame, keys[0]);
    else this.choose(frame, keys);
  }

  private choose(frame: PortalFrame, keys: readonly PortalDim[]): void {
    this.chosenFrame = frame;
    const panel = document.createElement('div');
    panel.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:min(460px,90vw);padding:16px;box-sizing:border-box;border-radius:16px;background:#28213d;color:white;text-align:center';
    const title = document.createElement('h2');
    title.textContent = 'Elige una llave';
    title.style.margin = '0 0 12px';
    const controls = document.createElement('div');
    controls.style.cssText = 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px';
    const button = (text: string, action: () => void): HTMLButtonElement => {
      const el = document.createElement('button');
      el.type = 'button';
      el.textContent = text;
      el.style.cssText = 'min-width:56px;min-height:56px;touch-action:manipulation';
      el.addEventListener('click', action);
      return el;
    };
    for (const dim of keys) controls.append(button(PORTAL[dim].short, () => this.fill(frame, dim)));
    const close = button('Cerrar', () => { this.closePicker(); this.button.focus(); });
    controls.append(close);
    panel.append(title, controls);
    this.picker.replaceChildren(panel);
    this.picker.hidden = false;
    this.button.hidden = true;
    controls.querySelector('button')?.focus();
  }

  private closePicker(): void {
    if (!this.chosenFrame) return;
    this.chosenFrame = null;
    this.picker.hidden = true;
    this.picker.replaceChildren();
    const candidate = this.candidate;
    this.button.hidden = !candidate || this.distance(candidate) > ACTIVATE_DISTANCE ** 2;
  }

  private fill(frame: PortalFrame, dim: PortalDim): void {
    this.closePicker();
    if (this.distance(frame) > ACTIVATE_DISTANCE ** 2 || !this.hasRim(frame)) return;
    const interior = this.interior(frame);
    if (interior.type === 'empty') {
      const key = PORTAL[dim].key;
      const count = this.ctx.inventory.count(key);
      if (count === 0) return;
      takeFromInventory(this.ctx.inventory, key, 1);
      if (this.ctx.inventory.count(key) >= count) return;
    } else if (interior.type !== 'token' || interior.dim !== dim) return;

    forPortal(frame, false, (x, y, z) => this.ctx.world.set(x, y, z, PORTAL[dim].block));
    this.candidate = null;
    this.button.hidden = true;
    this.scanIn = 0;
    this.ctx.say('Portal abierto');
  }
}
