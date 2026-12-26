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
  name: string | null; // profiles.username (SPEC 15); null si aún no lo eligió (OAuth)
}

export interface SavedScore {
  game: string;
  score: number;
  name: string;
  at: number;
}

interface SessionContextValue {
  user: User | null;
  loading: boolean; // true hasta resolver getUser() y el profile del usuario
  signOut: () => Promise<void>;
  refreshProfile: () => void; // releer profiles.username (tras set_username)
  saveScore: (entry: Omit<SavedScore, "at">) => void;
}

const LEGACY_USER_KEY = "av_user"; // sesión falsa previa a SPEC 13
const SCORES_KEY = "av_scores";

const SessionContext = createContext<SessionContextValue | null>(null);

interface AuthUser {
  id: string;
  email: string | null;
}

interface Profile {
  id: string;
  name: string | null;
}

function toAuthUser(u: SupabaseUser | null | undefined): AuthUser | null {
  return u ? { id: u.id, email: u.email ?? null } : null;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  // Estado inicial null + loading: evita mismatch SSR; se resuelve en useEffect.
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  // Username desde public.profiles (fuente de verdad, SPEC 15); no user_metadata.
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileVersion, setProfileVersion] = useState(0);

  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_USER_KEY);
    } catch {}

    const supabase = createClient();
    let active = true;

    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (active) setAuthUser(toAuthUser(data.user));
      })
      .catch(() => {
        // Sin red o sin sesión válida: se queda como invitado
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    // No llamar a otros métodos de supabase.auth dentro del callback (deadlock).
    // La consulta a profiles va en el efecto de abajo, fuera del callback.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setAuthUser(toAuthUser(session?.user));
      setAuthLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const userId = authUser?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    createClient()
      .from("profiles")
      .select("username")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return;
        const raw = (data as { username?: unknown } | null)?.username;
        setProfile({
          id: userId,
          name: typeof raw === "string" && raw.length > 0 ? raw : null,
        });
      });
    return () => {
      active = false;
    };
  }, [userId, profileVersion]);

  const refreshProfile = useCallback(() => setProfileVersion((v) => v + 1), []);

  const profileReady = !!authUser && profile?.id === authUser.id;
  const loading = authLoading || (!!authUser && !profileReady);

  const user = useMemo<User | null>(
    () =>
      authUser
        ? {
            id: authUser.id,
            email: authUser.email,
            name: profileReady ? (profile?.name ?? null) : null,
          }
        : null,
    [authUser, profile, profileReady],
  );

  const signOut = useCallback(async () => {
    try {
      await createClient().auth.signOut();
    } finally {
      setAuthUser(null);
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
    () => ({ user, loading, signOut, refreshProfile, saveScore }),
    [user, loading, signOut, refreshProfile, saveScore],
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
