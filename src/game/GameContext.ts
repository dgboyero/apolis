import * as THREE from 'three';
import type { World } from '../world/World';
import type { Player } from '../player/Player';
import type { Health } from '../player/Health';
import type { Inventory } from '../ui/Inventory';
import type { DayNight } from '../time/DayNight';
import type { Settings } from './Settings';

// Contexto común que reciben los módulos de juego (personajes, monstruos, tiendas, aldeas).
// Cada módulo: constructor(ctx: GameContext) y update(dt: number) llamado cada frame mientras se juega.
export interface GameContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  world: World;
  player: Player;
  health: Health;
  inventory: Inventory; // objetos especiales como texto: 'coins', 'seeds', 'crop', 'stick', 'wood_pickaxe', 'armor_helmet'...
  dayNight: DayNight;
  settings: Settings;
  hud: HTMLElement; // contenedor #hud para añadir interfaz (pointer-events: none por defecto, poner auto en lo pulsable)
  say(text: string): void; // mensaje grande y breve en el centro de la pantalla
  // Puntos de interés que registra la aldea (tienda, sitio secreto, aldea) para guías y teletransportes.
  places: Map<string, THREE.Vector3>;
  // Si hay montura activa (dragón), el jugador la sigue y no usa su física.
  mount: { active: boolean; position: THREE.Vector3 } | null;
}
