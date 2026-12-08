import * as THREE from 'three';
import type { GiantId, GiantPart } from './types';
import type { GiantLook } from './defs';

// Gigante hecho de bloques: piernas, cuerpo, brazos y cabeza con piezas propias de cada uno.
// Origen en los pies, mirando a +z. Unos 9 bloques de alto con escala 1.
const box = new THREE.BoxGeometry(1, 1, 1);

export interface GiantParts {
  root: THREE.Group; // se mueve y gira
  body: THREE.Group; // baja al arrodillarse
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  head: THREE.Group;
  shieldL: THREE.Mesh;
  shieldR: THREE.Mesh;
  core: THREE.Mesh;
  coreCover: THREE.Mesh;
  back: THREE.Mesh;
  glowMats: THREE.MeshBasicMaterial[]; // ojos y adornos que laten
  coreMat: THREE.MeshBasicMaterial;
  backMat: THREE.MeshBasicMaterial;
  shieldMat: THREE.MeshLambertMaterial;
  dispose(): void;
}

export function buildGiant(id: GiantId, look: GiantLook, scale: number): GiantParts {
  const mats: THREE.Material[] = [];
  const lambert = (color: number, emissive = 0) => {
    const m = new THREE.MeshLambertMaterial({ color, emissive });
    mats.push(m);
    return m;
  };
  const basic = (color: number, opacity = 1) => {
    const m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity });
    mats.push(m);
    return m;
  };
  const add = (g: THREE.Object3D, m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(box, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    g.add(mesh);
    return mesh;
  };

  const body = lambert(look.body);
  const dark = lambert(look.dark);
  const accent = lambert(look.accent, id === 'fire' || id === 'shadow' ? look.accent : 0);
  const glow = basic(look.glow);
  const coreMat = basic(look.glow);
  const backMat = basic(look.glow);
  const shieldMat = lambert(look.shield, look.shield);
  shieldMat.emissiveIntensity = 0.45;

  const root = new THREE.Group();
  const inner = new THREE.Group();
  inner.scale.setScalar(scale);
  root.add(inner);
  const bodyG = new THREE.Group();
  inner.add(bodyG);

  // Piernas con pivote en la cadera.
  const leg = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 3.3, 0);
    add(g, dark, 0, -1.65, 0, 1.6, 3.3, 1.6);
    add(g, body, 0, -3.05, 0.25, 1.8, 0.5, 2.1);
    bodyG.add(g);
    return g;
  };
  const legL = leg(-1.25);
  const legR = leg(1.25);
  // Escudos de cristal en las rodillas.
  const shieldL = add(legL, shieldMat, 0, -1.4, 0.95, 1.3, 1.3, 0.5);
  const shieldR = add(legR, shieldMat, 0, -1.4, 0.95, 1.3, 1.3, 0.5);

  // Tronco.
  add(bodyG, body, 0, 5.0, 0, 4.4, 3.4, 2.6);
  add(bodyG, dark, 0, 3.45, 0, 3.8, 0.5, 2.3);
  // Núcleo del pecho con su tapa (la tapa se aparta al abrirse).
  const core = add(bodyG, coreMat, 0, 5.0, 1.36, 1.3, 1.3, 0.3);
  const coreCover = add(bodyG, dark, 0, 5.0, 1.5, 1.6, 1.6, 0.25);
  // Punto débil de la espalda.
  const back = add(bodyG, backMat, 0, 5.2, -1.36, 1.4, 1.4, 0.3);

  // Brazos con pivote en el hombro.
  const arm = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 6.3, 0);
    add(g, body, 0, 0, 0, 1.5, 1.2, 1.5);
    add(g, dark, 0, -1.8, 0, 1.2, 2.8, 1.2);
    add(g, body, 0, -3.6, 0.1, 1.6, 1.4, 1.6);
    bodyG.add(g);
    return g;
  };
  const armL = arm(-2.95);
  const armR = arm(2.95);

  // Cabeza.
  const head = new THREE.Group();
  head.position.set(0, 6.7, 0);
  bodyG.add(head);
  add(head, body, 0, 1.15, 0, 2.5, 2.3, 2.3);
  add(head, glow, -0.55, 1.35, 1.16, 0.5, 0.35, 0.05);
  add(head, glow, 0.55, 1.35, 1.16, 0.5, 0.35, 0.05);
  add(head, dark, 0, 0.55, 1.16, 1.2, 0.22, 0.05); // boca amable

  // Adornos de cada gigante.
  switch (id) {
    case 'fire':
      for (const [x, y, z] of [[-1.2, 4.2, 1.31], [1.1, 5.9, 1.31], [-0.4, 3.9, -1.31], [1.5, 4.6, -1.31]]) add(bodyG, accent, x, y, z, 0.9, 0.18, 0.05);
      for (const [x, h] of [[-0.8, 0.7], [0, 1.1], [0.8, 0.8]]) add(head, accent, x, 2.3 + h / 2, 0, 0.5, h, 0.5);
      add(armL, accent, 0, -3.6, 0.9, 0.9, 0.3, 0.05);
      add(armR, accent, 0, -3.6, 0.9, 0.9, 0.3, 0.05);
      break;
    case 'ice':
      for (const x of [-2.95, 2.95]) for (const dx of [-0.45, 0, 0.45]) add(bodyG, accent, x + dx, 7.05, 0, 0.3, 0.6, 0.3);
      add(head, accent, 0, 2.4, 0, 2.6, 0.35, 2.4);
      for (const x of [-0.9, 0, 0.9]) add(head, glow, x, 2.75, 0.7, 0.25, 0.5, 0.25);
      add(bodyG, accent, 0, 6.6, 0, 4.5, 0.3, 2.7);
      break;
    case 'sky': {
      for (const side of [-1, 1]) {
        const wing = new THREE.Group();
        wing.position.set(side * 1.3, 5.8, -1.4);
        add(wing, accent, side * 0.9, 0, -0.2, 1.8, 0.25, 0.9);
        add(wing, accent, side * 1.9, -0.25, -0.3, 1.2, 0.22, 0.7);
        wing.rotation.z = side * 0.35;
        bodyG.add(wing);
      }
      for (const x of [-2.95, 2.95]) add(bodyG, lambert(0xffffff), x, 7.1, 0, 1.9, 0.6, 1.9);
      add(head, accent, 0, 2.45, 0, 0.6, 0.6, 0.6);
      break;
    }
    case 'sweet':
      for (const y of [4.1, 5.0, 5.9]) add(bodyG, accent, 0, y, 1.33, 4.45, 0.16, 0.05);
      for (const y of [4.55, 5.45]) add(bodyG, lambert(0x2fa35a), -1.5, y, 1.36, 0.4, 0.4, 0.08);
      add(head, accent, 0, 2.4, 0, 2.6, 0.3, 2.4);
      for (const side of [-1, 1]) {
        add(head, lambert(0xffffff), side * 1.0, 2.9, 0, 0.3, 0.9, 0.3);
        add(head, lambert(0xd62828), side * 1.0, 3.2, 0, 0.32, 0.25, 0.32);
      }
      break;
    case 'shadow': {
      // Cabeza de calabaza con cara de farolillo y farolillos en las manos.
      const pumpkin = lambert(0xf57c00, 0x3a1a00);
      add(head, pumpkin, 0, 1.15, 0, 2.7, 2.4, 2.5);
      add(head, lambert(0x4e7a27), 0, 2.55, 0, 0.4, 0.5, 0.4);
      add(head, glow, -0.6, 1.45, 1.27, 0.5, 0.45, 0.05);
      add(head, glow, 0.6, 1.45, 1.27, 0.5, 0.45, 0.05);
      add(head, glow, 0, 0.65, 1.27, 1.4, 0.3, 0.05);
      for (const a of [armL, armR]) {
        add(a, dark, 0, -4.5, 0.2, 0.1, 0.5, 0.1);
        add(a, glow, 0, -5.0, 0.2, 0.55, 0.6, 0.55);
      }
      break;
    }
    case 'moon':
      for (const [x, y, z] of [[-1.2, 5.6, 1.31], [1.3, 4.3, 1.31], [0.9, 6.0, -1.31], [-1.4, 4.0, -1.31]]) add(bodyG, accent, x, y, z, 0.6, 0.6, 0.05);
      add(head, glow, 0.7, 2.55, 0, 0.35, 0.8, 0.35);
      add(head, glow, 0.35, 2.85, 0, 0.35, 0.35, 0.35);
      add(head, accent, -0.6, 1.9, 1.16, 0.4, 0.4, 0.05);
      break;
  }

  const glowMats = [glow];
  root.traverse((o) => { o.frustumCulled = false; });
  return {
    root, body: bodyG, legL, legR, armL, armR, head, shieldL, shieldR, core, coreCover, back,
    glowMats, coreMat, backMat, shieldMat,
    dispose: () => mats.forEach((m) => m.dispose()),
  };
}

// Robot ayudante: cubito con antena que acompaña si juegas solo.
export function buildHelper(): { root: THREE.Group; antenna: THREE.Mesh; dispose(): void } {
  const mats = [
    new THREE.MeshLambertMaterial({ color: 0x3fa7d6 }),
    new THREE.MeshLambertMaterial({ color: 0xf2f2f2 }),
    new THREE.MeshBasicMaterial({ color: 0x7dff6a }),
    new THREE.MeshLambertMaterial({ color: 0x2b2d42 }),
  ];
  const root = new THREE.Group();
  const add = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const mesh = new THREE.Mesh(box, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    root.add(mesh);
    return mesh;
  };
  add(mats[3], -0.2, 0.15, 0, 0.25, 0.3, 0.3);
  add(mats[3], 0.2, 0.15, 0, 0.25, 0.3, 0.3);
  add(mats[0], 0, 0.6, 0, 0.8, 0.6, 0.6);
  add(mats[1], 0, 1.15, 0, 0.7, 0.55, 0.6);
  add(mats[2], -0.15, 1.2, 0.31, 0.12, 0.12, 0.02);
  add(mats[2], 0.15, 1.2, 0.31, 0.12, 0.12, 0.02);
  add(mats[3], 0, 1.55, 0, 0.05, 0.3, 0.05);
  const antenna = add(mats[2], 0, 1.75, 0, 0.14, 0.14, 0.14);
  return { root, antenna, dispose: () => mats.forEach((m) => m.dispose()) };
}

// Partes que se pueden golpear y su malla (para apuntar con el dedo o con el botón).
export function partMesh(parts: GiantParts, part: GiantPart): THREE.Mesh {
  return part === 'shieldL' ? parts.shieldL : part === 'shieldR' ? parts.shieldR : part === 'core' ? parts.core : parts.back;
}
