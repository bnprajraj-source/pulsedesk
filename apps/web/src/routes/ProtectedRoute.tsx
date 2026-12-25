import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import type { UserRole } from "@pulsedesk/shared/types";
import { ROLE_LABELS } from "@pulsedesk/shared/constants";
import { useAuth } from "../context/AuthContext";
import { ShieldAlert } from "lucide-react";
import { SkeletonCards } from "../components/common/Skeleton";

function BootSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="skeleton mb-6 h-6 w-48" />
      <SkeletonCards count={4} />
    </div>
  );
}

/** Gate: must have a Supabase session or an active demo session. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, profile, isDemo, loading } = useAuth();
  const location = useLocation();

  if (loading) return <BootSkeleton />;
  if (!isDemo && !session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (isDemo && !profile) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

/** Gate: professional access-denied card (never a blank screen). */
export function RequireRole({ roles, children }: { roles: UserRole[]; children: ReactNode }) {
  const { role, loading } = useAuth();

  if (loading) return <BootSkeleton />;
  if (role && roles.includes(role)) return <>{children}</>;

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <div className="card p-8 text-center">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10">
          <ShieldAlert size={22} className="text-red-500" />
        </span>
        <h1 className="mt-4 text-lg font-semibold">Access denied</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          Your account has the role <strong className="text-ink">{role ? ROLE_LABELS[role] ?? role : "Unknown"}</strong>, which
          does not have permission to view this page.
        </p>
        <p className="mt-1 text-[13px] text-muted">
          Required {roles.length > 1 ? "roles" : "role"}: {roles.map((r) => ROLE_LABELS[r] ?? r).join(", ")}.
        </p>
        <a href="/dashboard" className="btn mt-5 inline-block">
          Back to home
        </a>
      </div>
    </div>
  );
}
