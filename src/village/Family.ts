import * as THREE from 'three';
import type { GameContext } from '../game/GameContext';
import { addContextButton } from '../ui/ContextActions';
import { moveNpcToward, SpeechBubble } from './NpcModel';
import { DavidModel } from './DavidModel';
import { JuncalModel } from './JuncalModel';
import { VILLAGE_ORIGIN_X, VILLAGE_ORIGIN_Z, VILLAGE_Y } from './Village';
import { itemEmoji } from '../economy/Items';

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
  'David: ¡Hola! Soy David. ¡Bienvenido a Apolis!',
  'David: Con ⛏ rompes bloques y con ▣ los pones.',
  'David: Ara la tierra con la azada y planta semillas 🌱',
  'David: Riega con la regadera 💧 y crecerán.',
  'David: ¡Y a dormir pronto, que te conozco!',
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

// Cosas que hacen los niños y a las que David y Juncal reaccionan.
export type FamilyEventKind =
  | 'fightWin' | 'fightLose' | 'dragon' | 'shop' | 'craft' | 'sell' | 'place'
  | 'fall' | 'night' | 'ore' | 'diamond' | 'chapter';

// Para módulos que no ven a la familia (tienda, mochila, caja de venta): avisan con un evento.
export function familyEvent(kind: FamilyEventKind): void {
  dispatchEvent(new CustomEvent<FamilyEventKind>('apolis-family', { detail: kind }));
}

export type Speaker = 'David' | 'Juncal';
interface Reaction {
  david: string[];
  juncal: string[];
  important?: boolean;
  // Juncal a veces da un regalito con su frase.
  gift?: { item: string; amount: number };
}

// David es un poco regañón y gracioso. Juncal es cariñosa: a veces regaña y a veces regala.
const REACTIONS: Record<Exclude<FamilyEventKind, 'place'> | 'build', Reaction> = {
  fightWin: {
    important: true,
    david: ['¡Toma ya! Eso lo has sacado de mí', '¡Campeón! Pero no te lo creas mucho', '¡Qué paliza! Yo a tu edad ni la mitad'],
    juncal: ['¡Mi valiente! Toma, para celebrarlo', '¡Bravo, cariño! Te has ganado un premio', '¡Qué orgullo! Toma un regalito'],
    gift: { item: 'coins', amount: 5 },
  },
  fightLose: {
    important: true,
    david: ['¡Bah! Era un calentamiento, ¿a que sí?', 'Perder también enseña. Y duele un poco', '¡La próxima le das tú, ya verás!'],
    juncal: ['¿Estás bien, cariño? Toma una manzana', 'No pasa nada, mi vida. Otra vez será', 'Ven aquí, que te doy un abrazo'],
    gift: { item: 'apple', amount: 1 },
  },
  dragon: {
    david: ['¡Ese dragón no tiene carné de volar!', '¡Cuidado, que no tengo seguro de dragones!', '¡Baja de ahí, que me mareo yo!'],
    juncal: ['¡Agárrate fuerte, cariño!', '¡Qué alto! Ponte el casco, por favor', '¡Saluda desde arriba, que te veo!'],
  },
  shop: {
    david: ['¿Otra compra? ¡Las monedas no crecen en los árboles!', 'Gasta con cabeza, que luego me pides a mí', '¡Buena compra! Bueno, eso espero'],
    juncal: ['¡Qué bien te queda, cariño!', 'Muy buena elección, mi vida', '¡Así me gusta, que ahorres un poco también!'],
  },
  craft: {
    david: ['¡Manitas! Esto lo has heredado de mí', '¡Hala! Fabricas mejor que yo', '¿Y eso funciona? ¡A probarlo!'],
    juncal: ['¡Qué bonito te ha quedado!', '¡Qué listo eres, cariño!', 'Lo pondría en la nevera si cupiera'],
  },
  sell: {
    david: ['¡Negocios! Mañana cobras', '¡Eso es, a vender como un mercader!', 'No vendas también mis zapatillas, ¿eh?'],
    juncal: ['¡Qué trabajador eres, cariño!', 'Mañana te llegan las monedas, ya verás', '¡Muy bien! Granjero del año'],
  },
  build: {
    david: ['¡Vaya obra! ¿Tienes permiso del ayuntamiento?', '¡Cuántos bloques! Me vas a tapar el sol', '¡Arquitecto! Pero ordena después'],
    juncal: ['¡Qué casa tan bonita! ¿Me invitas?', '¡Qué bien construyes, cariño!', 'Hazme una ventana para ver el mar'],
  },
  fall: {
    david: ['¡Uy! Eso ha sonado a chichón', '¡Por las escaleras, que para eso están!', '¡Que no eres un pájaro, hombre!'],
    juncal: ['¡Ay, mi niño! ¿Te has hecho daño?', '¡Con cuidado, que me asustas!', 'Ven que te doy un besito en la rodilla'],
  },
  night: {
    important: true,
    david: ['¡Es de noche! ¿Tú sabes la hora que es?', '¡A casa, que salen los bichos!', 'De noche, a la cama. ¡Sin rechistar!'],
    juncal: ['Cariño, ya es de noche. Vuelve pronto', '¡Que hace frío! Vuelve a casa, mi vida', 'Te espero con la cena, no tardes'],
  },
  ore: {
    david: ['¡Mira qué brillo! Eso vale un dineral', '¡Minero de primera! ¿Me das un poco?', '¡Guárdalo bien, que eso es valioso!'],
    juncal: ['¡Qué bonito! Me haría un collar', '¡Qué suerte tienes, cariño!', '¡Un tesoro! Véndelo en la caja'],
  },
  diamond: {
    important: true,
    david: ['¡UN DIAMANTE! Me desmayo', '¡Diamante! Ya puedo jubilarme', '¡Somos ricos! Bueno, eres rico tú'],
    juncal: ['¡Un diamante! Eres increíble, cariño', '¡Ay, qué brillo! Toma un premio', '¡Mi minero favorito!'],
    gift: { item: 'coins', amount: 5 },
  },
  chapter: {
    important: true,
    david: ['¡Capítulo superado! Esto hay que celebrarlo', '¡Lo has conseguido! Yo no lo habría hecho mejor', '¡Bravo! Mañana me enseñas cómo'],
    juncal: ['¡Qué orgullosa estoy! Toma, campeón', '¡Lo has logrado, mi vida! Toma un regalo', '¡Muy bien! Te mereces un premio'],
    gift: { item: 'bread', amount: 1 },
  },
};

// Gestiona a David y Juncal con sus rutinas, diálogos, guía y recompensas.
export class Family {
  private readonly davidModel: DavidModel;
  private readonly juncalModel: JuncalModel;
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

  // Reacciones a lo que hacen los niños, con calma: una normal cada 40 a 60 s como mucho.
  private chatterCooldown = 20;
  private importantGap = 0;
  private giftCooldown = 0;
  private placeStreak = 0;
  private placeTimer = 0;
  private wasMounted = false;
  private dragonSaid = false;
  private wasNight = false;
  private lastSpeaker: Speaker = 'Juncal';
  private readonly lastLines: string[] = [];
  private toast: HTMLDivElement | null = null;
  private toastTimer = 0;

  constructor(private readonly ctx: GameContext) {
    const ox = VILLAGE_ORIGIN_X;
    const oz = VILLAGE_ORIGIN_Z;

    this.davidHome = new THREE.Vector3(ox + 3.5, VILLAGE_Y, oz + 7.5);
    this.juncalHome = new THREE.Vector3(ox + 13.5, VILLAGE_Y, oz + 7.5);
    this.davidPos = this.davidHome.clone();
    this.juncalPos = this.juncalHome.clone();
    this.davidStrollTarget = this.davidHome.clone();
    this.juncalStrollTarget = this.juncalHome.clone();

    this.davidModel = new DavidModel();
    this.davidModel.group.position.copy(this.davidPos);
    this.ctx.scene.add(this.davidModel.group);

    this.juncalModel = new JuncalModel();
    this.juncalModel.group.position.copy(this.juncalPos);
    this.ctx.scene.add(this.juncalModel.group);

    this.guideArrow = this.createGuideArrow();
    this.guideArrow.visible = false;
    this.davidModel.group.add(this.guideArrow);

    this.davidBubble = new SpeechBubble(this.ctx.hud);
    this.juncalBubble = new SpeechBubble(this.ctx.hud);
    this.followButton = this.createFollowButton();

    this.wasNight = ctx.dayNight.isNight;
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

  // David o Juncal comentan lo que acaba de pasar. Lo normal espera su turno, lo importante casi nunca.
  onEvent(kind: FamilyEventKind): void {
    if (kind === 'place') {
      this.placeStreak += 1;
      this.placeTimer = 8;
      if (this.placeStreak < 20) return;
      this.placeStreak = 0;
    }
    if (this.pauseTips) return;
    const key = kind === 'place' ? 'build' : kind;
    const reaction = REACTIONS[key];
    if (reaction.important ? this.importantGap > 0 : this.chatterCooldown > 0) return;

    // Se turnan, pero a veces repite el mismo para que no sea previsible.
    const speaker: Speaker = Math.random() < 0.7 ? (this.lastSpeaker === 'David' ? 'Juncal' : 'David') : this.lastSpeaker;
    const pool = speaker === 'David' ? reaction.david : reaction.juncal;
    const fresh = pool.filter((line) => !this.lastLines.includes(line));
    let text = pickRandom(fresh.length > 0 ? fresh : pool);
    this.lastLines.push(text);
    if (this.lastLines.length > 8) this.lastLines.shift();

    if (speaker === 'Juncal' && reaction.gift && this.giftCooldown <= 0) {
      this.giftCooldown = 150;
      this.ctx.inventory.add(reaction.gift.item, reaction.gift.amount);
      text += ` (+${reaction.gift.amount} ${itemEmoji(reaction.gift.item)})`;
    }
    this.lastSpeaker = speaker;
    this.importantGap = 8;
    this.chatterCooldown = 40 + Math.random() * 20;
    this.speak(speaker, text);
  }

  // Dónde está cada uno (para regalos, consejos y amistad).
  positionOf(speaker: Speaker): THREE.Vector3 {
    return speaker === 'David' ? this.davidPos : this.juncalPos;
  }

  // Consejos y riñas de la guía (v0.8). Respeta los turnos: si acaban de hablar, espera (salvo si lo pides tú).
  // Devuelve true si lo ha dicho.
  advise(text: string, speaker?: Speaker, force = false): boolean {
    if (!force && (this.pauseTips || this.chatterCooldown > 0 || this.importantGap > 0)) return false;
    const who: Speaker = speaker ?? (this.lastSpeaker === 'David' ? 'Juncal' : 'David');
    this.lastSpeaker = who;
    this.importantGap = 6;
    this.chatterCooldown = Math.max(this.chatterCooldown, 30 + Math.random() * 15);
    this.speak(who, text);
    return true;
  }

  // Globo encima de su cabeza si está cerca y aviso abajo, como un mensaje del móvil.
  private speak(speaker: Speaker, text: string): void {
    const pos = speaker === 'David' ? this.davidPos : this.juncalPos;
    if (pos.distanceTo(this.ctx.player.pos) < 18) {
      (speaker === 'David' ? this.davidBubble : this.juncalBubble).show(text, 4.5);
    }
    (speaker === 'David' ? this.davidModel : this.juncalModel).talk(2.5);
    if (!this.toast) {
      this.toast = document.createElement('div');
      this.toast.className = 'family-toast';
      this.toast.setAttribute('role', 'status');
      Object.assign(this.toast.style, {
        position: 'absolute', left: '50%', bottom: '86px', transform: 'translateX(-50%)', zIndex: '14',
        maxWidth: 'min(60vw, 520px)', padding: '8px 16px', borderRadius: '16px', border: '3px solid #fff',
        color: '#fff', fontSize: '18px', fontWeight: '700', lineHeight: '1.25', textAlign: 'center',
        boxShadow: '0 4px 12px rgba(0,0,0,.35)', pointerEvents: 'none', display: 'none',
      });
      // Debajo de los botones de acción del centro para no taparlos.
      addContextButton(this.ctx.hud, this.toast);
      this.toast.style.order = '-1';
    }
    this.toast.dataset.speaker = speaker;
    this.toast.style.background = speaker === 'David' ? 'rgba(43,108,176,.95)' : 'rgba(214,48,49,.95)';
    this.toast.textContent = `${speaker === 'David' ? '👨 David' : '👩 Juncal'}: ${text}`;
    this.toast.style.display = 'block';
    this.toastTimer = 4.5;
  }

  // Detecta solo lo que la familia puede ver sin ayuda: montar el dragón y la noche fuera de casa.
  private watchEvents(dt: number): void {
    if (this.chatterCooldown > 0) this.chatterCooldown -= dt;
    if (this.importantGap > 0) this.importantGap -= dt;
    if (this.giftCooldown > 0) this.giftCooldown -= dt;
    if (this.placeTimer > 0 && (this.placeTimer -= dt) <= 0) this.placeStreak = 0;
    if (this.toast && this.toastTimer > 0 && (this.toastTimer -= dt) <= 0) this.toast.style.display = 'none';

    const mounted = !!this.ctx.mount?.active;
    if (mounted && !this.wasMounted) {
      // La primera vez cuenta como importante, luego espera su turno.
      if (!this.dragonSaid) this.chatterCooldown = 0;
      this.dragonSaid = true;
      this.onEvent('dragon');
    }
    this.wasMounted = mounted;

    const night = this.ctx.dayNight.isNight;
    if (night && !this.wasNight && !this.isPlayerIndoors()) {
      const home = this.davidHome.distanceTo(this.ctx.player.pos);
      if (home > 25) this.onEvent('night');
    }
    this.wasNight = night;
  }

  update(dt: number): void {
    this.watchEvents(dt);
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
      this.davidModel.talk(2.5);
      if (this.tutorialIndex === 0) this.davidModel.wave(2.5);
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
          this.davidModel.wave(2);
          this.davidModel.talk(2);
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
    this.davidModel.tick(dt);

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
    this.scoldCooldown = 45;
    this.chatterCooldown = Math.max(this.chatterCooldown, 25);
    this.davidScoldCount += 1;
    this.behaviorScore = Math.max(-10, this.behaviorScore - 2);
    this.davidBubble.show(text, 4.5);
    this.davidModel.scold(2.6);
    // Una sola bronca: en el globo si David se ve, si no en el aviso.
    this.ctx.camera.updateMatrixWorld();
    if (!this.davidBubble.isOnScreen(this.davidPos, this.ctx.camera)) this.ctx.say(`David: ${text}`);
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
    this.juncalModel.tick(dt);
  }

  private handleJuncalInteraction(): void {
    if (this.juncalCooldown > 0) return;
    const day = this.ctx.dayNight.day;

    if (this.behaviorScore <= -2) {
      this.juncalCooldown = 18;
      const scold = pickRandom(JUNCAL_LOUD_SCOLDS);
      this.juncalBubble.show(scold, 5, true);
      this.juncalModel.scold(2.6);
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
      this.juncalModel.talk(2.5);
      this.juncalModel.wave(2);
      this.ctx.say(`Juncal: ${gift.text}`);
      return;
    }

    if (!this.juncalBubble.active) {
      this.juncalCooldown = 12;
      this.juncalBubble.show('¡Hola, cariño! Riega y cosecha y te daré un regalo.', 4);
      this.juncalModel.talk(2.2);
      this.juncalModel.wave(2);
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

    addContextButton(this.ctx.hud, btn);
    return btn;
  }
}

function pickRandom<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}
