import type { GameContext } from '../game/GameContext';
import type { GameMessage, Net } from '../net/Net';
import type { RemotePlayers } from '../net/RemotePlayers';
import { addContextButton } from '../ui/ContextActions';
import { profile, petLevel } from './FunState';
import { Pet, RemotePets, PET_INFO, PET_KINDS } from './Pet';
import { injectFunStyles, funButton, setFunVolume } from './ui';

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
}

// Punto de entrada de la diversión: mascota, estrellas, carreras de dragón, ropa, muebles y álbum.
// main.ts solo crea esto, le pasa los eventos y llama a update.
export class Fun {
  readonly pet: Pet;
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
  readonly tickers = new Set<(dt: number) => void>();

  constructor(private readonly ctx: GameContext, private readonly deps: FunDeps) {
    injectFunStyles();
    setFunVolume(deps.sfxVolume);
    this.pet = new Pet(ctx, { stars: () => [], event: (n) => this.event(n) });
    this.remotePets = new RemotePets(ctx.scene);

    this.button = funButton('🎉', 'fun-btn', () => this.open());
    this.button.id = 'btn-fun';
    this.button.title = 'Diversión: mascota, estrellas, carreras y más';
    this.button.setAttribute('aria-label', 'Diversión');
    this.badge.className = 'fun-badge';
    this.badge.hidden = true;
    this.dot.className = 'fun-dot';
    this.dot.textContent = '!';
    this.button.append(this.badge, this.dot);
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

    this.addTab({ id: 'pet', icon: '🐾', label: 'Mascota', render: (b) => this.renderPet(b) });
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

  refreshBadge(): void {
    this.dot.hidden = !!profile.pet;
    this.button.classList.toggle('pulse', !profile.pet);
  }

  open(tab?: string): void {
    if (tab) this.current = tab;
    if (document.pointerLockElement) document.exitPointerLock();
    this.panel.hidden = false;
    this.render();
  }

  close(): void {
    this.panel.hidden = true;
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
        : `Acarícialo y dale de comer para que suba de nivel. Cuanto más nivel, más lejos huele cofres, minerales y estrellas.`;
      b.append(h, bar, p);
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
    this.pet.update(dt);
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
    // El anfitrión pone quién lo manda y lo reenvía a los demás invitados.
    const id = net.isHost ? from : typeof message.id === 'string' ? message.id : from;
    if (net.isHost) {
      for (const guest of net.guestIds) if (guest !== from) net.sendGame({ ...message, id }, guest);
    }
    const owner = this.deps.remotePlayers.nameOf(id) ?? 'tu amigo';
    if ('p' in message) this.remotePets.receive(id, message.p, owner);
    this.incoming.forEach((fn) => fn(id, message));
  }
}

