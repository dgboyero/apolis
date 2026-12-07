import type { Dim } from './gen/ChunkGen';
import type { World } from './World';
import type { RegionInput } from './WorldRegions';

const DB_NAME = 'apolis-world';
const REGIONS = 'regions';
const SLOTS = 'slots';
const AUTOSAVE_MS = 30_000;

function slotRange(slot: string): IDBKeyRange {
  return IDBKeyRange.bound(`${slot}:`, `${slot}:\uffff`);
}

function completed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Guardado interrumpido'));
  });
}

export class RegionStore {
  private dbPromise: Promise<IDBDatabase> | undefined;
  private tail: Promise<void> = Promise.resolve();

  async saveDirty<T>(world: World, slot: string, metadata?: T): Promise<void> {
    const revisions = world.dirtyRegions();
    const records = Array.from(revisions, ({ dim, rx, rz }) => ({
      key: `${slot}:${dim}:${rx}:${rz}`,
      bytes: world.exportRegion(dim, rx, rz),
    }));
    if (records.length === 0 && metadata === undefined) return;

    await this.serial(async () => {
      const db = await this.open();
      const stores = metadata === undefined ? REGIONS : [REGIONS, SLOTS];
      const tx = db.transaction(stores, 'readwrite');
      const done = completed(tx);
      try {
        const regions = tx.objectStore(REGIONS);
        for (const record of records) regions.put(record.bytes, record.key);
        if (metadata !== undefined) tx.objectStore(SLOTS).put(metadata, slot);
      } catch (error) {
        tx.abort();
        await done.catch(() => {});
        throw error;
      }
      await done;
      world.markSaved(revisions);
    });
  }

  loadAll<T = unknown>(
    world: World,
    slot: string,
    prepare: (metadata: T | null) => boolean = () => true,
  ): Promise<T | null> {
    return this.serial(async () => {
      const db = await this.open();
      const tx = db.transaction([REGIONS, SLOTS], 'readonly');
      const done = completed(tx);
      const regions = tx.objectStore(REGIONS);
      const range = slotRange(slot);
      const keys = regions.getAllKeys(range);
      const values = regions.getAll(range);
      const metadata = tx.objectStore(SLOTS).get(slot);
      await done;

      const inputs: RegionInput[] = [];
      for (let i = 0; i < keys.result.length; i++) {
        const key = keys.result[i];
        const value: unknown = values.result[i];
        if (typeof key !== 'string' || !(value instanceof Uint8Array)) throw new Error('Región dañada');
        const parts = key.slice(slot.length + 1).split(':');
        if (parts.length !== 3) throw new Error('Clave de región inválida');
        const [dim, rx, rz] = parts.map(Number);
        inputs.push({ dim: dim as Dim, rx, rz, bytes: value });
      }

      const info = (metadata.result as T | undefined) ?? null;
      return world.importSavedRegions(inputs, () => prepare(info)) ? info : null;
    });
  }

  remove(slot: string): Promise<void> {
    return this.serial(async () => {
      const db = await this.open();
      const tx = db.transaction([REGIONS, SLOTS], 'readwrite');
      const done = completed(tx);
      tx.objectStore(REGIONS).delete(slotRange(slot));
      tx.objectStore(SLOTS).delete(slot);
      await done;
    });
  }

  startAutoSave<T>(world: World, slot: string, collect: () => T, interval = AUTOSAVE_MS): () => void {
    const run = async () => {
      try {
        await this.saveDirty(world, slot, collect());
      } catch (error) {
        console.warn('Guardado del mundo', error);
      }
    };
    const timer = window.setInterval(() => void run(), interval);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') void run();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.tail.then(fn);
    this.tail = result.then(() => {}, () => {});
    return result;
  }

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(REGIONS);
        req.result.createObjectStore(SLOTS);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          this.dbPromise = undefined;
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
    void this.dbPromise.catch(() => { this.dbPromise = undefined; });
    return this.dbPromise;
  }
}
