import { debugHook } from '../../game/debugHook';
import type { MiniApi } from '../Minis';
import {
  ADVENTURES, bagText, isAdventure, jumpCourse, readProgress, writeProgress,
  type Adventure, type AdventureId, type Bag,
} from '../../quest/QuestChain';

// Aventuras encadenadas a pantalla completa: cinco salas (entrada, llave y puerta, saltos, guardián y portal).
// El portal lleva a la siguiente aventura de la cadena y «Volver al mundo» entrega la bolsa de premios.

const NAMES: Record<string, string> = {
  key_fire: '🔥 Llave de Fuego', key_ice: '🧊 Llave de Hielo', key_sky: '☁️ Llave del Cielo',
  key_sweet: '🍬 Llave Dulce', key_shadow: '🌑 Llave Sombría', sword: '🗡️ Espada',
};

const STYLE = `
.apolis-aventura{position:fixed;inset:0;z-index:10020;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:6px;
  box-sizing:border-box;padding:max(6px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(6px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left));
  color:#fff;font:700 16px system-ui,sans-serif;user-select:none;touch-action:manipulation;overflow:hidden}
.apolis-aventura button{box-sizing:border-box;min-width:56px;min-height:56px;padding:4px 14px;border:2px solid #fff;border-radius:14px;
  background:#253a63;color:#fff;font:800 17px system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
.apolis-aventura button:disabled{opacity:.45}
.apolis-aventura button.av-go{background:#2f8a4f}
.apolis-aventura button.av-gold{background:#ffd76a;color:#3a2a10;border-color:#fff3c4}
.apolis-aventura .av-top{display:flex;align-items:center;gap:8px;min-width:0}
.apolis-aventura .av-title{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:18px}
.apolis-aventura .av-map{display:flex;gap:4px;flex:none}
.apolis-aventura .av-map span{display:grid;place-items:center;width:30px;height:30px;border-radius:7px;border:2px solid #ffffff88;background:#ffffff22;font-size:15px}
.apolis-aventura .av-map span[data-here="true"]{background:#ffd76a;color:#3a2a10;border-color:#fff}
.apolis-aventura .av-map span[data-done="true"]{background:#3d8a5d}
.apolis-aventura .av-bag{flex:none;max-width:34vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:4px 8px;border-radius:10px;background:#0006;font-size:14px}
.apolis-aventura .av-scene{position:relative;display:grid;grid-template-rows:auto minmax(0,1fr) auto;justify-items:center;align-items:center;
  border-radius:16px;background:#0003;border:2px solid #ffffff44;padding:6px;min-height:0;overflow:hidden}
.apolis-aventura .av-room{font-size:20px;font-weight:900}
.apolis-aventura .av-art{display:flex;align-items:flex-end;justify-content:center;gap:18px;font-size:clamp(34px,13vmin,64px);line-height:1;min-height:0}
.apolis-aventura .av-guard{width:clamp(40px,12vmin,64px);height:clamp(58px,17vmin,92px);border-radius:12px 12px 6px 6px;border:3px solid #0005;position:relative}
.apolis-aventura .av-guard::before,.apolis-aventura .av-guard::after{content:'';position:absolute;top:22%;width:16%;height:12%;background:#fff;border-radius:3px}
.apolis-aventura .av-guard::before{left:22%}.apolis-aventura .av-guard::after{right:22%}
.apolis-aventura .av-text{text-align:center;font-size:17px;padding:4px 10px;border-radius:10px;background:#0005;max-width:94%}
.apolis-aventura .av-bottom{display:flex;align-items:center;justify-content:space-between;gap:8px}
.apolis-aventura .av-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;flex:1 1 auto}
.apolis-aventura [hidden]{display:none !important}
`;

interface Run {
  adv: Adventure;
  room: number;
  coinsTaken: boolean;
  potion: boolean;
  key: boolean;
  doorOpen: boolean;
  jumped: boolean;
  beaten: boolean;
  prizeTaken: boolean;
  losses: number;
}

function newRun(adv: Adventure): Run {
  return { adv, room: 0, coinsTaken: false, potion: false, key: false, doorOpen: false, jumped: false, beaten: false, prizeTaken: false, losses: 0 };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

export async function play(api: MiniApi, arg?: string): Promise<void> {
  const progress = readProgress(api.stats);
  // Desde el libro se sigue la cadena: la siguiente a la última ganada.
  const startId: AdventureId = isAdventure(arg) ? arg
    : progress.last ? (progress.done.includes(progress.last) ? ADVENTURES[progress.last].next : progress.last) : 'castillo';
  const bag: Bag = { coins: 0, items: {} };
  let run = newRun(ADVENTURES[startId]);
  let busy = false;
  let wonAny = false;

  const root = el('div', 'apolis-aventura');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Aventuras encadenadas');
  const style = el('style');
  style.textContent = STYLE;
  const top = el('header', 'av-top');
  const title = el('div', 'av-title');
  const map = el('div', 'av-map');
  const squares = [0, 1, 2, 3, 4].map(() => map.appendChild(el('span')));
  const bagEl = el('div', 'av-bag');
  const exit = el('button', 'av-exit', '✖ Salir');
  exit.setAttribute('aria-label', 'Salir de la aventura');
  top.append(title, map, bagEl, exit);
  const scene = el('section', 'av-scene');
  const roomName = el('div', 'av-room');
  const art = el('div', 'av-art');
  const text = el('div', 'av-text');
  text.setAttribute('role', 'status');
  scene.append(roomName, art, text);
  const bottom = el('footer', 'av-bottom');
  const back = el('button', 'av-back', '◀');
  back.setAttribute('aria-label', 'Sala anterior');
  const actions = el('div', 'av-actions');
  const forward = el('button', 'av-next', '▶');
  forward.setAttribute('aria-label', 'Sala siguiente');
  bottom.append(back, actions, forward);
  root.append(style, top, scene, bottom);
  // Que los toques no lleguen al mundo de debajo.
  for (const type of ['pointerdown', 'pointerup', 'click', 'touchstart'] as const) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }

  const say = (t: string): void => { text.textContent = t; };

  const canLeave = (): string | null => {
    if (run.room === 1 && !run.doorOpen) return run.key ? 'Abre la puerta con la llave' : 'La puerta está cerrada. Busca la llave en el cofre';
    if (run.room === 2 && !run.jumped) return 'Cruza los saltos para abrir el paso';
    if (run.room === 3 && !run.beaten) return `${run.adv.guardian.name} no te deja pasar. ¡Lucha!`;
    if (run.room === 4) return null;
    return null;
  };

  function button(label: string, fn: () => void | Promise<void>, cls = '', aria = label): HTMLButtonElement {
    const b = el('button', cls, label);
    b.setAttribute('aria-label', aria);
    b.addEventListener('click', () => {
      if (busy) return;
      void fn();
    });
    return b;
  }

  function figure(icon: string): HTMLElement {
    return el('span', '', icon);
  }

  function render(): void {
    const { adv, room } = run;
    root.style.background = `linear-gradient(${adv.colors[0]}, ${adv.colors[1]})`;
    title.textContent = `${adv.emoji} ${adv.title}`;
    squares.forEach((sq, i) => {
      sq.dataset.here = String(i === room);
      sq.dataset.done = String(i < room);
      sq.textContent = i === 3 ? '★' : i === 4 ? '🌀' : String(i + 1);
    });
    const bt = bagText(bag, NAMES);
    bagEl.textContent = bt ? `🎒 ${bt}` : '🎒';
    roomName.textContent = adv.rooms[room];
    art.replaceChildren();
    actions.replaceChildren();
    back.disabled = room === 0;
    const blocked = canLeave();
    forward.hidden = room === 4;
    forward.className = blocked ? 'av-next' : 'av-next av-go';
    forward.setAttribute('aria-label', blocked ? 'Sala siguiente (cerrada)' : 'Sala siguiente');
    if (room === 0) {
      art.append(figure('🚪'), ...(run.coinsTaken ? [] : [figure('🪙')]), ...(run.potion ? [] : [figure('🧪')]));
      if (!run.coinsTaken) actions.append(button('🪙 Coger monedas', () => {
        run.coinsTaken = true;
        bag.coins += 5;
        api.sound('coin');
        say('¡5 monedas a la bolsa!');
        render();
      }, 'av-gold'));
      if (!run.potion) actions.append(button('🧪 Coger poción', () => {
        run.potion = true;
        api.sound('coin');
        say('Poción de corazón: tendrás más vida contra el guardián');
        render();
      }, 'av-gold'));
    } else if (room === 1) {
      art.append(figure(run.key || run.doorOpen ? '📭' : '🧰'), figure(run.doorOpen ? '🚪' : '🔒'));
      if (!run.key && !run.doorOpen) actions.append(button('🧰 Abrir cofre', () => {
        run.key = true;
        api.sound('coin');
        say('¡Una llave! 🔑 Ahora abre la puerta');
        render();
      }, 'av-gold'));
      if (run.key && !run.doorOpen) actions.append(button('🔑 Abrir la puerta', () => {
        run.key = false;
        run.doorOpen = true;
        api.sound('place');
        say('¡Puerta abierta! Sigue adelante ▶');
        render();
      }, 'av-go'));
    } else if (room === 2) {
      art.append(figure('🧗'), figure(run.jumped ? '✅' : '🏁'));
      if (!run.jumped) actions.append(button('🏃 Cruzar saltando', jumpRoom, 'av-go'));
    } else if (room === 3) {
      const guard = el('div', 'av-guard');
      guard.style.background = adv.guardian.color;
      art.append(figure(run.beaten ? '🏆' : '🧒'), guard);
      if (run.beaten) guard.style.opacity = '0.6';
      if (!run.beaten) actions.append(button(`⚔️ Luchar contra ${adv.guardian.name}`, fightRoom, 'av-go', 'Luchar contra el guardián'));
      else if (!run.prizeTaken) actions.append(button('🎁 Coger el premio', takePrize, 'av-gold'));
    } else {
      const next = ADVENTURES[adv.next];
      art.append(figure('🌀'), figure(next.emoji));
      actions.append(
        button(`🌀 Ir a ${next.title}`, crossPortal, 'av-go', 'Cruzar el portal'),
        button('🏠 Volver al mundo', () => finish(), '', 'Volver al mundo'),
      );
    }
  }

  function enter(room: number): void {
    run.room = room;
    const r = run.room;
    say(r === 0 ? `${run.adv.title}. Coge lo que veas y sigue ▶`
      : r === 1 ? (run.doorOpen ? 'La puerta ya está abierta' : 'Hay un cofre y una puerta cerrada')
      : r === 2 ? (run.jumped ? 'Ya has cruzado los saltos' : 'Para pasar hay que cruzar saltando')
      : r === 3 ? (run.beaten ? '¡Ganaste al guardián!' : `${run.adv.guardian.name}: «${run.adv.guardian.hello}»`)
      : 'El portal brilla. ¿Sigues la aventura o vuelves al mundo?');
    render();
  }

  async function hidden<T>(fn: () => Promise<T>): Promise<T> {
    busy = true;
    root.style.display = 'none';
    try {
      return await fn();
    } finally {
      root.style.display = '';
      busy = false;
    }
  }

  async function jumpRoom(): Promise<void> {
    const res = await hidden(async () => {
      const { playPlatformer } = await import('../../chapters/Platformer');
      return playPlatformer(api.renderer, { level: 1, playerColor: api.playerColor, course: jumpCourse(run.adv) });
    });
    if (res.result === 'win') {
      run.jumped = true;
      bag.coins += res.coins;
      say(`¡Has cruzado! ${res.coins > 0 ? `${res.coins} monedas a la bolsa. ` : ''}Sigue ▶`);
    } else {
      say('¡Casi! Prueba a cruzar otra vez');
    }
    render();
  }

  async function fightRoom(): Promise<void> {
    const g = run.adv.guardian;
    const result = await hidden(async () => {
      const opts = {
        enemyName: g.name, enemyColor: g.color, enemyLevel: g.level, playerName: api.playerName(),
        playerColor: api.playerColor, dim: run.adv.dim, bonusHealth: run.potion ? 25 : 0,
      };
      if (g.style === 'energy') {
        const { EnergyFight } = await import('../../fight/EnergyFight');
        return new EnergyFight().start(opts);
      }
      const { FightMode } = await import('../../fight/FightMode');
      return new FightMode().start(opts);
    });
    if (result === 'win') {
      run.beaten = true;
      api.family('fightWin');
      say(`${g.name}: «${g.bye}». ¡Coge el premio!`);
    } else if (result === 'lose') {
      run.losses++;
      say('¡Casi! Respira y vuelve a intentarlo. Esquiva 💨 cuando ataque');
    } else {
      say('Cuando quieras, vuelve a luchar');
    }
    render();
  }

  function takePrize(): void {
    const adv = run.adv;
    run.prizeTaken = true;
    const first = !progress.done.includes(adv.id);
    // La primera vez, premio entero y llave u objeto. Repetir da la mitad de monedas.
    const coins = first ? adv.coins : Math.ceil(adv.coins / 2);
    bag.coins += coins;
    let line = `🪙 ${coins}`;
    if (first && adv.prize) {
      bag.items[adv.prize.item] = (bag.items[adv.prize.item] ?? 0) + 1;
      line += ` y ${adv.prize.emoji} ${adv.prize.name}`;
    }
    if (first) progress.done.push(adv.id);
    progress.wins++;
    progress.last = adv.id;
    writeProgress(api.stats, progress);
    api.saveStats();
    wonAny = true;
    api.sound('coin');
    say(`¡Premio! ${line}. El portal se ha abierto ▶`);
    // El anfitrión confirma él mismo su premio de equipo. Un invitado solo avisa al anfitrión (ver part.ts).
    if (api.net.active) api.net.send('aventura', api.net.host ? { ok: 1, name: api.playerName(), adv: adv.id, w: 'host' } : { name: api.playerName(), adv: adv.id });
    render();
  }

  function crossPortal(): void {
    run = newRun(ADVENTURES[run.adv.next]);
    progress.last = run.adv.id;
    writeProgress(api.stats, progress);
    api.saveStats();
    api.sound('place');
    enter(0);
  }

  back.addEventListener('click', () => {
    if (!busy && run.room > 0) enter(run.room - 1);
  });
  forward.addEventListener('click', () => {
    if (busy || run.room >= 4) return;
    const blocked = canLeave();
    if (blocked) say(blocked);
    else enter(run.room + 1);
  });

  let done: () => void = () => {};
  function finish(): void {
    // Lo que hay en la bolsa se lleva al mundo, también si se sale antes de acabar.
    api.coins(bag.coins);
    for (const [item, n] of Object.entries(bag.items)) api.give(item, n);
    const bt = bagText(bag, NAMES);
    api.say(bt ? `Te llevas de la aventura: ${bt}` : 'Vuelve cuando quieras a la aventura');
    if (wonAny) api.family('chapter');
    root.remove();
    debugHook('__apolisAventura', null);
    done();
  }
  exit.addEventListener('click', () => { if (!busy) finish(); });

  progress.last = run.adv.id;
  writeProgress(api.stats, progress);
  api.saveStats();
  document.body.append(root);
  debugHook('__apolisAventura', {
    state: () => ({
      adv: run.adv.id, room: run.room, key: run.key, doorOpen: run.doorOpen, jumped: run.jumped,
      beaten: run.beaten, prizeTaken: run.prizeTaken, losses: run.losses, bag: { coins: bag.coins, items: { ...bag.items } }, busy,
    }),
  });
  enter(0);
  await new Promise<void>((resolve) => { done = resolve; });
}
