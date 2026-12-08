import type { Minis } from './Minis';
import { createColePart } from './olimpiada/Cole';

// Partes de los minijuegos que viven en el mundo (edificios, botones de entrada). Cada minijuego añade aquí la suya.
export function mountMinis(minis: Minis): void {
  // El cole con su botón «🏅 Olimpiada» junto a la puerta.
  minis.addPart(createColePart(minis.api, () => minis.open('olimpiada')));
}
