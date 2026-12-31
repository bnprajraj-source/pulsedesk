import type {
  Alert,
  AnalyticsOverview,
  EngineerPerformanceRow,
  Incident,
  Server,
  ServerMetric,
  Ticket,
  TicketPriority,
  TrendPoint,
} from "@pulsedesk/shared/types";
import { requireAdmin } from "../lib/supabase";

export interface DateRange {
  from: Date;
  to: Date;
}

export const DEFAULT_RANGE_DAYS = 30;

export function defaultRange(): DateRange {
  const to = new Date();
  const from = new Date(to.getTime() - DEFAULT_RANGE_DAYS * 86_400_000);
  return { from, to };
}

export function parseRange(fromRaw?: string, toRaw?: string): DateRange {
  const from = fromRaw ? new Date(fromRaw) : undefined;
  const to = toRaw ? new Date(toRaw) : undefined;
  if (from && to && !Number.isNaN(from.getTime()) && !Number.isNaN(to.getTime())) {
    return { from, to };
  }
  return defaultRange();
}

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function bucketize(rows: Array<{ bucket: string; count: number }>): TrendPoint[] {
  const map = new Map<string, number>();
  for (const row of rows) map.set(row.bucket, (map.get(row.bucket) ?? 0) + row.count);
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([bucket, count]) => ({ bucket, count }));
}

function dailyBuckets(range: DateRange): string[] {
  const keys: string[] = [];
  const cursor = new Date(range.from);
  while (cursor <= range.to) {
    keys.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return keys;
}

function fillDaily(range: DateRange, counts: Map<string, number>): TrendPoint[] {
  return dailyBuckets(range).map((bucket) => ({ bucket, count: counts.get(bucket) ?? 0 }));
}

/** Main dashboard numbers: tickets, incidents, alerts, uptime and SLA. */
export async function buildOverview(range: DateRange, category?: string, orgId?: string): Promise<AnalyticsOverview> {
  const db = requireAdmin();

  let ticketQuery = db.from("tickets").select("id,status,priority,category,created_at,resolved_at,due_at");
  if (orgId) ticketQuery = ticketQuery.eq("organization_id", orgId);

  ticketQuery = ticketQuery
    .gte("created_at", range.from.toISOString())
    .lte("created_at", range.to.toISOString())
    .is("archived_at", null);
  if (category) ticketQuery = ticketQuery.eq("category", category);

  const [ticketsRes, incidentsRes, alertsRes, metricsRes] = await Promise.all([
    ticketQuery,
    db.from("incidents").select("id,status,started_at,resolved_at").gte("created_at", range.from.toISOString()).lte("created_at", range.to.toISOString()),
    db.from("alerts").select("id,severity,status,opened_at").gte("opened_at", range.from.toISOString()).lte("opened_at", range.to.toISOString()),
    db.from("server_metrics").select("id,is_available").gte("collected_at", range.from.toISOString()).lte("collected_at", range.to.toISOString()).limit(5000),
  ]);

  const tickets = (ticketsRes.data ?? []) as Array<Pick<Ticket, "status" | "priority" | "category" | "resolved_at" | "due_at">>;
  const incidents = (incidentsRes.data ?? []) as Array<Pick<Incident, "status" | "started_at" | "resolved_at">>;
  const alerts = (alertsRes.data ?? []) as Array<Pick<Alert, "severity" | "status">>;
  const metrics = (metricsRes.data ?? []) as Array<Pick<ServerMetric, "is_available">>;

  const countStatus = (status: string) => tickets.filter((t) => t.status === status).length;
  const byPriority = { Low: 0, Medium: 0, High: 0, Critical: 0 } as Record<TicketPriority, number>;
  const byCategoryMap = new Map<string, number>();
  for (const ticket of tickets) {
    byPriority[ticket.priority] += 1;
    byCategoryMap.set(ticket.category, (byCategoryMap.get(ticket.category) ?? 0) + 1);
  }

  const resolved = tickets.filter((t) => t.resolved_at);
  const resolutions = resolved
    .filter((t) => t.resolved_at && t.due_at)
    .map((t): number => (t.resolved_at! <= t.due_at! ? 1 : 0));
  const slaCompliance = resolutions.length
    ? (resolutions.reduce((a, b) => a + b, 0) / resolutions.length) * 100
    : null;

  const incidentDurations = incidents
    .filter((i) => i.resolved_at)
    .map((i) => (new Date(i.resolved_at!).getTime() - new Date(i.started_at).getTime()) / 3_600_000);
  const mttr = incidentDurations.length
    ? incidentDurations.reduce((a, b) => a + b, 0) / incidentDurations.length
    : null;

  const uptime = metrics.length
    ? (metrics.filter((m) => m.is_available).length / metrics.length) * 100
    : null;

  return {
    tickets: {
      total: tickets.length,
      open: countStatus("Open"),
      in_progress: countStatus("In Progress"),
      pending: countStatus("Pending"),
      resolved: countStatus("Resolved"),
      closed: countStatus("Closed"),
      by_priority: byPriority,
      by_category: [...byCategoryMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([cat, count]) => ({ category: cat, count })),
    },
    incidents: {
      total: incidents.length,
      active: incidents.filter((i) => !["Resolved", "Closed"].includes(i.status)).length,
      resolved: incidents.filter((i) => ["Resolved", "Closed"].includes(i.status)).length,
      mttr_hours: mttr === null ? null : Math.round(mttr * 10) / 10,
    },
    alerts: {
      total: alerts.length,
      open: alerts.filter((a) => ["Open", "Escalated"].includes(a.status)).length,
      critical: alerts.filter((a) => a.severity === "Critical").length,
    },
    uptime_percent: uptime === null ? null : Math.round(uptime * 100) / 100,
    sla: {
      compliance_percent: slaCompliance === null ? null : Math.round(slaCompliance * 10) / 10,
      breached: resolutions.filter((v) => v === 0).length,
      within_sla: resolutions.filter((v) => v === 1).length,
    },
  };
}

/** Daily created/resolved ticket volume for trend charts. */
export async function buildTicketTrends(range: DateRange, orgId?: string): Promise<{ created: TrendPoint[]; resolved: TrendPoint[] }> {
  const db = requireAdmin();
  let ticketQuery = db.from("tickets").select("created_at,resolved_at");
  if (orgId) ticketQuery = ticketQuery.eq("organization_id", orgId);

  const { data } = await ticketQuery
    .gte("created_at", range.from.toISOString())
    .lte("created_at", range.to.toISOString())
    .is("archived_at", null)
    .limit(5000);

  const created = new Map<string, number>();
  const resolved = new Map<string, number>();
  for (const row of (data ?? []) as Array<{ created_at: string; resolved_at: string | null }>) {
    const cKey = dayKey(row.created_at);
    created.set(cKey, (created.get(cKey) ?? 0) + 1);
    if (row.resolved_at) {
      const rKey = dayKey(row.resolved_at);
      resolved.set(rKey, (resolved.get(rKey) ?? 0) + 1);
    }
  }
  return { created: fillDaily(range, created), resolved: fillDaily(range, resolved) };
}

/** Per-engineer resolution statistics. */
export async function buildEngineerPerformance(range: DateRange, orgId?: string): Promise<EngineerPerformanceRow[]> {
  const db = requireAdmin();
  let profileQuery = db.from("profiles").select("id, full_name").eq("role", "ENGINEER").eq("is_active", true);
  let ticketQuery = db.from("tickets").select("assignee_id,status,resolved_at,created_at,priority").not("assignee_id", "is", null);

  if (orgId) {
    profileQuery = profileQuery.eq("organization_id", orgId);
    ticketQuery = ticketQuery.eq("organization_id", orgId);
  }

  const [profilesRes, ticketsRes] = await Promise.all([
    profileQuery,
    ticketQuery
      .gte("created_at", range.from.toISOString())
      .lte("created_at", range.to.toISOString())
      .is("archived_at", null)
      .limit(5000),
  ]);

  const profiles = (profilesRes.data ?? []) as Array<{ id: string; full_name: string }>;
  const tickets = (ticketsRes.data ?? []) as Array<{
    assignee_id: string;
    status: string;
    resolved_at: string | null;
    created_at: string;
    priority: TicketPriority;
  }>;

  return profiles
    .map((profile) => {
      const mine = tickets.filter((t) => t.assignee_id === profile.id);
      const resolvedOnes = mine.filter((t) => t.resolved_at);
      const durations = resolvedOnes.map(
        (t) => (new Date(t.resolved_at!).getTime() - new Date(t.created_at).getTime()) / 3_600_000,
      );
      return {
        engineer_id: profile.id,
        full_name: profile.full_name,
        assigned: mine.length,
        resolved: resolvedOnes.length,
        avg_resolution_hours: durations.length
          ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10
          : null,
        open_critical: mine.filter((t) => t.priority === "Critical" && !["Resolved", "Closed"].includes(t.status)).length,
      };
    })
    .sort((a, b) => b.resolved - a.resolved);
}

/** Server health, uptime and per-server alert frequency. */
export async function buildInfrastructure(range: DateRange, orgId?: string) {
  const db = requireAdmin();
  let serverQuery = db.from("servers").select("*").order("name");
  let metricQuery = db.from("server_metrics").select("server_id,is_available,cpu_percent,memory_percent,disk_percent,collected_at");
  let alertQuery = db.from("alerts").select("server_id,severity,status");

  if (orgId) {
    serverQuery = serverQuery.eq("organization_id", orgId);
    metricQuery = metricQuery.eq("organization_id", orgId);
    alertQuery = alertQuery.eq("organization_id", orgId);
  }

  const [serversRes, metricsRes, alertsRes] = await Promise.all([
    serverQuery,
    metricQuery.gte("collected_at", range.from.toISOString()).lte("collected_at", range.to.toISOString()).limit(5000),
    alertQuery.gte("opened_at", range.from.toISOString()).lte("opened_at", range.to.toISOString()).limit(5000),
  ]);

  const servers = (serversRes.data ?? []) as Server[];
  const metrics = (metricsRes.data ?? []) as Array<{
    server_id: string;
    is_available: boolean;
    cpu_percent: number;
    memory_percent: number;
    disk_percent: number;
    collected_at: string;
  }>;
  const alerts = (alertsRes.data ?? []) as Array<Pick<Alert, "server_id" | "severity" | "status">>;

  return servers.map((server) => {
    const own = metrics.filter((m) => m.server_id === server.id);
    const avg = (pick: (m: (typeof own)[number]) => number) =>
      own.length ? Math.round((own.reduce((sum, m) => sum + pick(m), 0) / own.length) * 10) / 10 : null;
    return {
      server_id: server.id,
      name: server.name,
      environment: server.environment,
      is_active: server.is_active,
      uptime_percent: own.length
        ? Math.round(((own.filter((m) => m.is_available).length / own.length) * 100) * 100) / 100
        : null,
      avg_cpu: avg((m) => Number(m.cpu_percent)),
      avg_memory: avg((m) => Number(m.memory_percent)),
      avg_disk: avg((m) => Number(m.disk_percent)),
      samples: own.length,
      alert_count: alerts.filter((a) => a.server_id === server.id).length,
      open_alerts: alerts.filter((a) => a.server_id === server.id && ["Open", "Escalated"].includes(a.status)).length,
    };
  });
}

/** Alert frequency by day and breakdown by type/severity. */
export async function buildAlertStats(range: DateRange, orgId?: string) {
  const db = requireAdmin();
  let alertQuery = db.from("alerts").select("alert_type,severity,status,opened_at");

  if (orgId) alertQuery = alertQuery.eq("organization_id", orgId);

  const { data } = await alertQuery
    .gte("opened_at", range.from.toISOString())
    .lte("opened_at", range.to.toISOString())
    .limit(5000);

  const rows = (data ?? []) as Array<Pick<Alert, "alert_type" | "severity" | "status" | "opened_at">>;
  const daily = new Map<string, number>();
  const byType = new Map<string, number>();
  const bySeverity = new Map<string, number>();
  for (const row of rows) {
    const key = dayKey(row.opened_at);
    daily.set(key, (daily.get(key) ?? 0) + 1);
    byType.set(row.alert_type, (byType.get(row.alert_type) ?? 0) + 1);
    bySeverity.set(row.severity, (bySeverity.get(row.severity) ?? 0) + 1);
  }

  return {
    daily: fillDaily(range, daily),
    by_type: [...byType.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    by_severity: [...bySeverity.entries()].map(([severity, count]) => ({ severity, count })),
    total: rows.length,
  };
}

/** Incident creation trend and status mix. */
export async function buildIncidentStats(range: DateRange, orgId?: string) {
  const db = requireAdmin();
  let incidentQuery = db.from("incidents").select("status,priority,created_at,resolved_at,started_at");

  if (orgId) incidentQuery = incidentQuery.eq("organization_id", orgId);

  const { data } = await incidentQuery
    .gte("created_at", range.from.toISOString())
    .lte("created_at", range.to.toISOString())
    .limit(5000);

  const rows = (data ?? []) as Array<Pick<Incident, "status" | "priority" | "created_at" | "resolved_at" | "started_at">>;
  const daily = new Map<string, number>();
  const byStatus = new Map<string, number>();
  for (const row of rows) {
    const key = dayKey(row.created_at);
    daily.set(key, (daily.get(key) ?? 0) + 1);
    byStatus.set(row.status, (byStatus.get(row.status) ?? 0) + 1);
  }

  const durations = rows
    .filter((r) => r.resolved_at)
    .map((r) => (new Date(r.resolved_at!).getTime() - new Date(r.started_at).getTime()) / 3_600_000);

  return {
    daily: fillDaily(range, daily),
    by_status: [...byStatus.entries()].map(([status, count]) => ({ status, count })),
    total: rows.length,
    mttr_hours: durations.length
      ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10
      : null,
  };
}

export { bucketize };
