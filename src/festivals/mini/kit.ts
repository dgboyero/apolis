import type { MiniOpts, MiniResult } from './types';

export const mulberry32 = (seed: number): (() => number) => {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let n = Math.imul(value ^ (value >>> 15), 1 | value);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
};

export const medalFor = (
  score: number,
  bronze: number,
  silver: number,
  gold: number,
): 0 | 1 | 2 | 3 =>
  score >= gold ? 3 : score >= silver ? 2 : score >= bronze ? 1 : 0;

export interface MiniKit {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  top: number;
  bottom: number;
  elapsed: number;
  remaining: number;
  active: boolean;
  random: () => number;
  live: (value: number) => void;
  finish: () => void;
  button: (
    text: string,
    id: string,
    side: 'left' | 'center' | 'right',
    down: () => void,
    up?: () => void,
  ) => HTMLButtonElement;
}

export interface MiniScene {
  update: (dt: number) => void;
  draw: () => void;
  pointer?: (x: number, y: number, pressed: boolean) => void;
  result: () => MiniResult;
}

export const paintText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size = 22,
  color = '#fff',
): void => {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
};

export function runMini(
  opts: MiniOpts,
  name: string,
  title: string,
  duration: number,
  create: (kit: MiniKit) => MiniScene,
): Promise<MiniResult> {
  return new Promise<MiniResult>((resolve) => {
    const root = opts.root;
    root.replaceChildren();
    const previousName = root.getAttribute('data-mini');
    root.dataset.mini = name;

    const host = document.createElement('div');
    host.style.cssText =
      'position:absolute;inset:0;overflow:hidden;background:#18384b;' +
      'touch-action:none;user-select:none;font-family:system-ui,sans-serif;color:white';
    root.append(host);

    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    host.append(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      host.remove();
      if (previousName === null) delete root.dataset.mini;
      else root.setAttribute('data-mini', previousName);
      resolve({ score: 0, medal: 0, summary: 'No se pudo abrir el juego', quit: true });
      return;
    }

    const controller = new AbortController();
    const signal = controller.signal;
    const bar = document.createElement('div');
    bar.style.cssText =
      'position:absolute;top:0;left:0;right:0;box-sizing:border-box;' +
      'padding:calc(6px + env(safe-area-inset-top,0px)) ' +
      'calc(66px + env(safe-area-inset-right,0px)) 6px ' +
      'calc(10px + env(safe-area-inset-left,0px));background:#102638ed;pointer-events:none';
    const heading = document.createElement('div');
    heading.style.cssText =
      'display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:18px;font-weight:800';
    const titleNode = document.createElement('span');
    titleNode.textContent = title;
    const clockNode = document.createElement('span');
    clockNode.style.cssText = 'font-size:28px;white-space:nowrap';
    const points = document.createElement('span');
    points.style.whiteSpace = 'nowrap';
    heading.append(titleNode, clockNode, points);
    const board = document.createElement('div');
    board.style.cssText =
      'font-size:14px;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
    bar.append(heading, board);
    host.append(bar);

    let scene: MiniScene;
    let frame = 0;
    let previousTime = 0;
    let intro = 0;
    let ended = false;
    let resolved = false;
    let currentLive = 0;
    let reportedLive = 0;
    let lastReport = -Infinity;
    let lastBoard = -Infinity;
    let releaseFinal: (() => void) | undefined;

    const testWindow = window as Window & { __miniTest?: { finish?: () => void } };
    const testObject = testWindow.__miniTest;
    const previousFinish = testObject?.finish;

    const cleanup = (result: MiniResult): void => {
      if (resolved) return;
      resolved = true;
      controller.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
      if (testObject && testObject.finish === testFinish) {
        if (previousFinish) testObject.finish = previousFinish;
        else delete testObject.finish;
      }
      root.replaceChildren();
      if (previousName === null) delete root.dataset.mini;
      else root.setAttribute('data-mini', previousName);
      resolve(result);
    };

    const makeButton = (text: string, id: string, size = 56): HTMLButtonElement => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text;
      button.dataset.miniBtn = id;
      button.style.cssText =
        `position:absolute;width:auto;height:${size}px;min-width:${size}px;white-space:nowrap;` +
        'padding:2px 14px;border:2px solid white;border-radius:16px;background:#ffe69a;color:#173044;' +
        'font:800 18px system-ui,sans-serif;line-height:1.05;touch-action:none;cursor:pointer;' +
        'overflow-wrap:normal';
      host.append(button);
      return button;
    };

    const finish = (): void => {
      if (ended || resolved) return;
      ended = true;
      kit.active = false;
      const result = scene.result();
      result.score = Math.max(0, Math.floor(result.score));
      const panel = document.createElement('div');
      panel.style.cssText =
        'position:absolute;inset:0;z-index:5;display:flex;flex-direction:column;align-items:center;' +
        'justify-content:center;gap:12px;background:#102638f5;text-align:center;padding:20px;box-sizing:border-box';
      const award = document.createElement('div');
      award.style.fontSize = '40px';
      award.textContent = ['¡Buen intento!', '🥉', '🥈', '🥇'][result.medal] ?? '¡Buen intento!';
      const summary = document.createElement('div');
      summary.style.cssText = 'font-size:20px;max-width:680px;white-space:pre-line';
      summary.textContent = result.summary;
      const continueButton = makeButton('Continuar', 'continuar', 60);
      continueButton.style.position = 'static';
      continueButton.style.fontSize = '20px';
      continueButton.style.width = 'auto';
      continueButton.style.padding = '0 28px';
      continueButton.setAttribute('aria-label', 'Continuar');
      panel.append(award, summary, continueButton);
      host.append(panel);
      releaseFinal = () => cleanup(result);
      continueButton.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        releaseFinal?.();
      }, { signal });
      continueButton.addEventListener('click', () => releaseFinal?.(), { signal });
      continueButton.focus();
      opts.sfx(result.medal > 0 ? 'levelup' : 'bell');
    };

    const kit: MiniKit = {
      ctx,
      width: 780,
      height: 360,
      top: 82,
      bottom: 286,
      elapsed: 0,
      remaining: duration,
      active: false,
      random: mulberry32(opts.seed),
      live: (value) => {
        currentLive = Math.max(0, Math.floor(value));
      },
      finish,
      button: (text, id, side, down, up) => {
        const button = makeButton(text, id, 60);
        button.style.bottom = 'calc(8px + env(safe-area-inset-bottom,0px))';
        if (side === 'center') {
          button.style.left = '50%';
          button.style.transform = 'translateX(-50%)';
        } else {
          button.style[side] = `calc(12px + env(safe-area-inset-${side},0px))`;
        }
        let held = false;
        const release = (): void => {
          if (!held) return;
          held = false;
          up?.();
        };
        button.addEventListener('pointerdown', (event) => {
          event.preventDefault();
          if (!kit.active || held) return;
          held = true;
          button.setPointerCapture(event.pointerId);
          down();
        }, { signal });
        button.addEventListener('pointerup', release, { signal });
        button.addEventListener('pointercancel', release, { signal });
        button.addEventListener('lostpointercapture', release, { signal });
        window.addEventListener('blur', release, { signal });
        return button;
      },
    };

    const resize = (): void => {
      const rect = host.getBoundingClientRect();
      kit.width = Math.max(1, rect.width);
      kit.height = Math.max(1, rect.height);
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(kit.width * ratio);
      canvas.height = Math.round(kit.height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      kit.top = Math.max(76, bar.getBoundingClientRect().bottom - rect.top + 6);
      const safeProbe = getComputedStyle(host);
      void safeProbe;
      kit.bottom = Math.max(kit.top + 60, kit.height - 78);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    scene = create(kit);
    resize();

    const close = makeButton('✖', 'cerrar', 56);
    close.style.cssText +=
      ';width:52px;height:56px;min-width:52px;padding:2px;right:calc(6px + env(safe-area-inset-right,0px));' +
      'top:calc(4px + env(safe-area-inset-top,0px));z-index:10';
    close.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      cleanup({ ...scene.result(), quit: true });
    }, { signal });

    const pointer = (event: PointerEvent): void => {
      event.preventDefault();
      if (!kit.active) return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (y < kit.top || y > kit.bottom) return;
      scene.pointer?.(x, y, event.type === 'pointerdown');
    };
    canvas.addEventListener('pointerdown', pointer, { signal });
    canvas.addEventListener('pointermove', pointer, { signal });

    const testFinish = (): void => finish();
    if (testObject && typeof testObject === 'object') testObject.finish = testFinish;

    const tick = (time: number): void => {
      if (resolved) return;
      const dt = previousTime === 0 ? 0 : Math.min(0.05, (time - previousTime) / 1000);
      previousTime = time;
      if (!ended) {
        intro += dt;
        kit.active = intro >= 3.6;
        if (kit.active) {
          kit.elapsed += dt;
          kit.remaining = Math.max(0, duration - kit.elapsed);
          scene.update(dt);
          if (kit.remaining === 0) finish();
        }
      }
      ctx.clearRect(0, 0, kit.width, kit.height);
      scene.draw();
      clockNode.textContent = `⏱ ${Math.ceil(kit.remaining)} s`;
      points.textContent = `${currentLive} puntos`;

      if (time - lastReport >= 250 && currentLive !== reportedLive) {
        lastReport = time;
        reportedLive = currentLive;
        opts.onLive(currentLive);
      }
      if (time - lastBoard >= 250) {
        lastBoard = time;
        if (opts.coop) {
          const others = opts.others();
          if (opts.team === null) {
            board.textContent = `Entre todos: ${currentLive + others.reduce((sum, p) => sum + p.live, 0)}`;
          } else {
            const totals = [0, 0];
            totals[opts.team] = currentLive;
            for (const other of others) {
              if (other.team !== null) totals[other.team] = (totals[other.team] ?? 0) + other.live;
            }
            board.textContent = `Azul ${totals[0]} · Rojo ${totals[1]} | ` +
              `${opts.playerName}: ${currentLive} · ` +
              others.map((p) => `${p.name}: ${p.live}${p.done ? ' ✓' : ''}`).join(' · ');
          }
          board.title = board.textContent;
        } else board.textContent = opts.playerName;
      }
      if (intro < 3.6 && !ended) {
        ctx.fillStyle = '#10263888';
        ctx.fillRect(0, kit.top, kit.width, kit.height - kit.top);
        paintText(ctx, intro < 3 ? String(3 - Math.floor(intro)) : '¡Ya!',
          kit.width / 2, kit.height / 2, 64);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  });
}
