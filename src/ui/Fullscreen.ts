// Pantalla completa en el navegador del móvil. El navegador solo la deja pedir justo después de un toque,
// así que se pide en el primer toque de la página y otra vez en el siguiente si el niño sale de ella.
// No se fija la orientación: si el niño gira el móvil a vertical, el juego se adapta.

const AUTO_KEY = 'apolis.fullscreen.auto';

function isTouch(): boolean {
  return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
}

// Instalada en la pantalla de inicio: el sistema ya la abre a pantalla completa.
function isInstalled(): boolean {
  return matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches
    || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

export function autoFullscreen(): boolean {
  try { return localStorage.getItem(AUTO_KEY) !== '0'; } catch { return true; }
}

export function setAutoFullscreen(on: boolean): void {
  try { localStorage.setItem(AUTO_KEY, on ? '1' : '0'); } catch { /* sin almacenamiento */ }
}

// Pide la pantalla completa sin lanzar errores (en pruebas sin pantalla o en navegadores que no la tienen falla).
export function enterFullscreen(): void {
  const el = document.documentElement;
  if (document.fullscreenElement || !el.requestFullscreen) return;
  try {
    void el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  } catch { /* nada */ }
}

// Toques que no deben pedir la pantalla completa: menús abiertos, campos de texto y el botón de Google
// (pedirla gasta el permiso del toque y el navegador bloquearía la ventana de inicio de sesión).
function skip(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return !!target.closest('dialog, input, textarea, select, .chapter-menu, [data-google], [data-no-fullscreen]');
}

export function mountFullscreen(): void {
  if (!isTouch() || isInstalled()) return;
  const onTap = (e: Event) => {
    if (!autoFullscreen() || document.fullscreenElement || skip(e.target)) return;
    enterFullscreen();
  };
  // pointerup y no pointerdown: con el dedo solo el final del toque cuenta como gesto para el navegador.
  window.addEventListener('pointerup', onTap, true);
}
