import { useNavigate } from "react-router-dom";
import type {
  Alert,
  AnalyticsOverview,
  AuditLog,
  EngineerPerformanceRow,
  Incident,
  Notification,
  Server,
  Ticket,
  TrendPoint,
  UserRole,
} from "@pulsedesk/shared/types";
import { ROLE_LABELS } from "@pulsedesk/shared/constants";
import { api } from "../services/api";
import { useApi } from "../hooks/useApi";
import { useRefreshBus } from "../hooks/useSocket";
import { useAuth } from "../context/AuthContext";
import { PageHeader } from "../components/common/PageHeader";
import { StatCard } from "../components/common/StatCard";
import { Card, SectionTitle } from "../components/common/Card";
import { Skeleton, SkeletonCards, SkeletonChart } from "../components/common/Skeleton";
import { ErrorState } from "../components/common/ErrorState";
import { EmptyState } from "../components/common/EmptyState";
import { StatusBadge, PriorityBadge } from "../components/common/Badge";
import { AlertFeed } from "../components/monitoring/AlertFeed";
import { ServerCard } from "../components/monitoring/ServerCard";
import { BarBreakdown, TrendLine } from "../components/charts/Charts";
import { ArrowRight, BarChart3, Bell, Eye, Gauge, Plus, Siren, Ticket as TicketIcon, UserRound } from "lucide-react";
import { compact, pct, timeAgo } from "../utils/format";

interface AdminStats {
  total: number;
  active: number;
  by_role: Record<UserRole, number>;
}

interface InfrastructureRow {
  server_id: string;
  name: string;
  uptime_percent: number | null;
}

type Paged<T> = { items: T[]; page: number; size: number; total: number };

export default function Dashboard() {
  const { role, profile } = useAuth();
  const navigate = useNavigate();

  const adminState = useApi<{ stats: AdminStats | null; overview: AnalyticsOverview | null }>(
    async () => {
      if (role !== "ADMIN") return { stats: null, overview: null };
      const [stats, overview] = await Promise.all([
        api.get<AdminStats>("/api/admin/stats"),
        api.get<AnalyticsOverview>("/api/analytics/overview"),
      ]);
      return { stats, overview };
    },
    [role],
  );

  const trendState = useApi<{ created: TrendPoint[]; resolved: TrendPoint[] }>(
    () => (role === "ADMIN" ? api.get("/api/analytics/trends") : Promise.resolve({ created: [], resolved: [] })),
    [role],
  );
  const alertStatsState = useApi<{ daily: TrendPoint[]; total: number }>(
    () => (role === "ADMIN" ? api.get("/api/analytics/alerts") : Promise.resolve({ daily: [], total: 0 })),
    [role],
  );
  const auditState = useApi<Paged<AuditLog>>(
    () => (role === "ADMIN" ? api.get<Paged<AuditLog>>("/api/admin/audit-logs", { page: 1, size: 8 }) : Promise.resolve({ items: [], page: 1, size: 8, total: 0 })),
    [role],
  );
  const serversState = useApi<Server[]>(
    () => (role === "ADMIN" || role === "VIEWER" ? api.get<Server[]>("/api/servers") : Promise.resolve([])),
    [role],
  );
  const infraState = useApi<InfrastructureRow[]>(
    () => (role === "VIEWER" ? api.get<InfrastructureRow[]>("/api/analytics/infrastructure") : Promise.resolve([])),
    [role],
  );
  const myTicketsState = useApi<Paged<Ticket>>(
    () =>
      role === "ENGINEER" && profile
        ? api.get<Paged<Ticket>>("/api/tickets", { assignee_id: profile.id, size: 50, sort: "updated_at", order: "desc" })
        : Promise.resolve({ items: [], page: 1, size: 50, total: 0 }),
    [role, profile?.id],
  );
  const myIncidentsState = useApi<Incident[]>(
    () => (role === "ENGINEER" ? api.get<Incident[]>("/api/incidents") : Promise.resolve([])),
    [role],
  );
  const myAlertsState = useApi<Alert[]>(
    () => (role === "ENGINEER" ? api.get<Alert[]>("/api/alerts", { limit: 8 }) : Promise.resolve([])),
    [role],
  );
  const perfState = useApi<EngineerPerformanceRow[]>(
    () => (role === "ENGINEER" ? api.get<EngineerPerformanceRow[]>("/api/analytics/engineers") : Promise.resolve([])),
    [role],
  );
  const myTicketsEmployee = useApi<Paged<Ticket>>(
    () =>
      role === "EMPLOYEE" && profile
        ? api.get<Paged<Ticket>>("/api/tickets", { requester_id: profile.id, size: 100, sort: "updated_at", order: "desc" })
        : Promise.resolve({ items: [], page: 1, size: 100, total: 0 }),
    [role, profile?.id],
  );
  const unreadState = useApi<{ count: number }>(() => api.get("/api/notifications/unread-count"), []);
  const openAlertsState = useApi<Alert[]>(
    () => (role === "VIEWER" ? api.get<Alert[]>("/api/alerts", { status: "Open", limit: 6 }) : Promise.resolve([])),
    [role],
  );

  useRefreshBus(() => {
    adminState.reload();
    trendState.reload();
    alertStatsState.reload();
    auditState.reload();
    serversState.reload();
    myTicketsState.reload();
    myIncidentsState.reload();
    myAlertsState.reload();
    myTicketsEmployee.reload();
    unreadState.reload();
    openAlertsState.reload();
    infraState.reload();
    perfState.reload();
  });

  const greeting = () => {
    const hour = new Date().getHours();
    const part = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    return `${part}, ${profile?.full_name?.split(" ")[0] ?? "there"}`;
  };

  // ---------------------------------------------------------------- ADMIN
  if (role === "ADMIN") {
    const stats = adminState.data?.stats ?? null;
    const overview = adminState.data?.overview ?? null;
    const servers = serversState.data ?? [];
    const healthy = servers.filter(
      (s) => s.latest_metric?.is_available && (s.latest_metric.source !== "agent" || s.agent_connected),
    ).length;
    const healthPct = servers.length ? Math.round((healthy / servers.length) * 100) : null;
    const trendRows = (trendState.data?.created ?? []).map((point, i) => ({
      bucket: point.bucket,
      created: point.count,
      resolved: trendState.data?.resolved?.[i]?.count ?? 0,
    }));
    const alertRows = (alertStatsState.data?.daily ?? []).map((point) => ({ bucket: point.bucket, count: point.count }));
    const loadingStats = adminState.loading;
    const loadingCharts = trendState.loading || alertStatsState.loading;

    return (
      <div>
        <PageHeader
          hero
          title={greeting()}
          subtitle={`Here's what's happening across PulseDesk · ${ROLE_LABELS.ADMIN}`}
          actions={
            <button type="button" className="btn" onClick={() => navigate("/tickets", { state: { openNew: true } })}>
              <span className="inline-flex items-center gap-1.5">
                <Plus size={15} /> New ticket
              </span>
            </button>
          }
        />

        {adminState.error ? (
          <ErrorState error={adminState.error} onRetry={adminState.reload} title="Couldn't load dashboard metrics" />
        ) : loadingStats ? (
          <SkeletonCards count={8} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total employees" value={stats?.by_role.EMPLOYEE ?? 0} hint={`${stats?.active ?? 0} active accounts`} icon={UserRound} tone="emerald" />
            <StatCard label="Engineers" value={stats?.by_role.ENGINEER ?? 0} hint="Support capacity" icon={UserRound} tone="blue" />
            <StatCard label="Open tickets" value={overview?.tickets.open ?? 0} hint={`${overview?.tickets.in_progress ?? 0} in progress · ${overview?.tickets.pending ?? 0} pending`} icon={TicketIcon} tone="indigo" />
            <StatCard label="Resolved tickets" value={overview?.tickets.resolved ?? 0} hint={`${overview?.tickets.closed ?? 0} closed in range`} icon={TicketIcon} tone="emerald" />
            <StatCard label="Active incidents" value={overview?.incidents.active ?? 0} hint={`MTTR ${overview?.incidents.mttr_hours !== null && overview?.incidents.mttr_hours !== undefined ? `${overview.incidents.mttr_hours}h` : "—"}`} icon={Siren} tone="red" />
            <StatCard label="Critical alerts" value={overview?.alerts.critical ?? 0} hint={`${overview?.alerts.open ?? 0} open alerts`} icon={BarChart3} tone="amber" />
            <StatCard label="Server health" value={healthPct === null ? "—" : pct(healthPct, 0)} hint={`${healthy}/${servers.length} available now`} icon={Gauge} tone="blue" />
            <StatCard label="Website uptime" value={overview?.uptime_percent !== null && overview?.uptime_percent !== undefined ? pct(overview.uptime_percent, 2) : "—"} hint={`SLA ${overview?.sla.compliance_percent !== null && overview?.sla.compliance_percent !== undefined ? pct(overview.sla.compliance_percent, 1) : "—"} · ${overview?.sla.breached ?? 0} breached`} icon={Gauge} tone="emerald" />
          </div>
        )}

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <SectionTitle
              action={
                <button type="button" className="text-[12px] font-medium text-accent hover:underline" onClick={() => navigate("/analytics")}>
                  Open analytics
                </button>
              }
            >
              Ticket trend — created vs resolved
            </SectionTitle>
            {loadingCharts ? (
              <SkeletonChart height={240} />
            ) : trendRows.length === 0 ? (
              <EmptyState icon={BarChart3} title="No trend data yet" hint="Trends appear once tickets are created in the selected range." />
            ) : (
              <TrendLine
                data={trendRows}
                xKey="bucket"
                height={240}
                series={[
                  { key: "created", name: "Created", color: "#a855f7" },
                  { key: "resolved", name: "Resolved", color: "#10b981", dashed: true },
                ]}
              />
            )}
          </Card>

          <Card>
            <SectionTitle>Alert frequency</SectionTitle>
            {loadingCharts ? (
              <SkeletonChart height={240} />
            ) : (alertStatsState.data?.total ?? 0) === 0 ? (
              <EmptyState icon={Siren} title="No alerts" hint="Nothing has tripped a threshold in this range." />
            ) : (
              <>
                <BarBreakdown data={alertRows} xKey="bucket" yKey="count" color="#f59e0b" height={210} name="Alerts" />
                <p className="mt-2 text-[11px] text-muted">{alertStatsState.data?.total} alerts in range</p>
              </>
            )}
          </Card>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <SectionTitle
              action={
                <button type="button" className="text-[12px] font-medium text-accent hover:underline" onClick={() => navigate("/admin")}>
                  Full audit trail
                </button>
              }
            >
              Recent activity
            </SectionTitle>
            {auditState.loading ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }, (_, i) => (
                  <Skeleton key={i} className="h-4 w-full" />
                ))}
              </div>
            ) : auditState.error ? (
              <ErrorState error={auditState.error} onRetry={auditState.reload} compact />
            ) : (auditState.data?.items ?? []).length === 0 ? (
              <EmptyState icon={BarChart3} title="No activity recorded" hint="Audited changes from tickets, servers and users will show up here." />
            ) : (
              <ul className="divide-y divide-line">
                {(auditState.data?.items ?? []).map((entry) => (
                  <li key={entry.id} className="flex items-baseline justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[13px]">
                        <span className="font-medium">{entry.actor?.full_name ?? "System"}</span>{" "}
                        <span className="text-muted">{entry.action.replace(".", " ")}</span>
                        <span className="text-muted"> · {entry.entity_type}</span>
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-muted">{timeAgo(entry.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <SectionTitle
              action={
                <button type="button" className="text-[12px] font-medium text-accent hover:underline" onClick={() => navigate("/monitoring")}>
                  Monitoring
                </button>
              }
            >
              Server health
            </SectionTitle>
            {serversState.loading ? (
              <div className="space-y-3">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : servers.length === 0 ? (
              <EmptyState icon={Gauge} title="No servers" hint="Register servers in the admin console." />
            ) : (
              <ul className="divide-y divide-line">
                {servers.map((server) => (
                  <li key={server.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          server.latest_metric ? (server.latest_metric.is_available ? "bg-emerald-500" : "bg-red-500") : "bg-muted"
                        }`}
                      />
                      <span className="truncate text-[13px] font-medium">{server.name}</span>
                    </span>
                    <span className="shrink-0 text-[12px] text-muted">
                      CPU {pct(server.latest_metric?.cpu_percent ?? 0, 0)} · mem {pct(server.latest_metric?.memory_percent ?? 0, 0)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------- ENGINEER
  if (role === "ENGINEER") {
    const tickets = myTicketsState.data?.items ?? [];
    const active = tickets.filter((t) => t.status === "Open" || t.status === "In Progress" || t.status === "Pending");
    const incidents = (myIncidentsState.data ?? []).filter((i) => i.status !== "Resolved" && i.status !== "Closed");
    const self = (perfState.data ?? []).find((row) => row.engineer_id === profile?.id) ?? null;

    return (
      <div>
        <PageHeader
          hero
          title={greeting()}
          subtitle={`Your queue at a glance · ${ROLE_LABELS.ENGINEER}`}
          actions={
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-ghost" onClick={() => navigate("/incidents")}>
                <span className="inline-flex items-center gap-1.5">
                  <Siren size={14} /> Incidents
                </span>
              </button>
              <button type="button" className="btn-ghost" onClick={() => navigate("/monitoring")}>
                <span className="inline-flex items-center gap-1.5">
                  <Gauge size={14} /> Monitoring
                </span>
              </button>
              <button type="button" className="btn" onClick={() => navigate("/tickets", { state: { openNew: true } })}>
                <span className="inline-flex items-center gap-1.5">
                  <Plus size={15} /> New ticket
                </span>
              </button>
            </div>
          }
        />

        {myTicketsState.error || perfState.error ? (
          <ErrorState error={myTicketsState.error ?? perfState.error} onRetry={() => { myTicketsState.reload(); perfState.reload(); }} title="Couldn't load your queue" />
        ) : myTicketsState.loading || perfState.loading ? (
          <SkeletonCards count={4} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Active assigned" value={active.length} hint={`${tickets.length} assigned in total`} icon={TicketIcon} tone="indigo" />
            <StatCard label="Resolved" value={self?.resolved ?? tickets.filter((t) => t.resolved_at).length} hint="In the last 30 days" icon={TicketIcon} tone="emerald" />
            <StatCard label="Avg resolution" value={self?.avg_resolution_hours !== null && self?.avg_resolution_hours !== undefined ? `${self.avg_resolution_hours}h` : "—"} hint="Created → resolved" icon={BarChart3} tone="blue" />
            <StatCard label="Open criticals" value={self?.open_critical ?? tickets.filter((t) => t.priority === "Critical" && !t.resolved_at).length} hint="Needs attention" icon={Siren} tone="red" />
          </div>
        )}

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card>
              <SectionTitle
                action={
                  <button type="button" className="text-[12px] font-medium text-accent hover:underline" onClick={() => navigate("/tickets")}>
                    Open queue
                  </button>
                }
              >
                My active tickets
              </SectionTitle>
              {myTicketsState.loading ? (
                <div className="space-y-3">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-full" />
                </div>
              ) : active.length === 0 ? (
                <EmptyState icon={TicketIcon} title="Queue clear" hint="No open tickets are assigned to you right now." />
              ) : (
                <ul className="divide-y divide-line">
                  {active.slice(0, 7).map((ticket) => (
                    <li key={ticket.id}>
                      <button
                        type="button"
                        onClick={() => navigate(`/tickets/${ticket.id}`)}
                        className="flex w-full items-center gap-3 py-2.5 text-left transition-colors hover:bg-bg/60"
                      >
                        <span className="w-14 shrink-0 text-[12px] text-muted tabular-nums">#{ticket.number}</span>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{ticket.title}</span>
                        <PriorityBadge priority={ticket.priority} />
                        <StatusBadge status={ticket.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="mt-4">
              <SectionTitle
                action={
                  <button type="button" className="text-[12px] font-medium text-accent hover:underline" onClick={() => navigate("/incidents")}>
                    All incidents
                  </button>
                }
              >
                Active incidents
              </SectionTitle>
              {myIncidentsState.loading ? (
                <Skeleton className="h-4 w-full" />
              ) : incidents.length === 0 ? (
                <EmptyState icon={Siren} title="No active incidents" hint="Everything is within normal operating parameters." />
              ) : (
                <ul className="divide-y divide-line">
                  {incidents.slice(0, 5).map((incident) => (
                    <li key={incident.id}>
                      <button
                        type="button"
                        onClick={() => navigate(`/incidents/${incident.id}`)}
                        className="flex w-full items-center gap-3 py-2.5 text-left transition-colors hover:bg-bg/60"
                      >
                        <PriorityBadge priority={incident.priority} />
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{incident.title}</span>
                        <span className="shrink-0 text-[11px] text-muted">{incident.status}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div>
            <SectionTitle>Open alert feed</SectionTitle>
            <AlertFeed
              alerts={myAlertsState.data ?? []}
              loading={myAlertsState.loading}
              error={myAlertsState.error}
              onReload={myAlertsState.reload}
              canAct
              limit={5}
            />
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------- EMPLOYEE
  if (role === "EMPLOYEE") {
    const tickets = myTicketsEmployee.data?.items ?? [];
    const showGettingStarted = !myTicketsEmployee.loading && !myTicketsEmployee.error && tickets.length === 0;
    const byStatus = {
      Open: tickets.filter((t) => t.status === "Open").length,
      "In Progress": tickets.filter((t) => t.status === "In Progress").length,
      Pending: tickets.filter((t) => t.status === "Pending").length,
      Resolved: tickets.filter((t) => t.status === "Resolved").length,
      Closed: tickets.filter((t) => t.status === "Closed").length,
    };

    return (
      <div>
        <PageHeader hero title={greeting()} subtitle={`Your service desk · ${ROLE_LABELS.EMPLOYEE}`} />

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-4">
            {showGettingStarted ? (
              <Card tinted>
                <SectionTitle>Get started</SectionTitle>
                <h2 className="font-display text-lg font-bold tracking-tight">Turn a real issue into a tracked resolution</h2>
                <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted">
                  Tickets you create are saved to your workspace and handled by the support team—not sample data.
                </p>
                <ol className="mt-4 grid gap-3 md:grid-cols-3">
                  <li className="rounded-xl border border-line/80 bg-surface/50 p-3">
                    <span className="caps text-accent">01 · Report</span>
                    <p className="mt-1 text-[13px] font-semibold">Describe the issue</p>
                    <p className="mt-1 min-h-10 text-[12px] leading-relaxed text-muted">Include who or what is affected and when it started.</p>
                    <button
                      type="button"
                      className="btn mt-3 inline-flex w-full items-center justify-center gap-1.5"
                      onClick={() => navigate("/tickets", { state: { openNew: true } })}
                    >
                      Create ticket <ArrowRight size={14} />
                    </button>
                  </li>
                  <li className="rounded-xl border border-line/80 bg-surface/50 p-3">
                    <span className="caps text-accent">02 · Track</span>
                    <p className="mt-1 text-[13px] font-semibold">Follow the resolution</p>
                    <p className="mt-1 min-h-10 text-[12px] leading-relaxed text-muted">Check status, comments, and updates from support.</p>
                    <button
                      type="button"
                      className="btn-ghost mt-3 inline-flex w-full items-center justify-center gap-1.5"
                      onClick={() => navigate("/tickets")}
                    >
                      View my tickets <ArrowRight size={14} />
                    </button>
                  </li>
                  <li className="rounded-xl border border-line/80 bg-surface/50 p-3">
                    <span className="caps text-accent">03 · Stay informed</span>
                    <p className="mt-1 text-[13px] font-semibold">Read team updates</p>
                    <p className="mt-1 min-h-10 text-[12px] leading-relaxed text-muted">Open notifications for ticket and service updates.</p>
                    <button
                      type="button"
                      className="btn-ghost mt-3 inline-flex w-full items-center justify-center gap-1.5"
                      onClick={() => navigate("/notifications")}
                    >
                      <Bell size={14} /> Open notifications
                    </button>
                  </li>
                </ol>
              </Card>
            ) : (
              <Card className="flex flex-wrap items-center justify-between gap-4" tinted>
                <div>
                  <h2 className="text-[15px] font-semibold">Need something fixed?</h2>
                  <p className="mt-1 text-[13px] text-muted">
                    Raise a ticket and the support team will pick it up — you'll get status updates as it moves.
                  </p>
                </div>
                <button type="button" className="btn inline-flex items-center gap-1.5" onClick={() => navigate("/tickets", { state: { openNew: true } })}>
                  <Plus size={15} /> Create ticket
                </button>
              </Card>
            )}

            {/* status summary */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {(["Open", "In Progress", "Pending", "Resolved", "Closed"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  className="card p-3 text-left transition hover:border-accent/50 hover:bg-accent/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  onClick={() => navigate(`/tickets?status=${encodeURIComponent(status)}`)}
                  aria-label={`View ${status} tickets (${myTicketsEmployee.loading ? "loading" : byStatus[status]})`}
                  title={`View ${status} tickets`}
                >
                  <p className="text-[11px] text-muted">{status}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">{myTicketsEmployee.loading ? "—" : byStatus[status]}</p>
                </button>
              ))}
            </div>

            <Card>
              <SectionTitle
                action={
                  <button type="button" className="text-[12px] font-medium text-accent hover:underline" onClick={() => navigate("/tickets")}>
                    View all
                  </button>
                }
              >
                My recent tickets
              </SectionTitle>
              {myTicketsEmployee.loading ? (
                <div className="space-y-3">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-full" />
                </div>
              ) : myTicketsEmployee.error ? (
                <ErrorState error={myTicketsEmployee.error} onRetry={myTicketsEmployee.reload} compact />
              ) : tickets.length === 0 ? (
                <EmptyState
                  icon={TicketIcon}
                  title="No tickets yet"
                  hint="Your tickets and live status will appear here after you submit your first request."
                />
              ) : (
                <ul className="divide-y divide-line">
                  {tickets.slice(0, 6).map((ticket) => (
                    <li key={ticket.id}>
                      <button
                        type="button"
                        onClick={() => navigate(`/tickets/${ticket.id}`)}
                        className="flex w-full items-center gap-3 py-2.5 text-left transition-colors hover:bg-bg/60"
                      >
                        <span className="w-14 shrink-0 text-[12px] text-muted tabular-nums">#{ticket.number}</span>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{ticket.title}</span>
                        <StatusBadge status={ticket.status} />
                        <span className="hidden shrink-0 text-[11px] text-muted sm:block">{timeAgo(ticket.updated_at)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <SectionTitle>Notifications</SectionTitle>
              <div className="flex items-center justify-between">
                <p className="text-[13px] text-muted">
                  {unreadState.loading ? "…" : unreadState.data ? `${unreadState.data.count} unread` : "All caught up"}
                </p>
                <button type="button" className="btn-ghost" onClick={() => navigate("/notifications")}>
                  Open inbox
                </button>
              </div>
            </Card>

            <Card>
              <SectionTitle>My profile</SectionTitle>
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-accent/15 font-semibold text-accent">
                  {(profile?.full_name ?? "?")
                    .split(" ")
                    .map((part) => part[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-medium">{profile?.full_name}</p>
                  <p className="truncate text-[12px] text-muted">{profile?.email}</p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                <span className="caps">Role</span>
                <span className="text-[13px]">{ROLE_LABELS.EMPLOYEE}</span>
              </div>
              <button type="button" className="btn-ghost mt-3 w-full" onClick={() => navigate("/profile")}>
                Manage profile
              </button>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------- VIEWER
  const servers = serversState.data ?? [];
  const infraById = new Map((infraState.data ?? []).map((row) => [row.server_id, row]));
  const openAlerts = openAlertsState.data ?? [];

  return (
    <div>
      <PageHeader
        hero
        title={greeting()}
        subtitle={`Read-only observability view · ${ROLE_LABELS.VIEWER}`}
        actions={
          <button type="button" className="btn-ghost" onClick={() => navigate("/monitoring")}>
            <span className="inline-flex items-center gap-1.5">
              <Eye size={14} /> Full monitoring
            </span>
          </button>
        }
      />

      <div className="mb-4 flex items-start gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3">
        <Eye size={17} className="mt-0.5 shrink-0 text-sky-500" />
        <p className="text-[13px] leading-relaxed text-muted">
          You have a <strong className="text-ink">Viewer</strong> account: dashboards, metrics and alerts are visible,
          but tickets, incidents and configuration are managed by support staff.
        </p>
      </div>

      {serversState.loading || infraState.loading ? (
        <SkeletonCards count={3} />
      ) : serversState.error ? (
        <ErrorState error={serversState.error} onRetry={serversState.reload} title="Couldn't load infrastructure" />
      ) : servers.length === 0 ? (
        <EmptyState icon={Gauge} title="No servers registered" hint="Infrastructure will appear here once servers are onboarded." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {servers.map((server) => (
            <ServerCard
              key={server.id}
              server={server}
              uptimePercent={infraById.get(server.id)?.uptime_percent ?? null}
              onOpen={() => navigate("/monitoring")}
            />
          ))}
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <SectionTitle>Open alerts</SectionTitle>
          <AlertFeed
            alerts={openAlerts}
            loading={openAlertsState.loading}
            error={openAlertsState.error}
            onReload={openAlertsState.reload}
            canAct={false}
            limit={6}
          />
        </div>
        <Card className="h-fit">
          <SectionTitle>Availability snapshot</SectionTitle>
          <dl className="divide-y divide-line text-[13px]">
            <div className="flex justify-between py-2">
              <dt className="text-muted">Servers monitored</dt>
              <dd className="font-medium tabular-nums">{servers.length}</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-muted">Available now</dt>
              <dd className="font-medium tabular-nums">{compact(servers.filter((s) => s.latest_metric?.is_available).length)}</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-muted">Open alerts</dt>
              <dd className="font-medium tabular-nums">{openAlerts.length}</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-muted">Avg uptime (30d)</dt>
              <dd className="font-medium tabular-nums">
                {(() => {
                  const values = (infraState.data ?? []).map((r) => r.uptime_percent).filter((v): v is number => v !== null);
                  return values.length ? pct(values.reduce((a, b) => a + b, 0) / values.length, 2) : "—";
                })()}
              </dd>
            </div>
          </dl>
        </Card>
      </div>
    </div>
  );
}
