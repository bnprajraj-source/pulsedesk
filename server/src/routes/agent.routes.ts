import { Router } from "express";
import { agentMetricSchema } from "@pulsedesk/shared/validation";
import type { Server as MonitoredServer } from "@pulsedesk/shared/types";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { requireAdmin } from "../lib/supabase";
import { recordMetric } from "../services/alert.service";
import { env, verifySecret } from "../config/env";

const router = Router();

/**
 * POST /api/agents/metrics
 * Ingestion endpoint for monitoring agents. Authenticated with a per-agent
 * secret provided via the `x-agent-secret` header. Each agent has a unique
 * secret hash stored in the `servers.secret_hash` column. If no hash is
 * configured (shared-secret mode), the legacy `MONITORING_AGENT_SECRET` is
 * used for backward compatibility.
 *
 * Organization context is derived from the authenticated server record.
 */
router.post("/metrics", validate(agentMetricSchema), async (req, res, next) => {
  try {
    const rawSecret = req.headers["x-agent-secret"];
    const provided = Array.isArray(rawSecret) ? rawSecret[0] ?? "" : rawSecret ?? "";

    // Reject obviously invalid credentials before touching the database so an
    // unauthenticated caller always gets 401 (never a 503 that leaks DB state).
    let db: ReturnType<typeof requireAdmin>;
    try {
      db = requireAdmin();
    } catch (dbError) {
      if (!provided || (env.agentSecret && provided !== env.agentSecret)) {
        throw new ApiError(401, "Invalid agent secret");
      }
      if (!env.agentSecret) throw new ApiError(503, "Agent ingestion is not configured — no secret set");
      throw dbError;
    }

    // Look up the server by name to get its secret hash and organization.
    let { data: server } = await db
      .from("servers")
      .select("*, organizations!inner(id, name)")
      .eq("name", req.body.server_name)
      .maybeSingle();

    if (!server) {
      // Auto-register unknown servers so agents can onboard themselves.
      const created = await db
        .from("servers")
        .insert({ name: req.body.server_name, hostname: req.body.hostname ?? req.body.server_name, environment: "agent" })
        .select("*")
        .single();
      if (created.error || !created.data) throw new ApiError(400, "Server could not be registered");
      server = created.data;
    }
    if (!server.is_active) throw new ApiError(403, "Server is deactivated in PulseDesk");

    // Authentication: per-agent secret hash if configured, otherwise shared secret.
    const secretHash = server.secret_hash;
    if (secretHash) {
      const verified = await verifySecret(provided, secretHash);
      if (!verified) throw new ApiError(401, "Invalid agent secret");
    } else if (env.agentSecret) {
      if (provided !== env.agentSecret) throw new ApiError(401, "Invalid agent secret");
    } else {
      throw new ApiError(503, "Agent ingestion is not configured — no secret set");
    }

    const input = validated<{
      server_name: string;
      hostname?: string;
      cpu_percent: number;
      memory_percent: number;
      disk_percent: number;
      network_rx_bytes: number;
      network_tx_bytes: number;
      uptime_seconds: number;
      is_available: boolean;
      api_response_time_ms?: number;
      source: "agent" | "probe";
    }>(req);

    const metric = await recordMetric(server as MonitoredServer, {
      cpu_percent: input.cpu_percent,
      memory_percent: input.memory_percent,
      disk_percent: input.disk_percent,
      network_rx_bytes: input.network_rx_bytes,
      network_tx_bytes: input.network_tx_bytes,
      uptime_seconds: input.uptime_seconds,
      is_available: input.is_available,
      api_response_time_ms: input.api_response_time_ms ?? null,
      source: input.source,
    });
    if (!metric) throw new ApiError(500, "Metric could not be stored");

    res.status(201).json(metric);
  } catch (err) {
    next(err);
  }
});

export default router;
