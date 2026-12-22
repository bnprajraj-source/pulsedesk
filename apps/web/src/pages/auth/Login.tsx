import { useState } from "react";
import type { FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Activity, ArrowRight, KeyRound, MonitorSmartphone, Server, ShieldCheck, Ticket } from "lucide-react";
import type { UserRole } from "@pulsedesk/shared/types";
import { ROLE_HOME_PATH, USER_ROLES } from "@pulsedesk/shared/constants";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { supabase } from "../../services/supabase";

type Mode = "signin" | "signup" | "forgot";

const MODE_TABS: Array<{ id: Mode; label: string }> = [
  { id: "signin", label: "Sign in" },
  { id: "signup", label: "Create account" },
  { id: "forgot", label: "Forgot password" },
];

const FEATURES = [
  { icon: Ticket, text: "Ticketing with SLAs, audit trail and attachments" },
  { icon: Server, text: "Server health, thresholds and metric history" },
  { icon: ShieldCheck, text: "Alert triage, incidents and role-based access" },
  { icon: MonitorSmartphone, text: "Live updates over Socket.IO — no refresh needed" },
];

const DEMO_ROLES: UserRole[] = [...USER_ROLES];

export default function Login() {
  const { signIn, signUp, sendPasswordReset, enterDemo, session, isDemo, role, loading } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState<Mode>("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [demoRole, setDemoRole] = useState<UserRole>("ADMIN");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Already signed in (or demo active) → role landing page.
  if (!loading && (session || isDemo)) return <Navigate to={role ? ROLE_HOME_PATH[role] ?? "/" : "/"} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      if (mode === "signin") {
        await signIn(email.trim(), password);
        toast.success("Welcome back");
      } else if (mode === "signup") {
        const result = await signUp(email.trim(), password, fullName.trim());
        if (result.needsVerification) {
          setSuccess("Account created — check your inbox to confirm your email, then sign in.");
          setMode("signin");
        } else {
          toast.success("Account created");
        }
      } else {
        await sendPasswordReset(email.trim());
        setSuccess("Password reset link sent — check your inbox and spam folder.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const supabaseConfigured = supabase !== null;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-2">
      {/* -------------------------------------------------------- branding */}
      <div className="relative hidden overflow-hidden bg-[#0b1b1f] p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 opacity-40" style={{ background: "radial-gradient(600px 320px at 20% 10%, #0f766e55, transparent), radial-gradient(500px 400px at 80% 80%, #3b82f633, transparent)" }} />
        <div className="relative">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-teal-500 text-white">
              <Activity size={20} />
            </span>
            <span className="text-lg font-semibold tracking-tight">PulseDesk</span>
          </div>
          <p className="mt-10 max-w-md text-2xl font-semibold leading-snug">
            IT service desk &amp; infrastructure observability, in one console.
          </p>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-teal-100/70">
            Tickets, SLAs, server metrics, alerting and incidents — built for teams that need answers before the
            phone rings.
          </p>
        </div>
        <ul className="relative space-y-4">
          {FEATURES.map((feature) => (
            <li key={feature.text} className="flex items-start gap-3 text-sm text-teal-50/85">
              <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/10">
                <feature.icon size={15} />
              </span>
              {feature.text}
            </li>
          ))}
        </ul>
        <p className="relative text-xs text-teal-100/50">BTech capstone project — PulseDesk v1.0</p>
      </div>

      {/* ----------------------------------------------------------- form */}
      <div className="flex min-h-screen items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-7 flex items-center gap-2.5 lg:hidden">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white">
              <Activity size={17} />
            </span>
            <span className="text-[15px] font-semibold">PulseDesk</span>
          </div>

          <h1 className="text-xl font-semibold tracking-tight">
            {mode === "signin" ? "Sign in to PulseDesk" : mode === "signup" ? "Create your account" : "Reset your password"}
          </h1>
          <p className="mt-1 text-[13px] text-muted">
            {mode === "signin"
              ? "Use your workspace credentials to continue."
              : mode === "signup"
                ? "Accounts are created with the Employee role — an admin can promote you."
                : "We'll email you a secure link to choose a new password."}
          </p>

          {/* mode tabs */}
          <div className="mt-5 flex gap-1 rounded-lg border border-line bg-surface p-1" role="tablist" aria-label="Authentication modes">
            {MODE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={mode === tab.id}
                onClick={() => {
                  setMode(tab.id);
                  setError(null);
                  setSuccess(null);
                }}
                className={`flex-1 rounded-md px-2 py-1.5 text-[13px] font-medium transition-colors ${
                  mode === tab.id ? "bg-accent text-white" : "text-muted hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form className="mt-5 space-y-4" onSubmit={(e) => void submit(e)}>
            {error ? (
              <div role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-[13px] text-red-600 dark:text-red-400">
                {error}
              </div>
            ) : null}
            {success ? (
              <div role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-[13px] text-emerald-600 dark:text-emerald-400">
                {success}
              </div>
            ) : null}

            {mode === "signup" ? (
              <div>
                <label className="label" htmlFor="login-name">
                  Full name
                </label>
                <input id="login-name" className="input" required minLength={2} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Priya Sharma" autoComplete="name" />
              </div>
            ) : null}

            <div>
              <label className="label" htmlFor="login-email">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                className="input"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                autoComplete="email"
              />
            </div>

            {mode !== "forgot" ? (
              <div>
                <label className="label" htmlFor="login-password">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  className="input"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                />
              </div>
            ) : null}

            <button type="submit" className="btn w-full" disabled={busy || !supabaseConfigured}>
              {busy ? "Please wait…" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
              {!busy ? <ArrowRight size={15} className="ml-1.5 inline -translate-y-px" /> : null}
            </button>
          </form>

          {/* ------------------------------------------------- demo panel */}
          {!supabaseConfigured ? (
            <div className="mt-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
              <div className="flex items-center gap-2">
                <KeyRound size={15} className="text-amber-600 dark:text-amber-400" />
                <p className="text-[13px] font-semibold text-amber-700 dark:text-amber-300">
                  Demo mode — Supabase not configured
                </p>
              </div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                No <code>VITE_SUPABASE_URL</code> detected, so authentication is disabled. Explore PulseDesk against
                simulated sample data (see the amber banner in the app).
              </p>
              <div className="mt-3">
                <label className="label" htmlFor="demo-role">
                  Sign in as
                </label>
                <select id="demo-role" className="input" value={demoRole} onChange={(e) => setDemoRole(e.target.value as UserRole)}>
                  {DEMO_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="mt-3 w-full rounded-md bg-amber-500 px-4 py-2 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
                onClick={() => {
                  enterDemo(demoRole);
                  navigate(ROLE_HOME_PATH[demoRole] ?? "/", { replace: true });
                }}
              >
                Enter demo ({demoRole})
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
