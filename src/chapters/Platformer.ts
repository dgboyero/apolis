import * as THREE from 'three';
import { debugHook } from '../game/debugHook';

type LevelNumber = 1 | 2 | 3;
type Outcome = 'win' | 'lose' | 'quit';
type Report = { result: Outcome; coins: number; stars: number; time: number };
export type PieceKind = 'plain' | 'moving' | 'falling' | 'spring' | 'checkpoint' | 'goal';
export type Piece = readonly [
  x: number,
  top: number,
  z: number,
  width: number,
  depth: number,
  kind?: PieceKind,
];

export interface Course {
  route: readonly Piece[];
  hides: readonly Piece[];
  // Obstáculos sin premio (vallas que hay que saltar). Opcional.
  blocks?: readonly Piece[];
  patrols: readonly number[];
  sky: number;
  colors: readonly [number, number, number];
}

const COURSES: Record<LevelNumber, Course> = {
  1: {
    sky: 0x9bdcff,
    colors: [0x56cabb, 0xffbf73, 0xb19dea],
    route: [
      [0, 0, 0, 6, 5],
      [0, 0.2, 4.8, 4.6, 4],
      [0.5, 0.4, 9.5, 4.5, 4, 'moving'],
      [0, 0.55, 14.3, 5, 4.4, 'spring'],
      [0, 0.65, 19.3, 6, 4.8, 'checkpoint'],
      [-0.9, 0.8, 24.2, 4.5, 4.2, 'falling'],
      [-1, 0.85, 29, 5.4, 4.5],
      [0.2, 1.1, 34.1, 5.4, 4.6],
      [0.2, 1.15, 39.2, 6, 5, 'goal'],
    ],
    hides: [
      [-4.3, 0.3, 5.6, 2.7, 2.6],
      [4.1, 3.05, 14.8, 2.8, 2.8],
      [-4.9, 1.35, 31.7, 2.8, 2.8],
    ],
    patrols: [6],
  },
  2: {
    sky: 0xffcfb6,
    colors: [0xf39985, 0xffcf69, 0x83a6df],
    route: [
      [0, 0, 0, 6, 5],
      [-0.8, 0.25, 5, 4.6, 4.2],
      [-0.8, 0.6, 10, 4, 4.1, 'falling'],
      [0.5, 0.9, 14.8, 4.6, 4.1, 'moving'],
      [0.7, 1, 19.8, 5.8, 4.6, 'checkpoint'],
      [0.6, 1.3, 24.7, 5.2, 4.3, 'spring'],
      [1.4, 2.05, 29.8, 4.5, 4.1, 'moving'],
      [1.2, 2.1, 34.8, 5.7, 4.5],
      [-0.4, 2.3, 39.8, 4.2, 4.1, 'falling'],
      [-1, 2.45, 44.8, 6, 5, 'goal'],
    ],
    hides: [
      [-5.2, 0.85, 7.2, 2.8, 2.9],
      [4.8, 3.9, 25.3, 2.8, 2.9],
      [-3.6, 2.5, 35.6, 2.8, 2.9],
    ],
    patrols: [4, 7],
  },
  3: {
    sky: 0xbbb7f3,
    colors: [0x9e91ec, 0x6dcfc5, 0xf6a7b5],
    route: [
      [0, 0, 0, 6, 5],
      [0.9, 0.3, 5, 4.6, 4],
      [1.4, 0.55, 9.9, 4, 4.1, 'moving'],
      [0.7, 0.9, 14.9, 4.3, 4.2, 'falling'],
      [0.3, 1.1, 19.8, 6, 4.6, 'checkpoint'],
      [-1, 1.4, 24.8, 4.8, 4.2, 'spring'],
      [-1.4, 2.35, 29.8, 4.4, 4.2, 'falling'],
      [-0.3, 2.55, 34.8, 4.7, 4.3, 'moving'],
      [0.4, 2.7, 39.9, 6, 4.7, 'checkpoint'],
      [1.3, 3, 45, 5.7, 4.2],
      [0.2, 3.25, 50, 4.6, 4, 'falling'],
      [-0.2, 3.45, 55, 6, 5, 'goal'],
    ],
    hides: [
      [5, 0.9, 7.3, 2.8, 2.9],
      [-5, 4.05, 25.3, 2.8, 2.9],
      [5.4, 3.25, 44.7, 2.8, 2.9],
    ],
    patrols: [4, 8, 9],
  },
};

const PLAYER_RADIUS = 0.3;
const PLAYER_HEIGHT = 1.24;
const PIECE_DEPTH = 0.48;
const GRAVITY = 23;
const JUMP_SPEED = 8.5;
const COYOTE_TIME = 0.1;
const STEP = 1 / 120;

interface Platform {
  piece: Piece;
  kind: PieceKind;
  group: THREE.Group;
  cap: THREE.Mesh;
  capMaterial: THREE.Material;
  x: number;
  y: number;
  dx: number;
  dy: number;
  fallTime: number;
  active: boolean;
}

interface Pickup {
  group: THREE.Group;
  baseY: number;
  phase: number;
  star: boolean;
}

interface Patrol {
  platform: Platform;
  group: THREE.Group;
  phase: number;
}

export async function playPlatformer(
  renderer: THREE.WebGLRenderer,
  // course y timed sirven para la carrera de obstáculos: pista propia, cronómetro y vidas sin fin.
  opts: { level: LevelNumber; playerColor: string; course?: Course; timed?: boolean; bestTime?: number },
): Promise<Report> {
  const course = opts.course ?? COURSES[opts.level];
  const timed = !!opts.timed;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(course.sky);
  scene.fog = new THREE.FogExp2(course.sky, 0.023);
  const camera = new THREE.PerspectiveCamera(54, 1, 0.1, 100);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const overlay = document.createElement('div');
  overlay.className = 'apolis-platformer';
  const listeners = new AbortController();
  const previousFocus = document.activeElement;
  let ownsLoop = false;

  try {
    const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
    const coinGeometry = new THREE.CylinderGeometry(0.23, 0.23, 0.09, 12);
    const springGeometry = new THREE.CylinderGeometry(0.36, 0.36, 0.13, 12);
    const starShape = new THREE.Shape();
    for (let point = 0; point < 10; point++) {
      const angle = Math.PI / 2 + point * Math.PI / 5;
      const radius = point % 2 === 0 ? 0.39 : 0.19;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (point === 0) starShape.moveTo(x, y);
      else starShape.lineTo(x, y);
    }
    starShape.closePath();
    const starGeometry = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.1,
      bevelEnabled: false,
    });
    starGeometry.translate(0, 0, -0.05);
    geometries.push(boxGeometry, coinGeometry, springGeometry, starGeometry);

    function matte(color: THREE.ColorRepresentation): THREE.MeshLambertMaterial {
      const material = new THREE.MeshLambertMaterial({ color });
      materials.push(material);
      return material;
    }

    function box(
      parent: THREE.Object3D,
      material: THREE.Material,
      width: number, height: number, depth: number,
      x: number, y: number, z: number,
    ): THREE.Mesh {
      const mesh = new THREE.Mesh(boxGeometry, material);
      mesh.scale.set(width, height, depth);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    }

    scene.add(new THREE.HemisphereLight(0xfff8e6, 0x8d8eb4, 2));
    const sun = new THREE.DirectionalLight(0xfff3d9, 2.1);
    sun.position.set(-5, 10, 3);
    scene.add(sun);

    const deckColors = course.colors.map(matte);
    const deckEdges = course.colors.map((color) =>
      matte(new THREE.Color(color).multiplyScalar(0.68)),
    );
    const cream = matte(0xfff4dd);
    const gold = matte(0xffc42d);
    const brightGold = matte(0xffe675);
    const orange = matte(0xe56d37);
    const mint = matte(0x20bb90);
    const navy = matte(0x253650);
    const berry = matte(0xcf6393);
    const cloud = matte(0xffffff);
    const jacket = matte(opts.playerColor);

    for (let index = 0; index < 8; index++) {
      const x = (index % 2 === 0 ? -1 : 1) * (8 + (index * 7) % 8);
      const y = 4 + (index * 3) % 6;
      const z = -6 + 9 * index;
      box(scene, cloud, 3.5, 0.65, 1.55, x, y, z);
      box(scene, cloud, 1.5, 0.75, 1.25, x - 0.55, y + 0.55, z);
      box(scene, cloud, 1.05, 0.45, 1.1, x + 0.9, y + 0.4, z);
    }

    function flag(parent: THREE.Group, x: number, z: number, goal: boolean): THREE.Mesh {
      box(parent, cream, 0.1, 1.65, 0.1, x, 0.825, z);
      const fabric = box(parent, goal ? gold : cream, 0.65, 0.38, 0.1, x + 0.32, 1.4, z);
      if (goal) box(parent, cream, 0.19, 0.19, 0.12, x + 0.44, 1.4, z);
      return fabric;
    }

    const checkpointFlags = new Map<Platform, THREE.Mesh>();
    function platform(piece: Piece, index: number): Platform {
      const [x, y, z, width, depth, kind = 'plain'] = piece;
      const group = new THREE.Group();
      group.position.set(x, y, z);
      scene.add(group);

      const paletteIndex = index % deckColors.length;
      const capMaterial = deckColors[paletteIndex]!;
      box(group, deckEdges[paletteIndex]!, width, PIECE_DEPTH - 0.13, depth, 0, -0.305, 0);
      const cap = box(group, capMaterial, width, 0.13, depth, 0, -0.065, 0);
      const item: Platform = {
        piece, kind, group, cap, capMaterial, x, y,
        dx: 0, dy: 0, fallTime: -1, active: true,
      };

      if (kind === 'checkpoint') {
        checkpointFlags.set(item, flag(group, -width / 2 + 0.48, 0.55, false));
      }
      if (kind === 'goal') flag(group, 0, depth / 2 - 0.95, true);
      if (kind === 'falling') {
        box(group, orange, width * 0.62, 0.021, 0.12, 0, 0.01, -depth / 2 + 0.24);
        box(group, orange, width * 0.62, 0.021, 0.12, 0, 0.01, depth / 2 - 0.24);
      }
      if (kind === 'spring') {
        box(group, navy, 0.83, 0.1, 0.83, 0, 0.05, 0);
        const pad = new THREE.Mesh(springGeometry, gold);
        pad.position.y = 0.16;
        group.add(pad);
      }
      return item;
    }

    const route = course.route.map(platform);
    const hidings = course.hides.map((piece, index) => platform(piece, route.length + index));
    const walls = (course.blocks ?? []).map((piece, index) => {
      const wall = platform(piece, index + 1);
      wall.cap.material = orange;
      wall.capMaterial = orange;
      return wall;
    });
    const platforms = [...route, ...hidings, ...walls];
    const start = route[0]!;

    const pickups: Pickup[] = [];
    function pickup(parent: Platform, x: number, z: number, star: boolean): void {
      const group = new THREE.Group();
      const baseY = star ? 0.73 : 0.55;
      group.position.set(x, baseY, z);
      parent.group.add(group);
      if (star) {
        group.add(new THREE.Mesh(starGeometry, brightGold));
      } else {
        const coin = new THREE.Mesh(coinGeometry, gold);
        coin.rotation.x = Math.PI / 2;
        group.add(coin);
        box(group, brightGold, 0.075, 0.23, 0.103, 0, 0, 0);
      }
      pickups.push({ group, baseY, phase: pickups.length * 0.83, star });
    }

    for (const item of route.slice(1)) {
      if (item.kind === 'goal') continue;
      pickup(item, -0.42, -0.74, false);
      pickup(item, 0.48, 0.84, false);
    }
    for (const item of hidings) pickup(item, 0, 0, true);
    const totalCoins = pickups.filter((item) => !item.star).length;

    const patrols: Patrol[] = course.patrols.map((index) => {
      const parent = route[index]!;
      const group = new THREE.Group();
      group.position.z = 0.35;
      parent.group.add(group);
      box(group, berry, 0.8, 0.53, 0.7, 0, 0.34, 0);
      box(group, cream, 0.29, 0.11, 0.31, 0, 0.65, 0);
      box(group, navy, 0.09, 0.12, 0.03, -0.17, 0.39, 0.36);
      box(group, navy, 0.09, 0.12, 0.03, 0.17, 0.39, 0.36);
      return { platform: parent, group, phase: index * 0.9 };
    });

    const avatar = new THREE.Group();
    scene.add(avatar);
    box(avatar, jacket, 0.55, 0.46, 0.38, 0, 0.54, 0);
    box(avatar, cream, 0.45, 0.39, 0.42, 0, 0.98, 0);
    box(avatar, jacket, 0.52, 0.11, 0.49, 0, 1.2, 0);
    box(avatar, navy, 0.055, 0.075, 0.022, -0.10, 1.01, 0.214);
    box(avatar, navy, 0.055, 0.075, 0.022, 0.10, 1.01, 0.214);
    const limbs: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.145, 0.3, 0);
      avatar.add(leg);
      box(leg, navy, 0.21, 0.25, 0.23, 0, -0.12, 0);
      box(leg, cream, 0.22, 0.10, 0.29, 0, -0.25, 0.035);
      const arm = new THREE.Group();
      arm.position.set(side * 0.36, 0.7, 0);
      avatar.add(arm);
      box(arm, jacket, 0.17, 0.3, 0.2, 0, -0.105, 0);
      limbs.push(leg, arm);
    }

    overlay.innerHTML = `
      <style>
        .apolis-platformer {
          position: fixed; inset: 0; z-index: 10000; color: #fff;
          font: 700 16px system-ui, sans-serif; line-height: 1.25;
          touch-action: none; user-select: none;
          -webkit-user-select: none; overscroll-behavior: contain;
        }
        .apolis-platformer .ap-game, .apolis-platformer .ap-look {
          position: absolute; inset: 0;
        }
        .apolis-platformer .ap-look { cursor: grab; }
        .apolis-platformer .ap-look:active { cursor: grabbing; }
        .apolis-platformer .ap-hud {
          position: absolute; top: max(12px, env(safe-area-inset-top));
          left: max(12px, env(safe-area-inset-left)); right: 80px;
          display: flex; flex-wrap: wrap; gap: 5px;
          pointer-events: none;
        }
        .apolis-platformer .ap-hud span {
          background: #192946; padding: 6px 10px; border-radius: 12px;
          font-variant-numeric: tabular-nums;
        }
        .apolis-platformer button {
          appearance: none; border: 2px solid #fff; border-radius: 20px;
          min-width: 56px; min-height: 56px; padding: 0 14px;
          color: #17243d; background: #fff4d8; font: inherit; cursor: pointer;
          touch-action: none;
        }
        .apolis-platformer button:focus-visible {
          outline: 3px solid #17243d; outline-offset: 3px;
        }
        .apolis-platformer .ap-exit {
          position: absolute; top: max(12px, env(safe-area-inset-top));
          right: max(12px, env(safe-area-inset-right)); font-size: 22px;
        }
        .apolis-platformer .ap-stick {
          position: absolute; left: max(17px, env(safe-area-inset-left));
          bottom: max(18px, env(safe-area-inset-bottom)); width: 116px; height: 116px;
          box-sizing: border-box; border: 2px solid #fff; border-radius: 50%;
          background: #192946b8; touch-action: none;
        }
        .apolis-platformer .ap-thumb {
          position: absolute; left: 50%; top: 50%; margin: -23px 0 0 -23px;
          width: 46px; height: 46px; border-radius: 50%;
          background: #fff4d8; pointer-events: none;
        }
        .apolis-platformer .ap-jump {
          position: absolute; right: max(17px, env(safe-area-inset-right));
          bottom: max(21px, env(safe-area-inset-bottom));
          min-width: 96px; min-height: 72px; background: #ffcb63;
        }
        .apolis-platformer .ap-end {
          position: absolute; inset: 0; display: grid; place-items: center;
          background: #15223a9e; padding: 14px;
        }
        .apolis-platformer .ap-end[hidden] { display: none; }
        .apolis-platformer .ap-card {
          box-sizing: border-box; width: min(100%, 340px); padding: 24px;
          border: 2px solid #fff; border-radius: 24px;
          color: #17243d; background: #fff4d8; text-align: center;
        }
        .apolis-platformer .ap-card h2 { margin: 0; font-size: 24px; }
        .apolis-platformer .ap-card button { background: #ffcb63; }
      </style>
      <div class="ap-game">
        <div class="ap-look"></div>
        <div class="ap-hud" aria-live="polite">
          <span data-coins></span><span data-stars></span><span data-lives></span>
        </div>
        <button type="button" class="ap-exit" aria-label="Salir">✖</button>
        <div class="ap-stick" aria-hidden="true"><div class="ap-thumb"></div></div>
        <button type="button" class="ap-jump">Saltar</button>
      </div>
      <div class="ap-end" role="dialog" aria-modal="true" aria-labelledby="ap-platformer-title" hidden>
        <div class="ap-card">
          <h2 id="ap-platformer-title"></h2>
          <p data-score></p>
          <button type="button" class="ap-continue">Continuar</button>
        </div>
      </div>
    `;

    const game = overlay.querySelector<HTMLElement>('.ap-game')!;
    const look = overlay.querySelector<HTMLElement>('.ap-look')!;
    const stick = overlay.querySelector<HTMLElement>('.ap-stick')!;
    const thumb = overlay.querySelector<HTMLElement>('.ap-thumb')!;
    const jump = overlay.querySelector<HTMLButtonElement>('.ap-jump')!;
    const exit = overlay.querySelector<HTMLButtonElement>('.ap-exit')!;
    const end = overlay.querySelector<HTMLElement>('.ap-end')!;
    const continueButton = overlay.querySelector<HTMLButtonElement>('.ap-continue')!;
    const coinsLabel = overlay.querySelector<HTMLElement>('[data-coins]')!;
    const starsLabel = overlay.querySelector<HTMLElement>('[data-stars]')!;
    const livesLabel = overlay.querySelector<HTMLElement>('[data-lives]')!;

    const keys = new Set<string>();
    const movementKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
    let stickId: number | null = null;
    let lookId: number | null = null;
    let jumpId: number | null = null;
    let lookX = 0;
    let lookY = 0;
    let stickX = 0;
    let stickY = 0;
    let targetYaw = 0;
    let targetPitch = 0.48;
    let yaw = targetYaw;
    let pitch = targetPitch;

    const position = new THREE.Vector3(start.x, start.y, start.piece[2]);
    const velocity = new THREE.Vector3();
    const cameraTarget = new THREE.Vector3();
    const desiredCamera = new THREE.Vector3();
    let snapCamera = true;
    let facing = 0;
    let stride = 0;
    let grounded: Platform | null = start;
    let checkpoint = start;
    let coyote = COYOTE_TIME;
    let jumpsUsed = 0;
    let jumpBuffer = 0;
    let jumpHold = 0;
    let canShortenJump = false;
    let bumpCooldown = 0;
    let elapsed = 0;
    let coins = 0;
    let stars = 0;
    let lives = 3;
    let outcome: Outcome | null = null;

    let clock = 0;
    let started = false;
    let shownTenths = -1;
    function updateHud(): void {
      coinsLabel.textContent = `Monedas ${coins}/${totalCoins}`;
      if (timed) {
        starsLabel.textContent = opts.bestTime ? `Récord ${opts.bestTime.toFixed(1)} s` : 'Sin récord';
        shownTenths = Math.floor(clock * 10);
        livesLabel.textContent = started ? `⏱ ${(shownTenths / 10).toFixed(1)} s` : '⏱ ¡Corre!';
        return;
      }
      starsLabel.textContent = `Estrellas ${stars}/3`;
      livesLabel.textContent = `Vidas ${lives}`;
    }

    function resetInputs(): void {
      keys.clear();
      stickId = null;
      lookId = null;
      jumpId = null;
      stickX = 0;
      stickY = 0;
      jumpBuffer = 0;
      thumb.style.transform = '';
    }

    function resetAtCheckpoint(): void {
      position.set(checkpoint.x, checkpoint.y, checkpoint.piece[2] - 0.4);
      velocity.set(0, 0, 0);
      grounded = checkpoint;
      coyote = COYOTE_TIME;
      jumpsUsed = 0;
      jumpBuffer = 0;
      jumpHold = 0;
      bumpCooldown = 0.6;
      canShortenJump = false;
      facing = 0;
      targetYaw = 0;
      yaw = 0;
      snapCamera = true;
    }

    function updatePlatforms(): void {
      for (const item of platforms) {
        const [x, y] = item.piece;
        const oldX = item.x;
        const oldY = item.y;
        if (item.kind === 'moving') {
          item.x = x + Math.sin(elapsed * (0.85 + opts.level * 0.13) + item.piece[2] * 0.09)
            * (0.8 + opts.level * 0.24);
        }
        if (item.fallTime >= 0) {
          item.fallTime += STEP;
          const dropTime = Math.max(0, item.fallTime - 0.65);
          item.y = y - 9 * dropTime * dropTime;
          if (item.fallTime >= 1.6) item.active = false;
          if (item.fallTime >= 2.7) {
            item.y = y;
            item.active = true;
            item.fallTime = -1;
            item.cap.material = item.capMaterial;
          }
        }
        item.dx = item.x - oldX;
        item.dy = item.y - oldY;
        item.group.position.x = item.x;
        item.group.position.y = item.y;
        item.group.visible = item.active;
      }
    }

    function overlapsXZ(item: Platform): boolean {
      return Math.abs(position.x - item.x) < item.piece[3] / 2 + PLAYER_RADIUS
        && Math.abs(position.z - item.piece[2]) < item.piece[4] / 2 + PLAYER_RADIUS;
    }

    function moveSideways(axis: 'x' | 'z'): void {
      const from = position[axis];
      const distance = velocity[axis] * STEP;
      if (distance === 0) return;
      position[axis] += distance;
      for (const item of platforms) {
        if (!item.active || position.y >= item.y - 0.001
          || position.y + PLAYER_HEIGHT <= item.y - PIECE_DEPTH || !overlapsXZ(item)) continue;
        const center = axis === 'x' ? item.x : item.piece[2];
        const radius = (axis === 'x' ? item.piece[3] : item.piece[4]) / 2 + PLAYER_RADIUS;
        const edge = center - Math.sign(distance) * radius;
        if ((edge - from) * Math.sign(distance) < -0.001) continue;
        position[axis] = edge;
        velocity[axis] = 0;
      }
    }

    function moveVertically(): number {
      const before = position.y;
      const next = before + velocity.y * STEP;
      grounded = null;
      if (velocity.y <= 0) {
        let landing: Platform | null = null;
        for (const item of platforms) {
          if (item.active && before >= item.y - 0.002 && next <= item.y
            && overlapsXZ(item) && (!landing || item.y > landing.y)) {
            landing = item;
          }
        }
        position.y = landing ? landing.y : next;
        if (landing) {
          velocity.y = 0;
          grounded = landing;
          coyote = COYOTE_TIME;
          jumpsUsed = 0;
          jumpHold = 0;
          canShortenJump = false;
        }
      } else {
        let ceiling = Infinity;
        for (const item of platforms) {
          const bottom = item.y - PIECE_DEPTH;
          if (item.active && before + PLAYER_HEIGHT <= bottom
            && next + PLAYER_HEIGHT >= bottom && overlapsXZ(item)) {
            ceiling = Math.min(ceiling, bottom);
          }
        }
        position.y = Math.min(next, ceiling - PLAYER_HEIGHT);
        if (ceiling !== Infinity) {
          velocity.y = 0;
          jumpHold = 0;
        }
      }
      return before;
    }

    function springOrMark(item: Platform): void {
      if (item.kind === 'checkpoint' && checkpoint !== item) {
        if (item.piece[2] > checkpoint.piece[2]) {
          checkpoint = item;
          const marker = checkpointFlags.get(item);
          if (marker) marker.material = mint;
        }
      }
      if (item.kind === 'falling' && item.fallTime < 0) {
        item.fallTime = 0;
        item.cap.material = orange;
      }
      if (item.kind === 'spring' && Math.abs(position.x - item.x) < 0.62
        && Math.abs(position.z - item.piece[2]) < 0.62) {
        grounded = null;
        coyote = 0;
        jumpsUsed = 1;
        velocity.y = 12.1;
      }
    }

    function updatePatrols(beforeY: number): void {
      for (const patrol of patrols) {
        if (!patrol.group.visible) continue;
        const phase = elapsed * (1.05 + opts.level * 0.12) + patrol.phase;
        patrol.group.position.x = Math.sin(phase) * (patrol.platform.piece[3] / 2 - 0.8);
        patrol.group.rotation.y = Math.cos(phase) > 0 ? Math.PI / 2 : -Math.PI / 2;
        const dx = position.x - patrol.platform.x - patrol.group.position.x;
        const dz = position.z - patrol.platform.piece[2] - patrol.group.position.z;
        if (Math.abs(dx) >= 0.7 || Math.abs(dz) >= 0.69) continue;
        const top = patrol.platform.y + 0.71;
        if (velocity.y < 0 && beforeY >= top - 0.06 && position.y <= top) {
          patrol.group.visible = false;
          position.y = top;
          velocity.y = 7.1;
          jumpsUsed = Math.min(jumpsUsed, 1);
          jumpHold = 0;
          canShortenJump = false;
        } else if (position.y < top && position.y + PLAYER_HEIGHT > patrol.platform.y
          && bumpCooldown <= 0) {
          const length = Math.hypot(dx, dz);
          velocity.x = length > 0.01 ? dx / length * 4 : 0;
          velocity.z = length > 0.01 ? dz / length * 4 : -4;
          velocity.y = 4.4;
          grounded = null;
          coyote = 0;
          jumpHold = 0;
          canShortenJump = false;
          bumpCooldown = 0.65;
        }
      }
    }

    function updatePickups(): void {
      for (const item of pickups) {
        if (!item.group.visible || !item.group.parent?.visible) continue;
        const local = item.group.position;
        const parent = item.group.parent.position;
        local.y = item.baseY + Math.sin(elapsed * 3 + item.phase) * 0.09;
        item.group.rotation.y = elapsed * (item.star ? 1.6 : 3.8) + item.phase;
        if (Math.abs(position.x - local.x - parent.x) > (item.star ? 0.65 : 0.52)
          || Math.abs(position.z - local.z - parent.z) > (item.star ? 0.65 : 0.52)
          || Math.abs(position.y + 0.58 - local.y - parent.y) > 0.72) continue;
        item.group.visible = false;
        if (item.star) stars++;
        else coins++;
        updateHud();
      }
    }

    function showEnd(result: 'win' | 'lose'): void {
      outcome = result;
      resetInputs();
      game.hidden = true;
      end.querySelector<HTMLElement>('h2')!.textContent = timed
        ? '¡Meta!'
        : result === 'win' ? '¡Nivel completado!' : 'Se acabaron las vidas';
      const record = timed && (!opts.bestTime || clock < opts.bestTime);
      end.querySelector<HTMLElement>('[data-score]')!.textContent = timed
        ? `Tiempo ${clock.toFixed(1)} s${record ? ' · ¡Nuevo récord!' : ''} · Monedas ${coins}`
        : `Monedas ${coins}/${totalCoins} · Estrellas ${stars}/3`;
      end.hidden = false;
      continueButton.focus({ preventScroll: true });
    }

    function simulate(): void {
      elapsed += STEP;
      bumpCooldown = Math.max(0, bumpCooldown - STEP);
      updatePlatforms();
      if (grounded?.active) {
        position.x += grounded.dx;
        position.y += grounded.dy;
        coyote = COYOTE_TIME;
      } else {
        grounded = null;
        coyote = Math.max(0, coyote - STEP);
      }

      const inputX = stickX + Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
      const inputZ = -stickY + Number(keys.has('KeyW')) - Number(keys.has('KeyS'));
      // El cronómetro arranca al primer movimiento o salto.
      if (timed) {
        if (!started && (inputX !== 0 || inputZ !== 0 || jumpBuffer > 0)) started = true;
        if (started) {
          clock += STEP;
          if (Math.floor(clock * 10) !== shownTenths) updateHud();
        }
      }
      const inputLength = Math.max(1, Math.hypot(inputX, inputZ));
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      const speed = 5.9 / inputLength;
      const blend = 1 - Math.exp(-(grounded ? 19 : 10) * STEP);
      velocity.x = THREE.MathUtils.lerp(velocity.x, (sin * inputZ - cos * inputX) * speed, blend);
      velocity.z = THREE.MathUtils.lerp(velocity.z, (cos * inputZ + sin * inputX) * speed, blend);

      if (jumpBuffer > 0 && (grounded || coyote > 0 || jumpsUsed < 2)) {
        const firstJump = Boolean(grounded) || coyote > 0;
        jumpsUsed = firstJump ? 1 : 2;
        if (velocity.y <= JUMP_SPEED) {
          velocity.y = JUMP_SPEED;
          jumpHold = 0.23;
          canShortenJump = true;
        }
        grounded = null;
        coyote = 0;
        jumpBuffer = 0;
      }

      const jumpHeld = jumpId !== null || keys.has('Space');
      if (!jumpHeld && canShortenJump) {
        velocity.y = Math.min(velocity.y, 4.5);
        jumpHold = 0;
        canShortenJump = false;
      }
      velocity.y -= (jumpHold > 0 && jumpHeld && velocity.y > 0 ? 12 : GRAVITY) * STEP;
      jumpHold = Math.max(0, jumpHold - STEP);
      if (jumpHold === 0) canShortenJump = false;
      jumpBuffer = Math.max(0, jumpBuffer - STEP);

      moveSideways('x');
      moveSideways('z');
      const beforeY = moveVertically();
      if (grounded) springOrMark(grounded);
      updatePatrols(beforeY);
      updatePickups();

      const floor = grounded;
      if (floor && floor.kind === 'goal' && Math.abs(position.x - floor.x) < 0.9
        && Math.abs(position.z - (floor.piece[2] + floor.piece[4] / 2 - 0.95)) < 0.9) {
        showEnd('win');
      } else if (position.y < -8 && timed) {
        // En la carrera no se pierden vidas: se vuelve a la última bandera.
        resetAtCheckpoint();
      } else if (position.y < -8) {
        lives--;
        updateHud();
        if (lives === 0) showEnd('lose');
        else resetAtCheckpoint();
      }
    }

    function draw(delta: number): void {
      const canvas = renderer.domElement;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width > 0 && height > 0 && camera.aspect !== width / height) {
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }

      const speed = Math.hypot(velocity.x, velocity.z);
      if (speed > 0.2) {
        const desiredFacing = Math.atan2(velocity.x, velocity.z);
        const difference = desiredFacing - facing;
        facing += Math.atan2(Math.sin(difference), Math.cos(difference))
          * (1 - Math.exp(-15 * delta));
      }
      stride += speed * delta * 2.6;
      const swing = Math.sin(stride) * Math.min(speed / 5.9, 1) * 0.66;
      const bob = grounded ? Math.abs(Math.sin(stride)) * Math.min(speed / 5.9, 1) * 0.055 : 0;
      avatar.position.copy(position);
      avatar.position.y += bob;
      avatar.rotation.y = facing;
      limbs[0]!.rotation.x = grounded ? swing : -0.4;
      limbs[1]!.rotation.x = grounded ? -swing : 0.4;
      limbs[2]!.rotation.x = grounded ? -swing : 0.34;
      limbs[3]!.rotation.x = grounded ? swing : -0.4;

      const blend = 1 - Math.exp(-9 * delta);
      yaw = THREE.MathUtils.lerp(yaw, targetYaw, blend);
      pitch = THREE.MathUtils.lerp(pitch, targetPitch, blend);
      const length = 6.1 * Math.cos(pitch);
      desiredCamera.set(
        position.x - Math.sin(yaw) * length,
        position.y + 0.8 + 6.1 * Math.sin(pitch),
        position.z - Math.cos(yaw) * length,
      );
      if (snapCamera) camera.position.copy(desiredCamera);
      else camera.position.lerp(desiredCamera, blend);
      snapCamera = false;
      cameraTarget.set(
        position.x + Math.sin(yaw) * 0.65,
        position.y + 0.8,
        position.z + Math.cos(yaw) * 0.65,
      );
      camera.lookAt(cameraTarget);
      renderer.render(scene, camera);
    }

    const signal = listeners.signal;
    function updateStick(event: PointerEvent): void {
      const bounds = stick.getBoundingClientRect();
      const x = event.clientX - bounds.left - bounds.width / 2;
      const y = event.clientY - bounds.top - bounds.height / 2;
      const limit = Math.max(34, Math.hypot(x, y));
      stickX = x / limit;
      stickY = y / limit;
      thumb.style.transform = `translate(${stickX * 34}px, ${stickY * 34}px)`;
    }

    stick.addEventListener('pointerdown', (event) => {
      if (stickId !== null || event.button !== 0) return;
      stickId = event.pointerId;
      stick.setPointerCapture(stickId);
      updateStick(event);
    }, { signal });
    stick.addEventListener('pointermove', (event) => {
      if (event.pointerId === stickId) updateStick(event);
    }, { signal });
    function releaseStick(event: PointerEvent): void {
      if (event.pointerId !== stickId) return;
      stickId = null;
      stickX = 0;
      stickY = 0;
      thumb.style.transform = '';
    }

    look.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || lookId !== null
        || (event.pointerType === 'touch' && event.clientX < window.innerWidth * 0.5)) return;
      lookId = event.pointerId;
      lookX = event.clientX;
      lookY = event.clientY;
      look.setPointerCapture(lookId);
    }, { signal });
    look.addEventListener('pointermove', (event) => {
      if (event.pointerId !== lookId) return;
      targetYaw += (event.clientX - lookX) * 0.008;
      targetPitch = THREE.MathUtils.clamp(targetPitch - (event.clientY - lookY) * 0.005, 0.28, 1.03);
      lookX = event.clientX;
      lookY = event.clientY;
    }, { signal });
    function releaseLook(event: PointerEvent): void {
      if (event.pointerId === lookId) lookId = null;
    }

    jump.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || jumpId !== null) return;
      jumpId = event.pointerId;
      jump.setPointerCapture(jumpId);
      jumpBuffer = 0.12;
    }, { signal });
    jump.addEventListener('click', (event) => {
      if (event.detail === 0 && outcome === null) jumpBuffer = 0.12;
    }, { signal });
    function releaseJump(event: PointerEvent): void {
      if (event.pointerId === jumpId) jumpId = null;
    }

    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      stick.addEventListener(name, releaseStick, { signal });
      look.addEventListener(name, releaseLook, { signal });
      jump.addEventListener(name, releaseJump, { signal });
    }
    overlay.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
    window.addEventListener('blur', resetInputs, { signal });
    document.addEventListener('visibilitychange', resetInputs, { signal });

    debugHook('__apolisChapter', {
      // Pruebas: estado para que un bot decida cuándo saltar (la entrada va por toques).
      state: () => ({
        x: position.x, y: position.y, z: position.z, vy: velocity.y, yaw,
        grounded: grounded ? route.indexOf(grounded) : -2, onWall: grounded ? walls.indexOf(grounded) : -1,
        jumpsUsed, lives, coins, stars, outcome, elapsed, clock,
        route: route.map((p) => ({ x: p.x, y: p.y, z: p.piece[2], w: p.piece[3], d: p.piece[4], kind: p.kind, active: p.active, fall: p.fallTime })),
        walls: walls.map((p) => ({ x: p.x, y: p.y, z: p.piece[2], w: p.piece[3], d: p.piece[4] })),
        patrols: patrols.map((q) => ({ i: route.indexOf(q.platform), x: q.platform.x + q.group.position.x, z: q.platform.piece[2] + q.group.position.z, alive: q.group.visible })),
      }),
      // Pruebas: deja al jugador encima de la meta para comprobar el final.
      goal: () => {
        const g = platforms.find((p) => p.kind === 'goal');
        if (!g) return;
        position.set(g.x, g.y + 0.5, g.piece[2] + g.piece[4] / 2 - 0.95);
        velocity.set(0, 0, 0);
      },
    });
    return await new Promise<Report>((resolve, reject) => {
      function finish(result: Outcome): void {
        resolve({ result, coins, stars, time: clock });
      }

      exit.addEventListener('click', () => finish('quit'), { signal });
      continueButton.addEventListener('click', () => {
        if (outcome) finish(outcome);
      }, { signal });
      window.addEventListener('keydown', (event) => {
        if (event.code === 'Escape') {
          event.preventDefault();
          finish(outcome ?? 'quit');
          return;
        }
        if (outcome !== null || (!movementKeys.has(event.code) && event.code !== 'Space')) return;
        event.preventDefault();
        if (event.code === 'Space' && !keys.has('Space') && !event.repeat) jumpBuffer = 0.12;
        keys.add(event.code);
      }, { signal });
      window.addEventListener('keyup', (event) => {
        if (keys.delete(event.code)) event.preventDefault();
      }, { signal });

      updateHud();
      document.body.append(overlay);
      exit.focus({ preventScroll: true });
      draw(0);

      let lastTime: number | undefined;
      let accumulator = 0;
      ownsLoop = true;
      renderer.setAnimationLoop((time) => {
        if (outcome !== null || document.hidden) {
          lastTime = undefined;
          accumulator = 0;
          return;
        }
        try {
          const delta = lastTime === undefined ? 0 : Math.min(Math.max((time - lastTime) / 1000, 0), 0.05);
          lastTime = time;
          accumulator += delta;
          while (accumulator >= STEP && outcome === null) {
            simulate();
            accumulator -= STEP;
          }
          draw(delta);
        } catch (error) {
          reject(error);
        }
      });
    });
  } finally {
    debugHook('__apolisChapter', null);
    if (ownsLoop) renderer.setAnimationLoop(null);
    const restoreFocus = overlay.contains(document.activeElement);
    listeners.abort();
    overlay.remove();
    if (restoreFocus && previousFocus instanceof HTMLElement && previousFocus.isConnected) {
      previousFocus.focus({ preventScroll: true });
    }
    scene.clear();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
  }
}
