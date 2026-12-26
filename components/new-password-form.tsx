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
 * SPEC 15: con "Secure password change" activo, Supabase puede pedir
 * reautenticación → reauthenticate() envía un código al correo y el cambio
 * se reintenta con updateUser({ password, nonce }).
 */
export function NewPasswordForm() {
  const router = useRouter();
  const { user, loading } = useSession();
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState<FormStatus>({ kind: "idle" });
  const [step, setStep] = useState<"password" | "code">("password");
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const busy = status.kind === "enviando";

  // Sin sesión de recuperación → enlace inválido o expirado.
  useEffect(() => {
    if (!loading && !user) router.replace("/auth/recuperar?error=otp_expired");
  }, [loading, user, router]);

  const fail = (message: string) => setStatus({ kind: "error", message });

  /** Envía (o reenvía) el código de reautenticación al correo. */
  const sendCode = async (): Promise<boolean> => {
    const { error } = await createClient().auth.reauthenticate();
    if (error) {
      fail(authErrorMessage(error));
      return false;
    }
    return true;
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const invalid = validatePassword(pass);
    if (invalid) return fail(invalid);
    if (pass !== confirm) return fail("Las contraseñas no coinciden.");

    setStatus({ kind: "enviando" });
    const { error } = await createClient().auth.updateUser({ password: pass });
    if (error?.code === "reauthentication_needed") {
      if (!(await sendCode())) return;
      setNotice(null);
      setCode("");
      setStep("code");
      setStatus({ kind: "idle" });
      return;
    }
    if (error) return fail(authErrorMessage(error));
    router.replace("/");
  };

  const submitCode = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const nonce = code.trim();
    if (!nonce) return fail("Escribe el código que llegó a tu correo.");

    setStatus({ kind: "enviando" });
    setNotice(null);
    const { error } = await createClient().auth.updateUser({
      password: pass,
      nonce,
    });
    if (error) return fail(authErrorMessage(error));
    router.replace("/");
  };

  const resend = async () => {
    if (busy) return;
    setStatus({ kind: "enviando" });
    if (!(await sendCode())) return;
    setStatus({ kind: "idle" });
    setNotice("Te enviamos un código nuevo.");
  };

  const backToPassword = () => {
    setStep("password");
    setCode("");
    setNotice(null);
    setStatus({ kind: "idle" });
  };

  if (loading || !user) {
    return <AuthShell subtitle="NUEVA CONTRASEÑA" />;
  }

  if (step === "code") {
    return (
      <AuthShell subtitle="CONFIRMA QUE ERES TÚ">
        <p className="auth-lead">
          Para cambiar la contraseña necesitamos el código que enviamos a{" "}
          <strong className="auth-sent-mail">{user.email}</strong>.
        </p>

        {status.kind === "error" && (
          <AuthAlert tone="error">{status.message}</AuthAlert>
        )}
        {notice && status.kind !== "error" && (
          <AuthAlert tone="info">{notice}</AuthAlert>
        )}

        <form onSubmit={submitCode}>
          <div className="field">
            <label htmlFor="auth-code">Código</label>
            <input
              id="auth-code"
              className="auth-code-input"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="000000"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={10}
              autoFocus
              aria-describedby="auth-code-hint"
              required
            />
            <span id="auth-code-hint" className="field-hint">
              Revisa tu bandeja de entrada y la carpeta de spam.
            </span>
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

        <div className="auth-code-actions">
          <button
            type="button"
            className="auth-link"
            onClick={resend}
            disabled={busy}
          >
            REENVIAR CÓDIGO
          </button>
          <button
            type="button"
            className="auth-link"
            onClick={backToPassword}
            disabled={busy}
          >
            CAMBIAR CONTRASEÑA
          </button>
        </div>
      </AuthShell>
    );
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
