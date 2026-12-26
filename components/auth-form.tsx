"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "@/components/session-provider";
import { PasswordRules } from "@/components/password-rules";
import { createClient } from "@/lib/supabase/client";
import {
  authErrorMessage,
  validatePassword,
  validateUsername,
} from "@/lib/auth";

type Tab = "in" | "up";
type Provider = "google" | "github";

export type FormStatus =
  | { kind: "idle" }
  | { kind: "enviando" }
  | { kind: "error"; message: string }
  | { kind: "revisa-correo"; email: string };

/* ---------- piezas compartidas por las pantallas /auth/* ---------- */

export function AuthShell({
  subtitle,
  children,
}: {
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <div className="av-auth-wrap fade-in">
      <div className="auth-card">
        <div className="auth-header">
          <div className="mark"></div>
          <h2 className="neon-cyan">ARCADE VAULT</h2>
          <div className="auth-sub mono">{subtitle}</div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function AuthAlert({
  tone,
  children,
}: {
  tone: "error" | "info";
  children: ReactNode;
}) {
  return (
    <div
      className={`auth-alert ${tone}`}
      role={tone === "error" ? "alert" : "status"}
    >
      <span className="auth-alert-icon" aria-hidden="true">
        {tone === "error" ? "!" : "i"}
      </span>
      <span>{children}</span>
    </div>
  );
}

/* ---------- OAuth: comprobar que el provider está activo ---------- */

async function providerEnabled(provider: Provider): Promise<boolean | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: key },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      external?: Partial<Record<Provider, boolean>>;
    };
    return Boolean(json.external?.[provider]);
  } catch {
    return null; // no se pudo comprobar: se intenta igual
  }
}

/* ---------- formulario principal /auth ---------- */

export function AuthForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading, signOut } = useSession();

  const [tab, setTab] = useState<Tab>("in");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [status, setStatus] = useState<FormStatus>(() => {
    const code = searchParams.get("error");
    return code
      ? { kind: "error", message: authErrorMessage({ code, message: code }) }
      : { kind: "idle" };
  });

  const busy = status.kind === "enviando";

  // Con sesión activa (o recién iniciada) → inicio.
  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [loading, user, router]);

  const switchTab = (t: Tab) => {
    setTab(t);
    setStatus({ kind: "idle" });
  };

  const fail = (message: string) => setStatus({ kind: "error", message });

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const supabase = createClient();
    const mail = email.trim();

    if (tab === "in") {
      if (!pass) return fail("Ingresa tu contraseña.");
      setStatus({ kind: "enviando" });
      const { error } = await supabase.auth.signInWithPassword({
        email: mail,
        password: pass,
      });
      if (error) return fail(authErrorMessage(error));
      router.replace("/");
      return;
    }

    const name = username.trim();
    const invalid = validateUsername(name) ?? validatePassword(pass);
    if (invalid) return fail(invalid);

    setStatus({ kind: "enviando" });

    // SPEC 15: username único (profiles). Si el RPC falla se sigue: el trigger
    // de la BD rechaza igualmente un nombre tomado.
    const { data: available, error: availError } = await supabase.rpc(
      "username_available",
      { p_name: name },
    );
    if (!availError && available === false) {
      return fail(authErrorMessage({ code: "username_taken", message: "" }));
    }

    const { data, error } = await supabase.auth.signUp({
      email: mail,
      password: pass,
      options: {
        data: { username: name },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) {
      // Sin enumeración: un correo ya registrado se ve como un registro normal.
      if (
        error.code === "user_already_exists" ||
        error.code === "email_exists"
      ) {
        setPass("");
        setStatus({ kind: "revisa-correo", email: mail });
        return;
      }
      // Fallo del trigger handle_new_user (p. ej. carrera por el mismo nombre).
      if (
        error.code === "unexpected_failure" ||
        /database error saving new user/i.test(error.message)
      ) {
        return fail(authErrorMessage({ code: "signup_db_error", message: "" }));
      }
      return fail(authErrorMessage(error));
    }
    if (data.session) {
      router.replace("/"); // confirmación de correo desactivada
      return;
    }
    setPass("");
    setStatus({ kind: "revisa-correo", email: mail });
  };

  const oauth = async (provider: Provider) => {
    if (busy) return;
    setStatus({ kind: "enviando" });
    const enabled = await providerEnabled(provider);
    if (enabled === false) {
      return fail(
        `El acceso con ${provider === "google" ? "Google" : "GitHub"} aún no está disponible. Usa tu correo.`,
      );
    }
    const { error } = await createClient().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) fail(authErrorMessage(error));
    // Sin error: el navegador ya está redirigiendo al provider.
  };

  const guest = async () => {
    if (user) await signOut();
    router.push("/");
  };

  if (status.kind === "revisa-correo") {
    return (
      <AuthShell subtitle="CONFIRMACIÓN PENDIENTE">
        <div className="auth-sent">
          <div className="auth-envelope" aria-hidden="true"></div>
          <div className="auth-transmit" aria-hidden="true">
            <span></span>
          </div>
          <h3>REVISA TU CORREO</h3>
          <p>
            Enviamos un enlace de confirmación a{" "}
            <strong className="auth-sent-mail">{status.email}</strong>.
          </p>
          <p className="auth-fine">
            Ábrelo en este mismo navegador para activar tu cuenta. Si no llega,
            revisa la carpeta de spam.
          </p>
        </div>
        <button
          type="button"
          className="btn ghost auth-full"
          onClick={() => switchTab("in")}
        >
          VOLVER A INICIAR SESIÓN
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell subtitle="ACCESO AL SISTEMA · v2.6">
      <div className="auth-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "in"}
          className={tab === "in" ? "on" : ""}
          onClick={() => switchTab("in")}
        >
          INICIAR SESIÓN
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "up"}
          className={tab === "up" ? "on" : ""}
          onClick={() => switchTab("up")}
        >
          CREAR CUENTA
        </button>
      </div>

      {status.kind === "error" && (
        <AuthAlert tone="error">{status.message}</AuthAlert>
      )}

      <form onSubmit={submit}>
        {tab === "up" && (
          <div className="field slide-in">
            <label htmlFor="auth-username">Usuario</label>
            <input
              id="auth-username"
              value={username}
              onChange={(e) => setUsername(e.target.value.toUpperCase())}
              placeholder="PX_KAI"
              autoComplete="username"
              autoCapitalize="characters"
              spellCheck={false}
              required
            />
            <span className="field-hint">3–10 caracteres · A–Z, 0–9 y _</span>
          </div>
        )}
        <div className="field">
          <label htmlFor="auth-email">Correo electrónico</label>
          <input
            id="auth-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="jugador@vault.gg"
            autoComplete="email"
            required
          />
        </div>
        <div className="field">
          <label htmlFor="auth-pass">Contraseña</label>
          <input
            id="auth-pass"
            type="password"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            placeholder="••••••••"
            autoComplete={tab === "in" ? "current-password" : "new-password"}
            aria-describedby={tab === "up" ? "auth-pass-rules" : undefined}
            required
          />
          {tab === "up" && <PasswordRules id="auth-pass-rules" value={pass} />}
        </div>

        {tab === "in" && (
          <div className="auth-forgot">
            <Link href="/auth/recuperar" className="auth-link">
              ¿OLVIDASTE TU CONTRASEÑA?
            </Link>
          </div>
        )}

        <button
          className="btn lg auth-full"
          type="submit"
          disabled={busy}
          aria-busy={busy}
        >
          {busy
            ? "CONECTANDO…"
            : tab === "in"
              ? "ENTRAR AL VAULT"
              : "CREAR CUENTA"}
        </button>
      </form>

      <button
        type="button"
        className="btn ghost auth-full auth-guest"
        onClick={guest}
        disabled={busy}
      >
        JUGAR COMO INVITADO
      </button>

      <div className="auth-divider">O CONTINÚA CON</div>
      <div className="social">
        <button
          className="btn ghost"
          type="button"
          onClick={() => oauth("google")}
          disabled={busy}
        >
          ◆ GOOGLE
        </button>
        <button
          className="btn ghost"
          type="button"
          onClick={() => oauth("github")}
          disabled={busy}
        >
          ▣ GITHUB
        </button>
      </div>

      <div className="auth-terms">
        AL ENTRAR ACEPTAS LOS TÉRMINOS DEL SALÓN ARCADE
      </div>
    </AuthShell>
  );
}
