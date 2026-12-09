import * as THREE from 'three';

// Estilos, avisos y sonidos propios de los módulos de diversión (mascota, estrellas, carreras, álbum).
const STYLE_ID = 'fun-styles';

export function injectFunStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .fun-btn{position:absolute;bottom:calc(max(12px,env(safe-area-inset-bottom)) + var(--stick,clamp(100px,36vh,130px)) + 8px);left:calc(var(--edge,10px) + var(--tap,56px) + var(--gap,6px) + 6px);width:var(--tap,56px);height:var(--tap,56px);border-radius:14px;border:2px solid #fff;
      background:rgba(0,0,0,.45);color:#fff;font-size:27px;pointer-events:auto;padding:0;touch-action:manipulation}
    .fun-btn .fun-badge{position:absolute;bottom:-9px;left:50%;transform:translateX(-50%);background:#ffd23f;color:#3a2a00;
      font:800 12px system-ui,sans-serif;border-radius:9px;padding:1px 6px;white-space:nowrap;box-shadow:0 1px 3px #0008}
    .fun-btn .fun-dot{position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:50%;background:#ff4d6d;
      color:#fff;font:800 13px/18px system-ui;text-align:center}
    .fun-btn .fun-badge[hidden],.fun-btn .fun-dot[hidden]{display:none}
    .fun-btn.pulse{animation:funPulse 1.2s ease-in-out infinite}
    @keyframes funPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}
    .fun-panel{position:fixed;inset:0;margin:auto;width:min(96vw,780px);height:min(94vh,560px);display:flex;flex-direction:column;
      border-radius:20px;background:rgba(22,26,46,.97);color:#fff;pointer-events:auto;z-index:30;overflow:hidden;
      font-family:system-ui,sans-serif;box-shadow:0 8px 30px #000a}
    .fun-panel[hidden]{display:none}
    .fun-tabs{display:flex;gap:4px;padding:6px;background:rgba(255,255,255,.06);align-items:center}
    .fun-tabs button{flex:1;min-height:56px;min-width:56px;border-radius:12px;border:0;background:rgba(255,255,255,.1);color:#fff;
      font:700 13px system-ui;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:2px}
    .fun-tabs button b{font-size:22px;line-height:1}
    .fun-tabs button.sel{background:#7b5cff}
    .fun-tabs .fun-close{flex:0 0 56px;background:#c0392b;font-size:24px}
    .fun-body{flex:1;overflow:auto;padding:10px 14px;-webkit-overflow-scrolling:touch}
    .fun-body h2{margin:2px 0 8px;font-size:22px}
    .fun-body p{margin:4px 0 8px;font-size:16px;line-height:1.35}
    .fun-row{display:flex;gap:10px;flex-wrap:wrap;align-items:stretch}
    .fun-card{flex:1 1 150px;background:rgba(255,255,255,.08);border-radius:16px;padding:10px;display:flex;flex-direction:column;
      align-items:center;gap:6px;text-align:center;border:3px solid transparent}
    .fun-card.sel{border-color:#ffd23f;background:rgba(255,210,63,.14)}
    .fun-card .big{font-size:44px;line-height:1.1}
    .fun-card small{opacity:.8;font-size:13px}
    .fun-go{min-height:56px;min-width:120px;border-radius:14px;border:0;background:#2e9d5b;color:#fff;font:800 18px system-ui;padding:0 16px}
    .fun-go:disabled{background:#555;color:#aaa}
    .fun-card.mini{flex:0 1 96px;padding:6px;gap:2px}
    .fun-card.mini .big{font-size:30px}
    .fun-btn{display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1}
    .fun-btn .fun-cap{font:700 11px system-ui;margin-top:2px}
    .fun-ctx.lock{background:#7b5cff}
    body.fun-open #touch{display:none!important}
    .fun-race-arrow{position:absolute;top:128px;left:50%;transform:translateX(-50%);font:900 46px system-ui;color:#ffd23f;
      text-shadow:0 0 6px #000,0 0 2px #000;pointer-events:none;z-index:15;line-height:1}
    .fun-race-arrow[hidden]{display:none}
    .fun-look-top{display:flex;gap:14px;align-items:center}
    .fun-look-preview{width:96px;height:120px;background:rgba(255,255,255,.08);border-radius:14px;flex:0 0 auto}
    .fun-card.shop{flex:0 1 128px}
    .fun-card.shop.off .big{filter:grayscale(1) brightness(.6)}
    .fun-ctx.home{background:#3d5afe}
    .fun-sub{margin:10px 0 6px;font:800 17px system-ui;color:#ffd23f}
    .fun-card.sticker{flex:0 1 120px}
    .fun-card.sticker.off .big{filter:grayscale(1) brightness(.55)}
    .fun-card.sticker.off b{opacity:.6}
    .fun-go.alt{background:#3d5afe}
    .fun-bar{height:14px;border-radius:7px;background:rgba(255,255,255,.15);overflow:hidden;width:100%}
    .fun-bar i{display:block;height:100%;background:linear-gradient(90deg,#ffd23f,#ff8c42)}
    .fun-toast{position:fixed;left:50%;top:22%;transform:translate(-50%,-20px) scale(.6);opacity:0;z-index:40;pointer-events:none;
      background:linear-gradient(135deg,#ffe066,#ff9f1c);color:#3a2200;border-radius:22px;padding:12px 22px;text-align:center;
      font:800 20px system-ui;box-shadow:0 6px 24px #0008;transition:transform .35s cubic-bezier(.3,1.6,.5,1),opacity .3s;max-width:80vw}
    .fun-toast.show{transform:translate(-50%,0) scale(1);opacity:1}
    .fun-toast .big{display:block;font-size:46px;line-height:1.1}
    .fun-pill{position:absolute;top:70px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;z-index:16;
      background:rgba(0,0,0,.55);color:#fff;border-radius:16px;padding:4px 6px 4px 14px;font:800 18px system-ui;pointer-events:auto}
    .fun-pill[hidden]{display:none}
    .fun-pill button{width:56px;height:56px;border-radius:12px;border:0;background:#c0392b;color:#fff;font-size:22px}
    .fun-ctx{min-height:56px;min-width:150px;border-radius:16px;border:3px solid #fff;background:#e07a5f;color:#fff;font:800 18px system-ui;
      padding:0 14px;touch-action:manipulation}
    .fun-ctx.feed{background:#2e9d5b}
    @media (max-height:430px){.fun-panel{height:96vh}.fun-body h2{font-size:19px}.fun-card .big{font-size:38px}}
  `;
  document.head.appendChild(style);
}

let toastEl: HTMLDivElement | null = null;
let toastTimer = 0;
const toastQueue: Array<{ icon: string; text: string }> = [];

// Aviso grande y alegre (pegatina nueva, estrella, nivel). Se encadenan sin pisarse.
export function funToast(icon: string, text: string): void {
  // Como mucho 6 en cola: si llegan muchos seguidos (por la red), los de más se pierden.
  if (toastQueue.length >= 6) return;
  toastQueue.push({ icon, text });
  if (toastQueue.length === 1) showNextToast();
}

function showNextToast(): void {
  const next = toastQueue[0];
  if (!next) return;
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'fun-toast';
    document.body.appendChild(toastEl);
  }
  const el = toastEl;
  el.innerHTML = '';
  const big = document.createElement('span');
  big.className = 'big';
  big.textContent = next.icon;
  el.append(big, next.text);
  requestAnimationFrame(() => el.classList.add('show'));
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.classList.remove('show');
    window.setTimeout(() => {
      toastQueue.shift();
      showNextToast();
    }, 350);
  }, 2200);
}

// Botón con estilo propio que no deja pasar el toque al juego.
export function funButton(text: string, className: string, onTap: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = text;
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onTap();
  });
  return b;
}

// Sonidos cortos propios (ladrido, maullido, estrella, premio) con Web Audio, sin archivos.
let actx: AudioContext | null = null;
let volume = () => 0.5;
export function setFunVolume(fn: () => number): void {
  volume = fn;
}

type Note = [freq: number, end: number, start: number, dur: number, type?: OscillatorType];

function playNotes(notes: Note[], gainScale = 0.12): void {
  const v = volume();
  if (v <= 0) return;
  try {
    actx ??= new AudioContext();
    if (actx.state === 'suspended') void actx.resume().catch(() => {});
    const now = actx.currentTime;
    for (const [freq, end, start, dur, type] of notes) {
      const osc = actx.createOscillator();
      const gain = actx.createGain();
      osc.type = type ?? 'square';
      osc.frequency.setValueAtTime(freq, now + start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, end), now + start + dur);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(gainScale * v, now + start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(gain).connect(actx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    }
  } catch {
    /* sin sonido */
  }
}

export type FunSound = 'bark' | 'meow' | 'roar' | 'star' | 'prize' | 'ring' | 'pet' | 'super' | 'eat';
export function funSound(name: FunSound): void {
  switch (name) {
    case 'bark':
      return playNotes([[520, 300, 0, 0.09, 'sawtooth'], [560, 320, 0.14, 0.09, 'sawtooth']], 0.1);
    case 'meow':
      return playNotes([[600, 900, 0, 0.12, 'triangle'], [900, 500, 0.12, 0.25, 'triangle']], 0.12);
    case 'roar':
      return playNotes([[300, 700, 0, 0.12, 'sawtooth'], [700, 400, 0.12, 0.2, 'sawtooth']], 0.08);
    case 'pet':
      return playNotes([[700, 1000, 0, 0.1, 'sine'], [1000, 1300, 0.1, 0.12, 'sine']], 0.14);
    case 'eat':
      return playNotes([[300, 200, 0, 0.06], [320, 220, 0.1, 0.06], [340, 240, 0.2, 0.06]], 0.08);
    case 'star':
      return playNotes([[880, 880, 0, 0.1, 'triangle'], [1175, 1175, 0.08, 0.1, 'triangle'], [1568, 1568, 0.16, 0.25, 'triangle']], 0.14);
    case 'ring':
      return playNotes([[660, 990, 0, 0.12, 'triangle'], [990, 1320, 0.1, 0.12, 'triangle']], 0.12);
    case 'prize':
      return playNotes([
        [523, 523, 0, 0.12, 'triangle'], [659, 659, 0.12, 0.12, 'triangle'], [784, 784, 0.24, 0.12, 'triangle'],
        [1047, 1047, 0.36, 0.35, 'triangle'], [784, 784, 0.36, 0.35, 'sine'],
      ], 0.14);
    case 'super':
      return playNotes([[200, 1200, 0, 0.6, 'sawtooth'], [300, 1600, 0.05, 0.6, 'square']], 0.07);
  }
}

// Letrero flotante (nombre de la mascota o emoji de aviso) dibujado en un canvas.
export interface Label {
  sprite: THREE.Sprite;
  draw(text: string, bg?: string): void;
  dispose(): void;
}

export function makeLabel(width = 256, height = 64, scale = 1.6): Label {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true }));
  sprite.scale.set(scale, (scale * height) / width, 1);
  let last = '';
  return {
    sprite,
    draw(text: string, bg = 'rgba(23,34,52,.85)') {
      if (text === last) return;
      last = text;
      c.clearRect(0, 0, width, height);
      c.font = `bold ${Math.round(height * 0.5)}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const w = Math.min(width - 4, Math.ceil(c.measureText(text).width) + height * 0.5);
      c.fillStyle = bg;
      c.beginPath();
      c.roundRect((width - w) / 2, 4, w, height - 8, (height - 8) / 2);
      c.fill();
      c.fillStyle = '#fff';
      c.fillText(text, width / 2, height / 2 + 2, w - 10);
      texture.needsUpdate = true;
    },
    dispose() {
      texture.dispose();
      sprite.material.dispose();
    },
  };
}
