import * as THREE from 'three';
import type { Fun } from '../fun/Fun';
import type { GameMessage } from '../net/Net';
import type { Family } from '../village/Family';
import { Block } from '../world/blocks';
import { Dim, dimAt, dimCenter } from '../world/gen/ChunkGen';
import { currentGens } from '../world/gen/WorldGens';
import { profile, saveProfile } from '../fun/FunState';
import { funButton, funSound, funToast, makeLabel, type Label } from '../fun/ui';
import { addContextButton } from '../ui/ContextActions';
import { GiantBrain, shapeContains } from './GiantBrain';
import { GIANTS, isFullMoonDay, COINS_FIRST, COINS_AGAIN, capeId, trophyId, type GiantInfo } from './defs';
import { GIANT_TEXTS, HELPER_NAME, HELPER_LINES, FIGHT_TIPS, MOON_EVE, REWARD_LINES } from './texts';
import { buildGiant, buildHelper, partMesh, type GiantParts } from './GiantModel';
import { Hazards } from './Hazards';
import { findSite, stampArena, stampBridge, type Avoid, type Site } from './sites';
import { giantRecord } from './record';
import { GIANT_IDS, type BrainEvent, type BrainMode, type BrainSnapshot, type Fighter, type GiantId, type GiantPart, type Shape } from './types';

export interface GiantDeps {
  fun: Fun;
  family: () => Family | null;
  canPlay: () => boolean;
}

const MODES: BrainMode[] = ['sleep', 'roar', 'walk', 'warn', 'strike', 'rest', 'down'];
const PARTS: GiantPart[] = ['shieldL', 'shieldR', 'core', 'back'];
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

type NetEvent = BrainEvent & { tok?: string; nm?: string };

interface HelperState {
  x: number;
  z: number;
  model: ReturnType<typeof buildHelper> | null;
  count: number; // cuenta atrás «a la de tres» (0 = nada)
  countPart: GiantPart | null;
  countCool: number;
  follow: { part: GiantPart; t: number } | null;
  coreCool: number;
  distractCool: number;
  hop: number;
}

class Giant {
  readonly info: GiantInfo;
  site: Site | null = null;
  parts: GiantParts | null = null;
  readonly hazards: Hazards;
  brain: GiantBrain | null = null;
  snap: BrainSnapshot;
  snapAt = 0;
  targetTok = '';
  px = 0;
  pz = 0;
  yaw = 0;
  anim = 0;
  lastMode: BrainMode = 'sleep';
  flash: [number, number] = [0, 0];
  seen = false; // este jugador ha luchado (gana premio)
  helper: HelperState | null = null;
  helperRemote: { x: number; z: number } | null = null;
  helperModel: ReturnType<typeof buildHelper> | null = null;
  label: Label | null = null;
  downT = 0;
  approached = false;
  sendTimer = 0;
  realCount = 1;

  constructor(readonly id: GiantId) {
    this.info = GIANTS[id];
    this.hazards = new Hazards(this.info.look.rain);
    this.snap = sleeping(this.info);
  }

  get r(): number {
    return this.info.def.arenaRadius;
  }
}

function sleeping(info: GiantInfo): BrainSnapshot {
  return {
    x: 0, z: 0, yaw: 0, hp: info.def.hpBase, maxHp: info.def.hpBase, phase: 0, mode: 'sleep', modeLeft: 0, attack: null,
    shapes: [], shields: [true, true], coreOpen: false, backOpen: false, target: null, focusLeft: 0,
  };
}

// Jefes gigantes cooperativos: uno por dimensión y otro en el mundo principal las noches de luna llena.
// El anfitrión (o el jugador solo) lleva el cerebro de cada gigante y reparte su estado a los demás.
export class GiantBosses {
  private readonly giants = GIANT_IDS.map((id) => new Giant(id));
  private readonly group = new THREE.Group();
  private readonly bar = document.createElement('div');
  private readonly barName = document.createElement('div');
  private readonly barHp = document.createElement('i');
  private readonly barTip = document.createElement('div');
  private readonly barTalk = document.createElement('div');
  private readonly arrow = document.createElement('div');
  private readonly hitBtn: HTMLButtonElement;
  private readonly callBtn: HTMLButtonElement;
  private readonly myTok = Math.random().toString(36).slice(2, 10);
  private readonly toks = new Map<string, string>(); // anfitrión: id de red -> ficha del jugador
  private tipLeft = 0;
  private talkLeft = 0;
  private hitCool = 0;
  private hereTimer = 0;
  private uiTimer = 0;
  private knock = new THREE.Vector2();
  private knockLeft = 0;
  private shake = 0;
  private moonSaidDay = -1;
  private moon: THREE.Sprite | null = null;
  private active: Giant | null = null;

  constructor(private readonly deps: GiantDeps) {
    const fun = deps.fun;
    const ctx = fun.ctx;
    ctx.scene.add(this.group);
    injectStyles();
    this.bar.className = 'gb-bar';
    this.bar.hidden = true;
    const hp = document.createElement('div');
    hp.className = 'gb-hp';
    hp.append(this.barHp);
    this.barName.className = 'gb-name';
    this.barTip.className = 'gb-tip';
    this.barTalk.className = 'gb-talk';
    this.bar.append(this.barName, hp, this.barTip, this.barTalk);
    this.arrow.className = 'gb-arrow';
    this.arrow.hidden = true;
    ctx.hud.append(this.bar, this.arrow);
    this.hitBtn = funButton('⚔️ ¡Golpe!', 'fun-ctx gb-hit', () => this.punch());
    this.hitBtn.dataset.giant = 'hit';
    this.hitBtn.hidden = true;
    this.callBtn = funButton('📣 ¡Eh, aquí!', 'fun-ctx gb-call', () => this.call());
    this.callBtn.dataset.giant = 'call';
    this.callBtn.hidden = true;
    addContextButton(ctx.hud, this.hitBtn);
    addContextButton(ctx.hud, this.callBtn);

    fun.worldHooks.add((data) => this.attach(data.giants));
    fun.worldSavers.add((out) => (out.giants = { beat: Object.fromEntries(giantRecord.beat), ever: [...giantRecord.ever] }));
    fun.incoming.add((id, m) => this.receive(id, m));
    fun.tickers.add((dt) => this.update(dt));
  }

  private get ctx() {
    return this.deps.fun.ctx;
  }

  private get net() {
    return this.deps.fun.deps.net;
  }

  private get authority(): boolean {
    return !this.net.isGuest;
  }

  // Marcadores del mapa: la arena de cada gigante.
  mapMarkers(): Array<{ x: number; z: number; icon: string; label: string; color: string }> {
    return this.giants.filter((g) => g.site).map((g) => ({
      x: g.site!.x + 0.5, z: g.site!.z + 0.5, icon: giantRecord.ever.has(g.id) ? '🏆' : GIANT_TEXTS[g.id].emoji,
      label: GIANT_TEXTS[g.id].name, color: '#ff7043',
    }));
  }

  // Para pruebas: dónde está cada arena y su estado.
  debugInfo(): Array<{ id: GiantId; site: Site | null; present: boolean; helper: boolean; snap: BrainSnapshot }> {
    return this.giants.map((g) => ({ id: g.id, site: g.site, present: this.present(g), helper: !!(g.helper || g.helperRemote), snap: g.snap }));
  }

  // ---- Montaje del mundo (dentro de la base: igual en anfitrión e invitado) ----
  private attach(raw: unknown): void {
    for (const g of this.giants) this.disposeGiant(g);
    giantRecord.beat.clear();
    giantRecord.ever.clear();
    const d = (raw && typeof raw === 'object' ? raw : {}) as { beat?: unknown; ever?: unknown };
    if (d.beat && typeof d.beat === 'object') {
      for (const [k, v] of Object.entries(d.beat as Record<string, unknown>)) {
        if ((GIANT_IDS as readonly string[]).includes(k) && typeof v === 'number') giantRecord.beat.set(k as GiantId, v);
      }
    }
    if (Array.isArray(d.ever)) for (const k of d.ever) if ((GIANT_IDS as readonly string[]).includes(k)) giantRecord.ever.add(k as GiantId);
    giantRecord.changed();
    const world = this.ctx.world;
    const seed = world.seed;
    const gens = currentGens(seed);
    for (const g of this.giants) {
      try {
        g.site = this.buildArena(g, seed, gens);
      } catch {
        g.site = null; // sin arena no hay gigante (nunca rompe la partida)
      }
    }
  }

  private buildArena(g: Giant, seed: number, gens: ReturnType<typeof currentGens>): Site {
    const world = this.ctx.world;
    const R = g.r;
    if (g.id === 'moon') {
      const v = this.ctx.places.get('village') ?? new THREE.Vector3(128, 20, 128);
      const avoid: Avoid[] = [{ x: v.x, z: v.z, r: 30 }, { x: v.x + 14, z: v.z + 6, r: 10 }, { x: v.x - 10, z: v.z - 10, r: 6 }];
      this.ctx.places.forEach((p) => avoid.push({ x: p.x, z: p.z, r: 5 }));
      const site = findSite(world, v.x, v.z, { radii: [62, 72, 82], size: R + 1, avoid, water: false, voidOk: false });
      stampArena(world, site, R, Block.MossyStone, Block.CastleStone, Block.CastleStone, false);
      void seed;
      return site;
    }
    const dim = g.info.dim;
    const c = dimCenter(dim);
    const portalDim = dim as Parameters<typeof gens.dims.arrival>[0];
    const arrival = gens.dims.arrival(portalDim);
    const avoid: Avoid[] = [{ x: c.x, z: c.z, r: 14 }];
    for (const p of gens.dims.places(dim)) if (p.kind !== 'arrival') avoid.push({ x: p.x, z: p.z, r: 22 });
    const sky = dim === Dim.Sky;
    const site = findSite(world, c.x, c.z, sky
      ? { radii: [30, 36], size: R + 1, avoid, water: true, voidOk: true, fixedY: Math.floor(arrival.y) }
      : { radii: [36, 44, 52, 60], size: R + 1, avoid, water: true, voidOk: false });
    const [floor, rim, pillar] = ({
      fire: [Block.Basalt, Block.Magma, Block.FireBrick],
      ice: [Block.PackedIce, Block.Snow, Block.PackedIce],
      sky: [Block.SkyStone, Block.Cloud, Block.SkyStone],
      sweet: [Block.Gingerbread, Block.Frosting, Block.CandyCane],
      shadow: [Block.MossyStone, Block.ShadowWood, Block.Pumpkin],
      moon: [Block.MossyStone, Block.CastleStone, Block.CastleStone],
    } as const)[g.id];
    stampArena(world, site, R, floor, rim, pillar, sky);
    if (sky) {
      const len = Math.hypot(site.x - c.x, site.z - c.z);
      const ux = (site.x - c.x) / len, uz = (site.z - c.z) / len;
      stampBridge(world, c.x + ux * 3, c.z + uz * 3, site.x - ux * (R - 1), site.z - uz * (R - 1), site.y, Block.SkyStone, Block.Cloud);
    }
    return site;
  }

  private disposeGiant(g: Giant): void {
    if (g.parts) {
      this.group.remove(g.parts.root);
      g.parts.dispose();
      g.parts = null;
    }
    this.removeHelperModel(g);
    if (g.label) {
      this.group.remove(g.label.sprite);
      g.label.dispose();
      g.label = null;
    }
    g.hazards.clear();
    this.group.remove(g.hazards.group);
    g.brain = null;
    g.snap = sleeping(g.info);
    g.helper = null;
    g.site = null;
    g.seen = false;
  }

  // ---- Presencia: vencido hoy no está, el lunar solo en noches de luna llena ----
  private present(g: Giant): boolean {
    if (!g.site) return false;
    const dn = this.ctx.dayNight;
    if (giantRecord.beat.get(g.id) === dn.day) return g.snap.mode === 'down' && g.downT < 3;
    if (g.id === 'moon') return isFullMoonDay(dn.day) && dn.isNight;
    return true;
  }

  // ---- Bucle ----
  private update(dt: number): void {
    const ctx = this.ctx;
    const me = ctx.player.pos;
    this.hitCool = Math.max(0, this.hitCool - dt);
    this.applyKnock(dt);
    this.moonSky();
    let closest: Giant | null = null;
    let closestD = Infinity;
    for (const g of this.giants) {
      const site = g.site;
      if (!site) continue;
      const present = this.present(g);
      const d = Math.hypot(me.x - site.x, me.z - site.z);
      const near = d < 90 && Math.abs(me.y - site.y) < 30;
      if (!present) {
        if (g.brain?.awake) g.brain.reset();
        if (g.brain) g.brain.drain();
        if (g.parts) g.parts.root.visible = false;
        if (g.label) g.label.sprite.visible = false;
        g.hazards.clear();
        this.removeHelperModel(g);
        g.helper = null;
        continue;
      }
      if (this.authority) this.think(g, dt, near);
      if (near) this.render(g, dt);
      else if (g.parts) g.parts.root.visible = false;
      if (near && d < closestD) {
        closestD = d;
        closest = g;
      }
      if (near && d < g.r + 6 && g.snap.mode !== 'sleep' && g.snap.mode !== 'down') g.seen = true;
      g.hazards.update(dt);
    }
    this.active = closest && closestD < closest.r + 30 ? closest : null;
    this.guestPing(dt);
    if ((this.uiTimer -= dt) <= 0) {
      this.uiTimer = 0.15;
      this.refreshUi();
    }
    if (this.tipLeft > 0 && (this.tipLeft -= dt) <= 0) this.barTip.textContent = '';
    if (this.talkLeft > 0 && (this.talkLeft -= dt) <= 0) this.barTalk.textContent = '';
  }

  // Anfitrión: quién está en la arena, despertar, ayudante y cerebro.
  private think(g: Giant, dt: number, near: boolean): void {
    const site = g.site!;
    const fighters: Fighter[] = [];
    const me = this.ctx.player.pos;
    const inside = (x: number, y: number, z: number) => Math.hypot(x - site.x, z - site.z) < g.r + 4 && Math.abs(y - site.y) < 10;
    if (inside(me.x, me.y, me.z)) fighters.push({ id: 'host', x: me.x - site.x, z: me.z - site.z });
    for (const id of this.net.guestIds) {
      const p = this.deps.fun.deps.remotePlayers.positionOf(id);
      if (p && inside(p.x, p.y, p.z)) fighters.push({ id, x: p.x - site.x, z: p.z - site.z });
    }
    if (!near && !fighters.length && !g.brain?.awake) return;
    if (!g.brain) {
      g.brain = new GiantBrain(g.info.def, (this.ctx.world.seed ^ (GIANT_IDS.indexOf(g.id) * 7919)) >>> 0);
      // Relevo del anfitrión en plena pelea: se sigue desde lo último que mandó el anterior.
      if (g.snapAt && performance.now() - g.snapAt < 30000) g.brain.resume(g.snap, g.realCount);
    }
    const brain = g.brain;
    if (g.snap.mode === 'down' && giantRecord.beat.get(g.id) !== this.ctx.dayNight.day) {
      brain.reset();
      brain.drain();
      g.downT = 0;
    }
    if (!brain.awake && brain.snapshot.mode === 'sleep' && fighters.some((f) => Math.hypot(f.x, f.z) < g.r - 2)) {
      brain.start(fighters);
      g.realCount = fighters.length;
      if (fighters.length === 1) this.spawnHelper(g);
    }
    if (brain.awake) {
      g.realCount = Math.max(1, fighters.length);
      if (g.helper && fighters.length > 1) {
        this.helperSay(pick(['¡Ya tienes compañero! Yo miro desde aquí 👀', '¡Ahora sois dos! ¡A por él!']));
        this.removeHelperModel(g);
        g.helper = null;
      }
      if (g.helper) {
        this.helperThink(g, dt, fighters);
        fighters.push({ id: 'helper', x: g.helper.x, z: g.helper.z, helper: true });
      }
      brain.setFighters(fighters);
    }
    brain.update(dt);
    for (const ev of brain.drain()) {
      if (ev.e === 'hitPlayer') {
        if (ev.id === 'helper' && g.helper) this.helperBonk(g, ev.kx, ev.kz);
        continue;
      }
      const out: NetEvent = { ...ev };
      if ('id' in ev && typeof ev.id === 'string') {
        out.tok = this.tokOf(ev.id);
        out.nm = this.nameOf(ev.id);
      }
      if (ev.e === 'focus') out.tok = this.tokOf(ev.id);
      this.apply(g, out);
      if (this.net.isHost) this.deps.fun.sendEvent({ t: 'funx', gb: 'ev', g: g.id, ev: out });
      if (ev.e === 'defeated') this.win(g, true);
    }
    g.snap = brain.snapshot;
    g.targetTok = g.snap.target ? this.tokOf(g.snap.target) : '';
    if (this.net.isHost && (g.snap.mode !== 'sleep' || near)) {
      if ((g.sendTimer -= dt) <= 0) {
        g.sendTimer = g.snap.mode === 'sleep' ? 1 : 0.125;
        const s = g.snap;
        this.net.sendGame({
          t: 'fun', gb: 's', g: g.id, tg: g.targetTok, n: g.realCount,
          s: [s.x, s.z, s.yaw, s.hp, s.maxHp, s.phase, MODES.indexOf(s.mode), Math.round(s.modeLeft * 10) / 10, s.shields[0] ? 1 : 0, s.shields[1] ? 1 : 0, s.coreOpen ? 1 : 0, s.backOpen ? 1 : 0],
          h: g.helper ? [Math.round(g.helper.x * 10) / 10, Math.round(g.helper.z * 10) / 10] : 0,
        } as GameMessage);
      }
    }
  }

  private tokOf(id: string): string {
    return id === 'host' ? this.myTok : id === 'helper' ? 'helper' : this.toks.get(id) ?? id;
  }

  private nameOf(id: string): string {
    if (id === 'host') return this.net.myName || 'Tú';
    if (id === 'helper') return HELPER_NAME;
    return this.deps.fun.deps.remotePlayers.nameOf(id) ?? 'Tu amigo';
  }

  // ---- Red ----
  private receive(id: string, m: GameMessage): void {
    const gid = m.g;
    if (typeof m.gb !== 'string' || typeof gid !== 'string') return;
    const g = this.giants.find((x) => x.id === gid);
    if (!g) return;
    if (this.authority) {
      if (typeof m.tok === 'string') this.toks.set(id, m.tok.slice(0, 16));
      if (m.gb === 'hit' && g.brain && typeof m.pt === 'string' && (PARTS as string[]).includes(m.pt)) {
        g.brain.hit(id, m.pt as GiantPart, m.pw === 2 ? 2 : 1);
      } else if (m.gb === 'dis' && g.brain) {
        g.brain.distract(id);
      }
      return;
    }
    if (m.gb === 's' && Array.isArray(m.s)) {
      const s = m.s as number[];
      const shapes = g.snap.shapes;
      g.snap = {
        x: s[0], z: s[1], yaw: s[2], hp: s[3], maxHp: s[4], phase: s[5], mode: MODES[s[6]] ?? 'sleep', modeLeft: s[7],
        attack: null, shapes, shields: [s[8] === 1, s[9] === 1], coreOpen: s[10] === 1, backOpen: s[11] === 1, target: null, focusLeft: 0,
      };
      g.targetTok = typeof m.tg === 'string' ? m.tg : '';
      if (typeof m.n === 'number') g.realCount = Math.max(1, Math.min(4, Math.floor(m.n)));
      g.snapAt = performance.now();
      // Con anfitrión manda su cerebro: el propio (de un relevo anterior) ya no vale.
      g.brain = null;
      g.helperRemote = Array.isArray(m.h) ? { x: Number(m.h[0]), z: Number(m.h[1]) } : null;
    } else if (m.gb === 'ev' && m.ev && typeof m.ev === 'object') {
      this.apply(g, m.ev as NetEvent);
    } else if (m.gb === 'win') {
      this.win(g, false);
    }
  }

  // Invitado: avisa al anfitrión de su ficha mientras está cerca de una arena.
  private guestPing(dt: number): void {
    if (!this.net.isGuest || (this.hereTimer -= dt) > 0) return;
    this.hereTimer = 1;
    const g = this.active;
    if (g) this.deps.fun.sendEvent({ t: 'funx', gb: 'here', g: g.id, tok: this.myTok });
  }

  // ---- Eventos (iguales en anfitrión e invitado) ----
  private apply(g: Giant, ev: NetEvent): void {
    const t = GIANT_TEXTS[g.id];
    const mine = ev.tok === this.myTok;
    const watching = this.active === g;
    switch (ev.e) {
      case 'wake':
        if (watching) {
          funSound('roar');
          funToast(t.emoji, `¡${t.name} se despierta!`);
          this.talk(`${t.emoji} ${pick(t.wake)}`);
          this.tip(pick(FIGHT_TIPS.shields), 6);
        }
        break;
      case 'warn': {
        g.snap.shapes = ev.shapes;
        g.hazards.warn(ev.shapes, g.info.def.phases[g.snap.phase]?.warn ?? 2, ev.attack === 'rain');
        if (watching && this.inShapes(g, ev.shapes)) this.tip(`⚠️ ${pick(FIGHT_TIPS.dodge)}`, 2, true);
        else if (watching && Math.random() < 0.3) this.talk(`${t.emoji} ${pick(t.taunts)}`);
        break;
      }
      case 'strike':
        g.hazards.strike();
        g.snap.shapes = [];
        if (watching) {
          this.shake = 0.35;
          this.checkHit(g, ev.shapes, ev.attack === 'wave');
        }
        break;
      case 'rest':
        if (watching) {
          this.talk(`${t.emoji} ${pick(t.tired)}`);
          const ph = g.info.def.phases[g.snap.phase];
          this.tip(!ph?.shields || (!g.snap.shields[0] && !g.snap.shields[1]) ? `✨ ${pick(FIGHT_TIPS.core)}` : `🛡️ ${pick(FIGHT_TIPS.shields)}`, 4);
        }
        break;
      case 'shieldTap': {
        const i = ev.part === 'shieldL' ? 0 : 1;
        g.flash[i] = 0.9;
        if (watching) this.tip(mine ? '🛡️ ¡Ahora tu compañero, rápido, en la misma rodilla!' : `🛡️ ¡${ev.nm ?? 'Tu amigo'} ha golpeado! ¡Golpea tú esa rodilla ya!`, 1.6, true);
        if (g.helper && ev.tok !== 'helper') g.helper.follow = { part: ev.part, t: 0.3 };
        break;
      }
      case 'needPartner':
        if (mine) this.tip(`🤝 ${pick(FIGHT_TIPS.partner)}`, 3);
        break;
      case 'shieldBroken':
        if (watching) {
          funSound('star');
          this.tip('💥 ¡Escudo roto! ¡Bien hecho, equipo!', 2.5);
          this.sparkle(g, ev.part, 0xffffff, 18);
        }
        break;
      case 'damage':
        if (mine) g.seen = true;
        if (watching) this.sparkle(g, ev.part, g.info.look.glow, 6);
        break;
      case 'blocked':
        if (mine) {
          const ph = g.info.def.phases[g.snap.phase];
          if (ev.part === 'back') this.tip(`👀 ${pick(FIGHT_TIPS.distract)}`, 3);
          else if (ev.part === 'core' && ph?.shields && (g.snap.shields[0] || g.snap.shields[1])) this.tip(`🛡️ ${pick(FIGHT_TIPS.shields)}`, 3);
          else this.tip('✨ El núcleo se abre cuando se cansa y se arrodilla. ¡Espera!', 3);
        }
        break;
      case 'phase':
        if (watching) {
          funSound('super');
          this.talk(`${t.emoji} ${pick(t.phase)}`);
        }
        break;
      case 'focus':
        if (watching) {
          if (mine) this.tip('👀 ¡Te mira a ti! Esquiva mientras tu compañero le ataca la espalda', 3);
          else this.tip(`✨ ${pick(FIGHT_TIPS.back)}`, 3);
        }
        break;
      case 'defeated':
        g.hazards.clear();
        g.downT = 0;
        if (watching) this.talk(`${t.emoji} ${t.defeat}`);
        break;
      case 'reset':
        g.hazards.clear();
        this.removeHelperModel(g);
        g.helper = null;
        if (watching && g.lastMode !== 'down') this.talk(`💤 ${t.name} se aburre y se vuelve a dormir`);
        g.seen = false;
        break;
      default:
        break;
    }
  }

  private inShapes(g: Giant, shapes: Shape[]): boolean {
    const s = g.site!;
    const p = this.ctx.player.pos;
    if (Math.abs(p.y - s.y) > 6) return false;
    return shapes.some((sh) => shapeContains(sh, p.x - s.x, p.z - s.z));
  }

  // ¿Me ha pillado el golpe? En la onda se puede saltar.
  private checkHit(g: Giant, shapes: Shape[], wave: boolean): void {
    const s = g.site!;
    const p = this.ctx.player.pos;
    const x = p.x - s.x, z = p.z - s.z;
    if (Math.abs(p.y - s.y) > 6) return;
    if (wave && p.y > s.y + 0.8) {
      this.tip('🦘 ¡Buen salto!', 1.5);
      return;
    }
    const hit = shapes.find((sh) => shapeContains(sh, x, z));
    if (!hit) return;
    let kx = x - hit.x, kz = z - hit.z;
    if (hit.k === 'rect') {
      const side = (x - hit.x) * Math.cos(hit.yaw) - (z - hit.z) * Math.sin(hit.yaw);
      kx = Math.cos(hit.yaw) * Math.sign(side || 1);
      kz = -Math.sin(hit.yaw) * Math.sign(side || 1);
    }
    const len = Math.hypot(kx, kz) || 1;
    this.knock.set((kx / len) * 9, (kz / len) * 9);
    this.knockLeft = 0.35;
    this.ctx.player.vel.y = 6;
    this.ctx.health.damage(2);
    funSound('eat');
    this.tip('💫 ¡Uy! Te ha pillado. ¡Mira los círculos rojos!', 2);
  }

  private applyKnock(dt: number): void {
    const player = this.ctx.player;
    if (this.knockLeft > 0) {
      this.knockLeft -= dt;
      for (const axis of ['x', 'z'] as const) {
        const old = player.pos[axis];
        player.pos[axis] += (axis === 'x' ? this.knock.x : this.knock.y) * dt;
        if (player.collides(player.pos)) player.pos[axis] = old;
      }
    }
    if (this.shake > 0) {
      this.shake -= dt;
      const cam = this.ctx.camera;
      cam.position.x += (Math.random() - 0.5) * this.shake * 0.4;
      cam.position.y += (Math.random() - 0.5) * this.shake * 0.4;
    }
  }

  // ---- Golpes del jugador ----
  // Toque normal (romper): si el rayo pasa por una parte del gigante, cuenta como golpe. Devuelve true si tocó al gigante.
  hitAt(origin: THREE.Vector3, dir: THREE.Vector3): boolean {
    const g = this.active;
    if (!g?.parts || !g.site || !g.parts.root.visible) return false;
    if (g.snap.mode === 'sleep' || g.snap.mode === 'down') return false;
    const tmp = new THREE.Vector3();
    let best: GiantPart | null = null;
    let bestT = Infinity;
    for (const part of this.openParts(g)) {
      const mesh = partMesh(g.parts, part);
      mesh.getWorldPosition(tmp);
      const t = raySphere(origin, dir, tmp, 1.3 * g.info.scale);
      if (t !== null && t < 9 && t < bestT) {
        bestT = t;
        best = part;
      }
    }
    if (best) {
      this.strikePart(g, best);
      return true;
    }
    // Cuerpo: no rompe bloques detrás ni hace nada, solo avisa.
    const body = new THREE.Vector3(g.site.x + g.px, g.site.y + 4, g.site.z + g.pz);
    if (raySphere(origin, dir, body, 3.2) !== null && origin.distanceTo(body) < 10) {
      this.tip('✨ Golpea lo que brilla: escudos de las rodillas, núcleo o espalda', 2);
      return true;
    }
    return false;
  }

  // Botón «¡Golpe!»: apunta solo a la parte abierta más cercana.
  private punch(): void {
    const g = this.active;
    if (!g?.parts || !g.site) return;
    const me = this.ctx.player.pos;
    const tmp = new THREE.Vector3();
    let best: GiantPart | null = null;
    let bestD = Infinity;
    for (const part of this.openParts(g)) {
      partMesh(g.parts, part).getWorldPosition(tmp);
      const d = Math.hypot(tmp.x - me.x, tmp.z - me.z);
      if (d < bestD) {
        bestD = d;
        best = part;
      }
    }
    if (!best || bestD > 5.5) {
      this.tip(best ? '🏃 ¡Acércate más a lo que brilla!' : '⏳ Ahora no se le puede dar. ¡Esquiva y espera!', 2);
      return;
    }
    this.strikePart(g, best);
  }

  private openParts(g: Giant): GiantPart[] {
    const s = g.snap;
    const out: GiantPart[] = [];
    const ph = g.info.def.phases[s.phase];
    if (ph?.shields && s.shields[0]) out.push('shieldL');
    if (ph?.shields && s.shields[1]) out.push('shieldR');
    // El núcleo solo cuenta abierto (en descanso y sin escudos): si no, el botón apuntaba a él y no a la rodilla.
    if (s.coreOpen) out.push('core');
    if (s.backOpen && g.targetTok !== this.myTok) out.push('back');
    return out;
  }

  private strikePart(g: Giant, part: GiantPart): void {
    if (this.hitCool > 0) return;
    this.hitCool = 0.3;
    g.seen = true;
    const power = this.ctx.inventory.count('sword') > 0 ? 2 : 1;
    funSound('pet');
    this.sparkle(g, part, 0xffe066, 5);
    if (this.authority) g.brain?.hit('host', part, power);
    else this.deps.fun.sendEvent({ t: 'funx', gb: 'hit', g: g.id, pt: part, pw: power, tok: this.myTok });
  }

  private call(): void {
    const g = this.active;
    if (!g) return;
    if (this.authority) {
      if (!g.brain?.distract('host')) this.tip('⏳ Espera un poco para volver a llamarle', 2);
    } else {
      this.deps.fun.sendEvent({ t: 'funx', gb: 'dis', g: g.id, tok: this.myTok });
    }
  }

  // ---- Ayudante (solo el anfitrión, cuando hay un único jugador) ----
  private spawnHelper(g: Giant): void {
    const p = this.ctx.player.pos;
    const s = g.site!;
    g.helper = { x: p.x - s.x + 1.5, z: p.z - s.z, model: null, count: 0, countPart: null, countCool: 2, follow: null, coreCool: 0, distractCool: 6, hop: 0 };
    this.helperSay(pick(HELPER_LINES.hello));
  }

  private helperSay(text: string): void {
    this.talk(`🤖 ${HELPER_NAME}: ${text}`);
  }

  private helperBonk(g: Giant, kx: number, kz: number): void {
    const h = g.helper!;
    h.x += kx * 3;
    h.z += kz * 3;
    h.hop = 0.6;
    if (Math.random() < 0.5) this.helperSay(pick(HELPER_LINES.bonk));
  }

  private helperThink(g: Giant, dt: number, fighters: Fighter[]): void {
    const h = g.helper!;
    const s = g.snap;
    const brain = g.brain!;
    const me = fighters.find((f) => f.id === 'host');
    const ph = g.info.def.phases[s.phase];
    h.hop = Math.max(0, h.hop - dt);
    h.countCool -= dt;
    h.distractCool -= dt;
    h.coreCool -= dt;
    // Posición de cada escudo en el suelo (delante de las rodillas).
    const sc = g.info.scale;
    const shieldPos = (part: GiantPart) => {
      const side = part === 'shieldL' ? -1.25 : 1.25;
      const lx = side * sc, lz = 2.4 * sc;
      return { x: s.x + lx * Math.cos(s.yaw) + lz * Math.sin(s.yaw), z: s.z - lx * Math.sin(s.yaw) + lz * Math.cos(s.yaw) };
    };
    let goal: { x: number; z: number } | null = null;
    const inDanger = s.mode === 'warn' && s.shapes.some((sh) => shapeContains(sh, h.x, h.z));
    const intact = (['shieldL', 'shieldR'] as const).filter((p, i) => ph?.shields && s.shields[i] && p);
    if (inDanger) {
      const sh = s.shapes.find((x) => shapeContains(x, h.x, h.z))!;
      const dx = h.x - sh.x, dz = h.z - sh.z;
      const l = Math.hypot(dx, dz) || 1;
      goal = sh.k === 'ring' ? { x: s.x + (h.x - s.x) * 0.2, z: s.z + (h.z - s.z) * 0.2 } : { x: h.x + (dx / l) * 6, z: h.z + (dz / l) * 6 };
    } else if (s.mode === 'rest' && s.coreOpen) {
      goal = { x: s.x + Math.sin(s.yaw) * 3 * sc, z: s.z + Math.cos(s.yaw) * 3 * sc };
      if (h.coreCool <= 0 && Math.hypot(goal.x - h.x, goal.z - h.z) < 1.5) {
        h.coreCool = 1.1;
        brain.hit('helper', 'core', 1);
      }
    } else if (intact.length && me) {
      // Junto al escudo que tiene más cerca el jugador.
      const target = intact.map((p) => ({ p, ...shieldPos(p) })).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
      goal = { x: target.x + (target.x - s.x) * 0.15, z: target.z + (target.z - s.z) * 0.15 };
      const close = Math.hypot(goal.x - h.x, goal.z - h.z) < 1.6;
      if (close && Math.hypot(target.x - me.x, target.z - me.z) < 4.5 && h.count <= 0 && h.countCool <= 0 && s.mode !== 'warn') {
        h.count = 3;
        h.countPart = target.p;
        this.helperSay(pick(HELPER_LINES.countdown));
      }
    } else if (ph?.distract && me && h.distractCool <= 0 && (s.mode === 'walk' || s.mode === 'warn')) {
      if (brain.distract('helper')) {
        h.distractCool = 11;
        this.helperSay(pick(HELPER_LINES.distract));
      }
    } else if (me) {
      goal = { x: me.x + 1.8, z: me.z + 1.2 };
    }
    // Cuenta atrás: a la de tres golpea el escudo.
    if (h.count > 0) {
      const before = Math.ceil(h.count);
      h.count -= dt;
      const now = Math.ceil(h.count);
      if (now !== before && now > 0) this.tip(`🤖 ${HELPER_NAME}: ¡${now}...!`, 1.2, true);
      if (h.count <= 0 && h.countPart) {
        this.tip(`🤖 ${HELPER_NAME}: ¡YA! ¡Golpea la rodilla!`, 1.4, true);
        brain.hit('helper', h.countPart, 1);
        h.countPart = null;
        h.countCool = 3.5;
      }
    }
    if (h.follow && (h.follow.t -= dt) <= 0) {
      const part = h.follow.part;
      const sp = shieldPos(part);
      if (Math.hypot(sp.x - h.x, sp.z - h.z) < 5) brain.hit('helper', part, 1);
      h.follow = null;
    }
    if (goal) {
      const dx = goal.x - h.x, dz = goal.z - h.z;
      const l = Math.hypot(dx, dz);
      const step = Math.min(l, (inDanger ? 7 : 4.5) * dt);
      if (l > 0.05) {
        h.x += (dx / l) * step;
        h.z += (dz / l) * step;
      }
    }
    const rr = Math.hypot(h.x, h.z), lim = g.r - 1;
    if (rr > lim) {
      h.x *= lim / rr;
      h.z *= lim / rr;
    }
  }

  private removeHelperModel(g: Giant): void {
    if (!g.helperModel) return;
    this.group.remove(g.helperModel.root);
    g.helperModel.dispose();
    g.helperModel = null;
  }

  // ---- Dibujo ----
  private render(g: Giant, dt: number): void {
    const site = g.site!;
    if (!g.parts) {
      g.parts = buildGiant(g.id, g.info.look, g.info.scale);
      this.group.add(g.parts.root);
      this.group.add(g.hazards.group);
      g.label = makeLabel(256, 64, 2.6);
      this.group.add(g.label.sprite);
      g.px = g.snap.x;
      g.pz = g.snap.z;
      g.yaw = g.snap.yaw;
    }
    g.hazards.setOrigin(site.x + 0.5, site.y, site.z + 0.5);
    const parts = g.parts;
    const s = g.snap;
    parts.root.visible = true;
    g.anim += dt;
    const w = 1 - Math.exp(-10 * dt);
    g.px += (s.x - g.px) * w;
    g.pz += (s.z - g.pz) * w;
    const dy = Math.atan2(Math.sin(s.yaw - g.yaw), Math.cos(s.yaw - g.yaw));
    g.yaw += dy * w;
    parts.root.position.set(site.x + 0.5 + g.px, site.y, site.z + 0.5 + g.pz);
    parts.root.rotation.y = g.yaw;
    if (s.mode !== g.lastMode) {
      if (s.mode === 'down') g.downT = 0;
      g.lastMode = s.mode;
    }
    // Postura por modo.
    const a = g.anim;
    let bodyY = 0, lean = 0, armX = 0, armZ = 0, legSwing = 0, kneel = 0, scale = 1;
    switch (s.mode) {
      case 'sleep': bodyY = -1.4; lean = 0.25; kneel = 1; armX = 0.3 + Math.sin(a) * 0.05; break;
      case 'roar': armX = -2.6; armZ = 0.3 + Math.sin(a * 20) * 0.1; lean = -0.15; break;
      case 'walk': legSwing = Math.sin(a * 6) * 0.5; armX = -Math.sin(a * 6) * 0.4; break;
      case 'warn': {
        const k = Math.min(1, 1 - s.modeLeft / Math.max(0.5, g.info.def.phases[s.phase]?.warn ?? 2));
        armX = -2.6 * k;
        lean = -0.2 * k + Math.sin(a * 30) * 0.02 * k;
        break;
      }
      case 'strike': armX = 0.4; lean = 0.25; bodyY = -0.3; break;
      case 'rest': bodyY = -1.8; lean = 0.3; kneel = 1; armX = 0.5; break;
      case 'down': {
        g.downT += dt;
        bodyY = -1.6;
        kneel = 1;
        scale = Math.max(0.05, 1 - g.downT / 2.5);
        break;
      }
    }
    parts.body.position.y += (bodyY - parts.body.position.y) * w;
    parts.body.rotation.x += (lean - parts.body.rotation.x) * w;
    parts.armL.rotation.x += (armX - parts.armL.rotation.x) * w;
    parts.armR.rotation.x += (armX - parts.armR.rotation.x) * w;
    parts.armL.rotation.z = -armZ;
    parts.armR.rotation.z = armZ;
    parts.legL.rotation.x = legSwing - kneel * 1.1;
    parts.legR.rotation.x = -legSwing - kneel * 1.1;
    parts.root.scale.setScalar(scale);
    // Brillos: núcleo, espalda y escudos.
    const pulse = 0.6 + 0.4 * Math.sin(a * 8);
    parts.coreMat.color.setHex(s.coreOpen ? g.info.look.glow : 0x333333).multiplyScalar(s.coreOpen ? pulse + 0.3 : 1);
    parts.coreCover.visible = !s.coreOpen;
    parts.backMat.color.setHex(s.backOpen ? g.info.look.glow : g.info.look.dark).multiplyScalar(s.backOpen ? pulse + 0.3 : 1);
    const ph = g.info.def.phases[s.phase];
    const shields = [parts.shieldL, parts.shieldR];
    for (let i = 0; i < 2; i++) {
      g.flash[i] = Math.max(0, g.flash[i] - dt);
      const on = !!ph?.shields && s.shields[i];
      shields[i].visible = on;
      shields[i].scale.set(1.3 + g.flash[i] * 0.5, 1.3 + g.flash[i] * 0.5, 0.5);
    }
    parts.shieldMat.emissiveIntensity = 0.35 + 0.3 * pulse;
    for (const m of parts.glowMats) m.color.setHex(g.info.look.glow);
    // Rótulo: Zzz dormido, nombre despierto.
    const label = g.label!;
    label.sprite.visible = s.mode !== 'down';
    label.sprite.position.set(parts.root.position.x, site.y + 10.5 * g.info.scale + (s.mode === 'sleep' ? -1.5 : 0), parts.root.position.z);
    label.draw(s.mode === 'sleep' ? `💤 ${GIANT_TEXTS[g.id].name}` : `${GIANT_TEXTS[g.id].emoji} ${GIANT_TEXTS[g.id].name}`);
    // Ayudante.
    const hp = this.authority ? (g.helper ? { x: g.helper.x, z: g.helper.z } : null) : g.helperRemote;
    if (hp && s.mode !== 'sleep' && s.mode !== 'down') {
      if (!g.helperModel) {
        g.helperModel = buildHelper();
        this.group.add(g.helperModel.root);
      }
      const hm = g.helperModel;
      const hop = g.helper?.hop ?? 0;
      hm.root.position.set(site.x + 0.5 + hp.x, site.y + Math.abs(Math.sin(a * 9)) * 0.15 + hop * 1.5, site.z + 0.5 + hp.z);
      hm.root.rotation.y = Math.atan2(g.px - hp.x, g.pz - hp.z);
      hm.antenna.visible = Math.sin(a * 6) > -0.3;
    } else {
      this.removeHelperModel(g);
    }
  }

  private sparkle(g: Giant, part: GiantPart, color: number, n: number): void {
    if (!g.parts) return;
    const at = new THREE.Vector3();
    partMesh(g.parts, part).getWorldPosition(at);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true });
    const geo = new THREE.BoxGeometry(0.25, 0.25, 0.25);
    const bits: Array<{ m: THREE.Mesh; v: THREE.Vector3 }> = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(at);
      this.group.add(m);
      bits.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 5 + 1, (Math.random() - 0.5) * 6) });
    }
    let life = 0.6;
    const tick = (dt: number) => {
      life -= dt;
      mat.opacity = Math.max(0, life / 0.6);
      for (const b of bits) {
        b.v.y -= 12 * dt;
        b.m.position.addScaledVector(b.v, dt);
      }
      if (life <= 0) {
        bits.forEach((b) => this.group.remove(b.m));
        geo.dispose();
        mat.dispose();
        this.deps.fun.tickers.delete(tick);
      }
    };
    this.deps.fun.tickers.add(tick);
  }

  // ---- Premios ----
  private win(g: Giant, host: boolean): void {
    const day = this.ctx.dayNight.day;
    giantRecord.beat.set(g.id, day);
    giantRecord.ever.add(g.id);
    giantRecord.changed();
    if (host && this.net.isHost) this.deps.fun.sendEvent({ t: 'funx', gb: 'win', g: g.id });
    if (g.helper) this.helperSay(pick(HELPER_LINES.win));
    if (!g.seen) return;
    g.seen = false;
    const t = GIANT_TEXTS[g.id];
    const key = `giant_${g.id}`;
    const first = !(profile.counters[key] > 0);
    profile.counters[key] = (profile.counters[key] ?? 0) + 1;
    const coins = first ? COINS_FIRST : COINS_AGAIN;
    this.ctx.inventory.add('coins', coins);
    if (first) {
      for (const u of [capeId(g.id), trophyId(g.id)]) if (!profile.unlocked.includes(u)) profile.unlocked.push(u);
    }
    saveProfile();
    funSound('prize');
    window.setTimeout(() => {
      funToast('🏆', `${pick(REWARD_LINES)} +${coins} 🪙`);
      if (first) {
        funToast('🏺', `Trofeo para tu casa: ${t.trophy}. Ponlo desde 🎉 Muebles`);
        funToast('🧥', `Objeto único: ${t.cape}. Póntela en 🎉 Ropa`);
      }
      this.deps.fun.event(key);
      this.deps.fun.event('giant');
      if (g.realCount > 1) this.deps.fun.event('giantTeam');
    }, 2600);
  }

  // ---- Luna llena en el cielo y aviso al anochecer ----
  private moonSky(): void {
    const dn = this.ctx.dayNight;
    const full = isFullMoonDay(dn.day);
    const inMain = dimAt(this.ctx.player.pos.x) === Dim.Main;
    if (full && dn.hour >= 18 && !dn.isNight && this.moonSaidDay !== dn.day) {
      this.moonSaidDay = dn.day;
      const fam = this.deps.family();
      const line = pick(MOON_EVE);
      if (!fam?.advise(line, Math.random() < 0.5 ? 'David' : 'Juncal', true)) this.ctx.say(`🌕 ${line}`);
    }
    const show = full && dn.isNight && inMain;
    if (show && !this.moon) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      const grad = g.createRadialGradient(64, 64, 20, 64, 64, 64);
      grad.addColorStop(0, '#fffbe6');
      grad.addColorStop(0.55, '#f3f0d8');
      grad.addColorStop(0.62, 'rgba(255,255,220,.35)');
      grad.addColorStop(1, 'rgba(255,255,220,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = 'rgba(180,180,160,.45)';
      for (const [x, y, r] of [[52, 50, 9], [76, 70, 7], [60, 80, 5]]) {
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
      const tex = new THREE.CanvasTexture(c);
      this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, transparent: true }));
      this.moon.scale.setScalar(22);
      this.ctx.scene.add(this.moon);
    }
    if (this.moon) {
      this.moon.visible = show;
      if (show) this.moon.position.copy(this.ctx.player.pos).add(new THREE.Vector3(55, 60, -55));
    }
  }

  // ---- Interfaz ----
  private refreshUi(): void {
    const g = this.active;
    const me = this.ctx.player.pos;
    const canPlay = this.deps.canPlay();
    const awake = !!g && g.snap.mode !== 'sleep' && g.snap.mode !== 'down';
    const inArena = !!g && Math.hypot(me.x - g.site!.x, me.z - g.site!.z) < g.r + 3;
    this.bar.hidden = !g || !(awake || inArena) || !canPlay;
    if (g && !this.bar.hidden) {
      const t = GIANT_TEXTS[g.id];
      const phases = g.info.def.phases.length;
      this.barName.textContent = `${t.emoji} ${t.name} · fase ${Math.min(phases, g.snap.phase + 1)} de ${phases}${g.realCount > 1 ? ` · ${g.realCount} jugadores` : ''}`;
      this.barHp.style.width = `${Math.max(0, Math.round((g.snap.hp / Math.max(1, g.snap.maxHp)) * 100))}%`;
      this.bar.classList.toggle('rest', g.snap.coreOpen);
    }
    // Al acercarse a un gigante dormido, el cartel con el consejo.
    if (g && !awake && inArena && !g.approached && this.present(g)) {
      g.approached = true;
      this.tip(`💤 ${GIANT_TEXTS[g.id].name} duerme. Ve al centro para despertarlo`, 5);
      this.talk(`📜 ${GIANT_TEXTS[g.id].hint}`);
    }
    if (g && !inArena) g.approached = false;
    this.hitBtn.hidden = !(awake && inArena && canPlay);
    const ph = g ? g.info.def.phases[g.snap.phase] : null;
    this.callBtn.hidden = !(awake && inArena && canPlay && ph?.distract && g!.targetTok !== this.myTok);
    // Flecha hacia la arena en la dimensión (o en la noche de luna llena).
    let target: Giant | null = null;
    const dim = dimAt(me.x);
    for (const x of this.giants) if (x.site && x.info.dim === dim && this.present(x)) target = x;
    if (target && target.site && canPlay) {
      const dx = target.site.x - me.x, dz = target.site.z - me.z;
      const d = Math.hypot(dx, dz);
      if (d > target.r + 6 && d < 400) {
        const yaw = this.ctx.player.yaw;
        const sx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
        const sy = -dx * Math.sin(yaw) - dz * Math.cos(yaw);
        const deg = (Math.atan2(sx, sy) * 180) / Math.PI;
        this.arrow.hidden = false;
        this.arrow.innerHTML = `<b style="display:inline-block;transform:rotate(${deg.toFixed(0)}deg)">⬆</b> ${GIANT_TEXTS[target.id].emoji} Gigante ${Math.round(d)} m`;
        return;
      }
    }
    this.arrow.hidden = true;
  }

  private tip(text: string, sec: number, urgent = false): void {
    this.barTip.textContent = text;
    this.barTip.classList.toggle('urgent', urgent);
    this.tipLeft = sec;
    if (this.bar.hidden && this.deps.canPlay()) this.ctx.say(text);
  }

  private talk(text: string): void {
    this.barTalk.textContent = text;
    this.talkLeft = 4;
  }
}

function raySphere(o: THREE.Vector3, d: THREE.Vector3, c: THREE.Vector3, r: number): number | null {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : cc < 0 ? 0 : null;
}

function injectStyles(): void {
  if (document.getElementById('gb-styles')) return;
  const st = document.createElement('style');
  st.id = 'gb-styles';
  st.textContent = `
    .gb-bar{position:absolute;top:calc(env(safe-area-inset-top) + 96px);left:50%;transform:translateX(-50%);width:min(46vw,400px);z-index:14;
      pointer-events:none;text-align:center;font-family:system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000}
    .gb-bar[hidden]{display:none}
    .gb-name{font:800 14px system-ui;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .gb-hp{height:12px;border-radius:6px;background:rgba(0,0,0,.55);border:2px solid #fff;overflow:hidden;margin:2px 0}
    .gb-hp i{display:block;height:100%;width:100%;background:linear-gradient(90deg,#ff4d6d,#ffb703);transition:width .2s}
    .gb-bar.rest .gb-hp{box-shadow:0 0 10px #ffe066}
    .gb-tip{font:800 14px system-ui;min-height:0;background:rgba(0,0,0,.45);border-radius:10px;padding:0 8px;display:inline-block}
    .gb-tip:empty,.gb-talk:empty{display:none}
    .gb-tip.urgent{background:#c0392b;animation:gbBlink .4s ease-in-out infinite alternate}
    @keyframes gbBlink{from{transform:scale(1)}to{transform:scale(1.06)}}
    .gb-talk{font:700 13px system-ui;margin-top:3px;background:rgba(23,34,52,.75);border-radius:10px;padding:2px 8px;display:inline-block}
    .gb-arrow{position:absolute;top:calc(env(safe-area-inset-top) + 96px);left:50%;transform:translateX(-50%);z-index:14;pointer-events:none;
      background:rgba(0,0,0,.5);color:#fff;border-radius:14px;padding:4px 12px;font:800 15px system-ui}
    .gb-arrow[hidden]{display:none}
    .gb-arrow b{font-size:20px}
    .fun-ctx.gb-hit{background:#d62828;min-height:60px;min-width:170px;font-size:20px}
    .fun-ctx.gb-call{background:#7b5cff}
    @media (min-height:500px){.gb-bar,.gb-arrow{top:calc(env(safe-area-inset-top) + 110px)}}
  `;
  document.head.appendChild(st);
}
