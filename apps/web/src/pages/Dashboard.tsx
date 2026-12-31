import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  CircleCheck,
  Clock,
  Gauge,
  Globe,
  Hourglass,
  Inbox,
  LifeBuoy,
  MessageSquare,
  Plus,
  RefreshCw,
  Server as ServerIcon,
  ShieldCheck,
  Siren,
  Sparkles,
  Ticket as TicketIcon,
  Timer,
  Users,
} from "lucide-react";
import type {
  Alert,
  AnalyticsOverview,
  AuditLog,
  EngineerPerformanceRow,
  Incident,
  Notification,
  Paginated,
  Server,
  Ticket,
  TicketPriority,
  TicketStats,
  TicketStatus,
  TrendPoint,
  UserRole,
} from "@pulsedesk/shared/types";
import { ROLE_LABELS } from "@pulsedesk/shared/constants";
import type { ChartSeries } from "../components/charts/Charts";
import { DonutChart } from "../components/charts/Charts";
import { ErrorState } from "../components/common/ErrorState";
import { Skeleton } from "../components/common/Skeleton";
import {
  ActivityFeed,
  AlertsMiniList,
  BreakdownBars,
  ComplianceGauge,
  IncidentsMiniList,
  QuickActions,
  ServerHealthList,
  StatRow,
  TrendChart,
} from "../components/dashboard/panels";
import type { BreakdownItem, QuickAction } from "../components/dashboard/panels";
import { RecentTicketsTable } from "../components/dashboard/RecentTicketsTable";
import {
  DemoNotice,
  KpiCard,
  Panel,
  PanelEmpty,
  PanelLink,
  PanelSkeleton,
} from "../components/dashboard/ui";
import type { KpiTone } from "../components/dashboard/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useApi } from "../hooks/useApi";
import { useRefreshBus } from "../hooks/useSocket";
import { api } from "../services/api";
import type { QueryParams } from "../services/api";
import { pct, timeAgo } from "../utils/format";

/* -------------------------------------------------------------------------- */
/*  Local API shapes                                                          */
/* -------------------------------------------------------------------------- */

interface AdminStats {
  total: number;
  active: number;
  by_role: Record<UserRole, number>;
}

interface AlertStats {
  daily: TrendPoint[];
  total: number;
}

interface InfrastructureRow {
  server_id: string;
  uptime_percent: number | null;
}

/* -------------------------------------------------------------------------- */
/*  Static palette + copy                                                     */
/* -------------------------------------------------------------------------- */

const STATUS_ORDER: TicketStatus[] = ["Open", "In Progress", "Pending", "Resolved", "Closed"];

const EMPTY_COUNTS: Record<TicketStatus, number> = {
  Open: 0,
  "In Progress": 0,
  Pending: 0,
  Resolved: 0,
  Closed: 0,
};

const STATUS_META: Array<{ status: TicketStatus; label: string; icon: LucideIcon; tone: KpiTone }> = [
  { status: "Open", label: "Open", icon: Inbox, tone: "sky" },
  { status: "In Progress", label: "In Progress", icon: Timer, tone: "violet" },
  { status: "Pending", label: "Pending", icon: Hourglass, tone: "amber" },
  { status: "Resolved", label: "Resolved", icon: CircleCheck, tone: "emerald" },
  { status: "Closed", label: "Closed", icon: ShieldCheck, tone: "slate" },
];

const STATUS_COLORS: Record<TicketStatus, string> = {
  Open: "#38bdf8",
  "In Progress": "#8b5cf6",
  Pending: "#fbbf24",
  Resolved: "#34d399",
  Closed: "#94a3b8",
};

const PRIORITY_ORDER: TicketPriority[] = ["Critical", "High", "Medium", "Low"];

const PRIORITY_COLORS: Record<TicketPriority, string> = {
  Critical: "#f87171",
  High: "#fbbf24",
  Medium: "#60a5fa",
  Low: "#94a3b8",
};

const CATEGORY_COLORS = ["#8b5cf6", "#38bdf8", "#34d399", "#fbbf24", "#fb7185", "#a78bfa"];

const TREND_SERIES: ChartSeries[] = [
  { key: "created", name: "Created", color: "#8b5cf6" },
  { key: "resolved", name: "Resolved", color: "#34d399" },
];

const ROLE_ORDER: UserRole[] = ["ADMIN", "ENGINEER", "EMPLOYEE", "VIEWER"];

const EMPLOYEE_HINTS: Record<TicketStatus, string> = {
  Open: "Awaiting triage",
  "In Progress": "Support is on it",
  Pending: "Waiting on you",
  Resolved: "Confirm or reopen",
  Closed: "Completed & archived",
};

const TEAM_HINTS: Record<TicketStatus, string> = {
  Open: "Awaiting first response",
  "In Progress": "Actively being worked",
  Pending: "Waiting on requester",
  Resolved: "Awaiting closure",
  Closed: "Completed & archived",
};

/* -------------------------------------------------------------------------- */
/*  Pure helpers                                                              */
/* -------------------------------------------------------------------------- */

function countsFromStats(stats: TicketStats): Record<TicketStatus, number> {
  return {
    Open: stats.open,
    "In Progress": stats.in_progress,
    Pending: stats.pending,
    Resolved: stats.resolved,
    Closed: stats.closed,
  };
}

function countStatuses(tickets: Ticket[]): Record<TicketStatus, number> {
  const counts: Record<TicketStatus, number> = { ...EMPTY_COUNTS };
  for (const ticket of tickets) {
    if (ticket.status in counts) counts[ticket.status] += 1;
  }
  return counts;
}

function mergeTrends(data: { created: TrendPoint[]; resolved: TrendPoint[] } | null): Array<Record<string, string | number>> {
  if (!data) return [];
  const byBucket = new Map<string, { bucket: string; created: number; resolved: number }>();
  for (const point of data.created ?? []) {
    const row = byBucket.get(point.bucket) ?? { bucket: point.bucket, created: 0, resolved: 0 };
    row.created += point.count;
    byBucket.set(point.bucket, row);
  }
  for (const point of data.resolved ?? []) {
    const row = byBucket.get(point.bucket) ?? { bucket: point.bucket, created: 0, resolved: 0 };
    row.resolved += point.count;
    byBucket.set(point.bucket, row);
  }
  return [...byBucket.values()].sort((a, b) => a.bucket.localeCompare(b.bucket));
}

function computeAvgResolution(tickets: Ticket[]): number | null {
  const durations = tickets
    .filter((ticket) => ticket.resolved_at)
    .map((ticket) => (new Date(ticket.resolved_at as string).getTime() - new Date(ticket.created_at).getTime()) / 3_600_000)
    .filter((hours) => Number.isFinite(hours) && hours >= 0);
  if (durations.length === 0) return null;
  return Math.round((durations.reduce((sum, hours) => sum + hours, 0) / durations.length) * 10) / 10;
}

function isServerHealthy(server: Server): boolean {
  const metric = server.latest_metric;
  if (!metric?.is_available) return false;
  return metric.source !== "agent" || Boolean(server.agent_connected);
}

/* -------------------------------------------------------------------------- */
/*  Layout primitives local to the dashboard                                  */
/* -------------------------------------------------------------------------- */

interface PageIntroProps {
  greeting: string;
  firstName: string;
  todayLabel: string;
  isDemo: boolean;
  subtitle: string;
  actions?: React.ReactNode;
}

function PageIntro({ greeting, firstName, todayLabel, isDemo, subtitle, actions }: PageIntroProps) {
  return (
    <div className="mb-5 flex flex-col gap-4 lg:mb-6 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-medium text-muted">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-surface/60 px-2.5 py-1 backdrop-blur">
            <CalendarDays size={12} className="text-accent" />
            {todayLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-surface/60 px-2.5 py-1 backdrop-blur">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-50" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
            </span>
            {isDemo ? "Demo data" : "Live data"}
          </span>
        </div>
        <h1 className="mt-3 font-display text-[25px] font-semibold leading-tight tracking-tight sm:text-[31px]">
          {greeting},{" "}
          <span className="bg-gradient-to-r from-accent via-[#a78bfa] to-sky-400 bg-clip-text text-transparent">
            {firstName}
          </span>
        </h1>
        <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-muted">{subtitle}</p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

interface KpiRowProps {
  counts: Record<TicketStatus, number>;
  loading: boolean;
  unavailable?: boolean;
  hints: Record<TicketStatus, string>;
  onSelect: (status: TicketStatus) => void;
}

/** The five status KPI cards (Open → Closed) with share-of-total hints. */
function KpiRow({ counts, loading, unavailable = false, hints, onSelect }: KpiRowProps) {
  const total = STATUS_ORDER.reduce((sum, status) => sum + counts[status], 0);
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 lg:gap-4">
      {STATUS_META.map((meta, index) => {
        const baseHint = hints[meta.status];
        const hint = unavailable
          ? "Couldn't load this metric"
          : total > 0
            ? `${baseHint} · ${Math.round((counts[meta.status] / total) * 100)}%`
            : baseHint;
        return (
          <KpiCard
            key={meta.status}
            label={meta.label}
            value={unavailable ? "—" : counts[meta.status]}
            hint={hint}
            icon={meta.icon}
            tone={meta.tone}
            loading={loading}
            index={index}
            onClick={() => onSelect(meta.status)}
            className={index === STATUS_META.length - 1 ? "col-span-2 sm:col-span-1" : ""}
          />
        );
      })}
    </div>
  );
}

const ONBOARDING_STEPS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: MessageSquare,
    title: "Describe the issue",
    text: "Tell us what's affected, since when and who it impacts. Screenshots help.",
  },
  {
    icon: Users,
    title: "We triage & assign",
    text: "The service desk prioritises the request and routes it to the right specialist.",
  },
  {
    icon: Bell,
    title: "Track it to resolution",
    text: "Follow status changes, reply in the thread and confirm when the fix works.",
  },
];

/* -------------------------------------------------------------------------- */
/*  Dashboard                                                                 */
/* -------------------------------------------------------------------------- */

export default function Dashboard() {
  const { role, profile, isDemo, organization_id } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const orgId = organization_id ?? undefined;
  const isStaff = role === "ADMIN" || role === "ENGINEER" || role === "VIEWER";
  const canCreateTicket = role === "ADMIN" || role === "ENGINEER" || role === "EMPLOYEE";

  const [now, setNow] = useState(() => new Date());
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  /* ----------------------------------------------------------- data hooks */
  const adminStatsState = useApi<AdminStats | null>(
    () => (role === "ADMIN" ? api.get<AdminStats>("/api/admin/stats") : Promise.resolve(null)),
    [role],
  );

  const overviewState = useApi<AnalyticsOverview | null>(
    () =>
      isStaff
        ? api.get<AnalyticsOverview>("/api/analytics/overview", orgId ? { organization_id: orgId } : undefined)
        : Promise.resolve(null),
    [role, orgId],
  );

  const trendsState = useApi<{ created: TrendPoint[]; resolved: TrendPoint[] }>(
    () =>
      role === "ADMIN" || role === "ENGINEER"
        ? api.get<{ created: TrendPoint[]; resolved: TrendPoint[] }>(
            "/api/analytics/trends",
            orgId ? { organization_id: orgId } : undefined,
          )
        : Promise.resolve({ created: [], resolved: [] }),
    [role, orgId],
  );

  const alertStatsState = useApi<AlertStats>(
    () =>
      role === "ADMIN"
        ? api.get<AlertStats>("/api/analytics/alerts", orgId ? { organization_id: orgId } : undefined)
        : Promise.resolve({ daily: [], total: 0 }),
    [role, orgId],
  );

  const auditState = useApi<Paginated<AuditLog>>(
    () =>
      role === "ADMIN"
        ? api.get<Paginated<AuditLog>>("/api/admin/audit-logs", {
            page: 1,
            size: 8,
            ...(orgId ? { organization_id: orgId } : {}),
          })
        : Promise.resolve({ items: [], page: 1, size: 8, total: 0 }),
    [role, orgId],
  );

  const serversState = useApi<Server[]>(
    () =>
      role === "ADMIN" || role === "VIEWER"
        ? api.get<Server[]>("/api/servers", orgId ? { organization_id: orgId } : undefined)
        : Promise.resolve([]),
    [role, orgId],
  );

  const infraState = useApi<InfrastructureRow[]>(
    () =>
      role === "VIEWER"
        ? api.get<InfrastructureRow[]>("/api/analytics/infrastructure", orgId ? { organization_id: orgId } : undefined)
        : Promise.resolve([]),
    [role, orgId],
  );

  const ticketsState = useApi<Paginated<Ticket>>(() => {
    if (!role || !profile) return Promise.resolve({ items: [], page: 1, size: 100, total: 0 });
    // The API scopes results by role: employees see their own requests,
    // engineers see their queue and admins/viewers see the whole workspace.
    const params: QueryParams = { page: 1, size: 100, sort: "updated_at", order: "desc" };
    if (orgId) params.organization_id = orgId;
    if (role === "EMPLOYEE") params.requester_id = profile.id;
    if (role === "ENGINEER") params.assignee_id = profile.id;
    return api.get<Paginated<Ticket>>("/api/tickets", params);
  }, [role, profile?.id, orgId]);

  const incidentsState = useApi<Incident[]>(
    () =>
      role === "ENGINEER"
        ? api.get<Incident[]>("/api/incidents", orgId ? { organization_id: orgId } : undefined)
        : Promise.resolve([]),
    [role, orgId],
  );

  const alertsState = useApi<Alert[]>(
    () =>
      role === "ENGINEER" || role === "VIEWER"
        ? api.get<Alert[]>("/api/alerts", { limit: 25, ...(orgId ? { organization_id: orgId } : {}) })
        : Promise.resolve([]),
    [role, orgId],
  );

  const perfState = useApi<EngineerPerformanceRow[]>(
    () =>
      role === "ENGINEER"
        ? api.get<EngineerPerformanceRow[]>("/api/analytics/engineers", orgId ? { organization_id: orgId } : undefined)
        : Promise.resolve([]),
    [role, orgId],
  );

  const notificationsState = useApi<Notification[]>(
    () => (role === "EMPLOYEE" ? api.get<Notification[]>("/api/notifications", { limit: 6 }) : Promise.resolve([])),
    [role],
  );

  /* -------------------------------------------------------------- live sync */
  const reloadAll = () => {
    adminStatsState.reload();
    overviewState.reload();
    trendsState.reload();
    alertStatsState.reload();
    auditState.reload();
    serversState.reload();
    infraState.reload();
    ticketsState.reload();
    incidentsState.reload();
    alertsState.reload();
    perfState.reload();
    notificationsState.reload();
  };

  useRefreshBus(() => {
    reloadAll();
  });

  const trendRows = useMemo(() => mergeTrends(trendsState.data), [trendsState.data]);

  /* ------------------------------------------------------------ shared bits */
  const greeting = now.getHours() < 12 ? "Good morning" : now.getHours() < 18 ? "Good afternoon" : "Good evening";
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] || "there";
  const todayLabel = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const roleLabel = role ? ROLE_LABELS[role] ?? role : "";
  const allTickets = ticketsState.data?.items ?? [];

  const goNewTicket = () => navigate("/tickets", { state: { openNew: true } });
  const goStatus = (status: TicketStatus) => navigate(`/tickets?status=${encodeURIComponent(status)}`);

  const refreshAll = () => {
    reloadAll();
    setRefreshing(true);
    toast.success("Dashboard refreshed");
    window.setTimeout(() => setRefreshing(false), 700);
  };

  const refreshButton = (
    <button type="button" className="btn-ghost" onClick={refreshAll} aria-label="Refresh dashboard">
      <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
      Refresh
    </button>
  );

  const newTicketButton = canCreateTicket ? (
    <button type="button" className="btn" onClick={goNewTicket}>
      <Plus size={15} />
      New ticket
    </button>
  ) : null;

  if (!role) return null;

  /* ================================================================ ADMIN */
  if (role === "ADMIN") {
    const stats = adminStatsState.data;
    const overview = overviewState.data;
    const ticketStats = overview?.tickets ?? null;
    const counts = ticketStats ? countsFromStats(ticketStats) : EMPTY_COUNTS;
    const kpiUnavailable = Boolean(overviewState.error) && !overview;
    const servers = serversState.data ?? [];
    const availableServers = servers.filter(isServerHealthy).length;

    const priorityItems: BreakdownItem[] = PRIORITY_ORDER.map((priority) => ({
      label: priority,
      value: ticketStats?.by_priority?.[priority] ?? 0,
      color: PRIORITY_COLORS[priority],
    }));
    const categoryItems: BreakdownItem[] = (ticketStats?.by_category ?? []).slice(0, 6).map((row, index) => ({
      label: row.category,
      value: row.count,
      color: CATEGORY_COLORS[index % CATEGORY_COLORS.length],
    }));

    const totalTickets = ticketStats?.total ?? 0;
    const closedTickets = (ticketStats?.resolved ?? 0) + (ticketStats?.closed ?? 0);
    const sla = overview?.sla;
    const alertTotal = alertStatsState.data?.total;

    const adminActions: QuickAction[] = [
      { label: "New ticket", hint: "Log a request for someone", icon: Plus, onClick: goNewTicket, primary: true },
      { label: "Analytics", hint: "Trends, SLAs & performance", icon: BarChart3, onClick: () => navigate("/analytics") },
      { label: "Monitoring", hint: "Servers, metrics & alerts", icon: Gauge, onClick: () => navigate("/monitoring") },
      { label: "Admin console", hint: "Users, roles & SLA policies", icon: Users, onClick: () => navigate("/admin") },
    ];

    return (
      <div>
        <PageIntro
          greeting={greeting}
          firstName={firstName}
          todayLabel={todayLabel}
          isDemo={isDemo}
          subtitle={`Here's the service desk pulse across your organization · ${roleLabel}`}
          actions={
            <>
              {refreshButton}
              {newTicketButton}
            </>
          }
        />
        {isDemo ? <DemoNotice /> : null}

        <KpiRow
          counts={counts}
          loading={overviewState.loading && !overview}
          unavailable={kpiUnavailable}
          hints={TEAM_HINTS}
          onSelect={goStatus}
        />

        <div className="grid grid-cols-12 gap-4 lg:gap-5">
          {/* Ticket volume trend */}
          <Panel
            className="col-span-12 xl:col-span-8"
            title="Ticket volume"
            subtitle="Created vs resolved tickets · last 30 days"
            icon={BarChart3}
            delay={1}
            action={<PanelLink label="Analytics" onClick={() => navigate("/analytics")} />}
          >
            <TrendChart
              rows={trendRows}
              series={TREND_SERIES}
              height={264}
              loading={trendsState.loading && !trendsState.data}
              error={trendsState.error}
              onRetry={trendsState.reload}
              emptyHint="Once tickets are created or resolved in this period they'll be plotted here."
            />
            <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-line/50 pt-4 sm:grid-cols-4">
              {[
                { label: "Tickets in range", value: overview ? totalTickets : "—" },
                { label: "Closed or resolved", value: overview ? closedTickets : "—" },
                { label: "Active incidents", value: overview ? overview.incidents.active : "—" },
                {
                  label: "Alerts raised",
                  value: alertStatsState.loading && !alertStatsState.data ? "…" : alertTotal ?? "—",
                },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-line/50 bg-surface2/30 px-3 py-2.5">
                  <p className="truncate text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">{item.label}</p>
                  <p className="mt-1 font-display text-[19px] font-semibold leading-none tabular-nums">{item.value}</p>
                </div>
              ))}
            </div>
          </Panel>

          {/* Resolution health */}
          <Panel
            className="col-span-12 xl:col-span-4"
            title="Resolution health"
            subtitle="SLA compliance & service reliability"
            icon={Gauge}
            delay={2}
          >
            {overviewState.loading && !overview ? (
              <div className="flex flex-col items-center gap-4 py-3">
                <Skeleton className="h-[152px] w-[152px] rounded-full" />
                <div className="w-full space-y-2.5">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-11/12" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              </div>
            ) : overviewState.error && !overview ? (
              <ErrorState error={overviewState.error} onRetry={overviewState.reload} title="Couldn't load resolution health" compact />
            ) : (
              <>
                <ComplianceGauge value={sla?.compliance_percent ?? null} />
                <dl className="mt-4 divide-y divide-line/50 border-t border-line/50">
                  <StatRow label="Within SLA" value={sla ? sla.within_sla : "—"} tone="good" />
                  <StatRow label="Breached SLA" value={sla ? sla.breached : "—"} tone={sla && sla.breached > 0 ? "bad" : "default"} />
                  <StatRow
                    label="Avg incident MTTR"
                    value={overview?.incidents.mttr_hours != null ? `${overview.incidents.mttr_hours}h` : "—"}
                    hint={`${overview?.incidents.resolved ?? 0} incidents resolved`}
                  />
                  <StatRow
                    label="Uptime (range)"
                    value={pct(overview?.uptime_percent ?? null, 2)}
                    tone={overview?.uptime_percent != null && overview.uptime_percent >= 99.9 ? "good" : "default"}
                  />
                </dl>
              </>
            )}
          </Panel>

          {/* Priority breakdown */}
          <Panel
            className="col-span-12 md:col-span-6 xl:col-span-4"
            title="Tickets by priority"
            subtitle="Where urgency sits across requests"
            icon={BarChart3}
            delay={3}
          >
            <BreakdownBars
              items={priorityItems}
              loading={overviewState.loading && !overview}
              error={overview ? undefined : overviewState.error}
              onRetry={overviewState.reload}
              emptyTitle="No tickets in this range"
              emptyHint="Priority distribution appears once tickets are created."
            />
          </Panel>

          {/* Category + team composition */}
          <Panel
            className="col-span-12 md:col-span-6 xl:col-span-4"
            title="Requests by category"
            subtitle="Most common request types"
            icon={Sparkles}
            delay={4}
          >
            <BreakdownBars
              items={categoryItems}
              total={totalTickets || undefined}
              loading={overviewState.loading && !overview}
              error={overview ? undefined : overviewState.error}
              onRetry={overviewState.reload}
              emptyTitle="No categorized requests"
              emptyHint="Ticket categories will be tallied here."
            />
            {stats ? (
              <div className="mt-5 border-t border-line/50 pt-4">
                <p className="caps mb-2.5">Team by role</p>
                <div className="flex flex-wrap gap-1.5">
                  {ROLE_ORDER.map((roleKey) => (
                    <span
                      key={roleKey}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line/60 bg-surface2/40 px-2 py-1 text-[11.5px] text-muted"
                    >
                      {ROLE_LABELS[roleKey] ?? roleKey}
                      <span className="font-semibold tabular-nums text-ink/90">{stats.by_role[roleKey] ?? 0}</span>
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </Panel>

          {/* Audit activity */}
          <Panel
            className="col-span-12 xl:col-span-4"
            title="Recent activity"
            subtitle="Latest entries from the audit trail"
            icon={Clock}
            delay={5}
            action={<PanelLink label="Audit" onClick={() => navigate("/admin")} />}
          >
            <ActivityFeed
              items={auditState.data?.items ?? []}
              loading={auditState.loading && !auditState.data}
              error={auditState.error}
              onRetry={auditState.reload}
              limit={6}
            />
          </Panel>

          {/* Recent tickets */}
          <Panel
            className="col-span-12 xl:col-span-8"
            title="Recent tickets"
            subtitle="Newest updates across the service desk"
            icon={TicketIcon}
            delay={6}
            action={<PanelLink label="All tickets" onClick={() => navigate("/tickets")} />}
          >
            <RecentTicketsTable
              tickets={allTickets}
              loading={ticketsState.loading}
              error={ticketsState.error}
              onRetry={ticketsState.reload}
              role={role}
              pageSize={5}
              emptyTitle="No tickets yet"
              emptyHint="Tickets created by your team will show up here with their priority and status."
              emptyAction={
                <button type="button" className="btn" onClick={goNewTicket}>
                  <Plus size={14} /> New ticket
                </button>
              }
            />
          </Panel>

          {/* Right rail */}
          <div className="col-span-12 space-y-4 lg:space-y-5 xl:col-span-4">
            <Panel title="Quick actions" subtitle="Jump into the most-used workflows" icon={Sparkles} delay={7}>
              <QuickActions actions={adminActions} />
            </Panel>
            <Panel
              title="Infrastructure"
              subtitle={servers.length > 0 ? `${availableServers} of ${servers.length} servers available now` : "Server fleet health"}
              icon={ServerIcon}
              delay={8}
              action={<PanelLink label="Monitoring" onClick={() => navigate("/monitoring")} />}
            >
              <ServerHealthList
                servers={servers}
                loading={serversState.loading && !serversState.data}
                error={serversState.error}
                limit={4}
              />
            </Panel>
          </div>
        </div>
      </div>
    );
  }

  /* ============================================================= ENGINEER */
  if (role === "ENGINEER") {
    const myTickets = allTickets;
    const counts = countStatuses(myTickets);
    const self = (perfState.data ?? []).find((row) => row.engineer_id === profile?.id) ?? null;

    const resolvedCount = self
      ? self.resolved
      : myTickets.filter((ticket) => ticket.status === "Resolved" || ticket.status === "Closed").length;
    const avgResolution = self?.avg_resolution_hours ?? computeAvgResolution(myTickets);
    const openCritical = self
      ? self.open_critical
      : myTickets.filter(
          (ticket) =>
            ticket.priority === "Critical" && ticket.status !== "Resolved" && ticket.status !== "Closed",
        ).length;
    const assignedCount = self ? self.assigned : myTickets.length;
    const perfLoading = (perfState.loading && !perfState.data) || (ticketsState.loading && !ticketsState.data);

    const priorityItems: BreakdownItem[] = PRIORITY_ORDER.map((priority) => ({
      label: priority,
      value: myTickets.filter((ticket) => ticket.priority === priority).length,
      color: PRIORITY_COLORS[priority],
    }));

    const activeAlerts = (alertsState.data ?? []).filter(
      (alert) => alert.status === "Open" || alert.status === "Escalated",
    );

    const perfTiles = [
      { label: "Assigned", value: String(assignedCount), hint: "last 30 days", tone: "text-ink" },
      { label: "Resolved", value: String(resolvedCount), hint: "last 30 days", tone: "text-emerald-600 dark:text-emerald-400" },
      {
        label: "Avg resolution",
        value: avgResolution != null ? `${avgResolution}h` : "—",
        hint: "created → resolved",
        tone: "text-ink",
      },
      {
        label: "Open criticals",
        value: String(openCritical),
        hint: openCritical > 0 ? "need attention" : "all clear",
        tone: openCritical > 0 ? "text-red-500 dark:text-red-400" : "text-ink",
      },
    ];

    const engineerActions: QuickAction[] = [
      { label: "New ticket", hint: "Log an issue you've spotted", icon: Plus, onClick: goNewTicket, primary: true },
      { label: "My queue", hint: "Every ticket assigned to you", icon: TicketIcon, onClick: () => navigate("/tickets") },
      { label: "Monitoring", hint: "Servers, metrics & alerts", icon: Gauge, onClick: () => navigate("/monitoring") },
      { label: "Knowledge base", hint: "Runbooks & how-to guides", icon: BookOpen, onClick: () => navigate("/knowledge") },
    ];

    return (
      <div>
        <PageIntro
          greeting={greeting}
          firstName={firstName}
          todayLabel={todayLabel}
          isDemo={isDemo}
          subtitle={`Your assigned queue, incidents and alerts in one place · ${roleLabel}`}
          actions={
            <>
              {refreshButton}
              <button type="button" className="btn-ghost" onClick={() => navigate("/monitoring")}>
                <Gauge size={14} />
                Monitoring
              </button>
              {newTicketButton}
            </>
          }
        />
        {isDemo ? <DemoNotice /> : null}

        <KpiRow
          counts={counts}
          loading={ticketsState.loading && !ticketsState.data}
          unavailable={Boolean(ticketsState.error) && !ticketsState.data}
          hints={{
            Open: "Awaiting first response",
            "In Progress": "You're on it",
            Pending: "Waiting on requester",
            Resolved: "Awaiting closure",
            Closed: "Completed & archived",
          }}
          onSelect={goStatus}
        />

        <div className="grid grid-cols-12 gap-4 lg:gap-5">
          {/* Org-wide flow */}
          <Panel
            className="col-span-12 xl:col-span-8"
            title="Service desk flow"
            subtitle="All tickets created vs resolved · last 30 days"
            icon={BarChart3}
            delay={1}
            action={<PanelLink label="Analytics" onClick={() => navigate("/analytics")} />}
          >
            <TrendChart
              rows={trendRows}
              series={TREND_SERIES}
              height={256}
              loading={trendsState.loading && !trendsState.data}
              error={trendsState.error}
              onRetry={trendsState.reload}
              emptyHint="Org-wide ticket volume will be plotted here as tickets are created and resolved."
            />
          </Panel>

          {/* Personal performance */}
          <Panel
            className="col-span-12 xl:col-span-4"
            title="Your performance"
            subtitle="Tickets assigned to you · last 30 days"
            icon={Gauge}
            delay={2}
          >
            {perfLoading ? (
              <div className="grid grid-cols-2 gap-2.5" aria-hidden="true">
                {Array.from({ length: 4 }, (_, index) => (
                  <div key={index} className="rounded-xl border border-line/50 bg-surface2/30 p-3.5">
                    <Skeleton className="h-2.5 w-16" />
                    <Skeleton className="mt-3 h-7 w-12" />
                    <Skeleton className="mt-2.5 h-2.5 w-20" />
                  </div>
                ))}
              </div>
            ) : perfState.error && !perfState.data ? (
              <ErrorState error={perfState.error} onRetry={perfState.reload} title="Couldn't load your performance" compact />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  {perfTiles.map((tile) => (
                    <div key={tile.label} className="rounded-xl border border-line/50 bg-surface2/30 p-3.5">
                      <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">{tile.label}</p>
                      <p className={`mt-2 font-display text-[26px] font-semibold leading-none tabular-nums ${tile.tone}`}>
                        {tile.value}
                      </p>
                      <p className="mt-2 text-[11px] text-muted">{tile.hint}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
                  Assigned and resolved counts cover tickets updated in the analytics window. Open criticals need attention first.
                </p>
              </>
            )}
          </Panel>

          {/* Personal priority mix */}
          <Panel
            className="col-span-12 md:col-span-6 xl:col-span-4"
            title="My queue by priority"
            subtitle="Assigned tickets grouped by urgency"
            icon={BarChart3}
            delay={3}
          >
            <BreakdownBars
              items={priorityItems}
              loading={ticketsState.loading && !ticketsState.data}
              error={ticketsState.error}
              onRetry={ticketsState.reload}
              emptyTitle="Queue is empty"
              emptyHint="No tickets are assigned to you right now."
            />
          </Panel>

          {/* Active incidents */}
          <Panel
            className="col-span-12 md:col-span-6 xl:col-span-4"
            title="Active incidents"
            subtitle="Unresolved incidents across the platform"
            icon={Siren}
            delay={4}
            action={<PanelLink label="All incidents" onClick={() => navigate("/incidents")} />}
          >
            <IncidentsMiniList
              incidents={incidentsState.data ?? []}
              loading={incidentsState.loading && !incidentsState.data}
              error={incidentsState.error}
              limit={4}
            />
          </Panel>

          {/* Open alerts */}
          <Panel
            className="col-span-12 xl:col-span-4"
            title="Open alerts"
            subtitle="Threshold breaches needing triage"
            icon={Bell}
            delay={5}
            action={<PanelLink label="Monitoring" onClick={() => navigate("/monitoring")} />}
          >
            <AlertsMiniList
              alerts={activeAlerts}
              loading={alertsState.loading && !alertsState.data}
              error={alertsState.error}
              limit={4}
            />
          </Panel>

          {/* Assigned tickets table */}
          <Panel
            className="col-span-12 xl:col-span-8"
            title="My tickets"
            subtitle="Assigned to you, sorted by latest update"
            icon={TicketIcon}
            delay={6}
            action={<PanelLink label="Queue" onClick={() => navigate("/tickets")} />}
          >
            <RecentTicketsTable
              tickets={myTickets}
              loading={ticketsState.loading}
              error={ticketsState.error}
              onRetry={ticketsState.reload}
              role={role}
              pageSize={5}
              emptyTitle="Nothing assigned right now"
              emptyHint="New assignments will land here automatically with their priority and SLA."
            />
          </Panel>

          {/* Quick actions */}
          <Panel
            className="col-span-12 xl:col-span-4"
            title="Quick actions"
            subtitle="Shortcuts for your daily triage"
            icon={Sparkles}
            delay={7}
          >
            <QuickActions actions={engineerActions} />
          </Panel>
        </div>
      </div>
    );
  }

  /* ============================================================= EMPLOYEE */
  if (role === "EMPLOYEE") {
    const myTickets = allTickets;
    const counts = countStatuses(myTickets);
    const hasTickets = myTickets.length > 0;
    const loadingTickets = ticketsState.loading && !ticketsState.data;
    const ticketErrorOnly = Boolean(ticketsState.error) && !ticketsState.data;
    const resolvedCount = counts.Resolved + counts.Closed;
    const resolvedShare = myTickets.length > 0 ? Math.round((resolvedCount / myTickets.length) * 100) : 0;

    const donutData = STATUS_ORDER.filter((status) => counts[status] > 0).map((status) => ({
      name: status,
      value: counts[status],
      color: STATUS_COLORS[status],
    }));

    const updates = notificationsState.data ?? [];

    const employeeActions: QuickAction[] = [
      { label: "New ticket", hint: "Raise a request with support", icon: Plus, onClick: goNewTicket, primary: true },
      { label: "My tickets", hint: "Track everything you've submitted", icon: TicketIcon, onClick: () => navigate("/tickets") },
      { label: "Knowledge base", hint: "Guides & common fixes", icon: BookOpen, onClick: () => navigate("/knowledge") },
      { label: "Help portal", hint: "Self-service help & FAQs", icon: LifeBuoy, onClick: () => navigate("/portal") },
    ];

    return (
      <div>
        <PageIntro
          greeting={greeting}
          firstName={firstName}
          todayLabel={todayLabel}
          isDemo={isDemo}
          subtitle={`Track your requests, see what's happening and reach the service desk in a couple of clicks · ${roleLabel}`}
          actions={
            <>
              {refreshButton}
              {newTicketButton}
            </>
          }
        />
        {isDemo ? <DemoNotice /> : null}

        <KpiRow
          counts={counts}
          loading={loadingTickets}
          unavailable={ticketErrorOnly}
          hints={EMPLOYEE_HINTS}
          onSelect={goStatus}
        />

        <div className="grid grid-cols-12 gap-4 lg:gap-5">
          {/* Status mix or onboarding */}
          {!hasTickets && !loadingTickets && !ticketErrorOnly ? (
            <Panel
              className="col-span-12 xl:col-span-8"
              title="Get started with the service desk"
              subtitle="Three quick steps from problem to resolution"
              icon={Sparkles}
              delay={1}
            >
              <div className="grid gap-3 sm:grid-cols-3">
                {ONBOARDING_STEPS.map((step, index) => (
                  <div key={step.title} className="rounded-xl border border-line/60 bg-surface2/30 p-4 transition-colors hover:border-accent/30">
                    <div className="flex items-center justify-between">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent ring-1 ring-inset ring-accent/20">
                        <step.icon size={15} />
                      </span>
                      <span className="font-display text-[11px] font-semibold tracking-[0.18em] text-muted">
                        0{index + 1}
                      </span>
                    </div>
                    <p className="mt-3 text-[13px] font-semibold">{step.title}</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-muted">{step.text}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" className="btn" onClick={goNewTicket}>
                  <Plus size={15} /> Create your first ticket
                </button>
                <button type="button" className="btn-ghost" onClick={() => navigate("/knowledge")}>
                  <BookOpen size={14} /> Browse knowledge base
                </button>
              </div>
            </Panel>
          ) : (
            <Panel
              className="col-span-12 xl:col-span-8"
              title="Request status mix"
              subtitle="How your requests are spread across the service desk workflow"
              icon={BarChart3}
              delay={1}
              action={<PanelLink label="All tickets" onClick={() => navigate("/tickets")} />}
            >
              {loadingTickets ? (
                <div className="flex flex-col items-center gap-4 py-3 sm:flex-row sm:items-center" aria-hidden="true">
                  <Skeleton className="h-40 w-40 shrink-0 rounded-full" />
                  <div className="w-full flex-1 space-y-3">
                    {Array.from({ length: 4 }, (_, index) => (
                      <div key={index} className="flex items-center justify-between gap-3">
                        <Skeleton className="h-3 w-28" />
                        <Skeleton className="h-3 w-8" />
                      </div>
                    ))}
                  </div>
                </div>
              ) : ticketErrorOnly ? (
                <ErrorState error={ticketsState.error} onRetry={ticketsState.reload} title="Couldn't load your request summary" compact />
              ) : donutData.length > 0 ? (
                <>
                  <DonutChart data={donutData} height={204} centerLabel="requests" />
                  <div className="mt-5 rounded-xl border border-line/50 bg-surface2/30 p-4">
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <p className="caps">Resolution progress</p>
                        <p className="mt-1 text-[12px] text-muted">
                          {resolvedCount} of {myTickets.length} requests resolved or closed
                        </p>
                      </div>
                      <p className="font-display text-[22px] font-semibold leading-none tabular-nums">{resolvedShare}%</p>
                    </div>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-accent to-emerald-400 transition-[width] duration-700 ease-out"
                        style={{ width: `${resolvedShare}%` }}
                      />
                    </div>
                    <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
                      Open a ticket to read updates or reply in its comment thread — support sees your replies instantly.
                    </p>
                  </div>
                </>
              ) : (
                <PanelEmpty
                  icon={TicketIcon}
                  title="No requests yet"
                  hint="Your status breakdown will appear here after you submit your first ticket."
                />
              )}
            </Panel>
          )}

          <Panel className="col-span-12 xl:col-span-4" title="Quick actions" subtitle="Everything you need in one tap" icon={Sparkles} delay={2}>
            <QuickActions actions={employeeActions} />
          </Panel>

          {/* My tickets table */}
          <Panel
            className="col-span-12 xl:col-span-8"
            title="My recent tickets"
            subtitle="Every request you've submitted, newest updates first"
            icon={TicketIcon}
            delay={3}
            action={<PanelLink label="Open tickets" onClick={() => navigate("/tickets")} />}
          >
            <RecentTicketsTable
              tickets={myTickets}
              loading={ticketsState.loading}
              error={ticketsState.error}
              onRetry={ticketsState.reload}
              role={role}
              pageSize={5}
              emptyTitle="No tickets yet"
              emptyHint="Your tickets and live status will appear here after you submit your first request."
              emptyAction={
                <button type="button" className="btn" onClick={goNewTicket}>
                  <Plus size={14} /> Create ticket
                </button>
              }
            />
          </Panel>

          {/* Updates */}
          <Panel
            className="col-span-12 xl:col-span-4"
            title="Updates"
            subtitle="Messages about your requests"
            icon={Bell}
            delay={4}
            action={<PanelLink label="All" onClick={() => navigate("/notifications")} />}
          >
            {notificationsState.loading && !notificationsState.data ? (
              <PanelSkeleton rows={4} />
            ) : notificationsState.error && !notificationsState.data ? (
              <ErrorState error={notificationsState.error} onRetry={notificationsState.reload} title="Couldn't load updates" compact />
            ) : updates.length === 0 ? (
              <PanelEmpty
                icon={Bell}
                title="You're all caught up"
                hint="Status changes and replies on your tickets will show up here."
              />
            ) : (
              <ul className="-mx-1 space-y-0.5">
                {updates.slice(0, 6).map((notification) => (
                  <li key={notification.id}>
                    <button
                      type="button"
                      onClick={() => navigate(notification.link || "/notifications")}
                      className="flex w-full items-start gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-surface2/60"
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          notification.is_read ? "bg-surface2 text-muted" : "bg-accent/10 text-accent"
                        }`}
                      >
                        <Bell size={14} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block truncate text-[12.5px] leading-snug ${
                            notification.is_read ? "text-ink/80" : "font-semibold text-ink"
                          }`}
                        >
                          {notification.title}
                        </span>
                        {notification.body ? (
                          <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-relaxed text-muted">
                            {notification.body}
                          </span>
                        ) : null}
                        <span className="mt-1 block text-[10.5px] text-muted/80">{timeAgo(notification.created_at)}</span>
                      </span>
                      {!notification.is_read ? (
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    );
  }

  /* =============================================================== VIEWER */
  const overview = overviewState.data;
  const ticketStats = overview?.tickets ?? null;
  const counts = ticketStats ? countsFromStats(ticketStats) : EMPTY_COUNTS;
  const kpiUnavailable = Boolean(overviewState.error) && !overview;
  const servers = serversState.data ?? [];
  const uptimeRows = infraState.data ?? [];
  const openAlerts = (alertsState.data ?? []).filter(
    (alert) => alert.status === "Open" || alert.status === "Escalated",
  );
  const sla = overview?.sla;
  const overviewLoading = overviewState.loading && !overview;

  const viewerActions: QuickAction[] = [
    { label: "Status page", hint: "Public uptime & incident history", icon: Globe, onClick: () => navigate("/status") },
    { label: "Monitoring", hint: "Servers, metrics & alerts", icon: Gauge, onClick: () => navigate("/monitoring") },
    { label: "Analytics", hint: "Reports & performance trends", icon: BarChart3, onClick: () => navigate("/analytics") },
    { label: "Knowledge base", hint: "Guides & common fixes", icon: BookOpen, onClick: () => navigate("/knowledge") },
  ];

  return (
    <div>
      <PageIntro
        greeting={greeting}
        firstName={firstName}
        todayLabel={todayLabel}
        isDemo={isDemo}
        subtitle={`Read-only view of service desk activity and infrastructure health · ${roleLabel}`}
        actions={
          <>
            {refreshButton}
            <button type="button" className="btn-ghost" onClick={() => navigate("/status")}>
              <Globe size={14} />
              Status page
            </button>
          </>
        }
      />
      {isDemo ? <DemoNotice /> : null}

      <KpiRow
        counts={counts}
        loading={overviewState.loading && !overview}
        unavailable={kpiUnavailable}
        hints={TEAM_HINTS}
        onSelect={goStatus}
      />

      <div className="grid grid-cols-12 gap-4 lg:gap-5">
        {/* Infrastructure */}
        <Panel
          className="col-span-12 xl:col-span-8"
          title="Infrastructure health"
          subtitle={
            servers.length > 0
              ? `${servers.length} server${servers.length === 1 ? "" : "s"} tracked · uptime over the last 30 days`
              : "Server fleet availability and load"
          }
          icon={ServerIcon}
          delay={1}
          action={<PanelLink label="Monitoring" onClick={() => navigate("/monitoring")} />}
        >
          <ServerHealthList
            servers={servers}
            uptimeRows={uptimeRows}
            loading={serversState.loading && !serversState.data}
            error={serversState.error}
            limit={6}
          />
        </Panel>

        {/* Reliability */}
        <Panel
          className="col-span-12 xl:col-span-4"
          title="Reliability snapshot"
          subtitle="SLA compliance & platform status"
          icon={ShieldCheck}
          delay={2}
        >
          {overviewLoading ? (
            <div className="flex flex-col items-center gap-4 py-3">
              <Skeleton className="h-[152px] w-[152px] rounded-full" />
              <div className="w-full space-y-2.5">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-11/12" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            </div>
          ) : overviewState.error && !overview ? (
            <ErrorState error={overviewState.error} onRetry={overviewState.reload} title="Couldn't load reliability data" compact />
          ) : (
            <>
              <ComplianceGauge value={sla?.compliance_percent ?? null} />
              <dl className="mt-4 divide-y divide-line/50 border-t border-line/50">
                <StatRow
                  label="Uptime (range)"
                  value={pct(overview?.uptime_percent ?? null, 2)}
                  tone={overview?.uptime_percent != null && overview.uptime_percent >= 99.9 ? "good" : "default"}
                />
                <StatRow
                  label="Active incidents"
                  value={overview ? overview.incidents.active : "—"}
                  tone={overview && overview.incidents.active > 0 ? "warn" : "good"}
                />
                <StatRow
                  label="Critical alerts (range)"
                  value={overview ? overview.alerts.critical : "—"}
                  tone={overview && overview.alerts.critical > 0 ? "bad" : "good"}
                />
                <StatRow
                  label="Open alerts now"
                  value={alertsState.loading && !alertsState.data ? "…" : alertsState.error ? "—" : openAlerts.length}
                />
              </dl>
            </>
          )}
        </Panel>

        {/* Recent tickets */}
        <Panel
          className="col-span-12 xl:col-span-8"
          title="Recent tickets"
          subtitle="Newest updates across all service desk queues"
          icon={TicketIcon}
          delay={3}
          action={<PanelLink label="All tickets" onClick={() => navigate("/tickets")} />}
        >
          <RecentTicketsTable
            tickets={allTickets}
            loading={ticketsState.loading}
            error={ticketsState.error}
            onRetry={ticketsState.reload}
            role={role}
            pageSize={5}
            emptyTitle="No tickets in this workspace"
            emptyHint="Once tickets are submitted, the latest updates will be listed here."
          />
        </Panel>

        {/* Right rail */}
        <div className="col-span-12 space-y-4 lg:space-y-5 xl:col-span-4">
          <Panel
            title="Open alerts"
            subtitle="Active threshold breaches across the fleet"
            icon={Bell}
            delay={4}
            action={<PanelLink label="Monitoring" onClick={() => navigate("/monitoring")} />}
          >
            <AlertsMiniList
              alerts={openAlerts}
              loading={alertsState.loading && !alertsState.data}
              error={alertsState.error}
              limit={4}
            />
          </Panel>
          <Panel title="Quick actions" subtitle="Read-only views you can open" icon={Sparkles} delay={5}>
            <QuickActions actions={viewerActions} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
