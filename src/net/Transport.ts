// Lo que Net necesita de una conexión y de un «peer». PeerJS lo cumple tal cual y
// el transporte propio de Firebase (src/online/FirePeer.ts) también.
export interface ConnLike {
  readonly peer: string;
  readonly open: boolean;
  dataChannel?: { bufferedAmount: number } | null;
  on(event: 'open' | 'close', fn: () => void): unknown;
  on(event: 'error', fn: (error: unknown) => void): unknown;
  on(event: 'data', fn: (data: unknown) => void): unknown;
  send(data: unknown): unknown;
  close(): void;
}

export interface PeerError {
  type?: string;
}

export interface PeerLike {
  readonly id: string;
  readonly disconnected: boolean;
  readonly destroyed: boolean;
  on(event: 'open', fn: (id: string) => void): unknown;
  on(event: 'connection', fn: (connection: ConnLike) => void): unknown;
  on(event: 'error', fn: (error: PeerError) => void): unknown;
  on(event: 'disconnected' | 'close', fn: () => void): unknown;
  connect(id: string, options?: { reliable?: boolean }): ConnLike | undefined;
  reconnect(): void;
  destroy(): void;
}

// id null: el invitado (id al azar). id con valor: el anfitrión reserva ese id.
export type PeerFactory = (id: string | null) => PeerLike;
