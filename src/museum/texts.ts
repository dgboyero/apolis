// Fichas científicas y diálogos de la guía del museo de Apolis

export interface PieceText {
  name: string;
  what: string;
  fun: string;
}

export const PIECE_TEXTS: Record<string, PieceText> = {
  // Minerales y rocas
  coal: {
    name: 'Carbón mineral',
    what: 'Es una roca negra formada por restos de plantas antiguas que quedaron enterradas en pantanos hace cientos de millones de años.',
    fun: 'Está hecho sobre todo de carbono, el mismo elemento que forma los diamantes, pero con sus átomos colocados de forma muy distinta.',
  },
  copper: {
    name: 'Cobre nativo',
    what: 'Es un metal rojizo que a veces aparece puro en la naturaleza, sin mezclarse con otros minerales. Conduce muy bien la electricidad.',
    fun: 'Con el aire y la humedad se cubre de una capa verdosa que lo protege. Por eso muchas estatuas antiguas de cobre se ven verdes.',
  },
  iron: {
    name: 'Mineral de hierro',
    what: 'Esta roca rica en hematites contiene mucho hierro. Al fundirla en hornos especiales se obtiene el metal con el que hacemos acero.',
    fun: 'Aunque parezca gris oscuro, si la rayas deja un polvo rojo. Ese mismo óxido de hierro da al planeta Marte su color rojizo.',
  },
  gold: {
    name: 'Oro',
    what: 'Es un metal amarillo, brillante y muy pesado que se encuentra en pepitas o vetas dentro de la roca. No se oxida nunca.',
    fun: 'Es tan blando y maleable que con un solo gramo de oro se puede estirar un hilo de más de dos kilómetros sin que se rompa.',
  },
  lapis: {
    name: 'Lapislázuli',
    what: 'Es una roca de un azul intenso formada por varios minerales juntos, sobre todo lazurita, con pequeños puntos dorados de pirita.',
    fun: 'Hace siglos se molía hasta hacerlo polvo para fabricar el pigmento azul ultramar, que los pintores guardaban como un tesoro.',
  },
  jasper: {
    name: 'Piedra roja',
    what: 'En realidad es jaspe rojo, una variedad opaca del cuarzo. Su color ladrillo viene de pequeñas cantidades de óxido de hierro.',
    fun: 'Es una piedra muy dura que no deja pasar la luz. En la prehistoria se tallaba para hacer puntas de flecha y herramientas.',
  },
  diamond: {
    name: 'Diamante',
    what: 'Es un mineral hecho de carbono puro, formado a gran profundidad bajo muchísima presión y calor. Sube a la superficie con erupciones.',
    fun: 'Es el mineral natural más duro que existe, con un 10 en la escala de Mohs. Solo otro diamante puede rayar a un diamante.',
  },
  amethyst: {
    name: 'Amatista',
    what: 'Es una variedad violeta del cuarzo que suele crecer en puntas brillantes dentro de cavidades de roca llamadas geodas.',
    fun: 'Su tono morado se debe a diminutas trazas de hierro y a la radiación natural de la Tierra. Si le da mucho sol, puede perder color.',
  },
  moonstone: {
    name: 'Cristal de luna',
    what: 'Su nombre real es piedra de luna, un mineral del grupo de los feldespatos con un brillo suave que recuerda a la luz lunar.',
    fun: 'Al moverla parece que una nube azulada flota en su interior. Ese reflejo nace cuando la luz rebota entre sus capas microscópicas.',
  },
  basalt: {
    name: 'Basalto',
    what: 'Es una roca volcánica oscura y densa que nace cuando la lava fluida se enfría rápido al llegar a la superficie o al fondo del mar.',
    fun: 'Al enfriarse despacio puede agrietarse formando columnas hexagonales casi perfectas, como en la Calzada del Gigante en Irlanda.',
  },
  sandstone: {
    name: 'Arenisca',
    what: 'Es una roca sedimentaria hecha de millones de granos de arena que el agua o el viento acumularon y pegaron durante milenios.',
    fun: 'Sus rayas de colores cuentan la historia del lugar donde se formó, porque cada capa era una antigua playa, duna o fondo de río.',
  },
  ice: {
    name: 'Hielo',
    what: 'Es agua congelada y, aunque sorprenda, el hielo natural cumple todas las reglas científicas para considerarse un mineral.',
    fun: 'Al congelarse, sus moléculas se ordenan dejando huecos entre ellas. Por eso el hielo ocupa más espacio que el agua y flota.',
  },

  // Fósiles
  ammonite: {
    name: 'Amonites',
    what: 'Fue un molusco marino con concha en espiral, pariente lejano de los pulpos y calamares. Desapareció hace unos 66 millones de años.',
    fun: 'Su concha estaba dividida en cámaras con gas y agua para subir o bajar en el mar, igual que hace un submarino moderno.',
  },
  trilobite: {
    name: 'Trilobites',
    what: 'Fue un artrópodo marino con caparazón duro dividido en tres lóbulos. Vivió en los océanos mucho antes de que existieran los dinosaurios.',
    fun: 'Fueron de los primeros animales con ojos complejos. Sus lentes eran de calcita, un mineral transparente.',
  },
  fern: {
    name: 'Helecho fósil',
    what: 'Es la marca petrificada de una hoja de helecho antiguo. Estas plantas cubrían grandes bosques húmedos hace más de 300 millones de años.',
    fun: 'Los helechos no tienen flores ni semillas, sino esporas. Hoy siguen existiendo y se parecen muchísimo a sus parientes fósiles.',
  },
  shark_tooth: {
    name: 'Diente de megalodón',
    what: 'Perteneció a un tiburón gigante ya extinto que surcó los mares hace varios millones de años. Su esqueleto era de cartílago.',
    fun: 'Un solo diente podía superar los 15 centímetros de largo. Como los tiburones cambian de dientes toda su vida, hoy encontramos muchos.',
  },
  amber: {
    name: 'Ámbar con insecto',
    what: 'Es resina de árboles antiguos que se endureció durante millones de años hasta ponerse dura como una piedra, atrapando un insecto en su interior.',
    fun: 'La resina selló al insecto casi sin aire ni humedad, por eso hoy podemos ver hasta sus alas y patas con todo detalle.',
  },
  fossil_fish: {
    name: 'Pez fósil',
    what: 'Es el esqueleto mineralizado de un pez prehistórico que quedó cubierto rápido por lodo fino en el fondo de un lago o un mar.',
    fun: 'A veces el barro conservó hasta las escamas y la última comida del pez. Así los paleontólogos saben qué comía hace millones de años.',
  },
  footprint: {
    name: 'Huella de dinosaurio',
    what: 'Es una icnita, una pisada que un dinosaurio dejó en el barro húmedo y que con el tiempo se rellenó y se convirtió en roca.',
    fun: 'Midiendo la distancia entre varias huellas seguidas, los científicos calculan si el dinosaurio caminaba despacio o iba corriendo.',
  },
  dino_egg: {
    name: 'Huevo de dinosaurio',
    what: 'Es un huevo fosilizado que puso un dinosaurio hace más de 66 millones de años. Su cáscara porosa se llenó de minerales.',
    fun: 'Se han hallado fósiles de dinosaurios sentados sobre su nido, dando calor a los huevos como hacen las aves.',
  },
  coprolite: {
    name: 'Coprolito',
    what: 'Es excremento de un animal prehistórico convertido en piedra. No huele a nada porque toda la materia orgánica se volvió mineral.',
    fun: 'Para los paleontólogos es oro puro: dentro hallan semillas, huesos o escamas que revelan exactamente qué comía cada animal.',
  },
  petrified_wood: {
    name: 'Madera petrificada',
    what: 'Es un tronco antiguo enterrado bajo ceniza o barro donde el agua sustituyó la madera por minerales, célula a célula.',
    fun: 'Pesa como una roca, pero si la miras de cerca todavía se distinguen los anillos de crecimiento y la corteza del árbol original.',
  },
  mammoth_tusk: {
    name: 'Colmillo de mamut',
    what: 'Es un gran diente incisivo curvado de un mamut lanudo, un pariente peludo de los elefantes que vivió en la última Edad de Hielo.',
    fun: 'Igual que los árboles, sus colmillos crecían formando anillos cada año. Así sabemos cuántos años vivió y qué estaciones pasó.',
  },
  horned_skull: {
    name: 'Cráneo con cuernos',
    what: 'Pertenece a un dinosaurio herbívoro con cuernos y escudo óseo, como el Triceratops. Vivió al final del Cretácico.',
    fun: 'Su gola ósea protegía el cuello y quizá servía para reconocerse entre ellos. Su pico curvado cortaba plantas duras con facilidad.',
  },

  // Peces
  sardine: {
    name: 'Sardina',
    what: 'Es un pez marino pequeño y plateado que vive cerca de la superficie. Se alimenta filtrando plancton diminuto del agua.',
    fun: 'Nada en bancos gigantes de miles de peces que giran a la vez. Así confunden a los depredadores y es más difícil atrapar a una.',
  },
  trout: {
    name: 'Trucha',
    what: 'Es un pez de agua dulce que prefiere ríos fríos, limpios y bien oxigenados. Tiene pintas de colores a lo largo del cuerpo.',
    fun: 'Es una gran saltadora: puede impulsarse fuera del agua para atrapar insectos al vuelo o remontar pequeños saltos del río.',
  },
  sunfish: {
    name: 'Pez sol',
    what: 'Es un pez de río de colores vivos con una mancha oscura y roja junto a las branquias. Llegó a Europa desde Norteamérica.',
    fun: 'El macho excava un nido redondo en la arena del fondo con la cola y vigila los huevos con valentía hasta que nacen las crías.',
  },
  bream: {
    name: 'Dorada',
    what: 'Es un pez marino muy común en el Mediterráneo y el Atlántico. Lleva una franja dorada brillante justo entre los ojos.',
    fun: 'Tiene dientes fuertes capaces de aplastar mejillones y cangrejos. Además, muchas empiezan siendo machos y con los años se vuelven hembras.',
  },
  salmon: {
    name: 'Salmón',
    what: 'Es un pez migratorio que nace en ríos de agua dulce, crece durante años en el mar abierto y luego regresa al río para reproducirse.',
    fun: 'Encuentra el río exacto donde nació usando su finísimo olfato para reconocer el olor del agua, y salta cascadas para llegar.',
  },
  carp: {
    name: 'Carpa',
    what: 'Es un pez robusto de agua dulce que vive en lagos y ríos tranquilos. Busca comida removiendo el fondo con sus bigotes táctiles.',
    fun: 'Puede vivir más de 20 años y aguanta aguas con poco oxígeno. En invierno baja su ritmo al mínimo y casi no necesita comer.',
  },
  cod: {
    name: 'Bacalao',
    what: 'Es un pez marino de aguas frías del norte con tres aletas en la espalda y una barbilla en la mandíbula para detectar presas.',
    fun: 'Una sola hembra grande puede poner millones de huevos en una temporada, aunque muy pocos logran llegar a adultos en el océano.',
  },
  icefish: {
    name: 'Pez de hielo',
    what: 'Vive en las aguas heladas de la Antártida, cerca del punto de congelación. Su cuerpo es muy pálido, casi blanco.',
    fun: 'Su sangre es transparente porque no tiene hemoglobina roja. El agua helada lleva mucho oxígeno y su sangre lo transporta disuelto.',
  },
  ocean_sunfish: {
    name: 'Pez luna',
    what: 'Es el pez óseo más pesado del mundo: puede superar los mil kilos. Tiene forma redonda, casi sin cola, y nada en mares templados.',
    fun: 'A veces flota tumbado de lado en la superficie para calentarse al sol y dejar que las aves marinas le quiten los parásitos.',
  },
  golden_star: {
    name: 'Pez estrella dorado',
    what: '¡Te pillé! Este pez es inventado y solo existe en Apolis. Lo pusimos aquí como guiño brillante para los pescadores más curiosos.',
    fun: 'Dato real: las estrellas de mar de verdad no son peces, sino equinodermos. No tienen cerebro ni sangre, y pueden regenerar un brazo.',
  },
};

export const ROOM_INTROS: Record<'minerals' | 'fossils' | 'fish' | 'stickers' | 'trophies', string> = {
  minerals: '¡Bienvenido a la sala de minerales y rocas! Aquí guardamos los tesoros que la Tierra tarda miles o millones de años en fabricar.',
  fossils: 'Entras en la sala de fósiles, nuestra máquina del tiempo. Cada piedra guarda la pista de un ser vivo de hace millones de años.',
  fish: 'Esta es la sala de peces, con especies de ríos, lagos y mares. Fíjate bien en cómo se adapta cada uno al agua donde vive.',
  stickers: '¡Mira cuántas pegatinas! En esta sala celebramos tus descubrimientos favoritos para que recuerdes cada aventura por la aldea.',
  trophies: 'Has llegado a la sala de trofeos. Aquí brillan los gigantes que habéis vencido en equipo. ¡Cada uno tiene su estatua!',
};

export const GUIDE_NAME: string = 'Clara Vega';

export const GUIDE_LINES: {
  hello: string[];
  thanks: string[];
  complete: string[];
  nothing: string[];
} = {
  hello: [
    '¡Hola! Qué alegría verte por el museo. ¿Traes algún hallazgo nuevo?',
    '¡Buenas! Acabo de limpiar las vitrinas por si has encontrado algo curioso.',
    '¡Hola, explorador! Las puertas del museo siempre están abiertas para ti.',
    '¡Qué bien que te pases! Tengo la lupa lista para estudiar tus descubrimientos.',
  ],
  thanks: [
    '¡Muchas gracias! Esta pieza va a quedar genial en su vitrina.',
    '¡Qué hallazgo tan estupendo! Ahora mismo le preparo su cartel científico.',
    '¡Mil gracias por donarla! Así toda la aldea podrá aprender con ella.',
    '¡Fantástico! Me encanta ver cómo crece la colección gracias a ti.',
    '¡Menuda joya has traído! La guardaré con mucho cuidado en el museo.',
  ],
  complete: [
    '¡Increíble, has completado toda la sala! Eres un científico de primera.',
    '¡Enhorabuena! No falta ni una sola pieza en esta sala. ¡Qué gran trabajo!',
    '¡Sala completa! Gracias a tu curiosidad, el museo brilla como nunca.',
  ],
  nothing: [
    'Hoy no traes piezas nuevas. Prueba a picar rocas en las cuevas o la montaña.',
    'De momento ya tenemos todo lo que llevas. ¿Has probado a pescar en ríos o en el mar?',
    'No hay novedades en tu mochila, pero seguro que cavando en la tierra aparece algún fósil.',
  ],
};
