import type { Ticket, UserRole } from "@pulsedesk/shared/types";
import { requireAdmin } from "../lib/supabase";
import { emitToRoles, emitToUser } from "../sockets";
import { logAudit } from "./audit.service";
import { notify } from "./notification.service";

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
        body: `${ticket.priority} priority · ${ticket.category}`,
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
