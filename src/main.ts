import * as THREE from 'three';
import { World, SIZE_X, SIZE_Z } from './world/World';
import { WorldMesh } from './world/WorldMesh';
import { Block } from './world/blocks';
import { Player } from './player/Player';
import { Input } from './player/Input';
import { Hotbar } from './ui/Hotbar';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.getElementById('app')!.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x7ec8e3);
scene.fog = new THREE.Fog(0x7ec8e3, 30, 90);
scene.add(new THREE.HemisphereLight(0xffffff, 0x556644, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 0.8);
sun.position.set(30, 60, 20);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 200);

const world = new World(Date.now() % 100000);
const worldMesh = new WorldMesh(world);
scene.add(worldMesh.group);

// Marco que resalta el bloque al que se apunta.
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)),
  new THREE.LineBasicMaterial({ color: 0x000000 }),
);
highlight.visible = false;
scene.add(highlight);

const player = new Player(world);
const cx = Math.floor(SIZE_X / 2), cz = Math.floor(SIZE_Z / 2);
player.pos.set(cx + 0.5, world.surfaceHeight(cx, cz) + 1, cz + 0.5);

const input = new Input(renderer.domElement);
const hotbar = new Hotbar();
const REACH = 6;

input.onSelect = (i) => hotbar.select(i);
input.onBreak = () => {
  const hit = world.raycast(player.eye(), player.lookDir(), REACH);
  if (hit) world.set(...hit.hit, Block.Air);
};
input.onPlace = () => {
  const hit = world.raycast(player.eye(), player.lookDir(), REACH);
  if (!hit) return;
  const [x, y, z] = hit.prev;
  if (player.overlapsBlock(x, y, z)) return;
  world.set(x, y, z, hotbar.block);
};

document.getElementById('start-btn')!.addEventListener('click', async () => {
  document.getElementById('start')!.style.display = 'none';
  if (input.isTouch) {
    try {
      await document.documentElement.requestFullscreen();
      await (screen.orientation as unknown as { lock(o: string): Promise<void> }).lock('landscape');
    } catch {
      /* no todos los navegadores lo permiten */
    }
  } else {
    renderer.domElement.requestPointerLock();
  }
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  input.poll();
  const look = input.consumeLook();
  player.yaw -= look.dx * 0.0025;
  player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch - look.dy * 0.0025));
  player.update(dt, input.moveX, input.moveZ, input.jump);

  camera.position.copy(player.eye());
  camera.lookAt(camera.position.clone().add(player.lookDir()));

  const hit = world.raycast(player.eye(), player.lookDir(), REACH);
  highlight.visible = !!hit;
  if (hit) highlight.position.set(hit.hit[0] + 0.5, hit.hit[1] + 0.5, hit.hit[2] + 0.5);

  renderer.render(scene, camera);
});
