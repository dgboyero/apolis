import type { WebGLRenderer } from 'three';

// Calidad automática de la Expedición: alta en S22 Ultra y S25, media en S23,
// y baja de nivel sola si no se llega a 30 fps.
export type Level = 'high' | 'medium' | 'low';

export interface QualitySettings {
  level: Level;
  pixelRatio: number;
  shadows: boolean;
  shadowSize: number;
  shadowRange: number; // medio lado de la caja de sombras alrededor del jugador
  reflection: boolean;
  terrainSegments: number;
  trees: number;
  grass: number;
  rocks: number;
  fogDensity: number;
}

export function settingsFor(level: Level): QualitySettings {
  const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
  if (level === 'high') {
    return { level, pixelRatio: Math.min(dpr, 1.6), shadows: true, shadowSize: 2048, shadowRange: 38, reflection: true,
      terrainSegments: 200, trees: 230, grass: 16000, rocks: 90, fogDensity: 0.0085 };
  }
  if (level === 'medium') {
    return { level, pixelRatio: Math.min(dpr, 1.25), shadows: true, shadowSize: 1024, shadowRange: 30, reflection: false,
      terrainSegments: 150, trees: 160, grass: 8000, rocks: 60, fogDensity: 0.0105 };
  }
  return { level, pixelRatio: Math.min(dpr, 1), shadows: false, shadowSize: 512, shadowRange: 24, reflection: false,
    terrainSegments: 110, trees: 110, grass: 3500, rocks: 40, fogDensity: 0.013 };
}

// Modelos Samsung: S22 Ultra SM-S908, S25 SM-S931, S936 y S938, S23 SM-S911, S916 y S918.
function byModel(model: string): Level | null {
  const m = model.toUpperCase();
  if (/SM-S90[18]|SM-S93[168]|SM-S92[168]/.test(m)) return 'high';
  if (/SM-S91[168]/.test(m)) return 'medium';
  return null;
}

export async function detectLevel(renderer: WebGLRenderer): Promise<Level> {
  const forced = new URLSearchParams(location.search).get('expq');
  if (forced === 'high' || forced === 'medium' || forced === 'low') return forced;
  let model = '';
  const uaData = (navigator as Navigator & { userAgentData?: { getHighEntropyValues?: (h: string[]) => Promise<{ model?: string }> } }).userAgentData;
  try {
    if (uaData?.getHighEntropyValues) model = (await uaData.getHighEntropyValues(['model'])).model ?? '';
  } catch {
    // Sin datos del modelo se decide por la tarjeta gráfica.
  }
  if (!model) model = navigator.userAgent;
  const fromModel = byModel(model);
  if (fromModel) return fromModel;
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  if (/SwiftShader|llvmpipe|Software/i.test(gpu)) return 'low';
  const coarse = matchMedia('(pointer: coarse)').matches;
  if (!coarse) return 'high';
  if (/Adreno \(TM\) (7[3-9]\d|8\d\d)|Xclipse 9[2-9]\d|Immortalis/i.test(gpu)) return 'high';
  if (/Adreno \(TM\) (6[5-9]\d|7\d\d)|Mali-G7[1-9]/i.test(gpu)) return 'medium';
  return 'low';
}

// Mide los fps y avisa si hay que bajar de nivel (media de 3 s por debajo de 28 fps).
export class FpsWatch {
  private frames = 0;
  private time = 0;
  private warm = 2.5;
  fps = 60;
  constructor(private readonly onSlow: () => void) {}

  tick(dt: number): void {
    if (this.warm > 0) {
      this.warm -= dt;
      return;
    }
    this.frames++;
    this.time += dt;
    if (this.time < 3) return;
    this.fps = this.frames / this.time;
    this.frames = 0;
    this.time = 0;
    if (this.fps < 28) {
      this.warm = 2.5;
      this.onSlow();
    }
  }
}
