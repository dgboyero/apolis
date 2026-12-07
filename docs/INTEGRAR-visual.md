# Integrar la rama feat/visual en main

WorldMesh.ts mantiene su API (constructor, update(focus, budget), pending, onChange con x = -1). Las texturas, la oclusión ambiental y el agua animada funcionan sin tocar main.ts. Solo hace falta conectar las nubes y la calidad automática.

## 1. Importaciones (arriba de src/main.ts, junto a la de WorldMesh)

```ts
import { Clouds } from './render/Clouds';
import { AutoQuality } from './render/AutoQuality';
```

## 2. Crear (justo después de `scene.add(worldMesh.group);`)

```ts
const clouds = new Clouds();
scene.add(clouds.mesh);
const autoQuality = new AutoQuality(renderer, scene, camera);
```

## 3. Llamar en el bucle (dentro de `renderer.setAnimationLoop`, justo después de `worldMesh.update(player.pos);`)

```ts
  clouds.update(dt, player.pos);
  autoQuality.update(dt);
```

## Notas

- AutoQuality baja un escalón si la media de fps queda por debajo de 40 durante 3 s (después de 5 s de arranque): pixelRatio menos 0,25 (mínimo 0,75) y niebla un 15 % más cerca (mínimo 55), con camera.far = fog.far + 15. No vuelve a subir sola.
- Si algún módulo cambia fog.far o camera.far después (por ejemplo DayNight), debe respetar los valores que deje AutoQuality. Hoy DayNight solo cambia el color de la niebla.
- El handler de `resize` de main.ts no toca el pixelRatio, así que no deshace la bajada.
- Las nubes son una sola InstancedMesh (54 cajas, una llamada de dibujo) a y = 62 que se recolocan alrededor del jugador.
