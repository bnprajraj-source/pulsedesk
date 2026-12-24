import type { Alert, AlertType, Server, ServerMetric, TicketPriority } from "@pulsedesk/shared/types";
import { requireAdmin } from "../lib/supabase";
import { emitToStaff, emitToUser } from "../sockets";
import { logAudit } from "./audit.service";
import { notify, notifyRoles } from "./notification.service";

export interface MetricSnapshot {
  cpu_percent: number;
  memory_percent: number;
  disk_percent: number;
  is_available: boolean;
  api_response_time_ms?: number | null;
  source?: "agent" | "probe" | "demo";
}

interface Breach {
  type: AlertType;
  severity: TicketPriority;
  message: string;
}

const ACTIVE_STATUSES = ["Open", "Acknowledged", "Escalated"] as const;
const ACTIVE_INCIDENT_STATUSES = ["Investigating", "Identified", "Monitoring"] as const;

/** Evaluate a metric snapshot against a server's configured thresholds. */
export function detectBreaches(server: Server, m: MetricSnapshot): Breach[] {
  const breaches: Breach[] = [];
  if (m.cpu_percent >= Number(server.cpu_threshold)) {
    breaches.push({
      type: "CPU_THRESHOLD",
      severity: "High",
      message: `CPU reached ${m.cpu_percent.toFixed(1)}% on ${server.name} (threshold ${server.cpu_threshold}%)`,
    });
  }
  if (m.memory_percent >= Number(server.memory_threshold)) {
    breaches.push({
      type: "MEMORY_THRESHOLD",
      severity: "High",
      message: `Memory reached ${m.memory_percent.toFixed(1)}% on ${server.name} (threshold ${server.memory_threshold}%)`,
    });
  }
  if (m.disk_percent >= Number(server.disk_threshold)) {
    breaches.push({
      type: "DISK_THRESHOLD",
      severity: "Critical",
      message: `Disk reached ${m.disk_percent.toFixed(1)}% on ${server.name} (threshold ${server.disk_threshold}%)`,
    });
  }
  if (!m.is_available) {
    // Probe failures are website downtime; agent-reported failures are server downtime.
    breaches.push(
      m.source === "probe"
        ? {
            type: "WEBSITE_DOWN",
            severity: "Critical",
            message: `Health check failed for ${server.name}${server.health_check_url ? ` (${server.health_check_url})` : ""}`,
          }
        : {
            type: "SERVER_DOWN",
            severity: "Critical",
            message: `${server.name} is unavailable (health check failed)`,
          },
    );
  }
  if (
    m.api_response_time_ms != null &&
    m.api_response_time_ms >= Number(server.response_time_threshold_ms)
  ) {
    breaches.push({
      type: "API_RESPONSE_TIME",
      severity: "Medium",
      message: `API response time ${Math.round(m.api_response_time_ms)}ms on ${server.name} exceeded ${server.response_time_threshold_ms}ms`,
    });
  }
  return breaches;
}

/**
 * Open a single incident for a critical breach, reusing an already-active
 * incident for the same server so repeated failures never duplicate work.
 */
async function ensureIncident(server: Server, breach: Breach): Promise<string | null> {
  const db = requireAdmin();
  const { data: existing } = await db
    .from("incidents")
    .select("id")
    .eq("server_id", server.id)
    .in("status", [...ACTIVE_INCIDENT_STATUSES])
    .limit(1)
    .maybeSingle();

  if (existing) return existing.id as string;

  const { data: incident, error } = await db
    .from("incidents")
    .insert({
      title: `Critical infrastructure alert: ${breach.type.replace(/_/g, " ").toLowerCase()} on ${server.name}`,
      description: breach.message,
      priority: "Critical",
      server_id: server.id,
      status: "Investigating",
    })
    .select("id")
    .single();

  if (error || !incident) {
    console.error("[alerts] incident auto-create failed:", error?.message);
    return null;
  }

  const payload = { id: incident.id, title: breach.message, priority: "Critical", status: "Investigating" };
  emitToRolesSafe(payload);
  await notifyRoles(
    ["ADMIN", "ENGINEER"],
    {
      title: "Incident auto-created from critical alert",
      body: breach.message,
      link: `/incidents/${incident.id}`,
    },
  );
  await logAudit({
    actorId: null,
    action: "incident.auto_create",
    entityType: "incident",
    entityId: incident.id,
    metadata: { server: server.name, alert_type: breach.type },
  });
  return incident.id as string;
}

async function openAlertIfNeeded(server: Server, breach: Breach): Promise<Alert | null> {
  const db = requireAdmin();
  const { data: active } = await db
    .from("alerts")
    .select("id")
    .eq("server_id", server.id)
    .eq("alert_type", breach.type)
    .in("status", [...ACTIVE_STATUSES])
    .limit(1)
    .maybeSingle();

  if (active) return null;

  const incidentId = breach.severity === "Critical" ? await ensureIncident(server, breach) : null;
  const { data: alert, error } = await db
    .from("alerts")
    .insert({
      server_id: server.id,
      incident_id: incidentId,
      alert_type: breach.type,
      severity: breach.severity,
      message: breach.message,
      status: "Open",
    })
    .select("*")
    .single();

  if (error || !alert) {
    console.error("[alerts] insert failed:", error?.message);
    return null;
  }

  emitToStaff("alert:new", alert);
  await notifyRoles(
    ["ADMIN", "ENGINEER"],
    { title: `${breach.severity} alert: ${breach.type.replace(/_/g, " ")}`, body: breach.message, link: "/monitoring" },
  );
  await logAudit({
    actorId: null,
    action: "alert.open",
    entityType: "alert",
    entityId: alert.id,
    metadata: { server: server.name, type: breach.type, severity: breach.severity },
  });
  return alert as Alert;
}

function emitToRolesSafe(payload: unknown): void {
  emitToStaff("incident:created", payload);
}

/** Raise a single critical alert when a previously-seen agent stops checking in. */
export async function evaluateAgentHeartbeat(server: Server, lastSeenAt: string): Promise<Alert | null> {
  const ageSeconds = Math.max(0, Math.floor((Date.now() - Date.parse(lastSeenAt)) / 1000));
  return openAlertIfNeeded(server, {
    type: "SERVER_DOWN",
    severity: "Critical",
    message: `Monitoring agent heartbeat expired for ${server.name}; last seen ${ageSeconds}s ago`,
  });
}

/**
 * Evaluate one metric snapshot: raise deduplicated alerts, auto-create
 * incidents for critical breaches, resolve alerts whose condition recovered
 * and emit real-time updates.
 */
export async function evaluateServerMetrics(
  server: Server,
  snapshot: MetricSnapshot,
): Promise<Alert[]> {
  const db = requireAdmin();
  const breaches = detectBreaches(server, snapshot);
  const raised: Alert[] = [];

  for (const breach of breaches) {
    const alert = await openAlertIfNeeded(server, breach);
    if (alert) raised.push(alert);
  }

  // Recovery: close active alerts whose triggering condition has cleared.
  const breachTypes = new Set(breaches.map((b) => b.type));
  const { data: activeAlerts } = await db
    .from("alerts")
    .select("*")
    .eq("server_id", server.id)
    .in("status", [...ACTIVE_STATUSES]);

  for (const alert of (activeAlerts ?? []) as Alert[]) {
    if (breachTypes.has(alert.alert_type as AlertType)) continue;
    const { data: updated } = await db
      .from("alerts")
      .update({ status: "Resolved", resolved_at: new Date().toISOString() })
      .eq("id", alert.id)
      .eq("server_id", server.id)
      .in("status", [...ACTIVE_STATUSES])
      .select("*")
      .single();
    if (updated) {
      emitToStaff("alert:updated", updated);
      await notifyRoles(
        ["ADMIN", "ENGINEER"],
        { title: "Alert recovered", body: `${alert.alert_type} on ${server.name} returned to normal`, link: "/monitoring" },
        undefined,
      );
    }
  }

  return raised;
}

/** Record a metric and run alert evaluation + real-time fan-out. */
export async function recordMetric(
  server: Server,
  metric: Omit<ServerMetric, "id" | "collected_at" | "server_id">,
): Promise<ServerMetric | null> {
  const db = requireAdmin();
  const { data, error } = await db
    .from("server_metrics")
    .insert({ ...metric, server_id: server.id })
    .select("*")
    .single();

  if (error || !data) {
    console.error("[metrics] insert failed:", error?.message);
    return null;
  }

  const saved = data as ServerMetric;
  emitToStaff("metric:new", saved);
  await evaluateServerMetrics(server, {
    cpu_percent: saved.cpu_percent,
    memory_percent: saved.memory_percent,
    disk_percent: saved.disk_percent,
    is_available: saved.is_available,
    api_response_time_ms: saved.api_response_time_ms,
    source: saved.source,
  });
  return saved;
}

/** Resolve alerts manually from the UI (ADMIN/ENGINEER). */
export async function resolveAlert(alertId: string, actorId: string): Promise<Alert | null> {
  const db = requireAdmin();
  const { data, error } = await db
    .from("alerts")
    .update({ status: "Resolved", resolved_at: new Date().toISOString() })
    .eq("id", alertId)
    .in("status", [...ACTIVE_STATUSES])
    .select("*, server:servers(name)")
    .maybeSingle();

  if (error || !data) return null;
  emitToStaff("alert:updated", data);
  await logAudit({ actorId, action: "alert.resolve", entityType: "alert", entityId: alertId });
  return data as Alert;
}
