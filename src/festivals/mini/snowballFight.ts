import type { MiniGame } from './types';
import { medalFor, paintText, runMini } from './kit';

interface SnowTarget {
  x: number;
  y: number;
  visible: boolean;
  timer: number;
  throwTimer: number;
  cheer: number;
}

interface SnowShot {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number;
  duration: number;
  enemy: boolean;
}

export const playSnowballFight: MiniGame = (opts) =>
  runMini(opts, 'snowballFight', 'Bolas de nieve', 60, (kit) => {
    const targets: SnowTarget[] = Array.from({ length: 3 }, (_, i) => ({
      x: 0.22 + i * 0.28,
      y: i === 1 ? 0.27 : 0.48,
      visible: true,
      timer: 1.8 + kit.random() * 1.5,
      throwTimer: 1.2 + kit.random() * 2,
      cheer: 0,
    }));
    const shots: SnowShot[] = [];
    let hits = 0;
    let reload = 0;
    let ducking = false;
    let snow = 0;
    const enemyColor = opts.team === 1 ? '#3d8bea' : '#ed5962';
    const ownColor = opts.team === 1 ? '#ed5962' : '#3d8bea';

    const targetPoint = (target: SnowTarget): { x: number; y: number } => ({
      x: target.x * kit.width,
      y: kit.top + 32 + target.y * Math.max(1, kit.bottom - kit.top - 70),
    });

    kit.button('Agacharse', 'agachar', 'center',
      () => { ducking = true; },
      () => { ducking = false; });
    const duckButton = opts.root.querySelector<HTMLButtonElement>('[data-mini-btn="agachar"]');
    if (duckButton) {
      duckButton.style.fontSize = '18px';
      duckButton.style.wordBreak = 'break-all';
    }

    return {
      pointer: (x, y, pressed) => {
        if (!pressed || reload > 0 || ducking) return;
        reload = 0.4;
        shots.push({
          fromX: 0.5,
          fromY: 1,
          toX: x / kit.width,
          toY: (y - kit.top) / Math.max(1, kit.bottom - kit.top),
          progress: 0,
          duration: 0.45,
          enemy: false,
        });
        opts.sfx('jump');
      },
      update: (dt) => {
        reload = Math.max(0, reload - dt);
        snow = Math.max(0, snow - dt);
        for (const target of targets) {
          target.timer -= dt;
          target.cheer = Math.max(0, target.cheer - dt);
          if (target.timer <= 0) {
            target.visible = !target.visible;
            target.timer = target.visible ? 1.8 + kit.random() * 1.2 : 0.7 + kit.random();
            target.throwTimer = 0.7 + kit.random() * 1.2;
          }
          if (target.visible) {
            target.throwTimer -= dt;
            if (target.throwTimer <= 0) {
              target.throwTimer = 2 + kit.random() * 2;
              const p = targetPoint(target);
              shots.push({
                fromX: target.x,
                fromY: (p.y - kit.top) / Math.max(1, kit.bottom - kit.top),
                toX: 0.5,
                toY: 1,
                progress: 0,
                duration: 2,
                enemy: true,
              });
            }
          }
        }
        for (let i = shots.length - 1; i >= 0; i -= 1) {
          const shot = shots[i];
          if (!shot) continue;
          shot.progress += dt / shot.duration;
          if (shot.progress < 1) continue;
          shots.splice(i, 1);
          if (shot.enemy) {
            if (!ducking) {
              snow = 1;
              opts.sfx('splash');
            } else opts.sfx('pickup');
            continue;
          }
          const x = shot.toX * kit.width;
          const y = kit.top + shot.toY * (kit.bottom - kit.top);
          const target = targets.find((candidate) => {
            const p = targetPoint(candidate);
            return candidate.visible && Math.abs(p.x - x) <= 34 && Math.abs(p.y - y) <= 32;
          });
          if (target) {
            hits += 1;
            target.cheer = 0.6;
            target.visible = false;
            target.timer = 0.65;
            kit.live(hits);
            opts.sfx('coin');
          } else opts.sfx('splash');
        }
      },
      draw: () => {
        const { ctx, width, height, top, bottom } = kit;
        ctx.fillStyle = '#b5e3f5';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#edfaff';
        ctx.fillRect(0, top + 70, width, height);
        for (let i = 0; i < 15; i += 1) {
          const x = ((i * 83 + kit.elapsed * 7) % (width + 12)) - 6;
          const y = top + ((i * 39 + kit.elapsed * 19) % Math.max(1, bottom - top));
          paintText(ctx, '❄', x, y, 15, '#fff');
        }
        for (const target of targets) {
          const p = targetPoint(target);
          if (target.visible) {
            paintText(ctx, '⛄', p.x, p.y, 53);
            ctx.fillStyle = enemyColor;
            ctx.fillRect(p.x - 19, p.y - 27, 38, 12);
            ctx.beginPath();
            ctx.arc(p.x, p.y - 26, 17, Math.PI, 0);
            ctx.fill();
          }
          ctx.fillStyle = '#d1edf8';
          ctx.fillRect(p.x - 62, p.y + 26, 124, 28);
          ctx.strokeStyle = '#91bcd2';
          ctx.lineWidth = 2;
          ctx.strokeRect(p.x - 62, p.y + 26, 124, 28);
          if (target.cheer > 0) paintText(ctx, '¡Plaf! 😄', p.x, p.y - 24, 22, '#24506a');
        }
        for (const shot of shots) {
          const progress = Math.min(1, shot.progress);
          const x = (shot.fromX + (shot.toX - shot.fromX) * progress) * width;
          const y = top + (shot.fromY + (shot.toY - shot.fromY) * progress) * (bottom - top)
            - Math.sin(progress * Math.PI) * (shot.enemy ? 34 : 65);
          ctx.fillStyle = '#fff';
          ctx.strokeStyle = shot.enemy ? enemyColor : '#8db7cc';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y, shot.enemy ? 8 + progress * 13 : 10 - progress * 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (shot.enemy) paintText(ctx, '↓', x, y - 22, 23, enemyColor);
        }
        if (!ducking) {
          paintText(ctx, '🙂', width / 2, bottom - 9, 36);
          ctx.fillStyle = ownColor;
          ctx.fillRect(width / 2 - 19, bottom - 33, 38, 10);
        }
        ctx.fillStyle = '#e5f6ff';
        ctx.fillRect(0, bottom + 9, width, height - bottom);
        ctx.strokeStyle = '#92b9d1';
        ctx.beginPath();
        ctx.moveTo(0, bottom + 9);
        ctx.lineTo(width, bottom + 9);
        ctx.stroke();
        paintText(ctx, ducking ? '¡A cubierto!' : 'Toca los muñecos cuando asomen',
          width / 2, top + 12, 18, '#24506a');
        if (snow > 0) {
          ctx.save();
          ctx.globalAlpha = snow * 0.8;
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, top + 30, width, bottom - top - 30);
          ctx.restore();
          paintText(ctx, '¡Un copo en la nariz! 😄', width / 2,
            top + (bottom - top) / 2, 25, '#37627c');
        }
      },
      result: () => ({
        score: hits,
        medal: medalFor(hits, 10, 18, 26),
        summary: `${hits} aciertos entre risas y nieve`,
      }),
    };
  });
