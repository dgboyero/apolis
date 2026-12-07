import type { GameContext } from '../game/GameContext';

// Tutorial de la primera partida: seis pasos cortos con un globo y una flecha.
// Se puede saltar y se recuerda en el dispositivo.
export type TutorialEvent = 'break' | 'place' | 'backpack';

interface Step {
  id: string;
  text: (touch: boolean) => string;
  // Elemento al que apunta la flecha (si no hay, el globo va arriba en el centro).
  target?: string;
  // Paso cumplido si devuelve true (se mira cuatro veces por segundo).
  done?: () => boolean;
  event?: TutorialEvent;
}

const KEY = 'apolis.tutorial';

export function tutorialDone(): boolean {
  try {
    return localStorage.getItem(KEY) === 'hecho';
  } catch {
    return true;
  }
}

export class Tutorial {
  private readonly box: HTMLDivElement;
  private readonly text: HTMLDivElement;
  private readonly arrow: HTMLDivElement;
  private readonly compass: HTMLSpanElement;
  private readonly steps: Step[];
  private index = 0;
  private timer = 0;
  private startX = 0;
  private startZ = 0;
  private startYaw = 0;
  private finished = false;

  constructor(private readonly ctx: GameContext, private readonly touch: boolean) {
    const { player } = ctx;
    const village = () => ctx.places.get('village');
    this.steps = [
      {
        id: 'move',
        text: (t) => (t ? 'Mueve la rueda de la izquierda para andar' : 'Anda con las teclas W A S D'),
        target: touch ? '#stick' : undefined,
        done: () => Math.hypot(player.pos.x - this.startX, player.pos.z - this.startZ) > 3,
      },
      {
        id: 'look',
        text: (t) => (t ? 'Desliza el dedo por la pantalla para mirar' : 'Mueve el ratón para mirar'),
        done: () => Math.abs(player.yaw - this.startYaw) > 0.8,
      },
      {
        id: 'break',
        text: (t) => (t ? 'Apunta a un bloque con la cruz y pulsa ⛏ para romperlo' : 'Apunta a un bloque y haz clic izquierdo para romperlo'),
        target: touch ? '#btn-break' : '#crosshair',
        event: 'break',
      },
      {
        id: 'place',
        text: (t) => (t ? 'Ahora pulsa ▣ para poner un bloque' : 'Haz clic derecho para poner un bloque'),
        target: touch ? '#btn-place' : '#crosshair',
        event: 'place',
      },
      {
        id: 'backpack',
        text: (t) => (t ? 'Abre la mochila 🎒 para ver tus cosas' : 'Pulsa la mochila 🎒 o la tecla E'),
        target: '#btn-backpack',
        event: 'backpack',
      },
      {
        id: 'village',
        text: () => 'Sigue la flecha hasta la aldea',
        done: () => {
          const v = village();
          return !v || Math.hypot(v.x - player.pos.x, v.z - player.pos.z) < 22;
        },
      },
    ];

    this.box = document.createElement('div');
    this.box.id = 'tutorial';
    this.text = document.createElement('div');
    this.text.className = 'tut-text';
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'tut-skip';
    skip.textContent = 'Saltar';
    skip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.finish(false);
    });
    this.arrow = document.createElement('div');
    this.arrow.className = 'tut-arrow';
    this.arrow.textContent = '👇';
    this.compass = document.createElement('span');
    this.compass.className = 'tut-compass';
    this.compass.textContent = '⬆️';
    this.box.append(this.compass, this.text, skip);
    ctx.hud.append(this.box, this.arrow);
    injectStyles();
    this.begin();
  }

  get active(): boolean {
    return !this.finished;
  }

  notify(event: TutorialEvent): void {
    if (!this.finished && this.steps[this.index].event === event) this.next();
  }

  update(dt: number): void {
    if (this.finished) return;
    const step = this.steps[this.index];
    this.placeArrow(step);
    if (step.id === 'village') this.pointCompass();
    if ((this.timer -= dt) > 0) return;
    this.timer = 0.25;
    if (step.done?.()) this.next();
  }

  private begin(): void {
    this.startX = this.ctx.player.pos.x;
    this.startZ = this.ctx.player.pos.z;
    this.startYaw = this.ctx.player.yaw;
    const step = this.steps[this.index];
    this.text.textContent = `${this.index + 1}/${this.steps.length} · ${step.text(this.touch)}`;
    this.compass.style.display = step.id === 'village' ? 'inline-block' : 'none';
  }

  private next(): void {
    this.index++;
    if (this.index >= this.steps.length) return this.finish(true);
    this.ctx.say('¡Muy bien!');
    this.begin();
  }

  private finish(completed: boolean): void {
    this.finished = true;
    try {
      localStorage.setItem(KEY, 'hecho');
    } catch {
      /* sin almacenamiento no pasa nada */
    }
    this.box.remove();
    this.arrow.remove();
    if (completed) this.ctx.say('¡Ya sabes jugar! A explorar');
  }

  // La flecha se pone encima del botón al que hay que mirar.
  private placeArrow(step: Step): void {
    const el = step.target ? document.querySelector<HTMLElement>(step.target) : null;
    const r = el?.getBoundingClientRect();
    if (!r || r.width === 0) {
      this.arrow.style.display = 'none';
      return;
    }
    this.arrow.style.display = 'block';
    const bob = Math.sin(performance.now() / 200) * 6;
    this.arrow.style.left = `${r.left + r.width / 2 - 22}px`;
    this.arrow.style.top = `${Math.max(0, r.top - 50 + bob)}px`;
  }

  // Brújula que gira hacia la aldea según hacia dónde mira el jugador.
  private pointCompass(): void {
    const v = this.ctx.places.get('village');
    if (!v) return;
    const p = this.ctx.player;
    const dx = v.x - p.pos.x;
    const dz = v.z - p.pos.z;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    // Ángulo con signo entre la mirada y la aldea (positivo a la derecha).
    const angle = Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz);
    this.compass.style.transform = `rotate(${angle}rad)`;
  }
}

function injectStyles(): void {
  if (document.getElementById('tutorial-styles')) return;
  const style = document.createElement('style');
  style.id = 'tutorial-styles';
  style.textContent = `
    #tutorial{position:absolute;top:76px;left:50%;transform:translateX(-50%);z-index:18;display:flex;align-items:center;gap:10px;
      max-width:min(60vw,520px);padding:8px 8px 8px 16px;border-radius:18px;background:rgba(255,248,225,.95);color:#172234;
      font-size:18px;font-weight:700;box-shadow:0 4px 14px rgba(0,0,0,.35);pointer-events:none}
    #tutorial .tut-text{flex:1}
    #tutorial .tut-skip{pointer-events:auto;min-width:72px;min-height:56px;border-radius:14px;border:2px solid #8a6d1f;background:#ffe08a;
      color:#172234;font:inherit;font-size:16px;touch-action:manipulation}
    .tut-arrow{position:absolute;z-index:18;font-size:44px;line-height:1;pointer-events:none;text-shadow:0 2px 6px rgba(0,0,0,.5)}
    .tut-compass{font-size:40px;line-height:1}
    @media (max-height:500px){#tutorial{top:72px;font-size:16px}}
  `;
  document.head.appendChild(style);
}
