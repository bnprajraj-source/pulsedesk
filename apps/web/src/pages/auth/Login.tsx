import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Activity, ArrowRight, Eye, EyeOff, KeyRound, MonitorSmartphone, Server, ShieldCheck, Ticket } from "lucide-react";
import type { UserRole } from "@pulsedesk/shared/types";
import { ROLE_HOME_PATH, USER_ROLES } from "@pulsedesk/shared/constants";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { DEMO_MODE_ENABLED, supabase } from "../../services/supabase";
import { Modal } from "../../components/common/Modal";

type Mode = "signin" | "signup" | "forgot";

const MODE_TABS: Array<{ id: Mode; label: string }> = [
  { id: "signin", label: "Sign in" },
  { id: "signup", label: "Create account" },
  { id: "forgot", label: "Forgot password" },
];

const FEATURES = [
  {
    icon: Ticket,
    text: "SLA ticketing with audit trail",
    title: "SLA Ticketing",
    description: "Create and assign support tickets, track priority and status, and keep a complete audit trail of every action.",
  },
  {
    icon: Server,
    text: "Live server health & metrics",
    title: "Live Infrastructure",
    description: "Monitor CPU, memory, disk, availability, response time, and server uptime from one operational view.",
  },
  {
    icon: ShieldCheck,
    text: "Alert triage & incidents",
    title: "Alert Triage",
    description: "Acknowledge threshold alerts, escalate critical issues, declare incidents, and coordinate investigation.",
  },
  {
    icon: MonitorSmartphone,
    text: "Realtime updates — no refresh",
    title: "Realtime Operations",
    description: "Receive live socket updates for tickets, incidents, alerts, metrics, and notifications across connected devices.",
  },
];

const STATS = [
  { value: "12K+", label: "events monitored daily" },
  { value: "99.98%", label: "probe uptime" },
  { value: "<50ms", label: "realtime push" },
];

const DEMO_ROLES: UserRole[] = [...USER_ROLES];

export default function Login() {
  const { signIn, signUp, sendPasswordReset, enterDemo, session, isDemo, role, loading } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState<Mode>("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem("pulsedesk.remembered-email") ?? "";
    } catch {
      return "";
    }
  });
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberEmail, setRememberEmail] = useState(() => {
    try {
      return localStorage.getItem("pulsedesk.remembered-email") !== null;
    } catch {
      return false;
    }
  });
  const [demoRole, setDemoRole] = useState<UserRole>("ADMIN");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [activeFeature, setActiveFeature] = useState<(typeof FEATURES)[number] | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const authCardRef = useRef<HTMLDivElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);

  // Already signed in (or demo active) → role landing page.
  if (!loading && (session || isDemo)) return <Navigate to={role ? ROLE_HOME_PATH[role] ?? "/dashboard" : "/dashboard"} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      if (mode === "signin") {
        await signIn(email.trim(), password);
        try {
          if (rememberEmail) localStorage.setItem("pulsedesk.remembered-email", email.trim());
          else localStorage.removeItem("pulsedesk.remembered-email");
        } catch {
          // Login should remain usable if browser storage is unavailable.
        }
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

  const openAuthMode = (nextMode: Mode) => {
    setMode(nextMode);
    setError(null);
    setSuccess(null);
    window.requestAnimationFrame(() => {
      authCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      emailInputRef.current?.focus({ preventScroll: true });
    });
  };

  return (
    <div className="hero-scene relative min-h-screen overflow-hidden">
      <header className="absolute inset-x-0 top-0 z-20 mx-auto flex h-20 w-full max-w-6xl items-center px-6">
        <div className="flex items-center gap-2.5 text-white">
          <span className="logo-mark h-9 w-9 rounded-xl">
            <Activity size={19} />
          </span>
          <span className="font-display text-lg font-bold tracking-tight">PulseDesk</span>
        </div>
        <div className="ml-auto hidden items-center gap-2 sm:flex">
          <button
            type="button"
            className="mr-2 inline-flex items-center gap-2 rounded-full px-2 py-1 text-[12px] font-medium text-violet-100/80 transition-colors hover:bg-white/10 hover:text-white"
            onClick={() => setStatusOpen(true)}
            aria-label="View platform status"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            All systems operational
          </button>
          <button
            type="button"
            className="rounded-full border border-white/20 bg-white/10 px-4 py-2 text-[12px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/15"
            onClick={() => openAuthMode("signin")}
          >
            Sign in
          </button>
          <button
            type="button"
            className="btn px-4 py-2"
            onClick={() => openAuthMode("signup")}
          >
            Create account
          </button>
        </div>
      </header>

      {/* ------------------------------------------------------ cosmic scene */}
      <div className="stars" aria-hidden="true" />
      <div className="stars stars-2" aria-hidden="true" />
      <div
        className="planet hidden sm:block"
        aria-hidden="true"
        style={{ width: 380, height: 380, right: -120, top: -140 }}
      />
      <div className="orb hidden sm:block" aria-hidden="true" style={{ width: 84, height: 84, left: "7%", top: "13%", animationDelay: "1.4s" }} />
      <div className="orb hidden md:block" aria-hidden="true" style={{ width: 62, height: 62, right: "16%", bottom: "12%", animationDelay: "2.4s" }} />
      <div className="orb hidden lg:block" aria-hidden="true" style={{ width: 42, height: 42, left: "46%", top: "74%", animationDelay: "3.1s" }} />
      <div
        className="absolute inset-x-0 bottom-0 h-56"
        aria-hidden="true"
        style={{ background: "linear-gradient(180deg, transparent, rgb(63 18 110 / 0.85))" }}
      />

      {/* floating status chip near the planet */}
      <div
        className="chip absolute right-8 top-40 z-10 hidden animate-float xl:flex"
        style={{ animationDelay: "1s" }}
        aria-hidden="true"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-400" style={{ boxShadow: "0 0 10px rgb(52 211 153 / 0.95)" }} />
        All systems nominal
      </div>

      {/* ---------------------------------------------------------- content */}
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-center gap-10 px-6 py-12 lg:grid lg:grid-cols-[1.05fr_.95fr] lg:items-center lg:gap-16">
        {/* ------------------------------------------------------ branding */}
        <div className="text-white">
          <div className="flex items-center gap-2.5">
            <span className="logo-mark h-9 w-9 rounded-xl">
              <Activity size={19} />
            </span>
            <span className="font-display text-lg font-bold tracking-tight">PulseDesk</span>
          </div>

          <div className="mt-7 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-violet-100 backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400" style={{ boxShadow: "0 0 8px rgb(232 121 249 / 0.95)" }} />
            Shape the future of ops
          </div>

          <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl xl:text-6xl">
            Built for the
            <span
              className="block bg-clip-text text-transparent"
              style={{ backgroundImage: "linear-gradient(100deg, #f5d0fe 0%, #e879f9 45%, #a78bfa 100%)" }}
            >
              Next Generation
            </span>
            of IT operations
          </h1>

          <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-violet-100/75">
            Tickets, SLAs, live server metrics, threshold alerting and incident response — one cinematic console that
            gives your team answers before the phone rings.
          </p>

          <ul className="mt-7 flex flex-wrap gap-2.5">
            {FEATURES.map((feature) => (
              <li
                key={feature.text}
                className=""
              >
                <button
                  type="button"
                  onClick={() => setActiveFeature(feature)}
                  className="flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-[12.5px] text-violet-50/90 backdrop-blur-md transition-all hover:border-fuchsia-300/50 hover:bg-white/15 focus-visible:outline-white"
                  aria-label={`Learn more about ${feature.title}`}
                >
                  <feature.icon size={14} className="text-fuchsia-300" />
                  {feature.text}
                </button>
              </li>
            ))}
          </ul>

          {/* floating stat cards */}
          <div className="mt-8 flex flex-wrap gap-3">
            {STATS.map((stat, i) => (
              <div
                key={stat.label}
                className="chip animate-float flex-col items-start gap-1 px-4 py-3"
                style={{ animationDelay: `${i * 1.3}s` }}
              >
                <span className="font-display text-lg font-bold leading-none">{stat.value}</span>
                <span className="text-[11px] text-violet-200/75">{stat.label}</span>
              </div>
            ))}
          </div>

          <p className="mt-8 hidden text-xs text-violet-200/50 lg:block">
            BTech capstone project — PulseDesk v1.0
          </p>
        </div>

        {/* ----------------------------------------------------------- form */}
        <div className="w-full">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <span className="logo-mark h-8 w-8 rounded-lg">
              <Activity size={17} />
            </span>
            <span className="font-display text-[15px] font-bold">PulseDesk</span>
          </div>

          <div ref={authCardRef} className="glass rounded-3xl p-6 sm:p-8">
            <h1 className="font-display text-xl font-bold tracking-tight text-ink">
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
            <div
              className="mt-5 flex gap-1 rounded-full border border-line/80 bg-bg/40 p-1 backdrop-blur"
              role="tablist"
              aria-label="Authentication modes"
            >
              {MODE_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === tab.id}
                  onClick={() => openAuthMode(tab.id)}
                  className={`flex-1 rounded-full px-2 py-1.5 text-[13px] font-semibold transition-all ${
                    mode === tab.id
                      ? "bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-glow"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <form className="mt-5 space-y-4" onSubmit={(e) => void submit(e)}>
              {error ? (
                <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-[13px] text-red-600 dark:text-red-400">
                  {error}
                </div>
              ) : null}
              {success ? (
                <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-[13px] text-emerald-600 dark:text-emerald-400">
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
                  ref={emailInputRef}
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
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      className="input pr-10"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete={mode === "signin" ? "current-password" : "new-password"}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted transition-colors hover:text-ink"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              ) : null}

              {mode === "signin" ? (
                <label className="flex items-center gap-2 text-[12px] text-muted">
                  <input
                    type="checkbox"
                    checked={rememberEmail}
                    onChange={(event) => setRememberEmail(event.target.checked)}
                    className="h-4 w-4 rounded border-line accent-accent"
                  />
                  Remember my email
                </label>
              ) : null}

              <button type="submit" className="btn w-full" disabled={busy || !supabaseConfigured}>
                {busy ? "Please wait…" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
                {!busy ? <ArrowRight size={15} className="ml-1.5 inline -translate-y-px" /> : null}
              </button>
            </form>

            {/* ------------------------------------------------- demo panel */}
            {!supabaseConfigured && DEMO_MODE_ENABLED ? (
              <div className="mt-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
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
                  className="mt-3 w-full rounded-full bg-amber-500 px-4 py-2 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
                  onClick={() => {
                    enterDemo(demoRole);
                    navigate(ROLE_HOME_PATH[demoRole] ?? "/dashboard", { replace: true });
                  }}
                >
                  Enter demo ({demoRole})
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      <Modal
        open={activeFeature !== null}
        onClose={() => setActiveFeature(null)}
        title={activeFeature?.title ?? "PulseDesk feature"}
        width="max-w-md"
        footer={
          <button type="button" className="btn" onClick={() => setActiveFeature(null)}>
            Got it
          </button>
        }
      >
        {activeFeature ? (
          <div className="flex gap-3">
            <span className="logo-mark h-10 w-10 shrink-0 rounded-xl">
              <activeFeature.icon size={18} />
            </span>
            <p className="text-[13px] leading-relaxed text-muted">{activeFeature.description}</p>
          </div>
        ) : null}
      </Modal>
      <Modal
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        title="Platform status"
        width="max-w-md"
        footer={
          <button type="button" className="btn" onClick={() => setStatusOpen(false)}>
            Close
          </button>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3">
            <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
            <div>
              <p className="text-[13px] font-semibold text-ink">PulseDesk sign-in page is available</p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted">You can sign in or create an account from this page.</p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-xl border border-line bg-bg/50 p-3">
            <Server size={16} className="mt-0.5 shrink-0 text-accent" />
            <div>
              <p className="text-[13px] font-semibold text-ink">Live infrastructure health</p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted">
                Server availability and metrics are shown in Monitoring after sign-in. Demo mode uses simulated sample data.
              </p>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
