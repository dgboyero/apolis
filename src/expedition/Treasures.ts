import * as THREE from 'three';
import type { Bag } from './Nature';
import { CAVE, FALL, POOL_Y, caveFloor, height, shoreZ } from './Terrain';

// Cinco tesoros de explorador hechos con piezas sencillas y un brillo encima para verlos de lejos.
export interface TreasureDef {
  id: string;
  name: string;
  emoji: string;
  where: string;
  found: string;
}

export const TREASURES: TreasureDef[] = [
  { id: 'fossil', name: 'Fósil de amonites', emoji: '🐚', where: 'Está en el fondo de la cueva del oeste', found: 'Has hallado un fósil marino de hace millones de años.' },
  { id: 'chest', name: 'Cofre de madera', emoji: '🧰', where: 'Está detrás de la cascada', found: 'Un cofre secreto escondido detrás del agua. ¡Qué gran hallazgo!' },
  { id: 'bottle', name: 'Botella con mensaje', emoji: '🍾', where: 'Está en la playa, junto al agua', found: 'Una botella llegó con la marea y guarda un saludo viajero.' },
  { id: 'compass', name: 'Brújula antigua', emoji: '🧭', where: 'Está en el bosque del este', found: 'Esta brújula antigua siempre señala el norte para no perderte.' },
  { id: 'spyglass', name: 'Catalejo de latón', emoji: '🔭', where: 'Está en lo alto de la roca grande', found: 'Desde lo alto, este catalejo te deja ver hasta el horizonte.' },
];

export interface Treasure {
  def: TreasureDef;
  root: THREE.Group;
  pos: THREE.Vector3;
  taken: boolean;
}

function m(bag: Bag, color: number, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra });
  bag.materials.add(mat);
  return mat;
}

function mesh(bag: Bag, g: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  bag.geometries.add(g);
  const me = new THREE.Mesh(g, mat);
  me.castShadow = true;
  return me;
}

function model(bag: Bag, id: string): THREE.Group {
  const g = new THREE.Group();
  const brass = m(bag, 0xc9a13b, { metalness: 0.9, roughness: 0.3 });
  if (id === 'fossil') {
    const shell = mesh(bag, new THREE.TorusGeometry(0.28, 0.12, 8, 18), m(bag, 0xd8c7a3, { roughness: 0.8 }));
    shell.position.y = 0.4;
    const core = mesh(bag, new THREE.TorusGeometry(0.12, 0.06, 6, 12), m(bag, 0xbfa77f, { roughness: 0.8 }));
    core.position.y = 0.4;
    g.add(shell, core);
  } else if (id === 'chest') {
    const wood = m(bag, 0x8b5a2b, { roughness: 0.8 });
    const body = mesh(bag, new THREE.BoxGeometry(0.8, 0.45, 0.5), wood);
    body.position.y = 0.23;
    const lid = mesh(bag, new THREE.CylinderGeometry(0.25, 0.25, 0.8, 10, 1, false, 0, Math.PI), wood);
    lid.rotation.z = Math.PI / 2;
    lid.position.y = 0.45;
    const band = mesh(bag, new THREE.BoxGeometry(0.1, 0.5, 0.52), brass);
    band.position.y = 0.3;
    g.add(body, lid, band);
  } else if (id === 'bottle') {
    const glass = m(bag, 0x6fbf73, { roughness: 0.1, transparent: true, opacity: 0.75 });
    const b = mesh(bag, new THREE.CylinderGeometry(0.12, 0.12, 0.45, 12), glass);
    b.rotation.z = Math.PI / 2.4;
    b.position.y = 0.15;
    const neck = mesh(bag, new THREE.CylinderGeometry(0.05, 0.08, 0.18, 10), glass);
    neck.rotation.z = Math.PI / 2.4;
    neck.position.set(-0.28, 0.25, 0);
    const paper = mesh(bag, new THREE.CylinderGeometry(0.06, 0.06, 0.3, 8), m(bag, 0xf3e5c0));
    paper.rotation.z = Math.PI / 2.4;
    paper.position.y = 0.15;
    g.add(b, neck, paper);
  } else if (id === 'compass') {
    const caseM = mesh(bag, new THREE.CylinderGeometry(0.3, 0.3, 0.1, 20), brass);
    caseM.position.y = 0.3;
    const face = mesh(bag, new THREE.CylinderGeometry(0.25, 0.25, 0.02, 20), m(bag, 0xf5efe0));
    face.position.y = 0.36;
    const needle = mesh(bag, new THREE.BoxGeometry(0.04, 0.02, 0.4), m(bag, 0xd32f2f));
    needle.position.y = 0.38;
    g.add(caseM, face, needle);
  } else {
    const tube = mesh(bag, new THREE.CylinderGeometry(0.08, 0.12, 0.9, 12), brass);
    tube.rotation.z = Math.PI / 2;
    tube.position.y = 0.2;
    const ring = mesh(bag, new THREE.TorusGeometry(0.12, 0.025, 6, 14), m(bag, 0x6d4c41));
    ring.rotation.y = Math.PI / 2;
    ring.position.set(0.15, 0.2, 0);
    g.add(tube, ring);
  }
  // Pedestal de luz para que se vea desde lejos.
  const glow = mesh(bag, new THREE.OctahedronGeometry(0.12, 0), m(bag, 0xfff3b0, { emissive: 0xffd54f, emissiveIntensity: 3 }));
  glow.position.y = 1.3;
  glow.name = 'glow';
  glow.castShadow = false;
  g.add(glow);
  g.scale.setScalar(1.25);
  return g;
}

function spot(id: string): THREE.Vector3 {
  switch (id) {
    case 'fossil': return new THREE.Vector3(CAVE.x1 + 2.5, caveFloor(), CAVE.z - 1);
    case 'chest': return new THREE.Vector3(FALL.x - 1.5, POOL_Y + 0.6, -59.6);
    case 'bottle': { const x = 24, z = shoreZ(24) + 2.5; return new THREE.Vector3(x, Math.max(0.1, height(x, z)), z); }
    case 'compass': return new THREE.Vector3(47, height(47, -21), -21);
    default: return new THREE.Vector3(-32, height(-32, 6), 6);
  }
}

export function buildTreasures(bag: Bag, taken: string[]): Treasure[] {
  return TREASURES.map((def) => {
    const root = model(bag, def.id);
    const pos = spot(def.id);
    root.position.copy(pos);
    const done = taken.includes(def.id);
    root.visible = !done;
    return { def, root, pos, taken: done };
  });
}
