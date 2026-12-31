import http = require("node:http");
import { app } from "./app";
import { env } from "./config/env";
import { initSocket } from "./sockets";
import { startSlaCheckJob } from "./jobs/slaCheckJob";
import { startLocalCollector } from "./jobs/localCollector";
import { startProbes, runProbes } from "./jobs/probeJob";
import { startEscalationJob, runEscalation } from "./jobs/escalationJob";
import { startRetentionJob } from "./jobs/retentionJob";
import { startAgentHeartbeatJob, runAgentHeartbeatCheck } from "./jobs/agentHeartbeatJob";

const server = http.createServer(app);

// Single Socket.IO instance shared with service layer emitters.
initSocket(server);

if (process.env.NODE_ENV === "production") {
  if (!env.isDatabaseConfigured) {
    throw new Error("Production startup blocked: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  }
  if (!env.isAuthConfigured) {
    throw new Error("Production startup blocked: SUPABASE_URL and SUPABASE_ANON_KEY are required.");
  }
  if (!env.agentSecret) {
    throw new Error("Production startup blocked: MONITORING_AGENT_SECRET is required.");
  }
}

server.listen(env.port, () => {
  console.log(`PulseDesk API listening on http://localhost:${env.port}`);
  if (!env.isDatabaseConfigured) {
    console.warn("[startup] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — API routes will return 503");
  }

  // Background monitoring jobs (all individually toggleable via env).
  startLocalCollector();
  startProbes();
  startEscalationJob();
  startRetentionJob();
  startAgentHeartbeatJob();
  startSlaCheckJob();

  // Kick an immediate probe + escalation sweep so fresh installs show data fast.
  if (env.enableProbes) void runProbes();
  void runEscalation();
  void runAgentHeartbeatCheck();
});

function shutdown(signal: string): void {
  console.log(`\n${signal} received — shutting down PulseDesk API`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
