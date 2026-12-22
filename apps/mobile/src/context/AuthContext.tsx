// Session + profile state for the whole app.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";

import { isSupabaseConfigured } from "../config";
import { api, withTimeout } from "../services/api";
import { supabase } from "../services/supabase";
import type { Profile, UserRole } from "../shared";

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  role: UserRole | null;
  /** True while the initial session (and its profile) is being resolved. */
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (fullName: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);

  // --- session lifecycle -------------------------------------------------
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      setProfileLoaded(true);
      return;
    }
    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) setSession(data.session);
      })
      .catch(() => undefined)
      .finally(() => {
        if (mounted) setAuthLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      if (mounted) setSession(next);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // --- profile (role) ----------------------------------------------------
  const loadProfile = useCallback(async (): Promise<void> => {
    if (!session) {
      setProfile(null);
      setProfileLoaded(true);
      return;
    }
    setProfileLoaded(false);
    try {
      const row = await withTimeout(api.get<Profile>("/api/profile"), 10_000, "Profile lookup timed out");
      setProfile(row);
    } catch {
      // 401/403/offline — render with role null; screens fall back to safe defaults.
      setProfile(null);
    } finally {
      setProfileLoaded(true);
    }
  }, [session]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  // --- auth actions ------------------------------------------------------
  const signIn = useCallback(async (email: string, password: string): Promise<void> => {
    if (!supabase) throw new Error("Sign in is unavailable — Supabase is not configured.");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    if (!data.session) throw new Error("Unable to start a session. Try again.");
  }, []);

  const signUp = useCallback(async (fullName: string, email: string, password: string): Promise<void> => {
    if (!supabase) throw new Error("Sign up is unavailable — Supabase is not configured.");
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    if (error) throw new Error(error.message);
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message);
  }, []);

  const sendPasswordReset = useCallback(async (email: string): Promise<void> => {
    if (!supabase) throw new Error("Password reset is unavailable — Supabase is not configured.");
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error) throw new Error(error.message);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      role: profile?.role ?? null,
      loading: authLoading || (Boolean(session) && !profileLoaded),
      configured: isSupabaseConfigured,
      signIn,
      signUp,
      signOut,
      sendPasswordReset,
      refreshProfile: loadProfile,
    }),
    [session, profile, authLoading, profileLoaded, signIn, signUp, signOut, sendPasswordReset, loadProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
  return context;
}
