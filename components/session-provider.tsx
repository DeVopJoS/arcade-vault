"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

export interface User {
  id: string;
  email: string | null;
  name: string | null; // user_metadata.username; null si aún no lo eligió (OAuth)
}

export interface SavedScore {
  game: string;
  score: number;
  name: string;
  at: number;
}

interface SessionContextValue {
  user: User | null;
  loading: boolean; // true hasta la primera resolución de getUser()
  signOut: () => Promise<void>;
  saveScore: (entry: Omit<SavedScore, "at">) => void;
}

const LEGACY_USER_KEY = "av_user"; // sesión falsa previa a SPEC 13
const SCORES_KEY = "av_scores";

const SessionContext = createContext<SessionContextValue | null>(null);

function toUser(u: SupabaseUser | null | undefined): User | null {
  if (!u) return null;
  const raw = u.user_metadata?.username;
  return {
    id: u.id,
    email: u.email ?? null,
    name: typeof raw === "string" && raw.length > 0 ? raw : null,
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  // Estado inicial null + loading: evita mismatch SSR; se resuelve en useEffect.
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_USER_KEY);
    } catch {}

    const supabase = createClient();
    let active = true;

    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (active) setUser(toUser(data.user));
      })
      .catch(() => {
        // Sin red o sin sesión válida: se queda como invitado
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    // No llamar a otros métodos de supabase.auth dentro del callback (deadlock).
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(toUser(session?.user));
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    try {
      await createClient().auth.signOut();
    } finally {
      setUser(null);
    }
  }, []);

  const saveScore = useCallback((entry: Omit<SavedScore, "at">) => {
    try {
      const all = JSON.parse(
        localStorage.getItem(SCORES_KEY) || "[]",
      ) as SavedScore[];
      all.push({ ...entry, at: Date.now() });
      localStorage.setItem(SCORES_KEY, JSON.stringify(all));
    } catch {}
  }, []);

  const value = useMemo(
    () => ({ user, loading, signOut, saveScore }),
    [user, loading, signOut, saveScore],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession debe usarse dentro de SessionProvider");
  return ctx;
}
