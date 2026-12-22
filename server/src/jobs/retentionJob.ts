import { env } from "../config/env";
import { requireAdmin } from "../lib/supabase";

/**
 * Retention job: prunes hot metric rows older than METRIC_RETENTION_HOURS
 * (default 7 days) so the server_metrics table stays small. Runs hourly.
 */
export async function runRetention(): Promise<void> {
  if (!env.isDatabaseConfigured) return;

  try {
    const db = requireAdmin();
    const cutoff = new Date(Date.now() - env.metricRetentionHours * 3_600_000).toISOString();
    const { data, error } = await db
      .from("server_metrics")
      .delete()
      .lt("collected_at", cutoff)
      .select("id");
    if (error) {
      console.error("[retention] prune failed:", error.message);
      return;
    }
    if (data?.length) console.log(`[retention] pruned ${data.length} metric rows older than ${env.metricRetentionHours}h`);
  } catch (err) {
    console.error("[retention] run failed:", err instanceof Error ? err.message : err);
  }
}

export function startRetentionJob(): NodeJS.Timeout | null {
  const timer = setInterval(() => void runRetention(), 3_600_000);
  timer.unref?.();
  return timer;
}
