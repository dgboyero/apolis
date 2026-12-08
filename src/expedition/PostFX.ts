import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export type FxQuality = 'high' | 'medium' | 'low';

class ScaledBloomPass extends UnrealBloomPass {
  constructor(private readonly inputScale: number) {
    super(new THREE.Vector2(2, 2), 0.3, 0.4, 0.9);
  }

  override setSize(width: number, height: number): void {
    // El primer nivel del pase divide estas dimensiones por dos
    super.setSize(
      Math.max(2, Math.round(width * this.inputScale)),
      Math.max(2, Math.round(height * this.inputScale)),
    );
  }

  override dispose(): void {
    // Esta versión del pase deja este material sin liberar
    const pass = this as UnrealBloomPass & { materialHighPassFilter: THREE.ShaderMaterial };
    pass.materialHighPassFilter.dispose();
    super.dispose();
  }
}

export class PostFX {
  private composer: EffectComposer | null = null;
  private readonly clearColor = new THREE.Color();
  private width: number;
  private height: number;
  private quality: FxQuality = 'low';

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    quality: FxQuality,
  ) {
    const size = renderer.getSize(new THREE.Vector2());
    this.width = Math.max(1, size.x);
    this.height = Math.max(1, size.y);
    this.setQuality(quality);
  }

  render(): void {
    const renderer = this.renderer;
    const composer = this.composer;
    if (!composer) {
      renderer.render(this.scene, this.camera);
      return;
    }

    const autoClear = renderer.autoClear;
    const toneMapping = renderer.toneMapping;
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const mip = renderer.getActiveMipmapLevel();
    renderer.getClearColor(this.clearColor);
    const clearAlpha = renderer.getClearAlpha();

    try {
      composer.render();
    } finally {
      renderer.autoClear = autoClear;
      renderer.toneMapping = toneMapping;
      renderer.setClearColor(this.clearColor, clearAlpha);
      renderer.setRenderTarget(target, face, mip);
    }
  }

  setSize(w: number, h: number): void {
    this.width = Math.max(1, Math.floor(w));
    this.height = Math.max(1, Math.floor(h));
    const composer = this.composer;
    if (composer) {
      composer.setSize(this.width, this.height);
      composer.setPixelRatio(this.renderer.getPixelRatio());
    }
  }

  setQuality(q: FxQuality): void {
    if (q === this.quality) return;
    this.releaseComposer();
    this.quality = q;
    if (q === 'low') return;

    const renderer = this.renderer;
    const samples = q === 'high' && renderer.capabilities.isWebGL2 ? 4 : 0;
    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples,
      stencilBuffer: false,
    });
    const composer = new EffectComposer(renderer, target);
    composer.setSize(this.width, this.height);
    composer.addPass(new RenderPass(this.scene, this.camera));
    composer.addPass(new ScaledBloomPass(q === 'high' ? 1 : 0.5));
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  dispose(): void {
    this.releaseComposer();
    this.quality = 'low';
    this.renderer.setRenderTarget(null);
  }

  private releaseComposer(): void {
    const composer = this.composer;
    if (!composer) return;
    for (const pass of composer.passes) pass.dispose();
    composer.dispose();
    this.composer = null;
  }
}
