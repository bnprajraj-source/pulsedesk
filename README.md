# PulseDesk

**Unified IT Service Desk & Real-Time Infrastructure Observability Suite**

**Live demo:** [Frontend](https://pulsedesk-web.onrender.com) · [Backend API](https://pulsedesk-api-imyh.onrender.com) · [API health](https://pulsedesk-api-imyh.onrender.com/health)

![PulseDesk Frontend Preview](./.github/assets/pulsedesk-preview.png)

PulseDesk is a full-stack, enterprise-style application that combines IT service
management (tickets, SLA, incidents, audit) with live infrastructure monitoring
(CPU/RAM/disk/network, website availability, API latency, threshold alerts) —
built as a production-shaped TypeScript monorepo for a BTech final-year capstone.

```
┌──────────────────────────────────────────────────────────────────────────┐
│  React web SPA      React Native / Expo mobile      Express + Socket.IO │
│  dashboards ·       ticket creation · status ·      REST API · auth ·   │
│  tickets · charts   alerts · notifications          alert engine · jobs │
└──────────────┬───────────────────────────────────────────┬───────────────┘
               │  Supabase Auth (JWT)                      │  service role
               ▼                                           ▼
        ┌──────────────────────────────────────────────────────────┐
        │  PostgreSQL + RLS · Storage · Realtime  (Supabase)       │
        └──────────────────────────────────────────────────────────┘
               ▲
               │  x-agent-secret
        ┌──────┴───────────────────────────────────────────────┐
        │  Monitoring: local collector · HTTP probes ·         │
        │  remote agents · dedup alerts · auto-incidents       │
        └──────────────────────────────────────────────────────┘
```

## Features

**IT Service Desk**
- Ticket CRUD with categories, priorities (Low→Critical), five statuses
  (Open · In Progress · Pending · Resolved · Closed), assignment, search,
  filtering, sorting and pagination
- SLA policies per priority → automatic `due_at`, overdue highlighting,
  SLA compliance reporting
- Comment threads, file attachments (MIME/size validated, signed-URL downloads),
  per-ticket history from the audit trail
- Role-based access: **ADMIN · ENGINEER · EMPLOYEE · VIEWER** with server-side
  enforcement at three layers (Express gates → ownership checks → PostgreSQL RLS)
- **Change management**: raise Standard / Normal / Emergency change requests with
  risk levels, implementation & rollback plans, scheduled windows, an explicit
  CAB approval/rejection decision (ADMIN only), guarded workflow transitions
  (Draft → Pending Approval → Approved → Scheduled → Implementing → Completed /
  Failed / Backed Out / Cancelled), notifications and audit history
- **Knowledge base**: searchable, categorised, taggable articles with draft /
  published states, view counts, helpfulness voting, and role-scoped visibility
  (employees only see published articles)
- **Asset inventory**: track hardware and software licences with asset tags,
  lifecycle status, assignee, location, purchase cost, warranty expiry warnings
  and inventory statistics
- **Public status page** (`/status`): unauthenticated page showing only
  explicitly published components (servers toggled "show on status page"),
  incidents published by staff, and public maintenance windows — no metrics,
  thresholds, hostnames or emails are ever exposed
- **Customer help portal** (`/portal`): unauthenticated self-service request
  submission with a tracking reference + email lookup, plus a staff triage queue
  (`/portal-requests`) for status/priority updates and ticket linking

**Infrastructure monitoring**
- Real metric collection from the host running the API via `systeminformation`
  (CPU, RAM, disk, network counters, uptime) every 30 s → `source='agent'`
- HTTP availability & API response-time probes every 60 s → `source='probe'`
- Remote agents push metrics to `POST /api/agents/metrics` with a shared secret
- Multi-server inventory with per-server configurable thresholds and probe URLs
- Operator-managed service dependency topology across servers, applications,
  business services, databases, and network resources; impact paths are derived
  only from registered relationships
- Seeded `source='demo'` data is labelled **Simulated** in the UI — real rows are
  labelled **Live agent** / **HTTP probe**

**Real-time alerting**
- CPU / memory / disk threshold alerts, server-down, website-downtime and
  API-response-time alerts
- **Deduplication**: one alert per failure episode; auto-incident creation for
  critical breaches with per-server incident dedupe (no duplicate incidents)
- Automatic recovery resolution, acknowledgement, escalation (manual + automatic
  after 10 minutes), full alert history
- Socket.IO push to web/mobile + persisted notifications

**Incidents** — creation (manual or auto), assignment, investigation states,
root-cause & resolution notes, related-ticket linking, notifications.

**Dashboards & analytics** — role-aware dashboards (admin / engineer / employee /
viewer), Recharts visualisations (trends, donuts, bars), engineer performance,
uptime reports, alert frequency, incident trends & MTTR, SLA compliance — all
filterable by date range and category.

**Mobile (Expo)** — secure login, ticket creation & tracking, assigned-ticket
view for engineers, real-time alert + notification inbox (Supabase Realtime),
local push notifications, profile management.

## Technology stack

| Layer | Technology |
|-------|-----------|
| Web | React 18 · TypeScript · Vite · Tailwind CSS · React Router · Axios · Recharts · Lucide React · socket.io-client |
| Mobile | React Native · Expo SDK 52 · TypeScript · React Navigation · Supabase JS · expo-secure-store · expo-notifications |
| Backend | Node.js · Express · TypeScript · REST · Socket.IO · Zod · Helmet · express-rate-limit |
| Data | PostgreSQL · Supabase (Auth, Storage, Realtime, RLS) · `systeminformation` |
| Testing | Vitest · Supertest (Jest-compatible style) |
| Tooling | npm workspaces · Git/GitHub · Supabase CLI |

## Project structure

```
pulsedesk/
├── apps/
│   ├── web/                 React SPA (Vite) — pages, contexts, components
│   └── mobile/              Expo app (screens, navigation, services)
├── server/                  Express API
│   └── src/
│       ├── config/          typed env loading
│       ├── lib/             Supabase clients (service-role + user-scoped)
│       ├── middleware/      auth, role gates, Zod validation, rate limits, errors
│       ├── routes/          profile · tickets · servers · topology · agents ·
│       │                    incidents · alerts · notifications · analytics · admin
│       ├── services/        ticket · alert engine · topology · notification · audit · analytics
│       ├── sockets/         authenticated Socket.IO rooms + emitters
│       └── jobs/            local collector · probes · heartbeat · escalation · retention
├── shared/                  types · constants · Zod validation · graph algorithms
├── supabase/
│   ├── migrations/          schema + RLS + triggers + API grants + topology
│   ├── seed.sql             demo users, servers, simulated metrics, tickets…
│   └── config.toml
├── docs/                    architecture · database · api · installation ·
│                            testing · security · deployment
├── tests/                   cross-cutting Vitest suites
└── vitest.config.ts         root test runner
```

## Quick start

**Prerequisites:** Node 20+, npm 10+, Docker Desktop, Supabase CLI.

```bash
# 1. install
git clone https://github.com/<username>/<repository>.git
cd <repository>
npm install

# 2. environment
cp .env.example .env
#    fill SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY
#    (supabase start prints them) + MONITORING_AGENT_SECRET

# 3. database (local stack + migrations + demo seed)
supabase start
supabase db reset   # applies migrations up to 202612250001_portal_kb_assets_changes.sql

# 4. run (three terminals)
npm run dev:server     # API  → http://localhost:4000/health
npm run dev:web        # SPA  → http://localhost:5173
npm run dev:mobile     # Expo → scan QR with Expo Go
```

**Demo accounts** (local seed, password `PulseDesk123!`):

| Email | Role |
|-------|------|
| `admin@pulsedesk.dev` | Administrator |
| `riya.engineer@pulsedesk.dev` | Support engineer |
| `sam.engineer@pulsedesk.dev` | Support engineer |
| `arjun.employee@pulsedesk.dev` | Employee |
| `neha.employee@pulsedesk.dev` | Employee |
| `viewer@pulsedesk.dev` | Read-only viewer |

> Without Supabase configured, the web login offers a clearly-labelled
> **Demo mode** role picker so the interface can be reviewed offline. Any metric
> with `source='demo'` is simulated and shown as *Simulated* in the UI.
> Demo mode is development-only by default and is automatically disabled in
> production builds. Set `VITE_ENABLE_DEMO_MODE=true` only for a deliberately
> isolated demo environment.

## Monitoring agents

The API collects **real** metrics from its own host every 30 seconds. Other hosts
can push metrics:

```bash
curl -X POST http://localhost:4000/api/agents/metrics \
  -H "content-type: application/json" \
  -H "x-agent-secret: $MONITORING_AGENT_SECRET" \
  -d '{"server_name":"edge-01","hostname":"edge-01","cpu_percent":37.5,
       "memory_percent":55.1,"disk_percent":61.2,"network_rx_bytes":1024,
       "network_tx_bytes":2048,"uptime_seconds":86400,"is_available":true}'
```

Payloads are Zod-validated; breaches open deduplicated alerts, critical breaches
auto-create incidents (never duplicated for an ongoing failure), and recovery
auto-resolves alerts. See `docs/api-documentation.md`.

## Testing

```bash
npm test                 # full Vitest suite (unit + HTTP contract)
npm run typecheck        # strict tsc over server + web
RUN_DB_TESTS=1 npm test  # optional: live Supabase integration flow
```

Details in [`docs/testing.md`](docs/testing.md).

## Security

Supabase Auth JWTs verified per request · three-layer authorization (route gates,
ownership checks, PostgreSQL RLS on every table) · service-role key server-only ·
shared Zod validation · Helmet + CORS allow-list + rate limiting · MIME/size-validated
attachments with signed URLs · full audit trail. See [`docs/security.md`](docs/security.md).

## Documentation

| Document | Contents |
|----------|----------|
| [`docs/architecture.md`](docs/architecture.md) | system design, realtime contract, alerting pipeline, jobs |
| [`docs/database-schema.md`](docs/database-schema.md) | tables, ER overview, RLS policies, seed data |
| [`docs/api-documentation.md`](docs/api-documentation.md) | every REST endpoint + Socket.IO events |
| [`docs/installation.md`](docs/installation.md) | setup, env reference, troubleshooting |
| [`docs/testing.md`](docs/testing.md) | strategy, layout, determinism, CI |
| [`docs/security.md`](docs/security.md) | auth, secrets, validation, upload protection |
| [`docs/deployment.md`](docs/deployment.md) | Supabase/API/web/mobile deployment, CI, hardening checklist |
| [`docs/upgrade-roadmap.md`](docs/upgrade-roadmap.md) | Audited platform gaps and phased upgrade plan |

## Version control & GitHub

```bash
git init
git add .
git commit -m "feat: PulseDesk enterprise IT service desk and observability suite"
git branch -M main
git remote add origin https://github.com/<username>/<repository>.git
git push -u origin main
```

A ready-to-use CI workflow snippet (typecheck + tests) is in
[`docs/deployment.md`](docs/deployment.md) §7.

## Implementation status

PulseDesk currently provides the service-desk, monitoring, alerting, analytics,
and mobile foundations described above, plus change management, the knowledge
base, asset inventory, maintenance windows, the customer help portal, and the
public status page. This is not yet the complete enterprise platform:
organization isolation, individually authenticated installable Linux agents,
richer incident workflows (attachments, resolution verification), external
notification delivery, FinOps/security event ingestion, and AI-assisted
investigation remain planned work. See the
[audited upgrade roadmap](docs/upgrade-roadmap.md) for current gaps, priorities,
and phased acceptance criteria.

## License

See [LICENSE](LICENSE).
