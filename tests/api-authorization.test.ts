import request from "supertest";
import { describe, it, expect, vi } from "vitest";

// Deterministic env: auth and database are both "not configured", so every
// protected route must answer 401 before anything else happens.
vi.hoisted(() => {
  process.env.SUPABASE_URL = "";
  process.env.SUPABASE_ANON_KEY = "";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "";
  process.env.MONITORING_AGENT_SECRET = "test-agent-secret";
});

import { app } from "../server/src/app";

/** method + path + (optional) body — the full protected-route auth matrix. */
const protectedRoutes: Array<{ method: "get" | "post" | "patch" | "delete"; path: string; body?: object }> = [
  { method: "get", path: "/api/tickets" },
  { method: "post", path: "/api/tickets", body: { title: "A brand new ticket" } },
  { method: "get", path: "/api/servers" },
  { method: "get", path: "/api/topology" },
  { method: "post", path: "/api/topology/services", body: { name: "Payroll API", kind: "APPLICATION" } },
  {
    method: "post",
    path: "/api/topology/relationships",
    body: {
      from_node_id: "service:11111111-2222-4333-8444-555555555555",
      to_node_id: "server:aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      relation_type: "HOSTED_ON",
    },
  },
  { method: "delete", path: "/api/topology/relationships/11111111-2222-4333-8444-555555555555" },
  { method: "post", path: "/api/servers", body: { name: "srv-01", hostname: "srv-01.local" } },
  { method: "get", path: "/api/incidents" },
  { method: "get", path: "/api/incidents/11111111-2222-3333-4444-555555555555/comments" },
  { method: "post", path: "/api/incidents/11111111-2222-3333-4444-555555555555/comments", body: { body: "Operator note" } },
  { method: "get", path: "/api/incidents/11111111-2222-3333-4444-555555555555/history" },
  { method: "post", path: "/api/incidents", body: { title: "Outage somewhere" } },
  { method: "get", path: "/api/alerts" },
  { method: "get", path: "/api/notifications" },
  { method: "get", path: "/api/analytics/overview" },
  { method: "get", path: "/api/admin/profiles" },
  { method: "get", path: "/api/admin/sla-policies" },
  { method: "get", path: "/api/profile" },
  { method: "patch", path: "/api/profile", body: { full_name: "New Name" } },
  { method: "get", path: "/api/engineers" },
  { method: "get", path: "/api/tickets/11111111-2222-3333-4444-555555555555/comments" },
  { method: "get", path: "/api/tickets/11111111-2222-3333-4444-555555555555/history" },
  { method: "get", path: "/api/tickets/11111111-2222-3333-4444-555555555555/attachments" },
];

describe("API authorization", () => {
  describe("protected routes without a token", () => {
    for (const { method, path, body } of protectedRoutes) {
      it(`returns 401: ${method.toUpperCase()} ${path}`, async () => {
        let req = request(app)[method](path);
        if (body) req = req.send(body);
        const response = await req;
        expect(response.status).toBe(401);
        expect(response.body.error).toBe("Authentication required");
      });
    }
  });

  describe("authentication precedes validation", () => {
    it("answers 401 (never 400) for a garbage token plus an invalid body", async () => {
      const response = await request(app)
        .post("/api/tickets")
        .set("Authorization", "Bearer definitely-not-a-jwt")
        .send({ title: "x", priority: "Impossible" });
      expect([401, 503]).toContain(response.status);
      expect(response.status).not.toBe(400);
    });

    it("answers 401 (never 400) for a missing token plus an invalid body", async () => {
      const response = await request(app).post("/api/tickets").send({ title: "x" });
      expect(response.status).toBe(401);
      expect(response.status).not.toBe(400);
    });
  });

  describe("rate limiting", () => {
    // The global apiLimiter allows 150 requests/minute/IP and is applied to
    // every route (including /health). Supertest reuses one IP, so firing 160
    // requests inside the same window must eventually trip the 429 ceiling.
    it("returns 429 once the 150 req/min global ceiling is exceeded", async () => {
      const statuses: number[] = [];
      for (let i = 0; i < 160; i += 1) {
        const response = await request(app).get("/health");
        statuses.push(response.status);
      }
      expect(statuses).toContain(200); // early requests succeed
      expect(statuses).toContain(429); // later requests are throttled
      const throttled = statuses.filter((s) => s === 429);
      expect(throttled.length).toBeGreaterThanOrEqual(1);
    }, 30_000);
  });
});
