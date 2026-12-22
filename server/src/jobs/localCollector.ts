import si = require("systeminformation");
import type { Server as MonitoredServer } from "@pulsedesk/shared/types";
import { env } from "../config/env";
import { requireAdmin } from "../lib/supabase";
import { recordMetric } from "../services/alert.service";

/**
 * Local monitoring agent: collects REAL CPU, memory, disk, network and uptime
 * metrics from the machine running the API using `systeminformation`, stores
 * them with source='agent' and runs threshold evaluation.
 */
export async function collectLocalMetrics(): Promise<void> {
  if (!env.enableLocalCollector || !env.isDatabaseConfigured) return;

  try {
    const [load, memory, filesystems, time, network] = await Promise.all([
      si.currentLoad(),
      si.mem(),
      si.fsSize(),
      si.time(),
      si.networkStats().catch(() => null),
    ]);

    const totalSize = filesystems.reduce((sum, fs) => sum + fs.size, 0);
    const totalUsed = filesystems.reduce((sum, fs) => sum + fs.used, 0);
    const diskPercent = totalSize > 0 ? (totalUsed / totalSize) * 100 : 0;
    const memoryPercent = memory.total > 0 ? (memory.active / memory.total) * 100 : 0;

    const db = requireAdmin();
    const name = env.agentServerName;
    let { data: server } = await db.from("servers").select("*").eq("name", name).maybeSingle();

    if (!server) {
      const created = await db
        .from("servers")
        .insert({
          name,
          hostname: process.env.HOSTNAME ?? "localhost",
          environment: "local",
        })
        .select("*")
        .single();
      if (created.error || !created.data) {
        console.error("[collector] could not register local server:", created.error?.message);
        return;
      }
      server = created.data;
    }
    if (!server.is_active) return;

    const firstNic = network?.[0];
    await recordMetric(server as MonitoredServer, {
      cpu_percent: Math.min(100, Math.max(0, load.currentLoad)),
      memory_percent: Math.min(100, Math.max(0, memoryPercent)),
      disk_percent: Math.min(100, Math.max(0, diskPercent)),
      network_rx_bytes: Math.max(0, Math.trunc(firstNic?.rx_bytes ?? 0)),
      network_tx_bytes: Math.max(0, Math.trunc(firstNic?.tx_bytes ?? 0)),
      uptime_seconds: Math.max(0, Math.trunc(time.uptime)),
      is_available: true,
      api_response_time_ms: null,
      source: "agent",
    });
  } catch (err) {
    console.error("[collector] failed:", err instanceof Error ? err.message : err);
  }
}

export function startLocalCollector(): NodeJS.Timeout | null {
  if (!env.enableLocalCollector) return null;
  collectLocalMetrics();
  const timer = setInterval(() => void collectLocalMetrics(), 30_000);
  timer.unref?.();
  return timer;
}
