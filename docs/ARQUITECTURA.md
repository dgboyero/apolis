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
Objetivo: que Hugo y Iker jueguen juntos en el mismo mundo, cada uno con su móvil o tablet.

| Opción | Cómo funciona | Coste y mantenimiento | Valoración |
|---|---|---|---|
| A. P2P WebRTC (PeerJS) | Un dispositivo «anfitrión» crea la partida y muestra un código de 4 letras, el otro se une. El mundo vive en el anfitrión | Gratis, sin servidor propio (solo el broker público de PeerJS para emparejar) | Recomendada para empezar |
| B. Servidor propio (Node + WebSocket, p. ej. Colyseus) | Un servidor en la nube guarda el mundo y reparte cambios | Hosting (Render, Fly.io) gratis limitado o de pago, hay que mantenerlo | Para más adelante si hay mundos persistentes o más jugadores |
| C. Base de datos en tiempo real (Firebase) | Cada cambio de bloque se escribe en la base y se sincroniza | Cuenta de Google y reglas de seguridad, gratis con límites | Útil para guardar el mundo en la nube, peor para posiciones en tiempo real |

Recomendación: opción A. Dos jugadores en la misma wifi o en redes distintas, sin cuentas, sin chat abierto con desconocidos (solo quien tiene el código entra). Lo que el juego tiene que sincronizar es poco: cambios de bloque, posición de cada jugador y estado de cultivos.

Preparación desde ya: todo cambio del mundo pasa por `World.set` (un único punto), lo que permite enviarlo por red más adelante sin rehacer el código.

Riesgos: algunas redes móviles bloquean la conexión directa (hace falta un servidor TURN, gratuito con límites). Se prueba primero en la wifi de casa.

## Privacidad (usuarios menores)
- Sin cuentas, sin datos personales, sin analítica ni anuncios.
- Nombres de jugador elegidos en el propio juego, guardados solo en el dispositivo.
