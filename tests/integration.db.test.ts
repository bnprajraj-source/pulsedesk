import request from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { app } from "../server/src/app";

/**
 * Real end-to-end flow against a local Supabase instance.
 * Skipped unless RUN_DB_TESTS=1 is set — it must never fail or hang otherwise.
 */
const dbEnabled = process.env.RUN_DB_TESTS === "1";

describe.skipIf(!dbEnabled)("database integration (set RUN_DB_TESTS=1 with local Supabase running)", () => {
  let admin: SupabaseClient;
  let accessToken: string;
  let userId: string;
  let ticketId: string;

  const email = `test+${Date.now()}@pulsedesk.test`;
  const password = `Integration!${Date.now()}123`;
  const auth = () => ({ Authorization: `Bearer ${accessToken}` });

  beforeAll(async () => {
    const url = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) {
      throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set when RUN_DB_TESTS=1");
    }
    admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const created = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (created.error || !created.data.user) {
      throw new Error(`Could not create test user: ${created.error?.message}`);
    }
    userId = created.data.user.id;

    const signedIn = await admin.auth.signInWithPassword({ email, password });
    if (signedIn.error || !signedIn.data.session) {
      throw new Error(`Could not sign in test user: ${signedIn.error?.message}`);
    }
    accessToken = signedIn.data.session.access_token;
  }, 30_000);

  afterAll(async () => {
    if (admin && userId) {
      await admin.auth.admin.deleteUser(userId);
    }
  }, 30_000);

  it("returns the profile of the signed-in employee", async () => {
    const response = await request(app).get("/api/profile").set(auth());
    expect(response.status).toBe(200);
    expect(response.body.role).toBe("EMPLOYEE");
    expect(response.body.email).toBe(email);
  });

  it("creates a ticket for the employee", async () => {
    const response = await request(app)
      .post("/api/tickets")
      .set(auth())
      .send({ title: "Integration test ticket", description: "Created by the automated suite" });
    expect(response.status).toBe(201);
    expect(response.body.id).toBeTruthy();
    expect(response.body.status).toBe("Open");
    ticketId = response.body.id;
  });

  it("lists the created ticket", async () => {
    const response = await request(app).get("/api/tickets").set(auth());
    expect(response.status).toBe(200);
    expect(Array.isArray(response.body.items)).toBe(true);
    expect(response.body.items.some((t: { id: string }) => t.id === ticketId)).toBe(true);
  });

  it("adds a comment to the ticket", async () => {
    const response = await request(app)
      .post(`/api/tickets/${ticketId}/comments`)
      .set(auth())
      .send({ body: "Any update on this?" });
    expect(response.status).toBe(201);
    expect(response.body.body).toBe("Any update on this?");
  });

  it("returns the ticket history as an array", async () => {
    const response = await request(app).get(`/api/tickets/${ticketId}/history`).set(auth());
    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
  });

  it("blocks an employee from changing ticket status (403)", async () => {
    const response = await request(app)
      .patch(`/api/tickets/${ticketId}`)
      .set(auth())
      .send({ status: "In Progress" });
    expect(response.status).toBe(403);
    expect(response.body.error).toMatch(/status or assignment/i);
  });

  it("blocks a non-admin from deleting a ticket (403)", async () => {
    const response = await request(app).delete(`/api/tickets/${ticketId}`).set(auth());
    expect(response.status).toBe(403);
    expect(response.body.error).toBe("Insufficient permissions");
  });
});
