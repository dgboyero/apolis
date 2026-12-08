import * as THREE from 'three';
import type { PetKind } from './FunState';

// Modelos de cubos de las mascotas (diseño propio). Miran hacia -Z y tienen los pies en y = 0.
export interface PetModel {
  root: THREE.Group;
  body: THREE.Group; // todo menos las patas: rebota al andar
  head: THREE.Group;
  legs: THREE.Object3D[];
  tail: THREE.Object3D;
  ears: THREE.Object3D[];
  wings: THREE.Object3D[];
}

const cube = new THREE.BoxGeometry(1, 1, 1);
const materials = new Map<number, THREE.MeshLambertMaterial>();
const mat = (color: number) => {
  let m = materials.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    materials.set(color, m);
  }
  return m;
};

function box(parent: THREE.Object3D, color: number, x: number, y: number, z: number, w: number, h: number, d: number): THREE.Mesh {
  const m = new THREE.Mesh(cube, mat(color));
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  parent.add(m);
  return m;
}

// Pivote: grupo colocado en (x, y, z) del que cuelga una pieza (pata, cola, oreja, ala).
function pivot(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export function buildPetModel(kind: PetKind): PetModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const legs: THREE.Object3D[] = [];
  const ears: THREE.Object3D[] = [];
  const wings: THREE.Object3D[] = [];
  let head: THREE.Group;
  let tail: THREE.Group;

  if (kind === 'dog') {
    const fur = 0xd9a066, dark = 0x7a4a26, light = 0xf3dcb5;
    box(body, fur, 0, 0.42, 0, 0.42, 0.34, 0.7);
    box(body, light, 0, 0.33, -0.05, 0.3, 0.12, 0.5);
    head = pivot(body, 0, 0.62, -0.38);
    box(head, fur, 0, 0.05, -0.05, 0.4, 0.36, 0.36);
    box(head, light, 0, -0.03, -0.28, 0.22, 0.16, 0.16);
    box(head, 0x222222, 0, 0.03, -0.37, 0.09, 0.07, 0.04);
    box(head, 0x1b1b1b, -0.1, 0.12, -0.235, 0.06, 0.07, 0.02);
    box(head, 0x1b1b1b, 0.1, 0.12, -0.235, 0.06, 0.07, 0.02);
    box(head, 0xff7a8a, 0, -0.12, -0.3, 0.1, 0.03, 0.08);
    for (const sx of [-1, 1]) {
      const ear = pivot(head, sx * 0.21, 0.2, 0);
      box(ear, dark, 0, -0.14, 0, 0.08, 0.3, 0.18);
      ears.push(ear);
    }
    tail = pivot(body, 0, 0.55, 0.34);
    box(tail, fur, 0, 0.12, 0.05, 0.08, 0.26, 0.08);
    for (const [x, z] of [[-0.13, -0.25], [0.13, -0.25], [-0.13, 0.25], [0.13, 0.25]]) {
      const leg = pivot(root, x, 0.3, z);
      box(leg, fur, 0, -0.15, 0, 0.12, 0.3, 0.12);
      box(leg, light, 0, -0.27, -0.01, 0.13, 0.06, 0.14);
      legs.push(leg);
    }
  } else if (kind === 'cat') {
    const fur = 0xf0a04b, stripe = 0xc06a1e, light = 0xfff1de;
    box(body, fur, 0, 0.38, 0, 0.34, 0.28, 0.64);
    for (const z of [-0.15, 0.02, 0.19]) box(body, stripe, 0, 0.525, z, 0.3, 0.02, 0.06);
    box(body, light, 0, 0.27, -0.04, 0.24, 0.08, 0.46);
    head = pivot(body, 0, 0.6, -0.34);
    box(head, fur, 0, 0.04, -0.04, 0.38, 0.32, 0.32);
    box(head, light, 0, -0.04, -0.21, 0.2, 0.12, 0.06);
    box(head, 0xff8fa3, 0, 0.0, -0.245, 0.06, 0.04, 0.02);
    box(head, 0x2fbf71, -0.09, 0.09, -0.205, 0.07, 0.08, 0.02);
    box(head, 0x2fbf71, 0.09, 0.09, -0.205, 0.07, 0.08, 0.02);
    box(head, 0x111111, -0.09, 0.09, -0.215, 0.025, 0.07, 0.02);
    box(head, 0x111111, 0.09, 0.09, -0.215, 0.025, 0.07, 0.02);
    for (const sx of [-1, 1]) {
      const ear = pivot(head, sx * 0.12, 0.2, -0.02);
      box(ear, fur, 0, 0.06, 0, 0.1, 0.12, 0.06);
      box(ear, 0xff9fb2, 0, 0.05, -0.03, 0.05, 0.07, 0.02);
      ears.push(ear);
    }
    tail = pivot(body, 0, 0.45, 0.31);
    box(tail, fur, 0, 0.2, 0.04, 0.07, 0.42, 0.07);
    box(tail, stripe, 0, 0.38, 0.04, 0.075, 0.07, 0.075);
    for (const [x, z] of [[-0.1, -0.22], [0.1, -0.22], [-0.1, 0.22], [0.1, 0.22]]) {
      const leg = pivot(root, x, 0.26, z);
      box(leg, fur, 0, -0.13, 0, 0.1, 0.26, 0.1);
      box(leg, light, 0, -0.23, -0.01, 0.105, 0.05, 0.11);
      legs.push(leg);
    }
  } else if (kind === 'horse') {
    // Caballito: más grande que las otras mascotas, ya tiene tamaño de montura.
    const coat = 0xb5753e, mane = 0x4a2c17, light = 0xf1e0c5, hoof = 0x3b2a20;
    box(body, coat, 0, 0.82, 0, 0.5, 0.46, 1.1);
    box(body, light, 0, 0.6, -0.05, 0.4, 0.06, 0.8);
    box(body, 0xc0392b, 0, 1.07, 0.05, 0.52, 0.06, 0.42);
    head = pivot(body, 0, 1.05, -0.5);
    box(head, coat, 0, 0.12, -0.02, 0.3, 0.5, 0.3);
    box(head, coat, 0, 0.3, -0.28, 0.28, 0.26, 0.42);
    box(head, light, 0, 0.24, -0.5, 0.22, 0.16, 0.06);
    box(head, 0x1b1b1b, -0.15, 0.38, -0.3, 0.02, 0.07, 0.07);
    box(head, 0x1b1b1b, 0.15, 0.38, -0.3, 0.02, 0.07, 0.07);
    box(head, mane, 0, 0.3, 0.14, 0.1, 0.5, 0.1);
    for (const sx of [-1, 1]) {
      const ear = pivot(head, sx * 0.09, 0.45, -0.12);
      box(ear, coat, 0, 0.07, 0, 0.07, 0.14, 0.06);
      ears.push(ear);
    }
    tail = pivot(body, 0, 0.98, 0.56);
    box(tail, mane, 0, -0.18, 0.08, 0.1, 0.42, 0.1);
    for (const [x, z] of [[-0.16, -0.4], [0.16, -0.4], [-0.16, 0.4], [0.16, 0.4]]) {
      const leg = pivot(root, x, 0.62, z);
      box(leg, coat, 0, -0.29, 0, 0.13, 0.58, 0.14);
      box(leg, hoof, 0, -0.58, 0, 0.15, 0.08, 0.16);
      legs.push(leg);
    }
  } else {
    const scale = 0x46c08a, belly = 0xffe28a, horn = 0xfff4d6, wing = 0x9be7c4;
    box(body, scale, 0, 0.42, 0, 0.4, 0.36, 0.6);
    box(body, belly, 0, 0.36, -0.06, 0.3, 0.24, 0.44);
    for (const z of [-0.18, 0, 0.18]) box(body, 0xff8a5c, 0, 0.62, z, 0.06, 0.06, 0.08);
    head = pivot(body, 0, 0.68, -0.32);
    box(head, scale, 0, 0.08, -0.04, 0.44, 0.38, 0.4);
    box(head, scale, 0, -0.01, -0.3, 0.3, 0.2, 0.18);
    box(head, 0x2d6e4e, -0.07, 0.03, -0.395, 0.04, 0.04, 0.02);
    box(head, 0x2d6e4e, 0.07, 0.03, -0.395, 0.04, 0.04, 0.02);
    box(head, 0xffffff, -0.12, 0.15, -0.245, 0.11, 0.12, 0.02);
    box(head, 0xffffff, 0.12, 0.15, -0.245, 0.11, 0.12, 0.02);
    box(head, 0x13233a, -0.11, 0.14, -0.255, 0.06, 0.08, 0.02);
    box(head, 0x13233a, 0.13, 0.14, -0.255, 0.06, 0.08, 0.02);
    for (const sx of [-1, 1]) {
      const h = pivot(head, sx * 0.13, 0.27, 0.06);
      box(h, horn, 0, 0.06, 0, 0.07, 0.14, 0.07);
      ears.push(h);
      const w = pivot(body, sx * 0.2, 0.58, 0.02);
      box(w, wing, sx * 0.2, 0.02, 0, 0.4, 0.04, 0.3);
      box(w, scale, sx * 0.08, 0.04, -0.12, 0.18, 0.05, 0.05);
      wings.push(w);
    }
    tail = pivot(body, 0, 0.4, 0.3);
    box(tail, scale, 0, 0, 0.16, 0.16, 0.14, 0.34);
    box(tail, 0xff8a5c, 0, 0.05, 0.36, 0.1, 0.12, 0.1);
    for (const [x, z] of [[-0.13, -0.2], [0.13, -0.2], [-0.13, 0.2], [0.13, 0.2]]) {
      const leg = pivot(root, x, 0.26, z);
      box(leg, scale, 0, -0.13, 0, 0.13, 0.26, 0.14);
      box(leg, horn, 0, -0.24, -0.06, 0.13, 0.04, 0.04);
      legs.push(leg);
    }
  }
  root.traverse((o) => {
    o.castShadow = false;
  });
  return { root, body, head, legs, tail, ears, wings };
}

// Animación: andar, mover la cola, olfatear (cabeza abajo), aletear y saltar de alegría.
export function animatePet(m: PetModel, t: number, speed: number, sniff: number, happy: number, airborne: boolean): void {
  const walk = Math.min(1, speed / 3);
  const swing = Math.sin(t * 14) * 0.7 * walk;
  m.legs.forEach((leg, i) => {
    leg.rotation.x = airborne ? (i < 2 ? -0.6 : 0.6) : (i === 0 || i === 3 ? swing : -swing);
  });
  m.body.position.y = Math.abs(Math.sin(t * 14)) * 0.04 * walk;
  const wag = 4 + happy * 14;
  m.tail.rotation.y = Math.sin(t * wag) * (0.35 + happy * 0.4);
  m.tail.rotation.x = -0.3 - happy * 0.3;
  m.head.rotation.x = sniff * 0.55 + Math.sin(t * 20) * 0.05 * sniff;
  m.head.rotation.y = sniff > 0 ? Math.sin(t * 3) * 0.4 * sniff : 0;
  m.ears.forEach((ear, i) => {
    ear.rotation.z = (i === 0 ? 1 : -1) * (0.1 + Math.sin(t * 6 + i) * 0.08 * (1 + happy));
  });
  m.wings.forEach((w, i) => {
    const flap = airborne || happy > 0.3 ? Math.sin(t * 22) * 0.8 : Math.sin(t * 3) * 0.15;
    w.rotation.z = (i === 0 ? 1 : -1) * (0.25 + flap);
  });
}
