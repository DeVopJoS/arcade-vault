## Checklist de seguridad básico

> Estado tras SPEC 14 (`specs/14-hardening-seguridad.md`, 2026-11-30).

- [x] RLS: activo en `scores`. `scores_best` y `game_stats` son vistas `security_invoker` (heredan la RLS de `scores`; Postgres no admite RLS en vistas). Grants mínimos: `scores` = SELECT+INSERT, vistas = SELECT.
- [x] `rls_auto_enable()`: `REVOKE EXECUTE` a public/anon/authenticated (advisors 0028/0029 resueltos; el trigger `ensure_rls` sigue activo).
- [x] Minimum password length — mínimo 8 caracteres + requisitos lower/upper/digits/symbols (servidor y cliente `lib/auth.ts`).
- [ ] Leaked password protection — **bloqueado por plan Free**; warning aceptado.
- [x] Max signup rate — 10 sign-ups/sign-ins por 5 min por IP (dashboard).
- [x] Headers de seguridad en Next.js (`next.config.ts`: nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, HSTS; `poweredByHeader: false`).

### SPEC 15 — Hardening de autenticación (2026-12-25)

- [x] Open redirect: `safeNext` rechaza caracteres de control y `\`, valida el origen con `new URL` y rechaza rutas resueltas que empiecen por `//` (`/\t/evil.com`, `/.//evil.com`, `/%2e//evil.com` → `/`). Bypass por segmentos `.`/`..` detectado por security-guardian y corregido el 2026-12-25.
- [x] Username único y validado en BD: `public.profiles` (unique + CHECK `^[A-Z0-9_]{3,10}$`), creado por trigger `on_auth_user_created`; cliente solo `SELECT` de su fila. `user_metadata.username` es solo copia.
- [x] RPCs de username: lógica `SECURITY DEFINER` en schema `private` (no expuesto) + wrappers `SECURITY INVOKER` en `public` (advisors 0028/0029 limpios).
- [x] Leaderboard sin suplantación: trigger `scores_before_insert` fija `player_name` = username para logueados y rechaza nombres registrados a invitados (`reserved_name`). Residual 2026-12-25: invitados aceptan Unicode → homoglifos (`JOSUΕ`) pasan `reserved_name`; propuesto CHECK `^[A-Z0-9_ ]{1,10}$` para invitados.
- [x] Topes de puntaje por juego: `private.game_score_limits` (+ policy deny); `unknown_game` / `score_out_of_range`.
- [x] Secure password change (dashboard) + flujo `reauthenticate()` + `nonce` en `/auth/nueva-clave`.
- [x] Sin enumeración de correos en el registro (`user_already_exists`/`email_exists` → "REVISA TU CORREO"); _Confirm email_ activo.

Ej:

```ts
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

// En la config de Next.js:
headers: async () => [{ source: "/(.*)", headers: securityHeaders }];
```

## Por el lado de Supabase:

[
{
"name": "anon_security_definer_function_executable",
"title": "Public Can Execute SECURITY DEFINER Function",
"level": "WARN",
"facing": "EXTERNAL",
"categories": [
"SECURITY"
],
"description": "Detects `SECURITY DEFINER` functions that are callable without signing in. Revoke `EXECUTE`, switch the function to `SECURITY INVOKER`, or move it out of your exposed API schema if it is not meant to be public.",
"detail": "Function `public.rls_auto_enable()` can be executed by the `anon` role as a `SECURITY DEFINER` function via `/rest/v1/rpc/rls_auto_enable`. Revoke `EXECUTE` or switch it to `SECURITY INVOKER` if that is not intentional.",
"remediation": "https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable",
"metadata": {
"schema": "public",
"name": "rls_auto_enable",
"language": "plpgsql",
"arguments": "",
"security_definer": true
},
"cache_key": "anon_security_definer_function_executable_public_rls_auto_enable_",
"observed_at": "2026-12-01T00:24:01.819Z"
},
{
"name": "authenticated_security_definer_function_executable",
"title": "Signed-In Users Can Execute SECURITY DEFINER Function",
"level": "WARN",
"facing": "EXTERNAL",
"categories": [
"SECURITY"
],
"description": "Detects `SECURITY DEFINER` functions that are callable by signed-in users. Revoke `EXECUTE`, switch the function to `SECURITY INVOKER`, or move it out of your exposed API schema if signed-in users should not call it.",
"detail": "Function `public.rls_auto_enable()` can be executed by the `authenticated` role as a `SECURITY DEFINER` function via `/rest/v1/rpc/rls_auto_enable`. Revoke `EXECUTE` or switch it to `SECURITY INVOKER` if that is not intentional.",
"remediation": "https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable",
"metadata": {
"schema": "public",
"name": "rls_auto_enable",
"language": "plpgsql",
"arguments": "",
"security_definer": true
},
"cache_key": "authenticated_security_definer_function_executable_public_rls_auto_enable_",
"observed_at": "2026-12-01T00:24:01.819Z"
},
{
"name": "auth_leaked_password_protection",
"title": "Leaked Password Protection Disabled",
"level": "WARN",
"facing": "EXTERNAL",
"categories": [
"SECURITY"
],
"description": "Leaked password protection is currently disabled.",
"detail": "Supabase Auth prevents the use of compromised passwords by checking against HaveIBeenPwned.org. Enable this feature to enhance security.",
"remediation": "https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection",
"metadata": {
"entity": "Auth",
"type": "auth"
},
"cache_key": "auth_leaked_password_protection"
}
]
