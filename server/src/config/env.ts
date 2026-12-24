import dotenv = require("dotenv");
import path = require("node:path");
import { DEFAULT_AGENT_HEARTBEAT_TIMEOUT_SECONDS } from "../utils/agentHeartbeat";

// Load the repo-root .env first, then allow a server-local .env to override.
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config();

function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value !== "false" && value !== "0";
}

/** Centralised, typed access to process environment. */
export const env = {
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY,
  serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  port: num(process.env.PORT, 4000),
  webOrigins: (process.env.WEB_ORIGIN ?? "http://localhost:5173,http://localhost:8082")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  agentSecret: process.env.MONITORING_AGENT_SECRET,
  enableLocalCollector: bool(process.env.ENABLE_LOCAL_COLLECTOR, true),
  enableProbes: bool(process.env.ENABLE_PROBES, true),
  probeIntervalSeconds: Math.max(10, num(process.env.PROBE_INTERVAL_SECONDS, 60)),
  agentHeartbeatTimeoutSeconds: Math.max(
    30,
    num(process.env.AGENT_HEARTBEAT_TIMEOUT_SECONDS, DEFAULT_AGENT_HEARTBEAT_TIMEOUT_SECONDS),
  ),
  agentServerName: process.env.AGENT_SERVER_NAME ?? "pulse-local",
  alertEscalationMinutes: Math.max(1, num(process.env.ALERT_ESCALATION_MINUTES, 10)),
  metricRetentionHours: Math.max(1, num(process.env.METRIC_RETENTION_HOURS, 168)),
  get isDatabaseConfigured(): boolean {
    return Boolean(this.supabaseUrl && this.serviceRoleKey);
  },
  get isAuthConfigured(): boolean {
    return Boolean(this.supabaseUrl && this.supabaseAnonKey);
  },
};

export function assertDatabaseConfigured(): void {
  if (!env.isDatabaseConfigured) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured in the server environment.");
  }
}
