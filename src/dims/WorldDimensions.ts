import { Block } from '../world/blocks';
import { mulberry32 } from '../world/noise';
import {
  Biome, CHUNK, Dim, SEA_LEVEL, WORLD_HEIGHT, chunkIndex, dimCenter, isRegionDim,
  type ChunkGen, type ColumnSample, type Placement, type StructureSource,
} from '../world/gen/ChunkGen';
import { FireGen, IceGen, ShadowGen, SkyGen, SweetGen } from '../world/gen/Dimensions';
import { regionProxy } from '../world/gen/RegionGen';
import {
  PORTAL, PORTAL_DIMS, portalCenter, stampPortal,
  type BlockWriter, type DimensionPlace, type Point, type PortalDim, type PortalFrame,
} from './PortalShape';

type Horizontal = Pick<Point, 'x' | 'z'>;
type Candidate = Horizontal & ColumnSample;
type FixedPortal = { placement: Placement; frame: PortalFrame; dim: PortalDim };
type BossPoint = Placement['spawns'][number] & { kind: 'boss'; id: string; label: string };

const PEDESTAL: Record<PortalDim, Block> = {
  [Dim.Fire]: Block.Basalt,
  [Dim.Ice]: Block.PackedIce,
  [Dim.Sky]: Block.SkyStone,
  [Dim.Sweet]: Block.Gingerbread,
  [Dim.Shadow]: Block.ShadowWood,
};

function score(dim: PortalDim, p: Candidate, village: Horizontal): number {
  const dry = p.top === Block.Water || p.top === Block.Ice ? -250 : 0;
  switch (dim) {
    case Dim.Fire: return dry + p.h * 2 + (p.biome === Biome.Mountains ? 180 : 0);
    case Dim.Ice: return dry + p.h + (p.biome === Biome.Snow ? 180 : 0) + (p.top === Block.Snow ? 25 : 0);
    case Dim.Sky: return dry + p.h * 5 + (p.biome === Biome.Mountains ? 10 : 0);
    case Dim.Sweet: return dry - Math.hypot(p.x - village.x, p.z - village.z) + (p.biome === Biome.Meadow ? 12 : 0);
    case Dim.Shadow: return dry + (p.biome === Biome.Forest ? 180 : 0) + (p.biome === Biome.Jungle ? 25 : 0);
  }
}

function intersects(p: Placement, x0: number, z0: number, x1: number, z1: number): boolean {
  return p.x < x1 && p.x + p.sx > x0 && p.z < z1 && p.z + p.sz > z0;
}

export class FixedPortals implements StructureSource {
  private readonly portals = new Map<string, FixedPortal>();

  constructor(seed: number, main: ChunkGen, village: Horizontal = dimCenter(Dim.Main)) {
    const random = mulberry32(seed ^ 0x3271c0de);
    const center = dimCenter(Dim.Main);
    const candidates: Candidate[] = [];
    for (let gz = -280; gz <= 280; gz += 8) {
      for (let gx = -280; gx <= 280; gx += 8) {
        const x = center.x + gx + Math.floor(random() * 8);
        const z = center.z + gz + Math.floor(random() * 8);
        if ((x >= -3 && x < 259 && z >= -3 && z < 259)
          || (x - center.x) ** 2 + (z - center.z) ** 2 > 282 ** 2) continue;
        candidates.push({ x, z, ...main.sample(x, z) });
      }
    }

    const chosen: Horizontal[] = [];
    for (const dim of [Dim.Sweet, Dim.Ice, Dim.Shadow, Dim.Fire, Dim.Sky] as const) {
      let best: Candidate | undefined;
      let bestScore = -Infinity;
      for (const p of candidates) {
        if (chosen.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 36 ** 2)) continue;
        const value = score(dim, p, village) + random() * 2;
        if (value <= bestScore) continue;
        best = p;
        bestScore = value;
      }
      if (!best) continue;
      chosen.push(best);
      this.add(main, best, dim);
    }
  }

  private add(main: ChunkGen, p: Horizontal, dim: PortalDim): void {
    let low = WORLD_HEIGHT;
    let high = SEA_LEVEL + 1;
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        const h = main.sample(p.x + dx, p.z + dz).h;
        low = Math.min(low, h);
        high = Math.max(high, h);
      }
    }
    const feet = Math.min(WORLD_HEIGHT - 9, high);
    const bottom = Math.max(0, Math.min(low - 1, feet - 2));
    const id = `portal:${dim}`;
    const placement: Placement = {
      id, kind: 'dimension_portal', label: `Portal a ${PORTAL[dim].name}`,
      x: p.x - 3, y: bottom, z: p.z - 3, sx: 7, sy: feet + 8 - bottom, sz: 7,
      chests: [], spawns: [],
    };
    const frame: PortalFrame = { x: p.x - 1, y: feet - 1, z: p.z, axis: 'x' };
    this.portals.set(id, { placement, frame, dim });
  }

  places(): DimensionPlace[] {
    return [...this.portals.values()].map(({ placement, frame }) => {
      const p = portalCenter(frame);
      return { id: placement.id, kind: placement.kind, label: placement.label, ...p, y: frame.y + 1 };
    });
  }

  placementsNear(cx: number, cz: number): Placement[] {
    return this.placementsIn(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK);
  }

  placementsIn(x0: number, z0: number, x1: number, z1: number): Placement[] {
    const result: Placement[] = [];
    for (const { placement } of this.portals.values()) {
      if (intersects(placement, x0, z0, x1, z1)) result.push(placement);
    }
    return result;
  }

  stamp(p: Placement, cx: number, cz: number, out: Uint8Array): void {
    const portal = this.portals.get(p.id);
    if (!portal) return;
    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;
    const x1 = x0 + CHUNK;
    const z1 = z0 + CHUNK;
    const put: BlockWriter = (x, y, z, block) => {
      if (x >= x0 && x < x1 && z >= z0 && z < z1) out[chunkIndex(x - x0, y, z - z0)] = block;
    };

    for (let z = Math.max(z0, p.z); z < Math.min(z1, p.z + p.sz); z++) {
      for (let x = Math.max(x0, p.x); x < Math.min(x1, p.x + p.sx); x++) {
        for (let y = p.y; y < p.y + p.sy; y++) {
          put(x, y, z, y <= portal.frame.y ? PEDESTAL[portal.dim] : Block.Air);
        }
      }
    }
    stampPortal(portal.frame, portal.dim, put);
  }
}

export class WorldDimensions {
  readonly fixed: FixedPortals;

  private readonly others: Record<PortalDim, FireGen | IceGen | SkyGen | SweetGen | ShadowGen>;
  private readonly main: ChunkGen;

  constructor(seed: number, baseline: ChunkGen, village?: Horizontal) {
    this.fixed = new FixedPortals(seed, baseline, village);
    this.main = {
      sample: (x, z) => baseline.sample(x, z),
      generateChunk: (cx, cz, out) => {
        baseline.generateChunk(cx, cz, out);
        for (const p of this.fixed.placementsNear(cx, cz)) this.fixed.stamp(p, cx, cz, out);
      },
    };
    this.others = {
      [Dim.Fire]: new FireGen(seed),
      [Dim.Ice]: new IceGen(seed),
      [Dim.Sky]: new SkyGen(seed),
      [Dim.Sweet]: new SweetGen(seed),
      [Dim.Shadow]: new ShadowGen(seed),
    };
  }

  gens(dim: Dim): ChunkGen {
    if (isRegionDim(dim)) return regionProxy(dim);
    return dim === Dim.Main ? this.main : this.others[dim as PortalDim];
  }

  places(dim: Dim): DimensionPlace[] {
    if (isRegionDim(dim)) return [];
    return dim === Dim.Main ? this.fixed.places() : this.others[dim as PortalDim].places();
  }

  arrival(dim: PortalDim): Point {
    return this.others[dim].places()[0];
  }

  bossSpawns(): BossPoint[] {
    const result: BossPoint[] = [];
    for (const dim of PORTAL_DIMS) {
      for (const p of this.places(dim)) {
        if (p.kind !== 'boss') continue;
        result.push({ ...p, x: Math.floor(p.x), z: Math.floor(p.z), kind: 'boss' });
      }
    }
    return result;
  }

  withBossSpawns<T>(source: T): T {
    const extra = this.bossSpawns();
    if (Array.isArray(source)) return [...source, ...extra] as T;
    if (typeof source !== 'function') return source;
    return function (this: unknown, ...args: unknown[]): unknown {
      const points: unknown = Reflect.apply(source, this, args);
      return Array.isArray(points) ? [...points, ...extra] : points;
    } as unknown as T;
  }
}
