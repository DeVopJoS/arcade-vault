# game-performance-booster — memoria

## Convenciones

- Fuente de patrones: `specs/12-frogger-performance.md` (2026-05-25). Fixes aceptados: constantes de módulo para `setLineDash`, `pauseDrawn` (no parar RAF), timers con `% ciclo`, índice precomputado (`Map`), `memo` en canvas, caché de sprites neón offscreen (shadowBlur horneado, `SPRITE_PAD = 20`).
- Descartado por el usuario en SPEC 12: offscreen para fondo estático (salvo jank persistente), parar RAF en pausa, eliminar HUD React, `memo` con comparador custom.
- 2026-11-29: SPEC 12 sin commitear y su commit `35b7672` no existe; `lib/games/ranaria/` no tiene ninguno de sus fixes → Ranaria sigue pendiente de auditar/boost.
- Infra compartida (`game-player.tsx`, registry, gamepad): solo reportar + proponer spec.

## Auditorías

<!-- <YYYY-MM-DD> · <gameId> · <audit|boost> · <estado> · <n hallazgos> · <n fixes> -->

- 2026-11-29 · rocas · audit · ❌ · 8 hallazgos · 0 fixes
- 2026-11-29 · caida · audit · ❌ · 9 hallazgos · 0 fixes
- 2026-11-29 · bloque-buster · audit · ❌ · 6 hallazgos · 0 fixes
- 2026-11-29 · serpentina · audit · ❌ · 6 hallazgos · 0 fixes
- 2026-11-29 · rocas · boost · ⚠️ · 7 hallazgos · 7 fixes (worktree, sin merge)
- 2026-11-29 · caida · boost · ⚠️ · 3 hallazgos + 2 bajos pendientes · 6 fixes (worktree, sin merge)
- 2026-11-29 · bloque-buster · boost · ✅ · 6 hallazgos · 6 fixes (worktree, sin merge)
- 2026-11-29 · serpentina · boost · ✅ · 7 hallazgos · 7 fixes (worktree, sin merge)

## Patrones observados (2026-11-29, sin confirmar por usuario)

- `shadowBlur` masivo también en skin `clasico` (rocas, caida, bloque-buster, serpentina) → la caché de sprites debe cubrir toda skin con glow, no solo neón.
- Los 4 juegos paran el RAF en pausa (válido, distinto de `pauseDrawn`). El hueco está en game over: rocas y caida redibujan sin fin; GamePlayer no llama a `pause()` en `onGameOver`.
- `withAlpha`/`hexAlpha` (regex + string) por entidad y frame en los 4 → precomputar por skin.
- `game-player.tsx:230` `onGameOver` inline → `memo` inútil en todos los canvas (compartido, pendiente de spec).
- Auditorías en paralelo: no escribir el reporte ni la memoria desde cada instancia ni usar Playwright (navegador compartido); consolida la sesión principal.
