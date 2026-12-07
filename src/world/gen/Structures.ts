import { Block } from '../blocks';
import {
  Biome,
  CHUNK,
  Dim,
  SEA_LEVEL,
  WORLD_HEIGHT,
  chunkIndex,
  type ColumnSample,
  type DimBounds,
  type Placement,
  type StructureSource,
} from './ChunkGen';
import {
  KEEP,
  MAX_TEMPLATE_W,
  getTemplate,
  templateIndex,
  type Template,
  type TemplateKind,
} from './Templates';

const CELL_SIZE = 96;
const CORE_X = 128;
const CORE_Z = 128;
const CORE_RADIUS = 140;

const LABELS: Record<TemplateKind, string> = {
  castle_small: 'Castillo pequeño',
  castle_medium: 'Castillo mediano',
  castle_big: 'Castillo grande',
  pyramid: 'Pirámide',
  ice_castle: 'Castillo de hielo',
  jungle_temple: 'Templo de la selva',
  pirate_ship: 'Barco pirata',
  village_meadow: 'Aldea de pradera',
  village_desert: 'Aldea del desierto',
  village_snow: 'Aldea de nieve',
  village_jungle: 'Aldea de la selva',
  dungeon: 'Mazmorra',
};

interface CellEntry {
  placement: Placement;
  template: Template;
}

type QuotaCategory =
  | 'castle'
  | 'village'
  | 'pyramid'
  | 'ice_castle'
  | 'jungle_temple'
  | 'pirate_ship'
  | 'dungeon';

interface CellCandidate {
  gx: number;
  gz: number;
  key: string;
  cx: number;
  cz: number;
  biome: Biome;
  hash: number;
}

function hashInt(x: number, z: number, seed: number, salt: number): number {
  let h = (x * 374761393 + z * 668265263 + seed * 1442695041 + salt * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function hash01(x: number, z: number, seed: number, salt: number): number {
  return hashInt(x, z, seed, salt) / 4294967296;
}

function categoryOf(kind: string): QuotaCategory | null {
  if (kind.startsWith('castle_')) return 'castle';
  if (kind.startsWith('village_')) return 'village';
  if (kind === 'pyramid') return 'pyramid';
  if (kind === 'ice_castle') return 'ice_castle';
  if (kind === 'jungle_temple') return 'jungle_temple';
  if (kind === 'pirate_ship') return 'pirate_ship';
  if (kind === 'dungeon') return 'dungeon';
  return null;
}

function pickNaturalKind(biome: Biome, r: number): TemplateKind | null {
  switch (biome) {
    case Biome.Desert:
      if (r < 0.45) return 'pyramid';
      if (r < 0.8) return 'village_desert';
      return 'dungeon';
    case Biome.Snow:
      if (r < 0.45) return 'ice_castle';
      if (r < 0.8) return 'village_snow';
      return 'dungeon';
    case Biome.Jungle:
      if (r < 0.45) return 'jungle_temple';
      if (r < 0.8) return 'village_jungle';
      return 'dungeon';
    case Biome.Ocean:
    case Biome.Islands:
      return 'pirate_ship';
    case Biome.Mountains:
      if (r < 0.25) return 'castle_small';
      if (r < 0.5) return 'castle_medium';
      if (r < 0.75) return 'castle_big';
      return 'dungeon';
    case Biome.Meadow:
    case Biome.Forest:
      if (r < 0.16) return 'castle_small';
      if (r < 0.3) return 'castle_medium';
      if (r < 0.42) return 'castle_big';
      if (r < 0.72) return 'village_meadow';
      return 'dungeon';
    case Biome.Beach:
      return r < 0.5 ? 'pirate_ship' : 'dungeon';
    default:
      return null;
  }
}

function preferredKindForCategory(cat: QuotaCategory, biome: Biome, r: number): TemplateKind {
  if (cat === 'castle') {
    if (r < 0.34) return 'castle_small';
    if (r < 0.68) return 'castle_medium';
    return 'castle_big';
  }
  if (cat === 'village') {
    if (biome === Biome.Desert) return 'village_desert';
    if (biome === Biome.Snow) return 'village_snow';
    if (biome === Biome.Jungle) return 'village_jungle';
    return 'village_meadow';
  }
  return cat;
}

function biomeMatchesCategory(cat: QuotaCategory, biome: Biome): boolean {
  switch (cat) {
    case 'pyramid':
      return biome === Biome.Desert;
    case 'ice_castle':
      return biome === Biome.Snow;
    case 'jungle_temple':
      return biome === Biome.Jungle;
    case 'pirate_ship':
      return biome === Biome.Ocean || biome === Biome.Islands || biome === Biome.Beach;
    case 'castle':
      return biome === Biome.Meadow || biome === Biome.Mountains || biome === Biome.Forest;
    case 'village':
      return (
        biome === Biome.Meadow ||
        biome === Biome.Forest ||
        biome === Biome.Desert ||
        biome === Biome.Snow ||
        biome === Biome.Jungle
      );
    case 'dungeon':
      return biome !== Biome.Ocean;
  }
}

// Colocador de estructuras por rejilla de celdas de 96 x 96 bloques con cache y garantias.
export class StructurePlacer implements StructureSource {
  private readonly seed: number;
  private readonly sample: (x: number, z: number) => ColumnSample;
  private readonly bounds: DimBounds;
  private readonly cellCache = new Map<string, CellEntry | null>();
  private readonly byId = new Map<string, CellEntry>();
  private initializedMain = false;

  constructor(
    seed: number,
    sample: (x: number, z: number) => ColumnSample,
    bounds: DimBounds,
  ) {
    this.seed = seed;
    this.sample = sample;
    this.bounds = bounds;
    if (bounds.dim === Dim.Main) {
      this.initMainBounds();
    }
  }

  private cellKey(gx: number, gz: number): string {
    return `${gx}:${gz}`;
  }

  private candidateForCell(gx: number, gz: number): CellCandidate | null {
    const ox = 24 + Math.floor(hash01(gx, gz, this.seed, 11) * 48);
    const oz = 24 + Math.floor(hash01(gx, gz, this.seed, 23) * 48);
    const cx = gx * CELL_SIZE + ox;
    const cz = gz * CELL_SIZE + oz;
    const margin = Math.ceil(MAX_TEMPLATE_W / 2) + 2;

    if (
      cx < this.bounds.x0 + margin ||
      cx >= this.bounds.x1 - margin ||
      cz < this.bounds.z0 + margin ||
      cz >= this.bounds.z1 - margin
    ) {
      return null;
    }

    if (this.bounds.dim === Dim.Main) {
      const safeDist = CORE_RADIUS + Math.ceil(MAX_TEMPLATE_W * 0.72);
      if (Math.hypot(cx - CORE_X, cz - CORE_Z) < safeDist) {
        return null;
      }
    }

    const col = this.sample(cx, cz);
    const hash = hashInt(gx, gz, this.seed, 37);
    return { gx, gz, key: this.cellKey(gx, gz), cx, cz, biome: col.biome, hash };
  }

  private buildEntry(cand: CellCandidate, kind: TemplateKind): CellEntry {
    const tpl = getTemplate(kind, cand.hash);
    const x = cand.cx - Math.floor(tpl.sx / 2);
    const z = cand.cz - Math.floor(tpl.sz / 2);

    // Media de alturas en las cuatro esquinas y el centro de la plantilla.
    const h0 = this.sample(x, z).h;
    const h1 = this.sample(x + tpl.sx - 1, z).h;
    const h2 = this.sample(x, z + tpl.sz - 1).h;
    const h3 = this.sample(x + tpl.sx - 1, z + tpl.sz - 1).h;
    const hc = this.sample(cand.cx, cand.cz).h;
    const avgH = Math.round((h0 + h1 + h2 + h3 + hc) / 5);

    let y: number;
    if (kind === 'pirate_ship') {
      y = Math.max(1, SEA_LEVEL - tpl.groundY);
    } else if (kind === 'dungeon') {
      const surface = Math.max(SEA_LEVEL + 2, avgH);
      y = Math.max(1, Math.min(WORLD_HEIGHT - tpl.sy - 1, surface - tpl.groundY));
    } else {
      const surface = Math.max(SEA_LEVEL + 1, avgH);
      y = Math.max(1, Math.min(WORLD_HEIGHT - tpl.sy - 1, surface - tpl.groundY));
    }

    const id = `${kind}:${cand.gx}:${cand.gz}`;
    const placement: Placement = {
      id,
      kind,
      x,
      y,
      z,
      sx: tpl.sx,
      sy: tpl.sy,
      sz: tpl.sz,
      chests: tpl.chests.map((c) => ({
        x: x + c.x,
        y: y + c.y,
        z: z + c.z,
        loot: c.loot,
      })),
      spawns: tpl.spawns.map((s) => ({
        x: x + s.x,
        y: y + s.y,
        z: z + s.z,
        kind: s.kind,
      })),
      label: LABELS[kind],
    };

    const entry: CellEntry = { placement, template: tpl };
    this.byId.set(id, entry);
    return entry;
  }

  private initMainBounds(): void {
    if (this.initializedMain) return;
    this.initializedMain = true;

    const gx0 = Math.floor(this.bounds.x0 / CELL_SIZE);
    const gx1 = Math.floor((this.bounds.x1 - 1) / CELL_SIZE);
    const gz0 = Math.floor(this.bounds.z0 / CELL_SIZE);
    const gz1 = Math.floor((this.bounds.z1 - 1) / CELL_SIZE);

    const emptyCells: CellCandidate[] = [];
    const counts: Record<QuotaCategory, number> = {
      castle: 0,
      village: 0,
      pyramid: 0,
      ice_castle: 0,
      jungle_temple: 0,
      pirate_ship: 0,
      dungeon: 0,
    };

    // Primera pasada: generacion natural con 40 por ciento de celdas vacias.
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const key = this.cellKey(gx, gz);
        const cand = this.candidateForCell(gx, gz);
        if (!cand) {
          this.cellCache.set(key, null);
          continue;
        }
        const emptyRoll = hash01(gx, gz, this.seed, 53);
        if (emptyRoll < 0.4) {
          this.cellCache.set(key, null);
          emptyCells.push(cand);
          continue;
        }
        const kindRoll = hash01(gx, gz, this.seed, 71);
        const kind = pickNaturalKind(cand.biome, kindRoll);
        if (!kind) {
          this.cellCache.set(key, null);
          emptyCells.push(cand);
          continue;
        }
        const entry = this.buildEntry(cand, kind);
        this.cellCache.set(key, entry);
        const cat = categoryOf(kind);
        if (cat) counts[cat]++;
      }
    }

    // Orden determinista de celdas vacias para cubrir minimos garantizados.
    emptyCells.sort((a, b) => a.hash - b.hash);

    const quotas: Array<[QuotaCategory, number]> = [
      ['pyramid', 2],
      ['ice_castle', 1],
      ['jungle_temple', 1],
      ['pirate_ship', 1],
      ['castle', 3],
      ['village', 3],
      ['dungeon', 6],
    ];

    const usedKeys = new Set<string>();
    const assignCell = (cat: QuotaCategory, strictBiome: boolean): boolean => {
      for (const cand of emptyCells) {
        if (usedKeys.has(cand.key)) continue;
        if (strictBiome && !biomeMatchesCategory(cat, cand.biome)) continue;
        if (!strictBiome && cat !== 'pirate_ship' && cand.biome === Biome.Ocean) continue;
        const kind = preferredKindForCategory(cat, cand.biome, hash01(cand.gx, cand.gz, this.seed, 97));
        const entry = this.buildEntry(cand, kind);
        this.cellCache.set(cand.key, entry);
        usedKeys.add(cand.key);
        counts[cat]++;
        return true;
      }
      return false;
    };

    for (const [cat, minCount] of quotas) {
      while (counts[cat] < minCount) {
        if (assignCell(cat, true)) continue;
        if (assignCell(cat, false)) continue;
        // Ultimo recurso si no quedan celdas ideales.
        let placedAny = false;
        for (const cand of emptyCells) {
          if (usedKeys.has(cand.key)) continue;
          const kind = preferredKindForCategory(cat, cand.biome, hash01(cand.gx, cand.gz, this.seed, 101));
          const entry = this.buildEntry(cand, kind);
          this.cellCache.set(cand.key, entry);
          usedKeys.add(cand.key);
          counts[cat]++;
          placedAny = true;
          break;
        }
        if (!placedAny) break;
      }
    }
  }

  private getCell(gx: number, gz: number): CellEntry | null {
    const key = this.cellKey(gx, gz);
    if (this.cellCache.has(key)) {
      return this.cellCache.get(key) ?? null;
    }

    if (this.bounds.dim === Dim.Main) {
      this.cellCache.set(key, null);
      return null;
    }

    const cand = this.candidateForCell(gx, gz);
    if (!cand) {
      this.cellCache.set(key, null);
      return null;
    }
    if (hash01(gx, gz, this.seed, 53) < 0.4) {
      this.cellCache.set(key, null);
      return null;
    }
    const kind = pickNaturalKind(cand.biome, hash01(gx, gz, this.seed, 71));
    if (!kind) {
      this.cellCache.set(key, null);
      return null;
    }
    const entry = this.buildEntry(cand, kind);
    this.cellCache.set(key, entry);
    return entry;
  }

  placementsNear(cx: number, cz: number): Placement[] {
    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;
    return this.placementsIn(x0, z0, x0 + CHUNK, z0 + CHUNK);
  }

  placementsIn(x0: number, z0: number, x1: number, z1: number): Placement[] {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minZ = Math.min(z0, z1);
    const maxZ = Math.max(z0, z1);

    const gx0 = Math.floor((minX - MAX_TEMPLATE_W) / CELL_SIZE);
    const gx1 = Math.floor((maxX + MAX_TEMPLATE_W) / CELL_SIZE);
    const gz0 = Math.floor((minZ - MAX_TEMPLATE_W) / CELL_SIZE);
    const gz1 = Math.floor((maxZ + MAX_TEMPLATE_W) / CELL_SIZE);

    const out: Placement[] = [];
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const entry = this.getCell(gx, gz);
        if (!entry) continue;
        const p = entry.placement;
        if (p.x < maxX && p.x + p.sx > minX && p.z < maxZ && p.z + p.sz > minZ) {
          out.push(p);
        }
      }
    }
    return out;
  }

  stamp(p: Placement, cx: number, cz: number, out: Uint8Array): void {
    const entry = this.byId.get(p.id);
    if (!entry) return;
    const tpl = entry.template;

    const wx0 = cx * CHUNK;
    const wz0 = cz * CHUNK;
    const startX = Math.max(wx0, p.x);
    const endX = Math.min(wx0 + CHUNK, p.x + tpl.sx);
    const startZ = Math.max(wz0, p.z);
    const endZ = Math.min(wz0 + CHUNK, p.z + tpl.sz);
    if (startX >= endX || startZ >= endZ) return;

    const startY = Math.max(1, p.y);
    const endY = Math.min(WORLD_HEIGHT - 1, p.y + tpl.sy);

    for (let wx = startX; wx < endX; wx++) {
      const lx = wx - wx0;
      const tx = wx - p.x;
      for (let wz = startZ; wz < endZ; wz++) {
        const lz = wz - wz0;
        const tz = wz - p.z;
        let lowestSolidY = -1;

        for (let wy = startY; wy < endY; wy++) {
          const ty = wy - p.y;
          const b = tpl.blocks[templateIndex(tpl.sx, tpl.sz, tx, ty, tz)];
          if (b === KEEP) continue;
          out[chunkIndex(lx, wy, lz)] = b;
          if (lowestSolidY === -1 && b !== Block.Air && b !== Block.Water) {
            lowestSolidY = wy;
          }
        }

        // Cimiento de piedra bajo las columnas solidas para evitar estructuras flotantes.
        if (tpl.support && lowestSolidY > 1) {
          for (let wy = lowestSolidY - 1; wy >= 1; wy--) {
            const idx = chunkIndex(lx, wy, lz);
            const cur = out[idx];
            if (cur !== Block.Air && cur !== Block.Water) break;
            out[idx] = Block.Stone;
          }
        }
      }
    }
  }
}
