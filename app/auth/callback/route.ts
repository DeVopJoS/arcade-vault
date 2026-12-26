import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType, SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth";

/** Código de error seguro para /auth?error= (solo [a-z0-9_]). */
function errorCode(raw: string | null | undefined): string {
  const code = (raw ?? "").toLowerCase().replace(/[^a-z0-9_]/g, "");
  return code || "unknown";
}

/** Username desde public.profiles (SPEC 15), no desde user_metadata. */
async function hasUsername(
  supabase: SupabaseClient,
  user: User | null | undefined,
): Promise<boolean> {
  if (!user) return false;
  const { data } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();
  const u = (data as { username?: unknown } | null)?.username;
  return typeof u === "string" && u.length > 0;
}

/**
 * Callback único de Supabase Auth (SPEC 13):
 * - `code`: OAuth y enlaces de email PKCE (plantillas default).
 * - `token_hash` + `type`: plantillas de email personalizadas.
 * - `next`: solo rutas internas (safeNext).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const redirectTo = (path: string) =>
    NextResponse.redirect(new URL(path, origin));
  const fail = (code: string | null | undefined) =>
    redirectTo(`/auth?error=${errorCode(code)}`);

  // Error devuelto por el provider / Supabase (p. ej. usuario canceló OAuth).
  const providerError =
    searchParams.get("error_code") ?? searchParams.get("error");
  if (providerError) return fail(providerError);

  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  let next = safeNext(searchParams.get("next"));
  if (type === "recovery" && next === "/") next = "/auth/nueva-clave";

  const supabase = await createClient();
  let user: User | null = null;

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail(error.code ?? "unknown");
    user = data.user;
  } else if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (error) return fail(error.code ?? "unknown");
    user = data.user;
  } else {
    return fail("missing_code");
  }

  // Recuperación de contraseña: siempre a la pantalla de nueva clave.
  if (next === "/auth/nueva-clave") return redirectTo(next);

  // OAuth (u otra cuenta) sin username → elegir nombre.
  if (!(await hasUsername(supabase, user))) return redirectTo("/auth/nombre");

  return redirectTo(next);
}
