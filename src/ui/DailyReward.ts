import type { Inventory, InventoryItem } from './Inventory';
import { Block } from '../world/blocks';
import { itemEmoji, itemName } from '../economy/Items';

// Regalo del día: la primera vez que se juega cada día, David o Juncal dan monedas y algo útil.
// Si se juega días seguidos el regalo crece hasta el día 7. Si se salta un día vuelve al día 1.
const KEY = 'apolis.daily';

interface DailyState {
  last: string; // fecha local AAAA-MM-DD
  streak: number;
}

interface Prize {
  coins: number;
  item: InventoryItem;
  amount: number;
}

const PRIZES: Prize[] = [
  { coins: 10, item: 'apple', amount: 3 },
  { coins: 15, item: 'bread', amount: 2 },
  { coins: 20, item: 'seeds_carrot', amount: 4 },
  { coins: 25, item: Block.IronOre, amount: 3 },
  { coins: 30, item: 'seeds_strawberry', amount: 4 },
  { coins: 40, item: Block.GoldOre, amount: 3 },
  { coins: 60, item: 'armor_chest', amount: 1 },
];

const DAVID_LINES = [
  '¡Buenos días, campeón! Toma, pero no te lo gastes todo en chuches',
  '¡Has vuelto! Te he guardado esto. No se lo digas a mamá',
  'Aquí tienes. ¡Y luego a regar, eh!',
];
const JUNCAL_LINES = [
  '¡Hola, mi vida! Te he preparado un regalito',
  '¡Qué alegría verte, cariño! Toma, para ti',
  '¡Buenos días, tesoro! Esto es por portarte tan bien',
];

function dateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function load(): DailyState | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<DailyState> | null;
    if (s && typeof s.last === 'string' && typeof s.streak === 'number') return { last: s.last, streak: s.streak };
  } catch {
    /* guardado roto: se empieza de cero */
  }
  return null;
}

export class DailyReward {
  // Se arma al pulsar Jugar y sale en cuanto no haya tutorial ni otra cosa delante.
  private armed = false;
  private delay = 0;

  constructor(private readonly inventory: Inventory) {}

  arm(): void {
    this.armed = true;
    this.delay = 1.2;
  }

  update(dt: number, busy: boolean): void {
    if (!this.armed || busy) return;
    if ((this.delay -= dt) > 0) return;
    this.armed = false;
    this.claim();
  }

  // Da el premio si hoy aún no se ha dado. Se guarda en el momento para no darlo dos veces.
  private claim(): void {
    const now = new Date();
    const today = dateKey(now);
    const state = load();
    if (state?.last === today) return;
    const yesterday = dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    const streak = state?.last === yesterday ? Math.min(7, state.streak + 1) : 1;
    try {
      localStorage.setItem(KEY, JSON.stringify({ last: today, streak }));
    } catch {
      return; // sin guardado no se puede saber si ya se dio
    }
    const prize = PRIZES[streak - 1];
    this.inventory.add('coins', prize.coins);
    this.inventory.add(prize.item, prize.amount);
    this.show(streak, prize);
  }

  private show(streak: number, prize: Prize): void {
    injectStyles();
    if (document.pointerLockElement) document.exitPointerLock();
    const david = streak % 2 === 1;
    const lines = david ? DAVID_LINES : JUNCAL_LINES;
    const line = lines[Math.floor(Math.random() * lines.length)];
    const itemIcon = prize.item === Block.GoldOre ? '🥇' : typeof prize.item === 'number' ? '🔩' : itemEmoji(prize.item);

    const overlay = document.createElement('div');
    overlay.className = 'daily-overlay';
    overlay.dataset.daily = '';
    overlay.dataset.dailyDay = String(streak);
    const card = document.createElement('div');
    card.className = 'daily-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Regalo del día');

    const title = document.createElement('h2');
    title.textContent = streak > 1 ? `🎁 ¡Regalo del día! Día ${streak} seguido` : '🎁 ¡Regalo del día!';
    const who = document.createElement('p');
    who.className = 'daily-who';
    who.textContent = `${david ? '👨 David' : '👩 Juncal'}: ${line}`;

    const days = document.createElement('div');
    days.className = 'daily-days';
    for (let d = 1; d <= 7; d++) {
      const dot = document.createElement('span');
      dot.className = d < streak ? 'done' : d === streak ? 'today' : '';
      dot.textContent = d === 7 ? '⭐' : String(d);
      days.appendChild(dot);
    }

    const gifts = document.createElement('div');
    gifts.className = 'daily-gifts';
    const gift = (icon: string, text: string) => {
      const g = document.createElement('div');
      g.innerHTML = `<b>${icon}</b><span></span>`;
      g.querySelector('span')!.textContent = text;
      gifts.appendChild(g);
    };
    gift('🪙', `${prize.coins} monedas`);
    gift(itemIcon, `${itemName(prize.item)} ×${prize.amount}`);

    const hint = document.createElement('p');
    hint.className = 'daily-hint';
    hint.textContent = streak < 7 ? '¡Vuelve mañana y el regalo será más grande!' : '¡Siete días seguidos! Eres un crack';

    const ok = document.createElement('button');
    ok.type = 'button';
    ok.dataset.dailyOk = '';
    ok.textContent = '¡Gracias!';
    const close = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      overlay.remove();
      removeEventListener('keydown', onKey);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape') close(e);
    };
    ok.addEventListener('click', close);
    addEventListener('keydown', onKey);
    // Que tocar el panel no rompa ni ponga bloques detrás.
    overlay.addEventListener('pointerdown', (e) => e.stopPropagation());

    card.append(title, who, days, gifts, hint, ok);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }
}

function injectStyles(): void {
  if (document.getElementById('daily-styles')) return;
  const style = document.createElement('style');
  style.id = 'daily-styles';
  style.textContent = `
    .daily-overlay{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;
      background:rgba(10,20,40,.55);touch-action:none;animation:daily-in .25s ease-out}
    .daily-card{box-sizing:border-box;width:min(92vw,560px);max-height:96vh;overflow:auto;padding:14px 20px 16px;border-radius:24px;
      background:linear-gradient(#fff8e1,#ffe9a8);border:4px solid #f0a500;color:#172234;text-align:center;
      box-shadow:0 10px 30px rgba(0,0,0,.45);font-family:system-ui,sans-serif;animation:daily-pop .35s ease-out}
    .daily-card h2{margin:0 0 6px;font-size:26px}
    .daily-who{margin:0 0 10px;font-size:18px;font-weight:700}
    .daily-days{display:flex;justify-content:center;gap:6px;margin:0 0 10px}
    .daily-days span{width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;
      background:#fff;border:2px solid #d9c27a;font-weight:800;font-size:16px;color:#8a6d1f}
    .daily-days span.done{background:#5cb85c;border-color:#3d8b3d;color:#fff}
    .daily-days span.today{background:#f0a500;border-color:#c07f00;color:#fff;transform:scale(1.2)}
    .daily-gifts{display:flex;justify-content:center;gap:12px;margin:0 0 8px}
    .daily-gifts div{display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:16px;background:#fff;
      border:2px solid #f0a500;font-size:18px;font-weight:700}
    .daily-gifts b{font-size:30px}
    .daily-hint{margin:0 0 10px;font-size:15px}
    .daily-card button{min-width:220px;min-height:64px;padding:8px 28px;border:0;border-radius:18px;background:#205b40;
      color:#fff;font:inherit;font-size:24px;font-weight:800;box-shadow:0 4px 0 #123826;touch-action:manipulation}
    @media (max-height:500px){.daily-card{padding:10px 18px 12px}.daily-card h2{font-size:22px}.daily-who{font-size:16px;margin-bottom:8px}
      .daily-gifts b{font-size:26px}.daily-hint{margin-bottom:8px}}
    @keyframes daily-in{from{opacity:0}}
    @keyframes daily-pop{from{transform:scale(.7);opacity:0}}
  `;
  document.head.appendChild(style);
}
