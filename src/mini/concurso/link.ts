import type { Minis } from '../Minis';
import { showInvite } from '../common/invite';

// Parte del concurso que vive en el mundo (carga con el juego): escucha invitaciones de amigos
// y guarda las preguntas para abrir el concurso a la vez.

export interface SharedQuestion { c?: number; text?: string; options?: string[]; answer?: number; hint?: string }
export interface ConcursoInvite { gid: string; name: string; qs: SharedQuestion[] }

let pending: ConcursoInvite | null = null;
export const takeInvite = (): ConcursoInvite | null => { const p = pending; pending = null; return p; };

export function mountConcurso(minis: Minis): void {
  minis.api.net.on('concurso', (_from, d) => {
    if (d.t !== 'invite' || typeof d.gid !== 'string' || !Array.isArray(d.qs)) return;
    const inv: ConcursoInvite = { gid: d.gid, name: String(d.name ?? 'Tu amigo').slice(0, 16), qs: (d.qs as SharedQuestion[]).slice(0, 10) };
    showInvite(`🎤 ${inv.name} te invita al Concurso`, () => { pending = inv; minis.open('concurso', 'join'); }, 'concurso');
  });
}
