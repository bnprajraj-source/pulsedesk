import { Router } from "express";
import { alertQuerySchema } from "@pulsedesk/shared/validation";
import type { Alert } from "@pulsedesk/shared/types";
import { AuthedRequest, requireRole } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";
import { notify, notifyRoles } from "../services/notification.service";
import { resolveAlert, assignAlert, acknowledgeAlert } from "../services/alert.service";
import { emitToStaff } from "../sockets";
import { env } from "../config/env";

const router = Router();

const ALERT_SELECT = "*, server:servers(id,name,organization_id), acknowledged_by_profile:profiles(id,full_name), assigned_alert:alert_assignments(*)";

router.use(requireRole("ADMIN", "ENGINEER", "VIEWER"));

/** GET /api/alerts — alert feed with filters. */
router.get("/", validate(alertQuerySchema, "query"), async (req, res, next) => {
  try {
    const q = validated<{ status?: string; severity?: string; alert_type?: string; server_id?: string; organization_id?: string; limit: number }>(req);
    const db = requireAdmin();
    const orgId = env.organizationId ?? q.organization_id;
    let query = db.from("alerts").select(ALERT_SELECT).eq("organization_id", orgId).order("opened_at", { ascending: false }).limit(q.limit);
    if (q.status) query = query.eq("status", q.status);
    if (q.severity) query = query.eq("severity", q.severity);
    if (q.alert_type) query = query.eq("alert_type", q.alert_type);
    if (q.server_id) query = query.eq("server_id", q.server_id);
    const { data, error } = await query;
    if (error) throw new ApiError(400, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

/** GET /api/alerts — alert feed with filters. */
router.get("/", validate(alertQuerySchema, "query"), async (req, res, next) => {
  try {
    const q = validated<{ status?: string; severity?: string; alert_type?: string; server_id?: string; organization_id?: string; limit: number }>(req);
    const db = requireAdmin();
    let query = db.from("alerts").select(ALERT_SELECT).order("opened_at", { ascending: false }).limit(q.limit);
    if (q.status) query = query.eq("status", q.status);
    if (q.severity) query = query.eq("severity", q.severity);
    if (q.alert_type) query = query.eq("alert_type", q.alert_type);
    if (q.server_id) query = query.eq("server_id", q.server_id);
    const { data, error } = await query;
    if (error) throw new ApiError(400, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/alerts/:id/acknowledge — take ownership of an open alert. */
router.patch("/:id/acknowledge", requireRole("ADMIN", "ENGINEER"), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const db = requireAdmin();
    const { data, error } = await db
      .from("alerts")
      .update({
        status: "Acknowledged",
        acknowledged_by: authed.user.id,
        acknowledged_at: new Date().toISOString(),
      })
      .eq("id", req.params.id)
      .in("status", ["Open", "Escalated"])
      .select(ALERT_SELECT)
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Alert not found or already acknowledged");

    emitToStaff("alert:updated", data);
    await logAudit({ actorId: authed.user.id, action: "alert.acknowledge", entityType: "alert", entityId: req.params.id, ip: authed.ip });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/alerts/:id/assign — assign alert to a user/engineer. */
router.patch("/:id/assign", requireRole("ADMIN", "ENGINEER"), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const { userId, role } = req.body;
    if (!userId) throw new ApiError(400, "userId is required");
    const alert = await assignAlert(req.params.id, userId, role);
    if (!alert) throw new ApiError(404, "Alert not found");
    res.json(alert);
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/alerts/:id/acknowledge-assignment — acknowledge an assigned alert. */
router.patch("/:id/acknowledge-assignment", requireRole("ADMIN", "ENGINEER"), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const alert = await acknowledgeAlert(req.params.id, authed.user.id);
    if (!alert) throw new ApiError(404, "Alert assignment not found");
    res.json(alert);
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/alerts/:id/escalate — manual escalation (immediate). */
router.patch("/:id/escalate", requireRole("ADMIN", "ENGINEER"), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const db = requireAdmin();
    const { data, error } = await db
      .from("alerts")
      .update({ status: "Escalated", escalated_at: new Date().toISOString() })
      .eq("id", req.params.id)
      .in("status", ["Open", "Acknowledged"])
      .select(ALERT_SELECT)
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Alert not found or not escalatable");

    emitToStaff("alert:updated", data);
    await notifyRoles(
      ["ADMIN"],
      { title: "Alert escalated", body: (data as Alert).message, link: "/monitoring" },
      authed.user.id,
    );
    await logAudit({ actorId: authed.user.id, action: "alert.escalate", entityType: "alert", entityId: req.params.id, ip: authed.ip });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/alerts/:id/resolve — close a recovered/handled alert. */
router.patch("/:id/resolve", requireRole("ADMIN", "ENGINEER"), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const alert = await resolveAlert(req.params.id, authed.user.id);
    if (!alert) throw new ApiError(404, "Alert not found or already resolved");
    res.json(alert);
  } catch (err) {
    next(err);
  }
});

/** GET /api/alerts/:id — single alert detail. */
router.get("/:id", async (req, res, next) => {
  try {
    const db = requireAdmin();
    const { data, error } = await db.from("alerts").select(ALERT_SELECT).eq("id", req.params.id).maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Alert not found");
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export default router;
