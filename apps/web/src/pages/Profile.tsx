import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound, LogOut, Save, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { DEMO_MODE, errorMessage } from "../services/api";
import { PageHeader } from "../components/common/PageHeader";
import { Card, SectionTitle } from "../components/common/Card";
import { RoleBadge } from "../components/common/Badge";
import { SkeletonCards } from "../components/common/Skeleton";
import { formatDate, initials } from "../utils/format";

export default function Profile() {
  const { profile, role, updateProfile, sendPasswordReset, signOut } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name);
    setAvatarUrl(profile.avatar_url ?? "");
    setAvatarBroken(false);
    setFormError(null);
  }, [profile]);

  if (!profile) {
    return (
      <div>
        <PageHeader title="Profile" subtitle="Loading your account…" />
        <SkeletonCards count={3} />
      </div>
    );
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const name = fullName.trim();
    if (name.length < 2) {
      setFormError("Display name must be at least 2 characters.");
      return;
    }
    const url = avatarUrl.trim();
    if (url) {
      try {
        new URL(url);
      } catch {
        setFormError("Avatar URL must be a valid URL, for example https://…/avatar.png.");
        return;
      }
    }
    setFormError(null);
    setSaving(true);
    try {
      await updateProfile({ full_name: name, avatar_url: url || null });
      toast.success("Profile saved");
    } catch (error) {
      setFormError(errorMessage(error, "Could not save your profile"));
    } finally {
      setSaving(false);
    }
  };

  const onSendReset = async () => {
    setResetting(true);
    try {
      await sendPasswordReset(profile.email);
      toast.success(`Password reset link sent to ${profile.email}`);
    } catch (error) {
      toast.info(errorMessage(error, "Could not send the password reset email"));
    } finally {
      setResetting(false);
    }
  };

  const onSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      navigate("/login", { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  const showAvatar = avatarUrl.trim().length > 0 && !avatarBroken;

  return (
    <div>
      <PageHeader title="Profile" subtitle="Your account details, security and session controls." />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* ------------------------------------------------ personal details */}
        <Card className="lg:col-span-2">
          <SectionTitle>Personal details</SectionTitle>
          <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
            <div className="flex items-center gap-4">
              {showAvatar ? (
                <img
                  src={avatarUrl.trim()}
                  alt=""
                  className="h-14 w-14 shrink-0 rounded-full object-cover ring-1 ring-line"
                  onError={() => setAvatarBroken(true)}
                />
              ) : (
                <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent/15 text-lg font-semibold text-accent">
                  {initials(profile.full_name)}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold">{profile.full_name}</p>
                <p className="truncate text-[12px] text-muted">{profile.email}</p>
              </div>
            </div>

            {formError ? (
              <div
                role="alert"
                className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-600 dark:text-red-400"
              >
                {formError}
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="profile-name">
                  Display name
                </label>
                <input
                  id="profile-name"
                  className="input"
                  value={fullName}
                  maxLength={100}
                  onChange={(event) => setFullName(event.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="profile-avatar">
                  Avatar URL
                </label>
                <input
                  id="profile-avatar"
                  className="input"
                  value={avatarUrl}
                  placeholder="https://…/avatar.png"
                  onChange={(event) => setAvatarUrl(event.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button type="submit" className="btn inline-flex items-center gap-1.5" disabled={saving}>
                <Save size={14} /> {saving ? "Saving…" : "Save changes"}
              </button>
            </div>
          </form>
        </Card>

        {/* ------------------------------------------------------ account card */}
        <div className="space-y-4">
          <Card>
            <SectionTitle>Account</SectionTitle>
            <dl className="space-y-3 text-[13px]">
              <div>
                <dt className="caps">Email</dt>
                <dd className="mt-1 break-all">{profile.email}</dd>
              </div>
              <div>
                <dt className="caps">Role</dt>
                <dd className="mt-1.5">
                  {role ? <RoleBadge role={role} /> : <span className="text-muted">Unknown</span>}
                </dd>
              </div>
              <div>
                <dt className="caps">Status</dt>
                <dd className="mt-1.5">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                      profile.is_active ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${profile.is_active ? "bg-emerald-500" : "bg-red-500"}`}
                    />
                    {profile.is_active ? "Active" : "Deactivated"}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="caps">Member since</dt>
                <dd className="mt-1">{formatDate(profile.created_at)}</dd>
              </div>
            </dl>
          </Card>

          <Card>
            <SectionTitle>Security</SectionTitle>
            <p className="text-[13px] leading-relaxed text-muted">
              {DEMO_MODE
                ? "Password management is unavailable in demo mode — demo sessions have no password."
                : "We'll email you a secure link to choose a new password. The link expires after 15 minutes."}
            </p>
            <button
              type="button"
              className="btn-ghost mt-3 inline-flex w-full items-center justify-center gap-1.5"
              onClick={() => void onSendReset()}
              disabled={DEMO_MODE || resetting}
            >
              <KeyRound size={14} />
              {resetting ? "Sending…" : "Email password reset link"}
            </button>
          </Card>

          <Card>
            <SectionTitle>Session</SectionTitle>
            <p className="text-[13px] leading-relaxed text-muted">
              Signed in as <span className="font-medium text-ink">{profile.email}</span>. Signing out clears this
              session on this device.
            </p>
            <button
              type="button"
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2 font-medium text-red-600 transition-colors hover:bg-red-500/15 disabled:opacity-50 dark:text-red-400"
              onClick={() => void onSignOut()}
              disabled={signingOut}
            >
              <LogOut size={14} /> {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </Card>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted">
            <ShieldCheck size={13} /> PulseDesk · IT Service Desk &amp; Observability
          </p>
        </div>
      </div>
    </div>
  );
}
