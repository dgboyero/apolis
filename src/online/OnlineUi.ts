import { firebaseConfig } from './firebaseConfig';
import type { Online, OnlineHooks, OnlineState } from './Online';
import type { Lobby } from '../net/Lobby';
import { TEXT_PRIVATE } from '../net/Net';

// Botones online del inicio: «Entrar con Google», «Salir» y «Amigos».
// Firebase se carga aparte (import dinámico) y solo si hay configuración. Sin ella no aparece nada.

export type OnlineMainHooks = Omit<OnlineHooks, 'onState' | 'askConflict'>;

export interface OnlineHandle {
  // Promesa con el servicio cuando ya está cargado (null si no hay configuración o no carga).
  ready: Promise<Online | null>;
}

const css = `
.online-row { display: flex; gap: 8px; }
.online-row button { flex: 1; }
.lobby button.online-google { background: #fff; color: #172234; border: 2px solid #718094; }
.online-note { margin: 2px 0 0; font-size: 14px; color: #415066; min-height: 1em; }
.online-modal { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center;
  background: rgba(0,0,0,.6); padding: 12px; overflow: auto; }
.online-card { background: #fff; color: #172234; border-radius: 18px; padding: 16px 20px; width: min(100%, 520px); max-height: 100%; overflow: auto; box-sizing: border-box; }
.online-card h2 { margin: 0 0 8px; font-size: 1.3rem; }
.online-card p { margin: 6px 0; }
.online-card button, .online-card input { box-sizing: border-box; min-height: 56px; border-radius: 12px; font: inherit; font-weight: 700; padding: 0 14px; }
.online-card button { border: 0; background: #205b40; color: #fff; }
.online-card button.gray { background: #556070; }
.online-card input { border: 2px solid #718094; width: 9em; text-transform: uppercase; letter-spacing: .1em; }
.online-card .code { font-size: 2rem; letter-spacing: .15em; font-weight: 800; }
.online-card .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 6px 0; }
.online-card .friend { display: flex; gap: 8px; align-items: center; justify-content: space-between; padding: 4px 0; border-top: 1px solid #d9e2ec; }
.online-card .actions { display: flex; gap: 12px; justify-content: center; margin-top: 12px; flex-wrap: wrap; }
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: Array<Node | string>): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

function modal(): { root: HTMLDivElement; card: HTMLDivElement; close: () => void } {
  const root = el('div', { className: 'online-modal' });
  const card = el('div', { className: 'online-card' });
  root.append(card);
  document.body.append(root);
  // Que el toque no llegue al juego de debajo.
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'keydown']) root.addEventListener(type, (e) => e.stopPropagation());
  return { root, card, close: () => root.remove() };
}

// Tras el primer dibujo de la página y un respiro: así el arranque no espera a Firebase.
function afterStart(): Promise<void> {
  return new Promise((resolve) => {
    const go = () => window.setTimeout(resolve, 150);
    if (document.readyState === 'complete') go();
    else addEventListener('load', go, { once: true });
  });
}

export function mountOnline(startEl: HTMLElement, lobby: Lobby, slot: string, hooks: OnlineMainHooks): OnlineHandle {
  if (!firebaseConfig) return { ready: Promise.resolve(null) };
  const config = firebaseConfig;
  document.head.append(el('style', { textContent: css }));
  const actions = startEl.querySelector('.lobby-actions') ?? startEl;
  const row = el('div', { className: 'online-row' });
  const google = el('button', { type: 'button', className: 'online-google', textContent: '🔑 Entrar con Google' });
  google.dataset.google = '';
  const friendsBtn = el('button', { type: 'button', textContent: '👫 Amigos', hidden: true });
  friendsBtn.dataset.friends = '';
  const out = el('button', { type: 'button', className: 'gray', textContent: 'Salir', hidden: true });
  out.dataset.signout = '';
  out.style.background = '#556070';
  out.style.flex = '0 0 auto';
  out.style.width = 'auto';
  const note = el('p', { className: 'online-note' });
  note.dataset.onlineNote = '';
  row.append(google, friendsBtn, out);
  actions.append(row, note);

  let state: OnlineState = { phase: 'out', familyCode: null, friends: [], note: '' };
  let friendsView: (() => void) | null = null;
  let online: Online | null = null;

  const render = () => {
    const inside = state.phase === 'in';
    google.hidden = state.phase !== 'out';
    friendsBtn.hidden = !inside;
    out.hidden = state.phase === 'out';
    const playing = state.friends.filter((f) => f.room).length;
    friendsBtn.textContent = playing ? `👫 Amigos (${playing} jugando)` : '👫 Amigos';
    note.textContent = state.phase === 'private' ? TEXT_PRIVATE
      : state.phase === 'checking' ? 'Entrando…'
        : state.phase === 'error' ? 'Sin conexión. Juega igual, se guarda en el móvil'
          : inside ? state.note : '';
    friendsView?.();
  };

  const askConflict = () => new Promise<'cloud' | 'local'>((resolve) => {
    const m = modal();
    m.root.dataset.conflict = '';
    const cloud = el('button', { type: 'button', textContent: '☁️ Seguir la de la nube' });
    cloud.dataset.cloud = '';
    const local = el('button', { type: 'button', textContent: '📱 Seguir la de este móvil' });
    local.dataset.local = '';
    local.style.background = '#556070';
    m.card.append(
      el('h2', { textContent: 'Tienes dos partidas' }),
      el('p', { textContent: 'En la nube hay una partida más nueva que la de este móvil. ¿Con cuál sigues?' }),
      el('div', { className: 'actions' }, cloud, local),
    );
    cloud.addEventListener('click', () => { m.close(); resolve('cloud'); });
    local.addEventListener('click', () => { m.close(); resolve('local'); });
  });

  // Firebase pesa (unos 230 KB comprimidos): se baja y se prepara cuando la pantalla de inicio ya responde.
  const ready: Promise<Online | null> = afterStart().then(() => import('./Online')).then(({ Online }) => {
    online = new Online(config, slot, {
      ...hooks,
      askConflict,
      onState: (s) => { state = s; render(); },
    });
    return online;
  }).catch((error) => {
    console.warn('Online', error);
    row.hidden = true;
    return null;
  });

  google.addEventListener('click', () => {
    if (!online) {
      note.textContent = 'Un momento…';
      return;
    }
    // Sin await antes: el navegador solo deja abrir la ventana de Google justo al pulsar.
    online.signIn().catch((error: { code?: string }) => {
      const code = error?.code ?? '';
      note.textContent = /popup-closed|cancelled/.test(code) ? '' : /popup-blocked/.test(code)
        ? 'El móvil ha bloqueado la ventana. Prueba otra vez' : 'No se pudo entrar. Prueba otra vez';
    });
  });
  out.addEventListener('click', () => void online?.signOut());

  friendsBtn.addEventListener('click', () => {
    if (!online) return;
    const svc = online;
    const m = modal();
    m.root.dataset.friendsModal = '';
    const input = el('input', { type: 'text', maxLength: 6, placeholder: 'ABCDEF', autocomplete: 'off', spellcheck: false });
    input.id = 'friend-code';
    const add = el('button', { type: 'button', textContent: 'Añadir' });
    add.dataset.addFriend = '';
    const msg = el('p', { textContent: '' });
    msg.setAttribute('role', 'status');
    const list = el('div');
    const close = el('button', { type: 'button', className: 'gray', textContent: 'Cerrar' });
    m.card.append(
      el('h2', { textContent: '👫 Amigos' }),
      el('p', { textContent: 'Tu código de familia (díselo a tu amigo):' }),
      el('div', { className: 'code', textContent: state.familyCode ?? '……' }),
      el('p', { textContent: 'Escribe el código de tu amigo:' }),
      el('div', { className: 'row' }, input, add),
      msg, list,
      el('div', { className: 'actions' }, close),
    );
    const codeEl = m.card.querySelector('.code')!;
    const draw = () => {
      codeEl.textContent = state.familyCode ?? '……';
      list.replaceChildren();
      if (!state.friends.length) list.append(el('p', { textContent: 'Todavía no tienes amigos añadidos.' }));
      for (const f of state.friends) {
        const status = f.room ? '🟢 jugando' : f.online ? '🟡 conectado' : '⚪ no está';
        const line = el('div', { className: 'friend' }, el('span', { textContent: `${f.nick} ${status}` }));
        if (f.room) {
          const join = el('button', { type: 'button', textContent: 'Unirme a su partida' });
          join.dataset.joinFriend = f.uid;
          join.addEventListener('click', () => {
            m.close();
            friendsView = null;
            lobby.joinWithCode(f.room!);
          });
          line.append(join);
        }
        list.append(line);
      }
    };
    friendsView = draw;
    draw();
    input.addEventListener('input', () => { input.value = input.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6); });
    add.addEventListener('click', () => {
      add.disabled = true;
      void svc.addFriend(input.value).then((text) => { msg.textContent = text; }).finally(() => { add.disabled = false; });
    });
    close.addEventListener('click', () => { m.close(); friendsView = null; });
  });

  lobby.onRoom = (code) => void online?.setRoom(code).catch(() => {});
  return { ready };
}
