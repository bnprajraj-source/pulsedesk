import { describe, it, expect, vi } from "vitest";

// Force the "database not configured" path (admin client stays null).
vi.hoisted(() => {
  process.env.SUPABASE_URL = "";
  process.env.SUPABASE_ANON_KEY = "";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "";
});

import type { UserRole } from "../shared/types";
import { computeDueAt, getAccessibleTicket, scopeTicketQuery } from "../server/src/services/ticket.service";

/** PostgREST-like query builder that records every chained call. */
function fakeBuilder() {
  const calls: string[][] = [];
  const builder: any = {
    eq(...args: unknown[]) {
      calls.push(["eq", ...args.map(String)]);
      return builder;
    },
    or(...args: unknown[]) {
      calls.push(["or", ...args.map(String)]);
      return builder;
    },
  };
  return { builder, calls };
}

describe("ticket service — scopeTicketQuery", () => {
  const uid = "11111111-2222-3333-4444-555555555555";

  it("scopes EMPLOYEE queries to their own tickets only", () => {
    const { builder, calls } = fakeBuilder();
    const result = scopeTicketQuery(builder, uid, "EMPLOYEE");
    expect(result).toBe(builder);
    expect(calls).toEqual([["eq", "requester_id", uid]]);
  });

  it("scopes ENGINEER queries to requested-or-assigned tickets", () => {
    const { builder, calls } = fakeBuilder();
    const result = scopeTicketQuery(builder, uid, "ENGINEER");
    expect(result).toBe(builder);
    expect(calls).toEqual([["or", `requester_id.eq.${uid},assignee_id.eq.${uid}`]]);
  });

  it("does not scope ADMIN queries (sees everything)", () => {
    const { builder, calls } = fakeBuilder();
    const result = scopeTicketQuery(builder, uid, "ADMIN");
    expect(result).toBe(builder);
    expect(calls).toEqual([]);
  });

  it("does not scope VIEWER queries (sees everything)", () => {
    const { builder, calls } = fakeBuilder();
    const result = scopeTicketQuery(builder, uid, "VIEWER");
    expect(result).toBe(builder);
    expect(calls).toEqual([]);
  });
});

describe("ticket service — computeDueAt", () => {
  it("returns null due date and null SLA policy when the database is not configured", async () => {
    for (const priority of ["Low", "Medium", "High", "Critical"]) {
      await expect(computeDueAt(priority)).resolves.toEqual({ due_at: null, sla_policy_id: null });
    }
  });

  it("never throws even with a from-date far in the past", async () => {
    await expect(computeDueAt("Critical", new Date("2020-01-01T00:00:00.000Z"))).resolves.toEqual({
      due_at: null,
      sla_policy_id: null,
    });
  });
});

describe("ticket service — getAccessibleTicket", () => {
  it("rejects with a 503-status error when the database is not configured", async () => {
    // requireAdmin() throws synchronously inside the async function, so the
    // promise rejects (it never resolves to null).
    const attempt = getAccessibleTicket("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", "user-1", "EMPLOYEE" as UserRole);
    await expect(attempt).rejects.toMatchObject({ status: 503, message: "Database is not configured" });
  });
});
