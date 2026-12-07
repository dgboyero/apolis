import * as THREE from 'three';
import { World, SIZE_X, SIZE_Z } from './world/World';
import { WorldMesh } from './world/WorldMesh';
import { Block } from './world/blocks';
import { Player } from './player/Player';
import { Input } from './player/Input';
import { Health } from './player/Health';
import { Inventory } from './ui/Inventory';
import { InventoryBar } from './ui/InventoryBar';
import { Backpack } from './ui/Backpack';
import { Farming, isCrop } from './farming/Farming';
import { CropMesh } from './farming/CropMesh';
import { DayNight } from './time/DayNight';
import { Clock } from './time/Clock';
import { SaveGame, SaveData } from './save/SaveGame';
import { Lobby } from './net/Lobby';
import { Net } from './net/Net';
import { RemotePlayers } from './net/RemotePlayers';
import { Flags, mountFlagButtons } from './net/Flags';
import { loadSettings, mountSettings } from './game/Settings';

const renderer = new THREE.WebGLRenderer({ antialias: true });
// En móvil basta 1.5: se ve nítido y ahorra mucha batería.
renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
document.getElementById('app')!.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x7ec8e3);
const fog = new THREE.Fog(0x7ec8e3, 40, 110);
scene.fog = fog;
const hemi = new THREE.HemisphereLight(0xffffff, 0x556644, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 0.8);
sun.position.set(30, 60, 20);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 130);

const world = new World(Date.now() % 100000);
const worldMesh = new WorldMesh(world);
scene.add(worldMesh.group);
const farming = new Farming(world);
const cropMesh = new CropMesh(world);
scene.add(cropMesh.group);

// Marco que resalta el bloque al que se apunta.
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)),
  new THREE.LineBasicMaterial({ color: 0x000000 }),
);
highlight.visible = false;
scene.add(highlight);

const player = new Player(world);
const cx = Math.floor(SIZE_X / 2), cz = Math.floor(SIZE_Z / 2);
const spawn = () => {
  player.pos.set(cx + 0.5, world.surfaceHeight(cx, cz) + 1, cz + 0.5);
  player.vel.set(0, 0, 0);
};
spawn();

const settings = loadSettings();
const health = new Health(settings);
health.onDeath = spawn;

const input = new Input(renderer.domElement);
const inventory = new Inventory();
const hotbar = new InventoryBar(inventory);
new Backpack(inventory);
const dayNight = new DayNight(scene, sun, hemi, fog);
const clockUi = new Clock(dayNight);
dayNight.onNewDay(() => farming.onNewDay());
const REACH = 6;

// Herramientas: mano (poner bloques), azada, semillas y regadera.
type Tool = 'hand' | 'hoe' | 'seeds' | 'can';
let tool: Tool = 'hand';
const toolButtons = document.querySelectorAll<HTMLButtonElement>('#tools button');
toolButtons.forEach((btn) =>
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    tool = btn.dataset.tool as Tool;
    toolButtons.forEach((b) => b.classList.toggle('sel', b === btn));
  }),
);
const seedLabel = document.getElementById('seed-count')!;
const cropLabel = document.getElementById('crop-count')!;
const refreshCounts = () => {
  seedLabel.textContent = inventory.creative ? '∞' : String(inventory.count('seeds'));
  cropLabel.textContent = String(inventory.count('crop'));
};
inventory.onChange(refreshCounts);
refreshCounts();

// Multijugador
let playing = false;
let isGuest = false;
const remotePlayers = new RemotePlayers();
scene.add(remotePlayers.group);
const netStatus = document.getElementById('net-status')!;
const net = new Net(
  world,
  () => (playing ? { x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: player.yaw } : null),
  remotePlayers,
  (message) => (netStatus.textContent = message),
);

// Banderas: una por jugador, se ven y se mueven en todos los móviles de la partida.
const flags = new Flags();
scene.add(flags.group);
net.attachFlags(flags);
const showGoButton = mountFlagButtons(
  document.getElementById('tools')!,
  () => {
    if (!playing) return;
    const placed = net.placeFlag(Math.floor(player.pos.x), Math.floor(player.pos.y), Math.floor(player.pos.z));
    if (placed) netStatus.textContent = 'Has puesto tu bandera';
  },
  () => {
    const flag = flags.get(net.myName);
    if (!playing || !flag) return;
    // Si alguien ha construido encima, se sube hasta el primer hueco libre.
    let y = flag.y;
    while (y < world.surfaceHeight(flag.x, flag.z) && (world.isSolid(flag.x, y, flag.z) || world.isSolid(flag.x, y + 1, flag.z))) y++;
    player.pos.set(flag.x + 0.5, y, flag.z + 0.5);
    player.vel.set(0, 0, 0);
  },
);
flags.onChange = () => showGoButton(flags.get(net.myName) !== null);
// Solo para pruebas automáticas con ?prueba en la dirección.
if (new URLSearchParams(location.search).has('prueba')) {
  Object.assign(window, { apolis: { world, player, net, flags, remotePlayers } });
}

input.onSelect = (i) => hotbar.select(i);
input.onBreak = () => {
  if (!playing) return;
  const hit = world.raycast(player.eye(), player.lookDir(), REACH);
  if (!hit) return;
  const b = world.get(...hit.hit);
  if (isCrop(b)) {
    const harvest = farming.harvest(...hit.hit);
    if (harvest) {
      inventory.add('crop', harvest.count);
      inventory.add('seeds', 1);
    }
    return;
  }
  world.set(...hit.hit, Block.Air);
  inventory.collectBlock(b);
};
input.onPlace = () => {
  if (!playing) return;
  const hit = world.raycast(player.eye(), player.lookDir(), REACH);
  if (!hit) return;
  const [hx, hy, hz] = hit.hit;
  if (tool === 'hoe') return farming.till(hx, hy, hz);
  if (tool === 'can') return farming.water(hx, isCrop(world.get(hx, hy, hz)) ? hy - 1 : hy, hz);
  if (tool === 'seeds') {
    if (!inventory.creative && inventory.count('seeds') <= 0) return;
    farming.plant(hx, hy, hz);
    if (world.get(hx, hy + 1, hz) === Block.CropSeed && !inventory.creative) inventory.remove('seeds', 1);
    return;
  }
  const [x, y, z] = hit.prev;
  if (player.overlapsBlock(x, y, z)) return;
  if (!inventory.remove(hotbar.block, 1)) return;
  world.set(x, y, z, hotbar.block);
};

// Guardado en el dispositivo (solo partida propia, no la de un amigo).
// Cada formato de mundo usa su propia ranura: las partidas antiguas no se borran nunca.
const SAVE_SLOT = 'mundo256';
const saveGame = new SaveGame();
const collect = (): SaveData => ({
  version: 1,
  seed: world.seed,
  world: world.data,
  player: { x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: player.yaw, pitch: player.pitch },
  extras: {
    time: dayNight.serialize(), farming: farming.serialize(), inventory: inventory.serialize(),
    flags: flags.serialize(),
  },
});
let stopAuto: () => void = () => {};
const savedGame = saveGame.load(SAVE_SLOT).then((s) => {
  // Si ya estás en la partida de un amigo, tu guardado no pisa su mundo.
  if (!s || net.isGuest) return false;
  world.loadData(s.world);
  flags.deserialize(s.extras.flags);
  farming.deserialize(s.extras.farming);
  inventory.deserialize(s.extras.inventory);
  dayNight.deserialize(s.extras.time);
  player.pos.set(s.player.x, s.player.y, s.player.z);
  player.yaw = s.player.yaw;
  player.pitch = s.player.pitch;
  return true;
});
saveGame.mountNewWorldButton(async () => {
  stopAuto();
  await saveGame.remove(SAVE_SLOT);
  location.reload();
});

const startEl = document.getElementById('start')!;
new Lobby(startEl, net, async () => {
  isGuest = net.isGuest;
  const hadSave = await savedGame;
  if (isGuest || !hadSave) spawn();
  if (!isGuest) stopAuto = saveGame.startAutoSave(SAVE_SLOT, collect);
  // El invitado no guarda ni puede borrar su propio mundo desde la partida del amigo.
  else document.getElementById('new-world-btn')?.setAttribute('hidden', '');
  flags.onChange?.();
  inventory.creative = settings.mode === 'creative';
  refreshCounts();
  startEl.hidden = true;
  playing = true;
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
// Selector de modo y dificultad dentro de la pantalla de inicio, debajo del nombre.
mountSettings(startEl.querySelector('[data-choices]') ?? startEl, settings);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (playing) {
    input.poll();
    const look = input.consumeLook();
    player.yaw -= look.dx * 0.0025;
    player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch - look.dy * 0.0025));
    player.update(dt, input.moveX, input.moveZ, input.jump);
    // Daño por caída: más de 3 bloques de altura, salvo si cae al agua.
    if (player.landingSpeed > 0) {
      const fall = (player.landingSpeed * player.landingSpeed) / 50;
      const feet = world.get(Math.floor(player.pos.x), Math.floor(player.pos.y), Math.floor(player.pos.z));
      if (fall > 3.5 && feet !== Block.Water) health.damage(Math.floor(fall - 3));
      player.landingSpeed = 0;
    }
    health.update(dt);
    dayNight.update(dt);
  }
  worldMesh.update(player.pos);
  clockUi.update();
  cropMesh.update();
  remotePlayers.update(dt);
  flags.update(performance.now() / 1000);

  camera.position.copy(player.eye());
  camera.lookAt(camera.position.clone().add(player.lookDir()));

  const hit = playing ? world.raycast(player.eye(), player.lookDir(), REACH) : null;
  highlight.visible = !!hit;
  if (hit) highlight.position.set(hit.hit[0] + 0.5, hit.hit[1] + 0.5, hit.hit[2] + 0.5);

  renderer.render(scene, camera);
});
