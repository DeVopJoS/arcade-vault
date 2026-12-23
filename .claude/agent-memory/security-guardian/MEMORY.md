# security-guardian — memoria

## Línea base

- SPEC 13 (Auth Supabase, 2026-11-29) + SPEC 14 (hardening, 2026-11-30, Implementado).
- Riesgos aceptados por el usuario: leaked password protection (plan Free), username duplicado en `user_metadata`, `player_name` falsificable / sin anti-trampa, sin CSP, XFO DENY, HSTS sin preload, rate limit in-memory de `/acerca`.
- BD = solo lectura para el agente; cambios vía `/spec` → `/spec-impl`.

## Auditorías

<!-- <YYYY-MM-DD> · <all|db|app> · <audit|fix> · <estado> · críticas N / altas N / medias N / bajas N · fixes N · última migración -->

- 2026-12-22 · all · audit · ⚠️ · críticas 0 / altas 1 / medias 1 / bajas 2 · fixes 0 · última migración `20261201005056 rls_probe_check`
  - Abiertos: A3 `safeNext` bypass con `\t\n\r` (alta), D3 `pg_default_acl` ALL a anon/auth en `public` (media, opcional), `submitScore` muestra `error.message` crudo (baja), `/supabase-test` pública (baja).
