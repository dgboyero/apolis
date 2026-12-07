import * as THREE from 'three';

export const DEFAULT_DAY_DURATION_SECONDS = 480;

const START_MINUTE = 6 * 60;
const END_MINUTE = 24 * 60;
const ACTIVE_MINUTES = END_MINUTE - START_MINUTE;
const NIGHT_HOUR = 20;

export interface DayNightState {
  day: number;
  timeMinutes: number;
}

interface SkyKey {
  minute: number;
  sky: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiIntensity: number;
}

// Claves de color e intensidad a lo largo del día para que la noche siga siendo legible.
const SKY_KEYS: SkyKey[] = [
  { minute: 360, sky: new THREE.Color(0xf4a261), sunColor: new THREE.Color(0xffc48c), sunIntensity: 0.55, hemiIntensity: 0.65 },
  { minute: 450, sky: new THREE.Color(0x7ec8e3), sunColor: new THREE.Color(0xffffff), sunIntensity: 0.85, hemiIntensity: 0.9 },
  { minute: 1050, sky: new THREE.Color(0x7ec8e3), sunColor: new THREE.Color(0xffffff), sunIntensity: 0.85, hemiIntensity: 0.9 },
  { minute: 1170, sky: new THREE.Color(0xe76f51), sunColor: new THREE.Color(0xffa366), sunIntensity: 0.5, hemiIntensity: 0.6 },
  { minute: 1260, sky: new THREE.Color(0x1b2a4a), sunColor: new THREE.Color(0x9bb8ff), sunIntensity: 0.25, hemiIntensity: 0.45 },
  { minute: 1440, sky: new THREE.Color(0x1b2a4a), sunColor: new THREE.Color(0x9bb8ff), sunIntensity: 0.25, hemiIntensity: 0.45 },
];

// Controla el paso del tiempo, el sol, el cielo y las luces.
export class DayNight {
  private _day = 1;
  private timeMinutes = START_MINUTE;
  private listeners: Array<(day: number) => void> = [];
  private readonly skyColor = new THREE.Color();
  private readonly lightColor = new THREE.Color();

  constructor(
    private scene: THREE.Scene,
    private sun: THREE.DirectionalLight,
    private hemi: THREE.HemisphereLight,
    private fog: THREE.Fog,
    readonly dayDurationSeconds = DEFAULT_DAY_DURATION_SECONDS,
  ) {
    this.applyVisuals();
  }

  get day(): number {
    return this._day;
  }

  get hour(): number {
    return Math.floor(this.timeMinutes / 60);
  }

  get minute(): number {
    return Math.floor(this.timeMinutes % 60);
  }

  get isNight(): boolean {
    return this.hour >= NIGHT_HOUR;
  }

  onNewDay(fn: (day: number) => void): () => void {
    this.listeners.push(fn);
    return () => {
      const idx = this.listeners.indexOf(fn);
      if (idx >= 0) this.listeners.splice(idx, 1);
    };
  }

  // Salta al día siguiente a las 6:00 y avisa a los suscriptores.
  sleep(): void {
    this._day += 1;
    this.timeMinutes = START_MINUTE;
    this.applyVisuals();
    this.emitNewDay();
  }

  update(dt: number): void {
    if (dt <= 0) return;
    this.timeMinutes += dt * (ACTIVE_MINUTES / this.dayDurationSeconds);
    while (this.timeMinutes >= END_MINUTE) {
      this.timeMinutes -= ACTIVE_MINUTES;
      this._day += 1;
      this.emitNewDay();
    }
    this.applyVisuals();
  }

  serialize(): DayNightState {
    return {
      day: this._day,
      timeMinutes: this.timeMinutes,
    };
  }

  deserialize(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const data = raw as Partial<DayNightState>;
    if (typeof data.day === 'number' && Number.isFinite(data.day)) {
      this._day = Math.max(1, Math.floor(data.day));
    }
    if (typeof data.timeMinutes === 'number' && Number.isFinite(data.timeMinutes)) {
      this.timeMinutes = Math.min(END_MINUTE - 0.01, Math.max(START_MINUTE, data.timeMinutes));
    }
    this.applyVisuals();
  }

  private emitNewDay(): void {
    for (const fn of this.listeners) fn(this._day);
  }

  private applyVisuals(): void {
    let a = SKY_KEYS[0];
    let b = SKY_KEYS[SKY_KEYS.length - 1];
    for (let i = 0; i < SKY_KEYS.length - 1; i++) {
      if (this.timeMinutes >= SKY_KEYS[i].minute && this.timeMinutes <= SKY_KEYS[i + 1].minute) {
        a = SKY_KEYS[i];
        b = SKY_KEYS[i + 1];
        break;
      }
    }

    const span = Math.max(1, b.minute - a.minute);
    const t = Math.min(1, Math.max(0, (this.timeMinutes - a.minute) / span));

    this.skyColor.lerpColors(a.sky, b.sky, t);
    this.lightColor.lerpColors(a.sunColor, b.sunColor, t);

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.skyColor);
    } else {
      this.scene.background = this.skyColor.clone();
    }
    this.fog.color.copy(this.skyColor);
    this.sun.color.copy(this.lightColor);
    this.sun.intensity = a.sunIntensity + (b.sunIntensity - a.sunIntensity) * t;
    this.hemi.intensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * t;

    // Recorrido del sol de 6:00 a 20:00 y luz de luna elevada por la noche.
    if (this.timeMinutes < NIGHT_HOUR * 60) {
      const progress = (this.timeMinutes - START_MINUTE) / (NIGHT_HOUR * 60 - START_MINUTE);
      const angle = progress * Math.PI;
      this.sun.position.set(32 + Math.cos(angle) * 70, Math.max(10, Math.sin(angle) * 70), 20);
    } else {
      this.sun.position.set(32, 42, -20);
    }
  }
}
