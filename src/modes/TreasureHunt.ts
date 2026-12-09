import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { Block } from '../world/blocks';
import { HEIGHT, SIZE_X, SIZE_Z, WATER_LEVEL } from '../world/World';
import type { GameMessage, Net } from '../net/Net';
import type { RemotePlayers } from '../net/RemotePlayers';

// Búsqueda del tesoro dentro del mundo: un cofre escondido, un mapa con una X y pistas
// que aparecen al acercarse. Solo mira el mundo alrededor del cofre, nunca entero.
// En multijugador la búsqueda es del anfitrión: el invitado recibe el mismo mapa y las mismas pistas
// y el primero que llega al cofre gana. Mensajes 'hunt' (campo a):
// sync y ask (invitado pide la búsqueda), start (anfitrión la reparte), found (invitado la ha encontrado),
// win (has ganado tú), lost (otro jugador ha ganado, n es su nombre) y stop (el anfitrión la abandona).

interface HuntSave {
  x: number;
  y: number;
  z: number;
  mx: number; // centro de la X del mapa (aproximado, no exacto)
  mz: number;
  hints: string[];
}

const SAVE_KEY = 'apolis.treasureHunt';
const COUNT_KEY = 'apolis.treasuresFound';
const MAP_CELLS = 64;
const MAP_PX = 192;
// Distancias a las que se desbloquea cada pista.
const HINT_AT = [80, 45, 20];

function checkHunt(raw: Partial<HuntSave> | null): HuntSave | null {
  if (!raw || ![raw.x, raw.y, raw.z, raw.mx, raw.mz].every((n) => Number.isFinite(n)) || !Array.isArray(raw.hints)) return null;
  if (![raw.x, raw.y, raw.z].every((n) => Number.isInteger(n))) return null;
  const hints = raw.hints.filter((h): h is string => typeof h === 'string').slice(0, 3).map((h) => h.slice(0, 80));
  if (hints.length !== 3) return null;
  return { x: raw.x!, y: raw.y!, z: raw.z!, mx: raw.mx!, mz: raw.mz!, hints };
}

function readSave(): HuntSave | null {
  try {
    return checkHunt(JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Partial<HuntSave> | null);
  } catch {
    return null;
  }
}

function writeSave(data: HuntSave | null): void {
  try {
    if (data) localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    else localStorage.removeItem(SAVE_KEY);
  } catch {
    // Sin guardado se puede jugar igual.
  }
}

function foundCount(): number {
  try {
    return Math.max(0, Number(localStorage.getItem(COUNT_KEY)) || 0);
  } catch {
    return 0;
  }
}

const PRIZES: Array<{ item: string | Block; count: number; label: string }> = [
  { item: 'sword', count: 1, label: 'una espada' },
  { item: 'armor_helmet', count: 1, label: 'un casco' },
  { item: 'armor_boots', count: 1, label: 'unas botas' },
  { item: Block.DiamondOre, count: 3, label: '3 diamantes' },
  { item: Block.Gold, count: 4, label: '4 bloques de oro' },
  { item: 'map', count: 1, label: 'un mapa del tesoro' },
];

export class TreasureHunt {
  private target: HuntSave | null = null;
  private readonly panel: HTMLDivElement;
  private readonly heat: HTMLSpanElement;
  private readonly hintLine: HTMLSpanElement;
  private readonly mapBox: HTMLDivElement;
  private readonly mapCanvas: HTMLCanvasElement;
  private readonly terrain = document.createElement('canvas');
  private area = { x0: 0, z0: 0, size: 1 };
  private unlocked = 0;
  private checkTimer = 0;
  private time = 0;
  private readonly marker = new THREE.Group();
  // Multijugador: el invitado ya ha avisado de que lo ha encontrado y espera respuesta.
  private claimed = false;
  // El cofre lo ha roto este jugador (no otro por la red).
  private brokenHere = false;

  constructor(
    private readonly ctx: GameContext,
    tickers: Set<(dt: number) => void>,
    private readonly net: Net | null = null,
    private readonly players: RemotePlayers | null = null,
  ) {
    this.panel = document.createElement('div');
    this.panel.className = 'hunt-panel';
    this.panel.hidden = true;
    this.panel.innerHTML = `
      <div class="hunt-text"><span class="hunt-heat"></span><span class="hunt-hint"></span></div>
      <button type="button" class="hunt-map-btn" aria-label="Mapa">🗺️</button>
      <button type="button" class="hunt-quit" aria-label="Abandonar">✖</button>`;
    this.heat = this.panel.querySelector('.hunt-heat')!;
    this.hintLine = this.panel.querySelector('.hunt-hint')!;
    this.mapBox = document.createElement('div');
    this.mapBox.className = 'hunt-map';
    this.mapBox.hidden = true;
    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.width = this.mapCanvas.height = MAP_PX;
    this.mapBox.appendChild(this.mapCanvas);
    this.terrain.width = this.terrain.height = MAP_CELLS;
    ctx.hud.append(this.panel, this.mapBox);
    injectStyles();

    const tap = (el: Element, fn: () => void) =>
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
    tap(this.panel.querySelector('.hunt-map-btn')!, () => this.toggleMap());
    tap(this.panel.querySelector('.hunt-quit')!, () => this.abandon());
    addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat && this.target) this.toggleMap();
    });

    // Brillo dorado encima del cofre: solo se ve de cerca.
    const glow = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.35, depthWrite: false }),
    );
    beam.position.y = 3;
    this.marker.add(glow, beam);
    this.marker.visible = false;
    ctx.scene.add(this.marker);

    tickers.add((dt) => this.update(dt));
    ctx.world.onChange((x, y, z, b, source) => {
      const t = this.target;
      if (t && source === 'local' && b !== Block.Chest && x === t.x && y === t.y && z === t.z) this.brokenHere = true;
    });
  }

  private get shared(): boolean {
    return !!this.net && (this.net.isHost || this.net.isGuest);
  }

  private send(message: Record<string, unknown>, to?: string): void {
    this.net?.sendGame({ t: 'hunt', ...message }, to);
  }

  private startMessage(): Record<string, unknown> {
    return { a: 'start', ...this.target! };
  }

  // Mensajes de la búsqueda compartida. from es quien lo manda (en el invitado, siempre el anfitrión).
  receive(message: GameMessage, from: string): void {
    const net = this.net;
    if (!net) return;
    if (net.isHost) {
      if ((message.a === 'sync' || message.a === 'ask') && this.target) this.send(this.startMessage(), from);
      else if (message.a === 'ask') this.start(this.players?.positionOf(from) ?? undefined);
      else if (message.a === 'found' && this.target && this.guestNear(from)) this.otherWon(from);
      return;
    }
    if (!net.isGuest) return;
    if (message.a === 'start') {
      const save = checkHunt(message as Partial<HuntSave>);
      if (!save) return;
      const same = this.target && this.target.x === save.x && this.target.y === save.y && this.target.z === save.z;
      if (same) return;
      this.begin(save);
      this.toggleMap(true);
      this.ctx.say('¡Busca el tesoro! Mira el mapa');
    } else if (message.a === 'win' && this.target) {
      this.win(true);
    } else if (message.a === 'lost' && this.target) {
      this.end();
      this.ctx.say(`¡${typeof message.n === 'string' ? message.n.slice(0, 16) : 'Tu amigo'} ha encontrado el tesoro!`);
    } else if (message.a === 'stop' && this.target) {
      this.end();
      this.ctx.say('Búsqueda terminada');
    }
  }

  // Seguridad: el anfitrión solo da el tesoro a un invitado que esté cerca del cofre (posición que le llega por red,
  // con margen por el retraso). Si no, el aviso no vale y la búsqueda sigue.
  private guestNear(from: string): boolean {
    const t = this.target!;
    const where = this.players?.positionOf(from);
    if (!where) return false;
    return Math.hypot(where.x - (t.x + 0.5), where.z - (t.z + 0.5)) < 8 && Math.abs(where.y - (t.y + 0.5)) < 8;
  }

  // Anfitrión: un invitado ha llegado primero al cofre.
  private otherWon(from: string): void {
    const t = this.target!;
    if (this.ctx.world.get(t.x, t.y, t.z) === Block.Chest) this.ctx.world.set(t.x, t.y, t.z, Block.Air);
    const name = this.players?.nameOf(from) ?? 'Tu amigo';
    this.end();
    for (const id of this.net!.guestIds) this.send(id === from ? { a: 'win' } : { a: 'lost', n: name }, id);
    this.ctx.say(`¡${name} ha encontrado el tesoro!`);
  }

  get active(): boolean {
    return !!this.target;
  }

  // Reanuda una búsqueda guardada si el cofre sigue en su sitio.
  resume(): boolean {
    const save = readSave();
    if (!save || this.ctx.world.get(save.x, save.y, save.z) !== Block.Chest) {
      writeSave(null);
      return false;
    }
    this.begin(save);
    this.ctx.say('Sigue buscando el tesoro');
    return true;
  }

  // near: el anfitrión esconde el cofre cerca del invitado que lo pide.
  start(near?: THREE.Vector3): void {
    if (this.target) {
      this.toggleMap(true);
      this.ctx.say('Ya estás buscando un tesoro');
      return;
    }
    if (this.net?.isGuest) {
      this.send({ a: 'ask' });
      this.ctx.say('Preparando el tesoro…');
      return;
    }
    const from = near ?? this.ctx.player.pos;
    const spot = this.pickSpot(from);
    if (!spot) {
      this.ctx.say('Aquí no hay sitio para esconder un tesoro');
      return;
    }
    const [x, y, z] = spot;
    this.ctx.world.set(x, y, z, Block.Chest);
    // La X del mapa no marca el sitio exacto: se mueve unos pasos al azar.
    const ang = Math.random() * Math.PI * 2, off = 3 + Math.random() * 5;
    const save: HuntSave = {
      x, y, z,
      mx: x + Math.cos(ang) * off,
      mz: z + Math.sin(ang) * off,
      hints: this.makeHints(x, y, z, from),
    };
    writeSave(save);
    this.begin(save);
    this.toggleMap(true);
    this.ctx.say('¡Busca el tesoro! Mira el mapa');
  }

  abandon(): void {
    const t = this.target;
    if (!t) return;
    // El invitado solo deja de buscar él: el cofre es del anfitrión.
    if (this.net?.isGuest) {
      this.end();
      this.ctx.say('Búsqueda abandonada');
      return;
    }
    if (this.ctx.world.get(t.x, t.y, t.z) === Block.Chest) this.ctx.world.set(t.x, t.y, t.z, Block.Air);
    this.end();
    if (this.net?.isHost) this.send({ a: 'stop' });
    this.ctx.say('Búsqueda abandonada');
  }

  private begin(save: HuntSave): void {
    this.target = save;
    this.unlocked = 0;
    this.checkTimer = 0;
    this.claimed = false;
    this.brokenHere = false;
    // El anfitrión reparte la búsqueda (también al reanudarla) a quien esté jugando.
    if (this.net?.isHost) this.send(this.startMessage());
    this.drawTerrain();
    this.marker.position.set(save.x + 0.5, save.y + 1.6, save.z + 0.5);
    this.panel.hidden = false;
    this.refresh();
  }

  private end(): void {
    this.target = null;
    // El invitado no guarda: así no borra la búsqueda de su propia partida.
    if (!this.net?.isGuest) writeSave(null);
    this.panel.hidden = true;
    this.mapBox.hidden = true;
    this.marker.visible = false;
  }

  private toggleMap(show = this.mapBox.hidden): void {
    this.mapBox.hidden = !show;
    if (show) this.drawMap();
  }

  private update(dt: number): void {
    const t = this.target;
    if (!t) return;
    this.time += dt;
    if (this.marker.visible) {
      this.marker.rotation.y += dt * 2;
      this.marker.position.y = t.y + 1.6 + Math.sin(this.time * 3) * 0.2;
    }
    // Comprobaciones cuatro veces por segundo, no cada frame.
    if ((this.checkTimer -= dt) > 0) return;
    this.checkTimer = 0.25;
    const p = this.ctx.player.pos;
    // En multijugador solo cuenta si lo rompes tú: si lo rompe el otro, avisa él.
    const broken = this.shared ? this.brokenHere : this.ctx.world.get(t.x, t.y, t.z) !== Block.Chest;
    const close = Math.hypot(p.x - (t.x + 0.5), p.z - (t.z + 0.5)) < 1.9 && Math.abs(p.y - (t.y + 0.5)) < 2.5;
    if ((broken || close) && this.net?.isGuest) {
      if (!this.claimed) {
        this.claimed = true;
        this.send({ a: 'found' });
      }
    } else if (broken || close) {
      this.win(broken);
      return;
    }
    this.refresh();
    if (!this.mapBox.hidden) this.drawMap();
  }

  private distance(): number {
    const t = this.target!, p = this.ctx.player.pos;
    return Math.hypot(p.x - (t.x + 0.5), p.z - (t.z + 0.5));
  }

  private refresh(): void {
    const t = this.target!;
    const d = this.distance();
    const [label, color] = d < 8 ? ['🔥 ¡Te quemas!', '#ff5252'] : d < 20 ? ['🔥 Muy caliente', '#ff7043']
      : d < 40 ? ['☀️ Caliente', '#ffb74d'] : d < 70 ? ['🌤️ Templado', '#fff176'] : ['❄️ Frío', '#81d4fa'];
    this.heat.textContent = label;
    this.heat.style.color = color;
    let n = 0;
    while (n < HINT_AT.length && d < HINT_AT[n]) n++;
    if (n > this.unlocked) {
      this.unlocked = n;
      this.ctx.say('¡Pista nueva!');
    }
    this.hintLine.textContent = this.unlocked > 0
      ? `Pista ${this.unlocked}: ${t.hints[this.unlocked - 1]}`
      : 'Acércate a la X para ver pistas';
    this.marker.visible = d < 25;
  }

  private win(broken: boolean): void {
    const t = this.target!;
    const guest = !!this.net?.isGuest;
    if (!broken && !guest && this.ctx.world.get(t.x, t.y, t.z) === Block.Chest) this.ctx.world.set(t.x, t.y, t.z, Block.Air);
    if (this.net?.isHost) this.send({ a: 'lost', n: this.net.myName });
    if (this.shared) this.ctx.say(`¡${this.net!.myName} ha encontrado el tesoro!`);
    const count = foundCount() + 1;
    try {
      localStorage.setItem(COUNT_KEY, String(count));
    } catch {
      // Sin guardado se puede jugar igual.
    }
    const coins = 25 + Math.floor(Math.random() * 16);
    const prize = PRIZES[Math.floor(Math.random() * PRIZES.length)];
    this.ctx.inventory.add('coins', coins);
    this.ctx.inventory.add(prize.item, prize.count);
    this.end();
    this.showWin(`Tesoro número ${count}`, `${coins} monedas y ${prize.label}`);
  }

  // Tarjeta de enhorabuena: se queda hasta pulsar Vale o unos segundos.
  private showWin(title: string, text: string): void {
    const card = document.createElement('div');
    card.className = 'hunt-win';
    card.innerHTML = '<div><b>🎉 ¡Enhorabuena!</b><p></p><p></p><button type="button">¡Vale!</button></div>';
    const [t1, t2] = card.querySelectorAll('p');
    t1.textContent = title;
    t2.textContent = `Premio: ${text}`;
    const close = () => card.remove();
    card.querySelector('button')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      close();
    });
    setTimeout(close, 7000);
    this.ctx.hud.appendChild(card);
  }

  // Elige un sitio en superficie a 40 a 120 bloques del jugador. Solo prueba unas decenas de puntos.
  private pickSpot(from: THREE.Vector3): [number, number, number] | null {
    const { world } = this.ctx;
    for (let tries = 0; tries < 60; tries++) {
      const ang = Math.random() * Math.PI * 2;
      const r = 40 + Math.random() * 80;
      const x = Math.floor(from.x + Math.cos(ang) * r), z = Math.floor(from.z + Math.sin(ang) * r);
      if (x < 8 || z < 8 || x >= SIZE_X - 8 || z >= SIZE_Z - 8) continue;
      const y = world.surfaceHeight(x, z);
      if (y <= WATER_LEVEL || y + 3 >= HEIGHT) continue;
      const top = world.get(x, y - 1, z);
      if (top !== Block.Grass && top !== Block.Sand && top !== Block.Dirt && top !== Block.Snow && top !== Block.Stone) continue;
      if (world.get(x, y, z) !== Block.Air || world.get(x, y + 1, z) !== Block.Air) continue;
      // Que se pueda llegar: el suelo de alrededor no es un precipicio.
      let ok = true;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (Math.abs(world.surfaceHeight(x + dx, z + dz) - y) > 2) ok = false;
      }
      if (ok) return [x, y, z];
    }
    return null;
  }

  // Pistas según lo que hay cerca del cofre: agua, arena, árboles, altura y dirección.
  private makeHints(x: number, y: number, z: number, from: THREE.Vector3): string[] {
    const { world } = this.ctx;
    let water = false, trees = false;
    for (let a = 0; a < 16; a++) {
      for (const r of [4, 8, 12]) {
        const sx = Math.max(0, Math.min(SIZE_X - 1, Math.floor(x + Math.cos((a / 16) * Math.PI * 2) * r)));
        const sz = Math.max(0, Math.min(SIZE_Z - 1, Math.floor(z + Math.sin((a / 16) * Math.PI * 2) * r)));
        const h = world.surfaceHeight(sx, sz);
        const top = world.get(sx, h - 1, sz);
        if (top === Block.Water || h <= WATER_LEVEL) water = true;
        if (top === Block.Leaves || top === Block.Wood) trees = true;
      }
    }
    const ground = world.get(x, y - 1, z);
    const place = water ? 'Busca cerca del agua'
      : trees ? 'Busca cerca de los árboles'
        : ground === Block.Sand ? 'Busca en la arena'
          : ground === Block.Snow ? 'Busca en la nieve'
            : y > WATER_LEVEL + 14 ? 'Busca en lo alto de una colina' : 'Busca en un prado';
    const dx = x - from.x, dz = z - from.z;
    const way = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'al este' : 'al oeste') : (dz > 0 ? 'al sur' : 'al norte');
    const height = y > from.y + 4 ? 'Está más alto que tú' : y < from.y - 4 ? 'Está más bajo que tú' : 'Está casi a tu altura';
    return [place, `Está ${way}. ${height}`, 'Muy cerca. ¡Busca el brillo dorado!'];
  }

  // Dibuja el terreno del mapa una vez por búsqueda: 64 x 64 columnas, no el mundo entero.
  private drawTerrain(): void {
    const t = this.target!, p = this.ctx.player.pos, world = this.ctx.world;
    const span = Math.max(Math.abs(t.mx - p.x), Math.abs(t.mz - p.z));
    const size = Math.min(Math.max(SIZE_X, SIZE_Z), Math.max(64, Math.ceil(span * 2.4)));
    const clamp = (v: number, max: number) => Math.max(0, Math.min(max - size, v));
    this.area = {
      x0: clamp((t.mx + p.x) / 2 - size / 2, SIZE_X),
      z0: clamp((t.mz + p.z) / 2 - size / 2, SIZE_Z),
      size,
    };
    const g = this.terrain.getContext('2d')!;
    const img = g.createImageData(MAP_CELLS, MAP_CELLS);
    const step = size / MAP_CELLS;
    for (let j = 0; j < MAP_CELLS; j++) {
      for (let i = 0; i < MAP_CELLS; i++) {
        const wx = Math.floor(this.area.x0 + (i + 0.5) * step), wz = Math.floor(this.area.z0 + (j + 0.5) * step);
        const h = world.surfaceHeight(wx, wz);
        const top = world.get(wx, h - 1, wz);
        let c: [number, number, number];
        if (h <= WATER_LEVEL || top === Block.Water) c = [74, 144, 226];
        else if (top === Block.Sand) c = [236, 220, 160];
        else if (top === Block.Leaves || top === Block.Wood) c = [52, 120, 60];
        else if (top === Block.Snow) c = [245, 245, 250];
        else if (top === Block.Stone) c = [150, 150, 150];
        else c = [104, 178, 86];
        // Más claro cuanto más alto.
        const k = 0.8 + Math.min(0.4, (h - WATER_LEVEL) / 60);
        const o = (j * MAP_CELLS + i) * 4;
        img.data[o] = Math.min(255, c[0] * k);
        img.data[o + 1] = Math.min(255, c[1] * k);
        img.data[o + 2] = Math.min(255, c[2] * k);
        img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }

  private drawMap(): void {
    const t = this.target;
    if (!t) return;
    const g = this.mapCanvas.getContext('2d')!;
    const { x0, z0, size } = this.area;
    const sc = MAP_PX / size;
    const toPx = (wx: number, wz: number): [number, number] => [
      Math.max(6, Math.min(MAP_PX - 6, (wx - x0) * sc)),
      Math.max(6, Math.min(MAP_PX - 6, (wz - z0) * sc)),
    ];
    g.imageSmoothingEnabled = false;
    g.drawImage(this.terrain, 0, 0, MAP_PX, MAP_PX);
    // Zona aproximada del tesoro con una X roja.
    const [mx, my] = toPx(t.mx, t.mz);
    g.fillStyle = 'rgba(255,82,82,0.22)';
    g.beginPath();
    g.arc(mx, my, Math.max(10, 10 * sc), 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#d50000';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(mx - 8, my - 8);
    g.lineTo(mx + 8, my + 8);
    g.moveTo(mx + 8, my - 8);
    g.lineTo(mx - 8, my + 8);
    g.stroke();
    // Jugador: flecha que mira hacia donde mira.
    const p = this.ctx.player;
    const [px, py] = toPx(p.pos.x, p.pos.z);
    const dir = p.lookDir();
    const ang = Math.atan2(dir.z, dir.x);
    g.save();
    g.translate(px, py);
    g.rotate(ang);
    g.fillStyle = '#fff';
    g.strokeStyle = '#1a237e';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(9, 0);
    g.lineTo(-6, -6);
    g.lineTo(-3, 0);
    g.lineTo(-6, 6);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    g.fillStyle = '#fff';
    g.font = 'bold 14px sans-serif';
    g.fillText('N', MAP_PX / 2 - 5, 15);
  }
}

function injectStyles(): void {
  if (document.getElementById('hunt-styles')) return;
  const style = document.createElement('style');
  style.id = 'hunt-styles';
  style.textContent = `
    .hunt-panel{position:absolute;top:70px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:6px;
      max-width:calc(100vw - 340px);pointer-events:auto;z-index:12}
    .hunt-panel[hidden]{display:none}
    .hunt-text{display:flex;flex-direction:column;justify-content:center;min-height:56px;padding:4px 12px;border-radius:14px;
      background:rgba(20,24,40,.78);color:#fff;font:700 15px system-ui,sans-serif;line-height:1.2;min-width:0}
    .hunt-heat{font-size:17px}
    .hunt-hint{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.4}
    .hunt-panel button{flex:none;width:56px;height:56px;border-radius:14px;border:2px solid #fff;background:rgba(0,0,0,.45);
      color:#fff;font-size:26px;padding:0;touch-action:manipulation}
    .hunt-panel .hunt-quit{background:rgba(160,40,40,.7)}
    .hunt-map{position:absolute;top:112px;left:max(148px,calc(env(safe-area-inset-left) + 148px));padding:6px;border-radius:14px;
      background:#c8a96a;border:3px solid #6d4c22;box-shadow:0 4px 12px rgba(0,0,0,.4);pointer-events:none;z-index:12}
    .hunt-map[hidden]{display:none}
    /* Con la búsqueda en marcha el aviso central («¡Pista nueva!») baja para no pisar el panel de pistas */
    body:has(.hunt-panel:not([hidden])) #message{top:138px}
    .hunt-map canvas{display:block;width:192px;height:192px;border-radius:8px}
    .hunt-win{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;z-index:25}
    .hunt-win>div{pointer-events:auto;width:min(86vw,360px);padding:16px 20px;border-radius:22px;border:3px solid #fff;
      background:#ffd54f;color:#3e2700;text-align:center;font:700 18px system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.45)}
    .hunt-win b{font-size:28px}
    .hunt-win p{margin:8px 0}
    .hunt-win button{min-width:140px;min-height:56px;border-radius:16px;border:0;background:#2e7d32;color:#fff;font:800 20px system-ui,sans-serif}
    @media (max-height:500px){.hunt-map canvas{width:140px;height:140px}}
  `;
  document.head.appendChild(style);
}
