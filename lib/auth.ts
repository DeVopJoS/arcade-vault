// Validación y mensajes compartidos de autenticación (SPEC 13).

export const USERNAME_RE = /^[A-Z0-9_]{3,10}$/;
export const PASSWORD_MIN = 8;

/** trim + mayúsculas + máximo 10 caracteres. */
export function normalizeUsername(raw: string): string {
  return raw.trim().toUpperCase().slice(0, 10);
}

export function validateUsername(u: string): string | null {
  if (!u) return "Elige un nombre de usuario.";
  if (u.length < 3) return "El usuario debe tener al menos 3 caracteres.";
  if (u.length > 10) return "El usuario puede tener como máximo 10 caracteres.";
  if (!USERNAME_RE.test(u)) {
    return "Usa solo letras A–Z, números y guion bajo (sin espacios).";
  }
  return null;
}

// SPEC 14: mismas reglas que Supabase Auth → "Lowercase, uppercase letters,
// digits and symbols". Set de símbolos idéntico al de Supabase.
export type PasswordRule = "length" | "lower" | "upper" | "digit" | "symbol";
export const PASSWORD_SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";

export type PasswordCheck = { id: PasswordRule; label: string; ok: boolean };

/** Estado de cada regla de contraseña (fuente única para UI y validación). */
export function passwordChecks(p: string): PasswordCheck[] {
  return [
    { id: "length", label: "8+ caracteres", ok: p.length >= PASSWORD_MIN },
    { id: "lower", label: "una minúscula", ok: /[a-z]/.test(p) },
    { id: "upper", label: "una mayúscula", ok: /[A-Z]/.test(p) },
    { id: "digit", label: "un número", ok: /[0-9]/.test(p) },
    {
      id: "symbol",
      label: "un símbolo",
      ok: [...p].some((c) => PASSWORD_SYMBOLS.includes(c)),
    },
  ];
}

export function validatePassword(p: string): string | null {
  const missing = passwordChecks(p).filter((c) => !c.ok);
  if (missing.length === 0) return null;
  return `Falta: ${missing.map((c) => c.label).join(", ")}.`;
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: "Correo o contraseña incorrectos.",
  email_not_confirmed:
    "Aún no confirmaste tu correo. Revisa tu bandeja de entrada.",
  user_already_exists: "Ya existe una cuenta con ese correo.",
  email_exists: "Ya existe una cuenta con ese correo.",
  weak_password:
    "La contraseña no cumple los requisitos: mínimo 8 caracteres con minúscula, mayúscula, número y símbolo.",
  same_password: "La nueva contraseña debe ser distinta de la anterior.",
  over_email_send_rate_limit:
    "Se enviaron demasiados correos. Espera unos minutos e inténtalo de nuevo.",
  over_request_rate_limit:
    "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
  provider_disabled: "Este método de inicio de sesión no está disponible.",
  email_provider_disabled:
    "El registro con correo no está disponible en este momento.",
  oauth_provider_not_supported:
    "Este método de inicio de sesión no está disponible.",
  signup_disabled: "El registro de cuentas está desactivado.",
  validation_failed: "Revisa los datos ingresados.",
  email_address_invalid: "El correo no es válido.",
  email_address_not_authorized: "No se pueden enviar correos a esa dirección.",
  otp_expired: "El enlace es inválido o expiró. Solicita uno nuevo.",
  flow_state_expired: "El enlace es inválido o expiró. Solicita uno nuevo.",
  flow_state_not_found:
    "El enlace es inválido o expiró. Ábrelo en el mismo navegador donde lo pediste.",
  bad_code_verifier:
    "El enlace es inválido o expiró. Ábrelo en el mismo navegador donde lo pediste.",
  pkce_code_verifier_not_found:
    "El enlace es inválido o expiró. Ábrelo en el mismo navegador donde lo pediste.",
  bad_oauth_state:
    "No se pudo completar el inicio de sesión. Inténtalo de nuevo.",
  bad_oauth_callback:
    "No se pudo completar el inicio de sesión. Inténtalo de nuevo.",
  session_not_found: "Tu sesión expiró. Inicia sesión de nuevo.",
  session_expired: "Tu sesión expiró. Inicia sesión de nuevo.",
  user_banned: "Esta cuenta está suspendida.",
  // RPC set_username / username_available (SPEC 15)
  username_taken: "Ese usuario ya está en uso.",
  signup_db_error:
    "Ese usuario ya está en uso o hubo un error. Inténtalo de nuevo.",
  invalid_username: "Usa solo letras A–Z, números y guion bajo (3–10).",
  username_already_set: "Tu cuenta ya tiene un nombre de jugador.",
  not_authenticated: "Tu sesión expiró. Inicia sesión de nuevo.",
  // Secure password change (SPEC 15)
  reauthentication_needed:
    "Por seguridad, confirma el cambio con el código que enviamos a tu correo.",
  reauthentication_not_valid:
    "El código no es válido o expiró. Revisa tu correo o pide uno nuevo.",
  // Códigos propios del callback (/auth?error=<código>)
  missing_code: "El enlace es inválido o expiró. Solicita uno nuevo.",
  access_denied: "Cancelaste el inicio de sesión.",
};

const FALLBACK = "Algo salió mal. Inténtalo de nuevo.";

/** Mapea un error de Supabase Auth (o un código de /auth?error=) a español. */
export function authErrorMessage(err: {
  code?: string;
  message: string;
}): string {
  if (err.code && MESSAGES[err.code]) return MESSAGES[err.code];
  const msg = err.message.toLowerCase();
  if (msg.includes("invalid login credentials"))
    return MESSAGES.invalid_credentials;
  if (msg.includes("email not confirmed")) return MESSAGES.email_not_confirmed;
  if (msg.includes("already registered")) return MESSAGES.user_already_exists;
  if (msg.includes("rate limit")) return MESSAGES.over_email_send_rate_limit;
  if (
    msg.includes("provider is not enabled") ||
    msg.includes("unsupported provider")
  ) {
    return MESSAGES.provider_disabled;
  }
  if (msg.includes("failed to fetch") || msg.includes("network")) {
    return "No hay conexión con el servidor. Revisa tu red.";
  }
  return FALLBACK;
}

// Origen ficticio: solo sirve para comprobar que `next` no cambia de host.
const SAFE_NEXT_BASE = "http://arcade-vault.local";

/**
 * Solo rutas internas; cualquier otra cosa → "/" (SPEC 15).
 * - Sin caracteres de control (el parser URL borra \t \n \r: "/\t/x" → "//x")
 *   ni "\" (los navegadores lo tratan como "/").
 * - Debe empezar por "/" y no por "//".
 * - Resuelta con `new URL`, debe quedarse en el mismo origen.
 * - La ruta resuelta tampoco puede empezar por "//": `new URL` colapsa
 *   segmentos "." / ".." ("/.//x", "/%2e//x" → "//x", host externo).
 */
export function safeNext(next: string | null): string {
  if (!next) return "/";

  if (/[\u0000-\u001f\u007f\\]/.test(next)) return "/";
  if (!next.startsWith("/") || next.startsWith("//")) return "/";
  try {
    const url = new URL(next, SAFE_NEXT_BASE);
    if (url.origin !== SAFE_NEXT_BASE) return "/";
    const path = url.pathname + url.search + url.hash;
    if (path.startsWith("//")) return "/";
    return path;
  } catch {
    return "/";
  }
}
