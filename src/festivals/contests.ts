import type { Inventory } from '../ui/Inventory';
import { CROPS, CROP_TYPES } from '../farm2/Crops';
import { inventoryStacks, itemName, itemEmoji, takeFromInventory } from '../economy/Items';
import type { InventoryItem } from '../ui/Inventory';
import { splitQuality } from '../granja/items';
import { seasonOf } from '../granja/seasons';
import { funButton } from '../fun/ui';
import { medalFor, mulberry32 } from './mini/kit';
import type { MiniOpts, MiniResult } from './mini/types';
import { JUDGES, JUDGE_LINES, GIFT_THANKS } from './texts';

// Concurso de cosecha (primavera) e intercambio de regalos (invierno): juegos de botones, sin canvas.

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pick = <T,>(list: readonly T[], rnd: () => number): T => list[Math.floor(rnd() * list.length) % list.length];

interface Entry {
  base: string;
  name: string;
  emoji: string;
  stars: number;
  inSeason: boolean;
}

// Cosechas que tienes (la mejor calidad de cada tipo).
function myCrops(inv: Inventory, day: number): Entry[] {
  const best = new Map<string, number>();
  for (const st of inventoryStacks(inv)) {
    if (typeof st.item !== 'string' || st.amount <= 0) continue;
    const { base, stars } = splitQuality(st.item);
    if (!CROP_TYPES.some((t) => CROPS[t].harvestItem === base)) continue;
    best.set(base, Math.max(best.get(base) ?? 0, stars));
  }
  const season = seasonOf(day);
  return [...best.entries()].map(([base, stars]) => {
    const def = CROP_TYPES.map((t) => CROPS[t]).find((c) => c.harvestItem === base)!;
    return { base, name: def.name, emoji: def.emoji, stars, inSeason: (def.seasons as readonly number[] | undefined)?.includes(season) ?? false };
  });
}

export function playHarvestContest(opts: MiniOpts, inv: Inventory, day: number, borrowedNote: string): Promise<MiniResult> {
  return new Promise((resolve) => {
    const root = opts.root;
    root.dataset.mini = 'harvest';
    const box = el('div', 'fest-sheet');
    root.appendChild(box);
    let entries = myCrops(inv, day);
    let borrowed = false;
    const chosen = new Set<string>();
    const finish = (r: MiniResult) => {
      root.innerHTML = '';
      resolve(r);
    };
    const render = () => {
      box.innerHTML = '';
      const head = el('div', 'fest-head');
      head.append(el('h2', '', '🥕 Concurso de cosecha'));
      const close = funButton('✖', 'fest-x', () => finish({ score: 0, medal: 0, summary: '', quit: true }));
      close.dataset.miniBtn = 'cerrar';
      head.append(close);
      box.append(head);
      if (!entries.length) {
        box.append(el('p', '', 'No llevas cosecha en la mochila. Juncal te presta su cesta para que puedas participar.'));
        const b = funButton('🧺 Usar la cesta de Juncal', 'fun-go', () => {
          const rnd = mulberry32(opts.seed);
          const types = [...CROP_TYPES].sort(() => rnd() - 0.5).slice(0, 3);
          entries = types.map((t) => ({ base: CROPS[t].harvestItem as string, name: CROPS[t].name, emoji: CROPS[t].emoji, stars: 1, inSeason: false }));
          borrowed = true;
          render();
        });
        b.dataset.miniBtn = 'cesta';
        box.append(b);
        return;
      }
      box.append(el('p', '', `Elige hasta 3 cosechas distintas. Los jueces miran la calidad (⭐⭐ plata, ⭐⭐⭐ oro), que sean de la estación y la variedad.${borrowed ? ` ${borrowedNote}` : ''}`));
      const row = el('div', 'fun-row');
      for (const e of entries) {
        const on = chosen.has(e.base);
        const card = el('div', `fun-card mini${on ? ' sel' : ''}`);
        card.append(el('div', 'big', e.emoji), el('b', '', e.name), el('small', '', `${'⭐'.repeat(e.stars)}${e.inSeason ? ' · de temporada' : ''}`));
        const b = funButton(on ? 'Quitar' : 'Elegir', 'fun-go', () => {
          if (on) chosen.delete(e.base);
          else if (chosen.size < 3) chosen.add(e.base);
          render();
        });
        b.dataset.harvestPick = e.base;
        b.disabled = !on && chosen.size >= 3;
        card.append(b);
        row.append(card);
      }
      box.append(row);
      const go = funButton(`👩‍⚖️ Presentar a los jueces (${chosen.size}/3)`, 'fun-go big', () => void judge());
      go.dataset.miniBtn = 'presentar';
      go.disabled = chosen.size === 0;
      box.append(go);
    };
    const judge = async () => {
      const list = entries.filter((e) => chosen.has(e.base));
      let total = 0;
      for (const e of list) total += e.stars * 3 + (e.inSeason ? 1 : 0);
      if (list.length === 3) total += 2;
      const rnd = mulberry32(opts.seed ^ 0x51ed);
      box.innerHTML = '';
      box.append(el('h2', '', '👩‍⚖️ Los jueces prueban tu cosecha...'));
      const show = el('div', 'fun-row');
      box.append(show);
      let score = 0;
      for (const j of JUDGES.slice(0, 3)) {
        opts.sfx('bell');
        await wait(900);
        const note = Math.max(1, Math.min(10, Math.round(total / 3 + (rnd() * 2 - 1))));
        score += note;
        opts.onLive(score);
        const tier = note >= 8 ? JUDGE_LINES.high : note >= 5 ? JUDGE_LINES.mid : JUDGE_LINES.low;
        const card = el('div', 'fun-card mini');
        card.append(el('div', 'big', j.emoji), el('b', '', `${j.name}: ${note}`), el('small', '', pick(tier, rnd)));
        show.append(card);
        opts.sfx(note >= 8 ? 'levelup' : 'coin');
      }
      await wait(700);
      const medal = medalFor(score, 12, 18, 24);
      const next = funButton('Continuar', 'fun-go big', () => finish({ score, medal, summary: `${score} puntos de los jueces` }));
      next.dataset.miniBtn = 'continuar';
      box.append(el('p', 'fest-big', `Total: ${score} de 30 ${['', '🥉', '🥈', '🥇'][medal]}`), next);
    };
    render();
  });
}

// Intercambio de regalos: das una cosa y te llega otra (de un amigo conectado o de los vecinos).
export function playGiftExchange(
  opts: MiniOpts,
  inv: Inventory,
  friends: string[],
  send: (to: string, item: InventoryItem) => void,
): Promise<MiniResult> {
  return new Promise((resolve) => {
    const root = opts.root;
    root.dataset.mini = 'gifts';
    const box = el('div', 'fest-sheet');
    root.appendChild(box);
    const finish = (r: MiniResult) => {
      root.innerHTML = '';
      resolve(r);
    };
    // Regalo para el siguiente en la rueda (por orden de nombre).
    const ring = [...new Set([opts.playerName, ...friends])].sort();
    const to = ring.length > 1 ? ring[(ring.indexOf(opts.playerName) + 1) % ring.length] : null;
    const head = el('div', 'fest-head');
    head.append(el('h2', '', '🎁 Intercambio de regalos'));
    const close = funButton('✖', 'fest-x', () => finish({ score: 0, medal: 0, summary: '', quit: true }));
    close.dataset.miniBtn = 'cerrar';
    head.append(close);
    box.append(head);
    box.append(el('p', '', to
      ? `Envuelve una cosa de tu mochila. Le llegará a ${to} y a ti te llegará el regalo de otro amigo. ¡Y los vecinos te dan las gracias con otro regalo!`
      : 'Envuelve una cosa de tu mochila para los vecinos. Te darán las gracias con otro regalo sorpresa.'));
    const stacks = inventoryStacks(inv).filter((s) => s.item !== 'coins' && s.amount > 0).slice(0, 12);
    if (!stacks.length) box.append(el('p', '', 'Tu mochila está vacía. Recoge algo y vuelve, o regala una flor del puesto.'));
    const row = el('div', 'fun-row');
    const giveFlower = funButton('🌼 Regalar una flor del puesto', 'fun-go', () => void wrap('flower_gift'));
    giveFlower.dataset.giftPick = 'flower';
    if (!stacks.length) box.append(giveFlower);
    for (const st of stacks) {
      const card = el('div', 'fun-card mini');
      const id = typeof st.item === 'string' ? st.item : '';
      card.append(el('div', 'big', typeof st.item === 'string' ? itemEmoji(id) : '🧱'), el('b', '', itemName(st.item)), el('small', '', `Tienes ${st.amount}`));
      const b = funButton('Envolver', 'fun-go', () => void wrap(st.item));
      b.dataset.giftPick = String(st.item);
      card.append(b);
      row.append(card);
    }
    box.append(row);
    const wrap = async (item: InventoryItem | 'flower_gift') => {
      if (item !== 'flower_gift') takeFromInventory(inv, item, 1);
      box.innerHTML = '';
      box.append(el('h2', '', '🎀 Envolviendo...'));
      opts.sfx('gift');
      await wait(900);
      if (to && item !== 'flower_gift') send(to, item);
      else if (to) send(to, 'apple');
      opts.onLive(1);
      const rnd = mulberry32(opts.seed ^ Date.now());
      const coins = 8 + Math.floor(rnd() * 8);
      inv.add('coins', coins);
      const extra = pick(['apple', 'bread', 'geode', 'apple'], rnd);
      inv.add(extra, 1);
      box.append(el('p', 'fest-big', `🎁 ${pick(GIFT_THANKS, rnd)}`), el('p', '', `Los vecinos te dan ${coins} 🪙 y ${itemEmoji(extra)} ${itemName(extra)}.${to ? ` Tu regalo va para ${to}.` : ''}`));
      const next = funButton('Continuar', 'fun-go big', () => finish({ score: 1, medal: to ? 3 : 2, summary: to ? `Regalo para ${to}` : 'Regalo para los vecinos' }));
      next.dataset.miniBtn = 'continuar';
      box.append(next);
    };
  });
}
