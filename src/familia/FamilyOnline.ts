import {
  Bytes, collection, doc, getDoc, getDocs, runTransaction, setDoc, writeBatch,
  type DocumentReference, type Firestore,
} from 'firebase/firestore';
import {
  get, onDisconnect, onValue, ref, remove, runTransaction as rtdbTransaction, serverTimestamp, set, type Database, type Unsubscribe,
} from 'firebase/database';
import { decodeSave, encodeSave, type Online } from '../online/Online';
import { STALE_MS } from '../online/FirePeer';
import type { SaveData } from '../save/SaveGame';
import { World } from '../world/World';
import { gensFor } from '../world/gen/WorldGens';
import { readPrefs, storePrefs, loadPrefs, NAME_KEY } from './Prefs';
import { PendingEdits, replayStash, TEXT_BACK, TEXT_HOST_BACK, TEXT_OFFLINE } from './Reconnect';
import type { BackupInfo, FamiliaDeps, FamilyApi, FamilyRole, Prefs, StartUi } from './types';

// Mundo de la familia (v0.8.5). Ver docs/FAMILIA.md.
// Nube: families/familia/world/main (semilla, época y trozos con la partida comprimida),
// families/familia/backups/{id} (las 10 últimas copias) y users/{uid}/family/main (inventario, sitio y ajustes de cada uno).
// Sala fija FAMI en Realtime Database: el primero que entra es el anfitrión, carga el mundo y lo guarda.

const FAMILY = 'familia';
// Dos salas fijas: si el anfitrión se corta de golpe, su sala sigue ocupada hasta que el servidor lo note
// (puede tardar minutos) y el relevo abre la otra. Vale la que tiene un anfitrión que late (FirePeer, host/b).
const ROOMS = ['FAMI', 'FAMB'];
const HANDOVER_FLAG = 'apolis.familia.handover';
// Ranura local con la memoria del que hace el relevo (solo unos segundos, entre guardar y recargar).
const RELAY_SLOT = 'familia-relevo';
type HostNode = { uid?: string; b?: number } | null;
const PART_BYTES = 900 * 1000;
const MAX_BACKUPS = 10;
const SAVE_MS = 2 * 60 * 1000;
const FIRST_SAVE_MS = 15 * 1000;
const HANDOVER_MS = 25 * 1000;
const ENTER_TIMEOUT_MS = 60 * 1000;
// Invitado que no consigue volver a la partida tras perder al anfitrión: pasado este tiempo recarga y entra de nuevo.
const REJOIN_RELOAD_MS = 75 * 1000;
// Si no se pudo entrar, se vuelve a intentar solo pasado este tiempo (mientras siga en la pantalla de inicio).
const ENTER_RETRY_MS = 30 * 1000;
export const OFF_KEY = 'apolis.familia.off';
const NOTICE_KEY = 'apolis.familia.notice';
// Inventario guardado en la sesión del navegador antes de recargar (por si no llegó a subirse a la nube).
const INV_KEY = 'apolis.familia.inv';

interface WorldMeta {
  v: number;
  epoch: number;
  seed: number;
  updatedAt: number;
  parts: number;
  size: number;
  by: string;
  // Sube en cada escritura. Un anfitrión solo escribe si la nube sigue en la que él cargó o escribió:
  // así un anfitrión antiguo que despierta no pisa lo que guardó el que le relevó.
  rev?: number;
}

interface Personal {
  inv?: string;
  pos?: { x: number; y: number; z: number; yaw: number; pitch: number };
  epoch?: number;
  prefs?: Prefs;
  nick?: string;
  t?: number;
}

class Stale extends Error {
  constructor(message: string, readonly cur: WorldMeta | null = null) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

function hash(bytes: Uint8Array): number {
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619);
  return h >>> 0;
}

function dayOf(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// Mundo recién hecho: semilla nueva y sin cambios. La base (aldea, estructuras) se monta al entrar.
function freshWorld(): SaveData {
  const seed = 1 + Math.floor(Math.random() * 99998);
  return {
    version: 1,
    seed,
    world: new World(seed, gensFor(seed)).exportDiff(),
    player: { x: 128.5, y: 40, z: 128.5, yaw: 0, pitch: 0 },
    extras: { farming: [], crops: [], flags: [] },
  };
}

// ---------- Nube (Firestore) ----------

class FamilyCloud {
  constructor(private readonly fs: Firestore, private readonly uid: string) {}

  private get worldRef(): DocumentReference {
    return doc(this.fs, 'families', FAMILY, 'world', 'main');
  }

  private backupRef(id: string): DocumentReference {
    return doc(this.fs, 'families', FAMILY, 'backups', id);
  }

  private async readParts(base: DocumentReference, parts: number, size: number): Promise<Uint8Array> {
    const all = new Uint8Array(size);
    let at = 0;
    for (let i = 0; i < parts; i++) {
      const b = (await getDoc(doc(base, 'parts', String(i)))).get('b') as Bytes | undefined;
      if (!b) throw new Error('Falta un trozo del mundo');
      const p = b.toUint8Array();
      all.set(p, at);
      at += p.length;
    }
    if (at !== size) throw new Error('Mundo incompleto');
    return all;
  }

  async meta(): Promise<WorldMeta | null> {
    return ((await getDoc(this.worldRef)).data() as WorldMeta | undefined) ?? null;
  }

  async loadWorld(): Promise<{ meta: WorldMeta; bytes: Uint8Array } | null> {
    const meta = await this.meta();
    if (!meta) return null;
    return { meta, bytes: await this.readParts(this.worldRef, meta.parts, meta.size) };
  }

  // Escribe el mundo solo si la época de la nube es la esperada (si alguien lo reinició, no se pisa) y, con rev,
  // si nadie más ha guardado desde la última lectura o escritura de este móvil. Devuelve la rev nueva.
  async writeWorld(bytes: Uint8Array, expect: number, epoch: number, seed: number, by: string, rev: number | null): Promise<number> {
    const worldRef = this.worldRef;
    let next = 0;
    await runTransaction(this.fs, async (tx) => {
      const cur = (await tx.get(worldRef)).data() as WorldMeta | undefined;
      if ((cur?.epoch ?? 0) !== expect) throw new Stale('Época distinta', cur ?? null);
      if (rev !== null && (cur?.rev ?? 0) !== rev) throw new Stale('Otro anfitrión guardó', cur ?? null);
      next = (cur?.rev ?? 0) + 1;
      const parts = Math.max(1, Math.ceil(bytes.length / PART_BYTES));
      for (let i = 0; i < parts; i++) {
        tx.set(doc(worldRef, 'parts', String(i)), { b: Bytes.fromUint8Array(bytes.slice(i * PART_BYTES, (i + 1) * PART_BYTES)) });
      }
      for (let i = parts; i < (cur?.parts ?? 0); i++) tx.delete(doc(worldRef, 'parts', String(i)));
      const meta: WorldMeta = { v: 1, epoch, seed, updatedAt: Date.now(), parts, size: bytes.length, by, rev: next };
      tx.set(worldRef, meta);
    });
    return next;
  }

  async listBackups(): Promise<Array<BackupInfo & { parts: number }>> {
    const snap = await getDocs(collection(this.fs, 'families', FAMILY, 'backups'));
    const out: Array<BackupInfo & { parts: number }> = [];
    snap.forEach((d) => {
      const v = d.data() as Partial<BackupInfo & { parts: number }>;
      if (typeof v.t !== 'number' || typeof v.parts !== 'number') return;
      out.push({ id: d.id, t: v.t, kind: v.kind ?? 'auto', by: String(v.by ?? ''), size: v.size ?? 0, parts: v.parts });
    });
    return out.sort((a, b) => b.t - a.t);
  }

  async writeBackup(bytes: Uint8Array, kind: BackupInfo['kind'], by: string, epoch: number, seed: number): Promise<void> {
    const t = Date.now();
    const id = `${String(t).padStart(15, '0')}-${this.uid.slice(0, 6)}`;
    const base = this.backupRef(id);
    const parts = Math.max(1, Math.ceil(bytes.length / PART_BYTES));
    const batch = writeBatch(this.fs);
    for (let i = 0; i < parts; i++) {
      batch.set(doc(base, 'parts', String(i)), { b: Bytes.fromUint8Array(bytes.slice(i * PART_BYTES, (i + 1) * PART_BYTES)) });
    }
    batch.set(base, { t, kind, by, epoch, seed, parts, size: bytes.length });
    await batch.commit();
  }

  async readBackup(id: string): Promise<{ bytes: Uint8Array; seed: number } | null> {
    const base = this.backupRef(id);
    const v = (await getDoc(base)).data() as { parts?: number; size?: number; seed?: number } | undefined;
    if (!v?.parts || !v.size) return null;
    return { bytes: await this.readParts(base, v.parts, v.size), seed: v.seed ?? 0 };
  }

  // Se quedan las 10 más nuevas. Las demás se borran con sus trozos.
  async prune(): Promise<void> {
    const list = await this.listBackups();
    const old = list.slice(MAX_BACKUPS);
    if (!old.length) return;
    const batch = writeBatch(this.fs);
    for (const b of old) {
      for (let i = 0; i < b.parts; i++) batch.delete(doc(this.backupRef(b.id), 'parts', String(i)));
      batch.delete(this.backupRef(b.id));
    }
    await batch.commit();
  }

  private get personalRef(): DocumentReference {
    return doc(this.fs, 'users', this.uid, 'family', 'main');
  }

  async loadPersonal(): Promise<Personal | null> {
    return ((await getDoc(this.personalRef)).data() as Personal | undefined) ?? null;
  }

  async savePersonal(p: Personal): Promise<void> {
    await setDoc(this.personalRef, p, { merge: true });
  }
}

// ---------- Sesión de la familia ----------

export class FamilySession implements FamilyApi {
  role: FamilyRole = 'off';
  engaged = false;
  private readonly db: Database;
  private readonly uid: string;
  private readonly cloud: FamilyCloud;
  private epoch = 0;
  // Revisión del mundo en la nube que cargó o escribió este móvil (ver WorldMeta.rev).
  private rev = 0;
  // Ya se ha cargado el mundo de la familia en la partida (useSave): si no se llega a entrar, se recarga.
  private worldApplied = false;
  // El perfil de la nube (inventario) se leyó bien. Sin eso no se sube el inventario (pisaría el bueno).
  private personalOk = false;
  // Anfitrión por relevo sin recargar: lo de la nube que no lleva la memoria del invitado (granja, animales...).
  private promotedBase: SaveData | null = null;
  private hostUid: string | null = null;
  private lostHost: string | null = null;
  private room = ROOMS[0];
  private serverOffset = 0;
  private frozen = false;
  private leaving = false;
  private lastWorldHash = -1;
  private lastPersonalHash = '';
  private loadedBytes: Uint8Array | null = null;
  private subs: Unsubscribe[] = [];
  private timers: number[] = [];
  private rejoining = false;
  // Los avisos de la base de datos (presencia, reinicio, hora del servidor) se ponen una sola vez.
  private listening = false;
  private resetSeen: unknown = undefined;
  // Anfitrión por relevo sin recargar: su partida se montó como invitado, así que al guardar se parte de
  // lo de la nube y se pone encima lo de la memoria (bloques, cofres, banderas y hora), como hace un invitado.
  private promoted = false;

  constructor(private readonly online: Online, private readonly deps: FamiliaDeps, private readonly ui: StartUi,
    private readonly onPrefs: (p: Prefs) => void) {
    const { fs, db } = online.services;
    this.db = db;
    this.uid = online.uid!;
    this.cloud = new FamilyCloud(fs, this.uid);
    deps.net.onSessionEnd = (_reason, role) => void this.onLost(role);
    this.pending = new PendingEdits(deps.world);
    // El móvil avisa antes que la base de datos de que se fue la red: se empieza a apuntar ya.
    addEventListener('offline', () => { if (this.engaged) this.pending.start(); });
  }

  // Reconexión: lo construido sin red y si la base de datos está conectada.
  private readonly pending: PendingEdits;
  private connected = true;
  private clearTimer = 0;

  private nick(): string {
    return this.deps.net.myName;
  }

  private factory = (id: string | null) => this.online.familyPeer(id);

  // Al entrar con la cuenta (o al recargar con ella): a la partida de la familia sin pulsar nada.
  autoStart(): void {
    let off = false;
    try { off = sessionStorage.getItem(OFF_KEY) === '1'; } catch { /* nada */ }
    if (off) {
      this.ui.offline(true);
      return;
    }
    if (this.role !== 'off' || this.deps.playing()) return;
    void this.begin();
  }

  private async begin(): Promise<void> {
    this.engaged = true;
    this.role = 'connecting';
    this.deps.net.trustColors = true;
    this.ui.busy('🏡 Entrando en el mundo de la familia…');
    let handover = false;
    try { handover = sessionStorage.getItem(HANDOVER_FLAG) === '1'; sessionStorage.removeItem(HANDOVER_FLAG); } catch { /* nada */ }
    // En un relevo no se espera a los ajustes de la nube.
    if (handover) void this.pullPrefs().catch(() => {});
    else await this.pullPrefs().catch(() => {});
    if (!this.listening) {
      this.listening = true;
      this.registerMember();
      this.watchReset();
      this.subs.push(onValue(ref(this.db, '.info/serverTimeOffset'), (snap) => { this.serverOffset = Number(snap.val()) || 0; }));
    }
    // Si dos entran a la vez, se dan un momento para verse (gana el uid menor). En un relevo no hace falta.
    if (!handover) await sleep(1500);
    const role = await this.elect(false);
    if (!role) {
      if (this.leaving) return;
      if (this.worldApplied) {
        // El mundo de la familia ya está en memoria: si se libera la pantalla, se guardaría encima del mundo del móvil.
        try { sessionStorage.setItem(OFF_KEY, '1'); } catch { /* nada */ }
        this.reloadWith('No se pudo entrar en el mundo de la familia. Juega en tu mundo de este móvil', 1500);
        return;
      }
      this.engaged = false;
      this.role = 'off';
      void remove(ref(this.db, `family/members/${this.uid}`)).catch(() => {});
      this.ui.free('No se pudo entrar en el mundo de la familia. Juega en tu mundo de este móvil');
      // Se vuelve a intentar solo si el niño sigue en la pantalla de inicio (no ha empezado su mundo del móvil).
      window.setTimeout(() => {
        let off = false;
        try { off = sessionStorage.getItem(OFF_KEY) === '1'; } catch { /* nada */ }
        if (this.role === 'off' && !off && !this.deps.playing() && !this.leaving) void this.begin();
      }, ENTER_RETRY_MS);
      return;
    }
    this.deps.lobby.enter();
  }

  // Ajustes guardados en la nube: si son más nuevos que los del móvil, se usan.
  private async pullPrefs(): Promise<void> {
    const p = await this.cloud.loadPersonal();
    const cloud = readPrefs(p?.prefs);
    if (cloud && cloud.t > loadPrefs().t) {
      storePrefs(cloud);
      this.onPrefs(cloud);
    }
    if (p?.nick && cloud && cloud.t >= loadPrefs().t) {
      try { localStorage.setItem(NAME_KEY, p.nick); } catch { /* nada */ }
      this.deps.net.setName(p.nick);
    }
  }

  private registerMember(): void {
    const me = ref(this.db, `family/members/${this.uid}`);
    // Tras cortes de conexión se vuelve a apuntar (onDisconnect se gasta al desconectar).
    this.subs.push(onValue(ref(this.db, '.info/connected'), (snap) => {
      this.onConnected(snap.val() === true);
      if (snap.val() !== true || !this.engaged) return;
      void onDisconnect(me).remove().then(() => set(me, { nick: this.nick(), t: serverTimestamp() })).catch(() => {});
    }));
  }

  // Sin red se apunta lo que se construye. Si vuelve sin que se corte la partida, ya llegó todo y se olvida.
  private onConnected(on: boolean): void {
    const was = this.connected;
    this.connected = on;
    window.clearTimeout(this.clearTimer);
    if (!this.engaged) return;
    if (!on) {
      this.pending.start();
      return;
    }
    if (!was) {
      this.clearTimer = window.setTimeout(() => {
        if (!this.rejoining && !this.leaving && this.connected && (this.deps.net.isHost || this.deps.net.isGuest)) {
          this.pending.resend(this.deps.world, (x, y, z, b) => this.deps.net.resendBlock(x, y, z, b));
        }
      }, 3000);
    }
  }

  // Espera a que vuelva la conexión con la base de datos (sin límite: el niño sigue jugando mientras).
  private waitConnected(): Promise<void> {
    if (this.connected && navigator.onLine !== false) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = window.setInterval(() => {
        if (this.leaving || (this.connected && navigator.onLine !== false)) {
          window.clearInterval(timer);
          resolve();
        }
      }, 500);
    });
  }

  // ¿Hay otro anfitrión que late en alguna sala? (al volver de un corte, otro puede haber tomado el relevo).
  private async otherLiveHost(): Promise<boolean> {
    try {
      const hosts = await Promise.all(ROOMS.map((r) => get(ref(this.db, `rooms/${r}/host`)).then((s) => s.val() as HostNode)));
      return hosts.some((v) => !!v?.uid && v.uid !== this.uid && typeof v.b === 'number' && Date.now() + this.serverOffset - v.b < STALE_MS);
    } catch {
      return false;
    }
  }

  // El anfitrión vuelve de un corte y otro guarda ya el mundo: guarda lo suyo y vuelve como invitado.
  private async backAsGuest(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    this.pending.stash();
    await Promise.race([this.savePersonal(), sleep(2500)]);
    this.reloadWith(TEXT_HOST_BACK, 300);
  }

  private watchReset(): void {
    this.subs.push(onValue(ref(this.db, 'family/reset'), (snap) => {
      const v = snap.val() as { epoch?: number; by?: string; kind?: string; t?: number } | null;
      const key = v?.t ?? null;
      if (this.resetSeen === undefined) {
        this.resetSeen = key;
        return;
      }
      if (key === this.resetSeen || !v) return;
      this.resetSeen = key;
      // Seguridad: el aviso solo vale si en Firestore hay de verdad un mundo de esa época, más nuevo que este.
      void this.cloud.meta().then((meta) => {
        if (!meta || typeof v.epoch !== 'number' || meta.epoch !== v.epoch || meta.epoch <= this.epoch) return;
        this.onReset(v);
      }).catch(() => {});
    }));
  }

  private onReset(v: { by?: string; kind?: string }): void {
    const by = typeof v.by === 'string' && v.by ? v.by.slice(0, 40) : 'Alguien';
    const text = v.kind === 'restore' ? `🌍 ${by} ha recuperado un mundo guardado`
      : v.kind === 'upload' ? `🌍 ${by} ha traído su mundo a la familia`
        : `🌍 ${by} ha empezado un mundo nuevo para la familia`;
    this.frozen = true;
    this.reloadWith(text, 2500);
  }

  private reloadWith(text: string, ms: number): void {
    this.leaving = true;
    // El inventario viaja también por la sesión del navegador: si la nube no llegó a guardarlo, no se pierde.
    if (this.personalOk && (this.role === 'host' || this.role === 'guest' || this.rejoining)) {
      try { sessionStorage.setItem(INV_KEY, JSON.stringify({ t: Date.now(), inv: JSON.stringify(this.deps.inventory.serialize()) })); } catch { /* nada */ }
    }
    this.deps.say(text);
    this.ui.busy(text);
    try { sessionStorage.setItem(NOTICE_KEY, text); } catch { /* nada */ }
    window.setTimeout(() => location.reload(), ms);
  }

  // Sala con anfitrión vivo: existe, no es el que se acaba de ir y late (o es de antes del latido y está presente).
  private liveHost(node: HostNode, members: Record<string, unknown>): boolean {
    if (!node?.uid || node.uid === this.uid) return false;
    if (typeof node.b === 'number') return Date.now() + this.serverOffset - node.b < STALE_MS;
    return node.uid !== this.lostHost && !!members[node.uid];
  }

  // Elige anfitrión: si hay uno vivo, se une. Si no, el de uid menor carga el mundo y abre una sala libre.
  // playing: ya está jugando (perdió al anfitrión). Si le toca ser anfitrión, guarda y recarga.
  private async elect(playing: boolean): Promise<'host' | 'guest' | null> {
    const start = Date.now();
    // Candidatos que no aparecen como anfitrión a tiempo: se saltan (desempate por uid sin esperas largas).
    const skipped = new Set<string>();
    for (;;) {
      if (this.leaving) return null;
      if (!playing && Date.now() - start > ENTER_TIMEOUT_MS) return null;
      if (playing && Date.now() - start > REJOIN_RELOAD_MS) {
        // Atascado sin poder volver (salas o conexiones que no responden): se recarga y se entra de nuevo.
        console.warn('Familia: no se pudo volver a la partida, se recarga');
        this.pending.stash();
        await Promise.race([this.savePersonal(), sleep(2500)]);
        this.reloadWith('🏡 Volviendo al mundo de la familia…', 300);
        return null;
      }
      let hosts: HostNode[] = [];
      let members: Record<string, unknown> = {};
      let handover: { uid?: string; t?: number } | null = null;
      try {
        [hosts, members, handover] = await Promise.all([
          Promise.all(ROOMS.map((r) => get(ref(this.db, `rooms/${r}/host`)).then((s) => s.val() as HostNode))),
          get(ref(this.db, 'family/members')).then((s) => (s.val() ?? {}) as Record<string, unknown>),
          get(ref(this.db, 'family/handover')).then((s) => s.val() as { uid?: string; t?: number } | null),
        ]);
      } catch {
        await sleep(2000);
        continue;
      }
      const live = hosts.findIndex((h) => this.liveHost(h, members));
      if (live >= 0) {
        const host = hosts[live]!;
        if (!playing) this.ui.busy('🏡 Uniéndome al mundo de la familia…');
        try {
          await this.deps.net.joinRoom(ROOMS[live], this.nick(), this.factory);
        } catch (error) {
          console.warn('Familia: unirse', error);
          await sleep(1500);
          continue;
        }
        this.role = 'guest';
        this.room = ROOMS[live];
        this.hostUid = host.uid!;
        // La época hace falta para guardar si luego este móvil releva al anfitrión: se reintenta.
        for (let i = 0; i < 3; i++) {
          const meta = await this.cloud.meta().catch(() => undefined);
          if (meta !== undefined) {
            this.epoch = meta?.epoch ?? 0;
            this.rev = meta?.rev ?? 0;
            break;
          }
          await sleep(1000);
        }
        return 'guest';
      }
      const ho = handover?.uid && Date.now() - (handover.t ?? 0) < HANDOVER_MS ? handover.uid : null;
      const dead = new Set(hosts.filter((h) => h?.uid && h.uid !== this.uid).map((h) => h!.uid!));
      if (this.lostHost) dead.add(this.lostHost);
      const ids = Object.keys(members).filter((u) => !dead.has(u) && !skipped.has(u)).sort();
      const mine = ho ? ho === this.uid : (ids.length === 0 || ids[0] === this.uid);
      if (!mine) {
        // El que hace el relevo está recargando: se le espera (el aviso caduca solo). A los demás, poco.
        if (await this.waitHost(ho ? 3000 : 3500) || ho) continue;
        // No ha abierto sala a tiempo: se pasa al siguiente.
        if (ids[0]) skipped.add(ids[0]);
        continue;
      }
      // Sala libre: sin anfitrión o la mía de antes.
      let free = hosts.findIndex((h) => !h?.uid || h.uid === this.uid);
      // Las dos salas ocupadas por anfitriones que ya no laten (cortes que el servidor aún no ha notado): se libera una.
      if (free < 0) free = await this.freeStaleRoom(hosts, members);
      if (free < 0) {
        await this.waitHost(2000);
        continue;
      }
      if (playing) {
        // Ya jugando como invitado: pasa a anfitrión sin recargar (ya tiene el mundo en memoria).
        // Si no se puede, se guarda lo que hay en memoria y se recarga como anfitrión.
        if (await this.promote(free)) return 'host';
        await this.becomeHost();
        return null;
      }
      this.ui.busy('🏡 Cargando el mundo de la familia…');
      try {
        await this.loadAsHost();
        await this.deps.net.hostRoom(ROOMS[free], this.nick(), this.factory);
      } catch (error) {
        console.warn('Familia: abrir sala', error);
        await sleep(1000);
        continue;
      }
      this.role = 'host';
      this.room = ROOMS[free];
      this.hostUid = this.uid;
      if (ho === this.uid) void remove(ref(this.db, 'family/handover')).catch(() => {});
      this.watchMyRoom();
      return 'host';
    }
  }

  // Libera una sala cuyo anfitrión lleva mucho sin latir (o no late y ya no está). Devuelve su índice o -1.
  private async freeStaleRoom(hosts: HostNode[], members: Record<string, unknown>): Promise<number> {
    const now = Date.now() + this.serverOffset;
    for (let i = 0; i < ROOMS.length; i++) {
      const h = hosts[i];
      if (!h?.uid) continue;
      const stale = typeof h.b === 'number' ? now - h.b > 3 * STALE_MS : !members[h.uid];
      if (!stale) continue;
      try {
        const res = await rtdbTransaction(ref(this.db, `rooms/${ROOMS[i]}/host`), (cur: HostNode) => {
          if (!cur?.uid) return null;
          return cur.uid === h.uid && cur.b === h.b ? null : undefined;
        });
        if (res.committed) return i;
      } catch (error) {
        console.warn('Familia: liberar sala', error);
      }
    }
    return -1;
  }

  // Espera a que aparezca un anfitrión que late en alguna sala. Devuelve si apareció.
  private waitHost(ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      let done = false;
      const unsubs: Unsubscribe[] = [];
      const finish = (found: boolean) => {
        if (done) return;
        done = true;
        unsubs.forEach((u) => u());
        resolve(found);
      };
      for (const r of ROOMS) {
        unsubs.push(onValue(ref(this.db, `rooms/${r}/host`), (s) => {
          const v = s.val() as HostNode;
          if (v?.uid && v.uid !== this.uid && v.uid !== this.lostHost && typeof v.b === 'number'
            && Date.now() + this.serverOffset - v.b < STALE_MS) window.setTimeout(() => finish(true), 200);
        }, () => finish(false)));
      }
      window.setTimeout(() => finish(false), ms);
    });
  }

  private async loadAsHost(): Promise<void> {
    let cur = await this.cloud.loadWorld();
    if (!cur) {
      // Primera vez: mundo nuevo para la familia.
      const fresh = freshWorld();
      const bytes = await encodeSave(fresh);
      try {
        await this.cloud.writeWorld(bytes, 0, 1, fresh.seed, this.nick(), null);
      } catch (error) {
        if (!(error instanceof Stale)) throw error;
      }
      cur = await this.cloud.loadWorld();
      if (!cur) throw new Error('Sin mundo');
    }
    const save = await decodeSave(cur.bytes);
    this.epoch = cur.meta.epoch;
    this.rev = cur.meta.rev ?? 0;
    this.loadedBytes = cur.bytes;
    this.lastWorldHash = hash(cur.bytes);
    // Relevo: lo que este móvil tenía en memoria (bloques, cofres, banderas y hora) va encima de lo de la nube.
    const stash = await this.deps.saveGame.load(RELAY_SLOT).catch(() => null);
    if (stash) {
      void this.deps.saveGame.remove(RELAY_SLOT).catch(() => {});
      const ex = stash.extras as { epoch?: number; t?: number };
      if (stash.seed === save.seed && ex.epoch === this.epoch && Date.now() - (ex.t ?? 0) < 5 * 60 * 1000) {
        save.world = stash.world;
        for (const k of ['flags', 'time', 'chests'] as const) if (stash.extras[k] !== undefined) save.extras[k] = stash.extras[k];
        this.lastWorldHash = -1;
      }
    }
    this.worldApplied = true;
    await this.deps.useSave(save);
  }

  // El anfitrión vigila su sala: si desaparece o es de otro, deja de serlo. Si hay otro anfitrión vivo en la
  // otra sala (le dieron por perdido, por ejemplo con la app en segundo plano), recarga sin pisar su mundo.
  private watchMyRoom(): void {
    let first = true;
    let grace = 0;
    const room = ref(this.db, `rooms/${this.room}/host`);
    this.subs.push(onValue(room, (snap) => {
      const v = snap.val() as { uid?: string } | null;
      if (first) { first = false; if (v?.uid === this.uid) return; }
      window.clearTimeout(grace);
      if (this.role !== 'host' || v?.uid === this.uid || this.leaving) return;
      if (v?.uid) { void this.onLost('host'); return; }
      // Sala vacía: tras un corte propio el servidor la borró y FirePeer la vuelve a reservar al reconectar.
      // Solo se da por perdida si sigue sin ser suya pasado un rato.
      grace = window.setTimeout(() => {
        void get(room).then((s) => {
          const now = s.val() as { uid?: string } | null;
          if (this.role === 'host' && now?.uid !== this.uid && !this.leaving) void this.onLost('host');
        }).catch(() => {});
      }, 6000);
    }));
    for (const r of ROOMS) {
      if (r === this.room) continue;
      this.subs.push(onValue(ref(this.db, `rooms/${r}/host`), (snap) => {
        const v = snap.val() as HostNode;
        if (this.role !== 'host' || this.leaving || !v?.uid || v.uid === this.uid || typeof v.b !== 'number') return;
        if (Date.now() + this.serverOffset - v.b >= STALE_MS) return;
        // Dos anfitriones vivos a la vez (uno se paró unos segundos y le relevaron): solo cede el de uid mayor.
        // Si cedieran los dos, recargarían los dos y la familia se quedaría sin anfitrión un buen rato.
        if (v.uid > this.uid) return;
        this.frozen = true;
        this.deps.net.close();
        void this.backAsGuest();
      }));
    }
  }

  // main avisa cuando la partida ya está montada.
  entered(): void {
    if (!this.engaged || this.role === 'off' || this.role === 'connecting') return;
    void this.afterEnter();
  }

  private async afterEnter(): Promise<void> {
    let notice = '';
    try {
      notice = sessionStorage.getItem(NOTICE_KEY) ?? '';
      sessionStorage.removeItem(NOTICE_KEY);
    } catch { /* nada */ }
    // «No hay perfil» no es lo mismo que «no se pudo leer»: sin lectura buena no se sube el inventario.
    const read = await this.readPersonal(3);
    const p = read.ok ? read.p : null;
    if (read.ok) this.personalOk = true;
    else this.retryPersonal();
    let inv = p?.inv;
    try {
      const raw = sessionStorage.getItem(INV_KEY);
      sessionStorage.removeItem(INV_KEY);
      const st = raw ? JSON.parse(raw) as { t?: number; inv?: string } : null;
      if (read.ok && st?.inv && Date.now() - (st.t ?? 0) < 5 * 60 * 1000 && (st.t ?? 0) > (p?.t ?? 0)) inv = st.inv;
    } catch { /* nada */ }
    if (inv) {
      try { this.deps.inventory.deserialize(JSON.parse(inv)); } catch { /* nada */ }
    }
    const pos = p?.pos;
    if (pos && p?.epoch === this.epoch && [pos.x, pos.y, pos.z].every(Number.isFinite) && Math.abs(pos.x) < 4096 && Math.abs(pos.z) < 4096) {
      this.deps.player.pos.set(pos.x, pos.y, pos.z);
      this.deps.player.yaw = pos.yaw;
      this.deps.player.pitch = pos.pitch;
      this.deps.player.vel.set(0, 0, 0);
    } else {
      this.deps.spawn();
    }
    // Lo construido sin red antes de recargar (el anfitrión que se cortó y vuelve como invitado).
    const replayed = replayStash(this.deps.world);
    if (replayed && notice === TEXT_HOST_BACK) notice = TEXT_BACK;
    this.deps.say(notice || (this.role === 'host' ? '🏡 Mundo de la familia' : '🏡 Estás en el mundo de la familia'));
    this.startTimers();
    if (this.role === 'host') void this.dailyBackup().catch((e) => console.warn('Copia del día', e));
  }

  private async readPersonal(tries: number): Promise<{ ok: boolean; p: Personal | null }> {
    for (let i = 0; i < tries; i++) {
      try {
        return { ok: true, p: await this.cloud.loadPersonal() };
      } catch (error) {
        console.warn('Familia: leer perfil', error);
        if (i + 1 < tries) await sleep(1500);
      }
    }
    return { ok: false, p: null };
  }

  // Sigue intentando leer el perfil cada 20 s. Cuando lo consigue pone el inventario de la nube (el bueno).
  private retryPersonal(): void {
    const timer = window.setInterval(() => {
      if (this.leaving || this.personalOk) { window.clearInterval(timer); return; }
      void this.readPersonal(1).then(({ ok, p }) => {
        if (!ok || this.personalOk) return;
        this.personalOk = true;
        window.clearInterval(timer);
        if (p?.inv) {
          try { this.deps.inventory.deserialize(JSON.parse(p.inv)); } catch { /* nada */ }
        }
      });
    }, 20000);
  }

  private startTimers(): void {
    if (this.timers.length) return;
    this.timers.push(window.setInterval(() => {
      void this.saveWorld().then(() => this.maybeFullHost());
      void this.savePersonal();
    }, SAVE_MS));
    this.timers.push(window.setTimeout(() => void this.saveWorld(), FIRST_SAVE_MS));
    const flush = () => { void this.saveWorld(); void this.savePersonal(); };
    addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
    addEventListener('pagehide', () => {
      flush();
      // Al cerrar la app, la sala y la presencia se borran ya: el relevo no espera al corte del servidor.
      if (this.leaving) return;
      void remove(ref(this.db, `family/members/${this.uid}`)).catch(() => {});
      if (this.role === 'host') this.deps.net.close();
    });
  }

  // Copia automática: la primera partida de cada día.
  private async dailyBackup(): Promise<void> {
    if (!this.loadedBytes) return;
    const list = await this.cloud.listBackups();
    const today = dayOf(Date.now());
    if (list.some((b) => b.kind === 'auto' && dayOf(b.t) === today)) return;
    const save = await decodeSave(this.loadedBytes);
    await this.cloud.writeBackup(this.loadedBytes, 'auto', '', this.epoch, save.seed);
    await this.pruneIfAdmin();
  }

  // La limpieza de copias viejas solo la hace un administrador (las reglas no dejan borrar copias a los demás).
  // Si no lo es, no borra y no falla: lo hará papá la próxima vez que juegue.
  private async pruneIfAdmin(): Promise<void> {
    if (!await this.online.isAdmin()) return;
    await this.cloud.prune().catch((error) => console.warn('Familia: limpiar copias', error));
  }

  // Partida actual como la guarda el anfitrión (sin inventario: cada uno tiene el suyo).
  private async snapshot(): Promise<SaveData | null> {
    if (this.role === 'host' && !this.promoted) {
      const s = this.deps.collect();
      s.extras = { ...s.extras };
      delete s.extras.inventory;
      return s;
    }
    if (this.role !== 'guest' && this.role !== 'host') return null;
    // Invitado (o anfitrión por relevo sin recargar): lo del anfitrión en la nube con los bloques, cofres, banderas y hora que tiene en memoria.
    // El anfitrión por relevo lee la nube una sola vez (no en cada guardado).
    let s: SaveData;
    if (this.role === 'host') {
      const base = this.promotedBase ?? await this.loadPromotedBase();
      if (!base) return null;
      s = { ...base, extras: { ...base.extras } };
    } else {
      const cur = await this.cloud.loadWorld();
      if (!cur) return null;
      s = await decodeSave(cur.bytes);
    }
    if (s.seed !== this.deps.world.seed) return s;
    s.world = this.deps.world.exportDiff();
    const chests = this.deps.game()?.crafting.chests.serialize();
    s.extras = { ...s.extras, flags: this.deps.flags.serialize(), time: this.deps.dayNight.serialize() };
    if (chests !== undefined) s.extras.chests = chests;
    return s;
  }

  // Anfitrión por relevo: lo de la nube que la memoria del invitado no tiene. Su época y rev valen para guardar.
  private async loadPromotedBase(): Promise<SaveData | null> {
    for (let i = 0; i < 3 && !this.promotedBase; i++) {
      try {
        const cur = await this.cloud.loadWorld();
        if (!cur) return null;
        const save = await decodeSave(cur.bytes);
        this.epoch = cur.meta.epoch;
        this.rev = cur.meta.rev ?? 0;
        this.promotedBase = save;
      } catch (error) {
        console.warn('Familia: leer mundo en el relevo', error);
        await sleep(1500);
      }
    }
    return this.promotedBase;
  }

  private async saveWorld(force = false, retry = true): Promise<void> {
    if (this.role !== 'host' || this.frozen) return;
    try {
      const s = await this.snapshot();
      if (!s) return;
      const bytes = await encodeSave(s);
      const h = hash(bytes);
      if (h === this.lastWorldHash && !force) return;
      this.rev = await this.cloud.writeWorld(bytes, this.epoch, this.epoch, s.seed, this.nick(), this.rev);
      this.lastWorldHash = h;
      this.loadedBytes = bytes;
    } catch (error) {
      if (error instanceof Stale) await this.onStale(error.cur, retry);
      else console.warn('Familia: guardar mundo', error);
    }
  }

  // La nube no está como la dejó este móvil. Mundo nuevo: se recarga. Otro anfitrión guardó: si este sigue siendo
  // el anfitrión que late y no hay otro, lo de la nube es de un anfitrión antiguo y se sigue. Si no, se vuelve como invitado.
  private async onStale(cur: WorldMeta | null, retry: boolean): Promise<void> {
    const meta = cur ?? await this.cloud.meta().catch(() => null);
    if (!meta || this.leaving) return;
    if (meta.epoch !== this.epoch && this.epoch !== 0) {
      this.frozen = true;
      this.reloadWith('🌍 Hay un mundo nuevo para la familia', 1500);
      return;
    }
    if (retry && (this.epoch === 0 || await this.stillMine())) {
      this.epoch = meta.epoch;
      this.rev = meta.rev ?? 0;
      await this.saveWorld(true, false);
      return;
    }
    console.warn('Familia: otro anfitrión guardó el mundo, este vuelve como invitado');
    this.frozen = true;
    this.deps.net.close();
    await this.backAsGuest();
  }

  // ¿Sigue siendo este móvil el anfitrión de su sala y no hay otro vivo?
  private async stillMine(): Promise<boolean> {
    try {
      const v = (await get(ref(this.db, `rooms/${this.room}/host`))).val() as HostNode;
      return v?.uid === this.uid && !await this.otherLiveHost();
    } catch {
      return false;
    }
  }

  // El anfitrión por relevo se queda solo: pasa a anfitrión completo (recarga y carga granja, animales... de la nube
  // con lo de su memoria encima). Así lo que haga desde ahora se guarda entero.
  private maybeFullHost(): void {
    if (!this.promoted || this.role !== 'host' || this.frozen || this.leaving) return;
    if (this.deps.net.guestIds.length > 0 || !this.deps.playing() || this.deps.calm?.() === false) return;
    void this.becomeHost();
  }

  private async savePersonal(extra: Partial<Personal> = {}): Promise<void> {
    if (!this.engaged || this.role === 'connecting') {
      if (Object.keys(extra).length) await this.cloud.savePersonal({ ...extra, t: Date.now() }).catch(() => {});
      return;
    }
    const { player, inventory } = this.deps;
    // Sin haber leído bien el perfil de la nube no se sube inventario ni sitio (serían los del mundo del móvil).
    const p: Personal = this.personalOk ? {
      inv: JSON.stringify(inventory.serialize()),
      pos: { x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: player.yaw, pitch: player.pitch },
      epoch: this.epoch,
      ...extra,
    } : { ...extra };
    if (!this.personalOk && !Object.keys(extra).length) return;
    const key = JSON.stringify(p);
    if (key === this.lastPersonalHash && !Object.keys(extra).length) return;
    await this.cloud.savePersonal({ ...p, t: Date.now() }).then(() => { this.lastPersonalHash = key; })
      .catch((e) => console.warn('Familia: guardar perfil', e));
  }

  savePrefs(prefs: Prefs, nick: string): void {
    void this.savePersonal({ prefs, nick });
    if (this.engaged) void set(ref(this.db, `family/members/${this.uid}`), { nick, t: serverTimestamp() }).catch(() => {});
  }

  // Se perdió la partida: el invitado busca al nuevo anfitrión, el anfitrión guarda y vuelve a entrar.
  private async onLost(role: 'host' | 'guest'): Promise<void> {
    if (!this.engaged || this.leaving || this.frozen) return;
    // Sin red es este móvil el que se ha cortado, no el anfitrión.
    const offline = !this.connected || navigator.onLine === false;
    if (role === 'host' || this.role === 'host') {
      if (offline) {
        // Sin red no se puede guardar: se espera a que vuelva (sin guardar entretanto encima de nadie).
        this.frozen = true;
        this.pending.start();
        this.deps.say(TEXT_OFFLINE);
        await this.waitConnected();
        if (this.leaving) return;
        this.frozen = false;
      }
      if (await this.otherLiveHost()) {
        // Otro tomó el relevo mientras tanto: no se pisa su mundo en la nube y se vuelve como invitado.
        this.frozen = true;
        await this.backAsGuest();
        return;
      }
      this.leaving = true;
      await this.saveWorld(true);
      await this.savePersonal();
      this.reloadWith('🏡 Volviendo al mundo de la familia…', 300);
      return;
    }
    if (this.rejoining) return;
    this.rejoining = true;
    if (!offline) this.lostHost = this.hostUid;
    this.role = 'connecting';
    this.pending.start();
    this.deps.say(offline ? TEXT_OFFLINE : '🏡 El que guardaba el mundo se ha ido. Seguimos jugando…');
    try {
      await this.waitConnected();
      const role = await this.elect(true);
      if (role === 'guest') {
        // Cofres del nuevo anfitrión (llegan con el mundo).
        const meta = this.deps.net.hostMeta as { chests?: unknown } | null;
        if (meta?.chests) this.deps.game()?.crafting.chests.deserialize(meta.chests);
      }
      // Lo construido mientras tanto se manda ahora a los demás.
      if (role) this.pending.replay(this.deps.world);
      if (role === 'guest') this.deps.say(offline ? TEXT_BACK : '🏡 ¡Seguimos en el mundo de la familia!');
    } finally {
      this.rejoining = false;
    }
  }

  // Relevo sin recargar (v0.9.2): el invitado abre la sala con la partida que tiene montada, manda el estado,
  // mueve los monstruos y guarda en la nube. De 11 a 13 s con recarga a unos 5 s.
  private async promote(free: number): Promise<boolean> {
    if (this.leaving) return false;
    await set(ref(this.db, 'family/handover'), { uid: this.uid, t: Date.now() }).catch(() => {});
    if (!this.deps.promote()) return false;
    this.promoted = true;
    this.role = 'host';
    try {
      await this.deps.net.hostRoom(ROOMS[free], this.nick(), this.factory);
    } catch (error) {
      console.warn('Familia: abrir sala en el relevo', error);
      return false;
    }
    this.room = ROOMS[free];
    this.hostUid = this.uid;
    this.lostHost = null;
    void remove(ref(this.db, 'family/handover')).catch(() => {});
    this.watchMyRoom();
    this.deps.say('🏡 Ahora tu móvil guarda el mundo de la familia');
    // Lo de la memoria sube ya a la nube (el anfitrión anterior pudo no guardar lo último).
    this.lastWorldHash = -1;
    window.setTimeout(() => void this.saveWorld(true), 1500);
    return true;
  }

  // Relevo con recarga (respaldo si no se puede sin recargar): sube lo que tiene en memoria y recarga.
  private async becomeHost(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    await set(ref(this.db, 'family/handover'), { uid: this.uid, t: Date.now() }).catch(() => {});
    // Lo de la memoria se guarda en el móvil (rápido) y se sube a la nube ya como anfitrión tras recargar.
    try {
      const chests = this.deps.game()?.crafting.chests.serialize();
      const extras: Record<string, unknown> = {
        epoch: this.epoch, t: Date.now(), flags: this.deps.flags.serialize(), time: this.deps.dayNight.serialize(),
      };
      if (chests !== undefined) extras.chests = chests;
      const { player } = this.deps;
      await this.deps.saveGame.save(RELAY_SLOT, {
        version: 1, seed: this.deps.world.seed, world: this.deps.world.exportDiff(),
        player: { x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: player.yaw, pitch: player.pitch }, extras,
      });
    } catch (error) {
      console.warn('Familia: relevo', error);
    }
    await Promise.race([this.savePersonal(), sleep(1000)]);
    try { sessionStorage.setItem(HANDOVER_FLAG, '1'); } catch { /* nada */ }
    this.reloadWith('🏡 Ahora tu móvil guarda el mundo de la familia', 200);
  }

  // ---------- Copias, reinicio, recuperar y subir ----------

  listBackups(): Promise<BackupInfo[]> {
    return this.cloud.listBackups();
  }

  private async replaceWorld(kind: 'reset' | 'restore' | 'upload', next: { bytes: Uint8Array; seed: number }): Promise<void> {
    const cur = await this.cloud.loadWorld();
    const by = this.nick();
    if (cur) {
      // Copia de lo que hay ahora (con lo último de la memoria si se está jugando).
      let bytes = cur.bytes;
      let seed = cur.meta.seed;
      try {
        const s = await this.snapshot();
        if (s) { bytes = await encodeSave(s); seed = s.seed; }
      } catch { /* se copia lo de la nube */ }
      await this.cloud.writeBackup(bytes, kind, by, cur.meta.epoch, seed);
    }
    const expect = cur?.meta.epoch ?? 0;
    const epoch = expect + 1;
    this.frozen = true;
    try {
      await this.cloud.writeWorld(next.bytes, expect, epoch, next.seed, by, null);
    } catch (error) {
      this.frozen = false;
      throw error;
    }
    await this.pruneIfAdmin();
    // El aviso se reintenta: sin él los demás seguirían jugando un mundo que ya no se guarda.
    let told = false;
    for (let i = 0; i < 5 && !told; i++) {
      try {
        await set(ref(this.db, 'family/reset'), { epoch, by, kind, t: serverTimestamp() });
        told = true;
      } catch (error) {
        console.warn('Familia: aviso de mundo nuevo', error);
        await sleep(2000);
      }
    }
    // Quien lo hace sin estar jugando en la familia no recibe su propio aviso: se recarga igual (y si no salió el aviso, también).
    if (!this.engaged || !told) this.reloadWith('🌍 Listo', 1500);
  }

  async resetWorld(): Promise<string> {
    const fresh = freshWorld();
    await this.replaceWorld('reset', { bytes: await encodeSave(fresh), seed: fresh.seed });
    return 'Mundo nuevo listo. Todos volvéis a empezar en él';
  }

  async restore(id: string): Promise<string> {
    const b = await this.cloud.readBackup(id);
    if (!b) return 'No se encontró esa copia';
    const save = await decodeSave(b.bytes);
    await this.replaceWorld('restore', { bytes: b.bytes, seed: save.seed });
    return 'Mundo recuperado';
  }

  async uploadLocal(save: SaveData): Promise<string> {
    const s: SaveData = { ...save, extras: { ...save.extras } };
    delete s.extras.inventory;
    await this.replaceWorld('upload', { bytes: await encodeSave(s), seed: s.seed });
    return 'Tu mundo ya es el de la familia';
  }

  async leave(): Promise<void> {
    this.leaving = true;
    await this.saveWorld(true);
    await this.savePersonal();
    this.subs.forEach((u) => u());
    this.subs = [];
    await remove(ref(this.db, `family/members/${this.uid}`)).catch(() => {});
    this.deps.net.close();
  }
}
