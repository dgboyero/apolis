import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { addContextButton } from '../ui/ContextActions';
import { Block } from '../world/blocks';
import { HEIGHT, SIZE_X, SIZE_Z, WATER_LEVEL } from '../world/World';
import { lerpAngle, type SyncEntity } from '../mobs/MobSupport';

export type AnimalKind = 'chicken' | 'cow' | 'pig' | 'sheep';
export type FarmProduct = 'egg' | 'milk' | 'truffle' | 'wool';
const KINDS: readonly AnimalKind[] = ['chicken', 'cow', 'pig', 'sheep'];
const PRODUCTS: Record<AnimalKind, FarmProduct> = { chicken: 'egg', cow: 'milk', pig: 'truffle', sheep: 'wool' };
const PICK_TEXT: Record<FarmProduct, string> = {
  egg: '¡Has recogido un huevo!', milk: '¡Has recogido leche!', truffle: '¡Una trufa! El cerdo la encontró', wool: '¡Has recogido lana!',
};
export const pickText = (item: string): string => PICK_TEXT[item as FarmProduct] ?? '¡Recogido!';
// Números de red: animales 0, 1, 4, 5 y productos 2, 3, 6, 7.
const ANIMAL_NET: Record<AnimalKind, number> = { chicken: 0, cow: 1, pig: 4, sheep: 5 };
const DROP_NET: Record<FarmProduct, number> = { egg: 2, milk: 3, truffle: 6, wool: 7 };
const isKind = (k: unknown): k is AnimalKind => KINDS.includes(k as AnimalKind);
const isProduct = (p: unknown): p is FarmProduct => typeof p === 'string' && p in PRODUCTS_SET;
const PRODUCTS_SET: Record<string, true> = { egg: true, milk: true, truffle: true, wool: true };

interface CorralOrigin {
  x: number;
  y: number;
  z: number;
}

interface AnimalEntity {
  id: number;
  kind: AnimalKind;
  mesh: THREE.Group;
  fedMark: THREE.Mesh;
  x: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  waitTimer: number;
  walkPhase: number;
  fed: boolean;
}

interface FloatingDrop {
  id: number;
  item: FarmProduct;
  mesh: THREE.Group;
  x: number;
  baseY: number;
  z: number;
  phase: number;
}

interface SerializedAnimals {
  origin: CorralOrigin;
  animals: Array<{ kind: AnimalKind; x: number; z: number; fed: boolean }>;
  drops: Array<{ item: FarmProduct; x: number; z: number }>;
  // Trigo guardado en el comedero (v0.8, opcional).
  feeder?: number;
}

const CORRAL_HALF = 5;
// El invitado esconde un huevo recogido mientras espera la respuesta del anfitrión.
const PICK_WAIT = 3;
const MAX_DROPS = 40;
const CUBE = new THREE.BoxGeometry(1, 1, 1);

const MAT_WHITE = new THREE.MeshLambertMaterial({ color: 0xf7f7f2 });
const MAT_CREAM = new THREE.MeshLambertMaterial({ color: 0xf6e6b4 });
const MAT_ORANGE = new THREE.MeshLambertMaterial({ color: 0xf39c12 });
const MAT_RED = new THREE.MeshLambertMaterial({ color: 0xd93838 });
const MAT_DARK = new THREE.MeshLambertMaterial({ color: 0x2b2b2b });
const MAT_BROWN = new THREE.MeshLambertMaterial({ color: 0x5c3d2e });
const MAT_PINK = new THREE.MeshLambertMaterial({ color: 0xf2b5c4 });
const MAT_BLUE = new THREE.MeshLambertMaterial({ color: 0x4ea8de });
const MAT_FED = new THREE.MeshLambertMaterial({ color: 0xffd54f });
const MAT_SNOUT = new THREE.MeshLambertMaterial({ color: 0xe48aa0 });
const MAT_WOOL = new THREE.MeshLambertMaterial({ color: 0xf4f1ea });
const MAT_FACE = new THREE.MeshLambertMaterial({ color: 0x3d3027 });
const MAT_TROUGH = new THREE.MeshLambertMaterial({ color: 0x8d5524 });
const MAT_HAY = new THREE.MeshLambertMaterial({ color: 0xf2c94c });

function addBox(
  parent: THREE.Group,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(CUBE, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  parent.add(mesh);
  return mesh;
}

function buildChickenMesh(): { mesh: THREE.Group; fedMark: THREE.Mesh } {
  const mesh = new THREE.Group();
  addBox(mesh, MAT_WHITE, 0, 0.36, 0, 0.42, 0.34, 0.5);
  addBox(mesh, MAT_WHITE, 0, 0.62, 0.2, 0.28, 0.26, 0.28);
  addBox(mesh, MAT_ORANGE, 0, 0.6, 0.39, 0.14, 0.08, 0.14);
  addBox(mesh, MAT_RED, 0, 0.79, 0.2, 0.08, 0.1, 0.16);
  addBox(mesh, MAT_DARK, -0.09, 0.66, 0.34, 0.05, 0.05, 0.03);
  addBox(mesh, MAT_DARK, 0.09, 0.66, 0.34, 0.05, 0.05, 0.03);
  addBox(mesh, MAT_ORANGE, -0.1, 0.12, 0, 0.07, 0.24, 0.07);
  addBox(mesh, MAT_ORANGE, 0.1, 0.12, 0, 0.07, 0.24, 0.07);
  const fedMark = addBox(mesh, MAT_FED, 0, 1.05, 0, 0.16, 0.16, 0.16);
  fedMark.visible = false;
  return { mesh, fedMark };
}

function buildCowMesh(): { mesh: THREE.Group; fedMark: THREE.Mesh } {
  const mesh = new THREE.Group();
  addBox(mesh, MAT_WHITE, 0, 0.78, 0, 0.74, 0.62, 1.15);
  addBox(mesh, MAT_BROWN, 0.2, 0.85, 0.15, 0.38, 0.32, 0.4);
  addBox(mesh, MAT_BROWN, -0.22, 0.72, -0.25, 0.34, 0.3, 0.42);
  addBox(mesh, MAT_WHITE, 0, 1.0, 0.72, 0.48, 0.46, 0.44);
  addBox(mesh, MAT_PINK, 0, 0.9, 0.96, 0.38, 0.2, 0.12);
  addBox(mesh, MAT_DARK, -0.14, 1.07, 0.95, 0.07, 0.07, 0.04);
  addBox(mesh, MAT_DARK, 0.14, 1.07, 0.95, 0.07, 0.07, 0.04);
  addBox(mesh, MAT_CREAM, -0.24, 1.26, 0.68, 0.08, 0.18, 0.08);
  addBox(mesh, MAT_CREAM, 0.24, 1.26, 0.68, 0.08, 0.18, 0.08);
  addBox(mesh, MAT_DARK, -0.24, 0.25, 0.38, 0.16, 0.5, 0.16);
  addBox(mesh, MAT_DARK, 0.24, 0.25, 0.38, 0.16, 0.5, 0.16);
  addBox(mesh, MAT_DARK, -0.24, 0.25, -0.38, 0.16, 0.5, 0.16);
  addBox(mesh, MAT_DARK, 0.24, 0.25, -0.38, 0.16, 0.5, 0.16);
  const fedMark = addBox(mesh, MAT_FED, 0, 1.55, 0, 0.2, 0.2, 0.2);
  fedMark.visible = false;
  return { mesh, fedMark };
}

function buildPigMesh(): { mesh: THREE.Group; fedMark: THREE.Mesh } {
  const mesh = new THREE.Group();
  addBox(mesh, MAT_PINK, 0, 0.5, 0, 0.62, 0.48, 0.95);
  addBox(mesh, MAT_PINK, 0, 0.62, 0.58, 0.46, 0.42, 0.36);
  addBox(mesh, MAT_SNOUT, 0, 0.56, 0.79, 0.24, 0.16, 0.08);
  addBox(mesh, MAT_DARK, -0.12, 0.72, 0.77, 0.06, 0.06, 0.03);
  addBox(mesh, MAT_DARK, 0.12, 0.72, 0.77, 0.06, 0.06, 0.03);
  addBox(mesh, MAT_SNOUT, -0.16, 0.88, 0.55, 0.1, 0.1, 0.06);
  addBox(mesh, MAT_SNOUT, 0.16, 0.88, 0.55, 0.1, 0.1, 0.06);
  for (const [lx, lz] of [[-0.2, 0.3], [0.2, 0.3], [-0.2, -0.3], [0.2, -0.3]]) addBox(mesh, MAT_SNOUT, lx, 0.14, lz, 0.14, 0.28, 0.14);
  const fedMark = addBox(mesh, MAT_FED, 0, 1.15, 0, 0.18, 0.18, 0.18);
  fedMark.visible = false;
  return { mesh, fedMark };
}

function buildSheepMesh(): { mesh: THREE.Group; fedMark: THREE.Mesh } {
  const mesh = new THREE.Group();
  addBox(mesh, MAT_WOOL, 0, 0.6, 0, 0.7, 0.56, 0.95);
  addBox(mesh, MAT_FACE, 0, 0.74, 0.58, 0.32, 0.34, 0.3);
  addBox(mesh, MAT_WOOL, 0, 0.94, 0.55, 0.36, 0.12, 0.3);
  addBox(mesh, MAT_DARK, -0.09, 0.78, 0.74, 0.06, 0.06, 0.03);
  addBox(mesh, MAT_DARK, 0.09, 0.78, 0.74, 0.06, 0.06, 0.03);
  for (const [lx, lz] of [[-0.2, 0.3], [0.2, 0.3], [-0.2, -0.3], [0.2, -0.3]]) addBox(mesh, MAT_FACE, lx, 0.16, lz, 0.13, 0.32, 0.13);
  const fedMark = addBox(mesh, MAT_FED, 0, 1.25, 0, 0.18, 0.18, 0.18);
  fedMark.visible = false;
  return { mesh, fedMark };
}

const BUILDERS: Record<AnimalKind, () => { mesh: THREE.Group; fedMark: THREE.Mesh }> = {
  chicken: buildChickenMesh, cow: buildCowMesh, pig: buildPigMesh, sheep: buildSheepMesh,
};

function buildDropMesh(item: FarmProduct): THREE.Group {
  const group = new THREE.Group();
  if (item === 'truffle') {
    addBox(group, MAT_BROWN, 0, 0, 0, 0.3, 0.24, 0.3);
    addBox(group, MAT_DARK, 0.06, 0.1, 0.04, 0.12, 0.08, 0.12);
    return group;
  }
  if (item === 'wool') {
    addBox(group, MAT_WOOL, 0, 0, 0, 0.34, 0.26, 0.34);
    addBox(group, MAT_WOOL, 0.08, 0.14, -0.04, 0.2, 0.16, 0.2);
    return group;
  }
  if (item === 'egg') {
    addBox(group, MAT_CREAM, 0, 0, 0, 0.26, 0.32, 0.26);
  } else {
    addBox(group, MAT_WHITE, 0, 0, 0, 0.26, 0.34, 0.26);
    addBox(group, MAT_BLUE, 0, 0.04, 0, 0.28, 0.12, 0.28);
    addBox(group, MAT_BLUE, 0, 0.22, 0, 0.14, 0.1, 0.14);
  }
  return group;
}

// Gestiona el corral, los animales de granja, su alimentación y los productos diarios.
export class Animals {
  readonly group = new THREE.Group();
  private origin: CorralOrigin;
  private animals: AnimalEntity[] = [];
  private drops: FloatingDrop[] = [];
  private readonly feedBtn: HTMLButtonElement;
  private nearbyUnfed: AnimalEntity | null = null;
  private elapsed = 0;
  private nextId = 1;
  // Comedero: trigo guardado que los animales comen solos cada mañana.
  private feeder = 0;
  private readonly feederMesh = new THREE.Group();
  private readonly hay: THREE.Mesh;
  private readonly feederBtn: HTMLButtonElement;
  // Invitado en partida de otro: los animales los mueve el anfitrión. Dar de comer y comprar se le piden a él.
  readonly replica: boolean;
  onRemoteFeed: ((id: number) => void) | null = null;
  onRemoteBuy: ((kind: AnimalKind) => void) | null = null;
  // El comedero lo llena cada uno en su partida (en la de un amigo no se ve el botón).
  onRemotePick: ((id: number) => void) | null = null;
  // Invitado: huevos ya pedidos al anfitrión, con el tiempo que queda para darlos por perdidos.
  private readonly picked = new Map<number, number>();

  // replicaOrigin: el invitado recibe el sitio del corral del anfitrión (ya está construido en su mundo).
  constructor(private readonly ctx: GameContext, replicaOrigin?: unknown) {
    ctx.scene.add(this.group);
    this.replica = replicaOrigin !== undefined;
    const origin = replicaOrigin as Partial<CorralOrigin> | null | undefined;
    this.origin = origin && Number.isInteger(origin.x) && Number.isInteger(origin.y) && Number.isInteger(origin.z)
      ? { x: origin.x!, y: origin.y!, z: origin.z! }
      : this.findCorralOrigin();
    if (!this.replica) this.buildCorral();
    this.registerPlace();

    if (!this.replica) {
      this.addAnimal('chicken');
      this.addAnimal('chicken');
      this.addAnimal('cow');
    }

    this.feedBtn = this.buildFeedButton();
    addContextButton(ctx.hud, this.feedBtn);
    // Comedero junto a la entrada del corral.
    addBox(this.feederMesh, MAT_TROUGH, 0, 0.2, 0, 0.5, 0.4, 1.6);
    this.hay = addBox(this.feederMesh, MAT_HAY, 0, 0.36, 0, 0.36, 0.14, 1.4);
    this.hay.visible = false;
    this.group.add(this.feederMesh);
    this.placeFeeder();
    this.feederBtn = document.createElement('button');
    this.feederBtn.type = 'button';
    this.feederBtn.style.cssText = this.feedBtn.style.cssText;
    this.feederBtn.id = 'btn-feeder';
    this.feederBtn.style.background = '#8d5524';
    this.feederBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.fillFeeder();
    });
    addContextButton(ctx.hud, this.feederBtn);
    ctx.inventory.onChange(() => this.consumeBoughtAnimals());
  }

  addAnimal(kind: AnimalKind, x?: number, z?: number, fed = false): void {
    const spot = x !== undefined && z !== undefined ? { x, z } : this.randomSpot();
    const visual = BUILDERS[kind]();
    visual.mesh.position.set(spot.x, this.origin.y, spot.z);
    visual.fedMark.visible = fed;
    this.group.add(visual.mesh);

    const target = this.randomSpot();
    this.animals.push({
      id: this.nextId++,
      kind,
      mesh: visual.mesh,
      fedMark: visual.fedMark,
      x: spot.x,
      z: spot.z,
      yaw: Math.random() * Math.PI * 2,
      targetX: target.x,
      targetZ: target.z,
      waitTimer: 1 + Math.random() * 2,
      walkPhase: Math.random() * Math.PI * 2,
      fed,
    });
  }

  // Cada mañana los animales dejan huevos o leche, el doble si comieron el día anterior.
  onNewDay(): void {
    // En partida de otro, los huevos y la leche los pone el anfitrión.
    if (this.replica) return;
    for (const animal of this.animals) {
      // Si no le diste de comer, come del comedero (si queda trigo).
      if (!animal.fed && this.feeder > 0) {
        this.feeder -= 1;
        animal.fed = true;
      }
      const amount = animal.fed ? 2 : 1;
      animal.fed = false;
      animal.fedMark.visible = false;

      const product: FarmProduct = PRODUCTS[animal.kind];
      for (let i = 0; i < amount; i++) {
        if (this.drops.length >= MAX_DROPS) break;
        const offsetX = (Math.random() - 0.5) * 1.4;
        const offsetZ = (Math.random() - 0.5) * 1.4;
        this.spawnDrop(product, this.clampX(animal.x + offsetX), this.clampZ(animal.z + offsetZ));
      }
    }
  }

  // Anfitrión: animales para mandar a los demás (state 1 si ha comido).
  syncList(): SyncEntity[] {
    const list: SyncEntity[] = this.animals.map((a) => ({
      id: a.id, kind: ANIMAL_NET[a.kind], x: a.x, y: this.origin.y, z: a.z, rot: a.yaw, state: a.fed ? 1 : 0,
    }));
    // También los huevos y la leche: así nadie recoge uno que ya no está.
    for (const d of this.drops) {
      list.push({ id: d.id, kind: DROP_NET[d.item], x: d.x, y: this.origin.y, z: d.z, rot: 0, state: 0 });
    }
    return list;
  }

  // Invitado: crea, mueve o quita copias según lo que manda el anfitrión.
  applySync(list: readonly SyncEntity[]): void {
    const seen = new Set<number>();
    const seenDrops = new Set<number>();
    for (const entry of list) {
      const dropItem = (Object.keys(DROP_NET) as FarmProduct[]).find((p) => DROP_NET[p] === entry.kind);
      if (dropItem) {
        const item: FarmProduct = dropItem;
        if (this.picked.has(entry.id)) continue;
        seenDrops.add(entry.id);
        const drop = this.drops.find((d) => d.id === entry.id);
        if (!drop || drop.item !== item) {
          if (drop) this.removeDrop(drop);
          this.spawnDrop(item, entry.x, entry.z, entry.id);
        }
        continue;
      }
      const kind: AnimalKind = KINDS.find((k) => ANIMAL_NET[k] === entry.kind) ?? 'chicken';
      seen.add(entry.id);
      let animal = this.animals.find((a) => a.id === entry.id);
      if (!animal || animal.kind !== kind) {
        if (animal) this.removeAnimal(animal);
        this.addAnimal(kind, entry.x, entry.z);
        animal = this.animals[this.animals.length - 1];
        animal.id = entry.id;
        animal.mesh.position.x = entry.x;
        animal.mesh.position.z = entry.z;
        animal.mesh.rotation.y = entry.rot;
      }
      animal.targetX = entry.x;
      animal.targetZ = entry.z;
      animal.yaw = entry.rot;
      animal.fed = entry.state === 1;
      animal.fedMark.visible = animal.fed;
    }
    for (const animal of this.animals.slice()) if (!seen.has(animal.id)) this.removeAnimal(animal);
    for (const drop of this.drops.slice()) if (!seenDrops.has(drop.id)) this.removeDrop(drop);
  }

  // Anfitrión: otro jugador ha recogido un huevo o leche. Devuelve qué era o null si ya no estaba.
  pickById(id: number): FarmProduct | null {
    const drop = this.drops.find((d) => d.id === id);
    if (!drop) return null;
    this.removeDrop(drop);
    return drop.item;
  }

  private removeDrop(drop: FloatingDrop): void {
    this.group.remove(drop.mesh);
    this.drops.splice(this.drops.indexOf(drop), 1);
  }

  // Anfitrión: otro jugador da de comer a un animal (el trigo ya lo ha gastado él).
  feedById(id: number): void {
    const animal = this.animals.find((a) => a.id === id);
    if (!animal || animal.fed) return;
    animal.fed = true;
    animal.fedMark.visible = true;
  }

  private removeAnimal(animal: AnimalEntity): void {
    this.group.remove(animal.mesh);
    this.animals.splice(this.animals.indexOf(animal), 1);
    if (this.nearbyUnfed === animal) this.nearbyUnfed = null;
  }

  private updateReplica(animal: AnimalEntity, dt: number): void {
    const weight = 1 - Math.exp(-10 * dt);
    const dx = animal.targetX - animal.x;
    const dz = animal.targetZ - animal.z;
    const moving = Math.hypot(dx, dz) > 0.02;
    animal.x += dx * weight;
    animal.z += dz * weight;
    if (moving) animal.walkPhase += dt * (animal.kind === 'chicken' ? 10 : 6);
    const bob = moving ? Math.abs(Math.sin(animal.walkPhase)) * 0.06 : 0;
    animal.mesh.position.set(animal.x, this.origin.y + bob, animal.z);
    animal.mesh.rotation.y = lerpAngle(animal.mesh.rotation.y, animal.yaw, weight);
    if (animal.fedMark.visible) animal.fedMark.rotation.y = this.elapsed * 2;
  }

  update(dt: number): void {
    this.elapsed += dt;
    const playerPos = this.ctx.player.pos;

    for (const animal of this.animals) {
      if (this.replica) {
        this.updateReplica(animal, dt);
        continue;
      }
      const speed = animal.kind === 'chicken' ? 1.5 : 1.0;
      if (animal.waitTimer > 0) {
        animal.waitTimer -= dt;
      } else {
        const dx = animal.targetX - animal.x;
        const dz = animal.targetZ - animal.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.25) {
          const next = this.randomSpot();
          animal.targetX = next.x;
          animal.targetZ = next.z;
          animal.waitTimer = 1.5 + Math.random() * 2.5;
        } else {
          const step = Math.min(dist, speed * dt);
          animal.x = this.clampX(animal.x + (dx / dist) * step);
          animal.z = this.clampZ(animal.z + (dz / dist) * step);
          animal.yaw = Math.atan2(dx, dz);
          animal.walkPhase += dt * (animal.kind === 'chicken' ? 10 : 6);
        }
      }

      const bob = animal.waitTimer > 0 ? 0 : Math.abs(Math.sin(animal.walkPhase)) * 0.06;
      animal.mesh.position.set(animal.x, this.origin.y + bob, animal.z);
      animal.mesh.rotation.y = animal.yaw;
      if (animal.fedMark.visible) animal.fedMark.rotation.y = this.elapsed * 2;
    }

    for (let i = this.drops.length - 1; i >= 0; i--) {
      const drop = this.drops[i];
      drop.mesh.position.y = drop.baseY + Math.sin(this.elapsed * 3 + drop.phase) * 0.12;
      drop.mesh.rotation.y = this.elapsed * 1.8 + drop.phase;

      const dx = playerPos.x - drop.x;
      const dy = playerPos.y + 0.8 - drop.baseY;
      const dz = playerPos.z - drop.z;
      if (dx * dx + dy * dy + dz * dz < 4) {
        this.group.remove(drop.mesh);
        this.drops.splice(i, 1);
        if (this.replica) {
          // Se pide al anfitrión: si nadie lo cogió antes, te lo manda a tu mochila.
          this.picked.set(drop.id, PICK_WAIT);
          this.onRemotePick?.(drop.id);
        } else {
          this.ctx.inventory.add(drop.item, 1);
          this.ctx.say(PICK_TEXT[drop.item]);
        }
      }
    }
    for (const [id, left] of this.picked) {
      if (left - dt <= 0) this.picked.delete(id);
      else this.picked.set(id, left - dt);
    }

    this.updateFeedButton();
    this.hay.visible = this.feeder > 0;
    const fp = this.feederMesh.position;
    const near = (playerPos.x - fp.x) ** 2 + (playerPos.z - fp.z) ** 2 < 2.6 * 2.6 && Math.abs(playerPos.y - fp.y) < 2.5;
    this.feederBtn.style.display = near && !this.replica ? 'block' : 'none';
    if (near) this.feederBtn.textContent = `🌾 Llenar comedero (${this.feeder}/10)`;
  }

  serialize(): SerializedAnimals {
    return {
      origin: { ...this.origin },
      animals: this.animals.map((a) => ({ kind: a.kind, x: a.x, z: a.z, fed: a.fed })),
      drops: this.drops.map((d) => ({ item: d.item, x: d.x, z: d.z })),
      feeder: this.feeder,
    };
  }

  deserialize(data: unknown): void {
    if (!data || typeof data !== 'object') return;
    const raw = data as Partial<SerializedAnimals>;

    this.clearEntities();

    if (
      raw.origin &&
      Number.isInteger(raw.origin.x) &&
      Number.isInteger(raw.origin.y) &&
      Number.isInteger(raw.origin.z)
    ) {
      this.origin = { x: raw.origin.x, y: raw.origin.y, z: raw.origin.z };
      this.registerPlace();
      this.placeFeeder();
    }

    if (Array.isArray(raw.animals)) {
      for (const a of raw.animals) {
        if (isKind(a.kind) && Number.isFinite(a.x) && Number.isFinite(a.z)) {
          this.addAnimal(a.kind, this.clampX(a.x), this.clampZ(a.z), Boolean(a.fed));
        }
      }
    }

    if (Array.isArray(raw.drops)) {
      for (const d of raw.drops) {
        if (isProduct(d.item) && Number.isFinite(d.x) && Number.isFinite(d.z)) {
          this.spawnDrop(d.item, this.clampX(d.x), this.clampZ(d.z));
        }
      }
    }
    if (typeof raw.feeder === 'number' && Number.isFinite(raw.feeder)) this.feeder = Math.max(0, Math.min(10, Math.floor(raw.feeder)));
  }

  private placeFeeder(): void {
    this.feederMesh.position.set(this.origin.x - CORRAL_HALF + 1.5, this.origin.y, this.origin.z + 3.2);
  }

  // Llena el comedero con el trigo que tengas (hasta 10).
  private fillFeeder(): void {
    const inv = this.ctx.inventory;
    const room = 10 - this.feeder;
    if (room <= 0) {
      this.ctx.say('El comedero ya está lleno');
      return;
    }
    const n = inv.creative ? room : Math.min(room, inv.count('crop'));
    if (n <= 0) {
      this.ctx.say('Necesitas trigo 🌾 para el comedero');
      return;
    }
    if (!inv.creative) inv.remove('crop', n);
    this.feeder += n;
    this.ctx.say(`Comedero con ${this.feeder} de trigo. Los animales comerán solos`);
  }

  private clearEntities(): void {
    for (const a of this.animals) this.group.remove(a.mesh);
    for (const d of this.drops) this.group.remove(d.mesh);
    this.animals = [];
    this.drops = [];
    this.nearbyUnfed = null;
  }

  private findCorralOrigin(): CorralOrigin {
    const village = this.ctx.places.get('village');
    const baseX = village ? Math.floor(village.x) : Math.floor(SIZE_X / 2);
    const baseZ = village ? Math.floor(village.z) : Math.floor(SIZE_Z / 2);
    const cx = Math.max(12, Math.min(SIZE_X - 13, baseX + 14));
    const cz = Math.max(12, Math.min(SIZE_Z - 13, baseZ + 6));
    const surface = this.ctx.world.surfaceHeight(cx, cz);
    const cy = Math.max(WATER_LEVEL + 2, Math.min(HEIGHT - 8, surface));
    return { x: cx, y: cy, z: cz };
  }

  private registerPlace(): void {
    this.ctx.places.set('farm_corral', new THREE.Vector3(this.origin.x + 0.5, this.origin.y, this.origin.z + 0.5));
  }

  // Construye el suelo llano, la valla de madera con entrada y la caseta del corral.
  private buildCorral(): void {
    const world = this.ctx.world;
    const { x: cx, y: cy, z: cz } = this.origin;
    const minX = cx - CORRAL_HALF;
    const maxX = cx + CORRAL_HALF;
    const minZ = cz - CORRAL_HALF;
    const maxZ = cz + CORRAL_HALF;

    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let y = Math.max(1, cy - 4); y < cy - 1; y++) {
          if (!world.isSolid(x, y, z)) world.set(x, y, z, Block.Dirt, true, 'system');
        }
        world.set(x, cy - 1, z, Block.Grass, true, 'system');
        for (let y = cy; y <= cy + 5; y++) {
          if (world.inBounds(x, y, z)) world.set(x, y, z, Block.Air, true, 'system');
        }
      }
    }

    for (let x = minX; x <= maxX; x++) {
      world.set(x, cy, minZ, Block.Wood, true, 'system');
      world.set(x, cy, maxZ, Block.Wood, true, 'system');
    }
    for (let z = minZ; z <= maxZ; z++) {
      world.set(maxX, cy, z, Block.Wood, true, 'system');
      if (z !== cz && z !== cz + 1) world.set(minX, cy, z, Block.Wood, true, 'system');
    }

    const shedMinX = maxX - 3;
    const shedMaxZ = minZ + 3;
    for (let x = shedMinX; x <= maxX; x++) {
      for (let z = minZ; z <= shedMaxZ; z++) {
        world.set(x, cy + 3, z, Block.Planks, true, 'system');
        const isWall = x === maxX || z === minZ || (x === shedMinX && z === shedMaxZ);
        if (isWall) {
          for (let y = cy; y <= cy + 2; y++) {
            const mat = (x === shedMinX || x === maxX) && (z === minZ || z === shedMaxZ) ? Block.Wood : Block.Planks;
            world.set(x, y, z, mat, true, 'system');
          }
        }
      }
    }
  }

  private spawnDrop(item: FarmProduct, x: number, z: number, id = this.nextId++): void {
    const mesh = buildDropMesh(item);
    const baseY = this.origin.y + 0.45;
    mesh.position.set(x, baseY, z);
    this.group.add(mesh);
    this.drops.push({ id, item, mesh, x, baseY, z, phase: Math.random() * Math.PI * 2 });
  }

  private randomSpot(): { x: number; z: number } {
    const minX = this.origin.x - CORRAL_HALF + 1.3;
    const maxX = this.origin.x + CORRAL_HALF - 0.8;
    const minZ = this.origin.z - CORRAL_HALF + 1.3;
    const maxZ = this.origin.z + CORRAL_HALF - 0.8;

    for (let tries = 0; tries < 8; tries++) {
      const x = minX + Math.random() * (maxX - minX);
      const z = minZ + Math.random() * (maxZ - minZ);
      const inShed = x > this.origin.x + CORRAL_HALF - 3.3 && z < this.origin.z - CORRAL_HALF + 3.4;
      if (!inShed) return { x, z };
    }
    return { x: this.origin.x + 0.5, z: this.origin.z + 1.5 };
  }

  private clampX(x: number): number {
    return Math.max(this.origin.x - CORRAL_HALF + 1.2, Math.min(this.origin.x + CORRAL_HALF - 0.7, x));
  }

  private clampZ(z: number): number {
    return Math.max(this.origin.z - CORRAL_HALF + 1.2, Math.min(this.origin.z + CORRAL_HALF - 0.7, z));
  }

  private consumeBoughtAnimals(): void {
    const inv = this.ctx.inventory;
    if (inv.creative) return;

    while (inv.count('chicken') > 0 && inv.remove('chicken', 1)) {
      if (this.replica) this.onRemoteBuy?.('chicken');
      else this.addAnimal('chicken');
      this.ctx.say('¡Nueva gallina en el corral!');
    }
    while (inv.count('cow') > 0 && inv.remove('cow', 1)) {
      if (this.replica) this.onRemoteBuy?.('cow');
      else this.addAnimal('cow');
      this.ctx.say('¡Nueva vaca en el corral!');
    }
    while (inv.count('pig') > 0 && inv.remove('pig', 1)) {
      if (this.replica) this.onRemoteBuy?.('pig');
      else this.addAnimal('pig');
      this.ctx.say('¡Nuevo cerdo en el corral! Buscará trufas');
    }
    while (inv.count('sheep') > 0 && inv.remove('sheep', 1)) {
      if (this.replica) this.onRemoteBuy?.('sheep');
      else this.addAnimal('sheep');
      this.ctx.say('¡Nueva oveja en el corral!');
    }
  }

  private buildFeedButton(): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '🌾 Dar de comer';
    Object.assign(btn.style, {
      position: 'absolute',
      bottom: '92px',
      left: '50%',
      transform: 'translateX(-50%)',
      display: 'none',
      minWidth: '176px',
      minHeight: '56px',
      padding: '0 18px',
      borderRadius: '14px',
      border: '2px solid #fff',
      background: '#2e7d32',
      color: '#fff',
      fontSize: '18px',
      fontWeight: '700',
      pointerEvents: 'auto',
      cursor: 'pointer',
      zIndex: '12',
    });

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.feedNearby();
    });

    return btn;
  }

  private updateFeedButton(): void {
    const pos = this.ctx.player.pos;
    let closest: AnimalEntity | null = null;
    let bestDistSq = 3.2 * 3.2;

    for (const animal of this.animals) {
      if (animal.fed) continue;
      const dx = pos.x - animal.x;
      const dy = pos.y - this.origin.y;
      const dz = pos.z - animal.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        closest = animal;
      }
    }

    this.nearbyUnfed = closest;
    this.feedBtn.style.display = closest ? 'block' : 'none';
    if (closest) {
      const hasCrop = this.ctx.inventory.creative || this.ctx.inventory.count('crop') > 0;
      this.feedBtn.style.opacity = hasCrop ? '1' : '0.65';
    }
  }

  private feedNearby(): void {
    const target = this.nearbyUnfed;
    if (!target || target.fed) return;
    if (!this.ctx.inventory.creative && !this.ctx.inventory.remove('crop', 1)) {
      this.ctx.say('Necesitas trigo para dar de comer');
      return;
    }

    target.fed = true;
    target.fedMark.visible = true;
    if (this.replica) this.onRemoteFeed?.(target.id);
    this.ctx.say('¡Qué rico! Mañana dará el doble');
    this.updateFeedButton();
  }
}
