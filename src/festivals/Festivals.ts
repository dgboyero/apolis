import * as THREE from 'three';
import type { Fun } from '../fun/Fun';
import type { GameMessage } from '../net/Net';
import type { Family } from '../village/Family';
import type { InventoryItem } from '../ui/Inventory';
import { itemName } from '../economy/Items';
import { addContextButton } from '../ui/ContextActions';
import { VILLAGE_ORIGIN_X, VILLAGE_ORIGIN_Z, VILLAGE_Y } from '../village/Village';
import { profile, saveProfile } from '../fun/FunState';
import { funButton, funToast } from '../fun/ui';
import { unlockName } from '../fun/catalog';
import { FEST_TEXTS, TEAM_NAMES } from './texts';
import { FEST_GAMES, FEST_ORDER, FEST_FURNITURE, TEAM_GAMES, festInfo, type GameId } from './calendar';
import { festProfile, saveFest } from './state';
import { FestDecor, TREE_SLOTS } from './decor';
import { WorldHunt, type HuntKind } from './hunt';
import { injectFestStyles } from './styles';
import type { FestSfx, MiniGame, MiniOpts, MiniOther, MiniResult } from './mini/types';

export interface FestDeps {
  fun: Fun;
  family: () => Family | null;
  play: (s: FestSfx) => void;
  inMainWorld: () => boolean; // fuera de las dimensiones (la aldea está en el mundo principal)
  canPlay: () => boolean; // jugando sin paneles, lucha ni capítulo
}

type FestMood = 'fest_spring' | 'fest_summer' | 'fest_autumn' | 'fest_winter';

interface Remote extends MiniOther {
  g: string;
  s: number;
  at: number;
}

const PRIZE = [2, 10, 20, 35];
const HUNT: Record<HuntKind, { count: number; duration: number; medal: [number, number, number] }> = {
  eggs: { count: 24, duration: 90, medal: [10, 18, 24] },
  candy: { count: 30, duration: 90, medal: [12, 20, 28] },
  tree: { count: 16, duration: 120, medal: [4, 8, 12] },
};

// Minijuegos de pantalla: se cargan solo al jugarlos.
const SCREEN_GAMES: Partial<Record<GameId, () => Promise<MiniGame>>> = {
  fishing: async () => (await import('./mini/fishingContest')).playFishingContest,
  boats: async () => (await import('./mini/boatRace')).playBoatRace,
  pumpkin: async () => (await import('./mini/pumpkinContest')).playPumpkinContest,
  spooky: async () => (await import('./mini/spookyHouse')).playSpookyHouse,
  snowball: async () => (await import('./mini/snowballFight')).playSnowballFight,
};

// Fiestas de la aldea (una por estación, el día 5): calendario en el tablón, aviso de David o Juncal el día antes,
// aldea decorada, música propia, minijuegos con premios y modo cooperativo o por equipos con los conectados.
export class Festivals {
  private readonly panel = document.createElement('div');
  private readonly layer = document.createElement('div');
  private readonly hud = document.createElement('div');
  private readonly festBtn: HTMLButtonElement;
  private readonly joinBtn: HTMLButtonElement;
  private decor: FestDecor | null = null;
  private hunt: WorldHunt | null = null;
  private session: { g: GameId; s: number; team: 0 | 1 | null; coop: boolean } | null = null;
  private readonly remotes = new Map<string, Remote>();
  // Seguridad: cuántos mensajes de cada tipo y jugador se han aceptado en la ventana de tiempo actual.
  private readonly netHits = new Map<string, { n: number; until: number }>();
  private invite: { g: GameId; s: number; from: string; team: 0 | 1 | null; until: number } | null = null;
  private tree = { ed: -1, n: 0 };
  private checkTimer = 0;
  private liveTimer = 0;
  private lastLive = -1;
  private started = false;
  private finishHunt: (() => void) | null = null;
  private openedAt = 0;

  constructor(private readonly deps: FestDeps) {
    injectFestStyles();
    const fun = deps.fun;
    const hud = fun.ctx.hud;
    this.panel.className = 'fun-panel fest-panel';
    this.panel.id = 'fest-panel';
    this.panel.hidden = true;
    this.layer.className = 'fest-layer';
    this.layer.hidden = true;
    this.hud.className = 'fest-hud';
    this.hud.hidden = true;
    for (const el of [this.panel, this.layer]) for (const t of ['pointerdown', 'touchstart'] as const) el.addEventListener(t, (e) => e.stopPropagation());
    document.body.append(this.layer);
    hud.append(this.panel, this.hud);
    this.festBtn = funButton('🎪 Fiesta', 'fun-ctx fest-ctx', () => this.open());
    this.festBtn.dataset.fest = 'open';
    this.festBtn.hidden = true;
    addContextButton(hud, this.festBtn);
    this.joinBtn = funButton('🎪 Unirme', 'fun-ctx fest-ctx join', () => void this.acceptInvite());
    this.joinBtn.dataset.fest = 'join';
    this.joinBtn.hidden = true;
    addContextButton(hud, this.joinBtn);
    // Mundo: adornos del árbol de invierno (va con el guardado del mundo, campos opcionales).
    fun.worldSavers.add((out) => (out.fest = { ed: this.tree.ed, tree: this.tree.n }));
    fun.worldHooks.add((d) => {
      const f = d.fest as { ed?: unknown; tree?: unknown } | undefined;
      this.tree = { ed: typeof f?.ed === 'number' ? f.ed : -1, n: typeof f?.tree === 'number' ? Math.max(0, Math.min(TREE_SLOTS, Math.floor(f.tree))) : 0 };
    });
    fun.incoming.add((id, m) => this.receive(id, m));
    fun.tickers.add((dt) => this.update(dt));
  }

  private get ctx() {
    return this.deps.fun.ctx;
  }

  get isOpen(): boolean {
    return !this.panel.hidden || !this.layer.hidden;
  }

  // Hay una fiesta en marcha con el jugador moviéndose (huevos, caramelos, árbol).
  get inHunt(): boolean {
    return !!this.hunt;
  }

  info() {
    return festInfo(this.ctx.dayNight.day);
  }

  // Música: la de la fiesta el día de la fiesta cerca de la aldea y mientras se juega.
  mood(): FestMood | null {
    const i = this.info();
    if (this.session) return `fest_${i.fest}`;
    if (!i.today || !this.deps.inMainWorld()) return null;
    const p = this.ctx.player.pos;
    return Math.hypot(p.x - VILLAGE_ORIGIN_X - 9, p.z - VILLAGE_ORIGIN_Z - 9) < 34 ? `fest_${i.fest}` : null;
  }

  // Entrada del libro de capítulos: la fiesta de la estación en cualquier momento.
  bookLabel(): string {
    const t = FEST_TEXTS[this.info().fest];
    return `${t.emoji} Fiesta: ${t.name}`;
  }

  // Pestaña «Fiestas» del tablón de la aldea: calendario y próxima fiesta.
  renderBoard(section: HTMLElement, closeBoard: () => void): void {
    const i = this.info();
    const p = document.createElement('p');
    const next = FEST_TEXTS[i.next];
    p.textContent = i.today ? `🎉 ¡Hoy es la ${next.name}! Pulsa «Jugar ahora» o ve a la plaza.` : `Próxima fiesta: ${next.emoji} ${next.name}, dentro de ${i.daysLeft} ${i.daysLeft === 1 ? 'día' : 'días'}. Cada fiesta es el día 5 de su estación.`;
    section.append(p);
    const row = document.createElement('div');
    row.className = 'fest-cal';
    for (const f of FEST_ORDER) {
      const t = FEST_TEXTS[f];
      const card = document.createElement('div');
      card.className = `fest-cal-day${f === i.fest ? ' now' : ''}`;
      card.dataset.festCal = f;
      const medals = FEST_GAMES[f].map((g) => ['▫️', '🥉', '🥈', '🥇'][festProfile.medals[g] ?? 0]).join('');
      card.innerHTML = '';
      const big = document.createElement('b');
      big.textContent = `${t.emoji} ${t.name}`;
      const small = document.createElement('small');
      small.textContent = `${['Primavera', 'Verano', 'Otoño', 'Invierno'][FEST_ORDER.indexOf(f)]}, día 5. ${t.calendar}`;
      const m = document.createElement('span');
      m.textContent = medals;
      card.append(big, small, m);
      row.append(card);
    }
    section.append(row);
    const go = funButton('🎪 Jugar ahora', 'fun-go', () => {
      closeBoard();
      this.open();
    });
    go.dataset.boardFest = '';
    section.append(go);
  }

  start(): void {
    this.started = true;
  }

  // Panel de la fiesta: los minijuegos de la fiesta de la estación.
  open(): void {
    if (this.session) return;
    const i = this.info();
    const t = FEST_TEXTS[i.fest];
    if (document.pointerLockElement) document.exitPointerLock();
    this.openedAt = performance.now();
    this.panel.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'fun-tabs';
    const title = document.createElement('div');
    title.className = 'fest-title';
    title.textContent = `${t.emoji} ${t.name}${i.today ? ' · ¡Hoy!' : ''}`;
    const close = funButton('✖', 'fun-close', () => {
      if (performance.now() - this.openedAt > 450) this.close();
    });
    close.dataset.festClose = '';
    head.append(title, close);
    const body = document.createElement('div');
    body.className = 'fun-body';
    const friends = this.deps.fun.deps.remotePlayers.list().length;
    const intro = document.createElement('p');
    intro.textContent = friends
      ? `Hay ${friends + 1} jugadores: los demás recibirán un aviso para jugar contigo. ${i.today ? '' : 'La fiesta de verdad es el día 5, pero puedes practicar ya.'}`
      : i.today ? 'Elige un juego. Hay premios: monedas, pegatinas y un mueble exclusivo con el oro.' : `Faltan ${i.daysLeft} días para la fiesta. Puedes practicar ya y ganar premios.`;
    body.append(intro);
    const row = document.createElement('div');
    row.className = 'fun-row';
    for (const g of FEST_GAMES[i.fest]) {
      const gt = t.games[g] ?? { title: g, emoji: '🎪', howTo: '' };
      const card = document.createElement('div');
      card.className = 'fun-card';
      const big = document.createElement('div');
      big.className = 'big';
      big.textContent = gt.emoji;
      const name = document.createElement('b');
      name.textContent = `${gt.title} ${['', '🥉', '🥈', '🥇'][festProfile.medals[g] ?? 0]}`;
      const how = document.createElement('small');
      how.textContent = `${gt.howTo}${TEAM_GAMES.has(g) && friends ? ` (por equipos: ${TEAM_NAMES[0]} y ${TEAM_NAMES[1]})` : friends ? ' (juntos, se suma entre todos)' : ''}`;
      const go = funButton('Jugar', 'fun-go', () => {
        // El toque que abrió el panel (libro, tablón) no debe empezar un juego.
        if (performance.now() - this.openedAt < 450) return;
        void this.play(g, (Math.random() * 1e9) >>> 0, null, true);
      });
      go.dataset.festPlay = g;
      card.append(big, name, how, go);
      row.append(card);
    }
    body.append(row);
    const furn = FEST_FURNITURE[i.fest];
    const foot = document.createElement('p');
    foot.textContent = profile.unlocked.includes(furn) ? `Ya tienes el mueble de esta fiesta: ${unlockName(furn)}.` : `Mueble exclusivo con la primera medalla de oro: ${unlockName(furn)}.`;
    body.append(foot);
    this.panel.append(head, body);
    this.panel.hidden = false;
    document.body.classList.add('fun-open');
  }

  close(): void {
    this.panel.hidden = true;
    if (this.layer.hidden) document.body.classList.remove('fun-open');
  }

  // Empieza un minijuego. host = lo empiezo yo (aviso a los demás). team null = elegir solo.
  private async play(g: GameId, seed: number, team: 0 | 1 | null, host: boolean): Promise<void> {
    if (this.session) return;
    const fun = this.deps.fun;
    const net = fun.deps.net;
    const friends = fun.deps.remotePlayers.list().length > 0;
    const isTeam = TEAM_GAMES.has(g) && friends;
    if (isTeam && team === null) team = host ? 0 : this.freeTeam(g, seed);
    if (!isTeam) team = null;
    this.close();
    const hunt = g === 'eggs' || g === 'candy' || g === 'tree';
    if (hunt && !this.deps.inMainWorld()) {
      this.ctx.say('Este juego es en la aldea. Vuelve primero al mundo principal');
      return;
    }
    this.session = { g, s: seed, team, coop: friends };
    this.lastLive = -1;
    if (host && friends) fun.sendEvent({ t: 'funx', fest: 'inv', g, s: seed, n: net.myName || 'Tu amigo' });
    this.sendLive(0, false);
    let result: MiniResult;
    try {
      result = hunt ? await this.playHunt(g as HuntKind, seed) : await this.playScreen(g, seed);
    } catch (err) {
      console.warn('fiesta', err);
      result = { score: 0, medal: 0, summary: '', quit: true };
    }
    this.sendLive(result.score, true);
    const players = 1 + [...this.remotes.values()].filter((r) => r.g === g && r.s === seed).length;
    this.session = null;
    this.layer.hidden = true;
    this.layer.innerHTML = '';
    document.body.classList.remove('fun-open');
    if (!result.quit) this.prize(g, result, players > 1);
  }

  private miniOpts(seed: number): MiniOpts {
    const s = this.session!;
    return {
      root: this.layer,
      seed,
      playerName: this.deps.fun.deps.net.myName || 'Yo',
      coop: s.coop,
      team: s.team,
      others: () => this.others(),
      onLive: (v) => this.sendLive(v, false),
      sfx: (n) => this.deps.play(n),
    };
  }

  private openLayer(): void {
    if (document.pointerLockElement) document.exitPointerLock();
    this.layer.innerHTML = '';
    this.layer.hidden = false;
    document.body.classList.add('fun-open');
  }

  private async playScreen(g: GameId, seed: number): Promise<MiniResult> {
    this.openLayer();
    const opts = this.miniOpts(seed);
    const inv = this.ctx.inventory;
    // Concursos de pantalla: se bajan al jugarlos (no se usan al arrancar).
    if (g === 'harvest') return (await import('./contests')).playHarvestContest(opts, inv, this.ctx.dayNight.day, '(Con la cesta prestada los jueces son más exigentes.)');
    if (g === 'gifts') {
      const names = this.deps.fun.deps.remotePlayers.list().map((p) => p.name);
      return (await import('./contests')).playGiftExchange(opts, inv, names, (to, item) => this.deps.fun.sendEvent({ t: 'funx', fest: 'gift', to, item, from: opts.playerName }));
    }
    const load = SCREEN_GAMES[g];
    if (!load) return { score: 0, medal: 0, summary: '', quit: true };
    const game = await load();
    return game(opts);
  }

  // Juego por la aldea: el jugador anda de verdad, con marcador arriba y botón para terminar.
  private playHunt(kind: HuntKind, seed: number): Promise<MiniResult> {
    const cfg = HUNT[kind];
    const center = new THREE.Vector3(VILLAGE_ORIGIN_X + 9, VILLAGE_Y, VILLAGE_ORIGIN_Z + 9);
    const p = this.ctx.player.pos;
    if (Math.hypot(p.x - center.x, p.z - center.z) > 40) {
      // Lejos de la aldea: te llevamos a la plaza.
      const x = Math.floor(center.x) + 1, z = Math.floor(center.z) - 4;
      p.set(x + 0.5, this.ctx.world.surfaceHeight(x, z) + 0.2, z + 0.5);
      this.ctx.say('🎪 ¡Te llevamos a la plaza de la fiesta!');
    }
    this.ensureDecor();
    const t = FEST_TEXTS[this.info().fest].games[kind];
    return new Promise((resolve) => {
      const hunt = new WorldHunt(this.ctx.world, {
        kind,
        seed,
        center,
        baseY: VILLAGE_Y,
        duration: cfg.duration,
        count: cfg.count,
        onPick: (i, pts) => {
          this.deps.play(pts > 1 ? 'levelup' : 'pickup');
          this.deps.fun.sendEvent({ t: 'funx', fest: 'pk', g: kind, s: seed, i });
          this.sendLive(hunt.score, false);
        },
        onDeliver: (n) => {
          this.deps.play('bell');
          this.addOrnaments(n, true);
          this.sendLive(hunt.score, false);
        },
      });
      this.hunt = hunt;
      this.ctx.scene.add(hunt.group);
      this.hud.hidden = false;
      this.hud.dataset.hunt = kind;
      this.hud.innerHTML = '';
      const label = document.createElement('div');
      label.className = 'fest-hud-text';
      const arrow = document.createElement('div');
      arrow.className = 'fest-arrow';
      arrow.textContent = '⬆';
      const stop = funButton('Terminar', 'fest-stop', () => this.finishHunt?.());
      stop.dataset.miniBtn = 'terminar';
      this.hud.append(label, arrow, stop);
      this.ctx.say(`${t?.emoji ?? '🎪'} ${t?.howTo ?? '¡A jugar!'}`);
      let refresh = 0;
      const tick = (dt: number) => {
        hunt.update(dt, this.ctx.player.pos);
        if ((refresh -= dt) > 0 && !hunt.done) return;
        refresh = 0.2;
        const others = this.others();
        const all = hunt.score + others.reduce((s, o) => s + o.live, 0);
        const what = kind === 'eggs' ? '🥚' : kind === 'candy' ? '🍬' : '✨';
        label.textContent = kind === 'tree'
          ? `⏱️ ${Math.ceil(hunt.timeLeft)} s · llevas ${hunt.carried}/3 ${what} · árbol ${this.tree.n}/${TREE_SLOTS}`
          : `⏱️ ${Math.ceil(hunt.timeLeft)} s · ${what} ${hunt.score}${others.length ? ` · entre todos ${all}` : ''} · quedan ${hunt.remaining}`;
        // Flecha hacia lo más cercano (o al árbol si llevas adornos).
        const n = hunt.nearest(this.ctx.player.pos);
        arrow.hidden = !n || n.d < 3;
        if (n) {
          const yaw = this.ctx.player.yaw;
          const ang = Math.atan2(n.dx, n.dz) - (yaw + Math.PI);
          arrow.style.transform = `rotate(${-ang}rad)`;
        }
        if (hunt.done) this.finishHunt?.();
      };
      this.deps.fun.tickers.add(tick);
      this.finishHunt = () => {
        this.finishHunt = null;
        this.deps.fun.tickers.delete(tick);
        this.hud.hidden = true;
        this.hunt = null;
        hunt.dispose();
        const players = 1 + this.others().length;
        const scale = Math.max(0.25, 1 / players);
        const [b, s, gd] = cfg.medal.map((v) => Math.max(1, Math.round(v * scale)));
        const score = hunt.score;
        const medal = (score >= gd ? 3 : score >= s ? 2 : score >= b ? 1 : 0) as 0 | 1 | 2 | 3;
        const summary = kind === 'eggs' ? `${score} puntos de huevos` : kind === 'candy' ? `${score} caramelos` : `${hunt.delivered} adornos colgados`;
        resolve({ score, medal, summary });
      };
    });
  }

  // Equipo con menos jugadores en esta partida (empate: rojo, el que invita es azul).
  private freeTeam(g: string, s: number): 0 | 1 {
    const list = [...this.remotes.values()].filter((r) => r.g === g && r.s === s);
    const blue = list.filter((r) => r.team === 0).length;
    const red = list.filter((r) => r.team === 1).length;
    return blue < red ? 0 : 1;
  }

  private others(): MiniOther[] {
    const s = this.session;
    if (!s) return [];
    const now = performance.now();
    return [...this.remotes.values()].filter((r) => r.g === s.g && r.s === s.s && now - r.at < 30000);
  }

  private sendLive(v: number, done: boolean): void {
    const s = this.session;
    if (!s) return;
    const now = performance.now();
    if (!done && v === this.lastLive && now - this.liveTimer < 3000) return;
    if (!done && now - this.liveTimer < 250) return;
    this.liveTimer = now;
    this.lastLive = v;
    this.deps.fun.sendEvent({ t: 'funx', fest: 'lv', g: s.g, s: s.s, v, tm: s.team, n: this.deps.fun.deps.net.myName || 'Amigo', d: done });
  }

  private addOrnaments(n: number, mine: boolean): void {
    const ed = this.info().edition;
    if (this.tree.ed !== ed) this.tree = { ed, n: 0 };
    const before = this.tree.n;
    this.tree.n = Math.min(TREE_SLOTS, this.tree.n + n);
    this.decor?.setOrnaments(this.tree.n);
    if (mine) this.deps.fun.sendEvent({ t: 'funx', fest: 'orn', ed, k: n });
    if (before < TREE_SLOTS && this.tree.n >= TREE_SLOTS) {
      this.ctx.inventory.add('coins', 25);
      funToast('🌟', '¡El árbol está completo! La estrella se enciende. +25 🪙 para cada uno');
      this.deps.play('levelup');
    }
  }

  // Premios: monedas por medalla (una vez por fiesta y juego, la diferencia si mejoras), pegatinas y mueble con el oro.
  private prize(g: GameId, r: MiniResult, together: boolean): void {
    const fun = this.deps.fun;
    const i = this.info();
    const t = FEST_TEXTS[i.fest];
    const key = `${i.edition}:${g}`;
    const before = festProfile.prized[key];
    let coins = 1;
    if (before === undefined || r.medal > before) {
      coins = PRIZE[r.medal] - (before === undefined ? 0 : PRIZE[before]);
      if (together && before === undefined) coins += 5;
      festProfile.prized[key] = r.medal;
    }
    festProfile.medals[g] = Math.max(festProfile.medals[g] ?? 0, r.medal);
    festProfile.best[g] = Math.max(festProfile.best[g] ?? 0, r.score);
    festProfile.plays++;
    saveFest();
    this.ctx.inventory.add('coins', coins);
    const lines: string[] = [`+${coins} 🪙`];
    fun.event(`fest:${i.fest}`);
    if (together) fun.event('festTeam');
    if (r.medal === 3) {
      fun.event('festGold');
      const furn = FEST_FURNITURE[i.fest];
      if (!profile.unlocked.includes(furn)) {
        profile.unlocked.push(furn);
        saveProfile();
        lines.push(`Mueble exclusivo: ${unlockName(furn)} (en 🎉 Diversión, Muebles)`);
      }
    }
    // Hoja de premio.
    this.layer.innerHTML = '';
    this.layer.hidden = false;
    document.body.classList.add('fun-open');
    const box = document.createElement('div');
    box.className = 'fest-sheet fest-prize';
    box.dataset.festPrize = String(r.medal);
    const medal = document.createElement('div');
    medal.className = 'fest-medal';
    medal.textContent = ['🎈', '🥉', '🥈', '🥇'][r.medal];
    const h = document.createElement('h2');
    const pool = r.medal ? t.win : t.tryAgain;
    h.textContent = pool[Math.floor(Math.random() * pool.length)] ?? '¡Bien jugado!';
    const p = document.createElement('p');
    p.textContent = `${r.summary}. ${lines.join(' · ')}`;
    const ok = funButton('¡Genial!', 'fun-go big', () => {
      this.layer.hidden = true;
      this.layer.innerHTML = '';
      document.body.classList.remove('fun-open');
    });
    ok.dataset.festOk = '';
    // Que el toque que cerró el minijuego no cierre también el premio.
    ok.disabled = true;
    setTimeout(() => (ok.disabled = false), 600);
    box.append(medal, h, p, ok);
    this.layer.append(box);
    this.deps.play(r.medal ? 'levelup' : 'coin');
    const fam = this.deps.family();
    if (fam && r.medal >= 2) fam.advise(pool[Math.floor(Math.random() * pool.length)], Math.random() < 0.5 ? 'David' : 'Juncal', true);
  }

  // Seguridad: true si aún caben mensajes de esta clave (como mucho max cada ms milisegundos).
  private netLimit(key: string, max: number, ms: number): boolean {
    const now = performance.now();
    let hit = this.netHits.get(key);
    if (!hit || now >= hit.until) {
      if (this.netHits.size > 200) this.netHits.clear();
      hit = { n: 0, until: now + ms };
      this.netHits.set(key, hit);
    }
    hit.n++;
    return hit.n <= max;
  }

  private receive(id: string, m: GameMessage): void {
    const msg = m as unknown as Record<string, unknown>;
    if (msg.t !== 'funx' || typeof msg.fest !== 'string') return;
    const kind = msg.fest;
    const g = typeof msg.g === 'string' ? msg.g.slice(0, 20) : '';
    const s = typeof msg.s === 'number' && Number.isFinite(msg.s) ? msg.s : 0;
    if (kind === 'lv') {
      // Seguridad: como mucho 8 jugadores apuntados (los de la partida).
      if (!this.remotes.has(id) && this.remotes.size >= 8) {
        const now = performance.now();
        for (const [k, r] of this.remotes) if (now - r.at > 30000) this.remotes.delete(k);
        if (this.remotes.size >= 8) return;
      }
      const tm = msg.tm === 0 || msg.tm === 1 ? msg.tm : null;
      const v = Number(msg.v);
      this.remotes.set(id, { g, s, at: performance.now(), name: String(msg.n ?? 'Amigo').slice(0, 16), live: Number.isFinite(v) ? Math.max(0, Math.min(1e6, v)) : 0, team: tm, done: !!msg.d });
    } else if (kind === 'inv') {
      if (!Object.prototype.hasOwnProperty.call(GAME_TITLES, g)) return;
      // Una invitación por jugador cada 10 s como mucho.
      if (!this.netLimit(`inv:${id}`, 1, 10000)) return;
      const name = String(msg.n ?? 'Tu amigo').slice(0, 16);
      this.invite = { g: g as GameId, s, from: name, team: null, until: performance.now() + 30000 };
      const t = FEST_TEXTS[this.info().fest].games[g];
      funToast('🎪', `${name} empieza ${t?.title ?? 'un juego de la fiesta'}. Pulsa «Unirme»`);
      this.deps.play('bell');
    } else if (kind === 'pk') {
      if (this.hunt && this.session?.g === g && this.session.s === s && typeof msg.i === 'number') this.hunt.remove(msg.i);
    } else if (kind === 'orn') {
      const ed = typeof msg.ed === 'number' ? msg.ed : -1;
      if (ed === this.info().edition && typeof msg.k === 'number') this.addOrnaments(Math.max(0, Math.min(3, Math.floor(msg.k))), false);
    } else if (kind === 'gift') {
      const me = this.deps.fun.deps.net.myName;
      if (msg.to !== me) return;
      const item = msg.item;
      const ok = (typeof item === 'string' && /^[\w:.-]{1,39}$/.test(item) && item !== 'coins' && item !== '__proto__')
        || (typeof item === 'number' && Number.isInteger(item) && item > 0 && item < 512);
      // Seguridad: como mucho 3 regalos por jugador y minuto (un regalo de la fiesta es uno cada vez).
      if (!ok || !this.netLimit(`gift:${id}`, 3, 60000)) return;
      this.ctx.inventory.add(item as InventoryItem, 1);
      funToast('🎁', `${String(msg.from ?? 'Un amigo').slice(0, 16)} te ha regalado ${itemName(item as InventoryItem)}`);
      this.deps.play('gift');
    }
  }

  private async acceptInvite(): Promise<void> {
    const inv = this.invite;
    if (!inv || this.session) return;
    this.invite = null;
    this.joinBtn.hidden = true;
    await this.play(inv.g, inv.s, null, false);
  }

  private ensureDecor(): void {
    const i = this.info();
    if (this.decor && this.decor.fest === i.fest) return;
    this.decor?.dispose();
    this.decor = new FestDecor(this.ctx.world, i.fest, FEST_TEXTS[i.fest], VILLAGE_ORIGIN_X, VILLAGE_ORIGIN_Z, VILLAGE_Y);
    this.ctx.scene.add(this.decor.group);
    if (this.tree.ed !== i.edition) this.tree = { ed: i.edition, n: 0 };
    this.decor.setOrnaments(this.tree.n);
  }

  update(dt: number): void {
    if (!this.started) return;
    this.decor?.update(dt);
    if ((this.checkTimer -= dt) > 0) return;
    this.checkTimer = 0.5;
    const i = this.info();
    const day = this.ctx.dayNight.day;
    const main = this.deps.inMainWorld();
    // Decoración: el día de la fiesta (y mientras se juega por la aldea).
    const want = (i.today || !!this.hunt) && main;
    if (want) this.ensureDecor();
    else if (this.decor) {
      this.decor.dispose();
      this.decor = null;
    }
    const free = this.deps.canPlay() && !this.session && !this.isOpen;
    const p = this.ctx.player.pos;
    const nearPlaza = main && Math.hypot(p.x - VILLAGE_ORIGIN_X - 9, p.z - VILLAGE_ORIGIN_Z - 9) < 16;
    this.festBtn.hidden = !(free && i.today && nearPlaza);
    if (this.festBtn.hidden === false) this.festBtn.textContent = `🎪 ${FEST_TEXTS[i.fest].name}`;
    const inv = this.invite;
    if (inv && performance.now() > inv.until) this.invite = null;
    this.joinBtn.hidden = !(free && this.invite);
    if (this.invite) this.joinBtn.textContent = `🎪 Unirme: ${FEST_TEXTS[i.fest].games[this.invite.g]?.title ?? 'fiesta'}`;
    // Aviso el día antes y bienvenida el día de la fiesta.
    const fam = this.deps.family();
    if (!fam || !free) return;
    const t = FEST_TEXTS[i.next];
    const pickLine = (a: string[], b: string[]): [string, 'David' | 'Juncal'] => {
      const david = Math.random() < 0.5;
      const pool = david ? a : b;
      return [pool[Math.floor(Math.random() * pool.length)] ?? t.name, david ? 'David' : 'Juncal'];
    };
    if (i.eve && festProfile.warned !== day) {
      const [line, who] = pickLine(t.eveDavid, t.eveJuncal);
      if (fam.advise(line, who, true)) {
        festProfile.warned = day;
        saveFest();
      }
    } else if (i.today && festProfile.greeted !== day && (nearPlaza || festProfile.warned !== day)) {
      const [line, who] = pickLine(t.dayDavid, t.dayJuncal);
      if (fam.advise(nearPlaza ? line : `${t.emoji} ¡Hoy es la ${t.name}! Ven a la plaza de la aldea`, who, true)) {
        festProfile.greeted = nearPlaza ? day : festProfile.greeted;
        festProfile.warned = day;
        saveFest();
      }
    }
  }
}

const GAME_TITLES: Record<GameId, true> = { harvest: true, eggs: true, fishing: true, boats: true, pumpkin: true, spooky: true, candy: true, snowball: true, tree: true, gifts: true };
