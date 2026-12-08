import * as THREE from 'three';
import { createNameSprite } from './NpcModel';

// David, el padre: modelo de cubos con cara pixelada hecha en canvas.
// Pelo oscuro peinado hacia atrás con raya, americana azul marino y camisa blanca abierta.
// Geometrías, materiales y texturas se crean una sola vez y se comparten.

const SKIN = '#ebbb98';
const HAIR = 0x1b130e;
const HAIR_HI = 0x231912;
const NAVY = 0x1d2846;
const TROUSERS = 0x24272f;
const SHOES = 0x2a1a12;

// Rejilla de la cara (26 x 32). Cada letra es un color de PALETTE.
const FACE_SMILE = [
  'hhhhhhhhhhhhhhhhhhhhhhhhhh',
  'hhhhhhhhhhhhhhhhhhhhhhhhhh',
  'hhhhHhhhhhhhhhhhhHhhhhhhhh',
  'hhhhhhhhhhhhhhhhhhhhhhhhhh',
  'hhh...hhhhhhhhhhhhhh...hhh',
  'hh.....hhhhhhhhhhhh.....hh',
  'hh......................hh',
  'hh......................hh',
  'hh......................hh',
  'hh......................hh',
  'hh......................hh',
  'hh......................hh',
  'h...eeeeeee....eeeeeee...h',
  'h....eeeeee....eeeeee....h',
  'h........................h',
  'h....kkkkk......kkkkk....h',
  'h....wipLw......wipLw....h',
  'h.....sss........sss.....h',
  's............s...........s',
  's............s...........s',
  's....c.....nssn.....c....s',
  'sb..s..bbbbbbbbbbbb..s..bs',
  'sb.s.mbbbbbbbbbbbbbbm.s.bs',
  'Bb.s..mttttttttttttm..s.bB',
  'Bbb....mttttttttttm....bbB',
  'Bbbb....rrrrrrrrrr....bbbB',
  'BBbbb....bbbbbbbb....bbbBB',
  'BBbbbbbbb.bbbbbb.bbbbbbbBB',
  'BBBbbbbbbbbbbbbbbbbbbbbBBB',
  'BBBBbbbbbbbbbbbbbbbbbbBBBB',
  'BBBBBbbbbbbbbbbbbbbbbBBBBB',
  'sBBBBBBbbbbbbbbbbbbBBBBBBs',
];

// Boca abierta al hablar (filas 22 a 25).
const FACE_TALK_MOUTH = [
  'sb.s.mbbbbbbbbbbbbbbm.s.bs',
  'Bb.s..mttttttttttttm..s.bB',
  'Bbb....mmmmmmmmmmmm....bbB',
  'Bbbb....rrrrrrrrrr....bbbB',
];

// Regañando: cejas fruncidas y boca recta (filas 12, 13 y 22 a 25).
const FACE_SCOLD_BROWS = ['h...eeee..........eeee...h', 'h.......eeee....eeee.....h'];
const FACE_SCOLD_MOUTH = [
  'sb.s...bbbbbbbbbbbb...s.bs',
  'Bb.s....mmmmmmmmmm....s.bB',
  'Bbb......rrrrrrrr......bbB',
  'Bbbb..................bbbB',
];

const PALETTE: Record<string, string> = {
  '.': SKIN,
  h: '#1b130e',
  H: '#33261c',
  s: '#dba585',
  c: '#eeae96',
  e: '#21160f',
  k: '#7a4b37',
  w: '#f3eee8',
  i: '#6a3d1c',
  p: '#26140a',
  L: '#ffffff',
  n: '#9a5f4a',
  m: '#5b2522',
  t: '#fdfcf7',
  r: '#c4766a',
  b: '#d6a88b',
  B: '#c99c84',
};
// Tono alterno para el tramado de la barba de pocos días.
const DITHER: Record<string, string> = { b: '#e4b394', B: '#d5a78b' };

function drawGrid(ctx: CanvasRenderingContext2D, rows: readonly string[], ox = 0, oy = 0): void {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const alt = DITHER[ch];
      ctx.fillStyle = alt && (x + y) % 2 === 0 ? alt : (PALETTE[ch] ?? SKIN);
      ctx.fillRect(ox + x, oy + y, 1, 1);
    }
  }
}

function faceRows(kind: 'smile' | 'talk' | 'scold'): string[] {
  const rows = FACE_SMILE.slice();
  if (kind === 'talk') {
    rows.splice(22, 4, ...FACE_TALK_MOUTH);
  } else if (kind === 'scold') {
    rows.splice(12, 2, ...FACE_SCOLD_BROWS);
    rows.splice(22, 4, ...FACE_SCOLD_MOUTH);
  }
  return rows;
}

export function pixelTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function faceTexture(kind: 'smile' | 'talk' | 'scold'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(26, 32);
  drawGrid(ctx, faceRows(kind));
  return pixelTexture(canvas);
}

// Lateral de la cabeza (22 x 26). Columna 0 es la frente si mirror es false.
function headSideTexture(mirror: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(22, 26);
  if (mirror) {
    ctx.translate(22, 0);
    ctx.scale(-1, 1);
  }
  const fill = (c: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  fill(SKIN, 0, 0, 22, 26);
  // Pelo: arriba, entrada en la sien, patilla corta y nuca.
  fill(PALETTE.h, 0, 0, 22, 4);
  fill(PALETTE.h, 4, 4, 18, 3);
  fill(PALETTE.h, 6, 7, 16, 2);
  fill(PALETTE.h, 7, 9, 2, 5);
  fill(PALETTE.h, 15, 9, 7, 5);
  fill(PALETTE.h, 17, 14, 5, 1);
  fill(PALETTE.H, 3, 1, 12, 1);
  // Barba de pocos días en la mandíbula.
  for (let y = 18; y < 26; y++) {
    for (let x = 0; x < 13 - Math.max(0, y - 21); x++) {
      if (x < 2 && y < 21) continue;
      fill((x + y) % 2 === 0 ? DITHER.B : PALETTE.B, x, y, 1, 1);
    }
  }
  fill(PALETTE.s, 0, 17, 1, 9);
  return pixelTexture(canvas);
}

// Nuca: pelo corto arriba y piel abajo (22 x 26).
function headBackTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(22, 26);
  ctx.fillStyle = SKIN;
  ctx.fillRect(0, 0, 22, 26);
  ctx.fillStyle = PALETTE.h;
  ctx.fillRect(0, 0, 22, 19);
  ctx.fillRect(2, 19, 18, 1);
  ctx.fillStyle = PALETTE.H;
  ctx.fillRect(4, 2, 14, 1);
  return pixelTexture(canvas);
}

// Pecho: americana con solapas en V, camisa blanca abierta y botones (28 x 35).
function torsoFrontTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(28, 35);
  const navy = '#1d2846';
  const navyAlt = '#212d4e';
  const lapel = '#2a3a63';
  const lapelEdge = '#121a30';
  for (let y = 0; y < 35; y++) {
    for (let x = 0; x < 28; x++) {
      ctx.fillStyle = (x * 3 + y) % 4 === 0 ? navyAlt : navy;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const px = (c: string, x: number, y: number) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, 1, 1);
  };
  // V de la camisa: de 18 de ancho arriba a 2 en la fila 24.
  const vBottom = 24;
  for (let y = 0; y <= vBottom; y++) {
    const half = Math.max(1, Math.round(9 - (y * 8) / vBottom));
    const l = 14 - half;
    const r = 14 + half - 1;
    // Cuello abierto: piel en el centro y borde del cuello de la camisa con sombra.
    const open = 4.5 - y / 2;
    for (let x = l; x <= r; x++) {
      const d = Math.abs(x - 13.5);
      px(d <= open ? SKIN : d <= open + 1 && y < 10 ? '#cfccc3' : '#f7f6f2', x, y);
    }
    // Solapas: franja más clara fuera de la V con borde oscuro.
    for (let k = 1; k <= 3; k++) {
      if (l - k >= 0) px(k === 3 ? lapelEdge : lapel, l - k, y);
      if (r + k < 28) px(k === 3 ? lapelEdge : lapel, r + k, y);
    }
  }
  // Muesca de la solapa.
  px(navy, 3, 7);
  px(navy, 24, 7);
  px(lapelEdge, 4, 8);
  px(lapelEdge, 23, 8);
  // Cuello de la camisa con sombra y botones.
  px('#d9d7d0', 10, 3);
  px('#d9d7d0', 17, 3);
  px('#ece8dc', 13, 10);
  px('#ece8dc', 14, 17);
  // Cierre y botón de la americana.
  for (let y = vBottom + 1; y < 35; y++) px(lapelEdge, 14, y);
  px('#0f1424', 13, 27);
  px('#0f1424', 13, 31);
  // Bolsillo de pecho y bolsillos bajos.
  for (let x = 19; x < 24; x++) px(lapelEdge, x, 13);
  for (let x = 3; x < 9; x++) px(lapelEdge, x, 28);
  for (let x = 19; x < 25; x++) px(lapelEdge, x, 28);
  return pixelTexture(canvas);
}

// Parte de arriba del torso: hombros azules y hueco del cuello.
function torsoTopTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(28, 16);
  ctx.fillStyle = '#1d2846';
  ctx.fillRect(0, 0, 28, 16);
  ctx.fillStyle = '#f7f6f2';
  ctx.fillRect(9, 3, 10, 13);
  ctx.fillStyle = SKIN;
  ctx.fillRect(10, 4, 8, 8);
  return pixelTexture(canvas);
}

// Retrato pixelado de David para botones y avisos (el walkie de la mochila).
export function createDavidPortrait(cssSize = 30): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(30, 36);
  ctx.fillStyle = '#b9dcf5';
  ctx.fillRect(0, 0, 30, 36);
  // Volumen del pelo por encima de la cara.
  ctx.fillStyle = PALETTE.h;
  ctx.fillRect(3, 1, 24, 3);
  ctx.fillRect(7, 0, 19, 1);
  ctx.fillStyle = PALETTE.H;
  ctx.fillRect(9, 1, 14, 1);
  ctx.fillStyle = '#26140a';
  ctx.fillRect(8, 1, 1, 3);
  // Orejas.
  ctx.fillStyle = '#e2a787';
  ctx.fillRect(0, 15, 2, 6);
  ctx.fillRect(28, 15, 2, 6);
  drawGrid(ctx, faceRows('smile'), 2, 4);
  canvas.style.width = `${cssSize}px`;
  canvas.style.height = `${Math.round((cssSize * 36) / 30)}px`;
  canvas.style.imageRendering = 'pixelated';
  canvas.style.verticalAlign = 'middle';
  canvas.style.marginRight = '8px';
  canvas.style.borderRadius = '6px';
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}

interface Shared {
  geo: Record<string, THREE.BufferGeometry>;
  mat: Record<string, THREE.Material>;
  headMats: THREE.Material[];
  faceSmile: THREE.Material;
  faceTalk: THREE.Material;
  faceScold: THREE.Material;
}

let shared: Shared | null = null;

// Cabeza algo alargada con la mandíbula estrechada en la parte de abajo.
function headGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.42, 0.52, 0.44, 1, 2, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < -0.2) {
      pos.setX(i, pos.getX(i) * 0.8);
      pos.setZ(i, pos.getZ(i) * 0.9);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function getShared(): Shared {
  if (shared) return shared;
  const lambert = (color: number) => new THREE.MeshLambertMaterial({ color });
  const mapped = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map });
  const skin = new THREE.MeshLambertMaterial({ color: SKIN });
  const hair = lambert(HAIR);
  const faceSmile = mapped(faceTexture('smile'));
  const faceTalk = mapped(faceTexture('talk'));
  const faceScold = mapped(faceTexture('scold'));
  const navy = lambert(NAVY);
  // Orden de caras de BoxGeometry: +x, -x, +y, -y, +z, -z.
  const headMats = [mapped(headSideTexture(false)), mapped(headSideTexture(true)), hair, skin, faceSmile, mapped(headBackTexture())];
  shared = {
    geo: {
      head: headGeometry(),
      hairCap: new THREE.BoxGeometry(0.45, 0.07, 0.47),
      hairMain: new THREE.BoxGeometry(0.4, 0.05, 0.42),
      hairTop: new THREE.BoxGeometry(0.3, 0.04, 0.34),
      hairQuiff: new THREE.BoxGeometry(0.38, 0.06, 0.1),
      hairLeft: new THREE.BoxGeometry(0.06, 0.04, 0.43),
      hairSide: new THREE.BoxGeometry(0.03, 0.17, 0.34),
      hairBack: new THREE.BoxGeometry(0.44, 0.26, 0.03),
      ear: new THREE.BoxGeometry(0.05, 0.15, 0.1),
      neck: new THREE.BoxGeometry(0.17, 0.12, 0.17),
      torso: new THREE.BoxGeometry(0.56, 0.7, 0.32),
      collar: new THREE.BoxGeometry(0.03, 0.09, 0.17),
      nose: new THREE.BoxGeometry(0.05, 0.09, 0.04),
      sleeve: new THREE.BoxGeometry(0.17, 0.58, 0.18),
      cuff: new THREE.BoxGeometry(0.175, 0.035, 0.175),
      hand: new THREE.BoxGeometry(0.14, 0.13, 0.15),
      finger: new THREE.BoxGeometry(0.04, 0.12, 0.045),
      leg: new THREE.BoxGeometry(0.23, 0.62, 0.24),
      shoe: new THREE.BoxGeometry(0.24, 0.1, 0.33),
      loLegs: new THREE.BoxGeometry(0.5, 0.72, 0.26),
      loBody: new THREE.BoxGeometry(0.6, 0.74, 0.34),
      loHead: new THREE.BoxGeometry(0.44, 0.66, 0.46),
    },
    mat: {
      skin,
      ear: lambert(0xe2a787),
      hair,
      hairHi: lambert(HAIR_HI),
      navy,
      white: lambert(0xf7f6f2),
      trousers: lambert(TROUSERS),
      shoes: lambert(SHOES),
      torso: new THREE.MeshLambertMaterial({ color: NAVY }),
      torsoFront: mapped(torsoFrontTexture()),
      torsoTop: mapped(torsoTopTexture()),
    },
    headMats,
    faceSmile,
    faceTalk,
    faceScold,
  };
  return shared;
}

type Gesture = 'none' | 'scold' | 'wave';

// Misma forma de uso que NpcModel: group, animateWalk y además tick para gestos, habla y respiración.
export class DavidModel {
  readonly group = new THREE.Group();
  private readonly lod = new THREE.LOD();
  private readonly body = new THREE.Group();
  private readonly headPivot = new THREE.Group();
  private readonly headMats: THREE.Material[];
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly finger: THREE.Mesh;
  private time = Math.random() * 10;
  private talkTime = 0;
  private gesture: Gesture = 'none';
  private gestureTime = 0;
  private walking = false;

  constructor(name = 'David') {
    const s = getShared();
    const g = s.geo;
    const m = s.mat;
    const hi = new THREE.Group();
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };

    // Piernas con zapatos, pivote en la cadera.
    for (const [leg, x] of [[this.leftLeg, 0.135], [this.rightLeg, -0.135]] as const) {
      leg.position.set(x, 0.72, 0);
      add(leg, g.leg, m.trousers, 0, -0.31, 0);
      add(leg, g.shoe, m.shoes, 0, -0.67, 0.045);
      hi.add(leg);
    }

    // Cuerpo: torso, cuello y cuello de la camisa a los lados.
    hi.add(this.body);
    add(this.body, g.torso, [m.torso, m.torso, m.torsoTop, m.torso, m.torsoFront, m.torso], 0, 1.07, 0);
    add(this.body, g.neck, m.skin, 0, 1.46, 0.0);
    for (const side of [-1, 1]) {
      const collar = add(this.body, g.collar, m.white, side * 0.1, 1.45, 0.01);
      collar.rotation.z = -side * 0.12;
    }

    // Brazos: manga azul, puño blanco de la camisa y mano. Pivote en el hombro.
    for (const [arm, x] of [[this.leftArm, 0.37], [this.rightArm, -0.37]] as const) {
      arm.position.set(x, 1.38, 0);
      add(arm, g.sleeve, m.navy, 0, -0.27, 0);
      add(arm, g.cuff, m.white, 0, -0.565, 0);
      add(arm, g.hand, m.skin, 0, -0.645, 0);
      this.body.add(arm);
    }
    // Dedo índice para regañar, solo visible durante el gesto.
    this.finger = add(this.rightArm, g.finger, m.skin, 0.03, -0.76, 0.03);
    this.finger.visible = false;

    // Cabeza con pelo: volumen arriba, raya a la izquierda (vista de frente) y orejas grandes.
    this.headPivot.position.set(0, 1.5, 0);
    this.body.add(this.headPivot);
    this.headMats = s.headMats.slice();
    add(this.headPivot, g.head, this.headMats, 0, 0.24, 0);
    add(this.headPivot, g.hairCap, m.hair, 0, 0.525, -0.005);
    add(this.headPivot, g.hairMain, m.hairHi, 0.03, 0.58, -0.02);
    add(this.headPivot, g.hairTop, m.hairHi, 0.04, 0.62, -0.04);
    const quiff = add(this.headPivot, g.hairQuiff, m.hairHi, 0.03, 0.6, 0.17);
    quiff.rotation.x = -0.25;
    add(this.headPivot, g.hairLeft, m.hair, -0.195, 0.565, -0.01);
    add(this.headPivot, g.nose, m.ear, 0, 0.19, 0.232);
    for (const side of [-1, 1]) {
      add(this.headPivot, g.hairSide, m.hair, side * 0.222, 0.42, -0.04);
      const ear = add(this.headPivot, g.ear, m.ear, side * 0.235, 0.27, -0.01);
      ear.rotation.y = side * 0.35;
    }
    add(this.headPivot, g.hairBack, m.hair, 0, 0.4, -0.225);

    // Versión lejana: tres cubos.
    const lo = new THREE.Group();
    add(lo, g.loLegs, m.trousers, 0, 0.36, 0);
    add(lo, g.loBody, m.navy, 0, 1.08, 0);
    add(lo, g.loHead, [m.skin, m.skin, m.hair, m.skin, m.skin, m.hair], 0, 1.78, 0);

    this.lod.addLevel(hi, 0);
    this.lod.addLevel(lo, 20);
    this.group.add(this.lod);

    const label = createNameSprite(name);
    label.position.set(0, 2.45, 0);
    this.group.add(label);
  }

  // Mismo contrato que NpcModel.animateWalk.
  animateWalk(phase: number, moving: boolean): void {
    this.walking = moving;
    const swing = moving ? Math.sin(phase) * 0.55 : 0;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftArm.rotation.x = -swing * 0.8;
    this.rightArm.rotation.x = swing * 0.8;
    this.leftArm.rotation.z = 0;
    this.rightArm.rotation.z = 0;
    this.body.position.y = moving ? Math.abs(Math.cos(phase)) * 0.03 : 0;
  }

  // Mueve la boca durante unos segundos.
  talk(seconds = 2.5): void {
    this.talkTime = Math.max(this.talkTime, seconds);
  }

  // Regaña con el dedo (y habla a la vez).
  scold(seconds = 2.6): void {
    this.gesture = 'scold';
    this.gestureTime = seconds;
    this.talk(seconds);
  }

  // Saluda con la mano.
  wave(seconds = 2): void {
    this.gesture = 'wave';
    this.gestureTime = seconds;
  }

  // Llamar cada frame después de animateWalk: respiración, gestos y boca.
  tick(dt: number): void {
    this.time += dt;
    this.talkTime = Math.max(0, this.talkTime - dt);
    this.gestureTime = Math.max(0, this.gestureTime - dt);
    if (this.gestureTime <= 0) this.gesture = 'none';
    // De lejos se ve el modelo de tres cubos: no hace falta animar nada más.
    if (this.lod.getCurrentLevel() > 0) return;

    const t = this.time;
    if (!this.walking) {
      // Respirar: sube y baja un poco el pecho y la cabeza.
      const breath = Math.sin(t * 1.8);
      this.body.position.y = breath * 0.006;
      this.headPivot.rotation.x = breath * 0.015;
      this.headPivot.rotation.z = Math.sin(t * 0.7) * 0.02;
      this.leftArm.rotation.z = 0.03 + breath * 0.01;
      this.rightArm.rotation.z = -0.03 - breath * 0.01;
    }

    this.finger.visible = this.gesture === 'scold';
    if (this.gesture === 'scold') {
      // Brazo hacia delante y arriba, el dedo va de lado a lado.
      this.rightArm.rotation.x = -2.25;
      this.rightArm.rotation.z = Math.sin(t * 14) * 0.22;
      this.headPivot.rotation.x = 0.06;
      this.headPivot.rotation.z = Math.sin(t * 7) * 0.05;
    } else if (this.gesture === 'wave') {
      this.rightArm.rotation.x = -0.15;
      this.rightArm.rotation.z = -2.55 + Math.sin(t * 10) * 0.35;
    }

    const s = getShared();
    const open = this.talkTime > 0 && Math.floor(t * 8) % 2 === 0;
    let face = open ? s.faceTalk : s.faceSmile;
    if (this.gesture === 'scold' && !open) face = s.faceScold;
    this.headMats[4] = face;
  }
}
