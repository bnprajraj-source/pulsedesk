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

  it("deduplicates active alerts and correlates recent alerts across registered dependencies", async () => {
    const suffix = Date.now();
    const serverNames = [
      `correlation-db-${suffix}`,
      `correlation-app-${suffix}`,
      `correlation-app-next-${suffix}`,
    ];
    const createdIncidentIds: string[] = [];
    let serverIds: string[] = [];

    try {
      const { data: servers, error: serverError } = await admin
        .from("servers")
        .insert(serverNames.map((name) => ({ name, hostname: name })))
        .select("id,name");
      if (serverError || !servers) throw new Error(serverError?.message ?? "No test servers returned");
      serverIds = servers.map((server) => server.id);

      const { error: dependencyError } = await admin.from("service_dependencies").insert([
        { dependent_server_id: serverIds[1], dependency_server_id: serverIds[0], relation_type: "DEPENDS_ON" },
        { dependent_server_id: serverIds[2], dependency_server_id: serverIds[0], relation_type: "DEPENDS_ON" },
      ]);
      if (dependencyError) throw new Error(dependencyError.message);

      const raise = async (serverId: string, serverName: string, type: string, severity = "Critical") => {
        const { data, error } = await admin.rpc("raise_correlated_alert", {
          p_server_id: serverId,
          p_server_name: serverName,
          p_alert_type: type,
          p_severity: severity,
          p_message: `${type} test alert on ${serverName}`,
          p_correlation_window_seconds: 600,
        });
        if (error) throw new Error(error.message);
        const result = Array.isArray(data) ? data[0] : data;
        if (!result?.alert_data) throw new Error("Correlation RPC returned no alert");
        return result as {
          alert_data: { id: string; incident_id: string | null };
          alert_created: boolean;
          incident_created: boolean;
          correlation_reason: string;
          related_server_id: string | null;
        };
      };

      const earlyWarning = await raise(serverIds[0], serverNames[0], "CPU_THRESHOLD", "High");
      expect(earlyWarning.alert_created).toBe(true);
      expect(earlyWarning.alert_data.incident_id).toBeNull();

      const first = await raise(serverIds[0], serverNames[0], "SERVER_DOWN");
      expect(first.alert_created).toBe(true);
      expect(first.incident_created).toBe(true);
      expect(first.correlation_reason).toBe("new_incident");
      const incidentId = first.alert_data.incident_id;
      if (!incidentId) throw new Error("Critical alert did not create an incident");
      createdIncidentIds.push(incidentId);

      const { data: attachedWarning, error: warningError } = await admin
        .from("alerts")
        .select("incident_id")
        .eq("id", earlyWarning.alert_data.id)
        .single();
      if (warningError || !attachedWarning) throw new Error(warningError?.message ?? "No warning alert returned");
      expect(attachedWarning.incident_id).toBe(incidentId);

      const related = await raise(serverIds[1], serverNames[1], "DISK_THRESHOLD");
      expect(related.alert_created).toBe(true);
      expect(related.incident_created).toBe(false);
      expect(related.alert_data.incident_id).toBe(incidentId);
      expect(related.correlation_reason).toBe("registered_dependency");
      expect(related.related_server_id).toBe(serverIds[0]);

      const duplicate = await raise(serverIds[1], serverNames[1], "DISK_THRESHOLD");
      expect(duplicate.alert_created).toBe(false);
      expect(duplicate.alert_data.id).toBe(related.alert_data.id);

      const { error: ageError } = await admin
        .from("alerts")
        .update({ opened_at: new Date(Date.now() - 11 * 60 * 1000).toISOString() })
        .eq("incident_id", incidentId);
      if (ageError) throw new Error(ageError.message);

      const outsideWindow = await raise(serverIds[2], serverNames[2], "SERVER_DOWN");
      expect(outsideWindow.alert_created).toBe(true);
      expect(outsideWindow.incident_created).toBe(true);
      expect(outsideWindow.correlation_reason).toBe("new_incident");
      expect(outsideWindow.alert_data.incident_id).not.toBe(incidentId);
      if (outsideWindow.alert_data.incident_id) createdIncidentIds.push(outsideWindow.alert_data.incident_id);
    } finally {
      if (serverIds.length > 0) {
        const { error: alertError } = await admin.from("alerts").delete().in("server_id", serverIds);
        if (alertError) throw new Error(alertError.message);
      }
      if (createdIncidentIds.length > 0) {
        const { error: incidentError } = await admin
          .from("incidents")
          .delete()
          .in("id", [...new Set(createdIncidentIds)]);
        if (incidentError) throw new Error(incidentError.message);
      }
      if (serverIds.length > 0) {
        const { error } = await admin.from("servers").delete().in("id", serverIds);
        if (error) throw new Error(error.message);
      }
    }
  });

  it("allows engineers to add incident notes and denies viewers", async () => {
    const { data: incident, error: incidentError } = await admin
      .from("incidents")
      .insert({
        title: `Incident comment test ${Date.now()}`,
        description: "Integration test record",
        priority: "High",
        assignee_id: null,
      })
      .select("id")
      .single();
    if (incidentError || !incident) throw new Error(incidentError?.message ?? "No test incident returned");

    try {
      const { error: roleError } = await admin.from("profiles").update({ role: "ENGINEER" }).eq("id", userId);
      if (roleError) throw new Error(roleError.message);

      const created = await request(app)
        .post(`/api/incidents/${incident.id}/comments`)
        .set(auth())
        .send({ body: "Checked the recent health-check failures." });
      expect(created.status).toBe(201);
      expect(created.body.incident_id).toBe(incident.id);
      expect(created.body.author_id).toBe(userId);

      const comments = await request(app).get(`/api/incidents/${incident.id}/comments`).set(auth());
      expect(comments.status).toBe(200);
      expect(comments.body).toHaveLength(1);
      expect(comments.body[0].body).toBe("Checked the recent health-check failures.");

      const history = await request(app).get(`/api/incidents/${incident.id}/history`).set(auth());
      expect(history.status).toBe(200);
      expect(history.body.some((entry: { action: string }) => entry.action === "incident.comment")).toBe(true);

      const { error: viewerRoleError } = await admin.from("profiles").update({ role: "VIEWER" }).eq("id", userId);
      if (viewerRoleError) throw new Error(viewerRoleError.message);
      const denied = await request(app)
        .post(`/api/incidents/${incident.id}/comments`)
        .set(auth())
        .send({ body: "This should be rejected." });
      expect(denied.status).toBe(403);
    } finally {
      const { error: roleError } = await admin.from("profiles").update({ role: "EMPLOYEE" }).eq("id", userId);
      if (roleError) throw new Error(roleError.message);
      const { error: deleteError } = await admin.from("incidents").delete().eq("id", incident.id);
      if (deleteError) throw new Error(deleteError.message);
    }
  });
});
