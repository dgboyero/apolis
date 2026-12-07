// Solo para pruebas automáticas: con ?debug algunos modos dejan un asa en window
// (por ejemplo para acabar una lucha o llegar a la meta sin jugar entera la partida).
const DEBUG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');

export function debugHook(name: string, value: unknown): void {
  if (DEBUG) (window as unknown as Record<string, unknown>)[name] = value;
}
