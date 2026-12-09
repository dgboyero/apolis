import type * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import type { SoundName } from '../audio/Audio';
import type { Net } from '../net/Net';
import type { RemotePlayers } from '../net/RemotePlayers';
import type { Fun } from '../fun/Fun';
import { profile as funProfile, saveProfile as saveFunProfile } from '../fun/FunState';
import { MINIS, type MiniEntry } from './catalog';
import { loadMiniStats, saveMiniStats, type MiniStats } from './stats';

// Minijuegos v2: registro común (libro de capítulos, premios, red y zonas del mundo).
// Cada minijuego vive en su carpeta de src/mini/ y se carga solo al jugarlo.

export interface MiniNet {
  readonly active: boolean; // hay partida con amigos
  readonly host: boolean;
  me(): string; // id propio en la sala ('host' si eres el anfitrión)
  myName(): string;
  peers(): Array<{ id: string; name: string }>; // los demás jugadores conectados
  send(kind: string, data: Record<string, unknown>): void; // a todos (el anfitrión reparte)
  on(kind: string, fn: (from: string, data: Record<string, unknown>) => void): () => void;
  // Verdadero si el mensaje lo mandó el anfitrión (no un invitado reenviado por él). En el anfitrión, siempre false.
  fromHost(from: string): boolean;
  selfId(): string; // id propio tal y como lo ven los demás
}

export interface MiniApi {
  ctx: GameContext;
  renderer: THREE.WebGLRenderer;
  playerName(): string;
  playerColor: string;
  sound(name: SoundName): void;
  coins(n: number): void;
  give(item: string, n: number): void;
  say(text: string): void;
  unlock(id: string): boolean; // premio de colección (muebles y ropa de la Diversión). true si es nuevo
  mathLevel(): number; // nivel de mates del perfil (1 a 12)
  schoolName(): string; // «El cole» o el nombre de la familia tras iniciar sesión
  stats: MiniStats; // medallas, récords y progreso (localStorage apolis.mini, va a la nube)
  saveStats(): void;
  net: MiniNet;
  family(kind: string): void; // reacción de David y Juncal ('chapter', 'fightWin'...)
}

// Lo que un minijuego en el mundo puede hacer cada frame (escondite, el cole...).
export interface MiniWorldPart {
  attach?(seed: number, guest: boolean): void; // dentro de world.beginBaseline: lo que construya no se guarda
  update?(dt: number, enabled: boolean): void;
}

export interface MiniDeps {
  ctx: GameContext;
  renderer: THREE.WebGLRenderer;
  net: Net;
  remotePlayers: RemotePlayers;
  fun: Fun;
  sound(name: SoundName): void;
  playerName(): string;
  mathLevel(): number;
  family(kind: string): void;
  play(id: string): void; // abre un minijuego a pantalla completa (main congela el mundo)
}

export class Minis {
  readonly stats: MiniStats = loadMiniStats();
  private school: string | null = null;
  private readonly listeners = new Map<string, Set<(from: string, data: Record<string, unknown>) => void>>();
  private readonly parts: MiniWorldPart[] = [];
  readonly api: MiniApi;

  constructor(private readonly deps: MiniDeps) {
    const { ctx, net, fun } = deps;
    // Mensajes de minijuegos por el canal de la Diversión ('funx', fiable, el anfitrión los reparte).
    fun.incoming.add((from, message) => {
      const m = message as unknown as { t?: string; mini?: unknown; d?: unknown };
      if (m.t !== 'funx' || typeof m.mini !== 'string') return;
      const data = (m.d && typeof m.d === 'object' ? m.d : {}) as Record<string, unknown>;
      this.listeners.get(m.mini)?.forEach((fn) => fn(from, data));
    });
    const miniNet: MiniNet = {
      get active() { return net.isHost || net.isGuest; },
      get host() { return !net.isGuest; },
      me: () => (net.isGuest ? 'me' : 'host'),
      myName: () => deps.playerName(),
      peers: () => deps.remotePlayers.list().map((p) => ({ id: p.id, name: p.name })),
      send: (kind, data) => fun.sendEvent({ t: 'funx', mini: kind, d: data }),
      fromHost: (from) => net.isGuest && !!from && from === net.hostPeerId,
      selfId: () => net.myPeerId ?? '',
      on: (kind, fn) => {
        let set = this.listeners.get(kind);
        if (!set) this.listeners.set(kind, (set = new Set()));
        set.add(fn);
        return () => set!.delete(fn);
      },
    };
    this.api = {
      ctx,
      renderer: deps.renderer,
      playerName: deps.playerName,
      playerColor: '#4d947c',
      sound: deps.sound,
      coins: (n) => { if (n > 0) ctx.inventory.add('coins', Math.round(n)); },
      give: (item, n) => { if (n > 0) ctx.inventory.add(item as never, n); },
      say: (text) => ctx.say(text),
      unlock: (id) => {
        if (funProfile.unlocked.includes(id)) return false;
        funProfile.unlocked.push(id);
        saveFunProfile();
        return true;
      },
      mathLevel: deps.mathLevel,
      schoolName: () => this.school ?? 'El cole',
      stats: this.stats,
      saveStats: () => saveMiniStats(this.stats),
      net: miniNet,
      family: deps.family,
    };
  }

  // Partes que viven en el mundo (edificio del cole, escondite). Se registran al montar.
  addPart(part: MiniWorldPart): void {
    this.parts.push(part);
  }

  // Dentro de la base del mundo (main llama entre beginBaseline y endBaseline).
  attachWorld(seed: number, guest: boolean): void {
    for (const p of this.parts) p.attach?.(seed, guest);
  }

  update(dt: number, enabled: boolean): void {
    for (const p of this.parts) p.update?.(dt, enabled);
  }

  // Con la cuenta de la familia: nombre del cole (campo schoolName de la configuración, si existe).
  attachOnline(svc: { familyText(field: string): Promise<string | null> } | null): void {
    if (!svc) return;
    const read = (): void => {
      void svc.familyText('schoolName').then((name) => { this.school = name; }).catch(() => {});
    };
    read();
    addEventListener('apolis-online', (e) => {
      const phase = (e as CustomEvent<{ phase: string }>).detail?.phase;
      if (phase === 'in') read();
      else if (phase === 'out') this.school = null;
    });
  }

  entries(): MiniEntry[] {
    return MINIS;
  }

  // Juega un minijuego a pantalla completa. Lo llama main dentro de playChapter (mundo congelado).
  async play(id: string, arg?: string): Promise<void> {
    const entry = MINIS.find((m) => m.id === id);
    if (!entry) return;
    swallowGhostClick();
    const mod = await entry.load();
    await mod.play(this.api, arg);
    this.stats.played[id] = (this.stats.played[id] ?? 0) + 1;
    saveMiniStats(this.stats);
  }

  open(id: string, arg?: string): void {
    this.deps.play(arg ? `${id}:${arg}` : id);
  }
}

// El toque que abre un minijuego (botón del mundo que actúa al apoyar el dedo) genera después un click
// en lo que haya debajo del dedo, que ya es el menú del minijuego. Ese click se descarta hasta el siguiente toque.
function swallowGhostClick(): void {
  const guard = (e: MouseEvent): void => {
    if (e.detail === 0) return;
    e.stopPropagation();
    e.preventDefault();
  };
  const release = (): void => {
    removeEventListener('click', guard, true);
    removeEventListener('pointerdown', release, true);
  };
  addEventListener('click', guard, true);
  addEventListener('pointerdown', release, true);
  setTimeout(release, 1500);
}
