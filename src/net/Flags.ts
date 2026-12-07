import * as THREE from 'three';
import { HEIGHT, SIZE_X, SIZE_Z } from '../world/World';
import { PLAYER_COLORS } from './RemotePlayers';

// Bandera de cada jugador: poste con tela de su color y su nombre encima.
// No es un bloque: no estorba al andar y no cambia el formato del mundo.
export interface FlagData {
  name: string;
  c: number;
  x: number;
  y: number;
  z: number;
}

interface FlagView {
  data: FlagData;
  group: THREE.Group;
  pivot: THREE.Group;
  cloth: THREE.MeshLambertMaterial;
  label: THREE.SpriteMaterial;
  texture: THREE.CanvasTexture;
  phase: number;
}

const MAX_FLAGS = 16;

export function readFlag(raw: unknown): FlagData | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { name, c, x, y, z } = raw as Record<string, unknown>;
  const int = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
  if (typeof name !== 'string' || name.length === 0 || name.length > 64) return null;
  if (!int(x) || !int(y) || !int(z) || !int(c)) return null;
  if (x < 0 || x >= SIZE_X || z < 0 || z >= SIZE_Z || y < 0 || y >= HEIGHT) return null;
  if (c < 0 || c >= PLAYER_COLORS.length) return null;
  return { name, c, x, y, z };
}

export class Flags {
  readonly group = new THREE.Group();
  // Se llama al poner, mover o borrar banderas (para mostrar u ocultar botones).
  onChange: (() => void) | null = null;
  private readonly views = new Map<string, FlagView>();
  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly pole = new THREE.MeshLambertMaterial({ color: 0xe8e2d4 });
  private readonly knob = new THREE.MeshLambertMaterial({ color: 0xf0c419 });

  get(name: string): FlagData | null {
    return this.views.get(name)?.data ?? null;
  }

  list(): FlagData[] {
    return Array.from(this.views.values(), (view) => ({ ...view.data }));
  }

  set(flag: FlagData): void {
    const old = this.views.get(flag.name);
    if (!old && this.views.size >= MAX_FLAGS) return;
    if (old) this.removeView(old);
    const view = this.create({ ...flag });
    this.views.set(flag.name, view);
    this.onChange?.();
  }

  clear(): void {
    for (const view of this.views.values()) this.removeView(view);
    this.views.clear();
    this.onChange?.();
  }

  serialize(): FlagData[] {
    return this.list();
  }

  // Acepta partidas sin banderas o con datos raros sin romperse.
  deserialize(raw: unknown): void {
    this.clear();
    if (!Array.isArray(raw)) return;
    for (const item of raw.slice(0, MAX_FLAGS)) {
      const flag = readFlag(item);
      if (flag) this.set(flag);
    }
  }

  // La tela ondea un poco con el viento.
  update(time: number): void {
    for (const view of this.views.values()) {
      view.pivot.rotation.y = Math.sin(time * 2.2 + view.phase) * 0.28;
    }
  }

  private create(data: FlagData): FlagView {
    const group = new THREE.Group();
    group.position.set(data.x + 0.5, data.y, data.z + 0.5);
    const part = (material: THREE.Material, parent: THREE.Object3D,
      x: number, y: number, z: number, w: number, h: number, d: number): void => {
      const mesh = new THREE.Mesh(this.box, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(w, h, d);
      parent.add(mesh);
    };
    part(this.pole, group, 0, 1.3, 0, 0.12, 2.6, 0.12);
    part(this.knob, group, 0, 2.66, 0, 0.2, 0.2, 0.2);

    const cloth = new THREE.MeshLambertMaterial({ color: PLAYER_COLORS[data.c] ?? PLAYER_COLORS[0] });
    const pivot = new THREE.Group();
    pivot.position.set(0.06, 2.2, 0);
    part(cloth, pivot, 0.48, 0, 0, 0.92, 0.62, 0.05);
    group.add(pivot);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const width = Math.min(244, Math.ceil(ctx.measureText(data.name).width) + 22);
    ctx.fillStyle = '#' + (PLAYER_COLORS[data.c] ?? PLAYER_COLORS[0]).toString(16).padStart(6, '0');
    ctx.fillRect((256 - width) / 2, 9, width, 46);
    ctx.fillStyle = '#fff';
    ctx.fillText(data.name, 128, 33, width - 18);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.SpriteMaterial({ map: texture, depthWrite: false });
    const sprite = new THREE.Sprite(label);
    sprite.position.y = 3.15;
    sprite.scale.set(2, 0.5, 1);
    group.add(sprite);

    this.group.add(group);
    return { data, group, pivot, cloth, label, texture, phase: (data.x * 7 + data.z * 13) % 6 };
  }

  private removeView(view: FlagView): void {
    this.group.remove(view.group);
    view.cloth.dispose();
    view.label.dispose();
    view.texture.dispose();
  }
}

// Dos botones en la barra de herramientas: poner la bandera y volver a ella.
export function mountFlagButtons(
  container: HTMLElement,
  onPlace: () => void,
  onGo: () => void,
): (hasFlag: boolean) => void {
  const make = (icon: string, small: string, title: string, action: () => void): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.innerHTML = `${icon}<small>${small}</small>`;
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      action();
    });
    container.appendChild(button);
    return button;
  };
  make('🚩', 'bandera', 'Poner mi bandera aquí', onPlace);
  const go = make('🏠', 'volver', 'Volver a mi bandera', onGo);
  go.hidden = true;
  return (hasFlag: boolean) => {
    go.hidden = !hasFlag;
  };
}
