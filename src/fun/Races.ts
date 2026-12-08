import * as THREE from 'three';
import type { Fun } from './Fun';
import { profile, saveProfile } from './FunState';
import { funButton, funSound, funToast } from './ui';
import { SIZE_X } from '../world/World';

// Zona por la que vuela el dragón y techo del vuelo (como en src/mobs/ZombieDragon.ts).
const SIZE_LO = 6;
const SIZE_HI = SIZE_X - 6;
const CEIL = 58;

// Carreras de dragón: aros en el cielo delante de ti, hay que pasarlos en orden lo antes posible.
interface Circuit {
  id: string;
  name: string;
  emoji: string;
  rings: number;
  step: number; // distancia entre aros
  radius: number;
  wiggle: number; // curvas a los lados
  climb: number; // subidas y bajadas
}

const CIRCUITS: Circuit[] = [
  { id: 'meadow', name: 'Pradera', emoji: '🌼', rings: 8, step: 22, radius: 3.4, wiggle: 6, climb: 3 },
  { id: 'hills', name: 'Colinas', emoji: '⛰️', rings: 10, step: 20, radius: 2.9, wiggle: 10, climb: 6 },
  { id: 'sky', name: 'Cielo', emoji: '☁️', rings: 12, step: 19, radius: 2.5, wiggle: 14, climb: 9 },
];

type Medal = 'gold' | 'silver' | 'bronze';
const MEDAL_EMOJI: Record<Medal, string> = { gold: '🥇', silver: '🥈', bronze: '🥉' };
const MEDAL_NAME: Record<Medal, string> = { gold: 'oro', silver: 'plata', bronze: 'bronce' };

export class Races {
  private readonly group = new THREE.Group();
  private rings: THREE.Mesh[] = [];
  private points: THREE.Vector3[] = [];
  private circuit: Circuit | null = null;
  private pending: Circuit | null = null;
  private next = 0;
  private time = 0;
  private countdown = 0;
  private length = 0;
  private readonly pill = document.createElement('div');
  private readonly pillText = document.createElement('span');
  private readonly arrow = document.createElement('div');
  private readonly ringGeo = new THREE.TorusGeometry(1, 0.12, 8, 28);
  private readonly nextMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
  private readonly laterMat = new THREE.MeshBasicMaterial({ color: 0x4dd8ff, transparent: true, opacity: 0.55 });

  constructor(private readonly fun: Fun) {
    fun.ctx.scene.add(this.group);
    fun.addTab({ id: 'race', icon: '🐉', label: 'Carreras', render: (b) => this.render(b) });
    this.pill.className = 'fun-pill';
    this.pill.hidden = true;
    this.pill.dataset.race = 'pill';
    const stop = funButton('✖', '', () => this.stop('Carrera cancelada'));
    stop.setAttribute('aria-label', 'Parar la carrera');
    this.pill.append(this.pillText, stop);
    this.arrow.className = 'fun-race-arrow';
    this.arrow.textContent = '⬆';
    this.arrow.hidden = true;
    fun.ctx.hud.append(this.pill, this.arrow);
    fun.tickers.add((dt) => this.update(dt));
  }

  get running(): boolean {
    return !!this.circuit;
  }

  // Vale el gran dragón o una mascota montada que ya vuela.
  private mounted(): boolean {
    return !!this.fun.ctx.mount?.active || this.fun.ride.flying;
  }

  private seat(): THREE.Vector3 {
    return this.fun.ctx.mount?.active ? this.fun.ctx.mount.position : this.fun.ctx.player.pos;
  }

  private request(c: Circuit): void {
    this.fun.close();
    this.stop();
    if (this.mounted()) this.begin(c);
    else {
      this.pending = c;
      this.fun.ctx.say('🐉 Monta en tu dragón o en una mascota que vuele (botón Montar) y empieza la carrera');
    }
  }

  // Aros delante del dragón siguiendo una curva suave.
  private begin(c: Circuit): void {
    this.pending = null;
    const ctx = this.fun.ctx;
    const start = this.seat().clone();
    const yaw = ctx.player.yaw;
    const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    // El dragón no sale del centro del mundo (0 a 256): el circuito es una vuelta alrededor de un punto.
    const R = (c.step * c.rings) / (Math.PI * 2);
    const lo = SIZE_LO + R + c.wiggle, hi = SIZE_HI - R - c.wiggle;
    const center = start.clone().addScaledVector(fwd, R);
    center.x = THREE.MathUtils.clamp(center.x, lo, hi);
    center.z = THREE.MathUtils.clamp(center.z, lo, hi);
    const a0 = Math.atan2(start.z - center.z, start.x - center.x);
    // Sentido de giro: el primer aro, delante de ti.
    const probe = (dir: number) => new THREE.Vector3(center.x + Math.cos(a0 + dir * 0.6) * R - start.x, 0, center.z + Math.sin(a0 + dir * 0.6) * R - start.z).dot(fwd);
    const dir = probe(1) >= probe(-1) ? 1 : -1;
    const baseY = Math.min(CEIL - c.climb - 2, Math.max(start.y, 30));
    this.points = [];
    this.length = 0;
    let prev = start;
    for (let i = 1; i <= c.rings; i++) {
      const a = a0 + dir * ((Math.PI * 2 * i) / (c.rings + 1));
      const r = R + Math.sin(i * 1.3) * c.wiggle * 0.5;
      const p = new THREE.Vector3(center.x + Math.cos(a) * r, 0, center.z + Math.sin(a) * r);
      const ground = ctx.world.surfaceHeight(Math.floor(p.x), Math.floor(p.z));
      p.y = Math.min(CEIL - 2, Math.max(ground + 7, baseY + Math.sin(i * 0.7) * c.climb));
      this.length += p.distanceTo(prev);
      prev = p;
      this.points.push(p);
    }
    this.rings = this.points.map((p, i) => {
      const m = new THREE.Mesh(this.ringGeo, this.laterMat);
      m.position.copy(p);
      m.scale.setScalar(c.radius);
      m.lookAt(i + 1 < this.points.length ? this.points[i + 1] : this.points[0]);
      this.group.add(m);
      return m;
    });
    this.circuit = c;
    this.next = 0;
    this.time = 0;
    this.countdown = 3.2;
    this.highlight();
    this.pill.hidden = false;
    this.arrow.hidden = false;
    funToast('🏁', `¡Carrera ${c.name}! Pasa por los ${c.rings} aros dorados`);
  }

  private highlight(): void {
    this.rings.forEach((r, i) => {
      r.visible = i >= this.next;
      r.material = i === this.next ? this.nextMat : this.laterMat;
    });
  }

  private stop(message?: string): void {
    this.rings.forEach((r) => this.group.remove(r));
    this.rings = [];
    this.circuit = null;
    this.pill.hidden = true;
    this.arrow.hidden = true;
    if (message) this.fun.ctx.say(message);
  }

  private medal(t: number): Medal {
    if (t <= this.length / 12.5) return 'gold';
    if (t <= this.length / 9.5) return 'silver';
    return 'bronze';
  }

  private update(dt: number): void {
    if (this.pending && this.mounted()) this.begin(this.pending);
    const c = this.circuit;
    if (!c) return;
    if (!this.mounted()) {
      this.stop('Te has bajado. Carrera cancelada');
      return;
    }
    const seat = this.seat();
    if (this.countdown > 0) {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const now = Math.ceil(this.countdown);
      this.pillText.textContent = this.countdown > 0 ? `Preparados… ${now}` : '¡Ya!';
      if (now !== before) funSound(now > 0 ? 'ring' : 'star');
    } else {
      this.time += dt;
    }
    const target = this.points[this.next];
    if (this.countdown <= 0 && target && seat.distanceTo(target) < c.radius + 0.6) {
      this.next++;
      funSound('ring');
      this.highlight();
      if (this.next >= this.points.length) {
        this.finish(c);
        return;
      }
    }
    if (this.countdown <= 0) this.pillText.textContent = `⏱ ${this.time.toFixed(1)} s · Aro ${this.next + 1} de ${c.rings}`;
    // Flecha que señala el siguiente aro.
    const t = this.points[this.next];
    if (t) {
      const yaw = this.fun.ctx.player.yaw;
      const ang = Math.atan2(-(t.x - seat.x), -(t.z - seat.z)) - yaw;
      const up = t.y - seat.y;
      this.arrow.style.transform = `translateX(-50%) rotate(${-ang}rad)`;
      this.arrow.dataset.up = up > 3 ? 'up' : up < -3 ? 'down' : '';
    }
  }

  private finish(c: Circuit): void {
    const t = Math.round(this.time * 10) / 10;
    const medal = this.medal(t);
    const best = profile.race[c.id];
    const record = !best || t < best;
    if (record) profile.race[c.id] = t;
    const coins = medal === 'gold' ? 25 : medal === 'silver' ? 15 : 8;
    this.fun.ctx.inventory.add('coins', coins);
    saveProfile();
    this.stop();
    funSound('prize');
    funToast(MEDAL_EMOJI[medal], `¡Meta! ${t.toFixed(1)} s, medalla de ${MEDAL_NAME[medal]}${record ? ' y récord' : ''}. Ganas ${coins} 🪙`);
    this.fun.event(`race:${c.id}`);
    if (medal === 'gold') this.fun.event('raceGold');
  }

  private render(b: HTMLElement): void {
    const h = document.createElement('h2');
    h.textContent = '🐉 Carreras de dragón';
    const p = document.createElement('p');
    p.textContent = 'Monta en tu dragón y pasa por los aros dorados en orden. La flecha de arriba te dice dónde está el siguiente. Cuanto más rápido, mejor medalla.';
    b.append(h, p);
    const row = document.createElement('div');
    row.className = 'fun-row';
    for (const c of CIRCUITS) {
      const card = document.createElement('div');
      card.className = 'fun-card';
      const best = profile.race[c.id];
      card.innerHTML = `<div class="big">${c.emoji}</div><b>${c.name}</b><small>${c.rings} aros · ${best ? `récord ${best.toFixed(1)} s` : 'sin récord'}</small>`;
      const go = funButton('¡A volar!', 'fun-go', () => this.request(c));
      go.dataset.raceGo = c.id;
      card.appendChild(go);
      row.appendChild(card);
    }
    b.appendChild(row);
  }
}
