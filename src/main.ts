import * as THREE from 'three';
import { World, SIZE_X, SIZE_Z } from './world/World';
import { WorldMesh } from './world/WorldMesh';
import { gensFor, currentGens } from './world/gen/WorldGens';
import { WorldHooks } from './world/WorldHooks';
import { DimensionAtmosphere, DimensionManager } from './dims/DimensionManager';
import { Clouds } from './render/Clouds';
import { AutoQuality } from './render/AutoQuality';
import { Block, PLACEABLE } from './world/blocks';
import { Player } from './player/Player';
import { Input } from './player/Input';
import { Health } from './player/Health';
import { Inventory } from './ui/Inventory';
import { InventoryBar } from './ui/InventoryBar';
import { Farming, isCrop } from './farming/Farming';
import { CropMesh } from './farming/CropMesh';
import { DayNight } from './time/DayNight';
import { Clock } from './time/Clock';
import { SaveGame, SaveData } from './save/SaveGame';
import { SkyEnv } from './render/SkyEnv';
import { Dim } from './world/gen/ChunkGen';
import { DimensionMap } from './dims/DimensionMap';
import { OLD_PLAY_SLOT, loadLocal, markMigrated } from './save/Legacy';
import { Lobby } from './net/Lobby';
import { Net, loadPeerJs, playerName } from './net/Net';
import { RemotePlayers } from './net/RemotePlayers';
import { EntitySync } from './net/EntitySync';
import { Flags, mountFlagButtons } from './net/Flags';
import { loadSettings, mountSettings } from './game/Settings';
import type { GameContext } from './game/GameContext';
import { Village } from './village/Village';
import { Family, type FamilyEventKind } from './village/Family';
import { Crafting } from './economy/Crafting';
import { Shop } from './economy/Shop';
import { applyArmor, takeFromInventory } from './economy/Items';
import { Monsters } from './mobs/Monsters';
import { ZombieDragon } from './mobs/ZombieDragon';
import { isCapturing } from './mobs/MobSupport';
import { SeasonEvents } from './events/SeasonEvents';
import type { FightMode } from './fight/FightMode';
import type { EnergyFight } from './fight/EnergyFight';
import { buildSeasonal, SeasonalCharacters } from './seasonal/Seasonal';
import { Bestiary } from './mobs/Bestiary';
import { Crops } from './farm2/Crops';
import { Animals } from './farm2/Animals';
import { ShippingBin } from './farm2/ShippingBin';
import { GameAudio, type SurfaceType } from './audio/Audio';
import { Chapters, loadProgress, saveProgress, setChapterExtras, type ChapterChoice } from './chapters/Chapters';
import { Minis } from './mini/Minis';
import { mountMinis } from './mini/mount';
import { loadProfile as loadLearnProfile } from './learn/Profile';
import {
  buildStructures, serializeStructures, spawnPoints, treasures as treasureList,
  type StructuresSave,
} from './structures/Structures';
import { Treasures } from './structures/Treasures';
import { Helpers } from './structures/Helpers';
import { Bosses } from './structures/Bosses';
import { Tutorial, tutorialDone } from './ui/Tutorial';
import { DailyReward } from './ui/DailyReward';
import { addContextButton } from './ui/ContextActions';
import { mountOnline } from './online/OnlineUi';
import { Barrio } from './barrio/Barrio';
import { ExpeditionPortal } from './expedition/ExpeditionPortal';
import { MapView } from './ui/MapView';
import { Granja, minesPickaxe } from './granja/Granja';
import { Learning } from './learn/Learning';
import { mountKidUi } from './ui/KidUi';
import { autoFullscreen, enterFullscreen, mountFullscreen } from './ui/Fullscreen';
import { mountFamilia } from './familia';
import { Fun } from './fun/Fun';
import { Festivals } from './festivals/Festivals';
import { GiantBosses } from './bosses/GiantBosses';
import { Museum } from './museum/Museum';
import { chapterExtras } from './chapters/Chapters';
import { dimAt } from './world/gen/ChunkGen';
import { SharedRules } from './game/SharedRules';

// Modo de prueba (navegador automático o ?debug): nunca capturar el ratón, para no atrapar el cursor del PC.
if (navigator.webdriver || new URLSearchParams(location.search).has('debug')) {
  Element.prototype.requestPointerLock = function () { return Promise.resolve(); } as typeof Element.prototype.requestPointerLock;
}

const renderer = new THREE.WebGLRenderer({ antialias: true });
// En móvil basta 1.5: se ve nítido y ahorra mucha batería.
renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
// En la versión publicada no se lee el registro de cada shader: esa lectura obliga al móvil a compilar
// en el acto y da tirones al aparecer modelos nuevos (monstruos, dimensiones).
if (import.meta.env.PROD) renderer.debug.checkShaderErrors = false;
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

const firstSeed = Date.now() % 100000;
// v0.9: mundo por zonas (1024 x 1024 con biomas y estructuras) y dimensiones en bandas lejanas.
const world = new World(firstSeed, gensFor(firstSeed));
const worldMesh = new WorldMesh(world);
scene.add(worldMesh.group);
const clouds = new Clouds();
scene.add(clouds.mesh);
const autoQuality = new AutoQuality(renderer, scene, camera);
const farming = new Farming(world);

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
const dayNight = new DayNight(scene, sun, hemi, fog);
const clockUi = new Clock(dayNight);
dayNight.onNewDay(() => {
  // Crops hace crecer cada tipo a su ritmo y seca la tierra regada.
  crops.onNewDay();
  game?.seasonal?.onNewDay();
  game?.animals.onNewDay();
  game?.shippingBin.onNewDay();
});
const REACH = 6;
// Reacciones de David y Juncal a lo que haces: un solo punto de entrada (tienda, mochila y caja avisan con un evento).
const family = (kind: FamilyEventKind) => {
  game?.family.onEvent(kind);
  fun.event(kind);
};
addEventListener('apolis-family', (e) => family((e as CustomEvent<FamilyEventKind>).detail));
const RARE_ORES = new Set<Block>([Block.GoldOre, Block.LapisOre, Block.RedOre]);
// Regalo del día al entrar (después del tutorial si es la primera partida).
const dailyReward = new DailyReward(inventory);

// Sonido: efectos y música hechos con Web Audio (sin archivos). Botón de altavoz bajo el libro.
const audio = new GameAudio();
{
  const holder = document.createElement('div');
  holder.id = 'audio-holder';
  holder.style.cssText = 'position:absolute;top:184px;left:12px;pointer-events:auto';
  document.getElementById('hud')!.appendChild(holder);
  audio.mountButton(holder);
  const unlock = () => audio.unlock();
  addEventListener('pointerdown', unlock);
  addEventListener('keydown', unlock);
}
{
  // Daño: sonido de golpe (solo si de verdad quita vida).
  const damage = health.damage.bind(health);
  health.damage = (n: number) => {
    const before = health.hp;
    damage(n);
    if (health.hp !== before) audio.play('hurt');
  };
  // Monedas: tintineo cuando suben.
  let coins = inventory.count('coins');
  inventory.onChange(() => {
    const now = inventory.count('coins');
    if (now > coins) audio.play('coin');
    coins = now;
  });
}
const SURFACE: Partial<Record<Block, SurfaceType>> = {
  [Block.Stone]: 'stone', [Block.DungeonBrick]: 'stone', [Block.Sand]: 'sand', [Block.Planks]: 'wood',
  [Block.Wood]: 'wood', [Block.Water]: 'water', [Block.Snow]: 'sand',
};

// Contexto común para aldea, familia, tiendas, monstruos y estructuras.
const ctx: GameContext = {
  scene, camera, world, player, health, inventory, dayNight, settings,
  hud: document.getElementById('hud')!,
  say: (text) => health.say(text),
  places: new Map(),
  mount: null,
};
// Granja ampliada: cultivos de varios tipos con su color al madurar.
const crops = new Crops(ctx);
const cropMesh = new CropMesh(world, (x, y, z) => crops.cropColorAt(x, y, z));
scene.add(cropMesh.group);

// Módulos de juego: se crean al pulsar Jugar, cuando el mundo ya es el definitivo
// (partida guardada, mundo nuevo o el del amigo).
interface Game {
  village: Village;
  family: Family;
  crafting: Crafting;
  shop: Shop;
  monsters: Monsters;
  dragon: ZombieDragon;
  season: SeasonEvents;
  seasonal: SeasonalCharacters | null;
  bestiary: Bestiary;
  animals: Animals;
  shippingBin: ShippingBin;
  chapters: Chapters;
  treasures: Treasures | null;
  helpers: Helpers | null;
  bosses: Bosses | null;
  structures: StructuresSave | null;
  granja: Granja;
}
let game: Game | null = null;
let gameSeed = world.seed;

function buildGame(save: SaveData | null, guest: boolean): Game {
  const extras = save?.extras ?? {};
  // En partida de un amigo, aldea, corral, cofres, estructuras, temporada y portales llegan con el mundo.
  const meta = guest ? (net.hostMeta as {
    structures?: unknown; seasonal?: unknown; portals?: unknown; village?: unknown; animals?: unknown; chests?: unknown;
  } | null) : null;
  const shop = new Shop(ctx);
  // v0.9: aldea, estructuras, temporada y portales de capítulos son la «base» del mundo: se rehacen
  // igual con la semilla en el anfitrión y en el invitado, y solo se guardan o envían los cambios del jugador.
  let village: Village;
  let chapters: Chapters;
  world.beginBaseline();
  try {
    village = new Village(ctx, (id) => shop.open(id), guest ? meta?.village : extras.village);
    buildStructures(ctx, gameSeed);
    buildSeasonal(ctx, gameSeed);
    chapters = new Chapters(ctx, (choice) => void playChapter(choice));
    chapters.build();
    expeditionPortal.place();
    // Diversión: estrellas escondidas con sus pruebas (también son base del mundo) y muebles.
    fun.attachWorld(gameSeed, guest, guest ? (meta as { fun?: unknown } | null)?.fun : extras.fun);
    minis.attachWorld(gameSeed, guest);
  } finally {
    world.endBaseline();
  }
  const structures: StructuresSave | null = guest ? null : serializeStructures(ctx);
  const g: Game = {
    village,
    shop,
    structures,
    treasures: new Treasures(ctx, treasureList),
    helpers: new Helpers(ctx, spawnPoints),
    // Los jefes de las dimensiones son ahora los gigantes cooperativos (src/bosses/).
    bosses: new Bosses(ctx, spawnPoints),
    family: new Family(ctx),
    crafting: new Crafting(ctx, (block) => hotbar.select(PLACEABLE.indexOf(block))),
    monsters: new Monsters(ctx),
    dragon: new ZombieDragon(ctx),
    season: new SeasonEvents(ctx),
    seasonal: new SeasonalCharacters(ctx),
    bestiary: new Bestiary(ctx),
    animals: new Animals(ctx, guest ? meta?.animals ?? null : undefined),
    shippingBin: new ShippingBin(ctx),
    chapters,
    granja: null as unknown as Granja,
  };
  if (save && !guest) {
    village.deserialize(extras.village);
    g.family.deserialize(extras.family);
    g.crafting.chests.deserialize(extras.chests);
    g.treasures?.deserialize(extras.treasures);
    g.helpers?.deserialize(extras.helpers);
    g.bosses?.deserialize(extras.bosses);
    if (extras.seasonal) g.seasonal?.deserialize(extras.seasonal);
    g.animals.deserialize(extras.animals);
    g.shippingBin.deserialize(extras.shippingBin);
  }
  if (guest) {
    g.crafting.chests.deserialize(meta?.chests);
    if (meta?.seasonal) g.seasonal?.deserialize(meta.seasonal);
  }
  // Granja y minerales (v0.8): cuevas, picos, horno, estaciones, pesca, encargos, amistad y guía.
  g.granja = new Granja(ctx, { crops, farming, family: g.family, guest, play: (s) => audio.play(s),
    closeBackpack: () => { if (g.crafting.isOpen) g.crafting.toggleBackpack(); } }, guest ? null : extras.granja);
  placeHooks.add((x, y, z, b) => g.granja.onPlaced(x, y, z, b));
  g.granja.fishing.onCatch = () => fun.event('fish');
  // Un solo tablón en la aldea: encargos de la granja y retos de mates en dos pestañas.
  learning.boardInVillage = true;
  g.granja.village.mathBoard = { label: () => learning.boardLabel(), ready: () => learning.boardReady(), open: () => learning.openBoardChallenge() };
  g.granja.village.festBoard = { render: (section, close) => festivals.renderBoard(section, close) };
  applyArmor(ctx);
  inventory.onChange(() => applyArmor(ctx));
  // Multijugador: el anfitrión mueve monstruos y animales y guarda los cofres. El invitado ve copias.
  entitySync.attach({ ctx, monsters: g.monsters, bestiary: g.bestiary, animals: g.animals, chests: g.crafting.chests }, guest);
  // Sitios descubiertos del mapa: en partida de un amigo empiezan de cero y no se guardan.
  mapView.deserialize(guest ? null : extras.discovered);
  return g;
}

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
let tutorial: Tutorial | null = null;
let isGuest = false;
const remotePlayers = new RemotePlayers();
scene.add(remotePlayers.group);
const netStatus = document.getElementById('net-status')!;
const net: Net = new Net(
  world,
  () => (playing ? { x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: player.yaw, d: game?.dragon.syncPose() } : null),
  remotePlayers,
  (message) => (netStatus.textContent = message),
);
const entitySync = new EntitySync(net, remotePlayers);
// Diversión (src/fun/): mascota, estrellas, carreras de dragón, ropa, muebles y álbum.
const fun = new Fun(ctx, { net, remotePlayers, sfxVolume: () => (audio.getMode() === 'mute' ? 0 : audio.getSfxVolume()), canPlay: (): boolean => !blocked(),
  // Montar la mascota: no en luchas, capítulos ni minijuegos, ni a la vez que el gran dragón.
  canRide: (): boolean => playing && !fighting && !inChapter && !dimensions.busy && !ctx.mount?.active && !isCapturing(ctx) });
entitySync.onFun = (message, from) => fun.receive(message, from);
// Modo pacífico y dificultad desde «Más»: en partida compartida vale para todos y se guarda con el mundo.
const rules = new SharedRules({
  settings, shared: () => net.isGuest || net.isHost || familia.active, myName: () => myName(), send: (m) => fun.sendEvent(m),
});
fun.incoming.add((_id, m) => { if (m.t === 'funx' && 'dif' in m) rules.receive(m); });
// Fiestas de la aldea por estación (src/festivals/): calendario, aviso, decoración, música y minijuegos.
const festivals = new Festivals({ fun, family: () => game?.family ?? null, play: (s) => audio.play(s), inMainWorld: () => dimAt(player.pos.x) === Dim.Main, canPlay: (): boolean => !blocked() });
chapterExtras.push({ id: 'fest', label: () => festivals.bookLabel(), run: () => festivals.open() });
// Minijuegos v2 (src/mini/): Olimpiada del cole, aventuras encadenadas y minijuegos nuevos en el libro.
const minis = new Minis({
  ctx, renderer, net, remotePlayers, fun, sound: (s) => audio.play(s), playerName: () => myName(),
  mathLevel: () => loadLearnProfile().level, family: (k) => family(k as FamilyEventKind),
  play: (id) => { const [mini, arg] = id.split(':'); void playChapter({ kind: 'mini', level: 1, id: arg ? `${mini}:${arg}` : mini }); },
});
mountMinis(minis);
setChapterExtras(() => minis.entries().map((m) => [`${m.emoji} ${m.title}`, { kind: 'mini', level: 1, id: m.id }, !m.needsFriends || minis.api.net.active]));
// Jefes gigantes en equipo (src/bosses/) y museo de la aldea (src/museum/).
const giants = new GiantBosses({ fun, family: () => game?.family ?? null, canPlay: (): boolean => !blocked() });
const museum = new Museum({ fun, canPlay: (): boolean => !blocked() });
// El anfitrión monta su partida antes de mandar el mundo: así el amigo recibe aldea y estructuras
// aunque se una antes de que el anfitrión pulse Entrar.
net.beforeSend = () => {
  if (!game && !net.isGuest && loadedSave !== undefined) game = buildGame(loadedSave, false);
};
// El invitado genera el mundo con esta semilla y solo recibe la diferencia.
net.getBaseSeed = () => gameSeed;
net.resetWorld = (seed) => world.reset(seed, gensFor(seed));
// Invitado que se vuelve a unir con la partida montada: la base del mundo (aldea, portales) se conserva.
net.keepBaseline = () => !!game && playing;
// Dimensiones por portal (v0.9): viajar es ir a otra banda del mismo mundo.
const dimensions = new DimensionManager(ctx, { worlds: () => currentGens(gameSeed).dims, scope: () => `${isGuest ? 'guest' : 'local'}:${gameSeed}` });
const atmosphere = new DimensionAtmosphere(scene, hemi, sun, clouds.mesh);
// Enganches para minijuegos: entrar en castillos, pirámides, templos, barcos, mazmorras y dimensiones (docs/MUNDOS.md).
const worldHooks = new WorldHooks(() => currentGens(gameSeed));
worldHooks.onEnterDimension((dim, previous) => window.dispatchEvent(new CustomEvent('apolis-dimension', { detail: { dim, previous } })));
// Mi barrio: zona real privada, solo con cuenta permitida (paquete en Firestore, nada en el repositorio).
const barrio = new Barrio(ctx);
// Expedición: portal especial a una bahía con aspecto realista (src/expedition/, se carga al entrar).
const expeditionPortal = new ExpeditionPortal(ctx, () => void playChapter({ kind: 'expedition', level: 1 }));
// Cielo de cada dimensión (v0.9.1, src/render/SkyEnv.ts): degradado, sol o luna y ceniza, copos o esporas.
// En el mundo principal manda el cielo de siempre (día y noche, temporada y calidad).
const skyEnv = new SkyEnv(scene, new THREE.Fog(0, 1, 2));
skyEnv.group.visible = false;
scene.add(skyEnv.group);
dimensions.onChange((_d, env) => {
  atmosphere.set(_d, env);
  const own = _d !== Dim.Main && _d !== Dim.Home && _d !== Dim.Park;
  skyEnv.group.visible = own;
  if (own) skyEnv.apply(_d, 1);
});
net.getMeta = () => (game ? {
  structures: game.structures, seasonal: game.seasonal?.serialize(), portals: game.chapters.serialize(),
  village: { placement: game.village.serialize().placement }, animals: game.animals.serialize().origin,
  chests: game.crafting.chests.serialize(), fun: fun.serialize(), dif: settings.difficulty,
} : null);

// Banderas: una por jugador, se ven y se mueven en todos los móviles de la partida.
const flags = new Flags();
scene.add(flags.group);
net.attachFlags(flags);
const showGoButton = mountFlagButtons(
  document.getElementById('tools')!,
  () => {
    if (!playing) return;
    const placed = net.placeFlag(Math.floor(player.pos.x), Math.floor(player.pos.y), Math.floor(player.pos.z));
    if (placed) health.say('Has puesto tu bandera');
  },
  () => {
    const flag = flags.get(net.myName);
    if (!playing || !flag || ctx.mount?.active) return;
    // Si alguien ha construido encima, se sube hasta el primer hueco libre.
    let y = flag.y;
    while (y < world.surfaceHeight(flag.x, flag.z) && (world.isSolid(flag.x, y, flag.z) || world.isSolid(flag.x, y + 1, flag.z))) y++;
    player.pos.set(flag.x + 0.5, y, flag.z + 0.5);
    player.vel.set(0, 0, 0);
  },
);
flags.onChange = () => showGoButton(flags.get(net.myName) !== null);

// Mapa (v0.8): minimapa, botón 🗺️ y mapa grande con jugadores, banderas, aldea, portales y sitios descubiertos.
const mapView = new MapView({
  world, player, remotePlayers, flags, ctx,
  me: () => ({ name: net.myName, color: net.myColor }),
  portals: () => game?.chapters.serialize() ?? [],
});
// Mapa del mundo entero y de las dimensiones (v0.9.1).
mapView.attachDimensions(new DimensionMap({
  world, player, remotePlayers: { list: () => remotePlayers.list() },
  me: () => ({ name: net.myName }), dimensions: () => currentGens(gameSeed).dims,
}));

// Lucha: punto único. Más adelante elegirá al azar entre FightMode y otro estilo (EnergyFight).
interface FightOpts {
  enemyName: string;
  enemyColor: string;
  enemyLevel: 1 | 2 | 3 | 4;
  onWin: () => void;
}
// Las luchas se bajan la primera vez que hacen falta (no se usan al arrancar).
let fightMode: FightMode | null = null;
let energyFight: EnergyFight | null = null;
let fighting = false;

const fightBtn = document.createElement('button');
fightBtn.id = 'btn-fight';
fightBtn.type = 'button';
fightBtn.textContent = '⚔️ ¡Luchar!';
fightBtn.hidden = true;
addContextButton(ctx.hud, fightBtn);
let fightTarget: FightOpts | null = null;
let fightCheckTimer = 0;
fightBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  if (fightTarget) void startFight(fightTarget);
});

function myName(): string {
  try {
    return playerName(localStorage.getItem('apolis.playerName') ?? '');
  } catch {
    return 'Explorador';
  }
}

async function startFight(opts: FightOpts): Promise<void> {
  if (fighting) return;
  fighting = true;
  fun.ride.stop();
  fightBtn.hidden = true;
  audio.setMood('fight');
  audio.setWalking(0, true, 'grass');
  try {
    const base = { enemyName: opts.enemyName, enemyColor: opts.enemyColor, playerName: myName(), playerColor: '#4d947c', dim: dimAt(player.pos.x) };
    // Al azar entre lucha clásica y lucha de energía. El nivel 4 (Baltasar) siempre es de energía.
    const level = opts.enemyLevel;
    const result = level === 4 || Math.random() < 0.5
      ? await (energyFight ??= new (await import('./fight/EnergyFight')).EnergyFight()).start({ ...base, enemyLevel: level })
      : await (fightMode ??= new (await import('./fight/FightMode')).FightMode()).start({ ...base, enemyLevel: level });
    fun.event(`fight:${result}:${opts.enemyName}`);
    if (result === 'win') {
      opts.onWin();
      family('fightWin');
    }
    if (result === 'lose') {
      // Perder casi no cuesta nada: una moneda como mucho.
      if (inventory.count('coins') > 0) takeFromInventory(inventory, 'coins', 1);
      health.say('¡Casi! Vuelve cuando quieras');
      family('fightLose');
    }
  } finally {
    fighting = false;
  }
}

// Gran premio por ganar a un jefe.
function bossPrize(level: number): void {
  const extras = ['sword', 'armor_helmet', 'armor_chest', 'armor_legs', 'armor_boots'];
  const piece = extras[Math.floor(Math.random() * extras.length)];
  const coins = 30 + level * 10;
  inventory.add('coins', coins);
  inventory.add(Block.Gold, 2 + level);
  inventory.add(piece, 1);
  health.say(`¡Has ganado! ${coins} monedas, oro y un regalo`);
}

// Busca un jefe cerca cuatro veces por segundo (no cada frame).
function checkFightTarget(dt: number): void {
  if ((fightCheckTimer -= dt) > 0 || !game) return;
  fightCheckTimer = 0.25;
  const g = game;
  fightTarget = null;
  if (!ctx.mount?.active && !isCapturing(ctx)) {
    const boss = g.bosses?.nearby();
    if (boss) {
      fightTarget = {
        enemyName: boss.name, enemyColor: boss.color, enemyLevel: boss.level,
        onWin: () => {
          g.bosses?.defeat(boss.index);
          bossPrize(boss.level);
        },
      };
    } else if (g.seasonal?.nearest(player.pos, 3)) {
      const f = g.seasonal.nearest(player.pos, 3)!;
      fightTarget = {
        enemyName: f.name, enemyColor: f.color, enemyLevel: f.level,
        onWin: () => {
          g.seasonal?.markDefeated(f.id);
          f.reward.forEach((r) => inventory.add(r.item as never, r.count));
          health.say(`¡Has ganado a ${f.name}!`);
        },
      };
    } else if (g.dragon.bossNear(20)) {
      // El dragón da vueltas a unos 17 bloques: con 10 el botón solo salía un segundo, justo antes de pillarte.
      fightTarget = {
        enemyName: 'el Dragón zombi', enemyColor: '#677e68', enemyLevel: 3,
        onWin: () => {
          g.dragon.defeatBoss();
          bossPrize(3);
        },
      };
    }
  }
  fightBtn.hidden = !fightTarget;
}

// Con una tienda, la mochila o la caja de venta abiertas el jugador no se mueve ni rompe bloques.
// Capítulos de otros géneros. El mundo se congela mientras se juega uno.
let inChapter = false;
const ORE_LOOT: Record<string, Block> = {
  coal: Block.CoalOre, copper: Block.CopperOre, iron: Block.IronOre, gold: Block.GoldOre,
  lapis: Block.LapisOre, red_gem: Block.RedOre, diamond: Block.DiamondOre,
};
// Modos extra (v0.6): la búsqueda del tesoro se juega en el mundo, se actualiza con modeTickers.
const modeTickers = new Set<(dt: number) => void>();
let treasureHunt: import('./modes/TreasureHunt').TreasureHunt | null = null;
async function startTreasureHunt(resume: boolean): Promise<void> {
  if (resume && !localStorage.getItem('apolis.treasureHunt')) return;
  const { TreasureHunt } = await import('./modes/TreasureHunt');
  treasureHunt ??= new TreasureHunt(ctx, modeTickers, net, remotePlayers);
  if (resume) treasureHunt.resume();
  else treasureHunt.start();
}
// Búsqueda del tesoro compartida en multijugador (v0.7).
entitySync.onHunt = (message, from) => {
  if (!playing || (!treasureHunt && message.a === 'sync')) return;
  void import('./modes/TreasureHunt').then(({ TreasureHunt }) => {
    treasureHunt ??= new TreasureHunt(ctx, modeTickers, net, remotePlayers);
    treasureHunt.receive(message, from);
  }).catch(() => {});
};
// Retos de construcción (v0.7): se juegan en el mundo y miran los bloques que pone este jugador.
const placeHooks = new Set<(x: number, y: number, z: number, b: Block) => void>();
let buildChallenges: import('./modes/BuildChallenges').BuildChallenges | null = null;
async function startBuildChallenges(openMenu: boolean): Promise<void> {
  const { BuildChallenges } = await import('./modes/BuildChallenges');
  buildChallenges ??= new BuildChallenges(ctx, modeTickers, placeHooks, (s) => audio.play(s));
  if (openMenu) buildChallenges.openMenu();
}
async function playChapter(choice: ChapterChoice): Promise<void> {
  if (inChapter || fighting || !game) return;
  if (choice.kind === 'treasure') return startTreasureHunt(false);
  if (choice.kind === 'build') return startBuildChallenges(true);
  if (choice.kind === 'mini' && !minis.entries().some((m) => m.id === choice.id?.split(':')[0])) return;
  inChapter = true;
  audio.setWalking(0, true, 'grass');
  // Cada capítulo con su música (al volver, updateMood pone la del mundo).
  audio.setMood(choice.kind === 'mines' ? 'dungeon' : choice.kind === 'race' ? 'fight' : choice.kind === 'rpg' ? 'village' : 'day');
  fightBtn.hidden = true;
  if (document.pointerLockElement) document.exitPointerLock();
  const touchEl = document.getElementById('touch');
  ctx.hud.style.visibility = 'hidden';
  if (touchEl) touchEl.style.visibility = 'hidden';
  try {
    if (choice.kind === 'mini') {
      const [mini, arg] = (choice.id ?? '').split(':');
      await minis.play(mini, arg);
    } else if (choice.kind === 'mines') {
      const { playMines } = await import('./chapters/Mines');
      const pick = minesPickaxe(inventory);
      const res = await playMines({ startFloor: 1, hasPickaxe: pick, playerColor: '#4d947c' });
      for (const [id, n] of Object.entries(res.loot)) inventory.add(ORE_LOOT[id] ?? id, n);
      health.say(res.result === 'fainted' ? '¡Uf! Te sacaron de la mina' : `Has llegado al piso ${res.deepestFloor}`);
    } else if (choice.kind === 'race') {
      const { playRace } = await import('./modes/Race');
      const res = await playRace(renderer, '#4d947c');
      if (res.coins > 0) inventory.add('coins', res.coins);
      health.say(res.message);
    } else if (choice.kind === 'platform') {
      const { playPlatformer } = await import('./chapters/Platformer');
      const level = Math.max(1, Math.min(3, choice.level)) as 1 | 2 | 3;
      const res = await playPlatformer(renderer, { level, playerColor: '#4d947c' });
      if (res.coins > 0) inventory.add('coins', res.coins);
      if (res.result === 'win') {
        const p = loadProgress();
        if (level > p.platform) saveProgress({ ...p, platform: level });
        // Premio por llegar a la meta aunque no se cojan monedas (como en la carrera).
        inventory.add('coins', 5);
        health.say(`¡Nivel ${level} superado! ${res.coins + 5} monedas`);
        family('chapter');
      }
    } else if (choice.kind === 'expedition') {
      const { playExpedition } = await import('./expedition/Expedition');
      const res = await playExpedition(renderer);
      if (res.coins > 0) inventory.add('coins', res.coins);
      res.events.forEach((e) => fun.event(e));
      health.say(res.coins > 0 ? `${res.message} (+${res.coins} monedas)` : res.message);
      if (res.completed) family('chapter');
    } else {
      const { playRpg } = await import('./chapters/Rpg');
      const chapter = (choice.level >= 2 ? 2 : 1) as 1 | 2;
      const res = await playRpg({ chapter, heroName: myName(), heroes: ['hugo', 'iker'] });
      if (res.coins > 0) inventory.add('coins', res.coins);
      res.items.forEach((item) => inventory.add(item, 1));
      if (res.result === 'win') {
        const p = loadProgress();
        if (chapter > p.rpg) saveProgress({ ...p, rpg: chapter });
        health.say(`¡Aventura ${chapter} completada!`);
        family('chapter');
      }
    }
  } catch (error) {
    console.warn('Capítulo', error);
    health.say('No se pudo abrir el capítulo');
  } finally {
    renderer.setAnimationLoop(frame);
    ctx.hud.style.visibility = '';
    if (touchEl) touchEl.style.visibility = '';
    clock.getDelta();
    moodTimer = 0;
    inChapter = false;
  }
}

// Música según el momento: lucha, noche, aldea, Navidad o día.
let moodTimer = 0;
function updateMood(dt: number): void {
  if ((moodTimer -= dt) > 0) return;
  moodTimer = 1;
  const near = (key: string, r: number) => {
    const p = ctx.places.get(key);
    return !!p && Math.hypot(p.x - player.pos.x, p.z - player.pos.z) < r;
  };
  const xmas = near('xmas1', 22) || near('xmas2', 19) || near('xmas3', 19);
  const dungeon = player.pos.y < 10 || [1, 2, 3, 4].some((i) => near(`dungeon${i}`, 8));
  audio.setMood(festivals.mood() ?? (dungeon ? 'dungeon' : xmas ? 'christmas' : dayNight.isNight ? 'night' : near('village', 30) ? 'village' : 'day'));
}

// Retos de mates (src/learn/) y ayudas para niños (src/ui/KidUi.ts).
const learning = new Learning(ctx, { game: () => game, active: () => playing && !fighting && !inChapter && !tutorial?.active, sound: (s) => audio.play(s) });
fun.mathLock = (title, onOk) => {
  if (learning.isOpen) return true;
  void learning.pad.run({ title, intro: 'Esta estrella tiene un candado de números. ¡Resuelve el reto para cogerla!', count: 1,
    finish: () => { onOk(); return '¡Candado abierto!'; } });
  return true;
};
mapView.extraMarkers.add(() => fun.mapMarkers());
mapView.extraMarkers.add(() => [...giants.mapMarkers(), ...museum.mapMarkers()]);
mountKidUi({
  academy: () => learning.openAcademy(), chooseGrade: () => void learning.pad.chooseGrade(), isGuest: () => isGuest, settings: () => familia.openSettings(),
  rules: { get: () => rules.difficulty, set: (d) => rules.change(d), shared: () => net.isGuest || net.isHost || familia.active },
  exitToMenu: () => void exitToMenu(),
});
mountFullscreen();
const panelOpen = () => !!game && (game.crafting.isOpen || game.shop.isOpen || game.shippingBin.isOpen || mapView.isOpen || game.granja.isOpen || learning.isOpen || fun.isOpen || festivals.isOpen || museum.isOpen);
const blocked = () => !playing || !game || fighting || inChapter || dimensions.busy || dimensions.portals.isChoosing || !!game.chapters.isMenuOpen || panelOpen() || isCapturing(ctx) || !!ctx.mount?.active;
// Con cualquier menú o panel abierto (Más, Ajustes, mochila, tienda, mapa, libro, museo, retos, diálogos)
// nada quita vida. Health lo mira en su único punto de daño y da 1 s de gracia al cerrar.
const menuOpen = () => panelOpen() || !!game?.chapters.isMenuOpen ||
  !!document.querySelector('dialog[open], .chapter-menu:not([hidden]), .daily-overlay');
health.guard = menuOpen;

input.onSelect = (i) => {
  if (!panelOpen()) hotbar.select(i);
};
input.onBreak = () => {
  if (blocked()) return;
  const g = game!;
  const origin = player.eye();
  const dir = player.lookDir();
  const power = inventory.count('sword') > 0 ? 2 : 1;
  const coinsBefore = inventory.count('coins');
  if (giants.hitAt(origin, dir)) return;
  if (g.monsters.hitAt(origin, dir) || g.dragon.hitAt(origin, dir) || g.bestiary.hitAt(origin, dir, power)) {
    if (inventory.count('coins') > coinsBefore) fun.event('monster');
    return;
  }
  const hit = world.raycast(origin, dir, REACH);
  if (!hit) return;
  const b = world.get(...hit.hit);
  if (isCrop(b)) {
    const harvest = crops.harvest(...hit.hit);
    if (harvest) {
      audio.play('harvest');
      inventory.add(harvest.item, harvest.count);
      inventory.add(harvest.seed, 1);
      g.family.onHarvest();
      fun.event('harvest');
    }
    return;
  }
  if (!g.granja.breakBlock(...hit.hit, b)) return;
  world.set(...hit.hit, Block.Air);
  audio.play('break');
  tutorial?.notify('break');
  inventory.collectBlock(b);
  museum.onDig(...hit.hit, b);
  g.family.onBlockBroken();
  if (b === Block.DiamondOre) family('diamond');
  else if (RARE_ORES.has(b)) family('ore');
};
input.onPlace = () => {
  if (blocked()) return;
  const hit = world.raycast(player.eye(), player.lookDir(), REACH);
  if (!hit) return;
  const [hx, hy, hz] = hit.hit;
  if (tool === 'hoe') {
    audio.play('till');
    return farming.till(hx, hy, hz);
  }
  if (tool === 'can') {
    audio.play('water');
    game!.family.onWater();
    if (game!.granja.water(hx, isCrop(world.get(hx, hy, hz)) ? hy - 1 : hy, hz)) return;
    return farming.water(hx, isCrop(world.get(hx, hy, hz)) ? hy - 1 : hy, hz);
  }
  if (tool === 'seeds') {
    if (crops.plant(crops.selectedType, hx, hy, hz)) audio.play('place');
    return;
  }
  const [x, y, z] = hit.prev;
  if (player.overlapsBlock(x, y, z)) {
    // Poner bloque justo donde estás mirando abajo: subes un bloque y queda debajo (torres fáciles, sin saltar a la vez).
    const fy = Math.floor(player.pos.y + 0.01);
    if (y !== fy || x !== Math.floor(player.pos.x) || z !== Math.floor(player.pos.z)) return;
    if (world.isSolid(x, y + 2, z) || world.isSolid(x, y + 3, z)) return;
    player.pos.y = y + 1.001;
    player.vel.y = Math.max(0, player.vel.y);
    if (player.overlapsBlock(x, y, z)) return;
  }
  // Se guarda antes de gastarlo: al poner el último, la barra salta a otro bloque.
  const block = hotbar.block;
  if (!inventory.remove(block, 1)) return;
  world.set(x, y, z, block);
  placeHooks.forEach((hook) => hook(x, y, z, block));
  audio.play('place');
  tutorial?.notify('place');
  family('place');
};
// Tecla E: mochila en PC.
addEventListener('keydown', (e) => {
  if (e.code === 'KeyE' && !e.repeat && playing && game && !fighting && !game.shop.isOpen) game.crafting.toggleBackpack();
});
// Al dormir, la familia se entera de la hora a la que te acuestas.
const sleepNow = dayNight.sleep.bind(dayNight);
dayNight.sleep = () => {
  game?.family.onSleep(dayNight.hour);
  sleepNow();
};

// Guardado en el dispositivo (solo partida propia, no la de un amigo).
// Cada formato de mundo usa su propia ranura: las partidas antiguas no se borran nunca.
// Las partidas de v0.8 y anteriores (mundo256, default) se convierten al abrirlas (src/save/Legacy.ts).
// Si el móvil ya tiene un mundo de v0.9, el antiguo se juega en su propia ranura (Ajustes, Mundos de este móvil).
const SAVE_SLOT = (() => {
  try { return sessionStorage.getItem('apolis.slot') === 'antiguo' ? OLD_PLAY_SLOT : 'mundo1024'; } catch { return 'mundo1024'; }
})();
const saveGame = new SaveGame();
const collect = (): SaveData => {
  const g = game;
  const pos = g ? g.dragon.getSavePosition() : player.pos;
  const extras: Record<string, unknown> = {
    time: dayNight.serialize(), farming: farming.serialize(), crops: crops.serialize(), inventory: inventory.serialize(),
  };
  if (g) {
    extras.village = g.village.serialize();
    extras.family = g.family.serialize();
    extras.chests = g.crafting.chests.serialize();
    extras.structures = g.structures;
    extras.treasures = g.treasures?.serialize();
    extras.helpers = g.helpers?.serialize();
    extras.bosses = g.bosses?.serialize();
    if (g.seasonal) extras.seasonal = g.seasonal.serialize();
    extras.animals = g.animals.serialize();
    extras.shippingBin = g.shippingBin.serialize();
    extras.portals = g.chapters.serialize();
    extras.discovered = mapView.serialize();
    extras.granja = g.granja.serialize();
    extras.fun = fun.serialize();
  }
  extras.flags = flags.serialize();
  extras.difficulty = settings.difficulty;
  return {
    version: 1,
    seed: gameSeed,
    world: world.exportDiff(),
    player: { x: pos.x, y: pos.y, z: pos.z, yaw: player.yaw, pitch: player.pitch },
    extras,
  };
};
let stopAuto: () => void = () => {};
// undefined mientras se lee el guardado, null si no hay.
let loadedSave: SaveData | null | undefined = undefined;
let savedGame: Promise<SaveData | null> = loadLocal(saveGame, SAVE_SLOT).then((s) => {
  // Si ya estás en la partida de un amigo, tu guardado no pisa su mundo.
  if (!s || net.isGuest) return (loadedSave = null);
  applySave(s);
  return s;
}).catch(() => (loadedSave = null));
// Pone una partida guardada en el mundo (la del móvil o, con cuenta, la del mundo de la familia).
function applySave(s: SaveData): void {
  loadedSave = s;
  // Semilla del guardado y cambios del jugador. La base (aldea, estructuras) se rehace al montar la partida.
  world.reset(s.seed, gensFor(s.seed));
  world.importDiff(s.world);
  flags.deserialize(s.extras.flags);
  farming.deserialize(s.extras.farming);
  crops.deserialize(s.extras.crops);
  inventory.deserialize(s.extras.inventory);
  dayNight.deserialize(s.extras.time);
  player.pos.set(s.player.x, s.player.y, s.player.z);
  player.yaw = s.player.yaw;
  player.pitch = s.player.pitch;
  gameSeed = s.seed;
}
saveGame.mountNewWorldButton(async () => {
  stopAuto();
  // El mundo nuevo no debe traer de vuelta el mundo antiguo convertido.
  markMigrated();
  await saveGame.remove(SAVE_SLOT);
  location.reload();
});

const startEl = document.getElementById('start')!;
const lobby = new Lobby(startEl, net, async () => {
  // Pantalla completa primero: el navegador solo lo permite justo después de pulsar.
  // Sin fijar la orientación: el niño puede jugar en horizontal o en vertical.
  if (input.isTouch) {
    if (autoFullscreen()) enterFullscreen();
  } else {
    renderer.domElement.requestPointerLock();
  }
  isGuest = net.isGuest;
  // En la partida de otro manda la dificultad del anfitrión.
  if (isGuest) rules.adopt((net.hostMeta as { dif?: unknown } | null)?.dif);
  const save = await savedGame;
  if (isGuest) gameSeed = net.seed;
  game ??= buildGame(isGuest ? null : save, isGuest);
  if (isGuest || !save) spawn();
  // En el mundo de la familia el móvil guarda una copia aparte: su mundo propio no se toca.
  if (!isGuest) stopAuto = saveGame.startAutoSave(familia.active ? 'familia' : SAVE_SLOT, collect);
  // El invitado no guarda ni puede borrar su propio mundo desde la partida del amigo.
  if (isGuest || familia.active || SAVE_SLOT === OLD_PLAY_SLOT) document.getElementById('new-world-btn')?.setAttribute('hidden', '');
  flags.onChange?.();
  inventory.creative = settings.mode === 'creative';
  refreshCounts();
  startEl.hidden = true;
  playing = true;
  // Tutorial solo la primera vez (?tutorial lo repite para probarlo).
  if (new URLSearchParams(location.search).has('tutorial')) localStorage.removeItem('apolis.tutorial');
  if (!tutorialDone()) tutorial = new Tutorial(ctx, input.isTouch);
  if (!isGuest) void startTreasureHunt(true).catch(() => {});
  if (localStorage.getItem('apolis.buildChallenge')) void startBuildChallenges(false).catch(() => {});
  dailyReward.arm();
  fun.start();
  festivals.start();
  familia.entered();
});
// Selector de modo y dificultad dentro de la pantalla de inicio, debajo del nombre.
mountSettings(startEl.querySelector('[data-choices]') ?? startEl, settings);

// Online (v0.8): cuenta de Google, guardado en la nube, amigos y partidas por internet con relé.
// Solo si hay configuración de Firebase (src/online/firebaseConfig.ts). Sin ella todo sigue como antes.
lobby.players = () => [net.myName, ...remotePlayers.list().map((p) => p.name)];
const online = mountOnline(startEl, lobby, SAVE_SLOT, {
  nick: () => myName(),
  currentSave: async () => (playing && !isGuest && game && !familia.active ? collect() : loadLocal(saveGame, SAVE_SLOT)),
  writeLocalSave: (data) => saveGame.save(SAVE_SLOT, data),
  playingOwn: () => playing && !isGuest,
  playing: () => playing,
  onRelay: () => {
    net.onProgress?.('Conectando por otro camino…', null);
    netStatus.textContent = 'Conectando por otro camino…';
    window.setTimeout(() => { if (netStatus.textContent === 'Conectando por otro camino…') netStatus.textContent = ''; }, 6000);
  },
});
void online.ready.then((svc) => {
  if (svc) {
    net.peerFactory = (id) => svc.makePeer(id, net.defaultPeerFactory);
    net.accountReady = () => svc.signedIn;
  }
  minis.attachOnline(svc);
  barrio.attach(svc);
});
// Mundo de la familia (v0.8.5, src/familia/): con la cuenta se entra solo en el mundo compartido. Y Ajustes.
const familia = mountFamilia({
  net, lobby, startEl, online: online.ready, world, player, inventory, flags, dayNight,
  game: () => game, collect, playing: () => playing, calm: () => !blocked(), spawn, say: (text) => health.say(text),
  useSave: async (s) => {
    await savedGame;
    applySave(s);
    // El mundo de la familia lleva su propia dificultad (la cambia cualquiera desde «Más»).
    rules.adopt(s.extras.difficulty);
    savedGame = Promise.resolve(s);
  },
  saveGame, localSlot: SAVE_SLOT, audio, input, renderer, chooseGrade: () => void learning.pad.chooseGrade(),
  promote: () => {
    if (!playing || !game || !isGuest) return false;
    isGuest = false;
    entitySync.promote();
    // Copia en el móvil como la de cualquier anfitrión de la familia.
    stopAuto();
    stopAuto = saveGame.startAutoSave('familia', collect);
    return true;
  },
});

// Salir al menú principal (menú «Más»). Volver sin recargar exigiría deshacer la partida montada (aldea,
// dimensiones, red), así que se guarda todo y se recarga limpio en la pantalla de inicio.
let exiting = false;
async function exitToMenu(): Promise<void> {
  if (exiting) return;
  exiting = true;
  health.say('Guardando…');
  const timeout = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
  try {
    stopAuto();
    if (familia.active) {
      // Guarda el mundo de la familia en la nube y deja la sala: si eras el anfitrión, otro toma el relevo.
      await Promise.race([familia.leaveToMenu(), timeout(8000)]);
    } else {
      await familia.leaveToMenu();
      if (playing && !isGuest && game) {
        // Deja terminar un autoguardado en marcha y guarda lo último.
        await timeout(300);
        await saveGame.save(SAVE_SLOT, collect()).catch(() => {});
        const svc = await online.ready;
        if (svc?.signedIn) await Promise.race([svc.syncNow(), timeout(6000)]);
      }
      net.close();
    }
  } finally {
    location.reload();
  }
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const clock = new THREE.Clock();
let nextRetention = 0;
const lastPos = new THREE.Vector3();
const flyVel = new THREE.Vector3();
// Arranque (v0.9.2): con la pantalla de inicio delante no se dibuja nada (no se ve) y el mundo se prepara
// cuando ya se sabe cuál es (guardado leído), así al pulsar Jugar ya está casi listo.
function startFrame(): void {
  if (loadedSave === undefined) return;
  world.prefetch([player.pos], worldMesh.viewRadius, 2);
  worldMesh.update(player.pos, 4);
}
function frame(): void {
  if (inChapter) {
    atmosphere.restore();
    skyEnv.group.visible = false;
    return;
  }
  if (!playing && !startEl.hidden) {
    clock.getDelta();
    startFrame();
    return;
  }
  const dt = Math.min(clock.getDelta(), 0.05);
  if (skyEnv.group.visible) skyEnv.update(dt, camera.position);
  const g = game;
  // En lucha el mundo se congela. Con un panel abierto solo se para el jugador.
  const active = playing && !!g && !fighting && !dimensions.busy;
  if (active) {
    input.poll();
    const look = input.consumeLook();
    const still = panelOpen() || isCapturing(ctx) || dimensions.portals.isChoosing;
    if (!still) {
      player.yaw -= look.dx * 0.0025;
      player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch - look.dy * 0.0025));
    }
    if (!ctx.mount?.active) {
      const wasOnGround = player.onGround;
      player.update(dt, still ? 0 : input.moveX, still ? 0 : input.moveZ, !still && input.jump);
      // Caer al vacío en las Islas del Cielo devuelve a la llegada sin daño.
      if (dimensions.recoverSky()) player.landingSpeed = 0;
      // Daño por caída: más de 3 bloques de altura, salvo si cae al agua.
      if (wasOnGround && !player.onGround && player.vel.y > 0) audio.play('jump');
      else if (!wasOnGround && player.onGround && player.landingSpeed > 4) audio.play('land');
      const under = world.get(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z));
      const feetIn = world.get(Math.floor(player.pos.x), Math.floor(player.pos.y), Math.floor(player.pos.z));
      audio.setWalking(Math.hypot(player.vel.x, player.vel.z), player.onGround,
        feetIn === Block.Water ? 'water' : SURFACE[under] ?? 'grass');
      if (player.landingSpeed > 0) {
        const fall = (player.landingSpeed * player.landingSpeed) / 50;
        const feet = world.get(Math.floor(player.pos.x), Math.floor(player.pos.y), Math.floor(player.pos.z));
        if (fall > 3.5 && feet !== Block.Water) health.damage(Math.floor(fall - 3));
        if (fall > 6 && feet !== Block.Water) family('fall');
        player.landingSpeed = 0;
      }
    }
    health.update(dt);
    dayNight.update(dt);
    // Dragón después del día y la noche: cambia el cielo cuando vuela muy alto.
    g.dragon.setControls(input.moveX, still ? 0 : input.moveZ, input.jump);
    g.dragon.update(dt);
    if (ctx.mount?.active) player.pos.copy(ctx.mount.position);
    g.monsters.update(dt);
    g.village.update(dt);
    g.treasures?.update(dt);
    g.helpers?.update(dt);
    g.bosses?.update(dt);
    g.season.update(dt);
    g.seasonal?.update(dt);
    g.bestiary.update(dt);
    g.animals.update(dt);
    g.shippingBin.update(dt);
    g.granja.update(dt, still || !!ctx.mount?.active);
    g.chapters.update(dt, !panelOpen() && !isCapturing(ctx));
    modeTickers.forEach((tick) => tick(dt));
    fun.update(dt);
    minis.update(dt, !panelOpen() && !isCapturing(ctx) && !g.chapters.isMenuOpen);
    checkFightTarget(dt);
    updateMood(dt);
    g.family.pauseTips = !!tutorial?.active;
    dailyReward.update(dt, !!tutorial?.active || inChapter || panelOpen());
    if (tutorial?.active) {
      if (g.crafting.isOpen) tutorial.notify('backpack');
      tutorial.update(dt);
    }
  }
  if (active) worldHooks.update(dt, player.pos);
  dimensions.update(dt, playing && !!g && !fighting, active && !panelOpen() && !isCapturing(ctx) && !ctx.mount?.active && !g?.chapters.isMenuOpen);
  barrio.update(dt, active, active && !panelOpen() && !isCapturing(ctx) && !g?.chapters.isMenuOpen);
  expeditionPortal.update(dt, active && !!g && !panelOpen() && !isCapturing(ctx) && !g.chapters.isMenuOpen);
  // v0.9: trozos cargados solo alrededor de los jugadores, generación con presupuesto por frame.
  const now = performance.now();
  const points = [player.pos, ...remotePlayers.list()];
  if (now >= nextRetention) {
    nextRetention = now + 500;
    world.keepAround(points, worldMesh.viewRadius);
  }
  // Volando (dragón) se generan antes las zonas que vienen por delante, para que no haya tirones.
  const step = Math.max(dt, 1e-3);
  flyVel.set((player.pos.x - lastPos.x) / step, 0, (player.pos.z - lastPos.z) / step);
  lastPos.copy(player.pos);
  const speed = flyVel.length();
  const ahead = speed > 6 && speed < 80
    ? [player.pos, { x: player.pos.x + flyVel.x * 1.6, z: player.pos.z + flyVel.z * 1.6 }]
    : [player.pos];
  world.prefetch(ahead, worldMesh.viewRadius, input.isTouch ? (ahead.length > 1 ? 3 : 2) : 4);
  worldMesh.update(player.pos, input.isTouch ? 4 : 6);
  if (clouds.mesh.visible) clouds.update(dt, player.pos);
  autoQuality.update(dt);
  atmosphere.apply();
  clockUi.update();
  cropMesh.update();
  remotePlayers.update(dt);
  entitySync.update(dt);
  flags.update(performance.now() / 1000);
  mapView.update(dt, playing && !!g && !fighting);

  camera.position.copy(player.eye());
  camera.lookAt(camera.position.clone().add(player.lookDir()));
  // La familia va después de la cámara: mueve los bocadillos y la sacude cuando Juncal se enfada.
  if (active) g.family.update(dt);

  const hit = active && !panelOpen() ? world.raycast(player.eye(), player.lookDir(), REACH) : null;
  highlight.visible = !!hit;
  if (hit) highlight.position.set(hit.hit[0] + 0.5, hit.hit[1] + 0.5, hit.hit[2] + 0.5);
  g?.crafting.update(dt, hit);

  // Tienda y mochila tapan toda la pantalla: sin dibujar el mundo detrás el móvil va suelto al deslizar y tocar.
  if (!(g && (g.crafting.isOpen || g.shop.isOpen))) renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);

// Solo para pruebas automáticas: ?debug expone algunas piezas en window.
if (new URLSearchParams(location.search).has('debug')) {
  Object.assign(window, { __apolis: { gens: () => currentGens(gameSeed), dimensions, barrio, expeditionPortal, worldHooks, startFight, playChapter, player, world, ctx, net, game: () => game, worldMesh, renderer, input, builds: () => buildChallenges, fun, festivals, minis, giants, museum,
    map: () => mapView,
    audioMood: () => (audio as unknown as { currentMood: string | null }).currentMood, hunt: () => treasureHunt } });
}
if (new URLSearchParams(location.search).has('prueba')) {
  Object.assign(window, { apolis: { world, player, net, flags, remotePlayers, entitySync, ctx, game: () => game, online: () => online.ready, familia, inventory } });
}

// PeerJS (partidas por wifi sin cuenta) se prepara cuando el juego ya ha arrancado.
addEventListener('load', () => { window.setTimeout(() => { void loadPeerJs().catch(() => {}); }, 3000); });

// Instalable (PWA): el service worker guarda el juego para abrirlo sin red tras la primera vez.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Más tarde que el arranque: la precarga no compite por la red 4G con la entrada al mundo.
  addEventListener('load', () => {
    window.setTimeout(() => { navigator.serviceWorker.register('./sw.js').catch(() => {}); }, 12000);
  });
}
