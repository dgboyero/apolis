import type { ConnLike, PeerError, PeerLike } from '../net/Transport';

// Anfitrión con dos puertas: la sala de Firebase (principal, funciona por internet) y PeerJS
// (respaldo, para que un amigo sin cuenta entre desde el mismo wifi con el mismo código).
export class DualPeer implements PeerLike {
  private handlers = new Map<string, Array<(...args: never[]) => void>>();
  private secondary: PeerLike | null = null;
  destroyed = false;

  constructor(private readonly primary: PeerLike, private readonly makeSecondary: () => PeerLike) {
    primary.on('open', (id) => {
      this.emit('open', id);
      this.openSecondary();
    });
    primary.on('connection', (c) => this.emit('connection', c));
    primary.on('error', (e) => this.emit('error', e));
    primary.on('close', () => this.emit('close'));
  }

  get id(): string {
    return this.primary.id;
  }

  get disconnected(): boolean {
    return false;
  }

  private openSecondary(): void {
    if (this.destroyed) return;
    try {
      const peer = this.makeSecondary();
      this.secondary = peer;
      peer.on('connection', (c) => this.emit('connection', c));
      // Si falla la puerta de PeerJS, la partida sigue por Firebase.
      peer.on('error', (e: PeerError) => console.warn('PeerJS de respaldo', e?.type));
      peer.on('disconnected', () => {
        window.setTimeout(() => {
          if (!this.destroyed && peer.disconnected && !peer.destroyed) {
            try { peer.reconnect(); } catch { /* nada */ }
          }
        }, 2000);
      });
    } catch (error) {
      console.warn('PeerJS de respaldo', error);
    }
  }

  on(event: string, fn: (...args: never[]) => void): this {
    const list = this.handlers.get(event) ?? [];
    list.push(fn);
    this.handlers.set(event, list);
    return this;
  }

  private emit(event: string, ...args: unknown[]): void {
    for (const fn of this.handlers.get(event) ?? []) (fn as (...a: unknown[]) => void)(...args);
  }

  connect(id: string, options?: { reliable?: boolean }): ConnLike | undefined {
    return this.primary.connect(id, options);
  }

  reconnect(): void {
    this.primary.reconnect();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.secondary?.destroy();
    this.primary.destroy();
  }
}
