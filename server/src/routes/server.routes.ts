import { Router } from "express";
import { serverCreateSchema, serverUpdateSchema } from "@pulsedesk/shared/validation";
import type { Server as MonitoredServer } from "@pulsedesk/shared/types";
import { AuthedRequest, requireRole } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";
import { env } from "../config/env";
import { isAgentConnected } from "../utils/agentHeartbeat";

const router = Router();

const MONITORING_ROLES = ["ADMIN", "ENGINEER", "VIEWER"] as const;

/** GET /api/servers — registered servers with their latest metric attached. */
router.get("/", requireRole(...MONITORING_ROLES), async (_req, res, next) => {
  try {
    const db = requireAdmin();
    const orgId = env.organizationId;
    let query = db.from("servers").select("*, organization_id").order("name");
    if (orgId) query = query.eq("organization_id", orgId);
    const { data: servers, error } = await query;
    if (error) throw new ApiError(500, error.message);

    const rows = (servers ?? []) as MonitoredServer[];
    const withLatest = await Promise.all(
      rows.map(async (server) => {
        const [latestResult, agentResult] = await Promise.all([
          db
            .from("server_metrics")
            .select("*")
            .eq("server_id", server.id)
            .order("collected_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
          db
            .from("server_metrics")
            .select("*")
            .eq("server_id", server.id)
            .eq("source", "agent")
            .order("collected_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);
        if (latestResult.error) throw new ApiError(500, latestResult.error.message);
        if (agentResult.error) throw new ApiError(500, agentResult.error.message);
        const agentMetric = agentResult.data;
        const agentLastSeenAt = agentMetric?.collected_at ?? null;
        return {
          ...server,
          latest_metric: latestResult.data ?? null,
          latest_agent_metric: agentMetric ?? null,
          agent_connected: isAgentConnected(agentLastSeenAt, Date.now(), env.agentHeartbeatTimeoutSeconds),
          agent_last_seen_at: agentLastSeenAt,
        };
      }),
    );
    res.json(withLatest);
  } catch (err) {
    next(err);
  }
});

/** POST /api/servers — register a server (ADMIN). */
router.post("/", requireRole("ADMIN"), validate(serverCreateSchema), async (req, res, next) => {
  try {
    const input = validated<Record<string, unknown>>(req);
    const db = requireAdmin();
    const orgId = env.organizationId;
    const insertInput = orgId ? { ...input, organization_id: orgId } : input;
    const { data, error } = await db.from("servers").insert(insertInput).select("*").single();
    if (error) throw new ApiError(400, error.message);
    await logAudit({
      actorId: (req as AuthedRequest).user.id,
      action: "server.create",
      entityType: "server",
      entityId: (data as { id: string }).id,
      metadata: { name: (data as { name: string }).name },
      ip: req.ip,
    });
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/servers/:id — thresholds, probe URL, activation (ADMIN). */
router.patch("/:id", requireRole("ADMIN"), validate(serverUpdateSchema), async (req, res, next) => {
  try {
    const input = validated<Record<string, unknown>>(req);
    const db = requireAdmin();
    const { data, error } = await db
      .from("servers")
      .update(input)
      .eq("id", req.params.id)
      .select("*")
      .single();
    if (error) throw new ApiError(400, error.message);
    await logAudit({
      actorId: (req as AuthedRequest).user.id,
      action: "server.update",
      entityType: "server",
      entityId: req.params.id,
      metadata: { fields: Object.keys(input) },
      ip: req.ip,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/servers/:id — remove a server and its metrics (ADMIN). */
router.delete("/:id", requireRole("ADMIN"), async (req, res, next) => {
  try {
    const db = requireAdmin();
    const { data, error } = await db
      .from("servers")
      .delete()
      .eq("id", req.params.id)
      .select("id, name")
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Server not found");
    await logAudit({
      actorId: (req as AuthedRequest).user.id,
      action: "server.delete",
      entityType: "server",
      entityId: req.params.id,
      metadata: { name: (data as { name: string }).name },
      ip: req.ip,
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/servers/:id/metrics — metric history for charts.
 * Query: `limit` (default 120) and `source` filter.
 */
router.get("/:id/metrics", requireRole(...MONITORING_ROLES), async (req, res, next) => {
  try {
    const limit = Math.min(1000, Math.max(1, Number(req.query.limit ?? 120)));
    const db = requireAdmin();
    let query = db
      .from("server_metrics")
      .select("*")
      .eq("server_id", req.params.id)
      .order("collected_at", { ascending: false })
      .limit(limit);
    if (req.query.source) query = query.eq("source", String(req.query.source));
    const { data, error } = await query;
    if (error) throw new ApiError(400, error.message);
    res.json((data ?? []).reverse());
  } catch (err) {
    next(err);
  }
});

export default router;
