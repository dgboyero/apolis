// Contrato común de los minijuegos de pantalla de las fiestas (pesca, barcas, calabazas, casa del miedo, bolas de nieve).
// Cada minijuego dibuja en un canvas 2D dentro de root y termina resolviendo la promesa.

export type FestSfx = 'coin' | 'pickup' | 'splash' | 'bell' | 'levelup' | 'hurt' | 'gift' | 'jump';

export interface MiniOther {
  name: string;
  live: number; // valor en directo que manda el otro jugador (puntos o distancia, según el juego)
  team: 0 | 1 | null;
  done: boolean; // ya ha terminado
}

export interface MiniOpts {
  root: HTMLElement; // capa a pantalla completa ya creada (position fixed, inset 0). El juego la llena y la vacía al terminar
  seed: number; // misma semilla para todos los jugadores de la misma partida
  playerName: string;
  coop: boolean; // hay más jugadores en la fiesta: mostrar marcador común o por equipos
  team: 0 | 1 | null; // equipo propio (solo en juegos por equipos con varios jugadores)
  others: () => MiniOther[]; // marcadores de los demás en tiempo real (vacío si juegas solo)
  onLive: (value: number) => void; // llamar cuando cambia tu valor en directo (como mucho 4 veces por segundo)
  sfx: (name: FestSfx) => void;
}

export interface MiniResult {
  score: number; // puntos finales (enteros, 0 o más)
  medal: 0 | 1 | 2 | 3; // 0 nada, 1 bronce, 2 plata, 3 oro
  summary: string; // frase corta para el premio, por ejemplo «12 peces en 60 segundos»
  quit?: boolean; // ha salido con el botón de cerrar
}

export type MiniGame = (opts: MiniOpts) => Promise<MiniResult>;
