import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, CheckCircle2, AlertTriangle, XCircle, Wrench, RefreshCw, LifeBuoy, LogIn } from "lucide-react";
import type { PublicComponentStatus, PublicStatus } from "@pulsedesk/shared/types";
import { api, errorMessage } from "../services/api";
import { formatDateTime, timeAgo } from "../utils/format";
import { IncidentStatusBadge, Pill } from "../components/common/Badge";
import type { PillTone } from "../components/common/Badge";
import { Skeleton } from "../components/common/Skeleton";

const COMPONENT_META: Record<PublicComponentStatus, { label: string; tone: PillTone; dot: string; icon: typeof CheckCircle2 }> = {
  operational: { label: "Operational", tone: "emerald", dot: "bg-emerald-500", icon: CheckCircle2 },
  degraded: { label: "Degraded performance", tone: "amber", dot: "bg-amber-500", icon: AlertTriangle },
  outage: { label: "Service outage", tone: "red", dot: "bg-red-500", icon: XCircle },
  maintenance: { label: "Under maintenance", tone: "blue", dot: "bg-blue-500", icon: Wrench },
};

const OVERALL_COPY: Record<PublicStatus["overall"], { title: string; tone: PillTone; bg: string; text: string; icon: typeof CheckCircle2 }> = {
  operational: {
    title: "All systems operational",
    tone: "emerald",
    bg: "border-emerald-500/30 bg-emerald-500/10",
    text: "text-emerald-600 dark:text-emerald-400",
    icon: CheckCircle2,
  },
  degraded: {
    title: "Some systems are experiencing issues",
    tone: "amber",
    bg: "border-amber-500/30 bg-amber-500/10",
    text: "text-amber-600 dark:text-amber-400",
    icon: AlertTriangle,
  },
  outage: {
    title: "Major service outage",
    tone: "red",
    bg: "border-red-500/30 bg-red-500/10",
    text: "text-red-600 dark:text-red-400",
    icon: XCircle,
  },
};

/** Public status page — no sign-in required. Shows only explicitly published data. */
export default function StatusPage() {
  const [status, setStatus] = useState<PublicStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await api.get<PublicStatus>("/api/public/status");
      setStatus(data);
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "Status information is temporarily unavailable"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const overall = status ? OVERALL_COPY[status.overall] : null;
  const OverallIcon = overall?.icon ?? Activity;

  return (
    <div className="min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <Link to="/status" className="flex items-center gap-2.5">
            <span className="logo-mark h-9 w-9 rounded-xl">
              <Activity size={19} />
            </span>
            <span className="font-display text-[17px] font-bold tracking-tight">PulseDesk Status</span>
          </Link>
          <div className="flex items-center gap-2 text-[13px]">
            <Link to="/portal" className="btn-ghost inline-flex items-center gap-1.5">
              <LifeBuoy size={14} /> Get help
            </Link>
            <Link to="/login" className="btn-ghost inline-flex items-center gap-1.5">
              <LogIn size={14} /> Staff sign in
            </Link>
            <button
              type="button"
              className="btn-ghost inline-flex items-center gap-1.5"
              onClick={() => void load()}
              aria-label="Refresh status"
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </header>

        {loading && !status ? (
          <div className="space-y-4">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-48 w-full rounded-xl" />
            <Skeleton className="h-32 w-full rounded-xl" />
          </div>
        ) : error && !status ? (
          <div className="card p-6 text-center">
            <h1 className="font-display text-lg font-bold">Status unavailable</h1>
            <p className="mt-2 text-[13px] text-muted">{error}</p>
            <button type="button" className="btn mt-4" onClick={() => void load()}>
              Try again
            </button>
          </div>
        ) : status && overall ? (
          <div className="space-y-6">
            <section className={`flex items-center gap-4 rounded-xl border p-5 ${overall.bg}`}>
              <OverallIcon size={30} className={overall.text} />
              <div className="min-w-0">
                <h1 className={`font-display text-xl font-bold ${overall.text}`}>{overall.title}</h1>
                <p className="mt-1 text-[12px] text-muted">
                  Last checked {timeAgo(status.generated_at)}
                  {error ? " · showing last known status" : ""}
                </p>
              </div>
            </section>

            {status.active_incidents.length > 0 ? (
              <section className="card p-5">
                <h2 className="mb-3 font-display text-[15px] font-bold">Active incidents</h2>
                <ul className="divide-y divide-line">
                  {status.active_incidents.map((incident) => (
                    <li key={incident.id} className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-medium text-ink">{incident.title}</p>
                        <p className="mt-0.5 text-[12px] text-muted">Started {formatDateTime(incident.started_at)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Pill label={incident.priority} tone={incident.priority === "Critical" ? "red" : "amber"} />
                        <IncidentStatusBadge status={incident.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section className="card p-5">
              <h2 className="mb-3 font-display text-[15px] font-bold">Components</h2>
              {status.components.length === 0 ? (
                <p className="text-[13px] text-muted">No public components are currently published.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {status.components.map((component) => {
                    const meta = COMPONENT_META[component.status];
                    return (
                      <li key={component.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-medium text-ink">{component.name}</p>
                          <p className="text-[11px] uppercase tracking-wide text-muted">{component.environment}</p>
                        </div>
                        <span className="inline-flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${meta.dot}`} aria-hidden="true" />
                          <Pill label={meta.label} tone={meta.tone} />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="card p-5">
              <h2 className="mb-3 font-display text-[15px] font-bold">Scheduled maintenance</h2>
              {status.upcoming_maintenance.length === 0 ? (
                <p className="text-[13px] text-muted">No scheduled maintenance.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {status.upcoming_maintenance.map((window) => (
                    <li key={window.id} className="py-3 first:pt-0 last:pb-0">
                      <p className="text-[13.5px] font-medium text-ink">{window.title}</p>
                      <p className="mt-0.5 text-[12px] text-muted">
                        {formatDateTime(window.starts_at)} → {formatDateTime(window.ends_at)}
                      </p>
                      {window.description ? (
                        <p className="mt-1 whitespace-pre-wrap text-[12.5px] text-muted">{window.description}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <p className="text-center text-[11px] text-muted">
              This page shows only information explicitly published by the PulseDesk team.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
