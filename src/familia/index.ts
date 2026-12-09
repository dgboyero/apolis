import type { Online } from '../online/Online';
import { askCode } from './Secret';
import { checkNick, currentNick, loadPrefs, NAME_KEY, PrefsApplier, storePrefs } from './Prefs';
import { PLAYER_COLORS } from '../net/RemotePlayers';
import { hasLegacy, loadLegacyConverted, loadLocal } from '../save/Legacy';
import type { BackupInfo, FamiliaDeps, FamilyApi, Prefs, StartUi } from './types';

// Mundo de la familia (v0.8.5) y Ajustes. La parte con Firebase está en FamilyOnline.ts y se carga aparte.
// Ver docs/FAMILIA.md.

export interface Familia {
  // Verdadero mientras se juega (o se entra) en el mundo de la familia: entonces el mundo del móvil no se toca.
  readonly active: boolean;
  openSettings(): void;
  entered(): void;
  // Salir al menú principal: guarda el mundo de la familia, deja la sala (el relevo lo toma otro) y
  // marca que al recargar no se vuelva a entrar solo. En la pantalla de inicio sale «Volver al mundo de la familia».
  leaveToMenu(): Promise<void>;
  debug(): unknown;
}

const OFF_KEY = 'apolis.familia.off';

const css = `
.fam-set{box-sizing:border-box;width:min(96vw,760px);max-height:94vh;padding:0;border:0;border-radius:18px;
  background:#fffdf6;color:#172234;font:600 16px system-ui,sans-serif;overflow:hidden}
.fam-set::backdrop{background:rgba(10,20,35,.6)}
.fam-set button,.fam-set input{font:inherit;touch-action:manipulation}
.fam-set-head{display:flex;align-items:center;justify-content:space-between;padding:6px 10px 6px 16px;background:#205b40;color:#fff}
.fam-set-head b{font-size:1.15rem}
.fam-set-head button{min-width:48px;min-height:48px;border:0;border-radius:12px;background:rgba(255,255,255,.18);color:#fff;font-size:22px}
.fam-set-body{max-height:calc(94vh - 60px);overflow:auto;padding:8px 14px 14px;display:grid;grid-template-columns:1fr 1fr;gap:6px 18px}
.fam-sec{border-top:1px solid #d9e2ec;padding:6px 0}
.fam-sec.wide{grid-column:1/-1}
.fam-sec h3{margin:2px 0 6px;font-size:1rem;color:#205b40}
.fam-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.fam-set input[type=text]{min-height:48px;border:2px solid #718094;border-radius:12px;padding:0 10px;width:11em;box-sizing:border-box}
.fam-btn{min-height:48px;padding:0 14px;border:0;border-radius:12px;background:#205b40;color:#fff;cursor:pointer}
.fam-btn.gray{background:#556070}
.fam-btn.danger{background:#b23a30}
.fam-btn.sel{outline:4px solid #f0a500}
.fam-btn.alt{background:#dfe6f3;color:#172234}
.fam-color{width:48px;height:48px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 2px #718094;cursor:pointer}
.fam-color.sel{box-shadow:0 0 0 5px #f0a500}
.fam-set input[type=range]{width:100%;height:40px;accent-color:#205b40}
.fam-set label{display:block;font-size:14px;color:#415066}
.fam-msg{min-height:1.2em;margin:4px 0;font-size:14px;color:#415066}
.fam-msg.bad{color:#a4342b}
.fam-list{display:flex;flex-direction:column;gap:6px}
.fam-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid #e6ecf3}
.fam-item small{display:block;color:#5b6678;font-weight:500}
.lobby .fam-back{margin-top:6px}
@media (max-height:420px){.fam-set-body{grid-template-columns:1fr 1fr}.fam-sec{padding:4px 0}}
@media (max-width:560px){.fam-set-body{grid-template-columns:1fr}}
`;

const COLOR_NAMES = ['Azul', 'Naranja', 'Morado', 'Verde', 'Rojo', 'Amarillo', 'Turquesa', 'Rosa'];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function btn(text: string, cls: string, onTap: () => void): HTMLButtonElement {
  const b = el('button', `fam-btn ${cls}`.trim(), text);
  b.type = 'button';
  b.addEventListener('click', (e) => { e.stopPropagation(); onTap(); });
  return b;
}

function when(t: number): string {
  const d = new Date(t);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()}/${d.getMonth() + 1} a las ${two(d.getHours())}:${two(d.getMinutes())}`;
}

function backupLabel(b: BackupInfo): string {
  if (b.kind === 'auto') return 'Copia automática del día';
  const who = b.by || 'Alguien';
  return b.kind === 'reset' ? `Antes de que ${who} empezara un mundo nuevo`
    : b.kind === 'restore' ? `Antes de que ${who} recuperara otro`
      : `Antes de que ${who} trajera su mundo`;
}

export function mountFamilia(deps: FamiliaDeps): Familia {
  const style = el('style');
  style.textContent = css;
  document.head.append(style);
  let prefs = loadPrefs();
  const applier = new PrefsApplier(deps);
  applier.apply(prefs);
  deps.net.setName(currentNick());
  let api: FamilyApi | null = null;
  let svc: Online | null = null;

  // ---------- Pantalla de inicio ----------
  const choices = deps.startEl.querySelector<HTMLElement>('[data-choices]');
  const back = btn('🏡 Volver al mundo de la familia', 'fam-back', () => {
    try { sessionStorage.removeItem(OFF_KEY); } catch { /* nada */ }
    location.reload();
  });
  back.hidden = true;
  back.dataset.familyBack = '';
  (deps.startEl.querySelector('.lobby-actions') ?? deps.startEl).append(back);
  const startUi: StartUi = {
    busy: (text) => {
      if (choices) choices.hidden = true;
      deps.lobby.say(text);
    },
    free: (text) => {
      if (choices) choices.hidden = false;
      deps.lobby.say(text);
    },
    offline: (show) => { back.hidden = !show; },
  };

  void deps.online.then((online) => {
    if (!online) return;
    svc = online;
    const start = () => {
      if (api) {
        api.autoStart();
        return;
      }
      void import('./FamilyOnline').then(({ FamilySession }) => {
        api ??= new FamilySession(online, deps, startUi, (p) => { prefs = p; applier.apply(p); });
        api.autoStart();
      }).catch((e) => console.warn('Familia', e));
    };
    online.onSettled = start;
    if (online.settled) start();
  });

  // ---------- Ajustes ----------
  const dialog = el('dialog', 'fam-set');
  dialog.dataset.settings = '';
  for (const type of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'touchstart', 'keydown', 'keyup', 'wheel']) {
    dialog.addEventListener(type, (e) => e.stopPropagation());
  }
  document.body.append(dialog);
  let syncTimer = 0;

  const save = (patch: Partial<Prefs>) => {
    prefs = { ...prefs, ...patch, t: Date.now() };
    storePrefs(prefs);
    applier.apply(prefs);
    window.clearTimeout(syncTimer);
    // Al perfil de la nube, agrupando los cambios seguidos.
    syncTimer = window.setTimeout(() => {
      api?.savePrefs(prefs, currentNick());
      void svc?.syncNow();
    }, 1500);
  };

  const signedIn = () => !!svc?.signedIn;

  const page = (title: string, fill: (body: HTMLElement) => void, onBack?: () => void) => {
    dialog.replaceChildren();
    const head = el('div', 'fam-set-head');
    head.append(el('b', '', title));
    const close = el('button', '', onBack ? '←' : '✕');
    close.type = 'button';
    close.setAttribute('aria-label', onBack ? 'Volver' : 'Cerrar');
    close.dataset.close = '';
    close.addEventListener('click', (e) => { e.stopPropagation(); if (onBack) onBack(); else dialog.close(); });
    head.append(close);
    const body = el('div', 'fam-set-body');
    fill(body);
    dialog.append(head, body);
  };

  const section = (body: HTMLElement, title: string, wide = false) => {
    const s = el('div', `fam-sec${wide ? ' wide' : ''}`);
    s.append(el('h3', '', title));
    body.append(s);
    return s;
  };

  const slider = (label: string, value: number, min: number, max: number, onInput: (v: number) => void) => {
    const wrap = el('div');
    const l = el('label', '', label);
    const r = el('input');
    r.type = 'range';
    r.min = String(min);
    r.max = String(max);
    r.step = String((max - min) / 20);
    r.value = String(value);
    r.setAttribute('aria-label', label);
    r.addEventListener('input', () => onInput(Number(r.value)));
    wrap.append(l, r);
    return wrap;
  };

  // Pide el código y luego hace la acción. Devuelve el texto para el niño.
  const guarded = async (title: string, detail: string, run: () => Promise<string>, msg: HTMLElement) => {
    if (!api) {
      msg.textContent = 'Primero entra con tu cuenta de Google';
      return;
    }
    // Solo un administrador (papá) puede hacerlo: a los demás ni se les pide el código.
    msg.className = 'fam-msg';
    msg.textContent = 'Un momento…';
    if (!await svc?.isAdmin().catch(() => false)) {
      msg.textContent = 'Esto solo lo puede hacer papá. Pídeselo a papá';
      return;
    }
    msg.textContent = '';
    // El código es la confirmación de papá (que no se pulse sin querer).
    const ok = await askCode(title, detail);
    if (!ok) {
      msg.textContent = '';
      return;
    }
    msg.className = 'fam-msg';
    msg.textContent = 'Un momento…';
    try {
      msg.textContent = await run();
    } catch (error) {
      console.warn('Familia', error);
      msg.className = 'fam-msg bad';
      msg.textContent = 'No se pudo. Mira la conexión y prueba otra vez';
    }
  };

  // Mundo de la versión 0.8 o anterior guardado en el móvil (src/save/Legacy.ts). Nunca se borra.
  const oldWorld = (body: HTMLElement, msg?: HTMLElement) => {
    const sec = section(body, '📦 Mi mundo antiguo (versión 0.8)', true);
    sec.hidden = true;
    const m = msg ?? el('p', 'fam-msg');
    const r = el('div', 'fam-row');
    let inOld = false;
    try { inOld = sessionStorage.getItem('apolis.slot') === 'antiguo'; } catch { /* nada */ }
    const play = btn(inOld ? '📱 Volver a mi mundo de ahora' : '▶️ Jugar mi mundo antiguo', 'gray', () => {
      void (async () => {
        m.textContent = 'Guardando…';
        await api?.leave().catch(() => {});
        try {
          if (inOld) sessionStorage.removeItem('apolis.slot');
          else sessionStorage.setItem('apolis.slot', 'antiguo');
          if (api || signedIn()) sessionStorage.setItem(OFF_KEY, '1');
        } catch { /* nada */ }
        location.reload();
      })();
    });
    play.dataset.playOld = '';
    r.append(play);
    if (signedIn()) {
      const up = btn('⬆️ Subir mi mundo antiguo al mundo de la familia', '', () => void guarded(
        'Subir tu mundo antiguo', 'Código secreto de papá. Tu mundo antiguo pasa a ser el de toda la familia.',
        async () => {
          const s = await loadLegacyConverted(deps.saveGame);
          if (!s) return 'En este móvil no hay ningún mundo antiguo';
          return api!.uploadLocal(s);
        }, m));
      up.dataset.uploadOld = '';
      r.append(up);
    }
    sec.append(el('p', 'fam-msg', 'Tu mundo de antes está en el centro del mundo grande, tal y como lo dejaste.'), r);
    if (!msg) sec.append(m);
    void hasLegacy(deps.saveGame).then((has) => { sec.hidden = !has; }).catch(() => {});
  };

  const mainPage = () => page('⚙️ Ajustes', (body) => {
    // Nombre
    const name = section(body, 'Tu nombre (lo ven los demás)');
    const input = el('input');
    input.type = 'text';
    input.maxLength = 14;
    input.value = currentNick();
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.id = 'fam-nick';
    const nameMsg = el('p', 'fam-msg');
    const ok = btn('Guardar', '', () => {
      const why = checkNick(input.value);
      if (why) {
        nameMsg.className = 'fam-msg bad';
        nameMsg.textContent = why;
        return;
      }
      const nick = input.value.trim().replace(/ +/g, ' ');
      try { localStorage.setItem(NAME_KEY, nick); } catch { /* nada */ }
      deps.net.setName(nick);
      const lobbyName = document.getElementById('lobby-name') as HTMLInputElement | null;
      if (lobbyName) lobbyName.value = nick;
      nameMsg.className = 'fam-msg';
      nameMsg.textContent = `¡Hola, ${nick}!`;
      save({});
    });
    ok.dataset.saveNick = '';
    name.append(el('div', 'fam-row'), nameMsg);
    name.querySelector('.fam-row')!.append(input, ok);

    // Color
    const color = section(body, 'Tu color');
    const row = el('div', 'fam-row');
    const current = prefs.color ?? deps.net.myColor;
    PLAYER_COLORS.forEach((c, i) => {
      const b = el('button', `fam-color${i === current ? ' sel' : ''}`);
      b.type = 'button';
      b.style.background = `#${c.toString(16).padStart(6, '0')}`;
      b.setAttribute('aria-label', COLOR_NAMES[i]);
      b.dataset.color = String(i);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        row.querySelectorAll('.fam-color').forEach((x) => x.classList.remove('sel'));
        b.classList.add('sel');
        save({ color: i });
      });
      row.append(b);
    });
    color.append(row);

    // Sonido
    const sound = section(body, 'Sonido y música');
    sound.append(
      slider('🔔 Efectos', prefs.sfx ?? deps.audio.getSfxVolume(), 0, 1, (v) => save({ sfx: v })),
      slider('🎵 Música', prefs.music ?? deps.audio.getMusicVolume(), 0, 1, (v) => save({ music: v })),
    );
    if (deps.audio.getMode() === 'mute') sound.append(el('p', 'fam-msg', 'El altavoz 🔇 está en silencio: púlsalo para oír.'));

    // Cámara y gráficos
    const cam = section(body, 'Cámara');
    cam.append(slider('👀 Lo rápido que gira', prefs.look ?? 1, 0.4, 2.4, (v) => save({ look: v })));
    const gfx = section(body, 'Calidad gráfica');
    const grow = el('div', 'fam-row');
    const opts: Array<[NonNullable<Prefs['quality']>, string]> = [['auto', 'Auto'], ['alta', 'Alta'], ['media', 'Media'], ['baja', 'Baja']];
    for (const [q, label] of opts) {
      const b = btn(label, `alt${(prefs.quality ?? 'auto') === q ? ' sel' : ''}`, () => {
        grow.querySelectorAll('button').forEach((x) => x.classList.remove('sel'));
        b.classList.add('sel');
        save({ quality: q });
      });
      b.dataset.quality = q;
      grow.append(b);
    }
    gfx.append(grow, el('p', 'fam-msg', 'Si el juego va a saltos, prueba Media o Baja.'));

    // Mates
    const maths = section(body, 'Mates');
    maths.append(btn('🎒 Cambiar mi curso', 'alt', () => { dialog.close(); deps.chooseGrade(); }));

    // Mundo de la familia y cuenta
    const fam = section(body, '🏡 Mundo de la familia', true);
    const famMsg = el('p', 'fam-msg');
    famMsg.setAttribute('role', 'status');
    if (!signedIn()) {
      fam.append(el('p', 'fam-msg', 'Entra con tu cuenta de Google en la pantalla de inicio para jugar en el mundo de la familia.'));
      oldWorld(body);
    } else {
      const state = api?.role === 'host' ? 'Tu móvil guarda ahora el mundo de la familia.'
        : api?.role === 'guest' ? 'Estás jugando en el mundo de la familia.'
          : 'Ahora juegas en el mundo de este móvil.';
      const r = el('div', 'fam-row');
      const saved = btn('💾 Mundos guardados', '', () => savedPage());
      saved.dataset.savedWorlds = '';
      const reset = btn('🌍 Reiniciar el mundo de la familia', 'danger', () => void guarded(
        'Reiniciar el mundo', 'Código secreto de papá. Antes se guarda una copia del mundo de ahora.',
        () => api!.resetWorld(), famMsg));
      reset.dataset.resetFamily = '';
      r.append(saved, reset);
      const out = btn('🚪 Salir de la cuenta', 'gray', () => {
        void (async () => {
          famMsg.textContent = 'Guardando…';
          await api?.leave().catch(() => {});
          await svc?.signOut().catch(() => {});
          try { sessionStorage.removeItem(OFF_KEY); } catch { /* nada */ }
          location.reload();
        })();
      });
      out.dataset.signoutSettings = '';
      r.append(out);
      fam.append(el('p', 'fam-msg', state), r, famMsg);
    }
  });

  const savedPage = () => page('💾 Mundos guardados', (body) => {
    const sec = section(body, 'Copias del mundo de la familia (las 10 últimas)', true);
    const msg = el('p', 'fam-msg');
    msg.setAttribute('role', 'status');
    const list = el('div', 'fam-list');
    list.append(el('p', 'fam-msg', 'Buscando copias…'));
    sec.append(list, msg);
    void api?.listBackups().then((items) => {
      list.replaceChildren();
      if (!items.length) list.append(el('p', 'fam-msg', 'Todavía no hay copias. Se hace una cada día al jugar y antes de reiniciar.'));
      for (const b of items) {
        const item = el('div', 'fam-item');
        const text = el('div', '', when(b.t));
        text.append(el('small', '', backupLabel(b)));
        const go = btn('Recuperar', 'alt', () => void guarded(
          'Recuperar este mundo', `Copia del ${when(b.t)}. Antes se guarda una copia del mundo de ahora.`,
          () => api!.restore(b.id), msg));
        go.dataset.restore = b.id;
        item.append(text, go);
        list.append(item);
      }
    }).catch(() => {
      list.replaceChildren(el('p', 'fam-msg bad', 'No se pudieron mirar las copias. Mira la conexión.'));
    });

    // El mundo de este móvil (ranura propia): nunca se borra.
    const local = section(body, '📱 Mi mundo de este móvil', true);
    const lmsg = el('p', 'fam-msg');
    const r = el('div', 'fam-row');
    const up = btn('⬆️ Subir mi mundo de este móvil al mundo de la familia', '', () => void guarded(
      'Subir tu mundo', 'Código secreto de papá. Tu mundo pasa a ser el de toda la familia.',
      async () => {
        const s = await loadLocal(deps.saveGame, 'mundo1024');
        if (!s) return 'En este móvil no hay ningún mundo guardado';
        return api!.uploadLocal(s);
      }, lmsg));
    up.dataset.uploadLocal = '';
    const solo = btn('📴 Jugar mi mundo antiguo sin conexión', 'gray', () => {
      void (async () => {
        lmsg.textContent = 'Guardando…';
        await api?.leave().catch(() => {});
        try { sessionStorage.setItem(OFF_KEY, '1'); sessionStorage.removeItem('apolis.slot'); } catch { /* nada */ }
        location.reload();
      })();
    });
    solo.dataset.playLocal = '';
    r.append(up, solo);
    local.append(el('p', 'fam-msg', 'Tu mundo de este móvil se queda guardado aunque juegues en el de la familia.'), r, lmsg);
    oldWorld(body, lmsg);
  }, () => mainPage());

  const openSettings = () => {
    mainPage();
    if (document.pointerLockElement) document.exitPointerLock();
    if (!dialog.open) dialog.showModal();
  };

  return {
    get active() {
      return !!api?.engaged;
    },
    openSettings,
    entered: () => api?.entered(),
    leaveToMenu: async () => {
      const engaged = !!api?.engaged;
      if (engaged) await api!.leave().catch((e) => console.warn('Familia: salir', e));
      try { if (engaged || signedIn()) sessionStorage.setItem(OFF_KEY, '1'); } catch { /* nada */ }
    },
    // Solo pruebas: estado interno de la reconexión (rol, relevo en curso, anfitrión perdido).
    debug: () => api,
  };
}
