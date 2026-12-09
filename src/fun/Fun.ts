import type { GameContext } from '../game/GameContext';
import type { GameMessage, Net } from '../net/Net';
import type { RemotePlayers } from '../net/RemotePlayers';
import { addContextButton } from '../ui/ContextActions';
import { profile, petLevel } from './FunState';
import { Pet, RemotePets, PET_INFO, PET_KINDS } from './Pet';
import { injectFunStyles, funButton, setFunVolume } from './ui';
import { Stars } from './Stars';
import { Album } from './Album';
import { Wardrobe } from './Wardrobe';
import { Furniture } from './Furniture';
import { Races } from './Races';
import { Ride } from './Ride';
import { RIDE_LEVEL, SKILLS } from './Mounts';

// Tamaño máximo (texto JSON) de un mensaje de diversión que se acepta y se reenvía.
const MAX_FUN_BYTES = 16000;
function messageSize(message: unknown): number {
  try {
    return JSON.stringify(message)?.length ?? 0;
  } catch {
    return Infinity;
  }
}

// Pestaña del panel de diversión (botón 🎉): cada módulo pone la suya.
export interface FunTab {
  id: string;
  icon: string;
  label: string;
  render(body: HTMLElement): void;
}

export interface FunDeps {
  net: Net;
  remotePlayers: RemotePlayers;
  sfxVolume: () => number;
  canPlay: () => boolean; // jugando sin ventanas, lucha ni capítulo
  canRide?: () => boolean; // se puede ir montado (fuera de minijuegos, luchas, capítulos y del gran dragón)
}

// Punto de entrada de la diversión: mascota, estrellas, carreras de dragón, ropa, muebles y álbum.
// main.ts solo crea esto, le pasa los eventos y llama a update.
export class Fun {
  readonly pet: Pet;
  readonly stars: Stars;
  readonly album: Album;
  readonly races: Races;
  readonly ride: Ride;
  // Candado de números (lo pone main con los retos de mates). Devuelve false si no se puede abrir ahora.
  mathLock: ((title: string, onOk: () => void) => boolean) | null = null;
  private readonly remotePets: RemotePets;
  private readonly button: HTMLButtonElement;
  private readonly badge = document.createElement('span');
  private readonly dot = document.createElement('span');
  private readonly panel = document.createElement('div');
  private readonly tabsEl = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly tabs: FunTab[] = [];
  private current = 'pet';
  private readonly patBtn: HTMLButtonElement;
  private readonly feedBtn: HTMLButtonElement;
  private sendTimer = 0;
  private interactTimer = 0;
  private started = false;
  // Otros módulos se apuntan aquí para enterarse de lo que pasa (álbum de pegatinas).
  readonly listeners = new Set<(name: string) => void>();
  // Datos extra que viajan con el multijugador (ropa del jugador).
  readonly outgoing: Record<string, unknown> = {};
  readonly incoming = new Set<(id: string, message: GameMessage) => void>();
  // Anfitrión: comprobaciones antes de aceptar y reenviar un mensaje de un invitado (false lo descarta).
  readonly hostChecks = new Set<(from: string, message: GameMessage) => boolean>();
  readonly tickers = new Set<(dt: number) => void>();

  constructor(readonly ctx: GameContext, readonly deps: FunDeps) {
    injectFunStyles();
    setFunVolume(deps.sfxVolume);
    this.stars = new Stars(ctx, {
      isGuest: () => deps.net.isGuest,
      myName: () => deps.net.myName || 'Yo',
      send: (m) => this.sendEvent(m),
      event: (n) => this.event(n),
      mathLock: (onOk) => this.mathLock?.('🔐 Estrella con candado', onOk) ?? false,
      canPlay: () => !this.isOpen && deps.canPlay(),
    }, (b) => addContextButton(ctx.hud, b));
    this.pet = new Pet(ctx, { stars: () => this.stars.remaining(), event: (n) => this.event(n) });
    this.remotePets = new RemotePets(ctx.scene, (id, riding) => deps.remotePlayers.setLift(id, riding ? 0.55 : 0));

    this.button = funButton('🎉', 'fun-btn', () => this.open());
    this.button.id = 'btn-fun';
    this.button.title = 'Diversión: mascota, estrellas, carreras y más';
    this.button.setAttribute('aria-label', 'Diversión');
    this.badge.className = 'fun-badge';
    this.badge.hidden = true;
    this.dot.className = 'fun-dot';
    this.dot.textContent = '!';
    const cap = document.createElement('span');
    cap.className = 'fun-cap';
    cap.textContent = 'Diversión';
    this.button.append(cap, this.badge, this.dot);
    this.button.hidden = true;
    ctx.hud.appendChild(this.button);

    this.panel.className = 'fun-panel';
    this.panel.hidden = true;
    this.panel.id = 'fun-panel';
    this.tabsEl.className = 'fun-tabs';
    this.body.className = 'fun-body';
    this.panel.append(this.tabsEl, this.body);
    for (const t of ['pointerdown', 'touchstart'] as const) this.panel.addEventListener(t, (e) => e.stopPropagation());
    ctx.hud.appendChild(this.panel);

    this.patBtn = funButton('🤚 Acariciar', 'fun-ctx', () => this.pet.pat());
    this.feedBtn = funButton('🍎 Dar de comer', 'fun-ctx feed', () => this.pet.feed());
    this.patBtn.dataset.pet = 'pat';
    this.feedBtn.dataset.pet = 'feed';
    this.patBtn.hidden = this.feedBtn.hidden = true;
    addContextButton(ctx.hud, this.patBtn);
    addContextButton(ctx.hud, this.feedBtn);

    this.addTab({ id: 'pet', icon: '🐶', label: 'Mascota', render: (b) => this.renderPet(b) });
    this.addTab({ id: 'stars', icon: '⭐', label: 'Estrellas', render: (b) => this.stars.render(b) });
    this.listeners.add((n) => { if (n === 'star') this.refreshBadge(); });
    new Wardrobe(this);
    new Furniture(this);
    this.ride = new Ride(this);
    this.races = new Races(this);
    this.album = new Album(this);
    this.refreshBadge();
  }

  addTab(tab: FunTab, before?: string): void {
    const i = before ? this.tabs.findIndex((t) => t.id === before) : -1;
    if (i >= 0) this.tabs.splice(i, 0, tab);
    else this.tabs.push(tab);
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  // Se llama al entrar a jugar.
  start(): void {
    this.started = true;
    this.button.hidden = false;
    if (this.pet.kind) this.pet.placeNearPlayer();
    this.refreshBadge();
  }

  setBadge(text: string): void {
    this.badge.textContent = text;
    this.badge.hidden = !text;
  }

  // Datos de este mundo (estrellas, muebles): los llama main al montar la partida.
  attachWorld(seed: number, guest: boolean, data: unknown): void {
    const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    this.stars.load(seed, guest, d.stars);
    this.worldHooks.forEach((fn) => fn(d, guest));
    this.refreshBadge();
  }

  // Lo que se guarda con el mundo (solo partida propia) y lo que recibe el invitado.
  serialize(): Record<string, unknown> {
    const out: Record<string, unknown> = { stars: this.stars.serialize() };
    this.worldSavers.forEach((fn) => fn(out));
    return out;
  }

  readonly worldHooks = new Set<(data: Record<string, unknown>, guest: boolean) => void>();
  readonly worldSavers = new Set<(out: Record<string, unknown>) => void>();

  // Marcadores del mapa: estrellas ya encontradas.
  mapMarkers(): Array<{ x: number; z: number; icon: string; label: string; color: string }> {
    return this.stars.foundSpots().map((s) => ({ x: s.x + 0.5, z: s.z + 0.5, icon: '⭐', label: '', color: '#ffd23f' }));
  }

  // Evento fiable a los demás jugadores (estrella cogida, mueble puesto).
  sendEvent(message: Record<string, unknown>): void {
    const net = this.deps.net;
    if (!net.isGuest && !net.isHost) return;
    net.sendGame(message as GameMessage);
  }

  refreshBadge(): void {
    const n = this.stars.foundCount;
    this.setBadge(n ? `⭐${n}` : '');
    this.dot.hidden = !!profile.pet;
    this.button.classList.toggle('pulse', !profile.pet);
  }

  open(tab?: string): void {
    if (tab) this.current = tab;
    if (document.pointerLockElement) document.exitPointerLock();
    this.panel.hidden = false;
    document.body.classList.add('fun-open');
    this.render();
  }

  close(): void {
    this.panel.hidden = true;
    document.body.classList.remove('fun-open');
  }

  render(): void {
    if (this.panel.hidden) return;
    this.tabsEl.innerHTML = '';
    for (const tab of this.tabs) {
      const b = funButton('', tab.id === this.current ? 'sel' : '', () => {
        this.current = tab.id;
        this.render();
      });
      b.dataset.funTab = tab.id;
      const icon = document.createElement('b');
      icon.textContent = tab.icon;
      b.append(icon, tab.label);
      this.tabsEl.appendChild(b);
    }
    const close = funButton('✖', 'fun-close', () => this.close());
    close.dataset.funClose = '';
    close.setAttribute('aria-label', 'Cerrar');
    this.tabsEl.appendChild(close);
    this.body.innerHTML = '';
    this.body.scrollTop = 0;
    (this.tabs.find((t) => t.id === this.current) ?? this.tabs[0]).render(this.body);
  }

  private renderPet(b: HTMLElement): void {
    const h = document.createElement('h2');
    const pet = this.pet;
    if (pet.kind) {
      const info = PET_INFO[pet.kind];
      const lv = petLevel(profile.petXp[pet.kind]);
      h.textContent = `${info.emoji} ${info.name}, nivel ${lv.level}`;
      const bar = document.createElement('div');
      bar.className = 'fun-bar';
      const fill = document.createElement('i');
      fill.style.width = `${Math.round((lv.into / lv.need) * 100)}%`;
      bar.appendChild(fill);
      const p = document.createElement('p');
      p.textContent = lv.level >= 10 ? '¡Nivel máximo! Es la mascota más lista del mundo.'
        : lv.level < RIDE_LEVEL ? `Dale de comer y acarícialo. En el nivel ${RIDE_LEVEL} podrás montarlo con el botón Montar.`
          : 'Acarícialo, dale de comer y móntalo para que suba de nivel y gane habilidades.';
      // Habilidades de montura: las ganadas en color y las que faltan con su nivel.
      const skills = document.createElement('div');
      skills.className = 'fun-skills';
      for (const k of SKILLS[pet.kind]) {
        const tag = document.createElement('span');
        const got = k.level <= lv.level;
        tag.textContent = `${k.icon} ${k.name}${got ? '' : ` · nivel ${k.level}`}`;
        tag.title = k.text;
        tag.style.cssText = `display:inline-block;margin:2px 4px 2px 0;padding:3px 8px;border-radius:10px;font-weight:700;font-size:13px;${got ? 'background:#2e9d5b;color:#fff' : 'background:#e8e8e8;color:#666'}`;
        skills.appendChild(tag);
      }
      b.append(h, bar, p, skills);
    } else {
      h.textContent = '¡Elige tu mascota!';
      const p = document.createElement('p');
      p.textContent = 'Te seguirá a todas partes, saltará contigo y te avisará cuando huela un cofre, un mineral o una estrella.';
      b.append(h, p);
    }
    const row = document.createElement('div');
    row.className = 'fun-row';
    for (const kind of PET_KINDS) {
      const info = PET_INFO[kind];
      const card = document.createElement('div');
      card.className = `fun-card${pet.kind === kind ? ' sel' : ''}`;
      const big = document.createElement('div');
      big.className = 'big';
      big.textContent = info.emoji;
      const name = document.createElement('b');
      name.textContent = `${info.label} ${info.name}`;
      const txt = document.createElement('small');
      const lvl = petLevel(profile.petXp[kind]).level;
      txt.textContent = `${info.text} Nivel ${lvl}.`;
      const go = funButton(pet.kind === kind ? 'Es tu mascota' : 'Elegir', 'fun-go', () => {
        const first = !profile.pet;
        this.ride.stop();
        pet.setKind(kind);
        if (first) {
          this.ctx.inventory.add('apple', 3);
          this.ctx.say(`¡${info.name} es tu mascota! Te regalo 3 manzanas para darle de comer`);
        }
        this.event('petChosen');
        this.refreshBadge();
        this.close();
      });
      go.dataset.petPick = kind;
      go.disabled = pet.kind === kind;
      card.append(big, name, txt, go);
      row.appendChild(card);
    }
    b.appendChild(row);
  }

  event(name: string): void {
    this.listeners.forEach((fn) => fn(name));
  }

  update(dt: number): void {
    if (!this.started) return;
    this.pet.sniffRiding = !!this.pet.kind && this.ride.riding && SKILLS[this.pet.kind].some((k) => k.id === 'sniff' && k.level <= this.pet.level);
    this.pet.update(dt);
    this.ride.update(dt);
    this.stars.update(dt);
    this.remotePets.update(dt);
    this.tickers.forEach((t) => t(dt));
    if ((this.interactTimer -= dt) <= 0) {
      this.interactTimer = 0.2;
      const show = !this.isOpen && this.pet.canInteract();
      this.patBtn.hidden = this.feedBtn.hidden = !show;
    }
    this.sync(dt);
  }

  // Multijugador: cada 0,4 s mandas tu mascota y tu ropa. El anfitrión lo reparte a los demás.
  private sync(dt: number): void {
    if ((this.sendTimer -= dt) > 0) return;
    this.sendTimer = 0.4;
    const net = this.deps.net;
    if (!net.isGuest && !net.isHost) return;
    net.sendGame({ t: 'fun', p: this.pet.pose(), ...this.outgoing });
  }

  receive(message: GameMessage, from: string): void {
    const net = this.deps.net;
    // Seguridad: mensajes enormes fuera (el anfitrión los multiplicaría a todos).
    if (messageSize(message) > MAX_FUN_BYTES) return;
    // Mensajes que solo manda el anfitrión (estado del gigante, victoria, museo). Un invitado no puede mandarlos
    // ni al anfitrión ni, reenviados por él, a los demás (los reenviados llevan id).
    const hostOnly = message.gb === 's' || message.gb === 'ev' || message.gb === 'win' || message.mus === 'set';
    if (hostOnly && (net.isHost || typeof message.id === 'string')) return;
    // El anfitrión pone quién lo manda y lo reenvía a los demás invitados.
    const id = net.isHost ? from : typeof message.id === 'string' ? message.id : from;
    if (net.isHost) {
      for (const check of this.hostChecks) if (!check(from, message)) return;
      for (const guest of net.guestIds) if (guest !== from) net.sendGame({ ...message, id }, guest);
    }
    const owner = this.deps.remotePlayers.nameOf(id) ?? 'tu amigo';
    if ('p' in message) this.remotePets.receive(id, message.p, owner);
    if (message.t === 'funx' && 'star' in message) this.stars.receive(message);
    this.incoming.forEach((fn) => fn(id, message));
  }
}

