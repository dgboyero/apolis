import * as THREE from 'three';
import { World } from '../world/World';

const HALF_W = 0.3;
const TALL = 1.8;
const EYE = 1.6;
const GRAVITY = 25;
const JUMP = 8.5;
const SPEED = 5;

// Física del jugador: caminar, gravedad, salto y choque con bloques.
export class Player {
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  onGround = false;
  // Velocidad del último aterrizaje (para el daño por caída).
  landingSpeed = 0;
  // Multiplicador de velocidad (en Mi barrio, ir por el carril bici es ir en bici).
  speedScale = 1;

  constructor(private world: World) {}

  eye(): THREE.Vector3 {
    return new THREE.Vector3(this.pos.x, this.pos.y + EYE, this.pos.z);
  }

  lookDir(): THREE.Vector3 {
    return new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
  }

  collides(p: THREE.Vector3): boolean {
    for (let x = Math.floor(p.x - HALF_W); x <= Math.floor(p.x + HALF_W); x++)
      for (let y = Math.floor(p.y); y <= Math.floor(p.y + TALL - 0.01); y++)
        for (let z = Math.floor(p.z - HALF_W); z <= Math.floor(p.z + HALF_W); z++)
          if (this.world.isSolid(x, y, z)) return true;
    return false;
  }

  overlapsBlock(bx: number, by: number, bz: number): boolean {
    return (
      bx + 1 > this.pos.x - HALF_W && bx < this.pos.x + HALF_W &&
      bz + 1 > this.pos.z - HALF_W && bz < this.pos.z + HALF_W &&
      by + 1 > this.pos.y && by < this.pos.y + TALL
    );
  }

  update(dt: number, moveX: number, moveZ: number, jump: boolean): void {
    // moveX: derecha(+)/izquierda(-), moveZ: adelante(+)/atrás(-)
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    this.vel.x = (-sin * moveZ + cos * moveX) * SPEED * this.speedScale;
    this.vel.z = (-cos * moveZ - sin * moveX) * SPEED * this.speedScale;
    this.vel.y -= GRAVITY * dt;
    if (jump && this.onGround) this.vel.y = JUMP;

    const steps = Math.ceil(dt / 0.01);
    const h = dt / steps;
    this.onGround = false;
    for (let s = 0; s < steps; s++) {
      for (const axis of ['x', 'y', 'z'] as const) {
        const old = this.pos[axis];
        this.pos[axis] += this.vel[axis] * h;
        if (this.collides(this.pos)) {
          this.pos[axis] = old;
          if (axis === 'y') {
            if (this.vel.y < 0) {
              if (this.vel.y < -1) this.landingSpeed = -this.vel.y;
              this.onGround = true;
            }
            this.vel.y = 0;
          }
        }
      }
    }
    if (this.pos.y < -10) this.pos.y = 40; // rescate si se cae
  }
}
