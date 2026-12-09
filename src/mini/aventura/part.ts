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

  // Con amigos: cuando uno gana a un guardián, los demás lo ven y ganan un premio de equipo.
  // Seguridad: el premio de equipo se da una vez por amigo y aventura cada 10 minutos (no por cada mensaje).
  const rewarded = new Map<string, number>();
  api.net.on('aventura', (from, d) => {
    const adv = isAdventure(d.adv) ? ADVENTURES[d.adv] : null;
    const name = typeof d.name === 'string' ? d.name.slice(0, 20) : 'Tu amigo';
    if (!adv) return;
    const key = `${from}:${String(d.adv)}`;
    const now = performance.now();
    if (now - (rewarded.get(key) ?? -Infinity) < 10 * 60 * 1000) return;
    if (rewarded.size > 100) rewarded.clear();
    rewarded.set(key, now);
    api.coins(3);
    api.say(`${name} ha superado ${adv.title}. ¡3 monedas para el equipo!`);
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
