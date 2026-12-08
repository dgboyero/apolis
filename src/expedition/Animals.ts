import * as THREE from 'three';
import type { Bag } from './Nature';
import { CAVE, POOL, POOL_Y, caveFloor, height, riverX, shoreZ } from './Terrain';

// Seis animales low poly propios (cubos y conos) con su movimiento sencillo.
// Textos elegidos con Gemini (work/delegaciones/R-expedicion-recursos.md).
export interface AnimalDef {
  id: string;
  name: string;
  emoji: string;
  where: string;
  fact: string;
}

export const ANIMALS: AnimalDef[] = [
  { id: 'gull', name: 'Gaviota patiamarilla', emoji: '🕊️', where: 'Vuela sobre el mar', fact: 'Puede beber agua salada del mar porque tiene unas glándulas especiales que filtran la sal.' },
  { id: 'squirrel', name: 'Ardilla roja', emoji: '🐿️', where: 'Salta en el bosque del este', fact: 'Usa su cola peluda como paracaídas y timón para no caerse al saltar entre ramas.' },
  { id: 'kingfisher', name: 'Martín pescador', emoji: '🐦', where: 'Espera en una rama junto al río', fact: 'Se lanza de cabeza al río como una flecha azul para atrapar peces pequeños.' },
  { id: 'crab', name: 'Cangrejo corredor', emoji: '🦀', where: 'Anda por la playa', fact: 'Camina de lado muy rápido entre las rocas y puede volver a sacar una pata si la pierde.' },
  { id: 'otter', name: 'Nutria europea', emoji: '🦦', where: 'Nada en la poza de la cascada', fact: 'Cierra las orejas y la nariz bajo el agua y aguanta sin respirar hasta cuatro minutos.' },
  { id: 'bat', name: 'Murciélago de cueva', emoji: '🦇', where: 'Duerme dentro de la cueva', fact: 'Se orienta en la oscuridad con sonidos que rebotan en las paredes, como un radar.' },
];

export interface Animal {
  def: AnimalDef;
  root: THREE.Group;
  update(t: number, dt: number, player: THREE.Vector3): void;
  scared: number; // segundos que le quedan huyendo
  photoRange: number; // distancia máxima para una foto buena
}

function mat(bag: Bag, color: number, rough = 0.8): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
  bag.materials.add(m);
  return m;
}

function box(bag: Bag, w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const g = new THREE.BoxGeometry(w, h, d);
  bag.geometries.add(g);
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

function cone(bag: Bag, r: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const g = new THREE.ConeGeometry(r, h, 5);
  bag.geometries.add(g);
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

function eyes(bag: Bag, parent: THREE.Object3D, x: number, y: number, z: number, s: number): void {
  const black = mat(bag, 0x111111, 0.3);
  parent.add(box(bag, s, s, s, black, x, y, z), box(bag, s, s, s, black, -x, y, z));
}

// Gaviota: vuela en círculos sobre el mar batiendo las alas.
function gull(bag: Bag): Animal {
  const white = mat(bag, 0xf5f5f5), grey = mat(bag, 0x9aa5b1), yellow = mat(bag, 0xf4c430);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.add(box(bag, 0.32, 0.3, 0.9, white), box(bag, 0.26, 0.26, 0.28, white, 0, 0.12, 0.5), cone(bag, 0.06, 0.25, yellow, 0, 0.1, 0.75));
  (body.children[2] as THREE.Mesh).rotation.x = Math.PI / 2;
  eyes(bag, body, 0.1, 0.18, 0.6, 0.05);
  const wl = box(bag, 1.1, 0.05, 0.38, grey, -0.7, 0.05, 0);
  const wr = box(bag, 1.1, 0.05, 0.38, grey, 0.7, 0.05, 0);
  body.add(wl, wr, box(bag, 0.24, 0.05, 0.3, grey, 0, 0.05, -0.55));
  body.scale.setScalar(1.3);
  root.add(body);
  const c = new THREE.Vector3(-4, 13, 58);
  const a: Animal = {
    def: ANIMALS[0], root, scared: 0, photoRange: 45,
    update(t) {
      const ang = t * 0.22;
      root.position.set(c.x + Math.cos(ang) * 20, c.y + Math.sin(t * 0.7) * 1.5, c.z + Math.sin(ang) * 14);
      root.rotation.y = -ang;
      root.rotation.z = 0.25;
      const flap = Math.sin(t * 6) * 0.45;
      wl.rotation.z = flap;
      wr.rotation.z = -flap;
    },
  };
  return a;
}

// Ardilla: salta de un punto a otro del bosque y se para a mirar.
function squirrel(bag: Bag): Animal {
  const red = mat(bag, 0xb85028), cream = mat(bag, 0xe8c39e), dark = mat(bag, 0x6e2c1b);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.add(box(bag, 0.22, 0.26, 0.36, red, 0, 0.2, 0), box(bag, 0.2, 0.2, 0.2, red, 0, 0.38, 0.17), box(bag, 0.16, 0.12, 0.05, cream, 0, 0.2, 0.18));
  body.add(box(bag, 0.05, 0.1, 0.04, dark, 0.07, 0.52, 0.16), box(bag, 0.05, 0.1, 0.04, dark, -0.07, 0.52, 0.16));
  const tail = box(bag, 0.16, 0.5, 0.16, red, 0, 0.42, -0.25);
  tail.rotation.x = -0.4;
  body.add(tail);
  eyes(bag, body, 0.06, 0.42, 0.27, 0.035);
  body.scale.setScalar(1.6);
  root.add(body);
  const spots = [[36, -30], [41, -27], [44, -33], [38, -36], [33, -32]].map(([x, z]) => new THREE.Vector3(x, height(x, z), z));
  let from = 0, to = 1, k = 0, wait = 0;
  const a: Animal = {
    def: ANIMALS[1], root, scared: 0, photoRange: 20,
    update(t, dt, player) {
      if (wait > 0) {
        wait -= dt;
        root.position.copy(spots[from]);
        tail.rotation.x = -0.4 + Math.sin(t * 8) * 0.1;
        return;
      }
      k += dt * (a.scared > 0 ? 1.4 : 0.7);
      const p = spots[from].clone().lerp(spots[to], Math.min(1, k));
      p.y = height(p.x, p.z) + Math.abs(Math.sin(k * Math.PI * 4)) * 0.35;
      root.position.copy(p);
      root.lookAt(spots[to].x, root.position.y, spots[to].z);
      if (k >= 1) {
        from = to;
        // Huye del jugador si se acerca mucho.
        let best = (to + 1) % spots.length;
        if (a.scared > 0) best = spots.reduce((bi, s, i) => (s.distanceTo(player) > spots[bi].distanceTo(player) ? i : bi), 0);
        to = best === from ? (from + 2) % spots.length : best;
        k = 0;
        wait = a.scared > 0 ? 0 : 1.5 + Math.random() * 2;
      }
    },
  };
  return a;
}

// Martín pescador: posado en una rama sobre el río, de vez en cuando se lanza al agua.
function kingfisher(bag: Bag): Animal {
  const blue = mat(bag, 0x1e88e5, 0.4), orange = mat(bag, 0xe67e22), white = mat(bag, 0xf5f5f5), wood = mat(bag, 0x5d4037);
  const root = new THREE.Group();
  const bird = new THREE.Group();
  bird.add(box(bag, 0.2, 0.22, 0.32, blue, 0, 0.14, 0), box(bag, 0.19, 0.14, 0.25, orange, 0, 0.03, 0.02), box(bag, 0.18, 0.18, 0.18, blue, 0, 0.3, 0.12));
  const beak = cone(bag, 0.035, 0.26, mat(bag, 0x222222), 0, 0.29, 0.33);
  beak.rotation.x = Math.PI / 2;
  bird.add(beak, box(bag, 0.06, 0.05, 0.02, white, 0.08, 0.28, 0.2), box(bag, 0.08, 0.04, 0.2, blue, 0, 0.16, -0.24));
  eyes(bag, bird, 0.07, 0.34, 0.21, 0.03);
  bird.scale.setScalar(1.5);
  const z = -12;
  const rx = riverX(z) + 3.2;
  const base = height(rx, z);
  const post = box(bag, 0.12, 1.6, 0.12, wood, 0, 0.8, 0);
  const branch = box(bag, 1.6, 0.08, 0.08, wood, -0.7, 1.55, 0);
  root.add(post, branch, bird);
  root.position.set(rx, base, z);
  const perch = new THREE.Vector3(-1.2, 1.6, 0);
  bird.position.copy(perch);
  bird.rotation.y = -Math.PI / 2;
  const a: Animal = {
    def: ANIMALS[2], root, scared: 0, photoRange: 20,
    update(t) {
      const cycle = t % 9;
      if (cycle > 7.5) {
        const k = (cycle - 7.5) / 1.5;
        bird.position.set(perch.x - Math.sin(k * Math.PI) * 1.6, perch.y - Math.sin(k * Math.PI) * 1.9, 0);
      } else {
        bird.position.copy(perch);
        bird.rotation.z = Math.sin(t * 2) * 0.05;
      }
    },
  };
  return a;
}

// Cangrejo: anda de lado por la playa.
function crab(bag: Bag): Animal {
  const brown = mat(bag, 0xa0522d), light = mat(bag, 0xd7a07a);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.add(box(bag, 0.5, 0.16, 0.36, brown, 0, 0.16, 0));
  for (const s of [-1, 1]) {
    body.add(box(bag, 0.16, 0.12, 0.14, light, s * 0.36, 0.2, 0.2));
    for (let l = 0; l < 3; l++) {
      const leg = box(bag, 0.22, 0.04, 0.04, brown, s * 0.32, 0.08, -0.1 + l * 0.1);
      leg.rotation.z = s * 0.5;
      body.add(leg);
    }
    body.add(box(bag, 0.04, 0.12, 0.04, brown, s * 0.1, 0.3, 0.12));
  }
  eyes(bag, body, 0.1, 0.38, 0.12, 0.05);
  body.scale.setScalar(1.4);
  root.add(body);
  const cx = -14;
  const a: Animal = {
    def: ANIMALS[3], root, scared: 0, photoRange: 15,
    update(t) {
      const x = cx + Math.sin(t * (a.scared > 0 ? 0.9 : 0.35)) * 7;
      const z = shoreZ(x) + 2.5;
      root.position.set(x, Math.max(height(x, z), 0.05), z);
      body.position.y = Math.abs(Math.sin(t * 9)) * 0.03;
    },
  };
  return a;
}

// Nutria: nada en círculos en la poza y a veces se pone panza arriba.
function otter(bag: Bag): Animal {
  const brown = mat(bag, 0x5c4033), cream = mat(bag, 0xc8b094);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.add(box(bag, 0.3, 0.24, 0.8, brown, 0, 0, 0), box(bag, 0.26, 0.22, 0.26, brown, 0, 0.06, 0.48), box(bag, 0.18, 0.1, 0.1, cream, 0, 0.0, 0.62));
  const tail = box(bag, 0.12, 0.08, 0.5, brown, 0, -0.02, -0.6);
  body.add(tail);
  eyes(bag, body, 0.08, 0.14, 0.61, 0.04);
  body.scale.setScalar(1.3);
  root.add(body);
  const a: Animal = {
    def: ANIMALS[4], root, scared: 0, photoRange: 18,
    update(t) {
      const ang = t * 0.4;
      root.position.set(POOL.x + Math.cos(ang) * 3.2, POOL_Y - 0.05, POOL.z + 1.5 + Math.sin(ang) * 2.5);
      root.rotation.y = -ang;
      tail.rotation.y = Math.sin(t * 5) * 0.4;
      body.rotation.z = (t % 12) > 9 ? Math.PI : 0;
    },
  };
  return a;
}

// Murciélago: cuelga boca abajo del techo de la cueva y mueve las alas de vez en cuando.
function bat(bag: Bag): Animal {
  const dark = mat(bag, 0x4a4441), wing = mat(bag, 0x2b2624);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.add(box(bag, 0.2, 0.32, 0.18, dark, 0, -0.2, 0), box(bag, 0.18, 0.16, 0.16, dark, 0, -0.42, 0));
  body.add(cone(bag, 0.04, 0.12, dark, 0.06, -0.55, 0), cone(bag, 0.04, 0.12, dark, -0.06, -0.55, 0));
  (body.children[2] as THREE.Mesh).rotation.z = Math.PI;
  (body.children[3] as THREE.Mesh).rotation.z = Math.PI;
  const wl = box(bag, 0.35, 0.3, 0.03, wing, -0.2, -0.2, 0);
  const wr = box(bag, 0.35, 0.3, 0.03, wing, 0.2, -0.2, 0);
  body.add(wl, wr);
  const eyeMat = mat(bag, 0xffd54f, 0.3);
  eyeMat.emissive.set(0x886600);
  body.add(box(bag, 0.04, 0.04, 0.03, eyeMat, 0.05, -0.42, 0.08), box(bag, 0.04, 0.04, 0.03, eyeMat, -0.05, -0.42, 0.08));
  body.scale.setScalar(1.6);
  root.add(body);
  root.position.set(CAVE.x1 + 4, caveFloor() + CAVE.height + 0.45, CAVE.z + 0.3);
  const a: Animal = {
    def: ANIMALS[5], root, scared: 0, photoRange: 12,
    update(t) {
      const open = (t % 6) > 5.2 || a.scared > 0 ? Math.abs(Math.sin(t * 10)) : 0;
      wl.rotation.y = open * 1.2;
      wr.rotation.y = -open * 1.2;
      body.rotation.z = Math.sin(t * 0.8) * 0.08;
    },
  };
  return a;
}

export function buildAnimals(bag: Bag): Animal[] {
  return [gull(bag), squirrel(bag), kingfisher(bag), crab(bag), otter(bag), bat(bag)];
}

// Punto al que mirar para la foto (centro aproximado del cuerpo).
export function animalCenter(a: Animal, out: THREE.Vector3): THREE.Vector3 {
  a.root.getWorldPosition(out);
  if (a.def.id === 'kingfisher') out.set(out.x - 1.2, out.y + 1.8, out.z);
  else if (a.def.id === 'bat') out.y -= 0.5;
  else out.y += 0.3;
  return out;
}

