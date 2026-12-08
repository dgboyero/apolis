export type SoundName =
  | 'step'
  | 'break'
  | 'place'
  | 'pickup'
  | 'coin'
  | 'hurt'
  | 'jump'
  | 'land'
  | 'splash'
  | 'harvest'
  | 'till'
  | 'water'
  | 'craft'
  | 'buy'
  | 'chest'
  | 'levelup'
  | 'monster'
  | 'dragon'
  | 'bell'
  | 'gift';

export type SurfaceType = 'grass' | 'stone' | 'sand' | 'wood' | 'water';

export type MusicMood =
  | 'day'
  | 'night'
  | 'village'
  | 'dungeon'
  | 'christmas'
  | 'fight'
  | 'fest_spring'
  | 'fest_summer'
  | 'fest_autumn'
  | 'fest_winter';

export type AudioMode = 'all' | 'sfx' | 'mute';

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

interface MoodConfig {
  scale: readonly number[];
  bassNotes: readonly number[];
  padChord: readonly [number, number];
  tempoMs: number;
  melodyWave: OscillatorType;
  bassWave: OscillatorType;
  padWave: OscillatorType;
  padFilterHz: number;
  melodyGain: number;
  bassGain: number;
  padGain: number;
  restChance: number;
  sparkleChance: number;
  pulseChance: number;
}

interface MoodChannel {
  mood: MusicMood;
  gain: GainNode;
  padOscs: OscillatorNode[];
  timerId: number | null;
  stepCount: number;
  noteIndex: number;
  active: boolean;
}

const MAX_VOICES = 8;
const TRANSITION_SECONDS = 2.0;
const STORAGE_MUSIC_KEY = 'apolis_audio_music';
const STORAGE_SFX_KEY = 'apolis_audio_sfx';
const STORAGE_MODE_KEY = 'apolis_audio_mode';

const MOOD_CONFIGS: Record<MusicMood, MoodConfig> = {
  day: {
    scale: [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5],
    bassNotes: [130.81, 146.83, 164.81, 196.0],
    padChord: [261.63, 392.0],
    tempoMs: 460,
    melodyWave: 'sine',
    bassWave: 'triangle',
    padWave: 'sine',
    padFilterHz: 750,
    melodyGain: 0.14,
    bassGain: 0.09,
    padGain: 0.06,
    restChance: 0.25,
    sparkleChance: 0.2,
    pulseChance: 0,
  },
  night: {
    scale: [440.0, 493.88, 523.25, 659.25, 783.99, 880.0],
    bassNotes: [110.0, 130.81, 146.83, 164.81],
    padChord: [220.0, 329.63],
    tempoMs: 680,
    melodyWave: 'sine',
    bassWave: 'sine',
    padWave: 'sine',
    padFilterHz: 520,
    melodyGain: 0.11,
    bassGain: 0.08,
    padGain: 0.065,
    restChance: 0.38,
    sparkleChance: 0.22,
    pulseChance: 0,
  },
  village: {
    scale: [392.0, 440.0, 493.88, 587.33, 659.25, 783.99],
    bassNotes: [196.0, 146.83, 164.81, 130.81],
    padChord: [293.66, 392.0],
    tempoMs: 330,
    melodyWave: 'triangle',
    bassWave: 'triangle',
    padWave: 'sine',
    padFilterHz: 900,
    melodyGain: 0.15,
    bassGain: 0.1,
    padGain: 0.05,
    restChance: 0.18,
    sparkleChance: 0.12,
    pulseChance: 0.35,
  },
  dungeon: {
    scale: [293.66, 311.13, 349.23, 440.0, 466.16, 587.33],
    bassNotes: [73.42, 87.31, 98.0, 82.41],
    padChord: [146.83, 220.0],
    tempoMs: 740,
    melodyWave: 'triangle',
    bassWave: 'sine',
    padWave: 'triangle',
    padFilterHz: 380,
    melodyGain: 0.11,
    bassGain: 0.11,
    padGain: 0.065,
    restChance: 0.42,
    sparkleChance: 0.08,
    pulseChance: 0,
  },
  christmas: {
    scale: [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66],
    bassNotes: [174.61, 130.81, 196.0, 146.83],
    padChord: [261.63, 349.23],
    tempoMs: 390,
    melodyWave: 'sine',
    bassWave: 'sine',
    padWave: 'sine',
    padFilterHz: 950,
    melodyGain: 0.13,
    bassGain: 0.08,
    padGain: 0.055,
    restChance: 0.22,
    sparkleChance: 0.58,
    pulseChance: 0.15,
  },
  fight: {
    scale: [329.63, 392.0, 440.0, 493.88, 587.33, 659.25],
    bassNotes: [82.41, 98.0, 110.0, 123.47],
    padChord: [164.81, 246.94],
    tempoMs: 210,
    melodyWave: 'triangle',
    bassWave: 'sawtooth',
    padWave: 'triangle',
    padFilterHz: 620,
    melodyGain: 0.14,
    bassGain: 0.09,
    padGain: 0.05,
    restChance: 0.12,
    sparkleChance: 0.1,
    pulseChance: 0.72,
  },
  // Fiestas de la aldea: una música alegre por estación.
  fest_spring: {
    scale: [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5],
    bassNotes: [130.81, 174.61, 196.0, 130.81],
    padChord: [261.63, 329.63],
    tempoMs: 300,
    melodyWave: 'triangle',
    bassWave: 'triangle',
    padWave: 'sine',
    padFilterHz: 1000,
    melodyGain: 0.14,
    bassGain: 0.09,
    padGain: 0.05,
    restChance: 0.15,
    sparkleChance: 0.35,
    pulseChance: 0.3,
  },
  fest_summer: {
    scale: [392.0, 440.0, 493.88, 587.33, 659.25, 783.99],
    bassNotes: [98.0, 130.81, 146.83, 98.0],
    padChord: [196.0, 293.66],
    tempoMs: 260,
    melodyWave: 'square',
    bassWave: 'triangle',
    padWave: 'triangle',
    padFilterHz: 1100,
    melodyGain: 0.09,
    bassGain: 0.1,
    padGain: 0.045,
    restChance: 0.2,
    sparkleChance: 0.15,
    pulseChance: 0.6,
  },
  fest_autumn: {
    scale: [440.0, 493.88, 523.25, 587.33, 659.25, 698.46],
    bassNotes: [110.0, 87.31, 98.0, 82.41],
    padChord: [220.0, 261.63],
    tempoMs: 340,
    melodyWave: 'triangle',
    bassWave: 'sine',
    padWave: 'triangle',
    padFilterHz: 800,
    melodyGain: 0.13,
    bassGain: 0.1,
    padGain: 0.05,
    restChance: 0.22,
    sparkleChance: 0.25,
    pulseChance: 0.45,
  },
  fest_winter: {
    scale: [659.25, 739.99, 783.99, 880.0, 987.77, 1174.66],
    bassNotes: [146.83, 196.0, 220.0, 164.81],
    padChord: [293.66, 440.0],
    tempoMs: 330,
    melodyWave: 'sine',
    bassWave: 'triangle',
    padWave: 'sine',
    padFilterHz: 1000,
    melodyGain: 0.14,
    bassGain: 0.08,
    padGain: 0.055,
    restChance: 0.18,
    sparkleChance: 0.6,
    pulseChance: 0.25,
  },
};

function clamp01(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function randomPitch(spread = 0.07): number {
  return 1 + (Math.random() * 2 - 1) * spread;
}

// Sistema de audio procedural sin archivos externos para web movil
export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private musicVolume: number;
  private sfxVolume: number;
  private mode: AudioMode;

  private activeSfxEnds: number[] = [];
  private currentMood: MusicMood | null = null;
  private activeChannel: MoodChannel | null = null;
  private fadingChannels: Set<MoodChannel> = new Set();

  private walkSpeed = 0;
  private walkOnGround = false;
  private walkSurface: SurfaceType = 'grass';
  private nextStepTime = 0;
  private walkTimerId: number | null = null;

  private buttonEl: HTMLButtonElement | null = null;
  private visibilityBound = false;
  private isHidden = false;

  constructor() {
    this.musicVolume = this.loadNumber(STORAGE_MUSIC_KEY, 0.45);
    this.sfxVolume = this.loadNumber(STORAGE_SFX_KEY, 0.8);
    this.mode = this.loadMode();
  }

  // Desbloquea el contexto de audio tras el primer toque o clic del usuario
  public unlock(): void {
    if (!this.ctx) {
      const win = window as WebkitWindow;
      const AudioCtx = window.AudioContext ?? win.webkitAudioContext;
      if (!AudioCtx) {
        return;
      }
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.applyVolumes();
      this.bindVisibility();
    }

    if (this.ctx.state === 'suspended' && !this.isHidden) {
      this.ctx.resume().catch(() => {});
    }

    if (this.currentMood && !this.activeChannel && !this.isHidden) {
      this.startMoodChannel(this.currentMood, 0.6);
    }
  }

  public setMusicVolume(volume: number): void {
    this.musicVolume = clamp01(volume);
    this.saveValue(STORAGE_MUSIC_KEY, String(this.musicVolume));
    this.applyVolumes();
  }

  public setSfxVolume(volume: number): void {
    this.sfxVolume = clamp01(volume);
    this.saveValue(STORAGE_SFX_KEY, String(this.sfxVolume));
    this.applyVolumes();
  }

  public getMusicVolume(): number {
    return this.musicVolume;
  }

  public getSfxVolume(): number {
    return this.sfxVolume;
  }

  public getMode(): AudioMode {
    return this.mode;
  }

  // Crea el boton tactil de 56 px para alternar todo, solo efectos y silencio
  public mountButton(container: HTMLElement): HTMLButtonElement {
    if (this.buttonEl && this.buttonEl.parentElement) {
      this.buttonEl.parentElement.removeChild(this.buttonEl);
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.style.width = '56px';
    button.style.height = '56px';
    button.style.minWidth = '56px';
    button.style.minHeight = '56px';
    button.style.borderRadius = '16px';
    button.style.border = '2px solid rgba(255, 255, 255, 0.35)';
    button.style.background = 'rgba(20, 28, 38, 0.72)';
    button.style.color = '#ffffff';
    button.style.fontSize = '24px';
    button.style.lineHeight = '1';
    button.style.display = 'inline-flex';
    button.style.alignItems = 'center';
    button.style.justifyContent = 'center';
    button.style.cursor = 'pointer';
    button.style.touchAction = 'manipulation';
    button.style.userSelect = 'none';
    button.style.padding = '0';

    button.addEventListener('click', () => {
      this.unlock();
      this.cycleMode();
    });

    this.buttonEl = button;
    this.updateButtonVisual();
    container.appendChild(button);
    return button;
  }

  // Controla pasos automaticos segun velocidad, suelo y superficie
  public setWalking(
    speed: number,
    onGround: boolean,
    surface: SurfaceType
  ): void {
    this.walkSpeed = Math.max(0, speed);
    this.walkOnGround = onGround;
    this.walkSurface = surface;

    const shouldWalk =
      this.walkSpeed > 0.2 && (this.walkOnGround || surface === 'water');

    if (!shouldWalk) {
      this.stopWalkTimer();
      return;
    }

    if (this.ctx && !this.isHidden) {
      this.checkStepTrigger();
    }

    if (this.walkTimerId === null) {
      this.walkTimerId = window.setInterval(() => {
        this.checkStepTrigger();
      }, 65);
    }
  }

  // Cambia el ambiente musical con transicion suave de 2 segundos
  public setMood(mood: MusicMood): void {
    if (this.currentMood === mood && this.activeChannel) {
      return;
    }
    this.currentMood = mood;

    if (!this.ctx || !this.musicGain || this.isHidden) {
      return;
    }

    this.startMoodChannel(mood, TRANSITION_SECONDS);
  }

  // Reproduce un efecto corto con variacion de tono y limite de 8 voces
  public play(name: SoundName): void {
    if (this.mode === 'mute' || this.sfxVolume <= 0 || this.isHidden) {
      return;
    }
    if (!this.ctx || !this.sfxGain) {
      return;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (name === 'step') {
      this.playSurfaceStep(this.walkSurface);
      return;
    }

    const duration = this.getEffectDuration(name);
    if (!this.reserveVoice(duration)) {
      return;
    }

    const now = this.ctx.currentTime;
    const pitch = randomPitch(0.06);

    switch (name) {
      case 'break':
        this.playNoise(now, 0.11, 700 * pitch, 'bandpass', 1.4, 0.26);
        this.playTone(now, 0.1, 240 * pitch, 95 * pitch, 'triangle', 0.24);
        break;
      case 'place':
        this.playTone(now, 0.08, 175 * pitch, 310 * pitch, 'triangle', 0.26);
        this.playNoise(now, 0.04, 1200 * pitch, 'highpass', 1.0, 0.1);
        break;
      case 'pickup':
        this.playTone(now, 0.07, 520 * pitch, 640 * pitch, 'sine', 0.2);
        this.playTone(now + 0.06, 0.09, 760 * pitch, 920 * pitch, 'sine', 0.22);
        break;
      case 'coin':
        this.playTone(now, 0.09, 988 * pitch, 988 * pitch, 'sine', 0.2);
        this.playTone(now + 0.07, 0.17, 1319 * pitch, 1319 * pitch, 'sine', 0.22);
        this.playTone(now + 0.07, 0.14, 2638 * pitch, 2638 * pitch, 'sine', 0.08);
        break;
      case 'hurt':
        this.playTone(now, 0.19, 230 * pitch, 90 * pitch, 'sawtooth', 0.16, 650);
        this.playNoise(now, 0.09, 420 * pitch, 'lowpass', 1.0, 0.14);
        break;
      case 'jump':
        this.playTone(now, 0.15, 240 * pitch, 560 * pitch, 'sine', 0.22);
        break;
      case 'land':
        this.playTone(now, 0.11, 140 * pitch, 58 * pitch, 'sine', 0.26);
        this.playNoise(now, 0.08, 360 * pitch, 'lowpass', 0.9, 0.14);
        break;
      case 'splash':
        this.playNoise(now, 0.28, 1100 * pitch, 'bandpass', 1.2, 0.24);
        this.playTone(now + 0.03, 0.1, 460 * pitch, 720 * pitch, 'sine', 0.14);
        this.playTone(now + 0.11, 0.11, 600 * pitch, 380 * pitch, 'sine', 0.12);
        break;
      case 'harvest':
        this.playNoise(now, 0.08, 1800 * pitch, 'highpass', 1.0, 0.16);
        this.playTone(now + 0.03, 0.15, 587 * pitch, 880 * pitch, 'triangle', 0.2);
        break;
      case 'till':
        this.playNoise(now, 0.14, 520 * pitch, 'bandpass', 1.3, 0.24);
        this.playTone(now, 0.11, 160 * pitch, 82 * pitch, 'triangle', 0.18);
        break;
      case 'water':
        this.playNoise(now, 0.26, 1450 * pitch, 'bandpass', 2.2, 0.18);
        this.playTone(now + 0.04, 0.08, 620 * pitch, 840 * pitch, 'sine', 0.12);
        this.playTone(now + 0.14, 0.09, 740 * pitch, 980 * pitch, 'sine', 0.11);
        break;
      case 'craft':
        this.playTone(now, 0.07, 320 * pitch, 240 * pitch, 'triangle', 0.22);
        this.playTone(now + 0.09, 0.07, 420 * pitch, 340 * pitch, 'triangle', 0.22);
        this.playTone(now + 0.17, 0.12, 660 * pitch, 880 * pitch, 'sine', 0.2);
        break;
      case 'buy':
        this.playTone(now, 0.09, 659 * pitch, 659 * pitch, 'sine', 0.18);
        this.playTone(now + 0.08, 0.09, 880 * pitch, 880 * pitch, 'sine', 0.2);
        this.playTone(now + 0.16, 0.15, 1175 * pitch, 1175 * pitch, 'sine', 0.22);
        break;
      case 'chest':
        this.playTone(now, 0.1, 210 * pitch, 290 * pitch, 'triangle', 0.2);
        this.playTone(now + 0.09, 0.11, 523 * pitch, 523 * pitch, 'sine', 0.18);
        this.playTone(now + 0.17, 0.11, 659 * pitch, 659 * pitch, 'sine', 0.18);
        this.playTone(now + 0.25, 0.17, 1046 * pitch, 1046 * pitch, 'sine', 0.2);
        break;
      case 'levelup':
        this.playTone(now, 0.1, 523 * pitch, 523 * pitch, 'triangle', 0.2);
        this.playTone(now + 0.09, 0.1, 659 * pitch, 659 * pitch, 'triangle', 0.2);
        this.playTone(now + 0.18, 0.1, 784 * pitch, 784 * pitch, 'triangle', 0.22);
        this.playTone(now + 0.27, 0.18, 1046 * pitch, 1046 * pitch, 'sine', 0.24);
        break;
      case 'monster':
        this.playTone(now, 0.28, 145 * pitch, 86 * pitch, 'sawtooth', 0.17, 420);
        this.playTone(now + 0.04, 0.22, 112 * pitch, 72 * pitch, 'triangle', 0.16);
        break;
      case 'dragon':
        this.playNoise(now, 0.4, 480 * pitch, 'lowpass', 1.4, 0.24);
        this.playTone(now, 0.42, 115 * pitch, 62 * pitch, 'sawtooth', 0.16, 360);
        break;
      case 'bell':
        this.playTone(now, 0.4, 880 * pitch, 880 * pitch, 'sine', 0.22);
        this.playTone(now, 0.26, 1760 * pitch, 1760 * pitch, 'sine', 0.1);
        this.playTone(now, 0.16, 2640 * pitch, 2640 * pitch, 'sine', 0.06);
        break;
      case 'gift':
        this.playTone(now, 0.1, 784 * pitch, 784 * pitch, 'sine', 0.17);
        this.playTone(now + 0.07, 0.1, 988 * pitch, 988 * pitch, 'sine', 0.18);
        this.playTone(now + 0.14, 0.11, 1175 * pitch, 1175 * pitch, 'sine', 0.19);
        this.playTone(now + 0.21, 0.2, 1568 * pitch, 1568 * pitch, 'sine', 0.21);
        break;
    }
  }

  public dispose(): void {
    this.stopWalkTimer();
    this.stopAllMusicImmediate();
    if (this.visibilityBound) {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
      this.visibilityBound = false;
    }
    if (this.buttonEl && this.buttonEl.parentElement) {
      this.buttonEl.parentElement.removeChild(this.buttonEl);
      this.buttonEl = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private cycleMode(): void {
    if (this.mode === 'all') {
      this.mode = 'sfx';
    } else if (this.mode === 'sfx') {
      this.mode = 'mute';
    } else {
      this.mode = 'all';
    }
    this.saveValue(STORAGE_MODE_KEY, this.mode);
    this.applyVolumes();
    this.updateButtonVisual();
  }

  private updateButtonVisual(): void {
    if (!this.buttonEl) {
      return;
    }
    if (this.mode === 'all') {
      this.buttonEl.textContent = '🔊';
      this.buttonEl.setAttribute('aria-label', 'Todo el sonido activado');
      this.buttonEl.title = 'Todo el sonido';
    } else if (this.mode === 'sfx') {
      this.buttonEl.textContent = '🔉';
      this.buttonEl.setAttribute('aria-label', 'Solo efectos activados');
      this.buttonEl.title = 'Solo efectos';
    } else {
      this.buttonEl.textContent = '🔇';
      this.buttonEl.setAttribute('aria-label', 'Sonido silenciado');
      this.buttonEl.title = 'Silencio';
    }
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.musicGain || !this.sfxGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const targetMusic = this.mode === 'all' ? this.musicVolume : 0;
    const targetSfx = this.mode === 'mute' ? 0 : this.sfxVolume;

    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(targetMusic, now, 0.04);

    this.sfxGain.gain.cancelScheduledValues(now);
    this.sfxGain.gain.setTargetAtTime(targetSfx, now, 0.02);
  }

  private bindVisibility(): void {
    if (this.visibilityBound) {
      return;
    }
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private onVisibilityChange = (): void => {
    this.isHidden = document.hidden;
    if (!this.ctx) {
      return;
    }

    if (this.isHidden) {
      this.stopWalkTimer();
      if (this.activeChannel && this.activeChannel.timerId !== null) {
        window.clearTimeout(this.activeChannel.timerId);
        this.activeChannel.timerId = null;
      }
      this.ctx.suspend().catch(() => {});
    } else {
      this.ctx.resume().catch(() => {});
      if (this.activeChannel) {
        this.scheduleNextMusicNote(this.activeChannel);
      } else if (this.currentMood) {
        this.startMoodChannel(this.currentMood, 0.6);
      }
      if (this.walkSpeed > 0.2 && (this.walkOnGround || this.walkSurface === 'water')) {
        this.setWalking(this.walkSpeed, this.walkOnGround, this.walkSurface);
      }
    }
  };

  private checkStepTrigger(): void {
    if (!this.ctx || this.isHidden) {
      return;
    }
    const shouldWalk =
      this.walkSpeed > 0.2 &&
      (this.walkOnGround || this.walkSurface === 'water');
    if (!shouldWalk) {
      this.stopWalkTimer();
      return;
    }

    const now = this.ctx.currentTime;
    if (now < this.nextStepTime) {
      return;
    }

    this.playSurfaceStep(this.walkSurface);
    const interval = Math.max(0.22, Math.min(0.56, 1.55 / Math.max(this.walkSpeed, 0.5)));
    this.nextStepTime = now + interval;
  }

  private stopWalkTimer(): void {
    if (this.walkTimerId !== null) {
      window.clearInterval(this.walkTimerId);
      this.walkTimerId = null;
    }
  }

  private playSurfaceStep(surface: SurfaceType): void {
    if (this.mode === 'mute' || this.sfxVolume <= 0 || !this.ctx || !this.sfxGain) {
      return;
    }
    if (!this.reserveVoice(0.14)) {
      return;
    }

    const now = this.ctx.currentTime;
    const pitch = randomPitch(0.09);

    switch (surface) {
      case 'grass':
        this.playNoise(now, 0.08, 900 * pitch, 'bandpass', 1.4, 0.14);
        this.playTone(now, 0.06, 130 * pitch, 75 * pitch, 'sine', 0.1);
        break;
      case 'stone':
        this.playTone(now, 0.05, 360 * pitch, 180 * pitch, 'triangle', 0.16);
        this.playNoise(now, 0.04, 1700 * pitch, 'highpass', 1.0, 0.09);
        break;
      case 'sand':
        this.playNoise(now, 0.1, 1350 * pitch, 'bandpass', 1.8, 0.15);
        break;
      case 'wood':
        this.playTone(now, 0.07, 230 * pitch, 125 * pitch, 'triangle', 0.2);
        this.playTone(now, 0.05, 420 * pitch, 260 * pitch, 'sine', 0.08);
        break;
      case 'water':
        this.playNoise(now, 0.13, 1200 * pitch, 'bandpass', 1.6, 0.16);
        this.playTone(now + 0.02, 0.07, 520 * pitch, 760 * pitch, 'sine', 0.1);
        break;
    }
  }

  private startMoodChannel(mood: MusicMood, fadeSeconds: number): void {
    if (!this.ctx || !this.musicGain) {
      return;
    }

    if (this.activeChannel) {
      this.fadeOutChannel(this.activeChannel, fadeSeconds);
      this.activeChannel = null;
    }

    const config = MOOD_CONFIGS[mood];
    const now = this.ctx.currentTime;
    const channelGain = this.ctx.createGain();
    channelGain.gain.setValueAtTime(0.0001, now);
    channelGain.gain.linearRampToValueAtTime(1.0, now + fadeSeconds);
    channelGain.connect(this.musicGain);

    const padFilter = this.ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(config.padFilterHz, now);
    padFilter.connect(channelGain);

    const padGain = this.ctx.createGain();
    padGain.gain.setValueAtTime(config.padGain, now);
    padGain.connect(padFilter);

    const padOscs: OscillatorNode[] = [];
    for (const freq of config.padChord) {
      const osc = this.ctx.createOscillator();
      osc.type = config.padWave;
      osc.frequency.setValueAtTime(freq, now);
      osc.connect(padGain);
      osc.start(now);
      padOscs.push(osc);
    }

    const channel: MoodChannel = {
      mood,
      gain: channelGain,
      padOscs,
      timerId: null,
      stepCount: 0,
      noteIndex: Math.floor(config.scale.length / 2),
      active: true,
    };

    this.activeChannel = channel;
    this.scheduleNextMusicNote(channel);
  }

  private fadeOutChannel(channel: MoodChannel, fadeSeconds: number): void {
    channel.active = false;
    if (channel.timerId !== null) {
      window.clearTimeout(channel.timerId);
      channel.timerId = null;
    }

    if (!this.ctx) {
      return;
    }

    const now = this.ctx.currentTime;
    channel.gain.gain.cancelScheduledValues(now);
    channel.gain.gain.setValueAtTime(
      Math.max(0.0001, channel.gain.gain.value),
      now
    );
    channel.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSeconds);

    this.fadingChannels.add(channel);
    window.setTimeout(() => {
      this.disposeChannel(channel);
      this.fadingChannels.delete(channel);
    }, Math.ceil((fadeSeconds + 0.15) * 1000));
  }

  private disposeChannel(channel: MoodChannel): void {
    if (channel.timerId !== null) {
      window.clearTimeout(channel.timerId);
      channel.timerId = null;
    }
    for (const osc of channel.padOscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // El oscilador ya estaba detenido
      }
    }
    channel.padOscs = [];
    channel.gain.disconnect();
  }

  private stopAllMusicImmediate(): void {
    if (this.activeChannel) {
      this.disposeChannel(this.activeChannel);
      this.activeChannel = null;
    }
    for (const ch of this.fadingChannels) {
      this.disposeChannel(ch);
    }
    this.fadingChannels.clear();
  }

  private scheduleNextMusicNote(channel: MoodChannel): void {
    if (!channel.active || !this.ctx || this.isHidden) {
      return;
    }

    const config = MOOD_CONFIGS[channel.mood];
    const now = this.ctx.currentTime;
    const beatSec = config.tempoMs / 1000;

    // Capa de bajo suave cada cuatro pulsos
    if (channel.stepCount % 4 === 0) {
      const bassIdx = Math.floor(Math.random() * config.bassNotes.length);
      const bassFreq = config.bassNotes[bassIdx] ?? config.bassNotes[0] ?? 130.81;
      this.playMusicTone(
        channel.gain,
        now,
        beatSec * 3.4,
        bassFreq,
        config.bassWave,
        config.bassGain,
        360
      );
    }

    // Capa melodica generativa que evita repetir frases exactas
    if (Math.random() > config.restChance) {
      const deltaChoices = [-2, -1, -1, 0, 1, 1, 2];
      const delta =
        deltaChoices[Math.floor(Math.random() * deltaChoices.length)] ?? 1;
      channel.noteIndex = Math.max(
        0,
        Math.min(config.scale.length - 1, channel.noteIndex + delta)
      );

      const noteFreq =
        config.scale[channel.noteIndex] ?? config.scale[0] ?? 523.25;
      const noteLength =
        Math.random() < 0.35 ? beatSec * 1.9 : beatSec * 1.15;

      this.playMusicTone(
        channel.gain,
        now,
        noteLength,
        noteFreq,
        config.melodyWave,
        config.melodyGain,
        2400
      );

      // Capa de campanillas o brillo armonico
      if (Math.random() < config.sparkleChance) {
        this.playMusicTone(
          channel.gain,
          now + 0.02,
          beatSec * 1.5,
          noteFreq * 2,
          'sine',
          config.melodyGain * 0.42,
          4200
        );
      }
    }

    // Pulso ritmico ligero para aldea, navidad o combate
    if (config.pulseChance > 0 && Math.random() < config.pulseChance) {
      this.playMusicPulse(channel.gain, now, channel.mood === 'fight');
    }

    channel.stepCount += 1;
    const jitter = 0.94 + Math.random() * 0.12;
    const nextMs = Math.round(config.tempoMs * jitter);

    channel.timerId = window.setTimeout(() => {
      this.scheduleNextMusicNote(channel);
    }, nextMs);
  }

  private playMusicTone(
    target: AudioNode,
    startTime: number,
    duration: number,
    freq: number,
    wave: OscillatorType,
    peakGain: number,
    filterHz: number
  ): void {
    if (!this.ctx) {
      return;
    }
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterHz, startTime);

    const attack = Math.min(0.035, duration * 0.2);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(target);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playMusicPulse(
    target: AudioNode,
    startTime: number,
    strong: boolean
  ): void {
    if (!this.ctx || !this.noiseBuffer) {
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(strong ? 2200 : 3200, startTime);

    const env = this.ctx.createGain();
    const peak = strong ? 0.055 : 0.03;
    const dur = strong ? 0.06 : 0.04;
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(target);

    src.start(startTime);
    src.stop(startTime + dur + 0.01);
  }

  private playTone(
    startTime: number,
    duration: number,
    startFreq: number,
    endFreq: number,
    wave: OscillatorType,
    peakGain: number,
    lowpassHz?: number
  ): void {
    if (!this.ctx || !this.sfxGain) {
      return;
    }
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (startFreq !== endFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        startTime + duration
      );
    }

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    if (lowpassHz !== undefined) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(lowpassHz, startTime);
      osc.connect(filter);
      filter.connect(env);
    } else {
      osc.connect(env);
    }

    env.connect(this.sfxGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playNoise(
    startTime: number,
    duration: number,
    freq: number,
    filterType: BiquadFilterType,
    q: number,
    peakGain: number
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) {
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.setValueAtTime(q, startTime);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);

    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  private reserveVoice(duration: number): boolean {
    if (!this.ctx) {
      return false;
    }
    const now = this.ctx.currentTime;
    this.activeSfxEnds = this.activeSfxEnds.filter((endTime) => endTime > now);
    if (this.activeSfxEnds.length >= MAX_VOICES) {
      return false;
    }
    this.activeSfxEnds.push(now + duration);
    return true;
  }

  private getEffectDuration(name: SoundName): number {
    switch (name) {
      case 'step':
      case 'place':
      case 'break':
      case 'land':
        return 0.14;
      case 'pickup':
      case 'jump':
      case 'till':
      case 'harvest':
        return 0.2;
      case 'hurt':
      case 'coin':
      case 'craft':
        return 0.28;
      case 'splash':
      case 'water':
      case 'buy':
      case 'monster':
        return 0.34;
      case 'chest':
      case 'levelup':
      case 'dragon':
      case 'bell':
      case 'gift':
        return 0.45;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private loadNumber(key: string, fallback: number): number {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) {
        return fallback;
      }
      const parsed = Number(raw);
      return Number.isFinite(parsed) ? clamp01(parsed) : fallback;
    } catch {
      return fallback;
    }
  }

  private loadMode(): AudioMode {
    try {
      const raw = window.localStorage.getItem(STORAGE_MODE_KEY);
      if (raw === 'all' || raw === 'sfx' || raw === 'mute') {
        return raw;
      }
      return 'all';
    } catch {
      return 'all';
    }
  }

  private saveValue(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Almacenamiento local no disponible
    }
  }
}
