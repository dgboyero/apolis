import type { Fun } from './Fun';
import { profile, saveProfile, petLevel } from './FunState';
import { funSound, funToast } from './ui';
import { EXTRA_STICKERS } from '../bosses/rewards';

// Álbum de pegatinas y logros: cada cosa que haces en el juego puede darte una pegatina.
// Se guarda en el perfil de diversión (apolis.fun), que también va a la nube.
interface Sticker {
  id: string;
  emoji: string;
  name: string;
  how: string; // pista para conseguirla
  event: string; // evento que cuenta (o prefijo terminado en ':')
  need?: number; // veces (1 si no se dice)
  check?: () => boolean; // condición extra en vez de contar
  group: string;
}

const STICKERS: Sticker[] = [
  { id: 'pet_first', emoji: '🐾', name: 'Mi mascota', how: 'Elige una mascota', event: 'petChosen', group: 'Mascota' },
  { id: 'pet_pat', emoji: '🤚', name: 'Muchos mimos', how: 'Acaricia a tu mascota 10 veces', event: 'petPat', need: 10, group: 'Mascota' },
  { id: 'pet_feed', emoji: '🍎', name: 'Bien comido', how: 'Dale de comer 5 veces', event: 'petFeed', need: 5, group: 'Mascota' },
  { id: 'pet_nose', emoji: '👃', name: 'Buen olfato', how: 'Tu mascota encuentra 5 cosas', event: 'petFind', need: 5, group: 'Mascota' },
  { id: 'pet_lv5', emoji: '🦴', name: 'Mascota lista', how: 'Sube a tu mascota a nivel 5', event: 'petLevel', check: () => maxPetLevel() >= 5, group: 'Mascota' },
  { id: 'pet_lv10', emoji: '🎓', name: 'Mascota genio', how: 'Sube a tu mascota a nivel 10', event: 'petLevel', check: () => maxPetLevel() >= 10, group: 'Mascota' },
  { id: 'star_1', emoji: '⭐', name: 'Primera estrella', how: 'Encuentra una estrella', event: 'star', check: () => (profile.counters.stars ?? 0) >= 1, group: 'Estrellas' },
  { id: 'star_10', emoji: '🌟', name: 'Cazaestrellas', how: 'Encuentra 10 estrellas', event: 'star', check: () => (profile.counters.stars ?? 0) >= 10, group: 'Estrellas' },
  { id: 'star_25', emoji: '💫', name: 'Medio cielo', how: 'Encuentra 25 estrellas', event: 'star', check: () => (profile.counters.stars ?? 0) >= 25, group: 'Estrellas' },
  { id: 'star_50', emoji: '🌠', name: 'Todas las estrellas', how: 'Encuentra 50 estrellas', event: 'star', check: () => (profile.counters.stars ?? 0) >= 50, group: 'Estrellas' },
  { id: 'race_1', emoji: '🐉', name: 'Primera carrera', how: 'Termina una carrera de dragón', event: 'race:', group: 'Carreras' },
  { id: 'race_all', emoji: '🏁', name: 'Tres circuitos', how: 'Termina los tres circuitos', event: 'race:', check: () => Object.keys(profile.race).length >= 3, group: 'Carreras' },
  { id: 'race_gold', emoji: '🥇', name: 'Medalla de oro', how: 'Gana el oro en una carrera', event: 'raceGold', group: 'Carreras' },
  { id: 'look_1', emoji: '🎩', name: 'Muy elegante', how: 'Cámbiate de ropa', event: 'look', group: 'Ropa y casa' },
  { id: 'buy_1', emoji: '🛍️', name: 'Estreno', how: 'Compra ropa o un mueble', event: 'buyFun', group: 'Ropa y casa' },
  { id: 'furn_1', emoji: '🛋️', name: 'Mi primer mueble', how: 'Pon un mueble', event: 'furniture', group: 'Ropa y casa' },
  { id: 'furn_10', emoji: '🏠', name: 'Casa bonita', how: 'Pon 10 muebles', event: 'furniture', need: 10, group: 'Ropa y casa' },
  { id: 'harvest', emoji: '🌾', name: 'Primera cosecha', how: 'Recoge una cosecha', event: 'harvest', group: 'Granja y mundo' },
  { id: 'harvest_25', emoji: '🧺', name: 'Gran granjero', how: 'Recoge 25 cosechas', event: 'harvest', need: 25, group: 'Granja y mundo' },
  { id: 'fish', emoji: '🐟', name: 'Pescador', how: 'Pesca un pez', event: 'fish', group: 'Granja y mundo' },
  { id: 'ore', emoji: '🪨', name: 'Minero', how: 'Saca 10 minerales', event: 'ore', need: 10, group: 'Granja y mundo' },
  { id: 'diamond', emoji: '💎', name: 'Diamante', how: 'Encuentra un diamante', event: 'diamond', group: 'Granja y mundo' },
  { id: 'build', emoji: '🧱', name: 'Constructor', how: 'Pon 100 bloques', event: 'place', need: 100, group: 'Granja y mundo' },
  { id: 'craft', emoji: '🔨', name: 'Fabricante', how: 'Fabrica algo en la mochila', event: 'craft', group: 'Granja y mundo' },
  { id: 'shop', emoji: '🪙', name: 'De compras', how: 'Compra en una tienda', event: 'shop', group: 'Granja y mundo' },
  { id: 'sell', emoji: '📦', name: 'Vendedor', how: 'Vende en la caja de venta', event: 'sell', group: 'Granja y mundo' },
  { id: 'dragon', emoji: '🐲', name: 'Jinete', how: 'Monta en tu dragón', event: 'dragon', group: 'Aventura' },
  { id: 'monster', emoji: '👾', name: 'Valiente', how: 'Vence a un monstruo', event: 'monster', group: 'Aventura' },
  { id: 'monster_25', emoji: '🛡️', name: 'Héroe', how: 'Vence a 25 monstruos', event: 'monster', need: 25, group: 'Aventura' },
  { id: 'fight', emoji: '🥊', name: 'Campeón', how: 'Gana una lucha', event: 'fight:win', group: 'Aventura' },
  { id: 'chapter', emoji: '📖', name: 'Aventurero', how: 'Juega un capítulo del libro', event: 'chapter', group: 'Aventura' },
  { id: 'fest_spring', emoji: '🌸', name: 'Feria de las flores', how: 'Juega en la fiesta de primavera', event: 'fest:spring', group: 'Fiestas' },
  { id: 'fest_summer', emoji: '🌊', name: 'Fiesta del mar', how: 'Juega en la fiesta de verano', event: 'fest:summer', group: 'Fiestas' },
  { id: 'fest_autumn', emoji: '🎃', name: 'Feria de la cosecha', how: 'Juega en la fiesta de otoño', event: 'fest:autumn', group: 'Fiestas' },
  { id: 'fest_winter', emoji: '🎄', name: 'Fiesta de las luces', how: 'Juega en la fiesta de invierno', event: 'fest:winter', group: 'Fiestas' },
  { id: 'fest_gold', emoji: '🏅', name: 'Oro de feria', how: 'Gana un oro en una fiesta', event: 'festGold', group: 'Fiestas' },
  { id: 'fest_team', emoji: '🤝', name: 'Fiesta con amigos', how: 'Juega una fiesta con otro jugador', event: 'festTeam', group: 'Fiestas' },
  { id: 'exp_visit', emoji: '🌲', name: 'Expedicionario', how: 'Entra en la Expedición por su portal', event: 'expVisit', group: 'Expedición' },
  { id: 'exp_photos', emoji: '📷', name: 'Fotógrafo de la bahía', how: 'Fotografía a los 6 animales de la Expedición', event: 'expPhotos', group: 'Expedición' },
  { id: 'exp_treasures', emoji: '🧭', name: 'Explorador de la bahía', how: 'Encuentra los 5 tesoros de la Expedición', event: 'expTreasures', group: 'Expedición' },
  ...EXTRA_STICKERS,
];

function maxPetLevel(): number {
  return Math.max(...Object.values(profile.petXp).map((xp) => petLevel(xp).level));
}

export class Album {
  constructor(private readonly fun: Fun) {
    fun.addTab({ id: 'album', icon: '📒', label: 'Álbum', render: (b) => this.render(b) });
    fun.listeners.add((name) => this.onEvent(name));
  }

  get count(): number {
    return STICKERS.filter((s) => profile.stickers[s.id]).length;
  }

  // Pegatinas conseguidas, de la más antigua a la más nueva (panel del museo).
  owned(): Array<{ id: string; emoji: string; name: string }> {
    return STICKERS.filter((s) => profile.stickers[s.id])
      .sort((a, b) => (profile.stickers[a.id] ?? 0) - (profile.stickers[b.id] ?? 0))
      .map(({ id, emoji, name }) => ({ id, emoji, name }));
  }

  private onEvent(name: string): void {
    let changed = false;
    const matching = STICKERS.filter((s) => (s.event.endsWith(':') ? name.startsWith(s.event) : name === s.event || name.startsWith(`${s.event}:`)));
    if (!matching.length) return;
    // Un contador por evento (sin el detalle tras los dos puntos).
    const key = `ev_${matching[0].event.replace(/:$/, '')}`;
    profile.counters[key] = (profile.counters[key] ?? 0) + 1;
    for (const s of matching) {
      if (profile.stickers[s.id]) continue;
      const done = s.check ? s.check() : profile.counters[key] >= (s.need ?? 1);
      if (!done) continue;
      profile.stickers[s.id] = Date.now();
      changed = true;
      funSound('prize');
      funToast(s.emoji, `¡Pegatina nueva! ${s.name}`);
    }
    saveProfile();
    if (changed) this.fun.render();
  }

  private render(b: HTMLElement): void {
    const h = document.createElement('h2');
    h.textContent = `📒 Mi álbum: ${this.count} de ${STICKERS.length} pegatinas`;
    const p = document.createElement('p');
    p.textContent = 'Las pegatinas grises aún no las tienes. Debajo pone qué hay que hacer para conseguirlas.';
    b.append(h, p);
    let group = '';
    let row: HTMLDivElement | null = null;
    for (const s of STICKERS) {
      if (s.group !== group) {
        group = s.group;
        const t = document.createElement('h3');
        t.className = 'fun-sub';
        t.textContent = group;
        row = document.createElement('div');
        row.className = 'fun-row';
        b.append(t, row);
      }
      const have = !!profile.stickers[s.id];
      const card = document.createElement('div');
      card.className = `fun-card mini sticker${have ? ' sel' : ' off'}`;
      card.dataset.sticker = s.id;
      const big = document.createElement('div');
      big.className = 'big';
      big.textContent = s.emoji;
      const name = document.createElement('b');
      name.textContent = s.name;
      const how = document.createElement('small');
      const key = `ev_${s.event.replace(/:$/, '')}`;
      const progress = !have && s.need && s.need > 1 ? ` (${Math.min(s.need, profile.counters[key] ?? 0)}/${s.need})` : '';
      how.textContent = s.how + progress;
      card.append(big, name, how);
      row!.appendChild(card);
    }
  }
}
