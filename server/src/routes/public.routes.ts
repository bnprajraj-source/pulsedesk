import { Router } from "express";
import { randomBytes } from "node:crypto";
import {
  portalRequestCreateSchema,
  portalTrackQuerySchema,
} from "@pulsedesk/shared/validation";
import type { PublicComponentStatus, PublicStatus, PublicStatusComponent } from "@pulsedesk/shared/types";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { writeLimiter } from "../middleware/rateLimit";
import { requireAdmin } from "../lib/supabase";

/**
 * Public, unauthenticated endpoints. Mounted BEFORE `authenticate`.
 * Only explicitly published information is ever returned — no metrics,
 * thresholds, hostnames, emails or internal IDs beyond public incident IDs.
 */
const router = Router();

/** GET /api/public/status — public status page payload. */
router.get("/status", async (_req, res, next) => {
  try {
    const db = requireAdmin();
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const [serversRes, alertsRes, incidentsRes, maintenanceRes] = await Promise.all([
      db.from("servers").select("id, name, environment").eq("status_page_enabled", true).eq("is_active", true).order("name"),
      db.from("alerts").select("server_id, severity, alert_type").in("status", ["Open", "Acknowledged", "Escalated"]),
      db
        .from("incidents")
        .select("id, title, status, priority, started_at, resolved_at")
        .eq("is_public", true)
        .order("started_at", { ascending: false })
        .limit(50),
      db
        .from("maintenance_windows")
        .select("id, title, description, server_id, starts_at, ends_at")
        .eq("is_public", true)
        .gte("ends_at", nowIso)
        .order("starts_at", { ascending: true })
        .limit(10),
    ]);

    if (serversRes.error) throw new ApiError(500, "Status data is temporarily unavailable");
    if (alertsRes.error || incidentsRes.error || maintenanceRes.error) {
      throw new ApiError(500, "Status data is temporarily unavailable");
    }

    const openAlerts = alertsRes.data ?? [];
    const maintenance = maintenanceRes.data ?? [];

    const components: PublicStatusComponent[] = (serversRes.data ?? []).map((server) => {
      const serverAlerts = openAlerts.filter((a) => a.server_id === server.id);
      const inMaintenance = maintenance.some(
        (m) =>
          (m.server_id === server.id || m.server_id === null) &&
          new Date(m.starts_at as string).getTime() <= now &&
          new Date(m.ends_at as string).getTime() >= now,
      );

      let status: PublicComponentStatus = "operational";
      if (inMaintenance) status = "maintenance";
      else if (
        serverAlerts.some(
          (a) => a.alert_type === "SERVER_DOWN" || a.alert_type === "WEBSITE_DOWN" || a.severity === "Critical",
        )
      ) {
        status = "outage";
      } else if (serverAlerts.length > 0) status = "degraded";

      return {
        id: server.id as string,
        name: server.name as string,
        environment: server.environment as string,
        status,
      };
    });

    const overall: PublicStatus["overall"] = components.some((c) => c.status === "outage")
      ? "outage"
      : components.some((c) => c.status === "degraded" || c.status === "maintenance")
        ? "degraded"
        : "operational";

    const activeIncidents = (incidentsRes.data ?? [])
      .filter((i) => i.status !== "Resolved" && i.status !== "Closed")
      .map((i) => ({
        id: i.id as string,
        title: i.title as string,
        status: i.status as PublicStatus["active_incidents"][number]["status"],
        priority: i.priority as PublicStatus["active_incidents"][number]["priority"],
        started_at: i.started_at as string,
        resolved_at: (i.resolved_at as string | null) ?? null,
      }));

    const upcomingMaintenance = maintenance.map((m) => ({
      id: m.id as string,
      title: m.title as string,
      description: (m.description as string | null) ?? null,
      starts_at: m.starts_at as string,
      ends_at: m.ends_at as string,
    }));

    const payload: PublicStatus = {
      overall,
      generated_at: new Date(now).toISOString(),
      components,
      active_incidents: activeIncidents,
      upcoming_maintenance: upcomingMaintenance,
    };
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

/** POST /api/public/portal/requests — customer submits a service request without an account. */
router.post("/portal/requests", writeLimiter, validate(portalRequestCreateSchema), async (req, res, next) => {
  try {
    const input = validated<{
      name: string;
      email: string;
      subject: string;
      description: string;
      category: string;
      priority: string;
    }>(req);
    const db = requireAdmin();

    const reference = `SR-${randomBytes(4).toString("hex").toUpperCase()}`;
    const { data, error } = await db
      .from("portal_requests")
      .insert({
        reference,
        name: input.name,
        email: input.email.toLowerCase(),
        subject: input.subject,
        description: input.description,
        category: input.category,
        priority: input.priority,
      })
      .select("reference, status, created_at")
      .single();
    if (error) throw new ApiError(400, "Could not submit your request. Please try again.");

    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
});

/** GET /api/public/portal/requests/:reference?email= — track a submitted request. */
router.get("/portal/requests/:reference", writeLimiter, validate(portalTrackQuerySchema, "query"), async (req, res, next) => {
  try {
    const { email } = validated<{ email: string }>(req);
    const reference = req.params.reference.trim().toUpperCase();
    const db = requireAdmin();

    const { data, error } = await db
      .from("portal_requests")
      .select("reference, email, name, subject, description, category, status, priority, created_at, updated_at")
      .eq("reference", reference)
      .maybeSingle();
    if (error) throw new ApiError(500, "Could not look up that request");
    // Same generic response for unknown reference and wrong email to avoid leaks.
    if (!data || String(data.email).toLowerCase() !== email.toLowerCase()) {
      throw new ApiError(404, "No request matches that reference and email");
    }

    res.json({
      reference: data.reference,
      name: data.name,
      subject: data.subject,
      description: data.description,
      category: data.category,
      status: data.status,
      priority: data.priority,
      created_at: data.created_at,
      updated_at: data.updated_at,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
