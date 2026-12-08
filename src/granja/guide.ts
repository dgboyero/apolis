import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { addContextButton } from '../ui/ContextActions';
import type { Family, Speaker } from '../village/Family';
import { createDavidPortrait } from '../village/DavidModel';
import { createJuncalPortrait } from '../village/JuncalModel';
import { Block, BLOCKS } from '../world/blocks';
import { HEIGHT, SIZE_X, SIZE_Z } from '../world/World';
import { CROPS, CROP_TYPES } from '../farm2/Crops';
import { bestPickaxe, HARDNESS } from './mining';
import { SEASONS, seasonOf, dayInSeason } from './seasons';

interface Tip {
  key: string;
  text: string;
  // Si el consejo se puede cumplir, cómo saber que ya lo ha hecho (para regañar con humor si no).
  done?: () => boolean;
  nag?: string;
  ore?: Block;
}

const ORE_VALUE: Array<[Block, string]> = [
  [Block.DiamondOre, '💎 Diamante'], [Block.GoldOre, '🟡 Oro'], [Block.RedOre, '🔴 Piedra roja'],
  [Block.LapisOre, '🔵 Lapislázuli'], [Block.IronOre, '⚪ Hierro'], [Block.CopperOre, '🟠 Cobre'], [Block.CoalOre, '⚫ Carbón'],
];
const SEARCH_R = 3; // trozos de 16 alrededor (unos 50 bloques)

// David y Juncal como guías: consejos según lo que tienes y haces, chivatazos de vetas cercanas
// con una flecha, y riñas con humor si no les haces caso o haces algo peligroso.
export class Guide {
  private readonly askBtn: HTMLButtonElement;
  private readonly arrow: HTMLDivElement;
  private readonly arrowIcon: HTMLSpanElement;
  private readonly arrowText: HTMLSpanElement;
  private target: { x: number; y: number; z: number; label: string; ttl: number } | null = null;
  private lastTip = '';
  private readonly said = new Map<string, number>();
  private pending: { tip: Tip; since: number; nagged: boolean } | null = null;
  private autoTimer = 70;
  private dangerCooldown = 20;
  private nightCooldown = 30;
  private checkTimer = 0;
  private clock = 0;
  // Búsqueda de vetas por trozos, unos pocos por frame y solo cuando se pide.
  private search: { cx: number; cz: number; queue: Array<[number, number]>; found: Map<Block, [number, number, number, number]>; then: (f: Map<Block, [number, number, number, number]>) => void } | null = null;

  constructor(private readonly ctx: GameContext, private readonly family: Family, private readonly closeBackpack: () => void) {
    this.askBtn = document.createElement('button');
    this.askBtn.type = 'button';
    this.askBtn.id = 'btn-advice';
    this.askBtn.textContent = '💬 Pedir consejo';
    Object.assign(this.askBtn.style, {
      display: 'none', minWidth: '176px', minHeight: '56px', padding: '0 18px', borderRadius: '14px',
      border: '2px solid #fff', background: '#0f766e', color: '#fff', fontSize: '18px', fontWeight: '700', cursor: 'pointer',
    });
    this.askBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.ask(this.nearest());
    });
    addContextButton(ctx.hud, this.askBtn);

    this.arrow = document.createElement('div');
    this.arrow.id = 'guide-arrow';
    Object.assign(this.arrow.style, {
      position: 'absolute', top: '186px', left: '12px', display: 'none', alignItems: 'center', gap: '8px',
      padding: '4px 12px 4px 6px', borderRadius: '18px', background: 'rgba(15,118,110,.9)', border: '2px solid #fff', color: '#fff',
      fontWeight: '800', fontSize: '16px', pointerEvents: 'none', zIndex: '11',
    });
    this.arrowIcon = document.createElement('span');
    this.arrowIcon.textContent = '⬆';
    Object.assign(this.arrowIcon.style, { display: 'inline-block', fontSize: '28px', lineHeight: '1', transition: 'transform .1s linear' });
    this.arrowText = document.createElement('span');
    this.arrow.append(this.arrowIcon, this.arrowText);
    ctx.hud.append(this.arrow);

    addEventListener('apolis-guide', (e) => {
      const d = (e as CustomEvent<{ kind: string; tier: number }>).detail;
      if (d?.kind === 'needPick') this.family.advise(this.howToPick(d.tier));
    });
    ctx.dayNight.onNewDay((day) => {
      if (dayInSeason(day) !== 1) return;
      const s = seasonOf(day);
      setTimeout(() => this.family.advise(`¡Ya es ${SEASONS[s].name.toLowerCase()} ${SEASONS[s].emoji}! ${this.seasonCrops(s)}`, 'Juncal', true), 2500);
    });
  }

  // Botón del walkie dentro de la mochila.
  walkieButton(): HTMLElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'apolis-economy-button';
    btn.id = 'btn-walkie';
    btn.textContent = '📻 Walkie: pedir consejo a David y Juncal';
    // Retratos pixelados de David y Juncal al lado del walkie.
    const juncal = createJuncalPortrait(26);
    juncal.style.marginRight = '6px';
    btn.prepend(createDavidPortrait(26), juncal);
    btn.dataset.focusKey = 'walkie';
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', () => {
      this.closeBackpack();
      setTimeout(() => this.ask(), 50);
    });
    return btn;
  }

  private nearest(): Speaker | undefined {
    const p = this.ctx.player.pos;
    const d = this.family.positionOf('David').distanceTo(p), j = this.family.positionOf('Juncal').distanceTo(p);
    return d < 4.5 || j < 4.5 ? (d <= j ? 'David' : 'Juncal') : undefined;
  }

  // Elige el consejo más útil ahora mismo, sin repetir el último.
  ask(speaker?: Speaker): void {
    const tips = this.tips();
    const fresh = tips.filter((t) => t.key !== this.lastTip);
    // Prioridad al primero, pero sin repetir lo mismo muy seguido.
    const tip = fresh.find((t) => (this.said.get(t.key) ?? -999) < this.clock - 60) ?? fresh[0] ?? tips[0];
    if (!tip) return;
    this.give(tip, speaker, true);
  }

  private give(tip: Tip, speaker: Speaker | undefined, force: boolean): boolean {
    if (tip.ore !== undefined) {
      this.findVein(tip.ore, speaker, force);
      return true;
    }
    if (!this.family.advise(tip.text, speaker, force)) return false;
    this.lastTip = tip.key;
    this.said.set(tip.key, this.clock);
    if (tip.done && !this.pending) this.pending = { tip, since: this.clock, nagged: false };
    return true;
  }

  private howToPick(tier: number): string {
    return [
      '',
      'Haz un pico de madera: tronco, tablones, palos y a la mesa 🛠️',
      'Pico de piedra: 3 de piedra y 2 palos, en la mesa 🛠️',
      'Pico de cobre: funde 3 de cobre en el horno 🔥 y llévalos a la mesa con 2 palos',
      'Pico de hierro: funde 3 de hierro en el horno 🔥 y a la mesa con 2 palos',
      'Pico de diamante: 3 diamantes y 2 palos en la mesa',
    ][tier] ?? 'Mejora tu pico en la mesa 🛠️';
  }

  private seasonCrops(s: number): string {
    if (s === 3) return 'En invierno fuera no crece nada: planta en macetas 🪴';
    const list = CROP_TYPES.filter((t) => CROPS[t].seasons.includes(s)).map((t) => CROPS[t].emoji).join(' ');
    return `Ahora crecen ${list}`;
  }

  private tips(): Tip[] {
    const inv = this.ctx.inventory;
    const c = (i: Block | string) => inv.count(i);
    const pick = bestPickaxe(inv);
    const season = seasonOf(this.ctx.dayNight.day);
    const out: Tip[] = [];
    if (pick.tier === 0) out.push({ key: 'pick1', text: this.howToPick(1), done: () => bestPickaxe(inv).tier >= 1, nag: '¿Y ese pico? ¡Que te veo picando con las uñas!' });
    if (pick.tier === 1) out.push({ key: 'pick2', text: this.howToPick(2), done: () => bestPickaxe(inv).tier >= 2, nag: '¡Sigues con el pico de madera! La piedra no muerde, ¿eh?' });
    if (c(Block.CopperOre) + c(Block.IronOre) + c(Block.GoldOre) > 0 && c(Block.Furnace) === 0 && c('copper_ingot') + c('iron_ingot') === 0) {
      out.push({ key: 'furnace', text: 'Haz un horno 🔥 con 8 de piedra en la mesa. Ahí se funden los minerales', done: () => c(Block.Furnace) > 0 || c('copper_ingot') > 0, nag: '¡Ese mineral en la mochila no se funde solo! Haz el horno' });
    }
    if ((c(Block.CopperOre) > 0 || c(Block.IronOre) > 0) && c(Block.CoalOre) === 0) out.push({ key: 'coal', text: 'Para fundir necesitas carbón ⚫. Búscalo en las cuevas, sale mucho' });
    if (c(Block.CopperOre) > 0 && c(Block.CoalOre) > 0) out.push({ key: 'smelt', text: 'Junto al horno, abre la mochila y pulsa Fundir: mineral y carbón dan un lingote' });
    if (c('copper_ingot') >= 3 && pick.tier < 3) out.push({ key: 'pick3', text: '¡Tienes lingotes de cobre! Haz el pico de cobre en la mesa: saca oro', done: () => bestPickaxe(inv).tier >= 3, nag: '¿Guardas los lingotes de adorno? ¡Haz el pico de cobre!' });
    if (c('iron_ingot') >= 3 && pick.tier < 4) out.push({ key: 'pick4', text: '¡Hierro! Con 3 lingotes y 2 palos tienes pico de hierro. Con él salen diamantes', done: () => bestPickaxe(inv).tier >= 4, nag: '¡Ese hierro está muerto de risa! Pico de hierro, ¡ya!' });
    if (c(Block.DiamondOre) >= 3 && pick.tier < 5) out.push({ key: 'pick5', text: '¡3 diamantes! Haz el pico de diamante, el mejor de todos', done: () => bestPickaxe(inv).tier >= 5 });
    if (c('copper_ingot') >= 6 && c('copper_armor') + c('iron_armor') + c('diamond_armor') === 0) out.push({ key: 'armor', text: 'Con 6 lingotes haces una armadura entera en la mesa. ¡Protege mucho!' });
    if (c('copper_ingot') >= 2 && c('iron_ingot') >= 1 && c(Block.Sprinkler) === 0) out.push({ key: 'sprinkler', text: 'Un aspersor (2 de cobre y 1 de hierro) riega solo cada mañana. ¡Adiós regadera!' });
    if (c('copper_ingot') >= 3 && c('copper_can') === 0) out.push({ key: 'can', text: 'Regadera de cobre: 3 lingotes de cobre. Riega 9 casillas de golpe' });
    if (c('geode') > 0) out.push({ key: 'geode', text: 'Tienes geodas 🪨. Ábrelas en la aldea, ¡llevan sorpresa!' });
    const sellables = [Block.CoalOre, Block.CopperOre, Block.IronOre, Block.GoldOre, Block.LapisOre, Block.RedOre, Block.DiamondOre].some((b) => c(b) > 4) || c('egg') + c('milk') > 3;
    if (sellables) out.push({ key: 'sell', text: 'Lo que te sobre, a la caja de venta del corral. Pagan por la mañana' });
    out.push({ key: 'season', text: `Es ${SEASONS[season].name.toLowerCase()} ${SEASONS[season].emoji}. ${this.seasonCrops(season)}` });
    if (c('fishing_rod') === 0) out.push({ key: 'rod', text: 'Con 3 palos haces una caña 🎣. Ponte junto al agua y pulsa Pescar' });
    else out.push({ key: 'fish', text: this.ctx.dayNight.isNight ? 'De noche pica el pez luna 🌙. ¡A pescar!' : 'Cada estación tiene sus peces. ¡Prueba a pescar!' });
    out.push({ key: 'board', text: 'Mira el tablón 📋 de la aldea: los vecinos pagan bien por sus encargos' });
    out.push({ key: 'friends', text: 'Regala cosas a los vecinos 🎁. Con más corazones, mejores premios' });
    if (c(Block.Torch) === 0) out.push({ key: 'torch', text: 'Antorchas: 1 de carbón y 1 palo dan 4. Llévalas a las cuevas' });
    // Chivatazo de una veta cercana: del mejor mineral que puedas picar.
    const best = ORE_VALUE.find(([b]) => (HARDNESS[b]?.tier ?? 0) <= pick.tier);
    if (best) out.splice(Math.min(2, out.length), 0, { key: 'vein', text: '', ore: best[0] });
    if (this.ctx.places.get('starter_cave') && pick.tier <= 1) out.push({ key: 'cave', text: 'Cerca de la aldea hay una cueva con antorchas. ¡Allí brillan los minerales!' });
    return out;
  }

  // Busca la veta más cercana del mineral pedido (o la mejor que encuentre) por trozos, unos pocos por frame.
  private findVein(ore: Block, speaker: Speaker | undefined, force: boolean): void {
    if (this.search) return;
    const p = this.ctx.player.pos;
    const cx = Math.floor(p.x / 16), cz = Math.floor(p.z / 16);
    const queue: Array<[number, number]> = [];
    for (let dx = -SEARCH_R; dx <= SEARCH_R; dx++) for (let dz = -SEARCH_R; dz <= SEARCH_R; dz++) queue.push([cx + dx, cz + dz]);
    queue.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cz) - Math.hypot(b[0] - cx, b[1] - cz));
    this.search = {
      cx, cz, queue, found: new Map(),
      then: (found) => {
        const pick = bestPickaxe(this.ctx.inventory);
        const order = [ore, ...ORE_VALUE.map(([b]) => b).filter((b) => (HARDNESS[b]?.tier ?? 0) <= pick.tier)];
        const hit = order.map((b) => [b, found.get(b)] as const).find(([, f]) => !!f);
        if (!hit) {
          this.family.advise('Por aquí no veo minerales. Prueba en una cueva o cava hacia abajo', speaker, force);
          return;
        }
        const [b, [x, y, z]] = hit as [Block, [number, number, number, number]];
        const label = ORE_VALUE.find(([o]) => o === b)?.[1] ?? BLOCKS[b].name;
        this.target = { x: x + 0.5, y: y + 0.5, z: z + 0.5, label, ttl: 150 };
        const deep = Math.max(0, Math.round(this.ctx.player.pos.y - y));
        this.family.advise(`Psst... hay ${label.slice(2).toLowerCase()} por allí${deep > 3 ? `, ${deep} bloques más abajo` : ''}. ¡Sigue la flecha!`, speaker, force);
        this.lastTip = 'vein';
        this.said.set('vein', this.clock);
      },
    };
  }

  private stepSearch(): void {
    const s = this.search;
    if (!s) return;
    const w = this.ctx.world;
    const p = this.ctx.player.pos;
    // Dos trozos por frame: 2 x 16 x 16 x 32 lecturas como mucho.
    for (let n = 0; n < 2 && s.queue.length; n++) {
      const [ccx, ccz] = s.queue.shift()!;
      if (ccx < 0 || ccz < 0 || ccx * 16 >= SIZE_X || ccz * 16 >= SIZE_Z) continue;
      for (let x = ccx * 16; x < ccx * 16 + 16; x++)
        for (let z = ccz * 16; z < ccz * 16 + 16; z++)
          for (let y = 1; y < Math.min(HEIGHT, 34); y++) {
            const b = w.get(x, y, z);
            if (!HARDNESS[b] || b === Block.Stone || b === Block.DungeonBrick || b === Block.Furnace) continue;
            const d = (x - p.x) ** 2 + (y - p.y) ** 2 * 2 + (z - p.z) ** 2;
            const prev = s.found.get(b);
            if (!prev || d < prev[3]) s.found.set(b, [x, y, z, d]);
          }
    }
    if (s.queue.length === 0) {
      this.search = null;
      s.then(s.found);
    }
  }

  update(dt: number, blocked: boolean): void {
    this.clock += dt;
    this.stepSearch();
    this.updateArrow(dt);
    if ((this.checkTimer -= dt) > 0) return;
    this.checkTimer = 0.5;
    this.askBtn.style.display = !blocked && this.nearest() ? 'block' : 'none';
    if (blocked) return;
    this.watchDanger(0.5);
    // Consejo espontáneo de vez en cuando, si la familia no está hablando.
    if ((this.autoTimer -= 0.5) <= 0) {
      const tips = this.tips().filter((t) => !t.ore && (this.said.get(t.key) ?? -999) < this.clock - 240);
      if (tips[0] && this.give(tips[0], undefined, false)) this.autoTimer = 120 + Math.random() * 60;
      else this.autoTimer = 20;
    }
    // Si no ha seguido el consejo en 4 minutos, riña con humor y luego vuelve a ayudar.
    const pend = this.pending;
    if (pend) {
      if (pend.tip.done?.()) {
        this.pending = null;
        this.family.advise('¡Así me gusta! Lo has hecho genial', undefined, false);
      } else if (!pend.nagged && this.clock - pend.since > 240 && pend.tip.nag) {
        if (this.family.advise(pend.tip.nag, 'David', true)) {
          pend.nagged = true;
          setTimeout(() => this.family.advise(`Venga, que te ayudo: ${pend.tip.text}`, 'Juncal', true), 5500);
        }
      } else if (pend.nagged && this.clock - pend.since > 600) {
        this.pending = null;
      }
    }
  }

  private watchDanger(dt: number): void {
    this.dangerCooldown -= dt;
    this.nightCooldown -= dt;
    const { player, world, inventory, dayNight, health } = this.ctx;
    const x = Math.floor(player.pos.x), y = Math.floor(player.pos.y), z = Math.floor(player.pos.z);
    // Bajo tierra: sin cielo encima y por debajo del nivel del mar.
    if (this.dangerCooldown <= 0 && y < 11 && world.surfaceHeight(x, z) > y + 3 && inventory.count(Block.Torch) === 0 && !inventory.creative) {
      if (this.family.advise('¡Ahí abajo y sin antorchas! Haz unas con carbón y un palo, que no se ve nada', 'David', true)) this.dangerCooldown = 150;
    }
    if (this.nightCooldown <= 0 && dayNight.isNight && health.armor === 0 && world.surfaceHeight(x, z) <= y + 1 && this.ctx.settings.difficulty !== 'peaceful') {
      const near = this.ctx.places.get('village');
      if (!near || Math.hypot(near.x - player.pos.x, near.z - player.pos.z) > 25) {
        if (this.family.advise('¡De noche y sin armadura! Que salen bichos, ¡a casa o ponte algo!', 'Juncal', true)) this.nightCooldown = 200;
      }
    }
  }

  private updateArrow(dt: number): void {
    const t = this.target;
    if (!t) {
      this.arrow.style.display = 'none';
      return;
    }
    t.ttl -= dt;
    const p = this.ctx.player.pos;
    const dx = t.x - p.x, dz = t.z - p.z;
    const dist = Math.hypot(dx, dz, t.y - p.y);
    // Si ya lo ha picado (o está al lado) o pasa mucho rato, se quita.
    const still = HARDNESS[this.ctx.world.get(Math.floor(t.x), Math.floor(t.y), Math.floor(t.z))];
    if (t.ttl <= 0 || dist < 2.2 || !still) {
      this.target = null;
      return;
    }
    const dir = this.ctx.player.lookDir();
    const f = new THREE.Vector2(dir.x, dir.z).normalize();
    // Derecha de la cámara: (-fz, fx).
    const rx = dx * -f.y + dz * f.x;
    const fz = dx * f.x + dz * f.y;
    const angle = Math.atan2(rx, fz);
    const dy = Math.round(t.y - p.y);
    this.arrowIcon.style.transform = `rotate(${angle}rad)`;
    this.arrowText.textContent = `${t.label} ${Math.round(dist)} m${dy < -2 ? ' ⬇' : dy > 2 ? ' ⬆' : ''}`;
    this.arrow.style.display = 'flex';
  }
}
