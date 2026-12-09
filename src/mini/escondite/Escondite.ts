import * as THREE from 'three';
import type { MiniApi } from '../Minis';
import type { Medal } from '../stats';
import { awardMedal, MEDAL_EMOJI } from '../stats';
import { PID } from '../common/invite';
import { MEDAL_NAME } from '../common/shell';
import { currentGame, setGame, takeInvite, type HideGame } from './link';

// Escondite con amigos en el mundo de verdad, alrededor de quien lo empieza. Uno cuenta con la pantalla
// tapada, los demás se esconden dentro del círculo de postes y luego el que busca toca «¡Te pillé!» cuando
// tiene a alguien cerca. Cada jugador busca una vez, hay tiempo límite y puntos.
// Red: canal 'escondite' de MiniApi.net. Quien empieza es el jefe de la partida: lleva fases, pillados y puntos.

const RADIUS = 16;
const CATCH = 4.5;
const POSTS = 24;
type Phase = 'lobby' | 'count' | 'seek' | 'roundEnd' | 'end';
interface Player { pid: string; name: string }

const CSS = `
.hs-panel { position: fixed; z-index: 34; top: calc(env(safe-area-inset-top) + 58px); left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 10px;
  padding: 6px 8px 6px 14px; border-radius: 16px; background: rgba(247,241,227,.95); color: #1d2733; font: 700 17px system-ui, sans-serif; pointer-events: auto;
  max-width: 70vw; box-shadow: 0 4px 14px rgba(0,0,0,.35); }
.hs-panel button, .hs-catch { min-width: 52px; min-height: 52px; padding: 4px 14px; border-radius: 14px; border: 2px solid #fff; background: #2e6b52; color: #fff; font: 800 17px system-ui, sans-serif; touch-action: manipulation; }
.hs-panel button.alt { background: #7f8c8d; }
.hs-catch { position: fixed; z-index: 34; left: 50%; transform: translateX(-50%); bottom: calc(env(safe-area-inset-bottom) + 18px); min-height: 60px; font-size: 22px; background: #e67e22; pointer-events: auto; }
.hs-cover { position: fixed; inset: 0; z-index: 45; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; background: #101820; color: #fff;
  font: 800 26px system-ui, sans-serif; text-align: center; touch-action: none; }
.hs-cover b { font-size: 90px; line-height: 1; }
.hs-cover[hidden], .hs-catch[hidden], .hs-panel button[hidden] { display: none; }
`;

export class HideAndSeek implements HideGame {
  running = true;
  private lead: string;
  private gid: string;
  private players: Player[] = [];
  private phase: Phase = 'lobby';
  private round = 0;
  private seeker = '';
  private deadline = 0;
  private caught = new Set<string>();
  private scores: Record<string, number> = {};
  private center = new THREE.Vector3();
  private pos = new Map<string, { x: number; y: number; z: number; t: number }>();
  private posts: THREE.InstancedMesh | null = null;
  private outside = 0;
  private sendTimer = 0;
  private cooldown = 0;
  private news = '';
  private newsT = 0;
  private finished = false;
  private readonly off: () => void;
  private readonly timer: number;
  private style: HTMLStyleElement | null = null;
  private readonly panel = document.createElement('div');
  private readonly text = document.createElement('span');
  private readonly mainBtn = document.createElement('button');
  private readonly exitBtn = document.createElement('button');
  private readonly catchBtn = document.createElement('button');
  private readonly cover = document.createElement('div');
  private readonly fast = location.search.includes('debug') && !!(window as unknown as { __apolisEsconditeFast?: boolean }).__apolisEsconditeFast;

  constructor(private readonly api: MiniApi, invite: { gid: string; lead: string; name: string } | null) {
    this.lead = invite?.lead ?? PID;
    this.gid = invite?.gid ?? `${PID}${Date.now().toString(36)}`;
    const style = document.createElement('style');
    style.textContent = CSS;
    this.panel.className = 'hs-panel';
    document.head.appendChild(style);
    this.style = style;
    this.panel.append(this.text, this.mainBtn, this.exitBtn);
    this.exitBtn.type = this.mainBtn.type = this.catchBtn.type = 'button';
    this.exitBtn.className = 'alt hs-exit';
    this.exitBtn.textContent = 'Salir';
    this.mainBtn.className = 'hs-main';
    this.mainBtn.hidden = true;
    this.catchBtn.className = 'hs-catch';
    this.catchBtn.textContent = '🫵 ¡Te pillé!';
    this.catchBtn.hidden = true;
    this.cover.className = 'hs-cover';
    this.cover.hidden = true;
    document.body.append(this.panel, this.catchBtn, this.cover);
    this.exitBtn.addEventListener('click', () => this.quit());
    this.mainBtn.addEventListener('click', () => { if (this.isLead && this.phase === 'lobby') this.start(); else if (this.phase === 'end') this.close(); });
    this.catchBtn.addEventListener('click', () => this.tryCatch());
    this.off = api.net.on('escondite', (_f, d) => this.receive(d));
    this.players = [{ pid: PID, name: api.net.myName() }];
    if (this.isLead) {
      this.send({ t: 'invite', lead: PID, name: api.net.myName() });
    } else {
      this.send({ t: 'join', pid: PID, name: api.net.myName() });
      this.players = [];
    }
    this.timer = window.setInterval(() => this.tick(), 200);
    this.render();
    if (location.search.includes('debug')) {
      (window as unknown as { __apolisEscondite: unknown }).__apolisEscondite = { state: () => this.state() };
    }
  }

  private get isLead(): boolean { return this.lead === PID; }
  private now(): number { return performance.now() / 1000; }
  private send(d: Record<string, unknown>): void { this.api.net.send('escondite', { ...d, gid: this.gid }); }
  private nameOf(pid: string): string { return pid === PID ? 'Tú' : this.players.find((p) => p.pid === pid)?.name ?? 'Alguien'; }
  private say(text: string): void { this.news = text; this.newsT = 3; }
  private dur(p: Phase): number {
    const f = this.fast;
    return p === 'count' ? (f ? 5 : 10) : p === 'seek' ? (f ? 45 : 60) : p === 'roundEnd' ? (f ? 2 : 4) : 0;
  }

  state(): Record<string, unknown> {
    return { phase: this.phase, round: this.round, seeker: this.seeker, me: PID, lead: this.lead, players: this.players.map((p) => p.pid), caught: [...this.caught], scores: { ...this.scores },
      left: Math.max(0, this.deadline - this.now()), center: { x: this.center.x, y: this.center.y, z: this.center.z }, finished: this.finished, running: this.running };
  }

  // Mensajes de red.
  private receive(d: Record<string, unknown>): void {
    if (d.gid !== this.gid || this.finished) return;
    if (this.isLead) {
      if (d.t === 'join' && typeof d.pid === 'string' && this.phase === 'lobby' && this.players.length < 4 && !this.players.some((p) => p.pid === d.pid)) {
        this.players.push({ pid: d.pid, name: String(d.name ?? 'Amigo').slice(0, 16) });
        this.send({ t: 'lobby', players: this.players });
        this.api.sound('bell');
      } else if (d.t === 'caught' && typeof d.pid === 'string') {
        this.applyCatch(d.pid, String(d.by ?? ''));
      } else if (d.t === 'leave' && typeof d.pid === 'string') {
        this.players = this.players.filter((p) => p.pid !== d.pid);
        if (this.phase === 'lobby') this.send({ t: 'lobby', players: this.players });
        else if (this.players.length < 2) this.toPhase('end');
        else if (d.pid === this.seeker) this.toPhase('roundEnd');
        else this.checkAllCaught();
      }
    }
    // Seguridad: lista de jugadores de la red solo con entradas válidas y nombres cortos.
    const cleanPlayers = (raw: unknown): Player[] => (Array.isArray(raw) ? raw : [])
      .filter((p): p is Player => !!p && typeof p === 'object' && typeof (p as Player).pid === 'string')
      .slice(0, 4)
      .map((p) => ({ ...p, pid: p.pid.slice(0, 40), name: String(p.name ?? 'Amigo').slice(0, 16) }));
    if (d.t === 'lobby' && Array.isArray(d.players)) {
      this.players = cleanPlayers(d.players);
      if (!this.isLead && !this.players.some((p) => p.pid === PID)) this.close('La partida está llena');
    } else if (d.t === 'start' && !this.isLead) {
      if (![d.x, d.y, d.z].every((n) => Number.isFinite(Number(n)))) return;
      this.players = cleanPlayers(d.players);
      if (!this.players.some((p) => p.pid === PID)) { this.close(); return; }
      this.center.set(Number(d.x), Number(d.y), Number(d.z));
      this.buildPosts();
    } else if (d.t === 'phase' && !this.isLead) {
      this.round = Number(d.round) || 0;
      this.seeker = String(d.seeker ?? '');
      const before = new Set(this.caught);
      this.caught = new Set(Array.isArray(d.caught) ? (d.caught as string[]) : []);
      this.scores = (d.scores && typeof d.scores === 'object' ? d.scores : {}) as Record<string, number>;
      for (const c of this.caught) if (!before.has(c)) this.say(c === PID ? '¡Te han pillado!' : `¡${this.nameOf(this.seeker)} ha pillado a ${this.nameOf(c)}!`);
      this.deadline = this.now() + (Number(d.dur) || 0);
      this.enter(d.phase as Phase);
    } else if (d.t === 'pos' && typeof d.pid === 'string') {
      // Solo jugadores de la partida y posiciones con números de verdad.
      if (!this.players.some((p) => p.pid === d.pid) || ![d.x, d.y, d.z].every((n) => Number.isFinite(Number(n)))) return;
      this.pos.set(d.pid, { x: Number(d.x), y: Number(d.y), z: Number(d.z), t: this.now() });
    }
  }

  // Jefe: empieza con los que se han unido.
  private start(): void {
    if (this.players.length < 2) return;
    const p = this.api.ctx.player.pos;
    this.center.set(Math.floor(p.x) + 0.5, Math.floor(p.y), Math.floor(p.z) + 0.5);
    for (const pl of this.players) this.scores[pl.pid] = 0;
    this.send({ t: 'start', players: this.players, x: this.center.x, y: this.center.y, z: this.center.z });
    this.buildPosts();
    this.round = 0;
    this.toPhase('count');
  }

  // Jefe: cambia de fase y lo cuenta a todos.
  private toPhase(phase: Phase): void {
    if (phase === 'count') {
      this.seeker = this.players[this.round % this.players.length].pid;
      this.caught.clear();
    }
    if (phase === 'roundEnd' && this.phase === 'seek') {
      // Los que no han pillado suman puntos por esconderse bien.
      for (const pl of this.players) if (pl.pid !== this.seeker && !this.caught.has(pl.pid)) this.scores[pl.pid] = (this.scores[pl.pid] ?? 0) + 2;
    }
    this.deadline = this.now() + this.dur(phase);
    this.broadcast(phase);
    this.enter(phase);
  }

  private broadcast(phase: Phase): void {
    this.send({ t: 'phase', phase, round: this.round, seeker: this.seeker, caught: [...this.caught], scores: this.scores, dur: Math.max(0, this.deadline - this.now()) });
  }

  private applyCatch(pid: string, by: string): void {
    if (this.phase !== 'seek' || pid === this.seeker || this.caught.has(pid) || !this.players.some((p) => p.pid === pid)) return;
    if (by && by !== this.seeker) return;
    this.caught.add(pid);
    if (by) this.scores[by] = (this.scores[by] ?? 0) + 1;
    this.say(pid === PID ? '¡Te han pillado!' : by ? `¡${this.nameOf(by)} ha pillado a ${this.nameOf(pid)}!` : `${this.nameOf(pid)} salió de la zona`);
    this.broadcast('seek');
    this.checkAllCaught();
  }

  private checkAllCaught(): void {
    if (this.phase === 'seek' && this.players.every((p) => p.pid === this.seeker || this.caught.has(p.pid))) this.toPhase('roundEnd');
  }

  // Todos: muestra la fase.
  private enter(phase: Phase): void {
    const prev = this.phase;
    this.phase = phase;
    this.outside = 0;
    if (phase === 'count' && prev !== 'count') {
      this.api.sound('bell');
      if (this.seeker !== PID) this.say('¡Escóndete dentro de los postes!');
    }
    if (phase === 'seek' && prev !== 'seek') {
      this.api.sound('bell');
      this.say(this.seeker === PID ? '¡A buscar!' : '¡Que viene!');
    }
    if (phase === 'end' && !this.finished) this.finish();
    this.render();
  }

  private tryCatch(): void {
    if (this.phase !== 'seek' || this.seeker !== PID || this.cooldown > 0) return;
    const me = this.api.ctx.player.pos;
    let best: string | null = null, bestD = CATCH;
    for (const pl of this.players) {
      if (pl.pid === PID || this.caught.has(pl.pid)) continue;
      const p = this.pos.get(pl.pid);
      if (!p || Math.abs(p.y - me.y) > 3) continue;
      const d = Math.hypot(p.x - me.x, p.z - me.z);
      if (d <= bestD) { bestD = d; best = pl.pid; }
    }
    if (!best) {
      this.cooldown = 2;
      this.say('No hay nadie cerca. ¡Sigue buscando!');
      this.api.sound('hurt');
      this.render();
      return;
    }
    this.api.sound('coin');
    if (this.isLead) this.applyCatch(best, PID);
    else {
      this.caught.add(best);
      this.say(`¡Has pillado a ${this.nameOf(best)}!`);
      this.send({ t: 'caught', pid: best, by: PID });
    }
    this.render();
  }

  // Cada 200 ms: tiempos, posición propia y salir de la zona.
  private tick(): void {
    if (this.finished) return;
    const t = this.now();
    this.cooldown = Math.max(0, this.cooldown - 0.2);
    this.newsT = Math.max(0, this.newsT - 0.2);
    const me = this.api.ctx.player.pos;
    const hiding = (this.phase === 'count' || this.phase === 'seek') && this.seeker !== PID && !this.caught.has(PID);
    if (hiding) {
      this.sendTimer -= 0.2;
      if (this.sendTimer <= 0) {
        this.sendTimer = 0.4;
        this.send({ t: 'pos', pid: PID, x: me.x, y: me.y, z: me.z });
      }
      const out = Math.hypot(me.x - this.center.x, me.z - this.center.z) > RADIUS;
      this.outside = out ? this.outside + 0.2 : 0;
      if (this.phase === 'seek' && this.outside > 6) {
        this.outside = 0;
        if (this.isLead) this.applyCatch(PID, '');
        else { this.caught.add(PID); this.send({ t: 'caught', pid: PID, by: '' }); this.say('Saliste de la zona: cuenta como pillado'); }
      }
    }
    if (this.isLead && this.phase !== 'lobby' && this.phase !== 'end' && t >= this.deadline) {
      if (this.phase === 'count') this.toPhase('seek');
      else if (this.phase === 'seek') this.toPhase('roundEnd');
      else if (this.phase === 'roundEnd') {
        this.round++;
        this.toPhase(this.round >= this.players.length ? 'end' : 'count');
      }
    }
    this.render();
  }

  frame(dt: number, enabled: boolean): void {
    if (this.posts) {
      const mat = this.posts.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.65 + Math.sin(performance.now() / 300) * 0.2;
    }
    this.catchBtn.disabled = !enabled || this.cooldown > 0;
    void dt;
  }

  private render(): void {
    const left = Math.max(0, Math.ceil(this.deadline - this.now()));
    const seeking = this.seeker === PID;
    const news = this.newsT > 0 ? `${this.news} · ` : '';
    let text = '';
    this.mainBtn.hidden = true;
    if (this.phase === 'lobby') {
      const names = this.players.filter((p) => p.pid !== PID).map((p) => p.name).join(', ');
      if (this.isLead) {
        text = names ? `🙈 Escondite con: ${names}` : '🙈 Esperando a tus amigos…';
        this.mainBtn.hidden = false;
        this.mainBtn.textContent = '¡Empezar!';
        this.mainBtn.disabled = this.players.length < 2;
      } else text = this.players.length ? `🙈 Esperando a que empiece ${this.nameOf(this.lead)}…` : '🙈 Entrando…';
    } else if (this.phase === 'count') {
      text = seeking ? 'Cuentas tú' : `${news}Cuenta ${this.nameOf(this.seeker)}: ¡escóndete! ${left} s`;
    } else if (this.phase === 'seek') {
      const hidden = this.players.filter((p) => p.pid !== this.seeker && !this.caught.has(p.pid)).length;
      if (seeking) text = `${news}🔎 Busca: quedan ${hidden} · ${left} s`;
      else if (this.caught.has(PID)) text = `${news}Te pillaron. Mira cómo busca · ${left} s`;
      else text = `${news}${this.outside > 0 ? '⚠️ ¡Vuelve dentro de los postes! ' : ''}Te busca ${this.nameOf(this.seeker)} · ${left} s`;
    } else if (this.phase === 'roundEnd') {
      text = `Fin de la ronda ${this.round + 1}. ${this.scoreLine()}`;
    } else {
      text = this.endText;
      this.mainBtn.hidden = false;
      this.mainBtn.textContent = 'Vale';
      this.mainBtn.disabled = false;
    }
    this.text.textContent = text;
    this.catchBtn.hidden = !(this.phase === 'seek' && seeking);
    const cover = this.phase === 'count' && seeking;
    this.cover.hidden = !cover;
    if (cover) this.cover.innerHTML = `<span>🙈 Tapa los ojos y cuenta</span><b>${left}</b><span>¡No mires! Tus amigos se esconden</span>`;
  }

  private scoreLine(): string {
    return [...this.players].sort((a, b) => (this.scores[b.pid] ?? 0) - (this.scores[a.pid] ?? 0)).map((p) => `${this.nameOf(p.pid)} ${this.scores[p.pid] ?? 0}`).join(' · ');
  }

  private endText = '';
  // Premio según el puesto: el primero oro, el segundo plata y los demás bronce.
  private finish(): void {
    this.finished = true;
    this.removePosts();
    this.catchBtn.hidden = true;
    this.cover.hidden = true;
    const order = [...this.players].sort((a, b) => (this.scores[b.pid] ?? 0) - (this.scores[a.pid] ?? 0));
    const mine = this.scores[PID] ?? 0;
    const rank = order.filter((p) => (this.scores[p.pid] ?? 0) > mine).length;
    const medal: Medal = rank === 0 ? 'gold' : rank === 1 ? 'silver' : 'bronze';
    if (this.players.length >= 2 && this.round > 0) {
      awardMedal(this.api.stats, 'escondite', medal);
      const coins = 5 + mine * 3;
      this.api.coins(coins);
      this.api.saveStats();
      this.api.sound('levelup');
      if (medal === 'gold' && this.api.unlock('cape_rainbow')) this.api.say('Premio nuevo: 🌈 Capa arcoíris');
      this.endText = `${MEDAL_EMOJI[medal]} Medalla de ${MEDAL_NAME[medal]}, +${coins} monedas. ${this.scoreLine()}`;
    } else this.endText = 'Se acabó el escondite';
    this.render();
  }

  private quit(): void {
    if (!this.finished) {
      this.send({ t: 'leave', pid: PID });
      if (this.isLead) {
        if (this.phase === 'lobby') this.send({ t: 'cancel' });
        else { this.players = this.players.filter((p) => p.pid !== PID); this.toPhase('end'); }
      }
    }
    this.close();
  }

  close(msg?: string): void {
    if (!this.running) return;
    this.running = false;
    this.finished = true;
    clearInterval(this.timer);
    this.off();
    this.removePosts();
    this.panel.remove();
    this.style?.remove();
    this.catchBtn.remove();
    this.cover.remove();
    if (msg) this.api.say(msg);
    if (currentGame() === this) setGame(null);
  }

  // Postes amarillos que marcan la zona. Se ponen una vez sobre el suelo y no se tocan cada frame.
  private buildPosts(): void {
    this.removePosts();
    const geo = new THREE.CylinderGeometry(0.15, 0.15, 3, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.8 });
    const mesh = new THREE.InstancedMesh(geo, mat, POSTS);
    const world = this.api.ctx.world;
    const m = new THREE.Matrix4();
    for (let i = 0; i < POSTS; i++) {
      const a = (i / POSTS) * Math.PI * 2;
      const x = this.center.x + Math.cos(a) * RADIUS, z = this.center.z + Math.sin(a) * RADIUS;
      let y = this.center.y;
      for (let yy = Math.floor(this.center.y) + 8; yy > this.center.y - 12; yy--) {
        if (world.get(Math.floor(x), yy, Math.floor(z)) !== 0 && world.get(Math.floor(x), yy + 1, Math.floor(z)) === 0) { y = yy + 1; break; }
      }
      m.makeTranslation(x, y + 1.5, z);
      mesh.setMatrixAt(i, m);
    }
    mesh.frustumCulled = false;
    this.api.ctx.scene.add(mesh);
    this.posts = mesh;
  }

  private removePosts(): void {
    if (!this.posts) return;
    this.api.ctx.scene.remove(this.posts);
    this.posts.geometry.dispose();
    (this.posts.material as THREE.Material).dispose();
    this.posts = null;
  }
}

// Se abre desde el libro (empieza una partida nueva) o desde la invitación (arg 'join').
// Devuelve enseguida: el juego sigue en el mundo con el HUD y el joystick.
export async function play(api: MiniApi, arg?: string): Promise<void> {
  const invite = arg === 'join' ? takeInvite() : null;
  if (!api.net.active) { api.say('El escondite es con amigos conectados'); return; }
  const old = currentGame();
  if (old?.running) {
    if (!invite) { api.say('Ya estás jugando al escondite'); return; }
    (old as HideAndSeek).close();
  }
  setGame(new HideAndSeek(api, invite));
}
