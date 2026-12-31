import type { Ticket } from "@pulsedesk/shared/types";
import { env } from "../config/env";
import { requireAdmin } from "../lib/supabase";
import { checkSlaBreach } from "../services/ticket.service";
import { notify } from "../services/notification.service";
import { logAudit } from "../services/audit.service";

/**
 * SLA breach check job: scans active tickets whose due_at is approaching
 * and emits notifications for tickets breaching or approaching their SLA.
 * Runs hourly.
 */
export async function runSlaCheck(): Promise<void> {
  if (!env.isDatabaseConfigured) return;

  try {
    const db = requireAdmin();
    const now = new Date();

    // Fetch all non-archived tickets with a due date
    const { data: tickets, error } = await db
      .from("tickets")
      .select("*, requester:profiles!tickets_requester_id_fkey(id,full_name,email), assignee:profiles!tickets_assignee_id_fkey(id,full_name,email)")
      .eq("archived_at", null);

    if (error || !tickets) {
      console.error("[sla-check] fetch failed:", error?.message);
      return;
    }

    for (const ticket of tickets as Ticket[]) {
      const dueAt = ticket.due_at;
      if (!dueAt) continue;

      // Compute SLA breach status
      const dueInfo = checkSlaBreach(dueAt);

      // If SLA is breached or expiring soon, emit notification
      if (dueInfo.isBreached || dueInfo.isExpiringSoon) {
        const dueInfo2 = checkSlaBreach(dueAt, 1440); // 24h margin
        const message = dueInfo2.message ?? "";

        // Determine who to notify
        const recipients: Array<{ recipientId: string; title: string; body: string; link: string }> = [];

        // Notify the requester
        if (ticket.requester_id) {
          recipients.push({
            recipientId: ticket.requester_id,
            title: `SLA ${ticket.priority} ticket #${ticket.number} ${dueInfo2.isBreached ? "breached" : "approaching deadline"}`,
            body: `${ticket.title}${message ? `: ${message}` : ``}\nDue: ${new Date(dueAt).toLocaleString()}`,
            link: `/tickets/${ticket.id}`,
          });
        }

        // Notify the assignee if different from requester
        if (ticket.assignee_id && ticket.assignee_id !== ticket.requester_id) {
          recipients.push({
            recipientId: ticket.assignee_id,
            title: `SLA ${ticket.priority} ticket #${ticket.number} ${dueInfo2.isBreached ? "breached" : "approaching deadline"}`,
            body: `${ticket.title}${message ? `: ${message}` : ``}\nDue: ${new Date(dueAt).toLocaleString()}`,
            link: `/tickets/${ticket.id}`,
          });
        }

        // Notify admins and engineers
        if (recipients.length > 0) {
          await notify(
            recipients.map((r) => ({
              recipientId: r.recipientId,
              title: r.title,
              body: r.body,
              link: r.link,
            })),
          );
        }

        // Log the SLA check
        await logAudit({
          actorId: null,
          action: "sla.check",
          entityType: "ticket",
          entityId: ticket.id,
          metadata: { priority: ticket.priority, isBreached: dueInfo.isBreached, isExpiringSoon: dueInfo.isExpiringSoon, minutesRemaining: dueInfo.minutesRemaining },
        });
      }
    }
  } catch (err) {
    console.error("[sla-check] run failed:", err instanceof Error ? err.message : err);
  }
}

export function startSlaCheckJob(): NodeJS.Timeout | null {
  const timer = setInterval(() => void runSlaCheck(), 3_600_000); // hourly
  timer.unref?.();
  return timer;
}
