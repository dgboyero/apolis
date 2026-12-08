// Id propio de este móvil en los minijuegos con amigos (el id de la sala no lo conoce el invitado)
// y aviso de invitación en el mundo con botones grandes.

export const PID = Math.random().toString(36).slice(2, 8);

let styled = false;
function style(): void {
  if (styled) return;
  styled = true;
  const el = document.createElement('style');
  el.textContent = `
.mini2-invite { position: fixed; z-index: 35; top: calc(env(safe-area-inset-top) + 58px); left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; gap: 10px; padding: 8px 10px 8px 16px; border-radius: 16px; background: #f7f1e3; color: #1d2733;
  border: 3px solid #2e6b52; font: 700 17px system-ui, sans-serif; pointer-events: auto; box-shadow: 0 4px 14px rgba(0,0,0,.35); max-width: 94vw; }
.mini2-invite button { min-width: 52px; min-height: 52px; padding: 4px 14px; border-radius: 14px; border: 2px solid #fff; background: #2e6b52; color: #fff; font: 800 17px system-ui, sans-serif; }
.mini2-invite button.alt { background: #7f8c8d; }`;
  document.head.appendChild(el);
}

// Muestra la invitación (una a la vez). Se cierra sola a los 40 s.
let current: HTMLElement | null = null;
export function showInvite(text: string, accept: () => void, key = 'invite'): void {
  style();
  current?.remove();
  const box = document.createElement('div');
  box.className = 'mini2-invite';
  box.dataset.invite = key;
  const span = document.createElement('span');
  span.textContent = text;
  const yes = document.createElement('button');
  yes.type = 'button';
  yes.textContent = '¡Jugar!';
  yes.dataset.inviteYes = key;
  const no = document.createElement('button');
  no.type = 'button';
  no.className = 'alt';
  no.textContent = 'No';
  const close = () => { box.remove(); if (current === box) current = null; };
  yes.addEventListener('click', () => { close(); accept(); });
  no.addEventListener('click', close);
  box.append(span, yes, no);
  document.body.appendChild(box);
  current = box;
  setTimeout(close, 40000);
}

export function hideInvite(key: string): void {
  if (current?.dataset.invite === key) { current.remove(); current = null; }
}
