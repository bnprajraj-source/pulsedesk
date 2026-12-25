import { Router } from "express";
import {
  changeCreateSchema,
  changeDecisionSchema,
  changeQuerySchema,
  changeUpdateSchema,
} from "@pulsedesk/shared/validation";
import type { ChangeRequest } from "@pulsedesk/shared/types";
import { AuthedRequest, requireRole } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { writeLimiter } from "../middleware/rateLimit";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";
import { notify } from "../services/notification.service";

const router = Router();

const CHANGE_SELECT =
  "*, requester:profiles!change_requests_requested_by_fkey(id,full_name,email), approver:profiles!change_requests_approver_id_fkey(id,full_name), assignee:profiles!change_requests_assignee_id_fkey(id,full_name)";

/** Allowed status transitions outside the explicit approve/reject decision endpoint. */
const TRANSITIONS: Record<string, string[]> = {
  Draft: ["Pending Approval", "Cancelled"],
  "Pending Approval": ["Cancelled"],
  Approved: ["Scheduled", "Implementing", "Cancelled"],
  Scheduled: ["Implementing", "Cancelled"],
  Implementing: ["Completed", "Failed", "Backed Out"],
  Failed: ["Backed Out", "Implementing"],
  Rejected: ["Draft"],
  Completed: [],
  "Backed Out": [],
  Cancelled: [],
};

const LOCKED_STATUSES = new Set(["Completed", "Backed Out", "Cancelled"]);

/** GET /api/changes — paginated change calendar/queue. */
router.get("/", validate(changeQuerySchema, "query"), async (req, res, next) => {
  try {
    const q = validated<{
      page: number;
      size: number;
      status?: string;
      change_type?: string;
      risk_level?: string;
      search?: string;
    }>(req);
    const db = requireAdmin();

    let query = db.from("change_requests").select(CHANGE_SELECT, { count: "exact" });
    if (q.status) query = query.eq("status", q.status);
    if (q.change_type) query = query.eq("change_type", q.change_type);
    if (q.risk_level) query = query.eq("risk_level", q.risk_level);
    if (q.search) {
      const term = q.search.replace(/[%_,()]/g, " ").trim();
      if (term) query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%,affected_service.ilike.%${term}%`);
    }

    query = query
      .order("created_at", { ascending: false })
      .range((q.page - 1) * q.size, q.page * q.size - 1);

    const { data, count, error } = await query;
    if (error) throw new ApiError(400, error.message);
    res.json({ items: data ?? [], page: q.page, size: q.size, total: count ?? 0 });
  } catch (err) {
    next(err);
  }
});

/** GET /api/changes/:id */
router.get("/:id", async (req, res, next) => {
  try {
    const db = requireAdmin();
    const { data, error } = await db.from("change_requests").select(CHANGE_SELECT).eq("id", req.params.id).maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Change request not found");
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/** POST /api/changes — raise a change request (ADMIN/ENGINEER/EMPLOYEE). */
router.post(
  "/",
  writeLimiter,
  requireRole("ADMIN", "ENGINEER", "EMPLOYEE"),
  validate(changeCreateSchema),
  async (req, res, next) => {
    try {
      const authed = req as unknown as AuthedRequest;
      const input = validated<{
        title: string;
        description?: string | null;
        affected_service?: string | null;
        change_type: string;
        risk_level: string;
        implementation_plan?: string | null;
        rollback_plan?: string | null;
        assignee_id?: string | null;
        scheduled_start?: Date | null;
        scheduled_end?: Date | null;
        submit: boolean;
      }>(req);
      const db = requireAdmin();

      const { data, error } = await db
        .from("change_requests")
        .insert({
          title: input.title,
          description: input.description ?? null,
          affected_service: input.affected_service ?? null,
          change_type: input.change_type,
          risk_level: input.risk_level,
          status: input.submit ? "Pending Approval" : "Draft",
          implementation_plan: input.implementation_plan ?? null,
          rollback_plan: input.rollback_plan ?? null,
          assignee_id: input.assignee_id ?? null,
          scheduled_start: input.scheduled_start ? input.scheduled_start.toISOString() : null,
          scheduled_end: input.scheduled_end ? input.scheduled_end.toISOString() : null,
          requested_by: authed.user.id,
        })
        .select(CHANGE_SELECT)
        .single();
      if (error) throw new ApiError(400, error.message);

      if (input.submit) {
        // Notify administrators who can approve the request.
        const { data: admins } = await db.from("profiles").select("id").eq("role", "ADMIN").eq("is_active", true);
        await notify(
          (admins ?? [])
            .filter((a) => a.id !== authed.user.id)
            .map((a) => ({
              recipientId: a.id as string,
              title: `Change approval needed: ${data.title}`,
              body: `${data.risk_level} risk · ${data.change_type} change`,
              link: "/changes",
            })),
        );
      }

      await logAudit({
        actorId: authed.user.id,
        action: "change.create",
        entityType: "change_request",
        entityId: data.id as string,
        metadata: { title: input.title, status: data.status, risk: input.risk_level },
        ip: authed.ip,
      });
      res.status(201).json(data as unknown as ChangeRequest);
    } catch (err) {
      next(err);
    }
  },
);

/** PATCH /api/changes/:id — edit fields and move through the allowed workflow transitions. */
router.patch(
  "/:id",
  requireRole("ADMIN", "ENGINEER"),
  validate(changeUpdateSchema),
  async (req, res, next) => {
    try {
      const authed = req as unknown as AuthedRequest;
      const input = validated<Record<string, unknown>>(req);
      const db = requireAdmin();

      const { data: existing, error: fetchError } = await db
        .from("change_requests")
        .select("*")
        .eq("id", req.params.id)
        .maybeSingle();
      if (fetchError) throw new ApiError(400, fetchError.message);
      if (!existing) throw new ApiError(404, "Change request not found");
      if (LOCKED_STATUSES.has(existing.status as string)) {
        throw new ApiError(409, `A ${String(existing.status).toLowerCase()} change request can no longer be modified`);
      }

      const update: Record<string, unknown> = { ...input, updated_at: new Date().toISOString() };
      if (typeof update.status === "string" && update.status !== existing.status) {
        const allowed = TRANSITIONS[existing.status as string] ?? [];
        if (!allowed.includes(update.status)) {
          throw new ApiError(
            422,
            `Cannot move a change from "${existing.status}" to "${update.status}". Allowed: ${
              allowed.length ? allowed.join(", ") : "none"
            }`,
          );
        }
        if (update.status === "Pending Approval") {
          const { data: admins } = await db.from("profiles").select("id").eq("role", "ADMIN").eq("is_active", true);
          await notify(
            (admins ?? [])
              .filter((a) => a.id !== authed.user.id)
              .map((a) => ({
                recipientId: a.id as string,
                title: `Change approval needed: ${existing.title}`,
                body: `${existing.risk_level} risk · ${existing.change_type} change`,
                link: "/changes",
              })),
          );
        }
        if (update.status === "Completed") update.implemented_at = new Date().toISOString();
        if (update.status === "Draft") {
          // Re-opened draft needs a fresh decision.
          update.decision_notes = null;
          update.approver_id = null;
          update.approved_at = null;
        }
      }
      if (update.scheduled_start) update.scheduled_start = (update.scheduled_start as Date).toISOString();
      if (update.scheduled_end) update.scheduled_end = (update.scheduled_end as Date).toISOString();

      const start = (update.scheduled_start as string | undefined) ?? (existing.scheduled_start as string | null);
      const end = (update.scheduled_end as string | undefined) ?? (existing.scheduled_end as string | null);
      if (start && end && new Date(end) <= new Date(start)) {
        throw new ApiError(422, "Scheduled end must be after the start");
      }

      const { data, error } = await db
        .from("change_requests")
        .update(update)
        .eq("id", existing.id)
        .select(CHANGE_SELECT)
        .single();
      if (error) throw new ApiError(400, error.message);

      if (typeof update.status === "string" && update.status !== existing.status && existing.requested_by) {
        await notify([
          {
            recipientId: existing.requested_by as string,
            title: `Change "${data.title}" is now ${data.status}`,
            body: `Updated by ${authed.user.email ?? "a team member"}`,
            link: "/changes",
          },
        ].filter((n) => n.recipientId !== authed.user.id));
      }

      await logAudit({
        actorId: authed.user.id,
        action: "change.update",
        entityType: "change_request",
        entityId: data.id as string,
        metadata: { changed: Object.keys(input), status: data.status },
        ip: authed.ip,
      });
      res.json(data as unknown as ChangeRequest);
    } catch (err) {
      next(err);
    }
  },
);

/** POST /api/changes/:id/decision — CAB approval or rejection (ADMIN only). */
router.post(
  "/:id/decision",
  requireRole("ADMIN"),
  validate(changeDecisionSchema),
  async (req, res, next) => {
    try {
      const authed = req as unknown as AuthedRequest;
      const input = validated<{ decision: "approve" | "reject"; notes?: string | null }>(req);
      const db = requireAdmin();

      const { data: existing, error: fetchError } = await db
        .from("change_requests")
        .select("*")
        .eq("id", req.params.id)
        .maybeSingle();
      if (fetchError) throw new ApiError(400, fetchError.message);
      if (!existing) throw new ApiError(404, "Change request not found");
      if (existing.status !== "Pending Approval") {
        throw new ApiError(409, "Only change requests awaiting approval can be decided");
      }

      const approved = input.decision === "approve";
      const { data, error } = await db
        .from("change_requests")
        .update({
          status: approved ? "Approved" : "Rejected",
          approver_id: authed.user.id,
          decision_notes: input.notes ?? null,
          approved_at: approved ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .select(CHANGE_SELECT)
        .single();
      if (error) throw new ApiError(400, error.message);

      if (existing.requested_by) {
        await notify([
          {
            recipientId: existing.requested_by as string,
            title: `Change "${data.title}" was ${approved ? "approved" : "rejected"}`,
            body: input.notes ?? null,
            link: "/changes",
          },
        ].filter((n) => n.recipientId !== authed.user.id));
      }

      await logAudit({
        actorId: authed.user.id,
        action: approved ? "change.approve" : "change.reject",
        entityType: "change_request",
        entityId: data.id as string,
        metadata: { notes: input.notes ?? null },
        ip: authed.ip,
      });
      res.json(data as unknown as ChangeRequest);
    } catch (err) {
      next(err);
    }
  },
);

/** DELETE /api/changes/:id — remove a draft/rejected/cancelled change (ADMIN). */
router.delete("/:id", requireRole("ADMIN"), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const db = requireAdmin();
    const { data: existing, error: fetchError } = await db
      .from("change_requests")
      .select("id, title, status")
      .eq("id", req.params.id)
      .maybeSingle();
    if (fetchError) throw new ApiError(400, fetchError.message);
    if (!existing) throw new ApiError(404, "Change request not found");
    if (!["Draft", "Rejected", "Cancelled"].includes(existing.status as string)) {
      throw new ApiError(409, "Only draft, rejected or cancelled change requests can be deleted");
    }
    const { error } = await db.from("change_requests").delete().eq("id", existing.id);
    if (error) throw new ApiError(400, error.message);

    await logAudit({
      actorId: authed.user.id,
      action: "change.delete",
      entityType: "change_request",
      entityId: existing.id as string,
      metadata: { title: existing.title },
      ip: authed.ip,
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
