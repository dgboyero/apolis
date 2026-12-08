// Modo de juego y dificultad elegidos en la pantalla de inicio. Se recuerdan en el dispositivo.
export type Mode = 'survival' | 'creative';
export type Difficulty = 'peaceful' | 'easy' | 'normal' | 'hard';

export interface Settings {
  mode: Mode;
  difficulty: Difficulty;
}

const KEY = 'apolis.settings';

const MODES: Array<[Mode, string]> = [
  ['survival', 'Supervivencia'],
  ['creative', 'Creativo'],
];
export const DIFFICULTIES: Array<[Difficulty, string]> = [
  ['peaceful', 'Pacífico'],
  ['easy', 'Fácil'],
  ['normal', 'Normal'],
  ['hard', 'Difícil'],
];

// Cuánto daño recibe el jugador y cada cuántos segundos recupera un corazón.
export const DIFFICULTY_RULES: Record<Difficulty, { damage: number; regenSeconds: number }> = {
  peaceful: { damage: 0, regenSeconds: 2 },
  easy: { damage: 0.5, regenSeconds: 5 },
  normal: { damage: 1, regenSeconds: 10 },
  hard: { damage: 1.5, regenSeconds: 20 },
};

export function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return {
      mode: MODES.some(([m]) => m === s.mode) ? s.mode! : 'survival',
      difficulty: DIFFICULTIES.some(([d]) => d === s.difficulty) ? s.difficulty! : 'normal',
    };
  } catch {
    return { mode: 'survival', difficulty: 'normal' };
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}

// Dibuja dos filas de botones (modo y dificultad) dentro de la pantalla de inicio.
export function mountSettings(container: HTMLElement, settings: Settings): void {
  const box = document.createElement('div');
  box.className = 'settings';
  const row = <T extends string>(title: string, options: Array<[T, string]>, get: () => T, set: (v: T) => void) => {
    const label = document.createElement('p');
    label.textContent = title;
    const group = document.createElement('div');
    group.className = 'choice';
    const buttons = options.map(([value, text]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.addEventListener('click', () => {
        set(value);
        saveSettings(settings);
        buttons.forEach((x, i) => x.classList.toggle('sel', options[i][0] === value));
      });
      b.classList.toggle('sel', get() === value);
      group.appendChild(b);
      return b;
    });
    box.append(label, group);
  };
  row('Modo', MODES, () => settings.mode, (v) => (settings.mode = v));
  row('Dificultad', DIFFICULTIES, () => settings.difficulty, (v) => (settings.difficulty = v));
  container.insertBefore(box, container.querySelector('.lobby-actions'));
}
