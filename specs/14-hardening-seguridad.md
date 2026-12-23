# SPEC 14 — Hardening de seguridad (Supabase + headers Next.js)

> **Status:** Implementado
> **Depends on:** SPEC 06 (`scores`, `scores_best`, `game_stats`), SPEC 13 (Supabase Auth, `lib/auth.ts`, `scores.user_id`)
> **Date:** 2026-11-30
> **Objective:** Cerrar los puntos del checklist `references/security/security-checklist.md` revocando privilegios sobrantes en la BD, quitando el acceso público a `rls_auto_enable()`, endureciendo la configuración de Supabase Auth (con validación de contraseña alineada en cliente) y enviando headers de seguridad desde Next.js.

---

## Por qué existe esta spec

Estado real inspeccionado (2026-11-30, vía MCP Supabase):

- `public.scores` (tabla): RLS **activo**. Políticas: `scores_select_public` (SELECT, `true`, anon|authenticated) y `scores_insert_anon_or_self` (INSERT, `user_id IS NULL OR user_id = auth.uid()`).
- `public.scores_best` y `public.game_stats` son **vistas** con `security_invoker=true`: Postgres no permite RLS en vistas; heredan la RLS de `scores`. El ítem "RLS en las 3 tablas" del checklist ya se cumple en la práctica.
- Grants: `anon` y `authenticated` tienen `SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER` sobre `scores`, `scores_best` y `game_stats` (defaults de Supabase). RLS no cubre `TRUNCATE` ni protege si alguien desactiva RLS por error.
- `public.rls_auto_enable()`: función `plpgsql` `SECURITY DEFINER` (`returns event_trigger`) usada por el event trigger `ensure_rls` (`ddl_command_end`). `anon` y `authenticated` tienen `EXECUTE` → advisors `0028`/`0029`.
- Advisor `auth_leaked_password_protection`: desactivado. **El proyecto está en plan Free**, donde esta función no está disponible.
- Supabase Auth → _Password requirements_ ya está en **"Lowercase, uppercase letters, digits and symbols (recommended)"** (dato del usuario).
- App: `lib/scores.ts` solo hace `insert` en `scores` y `select` en `scores_best`/`game_stats`. `lib/auth.ts` solo valida `PASSWORD_MIN = 8` en cliente (`validatePassword`), usado en `components/auth-form.tsx` (tab CREAR CUENTA) y `components/new-password-form.tsx`. El mensaje `weak_password` dice "Prueba con otra más larga", que no explica los requisitos de caracteres → hoy el usuario pasa la validación de cliente y recibe un error genérico de Supabase.
- `next.config.ts` no define `headers` ni `poweredByHeader`.

Antes de tocar `next.config.ts`: leer `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/headers.md` y `poweredByHeader.md` (AGENTS.md).

---

## Scope

**In:**

- **Migración `revoke_excess_grants`** (vía MCP `apply_migration`):
  - `scores`: revocar `UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER` a `anon`, `authenticated`. Quedan `SELECT, INSERT`.
  - `scores_best`, `game_stats`: revocar `INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER` a `anon`, `authenticated`. Queda `SELECT`.
  - No se tocan las políticas RLS existentes ni `service_role`.
- **Migración `revoke_rls_auto_enable_execute`**: `REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM public, anon, authenticated;`. La función y el event trigger `ensure_rls` se mantienen.
- **Configuración manual de Supabase Auth** (dashboard, documentada en "Configuración manual"):
  - Minimum password length = **8**.
  - Password requirements = **lowercase, uppercase, digits and symbols** (ya configurado; solo verificar).
  - Rate limit de sign-ups y sign-ins = **10 por 5 minutos por IP**.
  - Leaked password protection: **bloqueado por plan Free**; se documenta y se acepta el warning.
- **Validación de contraseña en cliente alineada con Supabase** (`lib/auth.ts`):
  - `validatePassword(p)` exige: ≥ 8 caracteres, ≥ 1 minúscula `[a-z]`, ≥ 1 mayúscula `[A-Z]`, ≥ 1 dígito `[0-9]`, ≥ 1 símbolo del set de Supabase ``!@#$%^&*()_+-=[]{};'\:"|<>?,./`~``.
  - Nueva función `passwordChecks(p): { id: PasswordRule; label: string; ok: boolean }[]` (reglas `length | lower | upper | digit | symbol`) como única fuente de verdad; `validatePassword` la usa y devuelve un mensaje que lista lo que falta (p. ej. "Falta: una mayúscula, un símbolo.").
  - **Checklist en vivo** bajo el campo contraseña en el tab CREAR CUENTA (`auth-form.tsx`) y en `/auth/nueva-clave` (`new-password-form.tsx`): 5 ítems con estado ✓/✗ que se actualiza al escribir, estética `.auth-card` (usar `/frontend-design`). Componente compartido `components/password-rules.tsx`.
  - El tab INICIAR SESIÓN **no** valida complejidad (cuentas existentes con contraseñas antiguas deben poder entrar).
  - `MESSAGES.weak_password` → "La contraseña no cumple los requisitos: mínimo 8 caracteres con minúscula, mayúscula, número y símbolo."
- **Headers de seguridad** en `next.config.ts` (todas las rutas `/(.*)`):
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains` (sin `preload`)
  - `poweredByHeader: false`
- Marcar los ítems en `references/security/security-checklist.md` (con nota en el de leaked password).
- Actualizar `CLAUDE.md`: línea breve en Stack/gotchas sobre headers de seguridad y grants mínimos.
- Protección de rutas con Proxy Next.js: información sobre proxy aqui:
  https://nextjs.org/docs/app/getting-started/proxy

  Ejemplo: proxy.ts
  ```ts
  import { NextResponse } from 'next/server'
  import type { NextRequest } from 'next/server'

  // This function can be marked `async` if using `await` inside
  export function proxy(request: NextRequest) {
    return NextResponse.redirect(new URL('/home', request.url))
  }

  // Alternatively, you can use a default export:
  // export default function proxy(request: NextRequest) { ... }

  export const config = {
    matcher: '/about/:path*',
  }
  ```

**Out of scope (para futuras specs):**

- Content-Security-Policy (riesgo con scripts inline de Next, Supabase, OAuth, Resend).
- HSTS `preload` / envío a hstspreload.org.
- Upgrade a plan Pro para leaked password protection.
- Medidor de fuerza (zxcvbn o similar) más allá de las 5 reglas.
- Forzar cambio de contraseña a cuentas existentes que no cumplan las reglas nuevas.
- Validación anti-trampa de puntajes (check constraints, firma, RPC server-side).
- Mover `rls_auto_enable` a schema privado o eliminarla.
- CAPTCHA en registro/login.
- Script de Management API para la config de Auth.
- Tests automatizados.

---

## Data model

Sin tablas nuevas. En cliente (`lib/auth.ts`):

```ts
export type PasswordRule = "length" | "lower" | "upper" | "digit" | "symbol";
export const PASSWORD_SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";
export function passwordChecks(
  p: string,
): { id: PasswordRule; label: string; ok: boolean }[];
// labels: "8+ caracteres", "una minúscula", "una mayúscula", "un número", "un símbolo"
```

Cambios de privilegios en BD:

| Objeto                     | Rol                         | Antes     | Después          |
| -------------------------- | --------------------------- | --------- | ---------------- |
| `public.scores`            | anon, authenticated         | ALL       | `SELECT, INSERT` |
| `public.scores_best`       | anon, authenticated         | ALL       | `SELECT`         |
| `public.game_stats`        | anon, authenticated         | ALL       | `SELECT`         |
| `public.rls_auto_enable()` | public, anon, authenticated | `EXECUTE` | —                |

---

## Implementation plan

1. **Verificación previa.** Con MCP: `list_tables`, consulta de grants (`information_schema.role_table_grants`) y `get_advisors(security)`; confirmar que el estado coincide con "Por qué existe esta spec".
2. **Migración `revoke_excess_grants`.**
   ```sql
   revoke update, delete, truncate, references, trigger on public.scores from anon, authenticated;
   revoke insert, update, delete, truncate, references, trigger on public.scores_best from anon, authenticated;
   revoke insert, update, delete, truncate, references, trigger on public.game_stats from anon, authenticated;
   ```
   Verificar grants resultantes. Smoke test en la app: jugar una partida como invitado y logueado → se guarda el puntaje; `/salon` y detalle de juego muestran leaderboard y stats.
3. **Migración `revoke_rls_auto_enable_execute`.**
   ```sql
   revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
   ```
   Verificar `has_function_privilege('anon', 'public.rls_auto_enable()', 'execute') = false` (ídem `authenticated`). Comprobar que `ensure_rls` sigue activo: crear tabla temporal `public._rls_probe`, confirmar `relrowsecurity = true`, `drop table`.
4. **Headers en `next.config.ts`.** Leer los docs indicados; añadir constante `securityHeaders`, `async headers()` con `source: "/(.*)"` y `poweredByHeader: false`. Mantener intactas las opciones existentes (`experimental.agentFeedback`, `cacheComponents`, `partialPrefetching`, `turbopack`).
5. **Verificar headers.** `npm run build` + `npm run start`; `curl -I http://localhost:3000/` y `/juegos` muestran los 5 headers y no muestran `X-Powered-By`. Comprobar que login OAuth (redirect) y `/acerca` siguen funcionando.
6. **Validación de contraseña.** En `lib/auth.ts`: `PasswordRule`, `PASSWORD_SYMBOLS`, `passwordChecks`, nuevo `validatePassword`, nuevo texto de `weak_password`. Crear `components/password-rules.tsx` (`/frontend-design`) e integrarlo en el tab CREAR CUENTA de `auth-form.tsx` y en `new-password-form.tsx`. Verificar que el tab INICIAR SESIÓN no llama a `validatePassword`.
7. **Protección de rutas con Proxy Next.js**
8. **Configuración manual de Auth** (ver sección). El usuario la aplica; se verifica con `get_advisors(security)`.
9. **Cierre.** `npm run lint`, `npx tsc --noEmit`; marcar checklist en `references/security/security-checklist.md`; actualizar `CLAUDE.md`.

---

## Configuración manual (Supabase dashboard)

1. **Authentication → Sign In / Providers → Email** (o _Auth → Policies / Password security_ según versión del dashboard): _Minimum password length_ = `8`; _Password requirements_ = "Lowercase, uppercase letters, digits and symbols (recommended)" (ya activo; verificar).
2. **Authentication → Rate Limits**: _Rate limit for sign-ups and sign-ins_ = `10` por 5 minutos (por IP). Guardar.
3. **Leaked password protection**: no disponible en plan Free. No hacer nada; anotar en el checklist "bloqueado por plan Free".

---

## Acceptance criteria

- [ ] `role_table_grants` para `anon`/`authenticated`: `scores` = exactamente `SELECT, INSERT`; `scores_best` y `game_stats` = exactamente `SELECT`.
- [ ] Las políticas RLS de `scores` no cambiaron y `relrowsecurity = true`.
- [ ] `has_function_privilege` de `anon` y `authenticated` sobre `public.rls_auto_enable()` = `false`.
- [ ] Una tabla nueva creada en `public` recibe RLS automáticamente (prueba con `_rls_probe`, luego eliminada).
- [ ] `get_advisors(security)` ya no reporta `anon_security_definer_function_executable` ni `authenticated_security_definer_function_executable`.
- [ ] Guardar puntaje como invitado y como usuario logueado funciona; `/salon` y `/juegos/[id]` cargan leaderboard y stats sin errores.
- [ ] Un `update`/`delete` sobre `scores` con la publishable key falla con error de permisos (42501).
- [ ] `curl -I` a `/` en `npm run start` devuelve `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security` con los valores de la spec y no devuelve `X-Powered-By`.
- [ ] Login con email y OAuth siguen funcionando tras los headers.
- [ ] Dashboard: min password length = 8; password requirements = lower+upper+digits+symbols; rate limit sign-ups/sign-ins = 10 / 5 min.
- [ ] Registro con contraseña de 7 caracteres es rechazado por Supabase aunque se salte la validación de cliente.
- [ ] `validatePassword` devuelve `null` para `Arcade#2026` y error para `arcade#2026` (sin mayúscula), `ARCADE#2026` (sin minúscula), `Arcade#Vault` (sin dígito), `Arcade2026` (sin símbolo), `Ar#1` (corta).
- [ ] En CREAR CUENTA y `/auth/nueva-clave` se ve el checklist de 5 reglas y cada ítem pasa a ✓ al cumplirse mientras se escribe.
- [ ] Enviar el formulario con una regla incumplida no llama a Supabase y muestra qué falta.
- [ ] Si Supabase devuelve `weak_password`, la tarjeta muestra el mensaje nuevo con los requisitos.
- [ ] El tab INICIAR SESIÓN acepta enviar cualquier contraseña no vacía (sin validación de complejidad).
- [ ] `npm run lint` y `npx tsc --noEmit` sin errores.
- [ ] `references/security/security-checklist.md` con ítems marcados y nota de leaked password; `CLAUDE.md` actualizado.

---

## Decisions taken and discarded

- **No activar RLS en `scores_best`/`game_stats`**: son vistas `security_invoker`; Postgres no soporta RLS en vistas y ya heredan la de `scores`. Se corrige el checklist en lugar de "forzar" algo imposible.
- **Revocar grants sobrantes** (vs. solo verificar RLS): defensa en profundidad; RLS no cubre `TRUNCATE` y la app solo necesita `SELECT`/`INSERT`.
- **`REVOKE EXECUTE` en `rls_auto_enable`** (vs. mover a schema privado o eliminar): cambio mínimo; los event triggers no dependen del grant `EXECUTE` del rol que hace la DDL, así que el auto-enable sigue funcionando. Descartado eliminar (se pierde la red de seguridad para tablas nuevas).
- **Config de Auth manual** (vs. script Management API): evita gestionar un PAT; son 2 ajustes puntuales.
- **Requisitos lower+upper+digits+symbols** (configuración ya activa en Supabase): el cliente replica exactamente las reglas del servidor para no enviar contraseñas que Supabase rechazará. Descartado "solo mínimo 8" (la config del servidor ya es más estricta y el cliente quedaba desalineado).
- **Checklist en vivo** (vs. solo error al enviar): el usuario ve qué falta antes de enviar; menos intentos fallidos contra el rate limit de 10/5 min.
- **Sin validación de complejidad en login**: Supabase no la exige al iniciar sesión; validarla bloquearía cuentas antiguas.
- **Rate limit 10 / 5 min**: frena bots, tolera errores humanos. Descartado 5 (riesgo con NAT compartida).
- **Headers básicos + Permissions-Policy + HSTS, sin CSP**: CSP mal configurada rompe Next/Supabase/OAuth; se difiere.
- **HSTS sin `preload`**: el preload es difícil de revertir.
- **Leaked password protection**: aceptado como warning por plan Free.

---

## Identified risks

- **Revocar grants rompe una ruta no inventariada** que haga `update`/`delete`/`upsert` en `scores`. Mitigación: hoy `lib/scores.ts` solo inserta; grep de `from("scores")` en el paso 2 y smoke test.
- **`insert(...).select()`** necesitaría `SELECT` (se mantiene) — sin impacto.
- **HSTS en localhost**: navegadores ignoran HSTS en HTTP; sin efecto en dev. En prod obliga HTTPS en subdominios durante 2 años.
- **`X-Frame-Options: DENY`** impide embeber la plataforma en iframes (incluidas previews externas). Aceptado.
- **Rate limit 10/5 min** puede bloquear temporalmente a varios usuarios tras una misma IP (aulas, NAT). Se ajusta en el dashboard si pasa.
- **Warning de leaked password persiste** en advisors mientras el plan sea Free.
- **Set de símbolos desalineado**: si Supabase acepta/rechaza un símbolo distinto al de `PASSWORD_SYMBOLS` (p. ej. espacio o unicode), el cliente puede bloquear o dejar pasar de más. Mitigación: el mensaje `weak_password` del servidor sigue siendo la red de seguridad; verificar con una contraseña que solo use un símbolo poco común (`~`).
- **Cuentas existentes con contraseñas débiles** siguen funcionando; solo se exigen las reglas al registrarse o cambiar contraseña.
