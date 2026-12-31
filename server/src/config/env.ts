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

/** Hash an agent secret using pbkdf2 for storage. */
export async function hashSecret(plain: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(plain),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: 100000,
      hash: "SHA-256",
    },
    key,
    128,
  );
  const hexSalt = Array.from(salt)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const hexDerived = Array.from(new Uint8Array(derived))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${hexSalt}:${hexDerived}`;
}

/** Verify a plain agent secret against a stored hash. */
export async function verifySecret(plain: string, storedHash: string): Promise<boolean> {
  const [hexSalt, hexStored] = storedHash.split(":");
  if (!hexSalt || !hexStored) return false;
  const salt = new Uint8Array(hexSalt.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(plain),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: 100000,
      hash: "SHA-256",
    },
    key,
    128,
  );
  const hexDerived = Array.from(new Uint8Array(derived))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return hexDerived === hexStored;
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
  agentSecretHash: process.env.MONITORING_AGENT_SECRET_HASH,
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
  organizationId: process.env.ORGANIZATION_ID,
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
