import * as THREE from 'three';
import { World, HEIGHT } from '../world/World';
import { Block } from '../world/blocks';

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
  // Montura (src/fun/Ride.ts): lo que cambia la mascota montada. Con soft no hay daño por caída.
  readonly ride = { speed: 1, jump: 1, airJumps: 0, glide: false, fly: false, flyUp: 0, climb: false, swim: false, soft: false, maxFall: 0 };
  // Cámara algo más alta al ir montado.
  eyeLift = 0;
  private airJumpsLeft = 0;
  private jumpWas = false;

  constructor(private world: World) {}

  eye(): THREE.Vector3 {
    return new THREE.Vector3(this.pos.x, this.pos.y + EYE + this.eyeLift, this.pos.z);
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
    const r = this.ride;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const swimming = r.swim && this.world.get(Math.floor(this.pos.x), Math.floor(this.pos.y + 0.4), Math.floor(this.pos.z)) === Block.Water;
    const speed = SPEED * this.speedScale * r.speed * (swimming ? 1.6 : 1);
    this.vel.x = (-sin * moveZ + cos * moveX) * speed;
    this.vel.z = (-cos * moveZ - sin * moveX) * speed;
    const press = jump && !this.jumpWas;
    this.jumpWas = jump;
    if (r.fly) {
      // Volando: sin gravedad, se sube y se baja con los botones (o con saltar).
      const up = THREE.MathUtils.clamp(r.flyUp + (jump ? 1 : 0), -1, 1);
      this.vel.y += (up * 7 - this.vel.y) * Math.min(1, dt * 8);
    } else {
      this.vel.y -= GRAVITY * dt;
      if (jump && this.onGround) this.vel.y = JUMP * r.jump;
      else if (press && !this.onGround && this.airJumpsLeft > 0) {
        this.airJumpsLeft--;
        this.vel.y = JUMP * r.jump * 0.9;
      }
      if (swimming && jump) this.vel.y = Math.max(this.vel.y, 5);
      if (r.glide && jump && this.vel.y < -2) this.vel.y = -2;
      if (r.maxFall > 0 && this.vel.y < -r.maxFall) this.vel.y = -r.maxFall;
    }

    const steps = Math.ceil(dt / 0.01);
    const h = dt / steps;
    this.onGround = false;
    let wall = false;
    for (let s = 0; s < steps; s++) {
      for (const axis of ['x', 'y', 'z'] as const) {
        const old = this.pos[axis];
        this.pos[axis] += this.vel[axis] * h;
        if (this.collides(this.pos)) {
          this.pos[axis] = old;
          if (axis === 'y') {
            if (this.vel.y < 0) {
              if (this.vel.y < -1 && !r.soft) this.landingSpeed = -this.vel.y;
              this.onGround = true;
            }
            this.vel.y = 0;
          } else wall = true;
        }
      }
    }
    if (this.onGround) this.airJumpsLeft = r.airJumps;
    // Trepar (gato): contra una pared y andando, sube.
    if (r.climb && wall && (moveX || moveZ)) this.vel.y = Math.max(this.vel.y, 4.5);
    if (r.fly && this.pos.y > HEIGHT * 3) this.pos.y = HEIGHT * 3;
    if (this.pos.y < -10) this.pos.y = 40; // rescate si se cae
  }
}
