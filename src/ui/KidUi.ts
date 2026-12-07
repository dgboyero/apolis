// Usabilidad para niños (v0.8): menos botones a la vez, iconos con nombre, botón «?» que explica
// la pantalla actual y un botón «⋯ Más» con lo secundario (sonido, mundo nuevo, curso de mates).
// No toca los módulos de otros: mueve sus botones de sitio y añade estilos.

export interface KidUiHooks {
  academy: () => void;
  chooseGrade: () => void;
  isGuest: () => boolean;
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
    if (audioBtn) {
      const on = !/🔇/.test(audioBtn.textContent ?? '');
      const b = row(on ? '🔊' : '🔇', on ? 'Sonido: sí' : 'Sonido: no', () => {
        audioBtn.click();
        const now = !/🔇/.test(audioBtn.textContent ?? '');
        b.innerHTML = `<span>${now ? '🔊' : '🔇'}</span> ${now ? 'Sonido: sí' : 'Sonido: no'}`;
      });
    }
    row('🎓', 'Academia de mates', () => { menu.close(); hooks.academy(); });
    row('🎒', 'Cambiar mi curso', () => { menu.close(); hooks.chooseGrade(); });
    row('⛶', 'Pantalla completa', () => {
      menu.close();
      void document.documentElement.requestFullscreen?.().catch(() => {});
    });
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
  }, 300);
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
  'btn-break': 'Romper', 'btn-place': 'Poner', 'btn-jump': 'Saltar', 'btn-backpack': 'Mochila', 'btn-dragon': 'Dragón',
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
  /* Barra izquierda: libro, más y ayuda en una fila bajo los corazones */
  #kid-bar{position:absolute;top:46px;left:80px;display:flex;gap:8px;pointer-events:auto;z-index:16}
  body.touch #kid-bar,#kid-bar{left:80px}
  .kid-btn{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;width:60px;height:60px;padding:0;
    border-radius:14px;border:2px solid rgba(255,255,255,.6);background:rgba(0,0,0,.45);color:#fff;touch-action:manipulation}
  .kid-btn .kid-icon{font-size:24px;line-height:1;font-weight:800}
  .kid-btn.kid-help{background:rgba(61,90,254,.85)}
  .kid-cap{display:block;font-size:13px;font-weight:800;line-height:1.1;color:#fff;text-shadow:0 1px 2px #000;pointer-events:none;font-family:system-ui,sans-serif}
  #kid-start-help{position:fixed;top:10px;right:12px;z-index:35;background:#3d5afe}
  #kid-start-help[hidden]{display:none}
  /* Libro en la misma fila, a la izquierda */
  .chapter-menu-btn{top:46px!important;left:12px!important;width:60px!important;height:60px!important;display:flex;flex-direction:column;
    align-items:center;justify-content:center;font-size:24px!important;padding:0}
  /* Sonido y mundo nuevo pasan al menú «Más» */
  #audio-holder,#new-world-btn{display:none!important}
  /* Botones redondos con su nombre debajo del icono */
  #buttons button,#btn-backpack,#btn-dragon{display:flex!important;flex-direction:column;align-items:center;justify-content:center;line-height:1}
  #buttons button .kid-cap,#btn-backpack .kid-cap,#btn-dragon .kid-cap{font-size:12px;margin-top:2px}
  #tools small{font-size:12px!important;font-weight:800;bottom:2px!important;text-shadow:0 1px 2px #000}
  #message{font-size:26px}
  .kid-dialog{box-sizing:border-box;width:min(94vw,560px);max-height:94vh;overflow:auto;padding:14px 16px;border:0;border-radius:20px;
    background:#fffdf5;color:#172234;font:18px system-ui,sans-serif}
  .kid-dialog::backdrop{background:rgba(10,20,35,.6)}
  .kid-head{display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:21px}
  .kid-head b{flex:1}
  .kid-x{width:56px;height:56px;border:0;border-radius:14px;background:#e6e8ee;font-size:24px}
  .kid-list{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .kid-list button{min-height:60px;border:0;border-radius:14px;background:#e3ecf7;color:#172234;font:700 18px system-ui,sans-serif;text-align:left;padding:4px 12px}
  .kid-list button span{font-size:24px;margin-right:4px}
  .kid-list button.danger{background:#fde2e2;color:#8a1c1c;grid-column:1/-1}
  .kid-help-body p{margin:4px 0 8px;line-height:1.35}
  .kid-ok{display:block;width:100%;min-height:58px;border:0;border-radius:14px;background:#2e9d57;color:#fff;font:800 20px system-ui,sans-serif}
  .kid-inline-help{background:#3d5afe!important;color:#fff!important;font-weight:800}
  /* Textos mínimos de 16 px en inicio */
  .lobby .settings .choice button{font-size:16px!important}
  .lobby label,.lobby p{font-size:16px}
  @media (max-height:500px){
    .kid-dialog{padding:10px 14px}
    .kid-help-body p{margin:2px 0 6px}
  }
  `;
  document.head.appendChild(s);
}
