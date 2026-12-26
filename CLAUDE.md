# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Arcade Vault: online game platform where users play and compete for points. UI/copy in Spanish. Development is spec-driven: `specs/NN-*.md` (via `/spec`, `/spec-impl` from `Klerith/fernando-skills`: `npx skills@latest add Klerith/fernando-skills`). `specs/.spec-config.yml`: `AutoCreateBranch: true` (`/spec-impl` creates branch `spec-NN-slug`).

Specs done: 01 MVP screens, 02 home, 03 about+contact (Resend), 04 Supabase connection, 05 Asteroids, 06 Hall of Fame (Supabase), 07 Tetris, 08 Arkanoid, 09 Snake, 10 gamepad móvil, 13 Supabase Auth, 14 hardening, 15 auth hardening (profiles, score trigger), game-jam frogger → Ranaria (`specs/game-jam/frogger/01-frogger-core.md`).

## Commands

`npm run dev | build | start | lint | format` (prettier). No test runner.

## Stack / gotchas

- Next.js 16.4.5, React 19.3, Tailwind v4, TypeScript strict, App Router in `app/`, path alias `@/*` → repo root.
- AGENTS.md: this Next.js version has breaking changes vs. training data — read relevant guide in `node_modules/next/dist/docs/` before writing Next code. `next dev` rewrites AGENTS.md blocks (incl. agent-feedback pass); commit it with work.
- `next.config.ts` enables `cacheComponents`, `partialPrefetching`, `experimental.agentFeedback`, and routes `*.css` through `@tailwindcss/turbopack` loader. `cacheComponents` changes caching/dynamic-data semantics — check docs before using fetch/cookies/etc.
- Security (SPEC 14): `next.config.ts` sends security headers on `/(.*)` (nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, HSTS; no CSP) + `poweredByHeader: false`. DB grants are minimal: anon/authenticated = `SELECT, INSERT` on `scores`, `SELECT` only on views `scores_best`/`game_stats` — new write paths need an explicit GRANT + RLS policy. Password rules (≥8, lower/upper/digit/symbol) mirror Supabase Auth in `lib/auth.ts` (`passwordChecks`) + `components/password-rules.tsx`. Checklist: `references/security/security-checklist.md`.
- Auth hardening (SPEC 15): username source of truth = `public.profiles` (unique, CHECK, created by trigger `on_auth_user_created` on `auth.users`; client = SELECT own row only); `user_metadata.username` is just a copy. RPCs `username_available`/`set_username` = `SECURITY INVOKER` wrappers in `public` → `SECURITY DEFINER` logic in schema `private` (not API-exposed). Trigger `scores_before_insert` overrides `player_name` for logged users, blocks registered names for guests (`reserved_name`), enforces `private.game_score_limits` (`unknown_game`/`score_out_of_range`) — **new game needs a row there**. `safeNext` validates origin via `new URL`.
- Layout uses the global `LayoutProps<"/">` type (typed routes helper), not hand-written props.
- Theme via CSS vars in `app/globals.css` (`--background`/`--foreground`, dark via `prefers-color-scheme`) mapped into Tailwind with `@theme inline`.
- Env (`.env.template` → `.env.local`): `RESEND_API_KEY`, `CONTACT_TO_EMAIL`, `RESEND_FROM_EMAIL` (opt), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

## Routes (`app/`)

- `/` home (`components/home.tsx`), `/acerca` about + contact form (server action `actions.ts` → Resend, in-memory rate limit `lib/rate-limit.ts`, 3/hour)
- `/juegos` library, `/juegos/[id]` detail (+ `not-found.tsx`), `/juegos/[id]/jugar` player
- Games implemented are: `arkanoid`, `asteriods`, `snake` and more... (see `\references\implemented-games.md` when you need to check which games are implemented and how to implement new ones.)
- `/salon` Hall of Fame (`components/hall-of-fame.tsx`), `/auth` (`auth-form.tsx`), `/supabase-test` connectivity check
- UI templates/mocks in `references/templates/` (JSX prototypes); `references/started-games/` = vanilla JS sources for ports; `references/source-assets/` = sprites.

## Games architecture

- Catalog: `lib/data.ts` (mock `Game` list: rocas, caida, bloque-buster, serpentina, ranaria).
- Registry: `lib/games/registry.ts` maps `gameId` → `{ component, hasLives }`. Ids without entry fall back to score simulation in `components/game-player.tsx`. Canvas contract: `GameCanvasProps` (`onScore/onLives/onLevel/onGameOver`) + `GameCanvasHandle` (`pause/resume/restart`).
- Each game: `components/<name>-canvas.tsx` (React wrapper) + `lib/games/<name>/` (`entities.ts`, `index.ts`, `utils.ts`, plus `board/pieces/levels/sprites` as needed). Games: `asteroids` (rocas), `tetris` (caida), `arkanoid` (bloque-buster), `snake` (serpentina), `ranaria` (ranaria; skins in `skins.ts`, canvas 640×560 aspect 8:7).
- Scores: `lib/scores.ts` (`submitScore`, `fetchLeaderboard`, `fetchGameStats`) via browser Supabase client. Tables/views: `scores` (insert), `scores_best` (leaderboard), `game_stats` (plays/players/best). Name uppercased, max 10 chars.
- `components/session-provider.tsx`: Supabase Auth session (`getUser` + `onAuthStateChange`); `user.name` read from `profiles`; `refreshProfile()` after `set_username`. `av_scores` local backup only.
- Supabase clients: `lib/supabase/client.ts` (browser), `lib/supabase/server.ts` (SSR, cookies).

## Tooling

- MCP (`.mcp.json`): `supabase` HTTP server (project-scoped; enabled in `.claude/settings.local.json`). Use for schema/migrations/advisors; inspect tables before schema changes.
- Hook (`.claude/settings.json`): PostToolUse on Write|Edit runs `.claude/hooks/format-lint.mjs` → prettier + eslint --fix on ts/tsx/js/jsx/mjs/json/css/md (skips node_modules, .next, demos). Lint errors block (exit 2) — fix them.
- Prettier config in `.prettierrc`; `demos/` is excluded from formatting.

## Skills

- `/frontend-design`: SIEMPRE usar para diseñar la interfaz de usuario.
- `/add-game` (`.claude/skills/add-game/`): genera spec `specs/NN-*.md` para un juego nuevo (port desde `references/started-games/` o desde cero) con leaderboard + integración en registry/GamePlayer. Solo escribe la spec; implementar con `/spec-impl`. Refs: `references/integration-checklist.md`, `references/spec-template.md`.
- Spec workflow: `/spec`, `/spec-impl` (fernando-skills).
- `/spec-impl-game` (`.claude/skills/spec-impl-game/`): mismo flujo de `/spec-impl` (lee y sigue su SKILL.md, fases 1–4) para specs de juegos (acepta también `specs/game-jam/<id>/spec.md`); al terminar el plan lanza en secuencia `skin-designer <gameId>` → `mobile-porter <gameId>` (nunca en paralelo). No commitea.

## Agents

Subagentes en `.claude/agents/` (ver con `/agents`).

- `game-planner` (`.claude/agents/game-planner.md`): planifica y decide qué juego nuevo encaja en la plataforma. Usar para "¿qué juego agregamos?", evaluar/priorizar ideas o aceptar/rechazar sugerencias previas.
  - Lee estado real (`references/implemented-games.md`, `lib/data.ts`, registry, `specs/`, `references/started-games/`, Supabase solo SELECT) y propone 2–4 candidatos originales puntuados (/35) + 1 recomendación.
  - Memoria persistente (`memory: project`) en `.claude/agent-memory/game-planner/`: `MEMORY.md` (preferencias del usuario, catálogo) y `suggestions.md` (registro de ideas con estado `sugerido|aceptado|rechazado|en-spec|implementado`). No repite ideas rechazadas. Commitear la memoria.
  - No escribe specs ni código. Flujo: `game-planner` → `/add-game <id>` → `/spec-impl`.
- `mobile-porter` (`.claude/agents/mobile-porter.md`): adapta un juego implementado al modo móvil de SPEC 10 (gamepad D-pad + A/B bajo el CRT vía `gamepad` en el registro + `setInput` en el handle; sin botones sobre el canvas). Elige mapeo según tipo de juego (tabla en el agente), quita overlays táctiles, verifica (`tsc`, `eslint`, Playwright táctil si hay dev server). Modo `audit` solo reporta. No toca `gamepad.tsx`/`GamePlayer`/`Nav` ni commitea. Memoria en `.claude/agent-memory/mobile-porter/`. Flujo: `/spec-impl` juego → `mobile-porter <id>`.
- `skin-designer` (`.claude/agents/skin-designer.md`): recibe un `gameId` implementado y valida/verifica sus 3 skins (`clasico` default, `neon`, `retro`) contra el contrato `lib/games/<name>/skins.ts` (`SKINS`, `DEFAULT_SKIN`, sin colores hardcodeados en render, contraste, propagación al canvas). Patrón de referencia: `references/started-games/03-tetris/game.js` (`SKINS` + `drawBlock` + `applySkin`). Corre `tsc`/`eslint`. Reporte en `references/skins-audit.md`; memoria en `.claude/agent-memory/skin-designer/`. Solo audita, no modifica código del juego.
- `security-guardian` (`.claude/agents/security-guardian.md`): audita seguridad de BD Supabase (RLS, policies, grants, SECURITY DEFINER, vistas `security_invoker`, `ensure_rls`, advisors, migraciones, logs Auth, storage) y app Next.js (secretos/.env, headers, open redirect/`safeNext`, `getUser` vs `getSession`/proxy, rutas de escritura vs grants, server actions, XSS, contraseñas, `npm audit`, `/supabase-test`). Línea base: SPEC 13 + 14. Args `[all|db|app] [fix]` (default audit). BD solo lectura → propone SQL (aplicar vía `/spec` → `/spec-impl`); `fix` solo en código de auth/supabase/proxy/next.config. Reporte `references/security/security-audit.md`; memoria `.claude/agent-memory/security-guardian/`. Usar tras migraciones, antes de deploy o al cerrar specs que toquen Auth/Supabase/`next.config.ts`. No commitea.
- `game-performance-booster` (`.claude/agents/game-performance-booster.md`): recibe un `gameId` y audita/optimiza rendimiento con checklist derivado de `specs/12-frogger-performance.md` (allocaciones por frame, redraw en pausa, timers sin límite, O(n) en hot loop, `shadowBlur` masivo → caché de sprites neón, re-renders/fugas React). Modo `audit` solo reporta; sin él aplica fixes en canvas + `lib/games/<name>/`. Verifica `tsc`/`eslint` + FPS por skin con Playwright si hay dev server. No toca `GamePlayer`/registry/gamepad sin aprobación ni commitea. Reporte en `references/performance-audit.md`; memoria en `.claude/agent-memory/game-performance-booster/`.
