import * as THREE from 'three';

// Nubes de bloques: una sola InstancedMesh (una llamada de dibujo) que se desplaza despacio
// y se recoloca alrededor del jugador. Coste por frame: unas pocas decenas de matrices.
const COUNT = 18;
const PARTS = 3;
const AREA = 240; // lado del cuadrado de nubes alrededor del jugador

export class Clouds {
  readonly mesh: THREE.InstancedMesh;
  private base: Array<{ x: number; z: number; parts: Array<[number, number, number, number, number]> }> = [];
  private drift = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(private height = 62, private speed = 1.2) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x333333 });
    this.mesh = new THREE.InstancedMesh(geo, mat, COUNT * PARTS);
    this.mesh.frustumCulled = false;
    let seed = 99;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < COUNT; i++) {
      const parts: Array<[number, number, number, number, number]> = [];
      for (let j = 0; j < PARTS; j++) {
        // desplazamiento x, z y tamaño x, y, z de cada caja
        parts.push([(r() - 0.5) * 14, (r() - 0.5) * 8, 10 + r() * 14, 2 + r() * 1.5, 6 + r() * 8]);
      }
      this.base.push({ x: r() * AREA, z: r() * AREA, parts });
    }
  }

  update(dt: number, focus: THREE.Vector3): void {
    this.drift = (this.drift + dt * this.speed) % AREA;
    const half = AREA / 2;
    let k = 0;
    for (const c of this.base) {
      // Posición envuelta en un cuadrado centrado en el jugador: siempre hay nubes cerca.
      const x = focus.x + ((((c.x + this.drift - focus.x + half) % AREA) + AREA) % AREA) - half;
      const z = focus.z + ((((c.z - focus.z + half) % AREA) + AREA) % AREA) - half;
      for (const pr of c.parts) {
        this.p.set(x + pr[0], this.height, z + pr[1]);
        this.s.set(pr[2], pr[3], pr[4]);
        this.m.compose(this.p, this.q, this.s);
        this.mesh.setMatrixAt(k++, this.m);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
