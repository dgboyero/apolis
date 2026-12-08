import type * as THREE from 'three';
import type { Net } from '../net/Net';
import type { Lobby } from '../net/Lobby';
import type { Online } from '../online/Online';
import type { World } from '../world/World';
import type { Player } from '../player/Player';
import type { Inventory } from '../ui/Inventory';
import type { Flags } from '../net/Flags';
import type { DayNight } from '../time/DayNight';
import type { SaveData, SaveGame } from '../save/SaveGame';
import type { GameAudio } from '../audio/Audio';
import type { Input } from '../player/Input';

// Lo que el mundo de la familia necesita de main.ts.
export interface FamiliaDeps {
  net: Net;
  lobby: Lobby;
  startEl: HTMLElement;
  online: Promise<Online | null>;
  world: World;
  player: Player;
  inventory: Inventory;
  flags: Flags;
  dayNight: DayNight;
  game(): { crafting: { chests: { serialize(): unknown; deserialize(data: unknown): void } } } | null;
  // Partida que se está jugando, completa (semilla y diferencia del mundo, con dimensiones).
  collect(): SaveData;
  // Carga esta partida como la propia antes de entrar (sustituye a la del móvil mientras dura la sesión).
  useSave(save: SaveData): Promise<void>;
  playing(): boolean;
  // Jugando sin nada abierto (ni capítulo, ni lucha, ni panel): se puede recargar sin molestar.
  calm?(): boolean;
  // Relevo sin recargar: el invitado pasa a anfitrión con la partida ya montada. false si no se puede.
  promote(): boolean;
  spawn(): void;
  say(text: string): void;
  saveGame: SaveGame;
  // Ranura del mundo propio del móvil (no se toca nunca desde aquí).
  localSlot: string;
  audio: GameAudio;
  input: Input;
  renderer: THREE.WebGLRenderer;
  chooseGrade(): void;
}

export type FamilyRole = 'off' | 'connecting' | 'host' | 'guest';

export interface BackupInfo {
  id: string;
  t: number;
  kind: 'auto' | 'reset' | 'restore' | 'upload';
  by: string;
  size: number;
}

// Preferencias del jugador (Ajustes). Se guardan en localStorage y en su perfil de la nube.
export interface Prefs {
  t: number;
  color?: number;
  sfx?: number;
  music?: number;
  look?: number;
  quality?: 'auto' | 'alta' | 'media' | 'baja';
}

// Parte online (se carga aparte con Firebase).
export interface FamilyApi {
  readonly engaged: boolean;
  readonly role: FamilyRole;
  autoStart(): void;
  entered(): void;
  listBackups(): Promise<BackupInfo[]>;
  restore(id: string): Promise<string>;
  resetWorld(): Promise<string>;
  uploadLocal(save: SaveData): Promise<string>;
  savePrefs(prefs: Prefs, nick: string): void;
  leave(): Promise<void>;
}

// Avisos en la pantalla de inicio mientras se entra solo.
export interface StartUi {
  busy(text: string): void;
  free(text: string): void;
  offline(show: boolean): void;
}
