import { DayNight } from './DayNight';
import { SEASONS, seasonOf, dayInSeason } from '../granja/seasons';

const SLEEP_MIN_HOUR = 20;
const NOTICE_DURATION_MS = 2500;

// Muestra el reloj en la esquina superior derecha y el botón para dormir.
export class Clock {
  private readonly root: HTMLDivElement;
  private readonly badge: HTMLDivElement;
  private readonly sleepBtn: HTMLButtonElement;
  private readonly notice: HTMLDivElement;
  private noticeTimer: number | null = null;
  private lastLabel = '';
  private lastCanSleep: boolean | null = null;

  constructor(private dayNight: DayNight, container?: HTMLElement) {
    const parent = container ?? document.getElementById('hud') ?? document.body;

    this.root = document.createElement('div');
    Object.assign(this.root.style, {
      position: 'fixed',
      top: '12px',
      right: '12px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-end',
      gap: '8px',
      // La columna no recoge toques (es más ancha que el botón y tapaba el selector de semillas). El botón sí.
      pointerEvents: 'none',
      zIndex: '20',
    });

    this.badge = document.createElement('div');
    Object.assign(this.badge.style, {
      background: 'rgba(0, 0, 0, 0.5)',
      color: '#ffffff',
      padding: '8px 14px',
      borderRadius: '12px',
      fontSize: '18px',
      fontWeight: '700',
      letterSpacing: '0.3px',
      textShadow: '0 1px 2px rgba(0, 0, 0, 0.7)',
    });

    this.sleepBtn = document.createElement('button');
    this.sleepBtn.type = 'button';
    this.sleepBtn.textContent = 'Dormir';
    Object.assign(this.sleepBtn.style, {
      minWidth: '112px',
      minHeight: '56px',
      padding: '0 18px',
      borderRadius: '14px',
      border: '2px solid rgba(255, 255, 255, 0.6)',
      color: '#ffffff',
      fontSize: '18px',
      fontWeight: '700',
      cursor: 'pointer',
    });

    this.notice = document.createElement('div');
    Object.assign(this.notice.style, {
      background: 'rgba(20, 20, 28, 0.85)',
      color: '#ffffff',
      padding: '8px 12px',
      borderRadius: '10px',
      fontSize: '15px',
      fontWeight: '600',
      opacity: '0',
      transition: 'opacity 0.2s ease',
      pointerEvents: 'none',
    });

    const stop = (e: Event) => e.stopPropagation();
    this.sleepBtn.addEventListener('mousedown', stop);
    this.sleepBtn.addEventListener('touchstart', stop);
    this.sleepBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.handleSleep();
    });

    this.sleepBtn.style.pointerEvents = 'auto';
    this.root.append(this.badge, this.sleepBtn, this.notice);
    parent.appendChild(this.root);
    this.update();
  }

  update(): void {
    const icon = this.dayNight.isNight ? '🌙' : '☀️';
    const hh = String(this.dayNight.hour).padStart(2, '0');
    const mm = String(this.dayNight.minute).padStart(2, '0');
    // Estación y día dentro de ella (7 días por estación).
    const season = SEASONS[seasonOf(this.dayNight.day)];
    const label = `${icon} ${season.emoji} ${season.name} ${dayInSeason(this.dayNight.day)}/7 · ${hh}:${mm}`;

    if (label !== this.lastLabel) {
      this.badge.textContent = label;
      this.lastLabel = label;
    }

    const canSleep = this.dayNight.hour >= SLEEP_MIN_HOUR;
    if (canSleep !== this.lastCanSleep) {
      this.sleepBtn.style.background = canSleep ? '#3b6998' : 'rgba(0, 0, 0, 0.45)';
      this.sleepBtn.style.opacity = canSleep ? '1' : '0.75';
      this.lastCanSleep = canSleep;
    }
  }

  dispose(): void {
    if (this.noticeTimer !== null) window.clearTimeout(this.noticeTimer);
    this.root.remove();
  }

  private handleSleep(): void {
    if (this.dayNight.hour >= SLEEP_MIN_HOUR) {
      this.dayNight.sleep();
      this.hideNotice();
      this.update();
      return;
    }
    this.showNotice('Aún es pronto para dormir');
  }

  private showNotice(text: string): void {
    this.notice.textContent = text;
    this.notice.style.opacity = '1';
    if (this.noticeTimer !== null) window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => this.hideNotice(), NOTICE_DURATION_MS);
  }

  private hideNotice(): void {
    this.notice.style.opacity = '0';
    if (this.noticeTimer !== null) {
      window.clearTimeout(this.noticeTimer);
      this.noticeTimer = null;
    }
  }
}
