# PulseDesk — Installation & Local Development

## 1. Prerequisites

| Tool | Version | Purpose |
|------|---------|---------|
| Node.js | 20+ (22/24 OK) | API, web, tooling |
| npm | 10+ | workspace package manager |
| Docker Desktop | recent | runs the local Supabase stack |
| Supabase CLI | 1.1x+ | migrations, local auth/DB/storage |
| Git | 2.40+ | version control |
| Expo Go (device) or Android/iOS emulator | — | mobile app (optional for web demo) |

## 2. Clone & install

```bash
git clone https://github.com/<username>/<repository>.git
cd <repository>
npm install
```

The repo uses **npm workspaces** (`apps/web`, `apps/mobile`, `server`, `shared`);
a single `npm install` links everything.

## 3. Environment configuration

```bash
cp .env.example .env
```

The web (Vite), mobile (Expo), and server workspaces load this root `.env`
file. After changing credentials, restart all three development processes so
the public client variables are picked up by their bundlers.

Fill in the values (all keys are documented inline in `.env.example`):

| Key | Where used | Notes |
|-----|-----------|-------|
| `SUPABASE_URL` | server | local: `http://127.0.0.1:54321` |
| `SUPABASE_ANON_KEY` | server | verifies user JWTs |
| `SUPABASE_SERVICE_ROLE_KEY` | server | **server only** — never in web/mobile |
| `MONITORING_AGENT_SECRET` | server, agents | long random string for `/api/agents/metrics` |
| `AGENT_HEARTBEAT_TIMEOUT_SECONDS` | server | agent offline threshold (default 120 seconds) |
| `WEB_ORIGIN` | server CORS | comma-separated allowed origins |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` / `VITE_API_URL` | web build | anon key only |
| `EXPO_PUBLIC_*` | mobile bundle | anon key only |

Get local keys after `supabase start`:

```bash
supabase start
supabase status   # copy API URL, anon key, service_role key
```

## 4. Database setup

```bash
supabase db reset
```

This applies all three migrations and loads `supabase/seed.sql` (demo users, servers,
simulated metrics, tickets, incidents, alerts).

**Demo accounts** (local only, password `PulseDesk123!`):

| Email | Role |
|-------|------|
| `admin@pulsedesk.dev` | ADMIN |
| `riya.engineer@pulsedesk.dev` | ENGINEER |
| `sam.engineer@pulsedesk.dev` | ENGINEER |
| `arjun.employee@pulsedesk.dev` | EMPLOYEE |
| `neha.employee@pulsedesk.dev` | EMPLOYEE |
| `viewer@pulsedesk.dev` | VIEWER |

> On a hosted Supabase project: run all three SQL files in
> `supabase/migrations/` via the SQL editor (in order), then `supabase/seed.sql`
> if you want demo data.

## 5. Run the stack

Three terminals from the repo root:

```bash
# Terminal 1 — API (REST + Socket.IO + monitoring jobs)
npm run dev:server          # http://localhost:4000/health

# Terminal 2 — Web
npm run dev:web             # http://localhost:5173

# Terminal 3 — Mobile (optional)
npm run dev:mobile          # Expo dev server (scan QR with Expo Go)
```

Verify: `GET http://localhost:4000/health` returns
`{"ok":true,"service":"PulseDesk API",...}`.

### What runs automatically

* **Local collector** (30 s): real CPU/RAM/disk/uptime of your machine is stored
  as the `pulse-local` server with `source='agent'` and evaluated against
  thresholds.
* **HTTP probes** (60 s): servers with `health_check_url` (seed: `web-01`,
  `mail-01`) are pinged; availability and response time land as `source='probe'`.
* **Agent heartbeat checks** (30–60 s): a previously seen agent with no sample
  for the configured timeout opens a deduplicated server-down alert; a new
  agent sample resolves it.
* **Escalation job**: High/Critical alerts open >10 min become `Escalated`.
* **Retention job**: metrics older than 7 days are pruned.

Metrics seeded with `source='demo'` are **simulated** and labelled as such in the
UI; anything with `agent`/`probe` is measured live.

### Sending metrics from another host (optional agent)

```bash
curl -X POST http://localhost:4000/api/agents/metrics \
  -H "content-type: application/json" \
  -H "x-agent-secret: $MONITORING_AGENT_SECRET" \
  -d '{"server_name":"edge-01","hostname":"edge-01","cpu_percent":37.5,
       "memory_percent":55.1,"disk_percent":61.2,"network_rx_bytes":1024,
       "network_tx_bytes":2048,"uptime_seconds":86400,"is_available":true}'
```

## 6. Without Supabase (UI preview mode)

If `VITE_SUPABASE_URL` is not set, the web login screen offers a clearly-labelled
**Demo mode** role picker and serves sample data (banner: "Demo mode — sample
data"). This exists only for offline UI review; it is never used when Supabase is
configured.

## 7. Tests

```bash
npm test              # full Vitest suite (root)
npm run test:server   # server-only tests
RUN_DB_TESTS=1 npm test   # + live Supabase integration flow (local stack must run)
```

See `docs/testing.md`.

## 8. Troubleshooting

| Symptom | Fix |
|---------|-----|
| API returns 503 on `/api/*` | `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` missing in `.env` |
| 401 on every API call | token expired — sign out/in; check `VITE_SUPABASE_ANON_KEY` matches the running stack |
| 429 responses | rate limit (150/min) — reduce polling frequency |
| CORS errors | add your origin to `WEB_ORIGIN` and restart the API |
| Web shows "Demo mode" chip | `VITE_SUPABASE_URL` not set for the Vite process |
| `supabase db reset` fails | `supabase start` first; `supabase stop && supabase start` clears a wedged stack |
| Expo cannot resolve `shared/` | ensure `apps/mobile/metro.config.js` exists (monorepo watchFolders) |
| Port already in use | change `PORT` (API) or stop the other process |
