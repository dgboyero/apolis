// Usabilidad para niños (v0.8): menos botones a la vez, iconos con nombre, botón «?» que explica
// la pantalla actual y un botón «⋯ Más» con lo secundario (sonido, mundo nuevo, curso de mates).
// No toca los módulos de otros: mueve sus botones de sitio y añade estilos.

import { autoFullscreen, enterFullscreen, setAutoFullscreen } from './Fullscreen';

export interface KidUiHooks {
  academy: () => void;
  chooseGrade: () => void;
  isGuest: () => boolean;
  // Ajustes (src/familia/): nombre, color, sonido, cámara, calidad, mundo de la familia y cuenta.
  settings?: () => void;
  // Modo pacífico y dificultad sin salir del juego (src/game/SharedRules.ts). En partida compartida, para todos.
  rules?: {
    get: () => 'peaceful' | 'easy' | 'normal' | 'hard';
    set: (d: 'peaceful' | 'easy' | 'normal' | 'hard') => void;
    shared: () => boolean;
  };
  // Guarda la partida y vuelve a la pantalla de inicio.
  exitToMenu?: () => void;
}

export function mountKidUi(hooks: KidUiHooks): void {
  injectStyles();
  const hud = document.getElementById('hud')!;
  const bar = document.createElement('div');
  bar.id = 'kid-bar';
  const more = barButton('⋯', 'Más');
  const help = barButton('?', 'Ayuda');
  help.classList.add('kid-help');
  bar.append(more, help);
  hud.appendChild(bar);

  // Menú «Más»: lo que se usa poco y lo que puede borrar cosas.
  const menu = document.createElement('dialog');
  menu.className = 'kid-dialog';
  stopEvents(menu);
  document.body.appendChild(menu);
  const openMore = () => {
    menu.replaceChildren();
    const head = document.createElement('div');
    head.className = 'kid-head';
    head.innerHTML = '<b>Más opciones</b>';
    head.appendChild(closeButton(() => menu.close()));
    const list = document.createElement('div');
    list.className = 'kid-list';
    const audioBtn = document.querySelector<HTMLButtonElement>('#audio-holder button');
    const row = (icon: string, label: string, fn: () => void, cls = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = cls;
      b.innerHTML = `<span>${icon}</span> ${label}`;
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      list.appendChild(b);
      return b;
    };
    // Lo primero, a la vista sin desplazar en el móvil en horizontal.
    if (hooks.exitToMenu) {
      const exit = row('🏠', 'Salir al menú principal', () => {
        exit.disabled = true;
        exit.innerHTML = '<span>💾</span> Guardando…';
        hooks.exitToMenu!();
      }, 'wide');
      exit.dataset.exitMenu = '';
    }
    if (audioBtn) {
      const on = !/🔇/.test(audioBtn.textContent ?? '');
      const b = row(on ? '🔊' : '🔇', on ? 'Sonido: sí' : 'Sonido: no', () => {
        audioBtn.click();
        const now = !/🔇/.test(audioBtn.textContent ?? '');
        b.innerHTML = `<span>${now ? '🔊' : '🔇'}</span> ${now ? 'Sonido: sí' : 'Sonido: no'}`;
      });
    }
    if (hooks.settings) row('⚙️', 'Ajustes', () => { menu.close(); hooks.settings!(); }).dataset.settingsOpen = '';
    if (hooks.rules) rulesRows(list, hooks.rules);
    row('🎓', 'Academia de mates', () => { menu.close(); hooks.academy(); });
    row('🎒', 'Cambiar mi curso', () => { menu.close(); hooks.chooseGrade(); });
    row('⛶', 'Pantalla completa', () => {
      menu.close();
      enterFullscreen();
    });
    const autoLabel = () => `<span>${autoFullscreen() ? '✅' : '⬜'}</span> Pantalla completa sola: ${autoFullscreen() ? 'sí' : 'no'}`;
    const auto = row('', '', () => {
      setAutoFullscreen(!autoFullscreen());
      auto.innerHTML = autoLabel();
    });
    auto.innerHTML = autoLabel();
    auto.dataset.fullscreenAuto = '';
    row('📜', 'Créditos', () => { menu.close(); showCredits(); });
    const nw = document.getElementById('new-world-btn');
    if (nw && !hooks.isGuest() && !nw.hasAttribute('hidden')) {
      // El botón original ya pide confirmación antes de borrar.
      row('🌍', 'Empezar un mundo nuevo', () => { menu.close(); nw.click(); }, 'danger');
    }
    menu.append(head, list);
    menu.showModal();
  };
  more.addEventListener('click', (e) => { e.stopPropagation(); openMore(); });

  // Ayuda de la pantalla actual.
  const helpDialog = document.createElement('dialog');
  helpDialog.className = 'kid-dialog';
  stopEvents(helpDialog);
  document.body.appendChild(helpDialog);
  const showHelp = () => {
    const { title, lines } = helpFor();
    helpDialog.replaceChildren();
    const head = document.createElement('div');
    head.className = 'kid-head';
    head.innerHTML = `<b>❓ ${title}</b>`;
    head.appendChild(closeButton(() => helpDialog.close()));
    const body = document.createElement('div');
    body.className = 'kid-help-body';
    body.innerHTML = lines.map((l) => `<p>${l}</p>`).join('');
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'kid-ok';
    ok.textContent = '¡Entendido!';
    ok.addEventListener('click', () => helpDialog.close());
    helpDialog.append(head, body, ok);
    helpDialog.showModal();
  };
  help.addEventListener('click', (e) => { e.stopPropagation(); showHelp(); });
  // Créditos: datos de mapas y relieve que usa Mi barrio (licencias que piden citar la fuente).
  const showCredits = () => {
    helpDialog.replaceChildren();
    const head = document.createElement('div');
    head.className = 'kid-head';
    head.innerHTML = '<b>📜 Créditos</b>';
    head.appendChild(closeButton(() => helpDialog.close()));
    const body = document.createElement('div');
    body.className = 'kid-help-body';
    body.innerHTML = [
      'Apolis, un juego hecho en familia.',
      'Mapas de Mi barrio: © colaboradores de OpenStreetMap (licencia ODbL, openstreetmap.org/copyright).',
      'Relieve: EU-DEM de Copernicus, con financiación de la Unión Europea.',
      'Expedición: texturas y cielo de Poly Haven (polyhaven.com), licencia CC0: sparse_grass, leaves_forest_ground, cliff_side, coast_sand_02, dry_river_pebbles, pine_bark y qwantani_mid_morning.',
    ].map((l) => `<p>${l}</p>`).join('');
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'kid-ok';
    ok.textContent = '¡Entendido!';
    ok.addEventListener('click', () => helpDialog.close());
    helpDialog.append(head, body, ok);
    helpDialog.showModal();
  };

  // «?» también en la pantalla de inicio y dentro de tienda y mochila (son ventanas modales).
  const startHelp = barButton('?', 'Ayuda');
  startHelp.id = 'kid-start-help';
  startHelp.addEventListener('click', (e) => { e.stopPropagation(); showHelp(); });
  document.body.appendChild(startHelp);
  setInterval(() => {
    const start = document.getElementById('start');
    startHelp.hidden = !start || start.hidden;
    document.querySelectorAll<HTMLDialogElement>('dialog.apolis-economy[open]').forEach((d) => {
      const header = d.querySelector('header');
      if (!header || header.querySelector('.kid-inline-help')) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'apolis-economy-button kid-inline-help';
      b.textContent = '?';
      b.setAttribute('aria-label', 'Ayuda');
      b.addEventListener('click', (e) => { e.stopPropagation(); showHelp(); });
      header.insertBefore(b, header.lastElementChild);
    });
    labelButtons();
    arrangeHud(bar, more, help);
  }, 300);
  setupTools();
}

// Modo pacífico (sí o no) y nivel de dificultad. Pacífico es la dificultad 'peaceful' de Settings.
function rulesRows(list: HTMLElement, rules: NonNullable<KidUiHooks['rules']>): void {
  let lastLevel: 'easy' | 'normal' | 'hard' = rules.get() === 'peaceful' ? 'normal' : rules.get() as 'easy' | 'normal' | 'hard';
  const box = document.createElement('div');
  box.className = 'kid-rules';
  const peace = document.createElement('button');
  peace.type = 'button';
  peace.dataset.peaceful = '';
  const levels = document.createElement('div');
  levels.className = 'kid-levels';
  const names: Array<['easy' | 'normal' | 'hard', string]> = [['easy', 'Fácil'], ['normal', 'Normal'], ['hard', 'Difícil']];
  const levelButtons = names.map(([d, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset.difficulty = d;
    b.addEventListener('click', (e) => { e.stopPropagation(); lastLevel = d; rules.set(d); paint(); });
    return b;
  });
  const note = document.createElement('small');
  const paint = () => {
    const now = rules.get();
    if (now !== 'peaceful') lastLevel = now;
    const on = now === 'peaceful';
    peace.innerHTML = `<span>${on ? '🕊️' : '👾'}</span> Modo pacífico: ${on ? 'sí' : 'no'}`;
    peace.classList.toggle('sel', on);
    levelButtons.forEach((b) => b.classList.toggle('sel', !on && b.dataset.difficulty === now));
    note.textContent = rules.shared() ? 'Cambia para todos los que juegan contigo' : 'Sin monstruos en modo pacífico';
  };
  peace.addEventListener('click', (e) => {
    e.stopPropagation();
    rules.set(rules.get() === 'peaceful' ? lastLevel : 'peaceful');
    paint();
  });
  const label = document.createElement('b');
  label.textContent = 'Dificultad:';
  levels.append(label, ...levelButtons);
  box.append(peace, levels, note);
  list.appendChild(box);
  paint();
}

// Libro y mapa van en la misma fila que «Más» y «Ayuda». El reloj y «Dormir» se marcan para el CSS.
function arrangeHud(bar: HTMLElement, more: HTMLElement, help: HTMLElement): void {
  const book = document.querySelector('.chapter-menu-btn');
  const map = document.getElementById('btn-map');
  const want = [book, map, more, help].filter((x): x is HTMLElement => !!x);
  if (want.some((x, i) => bar.children[i] !== x)) bar.append(...want);
  // Con varias acciones a la vez (sígueme, consejo, regalar) en pantallas bajas, las semillas esperan.
  const ctxCount = [...document.querySelectorAll('#context-actions > *')].filter((b) => b.getBoundingClientRect().height > 0).length;
  document.body.classList.toggle('kid-ctx-busy', innerHeight < 450 && ctxCount >= 2);
  if (!document.getElementById('kid-clock')) {
    const sleep = [...document.querySelectorAll<HTMLButtonElement>('#hud button')].find((b) => b.textContent === 'Dormir');
    if (sleep?.parentElement) sleep.parentElement.id = 'kid-clock';
  }
}

// En pantallas bajas las herramientas se recogen en un solo botón (la que tienes) que se abre al tocarlo.
function setupTools(): void {
  const tools = document.getElementById('tools');
  if (!tools) return;
  const low = () => innerHeight < 400 || innerWidth < 1000;
  tools.addEventListener('pointerdown', (e) => {
    if (!low()) return;
    const btn = (e.target as HTMLElement).closest('button');
    if (!tools.classList.contains('open')) {
      // Primer toque: solo abre la lista (la herramienta no cambia).
      e.stopImmediatePropagation();
      e.preventDefault();
      tools.classList.add('open');
      return;
    }
    if (btn) setTimeout(() => tools.classList.remove('open'), 150);
  }, true);
  addEventListener('pointerdown', (e) => {
    if (tools.classList.contains('open') && !tools.contains(e.target as Node)) tools.classList.remove('open');
  });
}

function helpFor(): { title: string; lines: string[] } {
  const start = document.getElementById('start');
  if (start && !start.hidden) {
    return {
      title: 'Pantalla de inicio',
      lines: [
        '✍️ Escribe tu nombre. Así se guardan tus medallas y tu curso de mates.',
        '🧱 <b>Supervivencia</b>: consigues las cosas tú. <b>Creativo</b>: tienes de todo para construir.',
        '😊 <b>Pacífico</b> y <b>Fácil</b> tienen menos monstruos. <b>Difícil</b> es para valientes.',
        '▶️ <b>Jugar solo</b> abre tu mundo. <b>Invitar a un amigo</b> da un código para jugar juntos con dos móviles.',
      ],
    };
  }
  const open = document.querySelector('dialog.apolis-economy[open] h2');
  const shop = open?.id === 'apolis-shop-title';
  if (open && shop) {
    return {
      title: 'Tienda',
      lines: [
        '🪙 Arriba ves tus monedas. Pulsa <b>Comprar</b> para comprar lo que quieras.',
        '🧮 Con <b>Descuento</b> haces una cuenta y, si aciertas, te devuelven monedas.',
        '✖ La cruz cierra la tienda.',
      ],
    };
  }
  if (open) {
    return {
      title: 'Mochila',
      lines: [
        '🎒 Aquí están todas tus cosas.',
        '🛠️ Para <b>fabricar</b> herramientas necesitas los materiales que pone. Si te faltan, sale en gris.',
        '🍞 La comida se come pulsándola y te cura corazones.',
        '✖ La cruz cierra la mochila.',
      ],
    };
  }
  const chapters = document.querySelector('.chapter-menu:not([hidden])');
  if (chapters) {
    return {
      title: 'Libro de capítulos',
      lines: [
        '📖 Son juegos dentro del juego. Pulsa uno para jugarlo.',
        '🎓 En la <b>Academia de mates</b> está el reto del día, el contrarreloj y las medallas.',
        '🔒 Los que tienen candado se abren al ganar el anterior.',
      ],
    };
  }
  return {
    title: 'Cómo se juega',
    lines: [
      '🕹️ <b>Rueda de la izquierda</b>: andar. Arrastra el dedo por la pantalla para mirar.',
      '⛏ <b>Romper</b> bloques, ▣ <b>Poner</b> el bloque elegido abajo, ⤒ <b>Saltar</b>.',
      '🎒 <b>Mochila</b>: tus cosas y fabricar. 📖 <b>Libro</b>: capítulos y Academia de mates.',
      '✋🌱💧 Arriba eliges qué hace tu mano: poner, arar, plantar o regar.',
      '🔐 Los cofres y las mazmorras tienen candados de números. 📋 En la aldea hay un tablón de retos.',
      '⋯ <b>Más</b>: sonido, tu curso de mates y empezar un mundo nuevo.',
    ],
  };
}

// Nombres debajo de los iconos que no lo tenían.
const LABELS: Record<string, string> = {
  'btn-break': 'Romper', 'btn-place': 'Poner', 'btn-jump': 'Saltar', 'btn-backpack': 'Mochila', 'btn-map': 'Mapa',
};
function labelButtons(): void {
  for (const [id, text] of Object.entries(LABELS)) {
    const b = document.getElementById(id);
    if (b && !b.querySelector('.kid-cap')) {
      const cap = document.createElement('span');
      cap.className = 'kid-cap';
      cap.textContent = text;
      b.appendChild(cap);
    }
  }
  const book = document.querySelector('.chapter-menu-btn');
  if (book && !book.querySelector('.kid-cap')) {
    const cap = document.createElement('span');
    cap.className = 'kid-cap';
    cap.textContent = 'Libro';
    book.appendChild(cap);
  }
}

function barButton(icon: string, label: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'kid-btn';
  b.innerHTML = `<span class="kid-icon">${icon}</span><span class="kid-cap">${label}</span>`;
  b.setAttribute('aria-label', label);
  return b;
}

function closeButton(fn: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'kid-x';
  b.textContent = '✕';
  b.setAttribute('aria-label', 'Cerrar');
  b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  return b;
}

function stopEvents(d: HTMLElement): void {
  for (const name of ['pointerdown', 'pointerup', 'pointermove', 'click', 'keydown', 'keyup', 'touchstart']) {
    d.addEventListener(name, (e) => e.stopPropagation());
  }
}

function injectStyles(): void {
  const s = document.createElement('style');
  s.id = 'kid-ui-style';
  s.textContent = `
  /* Tamaño táctil según el lado corto de la pantalla (vmin, vale en horizontal y en vertical): 46 px en 360,
     unos 49 en 384, 53 en 412 y hasta 60 px en tabletas. Joystick de unos 100 px en 360 */
  :root{--tap:clamp(44px,12.8vmin,60px);--gap:clamp(4px,1.4vmin,8px);--stick:clamp(92px,28vmin,130px);--mini:clamp(52px,17vmin,130px);--edge:max(10px,env(safe-area-inset-left));--edge-r:max(10px,env(safe-area-inset-right))}
  #hearts{top:max(6px,env(safe-area-inset-top))!important;left:var(--edge)!important;font-size:clamp(14px,4.2vmin,22px)!important;line-height:1!important}
  /* Fila izquierda bajo los corazones: libro, mapa, más y ayuda */
  #kid-bar{position:absolute;top:calc(max(6px,env(safe-area-inset-top)) + clamp(18px,5vmin,30px));left:var(--edge);display:flex;gap:var(--gap);pointer-events:auto;z-index:16}
  #kid-bar > button,.kid-btn{position:relative!important;inset:auto!important;display:flex!important;flex-direction:column;align-items:center;justify-content:center;
    width:var(--tap)!important;height:var(--tap)!important;padding:0!important;margin:0!important;border-radius:14px!important;border:2px solid rgba(255,255,255,.6)!important;
    background:rgba(0,0,0,.45);color:#fff;font-size:clamp(18px,5.5vmin,26px)!important;line-height:1;touch-action:manipulation}
  #kid-bar > #btn-map.on{background:rgba(61,90,254,.85)}
  .kid-btn .kid-icon{font-size:clamp(18px,5.5vmin,24px);line-height:1;font-weight:800}
  .kid-btn.kid-help{background:rgba(61,90,254,.85)}
  .kid-cap{display:block;font-size:13px;font-weight:800;line-height:1.1;color:#fff;text-shadow:0 1px 2px #000;pointer-events:none;font-family:system-ui,sans-serif}
  #kid-start-help{position:fixed!important;top:10px!important;right:var(--edge-r)!important;left:auto!important;z-index:35;background:#3d5afe}
  #kid-start-help[hidden]{display:none!important}
  /* Sonido y mundo nuevo pasan al menú «Más» */
  #audio-holder,#new-world-btn{display:none!important}
  /* Mandos táctiles que crecen o encogen con la pantalla */
  body.touch #stick{left:max(16px,env(safe-area-inset-left))!important;bottom:max(12px,env(safe-area-inset-bottom))!important;width:var(--stick)!important;height:var(--stick)!important}
  body.touch #knob{width:40%!important;height:40%!important;left:30%!important;top:30%!important}
  body.touch #buttons{right:var(--edge-r)!important;bottom:max(12px,env(safe-area-inset-bottom))!important;grid-template-columns:var(--tap) var(--tap)!important;gap:var(--gap)!important}
  body.touch #buttons button{width:var(--tap)!important;height:var(--tap)!important;font-size:clamp(18px,6vmin,28px)!important}
  #buttons button,#btn-backpack,#btn-dragon{display:flex!important;flex-direction:column;align-items:center;justify-content:center;line-height:1}
  #buttons button .kid-cap,#btn-backpack .kid-cap,#btn-dragon .kid-cap{font-size:clamp(11px,3.2vmin,12px);margin-top:1px}
  body.touch #btn-backpack{width:var(--tap)!important;height:var(--tap)!important;font-size:clamp(20px,6vmin,30px)!important}
  body.touch #economy-actions{right:var(--edge-r)!important;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 2 * var(--tap) + 2 * var(--gap) + 6px)!important}
  body.touch #btn-dragon{width:var(--tap)!important;height:var(--tap)!important;left:var(--edge)!important;
    bottom:calc(max(12px,env(safe-area-inset-bottom)) + var(--stick) + 8px)!important}
  /* Herramientas arriba en el centro */
  #tools{top:max(6px,env(safe-area-inset-top))!important}
  #tools button{width:var(--tap)!important;height:var(--tap)!important;font-size:clamp(18px,5.5vmin,26px)!important}
  #tools small{font-size:12px!important;font-weight:800;bottom:2px!important;text-shadow:0 1px 2px #000}
  #message{font-size:clamp(18px,6vmin,26px)}
  /* Reloj y Dormir arriba a la derecha */
  #kid-clock{top:max(6px,env(safe-area-inset-top))!important;right:var(--edge-r)!important}
  #kid-clock button{min-height:var(--tap)!important}
  /* Minimapa: esquina superior derecha, bajo el reloj, sin tapar los mandos */
  #minimap{left:auto!important;right:var(--edge-r)!important;top:calc(max(6px,env(safe-area-inset-top)) + var(--tap) + 8px)!important;
    width:var(--mini)!important;height:var(--mini)!important}
  /* Semillas: a la derecha de la fila izquierda, sin tapar Ayuda ni el minimapa, y se desliza si no cabe */
  #seed-selector{top:calc(max(6px,env(safe-area-inset-top)) + var(--tap) + 10px)!important;
    left:calc(var(--edge) + 4 * var(--tap) + 3 * var(--gap) + 12px)!important;transform:none!important;flex-wrap:nowrap!important;justify-content:flex-start!important;
    overflow-x:auto;scrollbar-width:none;touch-action:pan-x;box-sizing:border-box;
    max-width:calc(100vw - (var(--edge) + 4 * var(--tap) + 3 * var(--gap) + 12px) - var(--mini) - 50px)!important}
  body.kid-ctx-busy #seed-selector{display:none!important}
  #seed-selector button{min-width:var(--tap)!important;min-height:var(--tap)!important;flex-shrink:0}
  /* Pantallas bajas (menos de 400 px): menos cosas a la vez */
  /* Reloj y Dormir en una fila para dejar sitio al minimapa debajo */
  #kid-clock{flex-direction:row!important;align-items:center!important}
  #kid-clock > div{padding:6px 10px!important;font-size:16px!important}
  #kid-clock button{min-width:0!important;padding:0 12px!important;font-size:16px!important}
  /* Herramientas a la derecha de la fila izquierda, no en el centro (así no pisan «Ayuda») */
  #tools{left:calc(var(--edge) + 4 * var(--tap) + 3 * var(--gap) + 14px)!important;transform:none!important}
  /* En móvil las herramientas se recogen: solo la elegida, al tocarla se abren las demás */
  @media (max-height:399px),(max-width:999px){
    #tools:not(.open) > :not(.sel){display:none!important}
    #tools.open{background:rgba(0,0,0,.6);padding:6px;border-radius:16px;z-index:22}
  }
  @media (max-height:399px){
    #help{display:none}
    /* Acciones del centro en filas (no en una torre que llega al reloj) */
    #context-actions{gap:4px!important;flex-direction:row!important;flex-wrap:wrap-reverse!important;justify-content:center!important;
      align-items:flex-end!important;width:min(64vw,560px)}
    #context-actions > button{min-width:0!important;padding-left:14px!important;padding-right:14px!important}
    #context-actions > button{min-height:48px!important;padding-top:0!important;padding-bottom:0!important;font-size:17px!important}
  }
  /* Barra de bloques abajo en el centro, entre el joystick y los botones, con casillas del tamaño táctil */
  body.touch #hotbar{bottom:max(6px,env(safe-area-inset-bottom))!important;gap:4px!important;
    max-width:calc(100vw - 2 * max(var(--stick) + 28px, var(--edge-r) + 2 * var(--tap) + var(--gap) + 12px))!important}
  body.touch #hotbar .slot{width:var(--tap)!important;height:var(--tap)!important;box-sizing:border-box}
  /* En vertical: barra de bloques encima de los mandos, a lo ancho */
  @media (orientation:portrait){
    /* Diversión encima de Montar, pegada al borde (en el centro taparía la vista) */
    body .fun-btn{left:var(--edge)!important;bottom:calc(max(12px,env(safe-area-inset-bottom)) + var(--stick) + var(--tap) + 18px)!important}
    /* Botones de acción del centro encima de la barra de bloques, sin pisar el joystick */
    #context-actions{bottom:calc(max(12px,env(safe-area-inset-bottom)) + max(var(--stick), 3 * var(--tap) + 2 * var(--gap)) + var(--tap) + 18px)!important;
      max-width:calc(100vw - 2 * var(--edge))}
    /* Reloj y minimapa bajo la fila izquierda (arriba no caben junto a ella) */
    #kid-clock{top:calc(max(6px,env(safe-area-inset-top)) + clamp(18px,5vmin,30px) + var(--tap) + 8px)!important}
    #minimap{top:calc(max(6px,env(safe-area-inset-top)) + clamp(18px,5vmin,30px) + 2 * var(--tap) + 16px)!important}
    body.touch #hotbar{bottom:calc(max(12px,env(safe-area-inset-bottom)) + max(var(--stick), 3 * var(--tap) + 2 * var(--gap)) + 10px)!important;
      max-width:calc(100vw - 2 * var(--edge))!important}
    body.touch #economy-actions{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 3 * var(--tap) + 3 * var(--gap) + 6px)!important}
  }
  .kid-dialog{box-sizing:border-box;width:min(94vw,640px);max-height:94vh;overflow:auto;padding:14px 16px;border:0;border-radius:20px;
    background:#fffdf5;color:#172234;font:18px system-ui,sans-serif}
  .kid-dialog::backdrop{background:rgba(10,20,35,.6)}
  .kid-head{display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:21px}
  .kid-head b{flex:1}
  .kid-x{width:56px;height:56px;border:0;border-radius:14px;background:#e6e8ee;font-size:24px}
  .kid-list{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .kid-list button{min-height:56px;border:0;border-radius:14px;background:#e3ecf7;color:#172234;font:700 18px system-ui,sans-serif;text-align:left;padding:4px 12px}
  .kid-list button span{font-size:24px;margin-right:4px}
  .kid-list button.wide{grid-column:1/-1;background:#dff3e6}
  .kid-rules{grid-column:1/-1;display:grid;grid-template-columns:1fr 1.6fr;gap:6px 8px;align-items:center;padding:6px;border-radius:14px;background:#f2f6fb}
  .kid-rules small{grid-column:1/-1;color:#415066;font:600 14px system-ui,sans-serif}
  .kid-levels{display:flex;gap:6px;align-items:center}
  .kid-levels b{font:700 15px system-ui,sans-serif;color:#172234}
  .kid-list .kid-levels button{flex:1;min-height:48px;text-align:center;padding:2px 6px;font-size:16px}
  .kid-list button.sel{outline:4px solid #f0a500;background:#fff4d6}
  .kid-list button.danger{background:#fde2e2;color:#8a1c1c;grid-column:1/-1}
  .kid-help-body p{margin:4px 0 8px;line-height:1.35}
  .kid-ok{display:block;width:100%;min-height:56px;border:0;border-radius:14px;background:#2e9d57;color:#fff;font:800 20px system-ui,sans-serif}
  .kid-inline-help{background:#3d5afe!important;color:#fff!important;font-weight:800}
  /* Textos mínimos de 16 px en inicio */
  .lobby .settings .choice button{font-size:16px!important}
  .lobby label,.lobby p{font-size:16px}
  @media (orientation:landscape){
    .kid-dialog{width:min(96vw,820px)}
    .kid-help-body{display:grid;grid-template-columns:1fr 1fr;column-gap:18px}
  }
  @media (max-height:500px){
    .kid-dialog{padding:8px 12px}
    .kid-head{margin-bottom:4px}
    .kid-help-body p{margin:2px 0 6px;font-size:16px}
  }
  `;
  document.head.appendChild(s);
}
