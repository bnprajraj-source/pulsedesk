import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import type { Profile, UserRole } from "@pulsedesk/shared/types";
import { DEMO_MODE_ENABLED, supabase } from "../services/supabase";
import { api } from "../services/api";
import { clearDemoRole, currentDemoRole, getDemoProfile, setDemoRole } from "../services/demoBackend";

interface AuthValue {
  session: Session | null;
  profile: Profile | null;
  role: UserRole | null;
  organization_id: string | null;
  loading: boolean;
  isDemo: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ needsVerification: boolean }>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updateProfile: (patch: { full_name: string; avatar_url?: string | null }) => Promise<void>;
  enterDemo: (role: UserRole) => void;
}

const AuthContext = createContext<AuthValue | null>(null);

const DEMO_SESSION_KEY = "pulsedesk-demo-session";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [organization_id, setOrganizationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const isDemo = supabase === null && DEMO_MODE_ENABLED;

  // ---------------------------------------------------------------- demo boot
  useEffect(() => {
    if (supabase) return;
    if (!DEMO_MODE_ENABLED) {
      setLoading(false);
      return;
    }
    try {
      const active = sessionStorage.getItem(DEMO_SESSION_KEY);
      if (active === "1") {
        setProfile(getDemoProfile(currentDemoRole()));
      }
    } catch {
      /* ignore */
    }
    setLoading(false);
  }, []);

  // ----------------------------------------------------------- supabase boot
  const loadProfile = useCallback(async () => {
    try {
      const p = await api.get<Profile>("/api/profile");
      setProfile(p);
    } catch (error) {
      // 401 is already handled by the api interceptor; other failures leave the
      // user signed in with role-less navigation (RequireRole shows access denied).
      console.warn("Failed to load profile", error);
      setProfile(null);
    }
  }, []);

  // Organization ID is derived from the profile after it's loaded
  useEffect(() => {
    if (profile?.organization_id) {
      setOrganizationId(profile.organization_id);
    }
  }, [profile?.organization_id]);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;

    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      const next = data.session ?? null;
      setSession(next);
      if (next) await loadProfile();
      if (!cancelled) setLoading(false);
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (next) {
        void loadProfile();
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error("Real authentication is not configured.");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
  }, []);

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    if (!supabase) throw new Error("Real authentication is not configured.");
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    if (error) throw new Error(error.message);
    // Without a session the account still needs email confirmation.
    return { needsVerification: !data.session };
  }, []);

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
      return;
    }
    clearDemoRole();
    try {
      sessionStorage.removeItem(DEMO_SESSION_KEY);
    } catch {
      /* ignore */
    }
    setProfile(null);
    setSession(null);
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    if (!supabase) throw new Error("Password reset is unavailable because authentication is not configured.");
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw new Error(error.message);
  }, []);

  const updateProfile = useCallback(
    async (patch: { full_name: string; avatar_url?: string | null }) => {
      const updated = await api.patch<Profile>("/api/profile", patch);
      setProfile(updated);
    },
    [],
  );

  const enterDemo = useCallback((role: UserRole) => {
    if (supabase || !DEMO_MODE_ENABLED) return;
    setDemoRole(role);
    try {
      sessionStorage.setItem(DEMO_SESSION_KEY, "1");
    } catch {
      /* ignore */
    }
    setProfile(getDemoProfile(role));
  }, []);

  const value = useMemo<AuthValue>(() => {
    return {
      session,
      profile,
      role: profile?.role ?? null,
      organization_id: profile?.organization_id ?? null,
      loading,
      isDemo: supabase === null && profile !== null,
      signIn,
      signUp,
      signOut,
      sendPasswordReset,
      updateProfile,
      enterDemo,
    };
  }, [session, profile, loading, signIn, signUp, signOut, sendPasswordReset, updateProfile, enterDemo]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
