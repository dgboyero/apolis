import { World } from '../world/World';
import { Block, BLOCKS } from '../world/blocks';
import { WORLD_HEIGHT } from '../world/gen/ChunkGen';
import { gensFor } from '../world/gen/WorldGens';
import type { SaveData, SaveGame } from './SaveGame';

// Partidas antiguas (v0.2 a v0.8). Guardaban el mundo entero como una caja de bloques:
// 'default' (v0.2, 64 x 32 x 64) y 'mundo256' (v0.3 a v0.8, 256 x 48 x 256), índice x + z * ancho + y * ancho * fondo.
// v0.9 guarda solo la diferencia respecto a la semilla. Aquí se convierten: la caja antigua se coloca en el
// núcleo (0..255) del mundo por zonas con su contenido exacto y el resto del mundo se genera alrededor.
// Las ranuras antiguas nunca se borran ni se escriben.

export const LEGACY_SLOTS = ['mundo256', 'default'] as const;
// Ranura donde se juega el mundo antiguo cuando el móvil ya tiene otro mundo de v0.9.
export const OLD_PLAY_SLOT = 'antiguo1024';
// Marca de que la ranura principal ya recogió (o no quiso) el mundo antiguo: no se vuelve a convertir.
const MIGRATED_KEY = 'apolis.legacy.migrated';

interface LegacyShape { sx: number; sz: number; h: number }

const SHAPES: LegacyShape[] = [
  { sx: 256, sz: 256, h: 48 },
  { sx: 64, sz: 64, h: 32 },
];

export function legacyShape(save: SaveData): LegacyShape | null {
  const n = save.world.length;
  return SHAPES.find((s) => s.sx * s.sz * s.h === n) ?? null;
}

// Convierte una partida antigua al formato de v0.9 (misma semilla, jugador y extras).
export function convertLegacy(save: SaveData): SaveData {
  const shape = legacyShape(save);
  if (!shape) return save;
  const { sx, sz, h } = shape;
  const old = save.world;
  const world = new World(save.seed, gensFor(save.seed), 2000);
  const plane = sx * sz;
  for (let z = 0; z < sz; z++) {
    for (let x = 0; x < sx; x++) {
      for (let y = 0; y < WORLD_HEIGHT; y++) {
        let b = y < h ? old[x + z * sx + y * plane] as Block : Block.Air;
        if (!BLOCKS[b]) b = Block.Air;
        // set solo apunta cambio donde el bloque generado es distinto.
        if (world.get(x, y, z) !== b) world.set(x, y, z, b, false, 'system');
      }
    }
  }
  return {
    version: 1,
    seed: save.seed,
    world: world.exportDiff(),
    player: { ...save.player },
    extras: { ...save.extras, legacyFrom: `${sx}x${sz}` },
  };
}

async function loadLegacy(saveGame: SaveGame): Promise<{ slot: string; save: SaveData } | null> {
  for (const slot of LEGACY_SLOTS) {
    const s = await saveGame.load(slot).catch(() => null);
    if (s && legacyShape(s)) return { slot, save: s };
  }
  return null;
}

// Hay un mundo antiguo en el móvil (aunque ya se haya pasado a v0.9).
export async function hasLegacy(saveGame: SaveGame): Promise<boolean> {
  return !!(await loadLegacy(saveGame));
}

const migrated = (): boolean => {
  try { return localStorage.getItem(MIGRATED_KEY) === '1'; } catch { return false; }
};
export const markMigrated = (): void => {
  try { localStorage.setItem(MIGRATED_KEY, '1'); } catch { /* nada */ }
};

// Lee la partida local de una ranura de v0.9. Si está vacía, trae el mundo antiguo convertido
// (la ranura principal solo la primera vez, la del mundo antiguo siempre) y lo guarda ya convertido.
export async function loadLocal(saveGame: SaveGame, slot: string): Promise<SaveData | null> {
  const s = await saveGame.load(slot);
  if (s && !legacyShape(s)) return s;
  if (s) return convertLegacy(s);
  if (slot !== OLD_PLAY_SLOT && migrated()) return null;
  const legacy = await loadLegacy(saveGame);
  if (!legacy) {
    if (slot !== OLD_PLAY_SLOT) markMigrated();
    return null;
  }
  const converted = convertLegacy(legacy.save);
  // La marca solo cuando el mundo convertido ya está guardado: si falla, el próximo arranque lo vuelve a convertir.
  await saveGame.save(slot, converted).then(() => { if (slot !== OLD_PLAY_SLOT) markMigrated(); }).catch(() => {});
  return converted;
}

// El mundo antiguo convertido para subirlo a la nube: lo que ya se jugó en su ranura o la conversión directa.
export async function loadLegacyConverted(saveGame: SaveGame): Promise<SaveData | null> {
  const played = await saveGame.load(OLD_PLAY_SLOT).catch(() => null);
  if (played && !legacyShape(played)) return played;
  const legacy = await loadLegacy(saveGame);
  return legacy ? convertLegacy(legacy.save) : null;
}
