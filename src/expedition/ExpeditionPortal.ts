import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { addContextButton } from '../ui/ContextActions';
import { Block } from '../world/blocks';
import { HEIGHT, SIZE_X, SIZE_Z, WATER_LEVEL } from '../world/World';

// Portal especial de la Expedición en el mundo: arco de piedra con una superficie que se mueve
// y deja ver la bahía. Es solo un adorno 3D (no pone bloques ni cambia el guardado).
// Al acercarse sale el botón «Entrar: Expedición».
const NEAR = 2.8;

export class ExpeditionPortal {
  private readonly group = new THREE.Group();
  private readonly button: HTMLButtonElement;
  private readonly surface: THREE.ShaderMaterial;
  private spot: THREE.Vector3 | null = null;
  private near = false;
  private time = 0;
  private recheck = 0;
  private retry = 3;
  private placed = false;

  constructor(private readonly ctx: GameContext, private readonly launch: () => void) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'chapter-enter expedition-enter';
    this.button.textContent = '🌲 Entrar: Expedición';
    this.button.hidden = true;
    this.button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.launch();
    });
    addContextButton(ctx.hud, this.button);
    if (!document.getElementById('expedition-portal-style')) {
      const s = document.createElement('style');
      s.id = 'expedition-portal-style';
      s.textContent = '.expedition-enter{min-height:56px;min-width:180px;padding:0 20px;border-radius:16px;border:3px solid #fff;background:#2e7d32;color:#fff;font-size:20px;font-weight:700}';
      document.head.appendChild(s);
    }
    this.surface = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; varying vec2 vUv;
void main(){
  vec2 p = vUv - 0.5; float r = length(p); float a = atan(p.y, p.x);
  float swirl = sin(a * 3.0 + r * 18.0 - uTime * 2.5) * 0.5 + 0.5;
  vec3 sky = mix(vec3(0.55, 0.8, 1.0), vec3(0.2, 0.55, 0.9), vUv.y);
  vec3 land = mix(vec3(0.15, 0.45, 0.2), vec3(0.1, 0.5, 0.6), smoothstep(0.3, 0.5, vUv.y));
  vec3 col = mix(land, sky, smoothstep(0.38, 0.45, vUv.y + sin(vUv.x * 9.0 + uTime) * 0.02));
  col = mix(col, vec3(0.75, 1.0, 0.85), swirl * 0.35);
  gl_FragColor = vec4(col, 0.85 - smoothstep(0.42, 0.5, r) * 0.2);
}`,
    });
    this.build();
    ctx.scene.add(this.group);
    this.group.visible = false;
  }

  private build(): void {
    const stone = new THREE.MeshLambertMaterial({ color: 0x8d8478 });
    const moss = new THREE.MeshLambertMaterial({ color: 0x4f7a3a });
    const add = (w: number, h: number, d: number, x: number, y: number, m: THREE.Material) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, 0);
      this.group.add(b);
    };
    add(1, 5, 1, -2, 2.5, stone);
    add(1, 5, 1, 2, 2.5, stone);
    add(5.4, 1, 1.2, 0, 5.3, stone);
    add(5.6, 0.25, 1.3, 0, 5.9, moss);
    add(1.2, 0.3, 1.2, -2, 0.15, moss);
    add(1.2, 0.3, 1.2, 2, 0.15, moss);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(3, 4.8), this.surface);
    plane.position.y = 2.45;
    this.group.add(plane);
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 64;
    const g = canvas.getContext('2d')!;
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(0, 0, 320, 64);
    g.fillStyle = '#fff';
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🌲 Expedición', 160, 34);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthWrite: false }));
    label.scale.set(5, 1, 1);
    label.position.y = 7;
    this.group.add(label);
  }

  // Busca un sitio llano y seco cerca del centro (al empezar cada partida).
  place(): void {
    this.placed = true;
    this.spot = this.findSite();
    this.group.visible = !!this.spot;
    if (!this.spot) return;
    this.group.position.copy(this.spot);
    const cx = SIZE_X / 2, cz = SIZE_Z / 2;
    this.group.rotation.y = Math.atan2(cx - this.spot.x, cz - this.spot.z);
  }

  get position(): THREE.Vector3 | null {
    return this.spot;
  }

  update(dt: number, enabled: boolean): void {
    this.time += dt;
    this.surface.uniforms.uTime.value = this.time;
    // Si al empezar aún no estaban cargadas las zonas, se vuelve a buscar sitio.
    if (!this.spot && this.placed && (this.retry -= dt) <= 0) {
      this.retry = 3;
      this.place();
    }
    const s = this.spot;
    if (s && (this.recheck -= dt) <= 0) {
      // Por si alguien construye debajo o encima.
      this.recheck = 2;
      s.y = this.ctx.world.surfaceHeight(Math.floor(s.x), Math.floor(s.z));
      this.group.position.y = s.y;
    }
    const p = this.ctx.player.pos;
    const near = !!s && enabled && (p.x - s.x) ** 2 + (p.z - s.z) ** 2 < NEAR * NEAR && Math.abs(p.y - s.y) < 3;
    if (near !== this.near) {
      this.near = near;
      this.button.hidden = !near;
    }
  }

  private findSite(): THREE.Vector3 | null {
    const { world } = this.ctx;
    const cx = Math.floor(SIZE_X / 2), cz = Math.floor(SIZE_Z / 2);
    const bad = new Set<Block>([Block.Water, Block.Leaves, Block.Wood, Block.Planks, Block.DungeonBrick, Block.Gold]);
    const village = this.ctx.places.get('village');
    // Si no hay ningún sitio llano del todo, vale el menos desigual (las patas del arco tapan el desnivel).
    let best: THREE.Vector3 | null = null, bestSpread = 3;
    for (let r = 20; r <= 70; r += 3) {
      for (let a = 0; a < 16; a++) {
        const ang = ((a + 0.5) / 16) * Math.PI * 2;
        const x = Math.round(cx + Math.cos(ang) * r), z = Math.round(cz + Math.sin(ang) * r);
        if (village && Math.hypot(village.x - x, village.z - z) < 26) continue;
        let min = HEIGHT, max = 0, ok = true;
        for (let dx = -4; dx <= 4 && ok; dx++) {
          for (let dz = -4; dz <= 4; dz++) {
            const h = world.surfaceHeight(x + dx, z + dz);
            const top = world.get(x + dx, h - 1, z + dz);
            if (h <= WATER_LEVEL || h >= HEIGHT || bad.has(top)) { ok = false; break; }
            min = Math.min(min, h);
            max = Math.max(max, h);
          }
        }
        if (!ok) continue;
        if (max - min === 0) return new THREE.Vector3(x + 0.5, max, z + 0.5);
        if (max - min < bestSpread) { bestSpread = max - min; best = new THREE.Vector3(x + 0.5, max, z + 0.5); }
      }
    }
    return best;
  }
}
