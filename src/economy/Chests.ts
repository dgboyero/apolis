import type { GameContext } from '../game/GameContext';
import type { InventoryItem } from '../ui/Inventory';
import { Block } from '../world/blocks';
import { isKnownBlock, takeFromInventory, type ItemStack } from './Items';

export type ChestPosition = readonly [number, number, number];
export type ChestData = Array<[string, ItemStack[]]>;

export class Chests {
  private readonly contents = new Map<string, Map<InventoryItem, number>>();
  // Multijugador: avisa de lo que mete (cantidad positiva) o saca (negativa) este jugador.
  onLocalChange: ((key: string, item: InventoryItem, delta: number) => void) | null = null;
  // Multijugador: ha cambiado un cofre por otro jugador (para redibujar el panel abierto).
  onRemoteChange: (() => void) | null = null;

  constructor(private readonly ctx: GameContext) {
    ctx.world.onChange((x, y, z, block, source) => {
      if (source === 'system' || block === Block.Chest) return;
      // Si lo rompe otro jugador, el contenido es para él, no para este móvil.
      if (source === 'remote') this.contents.delete([x, y, z].join(','));
      else this.recover([x, y, z].join(','));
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
      this.onLocalChange?.(key, item, amount);
    } else {
      if (!Number.isSafeInteger(inventory.count(item) + amount)) return false;
      if (stored === amount) contents.delete(item);
      else contents.set(item, stored - amount);
      if (contents.size === 0) this.contents.delete(key);
      inventory.add(item, amount);
      this.onLocalChange?.(key, item, -amount);
    }
    return true;
  }

  // Anfitrión: aplica lo que ha metido o sacado otro jugador. Devuelve el contenido nuevo.
  applyDelta(key: string, item: InventoryItem, delta: number): ItemStack[] | null {
    const position = this.parseKey(key);
    if (!position || !Number.isSafeInteger(delta) || !this.validItem(item)) return null;
    const contents = this.contents.get(key) ?? new Map<InventoryItem, number>();
    const total = Math.max(0, (contents.get(item) ?? 0) + delta);
    if (total > 0) contents.set(item, total);
    else contents.delete(item);
    if (contents.size) this.contents.set(key, contents);
    else this.contents.delete(key);
    this.onRemoteChange?.();
    return this.stacks(position);
  }

  // Invitado: el anfitrión manda el contenido completo de un cofre.
  applyRemote(key: string, raw: unknown): void {
    const position = this.parseKey(key);
    if (!position || !Array.isArray(raw)) return;
    const contents = this.readStacks(raw);
    if (contents.size) this.contents.set(key, contents);
    else this.contents.delete(key);
    this.onRemoteChange?.();
  }

  private parseKey(key: string): ChestPosition | null {
    const coordinates = key.split(',').map(Number);
    if (coordinates.length !== 3 || coordinates.join(',') !== key || !coordinates.every(Number.isSafeInteger)) return null;
    const [x, y, z] = coordinates;
    return [x, y, z];
  }

  private validItem(item: unknown): item is InventoryItem {
    return typeof item === 'number'
      ? isKnownBlock(item) && item !== Block.Air
      : typeof item === 'string' && item.length > 0 && item !== '__proto__';
  }

  private readStacks(raw: unknown[]): Map<InventoryItem, number> {
    const contents = new Map<InventoryItem, number>();
    for (const rawStack of raw) {
      if (!rawStack || typeof rawStack !== 'object') continue;
      const { item, amount } = rawStack as Partial<ItemStack>;
      if (!this.validItem(item) || typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) continue;
      contents.set(item, amount);
    }
    return contents;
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

      const contents = this.readStacks(entry[1]);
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
