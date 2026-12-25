import request = require("supertest");
import { describe, it, expect, vi } from "vitest";

// Deterministic env: no Supabase running (auth/db unconfigured) but the agent
// ingestion secret is known so its 401/400/503 paths are all reachable.
vi.hoisted(() => {
  process.env.SUPABASE_URL = "";
  process.env.SUPABASE_ANON_KEY = "";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "";
  process.env.MONITORING_AGENT_SECRET = "test-agent-secret";
});

import { app } from "./app";

/** A payload that passes agentMetricSchema (bounds, types, required fields). */
const validAgentPayload = {
  server_name: "web-01",
  cpu_percent: 12.5,
  memory_percent: 34,
  disk_percent: 56,
  network_rx_bytes: 1024,
  network_tx_bytes: 2048,
  uptime_seconds: 3600,
  is_available: true,
};

describe("PulseDesk API", () => {
  // -------------------------------------------------------------------------
  // Health
  // -------------------------------------------------------------------------
  describe("GET /health", () => {
    it("reports service health", async () => {
      const response = await request(app).get("/health");
      expect(response.status).toBe(200);
      expect(response.body.ok).toBe(true);
      expect(response.body.service).toBe("PulseDesk API");
    });
  });

  describe("GET /ready", () => {
    it("returns 503 while database and auth are unconfigured", async () => {
      const response = await request(app).get("/ready");
      expect(response.status).toBe(503);
      expect(response.body).toEqual({
        ok: false,
        database: "missing",
        auth: "missing",
      });
    });
  });

  // -------------------------------------------------------------------------
  // Authentication matrix (no token)
  // -------------------------------------------------------------------------
  describe("authentication", () => {
    const protectedRoutes: Array<[string, string]> = [
      ["get", "/api/profile"],
      ["get", "/api/tickets"],
      ["get", "/api/servers"],
      ["get", "/api/incidents"],
      ["get", "/api/alerts"],
      ["get", "/api/notifications"],
      ["get", "/api/analytics/overview"],
      ["get", "/api/admin/profiles"],
    ];

    for (const [method, path] of protectedRoutes) {
      it(`returns 401 when no bearer token is sent: ${method.toUpperCase()} ${path}`, async () => {
        const response = await (request(app) as any)[method](path);
        expect(response.status).toBe(401);
        expect(response.body.error).toBe("Authentication required");
      });
    }

    it("rejects a garbage bearer token with 401 when auth is not configured", async () => {
      const response = await request(app)
        .get("/api/profile")
        .set("Authorization", "Bearer nonsense");
      // getUserFromToken swallows the "auth not configured" error and returns
      // null, so the middleware deterministically answers 401 (never 503).
      expect(response.status).toBe(401);
      expect(response.body.error).toBe("Invalid or expired session");
    });

    it("rejects POST /api/tickets with a garbage bearer token before validation runs", async () => {
      const response = await request(app)
        .post("/api/tickets")
        .set("Authorization", "Bearer nonsense")
        .send({ title: "x" }); // too-short title would be 400 if validation ran first
      expect(response.status).toBe(401);
      expect(response.body.error).toBe("Invalid or expired session");
    });

    it("rejects POST /api/tickets with no token even when the body is invalid", async () => {
      const response = await request(app).post("/api/tickets").send({ title: "x" });
      expect(response.status).toBe(401);
      expect(response.body.error).toBe("Authentication required");
    });
  });

  // -------------------------------------------------------------------------
  // Routing / 404
  // -------------------------------------------------------------------------
  describe("routing", () => {
    it("returns 404 Route not found for an unknown route outside /api", async () => {
      const response = await request(app).get("/definitely-not-a-route");
      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: "Route not found" });
    });

    // NOTE: every /api/* request passes through `api.use(authenticate)` before
    // any route matching, so unknown API paths answer 401 (auth) rather than
    // 404 when no token is presented.
    it("runs authentication before route matching for unknown /api routes", async () => {
      const response = await request(app).get("/api/definitely-not-a-route");
      expect(response.status).toBe(401);
      expect(response.body.error).toBe("Authentication required");
    });
  });

  // -------------------------------------------------------------------------
  // Agent ingestion endpoint
  // -------------------------------------------------------------------------
  describe("POST /api/agents/metrics", () => {
    it("returns 401 when the x-agent-secret header is missing", async () => {
      const response = await request(app).post("/api/agents/metrics").send(validAgentPayload);
      expect(response.status).toBe(401);
      expect(response.body.error).toBe("Invalid agent secret");
    });

    it("returns 401 when the x-agent-secret header is wrong", async () => {
      const response = await request(app)
        .post("/api/agents/metrics")
        .set("x-agent-secret", "wrong-secret")
        .send(validAgentPayload);
      expect(response.status).toBe(401);
      expect(response.body.error).toBe("Invalid agent secret");
    });

    it("validates the payload before the handler runs (invalid metric → 400)", async () => {
      const response = await request(app)
        .post("/api/agents/metrics")
        .set("x-agent-secret", "test-agent-secret")
        .send({ ...validAgentPayload, cpu_percent: 150 });
      expect(response.status).toBe(400);
      expect(response.body.error).toBe("Validation failed");
    });

    it("returns 503 when the database is not configured", async () => {
      const response = await request(app)
        .post("/api/agents/metrics")
        .set("x-agent-secret", "test-agent-secret")
        .send(validAgentPayload);
      expect(response.status).toBe(503);
      expect(response.body.error).toBe("Database is not configured");
    });

    it("returns 400 for a malformed JSON body", async () => {
      const response = await request(app)
        .post("/api/agents/metrics")
        .set("Content-Type", "application/json")
        .send("{");
      expect(response.status).toBe(400);
      expect(response.body.error).toBe("Malformed JSON body");
    });
  });
});
