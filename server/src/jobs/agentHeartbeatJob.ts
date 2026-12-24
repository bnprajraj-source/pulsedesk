import type { Server as MonitoredServer } from "@pulsedesk/shared/types";
import { env } from "../config/env";
import { requireAdmin } from "../lib/supabase";
import { evaluateAgentHeartbeat } from "../services/alert.service";
import { isAgentConnected } from "../utils/agentHeartbeat";

/** Alert when a previously-seen active agent misses its heartbeat deadline. */
export async function runAgentHeartbeatCheck(): Promise<void> {
  if (!env.isDatabaseConfigured) return;

  try {
    const db = requireAdmin();
    const { data: servers, error: serverError } = await db
      .from("servers")
      .select("*")
      .eq("is_active", true);
    if (serverError) throw serverError;

    for (const server of (servers ?? []) as MonitoredServer[]) {
      const { data: latest, error: metricError } = await db
        .from("server_metrics")
        .select("collected_at")
        .eq("server_id", server.id)
        .eq("source", "agent")
        .order("collected_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (metricError) throw metricError;
      if (!latest || isAgentConnected(latest.collected_at, Date.now(), env.agentHeartbeatTimeoutSeconds)) continue;

      await evaluateAgentHeartbeat(server, latest.collected_at);
    }
  } catch (error) {
    console.error("[agent-heartbeat] check failed:", error instanceof Error ? error.message : error);
  }
}

export function startAgentHeartbeatJob(): NodeJS.Timeout | null {
  if (!env.isDatabaseConfigured) return null;
  const intervalMs = Math.min(60, Math.max(10, Math.floor(env.agentHeartbeatTimeoutSeconds / 2))) * 1000;
  const timer = setInterval(() => void runAgentHeartbeatCheck(), intervalMs);
  timer.unref?.();
  return timer;
}
