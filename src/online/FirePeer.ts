import {
  type Database, type DatabaseReference, type Unsubscribe,
  child, get, onChildAdded, onDisconnect, onValue, push, ref, remove, runTransaction, serverTimestamp, set, update,
} from 'firebase/database';
import type { ConnLike, PeerError, PeerLike } from '../net/Transport';

// Transporte propio para jugar por internet con la cuenta de Google:
// 1. Señalización WebRTC por Realtime Database (sin el servidor público de PeerJS).
// 2. Si WebRTC no abre en 8 s (datos móviles con CGNAT), los mensajes del juego viajan por la base
//    de datos, agrupados en 10 escrituras por segundo como mucho («relé»).
// Rutas: rooms/{CODE}/host, rooms/{CODE}/sig/{para}/{de}, rooms/{CODE}/relay/{para}/{de}.

export const RTC_TIMEOUT_MS = 8000;
// Latido del anfitrión en rooms/{CODE}/host/b (hora del servidor). Si deja de latir, la sala se da por perdida
// sin esperar a que el servidor note el corte (eso tarda hasta un par de minutos si el móvil se queda sin red).
export const BEAT_MS = 1500;
export const STALE_MS = 4000;
// Invitado ya conectado: más margen y dos comprobaciones seguidas sin latido antes de dar al anfitrión por perdido
// (pantalla bloqueada un momento, microcortes de datos o el móvil muy cargado).
const GUEST_STALE_MS = 6500;
const RELAY_INTERVAL_MS = 100;
// Lotes solo con mensajes que se pueden perder (posiciones, monstruos, mascotas): como mucho 4 por segundo.
const RELAY_SLOW_MS = 250;
// Un mensaje de estado igual al último enviado no se repite por el relé hasta pasado este tiempo.
const RELAY_SAME_MS = 2000;
// Mensajes que se pueden quitar del lote si llega otro más nuevo con la misma clave (tipo y de quién o de qué).
const LATEST_ONLY = new Set(['pos', 'mobs', 'time', 'fun']);
// Seguridad: topes antes de leer lo que escribe otro (las reglas de la base de datos tienen los mismos).
// Candidatos ICE por conexión (c/0 a c/29), mensajes por lote del relé, largo de un mensaje y de un candidato.
const MAX_CANDIDATES = 30;
const MAX_BATCH = 1000;
const MAX_MESSAGE_CHARS = 200_000;
const MAX_CANDIDATE_CHARS = 2000;
// Conexiones a la vez en el anfitrión (4 jugadores, con margen para reintentos).
const MAX_CONNS = 8;

// Clave de un mensaje de estado: el nuevo sustituye al viejo con la misma clave. null si es un evento.
function stateKey(data: unknown): string | null {
  const m = data as { t?: unknown; id?: unknown; gb?: unknown; g?: unknown; p?: unknown } | null;
  if (!m || typeof m.t !== 'string' || !LATEST_ONLY.has(m.t)) return null;
  if (m.t === 'fun') {
    if (m.gb === 's') return `fun:gb:${String(m.g)}`;
    if (m.p !== undefined && m.gb === undefined) return `fun:p:${String(m.id ?? '')}`;
    return null;
  }
  return `${m.t}:${String(m.id ?? '')}`;
}

const r2 = (n: unknown) => (typeof n === 'number' ? Math.round(n * 100) / 100 : n);
// Por el relé las posiciones van con dos decimales: basta para dibujar y quieto da siempre el mismo texto.
function compact(data: unknown): unknown {
  const m = data as Record<string, unknown> | null;
  if (!m || m.t !== 'pos') return data;
  return { ...m, x: r2(m.x), y: r2(m.y), z: r2(m.z), yaw: typeof m.yaw === 'number' ? Math.round(m.yaw * 1000) / 1000 : m.yaw,
    d: Array.isArray(m.d) ? m.d.map(r2) : m.d };
}

export interface FirePeerOptions {
  db: Database;
  uid: string;
  nick: string;
  iceServers: RTCIceServer[];
  // Aviso para los niños cuando se pasa al relé.
  onRelay?: () => void;
  // Solo pruebas: no intentar WebRTC (como si los dos estuvieran con datos móviles).
  forceRelay?: boolean;
  rtcTimeoutMs?: number;
}

type Handler = (...args: never[]) => void;

class Emitter {
  private handlers = new Map<string, Handler[]>();
  on(event: string, fn: Handler): this {
    const list = this.handlers.get(event) ?? [];
    list.push(fn);
    this.handlers.set(event, list);
    return this;
  }
  protected emit(event: string, ...args: unknown[]): void {
    for (const fn of this.handlers.get(event) ?? []) {
      try {
        (fn as (...a: unknown[]) => void)(...args);
      } catch (error) {
        console.warn('FirePeer', event, error);
      }
    }
  }
}

// Mensajes a texto: los ArrayBuffer y Uint8Array van en base64.
function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export function encodeMessage(message: unknown): string {
  return JSON.stringify(message, (_key, value: unknown) => {
    if (value instanceof ArrayBuffer) return { $b: toBase64(new Uint8Array(value)) };
    if (value instanceof Uint8Array) return { $b: toBase64(value) };
    return value;
  });
}
export function decodeMessage(text: string): unknown {
  return JSON.parse(text, (_key, value: unknown) => {
    if (value && typeof value === 'object' && typeof (value as { $b?: unknown }).$b === 'string') {
      return fromBase64((value as { $b: string }).$b).buffer;
    }
    return value;
  });
}

// Cuenta de lo que pasa por el relé (bytes de texto enviados y recibidos por tipo de mensaje y lotes).
// Sirve para vigilar el cupo gratuito de Realtime Database. En pruebas (?prueba) se ve en window.__relayStats.
export const relayStats = { out: 0, in: 0, batchesOut: 0, batchesIn: 0, skipped: 0, byType: {} as Record<string, number> };
if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('prueba')) {
  Object.assign(window, { __relayStats: relayStats });
}

const codeOf = (peerId: string) => peerId.replace(/^apolis-/, '');
const newNonce = () => Math.random().toString(36).slice(2, 10);

interface Signal {
  n?: string;
  offer?: string;
  answer?: string;
  relay?: string;
  c?: Record<string, string>;
}

export class FireConn extends Emitter implements ConnLike {
  open = false;
  relay = false;
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private subs: Unsubscribe[] = [];
  private seenCandidates = new Set<string>();
  private candidates = 0;
  private outbox: Array<{ k: string | null; s: string }> = [];
  private lastFlush = 0;
  private readonly lastSent = new Map<string, { s: string; t: number }>();
  private outBytes = 0;
  private relayTimer = 0;
  private rtcTimer = 0;
  private closed = false;
  private answered = false;
  private hadSignal = false;
  private readonly mySig: DatabaseReference;
  private readonly theirSig: DatabaseReference;

  constructor(
    private readonly owner: FirePeer,
    readonly peer: string,
    private readonly remoteUid: string,
    private readonly nonce: string,
    private readonly initiator: boolean,
  ) {
    super();
    const room = owner.roomRef(codeOf(initiator ? peer : owner.id));
    this.mySig = child(room, `sig/${remoteUid}/${owner.uid}`);
    this.theirSig = child(room, `sig/${owner.uid}/${remoteUid}`);
  }

  get dataChannel(): { bufferedAmount: number } {
    return { bufferedAmount: this.relay ? this.outBytes : this.channel?.bufferedAmount ?? 0 };
  }

  // Invitado: abre la oferta. Anfitrión: responde a la oferta que llegó.
  async start(): Promise<void> {
    const o = this.owner.options;
    if (this.initiator) {
      // Si el invitado se va sin avisar, el anfitrión ve desaparecer su nodo y corta.
      await onDisconnect(this.mySig).remove();
      // Primero el nodo limpio y después los candidatos: las escrituras llegan en orden.
      await set(this.mySig, { n: this.nonce, t: serverTimestamp() });
      if (o.forceRelay) {
        await this.clearInbox();
        await update(this.mySig, { relay: this.nonce });
        this.startRelay();
      } else {
        this.createPc();
        this.attachChannel(this.pc!.createDataChannel('apolis', { ordered: true }));
        const offer = await this.pc!.createOffer();
        await this.pc!.setLocalDescription(offer);
        await update(this.mySig, { offer: offer.sdp });
        this.rtcTimer = window.setTimeout(() => {
          if (this.open || this.closed) return;
          void this.clearInbox().then(() => update(this.mySig, { relay: this.nonce })).catch(() => {});
          this.startRelay();
        }, o.rtcTimeoutMs ?? RTC_TIMEOUT_MS);
      }
    }
    if (this.initiator) {
      // Invitado: si este móvil pierde la conexión con la base de datos, el servidor borra su nodo de señales
      // (onDisconnect) y el anfitrión corta esta conexión sin que el invitado se entere. Al volver se corta aquí
      // también, para que la familia le vuelva a unir (y mande lo construido mientras tanto).
      let wasOff = false;
      this.subs.push(onValue(ref(o.db, '.info/connected'), (snap) => {
        if (snap.val() !== true) { wasOff = true; return; }
        const cut = wasOff;
        wasOff = false;
        if (cut && this.open && !this.closed) this.close();
      }));
    }
    // Cada lado escucha lo que escribe el otro.
    this.subs.push(onValue(this.theirSig, (snap) => {
      void this.onSignal(snap.val() as Signal | null).catch(() => {});
    }));
  }

  // Invitado, antes de pedir el relé: fuera los lotes viejos de otra conexión (tras un corte se amontonan
  // y bajarlos gastaría cupo para nada).
  private async clearInbox(): Promise<void> {
    const room = this.owner.roomRef(codeOf(this.peer));
    await remove(child(room, `relay/${this.owner.uid}/${this.remoteUid}`)).catch(() => {});
  }

  private async onSignal(sig: Signal | null): Promise<void> {
    if (this.closed) return;
    if (!sig) {
      // El otro borró su nodo: se fue. (Si aún no había escrito nada, no es una despedida.)
      if (this.hadSignal) this.close();
      return;
    }
    this.hadSignal = true;
    if (this.initiator) {
      // Respuesta del anfitrión para esta conexión.
      if (sig.n !== this.nonce) return;
      if (sig.answer && this.pc && !this.answered) {
        this.answered = true;
        await this.pc.setRemoteDescription({ type: 'answer', sdp: sig.answer }).catch(() => {});
      }
    } else {
      if (sig.n !== this.nonce) {
        // El invitado empezó otra conexión: esta ya no vale.
        this.close();
        return;
      }
      if (sig.relay === this.nonce && !this.relay) {
        this.startRelay();
        return;
      }
      if (sig.offer && !this.pc && !this.relay) {
        await set(this.mySig, { n: this.nonce, t: serverTimestamp() });
        this.createPc();
        this.pc!.ondatachannel = (e) => this.attachChannel(e.channel);
        await this.pc!.setRemoteDescription({ type: 'offer', sdp: sig.offer });
        const answer = await this.pc!.createAnswer();
        await this.pc!.setLocalDescription(answer);
        await update(this.mySig, { answer: answer.sdp });
      }
    }
    if (this.pc && sig.c && typeof sig.c === 'object') {
      for (const [key, text] of Object.entries(sig.c)) {
        if (this.seenCandidates.has(key) || this.seenCandidates.size >= MAX_CANDIDATES) continue;
        this.seenCandidates.add(key);
        if (typeof text !== 'string' || text.length > MAX_CANDIDATE_CHARS) continue;
        try {
          await this.pc.addIceCandidate(JSON.parse(text) as RTCIceCandidateInit);
        } catch {
          // Candidato viejo o de otra conexión.
        }
      }
    }
  }

  private createPc(): void {
    const pc = new RTCPeerConnection({ iceServers: this.owner.options.iceServers });
    this.pc = pc;
    pc.onicecandidate = (e) => {
      if (!e.candidate || this.closed || this.relay || this.candidates >= MAX_CANDIDATES) return;
      // Ranuras numeradas (c/0, c/1...): las reglas admiten como mucho 30 y así nadie llena la sala.
      void set(child(this.mySig, `c/${this.candidates++}`), JSON.stringify(e.candidate.toJSON())).catch(() => {});
    };
  }

  private attachChannel(channel: RTCDataChannel): void {
    this.channel = channel;
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => {
      if (this.relay || this.closed) return;
      window.clearTimeout(this.rtcTimer);
      this.markOpen();
    };
    channel.onmessage = (e) => {
      if (this.relay || typeof e.data !== 'string') return;
      this.receive(e.data);
    };
    channel.onclose = () => { if (!this.relay) this.close(); };
  }

  private markOpen(): void {
    if (this.open) return;
    this.open = true;
    this.emit('open');
  }

  private receive(text: string): void {
    // Seguridad: nada enorme llega a JSON.parse (el trozo del mundo de 64 KB en base64 cabe de sobra).
    if (text.length > MAX_MESSAGE_CHARS) return;
    let data: unknown;
    try {
      data = decodeMessage(text);
    } catch {
      return;
    }
    this.emit('data', data);
  }

  // Relé por la base de datos: cada lado escucha relay/{yo}/{el otro} y borra lo que ya leyó.
  private startRelay(): void {
    if (this.relay || this.closed) return;
    this.relay = true;
    window.clearTimeout(this.rtcTimer);
    try { this.channel?.close(); } catch { /* nada */ }
    try { this.pc?.close(); } catch { /* nada */ }
    this.pc = null;
    this.channel = null;
    this.owner.options.onRelay?.();
    const room = this.owner.roomRef(codeOf(this.initiator ? this.peer : this.owner.id));
    const inbox = child(room, `relay/${this.owner.uid}/${this.remoteUid}`);
    const seen = new Set<string>();
    this.subs.push(onChildAdded(inbox, (snap) => {
      // Un lote se lee una sola vez aunque la base de datos lo vuelva a avisar.
      if (!snap.key || seen.has(snap.key)) return;
      seen.add(snap.key);
      const batch = snap.val() as { n?: string; d?: string[] } | null;
      void remove(snap.ref).catch(() => {});
      if (!batch || !Array.isArray(batch.d) || batch.d.length > MAX_BATCH) return;
      if (seen.size > 5000) seen.clear();
      relayStats.batchesIn++;
      for (const text of batch.d) if (typeof text === 'string') relayStats.in += text.length + 3;
      if (batch.n !== this.nonce || this.closed) return;
      for (const text of batch.d) if (typeof text === 'string') this.receive(text);
    }));
    this.relayTimer = window.setInterval(() => this.flush(), RELAY_INTERVAL_MS);
    this.markOpen();
  }

  private flush(): void {
    if (!this.outbox.length || this.closed) return;
    // Con solo mensajes de estado se espera un poco más: menos lotes y menos bytes de cabecera.
    const now = performance.now();
    if (now - this.lastFlush < RELAY_SLOW_MS && this.outbox.every((m) => m.k !== null)) return;
    this.lastFlush = now;
    // Como mucho MAX_BATCH mensajes por lote (lo exigen las reglas): el resto va en el siguiente.
    const batch = this.outbox.splice(0, MAX_BATCH).map((m) => m.s);
    const bytes = batch.reduce((n, m) => n + m.length, 0);
    relayStats.batchesOut++;
    for (const m of batch) {
      relayStats.out += m.length + 3;
      const t = /^\{"t":"([a-z]+)"/.exec(m)?.[1] ?? '?';
      relayStats.byType[t] = (relayStats.byType[t] ?? 0) + m.length + 3;
    }
    const room = this.owner.roomRef(codeOf(this.initiator ? this.peer : this.owner.id));
    void push(child(room, `relay/${this.remoteUid}/${this.owner.uid}`), { n: this.nonce, d: batch })
      .then(() => { this.outBytes = Math.max(0, this.outBytes - bytes); })
      .catch(() => { this.outBytes = Math.max(0, this.outBytes - bytes); });
  }

  send(data: unknown): void {
    if (!this.open || this.closed) return;
    if (!this.relay) {
      if (this.channel?.readyState === 'open') this.channel.send(encodeMessage(data));
      return;
    }
    const k = stateKey(data);
    const text = encodeMessage(k ? compact(data) : data);
    if (k) {
      // Estado repetido (jugador quieto, monstruos dormidos): no se manda otra vez hasta RELAY_SAME_MS.
      const now = performance.now();
      const last = this.lastSent.get(k);
      if (last && last.s === text && now - last.t < RELAY_SAME_MS) {
        relayStats.skipped++;
        return;
      }
      this.lastSent.set(k, { s: text, t: now });
      // En el lote solo queda el último de cada clave.
      const i = this.outbox.findIndex((m) => m.k === k);
      if (i >= 0) {
        this.outBytes -= this.outbox[i]!.s.length;
        this.outbox.splice(i, 1);
      }
    }
    this.outbox.push({ k, s: text });
    this.outBytes += text.length;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    const wasOpen = this.open;
    this.open = false;
    window.clearTimeout(this.rtcTimer);
    window.clearInterval(this.relayTimer);
    this.subs.forEach((u) => u());
    this.subs = [];
    try { this.channel?.close(); } catch { /* nada */ }
    try { this.pc?.close(); } catch { /* nada */ }
    if (this.initiator) {
      void remove(this.mySig).catch(() => {});
      void onDisconnect(this.mySig).cancel().catch(() => {});
    }
    this.owner.forget(this);
    if (wasOpen || this.initiator) this.emit('close');
  }

  get id(): string {
    return this.nonce;
  }
}

export class FirePeer extends Emitter implements PeerLike {
  readonly id: string;
  disconnected = false;
  destroyed = false;
  readonly uid: string;
  private subs: Unsubscribe[] = [];
  private conns = new Map<string, FireConn>();
  private beat = 0;
  // La sala la tomó otro mientras este móvil estaba sin red.
  private lost = false;

  constructor(readonly options: FirePeerOptions, hostId: string | null) {
    super();
    this.uid = options.uid;
    this.id = hostId ?? options.uid;
    window.setTimeout(() => void (hostId ? this.openHost(codeOf(hostId)) : this.emit('open', this.id)), 0);
  }

  roomRef(code: string): DatabaseReference {
    return ref(this.options.db, `rooms/${code}`);
  }

  private fail(type: string): void {
    const error: PeerError = { type };
    this.emit('error', error);
  }

  // Reserva la sala: si ya es de otro, el código está ocupado.
  private async openHost(code: string): Promise<void> {
    const room = this.roomRef(code);
    let previous: string | undefined;
    try {
      const now = (await get(child(room, 'host'))).val() as { uid?: string } | null;
      if (now?.uid && now.uid !== this.uid) {
        this.fail('unavailable-id');
        return;
      }
      previous = now?.uid;
    } catch (error) {
      this.fail(isPermission(error) ? 'private' : 'network');
      return;
    }
    if (!await this.claim(room)) {
      this.fail('unavailable-id');
      return;
    }
    if (this.destroyed) return;
    // Sala nueva: fuera lo que dejó un anfitrión anterior que se cortó (señales y lotes del relé sin leer).
    if (previous !== this.uid) {
      await Promise.all([remove(child(room, 'sig')), remove(child(room, 'relay'))]).catch(() => {});
    }
    // Al irse sin avisar solo se borra el anfitrión: si es un corte de unos segundos, al volver se reserva otra vez
    // la sala y los invitados siguen conectados (sus señales no se pierden).
    await onDisconnect(child(room, 'host')).remove().catch(() => {});
    this.watchReconnect(room);
    const beat = () => void set(child(room, 'host/b'), serverTimestamp()).catch(() => {});
    beat();
    this.beat = window.setInterval(beat, BEAT_MS);
    const inbox = child(room, `sig/${this.uid}`);
    this.subs.push(onValue(inbox, (snap) => {
      const all = (snap.val() ?? {}) as Record<string, Signal>;
      for (const [from, sig] of Object.entries(all)) {
        if (!sig || typeof sig !== 'object' || typeof sig.n !== 'string' || sig.n.length > 16) continue;
        const current = this.conns.get(from);
        if (current?.id === sig.n) continue;
        if (!current && this.conns.size >= MAX_CONNS) continue;
        const conn = new FireConn(this, from, from, sig.n, false);
        this.conns.set(from, conn);
        this.emit('connection', conn);
        void conn.start();
      }
    }));
    this.emit('open', this.id);
  }

  // Reserva (o vuelve a reservar) la sala si está libre o es suya. Un nodo sin uid (latido suelto) cuenta como libre.
  private async claim(room: DatabaseReference): Promise<boolean> {
    try {
      const res = await runTransaction(child(room, 'host'), (current: { uid?: string; b?: unknown } | null) => {
        if (current?.uid && current.uid !== this.uid) return undefined;
        return { uid: this.uid, nick: this.options.nick, t: Date.now(), ...(current?.b !== undefined ? { b: current.b } : {}) };
      });
      return res.committed;
    } catch (error) {
      console.warn('Reservar sala', error);
      return false;
    }
  }

  // Anfitrión: tras un corte de red el servidor borró el anfitrión de la sala. Al volver se reserva otra vez.
  // Si otro móvil la tomó mientras tanto, la partida de este móvil termina (la familia lo vuelve a unir como invitado).
  private watchReconnect(room: DatabaseReference): void {
    let wasOff = false;
    this.subs.push(onValue(ref(this.options.db, '.info/connected'), (snap) => {
      if (snap.val() !== true) {
        wasOff = true;
        return;
      }
      if (!wasOff || this.destroyed) return;
      wasOff = false;
      void this.claim(room).then(async (ok) => {
        if (this.destroyed) return;
        if (!ok) {
          this.lost = true;
          this.destroy();
          return;
        }
        await onDisconnect(child(room, 'host')).remove().catch(() => {});
        void set(child(room, 'host/b'), serverTimestamp()).catch(() => {});
      });
    }));
  }

  connect(hostId: string): ConnLike | undefined {
    const code = codeOf(hostId);
    const room = this.roomRef(code);
    // La conexión se crea ya y la sala se busca enseguida: si no existe, avisa el error del peer.
    let conn: FireConn | null = null;
    const proxy = new LateConn(hostId);
    void get(child(room, 'host')).then((snap) => {
      const host = snap.val() as { uid?: string } | null;
      if (this.destroyed || proxy.closedEarly) return;
      if (!host?.uid) {
        this.fail('peer-unavailable');
        return;
      }
      conn = new FireConn(this, hostId, host.uid, newNonce(), true);
      this.conns.set(host.uid, conn);
      proxy.bind(conn);
      void conn.start().catch(() => this.fail('network'));
      // Si el anfitrión cambia o deja de latir, la conexión se corta. Si desaparece (corte de red del anfitrión)
      // se le dan unos segundos para volver: al reconectar reserva otra vez la sala y todo sigue.
      let lastBeat: unknown;
      let seen = Date.now();
      let beating = false;
      const unsub = onValue(child(room, 'host'), (s) => {
        const v = s.val() as { uid?: string; b?: unknown } | null;
        if (v?.uid && v.uid !== host.uid) { conn?.close(); return; }
        if (!v?.uid) { beating = true; return; }
        const b = v.b;
        if (b !== lastBeat) {
          lastBeat = b;
          seen = Date.now();
          beating ||= b !== undefined;
        }
      });
      // Si este móvil estuvo parado (pestaña en segundo plano o generando zonas al teletransportarse), el latido
      // que ya llegó aún no se ha leído: se da un margen en vez de cortar (antes cortaba partidas sanas).
      let tick = Date.now();
      let misses = 0;
      const watch = window.setInterval(() => {
        const now = Date.now();
        if (now - tick > 1500) seen = Math.max(seen, now - GUEST_STALE_MS / 2);
        tick = now;
        misses = beating && now - seen > GUEST_STALE_MS ? misses + 1 : 0;
        if (misses >= 2) conn?.close();
      }, 500);
      // Al volver de segundo plano el latido que ya llegó aún no se ha leído: se cuenta desde ahora.
      const onVisible = () => { if (document.visibilityState === 'visible') { seen = Date.now(); misses = 0; } };
      document.addEventListener('visibilitychange', onVisible);
      this.subs.push(unsub, () => window.clearInterval(watch), () => document.removeEventListener('visibilitychange', onVisible));
    }).catch((error) => this.fail(isPermission(error) ? 'private' : 'network'));
    return proxy;
  }

  forget(conn: FireConn): void {
    for (const [k, v] of this.conns) if (v === conn) this.conns.delete(k);
  }

  reconnect(): void {
    // La base de datos se reconecta sola.
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    window.clearInterval(this.beat);
    this.subs.forEach((u) => u());
    this.subs = [];
    for (const conn of [...this.conns.values()]) conn.close();
    if (this.id !== this.uid && !this.lost) {
      // Solo se borra la sala si sigue siendo suya (tras un corte puede ser ya de otro anfitrión).
      const room = this.roomRef(codeOf(this.id));
      void onDisconnect(child(room, 'host')).cancel().catch(() => {});
      void get(child(room, 'host')).then((s) => {
        // Cada parte por separado: las reglas no dejan escribir en la sala entera (ni en los buzones de otros).
        if ((s.val() as { uid?: string } | null)?.uid === this.uid) return update(room, { host: null, sig: null, relay: null });
        return undefined;
      }).catch(() => {});
    }
    this.emit('close');
  }
}

// Conexión del invitado que existe antes de saber el uid del anfitrión. Pasa todo a la FireConn real.
class LateConn extends Emitter implements ConnLike {
  private real: FireConn | null = null;
  closedEarly = false;
  private pending: Array<[string, Handler]> = [];
  constructor(readonly peer: string) {
    super();
  }
  bind(real: FireConn): void {
    this.real = real;
    for (const [event, fn] of this.pending) real.on(event, fn);
    this.pending = [];
  }
  override on(event: string, fn: Handler): this {
    if (this.real) this.real.on(event, fn);
    else this.pending.push([event, fn]);
    return this;
  }
  get open(): boolean {
    return this.real?.open ?? false;
  }
  get dataChannel(): { bufferedAmount: number } {
    return this.real?.dataChannel ?? { bufferedAmount: 0 };
  }
  get relay(): boolean {
    return this.real?.relay ?? false;
  }
  send(data: unknown): void {
    this.real?.send(data);
  }
  close(): void {
    if (this.real) this.real.close();
    else this.closedEarly = true;
  }
}

export function isPermission(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code ?? '';
  const text = String((error as { message?: string } | null)?.message ?? error);
  return /permission/i.test(code) || /permission/i.test(text);
}
