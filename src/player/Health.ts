import { DIFFICULTY_RULES, Settings } from '../game/Settings';

const MAX = 10;
const GRACE_MS = 1000;

// Corazones del jugador. Solo cuentan en modo supervivencia.
export class Health {
  hp = MAX;
  private regenTimer = 0;
  private el = document.getElementById('hearts')!;
  private msg = document.getElementById('message')!;
  private msgTimer = 0;
  onDeath: () => void = () => {};
  // Protección de la armadura, de 0 (nada) a 0.8 (casi todo). La fija el módulo de tienda.
  armor = 0;
  // Verdadero con un menú o panel abierto: entonces nada quita vida (lo pone main). Al cerrar, 1 s de gracia.
  guard: () => boolean = () => false;
  private graceUntil = 0;

  constructor(private settings: Settings) {
    this.render();
  }

  get active(): boolean {
    return this.settings.mode === 'survival';
  }

  // Único punto donde se resta vida (monstruos, jefes, caídas, lava).
  damage(amount: number): void {
    if (!this.active || this.shielded) return;
    const real = Math.round(amount * DIFFICULTY_RULES[this.settings.difficulty].damage * (1 - this.armor));
    if (real <= 0) return;
    this.hp = Math.max(0, this.hp - real);
    this.render();
    if (this.hp === 0) {
      this.say('¡Ay! Vuelves al inicio');
      this.hp = MAX;
      this.render();
      this.onDeath();
    }
  }

  // Protegido por un panel abierto o en el segundo de gracia después de cerrarlo.
  get shielded(): boolean {
    const now = performance.now();
    if (this.guard()) {
      this.graceUntil = now + GRACE_MS;
      return true;
    }
    return now < this.graceUntil;
  }

  heal(n: number): void {
    this.hp = Math.min(MAX, this.hp + n);
    this.render();
  }

  say(text: string): void {
    this.msg.textContent = text;
    this.msgTimer = 2.5;
  }

  update(dt: number): void {
    if (this.guard()) this.graceUntil = performance.now() + GRACE_MS;
    if (this.msgTimer > 0 && (this.msgTimer -= dt) <= 0) this.msg.textContent = '';
    this.el.hidden = !this.active;
    if (!this.active || this.hp >= MAX) return;
    this.regenTimer += dt;
    if (this.regenTimer >= DIFFICULTY_RULES[this.settings.difficulty].regenSeconds) {
      this.regenTimer = 0;
      this.hp++;
      this.render();
    }
  }

  private render(): void {
    this.el.textContent = '❤'.repeat(this.hp) + '♡'.repeat(MAX - this.hp);
  }
}
