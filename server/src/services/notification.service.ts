import type { Notification, UserRole } from "@pulsedesk/shared/types";
import { requireAdmin } from "../lib/supabase";
import { emitToUser, emitToOrg } from "../sockets";
import { env } from "../config/env";

export interface NotificationInput {
  recipientId: string;
  title: string;
  body?: string | null;
  link?: string | null;
  organization_id?: string;
}

/** Persist notifications and push them over Socket.IO to each recipient. */
export async function notify(inputs: NotificationInput[]): Promise<void> {
  const unique = new Map<string, NotificationInput>();
  for (const input of inputs) {
    if (input.recipientId) unique.set(input.recipientId, input);
  }
  if (!unique.size) return;

  try {
    const db = requireAdmin();
    const rows = [...unique.values()].map((input) => ({
      recipient_id: input.recipientId,
      title: input.title,
      body: input.body ?? null,
      link: input.link ?? null,
      organization_id: input.organization_id,
    }));
    const { data, error } = await db.from("notifications").insert(rows).select();
    if (error) {
      console.error("[notify] insert failed:", error.message);
      return;
    }
    for (const row of (data ?? []) as Notification[]) {
      emitToUser(row.recipient_id, "notification", row);
      // Also emit to organization room if organization_id is set
      if (row.organization_id) {
        emitToOrg(row.organization_id, "notification", row);
      }
    }
  } catch (err) {
    console.error("[notify] failed:", err);
  }
}

/** Notify every active profile holding one of the given roles. */
export async function notifyRoles(
  roles: UserRole[],
  payload: Omit<NotificationInput, "recipientId">,
  excludeUserId?: string,
  orgId?: string,
): Promise<void> {
  try {
    const db = requireAdmin();
    let query = db.from("profiles").select("id").eq("is_active", true);
    if (orgId) query = query.eq("organization_id", orgId);
    const { data, error } = await query.in("role", roles);
    if (error || !data?.length) return;
    await notify(
      data
        .map((row) => row.id)
        .filter((id) => id !== excludeUserId)
        .map((recipientId) => ({ recipientId, ...payload, organization_id: orgId })),
    );
  } catch (err) {
    console.error("[notifyRoles] failed:", err);
  }
}
