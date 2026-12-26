# SPEC 15 — Hardening de autenticación (redirects, usernames únicos y puntajes confiables)

> **Status:** Aprobado
> **Depends on:** SPEC 06 (`scores`, `scores_best`, `game_stats`), SPEC 13 (Supabase Auth, `lib/auth.ts`, `/auth/*`, `scores.user_id`), SPEC 14 (grants mínimos, reglas de contraseña)
> **Date:** 2026-12-25
> **Objective:** Cerrar los hallazgos de la revisión de autenticación: open redirect en `safeNext`, suplantación de nombres en el leaderboard, usernames no únicos, puntajes arbitrarios, cambio de contraseña sin reautenticación y enumeración de correos en el registro.

---

## Por qué existe esta spec

Revisión de seguridad del 2026-12-25 sobre el código de SPEC 13/14 y la BD (vía MCP Supabase):

- **Open redirect (alto).** `safeNext` (`lib/auth.ts:118`) acepta `"/\t/evil.com"`. `new URL("/\t/evil.com", origin)` elimina el tab y resuelve a `https://evil.com/` (verificado con Node; igual con `\n` y `\r`). Explotable desde `/auth/callback?token_hash=<OTP del atacante>&type=magiclink&next=/%09/evil.com`: login CSRF + redirección a sitio externo.
- **Suplantación en el leaderboard (medio).** La policy `scores_insert_anon_or_self` permite `user_id IS NULL` con cualquier `player_name`, y no compara `player_name` con el username cuando `user_id` está presente.
- **Username no único ni validado en servidor (medio).** Vive en `user_metadata`, editable por el propio usuario con `updateUser({ data })`. Se salta `validateUsername` y puede copiar el nombre de otro.
- **Puntajes confiados al cliente (medio).** `insert` directo por REST con cualquier `score` y cualquier `game_id`.
- **Cambio de contraseña sin reautenticación (bajo).** `updateUser({ password })` funciona con cualquier sesión activa.
- **Enumeración de correos (bajo).** `user_already_exists`/`email_exists` muestran "Ya existe una cuenta con ese correo."

Estado de datos (2026-12-25): 2 usuarios en `auth.users`, 0 usernames duplicados, 0 usernames inválidos. 6 filas en `scores` (4 de invitado), 0 filas con `player_name` distinto del username. Máximos actuales: `caida` 2074, `bloque-buster` 840, `serpentina` 120, `rocas` 70 (`ranaria` sin filas).

Antes de tocar rutas Next: leer los docs relevantes en `node_modules/next/dist/docs/` (AGENTS.md). Para UI nueva (campo de código de reautenticación) usar `/frontend-design` con la estética de `.auth-card`.

---

## Scope

**In:**

- **`safeNext` robusto** (`lib/auth.ts`):
  - Rechaza (`"/"`) cualquier `next` con caracteres de control (`\t`, `\n`, `\r` o cualquier `< 0x20`) o con `\`.
  - Resuelve con `new URL(next, base)` y solo acepta si el origen resultante es el de la base. Devuelve `pathname + search + hash`.
  - Se mantienen las reglas actuales: debe empezar por `/` y no por `//`.
- **Tabla `public.profiles`** como fuente de verdad del username:
  - Username único y validado en BD (`CHECK ^[A-Z0-9_]{3,10}$`, índice único).
  - Trigger `on_auth_user_created` (en `auth.users`, `AFTER INSERT`) crea la fila desde `raw_user_meta_data->>'username'` (normalizado a mayúsculas). Si viene vacío (OAuth), `username = null`. Si choca con uno existente o es inválido, el registro falla.
  - Backfill de los usuarios existentes.
  - RPC `public.username_available(p_name text) returns boolean` (anon + authenticated). El tab CREAR CUENTA la llama antes de `signUp`.
  - RPC `public.set_username(p_name text) returns void` (`SECURITY DEFINER`, solo authenticated). Solo fija el username si el del llamador es `null`. Valida el formato y la unicidad.
  - El cliente no tiene `INSERT`/`UPDATE`/`DELETE` sobre `profiles`. Solo `SELECT` de su propia fila.
  - `user_metadata.username` se sigue escribiendo como copia (registro y `/auth/nombre`), pero ni la app ni la BD lo usan para decidir.
- **App lee el username de `profiles`:**
  - `components/session-provider.tsx`: `toUser` obtiene `name` de `profiles` (consulta por `id`), no de `user_metadata`.
  - `app/auth/callback/route.ts`: `hasUsername` consulta `profiles`.
  - `components/username-form.tsx`: llama a `rpc("set_username")` y luego, sin bloquear, a `updateUser({ data: { username } })` para la copia.
  - `components/auth-form.tsx` (CREAR CUENTA): `username_available` antes de `signUp`. Si es `false`, muestra "Ese usuario ya está en uso." sin llamar a `signUp`.
- **Trigger en `scores`** (`BEFORE INSERT`, `SECURITY DEFINER`):
  - Si `user_id` no es null: `player_name := profiles.username`. Si ese usuario no tiene username → excepción `username_required`.
  - Si `user_id` es null y `upper(player_name)` coincide con un `profiles.username` → excepción `reserved_name`.
  - `game_id` debe existir en `game_score_limits`. Si no existe → excepción `unknown_game`.
  - `score` debe estar entre `0` y el `max_score` del juego. Si no → excepción `score_out_of_range`.
- **Tabla `private.game_score_limits(game_id, max_score)`** (creada en `public` y movida a `private` en el paso 8):
  - Una fila por juego del catálogo: `rocas`, `caida`, `bloque-buster`, `serpentina`, `ranaria`.
  - Los topes se derivan del código de cada juego (`lib/games/<name>/`) durante la implementación. Se estima un máximo realista de una partida y se fija ≈5× ese valor. El cálculo de cada tope queda comentado en la migración.
  - Sin grants para `anon`/`authenticated`. Solo la lee el trigger.
- **Mensajes en `lib/scores.ts`**: `submitScore` mapea `reserved_name`, `username_required`, `unknown_game` y `score_out_of_range` a español. Ejemplo: `reserved_name` → "Ese nombre pertenece a una cuenta registrada. Elige otro."
- **Secure password change:**
  - Activar en el dashboard (ver "Configuración manual").
  - `components/new-password-form.tsx`: si `updateUser` devuelve `reauthentication_needed`, llamar a `auth.reauthenticate()`. La tarjeta muestra un campo "Código" (OTP enviado al correo). Reintentar `updateUser({ password, nonce })`.
  - Mensajes nuevos en `lib/auth.ts`: `reauthentication_needed`, `reauthentication_not_valid`.
- **Sin enumeración de correos en el registro:**
  - En `auth-form.tsx` (CREAR CUENTA), `user_already_exists` y `email_exists` llevan al mismo estado "REVISA TU CORREO" que un registro exitoso.
  - El login sigue usando `invalid_credentials`, que ya es genérico.
  - Verificar en el dashboard que _Confirm email_ está activo.
- Actualizar `references/security/security-checklist.md`, `references/security/security-audit.md` (hallazgos cerrados) y `CLAUDE.md` (profiles, grants nuevos, triggers).

**Out of scope (para futuras specs):**

- Validación anti-trampa real de partidas (eventos, duración, firma o Edge Function).
- Página de perfil, cambio de username o borrado de cuenta.
- Login con username.
- Rate limit propio de login/registro, más allá del de Supabase Auth (SPEC 14).
- Marcar visualmente a los invitados en el Salón.
- CAPTCHA.
- Limpiar puntajes históricos o marcar los que superen los topes nuevos.
- Tests automatizados.

---

## Data model

```sql
-- public.profiles
create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  username   text unique check (username ~ '^[A-Z0-9_]{3,10}$'),  -- null = aún no eligió (OAuth)
  created_at timestamptz not null default now()
);
-- RLS on. Policy profiles_select_own: SELECT to authenticated using (id = (select auth.uid())).
-- Grants: authenticated = SELECT. anon = nada.

-- private.game_score_limits (fuera de la Data API)
create table private.game_score_limits (
  game_id   text primary key,
  max_score integer not null check (max_score > 0)
);
-- RLS on + policy game_score_limits_no_client (FOR ALL TO anon, authenticated USING false).
-- Sin grants para anon/authenticated.
```

Funciones (todas con `set search_path = ''`, `revoke execute ... from public`):

| Función                                   | Tipo                                       | Execute para        |
| ----------------------------------------- | ------------------------------------------ | ------------------- |
| `public.handle_new_user()`                | trigger `AFTER INSERT` en `auth.users`     | — (solo trigger)    |
| `public.scores_before_insert()`           | trigger `BEFORE INSERT` en `public.scores` | — (solo trigger)    |
| `public.username_available(p_name text)`  | `SECURITY INVOKER` wrapper → `private.*`   | anon, authenticated |
| `public.set_username(p_name text)`        | `SECURITY INVOKER` wrapper → `private.*`   | authenticated       |
| `private.username_available(p_name text)` | `SECURITY DEFINER`, `returns boolean`      | anon, authenticated |
| `private.set_username(p_name text)`       | `SECURITY DEFINER`, `returns void`         | authenticated       |

Schema `private`: no expuesto por la Data API; `usage` solo para `anon`, `authenticated`. La lógica con privilegios vive ahí; `public` solo expone wrappers con la misma firma (lo que llama `supabase.rpc`).

Códigos de excepción del trigger de `scores` (en `message`, errcode `P0001`): `reserved_name`, `username_required`, `unknown_game`, `score_out_of_range`.

Cliente:

```ts
// components/session-provider.tsx: User.name sale de profiles.username
// lib/auth.ts
export function safeNext(next: string | null): string; // misma firma, lógica nueva
// MESSAGES nuevos: username_taken, reauthentication_needed, reauthentication_not_valid
```

No cambian: policies de `scores`, vistas `scores_best`/`game_stats`, grants de SPEC 14.

---

## Implementation plan

1. **Verificación previa (MCP).** `list_tables`, grants de `scores`, `get_advisors(security)`. Repetir la consulta de duplicados/usernames inválidos en `auth.users`. Confirmar que el estado coincide con "Por qué existe esta spec".
2. **`safeNext`.** Reescribir en `lib/auth.ts`. Verificar con `node -e`: `"/\t/evil.com"`, `"/\n/evil.com"`, `"//evil.com"`, `"/\\evil.com"`, `"https://evil.com"` y `null` → `"/"`. `"/juegos?x=1#a"` y `"/auth/nueva-clave"` se devuelven igual.
3. **Migración `create_profiles`.**
   - Tabla, RLS, policy y grant de `profiles`.
   - Función + trigger `handle_new_user`.
   - Backfill desde `auth.users`.
   - Verificar: 2 filas con el username correcto.
   - Prueba: registrar un usuario de prueba con username duplicado → el registro falla. Borrar el usuario de prueba.
4. **Migración `username_rpcs`.** `username_available` y `set_username` con sus grants. Verificar con `execute_sql`: disponibilidad `true`/`false`; `set_username` rechaza formato inválido, nombre tomado y usuario que ya tiene nombre.
5. **App lee `profiles`.** `session-provider.tsx`, `app/auth/callback/route.ts` y `username-form.tsx` (RPC + copia en metadata). Prueba manual: login email muestra el username en `Nav`. Una cuenta OAuth sin nombre llega a `/auth/nombre` y puede elegirlo una sola vez.
6. **Registro.** `auth-form.tsx`: `username_available` antes de `signUp` y mensaje `username_taken`. `user_already_exists`/`email_exists` → estado "REVISA TU CORREO".
7. **Migración `game_score_limits`.** Leer la lógica de puntaje de cada juego en `lib/games/<name>/` y calcular los topes (≈5× el máximo realista), comentados en el SQL. Crear la tabla y sembrar las 5 filas. Comprobar que ningún puntaje existente supera su tope.
8. **Migración `scores_before_insert`.** Función + trigger en `scores`. Verificar con `execute_sql` usando `set local role anon` / `authenticated` + `request.jwt.claims`:
   - Un invitado con nombre de cuenta falla con `reserved_name`.
   - Un logueado con `player_name` falso guarda su username real.
   - `game_id` inventado falla con `unknown_game`.
   - `score` negativo o sobre el tope falla con `score_out_of_range`.
9. **Mensajes de puntaje.** `lib/scores.ts` mapea los 4 códigos. Smoke test en la app: guardar como invitado (nombre libre y nombre reservado) y como logueado.
10. **Secure password change.** Activar en el dashboard. `new-password-form.tsx` con el flujo `reauthenticate()` + campo código + `nonce` (`/frontend-design`), y mensajes nuevos en `lib/auth.ts`.
11. **Cierre.**
    - `npm run lint` y `npx tsc --noEmit`.
    - `get_advisors(security)` sin advisors nuevos por las funciones/tablas añadidas.
    - Ejecutar `security-guardian all`.
    - Actualizar checklist, audit y `CLAUDE.md`.

---

## Configuración manual (Supabase dashboard)

1. **Authentication → Sign In / Providers → Email:** _Confirm email_ = activo (verificar). _Secure password change_ = activo.
2. Sin cambios en rate limits ni en reglas de contraseña (SPEC 14).

---

## Acceptance criteria

- [ ] `safeNext` devuelve `"/"` para `"/\t/evil.com"`, `"/\n/evil.com"`, `"/\r/evil.com"`, `"//evil.com"`, `"/\\evil.com"`, `"https://evil.com"`, `""`, `null` y los que colapsan a `//` al resolver segmentos `.`/`..`: `"/.//evil.com"`, `"/..//evil.com"`, `"/a/..//evil.com"`, `"/%2e//evil.com"`, `"/%2E%2E//evil.com"`.
- [ ] `safeNext("/juegos?x=1#a") === "/juegos?x=1#a"` y `safeNext("/auth/nueva-clave") === "/auth/nueva-clave"`.
- [ ] `GET /auth/callback?next=/%09/evil.com&...` nunca redirige a un host distinto del de la app.
- [ ] `public.profiles` existe con RLS activo, índice único en `username` y CHECK de formato; tiene una fila por cada usuario de `auth.users`.
- [ ] `anon` no tiene ningún privilegio sobre `profiles`. `authenticated` tiene solo `SELECT` y ve únicamente su fila.
- [ ] Registrar una cuenta con un username ya existente muestra "Ese usuario ya está en uso." y no envía correo.
- [ ] Un `signUp` directo con username duplicado (saltando la UI) falla y no crea el usuario.
- [ ] `updateUser({ data: { username: "OTRO" } })` desde la consola no cambia el nombre mostrado en `Nav` ni el `player_name` de puntajes nuevos.
- [ ] `set_username` funciona una sola vez por cuenta (OAuth sin nombre). Un segundo intento o un nombre tomado devuelve error.
- [ ] `username_available` y `set_username` no son ejecutables por roles distintos a los de la tabla de funciones. `handle_new_user` y `scores_before_insert` no son ejecutables por `anon`/`authenticated`.
- [ ] Un invitado que guarda con el nombre de una cuenta existente ve "Ese nombre pertenece a una cuenta registrada. Elige otro." y no se inserta la fila.
- [ ] Un insert REST con `user_id` propio y `player_name` falso guarda el username real.
- [ ] Un insert REST con `game_id` inexistente, `score < 0` o `score > max_score` falla.
- [ ] `game_score_limits` tiene exactamente 5 filas (`rocas`, `caida`, `bloque-buster`, `serpentina`, `ranaria`), con el cálculo de cada tope comentado en la migración.
- [ ] Guardar puntaje como invitado (nombre libre) y como logueado sigue funcionando. `/salon` y `/juegos/[id]` cargan sin errores.
- [ ] Registrarse con un correo ya registrado muestra el estado "REVISA TU CORREO", igual que un registro nuevo.
- [ ] Dashboard: _Confirm email_ y _Secure password change_ activos.
- [ ] Si Supabase pide reautenticación en `/auth/nueva-clave`, la tarjeta pide el código y el cambio se completa con él. Un código incorrecto muestra `reauthentication_not_valid`.
- [ ] `npm run lint` y `npx tsc --noEmit` sin errores.
- [ ] `get_advisors(security)` no reporta advisors nuevos por `profiles`, `game_score_limits` ni las 4 funciones.
- [ ] `security-checklist.md`, `security-audit.md` y `CLAUDE.md` actualizados.

---

## Decisions taken and discarded

- **Una sola spec** (vs. dividir en 2): `profiles` es la base del control de `player_name` y de nombres reservados; separarlos dejaría el trigger de `scores` sin fuente fiable.
- **`profiles` + trigger + RPCs `SECURITY DEFINER`** (vs. que el cliente escriba con RLS): el cliente no tiene grants de escritura (línea de SPEC 14). La unicidad y el formato se validan en un solo lugar.
- **RPCs: lógica `SECURITY DEFINER` en schema `private` + wrappers `SECURITY INVOKER` en `public`** (decidido durante la implementación, paso 4): con las funciones `DEFINER` directamente en `public` los advisors 0028/0029 las marcan. El patrón wrapper es el recomendado por Supabase, deja los advisors limpios y no cambia la API del cliente. Descartado aceptar los warnings (ruido permanente) y `INVOKER` + `SELECT` para `anon` en `profiles` (rompe el modelo de grants).
- **`user_metadata.username` se mantiene como copia** (vs. dejar de escribirlo): no rompe nada que aún lo lea. La fuente de verdad es `profiles`.
- **El username solo se fija una vez**: no hay página de perfil; cambiarlo abriría suplantación de nombres históricos.
- **El trigger sobrescribe `player_name`** (vs. que RLS lo exija): el cliente legítimo nunca falla por un desajuste. Un cliente malicioso no puede elegir el nombre.
- **Bloquear nombres reservados a invitados** (vs. marcar invitados o prohibir que guarden): mantiene la experiencia de invitado de SPEC 13 sin permitir suplantación.
- **Topes por juego en BD** (vs. tope global o validación server-side): rechaza valores absurdos y juegos inventados con poco coste. La validación real de partidas queda fuera (ver Riesgos).
- **Topes ≈5× el máximo realista, derivados del código**: margen para buenos jugadores sin dejar pasar valores de 9 dígitos.
- **`game_score_limits` en schema `private` + policy deny explícita** (decidido durante la implementación, paso 8): el advisor INFO 0008 (`rls_enabled_no_policy`) marcaba la tabla. Moverla a `private` la saca de la API REST, pero no quita el aviso (el linter revisa todos los schemas). La policy `USING (false)` deja escrita la intención y mantiene RLS como defensa extra. Descartado desactivar RLS y aceptar el INFO.
- **Juegos finitos = máximo teórico exacto** (decidido durante la implementación, paso 7): `bloque-buster` (208 bloques × 10 = 2.080) y `serpentina` (297 frutas × 10 = 2.970) tienen un máximo alcanzable; ×5 permitiría puntajes imposibles. Los juegos sin fin usan ×5: `rocas` 221.000, `caida` 500.000, `ranaria` 65.000. Descartado ×5 para todos y teórico + 10%.
- **`username_available` pública** (vs. ocultarla): los usernames ya son públicos en el Salón, así que no revela nada nuevo.
- **`safeNext` con `new URL` + comparación de origen** (vs. añadir más prefijos prohibidos): se valida igual que el navegador resuelve la URL. Una lista de prefijos siempre deja casos sin cubrir.
- **Secure password change con OTP** (vs. solo mapear el error): con el ajuste activo, Supabase pide reautenticación en sesiones de más de 24 h. Sin el flujo de código, el usuario quedaría bloqueado.
- **Registro con correo existente = "REVISA TU CORREO"** (vs. mensaje explícito): no revela qué correos tienen cuenta. Coherente con `/auth/recuperar` (SPEC 13).

---

## Identified risks

| Riesgo                                                                                        | Mitigación                                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Carrera entre `username_available` y `signUp` (dos registros simultáneos con el mismo nombre) | El índice único hace fallar el trigger. El registro perdedor recibe un error genérico (`unexpected_failure`), que se mapea a "Ese usuario ya está en uso o hubo un error. Inténtalo de nuevo." |
| Un fallo en `handle_new_user` bloquea todos los registros, OAuth incluido                     | Función mínima con `search_path = ''`. Prueba de registro email y OAuth en el paso 3 antes de seguir.                                                                                          |
| Topes demasiado bajos rechazan partidas legítimas                                             | ≈5× con el cálculo documentado. Se ajustan con un `update` en `game_score_limits` sin cambiar código.                                                                                          |
| Un juego nuevo sin fila en `game_score_limits` no puede guardar puntajes                      | `unknown_game` es explícito. Añadir la fila pasa al checklist de `/add-game` (`references/integration-checklist.md`).                                                                          |
| Los topes no impiden puntajes falsos dentro del rango                                         | Aceptado. La validación real de partidas queda fuera de esta spec.                                                                                                                             |
| `SessionProvider` hace una consulta extra a `profiles` en cada cambio de sesión               | Una sola fila por PK. Se cachea en el estado del provider.                                                                                                                                     |
| Llamar a `auth.*` dentro de `onAuthStateChange` provoca deadlock (SPEC 13)                    | La consulta a `profiles` va fuera del callback, en un efecto que depende del `user.id`.                                                                                                        |
| Invitados que ya usaban un nombre que luego registra otra persona                             | A partir de ese momento ya no pueden usarlo. Sus filas históricas se conservan.                                                                                                                |

---

## What is **not** in this spec

- Validación anti-trampa de partidas (Edge Function, firma, eventos).
- Perfil de usuario, cambio de username o borrado de cuenta.
- Login con username, CAPTCHA o rate limit propio.
- Distintivo de invitado en el Salón.
- Limpieza de puntajes históricos.
- Tests automatizados.

Cada uno, si llega, va en su propia spec.
