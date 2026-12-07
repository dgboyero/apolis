import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { moveNpcToward, NpcModel, SpeechBubble } from './NpcModel';
import { VILLAGE_ORIGIN_X, VILLAGE_ORIGIN_Z, VILLAGE_Y } from './Village';

export interface FamilyState {
  tutorialDone: boolean;
  behaviorScore: number;
  davidScoldCount: number;
  lastGiftDay: number;
  lastSeekDay: number;
  wateredToday: boolean;
  visitedPlaces: string[];
}

const TUTORIAL_LINES = [
  'David: ¡Hola! Camina y mira alrededor para explorar Apolis.',
  'David: Usa romper para recoger bloques y poner para construir.',
  'David: Usa la azada para arar la tierra y plantar semillas.',
  'David: Riega tus plantas con la regadera para que crezcan.',
  'David: ¡Y acuérdate de dormir antes de que se haga tarde!',
];

const DAVID_BREAK_SCOLDS = [
  '¡Eso no se rompe así!',
  '¡Oye, deja algún bloque entero!',
  '¡Para un poco, que vas a desmontar el mundo!',
];

const DAVID_NIGHT_SCOLDS = [
  '¡A dormir, que es tarde!',
  '¡Es de noche, vuelve a casa ya!',
];

const DAVID_WATER_SCOLDS = [
  '¡Las plantas tienen sed, riégalas!',
  '¡No te olvides de la regadera!',
];

const JUNCAL_GIFTS: Array<{ item: string; amount: number; text: string }> = [
  { item: 'coins', amount: 12, text: '¡Qué bien te portas! Toma 12 monedas.' },
  { item: 'bread', amount: 2, text: '¡Eres un cielo! Te preparé pan calentito.' },
  { item: 'apple', amount: 3, text: '¡Muy bien hecho! Toma unas manzanas ricas.' },
  { item: 'armor_helmet', amount: 1, text: '¡Estoy muy orgullosa! Toma este casco.' },
];

const JUNCAL_LOUD_SCOLDS = [
  '¡ESTO NO PUEDE SER, A PORTARSE BIEN YA!',
  '¡HAS HECHO MUCHAS TRASTADAS, HOY NO HAY REGALO!',
  '¡A VER SI ESCUCHAS A TU PADRE, SIN REGALO!',
];

const GUIDE_TARGETS = ['secret', 'shop_armor', 'shop_tools', 'shop_food'];

// Gestiona a David y Juncal con sus rutinas, diálogos, guía y recompensas.
export class Family {
  private readonly davidModel: NpcModel;
  private readonly juncalModel: NpcModel;
  private readonly davidBubble: SpeechBubble;
  private readonly juncalBubble: SpeechBubble;
  private readonly guideArrow: THREE.Group;
  private readonly followButton: HTMLButtonElement;

  private readonly davidPos: THREE.Vector3;
  private readonly juncalPos: THREE.Vector3;
  private readonly davidHome: THREE.Vector3;
  private readonly juncalHome: THREE.Vector3;

  private davidPhase = 0;
  private juncalPhase = 0;
  private davidStrollTarget: THREE.Vector3;
  private juncalStrollTarget: THREE.Vector3;
  private davidStrollTimer = 2;
  private juncalStrollTimer = 3;

  private tutorialDone = false;
  // Mientras está el tutorial guiado de inicio, David espera para no pisarlo.
  pauseTips = false;
  private tutorialIndex = 0;
  private tutorialTimer = 1.5;

  private behaviorScore = 3;
  private davidScoldCount = 0;
  private brokenStreak = 0;
  private brokenStreakTimer = 0;
  private scoldCooldown = 0;
  private wateredToday = false;

  private lastGiftDay = 0;
  private lastSeekDay = 1;
  private juncalCooldown = 0;
  private cameraShakeTimer = 0;

  private seekingPlayer = false;
  private seekTimer = 0;
  private guidingKey: string | null = null;
  private guideWaitCooldown = 0;
  private readonly visitedPlaces = new Set<string>();

  constructor(private readonly ctx: GameContext) {
    const ox = VILLAGE_ORIGIN_X;
    const oz = VILLAGE_ORIGIN_Z;

    this.davidHome = new THREE.Vector3(ox + 3.5, VILLAGE_Y, oz + 7.5);
    this.juncalHome = new THREE.Vector3(ox + 13.5, VILLAGE_Y, oz + 7.5);
    this.davidPos = this.davidHome.clone();
    this.juncalPos = this.juncalHome.clone();
    this.davidStrollTarget = this.davidHome.clone();
    this.juncalStrollTarget = this.juncalHome.clone();

    this.davidModel = new NpcModel({
      name: 'David',
      shirtColor: 0x2b6cb0,
      pantsColor: 0x4a3b2c,
      hairColor: 0x3b281c,
      glasses: true,
    });
    this.davidModel.group.position.copy(this.davidPos);
    this.ctx.scene.add(this.davidModel.group);

    this.juncalModel = new NpcModel({
      name: 'Juncal',
      shirtColor: 0xd63031,
      pantsColor: 0xd63031,
      hairColor: 0x5c3a21,
      longHair: true,
      dress: true,
    });
    this.juncalModel.group.position.copy(this.juncalPos);
    this.ctx.scene.add(this.juncalModel.group);

    this.guideArrow = this.createGuideArrow();
    this.guideArrow.visible = false;
    this.davidModel.group.add(this.guideArrow);

    this.davidBubble = new SpeechBubble(this.ctx.hud);
    this.juncalBubble = new SpeechBubble(this.ctx.hud);
    this.followButton = this.createFollowButton();

    this.ctx.dayNight.onNewDay((day) => {
      this.onNewDay(day);
    });
  }

  onBlockBroken(): void {
    this.brokenStreak += 1;
    this.brokenStreakTimer = 6;
    if (this.brokenStreak >= 8) {
      this.brokenStreak = 0;
      this.triggerDavidScold(pickRandom(DAVID_BREAK_SCOLDS));
    }
  }

  onHarvest(): void {
    this.behaviorScore = Math.min(20, this.behaviorScore + 2);
  }

  onWater(): void {
    this.wateredToday = true;
    this.behaviorScore = Math.min(20, this.behaviorScore + 1);
  }

  onSleep(hour: number): void {
    if (hour < 22) {
      this.behaviorScore = Math.min(20, this.behaviorScore + 3);
    } else if (hour >= 23) {
      this.behaviorScore = Math.max(-10, this.behaviorScore - 1);
    }
  }

  update(dt: number): void {
    if (this.scoldCooldown > 0) this.scoldCooldown = Math.max(0, this.scoldCooldown - dt);
    if (this.juncalCooldown > 0) this.juncalCooldown = Math.max(0, this.juncalCooldown - dt);
    if (this.guideWaitCooldown > 0) this.guideWaitCooldown = Math.max(0, this.guideWaitCooldown - dt);

    if (this.brokenStreakTimer > 0) {
      this.brokenStreakTimer -= dt;
      if (this.brokenStreakTimer <= 0) this.brokenStreak = 0;
    }

    this.trackVisitedPlaces();
    this.updateTutorial(dt);
    this.updateDavid(dt);
    this.updateJuncal(dt);
    this.updateCameraShake(dt);

    this.ctx.camera.updateMatrixWorld();
    this.davidBubble.update(dt, this.davidPos, this.ctx.camera);
    this.juncalBubble.update(dt, this.juncalPos, this.ctx.camera);
  }

  serialize(): FamilyState {
    return {
      tutorialDone: this.tutorialDone,
      behaviorScore: this.behaviorScore,
      davidScoldCount: this.davidScoldCount,
      lastGiftDay: this.lastGiftDay,
      lastSeekDay: this.lastSeekDay,
      wateredToday: this.wateredToday,
      visitedPlaces: Array.from(this.visitedPlaces),
    };
  }

  deserialize(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const data = raw as Partial<FamilyState>;
    if (typeof data.tutorialDone === 'boolean') this.tutorialDone = data.tutorialDone;
    if (typeof data.behaviorScore === 'number' && Number.isFinite(data.behaviorScore)) {
      this.behaviorScore = Math.max(-10, Math.min(20, Math.floor(data.behaviorScore)));
    }
    if (typeof data.davidScoldCount === 'number' && Number.isFinite(data.davidScoldCount)) {
      this.davidScoldCount = Math.max(0, Math.floor(data.davidScoldCount));
    }
    if (typeof data.lastGiftDay === 'number' && Number.isFinite(data.lastGiftDay)) {
      this.lastGiftDay = Math.max(0, Math.floor(data.lastGiftDay));
    }
    if (typeof data.lastSeekDay === 'number' && Number.isFinite(data.lastSeekDay)) {
      this.lastSeekDay = Math.max(1, Math.floor(data.lastSeekDay));
    }
    if (typeof data.wateredToday === 'boolean') this.wateredToday = data.wateredToday;
    if (Array.isArray(data.visitedPlaces)) {
      this.visitedPlaces.clear();
      for (const item of data.visitedPlaces) {
        if (typeof item === 'string' && item.length > 0) this.visitedPlaces.add(item);
      }
    }
  }

  private onNewDay(day: number): void {
    if (!this.wateredToday && day > 1) {
      this.triggerDavidScold(pickRandom(DAVID_WATER_SCOLDS));
    }
    this.wateredToday = false;
    if (day > this.lastSeekDay && !this.guidingKey) {
      this.lastSeekDay = day;
      this.seekingPlayer = true;
      this.seekTimer = 28;
    }
  }

  private updateTutorial(dt: number): void {
    if (this.tutorialDone || this.pauseTips) return;
    this.tutorialTimer -= dt;
    if (this.tutorialTimer > 0) return;

    if (this.tutorialIndex < TUTORIAL_LINES.length) {
      const line = TUTORIAL_LINES[this.tutorialIndex];
      this.ctx.say(line);
      this.davidBubble.show(line.replace('David: ', ''), 5);
      this.tutorialIndex += 1;
      this.tutorialTimer = 5.5;
    } else {
      this.tutorialDone = true;
    }
  }

  private updateDavid(dt: number): void {
    const playerPos = this.ctx.player.pos;
    const distToPlayer = this.davidPos.distanceTo(playerPos);

    // Botón para pedirle a David que haga de guía cuando está cerca.
    if (!this.guidingKey && distToPlayer < 3.4) {
      this.followButton.style.display = 'block';
    } else {
      this.followButton.style.display = 'none';
    }

    // Regaña en broma si es de noche y el jugador está fuera de casa.
    if (this.ctx.dayNight.isNight && !this.isPlayerIndoors() && this.scoldCooldown <= 0) {
      if (distToPlayer < 12 || this.seekingPlayer) {
        this.triggerDavidScold(pickRandom(DAVID_NIGHT_SCOLDS));
      }
    }

    let moving = false;

    if (this.guidingKey) {
      moving = this.updateDavidGuide(dt);
    } else if (this.seekingPlayer) {
      this.seekTimer -= dt;
      if (distToPlayer > 2.8 && this.seekTimer > 0) {
        const res = moveNpcToward(this.ctx.world, this.davidPos, playerPos.x, playerPos.z, 3.2, dt);
        moving = res.moving;
        this.davidModel.group.rotation.y = res.yaw;
      } else {
        this.seekingPlayer = false;
        if (this.ctx.dayNight.isNight && !this.isPlayerIndoors()) {
          this.triggerDavidScold(pickRandom(DAVID_NIGHT_SCOLDS));
        } else if (!this.wateredToday && this.ctx.dayNight.hour >= 13) {
          this.triggerDavidScold(pickRandom(DAVID_WATER_SCOLDS));
        } else {
          this.davidBubble.show('¡Hola! Si quieres te enseño un sitio.', 4.5);
        }
      }
    } else {
      this.davidStrollTimer -= dt;
      if (this.davidStrollTimer <= 0) {
        this.davidStrollTimer = 4 + Math.random() * 4;
        this.davidStrollTarget.set(
          VILLAGE_ORIGIN_X + 2 + Math.random() * 13,
          VILLAGE_Y,
          VILLAGE_ORIGIN_Z + 6 + Math.random() * 6,
        );
      }
      if (distToPlayer < 3.2) {
        this.davidModel.group.rotation.y = Math.atan2(
          playerPos.x - this.davidPos.x,
          playerPos.z - this.davidPos.z,
        );
      } else {
        const res = moveNpcToward(
          this.ctx.world,
          this.davidPos,
          this.davidStrollTarget.x,
          this.davidStrollTarget.z,
          1.9,
          dt,
        );
        moving = res.moving;
        if (moving) this.davidModel.group.rotation.y = res.yaw;
      }
    }

    this.davidModel.group.position.copy(this.davidPos);
    if (moving) this.davidPhase += dt * 7;
    this.davidModel.animateWalk(this.davidPhase, moving);

    if (this.guideArrow.visible) {
      this.guideArrow.position.y = 3.15 + Math.sin(performance.now() * 0.005) * 0.25;
      this.guideArrow.rotation.y += dt * 2.2;
    }
  }

  private updateDavidGuide(dt: number): boolean {
    if (!this.guidingKey) return false;
    const target = this.ctx.places.get(this.guidingKey);
    if (!target) {
      this.stopGuiding();
      return false;
    }

    const playerPos = this.ctx.player.pos;
    const distToPlayer = this.davidPos.distanceTo(playerPos);
    const goalX = this.guidingKey === 'secret' ? target.x - 5 : target.x;
    const goalZ = target.z;
    const distToGoal = Math.hypot(this.davidPos.x - goalX, this.davidPos.z - goalZ);
    const arrivalRadius = this.guidingKey === 'secret' ? 3.5 : 3.0;

    if (distToGoal <= arrivalRadius && distToPlayer <= 6.5) {
      this.visitedPlaces.add(this.guidingKey);
      const reward = 5 + Math.floor(Math.random() * 6);
      this.ctx.inventory.add('coins', reward);
      const extra =
        this.guidingKey === 'secret'
          ? `¡Mira detrás de las hojas! Toma ${reward} monedas.`
          : `¡Ya llegamos! Toma ${reward} monedas.`;
      this.davidBubble.show(extra, 5);
      this.ctx.say(`David te da ${reward} monedas.`);
      this.stopGuiding();
      return false;
    }

    // Si el jugador se queda lejos, David se detiene y le espera.
    if (distToPlayer > 9.5) {
      this.davidModel.group.rotation.y = Math.atan2(
        playerPos.x - this.davidPos.x,
        playerPos.z - this.davidPos.z,
      );
      if (this.guideWaitCooldown <= 0) {
        this.guideWaitCooldown = 5;
        this.davidBubble.show('¡Ven por aquí, te espero!', 3.5);
      }
      return false;
    }

    const res = moveNpcToward(this.ctx.world, this.davidPos, goalX, goalZ, 3.3, dt);
    if (res.moving) this.davidModel.group.rotation.y = res.yaw;
    return res.moving;
  }

  private startGuiding(): void {
    const unvisited = GUIDE_TARGETS.filter(
      (key) => this.ctx.places.has(key) && !this.visitedPlaces.has(key),
    );
    const pool = unvisited.length > 0 ? unvisited : GUIDE_TARGETS.filter((k) => this.ctx.places.has(k));
    if (pool.length === 0) return;

    this.guidingKey = pool[0];
    this.seekingPlayer = false;
    this.guideArrow.visible = true;
    this.followButton.style.display = 'none';
    const label = this.guidingKey === 'secret' ? 'el sitio secreto' : 'una tienda';
    this.davidBubble.show(`¡Sígueme, vamos a ${label}!`, 4.5);
  }

  private stopGuiding(): void {
    this.guidingKey = null;
    this.guideArrow.visible = false;
  }

  private triggerDavidScold(text: string): void {
    if (this.scoldCooldown > 0) return;
    this.scoldCooldown = 14;
    this.davidScoldCount += 1;
    this.behaviorScore = Math.max(-10, this.behaviorScore - 2);
    this.davidBubble.show(text, 4.5);
    this.ctx.say(`David: ${text}`);
  }

  private updateJuncal(dt: number): void {
    const playerPos = this.ctx.player.pos;
    const distToPlayer = this.juncalPos.distanceTo(playerPos);
    let moving = false;

    if (distToPlayer < 3.0) {
      this.juncalModel.group.rotation.y = Math.atan2(
        playerPos.x - this.juncalPos.x,
        playerPos.z - this.juncalPos.z,
      );
      this.handleJuncalInteraction();
    } else {
      this.juncalStrollTimer -= dt;
      if (this.juncalStrollTimer <= 0) {
        this.juncalStrollTimer = 4.5 + Math.random() * 4;
        this.juncalStrollTarget.set(
          this.juncalHome.x + (Math.random() - 0.5) * 5,
          VILLAGE_Y,
          this.juncalHome.z + (Math.random() - 0.5) * 4,
        );
      }
      const res = moveNpcToward(
        this.ctx.world,
        this.juncalPos,
        this.juncalStrollTarget.x,
        this.juncalStrollTarget.z,
        1.6,
        dt,
      );
      moving = res.moving;
      if (moving) this.juncalModel.group.rotation.y = res.yaw;
    }

    this.juncalModel.group.position.copy(this.juncalPos);
    if (moving) this.juncalPhase += dt * 6;
    this.juncalModel.animateWalk(this.juncalPhase, moving);
  }

  private handleJuncalInteraction(): void {
    if (this.juncalCooldown > 0) return;
    const day = this.ctx.dayNight.day;

    if (this.behaviorScore <= -2) {
      this.juncalCooldown = 18;
      const scold = pickRandom(JUNCAL_LOUD_SCOLDS);
      this.juncalBubble.show(scold, 5, true);
      this.ctx.say(`Juncal: ${scold}`);
      this.cameraShakeTimer = 0.75;
      return;
    }

    if (this.behaviorScore >= 3 && day > this.lastGiftDay) {
      this.lastGiftDay = day;
      this.juncalCooldown = 16;
      const gift = pickRandom(JUNCAL_GIFTS);
      this.ctx.inventory.add(gift.item, gift.amount);
      this.juncalBubble.show(gift.text, 5);
      this.ctx.say(`Juncal: ${gift.text}`);
      return;
    }

    if (!this.juncalBubble.active) {
      this.juncalCooldown = 12;
      this.juncalBubble.show('¡Hola cariño! Riega y cosecha para portarte genial.', 4);
    }
  }

  private updateCameraShake(dt: number): void {
    if (this.cameraShakeTimer <= 0) return;
    this.cameraShakeTimer = Math.max(0, this.cameraShakeTimer - dt);
    const power = 0.14 * (this.cameraShakeTimer / 0.75);
    this.ctx.camera.position.x += (Math.random() - 0.5) * power * 2;
    this.ctx.camera.position.y += (Math.random() - 0.5) * power * 2;
  }

  private isPlayerIndoors(): boolean {
    const px = Math.floor(this.ctx.player.pos.x);
    const py = Math.floor(this.ctx.player.pos.y) + 2;
    const pz = Math.floor(this.ctx.player.pos.z);
    for (let dy = 0; dy < 5; dy++) {
      if (this.ctx.world.isSolid(px, py + dy, pz)) return true;
    }
    return false;
  }

  private trackVisitedPlaces(): void {
    const playerPos = this.ctx.player.pos;
    for (const key of GUIDE_TARGETS) {
      if (this.visitedPlaces.has(key)) continue;
      const place = this.ctx.places.get(key);
      if (place && playerPos.distanceTo(place) < 3.5) {
        this.visitedPlaces.add(key);
      }
    }
  }

  private createGuideArrow(): THREE.Group {
    const arrow = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd54f });

    const head = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.75, 4), mat);
    head.rotation.x = Math.PI;
    head.position.y = 0;
    arrow.add(head);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.65, 0.24), mat);
    shaft.position.y = 0.62;
    arrow.add(shaft);

    return arrow;
  }

  private createFollowButton(): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Sígueme';
    btn.style.position = 'absolute';
    btn.style.left = '50%';
    btn.style.bottom = '158px';
    btn.style.transform = 'translateX(-50%)';
    btn.style.minWidth = '150px';
    btn.style.minHeight = '56px';
    btn.style.padding = '12px 24px';
    btn.style.borderRadius = '16px';
    btn.style.border = '3px solid #ffffff';
    btn.style.background = '#2b6cb0';
    btn.style.color = '#ffffff';
    btn.style.fontSize = '20px';
    btn.style.fontWeight = '700';
    btn.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.35)';
    btn.style.pointerEvents = 'auto';
    btn.style.display = 'none';
    btn.style.zIndex = '15';

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.startGuiding();
    });

    this.ctx.hud.appendChild(btn);
    return btn;
  }
}

function pickRandom<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}
