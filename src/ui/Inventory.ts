import { Block } from '../world/blocks';

export type InventoryItem = Block | string;

export interface InventoryData {
  blocks: Record<number, number>;
  items: Record<string, number>;
  creative: boolean;
}

// Inventario de bloques y objetos especiales del jugador.
export class Inventory {
  private blocks = new Map<Block, number>();
  private items = new Map<string, number>();
  private listeners: Array<() => void> = [];
  private creativeMode = false;

  constructor() {
    this.items.set('seeds', 10);
  }

  get creative(): boolean {
    return this.creativeMode;
  }

  set creative(value: boolean) {
    if (this.creativeMode === value) return;
    this.creativeMode = value;
    this.emit();
  }

  add(item: InventoryItem, n = 1): void {
    const amount = Math.floor(n);
    if (amount <= 0) return;
    if (typeof item === 'number') {
      this.blocks.set(item, (this.blocks.get(item) ?? 0) + amount);
    } else {
      this.items.set(item, (this.items.get(item) ?? 0) + amount);
    }
    this.emit();
  }

  remove(item: InventoryItem, n = 1): boolean {
    const amount = Math.floor(n);
    if (amount <= 0) return true;
    if (this.creativeMode) return true;
    const current = this.count(item);
    if (current < amount) return false;
    const next = current - amount;
    if (typeof item === 'number') {
      if (next === 0) this.blocks.delete(item);
      else this.blocks.set(item, next);
    } else {
      if (next === 0) this.items.delete(item);
      else this.items.set(item, next);
    }
    this.emit();
    return true;
  }

  count(item: InventoryItem): number {
    if (typeof item === 'number') return this.blocks.get(item) ?? 0;
    return this.items.get(item) ?? 0;
  }

  // Reglas de recogida al romper un bloque del mundo.
  collectBlock(block: Block): InventoryItem | null {
    if (block === Block.Air || block === Block.Water) return null;
    if (block === Block.Grass) {
      this.add(Block.Dirt, 1);
      return Block.Dirt;
    }
    if (block === Block.Leaves) {
      if (Math.random() < 0.25) {
        this.add('seeds', 1);
        return 'seeds';
      }
      return null;
    }
    this.add(block, 1);
    return block;
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  serialize(): InventoryData {
    const blocks: Record<number, number> = {};
    this.blocks.forEach((value, key) => {
      if (value > 0) blocks[key] = value;
    });
    const items: Record<string, number> = {};
    this.items.forEach((value, key) => {
      if (value > 0) items[key] = value;
    });
    return { blocks, items, creative: this.creativeMode };
  }

  deserialize(data: unknown): void {
    if (!data || typeof data !== 'object') return;
    const raw = data as Partial<InventoryData>;
    this.blocks.clear();
    this.items.clear();
    if (raw.blocks && typeof raw.blocks === 'object') {
      Object.entries(raw.blocks).forEach(([key, value]) => {
        const id = Number(key) as Block;
        const amount = Math.floor(Number(value));
        if (Number.isInteger(id) && amount > 0) this.blocks.set(id, amount);
      });
    }
    if (raw.items && typeof raw.items === 'object') {
      Object.entries(raw.items).forEach(([key, value]) => {
        const amount = Math.floor(Number(value));
        if (key.length > 0 && amount > 0) this.items.set(key, amount);
      });
    }
    if (typeof raw.creative === 'boolean') {
      this.creativeMode = raw.creative;
    }
    this.emit();
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }
}
