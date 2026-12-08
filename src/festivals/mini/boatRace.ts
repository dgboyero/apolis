import type { MiniGame } from './types';
import { paintText, runMini } from './kit';

interface RiverItem {
  distance: number;
  lane: number;
  type: 'log' | 'buoy' | 'current';
  passed: boolean;
}

export const playBoatRace: MiniGame = (opts) =>
  runMini(opts, 'boatRace', 'Remando por el río', 90, (kit) => {
    let distance = 0;
    let speed = 3.5;
    let lane = 0.5;
    let drift = 0;
    let previousSide = -1;
    let lastStroke = -1;
    let hint = 'Alterna los dos remos';
    const rivals = [
      { name: 'Pato Remolino', lane: 0.25, distance: 0, speed: 7.1, finish: Infinity },
      { name: 'Capitana Ola', lane: 0.5, distance: 0, speed: 8.0, finish: Infinity },
      { name: 'Tito Velero', lane: 0.75, distance: 0, speed: 6.4, finish: Infinity },
    ];
    const items: RiverItem[] = Array.from({ length: 38 }, (_, i) => ({
      distance: 25 + i * 16,
      lane: 0.15 + kit.random() * 0.7,
      type: i % 4 === 0 ? 'current' : i % 2 ? 'log' : 'buoy',
      passed: false,
    }));
    const stroke = (side: number): void => {
      if (kit.elapsed - lastStroke < 0.1) return;
      lastStroke = kit.elapsed;
      if (previousSide !== side) {
        speed = Math.min(13, speed + 1.15);
        drift *= 0.5;
        opts.sfx('splash');
      } else {
        drift += side === 0 ? 0.12 : -0.12;
        speed = Math.min(13, speed + 0.25);
      }
      previousSide = side;
    };
    kit.button('Remo izq.', 'izq', 'left', () => stroke(0));
    kit.button('Remo der.', 'der', 'right', () => stroke(1));
    const place = (): number => 1 + rivals.filter((rival) =>
      distance >= 600 ? rival.finish <= kit.elapsed : rival.distance > distance,
    ).length;

    return {
      update: (dt) => {
        speed = Math.max(2.5, speed - dt * 0.7);
        lane = Math.max(0.09, Math.min(0.91, lane + drift * dt));
        drift *= Math.exp(-dt * 1.5);
        distance = Math.min(600, distance + speed * dt);
        for (const rival of rivals) {
          if (rival.distance >= 600) continue;
          rival.distance = Math.min(600,
            rival.distance + (rival.speed + Math.sin(kit.elapsed * 0.8 + rival.lane * 9) * 0.6) * dt);
          if (rival.distance >= 600) rival.finish = kit.elapsed;
        }
        for (const item of items) {
          if (item.passed || item.distance > distance) continue;
          item.passed = true;
          if (Math.abs(item.lane - lane) > 0.11) continue;
          if (item.type === 'current') {
            speed = Math.min(14, speed + 3);
            hint = '¡La corriente ayuda!';
            opts.sfx('jump');
          } else {
            speed = Math.max(2.5, speed * 0.55);
            hint = '¡Un pequeño atasco!';
            opts.sfx('splash');
          }
        }
        kit.live(distance);
        if (distance >= 600) kit.finish();
      },
      draw: () => {
        const { ctx, width, height, top, bottom } = kit;
        ctx.fillStyle = '#75ba69';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#40a9d2';
        ctx.fillRect(width * 0.06, top, width * 0.88, bottom - top + 12);
        const riverHeight = bottom - top;
        const playerY = bottom - 25;
        const yFor = (meters: number): number => playerY - (meters - distance) * riverHeight / 100;
        ctx.strokeStyle = '#b4f1ff88';
        for (let i = 0; i < 10; i += 1) {
          const y = top + ((i * 34 + distance * 3) % Math.max(1, riverHeight));
          ctx.beginPath();
          ctx.moveTo(width * 0.12, y);
          ctx.lineTo(width * 0.88, y);
          ctx.stroke();
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, top, width, riverHeight + 8);
        ctx.clip();
        for (const item of items) {
          const y = yFor(item.distance);
          if (y < top - 30 || y > bottom + 30) continue;
          paintText(ctx, item.type === 'log' ? '🪵' : item.type === 'buoy' ? '🛟' : '⬇',
            item.lane * width, y, 32, '#eeff87');
        }
        const boat = (x: number, meters: number, name: string, ghost: boolean): void => {
          const actualY = yFor(meters);
          const y = Math.max(top + 43, Math.min(bottom - 12, actualY));
          ctx.globalAlpha = ghost ? 0.45 : 1;
          paintText(ctx, '🛶', x * width, y, 35);
          paintText(ctx, name, x * width, y - 27, 13, '#07354c');
          ctx.globalAlpha = 1;
        };
        for (const rival of rivals) boat(rival.lane, rival.distance, rival.name, false);
        if (opts.coop) {
          opts.others().forEach((other, index) => {
            boat(0.15 + (index % 6) * 0.14, other.live, other.name, true);
          });
        }
        boat(lane, distance, 'Tú', false);
        const finishY = yFor(600);
        ctx.fillStyle = '#fff';
        ctx.fillRect(width * 0.06, finishY, width * 0.88, 8);
        paintText(ctx, 'META', width / 2, finishY - 15, 20, '#102638');
        ctx.restore();
        paintText(ctx, `${Math.floor(distance)} / 600 m · Puesto ${place()}`,
          width / 2, height - 36, 20);
        paintText(ctx, hint, width / 2, top + 13, 17, '#103a4e');
      },
      result: () => {
        const rank = place();
        const bonus = distance >= 600 ? Math.floor(kit.remaining) : 0;
        return {
          score: (rank === 1 ? 100 : rank === 2 ? 70 : rank === 3 ? 50 : 30) + bonus,
          medal: rank === 1 ? 3 : rank === 2 ? 2 : rank === 3 ? 1 : 0,
          summary: `Puesto ${rank} · ${Math.floor(distance)} metros · ${bonus} puntos de tiempo`,
        };
      },
    };
  });
