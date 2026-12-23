"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/session-provider";
import { AuthAlert, AuthShell, type FormStatus } from "@/components/auth-form";
import { PasswordRules } from "@/components/password-rules";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage, validatePassword } from "@/lib/auth";

/**
 * /auth/nueva-clave: se llega desde el enlace de recuperación
 * (/auth/callback?next=/auth/nueva-clave deja la sesión iniciada).
 */
export function NewPasswordForm() {
  const router = useRouter();
  const { user, loading } = useSession();
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState<FormStatus>({ kind: "idle" });
  const busy = status.kind === "enviando";

  // Sin sesión de recuperación → enlace inválido o expirado.
  useEffect(() => {
    if (!loading && !user) router.replace("/auth/recuperar?error=otp_expired");
  }, [loading, user, router]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const invalid = validatePassword(pass);
    if (invalid) return setStatus({ kind: "error", message: invalid });
    if (pass !== confirm) {
      return setStatus({
        kind: "error",
        message: "Las contraseñas no coinciden.",
      });
    }

    setStatus({ kind: "enviando" });
    const { error } = await createClient().auth.updateUser({ password: pass });
    if (error) {
      return setStatus({ kind: "error", message: authErrorMessage(error) });
    }
    router.replace("/");
  };

  if (loading || !user) {
    return <AuthShell subtitle="NUEVA CONTRASEÑA" />;
  }

  return (
    <AuthShell subtitle="NUEVA CONTRASEÑA">
      <p className="auth-lead">
        Crea una nueva contraseña para{" "}
        <strong className="auth-sent-mail">{user.name ?? user.email}</strong>.
      </p>

      {status.kind === "error" && (
        <AuthAlert tone="error">{status.message}</AuthAlert>
      )}

      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="auth-pass">Nueva contraseña</label>
          <input
            id="auth-pass"
            type="password"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            placeholder="••••••••"
            autoComplete="new-password"
            autoFocus
            aria-describedby="auth-pass-rules"
            required
          />
          <PasswordRules id="auth-pass-rules" value={pass} />
        </div>
        <div className="field">
          <label htmlFor="auth-pass2">Confirmar contraseña</label>
          <input
            id="auth-pass2"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="••••••••"
            autoComplete="new-password"
            required
          />
        </div>
        <button
          className="btn lg auth-full"
          type="submit"
          disabled={busy}
          aria-busy={busy}
        >
          {busy ? "GUARDANDO…" : "GUARDAR CONTRASEÑA"}
        </button>
      </form>
    </AuthShell>
  );
}
