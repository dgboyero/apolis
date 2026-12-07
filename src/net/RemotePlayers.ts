import * as THREE from 'three';
import type { PositionMessage } from './Net';

// Colores de jugador: el 0 es siempre el anfitrión. Los reparte el anfitrión al entrar.
export const PLAYER_COLORS = [0x2f6fd6, 0xe0712c, 0x8651ad, 0x2fa35a];

interface Avatar {
  group: THREE.Group;
  material: THREE.MeshLambertMaterial;
  label: THREE.Sprite;
  texture: THREE.CanvasTexture;
  context: CanvasRenderingContext2D;
  target: THREE.Vector3;
  yaw: number;
  name: string;
  color: number;
}

export class RemotePlayers {
  readonly group = new THREE.Group();
  private readonly avatars = new Map<string, Avatar>();
  private readonly geometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly eyes = new THREE.MeshBasicMaterial({ color: 0x182338 });

  receive(position: PositionMessage): void {
    let avatar = this.avatars.get(position.id);
    if (!avatar) {
      avatar = this.create(position);
      this.avatars.set(position.id, avatar);
    }

    avatar.target.set(position.x, position.y, position.z);
    avatar.yaw = position.yaw;
    if (avatar.group.position.distanceToSquared(avatar.target) > 36) {
      avatar.group.position.copy(avatar.target);
      avatar.group.rotation.y = avatar.yaw;
    }
    if (avatar.name !== position.name) this.drawName(avatar, position.name);
    const color = PLAYER_COLORS[position.c] ?? PLAYER_COLORS[0];
    if (avatar.color !== color) {
      avatar.color = color;
      avatar.material.color.setHex(color);
    }
  }

  update(dt: number): void {
    const weight = 1 - Math.exp(-14 * dt);
    for (const avatar of this.avatars.values()) {
      avatar.group.position.lerp(avatar.target, weight);
      const rotation = avatar.group.rotation;
      const delta = avatar.yaw - rotation.y;
      rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * weight;
    }
  }

  // Dónde está cada jugador remoto (último dato recibido).
  positionOf(id: string): THREE.Vector3 | null {
    return this.avatars.get(id)?.target ?? null;
  }

  positions(): THREE.Vector3[] {
    return Array.from(this.avatars.values(), (avatar) => avatar.target);
  }

  remove(id: string): void {
    const avatar = this.avatars.get(id);
    if (!avatar) return;
    this.avatars.delete(id);
    this.group.remove(avatar.group);
    avatar.material.dispose();
    avatar.label.material.dispose();
    avatar.texture.dispose();
  }

  clear(): void {
    for (const id of this.avatars.keys()) this.remove(id);
  }

  private create(position: PositionMessage): Avatar {
    const color = PLAYER_COLORS[position.c] ?? PLAYER_COLORS[0];
    const material = new THREE.MeshLambertMaterial({ color });
    const target = new THREE.Vector3(position.x, position.y, position.z);
    const group = new THREE.Group();
    group.position.copy(target);
    group.rotation.y = position.yaw;

    const box = (surface: THREE.Material, x: number, y: number, z: number,
      width: number, height: number, depth: number): void => {
      const mesh = new THREE.Mesh(this.geometry, surface);
      mesh.position.set(x, y, z);
      mesh.scale.set(width, height, depth);
      group.add(mesh);
    };
    box(material, 0, 1.49, 0, 0.5, 0.5, 0.5);
    box(material, 0, 0.91, 0, 0.6, 0.6, 0.36);
    box(material, -0.16, 0.31, 0, 0.24, 0.58, 0.3);
    box(material, 0.16, 0.31, 0, 0.24, 0.58, 0.3);
    box(this.eyes, -0.1, 1.53, -0.255, 0.06, 0.06, 0.02);
    box(this.eyes, 0.1, 1.53, -0.255, 0.06, 0.06, 0.02);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const context = canvas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
    label.position.y = 2.03;
    label.scale.set(2, 0.5, 1);
    group.add(label);
    this.group.add(group);
    return { group, material, color, label, texture, context, target, yaw: position.yaw, name: '' };
  }

  private drawName(avatar: Avatar, name: string): void {
    const ctx = avatar.context;
    ctx.clearRect(0, 0, 256, 64);
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const width = Math.min(244, Math.ceil(ctx.measureText(name).width) + 22);
    ctx.fillStyle = '#172234';
    ctx.fillRect((256 - width) / 2, 9, width, 46);
    ctx.fillStyle = '#fff';
    ctx.fillText(name, 128, 33, width - 18);
    avatar.name = name;
    avatar.texture.needsUpdate = true;
  }
}
