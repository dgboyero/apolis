const DB_NAME = 'apolis-saves';
const DB_VERSION = 1;
const STORE_NAME = 'slots';
const AUTOSAVE_INTERVAL_MS = 30_000;

export interface PlayerSave {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface SaveData {
  version: 1;
  seed: number;
  world: Uint8Array;
  player: PlayerSave;
  extras: Record<string, unknown>;
}

// Gestiona el guardado local en IndexedDB, el autoguardado y el reinicio de mundo.
export class SaveGame {
  private dbPromise: Promise<IDBDatabase> | null = null;
  // Los guardados van en fila: uno que llega mientras otro está en curso espera en vez de perderse.
  private queue: Promise<void> = Promise.resolve();

  save(slot: string, data: SaveData): Promise<void> {
    const run = this.queue.then(() => this.write(slot, data));
    this.queue = run.catch(() => {});
    return run;
  }

  private async write(slot: string, data: SaveData): Promise<void> {
    {
      const db = await this.openDb();
      const record: SaveData = {
        version: 1,
        seed: data.seed,
        world: new Uint8Array(data.world),
        player: { ...data.player },
        extras: { ...data.extras },
      };
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record, slot);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      // Hora del último guardado en este móvil (la nube la compara con la suya).
      try { localStorage.setItem('apolis.savedAt', String(Date.now())); } catch { /* nada */ }
    }
  }

  async load(slot: string): Promise<SaveData | null> {
    const db = await this.openDb();
    return new Promise<SaveData | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(slot);
      req.onsuccess = () => {
        const raw = req.result as Partial<SaveData> | undefined;
        if (!raw || raw.version !== 1 || !raw.player || typeof raw.seed !== 'number') {
          resolve(null);
          return;
        }
        const rawWorld: unknown = raw.world;
        const world = rawWorld instanceof Uint8Array
          ? rawWorld
          : rawWorld instanceof ArrayBuffer
            ? new Uint8Array(rawWorld)
            : null;
        if (!world) {
          resolve(null);
          return;
        }
        resolve({
          version: 1,
          seed: raw.seed,
          world,
          player: raw.player,
          extras: raw.extras && typeof raw.extras === 'object' ? raw.extras : {},
        });
      };
      req.onerror = () => reject(req.error);
    });
  }

  async remove(slot: string): Promise<void> {
    const db = await this.openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(slot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  // Guarda cada 30 segundos y al ocultar la pestaña. Devuelve función para detenerlo.
  startAutoSave(
    slot: string,
    collect: () => SaveData,
    intervalMs = AUTOSAVE_INTERVAL_MS,
  ): () => void {
    const runSave = () => {
      void this.save(slot, collect()).catch(() => {});
    };
    const timer = window.setInterval(runSave, intervalMs);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') runSave();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }

  // Configura el botón de nuevo mundo con diálogo táctil de confirmación.
  mountNewWorldButton(
    onConfirm: () => Promise<void> | void,
    container?: HTMLElement,
  ): HTMLButtonElement {
    const existing = document.getElementById('new-world-btn') as HTMLButtonElement | null;
    const btn = existing ?? document.createElement('button');
    if (!existing) {
      btn.id = 'new-world-btn';
      btn.type = 'button';
      btn.textContent = 'Nuevo mundo';
      (container ?? document.getElementById('hud') ?? document.body).appendChild(btn);
    }

    Object.assign(btn.style, {
      position: 'fixed',
      top: '34px',
      left: '12px',
      minHeight: '56px',
      padding: '0 18px',
      borderRadius: '14px',
      border: '2px solid rgba(255, 255, 255, 0.5)',
      background: 'rgba(0, 0, 0, 0.5)',
      color: '#ffffff',
      fontSize: '16px',
      fontWeight: '700',
      pointerEvents: 'auto',
      cursor: 'pointer',
      zIndex: '20',
    });

    const stop = (e: Event) => e.stopPropagation();
    btn.addEventListener('mousedown', stop);
    btn.addEventListener('touchstart', stop);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (document.pointerLockElement) document.exitPointerLock();
      this.openConfirmModal(onConfirm);
    });
    return btn;
  }

  private openConfirmModal(onConfirm: () => Promise<void> | void): void {
    const overlay = document.createElement('div');
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'rgba(0, 0, 0, 0.6)',
      pointerEvents: 'auto',
      zIndex: '50',
    });

    const card = document.createElement('div');
    Object.assign(card.style, {
      background: '#1e2736',
      color: '#ffffff',
      padding: '24px',
      borderRadius: '18px',
      maxWidth: '340px',
      textAlign: 'center',
      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
    });

    const msg = document.createElement('p');
    msg.textContent = '¿Empezar un mundo nuevo? Este mundo se borrará para siempre.';
    Object.assign(msg.style, { margin: '0 0 20px 0', fontSize: '18px', lineHeight: '1.4' });

    const actions = document.createElement('div');
    Object.assign(actions.style, { display: 'flex', gap: '12px', justifyContent: 'center' });

    const makeBtn = (label: string, bg: string): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      Object.assign(b.style, {
        minHeight: '56px',
        minWidth: '120px',
        padding: '0 16px',
        borderRadius: '12px',
        border: 'none',
        background: bg,
        color: '#ffffff',
        fontSize: '17px',
        fontWeight: '700',
        cursor: 'pointer',
      });
      return b;
    };

    const cancelBtn = makeBtn('Cancelar', '#556070');
    const confirmBtn = makeBtn('Sí, nuevo', '#d9534f');

    cancelBtn.addEventListener('click', () => overlay.remove());
    confirmBtn.addEventListener('click', async () => {
      confirmBtn.disabled = true;
      await onConfirm();
      overlay.remove();
    });

    actions.append(cancelBtn, confirmBtn);
    card.append(msg, actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.dbPromise;
  }
}
