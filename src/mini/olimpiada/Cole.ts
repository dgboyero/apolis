import * as THREE from 'three';
import type { MiniApi, MiniWorldPart } from '../Minis';
import { Block } from '../../world/blocks';
import { HEIGHT, WATER_LEVEL } from '../../world/World';
import { Dim, dimAt, inDimBounds } from '../../world/gen/ChunkGen';
import { addContextButton } from '../../ui/ContextActions';
import { debugHook } from '../../game/debugHook';

// «El cole» en el mundo principal: edificio con biblioteca, laboratorio y sala de música,
// piscina cubierta, pabellón con tatami, pista de baloncesto y campo de fútbol.
// Se construye igual con la semilla dentro de la base del mundo: no va en el guardado y el invitado lo ve igual.
// Junto a la puerta sale el botón «🏅 Olimpiada».

const W = 48; // ancho en x
const D = 40; // fondo en z
const FRONT = 5; // plaza delante de la puerta (hacia z negativo)
const RAMP = 5; // rampa de tierra alrededor
const NEAR_DOOR = 4;

// Bloques que puede haber en un sitio libre (sin estructuras, estrellas ni portales).
const NATURAL = new Set<Block>([
  Block.Air, Block.Grass, Block.Dirt, Block.Stone, Block.Sand, Block.Wood, Block.DarkWood, Block.Leaves, Block.Snow,
  Block.SnowGrass, Block.Gravel, Block.PineLeaves, Block.JungleLeaves, Block.JungleWood, Block.Cactus,
  Block.CoalOre, Block.CopperOre, Block.IronOre, Block.GoldOre, Block.LapisOre, Block.RedOre, Block.DiamondOre,
]);

export interface ColeSite {
  ox: number;
  oz: number;
  g: number; // primera altura de aire: el suelo está en g - 1
}

// Busca el sitio cerca de la aldea. Primero con el generador (barato) y luego mirando los bloques de verdad.
// Motivos de descarte del último sitio buscado (solo para las pruebas).
export const siteStats: Record<string, number> = {};
const reject = (why: string) => { siteStats[why] = (siteStats[why] ?? 0) + 1; };

export function findColeSite(api: MiniApi): ColeSite | null {
  for (const k of Object.keys(siteStats)) delete siteStats[k];
  const { world, places } = api.ctx;
  const village = places.get('village');
  const vx = Math.floor(village?.x ?? 128), vz = Math.floor(village?.z ?? 128);
  const avoid = [...places.values()].filter((p) => dimAt(Math.floor(p.x)) === Dim.Main);
  for (const relaxed of [false, true]) {
    for (let r = 44; r <= (relaxed ? 200 : 130); r += 8) {
      for (let a = 0; a < 20; a++) {
        const ang = (a / 20) * Math.PI * 2 + r * 0.01;
        const ox = Math.round(vx + Math.cos(ang) * r - W / 2), oz = Math.round(vz + Math.sin(ang) * r - D / 2);
        const x0 = ox - RAMP - 1, x1 = ox + W + RAMP, z0 = oz - FRONT - RAMP, z1 = oz + D + RAMP;
        if (![[x0, z0], [x1, z0], [x0, z1], [x1, z1]].every(([x, z]) => dimAt(x) === Dim.Main && inDimBounds(x, z))) { reject('fuera'); continue; }
        // Sin pisar los sitios conocidos (aldea, mazmorras, laberintos, temporada, cueva...). Lo construido lo ve blocksFree.
        if (avoid.some((p) => p.x > x0 - 4 && p.x < x1 + 4 && p.z > z0 - 4 && p.z < z1 + 4)) { reject('sitio'); continue; }
        // Terreno llano y seco según el generador.
        // Se admite algún charco o orilla (la explanada los rellena), pero no un lago ni lava.
        const hs: number[] = [];
        let wet = 0, lava = false;
        for (let x = x0; x <= x1; x += 4) {
          for (let z = z0; z <= z1; z += 4) {
            const s = world.sample(x, z);
            if (s.top === Block.Lava) lava = true;
            if (s.top === Block.Water || s.h <= WATER_LEVEL + 1) wet++;
            hs.push(s.h);
          }
        }
        if (lava || !hs.length || wet > hs.length * 0.08) { reject('agua'); continue; }
        hs.sort((p, q) => p - q);
        if (hs[hs.length - 1] - hs[0] > (relaxed ? 12 : 7)) { reject('cuesta'); continue; }
        const g = hs[Math.floor(hs.length / 2)];
        if (g <= WATER_LEVEL + 1 || g + 16 >= HEIGHT) { reject('altura'); continue; }
        if (blocksFree(api, x0, x1, z0, z1)) return { ox, oz, g };
        reject('bloques');
      }
    }
  }
  return null;
}

// Mira los bloques reales cerca del suelo: nada construido (estrellas, portales, estructuras) ni agua.
function blocksFree(api: MiniApi, x0: number, x1: number, z0: number, z1: number): boolean {
  const w = api.ctx.world;
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      const h = w.surfaceHeight(x, z);
      if (h >= HEIGHT) return false; // trozo sin cargar
      for (let y = Math.max(0, h - 4); y < Math.min(HEIGHT, h + 3); y++) {
        const b = w.get(x, y, z);
        if (!NATURAL.has(b)) return false;
        // Hojas sobre la hierba: laberinto de setos de una estrella o un seto, mejor no tocarlo.
        if (b === Block.Leaves && y === h - 1 && (w.get(x, y - 1, z) === Block.Grass || w.get(x, y - 1, z) === Block.Dirt)) return false;
      }
    }
  }
  return true;
}

// Construye el cole en el sitio. Solo world.set sin aviso: al final un único notifyAll.
export function buildCole(api: MiniApi, site: ColeSite): void {
  const w = api.ctx.world;
  const { ox, oz, g: G } = site;
  const set = (x: number, y: number, z: number, b: Block) => w.set(ox + x, y, oz + z, b, false);
  const fill = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: Block) => {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) set(x, y, z, b);
  };

  // Explanada: rectángulo del cole con la valla y la plaza de delante, y rampa alrededor.
  const ix0 = -1, ix1 = W, iz0 = -FRONT, iz1 = D;
  for (let x = ix0 - RAMP; x <= ix1 + RAMP; x++) {
    for (let z = iz0 - RAMP; z <= iz1 + RAMP; z++) {
      const d = Math.max(Math.max(0, ix0 - x, x - ix1), Math.max(0, iz0 - z, z - iz1));
      const h = w.surfaceHeight(ox + x, oz + z);
      if (d === 0) {
        for (let y = Math.min(h - 1, G - 4); y <= G - 2; y++) if (y >= 1) set(x, y, z, y < G - 4 ? Block.Stone : Block.Dirt);
        set(x, G - 1, z, Block.Grass);
        for (let y = G; y < Math.min(HEIGHT, G + 16); y++) set(x, y, z, Block.Air);
      } else if (h > G + d) {
        for (let y = G + d; y < Math.min(HEIGHT, h + 8); y++) set(x, y, z, Block.Air);
        set(x, G + d - 1, z, Block.Grass);
      } else if (h < G - d) {
        for (let y = Math.max(1, h - 1); y < G - d; y++) set(x, y, z, y === G - d - 1 ? Block.Grass : Block.Dirt);
      }
    }
  }
  // Suelo del patio y plaza de la entrada.
  fill(0, G - 1, -FRONT, W - 1, G - 1, D - 1, Block.Sidewalk);

  // ---- Edificio principal (x 0..27, z 0..13): entrada, biblioteca, laboratorio y sala de música ----
  const B = { x1: 27, z1: 13, top: G + 5 };
  fill(0, G - 1, 0, B.x1, G - 1, B.z1, Block.Planks);
  for (let x = 0; x <= B.x1; x++) {
    for (let z = 0; z <= B.z1; z++) {
      const edge = x === 0 || z === 0 || x === B.x1 || z === B.z1;
      if (!edge) continue;
      for (let y = G; y <= B.top; y++) {
        const win = (y === G + 2 || y === G + 3) && ((x % 3 === 1 && (z === 0 || z === B.z1)) || (z % 3 === 1 && (x === 0 || x === B.x1)));
        set(x, y, z, y === G ? Block.Brick : win ? Block.Glass : Block.Plaster);
      }
    }
  }
  fill(0, B.top + 1, 0, B.x1, B.top + 1, B.z1, Block.RoofTile);
  // Remate del tejado con un borde de ladrillo.
  for (let x = 0; x <= B.x1; x++) { set(x, B.top + 2, 0, Block.Brick); set(x, B.top + 2, B.z1, Block.Brick); }
  for (let z = 0; z <= B.z1; z++) { set(0, B.top + 2, z, Block.Brick); set(B.x1, B.top + 2, z, Block.Brick); }
  // Puerta principal al norte y puerta trasera al patio.
  fill(13, G, 0, 14, G + 2, 0, Block.Air);
  fill(13, G, B.z1, 14, G + 2, B.z1, Block.Air);
  // Cartel azul encima de la puerta (el nombre va en el rótulo flotante).
  fill(10, G + 4, 0, 17, G + 4, 0, Block.SignBlue);
  // Tabiques con puertas: biblioteca al oeste, laboratorio y música al este.
  fill(10, G, 1, 10, B.top, B.z1 - 1, Block.Plaster);
  fill(10, G, 5, 10, G + 2, 6, Block.Air);
  fill(17, G, 1, 17, B.top, B.z1 - 1, Block.Plaster);
  fill(17, G, 3, 17, G + 2, 4, Block.Air);
  fill(17, G, 10, 17, G + 2, 11, Block.Air);
  fill(18, G, 7, B.x1 - 1, B.top, 7, Block.Plaster);
  // Vestíbulo con alfombra hasta el patio.
  fill(13, G - 1, 1, 14, G - 1, B.z1 - 1, Block.RedCarpet);
  // Biblioteca: estanterías con libros de colores y mesas.
  const books = [Block.RoyalBlue, Block.RedCarpet, Block.Sandstone, Block.SignBlue];
  for (let z = 1; z <= B.z1 - 1; z++) {
    if (z === 5 || z === 6) continue;
    for (let y = G; y <= G + 3; y++) set(1, y, z, y === G ? Block.DarkWood : books[(z + y) % books.length]);
  }
  for (const sz of [3, 9]) {
    for (let x = 4; x <= 8; x++) for (let y = G; y <= G + 1; y++) set(x, y, sz, y === G ? Block.DarkWood : books[(x + sz) % books.length]);
  }
  fill(5, G, 11, 7, G, 11, Block.Planks);
  set(8, G + 3, 6, Block.Torch);
  // Laboratorio: mesas de metal con frascos y pizarra.
  for (const lz of [2, 4]) {
    fill(19, G, lz, 25, G, lz, Block.Metal);
    for (let x = 19; x <= 25; x += 2) set(x, G + 1, lz, Block.Glass);
  }
  fill(B.x1 - 1, G + 1, 2, B.x1 - 1, G + 2, 5, Block.RoofSlate);
  set(18, G + 3, 5, Block.Torch);
  // Sala de música: piano, tambores y pentagrama en la pared.
  fill(19, G, 12, 22, G, 12, Block.DarkWood);
  fill(19, G + 1, 12, 22, G + 1, 12, Block.Plaster);
  set(20, G, 10, Block.Planks);
  set(24, G, 10, Block.RedCarpet);
  set(25, G, 11, Block.RedCarpet);
  set(24, G + 1, 11, Block.Gold);
  fill(B.x1 - 1, G + 2, 8, B.x1 - 1, G + 2, 12, Block.SignBlue);
  set(18, G + 3, 9, Block.Torch);

  // ---- Piscina cubierta (x 29..47, z 0..13) ----
  const P = { x0: 29, x1: 47, z1: 13, top: G + 4 };
  fill(P.x0, G - 1, 0, P.x1, G - 1, P.z1, Block.Sidewalk);
  for (let x = P.x0; x <= P.x1; x++) {
    for (let z = 0; z <= P.z1; z++) {
      if (!(x === P.x0 || z === 0 || x === P.x1 || z === P.z1)) continue;
      for (let y = G; y <= P.top; y++) set(x, y, z, y === G || y === P.top ? Block.Plaster : Block.Glass);
    }
  }
  fill(P.x0, P.top + 1, 0, P.x1, P.top + 1, P.z1, Block.Glass);
  fill(37, G, P.z1, 38, G + 2, P.z1, Block.Air);
  // Vaso de 15 x 10 con cuatro calles marcadas en el fondo.
  fill(31, G - 4, 2, 45, G - 4, 11, Block.Sidewalk);
  fill(31, G - 3, 2, 45, G - 1, 11, Block.Water);
  for (const lz of [4, 6, 8, 10]) fill(32, G - 4, lz, 44, G - 4, lz, Block.RoyalBlue);
  for (const sz of [3, 5, 7, 9]) set(30, G, sz, Block.Metal);
  set(46, G + 3, 6, Block.Torch);

  // ---- Pabellón (x 0..17, z 17..33) con tatami de judo ----
  const H = { z0: 17, x1: 17, z1: 33, top: G + 6 };
  fill(0, G - 1, H.z0, H.x1, G - 1, H.z1, Block.Planks);
  for (let x = 0; x <= H.x1; x++) {
    for (let z = H.z0; z <= H.z1; z++) {
      if (!(x === 0 || z === H.z0 || x === H.x1 || z === H.z1)) continue;
      for (let y = G; y <= H.top; y++) set(x, y, z, (y === G + 4 || y === G + 5) && z % 2 === 0 ? Block.Glass : y === H.top ? Block.Metal : Block.Brick);
    }
  }
  fill(0, H.top + 1, H.z0, H.x1, H.top + 1, H.z1, Block.RoofSlate);
  fill(8, G, H.z0, 9, G + 2, H.z0, Block.Air);
  fill(3, G - 1, 21, 14, G - 1, 30, Block.Court);
  fill(4, G - 1, 22, 13, G - 1, 29, Block.Field);
  fill(1, G, 20, 1, G, 31, Block.DarkWood);
  set(16, G + 4, 25, Block.Torch);

  // ---- Pista de baloncesto (x 20..34, z 17..27) ----
  fill(20, G - 1, 17, 34, G - 1, 27, Block.Court);
  fill(27, G - 1, 17, 27, G - 1, 27, Block.Sidewalk);
  for (const [pole, board, rim] of [[20, 21, 22], [34, 33, 32]]) {
    fill(pole, G, 22, pole, G + 3, 22, Block.Metal);
    fill(board, G + 3, 21, board, G + 4, 23, Block.Glass);
    set(rim, G + 3, 22, Block.Gold);
  }

  // ---- Campo de fútbol (x 20..47, z 29..39) ----
  fill(20, G - 1, 29, 47, G - 1, 39, Block.Grass);
  for (let x = 20; x <= 47; x++) { set(x, G - 1, 29, Block.Sidewalk); set(x, G - 1, 39, Block.Sidewalk); }
  for (let z = 29; z <= 39; z++) { set(20, G - 1, z, Block.Sidewalk); set(47, G - 1, z, Block.Sidewalk); set(33, G - 1, z, Block.Sidewalk); }
  for (const gx of [20, 47]) {
    fill(gx, G, 32, gx, G + 1, 32, Block.Plaster);
    fill(gx, G, 36, gx, G + 1, 36, Block.Plaster);
    fill(gx, G + 2, 32, gx, G + 2, 36, Block.Plaster);
  }

  // ---- Jardín del patio con árboles y bancos ----
  for (const [tx, tz] of [[39, 19], [45, 25]]) {
    set(tx, G - 1, tz, Block.Grass);
    fill(tx, G, tz, tx, G + 2, tz, Block.Wood);
    fill(tx - 1, G + 3, tz - 1, tx + 1, G + 3, tz + 1, Block.Leaves);
    set(tx, G + 4, tz, Block.Leaves);
  }
  fill(37, G, 24, 40, G, 24, Block.DarkWood);

  // ---- Valla baja de metal con puertas ----
  for (let x = -1; x <= W; x++) if (x < 30 || x > 33) set(x, G, D, Block.Metal);
  for (let z = 14; z <= D; z++) {
    if (z !== 15 && z !== 16) set(-1, G, z, Block.Metal);
    if (z !== 15 && z !== 16) set(W, G, z, Block.Metal);
  }
  fill(28, G, 0, 28, G + 1, 0, Block.Metal);
  // Farolas de la plaza.
  for (const lx of [8, 19]) { fill(lx, G, -3, lx, G + 2, -3, Block.Metal); set(lx, G + 3, -3, Block.Torch); }

  w.notifyAll();
}

export interface ColePart extends MiniWorldPart {
  readonly site: ColeSite | null;
}

export function createColePart(api: MiniApi, open: () => void): ColePart {
  let site: ColeSite | null = null;
  let door: THREE.Vector3 | null = null;
  let label: THREE.Sprite | null = null;
  let labelName = '';
  let nameTimer = 0;
  let near = false;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cole-olimpiada-btn';
  btn.textContent = '🏅 Olimpiada';
  btn.hidden = true;
  Object.assign(btn.style, {
    minHeight: '60px', minWidth: '190px', padding: '0 22px', borderRadius: '18px', border: '3px solid #fff',
    background: '#e0a800', color: '#1d2433', fontSize: '22px', fontWeight: '800', pointerEvents: 'auto',
  });
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!btn.hidden) open();
  });
  addContextButton(api.ctx.hud, btn);

  // Aviso a los demás cuando alguien empieza una prueba (no hay chat, solo este cartel fijo).
  api.net.on('olimpiada', (_from, d) => {
    if (d.k === 'start' && typeof d.n === 'string' && typeof d.g === 'string') api.say(`${d.n.slice(0, 16)} juega a ${d.g.slice(0, 20)} en la Olimpiada`);
  });

  const makeLabel = (text: string): THREE.Sprite => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const g = canvas.getContext('2d')!;
    g.fillStyle = 'rgba(20,40,90,0.85)';
    g.fillRect(0, 0, 512, 96);
    g.strokeStyle = '#ffd23f';
    g.lineWidth = 6;
    g.strokeRect(3, 3, 506, 90);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = 52;
    do { g.font = `bold ${size}px sans-serif`; size -= 2; } while (g.measureText(text).width > 480 && size > 20);
    g.fillText(text, 256, 52);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthWrite: false }));
    sprite.scale.set(9, 1.7, 1);
    return sprite;
  };
  const refreshLabel = (): void => {
    const name = api.schoolName();
    if (!door || name === labelName) return;
    labelName = name;
    if (label) {
      api.ctx.scene.remove(label);
      label.material.map?.dispose();
      label.material.dispose();
    }
    label = makeLabel(`🏫 ${name}`);
    label.position.set(door.x, door.y + 7.2, door.z + 0.3);
    api.ctx.scene.add(label);
  };

  return {
    get site() { return site; },
    attach(): void {
      // Mundo nuevo o partida de un amigo: se quita lo anterior.
      if (label) {
        api.ctx.scene.remove(label);
        label.material.map?.dispose();
        label.material.dispose();
        label = null;
      }
      labelName = '';
      door = null;
      site = findColeSite(api);
      if (!site) {
        console.warn('No hay sitio para el cole');
        debugHook('__apolisCole', null);
        return;
      }
      buildCole(api, site);
      door = new THREE.Vector3(site.ox + 14, site.g, site.oz - 1.5);
      api.ctx.places.set('cole', door.clone());
      refreshLabel();
      debugHook('__apolisCole', { stats: { ...siteStats }, ox: site.ox, oz: site.oz, g: site.g, door: { x: door.x, y: door.y, z: door.z } });
    },
    update(dt: number, enabled: boolean): void {
      if ((nameTimer -= dt) <= 0) {
        nameTimer = 2;
        refreshLabel();
      }
      let now = false;
      if (enabled && door) {
        const p = api.ctx.player.pos;
        now = Math.hypot(p.x - door.x, p.z - (door.z + 1)) < NEAR_DOOR && Math.abs(p.y - door.y) < 3;
      }
      if (now !== near) {
        near = now;
        btn.hidden = !near;
      }
    },
  };
}
