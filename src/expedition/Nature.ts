import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  CAVE, FALL, POOL, POOL_Y, RIVER_START, WORLD_HALF, caveFloor, fbm, forest, height, noise, riverEnd, riverX, riverY,
  shoreZ, slope, smoothstep,
} from './Terrain';
import type { QualitySettings } from './Quality';

// Construcción de la naturaleza de la bahía: suelo con mezcla de texturas PBR, árboles, hierba,
// rocas, río, cascada y cueva. Todo va a `bag` para liberarlo al salir.
export interface Bag {
  geometries: Set<THREE.BufferGeometry>;
  materials: Set<THREE.Material>;
  textures: Set<THREE.Texture>;
}

export interface PbrSet {
  col: THREE.Texture;
  nor: THREE.Texture;
  arm?: THREE.Texture;
}

export type TexName = 'grass' | 'forest' | 'rock' | 'sand' | 'pebbles' | 'bark';

function track<T extends THREE.BufferGeometry>(bag: Bag, g: T): T {
  bag.geometries.add(g);
  return g;
}
function trackM<T extends THREE.Material>(bag: Bag, m: T): T {
  bag.materials.add(m);
  return m;
}

// Suelo: rejilla deformada con la función de altura y pesos de mezcla por vértice.
export function buildTerrain(q: QualitySettings, tex: Record<TexName, PbrSet>, bag: Bag): THREE.Mesh {
  const seg = q.terrainSegments;
  const size = WORLD_HALF * 2;
  const geo = track(bag, new THREE.PlaneGeometry(size, size, seg, seg));
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const splat = new Float32Array(pos.count * 4);
  const tint = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = height(x, z);
    pos.setY(i, h);
    uv.setXY(i, x / 4, z / 4);
    // Pendiente medida a la escala de la rejilla (si no, los paredones salen con hierba estirada).
    const cell = size / seg;
    const s = Math.max(slope(x, z, cell), slope(x + cell * 0.5, z, cell), slope(x - cell * 0.5, z, cell), slope(x, z + cell * 0.5, cell), slope(x, z - cell * 0.5, cell));
    let rock = Math.max(smoothstep(0.28, 0.45, s), smoothstep(16, 24, h) * 0.8);
    const sz = shoreZ(x);
    let sand = Math.max(smoothstep(sz - 7, sz - 2, z), h < 0.6 ? 1 : 0);
    const dr = Math.abs(x - riverX(z));
    if (z > RIVER_START - 4 && z < riverEnd()) sand = Math.max(sand, 1 - smoothstep(1.5, 3.2, dr));
    if (Math.hypot(x - POOL.x, z - POOL.z) < POOL.r + 0.8) sand = Math.max(sand, 0.9);
    const fo = forest(x, z) * (0.7 + 0.3 * noise(x * 0.2, z * 0.2));
    rock = Math.min(1, rock);
    sand *= 1 - rock;
    const forestW = (1 - rock) * (1 - sand) * fo;
    const grassW = Math.max(0, 1 - rock - sand - forestW);
    splat.set([grassW, forestW, rock, sand], i * 4);
    const v = 0.82 + 0.3 * fbm(x * 0.08, z * 0.08);
    tint.set([v, v * (0.98 + 0.04 * noise(x * 0.05, z * 0.05)), v * 0.97], i * 3);
  }
  geo.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
  geo.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  geo.computeVertexNormals();

  const mat = trackM(bag, new THREE.MeshStandardMaterial({
    map: tex.grass.col, normalMap: tex.grass.nor, vertexColors: true, roughness: 1, metalness: 0,
    normalScale: new THREE.Vector2(1, 1),
  }));
  const extra = {
    tForestCol: { value: tex.forest.col }, tRockCol: { value: tex.rock.col }, tSandCol: { value: tex.sand.col },
    tForestNor: { value: tex.forest.nor }, tRockNor: { value: tex.rock.nor }, tSandNor: { value: tex.sand.nor },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, extra);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 splat;\nvarying vec4 vSplat;\nvarying vec2 vRockUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvSplat = splat;\nvec4 wpS = modelMatrix * vec4(position, 1.0);\nvRockUv = vec2(wpS.x + wpS.y * 0.7, wpS.z - wpS.y * 0.7) / 7.0;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tForestCol; uniform sampler2D tRockCol; uniform sampler2D tSandCol;
uniform sampler2D tForestNor; uniform sampler2D tRockNor; uniform sampler2D tSandNor;
varying vec4 vSplat;
varying vec2 vRockUv;
vec4 splatW() { vec4 w = max(vSplat, 0.0); return w / max(0.001, w.x + w.y + w.z + w.w); }`)
      .replace('#include <map_fragment>', `
vec4 sw = splatW();
vec3 albedo = texture2D(map, vMapUv).rgb * vec3(0.92, 1.08, 0.78) * sw.x;
albedo += texture2D(tForestCol, vMapUv * 0.8).rgb * sw.y;
albedo += texture2D(tRockCol, vRockUv).rgb * vec3(0.78, 0.74, 0.7) * sw.z;
albedo += texture2D(tSandCol, vMapUv * 0.7).rgb * sw.w;
diffuseColor.rgb *= albedo;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = dot(sw, vec4(0.95, 0.92, 0.82, 0.9));')
      .replace('#include <normal_fragment_maps>', `
vec3 nm = (texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0) * sw.x;
nm += (texture2D(tForestNor, vNormalMapUv * 0.8).xyz * 2.0 - 1.0) * sw.y;
nm += (texture2D(tRockNor, vRockUv).xyz * 2.0 - 1.0) * sw.z;
nm += (texture2D(tSandNor, vNormalMapUv * 0.7).xyz * 2.0 - 1.0) * sw.w;
vec3 mapN = normalize(vec3(nm.xy * normalScale, max(nm.z, 0.2)));
normal = normalize( tbn * mapN );`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = q.shadows;
  mesh.castShadow = q.shadows;
  return mesh;
}

// Material PBR de una textura (corteza, cantos).
export function pbr(set: PbrSet, bag: Bag, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return trackM(bag, new THREE.MeshStandardMaterial({
    map: set.col, normalMap: set.nor, roughnessMap: set.arm, aoMap: set.arm, metalness: 0, roughness: 1, ...extra,
  }));
}

// Generador pseudoaleatorio con semilla.
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Obstacle { x: number; z: number; r: number }

// Pinos: tronco con corteza PBR y copa de varios grupos de hojas, en dos mallas instanciadas.
export function buildTrees(q: QualitySettings, tex: Record<TexName, PbrSet>, bag: Bag, obstacles: Obstacle[]): THREE.Group {
  const group = new THREE.Group();
  const random = rng(7);
  const spots: Array<{ x: number; z: number; y: number; s: number; r: number }> = [];
  let tries = 0;
  while (spots.length < q.trees && tries++ < 20000) {
    const x = (random() * 2 - 1) * 120, z = -100 + random() * 150;
    const f = forest(x, z);
    if (random() > f * 1.15) continue;
    const y = height(x, z);
    if (y < 1 || slope(x, z) > 0.32) continue;
    if (spots.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 16)) continue;
    spots.push({ x, z, y, s: 0.8 + random() * 0.55, r: random() * Math.PI * 2 });
  }
  // Tronco con algo de inclinación y conicidad.
  const trunk = track(bag, new THREE.CylinderGeometry(0.16, 0.32, 8, 8, 4));
  trunk.translate(0, 4, 0);
  const tuv = trunk.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < tuv.count; i++) tuv.setXY(i, tuv.getX(i) * 2, tuv.getY(i) * 5);
  // Copa: grupos aplastados con vértices desplazados y color variado.
  const parts: THREE.BufferGeometry[] = [];
  const cr = rng(3);
  for (let k = 0; k < 7; k++) {
    const g = new THREE.IcosahedronGeometry(1.4 + cr() * 0.6, 1);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const n = 0.75 + noise(p.getX(i) * 2.1 + k * 7, p.getZ(i) * 2.1 + p.getY(i)) * 0.5;
      p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.55, p.getZ(i) * n);
    }
    const a = (k / 6) * Math.PI * 2;
    const rr = k === 0 ? 0 : 1.6 + cr() * 0.5;
    g.translate(Math.cos(a) * rr, 7.6 + cr() * 1.2 + (k === 0 ? 1 : 0), Math.sin(a) * rr);
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const top = smoothstep(7, 10, p.getY(i));
      const v = 0.75 + cr() * 0.25;
      colors.set([(0.08 + top * 0.06) * v, (0.19 + top * 0.1) * v, 0.06 * v], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const flat = g.toNonIndexed();
    g.dispose();
    // Normales redondeadas desde el centro del grupo: follaje suave en vez de facetas.
    const fp = flat.attributes.position as THREE.BufferAttribute;
    const nrm = new Float32Array(fp.count * 3);
    const cy = 7.6 + (k === 0 ? 1 : 0);
    const v = new THREE.Vector3();
    for (let i = 0; i < fp.count; i++) {
      v.set(fp.getX(i) - Math.cos(a) * rr, (fp.getY(i) - cy) * 1.6 + 0.4, fp.getZ(i) - Math.sin(a) * rr).normalize();
      nrm.set([v.x, v.y, v.z], i * 3);
    }
    flat.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    parts.push(flat);
  }
  const crown = track(bag, mergeGeometries(parts)!);
  parts.forEach((g) => g.dispose());
  const trunkMesh = new THREE.InstancedMesh(trunk, pbr(tex.bark, bag), spots.length);
  const crownMat = trackM(bag, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  const crownMesh = new THREE.InstancedMesh(crown, crownMat, spots.length);
  const m = new THREE.Matrix4(), qa = new THREE.Quaternion(), e = new THREE.Euler();
  spots.forEach((p, i) => {
    e.set((random() - 0.5) * 0.08, p.r, (random() - 0.5) * 0.08);
    qa.setFromEuler(e);
    m.compose(new THREE.Vector3(p.x, p.y - 0.3, p.z), qa, new THREE.Vector3(p.s, p.s, p.s));
    trunkMesh.setMatrixAt(i, m);
    crownMesh.setMatrixAt(i, m);
    obstacles.push({ x: p.x, z: p.z, r: 0.55 * p.s });
  });
  for (const im of [trunkMesh, crownMesh]) {
    im.castShadow = q.shadows;
    im.receiveShadow = q.shadows;
    im.computeBoundingSphere();
    group.add(im);
  }
  return group;
}

// Rocas sueltas con la textura del acantilado.
export function buildRocks(q: QualitySettings, tex: Record<TexName, PbrSet>, bag: Bag, obstacles: Obstacle[]): THREE.InstancedMesh {
  const g = track(bag, new THREE.IcosahedronGeometry(1, 2));
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const n = 0.7 + noise(p.getX(i) * 1.7 + 3, p.getZ(i) * 1.7 + p.getY(i) * 1.3) * 0.6;
    p.setXYZ(i, p.getX(i) * n * 1.2, p.getY(i) * n * 0.7, p.getZ(i) * n);
  }
  g.computeVertexNormals();
  const random = rng(11);
  const list: Array<[number, number, number]> = [];
  let tries = 0;
  while (list.length < q.rocks && tries++ < 5000) {
    const x = (random() * 2 - 1) * 95, z = -70 + random() * 115;
    const y = height(x, z);
    if (y < 0.3) continue;
    const near = Math.abs(x - riverX(z)) < 5 && z > RIVER_START;
    if (!near && random() > 0.35 + slope(x, z)) continue;
    list.push([x, z, near ? 0.4 + random() * 0.5 : 0.5 + random() * 1.3]);
  }
  // Rocas alrededor de la roca grande y en la playa.
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    list.push([-32 + Math.cos(a) * 9, 6 + Math.sin(a) * 9, 1.3 + random()]);
  }
  const mat = pbr(tex.rock, bag);
  const mesh = new THREE.InstancedMesh(g, mat, list.length);
  const m = new THREE.Matrix4(), qa = new THREE.Quaternion();
  list.forEach(([x, z, s], i) => {
    qa.setFromEuler(new THREE.Euler(random() * 0.6, random() * 6.3, random() * 0.6));
    m.compose(new THREE.Vector3(x, height(x, z) - s * 0.25, z), qa, new THREE.Vector3(s, s, s));
    mesh.setMatrixAt(i, m);
    if (s > 0.8) obstacles.push({ x, z, r: s * 0.9 });
  });
  mesh.castShadow = q.shadows;
  mesh.receiveShadow = q.shadows;
  mesh.computeBoundingSphere();
  return mesh;
}

// Hierba instanciada: matas de briznas con viento en el vertex shader.
export function buildGrass(q: QualitySettings, bag: Bag): { mesh: THREE.InstancedMesh; uniforms: { uTime: { value: number } } } {
  const blades: THREE.BufferGeometry[] = [];
  const r = rng(5);
  for (let k = 0; k < 7; k++) {
    const w = 0.035 + r() * 0.02, hgt = 0.28 + r() * 0.3;
    const g = new THREE.BufferGeometry();
    const bend = (r() - 0.5) * 0.25;
    const verts = new Float32Array([-w, 0, 0, w, 0, 0, -w * 0.6, hgt * 0.5, bend * 0.4, w * 0.6, hgt * 0.5, bend * 0.4, 0, hgt, bend]);
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 0.5, 1, 0.5, 0.5, 1]), 2));
    g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    g.rotateY(r() * Math.PI);
    g.translate((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5);
    blades.push(g);
  }
  const geo = track(bag, mergeGeometries(blades)!);
  blades.forEach((g) => g.dispose());
  geo.computeVertexNormals();
  // Normales hacia arriba para que la luz no parpadee en las briznas finas.
  const n = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  const uniforms = { uTime: { value: 0 } };
  const mat = trackM(bag, new THREE.MeshStandardMaterial({ color: 0x7aa043, roughness: 0.9, side: THREE.DoubleSide }));
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vH;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vH = uv.y;
vec4 wp0 = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
float sway = sin(uTime * 1.7 + wp0.x * 0.35 + wp0.z * 0.27) * 0.6 + sin(uTime * 3.1 + wp0.x * 1.3) * 0.25;
transformed.x += sway * 0.12 * uv.y * uv.y;
transformed.z += sway * 0.06 * uv.y * uv.y;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(0.62, 0.7, 0.5), vec3(1.12, 1.08, 0.78), vH);')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif');
  };
  const random = rng(9);
  const mesh = new THREE.InstancedMesh(geo, mat, q.grass);
  const m = new THREE.Matrix4(), qa = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  let count = 0, tries = 0;
  while (count < q.grass && tries++ < q.grass * 12) {
    const x = (random() * 2 - 1) * 85, z = -58 + random() * 95;
    const sz = shoreZ(x);
    if (z > sz - 5) continue;
    const f = forest(x, z);
    if (random() < f * 0.85) continue;
    if (slope(x, z) > 0.25) continue;
    if (Math.abs(x - riverX(z)) < 2.6 && z > RIVER_START - 4) continue;
    if (Math.hypot(x - POOL.x, z - POOL.z) < POOL.r + 1) continue;
    if (x < CAVE.x0 + 1 && Math.abs(z - CAVE.z) < 4) continue;
    const y = height(x, z);
    if (y < 0.8) continue;
    qa.setFromAxisAngle(up, random() * 6.3);
    const s = 0.6 + random() * 0.5;
    m.compose(new THREE.Vector3(x, y - 0.03, z), qa, new THREE.Vector3(s, s * (0.7 + random() * 0.5), s));
    mesh.setMatrixAt(count++, m);
  }
  mesh.count = count;
  mesh.receiveShadow = q.shadows && q.level === 'high';
  mesh.computeBoundingSphere();
  return { mesh, uniforms };
}

// Cinta que sigue el río (superficie del agua o lecho de cantos).
export function riverRibbon(bag: Bag, yOffset: number, extraWidth: number, uvScale: number, surface: boolean): THREE.BufferGeometry {
  const pts: number[] = [], uvs: number[] = [], idx: number[] = [];
  const start = RIVER_START - 2, end = riverEnd() + 4;
  let len = 0, row = 0;
  for (let z = start; z <= end; z += 1.2, row++) {
    const x = riverX(z);
    const dx = riverX(z + 0.5) - riverX(z - 0.5);
    const nx = 1 / Math.hypot(1, dx), nz = -dx / Math.hypot(1, dx);
    const w = 2.6 + extraWidth + (z > shoreZ(x) - 6 ? (z - shoreZ(x) + 6) * 0.5 : 0);
    const y = surface ? riverY(z) : riverY(z) - 0.7;
    if (row > 0) len += Math.hypot(1.2, dx * 1.2);
    for (const side of [-1, 1]) {
      const px = x + nx * w * side, pz = z + nz * w * side;
      pts.push(px, (surface ? y : Math.min(y, height(px, pz))) + yOffset, pz);
      uvs.push(surface ? (side + 1) / 2 : px / uvScale, surface ? len / 10 : pz / uvScale);
    }
    if (row > 0) {
      const a = (row - 1) * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = track(bag, new THREE.BufferGeometry());
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Lámina de la cascada: cae desde el borde del acantilado describiendo una curva.
export function waterfallGeometry(bag: Bag): THREE.BufferGeometry {
  const top = height(FALL.x, FALL.zTop - 1.5) - 0.3;
  const rows = 24, pts: number[] = [], uvs: number[] = [], idx: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const y = top + (POOL_Y - top) * t;
    const z = FALL.zTop + (FALL.zBottom - FALL.zTop) * Math.sqrt(t);
    const w = 1.8 + t * 1.2;
    pts.push(FALL.x - w, y, z, FALL.x + w, y, z);
    uvs.push(0, t * 4, 1, t * 4);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = track(bag, new THREE.BufferGeometry());
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Disco de la poza con uv radial (el agua sale hacia fuera).
export function poolGeometry(bag: Bag): THREE.BufferGeometry {
  const g = track(bag, new THREE.CircleGeometry(POOL.r + 1.2, 40));
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    uv.setXY(i, (Math.atan2(z, x) / Math.PI + 1) * 0.5, Math.hypot(x, z) / 6);
  }
  g.scale(1, 1, 1 / 1.1);
  g.translate(POOL.x, POOL_Y, POOL.z);
  return g;
}

// Techo de la cueva: medio tubo de roca con pared del fondo. Por dentro se ve la roca.
export function buildCave(tex: Record<TexName, PbrSet>, bag: Bag): THREE.Group {
  const group = new THREE.Group();
  const floor = caveFloor();
  const len = CAVE.x0 - CAVE.x1 + 3;
  const r = CAVE.halfWidth + 0.7;
  const tube = track(bag, new THREE.CylinderGeometry(r, r, len, 20, 8, true, 0, Math.PI));
  // Irregular para que no parezca un tubo.
  const p = tube.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const n = 0.85 + noise(p.getX(i) * 1.3 + 5, p.getY(i) * 0.9) * 0.3;
    p.setX(i, p.getX(i) * n);
    p.setZ(i, p.getZ(i) * n);
  }
  const tuv = tube.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < tuv.count; i++) tuv.setXY(i, tuv.getX(i) * 3, tuv.getY(i) * len / 5);
  tube.computeVertexNormals();
  tube.rotateZ(Math.PI / 2);
  const mat = pbr(tex.rock, bag, { side: THREE.DoubleSide, color: 0x9a8f86 });
  const roof = new THREE.Mesh(tube, mat);
  roof.position.set((CAVE.x0 + CAVE.x1) / 2 + 0.5, floor + 0.6, CAVE.z);
  roof.scale.set(1, 1.15, 1);
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);
  const back = track(bag, new THREE.CircleGeometry(r * 1.05, 20, 0, Math.PI));
  const wall = new THREE.Mesh(back, mat);
  wall.rotation.y = Math.PI / 2;
  wall.position.set(CAVE.x1 - 1.0, floor + 0.6, CAVE.z);
  wall.scale.set(1, 1.15, 1);
  group.add(wall);
  // Cristales que brillan (con el bloom) y luz cálida de la entrada.
  const crystalMat = trackM(bag, new THREE.MeshStandardMaterial({ color: 0x66d9ff, emissive: 0x2299ff, emissiveIntensity: 2.2, roughness: 0.2 }));
  const crystal = track(bag, new THREE.OctahedronGeometry(0.25, 0));
  const cr = rng(21);
  for (let k = 0; k < 9; k++) {
    const c = new THREE.Mesh(crystal, crystalMat);
    const x = CAVE.x1 + 2 + cr() * (len - 6);
    const side = cr() > 0.5 ? 1 : -1;
    c.position.set(x, floor + 0.2 + cr() * 1.6, CAVE.z + side * (CAVE.halfWidth - 0.2));
    c.scale.set(0.8 + cr(), 1.5 + cr() * 2, 0.8 + cr());
    c.rotation.set(cr(), cr(), cr());
    group.add(c);
  }
  const light = new THREE.PointLight(0x66ccff, 14, 14, 1.6);
  light.position.set(CAVE.x1 + 5, floor + 2, CAVE.z);
  group.add(light);
  return group;
}

// Chispas que suben de la poza de la cascada (espuma).
export function buildSpray(bag: Bag): THREE.Points {
  const n = 220;
  const pos = new Float32Array(n * 3);
  const r = rng(13);
  for (let i = 0; i < n; i++) {
    pos.set([FALL.x + (r() - 0.5) * 5, POOL_Y + r() * 3, FALL.zBottom + (r() - 0.5) * 3], i * 3);
  }
  const g = track(bag, new THREE.BufferGeometry());
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = trackM(bag, new THREE.PointsMaterial({ color: 0xffffff, size: 0.18, transparent: true, opacity: 0.55, depthWrite: false }));
  return new THREE.Points(g, m);
}

// Mapa de profundidad del mar para la espuma y el color (0 orilla, 1 hondo).
export function seaDepthMap(bag: Bag, bounds: THREE.Vector4): THREE.DataTexture {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = bounds.x + (i + 0.5) / n * (bounds.z - bounds.x);
      const z = bounds.y + (j + 0.5) / n * (bounds.w - bounds.y);
      const d = Math.min(1, Math.max(0, -height(x, z) / 5));
      data[(j * n + i) * 4] = Math.round(d * 255);
      data[(j * n + i) * 4 + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  bag.textures.add(t);
  return t;
}
