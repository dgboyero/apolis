# Mundos (v0.9)

## Coordenadas
- Contrato: src/world/gen/ChunkGen.ts. Trozos de 16 x 64 x 16. Mundo principal de x y z entre -384 y 640. El núcleo antiguo (0..255) sigue igual: aldea, mazmorras viejas, temporada y portales de capítulos.
- Dimensiones en bandas lejanas del mismo World: x alrededor de d * 8192 (1 Fuego, 2 Hielo, 3 Islas del Cielo, 4 Mundo Dulce, 5 Mundo Sombrío), 512 x 512. `dimAt(x)` dice en cuál estás. Viajar es teletransportar (src/dims/DimensionManager.ts).

## Generación
- src/world/gen/WorldGens.ts une todo: OverworldGen (biomas), StructurePlacer (estructuras por plantillas en rejilla de 96), portales fijos (src/dims/WorldDimensions.ts) y los generadores de dimensión (src/world/gen/Dimensions.ts). `gensFor(seed)` se pasa a `new World(seed, gens)` y a `world.reset`.
- Estructuras: Templates.ts (castillos de tres tamaños con foso y salón del trono, pirámide con trampas, castillo de hielo, templo de la selva, barco pirata, aldeas de pradera, desierto, nieve y selva, mazmorras). Cada `Placement` lleva `id`, `kind`, caja (`x, y, z, sx, sy, sz`), `chests` con tipo de botín (Loot.ts) y `spawns` (monster, boss, helper, villager, trader).

## Guardado y red
- Base: lo determinista por semilla (aldea, estructuras antiguas, temporada, portales de capítulos) se construye entre `world.beginBaseline()` y `world.endBaseline()` en anfitrión e invitado.
- Diferencia: `world.exportDiff()` (cambios del jugador por regiones de 8 x 8 trozos) e `importDiff(bytes)`. Es lo que va en SaveData.world (ranura 'mundo1024'), en la nube (src/online/, comprimido) y por red al invitado. Un guardado familiar compartido debe usar lo mismo: semilla + `exportDiff()`, y al cargar `world.reset(seed, gensFor(seed))`, `importDiff`, y montar la partida (la base se rehace sola).
- Listeners de `world.onChange`: el aviso global llega con y = -1.

## Enganches para minijuegos
- src/world/WorldHooks.ts, instancia `worldHooks` en main.ts (en `?debug` está en `window.__apolis.worldHooks`).
- `worldHooks.onEnterStructure(({ placement, dim }) => ...)`: se dispara una vez al entrar en la caja de una estructura del mundo principal. `placement.kind` vale 'castle_small', 'castle_medium', 'castle_big', 'pyramid', 'ice_castle', 'jungle_temple', 'pirate_ship', 'dungeon' o 'village_*'. `placement.spawns` trae el punto 'boss' (salón del trono o sala del tesoro) y `placement.chests` los cofres. También se emite `window` 'apolis-structure' con el mismo detalle.
- `worldHooks.onEnterDimension((dim, previous) => ...)`: al cambiar de dimensión.
- Jefes de dimensión: `currentGens(seed).dims.bossSpawns()` (ya se pasan a Bosses). Lugares por dimensión: `currentGens(seed).dims.places(dim)`.
- Llaves de dimensión en los cofres: 'key_fire', 'key_ice', 'key_sky', 'key_sweet', 'key_shadow'. Activan un marco de portal construido (4 x 5 de PortalFrame, src/dims/Portals.ts).
- Aventuras encadenadas (minijuego 'aventura', src/mini/aventura/ y datos en src/quest/QuestChain.ts): botón «Entrar en la aventura» al entrar en castillos, pirámides, templos, barcos, castillos de hielo y mazmorras y al llegar a una dimensión (main reenvía onEnterDimension al evento window 'apolis-dimension'). Cinco salas: entrada con objetos, cofre con llave y puerta, saltos (Platformer con pista propia), guardián (lucha clásica o de energía con el escenario de su dimensión) y portal a la siguiente aventura de la cadena. La bolsa se entrega al volver al mundo. Progreso en apolis.mini (data.aventura). Se integró simplificada la propuesta de Codex (R-v09-aventura.md): sin cambios en Rpg.ts ni Platformer.ts ni Net.ts.
- Luchas (src/fight/FightPlus.ts): escenario por dimensión, combo de tres golpes, esquiva con contraataque y transformación al llenar la carga (aura de AURA_COLORS) con supergolpe. Opciones dim y bonusHealth.

## Zonas de región privadas (Mi barrio, v0.9.1)
- Dimensiones 6 (Home) y 7 (Park) en sus bandas (x alrededor de d * 8192). Sin paquete sus límites miden cero: no se generan, no salen en el mapa y no hay portal.
- El paquete (formato APR1 con gzip, ver src/barrio/RegionPack.ts) se publica cifrado con AES-GCM 256 en public/data/r1.bin (IV de 12 bytes y cifrado, sin cabeceras, fuera de la precarga del service worker). La clave en base64 solo está en Firestore families/familia/config/main, campo barrioKey, legible solo por cuentas permitidas. Sin clave no se baja nada. Lleva columnas (altura, bloque de arriba, edificio, fachada, tejado, adorno), plantillas en bloques, portales, rótulos, estrellas y misión. Los bloques van por nombre del enum (paleta), así no depende de su número.
- src/world/gen/RegionGen.ts genera los trozos desde el paquete. src/barrio/Barrio.ts lee la clave al entrar con la cuenta, baja y descifra el paquete (nada se guarda en el móvil), pone el portal «Mi barrio» junto a la aldea dentro de la base (no se guarda), viaja entre zonas, va en bici por el carril rojo (player.speedScale) y lleva estrellas y misión del parque (apolis.barrio.stars y apolis.barrio.mission).
- En el repositorio no hay nombres de calles, del colegio ni coordenadas: el conversor y los datos están fuera (workspace privado). Créditos: «© colaboradores de OpenStreetMap» abajo mientras se está en la zona y en Más, Créditos.

## Expedición (minijuego realista, src/expedition/)
- Portal especial en el mundo (src/expedition/ExpeditionPortal.ts): arco de piedra solo en 3D, sin bloques ni guardado, en un sitio llano lejos de la aldea. También en el libro de capítulos (kind 'expedition'). main.ts solo lo crea, lo coloca en buildGame, lo actualiza y abre playExpedition con import dinámico.
- Escena propia con el mismo renderizador: tono ACES, sombras, entorno PMREM del HDR, niebla y posprocesado (PostFX.ts, bloom suave). Al salir se liberan geometrías, materiales, texturas, entorno, reflejo y composer, y se restauran tono, sombras, pixelRatio e info.autoReset del juego.
- Relieve analítico (Terrain.ts): la misma función de altura sirve para la malla, para andar sin rayos y para colocar árboles, hierba y animales. Agua de Codex (Water.ts: mar con Gerstner y reflejo plano en calidad alta, río, poza y cascada).
- Recursos en public/expedicion/ (fuera de la precarga del service worker, 4,8 MB, WebP y HDR 1k de Poly Haven, CC0, ver CREDITOS.txt). Animales y tesoros son modelos propios en código.
- Calidad (Quality.ts): alta en S22 Ultra y S25, media en S23 (modelo por userAgentData o UA, si no por la GPU), baja si va por software. Baja sola un nivel si la media de 3 s queda por debajo de 28 fps. ?expq=high|medium|low la fija para pruebas.
- Progreso en localStorage apolis.expedition. 5 monedas por foto o tesoro nuevo y 30 al completar todo, pegatinas exp_visit, exp_photos y exp_treasures. Tras completar, la siguiente expedición empieza de cero.
- Prueba: tests/e2e/suites/expedicion.cjs (con ?debug expone window.__apolisExpedition: info, go, near, lookAt, photo, exit).

## Jefes gigantes y museo (2026-12-08)
- src/bosses/: un gigante por dimensión y el lunar en el mundo principal (noches de luna llena, día % 4 === 3). Arenas redondas construidas dentro de la base (fun.worldHooks, sites.ts busca sitio llano y libre con la semilla; Islas del Cielo con puente desde la llegada). Los jefes antiguos de las dimensiones (bossSpawns) ya no se pasan a Bosses.
- GiantBrain.ts (lógica pura, la ejecuta el anfitrión o el jugador solo): fases, ataques con aviso (formas en el suelo), escudos de golpe doble (0,9 s), espalda abierta al distraer, vida que escala con los jugadores. Red por la diversión: estado 't: fun, gb: s' 8 veces por segundo, eventos 'funx gb: ev', golpes del invitado 'funx gb: hit'. Cada cliente comprueba si le pilla el golpe con su posición.
- Premios a quien haya luchado (golpe o presencia en la arena): monedas, capa única (catalog CAPES, giant) y trofeo para la casa (FURNITURE) la primera vez y pegatina. Mundo: extras.fun.giants { beat, ever } (vuelve al día siguiente).
- src/museum/: edificio junto a la aldea (base del mundo), salas de minerales, fósiles, peces, pegatinas y trofeos. Donaciones en extras.fun.museum.d, invitado manda 'funx mus: don' y el anfitrión reparte 'mus: set'. Fósiles nuevos (objetos fossil_*) al cavar bajo tierra (museum.onDig desde main).
- Pruebas: projects/apolis/runs/2026-12-08_0300_claude_jefes-museo (jefes.cjs y net.cjs). ?debug expone giants.debugInfo() y museum.debugInfo().
## Minijuegos v2 (src/mini/)
- Registro común: src/mini/Minis.ts (MiniApi con premios, medallas, red y nombre del cole), src/mini/catalog.ts (MINIS: entradas del libro, cada minijuego se carga al jugarlo), src/mini/mount.ts (partes que viven en el mundo con attach dentro de la base y update), src/mini/stats.ts (localStorage apolis.mini, va a la nube, campos opcionales).
- main.ts solo crea Minis, llama a attachWorld dentro de la base, update en el frame y abre a pantalla completa con playChapter({ kind: 'mini', id: 'juego:parte' }). Red por el canal 'funx' de la Diversión (api.net.send y on, el anfitrión reparte).
- Al abrir un minijuego se descarta el click fantasma del toque que lo abrió (si no, pulsaba lo que salía debajo del dedo).
- Nombre del cole: en el repositorio siempre «El cole». Con cuenta permitida se lee el campo schoolName de families/familia/config/main (Online.familyText). Nunca escribir el nombre real en el repositorio.
- Olimpiada del cole (src/mini/olimpiada/): el cole se construye con la semilla dentro de la base (no va en el guardado), botón 🏅 junto a la puerta, natación, judo amable y baloncesto con medallero, copa furn_olympic_cup con una medalla en las tres. Prueba: tests/e2e/suites/olimpiada.cjs.
- Aventuras encadenadas (src/mini/aventura/, src/quest/QuestChain.ts, src/fight/FightPlus.ts): botón al entrar en estructuras y dimensiones, 10 aventuras de 5 salas (llave, puerta, saltos, guardián, portal), lucha con combo, esquiva, contraataque, transformación y escenario por dimensión. Prueba: tests/e2e/suites/cadena.cjs.
- Juegos sueltos (src/mini/vagonetas, arco, memoria, cocina, concurso y escondite): se abren desde el libro. Vagonetas por la mina, tiro con arco con viento, memoria de cartas (3 tamaños y dos jugadores), cocina con lo cosechado (platos dish_* en la mochila que se comen o se venden), concurso de preguntas y escondite con amigos en el mundo (canal 'escondite', necesita partida con amigos). Pruebas: tests/e2e/suites/<nombre>.cjs en 915x412 y 780x360.
