# security-guardian — memoria

## Línea base

- SPEC 13 (Auth Supabase, 2026-11-29) + SPEC 14 (hardening, 2026-11-30, Implementado).
- Riesgos aceptados por el usuario: leaked password protection (plan Free), username duplicado en `user_metadata`, `player_name` falsificable / sin anti-trampa, sin CSP, XFO DENY, HSTS sin preload, rate limit in-memory de `/acerca`.
- BD = solo lectura para el agente; cambios vía `/spec` → `/spec-impl`.

## Auditorías

<!-- <YYYY-MM-DD> · <all|db|app> · <audit|fix> · <estado> · críticas N / altas N / medias N / bajas N · fixes N · última migración -->

- 2026-12-22 · all · audit · ⚠️ · críticas 0 / altas 1 / medias 1 / bajas 2 · fixes 0 · última migración `20261201005056 rls_probe_check`
  - Abiertos: A3 `safeNext` bypass con `\t\n\r` (alta), D3 `pg_default_acl` ALL a anon/auth en `public` (media, opcional), `submitScore` muestra `error.message` crudo (baja), `/supabase-test` pública (baja).
- 2026-12-25 · all · audit · ❌ · críticas 0 / altas 1 / medias 2 / bajas 2 · fixes 0 · última migración `20261226004658 game_score_limits_deny_policy` (post SPEC 15)
  - Cerrados SPEC 15: username único (`profiles`), suplantación logueados, topes puntaje, reauth password (código), enumeración registro.
  - Abiertos: A3 regresión `safeNext` devuelve pathname normalizado (`/.//evil.com` → `//evil.com`) (alta); homoglifos Unicode en `player_name` invitado evaden `reserved_name` (media); D3 default ACL (media); `error.message` crudo fallback (baja); `/supabase-test` (baja).
  - Línea base nueva: `profiles` (auth SELECT propia fila), schema `private` (DEFINER fns + `game_score_limits`), triggers `on_auth_user_created`, `scores_before_insert`.
