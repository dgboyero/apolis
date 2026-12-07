import * as THREE from 'three';
import { Dim } from '../world/gen/ChunkGen';

// Cielo en degradado con disco solar o lunar y partículas por dimensión en un único Points.
const PARTICLE_COUNT = 200;

interface DimPreset {
  top: THREE.Color;
  horizon: THREE.Color;
  orbColor: THREE.Color;
  orbDir: THREE.Vector3;
  orbSize: number;
  fogColor: THREE.Color;
  fogNear: number;
  fogFar: number;
  particleColor: THREE.Color;
  particleOpacity: number;
  particleDir: number;
  particles: boolean;
  showClouds: boolean;
  lowClouds: boolean;
}

// Las zonas de región (Mi barrio) usan el cielo del mundo principal.
const PRESETS: Record<Exclude<Dim, Dim.Home | Dim.Park>, DimPreset> = {
  [Dim.Main]: {
    top: new THREE.Color(0x3b8eea),
    horizon: new THREE.Color(0xa9e0ff),
    orbColor: new THREE.Color(0xfff5c0),
    orbDir: new THREE.Vector3(0.45, 0.72, 0.35).normalize(),
    orbSize: 0.085,
    fogColor: new THREE.Color(0x8ed4f2),
    fogNear: 48,
    fogFar: 105,
    particleColor: new THREE.Color(0xffffff),
    particleOpacity: 0,
    particleDir: -1,
    particles: false,
    showClouds: true,
    lowClouds: false,
  },
  [Dim.Fire]: {
    top: new THREE.Color(0x4b0d0d),
    horizon: new THREE.Color(0xe85d1a),
    orbColor: new THREE.Color(0xffaa33),
    orbDir: new THREE.Vector3(0.3, 0.42, -0.5).normalize(),
    orbSize: 0.11,
    fogColor: new THREE.Color(0x8c2a12),
    fogNear: 28,
    fogFar: 78,
    particleColor: new THREE.Color(0xffb84d),
    particleOpacity: 0.85,
    particleDir: 1,
    particles: true,
    showClouds: false,
    lowClouds: false,
  },
  [Dim.Ice]: {
    top: new THREE.Color(0x7cb6e6),
    horizon: new THREE.Color(0xdcf2ff),
    orbColor: new THREE.Color(0xffffff),
    orbDir: new THREE.Vector3(-0.35, 0.65, 0.4).normalize(),
    orbSize: 0.08,
    fogColor: new THREE.Color(0xc5e6fa),
    fogNear: 34,
    fogFar: 88,
    particleColor: new THREE.Color(0xffffff),
    particleOpacity: 0.9,
    particleDir: -1,
    particles: true,
    showClouds: true,
    lowClouds: false,
  },
  [Dim.Sky]: {
    top: new THREE.Color(0x1668d8),
    horizon: new THREE.Color(0x88d4ff),
    orbColor: new THREE.Color(0xfff7b2),
    orbDir: new THREE.Vector3(0.25, 0.82, 0.3).normalize(),
    orbSize: 0.095,
    fogColor: new THREE.Color(0x80ccff),
    fogNear: 52,
    fogFar: 118,
    particleColor: new THREE.Color(0xffffff),
    particleOpacity: 0,
    particleDir: -1,
    particles: false,
    showClouds: true,
    lowClouds: true,
  },
  [Dim.Sweet]: {
    top: new THREE.Color(0xf78fb3),
    horizon: new THREE.Color(0xb8f5e0),
    orbColor: new THREE.Color(0xfff3d6),
    orbDir: new THREE.Vector3(0.4, 0.7, 0.4).normalize(),
    orbSize: 0.09,
    fogColor: new THREE.Color(0xe6d8ee),
    fogNear: 40,
    fogFar: 96,
    particleColor: new THREE.Color(0xfff6fb),
    particleOpacity: 0.88,
    particleDir: -1,
    particles: true,
    showClouds: true,
    lowClouds: false,
  },
  [Dim.Shadow]: {
    top: new THREE.Color(0x1e1136),
    horizon: new THREE.Color(0x1c3d32),
    orbColor: new THREE.Color(0xdff5ff),
    orbDir: new THREE.Vector3(-0.25, 0.55, -0.55).normalize(),
    orbSize: 0.16,
    fogColor: new THREE.Color(0x1d2d30),
    fogNear: 18,
    fogFar: 58,
    particleColor: new THREE.Color(0x7ef2a6),
    particleOpacity: 0.65,
    particleDir: 0.25,
    particles: true,
    showClouds: false,
    lowClouds: false,
  },
};

const NIGHT_TOP = new THREE.Color(0x0d1630);
const NIGHT_HORIZON = new THREE.Color(0x1f3056);
const DUSK_TOP = new THREE.Color(0x4b4c8a);
const DUSK_HORIZON = new THREE.Color(0xf08c54);
const MOON_COLOR = new THREE.Color(0xcce2ff);

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uOrbColor;
uniform vec3 uOrbDir;
uniform float uOrbSize;
varying vec3 vDir;
void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y * 1.15 + 0.15, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.72));
  float d = dot(dir, normalize(uOrbDir));
  float glow = smoothstep(1.0 - uOrbSize * 2.4, 1.0 - uOrbSize * 0.25, d);
  float disc = smoothstep(1.0 - uOrbSize * 0.45, 1.0 - uOrbSize * 0.12, d);
  col = mix(col, uOrbColor, clamp(glow * 0.45 + disc * 0.85, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}
`;

const PARTICLE_VERT = `
attribute vec3 aSeed;
uniform float uTime;
uniform float uDir;
void main() {
  vec3 p = position;
  float span = 32.0;
  float speed = (1.6 + aSeed.y * 2.2) * uDir;
  p.y = mod(p.y + uTime * speed + 10.0, span) - 10.0;
  p.x += sin(uTime * 1.1 + aSeed.x) * 1.4;
  p.z += cos(uTime * 0.9 + aSeed.x) * 1.4;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = clamp(aSeed.z * (160.0 / max(1.0, -mv.z)), 2.0, 11.0);
  gl_Position = projectionMatrix * mv;
}
`;

const PARTICLE_FRAG = `
uniform vec3 uColor;
uniform float uOpacity;
void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  if (dot(c, c) > 0.25) discard;
  gl_FragColor = vec4(uColor, uOpacity);
}
`;

const LOW_CLOUD_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const LOW_CLOUD_FRAG = `
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float edge = 1.0 - smoothstep(0.45, 1.0, length(p));
  float w = sin((vUv.x + uTime * 0.012) * 28.0) * cos((vUv.y - uTime * 0.008) * 24.0);
  float puff = smoothstep(-0.15, 0.55, w);
  float alpha = edge * (0.38 + puff * 0.42);
  if (alpha < 0.04) discard;
  gl_FragColor = vec4(0.95, 0.98, 1.0, alpha);
}
`;

export class SkyEnv {
  readonly group = new THREE.Group();
  private readonly dome: THREE.Mesh;
  private readonly domeMat: THREE.ShaderMaterial;
  private readonly particles: THREE.Points;
  private readonly particleMat: THREE.ShaderMaterial;
  private readonly lowClouds: THREE.Mesh;
  private readonly lowCloudMat: THREE.ShaderMaterial;
  private readonly tmpTop = new THREE.Color();
  private readonly tmpHorizon = new THREE.Color();
  private readonly tmpOrb = new THREE.Color();
  private lowQuality = false;
  private activeDim: Dim = Dim.Main;
  private _showClouds = true;

  constructor(private scene: THREE.Scene, private fog?: THREE.Fog) {
    // Radio 45 y sin test de profundidad para que nunca lo recorte camera.far en calidad baja.
    const domeGeo = new THREE.SphereGeometry(45, 20, 12);
    this.domeMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        uTop: { value: PRESETS[Dim.Main].top.clone() },
        uHorizon: { value: PRESETS[Dim.Main].horizon.clone() },
        uOrbColor: { value: PRESETS[Dim.Main].orbColor.clone() },
        uOrbDir: { value: PRESETS[Dim.Main].orbDir.clone() },
        uOrbSize: { value: PRESETS[Dim.Main].orbSize },
      },
    });
    this.dome = new THREE.Mesh(domeGeo, this.domeMat);
    this.dome.renderOrder = -1000;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);

    // Un único Points de 200 partículas animadas en el shader para ceniza, copos o esporas.
    const pGeo = new THREE.BufferGeometry();
    const pos = new Float32Array(PARTICLE_COUNT * 3);
    const seed = new Float32Array(PARTICLE_COUNT * 3);
    let s = 4201;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      pos[i * 3] = (rand() - 0.5) * 52;
      pos[i * 3 + 1] = rand() * 32 - 10;
      pos[i * 3 + 2] = (rand() - 0.5) * 52;
      seed[i * 3] = rand() * Math.PI * 2;
      seed[i * 3 + 1] = rand();
      seed[i * 3 + 2] = 0.65 + rand() * 0.85;
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    pGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    this.particleMat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uDir: { value: -1 },
        uColor: { value: new THREE.Color(0xffffff) },
        uOpacity: { value: 0.85 },
      },
    });
    this.particles = new THREE.Points(pGeo, this.particleMat);
    this.particles.frustumCulled = false;
    this.particles.visible = false;
    this.group.add(this.particles);

    // Capa de nubes bajas bajo las Islas del Cielo con una sola llamada de dibujo.
    const cloudGeo = new THREE.PlaneGeometry(180, 180);
    cloudGeo.rotateX(-Math.PI / 2);
    this.lowCloudMat = new THREE.ShaderMaterial({
      vertexShader: LOW_CLOUD_VERT,
      fragmentShader: LOW_CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 } },
    });
    this.lowClouds = new THREE.Mesh(cloudGeo, this.lowCloudMat);
    this.lowClouds.position.y = -18;
    this.lowClouds.visible = false;
    this.lowClouds.frustumCulled = false;
    this.group.add(this.lowClouds);

    this.apply(Dim.Main, 1);
  }

  get showClouds(): boolean {
    return this._showClouds;
  }

  // Aplica colores, sol o luna, niebla y partículas según dimensión y momento del día (0 noche, 1 día).
  apply(dim: Dim, dayFactor: number): void {
    this.activeDim = dim;
    const p = (PRESETS as Partial<Record<Dim, DimPreset>>)[dim] ?? PRESETS[Dim.Main];
    const df = Math.max(0, Math.min(1, dayFactor));

    if (dim === Dim.Main) {
      // Amanecer y atardecer cálidos alrededor de dayFactor = 0.45.
      const dusk = Math.max(0, 1 - Math.abs(df - 0.42) * 3.2);
      this.tmpTop.lerpColors(NIGHT_TOP, p.top, df).lerp(DUSK_TOP, dusk * 0.55);
      this.tmpHorizon.lerpColors(NIGHT_HORIZON, p.horizon, df).lerp(DUSK_HORIZON, dusk * 0.78);
      this.tmpOrb.lerpColors(MOON_COLOR, p.orbColor, df);
      const elev = 0.18 + df * 0.65;
      (this.domeMat.uniforms.uOrbDir.value as THREE.Vector3).set(0.45, elev, 0.35).normalize();
      this.domeMat.uniforms.uOrbSize.value = df < 0.25 ? 0.11 : p.orbSize;
    } else {
      this.tmpTop.copy(p.top);
      this.tmpHorizon.copy(p.horizon);
      this.tmpOrb.copy(p.orbColor);
      (this.domeMat.uniforms.uOrbDir.value as THREE.Vector3).copy(p.orbDir);
      this.domeMat.uniforms.uOrbSize.value = p.orbSize;
    }

    (this.domeMat.uniforms.uTop.value as THREE.Color).copy(this.tmpTop);
    (this.domeMat.uniforms.uHorizon.value as THREE.Color).copy(this.tmpHorizon);
    (this.domeMat.uniforms.uOrbColor.value as THREE.Color).copy(this.tmpOrb);

    const activeFog = this.fog ?? (this.scene.fog instanceof THREE.Fog ? this.scene.fog : null);
    if (activeFog) {
      activeFog.color.copy(dim === Dim.Main ? this.tmpHorizon : p.fogColor);
      activeFog.near = p.fogNear;
      activeFog.far = p.fogFar;
    }

    this._showClouds = p.showClouds;
    this.lowClouds.visible = p.lowClouds;
    this.particles.visible = p.particles && !this.lowQuality;
    (this.particleMat.uniforms.uColor.value as THREE.Color).copy(p.particleColor);
    this.particleMat.uniforms.uOpacity.value = p.particleOpacity;
    this.particleMat.uniforms.uDir.value = p.particleDir;
  }

  // Mantiene el cielo y las partículas centrados en el jugador y avanza el tiempo del shader.
  update(dt: number, focus: THREE.Vector3): void {
    this.group.position.copy(focus);
    if (this.lowClouds.visible) {
      this.lowClouds.position.y = -focus.y - 6;
      this.lowCloudMat.uniforms.uTime.value += dt;
    }
    if (this.particles.visible) {
      this.particleMat.uniforms.uTime.value += dt;
    }
  }

  // En móviles de gama baja quita las partículas para proteger los FPS.
  setQuality(low: boolean): void {
    this.lowQuality = low;
    const p = (PRESETS as Partial<Record<Dim, DimPreset>>)[this.activeDim] ?? PRESETS[Dim.Main];
    this.particles.visible = p.particles && !low;
  }

  dispose(): void {
    this.dome.geometry.dispose();
    this.domeMat.dispose();
    this.particles.geometry.dispose();
    this.particleMat.dispose();
    this.lowClouds.geometry.dispose();
    this.lowCloudMat.dispose();
  }
}
