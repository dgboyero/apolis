# Apolis: arquitectura y decisiones técnicas

## Tecnología
- Juego web: TypeScript + Three.js (3D en WebGL) + Vite. Sin motor pesado: carga rápida en móvil y código legible para varios agentes.
- Por qué no Unity o Godot: exportan a web peor (descargas grandes, peor arranque en tablet) y el código no lo pueden editar con soltura los agentes de texto.
- Ejecución: navegador del móvil o tablet. Se puede «añadir a pantalla de inicio» (manifest PWA) y abre a pantalla completa en horizontal.
- APK (fase posterior): Capacitor envuelve la misma build `dist/` en una app Android sin reescribir nada.
- Hospedaje: GitHub Pages con GitHub Actions (`.github/workflows/deploy.yml`). Cada push a `main` publica.

## Módulos (reparto entre agentes)
| Carpeta | Responsabilidad |
|---|---|
| src/world/ | Bloques, generación del terreno, datos del mundo, dibujo |
| src/player/ | Física del jugador y controles (teclado, ratón, táctil) |
| src/ui/ | Interfaz: barra de bloques, menús, inventario |
| src/farming/ (futuro) | Cultivos, riego, ciclo de crecimiento, cosecha (estilo granja) |
| src/time/ (futuro) | Ciclo día y noche, días y estaciones |
| src/net/ (futuro) | Multijugador |
| src/save/ (futuro) | Guardado en el dispositivo (IndexedDB) |

Regla para trabajo en paralelo: un agente por módulo y por rama (`feat/<modulo>-<tarea>`). Los módulos se comunican por interfaces pequeñas (`World.get/set/onChange`, `Player`, `Input`). Cambios en `main.ts` o en interfaces compartidas, solo el agente en control.

## Multijugador entre móviles: evaluación
Objetivo: jugar juntos en el mismo mundo, cada persona desde su móvil o tablet.

| Opción | Cómo funciona | Coste y mantenimiento | Valoración |
|---|---|---|---|
| A. P2P WebRTC (PeerJS) | Un dispositivo «anfitrión» crea la partida y muestra un código de 4 letras, el otro se une. El mundo vive en el anfitrión | Gratis, sin servidor propio (solo el broker público de PeerJS para emparejar) | Recomendada para empezar |
| B. Servidor propio (Node + WebSocket, p. ej. Colyseus) | Un servidor en la nube guarda el mundo y reparte cambios | Hosting (Render, Fly.io) gratis limitado o de pago, hay que mantenerlo | Para más adelante si hay mundos persistentes o más jugadores |
| C. Base de datos en tiempo real (Firebase) | Cada cambio de bloque se escribe en la base y se sincroniza | Cuenta de Google y reglas de seguridad, gratis con límites | Útil para guardar el mundo en la nube, peor para posiciones en tiempo real |

Recomendación: opción A. Dos jugadores en la misma wifi o en redes distintas, sin cuentas, sin chat abierto con desconocidos (solo quien tiene el código entra). Lo que el juego tiene que sincronizar es poco: cambios de bloque, posición de cada jugador y estado de cultivos.

Preparación desde ya: todo cambio del mundo pasa por `World.set` (un único punto), lo que permite enviarlo por red más adelante sin rehacer el código.

Riesgos: algunas redes móviles bloquean la conexión directa (hace falta un servidor TURN, gratuito con límites). Se prueba primero en la wifi de casa.

## Privacidad (usuarios menores)
- Sin analítica ni anuncios. Sin chat.
- Desde v0.8 (D-005): cuenta de Google opcional, solo para las 4 cuentas de la familia (lista de permitidos en la consola de Firebase, sin correos en el repositorio). En el juego solo se ve el apodo que elige el niño, nunca el nombre ni el correo de Google.
- Sin cuenta el juego funciona igual que antes (guardado en el móvil y multijugador por PeerJS).

## Online (v0.8)
- src/online/firebaseConfig.ts: configuración pública. Con null no se carga nada online.
- src/online/OnlineUi.ts: botones del inicio («Entrar con Google», «Amigos», «Salir»), pregunta nube o móvil. Carga Online.ts con import dinámico.
- src/online/Online.ts: Auth (signInWithPopup), Firestore users/{uid}/profile/main (claves apolis.* de localStorage, apodo, código de familia, amigos) y users/{uid}/worlds/{ranura} (metadatos) con parts/{n} (partida comprimida, el mundo como diferencia con la semilla, trozos de 900 KB). Sube cada 2 minutos, al ocultar la pestaña y al salir, solo si cambió. IndexedDB sigue siendo la copia principal.
- src/online/FirePeer.ts: transporte propio para Net (interfaz src/net/Transport.ts). Señalización WebRTC por Realtime Database (rooms/{CÓDIGO}/sig) y, si WebRTC no abre en 8 s, relé por rooms/{CÓDIGO}/relay en lotes de 100 ms (10 escrituras por segundo como mucho, solo la última posición de cada jugador por lote).
- Salas (rama seguridad, 2026-12-08): con cuenta de la familia la sala va solo por Firebase (FirePeer, código de 4 letras) y no se publica en PeerJS. Sin cuenta, PeerJS con código de 6 letras: el anfitrión ve un aviso con el apodo de quien entra y puede sacarlo (Net.kick). Un código de 6 letras se busca siempre en PeerJS y uno de 4, primero en Firebase.
- Presencia en presence/{uid} (apodo y sala, se borra sola al desconectar). Amigos solo por código de familia de 6 letras (codes/{CÓDIGO}).
- Las posiciones para el mapa viajan por el canal de juego (WebRTC o relé), no se escriben aparte en la base de datos para no gastar el cupo gratuito.
- Reglas: firestore.rules y database.rules.json (pasos para la consola en projects/apolis/work/FIREBASE-PASOS.md del workspace).
- Pruebas: npm test (diferencias y compresión). Emuladores: tools con Java portátil, `firebase emulators:start` y la URL con ?prueba&emu&fakeuser=correo (cuenta de mentira solo contra los emuladores), ?relay fuerza el relé.

## v0.9 «Mundos»: mundo por zonas y dimensiones
- Contrato en src/world/gen/ChunkGen.ts. World es un almacén de trozos de 16 x 64 x 16 (Map por clave de trozo) que genera bajo demanda con el generador de su banda y descarga lo lejano (keepAround y prefetch desde main). Los trozos del núcleo 0..255 y los tocados en la base no se descargan.
- Mundo principal de 1024 x 1024 (x y z de -384 a 640) con biomas (gen/Overworld.ts) y estructuras por plantillas (gen/Templates.ts y gen/Structures.ts, rejilla de 96 bloques). Dimensiones en bandas lejanas en x = d * 8192 (gen/Dimensions.ts): Fuego, Hielo, Islas del Cielo, Mundo Dulce y Mundo Sombrío. Portales en src/dims/.
- Base y diferencia: aldea, estructuras antiguas, temporada y portales de capítulos se construyen entre world.beginBaseline() y endBaseline(), igual en anfitrión e invitado. Solo se guarda y se envía world.exportDiff() (cambios del jugador). Ranura 'mundo1024', las antiguas no se tocan.
- Aviso global de los listeners de World: y = -1 (antes x < 0, que ahora puede ser una coordenada válida).
- voxelIndex de src/farming/Farming.ts admite coordenadas negativas y bandas lejanas.

## Rendimiento en móvil (v0.9.2)
- Medida: `npm run build && npm run test:perf` (tests/perf.cjs, headless 780x360, red Slow 4G de DevTools y CPU x4): arranque, entrada al mundo, tiempo de script por frame y memoria al entrar y salir de capítulos y dimensiones. Los fps absolutos del PC no valen (dibuja por software): comparar el script por frame.
- Al arrancar solo se baja el juego y three.js (trozo `three` aparte, así cada versión nueva no obliga a bajarlo otra vez). Van aparte con import dinámico: capítulos, modos, luchas, concursos de las fiestas, expedición, PeerJS (se prepara 3 s después de cargar) y Firebase (tras el evento load).
- Con la pantalla de inicio delante no se dibuja el mundo. Se prepara poco a poco cuando ya se sabe cuál es (guardado leído).
- Service worker: se registra 12 s después de cargar. Solo precarga los ficheros del build y los de la raíz de public (no public/arte, public/data ni public/expedicion).
- En producción `renderer.debug.checkShaderErrors = false` (sin lecturas síncronas del registro de shaders).
- Nada pesado en el arranque: lo que no se usa al entrar va con import dinámico.

## Monturas (v0.9.4)
- Toda mascota de src/fun/ (perro Pipo, gato Misi, dragoncito Chispa y caballo Trueno) se monta desde el nivel 2 (las 3 manzanas del regalo ya lo dan). Habilidades por nivel en src/fun/Mounts.ts (SKILLS y rideStats): correr más, salto alto, doble salto, planear, volar (el dragoncito desde el nivel 2, los demás en el 10) y una propia: olfato montado y excavar (perro), trepar (gato), nadar rápido (caballo), aliento de fuego (dragoncito).
- src/fun/Ride.ts: botón Montar o Bajar (#btn-ride, solo con la mascota cerca), Subir y Bajar al volar (#ride-fly), habilidad (#btn-ride-act en la columna de acciones) y barra de nivel (#ride-level). Ir montado usa la física del jugador con Player.ride (no ctx.mount, que sigue siendo solo del gran dragón): se puede romper y poner.
- Sin daño por caída montado y bajada suave en el aire (Player.ride.soft y maxFall). FunDeps.canRide (main.ts) baja al jugador en luchas, capítulos, minijuegos, viajes de dimensión y con el gran dragón.
- Guardado: experiencia en profile.petXp y profile.dragonXp (clave apolis.fun, viaja a la nube con el perfil). Red: la pose de la mascota lleva dos números más (montado y en el aire) y RemotePlayers.setLift sube el muñeco del que va montado.
- El gran dragón (el del huevo) también sube de nivel volando y vuela más rápido por nivel.
- Prueba: npm run test:e2e -- montura (780x360 táctil).

## Mandos táctiles y pantalla completa (v0.9.6)
- Tamaños por el lado corto de la pantalla (vmin) en src/ui/KidUi.ts: --tap (botones, 46 px en 360 y 53 en 412), --stick (joystick, unos 100 px en 360) y --mini (minimapa). Vale en horizontal y en vertical. En vertical el reloj y el minimapa bajan bajo la fila izquierda, y la barra de bloques y las acciones del centro suben encima de los mandos.
- Con el libro de capítulos abierto se ocultan el joystick y los botones (body:has(.chapter-menu:not([hidden])) #touch) y el botón Cerrar queda fijo abajo.
- Prueba: tests/e2e/suites/libro-mandos.cjs (780x360, 846x384, 915x412, 360x780 y 412x915: nada se pisa, todo recibe el dedo y el centro queda libre).
- Pantalla completa (src/ui/Fullscreen.ts): en táctil se pide en el primer toque (pointerup) y otra vez si se sale, salvo en diálogos, campos, el libro y el botón de Google (pedirla gasta el gesto y el navegador bloquearía la ventana de inicio de sesión). No se fija la orientación. Se desactiva en Más con «Pantalla completa sola» (localStorage apolis.fullscreen.auto = '0'). El manifest pide fullscreen con orientación libre.

## Menú «Más»: dificultad, salir y paneles sin daño (v0.9.7)
- Modo pacífico y dificultad dentro de la partida: src/game/SharedRules.ts. Pacífico es la dificultad 'peaceful' de src/game/Settings.ts (la misma de la pantalla de inicio). En partida compartida (anfitrión, invitado o familia) el cambio va por la red como mensaje funx con `dif` y `n` (nombre mostrado), el anfitrión lo reenvía (Fun.receive), viaja en el welcome (`m.dif`) y se guarda con el mundo (`extras.difficulty`, lo adopta useSave en la familia). Todos ven el aviso `[data-rules-toast]`. En partida propia se guarda en el móvil (apolis.settings). El nivel de mates por curso es otra cosa y no se toca.
- Salir al menú principal (`[data-exit-menu]`): guarda (ranura local y nube con cuenta, o el mundo de la familia con familia.leaveToMenu, que deja la sala para que otro tome el relevo y marca apolis.familia.off) y recarga limpio en la pantalla de inicio. Volver sin recargar exigiría desmontar la partida (aldea, dimensiones, red).
- Sin daño con un panel abierto: Health.damage es el único punto donde se resta vida. main pone `health.guard = menuOpen` (panelOpen, libro y cualquier `dialog[open]`, que cubre Más, Ajustes, mochila, tienda, retos y luchas). Al cerrar hay 1 s de gracia. Los monstruos no acumulan golpes: su ataque se gasta aunque no quite vida.
- Prueba: npm run test:e2e -- menu-modo.
