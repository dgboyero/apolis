import { debugHook } from '../game/debugHook';

type Pickaxe = 'none' | 'wood' | 'stone' | 'iron';
type Outcome = 'exit' | 'fainted';
type Mineral = 'coal' | 'copper' | 'iron' | 'gold' | 'lapis' | 'red_gem' | 'diamond' | 'geode';
type Tile = 'wall' | 'ground' | 'water' | 'rock' | 'stairs' | 'lift';
type CreatureKind = 'jelly' | 'bat' | 'crab';
type Point = { x: number; y: number };

interface Rock {
  health: number;
  mineral: Mineral | undefined;
  hidesStairs: boolean;
}

interface Creature extends Point {
  kind: CreatureKind;
  health: number;
  color: string;
  next: number;
  phase: number;
  flash: number;
  rest: number;
}

interface Floor {
  tiles: Tile[];
  rocks: Map<number, Rock>;
  creatures: Creature[];
  chest: number | undefined;
  stairs: number;
}

const WIDTH = 24;
const HEIGHT = 16;
const TILE = 16;
const SPAWN = WIDTH * 2 + 2;
const BELT = 100;
const LIFT_STORAGE = 'apolis.mines.elevator.v1';
const STEPS = [-WIDTH, 1, WIDTH, -1] as const;
const EAST: Point = { x: 1, y: 0 };
const SOUTH: Point = { x: 0, y: 1 };
const WEST: Point = { x: -1, y: 0 };
const NORTH: Point = { x: 0, y: -1 };

// Golpes por roca: pocos, que un niño de 9 años no se aburra (antes 4, 4, 3 y 2).
const ROCK_HEALTH: Record<Pickaxe, number> = {
  none: 3, wood: 2, stone: 2, iron: 1,
};
// Energía que quita un bicho al tocarte y lo que se queda quieto después (para poder escapar).
const CREATURE_DAMAGE = 5;
const CREATURE_REST = 2;

const ORES: ReadonlyArray<{
  id: Mineral;
  name: string;
  color: string;
  first: number;
  last: number;
  weight: number;
}> = [
  // v0.8: más minerales y antes (los niños casi nunca llegaban a ver un diamante).
  { id: 'coal', name: 'Carbón', color: '#52617b', first: 1, last: 12, weight: 30 },
  { id: 'copper', name: 'Cobre', color: '#f19661', first: 1, last: 14, weight: 30 },
  { id: 'iron', name: 'Hierro', color: '#dce4ef', first: 3, last: 24, weight: 26 },
  { id: 'gold', name: 'Oro', color: '#ffcf58', first: 6, last: Infinity, weight: 16 },
  { id: 'lapis', name: 'Lapislázuli', color: '#748cff', first: 5, last: Infinity, weight: 15 },
  { id: 'red_gem', name: 'Gema roja', color: '#ff6b84', first: 8, last: Infinity, weight: 16 },
  { id: 'diamond', name: 'Diamante', color: '#a4fcfa', first: 8, last: Infinity, weight: 7 },
  { id: 'geode', name: 'Geoda', color: '#b197fc', first: 2, last: Infinity, weight: 6 },
];

const CREATURE_KINDS = ['jelly', 'bat', 'crab'] as const;
const JELLY_COLORS = ['#7dddaf', '#f593c2', '#a5b3fc'] as const;
const CREATURE_HEALTH: Record<CreatureKind, number> = { jelly: 1, bat: 2, crab: 3 };
const CREATURE_SPEED: Record<CreatureKind, number> = { jelly: 1.05, bat: 1.48, crab: 0.88 };

const OVERLAY = `
<style>
.apolis-mines {
  position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none;
  box-sizing: border-box; margin: 0; padding: 0; border: 0; overflow: hidden;
  color: #fff3da; background: #100e1c; font: 600 16px system-ui, sans-serif;
  overscroll-behavior: contain;
}
.apolis-mines::backdrop { background: #100e1c; }
.apolis-mines [hidden] { display: none !important; }
.apolis-mines .mine-layout {
  display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 6px;
  box-sizing: border-box; height: 100%;
  padding: max(8px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right))
    max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
}
.apolis-mines .mine-top, .apolis-mines .mine-controls, .apolis-mines .mine-actions {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
}
.apolis-mines .mine-top, .apolis-mines .mine-controls { justify-content: space-between; }
.apolis-mines .mine-actions { justify-content: flex-end; flex: 1; }
.apolis-mines .mine-status { flex: 1 0 100%; min-height: 1.2em; color: #f7dfa8; }
.apolis-mines progress { width: clamp(64px, 20vw, 150px); accent-color: #7dddaf; }
.apolis-mines canvas {
  display: block; width: 100%; height: 100%; min-height: 0; object-fit: contain;
  image-rendering: pixelated; touch-action: none;
}
.apolis-mines button, .apolis-mines select {
  box-sizing: border-box; min-width: 56px; min-height: 56px; padding: 0 10px;
  border: 2px solid #816e9b; border-radius: 12px; color: #fff3da; background: #322745;
  font: inherit; touch-action: manipulation;
}
.apolis-mines button:active { background: #594474; }
.apolis-mines button:focus-visible, .apolis-mines select:focus-visible {
  outline: 3px solid #ffd47c; outline-offset: 2px;
}
.apolis-mines .mine-stick {
  position: relative; flex: 0 0 88px; width: 88px; height: 88px;
  box-sizing: border-box; border: 2px solid #816e9b; border-radius: 50%;
  background: #241d34; touch-action: none; user-select: none;
}
.apolis-mines .mine-knob {
  position: absolute; top: 50%; left: 50%; width: 40px; height: 40px;
  margin: -20px; border-radius: 50%; background: #a68fc3; pointer-events: none;
}
/* Móvil en horizontal: los mandos van encima de los lados para que la cueva se vea más grande. */
@media (max-height: 500px) and (orientation: landscape) {
  .apolis-mines .mine-layout { position: relative; grid-template-rows: auto minmax(0, 1fr); }
  .apolis-mines .mine-controls {
    position: absolute; left: max(8px, env(safe-area-inset-left)); right: max(8px, env(safe-area-inset-right));
    bottom: max(8px, env(safe-area-inset-bottom)); align-items: flex-end; pointer-events: none;
  }
  .apolis-mines .mine-controls > * { pointer-events: auto; }
  .apolis-mines .mine-actions { flex: 0 1 auto; flex-direction: column; align-items: flex-end; }
  .apolis-mines .mine-stick { flex-basis: 110px; width: 110px; height: 110px; }
}
</style>
<div class="mine-layout">
  <header class="mine-top">
    <strong class="mine-floor"></strong>
    <label>Energía <progress max="100" value="100"></progress></label>
    <div class="mine-status" role="status"></div>
  </header>
  <canvas aria-label="Cueva vista desde arriba"></canvas>
  <div class="mine-controls">
    <div class="mine-stick" aria-hidden="true"><div class="mine-knob"></div></div>
    <div class="mine-actions">
      <select aria-label="Ascensor" hidden></select>
      <button type="button" class="mine-hit" aria-label="Golpear">⛏</button>
      <button type="button" class="mine-down" hidden>🪜 Bajar</button>
      <button type="button" class="mine-exit">Salir</button>
    </div>
  </div>
</div>`;

function center(cell: number): Point {
  return { x: cell % WIDTH + 0.5, y: Math.floor(cell / WIDTH) + 0.5 };
}

function cellAt(x: number, y: number): number {
  return Math.floor(y) * WIDTH + Math.floor(x);
}

function walkable(tile: Tile): boolean {
  return tile === 'ground' || tile === 'stairs' || tile === 'lift';
}

function distances(tiles: Tile[], from: number): Int16Array {
  const distance = new Int16Array(tiles.length).fill(-1);
  const queue = new Int16Array(tiles.length);
  let tail = 1;
  queue[0] = from;
  distance[from] = 0;
  for (let head = 0; head < tail; head++) {
    const current = queue[head];
    for (const step of STEPS) {
      const next = current + step;
      if (distance[next] === -1 && walkable(tiles[next])) {
        distance[next] = distance[current] + 1;
        queue[tail++] = next;
      }
    }
  }
  return distance;
}

function shuffle<T>(values: T[]): T[] {
  for (let index = values.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [values[index], values[other]] = [values[other], values[index]];
  }
  return values;
}

function chooseMineral(depth: number): Mineral | undefined {
  const available = ORES.filter(ore => ore.first <= depth && depth <= ore.last);
  let roll = Math.random() * available.reduce((total, ore) => total + ore.weight, 30);
  for (const ore of available) {
    roll -= ore.weight;
    if (roll < 0) return ore.id;
  }
  return undefined;
}

function makeFloor(depth: number, hitCount: number): Floor {
  const tiles = Array<Tile>(WIDTH * HEIGHT).fill('wall');
  for (let y = 1; y < HEIGHT - 1; y++) {
    for (let x = 1; x < WIDTH - 1; x++) tiles[y * WIDTH + x] = 'ground';
  }

  for (let patch = 0; patch < 24; patch++) {
    const x = 4 + Math.floor(Math.random() * (WIDTH - 7));
    const y = 2 + Math.floor(Math.random() * (HEIGHT - 4));
    tiles[cellAt(x, y)] = 'wall';
    if (Math.random() < 0.65) tiles[cellAt(x + 1, y)] = 'wall';
    if (Math.random() < 0.45) tiles[cellAt(x, y + 1)] = 'wall';
  }

  if (depth === 10) {
    for (let y = 4; y <= 11; y++) {
      for (let x = 7; x <= 17; x++) {
        const radius = ((x - 12) / 5) ** 2 + ((y - 7.5) / 3.8) ** 2;
        if (radius < 0.88 + Math.random() * 0.23) tiles[cellAt(x, y)] = 'water';
      }
    }
  }

  if (depth === 1 || depth % 5 === 0) tiles[SPAWN] = 'lift';

  const initialDistances = distances(tiles, SPAWN);
  const candidates: number[] = [];
  let openCount = 0;
  for (let cell = 0; cell < tiles.length; cell++) {
    if (!walkable(tiles[cell])) continue;
    if (initialDistances[cell] < 0) {
      tiles[cell] = 'wall';
      continue;
    }
    openCount++;
    if (initialDistances[cell] >= 5) candidates.push(cell);
  }

  shuffle(candidates);
  const farCells = candidates.filter(cell => initialDistances[cell] >= 10);
  const chest = depth === 30 || Math.random() < 0.08 ? farCells[0] ?? candidates[0] : undefined;
  const rocks = new Map<number, Rock>();
  for (const cell of candidates) {
    if (cell === chest || rocks.size >= Math.min(42, 27 + Math.floor(depth / 3))) continue;
    tiles[cell] = 'rock';
    const reachable = distances(tiles, SPAWN).reduce(
      (count, distance) => count + Number(distance >= 0), 0,
    );
    if (reachable !== openCount - 1) {
      tiles[cell] = 'ground';
      continue;
    }
    openCount--;
    rocks.set(cell, { health: hitCount, mineral: chooseMineral(depth), hidesStairs: false });
  }

  const accessibleRocks = [...rocks.keys()].filter(
    cell => STEPS.some(step => walkable(tiles[cell + step])),
  );
  const distantRocks = accessibleRocks.filter(cell => initialDistances[cell] >= 10);
  const stairChoices = distantRocks.length ? distantRocks : accessibleRocks;
  const stairs = stairChoices[Math.floor(Math.random() * stairChoices.length)] ?? -1;
  const stairRock = rocks.get(stairs);
  if (stairRock) stairRock.hidesStairs = true;

  let stairCell = stairs;
  if (stairCell < 0) {
    stairCell = candidates.find(cell => cell !== chest && walkable(tiles[cell])) ?? SPAWN + 1;
    tiles[stairCell] = 'stairs';
  }

  const creatureCells = candidates.filter(
    cell => walkable(tiles[cell]) && cell !== chest && initialDistances[cell] >= 8,
  );
  const creatures = creatureCells.slice(0, Math.min(7, 3 + Math.floor(depth / 6))).map(cell => {
    const kind = CREATURE_KINDS[Math.floor(Math.random() * CREATURE_KINDS.length)];
    return {
      ...center(cell),
      kind,
      health: CREATURE_HEALTH[kind],
      color: JELLY_COLORS[Math.floor(Math.random() * JELLY_COLORS.length)],
      next: cell,
      phase: Math.random() * Math.PI * 2,
      flash: 0,
      rest: 0,
    };
  });

  return { tiles, rocks, creatures, chest, stairs: stairCell };
}

function readElevator(): Set<number> {
  const floors = new Set<number>();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LIFT_STORAGE) ?? '[]');
    if (Array.isArray(saved)) {
      for (const floor of saved) {
        if (typeof floor === 'number' && Number.isSafeInteger(floor) && floor >= 5 && floor % 5 === 0) {
          floors.add(floor);
        }
      }
    }
  } catch {
    return floors;
  }
  return floors;
}

function unlockElevator(floors: Set<number>, floor: number): boolean {
  if (floor % 5 !== 0 || floors.has(floor)) return false;
  floors.add(floor);
  try {
    for (const savedFloor of readElevator()) floors.add(savedFloor);
    localStorage.setItem(LIFT_STORAGE, JSON.stringify([...floors]));
  } catch {
    return true;
  }
  return true;
}

function rect(
  ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function drawTerrain(ctx: CanvasRenderingContext2D, floor: Floor, depth: number): void {
  const maxHealth = Math.max(2, ...[...floor.rocks.values()].map(rock => rock.health));
  for (let cell = 0; cell < floor.tiles.length; cell++) {
    const x = cell % WIDTH * TILE;
    const y = Math.floor(cell / WIDTH) * TILE;
    const pattern = (cell * 47 + Math.floor(cell / WIDTH) * 13 + depth * 17) % 31;
    const tile = floor.tiles[cell];

    rect(ctx, pattern < 13 ? '#332b42' : '#3c3048', x, y, TILE, TILE);
    rect(ctx, '#51415a', x + 2 + pattern % 8, y + 4 + pattern % 7, 2, 1);

    if (tile === 'wall') {
      rect(ctx, '#1e192c', x, y, TILE, TILE);
      rect(ctx, '#483c5b', x, y, TILE, 3);
      rect(ctx, '#352b47', x + pattern % 6, y + 5, 9, 3);
      if (depth === 20 && pattern % 4 === 0) {
        rect(ctx, '#9d78e4', x + 5, y + 5, 6, 9);
        rect(ctx, '#e9baff', x + 7, y + 3, 3, 7);
        rect(ctx, '#725ac4', x + 3, y + 9, 3, 5);
      }
    } else if (tile === 'water') {
      rect(ctx, pattern < 16 ? '#216673' : '#287b86', x, y, TILE, TILE);
      rect(ctx, '#58bdba', x + 2 + pattern % 5, y + 4 + pattern % 6, 7, 2);
      if (pattern % 7 === 0) rect(ctx, '#b3f5d6', x + 9, y + 11, 3, 1);
    } else if (tile === 'lift') {
      rect(ctx, '#1f2033', x + 1, y + 1, 14, 14);
      rect(ctx, '#b19b7c', x + 2, y + 3, 12, 10);
      rect(ctx, '#695b64', x + 4, y + 5, 8, 8);
      rect(ctx, '#a2e3b2', x + 6, y + 5, 4, 2);
    } else if (tile === 'stairs') {
      rect(ctx, '#191628', x + 2, y + 1, 12, 14);
      rect(ctx, '#ceaa69', x + 4, y + 2, 2, 12);
      rect(ctx, '#ceaa69', x + 10, y + 2, 2, 12);
      for (let rung = 4; rung < 14; rung += 3) rect(ctx, '#f4cd87', x + 5, y + rung, 6, 1);
    }

    const rock = floor.rocks.get(cell);
    if (rock) {
      rect(ctx, '#262135', x + 2, y + 12, 13, 3);
      rect(ctx, '#63566e', x + 2, y + 6, 12, 7);
      rect(ctx, '#8e8094', x + 4, y + 3, 8, 6);
      rect(ctx, '#aa9eaa', x + 4, y + 4, 4, 2);
      const ore = ORES.find(entry => entry.id === rock.mineral);
      if (ore) rect(ctx, ore.color, x + 8, y + 6, 3, 3);
      if (rock.health < maxHealth) rect(ctx, '#42384e', x + 6, y + 9, 4, 1);
      if (rock.health === 1) rect(ctx, '#42384e', x + 8, y + 10, 1, 3);
      // Pista: la roca que tapa la escalera tiene una grieta dorada.
      if (rock.hidesStairs) {
        rect(ctx, '#f4cd87', x + 5, y + 3, 1, 4);
        rect(ctx, '#f4cd87', x + 6, y + 6, 1, 3);
        rect(ctx, '#f4cd87', x + 7, y + 8, 2, 1);
      }
    }

    if (cell === floor.chest) {
      rect(ctx, '#291b32', x + 1, y + 5, 14, 10);
      rect(ctx, depth === 30 ? '#f0a548' : '#cb805d', x + 2, y + 5, 12, 8);
      rect(ctx, '#804455', x + 2, y + 8, 12, 2);
      rect(ctx, '#ffe29b', x + 7, y + 7, 2, 4);
      if (depth === 30) {
        rect(ctx, '#fff0b7', x + 1, y + 2, 3, 2);
        rect(ctx, '#fff0b7', x + 12, y + 1, 2, 3);
      }
    }
  }
}

function drawCreature(ctx: CanvasRenderingContext2D, creature: Creature, time: number): void {
  const x = Math.round(creature.x * TILE);
  const y = Math.round(creature.y * TILE);
  const bob = Math.sin(time * 7 + creature.phase) > 0 ? 1 : 0;
  rect(ctx, '#241e32', x - 6, y + 4, 12, 2);
  if (creature.kind === 'jelly') {
    rect(ctx, creature.color, x - 6, y - 2 - bob, 12, 6 + bob);
    rect(ctx, creature.color, x - 4, y - 5 - bob, 8, 4);
    rect(ctx, '#e8fff4', x - 3, y - 4 - bob, 3, 1);
  } else if (creature.kind === 'bat') {
    rect(ctx, '#9379c7', x - 8, y - 3 - bob * 3, 5, 4);
    rect(ctx, '#9379c7', x + 3, y - 3 - bob * 3, 5, 4);
    rect(ctx, '#bca0e5', x - 4, y - 5, 8, 7);
    rect(ctx, '#bca0e5', x - 3, y - 7, 2, 2);
    rect(ctx, '#bca0e5', x + 1, y - 7, 2, 2);
  } else {
    rect(ctx, '#817187', x - 6, y - 2, 12, 6);
    rect(ctx, '#9b8d9f', x - 4, y - 5, 8, 5);
    rect(ctx, '#b8abb7', x - 4, y - 4, 4, 2);
    rect(ctx, '#c58e81', x - 7, y + bob, 3, 3);
    rect(ctx, '#c58e81', x + 4, y + 1 - bob, 3, 3);
  }
  rect(ctx, '#29203b', x - 3, y - 1, 2, 2);
  rect(ctx, '#29203b', x + 2, y - 1, 2, 2);
  if (creature.flash > 0) rect(ctx, '#fff0bf', x - 1, y - 8, 2, 2);
}

function canStand(floor: Floor, x: number, y: number): boolean {
  const radius = 0.24;
  return walkable(floor.tiles[cellAt(x - radius, y - radius)])
    && walkable(floor.tiles[cellAt(x + radius, y - radius)])
    && walkable(floor.tiles[cellAt(x - radius, y + radius)])
    && walkable(floor.tiles[cellAt(x + radius, y + radius)]);
}

export async function playMines(opts: {
  startFloor: number;
  hasPickaxe: 'none' | 'wood' | 'stone' | 'iron';
  playerColor: string;
}): Promise<{ result: 'exit' | 'fainted'; deepestFloor: number; loot: Record<string, number> }> {
  let depth = Number.isSafeInteger(opts.startFloor) ? Math.max(1, opts.startFloor) : 1;
  let deepestFloor = depth;
  const loot: Record<string, number> = {};
  const elevator = readElevator();
  const rockHealth = ROCK_HEALTH[opts.hasPickaxe];

  const dialog = document.createElement('dialog');
  dialog.className = 'apolis-mines';
  dialog.setAttribute('aria-label', 'Minas de Apolis');
  dialog.innerHTML = OVERLAY;

  const canvas = dialog.querySelector('canvas')!;
  canvas.width = WIDTH * TILE;
  canvas.height = HEIGHT * TILE;
  const terrain = document.createElement('canvas');
  terrain.width = canvas.width;
  terrain.height = canvas.height;
  const ctx = canvas.getContext('2d');
  const terrainCtx = terrain.getContext('2d');
  if (!ctx || !terrainCtx) return { result: 'exit', deepestFloor, loot };

  const draw: CanvasRenderingContext2D = ctx;
  const terrainDraw: CanvasRenderingContext2D = terrainCtx;
  const floorLabel = dialog.querySelector<HTMLElement>('.mine-floor')!;
  const status = dialog.querySelector<HTMLElement>('.mine-status')!;
  const progress = dialog.querySelector('progress')!;
  const lift = dialog.querySelector('select')!;
  const stick = dialog.querySelector<HTMLElement>('.mine-stick')!;
  const knob = dialog.querySelector<HTMLElement>('.mine-knob')!;
  const hit = dialog.querySelector<HTMLButtonElement>('.mine-hit')!;
  const down = dialog.querySelector<HTMLButtonElement>('.mine-down')!;
  const exit = dialog.querySelector<HTMLButtonElement>('.mine-exit')!;
  const playerColor = CSS.supports('color', opts.playerColor) ? opts.playerColor : '#dc8f6e';

  return new Promise(resolve => {
    const events = new AbortController();
    const listener = { signal: events.signal };
    const previousFocus = document.activeElement;
    const keys = new Set<string>();
    const movementKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
    const joystick: Point = { x: 0, y: 0 };
    const player = center(SPAWN);
    let floor: Floor;
    let facing = EAST;
    let attackDirection = EAST;
    let route: Int16Array;
    let routeOrigin = -1;
    let energy = BELT;
    let immunity = 0;
    let swing = 0;
    let time = 0;
    let pointer: number | undefined;
    let frame = 0;
    let previousTime: number | undefined;
    let finished = false;

    function clearInput(): void {
      keys.clear();
      if (pointer !== undefined && stick.hasPointerCapture(pointer)) stick.releasePointerCapture(pointer);
      pointer = undefined;
      joystick.x = 0;
      joystick.y = 0;
      knob.style.transform = '';
    }

    function finish(result: Outcome): void {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(frame);
      debugHook('__apolisMines', null);
      events.abort();
      clearInput();
      dialog.close();
      dialog.remove();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
      const kept: Record<string, number> = {};
      for (const [id, quantity] of Object.entries(loot)) {
        const count = result === 'fainted' ? Math.floor(quantity / 2) : quantity;
        if (count > 0) kept[id] = count;
      }
      resolve({ result, deepestFloor, loot: kept });
    }

    function say(message: string): void {
      status.textContent = message;
    }

    function addLoot(id: string, quantity: number): void {
      loot[id] = (loot[id] ?? 0) + quantity;
    }

    function updateControls(cell: number): void {
      down.hidden = cell !== floor.stairs || floor.tiles[cell] !== 'stairs';
      lift.hidden = depth !== 1 || cell !== SPAWN || elevator.size === 0;
    }

    function enterFloor(nextDepth: number): void {
      depth = nextDepth;
      deepestFloor = Math.max(depth, deepestFloor);
      floor = makeFloor(depth, rockHealth);
      Object.assign(player, center(SPAWN));
      facing = EAST;
      attackDirection = EAST;
      routeOrigin = -1;
      swing = 0;
      const unlocked = unlockElevator(elevator, depth);
      floorLabel.textContent = `Piso ${depth}`;
      drawTerrain(terrainDraw, floor, depth);
      updateControls(SPAWN);

      const special = depth === 10 ? 'Lago brillante'
        : depth === 20 ? 'Cueva de cristales'
        : depth === 30 ? 'Sala del gran cofre' : '';
      const hint = 'Rompe la roca con la grieta dorada: debajo está la escalera.';
      say([special, unlocked ? 'Ascensor desbloqueado' : '', special || unlocked ? '' : hint]
        .filter(Boolean).join(' · '));
    }

    function descend(): void {
      if (down.hidden) return;
      const next = depth + 1;
      if (!Number.isSafeInteger(next)) return;
      if (document.activeElement === down) hit.focus({ preventScroll: true });
      enterFloor(next);
    }

    function strike(): void {
      if (swing > 0 || finished) return;
      swing = 0.24;
      attackDirection = facing;
      const target = cellAt(player.x + facing.x, player.y + facing.y);
      const rock = floor.rocks.get(target);
      const reach = rock || !walkable(floor.tiles[target]) ? 0.96 : 1.45;
      let nearest = reach;
      let caught: Creature | undefined;
      for (const creature of floor.creatures) {
        const dx = creature.x - player.x;
        const dy = creature.y - player.y;
        const ahead = dx * facing.x + dy * facing.y;
        const across = Math.abs(dx * facing.y - dy * facing.x);
        // Un bicho pegado al minero se golpea mire hacia donde mire.
        const touching = Math.hypot(dx, dy) < 0.6;
        if ((touching && !caught) || (ahead >= -0.1 && ahead <= nearest && across <= 0.63)) {
          nearest = ahead;
          caught = creature;
        }
      }

      if (caught) {
        caught.health--;
        caught.flash = 0.2;
        if (caught.health === 0) {
          floor.creatures.splice(floor.creatures.indexOf(caught), 1);
          if (Math.random() < 0.4) {
            addLoot('coins', 1);
            say('¡Una moneda!');
          } else {
            say('El bicho se ha ido.');
          }
        }
        return;
      }

      if (!rock) return;
      rock.health--;
      if (rock.health === 0) {
        floor.rocks.delete(target);
        floor.tiles[target] = rock.hidesStairs ? 'stairs' : 'ground';
        routeOrigin = -1;
        const finds: string[] = [];
        const ore = ORES.find(entry => entry.id === rock.mineral);
        if (ore) {
          addLoot(ore.id, 1);
          finds.push(ore.name);
        }
        if (rock.hidesStairs) finds.push('¡Has encontrado la escalera!');
        if (finds.length) say(finds.join(' · '));
      }
      drawTerrain(terrainDraw, floor, depth);
    }

    function movePlayer(dt: number): void {
      const dx = joystick.x + Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
      const dy = joystick.y + Number(keys.has('KeyS')) - Number(keys.has('KeyW'));
      const magnitude = Math.hypot(dx, dy);
      if (magnitude < 0.1) return;
      facing = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? EAST : WEST) : (dy > 0 ? SOUTH : NORTH);
      const step = 4.8 * dt / Math.max(1, magnitude);
      if (canStand(floor, player.x + dx * step, player.y)) player.x += dx * step;
      if (canStand(floor, player.x, player.y + dy * step)) player.y += dy * step;
    }

    function moveCreatures(cell: number, dt: number): void {
      if (routeOrigin !== cell) {
        route = distances(floor.tiles, cell);
        routeOrigin = cell;
      }
      for (const creature of floor.creatures) {
        creature.flash = Math.max(0, creature.flash - dt);
        if (creature.rest > 0) {
          creature.rest = Math.max(0, creature.rest - dt);
          continue;
        }
        let point = center(creature.next);
        let remaining = CREATURE_SPEED[creature.kind] * dt;
        const toCenter = Math.hypot(point.x - creature.x, point.y - creature.y);
        if (toCenter <= remaining) {
          creature.x = point.x;
          creature.y = point.y;
          remaining -= toCenter;
          const current = creature.next;
          for (const offset of STEPS) {
            const neighbor = current + offset;
            if (route[neighbor] >= 0 && route[neighbor] < route[creature.next]) creature.next = neighbor;
          }
          point = center(creature.next);
        }
        const distance = Math.hypot(point.x - creature.x, point.y - creature.y);
        if (distance > 0) {
          const fraction = Math.min(1, remaining / distance);
          creature.x += (point.x - creature.x) * fraction;
          creature.y += (point.y - creature.y) * fraction;
        }
        if (immunity === 0 && Math.hypot(creature.x - player.x, creature.y - player.y) < 0.65) {
          immunity = 1.15;
          creature.rest = CREATURE_REST;
          energy = Math.max(0, energy - CREATURE_DAMAGE);
          progress.value = energy;
          if (energy === 0) {
            finish('fainted');
            return;
          }
        }
      }
    }

    function collectChest(cell: number): void {
      if (cell !== floor.chest) return;
      floor.chest = undefined;
      if (depth === 30) {
        addLoot('coins', 30);
        addLoot('gold', 6);
        addLoot('lapis', 4);
        addLoot('red_gem', 4);
        say('¡Encontraste el gran tesoro!');
      } else {
        addLoot('coins', 5 + Math.floor(Math.random() * 5));
        const ore = chooseMineral(depth);
        if (ore) addLoot(ore, 2);
        say('¡Encontraste un cofre!');
      }
      drawTerrain(terrainDraw, floor, depth);
    }

    function paint(): void {
      draw.drawImage(terrain, 0, 0);
      for (const creature of floor.creatures) drawCreature(draw, creature, time);
      const x = Math.round(player.x * TILE);
      const y = Math.round(player.y * TILE);
      rect(draw, '#20192c', x - 5, y + 5, 10, 2);
      rect(draw, immunity > 0.85 ? '#ffb9ac' : playerColor, x - 4, y, 8, 6);
      rect(draw, '#f4c89d', x - 3, y - 5, 6, 6);
      rect(draw, '#f1b85c', x - 4, y - 7, 8, 3);
      rect(draw, '#ffdc87', x - 5, y - 4, 10, 1);
      rect(draw, '#422c44', x - 1 + facing.x * 2, y - 2 + facing.y, 2, 1);
      if (swing > 0.11) {
        const tipX = x + attackDirection.x * 13;
        const tipY = y + attackDirection.y * 13;
        const vertical = attackDirection.y !== 0;
        rect(draw, '#ba866a', x + attackDirection.x * 8 - 1, y + attackDirection.y * 8 - 1, 3, 3);
        rect(draw, '#ffe4ad', tipX - (vertical ? 5 : 1), tipY - (vertical ? 1 : 5),
          vertical ? 10 : 3, vertical ? 3 : 10);
      }

      const radius = Math.max(49, 118 - Math.min(depth, 60) * 1.65);
      const light = draw.createRadialGradient(x, y, radius * 0.38, x, y, radius);
      light.addColorStop(0, 'rgba(12, 9, 24, 0)');
      light.addColorStop(0.7, 'rgba(12, 9, 24, 0.37)');
      light.addColorStop(1, 'rgba(12, 9, 24, 0.91)');
      draw.fillStyle = light;
      draw.fillRect(0, 0, canvas.width, canvas.height);
      // La grieta dorada brilla también en la oscuridad para que se vea desde lejos.
      if (floor.rocks.get(floor.stairs)?.hidesStairs && Math.sin(time * 5) > -0.2) {
        const sx = (floor.stairs % WIDTH) * TILE;
        const sy = Math.floor(floor.stairs / WIDTH) * TILE;
        rect(draw, '#ffd96b', sx + 5, sy + 3, 2, 2);
        rect(draw, '#fff3c4', sx + 7, sy + 7, 2, 2);
      }
    }

    function tick(now: number): void {
      const dt = previousTime === undefined ? 0 : Math.min(0.05, (now - previousTime) / 1000);
      previousTime = now;
      time += dt;
      swing = Math.max(0, swing - dt);
      immunity = Math.max(0, immunity - dt);
      movePlayer(dt);
      const cell = cellAt(player.x, player.y);
      collectChest(cell);
      updateControls(cell);
      moveCreatures(cell, dt);
      if (finished) return;
      paint();
      frame = requestAnimationFrame(tick);
    }

    function moveStick(event: PointerEvent): void {
      if (event.pointerId !== pointer) return;
      const bounds = stick.getBoundingClientRect();
      const dx = event.clientX - bounds.left - bounds.width / 2;
      const dy = event.clientY - bounds.top - bounds.height / 2;
      const cap = 23;
      const scale = Math.max(cap, Math.hypot(dx, dy));
      joystick.x = dx / scale;
      joystick.y = dy / scale;
      knob.style.transform = `translate(${joystick.x * cap}px, ${joystick.y * cap}px)`;
    }

    stick.addEventListener('pointerdown', event => {
      if (pointer !== undefined || event.button !== 0) return;
      pointer = event.pointerId;
      stick.setPointerCapture(event.pointerId);
      moveStick(event);
    }, listener);
    stick.addEventListener('pointermove', moveStick, listener);
    function releaseStick(event: PointerEvent): void {
      if (event.pointerId !== pointer) return;
      pointer = undefined;
      joystick.x = 0;
      joystick.y = 0;
      knob.style.transform = '';
    }
    stick.addEventListener('pointerup', releaseStick, listener);
    stick.addEventListener('pointercancel', releaseStick, listener);
    stick.addEventListener('lostpointercapture', releaseStick, listener);

    dialog.addEventListener('keydown', event => {
      if (event.target === lift || event.altKey || event.ctrlKey || event.metaKey) return;
      if (movementKeys.has(event.code)) {
        event.preventDefault();
        keys.add(event.code);
      } else if (event.code === 'KeyJ' || event.code === 'KeyE') {
        event.preventDefault();
        if (event.repeat) return;
        if (event.code === 'KeyJ') strike();
        else descend();
      }
    }, listener);
    window.addEventListener('keyup', event => keys.delete(event.code), listener);
    window.addEventListener('blur', clearInput, listener);
    document.addEventListener('visibilitychange', () => {
      previousTime = undefined;
      if (document.hidden) clearInput();
    }, listener);
    lift.addEventListener('focus', () => keys.clear(), listener);
    lift.addEventListener('change', () => {
      const target = Number(lift.value);
      lift.value = '';
      if (lift.hidden || !elevator.has(target)) return;
      hit.focus({ preventScroll: true });
      clearInput();
      enterFloor(target);
    }, listener);
    hit.addEventListener('click', strike, listener);
    down.addEventListener('click', descend, listener);
    exit.addEventListener('click', () => finish('exit'), listener);
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      finish('exit');
    }, listener);

    lift.add(new Option('Ascensor', '', true, true));
    for (const unlocked of [...elevator].sort((a, b) => a - b)) {
      lift.add(new Option(`Piso ${unlocked}`, String(unlocked)));
    }
    // Pruebas: estado para que un bot decida adónde ir (la entrada va por toques).
    debugHook('__apolisMines', {
      state: () => ({
        depth, energy, finished, x: player.x, y: player.y, stairs: floor.stairs,
        stairsOpen: floor.tiles[floor.stairs] === 'stairs', tiles: floor.tiles.join(','),
        rocks: [...floor.rocks.keys()], creatures: floor.creatures.map((c) => ({ x: c.x, y: c.y })),
        loot: { ...loot }, width: WIDTH,
      }),
    });
    enterFloor(depth);
    document.body.append(dialog);
    dialog.showModal();
    hit.focus({ preventScroll: true });
    paint();
    frame = requestAnimationFrame(tick);
  });
}
