import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { debugHook } from '../game/debugHook';
import { ANIMALS, animalCenter, buildAnimals, type Animal } from './Animals';
import {
  type Bag, type Obstacle, type PbrSet, type TexName, buildCave, buildGrass, buildRocks, buildSpray, buildTerrain,
  buildTrees, poolGeometry, riverRibbon, seaDepthMap, waterfallGeometry, pbr,
} from './Nature';
import { PostFX } from './PostFX';
import { FpsWatch, detectLevel, settingsFor, type Level } from './Quality';
import { CAVE, PLAY_CENTER, PLAY_RADIUS, POOL, POOL_Y, caveFloor, height, inCave } from './Terrain';
import { TREASURES, buildTreasures } from './Treasures';
import { FlowWater, Sea } from './Water';

// Minijuego «Expedición»: bahía con aspecto realista (PBR, HDR, sombras, agua con reflejos y posprocesado).
// Se carga solo al entrar (import dinámico desde main) y al salir libera toda la memoria de la GPU.
// Texturas y cielo CC0 de Poly Haven (créditos en public/expedicion/CREDITOS.txt).

export interface ExpeditionResult {
  coins: number;
  events: string[]; // eventos para el álbum de pegatinas
  message: string;
  completed: boolean;
}

interface Progress { photos: string[]; treasures: string[]; rounds: number }
const KEY = 'apolis.expedition';

function loadProgress(): Progress {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Progress>;
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
    return { photos: list(raw.photos), treasures: list(raw.treasures), rounds: typeof raw.rounds === 'number' ? raw.rounds : 0 };
  } catch {
    return { photos: [], treasures: [], rounds: 0 };
  }
}

function saveProgress(p: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Sin guardado se juega igual.
  }
}

const TEX: TexName[] = ['grass', 'forest', 'rock', 'sand', 'pebbles', 'bark'];
const EYE = 1.5;
const SPEED = 4.2;

export async function playExpedition(renderer: THREE.WebGLRenderer): Promise<ExpeditionResult> {
  const t0 = performance.now();
  const base = `${import.meta.env.BASE_URL}expedicion/`;
  const memBefore = { ...renderer.info.memory };
  // Ajustes del renderizador del juego para dejarlos igual al volver.
  const saved = {
    toneMapping: renderer.toneMapping, exposure: renderer.toneMappingExposure, shadows: renderer.shadowMap.enabled,
    shadowType: renderer.shadowMap.type, pixelRatio: renderer.getPixelRatio(), autoClear: renderer.autoClear, infoReset: renderer.info.autoReset,
  };
  const bag: Bag = { geometries: new Set(), materials: new Set(), textures: new Set() };
  const listeners = new AbortController();
  const signal = listeners.signal;
  const overlay = document.createElement('div');
  overlay.className = 'expedition';
  overlay.innerHTML = HTML;
  injectStyles();
  document.body.appendChild(overlay);
  const $ = <T extends HTMLElement>(sel: string) => overlay.querySelector(sel) as T;
  const loading = $('.ex-loading'), bar = $<HTMLDivElement>('.ex-bar i');
  const progress = loadProgress();
  const result: ExpeditionResult = { coins: 0, events: ['expVisit'], message: '¡Has vuelto de la expedición!', completed: false };

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 700);
  let sea: Sea | null = null;
  let fx: PostFX | null = null;
  let pmrem: THREE.PMREMGenerator | null = null;
  let envRT: THREE.WebGLRenderTarget | null = null;
  const flows: FlowWater[] = [];
  let ownsLoop = false;

  try {
    // 1. Carga perezosa de texturas WebP y cielo HDR con barra de progreso.
    let level: Level = await detectLevel(renderer);
    let q = settingsFor(level);
    const total = TEX.length * 3 + 1;
    let done = 0;
    const tick = () => { done++; bar.style.width = `${Math.round((done / total) * 100)}%`; };
    const loader = new THREE.TextureLoader();
    const aniso = Math.min(level === 'high' ? 8 : 4, renderer.capabilities.getMaxAnisotropy());
    const loadTex = (name: string, srgb: boolean) => loader.loadAsync(`${base}${name}.webp`).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = aniso;
      bag.textures.add(t);
      tick();
      return t;
    });
    const texPromise = Promise.all(TEX.map(async (n) => {
      const [col, nor, arm] = await Promise.all([loadTex(`${n}_col`, true), loadTex(`${n}_nor`, false), loadTex(`${n}_arm`, false)]);
      return [n, { col, nor, arm }] as const;
    }));
    const hdrPromise = new RGBELoader().loadAsync(`${base}sky.hdr`).then((t) => { tick(); bag.textures.add(t); return t; });
    const [texList, hdr] = await Promise.all([texPromise, hdrPromise]);
    const tex = Object.fromEntries(texList) as Record<TexName, PbrSet>;
    const loadMs = performance.now() - t0;

    // 2. Cielo, luz del sol sacada del punto más brillante del HDR y niebla del color del horizonte.
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const sky = analyseSky(hdr);
    scene.background = hdr;
    scene.backgroundIntensity = 1;
    pmrem = new THREE.PMREMGenerator(renderer);
    envRT = pmrem.fromEquirectangular(hdr);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.75;
    scene.fog = new THREE.FogExp2(sky.horizon, q.fogDensity);
    const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
    sun.castShadow = q.shadows;
    sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -q.shadowRange;
    sc.right = sc.top = q.shadowRange;
    sc.near = 1;
    sc.far = 220;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target);
    scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x5a4a32, 0.35));

    // 3. Paisaje.
    const obstacles: Obstacle[] = [];
    scene.add(buildTerrain(q, tex, bag));
    scene.add(buildTrees(q, tex, bag, obstacles));
    scene.add(buildRocks(q, tex, bag, obstacles));
    const grass = buildGrass(q, bag);
    scene.add(grass.mesh);
    scene.add(buildCave(tex, bag));
    const spray = buildSpray(bag);
    scene.add(spray);
    const bed = new THREE.Mesh(riverRibbon(bag, 0.02, 0.4, 3, false), pbr(tex.pebbles, bag));
    bed.receiveShadow = q.shadows;
    scene.add(bed);
    const shallow = new THREE.Color(0x3f7f78);
    const river = new FlowWater({ flowSpeed: 0.35, color: shallow, foam: 0 });
    const falls = new FlowWater({ flowSpeed: 1.1, color: new THREE.Color(0x5f9fa8), foam: 0.42 });
    const pool = new FlowWater({ flowSpeed: 0.12, color: shallow, foam: 0 });
    flows.push(river, falls, pool);
    scene.add(new THREE.Mesh(riverRibbon(bag, 0, 0, 1, true), river.material));
    scene.add(new THREE.Mesh(waterfallGeometry(bag), falls.material));
    scene.add(new THREE.Mesh(poolGeometry(bag), pool.material));
    const bounds = new THREE.Vector4(-120, -10, 120, 150);
    sea = new Sea({
      size: 700, center: new THREE.Vector2(0, 200), level: 0, sunDir: sky.sunDir, sunColor: new THREE.Color(1, 0.95, 0.85),
      deep: new THREE.Color(0x0d3a4f), shallow: new THREE.Color(0x2f8f8a), reflection: q.reflection, reflectionScale: 0.35,
      depthMap: seaDepthMap(bag, bounds), bounds, segments: level === 'low' ? 64 : 128,
    });
    scene.add(sea.mesh);
    const animals = buildAnimals(bag);
    animals.forEach((a) => scene.add(a.root));
    const treasures = buildTreasures(bag, progress.treasures);
    treasures.forEach((t) => scene.add(t.root));
    const caveLight = new THREE.PointLight(0xffc27a, 0, 9, 1.5); // linterna del explorador en la cueva
    scene.add(caveLight);

    const buildMs = performance.now() - t0 - loadMs;
    // 4. Renderizador en modo realista y posprocesado.
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = q.shadows;
    renderer.shadowMap.type = level === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    renderer.setPixelRatio(q.pixelRatio);
    renderer.setSize(innerWidth, innerHeight);
    fx = new PostFX(renderer, scene, camera, level);
    const pixels = new THREE.Vector2();
    const resize = () => {
      renderer.setSize(innerWidth, innerHeight);
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.getDrawingBufferSize(pixels);
      sea?.setSize(pixels.x, pixels.y);
      fx?.setSize(innerWidth, innerHeight);
    };
    resize();
    window.addEventListener('resize', resize, { signal });

    // 5. Jugador en primera persona: empieza junto a la playa mirando a la bahía.
    const pos = new THREE.Vector3(-4, 0, 24);
    let yaw = Math.PI * 0.97, pitch = -0.04; // yaw 0 mira al norte (z menos), π al sur (el mar)
    const place = () => camera.position.set(pos.x, height(pos.x, pos.z) + EYE, pos.z);
    place();
    camera.rotation.order = 'YXZ';
    camera.rotation.set(pitch, yaw, 0);
    const compileStart = performance.now();
    await renderer.compileAsync(scene, camera);
    const compileMs = performance.now() - compileStart;
    loading.hidden = true;

    // Controles táctiles (mismos tamaños que el juego), teclado y arrastre con el ratón sin captura del puntero.
    const stick = $('.ex-stick'), thumb = $('.ex-thumb'), look = $('.ex-look');
    let stickId: number | null = null, lookId: number | null = null, sx = 0, sy = 0, lx = 0, ly = 0;
    const keys = new Set<string>();
    const updStick = (e: PointerEvent) => {
      const b = stick.getBoundingClientRect();
      const x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2;
      const lim = Math.max(b.width * 0.35, Math.hypot(x, y));
      sx = x / lim;
      sy = y / lim;
      thumb.style.transform = `translate(${sx * b.width * 0.3}px, ${sy * b.width * 0.3}px)`;
    };
    stick.addEventListener('pointerdown', (e) => { if (stickId !== null) return; stickId = e.pointerId; stick.setPointerCapture(e.pointerId); updStick(e); }, { signal });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) updStick(e); }, { signal });
    const relStick = (e: PointerEvent) => { if (e.pointerId !== stickId) return; stickId = null; sx = sy = 0; thumb.style.transform = ''; };
    look.addEventListener('pointerdown', (e) => { if (lookId !== null) return; lookId = e.pointerId; lx = e.clientX; ly = e.clientY; look.setPointerCapture(e.pointerId); }, { signal });
    look.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId) return;
      yaw -= (e.clientX - lx) * 0.006;
      pitch = THREE.MathUtils.clamp(pitch - (e.clientY - ly) * 0.005, -1.1, 1.1);
      lx = e.clientX;
      ly = e.clientY;
    }, { signal });
    const relLook = (e: PointerEvent) => { if (e.pointerId === lookId) lookId = null; };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      stick.addEventListener(n, relStick, { signal });
      look.addEventListener(n, relLook, { signal });
    }
    window.addEventListener('keydown', (e) => keys.add(e.code), { signal });
    window.addEventListener('keyup', (e) => keys.delete(e.code), { signal });
    window.addEventListener('blur', () => { keys.clear(); stickId = lookId = null; sx = sy = 0; }, { signal });
    overlay.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });

    // Interfaz: contadores, avisos, pista, foto y tarjetas.
    const count = $('.ex-count'), toastEl = $('.ex-toast'), card = $('.ex-card'), arrow = $('.ex-arrow'), flash = $('.ex-flash');
    let toastTimer = 0, hintTimer = 0;
    let hintTarget: { pos: () => THREE.Vector3; label: string } | null = null;
    const toast = (text: string, secs = 3) => { toastEl.textContent = text; toastEl.hidden = false; toastTimer = secs; };
    const counts = () => {
      count.textContent = `📷 ${progress.photos.length}/${ANIMALS.length}   💎 ${progress.treasures.length}/${TREASURES.length}`;
    };
    counts();
    toast('Explora la bahía, saca fotos a seis animales y busca cinco tesoros escondidos.', 5);
    let cardOpen = false;
    const showCard = (html: string, img: string | null, buttons: Array<[string, () => void]>) => {
      card.innerHTML = `${img ? `<img src="${img}" alt="">` : ''}<div class="ex-card-text">${html}</div><div class="ex-card-btns"></div>`;
      const row = card.querySelector('.ex-card-btns')!;
      for (const [label, fn] of buttons) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.addEventListener('click', () => { card.hidden = true; cardOpen = false; fn(); }, { signal });
        row.appendChild(b);
      }
      card.hidden = false;
      cardOpen = true;
      stickId = lookId = null;
      sx = sy = 0;
      thumb.style.transform = '';
    };

    let finish: (r: ExpeditionResult) => void = () => {};
    const exitPromise = new Promise<ExpeditionResult>((resolve) => { finish = resolve; });
    const award = (n: number) => { result.coins += n; };
    const checkAll = () => {
      if (progress.photos.length < ANIMALS.length || progress.treasures.length < TREASURES.length || result.completed) return;
      result.completed = true;
      award(30);
      result.message = '¡Misión cumplida! Has ganado la pegatina de Explorador de la bahía';
      showCard('<b>¡Enhorabuena, explorador!</b><br>Has fotografiado a todos los animales y encontrado los cinco tesoros. Premio: 30 monedas más y una pegatina para tu álbum.', null,
        [['Volver al mundo', () => finish(result)], ['Seguir explorando', () => {}]]);
    };

    $('.ex-exit').addEventListener('click', () => finish(result), { signal });
    $('.ex-hint').addEventListener('click', () => {
      const p = new THREE.Vector3(pos.x, 0, pos.z);
      let best: typeof hintTarget = null, bestD = Infinity;
      for (const t of treasures) {
        if (t.taken) continue;
        const d = t.pos.distanceTo(p);
        if (d < bestD) { bestD = d; best = { pos: () => t.pos, label: `${t.def.emoji} ${t.def.where}` }; }
      }
      for (const a of animals) {
        if (progress.photos.includes(a.def.id)) continue;
        const c = animalCenter(a, new THREE.Vector3());
        const d = c.distanceTo(p);
        if (d < bestD) { bestD = d; best = { pos: () => animalCenter(a, new THREE.Vector3()), label: `${a.def.emoji} ${a.def.name}: ${a.def.where.toLowerCase()}` }; }
      }
      if (!best) { toast('¡Ya lo tienes todo! Puedes volver al mundo cuando quieras.'); return; }
      hintTarget = best;
      hintTimer = 8;
      toast(best.label, 4);
    }, { signal });
    let snap = false;
    $('.ex-photo').addEventListener('click', () => { snap = true; }, { signal });

    // Foto: busca el animal más centrado en el visor, con vista libre y a buena distancia.
    const fwd = new THREE.Vector3(), to = new THREE.Vector3(), c = new THREE.Vector3();
    const takePhoto = () => {
      camera.getWorldDirection(fwd);
      let best: Animal | null = null, bestAng = Infinity, bestD = 0;
      for (const a of animals) {
        animalCenter(a, c);
        to.subVectors(c, camera.position);
        const d = to.length();
        const ang = fwd.angleTo(to.normalize());
        if (ang > 0.36 || d > a.photoRange + 6) continue;
        if (!clearView(camera.position, c)) continue;
        if (ang < bestAng) { best = a; bestAng = ang; bestD = d; }
      }
      flash.classList.remove('on');
      void flash.offsetWidth;
      flash.classList.add('on');
      if (!best) { toast('No hay ningún animal en la foto. Pulsa 💡 Pista y apunta con el visor.'); return; }
      if (bestD > best.photoRange) { toast(`${best.def.emoji} Está muy lejos. Acércate un poco más.`); return; }
      if (bestD < 2.2) {
        best.scared = 5;
        toast('Huy, te has acercado mucho y se ha asustado. Camina despacio e inténtalo de nuevo.', 4);
        return;
      }
      const img = grab(renderer.domElement);
      const isNew = !progress.photos.includes(best.def.id);
      if (isNew) {
        progress.photos.push(best.def.id);
        saveProgress(progress);
        award(5);
        counts();
        if (progress.photos.length === ANIMALS.length) result.events.push('expPhotos');
      }
      showCard(`<b>${best.def.emoji} ${best.def.name}</b><br>${best.def.fact}<br><small>${isNew ? '¡Foto genial! +5 monedas' : 'Esta ya la tenías.'}</small>`, img,
        [['Seguir explorando', checkAll]]);
    };

    // Tesoros: se cogen al pasar al lado.
    const pickTreasures = () => {
      for (const t of treasures) {
        if (t.taken || Math.hypot(t.pos.x - pos.x, t.pos.z - pos.z) > 1.9 || Math.abs(t.pos.y - (camera.position.y - EYE)) > 2.5) continue;
        t.taken = true;
        t.root.visible = false;
        if (!progress.treasures.includes(t.def.id)) {
          progress.treasures.push(t.def.id);
          saveProgress(progress);
          award(5);
          counts();
          if (progress.treasures.length === TREASURES.length) result.events.push('expTreasures');
        }
        showCard(`<b>${t.def.emoji} ${t.def.name}</b><br>${t.def.found}<br><small>+5 monedas</small>`, null, [['Seguir explorando', checkAll]]);
      }
    };

    // Movimiento con choques: agua honda, cuestas muy empinadas, troncos, rocas y límite de la bahía.
    const walkable = (x: number, z: number, fromH: number, step: number) => {
      if (Math.hypot(x - PLAY_CENTER.x, z - PLAY_CENTER.z) > PLAY_RADIUS) return false;
      const h = height(x, z);
      if (h < -0.35) return false;
      if (Math.hypot(x - POOL.x, (z - POOL.z) * 1.1) < POOL.r - 1.2 && h < POOL_Y - 0.5) return false;
      if (h - fromH > Math.max(0.12, step * 0.95)) return false;
      for (const o of obstacles) if ((o.x - x) ** 2 + (o.z - z) ** 2 < o.r * o.r) return false;
      return true;
    };
    const move = (dt: number) => {
      let mx = sx, mz = sy;
      if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
      const len = Math.hypot(mx, mz);
      if (len < 0.08) return;
      if (len > 1) { mx /= len; mz /= len; }
      const step = SPEED * dt * (keys.has('ShiftLeft') ? 1.6 : 1);
      // Delante es -z de la cámara.
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const dx = (fx * -mz + rx * mx) * step, dz = (fz * -mz + rz * mx) * step;
      const h0 = height(pos.x, pos.z);
      if (walkable(pos.x + dx, pos.z + dz, h0, step)) { pos.x += dx; pos.z += dz; }
      else if (walkable(pos.x + dx, pos.z, h0, Math.abs(dx))) pos.x += dx;
      else if (walkable(pos.x, pos.z + dz, h0, Math.abs(dz))) pos.z += dz;
    };

    // Calidad automática: si no llega a 30 fps baja un nivel (menos píxeles, sin reflejos, menos hierba, sin sombras).
    const fps = new FpsWatch(() => {
      // Con ?expq la calidad la fija la prueba.
      if (level === 'low' || new URLSearchParams(location.search).has('expq')) return;
      level = level === 'high' ? 'medium' : 'low';
      q = settingsFor(level);
      renderer.setPixelRatio(q.pixelRatio);
      sea?.setReflection(q.reflection);
      grass.mesh.count = Math.min(grass.mesh.count, q.grass);
      if (!q.shadows) { sun.castShadow = false; renderer.shadowMap.enabled = false; }
      fx?.setQuality(level);
      resize();
    });

    // Pruebas automáticas con ?debug.
    let frames = 0;
    debugHook('__apolisExpedition', {
      info: () => ({ level, fps: fps.fps, loadMs, buildMs, compileMs, frames, pos: pos.toArray(), yaw, pitch, progress: { ...progress }, coins: result.coins,
        calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, memory: { ...renderer.info.memory } }),
      go: (x: number, z: number, y?: number, p?: number) => { pos.set(x, 0, z); if (y !== undefined) yaw = y; if (p !== undefined) pitch = p; },
      lookAt: (id: string) => {
        const a = animals.find((an) => an.def.id === id);
        const t = treasures.find((tr) => tr.def.id === id);
        const target = a ? animalCenter(a, new THREE.Vector3()) : t?.pos.clone();
        if (!target) return;
        const eye = new THREE.Vector3(pos.x, height(pos.x, pos.z) + EYE, pos.z);
        const d = target.clone().sub(eye);
        yaw = Math.atan2(-d.x, -d.z);
        pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
      },
      photo: () => { snap = true; },
      // Coloca al jugador a dist metros de un tesoro o animal (pruebas).
      near: (id: string, dist = 0) => {
        const a = animals.find((an) => an.def.id === id);
        const t = treasures.find((tr) => tr.def.id === id);
        const target = a ? animalCenter(a, new THREE.Vector3()) : t?.pos;
        if (!target) return;
        pos.set(target.x + dist * Math.sin(yaw), 0, target.z + dist * Math.cos(yaw));
      },
      closeCard: () => { (card.querySelector('button') as HTMLButtonElement | null)?.click(); },
      exit: () => finish(result),
    });

    // 6. Bucle propio.
    const clock = new THREE.Clock();
    let time = 0;
    const tmp = new THREE.Vector3();
    ownsLoop = true;
    renderer.info.autoReset = false;
    renderer.setAnimationLoop(() => {
      renderer.info.reset();
      const raw = clock.getDelta();
      const dt = Math.min(raw, 0.05);
      time += dt;
      frames++;
      if (!cardOpen) move(dt);
      const gh = height(pos.x, pos.z);
      const camY = inCave(pos.x, pos.z) ? Math.min(gh + EYE, caveFloor() + CAVE.height - 0.4) : gh + EYE;
      camera.position.set(pos.x, camY, pos.z);
      camera.rotation.set(pitch, yaw, 0);
      // Sombra que sigue al jugador (encajada a la rejilla para que no tiemble).
      const texel = (q.shadowRange * 2) / q.shadowSize;
      tmp.set(Math.round(pos.x / texel) * texel, gh, Math.round(pos.z / texel) * texel);
      sun.target.position.copy(tmp);
      sun.position.copy(tmp).addScaledVector(sky.sunDir, 90);
      caveLight.intensity = inCave(pos.x, pos.z) || pos.x < CAVE.x0 + 3 ? 8 : 0;
      caveLight.position.set(pos.x, camY + 0.3, pos.z);
      grass.uniforms.uTime.value = time;
      for (const f of flows) f.update(time);
      for (const a of animals) {
        if (a.scared > 0) a.scared -= dt;
        a.update(time, dt, camera.position);
      }
      for (const t of treasures) {
        if (t.taken) continue;
        t.root.rotation.y = time * 0.8;
        const g = t.root.getObjectByName('glow');
        if (g) g.position.y = 1.3 + Math.sin(time * 2 + t.pos.x) * 0.15;
      }
      spray.rotation.y = Math.sin(time * 0.5) * 0.03;
      (spray.material as THREE.PointsMaterial).opacity = 0.4 + Math.sin(time * 7) * 0.12;
      pickTreasures();
      if (toastTimer > 0 && (toastTimer -= dt) <= 0) toastEl.hidden = true;
      if (hintTimer > 0 && hintTarget) {
        hintTimer -= dt;
        const tp = hintTarget.pos();
        const bearing = Math.atan2(-(tp.x - pos.x), -(tp.z - pos.z));
        const rel = bearing - yaw;
        (arrow.firstElementChild as HTMLElement).style.transform = `rotate(${-rel}rad)`;
        (arrow.lastElementChild as HTMLElement).textContent = `${Math.round(Math.hypot(tp.x - pos.x, tp.z - pos.z))} m`;
        arrow.hidden = hintTimer <= 0;
      }
      // El reflejo del mar se dibuja sin la hierba (casi no se ve y cuesta mucho).
      grass.mesh.visible = false;
      sea?.update(time, renderer, scene, camera);
      grass.mesh.visible = true;
      fx?.render();
      // La foto se copia justo después de dibujar (el lienzo aún tiene la imagen).
      if (snap) { snap = false; takePhoto(); }
      fps.tick(Math.min(raw, 1));
    });
    const res = await exitPromise;
    return res;
  } catch (error) {
    console.warn('Expedición', error);
    result.message = 'No se pudo abrir la expedición';
    return result;
  } finally {
    debugHook('__apolisExpedition', null);
    if (ownsLoop) renderer.setAnimationLoop(null);
    listeners.abort();
    overlay.remove();
    // Liberar toda la memoria de la GPU: geometrías, materiales, texturas, entorno, reflejo y posprocesado.
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) bag.geometries.add(mesh.geometry);
      const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
      for (const m of mats) bag.materials.add(m);
      if ((o as THREE.Light).isLight) (o as THREE.DirectionalLight).dispose?.();
    });
    for (const m of bag.materials) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) bag.textures.add(v);
      m.dispose();
    }
    bag.geometries.forEach((g) => g.dispose());
    bag.textures.forEach((t) => t.dispose());
    sea?.dispose();
    flows.forEach((f) => f.dispose());
    fx?.dispose();
    envRT?.dispose();
    pmrem?.dispose();
    scene.clear();
    scene.environment = null;
    scene.background = null;
    renderer.renderLists.dispose();
    renderer.toneMapping = saved.toneMapping;
    renderer.toneMappingExposure = saved.exposure;
    renderer.shadowMap.enabled = saved.shadows;
    renderer.shadowMap.type = saved.shadowType;
    renderer.autoClear = saved.autoClear;
    renderer.info.autoReset = saved.infoReset;
    renderer.setRenderTarget(null);
    renderer.setPixelRatio(saved.pixelRatio);
    renderer.setSize(innerWidth, innerHeight);
    const after = renderer.info.memory;
    (window as unknown as { __apolisExpeditionMemory?: unknown }).__apolisExpeditionMemory = { before: memBefore, after: { ...after } };
    // Al acabar una ronda completa, la próxima expedición empieza de cero.
    if (result.completed) saveProgress({ photos: [], treasures: [], rounds: progress.rounds + 1 });
  }
}

// Comprueba que el terreno no tapa la línea entre el ojo y el animal.
function clearView(eye: THREE.Vector3, target: THREE.Vector3): boolean {
  for (let i = 1; i < 12; i++) {
    const t = i / 12;
    const x = eye.x + (target.x - eye.x) * t, z = eye.z + (target.z - eye.z) * t, y = eye.y + (target.y - eye.y) * t;
    if (inCave(x, z)) continue;
    if (height(x, z) > y + 0.2) return false;
  }
  return true;
}

// Copia pequeña del lienzo para la tarjeta de la foto.
function grab(canvas: HTMLCanvasElement): string | null {
  try {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = Math.round((320 * canvas.height) / canvas.width);
    c.getContext('2d')!.drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  } catch {
    return null;
  }
}

// Dirección del sol (píxel más brillante del HDR) y color medio del horizonte para la niebla.
function analyseSky(hdr: THREE.DataTexture): { sunDir: THREE.Vector3; horizon: THREE.Color } {
  const { data, width: w, height: h } = hdr.image as unknown as { data: Uint16Array | Float32Array; width: number; height: number };
  const half = data instanceof Uint16Array;
  const read = (i: number) => (half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i]);
  let best = -1, bi = 0, bj = 0;
  for (let j = 0; j < h / 2; j += 2) {
    for (let i = 0; i < w; i += 2) {
      const k = (j * w + i) * 4;
      const l = read(k) + read(k + 1) + read(k + 2);
      if (l > best) { best = l; bi = i; bj = j; }
    }
  }
  const horizon = new THREE.Color(0, 0, 0);
  const row = Math.floor(h / 2) - Math.floor(h * 0.03);
  for (let i = 0; i < w; i += 4) {
    const k = (row * w + i) * 4;
    horizon.r += read(k); horizon.g += read(k + 1); horizon.b += read(k + 2);
  }
  horizon.multiplyScalar(4 / w);
  const max = Math.max(horizon.r, horizon.g, horizon.b, 0.001);
  horizon.multiplyScalar(0.62 / max);
  // Fila 0 del HDR es lo alto del cielo. Mapa equirectangular de three: u = atan(z, x) / 2π + 0.5.
  const u = (bi + 0.5) / w, v = 1 - (bj + 0.5) / h;
  const phi = (u - 0.5) * Math.PI * 2;
  const theta = Math.max((v - 0.5) * Math.PI, 0.45); // al menos 26 grados para sombras bonitas
  const sunDir = new THREE.Vector3(Math.cos(phi) * Math.cos(theta), Math.sin(theta), Math.sin(phi) * Math.cos(theta)).normalize();
  return { sunDir, horizon };
}

const HTML = `
<div class="ex-look"></div>
<div class="ex-view" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
<div class="ex-top"><button type="button" class="ex-exit">↩ Volver al mundo</button><div class="ex-count"></div></div>
<div class="ex-toast" hidden></div>
<div class="ex-arrow" hidden><b>⬆</b><span></span></div>
<div class="ex-stick" aria-hidden="true"><div class="ex-thumb"></div></div>
<div class="ex-right"><button type="button" class="ex-hint">💡 Pista</button><button type="button" class="ex-photo">📷 Hacer foto</button></div>
<div class="ex-flash"></div>
<div class="ex-card" hidden></div>
<div class="ex-loading"><b>🌲 Expedición en la Bahía Secreta</b><span>Preparando la expedición…</span><div class="ex-bar"><i></i></div></div>`;

function injectStyles(): void {
  if (document.getElementById('expedition-styles')) return;
  const s = document.createElement('style');
  s.id = 'expedition-styles';
  s.textContent = `
.expedition{position:fixed;inset:0;z-index:40;font-family:system-ui,sans-serif;color:#fff;user-select:none;-webkit-user-select:none;touch-action:none;--b:clamp(48px,15vh,60px)}
.expedition button{min-height:var(--b);min-width:var(--b);border-radius:14px;border:2px solid #fff;background:rgba(0,0,0,.45);color:#fff;font-size:18px;font-weight:700;padding:0 14px;touch-action:manipulation}
.expedition .ex-look{position:absolute;inset:0;cursor:grab}
.expedition .ex-top{position:absolute;top:max(8px,env(safe-area-inset-top));left:max(10px,env(safe-area-inset-left));display:flex;gap:10px;align-items:center}
.expedition .ex-count{background:rgba(0,0,0,.45);border-radius:12px;padding:8px 12px;font-size:20px;font-weight:700;white-space:pre}
.expedition .ex-toast{position:absolute;top:calc(var(--b) + 18px);left:50%;transform:translateX(-50%);max-width:min(80vw,560px);background:rgba(10,30,40,.82);border-radius:14px;padding:10px 16px;font-size:18px;text-align:center;pointer-events:none}
.expedition .ex-stick{position:absolute;left:max(18px,env(safe-area-inset-left));bottom:18px;width:calc(var(--b)*2.3);height:calc(var(--b)*2.3);border-radius:50%;background:rgba(255,255,255,.16);border:3px solid rgba(255,255,255,.6)}
.expedition .ex-thumb{position:absolute;left:50%;top:50%;width:var(--b);height:var(--b);margin:calc(var(--b)/-2) 0 0 calc(var(--b)/-2);border-radius:50%;background:rgba(255,255,255,.75)}
.expedition .ex-right{position:absolute;right:max(14px,env(safe-area-inset-right));bottom:18px;display:flex;flex-direction:column;gap:10px;align-items:flex-end}
.expedition .ex-photo{min-height:calc(var(--b)*1.15);background:#e65100;font-size:20px}
.expedition .ex-view{position:absolute;left:50%;top:50%;width:26vh;height:20vh;transform:translate(-50%,-50%);pointer-events:none}
.expedition .ex-view i{position:absolute;width:18px;height:18px;border:3px solid rgba(255,255,255,.75)}
.expedition .ex-view i:nth-child(1){left:0;top:0;border-right:0;border-bottom:0}.expedition .ex-view i:nth-child(2){right:0;top:0;border-left:0;border-bottom:0}
.expedition .ex-view i:nth-child(3){left:0;bottom:0;border-right:0;border-top:0}.expedition .ex-view i:nth-child(4){right:0;bottom:0;border-left:0;border-top:0}
.expedition .ex-arrow{position:absolute;top:calc(var(--b) + 70px);left:50%;margin-left:-28px;width:56px;height:56px;font-size:44px;line-height:56px;text-align:center;color:#ffd54f;text-shadow:0 2px 6px #000;pointer-events:none}
.expedition .ex-arrow b{display:block}.expedition .ex-arrow span{position:absolute;top:56px;left:-20px;width:96px;font-size:16px;line-height:20px;color:#fff}
.expedition .ex-flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none}
.expedition .ex-flash.on{animation:exflash .5s ease-out}
@keyframes exflash{from{opacity:.85}to{opacity:0}}
.expedition .ex-card{position:absolute;inset:0;margin:auto;width:min(86vw,560px);height:max-content;max-height:88vh;overflow:auto;display:flex;gap:14px;align-items:center;flex-wrap:wrap;justify-content:center;
  background:#fffaf0;color:#3b2a1a;border-radius:18px;padding:14px 16px;box-shadow:0 8px 30px rgba(0,0,0,.5);font-size:18px;line-height:1.35}
.expedition [hidden]{display:none !important}
.expedition .ex-card img{width:min(42vw,240px);border:6px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);transform:rotate(-2deg)}
.expedition .ex-card-text{flex:1 1 200px}
.expedition .ex-card-btns{display:flex;gap:10px;flex-basis:100%;justify-content:center}
.expedition .ex-card button{background:#2e7d32;border-color:#2e7d32}
.expedition .ex-loading{position:absolute;inset:0;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;background:linear-gradient(#1d4e5f,#0c2730);font-size:20px}
.expedition .ex-loading b{font-size:26px}
.expedition .ex-bar{width:min(70vw,420px);height:18px;border-radius:9px;background:rgba(255,255,255,.2);overflow:hidden}
.expedition .ex-bar i{display:block;height:100%;width:0;background:#8bc34a;transition:width .2s}
@media (max-height:380px){.expedition .ex-count{font-size:17px;padding:6px 10px}.expedition button{font-size:16px}}
`;
  document.head.appendChild(s);
}
