import { useMemo, useState } from "react";
import type {
  AnalyticsOverview,
  EngineerPerformanceRow,
  TrendPoint,
} from "@pulsedesk/shared/types";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUSES } from "@pulsedesk/shared/constants";
import { api } from "../../services/api";
import { useApi } from "../../hooks/useApi";
import { useRefreshBus } from "../../hooks/useSocket";
import { PageHeader } from "../../components/common/PageHeader";
import { Card, SectionTitle } from "../../components/common/Card";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { SkeletonCards, SkeletonChart, SkeletonTable } from "../../components/common/Skeleton";
import { BarBreakdown, DonutChart, TrendLine } from "../../components/charts/Charts";
import { CHART_COLORS } from "../../components/charts/Charts";
import { Activity, Clock, Gauge, Siren, TrendingUp } from "lucide-react";
import { pct, shortDay } from "../../utils/format";

interface InfrastructureRow {
  server_id: string;
  name: string;
  environment: string;
  is_active: boolean;
  uptime_percent: number | null;
  avg_cpu: number | null;
  avg_memory: number | null;
  avg_disk: number | null;
  samples: number;
  alert_count: number;
  open_alerts: number;
}

interface AlertStats {
  daily: TrendPoint[];
  by_type: Array<{ type: string; count: number }>;
  by_severity: Array<{ severity: string; count: number }>;
  total: number;
}

interface IncidentStats {
  daily: TrendPoint[];
  by_status: Array<{ status: string; count: number }>;
  total: number;
  mttr_hours: number | null;
}

const STATUS_COLORS: Record<string, string> = {
  Open: "#60a5fa",
  "In Progress": "#a78bfa",
  Pending: "#f59e0b",
  Resolved: "#10b981",
  Closed: "#94a3b8",
};

const PRIORITY_COLORS: Record<string, string> = {
  Low: "#94a3b8",
  Medium: "#3b82f6",
  High: "#f59e0b",
  Critical: "#ef4444",
};

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysAgoIso(days: number): string {
  return isoDay(new Date(Date.now() - days * 86_400_000));
}

export default function Analytics() {
  const [from, setFrom] = useState(() => daysAgoIso(29));
  const [to, setTo] = useState(() => isoDay(new Date()));
  const [category, setCategory] = useState("");

  const rangeParams = useMemo(() => ({ from, to }), [from, to]);

  const overviewState = useApi<AnalyticsOverview>(
    () => api.get<AnalyticsOverview>("/api/analytics/overview", { ...rangeParams, category: category || undefined }),
    [rangeParams, category],
  );
  const trendsState = useApi<{ created: TrendPoint[]; resolved: TrendPoint[] }>(
    () => api.get("/api/analytics/trends", rangeParams),
    [rangeParams],
  );
  const engineersState = useApi<EngineerPerformanceRow[]>(
    () => api.get<EngineerPerformanceRow[]>("/api/analytics/engineers", rangeParams),
    [rangeParams],
  );
  const infraState = useApi<InfrastructureRow[]>(() => api.get("/api/analytics/infrastructure", rangeParams), [rangeParams]);
  const alertsState = useApi<AlertStats>(() => api.get<AlertStats>("/api/analytics/alerts", rangeParams), [rangeParams]);
  const incidentsState = useApi<IncidentStats>(() => api.get<IncidentStats>("/api/analytics/incidents", rangeParams), [rangeParams]);

  const states = [overviewState, trendsState, engineersState, infraState, alertsState, incidentsState];
  const loading = states.some((s) => s.loading && s.data === null);
  const error = states.map((s) => s.error).find((e) => e !== null) ?? null;
  const reloadAll = () => states.forEach((s) => s.reload());

  useRefreshBus(reloadAll);

  const overview = overviewState.data;
  const applyPreset = (days: number) => {
    setFrom(daysAgoIso(days - 1));
    setTo(isoDay(new Date()));
  };

  const trendRows = (trendsState.data?.created ?? []).map((point, i) => ({
    bucket: point.bucket,
    created: point.count,
    resolved: trendsState.data?.resolved?.[i]?.count ?? 0,
  }));

  const statusDonut = TICKET_STATUSES.map((status) => ({
    name: status,
    value: overview ? statusCount(overview, status) : 0,
    color: STATUS_COLORS[status] ?? "#94a3b8",
  })).filter((entry) => entry.value > 0);

  const priorityBars = overview
    ? TICKET_PRIORITIES.map((priority) => ({ name: priority, count: overview.tickets.by_priority[priority] ?? 0 }))
    : [];

  const engineers = engineersState.data ?? [];
  const maxResolved = Math.max(1, ...engineers.map((row) => row.resolved));

  return (
    <div>
      <PageHeader
        title="Analytics"
        subtitle="Ticket volume, SLA compliance, alert and incident trends across the platform."
        actions={
          <button type="button" className="btn-ghost" onClick={reloadAll}>
            Refresh
          </button>
        }
      />

      {/* ------------------------------------------------------------ toolbar */}
      <Card className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <span className="label">Presets</span>
          <div className="flex gap-1.5" role="group" aria-label="Date range presets">
            {[
              { label: "7 days", days: 7 },
              { label: "30 days", days: 30 },
              { label: "90 days", days: 90 },
            ].map((preset) => (
              <button
                key={preset.days}
                type="button"
                className="btn-ghost px-3 py-1.5 text-[12px]"
                onClick={() => applyPreset(preset.days)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="an-from">
            From
          </label>
          <input id="an-from" type="date" className="input" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="an-to">
            To
          </label>
          <input id="an-to" type="date" className="input" value={to} min={from} max={isoDay(new Date())} onChange={(e) => setTo(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="an-category">
            Category
          </label>
          <select id="an-category" className="input min-w-[170px]" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {TICKET_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <p className="ml-auto self-center text-[11px] text-muted">
          {shortDay(from)} → {shortDay(to)}
        </p>
      </Card>

      {error ? (
        <ErrorState error={error} onRetry={reloadAll} title="Couldn't load analytics" />
      ) : loading ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <SkeletonChart height={260} />
          </div>
          <SkeletonTable rows={5} cols={3} minWidth={320} />
          <SkeletonCards count={4} />
        </div>
      ) : (
        <div className="space-y-4">
          {/* ---------------------------- row 1: trend + status donut */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <SectionTitle action={<span className="text-[11px] text-muted">created vs resolved</span>}>Ticket trend</SectionTitle>
              {trendRows.length === 0 || trendRows.every((r) => r.created === 0 && r.resolved === 0) ? (
                <EmptyState icon={TrendingUp} title="No tickets in range" hint="Widen the date range or clear the category filter." />
              ) : (
                <TrendLine
                  data={trendRows}
                  xKey="bucket"
                  height={250}
                  series={[
                    { key: "created", name: "Created", color: "#a855f7" },
                    { key: "resolved", name: "Resolved", color: "#10b981", dashed: true },
                  ]}
                />
              )}
            </Card>

            <Card>
              <SectionTitle>Status mix</SectionTitle>
              {statusDonut.length === 0 ? (
                <EmptyState icon={Activity} title="Nothing to show" hint="No tickets were created in this range." />
              ) : (
                <DonutChart data={statusDonut} centerLabel="tickets" height={200} />
              )}
            </Card>
          </div>

          {/* ------------------------------- row 2: priority + SLA */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <SectionTitle>Priority breakdown</SectionTitle>
              {overview ? (
                <BarBreakdown data={priorityBars} xKey="name" yKey="count" color="#8b5cf6" height={200} name="Tickets" />
              ) : (
                <SkeletonChart height={200} />
              )}
            </Card>

            <Card>
              <SectionTitle>SLA compliance</SectionTitle>
              {overview ? (
                <div className="flex h-[200px] flex-col items-center justify-center">
                  <p
                    className="text-5xl font-semibold tracking-tight"
                    style={{
                      color:
                        overview.sla.compliance_percent === null
                          ? undefined
                          : overview.sla.compliance_percent >= 90
                            ? "#10b981"
                            : overview.sla.compliance_percent >= 75
                              ? "#f59e0b"
                              : "#ef4444",
                    }}
                  >
                    {overview.sla.compliance_percent === null ? "—" : pct(overview.sla.compliance_percent, 1)}
                  </p>
                  <p className="mt-1 text-[12px] text-muted">of resolutions met their SLA deadline</p>
                  <div className="mt-4 flex gap-6 text-center">
                    <div>
                      <p className="text-lg font-semibold text-emerald-500">{overview.sla.within_sla}</p>
                      <p className="text-[11px] text-muted">within SLA</p>
                    </div>
                    <div>
                      <p className="text-lg font-semibold text-red-500">{overview.sla.breached}</p>
                      <p className="text-[11px] text-muted">breached</p>
                    </div>
                  </div>
                </div>
              ) : (
                <SkeletonChart height={200} />
              )}
            </Card>

            <Card>
              <SectionTitle>Ticket totals</SectionTitle>
              {overview ? (
                <dl className="divide-y divide-line text-[13px]">
                  {[
                    ["Total created", overview.tickets.total],
                    ["Open", overview.tickets.open],
                    ["In progress", overview.tickets.in_progress],
                    ["Pending", overview.tickets.pending],
                    ["Resolved", overview.tickets.resolved],
                    ["Closed", overview.tickets.closed],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="flex items-center justify-between py-2.5">
                      <dt className="text-muted">{label}</dt>
                      <dd className="font-semibold tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <SkeletonChart height={200} />
              )}
            </Card>
          </div>

          {/* ---------------------------- row 3: alerts */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <SectionTitle action={<span className="text-[11px] text-muted">{alertsState.data?.total ?? 0} total</span>}>
                Alert frequency
              </SectionTitle>
              {(alertsState.data?.total ?? 0) === 0 ? (
                <EmptyState icon={Siren} title="No alerts in range" hint="Threshold breaches will be charted here as they occur." />
              ) : (
                <BarBreakdown
                  data={(alertsState.data?.daily ?? []).map((p) => ({ bucket: p.bucket, count: p.count }))}
                  xKey="bucket"
                  yKey="count"
                  color="#f59e0b"
                  height={220}
                  name="Alerts"
                />
              )}
            </Card>

            <Card>
              <SectionTitle>Alerts by type</SectionTitle>
              {(alertsState.data?.by_type.length ?? 0) === 0 ? (
                <EmptyState icon={Siren} title="Nothing tripped" hint="No alerts were raised in this window." />
              ) : (
                <ul className="divide-y divide-line text-[13px]">
                  {(alertsState.data?.by_type ?? []).map((row) => (
                    <li key={row.type} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="truncate text-muted">{row.type.replaceAll("_", " ")}</span>
                      <span className="font-medium tabular-nums">{row.count}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 border-t border-line pt-3">
                <p className="caps mb-2">By severity</p>
                <div className="flex flex-wrap gap-1.5">
                  {(alertsState.data?.by_severity ?? []).map((row) => (
                    <span
                      key={row.severity}
                      className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                      style={{ color: PRIORITY_COLORS[row.severity] ?? "#94a3b8", backgroundColor: `${PRIORITY_COLORS[row.severity] ?? "#94a3b8"}1f` }}
                    >
                      {row.severity}: {row.count}
                    </span>
                  ))}
                </div>
              </div>
            </Card>
          </div>

          {/* ---------------------------- row 4: incidents */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <SectionTitle action={<span className="text-[11px] text-muted">{incidentsState.data?.total ?? 0} incidents</span>}>
                Incident trend
              </SectionTitle>
              {(incidentsState.data?.total ?? 0) === 0 ? (
                <EmptyState icon={Siren} title="No incidents in range" hint="Incidents declared in this window will appear here." />
              ) : (
                <TrendLine
                  data={(incidentsState.data?.daily ?? []).map((p) => ({ bucket: p.bucket, count: p.count }))}
                  xKey="bucket"
                  height={220}
                  area
                  series={[{ key: "count", name: "Incidents", color: "#ef4444" }]}
                />
              )}
            </Card>

            <Card>
              <SectionTitle>Incident stats</SectionTitle>
              <div className="flex items-center justify-center py-3">
                <div className="text-center">
                  <p className="text-4xl font-semibold tracking-tight">{incidentsState.data?.mttr_hours ?? "—"}</p>
                  <p className="mt-1 inline-flex items-center gap-1 text-[12px] text-muted">
                    <Clock size={12} /> hours mean time to resolve
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 border-t border-line pt-3">
                {(incidentsState.data?.by_status ?? []).map((row) => (
                  <span key={row.status} className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">
                    {row.status}: <strong className="text-ink">{row.count}</strong>
                  </span>
                ))}
                {(incidentsState.data?.by_status.length ?? 0) === 0 ? <span className="text-[12px] text-muted">No status data.</span> : null}
              </div>
            </Card>
          </div>

          {/* ---------------------------- engineer performance */}
          <Card>
            <SectionTitle action={<span className="text-[11px] text-muted">last {Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000) + 1)} days</span>}>
              Engineer performance
            </SectionTitle>
            {engineers.length === 0 ? (
              <EmptyState icon={Gauge} title="No engineer data" hint="Assign tickets to active engineers to populate this table." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-line text-[11px] uppercase tracking-wider text-muted">
                      <th className="px-3 py-2.5 font-medium">Engineer</th>
                      <th className="px-3 py-2.5 font-medium">Assigned</th>
                      <th className="px-3 py-2.5 font-medium">Resolved</th>
                      <th className="px-3 py-2.5 font-medium">Avg resolution</th>
                      <th className="px-3 py-2.5 font-medium">Open critical</th>
                    </tr>
                  </thead>
                  <tbody>
                    {engineers.map((row) => (
                      <tr key={row.engineer_id} className="border-b border-line last:border-0">
                        <td className="px-3 py-3 font-medium">{row.full_name}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted/15">
                              <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.round((row.assigned / Math.max(1, engineers.reduce((m, r) => Math.max(m, r.assigned), 1))) * 100)}%` }} />
                            </div>
                            <span className="tabular-nums">{row.assigned}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted/15">
                              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.round((row.resolved / maxResolved) * 100)}%` }} />
                            </div>
                            <span className="tabular-nums">{row.resolved}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 tabular-nums">{row.avg_resolution_hours === null ? "—" : `${row.avg_resolution_hours}h`}</td>
                        <td className="px-3 py-3">
                          <span className={row.open_critical > 0 ? "font-semibold text-red-500" : "text-muted tabular-nums"}>{row.open_critical}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* ---------------------------- infrastructure */}
          <Card>
            <SectionTitle>Infrastructure</SectionTitle>
            {(infraState.data ?? []).length === 0 ? (
              <EmptyState icon={Gauge} title="No servers" hint="Register servers to see uptime and utilisation." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-line text-[11px] uppercase tracking-wider text-muted">
                      <th className="px-3 py-2.5 font-medium">Server</th>
                      <th className="px-3 py-2.5 font-medium">Environment</th>
                      <th className="px-3 py-2.5 font-medium">Uptime</th>
                      <th className="px-3 py-2.5 font-medium">Avg CPU</th>
                      <th className="px-3 py-2.5 font-medium">Avg memory</th>
                      <th className="px-3 py-2.5 font-medium">Avg disk</th>
                      <th className="px-3 py-2.5 font-medium">Alerts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(infraState.data ?? []).map((row) => (
                      <tr key={row.server_id} className="border-b border-line last:border-0">
                        <td className="px-3 py-3 font-medium">
                          {row.name}
                          {!row.is_active ? <span className="ml-2 text-[11px] text-muted">(disabled)</span> : null}
                        </td>
                        <td className="px-3 py-3 text-muted">{row.environment}</td>
                        <td className="px-3 py-3">
                          <span
                            className="font-medium tabular-nums"
                            style={{ color: row.uptime_percent === null ? undefined : row.uptime_percent >= 99.5 ? "#10b981" : row.uptime_percent >= 97 ? "#f59e0b" : "#ef4444" }}
                          >
                            {row.uptime_percent === null ? "—" : pct(row.uptime_percent, 2)}
                          </span>
                        </td>
                        <td className="px-3 py-3 tabular-nums">{row.avg_cpu === null ? "—" : pct(row.avg_cpu, 0)}</td>
                        <td className="px-3 py-3 tabular-nums">{row.avg_memory === null ? "—" : pct(row.avg_memory, 0)}</td>
                        <td className="px-3 py-3 tabular-nums">{row.avg_disk === null ? "—" : pct(row.avg_disk, 0)}</td>
                        <td className="px-3 py-3">
                          <span className="tabular-nums">{row.alert_count}</span>
                          {row.open_alerts > 0 ? (
                            <span className="ml-2 rounded-full bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-500">
                              {row.open_alerts} open
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* category counts */}
          {overview && overview.tickets.by_category.length > 0 ? (
            <Card>
              <SectionTitle>Tickets by category</SectionTitle>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {overview.tickets.by_category.map((row) => (
                  <div key={row.category} className="rounded-lg border border-line p-3">
                    <p className="truncate text-[12px] text-muted">{row.category}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted/15">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.round((row.count / Math.max(1, overview.tickets.by_category[0].count)) * 100)}%`,
                            backgroundColor: CHART_COLORS[0],
                          }}
                        />
                      </div>
                      <span className="text-[13px] font-semibold tabular-nums">{row.count}</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}

function statusCount(overview: AnalyticsOverview, status: string): number {
  switch (status) {
    case "Open":
      return overview.tickets.open;
    case "In Progress":
      return overview.tickets.in_progress;
    case "Pending":
      return overview.tickets.pending;
    case "Resolved":
      return overview.tickets.resolved;
    case "Closed":
      return overview.tickets.closed;
    default:
      return 0;
  }
}
