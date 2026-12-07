import { Block } from '../world/blocks';
import { Dim } from '../world/gen/ChunkGen';

export const PORTAL_DIMS = [Dim.Fire, Dim.Ice, Dim.Sky, Dim.Sweet, Dim.Shadow] as const;
export type PortalDim = typeof PORTAL_DIMS[number];
export type PortalAxis = 'x' | 'z';
export type BlockWriter = (x: number, y: number, z: number, block: Block) => void;

export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface PortalFrame extends Point {
  axis: PortalAxis;
}

export interface DimensionPlace extends Point {
  id: string;
  kind: string;
  label: string;
}

export const PORTAL = {
  [Dim.Fire]: { block: Block.PortalFire, token: Block.Magma, key: 'key_fire', name: 'Mundo de Fuego', short: 'Fuego' },
  [Dim.Ice]: { block: Block.PortalIce, token: Block.PackedIce, key: 'key_ice', name: 'Mundo de Hielo', short: 'Hielo' },
  [Dim.Sky]: { block: Block.PortalSky, token: Block.Cloud, key: 'key_sky', name: 'Islas del Cielo', short: 'Cielo' },
  [Dim.Sweet]: { block: Block.PortalSweet, token: Block.CandyCane, key: 'key_sweet', name: 'Mundo Dulce', short: 'Dulce' },
  [Dim.Shadow]: { block: Block.PortalShadow, token: Block.Pumpkin, key: 'key_shadow', name: 'Mundo Sombrío', short: 'Sombrío' },
} as const;

export function dimName(dim: Dim): string {
  if (dim === Dim.Home) return 'Mi barrio';
  if (dim === Dim.Park) return 'El parque';
  return dim === Dim.Main ? 'Mundo principal' : PORTAL[dim].name;
}

export function portalDim(block: Block): PortalDim | undefined {
  switch (block) {
    case Block.PortalFire: return Dim.Fire;
    case Block.PortalIce: return Dim.Ice;
    case Block.PortalSky: return Dim.Sky;
    case Block.PortalSweet: return Dim.Sweet;
    case Block.PortalShadow: return Dim.Shadow;
    default: return undefined;
  }
}

export function forPortal(frame: PortalFrame, rim: boolean, visit: (x: number, y: number, z: number) => void): void {
  for (let v = 0; v < 5; v++) {
    for (let u = 0; u < 4; u++) {
      if ((v === 0 || v === 4 || u === 0 || u === 3) !== rim) continue;
      visit(frame.x + (frame.axis === 'x' ? u : 0), frame.y + v, frame.z + (frame.axis === 'z' ? u : 0));
    }
  }
}

export function stampPortal(frame: PortalFrame, dim: PortalDim, put: BlockWriter): void {
  forPortal(frame, true, (x, y, z) => put(x, y, z, Block.PortalFrame));
  forPortal(frame, false, (x, y, z) => put(x, y, z, PORTAL[dim].block));
}

export function portalCenter(frame: PortalFrame): Point {
  return {
    x: frame.x + (frame.axis === 'x' ? 2 : 0.5),
    y: frame.y + 2.5,
    z: frame.z + (frame.axis === 'z' ? 2 : 0.5),
  };
}
