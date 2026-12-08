import type { Block } from '../world/blocks';
import type { World } from '../world/World';

// Reconexión del mundo de la familia: si el móvil se queda sin red unos segundos, lo que el niño
// construye mientras tanto se apunta aquí y se vuelve a mandar al volver a la partida.
// Si hay que recargar (el anfitrión que se cortó vuelve como invitado), se guarda en sessionStorage.

const STASH_KEY = 'apolis.familia.pendientes';
const MAX_EDITS = 4000;
// Lo apuntado caduca: tras un rato no tiene sentido ponerlo encima del mundo de otro.
const STASH_TTL_MS = 5 * 60 * 1000;

type Edit = [number, number, number, Block];

export const TEXT_OFFLINE = '📶 Se ha ido la conexión. Sigue jugando: vuelves a la partida solo en cuanto vuelva';
export const TEXT_BACK = '📶 ¡Ya estás otra vez en la partida!';
export const TEXT_HOST_BACK = '📶 Se cortó la conexión un momento. Vuelves al mundo de la familia…';

export class PendingEdits {
  private readonly edits = new Map<string, Edit>();
  private recording = false;

  constructor(world: World) {
    world.onChange((x, y, z, b, source) => {
      if (!this.recording || source !== 'local' || y < 0) return;
      if (this.edits.size >= MAX_EDITS && !this.edits.has(`${x},${y},${z}`)) return;
      this.edits.set(`${x},${y},${z}`, [x, y, z, b]);
    });
  }

  get active(): boolean {
    return this.recording;
  }

  get size(): number {
    return this.edits.size;
  }

  start(): void {
    this.recording = true;
  }

  // Deja de apuntar y olvida lo apuntado.
  clear(): void {
    this.recording = false;
    this.edits.clear();
  }

  // La conexión volvió sin cortar la partida: lo apuntado se vuelve a mandar por si se perdió por el camino
  // (el anfitrión solo lo aplica si cambia algo). Después se olvida.
  resend(world: World, send: (x: number, y: number, z: number, b: Block) => void): number {
    let n = 0;
    for (const [x, y, z, b] of this.edits.values()) {
      if (world.get(x, y, z) !== b) continue;
      send(x, y, z, b);
      n++;
    }
    this.clear();
    return n;
  }

  // Vuelve a poner lo apuntado sobre el mundo recibido: como es un cambio local, la red lo manda a los demás.
  replay(world: World): number {
    this.recording = false;
    const list = [...this.edits.values()];
    this.edits.clear();
    return applyEdits(world, list);
  }

  // Antes de recargar: lo apuntado pasa a la sesión del navegador.
  stash(): void {
    this.recording = false;
    if (!this.edits.size) return;
    try {
      sessionStorage.setItem(STASH_KEY, JSON.stringify({ t: Date.now(), e: [...this.edits.values()] }));
    } catch { /* nada */ }
  }
}

// Tras recargar y entrar: lo guardado antes de recargar.
export function replayStash(world: World): number {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(STASH_KEY);
    sessionStorage.removeItem(STASH_KEY);
  } catch { /* nada */ }
  if (!raw) return 0;
  try {
    const data = JSON.parse(raw) as { t?: number; e?: unknown };
    if (!Array.isArray(data.e) || Date.now() - (data.t ?? 0) > STASH_TTL_MS) return 0;
    const list = data.e.filter((e): e is Edit => Array.isArray(e) && e.length === 4 && e.every((n) => Number.isInteger(n)));
    return applyEdits(world, list.slice(0, MAX_EDITS));
  } catch {
    return 0;
  }
}

function applyEdits(world: World, list: Edit[]): number {
  let n = 0;
  for (const [x, y, z, b] of list) {
    if (!world.inBounds(x, y, z) || world.get(x, y, z) === b) continue;
    world.set(x, y, z, b);
    n++;
  }
  return n;
}
