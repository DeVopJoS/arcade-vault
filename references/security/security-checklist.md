## Checklist de seguridad básico

> Estado tras SPEC 14 (`specs/14-hardening-seguridad.md`, 2026-11-30).

- [x] RLS: activo en `scores`. `scores_best` y `game_stats` son vistas `security_invoker` (heredan la RLS de `scores`; Postgres no admite RLS en vistas). Grants mínimos: `scores` = SELECT+INSERT, vistas = SELECT.
- [x] `rls_auto_enable()`: `REVOKE EXECUTE` a public/anon/authenticated (advisors 0028/0029 resueltos; el trigger `ensure_rls` sigue activo).
- [x] Minimum password length — mínimo 8 caracteres + requisitos lower/upper/digits/symbols (servidor y cliente `lib/auth.ts`).
- [ ] Leaked password protection — **bloqueado por plan Free**; warning aceptado.
- [x] Max signup rate — 10 sign-ups/sign-ins por 5 min por IP (dashboard).
- [x] Headers de seguridad en Next.js (`next.config.ts`: nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, HSTS; `poweredByHeader: false`).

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
