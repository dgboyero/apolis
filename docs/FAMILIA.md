# Mundo de la familia (v0.8.5)

Con una cuenta de Google permitida el juego entra solo en un único mundo compartido y persistente. Sin cuenta, sin conexión o con «Jugar mi mundo antiguo sin conexión» todo sigue como antes, con la ranura propia del móvil (`mundo1024`), que no se toca nunca.

## Módulos
- `src/familia/index.ts`: montaje desde main, pantalla de inicio y ventana de Ajustes (botón «⚙️ Ajustes» en «⋯ Más»).
- `src/familia/FamilyOnline.ts`: todo lo de Firebase (se carga aparte). Nube del mundo, copias, sesión, elección de anfitrión, relevo y reinicio.
- `src/familia/Prefs.ts`: preferencias (color, volúmenes, cámara, calidad) y filtro de nombres.
- `src/familia/Secret.ts`: código secreto de papá (solo la huella SHA-256 con sal) y teclado numérico grande.
- Enganches mínimos fuera: `Net.hostRoom/joinRoom/onSessionEnd/setColor/colorPref`, `Lobby.enter`, `Online.services/familyPeer/settled/onSettled`, `KidUi` (hook `settings`) y en main `applySave`, `familia.active` y `familia.entered()`.

## Cómo se guarda el mundo
- Formato: el mismo `SaveData` de la ranura local (`seed`, `world = world.exportDiff()` sin argumento, así que van todas las dimensiones, `player`, `extras`), codificado con `encodeSave` de `src/online/Online.ts` (JSON comprimido y diferencia comprimida). Se quita `extras.inventory`: el inventario es de cada jugador.
- Firestore `families/familia/world/main`: `{ v, epoch, seed, updatedAt, parts, size, by }` y los bytes en `families/familia/world/main/parts/{0..n}` (`b`, trozos de 900 KB).
- `epoch` sube en cada reinicio, recuperación o subida. El anfitrión escribe en una transacción que solo sigue si la época de la nube es la suya, así no pisa un mundo nuevo.
- Copias: `families/familia/backups/{id}` con `{ t, kind: auto|reset|restore|upload, by, epoch, seed, parts, size }` y sus `parts`. Se quedan las 10 últimas. Copia automática la primera partida de cada día (la hace el anfitrión al cargar) y otra antes de reiniciar, recuperar o subir.
- Cada jugador: `users/{uid}/family/main` con `inv` (JSON del inventario), `pos` (sitio y la `epoch` en la que vale), `prefs` y `nick`. Cada 2 min y al ocultar la app.
- Al cargar, el anfitrión hace `decodeSave` y main `applySave` (`world.reset(seed, gensFor(seed))` + `importDiff`). La base del mundo la rehace buildGame.

## Sesión
- Realtime Database: `family/members/{uid}` (presencia con onDisconnect), `family/handover` (relevo en curso, 25 s), `family/reset` (aviso de mundo nuevo). Sala fija `rooms/FAMI` con el transporte FirePeer de v0.8 (sin PeerJS).
- Entrada: si hay anfitrión, se une. Si no, el de uid menor entre los conectados carga el mundo de la nube y abre la sala. Si dos entran a la vez esperan 1,5 s para verse. Tras 15 s sin anfitrión cualquiera lo intenta (la sala la reserva una transacción).
- Relevo: al irse el anfitrión, el invitado de uid menor apunta `family/handover`, sube su memoria (bloques, cofres, banderas y hora sobre lo último de la nube) y recarga como anfitrión. Los demás esperan y se vuelven a unir sin recargar.
- Reinicio, recuperar y subir: copia de lo actual, mundo nuevo con `epoch + 1` y aviso en `family/reset`. Todos recargan y entran al mundo nuevo, recolocados (la `pos` de otra época no vale). Los perfiles no se borran.

## Para v0.9 y siguientes
- Si cambia el formato de `SaveData.world`, subir `v` en `families/familia/world/main` y leer los dos. No borrar copias de formatos viejos sin migrarlas.
- Si el mundo crece mucho, el límite útil es el de la transacción de Firestore (unos 10 MB por escritura). Por encima, guardar por regiones sucias (`world.dirtyRegions()`) en documentos aparte.
- El código secreto solo se comprueba en el móvil: las reglas dejan escribir a cualquiera de la lista `allowed`.
