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
const RELAY_INTERVAL_MS = 100;
// Mensajes que se pueden quitar del lote si llega otro más nuevo del mismo tipo.
const LATEST_ONLY = new Set(['pos', 'mobs', 'time']);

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
  private outbox: string[] = [];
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
          void update(this.mySig, { relay: this.nonce }).catch(() => {});
          this.startRelay();
        }, o.rtcTimeoutMs ?? RTC_TIMEOUT_MS);
      }
    }
    // Cada lado escucha lo que escribe el otro.
    this.subs.push(onValue(this.theirSig, (snap) => {
      void this.onSignal(snap.val() as Signal | null).catch(() => {});
    }));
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
    if (this.pc && sig.c) {
      for (const [key, text] of Object.entries(sig.c)) {
        if (this.seenCandidates.has(key)) continue;
        this.seenCandidates.add(key);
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
      if (!e.candidate || this.closed || this.relay) return;
      void push(child(this.mySig, 'c'), JSON.stringify(e.candidate.toJSON())).catch(() => {});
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
      if (!batch || batch.n !== this.nonce || !Array.isArray(batch.d) || this.closed) return;
      for (const text of batch.d) if (typeof text === 'string') this.receive(text);
    }));
    this.relayTimer = window.setInterval(() => this.flush(), RELAY_INTERVAL_MS);
    this.markOpen();
  }

  private flush(): void {
    if (!this.outbox.length || this.closed) return;
    const batch = this.outbox;
    this.outbox = [];
    const bytes = this.outBytes;
    const room = this.owner.roomRef(codeOf(this.initiator ? this.peer : this.owner.id));
    void push(child(room, `relay/${this.remoteUid}/${this.owner.uid}`), { n: this.nonce, d: batch })
      .then(() => { this.outBytes = Math.max(0, this.outBytes - bytes); })
      .catch(() => { this.outBytes = Math.max(0, this.outBytes - bytes); });
  }

  send(data: unknown): void {
    if (!this.open || this.closed) return;
    const text = encodeMessage(data);
    if (!this.relay) {
      if (this.channel?.readyState === 'open') this.channel.send(text);
      return;
    }
    // En el lote solo queda la última posición de cada jugador (y lo mismo con monstruos y hora).
    const t = (data as { t?: unknown; id?: unknown } | null)?.t;
    if (typeof t === 'string' && LATEST_ONLY.has(t)) {
      const id = (data as { id?: unknown }).id;
      const prefix = `{"t":"${t}"`;
      this.outbox = this.outbox.filter((m) => !(m.startsWith(prefix) && (id === undefined || m.includes(`"id":${JSON.stringify(id)}`))));
    }
    this.outbox.push(text);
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
    try {
      const now = (await get(child(room, 'host'))).val() as { uid?: string } | null;
      if (now?.uid && now.uid !== this.uid) {
        this.fail('unavailable-id');
        return;
      }
    } catch (error) {
      this.fail(isPermission(error) ? 'private' : 'network');
      return;
    }
    try {
      const res = await runTransaction(child(room, 'host'), (current: { uid?: string } | null) => {
        if (current && current.uid !== this.uid) return undefined;
        return { uid: this.uid, nick: this.options.nick, t: Date.now() };
      });
      if (!res.committed) {
        this.fail('unavailable-id');
        return;
      }
    } catch (error) {
      console.warn('Reservar sala', error);
      this.fail('unavailable-id');
      return;
    }
    if (this.destroyed) return;
    // Al salir sin avisar se borra la sala entera.
    await onDisconnect(room).remove().catch(() => {});
    const beat = () => void set(child(room, 'host/b'), serverTimestamp()).catch(() => {});
    beat();
    this.beat = window.setInterval(beat, BEAT_MS);
    const inbox = child(room, `sig/${this.uid}`);
    this.subs.push(onValue(inbox, (snap) => {
      const all = (snap.val() ?? {}) as Record<string, Signal>;
      for (const [from, sig] of Object.entries(all)) {
        if (!sig?.n) continue;
        const current = this.conns.get(from);
        if (current?.id === sig.n) continue;
        const conn = new FireConn(this, from, from, sig.n, false);
        this.conns.set(from, conn);
        this.emit('connection', conn);
        void conn.start();
      }
    }));
    this.emit('open', this.id);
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
      // Si el anfitrión cierra la sala o deja de latir, la conexión se corta.
      let lastBeat: unknown;
      let seen = Date.now();
      let beating = false;
      const unsub = onValue(child(room, 'host'), (s) => {
        if (!s.exists()) { conn?.close(); return; }
        const b = (s.val() as { b?: unknown }).b;
        if (b !== lastBeat) {
          lastBeat = b;
          seen = Date.now();
          beating ||= b !== undefined;
        }
      });
      const watch = window.setInterval(() => {
        if (beating && Date.now() - seen > STALE_MS) conn?.close();
      }, 500);
      this.subs.push(unsub, () => window.clearInterval(watch));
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
    if (this.id !== this.uid) {
      const room = this.roomRef(codeOf(this.id));
      void remove(room).catch(() => {});
      void onDisconnect(room).cancel().catch(() => {});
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
