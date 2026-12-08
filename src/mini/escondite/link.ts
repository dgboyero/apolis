import type { Minis } from '../Minis';
import { hideInvite, showInvite } from '../common/invite';

// Parte del escondite que vive en el mundo (pequeña, carga con el juego): escucha la invitación de un amigo
// y da cada frame al juego cuando está cargado. El juego en sí (Escondite.ts) se carga al jugar.

export interface HideGame { frame(dt: number, enabled: boolean): void; readonly running: boolean }
export interface HideInvite { gid: string; lead: string; name: string }

let game: HideGame | null = null;
let pending: HideInvite | null = null;
export const setGame = (g: HideGame | null): void => { game = g; };
export const currentGame = (): HideGame | null => game;
export const takeInvite = (): HideInvite | null => { const p = pending; pending = null; return p; };

export function mountEscondite(minis: Minis): void {
  minis.api.net.on('escondite', (_from, d) => {
    if (d.t === 'invite' && typeof d.gid === 'string' && typeof d.lead === 'string') {
      if (game?.running) return;
      const inv: HideInvite = { gid: d.gid, lead: d.lead, name: String(d.name ?? 'Tu amigo').slice(0, 16) };
      showInvite(`🙈 ${inv.name} juega al escondite`, () => { pending = inv; minis.open('escondite', 'join'); }, 'escondite');
    } else if (d.t === 'cancel') hideInvite('escondite');
  });
  minis.addPart({ update: (dt, enabled) => game?.frame(dt, enabled) });
}
