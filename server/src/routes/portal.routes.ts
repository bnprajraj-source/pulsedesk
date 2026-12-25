import { Router } from "express";
import { portalRequestQuerySchema, portalRequestUpdateSchema } from "@pulsedesk/shared/validation";
import { AuthedRequest, requireRole } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";

/** Staff-facing queue for requests submitted through the public customer portal. */
const router = Router();

const PORTAL_SELECT =
  "*, linked_ticket:tickets!portal_requests_linked_ticket_id_fkey(id,number,title,status)";

/** GET /api/portal/requests — staff can view all portal requests (ADMIN/ENGINEER/VIEWER). */
router.get("/requests", requireRole("ADMIN", "ENGINEER", "VIEWER"), validate(portalRequestQuerySchema, "query"), async (req, res, next) => {
  try {
    const q = validated<{ page: number; size: number; status?: string; search?: string }>(req);
    const db = requireAdmin();

    let query = db.from("portal_requests").select(PORTAL_SELECT, { count: "exact" });
    if (q.status) query = query.eq("status", q.status);
    if (q.search) {
      const term = q.search.replace(/[%_,()]/g, " ").trim();
      if (term) {
        query = query.or(
          `reference.ilike.%${term}%,subject.ilike.%${term}%,name.ilike.%${term}%,email.ilike.%${term}%`,
        );
      }
    }
    query = query.order("created_at", { ascending: false }).range((q.page - 1) * q.size, q.page * q.size - 1);

    const { data, count, error } = await query;
    if (error) throw new ApiError(400, error.message);
    res.json({ items: data ?? [], page: q.page, size: q.size, total: count ?? 0 });
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/portal/requests/:id — triage status/priority or link to a ticket. */
router.patch("/requests/:id", requireRole("ADMIN", "ENGINEER"), validate(portalRequestUpdateSchema), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const input = validated<{ status?: string; priority?: string; linked_ticket_id?: string | null }>(req);
    const db = requireAdmin();

    const { data, error } = await db
      .from("portal_requests")
      .update({ ...input, updated_at: new Date().toISOString() })
      .eq("id", req.params.id)
      .select(PORTAL_SELECT)
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Portal request not found");

    await logAudit({
      actorId: authed.user.id,
      action: "portal.update",
      entityType: "portal_request",
      entityId: data.id as string,
      metadata: { reference: data.reference, ...input },
      ip: authed.ip,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export default router;
