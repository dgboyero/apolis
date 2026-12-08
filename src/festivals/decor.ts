import * as THREE from 'three';
import type { World } from '../world/World';
import type { FestId, FestText } from './texts';

// Decoración de la aldea el día de la fiesta: guirnaldas de luces, banderines, puestos y adornos de la estación.
// Todo son mallas sueltas (no bloques), así no toca el mundo ni el guardado. Se quita al acabar el día.
export const TREE_SLOTS = 36;

export class FestDecor {
  readonly group = new THREE.Group();
  private lights: THREE.InstancedMesh | null = null;
  private lightColors: THREE.Color[] = [];
  private blink = 0;
  private phase = 0;
  private ornaments: THREE.InstancedMesh | null = null;
  private star: THREE.Mesh | null = null;
  readonly disposables: Array<{ dispose(): void }> = [];

  constructor(
    private readonly world: World,
    readonly fest: FestId,
    private readonly text: FestText,
    readonly ox: number,
    readonly oz: number,
    readonly baseY: number,
  ) {
    this.group.name = 'fest-decor';
    this.buildStrings();
    this.buildStalls();
    if (fest === 'spring') this.buildSpring();
    else if (fest === 'summer') this.buildSummer();
    else if (fest === 'autumn') this.buildAutumn();
    else this.buildWinter();
  }

  // Centro de la plaza (donde va el árbol de invierno y el botón de la fiesta).
  get center(): THREE.Vector3 {
    return new THREE.Vector3(this.ox + 9, this.baseY, this.oz + 9);
  }

  private groundY(x: number, z: number): number {
    const h = this.world.surfaceHeight(Math.floor(x), Math.floor(z));
    return Number.isFinite(h) && h > 0 && h < 63 ? Math.max(h, this.baseY - 6) : this.baseY;
  }

  private mat(color: number, glow = false): THREE.Material {
    const m = glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color });
    this.disposables.push(m);
    return m;
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposables.push(g);
    return g;
  }

  private box(color: number, x: number, y: number, z: number, w: number, h: number, d: number, glow = false): THREE.Mesh {
    const m = new THREE.Mesh(this.geo(new THREE.BoxGeometry(w, h, d)), this.mat(color, glow));
    m.position.set(x, y + h / 2, z);
    this.group.add(m);
    return m;
  }

  // Postes en las esquinas y en medio de cada lado, guirnaldas de luces que cuelgan y banderines debajo.
  private buildStrings(): void {
    const top = this.baseY + 6.2;
    const ox = this.ox, oz = this.oz;
    const posts: Array<[number, number]> = [[-1, -1], [9, -1], [19, -1], [19, 9], [19, 19], [9, 19], [-1, 19], [-1, 9]];
    for (const [px, pz] of posts) {
      const x = ox + px, z = oz + pz;
      const y = this.groundY(x, z);
      this.box(0x7a5230, x, y, z, 0.25, top - y + 0.4, 0.25);
    }
    const spans: Array<[THREE.Vector3, THREE.Vector3]> = [];
    const at = (i: number) => new THREE.Vector3(ox + posts[i][0], top, oz + posts[i][1]);
    for (let i = 0; i < posts.length; i++) spans.push([at(i), at((i + 1) % posts.length)]);
    // Dos cruzadas por encima de la plaza.
    spans.push([at(0), at(4)], [at(2), at(6)]);
    const lightPts: THREE.Vector3[] = [];
    const flagPts: Array<{ p: THREE.Vector3; yaw: number }> = [];
    for (const [a, b] of spans) {
      const len = a.distanceTo(b);
      const n = Math.max(4, Math.round(len / 1.1));
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * Math.PI) * Math.min(1.6, len * 0.08);
        lightPts.push(p);
        if (i < n) {
          const q = a.clone().lerp(b, (i + 0.5) / n);
          q.y -= Math.sin(((i + 0.5) / n) * Math.PI) * Math.min(1.6, len * 0.08) + 0.35;
          flagPts.push({ p: q, yaw });
        }
      }
    }
    const lights = new THREE.InstancedMesh(this.geo(new THREE.SphereGeometry(0.13, 6, 4)), this.mat(0xffffff, true), lightPts.length);
    const m = new THREE.Matrix4();
    const palette = this.text.decor.lights.length ? this.text.decor.lights : [0xffd23f];
    lightPts.forEach((p, i) => {
      m.makeTranslation(p.x, p.y, p.z);
      lights.setMatrixAt(i, m);
      const c = new THREE.Color(palette[i % palette.length]);
      this.lightColors.push(c);
      lights.setColorAt(i, c);
    });
    this.lights = lights;
    this.group.add(lights);
    // Banderines: triángulos de colores que miran a los dos lados.
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.3, 0.25, 0, 0.3, 0.25, 0, 0, -0.35, 0], 3));
    tri.computeVertexNormals();
    const flagMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this.disposables.push(flagMat);
    const flags = new THREE.InstancedMesh(this.geo(tri), flagMat, flagPts.length);
    const fc = this.text.decor.flags.length ? this.text.decor.flags : [0xe63946];
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(1, 1, 1);
    flagPts.forEach((f, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), f.yaw + Math.PI / 2);
      m.compose(f.p, q, s);
      flags.setMatrixAt(i, m);
      flags.setColorAt(i, new THREE.Color(fc[i % fc.length]));
    });
    this.group.add(flags);
  }

  // Cuatro puestos de feria con toldo de rayas y cartel, fuera de las casas, mirando a la plaza.
  private buildStalls(): void {
    const ox = this.ox, oz = this.oz;
    const spots: Array<[number, number, number]> = [[-3.5, 4, Math.PI / 2], [-3.5, 14, Math.PI / 2], [21.5, 4, -Math.PI / 2], [21.5, 14, -Math.PI / 2]];
    const [c1, c2] = [this.text.decor.stall[0] ?? 0xe63946, this.text.decor.stall[1] ?? 0xffffff];
    spots.forEach(([sx, sz, yaw], idx) => {
      const g = new THREE.Group();
      const x = ox + sx, z = oz + sz;
      g.position.set(x, this.groundY(x, z), z);
      g.rotation.y = yaw;
      const add = (color: number, px: number, py: number, pz: number, w: number, h: number, d: number) => {
        const mesh = new THREE.Mesh(this.geo(new THREE.BoxGeometry(w, h, d)), this.mat(color));
        mesh.position.set(px, py + h / 2, pz);
        g.add(mesh);
      };
      add(0x9c6b3c, 0, 0, 0, 2.6, 1.0, 1.0); // mostrador
      for (const px of [-1.2, 1.2]) for (const pz of [-0.45, 0.45]) add(0x6b4226, px, 0, pz, 0.12, 2.4, 0.12);
      for (let i = 0; i < 5; i++) add(i % 2 ? c2 : c1, -1.04 + i * 0.52, 2.4, 0, 0.52, 0.18, 1.3); // toldo de rayas
      // Mercancía de colores encima del mostrador.
      const goods = this.text.decor.accent.length ? this.text.decor.accent : [0xffd23f];
      for (let i = 0; i < 4; i++) add(goods[(i + idx) % goods.length], -0.9 + i * 0.6, 1.0, 0, 0.3, 0.3, 0.3);
      // Cartel con el nombre del puesto.
      const label = this.text.stalls[idx % Math.max(1, this.text.stalls.length)] ?? '🎪';
      const sign = this.textPlane(label, c1);
      sign.position.set(0, 2.95, 0.66);
      g.add(sign);
      const back = sign.clone();
      back.position.z = -0.66;
      back.rotation.y = Math.PI;
      g.add(back);
      this.group.add(g);
    });
  }

  private textPlane(text: string, color: number): THREE.Mesh {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const x = c.getContext('2d')!;
    x.fillStyle = '#fffaf0';
    x.fillRect(0, 0, 256, 64);
    x.strokeStyle = `#${color.toString(16).padStart(6, '0')}`;
    x.lineWidth = 8;
    x.strokeRect(4, 4, 248, 56);
    x.fillStyle = '#3b2a1a';
    x.font = '700 30px system-ui, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(text, 128, 34, 236);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(tex);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    this.disposables.push(mat);
    return new THREE.Mesh(this.geo(new THREE.PlaneGeometry(2.4, 0.6)), mat);
  }

  // Sitios libres alrededor de la aldea para adornos sueltos (anillo exterior).
  private ring(n: number, r: number, seed: number): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + seed;
      out.push([this.ox + 9 + Math.cos(a) * r, this.oz + 9 + Math.sin(a) * r]);
    }
    return out;
  }

  private buildSpring(): void {
    const petals = [0xff5ca8, 0xffd23f, 0xb388ff, 0xff8a65, 0xffffff];
    this.ring(16, 12.5, 0.2).forEach(([x, z], i) => {
      const y = this.groundY(x, z);
      this.box(0xb5651d, x, y, z, 0.5, 0.4, 0.5);
      this.box(0x2e9d5b, x, y + 0.4, z, 0.12, 0.5, 0.12);
      this.box(petals[i % petals.length], x, y + 0.85, z, 0.5, 0.3, 0.5, true);
    });
    // Arco de flores a la entrada de la plaza.
    const x = this.ox + 9, z = this.oz - 2.5;
    const y = this.groundY(x, z);
    for (const dx of [-1.6, 1.6]) this.box(0x2e9d5b, x + dx, y, z, 0.3, 3.2, 0.3);
    for (let i = 0; i < 9; i++) this.box(petals[i % petals.length], x - 1.6 + i * 0.4, y + 3.1, z, 0.4, 0.4, 0.4, true);
  }

  private buildSummer(): void {
    const tops = [0xff595e, 0x1982c4, 0xffca3a, 0x8ac926];
    this.ring(8, 13, 0.4).forEach(([x, z], i) => {
      const y = this.groundY(x, z);
      this.box(0xffffff, x, y, z, 0.12, 2.4, 0.12);
      const cone = new THREE.Mesh(this.geo(new THREE.ConeGeometry(1.4, 0.7, 8)), this.mat(tops[i % tops.length]));
      cone.position.set(x, y + 2.6, z);
      this.group.add(cone);
      this.box(0xf4e1a1, x + 0.9, y, z, 1.4, 0.15, 0.8); // toalla
    });
    // Salvavidas y farolillos con forma de sol.
    this.ring(8, 11, 0.9).forEach(([x, z]) => {
      const y = this.groundY(x, z);
      const ring = new THREE.Mesh(this.geo(new THREE.TorusGeometry(0.35, 0.12, 6, 12)), this.mat(0xff6b35));
      ring.position.set(x, y + 0.5, z);
      this.group.add(ring);
    });
  }

  private buildAutumn(): void {
    this.ring(18, 12.5, 0.1).forEach(([x, z], i) => {
      const y = this.groundY(x, z);
      const big = i % 3 === 0 ? 1 : 0.6;
      this.box(0xf57c00, x, y, z, big, big * 0.8, big);
      this.box(0x4e7a27, x, y + big * 0.8, z, 0.1, 0.25, 0.1);
      // Cara sonriente que brilla de noche.
      this.box(0xffe066, x, y + big * 0.3, z - big / 2 - 0.01, big * 0.5, big * 0.18, 0.02, true);
    });
    // Espantapájaros simpático.
    const x = this.ox + 9, z = this.oz - 3;
    const y = this.groundY(x, z);
    this.box(0x8d6e63, x, y, z, 0.2, 2.2, 0.2);
    this.box(0xc0392b, x, y + 1.3, z, 1.6, 0.2, 0.2);
    this.box(0x6d4c41, x, y + 1.0, z, 0.7, 0.9, 0.4);
    this.box(0xffe0b2, x, y + 1.9, z, 0.5, 0.5, 0.5);
    this.box(0xd4a017, x, y + 2.4, z, 0.8, 0.12, 0.8);
  }

  private buildWinter(): void {
    // Árbol gigante en el centro de la plaza.
    const c = this.center;
    const y = this.groundY(c.x, c.z);
    this.box(0x5d4037, c.x, y, c.z, 0.7, 1.6, 0.7);
    const layers = [[3.0, 2.6, 1.2], [2.4, 2.4, 3.0], [1.7, 2.2, 4.6], [1.0, 1.8, 6.0]];
    for (const [r, h, off] of layers) {
      const cone = new THREE.Mesh(this.geo(new THREE.ConeGeometry(r, h, 10)), this.mat(0x1b7a3a));
      cone.position.set(c.x, y + off + h / 2, c.z);
      this.group.add(cone);
    }
    // Huecos para los adornos que traen los jugadores, en espiral por el árbol.
    const orn = new THREE.InstancedMesh(this.geo(new THREE.SphereGeometry(0.22, 8, 6)), this.mat(0xffffff, true), TREE_SLOTS);
    const colors = this.text.decor.accent.concat(this.text.decor.lights);
    const m = new THREE.Matrix4();
    for (let i = 0; i < TREE_SLOTS; i++) {
      const t = i / TREE_SLOTS;
      const h = 1.6 + t * 6.0;
      const r = 3.0 * (1 - t * 0.78) - 0.1;
      const a = i * 2.39996;
      m.makeTranslation(c.x + Math.cos(a) * r, y + h, c.z + Math.sin(a) * r);
      orn.setMatrixAt(i, m);
      orn.setColorAt(i, new THREE.Color(colors[i % colors.length] ?? 0xff0000));
    }
    orn.count = 0;
    this.ornaments = orn;
    this.group.add(orn);
    const star = this.box(0x777755, c.x, y + 8.0, c.z, 0.7, 0.7, 0.2, true);
    this.star = star;
    // Muñecos de nieve alrededor.
    this.ring(6, 12.5, 0.6).forEach(([x, z]) => {
      const yy = this.groundY(x, z);
      this.box(0xffffff, x, yy, z, 0.9, 0.8, 0.9);
      this.box(0xffffff, x, yy + 0.8, z, 0.6, 0.6, 0.6);
      this.box(0xff7043, x, yy + 1.1, z - 0.35, 0.1, 0.1, 0.3);
      this.box(0x263238, x, yy + 1.4, z, 0.5, 0.35, 0.5);
    });
  }

  // Adornos ya colgados en el árbol de invierno.
  setOrnaments(n: number): void {
    if (!this.ornaments) return;
    this.ornaments.count = Math.max(0, Math.min(TREE_SLOTS, n));
    if (this.star) ((this.star.material as THREE.MeshBasicMaterial).color).setHex(n >= TREE_SLOTS ? 0xffd23f : 0x777755);
  }

  update(dt: number): void {
    if (!this.lights || (this.blink -= dt) > 0) return;
    this.blink = 0.6;
    this.phase++;
    const off = new THREE.Color(0x333333);
    for (let i = 0; i < this.lightColors.length; i++) this.lights.setColorAt(i, (i + this.phase) % 3 === 0 ? off : this.lightColors[i]);
    if (this.lights.instanceColor) this.lights.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
