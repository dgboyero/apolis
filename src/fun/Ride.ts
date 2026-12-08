import * as THREE from 'three';
import { Block } from '../world/blocks';
import { addContextButton } from '../ui/ContextActions';
import type { Fun } from './Fun';
import { profile, petLevel } from './FunState';
import { PET_INFO } from './Pet';
import { RIDE_LEVEL, hasSkill, rideStats } from './Mounts';
import { funButton, funSound } from './ui';

// Montar la mascota (v0.9.4): botón Montar o Bajar con la mascota cerca, vuelo con Subir y Bajar,
// habilidad especial (Fuego o Excavar), barra de nivel y bajada suave aunque estés en el aire.
// Ir montado usa la física del jugador con otros números (Player.ride): se puede romper y poner como siempre.

const NEAR = 4.5;
const DIGGABLE = new Set<Block>([Block.Dirt, Block.Grass, Block.Sand, Block.Gravel, Block.Snow, Block.SnowGrass]);
const BURNABLE = new Set<Block>([Block.Leaves, Block.JungleLeaves, Block.PineLeaves, Block.Cactus, Block.Snow, Block.Ice]);
const STYLE = `
#btn-ride{position:absolute;bottom:232px;left:max(30px,calc(env(safe-area-inset-left) + 30px));width:70px;height:70px;box-sizing:border-box;
  border-radius:50%;border:2px solid #ffe6a8;background:#7a4a26;color:#fff;font:700 11px system-ui,sans-serif;line-height:1.1;padding:2px;
  pointer-events:auto;touch-action:manipulation;display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:15}
#btn-ride .ride-icon{font-size:24px;line-height:1}
#btn-ride.riding{background:#c0392b}
#btn-ride.locked{background:#5b5b5b;border-color:#ccc}
body.touch #btn-ride{width:var(--tap,64px);height:var(--tap,64px);left:var(--edge,10px);
  bottom:calc(max(12px,env(safe-area-inset-bottom)) + var(--stick,clamp(100px,36vh,130px)) + 8px)}
#ride-level{position:absolute;left:max(30px,calc(env(safe-area-inset-left) + 30px));bottom:308px;min-width:96px;padding:2px 8px;border-radius:10px;
  background:rgba(0,0,0,.55);color:#fff;font:800 12px system-ui,sans-serif;pointer-events:none;z-index:15}
body.touch #ride-level{left:var(--edge,10px);bottom:calc(max(12px,env(safe-area-inset-bottom)) + var(--stick,clamp(100px,36vh,130px)) + 12px + var(--tap,64px))}
#ride-level i{display:block;height:5px;margin-top:2px;border-radius:3px;background:rgba(255,255,255,.3);overflow:hidden}
#ride-level i b{display:block;height:100%;background:#ffd23f}
#ride-fly{position:absolute;right:calc(24px + 82px);bottom:240px;display:flex;gap:8px;pointer-events:auto;z-index:15}
body.touch #ride-fly{right:calc(var(--edge-r,10px) + var(--tap,64px) + var(--gap,8px));
  bottom:calc(max(12px,env(safe-area-inset-bottom)) + 2 * var(--tap,64px) + 2 * var(--gap,8px) + 6px)}
#ride-fly button{width:var(--tap,64px);height:var(--tap,64px);border-radius:50%;border:2px solid rgba(255,255,255,.5);background:rgba(30,90,160,.6);
  color:#fff;font-size:24px;padding:0;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1;touch-action:none}
#ride-fly button.on{background:rgba(61,90,254,.95)}
.fun-ctx.ride-act{background:#d35400}
#btn-ride[hidden],#ride-fly[hidden],#ride-level[hidden],#btn-dragon[hidden]{display:none!important}
`;

export class Ride {
  riding = false;
  private readonly button = document.createElement('button');
  private readonly icon = document.createElement('span');
  private readonly caption = document.createElement('span');
  private readonly levelPill = document.createElement('div');
  private readonly levelText = document.createElement('span');
  private readonly levelFill = document.createElement('b');
  private readonly fly = document.createElement('div');
  private readonly upBtn: HTMLButtonElement;
  private readonly downBtn: HTMLButtonElement;
  private readonly actBtn: HTMLButtonElement;
  private up = 0;
  private down = 0;
  private uiTimer = 0;
  private xpTime = 0;
  private actCooldown = 0;
  private landing = false;
  private readonly flames: Array<{ s: THREE.Sprite; v: THREE.Vector3; t: number }> = [];
  private flameMaterial: THREE.SpriteMaterial | null = null;

  constructor(private readonly fun: Fun) {
    if (!document.getElementById('ride-style')) {
      const st = document.createElement('style');
      st.id = 'ride-style';
      st.textContent = STYLE;
      document.head.appendChild(st);
    }
    const hud = fun.ctx.hud;
    this.icon.className = 'ride-icon';
    this.caption.className = 'kid-cap';
    this.button.type = 'button';
    this.button.id = 'btn-ride';
    this.button.hidden = true;
    this.button.append(this.icon, this.caption);
    this.button.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.button.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggle();
    });
    hud.appendChild(this.button);

    this.levelPill.id = 'ride-level';
    this.levelPill.hidden = true;
    const bar = document.createElement('i');
    bar.appendChild(this.levelFill);
    this.levelPill.append(this.levelText, bar);
    hud.appendChild(this.levelPill);

    this.fly.id = 'ride-fly';
    this.fly.hidden = true;
    this.upBtn = this.holdButton('⬆', 'Subir', 'ride-up', (on) => (this.up = on ? 1 : 0));
    this.downBtn = this.holdButton('⬇', 'Bajar', 'ride-down', (on) => (this.down = on ? 1 : 0));
    this.fly.append(this.upBtn, this.downBtn);
    hud.appendChild(this.fly);

    this.actBtn = funButton('', 'fun-ctx ride-act', () => this.special());
    this.actBtn.id = 'btn-ride-act';
    this.actBtn.hidden = true;
    addContextButton(hud, this.actBtn);

    // Ordenador: R monta o baja, C baja volando.
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'KeyR' && document.pointerLockElement) this.toggle();
      if (e.code === 'KeyC' || e.code === 'ShiftLeft') this.down = 1;
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyC' || e.code === 'ShiftLeft') this.down = 0;
    });
  }

  private holdButton(icon: string, label: string, id: string, set: (on: boolean) => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.setAttribute('aria-label', label);
    const i = document.createElement('span');
    i.textContent = icon;
    const cap = document.createElement('span');
    cap.className = 'kid-cap';
    cap.textContent = label;
    b.append(i, cap);
    const on = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
      set(true);
      b.classList.add('on');
    };
    const off = () => {
      set(false);
      b.classList.remove('on');
    };
    b.addEventListener('pointerdown', on);
    b.addEventListener('touchstart', on, { passive: false });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'touchend', 'touchcancel'] as const) b.addEventListener(t, off);
    return b;
  }

  private get pet() {
    return this.fun.pet;
  }

  private canRide(): boolean {
    return this.fun.deps.canRide?.() ?? this.fun.deps.canPlay();
  }

  // ¿La mascota está al lado para montarla?
  private petNear(): boolean {
    const pet = this.pet;
    if (!pet.kind) return false;
    const p = this.fun.ctx.player.pos;
    return Math.hypot(pet.pos.x - p.x, pet.pos.z - p.z) < NEAR && Math.abs(pet.pos.y - p.y) < 3;
  }

  get flying(): boolean {
    return this.riding && this.fun.ctx.player.ride.fly;
  }

  toggle(): void {
    if (this.riding) this.dismount();
    else this.mount();
  }

  mount(): boolean {
    const pet = this.pet;
    if (this.riding || !pet.kind || !this.canRide()) return false;
    const info = PET_INFO[pet.kind];
    if (pet.level < RIDE_LEVEL) {
      this.fun.ctx.say(`${info.name} aún es pequeño. Dale de comer y acarícialo: en el nivel ${RIDE_LEVEL} podrás montarlo`);
      return false;
    }
    if (!this.petNear()) {
      this.fun.ctx.say(`Acércate a ${info.name} para montar`);
      return false;
    }
    this.riding = true;
    this.landing = false;
    pet.setRiding(true);
    this.apply();
    funSound(pet.kind === 'cat' ? 'meow' : pet.kind === 'dragon' ? 'roar' : 'bark');
    this.fun.ctx.say(pet.kind === 'dragon' ? `¡Arriba con ${info.name}! Vuela con Subir y Bajar` : `¡A correr con ${info.name}!`);
    this.fun.event('petRide');
    this.refresh(true);
    return true;
  }

  // Bajar: si estás en el aire caes despacio y sin daño (aterrizaje suave).
  dismount(): void {
    if (!this.riding) return;
    this.riding = false;
    this.pet.setRiding(false);
    this.reset();
    this.softLanding();
    this.refresh(true);
  }

  // En el aire: cae despacio y sin daño hasta tocar el suelo.
  private softLanding(): void {
    const player = this.fun.ctx.player;
    if (player.onGround) return;
    this.landing = true;
    player.ride.soft = true;
    player.ride.maxFall = 5;
  }

  // Sin montura ya (capítulo, lucha, otra montura): se quita sin animación.
  stop(): void {
    if (!this.riding) return;
    this.riding = false;
    this.pet.setRiding(false);
    this.reset();
    this.softLanding();
    this.refresh(true);
  }

  private reset(): void {
    const player = this.fun.ctx.player;
    Object.assign(player.ride, { speed: 1, jump: 1, airJumps: 0, glide: false, fly: false, flyUp: 0, climb: false, swim: false, soft: false, maxFall: 0 });
    player.eyeLift = 0;
    this.up = this.down = 0;
  }

  // Números de la montura según su nivel.
  private apply(): void {
    const pet = this.pet;
    if (!pet.kind) return;
    const player = this.fun.ctx.player;
    Object.assign(player.ride, rideStats(pet.kind, pet.level), { soft: true, maxFall: 0 });
    player.ride.flyUp = this.up - this.down;
    player.eyeLift = 0.35;
  }

  private special(): void {
    const pet = this.pet;
    if (!this.riding || !pet.kind || this.actCooldown > 0) return;
    if (hasSkill(pet.kind, pet.level, 'fire')) this.breathFire();
    else if (hasSkill(pet.kind, pet.level, 'dig')) this.dig();
  }

  private breathFire(): void {
    const { world, player } = this.fun.ctx;
    this.actCooldown = 1;
    funSound('roar');
    const eye = player.eye();
    const dir = player.lookDir();
    const done = new Set<string>();
    let burnt = 0;
    for (let d = 1; d <= 7 && burnt < 10; d += 0.5) {
      const cx = Math.floor(eye.x + dir.x * d), cy = Math.floor(eye.y + dir.y * d), cz = Math.floor(eye.z + dir.z * d);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const x = cx + dx, y = cy + dy, z = cz + dz;
            const key = `${x},${y},${z}`;
            if (done.has(key) || burnt >= 10) continue;
            done.add(key);
            const b = world.get(x, y, z);
            if (!BURNABLE.has(b)) continue;
            world.set(x, y, z, b === Block.Ice ? Block.Water : Block.Air);
            burnt++;
          }
    }
    this.spawnFlames(eye, dir);
    if (!burnt) this.fun.ctx.say('🔥 El fuego quema hojas, cactus y nieve');
  }

  private dig(): void {
    const { world, player, inventory } = this.fun.ctx;
    this.actCooldown = 0.5;
    funSound('bark');
    const p = player.pos;
    const cells: Array<[number, number, number]> = [];
    if (player.pitch < -0.7) cells.push([Math.floor(p.x), Math.floor(p.y - 0.5), Math.floor(p.z)]);
    else {
      const fx = Math.floor(p.x - Math.sin(player.yaw) * 1.2), fz = Math.floor(p.z - Math.cos(player.yaw) * 1.2);
      cells.push([fx, Math.floor(p.y + 0.05), fz], [fx, Math.floor(p.y + 1.05), fz]);
    }
    let dug = 0;
    for (const [x, y, z] of cells) {
      const b = world.get(x, y, z);
      if (!DIGGABLE.has(b)) continue;
      world.set(x, y, z, Block.Air);
      inventory.collectBlock(b);
      dug++;
    }
    if (!dug) this.fun.ctx.say('🕳️ Mira a la tierra, la arena o la nieve para excavar');
  }

  private spawnFlames(from: THREE.Vector3, dir: THREE.Vector3): void {
    if (!this.flameMaterial) {
      this.flameMaterial = new THREE.SpriteMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, depthWrite: false });
    }
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Sprite(this.flameMaterial);
      s.scale.setScalar(0.4 + Math.random() * 0.3);
      s.position.copy(from).addScaledVector(dir, 0.8);
      s.position.y -= 0.3;
      const v = dir.clone().multiplyScalar(9 + Math.random() * 4);
      v.x += (Math.random() - 0.5) * 2;
      v.y += (Math.random() - 0.5) * 2;
      v.z += (Math.random() - 0.5) * 2;
      this.fun.ctx.scene.add(s);
      this.flames.push({ s, v, t: 0.55 + Math.random() * 0.2 });
    }
  }

  update(dt: number): void {
    const player = this.fun.ctx.player;
    this.actCooldown -= dt;
    for (let i = this.flames.length - 1; i >= 0; i--) {
      const f = this.flames[i];
      f.t -= dt;
      f.s.position.addScaledVector(f.v, dt);
      f.s.scale.multiplyScalar(1 + dt * 1.5);
      if (f.t <= 0) {
        this.fun.ctx.scene.remove(f.s);
        this.flames.splice(i, 1);
      }
    }
    if (this.riding && (!this.pet.kind || !this.canRide())) this.stop();
    if (this.riding) {
      this.apply();
      // Ir montado también sube de nivel: un punto cada 6 s en marcha.
      if (Math.hypot(player.vel.x, player.vel.z) > 1 || player.ride.fly) {
        this.xpTime += dt;
        if (this.xpTime >= 6) {
          this.xpTime = 0;
          this.pet.addXp(1);
        }
      }
    } else if (this.landing && player.onGround) {
      this.landing = false;
      player.ride.soft = false;
      player.ride.maxFall = 0;
    }
    if ((this.uiTimer -= dt) <= 0) this.refresh(false);
  }

  // Botones: Montar con la mascota cerca, Bajar al ir montado, Subir y Bajar al volar, habilidad y nivel.
  private refresh(now: boolean): void {
    this.uiTimer = 0.15;
    void now;
    const pet = this.pet;
    const ok = !!pet.kind && this.fun.deps.canPlay() && !this.fun.isOpen;
    const dragonBtn = document.getElementById('btn-dragon');
    const dragonShown = !!dragonBtn && !dragonBtn.hidden;
    const showBtn = ok && (this.riding || (this.petNear() && !dragonShown && this.canRide()));
    this.button.hidden = !showBtn;
    this.levelPill.hidden = !(ok && (this.riding || this.petNear()));
    this.fly.hidden = !(showBtn && this.flying);
    if (!pet.kind) {
      this.actBtn.hidden = true;
      return;
    }
    const info = PET_INFO[pet.kind];
    const level = pet.level;
    const locked = level < RIDE_LEVEL;
    const label = this.riding ? 'Bajar' : locked ? `Nivel ${RIDE_LEVEL}` : 'Montar';
    if (this.caption.textContent !== label) {
      this.caption.textContent = label;
      this.icon.textContent = info.emoji;
      this.button.setAttribute('aria-label', this.riding ? `Bajar de ${info.name}` : `Montar en ${info.name}`);
      this.button.title = `${label} (R)`;
    }
    this.button.classList.toggle('riding', this.riding);
    this.button.classList.toggle('locked', !this.riding && locked);
    const lv = petLevel(profile.petXp[pet.kind]);
    const text = `${info.emoji} ${info.name} · nivel ${lv.level}`;
    if (this.levelText.textContent !== text) this.levelText.textContent = text;
    const fill = `${lv.level >= 10 ? 100 : Math.round((lv.into / lv.need) * 100)}%`;
    if (this.levelFill.style.width !== fill) this.levelFill.style.width = fill;
    const fire = hasSkill(pet.kind, level, 'fire');
    const dig = hasSkill(pet.kind, level, 'dig');
    this.actBtn.hidden = !(ok && this.riding && (fire || dig));
    const act = fire ? '🔥 Fuego' : '🕳️ Excavar';
    if (this.actBtn.textContent !== act) this.actBtn.textContent = act;
  }
}
