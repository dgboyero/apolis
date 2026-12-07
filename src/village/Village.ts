import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { addContextButton } from '../ui/ContextActions';
import { Block } from '../world/blocks';
import { HEIGHT, SIZE_X, SIZE_Z, WATER_LEVEL, type World } from '../world/World';
import { NpcModel } from './NpcModel';

export type ShopId = 'armor' | 'tools' | 'food';

export interface VillageState {
  secretFound: boolean;
  lastSecretRewardDay: number;
  placement: VillagePlacement;
}

interface Shopkeeper {
  id: ShopId;
  label: string;
  model: NpcModel;
  pos: THREE.Vector3;
}

// Posición de la aldea: se decide una vez por mundo con placeVillage (centro del mapa, donde aparece el jugador).
export let VILLAGE_ORIGIN_X = Math.floor(SIZE_X / 2) - 8;
export let VILLAGE_ORIGIN_Z = Math.floor(SIZE_Z / 2) - 8;
export const VILLAGE_SIZE = 18;
export let VILLAGE_Y = WATER_LEVEL + 3;

let MARKER_X = VILLAGE_ORIGIN_X + 1;
let MARKER_Z = VILLAGE_ORIGIN_Z + 1;

// Sitio secreto a unos 40 bloques de la aldea.
let SECRET_X = VILLAGE_ORIGIN_X + 52;
let SECRET_Z = VILLAGE_ORIGIN_Z + 51;
let SECRET_Y = WATER_LEVEL + 1;

export interface VillagePlacement {
  x: number;
  z: number;
  y: number;
  secretY: number;
}

// Marca de la aldea: esquina de casa con 4 tablones y un tronco encima.
function villageYAt(world: World, ox: number, oz: number): number | null {
  const mx = ox + 1;
  const mz = oz + 1;
  for (let y = HEIGHT - 1; y >= 4; y--) {
    if (world.get(mx, y, mz) !== Block.Wood) continue;
    let ok = true;
    for (let k = 1; k <= 4; k++) if (world.get(mx, y - k, mz) !== Block.Planks) ok = false;
    // Segunda casa a 10 bloques: evita confundirla con una construcción del jugador.
    if (ok && world.get(mx + 10, y, mz) === Block.Wood && world.get(mx + 10, y - 1, mz) === Block.Planks) return y - 3;
  }
  return null;
}

// Bloques que pone el jugador: no se aplasta una zona que ya tenga construcciones.
const PLAYER_BLOCKS = new Set<Block>([Block.Planks, Block.Workbench, Block.Chest, Block.Farmland, Block.WetFarmland,
  Block.CropSeed, Block.CropSprout, Block.CropRipe, Block.Glass, Block.Torch, Block.Gold, Block.DungeonBrick]);

function areaIsFree(world: World, ox: number, oz: number): boolean {
  if (ox < 2 || oz < 2 || ox + VILLAGE_SIZE + 2 > SIZE_X || oz + VILLAGE_SIZE + 2 > SIZE_Z) return false;
  for (let x = ox - 2; x < ox + VILLAGE_SIZE + 2; x++) {
    for (let z = oz - 2; z < oz + VILLAGE_SIZE + 2; z++) {
      for (let y = 1; y < HEIGHT; y++) if (PLAYER_BLOCKS.has(world.get(x, y, z))) return false;
    }
  }
  return true;
}

// Altura del suelo sin contar árboles.
function groundHeight(world: World, x: number, z: number): number {
  let y = HEIGHT - 1;
  while (y > 0) {
    const b = world.get(x, y, z);
    if (b !== Block.Air && b !== Block.Leaves && b !== Block.Wood) break;
    y--;
  }
  return y + 1;
}

// Altura típica del terreno (mediana) para que la aldea no quede enterrada ni flotando.
function medianSurface(world: World, x0: number, z0: number, size: number): number {
  const heights: number[] = [];
  for (let x = x0; x < x0 + size; x += 2) {
    for (let z = z0; z < z0 + size; z += 2) {
      heights.push(groundHeight(world, x, z));
    }
  }
  heights.sort((a, b) => a - b);
  return heights[Math.floor(heights.length / 2)];
}

function applyPlacement(p: VillagePlacement): void {
  VILLAGE_ORIGIN_X = p.x;
  VILLAGE_ORIGIN_Z = p.z;
  VILLAGE_Y = p.y;
  MARKER_X = p.x + 1;
  MARKER_Z = p.z + 1;
  SECRET_X = Math.min(SIZE_X - 12, p.x + 52);
  SECRET_Z = Math.min(SIZE_Z - 10, p.z + 51);
  SECRET_Y = p.secretY;
}

// Decide dónde va la aldea antes de crearla: la guardada, la que ya hay en el mundo o una nueva junto al centro.
export function placeVillage(world: World, saved?: unknown): VillagePlacement {
  const s = saved as Partial<{ placement: VillagePlacement }> | undefined;
  const p = s?.placement;
  if (p && [p.x, p.z, p.y, p.secretY].every((n) => Number.isInteger(n))) {
    applyPlacement(p);
    return p;
  }
  const cx = Math.floor(SIZE_X / 2) - 8;
  const cz = Math.floor(SIZE_Z / 2) - 8;
  // Busca primero una aldea ya construida (partida de un amigo) y si no, un hueco libre cerca del centro.
  const candidates: Array<[number, number]> = [[cx, cz]];
  for (let r = 8; r <= 48; r += 8) {
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      candidates.push([Math.round(cx + Math.cos(ang) * r), Math.round(cz + Math.sin(ang) * r)]);
    }
  }
  for (const [x, z] of candidates) {
    const y = villageYAt(world, x, z);
    if (y !== null) {
      const placement = { x, z, y, secretY: WATER_LEVEL + 1 };
      applyPlacement(placement);
      placement.secretY = secretYFromWorld(world);
      applyPlacement(placement);
      return placement;
    }
  }
  const free = candidates.find(([x, z]) => areaIsFree(world, x, z)) ?? [cx, cz];
  const y = Math.max(WATER_LEVEL + 2, Math.min(HEIGHT - 14, medianSurface(world, free[0], free[1], VILLAGE_SIZE)));
  const placement = { x: free[0], z: free[1], y, secretY: WATER_LEVEL + 1 };
  applyPlacement(placement);
  placement.secretY = Math.max(WATER_LEVEL + 1, Math.min(HEIGHT - 12, medianSurface(world, SECRET_X - 3, SECRET_Z - 3, 10)));
  applyPlacement(placement);
  return placement;
}

// Altura del sitio secreto ya construido: fila del cofre.
function secretYFromWorld(world: World): number {
  for (let y = HEIGHT - 1; y > 0; y--) if (world.get(SECRET_X + 1, y, SECRET_Z) === Block.Chest) return y;
  return Math.max(WATER_LEVEL + 1, medianSurface(world, SECRET_X - 3, SECRET_Z - 3, 10));
}

// Construye la aldea, el sitio secreto y gestiona los tenderos con su botón de compra.
export class Village {
  private readonly shopkeepers: Shopkeeper[] = [];
  private readonly buyButton: HTMLButtonElement;
  private activeShop: ShopId | null = null;
  private secretFound = false;
  private lastSecretRewardDay = 0;
  private readonly secretPos = new THREE.Vector3(SECRET_X + 0.5, SECRET_Y, SECRET_Z + 0.5);
  private readonly placement: VillagePlacement;

  constructor(
    private readonly ctx: GameContext,
    private readonly onOpenShop: (id: ShopId) => void,
    saved?: unknown,
    build = true,
  ) {
    this.placement = placeVillage(ctx.world, saved);
    this.secretPos.set(SECRET_X + 0.5, SECRET_Y, SECRET_Z + 0.5);
    if (build) this.ensureBuilt();
    this.registerPlaces();
    this.spawnShopkeepers();
    this.buyButton = this.createBuyButton();
  }

  // Comprueba el bloque marcador para no duplicar la aldea al cargar una partida.
  ensureBuilt(): void {
    const world = this.ctx.world;
    if (world.get(MARKER_X, VILLAGE_Y, MARKER_Z) === Block.Planks) return;

    this.buildVillageTerrain();
    this.buildSkirt();
    this.buildRoads();
    this.buildHouse(VILLAGE_ORIGIN_X + 1, VILLAGE_ORIGIN_Z + 1, 'south');
    this.buildHouse(VILLAGE_ORIGIN_X + 11, VILLAGE_ORIGIN_Z + 1, 'south');
    this.buildHouse(VILLAGE_ORIGIN_X + 1, VILLAGE_ORIGIN_Z + 11, 'north');
    this.buildShopStall(VILLAGE_ORIGIN_X + 11, VILLAGE_ORIGIN_Z + 11);
    this.buildShopStall(VILLAGE_ORIGIN_X + 15, VILLAGE_ORIGIN_Z + 11);
    this.buildShopStall(VILLAGE_ORIGIN_X + 11, VILLAGE_ORIGIN_Z + 15);
    this.buildSecretCave();

    world.loadData(world.data);
  }

  update(_dt: number): void {
    const playerPos = this.ctx.player.pos;
    let closest: Shopkeeper | null = null;
    let closestDist = 2.5;

    for (const keeper of this.shopkeepers) {
      const dist = playerPos.distanceTo(keeper.pos);
      if (dist < 6) {
        keeper.model.group.rotation.y = Math.atan2(
          playerPos.x - keeper.pos.x,
          playerPos.z - keeper.pos.z,
        );
      }
      if (dist < closestDist) {
        closestDist = dist;
        closest = keeper;
      }
    }

    if (closest) {
      this.activeShop = closest.id;
      this.buyButton.textContent = `Comprar (${closest.label})`;
      this.buyButton.style.display = 'block';
    } else {
      this.activeShop = null;
      this.buyButton.style.display = 'none';
    }

    this.checkSecretDiscovery();
  }

  serialize(): VillageState {
    return {
      secretFound: this.secretFound,
      lastSecretRewardDay: this.lastSecretRewardDay,
      placement: this.placement,
    };
  }

  deserialize(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const data = raw as Partial<VillageState>;
    if (typeof data.secretFound === 'boolean') {
      this.secretFound = data.secretFound;
    }
    if (typeof data.lastSecretRewardDay === 'number' && Number.isFinite(data.lastSecretRewardDay)) {
      this.lastSecretRewardDay = Math.max(0, Math.floor(data.lastSecretRewardDay));
    }
  }

  private registerPlaces(): void {
    const ox = VILLAGE_ORIGIN_X;
    const oz = VILLAGE_ORIGIN_Z;
    this.ctx.places.set('village', new THREE.Vector3(ox + 8.5, VILLAGE_Y, oz + 8.5));
    this.ctx.places.set('shop_armor', new THREE.Vector3(ox + 12.5, VILLAGE_Y, oz + 10.5));
    this.ctx.places.set('shop_tools', new THREE.Vector3(ox + 16.5, VILLAGE_Y, oz + 10.5));
    this.ctx.places.set('shop_food', new THREE.Vector3(ox + 12.5, VILLAGE_Y, oz + 14.5));
    this.ctx.places.set('secret', this.secretPos.clone());
  }

  private buildVillageTerrain(): void {
    const world = this.ctx.world;
    const maxX = VILLAGE_ORIGIN_X + VILLAGE_SIZE;
    const maxZ = VILLAGE_ORIGIN_Z + VILLAGE_SIZE;

    for (let x = VILLAGE_ORIGIN_X; x < maxX; x++) {
      for (let z = VILLAGE_ORIGIN_Z; z < maxZ; z++) {
        for (let y = 0; y < VILLAGE_Y - 3; y++) world.set(x, y, z, Block.Stone, false);
        for (let y = VILLAGE_Y - 3; y < VILLAGE_Y - 1; y++) world.set(x, y, z, Block.Dirt, false);
        world.set(x, VILLAGE_Y - 1, z, Block.Grass, false);
        for (let y = VILLAGE_Y; y < HEIGHT; y++) world.set(x, y, z, Block.Air, false);
      }
    }
  }

  // Rampa suave alrededor de la explanada: la aldea no queda en un hoyo ni en un acantilado.
  private buildSkirt(): void {
    const world = this.ctx.world;
    const R = 6;
    const x0 = VILLAGE_ORIGIN_X;
    const z0 = VILLAGE_ORIGIN_Z;
    const x1 = x0 + VILLAGE_SIZE - 1;
    const z1 = z0 + VILLAGE_SIZE - 1;
    for (let x = x0 - R; x <= x1 + R; x++) {
      for (let z = z0 - R; z <= z1 + R; z++) {
        const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0;
        const dz = z < z0 ? z0 - z : z > z1 ? z - z1 : 0;
        const d = Math.max(dx, dz);
        if (d === 0 || !world.inBounds(x, 0, z)) continue;
        const natural = groundHeight(world, x, z);
        const t = Math.round(VILLAGE_Y + (natural - VILLAGE_Y) * (d / (R + 1)));
        if (Math.abs(natural - VILLAGE_Y) <= 1) continue;
        for (let y = 1; y < t - 1; y++) if (world.get(x, y, z) === Block.Air || world.get(x, y, z) === Block.Water) world.set(x, y, z, Block.Dirt, false);
        world.set(x, t - 1, z, t - 1 < WATER_LEVEL ? Block.Sand : Block.Grass, false);
        for (let y = t; y < HEIGHT; y++) world.set(x, y, z, y < WATER_LEVEL ? Block.Water : Block.Air, false);
      }
    }
  }

  private buildRoads(): void {
    const world = this.ctx.world;
    const ox = VILLAGE_ORIGIN_X;
    const oz = VILLAGE_ORIGIN_Z;

    // Calles principales de arena en forma de cruz.
    for (let i = 0; i < VILLAGE_SIZE; i++) {
      world.set(ox + i, VILLAGE_Y - 1, oz + 8, Block.Sand, false);
      world.set(ox + i, VILLAGE_Y - 1, oz + 9, Block.Sand, false);
      world.set(ox + 8, VILLAGE_Y - 1, oz + i, Block.Sand, false);
      world.set(ox + 9, VILLAGE_Y - 1, oz + i, Block.Sand, false);
    }

    // Accesos de arena a las casas y puestos de tienda.
    for (let dz = 6; dz <= 7; dz++) {
      world.set(ox + 3, VILLAGE_Y - 1, oz + dz, Block.Sand, false);
      world.set(ox + 13, VILLAGE_Y - 1, oz + dz, Block.Sand, false);
    }
    world.set(ox + 3, VILLAGE_Y - 1, oz + 10, Block.Sand, false);

    for (let dx = 10; dx <= 17; dx++) {
      world.set(ox + dx, VILLAGE_Y - 1, oz + 10, Block.Sand, false);
    }
    for (let dx = 10; dx <= 14; dx++) {
      world.set(ox + dx, VILLAGE_Y - 1, oz + 13, Block.Sand, false);
      world.set(ox + dx, VILLAGE_Y - 1, oz + 14, Block.Sand, false);
    }
  }

  private buildHouse(x0: number, z0: number, doorSide: 'north' | 'south'): void {
    const world = this.ctx.world;
    const w = 5;
    const d = 5;

    for (let dx = 0; dx < w; dx++) {
      for (let dz = 0; dz < d; dz++) {
        world.set(x0 + dx, VILLAGE_Y - 1, z0 + dz, Block.Planks, false);
        world.set(x0 + dx, VILLAGE_Y + 3, z0 + dz, Block.Wood, false);
        const edge = dx === 0 || dx === w - 1 || dz === 0 || dz === d - 1;
        for (let dy = 0; dy < 3; dy++) {
          world.set(x0 + dx, VILLAGE_Y + dy, z0 + dz, edge ? Block.Planks : Block.Air, false);
        }
      }
    }

    // Hueco de la puerta de dos bloques de altura.
    const doorZ = doorSide === 'south' ? z0 + d - 1 : z0;
    world.set(x0 + 2, VILLAGE_Y, doorZ, Block.Air, false);
    world.set(x0 + 2, VILLAGE_Y + 1, doorZ, Block.Air, false);
  }

  private buildShopStall(x0: number, z0: number): void {
    const world = this.ctx.world;

    // Mostrador de tablones, postes traseros y toldo de hojas.
    for (let dx = 0; dx < 3; dx++) {
      world.set(x0 + dx, VILLAGE_Y, z0, Block.Planks, false);
      world.set(x0 + dx, VILLAGE_Y + 1, z0, Block.Air, false);
      world.set(x0 + dx, VILLAGE_Y + 2, z0, Block.Air, false);
      world.set(x0 + dx, VILLAGE_Y, z0 + 1, Block.Air, false);
      world.set(x0 + dx, VILLAGE_Y + 1, z0 + 1, Block.Air, false);
      world.set(x0 + dx, VILLAGE_Y + 2, z0 + 1, Block.Air, false);
      world.set(x0 + dx, VILLAGE_Y + 3, z0, Block.Leaves, false);
      world.set(x0 + dx, VILLAGE_Y + 3, z0 + 1, Block.Leaves, false);
    }

    for (let dy = 0; dy < 3; dy++) {
      world.set(x0, VILLAGE_Y + dy, z0 + 1, Block.Wood, false);
      world.set(x0 + 2, VILLAGE_Y + dy, z0 + 1, Block.Wood, false);
    }
  }

  private buildSecretCave(): void {
    const world = this.ctx.world;

    // Colina de piedra y tierra con cámara interior oculta.
    for (let x = SECRET_X - 4; x <= SECRET_X + 4; x++) {
      for (let z = SECRET_Z - 3; z <= SECRET_Z + 4; z++) {
        for (let y = 0; y < SECRET_Y; y++) {
          world.set(x, y, z, Block.Stone, false);
        }
        for (let y = SECRET_Y; y <= SECRET_Y + 3; y++) {
          world.set(x, y, z, Block.Stone, false);
        }
        world.set(x, SECRET_Y + 4, z, Block.Dirt, false);
        world.set(x, SECRET_Y + 5, z, Block.Grass, false);
        for (let y = SECRET_Y + 6; y < HEIGHT; y++) {
          world.set(x, y, z, Block.Air, false);
        }
      }
    }

    // Espacio libre frente a la entrada para poder llegar caminando.
    for (let x = SECRET_X - 7; x <= SECRET_X - 5; x++) {
      for (let z = SECRET_Z - 1; z <= SECRET_Z + 1; z++) {
        for (let y = 0; y < SECRET_Y - 1; y++) world.set(x, y, z, Block.Dirt, false);
        world.set(x, SECRET_Y - 1, z, Block.Grass, false);
        for (let y = SECRET_Y; y < HEIGHT; y++) world.set(x, y, z, Block.Air, false);
      }
    }

    // Túnel de entrada excavado en la colina.
    for (let x = SECRET_X - 4; x <= SECRET_X - 2; x++) {
      world.set(x, SECRET_Y, SECRET_Z, Block.Air, false);
      world.set(x, SECRET_Y + 1, SECRET_Z, Block.Air, false);
    }

    // Cámara secreta con cofre en el fondo.
    for (let x = SECRET_X - 1; x <= SECRET_X + 2; x++) {
      for (let z = SECRET_Z - 1; z <= SECRET_Z + 2; z++) {
        for (let y = SECRET_Y; y <= SECRET_Y + 2; y++) {
          world.set(x, y, z, Block.Air, false);
        }
      }
    }

    // Entrada disimulada con bloques de hojas y cofre dentro.
    world.set(SECRET_X - 4, SECRET_Y, SECRET_Z, Block.Leaves, false);
    world.set(SECRET_X - 4, SECRET_Y + 1, SECRET_Z, Block.Leaves, false);
    world.set(SECRET_X + 1, SECRET_Y, SECRET_Z, Block.Chest, false);
  }

  private spawnShopkeepers(): void {
    const ox = VILLAGE_ORIGIN_X;
    const oz = VILLAGE_ORIGIN_Z;
    const defs: Array<{
      id: ShopId;
      name: string;
      label: string;
      shirt: number;
      pants: number;
      x: number;
      z: number;
    }> = [
      { id: 'armor', name: 'Bruno', label: 'Armaduras', shirt: 0x4a6fa5, pants: 0x2c3e50, x: ox + 12.5, z: oz + 11.6 },
      { id: 'tools', name: 'Clara', label: 'Herramientas', shirt: 0xe67e22, pants: 0x3b3b3b, x: ox + 16.5, z: oz + 11.6 },
      { id: 'food', name: 'Mateo', label: 'Comida', shirt: 0x2ecc71, pants: 0x5d4037, x: ox + 12.5, z: oz + 15.6 },
    ];

    for (const def of defs) {
      const model = new NpcModel({
        name: def.name,
        shirtColor: def.shirt,
        pantsColor: def.pants,
      });
      const pos = new THREE.Vector3(def.x, VILLAGE_Y, def.z);
      model.group.position.copy(pos);
      model.group.rotation.y = Math.PI;
      this.ctx.scene.add(model.group);
      this.shopkeepers.push({ id: def.id, label: def.label, model, pos });
    }
  }

  private createBuyButton(): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Comprar';
    btn.style.position = 'absolute';
    btn.style.left = '50%';
    btn.style.bottom = '92px';
    btn.style.transform = 'translateX(-50%)';
    btn.style.minWidth = '150px';
    btn.style.minHeight = '56px';
    btn.style.padding = '12px 24px';
    btn.style.borderRadius = '16px';
    btn.style.border = '3px solid #ffffff';
    btn.style.background = '#f0a500';
    btn.style.color = '#172234';
    btn.style.fontSize = '20px';
    btn.style.fontWeight = '700';
    btn.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.35)';
    btn.style.pointerEvents = 'auto';
    btn.style.display = 'none';
    btn.style.zIndex = '15';

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.activeShop) this.onOpenShop(this.activeShop);
    });

    addContextButton(this.ctx.hud, btn);
    return btn;
  }

  private checkSecretDiscovery(): void {
    const dist = this.ctx.player.pos.distanceTo(this.secretPos);
    if (dist > 2.5) return;

    const currentDay = this.ctx.dayNight.day;
    if (!this.secretFound) {
      this.secretFound = true;
      this.lastSecretRewardDay = currentDay;
      this.ctx.inventory.add('coins', 25);
      this.ctx.say('¡Has encontrado el sitio secreto!');
      return;
    }

    if (currentDay - this.lastSecretRewardDay >= 3) {
      this.lastSecretRewardDay = currentDay;
      this.ctx.inventory.add('coins', 10);
      this.ctx.say('¡Has encontrado 10 monedas en el sitio secreto!');
    }
  }
}
