import { Router } from "express";
import { agentMetricSchema } from "@pulsedesk/shared/validation";
import type { Server as MonitoredServer } from "@pulsedesk/shared/types";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { env } from "../config/env";
import { requireAdmin } from "../lib/supabase";
import { recordMetric } from "../services/alert.service";

const router = Router();

/**
 * POST /api/agents/metrics
 * Ingestion endpoint for monitoring agents. Authenticated with the shared
 * `x-agent-secret` header (kept server-side only). Metrics are validated,
 * persisted with source='agent' or 'probe', evaluated against thresholds and
 * broadcast in real time. Duplicated breaches never open duplicate alerts.
 */
router.post("/metrics", validate(agentMetricSchema), async (req, res, next) => {
  try {
    if (!env.agentSecret) throw new ApiError(503, "Agent ingestion is not configured");
    const provided = req.headers["x-agent-secret"];
    if (provided !== env.agentSecret) throw new ApiError(401, "Invalid agent secret");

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

    const db = requireAdmin();

    // Auto-register unknown servers so agents can onboard themselves.
    let { data: server } = await db
      .from("servers")
      .select("*")
      .eq("name", input.server_name)
      .maybeSingle();
    if (!server) {
      const created = await db
        .from("servers")
        .insert({ name: input.server_name, hostname: input.hostname ?? input.server_name, environment: "agent" })
        .select("*")
        .single();
      if (created.error || !created.data) throw new ApiError(400, "Server could not be registered");
      server = created.data;
    }
    if (!server.is_active) throw new ApiError(403, "Server is deactivated in PulseDesk");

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
