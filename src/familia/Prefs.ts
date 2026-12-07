import { playerName } from '../net/Net';
import type { FamiliaDeps, Prefs } from './types';

// Preferencias de Ajustes: color, volumen, cámara y calidad. Viven en localStorage (apolis.prefs, que
// también sube con el perfil de la nube) y en users/{uid}/family/main para recuperarlas en otro móvil.
const KEY = 'apolis.prefs';
export const NAME_KEY = 'apolis.playerName';

export function loadPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    return readPrefs(raw) ?? { t: 0 };
  } catch {
    return { t: 0 };
  }
}

const num = (v: unknown, lo: number, hi: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;

// Valida lo que llega de la nube o del móvil.
export function readPrefs(raw: unknown): Prefs | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const q = r.quality;
  const color = num(r.color, 0, 7);
  return {
    t: num(r.t, 0, Number.MAX_SAFE_INTEGER) ?? 0,
    color: color === undefined ? undefined : Math.round(color),
    sfx: num(r.sfx, 0, 1),
    music: num(r.music, 0, 1),
    look: num(r.look, 0.4, 2.5),
    quality: q === 'auto' || q === 'alta' || q === 'media' || q === 'baja' ? q : undefined,
  };
}

export function storePrefs(p: Prefs): void {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* nada */ }
}

export function currentNick(): string {
  try {
    return safeNick(localStorage.getItem(NAME_KEY) ?? '');
  } catch {
    return 'Explorador';
  }
}

// Nombre que se enseña a los demás: si no vale, «Explorador».
export function safeNick(raw: string): string {
  const name = playerName(raw);
  return checkNick(name) ? 'Explorador' : name;
}

// Palabras que no valen en un nombre (se miran sin tildes, sin números disfrazados y sin letras repetidas).
const UGLY = [
  'puta', 'puto', 'mierda', 'joder', 'cabron', 'gilipo', 'imbecil', 'idiota', 'estupid', 'tont', 'polla',
  'culo', 'caca', 'follar', 'zorra', 'marica', 'subnormal', 'retrasad', 'mamon', 'capullo', 'coño', 'cojon',
  'hostia', 'pedo', 'chupa', 'teta', 'sexo', 'porno', 'nazi', 'hitler', 'matar', 'muerte', 'fuck', 'shit',
  'bitch', 'dick', 'kill', 'caga', 'gorda', 'gordo', 'pajer',
];

function plain(text: string): string {
  return text.toLowerCase()
    .normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't')
    .replace(/[^a-z]/g, '')
    .replace(/(.)\1+/g, '$1');
}

// Devuelve el motivo si el nombre no vale, o '' si vale.
export function checkNick(raw: string): string {
  const trimmed = raw.trim().replace(/ +/g, ' ');
  const len = Array.from(trimmed).length;
  if (len < 2) return 'El nombre necesita al menos 2 letras';
  if (len > 14) return 'Como mucho 14 letras';
  if (playerName(trimmed) !== trimmed) return 'Solo letras, números y espacios';
  const p = plain(trimmed);
  if (/@|\.com|gmail/i.test(raw)) return 'No pongas tu correo';
  if (UGLY.some((w) => p.includes(plain(w)))) return 'Ese nombre no vale. Elige otro bonito';
  return '';
}

// Lo que se aplica al momento: volúmenes, cámara, calidad y color.
export class PrefsApplier {
  private look = 1;
  private readonly baseRatio: number;

  constructor(private readonly deps: FamiliaDeps) {
    this.baseRatio = deps.renderer.getPixelRatio();
    const consume = deps.input.consumeLook.bind(deps.input);
    deps.input.consumeLook = () => {
      const r = consume();
      return { dx: r.dx * this.look, dy: r.dy * this.look };
    };
  }

  apply(p: Prefs): void {
    const { audio, net, renderer } = this.deps;
    if (p.sfx !== undefined) audio.setSfxVolume(p.sfx);
    if (p.music !== undefined) audio.setMusicVolume(p.music);
    this.look = p.look ?? 1;
    const touch = matchMedia('(pointer: coarse)').matches;
    const ratio = p.quality === 'baja' ? 0.75 : p.quality === 'media' ? 1
      : p.quality === 'alta' ? Math.min(devicePixelRatio, touch ? 1.5 : 2) : this.baseRatio;
    if (p.quality && Math.abs(renderer.getPixelRatio() - ratio) > 0.01) renderer.setPixelRatio(ratio);
    if (p.color !== undefined) net.setColor(p.color);
  }
}
