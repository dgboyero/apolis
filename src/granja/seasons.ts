// Estaciones del año: 7 días de juego cada una.
export const SEASON_DAYS = 7;
export const SEASONS = [
  { name: 'Primavera', emoji: '🌸', color: '#e91e63' },
  { name: 'Verano', emoji: '☀️', color: '#f59e0b' },
  { name: 'Otoño', emoji: '🍂', color: '#c2410c' },
  { name: 'Invierno', emoji: '❄️', color: '#0284c7' },
] as const;

export function seasonOf(day: number): number {
  return Math.floor((Math.max(1, day) - 1) / SEASON_DAYS) % 4;
}

export function dayInSeason(day: number): number {
  return ((Math.max(1, day) - 1) % SEASON_DAYS) + 1;
}
