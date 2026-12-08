import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { addContextButton } from '../ui/ContextActions';
import { Block } from '../world/blocks';
import { MathPad, button, el, type SessionOpts } from './MathPad';
import { TOPICS, changeProblem, makeProblem, topicsFor, type Topic } from './Problems';
import { MEDALS, levelCap, award, completeDaily, dailyDone, loadProfile, saveProfile, type LearnProfile } from './Profile';

// Retos de mates metidos en el juego (v0.8): cofres con candado, puertas de mazmorra, retos de David y Juncal,
// tablón de la aldea, descuento en la tienda, reto del día con racha y la Academia del libro de capítulos.

interface GameLike {
  treasures: { lock?: ((open: () => void) => void) | null } | null;
  family: unknown;
}

export interface LearningHooks {
  game: () => GameLike | null;
  active: () => boolean; // jugando, sin lucha, capítulo ni tutorial
  sound: (name: 'coin' | 'pickup' | 'place') => void;
}

const LOCK_PLACES = ['dungeon1', 'dungeon2', 'dungeon3', 'dungeon4', 'palace', 'maze1', 'maze2'];
const FAMILY_COOLDOWN = 120;
const BOARD_COOLDOWN = 300;

export class Learning {
  readonly pad: MathPad;
  private readonly doorBtn = ctxButton();
  private readonly boardBtn = ctxButton();
  private readonly familyBtn = ctxButton();
  private doorKey: string | null = null;
  private familyWho: 'David' | 'Juncal' | null = null;
  private lockedGame: GameLike | null = null;
  private readonly cooldown: Record<string, number> = {};
  private readonly signs = new THREE.Group();
  private signsFor = '';
  private playTime = 0;
  // El tablón de retos va dentro del tablón de la aldea (pestaña de mates): sin botón propio.
  boardInVillage = false;
  private nudged = false;

  constructor(private readonly ctx: GameContext, private readonly hooks: LearningHooks) {
    this.pad = new MathPad(hooks.sound);
    ctx.scene.add(this.signs);
    for (const b of [this.doorBtn, this.boardBtn, this.familyBtn]) addContextButton(ctx.hud, b);
    this.doorBtn.addEventListener('click', () => this.openDoor());
    this.boardBtn.addEventListener('click', () => this.openBoard());
    this.familyBtn.addEventListener('click', () => this.openFamily());
    // Mientras se piensa un reto nadie te quita vida.
    const damage = ctx.health.damage.bind(ctx.health);
    ctx.health.damage = (n: number) => {
      if (!this.pad.isOpen) damage(n);
    };
    window.setInterval(() => this.tick(0.25), 250);
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { __apolisLearn: this });
  }

  get isOpen(): boolean {
    return this.pad.isOpen;
  }

  private tick(dt: number): void {
    const g = this.hooks.game();
    const active = !!g && this.hooks.active() && !this.pad.isOpen && !anyPanelOpen();
    for (const k of Object.keys(this.cooldown)) this.cooldown[k] -= dt;
    this.hookChapterMenu();
    this.hookShop();
    if (!g || !active) {
      this.doorBtn.hidden = this.boardBtn.hidden = this.familyBtn.hidden = true;
      return;
    }
    if (this.lockedGame !== g && g.treasures) {
      this.lockedGame = g;
      g.treasures.lock = (open) => this.openChest(open);
    }
    this.placeSigns();
    const pos = this.ctx.player.pos;
    const near = (p: THREE.Vector3 | undefined | null, r: number) =>
      !!p && Math.hypot(p.x - pos.x, p.z - pos.z) < r && Math.abs(p.y - pos.y) < 6;

    // Candados mágicos en mazmorras, palacio y laberintos (una vez por sitio).
    const profile = loadProfile();
    this.doorKey = null;
    for (const key of LOCK_PLACES) {
      const p = this.ctx.places.get(key);
      if (p && near(p, 4.5) && !profile.doors.includes(placeId(key, p))) { this.doorKey = key; break; }
    }
    this.doorBtn.hidden = !this.doorKey;
    if (this.doorKey) this.doorBtn.textContent = '🔐 Candado mágico: +20 🪙';

    // Tablón de retos en la aldea.
    const village = this.ctx.places.get('village');
    this.boardBtn.hidden = this.boardInVillage || !near(village, 6);
    this.boardBtn.textContent = (this.cooldown.board ?? 0) > 0 ? '📋 Tablón: vuelve en un rato' : '📋 Tablón de retos: +12 🪙';
    this.boardBtn.disabled = (this.cooldown.board ?? 0) > 0;

    // David o Juncal proponen un reto si estás a su lado.
    const fam = g.family as { davidPos?: THREE.Vector3; juncalPos?: THREE.Vector3 };
    this.familyWho = near(fam.davidPos, 4) && (this.cooldown.David ?? 0) <= 0 ? 'David'
      : near(fam.juncalPos, 4) && (this.cooldown.Juncal ?? 0) <= 0 ? 'Juncal' : null;
    this.familyBtn.hidden = !this.familyWho || !!this.doorKey;
    // Un solo reto a la vez: candado, luego familia, luego tablón.
    if (this.doorKey || this.familyWho) this.boardBtn.hidden = true;
    if (this.familyWho) this.familyBtn.textContent = `🧮 Reto de ${this.familyWho}: +8 🪙`;

    // Un aviso por partida si no ha hecho el reto del día.
    this.playTime += dt;
    if (!this.nudged && this.playTime > 120 && !dailyDone(profile)) {
      this.nudged = true;
      this.ctx.say('📅 Tienes el reto del día en el libro 📖, en la Academia');
    }
  }

  private give(coins: number, gems: number): string {
    if (coins > 0) this.ctx.inventory.add('coins', coins);
    if (gems > 0) this.ctx.inventory.add(Block.DiamondOre, gems);
    const parts = [];
    if (coins > 0) parts.push(`${coins} 🪙`);
    if (gems > 0) parts.push(`${gems} 💎`);
    return parts.join(' y ');
  }

  private session(opts: SessionOpts): Promise<unknown> {
    return this.pad.run(opts);
  }

  private openChest(open: () => void): void {
    if (this.pad.isOpen || !this.hooks.active()) return;
    void this.session({
      title: '🔐 Cofre con candado',
      intro: 'Este cofre tiene un candado de números. ¡Resuelve el reto para abrirlo!',
      count: 1,
      finish: (_r, p) => {
        p.gems++;
        open();
        return `¡El cofre se abre! Te llevas su tesoro y además ${this.give(3, 1)}.`;
      },
    });
  }

  private openDoor(): void {
    const key = this.doorKey;
    const p = key ? this.ctx.places.get(key) : null;
    if (!key || !p) return;
    const what = key.startsWith('dungeon') ? 'la mazmorra' : key === 'palace' ? 'el palacio' : 'el laberinto';
    void this.session({
      title: '🔐 Candado mágico',
      intro: `La puerta de ${what} tiene un candado mágico con 3 retos.`,
      count: 3,
      // Un nivel más que el del niño, salvo si ya está en el techo de su curso.
      make: (level) => makeProblem(Math.min(level + 1, Math.max(level, levelCap(loadProfile())))),
      finish: (_r, prof) => {
        prof.doors.push(placeId(key, p));
        prof.gems += 2;
        this.signsFor = '';
        return `¡Candado abierto! Ganas ${this.give(20, 2)}.`;
      },
    });
  }

  // Para la pestaña de mates del tablón de la aldea.
  boardLabel(): string {
    return (this.cooldown.board ?? 0) > 0 ? '📋 Vuelve en un rato' : '🧮 Hacer los retos: +12 🪙';
  }

  boardReady(): boolean {
    return (this.cooldown.board ?? 0) <= 0;
  }

  openBoardChallenge(): void {
    if (this.pad.isOpen || !this.boardReady()) return;
    this.openBoard();
  }

  private openBoard(): void {
    void this.session({
      title: '📋 Tablón de la aldea',
      intro: 'Los aldeanos necesitan ayuda con estas cuentas.',
      count: 3,
      make: (level) => makeProblem(level, Math.random() < 0.6 ? 'problema' : undefined),
      finish: (_r, p) => {
        this.cooldown.board = BOARD_COOLDOWN;
        p.gems++;
        return `¡Gracias por ayudar a la aldea! Ganas ${this.give(12, 1)}.`;
      },
    });
  }

  private openFamily(): void {
    const who = this.familyWho;
    if (!who) return;
    const intro = who === 'David' ? 'David: «A ver si me ganas a esto, campeón»' : 'Juncal: «Te reto, cariño. Si lo sacas, te doy monedas»';
    void this.session({
      title: `🧮 Reto de ${who}`, intro, count: 2,
      finish: () => {
        this.cooldown[who] = FAMILY_COOLDOWN;
        return `${who}: «¡Muy bien!» Ganas ${this.give(8, 0)}.`;
      },
    });
  }

  // Botón de descuento dentro de la tienda abierta (una vez cada vez que se abre).
  private hookShop(): void {
    const title = document.querySelector('dialog.apolis-economy[open] #apolis-shop-title');
    const dialog = title?.closest('dialog') as HTMLDialogElement | null;
    document.querySelectorAll('dialog.apolis-economy:not([open])').forEach((d) => {
      delete (d as HTMLElement).dataset.learnShop;
      d.querySelector('.learn-discount')?.remove();
    });
    if (!dialog || dialog.dataset.learnShop) return;
    dialog.dataset.learnShop = '1';
    const b = button('🧮 Descuento', 'apolis-economy-button learn-discount', () => {
      b.remove();
      void this.session({
        title: '🧮 Descuento de la tienda',
        intro: 'Si calculas bien el cambio, el tendero te hace un descuento.',
        count: 1,
        make: (level) => changeProblem(level),
        finish: () => `¡Bien calculado! Te hacen un descuento de ${this.give(4, 0)}.`,
      });
    });
    b.style.cssText = 'margin-left:auto;margin-right:8px;background:#ffe08a;font-weight:800';
    title?.parentElement?.insertBefore(b, title.nextSibling);
  }

  // Añade la Academia al libro de capítulos sin tocar Chapters.ts.
  private hookChapterMenu(): void {
    const menu = document.querySelector<HTMLElement>('.chapter-menu');
    if (!menu || menu.hidden || menu.querySelector('.learn-academy')) return;
    const p = loadProfile();
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'learn-academy';
    b.textContent = `🎓 Academia de mates${dailyDone(p) ? '' : ' 📅'}`;
    b.style.background = '#f0a500';
    b.style.color = '#172234';
    // click y no pointerdown: así el mismo toque no pulsa también el botón que aparece debajo.
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      menu.hidden = true;
      this.openAcademy();
    });
    menu.insertBefore(b, menu.querySelector('h2')?.nextSibling ?? null);
  }

  openAcademy(): void {
    this.pad.showCustom((body, close) => {
      const p = loadProfile();
      const head = el('div', 'learn-head');
      head.append(el('b', 'learn-title', '🎓 Academia de mates'), el('span', 'learn-chip', `Nivel ${p.level}`),
        el('span', 'learn-chip', `🔥 ${dailyDone(p) || p.daily.streak ? p.daily.streak : 0}`), el('span', 'learn-chip', `🏅 ${p.medals.length}`));
      const x = button('✕', 'learn-x', close);
      x.setAttribute('aria-label', 'Cerrar');
      head.appendChild(x);
      const menu = el('div', 'learn-menu');
      const go = (fn: () => void) => () => { close(); setTimeout(fn, 0); };
      menu.append(
        button(dailyDone(p) ? '📅 Reto del día ✅ hecho' : '📅 Reto del día (5 retos)', dailyDone(p) ? 'alt' : '', go(() => this.daily())),
        button('⏱ Contrarreloj de 60 s', '', go(() => this.timed())),
        button('🎯 Práctica (5 retos)', '', go(() => this.practice())),
        button('📚 Elegir tema', '', () => this.topicMenu(body, close)),
        button('🏅 Medallas', 'alt', () => this.statsView(body, close)),
        button('🎒 Cambiar curso', 'alt', go(() => void this.pad.chooseGrade())),
      );
      body.append(head, menu);
    });
  }

  private topicMenu(body: HTMLElement, close: () => void): void {
    const p = loadProfile();
    body.replaceChildren();
    const head = el('div', 'learn-head');
    head.append(el('b', 'learn-title', '📚 ¿Qué quieres practicar?'));
    head.appendChild(button('✕', 'learn-x', close));
    const menu = el('div', 'learn-menu');
    const open = topicsFor(p.level);
    for (const t of TOPICS) {
      const ok = open.includes(t.id);
      const b = button(ok ? `${t.emoji} ${t.name}` : `🔒 ${t.name}`, ok ? '' : 'alt', () => { close(); setTimeout(() => this.practice(t.id), 0); });
      b.disabled = !ok;
      menu.appendChild(b);
    }
    body.append(head, menu);
  }

  private statsView(body: HTMLElement, close: () => void): void {
    const p = loadProfile();
    body.replaceChildren();
    const head = el('div', 'learn-head');
    head.append(el('b', 'learn-title', '🏅 Tus medallas'));
    head.appendChild(button('✕', 'learn-x', close));
    const got = MEDALS.filter((m) => p.medals.includes(m.id));
    const stats = el('div', 'learn-stats');
    const lines = [
      `Aciertos: ${p.total} de ${p.tries} retos. Nivel ${p.level}. Gemas ganadas: ${p.gems} 💎.`,
      `Racha del reto del día: ${p.daily.streak} 🔥. Récord del contrarreloj: ${p.bestTimed}.`,
      got.length ? `Medallas: ${got.map((m) => `${m.emoji} ${m.name}`).join(', ')}.` : 'Todavía no tienes medallas. ¡A por la primera!',
      `Te faltan ${MEDALS.length - got.length} medallas por conseguir.`,
    ];
    const strong = TOPICS.filter((t) => (p.topics[t.id]?.ok ?? 0) > 0)
      .map((t) => `${t.emoji} ${t.name} ${p.topics[t.id]!.ok}/${p.topics[t.id]!.ok + p.topics[t.id]!.fail}`);
    if (strong.length) lines.push(`Por temas: ${strong.join(', ')}.`);
    stats.innerHTML = lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('');
    body.append(head, stats);
  }

  daily(): void {
    const p0 = loadProfile();
    if (dailyDone(p0)) {
      void this.practice();
      return;
    }
    void this.session({
      title: '📅 Reto del día', intro: '5 retos al día. Si vienes mañana, la racha crece.', count: 5,
      finish: (_r, p) => {
        const streak = completeDaily(p);
        const medal = streak >= 7 ? award(p, 'racha7') : streak >= 3 ? award(p, 'racha3') : null;
        p.gems += 2;
        const text = `¡Reto del día superado! Racha: ${streak} 🔥. Ganas ${this.give(Math.min(50, 10 + streak * 5), 2)}.`;
        return medal ? `${text} Medalla nueva: ${medal.emoji} ${medal.name}.` : text;
      },
    });
  }

  timed(): void {
    void this.session({
      title: '⏱ Contrarreloj', intro: 'Todos los que puedas en 60 segundos. Si fallas no pasa nada.', count: 999, timed: 60,
      finish: (r, p) => {
        const record = r.solved > p.bestTimed;
        if (record) p.bestTimed = r.solved;
        const medal = r.solved >= 10 ? award(p, 'rayo') : null;
        const prize = r.solved ? `Ganas ${this.give(r.solved * 2, 0)}.` : '¡La próxima vez seguro que más!';
        return `Has resuelto ${r.solved}. ${record ? '¡Récord nuevo! ' : ''}${prize}${medal ? ` Medalla nueva: ${medal.emoji} ${medal.name}.` : ''}`;
      },
    });
  }

  practice(topic?: Topic): void {
    void this.session({
      title: topic ? `🎯 ${TOPICS.find((t) => t.id === topic)?.name ?? 'Práctica'}` : '🎯 Práctica', count: 5, topic,
      finish: (r, p) => {
        const gems = r.firstTry >= 5 ? 1 : 0;
        p.gems += gems;
        return `¡Práctica terminada! ${r.firstTry} a la primera. Ganas ${this.give(r.firstTry * 2 + 2, gems)}.`;
      },
    });
  }

  // Letreros flotantes sobre el tablón y los candados (solo una vez por mundo cargado).
  private placeSigns(): void {
    const village = this.ctx.places.get('village');
    const sig = [...LOCK_PLACES, 'village'].map((k) => {
      const p = this.ctx.places.get(k);
      return p ? `${k}${p.x},${p.z}` : '';
    }).join('|');
    if (sig === this.signsFor) return;
    this.signsFor = sig;
    this.signs.clear();
    if (village) {
      const s = makeLabel('📋 Tablón de retos');
      s.position.set(village.x, village.y + 4, village.z);
      this.signs.add(s);
    }
    const profile = loadProfile();
    for (const key of LOCK_PLACES) {
      const p = this.ctx.places.get(key);
      if (!p || profile.doors.includes(placeId(key, p))) continue;
      const s = makeLabel('🔐 Candado mágico');
      s.position.set(p.x, p.y + 4, p.z);
      this.signs.add(s);
    }
  }
}

function placeId(key: string, p: THREE.Vector3): string {
  return `${key}@${Math.floor(p.x)},${Math.floor(p.z)}`;
}

function anyPanelOpen(): boolean {
  return !!document.querySelector('dialog[open]:not(.learn-pad), .chapter-menu:not([hidden]), .daily-overlay');
}

function ctxButton(): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'learn-ctx';
  b.hidden = true;
  if (!document.getElementById('learn-ctx-style')) {
    const s = document.createElement('style');
    s.id = 'learn-ctx-style';
    s.textContent = `.learn-ctx{min-height:56px;min-width:180px;padding:0 20px;border-radius:16px;border:3px solid #fff;background:#f0a500;
      color:#172234;font-size:19px;font-weight:800;pointer-events:auto;touch-action:manipulation;box-shadow:0 3px 10px rgba(0,0,0,.35)}
      .learn-ctx[hidden]{display:none}.learn-ctx:disabled{opacity:.7}`;
    document.head.appendChild(s);
  }
  return b;
}

function makeLabel(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 64;
  const g = canvas.getContext('2d')!;
  g.fillStyle = 'rgba(240,165,0,0.85)';
  g.fillRect(0, 0, 320, 64);
  g.fillStyle = '#172234';
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 160, 34);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthWrite: false }));
  sprite.scale.set(5, 1, 1);
  return sprite;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
}

export type { LearnProfile };
export { saveProfile };
