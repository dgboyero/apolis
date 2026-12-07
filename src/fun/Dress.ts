import * as THREE from 'three';
import { CAPES, HATS, SHIRTS } from './catalog';

// Ropa de cubos para el muñeco de los demás jugadores (gorro, capa y camiseta).
// El muñeco mira hacia -z (ahí tiene los ojos) y mide unos 1,75.
const box = new THREE.BoxGeometry(1, 1, 1);
const mats = new Map<number, THREE.MeshLambertMaterial>();
function mat(color: number): THREE.MeshLambertMaterial {
  let m = mats.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    mats.set(color, m);
  }
  return m;
}

function add(g: THREE.Group, color: number, x: number, y: number, z: number, w: number, h: number, d: number): THREE.Mesh {
  const m = new THREE.Mesh(box, mat(color));
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  g.add(m);
  return m;
}

// La cabeza va de 1,24 a 1,74.
export function buildHat(id: string): THREE.Group {
  const g = new THREE.Group();
  const top = 1.74;
  switch (id) {
    case 'cap':
      add(g, 0xd62828, 0, top + 0.05, 0, 0.54, 0.1, 0.54);
      add(g, 0xd62828, 0, top - 0.01, -0.35, 0.4, 0.04, 0.22);
      break;
    case 'wool':
      add(g, 0x2a9d8f, 0, top + 0.08, 0, 0.54, 0.18, 0.54);
      add(g, 0xffffff, 0, top + 0.22, 0, 0.14, 0.12, 0.14);
      break;
    case 'flower':
      add(g, 0xffd23f, 0.12, top + 0.06, -0.1, 0.1, 0.1, 0.1);
      for (const [dx, dz] of [[0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]]) add(g, 0xff7eb6, 0.12 + dx, top + 0.05, -0.1 + dz, 0.1, 0.06, 0.1);
      break;
    case 'chef':
      add(g, 0xffffff, 0, top + 0.06, 0, 0.52, 0.1, 0.52);
      add(g, 0xffffff, 0, top + 0.26, 0, 0.6, 0.32, 0.6);
      break;
    case 'pirate':
      add(g, 0x1b1b1b, 0, top + 0.04, 0, 0.9, 0.08, 0.5);
      add(g, 0x1b1b1b, 0, top + 0.16, 0, 0.5, 0.18, 0.42);
      add(g, 0xffffff, 0, top + 0.17, -0.215, 0.1, 0.1, 0.02);
      break;
    case 'horns':
      add(g, 0x9aa3ad, 0, top + 0.05, 0, 0.56, 0.14, 0.56);
      add(g, 0xf4efe1, 0.34, top + 0.12, 0, 0.14, 0.1, 0.1);
      add(g, 0xf4efe1, 0.42, top + 0.24, 0, 0.08, 0.16, 0.08);
      add(g, 0xf4efe1, -0.34, top + 0.12, 0, 0.14, 0.1, 0.1);
      add(g, 0xf4efe1, -0.42, top + 0.24, 0, 0.08, 0.16, 0.08);
      break;
    case 'hat_star':
      add(g, 0x3d5afe, 0, top + 0.08, 0, 0.54, 0.16, 0.54);
      add(g, 0xffd23f, 0, top + 0.3, 0, 0.22, 0.22, 0.06);
      add(g, 0xffd23f, 0, top + 0.3, 0, 0.32, 0.08, 0.06);
      break;
    case 'hat_wizard':
      add(g, 0x5b2a86, 0, top + 0.04, 0, 0.8, 0.06, 0.8);
      add(g, 0x5b2a86, 0, top + 0.18, 0, 0.44, 0.22, 0.44);
      add(g, 0x5b2a86, 0, top + 0.38, 0, 0.3, 0.2, 0.3);
      add(g, 0x5b2a86, 0.04, top + 0.54, 0, 0.16, 0.14, 0.16);
      add(g, 0xffd23f, 0, top + 0.18, -0.225, 0.1, 0.1, 0.02);
      break;
    case 'hat_crown':
      add(g, 0xffc800, 0, top + 0.06, 0, 0.54, 0.12, 0.54);
      for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2], [0, -0.22]]) add(g, 0xffc800, dx, top + 0.18, dz, 0.1, 0.14, 0.1);
      add(g, 0xe63946, 0, top + 0.08, -0.275, 0.08, 0.06, 0.02);
      break;
    default:
      break;
  }
  return g;
}

export function buildCape(id: string): THREE.Group {
  const g = new THREE.Group();
  const item = CAPES.find((c) => c.id === id);
  if (!item || id === 'none' || item.color === undefined) return g;
  const cape = add(g, item.color, 0, 0.82, 0.21, 0.58, 0.9, 0.04);
  cape.rotation.x = 0.12;
  if (id === 'cape_rainbow') {
    const colors = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93];
    colors.forEach((c, i) => {
      const s = add(g, c, 0, 1.2 - i * 0.18, 0.235, 0.6, 0.18, 0.02);
      s.rotation.x = 0.12;
    });
  }
  if (id === 'cape_star' || id === 'cape_galaxy') {
    for (const [x, y] of [[-0.15, 1.05], [0.12, 0.85], [-0.05, 0.6], [0.18, 0.5], [-0.2, 0.75]]) {
      const s = add(g, id === 'cape_star' ? 0xffd23f : 0xc77dff, x, y, 0.24, 0.07, 0.07, 0.02);
      s.rotation.x = 0.12;
    }
  }
  return g;
}

export function buildShirt(index: number): THREE.Group {
  const g = new THREE.Group();
  const item = SHIRTS[index];
  if (!item || item.color === undefined) return g;
  add(g, item.color, 0, 0.91, 0, 0.62, 0.62, 0.38);
  return g;
}

// Muñeco completo para la vista previa (también se usa para ver tu ropa en el panel).
export function shirtColor(index: number): number {
  return SHIRTS[index]?.color ?? 0x2f6fd6;
}

export function hatExists(id: string): boolean {
  return HATS.some((h) => h.id === id);
}
