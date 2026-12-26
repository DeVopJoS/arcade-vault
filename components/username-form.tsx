"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/session-provider";
import { AuthAlert, AuthShell, type FormStatus } from "@/components/auth-form";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage, validateUsername } from "@/lib/auth";

/** /auth/nombre: elegir username (cuentas OAuth sin profiles.username). */
export function UsernameForm() {
  const router = useRouter();
  const { user, loading, refreshProfile } = useSession();
  const [username, setUsername] = useState("");
  const [status, setStatus] = useState<FormStatus>({ kind: "idle" });
  const busy = status.kind === "enviando";

  // Sin sesión → /auth; ya tiene nombre → /.
  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/auth");
    else if (user.name) router.replace("/");
  }, [loading, user, router]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const name = username.trim();
    const invalid = validateUsername(name);
    if (invalid) return setStatus({ kind: "error", message: invalid });

    setStatus({ kind: "enviando" });
    const supabase = createClient();
    // SPEC 15: fuente de verdad = profiles (RPC; único y validado en BD).
    const { error } = await supabase.rpc("set_username", { p_name: name });
    if (error) {
      // El RPC devuelve el código en message (p. ej. "username_taken").
      return setStatus({
        kind: "error",
        message: authErrorMessage({
          code: error.message,
          message: error.message,
        }),
      });
    }
    // Copia en user_metadata: no bloquea ni decide nada.
    void supabase.auth.updateUser({ data: { username: name } }).catch(() => {});
    refreshProfile();
    router.replace("/");
  };

  if (loading || !user || user.name) {
    return <AuthShell subtitle="ELIGE TU NOMBRE DE JUGADOR" />;
  }

  return (
    <AuthShell subtitle="ELIGE TU NOMBRE DE JUGADOR">
      <p className="auth-lead">
        Este nombre aparecerá en el Salón de la Fama junto a tus marcas.
        {user.email && (
          <>
            {" "}
            Cuenta: <strong className="auth-sent-mail">{user.email}</strong>
          </>
        )}
      </p>

      {status.kind === "error" && (
        <AuthAlert tone="error">{status.message}</AuthAlert>
      )}

      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="auth-username">Usuario</label>
          <input
            id="auth-username"
            value={username}
            onChange={(e) => setUsername(e.target.value.toUpperCase())}
            placeholder="PX_KAI"
            autoComplete="username"
            autoCapitalize="characters"
            spellCheck={false}
            autoFocus
            required
          />
          <span className="field-hint">3–10 caracteres · A–Z, 0–9 y _</span>
        </div>
        <button
          className="btn lg auth-full"
          type="submit"
          disabled={busy}
          aria-busy={busy}
        >
          {busy ? "GUARDANDO…" : "GUARDAR Y JUGAR"}
        </button>
      </form>
    </AuthShell>
  );
}
