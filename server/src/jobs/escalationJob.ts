import type { Alert } from "@pulsedesk/shared/types";
import { env } from "../config/env";
import { requireAdmin } from "../lib/supabase";
import { emitToStaff } from "../sockets";
import { logAudit } from "../services/audit.service";
import { notifyRoles } from "../services/notification.service";

/**
 * Escalation job: High/Critical alerts still unacknowledged after
 * ALERT_ESCALATION_MINUTES are moved to Escalated and pushed to admins.
 * Runs once a minute.
 */
export async function runEscalation(): Promise<void> {
  if (!env.isDatabaseConfigured) return;

  try {
    const db = requireAdmin();
    const cutoff = new Date(Date.now() - env.alertEscalationMinutes * 60_000).toISOString();

    const { data: stale } = await db
      .from("alerts")
      .select("*")
      .eq("status", "Open")
      .in("severity", ["High", "Critical"])
      .lt("opened_at", cutoff)
      .limit(50);

    for (const alert of (stale ?? []) as Alert[]) {
      const { data: escalated } = await db
        .from("alerts")
        .update({ status: "Escalated", escalated_at: new Date().toISOString() })
        .eq("id", alert.id)
        .eq("status", "Open")
        .select("*, server:servers(name)")
        .maybeSingle();
      if (!escalated) continue;

      emitToStaff("alert:updated", escalated);
      await notifyRoles(
        ["ADMIN"],
        {
          title: `Escalated: ${escalated.alert_type} on ${escalated.server?.name ?? "server"}`,
          body: escalated.message,
          link: "/monitoring",
        },
      );
      await logAudit({
        actorId: null,
        action: "alert.auto_escalate",
        entityType: "alert",
        entityId: alert.id,
        metadata: { minutes_open: env.alertEscalationMinutes },
      });
    }
  } catch (err) {
    console.error("[escalation] run failed:", err instanceof Error ? err.message : err);
  }
}

export function startEscalationJob(): NodeJS.Timeout | null {
  const timer = setInterval(() => void runEscalation(), 60_000);
  timer.unref?.();
  return timer;
}
