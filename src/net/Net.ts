import type { Peer as PeerJs } from 'peerjs';
import type { ConnLike as DataConnection, PeerFactory, PeerLike } from './Transport';
import { BLOCKS, type Block } from '../world/blocks';
import type { World } from '../world/World';
import { MAX_WORLD_BYTES, packWorld, unpack } from '../world/WorldDiff';
import { inDimBounds } from '../world/gen/ChunkGen';

// Versión del protocolo del mundo (v0.9: mundo por zonas, viaja solo la diferencia).
const WORLD_WIRE = 9;
import type { RemotePlayers } from './RemotePlayers';
import { PLAYER_COLORS } from './RemotePlayers';
import type { FlagData, Flags } from './Flags';

// Letras de los códigos de sala (sin I, L ni O, que se confunden con 1 y 0).
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
// Salas con cuenta de la familia (Firebase): 4 letras. Sin cuenta (servidor público de PeerJS): 6 letras,
// unos 148 millones de códigos, para que un desconocido no acierte uno al azar.
const FAMILY_CODE_LENGTH = 4;
const PUBLIC_CODE_LENGTH = 6;
// El mundo (unos 3 MB) viaja en trozos de 64 KB. PeerJS los parte a su vez en paquetes de 16 KB.
const CHUNK_BYTES = 64 * 1024;
// Control de flujo: no se manda otro trozo mientras haya más de esto esperando en el canal.
const HIGH_WATER_BYTES = 1024 * 1024;
const PEERJS_PACKET = 16_300;
const FLOW_WAIT_MS = 25;
const CONNECTION_TIMEOUT_MS = 20_000;
// Si deja de llegar el mundo durante este tiempo, se reintenta.
const STALL_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;
const POSITION_INTERVAL_MS = 100;
const MAX_POSITION_BACKLOG = 32 * 1024;
// Hasta 4 jugadores: el anfitrión y 3 invitados (la familia entera).
const MAX_GUESTS = 3;

const TEXT_TIMEOUT = 'No se ha podido conectar. Probad los dos con el mismo wifi.';
// Servidores STUN públicos de Google: ayudan a que los dos móviles se encuentren a través del router.
const PEER_OPTIONS = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
    ],
  },
};
// Mensajes de juego (monstruos, animales, cofres, hora) que reparte EntitySync.
const GAME_TYPES = new Set(['mobs', 'hit', 'prize', 'chest', 'time', 'feed', 'buy', 'pick', 'hunt', 'fun', 'funx']);
// Estos se pueden perder sin problema: el siguiente los sustituye.
const DROPPABLE = new Set(['pos', 'mobs', 'time', 'fun']);
const TEXT_NOT_FOUND = 'No encontramos esa partida. Mira bien las letras';
const TEXT_KICKED = 'El anfitrión te ha sacado de la partida';
export const TEXT_PRIVATE = 'Esta partida es privada. Pídele a papá que te dé permiso';
const TEXT_RETRY = 'Se cortó la conexión. Probando otra vez…';

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  // Dragón mascota del jugador: x, y, z, giro, inclinación y 1 si lo monta.
  d?: number[] | null;
}

export interface PositionMessage extends Pose {
  t: 'pos';
  id: string;
  name: string;
  c: number;
}

interface BlockMessage {
  t: 'block';
  x: number;
  y: number;
  z: number;
  b: Block;
}

interface WelcomeMessage {
  t: 'welcome';
  c: number;
  size: number;
  // v0.8: semilla del mundo base y tamaño del paquete (diferencia comprimida).
  seed?: number;
  z?: number;
  // Datos del anfitrión que no van en los bloques: estructuras, temporada, portales.
  m?: unknown;
}

interface WorldMessage {
  t: 'world';
  seed: number;
  offset: number;
  data: ArrayBuffer;
}

interface FlagMessage {
  t: 'flag';
  n: string;
  c: number;
  x: number;
  y: number;
  z: number;
}

export interface GameMessage {
  t: string;
  [key: string]: unknown;
}

type Message =
  | WelcomeMessage | WorldMessage | BlockMessage | PositionMessage | FlagMessage
  | { t: 'bye'; id: string } | GameMessage;
export type Role = 'host' | 'guest';

interface Snapshot {
  data: Uint8Array;
  offset: number;
  seed: number;
}

interface Link {
  connection: DataConnection;
  active: boolean;
  // El anfitrión está mandando el mundo: los cambios se guardan aquí hasta terminar.
  sending: boolean;
  queue: Message[];
  timer: number;
  snapshot: Snapshot | null;
  size: number;
  color: number;
  name: string | null;
  // Invitado: lo que llega tras el saludo mientras se monta el mundo (bloques, cofres, banderas). Se aplica al final.
  early: Record<string, unknown>[];
}

interface Pending {
  resolve: () => void;
  reject: (error: Error) => void;
}

interface Session {
  peer: PeerLike;
  role: Role;
  hostId: string;
  name: string;
  color: number;
  links: Map<string, Link>;
  pending: Pending | null;
  timer: number;
  positions: number;
  retries: number;
  // Sala sin cuenta, publicada en PeerJS: el anfitrión ve quién entra y puede sacarlo.
  publicRoom: boolean;
  // Ids y nombres de los que el anfitrión ha sacado (no vuelven a entrar en esta partida).
  kicked: Set<string>;
}

class CodeInUse extends Error {}

export function normalizeCode(value: string): string {
  return Array.from(value.toUpperCase())
    .filter((letter) => CODE_LETTERS.includes(letter))
    .slice(0, PUBLIC_CODE_LENGTH)
    .join('');
}

// Un código vale con 4 letras (sala de la familia) o con 6 (sala sin cuenta).
export function validCodeLength(code: string): boolean {
  return code.length === FAMILY_CODE_LENGTH || code.length === PUBLIC_CODE_LENGTH;
}

export function playerName(value: string): string {
  const clean = value.slice(0, 64).normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N} ]/gu, '')
    .trim()
    .replace(/ +/g, ' ');
  return Array.from(clean).slice(0, 16).join('') || 'Explorador';
}

function newCode(length: number): string {
  return Array.from(
    crypto.getRandomValues(new Uint32Array(length)),
    (value) => CODE_LETTERS[value % CODE_LETTERS.length],
  ).join('');
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function isBlock(value: unknown): value is Block {
  return isInt(value) && BLOCKS[value as Block] !== undefined;
}

export function readColor(value: unknown): number {
  return isInt(value) && value >= 0 && value < PLAYER_COLORS.length ? value : 0;
}

function readPosition(message: Record<string, unknown>): PositionMessage | null {
  const { id, x, y, z, yaw, name, c } = message;
  if (typeof id !== 'string' || id.length === 0 || id.length > 64 || typeof name !== 'string') return null;
  if (!isNumber(x) || !isNumber(y) || !isNumber(z) || !isNumber(yaw)) return null;
  if (!inDimBounds(Math.floor(x), Math.floor(z)) || Math.abs(y) > 1024) return null;
  const d = message.d;
  const dragon = Array.isArray(d) && d.length === 6 && d.every((n) => isNumber(n) && Math.abs(n) < 65536)
    ? d.slice() as number[] : null;
  return {
    t: 'pos', id, x, y, z, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
    name: playerName(name), c: readColor(c), d: dragon,
  };
}

function backlog(connection: DataConnection): number {
  const buffered = (connection as unknown as { bufferSize?: number }).bufferSize ?? 0;
  return (connection.dataChannel?.bufferedAmount ?? 0) + buffered * PEERJS_PACKET;
}

// PeerJS (partidas sin cuenta, por wifi) se baja aparte tras el arranque: no hace falta para empezar a jugar.
let PeerCtor: typeof PeerJs | null = null;
let peerLoad: Promise<void> | null = null;
export function loadPeerJs(): Promise<void> {
  peerLoad ??= import('peerjs').then((m) => { PeerCtor = m.Peer; }).catch((error) => { peerLoad = null; throw error; });
  return peerLoad;
}

const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export class Net {
  // Avisos de progreso para la pantalla de inicio: texto y porcentaje (null si no aplica).
  onProgress: ((text: string, percent: number | null) => void) | null = null;
  // Anfitrión: prepara su partida (aldea, estructuras) antes de mandar el mundo y da sus datos extra.
  beforeSend: (() => void) | null = null;
  getMeta: (() => unknown) | null = null;
  // Semilla con la que se generó el mundo del anfitrión: el invitado genera lo mismo y solo recibe la diferencia.
  getBaseSeed: (() => number) | null = null;
  // main pone aquí cómo rehacer el mundo con otra semilla (generadores de v0.9).
  resetWorld: ((seed: number) => void) | null = null;
  // main: verdadero si la partida ya está montada. Al volver a unirse con la misma semilla no se vacía el mundo
  // (la aldea y las estructuras solo se construyen una vez): se cambian solo los cambios de los jugadores.
  keepBaseline: (() => boolean) | null = null;
  // Invitado: datos extra recibidos del anfitrión.
  hostMeta: unknown = null;
  // Mensajes de juego recibidos (from es el id del jugador que lo manda, en el invitado siempre el anfitrión).
  onGame: ((message: GameMessage, from: string) => void) | null = null;
  // Aviso cuando una partida ya abierta se termina (el anfitrión se fue, se cortó...). Lo usa el mundo de la familia.
  onSessionEnd: ((reason: string, role: Role) => void) | null = null;
  // Color elegido por el jugador en Ajustes (mundo de la familia). Con valor, el anfitrión respeta el de cada uno.
  colorPref: number | null = null;
  // Mundo de la familia: el anfitrión respeta el color que manda cada invitado.
  trustColors = false;
  private session: Session | null = null;
  private roomSeed: number;
  private flags: Flags | null = null;
  private name = 'Explorador';
  // Cómo se crean las conexiones. Por defecto PeerJS (mismo wifi o redes sin CGNAT).
  // Con la cuenta de Google, src/online pone su transporte propio con relé por Firebase.
  readonly defaultPeerFactory: PeerFactory = (id) => {
    if (!PeerCtor) throw new Error(TEXT_TIMEOUT);
    return (id ? new PeerCtor(id, PEER_OPTIONS) : new PeerCtor(PEER_OPTIONS)) as unknown as PeerLike;
  };
  peerFactory: PeerFactory = this.defaultPeerFactory;
  // main: verdadero con la cuenta de la familia lista (entonces las salas van solo por Firebase).
  accountReady: (() => boolean) | null = null;
  // Anfitrión de una sala sin cuenta: ha entrado alguien (id de la conexión y apodo). Lobby enseña el aviso.
  onGuestJoin: ((id: string, name: string) => void) | null = null;

  constructor(
    private readonly world: World,
    private readonly getPose: () => Pose | null,
    private readonly players: RemotePlayers,
    private readonly notice: (message: string) => void,
  ) {
    this.roomSeed = world.seed;
    world.onChange((x, y, z, b, source) => {
      const session = this.session;
      if (source !== 'local' || !session || session.pending) return;
      this.broadcast(session, { t: 'block', x, y, z, b });
    });
  }

  get seed(): number {
    return this.roomSeed;
  }

  // Verdadero mientras juegas en la partida de otro: entonces no se guarda nada.
  get isGuest(): boolean {
    return this.session?.role === 'guest';
  }

  // Verdadero si has creado la partida y ya está abierta.
  get isHost(): boolean {
    return this.session?.role === 'host' && !this.session.pending;
  }

  // Ids de los invitados que ya están jugando (solo en el anfitrión).
  get guestIds(): string[] {
    const session = this.session;
    if (!session || session.role !== 'host') return [];
    return Array.from(session.links, ([id, link]) => (link.active ? id : '')).filter(Boolean);
  }

  // Vuelve a mandar un bloque ya puesto (lo construido durante un corte que no llegó a los demás).
  resendBlock(x: number, y: number, z: number, b: Block): void {
    const session = this.session;
    if (!session || session.pending || !this.world.inBounds(x, y, z)) return;
    this.broadcast(session, { t: 'block', x, y, z, b });
  }

  // Manda un mensaje de juego a un jugador concreto o a todos.
  sendGame(message: GameMessage, to?: string): void {
    const session = this.session;
    if (!session || session.pending || !GAME_TYPES.has(message.t)) return;
    if (to === undefined) {
      this.broadcast(session, message);
      return;
    }
    const link = session.links.get(to);
    if (link?.active) this.send(link.connection, message);
    else if (link?.sending && !DROPPABLE.has(message.t)) link.queue.push(message);
  }

  // Id propio en la sala (el que ven los demás) y, en el invitado, el id del anfitrión.
  get myPeerId(): string | null {
    return this.session?.peer.id ?? null;
  }

  get hostPeerId(): string | null {
    return this.session?.role === 'guest' ? this.session.hostId : null;
  }

  get myName(): string {
    return this.session?.name ?? this.name;
  }

  get myColor(): number {
    return this.session?.color ?? 0;
  }

  setName(name: string): void {
    this.name = playerName(name);
    // Con la partida abierta el nombre nuevo viaja en la próxima posición.
    if (this.session) this.session.name = this.name;
  }

  // Cambia el color propio en mitad de la partida (Ajustes).
  setColor(c: number | null): void {
    this.colorPref = c === null ? null : readColor(c);
    if (this.session && this.colorPref !== null) this.session.color = this.colorPref;
  }

  // Sala con código fijo (mundo de la familia). Sin PeerJS de respaldo: factory propia.
  async hostRoom(code: string, name: string, factory?: PeerFactory): Promise<void> {
    try {
      this.beforeSend?.();
    } catch (error) {
      console.warn('Preparar partida', error);
    }
    await pause(50);
    await this.start('host', code, name, factory);
  }

  joinRoom(code: string, name: string, factory?: PeerFactory): Promise<void> {
    return this.start('guest', code, name, factory);
  }

  attachFlags(flags: Flags): void {
    this.flags = flags;
  }

  // Pone (o mueve) la bandera propia y la comparte con los demás jugadores.
  placeFlag(x: number, y: number, z: number): FlagData | null {
    if (!this.flags || !this.world.inBounds(x, y, z)) return null;
    const flag: FlagData = { name: this.myName, c: this.myColor, x, y, z };
    this.flags.set(flag);
    const session = this.session;
    if (session && !session.pending) this.broadcast(session, { t: 'flag', n: flag.name, ...flag });
    return flag;
  }

  // Con la cuenta de la familia lista, las salas nuevas van por Firebase. Si no, por PeerJS.
  private get usesAccount(): boolean {
    return this.peerFactory !== this.defaultPeerFactory && (this.accountReady?.() ?? true);
  }

  // Anfitrión de una sala sin cuenta: saca a un jugador de la partida. No puede volver a entrar en ella.
  kick(id: string): void {
    const session = this.session;
    if (!session || session.role !== 'host') return;
    const link = session.links.get(id);
    session.kicked.add(id);
    if (!link) return;
    if (link.name) session.kicked.add(`n:${link.name}`);
    this.send(link.connection, { t: 'bye', id: session.peer.id, k: 1 });
    window.setTimeout(() => this.drop(session, link), 300);
  }

  async host(name: string): Promise<string> {
    // Prepara la partida antes de abrir la conexión: si se hace durante el envío,
    // bloquea el móvil varios segundos y el canal se atasca.
    try {
      this.beforeSend?.();
    } catch (error) {
      console.warn('Preparar partida', error);
    }
    await pause(50);
    const account = this.usesAccount;
    const factory = account ? this.peerFactory : this.defaultPeerFactory;
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = newCode(account ? FAMILY_CODE_LENGTH : PUBLIC_CODE_LENGTH);
      try {
        await this.start('host', code, name, factory);
        return code;
      } catch (error) {
        if (!(error instanceof CodeInUse) || attempt === 3) throw error;
      }
    }
    throw new Error('No se pudo crear la partida');
  }

  async join(code: string, name: string): Promise<void> {
    const clean = code.trim().toUpperCase();
    if (!validCodeLength(clean) || normalizeCode(clean) !== clean) {
      throw new Error('Escribe las letras del código');
    }
    // 6 letras: sala sin cuenta, solo está en PeerJS.
    if (clean.length === PUBLIC_CODE_LENGTH) {
      await this.start('guest', clean, name, this.defaultPeerFactory);
      return;
    }
    try {
      await this.start('guest', clean, name);
    } catch (error) {
      // Con la cuenta se busca primero en Firebase. Si la partida no está allí, puede ser de PeerJS (amigo sin cuenta).
      if (this.peerFactory === this.defaultPeerFactory || !(error instanceof Error) || error.message !== TEXT_NOT_FOUND) throw error;
      await this.start('guest', clean, name, this.defaultPeerFactory);
    }
  }

  close(): void {
    const session = this.session;
    if (session) this.stop(session, new Error('La partida se cerró'), false);
  }

  private async start(role: Role, code: string, name: string, factory: PeerFactory = this.peerFactory): Promise<void> {
    if (this.session) throw new Error('Ya tienes una partida abierta');
    // Sin red ni caché PeerJS no carga: solo vale entonces el transporte de la cuenta (Firebase).
    await loadPeerJs().catch(() => {});
    return this.open(role, code, name, factory);
  }

  private open(role: Role, code: string, name: string, factory: PeerFactory): Promise<void> {
    if (this.session) return Promise.reject(new Error('Ya tienes una partida abierta'));
    this.setName(name);
    return new Promise<void>((resolve, reject) => {
      const id = `apolis-${code}`;
      let peer: PeerLike;
      try {
        peer = factory(role === 'host' ? id : null);
      } catch (error) {
        reject(error instanceof Error ? error : new Error(TEXT_TIMEOUT));
        return;
      }
      const session: Session = {
        peer, role, hostId: id, name: this.name, color: this.colorPref ?? 0, links: new Map(),
        pending: { resolve, reject }, timer: 0, positions: 0, retries: 0,
        publicRoom: factory === this.defaultPeerFactory, kicked: new Set(),
      };
      this.session = session;
      this.arm(session, CONNECTION_TIMEOUT_MS);

      peer.on('open', () => {
        if (this.session !== session || !session.pending) return;
        if (role === 'host') {
          this.ready(session);
          return;
        }
        this.connectToHost(session);
      });
      peer.on('connection', (connection) => {
        if (this.session !== session || role !== 'host') {
          connection.close();
          return;
        }
        // Un invitado que reintenta llega con el mismo id: se cambia la conexión vieja por la nueva.
        const old = session.links.get(connection.peer);
        if (old) this.drop(session, old, true);
        if (session.links.size >= MAX_GUESTS || session.kicked.has(connection.peer)) this.rejectFullRoom(peer, connection);
        else this.attach(session, connection);
      });
      peer.on('error', (error) => {
        if (this.session !== session || !session.pending) return;
        if (error.type === 'unavailable-id' && role === 'host') {
          this.stop(session, new CodeInUse('No se pudo reservar un código'));
        } else if (error.type === 'peer-unavailable') {
          this.stop(session, new Error(TEXT_NOT_FOUND));
        } else if (error.type === 'private') {
          this.stop(session, new Error(TEXT_PRIVATE));
        } else if (error.type === 'network' || error.type === 'server-error') {
          this.stop(session, new Error('No hay conexión a internet. Prueba otra vez en un momento'));
        } else {
          this.stop(session, new Error(TEXT_TIMEOUT));
        }
      });
      peer.on('disconnected', () => {
        if (this.session !== session) return;
        if (session.pending) {
          this.stop(session, new Error('Se perdió la conexión'));
          return;
        }
        // Sin el servidor de códigos la partida sigue, pero no entra nadie nuevo: se reconecta.
        if (role === 'host') {
          window.setTimeout(() => {
            if (this.session !== session || !peer.disconnected || peer.destroyed) return;
            try {
              peer.reconnect();
            } catch {
              this.notice('Por ahora no pueden entrar más jugadores');
            }
          }, 2000);
        }
      });
      peer.on('close', () => this.stop(session, new Error('Se cerró la conexión de la partida')));
    });
  }

  private arm(session: Session, ms: number): void {
    window.clearTimeout(session.timer);
    session.timer = window.setTimeout(() => {
      if (this.session !== session || !session.pending) return;
      if (session.role === 'guest' && session.links.size > 0) this.retry(session);
      else this.stop(session, new Error(TEXT_TIMEOUT));
    }, ms);
  }

  private connectToHost(session: Session): void {
    const connection = session.peer.connect(session.hostId, { reliable: true });
    if (!connection) {
      this.stop(session, new Error('No se pudo abrir la partida'));
      return;
    }
    this.attach(session, connection);
    this.onProgress?.('Conectando con la partida…', null);
  }

  // El invitado vuelve a pedir el mundo desde el principio si la conexión se corta.
  private retry(session: Session): void {
    if (session.retries >= MAX_RETRIES || session.peer.destroyed) {
      this.stop(session, new Error(TEXT_TIMEOUT));
      return;
    }
    session.retries++;
    const old = Array.from(session.links.values());
    session.links.clear();
    for (const link of old) {
      window.clearTimeout(link.timer);
      link.connection.close();
    }
    this.onProgress?.(TEXT_RETRY, null);
    this.arm(session, CONNECTION_TIMEOUT_MS);
    this.connectToHost(session);
  }

  private rejectFullRoom(peer: PeerLike, connection: DataConnection): void {
    const timer = window.setTimeout(() => connection.close(), 1500);
    const deny = () => this.send(connection, { t: 'bye', id: peer.id });
    connection.on('close', () => window.clearTimeout(timer));
    connection.on('error', () => connection.close());
    if (connection.open) deny();
    else connection.on('open', deny);
  }

  private freeColor(session: Session): number {
    const used = new Set([session.color, ...Array.from(session.links.values(), (link) => link.color)]);
    for (let c = 0; c < PLAYER_COLORS.length; c++) if (!used.has(c)) return c;
    return 0;
  }

  private attach(session: Session, connection: DataConnection): void {
    const link: Link = {
      connection, active: false, sending: false, queue: [], timer: 0, snapshot: null,
      size: 0, color: session.role === 'host' ? this.freeColor(session) : 0, name: null, early: [],
    };
    session.links.set(connection.peer, link);
    connection.on('close', () => this.drop(session, link));
    connection.on('error', () => this.drop(session, link));
    connection.on('data', (data) => this.receive(session, link, data));

    if (session.role === 'host') {
      link.timer = window.setTimeout(() => this.drop(session, link), CONNECTION_TIMEOUT_MS);
      const begin = () => {
        if (this.session !== session || session.links.get(connection.peer) !== link) return;
        window.clearTimeout(link.timer);
        void this.sendWorld(session, link);
      };
      if (connection.open) begin();
      else connection.on('open', begin);
    }
  }

  // Manda el mundo con control de flujo. Los cambios que ocurren mientras tanto se encolan.
  private async sendWorld(session: Session, link: Link): Promise<void> {
    const { connection } = link;
    const alive = () => this.session === session && session.links.get(connection.peer) === link && connection.open;
    try {
      this.beforeSend?.();
    } catch (error) {
      console.warn('Preparar partida', error);
    }
    const seed = this.getBaseSeed?.() ?? this.roomSeed;
    this.roomSeed = seed;
    link.sending = true;
    // Solo viaja la diferencia con el mundo de la semilla, comprimida (unos KB en vez de 3 MB).
    const size = WORLD_WIRE;
    let data: Uint8Array;
    try {
      data = await packWorld(this.world);
    } catch (error) {
      console.warn('Empaquetar mundo', error);
      this.drop(session, link);
      return;
    }
    if (!alive()) return;
    let meta: unknown = null;
    try {
      meta = this.getMeta?.() ?? null;
    } catch {
      meta = null;
    }
    this.send(connection, { t: 'welcome', c: link.color, size, seed, z: data.length, m: meta });
    for (let offset = 0; offset < data.length; offset += CHUNK_BYTES) {
      while (alive() && backlog(connection) > HIGH_WATER_BYTES) await pause(FLOW_WAIT_MS);
      if (!alive()) return;
      this.send(connection, { t: 'world', seed, offset, data: data.slice(offset, offset + CHUNK_BYTES).buffer });
    }
    for (const flag of this.flags?.list() ?? []) this.send(connection, { t: 'flag', n: flag.name, ...flag });
    for (const message of link.queue) this.send(connection, message);
    link.queue = [];
    link.sending = false;
    link.active = true;
  }

  private receive(session: Session, link: Link, data: unknown): void {
    if (this.session !== session || session.links.get(link.connection.peer) !== link) return;
    if (typeof data !== 'object' || data === null) return;
    const message = data as Record<string, unknown>;

    if (message.t === 'bye' && session.role === 'guest' && typeof message.id === 'string') {
      if (message.id === link.connection.peer) {
        const text = message.k === 1 ? TEXT_KICKED : session.pending ? 'La partida está llena' : 'El anfitrión salió de la partida';
        this.stop(session, new Error(text));
      } else if (link.active && message.id !== session.peer.id) {
        this.players.remove(message.id);
        this.notice('Un jugador salió de la partida');
      }
      return;
    }
    if (!link.active) {
      if (session.role !== 'guest') return;
      if (message.t === 'welcome') this.receiveWelcome(session, link, message);
      else if (message.t === 'world') this.receiveWorld(session, link, message);
      // Lo que manda el anfitrión detrás del último trozo llega mientras se descomprime: se guarda para después.
      else if (link.size > 0 && typeof message.t === 'string' && !DROPPABLE.has(message.t) && link.early.length < 5000) {
        link.early.push(message);
      }
      return;
    }

    if (message.t === 'block') {
      const { x, y, z, b } = message;
      if (!isInt(x) || !isInt(y) || !isInt(z) || !isBlock(b)) return;
      if (!this.world.inBounds(x, y, z)) return;
      if (this.world.get(x, y, z) !== b) this.world.set(x, y, z, b, true, 'remote');
      // El anfitrión confirma el orden también al jugador que hizo el cambio.
      if (session.role === 'host') this.broadcast(session, { t: 'block', x, y, z, b });
    } else if (message.t === 'pos') {
      const position = readPosition(message);
      if (!position || position.id === session.peer.id) return;
      if (session.role === 'host') {
        if (position.id !== link.connection.peer) return;
        // El color lo decide el anfitrión, salvo en el mundo de la familia (cada uno elige el suyo).
        if (this.colorPref !== null || this.trustColors) link.color = position.c;
        else position.c = link.color;
        const first = link.name === null;
        link.name = position.name;
        if (first && session.publicRoom) {
          // Sala sin cuenta: si ya lo sacaron con ese nombre, fuera. Si no, el anfitrión ve quién ha entrado.
          if (session.kicked.has(`n:${position.name}`)) {
            this.kick(position.id);
            return;
          }
          this.onGuestJoin?.(position.id, position.name);
        }
      }
      this.players.receive(position);
      if (session.role === 'host') this.broadcast(session, position, position.id);
    } else if (typeof message.t === 'string' && GAME_TYPES.has(message.t)) {
      this.onGame?.(message as GameMessage, link.connection.peer);
    } else if (message.t === 'flag') {
      const { n, x, y, z } = message;
      if (typeof n !== 'string' || !isInt(x) || !isInt(y) || !isInt(z) || !this.world.inBounds(x, y, z)) return;
      const name = playerName(n);
      // Cada invitado solo puede mover su propia bandera.
      if (session.role === 'host' && name !== link.name) return;
      const c = session.role === 'host' ? link.color : readColor(message.c);
      const flag: FlagData = { name, c, x, y, z };
      this.flags?.set(flag);
      if (session.role === 'host') this.broadcast(session, { t: 'flag', n: name, ...flag }, link.connection.peer);
    }
  }

  private receiveWelcome(session: Session, link: Link, message: Record<string, unknown>): void {
    const z = message.z;
    if (message.size !== WORLD_WIRE || !isInt(z) || z < 1 || z > MAX_WORLD_BYTES) {
      this.stop(session, new Error('Esa partida es de otra versión del juego. Actualizad los dos'));
      return;
    }
    session.color = this.colorPref ?? readColor(message.c);
    this.hostMeta = message.m ?? null;
    link.size = z;
    link.snapshot = null;
    link.early = [];
    // Las banderas de tu mundo no valen en el de tu amigo: llegarán las suyas.
    this.flags?.clear();
    this.arm(session, STALL_TIMEOUT_MS);
    this.onProgress?.('Recibiendo mundo 0 %', 0);
  }

  private receiveWorld(session: Session, link: Link, message: Record<string, unknown>): void {
    const { seed, offset } = message;
    // PeerJS entrega un ArrayBuffer si el mensaje cabe en un paquete y un Uint8Array si lo tuvo que trocear.
    const chunk = message.data instanceof ArrayBuffer ? new Uint8Array(message.data)
      : message.data instanceof Uint8Array ? message.data : null;
    const size = link.size;
    const expected = link.snapshot?.offset ?? 0;
    if (size < 1 || !isNumber(seed) || !Number.isSafeInteger(seed) || offset !== expected ||
        !chunk || chunk.byteLength !== Math.min(CHUNK_BYTES, size - expected) ||
        (link.snapshot !== null && link.snapshot.seed !== seed)) {
      this.stop(session, new Error('No se pudo recibir el mundo. Probad otra vez'));
      return;
    }

    const snapshot = link.snapshot ?? { data: new Uint8Array(size), offset: 0, seed };
    link.snapshot = snapshot;
    snapshot.data.set(chunk, expected);
    snapshot.offset += chunk.length;
    this.arm(session, STALL_TIMEOUT_MS);
    const percent = Math.floor((snapshot.offset / size) * 100);
    this.onProgress?.(`Recibiendo mundo ${percent} %`, percent);
    if (snapshot.offset !== size) return;
    link.snapshot = null;
    void this.finishWorld(session, link, snapshot);
  }

  // El invitado genera el mundo de la semilla y le aplica la diferencia recibida.
  private async finishWorld(session: Session, link: Link, snapshot: Snapshot): Promise<void> {
    this.onProgress?.('Construyendo el mundo…', 100);
    try {
      // Genera la semilla del anfitrión y aplica su diferencia (se valida antes de instalarla).
      if (snapshot.data.byteLength > MAX_WORLD_BYTES) throw new Error('El mundo supera el tamaño permitido');
      const raw = await unpack(snapshot.data, MAX_WORLD_BYTES);
      const alive = () => this.session === session && session.links.get(link.connection.peer) === link;
      // Mismo mundo con la partida ya montada (reenganche tras perder al anfitrión): se conserva la base.
      const keep = snapshot.seed === this.world.seed && !!this.keepBaseline?.();
      const ok = keep ? this.world.replaceDiff(raw, alive) : this.world.importDiff(raw, () => {
        if (!alive()) return false;
        if (this.resetWorld) this.resetWorld(snapshot.seed);
        else this.world.reset(snapshot.seed);
        return true;
      });
      if (!ok) return;
    } catch {
      this.stop(session, new Error('No se pudo leer el mundo'));
      return;
    }
    this.roomSeed = snapshot.seed;
    link.active = true;
    this.ready(session);
    const early = link.early;
    link.early = [];
    for (const message of early) this.receive(session, link, message);
  }

  private ready(session: Session): void {
    const pending = session.pending;
    if (!pending) return;
    session.pending = null;
    window.clearTimeout(session.timer);
    this.notice('');
    session.positions = window.setInterval(() => {
      if (this.session !== session) return;
      const pose = this.getPose();
      if (pose) {
        // t va delante: el relé reconoce así las posiciones propias repetidas en un lote.
        this.broadcast(session, { t: 'pos', id: session.peer.id, ...pose, name: session.name, c: session.color });
      }
    }, POSITION_INTERVAL_MS);
    pending.resolve();
  }

  private broadcast(session: Session, message: Message, except?: string): void {
    for (const [id, link] of session.links) {
      if (id === except) continue;
      if (link.active) this.send(link.connection, message);
      else if (link.sending && !DROPPABLE.has(message.t)) link.queue.push(message);
    }
  }

  private send(connection: DataConnection, message: Message): void {
    if (!connection.open) return;
    if (DROPPABLE.has(message.t) && backlog(connection) > MAX_POSITION_BACKLOG) return;
    void connection.send(message);
  }

  private drop(session: Session, link: Link, quiet = false): void {
    const { connection, active, timer } = link;
    if (this.session !== session || session.links.get(connection.peer) !== link) return;
    session.links.delete(connection.peer);
    window.clearTimeout(timer);
    connection.close();

    if (session.role === 'guest') {
      if (session.pending) this.retry(session);
      else this.stop(session, new Error('Se perdió la conexión con el anfitrión'));
    } else if (active && !quiet) {
      this.players.remove(connection.peer);
      this.broadcast(session, { t: 'bye', id: connection.peer });
      this.notice('Un jugador salió de la partida');
    }
  }

  private stop(session: Session, error: Error, showNotice = true): void {
    if (this.session !== session) return;
    this.session = null;
    const wasOpen = !session.pending;
    window.clearTimeout(session.timer);
    window.clearInterval(session.positions);
    for (const link of session.links.values()) window.clearTimeout(link.timer);
    session.links.clear();
    session.peer.destroy();
    this.players.clear();
    if (session.pending) {
      // El aviso de no poder conectar se ve también fuera de la pantalla de inicio.
      if (error.message === TEXT_TIMEOUT) this.notice(error.message);
      session.pending.reject(error);
    } else if (showNotice) this.notice(error.message);
    if (wasOpen) this.onSessionEnd?.(error.message, session.role);
  }
}
