# Auditoría de rendimiento

Leyenda: ✅ ok · ⚠️ menor · ❌ problema

Agente: `game-performance-booster` (checklist derivado de `specs/12-frogger-performance.md`). Auditorías del 2026-11-29 hechas en paralelo: estáticas, sin medir FPS con Playwright.

## Boost 2026-11-29 (worktrees sin commitear, sin medir en navegador)

| Juego         | Estado tras boost | B1 shadowBlur/frame antes → después                                       | Fixes | Worktree / branch                  |
| ------------- | ----------------- | ------------------------------------------------------------------------- | ----- | ---------------------------------- |
| rocas         | ⚠️ (C2 pendiente) | clásico ~32 (pico ~90) → ≤2 · neón ~50 (pico ~140) → ≤4                   | 7     | `worktree-agent-ab0d6a0ef49cbcffa` |
| caida         | ⚠️ (B2/B3, C2)    | neón ~185 (pico ~320) → 3 · clásico ~90 → 1 · retro ~1200 fillRect → ~171 | 6     | `worktree-agent-a719eb9e63a7cc562` |
| bloque-buster | ✅                | clásico/neón ~62 draws (~124 pasadas) → 0 + explosiones                   | 6     | `worktree-agent-a171e6a122edbaa0a` |
| serpentina    | ✅                | ~25–70 (>100) → clásico 2 · neón 4 (+ráfagas)                             | 7     | `worktree-agent-acdbc166956ee06da` |

- Caché de sprites: `buildSpriteCache` (arkanoid), `buildBlockSprites` (tetris), `buildSkinCache` (snake), sprites por roca en WeakMap + `resetSpriteCaches` (asteroids). Se hornean con las propias funciones `draw*` de cada skin (look idéntico); `SPRITE_PAD` 24–32.
- Game over: rocas para el RAF cuando no quedan partículas; caida usa el flag `overDrawn`.
- Riesgo visual común: suavizado subpíxel con `drawImage` en coordenadas fraccionarias o rotadas (pala/pelota, rocas, cuerpo de la serpiente), el mismo trade-off que SPEC 12.
- tsc: 0 errores en los juegos; 4 errores ajenos en `app/` (`PageProps`/`LayoutProps`) porque los worktrees no tienen `.next`.
- Pendiente común: verificación con Playwright (FPS, frames >20 ms, look por skin, skin en caliente, gamepad) + `game-player.tsx:230` (spec compartida).

## Verificación en navegador (2026-11-29, rama `perf-games`)

Playwright (Chromium) con dev server, partida recién iniciada y 3 s por skin. Antes = `main` (cambios guardados con `git stash`); después = `perf-games`. Se contaron las llamadas de dibujo (`fill/stroke/fillRect/strokeRect/drawImage/fillText`) con `shadowBlur > 0`.

| Juego         | Skin    | Blur/frame antes → después | Draws/frame antes → después | FPS antes → después |
| ------------- | ------- | -------------------------- | --------------------------- | ------------------- |
| rocas         | clásico | 4.6 → 0.4                  | 5 → 8                       | 60 → 60             |
| rocas         | neón    | 9.3 → 1.3                  | 10 → 6                      | 60 → 60             |
| rocas         | retro   | 0 → 0                      | 140 → 66                    | 60 → 61             |
| caida         | clásico | 13 → 1                     | 36 → 16                     | 60 → 60             |
| caida         | neón    | 43 → 3                     | 45 → 17                     | 59 → 60             |
| caida         | retro   | 0 → 0                      | 435 → 187                   | 60 → 60             |
| bloque-buster | clásico | 122.3 → 0.2                | 122 → 61                    | 61 → 60             |
| bloque-buster | neón    | 123.4 → 0.2                | 124 → 62                    | 59 → 60             |
| bloque-buster | retro   | 0 → 0                      | 367 → 367                   | 60 → 60             |
| serpentina    | clásico | 9.8 → 3                    | 13 → 8                      | 60 → 60             |
| serpentina    | neón    | 10 → 5                     | 11 → 9                      | 61 → 60             |
| serpentina    | retro   | 0 → 0                      | 364 → 29                    | 60 → 60             |

- En esta máquina todo iba ya a 60 FPS antes: la mejora se ve en el coste por frame (blur y draws), que es lo que provoca jank en equipos/móviles más lentos.
- Pausa: 0 draws en 1.5 s en los 4 juegos (antes y después).
- Game over: rocas y caida, 0 draws en 1.5 s tras el game over (antes redibujaban sin parar).
- Skin en caliente (caida): la puntuación se mantiene (156 → 156), sin reinicio.
- Aspecto: capturas neón antes/después idénticas en los 4 juegos (`.playwright-mcp/shots/`).
- Error de consola ajeno a estos cambios: aviso de Next `instant-shell-url-data` en `/juegos/[id]/jugar` (`params` fuera de `<Suspense>`).
- No probado: gamepad táctil.

## Resumen transversal (2026-11-29)

| Juego         | Estado | B1 shadowBlur/frame                                         | Game over redibuja | Pausa          |
| ------------- | ------ | ----------------------------------------------------------- | ------------------ | -------------- |
| rocas         | ❌     | clásico ~32 (pico ~90) · neón ~50 (pico ~140)               | ❌ sí, indefinido  | ✅ para el RAF |
| caida         | ❌     | clásico ~90 · neón ~185 (hasta ~320) · retro ~1200 fillRect | ❌ sí, indefinido  | ✅ para el RAF |
| bloque-buster | ❌     | clásico ~124 · neón ~124                                    | ✅ no              | ✅ para el RAF |
| serpentina    | ❌     | clásico N+2…8 · neón N+3…10 (~25–70, >100 al final)         | ✅ 1 frame         | ✅ para el RAF |

Patrones comunes:

1. **El `shadowBlur` masivo también está en `clasico`** (skin por defecto), no solo en `neon`. La caché de sprites offscreen de SPEC 12 tiene que cubrir todas las skins que usan glow.
2. **`withAlpha`/`hexAlpha`** (regex + template string) se llama por entidad en cada frame en los 4 juegos. Hay que precomputar los colores por skin.
3. **`.filter`/`concat`/`map`** sobre efectos, partículas o entidades en cada frame. Hay que compactar los arrays en el sitio.
4. **Infraestructura compartida** (`components/game-player.tsx:230`): `onGameOver` es una función inline (anula `memo` en todos los canvas) y no llama a `pause()` en game over. Propuesta: `useCallback` + `gameRef.current?.pause()` en `onGameOver` → `/spec perf-gameplayer`.

## ROCAS (`rocas`) — ❌ — 2026-11-29 — audit

| Check                      | Estado | Nota (coste / fix)                                                                                                                                                  |
| -------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1 Allocaciones por frame  | ⚠️     | neón `withAlpha()` por nave/roca/bala (~15–45 strings+regex/frame); `update()` 4–5 arrays/frame (`filter`, `concat`) → colores precomputados, compactar en el sitio |
| A2 Búsquedas O(n) hot loop | ✅     | `includes` solo en input                                                                                                                                            |
| A3 Timers sin límite       | ⚠️     | `Asteroid.rot`, `Ship.angle` sin normalizar; impacto despreciable → opcional `% TAU`                                                                                |
| A4 Redraw en pausa         | ❌     | pausa OK; en game over el loop redibuja sin fin con blur (index.ts:181) → `stopLoop()` cuando `particles.length === 0`                                              |
| A5 dt sin clamp            | ✅     | `Math.min(…, 0.05)`                                                                                                                                                 |
| A6 Estado ctx redundante   | ⚠️     | `save/restore` + estado por entidad; se resuelve en parte con B1                                                                                                    |
| B1 shadowBlur/frame        | ❌     | clásico ~32 (pico ~90), neón ~50 (pico ~140) → objetivo ≤5                                                                                                          |
| B2 Fondo estático          | ⚠️     | retro: 75 scanlines + textura de roca con extent fijo 56 (~250 fillRect/frame)                                                                                      |
| B3 Texto canvas por frame  | ✅     | sin texto                                                                                                                                                           |
| B4 Tamaño canvas / DPR     | ✅     | 800×600 fijo                                                                                                                                                        |
| C1 Callbacks 60 fps        | ✅     | solo emite si cambia                                                                                                                                                |
| C2 Memo del canvas         | ⚠️     | sin `memo`; `onGameOver` inline en GamePlayer; `useImperativeHandle` sin deps                                                                                       |
| C3 Efecto reinicia loop    | ✅     | `[]`, skin en caliente                                                                                                                                              |
| C4 Fugas / cleanup         | ✅     | `destroy()` completo                                                                                                                                                |
| C5 setState en loop        | ✅     | ninguno                                                                                                                                                             |

Medición: no realizada (paralelo) · tsc ✅ · eslint ✅

### Pendientes / requieren aprobación

1. `lib/games/asteroids/skins.ts:132,146,157,214,231,246` + `entities.ts:93` — B1 — caché offscreen (`SPRITE_PAD`≈20): sprite por asteroide (vértices únicos) horneado al crear y al cambiar de skin, dibujado con `translate+rotate+drawImage`; sprite de bala por skin; partículas con un dot horneado; nave y llama en vivo. Retro excluido. (compartido: no)
2. `lib/games/asteroids/index.ts:181` — A4 — parar el RAF en game over cuando no quedan partículas. (compartido: no)
3. `lib/games/asteroids/skins.ts:60,198,207,224,239` — A1 — `withAlpha` → constantes por skin. (compartido: no)
4. `lib/games/asteroids/index.ts:175-178,205-210,213,225-226,248-251` — A1 — `.filter/concat/forEach` → `for` en el sitio. (compartido: no)
5. `lib/games/asteroids/skins.ts:279,298,327` — B2 — scanlines retro con `createPattern`/offscreen; extent de textura = radio de la roca. Baja. (compartido: no)
6. `lib/games/asteroids/entities.ts:82,132` — A3 — normalizar ángulos. Opcional. (compartido: no)
7. `components/game-player.tsx:230` — C2/A4 — `useCallback` + `pause()` en `onGameOver`. (compartido: sí)

## Caída (`caida`) — ❌ — 2026-11-29 — audit

| Check                      | Estado | Nota (coste / fix)                                                                                                                                                                          |
| -------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1 Allocaciones por frame  | ⚠️     | neón `withAlpha` por bloque (~90/frame), retro `darken` por bloque (~90/frame), array literal en `update` (index.ts:263) → colores precalculados, `REPEAT_ACTIONS` como constante de módulo |
| A2 Búsquedas O(n) hot loop | ✅     | `includes` solo en input                                                                                                                                                                    |
| A3 Timers sin límite       | ✅     | acotados                                                                                                                                                                                    |
| A4 Redraw en pausa         | ❌     | pausa OK; en game over redibuja a 60 fps sin fin (index.ts:374-379) → flag `overDrawn` o `stopLoop()`                                                                                       |
| A5 dt sin clamp            | ✅     | `MAX_DT = 50`                                                                                                                                                                               |
| A6 Estado ctx redundante   | ⚠️     | `save/restore` + 5-6 estados por bloque; se resuelve con B1                                                                                                                                 |
| B1 shadowBlur/frame        | ❌     | neón ~185 (hasta ~320), clásico ~90; retro ~1200 fillRect → sprites por skin: 8 tipos × {normal, fantasma}                                                                                  |
| B2 Fondo estático          | ⚠️     | rejilla por frame (retro 171 fillRect); capa offscreen solo si persiste el jank                                                                                                             |
| B3 Texto canvas por frame  | ⚠️     | "SIGUIENTE" con blur en neón                                                                                                                                                                |
| B4 Tamaño canvas / DPR     | ✅     | 480×600 fijo                                                                                                                                                                                |
| C1 Callbacks 60 fps        | ✅     | solo si cambia (el soft drop emite ~20/s, ligado a la regla)                                                                                                                                |
| C2 Memo del canvas         | ⚠️     | sin `memo`; `onGameOver` inline                                                                                                                                                             |
| C3 Efecto reinicia loop    | ✅     | `[]`, `callbacksRef`                                                                                                                                                                        |
| C4 Fugas / cleanup         | ✅     | `destroy()` idempotente                                                                                                                                                                     |
| C5 setState en loop        | ✅     | ninguno                                                                                                                                                                                     |

Medición: no realizada (paralelo) · tsc ✅ · eslint ✅

### Pendientes / requieren aprobación

1. `lib/games/tetris/skins.ts:88-162,212-230` + `index.ts:292-295` — B1/A6 — caché de sprites offscreen por skin (16 por skin, `SPRITE_PAD`), regenerada en `setSkin`; `drawCell` → `drawImage`. Aplicar a las 3 skins (retro: hornear la textura). (compartido: no)
2. `lib/games/tetris/index.ts:374-379` — A4 — dibujar 1 frame en game over y parar. (compartido: no)
3. `lib/games/tetris/skins.ts:156,165,224` + `index.ts:263` — A1 — colores precalculados + constante de módulo. (compartido: no)
4. `lib/games/tetris/skins.ts:104-117,231-245,176-189` — B2/B3 — capa estática solo si persiste el jank. (compartido: no)
5. `components/game-player.tsx:230` — C2 — `useCallback` en `onGameOver` + `memo(TetrisCanvas)`. (compartido: sí)

## BLOQUE BUSTER (`bloque-buster`) — ❌ — 2026-11-29 — audit

| Check                      | Estado | Nota (coste / fix)                                                                                                                                     |
| -------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A1 Allocaciones por frame  | ❌     | `hexAlpha()` (regex+replace+string) ~62/frame; `explosions.filter` por frame (index.ts:227); arrays literales en la explosión retro (skins.ts:319-320) |
| A2 Búsquedas O(n) hot loop | ✅     | `blocks.every` solo al romper un ladrillo                                                                                                              |
| A3 Timers sin límite       | ✅     | explosiones purgadas                                                                                                                                   |
| A4 Redraw en pausa         | ✅     | pausa y game over paran el RAF                                                                                                                         |
| A5 dt sin clamp            | ✅     | `MAX_DT = 0.05` + subpasos                                                                                                                             |
| A6 Estado ctx redundante   | ⚠️     | por ladrillo; se resuelve con B1                                                                                                                       |
| B1 shadowBlur/frame        | ❌     | clásico ~124, neón ~124 (60 ladrillos × fill+stroke); retro 0 → sprites por `BlockColor` (7) + pala + pelota                                           |
| B2 Fondo estático          | ✅     | `clearRect` + 1 `fillRect`                                                                                                                             |
| B3 Texto canvas por frame  | ✅     | sin texto                                                                                                                                              |
| B4 Tamaño canvas / DPR     | ✅     | 800×600 fijo                                                                                                                                           |
| C1 Callbacks 60 fps        | ✅     | solo si cambia                                                                                                                                         |
| C2 Memo del canvas         | ⚠️     | sin `memo`; `onGameOver` inline                                                                                                                        |
| C3 Efecto reinicia loop    | ✅     | `[]`, `callbacksRef`, `setSkin`                                                                                                                        |
| C4 Fugas / cleanup         | ✅     | completo; menor: `getBoundingClientRect` en cada `pointermove`                                                                                         |
| C5 setState en loop        | ✅     | ninguno                                                                                                                                                |

Medición: no realizada (paralelo) · tsc ✅ · eslint ✅

### Pendientes / requieren aprobación

1. `lib/games/arkanoid/skins.ts:82-94,161-179` + `index.ts:232-240` — B1/A6 — `buildSpriteCache(skin)` al crear el juego y en `setSkin` (ladrillo por color, pala, pelota), en clásico y neón. Las explosiones siguen en vivo. (compartido: no)
2. `lib/games/arkanoid/skins.ts:88,115,168,191,210,230` — A1 — colores rgba precalculados por skin. (compartido: no)
3. `lib/games/arkanoid/index.ts:226-227` — A1 — compactar `explosions` en el sitio. (compartido: no)
4. `lib/games/arkanoid/skins.ts:319-320,56-60` — A1 — `FX`/`FY` como constantes de módulo; `explosionStep` sin crear un objeto nuevo. (compartido: no)
5. `lib/games/arkanoid/index.ts:287-291` — C4 (baja) — cachear el rect y refrescarlo en `resize`. (compartido: no)
6. `components/arkanoid-canvas.tsx:21,74` + `game-player.tsx:230` — C2 — `memo` + deps `[]` en el handle; requiere `useCallback` en GamePlayer. (compartido: sí)

## Serpentina (`serpentina`) — ❌ — 2026-11-29 — audit

| Check                      | Estado | Nota (coste / fix)                                                                                                                                                           |
| -------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1 Allocaciones por frame  | ❌     | `withAlpha` por segmento (hasta ~300 regex+string/frame); `eatEffects.filter` + `updateParticles` (2 arrays/frame); `eyeOffsets.map`; `cellCenter`/`fitSprite` crean objetos |
| A2 Búsquedas O(n) hot loop | ✅     | la autocolisión es O(N) por paso, no por frame                                                                                                                               |
| A3 Timers sin límite       | ⚠️     | `fruit.age` sin tope (se reinicia con cada fruta) → envolver por `FLOAT_PERIOD_MS`                                                                                           |
| A4 Redraw en pausa         | ✅     | pausa cancela el RAF; game over dibuja 1 frame                                                                                                                               |
| A5 dt sin clamp            | ✅     | `MAX_DT = 50`, `MAX_STEPS_PER_FRAME = 3`                                                                                                                                     |
| A6 Estado ctx redundante   | ⚠️     | por segmento; retro ~9 fillRect por segmento                                                                                                                                 |
| B1 shadowBlur/frame        | ❌     | clásico N+2…8, neón N+3…10 + grid 800×600 con blur → ~25–70/frame, >100 al final → sprite de cuerpo por skin + capa offscreen del grid neón                                  |
| B2 Fondo estático          | ⚠️     | retro: 336 fillRect de puntos → un solo path o caché                                                                                                                         |
| B3 Texto canvas por frame  | ✅     | sin texto                                                                                                                                                                    |
| B4 Tamaño canvas / DPR     | ✅     | 800×600 fijo                                                                                                                                                                 |
| C1 Callbacks 60 fps        | ✅     | solo al comer                                                                                                                                                                |
| C2 Memo del canvas         | ⚠️     | sin `memo`; `onGameOver` inline                                                                                                                                              |
| C3 Efecto reinicia loop    | ✅     | `[]`, skin en un efecto aparte                                                                                                                                               |
| C4 Fugas / cleanup         | ✅     | completo; `pixelCache` WeakMap acotado                                                                                                                                       |
| C5 setState en loop        | ✅     | ninguno                                                                                                                                                                      |

Medición: no realizada (paralelo) · tsc ✅ · eslint ✅

### Pendientes / requieren aprobación

1. `lib/games/snake/skins.ts:116,181,169` — B1 — caché del sprite del cuerpo por skin (34 px + `SPRITE_PAD`) + capa offscreen del grid neón; cabeza, ojos, fruta y partículas en vivo. (compartido: no)
2. `lib/games/snake/skins.ts:101,114,166,182` + `utils.ts:91` — A1 — precomputar colores con alpha fija por skin. (compartido: no)
3. `lib/games/snake/index.ts:182-183`, `entities.ts:191` — A1 — compactar en el sitio. (compartido: no)
4. `lib/games/snake/skins.ts:79` — A1 — tabla de ojos por dirección. (compartido: no)
5. `lib/games/snake/entities.ts:133-134` — A1 (menor) — reutilizar buffers en `stepSnake`. (compartido: no)
6. `lib/games/snake/index.ts:180` — A3 — envolver `fruit.age`. (compartido: no)
7. `lib/games/snake/skins.ts:247-251` — B2 — rejilla retro en un solo path. (compartido: no)
8. `components/game-player.tsx:230` + `snake-canvas.tsx:21` — C2 — `useCallback` + `memo`. (compartido: sí)
