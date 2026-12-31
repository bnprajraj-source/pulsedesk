import { Router } from "express";
import {
  adminProfileQuerySchema,
  adminProfileUpdateSchema,
  auditLogQuerySchema,
  slaPolicyUpsertSchema,
} from "@pulsedesk/shared/validation";
import type { Profile, UserRole } from "@pulsedesk/shared/types";
import { AuthedRequest, requireRole } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";
import { env } from "../config/env";
import { notify } from "../services/notification.service";

const router = Router();

router.use(requireRole("ADMIN"));

// ---------------------------------------------------------------------------
// User administration
// ---------------------------------------------------------------------------

/** GET /api/admin/profiles — all user accounts with role filters. */
router.get("/profiles", validate(adminProfileQuerySchema, "query"), async (req, res, next) => {
  try {
    const q = validated<{ page: number; size: number; role?: string; search?: string; organization_id?: string }>(req);
    const db = requireAdmin();
    const orgId = env.organizationId ?? q.organization_id;
    let query = db.from("profiles").select("*", { count: "exact" });
    if (orgId) query = query.eq("organization_id", orgId);
    query = query.order("created_at", { ascending: false }).range((q.page - 1) * q.size, q.page * q.size - 1);
    if (q.role) query = query.eq("role", q.role);
    if (q.search) {
      const term = q.search.replace(/[%_,()]/g, " ").trim();
      if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%`);
    }
    const { data, count, error } = await query;
    if (error) throw new ApiError(400, error.message);
    res.json({ items: data ?? [], page: q.page, size: q.size, total: count ?? 0 });
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/admin/profiles/:id — change role, name or active flag. */
router.patch("/profiles/:id", validate(adminProfileUpdateSchema), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const input = validated<{ role?: string; is_active?: boolean; full_name?: string }>(req);
    const db = requireAdmin();

    const { data: target } = await db
      .from("profiles")
      .select("id, role, is_active, full_name")
      .eq("id", req.params.id)
      .maybeSingle();
    if (!target) throw new ApiError(404, "User not found");

    // Never let an admin accidentally remove the last active administrator.
    if (target.role === "ADMIN" && (input.role !== undefined || input.is_active === false)) {
      const losesAdmin = input.role !== undefined && input.role !== "ADMIN";
      const deactivated = input.is_active === false;
      if (losesAdmin || deactivated) {
        const { count } = await db
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "ADMIN")
          .eq("is_active", true);
        if ((count ?? 0) <= 1) {
          throw new ApiError(400, "At least one active administrator must remain");
        }
      }
    }

    const { data, error } = await db
      .from("profiles")
      .update(input)
      .eq("id", req.params.id)
      .select("*")
      .single();
    if (error) throw new ApiError(400, error.message);

    if (input.is_active === false) {
      await notify([
        {
          recipientId: req.params.id,
          title: "Your PulseDesk account was deactivated",
          body: "Contact your administrator if you believe this is a mistake.",
          link: null,
        },
      ]);
    }
    await logAudit({
      actorId: authed.user.id,
      action: "admin.profile_update",
      entityType: "profile",
      entityId: req.params.id,
      metadata: { fields: Object.keys(input), previous_role: target.role },
      ip: authed.ip,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// SLA policies
// ---------------------------------------------------------------------------

/** GET /api/admin/sla-policies */
router.get("/sla-policies", async (_req, res, next) => {
  try {
    const db = requireAdmin();
    const orgId = env.organizationId;
    let query = db.from("sla_policies").select("*");
    if (orgId) query = query.eq("organization_id", orgId);
    const { data, error } = await query.order("resolution_minutes");
    if (error) throw new ApiError(500, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

/** POST /api/admin/sla-policies */
router.post("/sla-policies", validate(slaPolicyUpsertSchema), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const input = validated<Record<string, unknown>>(req);
    const db = requireAdmin();
    const orgId = env.organizationId;
    const insertInput = orgId ? { ...input, organization_id: orgId } : input;
    const { data, error } = await db.from("sla_policies").insert(insertInput).select("*").single();
    if (error) throw new ApiError(400, error.message);
    await logAudit({ actorId: authed.user.id, action: "sla.create", entityType: "sla_policy", entityId: (data as { id: string }).id, ip: authed.ip });
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/admin/sla-policies/:id */
router.patch("/sla-policies/:id", validate(slaPolicyUpsertSchema.partial()), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const input = validated<Record<string, unknown>>(req);
    const db = requireAdmin();
    const orgId = env.organizationId;
    const updateInput = orgId ? { ...input, organization_id: orgId } : input;
    const { data, error } = await db
      .from("sla_policies")
      .update(updateInput)
      .eq("id", req.params.id)
      .select("*")
      .single();
    if (error) throw new ApiError(400, error.message);
    await logAudit({ actorId: authed.user.id, action: "sla.update", entityType: "sla_policy", entityId: req.params.id, metadata: { fields: Object.keys(input) }, ip: authed.ip });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/admin/sla-policies/:id */
router.delete("/sla-policies/:id", async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const db = requireAdmin();
    const orgId = env.organizationId;
    const deleteInput = orgId ? { organization_id: orgId } : {};
    const { data, error } = await db
      .from("sla_policies")
      .delete()
      .eq("id", req.params.id)
      .select("id")
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "SLA policy not found");
    await logAudit({ actorId: authed.user.id, action: "sla.delete", entityType: "sla_policy", entityId: req.params.id, ip: authed.ip });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Audit trail
// ---------------------------------------------------------------------------

/** GET /api/admin/audit-logs — searchable system audit trail. */
router.get("/audit-logs", validate(auditLogQuerySchema, "query"), async (req, res, next) => {
  try {
    const q = validated<{ page: number; size: number; action?: string; entity_type?: string; organization_id?: string }>(req);
    const db = requireAdmin();
    const orgId = env.organizationId ?? q.organization_id;
    let query = db.from("audit_logs").select("*, actor:profiles(id,full_name,email)", { count: "exact" });
    if (orgId) query = query.eq("organization_id", orgId);
    query = query.order("created_at", { ascending: false }).range((q.page - 1) * q.size, q.page * q.size - 1);
    if (q.action) query = query.ilike("action", `%${q.action}%`);
    if (q.entity_type) query = query.eq("entity_type", q.entity_type);
    const { data, count, error } = await query;
    if (error) throw new ApiError(400, error.message);
    res.json({ items: data ?? [], page: q.page, size: q.size, total: count ?? 0 });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Role counts for the admin dashboard
// ---------------------------------------------------------------------------

/** GET /api/admin/stats — account counts by role. */
router.get("/stats", async (_req, res, next) => {
  try {
    const db = requireAdmin();
    const orgId = env.organizationId;
    let query = db.from("profiles").select("role, is_active");
    if (orgId) query = query.eq("organization_id", orgId);
    const { data, error } = await query;
    if (error) throw new ApiError(500, error.message);
    const rows = (data ?? []) as Array<{ role: UserRole; is_active: boolean }>;
    const byRole = { ADMIN: 0, ENGINEER: 0, EMPLOYEE: 0, VIEWER: 0 } as Record<UserRole, number>;
    let active = 0;
    for (const row of rows) {
      byRole[row.role] += 1;
      if (row.is_active) active += 1;
    }
    res.json({ total: rows.length, active, by_role: byRole });
  } catch (err) {
    next(err);
  }
});

export default router;
