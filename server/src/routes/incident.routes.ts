import { Router } from "express";
import {
  commentCreateSchema,
  incidentCreateSchema,
  incidentQuerySchema,
  incidentUpdateSchema,
} from "@pulsedesk/shared/validation";
import type { Incident } from "@pulsedesk/shared/types";
import { AuthedRequest, requireRole } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { writeLimiter } from "../middleware/rateLimit";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";
import { notify, notifyRoles } from "../services/notification.service";
import { emitToRoles } from "../sockets";
import { env } from "../config/env";

const router = Router();

const INCIDENT_SELECT =
  "*, server:servers(id,name,organization_id), assignee:profiles(id,full_name), related_ticket:tickets(id,number,title)";

router.use(requireRole("ADMIN", "ENGINEER", "VIEWER"));

/** GET /api/incidents — list with optional status/priority/server filters. */
router.get("/", validate(incidentQuerySchema, "query"), async (req, res, next) => {
  try {
    const q = validated<{ status?: string; priority?: string; server_id?: string; organization_id?: string }>(req);
    const db = requireAdmin();
    const orgId = env.organizationId ?? q.organization_id;
    let query = db.from("incidents").select(INCIDENT_SELECT).order("created_at", { ascending: false });
    if (orgId) query = query.eq("organization_id", orgId);
    if (q.status) query = query.eq("status", q.status);
    if (q.priority) query = query.eq("priority", q.priority);
    if (q.server_id) query = query.eq("server_id", q.server_id);
    const { data, error } = await query;
    if (error) throw new ApiError(400, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

/** GET /api/incidents/:id */
router.get("/:id", async (req, res, next) => {
  try {
    const db = requireAdmin();
    const { data: incident, error } = await db
      .from("incidents")
      .select(INCIDENT_SELECT)
      .eq("id", req.params.id)
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!incident) throw new ApiError(404, "Incident not found");

    const { data: alerts, error: alertsError } = await db
      .from("alerts")
      .select("id,server_id,alert_type,severity,message,status,opened_at,resolved_at,server:servers(id,name)")
      .eq("incident_id", incident.id)
      .order("opened_at", { ascending: false })
      .limit(100);
    if (alertsError) throw new ApiError(500, alertsError.message);
    res.json({ ...incident, alerts: alerts ?? [] });
  } catch (err) {
    next(err);
  }
});

/** GET /api/incidents/:id/comments — newest 100 collaboration notes. */
router.get("/:id/comments", async (req, res, next) => {
  try {
    const db = requireAdmin();
    const { data: incident, error: incidentError } = await db
      .from("incidents")
      .select("id")
      .eq("id", req.params.id)
      .maybeSingle();
    if (incidentError) throw new ApiError(500, incidentError.message);
    if (!incident) throw new ApiError(404, "Incident not found");

    const { data, error } = await db
      .from("incident_comments")
      .select("*, author:profiles(id,full_name,avatar_url)")
      .eq("incident_id", req.params.id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new ApiError(500, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

/** POST /api/incidents/:id/comments — add a staff collaboration note. */
router.post(
  "/:id/comments",
  writeLimiter,
  requireRole("ADMIN", "ENGINEER"),
  validate(commentCreateSchema),
  async (req, res, next) => {
    try {
      const authed = req as unknown as AuthedRequest;
      const input = validated<{ body: string }>(req);
      const db = requireAdmin();
      const { data: incident, error: incidentError } = await db
        .from("incidents")
        .select(INCIDENT_SELECT)
        .eq("id", req.params.id)
        .maybeSingle();
      if (incidentError) throw new ApiError(500, incidentError.message);
      if (!incident) throw new ApiError(404, "Incident not found");

      const { data, error } = await db
        .from("incident_comments")
        .insert({ incident_id: incident.id, author_id: authed.user.id, body: input.body })
        .select("*, author:profiles(id,full_name,avatar_url)")
        .single();
      if (error) throw new ApiError(500, error.message);

      const incidentRecord = incident as Incident;
      emitToRoles(["ADMIN", "ENGINEER", "VIEWER"], "incident:updated", incidentRecord);
      if (incidentRecord.assignee_id && incidentRecord.assignee_id !== authed.user.id) {
        await notify([{
          recipientId: incidentRecord.assignee_id,
          title: `New note on incident: ${incidentRecord.title}`,
          body: input.body.slice(0, 140),
          link: `/incidents/${incidentRecord.id}`,
        }]);
      }
      await logAudit({
        actorId: authed.user.id,
        action: "incident.comment",
        entityType: "incident",
        entityId: incidentRecord.id,
        metadata: { comment_id: data.id },
        ip: authed.ip,
      });
      res.status(201).json(data);
    } catch (err) {
      next(err);
    }
  },
);

/** GET /api/incidents/:id/history — changes and collaboration activity. */
router.get("/:id/history", async (req, res, next) => {
  try {
    const db = requireAdmin();
    const { data: incident, error: incidentError } = await db
      .from("incidents")
      .select("id")
      .eq("id", req.params.id)
      .maybeSingle();
    if (incidentError) throw new ApiError(500, incidentError.message);
    if (!incident) throw new ApiError(404, "Incident not found");

    const { data, error } = await db
      .from("audit_logs")
      .select("*, actor:profiles(id,full_name,email)")
      .eq("entity_type", "incident")
      .eq("entity_id", req.params.id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new ApiError(500, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

/** POST /api/incidents — manual incident creation (ADMIN/ENGINEER). */
router.post(
  "/",
  writeLimiter,
  requireRole("ADMIN", "ENGINEER"),
  validate(incidentCreateSchema),
  async (req, res, next) => {
    try {
      const authed = req as unknown as AuthedRequest;
      const input = validated<Record<string, unknown>>(req);
      const db = requireAdmin();
      const { data, error } = await db
        .from("incidents")
        .insert(input)
        .select(INCIDENT_SELECT)
        .single();
      if (error) throw new ApiError(400, error.message);

      const incident = data as Incident;
      emitToRoles(["ADMIN", "ENGINEER"], "incident:created", incident);
      await notifyRoles(
        ["ADMIN", "ENGINEER"],
        { title: `Incident created: ${incident.title}`, body: incident.description, link: `/incidents/${incident.id}` },
        authed.user.id,
      );
      await logAudit({
        actorId: authed.user.id,
        action: "incident.create",
        entityType: "incident",
        entityId: incident.id,
        metadata: { priority: incident.priority },
        ip: authed.ip,
      });
      res.status(201).json(incident);
    } catch (err) {
      next(err);
    }
  },
);

/** PATCH /api/incidents/:id — status, assignment, root cause, resolution. */
router.patch("/:id", requireRole("ADMIN", "ENGINEER"), validate(incidentUpdateSchema), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const input = validated<Record<string, unknown>>(req);
    const db = requireAdmin();

    const { data: existing } = await db
      .from("incidents")
      .select("id, status, assignee_id, title, resolved_at")
      .eq("id", req.params.id)
      .maybeSingle();
    if (!existing) throw new ApiError(404, "Incident not found");

    const update: Record<string, unknown> = { ...input };
    if ((update.status === "Resolved" || update.status === "Closed") && !existing.resolved_at) {
      update.resolved_at = new Date().toISOString();
    }
    if (update.status && update.status !== "Resolved" && update.status !== "Closed") {
      update.resolved_at = null;
    }

    const { data, error } = await db
      .from("incidents")
      .update(update)
      .eq("id", req.params.id)
      .select(INCIDENT_SELECT)
      .single();
    if (error) throw new ApiError(400, error.message);

    const incident = data as Incident;
    emitToRoles(["ADMIN", "ENGINEER"], "incident:updated", incident);

    const notices: Array<{ recipientId: string; title: string; body?: string; link: string }> = [];
    if (update.assignee_id && incident.assignee_id && incident.assignee_id !== existing.assignee_id) {
      notices.push({
        recipientId: incident.assignee_id,
        title: `Incident assigned: ${incident.title}`,
        link: `/incidents/${incident.id}`,
      });
    }
    if (update.status && incident.status !== existing.status && incident.assignee_id) {
      notices.push({
        recipientId: incident.assignee_id,
        title: `Incident is now ${incident.status}`,
        body: incident.title,
        link: `/incidents/${incident.id}`,
      });
    }
    await notify(notices);
    await logAudit({
      actorId: authed.user.id,
      action: "incident.update",
      entityType: "incident",
      entityId: incident.id,
      metadata: { changed: Object.keys(update), status: incident.status },
      ip: authed.ip,
    });
    res.json(incident);
  } catch (err) {
    next(err);
  }
});

export default router;
