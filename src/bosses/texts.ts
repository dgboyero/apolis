import type { GiantId } from './types';

export interface GiantText {
  name: string;
  emoji: string;
  where: string;
  wake: string[];
  phase: string[];
  taunts: string[];
  tired: string[];
  defeat: string;
  trophy: string;
  cape: string;
  sticker: string;
  hint: string;
}

// Textos, diálogos y premios de los seis gigantes de bloques
export const GIANT_TEXTS: Record<GiantId, GiantText> = {
  fire: {
    name: 'Brasón el Volcánico',
    emoji: '🌋',
    where: 'Vive entre rocas calientes en el Mundo de Fuego.',
    wake: [
      '¡Uaaah! ¿Quién ha despertado mi siesta de brasas? 🌋',
      '¡Chispas! Mis bloques de lava están listos para jugar.',
      '¡A ver si aguantáis mi calor de volcán! 🔥',
    ],
    phase: [
      '¡Me estoy calentando de verdad y ahora brillo mucho más! 🔥',
      '¡Uy, qué cosquillas! Ahora veréis mis brasas a tope.',
    ],
    taunts: [
      '¡Cuidado con el suelo que quema un poquito! 🔥',
      '¡Soy una estufa gigante con patas de roca!',
      '¡Salta, salta, que mis chispas hacen cosquillas! ✨',
      '¡Mis rodillas de lava son durísimas, probad juntos!',
      '¡Qué bien huele hoy a piedra tostada! 🌋',
    ],
    tired: [
      '¡Uf, me he quedado sin chispas por un momento! 😮‍💨',
      '¡Ay, mis rodillas calientes necesitan un respiro!',
      'Me arrodillo un segundo para coger aire fresquito.',
    ],
    defeat: '¡Bostezo volcánico! Se encoge en una piedrecita tibia y rueda feliz a dormir. 🌋💤',
    trophy: 'Minivolcán de Brasas',
    cape: 'Capa de Chispa Viva',
    sticker: 'Brasa Feliz',
    hint: 'Romped sus escudos a la vez y esquivad los círculos de lava. Cuando se arrodille, golpead su núcleo brillante.',
  },
  ice: {
    name: 'Tiritón el Nevado',
    emoji: '❄️',
    where: 'Descansa bajo la nieve del Mundo de Hielo.',
    wake: [
      '¡Brrr! ¿Habéis venido a hacer una guerra de bolas? ❄️',
      '¡Crujido helado! Me despierto con ganas de patinar.',
      '¡Hola, peques! A ver quién aguanta mi brisa polar. ⛄',
    ],
    phase: [
      '¡Vaya, qué bien jugáis! Ahora brilla mi hielo por todas partes. ❄️',
      '¡Achis! Me he enfadado un poquito y soplo más fuerte.',
    ],
    taunts: [
      '¡Cuidado que el suelo resbala un montón! ⛸️',
      '¡Os voy a lanzar una ducha de copos suaves! ❄️',
      '¡Qué frío más rico hace hoy en mi arena!',
      '¡Mi espalda está helada, ni se os ocurra tocarla!',
      '¡Brrr, qué rápido os movéis para ser tan pequeños! ⛄',
    ],
    tired: [
      '¡Uf, casi me derrito de tanto saltar! 💦',
      '¡Me tiemblan las rodillas de hielo, un descanso porfa!',
      'Necesito un segundo en el suelo para enfriarme. ❄️',
    ],
    defeat: '¡Qué sueño más fresquito! Se vuelve una bola de nieve y patina alegre hacia casa. ⛄💤',
    trophy: 'Bola de Nieve Eterna',
    cape: 'Capa de Copo Suave',
    sticker: 'Copito Saltarín',
    hint: 'Uno le llama la atención y el otro golpea su espalda helada. ¡Atentos a los círculos rojos del suelo!',
  },
  sky: {
    name: 'Nubarrón el Alado',
    emoji: '☁️',
    where: 'Flota sobre las nubes en las Islas del Cielo.',
    wake: [
      '¡Fiuuu! Qué viento más bueno para jugar allá arriba. ☁️',
      '¡Aleteo sorpresa! Mis alas pequeñas también hacen cosquillas.',
      '¡Bienvenidos a las nubes, a ver si me alcanzáis! 🌤️',
    ],
    phase: [
      '¡Ahora soplo más fuerte y mis bloques celestes brillan! ☁️',
      '¡Eh, eso ha estado genial! Subo un poco el viento.',
    ],
    taunts: [
      '¡A que no me pilláis con estos saltitos! 🌤️',
      '¡Mis alitas son chiquitinas pero mueven mucha brisa!',
      '¡Cuidado abajo que cae un pisotón de nube! ☁️',
      '¡Desde aquí arriba parecéis hormiguitas muy simpáticas!',
      '¡Soplo, soplo y os despeino el flequillo! 💨',
    ],
    tired: [
      '¡Ufff, aletear tanto cansa muchísimo! 😮‍💨',
      'Bajo a la nube un ratito para descansar las alas.',
      '¡Mis rodillas celestes piden una pausa rápida! ☁️',
    ],
    defeat: '¡Bostezo de algodón! Se hace una nubecita diminuta y se va flotando con el viento. ☁️💤',
    trophy: 'Veleta de Nube Azul',
    cape: 'Capa de Brisa Alta',
    sticker: 'Nubecita Alada',
    hint: 'Golpead sus dos rodillas a la vez cuando baje al suelo. Esquivad sus pisotones de viento antes de atacar.',
  },
  sweet: {
    name: 'Turronazo el Dulce',
    emoji: '🍪',
    where: 'Hornea galletas gigantes en el Mundo Dulce.',
    wake: [
      '¡Jo, jo, crujido! ¿Alguien ha pedido merienda gigante? 🍪',
      '¡Hola, golosos! Mis bloques de galleta están recién horneados.',
      '¡A jugar entre caramelos, nata y glaseado! 🍬',
    ],
    phase: [
      '¡Se me sube el azúcar y ahora brillo como un caramelo! 🍬',
      '¡Uy, qué migas! Me pongo serio pero con sabor a fresa.',
    ],
    taunts: [
      '¡Cuidado con las gotas de glaseado pegajoso! 🧁',
      '¡Soy crujiente por fuera y blandito por dentro! 🍪',
      '¡No me mordáis los talones, que me da risa!',
      '¡Lluvia de caramelos, apartaos del círculo rojo! 🍬',
      '¡Huelo a canela y a galleta recién hecha! ✨',
    ],
    tired: [
      '¡Ay, me ha dado un empacho de tanto bailar! 🍪',
      'Me arrodillo un poco, que se me sueltan las migas.',
      '¡Qué cansancio más dulce, necesito un respiro! 😮‍💨',
    ],
    defeat: '¡Qué siesta más rica! Se encoge en una galletita redonda y rueda feliz hacia su horno. 🍪💤',
    trophy: 'Casita de Galleta',
    cape: 'Capa de Glaseado',
    sticker: 'Galleta Glaseada',
    hint: 'Trabajad juntos para romper sus escudos de caramelo. Cuando se canse, atacad rápido su núcleo de azúcar.',
  },
  shadow: {
    name: 'Calabacín el Travieso',
    emoji: '🎃',
    where: 'Juega entre farolillos naranjas en el Mundo Sombrío.',
    wake: [
      '¡Buuu! Es broma, solo quiero jugar al escondite. 🎃',
      '¡Jiji! Mis farolillos de bloques ya están encendidos.',
      '¡Hola, valientes! ¿Listos para unas risas en la sombra? 🏮',
    ],
    phase: [
      '¡Oh, qué buen equipo! Enciendo todas mis luces traviesas. 🎃',
      '¡Me toca sorprenderos con más brillos en mi armadura!',
    ],
    taunts: [
      '¡Uh, qué sustito más pequeñito os voy a dar! 🎃',
      '¡Cuidado que mis calabazas botan como pelotas!',
      '¡Si me distraes por delante, no veo por detrás! 🏮',
      '¡Jiji, no os piséis los cordones en la oscuridad!',
      '¡Soy el gigante más bromista de todo Apolis! ✨',
    ],
    tired: [
      '¡Jiji, me duele la tripa de tanto reírme! 🎃',
      '¡Un momento, que se me tuerce el sombrero de calabaza!',
      'Me arrodillo un segundo para ajustar mis farolillos. 🏮',
    ],
    defeat: '¡Qué risa más cansada! Se vuelve una calabacita dormilona y se va botando a su huerto. 🎃💤',
    trophy: 'Farolillo Risueño',
    cape: 'Capa de Farolillo',
    sticker: 'Calabaza Traviesa',
    hint: 'Usa el botón de distraer para que mire hacia ti. Así tu compañero podrá golpearle la espalda brillante.',
  },
  moon: {
    name: 'Lunero el Dormilón',
    emoji: '🌕',
    where: 'Baja al prado solo en noches de luna llena.',
    wake: [
      '¡Hola, amigos nocturnos! He bajado a saludar un ratito. 🌕',
      '¡Qué prado tan bonito tenéis bajo la luna llena! ✨',
      '¡Jugamos una partida rápida antes de que salga el sol?',
    ],
    phase: [
      '¡Mis piedras lunares brillan más fuerte que nunca! 🌕',
      '¡Qué energía tenéis de noche! Ahora os enseño mi brillo.',
    ],
    taunts: [
      '¡Salto ligero como si pesara una pluma lunar! 🌙',
      '¡Cuidado con los cráteres brillantes en el suelo! ✨',
      '¡Me encanta visitar vuestra granja en luna llena!',
      '¡Golpead mis escudos juntos si queréis verme bostezar! 🌕',
      '¡Qué silencio tan agradable para echar una partida!',
    ],
    tired: [
      '¡Uaaah! Me está entrando el sueño de medianoche. 🌙',
      'Apoyo la rodilla un momento para mirar las estrellas.',
      '¡Qué bien jugáis, ya casi me voy a la cama! 💤',
    ],
    defeat: '¡Buenas noches, granjeros! Se encoge en una piedrecita plateada y sube flotando hacia la luna. 🌕💤',
    trophy: 'Lámpara de Luna Llena',
    cape: 'Capa de Polvo Lunar',
    sticker: 'Luna Dormilona',
    hint: 'Aparece solo en noches de luna llena. Combinad escudos a la vez, distracciones y golpes al núcleo.',
  },
};

// Nombre del pequeño robot de bloques que ayuda al jugar solo
export const HELPER_NAME: string = 'Cubi';

// Frases del compañerito robot durante el combate
export const HELPER_LINES: {
  hello: string[];
  countdown: string[];
  distract: string[];
  cheer: string[];
  bonk: string[];
  win: string[];
} = {
  hello: [
    '¡Bip, bip! Soy Cubi y hoy lucho en tu equipo. 🤖',
    '¡Aquí llega Cubi! Juntos podemos con cualquier gigante. ✨',
    '¡Mis bloques están listos, vamos a por él juntos! 🤖',
  ],
  countdown: [
    '¡Prepárate! Golpeamos su escudo a la de tres. 🤖',
    '¡Una, dos y tres, dale al escudo conmigo! ⚡',
    '¡Ahora juntos! A la de tres rompemos ese escudo.',
  ],
  distract: [
    '¡Eh, gigantón, mírame a mí! ¡Atácale por la espalda! 🤖',
    '¡Por aquí, grandullón! ¡Aprovecha ahora su espalda brillante!',
    '¡Bip, bip, aquí estoy! ¡Corre detrás de él! ✨',
  ],
  cheer: [
    '¡Qué golpe tan bueno, sigue así! ⭐',
    '¡Hacemos un equipo increíble, vamos a por todas! 🤖',
    '¡Genial! Ya casi lo tenemos cansado del todo.',
    '¡Así se esquiva, eres rapidísimo! ✨',
  ],
  bonk: [
    '¡Clonk! Me ha dado un toque pero solo me da cosquillas. 🤖',
    '¡Boing! He rebotado como una pelota de bloques.',
    '¡Uy, qué golpecito! Me levanto en medio segundo. ✨',
  ],
  win: [
    '¡Lo conseguimos! ¡Choca esos cinco de bloque! 🤖🎉',
    '¡Bip, bip, hurra! Qué partidaza hemos hecho juntos.',
    '¡Victoria en equipo! El gigante ya se va a dormir feliz. 🏆',
  ],
};

// Consejos rápidos en pantalla durante la batalla
export const FIGHT_TIPS: {
  shields: string[];
  partner: string[];
  core: string[];
  back: string[];
  dodge: string[];
  distract: string[];
} = {
  shields: [
    '¡Golpead los escudos de sus rodillas los dos a la vez! 🛡️',
    'Un escudo solo no basta: atacad ambos al mismo tiempo.',
  ],
  partner: [
    '¡Casi! Espera a tu compañero para golpear el escudo juntos. 🤝',
    'Faltó tu amigo: avisad y dadle al escudo a la vez.',
    '¡Golpead juntos! Un solo golpe no rompe el escudo. 🛡️',
  ],
  core: [
    '¡El núcleo brilla! ¡Golpeadlo ahora que está de rodillas! ✨',
    '¡Está cansado! Atacad todos su núcleo brillante ahora.',
  ],
  back: [
    '¡Mira a tu amigo! ¡La espalda del gigante brilla, golpéala! ⚡',
    'El gigante mira al otro lado: ¡ataca su espalda brillante!',
  ],
  dodge: [
    '¡Fuera del círculo rojo, que va a caer un golpe! 🔴',
    '¡Salta lejos de la marca roja del suelo! 💨',
    '¡Cuidado! Aléjate del círculo rojo antes de que golpee.',
  ],
  distract: [
    'Pulsa «Eh, aquí» para que te mire y tu amigo ataque detrás. 📣',
    'Usa «Eh, aquí» para distraerlo mientras tu compañero le da por detrás.',
  ],
};

// Avisos al anochecer cuando llega la noche de luna llena
export const MOON_EVE: string[] = [
  'David: ¡Ojo, hay luna llena! Si baja el gigante lunar, no le prestéis mi tractor. 🌕',
  'Juncal: Esta noche hay luna llena, cariño. ¡Prepara tu equipo para saludar al gigante lunar! ✨',
  'David: ¡Mirad qué lunaza! Hoy baja el gigante de piedra y toca demostrar quién manda. 😄',
  'Juncal: Qué bonita está la luna llena hoy. ¡Avisad a todos que baja el gigante lunar! 🌙',
];

// Felicitaciones al vencer a un gigante
export const REWARD_LINES: string[] = [
  '¡Bravo, equipo! Todos los que habéis luchado os lleváis premio. 🏆',
  '¡Menuda victoria! El gigante se va a dormir y deja regalos para todos. 🎉',
  '¡Choca esos cinco! Habéis jugado genial juntos y hay premio para cada uno. ⭐',
  '¡Fantástico trabajo en equipo! Ya podéis recoger vuestro trofeo y capa nueva. 🎁',
];
