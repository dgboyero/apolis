// Capitulo de rol por turnos 2D en pixel art para Apolis

import { debugHook } from '../game/debugHook';

export type RpgHeroId = 'hugo' | 'iker';

export interface RpgOptions {
  chapter: 1 | 2;
  heroName: string;
  heroes: Array<RpgHeroId>;
}

export interface RpgResult {
  result: 'win' | 'lose' | 'quit';
  coins: number;
  items: string[];
}

type TileType =
  | 0  // hierba
  | 1  // camino
  | 2  // arbol
  | 3  // agua
  | 4  // puente
  | 5  // pared casa
  | 6  // tejado
  | 7  // hierba alta con encuentros
  | 8  // suelo cueva
  | 9  // muro cueva
  | 10 // suelo hielo
  | 11 // muro hielo
  | 12 // flores
  | 13 // puerta
  | 14 // arbol nevado
  | 15; // baldosa de jefe

type SpeakerId = 'david' | 'juncal' | 'hugo' | 'iker' | 'narrator';
type EnemyKind = 'mushroom' | 'bat' | 'golem';
type GamePhase = 'explore' | 'dialog' | 'battle' | 'ending';
type BattleMenu = 'main' | 'magic' | 'item';
type Dir = 'up' | 'down' | 'left' | 'right';

interface SpellDef {
  id: string;
  name: string;
  mpCost: number;
  kind: 'damage' | 'heal';
  power: number;
  color: string;
  desc: string;
}

interface HeroState {
  id: RpgHeroId;
  name: string;
  role: string;
  level: number;
  xp: number;
  nextXp: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atk: number;
  def: number;
  defending: boolean;
  spells: SpellDef[];
  lunge: number;
  hitFlash: number;
}

interface EnemyTemplate {
  kind: EnemyKind;
  name: string;
  maxHp: number;
  atk: number;
  def: number;
  xpReward: number;
  coinReward: number;
  isBoss: boolean;
}

interface EnemyState extends EnemyTemplate {
  hp: number;
  lunge: number;
  hitFlash: number;
}

interface DialogLine {
  speaker: SpeakerId;
  name: string;
  text: string;
}

interface NpcEntity {
  id: 'david' | 'juncal';
  name: string;
  x: number;
  y: number;
  chat: string;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface GridPos {
  x: number;
  y: number;
}

const MAP_W = 30;
const MAP_H = 20;
const TILE_SIZE = 28;
const STEP_DURATION = 0.17;

const WALKABLE_TILES = new Set<TileType>([0, 1, 4, 7, 8, 10, 12, 13, 15]);

const HUGO_SPELLS: SpellDef[] = [
  {
    id: 'quick_slash',
    name: 'Tajo Veloz',
    mpCost: 4,
    kind: 'damage',
    power: 16,
    color: '#ffe066',
    desc: 'Golpe fuerte con espada'
  },
  {
    id: 'sun_guard',
    name: 'Aliento Solar',
    mpCost: 5,
    kind: 'heal',
    power: 24,
    color: '#7bf1a8',
    desc: 'Cura vida al grupo'
  },
  {
    id: 'thunder_blade',
    name: 'Filo Rayo',
    mpCost: 8,
    kind: 'damage',
    power: 26,
    color: '#72efdd',
    desc: 'Descarga electrica'
  }
];

const IKER_SPELLS: SpellDef[] = [
  {
    id: 'fire_spark',
    name: 'Chispa Fuego',
    mpCost: 4,
    kind: 'damage',
    power: 18,
    color: '#ff7b54',
    desc: 'Bola de fuego brillante'
  },
  {
    id: 'heal_light',
    name: 'Luz Curativa',
    mpCost: 5,
    kind: 'heal',
    power: 30,
    color: '#80ed99',
    desc: 'Recupera mucha vida'
  },
  {
    id: 'star_ray',
    name: 'Rayo Estelar',
    mpCost: 8,
    kind: 'damage',
    power: 28,
    color: '#c77dff',
    desc: 'Lluvia de estrellas'
  }
];

function createHero(id: RpgHeroId): HeroState {
  if (id === 'hugo') {
    return {
      id: 'hugo',
      name: 'Hugo',
      role: 'Espadachín',
      level: 1,
      xp: 0,
      nextXp: 30,
      hp: 64,
      maxHp: 64,
      mp: 22,
      maxMp: 22,
      atk: 14,
      def: 6,
      defending: false,
      spells: HUGO_SPELLS,
      lunge: 0,
      hitFlash: 0
    };
  }
  return {
    id: 'iker',
    name: 'Iker',
    role: 'Mago',
    level: 1,
    xp: 0,
    nextXp: 30,
    hp: 52,
    maxHp: 52,
    mp: 34,
    maxMp: 34,
    atk: 11,
    def: 4,
    defending: false,
    spells: IKER_SPELLS,
    lunge: 0,
    hitFlash: 0
  };
}

function buildMap(chapter: 1 | 2): TileType[][] {
  const isIce = chapter === 2;
  const grid: TileType[][] = [];

  for (let y = 0; y < MAP_H; y++) {
    const row: TileType[] = [];
    for (let x = 0; x < MAP_W; x++) {
      let tile: TileType = isIce && x >= 12 ? 10 : 0;

      // Bordes del mapa cerrados con arboles o muros
      if (y === 0 || y === MAP_H - 1 || x === 0 || x === MAP_W - 1) {
        if (x >= 20) {
          tile = isIce ? 11 : 9;
        } else {
          tile = isIce ? 14 : 2;
        }
      } else if (x >= 20) {
        // Zona este: cueva en capitulo 1 o castillo de hielo en capitulo 2
        tile = isIce ? 10 : 8;
        if (y === 1 || y === MAP_H - 2 || x === 20 || x === MAP_W - 2) {
          tile = isIce ? 11 : 9;
        }
      } else if (x === 14) {
        // Rio que separa el bosque
        tile = 3;
      }

      row.push(tile);
    }
    grid.push(row);
  }

  const set = (x: number, y: number, t: TileType): void => {
    if (y >= 0 && y < MAP_H && x >= 0 && x < MAP_W) {
      const row = grid[y];
      if (row) {
        row[x] = t;
      }
    }
  };

  // Casas del pueblo pequeno (zona oeste)
  for (let x = 2; x <= 4; x++) {
    set(x, 4, 6);
    set(x, 5, 5);
  }
  set(3, 5, 13);

  for (let x = 6; x <= 8; x++) {
    set(x, 4, 6);
    set(x, 5, 5);
  }
  set(7, 5, 13);

  for (let x = 2; x <= 4; x++) {
    set(x, 14, 6);
    set(x, 15, 5);
  }
  set(3, 15, 13);

  // Flores decorativas en el pueblo
  const flowers: GridPos[] = [
    { x: 2, y: 7 }, { x: 5, y: 6 }, { x: 8, y: 12 }, { x: 6, y: 14 },
    { x: 2, y: 12 }, { x: 9, y: 6 }, { x: 9, y: 14 }
  ];
  for (const f of flowers) {
    set(f.x, f.y, 12);
  }

  // Camino principal desde el pueblo hasta la cueva o castillo
  for (let x = 2; x <= 25; x++) {
    set(x, 10, x >= 20 ? (isIce ? 10 : 8) : 1);
    if (x >= 3 && x <= 19) {
      set(x, 9, 1);
    }
  }
  // Caminos hacia las casas
  for (let y = 6; y <= 9; y++) {
    set(3, y, 1);
    set(7, y, 1);
  }
  for (let y = 11; y <= 13; y++) {
    set(3, y, 1);
  }

  // Puente sobre el rio
  set(14, 9, 4);
  set(14, 10, 4);
  set(14, 11, 4);

  // Arboles del bosque
  const treeTile: TileType = isIce ? 14 : 2;
  const trees: GridPos[] = [
    { x: 10, y: 2 }, { x: 11, y: 3 }, { x: 12, y: 2 }, { x: 13, y: 4 },
    { x: 10, y: 6 }, { x: 11, y: 7 }, { x: 12, y: 6 },
    { x: 10, y: 13 }, { x: 11, y: 15 }, { x: 12, y: 14 }, { x: 13, y: 16 },
    { x: 15, y: 3 }, { x: 16, y: 2 }, { x: 17, y: 4 }, { x: 18, y: 3 },
    { x: 16, y: 6 }, { x: 18, y: 7 },
    { x: 16, y: 13 }, { x: 17, y: 15 }, { x: 18, y: 14 }, { x: 15, y: 16 }
  ];
  for (const tr of trees) {
    set(tr.x, tr.y, treeTile);
  }

  // Parches de hierba alta con encuentros en el bosque
  const grassZones: Array<[number, number, number, number]> = [
    [10, 4, 12, 5],
    [11, 11, 13, 13],
    [15, 5, 17, 8],
    [15, 11, 18, 12]
  ];
  for (const [x0, y0, x1, y1] of grassZones) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const cur = grid[y]?.[x];
        if (cur === 0 || cur === 10) {
          set(x, y, 7);
        }
      }
    }
  }

  // Entrada abierta a la cueva o castillo
  const floorTile: TileType = isIce ? 10 : 8;
  const wallTile: TileType = isIce ? 11 : 9;
  set(20, 9, floorTile);
  set(20, 10, floorTile);
  set(20, 11, floorTile);

  // Columnas interiores de la cueva o castillo
  const pillars: GridPos[] = [
    { x: 23, y: 5 }, { x: 23, y: 14 },
    { x: 26, y: 5 }, { x: 26, y: 14 }
  ];
  for (const p of pillars) {
    set(p.x, p.y, wallTile);
  }

  // Zona destacada del jefe
  for (let y = 8; y <= 12; y++) {
    for (let x = 25; x <= 27; x++) {
      set(x, y, 15);
    }
  }

  return grid;
}

function getStoryScenes(chapter: 1 | 2, heroName: string): DialogLine[][] {
  const cleanName = heroName.trim() || 'Aventurero';
  if (chapter === 1) {
    return [
      // Escena 0: inicio en la aldea
      [
        {
          speaker: 'david',
          name: 'David',
          text: `¡${cleanName}! Menos mal que llegáis. Alguien dejó el portón abierto y perdimos la llave dorada de la aldea.`
        },
        {
          speaker: 'david',
          name: 'David',
          text: 'No miréis hacia otro lado, seguro que se la llevó una seta saltarina hacia la cueva del este.'
        },
        {
          speaker: 'hugo',
          name: 'Hugo',
          text: '¡Tranquilo papá! Iremos a recuperarla enseguida.'
        }
      ],
      // Escena 1: Juncal entrega pociones
      [
        {
          speaker: 'juncal',
          name: 'Juncal',
          text: 'Antes de entrar al bosque, tomad dos pociones caseras de frutos rojos. ¡Os curarán mucha vida!'
        },
        {
          speaker: 'iker',
          name: 'Iker',
          text: '¡Gracias mamá! Con magia y pociones nadie podrá pararnos.'
        }
      ],
      // Escena 2: entrada del bosque
      [
        {
          speaker: 'david',
          name: 'David',
          text: 'Uf, qué rápido camináis. Atentos a la hierba alta: las setas saltarinas y los murciélagos son muy traviesos.'
        },
        {
          speaker: 'david',
          name: 'David',
          text: 'Si os hacen pupa, usad una poción o curación a tiempo. Y ataos bien los cordones.'
        }
      ],
      // Escena 3: tras cruzar el puente
      [
        {
          speaker: 'juncal',
          name: 'Juncal',
          text: '¡Os alcancé junto al puente! Os he traído zumo fresquito y una poción mágica extra.'
        },
        {
          speaker: 'juncal',
          name: 'Juncal',
          text: 'Ya tenéis la vida y la magia a tope. La entrada de la cueva está justo al este.'
        }
      ],
      // Escena 4: dentro de la cueva
      [
        {
          speaker: 'david',
          name: 'David',
          text: '¡Mirad al fondo! Un Golem de Hielo guardián tiene nuestra llave dorada brillando junto a él.'
        },
        {
          speaker: 'david',
          name: 'David',
          text: 'Usad vuestros mejores hechizos y recordad defender si necesitáis recuperar magia. ¡A por él!'
        }
      ],
      // Escena 5: victoria final del capitulo 1
      [
        {
          speaker: 'david',
          name: 'David',
          text: `¡Bravo ${cleanName}! El golem solo quería un amigo para jugar y nos ha devuelto la llave dorada.`
        },
        {
          speaker: 'juncal',
          name: 'Juncal',
          text: '¡Qué orgullosos estamos! Guardad estas monedas y este Bastón Mágico como premio.'
        }
      ]
    ];
  }

  return [
    // Escena 0: inicio capitulo 2
    [
      {
        speaker: 'david',
        name: 'David',
        text: `¡Brrr! ${cleanName}, el viento del Castillo de Hielo ha congelado hasta la fuente de la aldea.`
      },
      {
        speaker: 'david',
        name: 'David',
        text: 'Me he puesto tres calcetines y sigo temblando. Hay que cruzar el bosque nevado hacia el este.'
      },
      {
        speaker: 'iker',
        name: 'Iker',
        text: '¡Mi Chispa de Fuego derretirá cualquier problema!'
      }
    ],
    // Escena 1: Juncal en la aldea
    [
      {
        speaker: 'juncal',
        name: 'Juncal',
        text: 'Llevad estas dos pociones calentitas y abrigaos bien. ¡Hacéis un equipo fantástico!'
      },
      {
        speaker: 'hugo',
        name: 'Hugo',
        text: '¡Gracias mamá! Volveremos con la Corona de Hielo.'
      }
    ],
    // Escena 2: bosque helado
    [
      {
        speaker: 'david',
        name: 'David',
        text: '¡Uy, casi resbalo! La culpa es de estas botas. Cuidado con los murciélagos polares y las setas heladas.'
      },
      {
        speaker: 'david',
        name: 'David',
        text: 'Subid de nivel ganando combates en el bosque para llegar súper fuertes al castillo.'
      }
    ],
    // Escena 3: puente helado
    [
      {
        speaker: 'juncal',
        name: 'Juncal',
        text: '¡Parada técnica en el puente! Os preparo chocolate caliente para recuperar toda la vida y magia.'
      },
      {
        speaker: 'juncal',
        name: 'Juncal',
        text: 'Tomad también una poción mágica extra. El Castillo de Hielo está justo delante.'
      }
    ],
    // Escena 4: salon del castillo
    [
      {
        speaker: 'david',
        name: 'David',
        text: '¡Ahí está el gran Golem de Hielo Jefe! Lleva la Corona de Hielo que enfría toda la comarca.'
      },
      {
        speaker: 'david',
        name: 'David',
        text: 'No os asustéis por su tamaño: curad cuando haga falta y atacad con magia. ¡Vosotros podéis!'
      }
    ],
    // Escena 5: victoria final del capitulo 2
    [
      {
        speaker: 'david',
        name: 'David',
        text: `¡Lo conseguisteis, ${cleanName}! El Golem de Hielo ha bajado el frío y vuelve a brillar el sol.`
        },
      {
        speaker: 'juncal',
        name: 'Juncal',
        text: '¡Sois los mejores héroes de Apolis! Aquí tenéis vuestras monedas y la Corona de Hielo.'
      }
    ]
  ];
}

function getEnemyTemplate(kind: EnemyKind, chapter: 1 | 2, isBoss: boolean): EnemyTemplate {
  const boost = chapter === 2 ? 1.25 : 1;
  if (isBoss) {
    return {
      kind: 'golem',
      name: chapter === 1 ? 'Golem Guardián' : 'Golem de Hielo Jefe',
      maxHp: Math.round(92 * boost),
      atk: Math.round(13 * boost),
      def: 4,
      xpReward: 60,
      coinReward: chapter === 1 ? 45 : 65,
      isBoss: true
    };
  }
  if (kind === 'mushroom') {
    return {
      kind: 'mushroom',
      name: chapter === 1 ? 'Seta Saltarina' : 'Seta Helada',
      maxHp: Math.round(34 * boost),
      atk: Math.round(8 * boost),
      def: 2,
      xpReward: 18,
      coinReward: 12,
      isBoss: false
    };
  }
  return {
    kind: 'bat',
    name: chapter === 1 ? 'Murciélago Risueño' : 'Murciélago Polar',
    maxHp: Math.round(38 * boost),
    atk: Math.round(9 * boost),
    def: 2,
    xpReward: 22,
    coinReward: 15,
    isBoss: false
  };
}

function findPath(
  grid: TileType[][],
  startX: number,
  startY: number,
  goalX: number,
  goalY: number
): GridPos[] {
  if (startX === goalX && startY === goalY) return [];
  const isWalkable = (x: number, y: number): boolean => {
    const t = grid[y]?.[x];
    return t !== undefined && WALKABLE_TILES.has(t);
  };

  let targetX = goalX;
  let targetY = goalY;
  if (!isWalkable(targetX, targetY)) {
    // Si toco una casilla bloqueada, busca una casilla vecina libre
    const neighbors: GridPos[] = [
      { x: targetX - 1, y: targetY },
      { x: targetX + 1, y: targetY },
      { x: targetX, y: targetY - 1 },
      { x: targetX, y: targetY + 1 }
    ];
    const valid = neighbors.find((n) => isWalkable(n.x, n.y));
    if (!valid) return [];
    targetX = valid.x;
    targetY = valid.y;
  }

  const key = (x: number, y: number): number => y * MAP_W + x;
  const visited = new Set<number>([key(startX, startY)]);
  const parent = new Map<number, GridPos>();
  const queue: GridPos[] = [{ x: startX, y: startY }];
  const dirs: GridPos[] = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 }
  ];

  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur) break;
    if (cur.x === targetX && cur.y === targetY) {
      const path: GridPos[] = [];
      let trace: GridPos | undefined = cur;
      while (trace && !(trace.x === startX && trace.y === startY)) {
        path.push(trace);
        trace = parent.get(key(trace.x, trace.y));
      }
      path.reverse();
      return path;
    }

    for (const d of dirs) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      const k = key(nx, ny);
      if (nx >= 0 && nx < MAP_W && ny >= 0 && ny < MAP_H && !visited.has(k) && isWalkable(nx, ny)) {
        visited.add(k);
        parent.set(k, cur);
        queue.push({ x: nx, y: ny });
      }
    }
  }

  return [];
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  tile: TileType,
  px: number,
  py: number,
  time: number,
  chapter: 1 | 2
): void {
  const s = TILE_SIZE;
  const isIce = chapter === 2;

  switch (tile) {
    case 0: // hierba
      ctx.fillStyle = isIce ? '#9ad1d4' : '#58b368';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = isIce ? '#b8e3e6' : '#6cc678';
      ctx.fillRect(px + 4, py + 6, 4, 4);
      ctx.fillRect(px + 18, py + 16, 4, 4);
      break;
    case 1: // camino
      ctx.fillStyle = isIce ? '#d9e6eb' : '#d6b47e';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = isIce ? '#c3d7df' : '#c49f66';
      ctx.fillRect(px + 5, py + 5, 5, 3);
      ctx.fillRect(px + 16, py + 18, 6, 3);
      break;
    case 2: // arbol verde
      ctx.fillStyle = '#4ea35c';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#7f4f24';
      ctx.fillRect(px + 10, py + 16, 8, 10);
      ctx.fillStyle = '#2d6a4f';
      ctx.fillRect(px + 3, py + 3, 22, 15);
      ctx.fillStyle = '#40916c';
      ctx.fillRect(px + 6, py + 5, 16, 8);
      break;
    case 14: // arbol nevado
      ctx.fillStyle = '#8cc0c7';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#6c584c';
      ctx.fillRect(px + 10, py + 16, 8, 10);
      ctx.fillStyle = '#3a6b7e';
      ctx.fillRect(px + 3, py + 4, 22, 14);
      ctx.fillStyle = '#edf6f9';
      ctx.fillRect(px + 4, py + 3, 20, 7);
      break;
    case 3: // agua animada
      ctx.fillStyle = isIce ? '#4895ef' : '#2a9df4';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#90e0ef';
      const wave = Math.floor(time * 3) % 2 === 0 ? 4 : 10;
      ctx.fillRect(px + wave, py + 7, 10, 3);
      ctx.fillRect(px + (14 - wave), py + 18, 10, 3);
      break;
    case 4: // puente madera
      ctx.fillStyle = '#2a9df4';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#9c6644';
      ctx.fillRect(px, py + 2, s, s - 4);
      ctx.fillStyle = '#7f5539';
      ctx.fillRect(px + 6, py + 2, 2, s - 4);
      ctx.fillRect(px + 14, py + 2, 2, s - 4);
      ctx.fillRect(px + 22, py + 2, 2, s - 4);
      break;
    case 5: // pared casa
      ctx.fillStyle = '#f4e4c1';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#b08968';
      ctx.fillRect(px, py + s - 4, s, 4);
      ctx.fillStyle = '#74c0fc';
      ctx.fillRect(px + 8, py + 7, 12, 10);
      ctx.fillStyle = '#5c3d2e';
      ctx.fillRect(px + 13, py + 7, 2, 10);
      break;
    case 6: // tejado
      ctx.fillStyle = isIce ? '#4361ee' : '#d64545';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = isIce ? '#edf6f9' : '#e66767';
      ctx.fillRect(px, py + 3, s, 6);
      ctx.fillStyle = isIce ? '#3a0ca3' : '#9e2a2b';
      ctx.fillRect(px, py + s - 4, s, 4);
      break;
    case 7: // hierba alta
      ctx.fillStyle = isIce ? '#7dbbc3' : '#3d9950';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = isIce ? '#caf0f8' : '#2b7a3d';
      ctx.fillRect(px + 4, py + 6, 4, 10);
      ctx.fillRect(px + 12, py + 10, 4, 12);
      ctx.fillRect(px + 20, py + 6, 4, 10);
      break;
    case 8: // suelo cueva
      ctx.fillStyle = '#5c5470';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#484159';
      ctx.fillRect(px + 5, py + 12, 6, 4);
      ctx.fillRect(px + 17, py + 5, 5, 4);
      break;
    case 9: // muro cueva
      ctx.fillStyle = '#352f44';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#262133';
      ctx.fillRect(px + 2, py + 16, s - 4, 8);
      ctx.fillStyle = '#6c6382';
      ctx.fillRect(px + 4, py + 4, 10, 5);
      break;
    case 10: // suelo hielo
      ctx.fillStyle = '#a8dadc';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#e0fbfc';
      ctx.fillRect(px + 4, py + 5, 8, 3);
      ctx.fillRect(px + 15, py + 18, 8, 3);
      break;
    case 11: // muro hielo
      ctx.fillStyle = '#457b9d';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#a8dadc';
      ctx.fillRect(px + 3, py + 3, s - 6, 6);
      ctx.fillStyle = '#1d3557';
      ctx.fillRect(px, py + s - 5, s, 5);
      break;
    case 12: // flores
      ctx.fillStyle = isIce ? '#9ad1d4' : '#58b368';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(px + 6, py + 7, 5, 5);
      ctx.fillStyle = '#ff6b9d';
      ctx.fillRect(px + 17, py + 15, 5, 5);
      break;
    case 13: // puerta
      ctx.fillStyle = '#f4e4c1';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#7f4f24';
      ctx.fillRect(px + 7, py + 6, 14, 22);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(px + 17, py + 16, 3, 3);
      break;
    case 15: // baldosa jefe
      ctx.fillStyle = isIce ? '#72efdd' : '#7b6d8d';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = isIce ? '#e0fbfc' : '#b8a9c9';
      ctx.fillRect(px + 3, py + 3, s - 6, 3);
      ctx.fillRect(px + 3, py + s - 6, s - 6, 3);
      break;
  }
}

function drawHeroSprite(
  ctx: CanvasRenderingContext2D,
  id: RpgHeroId,
  px: number,
  py: number,
  u: number,
  bob: number
): void {
  const y = py - bob;
  // Sombra
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(px + 2 * u, py + 11 * u, 8 * u, 2 * u);

  if (id === 'hugo') {
    // Pelo marron
    ctx.fillStyle = '#5c3a21';
    ctx.fillRect(px + 3 * u, y + 1 * u, 6 * u, 3 * u);
    // Cara
    ctx.fillStyle = '#ffd5b4';
    ctx.fillRect(px + 3 * u, y + 3 * u, 6 * u, 3 * u);
    // Ojos
    ctx.fillStyle = '#1b263b';
    ctx.fillRect(px + 4 * u, y + 4 * u, u, u);
    ctx.fillRect(px + 7 * u, y + 4 * u, u, u);
    // Tunica azul
    ctx.fillStyle = '#2b6cb0';
    ctx.fillRect(px + 2 * u, y + 6 * u, 8 * u, 4 * u);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(px + 2 * u, y + 8 * u, 8 * u, u);
    // Botas
    ctx.fillStyle = '#4a2c1d';
    ctx.fillRect(px + 3 * u, y + 10 * u, 2 * u, 2 * u);
    ctx.fillRect(px + 7 * u, y + 10 * u, 2 * u, 2 * u);
    // Espada brillante
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(px + 10 * u, y + 3 * u, 2 * u, 5 * u);
    ctx.fillStyle = '#f6ad55';
    ctx.fillRect(px + 9 * u, y + 7 * u, 4 * u, u);
  } else {
    // Sombrero de mago morado
    ctx.fillStyle = '#5a189a';
    ctx.fillRect(px + 4 * u, y, 4 * u, 2 * u);
    ctx.fillRect(px + 2 * u, y + 2 * u, 8 * u, u);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(px + 5 * u, y + u, 2 * u, u);
    // Cara
    ctx.fillStyle = '#ffd5b4';
    ctx.fillRect(px + 3 * u, y + 3 * u, 6 * u, 3 * u);
    // Ojos
    ctx.fillStyle = '#1b263b';
    ctx.fillRect(px + 4 * u, y + 4 * u, u, u);
    ctx.fillRect(px + 7 * u, y + 4 * u, u, u);
    // Capa magica
    ctx.fillStyle = '#7b2cbf';
    ctx.fillRect(px + 2 * u, y + 6 * u, 8 * u, 4 * u);
    ctx.fillStyle = '#c77dff';
    ctx.fillRect(px + 5 * u, y + 6 * u, 2 * u, 4 * u);
    // Botas
    ctx.fillStyle = '#3c096c';
    ctx.fillRect(px + 3 * u, y + 10 * u, 2 * u, 2 * u);
    ctx.fillRect(px + 7 * u, y + 10 * u, 2 * u, 2 * u);
    // Varita magica
    ctx.fillStyle = '#9c6644';
    ctx.fillRect(px + 10 * u, y + 5 * u, u, 5 * u);
    ctx.fillStyle = '#72efdd';
    ctx.fillRect(px + 9.5 * u, y + 3 * u, 2 * u, 2 * u);
  }
}

function drawNpcSprite(
  ctx: CanvasRenderingContext2D,
  id: 'david' | 'juncal',
  px: number,
  py: number,
  u: number,
  bob: number
): void {
  const y = py - bob;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(px + 2 * u, py + 11 * u, 8 * u, 2 * u);

  if (id === 'david') {
    // Gorra verde explorador
    ctx.fillStyle = '#2d6a4f';
    ctx.fillRect(px + 3 * u, y + u, 6 * u, 2 * u);
    // Cara y bigote gracioso
    ctx.fillStyle = '#ffd5b4';
    ctx.fillRect(px + 3 * u, y + 3 * u, 6 * u, 3 * u);
    ctx.fillStyle = '#1b263b';
    ctx.fillRect(px + 4 * u, y + 4 * u, u, u);
    ctx.fillRect(px + 7 * u, y + 4 * u, u, u);
    ctx.fillStyle = '#5c3a21';
    ctx.fillRect(px + 4 * u, y + 5 * u, 4 * u, u);
    // Chaleco verde
    ctx.fillStyle = '#40916c';
    ctx.fillRect(px + 2 * u, y + 6 * u, 8 * u, 4 * u);
    // Pantalon
    ctx.fillStyle = '#3d405b';
    ctx.fillRect(px + 3 * u, y + 10 * u, 2 * u, 2 * u);
    ctx.fillRect(px + 7 * u, y + 10 * u, 2 * u, 2 * u);
  } else {
    // Pelo castano largo
    ctx.fillStyle = '#6f4e37';
    ctx.fillRect(px + 2 * u, y + u, 8 * u, 4 * u);
    // Cara
    ctx.fillStyle = '#ffd5b4';
    ctx.fillRect(px + 3 * u, y + 3 * u, 6 * u, 3 * u);
    ctx.fillStyle = '#1b263b';
    ctx.fillRect(px + 4 * u, y + 4 * u, u, u);
    ctx.fillRect(px + 7 * u, y + 4 * u, u, u);
    // Vestido coral calido
    ctx.fillStyle = '#e76f51';
    ctx.fillRect(px + 2 * u, y + 6 * u, 8 * u, 4 * u);
    // Pocion en mano
    ctx.fillStyle = '#52b788';
    ctx.fillRect(px + 10 * u, y + 7 * u, 2 * u, 3 * u);
    // Zapatos
    ctx.fillStyle = '#6d597a';
    ctx.fillRect(px + 3 * u, y + 10 * u, 2 * u, 2 * u);
    ctx.fillRect(px + 7 * u, y + 10 * u, 2 * u, 2 * u);
  }
}

function drawEnemySprite(
  ctx: CanvasRenderingContext2D,
  kind: EnemyKind,
  px: number,
  py: number,
  u: number,
  time: number,
  hitFlash: number
): void {
  const bounce = Math.abs(Math.sin(time * 4)) * u * 1.4;
  const y = py - bounce;

  ctx.save();
  if (hitFlash > 0) {
    ctx.globalAlpha = Math.floor(hitFlash * 24) % 2 === 0 ? 0.35 : 1;
  }

  if (kind === 'mushroom') {
    // Sombra
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(px + 2 * u, py + 12 * u, 10 * u, 2 * u);
    // Sombrero de seta con lunares
    ctx.fillStyle = '#ef476f';
    ctx.fillRect(px + 1 * u, y + 2 * u, 12 * u, 5 * u);
    ctx.fillRect(px + 3 * u, y, 8 * u, 2 * u);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px + 3 * u, y + 3 * u, 2 * u, 2 * u);
    ctx.fillRect(px + 9 * u, y + 3 * u, 2 * u, 2 * u);
    ctx.fillRect(px + 6 * u, y + 1 * u, 2 * u, 2 * u);
    // Cuerpo blanco simpatico
    ctx.fillStyle = '#fff3e2';
    ctx.fillRect(px + 4 * u, y + 7 * u, 6 * u, 5 * u);
    ctx.fillStyle = '#1b263b';
    ctx.fillRect(px + 5 * u, y + 9 * u, u, u);
    ctx.fillRect(px + 8 * u, y + 9 * u, u, u);
  } else if (kind === 'bat') {
    const flap = Math.sin(time * 10) > 0 ? -u : u;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(px + 3 * u, py + 12 * u, 8 * u, 2 * u);
    // Alas
    ctx.fillStyle = '#6c5ce7';
    ctx.fillRect(px - 1 * u, y + 4 * u + flap, 4 * u, 3 * u);
    ctx.fillRect(px + 11 * u, y + 4 * u + flap, 4 * u, 3 * u);
    // Cuerpo redondo y orejas
    ctx.fillStyle = '#4834d4';
    ctx.fillRect(px + 3 * u, y + 3 * u, 8 * u, 6 * u);
    ctx.fillRect(px + 3 * u, y + 1 * u, 2 * u, 2 * u);
    ctx.fillRect(px + 9 * u, y + 1 * u, 2 * u, 2 * u);
    // Ojos y sonrisa
    ctx.fillStyle = '#ffeaa7';
    ctx.fillRect(px + 4 * u, y + 5 * u, 2 * u, 2 * u);
    ctx.fillRect(px + 8 * u, y + 5 * u, 2 * u, 2 * u);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px + 6 * u, y + 7 * u, 2 * u, u);
  } else {
    // Golem de hielo jefe
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(px + 1 * u, py + 14 * u, 14 * u, 2 * u);
    // Corona brillante
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(px + 5 * u, y - 1 * u, 6 * u, 2 * u);
    ctx.fillRect(px + 5 * u, y - 2 * u, u, u);
    ctx.fillRect(px + 7.5 * u, y - 2 * u, u, u);
    ctx.fillRect(px + 10 * u, y - 2 * u, u, u);
    // Cabeza y torso de hielo
    ctx.fillStyle = '#48cae4';
    ctx.fillRect(px + 4 * u, y + 1 * u, 8 * u, 4 * u);
    ctx.fillStyle = '#00b4d8';
    ctx.fillRect(px + 2 * u, y + 5 * u, 12 * u, 6 * u);
    ctx.fillStyle = '#caf0f8';
    ctx.fillRect(px + 4 * u, y + 6 * u, 8 * u, 2 * u);
    // Brazos bloques
    ctx.fillStyle = '#0096c7';
    ctx.fillRect(px, y + 5 * u, 2 * u, 6 * u);
    ctx.fillRect(px + 14 * u, y + 5 * u, 2 * u, 6 * u);
    // Piernas
    ctx.fillStyle = '#023e8a';
    ctx.fillRect(px + 3 * u, y + 11 * u, 4 * u, 3 * u);
    ctx.fillRect(px + 9 * u, y + 11 * u, 4 * u, 3 * u);
    // Ojos luminosos
    ctx.fillStyle = '#fff3b0';
    ctx.fillRect(px + 5 * u, y + 2 * u, 2 * u, 2 * u);
    ctx.fillRect(px + 9 * u, y + 2 * u, 2 * u, 2 * u);
  }

  ctx.restore();
}

function makeButton(label: string, bg: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = label;
  Object.assign(btn.style, {
    minWidth: '56px',
    minHeight: '56px',
    padding: '10px 14px',
    borderRadius: '14px',
    border: '3px solid rgba(255,255,255,0.4)',
    background: bg,
    color: '#ffffff',
    fontFamily: 'system-ui, sans-serif',
    fontWeight: '800',
    fontSize: '16px',
    cursor: 'pointer',
    boxShadow: '0 4px 0 rgba(0,0,0,0.35)',
    touchAction: 'manipulation',
    userSelect: 'none'
  });
  btn.addEventListener('click', onClick);
  return btn;
}

export async function playRpg(opts: RpgOptions): Promise<RpgResult> {
  return new Promise<RpgResult>((resolve) => {
    const chapter = opts.chapter;
    const uniqueHeroes: RpgHeroId[] = [];
    for (const h of opts.heroes) {
      if ((h === 'hugo' || h === 'iker') && !uniqueHeroes.includes(h)) {
        uniqueHeroes.push(h);
      }
    }
    if (uniqueHeroes.length === 0) {
      uniqueHeroes.push('hugo', 'iker');
    }

    const heroes: HeroState[] = uniqueHeroes.map((id) => createHero(id));
    const grid = buildMap(chapter);
    const scenes = getStoryScenes(chapter, opts.heroName);
    const triggeredScenes = new Set<number>();

    const npcs: NpcEntity[] = [
      {
        id: 'david',
        name: 'David',
        x: 5,
        y: 8,
        chat: '¡Recuerda curar si baja la vida! El camino hacia el jefe va todo hacia el este.'
      },
      {
        id: 'juncal',
        name: 'Juncal',
        x: 8,
        y: 8,
        chat: '¡Ánimo valientes! Si tocáis el botón de Poción podéis recuperar vida en cualquier momento.'
      }
    ];

    const bossPos: GridPos = { x: 26, y: 10 };
    let bossDefeated = false;

    // Estado de exploracion
    let playerX = 3;
    let playerY = 10;
    let prevX = 3;
    let prevY = 10;
    let moveFromX = 3;
    let moveFromY = 10;
    let moveProgress = 1;
    let pathQueue: GridPos[] = [];
    let heldDir: Dir | null = null;
    let stepsSinceBattle = 0;

    // Recursos del grupo
    let coins = 0;
    let hpPotions = 5;
    let mpPotions = 3;

    // Estado de fases
    let phase: GamePhase = 'explore';
    let activeDialog: DialogLine[] = [];
    let dialogIndex = 0;
    let onDialogDone: (() => void) | null = null;

    // Estado de combate
    let enemy: EnemyState | null = null;
    let activeHeroIdx = 0;
    let battleMenu: BattleMenu = 'main';
    let battleBusy = false;
    let battleBanner = '';
    let battleTimers: number[] = [];

    // Efectos visuales
    const floats: FloatingText[] = [];
    const particles: Particle[] = [];

    // Estado de salida
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    // Construccion del overlay HTML a pantalla completa
    const overlay = document.createElement('div');
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '9999',
      background: '#161b2e',
      display: 'flex',
      flexDirection: 'column',
      fontFamily: 'system-ui, sans-serif',
      color: '#ffffff',
      touchAction: 'none',
      userSelect: 'none',
      overflow: 'hidden'
    });

    // Barra superior de estado
    const hudBar = document.createElement('div');
    Object.assign(hudBar.style, {
      display: 'flex',
      flexWrap: 'nowrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '8px',
      padding: '8px 12px',
      background: '#1f2947',
      borderBottom: '3px solid #35477d',
      flexShrink: '0'
    });

    const hudLeft = document.createElement('div');
    Object.assign(hudLeft.style, {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '8px',
      flex: '1',
      minWidth: '0'
    });

    const chapterBadge = document.createElement('div');
    chapterBadge.textContent =
      chapter === 1 ? 'Cap. 1: La llave perdida' : 'Cap. 2: El castillo de hielo';
    Object.assign(chapterBadge.style, {
      background: '#3d5a80',
      padding: '6px 10px',
      borderRadius: '10px',
      fontWeight: '800',
      fontSize: '14px'
    });

    const heroHudContainer = document.createElement('div');
    Object.assign(heroHudContainer.style, {
      display: 'flex',
      flexWrap: 'wrap',
      gap: '8px'
    });

    const coinsBadge = document.createElement('div');
    Object.assign(coinsBadge.style, {
      background: '#e9c46a',
      color: '#262133',
      padding: '6px 10px',
      borderRadius: '10px',
      fontWeight: '800',
      fontSize: '14px'
    });

    hudLeft.append(chapterBadge, heroHudContainer, coinsBadge);

    const quitBtn = makeButton('Salir', '#d64545', () => {
      finishGame('quit', []);
    });
    quitBtn.style.minHeight = '56px';
    quitBtn.style.padding = '8px 16px';
    quitBtn.style.flexShrink = '0';

    hudBar.append(hudLeft, quitBtn);

    // Contenedor central del canvas
    const stageWrap = document.createElement('div');
    Object.assign(stageWrap.style, {
      position: 'relative',
      flex: '1',
      minHeight: '0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#111625'
    });

    const canvas = document.createElement('canvas');
    Object.assign(canvas.style, {
      width: '100%',
      height: '100%',
      display: 'block',
      imageRendering: 'pixelated'
    });
    stageWrap.appendChild(canvas);

    const ctx = canvas.getContext('2d')!;
    if (!ctx) {
      resolve({ result: 'quit', coins: 0, items: [] });
      return;
    }

    // Banner flotante de objetivo en exploracion
    const goalBanner = document.createElement('div');
    Object.assign(goalBanner.style, {
      position: 'absolute',
      top: '8px',
      left: '50%',
      transform: 'translateX(-50%)',
      background: 'rgba(22,27,46,0.86)',
      border: '2px solid rgba(255,255,255,0.28)',
      padding: '6px 14px',
      borderRadius: '999px',
      fontSize: '14px',
      fontWeight: '700',
      pointerEvents: 'none',
      textAlign: 'center',
      maxWidth: '90%'
    });
    stageWrap.appendChild(goalBanner);

    // Panel inferior dinamico (controles de exploracion, dialogo o combate)
    const bottomPanel = document.createElement('div');
    Object.assign(bottomPanel.style, {
      background: '#1f2947',
      borderTop: '3px solid #35477d',
      padding: '10px 12px',
      flexShrink: '0'
    });

    // Subpanel de exploracion: cruceta tactil grande + boton pocion
    const exploreControls = document.createElement('div');
    Object.assign(exploreControls.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '12px',
      maxWidth: '720px',
      margin: '0 auto'
    });

    const dpadGrid = document.createElement('div');
    Object.assign(dpadGrid.style, {
      display: 'grid',
      gridTemplateColumns: 'repeat(3, 60px)',
      gridTemplateRows: 'repeat(2, 60px)',
      gap: '6px'
    });

    const makeDirBtn = (label: string, dir: Dir): HTMLButtonElement => {
      const b = makeButton(label, '#3a86ff', () => {
        pathQueue = [];
        tryStep(dir);
      });
      b.style.width = '60px';
      b.style.height = '60px';
      b.style.padding = '0';
      b.style.fontSize = '24px';
      b.addEventListener('pointerdown', () => {
        pathQueue = [];
        heldDir = dir;
      });
      const stopHold = (): void => {
        if (heldDir === dir) heldDir = null;
      };
      b.addEventListener('pointerup', stopHold);
      b.addEventListener('pointerleave', stopHold);
      b.addEventListener('pointercancel', stopHold);
      return b;
    };

    const spacer1 = document.createElement('div');
    const btnUp = makeDirBtn('▲', 'up');
    const spacer2 = document.createElement('div');
    const btnLeft = makeDirBtn('◀', 'left');
    const btnDown = makeDirBtn('▼', 'down');
    const btnRight = makeDirBtn('▶', 'right');
    dpadGrid.append(spacer1, btnUp, spacer2, btnLeft, btnDown, btnRight);

    const exploreRight = document.createElement('div');
    Object.assign(exploreRight.style, {
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
      alignItems: 'flex-end'
    });

    const exploreHint = document.createElement('div');
    exploreHint.textContent = 'Toca el mapa o usa las flechas';
    Object.assign(exploreHint.style, {
      fontSize: '13px',
      color: '#cbd5e1',
      textAlign: 'right'
    });

    const quickHealBtn = makeButton('Poción (5)', '#2a9d8f', () => {
      useExplorePotion();
    });

    exploreRight.append(exploreHint, quickHealBtn);
    exploreControls.append(dpadGrid, exploreRight);

    // Subpanel de dialogo
    const dialogBox = document.createElement('div');
    Object.assign(dialogBox.style, {
      display: 'none',
      maxWidth: '760px',
      margin: '0 auto',
      background: '#263357',
      border: '3px solid #ffd166',
      borderRadius: '16px',
      padding: '12px 14px',
      gap: '10px',
      alignItems: 'center',
      justifyContent: 'space-between',
      cursor: 'pointer'
    });

    const dialogContent = document.createElement('div');
    Object.assign(dialogContent.style, {
      flex: '1'
    });

    const dialogSpeakerEl = document.createElement('div');
    Object.assign(dialogSpeakerEl.style, {
      fontWeight: '900',
      fontSize: '16px',
      color: '#ffd166',
      marginBottom: '4px'
    });

    const dialogTextEl = document.createElement('div');
    Object.assign(dialogTextEl.style, {
      fontSize: '17px',
      lineHeight: '1.35',
      color: '#ffffff'
    });

    dialogContent.append(dialogSpeakerEl, dialogTextEl);

    const dialogNextBtn = makeButton('Siguiente ▶', '#f4a261', () => {
      advanceDialog();
    });
    dialogNextBtn.style.color = '#1b263b';

    dialogBox.append(dialogContent, dialogNextBtn);
    dialogBox.addEventListener('click', (ev) => {
      if (ev.target !== dialogNextBtn) {
        advanceDialog();
      }
    });

    // Subpanel de combate
    const battlePanel = document.createElement('div');
    Object.assign(battlePanel.style, {
      display: 'none',
      maxWidth: '760px',
      margin: '0 auto',
      flexDirection: 'column',
      gap: '8px'
    });

    const battleBannerEl = document.createElement('div');
    Object.assign(battleBannerEl.style, {
      background: '#161b2e',
      border: '2px solid #4cc9f0',
      borderRadius: '12px',
      padding: '8px 12px',
      fontSize: '16px',
      fontWeight: '700',
      textAlign: 'center',
      minHeight: '24px'
    });

    const battleButtonsWrap = document.createElement('div');
    Object.assign(battleButtonsWrap.style, {
      display: 'flex',
      flexWrap: 'wrap',
      gap: '8px',
      justifyContent: 'center'
    });

    battlePanel.append(battleBannerEl, battleButtonsWrap);

    // Subpanel de final de capitulo
    const endingPanel = document.createElement('div');
    Object.assign(endingPanel.style, {
      display: 'none',
      maxWidth: '520px',
      margin: '0 auto',
      textAlign: 'center',
      flexDirection: 'column',
      gap: '10px',
      alignItems: 'center'
    });

    const endingTitle = document.createElement('div');
    Object.assign(endingTitle.style, {
      fontSize: '22px',
      fontWeight: '900',
      color: '#ffd166'
    });

    const endingSummary = document.createElement('div');
    Object.assign(endingSummary.style, {
      fontSize: '16px',
      color: '#e2e8f0'
    });

    let pendingOutcome: 'win' | 'lose' = 'win';
    let pendingItems: string[] = [];

    const endingBtn = makeButton('¡Volver a la granja!', '#2a9d8f', () => {
      finishGame(pendingOutcome, pendingItems);
    });
    endingBtn.style.minWidth = '200px';

    endingPanel.append(endingTitle, endingSummary, endingBtn);

    bottomPanel.append(exploreControls, dialogBox, battlePanel, endingPanel);
    overlay.append(hudBar, stageWrap, bottomPanel);
    document.body.appendChild(overlay);

    // Utilidades de temporizador seguro
    function scheduleBattle(fn: () => void, ms: number): void {
      const id = window.setTimeout(() => {
        battleTimers = battleTimers.filter((t) => t !== id);
        if (!finished) fn();
      }, ms);
      battleTimers.push(id);
    }

    function clearBattleTimers(): void {
      for (const id of battleTimers) {
        window.clearTimeout(id);
      }
      battleTimers = [];
    }

    // Actualizacion de HUD y paneles
    function syncHud(): void {
      heroHudContainer.textContent = '';
      for (const h of heroes) {
        const pill = document.createElement('div');
        Object.assign(pill.style, {
          background: h.hp > 0 ? '#2b3a67' : '#592935',
          padding: '5px 10px',
          borderRadius: '10px',
          fontSize: '13px',
          fontWeight: '700',
          border: '2px solid rgba(255,255,255,0.2)'
        });
        // Corto para que la barra quepa en una fila en el móvil en horizontal.
        pill.textContent = `${h.name} Nv.${h.level} ❤️ ${h.hp}/${h.maxHp} ✨ ${h.mp}/${h.maxMp}`;
        pill.title = `Vida ${h.hp} de ${h.maxHp}. Magia ${h.mp} de ${h.maxMp}`;
        heroHudContainer.appendChild(pill);
      }
      coinsBadge.textContent = `Monedas: ${coins}`;
      quickHealBtn.textContent = `Poción (${hpPotions})`;
      quickHealBtn.style.opacity = hpPotions > 0 ? '1' : '0.5';

      if (phase === 'explore') {
        goalBanner.style.display = 'block';
        if (playerX < 10) {
          goalBanner.textContent = 'Objetivo: Ve hacia el bosque del este';
        } else if (playerX < 20) {
          goalBanner.textContent =
            chapter === 1
              ? 'Objetivo: Cruza el puente hacia la cueva'
              : 'Objetivo: Cruza el puente hacia el Castillo de Hielo';
        } else {
          goalBanner.textContent =
            chapter === 1
              ? 'Objetivo: Derrota al Golem Guardián al fondo'
              : 'Objetivo: Derrota al Golem de Hielo Jefe';
        }
      } else {
        goalBanner.style.display = 'none';
      }
    }

    function setPhase(next: GamePhase): void {
      phase = next;
      exploreControls.style.display = next === 'explore' ? 'flex' : 'none';
      dialogBox.style.display = next === 'dialog' ? 'flex' : 'none';
      battlePanel.style.display = next === 'battle' ? 'flex' : 'none';
      endingPanel.style.display = next === 'ending' ? 'flex' : 'none';
      if (next !== 'explore') {
        heldDir = null;
        pathQueue = [];
      }
      syncHud();
    }

    // Sistema de dialogos
    function startDialog(lines: DialogLine[], onDone?: () => void): void {
      if (lines.length === 0) {
        if (onDone) onDone();
        return;
      }
      activeDialog = lines;
      dialogIndex = 0;
      onDialogDone = onDone ?? null;
      setPhase('dialog');
      renderDialogLine();
    }

    function renderDialogLine(): void {
      const line = activeDialog[dialogIndex];
      if (!line) return;
      dialogSpeakerEl.textContent = line.name;
      dialogTextEl.textContent = line.text;
      dialogNextBtn.textContent =
        dialogIndex === activeDialog.length - 1 ? '¡Listo! ✓' : 'Siguiente ▶';
    }

    function advanceDialog(): void {
      if (phase !== 'dialog') return;
      dialogIndex += 1;
      if (dialogIndex >= activeDialog.length) {
        const cb = onDialogDone;
        onDialogDone = null;
        setPhase('explore');
        if (cb) cb();
      } else {
        renderDialogLine();
      }
    }

    function triggerStoryScene(sceneIdx: number, onDone?: () => void): void {
      if (triggeredScenes.has(sceneIdx)) {
        if (onDone) onDone();
        return;
      }
      const lines = scenes[sceneIdx];
      if (!lines) {
        if (onDone) onDone();
        return;
      }
      triggeredScenes.add(sceneIdx);
      startDialog(lines, () => {
        if (sceneIdx === 1) {
          hpPotions += 2;
        } else if (sceneIdx === 3) {
          mpPotions += 1;
          for (const h of heroes) {
            h.hp = h.maxHp;
            h.mp = h.maxMp;
          }
        }
        syncHud();
        if (onDone) onDone();
      });
    }

    // Curacion rapida fuera de combate
    function useExplorePotion(): void {
      if (phase !== 'explore' || hpPotions <= 0) return;
      const needHeal = heroes.some((h) => h.hp < h.maxHp);
      if (!needHeal) {
        startDialog([
          {
            speaker: 'juncal',
            name: 'Juncal',
            text: '¡Ya tenéis toda la vida completa! Guardad la poción para luego.'
          }
        ]);
        return;
      }
      hpPotions -= 1;
      for (const h of heroes) {
        h.hp = Math.min(h.maxHp, h.hp + 30);
      }
      syncHud();
      startDialog([
        {
          speaker: 'narrator',
          name: 'Grupo',
          text: '¡Qué rica poción! Todos recuperan 30 puntos de vida.'
        }
      ]);
    }

    // Movimiento por casillas
    function tryStep(dir: Dir): void {
      if (phase !== 'explore' || moveProgress < 1) return;
      const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
      const dy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;
      const nx = playerX + dx;
      const ny = playerY + dy;

      // Comprobar interaccion con NPC
      const npc = npcs.find((n) => n.x === nx && n.y === ny);
      if (npc) {
        heldDir = null;
        pathQueue = [];
        if (npc.id === 'juncal' && !triggeredScenes.has(1)) {
          triggerStoryScene(1);
        } else {
          startDialog([{ speaker: npc.id, name: npc.name, text: npc.chat }]);
        }
        return;
      }

      // Comprobar encuentro con el jefe
      if (!bossDefeated && nx === bossPos.x && ny === bossPos.y) {
        heldDir = null;
        pathQueue = [];
        startBattle(getEnemyTemplate('golem', chapter, true));
        return;
      }

      const targetTile = grid[ny]?.[nx];
      if (targetTile === undefined || !WALKABLE_TILES.has(targetTile)) {
        pathQueue = [];
        return;
      }

      prevX = playerX;
      prevY = playerY;
      moveFromX = playerX;
      moveFromY = playerY;
      playerX = nx;
      playerY = ny;
      moveProgress = 0;
    }

    function onTileArrived(): void {
      syncHud();

      // Escenas de historia por avance en el mapa
      if (playerX >= 7 && !triggeredScenes.has(1)) {
        triggerStoryScene(1);
        return;
      }
      if (playerX >= 11 && !triggeredScenes.has(2)) {
        triggerStoryScene(2);
        return;
      }
      if (playerX >= 16 && !triggeredScenes.has(3)) {
        triggerStoryScene(3);
        return;
      }
      if (playerX >= 22 && !triggeredScenes.has(4)) {
        triggerStoryScene(4);
        return;
      }

      // Encuentro directo si llega junto al jefe
      if (
        !bossDefeated &&
        Math.abs(playerX - bossPos.x) + Math.abs(playerY - bossPos.y) <= 1
      ) {
        startBattle(getEnemyTemplate('golem', chapter, true));
        return;
      }

      // Encuentros aleatorios en hierba alta o suelo de cueva/hielo
      const tile = grid[playerY]?.[playerX];
      if (tile === 7 || (playerX >= 21 && (tile === 8 || tile === 10))) {
        stepsSinceBattle += 1;
        if (stepsSinceBattle >= 4 && Math.random() < 0.38) {
          stepsSinceBattle = 0;
          const kind: EnemyKind = Math.random() < 0.55 ? 'mushroom' : 'bat';
          startBattle(getEnemyTemplate(kind, chapter, false));
        }
      }
    }

    // Efectos visuales de combate
    function spawnFloat(x: number, y: number, text: string, color: string): void {
      floats.push({
        x,
        y,
        vy: -55,
        text,
        color,
        life: 0,
        maxLife: 0.95
      });
    }

    function spawnBurst(x: number, y: number, color: string, count: number): void {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const speed = 45 + Math.random() * 90;
        particles.push({
          x,
          y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          size: 4 + Math.random() * 4,
          color,
          life: 0,
          maxLife: 0.5 + Math.random() * 0.25
        });
      }
    }

    // Motor de combate por turnos
    function startBattle(template: EnemyTemplate): void {
      enemy = {
        ...template,
        hp: template.maxHp,
        lunge: 0,
        hitFlash: 0
      };
      for (const h of heroes) {
        h.defending = false;
        h.lunge = 0;
        h.hitFlash = 0;
      }
      activeHeroIdx = heroes.findIndex((h) => h.hp > 0);
      if (activeHeroIdx < 0) activeHeroIdx = 0;
      battleMenu = 'main';
      battleBusy = false;
      battleBanner = `¡Aparece ${enemy.name}!`;
      setPhase('battle');
      renderBattleUi();
    }

    function getBattleCoords(): { heroX: number; enemyX: number; baseY: number } {
      const w = canvas.clientWidth || 640;
      const h = canvas.clientHeight || 360;
      return {
        heroX: w * 0.26,
        enemyX: w * 0.72,
        baseY: h * 0.52
      };
    }

    function renderBattleUi(): void {
      battleBannerEl.textContent = battleBanner;
      battleButtonsWrap.textContent = '';
      if (battleBusy || phase !== 'battle') return;

      const hero = heroes[activeHeroIdx];
      if (!hero) return;

      if (battleMenu === 'main') {
        const atkBtn = makeButton('⚔️ Atacar', '#e63946', () => {
          performHeroAttack(hero);
        });
        const magBtn = makeButton('✨ Magia', '#7b2cbf', () => {
          battleMenu = 'magic';
          battleBanner = `Elige un hechizo de ${hero.name}`;
          renderBattleUi();
        });
        const itemBtn = makeButton('🧪 Objeto', '#2a9d8f', () => {
          battleMenu = 'item';
          battleBanner = 'Elige una poción';
          renderBattleUi();
        });
        const defBtn = makeButton('🛡️ Defender', '#457b9d', () => {
          performHeroDefend(hero);
        });
        const fleeBtn = makeButton('🏃 Huir', '#6c757d', () => {
          performFlee();
        });
        battleButtonsWrap.append(atkBtn, magBtn, itemBtn, defBtn, fleeBtn);
      } else if (battleMenu === 'magic') {
        for (const sp of hero.spells) {
          const canCast = hero.mp >= sp.mpCost;
          const spBtn = makeButton(
            `${sp.name} (${sp.mpCost} M)`,
            canCast ? '#7b2cbf' : '#4a4e69',
            () => {
              if (!canCast) {
                battleBanner = 'No queda suficiente magia. Usa Defender o Elixir.';
                battleBannerEl.textContent = battleBanner;
                return;
              }
              performHeroSpell(hero, sp);
            }
          );
          spBtn.title = sp.desc;
          battleButtonsWrap.appendChild(spBtn);
        }
        const backBtn = makeButton('◀ Volver', '#495057', () => {
          battleMenu = 'main';
          battleBanner = `Turno de ${hero.name}`;
          renderBattleUi();
        });
        battleButtonsWrap.appendChild(backBtn);
      } else {
        const hpBtn = makeButton(
          `Poción Vida (${hpPotions})`,
          hpPotions > 0 ? '#2a9d8f' : '#4a4e69',
          () => {
            if (hpPotions <= 0) {
              battleBanner = 'No quedan pociones de vida.';
              battleBannerEl.textContent = battleBanner;
              return;
            }
            performUseItem(hero, 'hp');
          }
        );
        const mpBtn = makeButton(
          `Poción Magia (${mpPotions})`,
          mpPotions > 0 ? '#3a86ff' : '#4a4e69',
          () => {
            if (mpPotions <= 0) {
              battleBanner = 'No quedan pociones de magia.';
              battleBannerEl.textContent = battleBanner;
              return;
            }
            performUseItem(hero, 'mp');
          }
        );
        const backBtn = makeButton('◀ Volver', '#495057', () => {
          battleMenu = 'main';
          battleBanner = `Turno de ${hero.name}`;
          renderBattleUi();
        });
        battleButtonsWrap.append(hpBtn, mpBtn, backBtn);
      }
    }

    function performHeroAttack(hero: HeroState): void {
      if (!enemy) return;
      battleBusy = true;
      hero.defending = false;
      hero.lunge = 1;
      const variance = Math.floor(Math.random() * 5);
      const dmg = Math.max(4, hero.atk + variance - enemy.def);
      enemy.hp = Math.max(0, enemy.hp - dmg);
      enemy.hitFlash = 0.4;

      const coords = getBattleCoords();
      spawnBurst(coords.enemyX, coords.baseY, '#ffe066', 10);
      spawnFloat(coords.enemyX, coords.baseY - 30, `-${dmg}`, '#ffdd57');

      battleBanner = `¡${hero.name} ataca y hace ${dmg} de daño!`;
      renderBattleUi();
      syncHud();
      scheduleBattle(afterHeroAction, 750);
    }

    function performHeroSpell(hero: HeroState, spell: SpellDef): void {
      if (!enemy) return;
      battleBusy = true;
      hero.defending = false;
      hero.mp = Math.max(0, hero.mp - spell.mpCost);
      const coords = getBattleCoords();

      if (spell.kind === 'heal') {
        const healAmt = spell.power + hero.level * 3;
        for (const ally of heroes) {
          if (ally.hp > 0) {
            ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
          }
        }
        spawnBurst(coords.heroX, coords.baseY, spell.color, 14);
        spawnFloat(coords.heroX, coords.baseY - 30, `+${healAmt} Vida`, '#80ed99');
        battleBanner = `¡${hero.name} lanza ${spell.name} y cura ${healAmt} de vida!`;
      } else {
        hero.lunge = 0.8;
        const dmg = Math.max(8, spell.power + hero.level * 3 + Math.floor(Math.random() * 5));
        enemy.hp = Math.max(0, enemy.hp - dmg);
        enemy.hitFlash = 0.45;
        spawnBurst(coords.enemyX, coords.baseY, spell.color, 16);
        spawnFloat(coords.enemyX, coords.baseY - 34, `-${dmg}!`, spell.color);
        battleBanner = `¡${hero.name} usa ${spell.name} y hace ${dmg} de daño!`;
      }

      battleMenu = 'main';
      renderBattleUi();
      syncHud();
      scheduleBattle(afterHeroAction, 850);
    }

    function performUseItem(hero: HeroState, kind: 'hp' | 'mp'): void {
      battleBusy = true;
      hero.defending = false;
      const coords = getBattleCoords();

      if (kind === 'hp') {
        hpPotions -= 1;
        // Cura al heroe con menos vida (o a todos un poco para hacerlo amable)
        for (const ally of heroes) {
          if (ally.hp > 0) {
            ally.hp = Math.min(ally.maxHp, ally.hp + 38);
          }
        }
        spawnBurst(coords.heroX, coords.baseY, '#80ed99', 14);
        spawnFloat(coords.heroX, coords.baseY - 30, '+38 Vida', '#80ed99');
        battleBanner = `¡${hero.name} reparte una poción! Todos recuperan 38 de vida.`;
      } else {
        mpPotions -= 1;
        for (const ally of heroes) {
          if (ally.hp > 0) {
            ally.mp = Math.min(ally.maxMp, ally.mp + 16);
          }
        }
        spawnBurst(coords.heroX, coords.baseY, '#4cc9f0', 14);
        spawnFloat(coords.heroX, coords.baseY - 30, '+16 Magia', '#4cc9f0');
        battleBanner = `¡${hero.name} usa poción mágica! Todos ganan 16 de magia.`;
      }

      battleMenu = 'main';
      renderBattleUi();
      syncHud();
      scheduleBattle(afterHeroAction, 800);
    }

    function performHeroDefend(hero: HeroState): void {
      battleBusy = true;
      hero.defending = true;
      hero.mp = Math.min(hero.maxMp, hero.mp + 4);
      const coords = getBattleCoords();
      spawnBurst(coords.heroX, coords.baseY, '#4cc9f0', 10);
      spawnFloat(coords.heroX, coords.baseY - 26, 'Escudo +4M', '#90e0ef');
      battleBanner = `${hero.name} se protege y recupera 4 de magia.`;
      renderBattleUi();
      syncHud();
      scheduleBattle(afterHeroAction, 700);
    }

    function performFlee(): void {
      if (!enemy) return;
      if (enemy.isBoss) {
        battleBanner = '¡No puedes huir del jefe! Usa curación y sigue luchando.';
        battleBannerEl.textContent = battleBanner;
        return;
      }
      battleBusy = true;
      battleBanner = '¡El grupo escapa dando saltitos!';
      renderBattleUi();
      scheduleBattle(() => {
        enemy = null;
        setPhase('explore');
      }, 700);
    }

    function afterHeroAction(): void {
      if (!enemy) return;
      if (enemy.hp <= 0) {
        handleBattleVictory();
        return;
      }

      // Buscar siguiente heroe vivo en el turno
      let nextIdx = activeHeroIdx + 1;
      while (nextIdx < heroes.length && (heroes[nextIdx]?.hp ?? 0) <= 0) {
        nextIdx += 1;
      }

      if (nextIdx < heroes.length) {
        activeHeroIdx = nextIdx;
        battleMenu = 'main';
        battleBusy = false;
        const nextHero = heroes[activeHeroIdx];
        battleBanner = `Turno de ${nextHero ? nextHero.name : 'Héroe'}`;
        renderBattleUi();
        return;
      }

      // Turno del monstruo
      performEnemyTurn();
    }

    function performEnemyTurn(): void {
      if (!enemy) return;
      const alive = heroes.filter((h) => h.hp > 0);
      if (alive.length === 0) {
        handleBattleDefeat();
        return;
      }

      const target = alive[Math.floor(Math.random() * alive.length)];
      if (!target) return;

      enemy.lunge = 1;
      const raw = enemy.atk + Math.floor(Math.random() * 4) - target.def;
      const dmg = Math.max(2, target.defending ? Math.floor(raw * 0.5) : raw);
      target.hp = Math.max(0, target.hp - dmg);
      target.hitFlash = 0.4;

      const coords = getBattleCoords();
      spawnBurst(coords.heroX, coords.baseY, '#ff6b6b', 10);
      spawnFloat(coords.heroX, coords.baseY - 26, `-${dmg}`, '#ff758f');

      battleBanner = `¡${enemy.name} golpea a ${target.name} por ${dmg} de daño!`;
      renderBattleUi();
      syncHud();

      scheduleBattle(() => {
        const stillAlive = heroes.findIndex((h) => h.hp > 0);
        if (stillAlive < 0) {
          handleBattleDefeat();
          return;
        }
        for (const h of heroes) {
          h.defending = false;
        }
        activeHeroIdx = stillAlive;
        battleMenu = 'main';
        battleBusy = false;
        const currentHero = heroes[activeHeroIdx];
        battleBanner = `Turno de ${currentHero ? currentHero.name : 'Héroe'}`;
        renderBattleUi();
      }, 850);
    }

    function handleBattleVictory(): void {
      if (!enemy) return;
      const defeated = enemy;
      coins += defeated.coinReward;

      const levelMessages: string[] = [];
      for (const h of heroes) {
        if (h.hp <= 0) h.hp = Math.ceil(h.maxHp * 0.4);
        h.xp += defeated.xpReward;
        while (h.xp >= h.nextXp) {
          h.xp -= h.nextXp;
          h.level += 1;
          h.nextXp = Math.round(h.nextXp * 1.45);
          h.maxHp += 10;
          h.maxMp += 5;
          h.atk += 3;
          h.def += 1;
          h.hp = h.maxHp;
          h.mp = h.maxMp;
          levelMessages.push(`¡${h.name} sube al nivel ${h.level}!`);
        }
      }

      const coords = getBattleCoords();
      spawnBurst(coords.enemyX, coords.baseY, '#ffd166', 20);
      battleBanner = `¡Victoria! +${defeated.xpReward} experiencia y +${defeated.coinReward} monedas.`;
      renderBattleUi();
      syncHud();

      scheduleBattle(() => {
        const wasBoss = defeated.isBoss;
        enemy = null;

        const afterMessages = (): void => {
          if (wasBoss) {
            bossDefeated = true;
            const bonusCoins = chapter === 1 ? 80 : 120;
            coins += bonusCoins;
            const prizeItem = chapter === 1 ? 'magic_staff' : 'ice_crown';
            const prizeLabel =
              chapter === 1 ? 'Bastón Mágico' : 'Corona de Hielo';
            triggerStoryScene(5, () => {
              pendingOutcome = 'win';
              pendingItems = [prizeItem];
              endingTitle.textContent = '¡Capítulo completado!';
              endingSummary.textContent = `Ganaste ${coins} monedas y el tesoro especial: ${prizeLabel}.`;
              setPhase('ending');
            });
          } else {
            setPhase('explore');
          }
        };

        if (levelMessages.length > 0) {
          startDialog(
            levelMessages.map((msg) => ({
              speaker: 'narrator' as SpeakerId,
              name: '¡Subida de nivel!',
              text: `${msg} Vida y magia al máximo.`
            })),
            afterMessages
          );
        } else {
          afterMessages();
        }
      }, 1100);
    }

    function handleBattleDefeat(): void {
      battleBanner = '¡Oh no! El equipo se ha quedado sin fuerzas.';
      renderBattleUi();
      scheduleBattle(() => {
        enemy = null;
        pendingOutcome = 'lose';
        pendingItems = [];
        endingTitle.textContent = '¡Buen intento!';
        endingSummary.textContent =
          'Usa las pociones de mamá cuando baje la vida y seguro que ganáis la próxima vez.';
        setPhase('ending');
      }, 1000);
    }

    // Interaccion tactil directa sobre el mapa
    canvas.addEventListener('pointerdown', (ev) => {
      if (phase !== 'explore') return;
      const rect = canvas.getBoundingClientRect();
      const clickX = ev.clientX - rect.left;
      const clickY = ev.clientY - rect.top;

      const viewW = rect.width;
      const viewH = rect.height;
      const worldW = MAP_W * TILE_SIZE;
      const worldH = MAP_H * TILE_SIZE;
      const renderX = moveFromX + (playerX - moveFromX) * moveProgress;
      const renderY = moveFromY + (playerY - moveFromY) * moveProgress;

      const camX = Math.max(0, Math.min(worldW - viewW, renderX * TILE_SIZE + TILE_SIZE / 2 - viewW / 2));
      const camY = Math.max(0, Math.min(worldH - viewH, renderY * TILE_SIZE + TILE_SIZE / 2 - viewH / 2));
      const offsetX = viewW > worldW ? (viewW - worldW) / 2 : -camX;
      const offsetY = viewH > worldH ? (viewH - worldH) / 2 : -camY;

      const tileX = Math.floor((clickX - offsetX) / TILE_SIZE);
      const tileY = Math.floor((clickY - offsetY) / TILE_SIZE);
      if (tileX < 0 || tileX >= MAP_W || tileY < 0 || tileY >= MAP_H) return;

      heldDir = null;
      pathQueue = findPath(grid, playerX, playerY, tileX, tileY);
    });

    // Controles de teclado opcionales
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (phase === 'dialog') {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          advanceDialog();
        }
        return;
      }
      if (phase !== 'explore') return;
      if (ev.key === 'ArrowUp' || ev.key === 'w') {
        pathQueue = [];
        tryStep('up');
      } else if (ev.key === 'ArrowDown' || ev.key === 's') {
        pathQueue = [];
        tryStep('down');
      } else if (ev.key === 'ArrowLeft' || ev.key === 'a') {
        pathQueue = [];
        tryStep('left');
      } else if (ev.key === 'ArrowRight' || ev.key === 'd') {
        pathQueue = [];
        tryStep('right');
      }
    };
    window.addEventListener('keydown', onKeyDown);

    // Ajuste de resolucion del canvas
    const resizeCanvas = (): void => {
      const rect = stageWrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(200, Math.floor(rect.height));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    };
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    // Renderizado del mapa vista desde arriba
    function renderExplore(viewW: number, viewH: number): void {
      ctx.fillStyle = '#111625';
      ctx.fillRect(0, 0, viewW, viewH);

      const worldW = MAP_W * TILE_SIZE;
      const worldH = MAP_H * TILE_SIZE;
      const renderX = moveFromX + (playerX - moveFromX) * moveProgress;
      const renderY = moveFromY + (playerY - moveFromY) * moveProgress;

      const camX = Math.max(
        0,
        Math.min(worldW - viewW, renderX * TILE_SIZE + TILE_SIZE / 2 - viewW / 2)
      );
      const camY = Math.max(
        0,
        Math.min(worldH - viewH, renderY * TILE_SIZE + TILE_SIZE / 2 - viewH / 2)
      );
      const offsetX = Math.round(viewW > worldW ? (viewW - worldW) / 2 : -camX);
      const offsetY = Math.round(viewH > worldH ? (viewH - worldH) / 2 : -camY);

      ctx.save();
      ctx.translate(offsetX, offsetY);

      // Dibujar solo las casillas visibles
      const minCol = Math.max(0, Math.floor(-offsetX / TILE_SIZE) - 1);
      const maxCol = Math.min(MAP_W - 1, Math.ceil((viewW - offsetX) / TILE_SIZE) + 1);
      const minRow = Math.max(0, Math.floor(-offsetY / TILE_SIZE) - 1);
      const maxRow = Math.min(MAP_H - 1, Math.ceil((viewH - offsetY) / TILE_SIZE) + 1);

      for (let y = minRow; y <= maxRow; y++) {
        const row = grid[y];
        if (!row) continue;
        for (let x = minCol; x <= maxCol; x++) {
          const tile = row[x];
          if (tile !== undefined) {
            drawTile(ctx, tile, x * TILE_SIZE, y * TILE_SIZE, elapsed, chapter);
          }
        }
      }

      // Destino de la ruta tactil
      const dest = pathQueue[pathQueue.length - 1];
      if (dest) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 3;
        ctx.strokeRect(
          dest.x * TILE_SIZE + 3,
          dest.y * TILE_SIZE + 3,
          TILE_SIZE - 6,
          TILE_SIZE - 6
        );
      }

      // Dibujar NPCs (David y Juncal)
      const npcBob = Math.abs(Math.sin(elapsed * 3)) * 2;
      for (const npc of npcs) {
        drawNpcSprite(ctx, npc.id, npc.x * TILE_SIZE + 2, npc.y * TILE_SIZE + 2, 2, npcBob);
      }

      // Dibujar jefe esperando en la cueva o castillo
      if (!bossDefeated) {
        drawEnemySprite(
          ctx,
          'golem',
          bossPos.x * TILE_SIZE - 2,
          bossPos.y * TILE_SIZE - 4,
          2,
          elapsed,
          0
        );
      }

      // Dibujar companero detras si hay 2 heroes
      const walkBob = moveProgress < 1 ? Math.sin(moveProgress * Math.PI) * 4 : Math.abs(Math.sin(elapsed * 3.5)) * 1.5;
      const secondHero = heroes[1];
      if (secondHero) {
        const trailX = prevX + (moveFromX - prevX) * moveProgress;
        const trailY = prevY + (moveFromY - prevY) * moveProgress;
        drawHeroSprite(
          ctx,
          secondHero.id,
          trailX * TILE_SIZE + 2,
          trailY * TILE_SIZE + 2,
          2,
          walkBob * 0.8
        );
      }

      // Dibujar heroe lider
      const leadHero = heroes[0];
      if (leadHero) {
        drawHeroSprite(
          ctx,
          leadHero.id,
          renderX * TILE_SIZE + 2,
          renderY * TILE_SIZE + 2,
          2,
          walkBob
        );
      }

      ctx.restore();
    }

    // Renderizado de la escena de combate
    function renderBattle(viewW: number, viewH: number): void {
      // Fondo segun zona
      const inCave = playerX >= 20;
      const isIce = chapter === 2;
      const skyColor = inCave
        ? isIce
          ? '#1d3557'
          : '#2b2440'
        : isIce
          ? '#457b9d'
          : '#4ea8de';
      const groundColor = inCave
        ? isIce
          ? '#a8dadc'
          : '#5c5470'
        : isIce
          ? '#caf0f8'
          : '#52b788';

      ctx.fillStyle = skyColor;
      ctx.fillRect(0, 0, viewW, viewH * 0.56);
      ctx.fillStyle = groundColor;
      ctx.fillRect(0, viewH * 0.56, viewW, viewH * 0.44);

      // Decoracion simple de fondo pixel art
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect((i * 110 + 30) % viewW, 24 + (i % 3) * 18, 28, 10);
      }

      const coords = getBattleCoords();
      const unit = Math.max(4, Math.min(7, Math.floor(Math.min(viewW, viewH) / 68)));

      // Dibujar heroes a la izquierda
      heroes.forEach((h, idx) => {
        const hx = coords.heroX - idx * unit * 4 + h.lunge * 26;
        const hy = coords.baseY - unit * 6 + idx * unit * 7;
        const bob = h.hp > 0 ? Math.abs(Math.sin(elapsed * 4 + idx)) * 4 : 0;

        ctx.save();
        if (h.hp <= 0) ctx.globalAlpha = 0.35;
        if (h.hitFlash > 0 && Math.floor(h.hitFlash * 24) % 2 === 0) {
          ctx.globalAlpha = 0.4;
        }
        drawHeroSprite(ctx, h.id, hx, hy, unit, bob);
        ctx.restore();

        // Anillo de escudo si esta defendiendo
        if (h.defending && h.hp > 0) {
          ctx.strokeStyle = '#72efdd';
          ctx.lineWidth = 4;
          ctx.strokeRect(hx - 6, hy - 6, unit * 13, unit * 13);
        }

        // Flecha sobre el heroe activo
        if (!battleBusy && idx === activeHeroIdx && h.hp > 0) {
          const triY = hy - 14 + Math.sin(elapsed * 8) * 4;
          ctx.fillStyle = '#ffd166';
          ctx.fillRect(hx + unit * 4, triY, unit * 4, unit * 2);
          ctx.fillRect(hx + unit * 5, triY + unit * 2, unit * 2, unit);
        }
      });

      // Dibujar enemigo a la derecha
      if (enemy) {
        const eUnit = enemy.isBoss ? unit + 1 : unit;
        const ex = coords.enemyX - eUnit * 7 - enemy.lunge * 28;
        const ey = coords.baseY - eUnit * 6;
        drawEnemySprite(ctx, enemy.kind, ex, ey, eUnit, elapsed, enemy.hitFlash);

        // Barra de vida del enemigo
        const barW = Math.min(200, viewW * 0.36);
        const barX = coords.enemyX - barW / 2;
        const barY = Math.max(16, ey - 38);

        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(barX - 4, barY - 22, barW + 8, 38);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(enemy.name, coords.enemyX, barY - 6);

        ctx.fillStyle = '#334155';
        ctx.fillRect(barX, barY, barW, 12);
        const ratio = Math.max(0, enemy.hp / enemy.maxHp);
        ctx.fillStyle = ratio > 0.4 ? '#52b788' : '#ef476f';
        ctx.fillRect(barX, barY, barW * ratio, 12);
      }

      // Particulas
      for (const p of particles) {
        const alpha = 1 - p.life / p.maxLife;
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
      ctx.globalAlpha = 1;

      // Numeros flotantes de dano y curacion
      ctx.font = '900 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const f of floats) {
        const alpha = 1 - f.life / f.maxLife;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillStyle = '#000000';
        ctx.fillText(f.text, f.x + 2, f.y + 2);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
      }
      ctx.globalAlpha = 1;
    }

    // Bucle principal a 60 fps
    function tick(now: number): void {
      if (finished) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      // Actualizar movimiento en exploracion
      if (phase === 'explore') {
        if (moveProgress < 1) {
          moveProgress = Math.min(1, moveProgress + dt / STEP_DURATION);
          if (moveProgress >= 1) {
            onTileArrived();
          }
        }
        if (phase === 'explore' && moveProgress >= 1) {
          if (heldDir) {
            tryStep(heldDir);
          } else if (pathQueue.length > 0) {
            const nextPos = pathQueue.shift();
            if (nextPos) {
              if (nextPos.x > playerX) tryStep('right');
              else if (nextPos.x < playerX) tryStep('left');
              else if (nextPos.y > playerY) tryStep('down');
              else if (nextPos.y < playerY) tryStep('up');
            }
          }
        }
      }

      // Actualizar animaciones de combate
      for (const h of heroes) {
        h.lunge = Math.max(0, h.lunge - dt * 4);
        h.hitFlash = Math.max(0, h.hitFlash - dt);
      }
      if (enemy) {
        enemy.lunge = Math.max(0, enemy.lunge - dt * 4);
        enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        if (!p) continue;
        p.life += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.life >= p.maxLife) particles.splice(i, 1);
      }

      for (let i = floats.length - 1; i >= 0; i--) {
        const f = floats[i];
        if (!f) continue;
        f.life += dt;
        f.y += f.vy * dt;
        f.vy += 85 * dt;
        if (f.life >= f.maxLife) floats.splice(i, 1);
      }

      const viewW = canvas.clientWidth || 640;
      const viewH = canvas.clientHeight || 360;
      if (phase === 'battle') {
        renderBattle(viewW, viewH);
      } else {
        renderExplore(viewW, viewH);
      }

      rafId = window.requestAnimationFrame(tick);
    }

    function finishGame(result: 'win' | 'lose' | 'quit', items: string[]): void {
      if (finished) return;
      finished = true;
      debugHook('__apolisChapter', null);
      window.cancelAnimationFrame(rafId);
      clearBattleTimers();
      window.removeEventListener('resize', resizeCanvas);
      window.removeEventListener('keydown', onKeyDown);
      overlay.remove();
      resolve({ result, coins, items });
    }

    // Pruebas: lucha contra el jefe con un punto de vida para comprobar el final.
    debugHook('__apolisChapter', {
      boss: () => {
        startBattle(getEnemyTemplate('golem', chapter, true));
        if (enemy) enemy.hp = 1;
      },
      phase: () => phase,
      // Estado de solo lectura para el bot de las pruebas jugadas (tests/e2e).
      state: () => ({
        phase, x: playerX, y: playerY, moving: moveProgress < 1, boss: bossPos, bossDefeated,
        grid, walkable: [...WALKABLE_TILES], npcs: npcs.map((n) => ({ x: n.x, y: n.y })),
        enemy: enemy ? { hp: enemy.hp, maxHp: enemy.maxHp, boss: enemy.isBoss } : null,
        heroes: heroes.map((h) => ({ hp: h.hp, maxHp: h.maxHp, mp: h.mp })), hpPotions, coins,
      }),
    });
    // Arranque del capitulo con la escena inicial
    syncHud();
    triggerStoryScene(0);
    rafId = window.requestAnimationFrame(tick);
  });
}
