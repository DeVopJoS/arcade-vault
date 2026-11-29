"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthAlert, AuthShell, type FormStatus } from "@/components/auth-form";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage } from "@/lib/auth";

// Solo estos errores se muestran; cualquier otro se trata como "enviado"
// para no revelar si el correo existe.
const VISIBLE_ERRORS = new Set([
  "over_email_send_rate_limit",
  "over_request_rate_limit",
  "email_address_invalid",
]);

/** /auth/recuperar: pide el correo y envía el enlace de recuperación. */
export function RecoverForm() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [status, setStatus] = useState<FormStatus>(() => {
    const code = searchParams.get("error");
    return code
      ? { kind: "error", message: authErrorMessage({ code, message: code }) }
      : { kind: "idle" };
  });
  const busy = status.kind === "enviando";

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setStatus({ kind: "enviando" });
    const { error } = await createClient().auth.resetPasswordForEmail(
      email.trim(),
      {
        redirectTo: `${window.location.origin}/auth/callback?next=/auth/nueva-clave`,
      },
    );
    if (error && error.code && VISIBLE_ERRORS.has(error.code)) {
      return setStatus({ kind: "error", message: authErrorMessage(error) });
    }
    setStatus({ kind: "idle" });
    setSent(true);
  };

  if (sent) {
    return (
      <AuthShell subtitle="RECUPERAR ACCESO">
        <div className="auth-sent">
          <div className="auth-envelope" aria-hidden="true"></div>
          <div className="auth-transmit" aria-hidden="true">
            <span></span>
          </div>
          <h3>REVISA TU CORREO</h3>
          <p>
            Si el correo existe, te enviamos un enlace para crear una nueva
            contraseña.
          </p>
          <p className="auth-fine">
            Ábrelo en este mismo navegador. Si no llega, revisa la carpeta de
            spam.
          </p>
        </div>
        <Link href="/auth" className="btn ghost auth-full">
          VOLVER A INICIAR SESIÓN
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell subtitle="RECUPERAR ACCESO">
      <p className="auth-lead">
        Ingresa el correo de tu cuenta y te enviaremos un enlace para crear una
        nueva contraseña.
      </p>

      {status.kind === "error" && (
        <AuthAlert tone="error">{status.message}</AuthAlert>
      )}

      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="auth-email">Correo electrónico</label>
          <input
            id="auth-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="jugador@vault.gg"
            autoComplete="email"
            autoFocus
            required
          />
        </div>
        <button
          className="btn lg auth-full"
          type="submit"
          disabled={busy}
          aria-busy={busy}
        >
          {busy ? "ENVIANDO…" : "ENVIAR ENLACE"}
        </button>
      </form>

      <div className="auth-back">
        <Link href="/auth" className="auth-link">
          ← VOLVER A INICIAR SESIÓN
        </Link>
      </div>
    </AuthShell>
  );
}
