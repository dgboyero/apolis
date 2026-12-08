import type { MiniApi } from '../Minis';
import { awardMedal, MEDAL_EMOJI, type Medal } from '../stats';

// Marco común de los minijuegos nuevos: pantalla completa con barra de arriba, X de salir,
// cartel de resultado y premios. Cabe en 780x360 y 915x412 en horizontal, con zona segura.

const CSS = `
.mini2 { position: fixed; inset: 0; z-index: 40; display: flex; flex-direction: column; background: #1b2633; color: #fff;
  font-family: system-ui, sans-serif; user-select: none; -webkit-user-select: none; touch-action: none; overflow: hidden;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
.mini2 * { box-sizing: border-box; }
.mini2-top { flex: 0 0 52px; display: flex; align-items: center; gap: 8px; padding: 0 6px 0 12px; background: rgba(0,0,0,.35); }
.mini2-title { font-weight: 800; font-size: 18px; white-space: nowrap; }
.mini2-info { flex: 1; text-align: center; font-weight: 700; font-size: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mini2-exit { flex: 0 0 48px; width: 48px; height: 48px; border-radius: 14px; border: 2px solid #fff; background: #c0392b; color: #fff; font-size: 22px; font-weight: 900; }
.mini2-body { position: relative; flex: 1; min-height: 0; }
.mini2-btn { min-width: 52px; min-height: 52px; padding: 6px 16px; border-radius: 14px; border: 2px solid #fff; background: #2e6b52; color: #fff;
  font-size: 18px; font-weight: 800; touch-action: manipulation; }
.mini2-btn.alt { background: #34495e; }
.mini2-btn:disabled { opacity: .45; }
.mini2-card { position: absolute; inset: 0; z-index: 5; display: flex; align-items: center; justify-content: center; background: rgba(10,16,24,.72); }
.mini2-card > div { max-width: min(560px, 92%); max-height: 100%; overflow: auto; padding: 14px 20px; border-radius: 18px; background: #f7f1e3; color: #1d2733; text-align: center; }
.mini2-card h2 { margin: 0 0 6px; font-size: 24px; }
.mini2-card p { margin: 4px 0; font-size: 17px; }
.mini2-card .mini2-row { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; margin-top: 10px; }
.mini2-medal { font-size: 40px; line-height: 1.1; }
`;

let styled = false;
function style(): void {
  if (styled) return;
  styled = true;
  const el = document.createElement('style');
  el.textContent = CSS;
  document.head.appendChild(el);
}

export interface CardButton { id: string; label: string; alt?: boolean }

export interface Shell {
  root: HTMLDivElement;
  body: HTMLDivElement;
  info: HTMLDivElement;
  readonly closed: boolean;
  close(): void;
  onExit(fn: () => void): void;
  card(title: string, lines: string[], buttons: CardButton[], medal?: string): Promise<string>;
  hideCard(): void;
}

export function openShell(id: string, title: string): Shell {
  style();
  const root = document.createElement('div');
  root.className = `mini2 mini2-${id}`;
  root.innerHTML = `<div class="mini2-top"><div class="mini2-title"></div><div class="mini2-info"></div>
    <button type="button" class="mini2-exit" aria-label="Salir">✕</button></div><div class="mini2-body"></div>`;
  root.querySelector<HTMLElement>('.mini2-title')!.textContent = title;
  const body = root.querySelector<HTMLDivElement>('.mini2-body')!;
  const info = root.querySelector<HTMLDivElement>('.mini2-info')!;
  const exitFns: Array<() => void> = [];
  let closed = false;
  let cardEl: HTMLDivElement | null = null;
  root.querySelector('.mini2-exit')!.addEventListener('click', () => exitFns.forEach((fn) => fn()));
  // Que los gestos no lleguen al mundo de debajo.
  for (const t of ['touchstart', 'touchmove', 'contextmenu'] as const) {
    root.addEventListener(t, (e) => { if (t !== 'touchstart' || !(e.target as HTMLElement).closest('button')) e.preventDefault(); }, { passive: false });
  }
  document.body.appendChild(root);
  const shell: Shell = {
    root, body, info,
    get closed() { return closed; },
    close() {
      if (closed) return;
      closed = true;
      root.remove();
    },
    onExit(fn) { exitFns.push(fn); },
    hideCard() { cardEl?.remove(); cardEl = null; },
    card(heading, lines, buttons, medal) {
      shell.hideCard();
      const wrap = document.createElement('div');
      wrap.className = 'mini2-card';
      const box = document.createElement('div');
      if (medal) {
        const m = document.createElement('div');
        m.className = 'mini2-medal';
        m.textContent = medal;
        box.appendChild(m);
      }
      const h = document.createElement('h2');
      h.textContent = heading;
      box.appendChild(h);
      for (const line of lines) {
        const p = document.createElement('p');
        p.textContent = line;
        box.appendChild(p);
      }
      const row = document.createElement('div');
      row.className = 'mini2-row';
      box.appendChild(row);
      wrap.appendChild(box);
      body.appendChild(wrap);
      cardEl = wrap;
      return new Promise<string>((resolve) => {
        for (const b of buttons) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `mini2-btn${b.alt ? ' alt' : ''}`;
          btn.dataset.act = b.id;
          btn.textContent = b.label;
          btn.addEventListener('click', () => { shell.hideCard(); resolve(b.id); });
          row.appendChild(btn);
        }
        exitFns.push(() => resolve('exit'));
      });
    },
  };
  return shell;
}

// Botón grande con texto.
export function button(label: string, cls = '', alt = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `mini2-btn${alt ? ' alt' : ''}${cls ? ' ' + cls : ''}`;
  b.textContent = label;
  return b;
}

export const MEDAL_NAME: Record<Medal, string> = { gold: 'oro', silver: 'plata', bronze: 'bronce' };

// Premio al acabar: medalla (si mejora se guarda), monedas y aviso. Devuelve líneas para el cartel.
export function prize(api: MiniApi, id: string, medal: Medal | null, coins: number): string[] {
  const lines: string[] = [];
  if (medal) {
    const better = awardMedal(api.stats, id, medal);
    lines.push(`Medalla de ${MEDAL_NAME[medal]} ${MEDAL_EMOJI[medal]}${better ? ' ¡nueva!' : ''}`);
  }
  if (coins > 0) {
    api.coins(coins);
    lines.push(`+${coins} monedas 🪙`);
  }
  api.saveStats();
  if (medal) api.sound('levelup');
  return lines;
}

// Récord: guarda si es mejor (mayor o menor según lower). true si es nuevo.
export function record(api: MiniApi, key: string, value: number, lower = false): boolean {
  const prev = api.stats.best[key];
  if (prev !== undefined && (lower ? value >= prev : value <= prev)) return false;
  api.stats.best[key] = value;
  return true;
}

// Pruebas: con ?debug cada minijuego deja su estado en window.__apolisMini.
export function debugHook(obj: unknown): void {
  if (location.search.includes('debug')) (window as unknown as { __apolisMini: unknown }).__apolisMini = obj;
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function shuffle<T>(list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Lienzo que llena su caja con la densidad del móvil (máximo 2 para ir fluido).
export function fitCanvas(canvas: HTMLCanvasElement): { w: number; h: number; dpr: number } {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  return { w, h, dpr };
}
