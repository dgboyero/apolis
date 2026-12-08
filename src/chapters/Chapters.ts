import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { bindTap } from '../economy/EconomyPanel';
import { addContextButton } from '../ui/ContextActions';
import { Block } from '../world/blocks';
import { HEIGHT, SIZE_X, SIZE_Z, WATER_LEVEL } from '../world/World';

// Capítulos de otros géneros: se entra por un portal del mundo o desde el menú de capítulos.
export type ChapterKind = 'mines' | 'platform' | 'rpg' | 'treasure' | 'race' | 'build' | 'expedition' | 'mini';

export interface ChapterChoice {
  kind: ChapterKind;
  level: number;
  id?: string; // minijuego v2 (src/mini/catalog.ts), con 'id:parte' para entrar en una parte
}

// Filas extra del libro (minijuegos v2). Las pone main con setChapterExtras.
let extraRows: () => Array<[string, ChapterChoice, boolean]> = () => [];
export function setChapterExtras(fn: () => Array<[string, ChapterChoice, boolean]>): void {
  extraRows = fn;
}

interface PortalDef {
  kind: ChapterKind;
  title: string;
  emoji: string;
  frame: Block;
  color: number;
}

const PORTALS: PortalDef[] = [
  { kind: 'mines', title: 'Minas', emoji: '⛏️', frame: Block.DungeonBrick, color: 0x7b5cff },
  { kind: 'platform', title: 'Saltos', emoji: '🏃', frame: Block.Gold, color: 0x2ec4f0 },
  { kind: 'rpg', title: 'Aventura', emoji: '🗡️', frame: Block.Planks, color: 0x3ddc84 },
];

const PROGRESS_KEY = 'apolis.chapters';
// Distancia para que salga «Entrar»: algo más amplia para que el niño no tenga que pegarse al marco.
const NEAR = 3;

export interface ChapterProgress {
  platform: number; // último nivel de saltos ganado (0 a 3)
  rpg: number; // último capítulo de aventura ganado (0 a 2)
}

export function loadProgress(): ChapterProgress {
  try {
    const raw = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}') as Partial<ChapterProgress>;
    const clamp = (v: unknown, max: number) => (typeof v === 'number' ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
    return { platform: clamp(raw.platform, 3), rpg: clamp(raw.rpg, 2) };
  } catch {
    return { platform: 0, rpg: 0 };
  }
}

export function saveProgress(p: ChapterProgress): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
  } catch {
    // Sin guardado se puede jugar igual.
  }
}

// Medallas de los retos de construcción para el libro (se guardan en BuildChallenges).
function buildMedals(): string {
  try {
    const raw = JSON.parse(localStorage.getItem('apolis.medals') ?? '{}') as Record<string, unknown>;
    const n = Object.keys(raw ?? {}).filter((k) => k.startsWith('build.')).length;
    return n ? ` 🏅${n}` : '';
  } catch {
    return '';
  }
}

// Posición guardada de los portales: [x, y, z] de cada uno.
// Entradas extra del libro que ponen otros módulos (por ejemplo la fiesta de la estación).
export const chapterExtras: Array<{ id: string; label: () => string; run: () => void }> = [];

export type PortalsSave = Array<[number, number, number]>;

const CHAPTER_ART: Record<string, string> = {
  mines: 'cap-minas', platform: 'cap-saltos', rpg: 'cap-aventura', race: 'cap-carrera', treasure: 'cap-tesoro', build: 'cap-retos',
};

export class Chapters {
  private readonly group = new THREE.Group();
  private readonly surfaces: THREE.Mesh[] = [];
  private spots: THREE.Vector3[] = [];
  private readonly enterBtn: HTMLButtonElement;
  private readonly menuBtn: HTMLButtonElement;
  private readonly menu: HTMLDivElement;
  private nearKind: ChapterKind | null = null;
  private time = 0;

  constructor(private readonly ctx: GameContext, private readonly launch: (choice: ChapterChoice) => void) {
    ctx.scene.add(this.group);

    this.enterBtn = document.createElement('button');
    this.enterBtn.type = 'button';
    this.enterBtn.className = 'chapter-enter';
    this.enterBtn.hidden = true;
    this.enterBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.nearKind) this.launch({ kind: this.nearKind, level: this.nextLevel(this.nearKind) });
    });

    this.menuBtn = document.createElement('button');
    this.menuBtn.type = 'button';
    this.menuBtn.className = 'chapter-menu-btn';
    this.menuBtn.textContent = '📖';
    this.menuBtn.setAttribute('aria-label', 'Capítulos');
    this.menuBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggleMenu();
    });

    this.menu = document.createElement('div');
    this.menu.className = 'chapter-menu';
    this.menu.hidden = true;
    addContextButton(ctx.hud, this.enterBtn);
    ctx.hud.append(this.menuBtn, this.menu);
    injectStyles();
  }

  get isMenuOpen(): boolean {
    return !this.menu.hidden;
  }

  // Siguiente nivel sin ganar (o el último si ya están todos).
  nextLevel(kind: ChapterKind): number {
    const p = loadProgress();
    if (kind === 'platform') return Math.min(3, p.platform + 1);
    if (kind === 'rpg') return Math.min(2, p.rpg + 1);
    return 1;
  }

  // Construye los portales una vez por mundo cerca del punto de inicio.
  build(): void {
    const site = this.findSite();
    if (!site) return;
    const { world } = this.ctx;
    const [sx, sy, sz] = site;
    // Explanada de 19 x 5 bloques con hierba y aire encima.
    for (let x = sx - 9; x <= sx + 9; x++) {
      for (let z = sz - 2; z <= sz + 2; z++) {
        for (let y = sy - 3; y < sy; y++) world.set(x, y, z, y === sy - 1 ? Block.Grass : Block.Dirt, false);
        for (let y = sy; y < Math.min(HEIGHT, sy + 7); y++) world.set(x, y, z, Block.Air, false);
      }
    }
    this.addSteps(sx, sy, sz, true);
    this.spots = PORTALS.map((def, i) => {
      const px = sx - 6 + i * 6;
      // Marco de 5 de ancho y 5 de alto, hueco de 3 x 4.
      for (let dx = -2; dx <= 2; dx++) {
        for (let dy = 0; dy <= 4; dy++) {
          const edge = Math.abs(dx) === 2 || dy === 4;
          world.set(px + dx, sy + dy, sz, edge ? def.frame : Block.Air, false);
        }
      }
      return new THREE.Vector3(px + 0.5, sy, sz + 0.5);
    });
    // Aviso único de «todo el mundo cambió» para rehacer la malla.
    world.notifyAll();
    this.makeSurfaces();
  }

  // Escalones alrededor de la explanada: podía quedar dos bloques por encima del terreno y no se podía subir andando.
  // Rellena huecos y, en un mundo nuevo (carve), también rebaja lo que quede muy alto alrededor.
  // En partidas guardadas solo rellena, para no romper nada que haya construido el niño. Devuelve si ha cambiado algo.
  private addSteps(sx: number, sy: number, sz: number, carve = false): boolean {
    const { world } = this.ctx;
    let changed = false;
    for (let x = sx - 12; x <= sx + 12; x++) {
      for (let z = sz - 5; z <= sz + 5; z++) {
        const d = Math.max(Math.max(0, Math.abs(x - sx) - 9), Math.max(0, Math.abs(z - sz) - 2));
        if (d === 0 || x < 1 || z < 1 || x >= SIZE_X - 1 || z >= SIZE_Z - 1) continue;
        const want = sy - d;
        const h = world.surfaceHeight(x, z);
        if (carve && h > sy + d) {
          for (let y = sy + d; y < Math.min(HEIGHT, h); y++) world.set(x, y, z, Block.Air, false);
          world.set(x, sy + d - 1, z, Block.Grass, false);
          changed = true;
          continue;
        }
        if (h >= want) continue;
        for (let y = Math.max(1, h - 1); y < want; y++) world.set(x, y, z, y === want - 1 ? Block.Grass : Block.Dirt, false);
        changed = true;
      }
    }
    return changed;
  }

  restore(data: unknown): boolean {
    if (!Array.isArray(data) || data.length !== PORTALS.length) return false;
    const spots: THREE.Vector3[] = [];
    for (const p of data) {
      if (!Array.isArray(p) || p.length !== 3 || !p.every((n) => Number.isFinite(n))) return false;
      spots.push(new THREE.Vector3(p[0], p[1], p[2]));
    }
    this.spots = spots;
    // Mundos guardados antes de los escalones: se añaden ahora (el primer portal está 6 a la izquierda del centro).
    const [first] = spots;
    if (first && this.addSteps(Math.round(first.x - 0.5) + 6, Math.round(first.y), Math.round(first.z - 0.5))) {
      this.ctx.world.notifyAll();
    }
    this.makeSurfaces();
    return true;
  }

  serialize(): PortalsSave {
    return this.spots.map((s) => [s.x, s.y, s.z]);
  }

  update(dt: number, enabled: boolean): void {
    this.time += dt;
    this.surfaces.forEach((m, i) => {
      (m.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(this.time * 3 + i) * 0.15;
    });
    const pos = this.ctx.player.pos;
    let near: ChapterKind | null = null;
    if (enabled) {
      this.spots.forEach((s, i) => {
        const dx = pos.x - s.x, dz = pos.z - s.z;
        if (dx * dx + dz * dz < NEAR * NEAR && Math.abs(pos.y - s.y) < 3) near = PORTALS[i].kind;
      });
    }
    if (near !== this.nearKind) {
      this.nearKind = near;
      const def = PORTALS.find((p) => p.kind === near);
      if (def) this.enterBtn.textContent = `${def.emoji} Entrar: ${def.title}`;
      this.enterBtn.hidden = !def;
    }
    this.menuBtn.hidden = !enabled && !this.isMenuOpen;
  }

  private toggleMenu(): void {
    if (!this.menu.hidden) {
      this.menu.hidden = true;
      return;
    }
    const p = loadProgress();
    const rows: Array<[string, ChapterChoice, boolean]> = [
      ['⛏️ Minas', { kind: 'mines', level: 1 }, true],
      ['🏃 Saltos 1', { kind: 'platform', level: 1 }, true],
      ['🏃 Saltos 2', { kind: 'platform', level: 2 }, p.platform >= 1],
      ['🏃 Saltos 3', { kind: 'platform', level: 3 }, p.platform >= 2],
      ['🗡️ Aventura 1', { kind: 'rpg', level: 1 }, true],
      ['🗡️ Aventura 2', { kind: 'rpg', level: 2 }, p.rpg >= 1],
      ['🏁 Carrera', { kind: 'race', level: 1 }, true],
      ['🌲 Expedición', { kind: 'expedition', level: 1 }, true],
      ['🗺️ Búsqueda del tesoro', { kind: 'treasure', level: 1 }, true],
      [`🏗️ Retos de construcción${buildMedals()}`, { kind: 'build', level: 1 }, true],
      ...extraRows(),
    ];
    this.menu.innerHTML = '<h2>Capítulos</h2>';
    for (const [label, choice, open] of rows) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = open ? label : `🔒 ${label.slice(label.indexOf(' ') + 1)}`;
      b.disabled = !open;
      // Ilustración de cada capítulo (public/arte, generadas en v0.9).
      const art = CHAPTER_ART[choice.kind];
      if (art) {
        b.classList.add('chapter-art');
        b.style.backgroundImage = `linear-gradient(90deg,rgba(10,14,30,.82),rgba(10,14,30,.35)),url(arte/${art}.webp)`;
      }
      // Al levantar el dedo sin deslizar: así se puede mover el libro empezando encima de un capítulo.
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      bindTap(b, () => {
        if (this.menu.hidden) return;
        this.menu.hidden = true;
        this.launch(choice);
      });
      this.menu.appendChild(b);
    }
    for (const extra of chapterExtras) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = extra.label();
      b.dataset.chapterExtra = extra.id;
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      bindTap(b, () => {
        if (this.menu.hidden) return;
        this.menu.hidden = true;
        extra.run();
      });
      this.menu.appendChild(b);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Cerrar';
    close.className = 'chapter-close';
    close.addEventListener('pointerdown', (e) => e.stopPropagation());
    bindTap(close, () => (this.menu.hidden = true));
    this.menu.appendChild(close);
    this.menu.hidden = false;
    this.menu.scrollTop = 0;
  }

  private makeSurfaces(): void {
    this.group.clear();
    this.surfaces.length = 0;
    this.spots.forEach((s, i) => {
      const def = PORTALS[i];
      const mat = new THREE.MeshBasicMaterial({
        color: def.color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false,
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(3, 4), mat);
      plane.position.set(s.x, s.y + 2, s.z);
      this.group.add(plane);
      this.surfaces.push(plane);
      const label = makeLabel(`${def.emoji} ${def.title}`);
      label.position.set(s.x, s.y + 5.8, s.z);
      this.group.add(label);
    });
  }

  // Busca una zona llana y seca cerca del inicio para la fila de portales.
  // Sitio para la explanada de portales cerca del centro. Primero el más limpio y, si no hay (el mundo de v0.9
  // es más bajo y con más árboles), uno aceptable: la explanada ya despeja y rellena lo que haga falta.
  private findSite(): [number, number, number] | null {
    return this.scanSite(false) ?? this.scanSite(true);
  }

  private scanSite(relaxed: boolean): [number, number, number] | null {
    const { world } = this.ctx;
    const cx = Math.floor(SIZE_X / 2), cz = Math.floor(SIZE_Z / 2);
    for (let r = 16; r <= (relaxed ? 96 : 60); r += 4) {
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const x = Math.round(cx + Math.cos(ang) * r), z = Math.round(cz + Math.sin(ang) * r);
        if (x < 12 || z < 6 || x > SIZE_X - 12 || z > SIZE_Z - 6) continue;
        let min = HEIGHT, max = 0, ok = true;
        for (let dx = -9; dx <= 9 && ok; dx++) {
          for (let dz = -2; dz <= 2; dz++) {
            const h = world.surfaceHeight(x + dx, z + dz);
            const top = world.get(x + dx, h - 1, z + dz);
            const bad = top === Block.Water || top === Block.Planks || top === Block.DungeonBrick ||
              (!relaxed && (h <= WATER_LEVEL || top === Block.Leaves || top === Block.Wood));
            if (h < WATER_LEVEL || bad) { ok = false; break; }
            min = Math.min(min, h);
            max = Math.max(max, h);
          }
        }
        if (ok && max - min <= (relaxed ? 5 : 2) && max + 7 < HEIGHT) return [x, relaxed ? min + 1 : max, z];
      }
    }
    return null;
  }
}

function makeLabel(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const g = canvas.getContext('2d')!;
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#fff';
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 34);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthWrite: false }));
  sprite.scale.set(4, 1, 1);
  return sprite;
}

function injectStyles(): void {
  if (document.getElementById('chapter-styles')) return;
  const style = document.createElement('style');
  style.id = 'chapter-styles';
  style.textContent = `
    .chapter-enter{position:absolute;bottom:170px;left:50%;transform:translateX(-50%);min-height:56px;min-width:180px;
      padding:0 20px;border-radius:16px;border:3px solid #fff;background:#7b5cff;color:#fff;font-size:20px;font-weight:700;pointer-events:auto}
    .chapter-menu-btn{position:absolute;top:120px;left:12px;width:56px;height:56px;border-radius:14px;border:2px solid #fff;
      background:rgba(0,0,0,.45);color:#fff;font-size:28px;pointer-events:auto}
    .chapter-menu{position:absolute;inset:0;margin:auto;width:min(92vw,420px);height:max-content;max-height:90vh;overflow:auto;
      display:flex;flex-direction:column;gap:8px;padding:16px;border-radius:18px;background:rgba(20,24,40,.94);color:#fff;pointer-events:auto;z-index:20;
      touch-action:pan-y;overscroll-behavior:contain}
    .chapter-menu[hidden]{display:none}
    .chapter-menu h2{margin:0 0 6px;text-align:center}
    .chapter-menu button{min-height:52px;border-radius:12px;border:0;font-size:19px;font-weight:700;background:#3d5afe;color:#fff}
    .chapter-menu button:disabled{background:#555;color:#bbb}
    .chapter-menu .chapter-close{background:#777;position:sticky;bottom:-12px;z-index:1;box-shadow:0 -6px 12px rgba(20,24,40,.9)}
    /* Con el libro abierto no se juega: joystick y botones se ocultan para que no queden encima de las opciones */
    body:has(.chapter-menu:not([hidden])) #touch{visibility:hidden}
    .chapter-menu .chapter-art{background-size:cover;background-position:center;text-align:left;padding:0 14px;
      text-shadow:0 1px 3px #000;border:2px solid rgba(255,255,255,.55)}
    .chapter-menu .chapter-art:disabled{filter:grayscale(1) brightness(.7)}
    @media (max-height:500px){.chapter-menu{display:grid;grid-template-columns:1fr 1fr}.chapter-menu h2,.chapter-menu .chapter-close{grid-column:1/-1}}
    /* Móvil en horizontal: tres columnas para que quepan todos y el botón Cerrar sin desplazar. */
    @media (max-height:500px) and (min-width:640px){.chapter-menu{width:min(94vw,640px);grid-template-columns:1fr 1fr 1fr;padding:12px}
      .chapter-menu button{font-size:17px;padding:0 6px}}
  `;
  document.head.appendChild(style);
}
