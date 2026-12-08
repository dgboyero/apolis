// Relieve de la bahía de la Expedición: una función de altura analítica que sirve
// para la malla del suelo, para andar (sin rayos) y para colocar árboles, hierba y animales.
// Ejes: x hacia el este, z hacia el sur (el mar queda al sur), y hacia arriba. Mar en y = 0.

export const SEA_LEVEL = 0;
export const WORLD_HALF = 160; // la malla del suelo mide 320 x 320 m
export const PLAY_RADIUS = 92; // límite de juego alrededor de PLAY_CENTER
export const PLAY_CENTER = { x: 0, z: -6 };

// Ruido de valor sencillo y determinista.
function hash(x: number, z: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

export function noise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smooth(x - ix), fz = smooth(z - iz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}

export function fbm(x: number, z: number): number {
  return noise(x, z) * 0.55 + noise(x * 2.03 + 17, z * 2.03 - 9) * 0.28 + noise(x * 4.1 - 31, z * 4.1 + 5) * 0.17;
}

export function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// Línea de la playa (z donde empieza la arena mojada) según x.
export function shoreZ(x: number): number {
  return 34 + 6 * Math.sin(x * 0.05) + 3 * Math.sin(x * 0.13 + 2);
}

// Cauce del río: baja de la poza de la cascada (norte) hasta la playa.
export const POOL = { x: 0, z: -51, r: 6.5 };
export const FALL = { x: 0, zTop: -62.5, zBottom: -57 };
export function riverX(z: number): number {
  const t = smoothstep(-50, -38, z); // recto al salir de la poza
  return POOL.x + t * (9 * Math.sin((z + 38) * 0.05) + 3.5 * Math.sin((z + 38) * 0.12));
}
export const RIVER_START = -46;
export function riverEnd(): number {
  return shoreZ(riverX(40)) + 3;
}

// Cueva al oeste: pasillo que entra en el acantilado.
export const CAVE = { z: -20, x0: -63, x1: -86, halfWidth: 2.4, height: 3.3 };

// Altura del terreno sin río (base suave con colinas).
function land(x: number, z: number): number {
  const sz = shoreZ(x);
  let h = 1.3 + Math.max(0, sz - z) * 0.042 + (fbm(x * 0.035, z * 0.035) - 0.5) * 2.2;
  // Roca grande con cima a la que se puede subir (tesoro en lo alto).
  const dr = Math.hypot(x + 32, z - 6);
  h += 7.5 * Math.exp(-(dr * dr) / (2 * 8.5 * 8.5));
  // Lomas del bosque del este.
  const df = Math.hypot(x - 42, z + 26);
  h += 3.5 * Math.exp(-(df * df) / (2 * 16 * 16));
  // Playa que baja al mar.
  const t = (z - sz) / 28;
  if (t > 0) h = mix(Math.min(h, 1.2), -6, smoothstep(0, 1, t));
  else h = mix(h, 1.0, smoothstep(-9, 0, z - sz));
  return h;
}

// Nivel del agua del río y de la poza.
export const POOL_Y = 3.0;
export function riverY(z: number): number {
  const end = riverEnd();
  const t = Math.min(1, Math.max(0, (z - POOL.z) / (end - POOL.z)));
  return mix(POOL_Y, SEA_LEVEL + 0.08, Math.pow(t, 0.85));
}

// Montañas que cierran la bahía (anillo), acantilado norte con la cascada y acantilado oeste con la cueva.
function mountains(x: number, z: number): number {
  const d = Math.hypot(x, (z + 10) * 0.92);
  let ring = smoothstep(74, 112, d) * (34 + 18 * fbm(x * 0.02 + 3, z * 0.02));
  // Boca de la bahía al sur: sin montañas en el centro, cabos a los lados.
  if (z > 10) ring *= smoothstep(26, 62, Math.abs(x));
  // Acantilado norte (cascada).
  let cliff = smoothstep(-58.5, -63, z) * (21 + 4 * fbm(x * 0.06, 1));
  cliff *= 1 - smoothstep(34, 60, Math.abs(x)) * 0.3;
  // Acantilado oeste (cueva).
  const west = smoothstep(-58, -66, x) * smoothstep(-52, -40, z) * (1 - smoothstep(4, 16, z)) * (16 + 5 * fbm(2, z * 0.08));
  return Math.max(ring, cliff, west);
}

export function height(x: number, z: number): number {
  let h = land(x, z);
  const m = mountains(x, z);
  h += m;
  // Poza de la cascada.
  const dp = Math.hypot(x - POOL.x, (z - POOL.z) * 1.1);
  if (dp < POOL.r + 4) {
    const bed = POOL_Y - 1.4;
    const shelf = POOL_Y + 0.5;
    h = Math.max(h, shelf) ;
    h = mix(bed, h, smoothstep(POOL.r - 2.5, POOL.r + 2.5, dp));
  }
  // Repisa detrás de la cascada (para el tesoro escondido).
  if (z < -55.5 && z > -61.6 && Math.abs(x - FALL.x) < 7) {
    const k = smoothstep(7, 5, Math.abs(x - FALL.x)) * smoothstep(-61.6, -60.6, z);
    h = mix(h, POOL_Y + 0.6, k);
  }
  // Río.
  if (z > RIVER_START - 6 && z < riverEnd() + 6) {
    const dist = Math.abs(x - riverX(z));
    const ry = riverY(z);
    if (dist < 11) {
      const bank = Math.max(h, ry + 0.55);
      h = mix(bank, h, smoothstep(5, 11, dist));
      h = mix(ry - 0.75, h, smoothstep(1.6, 4.2, dist));
    }
  }
  // Pasillo de la cueva.
  if (x < CAVE.x0 + 4 && x > CAVE.x1 - 2) {
    const floor = land(CAVE.x0 + 3, CAVE.z);
    const k = (1 - smoothstep(CAVE.halfWidth - 0.4, CAVE.halfWidth + 0.8, Math.abs(z - CAVE.z))) * smoothstep(CAVE.x1 - 1.5, CAVE.x1 + 0.5, x);
    h = mix(h, floor, k);
  }
  return h;
}

export function caveFloor(): number {
  return land(CAVE.x0 + 3, CAVE.z);
}

// Dentro de la cueva (techo bajo): para la cámara y la luz.
export function inCave(x: number, z: number): boolean {
  return x < CAVE.x0 + 0.5 && x > CAVE.x1 - 1 && Math.abs(z - CAVE.z) < CAVE.halfWidth + 0.5;
}

// Densidad de bosque 0..1 (árboles y suelo de hojas).
export function forest(x: number, z: number): number {
  const n = fbm(x * 0.03 + 40, z * 0.03 - 12);
  let f = smoothstep(0.42, 0.62, n);
  // Más bosque al este y al norte, prados en el centro y nada en la playa.
  f = Math.max(f, smoothstep(20, 50, x) * smoothstep(10, -10, z) * 0.9);
  f = Math.max(f, smoothstep(-30, -50, z) * 0.7 * (1 - smoothstep(-62, -56, z)));
  f *= 1 - smoothstep(shoreZ(x) - 18, shoreZ(x) - 8, z);
  const dr = Math.abs(x - riverX(z));
  if (z > RIVER_START - 8) f *= smoothstep(3, 7, dr);
  f *= 1 - Math.exp(-((x + 32) ** 2 + (z - 6) ** 2) / 120); // la roca grande sin árboles
  return Math.min(1, Math.max(0, f));
}

// Pendiente aproximada (0 llano, 1 vertical).
export function slope(x: number, z: number, e = 0.6): number {
  const dx = height(x + e, z) - height(x - e, z);
  const dz = height(x, z + e) - height(x, z - e);
  const ny = 1 / Math.sqrt(1 + (dx / (2 * e)) ** 2 + (dz / (2 * e)) ** 2);
  return 1 - ny;
}
