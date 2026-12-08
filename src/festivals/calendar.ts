import { SEASON_DAYS, seasonOf, dayInSeason } from '../granja/seasons';
import type { FestId } from './texts';

// Una fiesta por estación, el día 5 de cada una. El día 4 David o Juncal avisan.
export const FEST_ORDER: readonly FestId[] = ['spring', 'summer', 'autumn', 'winter'];
export const FEST_DAY = 5;

export type GameId = 'harvest' | 'eggs' | 'fishing' | 'boats' | 'pumpkin' | 'spooky' | 'candy' | 'snowball' | 'tree' | 'gifts';

export const FEST_GAMES: Record<FestId, GameId[]> = {
  spring: ['harvest', 'eggs'],
  summer: ['fishing', 'boats'],
  autumn: ['pumpkin', 'spooky', 'candy'],
  winter: ['snowball', 'tree', 'gifts'],
};

// Juegos por equipos (los demás son cooperativos: se suma entre todos).
export const TEAM_GAMES = new Set<GameId>(['snowball', 'boats']);

// Mueble exclusivo de cada fiesta (se gana con la primera medalla de oro de esa fiesta).
export const FEST_FURNITURE: Record<FestId, string> = {
  spring: 'fest_flowers',
  summer: 'fest_boat',
  autumn: 'fest_pumpkin',
  winter: 'fest_snowman',
};

export function festOfDay(day: number): FestId {
  return FEST_ORDER[seasonOf(day)];
}

export interface FestInfo {
  fest: FestId; // la de la estación actual
  today: boolean; // hoy es la fiesta
  eve: boolean; // mañana es la fiesta
  daysLeft: number; // días hasta la próxima fiesta (0 hoy)
  next: FestId; // próxima fiesta (hoy si today)
  edition: number; // número de fiesta desde el principio del mundo (para premios una vez por fiesta)
}

export function festInfo(day: number): FestInfo {
  const d = Math.max(1, Math.floor(day));
  const inSeason = dayInSeason(d);
  const fest = festOfDay(d);
  const season = Math.floor((d - 1) / SEASON_DAYS);
  if (inSeason <= FEST_DAY) {
    return { fest, today: inSeason === FEST_DAY, eve: inSeason === FEST_DAY - 1, daysLeft: FEST_DAY - inSeason, next: fest, edition: season };
  }
  const left = SEASON_DAYS - inSeason + FEST_DAY;
  return { fest, today: false, eve: left === 1, daysLeft: left, next: festOfDay(d + SEASON_DAYS - inSeason + 1), edition: season };
}
