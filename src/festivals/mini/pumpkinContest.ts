import type { MiniGame } from './types';
import { medalFor, paintText, runMini } from './kit';

interface Need {
  x: number;
  y: number;
  kind: number;
  life: number;
}

export const playPumpkinContest: MiniGame = (opts) =>
  runMini(opts, 'pumpkinContest', 'La gran calabaza', 45, (kit) => {
    const needs: Need[] = [];
    const icons = ['💧', '☁️', '🐞', '🌱'];
    const labels = ['¡Agua fresca!', '¡Vuelve el sol!', '¡Hasta luego, bichito!', '¡Abono rico!'];
    let weight = 0;
    let streak = 0;
    let next = 0.4;
    let message = 'Toca lo que necesita tu calabaza';
    let messageTime = 0;
    let sparkle = 0;

    const position = (need: Need): { x: number; y: number } => ({
      x: kit.width * need.x,
      y: kit.top + 48 + need.y * Math.max(1, kit.bottom - kit.top - 91),
    });

    return {
      pointer: (x, y, pressed) => {
        if (!pressed) return;
        let selected = -1;
        for (let i = needs.length - 1; i >= 0; i -= 1) {
          const need = needs[i];
          if (!need) continue;
          const point = position(need);
          if (Math.abs(x - point.x) <= 31 && Math.abs(y - point.y) <= 31) {
            selected = i;
            break;
          }
        }
        if (selected < 0) return;
        const need = needs.splice(selected, 1)[0];
        if (!need) return;
        streak += 1;
        const gain = 12 + Math.min(8, streak);
        weight += gain;
        sparkle = 0.55;
        messageTime = 1.1;
        message = `${labels[need.kind] ?? '¡Muy bien!'} +${gain} kg · Racha ${streak}`;
        kit.live(weight);
        opts.sfx(streak % 5 === 0 ? 'levelup' : 'pickup');
      },
      update: (dt) => {
        sparkle = Math.max(0, sparkle - dt);
        messageTime = Math.max(0, messageTime - dt);
        next -= dt;
        if (next <= 0) {
          next += 1 + kit.random();
          let x = 0.2 + kit.random() * 0.6;
          let y = kit.random();
          for (let attempt = 0; attempt < 12; attempt += 1) {
            const candidate: Need = { x, y, kind: 0, life: 3 };
            const point = position(candidate);
            if (needs.every((need) => {
              const other = position(need);
              return Math.hypot(point.x - other.x, point.y - other.y) > 72;
            })) break;
            x = 0.15 + kit.random() * 0.7;
            y = kit.random();
          }
          needs.push({ x, y, kind: Math.floor(kit.random() * 4), life: 3 });
        }
        for (let i = needs.length - 1; i >= 0; i -= 1) {
          const need = needs[i];
          if (!need) continue;
          need.life -= dt;
          if (need.life <= 0) {
            needs.splice(i, 1);
            streak = 0;
          }
        }
      },
      draw: () => {
        const { ctx, width, height, top, bottom } = kit;
        ctx.fillStyle = '#b9e8ed';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#84ba5b';
        ctx.fillRect(0, top + (bottom - top) * 0.72, width, height);
        paintText(ctx, '☀️', width - 65, top + 48, 48);
        const size = Math.min((bottom - top) * 0.8, 82 + weight * 0.13);
        paintText(ctx, '🎃', width / 2, top + (bottom - top) * 0.58, size);
        if (sparkle > 0) paintText(ctx, '✨', width / 2 + size * 0.45, top + 50, 36);
        for (const need of needs) {
          const point = position(need);
          ctx.fillStyle = '#fff9df';
          ctx.beginPath();
          ctx.arc(point.x, point.y, 30, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = need.life < 1 ? '#df7048' : '#549d67';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(point.x, point.y, 29, -Math.PI / 2,
            -Math.PI / 2 + Math.PI * 2 * need.life / 3);
          ctx.stroke();
          paintText(ctx, icons[need.kind] ?? '🌱', point.x, point.y, 34);
        }
        paintText(ctx, messageTime > 0 ? message : 'Toca agua, nube, bichito o abono',
          width / 2, top + 15, 18, '#264d35');
        paintText(ctx, `${weight} kg`, width / 2, height - 35, 29, '#264d35');
      },
      result: () => {
        const grade = Math.max(1, Math.min(10, Math.round(weight / 50)));
        const line = (name: string, mark: number, phrase: string): string =>
          `${name}: ${mark}/10 · ${phrase}`;
        return {
          score: weight,
          medal: medalFor(weight, 150, 300, 450),
          summary: `${weight} kg de calabaza\n` +
            line('Señora Berenjena', grade, weight >= 300 ? '¡Qué hermosura!' : '¡Sigue cuidándola!') + '\n' +
            line('Abuelo Nabo', Math.min(10, grade + 1), '¡Buen trabajo en la huerta!') + '\n' +
            line('Niña Pipa', Math.max(1, grade - 1), '¡Me encanta su forma!'),
        };
      },
    };
  });
