import type { Alert, AlertType, Server, ServerMetric, TicketPriority } from "@pulsedesk/shared/types";
import { requireAdmin } from "../lib/supabase";
import { emitToStaff } from "../sockets";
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

async function openAlertIfNeeded(server: Server, breach: Breach): Promise<Alert | null> {
  const db = requireAdmin();
  const { data, error } = await db.rpc("raise_correlated_alert", {
    p_server_id: server.id,
    p_server_name: server.name,
    p_alert_type: breach.type,
    p_severity: breach.severity,
    p_message: breach.message,
    p_correlation_window_seconds: 600,
  });

  if (error) {
    console.error("[alerts] correlation failed:", error.message);
    throw new Error(`Alert correlation failed: ${error.message}`);
  }

  const result = Array.isArray(data) ? data[0] : data;
  if (!result?.alert_data) {
    throw new Error("Alert correlation returned no alert record");
  }
  if (!result.alert_created) return null;

  const alert = result.alert_data as Alert;
  const incidentId = alert.incident_id;
  if (result.incident_created && incidentId) {
    emitToStaff("incident:created", {
      id: incidentId,
      title: `Critical infrastructure alert: ${breach.type.replace(/_/g, " ").toLowerCase()} on ${server.name}`,
      description: breach.message,
      priority: "Critical",
      status: "Investigating",
      server_id: server.id,
    });
    await notifyRoles(
      ["ADMIN", "ENGINEER"],
      {
        title: "Incident auto-created from critical alert",
        body: breach.message,
        link: `/incidents/${incidentId}`,
      },
    );
    await logAudit({
      actorId: null,
      action: "incident.auto_create",
      entityType: "incident",
      entityId: incidentId,
      metadata: { server: server.name, alert_type: breach.type },
    });
  }

  emitToStaff("alert:new", alert);
  await notifyRoles(
    ["ADMIN", "ENGINEER"],
    {
      title: result.correlation_reason === "registered_dependency"
        ? `${breach.severity} alert correlated to an active incident`
        : `${breach.severity} alert: ${breach.type.replace(/_/g, " ")}`,
      body: breach.message,
      link: incidentId ? `/incidents/${incidentId}` : "/monitoring",
    },
  );
  await logAudit({
    actorId: null,
    action: result.correlation_reason === "registered_dependency" ? "alert.correlate" : "alert.open",
    entityType: "alert",
    entityId: alert.id,
    metadata: {
      server: server.name,
      type: breach.type,
      severity: breach.severity,
      incident_id: incidentId,
      correlation_reason: result.correlation_reason,
      related_server_id: result.related_server_id,
    },
  });
  return alert;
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
