import type { Server as MonitoredServer, ServerMetric } from "@pulsedesk/shared/types";
import { env } from "../config/env";
import { requireAdmin } from "../lib/supabase";
import { recordMetric } from "../services/alert.service";

interface ProbeTarget {
  server: MonitoredServer;
  url: string;
}

const PROBE_TIMEOUT_MS = 5000;

/** Probe one HTTP endpoint: measures availability and response time. */
async function probeOnce(url: string): Promise<{ ok: boolean; ms: number | null }> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(url, { method: "GET", redirect: "follow", signal: controller.signal });
    return { ok: response.status >= 200 && response.status < 400, ms: Date.now() - started };
  } catch {
    return { ok: false, ms: null };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * HTTP availability / API response-time probe. For every active server with a
 * `health_check_url`, records a source='probe' metric carrying forward the
 * latest agent-reported utilisation, then runs threshold evaluation (which
 * raises WEBSITE_DOWN and API_RESPONSE_TIME alerts and auto-resolves them on
 * recovery).
 */
export async function runProbes(): Promise<void> {
  if (!env.enableProbes || !env.isDatabaseConfigured) return;

  try {
    const db = requireAdmin();
    const { data: servers } = await db
      .from("servers")
      .select("*")
      .eq("is_active", true)
      .not("health_check_url", "is", null);

    const targets = ((servers ?? []) as MonitoredServer[])
      .map((server): ProbeTarget | null =>
        server.health_check_url ? { server, url: server.health_check_url } : null,
      )
      .filter((t): t is ProbeTarget => t !== null);

    for (const target of targets) {
      const result = await probeOnce(target.url);

      // Carry forward the most recent agent-reported utilisation so probe rows
      // do not distort dashboards with zeros.
      const { data: latest } = await db
        .from("server_metrics")
        .select("cpu_percent,memory_percent,disk_percent,network_rx_bytes,network_tx_bytes,uptime_seconds")
        .eq("server_id", target.server.id)
        .order("collected_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const carried = (latest ?? {
        cpu_percent: 0,
        memory_percent: 0,
        disk_percent: 0,
        network_rx_bytes: 0,
        network_tx_bytes: 0,
        uptime_seconds: 0,
      }) as Pick<ServerMetric, "cpu_percent" | "memory_percent" | "disk_percent" | "network_rx_bytes" | "network_tx_bytes" | "uptime_seconds">;

      await recordMetric(target.server, {
        cpu_percent: Number(carried.cpu_percent),
        memory_percent: Number(carried.memory_percent),
        disk_percent: Number(carried.disk_percent),
        network_rx_bytes: Number(carried.network_rx_bytes),
        network_tx_bytes: Number(carried.network_tx_bytes),
        uptime_seconds: Number(carried.uptime_seconds),
        is_available: result.ok,
        api_response_time_ms: result.ms,
        source: "probe",
      });
      // Alert handling (WEBSITE_DOWN / API_RESPONSE_TIME, dedupe, recovery)
      // happens inside recordMetric via evaluateServerMetrics.
    }
  } catch (err) {
    console.error("[probe] run failed:", err instanceof Error ? err.message : err);
  }
}

export function startProbes(): NodeJS.Timeout | null {
  if (!env.enableProbes) return null;
  const timer = setInterval(() => void runProbes(), env.probeIntervalSeconds * 1000);
  timer.unref?.();
  return timer;
}
