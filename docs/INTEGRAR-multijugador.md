# Integrar el multijugador revisado en main (v0.4)

Rama `feat/multijugador`, hecha sobre `e0871db` (antes de v0.4). Los módulos de `src/net/` se copian tal cual. `src/main.ts` de v0.4 necesita los cambios de abajo a mano.

## Qué se ha corregido
- **Fallo grave:** el invitado nunca recibía el mundo. PeerJS trocea los mensajes de más de 16 300 bytes y, al juntarlos, entrega los datos como `Uint8Array`, no como `ArrayBuffer`. El código anterior solo aceptaba `ArrayBuffer` y cortaba con «No se pudo recibir el mundo». Ahora acepta los dos.
- Envío del mundo (3 MB) en trozos de 64 KB con control de flujo: el anfitrión espera a que el canal tenga menos de 1 MB pendiente (`bufferedAmount` + cola interna de PeerJS) antes de mandar el siguiente trozo.
- El anfitrión manda una copia fija del mundo y guarda en cola los bloques y banderas que cambian durante el envío. Los manda al terminar.
- Mensaje `welcome` previo con el tamaño del mundo y el color del invitado. Si el tamaño no coincide: «Esa partida es de otra versión del juego. Actualizad los dos».
- Barra «Recibiendo mundo 45 %» en la pantalla de inicio (`Net.onProgress`, lo conecta `Lobby`).
- Reintento: si la conexión se corta o el mundo deja de llegar durante 15 s, el invitado vuelve a pedirlo (2 reintentos). El anfitrión cambia la conexión vieja por la nueva.
- Mensajes para niños: «El otro móvil no contesta. Mirad que los dos tengáis internet y probad otra vez», «No encontramos esa partida. Mira bien las cuatro letras», «No hay conexión a internet…».
- El anfitrión intenta reconectar con el servidor de códigos si se cae (`peer.reconnect()`).
- Colores fijos de jugador (`PLAYER_COLORS` en `RemotePlayers.ts`): el anfitrión es el 0 y reparte los demás. Iguales en todos los móviles.
- `net.isGuest` sustituye a `net.seed !== world.seed`.

## Banderas (`src/net/Flags.ts`)
- No es un bloque (no toca el enum `Block`): es un modelo con poste, tela del color del jugador y su nombre encima. Una por jugador, identificada por el nombre. Ponerla otra vez la mueve.
- Se sincroniza por red (`{ t: 'flag' }`). El anfitrión solo acepta que cada invitado mueva la suya y reenvía a los demás. Al unirse, el invitado recibe todas.
- Se guarda en `extras.flags` (opcional, las partidas viejas cargan sin banderas).
- Botones en `#tools`: «bandera» (pone la bandera a tus pies) y «volver» (aparece solo si tienes bandera, te lleva a ella).

## Cambios en `src/main.ts` de v0.4
1. Import: `import { Flags, mountFlagButtons } from './net/Flags';`
2. Justo después de crear `net`:
```ts
const flags = new Flags();
scene.add(flags.group);
net.attachFlags(flags);
const showGoButton = mountFlagButtons(
  document.getElementById('tools')!,
  () => {
    if (!playing) return;
    const placed = net.placeFlag(Math.floor(player.pos.x), Math.floor(player.pos.y), Math.floor(player.pos.z));
    if (placed) netStatus.textContent = 'Has puesto tu bandera';
  },
  () => {
    const flag = flags.get(net.myName);
    if (!playing || !flag) return;
    let y = flag.y;
    while (y < world.surfaceHeight(flag.x, flag.z) && (world.isSolid(flag.x, y, flag.z) || world.isSolid(flag.x, y + 1, flag.z))) y++;
    player.pos.set(flag.x + 0.5, y, flag.z + 0.5);
    player.vel.set(0, 0, 0);
  },
);
flags.onChange = () => showGoButton(flags.get(net.myName) !== null);
```
3. En `collect()`: `extras.flags = flags.serialize();`
4. Al cargar la partida (`savedGame`): no cargar nada si `net.isGuest`, y si no, `flags.deserialize(s.extras.flags);`
5. En el callback de `Lobby`: `isGuest = net.isGuest;` en vez de comparar semillas. Para el invitado, ocultar «Nuevo mundo» (`document.getElementById('new-world-btn')?.setAttribute('hidden', '')`) y llamar `flags.onChange?.()` al entrar.
6. En el bucle: `flags.update(performance.now() / 1000);`
7. Opcional para pruebas: con `?prueba` en la URL se expone `window.apolis = { world, player, net, flags, remotePlayers }`.

## Ojo con v0.4
- En v0.4 el invitado llama `buildGame(null, true)`. Si `buildStructures` o la aldea escriben bloques con `world.set(...)` en origen `'local'`, el invitado los mandaría al anfitrión y estropearía su mundo. El invitado no debe generar estructuras: ya vienen dentro del mundo recibido. Comprobarlo al integrar.
- Monstruos, cofres y aldea todavía no se sincronizan. Siguiente paso propuesto: el anfitrión manda posiciones de monstruos cada 200 ms con el mismo patrón que `pos`.

## Prueba hecha (Playwright, dos pestañas, servidor PeerJS público)
- Mundo recibido en unos 2,6 s, idéntico byte a byte (mismo hash).
- Cada uno ve el avatar del otro con nombre y color (Ana azul, Leo naranja).
- Bloque roto en el anfitrión aparece en el invitado y bloque puesto en el invitado aparece en el anfitrión.
- Banderas visibles en los dos, «volver» teletransporta, el guardado del anfitrión incluye `extras.flags` y su semilla (el invitado no guarda).
