import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider, connectAuthEmulator, getAuth, onAuthStateChanged, signInWithCredential, signInWithPopup,
  signOut as fbSignOut, type Auth, type User,
} from 'firebase/auth';
import {
  Bytes, connectFirestoreEmulator, doc, getDoc, getFirestore, setDoc, writeBatch, type Firestore,
} from 'firebase/firestore';
import {
  connectDatabaseEmulator, getDatabase, onDisconnect, onValue, ref, remove, serverTimestamp, set, type Database,
} from 'firebase/database';
import type { FirebaseConfig } from './firebaseConfig';
import type { SaveData } from '../save/SaveGame';
import { MAX_WORLD_BYTES, pack, unpack } from '../world/WorldDiff';
import { FirePeer, isPermission } from './FirePeer';
import type { PeerLike } from '../net/Transport';
import { DualPeer } from './DualPeer';

// Todo lo online de Apolis (se carga con import dinámico solo si hay configuración):
// cuenta de Google, guardado en la nube, presencia, amigos por código y transporte para jugar por internet.

const SYNC_INTERVAL_MS = 2 * 60 * 1000;
const PART_BYTES = 900 * 1000;
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
// Claves de localStorage que no viajan en el perfil (son de este móvil).
const LOCAL_ONLY = /^apolis\.(savedAt|online\.)/;
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export interface Friend {
  uid: string;
  nick: string;
  online: boolean;
  room: string | null;
}

export type Phase = 'out' | 'checking' | 'in' | 'private' | 'error';

export interface OnlineState {
  phase: Phase;
  familyCode: string | null;
  friends: Friend[];
  // Texto corto para los niños (estado del guardado en la nube).
  note: string;
}

export interface OnlineHooks {
  nick(): string;
  // Partida guardada en el móvil (la de IndexedDB) o la que se está jugando ahora mismo.
  currentSave(): Promise<SaveData | null>;
  writeLocalSave(data: SaveData): Promise<void>;
  // Verdadero mientras se juega la partida propia (no la de un amigo).
  playingOwn(): boolean;
  playing(): boolean;
  askConflict(): Promise<'cloud' | 'local'>;
  onState(state: OnlineState): void;
  onRelay(): void;
}

interface Profile {
  nick?: string;
  familyCode?: string;
  friends?: Array<{ uid: string; nick: string }>;
  keys?: Array<{ k: string; v: string }>;
  updatedAt?: number;
}

interface WorldMeta {
  v: number;
  updatedAt: number;
  parts: number;
  size: number;
}

const params = new URLSearchParams(location.search);
// Seguridad: los emuladores (?emu, ?fakeuser) solo valen con el juego servido desde este ordenador.
// En la web publicada un enlace con ?emu no cambia nada.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const EMU = LOCAL_HOST && params.has('emu');

// Copia de las claves apolis.* de este móvil (medallas, capítulos, ajustes, regalo diario...).
function readKeys(): Array<{ k: string; v: string }> {
  const out: Array<{ k: string; v: string }> = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('apolis.') || LOCAL_ONLY.test(k)) continue;
      out.push({ k, v: localStorage.getItem(k) ?? '' });
    }
  } catch {
    // Sin localStorage no hay perfil que subir.
  }
  return out.sort((a, b) => a.k.localeCompare(b.k));
}

function writeKeys(keys: Array<{ k: string; v: string }> | undefined): void {
  if (!keys) return;
  try {
    for (const { k, v } of keys) if (k.startsWith('apolis.') && !LOCAL_ONLY.test(k)) localStorage.setItem(k, v);
  } catch {
    // Nada.
  }
}

// JSON con Uint8Array dentro (por si algún módulo guarda bytes en extras).
const toJson = (value: unknown) => JSON.stringify(value, (_k, v: unknown) =>
  v instanceof Uint8Array ? { $u8: Array.from(v) } : v);
const fromJson = (text: string) => JSON.parse(text, (_k, v: unknown) =>
  v && typeof v === 'object' && Array.isArray((v as { $u8?: unknown }).$u8) ? new Uint8Array((v as { $u8: number[] }).$u8) : v);

function hash(bytes: Uint8Array): number {
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619);
  return h >>> 0;
}

// Partida entera a bytes: [4 bytes largo][datos (JSON comprimido)][mundo como diferencia comprimida].
export async function encodeSave(save: SaveData): Promise<Uint8Array> {
  const meta = await pack(new TextEncoder().encode(toJson({ seed: save.seed, player: save.player, extras: save.extras })));
  // v0.9: save.world ya es la diferencia del mundo por zonas, solo se comprime.
  const world = await pack(save.world);
  const out = new Uint8Array(4 + meta.length + world.length);
  new DataView(out.buffer).setUint32(0, meta.length);
  out.set(meta, 4);
  out.set(world, 4 + meta.length);
  return out;
}

export async function decodeSave(bytes: Uint8Array): Promise<SaveData> {
  const len = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
  // Seguridad: la partida viene de la nube (la escribe cualquiera de la familia): tamaño acotado al descomprimir.
  if (len > bytes.byteLength - 4) throw new Error('Partida rota');
  const meta = fromJson(new TextDecoder().decode(await unpack(bytes.subarray(4, 4 + len), MAX_WORLD_BYTES))) as {
    seed: number; player: SaveData['player']; extras: Record<string, unknown>;
  } | null;
  if (!meta || typeof meta !== 'object' || !Number.isFinite(meta.seed)) throw new Error('Partida rota');
  const world = await unpack(bytes.subarray(4 + len), MAX_WORLD_BYTES);
  return { version: 1, seed: meta.seed, world, player: meta.player, extras: meta.extras ?? {} };
}

export class Online {
  private readonly auth: Auth;
  private readonly fs: Firestore;
  private readonly db: Database;
  private user: User | null = null;
  private state: OnlineState = { phase: 'out', familyCode: null, friends: [], note: '' };
  private profile: Profile = {};
  private presence: Record<string, { nick?: string; room?: string | null }> = {};
  private unsubPresence: (() => void) | null = null;
  private timer = 0;
  private lastHash = -1;
  private ready = false;
  private blocked = false;
  private room: string | null = null;
  private busy: Promise<void> | null = null;
  private adminCheck: Promise<boolean> | null = null;
  // Verdadero cuando ya se miró la nube tras entrar (el mundo de la familia espera a esto).
  settled = false;
  onSettled: (() => void) | null = null;

  constructor(config: FirebaseConfig, private readonly slot: string, private readonly hooks: OnlineHooks) {
    const app = initializeApp(config);
    this.auth = getAuth(app);
    this.fs = getFirestore(app);
    this.db = getDatabase(app);
    // Pruebas con los emuladores de Firebase: ?emu (solo conecta con este ordenador).
    // ?emu=200 suma 200 a los puertos (emuladores propios de una prueba sin tocar los de otra).
    if (EMU) {
      const plus = Math.max(0, Math.min(1000, Number(params.get('emu')) || 0));
      connectAuthEmulator(this.auth, `http://127.0.0.1:${9099 + plus}`, { disableWarnings: true });
      connectFirestoreEmulator(this.fs, '127.0.0.1', 8085 + plus);
      connectDatabaseEmulator(this.db, '127.0.0.1', 9000 + plus);
    }
    onAuthStateChanged(this.auth, (user) => void this.onUser(user));
    addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void this.syncNow();
    });
    addEventListener('pagehide', () => void this.syncNow());
  }

  get signedIn(): boolean {
    return this.state.phase === 'in';
  }

  get uid(): string | null {
    return this.user?.uid ?? null;
  }

  private emit(patch: Partial<OnlineState>): void {
    this.state = { ...this.state, ...patch };
    this.hooks.onState(this.state);
    // Aviso para módulos que dependen de la cuenta (Mi barrio): solo la fase, nada personal.
    dispatchEvent(new CustomEvent('apolis-online', { detail: { phase: this.state.phase } }));
  }

  // ---------- Clave de Mi barrio (families/familia/config/main, campo barrioKey, solo cuentas permitidas) ----------

  async regionKey(): Promise<string | null> {
    if (this.state.phase !== 'in') return null;
    const snap = await getDoc(doc(this.fs, 'families', 'familia', 'config', 'main'));
    const key = snap.get('barrioKey') as unknown;
    return typeof key === 'string' && key.length >= 40 ? key : null;
  }

  // Texto de la configuración familiar (por ejemplo schoolName). Solo con cuenta permitida, nunca en el repositorio.
  async familyText(field: string): Promise<string | null> {
    if (this.state.phase !== 'in') return null;
    const snap = await getDoc(doc(this.fs, 'families', 'familia', 'config', 'main'));
    const value = snap.get(field) as unknown;
    return typeof value === 'string' && value.trim() ? value.trim().slice(0, 40) : null;
  }

  // Administrador (papá): su correo está en admins/ (lo rellena él en la consola). Solo un administrador puede
  // reiniciar, recuperar o subir el mundo de la familia y borrar copias (lo exigen también las reglas).
  isAdmin(): Promise<boolean> {
    const email = this.user?.email;
    if (!email || this.state.phase !== 'in') return Promise.resolve(false);
    this.adminCheck ??= getDoc(doc(this.fs, 'admins', email.toLowerCase())).then((snap) => snap.exists()).catch(() => {
      // Sin red no se guarda la respuesta: se vuelve a mirar la próxima vez.
      this.adminCheck = null;
      return false;
    });
    return this.adminCheck;
  }

  async signIn(): Promise<void> {
    const fake = params.get('fakeuser');
    if (EMU && fake) {
      // Solo con emuladores: cuenta de Google de mentira para las pruebas automáticas.
      const token = JSON.stringify({ sub: `u-${fake}`, email: fake, email_verified: true });
      await signInWithCredential(this.auth, GoogleAuthProvider.credential(token));
      return;
    }
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(this.auth, provider);
  }

  async signOut(): Promise<void> {
    await this.syncNow().catch(() => {});
    await this.setRoom(null).catch(() => {});
    if (this.user) await remove(ref(this.db, `presence/${this.user.uid}`)).catch(() => {});
    await fbSignOut(this.auth);
  }

  private async onUser(user: User | null): Promise<void> {
    // Firebase avisa otra vez al renovar la sesión: no se repite todo.
    if (user && this.user?.uid === user.uid && this.state.phase !== 'out') return;
    window.clearInterval(this.timer);
    this.unsubPresence?.();
    this.unsubPresence = null;
    this.user = user;
    this.adminCheck = null;
    this.settled = false;
    this.ready = false;
    this.blocked = false;
    this.lastHash = -1;
    if (!user) {
      this.emit({ phase: 'out', familyCode: null, friends: [], note: '' });
      return;
    }
    this.emit({ phase: 'checking', note: 'Mirando tu nube…' });
    // Con mala cobertura se reintenta tres veces antes de rendirse.
    for (let attempt = 0; ; attempt++) {
      try {
        const snap = await getDoc(doc(this.fs, 'users', user.uid, 'profile', 'main'));
        this.profile = (snap.data() as Profile | undefined) ?? {};
        break;
      } catch (error) {
        // Sin permiso: no es una cuenta de la familia. El juego sigue sin conexión.
        if (isPermission(error) || attempt >= 3) {
          this.emit({ phase: isPermission(error) ? 'private' : 'error', note: '' });
          return;
        }
        await new Promise((r) => window.setTimeout(r, 4000));
        if (this.user !== user) return;
      }
    }
    if (this.user !== user) return;
    this.emit({ phase: 'in', note: '☁️ Nube lista' });
    await this.ensureFamilyCode().catch((e) => console.warn('Código de familia', e));
    this.watchPresence();
    await this.setRoom(this.room).catch(() => {});
    await this.firstSync().catch((e) => {
      console.warn('Nube', e);
      this.emit({ note: 'No se pudo mirar la nube' });
    });
    this.timer = window.setInterval(() => void this.syncNow(), SYNC_INTERVAL_MS);
    if (this.user !== user) return;
    this.settled = true;
    this.onSettled?.();
  }

  // Firestore y Realtime Database para el mundo de la familia (src/familia/).
  get services(): { fs: Firestore; db: Database } {
    return { fs: this.fs, db: this.db };
  }

  // Transporte solo por Firebase (sin la puerta de PeerJS): el mundo de la familia no admite cuentas de fuera.
  familyPeer(id: string | null): PeerLike {
    const user = this.user;
    if (!user || this.state.phase !== 'in') throw new Error('Sin cuenta');
    return new FirePeer({
      db: this.db, uid: user.uid, nick: this.hooks.nick(), iceServers: ICE_SERVERS,
      onRelay: () => this.hooks.onRelay(),
      forceRelay: params.has('relay'),
    }, id);
  }

  // ---------- Guardado en la nube ----------

  private worldDoc(uid: string) {
    return doc(this.fs, 'users', uid, 'worlds', this.slot);
  }

  private syncedKey(uid: string): string {
    return `apolis.online.synced.${uid}`;
  }

  private async firstSync(): Promise<void> {
    const user = this.user!;
    const metaSnap = await getDoc(this.worldDoc(user.uid));
    const meta = metaSnap.data() as WorldMeta | undefined;
    const local = await this.hooks.currentSave();
    const localT = Number(localStorage.getItem('apolis.savedAt') ?? 0);
    const synced = Number(localStorage.getItem(this.syncedKey(user.uid)) ?? 0);
    if (!meta) {
      this.ready = true;
      await this.syncNow();
      return;
    }
    let useCloud = false;
    if (!local) useCloud = true;
    else if (meta.updatedAt !== synced && meta.updatedAt > localT) {
      if (this.hooks.playing()) {
        // Ya está jugando: no se pisa nada y esta vez no se sube.
        this.blocked = true;
        this.emit({ note: 'Hay una partida más nueva en la nube' });
        return;
      }
      useCloud = (await this.hooks.askConflict()) === 'cloud';
    }
    if (useCloud) {
      this.emit({ note: 'Bajando tu partida…' });
      const save = await this.download(user.uid, meta);
      await this.hooks.writeLocalSave(save);
      writeKeys(this.profile.keys);
      localStorage.setItem('apolis.savedAt', String(meta.updatedAt));
      localStorage.setItem(this.syncedKey(user.uid), String(meta.updatedAt));
      if (!this.hooks.playing()) location.reload();
      return;
    }
    this.ready = true;
    await this.syncNow();
  }

  private async download(uid: string, meta: WorldMeta): Promise<SaveData> {
    const parts: Uint8Array[] = [];
    for (let i = 0; i < meta.parts; i++) {
      const snap = await getDoc(doc(this.fs, 'users', uid, 'worlds', this.slot, 'parts', String(i)));
      const b = snap.get('b') as Bytes | undefined;
      if (!b) throw new Error('Falta un trozo');
      parts.push(b.toUint8Array());
    }
    const all = new Uint8Array(meta.size);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return decodeSave(all);
  }

  // Sube la partida y el perfil si han cambiado. Cada 2 minutos, al ocultar la pestaña y al salir.
  syncNow(): Promise<void> {
    if (this.busy) return this.busy;
    this.busy = this.upload().catch((e) => {
      console.warn('Subir a la nube', e);
      this.emit({ note: 'Sin conexión: se guarda en el móvil' });
    }).finally(() => { this.busy = null; });
    return this.busy;
  }

  private async upload(): Promise<void> {
    const user = this.user;
    if (!user || !this.ready || this.blocked || this.state.phase !== 'in') return;
    const save = await this.hooks.currentSave();
    const keys = readKeys();
    const bytes = save ? await encodeSave(save) : new Uint8Array(0);
    const nick = this.hooks.nick();
    const keyBytes = new TextEncoder().encode(JSON.stringify(keys) + nick + JSON.stringify(this.profile.friends ?? []));
    const h = hash(bytes) ^ hash(keyBytes);
    if (h === this.lastHash) return;
    const now = Date.now();
    const batch = writeBatch(this.fs);
    if (save) {
      const parts = Math.max(1, Math.ceil(bytes.length / PART_BYTES));
      const old = (await getDoc(this.worldDoc(user.uid))).data() as WorldMeta | undefined;
      for (let i = 0; i < parts; i++) {
        batch.set(doc(this.fs, 'users', user.uid, 'worlds', this.slot, 'parts', String(i)),
          { b: Bytes.fromUint8Array(bytes.subarray(i * PART_BYTES, (i + 1) * PART_BYTES)) });
      }
      for (let i = parts; i < (old?.parts ?? 0); i++) batch.delete(doc(this.fs, 'users', user.uid, 'worlds', this.slot, 'parts', String(i)));
      const meta: WorldMeta = { v: 1, updatedAt: now, parts, size: bytes.length };
      batch.set(this.worldDoc(user.uid), meta);
    }
    this.profile = { ...this.profile, nick, keys, updatedAt: now };
    batch.set(doc(this.fs, 'users', user.uid, 'profile', 'main'), this.profile);
    await batch.commit();
    this.lastHash = h;
    if (save) localStorage.setItem(this.syncedKey(user.uid), String(now));
    this.emit({ note: '☁️ Guardado en la nube' });
  }

  // ---------- Amigos y presencia ----------

  private async ensureFamilyCode(): Promise<void> {
    const user = this.user!;
    const nick = this.hooks.nick();
    if (this.profile.familyCode) {
      // El apodo puede haber cambiado: se actualiza en el código.
      await setDoc(doc(this.fs, 'codes', this.profile.familyCode), { uid: user.uid, nick, t: Date.now() }).catch(() => {});
      this.emit({ familyCode: this.profile.familyCode });
      return;
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = Array.from(crypto.getRandomValues(new Uint32Array(6)), (v) => CODE_LETTERS[v % CODE_LETTERS.length]).join('');
      try {
        await setDoc(doc(this.fs, 'codes', code), { uid: user.uid, nick, t: Date.now() });
      } catch {
        continue;
      }
      this.profile.familyCode = code;
      await setDoc(doc(this.fs, 'users', user.uid, 'profile', 'main'), this.profile, { merge: true });
      this.emit({ familyCode: code });
      return;
    }
  }

  // Añade un amigo con su código de 6 letras. Devuelve el texto para el niño.
  async addFriend(raw: string): Promise<string> {
    const user = this.user;
    if (!user || this.state.phase !== 'in') return 'Entra primero con tu cuenta';
    const code = raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
    if (code.length !== 6) return 'El código tiene 6 letras';
    if (code === this.profile.familyCode) return 'Ese es tu propio código';
    const snap = await getDoc(doc(this.fs, 'codes', code)).catch(() => null);
    const data = snap?.data() as { uid?: string; nick?: string } | undefined;
    if (!data?.uid) return 'No hay nadie con ese código';
    const friends = (this.profile.friends ?? []).filter((f) => f.uid !== data.uid);
    friends.push({ uid: data.uid, nick: String(data.nick ?? 'Amigo').slice(0, 16) });
    this.profile.friends = friends;
    await setDoc(doc(this.fs, 'users', user.uid, 'profile', 'main'), this.profile, { merge: true });
    this.refreshFriends();
    return `¡${data.nick ?? 'Tu amigo'} ya es tu amigo!`;
  }

  async removeFriend(uid: string): Promise<void> {
    const user = this.user;
    if (!user) return;
    this.profile.friends = (this.profile.friends ?? []).filter((f) => f.uid !== uid);
    await setDoc(doc(this.fs, 'users', user.uid, 'profile', 'main'), this.profile, { merge: true });
    this.refreshFriends();
  }

  private watchPresence(): void {
    this.unsubPresence = onValue(ref(this.db, 'presence'), (snap) => {
      this.presence = (snap.val() ?? {}) as typeof this.presence;
      this.refreshFriends();
    }, () => { /* sin permiso: sin amigos en línea */ });
  }

  private refreshFriends(): void {
    const friends = (this.profile.friends ?? []).map((f) => {
      const p = this.presence[f.uid];
      return { uid: f.uid, nick: p?.nick ?? f.nick, online: !!p, room: p?.room ?? null };
    });
    this.emit({ friends });
  }

  // Sala en la que estás (los amigos ven «Unirme a su partida»). null: solo conectado.
  async setRoom(code: string | null): Promise<void> {
    this.room = code;
    const user = this.user;
    if (!user || this.state.phase !== 'in') return;
    const me = ref(this.db, `presence/${user.uid}`);
    await onDisconnect(me).remove();
    await set(me, { nick: this.hooks.nick(), room: code, t: serverTimestamp() });
  }

  // ---------- Partidas por internet ----------

  // Anfitrión: sala en Firebase y además PeerJS (así entra también un amigo sin cuenta en el mismo wifi).
  // Invitado: busca la sala en Firebase. Si no está, Net prueba con PeerJS.
  makePeer(id: string | null, fallback: (id: string | null) => PeerLike): PeerLike {
    const user = this.user;
    if (!user || this.state.phase !== 'in') return fallback(id);
    const fire = new FirePeer({
      db: this.db, uid: user.uid, nick: this.hooks.nick(), iceServers: ICE_SERVERS,
      onRelay: () => this.hooks.onRelay(),
      forceRelay: params.has('relay'),
    }, id);
    if (!id) return fire;
    return new DualPeer(fire, () => fallback(id));
  }
}
