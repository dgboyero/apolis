import * as THREE from 'three';
import { createNameSprite } from './NpcModel';
import { makeCanvas, pixelTexture } from './DavidModel';

// Juncal, la madre: modelo de cubos con cara pixelada hecha en canvas, como David.
// Pelo negro liso muy largo con raya a su izquierda y mechón en diagonal, ojos verdes con raya negra, sonrisa amplia,
// aros dorados, top negro sin mangas, vaqueros oscuros y cinturón rojo.
// Geometrías, materiales y texturas se crean una sola vez y se comparten.

const SKIN = '#f0c4a4';
const HAIR = 0x121010;
const HAIR_HI = 0x2c2e33;
const TOP = 0x151515;
const JEANS = 0x2b3a55;
const SHOES = 0x111111;
const RED = 0xb3303a;
const GOLD = 0xd4a640;

// Rejilla de la cara (26 x 32). Cada letra es un color de PALETTE.
// La raya del pelo cae a su izquierda (a la derecha vista de frente) y un mechón largo cruza la frente en diagonal
// hacia su derecha, como en la foto. Cejas finas arqueadas y boca algo más estrecha.
const FACE_SMILE = [
  'hhhhhhhhhhhhhhhPhhhhhhhhhh',
  'hhhHhhhhhhhhhhhPhhhhhHhhhh',
  'hhhhHhhhhhhhhhhPhhhhHHhhhh',
  'hhhhhhhhhhhhhhh.hhhHhhhhhh',
  'hhhhhhhhhhhHhh...hhhhhhhhh',
  'hhhhhhhhhHhh......hhhhhhhh',
  'hhhhhhhHHh........hhhhhhhh',
  'hhhhhHHh...........hhhhhhh',
  'hhhhHh.............hhhhhhh',
  'hhhhh...............hhhhhh',
  'hhhh..................hhhh',
  'hhh...eeee......eeee...hhh',
  'hhh..e....e....e....e..hhh',
  'hhh....................hhh',
  'hhh.lkkkkk......kkkkkl.hhh',
  'hhh..wgLgw......wgLgw..hhh',
  'hhh..wgpgw......wgpgw..hhh',
  'hhh...kkk........kkk...hhh',
  'hhh....................hhh',
  'hhh..........n.........hhh',
  'hhh..cc.....nn.....cc..hhh',
  'hhh....................hhh',
  'hhh....r..........r....hhh',
  'hhh.....rRRRRRRRRr.....hhh',
  'hhh.....mttttttttm.....hhh',
  'hhh......mttttttm......hhh',
  'hhh.......rrrrrr.......hhh',
  'hhhs..................shhh',
  'hhhhs................shhhh',
  'hhhhhs..............shhhhh',
  'hhhhhhss..........sshhhhhh',
  'hhhhhhhsssssssssssshhhhhhh',
];

// Boca abierta al hablar (filas 22 a 26).
const FACE_TALK_MOUTH = [
  'hhh....................hhh',
  'hhh......rRRRRRRr......hhh',
  'hhh.....rttttttttr.....hhh',
  'hhh.....rmmmmmmmmr.....hhh',
  'hhh......rrrrrrrr......hhh',
];

// Regañando: cejas fruncidas y boca pequeña y recta (filas 11, 12 y 22 a 26).
const FACE_SCOLD_BROWS = ['hhh..eee..........eee..hhh', 'hhh.....eee....eee.....hhh'];
const FACE_SCOLD_MOUTH = [
  'hhh....................hhh',
  'hhh....................hhh',
  'hhh.......RRRRRR.......hhh',
  'hhh......rrrrrrrr......hhh',
  'hhh....................hhh',
];

const PALETTE: Record<string, string> = {
  '.': SKIN,
  h: '#121010',
  H: '#2e3036',
  P: '#d3a68a',
  s: '#d9a586',
  c: '#eaa796',
  e: '#1d1515',
  k: '#0c0a0a',
  l: '#0c0a0a',
  w: '#f4f0ec',
  g: '#6e8275',
  p: '#151918',
  L: '#ffffff',
  n: '#cf9a80',
  m: '#7a2e34',
  t: '#fdfcf7',
  r: '#d47c7a',
  R: '#c0666a',
  o: '#d4a640',
};
// Tono alterno para el tramado del pelo (brillo suave).
const DITHER: Record<string, string> = { h: '#181314' };

function drawGrid(ctx: CanvasRenderingContext2D, rows: readonly string[], ox = 0, oy = 0): void {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const alt = DITHER[ch];
      ctx.fillStyle = alt && (x * 3 + y) % 7 === 0 ? alt : (PALETTE[ch] ?? SKIN);
      ctx.fillRect(ox + x, oy + y, 1, 1);
    }
  }
}

function faceRows(kind: 'smile' | 'talk' | 'scold'): string[] {
  const rows = FACE_SMILE.slice();
  if (kind === 'talk') {
    rows.splice(22, 5, ...FACE_TALK_MOUTH);
  } else if (kind === 'scold') {
    rows.splice(11, 2, ...FACE_SCOLD_BROWS);
    rows.splice(22, 5, ...FACE_SCOLD_MOUTH);
  }
  return rows;
}

function faceTexture(kind: 'smile' | 'talk' | 'scold'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(26, 32);
  drawGrid(ctx, faceRows(kind));
  return pixelTexture(canvas);
}

// Pelo con mechones verticales: base negra y algún brillo (w x h).
function hairCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.fillStyle = PALETTE.h;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = PALETTE.H;
  for (let x = 1; x < w; x += 4) ctx.fillRect(x, 1 + (x % 3), 1, Math.max(2, Math.round(h * 0.35)));
  ctx.fillStyle = DITHER.h;
  for (let x = 3; x < w; x += 5) ctx.fillRect(x, Math.round(h * 0.45), 1, Math.round(h * 0.4));
  return [canvas, ctx];
}

function hairTexture(w: number, h: number): THREE.CanvasTexture {
  return pixelTexture(hairCanvas(w, h)[0]);
}

// Lateral de la cabeza (22 x 26): casi todo pelo, con la mejilla delante y un aro dorado.
// Columna 0 es la cara si mirror es false.
function headSideTexture(mirror: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = hairCanvas(22, 26);
  if (mirror) {
    ctx.translate(22, 0);
    ctx.scale(-1, 1);
  }
  ctx.fillStyle = SKIN;
  ctx.fillRect(0, 5, 5, 19);
  ctx.fillRect(5, 8, 1, 14);
  ctx.fillStyle = PALETTE.c;
  ctx.fillRect(1, 15, 2, 2);
  ctx.fillStyle = PALETTE.s;
  ctx.fillRect(0, 23, 4, 1);
  return pixelTexture(canvas);
}

// Pecho: top negro con cuello redondo (23 x 32).
function torsoFrontTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(23, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 23; x++) {
      ctx.fillStyle = (x * 3 + y) % 5 === 0 ? '#1d1d1f' : '#151515';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // Escote redondo: media elipse de piel con un ribete algo más claro.
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 23; x++) {
      const dx = (x - 11) / 6.5;
      const dy = y / 6;
      const d = dx * dx + dy * dy;
      if (d < 1) ctx.fillStyle = SKIN;
      else if (d < 1.35) ctx.fillStyle = '#262626';
      else continue;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // Clavículas suaves.
  ctx.fillStyle = PALETTE.s;
  ctx.fillRect(7, 3, 3, 1);
  ctx.fillRect(13, 3, 3, 1);
  // Bajo del top.
  ctx.fillStyle = '#0d0d0d';
  ctx.fillRect(0, 31, 23, 1);
  return pixelTexture(canvas);
}

// Parte de arriba del torso: hombros negros y piel del cuello.
function torsoTopTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(23, 13);
  ctx.fillStyle = '#151515';
  ctx.fillRect(0, 0, 23, 13);
  ctx.fillStyle = SKIN;
  ctx.fillRect(6, 3, 11, 10);
  return pixelTexture(canvas);
}

// Retrato pixelado de Juncal para botones y avisos.
export function createJuncalPortrait(cssSize = 30): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(30, 36);
  ctx.fillStyle = '#f6d3dc';
  ctx.fillRect(0, 0, 30, 36);
  // Volumen del pelo por encima y melena a los lados.
  ctx.fillStyle = PALETTE.h;
  ctx.fillRect(3, 1, 24, 3);
  ctx.fillRect(7, 0, 16, 1);
  ctx.fillRect(0, 6, 3, 30);
  ctx.fillRect(27, 6, 3, 30);
  ctx.fillRect(1, 3, 2, 4);
  ctx.fillRect(27, 3, 2, 4);
  ctx.fillStyle = PALETTE.H;
  ctx.fillRect(8, 1, 6, 1);
  ctx.fillRect(18, 1, 5, 1);
  drawGrid(ctx, faceRows('smile'), 2, 4);
  // Aros dorados.
  ctx.fillStyle = PALETTE.o;
  ctx.fillRect(4, 25, 1, 2);
  ctx.fillRect(25, 25, 1, 2);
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

// Cabeza con la barbilla algo más estrecha.
function headGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.4, 0.5, 0.42, 1, 2, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < -0.2) {
      pos.setX(i, pos.getX(i) * 0.82);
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
  const hairTex = mapped(hairTexture(16, 24));
  const faceSmile = mapped(faceTexture('smile'));
  const faceTalk = mapped(faceTexture('talk'));
  const faceScold = mapped(faceTexture('scold'));
  const top = lambert(TOP);
  // Orden de caras de BoxGeometry: +x, -x, +y, -y, +z, -z.
  const headMats = [mapped(headSideTexture(false)), mapped(headSideTexture(true)), hair, skin, faceSmile, hairTex];
  shared = {
    geo: {
      head: headGeometry(),
      hairCap: new THREE.BoxGeometry(0.44, 0.08, 0.46),
      hairTopL: new THREE.BoxGeometry(0.2, 0.05, 0.38),
      hairTopR: new THREE.BoxGeometry(0.15, 0.05, 0.38),
      hairSide: new THREE.BoxGeometry(0.05, 0.6, 0.34),
      hairBackUp: new THREE.BoxGeometry(0.46, 0.52, 0.06),
      hairBackLow: new THREE.BoxGeometry(0.44, 0.56, 0.06),
      hairTip: new THREE.BoxGeometry(0.36, 0.07, 0.05),
      hairFront: new THREE.BoxGeometry(0.1, 0.5, 0.07),
      earring: new THREE.BoxGeometry(0.03, 0.05, 0.03),
      neck: new THREE.BoxGeometry(0.13, 0.1, 0.13),
      torso: new THREE.BoxGeometry(0.46, 0.64, 0.26),
      belt: new THREE.BoxGeometry(0.47, 0.06, 0.27),
      buckle: new THREE.BoxGeometry(0.06, 0.05, 0.02),
      nose: new THREE.BoxGeometry(0.04, 0.07, 0.03),
      strap: new THREE.BoxGeometry(0.08, 0.03, 0.2),
      arm: new THREE.BoxGeometry(0.12, 0.54, 0.13),
      hand: new THREE.BoxGeometry(0.12, 0.11, 0.13),
      finger: new THREE.BoxGeometry(0.035, 0.11, 0.04),
      leg: new THREE.BoxGeometry(0.19, 0.6, 0.2),
      shoe: new THREE.BoxGeometry(0.2, 0.09, 0.29),
      loLegs: new THREE.BoxGeometry(0.42, 0.7, 0.22),
      loBody: new THREE.BoxGeometry(0.5, 0.7, 0.3),
      loHead: new THREE.BoxGeometry(0.46, 0.62, 0.46),
      loHair: new THREE.BoxGeometry(0.46, 0.6, 0.08),
    },
    mat: {
      skin,
      nose: lambert(0xe4b192),
      hair,
      hairHi: lambert(HAIR_HI),
      hairTex,
      top,
      jeans: lambert(JEANS),
      shoes: lambert(SHOES),
      red: lambert(RED),
      gold: lambert(GOLD),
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

// Misma forma de uso que DavidModel: group, animateWalk, tick, talk, scold y wave.
export class JuncalModel {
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

  constructor(name = 'Juncal') {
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

    // Piernas con vaqueros y zapatos negros, pivote en la cadera.
    for (const [leg, x] of [[this.leftLeg, 0.11], [this.rightLeg, -0.11]] as const) {
      leg.position.set(x, 0.7, 0);
      add(leg, g.leg, m.jeans, 0, -0.3, 0);
      add(leg, g.shoe, m.shoes, 0, -0.655, 0.04);
      hi.add(leg);
    }

    // Cuerpo: top negro, cinturón rojo con hebilla dorada y cuello.
    hi.add(this.body);
    add(this.body, g.torso, [m.top, m.top, m.torsoTop, m.top, m.torsoFront, m.top], 0, 1.02, 0);
    add(this.body, g.belt, m.red, 0, 0.72, 0);
    add(this.body, g.buckle, m.gold, 0, 0.72, 0.14);
    add(this.body, g.neck, m.skin, 0, 1.38, 0);
    // Tirantes anchos del top sobre los hombros.
    for (const side of [-1, 1]) add(this.body, g.strap, m.top, side * 0.17, 1.35, 0);

    // Brazos al aire. Pivote en el hombro.
    for (const [arm, x] of [[this.leftArm, 0.295], [this.rightArm, -0.295]] as const) {
      arm.position.set(x, 1.3, 0);
      add(arm, g.arm, m.skin, 0, -0.25, 0);
      add(arm, g.hand, m.skin, 0, -0.57, 0);
      this.body.add(arm);
    }
    // Dedo índice para regañar, solo visible durante el gesto.
    this.finger = add(this.rightArm, g.finger, m.skin, 0.025, -0.68, 0.03);
    this.finger.visible = false;

    // Cabeza con melena negra larga: volumen arriba, cortinas a los lados y mechones por delante de los hombros.
    this.headPivot.position.set(0, 1.42, 0);
    this.body.add(this.headPivot);
    this.headMats = s.headMats.slice();
    add(this.headPivot, g.head, this.headMats, 0, 0.24, 0);
    add(this.headPivot, g.hairCap, m.hair, 0, 0.515, -0.01);
    // Dos bloques arriba con un hueco: la raya casi en medio, algo ladeada a su izquierda.
    add(this.headPivot, g.hairTopL, m.hairHi, -0.07, 0.575, -0.03);
    add(this.headPivot, g.hairTopR, m.hairHi, 0.125, 0.57, -0.03);
    add(this.headPivot, g.nose, m.nose, 0, 0.18, 0.222);
    for (const side of [-1, 1]) {
      add(this.headPivot, g.hairSide, m.hairTex, side * 0.222, 0.27, -0.05);
      const front = add(this.headPivot, g.hairFront, m.hairTex, side * 0.185, -0.17, 0.17);
      front.rotation.x = 0.08;
      add(this.headPivot, g.earring, m.gold, side * 0.215, 0.12, 0.14);
    }
    add(this.headPivot, g.hairBackUp, m.hairTex, 0, 0.32, -0.235);
    add(this.headPivot, g.hairBackLow, m.hairTex, 0, -0.15, -0.165);
    add(this.headPivot, g.hairTip, m.hair, 0, -0.455, -0.165);

    // Versión lejana: pocos cubos.
    const lo = new THREE.Group();
    add(lo, g.loLegs, m.jeans, 0, 0.35, 0);
    add(lo, g.loBody, m.top, 0, 1.05, 0);
    add(lo, g.loHead, [m.hair, m.hair, m.hair, m.skin, m.skin, m.hair], 0, 1.71, 0);
    add(lo, g.loHair, m.hair, 0, 1.2, -0.19);

    this.lod.addLevel(hi, 0);
    this.lod.addLevel(lo, 20);
    this.group.add(this.lod);

    const label = createNameSprite(name);
    label.position.set(0, 2.33, 0);
    this.group.add(label);
  }

  // Mismo contrato que NpcModel.animateWalk.
  animateWalk(phase: number, moving: boolean): void {
    this.walking = moving;
    const swing = moving ? Math.sin(phase) * 0.5 : 0;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftArm.rotation.x = -swing * 0.75;
    this.rightArm.rotation.x = swing * 0.75;
    this.leftArm.rotation.z = 0;
    this.rightArm.rotation.z = 0;
    this.body.position.y = moving ? Math.abs(Math.cos(phase)) * 0.025 : 0;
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
    // De lejos se ve el modelo simple: no hace falta animar nada más.
    if (this.lod.getCurrentLevel() > 0) return;

    const t = this.time;
    if (!this.walking) {
      // Respirar y ladear un poco la cabeza, con gesto amable.
      const breath = Math.sin(t * 1.8);
      this.body.position.y = breath * 0.005;
      this.headPivot.rotation.x = breath * 0.012;
      this.headPivot.rotation.z = 0.03 + Math.sin(t * 0.6) * 0.03;
      this.leftArm.rotation.z = 0.04 + breath * 0.01;
      this.rightArm.rotation.z = -0.04 - breath * 0.01;
    }

    this.finger.visible = this.gesture === 'scold';
    if (this.gesture === 'scold') {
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
