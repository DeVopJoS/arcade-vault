"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Game } from "@/lib/data";
import { useSession } from "@/components/session-provider";
import { Gamepad } from "@/components/gamepad";
import { submitScore } from "@/lib/scores";
import { GAME_CANVASES, type GameCanvasHandle } from "@/lib/games/registry";

export function GamePlayer({ game }: { game: Game }) {
  const router = useRouter();
  const { user, saveScore } = useSession();
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [level, setLevel] = useState(1);
  const [paused, setPaused] = useState(false);
  const [over, setOver] = useState(false);
  // null = sin edición manual (solo invitados pueden editar el nombre)
  const [nameInput, setNameInput] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // SPEC 13: logueado con username → nombre fijo; logueado sin username → debe elegirlo.
  const lockedName = user?.name ?? null;
  const needsName = user !== null && lockedName === null;
  const name = lockedName ?? nameInput ?? "INVITADO";

  // Sin entrada en el registro, el juego sigue con la simulación
  const entry = GAME_CANVASES[game.id];
  const hasRealGame = entry !== undefined;
  const gameRef = useRef<GameCanvasHandle>(null);

  // Skin: default en SSR; la preferencia guardada se aplica tras el mount.
  const skinKey = `av-skin-${game.id}`;
  const [skin, setSkin] = useState(entry?.defaultSkin);
  useEffect(() => {
    if (!entry?.skins) return;
    try {
      const saved = localStorage.getItem(skinKey);
      if (saved && entry.skins.some((o) => o.id === saved)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSkin(saved);
      }
    } catch {
      // Storage bloqueado: se queda la skin por defecto.
    }
  }, [entry, skinKey]);
  const chooseSkin = (e: MouseEvent<HTMLButtonElement>, id: string) => {
    // Sin foco: Espacio/flechas siguen siendo del juego
    e.currentTarget.blur();
    setSkin(id);
    try {
      localStorage.setItem(skinKey, id);
    } catch {
      // Sin persistencia: el cambio vale para esta sesión.
    }
  };

  useEffect(() => {
    if (hasRealGame || over || paused) return;
    const t = setInterval(
      () => setScore((s) => s + Math.floor(10 + Math.random() * 90)),
      220,
    );
    return () => clearInterval(t);
  }, [hasRealGame, over, paused]);

  useEffect(() => {
    if (hasRealGame) return;
    // Replica tal cual la plantilla (simulación decorativa)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (score > 0 && score % 2500 < 100) setLevel((l) => l + 1);
  }, [hasRealGame, score]);

  const togglePause = (e: MouseEvent<HTMLButtonElement>) => {
    // Quita el foco para que Espacio no vuelva a activar el botón
    e.currentTarget.blur();
    const next = !paused;
    setPaused(next);
    if (next) gameRef.current?.pause();
    else gameRef.current?.resume();
  };
  const endGame = (e: MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    gameRef.current?.pause();
    setOver(true);
  };
  // SPEC 10 — panel de skin (táctil): pausa al abrir y, al cerrar, reanuda
  // solo si el juego no estaba en pausa antes.
  const [skinOpen, setSkinOpen] = useState(false);
  const pausedBeforeSkin = useRef(false);
  const openSkin = (e: MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    pausedBeforeSkin.current = paused;
    if (!paused) {
      setPaused(true);
      gameRef.current?.pause();
    }
    setSkinOpen(true);
  };
  const closeSkin = () => {
    setSkinOpen(false);
    if (!pausedBeforeSkin.current) {
      setPaused(false);
      gameRef.current?.resume();
    }
  };
  const exit = () => router.push(`/juegos/${game.id}`);

  const restart = () => {
    gameRef.current?.restart();
    setScore(0);
    if (entry?.hasLives ?? true) setLives(3);
    setLevel(1);
    setPaused(false);
    setOver(false);
    setSaved(false);
    setSaving(false);
    setSaveError(null);
  };

  const handleSave = async () => {
    if (saving || saved || needsName) return;
    if (!name.trim()) {
      setSaveError("ESCRIBE TUS INICIALES");
      return;
    }
    setSaving(true);
    setSaveError(null);
    const res = await submitScore({
      gameId: game.id,
      name,
      score,
      userId: lockedName && user ? user.id : undefined,
    });
    setSaving(false);
    if (res.ok) {
      // Respaldo local de SPEC 01 (sin cambios)
      saveScore({ game: game.id, score, name });
      setSaved(true);
    } else {
      setSaveError(`ERROR: ${res.message}`);
    }
  };

  const skinButtons = entry?.skins?.map((o) => (
    <button
      key={o.id}
      type="button"
      className="skin-opt"
      aria-pressed={skin === o.id}
      onClick={(e) => chooseSkin(e, o.id)}
      style={
        {
          "--sw-bg": o.swatch[0],
          "--sw-body": o.swatch[1],
          "--sw-head": o.swatch[2],
        } as CSSProperties
      }
    >
      <span className="skin-sw" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {o.name}
    </button>
  ));

  return (
    <div className="av-player fade-in">
      <div className="player-hud">
        <div className="hud-stats">
          <div className="hud-stat">
            <div className="l">Jugador</div>
            <div className="v" style={{ color: "var(--ink)" }}>
              {name}
            </div>
          </div>
          <div className="hud-stat">
            <div className="l">Puntuación</div>
            <div className="v">{score.toLocaleString("es-ES")}</div>
          </div>
          {(entry?.hasLives ?? true) && (
            <div className="hud-stat lives">
              <div className="l">Vidas</div>
              <div className="v">{"♥ ".repeat(lives).trim() || "—"}</div>
            </div>
          )}
          <div className="hud-stat level">
            <div className="l">Nivel</div>
            <div className="v">{String(level).padStart(2, "0")}</div>
          </div>
        </div>
        {entry?.skins && (
          <div className="hud-stat skin-picker">
            <div className="l" id="skin-label">
              Skin
            </div>
            <div
              className="skin-opts"
              role="group"
              aria-labelledby="skin-label"
            >
              {skinButtons}
            </div>
          </div>
        )}
        <div className="hud-actions">
          <button className="btn yellow" onClick={togglePause}>
            {paused ? "REANUDAR" : "PAUSA"}
          </button>
          <button className="btn magenta" onClick={endGame}>
            FIN
          </button>
          <button className="btn ghost" onClick={exit}>
            SALIR
          </button>
        </div>
      </div>

      <div className="crt">
        <div className="crt-screen">
          {entry ? (
            <entry.component
              ref={gameRef}
              skin={skin}
              onScore={setScore}
              onLives={setLives}
              onLevel={setLevel}
              onGameOver={(finalScore) => {
                setScore(finalScore);
                setOver(true);
              }}
            />
          ) : (
            <div className="game-arena">
              <div className="grid-floor"></div>
              <div className="enemy e1"></div>
              <div className="enemy e2"></div>
              <div className="enemy e3"></div>
              <div className="player-ship"></div>
            </div>
          )}
          {paused && !skinOpen && (
            <div
              className="crt-content"
              style={{ background: "rgba(0,0,0,0.6)", zIndex: 5 }}
            >
              <div>
                <div className="pixel neon-yellow" style={{ fontSize: 22 }}>
                  EN PAUSA
                </div>
                <div
                  className="mono"
                  style={{
                    fontSize: 11,
                    color: "var(--ink-dim)",
                    marginTop: 10,
                    letterSpacing: "0.16em",
                  }}
                >
                  PULSA REANUDAR PARA CONTINUAR
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="crt-bottom">
          <span className="led">SEÑAL OK</span>
          <span>{game.title} · CRT-83 · 60 HZ</span>
          <span>CARGA · 1MB</span>
        </div>
      </div>

      {/* SPEC 10 — mando táctil bajo el CRT (CSS: solo pointer: coarse) */}
      {entry?.gamepad && (
        <Gamepad
          layout={entry.gamepad}
          disabled={paused || over}
          onInput={(action, down) => gameRef.current?.setInput(action, down)}
        />
      )}

      {/* SPEC 10 — footer del reproductor (CSS: solo pointer: coarse) */}
      <div className="player-footer">
        <button className="btn yellow" onClick={togglePause}>
          {paused ? "REANUDAR" : "PAUSA"}
        </button>
        <button className="btn magenta" onClick={endGame}>
          FIN
        </button>
        {entry?.skins && (
          <button
            className="btn"
            aria-haspopup="dialog"
            aria-expanded={skinOpen}
            onClick={openSkin}
          >
            SKIN
          </button>
        )}
        <button className="btn ghost" onClick={exit}>
          SALIR
        </button>
      </div>

      {skinOpen && entry?.skins && (
        <div className="skin-sheet-bd" onClick={closeSkin}>
          <div
            className="skin-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="skin-sheet-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="skin-sheet-head">
              <h2 id="skin-sheet-title">Skin</h2>
              <button className="btn ghost" onClick={closeSkin}>
                CERRAR
              </button>
            </div>
            <div className="skin-sheet-opts">{skinButtons}</div>
          </div>
        </div>
      )}

      {over && (
        <div className="modal-bd">
          <div className="modal">
            <h2>FIN DEL JUEGO</h2>
            <div className="final-label">PUNTUACIÓN FINAL</div>
            <div className="final">{score.toLocaleString("es-ES")}</div>
            {needsName ? (
              <div className="name-required" role="status">
                <p>Elige tu nombre de jugador para guardar tus marcas.</p>
                <Link href="/auth/nombre" className="btn yellow">
                  ELEGIR NOMBRE
                </Link>
              </div>
            ) : !saved ? (
              <div className="input-row">
                {lockedName ? (
                  <div className="name-locked" aria-label="Jugador">
                    {lockedName}
                  </div>
                ) : (
                  <input
                    value={name}
                    onChange={(e) =>
                      setNameInput(e.target.value.toUpperCase().slice(0, 10))
                    }
                    placeholder="TUS INICIALES"
                  />
                )}
                <button
                  className="btn yellow"
                  disabled={saving}
                  onClick={handleSave}
                >
                  {saving ? "GUARDANDO_" : "GUARDAR PUNTUACIÓN"}
                </button>
              </div>
            ) : (
              <div className="toast-saved">▸ PUNTUACIÓN GUARDADA_</div>
            )}
            {saveError && !saved && (
              <div
                className="pixel"
                role="alert"
                style={{ fontSize: 10, color: "var(--magenta)", marginTop: 10 }}
              >
                {saveError}
              </div>
            )}
            <div className="actions">
              <button className="btn" onClick={restart}>
                JUGAR DE NUEVO
              </button>
              <button
                className="btn magenta"
                onClick={() => router.push("/juegos")}
              >
                VOLVER AL VAULT
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
