# PulseDesk — System Architecture

PulseDesk is an enterprise-style TypeScript monorepo that combines an IT Service Desk
(ticketing, incidents, SLA) with real-time infrastructure observability (metrics,
threshold alerts, availability probes).

```
pulsedesk/
├── apps/web          React + Vite + Tailwind SPA
├── apps/mobile       React Native + Expo app (iOS/Android)
├── server            Node.js + Express + Socket.IO REST API & monitoring engine
├── shared            Shared TypeScript types, constants, Zod validation
├── supabase          PostgreSQL migrations, seed data, config (Supabase CLI)
├── docs              Architecture, database, API, installation, testing, security, deployment
├── tests             Integration & cross-cutting test suites (Vitest + Supertest)
└── package.json      npm workspaces root
```

## 1. Technology layer

| Layer            | Technology |
|------------------|------------|
| Web client       | React 18, TypeScript, Vite, Tailwind CSS, React Router, Axios, Recharts, Lucide React, socket.io-client |
| Mobile client    | React Native, Expo SDK 52, TypeScript, React Navigation (native stack + bottom tabs), Supabase JS, socket.io-client, expo-notifications, expo-secure-store |
| API              | Node.js 20+, Express 4, TypeScript, Zod validation, Helmet, express-rate-limit, Socket.IO |
| Database         | PostgreSQL 15+ (Supabase), Row Level Security on every user-accessible table |
| Auth             | Supabase Auth (email/password), JWT bearer tokens verified server-side |
| Storage          | Supabase Storage (`ticket-attachments` bucket, service-role proxied) |
| Realtime         | Socket.IO (operational events) + Supabase Realtime (mobile notification inbox) |
| Monitoring agent | `systeminformation` local collector + HTTP availability probes + remote agent ingestion endpoint |
| Testing          | Vitest, Supertest (Jest-compatible style) |

## 2. Runtime topology

```
┌──────────────┐   supabase-js (auth, realtime)   ┌─────────────────────────┐
│  Web (SPA)   │─────────────────────────────────▶│        Supabase         │
│  Mobile app  │   REST + bearer JWT              │  Auth · Postgres · RLS  │
└──────┬───────┘─────────────────────────────────▶│  Storage · Realtime     │
       │                                          └───────────▲─────────────┘
       │  REST /api/* + Socket.IO                            │ service-role client
       ▼                                                     │ (server only)
┌────────────────────────────────────────────────────────────┴─────────────┐
│                            Express API (server)                          │
│  middleware: helmet → cors → json → rate-limit → auth → role → routes    │
│  routes: profile · tickets · servers · topology · agents · incidents ·  │
│          alerts · notifications · analytics · admin                      │
│  services: ticket · alert · notification · audit · analytics             │
│  sockets: authenticated rooms (user:<id>, role:<ROLE>, staff)            │
│  jobs: local collector (30s) · probes (60s) · heartbeat (30–60s) ·      │
│        escalation (60s) · retention (60m)                               │
└──────────────────────────────────────────────────────────────────────────┘
       ▲
       │ POST /api/agents/metrics  (x-agent-secret)
┌──────┴──────────────┐
│ Remote monitoring   │  (optional) agents on other hosts push real metrics
│ agents              │
└─────────────────────┘
```

## 3. Request lifecycle (authenticated API call)

1. Client obtains a session from **Supabase Auth** (sign in / sign up / recovery link).
2. Client sends `Authorization: Bearer <access_token>` with every `/api/*` request.
3. Express `authenticate` middleware validates the JWT with Supabase (`auth.getUser()`),
   loads the caller's `profiles` row and rejects deactivated accounts (403).
4. `requireRole(...)` gates administrative or engineering endpoints.
5. Route handlers validate input with **shared Zod schemas** (single source of truth
   used by server, web and mobile), then perform business logic through the
   **service-role client** with explicit row scoping that mirrors PostgreSQL RLS.
6. Side effects fan out through services: audit log entry → notification rows →
   Socket.IO emits → response.
7. Any error passes through the central error handler and returns
   `{ "error": string, "details"?: object }`.

## 4. Authorization model (three independent layers)

1. **Supabase Auth** — proves identity (JWT verified server-side on every request).
2. **Express role checks** — `requireRole('ADMIN', …)` per route plus per-resource
   ownership checks (e.g. employees only read their own tickets; attachment deletion
   limited to uploader/admin).
3. **PostgreSQL RLS** — every user-accessible table has policies
   (`pulsedesk_current_role()` helper reads the caller's role from `profiles`).
   Even a compromised client that talks to PostgREST directly cannot read rows it
   does not own.

The service-role key exists **only** in `server/` environment variables. The web and
mobile bundles only ever contain the publishable anon key.

## 5. Real-time design (one transport per event — no duplicates)

| Event | Transport | Audience |
|-------|-----------|----------|
| `notification` | Socket.IO (`user:<id>` room) | Web bell/inbox |
| Notification row INSERT | **Supabase Realtime** (`recipient_id=eq.<uid>` filter, RLS-scoped) | Mobile inbox |
| `alert:new` / `alert:updated` | Socket.IO (`role:*` rooms) | Web + mobile staff views |
| `ticket:created` / `ticket:updated` | Socket.IO | Requester, assignee, staff |
| `incident:created` / `incident:updated` | Socket.IO | Staff |
| `metric:new` | Socket.IO | Staff/viewer monitoring views |
| `topology:updated` | Socket.IO | Staff/viewer topology views |

Design rules:

* Socket.IO handshakes carry the Supabase access token (`io(url, { auth: { token } })`);
  the server verifies it and auto-joins `user:<id>` and `role:<ROLE>` rooms — clients
  cannot join arbitrary rooms.
* Each event has exactly **one** transport per client, so no client processes the
  same event twice.
* Supabase Realtime is enabled on `notifications` only (see migration 2); it gives the
  mobile inbox an RLS-safe subscription that keeps working across socket reconnects.

## 6. Monitoring & alerting pipeline

```
                ┌───────────────────┐
   local host   │ local collector   │ systeminformation → CPU/RAM/disk/net/uptime
                │ (every 30s)       │
                └─────────┬─────────┘
                          │ source='agent'
   remote agents ───────▶ POST /api/agents/metrics (x-agent-secret)
                          │
                ┌─────────▼─────────┐
                │  recordMetric()   │  insert server_metrics → emit metric:new
                └─────────┬─────────┘
                          │
                ┌─────────▼──────────────┐
                │ evaluateServerMetrics  │  detectBreaches(server, snapshot)
                └─────────┬──────────────┘
        breach            │            recovered
   ┌──────────────────────┼──────────────────────────┐
   ▼                      ▼                          ▼
 dedupe check:       for Critical:             active alert whose
 active alert of     auto-create incident       type no longer in
 same type+server?   (reuse active incident     breaches → Resolved
 (yes → skip)        for same server — never
   │                 duplicate incidents)
   ▼
 insert alert (Open) → emit alert:new → notify ADMIN+ENGINEER → audit log
   │
   ▼ (10 min unacknowledged, High/Critical)
 escalation job → status=Escalated → emit alert:updated → notify admins
```

* **Agent heartbeat**: the heartbeat job checks the last `source='agent'` sample
  for every active server. After `AGENT_HEARTBEAT_TIMEOUT_SECONDS` (default 120s),
  it opens a deduplicated critical `SERVER_DOWN` alert and incident. It does not
  write synthetic metric rows; a fresh agent metric resolves the alert.
* **Website availability / API latency**: the probe job GETs each active server's
  `health_check_url` every 60 s, records a `source='probe'` metric with measured
  response time, and raises `WEBSITE_DOWN` (failure) or `API_RESPONSE_TIME` (slow)
  alerts through the same deduplicated pipeline.
* **Simulated vs real data**: every metric row carries `source` ∈
  `agent | probe | demo`. Seed rows are `demo` and the UI labels them
  "Simulated"; live rows are labelled "Live agent" or "HTTP probe".
* **Retention**: metrics older than `METRIC_RETENTION_HOURS` (default 168 h) are
  pruned hourly.

## 7. Dependency topology and impact analysis

* `service_catalog` holds operator-registered application, business-service,
  database, and network resources. `service_dependencies` stores explicit
  dependent → dependency edges to those entries or registered servers.
* No topology edges are seeded or guessed. Engineers/admins add relationships;
  self-links, duplicates, and cycles are rejected. The interactive web graph
  filters resources, zooms, selects nodes, and displays the actual registered
  impact paths.
* Server health is derived from the latest persisted telemetry and active
  downtime alerts. Service health propagates only along explicit dependency
  edges. A service with a failed dependency becomes `IMPACTED`; it remains
  `UNKNOWN` without service-level telemetry rather than being presumed healthy.
* A dependency path from a high/critical business service is flagged as a
  single-point-of-failure candidate. Redundancy is not modeled yet, so the UI
  makes this a review prompt rather than a definitive availability claim.

## 8. Ticket & incident lifecycle

* **SLA**: on creation the API looks up the active `sla_policies` row for the
  priority and stamps `due_at`; changing priority re-computes it. Analytics compare
  `resolved_at` vs `due_at` for SLA compliance.
* **Status flow**: Open → In Progress → Pending → Resolved → Closed (employees may
  not change status/assignment — support owns the workflow; every change is audited).
* **Comments/attachments** notify the other ticket participants; attachments are
  validated (MIME allow-list, ≤10 MB, size consistency) and stored in Supabase
  Storage through the service role; downloads issue 10-minute signed URLs after an
  authorization check.
* **Incidents** can be created manually (staff) or automatically from critical
  alerts; investigation fields (`root_cause`, `resolution_notes`, assignment,
  related ticket) complete the record.

## 9. Job scheduler

| Job | Interval | Toggle | Purpose |
|-----|----------|--------|---------|
| `localCollector` | 30 s | `ENABLE_LOCAL_COLLECTOR` | Real host metrics via `systeminformation` |
| `probeJob` | `PROBE_INTERVAL_SECONDS` | `ENABLE_PROBES` | HTTP availability + response time |
| `escalationJob` | 60 s | always | Auto-escalate stale High/Critical alerts |
| `agentHeartbeatJob` | 30–60 s | database configured | Alert when an agent with prior data misses its heartbeat deadline |
| `retentionJob` | 60 min | always | Prune old metric rows |

All timers are `unref()`'d and the HTTP server shuts down gracefully on
SIGINT/SIGTERM.

## 10. Error handling & observability

* `ApiError(status, message, details)` for expected failures; a single Express
  error handler maps Zod errors (400 + `details`), body-parser errors (400/413) and
  unknown errors (500, logged server-side).
* `audit_logs` records every meaningful mutation (actor, action, entity, metadata,
  IP) and is surfaced in the Admin → Audit tab.
* `GET /health` reports service liveness plus configuration state
  (database/collector/probe toggles) for ops checks.

## 11. Monorepo tooling

* **npm workspaces** (`apps/*`, `server`, `shared`) with symlinked
  `@pulsedesk/shared` package (types/constants/validation entry points).
* Web imports `@pulsedesk/shared/*` through Vite; the server resolves it under
  TypeScript's Node resolution; Metro is configured with `watchFolders` so the
  mobile app consumes the same source (via a single re-export hub
  `apps/mobile/src/shared.ts`).
* `npm run build` type-checks server + web; `npm test` runs the whole Vitest suite
  from the root.
