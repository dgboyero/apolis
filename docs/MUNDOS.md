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
- Propuesta de aventuras encadenadas ya generada por Codex, sin integrar: projects/apolis/work/delegaciones/R-v09-aventura.md (src/quest/ y src/fight/FightPlus.ts, tiene 7 errores de tipos que corregir).
