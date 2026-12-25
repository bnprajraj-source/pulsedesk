import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, CheckCircle2, MailWarning } from "lucide-react";
import { supabase } from "../../services/supabase";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";

/** Password recovery target: `supabase.auth.updateUser` from a recovery link. */
export default function ResetPassword() {
  const { session, isDemo, signOut } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // Demo mode has no credentials to reset.
  const client = supabase;
  if (isDemo || !client) {
    return (
      <Shell title="Password reset">
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-[13px] leading-relaxed text-muted">
          <p className="font-semibold text-amber-700 dark:text-amber-300">Demo mode</p>
          <p className="mt-1">You're exploring simulated data, so there is no password to reset.</p>
          <Link to="/login" className="mt-3 inline-block font-medium text-accent hover:underline">
            ← Back to sign in
          </Link>
        </div>
      </Shell>
    );
  }

  if (done && !session) {
    return (
      <Shell title="Password updated">
        <div className="text-center">
          <CheckCircle2 size={34} className="mx-auto text-emerald-500" />
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            Your password was updated successfully. Sign in with the new password to continue.
          </p>
          <Link to="/login" className="btn mt-4 inline-block">
            Go to sign in
          </Link>
        </div>
      </Shell>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const { error: updateError } = await client.auth.updateUser({ password });
      if (updateError) throw new Error(updateError.message);
      setDone(true);
      toast.success("Password updated");
      await signOut();
      navigate("/login", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the password");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title="Choose a new password">
      {session ? (
        <form className="space-y-4" onSubmit={(e) => void submit(e)}>
          <p className="text-[13px] leading-relaxed text-muted">
            You're signed in through a recovery link. Pick a new password for this account.
          </p>
          {error ? (
            <div role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-[13px] text-red-600 dark:text-red-400">
              {error}
            </div>
          ) : null}
          <div>
            <label className="label" htmlFor="reset-password">
              New password
            </label>
            <input
              id="reset-password"
              type="password"
              className="input"
              required
              minLength={6}
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
            />
          </div>
          <div>
            <label className="label" htmlFor="reset-confirm">
              Confirm password
            </label>
            <input
              id="reset-confirm"
              type="password"
              className="input"
              required
              minLength={6}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
            />
          </div>
          <button type="submit" className="btn w-full" disabled={busy}>
            {busy ? "Updating…" : "Update password"}
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border border-line bg-bg p-4">
            <MailWarning size={18} className="mt-0.5 shrink-0 text-amber-500" />
            <p className="text-[13px] leading-relaxed text-muted">
              This page only shows the password form when it's opened <strong className="text-ink">from the reset link</strong>{" "}
              in your email — the link carries a short-lived recovery session. Open the newest PulseDesk reset email on this
              device and click the link again.
            </p>
          </div>
          <p className="text-center text-[13px]">
            <Link to="/login" className="font-medium text-accent hover:underline">
              ← Back to sign in
            </Link>
          </p>
        </div>
      )}
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="hero-scene relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10 text-white">
      <div className="stars" aria-hidden="true" />
      <div className="stars stars-2" aria-hidden="true" />
      <div className="planet hidden sm:block" aria-hidden="true" style={{ width: 340, height: 340, right: -110, top: -120 }} />
      <div className="orb hidden sm:block" aria-hidden="true" style={{ width: 64, height: 64, left: "8%", bottom: "14%", animationDelay: "1.8s" }} />
      <div className="relative z-10 w-full max-w-md">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="logo-mark h-9 w-9 rounded-xl">
            <Activity size={18} />
          </span>
          <span className="font-display text-[15px] font-bold tracking-tight">PulseDesk</span>
        </div>
        <div className="glass rounded-3xl p-6">
          <h1 className="mb-4 font-display text-xl font-bold tracking-tight text-ink">{title}</h1>
          {children}
        </div>
      </div>
    </div>
  );
}
