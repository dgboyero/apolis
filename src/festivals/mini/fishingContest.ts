import type { MiniGame } from './types';
import { medalFor, paintText, runMini } from './kit';

interface Fish {
  x: number;
  y: number;
  speed: number;
  value: number;
  emoji: string;
}

export const playFishingContest: MiniGame = (opts) =>
  runMini(opts, 'fishingContest', 'Pesca de colores', 60, (kit) => {
    const fish: Fish[] = Array.from({ length: 11 }, (_, i) => {
      const roll = kit.random();
      return {
        x: kit.random(),
        y: 0.18 + kit.random() * 0.62,
        speed: (0.025 + kit.random() * 0.035) * (i % 2 ? 1 : -1),
        value: roll < 0.08 ? 5 : roll < 0.18 ? 0 : roll < 0.48 ? 1 : roll < 0.8 ? 2 : 3,
        emoji: roll < 0.08 ? '🐠' : roll < 0.18 ? '🥾' : roll < 0.48 ? '🐟' : roll < 0.8 ? '🐡' : '🦈',
      };
    });
    let score = 0;
    let caught = 0;
    let phase: 'idle' | 'wait' | 'bite' | 'rise' = 'idle';
    let timer = 0;
    let target: Fish | undefined;
    let hookX = 0;
    let hookY = 0;
    let message = 'Toca el agua para pescar';
    const pull = kit.button('TIRAR', 'tirar', 'center', () => {
      if (phase !== 'bite' || !target) return;
      phase = 'rise';
      timer = 0.65;
      score += target.value;
      caught += 1;
      kit.live(score);
      message = target.value === 0 ? '¡Una bota para una maceta!' : `¡Bien! +${target.value}`;
      opts.sfx(target.value === 0 ? 'splash' : 'coin');
    });

    return {
      pointer: (x, y, pressed) => {
        if (!pressed || phase !== 'idle') return;
        hookX = x / kit.width;
        hookY = (y - kit.top) / (kit.bottom - kit.top);
        target = fish.reduce<Fish | undefined>((best, f) => {
          const distance = Math.hypot((f.x - hookX) * kit.width, (f.y - hookY) * 170);
          const bestDistance = best
            ? Math.hypot((best.x - hookX) * kit.width, (best.y - hookY) * 170)
            : Infinity;
          return distance < bestDistance ? f : best;
        }, undefined);
        timer = 0.5 + kit.random();
        phase = 'wait';
        message = 'Espera un poquito…';
        opts.sfx('splash');
      },
      update: (dt) => {
        pull.disabled = phase !== 'bite';
        pull.style.opacity = phase === 'bite' ? '1' : '0.55';
        for (const f of fish) {
          if (f === target && phase !== 'idle') {
            if (phase === 'wait') {
              const factor = Math.min(1, dt * 5);
              f.x += (hookX - f.x) * factor;
              f.y += (hookY - f.y) * factor;
            }
          } else {
            f.x += f.speed * dt;
            if (f.x < 0.04 || f.x > 0.96) f.speed *= -1;
            f.x = Math.max(0.04, Math.min(0.96, f.x));
          }
        }
        if (phase === 'idle') return;
        timer -= dt;
        if (timer > 0) return;
        if (phase === 'wait') {
          phase = 'bite';
          timer = 0.9;
          message = '¡Tira!';
          opts.sfx('bell');
        } else {
          if (target) {
            target.x = kit.random();
            target.y = 0.18 + kit.random() * 0.62;
          }
          target = undefined;
          phase = 'idle';
          message = 'Toca el agua para pescar';
        }
      },
      draw: () => {
        const { ctx, width, height, top, bottom } = kit;
        ctx.fillStyle = '#42b8d5';
        ctx.fillRect(0, 0, width, height);
        ctx.strokeStyle = '#a4f0ff';
        for (let i = 0; i < 7; i += 1) {
          const y = top + i * 27;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y + Math.sin(kit.elapsed + i) * 7);
          ctx.stroke();
        }
        for (const f of fish) {
          let y = top + f.y * (bottom - top);
          if (f === target && phase === 'rise') y -= (1 - timer / 0.65) * 85;
          const size = f.value === 5 ? 39 : 24 + f.value * 5;
          ctx.fillStyle = '#17546a44';
          ctx.beginPath();
          ctx.ellipse(f.x * width + 5, y + 9, size * 0.55, size * 0.18, 0, 0, Math.PI * 2);
          ctx.fill();
          paintText(ctx, f.emoji, f.x * width, y, size);
          if (f.value === 5) paintText(ctx, '✨', f.x * width + 19, y - 16, 20);
        }
        if (phase !== 'idle') {
          const x = hookX * width;
          const y = top + hookY * (bottom - top);
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(width / 2, height - 24);
          ctx.lineTo(x, y);
          ctx.stroke();
          paintText(ctx, '🪝', x, y, 25);
        }
        ctx.fillStyle = '#ae7949';
        ctx.fillRect(0, bottom + 6, width, height - bottom);
        paintText(ctx, message, width / 2, top + 16, 21, '#073a52');
      },
      result: () => ({
        score,
        medal: medalFor(score, 8, 14, 20),
        summary: `${caught} capturas y ${score} puntos`,
      }),
    };
  });
