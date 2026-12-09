import { addContextButton } from '../../ui/ContextActions';
import { dimAt } from '../../world/gen/ChunkGen';
import type { Placement } from '../../world/gen/ChunkGen';
import type { Minis } from '../Minis';
import { ADVENTURES, adventureForDim, adventureForStructure, isAdventure, type AdventureId } from '../../quest/QuestChain';

// Botón grande «Entrar en la aventura» al entrar en un castillo, pirámide, templo, barco, castillo de hielo
// o mazmorra del mundo, y al llegar a una dimensión. Escucha los eventos de window que emite main
// ('apolis-structure' y 'apolis-dimension').

type Target =
  | { adv: AdventureId; kind: 'structure'; box: Placement }
  | { adv: AdventureId; kind: 'dim'; dim: number; x: number; z: number };

const NEAR_STRUCTURE = 4; // bloques fuera de la caja en los que el botón sigue
const NEAR_ARRIVAL = 28; // bloques desde la llegada a la dimensión

export function mountAventura(minis: Minis): void {
  const api = minis.api;
  const btn = document.createElement('button');
  btn.id = 'btn-aventura';
  btn.type = 'button';
  btn.textContent = '🗝️ Entrar en la aventura';
  btn.hidden = true;
  Object.assign(btn.style, {
    minHeight: '56px', padding: '0 18px', borderRadius: '16px', border: '3px solid #fff3c4',
    background: '#6b3fa0', color: '#fff', font: '800 18px system-ui, sans-serif', touchAction: 'manipulation',
  });
  addContextButton(api.ctx.hud, btn);
  let target: Target | null = null;
  let timer = 0;

  const open = (): void => {
    if (!target || btn.hidden) return;
    btn.hidden = true;
    minis.open('aventura', target.adv);
  };
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    open();
  });
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.detail === 0) open();
  });

  addEventListener('apolis-structure', (e) => {
    const placement = (e as CustomEvent<{ placement?: Placement }>).detail?.placement;
    const adv = placement ? adventureForStructure(placement.kind) : null;
    if (placement && adv) target = { adv, kind: 'structure', box: placement };
  });
  addEventListener('apolis-dimension', (e) => {
    const dim = (e as CustomEvent<{ dim?: number }>).detail?.dim;
    const adv = typeof dim === 'number' ? adventureForDim(dim) : null;
    const p = api.ctx.player.pos;
    if (adv && typeof dim === 'number') target = { adv, kind: 'dim', dim, x: p.x, z: p.z };
  });

  // Con amigos: cuando uno gana a un guardián, los demás ganan un premio de equipo.
  // Seguridad: el premio lo decide el anfitrión. Un invitado solo avisa al anfitrión, que lo acepta una vez por
  // aventura cada 10 minutos y lo confirma a todos (ok). Los invitados solo dan monedas con la confirmación
  // que manda el anfitrión, nunca con el aviso de otro invitado.
  const rewarded = new Map<string, number>();
  const team = (name: string, title: string) => {
    api.coins(3);
    api.say(`${name} ha superado ${title}. ¡3 monedas para el equipo!`);
  };
  api.net.on('aventura', (from, d) => {
    const adv = isAdventure(d.adv) ? ADVENTURES[d.adv] : null;
    if (!adv) return;
    if (api.net.host) {
      // Anfitrión: aviso de un invitado (las confirmaciones solo las manda él).
      if (d.ok) return;
      const now = performance.now();
      const key = String(d.adv);
      if (now - (rewarded.get(key) ?? -Infinity) < 10 * 60 * 1000) return;
      rewarded.set(key, now);
      const name = api.net.peers().find((p) => p.id === from)?.name ?? 'Tu amigo';
      api.net.send('aventura', { ok: 1, adv: adv.id, name, w: from });
      team(name, adv.title);
      return;
    }
    if (d.ok !== 1 || !api.net.fromHost(from) || d.w === api.net.selfId()) return;
    team(typeof d.name === 'string' ? d.name.slice(0, 20) : 'Tu amigo', adv.title);
  });

  minis.addPart({
    update(dt, enabled) {
      if ((timer -= dt) > 0) return;
      timer = 0.25;
      const p = api.ctx.player.pos;
      let near = false;
      if (target?.kind === 'structure') {
        const b = target.box;
        near = dimAt(p.x) === 0 && p.x >= b.x - NEAR_STRUCTURE && p.x < b.x + b.sx + NEAR_STRUCTURE
          && p.z >= b.z - NEAR_STRUCTURE && p.z < b.z + b.sz + NEAR_STRUCTURE
          && p.y >= b.y - 6 && p.y < b.y + b.sy + 6;
      } else if (target?.kind === 'dim') {
        near = dimAt(p.x) === target.dim && Math.hypot(p.x - target.x, p.z - target.z) < NEAR_ARRIVAL;
      }
      if (!near) target = null;
      btn.hidden = !(near && enabled);
    },
  });
}
