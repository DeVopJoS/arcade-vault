# SPEC 13 — Autenticación real con Supabase Auth (login, registro, OAuth y recuperación)

> **Status:** Aprobado
> **Depends on:** SPEC 01 (`/auth`, `auth-form.tsx`, `Nav`, `GamePlayer`), SPEC 04 (clientes Supabase browser/server), SPEC 06 (tabla `scores`, `lib/scores.ts`)
> **Date:** 2026-11-29
> **Objective:** Reemplazar la sesión falsa de `localStorage` por Supabase Auth (email + contraseña, Google y GitHub) con registro, confirmación de correo, recuperación de contraseña y username en `user_metadata`, vinculando los puntajes de usuarios logueados mediante `scores.user_id`.

---

## Por qué existe esta spec

Hoy `/auth` es un mock: `components/auth-form.tsx` llama a `login({ name })` de `components/session-provider.tsx`, que solo guarda `av_user` en `localStorage`. La contraseña y el correo se ignoran; los botones GOOGLE/GITHUB no hacen nada. Cualquiera puede "ser" cualquier nombre y publicar puntajes con él en el Salón de la Fama.

Estado real inspeccionado:

- `SessionProvider` expone `user: { name } | null`, `login`, `signOut`, `saveScore` (este último escribe `av_scores` local).
- Consumidores de `useSession()`: `auth-form.tsx` (`login`, `signOut`), `nav.tsx` (`user`, `signOut`; un click en el botón del usuario cierra sesión directamente), `game-player.tsx` (`user`, `saveScore`; nombre editable en el modal FIN DEL JUEGO, default `user?.name ?? "INVITADO"`).
- `lib/supabase/server.ts` ya existe con `createServerClient` + cookies; su comentario anticipa el refresco de sesión "con Auth (spec futura)". No existe `proxy.ts`.
- Supabase: única tabla `public.scores (id, game_id, player_name, score, created_at)` con RLS (`select`/`insert` para `anon`/`authenticated`). Vistas `scores_best`, `game_stats`.
- Paquetes: `@supabase/ssr ^0.12.7`, `@supabase/supabase-js ^2.119.2`.

Antes de escribir código Next: leer `node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md`, `node_modules/next/dist/docs/01-app/02-guides/authentication.md` y `authentication-with-cache-components.md` (AGENTS.md; `cacheComponents` está activo). Para el diseño visual de las pantallas nuevas usar `/frontend-design` manteniendo la estética de `.auth-card`.

---

## Scope

**In:**

- **Login** con email + contraseña (`signInWithPassword`). El campo "Usuario" del tab INICIAR SESIÓN pasa a "Correo electrónico".
- **Registro** (tab CREAR CUENTA): usuario + correo + contraseña (`signUp` con `options.data.username` y `emailRedirectTo`). Confirmación de correo obligatoria: tras enviar, la tarjeta muestra el estado "REVISA TU CORREO" con el email usado.
- **OAuth Google y GitHub** (`signInWithOAuth`, `redirectTo` → `/auth/callback`). Si el provider no está configurado o falla, error amigable en la tarjeta.
- **Ruta `/auth/callback`** (route handler): procesa `code` (OAuth y enlaces de email PKCE) y `token_hash` + `type` (por si se cambian las plantillas de email); acepta `next` (solo rutas internas que empiezan por `/`). Error → redirige a `/auth?error=<código>` y la tarjeta muestra el mensaje.
- **Elegir nombre** `/auth/nombre`: si el usuario logueado no tiene `user_metadata.username` (caso OAuth), se le redirige aquí tras el callback; formulario de un campo → `updateUser({ data: { username } })` → `/`.
- **Recuperar contraseña**: link "¿OLVIDASTE TU CONTRASEÑA?" en el tab INICIAR SESIÓN → `/auth/recuperar` (pide correo, `resetPasswordForEmail` con `redirectTo` `/auth/callback?next=/auth/nueva-clave`, siempre muestra "si el correo existe, te enviamos un enlace") → `/auth/nueva-clave` (nueva contraseña + confirmación, `updateUser({ password })` → `/`).
- **Validación** compartida en `lib/auth.ts`: username `^[A-Z0-9_]{3,10}$` (se normaliza a mayúsculas al escribir), contraseña mínimo 8 caracteres, email con `type="email"`. Mapeo de errores de Supabase a mensajes en español.
- **`SessionProvider`** reescrito sobre Supabase: estado inicial con `getUser()` + suscripción `onAuthStateChange`. Se elimina `login`; `signOut` llama a `supabase.auth.signOut()`. Al montar borra la clave legacy `av_user`. `saveScore`/`av_scores` se mantiene sin cambios.
- **`proxy.ts`** en la raíz: refresca la sesión (cookies) en cada request según el patrón de `@supabase/ssr`, excluyendo estáticos/imágenes. No protege rutas.
- **`/auth` con sesión activa** → redirige a `/` (en cliente, desde `AuthForm`, cuando `useSession().user` existe).
- **`Nav`**: el botón del usuario abre un menú desplegable con el username (o el correo si aún no tiene nombre) y CERRAR SESIÓN. Cierra al hacer click fuera o con Escape. En móvil, el ítem "Cuenta" del menú lleva al mismo comportamiento.
- **`JUGAR COMO INVITADO`** se mantiene: cierra la sesión si había y va a `/`.
- **Puntajes vinculados**: migración `scores.user_id` (nullable). Logueado con username: el modal FIN DEL JUEGO muestra el username **no editable** e inserta con `user_id`. Logueado sin username: el modal muestra un aviso con link a `/auth/nombre` y no permite guardar. Invitado: como hoy (nombre libre, `user_id` null).
- **Checklist manual** de configuración del dashboard de Supabase y de las apps OAuth (ver "Configuración manual").
- Actualizar `CLAUDE.md` (sección `session-provider.tsx`: ya no es fake; rutas `/auth/*`; `proxy.ts`).

**Out of scope (para futuras specs):**

- Login con username (requiere RPC `security definer` username→email).
- Tabla `profiles` y unicidad garantizada de username (en esta spec `user_metadata` no garantiza unicidad; ver Riesgos).
- Página de perfil / editar username / cambiar correo / borrar cuenta.
- Proteger rutas (todo sigue público; invitado juega y guarda como hoy).
- Rate limit propio de login/registro (se confía en los límites de Supabase Auth).
- Otros providers (Discord, Apple…), magic link, MFA.
- Migrar `av_scores` locales o puntajes históricos a `user_id`.
- "Tu mejor marca" en el Salón usando `user_id`.
- Plantillas de email personalizadas con estética Arcade Vault (solo se documenta el cambio opcional a `token_hash`).
- Tests automatizados.

---

## Data model

### Supabase — migración `scores_user_id`

```sql
alter table public.scores
  add column user_id uuid null references auth.users (id) on delete set null;

create index scores_user_id_idx on public.scores (user_id);

-- Reemplaza la policy de insert existente (inspeccionar su nombre real antes con pg_policies)
drop policy if exists "<policy insert actual>" on public.scores;

create policy "scores_insert_anon_or_self" on public.scores
  for insert to anon, authenticated
  with check (user_id is null or user_id = (select auth.uid()));
```

- `select` sin cambios. Vistas `scores_best` / `game_stats` sin cambios (no exponen `user_id`).
- Correr `get_advisors` (security) tras aplicar.

### Auth — `user_metadata`

```ts
// auth.users.raw_user_meta_data
{ username?: string } // ^[A-Z0-9_]{3,10}$, mayúsculas
```

### `components/session-provider.tsx`

```ts
export interface User {
  id: string;
  email: string | null;
  name: string | null; // user_metadata.username; null si aún no lo eligió (OAuth)
}

interface SessionContextValue {
  user: User | null;
  loading: boolean; // true hasta la primera resolución de getUser()
  signOut: () => Promise<void>;
  saveScore: (entry: Omit<SavedScore, "at">) => void; // sin cambios
}
```

### `lib/auth.ts`

```ts
export const USERNAME_RE = /^[A-Z0-9_]{3,10}$/;
export const PASSWORD_MIN = 8;
export function normalizeUsername(raw: string): string; // trim + upper + slice(0,10)
export function validateUsername(u: string): string | null; // mensaje o null
export function validatePassword(p: string): string | null;
export function authErrorMessage(err: {
  code?: string;
  message: string;
}): string; // ES
export function safeNext(next: string | null): string; // solo "/..." sin "//", default "/"
```

### `lib/scores.ts`

`submitScore(input: { gameId; name; score; userId?: string })` → inserta `user_id: input.userId ?? null`.

### Archivos

| Archivo                                                              | Cambio                                                                                        |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `proxy.ts`                                                           | Nuevo: refresco de sesión                                                                     |
| `lib/supabase/proxy.ts`                                              | Nuevo: `updateSession(request)` con `createServerClient`                                      |
| `lib/auth.ts`                                                        | Nuevo: validación + mensajes                                                                  |
| `app/auth/callback/route.ts`                                         | Nuevo: `exchangeCodeForSession` / `verifyOtp`, redirección a `/auth/nombre` si falta username |
| `app/auth/nombre/page.tsx` + `components/username-form.tsx`          | Nuevo                                                                                         |
| `app/auth/recuperar/page.tsx` + `components/recover-form.tsx`        | Nuevo                                                                                         |
| `app/auth/nueva-clave/page.tsx` + `components/new-password-form.tsx` | Nuevo                                                                                         |
| `components/auth-form.tsx`                                           | Reescrito sobre Supabase                                                                      |
| `components/session-provider.tsx`                                    | Reescrito sobre Supabase                                                                      |
| `components/nav.tsx`                                                 | Menú de cuenta                                                                                |
| `components/game-player.tsx`                                         | Nombre fijo / aviso sin nombre / `userId`                                                     |
| `lib/scores.ts`                                                      | `userId` opcional                                                                             |
| `app/globals.css`                                                    | Estilos menú cuenta, estados de la tarjeta (error, "revisa tu correo")                        |
| `CLAUDE.md`                                                          | Actualizar descripción de sesión y rutas                                                      |

---

## Configuración manual (la hace el usuario, no el código)

1. Supabase → Authentication → URL Configuration: `Site URL` = URL de producción; `Redirect URLs` incluye `http://localhost:3000/auth/callback` y `<prod>/auth/callback`.
2. Authentication → Providers → Email: "Confirm email" activado (default).
3. GitHub: crear OAuth App (callback `https://<project-ref>.supabase.co/auth/v1/callback`), pegar client id/secret en Providers → GitHub.
4. Google: crear OAuth client en Google Cloud (mismo callback de Supabase), pegar en Providers → Google.
5. (Opcional) Plantillas de email con `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=<signup|recovery>` para que los enlaces funcionen aunque se abran en otro navegador.

---

## Implementation plan

1. **Leer docs** Next (`16-proxy.md`, `authentication.md`, `authentication-with-cache-components.md`) y confirmar API de `@supabase/ssr` instalada.
2. **Migración** `scores_user_id` vía MCP Supabase (inspeccionar `pg_policies` de `scores` primero). Advisors. El sistema sigue funcionando: inserts sin `user_id` pasan.
3. **`lib/auth.ts`** + **`lib/supabase/proxy.ts`** + **`proxy.ts`**. Verificar con `npm run dev` que las páginas cargan igual y el matcher excluye estáticos.
4. **`SessionProvider`** sobre Supabase (`getUser` + `onAuthStateChange`, `loading`, borrar `av_user`, quitar `login`). Ajustar consumidores para que compilen: `auth-form.tsx` temporalmente sin `login`, `nav.tsx` usa `signOut` async.
5. **`app/auth/callback/route.ts`** (code + token_hash, `safeNext`, redirección a `/auth/nombre` si no hay username, errores → `/auth?error=`).
6. **`AuthForm`** reescrito: tabs login/registro con validación, estados `idle | enviando | error | revisa-correo`, OAuth Google/GitHub, link a recuperar, lectura de `?error=`, redirección a `/` si ya hay sesión, JUGAR COMO INVITADO.
7. **`/auth/nombre`** (`UsernameForm`): si no hay sesión → `/auth`; si ya tiene nombre → `/`.
8. **`/auth/recuperar`** y **`/auth/nueva-clave`** (este último exige sesión de recuperación; sin sesión → `/auth/recuperar` con mensaje "enlace inválido o expirado").
9. **`Nav`**: menú de cuenta (username/correo + CERRAR SESIÓN), click-fuera y Escape.
10. **`GamePlayer` + `lib/scores.ts`**: nombre fijo si `user.name`, aviso + link si logueado sin nombre, `userId` en `submitScore`.
11. **Estilos** en `app/globals.css` (diseño con `/frontend-design`).
12. **Verificación**: `npx tsc --noEmit`, `npm run lint`, `npm run build`; recorrido manual de los criterios de aceptación con dev server.
13. **Docs**: actualizar `CLAUDE.md`.

---

## Acceptance criteria

- [ ] Registro con usuario + correo + contraseña crea el usuario en Supabase con `user_metadata.username` en mayúsculas y la tarjeta muestra "REVISA TU CORREO".
- [ ] Registro con username inválido (`ab`, `con espacio`, >10 chars) o contraseña <8 muestra error en español sin llamar a Supabase.
- [ ] Login antes de confirmar el correo muestra un mensaje en español indicando que falta confirmar.
- [ ] El enlace de confirmación lleva a `/auth/callback`, deja la sesión iniciada y redirige a `/`.
- [ ] Login con credenciales correctas redirige a `/` y el `Nav` muestra el username; con credenciales incorrectas muestra "Correo o contraseña incorrectos" (o equivalente en español).
- [ ] Recargar la página mantiene la sesión (cookies refrescadas por `proxy.ts`).
- [ ] Con Google/GitHub configurados, el primer login OAuth termina en `/auth/nombre`; tras elegir nombre, el `Nav` lo muestra y logins posteriores van directo a `/`.
- [ ] Con un provider OAuth sin configurar, la tarjeta muestra un error amigable (no pantalla en blanco ni error crudo).
- [ ] `/auth/recuperar` siempre muestra el mismo mensaje exista o no el correo; el enlace recibido lleva a `/auth/nueva-clave`, donde cambiar la contraseña funciona y permite login con la nueva.
- [ ] `/auth/nueva-clave` sin sesión de recuperación redirige a `/auth/recuperar` con mensaje de enlace inválido/expirado.
- [ ] `/auth/callback?next=//evil.com` y `next=https://evil.com` redirigen a `/` (no open redirect).
- [ ] Visitar `/auth` con sesión activa redirige a `/`.
- [ ] El botón de usuario en `Nav` abre un menú con username (o correo) y CERRAR SESIÓN; cierra con click fuera y con Escape; CERRAR SESIÓN deja al usuario como invitado.
- [ ] JUGAR COMO INVITADO cierra la sesión si existía y lleva a `/`.
- [ ] Logueado con nombre: el modal FIN DEL JUEGO muestra el username no editable y la fila insertada en `scores` tiene `user_id` = id del usuario.
- [ ] Logueado sin nombre: el modal muestra aviso con link a `/auth/nombre` y no permite guardar.
- [ ] Invitado: el modal funciona como antes (nombre libre) y la fila tiene `user_id` null.
- [ ] Un insert con `user_id` de otro usuario es rechazado por RLS.
- [ ] La clave `av_user` desaparece de `localStorage` tras cargar la app; `av_scores` sigue funcionando.
- [ ] Desktop y móvil (`pointer: coarse`) muestran las pantallas `/auth/*` sin overflow horizontal.
- [ ] `npx tsc --noEmit`, `npm run lint` y `npm run build` pasan sin errores.
- [ ] Advisors de seguridad de Supabase sin nuevos avisos por la migración.

---

## Decisions taken and discarded

| Decisión                                                   | Alternativa descartada                         | Motivo                                                                                              |
| ---------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Email + contraseña + Google + GitHub en esta spec          | Solo email; OAuth en spec aparte               | Decisión del usuario; la tarjeta ya tiene los botones                                               |
| Username en `user_metadata`                                | Tabla `profiles` con unique                    | Decisión del usuario: más simple; unicidad queda como riesgo/spec futura                            |
| Login solo con email                                       | Username o email vía RPC                       | `user_metadata` no permite resolver username→email sin exponer correos                              |
| Confirmación de email obligatoria                          | Entrar directo                                 | Default seguro de Supabase                                                                          |
| `scores.user_id` nullable + nombre fijo si logueado        | Sin cambios en scores / solo logueados guardan | Vincula puntajes sin romper el modo invitado                                                        |
| Pantalla `/auth/nombre` para OAuth                         | Derivar nombre del provider                    | Garantiza formato válido y elección consciente                                                      |
| Ninguna ruta protegida                                     | Exigir login para jugar                        | Mantener fricción cero para invitados                                                               |
| Reemplazar `av_user` por Supabase y borrarlo               | Convivir con fallback                          | Una sola fuente de verdad de sesión                                                                 |
| Un solo route handler `/auth/callback` (code + token_hash) | `/auth/callback` + `/auth/confirm` separados   | Menos superficie; funciona con plantillas default y personalizadas                                  |
| Redirección de `/auth` con sesión en cliente               | Chequeo en servidor                            | Evita lidiar con `cookies()` + `cacheComponents` en la página; aceptable para una pantalla de login |
| Configuración OAuth/dashboard como checklist manual        | Automatizarla                                  | Requiere credenciales externas que solo tiene el usuario                                            |

---

## Identified risks

- **Username duplicado:** `user_metadata` no garantiza unicidad; dos cuentas pueden llamarse igual y el Salón (`scores_best`, agrupa por `player_name`) mezclaría sus marcas. Mitigación futura: tabla `profiles` con unique o agrupar por `user_id`.
- **Nombre falsificable en inserts:** la policy valida `user_id` pero no que `player_name` coincida con el username; un cliente modificado puede insertar con `user_id` propio y otro nombre (o como anon con cualquier nombre, igual que hoy). Anti-trampa queda fuera de scope.
- **Enlaces PKCE en otro navegador:** con plantillas default, abrir el enlace de confirmación/recuperación en un navegador distinto falla (falta el code verifier). Mitigación: paso opcional 5 de la configuración manual (`token_hash`) — el callback ya lo soporta.
- **Límite de emails de Supabase:** el SMTP integrado tiene un rate limit bajo por hora; en pruebas intensivas los registros pueden fallar con "email rate limit exceeded" (se muestra mensaje en español). SMTP propio queda fuera de scope.
- **`cacheComponents` + cookies:** leer cookies en server components exige Suspense/rutas dinámicas; por eso la lógica de sesión de UI vive en cliente y solo `proxy.ts` y el route handler tocan cookies en servidor.
- **Providers OAuth no configurados:** si el usuario no completa la configuración manual, los botones fallan; se mitiga con el error amigable.
