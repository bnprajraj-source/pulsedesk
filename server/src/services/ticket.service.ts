import type { Ticket, UserRole, TicketFeedback } from "@pulsedesk/shared/types";
import { requireAdmin } from "../lib/supabase";
import { emitToRoles, emitToUser } from "../sockets";
import { logAudit } from "./audit.service";
import { notify } from "./notification.service";
import { env } from "../config/env";

/** Fetch a ticket and verify the caller may see it (mirrors PostgreSQL RLS). */
export async function getAccessibleTicket(
  ticketId: string,
  userId: string,
  role: UserRole,
): Promise<Ticket | null> {
  const db = requireAdmin();
  const { data, error } = await db
    .from("tickets")
    .select("*, requester:profiles!tickets_requester_id_fkey(id,full_name,email), assignee:profiles!tickets_assignee_id_fkey(id,full_name,email)")
    .eq("id", ticketId)
    .is("archived_at", null)
    .maybeSingle();

  if (error || !data) return null;
  const ticket = data as unknown as Ticket;
  if (role === "ADMIN" || role === "VIEWER" || role === "ENGINEER") return ticket;
  if (ticket.requester_id === userId || ticket.assignee_id === userId) return ticket;
  return null;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Apply role-based row scoping to a ticket list query (PostgREST builder). */
export function scopeTicketQuery(query: any, userId: string, role: UserRole) {
  if (role === "EMPLOYEE") return query.eq("requester_id", userId);
  if (role === "ENGINEER") {
    return query.or(`requester_id.eq.${userId},assignee_id.eq.${userId}`);
  }
  return query; // ADMIN and VIEWER see everything
}

/** Look up the active SLA policy for a priority and compute the due date. */
export async function computeDueAt(
  priority: string,
  from: Date = new Date(),
): Promise<{ due_at: string | null; sla_policy_id: string | null }> {
  try {
    const db = requireAdmin();
    const { data } = await db
      .from("sla_policies")
      .select("id, resolution_minutes")
      .eq("priority", priority)
      .eq("is_active", true)
      .maybeSingle();
    if (!data) return { due_at: null, sla_policy_id: null };
    const due = new Date(from.getTime() + Number(data.resolution_minutes) * 60_000);
    return { due_at: due.toISOString(), sla_policy_id: data.id as string };
  } catch {
    return { due_at: null, sla_policy_id: null };
  }
}

/** Check if a ticket is approaching its SLA deadline and return breach status. */
export function checkSlaBreach(dueAt: string | null, marginMinutes: number = 60): {
  isBreached: boolean;
  isExpiringSoon: boolean;
  minutesRemaining: number | null;
  message: string | null;
} {
  if (!dueAt) return { isBreached: false, isExpiringSoon: false, minutesRemaining: null, message: null };

  const due = new Date(dueAt);
  const now = new Date();
  const totalMinutes = Math.max(0, (due.getTime() - now.getTime()) / 60_000);
  const isBreached = totalMinutes <= 0;
  const isExpiringSoon = totalMinutes > 0 && totalMinutes <= marginMinutes;

  let message: string | null = null;
  if (isBreached) {
    message = "SLA breached — overdue for resolution";
  } else if (isExpiringSoon) {
    const minutes = Math.round(totalMinutes);
    message = `SLA deadline approaching in ${minutes} minute${minutes !== 1 ? "s" : ""}`;
  }

  return { isBreached, isExpiringSoon, minutesRemaining: Math.round(totalMinutes), message };
}

/** Fan-out + real-time emit for a created or updated ticket. */
export async function publishTicketEvent(
  kind: "created" | "updated",
  ticket: Ticket,
  actorId: string,
): Promise<void> {
  const event = kind === "created" ? "ticket:created" : "ticket:updated";
  emitToRoles(["ADMIN", "ENGINEER"], event, ticket);
  if (ticket.requester_id) emitToUser(ticket.requester_id, event, ticket);
  if (ticket.assignee_id) emitToUser(ticket.assignee_id, event, ticket);

  if (kind === "created") {
    // Check SLA breach status for the new ticket and include it in the notification
    const dueInfo = checkSlaBreach(ticket.due_at);
    const slaInfo = dueInfo.message
      ? `\n${dueInfo.message}`
      : "";

    const recipients: Array<{ recipientId: string }> = [];
    if (ticket.assignee_id && ticket.assignee_id !== actorId) {
      recipients.push({ recipientId: ticket.assignee_id });
    } else {
      // Unassigned: alert the whole support queue.
      const db = requireAdmin();
      const { data: engineers } = await db
        .from("profiles")
        .select("id")
        .in("role", ["ADMIN", "ENGINEER"])
        .eq("is_active", true);
      for (const row of engineers ?? []) {
        if (row.id !== actorId) recipients.push({ recipientId: row.id });
      }
    }
    await notify(
      recipients.map((r) => ({
        recipientId: r.recipientId,
        title: `New ticket #${ticket.number}: ${ticket.title}`,
        body: `${ticket.priority} priority · ${ticket.category}${slaInfo}`,
        link: `/tickets/${ticket.id}`,
      })),
    );
    await logAudit({
      actorId,
      action: "ticket.create",
      entityType: "ticket",
      entityId: ticket.id,
      metadata: { number: ticket.number, priority: ticket.priority },
    });
  }
}

/** Submit ticket feedback/rating from the requester. */
export async function submitTicketFeedback(
  ticketId: string,
  requesterId: string,
  rating: number,
  title: string,
  comment: string | null,
  isAnonymous: boolean
): Promise<TicketFeedback | null> {
  const db = requireAdmin();

  // Verify the requester owns this ticket
  const { data: ticket, error: ticketError } = await db
    .from("tickets")
    .select("requester_id")
    .eq("id", ticketId)
    .single();

  if (ticketError || !ticket) {
    console.error("[ticket_feedback] Ticket not found:", ticketError?.message);
    return null;
  }

  if (ticket.requester_id !== requesterId) {
    console.error("[ticket_feedback] Requester does not own ticket");
    return null;
  }

  const { data, error } = await db
    .from("ticket_feedback")
    .insert({
      ticket_id: ticketId,
      requester_id: requesterId,
      rating,
      title,
      comment,
      is_anonymous: isAnonymous,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) {
    console.error("[ticket_feedback] insert failed:", error.message);
    throw new Error(`Ticket feedback submission failed: ${error.message}`);
  }

  // Emit real-time feedback event
  emitToUser(requesterId, "ticket:feedback", data as TicketFeedback);

  // Also notify admins/engineers about the feedback
  emitToRoles(["ADMIN", "ENGINEER"], "ticket:feedback", {
    ticketId,
    rating,
    title: data.title,
    isAnonymous: data.is_anonymous,
  });

  await logAudit({
    actorId: requesterId,
    action: "ticket.feedback.submit",
    entityType: "ticket",
    entityId: ticketId,
    metadata: { rating, is_anonymous: data.is_anonymous },
  });

  return data as TicketFeedback;
}


