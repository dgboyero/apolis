import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { SIZE_X, SIZE_Z } from '../world/World';

const cubeGeometry = new THREE.BoxGeometry(1, 1, 1);
const captureLocks = new WeakSet<GameContext>();
const protectedUntil = new WeakMap<GameContext, number>();

export function addCube(
  parent: THREE.Group,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(cubeGeometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, depth);
  parent.add(mesh);
  return mesh;
}

export function isCapturing(ctx: GameContext): boolean {
  return captureLocks.has(ctx);
}

export function movePlayerTo(ctx: GameContext, position: THREE.Vector3, onGround = false): void {
  const { player } = ctx;
  player.pos.copy(position);
  player.vel.set(0, 0, 0);
  player.landingSpeed = 0;
  player.onGround = onGround;
}

export function capturePlayer(ctx: GameContext): boolean {
  if (
    ctx.settings.difficulty === 'peaceful' ||
    isCapturing(ctx) ||
    performance.now() < (protectedUntil.get(ctx) ?? 0)
  ) return false;

  captureLocks.add(ctx);
  ctx.say('¡Te han atrapado! Te llevan a la aldea');

  const blackout = document.createElement('div');
  blackout.setAttribute('aria-hidden', 'true');
  Object.assign(blackout.style, {
    position: 'fixed',
    inset: '0',
    background: '#000',
    opacity: '0',
    pointerEvents: 'none',
    zIndex: '29',
  });
  document.body.appendChild(blackout);

  const fadeIn = blackout.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: 200,
    fill: 'forwards',
  });

  void fadeIn.finished.then(() => {
    const x = Math.floor(SIZE_X / 2);
    const z = Math.floor(SIZE_Z / 2);
    const destination = ctx.places.get('village') ??
      new THREE.Vector3(x + 0.5, ctx.world.surfaceHeight(x, z), z + 0.5);
    ctx.mount = null;
    movePlayerTo(ctx, destination);

    const lost = ctx.settings.difficulty === 'hard'
      ? Math.floor(ctx.inventory.count('coins') / 2)
      : 0;
    const coinsRemoved = lost > 0 && ctx.inventory.remove('coins', lost);

    return blackout.animate([{ opacity: 1 }, { opacity: 0 }], {
      delay: 1000,
      duration: 200,
      fill: 'both',
    }).finished.then(() => {
      if (coinsRemoved) ctx.say(lost === 1 ? 'Has perdido 1 moneda' : `Has perdido ${lost} monedas`);
    });
  }).catch(() => {
    // Si se cancela la animación se recuperan los controles.
  }).finally(() => {
    blackout.remove();
    protectedUntil.set(ctx, performance.now() + 2000);
    captureLocks.delete(ctx);
  });

  return true;
}

export function visibleHitDistance(
  ctx: GameContext,
  models: readonly THREE.Group[],
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  reach: number,
): { model: THREE.Group; distance: number } | null {
  if (direction.lengthSq() === 0) return null;

  const normalized = direction.clone().normalize();
  const raycaster = new THREE.Raycaster(origin, normalized, 0, reach);
  let nearest: { model: THREE.Group; distance: number } | null = null;
  let limit = reach;
  for (const model of models) {
    model.updateWorldMatrix(true, true);
    const hit = raycaster.intersectObject(model, true)[0];
    if (hit && hit.distance < limit) {
      nearest = { model, distance: hit.distance };
      limit = hit.distance;
    }
  }
  if (!nearest) return null;

  // Evita multiplicar cero por infinito en el recorrido de bloques.
  const gridDirection = new THREE.Vector3(
    normalized.x || Number.EPSILON,
    normalized.y || Number.EPSILON,
    normalized.z || Number.EPSILON,
  );
  const blockHit = ctx.world.raycast(origin, gridDirection, limit);
  if (!blockHit) return nearest;

  const min = new THREE.Vector3(...blockHit.hit);
  const bounds = new THREE.Box3(min, min.clone().addScalar(1));
  if (bounds.containsPoint(origin)) return null;
  const point = raycaster.ray.intersectBox(bounds, new THREE.Vector3());
  return point && origin.distanceTo(point) <= limit ? null : nearest;
}

// Multijugador: el anfitrión mueve los monstruos y animales de todos. Aquí se apunta dónde están
// los demás jugadores para que los monstruos los persigan y aparezcan también cerca de ellos.
const otherPlayers = new WeakMap<GameContext, () => readonly THREE.Vector3[]>();

export function setOtherPlayers(ctx: GameContext, list: () => readonly THREE.Vector3[]): void {
  otherPlayers.set(ctx, list);
}

// Todos los jugadores de la partida: el propio primero.
export function allPlayers(ctx: GameContext): readonly THREE.Vector3[] {
  const others = otherPlayers.get(ctx)?.() ?? [];
  return others.length ? [ctx.player.pos, ...others] : [ctx.player.pos];
}

export function nearestPlayer(ctx: GameContext, position: THREE.Vector3): THREE.Vector3 {
  let best = ctx.player.pos;
  let bestDistance = best.distanceToSquared(position);
  for (const other of otherPlayers.get(ctx)?.() ?? []) {
    const distance = other.distanceToSquared(position);
    if (distance < bestDistance) {
      best = other;
      bestDistance = distance;
    }
  }
  return best;
}

// Lo que gana un jugador al vencer a un monstruo: se da en su propio móvil.
export interface Prize {
  items: Array<[item: string, count: number]>;
  text?: string;
}

// Copia de un monstruo o animal que mueve el anfitrión: el invitado solo lo dibuja.
export interface SyncEntity {
  id: number;
  kind: number;
  x: number;
  y: number;
  z: number;
  rot: number;
  state: number;
}

// Acerca suavemente una copia al último dato recibido.
export function lerpAngle(from: number, to: number, weight: number): number {
  const delta = to - from;
  return from + Math.atan2(Math.sin(delta), Math.cos(delta)) * weight;
}
