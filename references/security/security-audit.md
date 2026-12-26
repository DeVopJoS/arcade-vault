# Auditorías de seguridad — Arcade Vault

> Generado por el agente `security-guardian`. Sección más reciente arriba; se conservan las 5 últimas.

## Auditoría de seguridad — 2026-12-25 — all · audit — ❌

Post SPEC 15 (rama `spec-15-hardening-autenticacion`). Leyenda: ✅ ok · ⚠️ menor/aceptado · ❌ problema

### Base de datos

| Check                         | Estado | Nota                                                                                                                                                                                                                                               |
| ----------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1 RLS tablas                 | ✅     | RLS on en `public.scores`, `public.profiles`, `private.game_score_limits`.                                                                                                                                                                         |
| D2 Policies                   | ✅     | `scores_*` = línea base. `profiles_select_own` (SELECT authenticated, `id = (select auth.uid())`). `game_score_limits_no_client` (ALL anon/auth, `false`). Nada compara con `user_metadata`.                                                       |
| D3 Grants                     | ⚠️     | `profiles`: authenticated SELECT, anon nada. `game_score_limits`: sin grants. `scores`/vistas = línea base. `pg_default_acl` en `public` sigue dando ALL/EXECUTE (persistente). Schema `private` sin default ACL, `usage` anon/auth, sin `create`. |
| D4 Funciones SECURITY DEFINER | ✅     | Todas con `search_path=''`. `handle_new_user`/`scores_before_insert`/`rls_auto_enable`: sin EXECUTE anon/auth. `private.username_available` anon+auth, `private.set_username` solo auth. Wrappers `public.*` INVOKER con mismos grants.            |
| D5 Vistas security_invoker    | ✅     | `scores_best`, `game_stats` con `security_invoker=true`.                                                                                                                                                                                           |
| D6 Advisors                   | ⚠️     | Security: solo `auth_leaked_password_protection` (aceptado). 0008/0028/0029 limpios. Performance: 2× `unused_index` INFO (persistente, sin impacto).                                                                                               |
| D7 ensure_rls                 | ✅     | Habilitado (`O`). Triggers `on_auth_user_created` y `scores_before_insert` habilitados.                                                                                                                                                            |
| D8 Extensiones                | ✅     | Sin cambios; ninguna en `public`.                                                                                                                                                                                                                  |
| D9 Migraciones                | ✅     | 7 nuevas (`20261226002427 create_profiles` … `20261226004658 game_score_limits_deny_policy`), todas reflejadas en SPEC 15; ninguna reabre grants.                                                                                                  |
| D10 Actividad Auth            | ✅     | 24 h: 18 eventos, 1 `otp_expired`, sin rate limits. 3 usuarios = 3 perfiles, 0 username null, 0 sin confirmar. 0 puntajes sobre tope.                                                                                                              |
| D11 Storage                   | ✅     | Sin buckets.                                                                                                                                                                                                                                       |

### Aplicación

| Check                        | Estado | Nota                                                                                                                                                                                                         |
| ---------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A1 Secretos                  | ✅     | Sin matches. `.env*` ignorados, solo `.env.template` trackeado, sin historial.                                                                                                                               |
| A2 Headers                   | ✅     | `curl -sI localhost:3000/` (dev): 5 headers, sin `X-Powered-By`.                                                                                                                                             |
| A3 Open redirect             | ✅     | Corregido 2026-12-25 (SPEC 15, paso 11): `safeNext` rechaza también rutas resueltas que empiecen por `//` (`/.//evil.com`, `/%2e//evil.com` → `/`); callback verificado con curl.                            |
| A4 Sesión servidor / proxy   | ✅     | Sin `getSession()` en server. Callback consulta `profiles` con cliente SSR (RLS propia fila).                                                                                                                |
| A5 Rutas de escritura        | ⚠️     | `scores.insert` (grant+policy+trigger), `rpc set_username`/`username_available` (grants ok). `userId` desde sesión. Errores no mapeados de `submitScore` siguen mostrando `error.message` crudo.             |
| A6 Server actions / handlers | ✅     | Sin cambios en `/acerca`. Callback: `error` saneado `[a-z0-9_]`.                                                                                                                                             |
| A7 XSS / inyección           | ✅     | Sin sinks nuevos.                                                                                                                                                                                            |
| A8 Contraseñas / Auth        | ✅     | Registro: `user_already_exists`/`email_exists` → "REVISA TU CORREO". `new-password-form`: `reauthenticate()` + `nonce`. Mensajes nuevos mapeados. Dashboard (Secure password change) no verificable por MCP. |
| A9 Almacenamiento cliente    | ✅     | Sin cambios (skin, `av_scores`; `av_user` legacy se borra).                                                                                                                                                  |
| A10 Dependencias             | ✅     | `npm audit --omit=dev`: 0.                                                                                                                                                                                   |
| A11 Superficie expuesta      | ⚠️     | `/supabase-test` sigue pública (persistente, baja).                                                                                                                                                          |
| A12 Cookies / CORS           | ✅     | Sin cambios.                                                                                                                                                                                                 |

### Hallazgos de la revisión de autenticación (SPEC 15)

| Hallazgo                          | Estado                | Evidencia                                                                                                                                          |
| --------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open redirect `safeNext` (alto)   | ✅ cerrado            | Vector `\t\n\r`/`\`/`//` y bypass por dot-segments cerrados (fix aplicado tras esta auditoría).                                                    |
| Suplantación `player_name` (med.) | ✅ cerrado (residual) | Trigger fija `player_name` = `profiles.username` para logueados y lanza `reserved_name` a invitados. Residual: homoglifos Unicode (hallazgo 2).    |
| Username no único (medio)         | ✅ cerrado            | `profiles` unique + CHECK; `handle_new_user` en `auth.users`; `set_username` una sola vez (`for update` + `on conflict … where username is null`). |
| Puntajes arbitrarios (medio)      | ✅ cerrado (acotado)  | `private.game_score_limits` (5 filas) + `unknown_game`/`score_out_of_range`. Anti-trampa real fuera de alcance (aceptado).                         |
| Password change sin reauth (bajo) | ✅ cerrado (código)   | Flujo `reauthentication_needed` → `reauthenticate()` → `updateUser({ password, nonce })`. Toggle de dashboard: verificar manualmente.              |
| Enumeración de correos (bajo)     | ✅ cerrado            | `auth-form.tsx`: mismo estado que registro exitoso. `username_available` revela usernames, que ya son públicos en el Salón.                        |

### Hallazgos (por severidad)

1. [alta] A3 — `lib/auth.ts:147` (`safeNext`), usado en `app/auth/callback/route.ts:48,75` — tras `new URL(next, base)` se devuelve `url.pathname`, que ya resolvió dot-segments: `"/.//evil.com"` pasa los checks previos (no empieza por `//`) y sale como `"//evil.com"`; `NextResponse.redirect(new URL("//evil.com", origin))` = `https://evil.com/`. Mismo con `/..//`, `/a/..//`, `/%2e//`, `/%2E%2E//`. · impacto: open redirect tras `code`/`token_hash` válido (login CSRF + phishing), igual que el hallazgo original. · fix:
   ```ts
   const path = url.pathname + url.search + url.hash;
   if (path.startsWith("//")) return "/";
   return path;
   ```
   (o rechazar `next` si `path !== next`). Añadir `"/.//evil.com"` y `"/%2e//evil.com"` a los criterios de aceptación. · nuevo
2. [media] D2 — `public.scores_before_insert()` / `scores_name_chk` — invitados aceptan cualquier carácter Unicode en `player_name` (solo longitud 1–10); `reserved_name` compara `upper(trim())` exacto, así que `JOSUΕ` (Epsilon griega) o `JOSUE` + zero-width pasan y se ven idénticos en el Salón. · impacto: suplantación visual de una cuenta registrada. · fix (migración `scores_guest_name_charset`, 0 filas actuales lo violan):
   ```sql
   alter table public.scores add constraint scores_guest_name_chk
     check (user_id is not null or player_name ~ '^[A-Z0-9_ ]{1,10}$');
   ```
   - mapear `scores_guest_name_chk` en `lib/scores.ts` y restringir el input de invitado a `[A-Z0-9_ ]`. · nuevo
3. [media] D3 — `pg_default_acl` `public` (postgres/supabase_admin) ALL/EXECUTE a anon/authenticated. SPEC 15 hizo los revokes explícitos correctamente. · persistente
4. [baja] A5 — `lib/scores.ts:23,52` — códigos no mapeados (p. ej. RLS, check constraints) siguen mostrando `error.message` crudo. · fix: `?? "No se pudo guardar el puntaje."` + `console.error`. · persistente
5. [baja] A11 — `/supabase-test` pública. · persistente

Riesgos aceptados confirmados acotados: leaked password protection, sin CSP, XFO DENY, HSTS sin preload, rate limit in-memory `/acerca`, sin anti-trampa real (ahora acotado por topes). `username` en `user_metadata` ya no decide nada (solo copia).

### Fixes aplicados (modo fix)

— (modo audit)

### Acciones manuales para el usuario

- ~~Hallazgo 1 (antes de merge): aplicar el diff de `safeNext`.~~ Aplicado 2026-12-25.
- Hallazgo 2: migración `scores_guest_name_charset` vía `/spec` → `/spec-impl` (o ampliar SPEC 15).
- Dashboard: confirmar _Secure password change_ y _Confirm email_ activos (no verificable por MCP).

## Auditoría de seguridad — 2026-12-22 — all · audit — ⚠️

Leyenda: ✅ ok · ⚠️ menor/aceptado · ❌ problema

### Base de datos

| Check                         | Estado | Nota                                                                                                                                                                                                                    |
| ----------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1 RLS tablas                 | ✅     | Única tabla expuesta: `public.scores` con `relrowsecurity = true`. Sin tablas nuevas.                                                                                                                                   |
| D2 Policies                   | ✅     | Solo `scores_select_public` (SELECT `true`) y `scores_insert_anon_or_self` (INSERT, `user_id is null or user_id = (select auth.uid())`). Coincide con línea base; `auth.uid()` ya envuelto en `select`.                 |
| D3 Grants                     | ⚠️     | Grants actuales = línea base (`scores` SELECT+INSERT; vistas SELECT). `pg_default_acl` de `postgres`/`supabase_admin` en `public` sigue dando ALL (tablas), EXECUTE (funciones), rwU (secuencias) a anon/authenticated. |
| D4 Funciones SECURITY DEFINER | ✅     | Solo `rls_auto_enable()`: `search_path=pg_catalog`, EXECUTE = false para public/anon/authenticated.                                                                                                                     |
| D5 Vistas security_invoker    | ✅     | `scores_best`, `game_stats` con `security_invoker=true`.                                                                                                                                                                |
| D6 Advisors                   | ⚠️     | Security: solo `auth_leaked_password_protection` (aceptado, plan Free). Performance: 2× `unused_index` INFO (`scores_game_score_idx`, `scores_user_id_idx`) — sin impacto de seguridad.                                 |
| D7 ensure_rls                 | ✅     | Event trigger `ensure_rls` (`ddl_command_end`) habilitado (`O`).                                                                                                                                                        |
| D8 Extensiones                | ✅     | Instaladas: `pg_stat_statements`, `pgcrypto`, `uuid-ossp` (schema `extensions`), `supabase_vault`, `plpgsql`. Ninguna en `public`.                                                                                      |
| D9 Migraciones                | ✅     | 6 migraciones; última `20261201005056 rls_probe_check` (crea y borra `_rls_probe`, sin residuos). Ninguna reabre grants.                                                                                                |
| D10 Actividad Auth            | ✅     | 24 h: ~86 eventos auth, sin picos de error/rate limit. 30 días: 2 altas (2026-11-29), 0 sin confirmar.                                                                                                                  |
| D11 Storage                   | ✅     | Sin buckets.                                                                                                                                                                                                            |

### Aplicación

| Check                        | Estado | Nota                                                                                                                                                                                                      |
| ---------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1 Secretos                  | ✅     | Sin `service_role`/`sb_secret_`/JWT/Resend keys/PEM en el repo. `.env*` ignorados (`.gitignore:36`), solo `.env.template` trackeado, sin historial de `.env`. Publishable key = `sb_publishable_…`.       |
| A2 Headers                   | ⚠️     | `next.config.ts` con 5 headers + `poweredByHeader: false`. Sin server en :3000 → no verificado con `curl`.                                                                                                |
| A3 Open redirect             | ❌     | `safeNext` acepta `/\t/evil.com`, `/\n/…`, `/\r/…`: el parser URL elimina tab/CR/LF → `new URL()` resuelve a `https://evil.com/`. `redirectTo`/`emailRedirectTo` usan `window.location.origin` (ok).      |
| A4 Sesión servidor / proxy   | ✅     | `proxy.ts` + `lib/supabase/proxy.ts` siguen patrón `@supabase/ssr` (`getClaims` inmediato, cookies copiadas, matcher excluye estáticos). Ningún `getSession()` en server. Sin rutas protegidas en server. |
| A5 Rutas de escritura        | ⚠️     | Única escritura en tablas: `scores.insert` (grant+policy ok). `userId` sale de `useSession().user.id`. `updateUser` (username/password) vía Auth. `submitScore` devuelve `error.message` crudo a la UI.   |
| A6 Server actions / handlers | ✅     | `sendContactMessage`: validación tipo/longitud, rate limit, asunto sin CRLF, errores genéricos, sin logs de cuerpo. Callback: `error` saneado a `[a-z0-9_]`.                                              |
| A7 XSS / inyección           | ✅     | Sin `dangerouslySetInnerHTML`/`innerHTML`/`eval`. `href` solo con ids internos. Email Resend en `text` (no HTML).                                                                                         |
| A8 Contraseñas / Auth        | ✅     | `passwordChecks`/`PASSWORD_SYMBOLS` alineados con SPEC 14; login sin validación de complejidad; recuperar muestra mensaje neutro; `?error=` mapeado a mensajes fijos, renderizado como texto.             |
| A9 Almacenamiento cliente    | ✅     | `localStorage` solo skin y `av_scores` (juego/score/nombre); `av_user` legacy se borra.                                                                                                                   |
| A10 Dependencias             | ✅     | `npm audit --omit=dev`: 0 vulnerabilidades. next 16.4.5, @supabase/ssr 0.12.7, supabase-js 2.119.2.                                                                                                       |
| A11 Superficie expuesta      | ⚠️     | `/supabase-test` pública: muestra estado de conexión y `e.message` (p. ej. nombre de env var faltante / `HTTP nnn`). Bajo impacto.                                                                        |
| A12 Cookies / CORS           | ✅     | Cookies solo vía `@supabase/ssr`; sin `httpOnly`/`sameSite` manual ni `Access-Control-Allow-Origin`.                                                                                                      |

### Hallazgos (por severidad)

1. [alta] A3 — `lib/auth.ts:118` (`safeNext`) usado en `app/auth/callback/route.ts:38,65` — bypass con caracteres de control: `/auth/callback?…&next=/%09/evil.com` → `safeNext` devuelve `"/\t/evil.com"` → `new URL(path, origin)` = `https://evil.com/` (verificado con Node). · impacto: open redirect tras un `code`/`token_hash` válido (p. ej. atacante usa un enlace de su propia cuenta con username → víctima logueada en cuenta del atacante y enviada a phishing). Requiere flujo válido, pero es exactamente lo que `safeNext` debía impedir. · fix:
   ```ts
   export function safeNext(next: string | null): string {
     if (!next || !next.startsWith("/") || next.startsWith("//")) return "/";
     // El parser URL elimina \t\n\r ("/\t/x" → "//x") y trata "\" como "/".
     if (/[\x00-\x20\x7f\\]/.test(next)) return "/";
     try {
       const base = "http://internal.invalid";
       if (new URL(next, base).origin !== base) return "/";
     } catch {
       return "/";
     }
     return next;
   }
   ```
   · nuevo
2. [media] D3 — `pg_default_acl` (schema `public`, roles `postgres` y `supabase_admin`) — tablas/funciones/secuencias nuevas nacen con ALL/EXECUTE para anon/authenticated (default Supabase). · impacto: una migración futura que olvide `revoke` expone UPDATE/DELETE/TRUNCATE (RLS no cubre TRUNCATE) o funciones vía `/rest/v1/rpc`. Mitigado hoy por `ensure_rls`. · fix (opcional, migración `restrict_default_privileges_public`):
   ```sql
   alter default privileges for role postgres in schema public
     revoke update, delete, truncate, references, trigger on tables from anon, authenticated;
   alter default privileges for role postgres in schema public
     revoke execute on functions from anon, authenticated, public;
   ```
   Alternativa sin migración: recordar `revoke` explícito en cada spec que cree objetos. · persistente (diseño Supabase)
3. [baja] A5/A6 — `lib/scores.ts:35,40` → `components/game-player.tsx:150` — `error.message` de PostgREST se muestra al jugador (`ERROR: new row violates row-level security policy…`, nombres de constraints). · impacto: revela nombres de tabla/constraints/policies. · fix: devolver mensaje genérico (`"No se pudo guardar el puntaje."`) y conservar el detalle solo en `console.error`. · nuevo
4. [baja] A11 — `app/supabase-test/page.tsx:22`, `browser-check.tsx:95` — ruta de diagnóstico pública muestra `e.message`. · impacto: bajo (nombres de env vars, códigos HTTP). · fix: ocultar en producción (`if (process.env.NODE_ENV === "production") notFound();`) o eliminar la ruta. · nuevo

Riesgos aceptados confirmados acotados: leaked password protection (advisor WARN), username en `user_metadata`, `player_name` falsificable (acotado por checks `scores_name_chk` 1–10, `scores_score_chk` 0–10M, `scores_game_id_chk`), sin CSP, XFO DENY, HSTS sin preload, rate limit in-memory `/acerca` (nota: clave = primer valor de `x-forwarded-for`, falsificable si el proxy de despliegue no lo sobrescribe; `Map` sin purga).

### Fixes aplicados (modo fix)

— (modo audit)

### Acciones manuales para el usuario

- A3: aplicar el diff de `safeNext` (`/security-guardian app fix` o en una spec corta) — recomendado antes de deploy.
- D3 (opcional): migración `restrict_default_privileges_public` vía `/spec seguridad-default-privileges` → `/spec-impl`.
- A2: verificar headers con `npm run build && npm run start` + `curl -sI http://localhost:3000/` (no había server).
- Dashboard: sin cambios necesarios; config Auth (min 8, lower/upper/digit/symbol, 10/5 min) no verificable por MCP — confirmar visualmente si se modificó.
- Sin secretos filtrados → no hace falta rotar.
