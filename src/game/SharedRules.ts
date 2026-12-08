// Modo pacífico y dificultad cambiados dentro de la partida (menú «Más»).
// En partida compartida (familia o amigos) vale para todos: se manda por la red (mensaje funx con «dif»),
// el anfitrión lo reenvía, se guarda con el mundo (extras.difficulty) y todos ven quién lo cambió.
import type { GameMessage } from '../net/Net';
import { DIFFICULTIES, saveSettings, type Difficulty, type Settings } from './Settings';

export interface SharedRulesDeps {
  settings: Settings;
  // Verdadero en partida compartida (anfitrión, invitado o mundo de la familia).
  shared: () => boolean;
  myName: () => string;
  send: (message: GameMessage) => void;
}

export function readDifficulty(raw: unknown): Difficulty | null {
  return DIFFICULTIES.some(([d]) => d === raw) ? (raw as Difficulty) : null;
}

export function difficultyName(d: Difficulty): string {
  return DIFFICULTIES.find(([x]) => x === d)?.[1] ?? d;
}

export function rulesNotice(name: string, d: Difficulty): string {
  if (d === 'peaceful') return `${name} ha puesto el modo pacífico`;
  return `${name} ha cambiado la dificultad a ${difficultyName(d)}`;
}

export class SharedRules {
  private toast: HTMLDivElement | null = null;
  private toastTimer = 0;

  constructor(private readonly deps: SharedRulesDeps) {}

  get difficulty(): Difficulty {
    return this.deps.settings.difficulty;
  }

  // Cambio hecho por este jugador desde el menú.
  change(d: Difficulty): void {
    const before = this.deps.settings.difficulty;
    if (d === before) return;
    this.deps.settings.difficulty = d;
    const name = this.deps.myName() || 'Alguien';
    if (this.deps.shared()) this.deps.send({ t: 'funx', dif: d, n: name });
    // En la partida propia se recuerda en el móvil. En la compartida va con el mundo, no con el móvil.
    else saveSettings(this.deps.settings);
    this.notice(rulesNotice(name, d));
  }

  // Mensaje de otro jugador (ya reenviado por el anfitrión si hace falta).
  receive(message: GameMessage): void {
    const d = readDifficulty(message.dif);
    if (!d) return;
    const before = this.deps.settings.difficulty;
    this.deps.settings.difficulty = d;
    if (d === before) return;
    const name = typeof message.n === 'string' && message.n.trim() ? message.n.trim().slice(0, 20) : 'Alguien';
    this.notice(rulesNotice(name, d));
  }

  // Dificultad del mundo al entrar (guardado de la familia o datos del anfitrión). Sin aviso.
  adopt(raw: unknown): void {
    const d = readDifficulty(raw);
    if (d) this.deps.settings.difficulty = d;
  }

  notice(text: string): void {
    if (!this.toast) {
      this.toast = document.createElement('div');
      this.toast.className = 'rules-toast';
      this.toast.dataset.rulesToast = '';
      this.toast.setAttribute('role', 'status');
      this.toast.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:60;max-width:86vw;' +
        'padding:10px 18px;border-radius:16px;background:rgba(23,34,52,.92);color:#fff;font:800 18px system-ui,sans-serif;' +
        'text-align:center;box-shadow:0 3px 12px rgba(0,0,0,.35);pointer-events:none';
      document.body.append(this.toast);
    }
    this.toast.textContent = text;
    this.toast.hidden = false;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { if (this.toast) this.toast.hidden = true; }, 4500);
  }
}
