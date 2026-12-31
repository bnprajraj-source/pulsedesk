// Express adapter for the shared AI-native platform handler. Every platform
// feature (Command Center, Devices, Security Ops, Compliance, Patching, AIRE,
// Copilot, MSP, Cost, Integrations, Cloud Sync, Runbooks, …) is implemented
// once in `shared/platform/*` and served here and by the offline demo backend.
import type { NextFunction, Request, Response } from "express";
import type { PlatformContext, PlatformRequest, PlatformState } from "@pulsedesk/shared/platform/model";
import { PlatformError } from "@pulsedesk/shared/platform/model";
import { PlatformStore } from "@pulsedesk/shared/platform/store";
import { handlePlatformRequest } from "@pulsedesk/shared/platform/router";
import { createSeedState } from "@pulsedesk/shared/platform/seed";
import { admin } from "../lib/supabase";
import { env } from "../config/env";
import { ApiError } from "../middleware/error";
import type { AuthedRequest } from "../middleware/auth";
import { computeDueAt } from "../services/ticket.service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Per-organization stores + best-effort Supabase snapshot persistence
// ---------------------------------------------------------------------------

const stores = new Map<string, Promise<PlatformStore>>();
const persistTimers = new Map<string, ReturnType<typeof setTimeout>>();

function seedFromSnapshot(raw: unknown): PlatformState {
  const seed = createSeedState(Date.now());
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return seed;
  const obj = raw as Record<string, unknown>;
  const target = seed as unknown as Record<string, unknown>;
  const base = seed as unknown as Record<string, unknown>;
  for (const key of Object.keys(base)) {
    const value = obj[key];
    if (value === undefined || value === null) continue;
    const current = base[key];
    if (Array.isArray(current)) {
      if (Array.isArray(value)) target[key] = value;
    } else if (current && typeof current === "object") {
      if (typeof value === "object" && !Array.isArray(value)) {
        target[key] = { ...(current as Record<string, unknown>), ...(value as Record<string, unknown>) };
      }
    } else {
      target[key] = value;
    }
  }
  return seed;
}

function schedulePersist(orgKey: string, store: PlatformStore): void {
  if (!admin) return;
  const existing = persistTimers.get(orgKey);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    persistTimers.delete(orgKey);
    const db = admin;
    if (!db) return;
    void Promise.resolve(
      db
        .from("platform_state")
        .upsert(
          { organization_id: orgKey, data: store.state, updated_at: new Date().toISOString() },
          { onConflict: "organization_id" },
        ),
    )
      .then((result: { error?: { message?: string } | null }) => {
        if (result?.error) console.warn("[platform] state persist failed:", result.error.message);
      })
      .catch((err: unknown) => {
        console.warn("[platform] state persist failed:", err instanceof Error ? err.message : String(err));
      });
  }, 1200);
  if (typeof timer === "object" && timer && "unref" in timer && typeof timer.unref === "function") timer.unref();
  persistTimers.set(orgKey, timer);
}

function getStore(orgKey: string | null): Promise<PlatformStore> {
  const key = orgKey ?? "local";
  const existing = stores.get(key);
  if (existing) return existing;

  const created = (async () => {
    let state: PlatformState | undefined;
    const db = admin;
    if (orgKey && db) {
      try {
        const { data, error } = await db.from("platform_state").select("data").eq("organization_id", orgKey).maybeSingle();
        if (error) {
          // Table may not exist before the migration is applied — fall back to seed data.
          console.warn("[platform] state load skipped:", error.message);
        } else if (data && (data as { data?: unknown }).data) {
          state = seedFromSnapshot((data as { data?: unknown }).data);
        }
      } catch (err) {
        console.warn("[platform] state load failed:", err instanceof Error ? err.message : String(err));
      }
    }
    const store = new PlatformStore({ state });
    store.onChange = orgKey ? () => schedulePersist(orgKey, store) : undefined;
    return store;
  })();

  stores.set(key, created);
  created.catch(() => {
    if (stores.get(key) === created) stores.delete(key);
  });
  return created;
}

function orgKeyFromEnv(): string | null {
  return env.organizationId && UUID_RE.test(env.organizationId) ? env.organizationId : null;
}

// ---------------------------------------------------------------------------
// Live operational context from Supabase (servers, alerts, tickets, incidents)
// ---------------------------------------------------------------------------

interface ProfileLite {
  full_name?: string | null;
}

interface TicketRow {
  id: string;
  number: number;
  title: string;
  priority: string;
  status: string;
  due_at: string | null;
  created_at: string;
  description: string | null;
  category: string | null;
  requester_id: string | null;
  assignee_id: string | null;
  requester?: ProfileLite | ProfileLite[] | null;
  assignee?: ProfileLite | ProfileLite[] | null;
}

interface IncidentRow {
  id: string;
  title: string;
  status: string;
  priority: string | null;
  created_at: string;
  description: string | null;
  root_cause: string | null;
  server_id: string | null;
}

interface AlertRow {
  id: string;
  message: string;
  severity: string;
  status: string;
  source?: string | null;
  opened_at: string;
  server_id: string | null;
}

interface ServerRow {
  id: string;
  name: string;
  environment: string | null;
}

interface MetricRow {
  server_id: string;
  cpu_percent: number | null;
  memory_percent: number | null;
  disk_percent: number | null;
  collected_at: string;
}

function profileName(value: ProfileLite | ProfileLite[] | null | undefined): string | null {
  if (!value) return null;
  const row = Array.isArray(value) ? value[0] : value;
  return row?.full_name ?? null;
}

async function buildContext(authed: AuthedRequest): Promise<{ ctx: PlatformContext; orgKey: string | null }> {
  const orgKey = orgKeyFromEnv();
  const user = {
    id: authed.user.id,
    name:
      (typeof authed.user.user_metadata?.full_name === "string" && authed.user.user_metadata.full_name) ||
      authed.user.email?.split("@")[0] ||
      "PulseDesk user",
    email: authed.user.email ?? "",
    role: authed.role,
  };
  const ctx: PlatformContext = {
    organizationName: "PulseDesk Workspace",
    servers: [],
    alerts: [],
    tickets: [],
    incidents: [],
    user,
  };
  const db = admin;
  if (!db) return { ctx, orgKey: null };

  // Profile display name
  try {
    const { data } = await db.from("profiles").select("full_name").eq("id", authed.user.id).maybeSingle();
    if (data && typeof (data as ProfileLite).full_name === "string" && (data as ProfileLite).full_name) ctx.user.name = (data as ProfileLite).full_name as string;
  } catch {
    /* fall back to metadata name */
  }

  // Organization name
  if (orgKey) {
    try {
      const { data } = await db.from("organizations").select("name").eq("id", orgKey).maybeSingle();
      if (data && typeof (data as { name?: string }).name === "string") ctx.organizationName = (data as { name: string }).name;
    } catch {
      /* optional table */
    }
  }

  // Servers + their latest metric (single metrics query, latest per server)
  try {
    let serverQuery = db.from("servers").select("id, name, environment");
    if (orgKey) serverQuery = serverQuery.eq("organization_id", orgKey);
    const { data: serverRows } = await serverQuery.order("name").limit(200);
    const servers = (serverRows ?? []) as ServerRow[];
    const latest = new Map<string, MetricRow>();
    if (servers.length > 0) {
      const { data: metricRows } = await db
        .from("server_metrics")
        .select("server_id, cpu_percent, memory_percent, disk_percent, collected_at")
        .in("server_id", servers.map((s) => s.id))
        .order("collected_at", { ascending: false })
        .limit(1000);
      for (const row of (metricRows ?? []) as MetricRow[]) {
        if (!latest.has(row.server_id)) latest.set(row.server_id, row);
      }
    }
    ctx.servers = servers.map((s) => {
      const m = latest.get(s.id);
      return {
        id: s.id,
        name: s.name,
        environment: s.environment ?? undefined,
        cpu_percent: m?.cpu_percent ?? undefined,
        memory_percent: m?.memory_percent ?? undefined,
        disk_percent: m?.disk_percent ?? undefined,
      };
    });
  } catch (err) {
    console.warn("[platform] servers context unavailable:", err instanceof Error ? err.message : String(err));
  }

  // Alerts
  try {
    let alertQuery = db.from("alerts").select("id, message, severity, status, source, opened_at, server_id");
    if (orgKey) alertQuery = alertQuery.eq("organization_id", orgKey);
    const first = await alertQuery.order("opened_at", { ascending: false }).limit(100);
    let alertRows: AlertRow[] | null = null;
    if (!first.error) {
      alertRows = (first.data ?? []) as unknown as AlertRow[];
    } else {
      // `source` was added in a later migration — retry without it on older schemas.
      let retry = db.from("alerts").select("id, message, severity, status, opened_at, server_id");
      if (orgKey) retry = retry.eq("organization_id", orgKey);
      const second = await retry.order("opened_at", { ascending: false }).limit(100);
      if (!second.error) alertRows = (second.data ?? []) as unknown as AlertRow[];
    }
    if (alertRows) {
      ctx.alerts = alertRows.map((a) => ({
        id: a.id,
        message: a.message,
        severity: a.severity,
        status: a.status,
        source: a.source ?? undefined,
        at: a.opened_at,
        server_id: a.server_id,
      }));
    }
  } catch (err) {
    console.warn("[platform] alerts context unavailable:", err instanceof Error ? err.message : String(err));
  }

  // Tickets
  try {
    let ticketQuery = db
      .from("tickets")
      .select(
        "id, number, title, priority, status, due_at, created_at, description, category, requester_id, assignee_id, requester:profiles!tickets_requester_id_fkey(full_name), assignee:profiles!tickets_assignee_id_fkey(full_name)",
      );
    if (orgKey) ticketQuery = ticketQuery.eq("organization_id", orgKey);
    const { data: ticketRows, error } = await ticketQuery.order("created_at", { ascending: false }).limit(300);
    if (!error) {
      ctx.tickets = ((ticketRows ?? []) as TicketRow[]).map((t) => ({
        id: t.id,
        number: t.number,
        title: t.title,
        priority: t.priority,
        status: t.status,
        due_at: t.due_at,
        created_at: t.created_at,
        description: t.description,
        category: t.category ?? undefined,
        requester_name: profileName(t.requester),
        assignee_name: profileName(t.assignee),
        assignee_id: t.assignee_id,
      }));
    }
  } catch (err) {
    console.warn("[platform] tickets context unavailable:", err instanceof Error ? err.message : String(err));
  }

  // Incidents
  try {
    let incidentQuery = db.from("incidents").select("id, title, status, priority, created_at, description, root_cause, server_id");
    if (orgKey) incidentQuery = incidentQuery.eq("organization_id", orgKey);
    const { data: incidentRows, error } = await incidentQuery.order("created_at", { ascending: false }).limit(100);
    if (!error) {
      ctx.incidents = ((incidentRows ?? []) as IncidentRow[]).map((i) => ({
        id: i.id,
        title: i.title,
        status: i.status,
        severity: i.priority ?? undefined,
        created_at: i.created_at,
        description: i.description,
        root_cause: i.root_cause,
        server_id: i.server_id,
      }));
    }
  } catch (err) {
    console.warn("[platform] incidents context unavailable:", err instanceof Error ? err.message : String(err));
  }

  // Conversational ticketing for Copilot — creates a real ticket as the caller.
  ctx.createTicket = async (input) => {
    const db = admin;
    if (!db) throw new Error("Database is not configured");
    let due: { due_at: string | null; sla_policy_id: string | null } = { due_at: null, sla_policy_id: null };
    try {
      due = await computeDueAt(input.priority);
    } catch {
      /* SLA policy lookup is best-effort */
    }
    const insert: Record<string, unknown> = {
      title: input.title.slice(0, 200),
      description: input.description,
      category: input.category,
      priority: input.priority,
      assignee_id: null,
      requester_id: authed.user.id,
      due_at: due.due_at,
      sla_policy_id: due.sla_policy_id,
    };
    if (orgKey) insert.organization_id = orgKey;
    const { data, error } = await db.from("tickets").insert(insert).select("id, number, title").single();
    if (error || !data) throw new Error(error?.message ?? "Ticket creation failed");
    const row = data as { id: string; number: number; title: string };
    return { id: row.id, number: row.number, title: row.title };
  };

  return { ctx, orgKey };
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

function queryParams(originalUrl: string): URLSearchParams {
  const index = originalUrl.indexOf("?");
  return new URLSearchParams(index === -1 ? "" : originalUrl.slice(index + 1));
}

export async function platformMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authed = req as unknown as AuthedRequest;
    if (!authed.user || !authed.role) {
      next(new ApiError(401, "Authentication required"));
      return;
    }
    const { ctx, orgKey } = await buildContext(authed);
    const store = await getStore(orgKey);
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? (req.body as Record<string, unknown>) : {};
    const platformReq: PlatformRequest = {
      method: req.method.toUpperCase(),
      path: req.path,
      params: queryParams(req.originalUrl),
      body,
      user: { id: ctx.user.id, name: ctx.user.name, email: ctx.user.email, role: ctx.user.role },
    };
    const result = await handlePlatformRequest(store, platformReq, ctx);
    if (!result) {
      next();
      return;
    }
    if (result.status === 204) {
      res.status(204).end();
      return;
    }
    res.status(result.status).json(result.body);
  } catch (err) {
    if (err instanceof PlatformError) {
      next(new ApiError(err.status, err.message));
      return;
    }
    next(err);
  }
}

export default platformMiddleware;
