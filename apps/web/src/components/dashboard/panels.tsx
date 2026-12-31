import type { LucideIcon } from "lucide-react";
import type { Alert, AuditLog, Incident, Server } from "@pulsedesk/shared/types";
import {
  Activity,
  Bell,
  CalendarClock,
  Server as ServerIcon,
  ShieldCheck,
  Siren,
  Ticket,
  UserRound,
} from "lucide-react";
import { TrendLine } from "../charts/Charts";
import type { ChartSeries } from "../charts/Charts";
import { AlertStatusBadge, IncidentStatusBadge, SeverityBadge } from "../common/Badge";
import { ErrorState } from "../common/ErrorState";
import { Skeleton } from "../common/Skeleton";
import { pct, timeAgo } from "../../utils/format";
import { ChartSkeleton, PanelEmpty } from "./ui";

/* -------------------------------------------------------------------------- */
/*  Trend chart                                                               */
/* -------------------------------------------------------------------------- */

interface TrendChartProps {
  rows: Array<Record<string, string | number>>;
  series: ChartSeries[];
  height?: number;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyHint?: string;
}

/** Area trend with a hand-rolled legend that also shows series totals. */
export function TrendChart({
  rows,
  series,
  height = 260,
  loading = false,
  error,
  onRetry,
  emptyTitle = "No activity in this range",
  emptyHint = "New tickets and resolutions will be plotted here as they happen.",
}: TrendChartProps) {
  if (loading) return <ChartSkeleton height={height} />;
  if (error) return <ErrorState error={error} onRetry={onRetry} title="Couldn't load trend data" compact />;

  const hasData = rows.some((row) => series.some((s) => Number(row[s.key] ?? 0) > 0));
  if (!hasData) return <PanelEmpty icon={Activity} title={emptyTitle} hint={emptyHint} />;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {series.map((s) => {
          const total = rows.reduce((sum, row) => sum + (Number(row[s.key]) || 0), 0);
          return (
            <span key={s.key} className="inline-flex items-center gap-2 text-[12px] text-muted">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} aria-hidden="true" />
              {s.name}
              <span className="font-semibold tabular-nums text-ink/90">{total}</span>
            </span>
          );
        })}
      </div>
      <TrendLine data={rows} xKey="bucket" series={series} height={height} area />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Horizontal breakdown bars                                                 */
/* -------------------------------------------------------------------------- */

export interface BreakdownItem {
  label: string;
  value: number;
  color: string;
}

interface BreakdownBarsProps {
  items: BreakdownItem[];
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyHint?: string;
  /** Optional denominator (defaults to the sum of item values). */
  total?: number;
}

/** Ranked horizontal bars used for priority, category and workload mixes. */
export function BreakdownBars({
  items,
  loading = false,
  error,
  onRetry,
  emptyTitle = "Nothing to show yet",
  emptyHint = "Data will appear here once tickets are recorded.",
  total: totalOverride,
}: BreakdownBarsProps) {
  if (loading) {
    return (
      <div className="space-y-4" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i}>
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-3 w-10" />
            </div>
            <Skeleton className="mt-2 h-1.5 w-full" />
          </div>
        ))}
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={onRetry} title="Couldn't load breakdown" compact />;

  const computedTotal = items.reduce((sum, item) => sum + item.value, 0);
  const total = totalOverride ?? computedTotal;
  if (computedTotal === 0) return <PanelEmpty icon={Activity} title={emptyTitle} hint={emptyHint} />;

  return (
    <ul className="space-y-3.5">
      {items.map((item) => {
        const share = total > 0 ? Math.round((item.value / total) * 1000) / 10 : 0;
        return (
          <li key={item.label}>
            <div className="flex items-center justify-between gap-3 text-[12.5px]">
              <span className="flex min-w-0 items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
                <span className="truncate font-medium text-ink/85">{item.label}</span>
              </span>
              <span className="shrink-0 tabular-nums text-muted">
                <span className="font-semibold text-ink/90">{item.value}</span>
                <span className="ml-1.5 text-[11.5px]">{share}%</span>
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface2" role="presentation">
              <div
                className="h-full rounded-full transition-[width] duration-700 ease-out"
                style={{
                  width: `${Math.max(item.value > 0 ? 3 : 0, Math.min(100, share))}%`,
                  backgroundColor: item.color,
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* -------------------------------------------------------------------------- */
/*  SLA compliance ring                                                       */
/* -------------------------------------------------------------------------- */

/** Circular progress ring for SLA compliance. `value` is 0–100 or null when unmeasured. */
export function ComplianceGauge({
  value,
  label = "SLA met",
  size = 152,
}: {
  value: number | null;
  label?: string;
  size?: number;
}) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const clamped = value === null ? 0 : Math.max(0, Math.min(100, value));
  const offset = circumference * (1 - clamped / 100);
  const tone = value === null ? "#94A3B8" : value >= 95 ? "#34D399" : value >= 85 ? "#FBBF24" : "#FB7185";

  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90" role="img" aria-label={`${label}: ${value === null ? "not available" : `${Math.round(value)}%`}`}>
        <circle cx="64" cy="64" r={radius} fill="none" stroke="rgb(var(--line) / 0.55)" strokeWidth="10" />
        <circle
          cx="64"
          cy="64"
          r={radius}
          fill="none"
          stroke={tone}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
          style={{ filter: `drop-shadow(0 0 6px ${tone}55)` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-[27px] font-semibold leading-none tracking-tight tabular-nums">
          {value === null ? "—" : `${Math.round(value)}%`}
        </span>
        <span className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.13em] text-muted">{label}</span>
      </div>
    </div>
  );
}

/** Compact label/value row used inside summary panels. */
export function StatRow({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "good" | "warn" | "bad";
}) {
  const toneClass =
    tone === "good"
      ? "text-emerald-600 dark:text-emerald-400"
      : tone === "warn"
        ? "text-amber-600 dark:text-amber-400"
        : tone === "bad"
          ? "text-red-600 dark:text-red-400"
          : "text-ink";
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <dt className="truncate text-[12.5px] text-muted">{label}</dt>
        {hint ? <dd className="mt-0.5 truncate text-[11px] text-muted/80">{hint}</dd> : null}
      </div>
      <dd className={`shrink-0 text-[13px] font-semibold tabular-nums ${toneClass}`}>{value}</dd>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Audit activity feed                                                       */
/* -------------------------------------------------------------------------- */

const ENTITY_META: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  ticket: { label: "ticket", icon: Ticket, tone: "bg-sky-500/10 text-sky-500 dark:text-sky-400" },
  server: { label: "server", icon: ServerIcon, tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  incident: { label: "incident", icon: Siren, tone: "bg-red-500/10 text-red-500 dark:text-red-400" },
  alert: { label: "alert", icon: Bell, tone: "bg-amber-500/10 text-amber-500 dark:text-amber-400" },
  profile: { label: "user", icon: UserRound, tone: "bg-accent/10 text-accent" },
  user: { label: "user", icon: UserRound, tone: "bg-accent/10 text-accent" },
  sla_policy: { label: "SLA policy", icon: ShieldCheck, tone: "bg-amber-500/10 text-amber-500 dark:text-amber-400" },
  sla: { label: "SLA policy", icon: ShieldCheck, tone: "bg-amber-500/10 text-amber-500 dark:text-amber-400" },
  maintenance_window: { label: "maintenance window", icon: CalendarClock, tone: "bg-accent/10 text-accent" },
};
const DEFAULT_ENTITY = { label: "record", icon: Activity, tone: "bg-surface2 text-muted" };

const VERBS: Record<string, string> = {
  create: "created",
  update: "updated",
  delete: "deleted",
  assign: "assigned",
  acknowledge: "acknowledged",
  acknowledge_assignment: "accepted the assignment for",
  escalate: "escalated",
  resolve: "resolved",
  login: "signed in to",
  logout: "signed out of",
  archive: "archived",
  restore: "restored",
  invite: "invited",
  read: "read",
  comment: "commented on",
  feedback: "left feedback on",
};

function describeAction(action: string): string {
  const [verbKey] = action.split(".");
  return VERBS[verbKey] ?? action.replace(/[._]/g, " ");
}

interface ActivityFeedProps {
  items: AuditLog[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  limit?: number;
}

/** Audit-log stream rendered as a readable activity timeline. */
export function ActivityFeed({ items, loading, error, onRetry, limit = 6 }: ActivityFeedProps) {
  if (loading) {
    return (
      <div className="space-y-3" aria-hidden="true">
        {Array.from({ length: Math.min(limit, 5) }, (_, i) => (
          <div key={i} className="flex items-start gap-3">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-3/4" />
              <Skeleton className="h-2.5 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={onRetry} title="Couldn't load activity" compact />;

  const shown = items.slice(0, limit);
  if (shown.length === 0) {
    return (
      <PanelEmpty
        icon={Activity}
        title="No activity recorded"
        hint="Changes to tickets, servers and users will appear here as your team works."
      />
    );
  }

  return (
    <ul className="-mx-1 space-y-0.5">
      {shown.map((entry) => {
        const meta = ENTITY_META[entry.entity_type] ?? DEFAULT_ENTITY;
        const Icon = meta.icon;
        return (
          <li key={entry.id} className="flex items-start gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface2/60">
            <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.tone}`}>
              <Icon size={14} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] leading-snug text-ink/90">
                <span className="font-semibold">{entry.actor?.full_name ?? "System"}</span>{" "}
                <span className="text-muted">{describeAction(entry.action)}</span>{" "}
                <span className="text-ink/80">a {meta.label}</span>
              </p>
              <p className="mt-0.5 truncate text-[11px] text-muted">
                {entry.action.replace(/[._]/g, " ")} · {timeAgo(entry.created_at)}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* -------------------------------------------------------------------------- */
/*  Alert list                                                                */
/* -------------------------------------------------------------------------- */

interface AlertsMiniListProps {
  alerts: Alert[];
  loading: boolean;
  error?: unknown;
  limit?: number;
}

/** Compact open-alert list with severity + triage state. */
export function AlertsMiniList({ alerts, loading, error, limit = 4 }: AlertsMiniListProps) {
  if (loading) {
    return (
      <div className="space-y-2.5" aria-hidden="true">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="rounded-xl border border-line/50 p-3">
            <div className="flex gap-2">
              <Skeleton className="h-4 w-14 rounded-full" />
              <Skeleton className="h-4 w-16 rounded-full" />
              <Skeleton className="ml-auto h-3 w-10" />
            </div>
            <Skeleton className="mt-2.5 h-3 w-4/5" />
          </div>
        ))}
      </div>
    );
  }
  if (error) return <ErrorState error={error} title="Couldn't load alerts" compact />;

  const shown = alerts.slice(0, limit);
  if (shown.length === 0) {
    return (
      <PanelEmpty
        icon={ShieldCheck}
        title="No open alerts"
        hint="Thresholds and health checks are all within normal range right now."
      />
    );
  }

  return (
    <ul className="space-y-2.5">
      {shown.map((alert) => (
        <li
          key={alert.id}
          className="rounded-xl border border-line/50 bg-surface2/30 p-3 transition-colors hover:border-accent/30 hover:bg-surface2/60"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <SeverityBadge severity={alert.severity} />
            <AlertStatusBadge status={alert.status} />
            <span className="ml-auto text-[11px] text-muted">{timeAgo(alert.opened_at)}</span>
          </div>
          <p className="mt-2 line-clamp-2 text-[12.5px] font-medium leading-snug text-ink/90">{alert.message}</p>
          <p className="mt-1 truncate text-[11.5px] text-muted">
            {alert.server?.name ?? "Platform"} · {alert.alert_type.replace(/_/g, " ").toLowerCase()}
          </p>
        </li>
      ))}
    </ul>
  );
}

/* -------------------------------------------------------------------------- */
/*  Incident list                                                             */
/* -------------------------------------------------------------------------- */

interface IncidentsMiniListProps {
  incidents: Incident[];
  loading: boolean;
  error?: unknown;
  limit?: number;
}

/** Compact list of active (non-resolved) incidents. */
export function IncidentsMiniList({ incidents, loading, error, limit = 4 }: IncidentsMiniListProps) {
  if (loading) {
    return (
      <div className="space-y-2.5" aria-hidden="true">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 rounded-xl border border-line/50 p-3">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-2.5 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (error) return <ErrorState error={error} title="Couldn't load incidents" compact />;

  const active = incidents.filter((incident) => incident.status !== "Resolved" && incident.status !== "Closed");
  if (active.length === 0) {
    return (
      <PanelEmpty
        icon={Siren}
        title="No active incidents"
        hint="Everything is operating within normal parameters — new incidents will appear here."
      />
    );
  }

  return (
    <ul className="space-y-2.5">
      {active.slice(0, limit).map((incident) => {
        const dot =
          incident.priority === "Critical" || incident.priority === "High"
            ? "bg-red-400"
            : incident.priority === "Medium"
              ? "bg-amber-400"
              : "bg-sky-400";
        return (
          <li
            key={incident.id}
            className="flex items-center gap-3 rounded-xl border border-line/50 bg-surface2/30 px-3 py-2.5 transition-colors hover:border-accent/30 hover:bg-surface2/60"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-500/10 text-red-500 dark:text-red-400">
              <Siren size={14} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-medium text-ink/90">{incident.title}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted">
                <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
                {incident.priority} · opened {timeAgo(incident.started_at ?? incident.created_at)}
              </p>
            </div>
            <IncidentStatusBadge status={incident.status} />
          </li>
        );
      })}
    </ul>
  );
}

/* -------------------------------------------------------------------------- */
/*  Server health                                                             */
/* -------------------------------------------------------------------------- */

export interface ServerUptimeRow {
  server_id: string;
  uptime_percent: number | null;
}

interface ServerHealthListProps {
  servers: Server[];
  uptimeRows?: ServerUptimeRow[];
  loading: boolean;
  error?: unknown;
  limit?: number;
}

/** Compact server inventory with live availability and CPU load. */
export function ServerHealthList({ servers, uptimeRows = [], loading, error, limit = 5 }: ServerHealthListProps) {
  if (loading && servers.length === 0) {
    return (
      <div className="space-y-2.5" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 rounded-xl border border-line/50 px-3 py-3">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-2.5 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (error && servers.length === 0) {
    return <ErrorState error={error} title="Couldn't load servers" compact />;
  }

  if (servers.length === 0) {
    return (
      <PanelEmpty
        icon={ServerIcon}
        title="No servers registered"
        hint="Register servers in the admin console or monitoring page to start collecting health metrics."
      />
    );
  }

  const uptimeById = new Map(uptimeRows.map((row) => [row.server_id, row.uptime_percent]));

  return (
    <ul className="space-y-2.5">
      {servers.slice(0, limit).map((server) => {
        const metric = server.latest_metric ?? null;
        const available = metric?.is_available ?? null;
        const dot =
          available === null ? "bg-slate-400" : available ? "bg-emerald-400" : "bg-red-400";
        const uptime = uptimeById.get(server.id);
        return (
          <li
            key={server.id}
            className="flex items-center gap-3 rounded-xl border border-line/50 bg-surface2/30 px-3 py-2.5 transition-colors hover:border-accent/30 hover:bg-surface2/60"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface text-muted ring-1 ring-inset ring-line/70">
              <ServerIcon size={14} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 truncate text-[12.5px] font-medium text-ink/90">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
                <span className="truncate">{server.name}</span>
              </p>
              <p className="mt-0.5 truncate text-[11.5px] text-muted">
                {server.environment} · {server.hostname}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[12px] font-semibold tabular-nums text-ink/90">
                {metric ? pct(metric.cpu_percent, 0) : "—"}
                <span className="ml-1 text-[10.5px] font-normal text-muted">CPU</span>
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                {uptime !== undefined && uptime !== null ? `${pct(uptime, 1)} uptime` : "No uptime data"}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* -------------------------------------------------------------------------- */
/*  Quick actions                                                             */
/* -------------------------------------------------------------------------- */

export interface QuickAction {
  label: string;
  hint: string;
  icon: LucideIcon;
  onClick: () => void;
  primary?: boolean;
}

/** Two-column grid of navigation shortcuts. */
export function QuickActions({ actions }: { actions: QuickAction[] }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          onClick={action.onClick}
          className={`group flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition-all duration-200 hover:-translate-y-0.5 ${
            action.primary
              ? "border-accent/30 bg-accent/[0.07] hover:border-accent/60 hover:bg-accent/10"
              : "border-line/60 bg-surface2/40 hover:border-accent/40 hover:bg-surface2/80"
          }`}
        >
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-105 ${
              action.primary
                ? "bg-accent text-white shadow-[0_8px_20px_-8px_rgb(139_92_246/0.8)]"
                : "bg-surface text-muted ring-1 ring-inset ring-line/70 group-hover:text-accent"
            }`}
          >
            <action.icon size={15} />
          </span>
          <span className="w-full">
            <span className="block truncate text-[12.5px] font-semibold text-ink">{action.label}</span>
            <span className="mt-0.5 line-clamp-2 block text-[11px] leading-snug text-muted">{action.hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
