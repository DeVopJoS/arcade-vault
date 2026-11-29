"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/components/session-provider";

export function Nav() {
  const pathname = usePathname();
  const { user, signOut } = useSession();
  const [open, setOpen] = useState(false);

  const activeInicio = pathname === "/";
  const activeBiblioteca = pathname.startsWith("/juegos");
  const activeSalon = pathname.startsWith("/salon");
  const activeAcerca = pathname.startsWith("/acerca");
  const activeAuth = pathname.startsWith("/auth");
  const close = () => setOpen(false);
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
          <button className="btn ghost auth-btn" onClick={() => void signOut()}>
            {user.name ?? user.email} ▾
          </button>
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
        <Link
          href="/auth"
          className={activeAuth ? "active" : ""}
          onClick={close}
        >
          {user ? "Cuenta" : "Iniciar Sesión"}
        </Link>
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
