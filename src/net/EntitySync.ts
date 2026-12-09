import type * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import type { Monsters } from '../mobs/Monsters';
import type { Bestiary } from '../mobs/Bestiary';
import { pickText, type Animals } from '../farm2/Animals';
import type { Chests } from '../economy/Chests';
import { setOtherPlayers, type Prize, type SyncEntity } from '../mobs/MobSupport';
import type { GameMessage, Net } from './Net';
import type { RemotePlayers } from './RemotePlayers';

// El anfitrión es el dueño de monstruos, animales, cofres y la hora. Manda a cada invitado
// lo que tiene a menos de RANGE bloques unas 8 veces por segundo. El invitado solo dibuja copias
// y le pide al anfitrión los golpes, la comida de los animales y los cambios de cofres.
const SEND_INTERVAL = 0.125;
const TIME_INTERVAL = 2;
const RANGE = 60;
const FIELDS = 8;
const MAX_PENDING = 300;
// Diferencia de hora (en minutos de juego) a partir de la cual el invitado se pone en hora.
const TIME_TOLERANCE = 3;
// Seguridad: un invitado solo toca cofres que existen y que tiene cerca (con margen por el retraso de la red).
const CHEST_REACH = 10;

export interface SyncParts {
  ctx: GameContext;
  monsters: Monsters;
  bestiary: Bestiary;
  animals: Animals;
  chests: Chests;
}

interface Source {
  syncList(): SyncEntity[];
  applySync(list: readonly SyncEntity[]): void;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function floats(data: unknown): Float32Array | null {
  // PeerJS entrega un ArrayBuffer o un Uint8Array según el tamaño del mensaje.
  if (data instanceof ArrayBuffer) return data.byteLength % 4 === 0 ? new Float32Array(data) : null;
  if (data instanceof Uint8Array) return data.byteLength % 4 === 0 ? new Float32Array(data.slice().buffer) : null;
  return null;
}

export class EntitySync {
  private parts: SyncParts | null = null;
  private guest = false;
  private sendTimer = 0;
  private timeTimer = 0;
  private readonly pending: GameMessage[] = [];
  // Mensajes de la búsqueda del tesoro compartida: los atiende main.ts (el modo se carga aparte).
  onHunt: ((message: GameMessage, from: string) => void) | null = null;
  // Mascota y ropa de los demás (src/fun/).
  onFun: ((message: GameMessage, from: string) => void) | null = null;

  constructor(private readonly net: Net, private readonly players: RemotePlayers) {
    net.onGame = (message, from) => this.receive(message, from);
  }

  // Se llama al montar la partida. guest: estás en la partida de otro.
  attach(parts: SyncParts, guest: boolean): void {
    this.parts = parts;
    this.guest = guest;
    const { monsters, bestiary, animals, chests, ctx } = parts;
    monsters.replica = guest;
    bestiary.replica = guest;
    if (guest) {
      monsters.onRemoteHit = (id, p) => this.net.sendGame({ t: 'hit', m: 0, id, p });
      bestiary.onRemoteHit = (id, p) => this.net.sendGame({ t: 'hit', m: 1, id, p });
      animals.onRemoteFeed = (id) => this.net.sendGame({ t: 'feed', id });
      animals.onRemoteBuy = (k) => this.net.sendGame({ t: 'buy', k });
      animals.onRemotePick = (id) => this.net.sendGame({ t: 'pick', id });
      chests.onLocalChange = (k, i, d) => this.net.sendGame({ t: 'chest', k, i, d });
    } else {
      // Los monstruos del anfitrión persiguen también a los invitados.
      setOtherPlayers(ctx, () => this.players.positions());
      chests.onLocalChange = (k) => {
        const position = k.split(',').map(Number) as [number, number, number];
        this.net.sendGame({ t: 'chest', k, s: chests.stacks(position) });
      };
    }
    const queued = this.pending.splice(0);
    for (const message of queued) this.receive(message, '');
    // El invitado pregunta si ya hay una búsqueda del tesoro en marcha.
    if (guest) this.net.sendGame({ t: 'hunt', a: 'sync' });
  }

  // Relevo sin recargar: este móvil era invitado y pasa a anfitrión con la partida que ya tiene montada.
  // Monstruos y bichos dejan de ser copias. Los animales siguen como copias hasta la próxima carga
  // (el corral y sus datos son los del anfitrión de la nube).
  promote(): void {
    const parts = this.parts;
    if (!parts || !this.guest) return;
    parts.monsters.promote();
    parts.bestiary.promote();
    this.attach(parts, false);
  }

  update(dt: number): void {
    const parts = this.parts;
    if (!parts || this.guest || !this.net.isHost) return;
    this.sendTimer -= dt;
    this.timeTimer -= dt;
    if (this.timeTimer <= 0) {
      this.timeTimer = TIME_INTERVAL;
      this.net.sendGame({ t: 'time', ...parts.ctx.dayNight.serialize() });
    }
    if (this.sendTimer > 0) return;
    this.sendTimer = SEND_INTERVAL;
    const guests = this.net.guestIds;
    if (!guests.length) return;
    // Se recogen una vez y se filtran por invitado: cada uno recibe solo lo que tiene cerca.
    const lists = [parts.monsters.syncList(), parts.bestiary.syncList(), parts.animals.syncList()];
    for (const id of guests) {
      const where = this.players.positionOf(id);
      if (!where) continue;
      this.net.sendGame({ t: 'mobs', d: this.encode(lists, where) }, id);
    }
  }

  private encode(lists: SyncEntity[][], where: THREE.Vector3): ArrayBuffer {
    const near: Array<[number, SyncEntity]> = [];
    lists.forEach((list, module) => {
      for (const entry of list) {
        const dx = entry.x - where.x;
        const dz = entry.z - where.z;
        if (dx * dx + dz * dz <= RANGE * RANGE) near.push([module, entry]);
      }
    });
    const data = new Float32Array(near.length * FIELDS);
    near.forEach(([module, e], i) => {
      data.set([module, e.id, e.kind, e.x, e.y, e.z, e.rot, e.state], i * FIELDS);
    });
    return data.buffer;
  }

  private sources(parts: SyncParts): Source[] {
    return [parts.monsters, parts.bestiary, parts.animals];
  }

  private receive(message: GameMessage, from: string): void {
    if (message.t === 'hunt') {
      this.onHunt?.(message, from);
      return;
    }
    if (message.t === 'fun' || message.t === 'funx') {
      this.onFun?.(message, from);
      return;
    }
    const parts = this.parts;
    if (!parts) {
      // Mensajes que llegan antes de pulsar Entrar: los de cofres y hora se guardan.
      if (message.t !== 'mobs' && this.pending.length < MAX_PENDING) this.pending.push(message);
      return;
    }
    if (this.guest) this.receiveAsGuest(parts, message);
    else this.receiveAsHost(parts, message, from);
  }

  private receiveAsGuest(parts: SyncParts, message: GameMessage): void {
    switch (message.t) {
      case 'mobs': {
        const data = floats(message.d);
        if (!data) return;
        const lists: SyncEntity[][] = [[], [], []];
        for (let i = 0; i + FIELDS <= data.length; i += FIELDS) {
          const list = lists[data[i]];
          if (!list) continue;
          const [id, kind, x, y, z, rot, state] = data.subarray(i + 1, i + FIELDS);
          if (![id, kind, x, y, z, rot, state].every(Number.isFinite)) continue;
          list.push({ id, kind, x, y, z, rot, state });
        }
        this.sources(parts).forEach((source, i) => source.applySync(lists[i]));
        return;
      }
      case 'prize':
        this.givePrize(parts, message.items, message.text);
        return;
      case 'chest':
        if (typeof message.k === 'string') parts.chests.applyRemote(message.k, message.s);
        return;
      case 'time':
        this.setTime(parts, message);
        return;
    }
  }

  private receiveAsHost(parts: SyncParts, message: GameMessage, from: string): void {
    switch (message.t) {
      case 'hit': {
        const { m, id, p } = message;
        if (!isNumber(id) || !isNumber(p)) return;
        const power = Math.max(1, Math.min(2, Math.round(p)));
        const prize: Prize | null = m === 0 ? parts.monsters.hitById(id, power)
          : m === 1 ? parts.bestiary.hitById(id, power) : null;
        // El premio es para quien dio el golpe, en su propio móvil.
        if (prize && from) this.net.sendGame({ t: 'prize', items: prize.items, text: prize.text }, from);
        return;
      }
      case 'feed':
        if (isNumber(message.id)) parts.animals.feedById(message.id);
        return;
      case 'pick': {
        if (!isNumber(message.id)) return;
        const item = parts.animals.pickById(message.id);
        // Lo recoge quien llegó primero: va a su mochila, en su móvil.
        if (item && from) {
          const text = pickText(item);
          this.net.sendGame({ t: 'prize', items: [[item, 1]], text }, from);
        }
        return;
      }
      case 'buy':
        if (message.k === 'chicken' || message.k === 'cow' || message.k === 'pig' || message.k === 'sheep') parts.animals.addAnimal(message.k);
        return;
      case 'chest': {
        const { k, i, d } = message;
        if (typeof k !== 'string' || (typeof i !== 'string' && typeof i !== 'number') || !isNumber(d)) return;
        if (!this.chestNear(parts, k, from)) return;
        const stacks = parts.chests.applyDelta(k, i as never, d);
        // Todos (también quien lo cambió) reciben el contenido bueno del anfitrión.
        if (stacks) this.net.sendGame({ t: 'chest', k, s: stacks });
        return;
      }
    }
  }

  // El cofre existe en el mundo del anfitrión y el invitado que lo cambia está a menos de CHEST_REACH bloques.
  private chestNear(parts: SyncParts, key: string, from: string): boolean {
    const p = key.split(',').map(Number);
    if (p.length !== 3 || !p.every(Number.isSafeInteger) || !parts.chests.exists([p[0], p[1], p[2]])) return false;
    const where = from ? this.players.positionOf(from) : null;
    if (!where) return false;
    return Math.hypot(where.x - (p[0] + 0.5), where.y - p[1], where.z - (p[2] + 0.5)) <= CHEST_REACH;
  }

  private givePrize(parts: SyncParts, items: unknown, text: unknown): void {
    if (!Array.isArray(items)) return;
    for (const entry of items) {
      if (!Array.isArray(entry)) continue;
      const [item, count] = entry as unknown[];
      if (typeof item !== 'string' || !isNumber(count) || count <= 0 || count > 99 || item === '__proto__') continue;
      parts.ctx.inventory.add(item, Math.floor(count));
    }
    if (typeof text === 'string') parts.ctx.say(text.slice(0, 120));
  }

  private setTime(parts: SyncParts, message: GameMessage): void {
    const { day, timeMinutes } = message;
    if (!isNumber(day) || !isNumber(timeMinutes)) return;
    const dayNight = parts.ctx.dayNight;
    const local = dayNight.serialize();
    // Si el anfitrión ha pasado de día (o ha dormido), aquí también: crecen los cultivos.
    if (day > local.day) dayNight.sleep();
    const now = dayNight.serialize();
    if (now.day !== day || Math.abs(now.timeMinutes - timeMinutes) > TIME_TOLERANCE) {
      dayNight.deserialize({ day, timeMinutes });
    }
  }
}
