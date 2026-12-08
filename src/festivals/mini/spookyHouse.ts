import type { MiniGame } from './types';
import { medalFor, paintText, runMini } from './kit';

interface Ghost {
  x: number;
  y: number;
  found: boolean;
}

export const playSpookyHouse: MiniGame = (opts) =>
  runMini(opts, 'spookyHouse', 'La casa de las risas', 75, (kit) => {
    const rooms: Ghost[][] = Array.from({ length: 4 }, () =>
      Array.from({ length: 3 }, (_, i) => ({
        x: 0.2 + i * 0.28 + (kit.random() - 0.5) * 0.08,
        y: 0.32 + kit.random() * 0.35,
        found: false,
      })),
    );
    let room = 0;
    let found = 0;
    let lightX = 0.5;
    let lightY = 0.5;
    let greeting = 0;
    let greetingX = 0;
    let greetingY = 0;

    const currentRoom = (): Ghost[] => rooms[room] ?? [];
    const open = (): boolean => currentRoom().every((ghost) => ghost.found);
    const nextRoom = (): void => {
      if (!open()) return;
      if (room >= 3) {
        kit.finish();
        return;
      }
      room += 1;
      opts.sfx('bell');
    };
    const door = kit.button('Pasar', 'pasar', 'right', nextRoom);
    door.hidden = true;

    const point = (ghost: Ghost): { x: number; y: number } => ({
      x: ghost.x * kit.width,
      y: kit.top + ghost.y * (kit.bottom - kit.top),
    });

    return {
      pointer: (x, y, pressed) => {
        lightX = x / kit.width;
        lightY = (y - kit.top) / Math.max(1, kit.bottom - kit.top);
        if (!pressed) return;
        for (const ghost of currentRoom()) {
          if (ghost.found) continue;
          const p = point(ghost);
          if (Math.abs(p.x - x) <= 31 && Math.abs(p.y - y) <= 31) {
            ghost.found = true;
            found += 1;
            greeting = 1;
            greetingX = p.x;
            greetingY = p.y;
            kit.live(found);
            opts.sfx('gift');
            if (found === 12) kit.finish();
            break;
          }
        }
      },
      update: (dt) => {
        greeting = Math.max(0, greeting - dt);
        door.hidden = !open();
      },
      draw: () => {
        const { ctx, width, height, top, bottom } = kit;
        const span = bottom - top;
        const x = lightX * width;
        const y = top + lightY * span;
        const radius = Math.max(74, Math.min(100, span * 0.48));

        const furnishings = (): void => {
          ctx.fillStyle = ['#71508d', '#745498', '#66508c', '#80538b'][room] ?? '#71508d';
          ctx.fillRect(0, top, width, span);
          ctx.fillStyle = '#b27643';
          ctx.fillRect(0, bottom - 25, width, height - bottom + 25);
          for (let i = 0; i < 3; i += 1) {
            const center = width * (0.2 + i * 0.28);
            ctx.fillStyle = i === 1 ? '#84572f' : '#a567b0';
            ctx.fillRect(center - 44, top + 34, 88, Math.max(72, span - 65));
            paintText(ctx, i === 0 ? '🎀' : i === 1 ? '🚪' : '🖼️',
              center, top + 45, 28);
          }
          for (const ghost of currentRoom()) {
            const p = point(ghost);
            if (!ghost.found) paintText(ctx, '👻', p.x, p.y, 44);
            else paintText(ctx, '🍬', p.x, p.y, 27);
          }
        };

        ctx.fillStyle = '#261637';
        ctx.fillRect(0, 0, width, height);
        furnishings();
        ctx.fillStyle = '#100a1cec';
        ctx.fillRect(0, top, width, span);
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.clip();
        furnishings();
        ctx.restore();
        ctx.strokeStyle = '#ffe4a1';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.stroke();

        for (let i = 0; i < 2; i += 1) {
          const batX = ((kit.elapsed * (43 + i * 12) + i * width * 0.5) % (width + 60)) - 30;
          paintText(ctx, '🦇', batX, top + 27 + Math.sin(kit.elapsed * 2 + i) * 12, 27);
          paintText(ctx, '♡', batX, top + 12, 12, '#ffc8e5');
        }
        if (greeting > 0) {
          paintText(ctx, '¡Bu! jijí 🍬', greetingX,
            Math.max(top + 50, greetingY - 36), 23, '#ffdb8d');
        }
        paintText(ctx, `Habitación ${room + 1} de 4 · ${currentRoom().filter((g) => g.found).length}/3`,
          width / 2, top + 14, 18, '#ffd79c');
        paintText(ctx, open() ? '¡Puerta abierta! Toca Pasar' : 'Mueve la luz y toca los fantasmitas',
          width / 2, height - 31, 19, '#ffd79c');
      },
      result: () => ({
        score: found + Math.floor(kit.remaining / 5),
        medal: medalFor(found, 6, 9, 12),
        summary: `${found} fantasmitas y ${Math.floor(kit.remaining / 5)} puntos de tiempo`,
      }),
    };
  });
