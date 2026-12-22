import { requireAdmin } from "../lib/supabase";

export interface AuditInput {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
}

/**
 * Writes an audit trail entry. Failures are logged but never break the
 * primary business operation.
 */
export async function logAudit(input: AuditInput): Promise<void> {
  try {
    const db = requireAdmin();
    const { error } = await db.from("audit_logs").insert({
      actor_id: input.actorId,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      metadata: input.metadata ?? {},
      ip_address: input.ip ?? null,
    });
    if (error) console.error("[audit] insert failed:", error.message);
  } catch (err) {
    console.error("[audit] insert failed:", err);
  }
}
