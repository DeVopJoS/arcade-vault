# Auditorías de seguridad — Arcade Vault

> Generado por el agente `security-guardian`. Sección más reciente arriba; se conservan las 5 últimas.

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
