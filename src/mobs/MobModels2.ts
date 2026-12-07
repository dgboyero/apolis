import * as THREE from 'three';

export type MobKind =
  | 'zombie'
  | 'skeleton'
  | 'spider'
  | 'slime'
  | 'mummy'
  | 'ghost'
  | 'fire_imp'
  | 'snow_golem'
  | 'storm_bird'
  | 'candy_goblin'
  | 'pumpkin_ghost'
  | 'pirate'
  | 'pharaoh_boss'
  | 'dark_knight_boss';

export interface MobRig {
  group: THREE.Group;
  animate(t: number, moving: boolean, attacking: boolean): void;
  setLod(far: boolean): void;
  dispose(): void;
}

export const LOD_DISTANCE = 24;

// Geometría única compartida por todas las piezas y modelos para reducir memoria en móvil.
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

const solidCache = new Map<string, THREE.MeshLambertMaterial>();
const faceCache = new Map<string, THREE.MeshLambertMaterial>();

function solidMat(color: number, opts?: { emissive?: number; opacity?: number }): THREE.MeshLambertMaterial {
  const key = `${color}_${opts?.emissive ?? 0}_${opts?.opacity ?? 1}`;
  let mat = solidCache.get(key);
  if (!mat) {
    mat = new THREE.MeshLambertMaterial({
      color,
      emissive: opts?.emissive ?? 0x000000,
      transparent: opts?.opacity !== undefined && opts.opacity < 1,
      opacity: opts?.opacity ?? 1,
      depthWrite: opts?.opacity === undefined || opts.opacity >= 1,
      flatShading: true,
    });
    solidCache.set(key, mat);
  }
  return mat;
}

// Genera una textura pixel de 16x16 en canvas para caras con ojos con brillo y detalles.
function faceMat(
  key: string,
  baseHex: string,
  draw: (ctx: CanvasRenderingContext2D) => void,
  emissive = 0x000000,
  opacity = 1,
): THREE.MeshLambertMaterial {
  let mat = faceCache.get(key);
  if (mat) return mat;
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 16, 16);
  // Borde sutil superior claro e inferior oscuro para dar volumen.
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, 0, 16, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(0, 15, 16, 1);
  draw(ctx);

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  mat = new THREE.MeshLambertMaterial({
    map: tex,
    emissive,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 1,
  });
  faceCache.set(key, mat);
  return mat;
}

function headMaterials(base: THREE.Material, front: THREE.Material): THREE.Material[] {
  return [base, base, base, base, front, base];
}

function addPart(
  parent: THREE.Object3D,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
): THREE.Mesh {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  parent.add(m);
  return m;
}

function makePivot(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// Dibuja ojos expresivos con punto blanco de brillo.
function drawEyes(ctx: CanvasRenderingContext2D, color: string, shine = '#ffffff', y = 6): void {
  ctx.fillStyle = color;
  ctx.fillRect(3, y, 3, 3);
  ctx.fillRect(10, y, 3, 3);
  ctx.fillStyle = shine;
  ctx.fillRect(4, y, 1, 1);
  ctx.fillRect(11, y, 1, 1);
}

interface BuiltParts {
  lodColor: number;
  lodHeight: number;
  animate: (t: number, moving: boolean, attacking: boolean) => void;
}

function normalizeKind(kind: string): MobKind {
  switch (kind) {
    case 'imp':
      return 'fire_imp';
    case 'snowman':
      return 'snow_golem';
    case 'sky_bird':
      return 'storm_bird';
    case 'sweet_goblin':
      return 'candy_goblin';
    case 'shadow_pumpkin':
      return 'pumpkin_ghost';
    case 'pharaoh':
      return 'pharaoh_boss';
    case 'dark_knight':
      return 'dark_knight_boss';
    case 'zombie':
    case 'skeleton':
    case 'spider':
    case 'slime':
    case 'mummy':
    case 'ghost':
    case 'fire_imp':
    case 'snow_golem':
    case 'storm_bird':
    case 'candy_goblin':
    case 'pumpkin_ghost':
    case 'pirate':
    case 'pharaoh_boss':
    case 'dark_knight_boss':
      return kind;
    default:
      return 'zombie';
  }
}

function buildHumanoid(
  root: THREE.Group,
  cfg: {
    skin: number;
    shirt: number;
    pants: number;
    trim: number;
    face: THREE.Material;
    scale?: number;
    zombieArms?: boolean;
    extra?: (body: THREE.Group, head: THREE.Group, leftArm: THREE.Group, rightArm: THREE.Group) => void;
  },
): BuiltParts {
  const sc = cfg.scale ?? 1;
  const body = new THREE.Group();
  body.scale.setScalar(sc);
  root.add(body);

  const skin = solidMat(cfg.skin);
  const shirt = solidMat(cfg.shirt);
  const pants = solidMat(cfg.pants);
  const trim = solidMat(cfg.trim);

  const leftLeg = makePivot(body, -0.16, 0.58, 0);
  addPart(leftLeg, pants, 0, -0.29, 0, 0.24, 0.58, 0.26);
  addPart(leftLeg, trim, 0, -0.52, 0.03, 0.26, 0.14, 0.32);

  const rightLeg = makePivot(body, 0.16, 0.58, 0);
  addPart(rightLeg, pants, 0, -0.29, 0, 0.24, 0.58, 0.26);
  addPart(rightLeg, trim, 0, -0.52, 0.03, 0.26, 0.14, 0.32);

  addPart(body, shirt, 0, 0.94, 0, 0.62, 0.72, 0.36);
  addPart(body, trim, 0, 0.64, 0, 0.65, 0.12, 0.39);

  const leftArm = makePivot(body, -0.42, 1.22, 0);
  addPart(leftArm, shirt, 0, -0.14, 0, 0.2, 0.28, 0.22);
  addPart(leftArm, skin, 0, -0.42, 0, 0.18, 0.34, 0.2);

  const rightArm = makePivot(body, 0.42, 1.22, 0);
  addPart(rightArm, shirt, 0, -0.14, 0, 0.2, 0.28, 0.22);
  addPart(rightArm, skin, 0, -0.42, 0, 0.18, 0.34, 0.2);

  const head = makePivot(body, 0, 1.32, 0);
  addPart(head, headMaterials(skin, cfg.face), 0, 0.28, 0, 0.54, 0.54, 0.54);

  cfg.extra?.(body, head, leftArm, rightArm);

  return {
    lodColor: cfg.shirt,
    lodHeight: 1.85 * sc,
    animate(t, moving, attacking) {
      const walk = moving ? Math.sin(t * 7.5) * 0.6 : 0;
      leftLeg.rotation.x = walk;
      rightLeg.rotation.x = -walk;
      const baseArm = cfg.zombieArms ? -1.15 : 0;
      const strike = attacking ? -1.15 + Math.sin(t * 16) * 0.65 : 0;
      leftArm.rotation.x = baseArm - walk * 0.65 + strike * 0.35;
      rightArm.rotation.x = baseArm + walk * 0.65 + strike;
      body.position.y = moving ? Math.abs(Math.sin(t * 7.5)) * 0.06 : Math.sin(t * 2.2) * 0.02;
      head.rotation.y = Math.sin(t * 1.8) * 0.08;
    },
  };
}

function buildMobParts(root: THREE.Group, kind: MobKind): BuiltParts {
  switch (kind) {
    case 'zombie': {
      const face = faceMat('zombie', '#9482bd', (ctx) => {
        ctx.fillStyle = '#52446e';
        ctx.fillRect(0, 0, 16, 3);
        ctx.fillRect(2, 5, 4, 1);
        ctx.fillRect(10, 5, 4, 1);
        drawEyes(ctx, '#1e1630', '#ffe680', 6);
        ctx.fillStyle = '#47365e';
        ctx.fillRect(5, 11, 6, 2);
      });
      return buildHumanoid(root, {
        skin: 0x9482bd,
        shirt: 0xd18652,
        pants: 0x5c5070,
        trim: 0x3b3252,
        face,
        zombieArms: true,
        extra(body, head) {
          addPart(head, solidMat(0xe8a855), -0.12, 0.58, 0, 0.32, 0.1, 0.56);
          addPart(body, solidMat(0xffcc88), -0.12, 1.02, 0.19, 0.18, 0.18, 0.04);
        },
      });
    }

    case 'skeleton': {
      const bone = solidMat(0xffe7b8);
      const blue = solidMat(0x3f7ca1);
      const face = faceMat('skeleton', '#ffe7b8', (ctx) => {
        drawEyes(ctx, '#261e34', '#9ce6ff', 6);
        ctx.fillStyle = '#57483c';
        ctx.fillRect(7, 10, 2, 1);
        for (let x = 4; x < 12; x += 2) ctx.fillRect(x, 12, 1, 2);
      });
      const body = new THREE.Group();
      root.add(body);
      const leftLeg = makePivot(body, -0.14, 0.56, 0);
      addPart(leftLeg, bone, 0, -0.28, 0, 0.14, 0.56, 0.16);
      const rightLeg = makePivot(body, 0.14, 0.56, 0);
      addPart(rightLeg, bone, 0, -0.28, 0, 0.14, 0.56, 0.16);
      addPart(body, bone, 0, 0.92, 0, 0.16, 0.66, 0.2);
      addPart(body, bone, 0, 1.05, 0.02, 0.5, 0.1, 0.28);
      addPart(body, bone, 0, 0.88, 0.02, 0.44, 0.1, 0.26);
      addPart(body, blue, 0, 0.6, 0, 0.48, 0.12, 0.26);
      const leftArm = makePivot(body, -0.34, 1.18, 0);
      addPart(leftArm, bone, 0, -0.26, 0, 0.12, 0.52, 0.14);
      const rightArm = makePivot(body, 0.34, 1.18, 0);
      addPart(rightArm, bone, 0, -0.26, 0, 0.12, 0.52, 0.14);
      const head = makePivot(body, 0, 1.28, 0);
      addPart(head, headMaterials(bone, face), 0, 0.26, 0, 0.52, 0.5, 0.46);
      addPart(head, blue, 0, 0.52, 0, 0.6, 0.12, 0.52);
      return {
        lodColor: 0xffe7b8,
        lodHeight: 1.8,
        animate(t, moving, attacking) {
          const w = moving ? Math.sin(t * 8) * 0.65 : 0;
          leftLeg.rotation.x = w;
          rightLeg.rotation.x = -w;
          leftArm.rotation.x = -0.35 - w * 0.6;
          rightArm.rotation.x = attacking ? -1.4 + Math.sin(t * 18) * 0.55 : -0.35 + w * 0.6;
          head.rotation.z = moving ? Math.sin(t * 8) * 0.06 : 0;
        },
      };
    }

    case 'spider': {
      const body = new THREE.Group();
      root.add(body);
      const dark = solidMat(0x523f73);
      const headMat = solidMat(0x6f528c);
      const face = faceMat('spider', '#6f528c', (ctx) => {
        ctx.fillStyle = '#ffec99';
        ctx.fillRect(2, 5, 3, 3);
        ctx.fillRect(11, 5, 3, 3);
        ctx.fillRect(6, 7, 2, 2);
        ctx.fillRect(9, 7, 2, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(3, 5, 1, 1);
        ctx.fillRect(12, 5, 1, 1);
      });
      addPart(body, dark, 0, 0.48, -0.22, 0.82, 0.54, 0.86);
      addPart(body, solidMat(0xd684be), 0, 0.77, -0.24, 0.42, 0.08, 0.44);
      addPart(body, headMaterials(headMat, face), 0, 0.44, 0.42, 0.62, 0.44, 0.46);
      const legs: THREE.Group[] = [];
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const piv = makePivot(body, side * 0.34, 0.38, -0.34 + i * 0.22);
          addPart(piv, solidMat(0x614b82), side * 0.28, -0.14, 0, 0.56, 0.12, 0.12).rotation.z = side * -0.45;
          piv.rotation.y = side * (1.5 - i) * 0.28;
          legs.push(piv);
        }
      }
      return {
        lodColor: 0x523f73,
        lodHeight: 0.85,
        animate(t, moving, attacking) {
          for (let i = 0; i < legs.length; i++) {
            const phase = (i % 2 === 0 ? 1 : -1) * (moving ? Math.sin(t * 14) * 0.28 : 0);
            legs[i].rotation.z = phase;
          }
          body.position.z = attacking ? Math.sin(t * 16) * 0.16 : 0;
          body.position.y = moving ? Math.abs(Math.sin(t * 14)) * 0.05 : 0;
        },
      };
    }

    case 'slime': {
      const body = new THREE.Group();
      root.add(body);
      const face = faceMat('slime', '#fbc258', (ctx) => {
        drawEyes(ctx, '#2b1d12', '#ffffff', 6);
        ctx.fillStyle = '#99552e';
        ctx.fillRect(6, 11, 4, 2);
      });
      const outer = solidMat(0xfbc258, { opacity: 0.88 });
      addPart(body, solidMat(0xe0962c), 0, 0.14, 0, 0.96, 0.28, 0.84);
      addPart(body, headMaterials(outer, face), 0, 0.48, 0, 0.82, 0.62, 0.74);
      addPart(body, solidMat(0xffe696), -0.18, 0.83, -0.06, 0.3, 0.12, 0.32);
      return {
        lodColor: 0xfbc258,
        lodHeight: 0.9,
        animate(t, moving, attacking) {
          const spd = attacking ? 14 : moving ? 8 : 3;
          const hop = Math.max(0, Math.sin(t * spd));
          const stretch = 1 + hop * (attacking ? 0.28 : 0.16);
          const squash = 1 / Math.sqrt(stretch);
          body.scale.set(squash, stretch, squash);
          body.position.y = (moving || attacking) ? hop * 0.26 : 0;
        },
      };
    }

    case 'mummy': {
      const face = faceMat('mummy', '#edd09b', (ctx) => {
        ctx.fillStyle = '#3c2a20';
        ctx.fillRect(1, 5, 14, 4);
        drawEyes(ctx, '#ffd24d', '#ffffff', 6);
        ctx.fillStyle = '#c4a470';
        ctx.fillRect(0, 3, 16, 1);
        ctx.fillRect(0, 11, 16, 1);
      });
      return buildHumanoid(root, {
        skin: 0xedd09b,
        shirt: 0xd8b27e,
        pants: 0xe6c490,
        trim: 0x8f664a,
        face,
        zombieArms: true,
        extra(body) {
          addPart(body, solidMat(0x52b2a2), 0, 1.06, 0.2, 0.18, 0.2, 0.06);
          addPart(body, solidMat(0xffe8b8), 0, 0.82, 0.02, 0.68, 0.12, 0.4).rotation.z = 0.22;
        },
      });
    }

    case 'ghost': {
      const body = new THREE.Group();
      root.add(body);
      const mist = solidMat(0xb9e8ff, { emissive: 0x1e384d, opacity: 0.66 });
      const face = faceMat('ghost', '#b9e8ff', (ctx) => {
        drawEyes(ctx, '#1b2b4a', '#ffffff', 6);
        ctx.fillStyle = '#5e88ba';
        ctx.fillRect(6, 11, 4, 2);
      }, 0x1e384d, 0.82);
      addPart(body, headMaterials(mist, face), 0, 1.05, 0, 0.72, 0.78, 0.56);
      addPart(body, mist, 0, 1.54, 0, 0.58, 0.24, 0.48);
      addPart(body, mist, -0.22, 0.52, 0, 0.24, 0.28, 0.4);
      addPart(body, mist, 0.2, 0.45, -0.05, 0.24, 0.36, 0.32);
      const leftArm = makePivot(body, -0.44, 1.06, 0);
      addPart(leftArm, mist, 0, -0.1, 0.12, 0.18, 0.2, 0.36);
      const rightArm = makePivot(body, 0.44, 1.06, 0);
      addPart(rightArm, mist, 0, -0.1, 0.12, 0.18, 0.2, 0.36);
      return {
        lodColor: 0xb9e8ff,
        lodHeight: 1.6,
        animate(t, moving, attacking) {
          body.position.y = Math.sin(t * 3.5) * 0.14;
          const wave = Math.sin(t * (attacking ? 14 : 5)) * 0.4;
          leftArm.rotation.x = attacking ? -0.9 + wave : wave * 0.5;
          rightArm.rotation.x = attacking ? -0.9 - wave : -wave * 0.5;
          body.rotation.x = moving ? 0.14 : 0;
        },
      };
    }

    case 'fire_imp': {
      const face = faceMat('fire_imp', '#e84324', (ctx) => {
        ctx.fillStyle = '#7a1208';
        ctx.fillRect(2, 4, 4, 1);
        ctx.fillRect(10, 4, 4, 1);
        drawEyes(ctx, '#ffee44', '#ffffff', 6);
        ctx.fillStyle = '#3b0904';
        ctx.fillRect(5, 11, 6, 2);
        ctx.fillStyle = '#fff3b0';
        ctx.fillRect(6, 11, 1, 1);
        ctx.fillRect(9, 11, 1, 1);
      }, 0x3a0c04);
      return buildHumanoid(root, {
        skin: 0xe84324,
        shirt: 0x9e1f14,
        pants: 0x4f1814,
        trim: 0xff9f1c,
        face,
        scale: 0.78,
        extra(body, head) {
          const horn = solidMat(0x2b1818);
          addPart(head, horn, -0.22, 0.62, 0, 0.12, 0.24, 0.12);
          addPart(head, horn, 0.22, 0.62, 0, 0.12, 0.24, 0.12);
          addPart(head, solidMat(0xffc300, { emissive: 0x663300 }), 0, 0.6, -0.04, 0.18, 0.22, 0.18);
          addPart(body, solidMat(0xff6b00, { emissive: 0x441500 }), 0, 0.68, -0.32, 0.1, 0.12, 0.44);
        },
      });
    }

    case 'snow_golem': {
      const body = new THREE.Group();
      root.add(body);
      const snow = solidMat(0xf0f7fc);
      const face = faceMat('snow_golem', '#f0f7fc', (ctx) => {
        ctx.fillStyle = '#24303e';
        ctx.fillRect(3, 5, 4, 1);
        ctx.fillRect(9, 5, 4, 1);
        drawEyes(ctx, '#1b2430', '#9ae6ff', 6);
        ctx.fillStyle = '#24303e';
        ctx.fillRect(5, 12, 6, 1);
      });
      addPart(body, snow, 0, 0.36, 0, 0.82, 0.72, 0.82);
      addPart(body, snow, 0, 0.96, 0, 0.66, 0.56, 0.66);
      addPart(body, solidMat(0xd62828), 0, 1.26, 0, 0.72, 0.12, 0.72);
      const head = makePivot(body, 0, 1.32, 0);
      addPart(head, headMaterials(snow, face), 0, 0.26, 0, 0.52, 0.52, 0.52);
      addPart(head, solidMat(0xff7b00), 0, 0.24, 0.34, 0.1, 0.1, 0.24);
      addPart(head, solidMat(0x222630), 0, 0.56, 0, 0.62, 0.08, 0.62);
      addPart(head, solidMat(0x222630), 0, 0.74, 0, 0.4, 0.3, 0.4);
      const twig = solidMat(0x6b4226);
      const leftArm = makePivot(body, -0.36, 1.05, 0);
      addPart(leftArm, twig, -0.22, -0.08, 0, 0.48, 0.09, 0.09);
      const rightArm = makePivot(body, 0.36, 1.05, 0);
      addPart(rightArm, twig, 0.22, -0.08, 0, 0.48, 0.09, 0.09);
      return {
        lodColor: 0xf0f7fc,
        lodHeight: 1.9,
        animate(t, moving, attacking) {
          body.rotation.z = moving ? Math.sin(t * 6.5) * 0.09 : 0;
          body.position.y = moving ? Math.abs(Math.sin(t * 6.5)) * 0.08 : 0;
          const swing = attacking ? Math.sin(t * 15) * 0.7 : 0;
          leftArm.rotation.z = 0.25 + swing;
          rightArm.rotation.z = -0.25 - swing;
        },
      };
    }

    case 'storm_bird': {
      const body = new THREE.Group();
      root.add(body);
      const feather = solidMat(0x2f68a8);
      const gold = solidMat(0xffd23f);
      const face = faceMat('storm_bird', '#2f68a8', (ctx) => {
        drawEyes(ctx, '#fff066', '#ffffff', 5);
        ctx.fillStyle = '#8cc8ff';
        ctx.fillRect(0, 10, 16, 4);
      });
      addPart(body, feather, 0, 1.15, 0, 0.56, 0.46, 0.78);
      addPart(body, solidMat(0xaad8ff), 0, 1.02, 0.1, 0.44, 0.26, 0.52);
      const head = makePivot(body, 0, 1.38, 0.36);
      addPart(head, headMaterials(feather, face), 0, 0.14, 0.06, 0.4, 0.38, 0.4);
      addPart(head, gold, 0, 0.1, 0.34, 0.16, 0.14, 0.24);
      addPart(head, gold, 0, 0.38, 0, 0.12, 0.18, 0.28);
      const leftWing = makePivot(body, -0.28, 1.24, 0);
      addPart(leftWing, solidMat(0x4b89cc), -0.44, 0, 0, 0.88, 0.1, 0.52);
      const rightWing = makePivot(body, 0.28, 1.24, 0);
      addPart(rightWing, solidMat(0x4b89cc), 0.44, 0, 0, 0.88, 0.1, 0.52);
      addPart(body, feather, 0, 1.18, -0.54, 0.42, 0.1, 0.42);
      return {
        lodColor: 0x2f68a8,
        lodHeight: 1.6,
        animate(t, moving, attacking) {
          const speed = attacking ? 16 : moving ? 10 : 5;
          const flap = Math.sin(t * speed) * (attacking ? 0.85 : 0.6);
          leftWing.rotation.z = flap;
          rightWing.rotation.z = -flap;
          body.position.y = Math.sin(t * speed) * 0.12;
          head.rotation.x = attacking ? 0.35 : 0;
        },
      };
    }

    case 'candy_goblin': {
      const face = faceMat('candy_goblin', '#8df2c8', (ctx) => {
        drawEyes(ctx, '#5c1a4a', '#ffffff', 6);
        ctx.fillStyle = '#ff7eb3';
        ctx.fillRect(2, 9, 2, 2);
        ctx.fillRect(12, 9, 2, 2);
        ctx.fillStyle = '#5c1a4a';
        ctx.fillRect(5, 11, 6, 2);
      });
      return buildHumanoid(root, {
        skin: 0x8df2c8,
        shirt: 0xff6b9e,
        pants: 0xfff0f6,
        trim: 0xe63946,
        face,
        scale: 0.76,
        extra(_body, head, _leftArm, rightArm) {
          addPart(head, solidMat(0xe63946), 0, 0.58, 0, 0.56, 0.14, 0.56);
          addPart(head, solidMat(0xffffff), 0, 0.72, 0, 0.34, 0.18, 0.34);
          addPart(head, solidMat(0x8df2c8), -0.34, 0.28, 0, 0.16, 0.1, 0.1);
          addPart(head, solidMat(0x8df2c8), 0.34, 0.28, 0, 0.16, 0.1, 0.1);
          addPart(rightArm, solidMat(0xe63946), 0, -0.52, 0.28, 0.1, 0.1, 0.55);
          addPart(rightArm, solidMat(0xffffff), 0, -0.44, 0.52, 0.1, 0.22, 0.1);
        },
      });
    }

    case 'pumpkin_ghost': {
      const body = new THREE.Group();
      root.add(body);
      const cloak = solidMat(0x3a2452, { emissive: 0x160a26, opacity: 0.9 });
      const pump = solidMat(0xf57c00);
      const face = faceMat('pumpkin_ghost', '#f57c00', (ctx) => {
        ctx.fillStyle = '#ffe966';
        ctx.fillRect(3, 5, 3, 3);
        ctx.fillRect(10, 5, 3, 3);
        ctx.fillRect(4, 11, 8, 2);
        ctx.fillStyle = '#b34700';
        ctx.fillRect(6, 11, 1, 1);
        ctx.fillRect(9, 11, 1, 1);
      }, 0x552200);
      addPart(body, cloak, 0, 0.82, 0, 0.68, 0.86, 0.54);
      addPart(body, solidMat(0x64f0a8, { emissive: 0x1a5c36 }), 0, 0.36, 0, 0.72, 0.12, 0.58);
      const head = makePivot(body, 0, 1.28, 0);
      addPart(head, headMaterials(pump, face), 0, 0.28, 0, 0.58, 0.54, 0.58);
      addPart(head, solidMat(0x2d6a32), 0, 0.6, 0, 0.14, 0.18, 0.14);
      const leftArm = makePivot(body, -0.42, 1.1, 0);
      addPart(leftArm, cloak, 0, -0.18, 0.1, 0.18, 0.34, 0.24);
      const rightArm = makePivot(body, 0.42, 1.1, 0);
      addPart(rightArm, cloak, 0, -0.18, 0.1, 0.18, 0.34, 0.24);
      return {
        lodColor: 0xf57c00,
        lodHeight: 1.8,
        animate(t, moving, attacking) {
          body.position.y = Math.sin(t * 3.8) * 0.16;
          const sw = Math.sin(t * (attacking ? 15 : 4.5)) * 0.5;
          leftArm.rotation.x = attacking ? -1.1 + sw : -0.3 + sw * 0.4;
          rightArm.rotation.x = attacking ? -1.1 - sw : -0.3 - sw * 0.4;
          head.rotation.y = moving ? Math.sin(t * 4) * 0.18 : 0;
        },
      };
    }

    case 'pirate': {
      const face = faceMat('pirate', '#efc190', (ctx) => {
        ctx.fillStyle = '#1d1b24';
        ctx.fillRect(0, 5, 16, 1);
        ctx.fillRect(3, 5, 4, 4);
        ctx.fillStyle = '#1b1b22';
        ctx.fillRect(10, 6, 3, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(11, 6, 1, 1);
        ctx.fillStyle = '#5c361e';
        ctx.fillRect(4, 11, 8, 3);
      });
      return buildHumanoid(root, {
        skin: 0xefc190,
        shirt: 0xc8282c,
        pants: 0x263248,
        trim: 0xf2c94c,
        face,
        extra(_body, head, _leftArm, rightArm) {
          addPart(head, solidMat(0x22202a), 0, 0.58, 0, 0.74, 0.12, 0.62);
          addPart(head, solidMat(0x22202a), 0, 0.72, -0.02, 0.52, 0.2, 0.44);
          addPart(head, solidMat(0xf2c94c), 0, 0.7, 0.21, 0.2, 0.1, 0.04);
          addPart(rightArm, solidMat(0xd0d8e2), 0, -0.46, 0.36, 0.08, 0.1, 0.66);
        },
      });
    }

    case 'pharaoh_boss': {
      const face = faceMat('pharaoh_boss', '#e6c288', (ctx) => {
        ctx.fillStyle = '#1b3d7a';
        ctx.fillRect(0, 0, 16, 4);
        ctx.fillStyle = '#ffd23f';
        ctx.fillRect(0, 2, 16, 1);
        drawEyes(ctx, '#3ef2ff', '#ffffff', 6);
        ctx.fillStyle = '#1b3d7a';
        ctx.fillRect(7, 12, 2, 4);
      }, 0x102830);
      return buildHumanoid(root, {
        skin: 0xe6c288,
        shirt: 0x1e4a8a,
        pants: 0xf2e1bc,
        trim: 0xffd23f,
        face,
        scale: 1.35,
        extra(body, head, _leftArm, rightArm) {
          const gold = solidMat(0xffd23f, { emissive: 0x3a2600 });
          const lapis = solidMat(0x1f4fbf);
          addPart(head, lapis, 0, 0.56, 0, 0.76, 0.22, 0.62);
          addPart(head, gold, 0, 0.62, 0.26, 0.14, 0.22, 0.12);
          addPart(head, gold, -0.36, 0.2, 0, 0.14, 0.56, 0.44);
          addPart(head, gold, 0.36, 0.2, 0, 0.14, 0.56, 0.44);
          addPart(body, gold, 0, 1.24, 0.04, 0.68, 0.14, 0.42);
          addPart(rightArm, gold, 0, -0.44, 0.28, 0.09, 1.15, 0.09);
          addPart(rightArm, solidMat(0x5ff7f2, { emissive: 0x1a6868 }), 0, 0.14, 0.28, 0.2, 0.2, 0.2);
        },
      });
    }

    case 'dark_knight_boss': {
      const face = faceMat('dark_knight_boss', '#2a2c38', (ctx) => {
        ctx.fillStyle = '#15161e';
        ctx.fillRect(2, 6, 12, 3);
        ctx.fillStyle = '#c45cff';
        ctx.fillRect(3, 7, 4, 2);
        ctx.fillRect(9, 7, 4, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(4, 7, 1, 1);
        ctx.fillRect(10, 7, 1, 1);
      }, 0x260c3a);
      return buildHumanoid(root, {
        skin: 0x2a2c38,
        shirt: 0x353848,
        pants: 0x242632,
        trim: 0x9e2436,
        face,
        scale: 1.4,
        extra(body, head, leftArm, rightArm) {
          const steel = solidMat(0x4b5064);
          addPart(head, steel, -0.28, 0.56, 0, 0.12, 0.32, 0.12);
          addPart(head, steel, 0.28, 0.56, 0, 0.12, 0.32, 0.12);
          addPart(body, solidMat(0x8e1b2c), 0, 0.86, -0.24, 0.66, 0.96, 0.08);
          addPart(leftArm, steel, -0.06, 0.02, 0, 0.3, 0.22, 0.32);
          addPart(rightArm, steel, 0.06, 0.02, 0, 0.3, 0.22, 0.32);
          addPart(leftArm, solidMat(0x2a2c38), -0.14, -0.4, 0.16, 0.1, 0.58, 0.44);
          addPart(rightArm, solidMat(0x8b62c8, { emissive: 0x2b124d }), 0, -0.44, 0.44, 0.1, 0.12, 0.88);
        },
      });
    }
  }
}

export function makeMob(kind: string): MobRig {
  const canonical = normalizeKind(kind);
  const group = new THREE.Group();
  const detail = new THREE.Group();
  group.add(detail);

  const built = buildMobParts(detail, canonical);

  // Versión LOD de un solo cubo para distancias mayores de 24 bloques.
  const lodMesh = new THREE.Mesh(UNIT_BOX, solidMat(built.lodColor));
  lodMesh.scale.set(0.7, built.lodHeight, 0.7);
  lodMesh.position.y = built.lodHeight * 0.5;
  lodMesh.visible = false;
  group.add(lodMesh);

  let isFar = false;

  return {
    group,
    animate(t: number, moving: boolean, attacking: boolean): void {
      if (isFar) return;
      built.animate(t, moving, attacking);
    },
    setLod(far: boolean): void {
      if (isFar === far) return;
      isFar = far;
      detail.visible = !far;
      lodMesh.visible = far;
    },
    dispose(): void {
      group.clear();
    },
  };
}
