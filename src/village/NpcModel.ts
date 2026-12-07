import * as THREE from 'three';
import { HEIGHT, SIZE_X, SIZE_Z, World } from '../world/World';

export interface NpcAppearance {
  name: string;
  shirtColor: number;
  pantsColor: number;
  skinColor?: number;
  hairColor?: number;
  glasses?: boolean;
  longHair?: boolean;
  dress?: boolean;
}

// Personaje sencillo formado por cubos con nombre flotante encima.
export class NpcModel {
  readonly group = new THREE.Group();
  private readonly leftArm: THREE.Group;
  private readonly rightArm: THREE.Group;
  private readonly leftLeg: THREE.Group;
  private readonly rightLeg: THREE.Group;

  constructor(appearance: NpcAppearance) {
    const skinMat = new THREE.MeshLambertMaterial({ color: appearance.skinColor ?? 0xf1c27d });
    const shirtMat = new THREE.MeshLambertMaterial({ color: appearance.shirtColor });
    const pantsMat = new THREE.MeshLambertMaterial({ color: appearance.pantsColor });
    const hairMat = new THREE.MeshLambertMaterial({ color: appearance.hairColor ?? 0x4a2f1d });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1b1b1b });

    // Piernas con pivote en la cadera para animar al caminar.
    const legGeo = new THREE.BoxGeometry(0.22, 0.65, 0.22);
    this.leftLeg = new THREE.Group();
    this.leftLeg.position.set(-0.14, 0.65, 0);
    const leftLegMesh = new THREE.Mesh(legGeo, pantsMat);
    leftLegMesh.position.y = -0.325;
    this.leftLeg.add(leftLegMesh);
    this.group.add(this.leftLeg);

    this.rightLeg = new THREE.Group();
    this.rightLeg.position.set(0.14, 0.65, 0);
    const rightLegMesh = new THREE.Mesh(legGeo, pantsMat);
    rightLegMesh.position.y = -0.325;
    this.rightLeg.add(rightLegMesh);
    this.group.add(this.rightLeg);

    // Torso y falda opcional para vestido.
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.68, 0.3), shirtMat);
    torso.position.y = 0.99;
    this.group.add(torso);

    if (appearance.dress) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.38), shirtMat);
      skirt.position.y = 0.56;
      this.group.add(skirt);
    }

    // Brazos con pivote en el hombro.
    const armGeo = new THREE.BoxGeometry(0.18, 0.6, 0.18);
    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.36, 1.28, 0);
    const leftArmMesh = new THREE.Mesh(armGeo, shirtMat);
    leftArmMesh.position.y = -0.26;
    this.leftArm.add(leftArmMesh);
    this.group.add(this.leftArm);

    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.36, 1.28, 0);
    const rightArmMesh = new THREE.Mesh(armGeo, shirtMat);
    rightArmMesh.position.y = -0.26;
    this.rightArm.add(rightArmMesh);
    this.group.add(this.rightArm);

    // Cabeza, ojos y pelo.
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), skinMat);
    head.position.y = 1.56;
    this.group.add(head);

    const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.14, 0.49), hairMat);
    hairTop.position.y = 1.77;
    this.group.add(hairTop);

    const eyeGeo = new THREE.BoxGeometry(0.06, 0.06, 0.04);
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.1, 1.58, 0.23);
    this.group.add(leftEye);

    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.1, 1.58, 0.23);
    this.group.add(rightEye);

    if (appearance.glasses) {
      const frameMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
      const lensMat = new THREE.MeshBasicMaterial({ color: 0xcfe9ff });
      for (const side of [-0.11, 0.11]) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.04), frameMat);
        frame.position.set(side, 1.58, 0.24);
        this.group.add(frame);
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.05), lensMat);
        lens.position.set(side, 1.58, 0.245);
        this.group.add(lens);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.04), frameMat);
      bridge.position.set(0, 1.59, 0.245);
      this.group.add(bridge);
    }

    if (appearance.longHair) {
      const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.68, 0.12), hairMat);
      hairBack.position.set(0, 1.4, -0.22);
      this.group.add(hairBack);

      for (const side of [-0.24, 0.24]) {
        const hairSide = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.56, 0.28), hairMat);
        hairSide.position.set(side, 1.46, -0.06);
        this.group.add(hairSide);
      }
    }

    const label = createNameSprite(appearance.name);
    label.position.set(0, 2.22, 0);
    this.group.add(label);
  }

  animateWalk(phase: number, moving: boolean): void {
    const swing = moving ? Math.sin(phase) * 0.55 : 0;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftArm.rotation.x = -swing * 0.8;
    this.rightArm.rotation.x = swing * 0.8;
  }
}

// Crea una etiqueta flotante con el nombre del personaje sobre un lienzo.
export function createNameSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(20, 30, 48, 0.78)';
  ctx.beginPath();
  ctx.roundRect(16, 10, 224, 44, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 128, 33);

  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.6, 0.4, 1);
  return sprite;
}

// Bocadillo de texto HTML proyectado sobre el personaje en pantalla.
export class SpeechBubble {
  private readonly el: HTMLDivElement;
  private readonly projected = new THREE.Vector3();
  private timer = 0;

  constructor(hud: HTMLElement) {
    this.el = document.createElement('div');
    this.el.style.position = 'absolute';
    this.el.style.left = '0';
    this.el.style.top = '0';
    this.el.style.maxWidth = '260px';
    this.el.style.padding = '10px 14px';
    this.el.style.borderRadius = '16px';
    this.el.style.background = 'rgba(255, 255, 255, 0.96)';
    this.el.style.color = '#172234';
    this.el.style.fontSize = '18px';
    this.el.style.fontWeight = '700';
    this.el.style.textAlign = 'center';
    this.el.style.lineHeight = '1.25';
    this.el.style.border = '3px solid #172234';
    this.el.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.35)';
    this.el.style.pointerEvents = 'none';
    this.el.style.transform = 'translate(-50%, -100%)';
    // Por debajo de los botones del HUD: sin z-index y al principio del HUD, así cualquier botón lo tapa.
    this.el.style.display = 'none';
    hud.prepend(this.el);
  }

  get active(): boolean {
    return this.timer > 0;
  }

  show(text: string, duration = 4.5, loud = false): void {
    this.el.textContent = text;
    this.timer = duration;
    if (loud) {
      this.el.style.background = '#fff1f0';
      this.el.style.color = '#b71c1c';
      this.el.style.borderColor = '#d32f2f';
      this.el.style.fontSize = '21px';
    } else {
      this.el.style.background = 'rgba(255, 255, 255, 0.96)';
      this.el.style.color = '#172234';
      this.el.style.borderColor = '#172234';
      this.el.style.fontSize = '18px';
    }
  }

  // Si el personaje se ve ahora en pantalla (para no repetir el mismo texto en un aviso).
  isOnScreen(anchorPos: THREE.Vector3, camera: THREE.PerspectiveCamera): boolean {
    this.projected.copy(anchorPos);
    this.projected.y += 2.55;
    this.projected.project(camera);
    return Math.abs(this.projected.x) <= 1 && Math.abs(this.projected.y) <= 1 && this.projected.z >= -1 && this.projected.z <= 1;
  }

  update(dt: number, anchorPos: THREE.Vector3, camera: THREE.PerspectiveCamera): void {
    if (this.timer <= 0) {
      this.el.style.display = 'none';
      return;
    }
    this.timer = Math.max(0, this.timer - dt);
    if (this.timer <= 0) {
      this.el.style.display = 'none';
      return;
    }

    this.projected.copy(anchorPos);
    this.projected.y += 2.55;
    this.projected.project(camera);

    const onScreen =
      this.projected.z >= -1 &&
      this.projected.z <= 1 &&
      this.projected.x >= -1.1 &&
      this.projected.x <= 1.1 &&
      this.projected.y >= -1.1 &&
      this.projected.y <= 1.1;

    if (!onScreen) {
      this.el.style.display = 'none';
      return;
    }

    const screenX = (this.projected.x * 0.5 + 0.5) * window.innerWidth;
    const screenY = (-this.projected.y * 0.5 + 0.5) * window.innerHeight;
    this.el.style.display = 'block';
    // Dentro de la pantalla: si el personaje está en un borde, el globo no se corta.
    const halfW = this.el.offsetWidth / 2 + 8;
    const x = Math.min(window.innerWidth - halfW, Math.max(halfW, screenX));
    const y = Math.max(this.el.offsetHeight + 8, screenY);
    this.el.style.left = `${Math.round(x)}px`;
    this.el.style.top = `${Math.round(y)}px`;
  }
}

// Busca una altura transitable cercana para que los personajes caminen sin atascarse.
export function findWalkableY(world: World, x: number, z: number, currentY: number): number | null {
  const bx = Math.floor(x);
  const bz = Math.floor(z);
  if (bx < 1 || bx >= SIZE_X - 1 || bz < 1 || bz >= SIZE_Z - 1) return null;
  const maxCheck = Math.min(HEIGHT - 2, Math.floor(currentY) + 2);
  const minCheck = Math.max(1, Math.floor(currentY) - 2);
  for (let y = maxCheck; y >= minCheck; y--) {
    if (world.isSolid(bx, y - 1, bz) && !world.isSolid(bx, y, bz) && !world.isSolid(bx, y + 1, bz)) {
      return y;
    }
  }
  return null;
}

// Mueve un personaje hacia un objetivo respetando bloques y desniveles de un bloque.
export function moveNpcToward(
  world: World,
  pos: THREE.Vector3,
  targetX: number,
  targetZ: number,
  speed: number,
  dt: number,
): { moving: boolean; yaw: number; dist: number } {
  const dx = targetX - pos.x;
  const dz = targetZ - pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.25) return { moving: false, yaw: Math.atan2(dx, dz), dist };

  const step = Math.min(dist, speed * dt);
  const nx = Math.max(1.5, Math.min(SIZE_X - 1.5, pos.x + (dx / dist) * step));
  const nz = Math.max(1.5, Math.min(SIZE_Z - 1.5, pos.z + (dz / dist) * step));
  const yaw = Math.atan2(dx, dz);

  const directY = findWalkableY(world, nx, nz, pos.y);
  if (directY !== null) {
    pos.x = nx;
    pos.z = nz;
    pos.y += (directY - pos.y) * Math.min(1, dt * 10);
    return { moving: true, yaw, dist };
  }

  // Si hay un obstáculo de frente intenta deslizar por uno de los ejes.
  const slideX = findWalkableY(world, nx, pos.z, pos.y);
  if (slideX !== null) {
    pos.x = nx;
    pos.y += (slideX - pos.y) * Math.min(1, dt * 10);
    return { moving: true, yaw, dist };
  }

  const slideZ = findWalkableY(world, pos.x, nz, pos.y);
  if (slideZ !== null) {
    pos.z = nz;
    pos.y += (slideZ - pos.y) * Math.min(1, dt * 10);
    return { moving: true, yaw, dist };
  }

  // Respaldo suave usando la superficie para no quedarse bloqueado en colinas.
  const surfY = world.surfaceHeight(Math.floor(nx), Math.floor(nz));
  if (Math.abs(surfY - pos.y) <= 2.5) {
    pos.x = nx;
    pos.z = nz;
    pos.y += (surfY - pos.y) * Math.min(1, dt * 8);
    return { moving: true, yaw, dist };
  }

  return { moving: false, yaw, dist };
}
