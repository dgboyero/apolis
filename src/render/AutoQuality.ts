import * as THREE from 'three';

// Calidad automática: si los fps medios bajan de 40 durante 3 s seguidos, baja un escalón
// (menos resolución interna y niebla más cercana). Nunca sube sola para no oscilar.
const LOW_FPS = 40;
const LOW_SECONDS = 3;
const WARMUP = 5; // segundos iniciales sin medir (carga del mundo)
const MIN_RATIO = 0.75;
const MIN_FOG_FAR = 55;

export class AutoQuality {
  level = 0;
  private elapsed = 0;
  private lowTime = 0;
  private avgFps = 60;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
  ) {}

  get fps(): number {
    return this.avgFps;
  }

  // dt en segundos del frame (puede venir recortado, p. ej. a 0.05).
  update(dt: number): void {
    if (dt <= 0) return;
    this.elapsed += dt;
    if (this.elapsed < WARMUP) return;
    // Media móvil exponencial de unos 0,5 s.
    const a = Math.min(1, dt * 2);
    this.avgFps += (1 / dt - this.avgFps) * a;
    if (this.avgFps < LOW_FPS) {
      this.lowTime += dt;
      if (this.lowTime >= LOW_SECONDS) {
        this.lowTime = 0;
        this.stepDown();
      }
    } else this.lowTime = 0;
  }

  private stepDown(): void {
    let changed = false;
    const ratio = this.renderer.getPixelRatio();
    if (ratio > MIN_RATIO) {
      this.renderer.setPixelRatio(Math.max(MIN_RATIO, ratio - 0.25));
      changed = true;
    }
    const fog = this.scene.fog;
    if (fog instanceof THREE.Fog && fog.far > MIN_FOG_FAR) {
      fog.far = Math.max(MIN_FOG_FAR, fog.far * 0.85);
      fog.near = Math.min(fog.near, fog.far * 0.5);
      // Lo que queda tras la niebla no se dibuja.
      this.camera.far = fog.far + 15;
      this.camera.updateProjectionMatrix();
      changed = true;
    }
    if (changed) this.level++;
  }
}
