import request from "supertest";
import { describe, it, expect, vi } from "vitest";

// Auth and database are both "not configured": protected routes must answer
// 401 before anything else, while public endpoints must never require a token.
vi.hoisted(() => {
  process.env.SUPABASE_URL = "";
  process.env.SUPABASE_ANON_KEY = "";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "";
  process.env.MONITORING_AGENT_SECRET = "test-agent-secret";
});

import { app } from "../server/src/app";
import {
  assetCreateSchema,
  assetQuerySchema,
  assetUpdateSchema,
  changeCreateSchema,
  changeDecisionSchema,
  changeQuerySchema,
  changeUpdateSchema,
  kbArticleCreateSchema,
  kbArticleQuerySchema,
  kbArticleUpdateSchema,
  maintenanceWindowCreateSchema,
  portalRequestCreateSchema,
  portalRequestUpdateSchema,
  portalTrackQuerySchema,
} from "../shared/validation";

const UUID = "11111111-2222-4333-8444-555555555555";
const UUID2 = "22222222-3333-4444-8555-666666666666";

describe("new feature authorization", () => {
  const protectedRoutes: Array<{ method: "get" | "post" | "patch" | "delete"; path: string; body?: object }> = [
    { method: "get", path: "/api/knowledge" },
    { method: "post", path: "/api/knowledge", body: { title: "VPN guide", body: "Steps to reset the VPN" } },
    { method: "patch", path: `/api/knowledge/${UUID}`, body: { title: "Updated title" } },
    { method: "delete", path: `/api/knowledge/${UUID}` },
    { method: "post", path: `/api/knowledge/${UUID}/vote`, body: { helpful: true } },
    { method: "get", path: "/api/assets" },
    { method: "get", path: "/api/assets/stats" },
    { method: "get", path: "/api/assets/assignees" },
    { method: "post", path: "/api/assets", body: { asset_tag: "LT-0001", name: "Laptop" } },
    { method: "patch", path: `/api/assets/${UUID}`, body: { status: "In Use" } },
    { method: "delete", path: `/api/assets/${UUID}` },
    { method: "get", path: "/api/changes" },
    { method: "post", path: "/api/changes", body: { title: "Upgrade database" } },
    { method: "patch", path: `/api/changes/${UUID}`, body: { status: "Approved" } },
    { method: "post", path: `/api/changes/${UUID}/decision`, body: { decision: "approve" } },
    { method: "delete", path: `/api/changes/${UUID}` },
    { method: "get", path: "/api/portal/requests" },
    { method: "patch", path: `/api/portal/requests/${UUID}`, body: { status: "In Review" } },
    { method: "get", path: "/api/maintenance-windows" },
    {
      method: "post",
      path: "/api/maintenance-windows",
      body: { title: "Switch upgrade", starts_at: "2026-12-26T01:00:00Z", ends_at: "2026-12-26T03:00:00Z" },
    },
    { method: "delete", path: `/api/maintenance-windows/${UUID}` },
  ];

  for (const { method, path, body } of protectedRoutes) {
    it(`requires authentication: ${method.toUpperCase()} ${path}`, async () => {
      let req = request(app)[method](path);
      if (body) req = req.send(body);
      const response = await req;
      expect(response.status).toBe(401);
      expect(response.body.error).toBe("Authentication required");
    });
  }

  it("validates public portal submissions without requiring a token", async () => {
    const response = await request(app).post("/api/public/portal/requests").send({ name: "A" });
    expect(response.status).toBe(400);
  });

  it("validates the public portal tracking query without requiring a token", async () => {
    const response = await request(app).get("/api/public/portal/requests/SR-TEST").query({ email: "not-an-email" });
    expect(response.status).toBe(400);
  });

  it("never answers 401 on the public status endpoint", async () => {
    const response = await request(app).get("/api/public/status");
    expect(response.status).not.toBe(401);
  });
});

describe("knowledge base validation", () => {
  it("accepts a complete article and applies safe defaults", () => {
    const parsed = kbArticleCreateSchema.parse({
      title: "Reset your VPN password",
      body: "Step-by-step instructions for resetting the VPN password.",
    });
    expect(parsed.category).toBe("General");
    expect(parsed.is_published).toBe(false);
    expect(parsed.tags).toEqual([]);
  });

  it("rejects an article body shorter than 10 characters", () => {
    const result = kbArticleCreateSchema.safeParse({ title: "Short", body: "too short" });
    expect(result.success).toBe(false);
  });

  it("allows partial updates", () => {
    expect(kbArticleUpdateSchema.parse({ is_published: true })).toEqual({ is_published: true });
  });

  it("defaults list queries to newest-updated first with pagination", () => {
    const parsed = kbArticleQuerySchema.parse({});
    expect(parsed).toMatchObject({ page: 1, size: 20, sort: "updated_at", order: "desc" });
  });
});

describe("asset validation", () => {
  const validAsset = { asset_tag: "LT-0042", name: "Dell Latitude 5540" };

  it("applies type/status defaults", () => {
    const parsed = assetCreateSchema.parse(validAsset);
    expect(parsed.type).toBe("Other");
    expect(parsed.status).toBe("In Stock");
  });

  it("rejects unknown asset types and negative cost", () => {
    expect(assetCreateSchema.safeParse({ ...validAsset, type: "Spaceship" }).success).toBe(false);
    expect(assetCreateSchema.safeParse({ ...validAsset, cost: -5 }).success).toBe(false);
  });

  it("rejects malformed or impossible dates", () => {
    expect(assetCreateSchema.safeParse({ ...validAsset, warranty_expiry: "12/31/2026" }).success).toBe(false);
    expect(assetCreateSchema.safeParse({ ...validAsset, purchase_date: "2026-02-31" }).success).toBe(false);
    expect(assetCreateSchema.safeParse({ ...validAsset, purchase_date: "2026-01-15" }).success).toBe(true);
  });

  it("treats blank cost as null instead of zero", () => {
    expect(assetCreateSchema.parse({ ...validAsset, cost: "" }).cost).toBeNull();
    expect(assetCreateSchema.parse({ ...validAsset, cost: "1250.50" }).cost).toBe(1250.5);
    expect(assetCreateSchema.parse(validAsset).cost).toBeUndefined();
  });

  it("supports partial updates without injecting defaults", () => {
    expect(assetUpdateSchema.parse({ status: "Under Repair" })).toEqual({ status: "Under Repair" });
    expect(assetUpdateSchema.parse({ name: "Renamed laptop" })).toEqual({ name: "Renamed laptop" });
    const query = assetQuerySchema.parse({ status: "In Use", type: "Laptop", page: "2" });
    expect(query).toMatchObject({ status: "In Use", type: "Laptop", page: 2 });
  });
});

describe("change management validation", () => {
  const validChange = { title: "Upgrade PostgreSQL on prod-db-01" };

  it("defaults to a normal low-risk draft submission flag off", () => {
    const parsed = changeCreateSchema.parse(validChange);
    expect(parsed).toMatchObject({ change_type: "Normal", risk_level: "Low", submit: false });
  });

  it("rejects a scheduled window that ends before it starts", () => {
    const result = changeCreateSchema.safeParse({
      ...validChange,
      scheduled_start: "2026-12-27T10:00:00Z",
      scheduled_end: "2026-12-27T09:00:00Z",
    });
    expect(result.success).toBe(false);
  });

  it("rejects unknown status transitions targets and invalid decisions", () => {
    expect(changeUpdateSchema.safeParse({ status: "Teleported" }).success).toBe(false);
    expect(changeDecisionSchema.safeParse({ decision: "maybe" }).success).toBe(false);
    expect(changeDecisionSchema.parse({ decision: "approve" })).toEqual({ decision: "approve" });
  });

  it("filters change queries by status/type/risk", () => {
    const parsed = changeQuerySchema.parse({ status: "Pending Approval", change_type: "Emergency", risk_level: "High" });
    expect(parsed).toMatchObject({ status: "Pending Approval", change_type: "Emergency", risk_level: "High" });
  });
});

describe("maintenance window and portal validation", () => {
  it("requires maintenance windows to end after they start", () => {
    const result = maintenanceWindowCreateSchema.safeParse({
      title: "Switch firmware upgrade",
      starts_at: "2026-12-26T04:00:00Z",
      ends_at: "2026-12-26T03:00:00Z",
    });
    expect(result.success).toBe(false);

    const ok = maintenanceWindowCreateSchema.parse({
      title: "Switch firmware upgrade",
      starts_at: "2026-12-26T03:00:00Z",
      ends_at: "2026-12-26T04:00:00Z",
    });
    expect(ok.is_public).toBe(false);
  });

  it("validates public portal submissions", () => {
    const parsed = portalRequestCreateSchema.parse({
      name: "Priya Sharma",
      email: "priya@example.com",
      subject: "Cannot connect to Wi-Fi",
      description: "Authentication fails on CorpNet since this morning.",
    });
    expect(parsed).toMatchObject({ category: "General", priority: "Medium" });

    expect(
      portalRequestCreateSchema.safeParse({
        name: "Priya",
        email: "not-an-email",
        subject: "Wi-Fi issue",
        description: "Authentication fails on CorpNet since this morning.",
      }).success,
    ).toBe(false);
  });

  it("validates tracking queries and staff triage updates", () => {
    expect(portalTrackQuerySchema.safeParse({ email: "ops@example.com" }).success).toBe(true);
    expect(portalTrackQuerySchema.safeParse({ email: "nope" }).success).toBe(false);

    expect(portalRequestUpdateSchema.parse({ status: "In Progress", priority: "High" })).toEqual({
      status: "In Progress",
      priority: "High",
    });
    expect(portalRequestUpdateSchema.parse({ linked_ticket_id: UUID })).toEqual({ linked_ticket_id: UUID });
    expect(portalRequestUpdateSchema.parse({ linked_ticket_id: null })).toEqual({ linked_ticket_id: null });
    expect(portalRequestUpdateSchema.safeParse({ status: "Vanished" }).success).toBe(false);
    expect(portalRequestUpdateSchema.parse({ linked_ticket_id: UUID2 }).linked_ticket_id).toBe(UUID2);
  });
});
