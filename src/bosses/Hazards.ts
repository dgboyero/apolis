import * as THREE from 'three';
import type { Shape } from './types';

// Avisos en el suelo (círculos, franjas y anillos rojos que laten) y lo que cae del cielo.
// Todo se crea al empezar un aviso y se libera al acabar el golpe: nada se rehace cada frame.
const WARN = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
const EDGE = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
const FLASH = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
const cube = new THREE.BoxGeometry(1, 1, 1);

interface Drop {
  mesh: THREE.Mesh;
  x: number;
  z: number;
}

export class Hazards {
  readonly group = new THREE.Group();
  private readonly geos: THREE.BufferGeometry[] = [];
  private drops: Drop[] = [];
  private warnLeft = 0;
  private warnTotal = 1;
  private flashLeft = 0;
  private readonly dropMat: THREE.MeshLambertMaterial;

  constructor(dropColor: number) {
    this.dropMat = new THREE.MeshLambertMaterial({ color: dropColor, emissive: dropColor, emissiveIntensity: 0.3 });
    this.group.renderOrder = 2;
  }

  // Centro de la arena en el mundo y altura del suelo.
  private ox = 0;
  private oy = 0;
  private oz = 0;
  setOrigin(x: number, y: number, z: number): void {
    this.ox = x;
    this.oy = y;
    this.oz = z;
  }

  clear(): void {
    for (const c of [...this.group.children]) this.group.remove(c);
    this.geos.forEach((g) => g.dispose());
    this.geos.length = 0;
    this.drops = [];
    this.warnLeft = 0;
  }

  // Aviso: dibuja las formas. Si es lluvia, también los bloques que van a caer.
  warn(shapes: Shape[], seconds: number, rain: boolean): void {
    this.clear();
    this.warnLeft = this.warnTotal = Math.max(0.3, seconds);
    for (const s of shapes) {
      for (const [mat, inset] of [[WARN, 0], [EDGE, 1]] as const) {
        const geo = this.geometry(s, inset === 1);
        this.geos.push(geo);
        const m = new THREE.Mesh(geo, mat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(this.ox + s.x, this.oy + 0.06 + inset * 0.01, this.oz + s.z);
        if (s.k === 'rect') m.rotation.z = s.yaw;
        this.group.add(m);
      }
      if (rain && s.k === 'circle') {
        const mesh = new THREE.Mesh(cube, this.dropMat);
        mesh.scale.setScalar(1.3);
        mesh.position.set(this.ox + s.x, this.oy + 30, this.oz + s.z);
        this.group.add(mesh);
        this.drops.push({ mesh, x: s.x, z: s.z });
      }
    }
  }

  // Golpe: destello corto en las mismas formas.
  strike(): void {
    this.flashLeft = 0.35;
    for (const c of this.group.children) {
      const m = c as THREE.Mesh;
      if (m.material === WARN || m.material === EDGE) m.material = FLASH;
    }
    for (const d of this.drops) d.mesh.position.y = this.oy + 0.6;
  }

  update(dt: number): void {
    if (this.warnLeft > 0) {
      this.warnLeft -= dt;
      const t = 1 - Math.max(0, this.warnLeft) / this.warnTotal;
      // Late más deprisa cuando falta poco.
      WARN.opacity = 0.25 + 0.25 * (0.5 + 0.5 * Math.sin(t * t * 40));
      for (const d of this.drops) {
        const fall = Math.max(0, (t - 0.55) / 0.45);
        d.mesh.position.y = this.oy + 0.6 + 26 * (1 - fall * fall);
        d.mesh.rotation.y += dt * 3;
      }
    }
    if (this.flashLeft > 0) {
      this.flashLeft -= dt;
      FLASH.opacity = Math.max(0, this.flashLeft / 0.35) * 0.8;
      if (this.flashLeft <= 0) this.clear();
    }
  }

  private geometry(s: Shape, edge: boolean): THREE.BufferGeometry {
    if (s.k === 'circle') return edge ? new THREE.RingGeometry(Math.max(0, s.r - 0.25), s.r, 40) : new THREE.CircleGeometry(s.r, 40);
    if (s.k === 'ring') return edge ? new THREE.RingGeometry(s.r0, s.r0 + 0.3, 48) : new THREE.RingGeometry(s.r0, s.r1, 56);
    // Franja: desde el origen hacia delante (eje y del plano, que tras girar apunta a +z).
    const w = edge ? 0.3 : s.w;
    const g = new THREE.PlaneGeometry(edge ? s.w : w, edge ? 0.3 : s.len);
    g.translate(0, edge ? s.len : s.len / 2, 0);
    // El plano se tumba con rotation.x = -PI/2: su +y pasa a -z. Lo damos la vuelta para que salga hacia +z.
    g.scale(1, -1, 1);
    return g;
  }
}
