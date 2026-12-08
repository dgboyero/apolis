import * as THREE from 'three';

export interface SeaOptions {
  size: number;
  center: THREE.Vector2;
  level: number;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  deep: THREE.Color;
  shallow: THREE.Color;
  reflection: boolean;
  reflectionScale: number;
  depthMap?: THREE.Texture;
  bounds?: THREE.Vector4;
  segments?: number;
}

const seaVertex = /* glsl */ `
#include <fog_pars_vertex>

uniform float uTime;
varying vec3 vWorldPosition;
varying vec3 vWaveNormal;
varying vec2 vRestXZ;

void wave(
  vec2 direction, float amplitude, float k, float speed, vec2 xz,
  inout vec3 point, inout vec3 dx, inout vec3 dz
) {
  float phase = k * dot(direction, xz) - speed * uTime;
  float s = sin(phase);
  float c = cos(phase);
  float horizontal = 0.58 * amplitude;
  point += vec3(horizontal * direction.x * c, amplitude * s,
                horizontal * direction.y * c);
  vec3 derivative = k * vec3(-horizontal * direction.x * s,
                             amplitude * c, -horizontal * direction.y * s);
  dx += direction.x * derivative;
  dz += direction.y * derivative;
}

void main() {
  vec3 point = (modelMatrix * vec4(position, 1.0)).xyz;
  vec2 xz = point.xz;
  vec3 dx = vec3(1.0, 0.0, 0.0);
  vec3 dz = vec3(0.0, 0.0, 1.0);
  wave(vec2(0.8, 0.6), 0.100, 0.35, 1.85, xz, point, dx, dz);
  wave(vec2(-0.6, 0.8), 0.075, 0.58, 2.38, xz, point, dx, dz);
  wave(vec2(0.28, -0.96), 0.045, 0.82, 2.84, xz, point, dx, dz);
  wave(vec2(-1.0, 0.0), 0.030, 1.06, 3.22, xz, point, dx, dz);

  vRestXZ = xz;
  vWorldPosition = point;
  vWaveNormal = normalize(cross(dz, dx));
  vec4 mvPosition = viewMatrix * vec4(point, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const seaFragment = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform sampler2D uDepthMap;
uniform vec4 uBounds;
uniform bool uHasDepth;
uniform sampler2D uReflection;
uniform bool uHasReflection;
uniform mat4 uReflectionViewProjection;

#ifdef ENVMAP_TYPE_CUBE_UV
  uniform sampler2D envMap;
  uniform vec3 uCubeUVLayout;
  uniform mat3 uEnvRotation;
  uniform float uEnvIntensity;
  #define CUBEUV_TEXEL_WIDTH uCubeUVLayout.x
  #define CUBEUV_TEXEL_HEIGHT uCubeUVLayout.y
  #define CUBEUV_MAX_MIP uCubeUVLayout.z
#endif
#include <cube_uv_reflection_fragment>

varying vec3 vWorldPosition;
varying vec3 vWaveNormal;
varying vec2 vRestXZ;

void main() {
  float distanceToEye = length(cameraPosition - vWorldPosition);
  float detail = 1.0 - smoothstep(25.0, 110.0, distanceToEye);
  vec2 ripple = vec2(
    sin(dot(vRestXZ, vec2(3.2, 1.7)) - 2.1 * uTime)
      + 0.45 * sin(dot(vRestXZ, vec2(-6.3, 3.4)) + 3.1 * uTime),
    sin(dot(vRestXZ, vec2(-2.2, 3.7)) - 2.7 * uTime)
      + 0.45 * sin(dot(vRestXZ, vec2(3.7, 7.1)) - 3.9 * uTime)
  );
  vec3 normal = normalize(vWaveNormal + 0.065 * detail * vec3(ripple.x, 0.0, ripple.y));
  vec3 viewDir = normalize(cameraPosition - vWorldPosition);
  float facing = clamp(dot(normal, viewDir), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);

  float depth = 1.0;
  if (uHasDepth) {
    vec2 uvDepth = (vRestXZ - uBounds.xy) / (uBounds.zw - uBounds.xy);
    if (all(greaterThanEqual(uvDepth, vec2(0.0))) &&
        all(lessThanEqual(uvDepth, vec2(1.0)))) {
      depth = texture2D(uDepthMap, uvDepth).r;
    }
  }

  vec3 reflected = vec3(0.36, 0.53, 0.68);
  #ifdef ENVMAP_TYPE_CUBE_UV
    vec3 reflectedDir = reflect(-viewDir, normal);
    reflected = uEnvIntensity * textureCubeUV(envMap, uEnvRotation * reflectedDir, 0.20).rgb;
  #endif

  if (uHasReflection) {
    vec4 projected = uReflectionViewProjection * vec4(vWorldPosition, 1.0);
    if (projected.w > 0.0) {
      vec2 uvReflection = 0.5 + 0.5 * projected.xy / projected.w;
      vec2 viewSlope = (viewMatrix * vec4(normal.x, 0.0, normal.z, 0.0)).xy;
      uvReflection += 0.045 * viewSlope;
      vec2 edge = min(uvReflection, 1.0 - uvReflection);
      float weight = smoothstep(0.0, 0.035, min(edge.x, edge.y));
      if (weight > 0.0) {
        reflected = mix(reflected, texture2D(uReflection, uvReflection).rgb, weight);
      }
    }
  }

  vec3 halfVector = normalize(viewDir + uSunDir);
  float gloss = pow(max(dot(normal, halfVector), 0.0), 96.0);
  float sun = 2.6 * gloss * max(dot(normal, uSunDir), 0.0);
  vec3 water = mix(uShallow, uDeep, smoothstep(0.0, 0.65, depth));
  vec3 color = mix(water, reflected, fresnel) + uSunColor * sun;

  float wash = 0.5 + 0.5 * sin(0.95 * vRestXZ.x + 0.72 * vRestXZ.y
                              - 1.9 * uTime + 1.2 * ripple.x);
  float foam = (1.0 - smoothstep(0.022, 0.08, depth)) * (0.25 + 0.48 * wash);
  color = mix(color, vec3(0.86, 0.92, 0.91), foam);
  float alpha = mix(0.83, 1.0, smoothstep(0.0, 0.22, depth));
  gl_FragColor = vec4(color, alpha);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const flowVertex = /* glsl */ `
#include <fog_pars_vertex>

varying vec2 vFlowUv;
varying vec3 vViewPosition;
varying vec3 vViewNormal;

void main() {
  vFlowUv = uv;
  vViewNormal = normalize(normalMatrix * normal);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vViewPosition = mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const flowFragment = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform float uTime;
uniform float uFlowSpeed;
uniform float uFoam;
uniform vec3 uColor;
uniform vec3 skyColor;

varying vec2 vFlowUv;
varying vec3 vViewPosition;
varying vec3 vViewNormal;

void main() {
  vec2 flow = vFlowUv - vec2(0.0, uTime * uFlowSpeed);
  float bands = sin(98.0 * flow.x + 8.0 * flow.y + 0.8 * sin(29.0 * flow.x));
  float breaks = sin(182.0 * flow.x - 19.0 * flow.y);
  float stripes = mix(bands, breaks, 0.28);
  float height = mix(0.018, 0.035, uFoam) * stripes;
  vec3 normal = normalize(vViewNormal) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 dpdx = dFdx(vViewPosition);
  vec3 dpdy = dFdy(vViewPosition);
  vec3 acrossX = cross(dpdy, normal);
  vec3 acrossY = cross(normal, dpdx);
  float determinant = dot(dpdx, acrossX);
  vec3 gradient = (dFdx(height) * acrossX + dFdy(height) * acrossY)
                  * sign(determinant) / max(abs(determinant), 0.000001);
  normal = normalize(normal - gradient);

  float facing = clamp(dot(normal, normalize(-vViewPosition)), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  float streak = smoothstep(0.12, 0.85, stripes);
  float foam = mix(0.15 * streak, 0.76 + 0.24 * streak, uFoam);
  vec3 color = mix(uColor, skyColor, 0.75 * fresnel);
  color = mix(color, vec3(0.90, 0.96, 1.0), foam);
  float alpha = mix(0.67 + 0.19 * fresnel, 0.93 + 0.06 * streak, uFoam);
  gl_FragColor = vec4(color, alpha);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Sea {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  private readonly reflectionCamera = new THREE.PerspectiveCamera();
  private readonly reflectionViewProjection = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private readonly lookAt = new THREE.Vector3();
  private readonly clipPlane = new THREE.Plane();
  private readonly clip = new THREE.Vector4();
  private readonly corner = new THREE.Vector4();
  private readonly environmentEuler = new THREE.Euler();
  private readonly environmentMatrix = new THREE.Matrix4();
  private readonly environmentRotation = new THREE.Matrix3();
  private readonly environmentLayout = new THREE.Vector3();
  private readonly level: number;
  private readonly reflectionScale: number;
  private reflectionTarget: THREE.WebGLRenderTarget | null = null;
  private reflectionWidth = 1;
  private reflectionHeight = 1;

  constructor(opts: SeaOptions) {
    this.level = opts.level;
    this.reflectionScale = THREE.MathUtils.clamp(opts.reflectionScale, 0.25, 0.5);

    const bounds = opts.bounds?.clone() ?? new THREE.Vector4(
      opts.center.x - opts.size / 2,
      opts.center.y - opts.size / 2,
      opts.center.x + opts.size / 2,
      opts.center.y + opts.size / 2,
    );
    const geometry = new THREE.PlaneGeometry(
      opts.size, opts.size, opts.segments ?? 96, opts.segments ?? 96,
    );
    geometry.rotateX(-Math.PI / 2);
    geometry.computeBoundingSphere();
    if (geometry.boundingSphere) geometry.boundingSphere.radius += 0.25;

    const material = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uTime: { value: 0 },
        uSunDir: { value: opts.sunDir.clone().normalize() },
        uSunColor: { value: opts.sunColor.clone() },
        uDeep: { value: opts.deep.clone() },
        uShallow: { value: opts.shallow.clone() },
        uDepthMap: { value: opts.depthMap ?? null },
        uBounds: { value: bounds },
        uHasDepth: { value: !!opts.depthMap && bounds.z > bounds.x && bounds.w > bounds.y },
        uReflection: { value: null },
        uHasReflection: { value: false },
        uReflectionViewProjection: { value: this.reflectionViewProjection },
        envMap: { value: null },
        uCubeUVLayout: { value: this.environmentLayout },
        uEnvRotation: { value: this.environmentRotation },
        uEnvIntensity: { value: 1 },
      },
      vertexShader: seaVertex,
      fragmentShader: seaFragment,
      fog: true,
      transparent: true,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.position.set(opts.center.x, opts.level, opts.center.y);
    this.setReflection(opts.reflection);
  }

  update(
    time: number,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
  ): void {
    const material = this.mesh.material;
    const uniforms = material.uniforms;
    uniforms.uTime.value = time;
    uniforms.uHasReflection.value = false;

    const environment = scene.environment;
    const imageHeight = environment?.image?.height ?? 0;
    const hasEnvironment = environment?.mapping === THREE.CubeUVReflectionMapping
      && imageHeight >= 64;
    if (hasEnvironment !== ('ENVMAP_TYPE_CUBE_UV' in material.defines)) {
      if (hasEnvironment) material.defines.ENVMAP_TYPE_CUBE_UV = 1;
      else delete material.defines.ENVMAP_TYPE_CUBE_UV;
      material.needsUpdate = true;
    }
    uniforms.envMap.value = hasEnvironment ? environment : null;
    if (hasEnvironment) {
      const maxMip = Math.log2(imageHeight / 4);
      this.environmentLayout.set(
        1 / (3 * Math.max(2 ** maxMip, 7 * 16)), 1 / imageHeight, maxMip,
      );
      this.environmentEuler.copy(scene.environmentRotation);
      this.environmentEuler.x *= -1;
      this.environmentEuler.y *= -1;
      this.environmentEuler.z *= -1;
      this.environmentMatrix.makeRotationFromEuler(this.environmentEuler);
      this.environmentRotation.setFromMatrix4(this.environmentMatrix);
      uniforms.uEnvIntensity.value = scene.environmentIntensity;
    }

    const target = this.reflectionTarget;
    if (!target || !this.mesh.visible) return;

    camera.updateWorldMatrix(true, false);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    if (this.eye.y <= this.level + 0.02) return;

    const mirror = this.reflectionCamera;
    mirror.position.set(this.eye.x, 2 * this.level - this.eye.y, this.eye.z);
    this.lookAt.setFromMatrixColumn(camera.matrixWorld, 2).negate().normalize();
    this.lookAt.y *= -1;
    this.lookAt.add(mirror.position);
    mirror.up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    mirror.up.y *= -1;
    mirror.lookAt(this.lookAt);
    mirror.updateMatrixWorld(true);
    mirror.layers.mask = camera.layers.mask;
    mirror.near = camera.near;
    mirror.far = camera.far;
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);

    // Inserta el plano de agua como plano cercano oblicuo
    this.clipPlane.normal.set(0, 1, 0);
    this.clipPlane.constant = -this.level + 0.02;
    this.clipPlane.applyMatrix4(mirror.matrixWorldInverse);
    const normal = this.clipPlane.normal;
    this.clip.set(normal.x, normal.y, normal.z, this.clipPlane.constant);
    this.corner.set(normal.x < 0 ? -1 : 1, normal.y < 0 ? -1 : 1, 1, 1)
      .applyMatrix4(mirror.projectionMatrixInverse);
    const denominator = this.clip.dot(this.corner);
    if (denominator <= 0.000001) return;
    this.clip.multiplyScalar(2 / denominator);
    const projection = mirror.projectionMatrix.elements;
    projection[2] = this.clip.x - projection[3];
    projection[6] = this.clip.y - projection[7];
    projection[10] = this.clip.z - projection[11];
    projection[14] = this.clip.w - projection[15];
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
    this.reflectionViewProjection.multiplyMatrices(
      mirror.projectionMatrix, mirror.matrixWorldInverse,
    );

    const previousTarget = renderer.getRenderTarget();
    const previousFace = renderer.getActiveCubeFace();
    const previousMip = renderer.getActiveMipmapLevel();
    const previousXR = renderer.xr.enabled;
    const previousShadowUpdate = renderer.shadowMap.autoUpdate;
    const previousShadowRequest = renderer.shadowMap.needsUpdate;
    const previousVisible = this.mesh.visible;

    this.mesh.visible = false;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;
    try {
      renderer.setRenderTarget(target);
      if (!renderer.autoClear || !renderer.autoClearColor || !renderer.autoClearDepth) {
        renderer.state.buffers.depth.setMask(true);
        renderer.clear(true, true, false);
      }
      renderer.render(scene, mirror);
      uniforms.uHasReflection.value = true;
    } finally {
      this.mesh.visible = previousVisible;
      renderer.xr.enabled = previousXR;
      renderer.shadowMap.autoUpdate = previousShadowUpdate;
      renderer.shadowMap.needsUpdate = previousShadowRequest;
      renderer.setRenderTarget(previousTarget, previousFace, previousMip);
    }
  }

  setReflection(on: boolean): void {
    const uniforms = this.mesh.material.uniforms;
    if (on && !this.reflectionTarget) {
      this.reflectionTarget = new THREE.WebGLRenderTarget(
        this.reflectionWidth,
        this.reflectionHeight,
        { type: THREE.HalfFloatType, stencilBuffer: false },
      );
      uniforms.uReflection.value = this.reflectionTarget.texture;
    } else if (!on && this.reflectionTarget) {
      uniforms.uHasReflection.value = false;
      uniforms.uReflection.value = null;
      this.reflectionTarget.dispose();
      this.reflectionTarget = null;
    }
  }

  setSize(w: number, h: number): void {
    this.reflectionWidth = Math.max(1, Math.round(w * this.reflectionScale));
    this.reflectionHeight = Math.max(1, Math.round(h * this.reflectionScale));
    this.reflectionTarget?.setSize(this.reflectionWidth, this.reflectionHeight);
  }

  dispose(): void {
    this.setReflection(false);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export interface RiverOptions {
  flowSpeed: number;
  color: THREE.Color;
}

export class FlowWater {
  readonly material: THREE.ShaderMaterial;

  constructor(opts: RiverOptions & { foam: number }) {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uTime: { value: 0 },
        uFlowSpeed: { value: opts.flowSpeed },
        uFoam: { value: THREE.MathUtils.clamp(opts.foam, 0, 1) },
        uColor: { value: opts.color.clone() },
        skyColor: { value: new THREE.Color(0.38, 0.56, 0.74) },
      },
      vertexShader: flowVertex,
      fragmentShader: flowFragment,
      fog: true,
      transparent: true,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
    });
  }

  update(time: number): void {
    this.material.uniforms.uTime.value = time;
  }

  dispose(): void {
    this.material.dispose();
  }
}
