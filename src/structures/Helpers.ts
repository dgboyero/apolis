import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import type { SpawnPoint } from './Structures';

type HelperRole = 'wizard' | 'knight' | 'explorer';

interface HelperGift {
  item: 'bread' | 'apple' | 'coins';
  count: number;
  label: string;
}

interface HelperEntity {
  role: HelperRole;
  name: string;
  root: THREE.Group;
  pos: THREE.Vector3;
  gift: HelperGift;
  gifted: boolean;
  phase: number;
}

const ROLE_ORDER: HelperRole[] = ['wizard', 'knight', 'explorer'];

const ROLE_NAMES: Record<HelperRole, string> = {
  wizard: 'Mago',
  knight: 'Caballero',
  explorer: 'Explorador',
};

const ROLE_GIFTS: Record<HelperRole, HelperGift> = {
  wizard: { item: 'apple', count: 1, label: 'una manzana' },
  knight: { item: 'bread', count: 1, label: 'un pan' },
  explorer: { item: 'coins', count: 3, label: '3 monedas' },
};

function cardinalDirection(dx: number, dz: number): string {
  const angle = Math.atan2(dx, -dz);
  const deg = ((angle * 180) / Math.PI + 360) % 360;
  if (deg < 22.5 || deg >= 337.5) return 'norte';
  if (deg < 67.5) return 'noreste';
  if (deg < 112.5) return 'este';
  if (deg < 157.5) return 'sureste';
  if (deg < 202.5) return 'sur';
  if (deg < 247.5) return 'suroeste';
  if (deg < 292.5) return 'oeste';
  return 'noroeste';
}

function addPart(
  parent: THREE.Group,
  geo: THREE.BoxGeometry,
  color: number,
  sx: number,
  sy: number,
  sz: number,
  x: number,
  y: number,
  z: number,
): void {
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

function buildHelperMesh(role: HelperRole, boxGeo: THREE.BoxGeometry): THREE.Group {
  const g = new THREE.Group();
  const skin = 0xf2cfa0;

  if (role === 'wizard') {
    // Mago bajito con túnica azul, barba blanca, sombrero picudo y bastón.
    addPart(g, boxGeo, 0x3b69b8, 0.52, 0.62, 0.36, 0, 0.31, 0);
    addPart(g, boxGeo, skin, 0.4, 0.38, 0.38, 0, 0.81, 0);
    addPart(g, boxGeo, 0xffffff, 0.3, 0.24, 0.14, 0, 0.68, 0.2);
    addPart(g, boxGeo, 0x26488a, 0.64, 0.08, 0.64, 0, 1.02, 0);
    addPart(g, boxGeo, 0x26488a, 0.38, 0.34, 0.38, 0, 1.22, 0);
    addPart(g, boxGeo, 0xf2c94c, 0.42, 0.06, 0.42, 0, 1.08, 0);
    addPart(g, boxGeo, 0x6b4226, 0.08, 1.1, 0.08, 0.34, 0.55, 0.12);
    addPart(g, boxGeo, 0x7ce8ff, 0.16, 0.16, 0.16, 0.34, 1.15, 0.12);
  } else if (role === 'knight') {
    // Caballero de armadura plateada, penacho rojo y escudo.
    addPart(g, boxGeo, 0x90a4ae, 0.2, 0.5, 0.22, -0.14, 0.25, 0);
    addPart(g, boxGeo, 0x90a4ae, 0.2, 0.5, 0.22, 0.14, 0.25, 0);
    addPart(g, boxGeo, 0xb0bec5, 0.56, 0.64, 0.36, 0, 0.82, 0);
    addPart(g, boxGeo, 0xb0bec5, 0.44, 0.44, 0.44, 0, 1.36, 0);
    addPart(g, boxGeo, 0x263238, 0.3, 0.08, 0.06, 0, 1.36, 0.22);
    addPart(g, boxGeo, 0xd94848, 0.12, 0.22, 0.46, 0, 1.66, 0);
    addPart(g, boxGeo, 0x2f6db5, 0.1, 0.56, 0.42, -0.36, 0.82, 0.14);
    addPart(g, boxGeo, 0xf2c94c, 0.12, 0.18, 0.18, -0.37, 0.82, 0.14);
  } else {
    // Explorador con túnica verde, mochila marrón y sombrero ancho.
    addPart(g, boxGeo, 0x6d4c41, 0.2, 0.5, 0.22, -0.14, 0.25, 0);
    addPart(g, boxGeo, 0x6d4c41, 0.2, 0.5, 0.22, 0.14, 0.25, 0);
    addPart(g, boxGeo, 0x4e8c4a, 0.52, 0.62, 0.34, 0, 0.81, 0);
    addPart(g, boxGeo, 0x8d5524, 0.42, 0.48, 0.22, 0, 0.84, -0.26);
    addPart(g, boxGeo, skin, 0.42, 0.42, 0.42, 0, 1.33, 0);
    addPart(g, boxGeo, 0xc9a36a, 0.68, 0.08, 0.68, 0, 1.56, 0);
    addPart(g, boxGeo, 0xb08952, 0.42, 0.22, 0.42, 0, 1.68, 0);
  }

  // Ojos sencillos en la cara cuando no lleva visor cerrado.
  if (role !== 'knight') {
    const eyeY = role === 'wizard' ? 0.85 : 1.36;
    const eyeZ = role === 'wizard' ? 0.2 : 0.22;
    addPart(g, boxGeo, 0x1b1b1b, 0.06, 0.06, 0.04, -0.09, eyeY, eyeZ);
    addPart(g, boxGeo, 0x1b1b1b, 0.06, 0.06, 0.04, 0.09, eyeY, eyeZ);
  }

  return g;
}

// Personajes amables que dan pistas útiles calculadas con ctx.places y un regalo único.
export class Helpers {
  readonly group = new THREE.Group();
  private helpers: HelperEntity[] = [];
  private bubble: HTMLDivElement;
  private activeHelper: HelperEntity | null = null;
  private elapsed = 0;

  constructor(
    private ctx: GameContext,
    points: SpawnPoint[],
  ) {
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const helperPoints = points.filter((p) => p.kind === 'helper');

    helperPoints.forEach((pt, idx) => {
      const role = ROLE_ORDER[idx % ROLE_ORDER.length];
      const root = buildHelperMesh(role, boxGeo);
      root.position.copy(pt.pos);
      this.group.add(root);

      this.helpers.push({
        role,
        name: ROLE_NAMES[role],
        root,
        pos: pt.pos.clone(),
        gift: ROLE_GIFTS[role],
        gifted: false,
        phase: idx * 1.4,
      });
    });

    this.ctx.scene.add(this.group);

    this.bubble = document.createElement('div');
    this.bubble.hidden = true;
    Object.assign(this.bubble.style, {
      position: 'absolute',
      top: '76px',
      left: '50%',
      transform: 'translateX(-50%)',
      maxWidth: 'min(88vw, 440px)',
      padding: '12px 16px',
      borderRadius: '16px',
      background: 'rgba(255, 255, 255, 0.94)',
      color: '#172234',
      fontSize: '16px',
      fontWeight: '700',
      textAlign: 'center',
      boxShadow: '0 4px 16px rgba(0, 0, 0, 0.35)',
      border: '3px solid #f0a500',
      pointerEvents: 'none',
    });
    this.ctx.hud.appendChild(this.bubble);
  }

  update(dt: number): void {
    this.elapsed += dt;
    const playerPos = this.ctx.player.pos;
    let nearest: HelperEntity | null = null;
    let nearestDistSq = 3.5 * 3.5;

    for (const h of this.helpers) {
      h.root.position.y = h.pos.y + Math.sin(this.elapsed * 2.2 + h.phase) * 0.04;

      const dx = playerPos.x - h.pos.x;
      const dy = playerPos.y - h.pos.y;
      const dz = playerPos.z - h.pos.z;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq < 8 * 8) {
        h.root.rotation.y = Math.atan2(dx, dz);
      }

      if (distSq < nearestDistSq) {
        nearestDistSq = distSq;
        nearest = h;
      }
    }

    if (nearest) {
      if (this.activeHelper !== nearest) {
        this.activeHelper = nearest;
        this.bubble.textContent = `${nearest.name}: «${this.buildHint(nearest)}»`;
        this.bubble.hidden = false;
        if (!nearest.gifted) {
          nearest.gifted = true;
          this.ctx.inventory.add(nearest.gift.item, nearest.gift.count);
          this.ctx.say(`${nearest.name} te regala ${nearest.gift.label}`);
        }
      }
    } else if (this.activeHelper) {
      const dx = playerPos.x - this.activeHelper.pos.x;
      const dz = playerPos.z - this.activeHelper.pos.z;
      if (dx * dx + dz * dz > 4.5 * 4.5) {
        this.activeHelper = null;
        this.bubble.hidden = true;
      }
    }
  }

  private buildHint(helper: HelperEntity): string {
    const candidates: Array<{ key: string; pos: THREE.Vector3; dist: number }> = [];
    this.ctx.places.forEach((pos, key) => {
      if (key === 'village') return;
      const dist = Math.hypot(pos.x - helper.pos.x, pos.z - helper.pos.z);
      candidates.push({ key, pos, dist });
    });

    if (candidates.length === 0) {
      return 'Explora lejos de la aldea para encontrar secretos';
    }

    candidates.sort((a, b) => a.dist - b.dist);
    const local = candidates[0];
    const far = candidates[Math.min(candidates.length - 1, 1)];

    if (local.dist < 22) {
      if (local.key.startsWith('maze')) {
        return 'El tesoro del laberinto está en el centro';
      }
      if (local.key.startsWith('dungeon')) {
        return 'Cuidado en los pasillos de esta mazmorra, al fondo hay un gran tesoro';
      }
      if (local.key === 'palace') {
        return 'Sube a la sala del trono y revisa las cuatro torres del palacio';
      }
    }

    const target = far ?? local;
    const dir = cardinalDirection(target.pos.x - helper.pos.x, target.pos.z - helper.pos.z);

    if (target.key.startsWith('dungeon')) {
      return `Hay una mazmorra bajo el árbol grande o tras las hojas hacia el ${dir}`;
    }
    if (target.key.startsWith('maze')) {
      return `El tesoro del laberinto está en el centro, busca los setos hacia el ${dir}`;
    }
    if (target.key === 'palace') {
      return `El gran palacio está sobre la colina del ${dir}`;
    }
    return `Hay un lugar secreto hacia el ${dir}`;
  }

  serialize(): number[] {
    const gifted: number[] = [];
    this.helpers.forEach((h, idx) => {
      if (h.gifted) gifted.push(idx);
    });
    return gifted;
  }

  deserialize(data: unknown): void {
    if (!Array.isArray(data)) return;
    const set = new Set<number>(data.map(Number));
    this.helpers.forEach((h, idx) => {
      h.gifted = set.has(idx);
    });
  }
}
