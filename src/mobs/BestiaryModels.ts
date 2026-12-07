import * as THREE from 'three';
import { addCube } from './MobSupport';

export type MonsterKind = 'zombie' | 'skeleton' | 'spider' | 'slime' | 'mummy' | 'ghost';

const ink = new THREE.MeshBasicMaterial({ color: 0x292039 });
const eye = new THREE.MeshBasicMaterial({ color: 0xfff4d4 });
const materials = new Map<number, THREE.MeshLambertMaterial>();
const mist = new THREE.MeshLambertMaterial({
  color: 0xb9e8ff,
  transparent: true,
  opacity: 0.52,
  depthWrite: false,
});

function paint(color: number): THREE.MeshLambertMaterial {
  let material = materials.get(color);
  if (!material) {
    material = new THREE.MeshLambertMaterial({ color, flatShading: true });
    materials.set(color, material);
  }
  return material;
}

export function makeMonsterModel(kind: MonsterKind): THREE.Group {
  const model = new THREE.Group();
  const box = (
    color: number | THREE.Material,
    x: number, y: number, z: number,
    width: number, height: number, depth: number,
  ) => addCube(model, typeof color === 'number' ? paint(color) : color, x, y, z, width, height, depth);

  const eyes = (y: number, z: number, spacing: number, material: THREE.Material = ink) => {
    for (const side of [-1, 1]) box(material, side * spacing, y, z, 0.09, 0.1, 0.035);
  };

  switch (kind) {
    case 'zombie':
      box(0x655777, 0, 0.36, 0, 0.56, 0.66, 0.37);
      box(0xd38956, 0, 0.93, 0, 0.72, 0.63, 0.44);
      box(0x9b82be, 0, 1.55, 0.06, 0.7, 0.63, 0.58);
      box(0xe9a957, -0.16, 1.91, 0.06, 0.34, 0.12, 0.62);
      box(0xffcc88, -0.13, 1.02, 0.23, 0.18, 0.17, 0.05);
      for (const side of [-1, 1]) {
        box(0x9b82be, side * 0.45, 1.12, 0.35, 0.18, 0.19, 0.74);
        box(0x3e3558, side * 0.17, 0.14, 0.1, 0.23, 0.28, 0.39);
      }
      eyes(1.59, 0.36, 0.15);
      break;

    case 'skeleton':
      box(0xffe6b3, 0, 1.51, 0.05, 0.59, 0.54, 0.47);
      box(0x427da1, 0, 1.8, 0.04, 0.68, 0.13, 0.54);
      box(0xffe6b3, 0, 0.85, 0, 0.15, 0.63, 0.23);
      box(0xffe6b3, 0, 1.02, 0.03, 0.52, 0.27, 0.29);
      box(0x427da1, 0, 0.56, 0, 0.47, 0.13, 0.27);
      for (const side of [-1, 1]) {
        box(0xffe6b3, side * 0.14, 0.27, 0, 0.14, 0.54, 0.18);
        box(0xffe6b3, side * 0.35, 0.88, 0.13, 0.13, 0.47, 0.14).rotation.x = -0.55;
      }
      eyes(1.55, 0.29, 0.13);
      break;

    case 'spider':
      box(0x554376, 0, 0.47, -0.19, 0.81, 0.55, 0.86);
      box(0xc383b1, 0, 0.75, -0.24, 0.42, 0.11, 0.41);
      box(0x755790, 0, 0.42, 0.42, 0.65, 0.45, 0.48);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const leg = box(0x655087, side * 0.51, 0.25, -0.46 + i * 0.23, 0.5, 0.13, 0.13);
          leg.rotation.z = side * -0.45;
          leg.rotation.y = side * (1.5 - i) * 0.34;
        }
      }
      eyes(0.49, 0.67, 0.15, eye);
      eyes(0.37, 0.67, 0.08, eye);
      break;

    case 'slime':
      box(0xe6a13a, 0, 0.13, 0, 0.96, 0.26, 0.79);
      box(0xfbc45d, 0, 0.47, 0, 0.83, 0.63, 0.7);
      box(0xffe18b, -0.18, 0.84, -0.04, 0.3, 0.15, 0.34);
      eyes(0.54, 0.36, 0.18);
      box(0x935834, 0, 0.35, 0.36, 0.12, 0.045, 0.028);
      break;

    case 'mummy':
      box(0xd5ae7e, 0, 0.85, 0, 0.68, 0.78, 0.49);
      box(0xefd4a1, 0, 1.51, 0.02, 0.66, 0.6, 0.58);
      box(0x8a624c, 0, 1.56, 0.05, 0.67, 0.15, 0.57);
      box(0xffe7b5, 0, 0.81, 0.05, 0.73, 0.13, 0.51).rotation.z = 0.23;
      box(0x58a99a, 0, 1.08, 0.27, 0.17, 0.19, 0.07);
      for (const side of [-1, 1]) {
        box(0xe9c896, side * 0.4, 0.89, 0.1, 0.16, 0.57, 0.22);
        box(0xe9c896, side * 0.19, 0.26, 0.04, 0.24, 0.52, 0.36);
      }
      eyes(1.56, 0.34, 0.15, eye);
      break;

    case 'ghost':
      box(mist, 0, 0.87, 0, 0.75, 0.83, 0.57);
      box(mist, 0, 1.43, 0.03, 0.61, 0.29, 0.51);
      box(mist, -0.23, 0.36, 0, 0.24, 0.19, 0.42);
      box(mist, 0.16, 0.27, -0.09, 0.26, 0.36, 0.31);
      box(mist, -0.49, 0.87, 0.06, 0.21, 0.2, 0.32);
      box(mist, 0.49, 0.98, 0.06, 0.21, 0.2, 0.32);
      eyes(1.09, 0.3, 0.16);
      box(0x799dcc, 0, 0.92, 0.3, 0.13, 0.05, 0.03);
      break;
  }

  return model;
}
