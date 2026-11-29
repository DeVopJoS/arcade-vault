"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/components/session-provider";

export function Nav() {
  const pathname = usePathname();
  const { user, signOut } = useSession();
  const [open, setOpen] = useState(false);
  // Menú de cuenta: desplegable (desktop) y sección "Cuenta" (panel móvil)
  const [acctOpen, setAcctOpen] = useState(false);
  const [mAcctOpen, setMAcctOpen] = useState(false);
  const acctRef = useRef<HTMLDivElement>(null);

  const activeInicio = pathname === "/";
  const activeBiblioteca = pathname.startsWith("/juegos");
  const activeSalon = pathname.startsWith("/salon");
  const activeAcerca = pathname.startsWith("/acerca");
  const activeAuth = pathname.startsWith("/auth");
  const close = () => {
    setOpen(false);
    setMAcctOpen(false);
  };
  const accountLabel = user ? (user.name ?? user.email ?? "CUENTA") : "";

  // Cerrar el desplegable con click fuera o Escape.
  useEffect(() => {
    if (!acctOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!acctRef.current?.contains(e.target as Node)) setAcctOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAcctOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [acctOpen]);

  // Escape también cierra el panel móvil.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setMAcctOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const logout = async () => {
    setAcctOpen(false);
    close();
    await signOut();
  };
  // SPEC 10 — en la vista de juego táctil la nav se oculta (solo CSS, pointer: coarse)
  const playing = /^\/juegos\/[^/]+\/jugar\/?$/.test(pathname);
  const playCls = playing ? " is-playing" : "";

  return (
    <>
      <nav className={"av-nav" + playCls}>
        <Link href="/" className="logo" onClick={close}>
          <div className="logo-mark"></div>
          <div className="logo-text neon-cyan">
            ARCADE <span className="neon-magenta">VAULT</span>
          </div>
        </Link>
        <div className="links">
          <Link href="/" className={activeInicio ? "active" : ""}>
            Inicio
          </Link>
          <Link href="/juegos" className={activeBiblioteca ? "active" : ""}>
            Biblioteca
          </Link>
          <Link href="/salon" className={activeSalon ? "active" : ""}>
            Salón de la Fama
          </Link>
          <Link href="/acerca" className={activeAcerca ? "active" : ""}>
            Acerca de
          </Link>
        </div>
        <div className="spacer"></div>
        <div className="coin-counter">
          <span className="coin"></span>
          <span>CRÉDITOS · 03</span>
        </div>
        {user ? (
          <div className="account" ref={acctRef}>
            <button
              type="button"
              className={"btn ghost auth-btn" + (acctOpen ? " on" : "")}
              aria-haspopup="menu"
              aria-expanded={acctOpen}
              onClick={() => setAcctOpen((v) => !v)}
            >
              <span className="account-name">{accountLabel}</span> ▾
            </button>
            {acctOpen && (
              <div className="account-menu" role="menu">
                <div className="account-menu-head">
                  <span className="account-menu-label">JUGADOR</span>
                  <span className="account-menu-user">{accountLabel}</span>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  className="account-menu-item"
                  onClick={() => void logout()}
                >
                  CERRAR SESIÓN
                </button>
              </div>
            )}
          </div>
        ) : (
          <Link href="/auth" className="btn auth-btn">
            Iniciar Sesión
          </Link>
        )}
        <button
          className="btn ghost hamburger"
          onClick={() => setOpen(true)}
          aria-label="Menú"
        >
          ≡
        </button>
      </nav>

      <div
        className={"av-mobile-backdrop" + playCls + (open ? " open" : "")}
        onClick={close}
      ></div>
      <aside className={"av-mobile-panel" + playCls + (open ? " open" : "")}>
        <div
          className="pixel neon-cyan"
          style={{ fontSize: 11, marginBottom: 16 }}
        >
          MENÚ
        </div>
        <Link href="/" className={activeInicio ? "active" : ""} onClick={close}>
          Inicio
        </Link>
        <Link
          href="/juegos"
          className={activeBiblioteca ? "active" : ""}
          onClick={close}
        >
          Biblioteca
        </Link>
        <Link
          href="/salon"
          className={activeSalon ? "active" : ""}
          onClick={close}
        >
          Salón de la Fama
        </Link>
        <Link
          href="/acerca"
          className={activeAcerca ? "active" : ""}
          onClick={close}
        >
          Acerca de
        </Link>
        {user ? (
          <>
            <button
              type="button"
              className={"av-mobile-item" + (mAcctOpen ? " active" : "")}
              aria-expanded={mAcctOpen}
              onClick={() => setMAcctOpen((v) => !v)}
            >
              Cuenta {mAcctOpen ? "▴" : "▾"}
            </button>
            {mAcctOpen && (
              <div className="av-mobile-account slide-in">
                <span className="account-menu-label">JUGADOR</span>
                <span className="account-menu-user">{accountLabel}</span>
                <button
                  type="button"
                  className="account-menu-item"
                  onClick={() => void logout()}
                >
                  CERRAR SESIÓN
                </button>
              </div>
            )}
          </>
        ) : (
          <Link
            href="/auth"
            className={activeAuth ? "active" : ""}
            onClick={close}
          >
            Iniciar Sesión
          </Link>
        )}
        <div style={{ flex: 1 }}></div>
        <div
          className="pixel"
          style={{
            fontSize: 9,
            color: "var(--ink-faint)",
            letterSpacing: "0.16em",
          }}
        >
          CRÉDITOS · 03
        </div>
      </aside>
    </>
  );
}
