import type { GiantId } from './types';

// Gigantes vencidos en este mundo (se guarda con el mundo). Lo lee también la sala de trofeos del museo.
export const giantRecord = {
  ever: new Set<GiantId>(), // vencidos alguna vez
  beat: new Map<GiantId, number>(), // último día de juego en que se le venció (vuelve al día siguiente)
  listeners: new Set<() => void>(),
  changed(): void {
    this.listeners.forEach((fn) => fn());
  },
};
