// Textos, diálogos y paletas de decoración para las cuatro fiestas de Apolis

export type FestId = 'spring' | 'summer' | 'autumn' | 'winter';

export interface GameText {
  title: string;
  emoji: string;
  howTo: string;
}

export interface FestText {
  name: string;
  emoji: string;
  calendar: string;
  eveDavid: string[];
  eveJuncal: string[];
  dayDavid: string[];
  dayJuncal: string[];
  games: Record<string, GameText>;
  win: string[];
  tryAgain: string[];
  decor: {
    lights: number[];
    flags: number[];
    stall: number[];
    accent: number[];
  };
  stalls: string[];
}

export const FEST_TEXTS: Record<FestId, FestText> = {
  spring: {
    name: 'Feria de las flores',
    emoji: '🌸',
    calendar: '🌸 La aldea se llena de flores, cosechas y huevos escondidos.',
    eveDavid: [
      'Mañana es la Feria de las flores, ¡no te duermas en los laureles! 🌸',
      'Prepara tu mejor cosecha para mañana o los jueces se reirán un rato. 😄',
      'Mañana toca buscar huevos de colores, así que abre bien esos ojos. 🥚',
      'Ve recogiendo tu huerto hoy que mañana llega la Feria de las flores. 🌷',
    ],
    eveJuncal: [
      'Mañana es la Feria de las flores, ¡te guardaré un ramo precioso! 💐',
      'Qué ilusión, mañana celebramos la fiesta de primavera con flores y sorpresas. 🌸',
      'Trae tus frutos más bonitos mañana y te daré un abrazo enorme. 🍓',
      'He preparado galletas de miel para mañana en la Feria de las flores. 🍯',
    ],
    dayDavid: [
      '¡Venga, a la plaza! Demuestra que tu cosecha es la mejor del pueblo. 🏆',
      'Si encuentras más huevos que yo hoy, te invito a un zumo fresco. 🥚',
      'Deja las herramientas un rato y apúntate a los juegos de primavera. 🌸',
      'Los jueces ya esperan en el puesto, ¡no llegues tarde con tus plantas! 🥕',
    ],
    dayJuncal: [
      '¡Feliz Feria de las flores! Toma una flor y ven a jugar conmigo. 🌼',
      'Los huevos de colores brillan por toda la aldea, ¡corre a buscarlos! 🌈',
      'Enséñales tu cosecha a los jueces, seguro que les encanta tu esfuerzo. 🌷',
      'Qué bonita está la plaza hoy, disfruta de los puestos y los premios. 🎁',
    ],
    games: {
      harvest: {
        title: 'Concurso de cosecha',
        emoji: '🥕',
        howTo: 'Elige tus mejores frutos y preséntalos ante los jueces. Cuanta más calidad tengan, más puntos ganarás.',
      },
      eggs: {
        title: 'Búsqueda de huevos',
        emoji: '🥚',
        howTo: 'Recorre la aldea buscando huevos pintados antes de que acabe el tiempo. Mira bien detrás de los árboles y casas.',
      },
    },
    win: [
      '¡Menuda victoria primaveral! Esta medalla brilla más que el sol. 🏅',
      '¡Bravo! Has sido la estrella de la Feria de las flores. 🌸',
      '¡Qué campeón! Todo el pueblo aplaude tu gran jugada de hoy. 👏',
      '¡Medalla merecida! Tu esfuerzo en la feria ha dado grandes frutos. 🏆',
    ],
    tryAgain: [
      '¡Casi lo logras! Respira hondo y vuelve a intentarlo ahora mismo. 🌼',
      'No pasa nada, lo importante es divertirse en la feria primaveral. 🌸',
      '¡Buen intento! Seguro que en la siguiente ronda te llevas medalla. 💪',
    ],
    decor: {
      lights: [0xffb7c5, 0xfff1a8, 0xb5ead7, 0xffdac1, 0xe2f0cb],
      flags: [0xff6f91, 0xffc75f, 0x84d2c5, 0xb388eb, 0x90be6d],
      stall: [0xfff5e4, 0xff8fab],
      accent: [0x52b788, 0xffd166],
    },
    stalls: ['🌷 Flores', '🍓 Fruta', '🍯 Miel', '🧁 Bollos'],
  },
  summer: {
    name: 'Fiesta del mar',
    emoji: '🌊',
    calendar: '🌊 Día de playa con torneo de pesca y carrera de barcas.',
    eveDavid: [
      'Mañana es la Fiesta del mar, ¡prepara la caña y no te mojes! 🎣',
      'Ve practicando con los remos que mañana hay carrera de barcas. 🚣',
      'Mañana el sol pegará fuerte, así que ponte gorra antes de bajar. 🧢',
      'En la Fiesta del mar de mañana veremos quién pesca más rápido. 🐟',
    ],
    eveJuncal: [
      'Mañana es la Fiesta del mar, ¡te he preparado un sombrero nuevo! 👒',
      'Qué ganas de ver las barcas de colores mañana junto a la orilla. ⛵',
      'Mañana llevaré helados frescos para todos después del torneo de pesca. 🍦',
      'Descansa bien esta noche que mañana nos espera un día marinero genial. 🌊',
    ],
    dayDavid: [
      '¡Al agua patos! El torneo de pesca empieza ya en el muelle. 🎣',
      'Sube a tu barca y demuestra que remas más rápido que nadie. 🚣',
      'A ver si pescas algo grande hoy y no una bota vieja. 🥾',
      '¡Venga, campeón! La brisa del mar es perfecta para ganar hoy. 🌊',
    ],
    dayJuncal: [
      '¡Feliz Fiesta del mar! Pasa por mi puesto a por un helado. 🍦',
      'Las olas brillan muchísimo hoy, ven a correr con las barcas. ⛵',
      'Te he guardado una caña estupenda para el torneo de pesca. 🐟',
      'Disfruta del verano en la aldea y llévate un recuerdo marinero. 🐚',
    ],
    games: {
      fishing: {
        title: 'Torneo de pesca',
        emoji: '🎣',
        howTo: 'Lanza el anzuelo al agua y recoge todos los peces que puedas. Vigila el cronómetro para sumar la mayor puntuación.',
      },
      boats: {
        title: 'Carrera de barcas',
        emoji: '⛵',
        howTo: 'Dirige tu barca entre las boyas sin chocar con las rocas. Cruza la meta antes que los demás para ganar.',
      },
    },
    win: [
      '¡Menudo marinero! Te llevas la medalla de la Fiesta del mar. 🏅',
      '¡Fantástico! Has dominado las olas como un auténtico capitán hoy. ⛵',
      '¡Vaya puntería y rapidez! El premio veraniego es todo tuyo. 🏆',
      '¡Chapó! Ni las gaviotas se creen lo bien que has jugado. 🌊',
    ],
    tryAgain: [
      '¡Buen chapuzón! Seca los remos y prueba otra ronda ahora mismo. 🚣',
      'Los peces eran muy listos esta vez, ¡vuelve a intentarlo! 🐟',
      '¡Ánimo! La próxima carrera seguro que cruzas la meta primero. 🌊',
    ],
    decor: {
      lights: [0x00d2ff, 0xffe066, 0xff7b54, 0x72efdd, 0xffffff],
      flags: [0x0096c7, 0xffb703, 0xfb8500, 0x48cae4, 0xff595e],
      stall: [0xffffff, 0x00b4d8],
      accent: [0xffc300, 0xff6b6b],
    },
    stalls: ['🍦 Helados', '🍋 Limonada', '🐚 Conchas', '🐟 Pescado'],
  },
  autumn: {
    name: 'Feria de la cosecha y Halloween',
    emoji: '🎃',
    calendar: '🎃 Calabazas gigantes, una casa misteriosa y lluvia de caramelos.',
    eveDavid: [
      'Mañana es la Feria de la cosecha y Halloween, ¡prepara tus sustos! 🎃',
      'Riega bien esa calabaza hoy si quieres ganar el concurso mañana. 🍂',
      'Mañana nos esperan caramelos por toda la aldea, ¡no comas demasiados! 🍬',
      'A ver si mañana te atreves a entrar en la casa misteriosa. 👻',
    ],
    eveJuncal: [
      'Mañana llega la Feria de la cosecha y Halloween, ¡qué emocionante! 🎃',
      'Te estoy cosiendo una capa chulísima para la fiesta de mañana. 🧙',
      'He comprado bolsas llenas de caramelos para repartir mañana por la aldea. 🍬',
      'Mañana olerá a castañas asadas y calabaza dulce en toda la plaza. 🌰',
    ],
    dayDavid: [
      '¡Buu! ¿Te has asustado? Venga, vamos a ver esas calabazas gigantes. 🎃',
      'Corre a recoger caramelos antes de que los vecinos acaben con todos. 🍬',
      'La casa del miedo es muy divertida, ¡demuestra que eres valiente! 👻',
      'Hoy la aldea parece de cuento, aprovecha y juega a todo. 🍂',
    ],
    dayJuncal: [
      '¡Feliz fiesta de otoño! Toma un puñado de caramelos para empezar. 🍬',
      'Qué calabazas tan enormes han traído hoy, ven a admirarlas conmigo. 🎃',
      'No tengas miedo de la casa misteriosa, dentro hay risas y premios. 👻',
      'Abrígate un poquito con tu bufanda y disfruta de la feria otoñal. 🧣',
    ],
    games: {
      pumpkin: {
        title: 'Calabazas gigantes',
        emoji: '🎃',
        howTo: 'Presenta tu calabaza más grande y pesada en la báscula de la plaza. Cuanto más pese, mejor puesto conseguirás.',
      },
      spooky: {
        title: 'Casa del miedo',
        emoji: '👻',
        howTo: 'Cruza las salas encantadas esquivando sustos graciosos hasta encontrar la salida. Si llegas rápido, ganarás un premio.',
      },
      candy: {
        title: 'Lluvia de caramelos',
        emoji: '🍬',
        howTo: 'Explora los rincones de la aldea recogiendo todos los caramelos escondidos. Llena tu cesta antes de que suene la campana.',
      },
    },
    win: [
      '¡Qué susto de alegría! Esta medalla de otoño es tuya. 🏅',
      '¡Eres muy valiente! Has arrasado en la fiesta de Halloween. 🎃',
      '¡Increíble! Te has ganado el aplauso de todos los fantasmas simpáticos. 👻',
      '¡Dulce victoria! Tu cesta brilla con este gran premio otoñal. 🏆',
    ],
    tryAgain: [
      '¡No te rindas! Los sustos dan risa cuando lo intentas otra vez. 👻',
      '¡Buen esfuerzo! Toma un caramelo y vuelve a probar suerte ahora. 🍬',
      'Casi lo consigues, seguro que en la próxima ronda ganas medalla. 🎃',
    ],
    decor: {
      lights: [0xff7518, 0x9d4edd, 0xffd166, 0x70e000, 0xff9f1c],
      flags: [0xf77f00, 0x7b2cbf, 0x2b2d42, 0xfcbf49, 0xd62828],
      stall: [0x3c096c, 0xff7518],
      accent: [0x80ed99, 0xffd166],
    },
    stalls: ['🍬 Caramelos', '🌰 Castañas', '🎃 Calabazas', '🥧 Tartas'],
  },
  winter: {
    name: 'Fiesta de las luces',
    emoji: '❄️',
    calendar: '❄️ Nieve, árbol gigante para decorar y regalos para todos.',
    eveDavid: [
      'Mañana es la Fiesta de las luces, ¡prepara guantes para la nieve! 🧤',
      'Ve practicando tu puntería que mañana hay guerra de bolas de nieve. ⛄',
      'Mañana pondremos adornos en el árbol gigante, ¡no te olvides ninguno! 🎄',
      'Envuelve bien tu regalo hoy para el intercambio de mañana en la plaza. 🎁',
    ],
    eveJuncal: [
      'Mañana es la Fiesta de las luces, ¡te he tejido una bufanda! 🧣',
      'Qué bonito quedará el árbol gigante mañana con los adornos de todos. 🎄',
      'Mañana tendremos chocolate caliente para entrar en calor tras jugar en nieve. ☕',
      'Prepara un detalle bonito para mañana, a los vecinos les hará ilusión. 🎁',
    ],
    dayDavid: [
      '¡Cuidado que vuela una bola de nieve! Únete ya a tu equipo. ❄️',
      'Coge adornos y ayuda a dejar el árbol gigante lleno de brillo. 🎄',
      'Pásate por el intercambio de regalos y descubre qué sorpresa te toca. 🎁',
      'Hace fresquito, así que corre a jugar para entrar en calor pronto. ⛄',
    ],
    dayJuncal: [
      '¡Feliz Fiesta de las luces! Toma un chocolate caliente antes de jugar. ☕',
      'Las luces de la aldea parecen estrellas, ven a decorar el árbol. ✨',
      'Aquí tienes un regalo sorpresa para cambiar con tus vecinos favoritos. 🎁',
      'Abrígate bien y pásalo en grande en la batalla de nieve. ❄️',
    ],
    games: {
      snowball: {
        title: 'Guerra de nieve',
        emoji: '⛄',
        howTo: 'Lanza bolas de nieve al equipo rival y esquiva sus disparos. El equipo con más aciertos al final gana.',
      },
      tree: {
        title: 'Árbol gigante',
        emoji: '🎄',
        howTo: 'Recoge estrellas y bolas brillantes y llévalas al gran árbol de la plaza. Entre todos lo dejaremos iluminado.',
      },
      gifts: {
        title: 'Cambio de regalos',
        emoji: '🎁',
        howTo: 'Entrega un regalo a un vecino de la aldea para recibir una sorpresa. Habla con varios para coleccionar detalles únicos.',
      },
    },
    win: [
      '¡Qué brillo invernal! Esta medalla reluce como el gran árbol. 🏅',
      '¡Victoria helada! Has sido el alma de la Fiesta de las luces. ✨',
      '¡Enhorabuena! Tu equipo y toda la aldea celebran tu gran triunfo. 🏆',
      '¡Magnífico! Ni el frío puede frenar tu energía en estos juegos. ❄️',
    ],
    tryAgain: [
      '¡Qué divertido! Sacúdete la nieve y vuelve a intentarlo otra vez. ⛄',
      '¡Buen juego! Toma un sorbo de chocolate y prueba una nueva ronda. ☕',
      'Casi lo consigues, en la siguiente partida brillarás aún más fuerte. ✨',
    ],
    decor: {
      lights: [0xfff3b0, 0x90e0ef, 0xffadad, 0xcaffbf, 0xffffff],
      flags: [0xd62828, 0x1d3557, 0x2a9d8f, 0xe9c46a, 0xa8dadc],
      stall: [0x1d3557, 0xf1faee],
      accent: [0xffd166, 0xe63946],
    },
    stalls: ['☕ Chocolate', '🍪 Galletas', '🧣 Bufandas', '✨ Adornos'],
  },
};

export const JUDGES: Array<{ name: string; emoji: string }> = [
  { name: 'Doña Carmen', emoji: '👩‍🌾' },
  { name: 'Don Mateo', emoji: '👨‍🍳' },
  { name: 'Berta la botánica', emoji: '🧑‍🔬' },
];

export const JUDGE_LINES: { low: string[]; mid: string[]; high: string[] } = {
  low: [
    'A esta cosecha le falta un poco más de sol y cariño. 🌱',
    'Está algo pequeñita todavía, pero con práctica crecerá mucho mejor. 🥕',
    'Buen comienzo en el huerto, la próxima vez brillará mucho más. 💧',
    'Tiene buen color, aunque hoy otros frutos han salido más grandes. 🍃',
  ],
  mid: [
    '¡Qué buena pinta tiene! Se nota que cuidas muy bien tu huerto. 🍅',
    'Huele de maravilla y tiene un sabor dulce muy rico. 🍓',
    'Una cosecha estupenda, digna de la mejor mesa de la aldea. 🧺',
    '¡Buen trabajo! Tus plantas están sanas, frescas y llenas de color. 🌻',
  ],
  high: [
    '¡Asombroso! Nunca había visto una cosecha tan perfecta y brillante. 🌟',
    '¡Una obra maestra del huerto! Merece la puntuación más alta hoy. 🏆',
    '¡Qué sabor tan increíble! Eres un auténtico genio de la granja. 👑',
    '¡Sin palabras! Esta cosecha es la joya de toda la feria. ✨',
  ],
};

export const GIFT_THANKS: string[] = [
  '¡Muchas gracias por este detalle! Toma este regalo mío para ti. 🎁',
  '¡Qué ilusión me hace tu regalo! Aquí tienes una sorpresa a cambio. ✨',
  '¡Me encanta lo que me traes! Guárdate este paquete tan especial. 🎀',
  '¡Eres muy amable! Gracias por acordarte de mí, toma mi regalo. ❄️',
  '¡Qué alegría recibir esto! Te cambio mi regalo con mucho cariño. 🎄',
];

export const TEAM_NAMES: [string, string] = ['Equipo Azul', 'Equipo Rojo'];
