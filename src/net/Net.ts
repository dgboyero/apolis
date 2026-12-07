import { Peer, type DataConnection } from 'peerjs';
import { BLOCKS, type Block } from '../world/blocks';
import type { World } from '../world/World';
import type { RemotePlayers } from './RemotePlayers';

const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const CHUNK_BYTES = 16 * 1024;
const CONNECTION_TIMEOUT_MS = 20_000;
const POSITION_INTERVAL_MS = 100;
const MAX_POSITION_BACKLOG = 32 * 1024;

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface PositionMessage extends Pose {
  t: 'pos';
  id: string;
  name: string;
}

interface BlockMessage {
  t: 'block';
  x: number;
  y: number;
  z: number;
  b: Block;
}

interface WorldMessage {
  t: 'world';
  seed: number;
  offset: number;
  data: ArrayBuffer;
}

type Message = WorldMessage | BlockMessage | PositionMessage | { t: 'bye'; id: string };
type Role = 'host' | 'guest';

interface Snapshot {
  data: Uint8Array;
  offset: number;
  seed: number;
}

interface Link {
  connection: DataConnection;
  active: boolean;
  timer: number;
  snapshot: Snapshot | null;
}

interface Pending {
  resolve: () => void;
  reject: (error: Error) => void;
}

interface Session {
  peer: Peer;
  role: Role;
  name: string;
  links: Map<string, Link>;
  pending: Pending | null;
  timer: number;
  positions: number;
}

class CodeInUse extends Error {}

export function normalizeCode(value: string): string {
  return Array.from(value.toUpperCase())
    .filter((letter) => CODE_LETTERS.includes(letter))
    .slice(0, 4)
    .join('');
}

export function playerName(value: string): string {
  const clean = value.slice(0, 64).normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N} ]/gu, '')
    .trim()
    .replace(/ +/g, ' ');
  return Array.from(clean).slice(0, 16).join('') || 'Explorador';
}

function newCode(): string {
  return Array.from(
    crypto.getRandomValues(new Uint32Array(4)),
    (value) => CODE_LETTERS[value % CODE_LETTERS.length],
  ).join('');
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isBlock(value: unknown): value is Block {
  return typeof value === 'number' && Number.isInteger(value) && BLOCKS[value as Block] !== undefined;
}

function readPosition(message: Record<string, unknown>): PositionMessage | null {
  const { id, x, y, z, yaw, name } = message;
  if (typeof id !== 'string' || id.length === 0 || id.length > 64 || typeof name !== 'string') return null;
  if (!isNumber(x) || !isNumber(y) || !isNumber(z) || !isNumber(yaw)) return null;
  if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 1024) return null;
  return { t: 'pos', id, x, y, z, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)), name: playerName(name) };
}

export class Net {
  private session: Session | null = null;
  private roomSeed: number;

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

  async host(name: string): Promise<string> {
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = newCode();
      try {
        await this.start('host', code, name);
        return code;
      } catch (error) {
        if (!(error instanceof CodeInUse) || attempt === 3) throw error;
      }
    }
    throw new Error('No se pudo crear la partida');
  }

  async join(code: string, name: string): Promise<void> {
    const clean = code.trim().toUpperCase();
    if (clean.length !== 4 || normalizeCode(clean) !== clean) {
      throw new Error('Escribe las cuatro letras del código');
    }
    await this.start('guest', clean, name);
  }

  close(): void {
    const session = this.session;
    if (session) this.stop(session, new Error('La partida se cerró'), false);
  }

  private start(role: Role, code: string, name: string): Promise<void> {
    if (this.session) return Promise.reject(new Error('Ya tienes una partida abierta'));
    return new Promise<void>((resolve, reject) => {
      const id = `apolis-${code}`;
      const peer = role === 'host' ? new Peer(id) : new Peer();
      const session: Session = {
        peer, role, name: playerName(name), links: new Map(),
        pending: { resolve, reject }, timer: 0, positions: 0,
      };
      this.session = session;
      session.timer = window.setTimeout(() => {
        this.stop(session, new Error('La conexión tardó demasiado'));
      }, CONNECTION_TIMEOUT_MS);

      peer.on('open', () => {
        if (this.session !== session || !session.pending) return;
        if (role === 'host') {
          this.ready(session);
          return;
        }
        const connection = peer.connect(id, { reliable: true });
        if (connection) this.attach(session, connection);
        else this.stop(session, new Error('No se pudo abrir la partida'));
      });
      peer.on('connection', (connection) => {
        if (this.session !== session || role !== 'host' || session.links.has(connection.peer)) {
          connection.close();
        } else if (session.links.size >= 2) {
          this.rejectFullRoom(peer, connection);
        } else {
          this.attach(session, connection);
        }
      });
      peer.on('error', (error) => {
        if (this.session !== session || !session.pending) return;
        if (error.type === 'unavailable-id' && role === 'host') {
          this.stop(session, new CodeInUse('No se pudo reservar un código'));
        } else if (error.type === 'peer-unavailable') {
          this.stop(session, new Error('No encontramos esa partida'));
        } else {
          this.stop(session, new Error('No se pudo conectar a la partida'));
        }
      });
      peer.on('disconnected', () => {
        if (this.session !== session) return;
        if (session.pending) this.stop(session, new Error('Se perdió la conexión'));
        else if (role === 'host') this.notice('Por ahora no pueden entrar más jugadores');
      });
      peer.on('close', () => this.stop(session, new Error('Se cerró la conexión de la partida')));
    });
  }

  private rejectFullRoom(peer: Peer, connection: DataConnection): void {
    const timer = window.setTimeout(() => connection.close(), 1500);
    const deny = () => this.send(connection, { t: 'bye', id: peer.id });
    connection.on('close', () => window.clearTimeout(timer));
    connection.on('error', () => connection.close());
    if (connection.open) deny();
    else connection.on('open', deny);
  }

  private attach(session: Session, connection: DataConnection): void {
    const link: Link = { connection, active: false, timer: 0, snapshot: null };
    session.links.set(connection.peer, link);
    connection.on('close', () => this.drop(session, link));
    connection.on('error', () => this.drop(session, link));
    connection.on('data', (data) => this.receive(session, link, data));

    if (session.role === 'host') {
      link.timer = window.setTimeout(() => this.drop(session, link), CONNECTION_TIMEOUT_MS);
      const sendWorld = () => {
        if (this.session !== session || session.links.get(connection.peer) !== link) return;
        window.clearTimeout(link.timer);
        const data = this.world.data;
        for (let offset = 0; offset < data.length; offset += CHUNK_BYTES) {
          this.send(connection, {
            t: 'world', seed: this.roomSeed, offset,
            data: data.slice(offset, offset + CHUNK_BYTES).buffer,
          });
        }
        link.active = true;
      };
      if (connection.open) sendWorld();
      else connection.on('open', sendWorld);
    }
  }

  private receive(session: Session, link: Link, data: unknown): void {
    if (this.session !== session || session.links.get(link.connection.peer) !== link) return;
    if (typeof data !== 'object' || data === null) return;
    const message = data as Record<string, unknown>;

    if (message.t === 'bye' && session.role === 'guest' && typeof message.id === 'string') {
      if (message.id === link.connection.peer) {
        const text = session.pending ? 'La partida está llena' : 'El anfitrión salió de la partida';
        this.stop(session, new Error(text));
      } else if (link.active && message.id !== session.peer.id) {
        this.players.remove(message.id);
        this.notice('Un jugador salió de la partida');
      }
      return;
    }
    if (!link.active) {
      if (session.role === 'guest' && message.t === 'world') this.receiveWorld(session, link, message);
      return;
    }

    if (message.t === 'block') {
      const { x, y, z, b } = message;
      if (!isNumber(x) || !isNumber(y) || !isNumber(z) || !isBlock(b)) return;
      if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) return;
      if (!this.world.inBounds(x, y, z)) return;
      if (this.world.get(x, y, z) !== b) this.world.set(x, y, z, b, true, 'remote');
      // El anfitrión confirma el orden también al jugador que hizo el cambio.
      if (session.role === 'host') this.broadcast(session, { t: 'block', x, y, z, b });
    } else if (message.t === 'pos') {
      const position = readPosition(message);
      if (!position || position.id === session.peer.id) return;
      if (session.role === 'host' && position.id !== link.connection.peer) return;
      this.players.receive(position);
      if (session.role === 'host') this.broadcast(session, position, position.id);
    }
  }

  private receiveWorld(session: Session, link: Link, message: Record<string, unknown>): void {
    const { seed, offset, data } = message;
    const size = this.world.data.length;
    const expected = link.snapshot?.offset ?? 0;
    if (!isNumber(seed) || !Number.isSafeInteger(seed) || offset !== expected ||
        !(data instanceof ArrayBuffer) || data.byteLength !== Math.min(CHUNK_BYTES, size - expected) ||
        (link.snapshot !== null && link.snapshot.seed !== seed)) {
      this.stop(session, new Error('No se pudo recibir el mundo'));
      return;
    }

    const chunk = new Uint8Array(data);
    for (const block of chunk) {
      if (!isBlock(block)) {
        this.stop(session, new Error('No se pudo leer el mundo'));
        return;
      }
    }

    const snapshot = link.snapshot ?? { data: new Uint8Array(size), offset: 0, seed };
    link.snapshot = snapshot;
    snapshot.data.set(chunk, expected);
    snapshot.offset += chunk.length;
    if (snapshot.offset !== size) return;

    try {
      this.world.loadData(snapshot.data);
    } catch {
      this.stop(session, new Error('No se pudo cargar el mundo'));
      return;
    }
    this.roomSeed = snapshot.seed;
    link.snapshot = null;
    link.active = true;
    this.ready(session);
  }

  private ready(session: Session): void {
    const pending = session.pending;
    if (!pending) return;
    session.pending = null;
    window.clearTimeout(session.timer);
    session.positions = window.setInterval(() => {
      if (this.session !== session) return;
      const pose = this.getPose();
      if (pose) this.broadcast(session, { ...pose, t: 'pos', id: session.peer.id, name: session.name });
    }, POSITION_INTERVAL_MS);
    pending.resolve();
  }

  private broadcast(session: Session, message: Message, except?: string): void {
    for (const [id, link] of session.links) {
      if (link.active && id !== except) this.send(link.connection, message);
    }
  }

  private send(connection: DataConnection, message: Message): void {
    if (!connection.open) return;
    if (message.t === 'pos' && connection.dataChannel.bufferedAmount > MAX_POSITION_BACKLOG) return;
    connection.send(message);
  }

  private drop(session: Session, link: Link): void {
    const { connection, active, timer } = link;
    if (this.session !== session || session.links.get(connection.peer) !== link) return;
    session.links.delete(connection.peer);
    window.clearTimeout(timer);
    connection.close();

    if (session.role === 'guest') {
      const text = session.pending ? 'No se pudo abrir la partida' : 'Se perdió la conexión con el anfitrión';
      this.stop(session, new Error(text));
    } else if (active) {
      this.players.remove(connection.peer);
      this.broadcast(session, { t: 'bye', id: connection.peer });
      this.notice('Un jugador salió de la partida');
    }
  }

  private stop(session: Session, error: Error, showNotice = true): void {
    if (this.session !== session) return;
    this.session = null;
    window.clearTimeout(session.timer);
    window.clearInterval(session.positions);
    for (const link of session.links.values()) window.clearTimeout(link.timer);
    session.links.clear();
    session.peer.destroy();
    this.players.clear();
    if (session.pending) session.pending.reject(error);
    else if (showNotice) this.notice(error.message);
  }
}
