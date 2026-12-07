import type { GameContext } from '../game/GameContext';
import type { InventoryItem } from '../ui/Inventory';
import { Block } from '../world/blocks';
import { isKnownBlock, takeFromInventory, type ItemStack } from './Items';

export type ChestPosition = readonly [number, number, number];
export type ChestData = Array<[string, ItemStack[]]>;

export class Chests {
  private readonly contents = new Map<string, Map<InventoryItem, number>>();

  constructor(private readonly ctx: GameContext) {
    ctx.world.onChange((x, y, z, block, source) => {
      if (source !== 'system' && block !== Block.Chest) this.recover([x, y, z].join(','));
    });
  }

  exists(position: ChestPosition): boolean {
    return this.ctx.world.get(...position) === Block.Chest;
  }

  stacks(position: ChestPosition): ItemStack[] {
    const contents = this.contents.get(position.join(','));
    return contents ? Array.from(contents, ([item, amount]) => ({ item, amount })) : [];
  }

  transfer(position: ChestPosition, item: InventoryItem, toChest: boolean, all: boolean): boolean {
    if (!this.exists(position)) return false;
    const inventory = this.ctx.inventory;
    const key = position.join(',');
    const contents = this.contents.get(key) ?? new Map<InventoryItem, number>();
    const stored = contents.get(item) ?? 0;
    const available = toChest ? inventory.count(item) : stored;
    if (!Number.isSafeInteger(available) || available <= 0) return false;
    const amount = all ? available : 1;

    if (toChest) {
      const total = stored + amount;
      if (!Number.isSafeInteger(total) || !takeFromInventory(inventory, item, amount)) return false;
      contents.set(item, total);
      this.contents.set(key, contents);
    } else {
      if (!Number.isSafeInteger(inventory.count(item) + amount)) return false;
      if (stored === amount) contents.delete(item);
      else contents.set(item, stored - amount);
      if (contents.size === 0) this.contents.delete(key);
      inventory.add(item, amount);
    }
    return true;
  }

  serialize(): ChestData {
    return Array.from(this.contents, ([key, contents]) => [
      key,
      Array.from(contents, ([item, amount]) => ({ item, amount })),
    ]);
  }

  deserialize(raw: unknown): void {
    this.contents.clear();
    if (!Array.isArray(raw)) return;

    for (const entry of raw) {
      if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !Array.isArray(entry[1])) continue;
      const key = entry[0];
      const coordinates = key.split(',').map(Number);
      const [x, y, z] = coordinates;
      if (coordinates.length !== 3 || coordinates.join(',') !== key ||
          !coordinates.every(Number.isSafeInteger) || !this.exists([x, y, z])) continue;

      const contents = new Map<InventoryItem, number>();
      for (const rawStack of entry[1]) {
        if (!rawStack || typeof rawStack !== 'object') continue;
        const { item, amount } = rawStack as Partial<ItemStack>;
        const validItem = typeof item === 'number'
          ? isKnownBlock(item) && item !== Block.Air
          : typeof item === 'string' && item.length > 0 && item !== '__proto__';
        if (!validItem || item === undefined || typeof amount !== 'number' ||
            !Number.isSafeInteger(amount) || amount <= 0) continue;
        contents.set(item, amount);
      }
      if (contents.size) this.contents.set(key, contents);
    }
  }

  private recover(key: string): void {
    const contents = this.contents.get(key);
    if (!contents) return;
    this.contents.delete(key);
    for (const [item, amount] of contents) this.ctx.inventory.add(item, amount);
  }
}
