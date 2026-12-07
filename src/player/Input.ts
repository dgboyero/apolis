// Entrada unificada: teclado y ratón en PC, joystick y arrastre táctil en tablet o móvil.
export class Input {
  moveX = 0;
  moveZ = 0;
  jump = false;
  lookDX = 0;
  lookDY = 0;
  onBreak: () => void = () => {};
  onPlace: () => void = () => {};
  onSelect: (i: number) => void = () => {};
  readonly isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

  private keys = new Set<string>();
  private stickId: number | null = null;
  private lookId: number | null = null;
  private lookLast = { x: 0, y: 0 };
  private touchJump = false;

  constructor(private canvas: HTMLCanvasElement) {
    if (this.isTouch) document.body.classList.add('touch');
    this.setupKeyboardMouse();
    this.setupTouch();
  }

  private setupKeyboardMouse(): void {
    addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code.startsWith('Digit')) this.onSelect(Number(e.code.slice(5)) - 1);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    this.canvas.addEventListener('mousedown', (e) => {
      if (document.pointerLockElement !== this.canvas) {
        this.canvas.requestPointerLock();
        return;
      }
      if (e.button === 0) this.onBreak();
      if (e.button === 2) this.onPlace();
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.canvas) return;
      this.lookDX += e.movementX;
      this.lookDY += e.movementY;
    });
  }

  private setupTouch(): void {
    const stick = document.getElementById('stick')!;
    const knob = document.getElementById('knob')!;
    const R = 50;
    const setKnob = (dx: number, dy: number) => {
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const steer = (t: Touch) => {
      const r = stick.getBoundingClientRect();
      let dx = t.clientX - (r.left + r.width / 2);
      let dy = t.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
      setKnob(dx, dy);
      this.moveX = dx / R;
      this.moveZ = -dy / R;
    };
    stick.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      this.stickId = t.identifier;
      // Si el dedo cae ya desplazado del centro, se anda desde el primer momento.
      steer(t);
    });
    addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.stickId) {
          steer(t);
        } else if (t.identifier === this.lookId) {
          this.lookDX += (t.clientX - this.lookLast.x) * 2;
          this.lookDY += (t.clientY - this.lookLast.y) * 2;
          this.lookLast = { x: t.clientX, y: t.clientY };
        }
      }
      // Pasivo: nunca bloquea el desplazamiento de las listas (tienda, mochila) mientras se juega.
    }, { passive: true });
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.stickId) {
          this.stickId = null;
          this.moveX = this.moveZ = 0;
          setKnob(0, 0);
        }
        if (t.identifier === this.lookId) this.lookId = null;
      }
    };
    addEventListener('touchend', end);
    addEventListener('touchcancel', end);
    this.canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      if (this.lookId === null) {
        this.lookId = t.identifier;
        this.lookLast = { x: t.clientX, y: t.clientY };
      }
    }, { passive: false });

    const btn = (id: string, fn: () => void) =>
      document.getElementById(id)!.addEventListener('touchstart', (e) => { e.preventDefault(); fn(); });
    btn('btn-break', () => this.onBreak());
    btn('btn-place', () => this.onPlace());
    btn('btn-jump', () => (this.touchJump = true));
    document.getElementById('btn-jump')!.addEventListener('touchend', () => (this.touchJump = false));
  }

  poll(): void {
    if (this.stickId === null) {
      this.moveX = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
      this.moveZ = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    }
    this.jump = this.keys.has('Space') || this.touchJump;
  }

  consumeLook(): { dx: number; dy: number } {
    const r = { dx: this.lookDX, dy: this.lookDY };
    this.lookDX = this.lookDY = 0;
    return r;
  }
}
