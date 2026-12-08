import type { Minis } from './Minis';
import { createColePart } from './olimpiada/Cole';
import { mountAventura } from './aventura/part';

// Partes de los minijuegos que viven en el mundo (edificios, botones de entrada). Cada minijuego añade aquí la suya.
export function mountMinis(minis: Minis): void {
  // El cole con su botón «🏅 Olimpiada» junto a la puerta.
  minis.addPart(createColePart(minis.api, () => minis.open('olimpiada')));
  // Aventuras encadenadas: botón «Entrar en la aventura» en castillos, pirámides, templos, barcos y dimensiones.
  mountAventura(minis);
import { mountConcurso } from './concurso/link';
import { mountEscondite } from './escondite/link';

// Partes de los minijuegos que viven en el mundo (edificios, botones de entrada). Cada minijuego añade aquí la suya.
export function mountMinis(minis: Minis): void {
  void minis;
  mountConcurso(minis);
  mountEscondite(minis);
}
